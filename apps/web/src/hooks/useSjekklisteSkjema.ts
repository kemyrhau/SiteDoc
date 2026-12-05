"use client";

import { useState, useCallback, useRef, useMemo, useEffect } from "react";
import { trpc } from "@/lib/trpc";
import { rehydrerSignerteUrler } from "@/lib/rehydrerSignerteUrler";
import type { FeltVerdi, Vedlegg, RapportObjekt, Tilfoyelse } from "@/components/rapportobjekter/typer";
import { TOM_FELTVERDI } from "@/components/rapportobjekter/typer";
import { utledDokumentRettighet, nesteBildeNr, nummererRepeaterBilder, erObjektSynlig, løsKollisjonsVerdi, raaVedleggIData, vedleggIder, vedleggUrler, byggBaseVedleggUrl, taInnNyeVedlegg } from "@sitedoc/shared";
import type { DokumentRettighet } from "@sitedoc/shared";
import type { RettighetInput } from "./useOppgaveSkjema";

type LagreStatus = "idle" | "lagrer" | "lagret" | "feil";

// Display-only typer som ikke har utfyllbar verdi
const DISPLAY_TYPER = new Set(["heading", "subtitle"]);

// Fallback for bakoverkompatibilitet
const REDIGERBARE_STATUSER = new Set(["draft", "received", "in_progress"]);

export interface UseSjekklisteSkjemaResultat {
  sjekkliste: {
    id: string;
    title: string;
    status: string;
    template: {
      id: string;
      name: string;
      prefix: string | null;
      objects: RapportObjekt[];
    };
    bestillerFaggruppe: { id: string; name: string } | null;
    utforerFaggruppe: { id: string; name: string } | null;
    /** Lagrede svar (P2 tom-besvarelse-guard leser dette for server-paritet). */
    data: Record<string, { verdi?: unknown; kommentar?: unknown; vedlegg?: unknown }> | null;
  } | undefined;
  erLaster: boolean;
  hentFeltVerdi: (objektId: string) => FeltVerdi;
  /** Tapende verdier notert ved kollisjon, pr. felt (feltnær visning). */
  hentTilfoyelser: (objektId: string) => Tilfoyelse[];
  /** Felt som nettopp fikk en kollisjons-tilføyelse (live-varsel); tømmes av `avvisKollisjoner`. */
  sisteKollisjoner: { feltId: string }[];
  avvisKollisjoner: () => void;
  settVerdi: (objektId: string, verdi: unknown) => void;
  settKommentar: (objektId: string, kommentar: string) => void;
  leggTilVedlegg: (objektId: string, vedlegg: Vedlegg) => void;
  fjernVedlegg: (objektId: string, vedleggId: string) => void;
  oppdaterVedlegg: (objektId: string, vedleggId: string, patch: Partial<Vedlegg>) => void;
  erSynlig: (objekt: RapportObjekt) => boolean;
  valideringsfeil: Record<string, string>;
  valider: () => boolean;
  lagre: () => Promise<void>;
  erRedigerbar: boolean;
  rettighet: DokumentRettighet;
  lagreStatus: LagreStatus;
}

export function useSjekklisteSkjema(sjekklisteId: string, rettighetInput?: RettighetInput): UseSjekklisteSkjemaResultat {
  const [feltVerdier, settFeltVerdier] = useState<Record<string, FeltVerdi>>({});
  const [valideringsfeil, settValideringsfeil] = useState<Record<string, string>>({});
  const [erInitialisert, settErInitialisert] = useState(false);
  const [lagreStatus, settLagreStatus] = useState<LagreStatus>("idle");
  const lagreTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const statusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Ref for å unngå stale closure i lagreIntern
  const feltVerdierRef = useRef(feltVerdier);
  feltVerdierRef.current = feltVerdier;

  // Kollisjons-deteksjon (dirty-scopet payload): `endredeRef` = felt endret siden siste
  // synk; `basisRef` = verdien klienten TRODDE feltet hadde (server-synket) → sendes som
  // `base` slik at serveren kan skille «endret av meg» fra «klobber en annens ferske verdi».
  const endredeRef = useRef<Set<string>>(new Set());
  const basisRef = useRef<Record<string, unknown>>({});
  // Slett bilde: vedlegg-id-ene pr. felt ved siste synk (`baseVedlegg`) — serveren sletter bare
  // et vedlegg vi kjente og fjernet, aldri et en annen la til (api.md § Sletting av bilde).
  const basisVedleggRef = useRef<Record<string, string[]>>({});
  // Rydd pil-kopi: url-en pr. vedlegg ved siste synk (`baseVedleggUrl`) — serveren rydder forrige
  // utflatede kopi bare når vi kjente den (api.md § Sletting av bilde).
  const basisVedleggUrlRef = useRef<Record<string, string>>({});
  // Hent bilder andre har lagret (ORDRE 2026-12-05): alle vedlegg-id-er klienten noen gang har
  // kjent, og feltene som er i luften. Et kjent vedlegg tas aldri inn igjen (det er slettet her
  // eller av en annen), og et felt under sending røres ikke.
  const kjenteVedleggRef = useRef<Set<string>>(new Set());
  const iLuftaRef = useRef<Set<string>>(new Set());
  const [sisteKollisjoner, settSisteKollisjoner] = useState<{ feltId: string }[]>([]);

  const utils = trpc.useUtils();
  const slettBildeMutation = trpc.bilde.slettMedUrl.useMutation();

  // Hent sjekklistedata
  const sjekklisteQuery = trpc.sjekkliste.hentMedId.useQuery(
    { id: sjekklisteId },
    { enabled: !!sjekklisteId },
  );

  // Smal lokal type bryter generic-kjeden — kun feltene som faktisk brukes i hook
  type SjekklisteData = NonNullable<UseSjekklisteSkjemaResultat["sjekkliste"]> & {
    data: Record<string, unknown> | null;
  };
  const sjekkliste = sjekklisteQuery.data as SjekklisteData | undefined;

  const alleObjekter = useMemo(
    () => (sjekkliste?.template?.objects ?? []) as RapportObjekt[],
    [sjekkliste],
  );

  // Initialiser feltVerdier fra server-data
  useEffect(() => {
    if (!sjekkliste || erInitialisert) return;

    const eksisterendeData = (sjekkliste.data ?? {}) as Record<string, Record<string, unknown>>;
    const initialisert: Record<string, FeltVerdi> = {};

    for (const objekt of alleObjekter) {
      if (DISPLAY_TYPER.has(objekt.type)) continue;

      const lagret = eksisterendeData[objekt.id];
      if (lagret) {
        initialisert[objekt.id] = {
          verdi: lagret.verdi ?? null,
          kommentar: (lagret.kommentar as string) ?? "",
          vedlegg: (lagret.vedlegg as Vedlegg[]) ?? [],
        };
      } else {
        initialisert[objekt.id] = { ...TOM_FELTVERDI };
      }
    }

    settFeltVerdier(initialisert);
    settErInitialisert(true);

    // Basis = server-synket verdi pr. felt; ingen felt er «endret» ved init.
    basisRef.current = Object.fromEntries(
      Object.entries(initialisert).map(([id, fv]) => [id, fv.verdi ?? null]),
    );
    basisVedleggRef.current = Object.fromEntries(
      Object.entries(initialisert).map(([id, fv]) => [id, vedleggIder(fv)]),
    );
    basisVedleggUrlRef.current = vedleggUrler(initialisert);
    endredeRef.current = new Set();
    kjenteVedleggRef.current = new Set(Object.values(basisVedleggRef.current).flat());
  }, [sjekkliste, alleObjekter, erInitialisert]);

  // Re-hydrer vedlegg-URL-er fra den SIGNERTE queryen (funn 1). `feltVerdier` seedes bare
  // én gang; en RÅ URL fra en fersk opplasting/annotering blir stående og 401-er i visning
  // (SignertBilde kan fornye en UTLØPT signatur, ikke signere en rå URL). Etter lagringen
  // sin invalidering bærer server-dataen ferske signaturer — løft dem inn i DISPLAY-URL-en
  // for felt som IKKE er dirty (aldri verdi/kommentar; aldri et felt med usendt redigering).
  // Match på rå sti, så vi kun oppgraderer «samme fil» fra rå→signert, aldri bytter bilde.
  // Persistering forblir rå (raaVedleggIData på skrive-veien), så dette forgifter ikke data.
  // Rekursivt (`rehydrerSignerteUrler`): også vedlegg i tabellrader (`verdi[].felter[].vedlegg`) —
  // ellers fikk et utløpt radbilde aldri fersk signatur og Annoter feilet (runde 40 steg 5).
  useEffect(() => {
    const serverData = (sjekkliste?.data ?? {}) as Record<string, unknown>;
    // Bilder andre har lagret i et felt brukeren ikke har endret, tas inn (Kenneth 2026-12-05:
    // «bildene dukker opp i felt du ikke har endret selv»). Basisen følger med, så neste
    // lagring av feltet kjenner bildet og aldri sletter det. Regnes ut HER og ikke i
    // state-updateren: React kan kjøre en updater to ganger (Strict Mode i dev, avbrutt render),
    // og andre gang kjente refene bildet allerede — skjemaet viste det ikke, mens basisen hadde
    // det, og neste lagring slettet bildet fra serveren (runde 41 steg 7).
    const kilde = feltVerdierRef.current;
    const kjenteFoer = new Set(kjenteVedleggRef.current);
    const innhentet: Record<string, FeltVerdi> = {};
    for (const [id, fv] of Object.entries(kilde)) {
      if (endredeRef.current.has(id) || iLuftaRef.current.has(id)) continue;
      const ny = taInnNyeVedlegg(fv, serverData[id], kjenteFoer);
      if (ny === fv) continue;
      innhentet[id] = ny;
      basisRef.current[id] = ny.verdi ?? null;
      basisVedleggRef.current[id] = vedleggIder(ny);
      Object.assign(basisVedleggUrlRef.current, vedleggUrler(raaVedleggIData(ny)));
      for (const v of vedleggIder(ny)) kjenteVedleggRef.current.add(v);
    }
    // Updateren er ren: samme svar hver gang den kjøres. Er feltet byttet ut siden effekten leste
    // det, tas de samme bildene inn i den nye verdien — det som står i basisen, vises alltid.
    settFeltVerdier((prev) => {
      let endret = false;
      const neste: typeof prev = {};
      for (const [id, fv] of Object.entries(prev)) {
        let ut: FeltVerdi = fv;
        if (id in innhentet) {
          ut = fv === kilde[id] ? innhentet[id]! : taInnNyeVedlegg(fv, serverData[id], kjenteFoer);
        } else if (endredeRef.current.has(id) || iLuftaRef.current.has(id)) {
          neste[id] = fv;
          continue;
        }
        ut = rehydrerSignerteUrler(ut, serverData[id]);
        if (ut !== fv) endret = true;
        neste[id] = ut;
      }
      return endret ? neste : prev;
    });
  }, [sjekkliste]);

  const hentFeltVerdi = useCallback(
    (objektId: string): FeltVerdi => feltVerdier[objektId] ?? TOM_FELTVERDI,
    [feltVerdier],
  );

  // Tapende verdier notert ved kollisjon — leses fra server-data, vises feltnært.
  const hentTilfoyelser = useCallback(
    (objektId: string): Tilfoyelse[] => {
      const felt = (sjekkliste?.data as Record<string, { tilfoyelser?: unknown }> | undefined)?.[objektId];
      return Array.isArray(felt?.tilfoyelser) ? (felt!.tilfoyelser as Tilfoyelse[]) : [];
    },
    [sjekkliste],
  );

  // Lagre til server
  const oppdaterDataMutasjon = trpc.sjekkliste.oppdaterData.useMutation();

  const lagreIntern = useCallback(async () => {
    if (!sjekklisteId) return;

    // Dirty-scopet: send KUN endrede felt + `base` (antatt gammel verdi). Mindre payload
    // enn før, og forutsetning for at serveren kan oppdage kollisjon. Tøm dirty FØR sending
    // så endringer under flight re-populerer og fanges av neste lagring.
    const alle = feltVerdierRef.current;
    const sendt = [...endredeRef.current];
    if (sendt.length === 0) return;
    endredeRef.current = new Set();
    for (const id of sendt) iLuftaRef.current.add(id);
    // Skrive-vei-vaksine: `feltVerdier` seedes fra den SIGNERTE queryen (og re-hydreres til
    // signerte URL-er, se effekten under), så en vedlegg-URL kan bære `sig=` i lokal state.
    // Serveren avviser en signert («forgiftet») URL i data — strip til rå sti før utsendelse.
    // (Mobil holder `feltVerdier` rå med vilje; web stripper her i stedet.)
    const data = raaVedleggIData(
      Object.fromEntries(sendt.map((id) => [id, alle[id]]).filter(([, v]) => v !== undefined)),
    ) as Record<string, unknown>;
    const base = Object.fromEntries(sendt.map((id) => [id, basisRef.current[id] ?? null]));
    const sendtVerdier = Object.fromEntries(sendt.map((id) => [id, alle[id]?.verdi ?? null]));
    settLagreStatus("lagrer");

    try {
      const baseVedlegg = Object.fromEntries(sendt.map((id) => [id, basisVedleggRef.current[id] ?? []]));
      const baseVedleggUrl = byggBaseVedleggUrl(baseVedlegg, basisVedleggUrlRef.current);
      const res = await oppdaterDataMutasjon.mutateAsync({ id: sjekklisteId, data, base, baseVedlegg, baseVedleggUrl });
      for (const id of sendt) {
        basisVedleggRef.current[id] = vedleggIder(data[id]);
        for (const v of basisVedleggRef.current[id]) kjenteVedleggRef.current.add(v);
        Object.assign(basisVedleggUrlRef.current, vedleggUrler(data[id]));
      }
      // Avanser basis til det som faktisk ble sendt (felt endret under flight er re-dirty).
      for (const id of sendt) basisRef.current[id] = sendtVerdier[id];

      const kollisjoner = (res as { kollisjoner?: { feltId: string }[] })?.kollisjoner ?? [];
      if (kollisjoner.length > 0) {
        settSisteKollisjoner(kollisjoner);
        // Vinner (server-verdi) tilbake i feltet — MEN kun hvis brukeren ikke skrev videre
        // mens lagringen var i luften (`løsKollisjonsVerdi`): re-dirty tekst står, ellers
        // ville tegnene forsvunnet under fingrene. Den tapende verdien er bevart som
        // tilføyelse server-side uansett. Basis avanseres alltid til server-verdien.
        const serverData = (res as { data?: Record<string, { verdi?: unknown }> }).data ?? {};
        settFeltVerdier((prev) => {
          const oppd = { ...prev };
          for (const { feltId } of kollisjoner) {
            const serverVerdi = serverData[feltId]?.verdi ?? null;
            const naavaerende = (prev[feltId] ?? TOM_FELTVERDI).verdi ?? null;
            const { verdi } = løsKollisjonsVerdi({ naavaerende, sendt: sendtVerdier[feltId] ?? null, server: serverVerdi });
            oppd[feltId] = { ...(prev[feltId] ?? TOM_FELTVERDI), verdi };
            basisRef.current[feltId] = serverVerdi;
          }
          return oppd;
        });
      }

      await utils.sjekkliste.hentMedId.invalidate({ id: sjekklisteId });
      settLagreStatus("lagret");

      if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
      statusTimerRef.current = setTimeout(() => settLagreStatus("idle"), 2000);
    } catch {
      for (const id of sendt) endredeRef.current.add(id); // gjenopprett dirty ved feil
      settLagreStatus("feil");
      if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
      statusTimerRef.current = setTimeout(() => settLagreStatus("idle"), 3000);
    } finally {
      for (const id of sendt) iLuftaRef.current.delete(id);
    }
  }, [sjekklisteId, oppdaterDataMutasjon, utils]);

  const planleggLagring = useCallback(() => {
    if (lagreTimerRef.current) clearTimeout(lagreTimerRef.current);
    lagreTimerRef.current = setTimeout(() => {
      lagreIntern();
    }, 2000);
  }, [lagreIntern]);

  const lagre = useCallback(async () => {
    if (lagreTimerRef.current) {
      clearTimeout(lagreTimerRef.current);
      lagreTimerRef.current = null;
    }
    await lagreIntern();
  }, [lagreIntern]);

  // Oppdater ett felt og planlegg auto-lagring
  const oppdaterFelt = useCallback(
    (objektId: string, oppdatering: Partial<FeltVerdi>) => {
      settFeltVerdier((prev) => {
        let oppd = oppdatering;
        // Repeater-verdi (array av rader): tildel løpende bildeNr til nye bilder i radene.
        if (Array.isArray(oppd.verdi)) {
          const nyeRader = nummererRepeaterBilder(oppd.verdi, nesteBildeNr(prev));
          if (nyeRader !== oppd.verdi) oppd = { ...oppd, verdi: nyeRader };
        }
        return {
          ...prev,
          [objektId]: {
            ...(prev[objektId] ?? TOM_FELTVERDI),
            ...oppd,
          },
        };
      });
      endredeRef.current.add(objektId);
      planleggLagring();
    },
    [planleggLagring],
  );

  const settVerdi = useCallback(
    (objektId: string, verdi: unknown) => oppdaterFelt(objektId, { verdi }),
    [oppdaterFelt],
  );

  const settKommentar = useCallback(
    (objektId: string, kommentar: string) => oppdaterFelt(objektId, { kommentar }),
    [oppdaterFelt],
  );

  const leggTilVedlegg = useCallback(
    (objektId: string, vedlegg: Vedlegg) => {
      settFeltVerdier((prev) => {
        const nåværende = prev[objektId] ?? TOM_FELTVERDI;
        // Tildel løpende bildeNr ved opptak (kun bilder, kun hvis ikke allerede satt).
        const nyttVedlegg =
          vedlegg.type === "bilde" && vedlegg.bildeNr == null
            ? { ...vedlegg, bildeNr: nesteBildeNr(prev) }
            : vedlegg;
        return {
          ...prev,
          [objektId]: {
            ...nåværende,
            vedlegg: [...nåværende.vedlegg, nyttVedlegg],
          },
        };
      });
      endredeRef.current.add(objektId);
      planleggLagring();
    },
    [planleggLagring],
  );

  const fjernVedlegg = useCallback(
    (objektId: string, vedleggId: string) => {
      const vedleggListe = feltVerdierRef.current[objektId]?.vedlegg ?? [];
      const vedlegg = vedleggListe.find((v) => v.id === vedleggId);

      settFeltVerdier((prev) => {
        const nåværende = prev[objektId] ?? TOM_FELTVERDI;
        return {
          ...prev,
          [objektId]: {
            ...nåværende,
            vedlegg: nåværende.vedlegg.filter((v) => v.id !== vedleggId),
          },
        };
      });
      endredeRef.current.add(objektId);
      planleggLagring();

      if (vedlegg?.url) {
        const projectId = (sjekkliste as unknown as { template?: { projectId?: string } })?.template?.projectId;
        if (projectId) {
          slettBildeMutation.mutate({ fileUrl: vedlegg.url, projectId });
        }
      }
    },
    [planleggLagring, sjekkliste, slettBildeMutation],
  );

  // Oppdater ETT vedlegg in-place (bildeannotering: url/originalUrl/annotering).
  // IKKE fjern+legg-til: fjernVedlegg sletter fila på server, som ville drept
  // originalfotoet. Her patches feltene; originalfila på disk røres aldri.
  const oppdaterVedlegg = useCallback(
    (objektId: string, vedleggId: string, patch: Partial<Vedlegg>) => {
      settFeltVerdier((prev) => {
        const nåværende = prev[objektId] ?? TOM_FELTVERDI;
        return {
          ...prev,
          [objektId]: {
            ...nåværende,
            vedlegg: nåværende.vedlegg.map((v) =>
              v.id === vedleggId ? { ...v, ...patch } : v,
            ),
          },
        };
      });
      endredeRef.current.add(objektId);
      planleggLagring();
    },
    [planleggLagring],
  );

  // Betinget synlighet — hele vurderingen (rekursjon, conditionActive, utenfor_krav) i én delt kilde.
  const erSynlig = useCallback(
    (objekt: RapportObjekt): boolean =>
      erObjektSynlig(objekt, alleObjekter, (id) => hentFeltVerdi(id).verdi),
    [alleObjekter, hentFeltVerdi],
  );

  // Validering
  const valider = useCallback((): boolean => {
    const feil: Record<string, string> = {};

    for (const objekt of alleObjekter) {
      if (DISPLAY_TYPER.has(objekt.type)) continue;
      if (!erSynlig(objekt)) continue;
      if (!objekt.required) continue;

      const feltVerdi = hentFeltVerdi(objekt.id);
      const verdi = feltVerdi.verdi;

      if (verdi === null || verdi === undefined || verdi === "") {
        feil[objekt.id] = "Dette feltet er påkrevd";
      } else if (Array.isArray(verdi) && verdi.length === 0) {
        feil[objekt.id] = "Velg minst ett alternativ";
      }
    }

    settValideringsfeil(feil);
    return Object.keys(feil).length === 0;
  }, [alleObjekter, erSynlig, hentFeltVerdi]);

  const rettighet: DokumentRettighet = useMemo(() => {
    if (!sjekkliste) return "leser";
    if (!rettighetInput) {
      return REDIGERBARE_STATUSER.has(sjekkliste.status) ? "redigerer" : "leser";
    }
    return utledDokumentRettighet({
      erAdmin: rettighetInput.erAdmin,
      minRolle: rettighetInput.minRolle,
      tillatelser: rettighetInput.tillatelser,
      status: sjekkliste.status,
      dokumentType: "sjekkliste",
      harBallen: rettighetInput.harBallen,
      flytRettighet: rettighetInput.flytRettighet,
    });
  }, [sjekkliste, rettighetInput]);

  const erRedigerbar = rettighet !== "leser";

  // Fullt sjekkliste-objekt med alle felt (inkl. drawingId, byggeplass etc.)
  const fullSjekkliste = sjekklisteQuery.data as Record<string, unknown> | undefined;

  return {
    sjekkliste: sjekkliste
      ? {
          id: sjekkliste.id,
          title: sjekkliste.title,
          status: sjekkliste.status,
          template: sjekkliste.template,
          bestillerFaggruppe: sjekkliste.bestillerFaggruppe,
          utforerFaggruppe: sjekkliste.utforerFaggruppe,
          data: (sjekkliste.data ?? null) as Record<string, { verdi?: unknown; kommentar?: unknown; vedlegg?: unknown }> | null,
          // Lokasjon + ekstra felt fra full query-data
          ...(fullSjekkliste && {
            drawingId: fullSjekkliste.drawingId,
            drawing: fullSjekkliste.drawing,
            byggeplass: fullSjekkliste.byggeplass,
            byggeplassId: fullSjekkliste.byggeplassId,
            positionX: fullSjekkliste.positionX,
            positionY: fullSjekkliste.positionY,
            templateId: fullSjekkliste.templateId,
            dokumentflytId: fullSjekkliste.dokumentflytId,
            recipientUserId: fullSjekkliste.recipientUserId,
            transfers: fullSjekkliste.transfers,
            bestiller: fullSjekkliste.bestiller,
            number: fullSjekkliste.number,
          }),
        }
      : undefined,
    erLaster: sjekklisteQuery.isLoading,
    hentFeltVerdi,
    hentTilfoyelser,
    sisteKollisjoner,
    avvisKollisjoner: () => settSisteKollisjoner([]),
    settVerdi,
    settKommentar,
    leggTilVedlegg,
    fjernVedlegg,
    oppdaterVedlegg,
    erSynlig,
    valideringsfeil,
    valider,
    lagre,
    erRedigerbar,
    rettighet,
    lagreStatus,
  };
}

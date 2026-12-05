"use client";

import { useState, useCallback, useRef, useMemo, useEffect } from "react";
import { trpc } from "@/lib/trpc";
import { rehydrerSignerteUrler } from "@/lib/rehydrerSignerteUrler";
import type { FeltVerdi, Vedlegg, RapportObjekt, Tilfoyelse } from "@/components/rapportobjekter/typer";
import { TOM_FELTVERDI } from "@/components/rapportobjekter/typer";
import { utledDokumentRettighet, beregnLaasteFelter, nesteBildeNr, nummererRepeaterBilder, erObjektSynlig, løsKollisjonsVerdi, raaVedleggIData, vedleggIder, vedleggUrler, byggBaseVedleggUrl, taInnNyeVedlegg } from "@sitedoc/shared";
import type { DokumentRettighet, DokumentflytRolle } from "@sitedoc/shared";

type LagreStatus = "idle" | "lagrer" | "lagret" | "feil";

const DISPLAY_TYPER = new Set(["heading", "subtitle"]);
// Fallback for bakoverkompatibilitet (brukes når rettighetInput ikke er gitt)
const REDIGERBARE_STATUSER = new Set(["draft", "received", "in_progress"]);

/** Rettighetsinfo fra detaljsiden — valgfri for bakoverkompatibilitet */
export interface RettighetInput {
  erAdmin: boolean;
  minRolle: DokumentflytRolle | null | undefined;
  tillatelser: Set<string>;
  harBallen: boolean;
  /** Fra DokumentflytMedlem.kanRedigere for brukerens aktive flytledd */
  flytRettighet?: "redigerer" | "leser";
}

export interface UseOppgaveSkjemaResultat {
  oppgave: {
    id: string;
    title: string;
    status: string;
    description: string | null;
    priority: string;
    bestillerFaggruppeId: string;
    utforerFaggruppeId: string;
    template: {
      id: string;
      name: string;
      prefix: string | null;
      objects: RapportObjekt[];
    } | null;
    bestillerFaggruppe: { id: string; name: string } | null;
    utforerFaggruppe: { id: string; name: string } | null;
    number: number | null;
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
  /** Append-only: felt med eksisterende verdi er låst for verdi-endring */
  erFeltLåst: (objektId: string) => boolean;
  valideringsfeil: Record<string, string>;
  valider: () => boolean;
  lagre: () => Promise<void>;
  erRedigerbar: boolean;
  /** Detaljert rettighet: admin / redigerer / leser */
  rettighet: DokumentRettighet;
  lagreStatus: LagreStatus;
}

export function useOppgaveSkjema(oppgaveId: string, rettighetInput?: RettighetInput): UseOppgaveSkjemaResultat {
  const [feltVerdier, settFeltVerdier] = useState<Record<string, FeltVerdi>>({});
  const [valideringsfeil, settValideringsfeil] = useState<Record<string, string>>({});
  const [erInitialisert, settErInitialisert] = useState(false);
  const [lagreStatus, settLagreStatus] = useState<LagreStatus>("idle");
  const lagreTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const statusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const feltVerdierRef = useRef(feltVerdier);
  feltVerdierRef.current = feltVerdier;

  // Kollisjons-deteksjon (dirty-scopet payload) — se useSjekklisteSkjema for modellen.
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

  // Append-only (Vedtak B, 2026-08-29): et felt låses for verdi-endring når det har en
  // server-bekreftet verdi OG oppgaven ikke lenger er utkast. Refen speiler et memo som
  // reberegnes når status ELLER server-data endres — se `låsteFelter` nedenfor. Den gamle
  // mount-engangs-utledningen (erInitialisert-gaten) ble stående stale gjennom en
  // statusendring: et felt fylt i draft og deretter sendt forble ulåst → rotårsaken til at
  // et sendt felt kunne endres (Kenneths gate 29.08). Ref brukes i den debouncede
  // settVerdi-guarden for å unngå stale closure.
  const låsteFelterRef = useRef<Set<string>>(new Set());

  const utils = trpc.useUtils();
  const slettBildeMutation = trpc.bilde.slettMedUrl.useMutation();

  const oppgaveQuery = trpc.oppgave.hentMedId.useQuery(
    { id: oppgaveId },
    { enabled: !!oppgaveId },
  );

  const oppgave = oppgaveQuery.data as UseOppgaveSkjemaResultat["oppgave"] & {
    data: Record<string, unknown> | null;
  } | undefined;

  // Draft → alt fritt redigerbart (tomt lås-sett). Ikke-draft → lås felt med server-
  // bekreftet verdi (tomme felt kan fortsatt fylles av den som har ballen — Vedtak B).
  // Reberegnes ved status- OG data-endring: et felt låses så snart verdien er server-
  // bekreftet, i takt med serverens append-only-vakt (oppgave.oppdaterData). Speiles til
  // refen for settVerdi-guarden.
  const låsteFelter = useMemo(
    () =>
      oppgave
        ? beregnLaasteFelter((oppgave.data ?? {}) as Record<string, { verdi?: unknown }>, oppgave.status)
        : new Set<string>(),
    [oppgave],
  );
  låsteFelterRef.current = låsteFelter;

  const alleObjekter = useMemo(
    () => (oppgave?.template?.objects ?? []) as RapportObjekt[],
    [oppgave],
  );

  useEffect(() => {
    if (!oppgave || erInitialisert) return;

    const eksisterendeData = (oppgave.data ?? {}) as Record<string, Record<string, unknown>>;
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

    // Lås-settet utledes nå av `låsteFelter`-memoet (status- + data-drevet), ikke her —
    // engangs-utledningen ved mount ble stående stale gjennom statusendringer.
    settFeltVerdier(initialisert);
    settErInitialisert(true);

    basisRef.current = Object.fromEntries(
      Object.entries(initialisert).map(([id, fv]) => [id, fv.verdi ?? null]),
    );
    basisVedleggRef.current = Object.fromEntries(
      Object.entries(initialisert).map(([id, fv]) => [id, vedleggIder(fv)]),
    );
    basisVedleggUrlRef.current = vedleggUrler(initialisert);
    endredeRef.current = new Set();
    kjenteVedleggRef.current = new Set(Object.values(basisVedleggRef.current).flat());
  }, [oppgave, alleObjekter, erInitialisert]);

  // Re-hydrer vedlegg-URL-er fra den SIGNERTE queryen (funn 1) — speiler useSjekklisteSkjema.
  // En rå URL fra fersk opplasting/annotering blir ellers stående i lokal state og 401-er i
  // visning. Løft server-signaturen inn i DISPLAY-URL-en for ikke-dirty felt, matchet på rå
  // sti (samme fil, rå→signert). Persistering strippes til rå, så data forgiftes ikke.
  // Rekursivt (`rehydrerSignerteUrler`): også vedlegg i tabellrader (`verdi[].felter[].vedlegg`) —
  // ellers fikk et utløpt radbilde aldri fersk signatur og Annoter feilet (runde 40 steg 5).
  useEffect(() => {
    const serverData = (oppgave?.data ?? {}) as Record<string, unknown>;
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
  }, [oppgave]);

  const hentFeltVerdi = useCallback(
    (objektId: string): FeltVerdi => feltVerdier[objektId] ?? TOM_FELTVERDI,
    [feltVerdier],
  );

  // Tapende verdier notert ved kollisjon — leses fra server-data, vises feltnært.
  const hentTilfoyelser = useCallback(
    (objektId: string): Tilfoyelse[] => {
      const felt = (oppgave?.data as Record<string, { tilfoyelser?: unknown }> | undefined)?.[objektId];
      return Array.isArray(felt?.tilfoyelser) ? (felt!.tilfoyelser as Tilfoyelse[]) : [];
    },
    [oppgave],
  );

  const oppdaterDataMutasjon = trpc.oppgave.oppdaterData.useMutation();

  const lagreIntern = useCallback(async () => {
    if (!oppgaveId) return;

    // Dirty-scopet: send KUN endrede felt + `base` (antatt gammel verdi). Se
    // useSjekklisteSkjema for begrunnelsen. Oppgave er append-only utenfor draft —
    // serveren gjør et forsøk på å endre et utfylt felt om til en tilføyelse.
    const alle = feltVerdierRef.current;
    const sendt = [...endredeRef.current];
    if (sendt.length === 0) return;
    endredeRef.current = new Set();
    for (const id of sendt) iLuftaRef.current.add(id);
    // Skrive-vei-vaksine (funn 1): `feltVerdier` kan bære signerte vedlegg-URL-er (seedet fra
    // den signerte queryen + re-hydrert). Serveren avviser en forgiftet URL i data — strip til
    // rå sti før utsendelse. Speiler useSjekklisteSkjema; mobil holder feltVerdier rå i stedet.
    const data = raaVedleggIData(
      Object.fromEntries(sendt.map((id) => [id, alle[id]]).filter(([, v]) => v !== undefined)),
    ) as Record<string, unknown>;
    const base = Object.fromEntries(sendt.map((id) => [id, basisRef.current[id] ?? null]));
    const sendtVerdier = Object.fromEntries(sendt.map((id) => [id, alle[id]?.verdi ?? null]));
    settLagreStatus("lagrer");

    try {
      const baseVedlegg = Object.fromEntries(sendt.map((id) => [id, basisVedleggRef.current[id] ?? []]));
      const baseVedleggUrl = byggBaseVedleggUrl(baseVedlegg, basisVedleggUrlRef.current);
      const res = await oppdaterDataMutasjon.mutateAsync({ id: oppgaveId, data, base, baseVedlegg, baseVedleggUrl });
      for (const id of sendt) {
        basisVedleggRef.current[id] = vedleggIder(data[id]);
        for (const v of basisVedleggRef.current[id]) kjenteVedleggRef.current.add(v);
        Object.assign(basisVedleggUrlRef.current, vedleggUrler(data[id]));
      }
      for (const id of sendt) basisRef.current[id] = sendtVerdier[id];

      const kollisjoner = (res as { kollisjoner?: { feltId: string }[] })?.kollisjoner ?? [];
      if (kollisjoner.length > 0) {
        settSisteKollisjoner(kollisjoner);
        // Se useSjekklisteSkjema: server-vinneren vises kun hvis feltet ikke er re-dirty
        // (`løsKollisjonsVerdi`), ellers står brukerens tekst. Basis → server alltid.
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

      await utils.oppgave.hentMedId.invalidate({ id: oppgaveId });
      settLagreStatus("lagret");

      if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
      statusTimerRef.current = setTimeout(() => settLagreStatus("idle"), 2000);
    } catch {
      for (const id of sendt) endredeRef.current.add(id);
      settLagreStatus("feil");
      if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
      statusTimerRef.current = setTimeout(() => settLagreStatus("idle"), 3000);
    } finally {
      for (const id of sendt) iLuftaRef.current.delete(id);
    }
  }, [oppgaveId, oppdaterDataMutasjon, utils]);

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

  // Append-only: sjekk om felt er låst for verdi-endring
  const erFeltLåst = useCallback(
    (objektId: string): boolean => låsteFelterRef.current.has(objektId),
    [],
  );

  const settVerdi = useCallback(
    (objektId: string, verdi: unknown) => {
      // Append-only: blokker endring av felt som allerede har verdi
      if (låsteFelterRef.current.has(objektId)) return;
      oppdaterFelt(objektId, { verdi });
    },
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
      // Finn vedleggets URL før fjerning for å slette fra images-tabellen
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

      // Slett fra images-tabellen i bakgrunnen
      if (vedlegg?.url && oppgave?.bestillerFaggruppeId) {
        const projectId = (oppgave as unknown as { template?: { projectId?: string } })?.template?.projectId;
        if (projectId) {
          slettBildeMutation.mutate({ fileUrl: vedlegg.url, projectId });
        }
      }
    },
    [planleggLagring, oppgave, slettBildeMutation],
  );

  // Oppdater ETT vedlegg in-place (bildeannotering). IKKE fjern+legg-til:
  // fjernVedlegg sletter fila på server, som ville drept originalfotoet.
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

  // Rettighet: bruker ny funksjon hvis rettighetInput er gitt, ellers fallback til status-basert
  const rettighet: DokumentRettighet = useMemo(() => {
    if (!oppgave) return "leser";
    if (!rettighetInput) {
      // Fallback: gammel status-basert logikk (for bakoverkompatibilitet / mobil)
      return REDIGERBARE_STATUSER.has(oppgave.status) ? "redigerer" : "leser";
    }
    return utledDokumentRettighet({
      erAdmin: rettighetInput.erAdmin,
      minRolle: rettighetInput.minRolle,
      tillatelser: rettighetInput.tillatelser,
      status: oppgave.status,
      dokumentType: "oppgave",
      harBallen: rettighetInput.harBallen,
      flytRettighet: rettighetInput.flytRettighet,
    });
  }, [oppgave, rettighetInput]);

  const erRedigerbar = rettighet !== "leser";

  return {
    oppgave: oppgave
      ? {
          id: oppgave.id,
          title: oppgave.title,
          status: oppgave.status,
          description: oppgave.description,
          priority: oppgave.priority,
          bestillerFaggruppeId: oppgave.bestillerFaggruppeId,
          utforerFaggruppeId: oppgave.utforerFaggruppeId,
          template: oppgave.template,
          bestillerFaggruppe: oppgave.bestillerFaggruppe,
          utforerFaggruppe: oppgave.utforerFaggruppe,
          number: oppgave.number,
          data: (oppgave.data ?? null) as Record<string, { verdi?: unknown; kommentar?: unknown; vedlegg?: unknown }> | null,
        }
      : undefined,
    erLaster: oppgaveQuery.isLoading,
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
    erFeltLåst,
    valideringsfeil,
    valider,
    lagre,
    erRedigerbar,
    rettighet,
    lagreStatus,
  };
}

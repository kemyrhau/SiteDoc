import { useState, useCallback, useRef, useMemo, useEffect } from "react";
import { AppState } from "react-native";
import { eq } from "drizzle-orm";
import { randomUUID } from "expo-crypto";
import { trpc } from "../lib/trpc";
import { hentDatabase } from "../db/database";
import { oppgaveFeltdata } from "../db/schema";
import { useNettverk } from "../providers/NettverkProvider";
import { useOpplastingsKo } from "../providers/OpplastingsKoProvider";
import { samleSignerteVedleggUrler, resolveSignerteUrler } from "../utils/signerteUrler";
import { avvisningsVarsel, klassifiserLagreFeil, type AvvisningsVarsel } from "../utils/lagreFeil";
import { useAuth } from "../providers/AuthProvider";
import { lokalIsoDato } from "../utils/dato";
import { lagreDokumentSpeil, hentDokumentSpeil } from "../services/dokumentSpeil";
import { utledDokumentRettighet, beregnLaasteFelter, nesteBildeNr, nummererRepeaterBilder, sammenstillMedLokaleVedlegg, erObjektSynlig, løsKollisjonsVerdi, velgDokumentVisning, vedleggIder, vedleggUrler, byggBaseVedleggUrl, taInnNyeVedlegg, harLokaltVedlegg, raaVedleggIData } from "@sitedoc/shared";
import { erstattetVedlegg, type AnnoteringsFelter } from "../lib/annoteringLagring";
import { anvendOpplasting } from "../lib/originalOpplasting";
import { lagreUtvalg } from "../lib/lagreUtvalg";
import { velgVedleggBasis, baseVedleggFor, leggTilKjentVedlegg, lesVedleggBasis, skrivVedleggBasis, type KladdBasis } from "../lib/vedleggBasis";
import { tilOppgaveVisning } from "../lib/oppgaveVisning";
import type { DokumentRettighet, DokumentflytRolle } from "@sitedoc/shared";
import type { Vedlegg, FeltVerdi, Tilfoyelse } from "./useSjekklisteSkjema";

type LagreStatus = "idle" | "lagrer" | "lagret" | "feil";
type SynkStatus = "synkronisert" | "lokalt_lagret" | "synkroniserer";

/** Rettighetsinfo — valgfri for bakoverkompatibilitet */
export interface RettighetInput {
  erAdmin: boolean;
  minRolle: DokumentflytRolle | null | undefined;
  tillatelser: Set<string>;
  harBallen: boolean;
  flytRettighet?: "redigerer" | "leser";
}

interface RapportObjekt {
  id: string;
  type: string;
  label: string;
  required: boolean;
  config: Record<string, unknown>;
  sortOrder: number;
  parentId: string | null;
}

const TOM_FELTVERDI: FeltVerdi = { verdi: null, kommentar: "", vedlegg: [] };

// Typer som ikke har utfyllbar verdi
const DISPLAY_TYPER = new Set(["heading", "subtitle"]);

// Typer som kan auto-fylles
const AUTO_FILL_TYPER = new Set(["date", "date_time", "person", "company", "drawing_position"]);

export interface UseOppgaveSkjemaResultat {
  oppgave: {
    id: string;
    title: string;
    status: string;
    priority: string;
    description: string | null;
    number: number | null;
    subject: string | null;
    template: {
      id: string;
      name: string;
      prefix: string | null;
      objects: RapportObjekt[];
    };
    bestillerFaggruppe: { id: string; name: string } | null;
    utforerFaggruppe: { id: string; name: string } | null;
    drawing?: { id: string; name: string; drawingNumber?: string | null } | null;
    checklist?: { id: string; number?: number | null; title: string; template?: { prefix?: string | null; name?: string | null } | null } | null;
  } | undefined;
  erLaster: boolean;
  hentFeltVerdi: (objektId: string) => FeltVerdi;
  /** Tapende verdier notert ved kollisjon, pr. felt (feltnær visning). */
  hentTilfoyelser: (objektId: string) => Tilfoyelse[];
  /** Felt som nettopp fikk en kollisjons-tilføyelse (live-varsel); tømmes av `avvisKollisjoner`. */
  sisteKollisjoner: { feltId: string }[];
  avvisKollisjoner: () => void;
  /** Godkjent-låsen avviste en vedlegg-endring permanent (ingen retry); vis ÉN melding. */
  /** Melding ved permanent avvisning (i18n-nøkkel), eller null. Godkjent-teksten bare på avsluttet dokument. */
  avvisningVarsel: AvvisningsVarsel | null;
  lukkAvvisningVarsel: () => void;
  settVerdi: (objektId: string, verdi: unknown) => void;
  settKommentar: (objektId: string, kommentar: string) => void;
  leggTilVedlegg: (objektId: string, vedlegg: Vedlegg) => void;
  fjernVedlegg: (objektId: string, vedleggId: string) => void;
  erstattVedlegg: (objektId: string, vedleggId: string, nyUrl: string, nyttFilnavn: string, annotering?: AnnoteringsFelter) => void;
  flyttVedlegg: (objektId: string, vedleggId: string, retning: "opp" | "ned") => void;
  erSynlig: (objekt: RapportObjekt) => boolean;
  /** Append-only: felt med server-bekreftet verdi er låst for verdi-endring */
  erFeltLåst: (objektId: string) => boolean;
  valideringsfeil: Record<string, string>;
  valider: () => boolean;
  lagre: () => Promise<void>;
  erLagrer: boolean;
  harEndringer: boolean;
  erRedigerbar: boolean;
  rettighet: DokumentRettighet;
  lagreStatus: LagreStatus;
  synkStatus: SynkStatus;
  /** Offline-lesing fase 2: rendrer fra speilet (query offline/feilet), tvungen lesemodus. */
  offlineModus: boolean;
  /** Unix ms da speilet ble hentet — «viser lagret versjon fra {tid}». null online. */
  offlineHentetVed: number | null;
  /** Offline/feilet OG dokumentet er ikke i speilet → vis «ikke lastet ned», ikke spinner. */
  offlineIkkeLastet: boolean;
}

const REDIGERBARE_STATUSER = new Set(["draft", "received", "in_progress"]);

// --- SQLite-hjelpere ---

function lesSQLiteFeltdata(oppgaveId: string): Record<string, FeltVerdi> | null {
  try {
    const db = hentDatabase();
    if (!db) return null;
    const rader = db
      .select()
      .from(oppgaveFeltdata)
      .where(eq(oppgaveFeltdata.oppgaveId, oppgaveId))
      .all();
    if (rader.length === 0) return null;
    return JSON.parse(rader[0]!.feltVerdier) as Record<string, FeltVerdi>;
  } catch {
    return null;
  }
}

/** Kladdens lagrede vedlegg-basis (slett bilde, lib/vedleggBasis.ts); null = ingen/eldre kladd. */
function lesSQLiteVedleggBasis(oppgaveId: string): KladdBasis | null {
  try {
    const db = hentDatabase();
    if (!db) return null;
    const rader = db
      .select({ basisVedlegg: oppgaveFeltdata.basisVedlegg })
      .from(oppgaveFeltdata)
      .where(eq(oppgaveFeltdata.oppgaveId, oppgaveId))
      .all();
    return lesVedleggBasis(rader[0]?.basisVedlegg);
  } catch {
    return null;
  }
}

function erSQLiteSynkronisert(oppgaveId: string): boolean {
  try {
    const db = hentDatabase();
    if (!db) return true;
    const rader = db
      .select({ erSynkronisert: oppgaveFeltdata.erSynkronisert })
      .from(oppgaveFeltdata)
      .where(eq(oppgaveFeltdata.oppgaveId, oppgaveId))
      .all();
    if (rader.length === 0) return true;
    return rader[0]!.erSynkronisert;
  } catch {
    return true;
  }
}

function skrivTilSQLite(
  oppgaveId: string,
  feltVerdier: Record<string, FeltVerdi>,
  synkronisert: boolean,
  basisVedlegg: KladdBasis,
) {
  try {
    const db = hentDatabase();
    if (!db) return;
    const json = JSON.stringify(feltVerdier);
    const basisJson = skrivVedleggBasis(basisVedlegg);
    const rader = db
      .select({ id: oppgaveFeltdata.id })
      .from(oppgaveFeltdata)
      .where(eq(oppgaveFeltdata.oppgaveId, oppgaveId))
      .all();

    if (rader.length > 0) {
      db.update(oppgaveFeltdata)
        .set({
          feltVerdier: json,
          basisVedlegg: basisJson,
          erSynkronisert: synkronisert,
          sistEndretLokalt: Date.now(),
          ...(synkronisert ? { sistSynkronisert: Date.now() } : {}),
        })
        .where(eq(oppgaveFeltdata.id, rader[0]!.id))
        .run();
    } else {
      db.insert(oppgaveFeltdata)
        .values({
          id: randomUUID(),
          oppgaveId,
          feltVerdier: json,
          basisVedlegg: basisJson,
          erSynkronisert: synkronisert,
          sistEndretLokalt: Date.now(),
          sistSynkronisert: synkronisert ? Date.now() : null,
        })
        .run();
    }
  } catch (feil) {
    console.warn("SQLite skriving feilet:", feil);
  }
}

export function useOppgaveSkjema(oppgaveId: string, rettighetInput?: RettighetInput): UseOppgaveSkjemaResultat {
  const [feltVerdier, settFeltVerdier] = useState<Record<string, FeltVerdi>>({});
  const [valideringsfeil, settValideringsfeil] = useState<Record<string, string>>({});
  const [harEndringer, settHarEndringer] = useState(false);
  const [erInitialisert, settErInitialisert] = useState(false);
  const [lagreStatus, settLagreStatus] = useState<LagreStatus>("idle");
  const [synkStatus, settSynkStatus] = useState<SynkStatus>("synkronisert");
  const lagreTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const statusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Ref for å unngå stale closure i lagreIntern
  const feltVerdierRef = useRef(feltVerdier);
  feltVerdierRef.current = feltVerdier;

  // Kollisjons-deteksjon (diff-basert dirty-scoping) — se useSjekklisteSkjema for modellen.
  // Base = server-basis pr. felt; oppgave er append-only utenfor draft, så et forsøk på å
  // endre et utfylt felt blir en tilføyelse på serveren.
  const basisRef = useRef<Record<string, FeltVerdi>>({});
  // Slett bilde: vedlegg-id-ene klienten KJENTE pr. felt → `baseVedlegg`. Egen fra `basisRef`:
  // med usynket kladd er den kladdens lagrede basis, ikke serverens nåværende vedlegg (et bilde en
  // annen la til mens vi var offline, skal ikke slettes). Url-ene pr. vedlegg gir `baseVedleggUrl`
  // (rydd pil-kopi). Lagres i SQLite med kladden.
  const vedleggBasisRef = useRef<KladdBasis>({ ider: {}, urler: {} });
  // Hent bilder andre har lagret (ORDRE 2026-12-05): alle vedlegg-id-er klienten har kjent. Et kjent
  // vedlegg tas aldri inn igjen — det er slettet her eller av en annen.
  const kjenteVedleggRef = useRef<Set<string>>(new Set());
  // Lagring pågår: innhentingen venter til neste henting (kladden skal ikke skrives under sendingen).
  const lagrerNaaRef = useRef(false);
  const [sisteKollisjoner, settSisteKollisjoner] = useState<{ feltId: string }[]>([]);
  const [avvisningVarsel, settAvvisningVarsel] = useState<AvvisningsVarsel | null>(null);

  // Append-only: felt som hadde server-bekreftet verdi ved init er låst.
  // Beregnes ALLTID fra server-data, aldri fra lokal usynkronisert SQLite-verdi.
  const låsteFelterRef = useRef<Set<string>>(new Set());

  const { erPaaNettet } = useNettverk();
  const { registrerCallback } = useOpplastingsKo();
  const { bruker } = useAuth();
  const userId = bruker?.id;

  // tRPC utils for å invalidere query-cache etter lagring
  const utils = trpc.useUtils();

  // Hent oppgavedata
  const oppgaveQuery = trpc.oppgave.hentMedId.useQuery(
    { id: oppgaveId },
    { enabled: !!oppgaveId },
  );

  type OppgaveData = UseOppgaveSkjemaResultat["oppgave"] & {
    data: Record<string, unknown> | null;
    drawingId?: string | null;
    positionX?: number | null;
    positionY?: number | null;
    bestillerFaggruppeId?: string;
  };

  // Cast for å unngå TS2589
  const serverOppgave = oppgaveQuery.data as OppgaveData | undefined;

  // Offline-LESING fase 2: write-through — hver gang query lykkes MED nett, speil
  // svaret (signaturer strippes i tjenesten). Ingen ekstra nettkall.
  useEffect(() => {
    if (oppgaveQuery.isSuccess && oppgaveQuery.data && userId) {
      // projectId ligger nested (`bestillerFaggruppe.projectId`, HMS-fallback `template.projectId`),
      // ikke top-level — samme serversti som tilgangssjekkens `hentProsjektId`. Uten dette lagres
      // speilet med tom scope og per-prosjekt-tellingen ser det aldri. Feltfunn 2026-10-04.
      const d = oppgaveQuery.data as { id?: string; bestillerFaggruppe?: { projectId?: string } | null; template?: { projectId?: string } | null };
      if (d.id) lagreDokumentSpeil("oppgave", d.id, d.bestillerFaggruppe?.projectId ?? d.template?.projectId ?? "", userId, oppgaveQuery.data);
    }
    // `dataUpdatedAt` (primitiv) i stedet for `oppgaveQuery.data` i deps: den dype
    // tRPC-typen i deps-arrayen trigger TS2589, og tidsstempelet er en bedre trigger.
  }, [oppgaveQuery.isSuccess, oppgaveQuery.dataUpdatedAt, userId]);

  // Offline-fallback: uten bekreftet server-svar, les speilet (bruker-filtrert).
  const speil = useMemo(
    () =>
      !oppgaveQuery.isSuccess && userId
        ? hentDokumentSpeil("oppgave", oppgaveId, userId)
        : null,
    [oppgaveQuery.isSuccess, oppgaveId, userId],
  );

  // Visningskilde via den delte predikaten. 🔴 AVVIK Q5: online-venting gir IKKE
  // offline-modus — skjermen spinner, online-atferd uendret.
  const { offlineModus, offlineIkkeLastet } = velgDokumentVisning({
    erPaaNettet,
    serverBekreftet: oppgaveQuery.isSuccess,
    erFeilet: oppgaveQuery.isError,
    erPauset: oppgaveQuery.fetchStatus === "paused",
    harSpeil: !!speil,
  });

  // Effektiv data: server når bekreftet, ellers speilet i tvungen lesemodus.
  const oppgave: OppgaveData | undefined = oppgaveQuery.isSuccess
    ? serverOppgave
    : offlineModus
      ? (speil!.dokument as OppgaveData)
      : undefined;
  // Status ved avvisningen avgjør meldingen (ORDRE 6); ref så lagreIntern ikke bytter identitet.
  const statusRef = useRef<string | undefined>(undefined);
  statusRef.current = oppgave?.status;

  const alleObjekter = useMemo(
    () => (oppgave?.template?.objects ?? []) as RapportObjekt[],
    [oppgave],
  );

  // Initialiser feltVerdier — SQLite først, så server, med auto-fill
  useEffect(() => {
    if (!oppgave || erInitialisert) return;

    const eksisterendeData = (oppgave.data ?? {}) as Record<string, Record<string, unknown>>;

    // Append-only: lås felt som allerede har server-bekreftet verdi (delt kilde).
    // Alltid fra server-data — usynket lokal kladd forblir redigerbar. Draft
    // (utkast) låser ingenting: felt låses FØRST etter sending (status ≠ "draft"),
    // paritet med web-hooken (Vedtak B). Uten denne status-en ble et felt fylt i
    // utkast låst så snart det var synket (befaring-feltfunn 2026-10-20).
    låsteFelterRef.current = beregnLaasteFelter(eksisterendeData, oppgave.status);

    // Basis = serverens verdi pr. felt (grunnlag for kollisjons-deteksjon) — uansett init-gren.
    const serverBasis: Record<string, FeltVerdi> = {};
    for (const objekt of alleObjekter) {
      if (DISPLAY_TYPER.has(objekt.type)) continue;
      const lagret = eksisterendeData[objekt.id];
      serverBasis[objekt.id] = lagret
        ? { verdi: lagret.verdi ?? null, kommentar: (lagret.kommentar as string) ?? "", vedlegg: (lagret.vedlegg as Vedlegg[]) ?? [] }
        : { ...TOM_FELTVERDI };
    }
    basisRef.current = serverBasis;

    // Prøv SQLite først (instant, <10ms)
    const sqliteData = lesSQLiteFeltdata(oppgaveId);
    const sqliteSynkronisert = erSQLiteSynkronisert(oppgaveId);

    const kladdBrukes = !!sqliteData && !sqliteSynkronisert;
    vedleggBasisRef.current = velgVedleggBasis({
      server: serverBasis,
      kladd: kladdBrukes ? sqliteData : null,
      lagret: kladdBrukes ? lesSQLiteVedleggBasis(oppgaveId) : null,
    });

    if (sqliteData && !sqliteSynkronisert) {
      // SQLite har usynkroniserte lokale endringer — bruk dem
      settFeltVerdier(sqliteData);
      settErInitialisert(true);
      settSynkStatus("lokalt_lagret");
      return;
    }

    // Bruk server-data (eller SQLite hvis synkronisert)
    const initialisert: Record<string, FeltVerdi> = {};
    const harServerData = Object.keys(eksisterendeData).length > 0;

    // Vær-anker: første date/date_time-felt i en mal som har værfelt. Skal IKKE
    // prefylles til i dag — værsnapshotet forankres i befaringstidspunktet brukeren
    // aktivt setter (Kenneth-vedtak 2026-08-16). Andre datofelter prefylles som før.
    const vaerAnkerId = alleObjekter.some((o) => o.type === "weather")
      ? alleObjekter.find(
          (o) => o.type === "date" || o.type === "date_time",
        )?.id
      : undefined;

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
        // Auto-fill for nye oppgaver uten eksisterende data
        let autoVerdi: unknown = null;

        if (
          !harServerData &&
          AUTO_FILL_TYPER.has(objekt.type) &&
          objekt.id !== vaerAnkerId
        ) {
          switch (objekt.type) {
            case "date":
              autoVerdi = lokalIsoDato(new Date()); // lokal dato, ikke UTC (ordre (17) P4)
              break;
            case "date_time":
              autoVerdi = new Date().toISOString();
              break;
            case "person":
              autoVerdi = bruker?.id ?? null;
              break;
            case "company":
              autoVerdi = oppgave.bestillerFaggruppeId ?? null;
              break;
            case "drawing_position":
              if (oppgave.drawingId && oppgave.positionX != null && oppgave.positionY != null) {
                autoVerdi = {
                  drawingId: oppgave.drawingId,
                  positionX: oppgave.positionX,
                  positionY: oppgave.positionY,
                  drawingName: oppgave.drawing?.name ?? null,
                };
              }
              break;
          }
        }

        initialisert[objekt.id] = {
          verdi: autoVerdi,
          kommentar: "",
          vedlegg: [],
        };
      }
    }

    // 🔴 Init-sammenstilling (funn C, paritet med sjekkliste): server er base,
    // MEN felt som fortsatt har et lokalt (uleverte) vedlegg tas fra SQLite.
    // `utelatFeltMedLokaleVedlegg` holdt dem utenfor server-payloaden med vilje —
    // så serverens manglende/tomme versjon skal ikke overskrive det brukeren la
    // inn. Uten dette forsvinner bilder ved «pil tilbake» → gjeninngang.
    const sammenstilt = sammenstillMedLokaleVedlegg(initialisert, sqliteData);
    const harLokaleVedlegg = sammenstilt !== initialisert;

    settFeltVerdier(sammenstilt);
    settErInitialisert(true);

    // Lagre til SQLite (synkronisert med server-data, eller lokalt_lagret med
    // auto-fill). Har vi lokale vedlegg, er dokumentet IKKE fullt synket — så
    // flagget ikke lyver og neste init tar SQLite-grenen (ellers gjentar tapet seg).
    const harAutoFylt = !harServerData && alleObjekter.some(
      (o) => !DISPLAY_TYPER.has(o.type) && AUTO_FILL_TYPER.has(o.type) && initialisert[o.id]?.verdi != null,
    );
    const altSynket = !harAutoFylt && !harLokaleVedlegg;
    skrivTilSQLite(oppgaveId, sammenstilt, altSynket, vedleggBasisRef.current);
    settSynkStatus(altSynket ? "synkronisert" : "lokalt_lagret");
  }, [oppgave, alleObjekter, erInitialisert, oppgaveId, bruker?.id]);

  // Lytt på opplastingsfullføringer — oppdater vedlegg-URL i minnet
  useEffect(() => {
    const avregistrer = registrerCallback(
      (dokumentId, dokumentType, _objektId, vedleggId, serverUrl, opplasting) => {
        if (dokumentType !== "oppgave" || dokumentId !== oppgaveId) return false;

        // Kanonisk vedlegg-oppdatering (topp-nivå + repeater-rader, begge radformer — se
        // `@sitedoc/shared` repeaterRad.ts). Én regel for SQLite og skjerm: `anvendOpplasting`
        // (url, en lokal originalUrl som byttes, eller utflating når originalen er tapt).
        // Returverdien sier om skjermen tok hendelsen: køen sletter ikke en originals lokalfil
        // før SQLite eller en montert skjerm har tatt server-URL-en (RETUR M1).
        const tok = anvendOpplasting(feltVerdierRef.current, vedleggId, serverUrl, opplasting) !== feltVerdierRef.current;
        // Bildet ligger nå på serveren: kjent i feltet som bærer det, så en sletting før feltet ble
        // sendt når serveren (`baseVedlegg`, runde 40 RETUR 2). Lagres i kladden med neste skriving.
        if (opplasting?.hendelse !== "originalTapt") leggTilKjentVedlegg(vedleggBasisRef.current, feltVerdierRef.current, vedleggId);
        settFeltVerdier((prev) => anvendOpplasting(prev, vedleggId, serverUrl, opplasting));
        // Trigger server-synk slik at oppdatert URL lagres i PostgreSQL
        planleggLagringRef.current?.();
        return tok;
      },
    );
    return avregistrer;
  }, [oppgaveId, registrerCallback]);

  // Hent bilder andre har lagret (ORDRE 2026-12-05, Kenneth: «bildene dukker opp i felt du ikke har
  // endret selv»). Ved hver ny henting (fokus via AppState → focusManager, invalidering etter egen
  // lagring) tas serverens ukjente vedlegg inn i felt og tabellceller som er like basisen, uten
  // lokale vedlegg, og ikke mens en lagring pågår. Basisen følger med, så neste lagring av feltet
  // kjenner bildet og aldri sletter det. Kladden skrives med uendret synk-flagg.
  useEffect(() => {
    if (!erInitialisert || !oppgaveQuery.isSuccess || lagrerNaaRef.current) return;
    const serverData = (serverOppgave?.data ?? {}) as Record<string, unknown>;
    const lokal = feltVerdierRef.current;
    const { sendes } = lagreUtvalg(lokal, basisRef.current, vedleggBasisRef.current.ider);
    // Alt i vedlegg-basisen er kjent (første kjøring er rett etter init, før brukeren har slettet noe).
    for (const v of Object.values(vedleggBasisRef.current.ider).flat()) kjenteVedleggRef.current.add(v);
    let endret = false;
    const neste: Record<string, FeltVerdi> = { ...lokal };
    for (const [id, fv] of Object.entries(lokal)) {
      if (id in sendes || harLokaltVedlegg(fv)) continue;
      const ny = taInnNyeVedlegg(fv, raaVedleggIData(serverData[id]), kjenteVedleggRef.current);
      if (ny === fv) continue;
      endret = true;
      neste[id] = ny;
      basisRef.current[id] = ny;
      vedleggBasisRef.current.ider[id] = vedleggIder(ny);
      Object.assign(vedleggBasisRef.current.urler, vedleggUrler(ny));
      for (const v of vedleggIder(ny)) kjenteVedleggRef.current.add(v);
    }
    if (!endret) return;
    feltVerdierRef.current = neste;
    settFeltVerdier(neste);
    skrivTilSQLite(oppgaveId, lagreUtvalg(neste, basisRef.current).data, erSQLiteSynkronisert(oppgaveId), vedleggBasisRef.current);
  }, [erInitialisert, oppgaveQuery.isSuccess, oppgaveQuery.dataUpdatedAt, oppgaveId]);

  // Signerte vedlegg-URL-er fra server-emisjonen (private bilder). Kun visning —
  // `feltVerdier` beholder rå URL så synk ikke forgifter data. Se signerteUrler.ts.
  const signerteUrler = useMemo(() => {
    const m = new Map<string, string>();
    samleSignerteVedleggUrler((oppgave as { data?: unknown } | undefined)?.data, m);
    return m;
  }, [oppgave]);

  const hentFeltVerdi = useCallback(
    (objektId: string): FeltVerdi => {
      const fv = feltVerdier[objektId] ?? TOM_FELTVERDI;
      return resolveSignerteUrler(fv, signerteUrler);
    },
    [feltVerdier, signerteUrler],
  );

  // Tapende verdier notert ved kollisjon — leses fra server-data, vises feltnært.
  const hentTilfoyelser = useCallback(
    (objektId: string): Tilfoyelse[] => {
      const felt = (oppgave?.data as Record<string, { tilfoyelser?: unknown }> | undefined)?.[objektId];
      return Array.isArray(felt?.tilfoyelser) ? (felt!.tilfoyelser as Tilfoyelse[]) : [];
    },
    [oppgave],
  );

  // Lagre til server
  const oppdaterDataMutasjon = trpc.oppgave.oppdaterData.useMutation();

  const lagreIntern = useCallback(async () => {
    if (!oppgaveId) return;
    lagrerNaaRef.current = true;
    try {
      // Rensede data (ORDRE 5): signerte `/uploads/`-URL-er avvises av serveren for hele feltet.
      const { data, sendes: utenLokale } = lagreUtvalg(feltVerdierRef.current, basisRef.current, vedleggBasisRef.current.ider);

      // 1. Skriv til SQLite umiddelbart (alltid suksess)
      skrivTilSQLite(oppgaveId, data, false, vedleggBasisRef.current);
      settLagreStatus("lagret");
      settSynkStatus("lokalt_lagret");

      if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
      statusTimerRef.current = setTimeout(() => settLagreStatus("idle"), 2000);

      // 2. Prøv server-sync hvis online. Dirty-scopet: kun felt som avviker fra server-
      //    basis + `base`. Utelat felt med fortsatt-lokale vedlegg (file://) — de skal aldri
      //    lande på server; køen skriver den varige server-URL-en via `settVedleggUrl`.
      if (erPaaNettet) {
        const sendteIder = Object.keys(utenLokale);

        if (sendteIder.length === 0) {
          settHarEndringer(false);
          skrivTilSQLite(oppgaveId, data, true, vedleggBasisRef.current);
          settSynkStatus("synkronisert");
          return;
        }

        const base = Object.fromEntries(sendteIder.map((id) => [id, basisRef.current[id]?.verdi ?? null]));
        settSynkStatus("synkroniserer");
        try {
          const res = await oppdaterDataMutasjon.mutateAsync({
            id: oppgaveId,
            data: utenLokale,
            base,
            // Slett bilde: vedleggene vi kjente pr. felt — serveren sletter bare disse (api.md).
            baseVedlegg: baseVedleggFor(sendteIder, vedleggBasisRef.current.ider),
            // Rydd pil-kopi: url-en vi kjente pr. vedlegg i de sendte feltene (api.md).
            baseVedleggUrl: byggBaseVedleggUrl(baseVedleggFor(sendteIder, vedleggBasisRef.current.ider), vedleggBasisRef.current.urler),
          });
          for (const id of sendteIder) {
            // Id-er som forlater basisen (slettet her og sendt), forblir kjente: en eldre henting tar dem ikke inn igjen (gate F).
            for (const v of vedleggBasisRef.current.ider[id] ?? []) kjenteVedleggRef.current.add(v);
            basisRef.current[id] = data[id];
            vedleggBasisRef.current.ider[id] = vedleggIder(data[id]);
              Object.assign(vedleggBasisRef.current.urler, vedleggUrler(data[id]));
          for (const v of vedleggBasisRef.current.ider[id]) kjenteVedleggRef.current.add(v);
          }

          const kollisjoner = (res as { kollisjoner?: { feltId: string }[] })?.kollisjoner ?? [];
          if (kollisjoner.length > 0) {
            settSisteKollisjoner(kollisjoner);
            // Se useSjekklisteSkjema: server-vinneren vises kun hvis feltet ikke er re-dirty
            // (`løsKollisjonsVerdi`, delt med web), ellers står brukerens tekst. `data[feltId]`
            // = det vi sendte. Basis → server-verdi alltid.
            const serverData = (res as { data?: Record<string, { verdi?: unknown }> }).data ?? {};
            settFeltVerdier((prev) => {
              const oppd = { ...prev };
              for (const { feltId } of kollisjoner) {
                const serverVerdi = serverData[feltId]?.verdi ?? null;
                const naavaerende = (prev[feltId] ?? TOM_FELTVERDI).verdi ?? null;
                const { verdi } = løsKollisjonsVerdi({ naavaerende, sendt: data[feltId]?.verdi ?? null, server: serverVerdi });
                oppd[feltId] = { ...(prev[feltId] ?? TOM_FELTVERDI), verdi };
                basisRef.current[feltId] = { ...(prev[feltId] ?? TOM_FELTVERDI), verdi: serverVerdi };
              }
              return oppd;
            });
          }

          await utils.oppgave.hentMedId.invalidate({ id: oppgaveId });
          settHarEndringer(false);

          // Marker som synkronisert i SQLite
          skrivTilSQLite(oppgaveId, data, true, vedleggBasisRef.current);
          settSynkStatus("synkronisert");
        } catch (feil) {
          if (klassifiserLagreFeil(feil) === "permanent") {
            // Godkjent-lås (eller annen vakt-avvisning): forespørselen kan ALDRI lykkes.
            // Avansér basis for de avviste feltene så de ikke er dirty → ingen ny retry.
            // Behold lokal data (SQLite + annotert fil) urørt. Vis ÉN melding.
            // Også vedlegg-basisen (gate E @ 5c8cf4f9): ellers ser `lagreUtvalg` et kjent vedlegg som
            // mangler lokalt og sender det avviste feltet med hver lagring — da avvises alt.
            for (const id of sendteIder) {
              basisRef.current[id] = data[id];
              vedleggBasisRef.current.ider[id] = vedleggIder(data[id]);
            }
            settHarEndringer(false);
            settSynkStatus("synkronisert");
            settAvvisningVarsel(avvisningsVarsel(statusRef.current));
          } else {
            // Nett-/transientfeil — data er trygg i SQLite, retry neste online-tick.
            settSynkStatus("lokalt_lagret");
          }
        }
      }
    } finally {
      lagrerNaaRef.current = false;
    }
  }, [oppgaveId, erPaaNettet, oppdaterDataMutasjon, utils]);

  // Refs for stabile funksjonsreferanser — bryter dependency-kaskaden
  const lagreInternRef = useRef(lagreIntern);
  lagreInternRef.current = lagreIntern;

  const planleggLagring = useCallback(() => {
    if (lagreTimerRef.current) clearTimeout(lagreTimerRef.current);
    lagreTimerRef.current = setTimeout(() => {
      lagreInternRef.current();
    }, 2000);
  }, []);

  const planleggLagringRef = useRef(planleggLagring);
  planleggLagringRef.current = planleggLagring;

  const lagre = useCallback(async () => {
    if (lagreTimerRef.current) {
      clearTimeout(lagreTimerRef.current);
      lagreTimerRef.current = null;
    }
    await lagreInternRef.current();
  }, []);

  // Synk til server når nett kommer tilbake
  useEffect(() => {
    if (erPaaNettet && erInitialisert && synkStatus === "lokalt_lagret") {
      lagreInternRef.current();
    }
  }, [erPaaNettet, erInitialisert, synkStatus]);

  // Ventende auto-lagring (debounce 2 s) skrives synkront til SQLite når skjermen
  // forlates (unmount — også sveip-tilbake/`beforeRemove`, som går utenom
  // `håndterTilbake`) og når appen går i bakgrunnen. Kun den synkrone delen:
  // server-synken tas av «nett tilbake»-effekten over eller ved neste åpning
  // (usynket SQLite leses inn). Ingen setState ved unmount. (C4, Redesign 2026-11-13)
  useEffect(() => {
    const flushVentende = (): boolean => {
      if (!lagreTimerRef.current) return false;
      clearTimeout(lagreTimerRef.current);
      lagreTimerRef.current = null;
      if (!oppgaveId) return false;
      skrivTilSQLite(oppgaveId, lagreUtvalg(feltVerdierRef.current, basisRef.current, vedleggBasisRef.current.ider).data, false, vedleggBasisRef.current);
      return true;
    };
    const abonnement = AppState.addEventListener("change", (tilstand) => {
      if (tilstand !== "active" && flushVentende()) settSynkStatus("lokalt_lagret");
    });
    return () => {
      abonnement.remove();
      flushVentende();
    };
  }, [oppgaveId]);

  // Oppdater én nøkkel i et felt og planlegg auto-lagring
  const oppdaterFelt = useCallback(
    (objektId: string, oppdatering: Partial<FeltVerdi>) => {
      settFeltVerdier((prev) => {
        let oppd = oppdatering;
        // Funksjonell verdi (updater): løs mot FORRIGE verdi. Race-fri append fra
        // repeater — sekvensiell batch akkumulerer uansett render-timing. Brukes av
        // RepeaterObjekt.leggTilVedlegg (delt komponent, samme sti for oppgave).
        if (typeof oppd.verdi === "function") {
          const forrige = prev[objektId]?.verdi;
          oppd = { ...oppd, verdi: (oppd.verdi as (p: unknown) => unknown)(forrige) };
        }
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
      settHarEndringer(true);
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
      settHarEndringer(true);
      planleggLagring();
    },
    [planleggLagring],
  );

  const fjernVedlegg = useCallback(
    (objektId: string, vedleggId: string) => {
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
      settHarEndringer(true);
      planleggLagring();
    },
    [planleggLagring],
  );

  const erstattVedlegg = useCallback(
    (objektId: string, vedleggId: string, nyUrl: string, nyttFilnavn: string, annotering?: AnnoteringsFelter) => {
      settFeltVerdier((prev) => {
        const nåværende = prev[objektId] ?? TOM_FELTVERDI;
        return {
          ...prev,
          [objektId]: {
            ...nåværende,
            // Ikke-destruktivt (funn d) + lag og original fra annoteringsflaten (2026-10-28).
            vedlegg: nåværende.vedlegg.map((v) =>
              v.id === vedleggId ? erstattetVedlegg(v, nyUrl, nyttFilnavn, annotering) : v,
            ),
          },
        };
      });
      settHarEndringer(true);
      planleggLagring();
    },
    [planleggLagring],
  );

  const flyttVedlegg = useCallback(
    (objektId: string, vedleggId: string, retning: "opp" | "ned") => {
      settFeltVerdier((prev) => {
        const nåværende = prev[objektId] ?? TOM_FELTVERDI;
        const liste = [...nåværende.vedlegg];
        const idx = liste.findIndex((v) => v.id === vedleggId);
        if (idx < 0) return prev;
        const nyIdx = retning === "opp" ? idx - 1 : idx + 1;
        if (nyIdx < 0 || nyIdx >= liste.length) return prev;
        [liste[idx], liste[nyIdx]] = [liste[nyIdx], liste[idx]];
        return {
          ...prev,
          [objektId]: { ...nåværende, vedlegg: liste },
        };
      });
      settHarEndringer(true);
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
    if (!oppgave) return "leser";
    if (!rettighetInput) {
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

  // Tvungen lesemodus offline — aldri redigerbar fra speilet, uansett rettighet (LES-vedtaket).
  const erRedigerbar = !offlineModus && rettighet !== "leser";

  return {
    oppgave: oppgave ? tilOppgaveVisning(oppgave) : undefined,
    // Spinner kun mens vi faktisk venter online uten speil (ellers evig spinner uten nett).
    erLaster: oppgaveQuery.isLoading && !offlineModus && !offlineIkkeLastet,
    hentFeltVerdi,
    hentTilfoyelser,
    sisteKollisjoner,
    avvisKollisjoner: () => settSisteKollisjoner([]),
    avvisningVarsel,
    lukkAvvisningVarsel: () => settAvvisningVarsel(null),
    settVerdi,
    settKommentar,
    leggTilVedlegg,
    fjernVedlegg,
    erstattVedlegg,
    flyttVedlegg,
    erSynlig,
    erFeltLåst,
    valideringsfeil,
    valider,
    lagre,
    erLagrer: oppdaterDataMutasjon.isPending,
    harEndringer,
    erRedigerbar,
    rettighet,
    lagreStatus,
    synkStatus,
    offlineModus,
    offlineHentetVed: speil?.hentetVed ?? null,
    offlineIkkeLastet,
  };
}

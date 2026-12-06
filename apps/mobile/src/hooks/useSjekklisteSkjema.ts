import { useState, useCallback, useRef, useMemo, useEffect } from "react";
import { AppState } from "react-native";
import { eq } from "drizzle-orm";
import { randomUUID } from "expo-crypto";
import { trpc } from "../lib/trpc";
import { hentDatabase } from "../db/database";
import { sjekklisteFeltdata } from "../db/schema";
import { useNettverk } from "../providers/NettverkProvider";
import { useOpplastingsKo } from "../providers/OpplastingsKoProvider";
import { useAuth } from "../providers/AuthProvider";
import { samleSignerteVedleggUrler, resolveSignerteUrler } from "../utils/signerteUrler";
import { avvisningsVarsel, klassifiserLagreFeil, type AvvisningsVarsel } from "../utils/lagreFeil";
import { lagreDokumentSpeil, hentDokumentSpeil } from "../services/dokumentSpeil";
import { utledDokumentRettighet, nesteBildeNr, nummererRepeaterBilder, sammenstillMedLokaleVedlegg, erObjektSynlig, løsKollisjonsVerdi, velgDokumentVisning, vedleggIder, vedleggUrler, byggBaseVedleggUrl, taInnNyeVedlegg, harLokaltVedlegg, raaVedleggIData } from "@sitedoc/shared";
import { erstattetVedlegg, type AnnoteringsFelter } from "../lib/annoteringLagring";
import { anvendOpplasting } from "../lib/originalOpplasting";
import { lagreUtvalg } from "../lib/lagreUtvalg";
import { velgVedleggBasis, baseVedleggFor, leggTilKjentVedlegg, lesVedleggBasis, skrivVedleggBasis, type KladdBasis } from "../lib/vedleggBasis";
import type { DokumentRettighet, AnnoteringsLag } from "@sitedoc/shared";
import type { RettighetInput } from "./useOppgaveSkjema";
import { lokalIsoDato } from "../utils/dato";

type LagreStatus = "idle" | "lagrer" | "lagret" | "feil";
type SynkStatus = "synkronisert" | "lokalt_lagret" | "synkroniserer";

export interface Vedlegg {
  id: string;
  type: "bilde" | "fil";
  url: string;
  filnavn: string;
  opprettet?: string;
  // Når bildet ble TATT (EXIF DateTimeOriginal), ikke når vedlegget ble lagt i
  // dokumentet (det er `opprettet`). ISO-streng ved treff; `null` når EXIF-tid
  // manglet (galleribilde uten metadata). Nøkkelen finnes IKKE på vedlegg lagd
  // før 2026-09-04 — dokgen skiller på det (undefined ⇒ vis historisk `opprettet`,
  // null ⇒ «Tidspunkt ikke tilgjengelig»). Kun type "bilde".
  opptakTidspunkt?: string | null;
  // Løpende bildenummer per dokument, tildelt ved opptak (kun type "bilde").
  // Dokgen leser dette; mangler det, faller den tilbake til dokumentrekkefølge.
  bildeNr?: number;
  // Ikke-destruktiv annotering (funn d, Kenneth 2026-10-21): den opprinnelige SERVER-URL-en
  // før første annotering, bevart så visningen aldri står uten en gyldig kilde om den
  // annoterte URL-en blir utilgjengelig. Settes ÉN gang (web har samme felt). Mangler på
  // vedlegg lagd før funn d, og på vedlegg som aldri er annotert.
  originalUrl?: string;
  // Annoteringslaget (redigerbar annotering, 2026-10-28) — samme felt og form som web. Mangler på
  // vedlegg som er annotert før dette (de åpnes innbrent) og på vedlegg som aldri er annotert.
  annotering?: AnnoteringsLag;
}

export interface FeltVerdi {
  verdi: unknown;
  kommentar: string;
  vedlegg: Vedlegg[];
  /** Tapende verdier ved kollisjon (celle-nivå for repeater-celler). Skrives av serveren. */
  tilfoyelser?: Tilfoyelse[];
}

/** Tapende verdi notert ved kollisjon (feltvis merge-deteksjon). Skrives av serveren. */
export interface Tilfoyelse {
  verdi: unknown;
  brukerNavn: string;
  brukerId?: string;
  tidspunkt: string;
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

// Typer som auto-fylles ved opprettelse av nytt dokument
const AUTO_FILL_TYPER = new Set(["date", "date_time"]);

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

function lesSQLiteFeltdata(sjekklisteId: string): Record<string, FeltVerdi> | null {
  try {
    const db = hentDatabase();
    if (!db) return null;
    const rader = db
      .select()
      .from(sjekklisteFeltdata)
      .where(eq(sjekklisteFeltdata.sjekklisteId, sjekklisteId))
      .all();
    if (rader.length === 0) return null;
    return JSON.parse(rader[0]!.feltVerdier) as Record<string, FeltVerdi>;
  } catch {
    return null;
  }
}

/** Kladdens lagrede vedlegg-basis (slett bilde, lib/vedleggBasis.ts); null = ingen/eldre kladd. */
function lesSQLiteVedleggBasis(sjekklisteId: string): KladdBasis | null {
  try {
    const db = hentDatabase();
    if (!db) return null;
    const rader = db
      .select({ basisVedlegg: sjekklisteFeltdata.basisVedlegg })
      .from(sjekklisteFeltdata)
      .where(eq(sjekklisteFeltdata.sjekklisteId, sjekklisteId))
      .all();
    return lesVedleggBasis(rader[0]?.basisVedlegg);
  } catch {
    return null;
  }
}

function erSQLiteSynkronisert(sjekklisteId: string): boolean {
  try {
    const db = hentDatabase();
    if (!db) return true;
    const rader = db
      .select({ erSynkronisert: sjekklisteFeltdata.erSynkronisert })
      .from(sjekklisteFeltdata)
      .where(eq(sjekklisteFeltdata.sjekklisteId, sjekklisteId))
      .all();
    if (rader.length === 0) return true;
    return rader[0]!.erSynkronisert;
  } catch {
    return true;
  }
}

// Funn C — utelatelse av felt med lokal (`file://`/`/var/`) vedlegg-URL ligger nå
// i `@sitedoc/shared` (`utelatFeltMedLokaleVedlegg`), delt med oppgave-hooken.
// Lå tidligere som en lokal kopi her sammen med `harLokaltVedlegg`-deteksjonen.

function skrivTilSQLite(
  sjekklisteId: string,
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
      .select({ id: sjekklisteFeltdata.id })
      .from(sjekklisteFeltdata)
      .where(eq(sjekklisteFeltdata.sjekklisteId, sjekklisteId))
      .all();

    if (rader.length > 0) {
      db.update(sjekklisteFeltdata)
        .set({
          feltVerdier: json,
          basisVedlegg: basisJson,
          erSynkronisert: synkronisert,
          sistEndretLokalt: Date.now(),
          ...(synkronisert ? { sistSynkronisert: Date.now() } : {}),
        })
        .where(eq(sjekklisteFeltdata.id, rader[0]!.id))
        .run();
    } else {
      db.insert(sjekklisteFeltdata)
        .values({
          id: randomUUID(),
          sjekklisteId,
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

export function useSjekklisteSkjema(sjekklisteId: string, rettighetInput?: RettighetInput): UseSjekklisteSkjemaResultat {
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

  // Kollisjons-deteksjon (diff-basert dirty-scoping): `basisRef` = server-synket verdi pr.
  // felt (det klienten TRODDE feltet hadde). Dirty = felt der current ≠ basis; sendes med
  // `base` så serveren skiller «endret av meg» fra «klobber en annens ferske verdi». Diff-
  // basert (ikke mutator-instrumentert) fordi mobil-hooken har mange skriveveier — ingen kan
  // glemmes. Base tas fra SERVER-data ved init, IKKE lokal SQLite: en stale offline-skriving
  // skal oppdages mot det serveren faktisk hadde da klienten sist var synket.
  const basisRef = useRef<Record<string, FeltVerdi>>({});
  // Slett bilde: vedlegg-id-ene klienten KJENTE pr. felt → `baseVedlegg`. Egen fra `basisRef`:
  // med usynket kladd er den kladdens lagrede basis, ikke serverens nåværende vedlegg (et bilde en
  // annen la til mens vi var offline, skal ikke slettes). Url-ene pr. vedlegg gir `baseVedleggUrl`
  // (rydd pil-kopi). Lagres i SQLite med kladden.
  const vedleggBasisRef = useRef<KladdBasis>({ ider: {}, urler: {} });
  // Hent bilder andre har lagret (ORDRE 2026-12-05): alle vedlegg-id-er klienten har kjent. Et kjent
  // vedlegg tas aldri inn igjen — det er slettet her eller av en annen.
  const kjenteVedleggRef = useRef<Set<string>>(new Set());
  const [sisteKollisjoner, settSisteKollisjoner] = useState<{ feltId: string }[]>([]);
  const [avvisningVarsel, settAvvisningVarsel] = useState<AvvisningsVarsel | null>(null);

  const { erPaaNettet } = useNettverk();
  const { registrerCallback } = useOpplastingsKo();
  const { bruker } = useAuth();
  const userId = bruker?.id;

  // tRPC utils for å invalidere query-cache etter lagring
  const utils = trpc.useUtils();

  // Hent sjekklistedata
  const sjekklisteQuery = trpc.sjekkliste.hentMedId.useQuery(
    { id: sjekklisteId },
    { enabled: !!sjekklisteId },
  );

  type SjekklisteData = UseSjekklisteSkjemaResultat["sjekkliste"] & {
    data: Record<string, unknown> | null;
  };

  // Cast for å unngå TS2589
  const serverSjekkliste = sjekklisteQuery.data as SjekklisteData | undefined;

  // Offline-LESING fase 2: write-through — hver gang query lykkes MED nett, speil
  // svaret (signaturer strippes i tjenesten). Ingen ekstra nettkall.
  useEffect(() => {
    if (sjekklisteQuery.isSuccess && sjekklisteQuery.data && userId) {
      // projectId ligger nested (`template.projectId`), ikke top-level — uten dette
      // lagres speilet med tom scope og «Forbered offline»-tellingen (per prosjekt) ser
      // det aldri. Feltfunn 2026-10-04 (stille-tomhet).
      const d = sjekklisteQuery.data as { id?: string; template?: { projectId?: string } };
      if (d.id) lagreDokumentSpeil("sjekkliste", d.id, d.template?.projectId ?? "", userId, sjekklisteQuery.data);
    }
    // `dataUpdatedAt` (primitiv) i stedet for `sjekklisteQuery.data` i deps: den dype
    // tRPC-typen i deps-arrayen trigger TS2589, og tidsstempelet er en bedre trigger.
  }, [sjekklisteQuery.isSuccess, sjekklisteQuery.dataUpdatedAt, userId]);

  // Offline-fallback: uten et bekreftet server-svar, les speilet (bruker-filtrert).
  // Leses KUN når query ikke har lykkes — online er `serverSjekkliste` autoritativ.
  const speil = useMemo(
    () =>
      !sjekklisteQuery.isSuccess && userId
        ? hentDokumentSpeil("sjekkliste", sjekklisteId, userId)
        : null,
    [sjekklisteQuery.isSuccess, sjekklisteId, userId],
  );

  // Visningskilde via den delte predikaten. 🔴 AVVIK Q5: online-venting (på nett,
  // ikke feilet, ikke bekreftet ennå) gir IKKE offline-modus — da spinner skjermen og
  // online-atferden er uendret. Speil vises kun uten nett eller ved feilet query.
  const { offlineModus, offlineIkkeLastet } = velgDokumentVisning({
    erPaaNettet,
    serverBekreftet: sjekklisteQuery.isSuccess,
    erFeilet: sjekklisteQuery.isError,
    erPauset: sjekklisteQuery.fetchStatus === "paused",
    harSpeil: !!speil,
  });

  // Effektiv data: server når bekreftet, ellers speilet i tvungen lesemodus.
  const sjekkliste: SjekklisteData | undefined = sjekklisteQuery.isSuccess
    ? serverSjekkliste
    : offlineModus
      ? (speil!.dokument as SjekklisteData)
      : undefined;
  // Status ved avvisningen avgjør meldingen (ORDRE 6); ref så lagreIntern ikke bytter identitet.
  const statusRef = useRef<string | undefined>(undefined);
  statusRef.current = sjekkliste?.status;

  const alleObjekter = useMemo(
    () => (sjekkliste?.template?.objects ?? []) as RapportObjekt[],
    [sjekkliste],
  );

  // Initialiser feltVerdier — SQLite først, så server
  useEffect(() => {
    if (!sjekkliste || erInitialisert) return;

    const eksisterendeData = (sjekkliste.data ?? {}) as Record<string, Record<string, unknown>>;

    // Basis = SERVERENS verdi pr. felt (det klienten sist var synket mot) — grunnlag for
    // kollisjons-deteksjon. Settes uansett init-gren, også når vi bruker lokal usynket data:
    // en offline-endring skal oppdages mot serverens verdi, ikke mot sin egen lokale kladd.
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
    const sqliteData = lesSQLiteFeltdata(sjekklisteId);
    const sqliteSynkronisert = erSQLiteSynkronisert(sjekklisteId);

    const kladdBrukes = !!sqliteData && !sqliteSynkronisert;
    vedleggBasisRef.current = velgVedleggBasis({
      server: serverBasis,
      kladd: kladdBrukes ? sqliteData : null,
      lagret: kladdBrukes ? lesSQLiteVedleggBasis(sjekklisteId) : null,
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

    // Vær-anker: første date/date_time-felt i en mal som har værfelt. Dette feltet
    // skal IKKE prefylles til i dag — værsnapshotet forankres i befaringstidspunktet
    // brukeren aktivt setter (Kenneth-vedtak 2026-08-16). Andre datofelter prefylles
    // som før (ren convenience, ingen vær koblet til).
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
        // Auto-fill for nye sjekklister uten eksisterende data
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
          }
        }

        initialisert[objekt.id] = { verdi: autoVerdi, kommentar: "", vedlegg: [] };
      }
    }

    // 🔴 Init-sammenstilling: server er base, MEN felt som fortsatt har et lokalt
    // (uleverte) vedlegg tas fra SQLite. `utelatFeltMedLokaleVedlegg` holdt dem
    // utenfor server-payloaden med vilje (funn C) — så serverens manglende/tomme
    // versjon skal ikke overskrive det brukeren la inn. Uten dette forsvant fire
    // bilder ved «pil tilbake» → gjeninngang (datatap, funn 2026-09-04).
    const sammenstilt = sammenstillMedLokaleVedlegg(initialisert, sqliteData);
    const harLokaleVedlegg = sammenstilt !== initialisert;

    settFeltVerdier(sammenstilt);
    settErInitialisert(true);

    // Lagre til SQLite (synkronisert med server-data, eller lokalt_lagret med auto-fill).
    // Har vi lokale vedlegg, er dokumentet IKKE fullt synket — så flagget ikke lyver
    // og neste init tar SQLite-grenen (ellers gjentar tapet seg).
    const harAutoFylt = !harServerData && alleObjekter.some(
      (o) => !DISPLAY_TYPER.has(o.type) && AUTO_FILL_TYPER.has(o.type) && initialisert[o.id]?.verdi != null,
    );
    const altSynket = !harAutoFylt && !harLokaleVedlegg;
    skrivTilSQLite(sjekklisteId, sammenstilt, altSynket, vedleggBasisRef.current);
    settSynkStatus(altSynket ? "synkronisert" : "lokalt_lagret");
  }, [sjekkliste, alleObjekter, erInitialisert, sjekklisteId]);

  // Lytt på opplastingsfullføringer — oppdater vedlegg-URL i minnet
  useEffect(() => {
    const avregistrer = registrerCallback(
      (dokumentId, dokumentType, _objektId, vedleggId, serverUrl, opplasting) => {
        if (dokumentType !== "sjekkliste" || dokumentId !== sjekklisteId) return false;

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
  }, [sjekklisteId, registrerCallback]);

  // Hent bilder andre har lagret (ORDRE 2026-12-05, Kenneth: «bildene dukker opp i felt du ikke har
  // endret selv»). Ved hver ny henting (fokus via AppState → focusManager, invalidering etter egen
  // lagring) tas serverens ukjente vedlegg inn i felt og tabellceller som er like basisen, uten
  // lokale vedlegg, og ikke mens en lagring pågår. Basisen følger med, så neste lagring av feltet
  // kjenner bildet og aldri sletter det. Kladden skrives med uendret synk-flagg.
  useEffect(() => {
    if (!erInitialisert || !sjekklisteQuery.isSuccess || lagrerNaaRef.current) return;
    const serverData = (serverSjekkliste?.data ?? {}) as Record<string, unknown>;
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
    skrivTilSQLite(sjekklisteId, lagreUtvalg(neste, basisRef.current).data, erSQLiteSynkronisert(sjekklisteId), vedleggBasisRef.current);
  }, [erInitialisert, sjekklisteQuery.isSuccess, sjekklisteQuery.dataUpdatedAt, sjekklisteId]);

  // Signerte vedlegg-URL-er fra server-emisjonen (private bilder). Brukes KUN i
  // visning — `feltVerdier` beholder den rå URL-en så synk ikke forgifter data.
  const signerteUrler = useMemo(() => {
    const m = new Map<string, string>();
    samleSignerteVedleggUrler((sjekkliste as { data?: unknown } | undefined)?.data, m);
    return m;
  }, [sjekkliste]);

  const hentFeltVerdi = useCallback(
    (objektId: string): FeltVerdi => {
      const fv = feltVerdier[objektId] ?? TOM_FELTVERDI;
      // Bytt rå private URL-er til signerte for visning (fersk opplasting før refetch).
      return resolveSignerteUrler(fv, signerteUrler);
    },
    [feltVerdier, signerteUrler],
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

  const lagrerNaaRef = useRef(false);

  const lagreIntern = useCallback(async () => {
    if (!sjekklisteId) return;
    if (lagrerNaaRef.current) return; // Forhindre concurrent saves
    lagrerNaaRef.current = true;

    // Rensede data (ORDRE 5): signerte `/uploads/`-URL-er avvises av serveren for hele feltet.
    const { data, sendes: utenLokale } = lagreUtvalg(feltVerdierRef.current, basisRef.current, vedleggBasisRef.current.ider);

    // 1. Skriv til SQLite umiddelbart (alltid suksess)
    skrivTilSQLite(sjekklisteId, data, false, vedleggBasisRef.current);
    settLagreStatus("lagret");

    if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
    statusTimerRef.current = setTimeout(() => settLagreStatus("idle"), 2000);

    // 2. Prøv server-sync hvis online. Utelat felt med fortsatt-lokale vedlegg
    //    (file://) — de skal aldri lande på server; køen skriver den varige
    //    server-URL-en via `settVedleggUrl` når opplastingen er ferdig.
    if (erPaaNettet) {
      // Dirty-scopet: send KUN felt som avviker fra server-basis + `base` (antatt gammel
      // verdi). Diff på {verdi,kommentar,vedlegg}. Utelat felt med lokale vedlegg.
      const sendteIder = Object.keys(utenLokale);

      if (sendteIder.length === 0) {
        // Ingenting nytt å sende til server (kun lokale-vedlegg-felt eller ingen endring).
        settHarEndringer(false);
        skrivTilSQLite(sjekklisteId, data, true, vedleggBasisRef.current);
        settSynkStatus("synkronisert");
        lagrerNaaRef.current = false;
        return;
      }

      const base = Object.fromEntries(sendteIder.map((id) => [id, basisRef.current[id]?.verdi ?? null]));
      settSynkStatus("synkroniserer");
      try {
        const res = await oppdaterDataMutasjon.mutateAsync({
          id: sjekklisteId,
          data: utenLokale,
          base,
          // Slett bilde: vedleggene vi kjente pr. felt — serveren sletter bare disse (api.md).
          baseVedlegg: baseVedleggFor(sendteIder, vedleggBasisRef.current.ider),
          // Rydd pil-kopi: url-en vi kjente pr. vedlegg i de sendte feltene (api.md).
          baseVedleggUrl: byggBaseVedleggUrl(baseVedleggFor(sendteIder, vedleggBasisRef.current.ider), vedleggBasisRef.current.urler),
        });
        // Avanser basis for sendte felt til det som faktisk ble sendt.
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
          // Vinner (server-verdi) tilbake i feltet — MEN kun hvis brukeren ikke skrev videre
          // under flight (`løsKollisjonsVerdi`, delt med web): re-dirty tekst står, ellers
          // forsvinner tegnene under fingrene. Tapende verdi bevares som tilføyelse
          // server-side. `data[feltId]` = det vi sendte. Basis → server-verdi alltid.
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

        await utils.sjekkliste.hentMedId.invalidate({ id: sjekklisteId });
        settHarEndringer(false);

        // Marker som synkronisert i SQLite
        skrivTilSQLite(sjekklisteId, data, true, vedleggBasisRef.current);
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
          console.warn("[LAGRE] Server-lagring feilet:", feil);
          settSynkStatus("lokalt_lagret");
        }
      }
    } else {
      settSynkStatus("lokalt_lagret");
    }

    lagrerNaaRef.current = false;
  }, [sjekklisteId, erPaaNettet, oppdaterDataMutasjon, utils]);

  // Refs for stabile funksjonsreferanser — bryter dependency-kaskaden
  // lagreIntern → planleggLagring → oppdaterFelt → settVerdi
  // Uten refs: oppdaterDataMutasjon bytter referanse ved isPending-toggle
  // → hele kjeden gjenskapes → effects med settVerdi re-trigges → loop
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
      if (!sjekklisteId) return false;
      skrivTilSQLite(sjekklisteId, lagreUtvalg(feltVerdierRef.current, basisRef.current, vedleggBasisRef.current.ider).data, false, vedleggBasisRef.current);
      return true;
    };
    const abonnement = AppState.addEventListener("change", (tilstand) => {
      if (tilstand !== "active" && flushVentende()) settSynkStatus("lokalt_lagret");
    });
    return () => {
      abonnement.remove();
      flushVentende();
    };
  }, [sjekklisteId]);

  // Oppdater én nøkkel i et felt og planlegg auto-lagring
  const oppdaterFelt = useCallback(
    (objektId: string, oppdatering: Partial<FeltVerdi>) => {
      settFeltVerdier((prev) => {
        let oppd = oppdatering;
        // Funksjonell verdi (updater): løs mot FORRIGE verdi. Race-fri append fra
        // repeater — sekvensiell batch akkumulerer uansett render-timing (i stedet
        // for et snapshot der siste skriving vant). Brukes av RepeaterObjekt.leggTilVedlegg.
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

  // Tvungen lesemodus offline — aldri redigerbar fra speilet, uansett rettighet (LES-vedtaket).
  const erRedigerbar = !offlineModus && rettighet !== "leser";

  return {
    sjekkliste: sjekkliste
      ? {
          id: sjekkliste.id,
          title: sjekkliste.title,
          status: sjekkliste.status,
          template: sjekkliste.template,
          bestillerFaggruppe: sjekkliste.bestillerFaggruppe,
          utforerFaggruppe: sjekkliste.utforerFaggruppe,
        }
      : undefined,
    // Spinner kun mens vi faktisk venter online uten speil — offline-modus og
    // «ikke lastet ned» stopper den (ellers evig spinner uten nett).
    erLaster: sjekklisteQuery.isLoading && !offlineModus && !offlineIkkeLastet,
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

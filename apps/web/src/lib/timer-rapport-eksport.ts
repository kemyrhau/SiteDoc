/**
 * U2 — CSV/Excel-eksport for timer-rapport på firmanivå.
 *
 * Bygger fil i nettleseren fra rapport-data uten server-roundtrip.
 * Bruker exceljs (~/apps/web/package.json) for både CSV og .xlsx.
 *
 * Lazy-importes fra page.tsx for å unngå at exceljs-bundle øker
 * initial page-load for brukere som aldri klikker eksport.
 */

import {
  byggDetaljRader,
  grupperDetaljRader,
  losTimerKolonner,
  TIMER_KOL_KEYS_UTEN_PROSJEKTNUMMER,
  TIMER_KOL_I18N,
  PROSJEKTNUMMER_KOLONNER,
  TIMER_KOL_BREDDE,
  INTERNE_TIMER_KOLONNER,
  ALLE_RADTYPER,
  type DetaljRad,
  type DetaljRadType,
  type DetaljGruppe,
  type Gruppering,
  type TimerKolKey,
  timerStatusEtikett,
  type ProsjektNumre,
  byggFakturaPoster,
  type FakturaGrunnlag,
  type PosterKolonne,
  type PosterTabell,
  internPosterTabell as delt_internPosterTabell,
  POSTER_TEKST_KOLONNER,
} from "@sitedoc/shared";

/** Fase 4-akser som styrer eksport-utformingen (mottaker + gruppering). Radvalget
 *  ligger separat i `radTyper`. `format`/`orientering`/`topptekst` er PDF-only. */
export type EksportOpts = {
  radTyper?: readonly DetaljRadType[];
  mottaker?: "intern" | "ekstern";
  gruppering?: Gruppering;
  /** Malens `config.kolonner` — valgt kolonnesett + rekkefølge (flateparitet).
   *  Tom/utelatt → dagens fulle kolonnesett (Excel viste alt). */
  valgteKolonner?: string[];
};

type StatusFordeling = { kladd: number; sent: number; attestert: number };

export type AnsattRapportRad = {
  userId: string;
  navn: string | null;
  email: string;
  ansattnummer: string | null;
  totalTimer: number;
  /** Vedtak 2026-12-11: maskintimer vises alltid internt (også 0,00). Valgfri for eldre svar. */
  maskintimer?: number;
  antallSedler: number;
  sistRegistrert: string | null;
  statusFordeling: StatusFordeling;
  perProsjekt: Array<{
    prosjektId: string | null; // null = fravær uten prosjekt (kort-id-spec § 11.4)
    prosjektNavn: string;
    // RETUR 2 (Kenneth 2026-12-10: «kan vi gjøre det valgfritt å vise prosjektnummer, eksternt/internt sd-»): prosjektets tre numre. Arket
    // «Etter prosjekt» tar med dem brukerens mal har valgt; ellers bare prosjektnavnet.
    internProsjektNummer: string | null;
    eksternProsjektNummer: string | null;
    sitedocNummer: string | null;
    timer: number;
    maskintimer?: number;
  }>;
  perDag: Array<{ dato: string; timer: number; maskintimer?: number }>;
};

export type EksportInput = {
  ansatte: AnsattRapportRad[];
  fra: string;
  til: string;
  firmanavn: string;
};

/**
 * Oversetter injisert fra kall-stedet (page.tsx har react-i18next `t`). Denne
 * libben lazy-importeres uten React-kontekst, så `t()` kan ikke kalles direkte
 * her — arknavn (synlige strenger, i18n gjelder også ikke-JSX) sendes gjennom
 * denne. Minimal signatur: i18next-`t` er kompatibel.
 */
export type OversettFn = (nøkkel: string, opts?: Record<string, string>) => string;

/** Maskin-rad uten (gyldig eller eksporterbar) timerad — samme form i begge
 *  «løse» bøttene (uten timerad · på ikke-eksporterbar timerad). */
// RETUR 2: hver rad bærer prosjektets tre numre (de valgfrie kolonnene).
type LøsMaskinRad = ProsjektNumre & {
  id: string;
  dato: string;
  ansatt: string;
  ansattnr: string | null;
  prosjekt: string;
  navn: string;
  timer: number;
  mengde: number | null;
  enhet: string | null;
  radstatus: string;
  utleieEnhet: string | null;
  // B8: effektiv byggeplass + underprosjekt (resolvert navn). Valgfritt = eldre API.
  byggeplass?: string | null;
  underprosjekt?: string | null;
};

/**
 * Rå detalj-rader fra timer.rapport.detaljEksport (server). Strukturelt lik
 * prosedyre-returen — timerader med maskin nøstet under, egne lister for
 * tillegg/utlegg. Feeder detalj-arkene (Timerader/Tillegg/Utlegg).
 */
export type DetaljEksport = {
  timerader: Array<ProsjektNumre & {
    id: string;
    dato: string;
    ansatt: string;
    ansattnr: string | null;
    prosjekt: string;
    lonnsart: string;
    // LAG 2 D2 — speiler serverens DetaljEksportKilde.timerader (shared). Reise-
    // sporet + lønnsart-type/satsEnhet + normStatus følger raden til eksport.
    lonnsartType: string | null;
    satsEnhet: string | null;
    aktivitet: string;
    fraTid: string | null; // "HH:MM" per-rad klokkeslett
    tilTid: string | null;
    timer: number;
    beskrivelse: string | null;
    erReise: boolean;
    reiseRetning: "ut" | "retur" | null;
    fraSted: string | null;
    tilSted: string | null;
    reiseAvstandM: number | null;
    reiseKjoretidMin: number | null;
    reiseKilde: "matrise" | "manuell" | "overforing" | null;
    tidKilde: "stempel" | "utledet" | "manuell" | null;
    normStatus: "server" | "cachet" | "ukjent" | null;
    radstatus: string; // T.3 attestertStatus per rad, ikke sedel-status
    byggeplass?: string | null;
    underprosjekt?: string | null;
    maskiner: Array<{
      id: string;
      navn: string;
      timer: number; // maskintimer — egen kolonne, aldri i timer-kolonnen
      mengde: number | null;
      enhet: string | null;
      radstatus: string;
      // utleieEnhet ("time" → folder inn på timeraden; "doegn"/null → egen linje)
      utleieEnhet: string | null;
      byggeplass?: string | null;
      underprosjekt?: string | null;
    }>;
  }>;
  maskinUtenTimerad: LøsMaskinRad[];
  // Maskin på en timerad som ble ekskludert av skalEksporteres — EGEN linje,
  // ikke «uten timerad» (den bøtta er anomali-signal «maskin uten arbeid»).
  maskinIkkeEksporterbar: LøsMaskinRad[];
  tillegg: Array<ProsjektNumre & {
    id: string;
    dato: string;
    ansatt: string;
    ansattnr: string | null;
    prosjekt: string;
    tillegg: string;
    antall: number;
    kommentar: string | null;
    radstatus: string;
    byggeplass?: string | null;
    underprosjekt?: string | null;
  }>;
  utlegg: Array<ProsjektNumre & {
    id: string;
    dato: string;
    ansatt: string;
    ansattnr: string | null;
    prosjekt: string;
    kategori: string;
    belop: number | null;
    kommentar: string | null;
    seddelstatus: string; // utlegg har ingen rad-status → sedel-status
    byggeplass?: string | null;
    underprosjekt?: string | null;
  }>;
};

/** 0-basert kolonneindeks → Excel-kolonnebokstav (0→A, 26→AA). */
function kolonneBokstav(index: number): string {
  let n = index;
  let s = "";
  do {
    s = String.fromCharCode(65 + (n % 26)) + s;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return s;
}

function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

function lagFilnavn(firmanavn: string, fra: string, til: string, ext: "csv" | "xlsx"): string {
  return `SiteDoc-timer-${slugify(firmanavn)}-${fra}-${til}.${ext}`;
}

export function formaterNorsk(n: number): string {
  return n.toFixed(2).replace(".", ",");
}

function lastNed(blob: Blob, filnavn: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filnavn;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/** Sammendrags-rader. `ekstern` (mottaker=ekstern, ut av huset) dropper både
 *  Ansattnr (pseudonymiseringsnøkkel) og status-tellingene (Kladd/Sendt/Attestert
 *  = intern arbeidsflyt-status). Ansattnavn beholdes. Fase 4 + oppfølger. */
/**
 * Hvor «Maskintimer» står i sammendraget (vedtak 2026-12-11, alltid internt): i Excel rett etter
 * Total timer; i CSV sist, så maskinlesere som leser kolonnene etter posisjon ikke forskyves.
 * Ekstern (kunden): ingen maskinkolonne, uendret.
 */
type MaskinPlass = "etterTotal" | "sist" | null;

function sammendragRader(
  ansatte: AnsattRapportRad[],
  ekstern: boolean,
  maskin: MaskinPlass = null,
): Array<Array<string | number>> {
  return ansatte.map((a) => [
    a.navn ?? a.email,
    ...(ekstern ? [] : [a.ansattnummer ?? ""]),
    formaterNorsk(a.totalTimer),
    ...(maskin === "etterTotal" ? [formaterNorsk(a.maskintimer ?? 0)] : []),
    a.antallSedler,
    a.sistRegistrert ? a.sistRegistrert.slice(0, 10) : "",
    ...(ekstern
      ? []
      : [a.statusFordeling.kladd, a.statusFordeling.sent, a.statusFordeling.attestert]),
    a.perProsjekt
      .slice()
      .sort((x, y) => y.timer - x.timer)
      .map((p) => `${p.prosjektNavn}: ${formaterNorsk(p.timer)}`)
      .join(" · "),
    ...(maskin === "sist" ? [formaterNorsk(a.maskintimer ?? 0)] : []),
  ]);
}

/**
 * Kolonne-etikett fra i18n. Nøklene lever i `timer.eksport.kol*` — SAMME
 * navnemønster som PDF-ens `firma.timer.rapport.pdf.kol*` (den gjorde dette
 * riktig først). Hver eksportvei eier sitt navnerom, men speiler den andres
 * navngivning slik at et grep på tvers avslører drift (jf. den allerede
 * mirror'ede `maskinIkkeEksporterbar`). Skjer en endring i én kolonneetikett
 * skal søster-nøkkelen finnes med samme leaf-navn i det andre navnerommet.
 */
export const kolTekst =
  (t: OversettFn) =>
  (nøkkel: string): string =>
    t(`timer.eksport.${nøkkel}`);

/** Header + stabile kolonnenøkler (til i18n-trygt indeks-oppslag — `indexOf`
 *  på den OVERSATTE strengen ryker når fanen ikke er norsk). */
/** Sammendrags-kolonner. Ekstern (ut av huset) dropper Ansattnr (pseudonymiserings-
 *  nøkkel) + status-tellingene (Kladd/Sendt/Attestert) — samme regel som Detaljer-
 *  arkets Ansattnr/Status. Ansattnavn beholdes. Fase 4 + oppfølger. */
function sammendragKol(ekstern: boolean, maskin: MaskinPlass = null): string[] {
  return [
    "kolAnsatt",
    ...(ekstern ? [] : ["kolAnsattnr"]),
    "kolTotalTimer",
    ...(maskin === "etterTotal" ? ["kolMaskintimer"] : []),
    "kolSedler",
    "kolSistRegistrert",
    ...(ekstern ? [] : ["kolKladd", "kolSent", "kolAttestert"]),
    "ark.etterProsjekt", // gjenbruk av eksisterende arknavn-nøkkel (samme etikett)
    ...(maskin === "sist" ? ["kolMaskintimer"] : []),
  ];
}

/**
 * Arket «Etter prosjekt» (RETUR 2, fix/prosjektnr-uten-sd): ansatt · ansattnr · prosjekt · de av de tre
 * nummerkolonnene malen har valgt (i malens rekkefølge) · timer. Uten valg: bare prosjektnavnet.
 * Erstatter de faste kolonnene SD-nummer + internt nummer (Kenneth 2026-12-10: «kan vi gjøre det valgfritt å vise prosjektnummer, eksternt/internt sd-»).
 */
type PerProsjektRad = AnsattRapportRad["perProsjekt"][number];
const PER_PROSJEKT_NUMMER: Record<(typeof PROSJEKTNUMMER_KOLONNER)[number], (p: PerProsjektRad) => string | null> = {
  prosjektnummer: (p) => p.internProsjektNummer,
  eksterntProsjektnr: (p) => p.eksternProsjektNummer,
  sitedocNr: (p) => p.sitedocNummer,
};

export function perProsjektNummerKolonner(valgteKolonner?: readonly string[]): (typeof PROSJEKTNUMMER_KOLONNER)[number][] {
  return (valgteKolonner ?? []).filter((k): k is (typeof PROSJEKTNUMMER_KOLONNER)[number] =>
    (PROSJEKTNUMMER_KOLONNER as readonly string[]).includes(k),
  );
}

/** `medMaskin` (vedtak 2026-12-11): intern mottaker får «Maskintimer» etter timene, også 0,00. */
export function perProsjektOverskrifter(valgteKolonner?: readonly string[], medMaskin = false): string[] {
  return [
    "kolAnsatt",
    "kolAnsattnr",
    "kolProsjekt",
    ...perProsjektNummerKolonner(valgteKolonner).map((k) => TIMER_KOL_I18N[k]),
    "kolTimer",
    ...(medMaskin ? ["kolMaskintimer"] : []),
  ];
}

export function perProsjektRader(ansatte: readonly AnsattRapportRad[], valgteKolonner?: readonly string[], medMaskin = false): string[][] {
  const nummer = perProsjektNummerKolonner(valgteKolonner);
  return ansatte.flatMap((a) =>
    a.perProsjekt
      .slice()
      .sort((x, y) => y.timer - x.timer)
      .map((p) => [
        a.navn ?? a.email,
        a.ansattnummer ?? "",
        p.prosjektNavn,
        ...nummer.map((k) => PER_PROSJEKT_NUMMER[k](p) ?? ""),
        formaterNorsk(p.timer),
        ...(medMaskin ? [formaterNorsk(p.maskintimer ?? 0)] : []),
      ]),
  );
}

const PER_DAG_KOL = ["kolAnsatt", "kolAnsattnr", "kolDato", "kolTimer"] as const;

/** CSV-eksport (semikolon-separert for Excel-kompatibilitet, kun sammendrag).
 *  CSV er ett flatt bord → detalj-arkene (Timerader/Tillegg/Utlegg) finnes kun
 *  i .xlsx. CSV forblir sammendrags-eksporten. */
export function eksporterCsv(
  input: EksportInput,
  t: OversettFn,
  opts: { mottaker?: "intern" | "ekstern" } = {},
): void {
  const sep = ";";
  const kol = kolTekst(t);
  const ekstern = opts.mottaker === "ekstern";
  const linjer: string[] = [];
  const maskinCsv: MaskinPlass = ekstern ? null : "sist";
  linjer.push(sammendragKol(ekstern, maskinCsv).map(kol).join(sep));
  for (const rad of sammendragRader(input.ansatte, ekstern, maskinCsv)) {
    linjer.push(
      rad
        .map((v) => {
          const s = String(v);
          // Quote hvis inneholder semikolon, anførselstegn eller linjeskift
          if (s.includes(sep) || s.includes('"') || s.includes("\n")) {
            return `"${s.replace(/"/g, '""')}"`;
          }
          return s;
        })
        .join(sep),
    );
  }
  // BOM for at Excel-Windows skal lese UTF-8 korrekt
  const csv = "﻿" + linjer.join("\r\n");
  lastNed(
    new Blob([csv], { type: "text/csv;charset=utf-8" }),
    lagFilnavn(input.firmanavn, input.fra, input.til, "csv"),
  );
}

type Worksheet = import("exceljs").Worksheet;

/**
 * Levende kontroll-sum: SUBTOTAL(109; …) fremfor ferdigregnet tall. 109 =
 * SUM som RESPEKTERER Excel-filtrering — lønn filtrerer til én ansatt og ser
 * summen oppdatere seg. Regnet fra RADENE (ikke kopiert fra serveraggregatet):
 * avviker den fra «Sammendrag», har de to kodeveiene drevet fra hverandre, og
 * det skal være synlig i fila i stedet for å oppdages i lønnskjøringen.
 */
function leggTilSumrad(
  ws: Worksheet,
  antallKol: number,
  sumKolIndekser: number[],
  førsteData: number,
  sisteData: number,
  etikett: string,
): void {
  if (sisteData < førsteData) return; // ingen datarader → ingen sum
  const rad: Array<string | number> = new Array(antallKol).fill("");
  rad[0] = etikett;
  const sumRad = ws.addRow(rad);
  for (const idx of sumKolIndekser) {
    const kol = kolonneBokstav(idx);
    sumRad.getCell(idx + 1).value = {
      formula: `SUBTOTAL(109,${kol}${førsteData}:${kol}${sisteData})`,
    };
  }
  sumRad.font = { bold: true };
}

function settBredder(ws: Worksheet, bredder: number[]): void {
  ws.columns.forEach((col, i) => {
    col.width = bredder[i] ?? 16;
  });
}

/** Type-etikett (Type-kolonnen) fra radtypen. */
export function typeEtikett(t: OversettFn, type: DetaljRadType): string {
  return t(`timer.eksport.type${type.charAt(0).toUpperCase()}${type.slice(1)}`);
}

// LAG 2 D2 — lønnsart-type/sats-enhet gjenbruker firma-innstillingenes etiketter
// (firma.timer.type.* / firma.timer.satsEnhet.*), så eksporten og innstillings-UI-en
// ikke drifter. Ukjent/ny verdi → rå streng (skjul aldri en verdi vi ikke kjenner).
const KJENTE_LONNSART_TYPER = ["ordinaer", "fravaer", "feriepenger", "diett"];
const KJENTE_SATS_ENHETER = ["per_dag", "per_natt", "per_km", "per_time"];

/** Lønnsart-type-etikett. null/tom → tom celle. */
export function lonnsartTypeEtikett(t: OversettFn, type: string | null): string {
  if (!type) return "";
  return KJENTE_LONNSART_TYPER.includes(type) ? t(`firma.timer.type.${type}`) : type;
}

/** Sats-enhet-etikett. null/tom → tom celle. */
export function satsEnhetEtikett(t: OversettFn, enhet: string | null): string {
  if (!enhet) return "";
  return KJENTE_SATS_ENHETER.includes(enhet) ? t(`firma.timer.satsEnhet.${enhet}`) : enhet;
}

/**
 * Status-VERDIENE er rå DB-koder (pending/sent/…) — ikke norsk. Status-kolonnen
 * blander to vokabular: rad-status (timer/maskin/tillegg = attestertStatus) og
 * sedel-status (utlegg = DailySheet.status). ÉN mapping her, gjenbrukt av Excel
 * (oversetter direkte) OG PDF (bygger etikett-map via `byggStatusEtiketter`, sendt
 * inn i `tekster` fordi api ikke har `t()`) — så flatene aldri kan drive fra hverandre.
 */
// Del 7: status→etikettKey leses fra den DELTE kilden (timerStatusEtikett), så
// eksporten ikke er en tredje kopi ved siden av badgene. Verdi-listen her er kun
// «hvilke statuser eksporten kjenner» (rad-status + sedel-status), til PDF-mapen.
const KJENTE_STATUSER = [
  "pending",
  "attestert",
  "returnert", // rad-status (attestertStatus)
  "draft",
  "sent",
  "returned",
  "accepted", // sedel-status (DailySheet.status)
] as const;

/** Oversett én status-verdi; ukjent/ny verdi → rå streng (skjul aldri en verdi vi ikke kjenner). */
export function statusEtikett(t: OversettFn, verdi: string): string {
  // timerStatusEtikett gir status-strengen selv som key for ukjent verdi → t()
  // returnerer da den rå strengen (samme «skjul aldri»-kontrakt som før).
  return t(timerStatusEtikett(verdi).etikettKey);
}

/** Ferdig-oversatt verdi→etikett-map for PDF (injiseres i `tekster.statusEtiketter`). */
export function byggStatusEtiketter(t: OversettFn): Record<string, string> {
  const ut: Record<string, string> = {};
  for (const verdi of KJENTE_STATUSER) ut[verdi] = statusEtikett(t, verdi);
  return ut;
}

/**
 * Betegnelse-cellen: lønnsart/tilleggsnavn/kategori direkte, men maskin-navnet
 * merkes etter opprinnelse (nøstet «↳», uten timerad, ikke-eksporterbar) med
 * SAMME i18n-strenger som før sammenslåingen (behold anomali-signalene synlige).
 *
 * Fase 4-oppfølger: `utenTimerad`/`ikkeEksporterbar` er INTERNE anomali-signaler
 * (vår egen datakvalitet). Ved `mottaker=ekstern` undertrykkes merkelappen — kun
 * maskinnavnet står igjen. RADEN blir uendret; det er bare etiketten som er intern.
 * Nøstingsmerket «↳» beholdes (rent visnings-innrykk, ikke et anomali-signal).
 */
export function betegnelse(t: OversettFn, r: DetaljRad, ekstern: boolean): string {
  if (r.type !== "maskin") {
    // Time-maskin foldet inn på timeraden (maskin.md § faktureringsenheten):
    // maskinnavnet som suffiks så identiteten ikke går tapt i fakturagrunnlaget.
    return r.maskinnavn ? `${r.betegnelse} · ${r.maskinnavn}` : r.betegnelse;
  }
  switch (r.maskinMerke) {
    case "noster":
      return t("timer.eksport.maskinNoster", { navn: r.betegnelse });
    case "utenTimerad":
      return ekstern
        ? r.betegnelse
        : t("timer.eksport.maskinUtenTimerad", { navn: r.betegnelse });
    case "ikkeEksporterbar":
      return ekstern
        ? r.betegnelse
        : t("timer.eksport.maskinIkkeEksporterbar", { navn: r.betegnelse });
    default:
      return r.betegnelse; // timeraden er skjult av radvalget — normal maskin-rad
  }
}

/**
 * Ark «Detaljer»: ÉN kronologisk tabell med Type-kolonne (Timer · Maskin ·
 * Tillegg · Utlegg) — erstatter de tre gamle detaljarkene (fase 2, 2026-08-26).
 * Maskin beholder nøstingen under sin timerad. Radsettet + rekkefølgen kommer
 * fra @sitedoc/shared `byggDetaljRader`, SAMME kilde som PDF-en, så de aldri kan
 * drive fra hverandre. Excel viser ALLE kolonner (bredde er gratis her); PDF
 * dropper de tomme.
 *
 * Fire kontrollsummer (Timer/Maskintimer/Antall/Beløp) via SUBTOTAL(109) —
 * respekterer Excel-filtrering, så en Type-filtrert visning oppdaterer summen.
 * Timer-summen må fortsatt stemme mot Sammendrag når Timer-rader er med.
 */
/** Per-kolonne descriptor for Excel-detaljarket: header-i18n, kolonnebredde,
 *  om kolonnen summeres (kontrollsum), og celle-verdien. Nøklene = @sitedoc/shared
 *  `TimerKolKey` (flateparitet). `id`-kolonnen håndteres separat (Excel-only). */
type ExcelKolDesc = {
  i18n: string;
  sum?: boolean;
  verdi: (r: DetaljRad, t: OversettFn, ekstern: boolean) => string | number;
};

// Kolonnebredden (i tegn) leses fra den DELTE bredde-intensjonen (TIMER_KOL_BREDDE
// i @sitedoc/shared) — samme kilde som skjerm/PDF arver, så flatene ikke driver fra
// hverandre (Kenneth flateparitet 2026-09-01). Her: kun i18n-nøkkel, sum-flagg og
// celleverdi pr. kolonne.
const EXCEL_KOL: Record<TimerKolKey, ExcelKolDesc> = {
  dato: { i18n: "kolDato", verdi: (r) => r.dato },
  ansatt: { i18n: "kolAnsatt", verdi: (r) => r.ansatt },
  ansattnr: { i18n: "kolAnsattnr", verdi: (r) => r.ansattnr ?? "" },
  prosjekt: { i18n: "kolProsjekt", verdi: (r) => r.prosjekt },
  // RETUR 2: de tre valgfrie nummerkolonnene (bare når malen har valgt dem).
  prosjektnummer: { i18n: TIMER_KOL_I18N.prosjektnummer, verdi: (r) => r.internProsjektnr ?? "" },
  eksterntProsjektnr: { i18n: TIMER_KOL_I18N.eksterntProsjektnr, verdi: (r) => r.eksternProsjektnr ?? "" },
  sitedocNr: { i18n: TIMER_KOL_I18N.sitedocNr, verdi: (r) => r.sitedocNr ?? "" },
  byggeplass: { i18n: "kolByggeplass", verdi: (r) => r.byggeplass ?? "" },
  underprosjekt: { i18n: "kolUnderprosjekt", verdi: (r) => r.underprosjekt ?? "" },
  type: { i18n: "kolType", verdi: (r, t) => typeEtikett(t, r.type) },
  betegnelse: { i18n: "kolBetegnelse", verdi: (r, t, ekstern) => betegnelse(t, r, ekstern) },
  lonnsartType: { i18n: "kolLonnsartType", verdi: (r, t) => lonnsartTypeEtikett(t, r.lonnsartType) },
  satsEnhet: { i18n: "kolSatsEnhet", verdi: (r, t) => satsEnhetEtikett(t, r.satsEnhet) },
  aktivitet: { i18n: "kolAktivitet", verdi: (r) => r.aktivitet ?? "" },
  fraTid: { i18n: "kolFra", verdi: (r) => r.fraTid ?? "" },
  tilTid: { i18n: "kolTil", verdi: (r) => r.tilTid ?? "" },
  timer: { i18n: "kolTimer", sum: true, verdi: (r) => r.timer ?? "" },
  maskintimer: { i18n: "kolMaskintimer", sum: true, verdi: (r) => r.maskintimer ?? "" },
  antall: { i18n: "kolAntall", sum: true, verdi: (r) => r.antall ?? "" },
  belop: { i18n: "kolBelop", sum: true, verdi: (r) => r.belop ?? "" },
  mengde: { i18n: "kolMengde", verdi: (r) => r.mengde ?? "" },
  enhet: { i18n: "kolEnhet", verdi: (r) => r.enhet ?? "" },
  // LAG 2 D2 — reise-spor. Tom celle der feltet mangler (gammel rad) — aldri «0».
  reise: {
    i18n: "kolReise",
    verdi: (r, t) =>
      r.erReise === true
        ? t("timer.eksport.reiseJa")
        : r.erReise === false
          ? t("timer.eksport.reiseNei")
          : "",
  },
  retning: {
    i18n: "kolRetning",
    verdi: (r, t) => (r.reiseRetning ? t(`timer.reise.retning.${r.reiseRetning}`) : ""),
  },
  fraSted: { i18n: "kolFraSted", verdi: (r) => r.fraSted ?? "" },
  tilSted: { i18n: "kolTilSted", verdi: (r) => r.tilSted ?? "" },
  avstandKm: {
    i18n: "kolAvstandKm",
    // meter → km (ingen delt helper finnes; inline /1000, jf. innstillinger-UI).
    verdi: (r) => (r.reiseAvstandM == null ? "" : r.reiseAvstandM / 1000),
  },
  kjoretidMin: { i18n: "kolKjoretidMin", verdi: (r) => r.reiseKjoretidMin ?? "" },
  reiseKilde: {
    i18n: "kolReiseKilde",
    verdi: (r, t) => (r.reiseKilde ? t(`timer.reise.kilde.${r.reiseKilde}`) : ""),
  },
  tidKilde: {
    i18n: "kolTidKilde",
    verdi: (r, t) => (r.tidKilde ? t(`timer.reise.tidKilde.${r.tidKilde}`) : ""),
  },
  normStatus: {
    i18n: "kolNormStatus",
    verdi: (r, t) => (r.normStatus ? t(`timer.reise.norm.${r.normStatus}`) : ""),
  },
  beskrivelse: { i18n: "kolBeskrivelse", verdi: (r) => r.beskrivelse ?? "" },
  status: { i18n: "kolStatus", verdi: (r, t) => statusEtikett(t, r.status) },
};

function byggDetaljerArk(
  ws: Worksheet,
  grupper: DetaljGruppe[],
  t: OversettFn,
  mottaker: "intern" | "ekstern",
  gruppering: Gruppering,
  valgteKolonner?: string[],
): void {
  const kol = kolTekst(t);
  const ekstern = mottaker === "ekstern";
  const alleRader = grupper.flatMap((g) => g.rader);

  // Kolonnesett + rekkefølge (flateparitet, config v3): malens `valgteKolonner`
  // ordrett — nøyaktig samme kolonner som skjerm/PDF. Mangler valget: dagens fulle
  // sett (Excel viste ALT; beholdt uendret for maler uten kolonnevalg). Ekstern-
  // regelen (Status/Ansattnr) filtreres bort strukturelt i begge veier.
  const harValg = !!(valgteKolonner && valgteKolonner.length > 0);
  const koler: TimerKolKey[] = harValg
    ? losTimerKolonner(alleRader, mottaker, valgteKolonner)
    : // RETUR 2: uten kolonnevalg er de tre nummerkolonnene av (standard), resten som før.
      TIMER_KOL_KEYS_UTEN_PROSJEKTNUMMER.filter((k) => !(ekstern && INTERNE_TIMER_KOLONNER.includes(k)));

  // ID-kolonnen (tynn koblingsnøkkel) er Excel-only og aldri valgbar — kun i legacy
  // intern-modus. Ved eksplisitt kolonnevalg finnes den ikke (skjerm/PDF har ingen ID).
  const medId = !harValg && !ekstern;

  const noekler = koler.map((k) => EXCEL_KOL[k].i18n);
  if (medId) noekler.push("kolId");
  ws.addRow(noekler.map(kol));
  ws.getRow(1).font = { bold: true };
  const antallKol = noekler.length;

  // Sum-kolonner = posisjonene til de summerbare kolonnene som faktisk er med.
  const sumKol = koler
    .map((k, i) => (EXCEL_KOL[k].sum ? i : -1))
    .filter((i) => i !== -1);

  const radVerdier = (r: DetaljRad): Array<string | number> => {
    const base: Array<string | number> = koler.map((k) => EXCEL_KOL[k].verdi(r, t, ekstern));
    if (medId) base.push(r.id);
    return base;
  };

  // Første datarad (etter header) — grand total SUBTOTAL(109) spenner herfra.
  // SUBTOTAL(109) ignorerer nøstede SUBTOTAL-celler → gruppe-subtotaler
  // dobbelttelles ikke i grand total (Excel-native, ikke en spesialkasse her).
  const førsteData = 2;
  for (const g of grupper) {
    if (gruppering !== "ingen" && g.overskrift !== null) {
      const hdr = ws.addRow([g.overskrift]);
      hdr.font = { bold: true };
    }
    const grFørste = ws.rowCount + 1;
    for (const r of g.rader) ws.addRow(radVerdier(r));
    const grSiste = ws.rowCount;
    // Gruppe-subtotal kun når faktisk gruppert («ingen» får bare grand total).
    if (gruppering !== "ingen" && g.overskrift !== null) {
      leggTilSumrad(
        ws,
        antallKol,
        sumKol,
        grFørste,
        grSiste,
        `${t("timer.eksport.subtotal")}: ${g.overskrift}`,
      );
    }
  }

  leggTilSumrad(ws, antallKol, sumKol, førsteData, ws.rowCount, t("timer.eksport.sumKontroll"));

  // Bredder følger kolonnesettet 1:1 (ID = 14 til slutt i legacy intern-modus).
  // Bredden leses fra den delte TIMER_KOL_BREDDE (flateparitet med skjerm/PDF).
  const bredder = koler.map((k) => TIMER_KOL_BREDDE[k].excel);
  if (medId) bredder.push(14);
  settBredder(ws, bredder);
}

/**
 * Excel-eksport (4 ark: Sammendrag + Per prosjekt + Per dag + Detaljer).
 *
 * Aggregat-arkene (Sammendrag/Per prosjekt/Per dag) beholdes — vi vet ikke hvem
 * som bruker dem, og å fjerne output på en slutning er den stille bruddformen.
 * Detalj-arket (ett kronologisk «Detaljer» med Type-kolonne, fase 2) matet av
 * timer.rapport.detaljEksport hentet ved eksport-klikk, filtrert på `valgteRadTyper`
 * (radvalget fra Tilpasset-modalen; default = alle fire typer).
 */
export async function eksporterXlsx(
  input: EksportInput,
  detalj: DetaljEksport,
  t: OversettFn,
  opts: EksportOpts = {},
): Promise<void> {
  const valgteRadTyper = opts.radTyper ?? ALLE_RADTYPER;
  const mottaker = opts.mottaker ?? "intern";
  const gruppering: Gruppering = opts.gruppering ?? "ingen";
  const ekstern = mottaker === "ekstern";

  const ExcelJSModule = await import("exceljs");
  const ExcelJS =
    (ExcelJSModule as unknown as { default?: typeof import("exceljs") }).default ??
    (ExcelJSModule as unknown as typeof import("exceljs"));
  const wb = new (ExcelJS as { Workbook: new () => import("exceljs").Workbook }).Workbook();

  const kol = kolTekst(t);

  // Del (b) (Kenneth «ja til begge, ingen import leser lønnsfila»): intern Excel får arket «Poster» først
  // og aktivt, samme tabell som skjermen. Arkene under er uendret.
  if (!ekstern) {
    const tabell = internPosterTabell(detalj, t, { radTyper: valgteRadTyper, gruppering, valgteKolonner: opts.valgteKolonner });
    skrivPosterArk(wb.addWorksheet(t("firma.timer.rapport.poster.ark")), posterArk(tabell, t));
  }

  // Ark 1: Sammendrag. Ekstern (fase 4) dropper status-tellingene (Kladd/Sendt/Attestert).
  const wsSam = wb.addWorksheet(t("timer.eksport.ark.sammendrag"));
  const maskinSam: MaskinPlass = ekstern ? null : "etterTotal";
  wsSam.addRow(sammendragKol(ekstern, maskinSam).map(kol));
  wsSam.getRow(1).font = { bold: true };
  for (const rad of sammendragRader(input.ansatte, ekstern, maskinSam)) {
    wsSam.addRow(rad);
  }
  wsSam.columns.forEach((col) => {
    col.width = 18;
  });

  // Ark 2: Per prosjekt (aggregat, uendret — én rad per ansatt × prosjekt)
  const wsPro = wb.addWorksheet(t("timer.eksport.ark.etterProsjekt"));
  wsPro.addRow(perProsjektOverskrifter(opts.valgteKolonner, !ekstern).map(kol));
  wsPro.getRow(1).font = { bold: true };
  for (const rad of perProsjektRader(input.ansatte, opts.valgteKolonner, !ekstern)) wsPro.addRow(rad);
  wsPro.columns.forEach((col) => {
    col.width = 22;
  });

  // Ark 3: Per dag (aggregat, uendret — én rad per ansatt × dag)
  const wsDag = wb.addWorksheet(t("timer.eksport.ark.etterDag"));
  wsDag.addRow([...PER_DAG_KOL, ...(ekstern ? [] : ["kolMaskintimer"])].map(kol));
  wsDag.getRow(1).font = { bold: true };
  for (const a of input.ansatte) {
    for (const d of a.perDag) {
      wsDag.addRow([
        a.navn ?? a.email,
        a.ansattnummer ?? "",
        d.dato,
        formaterNorsk(d.timer),
        ...(ekstern ? [] : [formaterNorsk(d.maskintimer ?? 0)]),
      ]);
    }
  }
  wsDag.columns.forEach((col) => {
    col.width = 18;
  });

  // Ark 4: Detaljer (ett kronologisk ark med Type-kolonne, radvalg-filtrert).
  // SAMME radsett/rekkefølge som PDF-en (delt @sitedoc/shared byggDetaljRader),
  // pakket i grupper (fase 4) via SAMME grupperDetaljRader som PDF-en.
  const detaljRader = byggDetaljRader(detalj, valgteRadTyper);
  const grupper = grupperDetaljRader(detaljRader, gruppering);
  byggDetaljerArk(
    wb.addWorksheet(t("timer.eksport.ark.detaljer")),
    grupper,
    t,
    mottaker,
    gruppering,
    opts.valgteKolonner,
  );

  const buffer = await wb.xlsx.writeBuffer();
  lastNed(
    new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
    lagFilnavn(input.firmanavn, input.fra, input.til, "xlsx"),
  );
}


/* ------------------------------------------------------------------ */
/*  Del (b) — rapportens Detaljer som Poster (skjerm, intern Excel)    */
/* ------------------------------------------------------------------ */

/** Sumradenes tekst: «Sum <gruppe>» og «Totalsum», som i Detaljer. */
export function posterSumTekst(t: OversettFn): (navn: string | null) => string {
  return (navn) => (navn ? t("firma.timer.rapport.detaljer.subtotal", { navn }) : t("firma.timer.rapport.detaljer.grandTotal"));
}

/** Postene for intern mottaker (skjerm og intern Excel) — `internPosterTabell` i shared med lib-ens sumtekster. */
export function internPosterTabell(
  detalj: DetaljEksport,
  t: OversettFn,
  opts: { radTyper: readonly DetaljRadType[]; gruppering: Gruppering; valgteKolonner?: readonly string[] },
): PosterTabell {
  return delt_internPosterTabell(detalj, { ...opts, sumTekst: posterSumTekst(t) });
}

/** Skriv arket «Poster»: fet overskrift, underlinjer gruppert (outline), strek under hver post. */
function skrivPosterArk(ws: import("exceljs").Worksheet, ark: { overskrift: string[]; rader: FakturaArkRad[] }): void {
  ws.properties.outlineProperties = { summaryBelow: false, summaryRight: false };
  ws.addRow(ark.overskrift);
  ws.getRow(1).font = { bold: true };
  const kant = { bottom: { style: "thin" as const, color: { argb: "FF9CA3AF" } } };
  for (const r of ark.rader) {
    const rad = ws.addRow(r.celler);
    if (r.nivaa === 1) rad.outlineLevel = 1;
    if (r.sum) rad.font = { bold: true };
    if (r.sistIPost) rad.eachCell({ includeEmpty: true }, (c) => { c.border = kant; });
  }
  ws.columns.forEach((col, i) => {
    col.width = i === 0 ? 6 : 16;
  });
}

/**
 * PDF-tekstene for Poster (api `posterTekster`, del (b)): overskrift pr. kolonne-id og maler der api fletter
 * inn {navn}, {status} og {timer} (api har ingen i18n). Lønnsart- og tilleggskolonnene heter det de heter.
 */
export function byggPosterPdfTekster(t: OversettFn) {
  const overskrifter: Record<string, string> = {};
  for (const kol of POSTER_TEKST_KOLONNER) overskrifter[kol] = posterOverskrift(t, { id: kol, art: "tekst", kol });
  overskrifter.aktivitetMaskin = posterOverskrift(t, { id: "aktivitetMaskin", art: "tekst", kol: "aktivitetMaskin" });
  overskrifter.maskintimer = posterOverskrift(t, { id: "maskintimer", art: "maskintimer" });
  overskrifter.utlegg = posterOverskrift(t, { id: "utlegg", art: "utlegg" });
  return {
    overskrifter,
    subtotal: t("firma.timer.rapport.detaljer.subtotal", { navn: "{navn}" }),
    totalsum: t("firma.timer.rapport.detaljer.grandTotal"),
    herav: t("firma.timer.rapport.detaljer.heravIkkeAttestert", { timer: "{timer}" }),
    statusBlandet: t("firma.timer.rapport.poster.statusBlandet", { status: "{status}" }),
  };
}

/** Overskriften til en Poster-kolonne. Lønnsarter og tillegg heter det de heter i firmaet. */
export function posterOverskrift(t: OversettFn, k: PosterKolonne): string {
  const f = (n: string) => t(`firma.timer.rapport.faktura.${n}`);
  switch (k.art) {
    case "lonnsart":
    case "tillegg":
      return k.navn;
    case "maskintimer":
      return t(`timer.eksport.${TIMER_KOL_I18N.maskintimer}`);
    case "utlegg":
      return f("kolUtlegg");
    case "tekst":
      if (k.kol === "post") return f("kolPost");
      if (k.kol === "fraTil") return f("kolFraTil");
      if (k.kol === "aktivitetMaskin") return f("kolAktivitetMaskin");
      return t(`timer.eksport.${TIMER_KOL_I18N[k.kol]}`);
  }
}

/**
 * Arket «Poster» (intern Excel, del (b)) som rader. Kolonnen «Post» står først, så underlinjene kan kobles
 * til posten etter sortering. Underlinjene er `nivaa` 1 (outline), sumradene fete.
 */
export function posterArk(tabell: PosterTabell, t: OversettFn): { overskrift: string[]; rader: FakturaArkRad[] } {
  const overskrift = [t("firma.timer.rapport.faktura.kolPost"), ...tabell.kolonner.map((k) => posterOverskrift(t, k))];
  const rader: FakturaArkRad[] = [];
  for (const r of tabell.rader) {
    if (r.art === "gruppe") continue;
    if (r.art === "post" || r.art === "under") {
      rader.push({ celler: [r.nr, ...r.celler], nivaa: r.art === "under" ? 1 : 0, sistIPost: r.sistIPost, sum: false });
    } else {
      rader.push({ celler: ["", ...r.celler], nivaa: 0, sistIPost: true, sum: true });
    }
  }
  return { overskrift, rader };
}

/* ------------------------------------------------------------------ */
/*  B127/B128 — Fakturagrunnlag «Poster»                               */
/* ------------------------------------------------------------------ */

/** De oversatte strengene til PDF-en (api `fakturaTekster`) — samme nøkler som Excel-arket bruker. */
export function byggFakturaTekster(t: OversettFn) {
  const k = (n: string) => t(`firma.timer.rapport.faktura.${n}`);
  return {
    dokumentTittel: t("firma.timer.rapport.maler.fakturagrunnlag"),
    periode: t("firma.timer.rapport.pdf.periode"),
    prosjekt: t("firma.timer.rapport.pdf.prosjekt"),
    alle: t("firma.timer.rapport.pdf.alle"),
    detteFaktureres: k("detteFaktureres"),
    jobber: k("jobber"),
    kategori: k("kategori"),
    mengde: k("mengde"),
    katLonnsart: k("katLonnsart"),
    katMaskin: k("katMaskin"),
    katTillegg: k("katTillegg"),
    katUtlegg: k("katUtlegg"),
    enhetTimer: k("enhetTimer"),
    enhetKr: k("enhetKr"),
    kolDato: k("kolDato"),
    kolAnsatt: k("kolAnsatt"),
    kolUnderprosjekt: k("kolUnderprosjekt"),
    kolAktivitetMaskin: k("kolAktivitetMaskin"),
    kolFraTil: k("kolFraTil"),
    kolMaskintimer: k("kolMaskintimer"),
    kolUtlegg: k("kolUtlegg"),
    kolBeskrivelse: k("kolBeskrivelse"),
    sum: k("sum"),
    // `{n}` erstattes med ansattens nummer (PDF-pakken har ingen i18n).
    arbeider: t("firma.timer.rapport.faktura.arbeider", { n: "{n}" }),
  };
}

/** Én rad i arket «Fakturagrunnlag». `nivaa` 1 = maskinens underlinje (outline), `sistIPost` = kant under. */
export type FakturaArkRad = { celler: Array<string | number | null>; nivaa: 0 | 1; sistIPost: boolean; sum: boolean };

/**
 * Arket «Fakturagrunnlag» som rader (ren funksjon, testbar uten exceljs). Kolonnen «Post» står på hver rad;
 * underlinjen har tom dato, ansatt og prosjekt. Bare kolonner som finnes i perioden er med.
 */
export function fakturaArk(g: FakturaGrunnlag, t: OversettFn, ansattSomNummer: boolean): { overskrift: string[]; rader: FakturaArkRad[] } {
  const k = (n: string) => t(`firma.timer.rapport.faktura.${n}`);
  const medUnder = g.prosjekter.some((p) => p.poster.some((x) => x.underprosjekt));
  const medBeskr = g.prosjekter.some((p) => p.poster.some((x) => x.beskrivelse));
  const overskrift = [
    k("kolPost"), k("kolDato"), k("kolAnsatt"), k("kolProsjekt"),
    ...(medUnder ? [k("kolUnderprosjekt")] : []),
    k("kolAktivitetMaskin"), k("kolFraTil"),
    ...g.lonnsarter,
    ...(g.harMaskin ? [k("kolMaskintimer")] : []),
    ...g.tillegg,
    ...(g.harUtlegg ? [k("kolUtlegg")] : []),
    ...(medBeskr ? [k("kolBeskrivelse")] : []),
  ];
  const tallene = (timer: Record<string, number>, maskin: number | null, tillegg: Record<string, number>, utlegg: number | null) => [
    ...g.lonnsarter.map((l) => timer[l] ?? null),
    ...(g.harMaskin ? [maskin] : []),
    ...g.tillegg.map((x) => tillegg[x] ?? null),
    ...(g.harUtlegg ? [utlegg] : []),
  ];
  const rader: FakturaArkRad[] = [];
  for (const pr of g.prosjekter) {
    for (const p of pr.poster) {
      const ansatt = ansattSomNummer ? t("firma.timer.rapport.faktura.arbeider", { n: String(p.ansattNummer) }) : p.ansattNavn;
      const fraTil = p.fraTid && p.tilTid ? `${p.fraTid}–${p.tilTid}` : "";
      const harMannskap = Object.keys(p.timer).length > 0 || Object.keys(p.tillegg).length > 0 || p.utlegg !== null;
      const linjer: FakturaArkRad[] = [];
      const forste = (betegnelse: string, tall: Array<number | null>) => ({
        celler: [p.nr, p.dato, ansatt, pr.prosjekt, ...(medUnder ? [p.underprosjekt ?? ""] : []), betegnelse, fraTil, ...tall, ...(medBeskr ? [p.beskrivelse ?? ""] : [])],
        nivaa: 0 as const, sistIPost: false, sum: false,
      });
      const under = (navn: string, timer: number) => ({
        celler: [p.nr, "", "", "", ...(medUnder ? [""] : []), navn, "", ...tallene({}, timer, {}, null), ...(medBeskr ? [""] : [])],
        nivaa: 1 as const, sistIPost: false, sum: false,
      });
      if (harMannskap) {
        linjer.push(forste(p.aktivitet ?? "", tallene(p.timer, null, p.tillegg, p.utlegg)));
        for (const m of p.maskiner) linjer.push(under(m.navn, m.timer));
      } else {
        const [m0, ...resten] = p.maskiner;
        if (m0) linjer.push(forste(m0.navn, tallene({}, m0.timer, {}, null)));
        for (const m of resten) linjer.push(under(m.navn, m.timer));
      }
      if (linjer.length > 0) linjer[linjer.length - 1]!.sistIPost = true;
      rader.push(...linjer);
    }
    rader.push({
      celler: ["", "", "", `${k("sum")} ${pr.prosjekt}`, ...(medUnder ? [""] : []), "", "", ...tallene(pr.sum.timer, pr.sum.maskintimer || null, pr.sum.tillegg, pr.sum.utlegg || null), ...(medBeskr ? [""] : [])],
      nivaa: 0, sistIPost: true, sum: true,
    });
  }
  return { overskrift, rader };
}

/**
 * Excel for fakturagrunnlaget «Poster»: arket «Fakturagrunnlag» først og aktivt, så «Detaljer» som i dag
 * (ekstern mottaker). Sammendrag, Etter prosjekt og Etter dag er ikke med (§ 8.33 «Forsvinner»). Med
 * «Arbeider 1, 2 …» bærer også «Detaljer» nummeret i stedet for navnet.
 */
export async function eksporterFakturaXlsx(
  input: { fra: string; til: string; firmanavn: string },
  detalj: DetaljEksport,
  t: OversettFn,
  opts: { radTyper?: readonly DetaljRadType[]; ansattSomNummer: boolean; gruppering?: Gruppering; valgteKolonner?: string[] },
): Promise<void> {
  const ExcelJSModule = await import("exceljs");
  const ExcelJS =
    (ExcelJSModule as unknown as { default?: typeof import("exceljs") }).default ??
    (ExcelJSModule as unknown as typeof import("exceljs"));
  const wb = new (ExcelJS as { Workbook: new () => import("exceljs").Workbook }).Workbook();

  const g = byggFakturaPoster(detalj, { radTyper: opts.radTyper });
  const ark = fakturaArk(g, t, opts.ansattSomNummer);
  const ws = wb.addWorksheet(t("firma.timer.rapport.faktura.ark"), {
    properties: { outlineProperties: { summaryBelow: false, summaryRight: false } },
  });
  ws.addRow(ark.overskrift);
  ws.getRow(1).font = { bold: true };
  const kant = { bottom: { style: "thin" as const, color: { argb: "FF9CA3AF" } } };
  for (const r of ark.rader) {
    const rad = ws.addRow(r.celler);
    if (r.nivaa === 1) rad.outlineLevel = 1;
    if (r.sum) rad.font = { bold: true };
    if (r.sistIPost) rad.eachCell({ includeEmpty: true }, (c) => { c.border = kant; });
  }
  ws.columns.forEach((col, i) => {
    col.width = i === 0 ? 6 : i <= 2 ? 14 : 18;
  });

  // «Detaljer» bak, som i dag. B128: nummer i stedet for navn når malen sier det.
  const nummer = new Map<string, number>();
  for (const p of g.prosjekter.flatMap((x) => x.poster)) nummer.set(p.ansattNavn, p.ansattNummer);
  const navn = (a: string) => (opts.ansattSomNummer ? t("firma.timer.rapport.faktura.arbeider", { n: String(nummer.get(a) ?? "") }) : a);
  const rader = byggDetaljRader(detalj, opts.radTyper ?? ALLE_RADTYPER).map((r) => ({ ...r, ansatt: navn(r.ansatt) }));
  byggDetaljerArk(
    wb.addWorksheet(t("timer.eksport.ark.detaljer")),
    grupperDetaljRader(rader, opts.gruppering ?? "ingen"),
    t,
    "ekstern",
    opts.gruppering ?? "ingen",
    opts.valgteKolonner,
  );

  // Fila åpner på «Fakturagrunnlag».
  wb.views = [{ x: 0, y: 0, width: 10000, height: 20000, firstSheet: 0, activeTab: 0, visibility: "visible" }];

  const buffer = await wb.xlsx.writeBuffer();
  lastNed(
    new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
    lagFilnavn(input.firmanavn, input.fra, input.til, "xlsx"),
  );
}

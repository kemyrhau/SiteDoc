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
  kundeTimerValgt,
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
  type ProsjektNumre,
  TIMER_KOL_KEYS,
  detaljCelleVerdi,
  detaljTypeEtikett,
  detaljBetegnelse,
  lonnsartTypeEtikett,
  satsEnhetEtikett,
  statusEtikett as deltStatusEtikett,
  KJENTE_EKSPORT_STATUSER,
  byggFakturaPoster,
  type FakturaGrunnlag,
  type PosterKolonne,
  type PosterTabell,
  internPosterTabell as delt_internPosterTabell,
  byggLinjerTabell,
  detaljCelleNokler,
  DETALJ_CELLE_NAVN_NOKLER,
  type LinjerTabell,
  type KategoriSumRad,
  type FakturaOppsett,
  kategoriSumRader,
  tallICelle,
  dagssumDato,
  dagssumPaa,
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
  /** B127: malens oppsett. «linjer» (C) gir arket «Linjer» først i stedet for «Poster» (ordre 2026-12-12). */
  oppsett?: FakturaOppsett;
  /** «Linjer»: dagssum (Kenneth 2026-12-16); utelatt = på. `sprak` formaterer timene i sumlinjen. */
  dagssum?: boolean;
  sprak?: string | null;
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
// Ordre 2026-12-12 («Linjer» (C)): etikettene bor i @sitedoc/shared (`detaljCelle.ts`), så api kan bygge de
// samme cellene. Navnene her står som før.
export function typeEtikett(t: OversettFn, type: DetaljRadType): string {
  return detaljTypeEtikett(t, type);
}
export { lonnsartTypeEtikett, satsEnhetEtikett };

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
const KJENTE_STATUSER = KJENTE_EKSPORT_STATUSER;

/** Oversett én status-verdi; ukjent/ny verdi → rå streng (skjul aldri en verdi vi ikke kjenner). */
export function statusEtikett(t: OversettFn, verdi: string): string {
  return deltStatusEtikett(t, verdi);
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
  return detaljBetegnelse(t, r, ekstern);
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
const EXCEL_KOL: Record<TimerKolKey, ExcelKolDesc> = Object.fromEntries(
  // Ordre 2026-12-12 («Linjer» (C)): celleverdien er den delte `detaljCelleVerdi` (samme som Linjer i api).
  ([...TIMER_KOL_KEYS] as TimerKolKey[]).map((k) => [
    k,
    {
      i18n: TIMER_KOL_I18N[k],
      sum: k === "timer" || k === "maskintimer" || k === "antall" || k === "belop" ? true : undefined,
      verdi: (r: DetaljRad, t: OversettFn, ekstern: boolean) => detaljCelleVerdi(r, k, t, ekstern),
    },
  ]),
) as Record<TimerKolKey, ExcelKolDesc>;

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
/**
 * POST 2026-12-17 (7) B: timer regnet fra minuttene (`timerFraMinutter`) er uavrundet (7,3333…). Celler med
 * flere enn to desimaler får tallformatet «0.00», så Excel viser 0,08 / 7,33 mens verdien under gir 7,50 når
 * kunden summerer. Alle lagrede tall har høyst to desimaler (Decimal(…, 2)), så bare minuttverdiene berøres.
 */
export function settTimerTallformat(wb: import("exceljs").Workbook): void {
  wb.eachSheet((ws) => {
    ws.eachRow((rad) => {
      rad.eachCell((c) => {
        if (typeof c.value === "number" && Math.round(c.value * 100) / 100 !== c.value) c.numFmt = "0.00";
      });
    });
  });
}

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
  // Oppsett «Linjer» (C, ordre 2026-12-12; skjerm = eksport): arket «Linjer» først, samme tabell som skjermen.
  if (!ekstern && opts.oppsett === "linjer") {
    const tabell = linjerTabell(detalj, t, {
      radTyper: valgteRadTyper,
      mottaker,
      gruppering,
      valgteKolonner: opts.valgteKolonner,
      dagssum: opts.dagssum,
      sprak: opts.sprak,
    });
    skrivPosterArk(wb.addWorksheet(t("firma.timer.rapport.linjer.ark")), linjerArk(tabell, t));
  } else if (!ekstern) {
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

  settTimerTallformat(wb);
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

/* ------------------------------------------------------------------ */
/*  Oppsett «Linjer» (C, ordre 2026-12-12)                             */
/* ------------------------------------------------------------------ */

/** «Linjer» for skjerm og Excel — `byggLinjerTabell` i shared med lib-ens oversetter og sumtekster. */
export function linjerTabell(
  detalj: DetaljEksport,
  t: OversettFn,
  opts: {
    radTyper: readonly DetaljRadType[];
    mottaker: "intern" | "ekstern";
    gruppering: Gruppering;
    valgteKolonner?: readonly string[];
    ansattSomNummer?: boolean;
    /** Dagssum (Kenneth 2026-12-16); utelatt = på (`dagssumPaa`). */
    dagssum?: boolean;
    sprak?: string | null;
  },
): LinjerTabell {
  return byggLinjerTabell(detalj, {
    radTyper: opts.radTyper,
    mottaker: opts.mottaker,
    gruppering: opts.gruppering,
    valgteKolonner: opts.valgteKolonner,
    t,
    ansattTekst: opts.ansattSomNummer ? (_navn, n) => t("firma.timer.rapport.faktura.arbeider", { n: String(n) }) : undefined,
    sumTekst: posterSumTekst(t),
    dagssumTekst: dagssumPaa(opts.dagssum) ? dagssumTekst(t, opts.sprak) : undefined,
  });
}

/** «Sum 06.12: 7,49 t» — dagssummen i «Linjer». */
export function dagssumTekst(t: OversettFn, sprak: string | null | undefined): (dato: string, timer: number) => string {
  return (dato, timer) =>
    t("firma.timer.rapport.linjer.dagssumLinje", { dato: dagssumDato(dato), timer: tallICelle("timer", timer, sprak) });
}

/** Kategorien i «Sum pr. kategori» (samme tekster som «Dette faktureres»). */
export function kategoriTekst(t: OversettFn, r: KategoriSumRad): string {
  const k = { lonnsart: "katLonnsart", maskin: "katMaskin", tillegg: "katTillegg", utlegg: "katUtlegg" }[r.kategori];
  return t(`firma.timer.rapport.faktura.${k}`);
}

/** Verdien i «Sum pr. kategori» som tekst: timer med «t», antall, kroner med «kr». */
export function kategoriVerdiTekst(t: OversettFn, r: KategoriSumRad, sprak: string | null | undefined): string {
  if (r.enhet === "timer") return `${tallICelle("timer", r.verdi, sprak)} ${t("firma.timer.rapport.faktura.enhetTimer")}`;
  if (r.enhet === "kr") return `${tallICelle("belop", r.verdi, sprak)} ${t("firma.timer.rapport.faktura.enhetKr")}`;
  return tallICelle("antall", r.verdi, sprak);
}

/**
 * PDF-tekstene for «Linjer» (api har ingen i18n): overskrift pr. kolonne, kartet `detaljCelleVerdi` oversettes
 * med (flettefeltet `navn` som `{navn}`), og tekstene til «Sum pr. kategori».
 */
export function byggLinjerPdfTekster(t: OversettFn) {
  const overskrifter: Record<string, string> = {};
  for (const k of TIMER_KOL_KEYS) overskrifter[k] = t(`timer.eksport.${TIMER_KOL_I18N[k]}`);
  const celleTekster: Record<string, string> = {};
  for (const n of detaljCelleNokler()) {
    celleTekster[n] = (DETALJ_CELLE_NAVN_NOKLER as readonly string[]).includes(n) ? t(n, { navn: "{navn}" }) : t(n);
  }
  return {
    overskrifter,
    celleTekster,
    // Runde 65: PDF-avsnittet heter som oppsettet, ikke «Detaljer».
    avsnitt: t("firma.timer.rapport.oppsett.linjer"),
    sumKategori: t("firma.timer.rapport.linjer.sumKategori"),
    kategori: t("firma.timer.rapport.faktura.kategori"),
    mengde: t("firma.timer.rapport.faktura.mengde"),
    katLonnsart: t("firma.timer.rapport.faktura.katLonnsart"),
    katMaskin: t("firma.timer.rapport.faktura.katMaskin"),
    katTillegg: t("firma.timer.rapport.faktura.katTillegg"),
    katUtlegg: t("firma.timer.rapport.faktura.katUtlegg"),
    enhetTimer: t("firma.timer.rapport.faktura.enhetTimer"),
    enhetKr: t("firma.timer.rapport.faktura.enhetKr"),
    arbeider: t("firma.timer.rapport.faktura.arbeider", { n: "{n}" }),
    // Dagssum: api fletter inn dato og timer.
    dagssum: t("firma.timer.rapport.linjer.dagssumLinje", { dato: "{dato}", timer: "{timer}" }),
  };
}

/**
 * Arket «Linjer» (intern) / «Fakturagrunnlag» (ekstern) med oppsett «Linjer»: linjene som `posterArk` (kolonnen
 * «Post» holder jobbens linjer sammen, kant bare under jobben), så en tom rad og «Sum pr. kategori» under.
 */
export function linjerArk(tabell: LinjerTabell, t: OversettFn): { overskrift: string[]; rader: FakturaArkRad[] } {
  const { overskrift, rader } = posterArk(tabell, t);
  const kat = kategoriSumRader(tabell.kategoriSum);
  if (kat.length > 0) {
    rader.push({ celler: [], nivaa: 0, sistIPost: false, sum: false });
    rader.push({
      celler: ["", t("firma.timer.rapport.linjer.sumKategori"), "", t("firma.timer.rapport.faktura.mengde")],
      nivaa: 0,
      sistIPost: true,
      sum: true,
    });
    for (const r of kat) {
      const enhet =
        r.enhet === "timer" ? t("firma.timer.rapport.faktura.enhetTimer") : r.enhet === "kr" ? t("firma.timer.rapport.faktura.enhetKr") : "";
      rader.push({ celler: ["", kategoriTekst(t, r), r.navn, r.verdi, enhet], nivaa: 0, sistIPost: false, sum: false });
    }
  }
  return { overskrift, rader };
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
    // Runde 65: PDF-avsnittet heter som oppsettet, ikke «Detaljer».
    avsnitt: t("firma.timer.rapport.oppsett.poster"),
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
    case "timerSum":
      return t(`timer.eksport.${TIMER_KOL_I18N.timer}`);
    case "utlegg":
      return f("kolUtlegg");
    case "linje":
      return t(`timer.eksport.${TIMER_KOL_I18N[k.kol]}`);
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
    kolTimer: t(`timer.eksport.${TIMER_KOL_I18N.timer}`),
    kolUtlegg: k("kolUtlegg"),
    kolBeskrivelse: k("kolBeskrivelse"),
    sum: k("sum"),
    // `{n}` erstattes med ansattens nummer (PDF-pakken har ingen i18n).
    arbeider: t("firma.timer.rapport.faktura.arbeider", { n: "{n}" }),
  };
}

/** Postens sum timer (summen av lønnsartene); `null` når posten ikke har timer. */
function sumTimer(timer: Record<string, number>): number | null {
  const v = Object.values(timer);
  return v.length > 0 ? v.reduce((a, b) => a + b, 0) : null;
}

/** Én rad i arket «Fakturagrunnlag». `nivaa` 1 = maskinens underlinje (outline), `sistIPost` = kant under. */
export type FakturaArkRad = { celler: Array<string | number | null>; nivaa: 0 | 1; sistIPost: boolean; sum: boolean };

/**
 * Arket «Fakturagrunnlag» som rader (ren funksjon, testbar uten exceljs). Kolonnen «Post» står på hver rad;
 * underlinjen har tom dato, ansatt og prosjekt. Bare kolonner som finnes i perioden er med.
 */
export function fakturaArk(
  g: FakturaGrunnlag,
  t: OversettFn,
  ansattSomNummer: boolean,
  /** `false`: uten «Fra–til» (bryteren i «Velg parameter», Kenneth 2026-12-16). */
  fraTil = true,
  /** «Timer» valgt: kolonnen «Timer» (postens sum) rett etter lønnsartene (POST 2026-12-17 (7) C). */
  timerSum = false,
): { overskrift: string[]; rader: FakturaArkRad[] } {
  const k = (n: string) => t(`firma.timer.rapport.faktura.${n}`);
  const medUnder = g.prosjekter.some((p) => p.poster.some((x) => x.underprosjekt));
  const medBeskr = g.prosjekter.some((p) => p.poster.some((x) => x.beskrivelse));
  const overskrift = [
    k("kolPost"), k("kolDato"), k("kolAnsatt"), k("kolProsjekt"),
    ...(medUnder ? [k("kolUnderprosjekt")] : []),
    k("kolAktivitetMaskin"), ...(fraTil ? [k("kolFraTil")] : []),
    ...g.lonnsarter,
    ...(timerSum ? [t(`timer.eksport.${TIMER_KOL_I18N.timer}`)] : []),
    ...(g.harMaskin ? [k("kolMaskintimer")] : []),
    ...g.tillegg,
    ...(g.harUtlegg ? [k("kolUtlegg")] : []),
    ...(medBeskr ? [k("kolBeskrivelse")] : []),
  ];
  const tallene = (timer: Record<string, number>, maskin: number | null, tillegg: Record<string, number>, utlegg: number | null) => [
    ...g.lonnsarter.map((l) => timer[l] ?? null),
    ...(timerSum ? [sumTimer(timer)] : []),
    ...(g.harMaskin ? [maskin] : []),
    ...g.tillegg.map((x) => tillegg[x] ?? null),
    ...(g.harUtlegg ? [utlegg] : []),
  ];
  const rader: FakturaArkRad[] = [];
  for (const pr of g.prosjekter) {
    for (const p of pr.poster) {
      const ansatt = ansattSomNummer ? t("firma.timer.rapport.faktura.arbeider", { n: String(p.ansattNummer) }) : p.ansattNavn;
      const tid = fraTil ? [p.fraTid && p.tilTid ? `${p.fraTid}–${p.tilTid}` : ""] : [];
      const harMannskap = Object.keys(p.timer).length > 0 || Object.keys(p.tillegg).length > 0 || p.utlegg !== null;
      const linjer: FakturaArkRad[] = [];
      const forste = (betegnelse: string, tall: Array<number | null>) => ({
        celler: [p.nr, p.dato, ansatt, pr.prosjekt, ...(medUnder ? [p.underprosjekt ?? ""] : []), betegnelse, ...tid, ...tall, ...(medBeskr ? [p.beskrivelse ?? ""] : [])],
        nivaa: 0 as const, sistIPost: false, sum: false,
      });
      const under = (navn: string, timer: number) => ({
        celler: [p.nr, "", "", "", ...(medUnder ? [""] : []), navn, ...(fraTil ? [""] : []), ...tallene({}, timer, {}, null), ...(medBeskr ? [""] : [])],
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
      celler: ["", "", "", `${k("sum")} ${pr.prosjekt}`, ...(medUnder ? [""] : []), "", ...(fraTil ? [""] : []), ...tallene(pr.sum.timer, pr.sum.maskintimer || null, pr.sum.tillegg, pr.sum.utlegg || null), ...(medBeskr ? [""] : [])],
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
  opts: {
    radTyper?: readonly DetaljRadType[];
    ansattSomNummer: boolean;
    gruppering?: Gruppering;
    valgteKolonner?: string[];
    /** «linjer» (C): arket «Fakturagrunnlag» får linjene og «Sum pr. kategori» i stedet for postene. */
    oppsett?: FakturaOppsett;
    dagssum?: boolean;
    sprak?: string | null;
    /** Kundens postform: `false` = uten «Fra–til». Utelatt = med. */
    fraTil?: boolean;
  },
): Promise<void> {
  const ExcelJSModule = await import("exceljs");
  const ExcelJS =
    (ExcelJSModule as unknown as { default?: typeof import("exceljs") }).default ??
    (ExcelJSModule as unknown as typeof import("exceljs"));
  const wb = new (ExcelJS as { Workbook: new () => import("exceljs").Workbook }).Workbook();

  const g = byggFakturaPoster(detalj, { radTyper: opts.radTyper });
  const ark =
    opts.oppsett === "linjer"
      ? linjerArk(
          linjerTabell(detalj, t, {
            radTyper: opts.radTyper ?? ALLE_RADTYPER,
            mottaker: "ekstern",
            gruppering: opts.gruppering ?? "prosjekt",
            valgteKolonner: opts.valgteKolonner,
            ansattSomNummer: opts.ansattSomNummer,
            dagssum: opts.dagssum,
            sprak: opts.sprak,
          }),
          t,
        )
      : fakturaArk(g, t, opts.ansattSomNummer, opts.fraTil !== false, kundeTimerValgt(byggDetaljRader(detalj, opts.radTyper ?? ALLE_RADTYPER), opts.valgteKolonner));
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

  settTimerTallformat(wb);
  const buffer = await wb.xlsx.writeBuffer();
  lastNed(
    new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
    lagFilnavn(input.firmanavn, input.fra, input.til, "xlsx"),
  );
}

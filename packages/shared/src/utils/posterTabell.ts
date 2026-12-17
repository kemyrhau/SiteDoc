/**
 * Rapportens Detaljer som «Poster» (del (b), Kenneth 2026-12-11 «Ja til begge» og «ja til begge, ingen import
 * leser lønnsfila»). Postene kommer fra `byggFakturaPoster`; her oversettes malens kolonnevalg til postens
 * kolonner, og tabellen bygges én gang for skjerm, intern Excel (arket «Poster») og intern PDF. De tre
 * flatene leser samme rader og kan derfor ikke bli uenige.
 *
 * Kolonne-oversettelsen (plan godkjent av orkestrator 2026-12-11):
 *  - Tekst- og nummerkolonnene vises, skjules og flyttes som i Detaljer.
 *  - «Aktivitet / maskin» står alltid (maskinlinjen har ellers ikke noe navn). Valgt Aktivitet gir plassen.
 *  - Timer, Lønnsart, Type, Lønnsart-type, Sats-enhet, Maskintimer, Antall og Beløp blir tallblokken: én
 *    kolonne pr. lønnsart, Maskintimer, én pr. tillegg, Utlegg. Blokken står der «Timer» står, ellers der
 *    første av Lønnsart/Type står, ellers etter siste tekstkolonne.
 *  - `POSTER_UTEN_EGEN_KOLONNE` har ingen kolonne i Poster (åpent punkt hos Kenneth; endres her).
 */
import {
  byggDetaljRader,
  losTimerKolonner,
  type DetaljEksportKilde,
  type DetaljRadType,
  type Gruppering,
  type TimerKolKey,
} from "./timerDetaljRader";
import { byggFakturaPoster, type FakturaGrunnlag, type FakturaPost, type FakturaSum, type StatusAndel } from "./fakturaPoster";
import { tallICelle } from "./tallformat";

/** Tekstkolonner postlinjen kan bære. `post` og `fraTil` brukes bare av fakturagrunnlagets faste oppsett. */
export const POSTER_TEKST_KOLONNER = [
  "post",
  "dato",
  "ansatt",
  "ansattnr",
  "prosjekt",
  "prosjektnummer",
  "eksterntProsjektnr",
  "sitedocNr",
  "byggeplass",
  "underprosjekt",
  "fraTid",
  "tilTid",
  "fraTil",
  "beskrivelse",
] as const;
export type PosterTekstKol = (typeof POSTER_TEKST_KOLONNER)[number];

/**
 * Detaljer-kolonner uten egen kolonne i Poster. Åpent punkt hos Kenneth (orkestrator 2026-12-11): flyttes en
 * nøkkel ut herfra, må den få en celle i `tekstCelle` og en plass i `POSTER_TEKST_KOLONNER`.
 */
export const POSTER_UTEN_EGEN_KOLONNE: readonly TimerKolKey[] = [
  "mengde",
  "enhet",
  "reise",
  "retning",
  "fraSted",
  "tilSted",
  "avstandKm",
  "kjoretidMin",
  "reiseKilde",
  "tidKilde",
  "normStatus",
  "status",
];

/** Detaljer-kolonner som går inn i tallblokken. */
export const POSTER_I_TALLBLOKK: readonly TimerKolKey[] = [
  "timer",
  "betegnelse",
  "type",
  "lonnsartType",
  "satsEnhet",
  "maskintimer",
  "antall",
  "belop",
];

export type PosterKol = PosterTekstKol | "aktivitetMaskin" | "tall";

/**
 * Oversett Detaljer-kolonnene (malens valg, løst med `losTimerKolonner`) til Postenes kolonner.
 */
export function posterKolonner(detaljKoler: readonly TimerKolKey[]): PosterKol[] {
  const ut: PosterKol[] = [];
  let vedTimer: number | null = null;
  let vedLonnsart: number | null = null;
  for (const k of detaljKoler) {
    if ((POSTER_TEKST_KOLONNER as readonly string[]).includes(k)) ut.push(k as PosterTekstKol);
    else if (k === "aktivitet") ut.push("aktivitetMaskin");
    else if (k === "timer") vedTimer = ut.length;
    else if ((k === "betegnelse" || k === "type") && vedLonnsart === null) vedLonnsart = ut.length;
  }
  const plass = vedTimer ?? vedLonnsart ?? ut.length;
  ut.splice(plass, 0, "tall");
  if (!ut.includes("aktivitetMaskin")) ut.splice(ut.indexOf("tall"), 0, "aktivitetMaskin");
  return ut;
}

/**
 * Fakturagrunnlagets faste kolonner (kunden; kolonnevalget styrer dem ikke) — som arket «Fakturagrunnlag».
 * `fraTil: false` tar bort «Fra–til» (bryteren i «Velg parameter», Kenneth 2026-12-16); utelatt = med.
 */
export function fakturaPosterKolonner(g: FakturaGrunnlag, opts: { fraTil?: boolean } = {}): PosterKol[] {
  const alle = g.grupper.flatMap((x) => x.poster);
  return [
    "dato",
    "ansatt",
    "prosjekt",
    ...(alle.some((p) => p.underprosjekt) ? (["underprosjekt"] as const) : []),
    "aktivitetMaskin",
    ...(opts.fraTil === false ? [] : (["fraTil"] as const)),
    "tall",
    ...(alle.some((p) => p.beskrivelse) ? (["beskrivelse"] as const) : []),
  ];
}

export type PosterKolonne =
  | { id: string; art: "tekst"; kol: PosterTekstKol | "aktivitetMaskin" }
  | { id: string; art: "lonnsart" | "tillegg"; navn: string }
  | { id: "maskintimer"; art: "maskintimer" }
  /** Kundens postform: postens sum timer (summen av lønnsartkolonnene), når «Timer» er valgt (POST 2026-12-17 (7) C). */
  | { id: "timer"; art: "timerSum" }
  | { id: "utlegg"; art: "utlegg" }
  /** Oppsett «Linjer» (C): en Detaljer-kolonne rett fra kolonnevalget (`linjerTabell.ts`). */
  | { id: string; art: "linje"; kol: TimerKolKey };

export type PosterCelle = string | number | null;

export type PosterRad =
  | { art: "gruppe"; navn: string }
  | { art: "post"; nr: number; celler: PosterCelle[]; status: string; statusFordeling: StatusAndel[]; sistIPost: boolean }
  | { art: "under"; nr: number; celler: PosterCelle[]; status: string; egetMerke: boolean; sistIPost: boolean }
  /** `dag`: dagssummen i «Linjer» (Kenneth 2026-12-16), ellers gruppesummen. */
  | { art: "sum"; navn: string; celler: PosterCelle[]; ikkeAttestertTimer: number; dag?: true }
  | { art: "total"; celler: PosterCelle[]; ikkeAttestertTimer: number };

export type PosterTabell = { kolonner: PosterKolonne[]; rader: PosterRad[] };

/** Blandet status: mer enn én status blant mannskapslinjene. */
export function erBlandetStatus(p: Pick<FakturaPost, "statusFordeling">): boolean {
  return p.statusFordeling.length > 1;
}

/**
 * Bygg tabellen. `maskinAlltid` (intern): Maskintimer står også ved 0,00. `ansattTekst` lar kunden få
 * «Arbeider n». Sumradene får `sumTekst` i første kolonne. Gruppe-overskrift og gruppesum står bare når
 * gruppen har navn (gruppering prosjekt/ansatt); totalsummen står alltid.
 */
export function byggPosterTabell(
  g: FakturaGrunnlag,
  koler: readonly PosterKol[],
  opts: {
    maskinAlltid: boolean;
    ansattTekst?: (p: FakturaPost) => string;
    sumTekst: (navn: string | null) => string;
    /** «Timer» valgt i «Velg parameter»: kolonnen «Timer» rett etter lønnsartene, før Maskintimer (POST 2026-12-17 (7) C). */
    timerSum?: boolean;
  },
): PosterTabell {
  const medMaskin = opts.maskinAlltid || g.harMaskin;
  const kolonner: PosterKolonne[] = [];
  for (const k of koler) {
    if (k !== "tall") {
      kolonner.push({ id: k, art: "tekst", kol: k });
      continue;
    }
    for (const navn of g.lonnsarter) kolonner.push({ id: `lonnsart:${navn}`, art: "lonnsart", navn });
    if (opts.timerSum) kolonner.push({ id: "timer", art: "timerSum" });
    if (medMaskin) kolonner.push({ id: "maskintimer", art: "maskintimer" });
    for (const navn of g.tillegg) kolonner.push({ id: `tillegg:${navn}`, art: "tillegg", navn });
    if (g.harUtlegg) kolonner.push({ id: "utlegg", art: "utlegg" });
  }

  // `timerTotal`: sum timer regnet av uavrundede lønnsarter (RETUR 2026-12-17 (9)); aldri summen av de avrundede cellene.
  type Tall = { timer: Record<string, number>; timerTotal: number | null; maskin: number | null; tillegg: Record<string, number>; utlegg: number | null };
  const rad = (tekst: (k: PosterTekstKol | "aktivitetMaskin") => PosterCelle, tall: Tall): PosterCelle[] =>
    kolonner.map((c) => {
      switch (c.art) {
        case "tekst":
          return tekst(c.kol);
        case "lonnsart":
          return tall.timer[c.navn] ?? null;
        case "timerSum":
          return tall.timerTotal;
        case "tillegg":
          return tall.tillegg[c.navn] ?? null;
        case "maskintimer":
          return tall.maskin;
        case "utlegg":
          return tall.utlegg;
        case "linje":
          return null; // Poster har ingen linje-kolonner (bare «Linjer», linjerTabell.ts)
      }
    });

  const postTekst = (p: FakturaPost, aktivitet: string) => (k: PosterTekstKol | "aktivitetMaskin"): PosterCelle => {
    switch (k) {
      case "post":
        return p.nr;
      case "dato":
        return p.dato;
      case "ansatt":
        return opts.ansattTekst ? opts.ansattTekst(p) : p.ansattNavn;
      case "ansattnr":
        return p.ansattnr ?? "";
      case "prosjekt":
        return p.prosjekt;
      case "prosjektnummer":
        return p.internProsjektnr ?? "";
      case "eksterntProsjektnr":
        return p.eksternProsjektnr ?? "";
      case "sitedocNr":
        return p.sitedocNr ?? "";
      case "byggeplass":
        return p.byggeplass ?? "";
      case "underprosjekt":
        return p.underprosjekt ?? "";
      case "fraTid":
        return p.fraTid ?? "";
      case "tilTid":
        return p.tilTid ?? "";
      case "fraTil":
        return p.fraTid && p.tilTid ? `${p.fraTid}–${p.tilTid}` : "";
      case "beskrivelse":
        return p.beskrivelse ?? "";
      case "aktivitetMaskin":
        return aktivitet;
    }
  };
  const underTekst = (p: FakturaPost, navn: string) => (k: PosterTekstKol | "aktivitetMaskin"): PosterCelle =>
    k === "aktivitetMaskin" ? navn : k === "post" ? p.nr : "";
  const sumRad = (tekst: string, s: FakturaSum): PosterCelle[] => {
    const celler = rad(() => "", {
      timer: s.timer,
      timerTotal: s.timerTotal,
      maskin: medMaskin ? s.maskintimer : null,
      tillegg: s.tillegg,
      utlegg: g.harUtlegg ? s.utlegg : null,
    });
    if (celler.length > 0) celler[0] = tekst;
    return celler;
  };

  const rader: PosterRad[] = [];
  for (const gr of g.grupper) {
    if (gr.navn) rader.push({ art: "gruppe", navn: gr.navn });
    for (const p of gr.poster) {
      const harMannskap = Object.keys(p.timer).length > 0 || Object.keys(p.tillegg).length > 0 || p.utlegg !== null;
      const linjer: PosterRad[] = [];
      const under = (m: FakturaPost["maskiner"][number]): PosterRad => ({
        art: "under",
        nr: p.nr,
        celler: rad(underTekst(p, m.navn), { timer: {}, timerTotal: null, maskin: m.timer, tillegg: {}, utlegg: null }),
        status: m.status,
        egetMerke: m.status !== p.status,
        sistIPost: false,
      });
      if (harMannskap) {
        linjer.push({
          art: "post",
          nr: p.nr,
          celler: rad(postTekst(p, p.aktivitet ?? ""), {
            timer: p.timer,
            timerTotal: p.timerTotal,
            maskin: null, // maskinen står på underlinjen; 0,00 vises i sumradene
            tillegg: p.tillegg,
            utlegg: p.utlegg,
          }),
          status: p.status,
          statusFordeling: p.statusFordeling,
          sistIPost: false,
        });
        for (const m of p.maskiner) linjer.push(under(m));
      } else {
        const [m0, ...resten] = p.maskiner;
        if (m0) {
          linjer.push({
            art: "post",
            nr: p.nr,
            celler: rad(postTekst(p, m0.navn), { timer: {}, timerTotal: null, maskin: m0.timer, tillegg: {}, utlegg: null }),
            status: p.status,
            statusFordeling: p.statusFordeling,
            sistIPost: false,
          });
        }
        for (const m of resten) linjer.push(under(m));
      }
      const siste = linjer[linjer.length - 1];
      if (siste && (siste.art === "post" || siste.art === "under")) siste.sistIPost = true;
      rader.push(...linjer);
    }
    if (gr.navn) rader.push({ art: "sum", navn: gr.navn, celler: sumRad(opts.sumTekst(gr.navn), gr.sum), ikkeAttestertTimer: gr.ikkeAttestertTimer });
  }
  rader.push({ art: "total", celler: sumRad(opts.sumTekst(null), g.totalt), ikkeAttestertTimer: g.ikkeAttestertTimer });
  return { kolonner, rader };
}

/** Detaljer-nøkkelen en Poster-kolonne står for ved flytting: tallblokken flyttes som «Timer». */
function tilDetaljNokkel(id: string): TimerKolKey | null {
  if (id === "post" || id === "fraTil") return null;
  if ((POSTER_TEKST_KOLONNER as readonly string[]).includes(id)) return id as TimerKolKey;
  if (id === "aktivitetMaskin") return "aktivitet";
  return "timer";
}

/**
 * Flytting i Poster-hodet skriver malens kolonnevalg (som «Velg parameter»). Nøklene Poster viser, får den nye
 * rekkefølgen på plassene de hadde i valget; resten av valget (kolonnene uten egen kolonne i Poster) står
 * urørt. En nøkkel som ikke var valgt (Aktivitet, Timer), settes inn foran den neste i den nye rekkefølgen.
 */
export function posterRekkefolgeTilValg(
  valgte: readonly TimerKolKey[],
  nyRekkefolge: readonly string[],
  tilNokkel: (id: string) => TimerKolKey | null = tilDetaljNokkel,
): TimerKolKey[] {
  const ny: TimerKolKey[] = [];
  for (const id of nyRekkefolge) {
    const k = tilNokkel(id);
    if (k && !ny.includes(k)) ny.push(k);
  }
  // Nøklene som var valgt, får den nye rekkefølgen på sine gamle plasser.
  const fantes = ny.filter((k) => valgte.includes(k));
  let i = 0;
  const ut: TimerKolKey[] = valgte.map((k) => (fantes.includes(k) ? fantes[i++]! : k));
  // Nye nøkler settes inn foran den neste i rekkefølgen som står der, ellers etter den forrige.
  ny.forEach((k, j) => {
    if (ut.includes(k)) return;
    const neste = ny.slice(j + 1).find((x) => ut.includes(x));
    const forrige = ny.slice(0, j).reverse().find((x) => ut.includes(x));
    const plass = neste ? ut.indexOf(neste) : forrige ? ut.indexOf(forrige) + 1 : ut.length;
    ut.splice(plass, 0, k);
  });
  return ut;
}

/**
 * Postene for intern mottaker: malens kolonnevalg (løst som i Detaljer, `losTimerKolonner`) oversatt til
 * Poster, Maskintimer alltid (vedtak del (a)). Skjermen, intern Excel og intern PDF (api) kaller denne, så
 * de tre viser samme tabell.
 */
export function internPosterTabell(
  kilde: DetaljEksportKilde,
  opts: {
    radTyper: readonly DetaljRadType[];
    gruppering: Gruppering;
    valgteKolonner?: readonly string[] | null;
    sumTekst: (navn: string | null) => string;
  },
): PosterTabell {
  const detaljKoler = losTimerKolonner(byggDetaljRader(kilde, opts.radTyper), "intern", opts.valgteKolonner);
  const g = byggFakturaPoster(kilde, { radTyper: opts.radTyper, gruppering: opts.gruppering });
  return byggPosterTabell(g, posterKolonner(detaljKoler), { maskinAlltid: true, sumTekst: opts.sumTekst });
}

/** Er kolonnen et tall (høyrejustert)? */
export function erPosterTall(k: PosterKolonne): boolean {
  if (k.art === "linje") return LINJE_TALL.has(k.kol);
  return k.art !== "tekst" || k.kol === "post";
}

/** «Linjer»: tallkolonnene (samme liste som `LINJER_TALL_KOLONNER`; kopiert hit for å unngå sirkulær import). */
const LINJE_TALL: ReadonlySet<string> = new Set(["timer", "maskintimer", "antall", "belop", "mengde", "avstandKm", "kjoretidMin"]);

/**
 * Cellen som tekst: timer og maskintimer med to desimaler, tillegg som antall, utlegg som beløp
 * (samme regel som Detaljer, `tallICelle`). Tekst og tom celle står som de er.
 */
export function posterCelleTekst(k: PosterKolonne, v: PosterCelle, sprak: string | null | undefined): string {
  if (v === null || v === "") return "";
  if (typeof v === "string") return v;
  switch (k.art) {
    case "lonnsart":
    case "timerSum":
      return tallICelle("timer", v, sprak);
    case "maskintimer":
      return tallICelle("maskintimer", v, sprak);
    case "tillegg":
      return tallICelle("antall", v, sprak);
    case "utlegg":
      return tallICelle("belop", v, sprak);
    case "tekst":
      return String(v);
    case "linje":
      // Kjøretid er hele minutter; resten etter kolonnens tallregel (`tallICelle`).
      return k.kol === "kjoretidMin" ? String(Math.round(v)) : tallICelle(k.kol, v, sprak);
  }
}

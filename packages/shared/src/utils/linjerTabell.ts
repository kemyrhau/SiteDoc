/**
 * Fakturagrunnlagets oppsett «Linjer» (C) — B127, vedtak-timer-web.md § Fakturagrunnlag pkt 1–2 og
 * § Rapportsiden pkt 3. Kenneth 2026-12-12: «Neste i køen er fakturagrunnlaget «Linjer» (C)-> go»; føringen
 * 2026-12-10: «vi kan benytte to rader for mannskap og maskin -> men vi kan ikke benytte to skillelinjer, og
 * vi kan ikke benytte dato på de to linjene, slik at ddet ser ut som om at det er en egen rad».
 *
 * Én linje pr. timelinje, maskin, tillegg og utlegg (`byggDetaljRader`, som den gamle lista). Linjene samles i
 * jobber (prosjektkortet, `kortId`): dato, ansatt og prosjekt står bare på jobbens første linje, og skillelinja
 * (`sistIPost`) står bare under jobbens siste. Rekkefølge: prosjekt → dag → ansatt → jobb. Summene pr.
 * kategori nederst er de samme som Poster regner («Dette faktureres», `byggFakturaPoster`).
 *
 * Tabellen har samme form som Poster (`PosterTabell`), så skjermen, Excel og PDF tegner den med koden de har.
 */
import {
  byggDetaljRader,
  erAttestertStatus,
  losTimerKolonner,
  type DetaljEksportKilde,
  type DetaljRad,
  type DetaljRadType,
  type Gruppering,
  type TimerKolKey,
} from "./timerDetaljRader";
import { byggFakturaPoster, type FakturaGrunnlag } from "./fakturaPoster";
import { posterRekkefolgeTilValg, type PosterCelle, type PosterKolonne, type PosterRad, type PosterTabell } from "./posterTabell";
import { TIMER_KOL_KEYS } from "./timerDetaljRader";
import { detaljCelleVerdi, type DetaljOversett } from "./detaljCelle";

/**
 * Kolonner «Linjer» ikke viser selv om de er valgt. Tom: C følger kolonnevalget og tar med reise-, mengde- og
 * statustekstkolonnene når de er valgt (Kenneth 2026-12-12: «ja, når valgt»; vedtak-timer-web.md § Fakturagrunnlag pkt 2).
 */
export const LINJER_UTEN_KOLONNE: readonly TimerKolKey[] = [];

/** Kolonnene som er tall (høyrejustert). */
export const LINJER_TALL_KOLONNER: readonly TimerKolKey[] = ["timer", "maskintimer", "antall", "belop", "mengde", "avstandKm", "kjoretidMin"];
/** Kolonnene som summeres i sum-radene. */
export const LINJER_SUM_KOLONNER: readonly TimerKolKey[] = ["timer", "maskintimer", "antall", "belop"];
/** Kolonnene som bare står på jobbens første linje (føringen: «ikke dato på de to linjene»). */
export const LINJER_JOBB_KOLONNER: readonly TimerKolKey[] = [
  "dato",
  "ansatt",
  "ansattnr",
  "prosjekt",
  "prosjektnummer",
  "eksterntProsjektnr",
  "sitedocNr",
];

/** «Sum pr. kategori» nederst: timer pr. lønnsart, maskintimer pr. maskin, tillegg pr. type, utlegg i kr. */
export type KategoriSum = FakturaGrunnlag["detteFaktureres"];
export type LinjerTabell = PosterTabell & { kategoriSum: KategoriSum };

/** Malens kolonnevalg for «Linjer» (som den gamle lista, `losTimerKolonner`; intern får alltid maskintimer). */
export function linjerKolonner(
  rader: DetaljRad[],
  mottaker: "intern" | "ekstern",
  valgteKolonner?: readonly string[] | null,
): TimerKolKey[] {
  return losTimerKolonner(rader, mottaker, valgteKolonner).filter((k) => !LINJER_UTEN_KOLONNE.includes(k));
}

const TYPE_REKKE: Record<DetaljRadType, number> = { timer: 0, maskin: 1, tillegg: 2, utlegg: 3 };

type Blokk = { rader: DetaljRad[]; i: number };
type Jobb = { forste: DetaljRad; blokker: Blokk[]; i: number };

export function byggLinjerTabell(
  kilde: DetaljEksportKilde,
  opts: {
    radTyper: readonly DetaljRadType[];
    mottaker: "intern" | "ekstern";
    gruppering: Gruppering;
    valgteKolonner?: readonly string[] | null;
    t: DetaljOversett;
    /** B128: kunden ser «Arbeider n» — får ansattens navn og nummer. */
    ansattTekst?: (navn: string, nummer: number) => string;
    sumTekst: (navn: string | null) => string;
  },
): LinjerTabell {
  const ekstern = opts.mottaker === "ekstern";
  // Én linje pr. registrering: time-maskinen foldes ikke inn på timeraden (som Poster, B127).
  const alle = byggDetaljRader(kilde, opts.radTyper, { foldTimeMaskin: false });
  const koler = linjerKolonner(alle, opts.mottaker, opts.valgteKolonner);
  const kolonner: PosterKolonne[] = koler.map((k) => ({ id: k, art: "linje", kol: k }));
  const g = byggFakturaPoster(kilde, { radTyper: opts.radTyper, gruppering: opts.gruppering });

  // B128: samme nummer pr. ansatt som Poster.
  const ansattNr = new Map<string, number>();
  for (const p of g.prosjekter.flatMap((x) => x.poster)) ansattNr.set(p.ansattNavn, p.ansattNummer);

  // Blokker: en timerad med maskinene nøstet under seg holdes samlet; alt annet er sin egen blokk.
  const blokker: Blokk[] = [];
  alle.forEach((r, i) => {
    const forrige = blokker[blokker.length - 1];
    if (r.nivaa === 1 && forrige) forrige.rader.push(r);
    else blokker.push({ rader: [r], i });
  });

  // Jobber: ansatt, dag, prosjekt og prosjektkort. Uten kortId er blokken sin egen jobb.
  const jobber = new Map<string, Jobb>();
  for (const b of blokker) {
    const r = b.rader[0]!;
    const nokkel = r.kortId
      ? `${r.ansattId ?? r.ansatt}\u0000${r.dato}\u0000${r.prosjekt}\u0000${r.kortId}`
      : `rad\u0000${b.i}`;
    const j = jobber.get(nokkel);
    if (j) j.blokker.push(b);
    else jobber.set(nokkel, { forste: r, blokker: [b], i: b.i });
  }
  const forsteFra = (j: Jobb): string => {
    const fra = j.blokker.map((b) => b.rader[0]!.fraTid).filter((x): x is string => !!x).sort();
    return fra[0] ?? "99:99";
  };
  for (const j of jobber.values()) {
    j.blokker.sort(
      (a, b) =>
        TYPE_REKKE[a.rader[0]!.type] - TYPE_REKKE[b.rader[0]!.type] ||
        (a.rader[0]!.fraTid ?? "99:99").localeCompare(b.rader[0]!.fraTid ?? "99:99") ||
        a.i - b.i,
    );
  }

  const gruppeNavn = (r: DetaljRad): string =>
    opts.gruppering === "prosjekt" ? r.prosjekt : opts.gruppering === "ansatt" ? r.ansatt : "";
  const sortert = Array.from(jobber.values()).sort((a, b) => {
    const x = a.forste;
    const y = b.forste;
    return (
      gruppeNavn(x).localeCompare(gruppeNavn(y), "nb") ||
      (opts.gruppering === "ansatt"
        ? x.dato.localeCompare(y.dato) || x.prosjekt.localeCompare(y.prosjekt, "nb")
        : x.prosjekt.localeCompare(y.prosjekt, "nb") || x.dato.localeCompare(y.dato) || x.ansatt.localeCompare(y.ansatt, "nb")) ||
      forsteFra(a).localeCompare(forsteFra(b)) ||
      a.i - b.i
    );
  });

  const celle = (r: DetaljRad, k: TimerKolKey, forste: boolean): PosterCelle => {
    if (!forste && LINJER_JOBB_KOLONNER.includes(k)) return "";
    if (k === "ansatt" && opts.ansattTekst) return opts.ansattTekst(r.ansatt, ansattNr.get(r.ansatt) ?? 0);
    const v = detaljCelleVerdi(r, k, opts.t, ekstern);
    return v === "" ? null : v;
  };

  type Sum = { tall: Map<TimerKolKey, number>; ikkeAttestert: number };
  const nySum = (): Sum => ({ tall: new Map(), ikkeAttestert: 0 });
  const leggTil = (s: Sum, r: DetaljRad) => {
    for (const k of LINJER_SUM_KOLONNER) {
      const v = detaljCelleVerdi(r, k, opts.t, ekstern);
      if (typeof v === "number") s.tall.set(k, (s.tall.get(k) ?? 0) + v);
    }
    if (r.timer !== null && !erAttestertStatus(r.status)) s.ikkeAttestert += r.timer;
  };
  const rund = (n: number) => Math.round(n * 100) / 100;
  const sumCeller = (tekst: string, s: Sum): PosterCelle[] => {
    const celler: PosterCelle[] = koler.map((k) => (LINJER_SUM_KOLONNER.includes(k) ? rund(s.tall.get(k) ?? 0) : null));
    if (celler.length > 0) celler[0] = tekst;
    return celler;
  };

  const rader: PosterRad[] = [];
  const totalt = nySum();
  let gruppe: { navn: string; sum: Sum } | null = null;
  const lukkGruppe = () => {
    if (gruppe && gruppe.navn) {
      rader.push({ art: "sum", navn: gruppe.navn, celler: sumCeller(opts.sumTekst(gruppe.navn), gruppe.sum), ikkeAttestertTimer: rund(gruppe.sum.ikkeAttestert) });
    }
  };
  let nr = 0;
  for (const j of sortert) {
    const navn = gruppeNavn(j.forste);
    if (!gruppe || gruppe.navn !== navn) {
      lukkGruppe();
      gruppe = { navn, sum: nySum() };
      if (navn) rader.push({ art: "gruppe", navn });
    }
    nr += 1;
    const linjer = j.blokker.flatMap((b) => b.rader);
    const forsteStatus = linjer[0]!.status;
    linjer.forEach((r, i) => {
      leggTil(gruppe!.sum, r);
      leggTil(totalt, r);
      const celler = koler.map((k) => celle(r, k, i === 0));
      const sistIPost = i === linjer.length - 1;
      rader.push(
        i === 0
          ? { art: "post", nr, celler, status: r.status, statusFordeling: [{ status: r.status, timer: r.timer ?? 0 }], sistIPost }
          : { art: "under", nr, celler, status: r.status, egetMerke: r.status !== forsteStatus, sistIPost },
      );
    });
  }
  lukkGruppe();
  rader.push({ art: "total", celler: sumCeller(opts.sumTekst(null), totalt), ikkeAttestertTimer: rund(totalt.ikkeAttestert) });

  return { kolonner, rader, kategoriSum: g.detteFaktureres };
}

/** Én rad i «Sum pr. kategori». `enhet` avgjør formatet (timer to desimaler + «t», antall, kroner). */
export type KategoriSumRad = { kategori: "lonnsart" | "maskin" | "tillegg" | "utlegg"; navn: string; verdi: number; enhet: "timer" | "antall" | "kr" };

/** «Sum pr. kategori» som rader i fast rekkefølge: lønnsarter, maskiner, tillegg, utlegg. Skjerm, Excel og PDF. */
export function kategoriSumRader(ks: KategoriSum): KategoriSumRad[] {
  return [
    ...ks.lonnsarter.map((x): KategoriSumRad => ({ kategori: "lonnsart", navn: x.navn, verdi: x.timer, enhet: "timer" })),
    ...ks.maskiner.map((x): KategoriSumRad => ({ kategori: "maskin", navn: x.navn, verdi: x.timer, enhet: "timer" })),
    ...ks.tillegg.map((x): KategoriSumRad => ({ kategori: "tillegg", navn: x.navn, verdi: x.antall, enhet: "antall" })),
    ...(ks.utlegg !== null ? [{ kategori: "utlegg", navn: "", verdi: ks.utlegg, enhet: "kr" } as KategoriSumRad] : []),
  ];
}

/** Flytting i «Linjer»-hodet skriver malens kolonnevalg: kolonne-id-ene ER Detaljer-nøklene. */
export function linjerRekkefolgeTilValg(valgte: readonly TimerKolKey[], nyRekkefolge: readonly string[]): TimerKolKey[] {
  return posterRekkefolgeTilValg(valgte, nyRekkefolge, (id) =>
    (TIMER_KOL_KEYS as readonly string[]).includes(id) ? (id as TimerKolKey) : null,
  );
}

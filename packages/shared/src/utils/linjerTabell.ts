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
import { byggFakturaPoster, nyDagTid, statusRang, utvidDagTid, type DagTid, type FakturaGrunnlag } from "./fakturaPoster";
import { erArbeidstidReise } from "./arbeidstidReise";
import { posterRekkefolgeTilValg, type PosterCelle, type PosterKolonne, type PosterRad, type PosterTabell } from "./posterTabell";
import { TIMER_KOL_KEYS } from "./timerDetaljRader";
import { detaljCelleVerdi, type DetaljOversett } from "./detaljCelle";

/**
 * Kolonner «Linjer» ikke viser selv om de er valgt. Tom: C følger kolonnevalget og tar med reise-, mengde- og
 * statustekstkolonnene når de er valgt (Kenneth 2026-12-12: «ja, når valgt»; vedtak-timer-web.md § Fakturagrunnlag pkt 2).
 */
export const LINJER_UTEN_KOLONNE: readonly TimerKolKey[] = [];

/**
 * Reisegruppen i «Velg parameter». Er «Reise» (`reise`) ikke valgt, er reise slått av: hele gruppen faller
 * bort fra linjene, og reise under terskel slås sammen med arbeidstiden (runde 65, Kenneth 2026-12-13: «dersom
 * reisen er under terskel, bør reiseraden inngå i vanlig timelønn» · «2. ja, men da må reisetiden summeres
 * sammen med arbeidstid»). Bryteren er `reise` alene (`REISE_AV_BRYTER`).
 */
export const LINJER_REISE_GRUPPE: readonly TimerKolKey[] = ["reise", "retning", "fraSted", "tilSted", "avstandKm", "kjoretidMin", "reiseKilde"];
export const REISE_AV_BRYTER: TimerKolKey = "reise";
/**
 * Reise over terskel (`erReise`, egen lønnsart) når reise er slått av: «egenLinje» = står som vanlig linje uten
 * reisekolonner (orkestrators tolkning, Kenneth bekrefter); «skjul» = tas ut av linjene.
 */
export const REISE_OVER_TERSKEL_VED_REISE_AV: "egenLinje" | "skjul" = "egenLinje";

/** Er reise slått av? Bare når malen har et eksplisitt kolonnevalg uten «Reise»; tomt valg (standardsettet) er som i dag. */
export function reiseAvIValg(valgteKolonner?: readonly string[] | null): boolean {
  return !!valgteKolonner && valgteKolonner.length > 0 && !valgteKolonner.includes(REISE_AV_BRYTER);
}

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
  const reiseAv = reiseAvIValg(valgteKolonner);
  return losTimerKolonner(rader, mottaker, valgteKolonner).filter(
    (k) => !LINJER_UTEN_KOLONNE.includes(k) && !(reiseAv && LINJER_REISE_GRUPPE.includes(k)),
  );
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
    /**
     * Dagssum (Kenneth 2026-12-16): har en arbeider flere enn én linje samme dag, står en sumlinje rett under
     * dagens linjer med denne teksten i første kolonne («Sum 06.12: 7,49 t»). Utelatt = parameteren er av.
     * Dagen er linjene som står etter hverandre for samme arbeider og dato i gruppen; sorteringen gir pr.
     * prosjekt og dag, unntatt gruppering «Etter ansatt», der den går på tvers av prosjektene.
     */
    dagssumTekst?: (dato: string, timer: number) => string;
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
  // Reise slått av: reise under terskel legges i den tilstøtende arbeidslinjen i jobben — ut-reisen i den
  // første, returen i den siste (RETUR 2026-12-16; overtid regnes av arbeid + reise, § Overtid pkt 2). Timene
  // summeres, fra–til spenner over begge, laveste status. Uten arbeidslinje står reisen som vanlig timelinje.
  // `kilder` holder de opprinnelige radene, så summene (også «herav ikke attestert») regnes av dem.
  const kilder = new Map<DetaljRad, DetaljRad[]>();
  if (reiseAvIValg(opts.valgteKolonner)) {
    for (const j of jobber.values()) {
      const beholdt: Blokk[] = [];
      for (const b of j.blokker) {
        const r = b.rader[0]!;
        if (r.type === "timer" && r.erReise === true && REISE_OVER_TERSKEL_VED_REISE_AV === "skjul") continue;
        // En rad uten kortId er sin egen jobb, så den har ingen å slås sammen med.
        const arbeid =
          r.type === "timer" && erArbeidstidReise(r)
            ? j.blokker
                .filter((x) => {
                  const m = x.rader[0]!;
                  return x !== b && m.type === "timer" && m.erReise !== true && !erArbeidstidReise(m);
                })
                .sort((x, y) => (x.rader[0]!.fraTid ?? "99:99").localeCompare(y.rader[0]!.fraTid ?? "99:99") || x.i - y.i)
            : [];
        const maal = r.arbeidReiseRetning === "retur" ? arbeid[arbeid.length - 1] : arbeid[0];
        if (!maal) {
          beholdt.push(b);
          continue;
        }
        const m = maal.rader[0]!;
        const fra = [m.fraTid, r.fraTid].filter((x): x is string => !!x).sort();
        const til = [m.tilTid, r.tilTid].filter((x): x is string => !!x).sort();
        const slatt: DetaljRad = {
          ...m,
          // Avrundet bort flyttallsstøy (0,07 + 7,36 + 0,07 = 7.500000000000001).
          timer: Math.round(((m.timer ?? 0) + (r.timer ?? 0)) * 1e6) / 1e6,
          fraTid: fra[0] ?? null,
          tilTid: til[til.length - 1] ?? null,
          status: statusRang(r.status) < statusRang(m.status) ? r.status : m.status,
        };
        kilder.set(slatt, [...(kilder.get(m) ?? [m]), r]);
        kilder.delete(m);
        maal.rader[0] = slatt;
        // Maskiner nøstet under reisen følger timelinjen.
        maal.rader.push(...b.rader.slice(1));
      }
      j.blokker = beholdt;
    }
  }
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
  const leggTil = (s: Sum, linje: DetaljRad) => {
    for (const r of kilder.get(linje) ?? [linje]) leggTilEn(s, r);
  };
  const leggTilEn = (s: Sum, r: DetaljRad) => {
    for (const k of LINJER_SUM_KOLONNER) {
      const v = detaljCelleVerdi(r, k, opts.t, ekstern);
      if (typeof v === "number") s.tall.set(k, (s.tall.get(k) ?? 0) + v);
    }
    if (r.timer !== null && !erAttestertStatus(r.status)) s.ikkeAttestert += r.timer;
  };
  const rund = (n: number) => Math.round(n * 100) / 100;
  const sumCeller = (tekst: string, s: Sum, sumKoler: readonly TimerKolKey[] = LINJER_SUM_KOLONNER): PosterCelle[] => {
    const celler: PosterCelle[] = koler.map((k) => (sumKoler.includes(k) ? rund(s.tall.get(k) ?? 0) : null));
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
  // Dagssum: linjene til samme arbeider og dato som står etter hverandre.
  // Bare når dagen har minst to TIMELINJER (arbeidstid, reise, overtid); tillegg, maskin, vare og
  // utlegg teller ikke, og sumlinjen viser bare timer (Kenneth 2026-12-17: «dersom dette inneholder
  // antall eller m2/m3 så nei»). Kari 06.12 (Reisetid + Kost + Overtidsmat) får ingen sumlinje.
  // Fra/Til på sumlinjen (Kenneth 2026-12-16): første start og siste slutt for linjene som vises, reise med.
  let dag: { nokkel: string; dato: string; timelinjer: number; sum: Sum; tid: DagTid } | null = null;
  const fraKol = koler.indexOf("fraTid");
  const tilKol = koler.indexOf("tilTid");
  const lukkDag = () => {
    if (dag && dag.timelinjer >= 2 && opts.dagssumTekst) {
      const celler = sumCeller(opts.dagssumTekst(dag.dato, rund(dag.sum.tall.get("timer") ?? 0)), dag.sum, ["timer"]);
      if (fraKol > 0 && dag.tid.fra) celler[fraKol] = dag.tid.fra;
      if (tilKol > 0 && dag.tid.til) celler[tilKol] = dag.tid.til;
      rader.push({ art: "sum", navn: dag.dato, celler, ikkeAttestertTimer: 0, dag: true });
    }
    dag = null;
  };
  let nr = 0;
  for (const j of sortert) {
    const navn = gruppeNavn(j.forste);
    const dagNokkel = `${j.forste.ansattId ?? j.forste.ansatt}\u0000${j.forste.dato}`;
    if (!gruppe || gruppe.navn !== navn || !dag || dag.nokkel !== dagNokkel) lukkDag();
    if (!gruppe || gruppe.navn !== navn) {
      lukkGruppe();
      gruppe = { navn, sum: nySum() };
      if (navn) rader.push({ art: "gruppe", navn });
    }
    nr += 1;
    const linjer = j.blokker.flatMap((b) => b.rader);
    const forsteStatus = linjer[0]!.status;
    dag ??= { nokkel: dagNokkel, dato: j.forste.dato, timelinjer: 0, sum: nySum(), tid: nyDagTid() };
    linjer.forEach((r, i) => {
      utvidDagTid(dag!.tid, r.fraTid, r.tilTid);
      if (r.type === "timer") dag!.timelinjer += 1;
      leggTil(dag!.sum, r);
      leggTil(gruppe!.sum, r);
      leggTil(totalt, r);
      const celler = koler.map((k) => celle(r, k, i === 0));
      const sistIPost = i === linjer.length - 1;
      rader.push(
        i === 0
          ? { art: "post", nr, celler, status: r.status, statusFordeling: statusFordeling(kilder.get(r) ?? [r]), sistIPost }
          : { art: "under", nr, celler, status: r.status, egetMerke: r.status !== forsteStatus, sistIPost },
      );
    });
  }
  lukkDag();
  lukkGruppe();
  rader.push({ art: "total", celler: sumCeller(opts.sumTekst(null), totalt), ikkeAttestertTimer: rund(totalt.ikkeAttestert) });

  return { kolonner, rader, kategoriSum: g.detteFaktureres };
}

/** Timer pr. status (laveste først), for hover på en sammenslått linje. */
function statusFordeling(rader: DetaljRad[]): Array<{ status: string; timer: number }> {
  const m = new Map<string, number>();
  for (const r of rader) m.set(r.status, (m.get(r.status) ?? 0) + (r.timer ?? 0));
  return Array.from(m, ([status, timer]) => ({ status, timer })).sort((a, b) => statusRang(a.status) - statusRang(b.status));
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

/** Dato i dagssummen: «dd.mm» fra ISO (`2026-12-06` → `06.12`); annet står som det er. */
export function dagssumDato(dato: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dato);
  return m ? `${m[3]}.${m[2]}` : dato;
}

/** Dagssum som standard: på i «Linjer» når malen ikke har valgt (`dagssum` utelatt). */
export function dagssumPaa(dagssum: boolean | undefined | null): boolean {
  return dagssum !== false;
}


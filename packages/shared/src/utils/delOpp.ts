/**
 * «Del opp» — den felles regelen for server, web og telefon (Kenneth 2026-11-30: «Slik at vi bare
 * lager en versjon»; § 4.21 E). Ren regel, ingen database.
 *
 * `planleggJobbDeling` — hele jobben deles ved et klokkeslett (web-timeføring w5, bilde 8;
 * Kenneth 2026-11-17, B9/B10). `delJobb` skriver planen.
 *  - En timerrad som slutter senest ved klokkeslettet, blir på del A (jobben som var).
 *  - En timerrad som starter ved eller etter klokkeslettet, går til del B (eget kort).
 *  - En timerrad som krysser klokkeslettet, deles i to: første del beholder radens id, andre del
 *    opprettes på del B. Lønnsarten følger raden, så overtid som alt er egen rad, havner der den
 *    hører hjemme i tid (bilde 8: «3,5 t Timelønn + 0,5 t Overtid 50 %»).
 *  - Pausen følger den delen som krysser pausevinduet (`fordelPauseVedSplitt`). Del A sine timer
 *    regnes av klokkeslettene minus pausen. Følger raden tidene, regnes del B likt (summen kan gå
 *    ±0,01 t på avrundingen, Kenneth 2026-12-08 «Ikke lagret» på Kort B); ellers får B resten, så
 *    summen av timene er uendret.
 *  - Maskin, vare, tillegg, utlegg og reise plasseres av `delJobb` etter tiden de hører til
 *    (`beregnDelOppFordeling`, Kenneth 2026-11-30 «kortene A/B er malen», punkt 2).
 *
 * `delMengde` — «flytt y enh → Kort B» (Kenneth 2026-11-30: «jeg ønsker å kunne flytte y "enh"->kort
 * B»): en linje med antall eller mengde (vare, tillegg, maskintimer) flyttes helt eller delvis.
 */
export { fordelPauseVedSplitt, timerForSplittDeler } from "./splittPause";
export { beregnDelOppFordeling, foreslaDelOppFordeling } from "./delOppTimerad";
import { foreslaDelOppFordeling, type DelOppDel } from "./delOppTimerad";

export type JobbTimerRad = {
  id: string;
  fraTid: string | null;
  tilTid: string | null;
  timer: number;
  pauseMin: number;
};

export type JobbDeltRad = {
  id: string;
  /** Del A: fraTid–kl. */
  timerA: number;
  pauseA: number;
  /** Del B: kl–tilTid. */
  timerB: number;
  pauseB: number;
};

export type JobbDelingPlan = {
  /** Rader som blir uendret på del A. */
  paaA: string[];
  /** Rader som flyttes i sin helhet til del B. */
  tilB: string[];
  /** Rader som krysser klokkeslettet og deles. */
  delt: JobbDeltRad[];
};

export type JobbDelingFeil = "manglerKlokkeslett" | "klUtenforJobben" | "tomDel";

const tilMin = (hhmm: string): number => {
  const [t, m] = hhmm.split(":").map(Number);
  return (t ?? 0) * 60 + (m ?? 0);
};

const rund2 = (n: number): number => Math.round(n * 100) / 100;
/** Største avvik (timer) mellom lagret timer og tidene som bare er avrunding pr. rad (0,005 + margin). */
const AVRUNDING = 0.006;

export function planleggJobbDeling(
  rader: readonly JobbTimerRad[],
  kl: string,
  fordelPause: (deler: { fraTid: string; tilTid: string }[], pauseMin: number) => number[],
): JobbDelingPlan | { feil: JobbDelingFeil } {
  if (rader.length === 0) return { feil: "tomDel" };
  if (rader.some((r) => !r.fraTid || !r.tilTid || tilMin(r.tilTid) <= tilMin(r.fraTid))) {
    return { feil: "manglerKlokkeslett" };
  }
  const k = tilMin(kl);
  const plan: JobbDelingPlan = { paaA: [], tilB: [], delt: [] };
  for (const r of rader) {
    const fra = tilMin(r.fraTid!);
    const til = tilMin(r.tilTid!);
    if (til <= k) plan.paaA.push(r.id);
    else if (fra >= k) plan.tilB.push(r.id);
    else {
      const [pauseA = 0, pauseB = 0] = fordelPause(
        [
          { fraTid: r.fraTid!, tilTid: kl },
          { fraTid: kl, tilTid: r.tilTid! },
        ],
        r.pauseMin,
      );
      const timerA = rund2((k - fra - pauseA) / 60);
      // ORDRE 2026-12-08 (Kenneth, runde 46, «Ikke lagret» på Kort B): følger raden tidene
      // (avvik ≤ avrundingen), regnes B av egne tider − pause, som skjemaet (`regnJobbTid`) gjør —
      // 7,33 − 2,92 = 4,41 mot 10:00–14:55 − 30 = 4,42 merket kortet ulagret. Avviker lagret timer
      // fra tidene, får B resten, så det som betales står.
      const folgerTidene = Math.abs(r.timer - (til - fra - r.pauseMin) / 60) <= AVRUNDING;
      const timerB = folgerTidene ? rund2((til - k - pauseB) / 60) : rund2(r.timer - timerA);
      if (timerA <= 0 || timerB <= 0) return { feil: "tomDel" };
      plan.delt.push({ id: r.id, timerA, pauseA, timerB, pauseB });
    }
  }
  const harA = plan.paaA.length > 0 || plan.delt.length > 0;
  const harB = plan.tilB.length > 0 || plan.delt.length > 0;
  if (!harA || !harB) return { feil: "klUtenforJobben" };
  return plan;
}

/** Feilteksten serveren sender (nb) og nøkkelen klienten oversetter. */
export const JOBB_DELING_FEILTEKST: Record<JobbDelingFeil, string> = {
  manglerKlokkeslett: "Jobben kan bare deles ved et klokkeslett når alle timeradene har fra og til",
  klUtenforJobben: "Klokkeslettet må ligge mellom jobbens start og slutt",
  tomDel: "Klokkeslettet gir en del uten timer",
};
export const JOBB_DELING_FEILNOKKEL: Record<JobbDelingFeil, string> = {
  manglerKlokkeslett: "timer.delOpp.feil.manglerKlokkeslett",
  klUtenforJobben: "timer.delOpp.feil.klUtenforJobben",
  tomDel: "timer.delOpp.feil.tomDel",
};

/**
 * Hvor mye som flyttes, og hva som blir igjen. Uten `mengde` flyttes hele linja. Avrundet til
 * hundredeler; mengden må være over 0 og høyst linjas antall. `tilB + blirIgjen === antall`.
 */
export function delMengde(antall: number, mengde?: number): { tilB: number; blirIgjen: number; hel: boolean } | { feil: "utenfor"; maks: number } {
  const total = rund2(antall);
  const flytt = mengde === undefined ? total : rund2(mengde);
  if (!(flytt > 0) || flytt > total) return { feil: "utenfor", maks: total };
  const blirIgjen = rund2(total - flytt);
  return { tilB: flytt, blirIgjen, hel: blirIgjen <= 0 };
}

/** Timene en timerad har i A og B etter delingen. Raden finnes ikke i jobben → `null`. */
export type DelJobbRadDel = { timerA: number; timerB: number };

export type DelJobbFolgerInput = {
  projectId: string;
  /** Jobbens to deler (timer, fra–til) — for linjer uten kobling og for reisene. */
  delA: DelOppDel;
  delB: DelOppDel;
  /** Delene til timeraden en linje er koblet til. */
  radDel: (sheetTimerId: string) => DelJobbRadDel | null;
  tillegg: readonly { id: string; sheetTimerId: string | null }[];
  utlegg: readonly { id: string; sheetTimerId: string | null }[];
  varer: readonly { id: string; sheetTimerId: string | null; antall: number }[];
  reiser: readonly { id: string; retning: string | null; fraTid: string | null }[];
};

/** Linjene som går til B. `mengde` er satt når bare en del av varen går (resten blir i A). */
export type DelJobbFolger = {
  tillegg: string[];
  utlegg: string[];
  varer: { id: string; mengde?: number }[];
  reiser: string[];
};

/**
 * Punkt 2 (Kenneth 2026-11-30 «1 ja»): «Del opp» plasserer linjene etter tiden de hører til, med
 * samme regel som «Del opp» av en timerad (`foreslaDelOppFordeling`). En koblet linje følger
 * timeradens deler (rad helt i A → A, helt i B → B, krysset → timene i hver del); en linje uten
 * kobling følger jobbens deler. Vare deles forholdsmessig; tillegg og utlegg går hele til delen
 * med flest timer (A ved likhet); reise ut → første del, hjem → siste del. Maskin følger vinduet.
 */
export function fordelVedDelJobb(input: DelJobbFolgerInput): DelJobbFolger {
  const deler = (sheetTimerId: string | null): DelOppDel[] => {
    const r = sheetTimerId ? input.radDel(sheetTimerId) : null;
    if (!r) return [input.delA, input.delB];
    return [
      { projectId: input.projectId, timer: r.timerA },
      { projectId: input.projectId, timer: r.timerB },
    ];
  };
  const tom = { maskiner: [], varer: [], tillegg: [], utlegg: [], reiser: [] };
  const helTilB = (l: { id: string; sheetTimerId: string | null }, type: "tillegg" | "utlegg") =>
    foreslaDelOppFordeling(deler(l.sheetTimerId), { ...tom, [type]: [{ id: l.id }] }, input.projectId)[type][0]!.del === 1;
  const varer = input.varer.flatMap((v) => {
    const [a, b] = foreslaDelOppFordeling(deler(v.sheetTimerId), { ...tom, varer: [{ id: v.id, antall: v.antall }] }, input.projectId)
      .varer[0]!.antall;
    if (!(b! > 0)) return [];
    return a! > 0 ? [{ id: v.id, mengde: b! }] : [{ id: v.id }];
  });
  const reiser = foreslaDelOppFordeling([input.delA, input.delB], { ...tom, reiser: input.reiser }, input.projectId).reiser;
  return {
    tillegg: input.tillegg.filter((t) => helTilB(t, "tillegg")).map((t) => t.id),
    utlegg: input.utlegg.filter((u) => helTilB(u, "utlegg")).map((u) => u.id),
    varer,
    reiser: reiser.filter((r) => r.del === 1).map((r) => r.id),
  };
}

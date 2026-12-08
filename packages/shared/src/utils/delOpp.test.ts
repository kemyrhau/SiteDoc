import { describe, it, expect } from "vitest";
import { delMengde, fordelVedDelJobb, planleggJobbDeling, type JobbTimerRad } from "./delOpp";

/**
 * w5 «Del opp» (bilde 8): planleggeren alene. Pausefordelingen er `fordelPauseVedSplitt` i
 * ruteren; her en enkel stand-in som gir hele pausen til delen som inneholder kl. 11:00.
 */
const tilMin = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
const pauseKl11 = (deler: { fraTid: string; tilTid: string }[], pauseMin: number) =>
  deler.map((d) => (tilMin(d.fraTid) <= 660 && 660 < tilMin(d.tilTid) ? pauseMin : 0));

const rad = (id: string, fraTid: string, tilTid: string, timer: number, pauseMin = 0): JobbTimerRad => ({
  id, fraTid, tilTid, timer, pauseMin,
});

describe("planleggJobbDeling", () => {
  it("rader før blir på A, rader etter går til B, raden som krysser deles", () => {
    const plan = planleggJobbDeling(
      [rad("a", "07:00", "09:00", 2), rad("x", "09:00", "13:00", 3.5, 30), rad("b", "13:00", "15:00", 2)],
      "12:00",
      pauseKl11,
    );
    expect(plan).toEqual({
      paaA: ["a"],
      tilB: ["b"],
      delt: [{ id: "x", timerA: 2.5, pauseA: 30, timerB: 1, pauseB: 0 }],
    });
  });

  it("summen av timene er uendret", () => {
    const plan = planleggJobbDeling([rad("x", "07:00", "15:00", 7.5, 30)], "10:15", pauseKl11);
    if ("feil" in plan) throw new Error(plan.feil);
    const d = plan.delt[0]!;
    expect(d.timerA + d.timerB).toBe(7.5);
    expect(d.timerA).toBe(3.25);
  });

  // ORDRE 2026-12-08 (Kenneth, runde 46): «Ikke lagret — prøv igjen» på Kort B etter «Del opp» når
  // raden er lagret = avvik. Jobb 07:05–14:55 − 30 min = 440 min, lagret 7,33. Delt kl. 10:00 ga
  // B = 7,33 − 2,92 = 4,41, mens skjemaet (`regnJobbTid`) regner 10:00–14:55 − 30 = 265 min = 4,42.
  it("🔴 del B regnes av egne tider når raden følger tidene (7,33 delt kl. 10:00 → 2,92 + 4,42)", () => {
    const pauseTilB = (deler: { fraTid: string; tilTid: string }[], pauseMin: number) => deler.map((_d, i) => (i === 1 ? pauseMin : 0));
    const plan = planleggJobbDeling([rad("x", "07:05", "14:55", 7.33, 30)], "10:00", pauseTilB);
    if ("feil" in plan) throw new Error(plan.feil);
    expect(plan.delt[0]).toEqual({ id: "x", timerA: 2.92, pauseA: 0, timerB: 4.42, pauseB: 30 });
  });

  // V1 (Kontrollør 2026-12-08): grensen mellom «avrunding» og «lagret timer avviker». Tidene gir
  // 445 − 30 = 415 min = 7,333 t; lagret 7,35 avviker 0,0167 > 0,006 → B er rest, ikke av tidene.
  it("🔴 grensen: avvik 0,0167 over avrundingen → B = rest (7,35 − 2,92 = 4,43), ikke av tidene (4,42)", () => {
    const pauseTilB = (deler: { fraTid: string; tilTid: string }[], pauseMin: number) => deler.map((_d, i) => (i === 1 ? pauseMin : 0));
    const plan = planleggJobbDeling([rad("x", "07:05", "14:55", 7.35, 30)], "10:00", pauseTilB);
    if ("feil" in plan) throw new Error(plan.feil);
    expect(plan.delt[0]).toEqual({ id: "x", timerA: 2.92, pauseA: 0, timerB: 4.43, pauseB: 30 });
  });

  it("negativkontroll: lagret timer som avviker fra tidene — del B får resten (det som betales står)", () => {
    const plan = planleggJobbDeling([rad("x", "07:00", "15:00", 7, 30)], "10:15", pauseKl11);
    if ("feil" in plan) throw new Error(plan.feil);
    expect([plan.delt[0]!.timerA, plan.delt[0]!.timerB]).toEqual([3.25, 3.75]);
  });

  it("klokkeslett på en radgrense deler uten å splitte en rad", () => {
    const plan = planleggJobbDeling([rad("a", "07:00", "11:00", 4), rad("b", "11:00", "15:00", 4)], "11:00", pauseKl11);
    expect(plan).toEqual({ paaA: ["a"], tilB: ["b"], delt: [] });
  });

  it("klokkeslett utenfor jobben avvises", () => {
    expect(planleggJobbDeling([rad("a", "07:00", "11:00", 4)], "06:00", pauseKl11)).toEqual({ feil: "klUtenforJobben" });
    expect(planleggJobbDeling([rad("a", "07:00", "11:00", 4)], "11:00", pauseKl11)).toEqual({ feil: "klUtenforJobben" });
  });

  it("rad uten fra/til avvises", () => {
    expect(planleggJobbDeling([{ id: "a", fraTid: null, tilTid: null, timer: 4, pauseMin: 0 }], "09:00", pauseKl11)).toEqual({
      feil: "manglerKlokkeslett",
    });
  });

  it("en del uten timer avvises (pausen spiser del A)", () => {
    expect(planleggJobbDeling([rad("x", "11:00", "15:00", 3.5, 30)], "11:30", pauseKl11)).toEqual({ feil: "tomDel" });
  });

  it("tom jobb avvises", () => {
    expect(planleggJobbDeling([], "09:00", pauseKl11)).toEqual({ feil: "tomDel" });
  });
});

describe("delMengde — «flytt y enh → Kort B»", () => {
  it("uten mengde flyttes hele linja", () => {
    expect(delMengde(3)).toEqual({ tilB: 3, blirIgjen: 0, hel: true });
  });
  it("delvis: A + B = original, avrundet til hundredeler", () => {
    expect(delMengde(4, 2)).toEqual({ tilB: 2, blirIgjen: 2, hel: false });
    const d = delMengde(3.33, 1.111);
    expect(d).toEqual({ tilB: 1.11, blirIgjen: 2.22, hel: false });
    if (!("feil" in d)) expect(d.tilB + d.blirIgjen).toBeCloseTo(3.33, 5);
  });
  it("0, negativ og mer enn linja avvises", () => {
    expect(delMengde(2, 0)).toEqual({ feil: "utenfor", maks: 2 });
    expect(delMengde(2, -1)).toEqual({ feil: "utenfor", maks: 2 });
    expect(delMengde(2, 2.01)).toEqual({ feil: "utenfor", maks: 2 });
  });
});

describe("fordelVedDelJobb — punkt 2: linjene følger tiden", () => {
  const P = "p1";
  const delA = { projectId: P, fraTid: "07:00", tilTid: "11:00", timer: 4 };
  const delB = { projectId: P, fraTid: "11:00", tilTid: "15:00", timer: 3.5 };
  const rader: Record<string, { timerA: number; timerB: number }> = {
    rA: { timerA: 3, timerB: 0 },
    rB: { timerA: 0, timerB: 2 },
    rX: { timerA: 1, timerB: 3 },
  };
  const f = (over: Partial<Parameters<typeof fordelVedDelJobb>[0]>) =>
    fordelVedDelJobb({ projectId: P, delA, delB, radDel: (id) => rader[id] ?? null, tillegg: [], utlegg: [], varer: [], reiser: [], ...over });

  it("tillegg og utlegg: koblet følger raden, ukoblet jobben (flest timer, A ved likhet)", () => {
    const ut = f({
      tillegg: [{ id: "tA", sheetTimerId: "rA" }, { id: "tB", sheetTimerId: "rB" }, { id: "tX", sheetTimerId: "rX" }, { id: "tU", sheetTimerId: null }],
      utlegg: [{ id: "uB", sheetTimerId: "rB" }, { id: "uU", sheetTimerId: null }],
    });
    expect(ut.tillegg).toEqual(["tB", "tX"]);
    expect(ut.utlegg).toEqual(["uB"]);
    expect(f({ tillegg: [{ id: "lik", sheetTimerId: null }], delB: { ...delB, timer: 4 } }).tillegg).toEqual([]);
  });

  it("vare: forholdsmessig — A + B = original; helt i B flyttes hele, helt i A står", () => {
    const ut = f({
      varer: [
        { id: "vX", sheetTimerId: "rX", antall: 10 },
        { id: "vB", sheetTimerId: "rB", antall: 5 },
        { id: "vA", sheetTimerId: "rA", antall: 5 },
        { id: "vU", sheetTimerId: null, antall: 3 },
      ],
    });
    expect(ut.varer).toEqual([{ id: "vX", mengde: 7.5 }, { id: "vB" }, { id: "vU", mengde: 1.4 }]);
    const a = delMengde(10, 7.5);
    expect("feil" in a ? NaN : a.tilB + a.blirIgjen).toBe(10);
  });

  it("reise: ut i A, hjem i B", () => {
    const ut = f({ reiser: [{ id: "ut", retning: "ut", fraTid: "06:00" }, { id: "hjem", retning: "retur", fraTid: "15:00" }] });
    expect(ut.reiser).toEqual(["hjem"]);
  });
});

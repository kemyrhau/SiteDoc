import { describe, expect, it } from "vitest";
import { fordelPauseVedSplitt, timerForSplittDeler } from "./splittPause";

/**
 * Funn 6 (Kenneth 2026-11-30, runde 20; orkestrator: «rettes for alle tre bruksstedene»):
 * delenes timer fra klokka, pausen på delen serverens regel gir den.
 */
describe("timerForSplittDeler", () => {
  const deler = [
    { fraTid: "07:00", tilTid: "11:00" },
    { fraTid: "11:00", tilTid: "15:30" },
  ];

  it("pausen trekkes fra på delen som krysser vinduet", () => {
    expect(timerForSplittDeler(deler, 30, "11:00")).toEqual([4, 4]);
    expect(timerForSplittDeler(deler, 30, "09:00")).toEqual([3.5, 4.5]);
  });

  it("uten vindu bærer første del med klokke pausen", () => {
    expect(timerForSplittDeler(deler, 30, null)).toEqual([3.5, 4.5]);
  });

  it("del uten klokke (eller Til før Fra) gir null og bærer ikke pausen", () => {
    expect(timerForSplittDeler([{ fraTid: "07:00", tilTid: null }, deler[1]!], 30, null)).toEqual([null, 4]);
    expect(timerForSplittDeler([{ fraTid: "11:00", tilTid: "07:00" }], 30, null)).toEqual([null]);
  });

  it("uten pause: rent spenn", () => {
    expect(timerForSplittDeler(deler, 0, "11:00")).toEqual([4, 4.5]);
  });

  it("samme regel som serveren: delen med regnet timer er bæreren i fordelPauseVedSplitt", () => {
    const timer = timerForSplittDeler(deler, 30, "11:00");
    const medTimer = deler.map((d, i) => ({ ...d, timer: timer[i]! }));
    expect(fordelPauseVedSplitt(medTimer, 30, "11:00")).toEqual([0, 30]);
    expect(medTimer.reduce((s, d) => s + d.timer, 0)).toBe(8);
  });
});

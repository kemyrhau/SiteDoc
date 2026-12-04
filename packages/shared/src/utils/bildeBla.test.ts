import { describe, it, expect } from "vitest";
import { blaIndeks, indeksEtterSletting, kanBla, klemIndeks } from "./bildeBla";

describe("bildeBla", () => {
  it("rundt: siste → første og første → siste", () => {
    expect(blaIndeks(2, 3, 1, true)).toBe(0);
    expect(blaIndeks(0, 3, -1, true)).toBe(2);
    expect(blaIndeks(1, 3, 1, true)).toBe(2);
    expect(blaIndeks(1, 3, -1, true)).toBe(0);
  });

  it("uten rundt: stopper i endene", () => {
    expect(blaIndeks(2, 3, 1, false)).toBe(2);
    expect(blaIndeks(0, 3, -1, false)).toBe(0);
    expect(kanBla(0, 3, -1, false)).toBe(false);
    expect(kanBla(2, 3, 1, false)).toBe(false);
    expect(kanBla(1, 3, 1, false)).toBe(true);
    expect(blaIndeks(0, 3, 1, false)).toBe(1);
  });

  it("fram og tilbake igjen gir samme bilde (begge moduser)", () => {
    for (const rundt of [true, false]) {
      for (let i = 0; i < 3; i++) {
        const fram = blaIndeks(i, 3, 1, rundt);
        if (fram !== i) expect(blaIndeks(fram, 3, -1, rundt)).toBe(i);
      }
    }
  });

  it("ett bilde eller tom liste: ingen bla", () => {
    expect(kanBla(0, 1, 1, true)).toBe(false);
    expect(kanBla(0, 0, -1, true)).toBe(false);
    expect(blaIndeks(0, 1, 1, true)).toBe(0);
  });

  it("klemIndeks etter sletting", () => {
    expect(klemIndeks(2, 2)).toBe(1);
    expect(klemIndeks(0, 0)).toBeNull();
    expect(klemIndeks(-1, 3)).toBe(0);
    expect(klemIndeks(1, 3)).toBe(1);
  });

  it("indeksEtterSletting: samme plass, siste når siste slettes, null når tom", () => {
    expect(indeksEtterSletting(0, 3)).toBe(0);
    expect(indeksEtterSletting(1, 3)).toBe(1);
    expect(indeksEtterSletting(2, 3)).toBe(1);
    expect(indeksEtterSletting(0, 1)).toBeNull();
  });
});

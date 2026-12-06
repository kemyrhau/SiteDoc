import { describe, it, expect } from "vitest";
import { dagensTimer, dagtypeMerkeNokkel, normForMerke } from "../attestering-tabell";

// H1a (B79/B86): normmerket måles mot dagens norm, og dagen får «Helg»/«Helligdag».
const ordinaer = () => ({ type: "ordinaer", overtidsnivaa: null });

describe("normForMerke", () => {
  it("🔴 dagens norm 0 (lørdag uten firmaets norm) brukes, ikke dagsnormen 7,5", () => {
    const norm = normForMerke({ dagsnorm: 7.5, dagensNorm: 0 });
    expect(norm).toBe(0);
    const d = dagensTimer([{ timer: 7.5, erReise: false, lonnsartId: "a" }], norm, ordinaer);
    expect(d.avvik).toBe(7.5);
  });
  it("uten dagensNorm (eldre svar) → dagsnormen som før", () => {
    expect(normForMerke({ dagsnorm: 7.5 })).toBe(7.5);
    expect(normForMerke({ dagsnorm: null, dagensNorm: null })).toBeNull();
  });
});

describe("dagtypeMerkeNokkel", () => {
  it("lørdag/søndag → helg, helligdag → helligdag, hverdag → null", () => {
    expect(dagtypeMerkeNokkel("lordag")).toBe("helg");
    expect(dagtypeMerkeNokkel("sondag")).toBe("helg");
    expect(dagtypeMerkeNokkel("helligdag")).toBe("helligdag");
    expect(dagtypeMerkeNokkel("hverdag")).toBeNull();
    expect(dagtypeMerkeNokkel(undefined)).toBeNull();
  });
});

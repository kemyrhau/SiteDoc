import { describe, expect, it } from "vitest";
import { hverdag } from "./hverdag";

/** Ordre 2026-12-11: testdatoene skal være hverdager uansett hvilken dag testene kjøres. */
const ukedag = (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay();
const kl = (d: string) => Date.parse(`${d}T10:00:00Z`);

describe("hverdag — testdatoer uten helg", () => {
  // 2026-12-07 er mandag … 2026-12-13 søndag: kjør «i dag» på hver ukedag.
  const uka = ["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"];

  it.each(uka)("i dag %s: 20 datoer bakover er hverdager, unike og synkende", (idag) => {
    const datoer = Array.from({ length: 20 }, (_, n) => hverdag(-2, n, -1, kl(idag)));
    for (const d of datoer) expect([0, 6]).not.toContain(ukedag(d));
    expect(new Set(datoer).size).toBe(20);
    expect([...datoer].sort().reverse()).toEqual(datoer);
    // Første dato er minst to dager tilbake.
    expect(Date.parse(datoer[0]!) <= Date.parse(idag) - 2 * 86_400_000).toBe(true);
  });

  it.each(uka)("i dag %s: datoer framover er hverdager og unike", (idag) => {
    const datoer = Array.from({ length: 10 }, (_, n) => hverdag(40, n, 1, kl(idag)));
    for (const d of datoer) expect([0, 6]).not.toContain(ukedag(d));
    expect(new Set(datoer).size).toBe(10);
  });

  it("lørdag 2026-12-12 minus 2 dager er torsdag 2026-12-10; mandag minus 2 er fredag før", () => {
    expect(hverdag(-2, 0, -1, kl("2026-12-12"))).toBe("2026-12-10");
    expect(hverdag(-2, 0, -1, kl("2026-12-14"))).toBe("2026-12-11");
    expect(hverdag(-2, 0, -1, kl("2026-12-15"))).toBe("2026-12-11");
  });
});

/**
 * Rapportsidens hurtigvalg (Kenneth 2026-12-13: «denne måneden 01.12 - dd.mm»). Datoene i lokal tid.
 */
import { describe, it, expect, vi } from "vitest";
import { hurtigPeriode, lokalIsoDato } from "@/lib/rapport-periode";

const naa = new Date(2026, 11, 13, 0, 30); // søndag 13.12.2026 kl. 00:30 lokal tid

describe("hurtigPeriode", () => {
  it("🔴 «Denne måneden» = 01. til og med i dag", () => {
    expect(hurtigPeriode("denne-maaneden", naa)).toEqual({ fra: "2026-12-01", til: "2026-12-13" });
    expect(hurtigPeriode("denne-maaneden", new Date(2026, 0, 1, 9))).toEqual({ fra: "2026-01-01", til: "2026-01-01" });
  });

  it("de andre valgene er uendret: uke man–søn, forrige uke, hele forrige måned", () => {
    expect(hurtigPeriode("denne-uken", naa)).toEqual({ fra: "2026-12-07", til: "2026-12-13" });
    expect(hurtigPeriode("forrige-uken", naa)).toEqual({ fra: "2026-11-30", til: "2026-12-06" });
    expect(hurtigPeriode("forrige-maaneden", naa)).toEqual({ fra: "2026-11-01", til: "2026-11-30" });
    expect(hurtigPeriode("forrige-maaneden", new Date(2026, 0, 15))).toEqual({ fra: "2025-12-01", til: "2025-12-31" });
    expect(hurtigPeriode("denne-uken", new Date(2026, 11, 31))).toEqual({ fra: "2026-12-28", til: "2027-01-03" });
  });

  it("lokalIsoDato bruker lokal kalenderdag", () => {
    expect(lokalIsoDato(new Date(2026, 1, 3, 23, 59))).toBe("2026-02-03");
  });

  it("🔴 regnes i lokal tid: toISOString brukes ikke (ga dagen før øst for UTC, målt Oslo 30.11–30.12)", () => {
    const spion = vi.spyOn(Date.prototype, "toISOString");
    for (const t of ["denne-maaneden", "denne-uken", "forrige-uken", "forrige-maaneden"] as const) hurtigPeriode(t, naa);
    expect(spion).not.toHaveBeenCalled();
    spion.mockRestore();
  });
});

/** POST 2026-12-17 (5) del B: bredderegelen for Firma → Timer (ui-standarder.md § Sidebredde). */
import { describe, expect, it } from "vitest";
import { BRED_SIDE, SMAL_SIDE, firmaTimerSidebredde } from "../sidebredde";

describe("firmaTimerSidebredde", () => {
  it("tabellsidene (rapport, lister) får full bredde", () => {
    for (const s of ["rapport", "lonnsarter", "aktiviteter", "tillegg"]) {
      expect(firmaTimerSidebredde(`/dashbord/firma/timer/${s}`)).toBe(BRED_SIDE);
    }
  });
  it("skjema- og innstillingssidene beholder dagens bredde", () => {
    for (const s of ["", "/oppsett", "/utleggskategorier", "/onboarding", "/rapportx"]) {
      expect(firmaTimerSidebredde(`/dashbord/firma/timer${s}`)).toBe(SMAL_SIDE);
    }
    expect(SMAL_SIDE).toBe("mx-auto max-w-7xl");
  });
});

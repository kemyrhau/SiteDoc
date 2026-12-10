import { describe, it, expect } from "vitest";
import { visProsjektnummer } from "./prosjektnummer";

// T63 (kort-id-spec § 12.7, E4). Kenneth 2026-12-10: «ja, fjern SD-nummeret».
describe("visProsjektnummer", () => {
  it("internnummeret vises, uansett SD-visning", () => {
    for (const visSiteDocNummer of [true, false, null, undefined]) {
      expect(visProsjektnummer({ internalProjectNumber: "2611", projectNumber: "SD-20260101-0001", visSiteDocNummer })).toBe(
        "2611",
      );
    }
  });
  it("internnummeret trimmes", () => {
    expect(visProsjektnummer({ internalProjectNumber: " 2611 ", projectNumber: "SD-20260101-0001" })).toBe("2611");
  });
  it("🔴 uten internnummer er feltet tomt, uansett SD-visning (FEILER hvis SD-nummeret er reserve)", () => {
    for (const visSiteDocNummer of [true, false, null, undefined]) {
      expect(visProsjektnummer({ internalProjectNumber: null, projectNumber: "SD-20260101-0001", visSiteDocNummer })).toBe("");
      expect(visProsjektnummer({ internalProjectNumber: "  ", projectNumber: "SD-20260101-0001", visSiteDocNummer })).toBe("");
    }
  });
  it("uten prosjekt er feltet tomt", () => {
    expect(visProsjektnummer(null)).toBe("");
    expect(visProsjektnummer(undefined)).toBe("");
  });
});

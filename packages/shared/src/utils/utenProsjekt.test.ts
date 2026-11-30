import { describe, it, expect } from "vitest";
import { utenProsjektArt, validerUtenProsjekt } from "./utenProsjekt";

// TF2/TF3 (ren del): regelen alle skriveveier deler.
describe("validerUtenProsjekt", () => {
  it("fravær-art uten prosjekt med flagg → ok", () => {
    expect(validerUtenProsjekt({ utenProsjekt: true, projectId: null }, "fravaer")).toEqual({ ok: true });
  });
  it("flagg med ordinær art → utenProsjektKreverFravaer", () => {
    expect(validerUtenProsjekt({ utenProsjekt: true }, "ordinaer")).toEqual({
      ok: false,
      grunn: "utenProsjektKreverFravaer",
    });
  });
  it("flagg med ukjent art → utenProsjektKreverFravaer", () => {
    expect(validerUtenProsjekt({ utenProsjekt: true }, null)).toEqual({
      ok: false,
      grunn: "utenProsjektKreverFravaer",
    });
  });
  it.each([
    { projectId: "p" },
    { byggeplassId: "b" },
    { externalCostObjectId: "e" },
    { vehicleId: "v" },
  ])("flagg med knytning %o → utenProsjektMedKnytning", (knytning) => {
    expect(validerUtenProsjekt({ utenProsjekt: true, ...knytning }, "fravaer")).toEqual({
      ok: false,
      grunn: "utenProsjektMedKnytning",
    });
  });
  it("TF3: uten flagg og uten prosjekt → manglerProsjekt, også for fravær-art", () => {
    expect(validerUtenProsjekt({ projectId: null }, "fravaer")).toEqual({
      ok: false,
      grunn: "manglerProsjekt",
    });
    expect(validerUtenProsjekt({}, "ordinaer")).toEqual({ ok: false, grunn: "manglerProsjekt" });
  });
  it("uten flagg med prosjekt → ok (dagens vei, FM3 fravær med prosjekt står)", () => {
    expect(validerUtenProsjekt({ projectId: "p" }, "fravaer")).toEqual({ ok: true });
    expect(validerUtenProsjekt({ projectId: "p", utenProsjekt: false }, "ordinaer")).toEqual({ ok: true });
  });
});

// vedtak-timer-web.md § Dagskort-modus punkt 4. Kenneth 2026-11-28: «nei, reise kan starte dersom man skal på
// kurs eller møte. Da er ikke prosjekt opprettet.» Erstatter «flagg + erReise → utenProsjektMedKnytning».
describe("Dagskort-modus punkt 4 — reise uten prosjekt", () => {
  it("Kenneth 2026-11-28 «reise kan starte dersom man skal på kurs eller møte»: flagg + erReise → ok, uten krav til fravær-art", () => {
    expect(validerUtenProsjekt({ utenProsjekt: true, erReise: true, projectId: null }, "ordinaer")).toEqual({ ok: true });
    expect(validerUtenProsjekt({ utenProsjekt: true, erReise: true }, null)).toEqual({ ok: true });
  });
  it.each([
    { projectId: "p" },
    { byggeplassId: "b" },
    { externalCostObjectId: "e" },
    { vehicleId: "v" },
  ])("reise uten prosjekt med knytning %o → utenProsjektMedKnytning", (knytning) => {
    expect(validerUtenProsjekt({ utenProsjekt: true, erReise: true, ...knytning }, "ordinaer")).toEqual({
      ok: false,
      grunn: "utenProsjektMedKnytning",
    });
  });
  it("negativkontroll: reise uten flagg og uten prosjekt → manglerProsjekt (flagget kreves)", () => {
    expect(validerUtenProsjekt({ erReise: true, projectId: null }, "ordinaer")).toEqual({ ok: false, grunn: "manglerProsjekt" });
  });
  it("utenProsjektArt: reise, fravær eller prosjektrad", () => {
    expect(utenProsjektArt({ utenProsjekt: true, erReise: true, projectId: null })).toBe("reise");
    expect(utenProsjektArt({ utenProsjekt: true, erReise: false, projectId: null })).toBe("fravaer");
    expect(utenProsjektArt({ projectId: null })).toBe("fravaer");
    expect(utenProsjektArt({ projectId: "p", erReise: true })).toBeNull();
    expect(utenProsjektArt({ utenProsjekt: false, projectId: "p" })).toBeNull();
  });
});

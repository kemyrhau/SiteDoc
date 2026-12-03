import { describe, it, expect } from "vitest";
import { normaliserKortIder, type LokalKortRad } from "./kortIdNormalisering";

/**
 * R33-T A (Kenneth 2026-12-03, «ført i kortet = står i kortet»): reise ført i et kort
 * beholder kortets id når et arbeidskort på sedelen med samme prosjekt har den (K1/K2).
 * Ellers NULL som før (§ 2.2), og serverens regel avgjør.
 */
const sedel = { userId: "u1", dato: "2026-12-29", projectId: "p1", byggeplass: { id: "b1", projectId: "p1" } };
const rad = (id: string, over: Partial<LokalKortRad> = {}): LokalKortRad => ({
  id,
  type: "timer",
  kortId: null,
  projectId: "p1",
  byggeplassId: null,
  ecoId: null,
  erReise: false,
  ...over,
});

describe("normaliserKortIder — reise (R33-T A)", () => {
  it("29.12: reisen ført i kort 2 står i kort 2, ikke i kort 1", () => {
    const ny = normaliserKortIder(sedel, [
      rad("arb1", { kortId: "kort1" }),
      rad("reise1", { erReise: true, kortId: "kort1" }),
      rad("arb2", { kortId: "kort2" }),
      rad("reise2", { erReise: true, kortId: "kort2" }),
    ]);
    // Ingen endring: begge reisene står i kortet de ble ført i.
    expect(ny.has("reise1")).toBe(false);
    expect(ny.has("reise2")).toBe(false);
  });

  it("negativkontroll: kort-id uten arbeidskort på sedelen nulles", () => {
    const ny = normaliserKortIder(sedel, [rad("arb1", { kortId: "kort1" }), rad("reise", { erReise: true, kortId: "borte" })]);
    expect(ny.get("reise")).toBeNull();
  });

  it("negativkontroll: kortet har et annet prosjekt (K2) → NULL", () => {
    const ny = normaliserKortIder(sedel, [
      rad("arb1", { kortId: "kort1" }),
      rad("reise", { erReise: true, kortId: "kort1", projectId: "p2" }),
    ]);
    expect(ny.get("reise")).toBeNull();
  });

  it("reise uten kort-id får fortsatt ingen id (serverens regel avgjør)", () => {
    const ny = normaliserKortIder(sedel, [rad("arb1", { kortId: "kort1" }), rad("reise", { erReise: true })]);
    expect(ny.has("reise")).toBe(false);
  });
});

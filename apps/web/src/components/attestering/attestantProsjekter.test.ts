import { describe, expect, it } from "vitest";
import { attestantProsjekter } from "./attestantProsjekter";

/** Runde 25 funn 1: attestantens utvalg av firmalista (se `attestantProsjekter.ts`). */
describe("attestantProsjekter", () => {
  const LISTE = [{ id: "pA" }, { id: "pB" }, { id: "pI" }];

  it("uten prosjektKontekst (firmaadmin): hele firmalista, også det interne", () => {
    expect(attestantProsjekter(LISTE, undefined).map((p) => p.id)).toEqual(["pA", "pB", "pI"]);
  });

  it("prosjektattestant: bare kontekstens prosjekter", () => {
    expect(attestantProsjekter(LISTE, new Set(["pA"])).map((p) => p.id)).toEqual(["pA"]);
  });

  it("prosjekt radene står på, beholdes selv utenfor konteksten", () => {
    expect(attestantProsjekter(LISTE, new Set(["pA"]), ["pI", null]).map((p) => p.id)).toEqual(["pA", "pI"]);
  });

  it("tom liste mens den laster", () => {
    expect(attestantProsjekter(undefined, undefined)).toEqual([]);
  });
});

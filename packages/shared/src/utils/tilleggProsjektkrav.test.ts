import { describe, expect, it } from "vitest";
import {
  lesTilleggProsjektkrav,
  tilleggKanStaaUtenProsjekt,
  tilleggKreverTimerad,
  tilleggSomSperrerUtenProsjekt,
  validerTilleggUtenProsjekt,
} from "./tilleggProsjektkrav";

describe("vedtak punkt 10 — tilleggstypens «Føres mot»", () => {
  it("ukjent eller manglende verdi leses som «prosjekt» (dagens oppførsel)", () => {
    expect(lesTilleggProsjektkrav(undefined)).toBe("prosjekt");
    expect(lesTilleggProsjektkrav("tull")).toBe("prosjekt");
    expect(lesTilleggProsjektkrav("prosjekt_og_timerad")).toBe("prosjekt_og_timerad");
    expect(lesTilleggProsjektkrav("ingen")).toBe("ingen");
  });

  it("bare «Prosjekt og timerad» krever timerad; bare «Ingen» kan stå uten prosjekt", () => {
    expect(tilleggKreverTimerad("prosjekt_og_timerad")).toBe(true);
    expect(tilleggKreverTimerad("ingen")).toBe(false);
    expect(tilleggKanStaaUtenProsjekt("ingen")).toBe(true);
    expect(tilleggKanStaaUtenProsjekt("prosjekt")).toBe(false);
    expect(tilleggKanStaaUtenProsjekt(undefined)).toBe(false);
  });
});

describe("VAKTTEST 2026-11-29 (Kenneth: «direkte valg, som for reise») — validerTilleggUtenProsjekt", () => {
  it("tillegg med prosjekt er alltid gyldig her", () => {
    expect(validerTilleggUtenProsjekt({ utenProsjekt: false, byggeplassId: "b" }, "prosjekt")).toBeNull();
  });
  it("uten prosjekt krever typen «Ingen»", () => {
    expect(validerTilleggUtenProsjekt({ utenProsjekt: true }, "prosjekt")).toBe("tilleggUtenProsjektKreverIngen");
    expect(validerTilleggUtenProsjekt({ utenProsjekt: true }, "prosjekt_og_timerad")).toBe(
      "tilleggUtenProsjektKreverIngen",
    );
    expect(validerTilleggUtenProsjekt({ utenProsjekt: true }, "ingen")).toBeNull();
  });
  it("uten prosjekt avviser byggeplass, underprosjekt og timerad", () => {
    expect(validerTilleggUtenProsjekt({ utenProsjekt: true, byggeplassId: "b" }, "ingen")).toBe(
      "tilleggUtenProsjektMedKnytning",
    );
    expect(validerTilleggUtenProsjekt({ utenProsjekt: true, externalCostObjectId: "e" }, "ingen")).toBe(
      "tilleggUtenProsjektMedKnytning",
    );
    expect(validerTilleggUtenProsjekt({ utenProsjekt: true, sheetTimerId: "t" }, "ingen")).toBe(
      "tilleggUtenProsjektMedKnytning",
    );
  });
});

describe("VAKTTEST 2026-11-30 (Kenneth: «ja», «b») — KØ V5: «Valgfritt»-tillegg på en reise uten prosjekt", () => {
  const reiseUten = { erReise: true, utenProsjekt: true };
  it("uten prosjekt kan tillegget kobles til en reise uten prosjekt", () => {
    expect(validerTilleggUtenProsjekt({ utenProsjekt: true, sheetTimerId: "r" }, "ingen", reiseUten)).toBeNull();
  });
  it("timerad som ikke er en reise uten prosjekt avvises fortsatt (fravær, arbeid, ukjent)", () => {
    const k = { utenProsjekt: true, sheetTimerId: "t" };
    expect(validerTilleggUtenProsjekt(k, "ingen", { erReise: false, utenProsjekt: true })).toBe("tilleggUtenProsjektMedKnytning");
    expect(validerTilleggUtenProsjekt(k, "ingen", { erReise: true, utenProsjekt: false })).toBe("tilleggUtenProsjektMedKnytning");
    expect(validerTilleggUtenProsjekt(k, "ingen", null)).toBe("tilleggUtenProsjektMedKnytning");
  });
  it("byggeplass og underprosjekt avvises også på reisen", () => {
    expect(validerTilleggUtenProsjekt({ utenProsjekt: true, sheetTimerId: "r", byggeplassId: "b" }, "ingen", reiseUten)).toBe(
      "tilleggUtenProsjektMedKnytning",
    );
  });
  it("sperren: bare tillegg som føres mot et prosjekt sperrer; blandet sperrer", () => {
    expect(tilleggSomSperrerUtenProsjekt([{ prosjektkrav: "ingen" }])).toEqual([]);
    expect(tilleggSomSperrerUtenProsjekt([{ prosjektkrav: "ingen" }, { prosjektkrav: "prosjekt" }])).toEqual([
      { prosjektkrav: "prosjekt" },
    ]);
    expect(tilleggSomSperrerUtenProsjekt([{ prosjektkrav: "prosjekt_og_timerad" }, { prosjektkrav: null }])).toHaveLength(2);
  });
});

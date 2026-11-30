import { describe, expect, it } from "vitest";
import {
  lesTilleggProsjektkrav,
  tilleggKanStaaUtenProsjekt,
  tilleggKreverTimerad,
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

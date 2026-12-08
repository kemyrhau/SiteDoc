/**
 * FASIT Kenneth 2026-12-07: «Reisen starter kl. 07:00: 07:00–07:04, arbeid 07:04–15:00. Sum 7,5 t,
 * alt inne i rammen.» Orkestrator 2026-12-08: også uten kjøretid. Flyttingen bor i delt
 * `løsReiseKort`; feltene viser `rettetStart`/`rettetSlutt` først, så de må ta de flyttede tidene.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const kort = fs.readFileSync(path.join(__dirname, "ReiseKort.tsx"), "utf8");

describe("Reise uten kjøretid — webens felt følger flyttingen inn i rammen", () => {
  it("🔴 rettet Start/Slutt settes til de flyttede tidene, ikke i redigering", () => {
    expect(kort).toMatch(
      /if \(!flyttetTilRamme \|\| redigering\) return;\s*setRettetStart\(flyttetFra\);\s*setRettetSlutt\(flyttetTil\);/,
    );
  });
  it("negativkontroll: feltene viser fortsatt rettet tid først", () => {
    expect(kort).toContain('value={rettetStart ?? tid.fraTid ?? ""}');
  });
});

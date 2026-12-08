import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// ORDRE 2026-12-08 «dagssum i lista»: FASIT Kenneth «Summen regnes fra minuttene på radene som har
// fra/til, og avrundes én gang: dagen viser 7,50 t.» Web «Mine timer» og prosjektets timeliste
// leser `totaltimer` fra `dagsseddel.list` — summen der må være minutt-summen (bare visning).
// Attesteringslista (`totaltimer` til avviksvurderingen) er urørt.
const kilde = readFileSync(join(__dirname, "dagsseddel.ts"), "utf8");

describe("dagsseddel.list — totaltimer fra minutter", () => {
  it("🔴 list-prosedyren summerer med dagssumFraMinutter", () => {
    const list = kilde.slice(kilde.indexOf("  list: protectedProcedure"), kilde.indexOf("kanFoereTimer"));
    expect(list).toContain("totaltimer: dagssumFraMinutter(s.timer),");
    expect(list).not.toContain("totaltimer: s.timer.reduce(");
  });
  it("negativkontroll: attesteringslista beholder lagret timer", () => {
    expect(kilde.match(/totaltimer: s\.timer\.reduce\(\(acc, t\) => acc \+ Number\(t\.timer\), 0\),/g)?.length).toBe(1);
  });
});

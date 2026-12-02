import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * VAKTTEST «attestanten kan Del opp» (Kenneth 2026-12-02: «men attestanten må også kunne dele kort.»).
 * Serveren (`delJobb`) deler bare en jobb der ALLE linjene venter. Knappen skal derfor bare vises
 * når `alleVenter`; ellers forklaringen `ikkeAlleVenter` — aldri en knapp som alltid avvises.
 */
const panel = readFileSync(join(__dirname, "../../components/attestering/RegistreringPanel.tsx"), "utf-8");

describe("Attestantens Del opp følger serverens krav om at alle linjer venter", () => {
  it("🔴 kanDeleOpp krever kanRette og alleVenter", () => {
    const m = panel.match(/const kanDeleOpp = ([^;]+);/);
    expect(m, "fant ikke kanDeleOpp").not.toBeNull();
    expect(m![1]).toMatch(/\bkanRette\b/);
    expect(m![1]).toMatch(/\balleVenter\b/);
  });

  it("🔴 DelOppKnapp og DelOppVindu rendres bare bak kanDeleOpp", () => {
    expect(panel).toMatch(/hoyre=\{kanDeleOpp \? \(\s*<DelOppKnapp/);
    expect(panel).toMatch(/\{delOpp && kanDeleOpp[^}]*&& \(\s*<DelOppVindu/);
    // Ingen annen vei til knappen eller vinduet.
    expect(panel.match(/<DelOppKnapp\b/g)).toHaveLength(1);
    expect(panel.match(/<DelOppVindu\b/g)).toHaveLength(1);
  });

  it("🔴 uten alleVenter vises forklaringen ikkeAlleVenter ved Fra–til", () => {
    expect(panel).toMatch(
      /<DelOppKnapp[^]*?\) : kanRette && !alleVenter \? \(\s*<span[^>]*>\{t\("timer\.attestering\.registrering\.ikkeAlleVenter"\)\}/,
    );
  });
});

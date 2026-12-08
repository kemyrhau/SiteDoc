import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// Dagssum fra minutter (Kenneth 2026-12-08): telefonen viser summen regnet fra minuttene på
// banneret, «Send dagen»-linja og kortet. Radene må bære `pauseMin`, ellers brukes lagret timer.
const les = (p: string) => readFileSync(join(__dirname, "../..", p), "utf8");

describe("mobil — dagssum fra minutter på visningsstedene", () => {
  it("banner, Send dagen og prosjektgruppa bruker arbeidOgReiseVisning", () => {
    expect(les("app/timer/[id].tsx")).toContain("arbeidOgReiseVisning(timerRader)");
    expect(les("src/components/timer-detalj/prosjektkort/ProsjektkortSamleside.tsx")).toContain(
      "const sendArbeidReise = arbeidOgReiseVisning(timer);",
    );
    const gruppe = les("src/components/timer-detalj/ProsjektGruppe.tsx");
    expect(gruppe).toContain("arbeidOgReiseVisning(");
    expect(gruppe).toContain("pauseMin: r.pauseMin,");
  });

  it("dagsoversikten sender pauseMin og regner reisesummene fra minutter", () => {
    const o = les("src/components/timer-detalj/prosjektkort/ProsjektkortDagsoversikt.tsx");
    expect(o).toContain("pauseMin: r.pauseMin,");
    expect(o).toContain(".reduce((a, r) => a + timerFraMinutter(r), 0);");
  });
});

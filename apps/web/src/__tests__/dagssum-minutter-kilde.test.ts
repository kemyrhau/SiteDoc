import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// Dagssum fra minutter (Kenneth 2026-12-08): banneret, «Send dagen»-linja og kortet viser summen
// regnet fra minuttene (`arbeidOgReiseVisning`). Lønnsgrunnlaget (`arbeidUtenReise`) står.
const side = readFileSync(join(__dirname, "../app/dashbord/timer/[id]/page.tsx"), "utf8");

describe("web — dagssum fra minutter på visningsstedene", () => {
  it("banner, Send dagen og kortet bruker arbeidOgReiseVisning", () => {
    expect(side).toContain("const { arbeid: bannerArbeid, reise: bannerReise } = arbeidOgReiseVisning(timerRader);");
    expect(side).toContain("const dagArbeidReise = arbeidOgReiseVisning(timerRader);");
    expect(side).toContain("const { arbeid: sumTimer, reise: sumReise } = arbeidOgReiseVisning(timer);");
  });
});

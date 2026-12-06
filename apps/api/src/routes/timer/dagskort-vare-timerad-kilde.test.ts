import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Svar 3 (orkestrator 2026-12-06, «sperr med melding — Flytt varen først»): ALLE veier som sletter
 * en timerad for godt sjekker varene først. Atferden (fjernTimerRad) står i
 * `dagskort-beskrivelse-vare.integration.test.ts`; her vaktes at de andre tre veiene også kaller
 * sperren FØR slettingen.
 */
const src = readFileSync(resolve(__dirname, "dagsseddel.ts"), "utf8");

/** Kallet til sperren står før slettingen i blokken som starter ved `start`. */
function sperreForSletting(start: string, sletting: string): boolean {
  const i = src.indexOf(start);
  if (i < 0) return false;
  const blokk = src.slice(i, i + 6000);
  const s = blokk.indexOf("krevIngenVarePaaTimerad(");
  const d = blokk.indexOf(sletting);
  return s >= 0 && d >= 0 && s < d;
}

describe("timerad med vare slettes ikke — alle sletteveier", () => {
  it.each([
    ["redigerSedelRader (attestant)", "const slettedeTimerIder = plan.timer.slett", "tx.sheetTimer.deleteMany({ where: { id: { in: slettedeTimerIder } } })"],
    ["fjernTimerRad (eier)", "  fjernTimerRad: protectedProcedure", "tx.sheetTimer.delete({ where: { id: input.id } })"],
    ["Bekreft dag (valgte slettinger)", "if (input.slettinger.length > 0) {", "tx.sheetTimer.deleteMany({\n            where: { sheetId: input.sheetId, id: { in: input.slettinger } }"],
    ["syncBatch (telefonens slettinger)", "if (slettTimer.length > 0) {", "where: { sheetId: sedel.id, id: { in: slettTimer } }"],
  ])("🔴 %s", (_navn, start, sletting) => {
    expect(sperreForSletting(start, sletting)).toBe(true);
  });

  it("negativkontroll: uten kallet, eller med kallet etter slettingen, slår vakten ut", () => {
    expect(sperreForSletting("finnes ikke i fila", "x")).toBe(false);
    const i = src.indexOf("if (slettTimer.length > 0) {");
    const blokk = src.slice(i, i + 6000);
    expect(blokk.replace(/await krevIngenVarePaaTimerad\([^)]*\);/, "").includes("krevIngenVarePaaTimerad(")).toBe(false);
  });
});

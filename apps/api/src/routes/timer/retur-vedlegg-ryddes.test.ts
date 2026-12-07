/**
 * RETUR (Kontrollør 2026-12-07), hull 4: `SheetTilleggVedlegg.sheetTilleggId` er svak FK (ingen
 * @relation). Synkens gravstein og `fjernTilleggRad` slettet tillegget men ikke vedlegget →
 * foreldreløst vedlegg. Begge rydder nå vedlegget først, som `fjernTimerRad`/`slettKortMedAlt`.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const kilde = fs.readFileSync(path.join(__dirname, "dagsseddel.ts"), "utf8");
const blokk = (fra: string, til: string) => {
  const a = kilde.indexOf(fra);
  expect(a).toBeGreaterThan(-1);
  const b = kilde.indexOf(til, a + fra.length);
  expect(b).toBeGreaterThan(a);
  return kilde.slice(a, b);
};

describe("Hull 4 — vedlegg ryddes når tillegget slettes", () => {
  it("🔴 syncBatch-gravsteinen sletter vedlegget før tillegget", () => {
    const b = blokk("if (slettTillegg.length > 0) {", "if (slettMaskin.length > 0) {");
    const v = b.indexOf("tx.sheetTilleggVedlegg.deleteMany(");
    const t = b.indexOf("tx.sheetTillegg.deleteMany(");
    expect(v).toBeGreaterThan(-1);
    expect(t).toBeGreaterThan(v);
    // Scopet på sedelen: bare tillegg som står på den, får vedlegget slettet.
    expect(b).toContain("where: { sheetId: sedel.id, id: { in: slettTillegg } },");
  });

  it("🔴 fjernTilleggRad sletter vedlegget i samme transaksjon, først", () => {
    const b = blokk("fjernTilleggRad: protectedProcedure", "touchSedel(ctx.prismaTimer, rad.sheetId),");
    const v = b.indexOf("ctx.prismaTimer.sheetTilleggVedlegg.deleteMany({ where: { sheetTilleggId: input.id } }),");
    const t = b.indexOf("ctx.prismaTimer.sheetTillegg.delete({ where: { id: input.id } }),");
    expect(v).toBeGreaterThan(-1);
    expect(t).toBeGreaterThan(v);
    expect(b).toContain("const [, slettet] = await ctx.prismaTimer.$transaction([");
  });
});

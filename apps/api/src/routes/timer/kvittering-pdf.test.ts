import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// Kenneth 2026-12-05 «Ja» (kvittering som PDF): serveren avviser PDF over grensen på begge
// vedleggsendepunktene — samme regel som web og telefon (`kvitteringPdfInnenforGrense`).
describe("tilfoyTillegg-/tilfoyUtleggVedlegg — PDF-grense", () => {
  const kilde = readFileSync(resolve(__dirname, "dagsseddel.ts"), "utf8");
  const blokk = (navn: string) => kilde.slice(kilde.indexOf(`${navn}: protectedProcedure`), kilde.indexOf(".mutation(", kilde.indexOf(`${navn}: protectedProcedure`)));

  it.each(["tilfoyTilleggVedlegg", "tilfoyUtleggVedlegg"])("%s har refine mot grensen", (navn) => {
    expect(blokk(navn)).toContain(".refine(kvitteringPdfInnenforGrense, KVITTERING_PDF_FOR_STOR)");
  });
});

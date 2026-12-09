import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// o13 (Kenneth 2026-12-05, «… plutselig så ble tillegget borte i kortet»): 📷-telleren på
// tillegg- og utleggsraden ble memoisert på rad.id alene. Et vedlegg lagt til i vinduet endrer
// ikke rad.id, så telleren viste 0 til kortet ble åpnet på nytt. Telleren skal leses ved hver
// tegning (raden tegnes på nytt når vinduet lukkes). Mobil har ikke komponent-tester: kildevakt.
const les = (fil: string) => readFileSync(resolve(__dirname, fil), "utf8");

describe("📷-telleren på raden følger vedleggene", () => {
  for (const fil of ["TilleggSeksjon.tsx", "UtleggSeksjon.tsx"]) {
    it(`${fil}: antallVedlegg er ikke memoisert på rad.id`, () => {
      const kilde = les(fil);
      expect(kilde).toContain("const antallVedlegg =");
      expect(kilde).not.toMatch(/const antallVedlegg = useMemo\(/);
    });
  }
});

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * VAKTTEST 2026-12-01 (Kenneth 01.12: «Sider som bare skal finnes når en modul er på, skal selv
 * sjekke modulen, ikke bare menyen.») — hver prosedyre som bare modulskjulte sider bruker, kaller
 * `krevProsjektModul`. Unntakene er orkestrators avgrensning (delte kallere: mappeoppsett,
 * tegningssida, mobil, modul-oppsettet) og meldt som oppfølgere.
 */
const DEKNING: { fil: string; slug: string; unntatt: string[]; kunDisse?: string[] }[] = [
  { fil: "mengde.ts", slug: "okonomi", unntatt: [] },
  { fil: "kontrakt.ts", slug: "okonomi", unntatt: ["hentForProsjekt"] },
  {
    fil: "kontrollplan.ts",
    slug: "kontrollplan",
    unntatt: ["hentForByggeplass", "andreByggeplasserMedPunkter", "hentForTegning", "hentStatusForProsjekt"],
  },
  { fil: "psi.ts", slug: "psi", unntatt: [], kunDisse: ["hentSignaturer"] },
];

function prosedyrer(kilde: string): Map<string, string> {
  const deler = kilde.split(/\n {2}(?=[a-zA-Z]+: (?:protected|public)Procedure)/);
  const ut = new Map<string, string>();
  for (const del of deler.slice(1)) ut.set(del.slice(0, del.indexOf(":")), del);
  return ut;
}

describe("VAKTTEST — modulsperre på prosedyrene til modulskjulte prosjektsider", () => {
  for (const { fil, slug, unntatt, kunDisse } of DEKNING) {
    it(`${fil}: hver prosedyre kaller krevProsjektModul(…, "${slug}") — unntatt ${unntatt.join(", ") || "ingen"}`, () => {
      const alle = prosedyrer(readFileSync(join(__dirname, fil), "utf-8"));
      expect(alle.size).toBeGreaterThan(0);
      const navn = kunDisse ?? [...alle.keys()].filter((n) => !unntatt.includes(n));
      for (const n of navn) {
        expect(alle.get(n), `${fil}:${n}`).toMatch(new RegExp(`await krevProsjektModul\\([^,]+, "${slug}"\\)`));
      }
      for (const n of unntatt) {
        expect(alle.has(n), `unntaket ${n} finnes`).toBe(true);
        expect(alle.get(n), `${fil}:${n} er unntatt`).not.toMatch(/krevProsjektModul/);
      }
    });
  }

  it("mannskap: alle PSI-sperrer går via krevProsjektModul(…, \"psi\")", () => {
    const kilde = readFileSync(join(__dirname, "mannskap.ts"), "utf-8");
    expect(kilde).toMatch(/const krevPsiModul = \(projectId: string\) => krevProsjektModul\(projectId, "psi"\);/);
    expect(kilde.match(/await krevPsiModul\(input\.projectId\)/g)?.length).toBe(5);
  });
});

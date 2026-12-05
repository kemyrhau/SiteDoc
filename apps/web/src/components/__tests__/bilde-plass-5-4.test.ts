import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// Kenneth 2026-12-05: «plassen bildene i pdf dokumentene må være 5:4, men dersom bildet er
// høyere, så må vi heller zoome vinduet ut slik at hele kommer med». Rapport-, PDF- og
// utskriftsflatene har en 5:4-ramme og viser hele bildet i den (contain), aldri cover.
// 72 px-miniatyrer og rutenett-miniatyrer i bildeoversikten beholder cover.
const web = (rel: string) => readFileSync(resolve(__dirname, "../..", rel), "utf8");
const rot = (rel: string) => readFileSync(resolve(__dirname, "../../../../..", rel), "utf8");

/** className-linjen rett før hver `aspectRatio: "5/4"`. */
function rammer(kilde: string): string[] {
  const linjer = kilde.split("\n");
  return linjer.flatMap((l, i) => (l.includes('aspectRatio: "5/4"') ? [linjer[i - 1] ?? ""] : []));
}

describe("5:4 er plassen i rapporten, hele bildet vises", () => {
  it.each([
    ["components/RapportObjektVisning.tsx", 2],
    ["components/rapportobjekter/FeltDokumentasjon.tsx", 1],
  ])("🔴 %s: hver 5:4-ramme bruker contain, ikke cover", (fil, antall) => {
    const r = rammer(web(fil));
    expect(r).toHaveLength(antall);
    for (const className of r) {
      expect(className).toContain("object-contain");
      expect(className).not.toContain("object-cover");
    }
  });

  it("🔴 bildeoversiktens utskrift: 5:4-ramme med contain", () => {
    const kilde = web("app/dashbord/[prosjektId]/bilder/page.tsx");
    const regel = kilde.match(/\.bilde img \{[^}]*\}/)?.[0] ?? "";
    expect(regel).toContain("aspect-ratio: 5/4");
    expect(regel).toContain("object-fit: contain");
    expect(regel).not.toContain("cover");
  });

  it("🔴 PDF (@sitedoc/pdf .bilde-img): 5:4-ramme med contain", () => {
    const css = rot("packages/pdf/src/css.ts");
    const regel = css.match(/\.bilde-img \{[^}]*\}/)?.[0] ?? "";
    expect(regel).toContain("aspect-ratio: 5 / 4");
    expect(regel).toContain("object-fit: contain");
    expect(regel).not.toContain("cover");
  });
});

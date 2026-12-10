import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/**
 * RETUR 1 punkt 2 + TILLEGG, fix/prosjektnr-uten-sd (Kenneth 2026-12-10: «Kunden vil aldri benytte
 * SD- nummeret», «det holder med prosjektnavnet»). Tekstene der prosjektet står i klartekst — maskinfeilen
 * (`maskinJobbVakt`), «Korrigert av» (`kortLeser`), «Slettet og korrigert» (`slettetKorrigert`) og
 * dagstotalen (`hentDagstotal`) — viser bare prosjektnavnet: ingen SD-, intern- eller eksternnummer.
 *
 * Kildevakt: tjenestene henter ikke noe prosjektnummer, så de kan ikke sette et foran navnet. Feiler hvis
 * et av de tre nummerfeltene leses der igjen.
 */
const les = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), "utf-8");
const NUMMERFELT = /projectNumber|internalProjectNumber|externalProjectNumber|visProsjektnummer|prosjektMedNummer/;

describe("tekstene viser bare prosjektnavnet", () => {
  it.each([
    ["maskinJobbVakt.ts", "../../services/timer/maskinJobbVakt.ts"],
    ["kortLeser.ts", "../../services/timer/kortLeser.ts"],
    ["slettetKorrigert.ts", "../../services/timer/slettetKorrigert.ts"],
  ])("🔴 %s leser ikke prosjektnummer", (_navn, rel) => {
    expect(les(rel)).not.toMatch(NUMMERFELT);
  });

  it("🔴 hentDagstotal (dagsseddel.ts) leser ikke prosjektnummer", () => {
    const kilde = les("./dagsseddel.ts");
    const start = kilde.indexOf("hentDagstotal: protectedProcedure");
    expect(start).toBeGreaterThan(0);
    const slutt = kilde.indexOf(": protectedProcedure", start + 40);
    expect(kilde.slice(start, slutt)).not.toMatch(NUMMERFELT);
  });

  it("prosjektets tekst er navnet (p.name) i de tre tjenestene", () => {
    expect(les("../../services/timer/maskinJobbVakt.ts")).toMatch(/\[p\.id, p\.name\]/);
    expect(les("../../services/timer/kortLeser.ts")).toMatch(/tekst\.set\(`projectId:\$\{p\.id\}`, p\.name\)/);
    expect(les("../../services/timer/slettetKorrigert.ts")).toMatch(/\[p\.id, p\.name\]/);
  });
});

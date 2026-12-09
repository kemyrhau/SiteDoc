import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect } from "vitest";

// VAKTTEST 2026-12-06 (Kenneth: «en blokerer -> internt arbeid» · «beskrivelse skal fylles ut»;
// orkestrator-ordre: telefonens «Send»-lenke navngir prosjektet som på web): under «Send» står én
// trykkbar linje pr. jobb uten tekst, «Fyll inn «Hva gjorde du?» på {prosjekt}», og trykket åpner
// raden med påkrevd felt. Kildevakt (dagsoversikten rendres ikke i vitest).

const her = dirname(fileURLToPath(import.meta.url));
const utenKommentarer = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
const flat = (x: string) => x.replace(/\s+/g, " ");
const OVERSIKT = flat(utenKommentarer(readFileSync(join(her, "ProsjektkortDagsoversikt.tsx"), "utf-8")));

describe("VAKTTEST 2026-12-06 — telefonens «Send» sier hvor beskrivelsen mangler", () => {
  it("én linje pr. jobb uten tekst, med prosjektnavnet", () => {
    expect(OVERSIKT).toContain("[...kortUtenTekst.values()].map((rad) =>");
    expect(OVERSIKT).toContain(
      't("timer.sperre.fyllInnBeskrivelse", { prosjekt: prosjektNavn(kortFor.timer.get(rad.id)!.projectId) })',
    );
  });
  it("trykket åpner raden med påkrevd felt", () => {
    expect(OVERSIKT).toContain("onPress={() => aapneTimer(kortFor.timer.get(rad.id)!, rad.id, true)}");
  });
  it("negativkontroll: den gamle teksten uten prosjekt («Raden … mangler beskrivelse») brukes ikke lenger", () => {
    expect(OVERSIKT).not.toContain("timer.dagsoversikt.sendSperret");
  });
});

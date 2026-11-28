import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect } from "vitest";

// Kenneth 2026-11-28 «A, del automatisk» (etter «dag med over dagsnorm, overtid ble ikke
// registrert»). Mobil har ingen renderer — at «Lagre» i TimerRadModal deler raden vaktes i
// kilden, med mutanter som negativkontroll. Modalen brukes av dagskortet og prosjektkortet.

const her = dirname(fileURLToPath(import.meta.url));
const utenKommentarer = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
const TIMER = utenKommentarer(readFileSync(join(her, "TimerSeksjon.tsx"), "utf-8"));

/** «Lagre»-knappen sender den automatiske delingen, og autoOvertid bygger på tidsregelen. */
function lagreDeler(kilde: string): boolean {
  const autoDef = /const autoOvertid =[\s\S]*?tidEndretForOvertid\([\s\S]*?\?\s*overtidForslag\s*:\s*null;/.test(kilde);
  const knapp = /onPress=\{\(\) => lagre\(autoOvertid \?\? undefined\)\}\s*disabled=\{!kanLagre\}/.test(kilde);
  return autoDef && knapp;
}
/** Den gule boksen med knapp er borte; opplysningen står. */
function bareOpplysning(kilde: string): boolean {
  return (
    !kilde.includes("timer.overtidForslag.delKnapp") &&
    !kilde.includes("timer.overtidForslag.helKnapp") &&
    !kilde.includes("onPress={() => lagre(overtidForslag)}") &&
    kilde.includes('testID="overtid-ved-lagring"') &&
    kilde.includes("timer.overtidForslag.delesVedLagring")
  );
}

describe("overtid deles ved «Lagre» på mobil (dagskort + prosjektkort)", () => {
  it("«Lagre» sender autoOvertid, regnet med tidEndretForOvertid", () => {
    expect(lagreDeler(TIMER)).toBe(true);
  });
  it("mutant: «Lagre» uten deling, eller autoOvertid uten tidsregel, oppdages", () => {
    expect(lagreDeler(TIMER.replace("lagre(autoOvertid ?? undefined)", "lagre()"))).toBe(false);
    expect(lagreDeler(TIMER.replace(/tidEndretForOvertid\(/, "Boolean("))).toBe(false);
  });
  it("ingen «Del raden»-knapp; grå opplysning om hvordan raden lagres", () => {
    expect(bareOpplysning(TIMER)).toBe(true);
  });
  it("mutant: knappen tilbake oppdages", () => {
    expect(bareOpplysning(TIMER + '\nt("timer.overtidForslag.delKnapp")')).toBe(false);
  });
});

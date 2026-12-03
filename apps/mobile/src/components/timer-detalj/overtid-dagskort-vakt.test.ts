import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect } from "vitest";

// Kenneth 2026-11-28 «A, del automatisk» (etter «dag med over dagsnorm, overtid ble ikke
// registrert») — gjelder dagskortet. Stående: «Ikke rør prosjektkort registreringen. den er
// jo veldig bra som den er». TimerRadModal deles av dagskortet (TimerSeksjon) og
// prosjektkortet (ProsjektkortDagsoversikt, DagSeksjon); kun dagskortet sender `autoOvertid`.
// Mobil har ingen renderer — vaktes i kilden, med mutanter som negativkontroll.

const her = dirname(fileURLToPath(import.meta.url));
const utenKommentarer = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
const les = (rel: string) => utenKommentarer(readFileSync(join(her, rel), "utf-8"));
const TIMER = les("TimerSeksjon.tsx");
const PK_OVERSIKT = les("prosjektkort/ProsjektkortDagsoversikt.tsx");
const PK_DAG = les("prosjektkort/DagSeksjon.tsx");

/** Alle `<TimerRadModal … />`-kall i en kilde. */
const modalKall = (kilde: string): string[] => kilde.match(/<TimerRadModal\b[\s\S]*?\n\s*\/>/g) ?? [];
const senderAuto = (kall: string) => /\n\s*autoOvertid(\s*=\s*\{true\})?\s*\n/.test(kall);

/** Dagskortet: «Lagre» sender den automatiske delingen, gated på `autoOvertid` og tidsregelen. */
function dagskortDeler(kilde: string): boolean {
  const kall = modalKall(kilde);
  const autoDef =
    /const autoOvertidForslag = autoOvertidVedLagring\(autoOvertid, overtidForslag, eksisterendeRad, \{/.test(kilde);
  const knapp = /onPress=\{\(\) => lagre\(autoOvertidForslag \?\? undefined\)\}\s*disabled=\{!kanLagre\}/.test(kilde);
  const grå = /\{autoOvertidForslag && \(\s*<Text[^>]*testID="overtid-ved-lagring"/.test(kilde);
  return kall.length === 1 && senderAuto(kall[0]!) && autoDef && knapp && grå;
}
/** Prosjektkortet: ingen kaller sender `autoOvertid`, og V21-boksen med knapp står for dem. */
function prosjektkortUendret(timer: string, ...pk: string[]): boolean {
  const pkKall = pk.flatMap(modalKall);
  const v21 =
    /\{!autoOvertid && overtidForslag && \(/.test(timer) &&
    timer.includes("onPress={() => lagre(overtidForslag)}") &&
    timer.includes("timer.overtidForslag.delKnapp") &&
    timer.includes("timer.overtidForslag.helKnapp");
  return pkKall.length >= 2 && pkKall.every((k) => !senderAuto(k)) && v21;
}

describe("VAKTTEST 2026-11-29 (Kenneth: Godkjent steg 1–4 i testpanelet, runde 13) — overtid: dagskortet deler ved «Lagre», prosjektkortet er uendret (V21)", () => {
  it("dagskortet sender autoOvertid; «Lagre» deler etter autoOvertidVedLagring med den lagrede raden", () => {
    expect(dagskortDeler(TIMER)).toBe(true);
  });
  it("mutant: «Lagre» uten deling, deling uten prop-gate eller uten tidsregel oppdages", () => {
    expect(dagskortDeler(TIMER.replaceAll("lagre(autoOvertidForslag ?? undefined)", "lagre()"))).toBe(false);
    expect(dagskortDeler(TIMER.replace("autoOvertidVedLagring(autoOvertid,", "autoOvertidVedLagring(true,"))).toBe(false);
    // X2: den lagrede raden overses (deler alltid ved redigering).
    expect(dagskortDeler(TIMER.replace("overtidForslag, eksisterendeRad, {", "overtidForslag, null, {"))).toBe(false);
    expect(dagskortDeler(TIMER.replace(/\n\s*autoOvertid\n/, "\n"))).toBe(false);
  });
  it("prosjektkortet sender ikke autoOvertid og har V21-boksen med knapp", () => {
    expect(prosjektkortUendret(TIMER, PK_OVERSIKT, PK_DAG)).toBe(true);
  });
  it("mutant: prosjektkortet deler automatisk (prop sendt) eller V21-boksen borte oppdages", () => {
    const medProp = PK_OVERSIKT.replace(/<TimerRadModal\b/, "<TimerRadModal\n          autoOvertid\n");
    expect(prosjektkortUendret(TIMER, medProp, PK_DAG)).toBe(false);
    expect(prosjektkortUendret(TIMER.replace("{!autoOvertid && overtidForslag && (", "{false && ("), PK_OVERSIKT, PK_DAG)).toBe(false);
    expect(prosjektkortUendret(TIMER.replace("onPress={() => lagre(overtidForslag)}", "onPress={() => {}}"), PK_OVERSIKT, PK_DAG)).toBe(false);
  });
});

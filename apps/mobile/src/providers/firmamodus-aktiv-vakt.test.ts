import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect } from "vitest";

// Synk-ordre (c) 2026-12-06 (Kenneth 2026-11-26: «firmaoppsett som stille slår av funksjon er
// programfeil»): firmainnstillingen ble bare hentet ved innlogging/nettskifte, så telefonen viste
// gammel firmamodus. Den fornyes nå når appen blir aktiv — og aldri i 30s-synkintervallet.
const her = dirname(fileURLToPath(import.meta.url));
const KILDE = readFileSync(join(her, "TimerSyncProvider.tsx"), "utf-8")
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .replace(/\/\/[^\n]*/g, "");

const AKTIV = /AppState\.addEventListener\("change", \(state\) => \{\s*if \(state === "active"\) \{\s*fornyFirmainnstilling\(\);/;
const FORNY = /const fornyFirmainnstilling = useCallback\(\(\) => \{[\s\S]*?for \(const orgId of hentUnikeFirmaIderLokalt\(\)\) \{\s*void refreshOrganizationSettingKatalog\(utils\.client, orgId\)/;
const intervall = (k: string) => k.slice(k.indexOf("setInterval("), k.indexOf("SYNC_INTERVAL_MS)", k.indexOf("setInterval(")));

describe("Firmamodus fornyes når appen blir aktiv", () => {
  it("AppState «active» fornyer firmainnstillingen for hvert lokalt firma", () => {
    expect(KILDE).toMatch(FORNY);
    expect(KILDE).toMatch(AKTIV);
  });
  it("30s-intervallet kaller ikke API-et for innstillingen", () => {
    const blokk = intervall(KILDE);
    expect(blokk.length).toBeGreaterThan(0);
    expect(blokk).not.toMatch(/fornyFirmainnstilling|refreshOrganizationSettingKatalog|triggerKatalogRefresh/);
  });
  it("negativkontroll: vakten blir rød uten kallet og med kallet i intervallet", () => {
    expect(KILDE.replace(/fornyFirmainnstilling\(\);\s*void triggerSync/, "void triggerSync")).not.toMatch(AKTIV);
    const mutant = KILDE.replace("setInterval(() => {", "setInterval(() => {\n fornyFirmainnstilling();");
    expect(intervall(mutant)).toMatch(/fornyFirmainnstilling/);
  });
});

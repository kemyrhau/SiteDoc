import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Regresjonsvakt for migreringen 20261219120000_godkjenning_steg1 (godkjenning leveranse 1,
 * godkjenning-modul-utredning.md § 6.1/§ 6.3).
 *
 * SVAR 2026-12-19 (Kenneth: «… blir en del av en flyt, da snakker vi om arv på lik linje med dagens
 * flyter»): ingen egen flyt. Malene gjøres om på stedet (samme id), så koblinger i rene
 * godkjenningsflyter overlever.
 *
 * TILLEGG 2 (Kenneth 2026-12-19: «det kan kun opprettes en godkjenningsmal pr dokumentflyt …» ·
 * «dersom vi må slette alle eksisterende, så gjør vi det. det er kun testdata»): det eneste som
 * fjernes er godkjenningsmalens kobling i flyter som også har andre maler.
 * Tester teksten; den ekte kjøringen står i apps/api/src/routes/godkjenning-tilgang.integration.test.ts.
 */
const sql = readFileSync(
  join(__dirname, "migrations", "20261219120000_godkjenning_steg1", "migration.sql"),
  "utf8",
);
const kjørbar = sql
  .split("\n")
  .filter((l) => !l.trim().startsWith("--"))
  .join("\n");

describe("migrering 20261219120000_godkjenning_steg1", () => {
  it("oppretter ingen flyt og ingen flyt-kobling", () => {
    expect(kjørbar).not.toMatch(/INSERT INTO "dokumentflyter"/);
    expect(kjørbar).not.toMatch(/INSERT INTO "dokumentflyt_maler"/);
  });

  it("TILLEGG 2: fjerner bare godkjenningsmalens kobling, og bare i blandede flyter", () => {
    const del = kjørbar.slice(kjørbar.indexOf('DELETE FROM "dokumentflyt_maler"'));
    const setning = del.slice(0, del.indexOf(";"));
    expect(setning).toMatch(/m\."category" = 'godkjenning'/); // bare godkjenningsmalens rad
    expect(setning).toMatch(/EXISTS[\s\S]*am\."category" <> 'godkjenning'/); // bare når flyten har andre maler
    expect(kjørbar).toMatch(/RAISE NOTICE 'Godkjenningsmal fjernet fra blandet flyt/);
  });

  it("gjør malene om på stedet (UPDATE, ikke ny mal) — mal-id og koblinger beholdes", () => {
    expect(kjørbar).toMatch(/UPDATE "report_templates"/);
    expect(kjørbar).not.toMatch(/INSERT INTO "report_templates"/);
    expect(kjørbar).not.toMatch(/DELETE FROM "report_templates"/);
  });

  it("sletter ingen data (to-stegs-policy) — utover koblingsraden over", () => {
    expect(kjørbar.match(/DELETE FROM/g)).toEqual(['DELETE FROM']);
    expect(kjørbar).toMatch(/DELETE FROM "dokumentflyt_maler"/);
    expect(kjørbar).not.toMatch(/DROP TABLE/);
    expect(kjørbar).not.toMatch(/DROP COLUMN/);
  });

  it("stoppvakten står først: avbryter når godkjenninger har rader", () => {
    const vakt = kjørbar.indexOf("RAISE EXCEPTION");
    expect(vakt).toBeGreaterThan(-1);
    expect(vakt).toBeLessThan(kjørbar.indexOf("ALTER TABLE"));
  });

  it("backfiller kode fra proadm_id og saksrader for godkjenningsmaler", () => {
    expect(kjørbar).toMatch(/SET "kode" = "proadm_id" WHERE "kode" IS NULL AND "proadm_id" IS NOT NULL/);
    expect(kjørbar).toMatch(/INSERT INTO "godkjenninger"/);
  });
});

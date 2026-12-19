import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Regresjonsvakt for migreringen 20261219120000_godkjenning_steg1 (godkjenning leveranse 1,
 * godkjenning-modul-utredning.md § 6.1/§ 6.3).
 *
 * SVAR 2026-12-19 (Kenneth: «… blir en del av en flyt, da snakker vi om arv på lik linje med dagens
 * flyter»): ingen egen flyt; eksisterende koblinger (`dokumentflyt_maler`) for GM- og
 * Kontraktssak-malene står uendret. Malene gjøres om på stedet (samme id), så koblingen overlever.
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
  it("rører ikke flyt-koblingene (dokumentflyt_maler) og oppretter ingen flyt", () => {
    expect(kjørbar).not.toMatch(/dokumentflyt_maler/);
    expect(kjørbar).not.toMatch(/INSERT INTO "dokumentflyter"/);
  });

  it("gjør malene om på stedet (UPDATE, ikke ny mal) — mal-id og koblinger beholdes", () => {
    expect(kjørbar).toMatch(/UPDATE "report_templates"/);
    expect(kjørbar).not.toMatch(/INSERT INTO "report_templates"/);
    expect(kjørbar).not.toMatch(/DELETE FROM "report_templates"/);
  });

  it("sletter ingen data (to-stegs-policy)", () => {
    expect(kjørbar).not.toMatch(/DELETE FROM/);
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

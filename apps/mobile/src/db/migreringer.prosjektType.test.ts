import { describe, it, expect, beforeAll, vi } from "vitest";
import { createRequire } from "node:module";
import * as path from "node:path";

/**
 * VAKTTEST 2026-12-06 (Kenneth via orkestrator: Hjem offline skal vise det samme som på nett, uten
 * «Internt arbeid»): `prosjekt_local.type` legges til som TEXT, eksisterende rader står urørt med
 * NULL (vanlig prosjekt), og andre kjøring ALTER-er ikke på nytt. Negativkontroll: kolonnen mangler
 * før migrering. (Oppsett kopiert fra migreringer.koForrigeUrl.test.ts.)
 *
 * Opprinnelig: Rydd pil-kopi på telefonen (orkestrator-ordre 2026-12-05): køraden husker forrige utflatede kopi
 * (`opplastings_ko.forrige_url`). Testen starter med køen i formen før kolonnen (etter nullable-
 * ombyggingen og sheet-kolonnene), med én ventende rad, kjører de ekte migreringene (sql.js) og krever
 * at kolonnen legges til som TEXT, at den ventende raden står urørt med NULL forrige_url, og at andre
 * kjøring ikke ALTER-er på nytt. Negativkontroll: kolonnen mangler før migrering.
 */

const holder = vi.hoisted(() => ({
  db: null as unknown as {
    run: (sql: string, params?: unknown[]) => void;
    exec(sql: string): Array<{ columns: string[]; values: unknown[][] }>;
  },
  shim: null as unknown as { execSync: (sql: string) => void; [k: string]: unknown },
}));

vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
vi.mock("drizzle-orm/expo-sqlite", () => ({ drizzle: () => ({}) }));
vi.mock("expo-sqlite", () => ({ openDatabaseSync: () => holder.shim }));

import { kjorMigreringer, PROSJEKT_TYPE_KOLONNER } from "./migreringer";

function kolonneType(tabell: string, kol: string): string | undefined {
  const res = holder.db.exec(`PRAGMA table_info(${tabell})`);
  const rad = res[0]?.values.find((r) => String(r[1]) === kol);
  return rad ? String(rad[2]) : undefined;
}

beforeAll(async () => {
  const require = createRequire(import.meta.url);
  const initSqlJs = require("sql.js");
  const distDir = path.dirname(require.resolve("sql.js"));
  const SQL = await initSqlJs({ locateFile: (f: string) => path.join(distDir, f) });
  const db = new SQL.Database();
  holder.db = db;
  holder.shim = {
    execSync: (sql: string) => {
      db.run(sql);
    },
    getAllSync: (sql: string, ...params: unknown[]) => {
      const stmt = db.prepare(sql);
      if (params.length) stmt.bind(params.flat());
      const rader: Record<string, unknown>[] = [];
      while (stmt.step()) rader.push(stmt.getAsObject());
      stmt.free();
      return rader;
    },
    runSync: (sql: string, ...params: unknown[]) => {
      db.run(sql, params.length ? (params.flat() as unknown[]) : undefined);
      return { changes: db.getRowsModified(), lastInsertRowId: 0 };
    },
  };

  // Katalog-cachen slik en eksisterende telefon har den (før type-kolonnen).
  db.run(`
    CREATE TABLE prosjekt_local (
      id TEXT PRIMARY KEY NOT NULL,
      organization_id TEXT NOT NULL,
      name TEXT NOT NULL,
      project_number TEXT,
      lat REAL,
      lng REAL,
      aktiv INTEGER NOT NULL DEFAULT 1,
      sist_oppdatert INTEGER NOT NULL
    );
  `);
  db.run(`INSERT INTO prosjekt_local (id, organization_id, name, aktiv, sist_oppdatert) VALUES ('p1', 'o1', 'Skole', 1, 1234)`);
});

describe("Hjem offline: type på prosjekt_local", () => {
  it("gjelder katalog-cachen", () => {
    expect(PROSJEKT_TYPE_KOLONNER.map(([t, k]) => `${t}.${k}`)).toEqual(["prosjekt_local.type"]);
  });

  it("kolonnen mangler før migrering (negativkontroll)", () => {
    expect(kolonneType("prosjekt_local", "type")).toBeUndefined();
  });

  it("migreringen legger til TEXT-kolonnen og bevarer raden med NULL", () => {
    expect(() => kjorMigreringer()).not.toThrow();
    expect(kolonneType("prosjekt_local", "type")).toBe("TEXT");
    expect(holder.db.exec(`SELECT name, aktiv, type FROM prosjekt_local WHERE id='p1'`)[0]?.values[0]).toEqual(["Skole", 1, null]);
  });

  it("er idempotent — andre kjøring ALTER-er ikke på nytt", () => {
    const spion = vi.spyOn(holder.shim, "execSync");
    kjorMigreringer();
    const alters = spion.mock.calls.filter(([sql]) => /prosjekt_local ADD COLUMN type/i.test(String(sql)));
    spion.mockRestore();
    expect(alters).toEqual([]);
  });
});

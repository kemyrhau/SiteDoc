import { describe, it, expect, beforeAll, vi } from "vitest";
import { createRequire } from "node:module";
import * as path from "node:path";

/**
 * Reise under terskel (Kenneth 2026-12-08: «Reisen blir en egen rad med merket «Reise», men føres som
 * arbeidstid … Telefonen får et nytt felt lokalt»): `arbeid_reise_retning` på sheet_timer_local.
 * Starter med tabellen i L2-B-formen (én gammel rad), kjører de ekte migreringene (sql.js) og krever
 * TEXT-kolonnen, gammel rad urørt med NULL, og idempotens.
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

import { kjorMigreringer } from "./migreringer";

function kolonner(tabell: string): Record<string, string> {
  const res = holder.db.exec(`PRAGMA table_info(${tabell})`);
  return Object.fromEntries((res[0]?.values ?? []).map((r) => [String(r[1]), String(r[2])]));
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
  db.run(`CREATE TABLE sheet_timer_local (
    id TEXT PRIMARY KEY NOT NULL, dagsseddel_id TEXT NOT NULL, lonnsart_id TEXT NOT NULL,
    external_cost_object_id TEXT, timer REAL NOT NULL, er_reise INTEGER, reise_retning TEXT,
    sist_endret_lokalt INTEGER NOT NULL)`);
  db.run(`INSERT INTO sheet_timer_local (id, dagsseddel_id, lonnsart_id, timer, er_reise, sist_endret_lokalt)
          VALUES ('t-gammel', 's1', 'l1', 7.5, 0, 1234)`);
  kjorMigreringer();
});

describe("Reise under terskel — arbeid_reise_retning på sheet_timer_local", () => {
  it("kolonnen finnes som TEXT", () => {
    expect(kolonner("sheet_timer_local").arbeid_reise_retning).toBe("TEXT");
  });

  it("gammel rad står urørt med NULL (ingen backfill — vanlig arbeid)", () => {
    const res = holder.db.exec("SELECT arbeid_reise_retning, timer FROM sheet_timer_local WHERE id = 't-gammel'");
    expect(res[0]?.values[0]).toEqual([null, 7.5]);
  });

  it("idempotent: ny kjøring legger ikke kolonnen til to ganger og kaster ikke", () => {
    expect(() => kjorMigreringer()).not.toThrow();
    const navn = Object.keys(kolonner("sheet_timer_local")).filter((n) => n === "arbeid_reise_retning");
    expect(navn).toHaveLength(1);
  });

  it("merket kan skrives og leses («ut»/«retur»)", () => {
    holder.db.run("UPDATE sheet_timer_local SET arbeid_reise_retning = 'ut' WHERE id = 't-gammel'");
    const res = holder.db.exec("SELECT arbeid_reise_retning FROM sheet_timer_local WHERE id = 't-gammel'");
    expect(res[0]?.values[0]).toEqual(["ut"]);
  });
});

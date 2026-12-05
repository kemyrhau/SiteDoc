import { describe, it, expect, beforeAll, vi } from "vitest";
import { createRequire } from "node:module";
import * as path from "node:path";

/**
 * Slett bilde, RETUR 2 (2026-12-05): skjemakladdene får `basis_vedlegg` (vedlegg-id-ene telefonen
 * kjente). Testen starter med begge feltdata-tabellene i formen før kolonnen, med én usynket kladd
 * hver, kjører de ekte migreringene (sql.js) og krever at kolonnen legges til som TEXT, at kladden
 * står urørt (felt_verdier, er_synkronisert) med NULL basis, og at andre kjøring ikke ALTER-er på
 * nytt. Negativkontroll: kolonnen mangler før migrering.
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

import { kjorMigreringer, KLADD_BASIS_KOLONNER } from "./migreringer";

const KLADD = JSON.stringify({ f: { verdi: null, kommentar: "", vedlegg: [{ id: "A", url: "file:///a.jpg" }] } });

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

  for (const [tabell, fk] of [
    ["sjekkliste_feltdata", "sjekkliste_id"],
    ["oppgave_feltdata", "oppgave_id"],
  ] as const) {
    db.run(`
      CREATE TABLE ${tabell} (
        id TEXT PRIMARY KEY NOT NULL,
        ${fk} TEXT NOT NULL,
        felt_verdier TEXT NOT NULL,
        er_synkronisert INTEGER NOT NULL DEFAULT 0,
        sist_endret_lokalt INTEGER NOT NULL,
        sist_synkronisert INTEGER
      );
    `);
    db.run(
      `INSERT INTO ${tabell} (id, ${fk}, felt_verdier, er_synkronisert, sist_endret_lokalt) VALUES ('k1', 'd1', ?, 0, 1234)`,
      [KLADD],
    );
  }
});

const TABELLER = ["sjekkliste_feltdata", "oppgave_feltdata"] as const;

describe("Slett bilde: basis_vedlegg på skjemakladdene", () => {
  it("gjelder begge feltdata-tabellene", () => {
    expect(KLADD_BASIS_KOLONNER.map(([t, k]) => `${t}.${k}`)).toEqual([
      "sjekkliste_feltdata.basis_vedlegg",
      "oppgave_feltdata.basis_vedlegg",
    ]);
  });

  it("kolonnen mangler før migrering (negativkontroll)", () => {
    for (const t of TABELLER) expect(kolonneType(t, "basis_vedlegg")).toBeUndefined();
  });

  it("migreringen legger til TEXT-kolonnen og bevarer den usynkede kladden", () => {
    expect(() => kjorMigreringer()).not.toThrow();
    for (const t of TABELLER) {
      expect(kolonneType(t, "basis_vedlegg")).toBe("TEXT");
      expect(
        holder.db.exec(`SELECT felt_verdier, er_synkronisert, basis_vedlegg FROM ${t} WHERE id='k1'`)[0]?.values[0],
      ).toEqual([KLADD, 0, null]);
    }
  });

  it("er idempotent — andre kjøring ALTER-er ikke på nytt", () => {
    const spion = vi.spyOn(holder.shim, "execSync");
    kjorMigreringer();
    const alters = spion.mock.calls.filter(([sql]) => /ADD COLUMN basis_vedlegg/i.test(String(sql)));
    spion.mockRestore();
    expect(alters).toEqual([]);
  });
});

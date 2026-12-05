import { describe, it, expect, beforeAll, vi } from "vitest";
import { createRequire } from "node:module";
import * as path from "node:path";

/**
 * Rydd pil-kopi på telefonen (orkestrator-ordre 2026-12-05): køraden husker forrige utflatede kopi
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

import { kjorMigreringer, KO_FORRIGE_URL_KOLONNER } from "./migreringer";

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

  // Køen slik en eksisterende telefon har den (alle kolonner før forrige_url).
  db.run(`
    CREATE TABLE opplastings_ko (
      id TEXT PRIMARY KEY NOT NULL,
      sjekkliste_id TEXT,
      objekt_id TEXT NOT NULL,
      vedlegg_id TEXT NOT NULL,
      lokal_sti TEXT NOT NULL,
      filnavn TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      filstorrelse INTEGER,
      gps_lat REAL,
      gps_lng REAL,
      gps_aktivert INTEGER DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'venter',
      forsok INTEGER NOT NULL DEFAULT 0,
      server_url TEXT,
      feilmelding TEXT,
      opprettet INTEGER NOT NULL,
      oppgave_id TEXT,
      sheet_tillegg_id TEXT,
      sheet_utlegg_id TEXT
    );
  `);
  db.run(
    `INSERT INTO opplastings_ko (id, sjekkliste_id, objekt_id, vedlegg_id, lokal_sti, filnavn, mime_type, status, forsok, opprettet)
     VALUES ('r1', 'd1', 'f', 'A', 'file:///a.jpg', 'a.jpg', 'image/jpeg', 'venter', 0, 1234)`,
  );
});

describe("Rydd pil-kopi: forrige_url på opplastings_ko", () => {
  it("gjelder køtabellen", () => {
    expect(KO_FORRIGE_URL_KOLONNER.map(([t, k]) => `${t}.${k}`)).toEqual(["opplastings_ko.forrige_url"]);
  });

  it("kolonnen mangler før migrering (negativkontroll)", () => {
    expect(kolonneType("opplastings_ko", "forrige_url")).toBeUndefined();
  });

  it("migreringen legger til TEXT-kolonnen og bevarer den ventende køraden", () => {
    expect(() => kjorMigreringer()).not.toThrow();
    expect(kolonneType("opplastings_ko", "forrige_url")).toBe("TEXT");
    expect(
      holder.db.exec(`SELECT vedlegg_id, lokal_sti, status, forrige_url FROM opplastings_ko WHERE id='r1'`)[0]?.values[0],
    ).toEqual(["A", "file:///a.jpg", "venter", null]);
  });

  it("er idempotent — andre kjøring ALTER-er ikke på nytt", () => {
    const spion = vi.spyOn(holder.shim, "execSync");
    kjorMigreringer();
    const alters = spion.mock.calls.filter(([sql]) => /ADD COLUMN forrige_url/i.test(String(sql)));
    spion.mockRestore();
    expect(alters).toEqual([]);
  });
});

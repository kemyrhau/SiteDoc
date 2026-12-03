import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import { createRequire } from "node:module";
import * as path from "node:path";

/**
 * RETUR R33-T (avvik 2) mot EKTE SQLite (sql.js): Bekreft dag finner lagrede arbeidsrader
 * på datoen med effektivt prosjekt/byggeplass, og arver den førende teksten derfra.
 */
const holder = vi.hoisted(() => ({
  raw: null as unknown as { run: (sql: string, params?: unknown[]) => void; prepare: (sql: string) => {
    step(): boolean; getAsObject(): Record<string, unknown>; bind(p: unknown[]): void; free(): void;
  }; getRowsModified(): number },
  shim: null as unknown,
  drizzle: null as unknown,
}));

vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
vi.mock("expo-sqlite", () => ({ openDatabaseSync: () => holder.shim }));
vi.mock("../db/database", () => ({ erDatabaseTilgjengelig: () => true, hentDatabase: () => holder.drizzle }));

import { drizzle } from "drizzle-orm/sql-js";
import * as schema from "../db/schema";
import { kjorMigreringer } from "../db/migreringer";
import { hentLagredeArbeidsrader } from "./lagredeBeskrivelser";
import { arvetKortBeskrivelse } from "../utils/beskrivelseRegel";

const { dagsseddelLocal, sheetTimerLocal } = schema;
type Db = ReturnType<typeof drizzle<typeof schema>>;
const db = () => holder.drizzle as Db;
const lokalDb = () => holder.drizzle as Parameters<typeof hentLagredeArbeidsrader>[0];
const DATO = "2026-12-03";

beforeAll(async () => {
  const require = createRequire(import.meta.url);
  const initSqlJs = require("sql.js");
  const distDir = path.dirname(require.resolve("sql.js"));
  const SQL = await initSqlJs({ locateFile: (f: string) => path.join(distDir, f) });
  const raw = new SQL.Database();
  holder.raw = raw;
  holder.shim = {
    execSync: (sql: string) => raw.run(sql),
    getAllSync: (sql: string, ...params: unknown[]) => {
      const stmt = raw.prepare(sql);
      if (params.length) stmt.bind(params.flat());
      const rader: Record<string, unknown>[] = [];
      while (stmt.step()) rader.push(stmt.getAsObject());
      stmt.free();
      return rader;
    },
    runSync: (sql: string, ...params: unknown[]) => {
      raw.run(sql, params.length ? (params.flat() as unknown[]) : undefined);
      return { changes: raw.getRowsModified(), lastInsertRowId: 0 };
    },
  };
  kjorMigreringer();
  holder.drizzle = drizzle(raw, { schema });
});

beforeEach(() => {
  holder.raw.run("DELETE FROM dagsseddel_local; DELETE FROM sheet_timer_local;");
  db().insert(dagsseddelLocal).values({
    id: "s1", userId: "u1", organizationId: "o1", projectId: "p1", byggeplassId: "b1", aktivitetId: "a1",
    dato: DATO, status: "draft", sistEndretLokalt: 1,
  }).run();
  db().insert(dagsseddelLocal).values({
    id: "s-annen", userId: "u2", organizationId: "o1", projectId: "p1", byggeplassId: "b1", aktivitetId: "a1",
    dato: DATO, status: "draft", sistEndretLokalt: 1,
  }).run();
});

const rad = (id: string, sedel: string, over: Record<string, unknown> = {}) =>
  db().insert(sheetTimerLocal).values({
    id, dagsseddelId: sedel, projectId: null, lonnsartId: "L-normal", aktivitetId: "a1",
    timer: 2, fraTid: "07:00", tilTid: "09:00", pauseMin: 0, sistEndretLokalt: 1, ...over,
  } as typeof sheetTimerLocal.$inferInsert).run();

describe("hentLagredeArbeidsrader", () => {
  it("rad uten eget prosjekt/byggeplass får sedelens; kortet arver «Dv»", () => {
    rad("r1", "s1", { beskrivelse: "Dv" });
    const lagrede = hentLagredeArbeidsrader(lokalDb(), { userId: "u1", datoer: [DATO], reiseLonnsartId: null });
    expect(lagrede).toEqual([
      expect.objectContaining({ id: "r1", dato: DATO, projectId: "p1", byggeplassId: "b1", ecoId: null, beskrivelse: "Dv", erReise: false }),
    ]);
    const arv = arvetKortBeskrivelse([{ nokkel: "k", dato: DATO, projectId: "p1", byggeplassId: "b1" }], lagrede, () => null);
    expect(arv).toEqual({ k: "Dv" });
  });

  it("andre brukeres rader, fravær og reise tas ikke med som førende", () => {
    rad("annen", "s-annen", { beskrivelse: "Fremmed" });
    rad("fravaer", "s1", { utenProsjekt: true, beskrivelse: "Syk" });
    rad("reise", "s1", { erReise: true, beskrivelse: "Reise" });
    const lagrede = hentLagredeArbeidsrader(lokalDb(), { userId: "u1", datoer: [DATO], reiseLonnsartId: null });
    expect(lagrede.map((r) => r.id)).toEqual(["reise"]);
    expect(arvetKortBeskrivelse([{ nokkel: "k", dato: DATO, projectId: "p1", byggeplassId: "b1" }], lagrede, () => null)).toEqual({});
  });

  it("ingen datoer → ingen spørring, tom liste", () => {
    rad("r1", "s1", { beskrivelse: "Dv" });
    expect(hentLagredeArbeidsrader(lokalDb(), { userId: "u1", datoer: [], reiseLonnsartId: null })).toEqual([]);
  });
});

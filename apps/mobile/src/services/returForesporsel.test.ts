import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import { createRequire } from "node:module";
import * as path from "node:path";

/**
 * R33-B — «Be om retur» uten nett. EKTE SQLite (sql.js) + ekte migreringer; tRPC-klienten er en stubb.
 *  - migreringen legger til kolonnene + køtabellen, idempotent, gammel rad urørt (NULL);
 *  - registrering setter retur_forespurt_ved lokalt med én gang og legger ett kall i køen;
 *  - åpen forespørsel → ikke ny rad (idempotent), annen brukers dag → ingenting;
 *  - ok sletter raden; permanent avvisning sletter raden, nuller feltet og lagrer banneret;
 *  - nettfeil lar køen stå (forsøk +1) og stopper resten.
 */

const holder = vi.hoisted(() => ({
  raw: null as unknown as {
    run: (sql: string, params?: unknown[]) => void;
    exec(sql: string): Array<{ columns: string[]; values: unknown[][] }>;
    prepare: (sql: string) => { step(): boolean; getAsObject(): Record<string, unknown>; bind(p: unknown[]): void; free(): void };
    getRowsModified(): number;
  },
  shim: null as unknown,
  drizzle: null as unknown,
  uuid: 0,
}));

vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
vi.mock("expo-sqlite", () => ({ openDatabaseSync: () => holder.shim }));
vi.mock("expo-crypto", () => ({ randomUUID: () => `00000000-0000-4000-8000-${String(++holder.uuid).padStart(12, "0")}` }));
vi.mock("../db/database", () => ({ erDatabaseTilgjengelig: () => true, hentDatabase: () => holder.drizzle }));

import { drizzle } from "drizzle-orm/sql-js";
import { eq } from "drizzle-orm";
import * as schema from "../db/schema";
import { kjorMigreringer, RETUR_FORESPORSEL_KO, RETUR_FORESPORSEL_KOLONNER } from "../db/migreringer";
import {
  registrerBeOmRetur,
  sendReturForesporselKo,
  harVentendeReturForesporsel,
  lukkReturForesporselFeil,
} from "./returForesporsel";

const U = "u1";

function kolonner(tabell: string): Record<string, string> {
  const res = holder.raw.exec(`PRAGMA table_info(${tabell})`);
  return Object.fromEntries((res[0]?.values ?? []).map((r) => [String(r[1]), String(r[2])]));
}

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

function db() {
  return holder.drizzle as ReturnType<typeof drizzle<typeof schema>>;
}
function leggDag(id: string, userId = U) {
  holder.raw.run(
    `INSERT INTO dagsseddel_local (id, user_id, organization_id, project_id, aktivitet_id, dato, status, sync_status, sist_endret_lokalt)
     VALUES (?, ?, 'o1', 'p1', 'a1', '2026-12-01', 'accepted', 'synced', 1)`,
    [id, userId],
  );
}
function dag(id: string) {
  return db().select().from(schema.dagsseddelLocal).where(eq(schema.dagsseddelLocal.id, id)).get()!;
}
function ko() {
  return db().select().from(schema.returForesporselKo).all();
}

beforeEach(() => {
  holder.raw.run(`DELETE FROM dagsseddel_local; DELETE FROM ${RETUR_FORESPORSEL_KO};`);
});

function klient(oppforsel: (input: unknown) => Promise<unknown>) {
  const kall: unknown[] = [];
  const k = { timer: { dagsseddel: { beOmRetur: { mutate: async (i: unknown) => { kall.push(i); return oppforsel(i); } } } } };
  return { k: k as never, kall };
}

describe("migrering", () => {
  it("kolonnene er TEXT på dagsseddel_local og køtabellen har riktige kolonner", () => {
    const d = kolonner("dagsseddel_local");
    for (const k of RETUR_FORESPORSEL_KOLONNER) expect(d[k]).toBe("TEXT");
    expect(Object.keys(kolonner(RETUR_FORESPORSEL_KO)).sort()).toEqual(
      ["feilmelding", "forsok", "id", "kommentar", "opprettet", "sheet_id", "user_id"],
    );
  });

  it("idempotent: ny kjøring beholder radene og gammel dag står med NULL", () => {
    leggDag("gammel");
    kjorMigreringer();
    expect(dag("gammel")).toMatchObject({ returForespurtVed: null, returForesporselFeil: null });
  });
});

describe("registrerBeOmRetur", () => {
  it("setter feltet lokalt med én gang og legger ett kall i køen (kommentar trimmet)", () => {
    leggDag("d1");
    expect(registrerBeOmRetur({ userId: U, sheetId: "d1", kommentar: "  feil prosjekt  " })).toBe(true);
    expect(dag("d1").returForespurtVed).not.toBeNull();
    expect(ko()).toHaveLength(1);
    expect(ko()[0]).toMatchObject({ sheetId: "d1", kommentar: "feil prosjekt", forsok: 0 });
    expect(harVentendeReturForesporsel("d1")).toBe(true);
  });

  it("tom kommentar lagres som null", () => {
    leggDag("d1");
    registrerBeOmRetur({ userId: U, sheetId: "d1", kommentar: "   " });
    expect(ko()[0]?.kommentar).toBeNull();
  });

  it("åpen forespørsel → ingen ny rad (negativkontroll: første kall la til én)", () => {
    leggDag("d1");
    registrerBeOmRetur({ userId: U, sheetId: "d1" });
    registrerBeOmRetur({ userId: U, sheetId: "d1" });
    expect(ko()).toHaveLength(1);
  });

  it("annen brukers dag → ingenting skrives", () => {
    leggDag("d2", "annen");
    expect(registrerBeOmRetur({ userId: U, sheetId: "d2" })).toBe(false);
    expect(dag("d2").returForespurtVed).toBeNull();
    expect(ko()).toEqual([]);
    expect(harVentendeReturForesporsel("d2")).toBe(false);
  });
});

describe("sendReturForesporselKo", () => {
  it("ok sender kommentaren og sletter raden; feltet står", async () => {
    leggDag("d1");
    registrerBeOmRetur({ userId: U, sheetId: "d1", kommentar: "x" });
    const { k, kall } = klient(async () => ({ ok: true }));
    expect(await sendReturForesporselKo(k, U)).toEqual({ sendt: 1, avvist: 0, venter: 0 });
    expect(kall).toEqual([{ id: "d1", kommentar: "x" }]);
    expect(ko()).toEqual([]);
    expect(dag("d1").returForespurtVed).not.toBeNull();
  });

  it("uten kommentar sendes bare id", async () => {
    leggDag("d1");
    registrerBeOmRetur({ userId: U, sheetId: "d1" });
    const { k, kall } = klient(async () => ({ ok: true }));
    await sendReturForesporselKo(k, U);
    expect(kall).toEqual([{ id: "d1" }]);
  });

  it("permanent avvisning sletter raden, nuller feltet og lagrer banneret; lukk fjerner det", async () => {
    leggDag("d1");
    registrerBeOmRetur({ userId: U, sheetId: "d1" });
    const { k } = klient(async () => { throw Object.assign(new Error("Ikke attestert"), { data: { code: "PRECONDITION_FAILED" } }); });
    expect(await sendReturForesporselKo(k, U)).toEqual({ sendt: 0, avvist: 1, venter: 0 });
    expect(ko()).toEqual([]);
    expect(dag("d1")).toMatchObject({ returForespurtVed: null, returForesporselFeil: "Ikke attestert" });
    lukkReturForesporselFeil("d1");
    expect(dag("d1").returForesporselFeil).toBeNull();
  });

  it("alle permanente koder avvises med banner (aldri ny runde)", async () => {
    for (const code of ["CONFLICT", "NOT_FOUND", "FORBIDDEN", "BAD_REQUEST", "PRECONDITION_FAILED"]) {
      holder.raw.run(`DELETE FROM dagsseddel_local; DELETE FROM ${RETUR_FORESPORSEL_KO};`);
      leggDag("d1");
      registrerBeOmRetur({ userId: U, sheetId: "d1" });
      const { k } = klient(async () => { throw Object.assign(new Error(code), { data: { code } }); });
      expect(await sendReturForesporselKo(k, U)).toEqual({ sendt: 0, avvist: 1, venter: 0 });
      expect(ko()).toEqual([]);
      expect(dag("d1").returForesporselFeil).toBe(code);
    }
  });

  it("nettfeil lar køen stå, teller forsøk og stopper resten", async () => {
    leggDag("d1");
    leggDag("d2");
    registrerBeOmRetur({ userId: U, sheetId: "d1" });
    registrerBeOmRetur({ userId: U, sheetId: "d2" });
    const { k, kall } = klient(async () => { throw new Error("Network request failed"); });
    expect(await sendReturForesporselKo(k, U)).toEqual({ sendt: 0, avvist: 0, venter: 2 });
    expect(kall).toHaveLength(1);
    expect(ko().map((r) => r.forsok).sort()).toEqual([0, 1]);
    expect(dag("d1").returForespurtVed).not.toBeNull();
  });

  it("sender bare egen brukers kø", async () => {
    leggDag("d1");
    registrerBeOmRetur({ userId: U, sheetId: "d1" });
    const { k, kall } = klient(async () => ({ ok: true }));
    expect(await sendReturForesporselKo(k, "annen")).toEqual({ sendt: 0, avvist: 0, venter: 0 });
    expect(kall).toEqual([]);
    expect(ko()).toHaveLength(1);
  });
});

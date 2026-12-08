import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import { createRequire } from "node:module";
import * as path from "node:path";

/**
 * RETUR 3 VILKÅR 3 runde 8 (KOD 2026-11-28: «samme regel på telefonen»): `lesReiserLokalt`
 * mot EKTE SQLite (sql.js), samme harness som `bekreftDagKortId.test.ts`.
 *  - Dagskort-modus: kontorreisen i eget kort (uten byggeplass) i samme prosjekt følger med;
 *    reise ut bare under første timerad, hjem under siste.
 *  - Prosjektkort-modus: bare reisene i timeradens kort.
 */

const holder = vi.hoisted(() => ({
  raw: null as unknown as {
    run: (sql: string, params?: unknown[]) => void;
    prepare: (sql: string) => {
      step(): boolean;
      getAsObject(): Record<string, unknown>;
      bind(p: unknown[]): void;
      free(): void;
    };
    getRowsModified(): number;
  },
  shim: null as unknown,
  drizzle: null as unknown,
  modus: "dagskort" as "dagskort" | "prosjektkort",
}));

vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
vi.mock("expo-sqlite", () => ({ openDatabaseSync: () => holder.shim }));
vi.mock("../db/database", () => ({
  erDatabaseTilgjengelig: () => true,
  hentDatabase: () => holder.drizzle,
}));
vi.mock("./organizationSettingKatalog", () => ({
  lesTimerModusLokalt: () => holder.modus,
}));

import { drizzle } from "drizzle-orm/sql-js";
import * as schema from "../db/schema";
import { kjorMigreringer } from "../db/migreringer";
import { lesReiserLokalt } from "./delOppReiserLokalt";
import type { TimerRad } from "../types/timer-detalj";

const { dagsseddelLocal, sheetTimerLocal } = schema;
type Db = ReturnType<typeof drizzle<typeof schema>>;
const db = () => holder.drizzle as Db;
const lokalDb = () => holder.drizzle as Parameters<typeof lesReiserLokalt>[0];

const SEDEL = "sedel1";
const KORT_BYGG = "kort-bygg";
const KORT_KONTOR = "kort-kontor";

function rad(over: Partial<TimerRad> & { id: string }): TimerRad {
  db()
    .insert(sheetTimerLocal)
    .values({
      dagsseddelId: SEDEL,
      projectId: "p1",
      lonnsartId: "L-normal",
      aktivitetId: "a1",
      timer: 1,
      sistEndretLokalt: 1,
      ...over,
    })
    .run();
  return db().select().from(sheetTimerLocal).all().find((r) => r.id === over.id)!;
}

/** Timerad 07–15 på byggeplass b1; reise ut og hjem fra kontoret uten byggeplass i eget kort. */
function oppsett() {
  const r1 = rad({ id: "r1", fraTid: "07:00", tilTid: "15:00", timer: 8, byggeplassId: "b1", kortId: KORT_BYGG });
  const reise = (id: string, retning: "ut" | "retur", fra: string, til: string, kortId: string, projectId = "p1") =>
    rad({ id, erReise: true, reiseRetning: retning, fraTid: fra, tilTid: til, byggeplassId: null, kortId, projectId });
  reise("ut", "ut", "06:20", "07:00", KORT_KONTOR);
  reise("hjem", "retur", "15:00", "15:40", KORT_KONTOR);
  reise("annet", "ut", "05:00", "05:30", "kort-p2", "p2");
  return r1;
}

const ider = (rader: TimerRad[]) => rader.map((r) => r.id);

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
  holder.modus = "dagskort";
  db().delete(sheetTimerLocal).run();
  db().delete(dagsseddelLocal).run();
  db()
    .insert(dagsseddelLocal)
    .values({
      id: SEDEL, userId: "u1", organizationId: "org1", projectId: "p1", aktivitetId: "a1",
      dato: "2026-12-17", sistEndretLokalt: 1,
    })
    .run();
});

describe("lesReiserLokalt — dagskort-modus: reisene velges på prosjekt (testfunn steg 2)", () => {
  it("kontorreisen i eget kort i samme prosjekt følger med; reise i annet prosjekt gjør ikke", () => {
    const r1 = oppsett();
    expect(ider(lesReiserLokalt(lokalDb(), r1))).toEqual(["ut", "hjem"]);
  });

  it("to timerader: reise ut bare under den første, hjem bare under den siste", () => {
    const r1 = rad({ id: "r1", fraTid: "07:00", tilTid: "11:00", timer: 4, byggeplassId: "b1", kortId: KORT_BYGG });
    const r2 = rad({ id: "r2", fraTid: "12:00", tilTid: "15:00", timer: 3, byggeplassId: "b1", kortId: KORT_BYGG });
    rad({ id: "ut", erReise: true, reiseRetning: "ut", fraTid: "06:20", tilTid: "07:00", kortId: KORT_KONTOR });
    rad({ id: "hjem", erReise: true, reiseRetning: "retur", fraTid: "15:00", tilTid: "15:40", kortId: KORT_KONTOR });
    expect(ider(lesReiserLokalt(lokalDb(), r1))).toEqual(["ut"]);
    expect(ider(lesReiserLokalt(lokalDb(), r2))).toEqual(["hjem"]);
  });

  it("en reiserad har ingen reiser som følger med", () => {
    oppsett();
    const ut = db().select().from(sheetTimerLocal).all().find((r) => r.id === "ut")!;
    expect(lesReiserLokalt(lokalDb(), ut)).toEqual([]);
  });
});

describe("lesReiserLokalt — prosjektkort-modus: bare reiser i timeradens kort (uendret)", () => {
  it("kontorreisen i et annet kort følger ikke med; reisen i samme kort gjør", () => {
    holder.modus = "prosjektkort";
    const r1 = oppsett();
    rad({ id: "i-kortet", erReise: true, reiseRetning: "retur", fraTid: "15:00", tilTid: "15:20", kortId: KORT_BYGG, byggeplassId: "b1" });
    expect(ider(lesReiserLokalt(lokalDb(), r1))).toEqual(["i-kortet"]);
  });
});

// Reise under terskel (Kenneth 2026-12-08): «Reisen blir en egen rad med merket «Reise», men føres som
// arbeidstid … Telefonen får et nytt felt lokalt.» Arbeidstid-reisen følger timeraden som reise.
describe("lesReiserLokalt — arbeidstid-reise (arbeidReiseRetning)", () => {
  it("🔴 dagskort: arbeidstid-reise ut 07:00–07:04 følger jobben 07:04–15:00, og er ikke selv jobben", () => {
    const jobb = rad({ id: "jobb", fraTid: "07:04", tilTid: "15:00", timer: 7.43, kortId: KORT_BYGG });
    rad({ id: "ar-ut", erReise: false, arbeidReiseRetning: "ut", fraTid: "07:00", tilTid: "07:04", timer: 0.07, kortId: KORT_BYGG });
    expect(ider(lesReiserLokalt(lokalDb(), jobb))).toEqual(["ar-ut"]);
    const ar = db().select().from(sheetTimerLocal).all().find((r) => r.id === "ar-ut")!;
    expect(lesReiserLokalt(lokalDb(), ar)).toEqual([]);
  });

  it("🔴 prosjektkort: arbeidstid-reisen i samme kort følger med", () => {
    holder.modus = "prosjektkort";
    const jobb = rad({ id: "jobb", fraTid: "07:00", tilTid: "14:56", timer: 7.43, kortId: KORT_BYGG });
    rad({ id: "ar-hjem", erReise: false, arbeidReiseRetning: "retur", fraTid: "14:56", tilTid: "15:00", timer: 0.07, kortId: KORT_BYGG });
    expect(ider(lesReiserLokalt(lokalDb(), jobb))).toEqual(["ar-hjem"]);
  });

  it("negativkontroll: vanlig timerad uten merke følger ikke med", () => {
    const jobb = rad({ id: "jobb", fraTid: "07:00", tilTid: "11:00", timer: 4, kortId: KORT_BYGG });
    rad({ id: "jobb2", fraTid: "11:00", tilTid: "15:00", timer: 4, kortId: KORT_BYGG });
    expect(lesReiserLokalt(lokalDb(), jobb)).toEqual([]);
  });
});

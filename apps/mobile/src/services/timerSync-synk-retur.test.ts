import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import { createRequire } from "node:module";
import * as path from "node:path";

/**
 * HARNESS kopiert fra timerSync-tillegg-utlegg-kort.test.ts — T6 (tillegg-utlegg-prosjektkort-spec.md § 9) — byggeplass og underprosjekt på
 * tillegg/utlegg gjennom en sync-runde, med den EKTE `syncTimer` mot EKTE SQLite
 * (sql.js), samme harness som `timerSync-lag2-spor.test.ts`.
 *
 *  A — push-payloaden bærer `byggeplassId`/`externalCostObjectId` på tillegg og utlegg.
 *  B — NY server ekko-er feltene i pull → lokale rader får dem.
 *  C — GAMMEL server utelater feltene (mangler ≠ null) → lokale rader BEHOLDER sine
 *      verdier, og pullen krasjer ikke (ny klient mot gammel server).
 *  D — NY server sier eksplisitt null → lokale felt nulles (server er fasit).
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
}));

vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
vi.mock("expo-sqlite", () => ({ openDatabaseSync: () => holder.shim }));
vi.mock("../db/database", () => ({
  erDatabaseTilgjengelig: () => true,
  hentDatabase: () => holder.drizzle,
}));
vi.mock("../lib/i18n", () => ({ default: { t: (k: string) => k } }));

import { drizzle } from "drizzle-orm/sql-js";
import { eq } from "drizzle-orm";
import * as schema from "../db/schema";
import { kjorMigreringer } from "../db/migreringer";
import { statusForFastlaastSending, syncTimer } from "./timerSync";
import { utenProsjektTittelNokkel } from "../utils/dagskortFravaer";

type Db = ReturnType<typeof drizzle<typeof schema>>;
function db(): Db {
  return holder.drizzle as Db;
}


/**
 * Synk-retur simulator (orkestrator 2026-12-06, @ 28774b81). Den EKTE `syncTimer` mot EKTE SQLite.
 *  (b) Veien raden faktisk kom ned: synket sedel med lokal id = clientUuid, delta-pull
 *      (`hentEndringerSiden`) → rad-erstatningen. Målt i simulatoren: `sist_endret_lokalt` = pullens
 *      stempel, sedel `synced`. Lokaltest-API-et kjørte kode fra 03:19 (før rettingen) → feltet manglet.
 *  (2) Toppboksens tittel følger raden: «Uten prosjekt» med feltet, «Fravær» uten.
 *  (3) Fastlåst «sendt + avvist» rettes fra serverens status, uten å røre radene.
 */
const { dagsseddelLocal, sheetTimerLocal } = schema;

const SEDEL = {
  id: "server-sedel",
  clientUuid: "sheet-1",
  userId: "u1",
  organizationId: "o1",
  projectId: null,
  aktivitetId: "a1",
  avdelingId: null,
  byggeplassId: null,
  dato: "2026-11-29",
  startAt: null,
  endAt: null,
  pauseMin: 0,
  sluttTidKilde: "bruker",
  status: "draft",
  beskrivelse: null,
  lederKommentar: null,
  attestertVed: null,
  updatedAt: "2026-12-06T14:32:23.000Z",
  tillegg: [],
  maskiner: [],
  utlegg: [],
};

function reise(over: Record<string, unknown> = {}) {
  return {
    id: "rad-kurs",
    projectId: null,
    utenProsjekt: true,
    updatedAt: "2026-12-06T13:31:01.540Z",
    byggeplassId: null,
    lonnsartId: "l-reise",
    aktivitetId: null,
    externalCostObjectId: null,
    vehicleId: null,
    timer: 2,
    fraTid: null,
    tilTid: null,
    beskrivelse: "Kurs",
    pauseMin: 0,
    erReise: true,
    reiseKilde: "manuell",
    kortId: null,
    attestertStatus: "pending",
    korrigertAv: null,
    ...over,
  };
}

const hentMedIdKall: string[] = [];
function lagKlient(opts: {
  sedler?: unknown[];
  hentMedId?: (id: string) => Promise<unknown>;
}) {
  return {
    timer: {
      dagsseddel: {
        syncBatch: { mutate: async () => ({ resultater: [] }) },
        hentEndringerSiden: {
          query: async () => ({
            serverTid: "2026-12-06T14:32:24.000Z",
            slettevindu: { fraDato: "2026-01-01", tilDato: null as string | null },
            levendeSedler: [{ id: "server-sedel", clientUuid: "sheet-1" }],
            sedler: opts.sedler ?? [],
          }),
        },
        hentMedId: {
          query: async ({ id }: { id: string }) => {
            hentMedIdKall.push(id);
            if (!opts.hentMedId) throw new Error("uventet hentMedId");
            return opts.hentMedId(id);
          },
        },
      },
    },
  } as unknown as Parameters<typeof syncTimer>[0];
}

function seedSedel(over: Record<string, unknown> = {}) {
  db()
    .insert(dagsseddelLocal)
    .values({
      id: "sheet-1",
      userId: "u1",
      organizationId: "o1",
      projectId: "",
      aktivitetId: "a1",
      dato: "2026-11-29",
      status: "draft",
      syncStatus: "synced",
      sistEndretLokalt: 1000,
      sistSynkronisert: 1000,
      ...over,
    })
    .run();
}
function lokalRad() {
  return db().select().from(sheetTimerLocal).where(eq(sheetTimerLocal.id, "rad-kurs")).all()[0]!;
}
function lokalSedel() {
  return db().select().from(dagsseddelLocal).where(eq(dagsseddelLocal.id, "sheet-1")).all()[0]!;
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


beforeEach(() => {
  hentMedIdKall.length = 0;
  holder.raw.run(
    "DELETE FROM dagsseddel_local; DELETE FROM sheet_timer_local; DELETE FROM sheet_tillegg_local; DELETE FROM sheet_utlegg_local; DELETE FROM slettede_rader_local;",
  );
});

describe("(b) reise uten prosjekt over delta-pullen (veien simulatoren brukte)", () => {
  it("serveren sender utenProsjekt → lokal rad uten prosjekt, toppboksen «Uten prosjekt»", async () => {
    seedSedel();
    await syncTimer(lagKlient({ sedler: [{ ...SEDEL, timer: [reise()] }] }), "u1");
    const rad = lokalRad();
    expect(rad.beskrivelse).toBe("Kurs");
    expect(rad.utenProsjekt).toBe(true);
    expect(rad.projectId).toBeNull();
    expect(utenProsjektTittelNokkel([rad], [])).toBe("timer.detalj.utenProsjekt");
  });
  it("negativkontroll (gjenskaper simulatoren): server uten feltet → ''/0 og «Fravær»", async () => {
    seedSedel();
    const r = reise();
    delete (r as Record<string, unknown>).utenProsjekt;
    await syncTimer(lagKlient({ sedler: [{ ...SEDEL, timer: [r] }] }), "u1");
    const rad = lokalRad();
    expect(rad.beskrivelse).toBe("Kurs");
    expect(rad.utenProsjekt).toBe(false);
    expect(rad.projectId).toBe("");
    expect(utenProsjektTittelNokkel([rad], [])).toBe("timer.fravaerKort.tittel");
  });
});

describe("(3) fastlåst «sendt + avvist» tar serverens kladd", () => {
  const FEIL = "En rad mangler prosjekt — velg prosjekt på hver rad før innsending";
  function seedFastlaast() {
    seedSedel({ status: "sent", syncStatus: "avvist", feilmelding: FEIL });
    db()
      .insert(sheetTimerLocal)
      .values({ id: "rad-kurs", dagsseddelId: "sheet-1", projectId: "", lonnsartId: "l1", aktivitetId: "a1", timer: 3, beskrivelse: "lokal endring", sistEndretLokalt: 5000 })
      .run();
  }
  it("serveren har kladd (ikke i delta-pullen) → dagen blir kladd; rader, avvist og feilmelding står", async () => {
    seedFastlaast();
    await syncTimer(lagKlient({ hentMedId: async () => ({ id: "server-sedel", status: "draft" }) }), "u1");
    expect(hentMedIdKall).toEqual(["sheet-1"]);
    const s = lokalSedel();
    expect(s.status).toBe("draft");
    expect(s.syncStatus).toBe("avvist");
    expect(s.feilmelding).toBe(FEIL);
    expect(lokalRad()).toMatchObject({ timer: 3, beskrivelse: "lokal endring", sistEndretLokalt: 5000 });
  });
  it("serveren har ikke dagen (NOT_FOUND) → kladd", async () => {
    seedFastlaast();
    await syncTimer(
      lagKlient({ hentMedId: async () => { throw Object.assign(new Error("x"), { data: { code: "NOT_FOUND" } }); } }),
      "u1",
    );
    expect(lokalSedel().status).toBe("draft");
  });
  it("negativkontroll: serveren har «sendt», eller nettfeil → urørt", async () => {
    seedFastlaast();
    await syncTimer(lagKlient({ hentMedId: async () => ({ status: "sent" }) }), "u1");
    expect(lokalSedel().status).toBe("sent");
    await syncTimer(lagKlient({ hentMedId: async () => { throw new Error("nett"); } }), "u1");
    expect(lokalSedel().status).toBe("sent");
  });
  it("negativkontroll: sendt + synket spørres ikke", async () => {
    seedSedel({ status: "sent", syncStatus: "synced" });
    await syncTimer(lagKlient({}), "u1");
    expect(hentMedIdKall).toEqual([]);
    expect(lokalSedel().status).toBe("sent");
  });
  it("statusForFastlaastSending: bare avvist + sendt flyttes", () => {
    expect(statusForFastlaastSending({ status: "sent", syncStatus: "avvist" }, "draft")).toBe("draft");
    expect(statusForFastlaastSending({ status: "sent", syncStatus: "avvist" }, "returned")).toBe("returned");
    expect(statusForFastlaastSending({ status: "sent", syncStatus: "pending" }, "draft")).toBeNull();
    expect(statusForFastlaastSending({ status: "draft", syncStatus: "avvist" }, "draft")).toBeNull();
    expect(statusForFastlaastSending({ status: "sent", syncStatus: "avvist" }, undefined)).toBeNull();
  });
});

import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import { createRequire } from "node:module";
import * as path from "node:path";

/**
 * LAG 2 (L2-B) gate-test (c) — rød-først mot EKTE SQLite (sql.js/WASM), samme
 * harness-prinsipp som `timerSync.test.ts`: `anvendDagsforslag` skriver reise-
 * sporet på sheet_timer_local og norm-sporet på dagsseddel_local. Uten
 * leveransens insert-endringer står kolonnene null → testen feiler.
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
vi.mock("expo-crypto", () => ({ randomUUID: () => `uuid-${teller++}` }));
vi.mock("../db/database", () => ({
  erDatabaseTilgjengelig: () => true,
  hentDatabase: () => holder.drizzle,
}));

import { drizzle } from "drizzle-orm/sql-js";
import { eq } from "drizzle-orm";
import * as schema from "../db/schema";
import { kjorMigreringer } from "../db/migreringer";
import { anvendDagsforslag } from "./dagsforslagAnvend";
import { avgjorSluttDagHandling } from "./dagsforslag";
import type { Dagsforslag } from "./dagsforslag";
import type { ReiseRegelSnapshot, NormSnapshot } from "@sitedoc/shared";

let teller = 0;
const { dagsseddelLocal, sheetTimerLocal } = schema;
type Db = ReturnType<typeof drizzle<typeof schema>>;
function db(): Db {
  return holder.drizzle as Db;
}
// sql.js-drizzle er strukturelt ulik ExpoSQLite-drizzle (anvend-param) men
// identisk i praksis for harnessen — cast via unknown, som i timerSync.test.ts.
function anvendDb(): Parameters<typeof anvendDagsforslag>[0] {
  return holder.drizzle as Parameters<typeof anvendDagsforslag>[0];
}

const REGEL: ReiseRegelSnapshot = {
  enhet: "minutter",
  terskelMin: 30,
  terskelM: null,
  underType: "arbeidstid",
  overType: "reisetid",
  kategori: "reisetid",
  grensepunktTreff: false,
};
const NORM: NormSnapshot = {
  dagsnorm: 8,
  normKilde: "fast",
  dato: "2026-07-01",
  hentetAt: "2026-07-01T04:00:00.000Z",
};

/** Ett-dags forslag: én arbeidsrad + én reise-rad (ut, matrise). */
function forslag(): Dagsforslag {
  return {
    prosjektId: "p1",
    aktivitetId: "a1",
    kappet: false,
    prosjektUkjent: false,
    reiseAarsak: null,
    destinasjonAarsak: null,
    normStatus: "server",
    datoer: [
      {
        dato: "2026-07-01",
        erStartSegment: true,
        segmentStartIso: "2026-07-01T05:00:00",
        segmentSluttIso: "2026-07-01T15:00:00",
        blokkert: false,
        eksisterendeStatus: null,
        erNy: true,
        harEksisterendeRader: false,
        byggeplassId: "b1",
        pauseMin: 30,
        deltVedMidnatt: false,
        sluttTidKilde: "bruker",
        normStatus: "server",
        normSnapshot: NORM,
        vekForOverlapp: [],
        raderDroppetUtenLonnsart: 0,
        rader: [
          {
            projectId: "p1",
            lonnsartId: "L-normal",
            aktivitetId: "a1",
            timer: 7.5,
            fraTid: "07:00",
            tilTid: "15:00",
            pauseMin: 30,
            erReise: false,
            reiseRetning: null,
            reiseOppmotestedId: null,
            byggeplassId: null,
            reiseKjoretidMin: null,
            reiseAvstandM: null,
            reiseKilde: null,
            reiseRegel: null,
            tidKilde: null,
          },
          {
            projectId: "p1",
            lonnsartId: "L-reise",
            aktivitetId: "a1",
            timer: 2,
            fraTid: "05:00",
            tilTid: "07:00",
            pauseMin: 0,
            erReise: true,
            reiseRetning: "ut",
            reiseOppmotestedId: "o1",
            byggeplassId: "b1",
            reiseKjoretidMin: 120,
            reiseAvstandM: 50000,
            reiseKilde: "matrise",
            reiseRegel: REGEL,
            tidKilde: "utledet",
          },
        ],
      },
    ],
  };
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
  teller = 0;
  holder.raw.run("DELETE FROM dagsseddel_local; DELETE FROM sheet_timer_local;");
});

describe("anvendDagsforslag — L2-B skriver sporet (gate c)", () => {
  it("🔴 (c) reise-raden lagres MED alle etappe-felt + V8-vindu i sheet_timer_local", () => {
    const resultat = anvendDagsforslag(anvendDb(), forslag(), {
      userId: "u1",
      erAnsatt: null,
      orgId: "o1",
      nyId: () => `rad-${teller++}`,
      naa: () => 1000,
    });
    expect(resultat.startSheetId).not.toBeNull();

    const rader = db()
      .select()
      .from(sheetTimerLocal)
      .where(eq(sheetTimerLocal.dagsseddelId, resultat.startSheetId!))
      .all();
    expect(rader).toHaveLength(2);

    const reise = rader.find((r) => r.erReise === true);
    expect(reise).toBeDefined();
    // Rød uten anvend-endringen: disse kolonnene sto null.
    expect(reise!.reiseRetning).toBe("ut");
    expect(reise!.reiseKilde).toBe("matrise");
    expect(reise!.reiseOppmotestedId).toBe("o1");
    expect(reise!.byggeplassId).toBe("b1");
    expect(reise!.reiseKjoretidMin).toBe(120);
    expect(reise!.reiseAvstandM).toBe(50000);
    expect(reise!.tidKilde).toBe("utledet");
    expect(reise!.fraTid).toBe("05:00");
    expect(reise!.tilTid).toBe("07:00");
    // reiseRegel lagres som JSON-streng → parses til snapshotet.
    expect(reise!.reiseRegel).not.toBeNull();
    expect(JSON.parse(reise!.reiseRegel!)).toMatchObject({ kategori: "reisetid" });

    const arbeid = rader.find((r) => r.erReise === false);
    expect(arbeid).toBeDefined();
    expect(arbeid!.reiseKilde).toBeNull();
    expect(arbeid!.tidKilde).toBeNull();
  });

  it("🔴 (c) sedelen lagres med normStatus + normSnapshot (B5)", () => {
    const resultat = anvendDagsforslag(anvendDb(), forslag(), {
      userId: "u1",
      erAnsatt: null,
      orgId: "o1",
      nyId: () => `rad-${teller++}`,
      naa: () => 1000,
    });
    const sedel = db()
      .select()
      .from(dagsseddelLocal)
      .where(eq(dagsseddelLocal.id, resultat.startSheetId!))
      .all()[0];
    expect(sedel!.normStatus).toBe("server");
    expect(sedel!.normSnapshot).not.toBeNull();
    expect(JSON.parse(sedel!.normSnapshot!)).toMatchObject({
      dagsnorm: 8,
      normKilde: "fast",
    });
  });
});

describe("anvendDagsforslag — reise under terskel (Kenneth 2026-12-08)", () => {
  // «Reisen blir en egen rad med merket «Reise», men føres som arbeidstid … Telefonen får et nytt felt lokalt.»
  it("🔴 arbeidstid-reisen skrives med arbeidReiseRetning; jobben og reisetid uten merke", () => {
    const f = forslag();
    const [jobb, reise] = f.datoer[0]!.rader;
    f.datoer[0]!.rader = [
      { ...jobb!, fraTid: "07:04", timer: 7.43 },
      {
        ...reise!,
        lonnsartId: "L-normal",
        timer: 0.07,
        fraTid: "07:00",
        tilTid: "07:04",
        erReise: false,
        reiseRetning: null,
        reiseOppmotestedId: null,
        reiseKjoretidMin: null,
        reiseAvstandM: null,
        reiseKilde: "manuell",
        reiseRegel: null,
        tidKilde: "manuell",
        arbeidReiseRetning: "ut",
      },
    ];
    const resultat = anvendDagsforslag(anvendDb(), f, {
      userId: "u1",
      erAnsatt: null,
      orgId: "o1",
      nyId: () => `rad-${teller++}`,
      naa: () => 1000,
    });
    const rader = db()
      .select()
      .from(sheetTimerLocal)
      .where(eq(sheetTimerLocal.dagsseddelId, resultat.startSheetId!))
      .all();
    expect(rader.find((r) => r.fraTid === "07:00")!.arbeidReiseRetning).toBe("ut");
    expect(rader.find((r) => r.fraTid === "07:04")!.arbeidReiseRetning).toBeNull();
  });

  it("negativkontroll: reisetid-rad (erReise) får aldri merket", () => {
    anvendDagsforslag(anvendDb(), forslag(), {
      userId: "u1",
      erAnsatt: null,
      orgId: "o1",
      nyId: () => `rad-${teller++}`,
      naa: () => 1000,
    });
    const rader = db().select().from(sheetTimerLocal).all();
    expect(rader.every((r) => r.arbeidReiseRetning == null)).toBe(true);
  });
});

describe("anvendDagsforslag — ikke ansatt / mangler lønnsart (ordre 2026-11-04 (8))", () => {
  function ctx(erAnsatt: boolean | null) {
    return {
      userId: "u1",
      erAnsatt,
      orgId: "o1",
      nyId: () => `rad-${teller++}`,
      naa: () => 1000,
    };
  }

  it("🔴 (a) erAnsatt=false: ingen sedel skrives, utfall ikkeAnsatt", () => {
    const resultat = anvendDagsforslag(anvendDb(), forslag(), ctx(false));
    expect(resultat).toMatchObject({ startSheetId: null, ikkeAnsatt: true, ingenRader: true });
    expect(db().select().from(dagsseddelLocal).all()).toHaveLength(0);
    expect(db().select().from(sheetTimerLocal).all()).toHaveLength(0);
    expect(avgjorSluttDagHandling(resultat).type).toBe("ikkeAnsatt");
  });

  it("(d) erAnsatt=null (ukjent): sedelen skrives som før", () => {
    const resultat = anvendDagsforslag(anvendDb(), forslag(), ctx(null));
    expect(resultat.ikkeAnsatt).toBe(false);
    expect(resultat.startSheetId).not.toBeNull();
    expect(db().select().from(dagsseddelLocal).all()).toHaveLength(1);
  });

  it("🔴 (b) alle arbeidsrader droppet for manglende lønnsart → manglerLonnsart, sedelen finnes", () => {
    const f = forslag();
    f.datoer[0].rader = [];
    f.datoer[0].raderDroppetUtenLonnsart = 1;
    const resultat = anvendDagsforslag(anvendDb(), f, ctx(true));
    expect(resultat).toMatchObject({ ingenRader: true, manglerLonnsart: true });
    expect(avgjorSluttDagHandling(resultat)).toEqual({
      type: "manglerLonnsart",
      sheetId: resultat.startSheetId,
    });
  });
});

describe("anvendDagsforslag — hode-pause følger radene (ORDRE 34 pkt 3)", () => {
  const ctx = {
    userId: "u1",
    erAnsatt: null,
    orgId: "o1",
    nyId: () => `rad-${teller++}`,
    naa: () => 1000,
  };

  it("🔴 append på eksisterende draft med hode-pause 0 → hodet = Σ rad-pause (30)", () => {
    const forste = anvendDagsforslag(anvendDb(), forslag(), ctx);
    const sheetId = forste.startSheetId!;
    // Eksisterende sedel uten rader og med feil hode (0) — slik feltdataene så ut.
    holder.raw.run("DELETE FROM sheet_timer_local;");
    db().update(dagsseddelLocal).set({ pauseMin: 0 }).where(eq(dagsseddelLocal.id, sheetId)).run();

    const f = forslag();
    f.datoer[0].erNy = false;
    const andre = anvendDagsforslag(anvendDb(), f, ctx);
    expect(andre.startSheetId).toBe(sheetId);

    const sedel = db().select().from(dagsseddelLocal).where(eq(dagsseddelLocal.id, sheetId)).all()[0];
    expect(sedel!.pauseMin).toBe(30);
    expect(sedel!.syncStatus).toBe("pending");
  });
});

// ORDRE 2026-12-08 «mobil lagrer dagens start som web»: FASIT Kenneth 07.12 «… alt inne i rammen».
// Målt: web lagrer daily_sheets 07:00–15:00 når tur 07:00–07:04 ligger i rammen (Per 08.12); telefonen
// lagret 07:04/07:05 (Ola 12.12/13.12) — segmentets start = arbeidets start.
describe("anvendDagsforslag — sedelens ramme tar med reisen inne i rammen", () => {
  const lokal = (hhmm: string) => new Date(`2026-07-01T${hhmm}:00`).toISOString();
  function medRammeReise(f: Dagsforslag, ut: boolean, retur: boolean): Dagsforslag {
    const d = f.datoer[0]!;
    const [jobb, reise] = d.rader;
    const arbeidReise = (fraTid: string, tilTid: string, retning: "ut" | "retur") => ({
      ...reise!,
      lonnsartId: "L-normal",
      timer: 0.07,
      fraTid,
      tilTid,
      erReise: false,
      reiseRetning: null,
      reiseOppmotestedId: null,
      reiseKjoretidMin: null,
      reiseAvstandM: null,
      reiseKilde: "manuell" as const,
      reiseRegel: null,
      tidKilde: "manuell" as const,
      arbeidReiseRetning: retning,
    });
    d.segmentStartIso = lokal(ut ? "07:04" : "07:00");
    d.segmentSluttIso = lokal(retur ? "14:56" : "15:00");
    d.rader = [
      { ...jobb!, fraTid: ut ? "07:04" : "07:00", tilTid: retur ? "14:56" : "15:00", timer: 7.36 },
      ...(ut ? [arbeidReise("07:00", "07:04", "ut")] : []),
      ...(retur ? [arbeidReise("14:56", "15:00", "retur")] : []),
    ];
    return f;
  }
  const ctx = () => ({ userId: "u1", erAnsatt: null, orgId: "o1", nyId: () => `rad-${teller++}`, naa: () => 1000 });
  const sedel = (id: string) => db().select().from(dagsseddelLocal).where(eq(dagsseddelLocal.id, id)).all()[0]!;

  it("🔴 ny sedel: tur 07:00–07:04 og retur 14:56–15:00 inne i rammen → start 07:00, slutt 15:00", () => {
    const r = anvendDagsforslag(anvendDb(), medRammeReise(forslag(), true, true), ctx());
    expect(sedel(r.startSheetId!).startAt).toBe(lokal("07:00"));
    expect(sedel(r.startSheetId!).endAt).toBe(lokal("15:00"));
  });

  it("🔴 eksisterende sedel (append): vinduet utvides til reisen inne i rammen", () => {
    const f1 = forslag();
    f1.datoer[0]!.segmentStartIso = lokal("07:04");
    f1.datoer[0]!.segmentSluttIso = lokal("15:00");
    f1.datoer[0]!.rader = [{ ...f1.datoer[0]!.rader[0]!, fraTid: "07:04", tilTid: "15:00" }];
    const id = anvendDagsforslag(anvendDb(), f1, ctx()).startSheetId!;
    expect(sedel(id).startAt).toBe(lokal("07:04"));
    const f2 = medRammeReise(forslag(), true, false);
    f2.datoer[0]!.rader = f2.datoer[0]!.rader.filter((r) => r.arbeidReiseRetning === "ut");
    f2.datoer[0]!.erNy = false;
    anvendDagsforslag(anvendDb(), f2, ctx());
    expect(sedel(id).startAt).toBe(lokal("07:00"));
  });

  it("negativkontroll: reisetid-rad (erReise) før arbeidet flytter ikke rammen", () => {
    const f = forslag();
    f.datoer[0]!.segmentStartIso = lokal("07:00");
    f.datoer[0]!.segmentSluttIso = lokal("15:00");
    const [jobb, reise] = f.datoer[0]!.rader;
    // RETUR V1 (Kontrollør): reisetid-raden bærer også merket — bare `erReise`-vakten holder den ute.
    f.datoer[0]!.rader = [jobb!, { ...reise!, fraTid: "06:20", tilTid: "07:00", arbeidReiseRetning: "ut" }];
    const r = anvendDagsforslag(anvendDb(), f, ctx());
    expect(reise!.erReise).toBe(true);
    expect(sedel(r.startSheetId!).startAt).toBe(lokal("07:00"));
  });

  it("låser dagens atferd: vanlig arbeidsrad utenfor segmentet flytter ikke rammen (som web — rammen står)", () => {
    const f = forslag();
    f.datoer[0]!.segmentStartIso = lokal("07:00");
    f.datoer[0]!.segmentSluttIso = lokal("15:00");
    const [jobb] = f.datoer[0]!.rader;
    f.datoer[0]!.rader = [{ ...jobb!, fraTid: "06:30", tilTid: "15:30" }];
    const r = anvendDagsforslag(anvendDb(), f, ctx());
    expect(sedel(r.startSheetId!).startAt).toBe(lokal("07:00"));
    expect(sedel(r.startSheetId!).endAt).toBe(lokal("15:00"));
  });

  it("over midnatt: arbeidstid-reise 23:56–00:04 flytter ikke rammen", () => {
    const f = medRammeReise(forslag(), false, false);
    const [jobb] = f.datoer[0]!.rader;
    f.datoer[0]!.segmentStartIso = lokal("15:00");
    f.datoer[0]!.segmentSluttIso = lokal("23:56");
    f.datoer[0]!.rader = [
      { ...jobb!, fraTid: "15:00", tilTid: "23:56", timer: 8.43 },
      { ...medRammeReise(forslag(), false, true).datoer[0]!.rader[1]!, fraTid: "23:56", tilTid: "00:04" },
    ];
    const r = anvendDagsforslag(anvendDb(), f, ctx());
    expect(sedel(r.startSheetId!).startAt).toBe(lokal("15:00"));
    expect(sedel(r.startSheetId!).endAt).toBe(lokal("23:56"));
  });
});

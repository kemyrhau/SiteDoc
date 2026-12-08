import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import { createRequire } from "node:module";
import * as path from "node:path";
import * as fs from "node:fs";
import { feilmeldingTekst } from "../utils/synkFeil";

/**
 * Ordre timersync-conflict-vakt — pull-guarden mot datatap på conflict-sedler.
 *
 * Kjører den EKTE `syncTimer`-pull-veien mot en EKTE SQLite (sql.js/WASM), samme
 * prinsipp som `db/migreringer.test.ts`: den native `expo-sqlite`-bindingen byttes
 * med sql.js, migreringene kjører uendret, og `hentDatabase()` gir en Drizzle-
 * instans (`drizzle-orm/sql-js`) over NØYAKTIG samme database. tRPC-klienten er
 * en stubb som returnerer server-svaret pull-veien konsumerer.
 *
 * Gate-krav:
 *  1. 🔴 Passiv utløser (rød først): en conflict-sedels lokale rader skal BESTÅ
 *     gjennom pull. Uten vakten slettes de.
 *  2. 🔴 Aktiv utløser (rød først, AVVIK 1): lederens retur skal NÅ telefonen —
 *     hodet oppdateres (status → returned), radene består, syncStatus forblir
 *     conflict. Med dagens brede `continue` hoppes hele sedelen over.
 *  3. Regresjon: pending + avvist hoppes fortsatt over (ALT, hode inkludert).
 *  4. Regresjon: en synced sedel oppdateres FORTSATT fra server (vakten må ikke
 *     ha stoppet all normal pull-oppdatering).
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
    exec(sql: string): Array<{ columns: string[]; values: unknown[][] }>;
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
import { syncTimer, bekreftConflict, pushEnSedel } from "./timerSync";
import { skrivLonnstillegg } from "./tilleggUtleggSkriv";
import { settSedelKladdLokalt } from "../utils/sendtDag";
import { planleggVaresending } from "./vareforbrukSync";
import {
  anvendForsonetLokalt,
  byggForsonOverlappKall,
} from "../lib/forsoningSpeil";
import type { TidsromRad } from "../lib/dagskortSammenligning";
import type { ForsonRad as DeltForsonRad } from "@sitedoc/shared";

const { dagsseddelLocal, sheetTimerLocal } = schema;

type Db = ReturnType<typeof drizzle<typeof schema>>;
function db(): Db {
  return holder.drizzle as Db;
}

/** Server-svar-form pull-veien (`hentEndringerSiden`) leser. */
type ServerSedel = {
  id: string;
  clientUuid: string;
  userId: string;
  organizationId: string;
  projectId: string | null;
  aktivitetId: string | null;
  avdelingId: string | null;
  byggeplassId: string | null;
  dato: string;
  startAt: string | null;
  endAt: string | null;
  pauseMin: number;
  sluttTidKilde: string;
  status: string;
  beskrivelse: string | null;
  lederKommentar: string | null;
  attestertVed: string | null;
  // V19 (A-7, V19.7b): hode-feltene pull-vakten (B-3b) leser.
  konfliktVentendeSiden: string | null;
  antallForslag: number;
  timer: Array<Record<string, unknown>>;
  tillegg: Array<Record<string, unknown>>;
  maskiner: Array<Record<string, unknown>>;
  utlegg: Array<Record<string, unknown>>;
};

function serverSedel(over: Partial<ServerSedel> & { id: string; dato: string }): ServerSedel {
  return {
    clientUuid: over.id,
    userId: "u1",
    organizationId: "o1",
    projectId: "p1",
    aktivitetId: "a1",
    avdelingId: null,
    byggeplassId: null,
    startAt: null,
    endAt: null,
    pauseMin: 0,
    sluttTidKilde: "bruker",
    status: "accepted",
    beskrivelse: null,
    lederKommentar: null,
    attestertVed: null,
    konfliktVentendeSiden: null,
    antallForslag: 0,
    timer: [],
    tillegg: [],
    maskiner: [],
    utlegg: [],
    ...over,
  };
}

/** En conflict-ResultatRad fra syncBatch (push-svaret mobilen leser i anvendSvar). */
type PushResultat = {
  clientUuid: string;
  resultat: "ok" | "conflict" | "avvist" | "feilet";
  aarsak?: string;
  serverData?: {
    id: string;
    clientUuid?: string;
    status: string;
    lederKommentar: string | null;
    attestertVed: string | null;
    updatedAt: string;
  };
  feilmelding?: string;
};

/** tRPC-klient-stubb: syncBatch returnerer oppgitte resultater, pull det oppgitte svaret. */
function lagKlient(
  pullSvar: {
    serverTid: string;
    sedler: ServerSedel[];
    levendeSedler: Array<{ id: string; clientUuid?: string }>;
    slettevindu: { fraDato: string; tilDato: string | null };
  },
  pushResultater: PushResultat[] = [],
) {
  return {
    timer: {
      dagsseddel: {
        syncBatch: { mutate: async () => ({ resultater: pushResultater }) },
        hentEndringerSiden: { query: async () => pullSvar },
        // V19.9 (RETUR 1, vilkår 3): speilingen kaller hentMedId ved ok+hoppetOver.
        // Default = tomt kort (ingen hoppede rader i pull-tester → aldri kalt).
        hentMedId: { query: async () => ({ timer: [] as Array<Record<string, unknown>> }) },
      },
    },
  } as unknown as Parameters<typeof syncTimer>[0];
}

/** Pull-svar uten noe å slette/pulle — for rene PUSH-tester (fraDato i fremtiden). */
const tomtPull = {
  serverTid: "2027-01-01T00:00:00.000Z",
  sedler: [] as ServerSedel[],
  levendeSedler: [] as Array<{ id: string; clientUuid?: string }>,
  slettevindu: { fraDato: "2027-01-01", tilDato: null },
};

function seedSedel(over: {
  id: string;
  dato: string;
  status?: "draft" | "sent" | "returned" | "accepted";
  syncStatus?: "pending" | "synced" | "conflict" | "avvist";
  lederKommentar?: string | null;
  konfliktAarsak?: string | null;
}) {
  db()
    .insert(dagsseddelLocal)
    .values({
      id: over.id,
      userId: "u1",
      organizationId: "o1",
      projectId: "p1",
      aktivitetId: "a1",
      dato: over.dato,
      status: over.status ?? "accepted",
      syncStatus: over.syncStatus ?? "conflict",
      lederKommentar: over.lederKommentar ?? null,
      konfliktAarsak: over.konfliktAarsak ?? null,
      sistEndretLokalt: 1000,
      sistSynkronisert: 1000,
    })
    .run();
}

function seedTimerRad(
  id: string,
  dagsseddelId: string,
  timer: number,
  over: { serverVersjon?: string | null; sistEndretLokalt?: number } = {},
) {
  db()
    .insert(sheetTimerLocal)
    .values({
      id,
      dagsseddelId,
      projectId: "p1",
      lonnsartId: "l1",
      aktivitetId: "a1",
      timer,
      serverVersjon: over.serverVersjon ?? null,
      sistEndretLokalt: over.sistEndretLokalt ?? 1000,
    })
    .run();
}

/** Fanger syncBatch-payloaden mobilen sender + returnerer oppgitte push-resultater. */
function lagKlientFanger(
  pushResultater: PushResultat[] = [],
  pullSvar = tomtPull,
  // V19.9 (RETUR 1, vilkår 3): hentMedId-handler for speilingen av hoppede rader.
  // Default = tomt kort. Kast for å teste feil-/timeout-grenen.
  hentMedIdHandler: () => Promise<{ timer: Array<Record<string, unknown>> }> = async () => ({
    timer: [],
  }),
) {
  const fanget: { input: unknown } = { input: null };
  const klient = {
    timer: {
      dagsseddel: {
        syncBatch: {
          mutate: async (input: unknown) => {
            fanget.input = input;
            return { resultater: pushResultater };
          },
        },
        hentEndringerSiden: { query: async () => pullSvar },
        hentMedId: { query: hentMedIdHandler },
      },
    },
  } as unknown as Parameters<typeof syncTimer>[0];
  return { klient, fanget };
}

/** Les timer-payloaden for den første sedelen i en fanget syncBatch-input. */
function pushTimer(fanget: { input: unknown }) {
  const inp = fanget.input as {
    sedler: Array<{
      timer: Array<{ id: string; serverVersjon: string | null; endretLokalt: boolean }>;
      slettedeIder?: { timerVersjoner?: Array<{ id: string; serverVersjon: string | null }> };
    }>;
  };
  return inp.sedler[0];
}

function timerRad(id: string) {
  return db()
    .select()
    .from(sheetTimerLocal)
    .where(eq(sheetTimerLocal.id, id))
    .all()[0];
}

function timerRaderFor(dagsseddelId: string) {
  return db()
    .select()
    .from(sheetTimerLocal)
    .where(eq(sheetTimerLocal.dagsseddelId, dagsseddelId))
    .all();
}

function sedelFor(id: string) {
  return db().select().from(dagsseddelLocal).where(eq(dagsseddelLocal.id, id)).all()[0];
}

beforeAll(async () => {
  const require = createRequire(import.meta.url);
  const initSqlJs = require("sql.js");
  const distDir = path.dirname(require.resolve("sql.js"));
  const SQL = await initSqlJs({ locateFile: (f: string) => path.join(distDir, f) });
  const raw = new SQL.Database();
  holder.raw = raw;

  holder.shim = {
    execSync: (sql: string) => {
      raw.run(sql);
    },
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

  // Ekte migreringer mot ekte SQLite.
  kjorMigreringer();

  // Drizzle over NØYAKTIG samme database som migreringene skrev.
  holder.drizzle = drizzle(raw, { schema });
});

beforeEach(() => {
  holder.raw.run(
    "DELETE FROM dagsseddel_local; DELETE FROM sheet_timer_local; DELETE FROM sheet_tillegg_local; DELETE FROM sheet_machine_local; DELETE FROM sheet_utlegg_local; DELETE FROM slettede_rader_local; DELETE FROM sheet_utlegg_vedlegg_local; DELETE FROM sheet_tillegg_vedlegg_local; DELETE FROM vareforbruk_local;",
  );
});

describe("syncTimer pull — conflict-vakt (datatap-ordre)", () => {
  it("🔴 PASSIV utløser: conflict-sedelens lokale rader BESTÅR gjennom pull", async () => {
    // Lokal conflict-sedel med rader som KUN finnes lokalt (server-vakten
    // returnerte før skriving). Serveren har sedelen (attestert), men ingen rader.
    seedSedel({ id: "sheet-1", dato: "2026-09-20", status: "accepted", syncStatus: "conflict" });
    seedTimerRad("row-1", "sheet-1", 7.5);
    seedTimerRad("row-2", "sheet-1", 1.0);

    const klient = lagKlient({
      serverTid: "2026-09-21T00:00:00.000Z",
      sedler: [serverSedel({ id: "sheet-1", dato: "2026-09-20", status: "accepted", timer: [] })],
      levendeSedler: [{ id: "sheet-1", clientUuid: "sheet-1" }],
      slettevindu: { fraDato: "2026-01-01", tilDato: null },
    });

    await syncTimer(klient, "u1");

    // Uten vakten: 0 (radene slettet). Med vakten: 2 (bevart).
    expect(timerRaderFor("sheet-1")).toHaveLength(2);
  });

  it("🔴 AKTIV utløser: lederens RETUR NÅR telefonen — status blir returned, radene BESTÅR", async () => {
    // conflict-sedel (låst accepted), rader kun lokalt. Lederen returnerer på
    // server → status "returned". Med dagens brede `continue` (rød først) hopper
    // pull over HELE sedelen → lokal status blir stående "accepted" og arbeideren
    // står fast. Med den smale conflict-grenen: hodet oppdateres (status=returned),
    // radene består, og syncStatus beholdes "conflict" (radene fortsatt beskyttet).
    seedSedel({ id: "sheet-5", dato: "2026-09-20", status: "accepted", syncStatus: "conflict" });
    seedTimerRad("row-r1", "sheet-5", 7.5);
    seedTimerRad("row-r2", "sheet-5", 1.0);

    const klient = lagKlient({
      serverTid: "2026-09-21T00:00:00.000Z",
      sedler: [
        serverSedel({
          id: "sheet-5",
          dato: "2026-09-20",
          status: "returned",
          lederKommentar: "Sjekk pausene",
          timer: [],
        }),
      ],
      levendeSedler: [{ id: "sheet-5", clientUuid: "sheet-5" }],
      slettevindu: { fraDato: "2026-01-01", tilDato: null },
    });

    await syncTimer(klient, "u1");

    // Radene består (eneste eksemplar).
    expect(timerRaderFor("sheet-5")).toHaveLength(2);
    // Lederens retur nådde fram: status oppdatert, kommentar med, men fortsatt
    // beskyttet (syncStatus = conflict).
    const s = sedelFor("sheet-5");
    expect(s.status).toBe("returned");
    expect(s.lederKommentar).toBe("Sjekk pausene");
    expect(s.syncStatus).toBe("conflict");
  });

  it("REGRESJON: pending-sedelens rader hoppes fortsatt over", async () => {
    seedSedel({ id: "sheet-2", dato: "2026-09-20", status: "draft", syncStatus: "pending" });
    seedTimerRad("row-p", "sheet-2", 4.0);

    const klient = lagKlient({
      serverTid: "2026-09-21T00:00:00.000Z",
      sedler: [serverSedel({ id: "sheet-2", dato: "2026-09-20", status: "draft", timer: [] })],
      levendeSedler: [{ id: "sheet-2", clientUuid: "sheet-2" }],
      slettevindu: { fraDato: "2026-01-01", tilDato: null },
    });

    await syncTimer(klient, "u1");

    expect(timerRaderFor("sheet-2")).toHaveLength(1);
  });

  it("REGRESJON: avvist-sedelens rader hoppes fortsatt over", async () => {
    seedSedel({ id: "sheet-3", dato: "2026-09-20", status: "sent", syncStatus: "avvist" });
    seedTimerRad("row-a", "sheet-3", 3.0);

    const klient = lagKlient({
      serverTid: "2026-09-21T00:00:00.000Z",
      sedler: [serverSedel({ id: "sheet-3", dato: "2026-09-20", status: "sent", timer: [] })],
      levendeSedler: [{ id: "sheet-3", clientUuid: "sheet-3" }],
      slettevindu: { fraDato: "2026-01-01", tilDato: null },
    });

    await syncTimer(klient, "u1");

    expect(timerRaderFor("sheet-3")).toHaveLength(1);
  });

  it("REGRESJON: en synced sedel oppdateres FORTSATT fra server (vakten over-hopper ikke)", async () => {
    seedSedel({
      id: "sheet-4",
      dato: "2026-09-20",
      status: "accepted",
      syncStatus: "synced",
      lederKommentar: "gammel",
    });
    seedTimerRad("row-old", "sheet-4", 5.0);

    const klient = lagKlient({
      serverTid: "2026-09-21T00:00:00.000Z",
      sedler: [
        serverSedel({
          id: "sheet-4",
          dato: "2026-09-20",
          status: "accepted",
          lederKommentar: "ny fra server",
          timer: [
            {
              id: "row-new",
              projectId: "p1",
              lonnsartId: "l1",
              aktivitetId: "a1",
              externalCostObjectId: null,
              timer: 6.0,
              fraTid: null,
              tilTid: null,
              beskrivelse: null,
              byggeplassId: null,
              pauseMin: 0,
            },
          ],
        }),
      ],
      levendeSedler: [{ id: "sheet-4", clientUuid: "sheet-4" }],
      slettevindu: { fraDato: "2026-01-01", tilDato: null },
    });

    await syncTimer(klient, "u1");

    // Gammel rad erstattet av server-raden.
    const rader = timerRaderFor("sheet-4");
    expect(rader).toHaveLength(1);
    expect(rader[0].id).toBe("row-new");

    // Metadata oppdatert fra server.
    const sedel = db()
      .select()
      .from(dagsseddelLocal)
      .where(eq(dagsseddelLocal.id, "sheet-4"))
      .all()[0];
    expect(sedel.lederKommentar).toBe("ny fra server");
    expect(sedel.syncStatus).toBe("synced");
  });
});

describe("bekreftConflict — kvitterer ut en LØST konflikt (U-BEKREFT steg 2)", () => {
  it("conflict → synced, feilmelding nulles (dødkoden vekkes med dekning)", () => {
    // Sedel i conflict med en feilmelding fra sync-forsøket.
    seedSedel({ id: "bc-1", dato: "2026-09-20", status: "returned", syncStatus: "conflict" });
    db()
      .update(dagsseddelLocal)
      .set({ feilmelding: "server har en innsendt versjon" })
      .where(eq(dagsseddelLocal.id, "bc-1"))
      .run();

    bekreftConflict("bc-1");

    const sedel = sedelFor("bc-1");
    expect(sedel.syncStatus).toBe("synced");
    expect(sedel.feilmelding).toBeNull();
  });

  it("rører ikke andre sedler", () => {
    seedSedel({ id: "bc-2", dato: "2026-09-20", status: "returned", syncStatus: "conflict" });
    seedSedel({ id: "bc-3", dato: "2026-09-21", status: "accepted", syncStatus: "conflict" });

    bekreftConflict("bc-2");

    expect(sedelFor("bc-2").syncStatus).toBe("synced");
    expect(sedelFor("bc-3").syncStatus).toBe("conflict");
  });
});

describe("V19-B — overlapp PC ↔ mobil: aarsak-branch (push) + V19.7b-slipp (pull)", () => {
  it("🔴 test 6 (B-1, A-1a): aarsak='overlapp' + ulik identitet → omnøkle, syncStatus=conflict (IKKE pending), konflikt_aarsak='overlapp', rader urørt", async () => {
    // PC har dagen (server-6). Telefonen pushet sin egen (local-6) → S2 → P2002 →
    // conflict/overlapp med serverens identitet. Mobilen skal nøkle om OG sette
    // conflict (ikke pending/merge) → ingen re-push av rader.
    seedSedel({ id: "local-6", dato: "2026-09-20", status: "draft", syncStatus: "pending" });
    seedTimerRad("r6a", "local-6", 7.5);
    seedTimerRad("r6b", "local-6", 0.5);

    const klient = lagKlient(tomtPull, [
      {
        clientUuid: "local-6",
        resultat: "conflict",
        aarsak: "overlapp",
        serverData: {
          id: "server-6",
          clientUuid: "server-6",
          status: "draft",
          lederKommentar: null,
          attestertVed: null,
          updatedAt: "2026-09-20T12:00:00.000Z",
        },
      },
    ]);

    const res = await syncTimer(klient, "u1");

    // Omnøklet til serverens identitet; rader fulgte med (urørt).
    expect(timerRaderFor("local-6")).toHaveLength(0);
    expect(timerRaderFor("server-6")).toHaveLength(2);
    const s = sedelFor("server-6");
    expect(s.syncStatus).toBe("conflict");
    expect(s.konfliktAarsak).toBe("overlapp");
    // Talt som konflikt, ALDRI merge.
    expect(res.push.conflict).toBe(1);
    expect(res.push.merged).toBe(0);
  });

  it("test 6b (dato_kollisjon): ulik identitet uten overlapp → merge som i dag (pending), IKKE conflict", async () => {
    seedSedel({ id: "local-6b", dato: "2026-09-20", status: "draft", syncStatus: "pending" });
    seedTimerRad("r6b1", "local-6b", 4.0);

    const klient = lagKlient(tomtPull, [
      {
        clientUuid: "local-6b",
        resultat: "conflict",
        aarsak: "dato_kollisjon",
        serverData: {
          id: "server-6b",
          clientUuid: "server-6b",
          status: "draft",
          lederKommentar: null,
          attestertVed: null,
          updatedAt: "2026-09-20T12:00:00.000Z",
        },
      },
    ]);

    const res = await syncTimer(klient, "u1");

    expect(timerRaderFor("server-6b")).toHaveLength(1);
    const s = sedelFor("server-6b");
    expect(s.syncStatus).toBe("pending"); // additiv re-push neste tick
    expect(s.konfliktAarsak).toBeNull();
    expect(res.push.merged).toBe(1);
    expect(res.push.conflict).toBe(0);
  });

  it("🔴 test 8 (A-2): ukjent aarsak → behandles som 'laast' (conflict, IKKE merge), rader urørt", async () => {
    seedSedel({ id: "local-8", dato: "2026-09-20", status: "accepted", syncStatus: "pending" });
    seedTimerRad("r8", "local-8", 6.0);

    const klient = lagKlient(tomtPull, [
      {
        clientUuid: "local-8",
        resultat: "conflict",
        aarsak: "noe_helt_nytt", // ukjent verdi fra en fremtidig server
        serverData: {
          id: "local-8",
          clientUuid: "local-8", // samme identitet
          status: "accepted",
          lederKommentar: null,
          attestertVed: null,
          updatedAt: "2026-09-20T12:00:00.000Z",
        },
      },
    ]);

    const res = await syncTimer(klient, "u1");

    expect(timerRaderFor("local-8")).toHaveLength(1);
    const s = sedelFor("local-8");
    expect(s.syncStatus).toBe("conflict");
    expect(s.konfliktAarsak).toBe("laast");
    expect(res.push.merged).toBe(0);
    expect(res.push.conflict).toBe(1);
  });

  it("🔴 test 12 (A-1b/mobildelen): aarsak='overlapp' med LIK identitet → conflict, INGEN omnøkling/loop, rader urørt", async () => {
    // Andre push (sedelen er alt nøklet) eller eldre-app-steg: overlapp med lik
    // clientUuid. Faller i den vanlige conflict-grenen — ingen re-push av rader.
    seedSedel({ id: "sheet-12", dato: "2026-09-20", status: "draft", syncStatus: "pending" });
    seedTimerRad("r12", "sheet-12", 8.0);

    const klient = lagKlient(tomtPull, [
      {
        clientUuid: "sheet-12",
        resultat: "conflict",
        aarsak: "overlapp",
        serverData: {
          id: "sheet-12",
          clientUuid: "sheet-12",
          status: "draft",
          lederKommentar: null,
          attestertVed: null,
          updatedAt: "2026-09-20T12:00:00.000Z",
        },
      },
    ]);

    await syncTimer(klient, "u1");

    expect(timerRaderFor("sheet-12")).toHaveLength(1);
    const s = sedelFor("sheet-12");
    expect(s.syncStatus).toBe("conflict");
    expect(s.konfliktAarsak).toBe("overlapp");
  });

  it("🔴 test 10 (M14 + M8): overlapp-conflict, pull leverer sedelen under ANNEN id med forslag fortsatt på server → fortsatt conflict, rader urørt", async () => {
    // Lokal overlapp-conflict (local-10) med rader kun lokalt. Pull leverer server-
    // sedelen (server-10) for samme dato, konfliktVentendeSiden SATT + antallForslag>0
    // (valget er IKKE tatt). M2 nøkler om (ufarlig, M14); M8 beskytter radene.
    seedSedel({
      id: "local-10",
      dato: "2026-09-20",
      status: "draft",
      syncStatus: "conflict",
      konfliktAarsak: "overlapp",
    });
    seedTimerRad("r10a", "local-10", 7.5);
    seedTimerRad("r10b", "local-10", 0.5);

    const klient = lagKlient({
      serverTid: "2026-09-21T00:00:00.000Z",
      sedler: [
        serverSedel({
          id: "server-10",
          dato: "2026-09-20",
          status: "draft",
          konfliktVentendeSiden: "2026-09-20T12:00:00.000Z",
          antallForslag: 1,
          timer: [],
        }),
      ],
      levendeSedler: [{ id: "server-10", clientUuid: "server-10" }],
      slettevindu: { fraDato: "2026-01-01", tilDato: null },
    });

    await syncTimer(klient, "u1");

    // Omnøklet til server-identiteten; radene fulgte med og er urørt.
    expect(timerRaderFor("local-10")).toHaveLength(0);
    expect(timerRaderFor("server-10")).toHaveLength(2);
    const s = sedelFor("server-10");
    expect(s.syncStatus).toBe("conflict");
    expect(s.konfliktAarsak).toBe("overlapp");
  });

  it("🔴 test 11 (V19.7b): valget tatt på PC (konfliktVentendeSiden=null ∧ antallForslag=0) → synced, rader erstattes av serverens forsonede sett", async () => {
    seedSedel({
      id: "sheet-11",
      dato: "2026-09-20",
      status: "draft",
      syncStatus: "conflict",
      konfliktAarsak: "overlapp",
    });
    seedTimerRad("r11a", "sheet-11", 7.5);
    seedTimerRad("r11b", "sheet-11", 0.5);

    const klient = lagKlient({
      serverTid: "2026-09-21T00:00:00.000Z",
      sedler: [
        serverSedel({
          id: "sheet-11",
          dato: "2026-09-20",
          status: "draft",
          konfliktVentendeSiden: null,
          antallForslag: 0,
          timer: [
            {
              id: "forsonet-11",
              projectId: "p1",
              lonnsartId: "l1",
              aktivitetId: "a1",
              externalCostObjectId: null,
              timer: 8.0,
              fraTid: "07:00",
              tilTid: "15:30",
              beskrivelse: null,
              byggeplassId: null,
              pauseMin: 0,
            },
          ],
        }),
      ],
      levendeSedler: [{ id: "sheet-11", clientUuid: "sheet-11" }],
      slettevindu: { fraDato: "2026-01-01", tilDato: null },
    });

    await syncTimer(klient, "u1");

    const rader = timerRaderFor("sheet-11");
    expect(rader).toHaveLength(1);
    expect(rader[0].id).toBe("forsonet-11");
    const s = sedelFor("sheet-11");
    expect(s.syncStatus).toBe("synced");
    expect(s.konfliktAarsak).toBeNull();
  });

  it("🔴 test 11b (V19.7b-vakt): en 'laast'-konflikt slippes ALDRI av samme pull-regel (M8 består)", async () => {
    // Samme serversvar som slipper en overlapp (konfliktVentendeSiden=null,
    // antallForslag=0), men årsaken er 'laast' → M8 skal bestå: rader urørt,
    // fortsatt conflict. Hindrer at vakten lekker til feil årsak.
    seedSedel({
      id: "sheet-11b",
      dato: "2026-09-20",
      status: "accepted",
      syncStatus: "conflict",
      konfliktAarsak: "laast",
    });
    seedTimerRad("r11b1", "sheet-11b", 7.5);
    seedTimerRad("r11b2", "sheet-11b", 1.0);

    const klient = lagKlient({
      serverTid: "2026-09-21T00:00:00.000Z",
      sedler: [
        serverSedel({
          id: "sheet-11b",
          dato: "2026-09-20",
          status: "accepted",
          konfliktVentendeSiden: null,
          antallForslag: 0,
          timer: [
            {
              id: "server-11b",
              projectId: "p1",
              lonnsartId: "l1",
              aktivitetId: "a1",
              externalCostObjectId: null,
              timer: 9.0,
              fraTid: null,
              tilTid: null,
              beskrivelse: null,
              byggeplassId: null,
              pauseMin: 0,
            },
          ],
        }),
      ],
      levendeSedler: [{ id: "sheet-11b", clientUuid: "sheet-11b" }],
      slettevindu: { fraDato: "2026-01-01", tilDato: null },
    });

    await syncTimer(klient, "u1");

    // M8 består: lokale rader urørt, fortsatt conflict (serverens rad IKKE innsatt).
    const rader = timerRaderFor("sheet-11b");
    expect(rader).toHaveLength(2);
    expect(rader.some((r) => r.id === "server-11b")).toBe(false);
    const s = sedelFor("sheet-11b");
    expect(s.syncStatus).toBe("conflict");
    expect(s.konfliktAarsak).toBe("laast");
  });
});

describe("V19.9-B — versjonssjekk pr. rad (§ 9.6 test 10 + 11)", () => {
  // § 9.6 test 10 (a): pull SKAL sette server_versjon på alle hentede rader.
  it("🔴 test 10a: pull setter server_versjon = updatedAt på hentede rader (feiler ved NULL)", async () => {
    const klient = lagKlient({
      serverTid: "2026-10-06T10:00:00.000Z",
      sedler: [
        serverSedel({
          id: "sheet-v1",
          dato: "2026-10-05",
          status: "draft",
          timer: [
            {
              id: "rad-v1",
              projectId: "p1",
              lonnsartId: "l1",
              aktivitetId: "a1",
              timer: 7.5,
              updatedAt: "2026-10-06T09:00:00.000Z",
            },
          ],
        }),
      ],
      levendeSedler: [{ id: "sheet-v1", clientUuid: "sheet-v1" }],
      slettevindu: { fraDato: "2026-01-01", tilDato: null },
    });

    await syncTimer(klient, "u1");

    expect(timerRad("rad-v1")?.serverVersjon).toBe("2026-10-06T09:00:00.000Z");
  });

  // § 9.6 test 10 (b): push SENDER serverVersjon + endretLokalt korrekt for
  // (a) hentet-og-urørt, (b) hentet-og-redigert, (c) født lokalt.
  it("🔴 test 10b: push sender serverVersjon + endretLokalt for urørt/redigert/født-lokalt", async () => {
    // sedel.sistSynkronisert = 1000 (via seedSedel). endretLokalt = rad.sistEndretLokalt !== 1000.
    seedSedel({ id: "sheet-v2", dato: "2026-10-05", status: "draft", syncStatus: "pending" });
    // (a) hentet-og-urørt: versjon satt, stempel == sist synket.
    seedTimerRad("rad-urort", "sheet-v2", 7.5, {
      serverVersjon: "2026-10-06T09:00:00.000Z",
      sistEndretLokalt: 1000,
    });
    // (b) hentet-og-redigert: versjon satt, stempel endret etter synk.
    seedTimerRad("rad-redigert", "sheet-v2", 3.0, {
      serverVersjon: "2026-10-06T09:00:00.000Z",
      sistEndretLokalt: 2000,
    });
    // (c) født lokalt: ingen versjon, stempel != sist synket.
    seedTimerRad("rad-nyfodt", "sheet-v2", 1.0, {
      serverVersjon: null,
      sistEndretLokalt: 2000,
    });

    const { klient, fanget } = lagKlientFanger([]);
    await syncTimer(klient, "u1");

    const rader = pushTimer(fanget).timer;
    const etterId = new Map(rader.map((r) => [r.id, r]));
    expect(etterId.get("rad-urort")).toMatchObject({
      serverVersjon: "2026-10-06T09:00:00.000Z",
      endretLokalt: false,
    });
    expect(etterId.get("rad-redigert")).toMatchObject({
      serverVersjon: "2026-10-06T09:00:00.000Z",
      endretLokalt: true,
    });
    expect(etterId.get("rad-nyfodt")).toMatchObject({
      serverVersjon: null,
      endretLokalt: true,
    });
  });

  // § 9.6 test 10 (c): push-`ok` skriver server_versjon for `rader`, IKKE for
  // `hoppetOver`, og restempler kun rader med sistEndretLokalt <= byggetVed.
  it("🔴 test 10c: push-ok skriver versjon for skrevne rader, ikke hoppetOver, restempler kun <= byggetVed", async () => {
    seedSedel({ id: "sheet-v3", dato: "2026-10-05", status: "draft", syncStatus: "pending" });
    // skrevet, stempel i fortiden → skal restemples.
    seedTimerRad("rad-skrevet", "sheet-v3", 7.5, {
      serverVersjon: "V_gammel",
      sistEndretLokalt: 1000,
    });
    // hoppet over → versjon + stempel skal stå urørt (serverraden er nyere).
    seedTimerRad("rad-hoppet", "sheet-v3", 3.0, {
      serverVersjon: "V_hoppet",
      sistEndretLokalt: 1000,
    });
    // skrevet, men redigert ETTER byggetVed (stempel i framtiden) → versjon skrives,
    // men IKKE restemplet (brukerens nyere endring må pushes på nytt).
    const framtid = 4102444800000; // 2100-01-01
    seedTimerRad("rad-midpush", "sheet-v3", 2.0, {
      serverVersjon: "V_mid",
      sistEndretLokalt: framtid,
    });

    const { klient } = lagKlientFanger(
      [
        {
          clientUuid: "sheet-v3",
          resultat: "ok",
          serverData: {
            id: "sheet-v3",
            status: "draft",
            lederKommentar: null,
            attestertVed: null,
            updatedAt: "2026-10-06T10:00:00.000Z",
            rader: [
              { id: "rad-skrevet", updatedAt: "V_ny_skrevet" },
              { id: "rad-midpush", updatedAt: "V_ny_mid" },
            ],
            hoppetOver: ["rad-hoppet"],
          },
        } as unknown as PushResultat,
      ],
      tomtPull,
      // V19.9 (RETUR 1, vilkår 3): hentMedId leverer serverens nyere rad-hoppet.
      async () => ({
        timer: [
          {
            id: "rad-hoppet",
            projectId: "p1",
            lonnsartId: "l1",
            aktivitetId: "a1",
            timer: 9.0,
            fraTid: null,
            tilTid: null,
            beskrivelse: "serverinnhold",
            pauseMin: 0,
            updatedAt: "V_server_hoppet",
          },
        ],
      }),
    );
    await syncTimer(klient, "u1");

    // Skrevet rad: versjon oppdatert + restemplet (stempel != 1000 lenger).
    expect(timerRad("rad-skrevet")?.serverVersjon).toBe("V_ny_skrevet");
    expect(timerRad("rad-skrevet")?.sistEndretLokalt).not.toBe(1000);
    // Mid-push-redigert: versjon skrevet, men stempel IKKE restemplet (> byggetVed).
    expect(timerRad("rad-midpush")?.serverVersjon).toBe("V_ny_mid");
    expect(timerRad("rad-midpush")?.sistEndretLokalt).toBe(framtid);
    // Hoppet over (RETUR 1 vilkår 3): SPEILET fra hentMedId — serverens innhold,
    // server_versjon = serverens updatedAt, sistEndretLokalt = naa (= sistSynkronisert).
    const hoppet = timerRad("rad-hoppet");
    expect(hoppet?.serverVersjon).toBe("V_server_hoppet");
    expect(hoppet?.timer).toBe(9.0);
    expect(hoppet?.beskrivelse).toBe("serverinnhold");
    expect(hoppet?.sistEndretLokalt).toBe(sedelFor("sheet-v3").sistSynkronisert);
    expect(hoppet?.sistEndretLokalt).not.toBe(1000);
  });

  // Kontrollør RETUR V2 (mutant MB3, reise under terskel Kenneth 2026-12-08): hoppet-speilet tar med
  // serverens reisemerke — «Telefonen får et nytt felt lokalt», synk begge veier.
  it("🔴 V2: hoppet rad med merket «retur» fra serveren → lokal rad bærer «retur»", async () => {
    seedSedel({ id: "sheet-v4", dato: "2026-10-05", status: "draft", syncStatus: "pending" });
    seedTimerRad("rad-hoppet-ar", "sheet-v4", 0.07, { serverVersjon: "V_hoppet", sistEndretLokalt: 1000 });
    const { klient } = lagKlientFanger(
      [
        {
          clientUuid: "sheet-v4",
          resultat: "ok",
          serverData: {
            id: "sheet-v4",
            status: "draft",
            lederKommentar: null,
            attestertVed: null,
            updatedAt: "2026-10-06T10:00:00.000Z",
            rader: [],
            hoppetOver: ["rad-hoppet-ar"],
          },
        } as unknown as PushResultat,
      ],
      tomtPull,
      async () => ({
        timer: [
          {
            id: "rad-hoppet-ar",
            projectId: "p1",
            lonnsartId: "l1",
            aktivitetId: "a1",
            timer: 0.07,
            fraTid: "14:56",
            tilTid: "15:00",
            beskrivelse: null,
            pauseMin: 0,
            erReise: false,
            arbeidReiseRetning: "retur",
            updatedAt: "V_server_hoppet",
          },
        ],
      }),
    );
    await syncTimer(klient, "u1");
    const hoppet = timerRad("rad-hoppet-ar");
    expect(hoppet?.serverVersjon).toBe("V_server_hoppet");
    expect(hoppet?.arbeidReiseRetning).toBe("retur");
  });

  // RETUR 1 vilkår 3 — henting feiler: de hoppede radene restemples til
  // sistEndretLokalt = naa (neste push → endretLokalt = false → R3), server_versjon
  // URØRT, og innholdet står (speiles på nytt ved neste ok med hoppetOver).
  it("🔴 vilkår 3b: hentMedId feiler → hoppet rad restemples, versjon urørt, innhold står", async () => {
    seedSedel({ id: "sheet-v5", dato: "2026-10-05", status: "draft", syncStatus: "pending" });
    seedTimerRad("rad-hoppet-feil", "sheet-v5", 7.5, {
      serverVersjon: "V_stale",
      sistEndretLokalt: 1000,
    });

    const { klient } = lagKlientFanger(
      [
        {
          clientUuid: "sheet-v5",
          resultat: "ok",
          serverData: {
            id: "sheet-v5",
            status: "draft",
            lederKommentar: null,
            attestertVed: null,
            updatedAt: "2026-10-06T10:00:00.000Z",
            rader: [],
            hoppetOver: ["rad-hoppet-feil"],
          },
        } as unknown as PushResultat,
      ],
      tomtPull,
      // Henting feiler (speiler timeout/nettfeil).
      async () => {
        throw new Error("hentMedId feilet");
      },
    );
    await syncTimer(klient, "u1");

    const rad = timerRad("rad-hoppet-feil");
    // Versjon URØRT (stale) + innhold står (7.5) — speiles på nytt neste ok.
    expect(rad?.serverVersjon).toBe("V_stale");
    expect(rad?.timer).toBe(7.5);
    // Restemplet til naa = sedelens sistSynkronisert → endretLokalt = false neste push.
    expect(rad?.sistEndretLokalt).toBe(sedelFor("sheet-v5").sistSynkronisert);
    expect(rad?.sistEndretLokalt).not.toBe(1000);
  });

  // RETUR 1 vilkår 1 — byggForsonOverlappKall BÆRER slettinger: valg «lokal» (appen)
  // på en slettet_telefon-slot → slettinger = [sedelRadId] (ellers blir raden stående).
  it("🔴 vilkår 1: byggForsonOverlappKall gir slettinger for slettet_telefon-valg «lokal»", () => {
    const sedelRad: DeltForsonRad = {
      id: "rad-x",
      projectId: "p1",
      byggeplassId: null,
      lonnsartId: "l1",
      aktivitetId: "a1",
      timer: 7.5,
      fraTid: "07:00",
      tilTid: "15:00",
      beskrivelse: null,
      externalCostObjectId: null,
      vehicleId: null,
    };
    // slettet_telefon-forslaget er en KOPI av serverraden (samme id) m/ grunn.
    const forslag: DeltForsonRad = { ...sedelRad, grunn: "slettet_telefon" };
    const rader: TidsromRad[] = [
      {
        nokkel: "rad-x",
        tidsrom: "07:00–15:00",
        lokal: { id: "rad-x", fraTid: "07:00", tilTid: "15:00", timer: 7.5 },
        server: { id: "rad-x", fraTid: "07:00", tilTid: "15:00", timer: 7.5 },
        valgt: "server",
        valgbar: true,
        grunn: "slettet_telefon",
      },
    ];
    // Valg «lokal» (appen = slett).
    const input = byggForsonOverlappKall(rader, { "rad-x": "lokal" }, [sedelRad], [forslag]);
    expect(input.slettinger).toEqual(["rad-x"]);
    // Valg «server» (behold PC) → ingen sletting.
    const input2 = byggForsonOverlappKall(rader, { "rad-x": "server" }, [sedelRad], [forslag]);
    expect(input2.slettinger).toEqual([]);
  });

  // RETUR 1 vilkår 2 — anvendForsonetLokalt setter server_versjon ≠ NULL + stempler.
  it("🔴 vilkår 2: anvendForsonetLokalt setter server_versjon + sistEndretLokalt === sedel.sistSynkronisert", () => {
    seedSedel({ id: "sheet-v6", dato: "2026-10-05", status: "draft", syncStatus: "conflict" });
    seedTimerRad("gammel-rad", "sheet-v6", 5.0, { serverVersjon: null, sistEndretLokalt: 1000 });

    const naa = 9_000_000;
    anvendForsonetLokalt(
      "sheet-v6",
      [
        {
          id: "forsonet-1",
          projectId: "p1",
          byggeplassId: null,
          lonnsartId: "l1",
          aktivitetId: "a1",
          externalCostObjectId: null,
          timer: 7.5,
          fraTid: "07:00",
          tilTid: "15:00",
          beskrivelse: null,
          pauseMin: 0,
          updatedAt: "2026-10-06T11:00:00.000Z",
        },
      ],
      naa,
    );

    // Gamle rader borte, serverens forsonede rad inne med versjon + stempel.
    expect(timerRad("gammel-rad")).toBeUndefined();
    const rad = timerRad("forsonet-1");
    expect(rad?.serverVersjon).toBe("2026-10-06T11:00:00.000Z");
    expect(rad?.sistEndretLokalt).toBe(naa);
    // Sedelen stemplet synket = naa → raden er «ren» ved neste push (ingen R10).
    expect(sedelFor("sheet-v6").sistSynkronisert).toBe(naa);
    expect(rad?.sistEndretLokalt).toBe(sedelFor("sheet-v6").sistSynkronisert);
  });

  // § 9.6 test 11: tombstonen BÆRER radens server_versjon (feiler ved NULL for en
  // hentet rad). Her testes push-serialiseringen: en tombstone med versjon → payloadens
  // slettedeIder.timerVersjoner; eldre tombstone uten versjon → null (S4, trygg retning).
  it("🔴 test 11: tombstone-versjon bæres i slettedeIder.timerVersjoner (hentet rad != NULL)", async () => {
    seedSedel({ id: "sheet-v4", dato: "2026-10-05", status: "draft", syncStatus: "pending" });
    db()
      .insert(schema.slettedeRaderLocal)
      .values([
        {
          radId: "slettet-hentet",
          dagsseddelId: "sheet-v4",
          radType: "timer",
          serverVersjon: "2026-10-06T09:00:00.000Z",
          slettetVed: 1500,
        },
        {
          radId: "slettet-eldre",
          dagsseddelId: "sheet-v4",
          radType: "timer",
          serverVersjon: null,
          slettetVed: 1500,
        },
      ])
      .run();

    const { klient, fanget } = lagKlientFanger([]);
    await syncTimer(klient, "u1");

    const versjoner = pushTimer(fanget).slettedeIder?.timerVersjoner ?? [];
    const etterId = new Map(versjoner.map((v) => [v.id, v.serverVersjon]));
    expect(etterId.get("slettet-hentet")).toBe("2026-10-06T09:00:00.000Z");
    expect(etterId.get("slettet-eldre")).toBe(null);
  });
});

describe("FUNN 2026-10-05 — et hengende nettkall låser ikke synken (timeout)", () => {
  // Klient der ETT kall aldri settler (speiler 22:17: server committet, svaret kom
  // aldri tilbake). Uten timeout henger syncTimer for alltid → testen tidsavbrytes
  // (vitest 5s) = RØD. Med timeout settler syncTimer og markerer transient feil.
  function klientMedHengendePush() {
    return {
      timer: {
        dagsseddel: {
          syncBatch: { mutate: () => new Promise(() => {}) }, // henger
          hentEndringerSiden: {
            query: async () => ({
              serverTid: "2026-10-05T00:00:00.000Z",
              sedler: [],
              levendeSedler: [],
              slettevindu: { fraDato: "2027-01-01", tilDato: null },
            }),
          },
        },
      },
    } as unknown as Parameters<typeof syncTimer>[0];
  }

  function klientMedHengendePull() {
    return {
      timer: {
        dagsseddel: {
          syncBatch: { mutate: async () => ({ resultater: [] }) },
          hentEndringerSiden: { query: () => new Promise(() => {}) }, // henger
        },
      },
    } as unknown as Parameters<typeof syncTimer>[0];
  }

  it("🔴 PUSH henger → syncTimer SETTLER innen tidsgrensen (ikke evig), sedelen beholdes pending med feilmelding", async () => {
    seedSedel({ id: "hang-1", dato: "2026-10-05", status: "draft", syncStatus: "pending" });
    seedTimerRad("rh1", "hang-1", 7.5);

    const start = Date.now();
    const res = await syncTimer(klientMedHengendePush(), "u1", 50);
    const brukt = Date.now() - start;

    // Settlet raskt (ikke hengt) — langt under vitest-timeouten.
    expect(brukt).toBeLessThan(2000);
    // Transient: sedelen BEHOLDES pending (push er idempotent → retry neste tick).
    const s = sedelFor("hang-1");
    expect(s.syncStatus).toBe("pending");
    expect(timerRaderFor("hang-1")).toHaveLength(1);
    // Feilmeldingen er satt (synliggjøres i pending-banneret, item 3) = timeout-teksten.
    expect(s.feilmelding).toBe("timer.sync.tidsavbrudd");
    expect(res.push.feilet).toBe(1);
  });

  it("🔴 PULL henger → syncTimer SETTLER innen tidsgrensen, feil rapporteres", async () => {
    // Ingen pending → push hoppes over, pull-kallet henger.
    seedSedel({ id: "hang-2", dato: "2026-10-05", status: "accepted", syncStatus: "synced" });

    const start = Date.now();
    const res = await syncTimer(klientMedHengendePull(), "u1", 50);
    const brukt = Date.now() - start;

    expect(brukt).toBeLessThan(2000);
    expect(res.feil).toBe("timer.sync.tidsavbrudd");
  });
});

describe("FUNN 2026-10-06 — transient push-feil skriver feilmelding på ALLE sedlene i batchen", () => {
  // Klient der syncBatch kaster en transient feil (ingen httpStatus 400 →
  // erPermanentFeil=false). Da beholdes alle pending (ingen tap), og
  // feilmeldingen skal nå stå på HVER sedel i batchen — ikke bare den første.
  function klientTransientPush() {
    return {
      timer: {
        dagsseddel: {
          syncBatch: {
            mutate: async () => {
              throw new Error("Nettverksfeil");
            },
          },
          hentEndringerSiden: { query: async () => tomtPull },
        },
      },
    } as unknown as Parameters<typeof syncTimer>[0];
  }

  it("🔴 to pending sedler + transient feil → BEGGE får feilmelding", async () => {
    // Begge pending for samme bruker → samme batch (slice på 100).
    seedSedel({ id: "b1", dato: "2026-10-06", status: "draft", syncStatus: "pending" });
    seedTimerRad("rb1", "b1", 7.5);
    seedSedel({ id: "b2", dato: "2026-10-06", status: "draft", syncStatus: "pending" });
    seedTimerRad("rb2", "b2", 6);

    const res = await syncTimer(klientTransientPush(), "u1", 50);

    const s1 = sedelFor("b1");
    const s2 = sedelFor("b2");
    // Transient: ingen tap — begge beholdes pending.
    expect(s1.syncStatus).toBe("pending");
    expect(s2.syncStatus).toBe("pending");
    // Kjernen: feilmeldingen står på BEGGE. Rød før fiksen (kun batch[0]=b1 fikk den).
    expect(s1.feilmelding).toBe("Nettverksfeil");
    expect(s2.feilmelding).toBe("Nettverksfeil");
    expect(res.push.feilet).toBe(2);
  });

  it("🔴 SVAR RETUR 3: «Network request failed» lagres som nøkkel og vises på norsk, ikke rått", async () => {
    seedSedel({ id: "n1", dato: "2026-10-07", status: "draft", syncStatus: "pending" });
    seedTimerRad("rn1", "n1", 7.5);
    const k = {
      timer: {
        dagsseddel: {
          syncBatch: { mutate: async () => { throw new Error("Network request failed"); } },
          hentEndringerSiden: { query: async () => tomtPull },
        },
      },
    } as unknown as Parameters<typeof syncTimer>[0];

    await syncTimer(k, "u1", 50);

    const s = sedelFor("n1");
    expect(s.syncStatus).toBe("pending");
    const nb = (n: string) => (n === "timer.sync.nettFeil" ? "ingen nettforbindelse" : n);
    expect(feilmeldingTekst(nb, s.feilmelding)).toBe("ingen nettforbindelse");
    expect(s.feilmelding).not.toContain("Network request failed");
  });
});

describe("syncTimer — firma følger «Mitt firma» (Kenneth-vedtak 2026-10-09)", () => {
  // Fanger både PUSH- (syncBatch) og PULL-input (hentEndringerSiden) så vi kan bevise
  // at organizationId propagerer riktig vei: PUSH = sedelens egen org, PULL = valgt firma.
  function lagFanger() {
    const fanget: { push: unknown; pull: unknown } = { push: null, pull: null };
    const klient = {
      timer: {
        dagsseddel: {
          syncBatch: {
            mutate: async (input: unknown) => {
              fanget.push = input;
              return { resultater: [] };
            },
          },
          hentEndringerSiden: {
            query: async (input: unknown) => {
              fanget.pull = input;
              return tomtPull;
            },
          },
          hentMedId: { query: async () => ({ timer: [] }) },
        },
      },
    } as unknown as Parameters<typeof syncTimer>[0];
    return { klient, fanget };
  }

  it("PUSH sender sedelens egen organizationId; PULL sender valgt firma", async () => {
    seedSedel({ id: "fs-1", dato: "2026-09-20", status: "draft", syncStatus: "pending" });
    seedTimerRad("fr-1", "fs-1", 7.5);

    const { klient, fanget } = lagFanger();
    await syncTimer(klient, "u1", undefined, "valgt-firma-x");

    // seedSedel setter organizationId "o1" → PUSH må bære den (ikke det valgte firmaet,
    // som kan avvike ved firma-bytte; sedelen tilhører firmaet den ble ført på).
    expect((fanget.push as { organizationId?: string }).organizationId).toBe("o1");
    // PULL henter endringer for det valgte firmaet.
    expect((fanget.pull as { organizationId?: string }).organizationId).toBe("valgt-firma-x");
  });

  it("uten firmaId (eldre kall) sendes organizationId=undefined på PULL (server-fallback)", async () => {
    const { klient, fanget } = lagFanger();
    await syncTimer(klient, "u1");
    expect((fanget.pull as { organizationId?: string }).organizationId).toBeUndefined();
  });
});

describe("36c-kort-3 — pushEnSedel pusher én sedel, uten pull", () => {
  function lagEnFanger(svar: (ider: string[]) => PushResultat[] | Promise<never>) {
    const fanget: { ider: string[][]; pull: number } = { ider: [], pull: 0 };
    const klient = {
      timer: {
        dagsseddel: {
          syncBatch: {
            mutate: async (input: { sedler: Array<{ clientUuid: string }> }) => {
              const ider = input.sedler.map((s) => s.clientUuid);
              fanget.ider.push(ider);
              return { resultater: await svar(ider) };
            },
          },
          hentEndringerSiden: {
            query: async () => {
              fanget.pull++;
              return tomtPull;
            },
          },
          hentMedId: { query: async () => ({ timer: [] }) },
        },
      },
    } as unknown as Parameters<typeof syncTimer>[0];
    return { klient, fanget };
  }
  const okFor = (ider: string[]): PushResultat[] =>
    ider.map((id) => ({
      clientUuid: id,
      resultat: "ok",
      serverData: { id, status: "draft", lederKommentar: null, attestertVed: null, updatedAt: "2026-11-09T10:00:00.000Z" },
    }));

  it("bare den ene pending-sedelen sendes, ingen pull, true når den er synket", async () => {
    seedSedel({ id: "k1", dato: "2026-11-07", status: "draft", syncStatus: "pending" });
    seedTimerRad("rk1", "k1", 7.5);
    seedSedel({ id: "k2", dato: "2026-11-08", status: "draft", syncStatus: "pending" });
    seedTimerRad("rk2", "k2", 6);
    const { klient, fanget } = lagEnFanger(okFor);
    expect(await pushEnSedel(klient, "u1", "k1")).toBe(true);
    expect(fanget.ider).toEqual([["k1"]]);
    expect(fanget.pull).toBe(0);
    expect(sedelFor("k1").syncStatus).toBe("synced");
    expect(sedelFor("k2").syncStatus).toBe("pending");
  });

  it("transient feil → false, sedelen står pending", async () => {
    seedSedel({ id: "k1", dato: "2026-11-07", status: "draft", syncStatus: "pending" });
    seedTimerRad("rk1", "k1", 7.5);
    const { klient } = lagEnFanger(() => Promise.reject(new Error("Nettverksfeil")));
    expect(await pushEnSedel(klient, "u1", "k1")).toBe(false);
    expect(sedelFor("k1").syncStatus).toBe("pending");
  });

  it("negativkontroll: syncTimer sender fortsatt alle pending og puller", async () => {
    seedSedel({ id: "k1", dato: "2026-11-07", status: "draft", syncStatus: "pending" });
    seedTimerRad("rk1", "k1", 7.5);
    seedSedel({ id: "k2", dato: "2026-11-08", status: "draft", syncStatus: "pending" });
    seedTimerRad("rk2", "k2", 6);
    const { klient, fanget } = lagEnFanger(okFor);
    await syncTimer(klient, "u1");
    expect(fanget.ider.flat().sort()).toEqual(["k1", "k2"]);
    expect(fanget.pull).toBe(1);
  });
});

/**
 * ORDRE 36e (pkt. 1) — push/pull-kappløpet som tapte Kenneths «Bekreft dag»
 * 09.11 21:07: en skriving MENS syncBatch er i luften må ikke stemples synket,
 * ellers erstatter pullen i samme kjøring radene med serverens (uten de nye).
 */
describe("ORDRE 36e — skriving under push tapes ikke", () => {
  const okSvar = (id: string): PushResultat =>
    ({
      clientUuid: id,
      resultat: "ok",
      serverData: {
        id,
        status: "draft",
        lederKommentar: null,
        attestertVed: null,
        updatedAt: "2026-11-09T20:00:00.000Z",
        rader: [],
      },
    }) as unknown as PushResultat;

  /** Pull som bærer sedelen UTEN rader (serverens bilde før den nye skrivingen). */
  const pullUtenRader = (id: string) => ({
    serverTid: "2026-11-09T21:10:00.000Z",
    sedler: [serverSedel({ id, dato: "2026-11-09", status: "draft" })],
    levendeSedler: [{ id, clientUuid: id }],
    slettevindu: { fraDato: "2026-01-01", tilDato: null },
  });

  /** Klient der `underPush` kjører inne i syncBatch.mutate (brukeren lagrer midt i pushen). */
  function klientMedSkrivingUnderPush(
    resultater: PushResultat[],
    pull: { serverTid: string; sedler: ServerSedel[]; levendeSedler: Array<{ id: string; clientUuid?: string }>; slettevindu: { fraDato: string; tilDato: string | null } },
    underPush: () => void,
  ) {
    return {
      timer: {
        dagsseddel: {
          syncBatch: {
            mutate: async () => {
              underPush();
              return { resultater };
            },
          },
          hentEndringerSiden: { query: async () => pull },
          hentMedId: { query: async () => ({ timer: [] }) },
        },
      },
    } as unknown as Parameters<typeof syncTimer>[0];
  }

  /** «Bekreft dag»: ny timer-rad + sedelen merket endret (som anvendDagsforslag). */
  function bekreftDagUnderPush(sedelId: string, radId: string) {
    seedTimerRad(radId, sedelId, 0.25, { sistEndretLokalt: Date.now() });
    db()
      .update(dagsseddelLocal)
      .set({ syncStatus: "pending", sistEndretLokalt: Date.now() + 1 })
      .where(eq(dagsseddelLocal.id, sedelId))
      .run();
  }

  it("🔴 repro 36e: rad lagret under push står igjen, sedelen forblir pending", async () => {
    seedSedel({ id: "s-36e", dato: "2026-11-09", status: "draft", syncStatus: "pending" });
    const klient = klientMedSkrivingUnderPush([okSvar("s-36e")], pullUtenRader("s-36e"), () =>
      bekreftDagUnderPush("s-36e", "r-2107"),
    );

    await syncTimer(klient, "u1");

    expect(sedelFor("s-36e").syncStatus).toBe("pending");
    expect(timerRaderFor("s-36e").map((r) => r.id)).toEqual(["r-2107"]);
  });

  it("🔴 tombstone laget under push ryddes ikke — bare de sendte", async () => {
    seedSedel({ id: "s-36e-t", dato: "2026-11-09", status: "draft", syncStatus: "pending" });
    db()
      .insert(schema.slettedeRaderLocal)
      .values({ radId: "sendt", dagsseddelId: "s-36e-t", radType: "timer", slettetVed: 1000 })
      .run();
    const klient = klientMedSkrivingUnderPush([okSvar("s-36e-t")], tomtPull, () => {
      db()
        .insert(schema.slettedeRaderLocal)
        .values({ radId: "ny", dagsseddelId: "s-36e-t", radType: "timer", slettetVed: Date.now() })
        .run();
      db()
        .update(dagsseddelLocal)
        .set({ sistEndretLokalt: Date.now() + 1 })
        .where(eq(dagsseddelLocal.id, "s-36e-t"))
        .run();
    });

    await syncTimer(klient, "u1");

    const igjen = db().select().from(schema.slettedeRaderLocal).all().map((t) => t.radId);
    expect(igjen).toEqual(["ny"]);
    expect(sedelFor("s-36e-t").syncStatus).toBe("pending");
  });

  it("🔴 pull-nett (1c): synced sedel med upushet rad skrevet under kjøringen erstattes ikke", async () => {
    // S1 pending gir en push; under den skriver en (feilaktig) vei en rad på den
    // SYNKEDE S2 uten å merke den pending. Pullen bærer S2 uten raden.
    seedSedel({ id: "s1", dato: "2026-11-08", status: "draft", syncStatus: "pending" });
    seedSedel({ id: "s2", dato: "2026-11-09", status: "draft", syncStatus: "synced" });
    const klient = klientMedSkrivingUnderPush([okSvar("s1")], pullUtenRader("s2"), () =>
      seedTimerRad("r-glemt", "s2", 1, { sistEndretLokalt: Date.now() }),
    );

    await syncTimer(klient, "u1");

    expect(timerRaderFor("s2").map((r) => r.id)).toEqual(["r-glemt"]);
    expect(sedelFor("s2").syncStatus).toBe("pending");
  });

  /** Tillegg + utlegg skrevet lokalt (aldri sendt: paaServer NULL) — som prosjektkortets lagring. */
  function seedTilleggOgUtlegg(sedelId: string, stempel: number, paaServer: boolean | null = null) {
    db()
      .insert(schema.sheetTilleggLocal)
      .values({ id: `tl-${sedelId}`, dagsseddelId: sedelId, projectId: "p1", tilleggId: "t1", antall: 1, paaServer, sistEndretLokalt: stempel })
      .run();
    db()
      .insert(schema.sheetUtleggLocal)
      .values({
        id: `ut-${sedelId}`,
        dagsseddelId: sedelId,
        projectId: "p1",
        expenseCategoryId: "k1",
        belop: 250,
        ordningVedFoering: "utlegg",
        foertVed: stempel,
        paaServer,
        sistEndretLokalt: stempel,
      })
      .run();
  }
  const tilleggFor = (id: string) =>
    db().select().from(schema.sheetTilleggLocal).where(eq(schema.sheetTilleggLocal.dagsseddelId, id)).all().map((r) => r.id);
  const utleggFor = (id: string) =>
    db().select().from(schema.sheetUtleggLocal).where(eq(schema.sheetUtleggLocal.dagsseddelId, id)).all().map((r) => r.id);

  // Kenneth 2026-12-05: «Bildet ble lastet opp men plutselig så ble tillegget borte i kortet».
  // Én test pr. tabell (GATE H): nettet må slå til på tillegg alene og på utlegg alene.
  it("🔴 pull-nett (o13): synced sedel med BARE usendt tillegg skrevet under kjøringen erstattes ikke", async () => {
    seedSedel({ id: "s1", dato: "2026-11-08", status: "draft", syncStatus: "pending" });
    seedSedel({ id: "s2", dato: "2026-11-09", status: "draft", syncStatus: "synced" });
    const klient = klientMedSkrivingUnderPush([okSvar("s1")], pullUtenRader("s2"), () => {
      seedTilleggOgUtlegg("s2", Date.now());
      db().delete(schema.sheetUtleggLocal).run();
    });

    await syncTimer(klient, "u1");

    expect(tilleggFor("s2")).toEqual(["tl-s2"]);
    expect(sedelFor("s2").syncStatus).toBe("pending");
  });

  it("🔴 pull-nett (o13): synced sedel med BARE usendt utlegg skrevet under kjøringen erstattes ikke", async () => {
    seedSedel({ id: "s1", dato: "2026-11-08", status: "draft", syncStatus: "pending" });
    seedSedel({ id: "s2", dato: "2026-11-09", status: "draft", syncStatus: "synced" });
    const klient = klientMedSkrivingUnderPush([okSvar("s1")], pullUtenRader("s2"), () => {
      seedTilleggOgUtlegg("s2", Date.now());
      db().delete(schema.sheetTilleggLocal).run();
    });

    await syncTimer(klient, "u1");

    expect(utleggFor("s2")).toEqual(["ut-s2"]);
    expect(sedelFor("s2").syncStatus).toBe("pending");
  });

  it("🔴 pull-nett (o13): bare sedelen med den ferske usendte linja beskyttes — nabosedelen erstattes", async () => {
    seedSedel({ id: "s1", dato: "2026-11-08", status: "draft", syncStatus: "pending" });
    seedSedel({ id: "s2", dato: "2026-11-09", status: "draft", syncStatus: "synced" });
    seedSedel({ id: "s3", dato: "2026-11-10", status: "draft", syncStatus: "synced" });
    seedTilleggOgUtlegg("s3", 1000); // gammel, usendt — utenfor vinduet
    const pull = pullUtenRader("s2");
    pull.sedler.push(serverSedel({ id: "s3", dato: "2026-11-10", status: "draft" }));
    pull.levendeSedler.push({ id: "s3", clientUuid: "s3" });
    const klient = klientMedSkrivingUnderPush([okSvar("s1")], pull, () => seedTilleggOgUtlegg("s2", Date.now()));

    await syncTimer(klient, "u1");

    expect(sedelFor("s2").syncStatus).toBe("pending");
    expect(tilleggFor("s2")).toEqual(["tl-s2"]);
    expect(sedelFor("s3").syncStatus).toBe("synced");
    expect(tilleggFor("s3")).toEqual([]);
    expect(utleggFor("s3")).toEqual([]);
  });

  // o13 punkt 1 (Kenneth 2026-12-05, «bildet til diett forsvant»): nettet gjelder også en usendt
  // linje skrevet FØR kjøringen — etter sedelens siste godtatte synk (`sistSynkronisert`), som
  // `harUsendteLinjer` (forsoningSpeil.ts). Én test pr. tabell.
  const synketSedelMedLinje = (id: string, tabell: "tillegg" | "utlegg") => {
    seedSedel({ id, dato: "2026-11-09", status: "draft", syncStatus: "synced" }); // sistSynkronisert 1000
    seedTilleggOgUtlegg(id, 5000); // usendt, skrevet etter siste synk, før kjøringen
    if (tabell === "tillegg") db().delete(schema.sheetUtleggLocal).run();
    else db().delete(schema.sheetTilleggLocal).run();
  };

  it("🔴 pull-nett (o13 p1): usendt TILLEGG skrevet etter siste synk, før kjøringen, erstattes ikke", async () => {
    synketSedelMedLinje("s-tl", "tillegg");
    await syncTimer(lagKlient(pullUtenRader("s-tl")), "u1");
    expect(tilleggFor("s-tl")).toEqual(["tl-s-tl"]);
    expect(sedelFor("s-tl").syncStatus).toBe("pending");
  });

  it("🔴 pull-nett (o13 p1): usendt UTLEGG skrevet etter siste synk, før kjøringen, erstattes ikke", async () => {
    synketSedelMedLinje("s-ut", "utlegg");
    await syncTimer(lagKlient(pullUtenRader("s-ut")), "u1");
    expect(utleggFor("s-ut")).toEqual(["ut-s-ut"]);
    expect(sedelFor("s-ut").syncStatus).toBe("pending");
  });

  it("vakt (o13 p1): linje serveren alt har i pullen holder ikke sedelen pending", async () => {
    seedSedel({ id: "s-har", dato: "2026-11-09", status: "draft", syncStatus: "synced" });
    seedTilleggOgUtlegg("s-har", 5000);
    const pull = pullUtenRader("s-har");
    const ss = pull.sedler[0] as unknown as { tillegg: unknown[]; utlegg: unknown[] };
    ss.tillegg = [{ id: "tl-s-har", projectId: "p1", tilleggId: "t1", antall: 1, kommentar: null }];
    ss.utlegg = [{ id: "ut-s-har", projectId: "p1", expenseCategoryId: "k1", belop: 250, kommentar: null, ordningVedFoering: "utlegg", foertVed: "2026-11-09T10:00:00.000Z" }];
    await syncTimer(lagKlient(pull), "u1");
    expect(sedelFor("s-har").syncStatus).toBe("synced");
    expect(tilleggFor("s-har")).toEqual(["tl-s-har"]);
    expect(utleggFor("s-har")).toEqual(["ut-s-har"]);
  });

  it("vakt (o13 p1): linje serveren avviste for godt holder ikke sedelen pending for evig — neste runde erstattes den", async () => {
    // Linja ble sendt, men serveren skrev den ikke (B118: `paaServer` = false, speilingen fjernet den
    // ikke). Push-ok-en etter at linja ble skrevet, stemplet sistSynkronisert (9000) > linjas stempel
    // (5000) → nettet slipper, pullen erstatter som før, sedelen står ikke pending runde etter runde.
    seedSedel({ id: "s-avv", dato: "2026-11-09", status: "draft", syncStatus: "synced" });
    db().update(dagsseddelLocal).set({ sistSynkronisert: 9000 }).where(eq(dagsseddelLocal.id, "s-avv")).run();
    seedTilleggOgUtlegg("s-avv", 5000, false);
    await syncTimer(lagKlient(pullUtenRader("s-avv")), "u1");
    expect(sedelFor("s-avv").syncStatus).toBe("synced");
    expect(tilleggFor("s-avv")).toEqual([]);
    expect(utleggFor("s-avv")).toEqual([]);
    // Og en andre runde endrer ingenting.
    await syncTimer(lagKlient(pullUtenRader("s-avv")), "u1");
    expect(sedelFor("s-avv").syncStatus).toBe("synced");
  });

  // o13 (Kenneth 2026-12-05, «Hele utlegget og tillegget ble borte»): rekkefølgen fra telefonen 04.12.
  // Dagen er sendt og synket. Kenneth legger til timer, tillegg + bilde og utlegg + bilde (sedelen
  // settes pending, linjene er usendte). Så Gjenåpne. Før skrev alle Gjenåpne-veiene «synced» over
  // «pending», og neste pull erstattet linjene med serverens (uten dem). Rød på develop.
  it("🔴 sendt → Gjenåpne → linjer + bilde → pull: timer, tillegg, utlegg og bildene står", async () => {
    seedSedel({ id: "s-gj", dato: "2026-11-09", status: "sent", syncStatus: "synced" });
    // Etter siste synk (1000): linjene skrives, sedelen merkes pending (markerEndretOgLes).
    seedTimerRad("tr-gj", "s-gj", 2, { sistEndretLokalt: 5000 });
    seedTilleggOgUtlegg("s-gj", 5000);
    db().insert(schema.sheetTilleggVedleggLocal).values({ id: "tv-gj", sheetTilleggId: "tl-s-gj", lokalSti: "/b1.jpg", filnavn: "b1.jpg", mimeType: "image/jpeg", sistEndretLokalt: 5000 }).run();
    db().insert(schema.sheetUtleggVedleggLocal).values({ id: "uv-gj", sheetUtleggId: "ut-s-gj", lokalSti: "/b2.jpg", filnavn: "b2.jpg", mimeType: "image/jpeg", sistEndretLokalt: 5000 }).run();
    db().update(dagsseddelLocal).set({ syncStatus: "pending", sistEndretLokalt: 5000 }).where(eq(dagsseddelLocal.id, "s-gj")).run();

    // Gjenåpne (server ok) → lokal kopi. Alle tre veiene går gjennom settSedelKladdLokalt.
    settSedelKladdLokalt(db() as unknown as Parameters<typeof settSedelKladdLokalt>[0], "s-gj");
    expect(sedelFor("s-gj")).toMatchObject({ status: "draft", syncStatus: "pending" });

    // Pull: serverens dag er kladd uten linjene (de ble aldri sendt).
    await syncTimer(lagKlient(pullUtenRader("s-gj")), "u1");

    expect(db().select().from(sheetTimerLocal).where(eq(sheetTimerLocal.dagsseddelId, "s-gj")).all().map((r) => r.id)).toEqual(["tr-gj"]);
    expect(tilleggFor("s-gj")).toEqual(["tl-s-gj"]);
    expect(utleggFor("s-gj")).toEqual(["ut-s-gj"]);
    expect(db().select().from(schema.sheetTilleggVedleggLocal).all().map((r) => r.id)).toEqual(["tv-gj"]);
    expect(db().select().from(schema.sheetUtleggVedleggLocal).all().map((r) => r.id)).toEqual(["uv-gj"]);
    expect(sedelFor("s-gj").syncStatus).toBe("pending");
  });

  it("vakt (o13): Gjenåpne på en synket sedel lar den stå synket", () => {
    seedSedel({ id: "s-gs", dato: "2026-11-09", status: "sent", syncStatus: "synced" });
    settSedelKladdLokalt(db() as unknown as Parameters<typeof settSedelKladdLokalt>[0], "s-gs");
    expect(sedelFor("s-gs")).toMatchObject({ status: "draft", syncStatus: "synced" });
  });

  it("vakt (o13): det andre nettet alene (04b26063) holder tillegg/utlegg om sedelen likevel står synced", async () => {
    seedSedel({ id: "s-n2", dato: "2026-11-09", status: "draft", syncStatus: "synced" });
    seedTilleggOgUtlegg("s-n2", 5000);
    await syncTimer(lagKlient(pullUtenRader("s-n2")), "u1");
    expect(tilleggFor("s-n2")).toEqual(["tl-s-n2"]);
    expect(utleggFor("s-n2")).toEqual(["ut-s-n2"]);
  });

  // o13 klokkeskjevhet (Kontrollør gate J): pullen stempler sistSynkronisert med SERVERENS klokke
  // (serverTidMs), linjene med TELEFONENS. Går telefonen bak, ligger en fersk linje under
  // sistSynkronisert, og nettets sistSynk-ledd ser den ikke. Kjøringsvinduet (telefonens klokke i
  // begge ender) fanger linja skrevet under kjøringen; for linja skrevet før kjøringen er det roten
  // som bærer: en skrevet linje setter sedelen pending, og pullen hopper over pending sedler helt.
  const SERVER_FORAN = () => Date.now() + 10 * 60_000;

  it("🔴 klokkeskjevhet (o13): linje skrevet under kjøringen, sistSynkronisert foran telefonen — vinduet holder den", async () => {
    seedSedel({ id: "s1", dato: "2026-11-08", status: "draft", syncStatus: "pending" });
    seedSedel({ id: "s-sk", dato: "2026-11-09", status: "draft", syncStatus: "synced" });
    db().update(dagsseddelLocal).set({ sistSynkronisert: SERVER_FORAN() }).where(eq(dagsseddelLocal.id, "s-sk")).run();
    const klient = klientMedSkrivingUnderPush([okSvar("s1")], pullUtenRader("s-sk"), () =>
      seedTilleggOgUtlegg("s-sk", Date.now()),
    );

    await syncTimer(klient, "u1");

    expect(tilleggFor("s-sk")).toEqual(["tl-s-sk"]);
    expect(utleggFor("s-sk")).toEqual(["ut-s-sk"]);
    expect(sedelFor("s-sk").syncStatus).toBe("pending");
  });

  it("🔴 klokkeskjevhet (o13): linje skrevet før kjøringen på pending sedel står, uansett klokkene", async () => {
    seedSedel({ id: "s-sk2", dato: "2026-11-09", status: "draft", syncStatus: "synced" });
    // Linja skrevet med telefonens klokke, langt under serverens sistSynkronisert; skriveveien
    // (markerEndretOgLes) setter sedelen pending — det Gjenåpne ikke lenger skriver over.
    db().update(dagsseddelLocal).set({ sistSynkronisert: SERVER_FORAN(), syncStatus: "pending" }).where(eq(dagsseddelLocal.id, "s-sk2")).run();
    seedTilleggOgUtlegg("s-sk2", 5000);

    await syncTimer(lagKlient(pullUtenRader("s-sk2")), "u1");

    expect(tilleggFor("s-sk2")).toEqual(["tl-s-sk2"]);
    expect(utleggFor("s-sk2")).toEqual(["ut-s-sk2"]);
  });

  it("vakt (o13): uten roten (sedel synced) ser nettet ikke en linje under serverens klokke — derfor bærer roten", async () => {
    seedSedel({ id: "s-sk3", dato: "2026-11-09", status: "draft", syncStatus: "synced" });
    db().update(dagsseddelLocal).set({ sistSynkronisert: SERVER_FORAN() }).where(eq(dagsseddelLocal.id, "s-sk3")).run();
    seedTilleggOgUtlegg("s-sk3", 5000);
    await syncTimer(lagKlient(pullUtenRader("s-sk3")), "u1");
    expect(tilleggFor("s-sk3")).toEqual([]);
  });

  it("vakt (o13): tillegg/utlegg serveren har (paaServer) eller fra før kjøringen erstattes fortsatt", async () => {
    seedSedel({ id: "s-paa", dato: "2026-11-09", status: "draft", syncStatus: "synced" });
    seedSedel({ id: "s-gml2", dato: "2026-11-10", status: "draft", syncStatus: "synced" });
    seedTilleggOgUtlegg("s-gml2", 1000);
    const pull = pullUtenRader("s-paa");
    pull.sedler.push(serverSedel({ id: "s-gml2", dato: "2026-11-10", status: "draft" }));
    pull.levendeSedler.push({ id: "s-gml2", clientUuid: "s-gml2" });
    seedSedel({ id: "s1", dato: "2026-11-08", status: "draft", syncStatus: "pending" });
    const klient = klientMedSkrivingUnderPush([okSvar("s1")], pull, () =>
      seedTilleggOgUtlegg("s-paa", Date.now(), true),
    );

    await syncTimer(klient, "u1");

    expect(tilleggFor("s-paa")).toEqual([]);
    expect(utleggFor("s-paa")).toEqual([]);
    expect(sedelFor("s-paa").syncStatus).toBe("synced");
    expect(tilleggFor("s-gml2")).toEqual([]);
    expect(sedelFor("s-gml2").syncStatus).toBe("synced");
  });

  it("vakt: vanlig sync uten endring under push → synced som før, tombstones ryddet", async () => {
    seedSedel({ id: "s-vanlig", dato: "2026-11-09", status: "draft", syncStatus: "pending" });
    db()
      .insert(schema.slettedeRaderLocal)
      .values({ radId: "t1", dagsseddelId: "s-vanlig", radType: "timer", slettetVed: 1000 })
      .run();
    const { klient } = lagKlientFanger([okSvar("s-vanlig")]);

    await syncTimer(klient, "u1");

    expect(sedelFor("s-vanlig").syncStatus).toBe("synced");
    expect(db().select().from(schema.slettedeRaderLocal).all()).toHaveLength(0);
  });

  it("vakt (1c): gammel rad uten versjon (før kjøringen) erstattes fortsatt av pullen", async () => {
    seedSedel({ id: "s-gml", dato: "2026-11-09", status: "draft", syncStatus: "synced" });
    seedTimerRad("r-gml", "s-gml", 5, { sistEndretLokalt: 1000 });
    const klient = lagKlient(pullUtenRader("s-gml"));

    await syncTimer(klient, "u1");

    expect(timerRaderFor("s-gml")).toHaveLength(0);
    expect(sedelFor("s-gml").syncStatus).toBe("synced");
  });
});

describe("ORDRE 36e pkt. 2 — sedel slettet i prosjektkortet", () => {
  const pull = (sedler: ServerSedel[]) => ({
    serverTid: "2026-11-09T21:10:00.000Z",
    sedler,
    levendeSedler: sedler.map((s) => ({ id: s.id, clientUuid: s.clientUuid })),
    slettevindu: { fraDato: "2026-01-01", tilDato: null },
  });

  function leggSedelTombstone(id: string) {
    db()
      .insert(schema.slettedeRaderLocal)
      .values({ radId: id, dagsseddelId: id, radType: "sedel", slettetVed: Date.now() })
      .run();
  }

  function tombstoneFor(id: string) {
    return db()
      .select()
      .from(schema.slettedeRaderLocal)
      .where(eq(schema.slettedeRaderLocal.radId, id))
      .all()[0];
  }

  /** Klient der `slett` gjør `slettSvar` og pull bærer `sedler`; fanger kall. */
  function klient(slettSvar: (id: string) => Promise<unknown>, sedler: ServerSedel[]) {
    const slettet: string[] = [];
    const pullInput: Array<{ sistSynkronisert?: string }> = [];
    const k = {
      timer: {
        dagsseddel: {
          syncBatch: { mutate: async () => ({ resultater: [] }) },
          slett: {
            mutate: async ({ id }: { id: string }) => {
              slettet.push(id);
              return slettSvar(id);
            },
          },
          hentEndringerSiden: {
            query: async (input: { sistSynkronisert?: string }) => {
              pullInput.push(input);
              return pull(sedler);
            },
          },
          hentMedId: { query: async () => ({ timer: [] }) },
        },
      },
    } as unknown as Parameters<typeof syncTimer>[0];
    return { k, slettet, pullInput };
  }

  const trpcFeil = (code: string) => Object.assign(new Error(code), { data: { code } });

  it("🔴 slettet synket draft sendes som slett, tombstonen ryddes (M3)", async () => {
    leggSedelTombstone("s-slett");
    const { k, slettet } = klient(async () => ({ id: "s-slett" }), []);

    await syncTimer(k, "u1");

    expect(slettet).toEqual(["s-slett"]);
    expect(tombstoneFor("s-slett")).toBeUndefined();
  });

  it("🔴 pull gjenoppliver ikke slettet sedel mens slett ikke er bekreftet (M4)", async () => {
    leggSedelTombstone("s-off");
    const { k } = klient(
      async () => {
        throw new Error("Network request failed");
      },
      [serverSedel({ id: "s-off", dato: "2026-11-09", status: "draft" })],
    );

    await syncTimer(k, "u1");

    expect(tombstoneFor("s-off")).toBeDefined();
    expect(sedelFor("s-off")).toBeUndefined();
  });

  it("NOT_FOUND (aldri synket) rydder tombstonen", async () => {
    leggSedelTombstone("s-ny");
    const { k } = klient(async () => {
      throw trpcFeil("NOT_FOUND");
    }, []);

    await syncTimer(k, "u1");

    expect(tombstoneFor("s-ny")).toBeUndefined();
  });

  it("🔴 avslått (sendt i mellomtiden): sedelen hentes tilbake med beskjed", async () => {
    // Eldre synket sedel gir en sistSynkronisert — avslag må likevel hente alt.
    seedSedel({ id: "s-annen", dato: "2026-11-01", status: "draft", syncStatus: "synced" });
    db()
      .update(dagsseddelLocal)
      .set({ sistSynkronisert: Date.parse("2026-11-08T00:00:00.000Z") })
      .where(eq(dagsseddelLocal.id, "s-annen"))
      .run();
    leggSedelTombstone("s-sendt");
    const { k, pullInput } = klient(
      async () => {
        throw trpcFeil("PRECONDITION_FAILED");
      },
      [
        serverSedel({ id: "s-annen", dato: "2026-11-01", status: "draft" }),
        serverSedel({ id: "s-sendt", dato: "2026-11-09", status: "sent" }),
      ],
    );

    await syncTimer(k, "u1");

    expect(tombstoneFor("s-sendt")).toBeUndefined();
    expect(pullInput[0]?.sistSynkronisert).toBeUndefined();
    expect(sedelFor("s-sendt")?.status).toBe("sent");
    expect(sedelFor("s-sendt")?.feilmelding).toBe("timer.sync.slettAvslaatt");
  });

  it("vakt: uten sedel-tombstone kalles ikke slett, pull bruker sistSynkronisert", async () => {
    seedSedel({ id: "s-vanlig", dato: "2026-11-01", status: "draft", syncStatus: "synced" });
    db()
      .update(dagsseddelLocal)
      .set({ sistSynkronisert: Date.parse("2026-11-08T00:00:00.000Z") })
      .where(eq(dagsseddelLocal.id, "s-vanlig"))
      .run();
    const { k, slettet, pullInput } = klient(async () => ({}), []);

    await syncTimer(k, "u1");

    expect(slettet).toEqual([]);
    expect(pullInput[0]?.sistSynkronisert).toBe("2026-11-08T00:00:00.000Z");
  });
});

describe("Telefontest B funn 5 — lokale maskinlinjer følger raden som vant", () => {
  function seedMaskin(id: string, sheetTimerId: string | null, byggeplassId: string | null) {
    db()
      .insert(schema.sheetMachineLocal)
      .values({
        id,
        dagsseddelId: "sheet-r5",
        sheetTimerId,
        projectId: "p1",
        vehicleId: "v1",
        byggeplassId,
        externalCostObjectId: null,
        timer: 2,
        sistEndretLokalt: 1000,
      })
      .run();
  }
  function maskin(id: string) {
    return db()
      .select()
      .from(schema.sheetMachineLocal)
      .where(eq(schema.sheetMachineLocal.id, id))
      .get();
  }
  const serverPc = (relinketFra?: string[]) => ({
    id: "pc",
    projectId: "p1",
    byggeplassId: null,
    lonnsartId: "l1",
    aktivitetId: "a1",
    externalCostObjectId: null,
    timer: 7.5,
    fraTid: "07:00",
    tilTid: "15:00",
    beskrivelse: null,
    pauseMin: 0,
    updatedAt: "2026-11-13T11:00:00.000Z",
    ...(relinketFra ? { relinketFra } : {}),
  });

  function seedMobRad() {
    db()
      .update(sheetTimerLocal)
      .set({ byggeplassId: "b12", fraTid: "08:00", tilTid: "14:00" })
      .where(eq(sheetTimerLocal.id, "mob"))
      .run();
  }

  it("🔴 PC-valget: maskinen på mobilraden flyttes til PC-raden (ikke «Uten rad») og får radens byggeplass", () => {
    seedSedel({ id: "sheet-r5", dato: "2026-11-05", status: "draft", syncStatus: "conflict" });
    seedTimerRad("mob", "sheet-r5", 6);
    seedMobRad();
    seedMaskin("m1", "mob", "b12");
    seedMaskin("m2", "annen", "b12");

    anvendForsonetLokalt("sheet-r5", [serverPc(["mob"])], 9_000_000);

    expect(maskin("m1")?.sheetTimerId).toBe("pc");
    expect(maskin("m1")?.byggeplassId).toBe(null);
    // Negativkontroll: linje på en rad som ikke var paret, røres ikke.
    expect(maskin("m2")?.sheetTimerId).toBe("annen");
    expect(maskin("m2")?.byggeplassId).toBe("b12");
  });

  it("eldre API (uten relinketFra) tåles: ingen relink, ingen krasj", () => {
    seedSedel({ id: "sheet-r5", dato: "2026-11-05", status: "draft", syncStatus: "conflict" });
    seedTimerRad("mob", "sheet-r5", 6);
    seedMobRad();
    seedMaskin("m1", "mob", "b12");

    anvendForsonetLokalt("sheet-r5", [serverPc()], 9_000_000);

    expect(maskin("m1")?.sheetTimerId).toBe("mob");
    expect(maskin("m1")?.byggeplassId).toBe("b12");
  });

  // Varer: serveren relinker ikke varer (de er ikke sendt før sedelen er synced,
  // vareforbrukSync.ts). Ventende lokale varelinjer følger raden som vant lokalt.
  function seedVare(id: string, sheetTimerId: string | null, syncStatus: "pending" | "synced" = "pending") {
    db()
      .insert(schema.vareforbrukLocal)
      .values({
        id,
        userId: "u1",
        organizationId: "o1",
        sheetId: "sheet-r5",
        projectId: "p1",
        dato: "2026-11-05",
        vareId: "vare-1",
        vareNavn: "Pukk 6-32",
        enhet: "tonn",
        antall: 3,
        byggeplassId: "b12",
        externalCostObjectId: null,
        sheetTimerId,
        syncStatus,
        sistEndretLokalt: 1000,
      })
      .run();
  }
  function vare(id: string) {
    return db().select().from(schema.vareforbrukLocal).where(eq(schema.vareforbrukLocal.id, id)).get();
  }

  it("🔴 PC-valget: ventende vare på mobilraden peker på PC-raden, og sendingen bærer ny sheetTimerId", () => {
    seedSedel({ id: "sheet-r5", dato: "2026-11-05", status: "draft", syncStatus: "conflict" });
    seedTimerRad("mob", "sheet-r5", 6);
    seedMobRad();
    seedVare("v1", "mob");
    seedVare("v2", "annen");

    anvendForsonetLokalt("sheet-r5", [serverPc(["mob"])], 9_000_000);

    expect(vare("v1")?.sheetTimerId).toBe("pc");
    expect(vare("v1")?.byggeplassId).toBe(null);
    const sending = planleggVaresending(
      vare("v1")!,
      { id: "sheet-r5", projectId: "p1", syncStatus: "synced" },
      [{ id: "pc", projectId: "p1" }],
    );
    expect(sending.handling === "send" && sending.input.sheetTimerId).toBe("pc");
    // Negativkontroll: vare på en rad som ikke var paret, røres ikke.
    expect(vare("v2")?.sheetTimerId).toBe("annen");
    expect(vare("v2")?.byggeplassId).toBe("b12");
  });

  it("vare som allerede er sendt (synced) røres ikke — serveren eier den", () => {
    seedSedel({ id: "sheet-r5", dato: "2026-11-05", status: "draft", syncStatus: "conflict" });
    seedTimerRad("mob", "sheet-r5", 6);
    seedMobRad();
    seedVare("v3", "mob", "synced");

    anvendForsonetLokalt("sheet-r5", [serverPc(["mob"])], 9_000_000);

    expect(vare("v3")?.sheetTimerId).toBe("mob");
  });
});

describe("Telefontest A funn 1 — tillegg/utlegg/maskin pushes etter forsoning når serveren ikke skrev dem", () => {
  // Kortbyttet (Endre kort) skjedde ETTER siste godtatte push (sistSynkronisert 1000).
  const ENDRET = 5000;
  const FORSONT = 9_000_000;

  function seedLinjer(sheetId: string) {
    db()
      .insert(schema.sheetTilleggLocal)
      .values({
        id: "tl-1",
        dagsseddelId: sheetId,
        projectId: "p2",
        byggeplassId: "b12",
        tilleggId: "t1",
        antall: 1,
        sistEndretLokalt: ENDRET,
      })
      .run();
    db()
      .insert(schema.sheetUtleggLocal)
      .values({
        id: "ut-1",
        dagsseddelId: sheetId,
        projectId: "p2",
        byggeplassId: "b12",
        expenseCategoryId: "k1",
        belop: 250,
        ordningVedFoering: "utlegg",
        foertVed: Date.parse("2026-11-05T10:00:00.000Z"),
        sistEndretLokalt: ENDRET,
      })
      .run();
  }

  const serverRad = {
    id: "r1",
    projectId: "p2",
    byggeplassId: "b12",
    lonnsartId: "l1",
    aktivitetId: "a1",
    externalCostObjectId: null,
    timer: 7.5,
    fraTid: "07:00",
    tilTid: "15:00",
    beskrivelse: null,
    pauseMin: 0,
    updatedAt: "2026-11-13T11:00:00.000Z",
  };

  function overlappSvar(sheetId: string, ekstra: Record<string, unknown>): PushResultat {
    return {
      clientUuid: sheetId,
      resultat: "conflict",
      aarsak: "overlapp",
      serverData: {
        id: sheetId,
        clientUuid: sheetId,
        status: "draft",
        lederKommentar: null,
        attestertVed: null,
        updatedAt: "2026-11-13T10:00:00.000Z",
        ...ekstra,
      } as PushResultat["serverData"],
    };
  }

  async function pushOgForson(sheetId: string, svar: PushResultat) {
    await syncTimer(lagKlient(tomtPull, [svar]), "u1");
    expect(sedelFor(sheetId).syncStatus).toBe("conflict");
    anvendForsonetLokalt(sheetId, [serverRad], FORSONT);
    bekreftConflict(sheetId);
  }

  function pushUtlegg(fanget: { input: unknown }) {
    const inp = fanget.input as {
      sedler: Array<{
        tillegg: Array<{ id: string; projectId: string | null; byggeplassId: string | null }>;
        utlegg: Array<{ id: string; projectId: string | null; byggeplassId: string | null }>;
      }>;
    };
    return inp.sedler[0]!;
  }

  it("🔴 (a) tidlig overlapp (skrevet: false): sedelen blir pending, og neste push bærer utlegg og tillegg på nytt kort", async () => {
    seedSedel({ id: "s1", dato: "2026-11-05", status: "draft", syncStatus: "pending" });
    seedTimerRad("r1", "s1", 7.5, { sistEndretLokalt: ENDRET });
    seedLinjer("s1");

    await pushOgForson("s1", overlappSvar("s1", { rader: [], hoppetOver: [], skrevet: false }));

    const s = sedelFor("s1");
    expect(s.syncStatus).toBe("pending");
    expect(s.konfliktAarsak).toBe(null);

    const { klient, fanget } = lagKlientFanger([
      { clientUuid: "s1", resultat: "ok", serverData: { id: "s1", status: "draft", lederKommentar: null, attestertVed: null, updatedAt: "2026-11-13T12:00:00.000Z" } },
    ]);
    const res = await syncTimer(klient, "u1");
    const p = pushUtlegg(fanget);
    expect(p.utlegg.map((u) => [u.id, u.projectId, u.byggeplassId])).toEqual([["ut-1", "p2", "b12"]]);
    expect(p.tillegg.map((t) => [t.id, t.projectId, t.byggeplassId])).toEqual([["tl-1", "p2", "b12"]]);
    // Timer-raden har serverens versjon fra forsoningen → uomstridt, ikke endret lokalt.
    const t = pushTimer(fanget).timer.find((r) => r.id === "r1")!;
    expect(t.serverVersjon).toBe("2026-11-13T11:00:00.000Z");
    expect(t.endretLokalt).toBe(false);
    expect(res.push.ok).toBe(1);
    expect(sedelFor("s1").syncStatus).toBe("synced");
  });

  it("🔴 (a) A-1a (dagen ført på PC først, sedelen aldri synket): pending etter forsoning", async () => {
    seedSedel({ id: "lok", dato: "2026-11-05", status: "draft", syncStatus: "pending" });
    db().update(dagsseddelLocal).set({ sistSynkronisert: null }).where(eq(dagsseddelLocal.id, "lok")).run();
    seedTimerRad("r1", "lok", 7.5, { sistEndretLokalt: ENDRET });
    seedLinjer("lok");

    const svar = overlappSvar("lok", { skrevet: false });
    svar.serverData = { ...svar.serverData!, id: "srv", clientUuid: "srv" };
    await syncTimer(lagKlient(tomtPull, [svar]), "u1");
    expect(sedelFor("srv").syncStatus).toBe("conflict");
    anvendForsonetLokalt("srv", [serverRad], FORSONT);
    bekreftConflict("srv");

    expect(sedelFor("srv").syncStatus).toBe("pending");
  });

  it("negativkontroll: avvik-veien (skrevet: true) skrev utlegg og tillegg → synced, ingen ekstra push", async () => {
    seedSedel({ id: "s1", dato: "2026-11-05", status: "draft", syncStatus: "pending" });
    seedTimerRad("r1", "s1", 7.5, { sistEndretLokalt: ENDRET });
    seedLinjer("s1");

    await pushOgForson("s1", overlappSvar("s1", { rader: [], hoppetOver: [], skrevet: true }));

    expect(sedelFor("s1").syncStatus).toBe("synced");
  });

  it("negativkontroll: tidlig overlapp på en sedel uten tillegg, utlegg og maskin → synced som i dag", async () => {
    seedSedel({ id: "s1", dato: "2026-11-05", status: "draft", syncStatus: "pending" });
    seedTimerRad("r1", "s1", 7.5, { sistEndretLokalt: ENDRET });

    await pushOgForson("s1", overlappSvar("s1", { rader: [], hoppetOver: [], skrevet: false }));

    expect(sedelFor("s1").syncStatus).toBe("synced");
  });

  it("negativkontroll: eldre API uten skrevet-feltet → synced som i dag (ingen regresjon)", async () => {
    seedSedel({ id: "s1", dato: "2026-11-05", status: "draft", syncStatus: "pending" });
    seedTimerRad("r1", "s1", 7.5, { sistEndretLokalt: ENDRET });
    seedLinjer("s1");

    await pushOgForson("s1", overlappSvar("s1", { rader: [], hoppetOver: [] }));

    expect(sedelFor("s1").syncStatus).toBe("synced");
  });

  it("tombstone for et utlegg slettet etter siste godtatte push teller også (tidlig overlapp → pending)", async () => {
    seedSedel({ id: "s1", dato: "2026-11-05", status: "draft", syncStatus: "pending" });
    seedTimerRad("r1", "s1", 7.5, { sistEndretLokalt: ENDRET });
    db()
      .insert(schema.slettedeRaderLocal)
      .values({ radId: "ut-gammel", dagsseddelId: "s1", radType: "utlegg", slettetVed: ENDRET })
      .run();

    await pushOgForson("s1", overlappSvar("s1", { rader: [], hoppetOver: [], skrevet: false }));

    expect(sedelFor("s1").syncStatus).toBe("pending");
  });
});

describe("Telefontest A funn 2 — kvitteringen står til serveren har bekreftet den", () => {
  const SERVER_TID = "2026-11-13T12:00:00.000Z";

  function vedleggFor(tabell: "utlegg" | "tillegg", id: string) {
    const t = tabell === "utlegg" ? schema.sheetUtleggVedleggLocal : schema.sheetTilleggVedleggLocal;
    return db().select().from(t).where(eq(t.id, id)).all()[0];
  }

  it("pull: vedlegg serveren har, merkes registrert (insert og update)", async () => {
    // Et lokalt vedlegg som serveren nå også har (update-veien).
    db()
      .insert(schema.sheetUtleggVedleggLocal)
      .values({
        id: "v-upd",
        sheetUtleggId: "ut-p",
        lokalSti: null,
        serverUrl: null,
        filnavn: "a.jpg",
        mimeType: "image/jpeg",
        sistEndretLokalt: 1,
      })
      .run();
    const vedlegg = (id: string) => ({ id, fileUrl: `/uploads/privat/${id}.jpg`, fileName: `${id}.jpg`, mimeType: "image/jpeg", fileSize: 10 });
    const sedel = serverSedel({
      id: "s-pull",
      dato: "2026-11-13",
      utlegg: [
        {
          id: "ut-p",
          projectId: "p1",
          expenseCategoryId: "k1",
          belop: 100,
          kommentar: null,
          ordningVedFoering: "utlegg",
          foertVed: "2026-11-13T08:00:00.000Z",
          vedlegg: [vedlegg("v-upd"), vedlegg("v-ny")],
        },
      ],
    });
    await syncTimer(
      lagKlient({ ...tomtPull, serverTid: SERVER_TID, sedler: [sedel], levendeSedler: [{ id: "s-pull" }] }),
      "u1",
    );
    expect(vedleggFor("utlegg", "v-upd")?.registrert).toBe(Date.parse(SERVER_TID));
    expect(vedleggFor("utlegg", "v-ny")?.registrert).toBe(Date.parse(SERVER_TID));
  });

  describe("redning av kvitteringer serveren aldri fikk registrert", () => {
    type Kall = { prosedyre: string; input: Record<string, unknown> };

    function klientMedVedlegg(kall: Kall[], feil = false) {
      const k = lagKlient(tomtPull) as unknown as {
        timer: { dagsseddel: Record<string, unknown> };
      };
      for (const prosedyre of ["tilfoyUtleggVedlegg", "tilfoyTilleggVedlegg"]) {
        k.timer.dagsseddel[prosedyre] = {
          mutate: async (input: Record<string, unknown>) => {
            kall.push({ prosedyre, input });
            if (feil) throw Object.assign(new Error("NOT_FOUND"), { data: { code: "NOT_FOUND" } });
            return { id: input.id };
          },
        };
      }
      return k as unknown as Parameters<typeof syncTimer>[0];
    }

    function seedUtleggMedVedlegg(o: {
      sedelId: string;
      status: "draft" | "sent" | "returned" | "accepted";
      vedleggId: string;
      serverUrl: string | null;
      registrert: number | null;
    }) {
      seedSedel({ id: o.sedelId, dato: "2026-11-05", status: o.status, syncStatus: "synced" });
      db()
        .insert(schema.sheetUtleggLocal)
        .values({
          id: `ut-${o.vedleggId}`,
          dagsseddelId: o.sedelId,
          projectId: "p1",
          expenseCategoryId: "k1",
          belop: 250,
          ordningVedFoering: "utlegg",
          foertVed: Date.parse("2026-11-05T10:00:00.000Z"),
          sistEndretLokalt: 1000,
        })
        .run();
      db()
        .insert(schema.sheetUtleggVedleggLocal)
        .values({
          id: o.vedleggId,
          sheetUtleggId: `ut-${o.vedleggId}`,
          lokalSti: null,
          serverUrl: o.serverUrl,
          filnavn: `${o.vedleggId}.jpg`,
          mimeType: "image/jpeg",
          filstorrelse: 321,
          sistEndretLokalt: 1000,
          registrert: o.registrert,
        })
        .run();
    }

    it("registrerer et opplastet, ubekreftet vedlegg på en åpen sedel og merker det registrert", async () => {
      seedUtleggMedVedlegg({ sedelId: "s-r", status: "draft", vedleggId: "v-r", serverUrl: "/uploads/privat/r.jpg", registrert: null });
      db()
        .insert(schema.sheetTilleggLocal)
        .values({ id: "tl-r", dagsseddelId: "s-r", projectId: "p1", tilleggId: "t1", antall: 1, sistEndretLokalt: 1000 })
        .run();
      db()
        .insert(schema.sheetTilleggVedleggLocal)
        .values({ id: "vt-r", sheetTilleggId: "tl-r", lokalSti: null, serverUrl: "/uploads/privat/t.jpg", filnavn: "t.jpg", mimeType: "image/jpeg", filstorrelse: 9, sistEndretLokalt: 1000 })
        .run();
      const kall: Kall[] = [];
      await syncTimer(klientMedVedlegg(kall), "u1");
      expect(kall).toEqual([
        {
          prosedyre: "tilfoyUtleggVedlegg",
          input: { id: "v-r", sheetUtleggId: "ut-v-r", fileUrl: "/uploads/privat/r.jpg", fileName: "v-r.jpg", mimeType: "image/jpeg", fileSize: 321 },
        },
        {
          prosedyre: "tilfoyTilleggVedlegg",
          input: { id: "vt-r", sheetTilleggId: "tl-r", fileUrl: "/uploads/privat/t.jpg", fileName: "t.jpg", mimeType: "image/jpeg", fileSize: 9 },
        },
      ]);
      expect(vedleggFor("utlegg", "v-r")?.registrert).toBeGreaterThan(0);
      expect(vedleggFor("tillegg", "vt-r")?.registrert).toBeGreaterThan(0);
    });

    it("feil fra serveren svelges — vedlegget står ubekreftet til neste sync", async () => {
      seedUtleggMedVedlegg({ sedelId: "s-f", status: "returned", vedleggId: "v-f", serverUrl: "/uploads/privat/f.jpg", registrert: null });
      const kall: Kall[] = [];
      const res = await syncTimer(klientMedVedlegg(kall, true), "u1");
      expect(kall).toHaveLength(1);
      expect(res.feil).toBeUndefined();
      expect(vedleggFor("utlegg", "v-f")?.registrert).toBeNull();
    });

    it("negativkontroll: registrert, ikke opplastet eller innsendt sedel røres ikke", async () => {
      seedUtleggMedVedlegg({ sedelId: "s-1", status: "draft", vedleggId: "v-reg", serverUrl: "/uploads/privat/a.jpg", registrert: 1234 });
      seedUtleggMedVedlegg({ sedelId: "s-2", status: "draft", vedleggId: "v-venter", serverUrl: null, registrert: null });
      seedUtleggMedVedlegg({ sedelId: "s-3", status: "sent", vedleggId: "v-sendt", serverUrl: "/uploads/privat/c.jpg", registrert: null });
      const kall: Kall[] = [];
      await syncTimer(klientMedVedlegg(kall), "u1");
      expect(kall).toEqual([]);
      expect(vedleggFor("utlegg", "v-reg")?.registrert).toBe(1234);
    });

    it("pushEnSedel (kunSedelId) redder ikke — kun full sync", async () => {
      seedUtleggMedVedlegg({ sedelId: "s-e", status: "draft", vedleggId: "v-e", serverUrl: "/uploads/privat/e.jpg", registrert: null });
      const kall: Kall[] = [];
      await pushEnSedel(klientMedVedlegg(kall), "u1", "s-e");
      expect(kall).toEqual([]);
    });
  });
});

describe("M2 RETUR 2 D — ny linje stoppet på stengt kort forsvinner aldri stille (B118)", () => {
  const okMedHopp = (sheetId: string, timer: string[], tillegg: string[], maskin: string[]) =>
    ({
      clientUuid: sheetId,
      resultat: "ok",
      serverData: {
        id: sheetId, status: "returned", lederKommentar: null, attestertVed: null,
        updatedAt: "2026-12-03T10:00:00.000Z", rader: [], hoppetOver: timer,
        hoppetOverRader: { tillegg, maskin },
      },
    }) as unknown as PushResultat;
  const seedTillegg = (id: string, sheetId: string, paaServer: boolean | null) =>
    db().insert(schema.sheetTilleggLocal)
      .values({ id, dagsseddelId: sheetId, projectId: "p1", tilleggId: "t1", antall: 1, paaServer, sistEndretLokalt: 1000 })
      .run();
  const seedMaskin = (id: string, sheetId: string, paaServer: boolean | null) =>
    db().insert(schema.sheetMachineLocal)
      .values({ id, dagsseddelId: sheetId, projectId: "p1", vehicleId: "v1", timer: 1, paaServer, sistEndretLokalt: 1000 })
      .run();
  const tillegg = (id: string) => db().select().from(schema.sheetTilleggLocal).where(eq(schema.sheetTilleggLocal.id, id)).all()[0];
  const maskin = (id: string) => db().select().from(schema.sheetMachineLocal).where(eq(schema.sheetMachineLocal.id, id)).all()[0];

  it("ny timer-, tillegg- og maskinlinje som serveren ikke har → linjene borte, dagen viser PC-ens melding", async () => {
    seedSedel({ id: "sheet-d1", dato: "2026-12-01", status: "returned", syncStatus: "pending" });
    seedTimerRad("ny-timer", "sheet-d1", 1, { serverVersjon: null });
    seedTillegg("ny-tl", "sheet-d1", null);
    seedMaskin("ny-ma", "sheet-d1", null);
    const { klient } = lagKlientFanger([okMedHopp("sheet-d1", ["ny-timer"], ["ny-tl"], ["ny-ma"])]);
    await syncTimer(klient, "u1");
    expect(timerRad("ny-timer")).toBeUndefined();
    expect(tillegg("ny-tl")).toBeUndefined();
    expect(maskin("ny-ma")).toBeUndefined();
    const s = sedelFor("sheet-d1");
    expect(s.syncStatus).toBe("synced");
    expect(feilmeldingTekst((k) => k, s.feilmelding)).toBe("timer.feil.harAttestertLinje");
  });

  it("bare tillegg stoppet → samme melding (paaServer settes ikke på en hoppet linje)", async () => {
    seedSedel({ id: "sheet-d2", dato: "2026-12-02", status: "returned", syncStatus: "pending" });
    seedTillegg("ny-tl2", "sheet-d2", null);
    const { klient } = lagKlientFanger([okMedHopp("sheet-d2", [], ["ny-tl2"], [])]);
    await syncTimer(klient, "u1");
    expect(tillegg("ny-tl2")).toBeUndefined();
    expect(feilmeldingTekst((k) => k, sedelFor("sheet-d2").feilmelding)).toBe("timer.feil.harAttestertLinje");
  });

  it("bare ny timerlinje stoppet → samme melding", async () => {
    seedSedel({ id: "sheet-d4", dato: "2026-12-04", status: "returned", syncStatus: "pending" });
    seedTimerRad("ny-timer4", "sheet-d4", 1, { serverVersjon: null });
    const { klient } = lagKlientFanger([okMedHopp("sheet-d4", ["ny-timer4"], [], [])]);
    await syncTimer(klient, "u1");
    expect(timerRad("ny-timer4")).toBeUndefined();
    expect(feilmeldingTekst((k) => k, sedelFor("sheet-d4").feilmelding)).toBe("timer.feil.harAttestertLinje");
  });

  it("R8: linje slettet på PC (var på serveren) → slettes lokalt uten melding", async () => {
    seedSedel({ id: "sheet-d3", dato: "2026-12-03", status: "returned", syncStatus: "pending" });
    seedTimerRad("gml-timer", "sheet-d3", 1, { serverVersjon: "V1" });
    seedTillegg("gml-tl", "sheet-d3", true);
    seedMaskin("gml-ma", "sheet-d3", true);
    const { klient } = lagKlientFanger([okMedHopp("sheet-d3", ["gml-timer"], ["gml-tl"], ["gml-ma"])]);
    await syncTimer(klient, "u1");
    expect(timerRad("gml-timer")).toBeUndefined();
    expect(tillegg("gml-tl")).toBeUndefined();
    expect(maskin("gml-ma")).toBeUndefined();
    expect(sedelFor("sheet-d3").feilmelding).toBeNull();
  });

  it("meldingen vises i prosjektkortets gule banner (synket dag med feilmelding)", () => {
    const k = fs
      .readFileSync(path.join(__dirname, "..", "..", "app/timer/[id]/prosjektkort.tsx"), "utf8")
      .replace(/\s+/g, " ");
    expect(k).toContain('{sedel.syncStatus === "synced" && sedel.feilmelding && (');
  });
});

describe("M2 DIAGNOSE — «Returnert» henger ikke igjen etter ny sending (regel 5 på telefonen)", () => {
  // Rot: push-ok setter sistSynkronisert = nå, så delta-pullen henter aldri dagen telefonen selv sendte;
  // serverens `nullstillReturnerte` (returnert → pending) nådde aldri de lokale kolonnene.
  const okSvar = (sheetId: string, status: string, rader: string[]) =>
    ({
      clientUuid: sheetId,
      resultat: "ok",
      serverData: {
        id: sheetId, status, lederKommentar: null, attestertVed: null, updatedAt: "2026-12-03T10:00:00.000Z",
        rader: rader.map((id) => ({ id, updatedAt: "V_ny" })), hoppetOver: [],
      },
    }) as unknown as PushResultat;
  const settStatus = (id: string, sheetId: string, status: string) => {
    db().update(sheetTimerLocal).set({ attestertStatus: status }).where(eq(sheetTimerLocal.id, id)).run();
    void sheetId;
  };
  const seedTl = (id: string, sheetId: string, status: string) =>
    db().insert(schema.sheetTilleggLocal)
      .values({ id, dagsseddelId: sheetId, projectId: "p1", tilleggId: "t1", antall: 1, attestertStatus: status, sistEndretLokalt: 1000 })
      .run();
  const seedMa = (id: string, sheetId: string, status: string) =>
    db().insert(schema.sheetMachineLocal)
      .values({ id, dagsseddelId: sheetId, projectId: "p1", vehicleId: "v1", timer: 1, attestertStatus: status, sistEndretLokalt: 1000 })
      .run();
  const status = (tabell: typeof schema.sheetTilleggLocal | typeof schema.sheetMachineLocal, id: string) =>
    db().select().from(tabell).where(eq(tabell.id, id)).all()[0]?.attestertStatus;

  it("dagen sendt på nytt (server «sent») → returnerte linjer står som «pending» lokalt; attestert urørt", async () => {
    seedSedel({ id: "sheet-r1", dato: "2026-11-30", status: "sent", syncStatus: "pending" });
    seedTimerRad("r1-ret", "sheet-r1", 2, { serverVersjon: "V1" });
    seedTimerRad("r1-att", "sheet-r1", 4, { serverVersjon: "V2" });
    settStatus("r1-ret", "sheet-r1", "returnert");
    settStatus("r1-att", "sheet-r1", "attestert");
    seedTl("r1-tl", "sheet-r1", "returnert");
    seedMa("r1-ma", "sheet-r1", "returnert");
    const { klient } = lagKlientFanger([okSvar("sheet-r1", "sent", ["r1-ret"])]);
    await syncTimer(klient, "u1");
    expect(timerRad("r1-ret")?.attestertStatus).toBe("pending");
    expect(timerRad("r1-att")?.attestertStatus).toBe("attestert");
    expect(status(schema.sheetTilleggLocal, "r1-tl")).toBe("pending");
    expect(status(schema.sheetMachineLocal, "r1-ma")).toBe("pending");
  });

  it("dagen lagret som returnert (server «returned») → «returnert» står", async () => {
    seedSedel({ id: "sheet-r2", dato: "2026-11-29", status: "returned", syncStatus: "pending" });
    seedTimerRad("r2-ret", "sheet-r2", 2, { serverVersjon: "V1" });
    settStatus("r2-ret", "sheet-r2", "returnert");
    seedTl("r2-tl", "sheet-r2", "returnert");
    const { klient } = lagKlientFanger([okSvar("sheet-r2", "returned", ["r2-ret"])]);
    await syncTimer(klient, "u1");
    expect(timerRad("r2-ret")?.attestertStatus).toBe("returnert");
    expect(status(schema.sheetTilleggLocal, "r2-tl")).toBe("returnert");
  });
});

describe("M2 + M1 RETUR 3 — pullen bruker markøren fra før pushen (delta-pull henter dagen telefonen sendte)", () => {
  // Rot (DIAGNOSE): push-ok stempler sedelen med telefonens `Date.now()`; markøren (høyeste
  // `sistSynkronisert`) ble lest etter pushen og gikk forbi serverens `updatedAt`.
  const SERVER_ENDRET = "2020-01-01T00:00:00.000Z"; // før Date.now() — et telefonstempel ville hoppet over
  const SERVER_TID = "2020-01-01T00:00:05.000Z";
  const serverRad = (id: string, attestertStatus: string) => ({
    id, projectId: "p1", lonnsartId: "l1", aktivitetId: "a1", externalCostObjectId: null, timer: 4,
    fraTid: "07:00", tilTid: "11:00", beskrivelse: null, byggeplassId: null, pauseMin: 0,
    attestertStatus, updatedAt: SERVER_ENDRET,
  });
  /** Pull som serveren: bare sedler med `updatedAt > sistSynkronisert`. */
  function klientMedMarkor(sheetId: string) {
    const siden: Array<string | undefined> = [];
    const klient = {
      timer: {
        dagsseddel: {
          syncBatch: {
            mutate: async () => ({
              resultater: [{
                clientUuid: sheetId, resultat: "ok",
                serverData: { id: sheetId, status: "sent", lederKommentar: null, attestertVed: null, updatedAt: SERVER_ENDRET,
                  rader: [{ id: "m-ny", updatedAt: SERVER_ENDRET }], hoppetOver: [] },
              }],
            }),
          },
          hentEndringerSiden: {
            query: async (inp: { sistSynkronisert?: string }) => {
              siden.push(inp.sistSynkronisert);
              const med = !inp.sistSynkronisert || Date.parse(inp.sistSynkronisert) < Date.parse(SERVER_ENDRET);
              return {
                ...tomtPull,
                serverTid: SERVER_TID,
                sedler: med
                  ? [serverSedel({ id: sheetId, dato: "2026-12-02", status: "sent",
                      timer: [serverRad("m-att", "attestert"), serverRad("m-ny", "pending")] })]
                  : [],
              };
            },
          },
          hentMedId: { query: async () => ({ timer: [] }) },
        },
      },
    } as unknown as Parameters<typeof syncTimer>[0];
    return { klient, siden };
  }

  it("🔴 status serveren satte (attestert før pushen, ukjent for telefonen) kommer ned i samme synk", async () => {
    seedSedel({ id: "sheet-m1", dato: "2026-12-02", status: "sent", syncStatus: "pending" });
    seedTimerRad("m-att", "sheet-m1", 4, { serverVersjon: "V1" });
    seedTimerRad("m-ny", "sheet-m1", 2);
    const { klient, siden } = klientMedMarkor("sheet-m1");
    await syncTimer(klient, "u1");
    // Markøren pullen fikk, er den fra FØR pushen (seedet 1000), ikke push-stempelet.
    expect(siden).toEqual([new Date(1000).toISOString()]);
    expect(timerRad("m-att")?.attestertStatus).toBe("attestert");
    // Etter pullen står markøren på serverens tid — neste delta-pull henter ikke dagen på nytt.
    expect(sedelFor("sheet-m1")?.sistSynkronisert).toBe(Date.parse(SERVER_TID));
    expect(sedelFor("sheet-m1")?.syncStatus).toBe("synced");
  });

  it("kontroll: push-ok stempler fortsatt med telefonens tid («siste godtatte push», harUsendteLinjer)", async () => {
    seedSedel({ id: "sheet-m2", dato: "2026-12-01", status: "sent", syncStatus: "pending" });
    seedTimerRad("m-ny", "sheet-m2", 2);
    const foer = Date.now();
    const { klient } = lagKlientFanger([
      { clientUuid: "sheet-m2", resultat: "ok",
        serverData: { id: "sheet-m2", status: "sent", lederKommentar: null, attestertVed: null, updatedAt: SERVER_ENDRET } } as PushResultat,
    ]);
    await syncTimer(klient, "u1");
    expect(sedelFor("sheet-m2")?.sistSynkronisert ?? 0).toBeGreaterThanOrEqual(foer);
  });
});

// ORDRE 2026-12-08 «MÅL OG RETT: tillegg forsvinner ved pull før det er synket». FASIT: «jeg slettet
// ingen kort» (Kenneth 2026-12-08). Hypotesen: pullen (radstatningen) sletter et lokalt tillegg som
// ikke er sendt. Rekkefølgene under bruker prosjektkortets skrivevei: `skrivLonnstillegg` + det
// `markerEndretOgLes` gjør (sedelen pending, sistEndretLokalt = nå) i samme synkrone tikk.
describe("ORDRE 2026-12-08 — lokalt tillegg, ikke sendt → pull", () => {
  const SERVER_FORAN = Date.now() + 10 * 60_000; // verste klokke: serveren 10 min foran telefonen
  const pullUten = (id: string) => ({
    serverTid: new Date(SERVER_FORAN).toISOString(),
    sedler: [serverSedel({ id, dato: "2026-12-08", status: "draft" })],
    levendeSedler: [{ id, clientUuid: id }],
    slettevindu: { fraDato: "2026-01-01", tilDato: null },
  });
  const okSvar = (id: string): PushResultat =>
    ({
      clientUuid: id,
      resultat: "ok",
      serverData: { id, status: "draft", lederKommentar: null, attestertVed: null, updatedAt: "2026-12-08T10:00:00.000Z", rader: [] },
    }) as unknown as PushResultat;
  const synketSedel = (id: string) => {
    seedSedel({ id, dato: "2026-12-08", status: "draft", syncStatus: "synced" });
    db().update(dagsseddelLocal).set({ sistSynkronisert: SERVER_FORAN }).where(eq(dagsseddelLocal.id, id)).run();
  };
  /** Prosjektkortets «+ Tillegg»: linja skrives, sedelen merkes endret (markerEndretOgLes). */
  const lagreTillegg = (sheetId: string, lokalId: string, merk = true) => {
    skrivLonnstillegg(db() as unknown as Parameters<typeof skrivLonnstillegg>[0], sheetId, { lokalId, projectId: "p1", tilleggId: "t1", antall: 1, kommentar: null }, Date.now());
    if (merk) {
      db().update(dagsseddelLocal).set({ sistEndretLokalt: Date.now(), syncStatus: "pending" }).where(eq(dagsseddelLocal.id, sheetId)).run();
    }
  };
  const lagreMaskin = (sheetId: string, id: string) => {
    db().insert(schema.sheetMachineLocal).values({ id, dagsseddelId: sheetId, projectId: "p1", vehicleId: "v1", timer: 1, sistEndretLokalt: Date.now() }).run();
    db().update(dagsseddelLocal).set({ sistEndretLokalt: Date.now(), syncStatus: "pending" }).where(eq(dagsseddelLocal.id, sheetId)).run();
  };
  const tilleggFor = (id: string) =>
    db().select().from(schema.sheetTilleggLocal).where(eq(schema.sheetTilleggLocal.dagsseddelId, id)).all().map((r) => r.id);
  const maskinFor = (id: string) =>
    db().select().from(schema.sheetMachineLocal).where(eq(schema.sheetMachineLocal.dagsseddelId, id)).all().map((r) => r.id);

  it("lagret før synken (klokka bak serveren) → pull uten tillegget: det står, sedelen pending", async () => {
    synketSedel("s-a");
    lagreTillegg("s-a", "tl-a");
    lagreMaskin("s-a", "m-a");
    // Pushen feiler (nett) → pullen kjører med sedelen fortsatt pending.
    const klient = lagKlient(pullUten("s-a"), [{ clientUuid: "s-a", resultat: "feilet" } as unknown as PushResultat]);
    await syncTimer(klient, "u1");
    expect(tilleggFor("s-a")).toEqual(["tl-a"]);
    expect(maskinFor("s-a")).toEqual(["m-a"]);
    expect(sedelFor("s-a").syncStatus).toBe("pending");
  });

  it("lagret mens pull-svaret er i luften (svaret uten tillegget) → det står", async () => {
    synketSedel("s-b");
    const klient = lagKlient(pullUten("s-b"));
    const pull = (klient as unknown as { timer: { dagsseddel: { hentEndringerSiden: { query: () => Promise<unknown> } } } }).timer.dagsseddel.hentEndringerSiden;
    const svar = pullUten("s-b");
    pull.query = async () => {
      lagreTillegg("s-b", "tl-b");
      lagreMaskin("s-b", "m-b");
      return svar;
    };
    await syncTimer(klient, "u1");
    expect(tilleggFor("s-b")).toEqual(["tl-b"]);
    expect(maskinFor("s-b")).toEqual(["m-b"]);
    expect(sedelFor("s-b").syncStatus).toBe("pending");
  });

  it("lagret mens pushen er i luften → push-ok lar sedelen stå pending, pullen etterpå sletter ikke", async () => {
    seedSedel({ id: "s-c", dato: "2026-12-08", status: "draft", syncStatus: "pending" });
    const klient = lagKlient(pullUten("s-c"));
    (klient as unknown as { timer: { dagsseddel: { syncBatch: { mutate: () => Promise<unknown> } } } }).timer.dagsseddel.syncBatch.mutate =
      async () => {
        lagreTillegg("s-c", "tl-c");
        lagreMaskin("s-c", "m-c");
        return { resultater: [okSvar("s-c")] };
      };
    await syncTimer(klient, "u1");
    expect(tilleggFor("s-c")).toEqual(["tl-c"]);
    expect(maskinFor("s-c")).toEqual(["m-c"]);
    expect(sedelFor("s-c").syncStatus).toBe("pending");
  });

  it("negativkontroll: samme linje uten markeringen (sedelen står synced) → pullen sletter den", async () => {
    // Viser at testene over kan bli røde: det er `pending` som bærer, ikke nettet (klokka bak serveren).
    synketSedel("s-n");
    lagreTillegg("s-n", "tl-n", false);
    db().update(schema.sheetTilleggLocal).set({ sistEndretLokalt: 5000 }).where(eq(schema.sheetTilleggLocal.id, "tl-n")).run();
    await syncTimer(lagKlient(pullUten("s-n")), "u1");
    expect(tilleggFor("s-n")).toEqual([]);
  });
});

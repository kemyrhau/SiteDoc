import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import { createRequire } from "node:module";
import * as path from "node:path";
import { readFileSync } from "node:fs";

/**
 * ORDRE 2026-12-08 «RETT: søppelbøtta på tillegg/utlegg/maskin sletter uten bekreftelse».
 * FASIT: «jeg slettet ingen kort» (Kenneth 2026-12-08) — tillegget med bilde forsvant 07.12.
 *
 * 1. Søppelbøtta på tillegg, utlegg og maskin spør i modal før sletting (som web, runde 9):
 *    «Slette raden?» · «{navn} slettes fra dagsseddelen.» · [Avbryt] [Slett rad].
 * 2. Slettes et tillegg/utlegg lokalt, går vedleggsraden og køoppføringen med i samme
 *    transaksjon — bildet lastes ikke opp til en linje som ikke finnes.
 *
 * Negativkontroll: vedlegg og kø for en ANNEN linje står.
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

vi.mock("react-native", () => ({ Platform: { OS: "ios" }, Alert: { alert: vi.fn() } }));
vi.mock("./lokalBilde", () => ({ slettLokaltBilde: vi.fn(async () => {}) }));
vi.mock("expo-crypto", () => ({ randomUUID: () => "uuid" }));
vi.mock("../lib/i18n", () => ({ default: { t: (k: string) => k } }));
vi.mock("expo-sqlite", () => ({ openDatabaseSync: () => holder.shim }));
vi.mock("../db/database", () => ({
  erDatabaseTilgjengelig: () => true,
  hentDatabase: () => holder.drizzle,
}));

import { drizzle } from "drizzle-orm/sql-js";
import * as schema from "../db/schema";
import { kjorMigreringer } from "../db/migreringer";
import { slettLinjeLokalt } from "./slettLinjeLokalt";
import { slettTimeradMedTillegg } from "../components/timer-detalj/slettTimeradMedTillegg";
import { slettKortLokalt } from "../components/timer-detalj/prosjektkort/kortRadFlytt";

type Db = ReturnType<typeof drizzle<typeof schema>>;
const db = () => holder.drizzle as Db;
const lokalDb = () => holder.drizzle as Parameters<typeof slettLinjeLokalt>[0];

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

const N = 1000;

function seedTillegg(id: string) {
  db().insert(schema.sheetTilleggLocal).values({ id, dagsseddelId: "s1", tilleggId: "tl1", antall: 1, sistEndretLokalt: N }).run();
  db()
    .insert(schema.sheetTilleggVedleggLocal)
    .values({ id: `v-${id}`, sheetTilleggId: id, lokalSti: `file:///b-${id}.jpg`, filnavn: "b.jpg", mimeType: "image/jpeg", sistEndretLokalt: N })
    .run();
  db()
    .insert(schema.opplastingsKo)
    .values({
      id: `k-${id}`,
      sheetTilleggId: id,
      objektId: "s1",
      vedleggId: `v-${id}`,
      lokalSti: `file:///b-${id}.jpg`,
      filnavn: "b.jpg",
      mimeType: "image/jpeg",
      opprettet: N,
    })
    .run();
}

function seedUtlegg(id: string) {
  db()
    .insert(schema.sheetUtleggLocal)
    .values({ id, dagsseddelId: "s1", expenseCategoryId: "k1", belop: 100, ordningVedFoering: "utlegg", foertVed: N, sistEndretLokalt: N })
    .run();
  db()
    .insert(schema.sheetUtleggVedleggLocal)
    .values({ id: `v-${id}`, sheetUtleggId: id, lokalSti: `file:///b-${id}.jpg`, filnavn: "b.jpg", mimeType: "image/jpeg", sistEndretLokalt: N })
    .run();
  db()
    .insert(schema.opplastingsKo)
    .values({
      id: `k-${id}`,
      sheetUtleggId: id,
      objektId: "s1",
      vedleggId: `v-${id}`,
      lokalSti: `file:///b-${id}.jpg`,
      filnavn: "b.jpg",
      mimeType: "image/jpeg",
      opprettet: N,
    })
    .run();
}

const ider = <T extends { id: string }>(rader: T[]) => rader.map((r) => r.id).sort();
const tombstones = () => db().select().from(schema.slettedeRaderLocal).all();

beforeEach(() => {
  for (const tabell of [
    "sheet_tillegg_local",
    "sheet_tillegg_vedlegg_local",
    "sheet_utlegg_local",
    "sheet_utlegg_vedlegg_local",
    "sheet_machine_local",
    "opplastings_ko",
    "slettede_rader_local",
  ]) {
    holder.raw.run(`DELETE FROM ${tabell};`);
  }
});

describe("ORDRE 2026-12-08 — sletting av tillegg/utlegg rydder vedlegg og kø", () => {
  it("🔴 tillegg: linja, vedleggsraden og køoppføringen går; tombstone skrives; filstien returneres", () => {
    seedTillegg("t1");
    seedTillegg("t2");
    const filer = slettLinjeLokalt(lokalDb(), { type: "tillegg", sheetId: "s1", radId: "t1", naa: 5 });
    expect(ider(db().select().from(schema.sheetTilleggLocal).all())).toEqual(["t2"]);
    expect(ider(db().select().from(schema.sheetTilleggVedleggLocal).all())).toEqual(["v-t2"]);
    expect(ider(db().select().from(schema.opplastingsKo).all())).toEqual(["k-t2"]);
    expect(tombstones()).toEqual([
      { radId: "t1", dagsseddelId: "s1", radType: "tillegg", serverVersjon: null, slettetVed: 5 },
    ]);
    expect(filer).toEqual(["file:///b-t1.jpg"]);
  });

  it("🔴 utlegg: linja, vedleggsraden og køoppføringen går; tombstone skrives", () => {
    seedUtlegg("u1");
    seedUtlegg("u2");
    const filer = slettLinjeLokalt(lokalDb(), { type: "utlegg", sheetId: "s1", radId: "u1", naa: 5 });
    expect(ider(db().select().from(schema.sheetUtleggLocal).all())).toEqual(["u2"]);
    expect(ider(db().select().from(schema.sheetUtleggVedleggLocal).all())).toEqual(["v-u2"]);
    expect(ider(db().select().from(schema.opplastingsKo).all())).toEqual(["k-u2"]);
    expect(tombstones().map((x) => [x.radId, x.radType])).toEqual([["u1", "utlegg"]]);
    expect(filer).toEqual(["file:///b-u1.jpg"]);
  });

  it("maskin: linja går og tombstone skrives (ingen vedlegg)", () => {
    db().insert(schema.sheetMachineLocal).values({ id: "m1", dagsseddelId: "s1", vehicleId: "e1", timer: 2, sistEndretLokalt: N }).run();
    expect(slettLinjeLokalt(lokalDb(), { type: "maskin", sheetId: "s1", radId: "m1", naa: 5 })).toEqual([]);
    expect(db().select().from(schema.sheetMachineLocal).all()).toEqual([]);
    expect(tombstones().map((x) => [x.radId, x.radType])).toEqual([["m1", "maskin"]]);
  });

  it("🔴 kø etterlatt: timerad slettet med tillegget tar vedlegg og kø for tillegget med", () => {
    seedTillegg("t1");
    seedTillegg("t2");
    slettTimeradMedTillegg("s1", "r1", ["t1"]);
    expect(ider(db().select().from(schema.sheetTilleggVedleggLocal).all())).toEqual(["v-t2"]);
    expect(ider(db().select().from(schema.opplastingsKo).all())).toEqual(["k-t2"]);
  });

  it("🔴 kø etterlatt: «Slett kort» tar vedlegg og kø for kortets tillegg og utlegg med", () => {
    seedTillegg("t1");
    seedTillegg("t2");
    seedUtlegg("u1");
    const innhold = { timer: [], maskin: [], varer: [], tillegg: [{ id: "t1" }], utlegg: [{ id: "u1" }] };
    slettKortLokalt(lokalDb(), "s1", innhold as unknown as Parameters<typeof slettKortLokalt>[2]);
    expect(ider(db().select().from(schema.sheetTilleggVedleggLocal).all())).toEqual(["v-t2"]);
    expect(ider(db().select().from(schema.sheetUtleggVedleggLocal).all())).toEqual([]);
    expect(ider(db().select().from(schema.opplastingsKo).all())).toEqual(["k-t2"]);
  });
});

describe("ORDRE 2026-12-08 — søppelbøtta spør før sletting (kildevakt)", () => {
  const les = (fil: string) =>
    readFileSync(path.join(__dirname, "../components/timer-detalj", fil), "utf-8").replace(/\s+/g, " ");

  it.each(["TilleggSeksjon.tsx", "UtleggSeksjon.tsx", "MaskinSeksjon.tsx"])(
    "🔴 %s: søppelbøtta åpner modalen; slettingen skjer bare i «Slett rad»",
    (fil) => {
      const kilde = les(fil);
      // Søppelbøtta kaller aldri slettingen direkte.
      expect(kilde).not.toContain("onPress={onSlett}");
      expect(kilde).toContain("onPress={() => setBekreftSlett(true)}");
      // Samme modal og tekst som web (runde9-slett-modal).
      expect(kilde).toContain("<BekreftSlettModal");
      expect(kilde).toContain('tittel={t("timer.slettRad.tittel")}');
      expect(kilde).toContain('tekst={t("timer.slettRad.tekst", { navn })}');
      expect(kilde).toContain('bekreftTekst={t("timer.fjernTimerRad.bekreftRad")}');
      expect(kilde).toContain("onBekreft={() => { setBekreftSlett(false); onSlett(); }}");
      // Tillegg/utlegg slettes via den rene funksjonen (vedlegg + kø ryddes). Maskin har ingen
      // vedlegg og beholder sin `fjern` (tro kopi av radLagring, ORDRE 36b glue-vakt).
      if (fil !== "MaskinSeksjon.tsx") expect(kilde).toContain("slettLinjeLokalt(db, {");
    },
  );
});

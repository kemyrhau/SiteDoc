import type { JobbGrunnlag } from "../services/maskinJobbLokalt";
import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import { createRequire } from "node:module";
import * as path from "node:path";

/**
 * L3-D (spec § 3.5 / § 8 nr. 15–21, ORDRE 31) — «Maskin og varer» i
 * `/timer/bekreft-dag`, mot EKTE SQLite (sql.js), samme harness som
 * `bekreftDag.test.ts`.
 *
 * Invarianten (G1/H26): maskin og varer holdes i skjermens minne og skrives
 * FØRST ved [Bekreft og lagre]. PRESISERING TILLEGG (2026-11-12/13): linjene
 * eies av en arbeidsrad (`radTilleggNokkel` = dato|radIndeks — ORDRE
 * Tillegg/Utlegg 3a: uten lønnsart, så linjene følger raden ved lønnsartbytte) og
 * skrives på den radens sedel med radens id — ingen dagsliste, ingen
 * automatisk kobling.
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
// vareforbrukSync bruker i18n for banneret (M1 RETUR 3); i18n-oppsettet laster react-native.
vi.mock("../lib/i18n", () => ({ default: { t: (k: string) => k } }));
vi.mock("../db/database", () => ({
  erDatabaseTilgjengelig: () => true,
  hentDatabase: () => holder.drizzle,
}));

import { drizzle } from "drizzle-orm/sql-js";
import * as schema from "../db/schema";
import { kjorMigreringer } from "../db/migreringer";
import { kortMedArbeid, arbeidsraderPerKort, kortMedFlestTimer } from "./beskrivelseKort";
import { kortForLinje, knyttLonnUtleggTilKort } from "./lonnUtleggKort";
import { kortArbeidstimer, fordelTilleggPaaKort } from "./tilleggPaaKort";
import { forberedBekreftDag, bekreftDag, prosjekterMedArbeid, prosjektMedFlestTimer } from "./bekreftDag";
import { skrivUtlegg, type NyttUtlegg } from "../services/tilleggUtleggSkriv";
import { anvendDagsforslag, DatokortUtenSedelFeil, type LonnUtlegg } from "./dagsforslagAnvend";
import type { Dagsforslag, DagsforslagRad } from "./dagsforslag";

/** ORDRE 36a: beskrivelse er påkrevd ved Bekreft — testene her måler noe annet. */
function medBeskrivelse(f: Dagsforslag): Dagsforslag {
  // RETUR (24): ett kort pr. dato — kortet etter midnatt har egen nøkkel.
  return { ...f, beskrivelsePerKort: Object.fromEntries(kortMedArbeid(f).map((k) => [k.nokkel, "Graving"])) };
}
import {
  tilleggSynlighet,
  entydigByggeplass,
  maskinBruddForTillegg,
  vaktGrunnlag,
  nyTilleggMaskin,
  fortIDagLinjer,
  radTilleggNokkel,
  sedelKontekstLokalt,
  tilleggRader,
  tilleggUtenRad,
  maskinerOverRaden,
  type BekreftDagTillegg,
  type TilleggPerRad,
} from "./bekreftDagTillegg";
import { fullforVarelinje, planleggVaresending } from "../services/vareforbrukSync";

let teller = 0;
const {
  arbeidsdagLocal,
  dagsseddelLocal,
  sheetTimerLocal,
  sheetMachineLocal,
  vareforbrukLocal,
  prosjektLocal,
  aktivitetLocal,
  lonnsartLocal,
  organizationSettingLocal,
  oppmotestedLocal,
  byggeplassLocal,
  reisetidMatriseLocal,
} = schema;
type Db = ReturnType<typeof drizzle<typeof schema>>;
function db(): Db {
  return holder.drizzle as Db;
}
function lokalDb(): Parameters<typeof bekreftDag>[0] {
  return holder.drizzle as Parameters<typeof bekreftDag>[0];
}

const ORG = "org1";
const BRUKER = "u1";
const DAG_ID = "dag1";
const DATO = "2026-07-01";
const START = "2026-07-01T07:00:00";
const SLUTT = "2026-07-01T15:00:00";

function seedKatalog() {
  db().insert(prosjektLocal).values([
    { id: "p1", organizationId: ORG, name: "Prosjekt 1", aktiv: true, sistOppdatert: 1 },
    { id: "p2", organizationId: ORG, name: "Prosjekt 2", aktiv: true, sistOppdatert: 1 },
  ]).run();
  db().insert(aktivitetLocal).values({
    id: "a1", organizationId: ORG, navn: "Anleggsarbeid", aktiv: true, sistOppdatert: 1,
  }).run();
  db().insert(lonnsartLocal).values({
    id: "L-normal", organizationId: ORG, type: "ordinaer", navn: "Normaltid",
    aktiv: true, erStandardvalg: true, sistOppdatert: 1,
  }).run();
}

function seedArbeidsdag(startAt = START) {
  db().insert(arbeidsdagLocal).values({
    id: DAG_ID, userId: BRUKER, dato: DATO, startAt, status: "paagaar",
    sistEndretLokalt: 1,
  }).run();
}

function kontekst(over: Partial<Parameters<typeof forberedBekreftDag>[1]> = {}) {
  return {
    userId: BRUKER,
    orgId: ORG,
    dag: { startAt: START, startLat: null, startLng: null, oppmotestedId: null, byggeplassId: null },
    sluttIso: SLUTT,
    endLat: null,
    endLng: null,
    kontekstByggeplassId: null,
    aktivtProsjektId: "p1",
    sisteSegmentKilde: "bruker" as const,
    ...over,
  };
}

function skriveCtx() {
  return {
    userId: BRUKER,
    orgId: ORG,
    erAnsatt: true,
    nyId: () => `rad-${teller++}`,
    naa: () => 1000,
    arbeidsdagId: DAG_ID,
    sluttIso: SLUTT,
    endLat: null,
    endLng: null,
  };
}

const MASKIN_3: BekreftDagTillegg = {
  maskiner: [
    { lokalId: "m1", projectId: "p1", vehicleId: "eq-1", timer: 3, mengde: null, enhet: null },
  ],
  varer: [],
};
const VARE: BekreftDagTillegg = {
  maskiner: [],
  varer: [
    {
      lokalId: "v1", projectId: "p1", vareId: "vare-1", vareNavn: "Pukk 0-32",
      enhet: "tonn", antall: 12.5, byggeplassId: "b1",
    },
  ],
};

function tellTillegg() {
  return {
    maskin: db().select().from(sheetMachineLocal).all().length,
    varer: db().select().from(vareforbrukLocal).all().length,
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
  holder.raw.run(
    "DELETE FROM dagsseddel_local; DELETE FROM sheet_timer_local; DELETE FROM arbeidsdag_local;" +
      " DELETE FROM prosjekt_local; DELETE FROM aktivitet_local; DELETE FROM lonnsart_local;" +
      " DELETE FROM sheet_machine_local; DELETE FROM vareforbruk_local;" +
      " DELETE FROM organization_setting_local; DELETE FROM oppmotested_local;" +
      " DELETE FROM byggeplass_local; DELETE FROM reisetid_matrise_local;",
  );
  seedKatalog();
  seedArbeidsdag();
});

/** Nøkkelen til arbeidsraden med `radIndeks` på `dato` (default startdatoen, første rad). */
function radNokkel(forslag: Dagsforslag, radIndeks = 0, dato?: string): string {
  const d = dato ? forslag.datoer.find((x) => x.dato === dato)! : forslag.datoer.find((x) => x.erStartSegment)!;
  const rad = d.rader.find((r) => !r.erReise && r.radIndeks === radIndeks)!;
  return radTilleggNokkel(d.dato, rad)!;
}

/** Linjene på én arbeidsrad. */
function paaRad(forslag: Dagsforslag, tillegg: BekreftDagTillegg, radIndeks = 0, dato?: string): TilleggPerRad {
  return { [radNokkel(forslag, radIndeks, dato)]: tillegg };
}

const arbeidsrader = () => db().select().from(sheetTimerLocal).all().filter((r) => !r.erReise);

describe("L3-D § 8 nr. 15 — maskin med antall", () => {
  it("🔴 maskin 3,0 → én rad koblet til raden den ble lagt på, uten fra/til", () => {
    const { forslag } = forberedBekreftDag(lokalDb(), kontekst());
    const { handling, resultat } = bekreftDag(lokalDb(), medBeskrivelse(forslag), skriveCtx(), paaRad(forslag, MASKIN_3));
    expect(handling.type).toBe("suksess");
    const rader = db().select().from(sheetMachineLocal).all();
    expect(rader).toHaveLength(1);
    const m = rader[0]!;
    expect(m.dagsseddelId).toBe(resultat!.startSheetId);
    expect(m.projectId).toBe("p1");
    expect(m.vehicleId).toBe("eq-1");
    expect(arbeidsrader()).toHaveLength(1);
    expect(m.sheetTimerId).toBe(arbeidsrader()[0]!.id);
    expect(m.fraTid).toBeNull();
    expect(m.tilTid).toBeNull();
    expect(m.externalCostObjectId).toBeNull();
    expect(m.timer).toBe(3);
  });
});

describe("L3-D § 8 nr. 16 — vare", () => {
  it("🔴 vare → pending-rad på radens sedel; sending venter til sedelen er synket", () => {
    const { forslag } = forberedBekreftDag(lokalDb(), kontekst());
    const { resultat } = bekreftDag(lokalDb(), medBeskrivelse(forslag), skriveCtx(), paaRad(forslag, VARE));
    const rader = db().select().from(vareforbrukLocal).all();
    expect(rader).toHaveLength(1);
    const v = rader[0]!;
    expect(v.sheetId).toBe(resultat!.startSheetId);
    expect(v.projectId).toBe("p1");
    // TILLEGG 2026-11-12: varen arver radens effektive byggeplass (her ingen),
    // ikke valget i arket.
    expect(v.byggeplassId).toBeNull();
    expect(v.dato).toBe(DATO);
    expect(v.userId).toBe(BRUKER);
    expect(v.organizationId).toBe(ORG);
    expect(v.antall).toBe(12.5);
    expect(v.syncStatus).toBe("pending");
    const rad = db().select().from(sheetTimerLocal).all().find((r) => r.id === v.sheetTimerId);
    expect(rad).toBeDefined();
    expect(rad!.erReise).toBeFalsy();
    expect(rad!.projectId).toBe("p1");
    const sedel = db().select().from(dagsseddelLocal).all()[0]!;
    expect(sedel.syncStatus).not.toBe("synced");
    expect(planleggVaresending(v, sedel, [{ projectId: "p1" }]).handling).toBe("vent");
  });
});

describe("L3-D § 8 nr. 17 — uten maskin/vare er Bekreft som før", () => {
  it("tillegg utelatt og tomt tillegg gir samme rader og 0 maskin/vare", () => {
    const { forslag } = forberedBekreftDag(lokalDb(), kontekst());
    bekreftDag(lokalDb(), medBeskrivelse(forslag), skriveCtx());
    const utenRader = db().select().from(sheetTimerLocal).all().map((r) => ({ ...r, id: "", dagsseddelId: "" }));
    expect(tellTillegg()).toEqual({ maskin: 0, varer: 0 });

    holder.raw.run("DELETE FROM dagsseddel_local; DELETE FROM sheet_timer_local; DELETE FROM arbeidsdag_local;");
    seedArbeidsdag();
    const { forslag: f2 } = forberedBekreftDag(lokalDb(), kontekst());
    bekreftDag(lokalDb(), medBeskrivelse(f2), skriveCtx(), { [radNokkel(f2)]: { maskiner: [], varer: [] } });
    const medTomt = db().select().from(sheetTimerLocal).all().map((r) => ({ ...r, id: "", dagsseddelId: "" }));
    expect(medTomt).toEqual(utenRader);
    expect(tellTillegg()).toEqual({ maskin: 0, varer: 0 });
  });
});

describe("L3-D § 8 nr. 18 — synlighet (vedtak D: skjul, ingen «ikke lastet»-tekst)", () => {
  it("knappene følger modul/buffer; seksjonen skjules når begge mangler", () => {
    expect(tilleggSynlighet({ harEquipment: true, varelagerProsjektIder: ["p1"], projectId: "p1" }))
      .toEqual({ maskin: true, varer: true, seksjon: true });
    expect(tilleggSynlighet({ harEquipment: false, varelagerProsjektIder: ["p1"], projectId: "p1" }))
      .toEqual({ maskin: false, varer: true, seksjon: true });
    expect(tilleggSynlighet({ harEquipment: true, varelagerProsjektIder: ["p2"], projectId: "p1" }))
      .toEqual({ maskin: true, varer: false, seksjon: true });
    expect(tilleggSynlighet({ harEquipment: false, varelagerProsjektIder: [], projectId: "p1" }))
      .toEqual({ maskin: false, varer: false, seksjon: false });
    expect(tilleggSynlighet({ harEquipment: true, varelagerProsjektIder: ["p1"], projectId: null }))
      .toEqual({ maskin: false, varer: false, seksjon: false });
  });
});

describe("L3-D § 8 nr. 19 — avbrudd", () => {
  it("🔴 tillegg i minnet uten Bekreft → 0 maskin- og varerader, dagen står paagaar", () => {
    const tillegg: BekreftDagTillegg = { maskiner: MASKIN_3.maskiner, varer: VARE.varer };
    const { forslag } = forberedBekreftDag(lokalDb(), kontekst());
    // Skjermen regner vakten mens arbeideren legger til — det er kun lesing.
    expect(maskinBruddForTillegg(vaktGrunnlag(lokalDb(), BRUKER, forslag), tillegg.maskiner)).toEqual([]);
    expect(tellTillegg()).toEqual({ maskin: 0, varer: 0 });
    const dag = db().select().from(arbeidsdagLocal).all()[0]!;
    expect(dag.status).toBe("paagaar");
    expect(db().select().from(dagsseddelLocal).all()).toHaveLength(0);
  });
});

describe("L3-D § 8 nr. 20 — byggeplass", () => {
  it("én byggeplass → den; to segmenter med ulike byggeplasser → null", () => {
    const { forslag } = forberedBekreftDag(lokalDb(), kontekst(), { byggeplassId: "b1" });
    expect(entydigByggeplass(forslag, "p1")).toBe("b1");
    const toSegmenter = {
      ...forslag,
      datoer: [
        { ...forslag.datoer[0]!, byggeplassId: "b1" },
        { ...forslag.datoer[0]!, dato: "2026-07-02", erStartSegment: false, byggeplassId: "b2" },
      ],
    };
    expect(entydigByggeplass(toSegmenter, "p1")).toBeNull();
    expect(entydigByggeplass(forslag, "p2")).toBeNull();
  });

  // RETUR (24) (Kenneth 2026-11-16): et prosjektkort inneholder aldri to datoer —
  // maskin lagt på neste dato blir på neste datos sedel (ingen flytting over midnatt).
  it("🔴 to segmenter: maskin lagt på neste dato havner på neste datos sedel (negativkontroll: ikke startdatoen)", () => {
    holder.raw.run("DELETE FROM arbeidsdag_local;");
    seedArbeidsdag("2026-07-01T20:00:00");
    const ctx = kontekst({
      dag: { startAt: "2026-07-01T20:00:00", startLat: null, startLng: null, oppmotestedId: null, byggeplassId: null },
      sluttIso: "2026-07-02T04:00:00",
    });
    const { forslag } = forberedBekreftDag(lokalDb(), ctx);
    expect(forslag.datoer).toHaveLength(2);
    const nesteDato = forslag.datoer.find((d) => !d.erStartSegment)!.dato;
    const { handling, resultat } = bekreftDag(
      lokalDb(),
      medBeskrivelse(forslag),
      { ...skriveCtx(), sluttIso: "2026-07-02T04:00:00" },
      paaRad(forslag, MASKIN_3, 0, nesteDato),
    );
    expect(handling.type).toBe("suksess");
    const maskin = db().select().from(sheetMachineLocal).all();
    expect(maskin).toHaveLength(1);
    const sedel = db().select().from(dagsseddelLocal).all().find((s) => s.id === maskin[0]!.dagsseddelId)!;
    expect(sedel.dato).toBe(nesteDato);
    expect(maskin[0]!.dagsseddelId).not.toBe(resultat!.startSheetId);
    const rad = arbeidsrader().find((r) => r.id === maskin[0]!.sheetTimerId)!;
    expect(rad.dagsseddelId).toBe(sedel.id);
  });
});

describe("L3-D § 8 nr. 21 / w9m — maskin med fører ≤ jobbens arbeid (samme regel som serveren)", () => {
  const jobbGrunnlag = (enhet: string | null) => ({
    foer: { timer: [], maskin: [], pauseMin: 0 },
    etter: {
      timer: [{ kortId: "k1", projectId: "p1", externalCostObjectId: null, timer: 3.4, erReise: false }],
      maskin: [],
      pauseMin: 30,
    },
    enhet: () => enhet,
  });
  it("🔴 9,0 maskintimer mot 3,4 t arbeid på jobben → brudd; pausen teller ikke på jobb", () => {
    const grunnlag = jobbGrunnlag(null);
    const ni = [{ ...MASKIN_3.maskiner[0]!, timer: 9, kortId: "k1" }];
    const brudd = maskinBruddForTillegg(grunnlag, ni);
    expect(brudd).toHaveLength(1);
    expect(brudd[0]).toMatchObject({ kortId: "k1", projectId: "p1", arbeidSum: 3.4, maskinSum: 9 });
    // 3,9 t var innenfor arbeid + pause i bøtteregelen — på jobb er det brudd nå.
    expect(maskinBruddForTillegg(grunnlag, [{ ...ni[0]!, timer: 3.9 }])).toHaveLength(1);
    // Negativkontroll: lik arbeidet er lov.
    expect(maskinBruddForTillegg(grunnlag, [{ ...ni[0]!, timer: 3.4 }])).toEqual([]);
  });

  it("🔴 døgn-maskin stopper aldri (B21 A)", () => {
    const ni = [{ ...MASKIN_3.maskiner[0]!, timer: 24, kortId: "k1" }];
    expect(maskinBruddForTillegg(jobbGrunnlag("doegn"), ni)).toEqual([]);
    expect(maskinBruddForTillegg(jobbGrunnlag("time"), ni)).toHaveLength(1);
  });

  it("🔴 Bekreft med brudd skriver ingenting og dagen står paagaar", () => {
    // 07:00–10:54 med 30 min pause = 3,4 t arbeid.
    const { forslag } = forberedBekreftDag(lokalDb(), kontekst(), {
      perDato: { [DATO]: { arbeidFra: "07:00", arbeidTil: "10:54", pauseMin: 30 } },
    });
    const ni: BekreftDagTillegg = {
      maskiner: [{ ...MASKIN_3.maskiner[0]!, timer: 9 }],
      varer: VARE.varer,
    };
    const { handling, resultat } = bekreftDag(lokalDb(), medBeskrivelse(forslag), skriveCtx(), paaRad(forslag, ni));
    expect(handling.type).toBe("maskinBrudd");
    expect(resultat).toBeNull();
    expect(tellTillegg()).toEqual({ maskin: 0, varer: 0 });
    expect(db().select().from(dagsseddelLocal).all()).toHaveLength(0);
    expect(db().select().from(sheetTimerLocal).all()).toHaveLength(0);
    expect(db().select().from(arbeidsdagLocal).all()[0]!.status).toBe("paagaar");
  });

  it("vakten teller eksisterende rader på draft-sedelen (append), som serveren", () => {
    db().insert(dagsseddelLocal).values({
      id: "eks", userId: BRUKER, organizationId: ORG, projectId: "p1", aktivitetId: "a1",
      dato: DATO, status: "draft", pauseMin: 0, sistEndretLokalt: 1,
    }).run();
    db().insert(sheetMachineLocal).values({
      id: "m-eks", dagsseddelId: "eks", projectId: "p1", vehicleId: "eq-9", timer: 7.5,
      sistEndretLokalt: 1,
    }).run();
    db().insert(sheetTimerLocal).values({
      id: "t-eks7", dagsseddelId: "eks", projectId: "p1", aktivitetId: "a1", lonnsartId: "L-normal",
      timer: 7.5, sistEndretLokalt: 1,
    }).run();
    const { forslag } = forberedBekreftDag(lokalDb(), kontekst());
    const grunnlag = vaktGrunnlag(lokalDb(), BRUKER, forslag);
    expect(grunnlag!.foer.maskin).toMatchObject([{ id: "m-eks", projectId: "p1", externalCostObjectId: null, timer: 7.5 }]);
    // Eldre rader uten jobb (bøtte): 7,5 eksisterende + 9 nye = 16,5 > 7,5 + 7,5 arbeid.
    const ni = [{ ...MASKIN_3.maskiner[0]!, timer: 9 }];
    expect(maskinBruddForTillegg(grunnlag, ni)).toHaveLength(1);
    // Negativkontroll: uten den eksisterende maskinraden er 9 innenfor 15.
    const utenEks = { ...grunnlag!, foer: { ...grunnlag!.foer, maskin: [] }, etter: { ...grunnlag!.etter, maskin: [] } };
    expect(maskinBruddForTillegg(utenEks, ni)).toEqual([]);
  });
});

describe("RETUR 1 M1 — vakten skiller eldre reise-rader som serveren", () => {
  it("🔴 eldre rad med erReise null og reise-lønnsart teller ikke som arbeid", () => {
    db().insert(organizationSettingLocal).values({
      organizationId: ORG, reiseLonnsartId: "L-reise", sistOppdatert: 1,
    } as typeof organizationSettingLocal.$inferInsert).run();
    db().insert(lonnsartLocal).values({
      id: "L-reise", organizationId: ORG, type: "ordinaer", navn: "Reisetid",
      aktiv: true, erStandardvalg: false, sistOppdatert: 1,
    }).run();
    db().insert(dagsseddelLocal).values({
      id: "eks", userId: BRUKER, organizationId: ORG, projectId: "p1", aktivitetId: "a1",
      dato: DATO, status: "draft", pauseMin: 0, sistEndretLokalt: 1,
    }).run();
    db().insert(sheetTimerLocal).values([
      { id: "t-reise", dagsseddelId: "eks", projectId: "p2", aktivitetId: "a1", lonnsartId: "L-reise", timer: 2, erReise: null, kortId: "k-eks", sistEndretLokalt: 1 },
      { id: "t-arb", dagsseddelId: "eks", projectId: "p2", aktivitetId: "a1", lonnsartId: "L-normal", timer: 3, erReise: false, kortId: "k-eks", sistEndretLokalt: 1 },
    ]).run();
    const { forslag } = forberedBekreftDag(lokalDb(), kontekst());
    const grunnlag = vaktGrunnlag(lokalDb(), BRUKER, forslag)!;
    expect(grunnlag.foer.timer.filter((t) => t.kortId === "k-eks").map((t) => t.erReise).sort()).toEqual([false, true]);
    // Maskin 4 t på jobben: arbeid er 3 t (reisen teller ikke) → brudd, som serveren.
    // Jobben står på p2, så forslagets p1-rader blir ikke med i den.
    const ni = [{ ...MASKIN_3.maskiner[0]!, timer: 4, kortId: "k-eks" }];
    expect(maskinBruddForTillegg(grunnlag, ni)).toMatchObject([{ kortId: "k-eks", arbeidSum: 3, maskinSum: 4 }]);
    // Negativkontroll: 3 t er lov.
    expect(maskinBruddForTillegg(grunnlag, [{ ...ni[0]!, timer: 3 }])).toEqual([]);
  });
});

describe("Vedtak C — sendt start-sedel", () => {
  it("sendt start-sedel → ingen maskin/varer skrives", () => {
    db().insert(dagsseddelLocal).values({
      id: "sendt1", userId: BRUKER, organizationId: ORG, projectId: "p1", aktivitetId: "a1",
      dato: DATO, status: "sent", sistEndretLokalt: 1,
    }).run();
    const { forslag } = forberedBekreftDag(lokalDb(), kontekst());
    // Blokkert dato har ingen rad å legge linjer på.
    expect(tilleggRader(forslag)).toEqual([]);
    const { handling } = bekreftDag(lokalDb(), medBeskrivelse(forslag), skriveCtx());
    expect(handling.type).toBe("blokkertSendt");
    expect(tellTillegg()).toEqual({ maskin: 0, varer: 0 });
  });
});

describe("Vedtak B — KortVareforbrukModal: begge stier", () => {
  const valg = {
    vareId: "vare-1", vareNavn: "Pukk", enhet: "tonn", antall: 2, byggeplassId: null,
  };
  it("med onVelgLinje → linja returneres, ingenting lagres", () => {
    const onVelgLinje = vi.fn();
    const lagre = vi.fn();
    expect(fullforVarelinje(valg, { onVelgLinje, lagre })).toBe("valgt");
    expect(onVelgLinje).toHaveBeenCalledWith(valg);
    expect(lagre).not.toHaveBeenCalled();
    expect(tellTillegg().varer).toBe(0);
  });
  it("uten onVelgLinje → lagres som før (prosjektkortet)", () => {
    const lagre = vi.fn();
    expect(fullforVarelinje(valg, { lagre })).toBe("lagret");
    expect(lagre).toHaveBeenCalledWith(valg);
  });
});

describe("Dom (56) merknad 1 — A2: byggeplass på et annet prosjekt", () => {
  it("valgtByggeplassId i p2 gir prosjekt p2 og reise-destinasjon til den byggeplassen", () => {
    db().insert(organizationSettingLocal).values({
      organizationId: ORG, reiseLonnsartId: "L-reise", sistOppdatert: 1,
    } as typeof organizationSettingLocal.$inferInsert).run();
    db().insert(lonnsartLocal).values({
      id: "L-reise", organizationId: ORG, type: "ordinaer", navn: "Reisetid",
      aktiv: true, erStandardvalg: false, sistOppdatert: 1,
    }).run();
    db().insert(oppmotestedLocal).values({
      id: "o1", organizationId: ORG, navn: "Kontor", lat: 59.9, lng: 10.7, radiusM: 150, sistOppdatert: 1,
    }).run();
    db().insert(byggeplassLocal).values([
      { id: "b1", organizationId: ORG, projectId: "p1", navn: "B1", lat: 60.0, lng: 10.8, radiusM: 150, sistOppdatert: 1 },
      { id: "b2", organizationId: ORG, projectId: "p2", navn: "B2", lat: 60.5, lng: 11.2, radiusM: 150, sistOppdatert: 1 },
    ]).run();
    db().insert(reisetidMatriseLocal).values([
      { organizationId: ORG, oppmotestedId: "o1", byggeplassId: "b1", kjoretidMin: 45, sistOppdatert: 1 },
      { organizationId: ORG, oppmotestedId: "o1", byggeplassId: "b2", kjoretidMin: 60, sistOppdatert: 1 },
    ]).run();
    const kontor = {
      dag: { startAt: START, startLat: 59.9, startLng: 10.7, oppmotestedId: "o1", byggeplassId: null },
      endLat: 59.9,
      endLng: 10.7,
    };
    const { forslag } = forberedBekreftDag(
      lokalDb(),
      kontekst({ ...kontor, valgtByggeplassId: "b2" }),
    );
    expect(forslag.prosjektId).toBe("p2");
    const reise = forslag.datoer.flatMap((d) => d.rader).filter((r) => r.erReise);
    expect(reise.length).toBeGreaterThan(0);
    expect(reise.every((r) => r.byggeplassId === "b2")).toBe(true);
    expect(reise.every((r) => r.reiseKjoretidMin === 60)).toBe(true);
    // Reiserader bærer aldri maskin/vare.
    expect(reise.every((r) => radTilleggNokkel(DATO, r) === null)).toBe(true);
  });
});

describe("Dom (57) m1 — M7: lokal maskinrad uten prosjekt arver sedelens", () => {
  it("🔴 eksisterende maskinrad med projectId null teller mot sedelens prosjekt", () => {
    db().insert(dagsseddelLocal).values({
      id: "eks", userId: BRUKER, organizationId: ORG, projectId: "p1", aktivitetId: "a1",
      dato: DATO, status: "draft", pauseMin: 0, sistEndretLokalt: 1,
    }).run();
    db().insert(sheetMachineLocal).values({
      id: "m-null", dagsseddelId: "eks", projectId: null, vehicleId: "eq-9", timer: 7.5,
      sistEndretLokalt: 1,
    }).run();
    db().insert(sheetTimerLocal).values({
      id: "t-eks7", dagsseddelId: "eks", projectId: "p1", aktivitetId: "a1", lonnsartId: "L-normal",
      timer: 7.5, sistEndretLokalt: 1,
    }).run();
    const { forslag } = forberedBekreftDag(lokalDb(), kontekst());
    const grunnlag = vaktGrunnlag(lokalDb(), BRUKER, forslag);
    expect(grunnlag!.foer.maskin).toMatchObject([{ id: "m-null", projectId: "p1", externalCostObjectId: null, timer: 7.5 }]);
    // 7,5 arvet + 9 nye på p1 = 16,5 > 7,5 + 7,5 arbeid → brudd. Uten arv havner
    // raden i en egen null-bøtte og bruddet forsvinner (negativkontroll under).
    const ni = [{ ...MASKIN_3.maskiner[0]!, timer: 9 }];
    expect(maskinBruddForTillegg(grunnlag, ni)).toHaveLength(1);
    const utenArv = (g: JobbGrunnlag): JobbGrunnlag => ({
      ...g,
      maskin: g.maskin.map((m) => (m.id === "m-null" ? { ...m, projectId: null } : m)),
    });
    expect(maskinBruddForTillegg({ ...grunnlag!, foer: utenArv(grunnlag!.foer), etter: utenArv(grunnlag!.etter) }, ni)).toEqual([]);
  });
});

/** Draft-sedel på startdatoen med én eksisterende arbeidsrad for p1 (2 t). */
function seedEksisterendeRad() {
  db().insert(dagsseddelLocal).values({
    id: "eks", userId: BRUKER, organizationId: ORG, projectId: "p1", aktivitetId: "a1",
    dato: DATO, status: "draft", pauseMin: 0, sistEndretLokalt: 1,
  }).run();
  db().insert(sheetTimerLocal).values({
    id: "t-eks", dagsseddelId: "eks", projectId: "", aktivitetId: "a1", lonnsartId: "L-normal", timer: 2,
    sistEndretLokalt: 1,
  }).run();
}

type ToRaderTid = { a: [string, string]; b: [string, string] };
/**
 * Startdatoen delt i to arbeidsrader med SAMME lønnsart (samme bøtte):
 * A (radIndeks 0, 4 t) og B (radIndeks 1, 3,5 t). `tid` bestemmer klokka;
 * radene sorteres etter fra-tid som skjermen viser dem.
 */
function toRader(tid: ToRaderTid): Dagsforslag {
  const { forslag } = forberedBekreftDag(lokalDb(), kontekst());
  const d = forslag.datoer.find((x) => x.erStartSegment)!;
  const mal = d.rader.find((r) => !r.erReise)!;
  const a: DagsforslagRad = { ...mal, radIndeks: 0, fraTid: tid.a[0], tilTid: tid.a[1], timer: 4, pauseMin: 0 };
  const b: DagsforslagRad = { ...mal, radIndeks: 1, fraTid: tid.b[0], tilTid: tid.b[1], timer: 3.5, pauseMin: 0 };
  const rader = [a, b].sort((x, y) => (x.fraTid ?? "").localeCompare(y.fraTid ?? ""));
  return { ...forslag, datoer: forslag.datoer.map((x) => (x === d ? { ...d, rader } : x)) };
}
const VANLIG: ToRaderTid = { a: ["07:00", "11:00"], b: ["11:30", "15:00"] };
/** Tidsretting som bytter rekkefølgen: B ligger nå først på dagen. */
const BYTTET: ToRaderTid = { a: ["11:00", "15:00"], b: ["07:00", "10:30"] };
const radMedTimer = (timer: number) => arbeidsrader().find((r) => r.timer === timer)!;

describe("PRESISERING TILLEGG (GO 2026-11-13) — maskin/vare pr. arbeidsrad", () => {
  it("🔴 flere rader på kortet → ingenting uten rad: eksisterende rad får aldri linjer, tomt tillegg skriver ingenting", () => {
    seedEksisterendeRad();
    const { forslag } = forberedBekreftDag(lokalDb(), kontekst());
    // Bare forslagets egne rader kan bære linjer — ikke kortets eksisterende rad.
    expect(tilleggRader(forslag).map((r) => r.nokkel)).toEqual([radNokkel(forslag)]);
    const { handling } = bekreftDag(lokalDb(), medBeskrivelse(forslag), skriveCtx(), {});
    expect(handling.type).toBe("suksess");
    expect(tellTillegg()).toEqual({ maskin: 0, varer: 0 });
  });

  it("negativkontroll: samme kort, vare lagt på forslagets rad → skrevet på den raden, ikke på t-eks", () => {
    seedEksisterendeRad();
    const { forslag } = forberedBekreftDag(lokalDb(), kontekst());
    bekreftDag(lokalDb(), medBeskrivelse(forslag), skriveCtx(), paaRad(forslag, VARE));
    const v = db().select().from(vareforbrukLocal).all();
    expect(v).toHaveLength(1);
    expect(v[0]!.sheetTimerId).not.toBe("t-eks");
    expect(arbeidsrader().find((r) => r.id === v[0]!.sheetTimerId)).toBeDefined();
  });

  it("🔴 ORDRE 24: linje lagt på rad 2 havner på kortets første rad (negativkontroll: ikke rad 2)", () => {
    const forslag = toRader(VANLIG);
    const { handling } = bekreftDag(lokalDb(), medBeskrivelse(forslag), skriveCtx(), paaRad(forslag, MASKIN_3, 1));
    expect(handling.type).toBe("suksess");
    const m = db().select().from(sheetMachineLocal).all();
    expect(m).toHaveLength(1);
    expect(m[0]!.sheetTimerId).toBe(radMedTimer(4).id);
    expect(m[0]!.sheetTimerId).not.toBe(radMedTimer(3.5).id);
  });

  it("🔴 ORDRE 24: maskin over første rads timer fordeles videre (7 t → 4 + 3), suksess", () => {
    const forslag = toRader(VANLIG);
    const sju: BekreftDagTillegg = { maskiner: [{ ...MASKIN_3.maskiner[0]!, timer: 7 }], varer: [] };
    const r = bekreftDag(lokalDb(), medBeskrivelse(forslag), skriveCtx(), paaRad(forslag, sju, 1));
    expect(r.handling.type).toBe("suksess");
    const m = db().select().from(sheetMachineLocal).all();
    expect(m.map((x) => [x.sheetTimerId, x.timer]).sort()).toEqual(
      [[radMedTimer(4).id, 4], [radMedTimer(3.5).id, 3]].sort(),
    );
  });

  it("🔴 maskin over kortets sum (8 t mot 7,5 t) → maskinBrudd og ingenting skrevet", () => {
    const forslag = toRader(VANLIG);
    const fire: BekreftDagTillegg = { maskiner: [{ ...MASKIN_3.maskiner[0]!, timer: 8 }], varer: VARE.varer };
    const r = bekreftDag(lokalDb(), medBeskrivelse(forslag), skriveCtx(), paaRad(forslag, fire, 1));
    expect(r.handling.type).toBe("maskinBrudd");
    expect(r.resultat).toBeNull();
    expect(db().select().from(dagsseddelLocal).all()).toHaveLength(0);
    expect(tellTillegg()).toEqual({ maskin: 0, varer: 0 });
  });

  it("negativkontroll: samme 4 t på rad 1 (4 t) → suksess", () => {
    const forslag = toRader(VANLIG);
    const fire: BekreftDagTillegg = { maskiner: [{ ...MASKIN_3.maskiner[0]!, timer: 4 }], varer: [] };
    const r = bekreftDag(lokalDb(), medBeskrivelse(forslag), skriveCtx(), paaRad(forslag, fire, 0));
    expect(r.handling.type).toBe("suksess");
    expect(db().select().from(sheetMachineLocal).all()[0]!.sheetTimerId).toBe(radMedTimer(4).id);
  });

  it("🔴 raden forsvant → tilleggUtenRad, ingenting skrevet, dagen står paagaar", () => {
    const { forslag: foer } = forberedBekreftDag(lokalDb(), kontekst());
    const perRad = paaRad(foer, { maskiner: MASKIN_3.maskiner, varer: VARE.varer });
    const { forslag: etter } = forberedBekreftDag(lokalDb(), kontekst(), { perDato: { [DATO]: { fjernArbeid: true } } });
    expect(tilleggUtenRad(etter, perRad)).toEqual(Object.keys(perRad));
    const { handling, resultat } = bekreftDag(lokalDb(), medBeskrivelse(etter), skriveCtx(), perRad);
    expect(handling).toEqual({ type: "tilleggUtenRad", nokler: Object.keys(perRad) });
    expect(resultat).toBeNull();
    expect(tellTillegg()).toEqual({ maskin: 0, varer: 0 });
    expect(db().select().from(sheetTimerLocal).all()).toHaveLength(0);
    expect(db().select().from(arbeidsdagLocal).all()[0]!.status).toBe("paagaar");
  });

  it("🔴 fra-tid rettet → samme nøkkel, linjene står og skrives på den rettede raden (negativkontroll: fjernet rad over)", () => {
    const { forslag: foer } = forberedBekreftDag(lokalDb(), kontekst());
    const perRad = paaRad(foer, VARE);
    const { forslag: rettet } = forberedBekreftDag(lokalDb(), kontekst(), { perDato: { [DATO]: { arbeidFra: "08:00" } } });
    expect(radNokkel(rettet)).toBe(radNokkel(foer));
    expect(tilleggUtenRad(rettet, perRad)).toEqual([]);
    const { handling } = bekreftDag(lokalDb(), medBeskrivelse(rettet), skriveCtx(), perRad);
    expect(handling.type).toBe("suksess");
    const v = db().select().from(vareforbrukLocal).all();
    expect(v).toHaveLength(1);
    expect(arbeidsrader().find((r) => r.id === v[0]!.sheetTimerId)!.fraTid).toBe("08:00");
  });

  it("🔴 tidsretting bytter rekkefølgen → linjen blir på samme rad (B), ikke på posisjonen", () => {
    const foer = toRader(VANLIG);
    const perRad = paaRad(foer, MASKIN_3, 1);
    const etter = toRader(BYTTET);
    // B ligger nå først på dagen, men nøkkelen følger B.
    const startEtter = etter.datoer.find((d) => d.erStartSegment)!.rader.filter((r) => !r.erReise);
    expect(startEtter.map((r) => r.radIndeks)).toEqual([1, 0]);
    expect(tilleggUtenRad(etter, perRad)).toEqual([]);
    const { handling } = bekreftDag(lokalDb(), medBeskrivelse(etter), skriveCtx(), perRad);
    expect(handling.type).toBe("suksess");
    const m = db().select().from(sheetMachineLocal).all();
    expect(m).toHaveLength(1);
    expect(m[0]!.sheetTimerId).toBe(radMedTimer(3.5).id);
    expect(radMedTimer(3.5).fraTid).toBe("07:00");
  });

  it("ORDRE 24: linje under A sin nøkkel havner også på kortets første rad i tid (B etter byttet)", () => {
    const etter = toRader(BYTTET);
    const d = etter.datoer.find((x) => x.erStartSegment)!;
    const posisjonB = d.rader.filter((r) => !r.erReise).findIndex((r) => r.timer === 3.5);
    expect(posisjonB).toBe(0);
    const posisjonsNokkel = radTilleggNokkel(d.dato, { erReise: false, radIndeks: posisjonB })!;
    bekreftDag(lokalDb(), medBeskrivelse(etter), skriveCtx(), { [posisjonsNokkel]: MASKIN_3 });
    expect(db().select().from(sheetMachineLocal).all()[0]!.sheetTimerId).toBe(radMedTimer(3.5).id);
  });
});

describe("ORDRE Tillegg/Utlegg 3a/3b (GO 2026-11-13)", () => {
  /** B får en annen lønnsart enn ved første visning. */
  function medLonnsartPaaB(f: Dagsforslag, lonnsartId: string): Dagsforslag {
    return {
      ...f,
      datoer: f.datoer.map((d) => ({
        ...d,
        rader: d.rader.map((r) => (!r.erReise && r.radIndeks === 1 ? { ...r, lonnsartId } : r)),
      })),
    };
  }
  function seedOvertid() {
    db().insert(lonnsartLocal).values({
      id: "L-overtid", organizationId: ORG, type: "ordinaer", navn: "Overtid 50",
      aktiv: true, erStandardvalg: false, sistOppdatert: 1,
    }).run();
  }

  it("🔴 3a: lønnsart byttet på B (overtid) → maskinen på kortets første rad (A, normaltid), suksess", () => {
    seedOvertid();
    const foer = toRader(VANLIG);
    const perRad = paaRad(foer, MASKIN_3, 1);
    const etter = medLonnsartPaaB(foer, "L-overtid");
    expect(tilleggUtenRad(etter, perRad)).toEqual([]);
    const { handling } = bekreftDag(lokalDb(), medBeskrivelse(etter), skriveCtx(), perRad);
    expect(handling.type).toBe("suksess");
    const m = db().select().from(sheetMachineLocal).all();
    expect(m).toHaveLength(1);
    const b = radMedTimer(3.5);
    expect(m[0]!.sheetTimerId).toBe(radMedTimer(4).id);
    expect(b.lonnsartId).toBe("L-overtid");
  });

  it("negativkontroll 3a: gammel nøkkel (dato|lønnsart|radIndeks) → tilleggUtenRad, ingenting skrevet", () => {
    seedOvertid();
    const foer = toRader(VANLIG);
    const d = foer.datoer.find((x) => x.erStartSegment)!;
    const gammelNokkel = `tillegg:${d.dato}|L-normal|1`;
    const etter = medLonnsartPaaB(foer, "L-overtid");
    const perRad: TilleggPerRad = { [gammelNokkel]: MASKIN_3 };
    const { handling, resultat } = bekreftDag(lokalDb(), medBeskrivelse(etter), skriveCtx(), perRad);
    expect(handling).toEqual({ type: "tilleggUtenRad", nokler: [gammelNokkel] });
    expect(resultat).toBeNull();
    expect(tellTillegg()).toEqual({ maskin: 0, varer: 0 });
  });

  it("🔴 3b: eksisterende draft-sedel uten prosjekt (server-null lagres lokalt som tom streng) → maskinen skrives med radens prosjekt (ingen stille retur)", () => {
    db().insert(dagsseddelLocal).values({
      id: "uten-prosjekt", userId: BRUKER, organizationId: ORG, projectId: "", aktivitetId: "a1",
      dato: DATO, status: "draft", pauseMin: 0, sistEndretLokalt: 1,
    }).run();
    const { forslag } = forberedBekreftDag(lokalDb(), kontekst());
    const { handling } = bekreftDag(lokalDb(), medBeskrivelse(forslag), skriveCtx(), paaRad(forslag, MASKIN_3));
    expect(handling.type).toBe("suksess");
    const m = db().select().from(sheetMachineLocal).all();
    expect(m).toHaveLength(1);
    expect(m[0]!.dagsseddelId).toBe("uten-prosjekt");
    expect(m[0]!.projectId).toBe("p1");
  });

  it("negativkontroll 3b: den gamle konteksten gir null for samme sedel (koden returnerte da uten å skrive)", () => {
    db().insert(dagsseddelLocal).values({
      id: "uten-prosjekt", userId: BRUKER, organizationId: ORG, projectId: "", aktivitetId: "a1",
      dato: DATO, status: "draft", pauseMin: 0, sistEndretLokalt: 1,
    }).run();
    expect(sedelKontekstLokalt(lokalDb(), "uten-prosjekt")).toBeNull();
  });
});

describe("ORDRE Tillegg/Utlegg i Bekreft dag (GO 2026-11-13)", () => {
  beforeEach(() => {
    holder.raw.run(
      "DELETE FROM sheet_tillegg_local; DELETE FROM sheet_utlegg_local; DELETE FROM sheet_utlegg_vedlegg_local;",
    );
  });
  const UTLEGG: NyttUtlegg = {
    id: "utl-1", projectId: "p2", expenseCategoryId: "kat-1", belop: 250, kommentar: "Parkering",
    ordningVedFoering: "utlegg", foertVed: 500,
    kvittering: { lokalSti: "file:///kv.jpg", filnavn: "kvittering-1.jpg", filstorrelse: 1234 },
  };
  const LINJER: LonnUtlegg = {
    tillegg: [{ lokalId: "lt-1", projectId: "p2", tilleggId: "t-smuss", antall: 1, kommentar: null }],
    utlegg: [UTLEGG],
  };
  const tell = () => ({
    tillegg: db().select().from(schema.sheetTilleggLocal).all().length,
    utlegg: db().select().from(schema.sheetUtleggLocal).all().length,
    vedlegg: db().select().from(schema.sheetUtleggVedleggLocal).all().length,
  });
  const INGEN = { tillegg: 0, utlegg: 0, vedlegg: 0 };

  it("🔴 skrives ved Bekreft på første åpne dato sin sedel med valgt prosjekt; kvitteringen køes", () => {
    const forslag = toRader(VANLIG);
    const { handling, resultat } = bekreftDag(lokalDb(), medBeskrivelse(forslag), skriveCtx(), {}, LINJER);
    expect(handling.type).toBe("suksess");
    expect(resultat?.lonnUtleggSkrevet).toBe(true);
    const sedel = resultat!.forsteLagredeSheetId!;
    const l = db().select().from(schema.sheetTilleggLocal).all();
    expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({ id: "lt-1", dagsseddelId: sedel, projectId: "p2", tilleggId: "t-smuss", antall: 1 });
    const u = db().select().from(schema.sheetUtleggLocal).all();
    expect(u).toHaveLength(1);
    expect(u[0]).toMatchObject({ id: "utl-1", dagsseddelId: sedel, projectId: "p2", belop: 250, foertVed: 500 });
    const v = db().select().from(schema.sheetUtleggVedleggLocal).all();
    expect(v).toHaveLength(1);
    expect(v[0]).toMatchObject({ sheetUtleggId: "utl-1", lokalSti: "file:///kv.jpg", serverUrl: null });
    expect(resultat!.utleggKo).toEqual([expect.objectContaining({ sheetUtleggId: "utl-1", vedleggId: v[0]!.id })]);
  });

  it("negativkontroll: uten linjer → ingenting skrevet, ingen kø", () => {
    const { handling, resultat } = bekreftDag(lokalDb(), medBeskrivelse(toRader(VANLIG)), skriveCtx(), {});
    expect(handling.type).toBe("suksess");
    expect(resultat?.lonnUtleggSkrevet).toBe(false);
    expect(resultat?.utleggKo).toEqual([]);
    expect(tell()).toEqual(INGEN);
  });

  it("🔴 alle datoer sendt → tilleggUtleggUtenDag, ingenting skrevet", () => {
    db().insert(dagsseddelLocal).values({
      id: "sendt1", userId: BRUKER, organizationId: ORG, projectId: "p1", aktivitetId: "a1",
      dato: DATO, status: "sent", sistEndretLokalt: 1,
    }).run();
    const { forslag } = forberedBekreftDag(lokalDb(), kontekst());
    const { handling, resultat } = bekreftDag(lokalDb(), medBeskrivelse(forslag), skriveCtx(), {}, LINJER);
    expect(handling).toEqual({ type: "tilleggUtleggUtenDag" });
    expect(resultat).toBeNull();
    expect(tell()).toEqual(INGEN);
    expect(db().select().from(arbeidsdagLocal).all()[0]!.status).toBe("paagaar");
  });

  it("🔴 RETUR M3 + ORDRE 26: datoen sendes mellom forslag og Bekreft → datoSendtUnderveis, ingenting skrevet, dagen åpen; ny utregning → tilleggUtleggUtenDag", () => {
    // Forslaget regnes mens datoen er åpen ...
    const { forslag } = forberedBekreftDag(lokalDb(), kontekst());
    expect(forslag.datoer.some((d) => !d.blokkert)).toBe(true);
    // ... så sendes sedelen (f.eks. fra en annen enhet via sync) før Bekreft.
    db().insert(dagsseddelLocal).values({
      id: "sendt1", userId: BRUKER, organizationId: ORG, projectId: "p1", aktivitetId: "a1",
      dato: DATO, status: "sent", sistEndretLokalt: 1,
    }).run();
    const timerFor = db().select().from(schema.sheetTimerLocal).all().length;
    const { handling, resultat } = bekreftDag(lokalDb(), medBeskrivelse(forslag), skriveCtx(), {}, LINJER);
    // ORDRE 26: vakten stopper FØR anvendDagsforslag (før: tilleggUtleggUtenDag etter et forsøk).
    expect(handling).toEqual({ type: "datoSendtUnderveis", datoer: [DATO] });
    expect(resultat).toBeNull();
    expect(tell()).toEqual(INGEN);
    expect(db().select().from(schema.sheetTimerLocal).all()).toHaveLength(timerFor);
    expect(db().select().from(arbeidsdagLocal).all()[0]!.status).toBe("paagaar");
    // Skjermen regner ut på nytt → datoen er blokkert → samme stopp som før 26.
    const { forslag: nytt } = forberedBekreftDag(lokalDb(), kontekst());
    const igjen = bekreftDag(lokalDb(), medBeskrivelse(nytt), skriveCtx(), {}, LINJER);
    expect(igjen.handling).toEqual({ type: "tilleggUtleggUtenDag" });
    expect(tell()).toEqual(INGEN);
  });

  it("negativkontroll M3: samme race uten linjer → datoSendtUnderveis (ORDRE 26); etter ny utregning blokkertSendt som før", () => {
    const { forslag } = forberedBekreftDag(lokalDb(), kontekst());
    db().insert(dagsseddelLocal).values({
      id: "sendt1", userId: BRUKER, organizationId: ORG, projectId: "p1", aktivitetId: "a1",
      dato: DATO, status: "sent", sistEndretLokalt: 1,
    }).run();
    const { handling } = bekreftDag(lokalDb(), medBeskrivelse(forslag), skriveCtx(), {});
    expect(handling).toEqual({ type: "datoSendtUnderveis", datoer: [DATO] });
    const { forslag: nytt } = forberedBekreftDag(lokalDb(), kontekst());
    expect(bekreftDag(lokalDb(), medBeskrivelse(nytt), skriveCtx(), {}).handling.type).toBe("blokkertSendt");
  });

  it("negativkontroll: samme sendte dato uten linjer → blokkertSendt som før (ingen ny sperre)", () => {
    db().insert(dagsseddelLocal).values({
      id: "sendt1", userId: BRUKER, organizationId: ORG, projectId: "p1", aktivitetId: "a1",
      dato: DATO, status: "sent", sistEndretLokalt: 1,
    }).run();
    const { forslag } = forberedBekreftDag(lokalDb(), kontekst());
    const { handling } = bekreftDag(lokalDb(), medBeskrivelse(forslag), skriveCtx(), {}, { tillegg: [], utlegg: [] });
    expect(handling.type).toBe("blokkertSendt");
  });

  it("🔴 manglerBeskrivelse → ingenting skrevet", () => {
    const { handling } = bekreftDag(lokalDb(), toRader(VANLIG), skriveCtx(), {}, LINJER);
    expect(handling.type).toBe("manglerBeskrivelse");
    expect(tell()).toEqual(INGEN);
  });

  it("🔴 maskinBrudd → ingenting skrevet", () => {
    const forslag = toRader(VANLIG);
    const fire: BekreftDagTillegg = { maskiner: [{ ...MASKIN_3.maskiner[0]!, timer: 8 }], varer: [] };
    const { handling } = bekreftDag(lokalDb(), medBeskrivelse(forslag), skriveCtx(), paaRad(forslag, fire, 1), LINJER);
    expect(handling.type).toBe("maskinBrudd");
    expect(tell()).toEqual(INGEN);
  });

  it("🔴 tilleggUtenRad → ingenting skrevet", () => {
    const forslag = toRader(VANLIG);
    const perRad: TilleggPerRad = { [`tillegg:${DATO}|9`]: MASKIN_3 };
    const { handling } = bekreftDag(lokalDb(), medBeskrivelse(forslag), skriveCtx(), perRad, LINJER);
    expect(handling.type).toBe("tilleggUtenRad");
    expect(tell()).toEqual(INGEN);
  });

  it("🔴 standardprosjekt = prosjektet med flest arbeidstimer", () => {
    const f = toRader(VANLIG);
    const medP2 = (indeks: number): Dagsforslag => ({
      ...f,
      datoer: f.datoer.map((d) => ({
        ...d,
        rader: d.rader.map((r) => (!r.erReise && r.radIndeks === indeks ? { ...r, projectId: "p2" } : r)),
      })),
    });
    expect(prosjektMedFlestTimer(medP2(0))).toBe("p2"); // A = 4 t på p2, B = 3,5 t på p1
    expect(prosjektMedFlestTimer(medP2(1))).toBe("p1"); // negativkontroll: B (3,5 t) alene vinner ikke
  });

  describe("T12 — linjene får kortets byggeplass og dagens underprosjekt", () => {
    const seedByggeplasser = () =>
      db().insert(byggeplassLocal).values([
        { id: "b1", organizationId: ORG, projectId: "p1", navn: "B1", lat: 60.0, lng: 10.8, radiusM: 150, sistOppdatert: 1 },
        { id: "b2", organizationId: ORG, projectId: "p1", navn: "B2", lat: 60.1, lng: 10.9, radiusM: 150, sistOppdatert: 1 },
      ]).run();
    const linjer = (byggeplassId: string | null, projectId = "p1"): LonnUtlegg => ({
      tillegg: [{ lokalId: "lt-1", projectId, tilleggId: "t-smuss", antall: 1, kommentar: null, byggeplassId }],
      utlegg: [{ ...UTLEGG, projectId, kvittering: null, byggeplassId }],
    });
    const rader = () => [
      ...db().select().from(schema.sheetTilleggLocal).all(),
      ...db().select().from(schema.sheetUtleggLocal).all(),
    ];

    it("🔴 kort b2 på sedel uten byggeplass → b2 på raden; underprosjektet følger dagen", () => {
      seedByggeplasser();
      const { handling } = bekreftDag(
        lokalDb(), medBeskrivelse(toRader(VANLIG)), { ...skriveCtx(), ecoId: "eco-1" }, {}, linjer("b2"),
      );
      expect(handling.type).toBe("suksess");
      expect(rader().map((r) => [r.byggeplassId, r.externalCostObjectId])).toEqual([["b2", "eco-1"], ["b2", "eco-1"]]);
    });

    it("negativkontroll: uten dagens underprosjekt → null", () => {
      seedByggeplasser();
      bekreftDag(lokalDb(), medBeskrivelse(toRader(VANLIG)), skriveCtx(), {}, linjer("b2"));
      expect(rader().map((r) => r.externalCostObjectId)).toEqual([null, null]);
    });

    it("🔴 kortets byggeplass = sedelens → null (arv), som timeradene", () => {
      seedByggeplasser();
      db().insert(dagsseddelLocal).values({
        id: "med-b1", userId: BRUKER, organizationId: ORG, projectId: "p1", aktivitetId: "a1",
        dato: DATO, status: "draft", pauseMin: 0, byggeplassId: "b1", sistEndretLokalt: 1,
      }).run();
      const { forslag } = forberedBekreftDag(lokalDb(), kontekst());
      const { resultat } = bekreftDag(lokalDb(), medBeskrivelse(forslag), skriveCtx(), {}, linjer("b1"));
      expect(resultat?.forsteLagredeSheetId).toBe("med-b1");
      expect(rader().map((r) => r.byggeplassId)).toEqual([null, null]);
    });

    it("🔴 underprosjektet settes bare på dagens prosjekt (negativkontroll: p2 → null)", () => {
      bekreftDag(
        lokalDb(), medBeskrivelse(toRader(VANLIG)), { ...skriveCtx(), ecoId: "eco-1" }, {}, linjer(null, "p2"),
      );
      expect(rader().map((r) => r.externalCostObjectId)).toEqual([null, null]);
    });
  });

  it("🔴 prosjektkortet: skrivUtlegg gir samme rader som før (rad + vedlegg, image/jpeg, serverUrl null)", () => {
    db().insert(dagsseddelLocal).values({
      id: "kort", userId: BRUKER, organizationId: ORG, projectId: "p1", aktivitetId: "a1",
      dato: DATO, status: "draft", pauseMin: 0, sistEndretLokalt: 1,
    }).run();
    const ko = skrivUtlegg(lokalDb(), "kort", UTLEGG, () => "ved-1");
    expect(db().select().from(schema.sheetUtleggLocal).all()).toEqual([
      expect.objectContaining({
        id: "utl-1", dagsseddelId: "kort", projectId: "p2", expenseCategoryId: "kat-1", belop: 250,
        kommentar: "Parkering", ordningVedFoering: "utlegg", foertVed: 500, sistEndretLokalt: 500,
      }),
    ]);
    expect(db().select().from(schema.sheetUtleggVedleggLocal).all()).toEqual([
      expect.objectContaining({
        id: "ved-1", sheetUtleggId: "utl-1", lokalSti: "file:///kv.jpg", serverUrl: null,
        filnavn: "kvittering-1.jpg", mimeType: "image/jpeg", filstorrelse: 1234,
      }),
    ]);
    expect(ko).toMatchObject({ sheetUtleggId: "utl-1", objektId: "utl-1", vedleggId: "ved-1", gpsAktivert: true });
  });

  it("negativkontroll prosjektkortet: uten kvittering → ingen vedlegg, ingen kø", () => {
    const ko = skrivUtlegg(lokalDb(), "kort", { ...UTLEGG, kvittering: null }, () => "ved-1");
    expect(ko).toBeNull();
    expect(tell()).toEqual({ tillegg: 0, utlegg: 1, vedlegg: 0 });
  });
});

describe("ORDRE 34 pkt 1a/2 — maskin uten mengde, «Ført i dag»", () => {
  it("🔴 maskin fra Bekreft dag har aldri mengde/enhet (de føres i prosjektkortet)", () => {
    expect(nyTilleggMaskin({ lokalId: "m1", projectId: "p1", vehicleId: "v1", timer: 3 })).toEqual({
      lokalId: "m1",
      projectId: "p1",
      vehicleId: "v1",
      timer: 3,
      mengde: null,
      enhet: null,
    });
  });

  it("🔴 «Ført i dag» = lagrede linjer + linjene lagt til i denne dialogen, kun prosjektet", () => {
    const lagret = [{ navn: "Grus", antall: 2, enhet: "m3" }];
    const varer = [
      { lokalId: "a", projectId: "p1", vareId: "v1", vareNavn: "Sand", enhet: "tonn", antall: 4, byggeplassId: null },
      { lokalId: "b", projectId: "p2", vareId: "v2", vareNavn: "Kult", enhet: "m3", antall: 1, byggeplassId: null },
    ];
    expect(fortIDagLinjer(lagret, varer, "p1")).toEqual([
      { navn: "Grus", antall: 2, enhet: "m3" },
      { navn: "Sand", antall: 4, enhet: "tonn" },
    ]);
  });
});

/**
 * RETUR (24) (Kenneth 2026-11-16, timer.md «Et prosjektkort inneholder aldri to
 * datoer»): nattevakt 21–06 på samme prosjekt = to kort (21–24 og 00–06), hver
 * med egen beskrivelse og eget sett maskin/varer.
 */
describe("RETUR (24) — kort over midnatt", () => {
  const NATT_SLUTT = "2026-07-02T06:00:00";
  function natt() {
    holder.raw.run("DELETE FROM arbeidsdag_local;");
    seedArbeidsdag("2026-07-01T21:00:00");
    const ctx = kontekst({
      dag: { startAt: "2026-07-01T21:00:00", startLat: null, startLng: null, oppmotestedId: null, byggeplassId: null },
      sluttIso: NATT_SLUTT,
    });
    const { forslag } = forberedBekreftDag(lokalDb(), ctx);
    const neste = forslag.datoer.find((d) => !d.erStartSegment)!.dato;
    return { forslag, neste, ctx: { ...skriveCtx(), sluttIso: NATT_SLUTT } };
  }
  const maskin = (timer: number, vehicleId = "eq-1"): BekreftDagTillegg => ({
    maskiner: [{ ...MASKIN_3.maskiner[0]!, vehicleId, timer }],
    varer: [],
  });

  // Målt: 00–06 trekker 30 min pause (forslagets pauseregel) → kortet har 5,5 arbeidstimer.
  it("🔴 nattevakt 21–06 → to kort med dato i nøkkelen; «+ Maskin»-forvalg 3 t og 5,5 t (pause trukket)", () => {
    const { forslag, neste } = natt();
    const kort = kortMedArbeid(forslag);
    expect(kort.map((k) => k.nokkel)).toEqual(["p1", `${neste}|p1`]);
    expect(kort.map((k) => k.visDato)).toEqual([true, true]);
    const rader = arbeidsraderPerKort(forslag);
    expect(kort.map((k) => kortArbeidstimer(rader.get(k.nokkel) ?? []))).toEqual([3, 5.5]);
  });

  it("🔴 kort 2 starter tomt: gammelt utkast { p1 } fyller kort 1, sperren gjelder kort 2", () => {
    const { forslag, neste, ctx } = natt();
    const gammelt = { ...forslag, beskrivelsePerKort: { p1: "Graving" } };
    const r = bekreftDag(lokalDb(), gammelt, ctx, {});
    expect(r.handling).toEqual({ type: "manglerBeskrivelse", nokler: [`${neste}|p1`] });
    expect(db().select().from(dagsseddelLocal).all()).toHaveLength(0);
  });

  it("🔴 to beskrivelser lagres på hver sin datos sedel", () => {
    const { forslag, neste, ctx } = natt();
    const med = { ...forslag, beskrivelsePerKort: { p1: "Kveld", [`${neste}|p1`]: "Natt" } };
    expect(bekreftDag(lokalDb(), med, ctx, {}).handling.type).toBe("suksess");
    const sedler = new Map(db().select().from(dagsseddelLocal).all().map((s) => [s.id, s.dato]));
    const perDato = arbeidsrader().map((r) => [sedler.get(r.dagsseddelId), r.beskrivelse]);
    expect(perDato.sort()).toEqual([[DATO, "Kveld"], [neste, "Natt"]].sort());
  });

  it("🔴 maskin 4 t på kort 21–24 → maskinBrudd (negativkontroll: 3 t → suksess)", () => {
    const { forslag, ctx } = natt();
    const fire = bekreftDag(lokalDb(), medBeskrivelse(forslag), ctx, paaRad(forslag, maskin(4), 0, DATO));
    expect(fire.handling.type).toBe("maskinBrudd");
    expect(tellTillegg()).toEqual({ maskin: 0, varer: 0 });
    const tre = bekreftDag(lokalDb(), medBeskrivelse(forslag), ctx, paaRad(forslag, maskin(3), 0, DATO));
    expect(tre.handling.type).toBe("suksess");
  });

  it("🔴 maskin 5,5 t på kort 00–06 skrives på neste datos sedel; ingenting flyttes til kort 1 (6 t → brudd)", () => {
    const { forslag, neste, ctx } = natt();
    const seks = bekreftDag(lokalDb(), medBeskrivelse(forslag), ctx, paaRad(forslag, maskin(6), 0, neste));
    expect(seks.handling.type).toBe("maskinBrudd");
    const perRad = paaRad(forslag, maskin(5.5), 0, neste);
    const fordelt = fordelTilleggPaaKort(forslag, perRad);
    expect(Object.keys(fordelt).every((n) => n.includes(neste))).toBe(true);
    expect(bekreftDag(lokalDb(), medBeskrivelse(forslag), ctx, perRad).handling.type).toBe("suksess");
    const m = db().select().from(sheetMachineLocal).all();
    expect(m).toHaveLength(1);
    const sedel = db().select().from(dagsseddelLocal).all().find((s) => s.id === m[0]!.dagsseddelId)!;
    expect(sedel.dato).toBe(neste);
  });

  // RETUR 2 (24), vilkår 1: grunnøkkelen uten dato gjelder KUN startdatoens kort.
  // Mangler det kortet (0 t / blokkert), skal kortet 00–06 likevel aldri vise 21–24-teksten.
  const TO_TEKSTER = (neste: string) => ({ p1: "TEKST DATO 1", [`${neste}|p1`]: "TEKST DATO 2" });
  function utenStartKort(forslag: Dagsforslag, hvordan: "nullTimer" | "blokkert"): Dagsforslag {
    return {
      ...forslag,
      datoer: forslag.datoer.map((d) => {
        if (!d.erStartSegment) return d;
        return hvordan === "blokkert"
          ? { ...d, blokkert: true, rader: [] }
          : { ...d, rader: d.rader.map((r) => (r.erReise ? r : { ...r, timer: 0 })) };
      }),
    };
  }

  for (const hvordan of ["nullTimer", "blokkert"] as const) {
    it(`🔴 RETUR 2 (${hvordan === "nullTimer" ? "a" : "b"}): startdato ${hvordan === "nullTimer" ? "med 0 t" : "blokkert"} → kort 00–06 har dato-nøkkel og egen tekst, aldri dato 1-teksten`, () => {
      const { forslag, neste, ctx } = natt();
      const uten = utenStartKort(forslag, hvordan);
      expect(kortMedArbeid(uten).map((k) => k.nokkel)).toEqual([`${neste}|p1`]);
      // Bare gammel tekst under grunnøkkelen → kortet 00–06 er tomt og sperrer.
      const bareDato1 = bekreftDag(lokalDb(), { ...uten, beskrivelsePerKort: { p1: "TEKST DATO 1" } }, ctx, {});
      expect(bareDato1.handling).toEqual({ type: "manglerBeskrivelse", nokler: [`${neste}|p1`] });
      expect(db().select().from(dagsseddelLocal).all()).toHaveLength(0);
      // Begge tekster → kortet 00–06 lagrer sin egen.
      const med = { ...uten, beskrivelsePerKort: TO_TEKSTER(neste) };
      expect(bekreftDag(lokalDb(), med, ctx, {}).handling.type).toBe("suksess");
      const sedler = new Map(db().select().from(dagsseddelLocal).all().map((x) => [x.id, x.dato]));
      const paaNeste = arbeidsrader().filter((r) => sedler.get(r.dagsseddelId) === neste);
      expect(paaNeste.map((r) => r.beskrivelse)).toEqual(["TEKST DATO 2"]);
    });
  }

  it("🔴 RETUR 2: med startdatoens kort til stede får hvert kort sin tekst (regresjon)", () => {
    const { forslag, neste } = natt();
    const kort = kortMedArbeid({ ...forslag, beskrivelsePerKort: TO_TEKSTER(neste) });
    expect(kort.map((k) => k.nokkel)).toEqual(["p1", `${neste}|p1`]);
  });

  it("🔴 dagsvakt med to arbeidsrader samme dato er fortsatt ETT kort uten dato i etiketten", () => {
    const forslag = toRader(VANLIG);
    const kort = kortMedArbeid(forslag);
    expect(kort.map((k) => [k.nokkel, k.visDato])).toEqual([["p1", false]]);
    expect(kortArbeidstimer(arbeidsraderPerKort(forslag).get("p1") ?? [])).toBe(7.5);
  });
});

describe("ORDRE 25 — tillegg og utlegg følger datokortet på nattevakt", () => {
  const NATT_SLUTT = "2026-07-02T06:00:00";
  beforeEach(() => {
    holder.raw.run("DELETE FROM sheet_tillegg_local; DELETE FROM sheet_utlegg_local; DELETE FROM sheet_utlegg_vedlegg_local;");
  });
  function natt() {
    holder.raw.run("DELETE FROM arbeidsdag_local;");
    seedArbeidsdag("2026-07-01T21:00:00");
    const ctx = kontekst({
      dag: { startAt: "2026-07-01T21:00:00", startLat: null, startLng: null, oppmotestedId: null, byggeplassId: null },
      sluttIso: NATT_SLUTT,
    });
    const { forslag } = forberedBekreftDag(lokalDb(), ctx);
    const neste = forslag.datoer.find((d) => !d.erStartSegment)!.dato;
    return { forslag: medBeskrivelseAlleKort(forslag), neste, ctx: { ...skriveCtx(), sluttIso: NATT_SLUTT } };
  }
  /** Tekst på alle kortene (begge datoer) — sperren for tom beskrivelse er ikke det som testes her. */
  function medBeskrivelseAlleKort(f: Dagsforslag): Dagsforslag {
    return { ...f, beskrivelsePerKort: Object.fromEntries(kortMedArbeid(f).map((k) => [k.nokkel, "Arbeid"])) };
  }
  const tillegg = (dato?: string): LonnUtlegg["tillegg"][number] => ({
    lokalId: "lt-1", projectId: "p1", tilleggId: "t-smuss", antall: 1, kommentar: null, byggeplassId: null,
    ...(dato !== undefined ? { dato } : {}),
  });
  const utlegg = (dato?: string): NyttUtlegg => ({
    id: "utl-1", projectId: "p1", expenseCategoryId: "kat-1", belop: 250, kommentar: null,
    ordningVedFoering: "utlegg", foertVed: 500, kvittering: null, byggeplassId: null,
    ...(dato !== undefined ? { dato } : {}),
  });
  const datoFor = (sheetId: string) => db().select().from(dagsseddelLocal).all().find((x) => x.id === sheetId)?.dato;
  const lagre = (forslag: Dagsforslag, ctx: ReturnType<typeof skriveCtx>, l: LonnUtlegg) =>
    bekreftDag(lokalDb(), forslag, ctx, {}, knyttLonnUtleggTilKort(l, kortMedArbeid(forslag), forslag));

  it("🔴 nattevakt 21–06: tillegg på 17.11-kortet → 17.11-sedelen; utlegg på 16.11-kortet → 16.11-sedelen", () => {
    const { forslag, neste, ctx } = natt();
    const r = lagre(forslag, ctx, { tillegg: [tillegg(neste)], utlegg: [utlegg(DATO)] });
    expect(r.handling.type).toBe("suksess");
    const t = db().select().from(schema.sheetTilleggLocal).all();
    const u = db().select().from(schema.sheetUtleggLocal).all();
    expect(t.map((x) => datoFor(x.dagsseddelId))).toEqual([neste]);
    expect(u.map((x) => datoFor(x.dagsseddelId))).toEqual([DATO]);
  });

  it("🔴 kortvalget er datokortene med dato i etiketten; ny linje får startdatoens kort (forvalg)", () => {
    const { forslag, neste } = natt();
    const kort = kortMedArbeid(forslag);
    expect(kort.map((k) => [k.dato, k.visDato, k.paaStartDato])).toEqual([[DATO, true, true], [neste, true, false]]);
    expect(kortMedFlestTimer(forslag, "p1")).toMatchObject({ dato: DATO });
  });

  it("🔴 dato 1 blokkert (sendt) → bare 17.11 valgbart; linje valgt på 16.11 lagres på 17.11, sendt sedel urørt", () => {
    db().insert(dagsseddelLocal).values({
      id: "sendt1", userId: BRUKER, organizationId: ORG, projectId: "p1", aktivitetId: "a1",
      dato: DATO, status: "sent", sistEndretLokalt: 1,
    }).run();
    const { forslag, neste, ctx } = natt();
    const kort = kortMedArbeid(forslag);
    expect(kort.map((k) => k.dato)).toEqual([neste]);
    expect(kortForLinje(tillegg(DATO), kort, forslag)).toMatchObject({ dato: neste });
    const r = lagre(forslag, ctx, { tillegg: [tillegg(DATO)], utlegg: [utlegg()] });
    expect(r.resultat?.lonnUtleggSkrevet).toBe(true);
    const alle = [...db().select().from(schema.sheetTilleggLocal).all(), ...db().select().from(schema.sheetUtleggLocal).all()];
    expect(alle.map((x) => datoFor(x.dagsseddelId))).toEqual([neste, neste]);
    expect(alle.some((x) => x.dagsseddelId === "sendt1")).toBe(false);
  });

  it("🔴 utkast fra før 25 (linje uten dato) → startdatoens kort, aldri kastet", () => {
    const { forslag, ctx } = natt();
    const gammelUtenBp = { ...tillegg(), lokalId: "lt-2" };
    delete (gammelUtenBp as { byggeplassId?: string | null }).byggeplassId;
    const r = lagre(forslag, ctx, { tillegg: [tillegg(), gammelUtenBp], utlegg: [utlegg()] });
    expect(r.handling.type).toBe("suksess");
    const alle = [...db().select().from(schema.sheetTilleggLocal).all(), ...db().select().from(schema.sheetUtleggLocal).all()];
    expect(alle).toHaveLength(3);
    expect(alle.map((x) => datoFor(x.dagsseddelId))).toEqual([DATO, DATO, DATO]);
  });

  it("🔴 dagsvakt: ett kort uten dato (ingen kortvalg), lagring på første åpne sedel som før", () => {
    const forslag = medBeskrivelse(toRader(VANLIG));
    const kort = kortMedArbeid(forslag);
    expect(kort.map((k) => [k.dato, k.visDato])).toEqual([[DATO, false]]);
    const r = lagre(forslag, skriveCtx(), { tillegg: [tillegg()], utlegg: [utlegg()] });
    const sedel = r.resultat!.forsteLagredeSheetId!;
    expect(db().select().from(schema.sheetTilleggLocal).all().map((x) => x.dagsseddelId)).toEqual([sedel]);
    expect(db().select().from(schema.sheetUtleggLocal).all().map((x) => x.dagsseddelId)).toEqual([sedel]);
  });

  /**
   * ORDRE (26) (Kenneth 2026-11-16, timer.md «Tillegg og utlegg følger
   * datokortet»): forslaget er tegnet; så blir en dato sendt (timerSync-pull,
   * f.eks. sendt fra web) før arbeideren trykker Bekreft.
   */
  describe("ORDRE 26 — dato sendt mens Bekreft dag står", () => {
    const sendSedel = (dato: string, id = `sendt-${dato}`) =>
      db().insert(dagsseddelLocal).values({
        id, userId: BRUKER, organizationId: ORG, projectId: "p1", aktivitetId: "a1",
        dato, status: "sent", sistEndretLokalt: 1,
      }).run();
    const tell = () => ({
      sedler: db().select().from(dagsseddelLocal).all().length,
      timer: db().select().from(sheetTimerLocal).all().length,
      tillegg: db().select().from(schema.sheetTilleggLocal).all().length,
      utlegg: db().select().from(schema.sheetUtleggLocal).all().length,
    });
    const dagStatus = () => db().select().from(arbeidsdagLocal).all()[0]?.status;

    it("🔴 17.11 sendt mellom tegning og trykk → stopp, 0 skrivinger, datoen navngitt", () => {
      const { forslag, neste, ctx } = natt();
      sendSedel(neste);
      const r = lagre(forslag, ctx, { tillegg: [tillegg(neste)], utlegg: [utlegg(DATO)] });
      expect(r.handling).toEqual({ type: "datoSendtUnderveis", datoer: [neste] });
      expect(r.resultat).toBeNull();
      expect(tell()).toEqual({ sedler: 1, timer: 0, tillegg: 0, utlegg: 0 });
      expect(dagStatus()).toBe("paagaar");
    });

    it("🔴 bare linjas dato er sendt (16.11, timene på begge datoer) → stopp før timene skrives", () => {
      const { forslag, ctx } = natt();
      sendSedel(DATO);
      const r = lagre(forslag, ctx, { tillegg: [], utlegg: [utlegg(DATO)] });
      expect(r.handling).toEqual({ type: "datoSendtUnderveis", datoer: [DATO] });
      expect(tell()).toEqual({ sedler: 1, timer: 0, tillegg: 0, utlegg: 0 });
    });

    it("🔴 etter ny utregning: 17.11 vises sendt, linja står på 16.11-kortet og lagres der; ny Bekreft er ren", () => {
      const { forslag, neste, ctx } = natt();
      sendSedel(neste);
      const linjer = { tillegg: [tillegg(neste)], utlegg: [utlegg(neste)] };
      expect(lagre(forslag, ctx, linjer).handling.type).toBe("datoSendtUnderveis");
      // Skjermen regner ut på nytt (sendtNonce) — samme dag, samme slutt.
      const kontekstNatt = kontekst({
        dag: { startAt: "2026-07-01T21:00:00", startLat: null, startLng: null, oppmotestedId: null, byggeplassId: null },
        sluttIso: NATT_SLUTT,
      });
      const nytt = medBeskrivelseAlleKort(forberedBekreftDag(lokalDb(), kontekstNatt).forslag);
      expect(nytt.datoer.find((d) => d.dato === neste)?.blokkert).toBe(true);
      const kort = kortMedArbeid(nytt);
      expect(kort.map((k) => k.dato)).toEqual([DATO]);
      expect(kortForLinje(linjer.tillegg[0]!, kort, nytt)).toMatchObject({ dato: DATO });
      const r = lagre(nytt, ctx, linjer);
      expect(r.handling.type).toBe("delvisSendt");
      const alle = [...db().select().from(schema.sheetTilleggLocal).all(), ...db().select().from(schema.sheetUtleggLocal).all()];
      expect(alle.map((x) => datoFor(x.dagsseddelId))).toEqual([DATO, DATO]);
      expect(alle.some((x) => x.dagsseddelId === `sendt-${neste}`)).toBe(false);
    });

    it("dagsvakt uten konflikt: vakten slipper gjennom, lagring som før", () => {
      const forslag = medBeskrivelse(toRader(VANLIG));
      const r = lagre(forslag, skriveCtx(), { tillegg: [tillegg()], utlegg: [] });
      expect(r.handling.type).toBe("suksess");
      expect(tell().tillegg).toBe(1);
    });

    describe("reserven `forsteLagredeSheetId`", () => {
      it("🔴 linje uten kort (prosjekt uten arbeid, ingen dato) → startdatoens sedel på nattevakt", () => {
        const { forslag, ctx } = natt();
        const utenKort = { ...tillegg(), projectId: "p2" };
        const r = lagre(forslag, ctx, { tillegg: [utenKort], utlegg: [] });
        expect(r.handling.type).toBe("suksess");
        const t = db().select().from(schema.sheetTilleggLocal).all();
        expect(t.map((x) => x.dagsseddelId)).toEqual([r.resultat!.forsteLagredeSheetId]);
        expect(t.map((x) => datoFor(x.dagsseddelId))).toEqual([DATO]);
      });

      it("🔴 linje MED dato som ikke er åpen i forslaget → feil før noe skrives, aldri flyttet", () => {
        const { forslag, ctx } = natt();
        const l = { tillegg: [tillegg("2026-07-05")], utlegg: [] };
        expect(() => anvendDagsforslag(lokalDb(), forslag, ctx, undefined, l)).toThrow(DatokortUtenSedelFeil);
        expect(tell()).toEqual({ sedler: 0, timer: 0, tillegg: 0, utlegg: 0 });
      });

      it("🔴 vakten forbigått (dato sendt under skrivingen) → linja flyttes ikke til den andre datoen", () => {
        const { forslag, neste, ctx } = natt();
        sendSedel(neste);
        const l = { tillegg: [tillegg(neste)], utlegg: [utlegg(neste)] };
        expect(() => anvendDagsforslag(lokalDb(), forslag, ctx, undefined, l)).toThrow(DatokortUtenSedelFeil);
        expect(tell().tillegg + tell().utlegg).toBe(0);
      });
    });
  });
});

describe("RETUR (24) V1 — samme maskin to ganger på ett kort", () => {
  it("🔴 eq-1 4 t + eq-1 3 t på kort 4 + 3,5 → rad 1 får 4, rad 2 får 3 (ikke 7 t på 4 t-raden)", () => {
    const forslag = toRader(VANLIG);
    const to: BekreftDagTillegg = {
      maskiner: [
        { ...MASKIN_3.maskiner[0]!, lokalId: "m1", timer: 4 },
        { ...MASKIN_3.maskiner[0]!, lokalId: "m2", timer: 3 },
      ],
      varer: [],
    };
    const r = bekreftDag(lokalDb(), medBeskrivelse(forslag), skriveCtx(), paaRad(forslag, to, 0));
    expect(r.handling.type).toBe("suksess");
    const perRad = new Map<string, number>();
    for (const x of db().select().from(sheetMachineLocal).all()) {
      perRad.set(x.sheetTimerId!, (perRad.get(x.sheetTimerId!) ?? 0) + x.timer!);
    }
    expect(perRad.get(radMedTimer(4).id)).toBe(4);
    expect(perRad.get(radMedTimer(3.5).id)).toBe(3);
  });

  it("negativkontroll: to ULIKE maskiner 4 t + 3 t fyller hver sin kapasitet fra rad 1", () => {
    const forslag = toRader(VANLIG);
    const to: BekreftDagTillegg = {
      maskiner: [
        { ...MASKIN_3.maskiner[0]!, lokalId: "m1", vehicleId: "eq-1", timer: 4 },
        { ...MASKIN_3.maskiner[0]!, lokalId: "m2", vehicleId: "eq-2", timer: 3 },
      ],
      varer: [],
    };
    const fordelt = fordelTilleggPaaKort(forslag, paaRad(forslag, to, 0));
    const forste = fordelt[radNokkel(forslag, 0)]?.maskiner ?? [];
    expect(forste.map((m) => [m.vehicleId, m.timer])).toEqual([["eq-1", 4], ["eq-2", 3]]);
  });

  it("🔴 vakten summerer samme maskin pr. rad: eq-1 3 t + 3 t på 4 t-raden → brudd med 6 t", () => {
    const forslag = toRader(VANLIG);
    const perRad: TilleggPerRad = {
      [radNokkel(forslag, 0)]: {
        maskiner: [
          { ...MASKIN_3.maskiner[0]!, lokalId: "m1", timer: 3 },
          { ...MASKIN_3.maskiner[0]!, lokalId: "m2", timer: 3 },
        ],
        varer: [],
      },
    };
    const brudd = maskinerOverRaden(forslag, perRad, () => null);
    expect(brudd.map((b) => [b.radTimer, b.maskin.timer])).toEqual([[4, 6]]);
    // negativkontroll: ulike maskiner 3 + 3 på samme rad er hver for seg innenfor
    const ulike = { [radNokkel(forslag, 0)]: { ...perRad[radNokkel(forslag, 0)]!, maskiner: perRad[radNokkel(forslag, 0)]!.maskiner.map((m, i) => ({ ...m, vehicleId: `eq-${i}` })) } };
    expect(maskinerOverRaden(forslag, ulike, () => null)).toEqual([]);
    // D1 (Kenneth 2026-11-19): døgn-maskin over raden er lov — ingen fører.
    expect(maskinerOverRaden(forslag, perRad, () => "doegn")).toEqual([]);
  });
});

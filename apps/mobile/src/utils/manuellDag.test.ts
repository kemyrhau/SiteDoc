import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import { createRequire } from "node:module";
import * as path from "node:path";
import * as fs from "node:fs";

/**
 * ORDRE 36c — Bekreft dag i MANUELL modus mot EKTE SQLite (sql.js), samme
 * harness som `bekreftDag.test.ts`.
 *
 * Grunnprinsipp (OK PLAN 36c): prosjektkortet er primærenheten. Finnes det en
 * dagsseddel datoen, legges registreringen inn i den — som nytt kort eller i
 * kortet med samme prosjekt/byggeplass. Aldri en ny dagsseddel.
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
import { bekreftDag, bekreftSperre, erTomtForslag, forberedBekreftDag, prosjekterMedArbeid } from "./bekreftDag";
import { arbeidFraTil, datoerMedUgyldigFraTil, flyttPerDato, foreslaaTilFraNorm, fraTilUgyldig, lesPauseMin, utenArbeidTil } from "./fraTilRetting";
import { tilFraAntall } from "@sitedoc/shared";
import { grupperLinjeLonnsarter, linjerIDag, lonnsarterForLinje, ryddLonnsartPerLinje, velgLinjeLonnsart } from "./linjeLonnsart";
import { hentFravaerLonnsartIderLokalt, hentLonnsarterLokalt } from "../services/timerKatalog";
import { manuellDag, lesManuellGrunnlag, forberedManuellDag } from "./manuellDag";
import { beregnDagsforslag, vekslOvertidNivaa, type Dagsforslag } from "./dagsforslag";
import { entydigByggeplass, radTilleggNokkel, type BekreftDagTillegg, type TilleggPerRad } from "./bekreftDagTillegg";

/** PRESISERING TILLEGG: linjene ligger på forslagets første arbeidsrad. */
function paaForsteRad(forslag: Dagsforslag, tillegg?: BekreftDagTillegg): TilleggPerRad | undefined {
  if (!tillegg) return undefined;
  for (const d of forslag.datoer) {
    for (const r of d.rader) {
      const n = radTilleggNokkel(d.dato, r);
      if (n) return { [n]: tillegg };
    }
  }
  throw new Error("ingen arbeidsrad i forslaget");
}
import { kortNokkel } from "../lib/prosjektkortMobil";

function medBeskrivelse(f: Dagsforslag): Dagsforslag {
  return { ...f, beskrivelsePerKort: Object.fromEntries(prosjekterMedArbeid(f).map((p) => [p, "Graving"])) };
}

let teller = 0;
const { arbeidsdagLocal, dagsseddelLocal, sheetTimerLocal, prosjektLocal, aktivitetLocal, lonnsartLocal } = schema;
type Db = ReturnType<typeof drizzle<typeof schema>>;
function db(): Db {
  return holder.drizzle as Db;
}
function lokalDb(): Parameters<typeof bekreftDag>[0] {
  return holder.drizzle as Parameters<typeof bekreftDag>[0];
}

const ORG = "org1";
const BRUKER = "u1";
const DATO = "2026-07-01";
const FIRMA = { startTid: "07:00", sluttTid: "15:00", pauseMin: 30 };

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

/** Eksisterende sedel på DATO med én p1-rad 07:00–15:00 (30 min pause i hodet). */
function seedSedel(status: "draft" | "sent" = "draft") {
  db().insert(dagsseddelLocal).values({
    id: "sedel1", userId: BRUKER, organizationId: ORG, projectId: "p1", aktivitetId: "a1",
    dato: DATO, status, pauseMin: 30, sistEndretLokalt: 1,
  }).run();
  db().insert(sheetTimerLocal).values({
    id: "rad1", dagsseddelId: "sedel1", projectId: "p1", lonnsartId: "L-normal", aktivitetId: "a1",
    timer: 7.5, fraTid: "07:00", tilTid: "15:00", pauseMin: 30, sistEndretLokalt: 1,
  }).run();
}

function manuellKontekst(over: Partial<Parameters<typeof forberedManuellDag>[1]> = {}) {
  return { userId: BRUKER, orgId: ORG, dato: DATO, kontekstByggeplassId: null, aktivtProsjektId: "p1", ...over };
}

function skriveCtx(sluttIso: string, ecoId?: string | null) {
  return {
    userId: BRUKER, orgId: ORG, erAnsatt: true, nyId: () => `ny-${teller++}`, naa: () => 1000,
    arbeidsdagId: null, sluttIso, endLat: null, endLng: null,
    ...(ecoId === undefined ? {} : { ecoId }),
  };
}

function lagreManuelt(
  retting?: Parameters<typeof forberedManuellDag>[2],
  over = {},
  ecoId?: string | null,
  tillegg?: BekreftDagTillegg,
) {
  const { forslag, sluttIso } = forberedManuellDag(lokalDb(), manuellKontekst(over), retting);
  return bekreftDag(lokalDb(), medBeskrivelse(forslag), skriveCtx(sluttIso, ecoId), paaForsteRad(forslag, tillegg));
}

const sedler = () => db().select().from(dagsseddelLocal).all();
const rader = () => db().select().from(sheetTimerLocal).all();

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
    "DELETE FROM dagsseddel_local; DELETE FROM sheet_timer_local; DELETE FROM sheet_machine_local; DELETE FROM vareforbruk_local; DELETE FROM arbeidsdag_local;" +
      " DELETE FROM prosjekt_local; DELETE FROM aktivitet_local; DELETE FROM lonnsart_local; DELETE FROM byggeplass_local;",
  );
  seedKatalog();
});

describe("ORDRE 36c — manuellDag (ren)", () => {
  it("ingen sedel → firmaets start, slutt og pause", () => {
    const md = manuellDag(DATO, FIRMA, null);
    expect(md.startAt).toBe(new Date(`${DATO}T07:00:00`).toISOString());
    expect(md.sluttIso).toBe(new Date(`${DATO}T15:00:00`).toISOString());
    expect(md.pauseMin).toBe(30);
  });

  it("🔴 sedel finnes → start = seneste tilTid, slutt +1 t, ingen ny matpause", () => {
    const md = manuellDag(DATO, FIRMA, { tilTider: ["11:00", "15:00", null], hodePauseMin: 30 });
    expect(md.startAt).toBe(new Date(`${DATO}T15:00:00`).toISOString());
    expect(md.sluttIso).toBe(new Date(`${DATO}T16:00:00`).toISOString());
    expect(md.pauseMin).toBe(0);
  });

  it("sedel uten pause i hodet → firmapausen trekkes", () => {
    expect(manuellDag(DATO, FIRMA, { tilTider: ["10:00"], hodePauseMin: 0 }).pauseMin).toBe(30);
  });

  it("🔴 aldri over midnatt: 23:30 gir slutt 23:59", () => {
    const md = manuellDag(DATO, FIRMA, { tilTider: ["23:30"], hodePauseMin: 30 });
    expect(md.sluttIso).toBe(new Date(`${DATO}T23:59:00`).toISOString());
  });

  it("lesManuellGrunnlag: null uten sedel, tider + hodepause med", () => {
    expect(lesManuellGrunnlag(lokalDb(), BRUKER, DATO)).toBeNull();
    seedSedel();
    // ORDRE (27b): også arbeid som alt bruker av normen (rad1 = 7,5 t).
    expect(lesManuellGrunnlag(lokalDb(), BRUKER, DATO)).toEqual({ tilTider: ["15:00"], hodePauseMin: 30 });
    // ORDRE (29) a2: normgrunnlaget leses i `lesEksisterendeSedel` (delt med GPS-dagen).
    expect(forberedManuellDag(lokalDb(), manuellKontekst()).input.eksisterendeSedelPerDato[DATO]!.bruktAvNorm).toBe(7.5);
  });
});

describe("ORDRE 36c — manuell Bekreft skriver uten arbeidsdag", () => {
  it("🔴 ingen sedel → én ny sedel med rader; arbeidsdag_local røres ikke", () => {
    db().insert(arbeidsdagLocal).values({
      id: "aapen", userId: BRUKER, dato: DATO, startAt: `${DATO}T07:00:00`, status: "paagaar", sistEndretLokalt: 1,
    }).run();
    expect(sedler()).toHaveLength(0);
    const { handling } = lagreManuelt();
    expect(handling.type).toBe("suksess");
    expect(sedler()).toHaveLength(1);
    expect(rader().length).toBeGreaterThan(0);
    const dag = db().select().from(arbeidsdagLocal).where(eq(arbeidsdagLocal.id, "aapen")).all()[0]!;
    expect(dag.status).toBe("paagaar");
    expect(dag.generertDagsseddelId ?? null).toBeNull();
    expect(dag.endAt ?? null).toBeNull();
  });
});

describe("ORDRE 36c — prosjektkortet er primærenheten (aldri ny dagsseddel)", () => {
  it("🔴 eksisterende draft + annet prosjekt → nytt kort i SAMME sedel", () => {
    seedSedel();
    expect(sedler()).toHaveLength(1);
    const { handling } = lagreManuelt({ prosjektId: "p2" });
    expect(handling.type).toBe("suksess");
    if (handling.type === "suksess") expect(handling.sheetId).toBe("sedel1");
    expect(sedler()).toHaveLength(1);
    const nye = rader().filter((r) => r.id !== "rad1");
    expect(nye.length).toBeGreaterThan(0);
    expect(nye.every((r) => r.dagsseddelId === "sedel1" && r.projectId === "p2")).toBe(true);
    // Fortsetter der dagen slapp, uten ny matpause.
    expect(nye.map((r) => r.fraTid).sort()[0]).toBe("15:00");
    expect(nye.reduce((s, r) => s + r.pauseMin, 0)).toBe(0);
    // Den eksisterende raden står urørt.
    const gammel = rader().find((r) => r.id === "rad1")!;
    expect([gammel.fraTid, gammel.tilTid, gammel.timer]).toEqual(["07:00", "15:00", 7.5]);
  });

  it("🔴 eksisterende draft + samme prosjekt → inn i kortet (samme sedel, samme prosjekt)", () => {
    seedSedel();
    lagreManuelt();
    expect(sedler()).toHaveLength(1);
    const nye = rader().filter((r) => r.id !== "rad1");
    expect(nye.length).toBeGreaterThan(0);
    expect(nye.every((r) => r.dagsseddelId === "sedel1" && r.projectId === "p1")).toBe(true);
  });

  it("negativkontroll: annen dato gir en annen sedel — tellingen måler faktisk", () => {
    seedSedel();
    lagreManuelt(undefined, { dato: "2026-07-02" });
    expect(sedler()).toHaveLength(2);
  });

  it("🔴 sendt sedel → blokkertSendt, ingenting skrives", () => {
    seedSedel("sent");
    const { handling } = lagreManuelt({ prosjektId: "p2" });
    expect(handling.type).toBe("blokkertSendt");
    expect(sedler()).toHaveLength(1);
    expect(rader()).toHaveLength(1);
  });
});

describe("ORDRE 36c S3 — «Slutt dag» etter en manuell registrering med åpen arbeidsdag", () => {
  const sluttDag = () =>
    forberedBekreftDag(lokalDb(), {
      userId: BRUKER, orgId: ORG,
      dag: { startAt: `${DATO}T07:00:00`, startLat: null, startLng: null, oppmotestedId: null, byggeplassId: null },
      sluttIso: `${DATO}T16:00:00`, endLat: null, endLng: null,
      kontekstByggeplassId: null, aktivtProsjektId: "p1", sisteSegmentKilde: "bruker",
    }).forslag;
  const apneDag = () =>
    db().insert(arbeidsdagLocal).values({
      id: "aapen", userId: BRUKER, dato: DATO, startAt: `${DATO}T07:00:00`, status: "paagaar", sistEndretLokalt: 1,
    }).run();
  const arbeid = (f: ReturnType<typeof sluttDag>) =>
    f.datoer.flatMap((d) => d.rader).filter((r) => !r.erReise && r.timer > 0);

  it("negativkontroll: uten manuell registrering foreslår Slutt dag arbeid 07:00–16:00", () => {
    apneDag();
    const r = arbeid(sluttDag());
    expect(r.map((x) => [x.projectId, x.fraTid, x.tilTid])).toEqual([["p1", "07:00", "16:00"]]);
  });

  it("🔴 måling: etter manuelt kort 07–15 dobbeltfører ikke Slutt dag — play-raden viker (1b)", () => {
    apneDag();
    lagreManuelt({ prosjektId: "p2" });
    expect(rader().map((x) => [x.projectId, x.fraTid, x.tilTid])).toEqual([["p2", "07:00", "15:00"]]);
    const f = sluttDag();
    expect(arbeid(f)).toEqual([]);
    // Målt atferd (meldt): hele play-vinduet viker, også 15–16 som ikke er ført.
    expect(f.datoer[0].vekForOverlapp).toEqual([{ fraTid: "07:00", tilTid: "16:00" }]);
  });
});

describe("ORDRE 36c rettelse S2 — valgfritt underprosjekt på kortet", () => {
  const maskin = { maskiner: [{ lokalId: "m", projectId: "p2", vehicleId: "v1", timer: 1, mengde: null, enhet: null }],
    varer: [{ lokalId: "v", projectId: "p2", vareId: "vare1", vareNavn: "Pukk", enhet: "t", antall: 2, byggeplassId: null }] };
  const varer = () => db().select().from(schema.vareforbrukLocal).all();

  it("🔴 P1: valgt underprosjekt lagres på arbeidsraden og maskinen", () => {
    lagreManuelt({ prosjektId: "p2" }, {}, "eco1", maskin);
    expect(rader().map((r) => r.externalCostObjectId)).toEqual(["eco1"]);
    expect(db().select().from(schema.sheetMachineLocal).all().map((m) => m.externalCostObjectId)).toEqual(["eco1"]);
    expect(varer().map((v) => v.externalCostObjectId)).toEqual(["eco1"]);
  });

  it("🔴 P4: inn i eksisterende sedel som eget kort (prosjekt + byggeplass + underprosjekt), rad1 urørt", () => {
    seedSedel();
    lagreManuelt({ prosjektId: "p1" }, {}, "eco1");
    expect(sedler()).toHaveLength(1);
    const ny = rader().find((r) => r.id !== "rad1")!;
    expect(ny.dagsseddelId).toBe("sedel1");
    expect(ny.externalCostObjectId).toBe("eco1");
    expect(rader().find((r) => r.id === "rad1")!.externalCostObjectId).toBeNull();
  });

  it("🔴 tomt underprosjekt: Bekreft lagrer, og tomt lagres som null (rad og maskin)", () => {
    const r = lagreManuelt({ prosjektId: "p2" }, {}, null, maskin);
    expect(r.resultat).not.toBeNull();
    expect(rader()).toHaveLength(1);
    expect(rader()[0].externalCostObjectId).toBeNull();
    expect(db().select().from(schema.sheetMachineLocal).all()[0].externalCostObjectId).toBeNull();
    expect(varer()[0].externalCostObjectId).toBeNull();
  });

  it("negativkontroll: uten ecoId i ctx (P3/GPS-veien) skrives null som før", () => {
    lagreManuelt({ prosjektId: "p2" });
    expect(rader()[0].externalCostObjectId).toBeNull();
  });

  it("🔴 skjermen: valget bare i manuell modus og bare med underprosjekter; tomt ved åpning, kan tømmes", () => {
    const skjerm = fs.readFileSync(path.join(__dirname, "../../app/timer/bekreft-dag.tsx"), "utf8");
    expect(skjerm).toContain("manuell && prosjektId\n        ? hentUnderprosjekterLokalt(prosjektId)");
    // Ordre c (prosjektkort-kortid-spec § 5.1): hode-valget vises fortsatt bare i
    // manuell modus — men bare når prosjektet har ett kort. Med flere kort (og i
    // GPS-modus) velges underprosjekt pr. kort, med «Uten» valgt.
    expect(skjerm).toContain("{underprosjekter.length > 0 && antallKortPaaProsjekt(prosjektId) <= 1 ? (");
    // Aldri forhåndsvalgt — heller ikke med ett underprosjekt.
    expect(skjerm).toContain("const [ecoId, setEcoId] = useState<string | null>(null);");
    // Prosjektbytte tømmer fortsatt valget (utkast-gjenoppretting er grunnlinjen).
    expect(skjerm).toMatch(
      /if \(ecoProsjektRef\.current !== prosjektId\) \{\s*ecoProsjektRef\.current = prosjektId;\s*setEcoId\(null\);/,
    );
    expect(skjerm).toContain("setEcoId(valgt ? null : e.id);");
    expect(skjerm).toContain("ecoId: manuell ? ecoId : null,");
    expect(skjerm).not.toMatch(/setEcoId\(underprosjekter\[0\]/);
  });
});

describe("RETUR 36c pkt 1 — kortets byggeplass i skrivestien (også når sedelen finnes)", () => {
  const tillegg = (bp: string | null) => ({
    maskiner: [{ lokalId: "m", projectId: "p2", vehicleId: "v1", timer: 1, mengde: null, enhet: null }],
    varer: [{ lokalId: "v", projectId: "p2", vareId: "vare1", vareNavn: "Pukk", enhet: "t", antall: 2, byggeplassId: bp }],
  });
  const sedelMedA = () => {
    seedSedel();
    db().update(dagsseddelLocal).set({ byggeplassId: "A" }).where(eq(dagsseddelLocal.id, "sedel1")).run();
  };
  const ny = () => rader().find((r) => r.id !== "rad1")!;
  const maskiner = () => db().select().from(schema.sheetMachineLocal).all();
  const varer = () => db().select().from(schema.vareforbrukLocal).all();
  const lagreKort = (bp: string | null, eco: string | null = null) => {
    const { forslag, sluttIso } = forberedManuellDag(lokalDb(), manuellKontekst(), { prosjektId: "p2", byggeplassId: bp });
    // Skjermen sender varens byggeplass fra KortVareforbrukModal (sedelByggeplassId = entydigByggeplass).
    return bekreftDag(lokalDb(), medBeskrivelse(forslag), skriveCtx(sluttIso, eco), paaForsteRad(forslag, tillegg(entydigByggeplass(forslag, "p2"))));
  };

  it("🔴 sedel med A + nytt kort B: rad, maskin og vare har B, og kortet grupperes under B", () => {
    sedelMedA();
    lagreKort("B", "eco1");
    expect(sedler()).toHaveLength(1);
    expect(ny().dagsseddelId).toBe("sedel1");
    expect(ny().byggeplassId).toBe("B");
    expect(maskiner()[0].byggeplassId).toBe("B");
    expect(varer()[0].byggeplassId).toBe("B");
    const sedelBp = sedler()[0].byggeplassId;
    expect(kortNokkel({ projectId: ny().projectId ?? "", byggeplassId: ny().byggeplassId ?? sedelBp, ecoId: ny().externalCostObjectId }))
      .toBe(kortNokkel({ projectId: "p2", byggeplassId: "B", ecoId: "eco1" }));
    // rad1 (sedelens egen) er urørt.
    expect(rader().find((r) => r.id === "rad1")!.byggeplassId).toBeNull();
  });

  it("negativkontroll: sedel med A + kort A → arv (null) som før", () => {
    sedelMedA();
    lagreKort("A");
    expect(ny().byggeplassId).toBeNull();
    expect(maskiner()[0].byggeplassId).toBeNull();
  });

  it("negativkontroll: ny sedel med B → arv (null), sedelen bærer B", () => {
    lagreKort("B");
    expect(sedler()[0].byggeplassId).toBe("B");
    expect(rader()[0].byggeplassId).toBeNull();
    expect(maskiner()[0].byggeplassId).toBeNull();
  });

  it("🔴 GPS-veien: «Slutt dag» nr. 2 med byggeplass B på sedel med A skriver B på arbeidsraden", () => {
    sedelMedA();
    const { forslag } = forberedBekreftDag(lokalDb(), {
      userId: BRUKER, orgId: ORG,
      dag: { startAt: `${DATO}T16:00:00`, startLat: null, startLng: null, oppmotestedId: null, byggeplassId: "B" },
      sluttIso: `${DATO}T18:00:00`, endLat: null, endLng: null,
      kontekstByggeplassId: null, aktivtProsjektId: "p2", sisteSegmentKilde: "bruker",
    });
    expect(forslag.datoer[0].byggeplassId).toBe("B");
    // Reiserad med egen (tom) byggeplass i samme dag.
    const d0 = forslag.datoer[0];
    const medReise = { ...forslag, datoer: [{ ...d0, rader: [...d0.rader, { ...d0.rader[0]!, erReise: true, byggeplassId: null }] }] };
    bekreftDag(lokalDb(), medBeskrivelse(medReise), skriveCtx(`${DATO}T18:00:00`));
    const arbeid = rader().filter((r) => r.id !== "rad1" && !r.erReise);
    expect(arbeid.length).toBeGreaterThan(0);
    expect(arbeid.every((r) => r.byggeplassId === "B")).toBe(true);
    // Reiseraden beholder sin egen byggeplass — kortets B gjelder bare arbeid.
    const reise = rader().filter((r) => r.id !== "rad1" && r.erReise);
    expect(reise.length).toBeGreaterThan(0);
    expect(reise.every((r) => r.byggeplassId === null)).toBe(true);
  });
});

describe("RETUR 36c-3 — «Ingen byggeplass» fra Bekreft dag løfter arven (Kontrollør 1b)", () => {
  /** sedel1 (p1) med A i p1: rad1 arver A, en p1-maskin arver A, og en reiserad uten byggeplass. */
  const sedelMedA = () => {
    seedSedel();
    db().insert(schema.byggeplassLocal).values({ id: "A", organizationId: ORG, projectId: "p1", navn: "A", sistOppdatert: 1 }).run();
    db().update(dagsseddelLocal).set({ byggeplassId: "A", syncStatus: "synced" }).where(eq(dagsseddelLocal.id, "sedel1")).run();
    db().insert(sheetTimerLocal).values({
      id: "reise1", dagsseddelId: "sedel1", projectId: "p1", lonnsartId: "L-normal", aktivitetId: "a1",
      timer: 0.5, fraTid: "06:30", tilTid: "07:00", pauseMin: 0, erReise: true, sistEndretLokalt: 1,
    }).run();
    db().insert(schema.sheetMachineLocal).values({
      id: "mask1", dagsseddelId: "sedel1", projectId: "p1", vehicleId: "v1", timer: 2, sistEndretLokalt: 1,
    }).run();
  };
  const lagreUten = (utenByggeplassValgt: boolean, retting: Parameters<typeof forberedManuellDag>[2] = { byggeplassId: null }) => {
    const { forslag, sluttIso } = forberedManuellDag(lokalDb(), manuellKontekst(), retting);
    return bekreftDag(lokalDb(), medBeskrivelse(forslag), { ...skriveCtx(sluttIso), utenByggeplassValgt });
  };
  const rad = (id: string) => rader().find((r) => r.id === id)!;
  const nye = () => rader().filter((r) => !["rad1", "reise1"].includes(r.id));
  const maskin = () => db().select().from(schema.sheetMachineLocal).all().find((m) => m.id === "mask1")!;

  it("🔴 sedel med A + «Ingen byggeplass»: arvende rad og maskin får A, hodet NULL + pending, ny rad NULL", () => {
    sedelMedA();
    const { handling } = lagreUten(true);
    expect(handling.type).toBe("suksess");
    expect(sedler()).toHaveLength(1);
    expect(rad("rad1").byggeplassId).toBe("A");
    expect(maskin().byggeplassId).toBe("A");
    expect(sedler()[0].byggeplassId).toBeNull();
    expect(sedler()[0].syncStatus).toBe("pending");
    expect(nye().length).toBeGreaterThan(0);
    expect(nye().every((r) => r.dagsseddelId === "sedel1" && r.byggeplassId === null)).toBe(true);
    // Effektiv byggeplass (rad ?? sedel): det gamle kortet står under A, det nye er ekte «uten».
    expect(rad("rad1").byggeplassId ?? sedler()[0].byggeplassId).toBe("A");
    expect(nye()[0].byggeplassId ?? sedler()[0].byggeplassId).toBeNull();
  });

  it("🔴 reise er urørt", () => {
    sedelMedA();
    lagreUten(true);
    expect(rad("reise1").byggeplassId).toBeNull();
    expect(rad("reise1").sistEndretLokalt).toBe(1);
  });

  it("negativkontroll: GPS-veien (uten flagg) skriver som før — ny rad arver A, ingenting løftes", () => {
    sedelMedA();
    lagreUten(false);
    expect(sedler()[0].byggeplassId).toBe("A");
    expect(rad("rad1").byggeplassId).toBeNull();
    expect(maskin().byggeplassId).toBeNull();
    expect(nye().every((r) => r.byggeplassId === null)).toBe(true);
  });

  it("negativkontroll: ny sedel (ingen A) løftes ikke — ingen eksisterende rader røres", () => {
    lagreUten(true);
    expect(sedler()).toHaveLength(1);
    expect(sedler()[0].byggeplassId).toBeNull();
    expect(rader().every((r) => r.byggeplassId === null)).toBe(true);
  });

  it("negativkontroll: «Ingen byggeplass» i annet prosjekt enn A — ingen arv å løfte", () => {
    sedelMedA();
    lagreUten(true, { prosjektId: "p2", byggeplassId: null });
    expect(sedler()[0].byggeplassId).toBe("A");
    expect(rad("rad1").byggeplassId).toBeNull();
  });

  it("🔴 skjermen sender flagget bare i manuell modus ved eksplisitt «Ingen byggeplass»", () => {
    const skjerm = fs.readFileSync(path.join(__dirname, "../../app/timer/bekreft-dag.tsx"), "utf8");
    expect(skjerm).toContain("utenByggeplassValgt: manuell && retting.byggeplassId === null,");
  });
});

describe("RETUR 36c-3 — testhull K10 og K12/P12 (kildevakter)", () => {
  const les = (rel: string) => fs.readFileSync(path.join(__dirname, rel), "utf8");

  it("🔴 K10 (PRESISERING TILLEGG, ORDRE 24): skjermen sender første arbeidsrads byggeplass til kortets maskin/vare", () => {
    expect(les("../../app/timer/bekreft-dag.tsx")).toContain("byggeplassId={forste.byggeplassId}");
  });

  it("🔴 K12/P12: «+ Legg til arbeid/maskin» vises bare når sedelen er redigerbar (ikke låst)", () => {
    const kort = les("../components/timer-detalj/prosjektkort/ProsjektkortDagsoversikt.tsx");
    // M2 (S2): kort med attestert linje (`stengt`) mister også «+».
    expect(kort).toContain('leggTil={redigerbar && !stengt ? t("timer.prosjektkort.leggTilArbeid") : undefined}');
    expect(kort).toContain('leggTil={redigerbar && !stengt ? t("timer.prosjektkort.leggTilMaskin") : undefined}');
    expect(kort).not.toMatch(/leggTil=\{t\(/);
  });
});

describe("RETUR 36c pkt 3 og 4 — kildevakter for Bekreft dag", () => {
  const skjerm = () => fs.readFileSync(path.join(__dirname, "../../app/timer/bekreft-dag.tsx"), "utf8");
  const felt = () => fs.readFileSync(path.join(__dirname, "../components/timer-detalj/BekreftDagBeskrivelse.tsx"), "utf8");

  it("🔴 pkt 4: reise-meldingen vises ikke i manuell modus", () => {
    expect(skjerm()).toContain("{!manuell && (forslag.reiseAarsak || forslag.destinasjonAarsak) ? (");
  });

  it("🔴 pkt 3: feltet ruller over tastaturet ved fokus", () => {
    expect(skjerm()).toContain("onFokus={() => rullTilBeskrivelse(k.nokkel)}");
    expect(skjerm()).toContain('Keyboard.addListener("keyboardDidShow"');
    expect(felt()).toContain("onFokus?.();");
  });

  it("🔴 pkt 3: «Ferdig» over tastaturet (iOS) og under feltet (Android), tom flate/drag lukker", () => {
    // RETUR R33-T: hvert korts felt har egen linje (TastaturTekstInput) — én delt id ga linje
    // bare på første kort (Fabric).
    expect(skjerm()).toContain("tastaturInnhold={tastaturInnhold}");
    expect(felt()).toContain("<TastaturTekstInput");
    expect(felt()).toContain("tastaturInnhold={tastaturInnhold}");
    expect(skjerm()).not.toContain("<InputAccessoryView");
    expect(felt()).toContain('Platform.OS === "android" && harFokus && tastaturOppe ? (');
    expect(skjerm()).toContain('keyboardShouldPersistTaps="handled"');
    expect(skjerm()).toContain('keyboardDismissMode="none"');
  });
});

describe("RETUR 36c-2 D4 — kildevakter for tastatur i Bekreft dag", () => {
  const skjerm = () => fs.readFileSync(path.join(__dirname, "../../app/timer/bekreft-dag.tsx"), "utf8");
  const felt = () => fs.readFileSync(path.join(__dirname, "../components/timer-detalj/BekreftDagBeskrivelse.tsx"), "utf8");

  it("🔴 a: feltet har makshøyde og intern scroll", () => {
    expect(felt()).toContain("max-h-[140px]");
    expect(felt()).toContain("scrollEnabled");
  });

  it("🔴 b: rullemålet er tekstfeltet, rulles på nytt når innholdet vokser, luft under", () => {
    expect(felt()).toContain("onLayout={(e) => onFeltY?.(e.nativeEvent.layout.y)}");
    expect(felt()).toContain("if (harFokus) onInnholdEndret?.();");
    expect(skjerm()).toContain("y + feltY - 16");
    expect(skjerm()).toContain("onInnholdEndret={() => rullTilBeskrivelse(k.nokkel)}");
    expect(skjerm()).toContain('{tastaturOppe ? <View className="h-[120px]" /> : null}');
  });

  it("🔴 c: «Ferdig» er en knapp ≥ 44 pt på iOS og Android", () => {
    const knapp = "min-h-[44px] items-center justify-center rounded-lg bg-blue-600";
    expect(felt()).toContain(knapp);
    // R33-T (Kenneth 2026-12-03): over tastaturet deler «Ferdig» linja med Bekreft (flex-1),
    // og er hel bredde når Bekreft ikke vises.
    expect(skjerm()).toContain("min-h-[44px] flex-1 items-center justify-center rounded-lg");
    expect(skjerm()).toMatch(/kanBekrefteFraTastatur \? "border border-gray-300 bg-white" : "bg-blue-600"/);
  });

  it("🔴 R33-T: Bekreft står over tastaturet bare når bunnlinja viser Bekreft", () => {
    expect(skjerm()).toContain("const kanBekrefteFraTastatur = !alleSendt && !ikkeAnsatt && !tomt;");
    const i = skjerm().indexOf("const tastaturInnhold = (");
    const tilbehor = skjerm().slice(i, skjerm().indexOf("\n  );", i));
    expect(i).toBeGreaterThan(0);
    expect(tilbehor).toContain("bekreft();");
    expect(tilbehor).toContain('t("timer.bekreftDag.bekreft")');
  });

  it("🔴 d: scroll lukker ikke tastaturet", () => {
    expect(skjerm()).not.toContain('keyboardDismissMode="on-drag"');
  });
});

describe("ORDRE 36c — kildevakter for inngangene", () => {
  const les = (rel: string) => fs.readFileSync(path.join(__dirname, rel), "utf8");

  it("🔴 P1: «+» går til Bekreft dag i prosjektkort-modus, dagskort beholder timer-raden", () => {
    const liste = les("../components/DagsseddelListe.tsx");
    expect(liste).toContain('lesTimerModusLokalt(valgtFirmaId) !== "prosjektkort"');
    expect(liste).toContain('params: { opprinnelse: "manuell", dato: lokalIsoDato(new Date()) }');
    expect(liste).toContain("<NyTimerRadFlyt");
  });

  it("🔴 P4: «+ Nytt prosjektkort» sender kortets dato og låser den", () => {
    const kort = les("../../app/timer/[id]/prosjektkort.tsx");
    // Ordre c (T12): + `nyttKort: "1"` — alltid nytt kort, også på prosjekt som alt har kort.
    // Dato og låsing (P4) er uendret.
    expect(kort).toContain('params: { opprinnelse: "manuell", dato: sedel.dato, laastDato: "1", nyttKort: "1" }');
    expect(kort).not.toContain("ProsjektVelgerModal");
  });

  it("🔴 skjermen: datofeltet skjules ved låst dato, manuell modus sender arbeidsdagId null", () => {
    const skjerm = les("../../app/timer/bekreft-dag.tsx");
    expect(skjerm).toContain("{manuell && !laastDato ? (");
    expect(skjerm).toContain("arbeidsdagId: manuell ? null : params.arbeidsdagId,");
  });
});

// ORDRE 2026-11-13 «pausen trekkes etter 4 ARBEIDStimer» (SVAR a): 08–12 er
// 4,0 t arbeid ≤ 5,5 t → ingen pause. Erstatter 36e pkt. 4 (3,5 t / 30).
describe("ORDRE 2026-11-13 — manuell kort dag (4 t) får ingen pause", () => {
  it("🔴 manuell 08–12 → rad 08:00–12:00, pauseMin 0, timer 4,0; hodet Σ = 0", () => {
    const { handling } = lagreManuelt({ perDato: { [DATO]: { arbeidFra: "08:00", arbeidTil: "12:00" } } });
    expect(handling.type).toBe("suksess");
    const r = rader();
    expect(r.map((x) => [x.fraTid, x.tilTid, x.timer, x.pauseMin])).toEqual([["08:00", "12:00", 4, 0]]);
    expect(sedler()[0]!.pauseMin).toBe(0);
  });
});

// ORDRE 2026-11-16 (27b) — spec prosjektkort-kortid-spec.md § 6 L1–L4, L7 og
// § 6.1 V5a, mot ekte SQLite. Norm 7,5 t fra svar-cachen.
describe("ORDRE (27b) — manuelt kort regnes mot døgnets registreringer", () => {
  const L_OT50 = "L-ot50";
  const settNorm = () =>
    db().insert(schema.arbeidstidSvarLocal).values({
      organizationId: ORG, dato: DATO, dagsnorm: 7.5, startTid: "07:00", sluttTid: "15:00", pauseMin: 30,
      normKilde: "fast", pauseEtterTimer: 5.5, pauseReferanse: "ankomst", hentetAt: Date.now(),
    }).run();
  const sedelMed = (rader: Array<{ id: string; timer: number; fra: string; til: string; lonnsart?: string; erReise?: boolean; pause?: number }>) => {
    db().insert(dagsseddelLocal).values({
      id: "sedel1", userId: BRUKER, organizationId: ORG, projectId: "p1", aktivitetId: "a1",
      dato: DATO, status: "draft", pauseMin: 30, sistEndretLokalt: 1,
    }).run();
    for (const r of rader) {
      db().insert(sheetTimerLocal).values({
        id: r.id, dagsseddelId: "sedel1", projectId: "p1", lonnsartId: r.lonnsart ?? "L-normal", aktivitetId: "a1",
        timer: r.timer, fraTid: r.fra, tilTid: r.til, pauseMin: r.pause ?? 0, erReise: r.erReise ?? false,
        beskrivelse: "Graving", sistEndretLokalt: 1,
      }).run();
    }
  };
  /** Kenneths mandag 16.11: 07–15 Timelønn + 15–17 Overtid 50 %. */
  const kennethsDag = () =>
    sedelMed([
      { id: "rad1", timer: 7.5, fra: "07:00", til: "15:00", pause: 30 },
      { id: "rad2", timer: 2, fra: "15:00", til: "17:00", lonnsart: L_OT50 },
    ]);
  const forslagArbeid = (retting?: Parameters<typeof forberedManuellDag>[2]) =>
    forberedManuellDag(lokalDb(), manuellKontekst(), retting).forslag.datoer[0]!.rader.filter((r) => !r.erReise);
  const nivaa = (r: { lonnsartId: string }) => (r.lonnsartId === L_OT50 ? "OT50" : "normal");
  const sum = (filter: (r: { lonnsartId: string; erReise: boolean | null }) => boolean) =>
    Math.round(rader().filter((r) => !r.erReise && filter(r)).reduce((s, r) => s + r.timer, 0) * 100) / 100;

  beforeEach(() => {
    holder.raw.run("DELETE FROM arbeidstid_svar_local;");
    db().insert(lonnsartLocal).values({
      id: L_OT50, organizationId: ORG, type: "ordinaer", navn: "Overtid 50 %",
      aktiv: true, overtidsnivaa: 50, rekkefolge: 1, sistOppdatert: 1,
    }).run();
  });

  it("🔴 Kenneths dag: 17–18 og 18–19 (p2) blir Overtid 50 %; overtid 4,0, normal 7,5, sum 11,5", () => {
    settNorm();
    kennethsDag();
    expect(lagreManuelt().handling.type).toBe("suksess");
    expect(lagreManuelt({ prosjektId: "p2" }).handling.type).toBe("suksess");
    const nye = rader().filter((r) => !["rad1", "rad2"].includes(r.id)).sort((a, b) => a.fraTid!.localeCompare(b.fraTid!));
    expect(nye.map((r) => [r.projectId, r.fraTid, r.tilTid, r.timer, nivaa(r)])).toEqual([
      ["p1", "17:00", "18:00", 1, "OT50"],
      ["p2", "18:00", "19:00", 1, "OT50"],
    ]);
    expect(sum((r) => r.lonnsartId === L_OT50)).toBe(4);
    expect(sum((r) => r.lonnsartId === "L-normal")).toBe(7.5);
    expect(sum(() => true)).toBe(11.5);
    // L5: eksisterende rader røres aldri.
    expect(rader().filter((r) => ["rad1", "rad2"].includes(r.id)).map((r) => [r.id, r.timer, r.lonnsartId]))
      .toEqual([["rad1", 7.5, "L-normal"], ["rad2", 2, L_OT50]]);
  });

  it("🔴 delvis brukt norm: 6 t registrert, kort 2,5 t → 1,5 normal + 1 overtid", () => {
    settNorm();
    sedelMed([{ id: "rad1", timer: 6, fra: "07:00", til: "13:30", pause: 30 }]);
    const r = forslagArbeid({ perDato: { [DATO]: { arbeidFra: "13:30", arbeidTil: "16:00" } } });
    expect(r.map((x) => [x.fraTid, x.tilTid, x.timer, nivaa(x)])).toEqual([
      ["13:30", "15:00", 1.5, "normal"],
      ["15:00", "16:00", 1, "OT50"],
    ]);
  });

  it("🔴 delvis brukt norm, to kort: 1,5 t → normal, deretter 1 t → overtid", () => {
    settNorm();
    sedelMed([{ id: "rad1", timer: 6, fra: "07:00", til: "13:30", pause: 30 }]);
    lagreManuelt({ perDato: { [DATO]: { arbeidFra: "13:30", arbeidTil: "15:00" } } });
    lagreManuelt({ prosjektId: "p2", perDato: { [DATO]: { arbeidFra: "15:00", arbeidTil: "16:00" } } });
    const nye = rader().filter((r) => r.id !== "rad1").sort((a, b) => a.fraTid!.localeCompare(b.fraTid!));
    expect(nye.map((r) => [r.projectId, r.timer, nivaa(r)])).toEqual([["p1", 1.5, "normal"], ["p2", 1, "OT50"]]);
  });

  it("🔴 reise teller ikke mot normen", () => {
    settNorm();
    sedelMed([
      { id: "reise1", timer: 2, fra: "05:00", til: "07:00", erReise: true },
      { id: "rad1", timer: 6, fra: "07:00", til: "13:30", pause: 30 },
    ]);
    const r = forslagArbeid({ perDato: { [DATO]: { arbeidFra: "13:30", arbeidTil: "16:00" } } });
    expect(r.map((x) => [x.timer, nivaa(x)])).toEqual([[1.5, "normal"], [1, "OT50"]]);
  });

  it("ingen registrert tid → som i dag (normen fra 0)", () => {
    settNorm();
    const r = forslagArbeid({ perDato: { [DATO]: { arbeidFra: "07:00", arbeidTil: "09:00" } } });
    expect(r.map((x) => [x.timer, nivaa(x)])).toEqual([[2, "normal"]]);
  });

  it("🔴 ukjent norm → ingen splitt, markøren står (normStatus ukjent)", () => {
    kennethsDag();
    const { forslag } = forberedManuellDag(lokalDb(), manuellKontekst());
    expect(forslag.normStatus).toBe("ukjent");
    expect(forslag.datoer[0]!.rader.filter((r) => !r.erReise).map((x) => [x.timer, nivaa(x)])).toEqual([[1, "normal"]]);
  });

  it("🔴 L7 overstyring til ordinær: overtidAv → Timelønn", () => {
    settNorm();
    kennethsDag();
    const r = forslagArbeid({ perDato: { [DATO]: { overtidAv: true } } });
    expect(r.map((x) => [x.fraTid, x.tilTid, x.timer, nivaa(x)])).toEqual([["17:00", "18:00", 1, "normal"]]);
  });

  // ORDRE (29) a2, T2 (spec § 9) + L4: GPS-dagen i Bekreft dag får samme grunnlag
  // som manuelt kort — `lesEksisterendeSedel` bærer `bruktAvNorm`.
  const gpsKontekst = (fra: string, til: string) => ({
    userId: BRUKER, orgId: ORG,
    dag: { startAt: new Date(`${DATO}T${fra}:00`).toISOString(), startLat: null, startLng: null, oppmotestedId: null, byggeplassId: null },
    sluttIso: new Date(`${DATO}T${til}:00`).toISOString(),
    endLat: null, endLng: null, kontekstByggeplassId: null, aktivtProsjektId: "p1",
    sisteSegmentKilde: "bruker" as const,
  });
  const gpsArbeid = (fra: string, til: string) =>
    forberedBekreftDag(lokalDb(), gpsKontekst(fra, til)).forslag.datoer[0]!.rader.filter((r) => !r.erReise);

  it("🔴 a2 T2 GPS: Kenneths dag, GPS-økt 17–18 → Overtid 50 %; eksisterende rader uendret etter lagring (L5)", () => {
    settNorm();
    kennethsDag();
    const { forslag } = forberedBekreftDag(lokalDb(), gpsKontekst("17:00", "18:00"));
    expect(forslag.datoer[0]!.rader.filter((r) => !r.erReise).map((x) => [x.fraTid, x.tilTid, x.timer, nivaa(x)]))
      .toEqual([["17:00", "18:00", 1, "OT50"]]);
    expect(bekreftDag(lokalDb(), medBeskrivelse(forslag), skriveCtx(gpsKontekst("17:00", "18:00").sluttIso)).handling.type)
      .toBe("suksess");
    expect(rader().filter((r) => ["rad1", "rad2"].includes(r.id)).map((r) => [r.id, r.fraTid, r.tilTid, r.timer, r.lonnsartId]))
      .toEqual([["rad1", "07:00", "15:00", 7.5, "L-normal"], ["rad2", "15:00", "17:00", 2, L_OT50]]);
    const nye = rader().filter((r) => !["rad1", "rad2"].includes(r.id) && !r.erReise);
    expect(nye.map((r) => [r.fraTid, r.tilTid, r.timer, nivaa(r)])).toEqual([["17:00", "18:00", 1, "OT50"]]);
  });

  it("🔴 a2 T2 GPS: delvis brukt norm (6 t), GPS 13:30–16 → 1,5 normal + 1 overtid", () => {
    settNorm();
    sedelMed([{ id: "rad1", timer: 6, fra: "07:00", til: "13:30", pause: 30 }]);
    expect(gpsArbeid("13:30", "16:00").map((x) => [x.fraTid, x.tilTid, x.timer, nivaa(x)])).toEqual([
      ["13:30", "15:00", 1.5, "normal"],
      ["15:00", "16:00", 1, "OT50"],
    ]);
  });

  it("🔴 a2 T2 GPS: reise teller ikke mot normen", () => {
    settNorm();
    sedelMed([
      { id: "reise1", timer: 2, fra: "05:00", til: "07:00", erReise: true },
      { id: "rad1", timer: 6, fra: "07:00", til: "13:30", pause: 30 },
    ]);
    expect(gpsArbeid("13:30", "16:00").map((x) => [x.timer, nivaa(x)])).toEqual([[1.5, "normal"], [1, "OT50"]]);
  });

  it("a2 T2 GPS: fravær teller ikke mot normen (B8)", () => {
    settNorm();
    db().insert(lonnsartLocal).values({
      id: "L-fravaer", organizationId: ORG, type: "fravaer", navn: "Velferdspermisjon",
      aktiv: true, rekkefolge: 9, sistOppdatert: 1,
    }).run();
    sedelMed([{ id: "frav1", timer: 6, fra: "07:00", til: "13:30", pause: 30, lonnsart: "L-fravaer" }]);
    expect(gpsArbeid("13:30", "16:00").map((x) => [x.timer, nivaa(x)])).toEqual([[2.5, "normal"]]);
  });

  // RETUR (29) A1: manuelle timer INNE i GPS-arbeidsvinduet ligger alt i
  // `arbeidstimer` — de skal ikke i tillegg bruke normen (dobbelttelling).
  const gpsDag = (fra: string, til: string) => {
    const dag = forberedBekreftDag(lokalDb(), gpsKontekst(fra, til)).forslag.datoer[0]!;
    return {
      rader: dag.rader.filter((r) => !r.erReise).map((x) => [x.fraTid, x.tilTid, x.timer, nivaa(x)]),
      vek: dag.vekForOverlapp.map((v) => [v.fraTid, v.tilTid]),
    };
  };

  it("🔴 RETUR (29) A1: manuell 07–09 + GPS 07–18 → klassifisert 7,5 normal + 3 OT (ikke 5 t OT)", () => {
    settNorm();
    sedelMed([{ id: "m1", timer: 2, fra: "07:00", til: "09:00" }]);
    // Normallinja 07–15 overlapper m1 og viker (eldre atferd, 1b); overtiden 15–18 står.
    expect(gpsDag("07:00", "18:00")).toEqual({
      rader: [["15:00", "18:00", 3, "OT50"]],
      vek: [["07:00", "15:00"]],
    });
  });

  it("RETUR (29) A1: uten overlapp (manuell 07–09 + GPS 09–18) → 5,5 normal + 3 OT, uendret", () => {
    settNorm();
    sedelMed([{ id: "m1", timer: 2, fra: "07:00", til: "09:00" }]);
    const d = gpsDag("09:00", "18:00");
    expect(d.vek).toEqual([]);
    expect(d.rader.map((r) => [r[2], r[3]])).toEqual([[5.5, "normal"], [3, "OT50"]]);
  });

  it("🔴 RETUR (29) A1: delvis overlapp (manuell 06–08 + GPS 07–18) → bare 06–07 bruker normen", () => {
    settNorm();
    sedelMed([{ id: "m1", timer: 2, fra: "06:00", til: "08:00" }]);
    // 10,5 t i vinduet, 1 t brukt utenfor → rest 6,5 normal (07–14), 4 t OT (14–18).
    expect(gpsDag("07:00", "18:00")).toEqual({
      rader: [["14:00", "18:00", 4, "OT50"]],
      vek: [["07:00", "14:00"]],
    });
  });

  it("🔴 RETUR (29) A1, manuelt kort: kort 07–17 oppå rad 07–15 → normen brukes ikke to ganger", () => {
    settNorm();
    sedelMed([{ id: "rad1", timer: 7.5, fra: "07:00", til: "15:00", pause: 30 }]);
    const d = forberedManuellDag(lokalDb(), manuellKontekst(), {
      perDato: { [DATO]: { arbeidFra: "07:00", arbeidTil: "17:00" } },
    }).forslag.datoer[0]!;
    // Klassifisert 7,5 normal (07–14:30, kortet har ingen pause — raden bærer den)
    // + 2,5 OT (14:30–17). Før: rest 0 → hele 07–17 som ett overtidsvindu.
    // Begge vinduene overlapper rad1 og viker (1b, eldre atferd — utenfor A1).
    expect(d.vekForOverlapp.map((v) => [v.fraTid, v.tilTid])).toEqual([
      ["07:00", "14:30"],
      ["14:30", "17:00"],
    ]);
  });

  it("a2 GPS uten rader fra før → som i dag", () => {
    settNorm();
    expect(gpsArbeid("07:00", "09:00").map((x) => [x.timer, nivaa(x)])).toEqual([[2, "normal"]]);
  });

  it("a2 GPS: GPS-dagen og manuelt kort gir samme bruktAvNorm (én kilde)", () => {
    settNorm();
    kennethsDag();
    const gps = forberedBekreftDag(lokalDb(), gpsKontekst("17:00", "18:00")).input;
    const man = forberedManuellDag(lokalDb(), manuellKontekst()).input;
    expect(gps.eksisterendeSedelPerDato[DATO]!.bruktAvNorm).toBe(9.5);
    expect(man.eksisterendeSedelPerDato[DATO]!.bruktAvNorm).toBe(9.5);
  });

  it("negativkontroll: uten brukt norm i forslaget (dagens kode) blir 17–18 Timelønn", () => {
    settNorm();
    kennethsDag();
    const { input } = forberedManuellDag(lokalDb(), manuellKontekst());
    expect(input.eksisterendeSedelPerDato[DATO]!.bruktAvNorm).toBe(9.5);
    const utenBrukt = {
      ...input,
      eksisterendeSedelPerDato: { [DATO]: { ...input.eksisterendeSedelPerDato[DATO]!, bruktAvNorm: undefined } },
    };
    const r = beregnDagsforslag(utenBrukt).datoer[0]!.rader.filter((x) => !x.erReise);
    expect(r.map((x) => [x.timer, nivaa(x)])).toEqual([[1, "normal"]]);
  });
});

describe("ORDRE (27b) V5a — overtid av/på med samme knapp (Kenneths kort 19–20)", () => {
  const L_OT50 = "L-ot50";
  beforeEach(() => {
    holder.raw.run("DELETE FROM arbeidstid_svar_local;");
    db().insert(lonnsartLocal).values({
      id: L_OT50, organizationId: ORG, type: "ordinaer", navn: "Overtid 50 %",
      aktiv: true, overtidsnivaa: 50, rekkefolge: 1, sistOppdatert: 1,
    }).run();
    db().insert(schema.arbeidstidSvarLocal).values({
      organizationId: ORG, dato: DATO, dagsnorm: 7.5, startTid: "07:00", sluttTid: "15:00", pauseMin: 30,
      normKilde: "fast", pauseEtterTimer: 5.5, pauseReferanse: "ankomst", hentetAt: Date.now(),
    }).run();
    db().insert(dagsseddelLocal).values({
      id: "sedel1", userId: BRUKER, organizationId: ORG, projectId: "p1", aktivitetId: "a1",
      dato: DATO, status: "draft", pauseMin: 30, sistEndretLokalt: 1,
    }).run();
    db().insert(sheetTimerLocal).values([
      { id: "rad1", dagsseddelId: "sedel1", projectId: "p1", lonnsartId: "L-normal", aktivitetId: "a1", timer: 7.5, fraTid: "07:00", tilTid: "15:00", pauseMin: 30, sistEndretLokalt: 1 },
      { id: "rad2", dagsseddelId: "sedel1", projectId: "p1", lonnsartId: L_OT50, aktivitetId: "a1", timer: 4, fraTid: "15:00", tilTid: "19:00", pauseMin: 0, sistEndretLokalt: 1 },
    ]).run();
  });
  const arbeid = (retting?: Parameters<typeof forberedManuellDag>[2]) =>
    forberedManuellDag(lokalDb(), manuellKontekst(), retting).forslag.datoer[0]!.rader.filter((r) => !r.erReise);
  const vis = (r: ReturnType<typeof arbeid>) => r.map((x) => [x.fraTid, x.tilTid, x.timer, x.lonnsartId]);

  it("🔴 19–20 er Overtid 50 % fra 19:00; ett trykk på blå → 1 t Timelønn; trykk igjen → overtid tilbake", () => {
    const foer = arbeid();
    expect(vis(foer)).toEqual([["19:00", "20:00", 1, L_OT50]]);
    const ot = foer[0]!;
    // Trykk på blå knapp (nivået kortet står på).
    const av = vekslOvertidNivaa({
      trykketId: L_OT50, valgtId: ot.lonnsartId, forsteOtFra: ot.fraTid, rettetOvertidFra: undefined, arbeidFra: "19:00",
    });
    const etterAv = arbeid({ perDato: { [DATO]: av } });
    expect(vis(etterAv)).toEqual([["19:00", "20:00", 1, "L-normal"]]);
    // Trykk igjen (knappen er nå hvit — ingen overtidsrad).
    const paa = vekslOvertidNivaa({
      trykketId: L_OT50, valgtId: null, forsteOtFra: null, rettetOvertidFra: av.overtidFra, arbeidFra: "19:00",
    });
    expect(vis(arbeid({ perDato: { [DATO]: { ...av, ...paa } } }))).toEqual([["19:00", "20:00", 1, L_OT50]]);
  });

  it("negativkontroll: dagens trykk (bare nivå-id) fjerner ikke overtiden", () => {
    expect(vis(arbeid({ perDato: { [DATO]: { overtidLonnsartId: L_OT50 } } }))).toEqual([["19:00", "20:00", 1, L_OT50]]);
  });
});

// ORDRE 2026-11-16 (28) — spec § 6.1 V1–V7 (a3) og § 10 B8, mot ekte SQLite.
// Norm 7,5 t fra svar-cachen. Kenneth: «jeg syns det er feil å opprette et
// prosjektkort først, for så å redigere kortet til å endre lønnsart».
describe("ORDRE (28) — lønnsart pr. linje før lagring, fravær bruker ikke normen", () => {
  const L_OT50 = "L-ot50";
  const L_EGEN = "L-egenmelding";
  const L_SYK = "L-sykdom";
  const L_REGNING = "L-regning";
  const settNorm = () =>
    db().insert(schema.arbeidstidSvarLocal).values({
      organizationId: ORG, dato: DATO, dagsnorm: 7.5, startTid: "07:00", sluttTid: "15:00", pauseMin: 30,
      normKilde: "fast", pauseEtterTimer: 5.5, pauseReferanse: "ankomst", hentetAt: Date.now(),
    }).run();
  const arter = (medOvertid = true) => {
    db().insert(lonnsartLocal).values([
      ...(medOvertid
        ? [{ id: L_OT50, organizationId: ORG, type: "ordinaer", navn: "Overtid 50 %", aktiv: true, overtidsnivaa: 50, rekkefolge: 1, sistOppdatert: 1 }]
        : []),
      { id: L_REGNING, organizationId: ORG, type: "ordinaer", navn: "Regningsarbeid", aktiv: true, rekkefolge: 2, sistOppdatert: 1 },
      { id: L_EGEN, organizationId: ORG, type: "fravaer", navn: "Egenmelding", aktiv: true, rekkefolge: 3, sistOppdatert: 1 },
      { id: L_SYK, organizationId: ORG, type: "fravaer", navn: "Sykdom", aktiv: true, rekkefolge: 4, sistOppdatert: 1 },
    ]).run();
  };
  const sedelMed = (rader: Array<{ id: string; timer: number; fra: string; til: string; lonnsart?: string; pause?: number }>) => {
    db().insert(dagsseddelLocal).values({
      id: "sedel1", userId: BRUKER, organizationId: ORG, projectId: "p1", aktivitetId: "a1",
      dato: DATO, status: "draft", pauseMin: 30, sistEndretLokalt: 1,
    }).run();
    for (const r of rader) {
      db().insert(sheetTimerLocal).values({
        id: r.id, dagsseddelId: "sedel1", projectId: "p1", lonnsartId: r.lonnsart ?? "L-normal", aktivitetId: "a1",
        timer: r.timer, fraTid: r.fra, tilTid: r.til, pauseMin: r.pause ?? 0, erReise: false,
        beskrivelse: "Graving", sistEndretLokalt: 1,
      }).run();
    }
  };
  const forslag = (retting?: Parameters<typeof forberedManuellDag>[2]) =>
    forberedManuellDag(lokalDb(), manuellKontekst(), retting).forslag;
  const arbeid = (retting?: Parameters<typeof forberedManuellDag>[2]) =>
    forslag(retting).datoer[0]!.rader.filter((r) => !r.erReise);
  const vis = (r: Array<{ fraTid: string | null; tilTid: string | null; timer: number; lonnsartId: string }>) =>
    r.map((x) => [x.fraTid, x.tilTid, x.timer, x.lonnsartId]);
  const nye = () => rader().filter((r) => !r.id.startsWith("rad")).sort((a, b) => a.fraTid!.localeCompare(b.fraTid!));
  const egenmelding = { id: L_EGEN, navn: "Egenmelding", type: "fravaer", overtidsnivaa: null, aktiv: true, rekkefolge: 3 };
  const sykdom = { ...egenmelding, id: L_SYK, navn: "Sykdom" };
  const regning = { id: L_REGNING, navn: "Regningsarbeid", type: "ordinaer", overtidsnivaa: null, aktiv: true, rekkefolge: 2 };
  const timelonn = { id: "L-normal", navn: "Normaltid", type: "ordinaer", overtidsnivaa: null, aktiv: true, rekkefolge: 0 };

  beforeEach(() => {
    holder.raw.run("DELETE FROM arbeidstid_svar_local;");
  });

  it("negativkontroll: uten valg på linja lagres standardarten (dagens oppførsel)", () => {
    settNorm();
    arter();
    lagreManuelt({ perDato: { [DATO]: { arbeidFra: "08:00", arbeidTil: "15:00" } } });
    expect(nye().map((r) => r.lonnsartId)).toEqual(["L-normal"]);
  });

  it("🔴 T17: annen ordinær art på normaldelen lagres; ordinær art etter normen lagres som ordinær", () => {
    settNorm();
    arter();
    sedelMed([{ id: "rad1", timer: 6, fra: "07:00", til: "13:30", pause: 30 }]);
    const tider = { arbeidFra: "13:30", arbeidTil: "16:00" };
    expect(vis(arbeid({ perDato: { [DATO]: tider } }))).toEqual([
      ["13:30", "15:00", 1.5, "L-normal"],
      ["15:00", "16:00", 1, L_OT50],
    ]);
    const retting = { perDato: { [DATO]: { ...tider, lonnsartPerLinje: { normal: L_REGNING, overtid: "L-normal" } } } };
    expect(lagreManuelt(retting).handling.type).toBe("suksess");
    expect(nye().map((r) => [r.fraTid, r.tilTid, r.timer, r.lonnsartId])).toEqual([
      ["13:30", "15:00", 1.5, L_REGNING],
      ["15:00", "16:00", 1, "L-normal"],
    ]);
  });

  it("🔴 T17/V6: samme art på begge linjer → én linje", () => {
    settNorm();
    arter();
    sedelMed([{ id: "rad1", timer: 6, fra: "07:00", til: "13:30", pause: 30 }]);
    const tider = { arbeidFra: "13:30", arbeidTil: "16:00" };
    const ot = arbeid({ perDato: { [DATO]: tider } })[1]!;
    const valg = velgLinjeLonnsart({
      linje: "overtid", art: timelonn, rettDato: tider, naboArtId: "L-normal", overtidFra: ot.fraTid, arbeidFra: "13:30",
    });
    expect(vis(arbeid({ perDato: { [DATO]: { ...tider, ...valg } } }))).toEqual([["13:30", "16:00", 2.5, "L-normal"]]);
  });

  it("🔴 T17: regningsart på normaldelen og samme art etter normen → én regningslinje", () => {
    settNorm();
    arter();
    sedelMed([{ id: "rad1", timer: 6, fra: "07:00", til: "13:30", pause: 30 }]);
    const tider = { arbeidFra: "13:30", arbeidTil: "16:00", lonnsartPerLinje: { normal: L_REGNING } };
    const ot = arbeid({ perDato: { [DATO]: tider } })[1]!;
    const valg = velgLinjeLonnsart({
      linje: "overtid", art: regning, rettDato: tider, naboArtId: L_REGNING, overtidFra: ot.fraTid, arbeidFra: "13:30",
    });
    expect(vis(arbeid({ perDato: { [DATO]: { ...tider, ...valg } } }))).toEqual([["13:30", "16:00", 2.5, L_REGNING]]);
  });

  it("🔴 T19: firma uten overtidsart — linja etter normen vises «Velg lønnsart», sperrer, og lagres etter valg", () => {
    settNorm();
    arter(false);
    seedSedel();
    const f = forslag();
    const dag = f.datoer[0]!;
    expect(dag.rader.filter((r) => !r.erReise)).toEqual([]);
    expect(dag.raderDroppetUtenLonnsart).toBe(1);
    expect(dag.linjerUtenLonnsart).toEqual([{ linje: "overtid", fraTid: "15:00", tilTid: "16:00", timer: 1 }]);
    const grunn = {
      harDb: true, harBeregnet: true, harBruker: true, manuell: true, harArbeidsdagId: false,
      manglerProsjekt: false, sluttIkkeGodkjent: false,
    };
    expect(bekreftSperre({ ...grunn, manglerLonnsart: (dag.linjerUtenLonnsart?.length ?? 0) > 0 })).toBe("manglerLonnsart");
    const valg = velgLinjeLonnsart({
      linje: "overtid", art: timelonn, rettDato: undefined, naboArtId: null, overtidFra: "15:00", arbeidFra: "15:00",
    });
    const etter = forslag({ perDato: { [DATO]: valg } }).datoer[0]!;
    expect(etter.linjerUtenLonnsart).toBeUndefined();
    expect(lagreManuelt({ perDato: { [DATO]: valg } }).handling.type).toBe("suksess");
    expect(nye().map((r) => [r.fraTid, r.tilTid, r.timer, r.lonnsartId])).toEqual([["15:00", "16:00", 1, "L-normal"]]);
  });

  it("🔴 B8: 7,5 t fravær + manuelt 2 t → 2 t normaltid", () => {
    settNorm();
    arter();
    sedelMed([{ id: "rad1", timer: 7.5, fra: "07:00", til: "15:00", lonnsart: L_EGEN, pause: 30 }]);
    expect(forberedManuellDag(lokalDb(), manuellKontekst()).input.eksisterendeSedelPerDato[DATO]!.bruktAvNorm).toBe(0);
    expect(vis(arbeid({ perDato: { [DATO]: { arbeidFra: "15:00", arbeidTil: "17:00" } } }))).toEqual([
      ["15:00", "17:00", 2, "L-normal"],
    ]);
  });

  it("🔴 TF21 (A-vakt, F5/F12 = A): fravær-art på linja godtas ikke — linja står på standardarten, ingen deling", () => {
    settNorm();
    arter();
    sedelMed([{ id: "rad1", timer: 3, fra: "07:00", til: "10:00" }]);
    const tider = { arbeidFra: "10:00", arbeidTil: "14:30" };
    const valg = velgLinjeLonnsart({
      linje: "normal", art: sykdom, rettDato: tider, naboArtId: null, overtidFra: null, arbeidFra: "10:00",
    });
    // Valget huskes i rettingen (velgeren tilbyr det aldri, `lonnsarterForLinje`),
    // men beregningen godtar ikke fravær på en linje (`godtattLinjeLonnsart`).
    expect("fravaerTil" in valg).toBe(false);
    const retting = { perDato: { [DATO]: { ...tider, ...valg } } };
    const dag = forslag(retting).datoer[0]!;
    expect("fravaerTil" in dag).toBe(false);
    expect("fravaerSteg" in dag).toBe(false);
    expect(dag.rader.filter((r) => !r.erReise).every((r) => r.lonnsartId !== L_SYK)).toBe(true);
    expect(vis(arbeid(retting))).toEqual([["10:00", "14:30", 4.5, "L-normal"]]);
  });

  it("🔴 TF21 (A-vakt): velgeren på linjene tilbyr ikke fravær-arter (F5)", () => {
    arter();
    const linjeArter = lonnsarterForLinje(hentLonnsarterLokalt(ORG), () => false);
    expect(linjeArter.some((l) => l.type === "fravaer")).toBe(false);
    expect(linjeArter.map((l) => l.id)).toContain("L-normal");
    expect(grupperLinjeLonnsarter(linjeArter).map((g) => g.gruppe)).not.toContain("fravaer");
  });

  it("🔴 ukjent eller fremmed art i linjevalget faller tilbake til forhåndsvalget", () => {
    settNorm();
    arter();
    const tider = { arbeidFra: "08:00", arbeidTil: "10:00" };
    expect(vis(arbeid({ perDato: { [DATO]: { ...tider, lonnsartPerLinje: { normal: "fremmed" } } } }))).toEqual([
      ["08:00", "10:00", 2, "L-normal"],
    ]);
  });

  // RETUR (28) 2026-11-16 — A1 (Kontrollør GATE (57)) og B9 (spec § 10 B9).
  // B9-scenarioene i ordren regner uten pause (9 t på 08–17) → `pauseMin: 0`.
  it("O25: firmaets reise-art kan velges på en arbeidslinje — linja beholder arten og er arbeid", () => {
    settNorm();
    arter();
    db().insert(lonnsartLocal).values({
      id: "L-reise", organizationId: ORG, type: "ordinaer", navn: "Reisetid", aktiv: true, rekkefolge: 5, sistOppdatert: 1,
    }).run();
    const tider = { arbeidFra: "08:00", arbeidTil: "10:00" };
    expect(vis(arbeid({ perDato: { [DATO]: { ...tider, lonnsartPerLinje: { normal: "L-reise" } } } }))).toEqual([
      ["08:00", "10:00", 2, "L-reise"],
    ]);
  });

  it("🔴 V8-merknad: fravær slås opp også når arten er deaktivert", () => {
    arter();
    db().insert(lonnsartLocal).values({
      id: "L-gammel-fravaer", organizationId: ORG, type: "fravaer", navn: "Velferdspermisjon", aktiv: false, rekkefolge: 9, sistOppdatert: 1,
    }).run();
    const ider = hentFravaerLonnsartIderLokalt();
    expect([...ider].sort()).toEqual(["L-gammel-fravaer", L_EGEN, L_SYK].sort());
  });

});

/** RETUR R33-T (avvik 2): Bekreft dag arver førende tekst fra lagrede rader samme dag. */
describe("RETUR R33-T — Bekreft dag arver fra lagrede rader", () => {
  const skjerm = () => fs.readFileSync(path.join(__dirname, "../../app/timer/bekreft-dag.tsx"), "utf8");
  const felt = () => fs.readFileSync(path.join(__dirname, "../components/timer-detalj/BekreftDagBeskrivelse.tsx"), "utf8");
  it("sperren og skrivestien bruker forslaget med arv", () => {
    const s = skjerm();
    expect(s).toContain("hentLagredeArbeidsrader(db,");
    expect(s).toContain("medArvetBeskrivelse(beregnet.forslag.beskrivelsePerKort, arvetTekst)");
    expect(s).toContain("manglerBeskrivelse(forslagMedArv)");
    expect(s).toContain("const tomme = manglerBeskrivelse(forslagMedArv ?? beregnet.forslag);");
    expect(s).toContain("const forslag = forslagMedArv ?? beregnet.forslag;");
  });
  it("arvet tekst vises som plassholder i kortets felt", () => {
    expect(skjerm()).toContain("arvetTekst={arvetTekst[k.nokkel] ?? null}");
    expect(felt()).toContain('placeholder={arvetTekst ?? t("timer.bekreftDag.beskrivelse.placeholder")}');
  });
});

/** R33-A (Kenneth 2026-12-03: «Ja, arv»): Bekreft dag legger arv mellom kort på før sperren. */
describe("R33-A — arv mellom kort i samme forslag (kildevakt)", () => {
  it("arvIForslag går inn i arvetTekst; lagrede rader går foran", () => {
    const s = fs.readFileSync(path.join(__dirname, "../../app/timer/bekreft-dag.tsx"), "utf8");
    expect(s).toContain("arvIForslag(arbeidKort, beregnet.forslag.beskrivelsePerKort,");
    expect(s).toContain("return { ...iForslag, ...arvetFraLagret };");
  });
});

describe("R33-F — arbeideren bestemmer alltid Fra/Til («vi foreslår bare»)", () => {
  const rett = (endring: { arbeidFra?: string; arbeidTil?: string }) => ({ perDato: { [DATO]: endring } });
  const forslagMed = (retting?: ReturnType<typeof rett>) =>
    forberedManuellDag(lokalDb(), manuellKontekst(), retting).forslag;

  it("🔴 Fra 21:00 på manuell dag (Til 15:00): ikke «Ingen timer å føre», feltet står, Bekreft sperret", () => {
    const retting = rett({ arbeidFra: "21:00" });
    const forslag = forslagMed(retting);
    const dag = forslag.datoer[0]!;
    expect(dag.rader.filter((r) => !r.erReise)).toHaveLength(0);
    expect(erTomtForslag(forslag, retting)).toBe(false);
    expect(arbeidFraTil(dag)).toEqual({ fra: "21:00", til: "15:00" });
    expect(datoerMedUgyldigFraTil(forslag.datoer, retting)).toEqual([DATO]);
    const sperre = bekreftSperre({
      harDb: true, harBeregnet: true, harBruker: true, manuell: true, harArbeidsdagId: false,
      manglerProsjekt: false, sluttIkkeGodkjent: false,
      tidUgyldig: datoerMedUgyldigFraTil(forslag.datoer, retting).length > 0,
    });
    expect(sperre).toBe("tidUgyldig");
  });

  it("🔴 negativkontroll: 0 t uten arbeiderens retting er fortsatt «Ingen timer å føre»", () => {
    const forslag = forslagMed(rett({ arbeidFra: "21:00" }));
    expect(erTomtForslag(forslag)).toBe(true);
    expect(erTomtForslag(forslag, { perDato: {} })).toBe(true);
    expect(datoerMedUgyldigFraTil(forslag.datoer, undefined)).toEqual([]);
  });

  it("🔴 F1 pkt 2: Til = Fra + dagsnorm + pausen når den faller i tiden — webens tilFraAntall", () => {
    const p = { dagsnorm: 7.5, pauseMin: 30, pauseEtterTimer: 4 };
    // 07:00 + 7,5 t, pausen 11:00–11:30 i tiden → 15:00 (samme tall som web).
    expect(foreslaaTilFraNorm({ fra: "07:00", ...p })).toBe("15:00");
    expect(foreslaaTilFraNorm({ fra: "07:00", ...p })).toBe(tilFraAntall("07:00", 7.5, "11:00", 30));
    // Kort norm: pausen faller utenfor tiden → ingen pause.
    expect(foreslaaTilFraNorm({ fra: "13:00", ...p, dagsnorm: 3 })).toBe("16:00");
    // Forbi midnatt: 23:59 som web.
    expect(foreslaaTilFraNorm({ fra: "21:00", ...p })).toBe("23:59");
    // Ingen dagsnorm → ingen forslag (Til står).
    expect(foreslaaTilFraNorm({ fra: "07:00", ...p, dagsnorm: null })).toBeNull();
    expect(foreslaaTilFraNorm({ fra: "07:00", ...p, dagsnorm: 0 })).toBeNull();
  });

  it("🔴 arbeideren retter Til fritt etter forslaget; rettet Fra/Til lagres", () => {
    const { handling } = lagreManuelt(rett({ arbeidFra: "21:00", arbeidTil: "23:00" }));
    expect(handling.type).toBe("suksess");
    const ny = rader().filter((r) => r.dagsseddelId !== "sedel1");
    expect(ny.map((r) => [r.fraTid, r.tilTid])).toEqual([["21:00", "23:00"]]);
  });

  it("fraTilUgyldig: Til ≤ Fra", () => {
    expect(fraTilUgyldig("21:00", "15:00")).toBe(true);
    expect(fraTilUgyldig("21:00", "21:00")).toBe(true);
    expect(fraTilUgyldig("21:00", "23:59")).toBe(false);
  });

  it("🔴 F1 pkt 5: ±15/±60 beholder rettingene (bare Til faller); datobytte flytter dem", () => {
    const perDato = {
      [DATO]: { arbeidFra: "08:00", arbeidTil: "16:00", pauseMin: 45, overtidAv: true, fjernReise: ["ut" as const] },
    };
    expect(utenArbeidTil(perDato)).toEqual({
      [DATO]: { arbeidFra: "08:00", pauseMin: 45, overtidAv: true, fjernReise: ["ut"] },
    });
    expect(flyttPerDato(perDato, DATO, "2026-07-02")).toEqual({ "2026-07-02": perDato[DATO] });
    expect(flyttPerDato(undefined, DATO, "2026-07-02")).toBeUndefined();
  });

  it("🔴 F1 pkt 4: pausefeltet tar ethvert heltall ≥ 0 (intet tak), ellers ingenting", () => {
    expect(lesPauseMin("0")).toBe(0);
    expect(lesPauseMin("45")).toBe(45);
    expect(lesPauseMin("240")).toBe(240);
    expect(lesPauseMin("")).toBeNull();
    expect(lesPauseMin("-5")).toBeNull();
    expect(lesPauseMin("1,5")).toBeNull();
  });

  it("🔴 kobling: Bekreft dag bruker rettingen i tomt-grenen, foreslår Til fra normen og viser meldingen", () => {
    const kilde = fs.readFileSync(path.join(__dirname, "..", "..", "app", "timer", "bekreft-dag.tsx"), "utf-8");
    expect(kilde).toContain("const tomt = !ikkeAnsatt && erTomtForslag(forslag, retting);");
    expect(kilde).toMatch(/onFraEndret=\{\(hhmm\) => \{[\s\S]{0,200}const nyTil = foreslaaTil\(hhmm\);[\s\S]{0,120}arbeidTil: nyTil/);
    expect(kilde).toMatch(/foreslaaTil=\{\(fra\) =>\s*foreslaaTilFraNorm\(\{[\s\S]{0,80}dagsnorm: input\.effektivPerDato\[d\.dato\]\?\.dagsnorm/);
    expect(kilde).toContain("tidUgyldig={ugyldigFraTil.has(d.dato)}");
    expect(kilde).toContain("tidUgyldig: beregnet ? datoerMedUgyldigFraTil(beregnet.forslag.datoer, retting).length > 0 : false,");
    // pkt 3: «Fortsett senere» er ute; [Ikke nå] skriver utkastet.
    expect(kilde).not.toContain("timer.bekreftDag.fortsettSenere");
    expect(kilde).toContain('const sekundarKnapp = <Knapp tekst={t("timer.bekreftDag.ikkeNaa")} onPress={ikkeNaa} sekundaer />;');
    expect(kilde).toMatch(/const ikkeNaa = useCallback\(\(\) => \{[\s\S]{0,400}skrivUtkastNaa\(\)/);
    // pkt 4: tallfelt, ingen steg/tak.
    expect(kilde).not.toMatch(/PAUSE_STEG|PAUSE_MAKS/);
    expect(kilde).toContain('keyboardType="number-pad"');
    // pkt 5: ingen nullstilling av rettingene.
    expect(kilde).not.toContain("perDato: undefined");
    expect(kilde).toContain("perDato: utenArbeidTil(r.perDato)");
    expect(kilde).toContain("perDato: flyttPerDato(r.perDato, manuellDato, ny)");
    // pkt 6: søppelkasse på GPS-reisen og «+ Reise» også på GPS-dagen.
    expect(kilde).toContain('rad.reiseKilde === "matrise" && rad.reiseRetning');
    expect(kilde).toContain("onRett({ fjernReise: [...fjernetReise, rad.reiseRetning!] })");
    expect(kilde).toContain("{!alleSendt && !ikkeAnsatt && !tomt && prosjektId ? (");
    expect(kilde).toContain("() => (orgId ? hentReiseKnappLokalt(orgId) : null)");
  });

  it("🔴 dagskortet er isolert: TimerSeksjon bruker ikke F1-reglene", () => {
    const kilde = fs.readFileSync(path.join(__dirname, "..", "components", "timer-detalj", "TimerSeksjon.tsx"), "utf-8");
    expect(kilde).not.toMatch(/fraTilRetting|foreslaaTilFraNorm|datoerMedUgyldigFraTil|lesPauseMin/);
  });
});

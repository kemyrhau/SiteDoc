import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import { createRequire } from "node:module";
import * as fs from "node:fs";
import * as path from "node:path";

/**
 * M2 + M1 (Kenneth 2026-12-02: «Nå er timer "nesten" perfekt. Vi mangler dette på telefon»; B90 ja,
 * B93 ja, B120 A). Rød mot 30025a60: kolonnene, hjelperne og lesevinduet fantes ikke.
 *
 *  - Lokale kolonner `attestert_status` og `korrigert_av` (additiv migrering, idempotent).
 *  - Pull skriver dem (eldre server → null); status vises fra siste synk uten nett.
 *  - Avvist sending går tilbake til serverens status (ikke stående «sendt»).
 *  - Attestert tillegg/maskin serveren lot stå, speiles fra serveren (regel 4).
 *  - Kildevakter: lesevindu, stengt kort, statustabell i «Send dagen».
 *
 * EKTE SQLite (sql.js) + ekte migreringer, som `kortIdLokal.test.ts`.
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
  uuid: 0,
}));

vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
vi.mock("expo-sqlite", () => ({ openDatabaseSync: () => holder.shim }));
vi.mock("expo-crypto", () => ({
  randomUUID: () => `00000000-0000-4000-8000-${String(++holder.uuid).padStart(12, "0")}`,
}));
vi.mock("../db/database", () => ({
  erDatabaseTilgjengelig: () => true,
  hentDatabase: () => holder.drizzle,
}));
vi.mock("../lib/i18n", () => ({ default: { t: (k: string) => k } }));

import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/sql-js";
import * as schema from "../db/schema";
import { kjorMigreringer, RAD_STATUS_KOLONNER } from "../db/migreringer";
import {
  radStatusFraServer,
  lesKorrigertAv,
  statusEtterAvvistSending,
  erLinjeStengt,
  kortHarLaastLinje,
  kortStengtNokkel,
  linjeTrykk,
  linjeMerkeNokkel,
} from "../utils/radStatus";
import { speilHoppedeTilleggOgMaskin } from "./speilLaasteRader";

const { dagsseddelLocal, sheetMachineLocal, sheetTilleggLocal } = schema;
type Db = NonNullable<ReturnType<typeof import("../db/database").hentDatabase>>;
const db = () => holder.drizzle as Db;
const SHEET = "22222222-2222-4222-8222-222222222222";
const TL = "55555555-5555-4555-8555-555555555551";
const MA = "55555555-5555-4555-8555-555555555552";

const lesKilde = (rel: string) =>
  fs.readFileSync(path.join(__dirname, "..", "..", rel), "utf8").replace(/\/\/[^\n]*/g, "").replace(/\s+/g, " ");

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
  holder.raw.run("DELETE FROM dagsseddel_local; DELETE FROM sheet_machine_local; DELETE FROM sheet_tillegg_local;");
  db()
    .insert(dagsseddelLocal)
    .values({ id: SHEET, userId: "u1", organizationId: "o1", projectId: "p1", aktivitetId: "a1", dato: "2026-12-01", sistEndretLokalt: 1 })
    .run();
});

describe("M2 — lokale kolonner", () => {
  it("attestert_status og korrigert_av finnes på timer, maskin og tillegg; ny kjøring er idempotent", () => {
    kjorMigreringer();
    for (const [tabell, kol] of RAD_STATUS_KOLONNER) {
      const kolonner = (holder.shim as { getAllSync: (s: string) => { name: string }[] })
        .getAllSync(`PRAGMA table_info(${tabell})`)
        .map((k) => k.name);
      expect(kolonner, `${tabell}.${kol}`).toContain(kol);
    }
    expect(RAD_STATUS_KOLONNER.map(([t]) => t).sort()).toEqual(
      ["sheet_machine_local", "sheet_machine_local", "sheet_tillegg_local", "sheet_tillegg_local", "sheet_timer_local", "sheet_timer_local"],
    );
  });
});

describe("M2 — pull-feltene", () => {
  it("ny server: status og «Korrigert av» lagres; eldre server: null (ingen merker)", () => {
    const ny = radStatusFraServer({ attestertStatus: "attestert", korrigertAv: { navn: "Kari Leder", ved: "2026-12-01T10:00:00.000Z" } });
    expect(ny.attestertStatus).toBe("attestert");
    expect(lesKorrigertAv(ny.korrigertAv)).toEqual({ navn: "Kari Leder", ved: "2026-12-01T10:00:00.000Z" });
    expect(radStatusFraServer({ id: "x" })).toEqual({ attestertStatus: null, korrigertAv: null });
    expect(radStatusFraServer({ attestertStatus: "pending", korrigertAv: null })).toEqual({ attestertStatus: "pending", korrigertAv: null });
  });
  it("ødelagt JSON gir intet merke", () => {
    expect(lesKorrigertAv("{tull")).toBeNull();
    expect(lesKorrigertAv(null)).toBeNull();
  });
  it("timerSync skriver feltene på timer-, tillegg- og maskinlinjer i pullen og i speilingen", () => {
    const k = lesKilde("src/services/timerSync.ts");
    expect(k.match(/\.\.\.radStatusFraServer\((t|tl|m)\)/g)?.sort()).toEqual([
      "...radStatusFraServer(m)",
      "...radStatusFraServer(t)",
      "...radStatusFraServer(tl)",
    ]);
    expect(k).toContain("korrigertAv: korrigertAvFraKort(korrigeringer?.timer?.[s.id])");
    expect(k).toContain("speilHoppedeTilleggOgMaskin(db, sp, kort as unknown as KortForSpeiling)");
  });
});

describe("M1 — avvist sending står ikke som «sendt»", () => {
  it.each([
    ["sent", null, "draft"],
    ["sent", "draft", "draft"],
    ["sent", "returned", "returned"],
    ["sent", "sent", null],
    ["sent", undefined, null],
    ["draft", "draft", null],
    ["returned", "returned", null],
    // RETUR c61e07d7: dagen ble sendt fra web mens telefonen hadde kladd → telefonen viser den sendt,
    // så «Gjenåpne for redigering» finnes (bare uten attestering).
    ["draft", "sent", "sent"],
    ["returned", "sent", "sent"],
  ] as const)("lokal %s, server %s → %s", (lokal, server, forventet) => {
    expect(statusEtterAvvistSending(lokal, server)).toBe(forventet);
  });
  it("anvendSvar bruker serverStatus ved avvist", () => {
    const k = lesKilde("src/services/timerSync.ts");
    expect(k).toContain("(r as { serverStatus?: string | null }).serverStatus");
    expect(k).toContain("...(tilbake ? { status: tilbake } : {})");
  });
  it("«Send dagen» sjekker statustabellen i begge moduser", () => {
    for (const f of ["app/timer/[id].tsx", "src/components/timer-detalj/prosjektkort/useProsjektkortSedel.ts"]) {
      expect(lesKilde(f), f).toContain('if (!erGyldigDagsseddelOvergang(sedel.status, "sent", "arbeider")) return;');
    }
  });
});

describe("M2 / regel 4 — attestert tillegg og maskin speiles fra serveren", () => {
  it("lokal endring erstattes av serverens linje med status og merke; linje borte på serveren slettes", () => {
    db().insert(sheetTilleggLocal)
      .values({ id: TL, dagsseddelId: SHEET, projectId: "p1", tilleggId: "t1", antall: 9, kommentar: "endret", sistEndretLokalt: 5 })
      .run();
    db().insert(sheetMachineLocal)
      .values({ id: MA, dagsseddelId: SHEET, projectId: "p1", vehicleId: "v1", timer: 3, sistEndretLokalt: 5 })
      .run();
    speilHoppedeTilleggOgMaskin(
      db(),
      { sheetId: SHEET, naa: 99, hoppedeTillegg: [TL], hoppedeMaskiner: [MA] },
      {
        tillegg: [{ id: TL, projectId: "p1", tilleggId: "t1", antall: "2", kommentar: null, attestertStatus: "attestert" }],
        maskiner: [],
        korrigeringer: { tillegg: { [TL]: { avNavn: "Kari Leder", ved: "2026-12-01T10:00:00.000Z" } } },
      },
    );
    const tl = db().select().from(sheetTilleggLocal).where(eq(sheetTilleggLocal.id, TL)).all()[0]!;
    expect(tl.antall).toBe(2);
    expect(tl.kommentar).toBeNull();
    expect(tl.attestertStatus).toBe("attestert");
    expect(lesKorrigertAv(tl.korrigertAv)?.navn).toBe("Kari Leder");
    expect(tl.sistEndretLokalt).toBe(99);
    expect(db().select().from(sheetMachineLocal).where(eq(sheetMachineLocal.id, MA)).all()).toHaveLength(0);
  });
});

describe("M2 / B120 A — attestert linje er stengt og åpnes som lesevindu", () => {
  it("attestert og erstattet er stengt; returnert og venter er åpne", () => {
    expect(erLinjeStengt("attestert")).toBe(true);
    expect(erLinjeStengt("erstattet")).toBe(true);
    expect(erLinjeStengt("returnert")).toBe(false);
    expect(erLinjeStengt(null)).toBe(false);
  });
  it.each(["TimerSeksjon.tsx", "MaskinSeksjon.tsx", "TilleggSeksjon.tsx"])(
    "%s: lesemodus gir melding, grå felt, ingen «Lagre» og ingen radhandlinger",
    (fil) => {
      const k = lesKilde(`src/components/timer-detalj/${fil}`);
      expect(k).toContain("lesemodus = false,");
      expect(k).toContain("{lesemodus && <LesemodusMelding />}");
      expect(k).toContain('pointerEvents={lesemodus ? "none" : "auto"}');
      expect(k).toContain("{!lesemodus && (");
      if (fil !== "TilleggSeksjon.tsx") {
        expect(k).toContain("{handlinger && !lesemodus && <RadHandlinger handlinger={handlinger} />}");
      }
    },
  );
  it("kortoversikten åpner attestert linje som lesevindu og stenger kortet (S2)", () => {
    const k = lesKilde("src/components/timer-detalj/prosjektkort/ProsjektkortDagsoversikt.tsx");
    expect(k).toContain("lesemodus={timerModal.lesemodus ?? false}");
    expect(k).toContain("lesemodus={erLinjeStengt(maskinModal.attestertStatus)}");
    expect(k).toContain("if (radId == null && kortErStengt(kortValg)) return;");
    expect(k).toContain("attestertStatus: r.attestertStatus ?? null,");
    expect(k).not.toContain("attestertStatus: null,");
    expect(k.match(/<LinjeMerke/g)?.length).toBe(2);
  });
  it("kortskjermen: ingen «+» og ingen «Endre/Slett jobben» på kort med attestert linje", () => {
    const k = lesKilde("app/timer/[id]/kort/[projectId].tsx");
    expect(k).toContain("{erRedigerbar && !tomt && !kortStengt && (");
    expect(k.match(/kortStengt=\{kortStengt\}/g)?.length).toBe(2);
    expect(lesKilde("src/components/timer-detalj/TilleggSeksjon.tsx")).toContain("{redigerbar && !kortStengt && (");
    expect(lesKilde("src/components/timer-detalj/UtleggSeksjon.tsx")).toContain("{redigerbar && !kortStengt && (");
  });
});

describe("M2 S3 — attestert linje stenges også i dagskort-modus (Kenneth 2026-12-02 «ja»)", () => {
  it.each([
    ["TimerSeksjon.tsx", "TimerRadVis"],
    ["MaskinSeksjon.tsx", "MaskinRadVis"],
    ["TilleggSeksjon.tsx", "TilleggRadVis"],
  ])("%s: `laast` er av som standard og settes bare for attestert linje på redigerbar dag", (fil, vis) => {
    const k = lesKilde(`src/components/timer-detalj/${fil}`);
    expect(k).toContain(`function ${vis}({`);
    expect(k).toContain("laast = false,");
    expect(k).toContain("laast={redigerbar && erLinjeStengt(rad.attestertStatus)}");
    expect(k).toContain("lesemodus={erLinjeStengt(rader.find((r) => r.id === redigerRadId)?.attestertStatus)}");
  });
  it.each(["TimerSeksjon.tsx", "MaskinSeksjon.tsx"])("%s: stengt linje har ingen blyant/deling/søppel, men lås som åpner lesevinduet", (fil) => {
    const k = lesKilde(`src/components/timer-detalj/${fil}`);
    expect(k).toContain("redigerbar={redigerbar && !erLinjeStengt(rad.attestertStatus)}");
    expect(k).toContain('{laast && ( <Pressable testID="linje-laast" onPress={onRediger}');
    expect(k).toContain("{laast && <LinjeMerke attestertStatus={rad.attestertStatus} korrigertAv={rad.korrigertAv} />}");
  });
  it("TilleggRadVis: stengt i kortmodus eller når `laast`", () => {
    const k = lesKilde("src/components/timer-detalj/TilleggSeksjon.tsx");
    expect(k).toContain("const stengt = (kortModus && erLinjeStengt(rad.attestertStatus)) || laast;");
    expect(k).toContain("{(kortModus || laast) && <LinjeMerke");
  });
  it("dagskortet og ProsjektGruppe sender ingen `laast` — stengingen avgjøres pr. linje i seksjonen", () => {
    expect(lesKilde("app/timer/[id].tsx")).not.toContain("laast=");
    expect(lesKilde("src/components/timer-detalj/ProsjektGruppe.tsx")).not.toContain("laast=");
  });
});

describe("M2 RETUR vilkår 3 — kortet stenges av alle fire linjetyper (paritet med web og `hentKortInnhold`)", () => {
  const tom = { timer: [], maskin: [], tillegg: [], varer: [] };
  it("ingen attestert linje → åpent kort", () => {
    expect(kortHarLaastLinje(tom)).toBe(false);
    expect(kortHarLaastLinje({ ...tom, timer: [{ attestertStatus: "returnert" }], varer: [{ attestert: false }, {}] })).toBe(false);
  });
  it("timer", () => expect(kortHarLaastLinje({ ...tom, timer: [{ attestertStatus: "attestert" }] })).toBe(true));
  it("maskin (K6)", () => expect(kortHarLaastLinje({ ...tom, maskin: [{ attestertStatus: "attestert" }] })).toBe(true));
  it("tillegg (K10)", () => expect(kortHarLaastLinje({ ...tom, tillegg: [{ attestertStatus: "erstattet" }] })).toBe(true));
  it("vare", () => expect(kortHarLaastLinje({ ...tom, varer: [{ attestert: true }] })).toBe(true));
  it("kortoversikten og kortskjermen sender alle fire typene", () => {
    const d = lesKilde("src/components/timer-detalj/prosjektkort/ProsjektkortDagsoversikt.tsx");
    expect(d).toContain("const kortErStengt = (kortValg: ProsjektKortValg): boolean => kortHarLaastLinje(kortLinjer(kortValg));");
    const i = d.indexOf("const kortLinjer = (kortValg: ProsjektKortValg) => {");
    expect(i).toBeGreaterThan(-1);
    const blokk = d.slice(i, d.indexOf("};", i));
    for (const felt of ["return {", "timer: raderPaaKort(", "maskin: maskinRader.filter(", "tillegg: (tilleggRader ?? []).filter(", "varer: varer.filter(", "const vk = kortFor.vare.get(v.id);", "return vk != null && kortNokkel(vk) === n;"]) {
      expect(blokk, felt).toContain(felt);
    }
    expect(lesKilde("app/timer/[id]/kort/[projectId].tsx")).toContain(
      "const kortStengt = kortHarLaastLinje({ timer: kTimer, maskin: kMaskin, tillegg: kTillegg, varer: kVarer });",
    );
  });
  it("«Del opp» og «+» forsvinner på stengt kort (K7)", () => {
    const d = lesKilde("src/components/timer-detalj/prosjektkort/ProsjektkortDagsoversikt.tsx");
    expect(d.match(/kortErStengt\(/g)!.length).toBeGreaterThanOrEqual(5);
    expect(d).toContain("...(kortErStengt(timerModal.kort) ? {} : { onDelOpp: () => {");
    expect(d).toContain("...(kortErStengt(kortForRad(maskinModal)) ? {} : { onDelOpp: () => {");
  });
});

describe("M2 RETUR vilkår 4 — lesevindu på sendt dag (K5) og «Returnert»-merket (K16)", () => {
  it.each([
    [false, "attestert", "les"],
    [false, "erstattet", "les"],
    [true, "attestert", "les"],
    [true, "pending", "rediger"],
    [true, null, "rediger"],
    [false, "pending", null],
    [false, "returnert", null],
  ] as const)("redigerbar %s, linje %s → %s", (redigerbar, status, forventet) => {
    expect(linjeTrykk(redigerbar, status)).toBe(forventet);
  });
  it("kortoversiktens timer- og maskinlinje bruker linjeTrykk", () => {
    const d = lesKilde("src/components/timer-detalj/prosjektkort/ProsjektkortDagsoversikt.tsx");
    expect(d).toContain("linjeTrykk(redigerbar, timerRader.find((r) => r.id === radId)?.attestertStatus)");
    expect(d).toContain("if (linjeTrykk(redigerbar, m.attestertStatus) == null) return;");
  });
  it.each([
    ["returnert", "timer.prosjektkort.status.returnert"],
    ["attestert", "timer.prosjektkort.status.attestert"],
    ["erstattet", "timer.prosjektkort.status.attestert"],
    ["pending", null],
    [null, null],
  ] as const)("merket for %s → %s", (status, nokkel) => {
    expect(linjeMerkeNokkel(status)).toBe(nokkel);
  });
  it("LinjeMerke viser nøkkelen fra linjeMerkeNokkel", () => {
    const k = lesKilde("src/components/timer-detalj/prosjektkort/LinjeStatus.tsx");
    expect(k).toContain("const nokkel = linjeMerkeNokkel(attestertStatus);");
    expect(k).toContain("tekst: t(nokkel)");
  });
});

describe("M2 + M1 RETUR 3 (b) — stengt kort forklarer hvorfor «+» mangler", () => {
  it("forklaringslinja vises bare på stengt kort som ellers kunne endres, og «+ Vare» skjules der", () => {
    const d = lesKilde("src/components/timer-detalj/prosjektkort/ProsjektkortDagsoversikt.tsx");
    expect(d).toContain('{redigerbar && stengt ? ( <Text className="pb-1 text-sm text-gray-500">{t(kortStengtNokkel(sedel.status, kortLinjer(valg)))}</Text> ) : null}');
    expect(d).toContain('leggTil={redigerbar && !stengt ? t("timer.dagsoversikt.leggTilVare") : undefined}');
  });
  it("nøkkelen finnes i nb og en", () => {
    for (const sp of ["nb", "en"]) {
      const json = JSON.parse(
        fs.readFileSync(path.join(__dirname, "..", "..", "..", "..", "packages", "shared", "src", "i18n", `${sp}.json`), "utf8"),
      ) as Record<string, string>;
      expect(json["timer.prosjektkort.kortStengt"]).toMatch(/attest|approv/);
      expect(json["timer.prosjektkort.kortStengtReturnert"]).toMatch(/attest|approv/);
      expect(json["timer.prosjektkort.kortStengtRett"]).toMatch(/attest|approv/);
    }
  });
});

describe("R33-F — forklaringslinja på stengt kort skiller sendt og returnert dag", () => {
  const laast = { timer: [{ attestertStatus: "attestert" }], maskin: [], tillegg: [], varer: [] };
  const medReturnert = { ...laast, timer: [{ attestertStatus: "attestert" }, { attestertStatus: "returnert" }] };
  it.each(["draft", "sent", "accepted", null, undefined])("dag %s → teksten fra før (be attestanten sende tilbake)", (st) => {
    expect(kortStengtNokkel(st, laast)).toBe("timer.prosjektkort.kortStengt");
    expect(kortStengtNokkel(st, medReturnert)).toBe("timer.prosjektkort.kortStengt");
  });
  it("returnert dag, alle linjene på kortet attestert → rett de andre kortene", () => {
    expect(kortStengtNokkel("returned", laast)).toBe("timer.prosjektkort.kortStengtReturnert");
    expect(
      kortStengtNokkel("returned", { timer: [], maskin: [{ attestertStatus: "attestert" }], tillegg: [{ attestertStatus: "erstattet" }], varer: [{ attestert: true }] }),
    ).toBe("timer.prosjektkort.kortStengtReturnert");
  });
  it.each([
    ["timer returnert", { ...laast, timer: [{ attestertStatus: "attestert" }, { attestertStatus: "returnert" }] }],
    ["timer ventende", { ...laast, timer: [{ attestertStatus: "attestert" }, { attestertStatus: "pending" }] }],
    ["maskin", { ...laast, maskin: [{ attestertStatus: "returnert" }] }],
    ["tillegg", { ...laast, tillegg: [{ attestertStatus: null }] }],
    ["vare", { ...laast, varer: [{ attestert: false }] }],
  ])("returnert dag, kortet har en linje som ikke er attestert (%s) → rett linjene her", (_n, linjer) => {
    expect(kortStengtNokkel("returned", linjer)).toBe("timer.prosjektkort.kortStengtRett");
  });
  it("teksten for returnert dag ber ikke attestanten sende dagen tilbake", () => {
    const json = JSON.parse(
      fs.readFileSync(path.join(__dirname, "..", "..", "..", "..", "packages", "shared", "src", "i18n", "nb.json"), "utf8"),
    ) as Record<string, string>;
    expect(json["timer.prosjektkort.kortStengtReturnert"]).toBe("Kortet har attesterte linjer og kan ikke endres. Rett de andre kortene.");
    for (const k of ["timer.prosjektkort.kortStengtReturnert", "timer.prosjektkort.kortStengtRett"]) {
      expect(json[k]).not.toMatch(/sende dagen tilbake/);
    }
  });
});

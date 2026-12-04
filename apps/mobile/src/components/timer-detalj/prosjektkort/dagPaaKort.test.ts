import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { dagPaaKort } from "./dagPaaKort";
import { forsteJobbUtenBeskrivelse, kreverBeskrivelse } from "../../../utils/beskrivelseRegel";

const rad = (id: string, projectId: string, fraTid: string | null, timer = 2) => ({ id, projectId, fraTid, timer });

// F6 (ORDRE F1–F6 MOBIL, 2026-12-04): dagsoversikten grupperer med shared `grupperPaaKort`
// (webens regel) via `dagPaaKort`; telefonens egen `utils/dagsoversiktRader.ts` er fjernet.
// Testene under er de gamle reglene, målt mot den delte grupperingen.
const nokler = (m: Record<string, string>) => (id: string) => m[id];
const ingen = () => undefined;
const alleI = (k: string) => () => k;

describe("F6 dagPaaKort — webens grupperPaaKort på telefonen", () => {
  it("linjer i tidsrekkefølge, uten Fra sist i innkommende orden", () => {
    const d = dagPaaKort(
      { timer: [rad("c", "p1", "12:00"), rad("x", "p1", null), rad("a", "p1", "07:00"), rad("y", "p1", null), rad("b", "p1", "09:30")], maskin: [], varer: [] },
      { timer: alleI("K1"), maskin: ingen, vare: ingen },
    );
    expect(d.rader.map((b) => b.rad.id)).toEqual(["a", "b", "c", "x", "y"]);
  });

  it("slår aldri sammen rader — to like rader på samme kort gir to linjer", () => {
    const d = dagPaaKort(
      { timer: [rad("r1", "p1", "07:00", 4), rad("r2", "p1", "07:00", 4)], maskin: [], varer: [] },
      { timer: alleI("K1"), maskin: ingen, vare: ingen },
    );
    expect(d.kort[0]!.rader.map((b) => b.rad.id)).toEqual(["r1", "r2"]);
  });

  it("🔴 normal + overtid på samme kort → ett kort, to linjer i tidsrekkefølge", () => {
    const d = dagPaaKort(
      { timer: [rad("ot", "p1", "15:00", 2), rad("normal", "p1", "07:00", 7.5)], maskin: [], varer: [] },
      { timer: alleI("K1"), maskin: ingen, vare: ingen },
    );
    expect(d.kort).toHaveLength(1);
    expect(d.kort[0]!.rader.map((b) => b.rad.id)).toEqual(["normal", "ot"]);
  });

  it("🔴 to kort → i rekkefølgen til første arbeidsrad (shared `jobbRekkefolge`)", () => {
    const d = dagPaaKort(
      { timer: [rad("b", "p2", "17:00", 1), rad("a", "p1", "07:00", 7.5), rad("c", "p1", "18:00", 1)], maskin: [], varer: [] },
      { timer: nokler({ a: "K1", c: "K1", b: "K2" }), maskin: ingen, vare: ingen },
    );
    expect(d.kort.map((x) => [x.nokkel, x.rader.map((b) => b.rad.id)])).toEqual([["K1", ["a", "c"]], ["K2", ["b"]]]);
  });

  it("🔴 maskin/vare koblet til en rad i samme kort står under raden; ukoblet → «Uten rad» i kortet sitt", () => {
    const d = dagPaaKort(
      {
        timer: [rad("r1", "p1", "07:00")],
        maskin: [{ id: "m1", projectId: "p1", sheetTimerId: "r1" }, { id: "m2", projectId: "p1", sheetTimerId: null }],
        varer: [{ id: "v1", projectId: "p1", sheetTimerId: "r1" }, { id: "v2", projectId: "p1", sheetTimerId: null }],
      },
      { timer: alleI("K1"), maskin: alleI("K1"), vare: alleI("K1") },
    );
    expect(d.kort[0]!.rader[0]!.maskin.map((m) => m.id)).toEqual(["m1"]);
    expect(d.kort[0]!.rader[0]!.varer.map((v) => v.id)).toEqual(["v1"]);
    expect(d.kort[0]!.utenRad).toEqual({ maskin: [{ id: "m2", projectId: "p1", sheetTimerId: null }], varer: [{ id: "v2", projectId: "p1", sheetTimerId: null }] });
  });

  it("negativkontroll: kobling til en rad i et annet kort eller ukjent rad → «Uten rad» i linjas kort", () => {
    const d = dagPaaKort(
      {
        timer: [rad("r1", "p1", "07:00")],
        maskin: [],
        varer: [{ id: "v1", projectId: "p2", sheetTimerId: "r1" }, { id: "v2", projectId: "p1", sheetTimerId: "slettet" }],
      },
      { timer: nokler({ r1: "K1" }), maskin: ingen, vare: nokler({ v1: "K2", v2: "K1" }) },
    );
    const k1 = d.kort.find((k) => k.nokkel === "K1")!;
    const k2 = d.kort.find((k) => k.nokkel === "K2")!;
    expect(k1.rader[0]!.varer).toEqual([]);
    expect(k1.utenRad.varer.map((v) => v.id)).toEqual(["v2"]);
    expect(k2.utenRad.varer.map((v) => v.id)).toEqual(["v1"]);
  });

  it("rader uten kort vises ikke (som før); hver linje står ett sted", () => {
    const d = dagPaaKort(
      { timer: [rad("r1", "p1", "07:00"), rad("r2", "p1", "08:00")], maskin: [], varer: [] },
      { timer: nokler({ r1: "K1" }), maskin: ingen, vare: ingen },
    );
    expect(d.rader.map((b) => b.rad.id)).toEqual(["r1"]);
  });
});

describe("forsteJobbUtenBeskrivelse (R33-T: én tekst pr. jobb)", () => {
  const r = (id: string, beskrivelse: string | null, erReise = false) => ({ id, beskrivelse, erReise });
  it("hver rad sin egen jobb: første uten tekst; blanke teller som mangler", () => {
    const egen = (id: string) => ({ nokkel: id, projectId: "p1", byggeplassId: null, ecoId: id });
    expect(forsteJobbUtenBeskrivelse([r("a", "Støp"), r("b", "  "), r("c", null)], egen)?.id).toBe("b");
  });
  it("reise krever ikke beskrivelse; alle utfylt → null", () => {
    const egen = (id: string) => ({ nokkel: id, projectId: "p1", byggeplassId: null, ecoId: id });
    expect(forsteJobbUtenBeskrivelse([r("a", null, true), r("b", "Forskaling")], egen)).toBeNull();
  });
});

describe("(27b) kildevakter — dagskortet og V5a", () => {
  const her = dirname(fileURLToPath(import.meta.url));
  const les = (rel: string) => readFileSync(join(her, rel), "utf-8");
  const OVERSIKT = les("./ProsjektkortDagsoversikt.tsx");
  const SKJERM = les("../../../../app/timer/bekreft-dag.tsx");

  it("🔴 kortet bruker den delte nøkkelen og grupperPaaKort; ingen egen kopi", () => {
    expect(OVERSIKT).toContain("return dagPaaKort(");
    expect(OVERSIKT).toMatch(/return v \? kortNokkel\(v\) : undefined;/);
    expect(OVERSIKT).not.toContain("grupperPaaUnderprosjekt(");
  });

  it("🔴 linja åpner rad-vinduet for raden og viser tid · timer · lønnsart", () => {
    const start = OVERSIKT.indexOf("function kortLinje(");
    const blokk = OVERSIKT.slice(start, OVERSIKT.indexOf("\n  }\n", start));
    expect(blokk).toContain("onPress={() => aapneTimer(valg, rad.id)}");
    expect(blokk).toContain("[tidTekst(rad), t2(rad.timer), lonnsart].filter(Boolean).join(\" · \")");
  });

  it("🔴 aldri to datoer: dagskortets rader leses for én sedel (unik pr. bruker og dato)", () => {
    const sedel = les("./useProsjektkortSedel.ts");
    expect(sedel).toContain("db.select().from(sheetTimerLocal).where(eq(sheetTimerLocal.dagsseddelId, sheetId)).all()");
  });

  it("🔴 V5a: nivå-knappene går via vekslOvertidNivaa; «Overtid fra» skjules når overtiden er av", () => {
    const flat = SKJERM.replace(/\s+/g, " ");
    // ORDRE (28) V5: nivå-trykket erstatter også et linjevalg på overtidslinja.
    expect(flat).toContain("onRett({ ...vekslOvertidNivaa({ trykketId: l.id, valgtId: forsteOt?.lonnsartId ?? null,");
    expect(flat).toContain('lonnsartPerLinje: utenLinje(lonnsartPerLinje, "overtid"),');
    expect(flat).toContain("{!overtidAv ? ( <View className=\"flex-row items-center justify-between\">");
    expect(flat).toContain("overtidAv={retting.perDato?.[d.dato]?.overtidAv === true}");
    expect(flat).not.toContain("onPress={() => onRett({ overtidLonnsartId: l.id })}");
  });
});

// RETUR (27b), Kenneth 2026-11-16: «varens og maskinens måte å bli registrert i
// kortet fungerte godt» — som før dd1d2926 (`radBoks` på 05c5488e).
describe("(27b RETUR) kildevakter — maskin/varer pr. linje, navn-trykk", () => {
  const her = dirname(fileURLToPath(import.meta.url));
  const OVERSIKT = readFileSync(join(her, "./ProsjektkortDagsoversikt.tsx"), "utf-8");
  const blokk = (navn: string) => {
    const start = OVERSIKT.indexOf(`function ${navn}(`);
    expect(start).toBeGreaterThan(-1);
    return OVERSIKT.slice(start, OVERSIKT.indexOf("\n  }\n", start)).replace(/\s+/g, " ");
  };

  it("🔴 «+ Vare» står ved hver linje og ny vare får linjas id", () => {
    const linje = blokk("kortLinje");
    expect(linje).toContain("{ rad, maskin, varer: radVarer }");
    expect(linje).toContain("setVareRadId(rad.id); setVareKort(valg);");
    expect(linje).toContain('t("timer.dagsoversikt.leggTilVare")');
  });

  it("🔴 linjas maskin og varer vises under linja", () => {
    const linje = blokk("kortLinje");
    expect(linje).toContain("{maskin.map((m) => maskinLinje(");
    expect(linje).toContain("{radVarer.map(vareLinje)}");
  });

  it("🔴 kortet har ingen «+ Vare» koblet til første linje, og samler ikke linjenes maskin/varer", () => {
    const kort = blokk("prosjektkort");
    expect(kort).not.toContain("setVareRadId(forsteRad.id)");
    expect(kort).not.toContain("rader.flatMap((b) => b.maskin)");
    expect(kort).not.toContain("rader.flatMap((b) => b.varer)");
    // Kort uten arbeidsrad beholder «+ Maskin»/«+ Vare» (vare uten rad).
    expect(kort).toContain('t("timer.prosjektkort.leggTilMaskin")');
    expect(kort).toContain("setVareRadId(null);");
  });

  it("🔴 eneste prosjekt: navnet åpner raden (kortets første linje); ellers kortet", () => {
    expect(blokk("prosjektkort")).toContain(
      "enkeltProsjekt ? forsteRad && aapneTimer(valg, forsteRad.id) : onAapneKort?.(valg)",
    );
  });
});

// O14 pkt 4 (R5): web krever beskrivelse på et kort med bare reise; mobil er uendret (vedtaket
// gjelder web). Fra «+ Beskrivelse» (2026-12-04) bruker mobil den delte regelen, men sender
// bare arbeidsrader inn — reise krever aldri tekst på telefonen.
describe("O14 pkt 4 — mobilens beskrivelsesregel er uendret for et kort med bare reise", () => {
  it("reise uten beskrivelse mangler ingenting på mobil", () => {
    expect(kreverBeskrivelse({ tekst: "", erReise: true, forende: null, nyRad: true, kombinasjonEndret: false })).toBe(false);
    const k = () => ({ nokkel: "k", projectId: "p1", byggeplassId: null, ecoId: null });
    expect(forsteJobbUtenBeskrivelse([{ id: "r", beskrivelse: null, erReise: true }], k)).toBeNull();
  });
  it("mobil sender bare arbeidsrader til den delte regelen (reise unntatt)", () => {
    const fil = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../utils/beskrivelseRegel.ts"), "utf8");
    expect(fil).toMatch(/const arbeid = rader\.filter\(\(r\) => !r\.erReise/);
    expect(fil).not.toMatch(/jobbManglerBeskrivelse/);
  });
});

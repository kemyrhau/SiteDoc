/**
 * ORDRE 2026-12-08 — telefonens normsplitt følger web (`vurderOvertidSplitt`):
 * arbeidstid-reisen (reise under terskel, `erReise` false) fyller normen i tidsrekkefølge,
 * og en arbeidstid-reise etter normen står på overtidsart. Kenneths dag: 07:00–16:00,
 * norm 7,5, pause 30, tur 4 min begge veier → 7,43 normaltid + overtid, hjemtur på
 * overtidsart, sum 8,50 — fersk Bekreft dag og lagret dag gir samme tall.
 */
import { describe, expect, it } from "vitest";
import { beregnDagsforslag, type BeregnDagsforslagInput } from "./dagsforslag";

const DATO = "2026-07-01";
const regel = {
  reiseTerskelEnhet: "minutter",
  reiseTerskelMin: 30,
  reiseTerskelM: null,
  reiseUnderTerskelType: "arbeidstid",
  reiseOverTerskelType: "reisetid",
  tidsrundingMinutter: null,
  standardPauseEtterTimer: 4.0,
};
const lonnsarter = [
  { id: "N", navn: "Timelønn", overtidsnivaa: null, aktiv: true, type: "ordinaer", rekkefolge: 0 },
  { id: "OT50", navn: "Overtid 50 %", overtidsnivaa: 50, aktiv: true, type: "ordinaer", rekkefolge: 1 },
];

type Retting = NonNullable<BeregnDagsforslagInput["retting"]>;
type Eksisterende = BeregnDagsforslagInput["eksisterendeSedelPerDato"][string];

function input(o: { startTid?: string; retting?: Retting; eksisterende?: Eksisterende; dagsnorm?: number } = {}): BeregnDagsforslagInput {
  return {
    dag: { startAt: `${DATO}T${o.startTid ?? "07:00"}:00`, startLat: null, startLng: null, oppmotestedId: null, byggeplassId: null },
    sluttIso: `${DATO}T16:00:00`,
    endLat: null,
    endLng: null,
    kontekstByggeplassId: null,
    aktivtProsjektId: "p1",
    destinasjonProsjektId: null,
    sisteSegmentKilde: "bruker",
    prosjekter: [{ id: "p1", lat: 59.9, lng: 10.7 }],
    aktiviteter: [{ id: "a1", navn: "A" }],
    alleLonnsarter: lonnsarter,
    standardLonnsartId: "N",
    regel,
    reiseOppslag: null,
    effektivPerDato: { [DATO]: { startTid: "07:00", sluttTid: "15:00", pauseMin: 30, dagsnorm: o.dagsnorm ?? 7.5 } },
    eksisterendeSedelPerDato: o.eksisterende ? { [DATO]: o.eksisterende } : {},
    ...(o.retting ? { retting: o.retting } : {}),
  } as unknown as BeregnDagsforslagInput;
}

const reise = (fraTid: string, tilTid: string, ret: "ut" | "retur") => ({
  id: `r-${ret}`,
  projectId: "p1",
  byggeplassId: null,
  lonnsartId: "N",
  aktivitetId: "a1",
  timer: 0.07,
  fraTid,
  tilTid,
  arbeidReiseRetning: ret,
  reiseSpor: {
    erReise: false,
    reiseKilde: "manuell",
    reiseAvstandM: null,
    reiseOppmotestedId: null,
    reiseRetning: null,
    reiseKjoretidMin: 4,
    reiseRegel: { enhet: "minutter", terskelMin: 30, terskelM: null, underType: "arbeidstid", overType: "reisetid", kategori: "arbeidstid", grensepunktTreff: false },
  },
});

const rader = (f: ReturnType<typeof beregnDagsforslag>) =>
  f.datoer[0]!.rader.map((r) => ({ fra: r.fraTid, til: r.tilTid, timer: r.timer, art: r.lonnsartId, ret: r.arbeidReiseRetning ?? null }));
const sum = (f: ReturnType<typeof beregnDagsforslag>) =>
  Math.round(f.datoer[0]!.rader.reduce((s, r) => s + r.timer, 0) * 100) / 100;
const normal = (f: ReturnType<typeof beregnDagsforslag>) =>
  Math.round(f.datoer[0]!.rader.filter((r) => r.lonnsartId === "N").reduce((s, r) => s + r.timer, 0) * 100) / 100;

const FASIT = [
  { fra: "07:00", til: "07:04", timer: 0.07, art: "N", ret: "ut" },
  { fra: "07:04", til: "15:00", timer: 7.43, art: "N", ret: null },
  { fra: "15:00", til: "15:56", timer: 0.93, art: "OT50", ret: null },
  { fra: "15:56", til: "16:00", timer: 0.07, art: "OT50", ret: "retur" },
];
const sortert = (x: ReturnType<typeof rader>) => [...x].sort((a, b) => (a.fra ?? "").localeCompare(b.fra ?? ""));

describe("normsplitt med arbeidstid-reise (ORDRE 2026-12-08)", () => {
  it("fersk Bekreft dag: turen fyller normen, hjemturen står på overtidsart, sum 8,50", () => {
    const f = beregnDagsforslag(input({ retting: { manuellReise: [reise("07:00", "07:04", "ut"), reise("15:56", "16:00", "retur")] } as Retting }));
    expect(sortert(rader(f))).toEqual(FASIT);
    expect(normal(f)).toBe(7.5);
    expect(sum(f)).toBe(8.5);
  });

  it("N10: pausen ligger i normaldelen, og hver rad er spenn − pause = timer i hele minutter", () => {
    const f = beregnDagsforslag(input({ retting: { manuellReise: [reise("07:00", "07:04", "ut"), reise("15:56", "16:00", "retur")] } as Retting }));
    const min = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
    const arbeid = f.datoer[0]!.rader.filter((r) => !r.arbeidReiseRetning);
    expect(arbeid.map((r) => r.pauseMin)).toEqual([30, 0]);
    for (const r of f.datoer[0]!.rader) {
      expect(min(r.tilTid!) - min(r.fraTid!) - r.pauseMin).toBe(Math.round(r.timer * 60));
    }
  });

  it("lagret dag: turen ligger lagret, økta fortsetter — samme tall", () => {
    const f = beregnDagsforslag(
      input({
        startTid: "07:04",
        eksisterende: {
          finnes: true,
          status: "draft",
          bruktAvNorm: 0.07,
          eksisterendeRader: [{ fraTid: "07:00", tilTid: "07:04", erReise: false, normTimer: 0.07 }],
        } as unknown as Eksisterende,
        retting: { manuellReise: [reise("15:56", "16:00", "retur")] } as Retting,
      }),
    );
    expect(sortert(rader(f))).toEqual(FASIT.slice(1));
  });

  it("overtidFra 15:00 gir samme dag som normen", () => {
    const f = beregnDagsforslag(
      input({
        retting: {
          manuellReise: [reise("07:00", "07:04", "ut"), reise("15:56", "16:00", "retur")],
          perDato: { [DATO]: { overtidFra: "15:00" } },
        } as Retting,
      }),
    );
    expect(sortert(rader(f))).toEqual(FASIT);
  });

  it("valgt overtidsart på dagen følger hjemturen", () => {
    const arter = [...lonnsarter, { id: "OT100", navn: "Overtid 100 %", overtidsnivaa: 100, aktiv: true, type: "ordinaer", rekkefolge: 2 }];
    const f = beregnDagsforslag({
      ...input({
        retting: {
          manuellReise: [reise("07:00", "07:04", "ut"), reise("15:56", "16:00", "retur")],
          perDato: { [DATO]: { overtidLonnsartId: "OT100" } },
        } as Retting,
      }),
      alleLonnsarter: arter,
    } as unknown as BeregnDagsforslagInput);
    expect(rader(f).find((r) => r.ret === "retur")?.art).toBe("OT100");
  });

  it("V1 (RETUR N6): første dato sendt — reisen legges på neste dato, og den datoen trekker reisen fra normen", () => {
    const f = beregnDagsforslag({
      ...input(),
      dag: { startAt: "2026-06-30T20:00:00", startLat: null, startLng: null, oppmotestedId: null, byggeplassId: null },
      sluttIso: "2026-07-01T08:30:00",
      effektivPerDato: {
        "2026-06-30": { startTid: "07:00", sluttTid: "15:00", pauseMin: 30, dagsnorm: 7.5 },
        [DATO]: { startTid: "07:00", sluttTid: "15:00", pauseMin: 30, dagsnorm: 7.5 },
      },
      eksisterendeSedelPerDato: { "2026-06-30": { finnes: true, status: "sent", eksisterendeRader: [] } },
      retting: { manuellReise: [reise("00:00", "00:04", "ut")], perDato: { [DATO]: { arbeidFra: "00:04" } } },
    } as unknown as BeregnDagsforslagInput);
    expect(f.datoer[0]!.blokkert).toBe(true);
    const dag = f.datoer[1]!;
    expect(dag.dato).toBe(DATO);
    const r = dag.rader.map((x) => ({ fra: x.fraTid, til: x.tilTid, timer: x.timer, art: x.lonnsartId, ret: x.arbeidReiseRetning ?? null }));
    // Arbeid 00:04–08:30 minus pause 30 = 476 min; turen bruker 4 av normens 450 → 446 normal + 30 overtid.
    expect(sortert(r)).toEqual([
      { fra: "00:00", til: "00:04", timer: 0.07, art: "N", ret: "ut" },
      { fra: "00:04", til: "08:00", timer: 7.43, art: "N", ret: null },
      { fra: "08:00", til: "08:30", timer: 0.5, art: "OT50", ret: null },
    ]);
  });

  it("V2 (SVAR N8): hjemtur som krysser normen står hel på normaltid, ett kort — som webens reisevindu", () => {
    // Tur 4 + arbeid 07:04–14:58 (444 min etter pause) = 448 av 450; hjemturen 14:58–15:02 krysser normen.
    const f = beregnDagsforslag({
      ...input({ retting: { manuellReise: [reise("07:00", "07:04", "ut"), reise("14:58", "15:02", "retur")] } as Retting }),
      sluttIso: `${DATO}T15:02:00`,
    } as unknown as BeregnDagsforslagInput);
    expect(sortert(rader(f))).toEqual([
      { fra: "07:00", til: "07:04", timer: 0.07, art: "N", ret: "ut" },
      { fra: "07:04", til: "14:58", timer: 7.4, art: "N", ret: null },
      { fra: "14:58", til: "15:02", timer: 0.07, art: "N", ret: "retur" },
    ]);
    expect(f.datoer[0]!.rader.filter((r) => r.arbeidReiseRetning === "retur")).toHaveLength(1);
  });

  it("negativkontroll: overtiden slått av — hjemturen står på normaltid", () => {
    const f = beregnDagsforslag(
      input({
        retting: {
          manuellReise: [reise("07:00", "07:04", "ut"), reise("15:56", "16:00", "retur")],
          perDato: { [DATO]: { overtidAv: true } },
        } as Retting,
      }),
    );
    expect(rader(f).every((r) => r.art === "N")).toBe(true);
  });

  it("negativkontroll: dagen under normen — hjemturen står på normaltid", () => {
    const f = beregnDagsforslag(input({ dagsnorm: 9, retting: { manuellReise: [reise("07:00", "07:04", "ut"), reise("15:56", "16:00", "retur")] } as Retting }));
    expect(rader(f).every((r) => r.art === "N")).toBe(true);
  });
});

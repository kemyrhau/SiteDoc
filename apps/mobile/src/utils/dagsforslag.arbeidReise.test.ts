import { describe, it, expect } from "vitest";
import type { ManuellReiseSpor } from "@sitedoc/shared";
import { beregnDagsforslag, type BeregnDagsforslagInput, type DagsforslagManuellReise } from "./dagsforslag";
import { arbeidFraTil, rettDatoEndring } from "./fraTilRetting";
import { lagreManuellReise } from "./manuellReiseRetting";

/**
 * Reise under terskel i Bekreft dag (Kenneth 2026-12-08): «Reisen blir en egen rad med merket
 * «Reise», men føres som arbeidstid.» · «Reisen starter kl. 07:00: 07:00–07:04, arbeid 07:04–15:00.
 * Sum 7,5 t, alt inne i rammen.» · TILLEGG: hjemtur 14:56–15:00, «samme regel gjelder begge veier».
 */

const DATO = "2026-07-01";
const L_NORMAL = "L-normal";

function input(over: Partial<BeregnDagsforslagInput> = {}): BeregnDagsforslagInput {
  return {
    dag: { startAt: `${DATO}T07:00:00`, startLat: null, startLng: null, oppmotestedId: null, byggeplassId: null },
    sluttIso: `${DATO}T15:00:00`,
    endLat: null,
    endLng: null,
    kontekstByggeplassId: null,
    aktivtProsjektId: "p1",
    destinasjonProsjektId: null,
    sisteSegmentKilde: "bruker",
    prosjekter: [{ id: "p1", lat: 59.9, lng: 10.7 }],
    aktiviteter: [{ id: "a1", navn: "Anleggsarbeid" }],
    alleLonnsarter: [{ id: L_NORMAL, overtidsnivaa: null, aktiv: true, type: "ordinaer", rekkefolge: 0 }],
    standardLonnsartId: L_NORMAL,
    regel: {
      reiseTerskelEnhet: "minutter",
      reiseTerskelMin: 30,
      reiseTerskelM: null,
      reiseUnderTerskelType: "arbeidstid",
      reiseOverTerskelType: "reisetid",
      tidsrundingMinutter: null,
      standardPauseEtterTimer: 4.0,
    },
    reiseOppslag: null,
    effektivPerDato: { [DATO]: { startTid: "07:00", sluttTid: "15:00", pauseMin: 30, dagsnorm: 7.5 } },
    eksisterendeSedelPerDato: {},
    ...over,
  };
}

const SPOR: ManuellReiseSpor = {
  erReise: false,
  reiseKilde: "manuell",
  reiseAvstandM: null,
  reiseOppmotestedId: null,
  reiseRetning: null,
  reiseKjoretidMin: 4,
  reiseRegel: {
    enhet: "minutter",
    terskelMin: 30,
    terskelM: null,
    underType: "arbeidstid",
    overType: "reisetid",
    kategori: "arbeidstid",
    grensepunktTreff: false,
  },
};

const reise = (fra: string, til: string, retning: "ut" | "retur"): DagsforslagManuellReise => ({
  id: `r-${retning}`,
  projectId: "p1",
  byggeplassId: null,
  lonnsartId: L_NORMAL,
  aktivitetId: "a1",
  timer: 0.07,
  fraTid: fra,
  tilTid: til,
  reiseSpor: SPOR,
  arbeidReiseRetning: retning,
});

const sum = (rader: { timer: number }[]) => Math.round(rader.reduce((a, r) => a + r.timer, 0) * 100) / 100;

describe("Bekreft dag — reise under terskel inne i rammen", () => {
  it("🔴 tur: reise 07:00–07:04 merket «ut», arbeid 07:04–15:00, sum 7,5 t", () => {
    const f = beregnDagsforslag({ ...input(), retting: { manuellReise: [reise("07:00", "07:04", "ut")] } });
    const rader = f.datoer[0]!.rader;
    const r = rader.find((x) => x.arbeidReiseRetning === "ut")!;
    expect([r.fraTid, r.tilTid, r.erReise]).toEqual(["07:00", "07:04", false]);
    const arbeid = rader.filter((x) => x.arbeidReiseRetning == null);
    expect(arbeid.map((x) => x.fraTid).sort()[0]).toBe("07:04");
    expect(arbeid.map((x) => x.tilTid).sort().at(-1)).toBe("15:00");
    expect(sum(rader)).toBe(7.5);
  });

  it("🔴 retur: reise 14:56–15:00 merket «retur», arbeid 07:00–14:56, sum 7,5 t", () => {
    const f = beregnDagsforslag({ ...input(), retting: { manuellReise: [reise("14:56", "15:00", "retur")] } });
    const rader = f.datoer[0]!.rader;
    const r = rader.find((x) => x.arbeidReiseRetning === "retur")!;
    expect([r.fraTid, r.tilTid]).toEqual(["14:56", "15:00"]);
    const arbeid = rader.filter((x) => x.arbeidReiseRetning == null);
    expect(arbeid.map((x) => x.fraTid).sort()[0]).toBe("07:00");
    expect(arbeid.map((x) => x.tilTid).sort().at(-1)).toBe("14:56");
    expect(sum(rader)).toBe(7.5);
  });

  it("negativkontroll: reisetid-reise (erReise) står utenfor rammen, merket mangler", () => {
    const f = beregnDagsforslag({
      ...input(),
      retting: {
        manuellReise: [
          { ...reise("06:00", "07:00", "ut"), reiseSpor: { ...SPOR, erReise: true, reiseRetning: "ut", reiseRegel: { ...SPOR.reiseRegel, kategori: "reisetid" } }, arbeidReiseRetning: null, timer: 1 },
        ],
      },
    });
    const rader = f.datoer[0]!.rader;
    expect(rader.some((x) => x.arbeidReiseRetning != null)).toBe(false);
    expect(rader.filter((x) => !x.erReise).map((x) => x.fraTid).sort()[0]).toBe("07:00");
  });

  // FASIT Q2 (Kenneth 2026-12-08): «reise 07:00–07:04 som arbeidstid byttes til reisetid → den blir
  // stående 07:00–07:04, og jobben står på 07:04.» Byttet fryser tidene (tidRettet → festet i kjeden).
  it("🔴 Q2: byttet til reisetid står 07:00–07:04 (festet), jobben 07:04–15:00", () => {
    const r = {
      ...reise("07:00", "07:04", "ut"),
      reiseSpor: { ...SPOR, erReise: true, reiseRetning: "ut" as const, reiseRegel: { ...SPOR.reiseRegel, kategori: "reisetid" as const } },
      arbeidReiseRetning: null,
    };
    const f = beregnDagsforslag({
      ...input(),
      retting: {
        manuellReise: [r],
        perDato: { [DATO]: { reiseTid: { "manuell-r-ut": { fraTid: "07:00", tilTid: "07:04" } } } },
      },
    });
    const rader = f.datoer[0]!.rader;
    const reiseRad = rader.find((x) => x.erReise)!;
    expect([reiseRad.fraTid, reiseRad.tilTid]).toEqual(["07:00", "07:04"]);
    expect(rader.filter((x) => !x.erReise).map((x) => x.fraTid).sort()[0]).toBe("07:04");
  });
  // Kontrollør RETUR / simulator steg 1 (2026-12-08): «arbeidsraden sto igjen på 07:00–15:00 …
  // «Bekreft og lagre» ble blokkert med «Reisene overlapper …»». Rotårsak: arbeideren hadde rettet
  // Fra/Til (perDato.arbeidFra/arbeidTil) — rettet arbeid er fast punkt i kjeden og viket ikke.
  // Vakten går lagringsveien i Bekreft dag: forslag → `arbeidFraTil` → `lagreManuellReise` (kant)
  // → `beregnDagsforslag`.
  const lagreVeien = (r: DagsforslagManuellReise, retning: "ut" | "retur", perDato: Record<string, { arbeidFra?: string; arbeidTil?: string }>) => {
    const f0 = beregnDagsforslag({ ...input(), retting: { perDato } });
    const retting = lagreManuellReise(
      { perDato },
      { indeks: null, reise: r, tidRettet: false, dato: DATO, kant: { retning, arbeid: arbeidFraTil(f0.datoer[0]!) } },
    );
    return beregnDagsforslag({ ...input(), retting }).datoer[0]!;
  };
  const arbeidRader = (d: { rader: { arbeidReiseRetning?: string | null; erReise: boolean; fraTid: string | null; tilTid: string | null }[] }) =>
    d.rader.filter((x) => x.arbeidReiseRetning == null && !x.erReise);

  it("🔴 steg 1: rettet arbeid 07:00–15:00 + reise 07:00–07:05 «ut» → arbeid 07:05–15:00, ingen overlapp", () => {
    const d = lagreVeien(reise("07:00", "07:05", "ut"), "ut", { [DATO]: { arbeidFra: "07:00", arbeidTil: "15:00" } });
    expect(d.kjedeKonflikt ?? null).toBeNull();
    expect(arbeidRader(d).map((x) => x.fraTid).sort()[0]).toBe("07:05");
    expect(arbeidRader(d).map((x) => x.tilTid).sort().at(-1)).toBe("15:00");
  });

  it("🔴 steg 1 speil: rettet arbeid 07:00–15:00 + reise 14:55–15:00 «retur» → arbeid til 14:55", () => {
    const d = lagreVeien(reise("14:55", "15:00", "retur"), "retur", { [DATO]: { arbeidFra: "07:00", arbeidTil: "15:00" } });
    expect(d.kjedeKonflikt ?? null).toBeNull();
    expect(arbeidRader(d).map((x) => x.fraTid).sort()[0]).toBe("07:00");
    expect(arbeidRader(d).map((x) => x.tilTid).sort().at(-1)).toBe("14:55");
  });

  it("negativkontroll: rettet arbeid 07:10–15:10 og reise 07:00–07:05 (før jobben) → arbeid står", () => {
    const d = lagreVeien(reise("07:00", "07:05", "ut"), "ut", { [DATO]: { arbeidFra: "07:10", arbeidTil: "15:10" } });
    expect(d.kjedeKonflikt ?? null).toBeNull();
    expect(arbeidRader(d).map((x) => x.fraTid).sort()[0]).toBe("07:10");
    // ORDRE 2026-12-08: turen bruker 5 min av normen → 15:05–15:10 er overtid. Fiksturen har ingen
    // overtidsart, så linja står i «Velg lønnsart» (`linjerUtenLonnsart`) — kanten er 15:10 likevel.
    const tilTider = [...arbeidRader(d).map((x) => x.tilTid), ...(d.linjerUtenLonnsart ?? []).map((x) => x.tilTid)];
    expect(tilTider.sort().at(-1)).toBe("15:10");
    expect(d.linjerUtenLonnsart).toEqual([{ linje: "overtid", fraTid: "15:05", tilTid: "15:10", timer: 0.08 }]);
  });

  it("negativkontroll: uten kant (som før) sperrer kjeden med overlapp — rotårsaken", () => {
    const perDato = { [DATO]: { arbeidFra: "07:00", arbeidTil: "15:00" } };
    const retting = lagreManuellReise({ perDato }, { indeks: null, reise: reise("07:00", "07:05", "ut"), tidRettet: false, dato: DATO });
    expect(beregnDagsforslag({ ...input(), retting }).datoer[0]!.kjedeKonflikt).toBeTruthy();
  });
});

// RETUR 2 steg 1 (simulator 2026-12-08): «nytt prosjektkort 09.12, arbeid 07:00–15:00, «+ Reise» Til
// byggeplass 07:00–07:05 under terskel → arbeidsraden står 07:00–15:00 … sperrer med overlapp.»
// Rotårsak: firmaets tidsrunding (15 min) rundet jobbens flyttede kant 07:05 tilbake til 07:00.
// En kant som er flyttet mot reisen (merket «MotReise») rundes ikke — som når utReise berører kanten.
describe("Bekreft dag — reise under terskel med firmaets tidsrunding", () => {
  const rundet = (over: Partial<BeregnDagsforslagInput> = {}) =>
    input({ ...over, regel: { ...input().regel!, tidsrundingMinutter: 15 } as BeregnDagsforslagInput["regel"] });
  const beregn = (retting: Parameters<typeof lagreManuellReise>[0]) =>
    beregnDagsforslag({ ...rundet(), retting }).datoer[0]!;

  it("🔴 urettet arbeid + reise 07:00–07:05 «ut» → arbeid 07:05–15:00, ingen overlapp", () => {
    const d = beregn({ manuellReise: [reise("07:00", "07:05", "ut")] });
    expect(d.kjedeKonflikt ?? null).toBeNull();
    expect(arbeidRaderR(d).map((x) => x.fraTid).sort()[0]).toBe("07:05");
    expect(arbeidRaderR(d).map((x) => x.tilTid).sort().at(-1)).toBe("15:00");
  });

  it("🔴 retur 14:55–15:00 → arbeid til 14:55", () => {
    const d = beregn({ manuellReise: [reise("14:55", "15:00", "retur")] });
    expect(d.kjedeKonflikt ?? null).toBeNull();
    expect(arbeidRaderR(d).map((x) => x.tilTid).sort().at(-1)).toBe("14:55");
  });

  it("🔴 rettet arbeid 07:00–15:00 via lagringsveien (kant) → 07:05", () => {
    const perDato = { [DATO]: { arbeidFra: "07:00", arbeidTil: "15:00" } };
    const f0 = beregnDagsforslag({ ...rundet(), retting: { perDato } });
    const retting = lagreManuellReise(
      { perDato },
      { indeks: null, reise: reise("07:00", "07:05", "ut"), tidRettet: false, dato: DATO, kant: { retning: "ut", arbeid: arbeidFraTil(f0.datoer[0]!) } },
    );
    expect(retting.perDato?.[DATO]?.arbeidFraMotReise).toBe(true);
    const d = beregn(retting);
    expect(d.kjedeKonflikt ?? null).toBeNull();
    expect(arbeidRaderR(d).map((x) => x.fraTid).sort()[0]).toBe("07:05");
  });

  // RE-GATE 2 V1 (Kontrollør 2026-12-08): hjemturen lagret i Bekreft dag — «samme regel gjelder begge veier».
  it("🔴 rettet arbeid 07:00–15:00 + retur 14:55–15:00 via lagringsveien (kant) → arbeid til 14:55", () => {
    const perDato = { [DATO]: { arbeidFra: "07:00", arbeidTil: "15:00" } };
    const f0 = beregnDagsforslag({ ...rundet(), retting: { perDato } });
    const retting = lagreManuellReise(
      { perDato },
      { indeks: null, reise: reise("14:55", "15:00", "retur"), tidRettet: false, dato: DATO, kant: { retning: "retur", arbeid: arbeidFraTil(f0.datoer[0]!) } },
    );
    expect(retting.perDato?.[DATO]?.arbeidTilMotReise).toBe(true);
    const d = beregn(retting);
    expect(d.kjedeKonflikt ?? null).toBeNull();
    expect(arbeidRaderR(d).map((x) => x.tilTid).sort().at(-1)).toBe("14:55");
  });

  it("negativkontroll: arbeiderens egen Fra 07:05 (uten merke) rundes fortsatt til 07:00", () => {
    const d = beregn({ perDato: { [DATO]: { arbeidFra: "07:05", arbeidTil: "15:00" } } });
    expect(arbeidRaderR(d).map((x) => x.fraTid).sort()[0]).toBe("07:00");
  });

  it("🔴 arbeiderens retting av Fra tar bort merket (rettet tid rundes som før)", () => {
    const ny = rettDatoEndring({ arbeidFra: "07:05", arbeidFraMotReise: true, arbeidTil: "15:00", arbeidTilMotReise: true }, { arbeidFra: "07:20" });
    expect(ny.arbeidFraMotReise).toBeUndefined();
    expect(ny.arbeidTilMotReise).toBe(true);
    expect(ny.arbeidFra).toBe("07:20");
  });
});

const arbeidRaderR = (d: { rader: { arbeidReiseRetning?: string | null; erReise: boolean; fraTid: string | null; tilTid: string | null }[] }) =>
  d.rader.filter((x) => x.arbeidReiseRetning == null && !x.erReise);

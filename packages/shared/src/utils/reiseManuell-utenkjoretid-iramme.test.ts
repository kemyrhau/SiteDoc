import { describe, it, expect } from "vitest";
import { løsReiseKort } from "./reiseManuell";
import type { ReiseRegelsett } from "./reise";

// FASIT Kenneth 2026-12-07: «Reisen starter kl. 07:00: 07:00–07:04, arbeid 07:04–15:00. Sum 7,5 t,
// alt inne i rammen.» Orkestrator 2026-12-08: gjelder uavhengig av hvor kjøretiden kommer fra —
// også uten oppmøtested/kjøretid, der arbeideren skriver reisetiden selv (målt: Ola, lokaltest 11.12).
const minutter: ReiseRegelsett = {
  reiseTerskelEnhet: "minutter",
  reiseTerskelMin: 30,
  reiseTerskelM: null,
  reiseUnderTerskelType: "arbeidstid",
  reiseOverTerskelType: "reisetid",
};
const kort = (over: Partial<Parameters<typeof løsReiseKort>[0]> = {}) =>
  løsReiseKort({
    retning: "tur",
    oppmote: { kilde: "ikkeValgt" },
    dagStart: "07:00",
    dagSlutt: "15:00",
    byggeplassId: "bp",
    kjoretidFor: () => null,
    avstandFor: () => null,
    regel: minutter,
    grensepunkter: [],
    resolverLonnsartId: "reise",
    standardLonnsartId: "ordinaer",
    ...over,
  });

describe("løsReiseKort uten kjøretid — arbeidstid legges inne i rammen", () => {
  it("🔴 tur 4 min hengt på arbeidets start (06:56–07:00) → 07:00–07:04, naar iRamme, flyttet", () => {
    const r = kort({ startTid: "06:56", sluttTid: "07:00" });
    expect(r).toMatchObject({ fraTid: "07:00", tilTid: "07:04", naar: "iRamme", flyttetTilRamme: true, sperre: null });
    expect(r.timer).toBeCloseTo(4 / 60, 5);
    expect(r.klassifisering?.kategori).toBe("arbeidstid");
  });

  it("🔴 retur 4 min hengt på arbeidets slutt (15:00–15:04) → 14:56–15:00", () => {
    const r = kort({ retning: "retur", startTid: "15:00", sluttTid: "15:04" });
    expect(r).toMatchObject({ fraTid: "14:56", tilTid: "15:00", naar: "iRamme", flyttetTilRamme: true });
  });

  it("🔴 over terskel (40 min) som ble lagt inne i rammen (07:00–07:40) → før arbeidet 06:20–07:00", () => {
    const r = kort({ startTid: "07:00", sluttTid: "07:40" });
    expect(r).toMatchObject({ fraTid: "06:20", tilTid: "07:00", naar: "forArbeid", flyttetTilRamme: true });
    expect(r.klassifisering?.kategori).toBe("reisetid");
  });

  it("🔴 allerede inne i rammen (07:00–07:04) står, med naar iRamme og uten flytting", () => {
    const r = kort({ startTid: "07:00", sluttTid: "07:04" });
    expect(r).toMatchObject({ fraTid: "07:00", tilTid: "07:04", naar: "iRamme" });
    expect(r.flyttetTilRamme).toBeUndefined();
  });

  it("negativkontroll: tider som ikke henger på arbeidets kant står (06:30–06:50 arbeidstid)", () => {
    const r = kort({ startTid: "06:30", sluttTid: "06:50" });
    expect(r).toMatchObject({ fraTid: "06:30", tilTid: "06:50" });
    expect(r.flyttetTilRamme).toBeUndefined();
  });

  it("negativkontroll: «Føres som» reisetid holder turen før arbeidet (06:56–07:00)", () => {
    const r = kort({ startTid: "06:56", sluttTid: "07:00", kategoriValg: "reisetid" });
    expect(r).toMatchObject({ fraTid: "06:56", tilTid: "07:00", naar: "forArbeid" });
    expect(r.flyttetTilRamme).toBeUndefined();
  });

  it("🔴 lagret reise som åpnes igjen (fasteTider) flyttes ikke: 06:56–07:00 står", () => {
    const r = kort({ startTid: "06:56", sluttTid: "07:00", fasteTider: true });
    expect(r).toMatchObject({ fraTid: "06:56", tilTid: "07:00" });
    expect(r.flyttetTilRamme).toBeUndefined();
  });

  it("negativkontroll: uten skrevne tider er forslaget som før (Slutt = arbeidets start)", () => {
    expect(kort()).toMatchObject({ fraTid: null, tilTid: "07:00", timer: 0 });
  });
  it("negativkontroll: Slutt før Start (retur 17:30 → 17:00) flyttes ikke — sperren «Slutt før Start» står", () => {
    const r = kort({ retning: "retur", startTid: "15:00", sluttTid: "14:30" });
    expect(r.flyttetTilRamme).toBeUndefined();
    expect(r.fraTid).toBe("15:00");
    expect(r.tilTid).toBe("14:30");
  });
});

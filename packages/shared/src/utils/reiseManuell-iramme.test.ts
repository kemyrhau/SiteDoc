import { describe, it, expect } from "vitest";
import { løsReiseKort, løsOverforingKort } from "./reiseManuell";
import type { ReiseRegelsett } from "./reise";

// Kenneth 2026-12-08 (ordre «reise under terskel» + TILLEGG): «Reisen starter kl. 07:00:
// 07:00–07:04, arbeid 07:04–15:00. Sum 7,5 t, alt inne i rammen.» — «samme regel gjelder begge
// veier» (hjemturen 14:56–15:00).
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
    oppmote: { kilde: "fast", oppmotestedId: "kontor" },
    dagStart: "07:00",
    dagSlutt: "15:00",
    byggeplassId: "bp",
    kjoretidFor: () => 4,
    avstandFor: () => 3000,
    regel: minutter,
    grensepunkter: [],
    resolverLonnsartId: "reise",
    standardLonnsartId: "ordinaer",
    ...over,
  });

describe("løsReiseKort — under terskel legges reisen inne i rammen", () => {
  it("tur under terskel: 07:00–07:04 (starter ved dagens første arbeid)", () => {
    expect(kort()).toMatchObject({ fraTid: "07:00", tilTid: "07:04", sperre: null });
    expect(kort().klassifisering?.kategori).toBe("arbeidstid");
  });

  it("retur under terskel: 14:56–15:00 (slutter ved dagens siste arbeid)", () => {
    expect(kort({ retning: "retur" })).toMatchObject({ fraTid: "14:56", tilTid: "15:00", sperre: null });
  });

  it("negativkontroll: over terskel står før/etter arbeid som før", () => {
    expect(kort({ kjoretidFor: () => 45 })).toMatchObject({ fraTid: "06:15", tilTid: "07:00" });
    expect(kort({ kjoretidFor: () => 45, retning: "retur" })).toMatchObject({ fraTid: "15:00", tilTid: "15:45" });
  });

  it("plasseringen følger føringsmåten: reisetid utenfor rammen, arbeidstid inne i den", () => {
    expect(kort({ kategoriValg: "reisetid" })).toMatchObject({ fraTid: "06:56", tilTid: "07:00", naar: "forArbeid" });
    expect(kort({ kjoretidFor: () => 45, kategoriValg: "arbeidstid" })).toMatchObject({ fraTid: "07:00", tilTid: "07:45", naar: "iRamme" });
    expect(kort({ retning: "retur", kategoriValg: "reisetid" })).toMatchObject({ fraTid: "15:00", tilTid: "15:04" });
  });

  it("rettede tider står ved bytte (Q2-standard: en lagret reise flytter seg ikke)", () => {
    expect(kort({ startTid: "07:00", sluttTid: "07:04", kategoriValg: "reisetid" })).toMatchObject({ fraTid: "07:00", tilTid: "07:04" });
  });

  it("eksplisitt «naar» vinner over plasseringen inne i rammen", () => {
    expect(kort({ naar: "forArbeid" })).toMatchObject({ fraTid: "06:56", tilTid: "07:00" });
  });

  it("overføring under terskel beholder gammel plassering (før arbeid)", () => {
    const r = løsOverforingKort({
      overforing: { retning: "ut", fra: { type: "kontor", oppmotestedId: "a" }, til: { type: "kontor", oppmotestedId: "b" }, periodeId: null },
      oppmotestedId: "a",
      kjoretidMin: 4,
      avstandM: 3000,
      dagStart: "07:00",
      dagSlutt: "15:00",
      regel: minutter,
      grensepunkter: [],
      resolverLonnsartId: "reise",
      standardLonnsartId: "ordinaer",
    } as Parameters<typeof løsOverforingKort>[0]);
    expect(r).toMatchObject({ fraTid: "06:56", tilTid: "07:00" });
  });
});

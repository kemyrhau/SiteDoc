import { describe, it, expect } from "vitest";
import { løsReiseKort, type OppmoteResultat } from "@sitedoc/shared";
import { manuellReiseInput, reiseKortRad, TOMT_MANUELL_VALG, type ReiseKortManuellValg } from "./reiseKortManuell";
import { foresSomBytte, kantRetningFor, lokalKantFlytt, type LokalKantRad } from "./reiseArbeidstid";

/**
 * FASIT Q2 (Kenneth 2026-12-08, «Ja»): «Tidene står som de er når du bytter. Eksempel: reise
 * 07:00–07:04 som arbeidstid byttes til reisetid → den blir stående 07:00–07:04, og jobben står på
 * 07:04. Arbeideren retter selv om han vil.»
 */

const FAST: OppmoteResultat = { kilde: "fast", oppmotestedId: "o1" };

/** Som mobilens `useManuellReise` (4 min kjøretid → under terskel → arbeidstid). */
function kort(retning: "tur" | "retur", valg: ReiseKortManuellValg) {
  return løsReiseKort({
    retning,
    oppmote: FAST,
    dagStart: "07:00",
    dagSlutt: "15:00",
    byggeplassId: "b1",
    kjoretidFor: () => 4,
    avstandFor: () => 2000,
    regel: {
      reiseTerskelEnhet: "minutter",
      reiseTerskelMin: 30,
      reiseTerskelM: null,
      reiseUnderTerskelType: "arbeidstid",
      reiseOverTerskelType: "reisetid",
    },
    grensepunkter: [],
    resolverLonnsartId: "lr",
    standardLonnsartId: "l1",
    ...manuellReiseInput(FAST, valg),
    tillatUtenKjoretid: true,
  });
}

const jobb = (fra: string, til: string): LokalKantRad => ({
  id: "jobb",
  fraTid: fra,
  tilTid: til,
  erReise: false,
  arbeidReiseRetning: null,
  kortId: "k1",
  timer: 7.5,
});

/** Det kortet lagrer: raden + kantflytt (som `DagSeksjon.lagreReise`). */
function lagre(valg: ReiseKortManuellValg, retning: "tur" | "retur", radJobb: LokalKantRad) {
  const r = kort(retning, valg);
  const rad = reiseKortRad({ resultat: r, kontorKonflikt: false, aktivitetId: "a1" })!;
  const arbeidReiseRetning = rad.reiseSpor.erReise ? null : retning === "tur" ? "ut" : "retur";
  const kr = kantRetningFor({ arbeidReiseRetning, reiseSpor: rad.reiseSpor, retning });
  const kant = kr ? lokalKantFlytt({ reise: { fraTid: rad.fraTid, tilTid: rad.tilTid }, retning: kr, rader: [radJobb] }) : null;
  return { rad, kant };
}

describe("FASIT Q2 — tidene står når «Føres som» byttes", () => {
  it("🔴 Kenneths eksempel: 07:00–07:04 arbeidstid → Reisetid → erReise 07:00–07:04, jobben 07:04–15:00", () => {
    const vist = kort("tur", TOMT_MANUELL_VALG);
    expect([vist.fraTid, vist.tilTid, vist.klassifisering?.kategori]).toEqual(["07:00", "07:04", "arbeidstid"]);
    const valg = foresSomBytte(TOMT_MANUELL_VALG, vist, "reisetid");
    const { rad, kant } = lagre(valg, "tur", jobb("07:00", "15:00"));
    expect([rad.fraTid, rad.tilTid, rad.reiseSpor.erReise]).toEqual(["07:00", "07:04", true]);
    expect(kant?.flytt).toMatchObject({ radId: "jobb", kant: "start", tid: "07:04" });
  });

  it("🔴 hjemtur: 14:56–15:00 arbeidstid → Reisetid står, jobben slutter 14:56", () => {
    const vist = kort("retur", TOMT_MANUELL_VALG);
    expect([vist.fraTid, vist.tilTid]).toEqual(["14:56", "15:00"]);
    const { rad, kant } = lagre(foresSomBytte(TOMT_MANUELL_VALG, vist, "reisetid"), "retur", jobb("07:00", "15:00"));
    expect([rad.fraTid, rad.tilTid, rad.reiseSpor.erReise]).toEqual(["14:56", "15:00", true]);
    expect(kant?.flytt).toMatchObject({ kant: "slutt", tid: "14:56" });
  });

  it("🔴 andre veien: reisetid 06:56–07:00 → Arbeidstid står 06:56–07:00 (ingen ny plassering)", () => {
    const reisetid = foresSomBytte(TOMT_MANUELL_VALG, kort("tur", TOMT_MANUELL_VALG), "reisetid");
    const somReisetid = { ...reisetid, startTid: null, sluttTid: null };
    const vist = kort("tur", somReisetid);
    expect([vist.fraTid, vist.tilTid]).toEqual(["06:56", "07:00"]);
    const { rad } = lagre(foresSomBytte(somReisetid, vist, "arbeidstid"), "tur", jobb("07:00", "15:00"));
    expect([rad.fraTid, rad.tilTid, rad.reiseSpor.erReise]).toEqual(["06:56", "07:00", false]);
  });

  it("rettede tider røres ikke av byttet (feltrekka urørt)", () => {
    const rettet = { ...TOMT_MANUELL_VALG, startTid: "06:50", sluttTid: "07:02" };
    expect(foresSomBytte(rettet, { fraTid: "07:00", tilTid: "07:04" }, "reisetid")).toEqual({
      ...rettet,
      kategoriValg: "reisetid",
    });
  });

  it("negativkontroll: uten bytte gir reisetid-forslaget 06:56–07:00 som før, ingen kantflytt", () => {
    const { rad, kant } = lagre({ ...TOMT_MANUELL_VALG, kategoriValg: "reisetid" }, "tur", jobb("07:00", "15:00"));
    expect([rad.fraTid, rad.tilTid, rad.reiseSpor.erReise]).toEqual(["06:56", "07:00", true]);
    expect(kant).toBeNull();
  });
});

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";
import { løsReiseKort, type OppmoteResultat } from "@sitedoc/shared";
import { manuellReiseInput, reiseKortRad, TOMT_MANUELL_VALG, type ReiseKortManuellValg } from "./reiseKortManuell";
import { aapnesIReiseKort, arbeidReiseRetningFor, foresSomBytte, reiseKortStartFraRad } from "./reiseArbeidstid";

/**
 * Kontrollør RETUR / simulator steg 4 (2026-12-08): «en lagret reise (`er_reise=1`) åpner i «Rediger
 * timer-rad» (ikke reise-skjemaet), der finnes ingen «Føres som» … `er_reise=1`/`reise_retning='retur'`
 * ble stående». Lagret reise åpnes i reisevinduet (web pkt 17 / plan B4); byttet fryser tidene (Q2).
 */

const FAST: OppmoteResultat = { kilde: "fast", oppmotestedId: "o1" };

function kort(retning: "tur" | "retur", valg: ReiseKortManuellValg) {
  return løsReiseKort({
    retning,
    oppmote: FAST,
    dagStart: "07:15",
    dagSlutt: "15:15",
    byggeplassId: "b1",
    kjoretidFor: () => 5,
    avstandFor: () => 3500,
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

/** Lagret rad → reisevinduet (`start`) → «Føres som» byttes → det `ReiseKort.lagre` sender. */
function aapneByttLagre(
  lagret: Parameters<typeof reiseKortStartFraRad>[0],
  til: "reisetid" | "arbeidstid",
) {
  const start = reiseKortStartFraRad(lagret);
  const valg: ReiseKortManuellValg = {
    ...TOMT_MANUELL_VALG,
    startTid: start.startTid,
    sluttTid: start.sluttTid,
    kategoriValg: start.kategoriValg,
  };
  const vist = kort(start.retning, valg);
  const etter = kort(start.retning, foresSomBytte(valg, vist, til));
  const rad = reiseKortRad({ resultat: etter, kontorKonflikt: false, aktivitetId: "a1" })!;
  return {
    start,
    rad,
    arbeidReiseRetning: arbeidReiseRetningFor(rad.reiseSpor, { type: start.retning }),
  };
}

describe("lagret reise åpnes i reisevinduet med «Føres som»", () => {
  it("🔴 reisetid-rad (er_reise=1) og arbeidstid-reise åpnes i reisevinduet", () => {
    expect(aapnesIReiseKort({ erReise: true, arbeidReiseRetning: null })).toBe(true);
    expect(aapnesIReiseKort({ erReise: false, arbeidReiseRetning: "ut" })).toBe(true);
  });

  it("negativkontroll: overføring, attestert rad og vanlig arbeid går ikke til reisevinduet", () => {
    expect(aapnesIReiseKort({ erReise: true, reiseKilde: "overforing" })).toBe(false);
    expect(aapnesIReiseKort({ erReise: true, attestertStatus: "attestert" })).toBe(false);
    expect(aapnesIReiseKort({ erReise: false, arbeidReiseRetning: null })).toBe(false);
  });

  it("🔴 reisetid → arbeidstid (simulatorens rad 15:24–15:30 retur): erReise false, merket «retur», tidene står", () => {
    const { start, rad, arbeidReiseRetning } = aapneByttLagre(
      { erReise: true, reiseRetning: "retur", arbeidReiseRetning: null, fraTid: "15:24", tilTid: "15:30" },
      "arbeidstid",
    );
    expect([start.retning, start.kategoriValg]).toEqual(["retur", "reisetid"]);
    expect([rad.fraTid, rad.tilTid, rad.reiseSpor.erReise, arbeidReiseRetning]).toEqual(["15:24", "15:30", false, "retur"]);
  });

  it("🔴 arbeidstid → reisetid (merket «ut» 07:00–07:05): erReise true, merket borte, tidene står", () => {
    const { start, rad, arbeidReiseRetning } = aapneByttLagre(
      { erReise: false, arbeidReiseRetning: "ut", fraTid: "07:00", tilTid: "07:05" },
      "reisetid",
    );
    expect([start.retning, start.kategoriValg]).toEqual(["tur", "arbeidstid"]);
    expect([rad.fraTid, rad.tilTid, rad.reiseSpor.erReise, arbeidReiseRetning]).toEqual(["07:00", "07:05", true, null]);
  });

  it("negativkontroll: uten bytte blir reisetid-raden reisetid (ingen stille omføring)", () => {
    const { rad } = aapneByttLagre(
      { erReise: true, reiseRetning: "retur", arbeidReiseRetning: null, fraTid: "15:24", tilTid: "15:30" },
      "reisetid",
    );
    expect(rad.reiseSpor.erReise).toBe(true);
  });

  it("🔴 kobling: prosjektkortet åpner lagret reise i reisevinduet med «Del opp»/«Slett»", () => {
    const dag = readFileSync(join(__dirname, "prosjektkort/DagSeksjon.tsx"), "utf8");
    expect(dag).toContain("aapnesIReiseKort({ ...r, erReise: erReise(r) }) ? setRedigerReise(r)");
    expect(dag).toContain("start={reiseKortStartFraRad({ ...redigerReise, erReise: erReise(redigerReise) })}");
    expect(dag).toContain("onLagre={(l) => lagreReise(l, redigerReise)}");
    const kortKilde = readFileSync(join(__dirname, "ReiseKort.tsx"), "utf8");
    expect(kortKilde).toContain("{handlinger ? <RadHandlinger handlinger={handlinger} /> : null}");
  });
});

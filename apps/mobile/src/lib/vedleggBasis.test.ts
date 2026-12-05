import { describe, it, expect } from "vitest";
import { velgVedleggBasis, baseVedleggFor, lesVedleggBasis, vedleggBasisFra } from "./vedleggBasis";

/**
 * Slett bilde, Kontrollør-RETUR 2 (2026-12-05): telefonen med usynket offline-kladd skal sende
 * kladdens lagrede vedlegg-basis som `baseVedlegg` — ikke serverens nåværende vedlegg. Ellers slettes
 * et bilde P en annen la til mens telefonen var offline (serveren sletter `baseVedlegg ∖ etter`).
 */

const bilde = (id: string) => ({ id, type: "bilde", url: `/uploads/${id}.jpg`, filnavn: `${id}.jpg` });
const felt = (...ider: string[]) => ({ verdi: null, kommentar: "", vedlegg: ider.map(bilde) });

// Serveren har A og P i feltet (P lagt til av en annen mens telefonen var offline).
const server = { f: felt("A", "P") };
// Telefonens usynkede kladd kjenner bare A (skrevet før P fantes).
const kladd = { f: felt("A") };

/** Init + send: det `baseVedlegg` telefonen sender for feltet etter init. */
function sendtBase(args: Parameters<typeof velgVedleggBasis>[0]) {
  return baseVedleggFor(["f"], velgVedleggBasis(args)).f;
}

describe("vedlegg-basis ved init med usynket kladd", () => {
  it("server med P, kladd uten P, lagret basis → P står ikke i baseVedlegg", () => {
    const base = sendtBase({ server, kladd, lagret: { f: ["A"] } });
    expect(base).toEqual(["A"]);
    expect(base).not.toContain("P");
  });

  it("kladd uten lagret basis (fra før kolonnen) → kladdens egne id-er, P står ikke i", () => {
    const base = sendtBase({ server, kladd, lagret: null });
    expect(base).toEqual(["A"]);
    expect(base).not.toContain("P");
  });

  it("negativkontroll: basis = serverens vedlegg (gammel atferd) gir P i baseVedlegg", () => {
    // Det hookene gjorde før: basisRef = serverBasis også når kladden brukes.
    const gammel = baseVedleggFor(["f"], vedleggBasisFra(server)).f;
    expect(gammel).toContain("P");
  });

  it("bruker sletter A offline: A står i den lagrede basisen og kan slettes", () => {
    const base = sendtBase({ server, kladd: { f: felt() }, lagret: { f: ["A"] } });
    expect(base).toEqual(["A"]);
  });

  it("felt den lagrede basisen mangler, får kladdens id-er", () => {
    const v = velgVedleggBasis({ server, kladd: { f: felt("A"), g: felt("B") }, lagret: { f: ["A"] } });
    expect(v).toEqual({ f: ["A"], g: ["B"] });
  });

  it("tabellcelle: id-ene i radene telles med, P i en celle på serveren står ikke i basisen", () => {
    const rad = (...ider: string[]) => ({ verdi: [{ c1: felt(...ider) }], kommentar: "", vedlegg: [] });
    const base = baseVedleggFor(
      ["t"],
      velgVedleggBasis({ server: { t: rad("A", "P") }, kladd: { t: rad("A") }, lagret: null }),
    ).t;
    expect(base).toEqual(["A"]);
  });

  it("uten kladd: serverens vedlegg (synket telefon)", () => {
    expect(sendtBase({ server, kladd: null, lagret: { f: ["X"] } })).toEqual(["A", "P"]);
  });

  it("ukjent felt gir tom liste — serveren sletter da ingenting der", () => {
    expect(baseVedleggFor(["z"], {})).toEqual({ z: [] });
  });
});

describe("lesVedleggBasis", () => {
  it("leser JSON, avviser søppel", () => {
    expect(lesVedleggBasis('{"f":["A",1,"B"]}')).toEqual({ f: ["A", "B"] });
    expect(lesVedleggBasis(null)).toBeNull();
    expect(lesVedleggBasis("ikke json")).toBeNull();
    expect(lesVedleggBasis("[1]")).toBeNull();
  });
});

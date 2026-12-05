import { describe, it, expect } from "vitest";
import { velgVedleggBasis, baseVedleggFor, lesVedleggBasis, skrivVedleggBasis, vedleggBasisFra, leggTilKjentVedlegg, kjentVedleggIKladd } from "./vedleggBasis";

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
  return baseVedleggFor(["f"], velgVedleggBasis(args).ider).f;
}

describe("vedlegg-basis ved init med usynket kladd", () => {
  it("server med P, kladd uten P, lagret basis → P står ikke i baseVedlegg", () => {
    const base = sendtBase({ server, kladd, lagret: { ider: { f: ["A"] }, urler: {} } });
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
    const base = sendtBase({ server, kladd: { f: felt() }, lagret: { ider: { f: ["A"] }, urler: {} } });
    expect(base).toEqual(["A"]);
  });

  it("felt den lagrede basisen mangler, får kladdens id-er", () => {
    const v = velgVedleggBasis({ server, kladd: { f: felt("A"), g: felt("B") }, lagret: { ider: { f: ["A"] }, urler: {} } });
    expect(v.ider).toEqual({ f: ["A"], g: ["B"] });
  });

  it("tabellcelle: id-ene i radene telles med, P i en celle på serveren står ikke i basisen", () => {
    const rad = (...ider: string[]) => ({ verdi: [{ c1: felt(...ider) }], kommentar: "", vedlegg: [] });
    const base = baseVedleggFor(
      ["t"],
      velgVedleggBasis({ server: { t: rad("A", "P") }, kladd: { t: rad("A") }, lagret: null }).ider,
    ).t;
    expect(base).toEqual(["A"]);
  });

  it("uten kladd: serverens vedlegg (synket telefon)", () => {
    expect(sendtBase({ server, kladd: null, lagret: { ider: { f: ["X"] }, urler: {} } })).toEqual(["A", "P"]);
  });

  it("ukjent felt gir tom liste — serveren sletter da ingenting der", () => {
    expect(baseVedleggFor(["z"], {})).toEqual({ z: [] });
  });
});

describe("url-basis (rydd pil-kopi)", () => {
  // Telefonen kjente A med url U1 (forrige annotering); serveren har nå U2 fra en annen.
  const medUrl = (url: string) => ({ verdi: null, kommentar: "", vedlegg: [{ id: "A", url }] });
  it("usynket kladd: den lagrede url-en vinner over kladdens og serverens", () => {
    const v = velgVedleggBasis({
      server: { f: medUrl("/uploads/U2.jpg") },
      kladd: { f: medUrl("file:///lokal.jpg") },
      lagret: { ider: { f: ["A"] }, urler: { A: "/uploads/U1.jpg" } },
    });
    expect(v.urler).toEqual({ A: "/uploads/U1.jpg" });
  });
  it("kladd uten lagret url: kladdens url (sendes selv → ryddes aldri), aldri serverens", () => {
    const v = velgVedleggBasis({ server: { f: medUrl("/uploads/U2.jpg") }, kladd: { f: medUrl("/uploads/U1.jpg") }, lagret: null });
    expect(v.urler).toEqual({ A: "/uploads/U1.jpg" });
  });
  it("negativkontroll: serverens url (gammel atferd) ville gitt en annens kopi", () => {
    expect(velgVedleggBasis({ server: { f: medUrl("/uploads/U2.jpg") }, kladd: null, lagret: null }).urler).toEqual({
      A: "/uploads/U2.jpg",
    });
  });
});

describe("lesVedleggBasis / skrivVedleggBasis", () => {
  it("format 2 rundtur", () => {
    const b = { ider: { f: ["A"] }, urler: { A: "/uploads/a.jpg" } };
    expect(lesVedleggBasis(skrivVedleggBasis(b))).toEqual(b);
  });
  it("format 1 (bare id-er, 3ca7873e) leses uten url-er, søppel avvises", () => {
    expect(lesVedleggBasis('{"f":["A",1,"B"]}')).toEqual({ ider: { f: ["A", "B"] }, urler: {} });
    expect(lesVedleggBasis(null)).toBeNull();
    expect(lesVedleggBasis("ikke json")).toBeNull();
    expect(lesVedleggBasis("[1]")).toBeNull();
  });
});

describe("kjent etter opplasting (runde 40 RETUR 2)", () => {
  const rad = { verdi: [{ _radId: "r1", felter: { barn: { verdi: null, kommentar: "", vedlegg: [{ id: "v1", url: "/uploads/privat/v1.jpg" }] } } }], kommentar: "", vedlegg: [] };
  const felt = { rep: rad, f: { verdi: null, kommentar: "", vedlegg: [] } };

  it("radbildet blir kjent i tabellfeltet som bærer det", () => {
    const b = { ider: { rep: [], f: [] }, urler: {} };
    expect(leggTilKjentVedlegg(b, felt, "v1")).toBe(true);
    expect(b.ider).toEqual({ rep: ["v1"], f: [] });
  });
  it("allerede kjent eller ikke i dokumentet → uendret", () => {
    const b = { ider: { rep: ["v1"] }, urler: {} };
    expect(leggTilKjentVedlegg(b, felt, "v1")).toBe(false);
    expect(leggTilKjentVedlegg(b, felt, "ukjent")).toBe(false);
    expect(b.ider).toEqual({ rep: ["v1"] });
  });
  it("kladden: lagret basis får id-en, url-ene beholdes", () => {
    const json = skrivVedleggBasis({ ider: { rep: [] }, urler: { x: "/uploads/privat/x.jpg" } });
    expect(lesVedleggBasis(kjentVedleggIKladd(json, felt, "v1"))).toEqual({ ider: { rep: ["v1"] }, urler: { x: "/uploads/privat/x.jpg" } });
  });
  it("kladd uten lagret basis eller uten endring → null (ingen skriving)", () => {
    expect(kjentVedleggIKladd(null, felt, "v1")).toBeNull();
    expect(kjentVedleggIKladd(skrivVedleggBasis({ ider: { rep: ["v1"] }, urler: {} }), felt, "v1")).toBeNull();
  });
});

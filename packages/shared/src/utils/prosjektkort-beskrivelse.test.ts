import { describe, expect, it } from "vitest";
import { beskrivelseKombinasjon, forendeBeskrivelse, jobbManglerBeskrivelse, jobberSomManglerBeskrivelse, radGirJobbBeskrivelse, type BeskrivelseRad } from "./prosjektkort";

/** Plan § 8.22 L2 «ikke ferdig»: én beskrivelse pr. jobb, reise/erstattet/fravær teller ikke. */
const rad = (o: Partial<BeskrivelseRad> = {}): BeskrivelseRad => ({
  id: "r1", kortId: "k1", projectId: "p1", erReise: false, attestertStatus: "pending", beskrivelse: null, ...o,
});

describe("jobbManglerBeskrivelse", () => {
  it("sann for tom og blank beskrivelse", () => {
    expect(jobbManglerBeskrivelse([rad()])).toBe(true);
    expect(jobbManglerBeskrivelse([rad({ beskrivelse: "" })])).toBe(true);
    expect(jobbManglerBeskrivelse([rad({ beskrivelse: "  \n " })])).toBe(true);
  });
  it("usann med tekst", () => {
    expect(jobbManglerBeskrivelse([rad({ beskrivelse: "Graving" })])).toBe(false);
  });
  it("én beskrivelse pr. jobb: overtidsraden uten tekst gjør ikke jobben uferdig", () => {
    expect(jobbManglerBeskrivelse([rad({ beskrivelse: "Graving" }), rad({ id: "r2" })])).toBe(false);
  });
  it("erstattede rader og fravær uten prosjekt teller ikke; reise teller bare i kort uten arbeid", () => {
    // O14 pkt 4 (R5): et kort med bare reise mangler beskrivelse til reisen har tekst.
    expect(jobbManglerBeskrivelse([rad({ erReise: true })])).toBe(true);
    expect(jobbManglerBeskrivelse([rad({ erReise: true, beskrivelse: "Kjøring til Narvik" })])).toBe(false);
    expect(jobbManglerBeskrivelse([rad({ erReise: true }), rad({ id: "r2", erReise: true, beskrivelse: "Hjem" })])).toBe(false);
    expect(jobbManglerBeskrivelse([rad({ erReise: true, attestertStatus: "erstattet" })])).toBe(false);
    expect(jobbManglerBeskrivelse([rad({ erReise: true, projectId: null })])).toBe(false);
    expect(jobbManglerBeskrivelse([rad({ attestertStatus: "erstattet" })])).toBe(false);
    expect(jobbManglerBeskrivelse([rad({ projectId: null })])).toBe(false);
    // Reisens tekst gjør ikke arbeidet ferdig.
    expect(jobbManglerBeskrivelse([rad(), rad({ id: "r2", erReise: true, beskrivelse: "Kjøring" })])).toBe(true);
  });
  it("jobb uten rader mangler ingenting", () => {
    expect(jobbManglerBeskrivelse([])).toBe(false);
  });
});

describe("jobberSomManglerBeskrivelse", () => {
  it("grupperer på kort-id i radenes rekkefølge; rad uten kort-id er egen jobb", () => {
    const rader = [
      // Ulike underprosjekt: k1 sin tekst gir ingen arv til de andre (R33-B).
      rad({ id: "a", kortId: "k2", externalCostObjectId: "u2" }),
      rad({ id: "b", kortId: "k1", beskrivelse: "Ferdig", externalCostObjectId: "u1" }),
      rad({ id: "c", kortId: null, externalCostObjectId: "u3" }),
      rad({ id: "d", kortId: "k2", beskrivelse: " ", externalCostObjectId: "u2" }),
      rad({ id: "e", kortId: "k3", erReise: true }),
    ];
    // O14 pkt 4 (R5): k3 har bare reise uten tekst — den mangler også.
    expect(jobberSomManglerBeskrivelse(rader)).toEqual(["k2", "rad:c", "k3"]);
  });
  it("tom når alle jobber har beskrivelse", () => {
    expect(jobberSomManglerBeskrivelse([rad({ beskrivelse: "x" })])).toEqual([]);
  });
});

describe("radGirJobbBeskrivelse (dialogens unntak — samme filter som sperren)", () => {
  it("arbeidsrad med tekst gir beskrivelse; blank gjør ikke", () => {
    expect(radGirJobbBeskrivelse(rad({ beskrivelse: "Graving" }))).toBe(true);
    expect(radGirJobbBeskrivelse(rad({ beskrivelse: "  " }))).toBe(false);
  });
  it("reise, erstattet og rad uten prosjekt gir ikke beskrivelse", () => {
    expect(radGirJobbBeskrivelse(rad({ beskrivelse: "x", erReise: true }))).toBe(false);
    expect(radGirJobbBeskrivelse(rad({ beskrivelse: "x", attestertStatus: "erstattet" }))).toBe(false);
    expect(radGirJobbBeskrivelse(rad({ beskrivelse: "x", projectId: null }))).toBe(false);
  });
});

/** R33-B (Kenneth 2026-12-03): «første beskrivelse er førende» — kravet gjelder pr. kombinasjon. */
describe("R33-B beskrivelse pr. kombinasjon", () => {
  const bp = { id: "bp1", projectId: "p1" };
  it("kort 2 i samme kombinasjon arver og mangler ikke", () => {
    const rader = [
      rad({ id: "a", kortId: "k1", beskrivelse: "Forskaling", externalCostObjectId: "u1", fraTid: "07:00" }),
      rad({ id: "b", kortId: "k2", externalCostObjectId: "u1", fraTid: "15:00" }),
    ];
    expect(jobberSomManglerBeskrivelse(rader)).toEqual([]);
  });
  it("nytt underprosjekt, ny byggeplass eller nytt prosjekt krever egen tekst", () => {
    const forste = rad({ id: "a", kortId: "k1", beskrivelse: "Forskaling", externalCostObjectId: "u1" });
    expect(jobberSomManglerBeskrivelse([forste, rad({ id: "b", kortId: "k2", externalCostObjectId: "u2" })])).toEqual(["k2"]);
    expect(jobberSomManglerBeskrivelse([forste, rad({ id: "b", kortId: "k2", externalCostObjectId: "u1", byggeplassId: "bp9" })])).toEqual(["k2"]);
    expect(jobberSomManglerBeskrivelse([forste, rad({ id: "b", kortId: "k2", projectId: "p2", externalCostObjectId: "u1" })])).toEqual(["k2"]);
  });
  it("effektiv byggeplass: rad uten byggeplass arver sedelens når den hører til prosjektet", () => {
    const rader = [
      rad({ id: "a", kortId: "k1", beskrivelse: "Graving", byggeplassId: "bp1" }),
      rad({ id: "b", kortId: "k2", byggeplassId: null }),
    ];
    expect(jobberSomManglerBeskrivelse(rader, bp)).toEqual([]);
    expect(jobberSomManglerBeskrivelse(rader, null)).toEqual(["k2"]);
  });
  it("reisens tekst gir ingen arv; kort med bare reise er uendret (O14 pkt 4)", () => {
    const rader = [
      rad({ id: "a", kortId: "k1", erReise: true, beskrivelse: "Kjøring" }),
      rad({ id: "b", kortId: "k2" }),
      rad({ id: "c", kortId: "k3", erReise: true }),
      rad({ id: "d", kortId: "k4", beskrivelse: "Graving" }),
    ];
    expect(jobberSomManglerBeskrivelse(rader)).toEqual(["k3"]);
  });
  it("erstattet rad med tekst gir ingen arv", () => {
    const rader = [
      rad({ id: "a", kortId: "k1", beskrivelse: "Gammel", attestertStatus: "erstattet" }),
      rad({ id: "b", kortId: "k2" }),
    ];
    expect(jobberSomManglerBeskrivelse(rader)).toEqual(["k2"]);
  });
  it("forendeBeskrivelse: tidligste arbeidsrad med tekst i kombinasjonen; rad uten klokkeslett sist", () => {
    const rader = [
      rad({ id: "a", beskrivelse: "Støp", fraTid: "15:00" }),
      rad({ id: "b", beskrivelse: "  Forskaling ", fraTid: "07:00" }),
      rad({ id: "c", beskrivelse: "Uten tid", fraTid: null }),
      rad({ id: "d", beskrivelse: "Annet", fraTid: "06:00", externalCostObjectId: "u2" }),
      rad({ id: "e", beskrivelse: "Reise", fraTid: "05:00", erReise: true }),
    ];
    const k = beskrivelseKombinasjon({ projectId: "p1" });
    expect(forendeBeskrivelse(rader, k)).toBe("Forskaling");
    expect(forendeBeskrivelse([rader[2]!], k)).toBe("Uten tid");
    expect(forendeBeskrivelse(rader, beskrivelseKombinasjon({ projectId: "p1", externalCostObjectId: "u2" }))).toBe("Annet");
    expect(forendeBeskrivelse(rader, beskrivelseKombinasjon({ projectId: "p9" }))).toBeNull();
    expect(forendeBeskrivelse(rader, null)).toBeNull();
  });
  it("beskrivelseKombinasjon: fravær uten prosjekt har ingen kombinasjon", () => {
    expect(beskrivelseKombinasjon({ projectId: null })).toBeNull();
    expect(beskrivelseKombinasjon({ projectId: "p1", byggeplassId: null }, bp)).toBe(
      beskrivelseKombinasjon({ projectId: "p1", byggeplassId: "bp1" }),
    );
  });
});

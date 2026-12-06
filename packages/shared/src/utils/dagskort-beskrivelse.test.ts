import { describe, expect, it } from "vitest";
import { dagskortRaderSomManglerBeskrivelse, type BeskrivelseRad } from "./prosjektkort";

/** Kenneth 2026-12-06 «krev beskrivelse» i dagskort-modus — telefonens regel for hele dagen. */
const rad = (o: Partial<BeskrivelseRad> = {}): BeskrivelseRad => ({
  id: "r1", kortId: null, projectId: "p1", erReise: false, attestertStatus: "pending", beskrivelse: null, fraTid: "07:00", ...o,
});
const ider = (r: BeskrivelseRad[], bp?: { id: string; projectId: string } | null) =>
  dagskortRaderSomManglerBeskrivelse(r, bp).map((x) => x.id);

describe("dagskortRaderSomManglerBeskrivelse", () => {
  it("🔴 arbeidsrad uten tekst mangler", () => {
    expect(ider([rad()])).toEqual(["r1"]);
  });
  it("negativkontroll: tekst på raden → ingenting mangler (også blank teller som tom)", () => {
    expect(ider([rad({ beskrivelse: "Graving" })])).toEqual([]);
    expect(ider([rad({ beskrivelse: "   " })])).toEqual(["r1"]);
  });
  it("🔴 én tekst pr. kombinasjon: de andre radene arver, også en tidligere rad", () => {
    expect(ider([rad({ id: "a", fraTid: "07:00" }), rad({ id: "b", fraTid: "11:00", beskrivelse: "Forskaling" })])).toEqual([]);
  });
  it("🔴 ny kombinasjon uten tekst mangler, den tidligste raden pekes ut", () => {
    const rader = [
      rad({ id: "a", beskrivelse: "Graving" }),
      rad({ id: "c", projectId: "p2", fraTid: "13:00" }),
      rad({ id: "b", projectId: "p2", fraTid: "11:00" }),
      rad({ id: "d", projectId: "p1", externalCostObjectId: "u1", fraTid: "15:00" }),
    ];
    expect(ider(rader)).toEqual(["b", "d"]);
  });
  it("🔴 reise krever aldri tekst (telefonens regel), heller ikke alene", () => {
    expect(ider([rad({ erReise: true })])).toEqual([]);
    // negativkontroll: samme rad uten reise-flagget mangler
    expect(ider([rad({ erReise: false })])).toEqual(["r1"]);
  });
  it("reisens tekst dekker ikke arbeidet", () => {
    expect(ider([rad({ id: "r", erReise: true, beskrivelse: "Kjøring" }), rad({ id: "a" })])).toEqual(["a"]);
  });
  it("fravær uten prosjekt og erstattede rader teller ikke", () => {
    expect(ider([rad({ projectId: null }), rad({ id: "e", attestertStatus: "erstattet" })])).toEqual([]);
    // erstattet rad med tekst dekker ikke kombinasjonen
    expect(ider([rad({ id: "e", attestertStatus: "erstattet", beskrivelse: "Gammel" }), rad({ id: "a" })])).toEqual(["a"]);
  });
  it("effektiv byggeplass: rad uten byggeplass = sedelens byggeplass i samme kombinasjon", () => {
    const bp = { id: "bp1", projectId: "p1" };
    expect(ider([rad({ id: "a", byggeplassId: "bp1", beskrivelse: "Graving" }), rad({ id: "b", byggeplassId: null })], bp)).toEqual([]);
    expect(ider([rad({ id: "a", byggeplassId: "bp2", beskrivelse: "Graving" }), rad({ id: "b", byggeplassId: null })], bp)).toEqual(["b"]);
  });
});

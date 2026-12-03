import { describe, it, expect } from "vitest";
import {
  arvIForslag,
  arvetKortBeskrivelse,
  beskrivelseSomLagres,
  medArvetBeskrivelse,
  forendeBeskrivelse,
  forsteJobbUtenBeskrivelse,
  kreverBeskrivelse,
  type BeskrivelseRadInfo,
  type LagretBeskrivelseRad,
} from "./beskrivelseRegel";

/** R33-T (Kenneth 2026-12-03, mobil-timeforing-plan § 3.3): én beskrivelse pr. arbeidsoppgave. */
const komb = { projectId: "p1", byggeplassId: "b1", ecoId: null };
const r = (id: string, over: Partial<BeskrivelseRadInfo> = {}): BeskrivelseRadInfo => ({
  id,
  ...komb,
  fraTid: null,
  beskrivelse: null,
  erReise: false,
  ...over,
});

describe("forendeBeskrivelse", () => {
  it("første tekst i kombinasjonen etter fra-tid er førende", () => {
    const rader = [r("b", { fraTid: "10:00", beskrivelse: "Senere" }), r("a", { fraTid: "07:00", beskrivelse: "Grøft" })];
    expect(forendeBeskrivelse(rader, komb)).toBe("Grøft");
  });
  it("annen byggeplass, annet underprosjekt eller reise teller ikke", () => {
    const rader = [
      r("a", { byggeplassId: "b2", beskrivelse: "Annen plass" }),
      r("b", { ecoId: "u1", beskrivelse: "Underprosjekt" }),
      r("c", { erReise: true, beskrivelse: "Reise" }),
    ];
    expect(forendeBeskrivelse(rader, komb)).toBeNull();
  });
  it("raden som redigeres teller ikke selv", () => {
    expect(forendeBeskrivelse([r("a", { beskrivelse: "Egen" })], komb, "a")).toBeNull();
  });
});

describe("kreverBeskrivelse", () => {
  const base = { tekst: "", erReise: false, forende: null, nyRad: true, kombinasjonEndret: false };
  it("første rad i ny kombinasjon uten tekst krever beskrivelse", () => {
    expect(kreverBeskrivelse(base)).toBe(true);
  });
  it("førende tekst finnes → valgfritt", () => {
    expect(kreverBeskrivelse({ ...base, forende: "Grøft" })).toBe(false);
  });
  it("bare tiden endres på lagret rad → ikke krav", () => {
    expect(kreverBeskrivelse({ ...base, nyRad: false })).toBe(false);
  });
  it("lagret rad flyttet til ny kombinasjon uten tekst → krav", () => {
    expect(kreverBeskrivelse({ ...base, nyRad: false, kombinasjonEndret: true })).toBe(true);
  });
  it("reise krever aldri", () => {
    expect(kreverBeskrivelse({ ...base, erReise: true })).toBe(false);
  });
});

describe("beskrivelseSomLagres", () => {
  it("egen tekst vinner, ellers arves førende", () => {
    expect(beskrivelseSomLagres(" Egen ", "Grøft")).toBe("Egen");
    expect(beskrivelseSomLagres("  ", "Grøft")).toBe("Grøft");
    expect(beskrivelseSomLagres("", null)).toBeNull();
  });
});

describe("forsteJobbUtenBeskrivelse (Send-sperren)", () => {
  const rad = (id: string, beskrivelse: string | null, erReise = false) => ({ id, beskrivelse, erReise });
  const kort: Record<string, string> = { a: "k1", b: "k1", c: "k2" };
  it("én tekst pr. kort er nok", () => {
    expect(forsteJobbUtenBeskrivelse([rad("a", "Grøft"), rad("b", null)], (id) => kort[id])).toBeNull();
  });
  it("kort uten tekst sperrer", () => {
    expect(forsteJobbUtenBeskrivelse([rad("a", "Grøft"), rad("c", null)], (id) => kort[id])?.id).toBe("c");
  });
  it("reise sperrer aldri", () => {
    expect(forsteJobbUtenBeskrivelse([rad("c", null, true)], (id) => kort[id])).toBeNull();
  });
});

/** RETUR R33-T (avvik 2): Bekreft dag arver førende tekst fra lagrede rader på datoen. */
describe("arvetKortBeskrivelse + medArvetBeskrivelse (Bekreft dag)", () => {
  const lagret = (id: string, over: Partial<LagretBeskrivelseRad> = {}): LagretBeskrivelseRad => ({
    ...r(id),
    dato: "2026-12-03",
    ...over,
  });
  const kort = [{ nokkel: "k1", dato: "2026-12-03", projectId: "p1", byggeplassId: "b1" }];
  const ingenEco = () => null;

  it("lagret rad med tekst i samme kombinasjon samme dag gir arv", () => {
    const arv = arvetKortBeskrivelse(kort, [lagret("a", { fraTid: "07:00", beskrivelse: "Dv" })], ingenEco);
    expect(arv).toEqual({ k1: "Dv" });
  });
  it("annen dato, annen byggeplass, annet underprosjekt og reise gir ikke arv", () => {
    const lagrede = [
      lagret("a", { dato: "2026-12-02", beskrivelse: "I går" }),
      lagret("b", { byggeplassId: "b2", beskrivelse: "Annen" }),
      lagret("c", { ecoId: "e1", beskrivelse: "Under" }),
      lagret("d", { erReise: true, beskrivelse: "Reise" }),
    ];
    expect(arvetKortBeskrivelse(kort, lagrede, ingenEco)).toEqual({});
  });
  it("kortets underprosjekt må matche", () => {
    const lagrede = [lagret("a", { ecoId: "e1", beskrivelse: "Under" })];
    expect(arvetKortBeskrivelse(kort, lagrede, () => "e1")).toEqual({ k1: "Under" });
  });
  it("første tekst etter fra-tid er førende", () => {
    const lagrede = [
      lagret("a", { fraTid: "12:00", beskrivelse: "Senere" }),
      lagret("b", { fraTid: "07:00", beskrivelse: "Først" }),
    ];
    expect(arvetKortBeskrivelse(kort, lagrede, ingenEco)).toEqual({ k1: "Først" });
  });
  it("kortets egen tekst vinner; tomt kort får arv", () => {
    expect(medArvetBeskrivelse({ k1: "Egen", k2: "  " }, { k1: "Dv", k2: "Dv" })).toEqual({ k1: "Egen", k2: "Dv" });
    expect(medArvetBeskrivelse(undefined, { k1: "Dv" })).toEqual({ k1: "Dv" });
  });
});

/** R33-A (Kenneth 2026-12-03: «Ja, arv»): arv mellom kort i samme forslag. */
describe("arvIForslag", () => {
  const k = (nokkel: string, over: Partial<{ dato: string; projectId: string; byggeplassId: string | null }> = {}) => ({
    nokkel, dato: "2026-12-03", projectId: "p1", byggeplassId: "b1", ...over,
  });
  const ingenEco = () => null;
  it("kort 2 og 3 arver fra første kort med tekst", () => {
    expect(arvIForslag([k("a"), k("b"), k("c")], { a: "Dv" }, ingenEco)).toEqual({ b: "Dv", c: "Dv" });
  });
  it("tomt kort 1 arver ikke fra kort 2; kort 3 arver fra kort 2", () => {
    expect(arvIForslag([k("a"), k("b"), k("c")], { b: "Grøft" }, ingenEco)).toEqual({ c: "Grøft" });
  });
  it("annen kombinasjon (byggeplass, underprosjekt, prosjekt, dato) arver ikke", () => {
    const kort = [k("a"), k("b", { byggeplassId: "b2" }), k("c", { projectId: "p2" }), k("d", { dato: "2026-12-04" }), k("e")];
    expect(arvIForslag(kort, { a: "Dv" }, (n) => (n === "e" ? "eco-1" : null))).toEqual({});
  });
  it("egen tekst er ikke arv; blank teller som tom", () => {
    expect(arvIForslag([k("a"), k("b")], { a: "Dv", b: "Egen" }, ingenEco)).toEqual({});
    expect(arvIForslag([k("a"), k("b")], { a: "  ", b: "" }, ingenEco)).toEqual({});
  });
});

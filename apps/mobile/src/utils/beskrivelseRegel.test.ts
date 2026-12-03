import { describe, it, expect } from "vitest";
import {
  beskrivelseSomLagres,
  forendeBeskrivelse,
  forsteJobbUtenBeskrivelse,
  kreverBeskrivelse,
  type BeskrivelseRadInfo,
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

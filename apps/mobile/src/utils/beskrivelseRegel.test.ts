import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";
import {
  arvIForslag,
  arvetKortBeskrivelse,
  beskrivelseSomLagres,
  medArvetBeskrivelse,
  forendeForValg,
  forsteJobbUtenBeskrivelse,
  jobberUtenBeskrivelse,
  kombinasjonEndret,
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
  attestertStatus: null,
  ...over,
});

describe("forendeForValg (shared forendeBeskrivelse)", () => {
  it("første tekst i kombinasjonen etter fra-tid er førende", () => {
    const rader = [r("b", { fraTid: "10:00", beskrivelse: "Senere" }), r("a", { fraTid: "07:00", beskrivelse: "Grøft" })];
    expect(forendeForValg(rader, komb)).toBe("Grøft");
  });
  it("annen byggeplass, annet underprosjekt eller reise teller ikke", () => {
    const rader = [
      r("a", { byggeplassId: "b2", beskrivelse: "Annen plass" }),
      r("b", { ecoId: "u1", beskrivelse: "Underprosjekt" }),
      r("c", { erReise: true, beskrivelse: "Reise" }),
    ];
    expect(forendeForValg(rader, komb)).toBeNull();
  });
  it("raden som redigeres teller ikke selv", () => {
    expect(forendeForValg([r("a", { beskrivelse: "Egen" })], komb, undefined, "a")).toBeNull();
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

/** R33-S svar («Ja, arv»): send-sperren følger R33-A — arv fra et tidligere kort i samme kombinasjon. */
describe("jobberUtenBeskrivelse — arv fra tidligere kort (R33-S)", () => {
  const rad = (id: string, fraTid: string | null, beskrivelse: string | null) => ({ id, fraTid, beskrivelse, erReise: false });
  // To kort-id-er (k1, k2) i samme kombinasjon K; k3 i en annen kombinasjon.
  const kort: Record<string, string> = { a: "k1", b: "k2", c: "k3" };
  const komb: Record<string, string> = { a: "K", b: "K", c: "L" };
  const jobb = (id: string) => kort[id];
  const kombinasjon = (id: string) => komb[id] ?? null;

  it("kort 2 i samme kombinasjon uten tekst sperres ikke", () => {
    const rader = [rad("a", "07:00", "Grøft"), rad("b", "12:00", null)];
    expect(forsteJobbUtenBeskrivelse(rader, jobb, kombinasjon)).toBeNull();
    expect(jobberUtenBeskrivelse(rader, jobb, kombinasjon).size).toBe(0);
  });
  it("negativkontroll: tomt kort 1 sperres fortsatt; kort 2 har egen tekst", () => {
    const rader = [rad("a", "07:00", null), rad("b", "12:00", "Grøft")];
    expect(forsteJobbUtenBeskrivelse(rader, jobb, kombinasjon)?.id).toBe("a");
  });
  it("annen kombinasjon arver ikke", () => {
    expect(forsteJobbUtenBeskrivelse([rad("a", "07:00", "Grøft"), rad("c", "12:00", null)], jobb, kombinasjon)?.id).toBe("c");
  });
  it("samme starttid eller tekst uten klokkeslett er ikke «tidligere»", () => {
    expect(forsteJobbUtenBeskrivelse([rad("a", "07:00", "Grøft"), rad("b", "07:00", null)], jobb, kombinasjon)?.id).toBe("b");
    expect(forsteJobbUtenBeskrivelse([rad("a", null, "Grøft"), rad("b", "12:00", null)], jobb, kombinasjon)?.id).toBe("b");
  });
  it("uten kombinasjon: som før, pr. kort", () => {
    expect(forsteJobbUtenBeskrivelse([rad("a", "07:00", "Grøft"), rad("b", "12:00", null)], jobb)?.id).toBe("b");
  });
});

/**
 * R33-S (Kontrollør, gate R33-B): telefonen bruker shared-kombinasjonen — effektiv byggeplass
 * (radens, ellers sedelens når den hører til radens prosjekt), som serverens sperre.
 */
describe("R33-S — effektiv byggeplass (shared)", () => {
  const sedel = { id: "b1", projectId: "p1" };
  const arvet = r("a", { byggeplassId: null, fraTid: "07:00", beskrivelse: "Grøft" });
  const nyRad = { projectId: "p1", byggeplassId: "b1", ecoId: null };

  it("rå byggeplass ulik (null ↔ sedelens b1), effektiv lik: førende tekst finnes, ingen sperre", () => {
    const forende = forendeForValg([arvet], nyRad, sedel);
    expect(forende).toBe("Grøft");
    expect(kreverBeskrivelse({ tekst: "", erReise: false, forende, nyRad: true, kombinasjonEndret: false })).toBe(false);
    // Motsatt vei: lagret rad med sedelens byggeplass, ny rad arver sedelens (null).
    expect(forendeForValg([r("x", { byggeplassId: "b1", beskrivelse: "Dv" })], { ...nyRad, byggeplassId: null }, sedel)).toBe("Dv");
  });
  it("negativkontroll: ulik effektiv byggeplass gir sperre", () => {
    const forende = forendeForValg([arvet], { ...nyRad, byggeplassId: "b2" }, sedel);
    expect(forende).toBeNull();
    expect(kreverBeskrivelse({ tekst: "", erReise: false, forende, nyRad: true, kombinasjonEndret: false })).toBe(true);
  });
  it("sedelens byggeplass gjelder bare sedelens prosjekt: p2 uten byggeplass ≠ p2 på b1", () => {
    const p2 = r("c", { projectId: "p2", byggeplassId: null, beskrivelse: "Annet prosjekt" });
    expect(forendeForValg([p2], { projectId: "p2", byggeplassId: null, ecoId: null }, sedel)).toBe("Annet prosjekt");
    expect(forendeForValg([p2], { projectId: "p2", byggeplassId: "b1", ecoId: null }, sedel)).toBeNull();
  });
  it("erstattet rad teller ikke (som serveren)", () => {
    expect(forendeForValg([r("e", { beskrivelse: "Gammel", attestertStatus: "erstattet" })], komb)).toBeNull();
  });
  it("kombinasjonEndret: null ↔ sedelens byggeplass er ingen endring; annen byggeplass er", () => {
    expect(kombinasjonEndret({ ...nyRad, byggeplassId: null }, nyRad, sedel)).toBe(false);
    expect(kombinasjonEndret(nyRad, { ...nyRad, byggeplassId: "b2" }, sedel)).toBe(true);
    expect(kombinasjonEndret(nyRad, { ...nyRad, ecoId: "u1" }, sedel)).toBe(true);
  });
});

describe("R33-S — kildevakt: ingen lokal kopi av kombinasjonen", () => {
  const les = (rel: string) =>
    readFileSync(join(__dirname, rel), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  it("beskrivelseRegel henter kombinasjon og førende tekst fra shared", () => {
    const kilde = les("beskrivelseRegel.ts");
    expect(kilde).toMatch(/beskrivelseKombinasjon,\s*forendeBeskrivelse as delForende,[\s\S]*?from "@sitedoc\/shared"/);
    expect(kilde).not.toMatch(/a\.byggeplassId \?\? null\) === \(b\.byggeplassId/);
  });
  it("raddialogen sender sedelens byggeplass til regelen (førende tekst og endret kombinasjon)", () => {
    const kilde = les("../components/timer-detalj/TimerSeksjon.tsx");
    expect(kilde).toMatch(/\{ projectId: valgtProjectId, byggeplassId: valgtByggeplassId, ecoId: valgtEcoId \},\s*sedelByggeplass,\s*eksisterendeRad\?\.id,/);
    expect(kilde).toMatch(/kombinasjonEndret\([\s\S]*?\{ projectId: valgtProjectId, byggeplassId: valgtByggeplassId, ecoId: valgtEcoId \},\s*sedelByggeplass,\s*\)/);
    expect(kilde).not.toContain("kortLaas.byggeplassId : null)");
  });
  it("RETUR R33-S (S6): sedelByggeplass utledes fra sedelens byggeplass (aldri fast null)", () => {
    const kilde = les("../components/timer-detalj/TimerSeksjon.tsx");
    expect(kilde).toMatch(
      /const sedelByggeplass = useMemo\(\(\) => \{\s*const bp = hentSedelByggeplass\(sedelByggeplassId\);\s*return bp && sedelByggeplassId \? \{ id: sedelByggeplassId, projectId: bp\.projectId \} : null;\s*\}, \[sedelByggeplassId\]\);/,
    );
    // Det vakten verner: sedel på b1, rad 1 uten byggeplass med tekst, ny rad på b1 → førende
    // tekst, ingen sperre. Uten sedelens byggeplass (null) forsvinner arven og sperren slår inn.
    const rad1 = r("a", { byggeplassId: null, fraTid: "07:00", beskrivelse: "Grøft" });
    const valg = { projectId: "p1", byggeplassId: "b1", ecoId: null };
    expect(forendeForValg([rad1], valg, { id: "b1", projectId: "p1" })).toBe("Grøft");
    expect(forendeForValg([rad1], valg, null)).toBeNull();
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

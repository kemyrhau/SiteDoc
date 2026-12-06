/**
 * VAKTTEST runde 45 (Kenneth 2026-12-06 «beskrivelse skal fylles ut» / «dersom vi har begrensede
 * valg på et timekort, da må vi forklare hva som mangler»): et kort med bare reise uten tekst.
 * Serverens synk avviser dagen (`kontrollerSending`); telefonen sier fra med lenken under «Send»,
 * «Send» åpner reisen, og reisens felt er påkrevd med markøren i feltet.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { reiserUtenBeskrivelse } from "../../../utils/beskrivelseRegel";

const les = (f: string) => readFileSync(resolve(__dirname, f), "utf8");

describe("reiserUtenBeskrivelse — samme gruppering som serveren (kort-id)", () => {
  const rad = (id: string, o: Partial<{ kortId: string | null; erReise: boolean; beskrivelse: string | null; fraTid: string; projectId: string | null }> = {}) => ({
    id,
    kortId: "k1",
    projectId: "p1",
    erReise: true,
    attestertStatus: "pending",
    beskrivelse: null,
    fraTid: "16:00",
    ...o,
  });
  it("kort med bare reise uten tekst → kortets første reise", () => {
    expect(reiserUtenBeskrivelse([rad("r2", { fraTid: "17:00" }), rad("r1", { fraTid: "15:00" })]).map((r) => r.id)).toEqual(["r1"]);
  });
  it("reise uten kort-id står alene (serverens `rad:<id>`)", () => {
    expect(reiserUtenBeskrivelse([rad("r1", { kortId: null })]).map((r) => r.id)).toEqual(["r1"]);
  });
  it("negativkontroll: en reise i kortet har tekst → ingenting", () => {
    expect(reiserUtenBeskrivelse([rad("r1"), rad("r2", { beskrivelse: "Kjørte til verkstedet" })])).toEqual([]);
  });
  it("negativkontroll: kortet har arbeid → reisen krever aldri tekst", () => {
    expect(reiserUtenBeskrivelse([rad("a1", { erReise: false }), rad("r1")])).toEqual([]);
  });
  it("negativkontroll: reise uten prosjekt (fravær) → ingenting", () => {
    expect(reiserUtenBeskrivelse([rad("r1", { projectId: null })])).toEqual([]);
  });
});

describe("koblingen: lenke → «Dagen» → reisens vindu med påkrevd felt", () => {
  const oversikt = les("ProsjektkortDagsoversikt.tsx");
  const dag = les("DagSeksjon.tsx");
  const timer = les("../TimerSeksjon.tsx");
  const skjerm = readFileSync(resolve(__dirname, "../../../../app/timer/[id]/prosjektkort.tsx"), "utf8");
  it("dagsoversikten viser én lenke pr. reise og «Send» åpner reisen", () => {
    expect(oversikt).toContain('testID="fyll-inn-beskrivelse-reise"');
    expect(oversikt).toContain("onPress={() => onSkrivReiseBeskrivelse?.(rad.id)}");
    expect(oversikt).toContain("? onSkrivReiseBeskrivelse?.(reiseUtenTekst.id)");
  });
  // Kontrollør O4-delta vilkår (M3): lista kunne tømmes (`reiserUtenTekst.map` → `[].map`) uten rødt.
  const LENKELISTE =
    /\{redigerbar &&\s*reiserUtenTekst\.map\(\(rad\) => \(\s*<Pressable\s+key=\{rad\.id\}\s+testID="fyll-inn-beskrivelse-reise"\s+onPress=\{\(\) => onSkrivReiseBeskrivelse\?\.\(rad\.id\)\}/;
  const KILDE =
    /const reiserUtenTekst = redigerbar\s*\?\s*reiserUtenBeskrivelse\(timerRader\.map\(/;
  it("reiselenkene bygges av reisene uten tekst (én lenke pr. reise), regnet av den delte regelen", () => {
    expect(oversikt).toMatch(LENKELISTE);
    expect(oversikt).toMatch(KILDE);
  });
  it("negativkontroll: tom lenkeliste eller tom kilde → vakta feiler", () => {
    const tomListe = oversikt.replace("reiserUtenTekst.map((rad) => (", "[].map((rad) => (");
    expect(tomListe).not.toBe(oversikt);
    expect(tomListe).not.toMatch(LENKELISTE);
    const tomKilde = oversikt.replace(/const reiserUtenTekst = redigerbar\s*\?\s*reiserUtenBeskrivelse\(/, "const reiserUtenTekst = redigerbar ? [] && (");
    expect(tomKilde).not.toBe(oversikt);
    expect(tomKilde).not.toMatch(KILDE);
  });
  it("skjermen sender lenken videre til «Dagen»", () => {
    expect(skjerm).toContain("aapneReise={aapneReise}");
    expect(skjerm).toContain("onSkrivReiseBeskrivelse={(radId) => setAapneReise({ radId, n: Date.now() })}");
  });
  it("«Dagen» åpner reisen med fokus, og feltet er påkrevd for reisen som bærer kortets tekst", () => {
    expect(dag).toContain("if (rad) setReiseModal({ rad, fokus: true });");
    expect(dag).toContain("fokusBeskrivelse={reiseModal.fokus === true}");
    expect(dag).toContain("reiseKreverTekst={reiserUtenTekst.some((r) => r.id === reiseModal.rad!.id)}");
  });
  it("radvinduet: reisekravet går inn i samme krav som stjerne, rød ramme og Lagre", () => {
    expect(timer).toMatch(/const reiseKravFor = \(tekst: string\) => reiseKreverTekst && erReiseFlagg && tekst\.trim\(\) === "";/);
    expect(timer).toContain("}) || reiseKravFor(tekst);");
    expect(timer).toMatch(/if \(reiseKravFor\(beskrivelse\)\) \{\s*setBeskrivelseFeil\(true\);\s*return;\s*\}/);
  });
});

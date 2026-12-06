import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * VAKTTEST 2026-12-06. Kenneth: «kost -> ingen timerad -> skal ikke være lov», «kurs er også en
 * timerad», og «ja» til: «Hvert tillegg står på en timerad. … På en kursdag står kost og losji på
 * kursraden eller på kursreisen, begge uten prosjekt. Sletter du raden, spør modalen hva som skal
 * skje med tillegget, slik den gjør for vare. Telefonen får samme regel.»
 */
const les = (f: string) => readFileSync(resolve(__dirname, f), "utf8");
const tillegg = les("TilleggSeksjon.tsx");
const timer = les("TimerSeksjon.tsx");
const gruppe = les("ProsjektGruppe.tsx");
const slett = les("slettTimeradMedTillegg.ts");
const bekreft = readFileSync(resolve(__dirname, "../../utils/dagsforslagAnvend.ts"), "utf8");
const skriv = readFileSync(resolve(__dirname, "../../services/tilleggUtleggSkriv.ts"), "utf8");

describe("tillegg krever timerad i dagskortet (telefon)", () => {
  it("vinduet krever en timerad i prosjektet; eldre tillegg uten timerad kan rettes", () => {
    expect(tillegg).toContain("const manglerTimerad = !!timerader && !!valgtProjectId && !valgtTimeradId && !gammelUtenTimerad;");
    expect(tillegg).toMatch(/if \(manglerTimerad\) \{\s*setFeil\(/);
    expect(tillegg).toContain('testID={`tillegg-timerad-${r.id}`}');
  });
  it("ny rad forvelger siste timerad og lagrer koblingen", () => {
    expect(tillegg).toContain("(prosjektTimerader[prosjektTimerader.length - 1]?.id ?? \"\")");
    expect(tillegg).toContain("timerader ? (valgtTimeradId || null) : undefined");
    expect(skriv).toContain("sheetTimerId: l.sheetTimerId ?? null,");
  });
  it("bare dagskortet sender timeradene (prosjektkortet er uendret)", () => {
    expect(gruppe).toContain("timerader={alleTimerRader}");
  });
  it("sletting av timerad med tillegg spør: Nei / Flytt tillegget først / Ja, slett", () => {
    expect(timer).toContain("sporSlettTimeradMedTillegg({ t, sheetId, radId, tillegg, onFlyttTillegg, onEndret });");
    expect(slett).toContain('t("timer.fjernTimerRad.flyttTillegg")');
    expect(slett).toContain('t("timer.fjernTimerRad.jaSlett")');
    expect(slett).toMatch(/radType: "tillegg"/);
    expect(gruppe).toContain("onFlyttTillegg={setFlyttTilleggId}");
  });
  it("losji uten prosjekt på kursreisen beholder koblingen i telefonens vindu og synk", () => {
    expect(tillegg).toContain("(!!r.utenProsjekt && !!r.erReise && r.id === lagretTimerad)");
    expect(tillegg).toMatch(/const lagretTimerad = eksisterendeRad\?\.sheetTimerId \?\? null;\s*const prosjektTimerader/);
  });
  it("Bekreft dag fører lønnstillegget mot en timerad i prosjektet", () => {
    expect(bekreft).toContain("const sheetTimerId = timeradFor(sheetId, l.projectId,");
  });
});

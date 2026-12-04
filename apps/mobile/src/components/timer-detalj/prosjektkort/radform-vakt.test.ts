import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect } from "vitest";

// Radform (godkjent plan «Dagsoversikt i radform», 2026-11-12). Mobil har
// ingen renderer — at skjermen bruker de rene funksjonene vaktes i kilden.

const her = dirname(fileURLToPath(import.meta.url));
const utenKommentarer = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
const OVERSIKT = utenKommentarer(readFileSync(join(her, "ProsjektkortDagsoversikt.tsx"), "utf-8"));

/** Innholdet i `{ … }` som starter ved `start` (klammeparentes-matching). */
function blokk(kilde: string, start: string): string {
  const i = kilde.indexOf(start);
  if (i < 0) return "";
  let dybde = 0;
  for (let j = i + start.length - 1; j < kilde.length; j++) {
    if (kilde[j] === "{") dybde++;
    else if (kilde[j] === "}" && --dybde === 0) return kilde.slice(i, j + 1);
  }
  return "";
}

/** M10: overtid-delen fra V21-forslaget må faktisk lagres som ny rad. */
function overtidDelLagres(kilde: string): boolean {
  const b = blokk(kilde, "onLeggTilOvertidDel={");
  return /\bleggTilTimerRad\(\s*db\(\)/.test(b) && !/\bvoid\s+leggTilTimerRad/.test(b);
}

describe("radform — kildevakter", () => {
  // Simulatorfunn 2026-12-04: «timerRad is not a function» — hjelperen ble kalt i
  // render før `const timerRad` var satt (TS ser ikke bruk inne i en tilbakekalling).
  const timerRadForDefinisjon = (kilde: string) => {
    const def = kilde.indexOf("const timerRad =");
    const forsteKall = kilde.search(/\btimerRad\(/);
    return def >= 0 && forsteKall >= 0 && forsteKall < def;
  };
  it("timerRad kalles ikke før den er definert i dagsoversikten", () => {
    expect(OVERSIKT).toContain("const timerRad =");
    expect(timerRadForDefinisjon(OVERSIKT)).toBe(false);
    const mutert = OVERSIKT.replace("const kortUtenTekst = jobberUtenBeskrivelse(", "const _x = timerRad(null);\n  const kortUtenTekst = jobberUtenBeskrivelse(");
    expect(mutert).not.toBe(OVERSIKT);
    expect(timerRadForDefinisjon(mutert)).toBe(true);
  });

  it("M10: onLeggTilOvertidDel kaller leggTilTimerRad, og dagsnormTimer sendes", () => {
    expect(overtidDelLagres(OVERSIKT)).toBe(true);
    expect(OVERSIKT).toContain("dagsnormTimer={normTimer}");
  });

  it("M10 negativkontroll: kallet byttet til void → vakta feiler", () => {
    const mutert = OVERSIKT.replace(
      /(onLeggTilOvertidDel=\{[\s\S]*?)leggTilTimerRad\(/,
      "$1void (",
    );
    expect(mutert).not.toBe(OVERSIKT);
    expect(overtidDelLagres(mutert)).toBe(false);
    expect(overtidDelLagres(OVERSIKT.replace("onLeggTilOvertidDel={", "onX={"))).toBe(false);
  });

  it("radene bygges av dagPaaKort (shared grupperPaaKort, F6); ingen gammel prosjekt-oppsummering", () => {
    expect(OVERSIKT).toMatch(/dagPaaKort\(\s*\{/);
    // ORDRE (27b): radboksen er erstattet av linja i prosjektkortet.
    expect(OVERSIKT).toContain("function kortLinje(");
    expect(OVERSIKT).toContain("function prosjektkort(");
    expect(OVERSIKT).not.toContain("linjer.overtid.map(");
  });

  it("vare-føring fra en rad kobler til raden; kortLaas står", () => {
    expect(OVERSIKT).toContain("sheetTimerId={vareRadId}");
    expect(OVERSIKT).toContain(
      "kortLaas={{ byggeplassId: vareByggeplassForKort(vareKort), ecoId: vareKort.ecoId }}",
    );
  });

  it("Send sperres og peker til raden som mangler beskrivelse", () => {
    // R33-T: én tekst pr. kort er nok — jobben er kortet.
    // «+ Beskrivelse» (2026-12-04): shared `jobberSomManglerBeskrivelse` med kortets valg + kortnøkkel.
    expect(OVERSIKT).toMatch(/jobberUtenBeskrivelse\(\s*dag\.rader\.map\([\s\S]{0,160}\(id\) => \{\s*const v = kortFor\.timer\.get\(id\);\s*return v \? \{ \.\.\.v, nokkel: kortNokkel\(v\) \} : undefined;/);
    expect(OVERSIKT).toContain("const utenTekst = kortUtenTekst.get(kortNokkel(valg)) ?? null;");
    // ORDRE (33) c2 (TF9, U11/F4): fraværskortet uten beskrivelse sperrer også — trykket åpner kortet.
    expect(OVERSIKT).toMatch(/manglerBeskrivelse\s*\?\s*aapneTimer\(kortFor\.timer\.get\(manglerBeskrivelse\.id\)!, manglerBeskrivelse\.id, true\)\s*:\s*fravaerManglerBeskrivelse\s*\?\s*setFravaerKort\(\{ nyLinje: false \}\)\s*:\s*normtakBrudd\s*\?\s*undefined\s*:\s*onSend\?\.\(\)/);
    expect(OVERSIKT).toMatch(/fravaerRader\.some\(\(r\) => !\(r\.beskrivelse \?\? ""\)\.trim\(\)\)/);
  });

  it("🔴 TF23 (ORDRE (33) c3, F9 = A): brudd på fravær med tak sperrer Send; brudd-linja har ett-trykks retting", () => {
    // SVAR (33) pkt 2 (U12): taket bruker datoens eksakte norm, ikke cachet fallback.
    expect(OVERSIKT).toMatch(/bruddForDag\(\{\s*dagsnorm: normtakTimer/);
    expect(OVERSIKT).toMatch(/disabled=\{normtakBrudd != null && !manglerBeskrivelse\}/);
    expect(OVERSIKT).toContain("byggNormtakBruddLinje(t, normtakBrudd.data, formaterTimer)");
    expect(OVERSIKT).toMatch(/onPress=\{rettNormtakBrudd\}/);
    expect(OVERSIKT).toContain('t("timer.normtak.slettFravaer")');
  });
});

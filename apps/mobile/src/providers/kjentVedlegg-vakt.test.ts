import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect } from "vitest";

// Slett før synk (runde 40 RETUR 2, 2026-12-05): når køen er ferdig med et bilde og skjermen er
// lukket, skriver køen bare SQLite. Da må kladdens basis (`basis_vedlegg`) også få id-en, ellers
// sender skjermen ved neste åpning `baseVedlegg` uten den og serveren sletter ingenting.
// Logikken er testet i lib/vedleggBasis.test.ts; skjermveien i hooks/slettFoerSynk-hook.test.ts.
const her = dirname(fileURLToPath(import.meta.url));
const utenKommentarer = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
const KO = utenKommentarer(readFileSync(join(her, "OpplastingsKoProvider.tsx"), "utf-8"));

const vakt = (k: string) =>
  /const ny = anvendOpplasting\(feltVerdier, vedleggId, serverUrl, opplasting\);[\s\S]{0,120}?const nyBasis = opplasting\?\.hendelse === "originalTapt" \? null : kjentVedleggIKladd\(rad\.basisVedlegg, ny, vedleggId\);\s*if \(endret \|\| nyBasis\) \{[\s\S]{0,200}?\.\.\.\(nyBasis \? \{ basisVedlegg: nyBasis \} : \{\}\),[\s\S]{0,120}?db\.update\(sjekklisteFeltdata\)\.set\(sett\)[\s\S]{0,120}?db\.update\(oppgaveFeltdata\)\.set\(sett\)/.test(k);

describe("køen gjør et opplastet bilde kjent i kladden", () => {
  it("oppdaterFeltdataVedlegg skriver basis_vedlegg for begge dokumenttyper", () => expect(vakt(KO)).toBe(true));
  it("negativkontroll", () => {
    const mutanter = [
      KO.replace("{ basisVedlegg: nyBasis }", "{}"),
      KO.replace("kjentVedleggIKladd(rad.basisVedlegg, ny, vedleggId)", "null"),
      KO.replace("db.update(oppgaveFeltdata).set(sett)", "db.update(oppgaveFeltdata).set({})"),
    ];
    for (const m of mutanter) {
      expect(m).not.toBe(KO);
      expect(vakt(m)).toBe(false);
    }
  });
});

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect } from "vitest";

// Slett bilde (Kontrollør-RETUR 1 og 2, 2026-12-05): telefonen sender vedlegg-id-ene den KJENTE pr.
// sendt felt (`baseVedlegg`) i samme synk-kall. Kilden er `vedleggBasisRef` — med usynket kladd den
// lagrede basisen fra SQLite (`basis_vedlegg`), ikke serverens nåværende vedlegg (`basisRef`).
// Logikken er testet i `lib/vedleggBasis.test.ts`; her vaktes at begge hookene bruker den.
const her = dirname(fileURLToPath(import.meta.url));
const utenKommentarer = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
const HOOKS = [
  { k: les("useSjekklisteSkjema.ts"), idn: "sjekklisteId" },
  { k: les("useOppgaveSkjema.ts"), idn: "oppgaveId" },
];
function les(f: string) {
  return utenKommentarer(readFileSync(join(her, f), "utf-8"));
}

const VAKTER: Array<{ navn: string; re: (idn: string) => RegExp; mutant: [RegExp, string] }> = [
  {
    navn: "sender baseVedlegg fra vedleggBasisRef",
    re: () =>
      /data: utenLokale,\s*base,\s*baseVedlegg: baseVedleggFor\(sendteIder, vedleggBasisRef\.current\.ider\),\s*baseVedleggUrl: byggBaseVedleggUrl\(baseVedleggFor\(sendteIder, vedleggBasisRef\.current\.ider\), vedleggBasisRef\.current\.urler\),\s*\}\);/,
    // Negativkontroll: basis = serverBasis (gammel atferd).
    mutant: [/baseVedlegg: baseVedleggFor\(sendteIder, vedleggBasisRef\.current\.ider\)/, "baseVedlegg: byggBaseVedlegg(sendteIder, (id) => basisRef.current[id])"],
  },
  {
    navn: "init: kladdens lagrede basis når kladden brukes",
    re: (idn) =>
      new RegExp(
        String.raw`const kladdBrukes = !!sqliteData && !sqliteSynkronisert;\s*vedleggBasisRef\.current = velgVedleggBasis\(\{\s*server: serverBasis,\s*kladd: kladdBrukes \? sqliteData : null,\s*lagret: kladdBrukes \? lesSQLiteVedleggBasis\(${idn}\) : null,\s*\}\);\s*if \(sqliteData && !sqliteSynkronisert\) \{`,
      ),
    mutant: [/kladd: kladdBrukes \? sqliteData : null/, "kladd: null"],
  },
  {
    navn: "kladden lagrer basisen",
    re: () => /const basisJson = skrivVedleggBasis\(basisVedlegg\);[\s\S]*?basisVedlegg: basisJson,[\s\S]*?basisVedlegg: basisJson,/,
    mutant: [/const basisJson = skrivVedleggBasis\(basisVedlegg\);/, "const basisJson = null;"],
  },
  {
    navn: "ventende skriving sender basisen med",
    re: (idn) =>
      new RegExp(
        String.raw`skrivTilSQLite\(${idn}, lagreUtvalg\(feltVerdierRef\.current, basisRef\.current, vedleggBasisRef\.current\.ider\)\.data, false, vedleggBasisRef\.current\);`,
      ),
    mutant: [/\.data, false, vedleggBasisRef\.current\);/, ".data, false, {});"],
  },
  {
    navn: "basisen avanseres etter vellykket sending",
    // Suksess-stien (med url-basisen etter); permanent-grenen flytter også `ider` (gate E), men ikke `urler`.
    re: () => /basisRef\.current\[id\] = data\[id\];\s*vedleggBasisRef\.current\.ider\[id\] = vedleggIder\(data\[id\]\);\s*Object\.assign\(vedleggBasisRef\.current\.urler/,
    mutant: [/vedleggBasisRef\.current\.ider\[id\] = vedleggIder\(data\[id\]\);/, ""],
  },
  {
    navn: "url-basisen avanseres etter vellykket sending",
    re: () => /vedleggBasisRef\.current\.ider\[id\] = vedleggIder\(data\[id\]\);\s*Object\.assign\(vedleggBasisRef\.current\.urler, vedleggUrler\(data\[id\]\)\);/,
    mutant: [/Object\.assign\(vedleggBasisRef\.current\.urler, vedleggUrler\(data\[id\]\)\);/, ""],
  },
  {
    navn: "sender baseVedleggUrl fra url-basisen",
    re: () => /baseVedleggUrl: byggBaseVedleggUrl\([^\n]*vedleggBasisRef\.current\.urler\),/,
    mutant: [/vedleggBasisRef\.current\.urler\),\n/, "{}),\n"],
  },
];

describe("telefon-hookene sender kladdens vedlegg-basis", () => {
  for (const v of VAKTER) {
    it(v.navn, () => {
      for (const { k, idn } of HOOKS) expect(k).toMatch(v.re(idn));
    });
    it(`negativkontroll: ${v.navn}`, () => {
      for (const { k, idn } of HOOKS) {
        const m = k.replace(v.mutant[0], v.mutant[1]);
        expect(m).not.toBe(k);
        expect(m).not.toMatch(v.re(idn));
      }
    });
  }
});

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect } from "vitest";

// Rydd pil-kopi på telefonen (orkestrator-ordre 2026-12-05): begge annoteringsveiene gir køen forrige
// kopi, køen lagrer den på raden (`forrige_url`, også arvet) og sender den med `settVedleggUrl`.
// Logikken er testet i lib/annoteringLagring.test.ts og utils/koDedup.test.ts; her vaktes koblingen.
const her = dirname(fileURLToPath(import.meta.url));
const utenKommentarer = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
const les = (f: string) => utenKommentarer(readFileSync(join(her, f), "utf-8"));
const FELT = les("../components/rapportobjekter/FeltDokumentasjon.tsx");
const KO = les("OpplastingsKoProvider.tsx");
const REG = les("../services/bildeRegistrering.ts");

const VAKTER: Array<{ navn: string; k: string; re: RegExp; mutant: [RegExp | string, string] }> = [
  {
    navn: "kamera-annotering gir forrige kopi",
    k: FELT,
    re: /const forrigeUrl = forrigeKopiUrl\(v, v \? erstattetVedlegg\(v, lokalSti, filnavn, felter\) : undefined\);[\s\S]*?beholdLokalSti,\s*forrigeUrl,\s*\}\);\s*\},\s*\[onErstattVedlegg/,
    mutant: ["const forrigeUrl = forrigeKopiUrl(v,", "const forrigeUrl = undefined && forrigeKopiUrl(v,"],
  },
  {
    navn: "annoteringsmodalen gir forrige kopi",
    k: FELT,
    re: /const forrigeUrl = forrigeKopiUrl\(valgtVedlegg, erstattetVedlegg\(valgtVedlegg, lokalSti, filnavn, felter\)\);[\s\S]*?beholdLokalSti,\s*forrigeUrl,\s*\}\);\s*settValgtVedleggId\(null\);/,
    mutant: [/beholdLokalSti,\s*forrigeUrl,\s*\}\);\s*settValgtVedleggId/, "beholdLokalSti,\n});\nsettValgtVedleggId"],
  },
  {
    navn: "køen arver og lagrer forrige kopi",
    k: KO,
    re: /forrigeUrl = arvForrigeUrl\(oppforing\.vedleggId, oppforing\.forrigeUrl, eksisterende\);[\s\S]*?db\.insert\(opplastingsKo\)[\s\S]*?forrigeUrl: forrigeUrl \?\? null,/,
    mutant: ["forrigeUrl: forrigeUrl ?? null,", "forrigeUrl: null,"],
  },
  {
    navn: "køen sender forrige kopi med patchen",
    k: KO,
    re: /patchVedleggUrl\(\{[^}]*url: resultat\.fileUrl,\s*filnavn: resultat\.fileName,\s*forrigeUrl: oppforing\.forrigeUrl \?\? undefined,\s*\}\)/,
    mutant: ["forrigeUrl: oppforing.forrigeUrl ?? undefined,", ""],
  },
  {
    navn: "patchen har forrigeUrl i kroppen",
    k: REG,
    re: /\.\.\.\(params\.forrigeUrl \? \{ forrigeUrl: params\.forrigeUrl \} : \{\}\),/,
    mutant: ["{ forrigeUrl: params.forrigeUrl }", "{}"],
  },
];

describe("telefonen sender forrige pil-kopi", () => {
  for (const v of VAKTER) {
    it(v.navn, () => expect(v.k).toMatch(v.re));
    it(`negativkontroll: ${v.navn}`, () => {
      const m = v.k.replace(v.mutant[0], v.mutant[1]);
      expect(m).not.toBe(v.k);
      expect(m).not.toMatch(v.re);
    });
  }
});

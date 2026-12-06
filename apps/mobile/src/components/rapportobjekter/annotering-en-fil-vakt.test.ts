import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect } from "vitest";

// A6 — én fil pr. annotert bilde (`docs/claude/annotering-ett-bilde-plan.md`): Ferdig uten JPEG
// lagrer bare laget på vedlegget — ingen fil skrives og ingenting legges i køen. Logikken er testet
// i lib/annoteringLagring.test.ts; her vaktes koblingen i flatene.
const her = dirname(fileURLToPath(import.meta.url));
const utenKommentarer = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
const les = (f: string) => utenKommentarer(readFileSync(join(her, f), "utf-8"));
const FELT = les("FeltDokumentasjon.tsx");
const KAMERA = les("../KameraModal.tsx");
const ANNOTERING = les("../BildeAnnotering.tsx");

const VAKTER: Array<{ navn: string; k: string; re: RegExp; mutant: [RegExp | string, string] }> = [
  {
    navn: "annoteringsmodalen: uten fil → ny modell, ingen kø, retur før JPEG-veien",
    k: FELT,
    re: /if \(!annotert\) \{\s*if \(valgtVedlegg && valgtVedleggId && onErstattVedlegg\) \{\s*const \{ url, felter \} = byggNyModellAnnotering\(valgtVedlegg, lag\);\s*onErstattVedlegg\(valgtVedleggId, url, valgtVedlegg\.filnavn, felter\);\s*\}\s*settValgtVedleggId\(null\);\s*return;\s*\}/,
    mutant: [/settValgtVedleggId\(null\);\s*return;\s*\}/, "settValgtVedleggId(null);\n}"],
  },
  {
    navn: "annoteringsmodalen ber om JPEG bare når trengerMobilJpeg",
    k: FELT,
    re: /medJpeg=\{valgtVedlegg \? trengerMobilJpeg\(valgtVedlegg\) : false\}/,
    mutant: ["trengerMobilJpeg(valgtVedlegg) : false", "true : true"],
  },
  {
    navn: "kamera: uten fil → ny modell, ingen kø",
    k: FELT,
    re: /if \(!annotertUri\) \{\s*if \(!v\) return;\s*const \{ url, felter \} = byggNyModellAnnotering\(v, lag\);\s*onErstattVedlegg\(vedleggId, url, v\.filnavn, felter\);\s*return;\s*\}/,
    mutant: [/onErstattVedlegg\(vedleggId, url, v\.filnavn, felter\);\s*return;/, "onErstattVedlegg(vedleggId, url, v.filnavn, felter);"],
  },
  {
    navn: "kameraets miniatyr beholder originalen uten ny fil",
    k: KAMERA,
    re: /uri: annotertUri \?\? b\.uri, annotert: true, lag/,
    mutant: ["uri: annotertUri ?? b.uri,", "uri: annotertUri as string,"],
  },
  {
    navn: "BildeAnnotering: lag uten dataUrl skriver ingen fil",
    k: ANNOTERING,
    re: /data\.type === "ferdig" && data\.lag && !data\.dataUrl\) \{\s*onFerdig\(data\.lag as AnnoteringsLag\);/,
    mutant: ["&& !data.dataUrl", "&& false"],
  },
  {
    navn: "BildeAnnotering sender medJpeg med lagre",
    k: ANNOTERING,
    re: /sendMelding\(\{ type: "lagre", medJpeg \}\)/,
    mutant: ['{ type: "lagre", medJpeg }', '{ type: "lagre", medJpeg: true }'],
  },
];

describe("A6: Ferdig lager ingen fil på telefonen", () => {
  for (const v of VAKTER) {
    it(v.navn, () => expect(v.k).toMatch(v.re));
    it(`negativkontroll: ${v.navn}`, () => {
      const m = v.k.replace(v.mutant[0], v.mutant[1]);
      expect(m).not.toBe(v.k);
      expect(m).not.toMatch(v.re);
    });
  }
});

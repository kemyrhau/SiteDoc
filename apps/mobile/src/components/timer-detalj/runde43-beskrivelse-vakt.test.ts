import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Runde 43 steg 5 (orkestrator 2026-12-06): send-sperren åpnet «Rediger timer-rad», men «Hva gjorde
 * du?» hadde ingen stjerne, ingen rød ramme og ingen melding før «Lagre» ble trykket. Mobil følger
 * web: kravet vises med en gang, og «Lagre» er sperret til teksten er skrevet.
 */
const src = readFileSync(resolve(__dirname, "TimerSeksjon.tsx"), "utf8");

describe("runde 43 steg 5 — påkrevd beskrivelse vises før Lagre", () => {
  it("kravet regnes med samme regel og samme reise-unntak som lagre()", () => {
    expect(src).toMatch(/const beskrivelseKravFor = \(tekst: string\) =>\s*kreverBeskrivelse\(\{\s*tekst,\s*erReise: erReiseFlagg,/);
    expect(src).toContain('const beskrivelseMangler = beskrivelseKravFor(beskrivelse);');
  });

  it("Lagre er sperret ved tom tekst", () => {
    const i = src.indexOf("const kanLagre =");
    expect(src.slice(i, i + 200)).toContain("!beskrivelseMangler &&");
  });

  it("stjerne, rød ramme og melding uten å trykke Lagre", () => {
    expect(src).toContain('{beskrivelsePakrevd ? " *" : ""}');
    expect(src).toContain('beskrivelseFeil || beskrivelseMangler ? "border-red-500"');
    expect(src).toContain("{(beskrivelseFeil || beskrivelseMangler) && (");
    expect(src).toContain('forklaring={beskrivelseMangler ? t("sperret.beskrivelse")');
  });
});

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// Én fil pr. annotert bilde (A4, 2026-12-05): telefonen tegner laget som SVG oppå originalen på de
// tre stedene et feltbilde vises — filmrullen, fullskjermvisningen og kamerastripa. Vakten feiler
// hvis et av stedene mister overlegget, eller hvis tilpasningen ikke følger fotoets resizeMode.

const les = (fil: string) => readFileSync(join(__dirname, fil), "utf8");

describe("annoteringslaget på telefonen (A4)", () => {
  it("overlegget fyller rammen, tar ingen trykk og følger fotoets tilpasning", () => {
    const k = les("AnnoteringsLagOverlegg.tsx");
    expect(k).toContain('pointerEvents="none"');
    expect(k).toContain("StyleSheet.absoluteFill");
    expect(k).toContain('tilpasning === "cover" ? "xMidYMid slice" : "xMidYMid meet"');
    // Entitetene i teksten dekodes (react-native-svg gjør det ikke selv, målt i simulator).
    expect(k).toContain("parse(lagTilSvg(lag), dekodTekstIAst)");
  });

  it("filmrullen: laget fra visningsBilde, cover som miniatyren, oppå fotoet", () => {
    const f = les("rapportobjekter/FeltDokumentasjon.tsx");
    expect(f).toContain('const lag = v.type === "bilde" ? visningsBilde(v).lag : undefined;');
    expect(f).toMatch(/resizeMode="cover"[\s\S]*?<AnnoteringsLagOverlegg lag=\{lag\} tilpasning="cover"/);
    expect(f).toContain("lag: visningsBilde(v).lag,");
  });

  it("fullskjerm: contain som fotoet, inne i den zoomede flaten", () => {
    const b = les("BildeVisning.tsx");
    expect(b).toContain("lag={item.lag}");
    expect(b).toMatch(/resizeMode="contain"[\s\S]*?<AnnoteringsLagOverlegg lag=\{lag\} tilpasning="contain" \/>\}\s*<\/Animated\.View>/);
  });

  it("kamerastripa: bare når miniatyren er originalen (ny modell)", () => {
    const k = les("KameraModal.tsx");
    expect(k).toContain('b.lag && b.uri === b.originalUri && <AnnoteringsLagOverlegg lag={b.lag} tilpasning="cover" />');
  });
});

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect } from "vitest";

// Godkjent-lås på vedlegg (Kenneth-vedtak 2026-10-21: «kun visning på godkjent», også admin) skal
// gjelde radfeltenes vedlegg i repeateren — som web (runde 39 steg 5, BLD-020). Mobil har ingen
// renderer i testene — kildevakter for veien side → renderer → repeater → radfeltenes tilbehør.
// Radene selv (Legg til / Slett rad) låses IKKE: vedtaket gjelder bare tilbehøret.

const her = dirname(fileURLToPath(import.meta.url));
const utenKommentarer = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
const les = (...sti: string[]) => utenKommentarer(readFileSync(join(her, ...sti), "utf-8"));
const REPEATER = les("RepeaterObjekt.tsx");
const RENDERER = les("RapportObjektRenderer.tsx");
const SIDER = [les("..", "..", "..", "app", "sjekkliste", "[id].tsx"), les("..", "..", "..", "app", "oppgave", "[id].tsx")];

const vakter = {
  side: (k: string) =>
    /vedleggLaast=\{vedleggLaast\}\s*leseModus=\{verdiLeseModus\}\s*barneObjekter=\{barneObjekterMap\.get\(objekt\.id\)\}/.test(k),
  renderer: (k: string) => k.includes("<Komponent {...props} />"),
  tilbehor: (k: string) => k.includes("tilbehorVisning(barnObjekt.type, !!leseModus || !!vedleggLaast, harData)"),
  nostet: (k: string) => /leseModus=\{leseModus\}\s*vedleggLaast=\{vedleggLaast\}/.test(k),
};

describe("repeater (telefon) — godkjent-lås på radfeltenes vedlegg", () => {
  it("sjekkliste og oppgave sender låsen til rendereren, som sender den til repeateren", () => {
    for (const k of SIDER) expect(vakter.side(k)).toBe(true);
    expect(vakter.renderer(RENDERER)).toBe(true);
    expect(vakter.tilbehor(REPEATER)).toBe(true);
    expect(vakter.nostet(REPEATER)).toBe(true);
  });

  it("radene låses ikke (bare tilbehøret)", () => {
    expect(REPEATER).not.toMatch(/vedleggLaast\s*\?\s*null/);
    expect(REPEATER).not.toMatch(/!leseModus\s*&&\s*!vedleggLaast/);
  });

  it("negativkontroll: mutanter gir rødt", () => {
    const mutanter: [string, (k: string) => boolean][] = [
      [REPEATER.replace("!!leseModus || !!vedleggLaast, harData", "!!leseModus, harData"), vakter.tilbehor],
      [REPEATER.replace(/(leseModus=\{leseModus\}\s*)vedleggLaast=\{vedleggLaast\}/, "$1"), vakter.nostet],
      ...SIDER.map((k) => [k.replace(/vedleggLaast=\{vedleggLaast\}(\s*leseModus=\{verdiLeseModus\}\s*barneObjekter=)/, "$1"), vakter.side] as [string, (k: string) => boolean]),
    ];
    for (const [m, vakt] of mutanter) expect(vakt(m)).toBe(false);
  });
});

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { kjoreMinutterVist } from "./reiseKortManuell";

// ORDRE 2026-12-08 «dagssum i lista + kjøretekst»: Antall rettet til 0,07 (4 min) — vinduet sa
// fortsatt «5 min kjøring» (firmaets kjøretid). Resultatlinja viser tidene i feltene, så minuttene
// skal følge dem: «07:00–07:04 · 4 min kjøring».
describe("mobil reise-kort — «N min kjøring» følger tidene", () => {
  it("🔴 Antall 0,07 (07:00–07:04) → 4 min, ikke firmaets 5", () => {
    expect(kjoreMinutterVist({ timer: 4 / 60, kjoretidMin: 5 })).toBe(4);
  });
  it("negativkontroll: urettet forslag (timer = kjøretid) gir kjøretiden", () => {
    expect(kjoreMinutterVist({ timer: 5 / 60, kjoretidMin: 5 })).toBe(5);
    expect(kjoreMinutterVist({ timer: 0.07, kjoretidMin: 5 })).toBe(4);
  });
  it("🔴 kildevakt: resultatlinja bruker kjoreMinutterVist, ikke kjoretidMin direkte", () => {
    const kode = readFileSync(join(__dirname, "ReiseKort.tsx"), "utf8");
    const i = kode.indexOf('t("timer.reiseKort.resultat"');
    expect(kode.slice(i, i + 200)).toContain("min: kjoreMinutterVist(resultat),");
  });
});

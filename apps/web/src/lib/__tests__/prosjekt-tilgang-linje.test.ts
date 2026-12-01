import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { tilgangSok, lesTilgang } from "../prosjekt-tilgang-linje";

/**
 * Linja etter prosjektopprettelse (Kenneth 2026-12-01: «linjen etter prosjektopprettelse som viser
 * hvor mange som fikk tilgang»; 2026-12-02: ingen linje ved 0).
 */
describe("Linja etter prosjektopprettelse", () => {
  it("🔴 antallet fra opprett-svaret kommer fram til oversikten", () => {
    const sok = tilgangSok({ lagtTil: 12, avdelingBehandletSomManuell: 3 });
    expect(lesTilgang(sok)).toEqual({ lagtTil: 12, avdeling: 3 });
    expect(lesTilgang(tilgangSok({ lagtTil: 1, avdelingBehandletSomManuell: 0 }))).toEqual({ lagtTil: 1, avdeling: 0 });
  });

  it("🔴 0 → ingen linje (ingen parameter, ingenting å lese)", () => {
    expect(tilgangSok({ lagtTil: 0, avdelingBehandletSomManuell: 0 })).toBe("");
    expect(tilgangSok(undefined)).toBe("");
    expect(lesTilgang("")).toBeNull();
    expect(lesTilgang("?tilgang=0&avdeling=0")).toBeNull();
  });

  it("bare avdeling-tallet gir likevel linja (de ble ikke lagt til)", () => {
    expect(lesTilgang(tilgangSok({ lagtTil: 0, avdelingBehandletSomManuell: 2 }))).toEqual({ lagtTil: 0, avdeling: 2 });
  });

  it("ugyldige tall i adressen gir ingen linje", () => {
    expect(lesTilgang("?tilgang=abc&avdeling=-4")).toBeNull();
    expect(lesTilgang("?tilgang=2.5")).toBeNull();
  });

  it("🔴 opprett-sida sender tallene med, og oversikten viser dem i Medlemmer-kortet og rydder adressen", () => {
    const opprett = readFileSync(join(__dirname, "../../app/dashbord/nytt-prosjekt/page.tsx"), "utf-8");
    expect(opprett).toMatch(/router\.push\(`\/dashbord\/\$\{prosjekt\.id\}\$\{tilgangSok\(prosjekt\.tilgang\)\}`\)/);
    const oversikt = readFileSync(join(__dirname, "../../app/dashbord/[prosjektId]/page.tsx"), "utf-8");
    expect(oversikt).toMatch(/lesTilgang\(window\.location\.search\)/);
    expect(oversikt).toMatch(/router\.replace\(`\/dashbord\/\$\{params\.prosjektId\}`\)/);
    const kort = oversikt.slice(oversikt.indexOf('t("dashbord.medlemmer")}</h3>'));
    expect(kort.slice(0, 600)).toMatch(/prosjekt\.tilgangEtterOpprett\.lagtTil/);
  });
});

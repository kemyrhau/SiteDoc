import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import i18next from "i18next";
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

/**
 * RETUR 96066b8e (Kontrollør): flertallsformer. ru/uk/lt/pl/cs har `_few`/`_many`; `_one` bruker
 * `{{count}}` (ru «one» gjelder også 21, 31 …). Rendres med ekte i18next, fallback nb som i appen.
 */
describe("Linja i alle flertallsformer", () => {
  const les = (lang: string) =>
    JSON.parse(readFileSync(join(__dirname, `../../../../../packages/shared/src/i18n/${lang}.json`), "utf-8"));
  const SPRAAK = ["nb", "en", "ru", "uk", "lt", "pl", "cs"];
  const lagInstans = async () => {
    const i = i18next.createInstance();
    await i.init({
      fallbackLng: "nb",
      resources: Object.fromEntries(SPRAAK.map((l) => [l, { translation: les(l) }])),
      keySeparator: false,
      interpolation: { escapeValue: false },
    });
    return i;
  };
  const NB = les("nb");

  it("🔴 ru: 1, 2, 5, 21 får riktig form, eget tall og aldri norsk fallback", async () => {
    const i = await lagInstans();
    const t = (count: number) => i.t("prosjekt.tilgangEtterOpprett.lagtTil", { lng: "ru", count });
    expect(t(1)).toMatch(/^1 сотрудник получил/);
    expect(t(2)).toMatch(/^2 сотрудника получили/);
    expect(t(5)).toMatch(/^5 сотрудников получили/);
    expect(t(21)).toMatch(/^21 сотрудник получил/);
    const a = (count: number) => i.t("prosjekt.tilgangEtterOpprett.avdeling", { lng: "ru", count });
    expect([a(1), a(2), a(5), a(21)].map((x) => x.split(" ")[0])).toEqual(["1", "2", "5", "21"]);
  });

  it("🔴 ingen form faller til norsk, og hver tekst bærer tallet (1, 2, 5, 21, 22, 25)", async () => {
    const i = await lagInstans();
    const norske = new Set(Object.entries(NB).filter(([k]) => k.startsWith("prosjekt.tilgangEtterOpprett.")).map(([, v]) => v));
    for (const lng of SPRAAK.filter((l) => l !== "nb")) {
      for (const base of ["lagtTil", "avdeling"]) {
        for (const count of [1, 2, 5, 21, 22, 25]) {
          const ut = i.t(`prosjekt.tilgangEtterOpprett.${base}`, { lng, count });
          expect(ut, `${lng} ${base} ${count}`).toContain(String(count));
          expect(norske.has(ut.replace(String(count), "{{count}}")), `${lng} ${base} ${count} er norsk`).toBe(false);
        }
      }
    }
  });

  it("alle 15 språkfiler har de samme flertallsnøklene", () => {
    const alle = ["nb", "en", "cs", "de", "et", "fi", "fr", "lt", "lv", "pl", "ro", "ru", "sq", "sv", "uk"];
    const nokler = (l: string) =>
      Object.keys(les(l)).filter((k) => k.startsWith("prosjekt.tilgangEtterOpprett.")).sort();
    for (const l of alle) expect(nokler(l), l).toEqual(nokler("en"));
    expect(nokler("en")).toHaveLength(8);
  });
});

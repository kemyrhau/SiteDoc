import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { livssyklusFeiltekst, erLivssyklusGatefeil } from "../livssyklus-feil";
import { invaliderProsjektlister } from "../invalider-prosjektlister";

/**
 * VAKTTEST 2026-12-02 — runde 26-funn (Kenneth: «Skal jeg bestille funn 1 og 2 og måle funn 3? ja»;
 * om funn 3: «firmaadmin skal kunne åpne»).
 */
const les = (rel: string) => readFileSync(join(__dirname, "../../app/dashbord", rel), "utf-8");
const nb = JSON.parse(
  readFileSync(join(__dirname, "../../../../../packages/shared/src/i18n/nb.json"), "utf-8"),
) as Record<string, string>;
const t = (k: string) => nb[k] ?? k;

describe("Funn 1 — arkivgaten vises som tekst, ikke som rå nøkkel", () => {
  it("🔴 gatefeilen oversettes for alle tre nøkler", () => {
    for (const k of ["livssyklus.gate.arkivMangler", "livssyklus.gate.arkivUtlopt", "livssyklus.gate.arkivForGammelt"]) {
      const ut = livssyklusFeiltekst({ message: k, data: { code: "PRECONDITION_FAILED" } }, t);
      expect(ut).toBe(nb[k]);
      expect(ut).not.toMatch(/^livssyklus\./);
    }
  });

  it("andre feil vises som før (ingen oversetting av vanlig tekst)", () => {
    expect(livssyklusFeiltekst({ message: "Ikke tilgang", data: { code: "FORBIDDEN" } }, t)).toBe("Ikke tilgang");
    expect(erLivssyklusGatefeil({ message: "Noe annet", data: { code: "PRECONDITION_FAILED" } })).toBe(false);
  });

  it("🔴 begge flatene som kaller settLivssyklus viser feilen via livssyklusFeiltekst", () => {
    const firma = les("firma/prosjekter/page.tsx");
    expect(firma).toMatch(/livssyklusFeiltekst\(settLivssyklus\.error, t\)/);
    expect(firma).not.toMatch(/\{settLivssyklus\.error\.message\}/);
    const oppsett = les("oppsett/prosjektoppsett/page.tsx");
    expect(oppsett).toMatch(/livssyklusFeiltekst\(livssyklusMutation\.error, t\)/);
  });
});

describe("Funn 2 — nytt prosjekt står straks i toppbaren og venstre prosjektliste", () => {
  it("🔴 invaliderProsjektlister invaliderer kontekstens lister og firmalista", () => {
    const kall: string[] = [];
    const spion = (navn: string) => ({ invalidate: vi.fn(() => (kall.push(navn), Promise.resolve())) });
    const utils = {
      prosjekt: { hentAlle: spion("hentAlle"), hentMine: spion("hentMine"), hentSistBrukte: spion("hentSistBrukte") },
      organisasjon: { hentProsjekter: spion("hentProsjekter") },
    };
    invaliderProsjektlister(utils as unknown as Parameters<typeof invaliderProsjektlister>[0]);
    expect(kall.sort()).toEqual(["hentAlle", "hentMine", "hentProsjekter", "hentSistBrukte"]);
  });

  it("🔴 prosjektkonteksten (toppbar + venstre liste) leser nettopp hentAlle og hentMine", () => {
    const kontekst = readFileSync(join(__dirname, "../../kontekst/prosjekt-kontekst.tsx"), "utf-8");
    expect(kontekst).toMatch(/trpc\.prosjekt\.hentAlle\.useQuery/);
    expect(kontekst).toMatch(/trpc\.prosjekt\.hentMine\.useQuery/);
  });

  it("🔴 opprett-sida invaliderer i onSuccess, før navigeringen", () => {
    const side = les("nytt-prosjekt/page.tsx");
    const onSuccess = side.slice(side.indexOf("onSuccess:"), side.indexOf("router.push(", side.indexOf("onSuccess:")));
    expect(onSuccess).toMatch(/invaliderProsjektlister\(utils\)/);
  });
});

describe("Funn 3 — firmaadmin åpner Prosjektinnstillinger", () => {
  const side = les("[prosjektId]/page.tsx");

  it("🔴 knappen sperres bare når brukeren verken er prosjektadmin eller firmaadmin for prosjektet", () => {
    expect(side).toMatch(/trpc\.prosjekt\.erFirmaAdmin\.useQuery\(\s*\{ projectId: params\.prosjektId \}/);
    expect(side).toMatch(/const kanAapneInnstillinger = erAdmin \|\| erFirmaAdmin === true;/);
    const knapp = side.slice(side.indexOf("sperret={!kanAapneInnstillinger}"), side.indexOf('t("dashbord.prosjektinnstillinger")'));
    expect(knapp).toMatch(/disabled=\{!kanAapneInnstillinger\}/);
    expect(knapp).not.toMatch(/!erAdmin\b/);
  });
});

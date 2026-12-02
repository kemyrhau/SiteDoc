import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * VAKTTEST W-B93 (Kenneth 2026-12-02, B93: «arbeideren må be attestant om å sende tilbake for
 * redigering -> arbeider kan gjenåpne timerad som enda ikke er attestert»; B118: «vi kan ikke
 * redigere et kort uten at vi risikerer å måtte røre et attestert kort»).
 * Blyant og søppelkasse på web følger serverens regel (`krevIkkeLaast` / `krevJobbIkkeLaast`).
 * Serversiden er vakttestet i `apps/api/.../w-b93-attestert-stengt.integration.test.ts`.
 */
const side = readFileSync(join(__dirname, "../../app/dashbord/timer/[id]/page.tsx"), "utf-8");
const i18n = (sprak: string) =>
  JSON.parse(
    readFileSync(join(__dirname, `../../../../../packages/shared/src/i18n/${sprak}.json`), "utf-8"),
  ) as Record<string, string>;

/** Kildeteksten til én komponent (fra `function Navn(` til neste toppnivå-funksjon). */
function komponent(navn: string): string {
  const start = side.indexOf(`function ${navn}(`);
  expect(start, `fant ikke ${navn}`).toBeGreaterThan(-1);
  const slutt = side.indexOf("\nfunction ", start + 10);
  return side.slice(start, slutt === -1 ? undefined : slutt);
}

describe("W-B93 — attestert linje viser ikke blyant eller søppelkasse", () => {
  it("🔴 radLaast stenger attestert og erstattet, ikke ventende/returnert", () => {
    const kropp = komponent("radLaast");
    const radLaast = new Function("status", kropp.slice(kropp.indexOf("{") + 1, kropp.lastIndexOf("}"))) as (
      s: string | null,
    ) => boolean;
    expect([radLaast("attestert"), radLaast("erstattet")]).toEqual([true, true]);
    expect([radLaast("pending"), radLaast("returnert"), radLaast(null)]).toEqual([false, false, false]);
  });

  for (const navn of ["ReiseLinje", "RaderTimer", "RaderTillegg", "RaderMaskinKompakt"]) {
    it(`🔴 ${navn}: blyant og søppelkasse står bare bak !radLaast(rad.attestertStatus)`, () => {
      const k = komponent(navn);
      const vakter = k.match(/\{erRedigerbar && !radLaast\(rad\.attestertStatus\)/g) ?? [];
      // Hver knapp-blokk (og navneklikket der det finnes) har vakten; ingen ubevoktet erRedigerbar.
      expect(vakter.length).toBeGreaterThan(0);
      expect(k).not.toMatch(/\{erRedigerbar (\?|&& \()/);
    });
  }

  it("🔴 jobbkortet: én attestert linje skjuler «Del opp» og «Slett jobben»", () => {
    expect(side).toMatch(/const laast = kortHarLaastLinje\(k\);/);
    expect(side).toMatch(/\{delOpp && erRedigerbar && !laast && harArbeid/);
    const slett = side.slice(side.lastIndexOf("{erRedigerbar && !laast && (", side.indexOf('data-testid="slett-jobben"')), side.indexOf('data-testid="slett-jobben"'));
    expect(slett).toMatch(/onSlettKort\(jobb\.kortId\)/);
  });

  it("serverfeilen har tekst på norsk og engelsk (oversettes globalt via klientfeilLink)", () => {
    for (const sprak of ["nb", "en"]) {
      const s = i18n(sprak);
      expect(s["timer.feil.linjeAttestert"]).toBeTruthy();
      expect(s["timer.feil.harAttestertLinje"]).toBeTruthy();
    }
  });
});

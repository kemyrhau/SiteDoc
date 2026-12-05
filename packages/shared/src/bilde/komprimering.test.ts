import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  beregnBildeUtsnitt,
  beregnMalStorrelse,
  velgKomprimering,
  BILDE_MAKS_BREDDE,
  BILDE_MAL_MAKS_KB,
  BILDE_MAL_MIN_KB,
  BILDE_FORHOLD,
} from "./komprimering";

// Telefonens komprimer() slik den var før parameterne ble felles (origin/develop
// bilde.ts:142), skrevet ut som referanse: løkken over skal gi SAMME kvalitetsrekke.
async function telefonReferanse(kod: (q: number) => number): Promise<number[]> {
  const brukt: number[] = [];
  const k = (q: number) => { brukt.push(q); return kod(q); };
  let kb = k(0.8) / 1024;
  let kvalitet = 0.7;
  while (kb > 400 && kvalitet >= 0.1) { kb = k(kvalitet) / 1024; kvalitet -= 0.1; }
  if (kb < 300 && kvalitet < 0.7) k(kvalitet + 0.15);
  return brukt;
}

describe("bildekomprimering — felles parametere", () => {
  it("parameterne er husregelen: 1920 px, 300–400 KB, 5:4", () => {
    expect([BILDE_MAKS_BREDDE, BILDE_MAL_MIN_KB, BILDE_MAL_MAKS_KB, BILDE_FORHOLD]).toEqual([1920, 300, 400, 1.25]);
  });

  it("5:4-utsnitt fra midten: bredt, høyt og allerede 5:4", () => {
    expect(beregnBildeUtsnitt(4000, 3000)).toEqual({ x: 125, y: 0, bredde: 3750, hoyde: 3000 });
    expect(beregnBildeUtsnitt(3000, 4000)).toEqual({ x: 0, y: 800, bredde: 3000, hoyde: 2400 });
    expect(beregnBildeUtsnitt(2000, 1600)).toEqual({ x: 0, y: 0, bredde: 2000, hoyde: 1600 });
  });

  it("skalerer ned til 1920 bredde, aldri opp", () => {
    expect(beregnMalStorrelse(3750, 3000)).toEqual({ bredde: 1920, hoyde: 1536 });
    expect(beregnMalStorrelse(1000, 800)).toEqual({ bredde: 1000, hoyde: 800 });
  });

  it.each([
    ["stort bilde, trinn ned til ≤400 KB", (q: number) => Math.round(q * 1_000_000)],
    ["lite bilde, ett forsøk", () => 200_000],
    ["havner under 300 KB, mellomforsøk", (q: number) => (q > 0.65 ? 500_000 : q > 0.55 ? 250_000 : 380_000)],
    ["for stort selv på laveste trinn", () => 900_000],
  ])("kvalitetsrekken er lik telefonens: %s", async (_navn, kod) => {
    const brukt: number[] = [];
    await velgKomprimering(async (q) => { brukt.push(q); return { bytes: kod(q), resultat: q }; });
    expect(brukt).toEqual(await telefonReferanse(kod));
  });

  it("stort bilde gir resultat ≤400 KB", async () => {
    const r = await velgKomprimering(async (q) => ({ bytes: Math.round(q * 1_000_000), resultat: q }));
    expect(r.bytes).toBeLessThanOrEqual(400 * 1024);
    expect(r.bytes).toBeGreaterThanOrEqual(300 * 1024);
  });

  it("telefonen bruker de felles parameterne (ingen egne tall)", () => {
    const kilde = readFileSync(resolve(__dirname, "../../../../apps/mobile/src/services/bilde.ts"), "utf8");
    expect(kilde).toMatch(/from "@sitedoc\/shared"/);
    for (const navn of ["BILDE_MAKS_BREDDE", "BILDE_MAL_MAKS_KB", "BILDE_MAL_MIN_KB", "BILDE_FORHOLD", "BILDE_START_KVALITET", "BILDE_TRINN_START", "BILDE_KVALITET_STEG", "BILDE_MELLOM_TILLEGG"]) {
      expect(kilde).toContain(navn);
    }
    expect(kilde).not.toMatch(/=\s*1920;|compress:\s*0\.8|kvalitet\s*=\s*0\.7;/);
  });
});

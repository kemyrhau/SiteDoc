import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  beregnBildeUtsnitt,
  beregnMalStorrelse,
  velgKomprimering,
  planleggBildeKomprimering,
  KVITTERING_KOMPRIMERING,
  KOMPRIMERING_KAMERA,
  KOMPRIMERING_FIL,
  BILDE_PIKSELBUDSJETT,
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

  describe("kvitteringer beskjæres ikke (Kenneth 2026-12-05)", () => {
    it("pikselbudsjettet er et 5:4-bilde i 1920 bredde", () => {
      expect(BILDE_PIKSELBUDSJETT).toBe(1920 * 1536);
      expect(KVITTERING_KOMPRIMERING).toEqual({ beskjaer: false });
    });

    it("stående kvittering 1:3 beholder hele høyden, krympes til budsjettet", () => {
      const { utsnitt, mal } = planleggBildeKomprimering(1500, 4500, KVITTERING_KOMPRIMERING);
      expect(utsnitt).toEqual({ x: 0, y: 0, bredde: 1500, hoyde: 4500 });
      expect(mal.bredde * mal.hoyde).toBeLessThanOrEqual(BILDE_PIKSELBUDSJETT);
      expect(mal.bredde * mal.hoyde).toBeGreaterThan(0.99 * BILDE_PIKSELBUDSJETT);
      expect(mal.hoyde / mal.bredde).toBeCloseTo(3, 2);
      expect(mal).toEqual({ bredde: 991, hoyde: 2974 });
    });

    it("telefonfoto av kvittering (3:4) beholdes helt, liten kvittering skaleres ikke opp", () => {
      expect(planleggBildeKomprimering(3024, 4032, KVITTERING_KOMPRIMERING)).toEqual({
        utsnitt: { x: 0, y: 0, bredde: 3024, hoyde: 4032 },
        mal: { bredde: 1487, hoyde: 1982 },
      });
      expect(planleggBildeKomprimering(800, 2400, KVITTERING_KOMPRIMERING).mal).toEqual({ bredde: 800, hoyde: 2400 });
    });

    it("🔴 stående bilde fra fil/galleri (standard) beholder forholdet — 5:4 er plassen i rapporten", () => {
      const fil = { utsnitt: { x: 0, y: 0, bredde: 3000, hoyde: 4000 }, mal: { bredde: 1487, hoyde: 1982 } };
      expect(planleggBildeKomprimering(3000, 4000)).toEqual(fil);
      expect(planleggBildeKomprimering(3000, 4000, KOMPRIMERING_FIL)).toEqual(fil);
      expect(KOMPRIMERING_FIL).toEqual({ beskjaer: false });
    });

    it("kamerabildet beskjæres til 5:4 (KOMPRIMERING_KAMERA)", () => {
      expect(KOMPRIMERING_KAMERA).toEqual({ beskjaer: true });
      expect(planleggBildeKomprimering(3000, 4000, KOMPRIMERING_KAMERA)).toEqual({
        utsnitt: { x: 0, y: 800, bredde: 3000, hoyde: 2400 },
        mal: { bredde: 1920, hoyde: 1536 },
      });
    });

    it("telefonen: kvitteringsstiene sender KVITTERING_KOMPRIMERING, rapportbildene ikke", () => {
      const les = (rel: string) => readFileSync(resolve(__dirname, "../../../../apps/mobile/src", rel), "utf8");
      const kall = /taBilde\(true, KVITTERING_KOMPRIMERING\) : await velgBilde\(true, KVITTERING_KOMPRIMERING\)/g;
      expect(les("components/timer-detalj/TilleggSeksjon.tsx").match(kall)?.length).toBe(1);
      // Utlegg: lagret rad og ny rad går begge via `services/hentKvittering.ts` (ett kall, PDF-ordren 2026-12-05).
      expect(les("services/hentKvittering.ts").match(kall)?.length).toBe(1);
      expect(les("components/timer-detalj/UtleggSeksjon.tsx").match(/await hentKvittering\(kilde, t\)/g)?.length).toBe(2);
      for (const f of ["components/timer-detalj/TilleggSeksjon.tsx", "components/timer-detalj/UtleggSeksjon.tsx", "services/hentKvittering.ts"]) {
        expect(les(f)).not.toMatch(/taBilde\(\)|velgBilde\(\)/);
      }
      expect(les("components/rapportobjekter/FeltDokumentasjon.tsx")).not.toContain("KVITTERING_KOMPRIMERING");
      const bilde = les("services/bilde.ts");
      // valget føres helt gjennom: taBilde/velgBilde → velgBilder → komprimer
      expect(bilde).toContain("komprimer(resultat.assets[0].uri, valg)");
      expect(bilde).toContain("komprimer(asset.uri, valg)");
      expect(bilde).toContain("velgBilder(1, gpsAktivert, undefined, valg)");
      // Bare kameraet beskjærer: utsnittet kjøres kun når beskjaer === true.
      expect(bilde).toMatch(/if \(valg\.beskjaer === true\) \{[\s\S]*?beregnCropAction/);
      expect(bilde).toContain("taBilde(gpsAktivert = true, valg: KomprimeringValg = KOMPRIMERING_KAMERA)");
      expect(bilde).toMatch(/onFremdrift\?: \(ferdig: number, total: number\) => void,\s*valg: KomprimeringValg = KOMPRIMERING_FIL,/);
      expect(bilde).toContain("velgBilde(gpsAktivert = true, valg: KomprimeringValg = KOMPRIMERING_FIL)");
    });
  });
});

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { attestertMerke } from "./attestertMerke";

/**
 * B118 (Kenneth 2026-12-06 «vi må attestere pr dag»; S1–S4 «Som anbefalt»): telefonen attesterer
 * dagen samlet («Attester dagen» → `attesterDager`), og en attestert linje viser merket
 * «✓ Attestert · navn dd.mm» — samme tekstnøkler som web.
 *
 * Rød først: mot origin/develop bba55895 finnes verken `attestertMerke` eller «Attester dagen».
 */
const t = (k: string, v?: Record<string, unknown>) => (v ? `${k}${JSON.stringify(v)}` : k);

describe("B118 — merket på attestert linje", () => {
  it("🔴 navn og dato (dd.mm, lokal tid)", () => {
    const ved = new Date(2026, 11, 4, 9, 0).toISOString();
    expect(attestertMerke({ attestertStatus: "attestert", attestertAvNavn: "Per Leder", attestertVed: ved }, t)).toBe(
      'timer.attestering.status.merke{"navn":"Per Leder","dato":"04.12"}',
    );
  });
  it("🔴 uten tidspunkt: bare navnet; uten navn: bare «Attestert»", () => {
    expect(attestertMerke({ attestertStatus: "attestert", attestertAvNavn: "Per", attestertVed: null }, t)).toBe('timer.attestering.status.merkeUtenDato{"navn":"Per"}');
    expect(attestertMerke({ attestertStatus: "attestert", attestertAvNavn: null, attestertVed: null }, t)).toBe("timer.attestering.status.merkeUtenNavn");
  });
  it("negativkontroll: ventende og returnert linje har intet merke", () => {
    expect(attestertMerke({ attestertStatus: "pending" }, t)).toBeNull();
    expect(attestertMerke({ attestertStatus: "returnert", attestertAvNavn: "Per" }, t)).toBeNull();
  });
});

describe("B118 — detaljskjermen attesterer hele dagen", () => {
  const kilde = readFileSync(join(__dirname, "../components/timer-attestering/AttesteringDetaljMobil.tsx"), "utf8").replace(/\/\/[^\n]*/g, "");
  it("🔴 «Attester dagen» kaller attesterDager med dagens id", () => {
    expect(kilde).toContain("trpc.timer.dagsseddel.attesterDager.useMutation(");
    expect(kilde).toContain("attesterDager.mutate({ sheetIds: [sheetId] })");
    expect(kilde).toContain('t("timer.attestering.tabell.attesterDagen")');
  });
  it("🔴 ingen avkrysning pr. linje og ingen attesterRader", () => {
    expect(kilde).not.toContain("attesterRader");
    expect(kilde).not.toContain("RadCheckbox");
    expect(kilde).not.toMatch(/valgteTimer|valgteTillegg|valgteMaskin/);
  });
  it("🔴 attestert linje viser merket", () => {
    expect(kilde).toContain("attestertMerke(rad, t)");
  });
});

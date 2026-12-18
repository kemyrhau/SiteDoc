import { describe, it, expect } from "vitest";
import { eksportSperreArsak, eksportSperreNokkel } from "@/lib/timer-eksport-sperre";

/** Ordre 2026-12-11 (Kenneth: «en blokering må fortelle hva som er feil»): én årsak pr. tilfelle. */
const basis = { ekstern: false, taMedUattesterte: false, raderMedMalensTyper: 0, raderMedAlleTyper: 0, periodenHarTimer: true };

describe("eksportSperreArsak", () => {
  it("🔴 rapporten laster: «laster» foran alt", () => {
    expect(eksportSperreArsak({ ...basis, laster: true, ekstern: true })).toBe("laster");
  });
  it("🔴 rader finnes, men ikke av malens radtyper: «radtyper»", () => {
    expect(eksportSperreArsak({ ...basis, raderMedMalensTyper: 0, raderMedAlleTyper: 3, ekstern: true })).toBe("radtyper");
  });
  it("🔴 kunden, perioden har timer, ingen attestert: «ekstern»", () => {
    expect(eksportSperreArsak({ ...basis, ekstern: true })).toBe("ekstern");
  });
  it("🔴 intern uten krysset, perioden har timer: «ikkeAttestert»", () => {
    expect(eksportSperreArsak(basis)).toBe("ikkeAttestert");
  });
  it("🔴 intern med krysset og fortsatt tomt: «ingenTimer»", () => {
    expect(eksportSperreArsak({ ...basis, taMedUattesterte: true })).toBe("ingenTimer");
  });
  it("🔴 perioden har ingen timer: «ingenTimer», også for kunden", () => {
    expect(eksportSperreArsak({ ...basis, periodenHarTimer: false, ekstern: true })).toBe("ingenTimer");
    expect(eksportSperreArsak({ ...basis, periodenHarTimer: false })).toBe("ingenTimer");
  });
  it("radene ikke målt (null): radtype-årsaken gjelder ikke", () => {
    expect(eksportSperreArsak({ ...basis, raderMedMalensTyper: null, raderMedAlleTyper: null })).toBe("ikkeAttestert");
  });
  it("nøkkelen finnes i nb og en for hver årsak", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    for (const sprak of ["nb", "en"]) {
      const d = JSON.parse(readFileSync(join(__dirname, `../../../../packages/shared/src/i18n/${sprak}.json`), "utf8")) as Record<string, string>;
      for (const a of ["laster", "radtyper", "ekstern", "ikkeAttestert", "ingenTimer"] as const) {
        expect(d[eksportSperreNokkel(a)]).toBeTruthy();
      }
      expect(d[eksportSperreNokkel("ikkeAttestert")]).toContain("{{valg}}");
      expect(d[eksportSperreNokkel("radtyper")]).toContain("{{radtyper}}");
    }
  });
});

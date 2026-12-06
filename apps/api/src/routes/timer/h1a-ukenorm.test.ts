import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * H1a (B79/B86) — GATE P RETUR (Kontrollør 2026-12-06): ukenormen i `lastUkeOvertid` summerer
 * DAGENS norm (`dagensNormAv(eff).norm`), ikke hverdagsnormen `eff.dagsnorm` sju ganger.
 * Mutant P14 (`eff.dagsnorm`) ga 52,5 t ukenorm og for lite overtid; mutant P6 (fallbacken
 * `kjent: false` → `true`) ble ikke merket.
 */

const mocks = vi.hoisted(() => ({ arbeidstid: vi.fn() }));

vi.mock("@sitedoc/db", () => ({ prisma: {} }));
vi.mock("../../services/timer", () => ({
  krevTimerAktivert: vi.fn().mockResolvedValue(undefined),
  hentEffektivArbeidstid: mocks.arbeidstid,
}));

import { dagensNormAv, lastUkeOvertid } from "./dagsseddel";

const MANDAG = "2030-01-07";
const iso = (i: number) => new Date(Date.parse(`${MANDAG}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10);

/** Svar fra `hentEffektivArbeidstid`: hverdag 7,5; lørdag `lordag` (0 uten firmaets norm); søndag 0. */
function arbeidstid(lordag: number) {
  return async (_org: string, dato: Date) => {
    const dag = dato.getUTCDay();
    const dagensNorm = dag === 6 ? lordag : dag === 0 ? 0 : 7.5;
    const dagtype = dag === 6 ? "lordag" : dag === 0 ? "sondag" : "hverdag";
    return { dagsnorm: 7.5, dagensNorm, dagtype };
  };
}

/** Uke med 8 t man–fre, alt sendt: 40 t. */
function prismaTimer() {
  const dager = [0, 1, 2, 3, 4].map(iso);
  return {
    sheetTimer: {
      findMany: vi.fn(async () =>
        dager.map((d, i) => ({
          id: `rad-${i}`,
          fraTid: "07:00",
          createdAt: new Date(`${d}T16:00:00Z`),
          timer: 8,
          erReise: false,
          sheet: { dato: new Date(`${d}T00:00:00Z`) },
          lonnsart: { overtidsnivaa: null, type: "timer" },
        })),
      ),
    },
    dailySheet: { findMany: vi.fn(async () => dager.map((d) => ({ dato: new Date(`${d}T00:00:00Z`) }))) },
  } as never;
}

beforeEach(() => {
  mocks.arbeidstid.mockReset();
});

describe("H1a — ukenormen summerer dagens norm (GATE P, mutant P14)", () => {
  it("🔴 firma uten helgenorm: ukenorm 37,5 (ikke 52,5), 40 t gir ingen mangel", async () => {
    mocks.arbeidstid.mockImplementation(arbeidstid(0));
    const { uke, dagsnorm } = await lastUkeOvertid(prismaTimer(), "org", "bruker", new Date(`${iso(2)}T00:00:00Z`));
    expect(uke.regnestykke.ukenorm).toBe(37.5);
    expect(dagsnorm.get(iso(5))).toBe(0);
    expect(dagsnorm.get(iso(6))).toBe(0);
    expect(uke.regnestykke.ukesum).toBe(40);
    expect(uke.regnestykke.mangler).toBe(0);
  });

  it("🔴 lørdag 5 t: ukenorm 42,5", async () => {
    mocks.arbeidstid.mockImplementation(arbeidstid(5));
    const { uke, dagsnorm } = await lastUkeOvertid(prismaTimer(), "org", "bruker", new Date(`${iso(2)}T00:00:00Z`));
    expect(uke.regnestykke.ukenorm).toBe(42.5);
    expect(dagsnorm.get(iso(5))).toBe(5);
    expect(uke.regnestykke.mangler).toBe(2.5);
  });
});

describe("H1a — dagensNormAv (mutant P6)", () => {
  it("🔴 svar uten dagensNorm (eldre svar/mock): hverdagsnormen, ukjent", () => {
    expect(dagensNormAv({ dagsnorm: 7.5 })).toEqual({ norm: 7.5, kjent: false, dagtype: "hverdag" });
  });

  it("svar med dagensNorm: kjent, også når normen er 0", () => {
    expect(dagensNormAv({ dagsnorm: 7.5, dagensNorm: 0, dagtype: "sondag" })).toEqual({ norm: 0, kjent: true, dagtype: "sondag" });
  });
});

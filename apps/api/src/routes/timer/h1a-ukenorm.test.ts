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
    dailySheet: { findMany: vi.fn(async () => dager.map((d) => ({ dato: new Date(`${d}T00:00:00Z`), status: "sent" }))) },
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

  it("🔴 lørdag 5 t: dagens norm 5 på lørdag, men ukenormen står på 37,5", async () => {
    mocks.arbeidstid.mockImplementation(arbeidstid(5));
    const { uke, dagsnorm } = await lastUkeOvertid(prismaTimer(), "org", "bruker", new Date(`${iso(2)}T00:00:00Z`));
    expect(dagsnorm.get(iso(5))).toBe(5);
    expect(uke.regnestykke.ukenorm).toBe(37.5);
    expect(uke.regnestykke.mangler).toBe(0);
  });
});

/**
 * RETUR 2026-12-06, Kenneth ordrett: «nei. en uke kan ikke øke. men lørdag og søndag kan regnes som
 * vanlig dag dersom en eller to hverdag ikke er arbeidet. normalt er dette en form for skiftordning,
 * med et fast helligdag tillegg eller lignende. men dette er noe firma selv setter i sitt oppsett.»
 * Målt i runde 43 steg 8: lørdag som arbeidsdag med 7,50 t ga «16,00 av 45,00 t».
 */
describe("VAKTTEST 2026-12-06 (Kenneth: «en uke kan ikke øke») — helgenormen virker bare på dagen", () => {
  /** Sedler på gitte ukedager (0 = mandag … 5 = lørdag), 7,5 t hver. */
  function uke(dager: number[]) {
    const iso5 = dager.map(iso);
    return {
      sheetTimer: {
        findMany: vi.fn(async () =>
          iso5.map((d, i) => ({
            id: `rad-${i}`,
            fraTid: "07:00",
            createdAt: new Date(`${d}T16:00:00Z`),
            timer: 7.5,
            erReise: false,
            sheet: { dato: new Date(`${d}T00:00:00Z`) },
            lonnsart: { overtidsnivaa: null, type: "timer" },
          })),
        ),
      },
      dailySheet: { findMany: vi.fn(async () => iso5.map((d) => ({ dato: new Date(`${d}T00:00:00Z`), status: "sent" }))) },
    } as never;
  }

  it("🔴 firma med lørdag som arbeidsdag, norm 7,50 t: ukenorm 37,50 (ikke 45)", async () => {
    mocks.arbeidstid.mockImplementation(arbeidstid(7.5));
    const { uke: u, dagsnorm } = await lastUkeOvertid(uke([0, 1, 5]), "org", "bruker", new Date(`${iso(2)}T00:00:00Z`));
    expect(dagsnorm.get(iso(5))).toBe(7.5); // dagens norm på lørdag står
    expect(u.regnestykke.ukenorm).toBe(37.5);
    expect(u.regnestykke.ukenorm).not.toBe(45);
  });

  it("lørdag fyller ukenormen når en hverdag ikke er arbeidet: man–tor + lør = 37,5 av 37,5", async () => {
    mocks.arbeidstid.mockImplementation(arbeidstid(7.5));
    const { uke: u } = await lastUkeOvertid(uke([0, 1, 2, 3, 5]), "org", "bruker", new Date(`${iso(2)}T00:00:00Z`));
    expect(u.regnestykke.ukesum).toBe(37.5);
    expect(u.regnestykke.ukenorm).toBe(37.5);
    expect(u.regnestykke.mangler).toBe(0);
  });

  it("B86 står: helligdag på en hverdag senker ukenormen (fredag helligdag → 30)", async () => {
    const fredag = iso(4);
    mocks.arbeidstid.mockImplementation(async (_org: string, dato: Date) => {
      const d = dato.toISOString().slice(0, 10);
      const dag = dato.getUTCDay();
      if (d === fredag) return { dagsnorm: 7.5, dagensNorm: 0, dagtype: "helligdag" };
      return { dagsnorm: 7.5, dagensNorm: 7.5, dagtype: dag === 6 ? "lordag" : dag === 0 ? "sondag" : "hverdag" };
    });
    const { uke: u } = await lastUkeOvertid(uke([0]), "org", "bruker", new Date(`${iso(2)}T00:00:00Z`));
    expect(u.regnestykke.ukenorm).toBe(30);
  });

  it("B86 står: halvdag på en hverdag senker ukenormen (torsdag 3,75 → 33,75)", async () => {
    const torsdag = iso(3);
    mocks.arbeidstid.mockImplementation(async (_org: string, dato: Date) => {
      const d = dato.toISOString().slice(0, 10);
      const dag = dato.getUTCDay();
      const dagensNorm = d === torsdag ? 3.75 : dag === 6 || dag === 0 ? 0 : 7.5;
      return { dagsnorm: 7.5, dagensNorm, dagtype: dag === 6 ? "lordag" : dag === 0 ? "sondag" : "hverdag" };
    });
    const { uke: u } = await lastUkeOvertid(uke([0]), "org", "bruker", new Date(`${iso(2)}T00:00:00Z`));
    expect(u.regnestykke.ukenorm).toBe(33.75);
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

/**
 * Ukeraden (Kenneth 2026-12-18 «"1 av 5 arbeidsdager registrert"»): arbeidsdagene (man–fre med
 * norm) og hvor mange av dem som har dagsseddel uansett status. «Mangler» (komplett) teller som
 * før bare sendte og attesterte dager.
 */
describe("ukeraden — «N av M arbeidsdager registrert»", () => {
  it("🔴 fredag helligdag: 4 arbeidsdager; seddel man (sendt), tir (kladd), ons (returnert) → 3 registrert", async () => {
    const fredag = iso(4);
    mocks.arbeidstid.mockImplementation(async (_org: string, dato: Date) => {
      const d = dato.toISOString().slice(0, 10);
      const dag = dato.getUTCDay();
      if (d === fredag) return { dagsnorm: 7.5, dagensNorm: 0, dagtype: "helligdag" };
      return { dagsnorm: 7.5, dagensNorm: dag === 6 || dag === 0 ? 0 : 7.5, dagtype: dag === 6 ? "lordag" : dag === 0 ? "sondag" : "hverdag" };
    });
    const sedler = [
      { dato: new Date(`${iso(0)}T00:00:00Z`), status: "sent" },
      { dato: new Date(`${iso(1)}T00:00:00Z`), status: "draft" },
      { dato: new Date(`${iso(2)}T00:00:00Z`), status: "returned" },
      { dato: new Date(`${iso(5)}T00:00:00Z`), status: "sent" }, // lørdag: ikke arbeidsdag
    ];
    const pt = { sheetTimer: { findMany: vi.fn(async () => []) }, dailySheet: { findMany: vi.fn(async () => sedler) } } as never;
    const { uke: u } = await lastUkeOvertid(pt, "org", "bruker", new Date(`${iso(2)}T00:00:00Z`));
    expect(u.arbeidsdager).toBe(4);
    expect(u.registrerteDager).toBe(3);
    expect(u.manglerDager).toEqual([iso(1), iso(2), iso(3)]);
  });
});

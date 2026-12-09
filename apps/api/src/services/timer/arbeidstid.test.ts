import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * KARAKTERISERING av `hentEffektivArbeidstid` slik den er FØR L1-B (B6 v3).
 *
 * Orkestrators ufravikelige vilkår (TILLEGG 1/3): serverens nåværende
 * sesong-utledning pinnes grønn FØR normKilde kobles inn, og skal gi SAMME svar
 * etterpå. Testene dekker sommer, vinter, overgang etter periode, delvis
 * overstyring, firma uten kalenderrader og firma uten OrganizationSetting.
 *
 * Prisma mockes; vi styrer `organizationSetting.findUnique` og
 * `arbeidstidsKalender.findFirst` (kalt to ganger: `sommertid_start`, så
 * `sommertid_slutt`). Mocken grener på `where.type`.
 */

const findUnique = vi.fn();
const findFirst = vi.fn();
// H1a: kalenderradene for datoen (helligdag/halvdag/firma_fri) og firmaets helgenormer.
const kalenderFindMany = vi.fn();
const dagtypeNormFindMany = vi.fn();

vi.mock("@sitedoc/db", () => ({
  prisma: {
    organizationSetting: {
      findUnique: (...a: unknown[]) => findUnique(...a),
    },
    arbeidstidsKalender: {
      findFirst: (...a: unknown[]) => findFirst(...a),
      findMany: (...a: unknown[]) => kalenderFindMany(...a),
    },
  },
}));

vi.mock("@sitedoc/db-timer", () => ({
  prismaTimer: {
    dagtypeNorm: {
      findMany: (...a: unknown[]) => dagtypeNormFindMany(...a),
    },
  },
}));

import { hentEffektivArbeidstid } from "./arbeidstid";

const ORG = "11111111-1111-1111-1111-111111111111";
// Fixture-firma fra spec § 3 B6: vinter 07:00–15:00/30 (7,5 t),
// sommer 07:00–15:30/30 (8 t).
// Kalender-firma: utledningen gjelder (normKilde "kalender"). Karakteriserings-
// testene pinner DERIVASJONEN, som er uendret i B6 v3 — fast-grenen er ny (Dag G).
const VINTER_SETTING = {
  standardStartTid: "07:00",
  standardSluttTid: "15:00",
  standardPauseMin: 30,
  standardPauseEtterTimer: 4.0,
  normKilde: "kalender",
  pauseReferanse: "ankomst",
  dagsnorm: 7.5,
};
const SOMMER_RAD = {
  standardStartTid: "07:00",
  standardSluttTid: "15:30",
  pauseMin: 30,
};

/** Sett opp findFirst til å gi `start`/`slutt` basert på where.type. */
function sommertid(
  start: Record<string, unknown> | null,
  slutt: Record<string, unknown> | null,
) {
  findFirst.mockImplementation(
    (args: { where: { type: string } }) =>
      Promise.resolve(args.where.type === "sommertid_start" ? start : slutt),
  );
}

beforeEach(() => {
  findUnique.mockReset();
  findFirst.mockReset();
  kalenderFindMany.mockReset();
  dagtypeNormFindMany.mockReset();
  kalenderFindMany.mockResolvedValue([]);
  dagtypeNormFindMany.mockResolvedValue([]);
});

describe("hentEffektivArbeidstid — karakterisering (før B6 v3)", () => {
  it("vinter: ingen aktiv sommertid → firma-default, 7,5 t", async () => {
    findUnique.mockResolvedValue(VINTER_SETTING);
    sommertid(null, null);
    const r = await hentEffektivArbeidstid(ORG, new Date("2026-01-15T12:00:00Z"));
    expect(r).toMatchObject({
      startTid: "07:00",
      sluttTid: "15:00",
      pauseMin: 30,
      dagsnorm: 7.5,
    });
  });

  it("sommer: aktiv start ≤ dato OG aktiv slutt ≥ dato → sommertids-tider, 8 t", async () => {
    findUnique.mockResolvedValue(VINTER_SETTING);
    sommertid(SOMMER_RAD, { id: "slutt-1" });
    const r = await hentEffektivArbeidstid(ORG, new Date("2026-07-15T12:00:00Z"));
    expect(r).toMatchObject({
      startTid: "07:00",
      sluttTid: "15:30",
      pauseMin: 30,
      dagsnorm: 8,
    });
  });

  it("etter sommerperioden: start finnes (≤ dato) men ingen slutt ≥ dato → tilbake til vinter", async () => {
    findUnique.mockResolvedValue(VINTER_SETTING);
    sommertid(SOMMER_RAD, null); // start funnet, slutt null
    const r = await hentEffektivArbeidstid(ORG, new Date("2026-10-15T12:00:00Z"));
    expect(r.dagsnorm).toBe(7.5);
    expect(r.sluttTid).toBe("15:00");
  });

  it("delvis overstyring: kun sluttTid satt i sommertid-raden → resten fra default", async () => {
    findUnique.mockResolvedValue(VINTER_SETTING);
    sommertid(
      { standardStartTid: null, standardSluttTid: "16:00", pauseMin: null },
      { id: "slutt-1" },
    );
    const r = await hentEffektivArbeidstid(ORG, new Date("2026-07-15T12:00:00Z"));
    expect(r).toMatchObject({
      startTid: "07:00", // fra default (null i raden)
      sluttTid: "16:00", // overstyrt
      pauseMin: 30, // fra default (null i raden)
      dagsnorm: 8.5, // 16:00 − 07:00 − 30 min
    });
  });

  it("firma uten kalenderrader: start-oppslaget gir null → firma-default", async () => {
    findUnique.mockResolvedValue(VINTER_SETTING);
    sommertid(null, null);
    const r = await hentEffektivArbeidstid(ORG, new Date("2026-07-15T12:00:00Z"));
    expect(r.dagsnorm).toBe(7.5);
  });

  it("ingen OrganizationSetting: fallback 07:00–15:00/30, 7,5 t", async () => {
    findUnique.mockResolvedValue(null);
    sommertid(null, null);
    const r = await hentEffektivArbeidstid(ORG, new Date("2026-01-15T12:00:00Z"));
    expect(r).toMatchObject({
      startTid: "07:00",
      sluttTid: "15:00",
      pauseMin: 30,
      dagsnorm: 7.5,
    });
  });
});

describe("hentEffektivArbeidstid — B6 v3 normKilde (V16)", () => {
  const FAST_SETTING = {
    ...VINTER_SETTING,
    normKilde: "fast",
    dagsnorm: 7.5, // lovnorm fra kolonnen
  };

  it("🔴 Dag F (kalender, vinter-dato) → norm 7,5 (sesong-oppslaget lever — FEILER hvis 8)", async () => {
    findUnique.mockResolvedValue(VINTER_SETTING);
    sommertid(SOMMER_RAD, null); // vinter: start finnes men ingen slutt ≥ dato
    const r = await hentEffektivArbeidstid(ORG, new Date("2026-01-15T12:00:00Z"));
    expect(r.normKilde).toBe("kalender");
    expect(r.dagsnorm).toBe(7.5); // IKKE 8
  });

  it("Dag F (kalender, sommer-dato) → norm 8 (sesongjustert)", async () => {
    findUnique.mockResolvedValue(VINTER_SETTING);
    sommertid(SOMMER_RAD, { id: "slutt-1" });
    const r = await hentEffektivArbeidstid(ORG, new Date("2026-07-15T12:00:00Z"));
    expect(r.dagsnorm).toBe(8);
  });

  it("🔴 Dag G (fast, sommer-dato) → lovnorm 7,5 fra kolonnen, sesong IGNORERT (FEILER hvis 8)", async () => {
    findUnique.mockResolvedValue(FAST_SETTING);
    // Om sesong ble lest ville 15:30-sommerdagen gitt 8 — fast skal ignorere den.
    sommertid(SOMMER_RAD, { id: "slutt-1" });
    const r = await hentEffektivArbeidstid(ORG, new Date("2026-07-15T12:00:00Z"));
    expect(r.normKilde).toBe("fast");
    expect(r.dagsnorm).toBe(7.5); // IKKE 8 — kolonnen vinner, sesong ignorert
    expect(r.sluttTid).toBe("15:00"); // standarddagens tider (ikke 15:30)
  });

  it("svaret bærer pauseEtterTimer + pauseReferanse (B3) for én delt kilde", async () => {
    findUnique.mockResolvedValue({
      ...VINTER_SETTING,
      standardPauseEtterTimer: 5,
      pauseReferanse: "fastStart",
    });
    sommertid(null, null);
    const r = await hentEffektivArbeidstid(ORG, new Date("2026-01-15T12:00:00Z"));
    expect(r.pauseEtterTimer).toBe(5);
    expect(r.pauseReferanse).toBe("fastStart");
  });
});

describe("H1a — dagtype og dagens norm (B79/B86)", () => {
  const FAST_SETTING = { ...VINTER_SETTING, normKilde: "fast", dagsnorm: 7.5 };
  // 2026-12-05 = lørdag, 2026-12-06 = søndag, 2026-12-07 = mandag.
  it("🔴 firma uten rader: lørdag og søndag får norm 0, dagsnorm står uendret (FEILER hvis 7,5)", async () => {
    findUnique.mockResolvedValue(FAST_SETTING);
    sommertid(null, null);
    const lor = await hentEffektivArbeidstid(ORG, new Date("2026-12-05T12:00:00Z"));
    expect(lor.dagtype).toBe("lordag");
    expect(lor.dagensNorm).toBe(0);
    expect(lor.dagsnorm).toBe(7.5);
    const son = await hentEffektivArbeidstid(ORG, new Date("2026-12-06T12:00:00Z"));
    expect(son.dagtype).toBe("sondag");
    expect(son.dagensNorm).toBe(0);
  });

  it("hverdag: dagens norm = dagsnorm", async () => {
    findUnique.mockResolvedValue(FAST_SETTING);
    sommertid(null, null);
    const r = await hentEffektivArbeidstid(ORG, new Date("2026-12-07T12:00:00Z"));
    expect(r.dagtype).toBe("hverdag");
    expect(r.dagensNorm).toBe(7.5);
  });

  it("firmaet har lørdag som arbeidsdag: lørdag får dagsnormen (radens tall leses ikke), søndag fortsatt 0", async () => {
    findUnique.mockResolvedValue(FAST_SETTING);
    sommertid(null, null);
    dagtypeNormFindMany.mockResolvedValue([{ dagtype: "lordag", norm: "5.00" }]);
    const lor = await hentEffektivArbeidstid(ORG, new Date("2026-12-05T12:00:00Z"));
    expect(lor.dagensNorm).toBe(7.5);
    const son = await hentEffektivArbeidstid(ORG, new Date("2026-12-06T12:00:00Z"));
    expect(son.dagensNorm).toBe(0);
  });

  it("🔴 RETUR 2: avkrysset lørdag i sommertidsperioden får sommertidsnormen (FEILER hvis radens 7,5 leses)", async () => {
    findUnique.mockResolvedValue(VINTER_SETTING);
    sommertid(SOMMER_RAD, { id: "slutt-1" });
    dagtypeNormFindMany.mockResolvedValue([{ dagtype: "lordag", norm: "7.50" }]);
    const lor = await hentEffektivArbeidstid(ORG, new Date("2026-07-11T12:00:00Z")); // lørdag
    expect(lor.dagtype).toBe("lordag");
    expect(lor.dagensNorm).toBe(8);
  });

  it("helligdag på en hverdag → dagtype helligdag, norm 0", async () => {
    findUnique.mockResolvedValue(FAST_SETTING);
    sommertid(null, null);
    kalenderFindMany.mockResolvedValue([{ type: "helligdag", timerOverstyr: null }]);
    const r = await hentEffektivArbeidstid(ORG, new Date("2026-12-25T12:00:00Z"));
    expect(r.dagtype).toBe("helligdag");
    expect(r.dagensNorm).toBe(0);
    expect(r.dagsnorm).toBe(7.5);
  });

  it("halvdag med timerOverstyr → timene på raden; firma-fri → 0", async () => {
    findUnique.mockResolvedValue(FAST_SETTING);
    sommertid(null, null);
    kalenderFindMany.mockResolvedValue([{ type: "halvdag", timerOverstyr: "4.00" }]);
    const h = await hentEffektivArbeidstid(ORG, new Date("2026-12-23T12:00:00Z"));
    expect(h.dagensNorm).toBe(4);
    kalenderFindMany.mockResolvedValue([{ type: "firma_fri", timerOverstyr: null }]);
    const f = await hentEffektivArbeidstid(ORG, new Date("2026-12-28T12:00:00Z"));
    expect(f.dagensNorm).toBe(0);
  });

  it("kalenderoppslaget er firma-isolert og bare aktive norm-typer", async () => {
    findUnique.mockResolvedValue(FAST_SETTING);
    sommertid(null, null);
    await hentEffektivArbeidstid(ORG, new Date("2026-12-07T12:00:00Z"));
    const where = kalenderFindMany.mock.calls[0]![0].where;
    expect(where.organizationId).toBe(ORG);
    expect(where.aktiv).toBe(true);
    expect(where.type.in).toEqual(["helligdag", "halvdag", "firma_fri"]);
    expect(dagtypeNormFindMany.mock.calls[0]![0].where).toEqual({ organizationId: ORG });
  });
});

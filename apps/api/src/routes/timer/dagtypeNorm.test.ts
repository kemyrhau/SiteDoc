import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * H1a (B79): firmaets norm for lørdag og søndag. Avkrysning av sletter raden (SVAR H1a
 * skjema); bare firmaadministrator leser og lagrer, og alle spørringer er firma-isolert.
 * Drives via createCaller med mocket ctx; tilgangskontroll og timer-modulen mockes.
 */

const autoriserAdminForFirma = vi.fn();
vi.mock("../../trpc/tilgangskontroll", () => ({
  autoriserAdminForFirma: (...a: unknown[]) => autoriserAdminForFirma(...a),
  resolverOrgFraInput: vi.fn(),
}));
vi.mock("../../services/timer", () => ({
  krevTimerAktivert: vi.fn().mockResolvedValue(undefined),
}));

import { dagtypeNormRouter } from "./dagtypeNorm";

const ORG = "11111111-1111-1111-1111-111111111111";

function lagCtx() {
  const dagtypeNorm = {
    findMany: vi.fn().mockResolvedValue([{ dagtype: "lordag", norm: "5.00" }]),
    deleteMany: vi.fn((a: unknown) => ({ op: "delete", a })),
    upsert: vi.fn((a: unknown) => ({ op: "upsert", a })),
  };
  const $transaction = vi.fn().mockResolvedValue([]);
  const ctx = {
    userId: "user-1",
    tokenKilde: null,
    sessionToken: null,
    req: { log: { info: vi.fn(), warn: vi.fn() } },
    nyttSessionTokenForRespons: { value: null },
    prisma: {},
    prismaTimer: { dagtypeNorm, $transaction },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;
  return { ctx, dagtypeNorm, $transaction };
}

beforeEach(() => {
  autoriserAdminForFirma.mockReset();
  autoriserAdminForFirma.mockResolvedValue(undefined);
});

describe("dagtypeNorm.hent", () => {
  it("gir firmaets normer; manglende dag = null (ikke arbeidsdag)", async () => {
    const { ctx, dagtypeNorm } = lagCtx();
    const svar = await dagtypeNormRouter.createCaller(ctx).hent({ organizationId: ORG });
    expect(svar).toEqual({ lordag: 5, sondag: null });
    expect(dagtypeNorm.findMany.mock.calls[0]![0].where.organizationId).toBe(ORG);
    expect(autoriserAdminForFirma).toHaveBeenCalledWith("user-1", ORG);
  });

  it("ikke-admin avvises før DB leses", async () => {
    const { ctx, dagtypeNorm } = lagCtx();
    autoriserAdminForFirma.mockRejectedValue(new Error("FORBIDDEN"));
    await expect(dagtypeNormRouter.createCaller(ctx).hent({ organizationId: ORG })).rejects.toThrow();
    expect(dagtypeNorm.findMany).not.toHaveBeenCalled();
  });
});

describe("dagtypeNorm.lagre", () => {
  it("🔴 avkrysning av (null) sletter raden; et tall upserter — i én transaksjon", async () => {
    const { ctx, dagtypeNorm, $transaction } = lagCtx();
    await dagtypeNormRouter.createCaller(ctx).lagre({ organizationId: ORG, lordag: 6.5, sondag: null });
    expect(dagtypeNorm.upsert).toHaveBeenCalledOnce();
    expect(dagtypeNorm.upsert.mock.calls[0]![0]).toEqual({
      where: { organizationId_dagtype: { organizationId: ORG, dagtype: "lordag" } },
      create: { organizationId: ORG, dagtype: "lordag", norm: 6.5 },
      update: { norm: 6.5 },
    });
    expect(dagtypeNorm.deleteMany).toHaveBeenCalledWith({ where: { organizationId: ORG, dagtype: "sondag" } });
    expect($transaction).toHaveBeenCalledOnce();
  });

  it("ikke-admin avvises; ingen skriving", async () => {
    const { ctx, $transaction } = lagCtx();
    autoriserAdminForFirma.mockRejectedValue(new Error("FORBIDDEN"));
    await expect(
      dagtypeNormRouter.createCaller(ctx).lagre({ organizationId: ORG, lordag: 5, sondag: null }),
    ).rejects.toThrow();
    expect($transaction).not.toHaveBeenCalled();
  });

  it("Zod: norm 0, over 24 og tre desimaler avvises", async () => {
    const { ctx } = lagCtx();
    const c = dagtypeNormRouter.createCaller(ctx);
    await expect(c.lagre({ organizationId: ORG, lordag: 0, sondag: null })).rejects.toThrow();
    await expect(c.lagre({ organizationId: ORG, lordag: 25, sondag: null })).rejects.toThrow();
    await expect(c.lagre({ organizationId: ORG, lordag: 7.125, sondag: null })).rejects.toThrow();
  });
});

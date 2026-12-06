import { describe, it, expect, vi } from "vitest";

/**
 * A5 (én fil pr. annotert bilde, `annotering-ett-bilde-plan.md`): Bilder-modulen får
 * annoteringslaget med hvert bilde. `hentForProsjekt` slår opp vedlegget i dokumentets `data` via
 * `Image.vedleggId`; `data` brukes bare til oppslaget og skal ALDRI ut i svaret (stor JSON, og
 * mer innhold enn bildesiden trenger).
 */

vi.mock("../trpc/tilgangskontroll", () => ({
  verifiserProsjektmedlem: vi.fn().mockResolvedValue(undefined),
  byggTilgangsFilter: vi.fn().mockResolvedValue(null),
}));

import { bildeRouter } from "./bilde";

const PROSJEKT = "cccccccc-cccc-cccc-cccc-cccccccccccc";
const LAG = { fabricVersion: "5.3.0", bredde: 10, hoyde: 10, objekter: [{ type: "circle" }] };
const DATA = {
  f: { vedlegg: [{ id: "v1", type: "bilde", url: "/uploads/o.jpg", originalUrl: "/uploads/o.jpg", annotering: LAG }] },
};

function lagCtx() {
  const findMany = vi.fn(async ({ where }: { where: Record<string, unknown> }) =>
    "checklistId" in where
      ? [{ id: "i1", fileUrl: "/uploads/o.jpg", vedleggId: "v1", checklist: { id: "c1", number: 1, data: DATA } }]
      : [{ id: "i2", fileUrl: "/uploads/t.jpg", vedleggId: null, task: { id: "t1", title: "T", data: DATA } }],
  );
  return {
    userId: "user-1",
    tokenKilde: null,
    sessionToken: null,
    req: { log: { info: vi.fn(), warn: vi.fn() } },
    nyttSessionTokenForRespons: { value: null },
    prisma: { image: { findMany } },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;
}

describe("bilde.hentForProsjekt — annoteringslaget (A5)", () => {
  it("bildet koblet til et vedlegg med lag på originalen får laget; ukoblet bilde får intet", async () => {
    const svar = await bildeRouter.createCaller(lagCtx()).hentForProsjekt({ projectId: PROSJEKT });
    expect(svar.sjekklisteBilder[0]!.lag).toEqual(LAG);
    expect(svar.oppgaveBilder[0]!.lag).toBeUndefined();
  });

  it("🔴 dokumentets data sendes aldri ut; resten av dokumentet er med", async () => {
    const ctx = lagCtx();
    const svar = await bildeRouter.createCaller(ctx).hentForProsjekt({ projectId: PROSJEKT });
    expect(svar.sjekklisteBilder[0]!.checklist).toEqual({ id: "c1", number: 1 });
    expect(svar.oppgaveBilder[0]!.task).toEqual({ id: "t1", title: "T" });
    // Og spørringen ber om data (ellers kunne laget aldri slås opp).
    const sel = ctx.prisma.image.findMany.mock.calls[0][0].include.checklist.select;
    expect(sel.data).toBe(true);
  });
});

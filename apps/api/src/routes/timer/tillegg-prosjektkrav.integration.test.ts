import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@sitedoc/db";
import { prismaTimer } from "@sitedoc/db-timer";
import { prismaMaskin } from "@sitedoc/db-maskin";
import { prismaVarelager } from "@sitedoc/db-varelager";
import { tilleggRouter } from "./tillegg";

/**
 * Vedtak-timer-web.md § Dagskort-modus punkt 10, leveranse A (Kenneth 2026-11-28: «3.ja. Men mange
 * tillegg trenger ikke timerad eller prosjekt. Andre trenger prosjekt og timerad»): tilleggsoppsettet
 * lagrer «Føres mot» pr. type. Mot EKTE Postgres (lokal sandkasse, aldri test/prod).
 *
 * - opprett: valget lagres; utelatt gir «prosjekt»; ukjent verdi avvises av Zod.
 * - oppdater: valget lagres; utelatt lar lagret verdi stå; ukjent verdi avvises og endrer ingenting.
 *
 * All data lages her med faste id-er (prefiks c0d1e5f8) og ryddes i afterAll.
 */

const id = (n: string) => `c0d1e5f8-0000-4000-8000-0000000000${n}`;
const ORG = id("01");
const ADMIN = id("02");

function ctx(userId: string) {
  return {
    prisma,
    prismaMaskin,
    prismaTimer,
    prismaVarelager,
    userId,
    actualUserId: userId,
    imperseringAktiv: false,
    sessionToken: null,
    tokenKilde: null,
    ipAddress: null,
    userAgent: null,
    req: { log: { info: () => {}, warn: () => {}, error: () => {} } },
    nyttSessionTokenForRespons: { value: null },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;
}
const api = () => tilleggRouter.createCaller(ctx(ADMIN));
const lagret = (tid: string) =>
  prismaTimer.tillegg.findUniqueOrThrow({ where: { id: tid }, select: { prosjektkrav: true, navn: true } });

async function ryddOpp() {
  await prismaTimer.tillegg.deleteMany({ where: { organizationId: ORG } });
  await prisma.organizationModule.deleteMany({ where: { organizationId: ORG } });
  await prisma.organizationMember.deleteMany({ where: { organizationId: ORG } });
  await prisma.organization.deleteMany({ where: { id: ORG } });
  await prisma.user.deleteMany({ where: { id: ADMIN } });
}

beforeAll(async () => {
  await ryddOpp();
  await prisma.user.create({ data: { id: ADMIN, email: "pk-admin@sitedoc.test", name: "Admin", role: "user" } });
  await prisma.organization.create({ data: { id: ORG, name: "pk-firma" } });
  await prisma.organizationMember.create({
    data: { userId: ADMIN, organizationId: ORG, status: "aktiv", firmaRoller: ["firma_admin"] },
  });
  await prisma.organizationModule.create({ data: { organizationId: ORG, moduleSlug: "timer", status: "aktiv" } });
});
afterAll(ryddOpp);

const zodFeil = { code: "BAD_REQUEST" };

describe("VAKTTEST 2026-11-28 (Kenneth: «3.ja … Andre trenger prosjekt og timerad») — tilleggsoppsettet lagrer «Føres mot»", () => {
  it("opprett: «Prosjekt og timerad» lagres", async () => {
    const t = await api().opprett({ organizationId: ORG, type: "antall", navn: "Kjøring", prosjektkrav: "prosjekt_og_timerad" });
    expect((await lagret(t.id)).prosjektkrav).toBe("prosjekt_og_timerad");
  });

  it("opprett: «Prosjekt» lagres", async () => {
    const t = await api().opprett({ organizationId: ORG, type: "avhuking", navn: "Smuss", prosjektkrav: "prosjekt" });
    expect((await lagret(t.id)).prosjektkrav).toBe("prosjekt");
  });

  it("opprett: utelatt gir «prosjekt» (dagens oppførsel)", async () => {
    const t = await api().opprett({ organizationId: ORG, type: "avhuking", navn: "Kulde" });
    expect((await lagret(t.id)).prosjektkrav).toBe("prosjekt");
  });

  it("opprett: ukjent verdi avvises av Zod, ingenting lagres", async () => {
    await expect(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      api().opprett({ organizationId: ORG, type: "avhuking", navn: "Ukjent", prosjektkrav: "timerad" as any }),
    ).rejects.toMatchObject(zodFeil);
    expect(await prismaTimer.tillegg.count({ where: { organizationId: ORG, navn: "Ukjent" } })).toBe(0);
  });

  it("oppdater: valget lagres begge veier", async () => {
    const t = await api().opprett({ organizationId: ORG, type: "antall", navn: "Bom" });
    await api().oppdater({ organizationId: ORG, id: t.id, prosjektkrav: "prosjekt_og_timerad" });
    expect((await lagret(t.id)).prosjektkrav).toBe("prosjekt_og_timerad");
    await api().oppdater({ organizationId: ORG, id: t.id, prosjektkrav: "prosjekt" });
    expect((await lagret(t.id)).prosjektkrav).toBe("prosjekt");
  });

  it("oppdater: utelatt lar lagret verdi stå", async () => {
    const t = await api().opprett({ organizationId: ORG, type: "antall", navn: "Ferje", prosjektkrav: "prosjekt_og_timerad" });
    await api().oppdater({ organizationId: ORG, id: t.id, navn: "Ferjebillett" });
    expect(await lagret(t.id)).toEqual({ prosjektkrav: "prosjekt_og_timerad", navn: "Ferjebillett" });
  });

  it("oppdater: ukjent verdi avvises av Zod og endrer ingenting", async () => {
    const t = await api().opprett({ organizationId: ORG, type: "antall", navn: "Diett", prosjektkrav: "prosjekt_og_timerad" });
    await expect(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      api().oppdater({ organizationId: ORG, id: t.id, prosjektkrav: "timerad" as any }),
    ).rejects.toMatchObject(zodFeil);
    expect((await lagret(t.id)).prosjektkrav).toBe("prosjekt_og_timerad");
  });
});

import { randomUUID } from "node:crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@sitedoc/db";
import { prismaTimer } from "@sitedoc/db-timer";
import { prismaMaskin } from "@sitedoc/db-maskin";
import { prismaVarelager } from "@sitedoc/db-varelager";
import { mengdeRouter } from "./mengde";
import { kontraktRouter } from "./kontrakt";
import { kontrollplanRouter } from "./kontrollplan";
import { mannskapRouter } from "./mannskap";
import { hmsRouter } from "./hms";

/**
 * ORDRE modulsjekk på prosjektsider (Kenneth 01.12: «Sider som bare skal finnes når en modul er
 * på, skal selv sjekke modulen, ikke bare menyen. Dette er et hull, ikke en funksjonsendring.»)
 * — serversperra `krevProsjektModul` mot EKTE Postgres (engangs-DB, aldri test/prod).
 *
 * M1  Modulen av → PRECONDITION_FAILED (økonomi, kontrollplan, mannskap/PSI).
 * M2  Negativkontroll: modulen på → svarer som før.
 * M3  Ikke-medlem får fortsatt FORBIDDEN (medlemskap sjekkes først).
 * M4  Unntatt etter avgrensningen svarer også med modulen av: kontrakt.hentForProsjekt,
 *     kontrollplan.hentForByggeplass / hentStatusForProsjekt, hms.hentDokumenter.
 */
const id = (n: string) => `30d5c0e0-0000-4000-8000-0000000000${n}`;
const ORG = id("01");
const ADMIN = id("02");
const FREMMED = id("03");
const P = id("11");
const BP = id("21");
const NR = randomUUID().slice(0, 8);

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

async function settModuler(...slugs: string[]) {
  await prisma.projectModule.deleteMany({ where: { projectId: P } });
  if (slugs.length > 0) {
    await prisma.projectModule.createMany({ data: slugs.map((moduleSlug) => ({ projectId: P, moduleSlug, status: "aktiv" })) });
  }
}

const kode = async (p: Promise<unknown>) => {
  try {
    await p;
    return "OK";
  } catch (e) {
    return (e as { code?: string }).code ?? "UKJENT";
  }
};

async function ryddOpp() {
  await prisma.kontrollplan.deleteMany({ where: { projectId: P } });
  await prisma.ftdKontrakt.deleteMany({ where: { projectId: P } });
  await prisma.projectModule.deleteMany({ where: { projectId: P } });
  await prisma.byggeplass.deleteMany({ where: { projectId: P } });
  await prisma.projectMember.deleteMany({ where: { projectId: P } });
  await prisma.project.deleteMany({ where: { id: P } });
  await prisma.organizationMember.deleteMany({ where: { organizationId: ORG } });
  await prisma.organization.deleteMany({ where: { id: ORG } });
  await prisma.user.deleteMany({ where: { id: { in: [ADMIN, FREMMED] } } });
}

beforeAll(async () => {
  await ryddOpp();
  await prisma.user.createMany({
    data: [
      { id: ADMIN, email: "modulsjekk-admin@sitedoc.test", name: "Admin", role: "user" },
      { id: FREMMED, email: "modulsjekk-fremmed@sitedoc.test", name: "Fremmed", role: "user" },
    ],
  });
  await prisma.organization.create({ data: { id: ORG, name: "Modulsjekk-firma" } });
  await prisma.organizationMember.create({ data: { userId: ADMIN, organizationId: ORG, status: "aktiv" } });
  await prisma.project.create({ data: { id: P, projectNumber: `MODUL-${NR}`, name: "Modulsjekk", primaryOrganizationId: ORG } });
  await prisma.projectMember.create({ data: { userId: ADMIN, projectId: P, role: "admin" } });
  await prisma.byggeplass.create({ data: { id: BP, projectId: P, name: "Bygg A" } });
});

afterAll(async () => {
  await ryddOpp();
});

const mengde = (u = ADMIN) => mengdeRouter.createCaller(ctx(u));
const kontrakt = (u = ADMIN) => kontraktRouter.createCaller(ctx(u));
const kp = (u = ADMIN) => kontrollplanRouter.createCaller(ctx(u));
const mannskap = (u = ADMIN) => mannskapRouter.createCaller(ctx(u));
const hms = (u = ADMIN) => hmsRouter.createCaller(ctx(u));

describe("Serversperre for modulskjulte prosjektsider (krevProsjektModul)", () => {
  it("🔴 M1: modulen av → PRECONDITION_FAILED", async () => {
    await settModuler();
    expect(await kode(mengde().hentPerioder({ projectId: P }))).toBe("PRECONDITION_FAILED");
    expect(await kode(mengde().hentAvviksanalyse({ projectId: P }))).toBe("PRECONDITION_FAILED");
    expect(await kode(kontrakt().opprett({ projectId: P, navn: "K1" }))).toBe("PRECONDITION_FAILED");
    expect(await kode(kp().opprettEllerHent({ projectId: P, byggeplassId: BP }))).toBe("PRECONDITION_FAILED");
    expect(await kode(mannskap().minStatus({ projectId: P }))).toBe("PRECONDITION_FAILED");
    expect(await kontrollplanerPaaProsjektet()).toBe(0);
    expect(await prisma.ftdKontrakt.count({ where: { projectId: P } })).toBe(0);
  });

  it("M2 negativkontroll: modulen på → svarer som før", async () => {
    await settModuler("okonomi", "kontrollplan", "psi");
    expect(await kode(mengde().hentPerioder({ projectId: P }))).toBe("OK");
    expect(await kode(mengde().hentAvviksanalyse({ projectId: P }))).toBe("OK");
    expect(await kode(kp().opprettEllerHent({ projectId: P, byggeplassId: BP }))).toBe("OK");
    expect(await kode(mannskap().minStatus({ projectId: P }))).toBe("OK");
    expect(await kontrollplanerPaaProsjektet()).toBe(1);
  });

  it("modulen arkivert (ikke «aktiv») regnes som av", async () => {
    await settModuler();
    await prisma.projectModule.create({ data: { projectId: P, moduleSlug: "okonomi", status: "arkivert" } });
    expect(await kode(mengde().hentPerioder({ projectId: P }))).toBe("PRECONDITION_FAILED");
  });

  it("M3: ikke-medlem får fortsatt FORBIDDEN, også med modulen av", async () => {
    await settModuler();
    expect(await kode(mengde(FREMMED).hentPerioder({ projectId: P }))).toBe("FORBIDDEN");
    expect(await kode(kp(FREMMED).opprettEllerHent({ projectId: P, byggeplassId: BP }))).toBe("FORBIDDEN");
  });

  it("M4: unntatt etter avgrensningen — svarer også med modulen av", async () => {
    await settModuler();
    expect(await kode(kontrakt().hentForProsjekt({ projectId: P }))).toBe("OK");
    expect(await kode(kp().hentForByggeplass({ byggeplassId: BP }))).toBe("OK");
    expect(await kode(kp().hentStatusForProsjekt({ projectId: P }))).toBe("OK");
    expect(await kode(hms().hentDokumenter({ projectId: P }))).toBe("OK");
  });
});

const kontrollplanerPaaProsjektet = () => prisma.kontrollplan.count({ where: { projectId: P } });

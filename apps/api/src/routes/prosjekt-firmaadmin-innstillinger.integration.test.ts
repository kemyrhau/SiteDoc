import { randomUUID } from "node:crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@sitedoc/db";
import { prismaTimer } from "@sitedoc/db-timer";
import { prismaMaskin } from "@sitedoc/db-maskin";
import { prismaVarelager } from "@sitedoc/db-varelager";
import { prosjektRouter } from "./prosjekt";
import { verifiserAdmin } from "../trpc/tilgangskontroll";

/**
 * Runde 26 funn 3 (Kenneth 2026-12-02: «firmaadmin skal kunne åpne» Prosjektinnstillinger).
 * Mot EKTE Postgres (engangs-DB).
 *
 * F1  `prosjekt.erFirmaAdmin` = true for firmaadmin i prosjektets eierfirma — og serveren
 *     (verifiserAdmin, porten for prosjektoppsettet) slipper vedkommende inn.
 * F2  Negativkontroll: firmaadmin i ET ANNET firma → false, og verifiserAdmin gir FORBIDDEN.
 * F3  Vanlig ansatt (ikke firmaadmin) i eierfirmaet → false.
 */
const id = (n: string) => `f1a0c0e0-0000-4000-8000-0000000000${n}`;
const ORG = id("01");
const ANNET = id("02");
const FADMIN = id("03");
const FREMMED_FADMIN = id("04");
const ANSATT = id("05");
const P = id("11");
const BRUKERE = [FADMIN, FREMMED_FADMIN, ANSATT];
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

async function ryddOpp() {
  await prisma.projectMember.deleteMany({ where: { projectId: P } });
  await prisma.projectOrganization.deleteMany({ where: { projectId: P } });
  await prisma.project.deleteMany({ where: { id: P } });
  await prisma.organizationMember.deleteMany({ where: { organizationId: { in: [ORG, ANNET] } } });
  await prisma.organization.deleteMany({ where: { id: { in: [ORG, ANNET] } } });
  await prisma.user.deleteMany({ where: { id: { in: BRUKERE } } });
}

beforeAll(async () => {
  await ryddOpp();
  await prisma.user.createMany({
    data: BRUKERE.map((u, i) => ({ id: u, email: `fa-${i}-${NR}@sitedoc.test`, name: `FA ${i}`, role: "user" })),
  });
  await prisma.organization.createMany({
    data: [
      { id: ORG, name: `Eierfirma ${NR}` },
      { id: ANNET, name: `Annet firma ${NR}` },
    ],
  });
  await prisma.organizationMember.createMany({
    data: [
      { userId: FADMIN, organizationId: ORG, status: "aktiv", firmaRoller: ["firma_admin"] },
      { userId: ANSATT, organizationId: ORG, status: "aktiv" },
      { userId: FREMMED_FADMIN, organizationId: ANNET, status: "aktiv", firmaRoller: ["firma_admin"] },
    ],
  });
  await prisma.project.create({
    data: { id: P, projectNumber: `FA-${NR}`, name: "Firmaadmin-innstillinger", primaryOrganizationId: ORG },
  });
  await prisma.projectOrganization.create({ data: { projectId: P, organizationId: ORG } });
});

afterAll(async () => {
  await ryddOpp();
});

const erFirmaAdmin = (u: string) => prosjektRouter.createCaller(ctx(u)).erFirmaAdmin({ projectId: P });
const port = async (u: string) => {
  try {
    await verifiserAdmin(u, P);
    return "OK";
  } catch (e) {
    return (e as { code?: string }).code ?? "UKJENT";
  }
};

describe("Firmaadmin åpner Prosjektinnstillinger for eget firmas prosjekt", () => {
  it("🔴 F1: firmaadmin i eierfirmaet → erFirmaAdmin true, og serverporten slipper inn", async () => {
    expect(await erFirmaAdmin(FADMIN)).toBe(true);
    expect(await port(FADMIN)).toBe("OK");
  });

  it("🔴 F2 negativkontroll: firmaadmin i et annet firma → false og FORBIDDEN", async () => {
    expect(await erFirmaAdmin(FREMMED_FADMIN)).toBe(false);
    expect(await port(FREMMED_FADMIN)).toBe("FORBIDDEN");
  });

  it("F3: vanlig ansatt i eierfirmaet (ikke firmaadmin) → false", async () => {
    expect(await erFirmaAdmin(ANSATT)).toBe(false);
  });
});

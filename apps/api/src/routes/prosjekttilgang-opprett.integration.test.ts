import { randomUUID } from "node:crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@sitedoc/db";
import { prismaTimer } from "@sitedoc/db-timer";
import { prismaMaskin } from "@sitedoc/db-maskin";
import { prismaVarelager } from "@sitedoc/db-varelager";
import { prosjektRouter } from "./prosjekt";
import { provisjonerNyAnsattIProsjekter } from "../services/prosjektTilgangEvaluator";

/**
 * ORDRE prosjekttilgang (Kenneth 2026-12-01: «ja, bestill tekstrettingen … og linjen etter
 * prosjektopprettelse som viser hvor mange som fikk tilgang»; 2026-12-02: «bestille 1, 2, 3,
 * rett» — ny ansatt tas bare inn i AKTIVE prosjekter). Mot EKTE Postgres (engangs-DB).
 *
 * T1  `prosjekt.opprett` returnerer `tilgang.lagtTil` = antall nye ProjectMember-rader fra regelen.
 * T2  Regel «manuell» → lagtTil 0; «avdeling» telles i avdelingBehandletSomManuell.
 * T3  VAKTTEST: ny ansatt med regel «alle» blir medlem av aktivt prosjekt, IKKE av avsluttet,
 *     arkivert eller deaktivert.
 */
const id = (n: string) => `7a11c0e0-0000-4000-8000-0000000000${n}`;
const ORG = id("01");
const SADMIN = id("02");
const A1 = id("03");
const A2 = id("04");
const MAN = id("05");
const AVD = id("06");
const NY = id("07");
const AKTIV = id("11");
const AVSLUTTET = id("12");
const ARKIVERT = id("13");
const DEAKTIVERT = id("14");
const FASTE = [AKTIV, AVSLUTTET, ARKIVERT, DEAKTIVERT];
const BRUKERE = [SADMIN, A1, A2, MAN, AVD, NY];
const NR = randomUUID().slice(0, 8);
const opprettet: string[] = [];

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

async function settFirmadefault(verdi: "alle" | "manuell") {
  await prisma.organizationSetting.upsert({
    where: { organizationId: ORG },
    create: { organizationId: ORG, prosjektTilgangDefault: verdi },
    update: { prosjektTilgangDefault: verdi },
  });
}

async function ryddOpp() {
  const prosjekter = [...FASTE, ...opprettet];
  await prisma.projectMember.deleteMany({ where: { projectId: { in: prosjekter } } });
  await prisma.project.deleteMany({ where: { id: { in: prosjekter } } });
  await prisma.organizationSetting.deleteMany({ where: { organizationId: ORG } });
  await prisma.organizationMember.deleteMany({ where: { organizationId: ORG } });
  await prisma.organization.deleteMany({ where: { id: ORG } });
  await prisma.user.deleteMany({ where: { id: { in: BRUKERE } } });
}

beforeAll(async () => {
  await ryddOpp();
  await prisma.user.createMany({
    data: BRUKERE.map((u, i) => ({
      id: u,
      email: `pt-${i}-${NR}@sitedoc.test`,
      name: `PT ${i}`,
      role: u === SADMIN ? "sitedoc_admin" : "user",
    })),
  });
  await prisma.organization.create({ data: { id: ORG, name: `Prosjekttilgang-firma ${NR}` } });
  await prisma.organizationMember.createMany({
    data: [
      { userId: A1, organizationId: ORG, status: "aktiv" },
      { userId: A2, organizationId: ORG, status: "aktiv" },
      { userId: MAN, organizationId: ORG, status: "aktiv", prosjektTilgang: "manuell" },
      { userId: AVD, organizationId: ORG, status: "aktiv", prosjektTilgang: "avdeling" },
    ],
  });
  await prisma.project.createMany({
    data: [
      { id: AKTIV, projectNumber: `PT-A-${NR}`, name: "Aktivt", primaryOrganizationId: ORG, status: "active" },
      { id: AVSLUTTET, projectNumber: `PT-C-${NR}`, name: "Avsluttet", primaryOrganizationId: ORG, status: "completed" },
      { id: ARKIVERT, projectNumber: `PT-R-${NR}`, name: "Arkivert", primaryOrganizationId: ORG, status: "archived" },
      { id: DEAKTIVERT, projectNumber: `PT-D-${NR}`, name: "Deaktivert", primaryOrganizationId: ORG, status: "deactivated" },
    ],
  });
});

afterAll(async () => {
  await ryddOpp();
});

const opprett = async () => {
  const p = (await prosjektRouter.createCaller(ctx(SADMIN)).opprett({
    name: `PT ${NR}`,
    organizationId: ORG,
  })) as unknown as { id: string; tilgang: { lagtTil: number; avdelingBehandletSomManuell: number } };
  opprettet.push(p.id);
  return p;
};

describe("prosjekt.opprett returnerer hvor mange som fikk tilgang", () => {
  it("🔴 T1: regel «alle» → tilgang.lagtTil = antall nye medlemsrader fra regelen", async () => {
    await settFirmadefault("alle");
    const p = await opprett();
    const medlemmer = await prisma.projectMember.findMany({
      where: { projectId: p.id, userId: { in: [A1, A2, MAN, AVD] } },
      select: { userId: true },
    });
    expect(medlemmer.map((m) => m.userId).sort()).toEqual([A1, A2].sort());
    expect(p.tilgang).toEqual({ lagtTil: 2, avdelingBehandletSomManuell: 1 });
  });

  it("T2 negativkontroll: firmadefault «manuell» → lagtTil 0 og ingen automatiske medlemmer", async () => {
    await settFirmadefault("manuell");
    const p = await opprett();
    expect(p.tilgang.lagtTil).toBe(0);
    expect(await prisma.projectMember.count({ where: { projectId: p.id, userId: { in: [A1, A2] } } })).toBe(0);
  });
});

describe("VAKTTEST 2026-12-02 (Kenneth «… rett») — ny ansatt tas bare inn i aktive prosjekter", () => {
  it("🔴 T3: regel «alle» → medlem av aktivt prosjekt, ikke av avsluttet/arkivert/deaktivert", async () => {
    await settFirmadefault("alle");
    await prisma.organizationMember.create({ data: { userId: NY, organizationId: ORG, status: "aktiv" } });
    await provisjonerNyAnsattIProsjekter(prisma, ORG, NY);
    const ider = (await prisma.projectMember.findMany({ where: { userId: NY, projectId: { in: FASTE } } })).map(
      (m) => m.projectId,
    );
    expect(ider).toEqual([AKTIV]);
  });
});

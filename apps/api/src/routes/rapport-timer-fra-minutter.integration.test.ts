import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { randomUUID } from "node:crypto";
import { prisma } from "@sitedoc/db";
import { prismaTimer } from "@sitedoc/db-timer";
import { prismaMaskin } from "@sitedoc/db-maskin";
import { prismaVarelager } from "@sitedoc/db-varelager";
import { rapportRouter } from "./timer/rapport";

/**
 * POST 2026-12-17 (7) B (Kenneth: «egentlig er dette 7,5, ikke 7,49 fordi et sekund ikke kan regnes ut»):
 * rapportens timer regnes fra minuttene (`timerFraMinutter`). Ola 06.12: tur 07:00–07:05 (lagret 0,08),
 * jobb 07:05–14:55 med 30 min pause (lagret 7,33) og hjemtur 14:55–15:00 (lagret 0,08) = 450 min = 7,50 t;
 * lagret sum er 7,49.
 * Ekte Postgres (lokal sandkasse), faste id-er (prefiks 5a5c1e71).
 */

const id = (n: string) => `5a5c1e71-0000-4000-8000-0000000000${n}`;
const ORG = id("01");
const USER = id("02");
const FADMIN = id("03");
const P1 = id("11");
const ORD = id("41");
const AKT = id("42");
const BRUKERE = [USER, FADMIN];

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
const rapport = () => rapportRouter.createCaller(ctx(FADMIN));

const DATO = "2026-12-06";
const periode = { organizationId: ORG, fra: DATO, til: DATO };

async function ryddOpp() {
  const sedler = await prismaTimer.dailySheet.findMany({ where: { userId: { in: BRUKERE } }, select: { id: true } });
  const sids = sedler.map((s) => s.id);
  if (sids.length > 0) {
    for (const t of ["sheet_timer_forslag", "sheet_rad_historikk", "sheet_machines", "sheet_tillegg", "sheet_utlegg", "sheet_timer"]) {
      await prismaTimer.$executeRawUnsafe(`DELETE FROM "timer"."${t}" WHERE sheet_id = ANY($1::text[])`, sids);
    }
    await prismaTimer.dailySheet.deleteMany({ where: { id: { in: sids } } });
  }
  await prismaTimer.lonnsart.deleteMany({ where: { id: ORD } });
  await prismaTimer.aktivitet.deleteMany({ where: { id: AKT } });
  await prisma.projectOrganization.deleteMany({ where: { projectId: P1 } });
  await prisma.projectModule.deleteMany({ where: { projectId: P1 } });
  await prisma.projectMember.deleteMany({ where: { projectId: P1 } });
  await prisma.project.deleteMany({ where: { id: P1 } });
  await prisma.organizationSetting.deleteMany({ where: { organizationId: ORG } });
  await prisma.organizationModule.deleteMany({ where: { organizationId: ORG } });
  await prisma.organizationMember.deleteMany({ where: { organizationId: ORG } });
  await prisma.organization.deleteMany({ where: { id: ORG } });
  await prisma.user.deleteMany({ where: { id: { in: BRUKERE } } });
}

async function seed() {
  await prisma.user.createMany({
    data: [
      { id: USER, email: "minutter-ola@sitedoc.test", name: "Ola", role: "user" },
      { id: FADMIN, email: "minutter-fadmin@sitedoc.test", name: "Lønn", role: "user" },
    ],
  });
  await prisma.organization.create({ data: { id: ORG, name: "Minutt-firma" } });
  await prisma.organizationMember.createMany({
    data: [
      { userId: USER, organizationId: ORG, status: "aktiv" },
      { userId: FADMIN, organizationId: ORG, status: "aktiv", firmaRoller: ["firma_admin"] },
    ],
  });
  await prisma.organizationModule.create({ data: { organizationId: ORG, moduleSlug: "timer", status: "aktiv" } });
  await prisma.organizationSetting.create({ data: { organizationId: ORG } });
  await prisma.project.create({ data: { id: P1, projectNumber: "MIN-1", name: "Minutt P1", primaryOrganizationId: ORG } });
  await prisma.projectOrganization.create({ data: { projectId: P1, organizationId: ORG } });
  await prisma.projectModule.create({ data: { projectId: P1, moduleSlug: "timer", organizationId: ORG, status: "aktiv" } });
  await prisma.projectMember.create({ data: { userId: USER, projectId: P1, role: "member" } });
  await prismaTimer.lonnsart.create({ data: { id: ORD, organizationId: ORG, type: "ordinaer", navn: "Timelønn", erStandardvalg: true, aktiv: true } });
  await prismaTimer.aktivitet.create({ data: { id: AKT, organizationId: ORG, navn: "Grunnarbeid" } });
  const sid = randomUUID();
  await prismaTimer.dailySheet.create({
    data: { id: sid, clientUuid: sid, organizationId: ORG, userId: USER, registrertAvUserId: USER, aktivitetId: AKT, dato: new Date(DATO), status: "accepted" },
  });
  const rad = (fraTid: string, tilTid: string, timer: number, pauseMin: number) =>
    prismaTimer.sheetTimer.create({
      data: { sheetId: sid, projectId: P1, lonnsartId: ORD, aktivitetId: AKT, timer, fraTid, tilTid, pauseMin, attestertStatus: "attestert" },
    });
  await rad("07:00", "07:05", 0.08, 0);
  await rad("07:05", "14:55", 7.33, 30);
  await rad("14:55", "15:00", 0.08, 0);
}

beforeAll(async () => {
  await ryddOpp();
  await seed();
});
afterAll(ryddOpp);

describe("POST 2026-12-17 (7) B — rapportens timer fra minuttene", () => {
  it("🔴 aggregatet (toppkort, ansatt, prosjekt, dag) gir 7,50, ikke 7,49", async () => {
    const r = await rapport().firmaPeriodeRapport(periode);
    expect(r.totalTimer).toBeCloseTo(7.5, 9);
    const a = r.ansatte[0]!;
    expect(a.totalTimer).toBeCloseTo(7.5, 9);
    expect(a.perProsjekt.find((p) => p.prosjektId === P1)!.timer).toBeCloseTo(7.5, 9);
    expect(a.perDag[0]!.timer).toBeCloseTo(7.5, 9);
  });

  it("🔴 eksportveien (kunEksporterbare) gir også 7,50", async () => {
    const r = await rapport().firmaPeriodeRapport({ ...periode, kunEksporterbare: true });
    expect(r.totalTimer).toBeCloseTo(7.5, 9);
  });

  it("🔴 detaljradene er uavrundet fra minuttene; summen er 7,50", async () => {
    const d = await rapport().detaljEksport(periode);
    const timer = d.timerader.map((x) => x.timer).sort((a, b) => a - b);
    expect(timer[0]).toBeCloseTo(5 / 60, 9);
    expect(timer[2]).toBeCloseTo(440 / 60, 9);
    expect(timer.reduce((s, x) => s + x, 0)).toBeCloseTo(7.5, 9);
  });

  it("lagret timer er urørt (7,49)", async () => {
    const rader = await prismaTimer.sheetTimer.findMany({ where: { projectId: P1 } });
    expect(rader.reduce((s, x) => s + Number(x.timer), 0)).toBeCloseTo(7.49, 9);
  });
});

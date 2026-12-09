import { randomUUID } from "node:crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@sitedoc/db";
import { prismaTimer } from "@sitedoc/db-timer";
import { prismaMaskin } from "@sitedoc/db-maskin";
import { prismaVarelager } from "@sitedoc/db-varelager";
import { dagsseddelRouter } from "./timer/dagsseddel";

/**
 * R33-R (Kenneth 2026-12-03 «Ja, egen gruppe «Til retting»»): `hentTilAttesteringFirma` tar
 * `status: "returned"` til fanen «Til retting» — ren lesing, samme firma- og prosjektisolering.
 * Mot EKTE Postgres (lokal engangs-DB, aldri test/prod). Faste id-er (prefiks 33f0e7a0), ryddes.
 *
 * R1  «returned» gir firmaets returnerte dag — ikke den sendte, ikke den attesterte.
 * R2  Firmaisolering: et annet firmas returnerte dag på et felles prosjekt står ikke i lista
 *     (rød når `organizationId`-filteret fjernes). Det andre firmaet ser sin egen.
 * R3  Ny sending: dagen flytter fra «returned» til «sent».
 */

const id = (n: string) => `33f0e7a0-0000-4000-8000-0000000000${n}`;
const ORG = id("01");
const ORGX = id("02");
const ANSATT = id("03");
const FADMIN = id("04");
const ANSATTX = id("05");
const FADMINX = id("06");
const PJ = id("11"); // eid av ORG, ORGX deltaker (felles prosjekt)
const ORD = id("41");
const ORDX = id("42");
const AKT = id("43");
const AKTX = id("44");

const BRUKERE = [ANSATT, FADMIN, ANSATTX, FADMINX];
const ORGER = [ORG, ORGX];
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
const dag = (userId: string) => dagsseddelRouter.createCaller(ctx(userId));
const liste = async (userId: string, organizationId: string, status: "sent" | "accepted" | "returned") =>
  (
    (await dag(userId).hentTilAttesteringFirma({
      organizationId,
      fraOgMed: "2026-11-02",
      tilOgMed: "2026-11-08",
      status,
    })) as unknown as { id: string }[]
  ).map((s) => s.id);

let datoTeller = 0;
async function nySedel(status: "sent" | "accepted" | "returned", org = ORG, userId = ANSATT) {
  const sid = randomUUID();
  await prismaTimer.dailySheet.create({
    data: {
      id: sid,
      clientUuid: sid,
      organizationId: org,
      userId,
      registrertAvUserId: userId,
      aktivitetId: org === ORG ? AKT : AKTX,
      dato: new Date(Date.UTC(2026, 10, 2) + (datoTeller++ % 7) * 86_400_000),
      status,
    },
  });
  await prismaTimer.sheetTimer.create({
    data: {
      sheetId: sid, projectId: PJ, lonnsartId: org === ORG ? ORD : ORDX, aktivitetId: org === ORG ? AKT : AKTX,
      fraTid: "07:00", tilTid: "09:00", timer: 2,
      attestertStatus: status === "returned" ? "returnert" : status === "accepted" ? "attestert" : "pending",
    },
  });
  return sid;
}

async function ryddOpp() {
  const sids = (await prismaTimer.dailySheet.findMany({ where: { userId: { in: BRUKERE } }, select: { id: true } })).map((s) => s.id);
  if (sids.length > 0) {
    for (const t of ["sheet_timer_forslag", "sheet_rad_historikk", "sheet_machines", "sheet_tillegg", "sheet_utlegg", "sheet_timer"]) {
      await prismaTimer.$executeRawUnsafe(`DELETE FROM "timer"."${t}" WHERE sheet_id = ANY($1::text[])`, sids);
    }
    await prismaTimer.dailySheet.deleteMany({ where: { id: { in: sids } } });
  }
  await prismaTimer.lonnsart.deleteMany({ where: { id: { in: [ORD, ORDX] } } });
  await prismaTimer.aktivitet.deleteMany({ where: { id: { in: [AKT, AKTX] } } });
  await prisma.activity.deleteMany({ where: { actorUserId: { in: BRUKERE } } });
  await prisma.projectOrganization.deleteMany({ where: { projectId: PJ } });
  await prisma.projectMember.deleteMany({ where: { projectId: PJ } });
  await prisma.project.deleteMany({ where: { id: PJ } });
  await prisma.organizationSetting.deleteMany({ where: { organizationId: { in: ORGER } } });
  await prisma.organizationModule.deleteMany({ where: { organizationId: { in: ORGER } } });
  await prisma.organizationMember.deleteMany({ where: { organizationId: { in: ORGER } } });
  await prisma.organization.deleteMany({ where: { id: { in: ORGER } } });
  await prisma.user.deleteMany({ where: { id: { in: BRUKERE } } });
}

let S_RET = "";
let S_SENT = "";
let S_ATT = "";
let S_X_RET = "";

beforeAll(async () => {
  await ryddOpp();
  await prisma.user.createMany({
    data: [
      { id: ANSATT, email: "r33r-ansatt@sitedoc.test", name: "Ansatt", role: "user" },
      { id: FADMIN, email: "r33r-fadmin@sitedoc.test", name: "Lønn", role: "user" },
      { id: ANSATTX, email: "r33r-ansattx@sitedoc.test", name: "Ansatt X", role: "user" },
      { id: FADMINX, email: "r33r-fadminx@sitedoc.test", name: "Lønn X", role: "user" },
    ],
  });
  await prisma.organization.createMany({ data: [{ id: ORG, name: "R33R firma" }, { id: ORGX, name: "R33R annet firma" }] });
  await prisma.organizationMember.createMany({
    data: [
      { userId: ANSATT, organizationId: ORG, status: "aktiv", ansattnummer: "R-1" },
      { userId: FADMIN, organizationId: ORG, status: "aktiv", firmaRoller: ["firma_admin"] },
      { userId: ANSATTX, organizationId: ORGX, status: "aktiv", ansattnummer: "X-1" },
      { userId: FADMINX, organizationId: ORGX, status: "aktiv", firmaRoller: ["firma_admin"] },
    ],
  });
  await prisma.organizationModule.createMany({ data: ORGER.map((o) => ({ organizationId: o, moduleSlug: "timer", status: "aktiv" })) });
  await prisma.organizationSetting.createMany({ data: ORGER.map((o) => ({ organizationId: o })) });
  await prisma.project.create({ data: { id: PJ, projectNumber: `R33R-${NR}`, name: "Felles bygg", primaryOrganizationId: ORG } });
  await prisma.projectOrganization.create({ data: { projectId: PJ, organizationId: ORGX } });
  await prismaTimer.lonnsart.createMany({
    data: [
      { id: ORD, organizationId: ORG, type: "ordinaer", navn: "Timelønn", erStandardvalg: true, aktiv: true },
      { id: ORDX, organizationId: ORGX, type: "ordinaer", navn: "Timelønn", erStandardvalg: true, aktiv: true },
    ],
  });
  await prismaTimer.aktivitet.createMany({
    data: [
      { id: AKT, organizationId: ORG, navn: "Bygg" },
      { id: AKTX, organizationId: ORGX, navn: "Bygg" },
    ],
  });

  S_RET = await nySedel("returned");
  S_SENT = await nySedel("sent");
  S_ATT = await nySedel("accepted");
  S_X_RET = await nySedel("returned", ORGX, ANSATTX);
});

afterAll(async () => {
  await ryddOpp();
});

describe("R33-R — «Til retting»: hentTilAttesteringFirma med status «returned»", () => {
  it("R1: «returned» gir firmaets returnerte dag — ikke den sendte eller den attesterte", async () => {
    const ider = await liste(FADMIN, ORG, "returned");
    expect(ider).toContain(S_RET);
    expect(ider).not.toContain(S_SENT);
    expect(ider).not.toContain(S_ATT);
    expect(await liste(FADMIN, ORG, "sent")).not.toContain(S_RET);
  });

  it("🔴 R2: et annet firmas returnerte dag på et felles prosjekt står ikke i lista", async () => {
    expect(await liste(FADMIN, ORG, "returned")).toEqual([S_RET]);
    // Det andre firmaet ser sin egen, og ikke vår.
    expect(await liste(FADMINX, ORGX, "returned")).toEqual([S_X_RET]);
  });

  it("R3: sendt på nytt — dagen flytter fra «returned» til «sent»", async () => {
    await prismaTimer.dailySheet.update({ where: { id: S_RET }, data: { status: "sent" } });
    try {
      expect(await liste(FADMIN, ORG, "returned")).toEqual([]);
      expect(await liste(FADMIN, ORG, "sent")).toContain(S_RET);
    } finally {
      await prismaTimer.dailySheet.update({ where: { id: S_RET }, data: { status: "returned" } });
    }
  });
});

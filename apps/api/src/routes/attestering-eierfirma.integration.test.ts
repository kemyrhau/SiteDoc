import { randomUUID } from "node:crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@sitedoc/db";
import { prismaTimer } from "@sitedoc/db-timer";
import { prismaMaskin } from "@sitedoc/db-maskin";
import { prismaVarelager } from "@sitedoc/db-varelager";
import { dagsseddelRouter } from "./timer/dagsseddel";

/**
 * Ordre 2026-11-30 (Kenneth: «Ja, bestill») — attesteringskøen tar med firmaets egne prosjekter
 * uten deltakerrad. `seedInterneProsjekter` oppretter «Internt arbeid» o.l. med bare
 * `primaryOrganizationId` (ingen `ProjectOrganization`), så firma-admins kø (`hentTilAttesteringFirma`,
 * omfang «alle») må bruke eier ∪ deltaker (`prosjektTilhørerFirmaWhere`), som prosjektvelgeren.
 * Mot EKTE Postgres (lokal engangs-DB, aldri test/prod). Faste id-er (prefiks e1e5f1a0), ryddes.
 *
 * E1  Sedel med bare rader på et prosjekt firmaet eier uten deltakerrad står i firma-admins kø.
 * E2  Sedel med bare fravær uten prosjekt står i køen også når firmaet ikke har noen prosjekter
 *     (eid eller deltaker) — ingen tidlig `return []`.
 * E3  Negativkontroll: rad på et annet firmas prosjekt uten deltakerrad for firmaet → ikke i køen.
 * E4  Prosjektleder-omfang er uendret: sine prosjekter, ikke sedler med bare fravær.
 */

const id = (n: string) => `e1e5f1a0-0000-4000-8000-0000000000${n}`;
const ORG = id("01");
const ORGX = id("02"); // et annet firma
const ANSATT = id("03");
const FADMIN = id("04"); // firma-admin i ORG
const LEDER = id("05"); // admin på PI, aktiv i ORG
const PI = id("11"); // «Internt arbeid»: eid av ORG, ingen ProjectOrganization
const PX = id("12"); // eid av ORGX, ingen ProjectOrganization for ORG
const ORD = id("41");
const FRAV = id("42");
const AKT = id("43");
const ORG0 = id("06"); // firma uten noen prosjekter
const ANSATT0 = id("07");
const FADMIN0 = id("08");
const FRAV0 = id("44");
const AKT0 = id("45");

const BRUKERE = [ANSATT, FADMIN, LEDER, ANSATT0, FADMIN0];
const PROSJEKTER = [PI, PX];
const ORGER = [ORG, ORGX, ORG0];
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
const UKE = { fraOgMed: "2026-11-02", tilOgMed: "2026-11-08", status: ["sent", "accepted"] as ("sent" | "accepted")[] };
const liste = async (userId: string, organizationId = ORG) =>
  ((await dag(userId).hentTilAttesteringFirma({ organizationId, ...UKE })) as unknown as { id: string }[]).map((s) => s.id);

let datoTeller = 0;
async function nySedel(org = ORG, userId = ANSATT) {
  const sid = randomUUID();
  await prismaTimer.dailySheet.create({
    data: {
      id: sid,
      clientUuid: sid,
      organizationId: org,
      userId,
      registrertAvUserId: userId,
      aktivitetId: org === ORG0 ? AKT0 : AKT,
      dato: new Date(Date.UTC(2026, 10, 2) + (datoTeller++ % 7) * 86_400_000),
      status: "sent",
    },
  });
  return sid;
}
const arbeid = (sheetId: string, projectId: string) =>
  prismaTimer.sheetTimer.create({ data: { sheetId, projectId, lonnsartId: ORD, aktivitetId: AKT, fraTid: "07:00", tilTid: "09:00", timer: 2 } });
const fravaer = (sheetId: string, org = ORG) =>
  prismaTimer.sheetTimer.create({
    data: { sheetId, projectId: null, utenProsjekt: true, lonnsartId: org === ORG0 ? FRAV0 : FRAV, aktivitetId: org === ORG0 ? AKT0 : AKT, timer: 7.5 },
  });

async function ryddOpp() {
  const sids = (await prismaTimer.dailySheet.findMany({ where: { userId: { in: BRUKERE } }, select: { id: true } })).map((s) => s.id);
  if (sids.length > 0) {
    for (const t of ["sheet_timer_forslag", "sheet_rad_historikk", "sheet_machines", "sheet_tillegg", "sheet_utlegg", "sheet_timer"]) {
      await prismaTimer.$executeRawUnsafe(`DELETE FROM "timer"."${t}" WHERE sheet_id = ANY($1::text[])`, sids);
    }
    await prismaTimer.dailySheet.deleteMany({ where: { id: { in: sids } } });
  }
  await prismaTimer.lonnsart.deleteMany({ where: { id: { in: [ORD, FRAV, FRAV0] } } });
  await prismaTimer.aktivitet.deleteMany({ where: { id: { in: [AKT, AKT0] } } });
  await prisma.activity.deleteMany({ where: { actorUserId: { in: BRUKERE } } });
  await prisma.projectOrganization.deleteMany({ where: { projectId: { in: PROSJEKTER } } });
  await prisma.projectMember.deleteMany({ where: { projectId: { in: PROSJEKTER } } });
  await prisma.project.deleteMany({ where: { id: { in: PROSJEKTER } } });
  await prisma.organizationSetting.deleteMany({ where: { organizationId: { in: ORGER } } });
  await prisma.organizationModule.deleteMany({ where: { organizationId: { in: ORGER } } });
  await prisma.organizationMember.deleteMany({ where: { organizationId: { in: ORGER } } });
  await prisma.organization.deleteMany({ where: { id: { in: ORGER } } });
  await prisma.user.deleteMany({ where: { id: { in: BRUKERE } } });
}

let S_INTERN = "";
let S_FRAV = "";
let S_ANNET = "";
let S_FRAV0 = "";

beforeAll(async () => {
  await ryddOpp();
  await prisma.user.createMany({
    data: [
      { id: ANSATT, email: "eierfirma-ansatt@sitedoc.test", name: "Ansatt", role: "user" },
      { id: FADMIN, email: "eierfirma-fadmin@sitedoc.test", name: "Lønn", role: "user" },
      { id: LEDER, email: "eierfirma-leder@sitedoc.test", name: "Leder", role: "user" },
      { id: ANSATT0, email: "eierfirma-ansatt0@sitedoc.test", name: "Ansatt 0", role: "user" },
      { id: FADMIN0, email: "eierfirma-fadmin0@sitedoc.test", name: "Lønn 0", role: "user" },
    ],
  });
  await prisma.organization.createMany({
    data: [{ id: ORG, name: "Eierfirma" }, { id: ORGX, name: "Annet firma" }, { id: ORG0, name: "Firma uten prosjekter" }],
  });
  await prisma.organizationMember.createMany({
    data: [
      { userId: ANSATT, organizationId: ORG, status: "aktiv", ansattnummer: "E-1" },
      { userId: FADMIN, organizationId: ORG, status: "aktiv", firmaRoller: ["firma_admin"] },
      { userId: LEDER, organizationId: ORG, status: "aktiv" },
      { userId: ANSATT0, organizationId: ORG0, status: "aktiv", ansattnummer: "0-1" },
      { userId: FADMIN0, organizationId: ORG0, status: "aktiv", firmaRoller: ["firma_admin"] },
    ],
  });
  await prisma.organizationModule.createMany({ data: ORGER.map((o) => ({ organizationId: o, moduleSlug: "timer", status: "aktiv" })) });
  await prisma.organizationSetting.createMany({ data: ORGER.map((o) => ({ organizationId: o })) });
  // Som `seedInterneProsjekter`: bare primaryOrganizationId, ingen ProjectOrganization.
  await prisma.project.createMany({
    data: [
      { id: PI, projectNumber: `EIER-I-${NR}`, name: "Internt arbeid", type: "internt", primaryOrganizationId: ORG },
      { id: PX, projectNumber: `EIER-X-${NR}`, name: "Annet firmas bygg", primaryOrganizationId: ORGX },
    ],
  });
  await prisma.projectMember.create({ data: { userId: LEDER, projectId: PI, role: "admin" } });
  await prismaTimer.lonnsart.createMany({
    data: [
      { id: ORD, organizationId: ORG, type: "ordinaer", navn: "Timelønn", erStandardvalg: true, aktiv: true },
      { id: FRAV, organizationId: ORG, type: "fravaer", navn: "Egenmelding", aktiv: true },
      { id: FRAV0, organizationId: ORG0, type: "fravaer", navn: "Egenmelding", aktiv: true },
    ],
  });
  await prismaTimer.aktivitet.createMany({
    data: [
      { id: AKT, organizationId: ORG, navn: "Internt" },
      { id: AKT0, organizationId: ORG0, navn: "Internt" },
    ],
  });

  S_INTERN = await nySedel();
  await arbeid(S_INTERN, PI);
  S_FRAV = await nySedel();
  await fravaer(S_FRAV);
  S_ANNET = await nySedel();
  await arbeid(S_ANNET, PX);
  S_FRAV0 = await nySedel(ORG0, ANSATT0);
  await fravaer(S_FRAV0, ORG0);
});

afterAll(async () => {
  await ryddOpp();
});

describe("Attesteringskøen — firmaets egne prosjekter uten deltakerrad", () => {
  it("forutsetning: firmaet har ingen deltakerrad (ProjectOrganization) i det hele tatt", async () => {
    expect(await prisma.projectOrganization.count({ where: { organizationId: ORG } })).toBe(0);
  });

  it("🔴 E1: sedel på «Internt arbeid» (eid av firmaet, uten deltakerrad) står i firma-admins kø", async () => {
    expect(await liste(FADMIN)).toContain(S_INTERN);
  });

  it("🔴 E2: sedel med bare fravær uten prosjekt står i køen — også i et firma uten noen prosjekter", async () => {
    expect(await liste(FADMIN)).toContain(S_FRAV);
    expect(await prisma.project.count({ where: { OR: [{ primaryOrganizationId: ORG0 }, { projectOrganizations: { some: { organizationId: ORG0 } } }] } })).toBe(0);
    expect(await liste(FADMIN0, ORG0)).toEqual([S_FRAV0]);
  });

  it("E3 negativkontroll: rad på et annet firmas prosjekt uten deltakerrad for firmaet er ikke i køen", async () => {
    expect(await liste(FADMIN)).not.toContain(S_ANNET);
  });

  it("E4: prosjektleder-omfanget er uendret — sine prosjekter, ikke bare fravær, ikke andres", async () => {
    const ider = await liste(LEDER);
    expect(ider).toContain(S_INTERN);
    expect(ider).not.toContain(S_FRAV);
    expect(ider).not.toContain(S_ANNET);
  });
});

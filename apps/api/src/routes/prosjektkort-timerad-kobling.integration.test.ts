import { randomUUID } from "node:crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@sitedoc/db";
import { prismaTimer } from "@sitedoc/db-timer";
import { prismaMaskin } from "@sitedoc/db-maskin";
import { prismaVarelager } from "@sitedoc/db-varelager";
import { dagsseddelRouter } from "./timer/dagsseddel";
import { sikreKortId } from "../services/timer/kortId";

/**
 * Prosjektkort (web): tillegg og utlegg ført fra en jobb kobles til jobbens første arbeidsrad.
 * Kenneth 2026-11-30: «er det noe i prosjektkort på web som må sjekkes mot dagskort?» ·
 * «Ja, bestill runden». Før rettingen sendte vinduene ingen `sheetTimerId`, så det som følger
 * timeraden (`tilleggUtleggFoelgerProsjekt`, `lesDelOppKoblet`) fant dem ikke. Nå sender de
 * `jobbKobling(jobb)` (`timer/[id]/page.tsx`); testene fører det samme.
 * Mot EKTE Postgres (lokal sandkasse, aldri test/prod). Prefiks 5a5e0009, ryddes i afterAll.
 */

const id = (n: string) => `5a5e0009-0000-4000-8000-0000000000${n}`;
const ORG = id("01");
const USER = id("02");
const USER2 = id("03");
const ADMIN = id("04");
const P1 = id("11");
const P2 = id("12");
const BYGGEPLASS_1 = id("21");
const ECO_1 = id("31");
const ECO_2 = id("32");
const ECO_P2 = id("33");
const ORD = id("41");
const REISE = id("42");
const AKT = id("43");
const TILLEGG = id("44");
const KATEGORI = id("45");
const MASKIN = id("51");
const DOEGN = id("52");
const VARE = id("61");

const BRUKERE = [USER, USER2, ADMIN];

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
  const sedler = await prismaTimer.dailySheet.findMany({
    where: { userId: { in: BRUKERE } },
    select: { id: true },
  });
  const sids = sedler.map((s) => s.id);
  if (sids.length > 0) {
    for (const t of [
      "sheet_timer_forslag",
      "sheet_rad_historikk",
      "sheet_machines",
      "sheet_tillegg",
      "sheet_utlegg",
      "sheet_timer",
    ]) {
      await prismaTimer.$executeRawUnsafe(`DELETE FROM "timer"."${t}" WHERE sheet_id = ANY($1::text[])`, sids);
    }
    await prismaTimer.dailySheet.deleteMany({ where: { id: { in: sids } } });
  }
  await prismaVarelager.vareforbruk.deleteMany({ where: { registrertAvUserId: { in: BRUKERE } } });
  await prismaVarelager.vare.deleteMany({ where: { id: VARE } });
  await prismaMaskin.equipment.deleteMany({ where: { id: { in: [MASKIN, DOEGN] } } });
  await prismaTimer.lonnsart.deleteMany({ where: { id: { in: [ORD, REISE] } } });
  await prismaTimer.aktivitet.deleteMany({ where: { id: AKT } });
  await prismaTimer.tillegg.deleteMany({ where: { id: TILLEGG } });
  await prismaTimer.expenseCategory.deleteMany({ where: { id: KATEGORI } });
  await prisma.activity.deleteMany({ where: { actorUserId: { in: BRUKERE } } });
  await prisma.externalCostObject.deleteMany({ where: { id: { in: [ECO_1, ECO_2, ECO_P2] } } });
  await prisma.byggeplass.deleteMany({ where: { id: BYGGEPLASS_1 } });
  await prisma.projectModule.deleteMany({ where: { projectId: { in: [P1, P2] } } });
  await prisma.projectMember.deleteMany({ where: { projectId: { in: [P1, P2] } } });
  await prisma.project.deleteMany({ where: { id: { in: [P1, P2] } } });
  await prisma.organizationSetting.deleteMany({ where: { organizationId: ORG } });
  await prisma.organizationModule.deleteMany({ where: { organizationId: ORG } });
  await prisma.organizationMember.deleteMany({ where: { organizationId: ORG } });
  await prisma.organization.deleteMany({ where: { id: ORG } });
  await prisma.user.deleteMany({ where: { id: { in: BRUKERE } } });
}

async function seed() {
  await prisma.user.createMany({
    data: [
      { id: USER, email: "pk-kobling-1@sitedoc.test", name: "Arbeider Én", role: "user" },
      { id: USER2, email: "pk-kobling-2@sitedoc.test", name: "Arbeider To", role: "user" },
      { id: ADMIN, email: "pk-kobling-admin@sitedoc.test", name: "Admin", role: "sitedoc_admin" },
    ],
  });
  await prisma.organization.create({ data: { id: ORG, name: "PK kobling-firma" } });
  await prisma.organizationMember.createMany({
    data: [
      { userId: USER, organizationId: ORG, status: "aktiv" },
      { userId: USER2, organizationId: ORG, status: "aktiv" },
    ],
  });
  await prisma.organizationModule.createMany({
    data: [
      { organizationId: ORG, moduleSlug: "timer", status: "aktiv" },
      { organizationId: ORG, moduleSlug: "varelager", status: "aktiv" },
      { organizationId: ORG, moduleSlug: "maskin", status: "aktiv" },
    ],
  });
  await prisma.organizationSetting.create({
    data: { organizationId: ORG, reiseLonnsartId: REISE, tillattRedigerVedAttestering: true, timerRegistreringsmodus: "prosjektkort" },
  });
  await prisma.project.createMany({
    data: [
      { id: P1, projectNumber: "PK-1", name: "PK P1", primaryOrganizationId: ORG },
      { id: P2, projectNumber: "PK-2", name: "PK P2", primaryOrganizationId: ORG },
    ],
  });
  await prisma.projectMember.createMany({
    data: [USER, USER2].flatMap((u) => [
      { userId: u, projectId: P1, role: "member" },
      { userId: u, projectId: P2, role: "member" },
    ]),
  });
  await prisma.projectModule.createMany({
    data: [P1, P2].flatMap((p) => [
      { projectId: p, moduleSlug: "timer", organizationId: ORG, status: "aktiv" },
      { projectId: p, moduleSlug: "varelager", organizationId: ORG, status: "aktiv" },
    ]),
  });
  await prisma.byggeplass.create({ data: { id: BYGGEPLASS_1, projectId: P1, name: "PK B1" } });
  await prisma.externalCostObject.createMany({
    data: [
      { id: ECO_1, organizationId: ORG, projectId: P1, proAdmId: "PK-E1", kortNavn: "Grøft", kilde: "manuell", opprettetAvUserId: ADMIN },
      { id: ECO_2, organizationId: ORG, projectId: P1, proAdmId: "PK-E2", kortNavn: "Vei", kilde: "manuell", opprettetAvUserId: ADMIN },
      { id: ECO_P2, organizationId: ORG, projectId: P2, proAdmId: "PK-E3", kortNavn: "B12", kilde: "manuell", opprettetAvUserId: ADMIN },
    ],
  });
  await prismaTimer.lonnsart.createMany({
    data: [
      { id: ORD, organizationId: ORG, type: "ordinaer", navn: "Timelønn", erStandardvalg: true, aktiv: true },
      { id: REISE, organizationId: ORG, type: "ordinaer", navn: "Reisetid", aktiv: true },
    ],
  });
  await prismaTimer.aktivitet.create({ data: { id: AKT, organizationId: ORG, navn: "Grunnarbeid" } });
  await prismaTimer.tillegg.create({ data: { id: TILLEGG, organizationId: ORG, navn: "Smuss", type: "avhuking" } });
  await prismaTimer.expenseCategory.create({
    data: { id: KATEGORI, organizationId: ORG, navn: "Parkering", ordning: "utlegg" },
  });
  await prismaMaskin.equipment.createMany({
    data: [
      { id: MASKIN, organizationId: ORG, kategori: "anleggsmaskin", type: "gravemaskin", utleieEnhet: "time" },
      { id: DOEGN, organizationId: ORG, kategori: "anleggsmaskin", type: "hoppetusse", utleieEnhet: "doegn" },
    ],
  });
  await prismaVarelager.vare.create({ data: { id: VARE, organizationId: ORG, navn: "Pukk 6-32", enhet: "tonn" } });
}

const dag = (userId = USER) => dagsseddelRouter.createCaller(ctx(userId));

let datoTeller = 0;
function nyDato(): string {
  return new Date(Date.UTC(2026, 10, 1) + datoTeller++ * 86_400_000).toISOString().slice(0, 10);
}

/**
 * Prosjektkort-sedel: jobben r1 07–15 i P1 (kort K). Tillegg og utlegg føres som web gjør fra
 * jobben: prosjekt, underprosjekt, jobbens kort-id og jobbens arbeidsrad. `utenKobling` = rader
 * ført før rettingen (ingen timerad).
 */
async function oppsett(status: "draft" | "sent", utenKobling = false) {
  const sid = randomUUID();
  const dato = nyDato();
  await prismaTimer.dailySheet.create({
    data: {
      id: sid, clientUuid: sid, organizationId: ORG, userId: USER, registrertAvUserId: USER,
      aktivitetId: AKT, dato: new Date(dato), status: "draft",
    },
  });
  const r1 = await prismaTimer.sheetTimer.create({
    data: {
      sheetId: sid, projectId: P1, lonnsartId: ORD, aktivitetId: AKT, fraTid: "07:00", tilTid: "15:00",
      timer: 8, attestertStatus: "pending", externalCostObjectId: ECO_1,
    },
  });
  await sikreKortId(prismaTimer, sid);
  const kort = (await prismaTimer.sheetTimer.findUniqueOrThrow({ where: { id: r1.id } })).kortId!;
  const tl = (await dag().tilfoyTilleggRad({
    sheetId: sid, projectId: P1, tilleggId: TILLEGG, antall: 1, externalCostObjectId: ECO_1, kortId: kort,
    ...(utenKobling ? {} : { sheetTimerId: r1.id }),
  })) as { id: string };
  const ul = (await dag().tilfoyUtleggRad({
    sheetId: sid, projectId: P1, expenseCategoryId: KATEGORI, belop: 120, externalCostObjectId: ECO_1, kortId: kort,
    ...(utenKobling ? {} : { sheetTimerId: r1.id }),
  })) as { id: string };
  if (status === "sent") {
    await prismaTimer.dailySheet.update({ where: { id: sid }, data: { status: "sent" } });
    await prismaTimer.sheetTillegg.update({ where: { id: tl.id }, data: { attestertStatus: "pending" } });
  }
  return { sid, dato, r1: r1.id, kort, tl: tl.id, ul: ul.id };
}

const les = async (o: { tl: string; ul: string }) => {
  const [tl, ul] = await Promise.all([
    prismaTimer.sheetTillegg.findUniqueOrThrow({ where: { id: o.tl }, select: { projectId: true, sheetTimerId: true } }),
    prismaTimer.sheetUtlegg.findUniqueOrThrow({ where: { id: o.ul }, select: { projectId: true, sheetTimerId: true } }),
  ]);
  return { tl, ul };
};

beforeAll(async () => {
  await ryddOpp();
  await seed();
});
afterAll(ryddOpp);

describe("Prosjektkort: tillegg og utlegg ført fra en jobb følger jobbens timerad (Kenneth 2026-11-30: «Ja, bestill runden»)", () => {
  it("føring fra jobben: tillegg og utlegg er koblet til jobbens arbeidsrad", async () => {
    const o = await oppsett("draft");
    const { tl, ul } = await les(o);
    expect(tl.sheetTimerId).toBe(o.r1);
    expect(ul.sheetTimerId).toBe(o.r1);
  });

  // Rader ført før rettingen har ingen kobling og følger ikke. Hva som skjer med dem, ligger hos
  // Kenneth (backfill eller ingenting); testen viser dagens tilstand.
  it("rader ført før rettingen (uten kobling) blir stående på P1 ved prosjektbytte", async () => {
    const o = await oppsett("sent", true);
    await dag(ADMIN).redigerSedelRader({
      sheetId: o.sid,
      nyeRader: {
        timer: [{
          originalId: o.r1, projectId: P2, lonnsartId: ORD, aktivitetId: AKT, fraTid: "07:00", tilTid: "15:00",
          timer: 8, pauseMin: 0, byggeplassId: null, externalCostObjectId: ECO_P2,
        }],
        tillegg: [{ originalId: o.tl, projectId: P1, tilleggId: TILLEGG, antall: 1, kommentar: null }],
        maskin: [],
      },
    } as never);
    const { tl, ul } = await les(o);
    expect(tl.projectId).toBe(P1);
    expect(ul.projectId).toBe(P1);
  });

  it("(a) attestanten bytter prosjekt på timeraden: tillegg og utlegg følger til P2", async () => {
    const o = await oppsett("sent");
    await dag(ADMIN).redigerSedelRader({
      sheetId: o.sid,
      nyeRader: {
        timer: [{
          originalId: o.r1, projectId: P2, lonnsartId: ORD, aktivitetId: AKT, fraTid: "07:00", tilTid: "15:00",
          timer: 8, pauseMin: 0, byggeplassId: null, externalCostObjectId: ECO_P2,
        }],
        tillegg: [{ originalId: o.tl, projectId: P1, tilleggId: TILLEGG, antall: 1, kommentar: null }],
        maskin: [],
      },
    } as never);
    const { tl, ul } = await les(o);
    expect(tl.projectId).toBe(P2);
    expect(ul.projectId).toBe(P2);
  });

  it("(b) «Del opp»: tillegg og utlegg står på en av delene, ikke løse", async () => {
    const o = await oppsett("draft");
    await dag().splittRadEier({
      radType: "timer",
      radId: o.r1,
      nyeRader: [
        { projectId: P1, lonnsartId: ORD, aktivitetId: AKT, fraTid: "07:00", tilTid: "11:00", timer: 4, externalCostObjectId: ECO_2 },
        { projectId: P1, lonnsartId: ORD, aktivitetId: AKT, fraTid: "11:00", tilTid: "15:00", timer: 4, externalCostObjectId: ECO_1 },
      ],
    } as never);
    const deler = (
      await prismaTimer.sheetTimer.findMany({
        where: { sheetId: o.sid, erReise: false, NOT: { attestertStatus: "erstattet" } },
        select: { id: true },
      })
    ).map((r) => r.id);
    const { tl, ul } = await les(o);
    expect(deler).toContain(tl.sheetTimerId);
    expect(deler).toContain(ul.sheetTimerId);
  });
});

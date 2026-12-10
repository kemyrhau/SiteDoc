import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { randomUUID } from "node:crypto";
import { prisma } from "@sitedoc/db";
import { prismaTimer } from "@sitedoc/db-timer";
import { prismaMaskin } from "@sitedoc/db-maskin";
import { prismaVarelager } from "@sitedoc/db-varelager";
import { rapportRouter } from "./timer/rapport";

/**
 * RETUR 3 M17/M18 fix/prosjektnr-uten-sd (Kenneth 2026-12-10: «kan vi gjøre det valgfritt å vise prosjektnummer,
 * eksternt/internt sd-»). Rapport-svaret bærer prosjektets tre numre i hvert sitt felt: detaljradene
 * (`internProsjektnr`/`eksternProsjektnr`/`sitedocNr`) og «Etter prosjekt» (`internProsjektNummer`/
 * `eksternProsjektNummer`/`sitedocNummer`). Prosjektet har tre ulike numre, så et nummer i feil felt
 * blir rødt. Mot EKTE Postgres (lokal sandkasse); faste id-er med prefiks a7b3c9d1, ryddes i afterAll.
 */

const id = (n: string) => `a7b3c9d1-0000-4000-8000-0000000000${n}`;
const ORG = id("01");
const USER = id("02");
const FADMIN = id("03");
const P1 = id("11");
const ORD = id("41");
const AKT = id("42");
const TL = id("43");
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

// Februar 2027 — utenfor periodene de andre integrasjonstestene bruker.
const D1 = "2027-02-08";
const periode = { organizationId: ORG, fra: D1, til: D1 };
const NUMRE = { intern: "INT-4711", ekstern: "BH-0815", sd: "SD-20270208-0042" };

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
  await prismaTimer.lonnsart.deleteMany({ where: { id: ORD } });
  await prismaTimer.aktivitet.deleteMany({ where: { id: AKT } });
  await prismaTimer.tillegg.deleteMany({ where: { id: TL } });
  for (const p of [P1]) {
    await prisma.projectOrganization.deleteMany({ where: { projectId: p } });
    await prisma.projectModule.deleteMany({ where: { projectId: p } });
    await prisma.projectMember.deleteMany({ where: { projectId: p } });
  }
  await prisma.project.deleteMany({ where: { id: { in: [P1] } } });
  await prisma.organizationSetting.deleteMany({ where: { organizationId: ORG } });
  await prisma.organizationModule.deleteMany({ where: { organizationId: ORG } });
  await prisma.organizationMember.deleteMany({ where: { organizationId: ORG } });
  await prisma.organization.deleteMany({ where: { id: ORG } });
  await prisma.user.deleteMany({ where: { id: { in: BRUKERE } } });
}

async function seed() {
  await prisma.user.createMany({
    data: [
      { id: USER, email: "rapport-pnr-arbeider@sitedoc.test", name: "Arbeider", role: "user" },
      { id: FADMIN, email: "rapport-pnr-fadmin@sitedoc.test", name: "Lønn", role: "user" },
    ],
  });
  await prisma.organization.create({ data: { id: ORG, name: "Prosjektnummer-firma" } });
  await prisma.organizationMember.createMany({
    data: [
      { userId: USER, organizationId: ORG, status: "aktiv" },
      { userId: FADMIN, organizationId: ORG, status: "aktiv", firmaRoller: ["firma_admin"] },
    ],
  });
  await prisma.organizationModule.create({ data: { organizationId: ORG, moduleSlug: "timer", status: "aktiv" } });
  await prisma.organizationSetting.create({ data: { organizationId: ORG } });
  await prisma.project.create({
    data: {
      id: P1, name: "Kai 12", primaryOrganizationId: ORG,
      projectNumber: NUMRE.sd, internalProjectNumber: NUMRE.intern, externalProjectNumber: NUMRE.ekstern,
    },
  });
  await prisma.projectOrganization.create({ data: { projectId: P1, organizationId: ORG } });
  await prisma.projectModule.create({ data: { projectId: P1, moduleSlug: "timer", organizationId: ORG, status: "aktiv" } });
  await prisma.projectMember.create({ data: { userId: USER, projectId: P1, role: "member" } });
  await prismaTimer.lonnsart.create({
    data: { id: ORD, organizationId: ORG, type: "ordinaer", navn: "Timelønn", erStandardvalg: true, aktiv: true },
  });
  await prismaTimer.aktivitet.create({ data: { id: AKT, organizationId: ORG, navn: "Grunnarbeid" } });
  await prismaTimer.tillegg.create({ data: { id: TL, organizationId: ORG, navn: "Smusstillegg", type: "avhuking" } });
  const sid = randomUUID();
  await prismaTimer.dailySheet.create({
    data: { id: sid, clientUuid: sid, organizationId: ORG, userId: USER, registrertAvUserId: USER, aktivitetId: AKT, dato: new Date(D1), status: "accepted" },
  });
  await prismaTimer.sheetTimer.create({ data: { sheetId: sid, projectId: P1, lonnsartId: ORD, aktivitetId: AKT, timer: 7.5, attestertStatus: "attestert" } });
  await prismaTimer.sheetTillegg.create({ data: { sheetId: sid, tilleggId: TL, projectId: P1, antall: 1, attestertStatus: "attestert" } });
}

beforeAll(async () => {
  await ryddOpp();
  await seed();
});
afterAll(ryddOpp);

describe("RETUR 3 M17/M18 — rapport-svaret har de tre numrene i riktige felt", () => {
  it("🔴 M18: detaljradene (timer og tillegg) har internt, eksternt og SiteDoc-nummer hver for seg", async () => {
    const d = await rapport().detaljEksport({ ...periode, taMedUattesterte: true });
    const rader = [...d.timerader, ...d.tillegg];
    expect(rader).toHaveLength(2);
    for (const x of rader) {
      expect({ i: x.internProsjektnr, e: x.eksternProsjektnr, s: x.sitedocNr }).toEqual({ i: NUMRE.intern, e: NUMRE.ekstern, s: NUMRE.sd });
    }
  });

  it("🔴 M17: «Etter prosjekt» (firmaPeriodeRapport.perProsjekt) har de tre numrene hver for seg", async () => {
    const skjerm = await rapport().firmaPeriodeRapport(periode);
    const p = skjerm.ansatte.find((a) => a.userId === USER)!.perProsjekt.find((x) => x.prosjektId === P1)!;
    expect({ navn: p.prosjektNavn, i: p.internProsjektNummer, e: p.eksternProsjektNummer, s: p.sitedocNummer }).toEqual({
      navn: "Kai 12", i: NUMRE.intern, e: NUMRE.ekstern, s: NUMRE.sd,
    });
  });
});

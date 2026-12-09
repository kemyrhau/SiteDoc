import { randomUUID } from "node:crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@sitedoc/db";
import { prismaTimer } from "@sitedoc/db-timer";
import { prismaMaskin } from "@sitedoc/db-maskin";
import { prismaVarelager } from "@sitedoc/db-varelager";
import { dagsseddelRouter } from "./dagsseddel";

/**
 * R33-T reise A (Kenneth 2026-12-03: «ført i kortet = står i kortet»): telefonen sender en ny
 * reise med arbeidskortets id. `syncBatch` (`reiseKortVedSync` i dagsseddel.ts) bruker id-en når
 * et arbeidskort i samme skriving har den med samme prosjekt; ellers gjelder serverens regel
 * (`velgReiseKort` i sikreKortId). Kontrollør-vilkår: mutant T1 (`return oppgitt` av) og T2
 * (prosjektsjekken fjernet) skal bli røde.
 *
 * Mot ekte Postgres (lokal sandkasse). Faste id-er med prefiks 0e33a7c1, ryddes i afterAll.
 */
const id = (n: string) => `0e33a7c1-0000-4000-8000-0000000000${n}`;
const ORG = id("01");
const USER = id("02");
const PA = id("11");
const PB = id("12");
const TL = id("41");
const LR = id("42");
const AKT = id("43");

function ctx(userId: string) {
  return {
    prisma, prismaMaskin, prismaTimer, prismaVarelager,
    userId, actualUserId: userId, imperseringAktiv: false, sessionToken: null, tokenKilde: null,
    ipAddress: null, userAgent: null,
    req: { log: { info: () => {}, warn: () => {}, error: () => {} } },
    nyttSessionTokenForRespons: { value: null },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;
}
const dag = () => dagsseddelRouter.createCaller(ctx(USER));

let datoTeller = 0;
function nyDato(): string {
  const idag = new Date();
  return new Date(Date.UTC(idag.getUTCFullYear(), idag.getUTCMonth(), idag.getUTCDate()) - (3 + datoTeller++) * 86_400_000)
    .toISOString()
    .slice(0, 10);
}

async function ryddOpp() {
  const sedler = await prismaTimer.dailySheet.findMany({ where: { userId: USER }, select: { id: true } });
  const sids = sedler.map((s) => s.id);
  if (sids.length > 0) {
    for (const t of ["sheet_timer_forslag", "sheet_rad_historikk", "sheet_machines", "sheet_tillegg", "sheet_utlegg", "sheet_timer"]) {
      await prismaTimer.$executeRawUnsafe(`DELETE FROM "timer"."${t}" WHERE sheet_id = ANY($1::text[])`, sids);
    }
    await prismaTimer.dailySheet.deleteMany({ where: { id: { in: sids } } });
  }
  await prisma.organizationSetting.deleteMany({ where: { organizationId: ORG } });
  await prismaTimer.lonnsart.deleteMany({ where: { id: { in: [TL, LR] } } });
  await prismaTimer.aktivitet.deleteMany({ where: { id: AKT } });
  await prisma.activity.deleteMany({ where: { actorUserId: USER } });
  await prisma.projectModule.deleteMany({ where: { projectId: { in: [PA, PB] } } });
  await prisma.projectMember.deleteMany({ where: { projectId: { in: [PA, PB] } } });
  await prisma.project.deleteMany({ where: { id: { in: [PA, PB] } } });
  await prisma.organizationModule.deleteMany({ where: { organizationId: ORG } });
  await prisma.organizationMember.deleteMany({ where: { organizationId: ORG } });
  await prisma.organization.deleteMany({ where: { id: ORG } });
  await prisma.user.deleteMany({ where: { id: USER } });
}

async function seed() {
  await prisma.user.create({ data: { id: USER, email: "r33t-reise@sitedoc.test", name: "Arbeider R33-T", role: "user" } });
  await prisma.organization.create({ data: { id: ORG, name: "R33-T-firma" } });
  await prisma.organizationMember.create({ data: { userId: USER, organizationId: ORG, status: "aktiv" } });
  await prisma.organizationModule.create({ data: { organizationId: ORG, moduleSlug: "timer", status: "aktiv" } });
  for (const [pid, nr] of [[PA, "R33T-A"], [PB, "R33T-B"]] as const) {
    await prisma.project.create({ data: { id: pid, projectNumber: nr, name: `Prosjekt ${nr}`, primaryOrganizationId: ORG } });
    await prisma.projectMember.create({ data: { userId: USER, projectId: pid, role: "member" } });
    await prisma.projectModule.create({ data: { projectId: pid, moduleSlug: "timer", organizationId: ORG, status: "aktiv" } });
  }
  await prismaTimer.lonnsart.createMany({
    data: [
      { id: TL, organizationId: ORG, type: "ordinaer", navn: "Timelønn", erStandardvalg: true, aktiv: true },
      { id: LR, organizationId: ORG, type: "ordinaer", navn: "Reisetid", erStandardvalg: false, aktiv: true },
    ],
  });
  await prismaTimer.aktivitet.create({ data: { id: AKT, organizationId: ORG, navn: "Graving" } });
  await prisma.organizationSetting.create({
    data: { organizationId: ORG, reiseLonnsartId: LR, timerRegistreringsmodus: "prosjektkort" },
  });
}

beforeAll(async () => {
  await ryddOpp();
  await seed();
});
afterAll(ryddOpp);

const arbeid = (rid: string, pid: string, kortId: string, fra: string, til: string, timer: number) => ({
  id: rid, projectId: pid, lonnsartId: TL, aktivitetId: AKT, timer, fraTid: fra, tilTid: til, pauseMin: 0,
  beskrivelse: "Graving", byggeplassId: null, kortId,
});
const reise = (rid: string, pid: string, kortId: string) => ({
  id: rid, projectId: pid, lonnsartId: LR, aktivitetId: AKT, timer: 1, fraTid: "06:00", tilTid: "07:00", pauseMin: 0,
  beskrivelse: null, byggeplassId: null, erReise: true, reiseRetning: "ut", reiseOppmotestedId: null,
  reiseKjoretidMin: null, reiseAvstandM: null, reiseKilde: "manuell", reiseRegel: null, kortId,
});

async function synk(timer: Record<string, unknown>[]) {
  const sid = randomUUID();
  const svar = await dag().syncBatch({
    sedler: [{
      clientUuid: sid, projectId: PA, aktivitetId: AKT, dato: nyDato(), status: "draft", pauseMin: 0,
      timer, tillegg: [], maskiner: [], utlegg: [],
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any],
  });
  return svar.resultater[0]!;
}
const kortFor = async (rid: string) => (await prismaTimer.sheetTimer.findUniqueOrThrow({ where: { id: rid } })).kortId;

describe("R33-T reise A — syncBatch: ny reise med arbeidskortets id", () => {
  it("arbeidskort i samme skriving, samme prosjekt → reisen står i kortet telefonen sendte (T1)", async () => {
    // To arbeidskort på PA. Serverens regel legger en utreise i det FØRSTE (K1); telefonen
    // førte den i det andre (K2) — da skal den stå i K2.
    const k1 = randomUUID();
    const k2 = randomUUID();
    const r = randomUUID();
    const res = await synk([
      arbeid(randomUUID(), PA, k1, "07:00", "11:00", 4),
      arbeid(randomUUID(), PA, k2, "12:00", "15:00", 3),
      reise(r, PA, k2),
    ]);
    expect(res.resultat).toBe("ok");
    expect(await kortFor(r)).toBe(k2);
  });

  it("negativkontroll: arbeidskortet har et annet prosjekt → serverens regel, ikke telefonens id (T2)", async () => {
    const kb = randomUUID();
    const r = randomUUID();
    const res = await synk([arbeid(randomUUID(), PB, kb, "07:00", "11:00", 4), reise(r, PA, kb)]);
    expect(res.resultat).toBe("ok");
    const kort = await kortFor(r);
    expect(kort).not.toBe(kb);
    expect(kort).not.toBeNull();
  });
});

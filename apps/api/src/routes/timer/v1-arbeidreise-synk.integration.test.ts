import { randomUUID } from "node:crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@sitedoc/db";
import { prismaTimer } from "@sitedoc/db-timer";
import { prismaMaskin } from "@sitedoc/db-maskin";
import { prismaVarelager } from "@sitedoc/db-varelager";
import { dagsseddelRouter } from "./dagsseddel";

/**
 * Reise under terskel — RETUR V1 (Kontrollør 2026-12-08, `feat/reise-under-terskel` @ 2d0810aa).
 * Kenneth 2026-12-08: «Reisen blir en egen rad med merket «Reise», men føres som arbeidstid.» Merket
 * (`arbeidReiseRetning`) skal overleve telefonens push. Rader hentet med eldre app har den lokale
 * kolonnen tom etter OTA; sendt `null` tok bort merket ved neste push (Funn 5-tapet tilbake).
 *
 *  V1   Kontrollørens prøve: serverrad merket «ut», `syncBatch` som ny app med samme versjon og
 *       `endretLokalt:false` og `arbeidReiseRetning: null` → merket står «ut».
 *  V1b  Utelatt felt (eldre app) → merket står.
 *  V1c  Negativkontroll: sendt «retur» vinner (telefonen setter merket).
 *  V1d  Negativkontroll: raden blir reisetid (`erReise:true`) → merket nulles (reise har aldri merket).
 */

const id = (n: string) => `0e7a1d51-0000-4000-8000-0000000000${n}`;
const ORG = id("01");
const USER = id("02");
const P = id("11");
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
  await prisma.projectModule.deleteMany({ where: { projectId: P } });
  await prisma.projectMember.deleteMany({ where: { projectId: P } });
  await prisma.project.deleteMany({ where: { id: P } });
  await prisma.organizationModule.deleteMany({ where: { organizationId: ORG } });
  await prisma.organizationMember.deleteMany({ where: { organizationId: ORG } });
  await prisma.organization.deleteMany({ where: { id: ORG } });
  await prisma.user.deleteMany({ where: { id: USER } });
}

beforeAll(async () => {
  await ryddOpp();
  await prisma.user.create({ data: { id: USER, email: "v1-arbeidreise@sitedoc.test", name: "Arbeider V1", role: "user" } });
  await prisma.organization.create({ data: { id: ORG, name: "V1-firma" } });
  await prisma.organizationMember.create({ data: { userId: USER, organizationId: ORG, status: "aktiv" } });
  await prisma.organizationModule.create({ data: { organizationId: ORG, moduleSlug: "timer", status: "aktiv" } });
  await prisma.project.create({ data: { id: P, projectNumber: "V1-1", name: "V1 prosjekt", primaryOrganizationId: ORG } });
  await prisma.projectMember.create({ data: { userId: USER, projectId: P, role: "member" } });
  await prisma.projectModule.create({ data: { projectId: P, moduleSlug: "timer", organizationId: ORG, status: "aktiv" } });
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
});
afterAll(ryddOpp);

const rad = (rid: string, kortId: string, fra: string, til: string, timer: number, ekstra: Record<string, unknown> = {}) => ({
  id: rid, projectId: P, lonnsartId: TL, aktivitetId: AKT, timer, fraTid: fra, tilTid: til, pauseMin: 0,
  beskrivelse: "Graving", byggeplassId: null, kortId, ...ekstra,
});

async function synk(sid: string, dato: string, timer: Record<string, unknown>[]) {
  const svar = await dag().syncBatch({
    sedler: [{
      clientUuid: sid, projectId: P, aktivitetId: AKT, dato, status: "draft", pauseMin: 0,
      timer, tillegg: [], maskiner: [], utlegg: [],
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any],
  });
  return svar.resultater[0]!;
}
const merke = async (rid: string) =>
  (await prismaTimer.sheetTimer.findUniqueOrThrow({ where: { id: rid } })).arbeidReiseRetning;

/** Dag med arbeidstid-reise 07:00–07:04 merket «ut» og jobben 07:04–15:00, skrevet av ny app. */
async function merketDag() {
  const sid = randomUUID();
  const dato = nyDato();
  const kortId = randomUUID();
  const reiseId = randomUUID();
  const jobbId = randomUUID();
  const forste = await synk(sid, dato, [
    rad(reiseId, kortId, "07:00", "07:04", 0.07, { erReise: false, arbeidReiseRetning: "ut", endretLokalt: true }),
    rad(jobbId, kortId, "07:04", "15:00", 7.93, { endretLokalt: true }),
  ]);
  expect(forste.resultat).toBe("ok");
  expect(await merke(reiseId)).toBe("ut");
  const versjon = async (rid: string) =>
    (await prismaTimer.sheetTimer.findUniqueOrThrow({ where: { id: rid } })).updatedAt.toISOString();
  return { sid, dato, kortId, reiseId, jobbId, reiseVersjon: await versjon(reiseId), jobbVersjon: await versjon(jobbId) };
}

describe("Reise under terskel V1 — telefonens push tar ikke bort reisemerket", () => {
  it("🔴 V1 Kontrollørens prøve: sendt null, samme versjon, endretLokalt:false → merket står «ut»", async () => {
    const d = await merketDag();
    const res = await synk(d.sid, d.dato, [
      rad(d.reiseId, d.kortId, "07:00", "07:04", 0.07, { erReise: false, arbeidReiseRetning: null, serverVersjon: d.reiseVersjon, endretLokalt: false }),
      rad(d.jobbId, d.kortId, "07:04", "15:00", 7.93, { serverVersjon: d.jobbVersjon, endretLokalt: false }),
    ]);
    expect(res.resultat).toBe("ok");
    expect(await merke(d.reiseId)).toBe("ut");
  });

  it("V1b eldre app (feltet utelatt) → merket står «ut»", async () => {
    const d = await merketDag();
    const res = await synk(d.sid, d.dato, [
      rad(d.reiseId, d.kortId, "07:00", "07:04", 0.07, { erReise: false, serverVersjon: d.reiseVersjon, endretLokalt: false }),
      rad(d.jobbId, d.kortId, "07:04", "15:00", 7.93, { serverVersjon: d.jobbVersjon, endretLokalt: false }),
    ]);
    expect(res.resultat).toBe("ok");
    expect(await merke(d.reiseId)).toBe("ut");
  });

  it("V1c negativkontroll: sendt «retur» vinner", async () => {
    const d = await merketDag();
    const res = await synk(d.sid, d.dato, [
      rad(d.reiseId, d.kortId, "07:00", "07:04", 0.07, { erReise: false, arbeidReiseRetning: "retur", serverVersjon: d.reiseVersjon, endretLokalt: true }),
      rad(d.jobbId, d.kortId, "07:04", "15:00", 7.93, { serverVersjon: d.jobbVersjon, endretLokalt: false }),
    ]);
    expect(res.resultat).toBe("ok");
    expect(await merke(d.reiseId)).toBe("retur");
  });

  it("V1d negativkontroll: raden blir reisetid → merket nulles", async () => {
    const d = await merketDag();
    const res = await synk(d.sid, d.dato, [
      rad(d.reiseId, d.kortId, "07:00", "07:04", 0.07, {
        lonnsartId: LR, erReise: true, reiseRetning: "ut", reiseKilde: "manuell", reiseOppmotestedId: null,
        reiseKjoretidMin: null, reiseAvstandM: null, reiseRegel: null, beskrivelse: null,
        serverVersjon: d.reiseVersjon, endretLokalt: true,
      }),
      rad(d.jobbId, d.kortId, "07:04", "15:00", 7.93, { serverVersjon: d.jobbVersjon, endretLokalt: false }),
    ]);
    expect(res.resultat).toBe("ok");
    expect(await merke(d.reiseId)).toBeNull();
  });
});

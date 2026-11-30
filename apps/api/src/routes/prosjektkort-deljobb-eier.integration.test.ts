import { randomUUID } from "node:crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@sitedoc/db";
import { prismaTimer } from "@sitedoc/db-timer";
import { prismaMaskin } from "@sitedoc/db-maskin";
import { prismaVarelager } from "@sitedoc/db-varelager";
import { dagsseddelRouter } from "./timer/dagsseddel";
import { sikreKortId } from "../services/timer/kortId";
import { timerForSplittDeler } from "@sitedoc/shared";

/**
 * «Del opp» for arbeideren i prosjektkort (Kenneth 2026-11-30: «Personlig liker bedre oppdelingen
 * i attestering vininduet») — `delJobb`, `flyttLinjeTilKort` og `angreDelJobb` med eier-porten
 * (`krevDelJobbTilgang`) mot EKTE Postgres (lokal sandkasse, aldri test/prod):
 *  1: eier på utkast: del (B nytt kort med underprosjekt B, timer A + B = før, pause på A),
 *     flytt tillegg og utlegg til B og tilbake, angre = før; sedelen er berørt (synk).
 *  2: eier på returnert dag med «returnert»-linjer: del, «↶ Angre» i `hentMedId`, angre.
 *  3: vakt — eier på innsendt sedel, en annen arbeider og lederen på egen innsendt sedel nektes
 *     i alle tre; attesteringens vei er uendret (attestant deler innsendt sedel).
 *  4: eierens egen deling gir ingen «rettet»-merker (attesteringen) og ingen «Korrigert av».
 *
 * All data lages her med faste id-er (prefiks d0e1e000) og ryddes i afterAll.
 */

const id = (n: string) => `d0e1e000-0000-4000-8000-0000000000${n}`;
const ORG = id("01");
const ARB = id("03");
const ATT = id("04");
const ANNEN = id("05");
const P1 = id("11");
const ECO_B = id("31");
const ORD = id("41");
const AKT = id("43");
const TL = id("71");
const KAT = id("72");
const BRUKERE = [ARB, ATT, ANNEN];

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

let datoTeller = 0;
const nyDato = () => new Date(Date.UTC(2026, 9, 5) + datoTeller++ * 86_400_000);

/** Sedel med ett kort: 07:00–15:30 pause 30 (8 t), tillegg og utlegg på kortet. */
async function nyDag(o: { eier?: string; status: "draft" | "returned" | "sent"; linjeStatus?: "pending" | "returnert" }) {
  const sheetId = randomUUID();
  const kortId = randomUUID();
  const eier = o.eier ?? ARB;
  const linjeStatus = o.linjeStatus ?? "pending";
  await prismaTimer.dailySheet.create({
    data: { id: sheetId, clientUuid: sheetId, organizationId: ORG, userId: eier, registrertAvUserId: eier, aktivitetId: AKT, dato: nyDato(), status: o.status, pauseMin: 30 },
  });
  const rad = await prismaTimer.sheetTimer.create({
    data: { sheetId, projectId: P1, lonnsartId: ORD, aktivitetId: AKT, fraTid: "07:00", tilTid: "15:30", timer: 8, pauseMin: 30, kortId, attestertStatus: linjeStatus },
  });
  const tillegg = await prismaTimer.sheetTillegg.create({ data: { sheetId, tilleggId: TL, projectId: P1, antall: 1, kortId, attestertStatus: linjeStatus } });
  const utlegg = await prismaTimer.sheetUtlegg.create({
    data: { sheetId, projectId: P1, expenseCategoryId: KAT, belop: 120, ordningVedFoering: "utlegg", kortId },
  });
  await sikreKortId(prismaTimer, sheetId);
  return { sheetId, kortId, rad: rad.id, tillegg: tillegg.id, utlegg: utlegg.id };
}

async function tilstand(sheetId: string) {
  const [timer, tillegg, utlegg] = await Promise.all([
    prismaTimer.sheetTimer.findMany({
      where: { sheetId },
      select: { id: true, kortId: true, externalCostObjectId: true, fraTid: true, tilTid: true, timer: true, pauseMin: true, attestertStatus: true },
      orderBy: { id: "asc" },
    }),
    prismaTimer.sheetTillegg.findMany({ where: { sheetId }, select: { id: true, kortId: true, externalCostObjectId: true }, orderBy: { id: "asc" } }),
    prismaTimer.sheetUtlegg.findMany({ where: { sheetId }, select: { id: true, kortId: true, externalCostObjectId: true }, orderBy: { id: "asc" } }),
  ]);
  return JSON.parse(JSON.stringify({ timer, tillegg, utlegg })) as unknown;
}

const del = (userId: string, sheetId: string, kortId: string, kl = "11:00") =>
  dag(userId).delJobb({ sheetId, kortId, kl, externalCostObjectIdB: ECO_B });
const flytt = (userId: string, sheetId: string, radType: "tillegg" | "utlegg", radId: string, tilKortId: string) =>
  dag(userId).flyttLinjeTilKort({ sheetId, radType, radId, tilKortId });
const angre = (userId: string, sheetId: string, kortId: string) => dag(userId).angreDelJobb({ sheetId, kortId });

async function ryddOpp() {
  const sedler = await prismaTimer.dailySheet.findMany({ where: { userId: { in: BRUKERE } }, select: { id: true } });
  const sids = sedler.map((s) => s.id);
  if (sids.length > 0) {
    for (const t of ["sheet_timer_forslag", "sheet_rad_historikk", "sheet_machines", "sheet_tillegg", "sheet_utlegg", "sheet_timer"]) {
      await prismaTimer.$executeRawUnsafe(`DELETE FROM "timer"."${t}" WHERE sheet_id = ANY($1::text[])`, sids);
    }
    await prismaVarelager.vareforbruk.deleteMany({ where: { dagsseddelId: { in: sids } } });
    await prismaTimer.dailySheet.deleteMany({ where: { id: { in: sids } } });
  }
  await prismaTimer.tillegg.deleteMany({ where: { id: TL } });
  await prismaTimer.expenseCategory.deleteMany({ where: { id: KAT } });
  await prismaTimer.lonnsart.deleteMany({ where: { id: ORD } });
  await prismaTimer.aktivitet.deleteMany({ where: { id: AKT } });
  await prisma.activity.deleteMany({ where: { actorUserId: { in: BRUKERE } } });
  await prisma.externalCostObject.deleteMany({ where: { id: ECO_B } });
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
      { id: ARB, email: "deljobb-eier-arbeider@sitedoc.test", name: "Ola arbeider", role: "user" },
      { id: ATT, email: "deljobb-eier-leder@sitedoc.test", name: "Kari leder", role: "user" },
      { id: ANNEN, email: "deljobb-eier-annen@sitedoc.test", name: "Per annen", role: "user" },
    ],
  });
  await prisma.organization.create({ data: { id: ORG, name: "deljobb-eier-firma" } });
  await prisma.organizationMember.createMany({
    data: BRUKERE.map((userId) => ({ userId, organizationId: ORG, status: "aktiv" })),
  });
  await prisma.organizationModule.create({ data: { organizationId: ORG, moduleSlug: "timer", status: "aktiv" } });
  // Firmaet sier Nei til egen attestering (standard): lederen kan ikke rette egen innsendt sedel.
  // Pausevinduet er eksplisitt: start 07:00 + 4 t → 11:00–11:30 (retur runde 21 punkt 4).
  await prisma.organizationSetting.create({ data: { organizationId: ORG, tillattRedigerVedAttestering: true, standardStartTid: "07:00", standardPauseEtterTimer: 4, standardPauseMin: 30 } });
  await prisma.project.create({ data: { id: P1, projectNumber: "DJE-1", name: "deljobb-eier P1", primaryOrganizationId: ORG } });
  await prisma.projectMember.createMany({
    data: [
      { userId: ARB, projectId: P1, role: "member" },
      { userId: ATT, projectId: P1, role: "member", kanAttestere: true },
      { userId: ANNEN, projectId: P1, role: "member" },
    ],
  });
  await prisma.projectModule.create({ data: { projectId: P1, moduleSlug: "timer", organizationId: ORG, status: "aktiv" } });
  await prisma.externalCostObject.create({
    data: { id: ECO_B, organizationId: ORG, projectId: P1, proAdmId: "DJE-B", kortNavn: "Tilleggsarbeid B", kilde: "manuell", opprettetAvUserId: ATT },
  });
  await prismaTimer.lonnsart.create({ data: { id: ORD, organizationId: ORG, type: "ordinaer", navn: "Timelønn", erStandardvalg: true, aktiv: true } });
  await prismaTimer.aktivitet.create({ data: { id: AKT, organizationId: ORG, navn: "Anleggsarbeid" } });
  await prismaTimer.tillegg.create({ data: { id: TL, organizationId: ORG, navn: "Smusstillegg", type: "avhuking" } });
  await prismaTimer.expenseCategory.create({ data: { id: KAT, organizationId: ORG, navn: "Parkering" } });
}

beforeAll(async () => {
  await ryddOpp();
  await seed();
});
afterAll(ryddOpp);

const timerRader = (sheetId: string) =>
  prismaTimer.sheetTimer.findMany({ where: { sheetId, attestertStatus: { not: "erstattet" } }, orderBy: { fraTid: "asc" } });

describe("1 — eier på utkast: del, flytt, angre", () => {
  it("del kl 11:00: B er eget kort med underprosjekt B; timer A + B = 8; pausen står én gang", async () => {
    const d = await nyDag({ status: "draft" });
    const foerSedel = await prismaTimer.dailySheet.findUniqueOrThrow({ where: { id: d.sheetId } });
    const { kortIdB } = await del(ARB, d.sheetId, d.kortId);
    expect(kortIdB).toBeTruthy();
    expect(kortIdB).not.toBe(d.kortId);
    const [a, b] = await timerRader(d.sheetId);
    expect(a).toMatchObject({ kortId: d.kortId, fraTid: "07:00", tilTid: "11:00", externalCostObjectId: null });
    expect(b).toMatchObject({ kortId: kortIdB, fraTid: "11:00", tilTid: "15:30", externalCostObjectId: ECO_B });
    // Pausen følger pausevinduet (`fordelPauseVedSplitt`, samme regel som attesteringen) — én gang.
    expect(a!.pauseMin + b!.pauseMin).toBe(30);
    expect(Number(a!.timer) + Number(b!.timer)).toBe(8);
    expect(Number(a!.timer)).toBe(4 - a!.pauseMin / 60);
    // Sedelen er berørt, så appen henter utkastet på nytt.
    const etterSedel = await prismaTimer.dailySheet.findUniqueOrThrow({ where: { id: d.sheetId } });
    expect(etterSedel.updatedAt.getTime()).toBeGreaterThan(foerSedel.updatedAt.getTime());
  });

  it("flytt tillegg og utlegg → kort B og tilbake; angre = som før delingen", async () => {
    const d = await nyDag({ status: "draft" });
    const foer = await tilstand(d.sheetId);
    const { kortIdB } = await del(ARB, d.sheetId, d.kortId);
    await flytt(ARB, d.sheetId, "tillegg", d.tillegg, kortIdB!);
    await flytt(ARB, d.sheetId, "utlegg", d.utlegg, kortIdB!);
    expect((await prismaTimer.sheetTillegg.findUniqueOrThrow({ where: { id: d.tillegg } })).kortId).toBe(kortIdB);
    expect((await prismaTimer.sheetUtlegg.findUniqueOrThrow({ where: { id: d.utlegg } })).kortId).toBe(kortIdB);
    await flytt(ARB, d.sheetId, "tillegg", d.tillegg, d.kortId);
    expect((await prismaTimer.sheetTillegg.findUniqueOrThrow({ where: { id: d.tillegg } })).kortId).toBe(d.kortId);
    // Utlegget står igjen i B: angringen tar det med tilbake.
    expect((await dag(ARB).hentMedId({ id: d.sheetId })).angreDelOppKort).toEqual([kortIdB]);
    const svar = await angre(ARB, d.sheetId, kortIdB!);
    expect(svar.kortIdA).toBe(d.kortId);
    expect(await tilstand(d.sheetId)).toEqual(foer);
    expect((await dag(ARB).hentMedId({ id: d.sheetId })).angreDelOppKort).toEqual([]);
  });
});

describe("2 — eier på returnert dag", () => {
  it("linjer «returnert» venter for eieren: del, «↶ Angre» vises, angre = før", async () => {
    const d = await nyDag({ status: "returned", linjeStatus: "returnert" });
    const foer = await tilstand(d.sheetId);
    const { kortIdB } = await del(ARB, d.sheetId, d.kortId);
    await flytt(ARB, d.sheetId, "tillegg", d.tillegg, kortIdB!);
    expect((await dag(ARB).hentMedId({ id: d.sheetId })).angreDelOppKort).toEqual([kortIdB]);
    await angre(ARB, d.sheetId, kortIdB!);
    expect(await tilstand(d.sheetId)).toEqual(foer);
  });

  it("en attestert linje stopper eieren som før", async () => {
    const d = await nyDag({ status: "returned", linjeStatus: "returnert" });
    await prismaTimer.sheetTillegg.update({ where: { id: d.tillegg }, data: { attestertStatus: "attestert" } });
    await expect(del(ARB, d.sheetId, d.kortId)).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  });
});

describe("3 — vakt: porten", () => {
  it("eier på innsendt sedel nektes i alle tre (attesteringens krav; firmaet sier Nei til egen)", async () => {
    const d = await nyDag({ status: "sent" });
    const { kortIdB } = await del(ATT, d.sheetId, d.kortId);
    await expect(del(ARB, d.sheetId, d.kortId, "09:00")).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(flytt(ARB, d.sheetId, "tillegg", d.tillegg, kortIdB!)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(angre(ARB, d.sheetId, kortIdB!)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect((await dag(ARB).hentMedId({ id: d.sheetId })).angreDelOppKort).toEqual([]);
  });

  it("lederen på egen innsendt sedel nektes fortsatt i alle tre", async () => {
    const d = await nyDag({ eier: ATT, status: "sent" });
    // Delingen kommer fra «attesteringen» via databasen: en annen deler ikke lederens sedel her.
    await expect(del(ATT, d.sheetId, d.kortId)).rejects.toMatchObject({ code: "FORBIDDEN" });
    const annetKort = randomUUID();
    await prismaTimer.sheetTimer.create({
      data: { sheetId: d.sheetId, projectId: P1, lonnsartId: ORD, aktivitetId: AKT, fraTid: "16:00", tilTid: "17:00", timer: 1, pauseMin: 0, kortId: annetKort, externalCostObjectId: ECO_B },
    });
    await expect(flytt(ATT, d.sheetId, "tillegg", d.tillegg, annetKort)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(angre(ATT, d.sheetId, annetKort)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("lederen på egen innsendt sedel nektes også angre på en ekte deling", async () => {
    const d = await nyDag({ eier: ATT, status: "draft" });
    const { kortIdB } = await del(ATT, d.sheetId, d.kortId);
    await prismaTimer.dailySheet.update({ where: { id: d.sheetId }, data: { status: "sent" } });
    await expect(angre(ATT, d.sheetId, kortIdB!)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(flytt(ATT, d.sheetId, "tillegg", d.tillegg, kortIdB!)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("en annen arbeider (ikke eier, ikke attestant) nektes på utkastet", async () => {
    const d = await nyDag({ status: "draft" });
    await expect(del(ANNEN, d.sheetId, d.kortId)).rejects.toMatchObject({ code: "FORBIDDEN" });
    const { kortIdB } = await del(ARB, d.sheetId, d.kortId);
    await expect(flytt(ANNEN, d.sheetId, "tillegg", d.tillegg, kortIdB!)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(angre(ANNEN, d.sheetId, kortIdB!)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("attestanten deler fortsatt ikke et utkast (attesteringens krav: innsendt)", async () => {
    const d = await nyDag({ status: "draft" });
    await expect(del(ATT, d.sheetId, d.kortId)).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  });

  it("attesteringens vei er uendret: attestant deler innsendt sedel, og «returnert» venter ikke for den", async () => {
    const d = await nyDag({ status: "sent" });
    const { kortIdB } = await del(ATT, d.sheetId, d.kortId);
    expect(kortIdB).toBeTruthy();
    const r = await nyDag({ status: "sent", linjeStatus: "returnert" });
    await expect(del(ATT, r.sheetId, r.kortId)).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  });
});

describe("4 — eierens egen deling er ingen retting", () => {
  it("ingen «rettet» i attesteringen og ingen «Korrigert av» hos arbeideren", async () => {
    const d = await nyDag({ status: "draft" });
    await del(ARB, d.sheetId, d.kortId);
    await prismaTimer.dailySheet.update({ where: { id: d.sheetId }, data: { status: "sent" } });
    const korr = (await dag(ARB).hentMedId({ id: d.sheetId })).korrigeringer as { timer: Record<string, unknown> };
    expect(korr.timer).toEqual({});
    const att = await dag(ATT).hentForAttestering({ id: d.sheetId });
    const rader = (att as unknown as { timer: { rettedeFelter?: unknown[] }[] }).timer;
    expect(rader.length).toBe(2);
    for (const r of rader) expect(r.rettedeFelter ?? []).toEqual([]);
  });

  it("vakt: lederens deling gir fortsatt «rettet» i attesteringen", async () => {
    const d = await nyDag({ status: "sent" });
    await del(ATT, d.sheetId, d.kortId);
    const att = await dag(ATT).hentForAttestering({ id: d.sheetId });
    const rader = (att as unknown as { timer: { rettedeFelter?: { felt: string }[] }[] }).timer;
    expect(rader.flatMap((r) => (r.rettedeFelter ?? []).map((f) => f.felt))).toContain("tilTid");
  });
});

describe("4 — pausevindu (retur runde 21): pausen havner på delen som krysser vinduet 11:00–11:30, som ✂", () => {
  // ✂ etter ca9f12e7 regner delene med `timerForSplittDeler` (delt `splittPause`). «Del opp» skal gi
  // samme pause og samme timer pr. del.
  const somSaks = (kl: string) => timerForSplittDeler([{ fraTid: "07:00", tilTid: kl }, { fraTid: kl, tilTid: "15:30" }], 30, "11:00");

  for (const [kl, baerer] of [["10:00", "b"], ["12:00", "a"], ["11:00", "b"], ["11:15", "a"]] as const) {
    it(`del kl ${kl}: pausen på ${baerer.toUpperCase()}, timer som ✂ (${somSaks(kl).join(" + ")})`, async () => {
      const d = await nyDag({ status: "draft" });
      await del(ARB, d.sheetId, d.kortId, kl);
      const [a, b] = await timerRader(d.sheetId);
      expect([a!.pauseMin, b!.pauseMin]).toEqual(baerer === "a" ? [30, 0] : [0, 30]);
      expect([Number(a!.timer), Number(b!.timer)]).toEqual(somSaks(kl));
    });
  }
});

import { randomUUID } from "node:crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@sitedoc/db";
import { prismaTimer } from "@sitedoc/db-timer";
import { prismaMaskin } from "@sitedoc/db-maskin";
import { prismaVarelager } from "@sitedoc/db-varelager";
import { dagsseddelRouter } from "./timer/dagsseddel";
import { sikreKortId } from "../services/timer/kortId";
import { angreDelOppKort, delOppKortInfo } from "../services/timer/angreDelOpp";

/**
 * Runde 22 (c1), delt linje (Kenneth 01.12 «delt linje ja»), mot EKTE Postgres (lokal sandkasse):
 * «A [x] · B y» (`fordelDeltLinje`), full tilbakeflytt slår sammen til én linje (`flyttLinje`),
 * og «Angre del opp» slår halvdelene sammen. Oppsettet er D2h sitt (egen fil: rate-grensen på
 * mutasjoner pr. bruker gjelder pr. modulinstans). Faste id-er med prefiks d2ab0d01.
 */

const id = (n: string) => `d2ab0d01-0000-4000-8000-0000000000${n}`;
const ORG = id("01");
const ARB = id("03");
const ATT = id("04");
const P1 = id("11");
const P2 = id("12"); // runde 22 (c1): kort B byttes til dette prosjektet
const ECO_TILL = id("31");
const ORD = id("41");
const AKT = id("43");
const MASKIN = id("51");
const MASKIN2 = id("52");
const VARE = id("61");
const TL = id("71");
const KAT = id("72");
const ORG2 = id("02"); // annet firma (isolasjon i flyttLinjeTilKort)
const BRUKERE = [ARB, ATT];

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
const nyDato = () => new Date(Date.UTC(2026, 10, 2) + datoTeller++ * 86_400_000);

type Rad = { fra: string; til: string; timer: number; pause?: number };

/** Sedel med ett kort (A, «Uten»): timeradene, én maskin, tillegg, utlegg og vare (3 sekk). */
async function nyDag(o: { rader: Rad[]; maskinTimer: number; maskinRad?: number; vareRad?: number }) {
  const sheetId = randomUUID();
  const dato = nyDato();
  const kortId = randomUUID();
  await prismaTimer.dailySheet.create({
    data: { id: sheetId, clientUuid: sheetId, organizationId: ORG, userId: ARB, registrertAvUserId: ARB, aktivitetId: AKT, dato, status: "sent",
      // Hodets pause = sum av radenes (som `synkroniserHodePause` holder den).
      pauseMin: o.rader.reduce((s, r) => s + (r.pause ?? 0), 0) },
  });
  const rader: string[] = [];
  for (const r of o.rader) {
    const ny = await prismaTimer.sheetTimer.create({
      data: { sheetId, projectId: P1, lonnsartId: ORD, aktivitetId: AKT, fraTid: r.fra, tilTid: r.til, timer: r.timer, pauseMin: r.pause ?? 0, kortId },
    });
    rader.push(ny.id);
  }
  const maskin = await prismaTimer.sheetMachine.create({
    data: { sheetId, sheetTimerId: rader[o.maskinRad ?? 0]!, vehicleId: MASKIN, projectId: P1, timer: o.maskinTimer, kortId },
  });
  const tillegg = await prismaTimer.sheetTillegg.create({ data: { sheetId, tilleggId: TL, projectId: P1, antall: 1, kortId } });
  const utlegg = await prismaTimer.sheetUtlegg.create({
    data: { sheetId, projectId: P1, expenseCategoryId: KAT, belop: 120, ordningVedFoering: "utlegg", kortId },
  });
  const vare = await prismaVarelager.vareforbruk.create({
    data: { dato, projectId: P1, vareId: VARE, antall: 3, registrertAvUserId: ARB, dagsseddelId: sheetId, sheetTimerId: rader[o.vareRad ?? 0]!, kortId },
  });
  await sikreKortId(prismaTimer, sheetId);
  return { sheetId, kortId, rader, maskin: maskin.id, tillegg: tillegg.id, utlegg: utlegg.id, vare: vare.id };
}

/** Alle linjene på sedelen med feltene delingen og angringen kan endre. */
async function tilstand(sheetId: string) {
  const [sedel, timer, maskiner, tillegg, utlegg, varer] = await Promise.all([
    prismaTimer.dailySheet.findUniqueOrThrow({ where: { id: sheetId }, select: { pauseMin: true } }),
    prismaTimer.sheetTimer.findMany({
      where: { sheetId },
      select: {
        id: true, kortId: true, projectId: true, externalCostObjectId: true, byggeplassId: true, fraTid: true, tilTid: true, timer: true, pauseMin: true,
        lonnsartId: true, parentRadId: true, attestertStatus: true, erReise: true,
      },
      orderBy: { id: "asc" },
    }),
    prismaTimer.sheetMachine.findMany({
      where: { sheetId },
      select: { id: true, kortId: true, projectId: true, externalCostObjectId: true, byggeplassId: true, sheetTimerId: true, timer: true, attestertStatus: true },
      orderBy: { id: "asc" },
    }),
    prismaTimer.sheetTillegg.findMany({ where: { sheetId }, select: { id: true, kortId: true, projectId: true, externalCostObjectId: true, byggeplassId: true }, orderBy: { id: "asc" } }),
    prismaTimer.sheetUtlegg.findMany({ where: { sheetId }, select: { id: true, kortId: true, projectId: true, externalCostObjectId: true, byggeplassId: true }, orderBy: { id: "asc" } }),
    prismaVarelager.vareforbruk.findMany({
      where: { dagsseddelId: sheetId },
      select: { id: true, kortId: true, projectId: true, externalCostObjectId: true, byggeplassId: true, sheetTimerId: true, antall: true, attestertSnapshot: true },
      orderBy: { id: "asc" },
    }),
  ]);
  return JSON.parse(JSON.stringify({ sedel, timer, maskiner, tillegg, utlegg, varer })) as unknown;
}

const del = (sheetId: string, kortId: string, kl: string) =>
  dag(ATT).delJobb({ sheetId, kortId, kl, externalCostObjectIdB: ECO_TILL }).then((r) => r.kortIdB!);
const flytt = (sheetId: string, radType: "maskin" | "tillegg" | "utlegg" | "vare" | "reise", radId: string, tilKortId: string, mengde?: number) =>
  dag(ATT).flyttLinjeTilKort({ sheetId, radType, radId, tilKortId, ...(mengde !== undefined ? { mengde } : {}) });
const angre = (sheetId: string, kortId: string, userId = ATT) => dag(userId).angreDelJobb({ sheetId, kortId });
const knapper = async (sheetId: string) => (await angreDelOppKort({ prisma, prismaTimer, prismaVarelager } as never, [sheetId])).get(sheetId) ?? [];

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
  await prismaVarelager.vare.deleteMany({ where: { id: VARE } });
  await prismaMaskin.equipment.deleteMany({ where: { id: { in: [MASKIN, MASKIN2] } } });
  await prismaTimer.tillegg.deleteMany({ where: { id: TL } });
  await prismaTimer.expenseCategory.deleteMany({ where: { id: KAT } });
  await prismaTimer.lonnsart.deleteMany({ where: { id: ORD } });
  await prismaTimer.aktivitet.deleteMany({ where: { id: AKT } });
  await prisma.activity.deleteMany({ where: { actorUserId: { in: BRUKERE } } });
  await prisma.externalCostObject.deleteMany({ where: { id: ECO_TILL } });
  await prisma.projectModule.deleteMany({ where: { projectId: { in: [P1, P2] } } });
  await prisma.projectMember.deleteMany({ where: { projectId: { in: [P1, P2] } } });
  await prisma.project.deleteMany({ where: { id: { in: [P1, P2] } } });
  await prisma.organizationSetting.deleteMany({ where: { organizationId: ORG } });
  await prisma.organizationModule.deleteMany({ where: { organizationId: ORG } });
  await prisma.organizationMember.deleteMany({ where: { organizationId: ORG } });
  await prisma.organization.deleteMany({ where: { id: { in: [ORG, ORG2] } } });
  await prisma.user.deleteMany({ where: { id: { in: BRUKERE } } });
}

async function seed() {
  await prisma.user.createMany({
    data: [
      { id: ARB, email: "r22-arbeider@sitedoc.test", name: "Ola arbeider", role: "user" },
      { id: ATT, email: "r22-attestant@sitedoc.test", name: "Kari attestant", role: "user" },
    ],
  });
  await prisma.organization.create({ data: { id: ORG, name: "r22-firma" } });
  await prisma.organizationMember.createMany({
    data: [
      { userId: ARB, organizationId: ORG, status: "aktiv" },
      { userId: ATT, organizationId: ORG, status: "aktiv" },
    ],
  });
  await prisma.organizationModule.createMany({
    data: [
      { organizationId: ORG, moduleSlug: "timer", status: "aktiv" },
      { organizationId: ORG, moduleSlug: "maskin", status: "aktiv" },
    ],
  });
  await prisma.organizationSetting.create({ data: { organizationId: ORG, tillattRedigerVedAttestering: true } });
  await prisma.project.createMany({
    data: [
      { id: P1, projectNumber: "R22-1", name: "d2h P1", primaryOrganizationId: ORG },
      { id: P2, projectNumber: "R22-2", name: "d2h P2", primaryOrganizationId: ORG },
    ],
  });
  await prisma.projectMember.createMany({
    data: [P1, P2].flatMap((projectId) => [
      { userId: ARB, projectId, role: "member" },
      { userId: ATT, projectId, role: "member", kanAttestere: true },
    ]),
  });
  await prisma.projectModule.createMany({
    data: [P1, P2].map((projectId) => ({ projectId, moduleSlug: "timer", organizationId: ORG, status: "aktiv" })),
  });
  await prisma.externalCostObject.create({
    data: { id: ECO_TILL, organizationId: ORG, projectId: P1, proAdmId: "TILL-001", kortNavn: "Tilleggsarbeid kantstein", kilde: "manuell", opprettetAvUserId: ATT },
  });
  await prismaTimer.lonnsart.create({ data: { id: ORD, organizationId: ORG, type: "ordinaer", navn: "Timelønn", erStandardvalg: true, aktiv: true } });
  await prismaTimer.aktivitet.create({ data: { id: AKT, organizationId: ORG, navn: "Anleggsarbeid" } });
  await prismaTimer.tillegg.create({ data: { id: TL, organizationId: ORG, navn: "Smusstillegg", type: "avhuking" } });
  await prismaTimer.expenseCategory.create({ data: { id: KAT, organizationId: ORG, navn: "Parkering" } });
  await prismaMaskin.equipment.createMany({
    data: [
      { id: MASKIN, organizationId: ORG, kategori: "anleggsmaskin", type: "gravemaskin" },
      { id: MASKIN2, organizationId: ORG, kategori: "anleggsmaskin", type: "hjullaster" },
    ],
  });
  await prismaVarelager.vare.create({ data: { id: VARE, organizationId: ORG, navn: "Fugesand", enhet: "sekk" } });
}

beforeAll(async () => {
  await ryddOpp();
  await seed();
});
afterAll(ryddOpp);

/** To rader (07–11 og 11:30–13:30), maskin 4 t på rad 1, vare på rad 2; delt kl 10:00. */
async function delMedToRader() {
  const d = await nyDag({ rader: [{ fra: "07:00", til: "11:00", timer: 4 }, { fra: "11:30", til: "13:30", timer: 2 }], maskinTimer: 4, vareRad: 1 });
  const foer = await tilstand(d.sheetId);
  const kortB = await del(d.sheetId, d.kortId, "10:00");
  return { ...d, foer, kortB };
}

/**
 * Runde 22 (c1), delt linje (Kenneth 01.12 «delt linje ja»): «A [x] · B y», full tilbakeflytt slår
 * sammen (én linje igjen), og «Angre del opp» slår halvdelene sammen også når begge står i A.
 */
describe("runde 22 (c1) — delt linje", () => {
  /** Som `delMedToRader`, men tillegget har 4 (det som deles). */
  async function delMedTillegg4() {
    const d = await nyDag({ rader: [{ fra: "07:00", til: "11:00", timer: 4 }, { fra: "11:30", til: "13:30", timer: 2 }], maskinTimer: 4, vareRad: 1 });
    await prismaTimer.sheetTillegg.update({ where: { id: d.tillegg }, data: { antall: 4 } });
    const foer = await tilstand(d.sheetId);
    const kortB = await del(d.sheetId, d.kortId, "10:00");
    return { ...d, foer, kortB };
  }
  const tilleggPaa = (sheetId: string) =>
    prismaTimer.sheetTillegg.findMany({ where: { sheetId }, select: { id: true, kortId: true, antall: true }, orderBy: { createdAt: "asc" } })
      .then((r) => r.map((x) => ({ id: x.id, kortId: x.kortId, antall: Number(x.antall) })));
  const delt = async (sheetId: string) =>
    (await delOppKortInfo({ prisma, prismaTimer, prismaVarelager } as never, [sheetId])).delt.get(sheetId) ?? [];
  const fordel = (sheetId: string, radType: "vare" | "tillegg" | "maskin", aId: string, bId: string, antallA: number) =>
    dag(ATT).fordelDeltLinje({ sheetId, radType, aId, bId, antallA });

  it("delt linje leses: 1 av 4 til B gir paret, og full tilbakeflytt slår sammen til én linje (kilden)", async () => {
    const d = await delMedTillegg4();
    const { nyId } = await flytt(d.sheetId, "tillegg", d.tillegg, d.kortB, 1);
    expect(await delt(d.sheetId)).toContainEqual(expect.objectContaining({ radType: "tillegg", aId: d.tillegg, bId: nyId, av: ATT }));
    await flytt(d.sheetId, "tillegg", nyId!, d.kortId);
    expect(await tilleggPaa(d.sheetId)).toEqual([{ id: d.tillegg, kortId: d.kortId, antall: 4 }]);
    expect((await delt(d.sheetId)).filter((x) => x.radType === "tillegg")).toEqual([]);
    await angre(d.sheetId, d.kortB);
    expect(await tilstand(d.sheetId)).toEqual(d.foer);
  });

  it("vare («Kost»): 1 av 3 til B, så resten i A til B: én linje i B; angre = før", async () => {
    const d = await delMedToRader();
    // Varen blir i A ved delingen (runde 23 funn 10), så A har hele (3).
    const { nyId } = await flytt(d.sheetId, "vare", d.vare, d.kortB, 1);
    expect(nyId).not.toBeNull();
    await flytt(d.sheetId, "vare", d.vare, d.kortB);
    const varer = await prismaVarelager.vareforbruk.findMany({ where: { dagsseddelId: d.sheetId } });
    expect(varer.map((v) => [v.id, v.kortId, Number(v.antall)])).toEqual([[d.vare, d.kortB, 3]]);
    await angre(d.sheetId, d.kortB);
    const v = await prismaVarelager.vareforbruk.findMany({ where: { dagsseddelId: d.sheetId } });
    expect(v.map((x) => [x.id, x.kortId, Number(x.antall)])).toEqual([[d.vare, d.kortId, 3]]);
  });

  it("«A [x] · B y»: fordeling med låst sum; x = summen sletter B; x = 0 gir én linje i B (kilden); angre = før", async () => {
    const d = await delMedTillegg4();
    const { nyId } = await flytt(d.sheetId, "tillegg", d.tillegg, d.kortB, 1);
    expect(await fordel(d.sheetId, "tillegg", d.tillegg, nyId!, 2.5)).toEqual({ antallA: 2.5, antallB: 1.5 });
    expect((await tilleggPaa(d.sheetId)).map((x) => x.antall)).toEqual([2.5, 1.5]);
    // Over summen: avvist, ingenting endret.
    await expect(fordel(d.sheetId, "tillegg", d.tillegg, nyId!, 5)).rejects.toThrow(/mellom 0 og 4/);
    expect((await tilleggPaa(d.sheetId)).map((x) => x.antall)).toEqual([2.5, 1.5]);
    // x = 0: én linje i B, og det er kilden.
    await fordel(d.sheetId, "tillegg", d.tillegg, nyId!, 0);
    expect(await tilleggPaa(d.sheetId)).toEqual([{ id: d.tillegg, kortId: d.kortB, antall: 4 }]);
    // Ikke delt lenger.
    await expect(fordel(d.sheetId, "tillegg", d.tillegg, nyId!, 2)).rejects.toThrow(/ikke delt lenger/);
    await angre(d.sheetId, d.kortB);
    expect(await tilstand(d.sheetId)).toEqual(d.foer);
  });

  it("x = summen: B slettes, én linje i A", async () => {
    const d = await delMedTillegg4();
    const { nyId } = await flytt(d.sheetId, "tillegg", d.tillegg, d.kortB, 1);
    await fordel(d.sheetId, "tillegg", d.tillegg, nyId!, 4);
    expect(await tilleggPaa(d.sheetId)).toEqual([{ id: d.tillegg, kortId: d.kortId, antall: 4 }]);
  });

  it("delvis flytt inn i paret legger mengden på halvdelen i målkortet, ingen ny linje", async () => {
    const d = await delMedTillegg4();
    const { nyId } = await flytt(d.sheetId, "tillegg", d.tillegg, d.kortB, 1);
    const r = await flytt(d.sheetId, "tillegg", d.tillegg, d.kortB, 2);
    expect(r.nyId).toBeNull();
    expect(await tilleggPaa(d.sheetId)).toEqual([
      { id: d.tillegg, kortId: d.kortId, antall: 1 },
      { id: nyId, kortId: d.kortB, antall: 3 },
    ]);
    await angre(d.sheetId, d.kortB);
    expect(await tilstand(d.sheetId)).toEqual(d.foer);
  });

  it("maskinen «Del opp» delte: fordeles i feltet; «fører ≤ arbeid» stopper, ingenting endret; angre = før", async () => {
    const d = await delMedToRader();
    const par = (await delt(d.sheetId)).find((x) => x.radType === "maskin")!;
    expect(par.aId).toBe(d.maskin);
    const timer = () => prismaTimer.sheetMachine.findMany({ where: { sheetId: d.sheetId }, orderBy: { createdAt: "asc" } }).then((m) => m.map((x) => Number(x.timer)));
    const foerFordeling = await timer();
    // B har 10–11 + 11:30–13:30 = 3 t arbeid: 4 t maskin i B er brudd.
    await expect(fordel(d.sheetId, "maskin", par.aId, par.bId, 0)).rejects.toThrow(/Maskin|maskin/);
    expect(await timer()).toEqual(foerFordeling);
    await fordel(d.sheetId, "maskin", par.aId, par.bId, 2);
    expect(await timer()).toEqual([2, 2]);
    await angre(d.sheetId, d.kortB);
    expect(await tilstand(d.sheetId)).toEqual(d.foer);
  });

  it("hull: begge halvdelene står alt i A (eldre tilbakeflytt uten sammenslåing) — angre slår dem sammen", async () => {
    const d = await delMedTillegg4();
    const { nyId } = await flytt(d.sheetId, "tillegg", d.tillegg, d.kortB, 1);
    // Slik en tilbakeflytt så ut før runde 22 (c1): halvdelen flyttet hel til A, to linjer der.
    await prismaTimer.sheetTillegg.update({ where: { id: nyId! }, data: { kortId: d.kortId, externalCostObjectId: null } });
    // Nit M9: to halvdeler i samme kort er ikke en delt linje (ingen «Delt»-merke, intet felt).
    expect((await delt(d.sheetId)).filter((x) => x.radType === "tillegg")).toEqual([]);
    await angre(d.sheetId, d.kortB);
    expect(await tilstand(d.sheetId)).toEqual(d.foer);
  });

  it("negativkontroll: «rediger ved attestering» av — attestanten kan ikke fordele, ingenting endret", async () => {
    const d = await delMedTillegg4();
    const { nyId } = await flytt(d.sheetId, "tillegg", d.tillegg, d.kortB, 1);
    await prisma.organizationSetting.update({ where: { organizationId: ORG }, data: { tillattRedigerVedAttestering: false } });
    try {
      await expect(fordel(d.sheetId, "tillegg", d.tillegg, nyId!, 2)).rejects.toThrow(/Rediger ved attestering/);
    } finally {
      await prisma.organizationSetting.update({ where: { organizationId: ORG }, data: { tillattRedigerVedAttestering: true } });
    }
    expect((await tilleggPaa(d.sheetId)).map((x) => x.antall)).toEqual([3, 1]);
  });

  // RETUR (c1) V1: bare ventende linjer fordeles — en attestert halvdel får aldri ny mengde.
  it("V1: tillegg der B-halvdelen er attestert — nei, ingenting endret", async () => {
    const d = await delMedTillegg4();
    const { nyId } = await flytt(d.sheetId, "tillegg", d.tillegg, d.kortB, 1);
    await prismaTimer.sheetTillegg.update({ where: { id: nyId! }, data: { attestertStatus: "attestert" } });
    const foer = await tilstand(d.sheetId);
    await expect(fordel(d.sheetId, "tillegg", d.tillegg, nyId!, 2)).rejects.toThrow(/venter på attestering/);
    expect(await tilstand(d.sheetId)).toEqual(foer);
  });

  it("V1: vare der A-halvdelen er attestert (snapshot) — nei, ingenting endret", async () => {
    const d = await delMedToRader();
    const { nyId } = await flytt(d.sheetId, "vare", d.vare, d.kortB, 1);
    await prismaVarelager.vareforbruk.update({ where: { id: d.vare }, data: { attestertSnapshot: { antall: 2 } } });
    const foer = await tilstand(d.sheetId);
    await expect(fordel(d.sheetId, "vare", d.vare, nyId!, 1)).rejects.toThrow(/venter på attestering/);
    expect(await tilstand(d.sheetId)).toEqual(foer);
  });

  // RETUR (c1) V2: A i P1, B i P2 (kort B byttet prosjekt og beholdt paret). Rett på P1 alene er ikke nok.
  it("V2: attestant med rett på A-prosjektet, ikke på B-prosjektet — nei, ingenting endret; med rett på begge går det", async () => {
    const d = await delMedTillegg4();
    const { nyId } = await flytt(d.sheetId, "tillegg", d.tillegg, d.kortB, 1);
    await prismaTimer.sheetTillegg.update({ where: { id: nyId! }, data: { projectId: P2, externalCostObjectId: null } });
    const rett = (kanAttestere: boolean) =>
      prisma.projectMember.updateMany({ where: { userId: ATT, projectId: P2 }, data: { kanAttestere } });
    await rett(false);
    const foer = await tilstand(d.sheetId);
    try {
      await expect(fordel(d.sheetId, "tillegg", d.tillegg, nyId!, 2)).rejects.toThrow();
      expect(await tilstand(d.sheetId)).toEqual(foer);
    } finally {
      await rett(true);
    }
    // Positiv kontroll: paret leses med ulike prosjekter, så avvisningen over kom fra tilgangen til P2.
    expect(await fordel(d.sheetId, "tillegg", d.tillegg, nyId!, 2)).toEqual({ antallA: 2, antallB: 2 });
  });
});

/**
 * Runde 22 (c1) hull, steg 6 (Kenneth: «reisen blokerer bytte av prosjekt»): målt mot `bde67867` —
 * det som stoppet, var 500-feilen i `flyttJobbTilSted` (rettet i `8fc5cc79`). Vakt: kort B med reise
 * hjem bytter prosjekt med begge reisevalgene; uten valg svarer serveren med `reiseValgMangler`.
 */
describe("runde 22 (c1) — steg 6: kort B med reise bytter prosjekt", () => {
  async function delMedReise() {
    const d = await nyDag({ rader: [{ fra: "07:00", til: "15:00", timer: 7.5, pause: 30 }], maskinTimer: 4 });
    const reise = async (fra: string, til: string) =>
      (await prismaTimer.sheetTimer.create({
        data: { sheetId: d.sheetId, projectId: P1, lonnsartId: ORD, aktivitetId: AKT, fraTid: fra, tilTid: til, timer: 0.92, erReise: true, kortId: d.kortId },
      })).id;
    const ut = await reise("06:05", "07:00");
    const hjem = await reise("15:00", "15:55");
    const foer = await tilstand(d.sheetId);
    const kortB = await del(d.sheetId, d.kortId, "11:00");
    const rader = await prismaTimer.sheetTimer.findMany({ where: { sheetId: d.sheetId, kortId: kortB } });
    expect(rader.map((r) => r.id)).toContain(hjem);
    return { ...d, ut, hjem, kortB, foer };
  }

  it("VAKTTEST runde 23 funn 2: «Flytt reisen med ny tid», så «Angre del opp» — reisen står med tiden før delingen", async () => {
    const d = await delMedReise();
    const r = await dag(ATT).flyttJobb({
      sheetId: d.sheetId, kortId: d.kortB, projectId: P2, byggeplassId: null,
      reise: { valg: "flytt", tider: [{ id: d.hjem, fraTid: "15:00", tilTid: "18:53" }] },
    });
    expect((await prismaTimer.sheetTimer.findUniqueOrThrow({ where: { id: d.hjem } })).tilTid).toBe("18:53");
    await angre(d.sheetId, r.kortId);
    const hjem = await prismaTimer.sheetTimer.findUniqueOrThrow({ where: { id: d.hjem } });
    expect([hjem.projectId, hjem.kortId, hjem.fraTid, hjem.tilTid, Number(hjem.timer)]).toEqual([P1, d.kortId, "15:00", "15:55", 0.92]);
    expect(await tilstand(d.sheetId)).toEqual(d.foer);
  });

  it("VAKTTEST runde 23 funn 2: reise flyttet til B etter delingen, prosjektbytte med ny tid, angre — reisen står i A med tiden før", async () => {
    const d = await delMedReise();
    await flytt(d.sheetId, "reise", d.ut, d.kortB);
    const r = await dag(ATT).flyttJobb({
      sheetId: d.sheetId, kortId: d.kortB, projectId: P2, byggeplassId: null,
      reise: { valg: "flytt", tider: [{ id: d.ut, fraTid: "05:30", tilTid: "07:00" }, { id: d.hjem, fraTid: "15:00", tilTid: "18:53" }] },
    });
    expect((await prismaTimer.sheetTimer.findUniqueOrThrow({ where: { id: d.ut } })).fraTid).toBe("05:30");
    await angre(d.sheetId, r.kortId);
    expect(await tilstand(d.sheetId)).toEqual(d.foer);
  });

  it("uten reisevalg: serveren ber om valget (ingen 500), ingenting endret", async () => {
    const d = await delMedReise();
    await expect(dag(ATT).flyttJobb({ sheetId: d.sheetId, kortId: d.kortB, projectId: P2, byggeplassId: null })).rejects.toThrow(/Velg om reisen/);
    expect((await prismaTimer.sheetTimer.findMany({ where: { sheetId: d.sheetId } })).every((r) => r.projectId === P1)).toBe(true);
  });

  it("«Flytt reisen med ny tid»: kort B og reisen står i P2 med ny tid, paret står, kort A uendret", async () => {
    const d = await delMedReise();
    const r = await dag(ATT).flyttJobb({
      sheetId: d.sheetId, kortId: d.kortB, projectId: P2, byggeplassId: null,
      reise: { valg: "flytt", tider: [{ id: d.hjem, fraTid: "15:00", tilTid: "16:10" }] },
    });
    const hjem = await prismaTimer.sheetTimer.findUniqueOrThrow({ where: { id: d.hjem } });
    expect([hjem.projectId, hjem.kortId, hjem.tilTid]).toEqual([P2, r.kortId, "16:10"]);
    const a = await prismaTimer.sheetTimer.findMany({ where: { sheetId: d.sheetId, kortId: d.kortId } });
    expect(a.every((x) => x.projectId === P1)).toBe(true);
    expect(a.map((x) => x.id)).toContain(d.ut);
    const info = await delOppKortInfo({ prisma, prismaTimer, prismaVarelager } as never, [d.sheetId]);
    expect(info.par.get(d.sheetId)).toEqual([{ kortIdA: d.kortId, kortIdB: r.kortId }]);
  });

  it("«Slett reisen»: kort B står i P2 uten reise hjem", async () => {
    const d = await delMedReise();
    const r = await dag(ATT).flyttJobb({ sheetId: d.sheetId, kortId: d.kortB, projectId: P2, byggeplassId: null, reise: { valg: "slett" } });
    expect(await prismaTimer.sheetTimer.findUnique({ where: { id: d.hjem } })).toBeNull();
    const b = await prismaTimer.sheetTimer.findMany({ where: { sheetId: d.sheetId, kortId: r.kortId } });
    expect(b.length).toBeGreaterThan(0);
    expect(b.every((x) => x.projectId === P2)).toBe(true);
  });
});

/**
 * Runde 23 funn 4 (Kenneth 01.12: paret beholdes som par; «Linjen føres på hvert korts prosjekt»):
 * etter prosjektbytte på kort B står paret i P1/P2. Flytt til partneren går, og linja føres på
 * målkortets prosjekt; et annet kort i P2 er fortsatt ikke et mål, og tilgangen gjelder målprosjektet.
 */
/**
 * Runde 23 funn 6 (Kenneth 01.12): arbeideren ser delingen som «Delt av {navn} {tid}» på begge
 * halvdelene, ikke «Korrigert av … 4 → 2». Delt/endret vare får samme merke.
 */
describe("runde 23 funn 6 — «Delt av» hos arbeideren", () => {
  const leser = async (sheetId: string, userId = ARB) =>
    (await dag(userId).hentMedId({ id: sheetId })) as unknown as {
      korrigeringer: Record<"timer" | "tillegg" | "maskin", Record<string, unknown>>;
      deltAv: Record<string, { avNavn: string | null }>;
    };

  it("VAKTTEST runde 23 funn 6: tillegg 1 av 4 og vare 1 av 3 til B, så ny fordeling — «Delt av Kari attestant» på alle fire halvdeler, ingen «Korrigert av»", async () => {
    const d = await nyDag({ rader: [{ fra: "07:00", til: "11:00", timer: 4 }, { fra: "11:30", til: "13:30", timer: 2 }], maskinTimer: 4, vareRad: 1 });
    await prismaTimer.sheetTillegg.update({ where: { id: d.tillegg }, data: { antall: 4 } });
    const kortB = await del(d.sheetId, d.kortId, "10:00");
    const t = await flytt(d.sheetId, "tillegg", d.tillegg, kortB, 1);
    const v = await flytt(d.sheetId, "vare", d.vare, kortB, 1);
    await dag(ATT).fordelDeltLinje({ sheetId: d.sheetId, radType: "tillegg", aId: d.tillegg, bId: t.nyId!, antallA: 2 });
    const l = await leser(d.sheetId);
    for (const n of [`tillegg:${d.tillegg}`, `tillegg:${t.nyId}`, `vare:${d.vare}`, `vare:${v.nyId}`]) expect(l.deltAv[n]?.avNavn).toBe("Kari attestant");
    expect(l.korrigeringer.tillegg).toEqual({});
    expect(Object.keys(l.korrigeringer.timer)).toEqual([]);
  });

  it("negativkontroll: arbeiderens egen deling (utkast) gir ingen «Delt av»", async () => {
    const d = await nyDag({ rader: [{ fra: "07:00", til: "11:00", timer: 4 }], maskinTimer: 2 });
    await prismaTimer.dailySheet.update({ where: { id: d.sheetId }, data: { status: "draft" } });
    await dag(ARB).delJobb({ sheetId: d.sheetId, kortId: d.kortId, kl: "09:00", externalCostObjectIdB: null });
    expect((await leser(d.sheetId)).deltAv).toEqual({});
  });
});

describe("runde 23 funn 4 — paret i to prosjekter", () => {
  async function parIToProsjekter() {
    const d = await nyDag({ rader: [{ fra: "07:00", til: "15:00", timer: 7.5, pause: 30 }], maskinTimer: 4 });
    const foer = await tilstand(d.sheetId);
    const b0 = await del(d.sheetId, d.kortId, "11:00");
    const r = await dag(ATT).flyttJobb({ sheetId: d.sheetId, kortId: b0, projectId: P2, byggeplassId: null });
    return { ...d, kortB: r.kortId, foer };
  }

  it("VAKTTEST runde 23 funn 4: vare (1 av 3) og tillegg til kort B i P2 — føres i P2; angre = før", async () => {
    const d = await parIToProsjekter();
    const { nyId } = await flytt(d.sheetId, "vare", d.vare, d.kortB, 1);
    const [a, b] = await Promise.all([
      prismaVarelager.vareforbruk.findUniqueOrThrow({ where: { id: d.vare } }),
      prismaVarelager.vareforbruk.findUniqueOrThrow({ where: { id: nyId! } }),
    ]);
    expect([a.projectId, a.kortId, Number(a.antall)]).toEqual([P1, d.kortId, 2]);
    expect([b.projectId, b.kortId, Number(b.antall)]).toEqual([P2, d.kortB, 1]);
    await flytt(d.sheetId, "tillegg", d.tillegg, d.kortB);
    const t = await prismaTimer.sheetTillegg.findUniqueOrThrow({ where: { id: d.tillegg } });
    expect([t.projectId, t.kortId]).toEqual([P2, d.kortB]);
    // Delt linje over prosjektgrensen: feltet «A x · B y» fordeler videre.
    expect(await dag(ATT).fordelDeltLinje({ sheetId: d.sheetId, radType: "vare", aId: d.vare, bId: nyId!, antallA: 1 })).toEqual({ antallA: 1, antallB: 2 });
    await angre(d.sheetId, d.kortB);
    expect(await tilstand(d.sheetId)).toEqual(d.foer);
  });

  it("negativkontroll: et kort i P2 som ikke er partneren, er ikke et mål — ingenting endret", async () => {
    const d = await parIToProsjekter();
    const annet = randomUUID();
    await prismaTimer.sheetTimer.create({
      data: { sheetId: d.sheetId, projectId: P2, lonnsartId: ORD, aktivitetId: AKT, fraTid: "16:00", tilTid: "17:00", timer: 1, kortId: annet },
    });
    const foer = await tilstand(d.sheetId);
    await expect(flytt(d.sheetId, "vare", d.vare, annet, 1)).rejects.toThrow(/samme prosjekt/);
    expect(await tilstand(d.sheetId)).toEqual(foer);
  });

  it("tilgang: attestant uten rett på P2 kan ikke flytte til kort B i P2 — ingenting endret", async () => {
    const d = await parIToProsjekter();
    const rett = (kanAttestere: boolean) =>
      prisma.projectMember.updateMany({ where: { userId: ATT, projectId: P2 }, data: { kanAttestere } });
    await rett(false);
    const foer = await tilstand(d.sheetId);
    try {
      await expect(flytt(d.sheetId, "vare", d.vare, d.kortB, 1)).rejects.toThrow();
      expect(await tilstand(d.sheetId)).toEqual(foer);
    } finally {
      await rett(true);
    }
  });
});

describe("runde 22 (c1) — «Delt»-merket på timeradene", () => {
  it("timeraden «Del opp» delte, står som delt par (A-del og B-del)", async () => {
    const d = await delMedToRader();
    const b = await prismaTimer.sheetTimer.findFirstOrThrow({ where: { sheetId: d.sheetId, parentRadId: d.rader[0]! } });
    const info = await delOppKortInfo({ prisma, prismaTimer, prismaVarelager } as never, [d.sheetId]);
    expect(info.delt.get(d.sheetId)).toContainEqual(expect.objectContaining({ radType: "timer", aId: d.rader[0], bId: b.id }));
  });
});

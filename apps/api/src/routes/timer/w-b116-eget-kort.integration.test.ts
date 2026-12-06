import { randomUUID } from "node:crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@sitedoc/db";
import { prismaTimer } from "@sitedoc/db-timer";
import { prismaMaskin } from "@sitedoc/db-maskin";
import { prismaVarelager } from "@sitedoc/db-varelager";
import { dagsseddelRouter } from "./dagsseddel";
import { vareforbrukRouter } from "../vareforbruk";

/**
 * W-B116 (Kenneth 2026-12-02: «B116. nei -> ikke slå sammen rader i dagskortmodus», «Ja på begge»).
 * Mot EKTE Postgres (engangs-DB), gjennom ruterne (`createCaller`). Dagskortets vindu sender nå en
 * ny kort-id for hver ny rad (web-testen `w-b116-eget-kort.test.tsx`); her er serverdelen:
 *
 *  1  To rader med samme prosjekt/byggeplass/underprosjekt i hvert sitt kort: tillegg og utlegg
 *     koblet til rad 2 UTEN kort-id får rad 2s kort (før: eldste kort, regel 3). Maskin (K6) og
 *     vare koblet til rad 2 får også rad 2s kort.
 *  2  Lagret rad som får ny nøkkel med oppgitt kort-id (dagskortet) havner i det kortet, ikke i
 *     eldste kort med den nye nøkkelen; tillegget koblet til raden følger med.
 *  N1 Oppgitt kort-id med UENDRET nøkkel: raden står i sitt kort.
 *  N2 Utlegg uten timerad og uten kort-id: regel 3 (eldste kort) som før. Tillegg uten timerad avvises
 *     fra 2026-12-06 (Kenneth: «kost -> ingen timerad -> skal ikke være lov»).
 *  N3 Oppgitt kort-id som står på en annen sedel avvises (K1).
 *  H5 Utlegg koblet til rad 2, men med en annen byggeplass (annen nøkkel): regel 3, ikke rad 2s kort.
 *  H2 Oppgitt kort-id på en arbeidsrad som blir reise ignoreres: kortet velges som før (regel 3).
 *
 * Rød på `84da2e21`: 1 (tillegg, utlegg) og 2.
 */

const id = (n: string) => `0b116000-0000-4000-8000-0000000000${n}`;
const ARB = id("02");
const ORG = id("01");
const P = id("11");
const ECO = id("21");
const TL = id("41");
const AKT = id("44");
const TILLEGG = id("48");
const KATEGORI = id("49");
const MASKIN = id("51");
const VARE = id("61");
const BP = id("31");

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
const dag = () => dagsseddelRouter.createCaller(ctx(ARB));
const vare = () => vareforbrukRouter.createCaller(ctx(ARB));

let datoTeller = 0;
const nyDato = () => new Date(Date.UTC(2026, 10, 5) + datoTeller++ * 86_400_000);
const iso = (d: Date) => d.toISOString().slice(0, 10);

const rad = (fraTid: string, tilTid: string, timer: number) => ({
  projectId: P,
  lonnsartId: TL,
  aktivitetId: AKT,
  timer,
  fraTid,
  tilTid,
});

/** Ny dag med to rader på samme nøkkel, hver i sitt kort (slik dagskort-vinduet nå lagrer dem). */
async function nyDag() {
  const dato = nyDato();
  const sheetId = randomUUID();
  await prismaTimer.dailySheet.create({
    data: { id: sheetId, clientUuid: sheetId, organizationId: ORG, userId: ARB, registrertAvUserId: ARB, aktivitetId: AKT, dato, status: "draft" },
  });
  const k1 = randomUUID();
  const k2 = randomUUID();
  const r1 = await dag().tilfoyTimerRad({ sheetId, ...rad("07:00", "11:00", 4), kortId: k1 });
  const r2 = await dag().tilfoyTimerRad({ sheetId, ...rad("12:00", "15:00", 3), kortId: k2 });
  return { sheetId, dato, k1, k2, r1, r2 };
}

const kortTillegg = async (tid: string) => (await prismaTimer.sheetTillegg.findUniqueOrThrow({ where: { id: tid } })).kortId;

async function ryddOpp() {
  const sedler = await prismaTimer.dailySheet.findMany({ where: { userId: ARB }, select: { id: true } });
  const sids = sedler.map((s) => s.id);
  if (sids.length > 0) {
    for (const t of ["sheet_timer_forslag", "sheet_rad_historikk", "sheet_machines", "sheet_tillegg", "sheet_utlegg", "sheet_timer"]) {
      await prismaTimer.$executeRawUnsafe(`DELETE FROM "timer"."${t}" WHERE sheet_id = ANY($1::text[])`, sids);
    }
    await prismaTimer.dailySheet.deleteMany({ where: { id: { in: sids } } });
  }
  await prismaVarelager.vareforbruk.deleteMany({ where: { registrertAvUserId: ARB } });
  await prismaVarelager.vare.deleteMany({ where: { id: VARE } });
  await prismaMaskin.equipment.deleteMany({ where: { id: MASKIN } });
  await prismaTimer.expenseCategory.deleteMany({ where: { id: KATEGORI } });
  await prismaTimer.tillegg.deleteMany({ where: { id: TILLEGG } });
  await prismaTimer.lonnsart.deleteMany({ where: { id: TL } });
  await prismaTimer.aktivitet.deleteMany({ where: { id: AKT } });
  await prisma.activity.deleteMany({ where: { actorUserId: ARB } });
  await prisma.externalCostObject.deleteMany({ where: { id: ECO } });
  await prisma.byggeplass.deleteMany({ where: { id: BP } });
  await prisma.projectModule.deleteMany({ where: { projectId: P } });
  await prisma.projectMember.deleteMany({ where: { projectId: P } });
  await prisma.project.deleteMany({ where: { id: P } });
  await prisma.organizationSetting.deleteMany({ where: { organizationId: ORG } });
  await prisma.organizationModule.deleteMany({ where: { organizationId: ORG } });
  await prisma.organizationMember.deleteMany({ where: { organizationId: ORG } });
  await prisma.organization.deleteMany({ where: { id: ORG } });
  await prisma.user.deleteMany({ where: { id: ARB } });
}

beforeAll(async () => {
  await ryddOpp();
  await prisma.user.create({ data: { id: ARB, email: "wb116-arbeider@sitedoc.test", name: "Arbeider B116", role: "user" } });
  await prisma.organization.create({ data: { id: ORG, name: "W-B116-firma" } });
  await prisma.organizationMember.create({ data: { userId: ARB, organizationId: ORG, status: "aktiv" } });
  await prisma.organizationModule.createMany({
    data: ["timer", "maskin", "varelager"].map((moduleSlug) => ({ organizationId: ORG, moduleSlug, status: "aktiv" })),
  });
  await prisma.organizationSetting.create({ data: { organizationId: ORG, timerRegistreringsmodus: "dagskort" } });
  await prisma.project.create({ data: { id: P, projectNumber: "WB116-1", name: "W-B116 prosjekt", primaryOrganizationId: ORG } });
  await prisma.projectModule.createMany({
    data: ["timer", "varelager"].map((moduleSlug) => ({ projectId: P, moduleSlug, organizationId: ORG, status: "aktiv" })),
  });
  await prisma.projectMember.create({ data: { userId: ARB, projectId: P, role: "member" } });
  await prisma.externalCostObject.create({
    data: { id: ECO, organizationId: ORG, projectId: P, proAdmId: "B116-E1", kortNavn: "Grøft", kilde: "manuell", opprettetAvUserId: ARB },
  });
  await prisma.byggeplass.create({ data: { id: BP, projectId: P, name: "W-B116 B1" } });
  await prismaTimer.lonnsart.create({
    data: { id: TL, organizationId: ORG, type: "ordinaer", navn: "Timelønn", erStandardvalg: true, aktiv: true, rekkefolge: 1 },
  });
  await prismaTimer.aktivitet.create({ data: { id: AKT, organizationId: ORG, navn: "Anleggsarbeid" } });
  await prismaTimer.tillegg.create({ data: { id: TILLEGG, organizationId: ORG, navn: "Smuss", type: "avhuking" } });
  await prismaTimer.expenseCategory.create({ data: { id: KATEGORI, organizationId: ORG, navn: "Parkering", ordning: "utlegg" } });
  await prismaMaskin.equipment.create({
    data: { id: MASKIN, organizationId: ORG, kategori: "anleggsmaskin", type: "gravemaskin", internNavn: "Graver", utleieEnhet: "time" },
  });
  await prismaVarelager.vare.create({ data: { id: VARE, organizationId: ORG, navn: "0-22", enhet: "tonn" } });
});
afterAll(ryddOpp);

describe("W-B116 — ny rad i dagskort-modus får eget kort", () => {
  it("🔴 1: tillegg, utlegg, maskin og vare koblet til rad 2 får rad 2s kort", async () => {
    const d = await nyDag();
    expect(d.r1.kortId).toBe(d.k1);
    expect(d.r2.kortId).toBe(d.k2);
    const tl = await dag().tilfoyTilleggRad({ sheetId: d.sheetId, projectId: P, tilleggId: TILLEGG, antall: 1, sheetTimerId: d.r2.id });
    const ut = await dag().tilfoyUtleggRad({ sheetId: d.sheetId, projectId: P, expenseCategoryId: KATEGORI, belop: 50, sheetTimerId: d.r2.id });
    await dag().maskin.tilfoy({ sheetId: d.sheetId, projectId: P, vehicleId: MASKIN, timer: 1, sheetTimerId: d.r2.id, fraTid: "12:00", tilTid: "13:00" });
    const v = await vare().opprett({ projectId: P, dato: iso(d.dato), vareId: VARE, antall: 1, dagsseddelId: d.sheetId, sheetTimerId: d.r2.id });
    expect({
      tillegg: await kortTillegg(tl.id),
      utlegg: (await prismaTimer.sheetUtlegg.findUniqueOrThrow({ where: { id: ut.id } })).kortId,
      maskin: (await prismaTimer.sheetMachine.findFirstOrThrow({ where: { sheetId: d.sheetId } })).kortId,
      vare: (await prismaVarelager.vareforbruk.findUniqueOrThrow({ where: { id: v.id } })).kortId,
    }).toEqual({ tillegg: d.k2, utlegg: d.k2, maskin: d.k2, vare: d.k2 });
  });

  it("🔴 2: lagret rad med ny nøkkel og oppgitt kort-id får det kortet; koblet tillegg følger", async () => {
    const d = await nyDag();
    // Et eldre kort med nøkkelen raden flyttes til — regel 3 ville lagt raden der.
    const k3 = randomUUID();
    await dag().tilfoyTimerRad({ sheetId: d.sheetId, ...rad("16:00", "17:00", 1), externalCostObjectId: ECO, kortId: k3 });
    const tl = await dag().tilfoyTilleggRad({ sheetId: d.sheetId, projectId: P, tilleggId: TILLEGG, antall: 1, sheetTimerId: d.r2.id });
    const nytt = randomUUID();
    const o = await dag().oppdaterTimerRad({ id: d.r2.id, fraTid: "12:00", tilTid: "15:00", externalCostObjectId: ECO, kortId: nytt });
    expect(o.kortId).toBe(nytt);
    expect((await prismaTimer.sheetTimer.findUniqueOrThrow({ where: { id: d.r2.id } })).kortId).toBe(nytt);
    expect(await kortTillegg(tl.id)).toBe(nytt);
  });

  it("N1: oppgitt kort-id med uendret nøkkel — raden står i sitt kort", async () => {
    const d = await nyDag();
    const o = await dag().oppdaterTimerRad({ id: d.r2.id, fraTid: "12:00", tilTid: "14:00", kortId: randomUUID() });
    expect(o.kortId).toBe(d.k2);
  });

  // Omskrevet med hjemmel (Kenneth 2026-12-06: «kost -> ingen timerad -> skal ikke være lov»): et tillegg
  // uten timerad finnes ikke lenger i dagskortet; regel 3 vaktes videre med utlegget.
  it("N2 (2026-12-06): tillegg uten timerad avvises; utlegg uten timerad og uten kort-id får eldste kort (regel 3) som før", async () => {
    const d = await nyDag();
    await expect(dag().tilfoyTilleggRad({ sheetId: d.sheetId, projectId: P, tilleggId: TILLEGG, antall: 1 })).rejects.toMatchObject({
      code: "BAD_REQUEST", cause: { feilNokkel: "timer.tillegg.timeradPaakrevd" },
    });
    const ut = await dag().tilfoyUtleggRad({ sheetId: d.sheetId, projectId: P, expenseCategoryId: KATEGORI, belop: 50 });
    expect((await prismaTimer.sheetUtlegg.findUniqueOrThrow({ where: { id: ut.id } })).kortId).toBe(d.k1);
  });

  it("N3: oppgitt kort-id fra en annen sedel avvises", async () => {
    const a = await nyDag();
    const b = await nyDag();
    const feil = await dag()
      .oppdaterTimerRad({ id: b.r2.id, fraTid: "12:00", tilTid: "15:00", externalCostObjectId: ECO, kortId: a.k1 })
      .then(() => null, (e: unknown) => e as { code?: string });
    expect(feil?.code).toBe("BAD_REQUEST");
    expect((await prismaTimer.sheetTimer.findUniqueOrThrow({ where: { id: b.r2.id } })).kortId).toBe(b.k2);
  });

  it("H5: utlegg koblet til rad 2 med annen byggeplass enn raden får regel 3, ikke rad 2s kort", async () => {
    const d = await nyDag();
    // Eldste kort med nøkkelen P/B1 — regel 3 legger utlegget her.
    const k3 = randomUUID();
    await dag().tilfoyTimerRad({ sheetId: d.sheetId, ...rad("16:00", "17:00", 1), byggeplassId: BP, kortId: k3 });
    const ut = await dag().tilfoyUtleggRad({
      sheetId: d.sheetId, projectId: P, byggeplassId: BP, expenseCategoryId: KATEGORI, belop: 50, sheetTimerId: d.r2.id,
    });
    const lagret = await prismaTimer.sheetUtlegg.findUniqueOrThrow({ where: { id: ut.id } });
    expect(lagret.sheetTimerId).toBe(d.r2.id);
    expect(lagret.byggeplassId).toBe(BP);
    expect(lagret.kortId).toBe(k3);
  });

  it("H2: oppgitt kort-id på arbeidsrad som blir reise ignoreres — regel 3 som før", async () => {
    const d = await nyDag();
    const nytt = randomUUID();
    const o = await dag().oppdaterTimerRad({ id: d.r2.id, fraTid: "12:00", tilTid: "15:00", erReise: true, kortId: nytt });
    expect(o.erReise).toBe(true);
    expect(o.kortId).not.toBe(nytt);
    expect((await prismaTimer.sheetTimer.findUniqueOrThrow({ where: { id: d.r2.id } })).kortId).toBe(d.k1);
  });
});

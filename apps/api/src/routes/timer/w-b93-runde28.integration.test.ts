import { randomUUID } from "node:crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@sitedoc/db";
import { prismaTimer } from "@sitedoc/db-timer";
import { prismaMaskin } from "@sitedoc/db-maskin";
import { prismaVarelager } from "@sitedoc/db-varelager";
import { dagsseddelRouter } from "./dagsseddel";
import { vareforbrukRouter } from "../vareforbruk";

/**
 * W-B93 RETUR runde 28 (Kenneth 2026-12-02, B93: «arbeideren må be attestant om å sende tilbake for
 * redigering»; B118: «vi kan ikke redigere et kort uten at vi risikerer å måtte røre et attestert kort»).
 * Mot EKTE Postgres (engangs-DB), gjennom ruterne (`createCaller`).
 *
 *  1  Vare på en attestert timerad: arbeideren får `timer.feil.linjeAttestert` på endre og slett.
 *  2  Admin på en annens dag får fortsatt rådet «gjenåpne raden» (`vareforbruk.feil.timeradAttestert`).
 *  3  Ny linje med oppgitt kort-id på et kort med attestert linje avvises i alle sju veiene
 *     (`timer.feil.harAttestertLinje`): timer, delt reise, tillegg, utlegg, maskin, vare (dagskort), forson.
 *  N1 Ny linje uten kort-id (regel 3, kjent rest) og på nytt kort går igjennom.
 *  N2 Telefonens vare (uten `krevTimerad`) på samme kort avvises (M1 RETUR 3, Kenneth 2026-12-02 «Vi mangler
 *     dette på telefon»): `timer.feil.harAttestertLinje`, ingen rad skrevet. Før RETUR 3 slapp den igjennom.
 *  N3 En vare på en ÅPEN timerad endres og slettes som før.
 *  4  Vare på en ERSTATTET timerad avvises også for eieren (mutant R2). Admin-sletting på attestert
 *     timerad avvises (Kontrollør 02.12: «ja, avvis») — dekket i test 2.
 *  N4 Attestanten legger fortsatt ny linje med oppgitt kort-id på et låst kort på en sendt dag
 *     (eier-sjekken i `krevNyLinjeKortAapen`; mutant K8).
 *
 * Rød på `fe92690b`: 1–3.
 */

const id = (n: string) => `0b932800-0000-4000-8000-0000000000${n}`;
const ARB = id("02");
const ADM = id("03");
const ORG = id("01");
const P = id("11");
const TL = id("41");
const AKT = id("44");
const TILLEGG = id("48");
const KATEGORI = id("49");
const MASKIN = id("51");
const VARE = id("61");
const SNAPSHOT = { lonnsart: { navn: "Timelønn", sats: 412.5 }, attestertAv: "attestant" };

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
const vare = (userId = ARB) => vareforbrukRouter.createCaller(ctx(userId));

let datoTeller = 0;
const nyDato = () => new Date(Date.UTC(2026, 10, 5) + datoTeller++ * 86_400_000);
const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Returnert dag. Kort K: timerad A attestert (07–11) med vare V (ikke attestert selv), timerad B åpen (12–15) med vare W. */
async function nyDag(laast: "attestert" | "erstattet" = "attestert", status: "returned" | "sent" = "returned") {
  const dato = nyDato();
  const sheetId = randomUUID();
  const kortId = randomUUID();
  await prismaTimer.dailySheet.create({
    data: { id: sheetId, clientUuid: sheetId, organizationId: ORG, userId: ARB, registrertAvUserId: ARB, aktivitetId: AKT, dato, status },
  });
  const felles = { sheetId, aktivitetId: AKT, projectId: P, kortId, lonnsartId: TL, pauseMin: 0 };
  const a = await prismaTimer.sheetTimer.create({
    data: { ...felles, fraTid: "07:00", tilTid: "11:00", timer: 4, attestertStatus: laast, attestertSnapshot: SNAPSHOT },
  });
  const b = await prismaTimer.sheetTimer.create({ data: { ...felles, fraTid: "12:00", tilTid: "15:00", timer: 3 } });
  const vf = (sheetTimerId: string) =>
    prismaVarelager.vareforbruk.create({
      data: { dato, projectId: P, vareId: VARE, antall: 2.3, registrertAvUserId: ARB, dagsseddelId: sheetId, sheetTimerId, kortId },
    });
  const v = await vf(a.id);
  const w = await vf(b.id);
  return { sheetId, kortId, dato, a, b, v, w };
}

type Feil = { code?: string; cause?: { feilNokkel?: string } };
async function avvist(p: Promise<unknown>, kode: string, noekkel: string) {
  const feil = await p.then(
    () => null,
    (e: unknown) => e as Feil,
  );
  expect(feil, "kallet skulle vært avvist").not.toBeNull();
  expect([feil!.code, feil!.cause?.feilNokkel]).toEqual([kode, noekkel]);
}
const LINJE = "timer.feil.linjeAttestert";
const HEL = "timer.feil.harAttestertLinje";

async function ryddOpp() {
  const sedler = await prismaTimer.dailySheet.findMany({ where: { userId: ARB }, select: { id: true } });
  const sids = sedler.map((s) => s.id);
  if (sids.length > 0) {
    for (const t of ["sheet_timer_forslag", "sheet_rad_historikk", "sheet_machines", "sheet_tillegg", "sheet_utlegg", "sheet_timer"]) {
      await prismaTimer.$executeRawUnsafe(`DELETE FROM "timer"."${t}" WHERE sheet_id = ANY($1::text[])`, sids);
    }
    await prismaTimer.dailySheet.deleteMany({ where: { id: { in: sids } } });
  }
  await prismaVarelager.vareforbruk.deleteMany({ where: { registrertAvUserId: { in: [ARB, ADM] } } });
  await prismaVarelager.vare.deleteMany({ where: { id: VARE } });
  await prismaMaskin.equipment.deleteMany({ where: { id: MASKIN } });
  await prismaTimer.expenseCategory.deleteMany({ where: { id: KATEGORI } });
  await prismaTimer.tillegg.deleteMany({ where: { id: TILLEGG } });
  await prismaTimer.lonnsart.deleteMany({ where: { id: TL } });
  await prismaTimer.aktivitet.deleteMany({ where: { id: AKT } });
  await prisma.activity.deleteMany({ where: { actorUserId: { in: [ARB, ADM] } } });
  await prisma.projectModule.deleteMany({ where: { projectId: P } });
  await prisma.projectMember.deleteMany({ where: { projectId: P } });
  await prisma.project.deleteMany({ where: { id: P } });
  await prisma.organizationSetting.deleteMany({ where: { organizationId: ORG } });
  await prisma.organizationModule.deleteMany({ where: { organizationId: ORG } });
  await prisma.organizationMember.deleteMany({ where: { organizationId: ORG } });
  await prisma.organization.deleteMany({ where: { id: ORG } });
  await prisma.user.deleteMany({ where: { id: { in: [ARB, ADM] } } });
}

beforeAll(async () => {
  await ryddOpp();
  await prisma.user.createMany({
    data: [
      { id: ARB, email: "wb93r28-arbeider@sitedoc.test", name: "Arbeider R28", role: "user" },
      { id: ADM, email: "wb93r28-admin@sitedoc.test", name: "Admin R28", role: "user" },
    ],
  });
  await prisma.organization.create({ data: { id: ORG, name: "W-B93 R28-firma" } });
  await prisma.organizationMember.createMany({
    data: [ARB, ADM].map((userId) => ({ userId, organizationId: ORG, status: "aktiv" })),
  });
  await prisma.organizationModule.createMany({
    data: ["timer", "maskin", "varelager"].map((moduleSlug) => ({ organizationId: ORG, moduleSlug, status: "aktiv" })),
  });
  await prisma.organizationSetting.create({ data: { organizationId: ORG, timerRegistreringsmodus: "prosjektkort", tillattRedigerVedAttestering: true } });
  await prisma.project.create({ data: { id: P, projectNumber: "WB93R28-1", name: "W-B93 R28 prosjekt", primaryOrganizationId: ORG } });
  await prisma.projectModule.createMany({
    data: ["timer", "varelager"].map((moduleSlug) => ({ projectId: P, moduleSlug, organizationId: ORG, status: "aktiv" })),
  });
  await prisma.projectMember.createMany({
    data: [
      { userId: ARB, projectId: P, role: "member" },
      { userId: ADM, projectId: P, role: "admin", kanAttestere: true },
    ],
  });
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

const antallPaaKort = async (d: Awaited<ReturnType<typeof nyDag>>) => ({
  timer: await prismaTimer.sheetTimer.count({ where: { sheetId: d.sheetId } }),
  tillegg: await prismaTimer.sheetTillegg.count({ where: { sheetId: d.sheetId } }),
  utlegg: await prismaTimer.sheetUtlegg.count({ where: { sheetId: d.sheetId } }),
  maskin: await prismaTimer.sheetMachine.count({ where: { sheetId: d.sheetId } }),
  varer: await prismaVarelager.vareforbruk.count({ where: { dagsseddelId: d.sheetId } }),
});

describe("W-B93 runde 28 — vare og ny linje på et kort med attestert linje", () => {
  it("🔴 1: vare på attestert timerad — arbeideren får felles nøkkel på endre og slett", async () => {
    const d = await nyDag();
    await avvist(vare().oppdater({ id: d.v.id, antall: 5 }), "PRECONDITION_FAILED", LINJE);
    await avvist(vare().slett({ id: d.v.id }), "PRECONDITION_FAILED", LINJE);
    const v = await prismaVarelager.vareforbruk.findUniqueOrThrow({ where: { id: d.v.id } });
    expect(Number(v.antall)).toBe(2.3);
  });

  it("🔴 2: admin på en annens dag får rådet «gjenåpne raden» som oversatt nøkkel", async () => {
    const d = await nyDag();
    await avvist(vare(ADM).oppdater({ id: d.v.id, antall: 5 }), "FORBIDDEN", "vareforbruk.feil.timeradAttestert");
    await avvist(vare(ADM).slett({ id: d.v.id }), "FORBIDDEN", "vareforbruk.feil.timeradAttestert");
    expect(await prismaVarelager.vareforbruk.count({ where: { id: d.v.id } })).toBe(1);
  });

  it("🔴 3: ny linje med oppgitt kort-id på låst kort avvises i alle sju veiene", async () => {
    const d = await nyDag();
    const foer = await antallPaaKort(d);
    const k = d.kortId;
    const timerRad = { projectId: P, lonnsartId: TL, aktivitetId: AKT, timer: 1, fraTid: "16:00", tilTid: "17:00" };
    await avvist(dag().tilfoyTimerRad({ sheetId: d.sheetId, ...timerRad, kortId: k }), "PRECONDITION_FAILED", HEL);
    await avvist(
      dag().tilfoyDeltReise({
        sheetId: d.sheetId, vei: "fram", del1: { fraTid: "23:00", tilTid: "24:00" }, del2: { fraTid: "00:00", tilTid: "01:00" },
        projectId: P, lonnsartId: TL, aktivitetId: AKT, reiseKilde: "manuell", reiseRegel: {}, kortId: k, reiseIKort: true,
      }),
      "PRECONDITION_FAILED",
      HEL,
    );
    await avvist(dag().tilfoyTilleggRad({ sheetId: d.sheetId, projectId: P, tilleggId: TILLEGG, antall: 1, kortId: k }), "PRECONDITION_FAILED", HEL);
    await avvist(dag().tilfoyUtleggRad({ sheetId: d.sheetId, projectId: P, expenseCategoryId: KATEGORI, belop: 50, kortId: k }), "PRECONDITION_FAILED", HEL);
    await avvist(dag().maskin.tilfoy({ sheetId: d.sheetId, projectId: P, vehicleId: MASKIN, timer: 1, kortId: k }), "PRECONDITION_FAILED", HEL);
    await avvist(
      vare().opprett({ projectId: P, dato: iso(d.dato), vareId: VARE, antall: 1, dagsseddelId: d.sheetId, sheetTimerId: d.b.id, kortId: k, krevTimerad: true }),
      "PRECONDITION_FAILED",
      HEL,
    );
    await avvist(dag().forsonDagskort({ sheetId: d.sheetId, nyeRader: [{ ...timerRad, kortId: k }] }), "PRECONDITION_FAILED", HEL);
    expect(await antallPaaKort(d)).toEqual(foer);
  });

  it("🔴 4: vare på erstattet timerad — eieren avvises på endre og slett", async () => {
    const d = await nyDag("erstattet");
    await avvist(vare().oppdater({ id: d.v.id, antall: 5 }), "PRECONDITION_FAILED", LINJE);
    await avvist(vare().slett({ id: d.v.id }), "PRECONDITION_FAILED", LINJE);
    expect(Number((await prismaVarelager.vareforbruk.findUniqueOrThrow({ where: { id: d.v.id } })).antall)).toBe(2.3);
  });

  it("N4: attestanten legger ny linje med oppgitt kort-id på låst kort på en sendt dag", async () => {
    const d = await nyDag("attestert", "sent");
    const adm = dagsseddelRouter.createCaller(ctx(ADM));
    await adm.tilfoyTilleggRad({ sheetId: d.sheetId, projectId: P, tilleggId: TILLEGG, antall: 1, kortId: d.kortId });
    await adm.maskin.tilfoy({ sheetId: d.sheetId, projectId: P, vehicleId: MASKIN, timer: 1, kortId: d.kortId });
    expect(await prismaTimer.sheetTillegg.count({ where: { sheetId: d.sheetId, kortId: d.kortId } })).toBe(1);
    expect(await prismaTimer.sheetMachine.count({ where: { sheetId: d.sheetId } })).toBe(1);
  });

  it("N1: ny linje uten kort-id (regel 3) og på nytt kort går igjennom", async () => {
    const d = await nyDag();
    await dag().tilfoyTimerRad({ sheetId: d.sheetId, projectId: P, lonnsartId: TL, aktivitetId: AKT, timer: 1, fraTid: "16:00", tilTid: "17:00" });
    await dag().tilfoyTimerRad({
      sheetId: d.sheetId, projectId: P, lonnsartId: TL, aktivitetId: AKT, timer: 1, fraTid: "18:00", tilTid: "19:00", kortId: randomUUID(),
    });
    await dag().tilfoyTilleggRad({ sheetId: d.sheetId, projectId: P, tilleggId: TILLEGG, antall: 1, kortId: randomUUID() });
    expect(await prismaTimer.sheetTimer.count({ where: { sheetId: d.sheetId } })).toBe(4);
  });

  it("N2: telefonens vare (uten krevTimerad) på stengt kort avvises, ingen rad skrevet (M1 RETUR 3)", async () => {
    const d = await nyDag();
    const foer = await prismaVarelager.vareforbruk.count({ where: { dagsseddelId: d.sheetId } });
    await avvist(
      vare().opprett({ projectId: P, dato: iso(d.dato), vareId: VARE, antall: 1, dagsseddelId: d.sheetId, sheetTimerId: d.b.id, kortId: d.kortId }),
      "PRECONDITION_FAILED",
      HEL,
    );
    expect(await prismaVarelager.vareforbruk.count({ where: { dagsseddelId: d.sheetId } })).toBe(foer);
  });

  it("N3: vare på en åpen timerad endres og slettes som før", async () => {
    const d = await nyDag();
    await vare().oppdater({ id: d.w.id, antall: 4 });
    expect(Number((await prismaVarelager.vareforbruk.findUniqueOrThrow({ where: { id: d.w.id } })).antall)).toBe(4);
    await vare().slett({ id: d.w.id });
    expect(await prismaVarelager.vareforbruk.count({ where: { id: d.w.id } })).toBe(0);
  });
});

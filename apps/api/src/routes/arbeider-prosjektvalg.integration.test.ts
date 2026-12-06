import { randomUUID } from "node:crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { TRPCError } from "@trpc/server";
import { prisma } from "@sitedoc/db";
import { prismaTimer } from "@sitedoc/db-timer";
import { prismaMaskin } from "@sitedoc/db-maskin";
import { prismaVarelager } from "@sitedoc/db-varelager";
import { dagsseddelRouter } from "./timer/dagsseddel";
import { prosjektRouter } from "./prosjekt";
import { verifiserArbeiderProsjekter } from "../trpc/tilgangskontroll";

/**
 * Runde 24 steg 8 — Kenneth 2026-12-01: «Anbefaling (A)»: regelen gjelder når arbeideren fører
 * sine egne timer, i alle veier på web. Arbeideren får velge prosjekter der hen er medlem, pluss
 * interne prosjekter i eget firma. Lista og lagringen bruker samme regel. Attestanten og
 * firmaadmin beholder firmalista.
 *
 * Mot EKTE Postgres (lokal sandkasse). Ola (USER) er medlem av P1, IKKE av P2 (samme firma).
 * PI er firmaets interne prosjekt (ingen medlemmer). Pr. skrivevei: P2 avvises og ingenting
 * skrives. Negativkontroller: PI går gjennom; firmaadmin og attestant beholder firmaregelen.
 *
 * All data lages med faste id-er (prefiks a8b5c0d8) og ryddes i afterAll.
 */

const id = (n: string) => `a8b5c0d8-0000-4000-8000-0000000000${n}`;
const ORG = id("01");
const USER = id("02");
const FADMIN = id("03");
const ATTESTANT = id("04");
const P1 = id("11");
const P2 = id("12");
const PI = id("13");
const ORD = id("41");
const REISE = id("42");
const AKT = id("43");
const TL = id("44");
const KAT = id("45");
const TL_INGEN = id("46"); // prosjektkrav «ingen»: prosjektet kan byttes i dagskortet
const MASKIN = id("51");

const BRUKERE = [USER, FADMIN, ATTESTANT];
const PROSJEKTER = [P1, P2, PI];
const AVVIST = /ikke medlem av prosjektet/;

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
const dag = (userId = USER) => dagsseddelRouter.createCaller(ctx(userId));
const prosjekt = (userId = USER) => prosjektRouter.createCaller(ctx(userId));

let datoTeller = 0;
function nyDato(): string {
  return new Date(Date.UTC(2026, 10, 1) + datoTeller++ * 86_400_000).toISOString().slice(0, 10);
}

async function nySedel(eier = USER) {
  const sid = randomUUID();
  await prismaTimer.dailySheet.create({
    data: {
      id: sid,
      clientUuid: sid,
      organizationId: ORG,
      userId: eier,
      registrertAvUserId: eier,
      aktivitetId: AKT,
      dato: new Date(nyDato()),
      status: "draft",
      pauseMin: 0,
    },
  });
  return sid;
}

async function timerRad(sheetId: string, f: { kortId: string; erReise?: boolean; fra?: string; til?: string; timer?: number }) {
  const r = await prismaTimer.sheetTimer.create({
    data: {
      sheetId,
      projectId: P1,
      lonnsartId: f.erReise ? REISE : ORD,
      aktivitetId: AKT,
      fraTid: f.fra ?? "07:00",
      tilTid: f.til ?? "11:00",
      timer: f.timer ?? 4,
      kortId: f.kortId,
      erReise: f.erReise ?? false,
      ...(f.erReise ? { reiseKilde: "manuell", reiseRetning: "ut" } : {}),
    },
  });
  return r.id;
}

/** Alle sedelens rader med prosjekt (for «ingenting skrevet»). */
async function tilstand(sheetId: string) {
  const [timer, maskin, tillegg, utlegg] = await Promise.all([
    prismaTimer.sheetTimer.findMany({ where: { sheetId }, select: { id: true, projectId: true, kortId: true, timer: true }, orderBy: { id: "asc" } }),
    prismaTimer.sheetMachine.findMany({ where: { sheetId }, select: { id: true, projectId: true }, orderBy: { id: "asc" } }),
    prismaTimer.sheetTillegg.findMany({ where: { sheetId }, select: { id: true, projectId: true }, orderBy: { id: "asc" } }),
    prismaTimer.sheetUtlegg.findMany({ where: { sheetId }, select: { id: true, projectId: true }, orderBy: { id: "asc" } }),
  ]);
  return { timer: timer.map((t) => ({ ...t, timer: Number(t.timer) })), maskin, tillegg, utlegg };
}

/** Kallet avvises med medlemsregelen, og sedelen står som før. */
async function forventAvvist(sheetId: string | null, kall: () => Promise<unknown>) {
  const foer = sheetId ? await tilstand(sheetId) : null;
  const feil = await kall().then(
    () => null,
    (e: unknown) => e,
  );
  expect(feil, "kallet skulle vært avvist").toBeInstanceOf(TRPCError);
  expect((feil as TRPCError).code).toBe("FORBIDDEN");
  expect((feil as TRPCError).message).toMatch(AVVIST);
  if (sheetId) expect(await tilstand(sheetId)).toEqual(foer);
}

// ── Oppsett / rydding ───────────────────────────────────────────────────────
async function ryddOpp() {
  const sedler = await prismaTimer.dailySheet.findMany({ where: { userId: { in: BRUKERE } }, select: { id: true } });
  const sids = sedler.map((s) => s.id);
  if (sids.length > 0) {
    for (const t of ["sheet_timer_forslag", "sheet_rad_historikk", "sheet_machines", "sheet_tillegg", "sheet_utlegg", "sheet_timer"]) {
      await prismaTimer.$executeRawUnsafe(`DELETE FROM "timer"."${t}" WHERE sheet_id = ANY($1::text[])`, sids);
    }
    await prismaTimer.dailySheet.deleteMany({ where: { id: { in: sids } } });
  }
  await prismaMaskin.equipment.deleteMany({ where: { id: MASKIN } });
  await prismaTimer.tillegg.deleteMany({ where: { id: { in: [TL, TL_INGEN] } } });
  await prismaTimer.expenseCategory.deleteMany({ where: { id: KAT } });
  await prismaTimer.lonnsart.deleteMany({ where: { id: { in: [ORD, REISE] } } });
  await prismaTimer.aktivitet.deleteMany({ where: { id: AKT } });
  await prisma.activity.deleteMany({ where: { actorUserId: { in: BRUKERE } } });
  await prisma.projectModule.deleteMany({ where: { projectId: { in: PROSJEKTER } } });
  await prisma.projectMember.deleteMany({ where: { projectId: { in: PROSJEKTER } } });
  await prisma.project.deleteMany({ where: { id: { in: PROSJEKTER } } });
  await prisma.organizationSetting.deleteMany({ where: { organizationId: ORG } });
  await prisma.organizationModule.deleteMany({ where: { organizationId: ORG } });
  await prisma.organizationMember.deleteMany({ where: { organizationId: ORG } });
  await prisma.organization.deleteMany({ where: { id: ORG } });
  await prisma.user.deleteMany({ where: { id: { in: BRUKERE } } });
}

async function seed() {
  await prisma.user.createMany({
    data: [
      { id: USER, email: "r24s8-ola@sitedoc.test", name: "Ola Arbeider", role: "user" },
      { id: FADMIN, email: "r24s8-fadmin@sitedoc.test", name: "Silje Firmaadmin", role: "user" },
      { id: ATTESTANT, email: "r24s8-att@sitedoc.test", name: "Kari Attestant", role: "user" },
    ],
  });
  await prisma.organization.create({ data: { id: ORG, name: "r24s8-firma" } });
  await prisma.organizationMember.createMany({
    data: [
      { userId: USER, organizationId: ORG, status: "aktiv" },
      { userId: FADMIN, organizationId: ORG, status: "aktiv", firmaRoller: ["firma_admin"] },
      { userId: ATTESTANT, organizationId: ORG, status: "aktiv" },
    ],
  });
  await prisma.organizationModule.createMany({
    data: [
      { organizationId: ORG, moduleSlug: "timer", status: "aktiv" },
      { organizationId: ORG, moduleSlug: "maskin", status: "aktiv" },
    ],
  });
  await prisma.organizationSetting.create({
    data: { organizationId: ORG, reiseLonnsartId: REISE, tillattRedigerVedAttestering: true },
  });
  await prisma.project.createMany({
    data: [
      { id: P1, projectNumber: "R24S8-1", name: "r24s8 P1", primaryOrganizationId: ORG },
      { id: P2, projectNumber: "R24S8-2", name: "r24s8 P2", primaryOrganizationId: ORG },
      { id: PI, projectNumber: "R24S8-I", name: "r24s8 Internt", primaryOrganizationId: ORG, type: "internt" },
    ],
  });
  // Ola er medlem av P1 bare. Attestanten er medlem av ingen.
  await prisma.projectMember.create({ data: { userId: USER, projectId: P1, role: "member" } });
  await prisma.projectModule.createMany({
    data: PROSJEKTER.map((p) => ({ projectId: p, moduleSlug: "timer", organizationId: ORG, status: "aktiv" })),
  });
  await prismaTimer.lonnsart.createMany({
    data: [
      { id: ORD, organizationId: ORG, type: "ordinaer", navn: "Timelønn", erStandardvalg: true, aktiv: true },
      { id: REISE, organizationId: ORG, type: "ordinaer", navn: "Reisetid", aktiv: true },
    ],
  });
  await prismaTimer.aktivitet.create({ data: { id: AKT, organizationId: ORG, navn: "Grunnarbeid" } });
  await prismaTimer.tillegg.createMany({
    data: [
      { id: TL, organizationId: ORG, navn: "Smusstillegg", type: "avhuking" },
      { id: TL_INGEN, organizationId: ORG, navn: "Overnatting", type: "avhuking", prosjektkrav: "ingen" },
    ],
  });
  await prismaTimer.expenseCategory.create({ data: { id: KAT, organizationId: ORG, navn: "Parkering" } });
  await prismaMaskin.equipment.create({
    data: { id: MASKIN, organizationId: ORG, kategori: "anleggsmaskin", type: "brakke", utleieEnhet: "doegn" },
  });
}

beforeAll(async () => {
  await ryddOpp();
  await seed();
});
afterAll(ryddOpp);

// ════════════════════════════════════════════════════════════════════════════
describe("Steg 8 A — lista (hentForTimer)", () => {
  it("arbeideren: medlemsprosjektet og det interne, ikke P2", async () => {
    const ider = (await prosjekt().hentForTimer({ organizationId: ORG })).map((p) => p.id);
    expect(ider).toContain(P1);
    expect(ider).toContain(PI);
    expect(ider).not.toContain(P2);
  });

  it("negativkontroll: firmaadmin får hele firmalista", async () => {
    const ider = (await prosjekt(FADMIN).hentForTimer({ organizationId: ORG })).map((p) => p.id);
    expect(ider).toEqual(expect.arrayContaining([P1, P2, PI]));
  });

  it("negativkontroll: rolle «attestering» og «navn» gir firmalista", async () => {
    for (const rolle of ["attestering", "navn"] as const) {
      const ider = (await prosjekt().hentForTimer({ organizationId: ORG, rolle })).map((p) => p.id);
      expect(ider, rolle).toEqual(expect.arrayContaining([P1, P2, PI]));
    }
  });
});

describe("Steg 8 A — ikke-medlem avvises i hver skrivevei", () => {
  it("opprett (auto-første-rad)", async () => {
    const dato = nyDato();
    await forventAvvist(null, () =>
      dag().opprett({ clientUuid: randomUUID(), aktivitetId: AKT, projectId: P2, dato, organizationId: ORG }),
    );
    expect(await prismaTimer.dailySheet.count({ where: { userId: USER, dato: new Date(dato) } })).toBe(0);
  });

  it("tilfoyTimerRad", async () => {
    const sid = await nySedel();
    await forventAvvist(sid, () =>
      dag().tilfoyTimerRad({ sheetId: sid, projectId: P2, lonnsartId: ORD, aktivitetId: AKT, timer: 2, fraTid: "07:00", tilTid: "09:00" }),
    );
  });

  it("oppdaterTimerRad (prosjektbytte på reise)", async () => {
    const sid = await nySedel();
    const rid = await timerRad(sid, { kortId: randomUUID(), erReise: true, fra: "06:00", til: "07:00", timer: 1 });
    await forventAvvist(sid, () => dag().oppdaterTimerRad({ id: rid, projectId: P2, fraTid: "06:00", tilTid: "07:00" }));
  });

  it("tilfoyDeltReise", async () => {
    const sid = await nySedel();
    await forventAvvist(sid, () =>
      dag().tilfoyDeltReise({
        sheetId: sid,
        vei: "fram",
        del1: { fraTid: "23:00", tilTid: "24:00" },
        del2: { fraTid: "00:00", tilTid: "01:00" },
        projectId: P2,
        lonnsartId: REISE,
        aktivitetId: AKT,
        reiseKilde: "manuell",
        reiseRetning: "ut",
        reiseRegel: {},
      }),
    );
  });

  it("flyttJobb", async () => {
    const sid = await nySedel();
    const k = randomUUID();
    await timerRad(sid, { kortId: k });
    // Jobbskjemaet finnes bare i prosjektkort-modus; slås på bare i denne testen.
    await prisma.organizationSetting.update({ where: { organizationId: ORG }, data: { timerRegistreringsmodus: "prosjektkort" } });
    try {
      await forventAvvist(sid, () => dag().flyttJobb({ sheetId: sid, kortId: k, projectId: P2, byggeplassId: null }));
    } finally {
      await prisma.organizationSetting.update({ where: { organizationId: ORG }, data: { timerRegistreringsmodus: "dagskort" } });
    }
  });

  it("forsonDagskort", async () => {
    const sid = await nySedel();
    await forventAvvist(sid, () =>
      dag().forsonDagskort({
        sheetId: sid,
        oppdateringer: [
          { id: randomUUID(), projectId: P2, lonnsartId: ORD, aktivitetId: AKT, timer: 2, fraTid: "07:00", tilTid: "09:00" },
        ],
      }),
    );
  });

  it("tilfoyTilleggRad", async () => {
    const sid = await nySedel();
    await forventAvvist(sid, () => dag().tilfoyTilleggRad({ sheetId: sid, projectId: P2, tilleggId: TL, antall: 1 }));
  });

  it("oppdaterTilleggRad (prosjektbytte)", async () => {
    const sid = await nySedel();
    const t = await prismaTimer.sheetTillegg.create({ data: { sheetId: sid, projectId: P1, tilleggId: TL_INGEN, antall: 1 } });
    await forventAvvist(sid, () => dag().oppdaterTilleggRad({ id: t.id, projectId: P2, fraDagskort: true }));
  });

  it("tilfoyUtleggRad", async () => {
    const sid = await nySedel();
    await forventAvvist(sid, () => dag().tilfoyUtleggRad({ sheetId: sid, projectId: P2, expenseCategoryId: KAT, belop: 50 }));
  });

  it("maskin.tilfoy", async () => {
    const sid = await nySedel();
    await forventAvvist(sid, () => dag().maskin.tilfoy({ sheetId: sid, projectId: P2, vehicleId: MASKIN, timer: 24 }));
  });

  it("splittRadEier (del 2 til P2)", async () => {
    const sid = await nySedel();
    const rid = await timerRad(sid, { kortId: randomUUID() });
    await forventAvvist(sid, () =>
      dag().splittRadEier({
        radType: "timer",
        radId: rid,
        nyeRader: [
          { projectId: P1, lonnsartId: ORD, aktivitetId: AKT, fraTid: "07:00", tilTid: "09:00", timer: 2 },
          { projectId: P2, lonnsartId: ORD, aktivitetId: AKT, fraTid: "09:00", tilTid: "11:00", timer: 2 },
        ],
      }),
    );
  });
});

describe("Steg 8 A — negativkontroller", () => {
  it("internt prosjekt i eget firma: tilfoyTimerRad går gjennom uten medlemskap", async () => {
    const sid = await nySedel();
    await dag().tilfoyTimerRad({ sheetId: sid, projectId: PI, lonnsartId: ORD, aktivitetId: AKT, timer: 2, fraTid: "07:00", tilTid: "09:00" });
    expect((await tilstand(sid)).timer.map((t) => t.projectId)).toEqual([PI]);
  });

  it("medlemsprosjekt: tilfoyTimerRad går gjennom", async () => {
    const sid = await nySedel();
    await dag().tilfoyTimerRad({ sheetId: sid, projectId: P1, lonnsartId: ORD, aktivitetId: AKT, timer: 2, fraTid: "07:00", tilTid: "09:00" });
    expect((await tilstand(sid)).timer.map((t) => t.projectId)).toEqual([P1]);
  });

  it("firmaadmin som fører egne timer beholder firmalista: P2 går gjennom", async () => {
    const sid = await nySedel(FADMIN);
    await dag(FADMIN).tilfoyTimerRad({ sheetId: sid, projectId: P2, lonnsartId: ORD, aktivitetId: AKT, timer: 2, fraTid: "07:00", tilTid: "09:00" });
    expect((await tilstand(sid)).timer.map((t) => t.projectId)).toEqual([P2]);
  });

  it("attestant (innlogget ≠ eier) får firmaregelen: vakten slipper P2", async () => {
    await expect(verifiserArbeiderProsjekter(ATTESTANT, USER, [P2], ORG)).resolves.toBeUndefined();
    // Samme kall som eier avvises — vakten måler faktisk.
    await expect(verifiserArbeiderProsjekter(USER, USER, [P2], ORG)).rejects.toThrow(AVVIST);
  });
});

describe("VAKTTEST 2026-12-06 (Kenneth: «Internt arbeid kan være så mye … Vaskemidler som utlegg kan være nødvendig å godtgjøre») — utlegg på en timerad på «Internt arbeid»", () => {
  const VASKEMIDLER = id("47");
  const settModus = (m: "dagskort" | "prosjektkort") =>
    prisma.organizationSetting.update({ where: { organizationId: ORG }, data: { timerRegistreringsmodus: m } });
  beforeAll(async () => {
    await prismaTimer.expenseCategory.create({ data: { id: VASKEMIDLER, organizationId: ORG, navn: "Vaskemidler" } });
  });
  afterAll(async () => {
    await prismaTimer.sheetUtlegg.deleteMany({ where: { expenseCategoryId: VASKEMIDLER } });
    await prismaTimer.expenseCategory.deleteMany({ where: { id: VASKEMIDLER } });
    await settModus("prosjektkort");
  });

  for (const modus of ["dagskort", "prosjektkort"] as const) {
    it(`web (${modus}): Ola, ikke medlem, fører vaskemidler på sin interne timerad`, async () => {
      await settModus(modus);
      const sid = await nySedel();
      const rad = await dag().tilfoyTimerRad({ sheetId: sid, projectId: PI, lonnsartId: ORD, aktivitetId: AKT, timer: 2, fraTid: "07:00", tilTid: "09:00" });
      const u = await dag().tilfoyUtleggRad({ sheetId: sid, projectId: PI, expenseCategoryId: VASKEMIDLER, belop: 89, sheetTimerId: rad.id });
      const lagret = await prismaTimer.sheetUtlegg.findUniqueOrThrow({ where: { id: u.id } });
      expect(lagret).toMatchObject({ projectId: PI, sheetTimerId: rad.id, expenseCategoryId: VASKEMIDLER });
    });
  }

  it("telefonen (syncBatch, dagskort): timerad og utlegg på «Internt arbeid» lagres koblet", async () => {
    await settModus("dagskort");
    const a = randomUUID();
    const ut = randomUUID();
    const svar = await dag().syncBatch({
      sedler: [{
        clientUuid: randomUUID(), projectId: PI, aktivitetId: AKT, dato: nyDato(), status: "draft", pauseMin: 0,
        timer: [{ id: a, projectId: PI, lonnsartId: ORD, aktivitetId: AKT, timer: 2, fraTid: "07:00", tilTid: "09:00", pauseMin: 0 }],
        tillegg: [], maskiner: [],
        utlegg: [{ id: ut, projectId: PI, expenseCategoryId: VASKEMIDLER, belop: 89, sheetTimerId: a, ordningVedFoering: "utlegg", foertVed: new Date().toISOString() }],
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } as any],
    });
    expect(svar.resultater[0]!.resultat).toBe("ok");
    expect(await prismaTimer.sheetUtlegg.findUniqueOrThrow({ where: { id: ut } })).toMatchObject({ projectId: PI, sheetTimerId: a });
  });

  it("negativkontroll: samme utlegg på P2 (ikke medlem, ikke internt) avvises", async () => {
    const sid = await nySedel();
    await expect(dag().tilfoyUtleggRad({ sheetId: sid, projectId: P2, expenseCategoryId: VASKEMIDLER, belop: 89 })).rejects.toThrow(AVVIST);
  });
});

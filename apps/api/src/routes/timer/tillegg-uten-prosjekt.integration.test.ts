import { randomUUID } from "node:crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@sitedoc/db";
import { prismaTimer } from "@sitedoc/db-timer";
import { prismaMaskin } from "@sitedoc/db-maskin";
import { prismaVarelager } from "@sitedoc/db-varelager";
import { dagsseddelRouter } from "./dagsseddel";
import { rapportRouter } from "./rapport";

/**
 * Vedtak-timer-web.md § Dagskort-modus punkt 10, V4 «Ingen» (Kenneth 2026-11-29: «direkte valg, som
 * for reise»; svar 3: «Tillegg uten prosjekt kan være knyttet til en kostnad på reise uten
 * prosjekt»). Mot EKTE Postgres (lokal sandkasse, aldri test/prod).
 *
 * - typen «Ingen» kan føres uten prosjekt; «Prosjekt»-typen kan ikke;
 * - CHECK: uten prosjekt = ingen prosjekt, byggeplass, underprosjekt eller timerad;
 * - redigering i dagskortets vindu: uten → prosjekt og prosjekt → uten; prosjektkort-veien kan ikke;
 * - attesteres av den som attesterer sedelen eller av firma-admin, uansett fraværsvalget;
 * - syncBatch, «rediger hele sedelen» og eksporten beholder raden uten prosjekt («Uten prosjekt»).
 *
 * All data lages her med faste id-er (prefiks c0d1e5fa) og ryddes i afterAll.
 */

const id = (n: string) => `c0d1e5fa-0000-4000-8000-0000000000${n}`;
const ORG = id("01");
const ADMIN = id("02");
const ARB = id("03");
const ATT = id("04");
const P1 = id("11");
const P2 = id("12");
const B1 = id("21");
const ORD = id("41");
const AKT = id("43");
const T_PROSJEKT = id("44"); // «Prosjekt»
const T_INGEN = id("45"); // «Ingen»

const BRUKERE = [ADMIN, ARB, ATT];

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
const dag = (userId = ARB) => dagsseddelRouter.createCaller(ctx(userId));

let datoTeller = 0;
const nyDato = () => new Date(Date.UTC(2026, 9, 1) + datoTeller++ * 86_400_000);

async function nySedel(status = "draft") {
  const sid = randomUUID();
  await prismaTimer.dailySheet.create({
    data: {
      id: sid, clientUuid: sid, organizationId: ORG, userId: ARB, registrertAvUserId: ARB,
      aktivitetId: AKT, dato: nyDato(), status,
    },
  });
  return sid;
}

async function raArbeid(sheetId: string) {
  const r = await prismaTimer.sheetTimer.create({
    data: {
      sheetId, projectId: P1, lonnsartId: ORD, aktivitetId: AKT, fraTid: "07:00", tilTid: "11:00",
      timer: 4, kortId: randomUUID(), attestertStatus: "pending", byggeplassId: B1,
    },
  });
  return r.id;
}

/** Tillegg uten prosjekt lagt rett i databasen (som web-vinduet lagrer det). */
async function raUten(sheetId: string, tilleggId = T_INGEN) {
  const r = await prismaTimer.sheetTillegg.create({
    data: { sheetId, projectId: null, utenProsjekt: true, tilleggId, antall: 1, attestertStatus: "pending", kortId: randomUUID() },
  });
  return r.id;
}

/** Kursreisen: reise uten prosjekt (KØ V5) — timeraden et tillegg uten prosjekt står på fra 2026-12-06. */
async function raKursreise(sheetId: string) {
  const r = await prismaTimer.sheetTimer.create({
    data: {
      sheetId, projectId: null, utenProsjekt: true, erReise: true, reiseKilde: "manuell", lonnsartId: ORD,
      aktivitetId: AKT, fraTid: "06:00", tilTid: "06:30", timer: 0.5, attestertStatus: "pending",
    },
  });
  return r.id;
}
const avvistUtenTimerad = { code: "BAD_REQUEST", cause: { feilNokkel: "timer.tillegg.timeradPaakrevd" } };
const prosjektNytt = async (sheetId: string) =>
  dag().tilfoyTilleggRad({ sheetId, projectId: P1, tilleggId: T_PROSJEKT, antall: 1, fraDagskort: true, sheetTimerId: await raArbeid(sheetId) });

const tillegg = (rid: string) => prismaTimer.sheetTillegg.findUniqueOrThrow({ where: { id: rid } });
const utenNytt = (sheetId: string, tilleggId = T_INGEN, sheetTimerId?: string) =>
  dag().tilfoyTilleggRad({ sheetId, projectId: null, utenProsjekt: true, tilleggId, antall: 1, fraDagskort: true, ...(sheetTimerId ? { sheetTimerId } : {}) });

async function ryddOpp() {
  const sedler = await prismaTimer.dailySheet.findMany({ where: { userId: { in: BRUKERE } }, select: { id: true } });
  const sids = sedler.map((s) => s.id);
  if (sids.length > 0) {
    // RETUR 2 (V2): vedlegg har svak FK — ryddes før tilleggene.
    await prismaTimer.$executeRawUnsafe(
      `DELETE FROM "timer"."sheet_tillegg_vedlegg" WHERE sheet_tillegg_id IN (SELECT id FROM "timer"."sheet_tillegg" WHERE sheet_id = ANY($1::text[]))`,
      sids,
    );
    for (const t of ["sheet_timer_forslag", "sheet_rad_historikk", "sheet_machines", "sheet_tillegg", "sheet_utlegg", "sheet_timer"]) {
      await prismaTimer.$executeRawUnsafe(`DELETE FROM "timer"."${t}" WHERE sheet_id = ANY($1::text[])`, sids);
    }
    await prismaTimer.dailySheet.deleteMany({ where: { id: { in: sids } } });
  }
  await prismaTimer.lonnsart.deleteMany({ where: { id: ORD } });
  await prismaTimer.aktivitet.deleteMany({ where: { id: AKT } });
  await prismaTimer.tillegg.deleteMany({ where: { id: { in: [T_PROSJEKT, T_INGEN] } } });
  await prisma.activity.deleteMany({ where: { actorUserId: { in: BRUKERE } } });
  await prisma.byggeplass.deleteMany({ where: { id: B1 } });
  await prisma.projectModule.deleteMany({ where: { projectId: { in: [P1, P2] } } });
  await prisma.projectMember.deleteMany({ where: { projectId: { in: [P1, P2] } } });
  await prisma.projectOrganization.deleteMany({ where: { projectId: { in: [P1, P2] } } });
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
      { id: ADMIN, email: "v4-admin@sitedoc.test", name: "Admin", role: "user" },
      { id: ARB, email: "v4-arbeider@sitedoc.test", name: "Ola", role: "user" },
      { id: ATT, email: "v4-attestant@sitedoc.test", name: "Attestant", role: "user" },
    ],
  });
  await prisma.organization.create({ data: { id: ORG, name: "v4-firma" } });
  await prisma.organizationMember.createMany({
    data: [
      { userId: ADMIN, organizationId: ORG, status: "aktiv", firmaRoller: ["firma_admin"] },
      { userId: ARB, organizationId: ORG, status: "aktiv" },
      { userId: ATT, organizationId: ORG, status: "aktiv" },
    ],
  });
  await prisma.organizationModule.createMany({
    data: ["timer", "maskin", "varelager"].map((m) => ({ organizationId: ORG, moduleSlug: m, status: "aktiv" })),
  });
  // Fravær attesteres bare av lønnsansvarlig her — tillegget uten prosjekt skal likevel kunne
  // attesteres av sedelens attestant.
  await prisma.organizationSetting.create({
    data: {
      organizationId: ORG, tillattRedigerVedAttestering: true, tillattSelvAttestering: false,
      timerRegistreringsmodus: "dagskort", fravaerAttesteresAvProsjektleder: false,
    },
  });
  await prisma.project.create({ data: { id: P1, projectNumber: "V4-1", name: "v4 P1", primaryOrganizationId: ORG } });
  await prisma.project.create({ data: { id: P2, projectNumber: "V4-2", name: "v4 P2", primaryOrganizationId: ORG } });
  await prisma.projectOrganization.createMany({
    data: [
      { projectId: P1, organizationId: ORG },
      { projectId: P2, organizationId: ORG },
    ],
  });
  await prisma.projectMember.createMany({
    data: [
      { userId: ARB, projectId: P1, role: "member" },
      { userId: ATT, projectId: P1, role: "member", kanAttestere: true },
      { userId: ARB, projectId: P2, role: "member" },
    ],
  });
  await prisma.projectModule.createMany({
    data: [P1, P2].map((projectId) => ({ projectId, moduleSlug: "timer", organizationId: ORG, status: "aktiv" })),
  });
  await prisma.byggeplass.create({ data: { id: B1, projectId: P1, name: "Meistervik" } });
  await prismaTimer.lonnsart.create({
    data: { id: ORD, organizationId: ORG, type: "ordinaer", navn: "Timelønn", erStandardvalg: true, aktiv: true },
  });
  await prismaTimer.aktivitet.create({ data: { id: AKT, organizationId: ORG, navn: "Grunnarbeid" } });
  await prismaTimer.tillegg.create({ data: { id: T_PROSJEKT, organizationId: ORG, navn: "Diett", type: "avhuking" } });
  await prismaTimer.tillegg.create({
    data: { id: T_INGEN, organizationId: ORG, navn: "Bompenger", type: "avhuking", prosjektkrav: "ingen" },
  });
}

beforeAll(async () => {
  await ryddOpp();
  await seed();
});
afterAll(ryddOpp);

const BAD = { code: "BAD_REQUEST" };
const FORBUDT = { code: "FORBIDDEN" };

describe("VAKTTEST 2026-11-29 (Kenneth: «direkte valg, som for reise») — føring uten prosjekt", () => {
  // Omskrevet med hjemmel (Kenneth 2026-12-06: «kost -> ingen timerad -> skal ikke være lov», «Hvert tillegg står på en timerad … begge uten prosjekt»): uten timerad avvises; på kursreisen føres det uten prosjekt.
  it("typen «Ingen» føres uten prosjekt på kursreisen: ingen prosjekt, byggeplass eller underprosjekt; uten timerad avvist (2026-12-06)", async () => {
    const sid = await nySedel();
    await expect(utenNytt(sid)).rejects.toMatchObject(avvistUtenTimerad);
    expect(await prismaTimer.sheetTillegg.count({ where: { sheetId: sid } })).toBe(0);
    const reise = await raKursreise(sid);
    const tl = await utenNytt(sid, T_INGEN, reise);
    expect(await tillegg(tl.id)).toMatchObject({
      projectId: null, utenProsjekt: true, byggeplassId: null, externalCostObjectId: null, sheetTimerId: reise,
    });
  });

  it("uten prosjekt føres bare fra dagskortet: uten fraDagskort avvises, ingenting lagres", async () => {
    const sid = await nySedel();
    await expect(
      dag().tilfoyTilleggRad({ sheetId: sid, projectId: null, utenProsjekt: true, tilleggId: T_INGEN, antall: 1 }),
    ).rejects.toMatchObject(BAD);
    expect(await prismaTimer.sheetTillegg.count({ where: { sheetId: sid } })).toBe(0);
  });

  it("«Prosjekt»-typen kan ikke føres uten prosjekt", async () => {
    const sid = await nySedel();
    await expect(utenNytt(sid, T_PROSJEKT)).rejects.toMatchObject(BAD);
    expect(await prismaTimer.sheetTillegg.count({ where: { sheetId: sid } })).toBe(0);
  });

  it("flagget og prosjektet må stemme overens (Zod)", async () => {
    const sid = await nySedel();
    await expect(
      dag().tilfoyTilleggRad({ sheetId: sid, projectId: P1, utenProsjekt: true, tilleggId: T_INGEN, antall: 1 }),
    ).rejects.toMatchObject(BAD);
    await expect(
      dag().tilfoyTilleggRad({ sheetId: sid, projectId: null, tilleggId: T_INGEN, antall: 1 }),
    ).rejects.toMatchObject(BAD);
  });

  it("CHECK i databasen avviser en blanding (uten prosjekt med prosjekt eller byggeplass)", async () => {
    const sid = await nySedel();
    await expect(
      prismaTimer.sheetTillegg.create({
        data: { sheetId: sid, projectId: P1, utenProsjekt: true, tilleggId: T_INGEN, antall: 1, kortId: randomUUID() },
      }),
    ).rejects.toThrow();
    await expect(
      prismaTimer.sheetTillegg.create({
        data: { sheetId: sid, projectId: null, utenProsjekt: true, byggeplassId: B1, tilleggId: T_INGEN, antall: 1, kortId: randomUUID() },
      }),
    ).rejects.toThrow();
    await expect(
      prismaTimer.sheetTillegg.create({
        data: { sheetId: sid, projectId: null, utenProsjekt: false, tilleggId: T_INGEN, antall: 1, kortId: randomUUID() },
      }),
    ).rejects.toThrow();
  });

  // Omskrevet med hjemmel (Kenneth 2026-12-06: «kost -> ingen timerad -> skal ikke være lov», «Hvert tillegg står på en timerad … begge uten prosjekt»): føres som før, nå på en timerad.
  it("«Prosjekt»-typen med prosjekt føres som før, på en timerad (2026-12-06)", async () => {
    const sid = await nySedel();
    const tl = await prosjektNytt(sid);
    expect(await tillegg(tl.id)).toMatchObject({ projectId: P1, utenProsjekt: false });
  });
});

describe("VAKTTEST 2026-11-29 (Kenneth: «direkte valg, som for reise») — prosjektet velges direkte i redigeringen", () => {
  // Omskrevet med hjemmel (Kenneth 2026-12-06: «kost -> ingen timerad -> skal ikke være lov», «Hvert tillegg står på en timerad … begge uten prosjekt»): prosjektbytte krever en timerad i det nye prosjektet.
  it("uten prosjekt → prosjekt: får prosjekt, timerad og flagget av; uten timerad avvist (2026-12-06)", async () => {
    const sid = await nySedel();
    const tl = await raUten(sid);
    await expect(dag().oppdaterTilleggRad({ id: tl, projectId: P1, byggeplassId: B1, fraDagskort: true })).rejects.toMatchObject(avvistUtenTimerad);
    expect(await tillegg(tl)).toMatchObject({ projectId: null, utenProsjekt: true });
    const a = await raArbeid(sid);
    await dag().oppdaterTilleggRad({ id: tl, projectId: P1, byggeplassId: B1, sheetTimerId: a, fraDagskort: true });
    expect(await tillegg(tl)).toMatchObject({ projectId: P1, utenProsjekt: false, byggeplassId: B1, sheetTimerId: a });
  });

  // Omskrevet med hjemmel (Kenneth 2026-12-06: «kost -> ingen timerad -> skal ikke være lov», «Hvert tillegg står på en timerad … begge uten prosjekt»): uten prosjekt flyttes tillegget til kursreisen; uten timerad avvist.
  it("prosjekt → uten prosjekt («Ingen»-type): byggeplass nulles, timeraden blir kursreisen; uten timerad avvist (2026-12-06)", async () => {
    const sid = await nySedel();
    const a = await raArbeid(sid);
    const tl = await dag().tilfoyTilleggRad({
      sheetId: sid, projectId: P1, tilleggId: T_INGEN, antall: 1, byggeplassId: B1, sheetTimerId: a, fraDagskort: true,
    });
    await expect(dag().oppdaterTilleggRad({ id: tl.id, projectId: null, fraDagskort: true })).rejects.toMatchObject(avvistUtenTimerad);
    expect(await tillegg(tl.id)).toMatchObject({ projectId: P1, sheetTimerId: a });
    const reise = await raKursreise(sid);
    await dag().oppdaterTilleggRad({ id: tl.id, projectId: null, sheetTimerId: reise, fraDagskort: true });
    expect(await tillegg(tl.id)).toMatchObject({
      projectId: null, utenProsjekt: true, byggeplassId: null, externalCostObjectId: null, sheetTimerId: reise,
    });
  });

  it("«Prosjekt»-typen kan ikke settes uten prosjekt eller bytte prosjekt her", async () => {
    const sid = await nySedel();
    const tl = await prosjektNytt(sid); // 2026-12-06: på en timerad
    await expect(dag().oppdaterTilleggRad({ id: tl.id, projectId: null, fraDagskort: true })).rejects.toMatchObject(BAD);
    expect(await tillegg(tl.id)).toMatchObject({ projectId: P1, utenProsjekt: false });
  });

  it("«Prosjekt»-typen kan ikke bytte prosjekt P1 → P2 i dagskortet", async () => {
    const sid = await nySedel();
    const tl = await prosjektNytt(sid); // 2026-12-06: på en timerad
    await expect(dag().oppdaterTilleggRad({ id: tl.id, projectId: P2, fraDagskort: true })).rejects.toMatchObject(BAD);
    expect(await tillegg(tl.id)).toMatchObject({ projectId: P1, utenProsjekt: false });
  });

  it("prosjektkort-veien (uten fraDagskort) kan ikke bytte prosjekt", async () => {
    const sid = await nySedel();
    const tl = { id: await raUten(sid) }; // 2026-12-06: eldre tillegg uten timerad
    await expect(dag().oppdaterTilleggRad({ id: tl.id, projectId: P1 })).rejects.toMatchObject(BAD);
    expect(await tillegg(tl.id)).toMatchObject({ projectId: null, utenProsjekt: true });
  });

  it("vanlig endring (antall) på et eldre tillegg uten prosjekt og uten timerad står uten prosjekt", async () => {
    const sid = await nySedel();
    const tl = { id: await raUten(sid) }; // 2026-12-06: eldre tillegg kan rettes uten å kobles
    await dag().oppdaterTilleggRad({ id: tl.id, antall: 1, kommentar: "bom", fraDagskort: true });
    expect(await tillegg(tl.id)).toMatchObject({ projectId: null, utenProsjekt: true, kommentar: "bom" });
  });
});

describe("VAKTTEST 2026-11-29 (vedtak punkt 10: attesteres av sedelens attestant og firma-admin) — attestering", () => {
  it("sedelens attestant (rett på P1) attesterer et tillegg uten prosjekt, selv om fravær bare er lønnsansvarlig", async () => {
    const sid = await nySedel("sent");
    const a = await raArbeid(sid);
    const tl = await raUten(sid);
    await dag(ATT).attesterRader({ radIder: { timerIder: [a], tilleggIder: [tl], maskinIder: [] } });
    expect((await tillegg(tl)).attestertStatus).toBe("attestert");
  });

  it("hel sedel: attestanten attesterer sedelen med tillegg uten prosjekt", async () => {
    const sid = await nySedel("sent");
    await raArbeid(sid);
    const tl = await raUten(sid);
    await dag(ATT).attester({ id: sid });
    expect((await tillegg(tl)).attestertStatus).toBe("attestert");
  });

  it("sedel med bare tillegg uten prosjekt: firma-admin attesterer, attestanten uten prosjekt på sedelen kan ikke", async () => {
    const sid = await nySedel("sent");
    const tl = await raUten(sid);
    await expect(
      dag(ATT).attesterRader({ radIder: { timerIder: [], tilleggIder: [tl], maskinIder: [] } }),
    ).rejects.toMatchObject(FORBUDT);
    await dag(ADMIN).attesterRader({ radIder: { timerIder: [], tilleggIder: [tl], maskinIder: [] } });
    expect((await tillegg(tl)).attestertStatus).toBe("attestert");
  });

  it("hel sedel med bare tillegg uten prosjekt: attester og gjenåpne — attestanten avvises, firma-admin får lov", async () => {
    const sid = await nySedel("sent");
    const tl = await raUten(sid);
    await expect(dag(ATT).attester({ id: sid })).rejects.toMatchObject(FORBUDT);
    expect((await tillegg(tl)).attestertStatus).toBe("pending");
    await dag(ADMIN).attester({ id: sid });
    expect((await tillegg(tl)).attestertStatus).toBe("attestert");
    await expect(dag(ATT).gjenaapneAttestering({ sheetId: sid })).rejects.toMatchObject(FORBUDT);
    expect((await prismaTimer.dailySheet.findUniqueOrThrow({ where: { id: sid } })).status).toBe("accepted");
    await dag(ADMIN).gjenaapneAttestering({ sheetId: sid });
    expect((await prismaTimer.dailySheet.findUniqueOrThrow({ where: { id: sid } })).status).not.toBe("accepted");
  });

  it("hentForAttestering på sedel med bare tillegg uten prosjekt: attestanten uten rett får FORBIDDEN", async () => {
    const sid = await nySedel("sent");
    await raUten(sid);
    await expect(dag(ATT).hentForAttestering({ id: sid })).rejects.toMatchObject(FORBUDT);
  });

  it("firmakøen viser sedelen med bare tillegg uten prosjekt for firma-admin", async () => {
    const sid = await nySedel("sent");
    await raUten(sid);
    const liste = await dag(ADMIN).hentTilAttesteringFirma({ organizationId: ORG, status: "sent" });
    expect((liste as unknown as { id: string }[]).some((s) => s.id === sid)).toBe(true);
    const detalj = await dag(ADMIN).hentForAttestering({ id: sid });
    expect((detalj as unknown as { tillegg: { projectId: string | null }[] }).tillegg[0]?.projectId).toBeNull();
  });

  it("fravær er uendret: attestanten kan ikke attestere fravær uten prosjekt når firmaet sier lønnsansvarlig", async () => {
    // Negativkontroll for at tilleggsregelen ikke åpnet fraværsregelen.
    const sid = await nySedel("sent");
    await raArbeid(sid);
    const fravaer = id("47");
    await prismaTimer.lonnsart.upsert({
      where: { id: fravaer },
      create: { id: fravaer, organizationId: ORG, type: "fravaer", navn: "Sykdom", aktiv: true },
      update: {},
    });
    const f = await prismaTimer.sheetTimer.create({
      data: {
        sheetId: sid, projectId: null, utenProsjekt: true, lonnsartId: fravaer, aktivitetId: AKT,
        timer: 4, kortId: randomUUID(), attestertStatus: "pending",
      },
    });
    await expect(
      dag(ATT).attesterRader({ radIder: { timerIder: [f.id], tilleggIder: [], maskinIder: [] } }),
    ).rejects.toMatchObject(FORBUDT);
    await prismaTimer.sheetTimer.delete({ where: { id: f.id } });
    await prismaTimer.lonnsart.delete({ where: { id: fravaer } });
  });
});

describe("VAKTTEST 2026-11-29 (Kenneth: «direkte valg, som for reise») — andre veier beholder raden uten prosjekt", () => {
  // VAKTTEST ORDRE mobil synk (a) (Kenneth 2026-12-06 «dersom vi har begrensede valg på et timekort, da
  // må vi forklare hva som mangler»): testagenten (Kari 06.12) — en sending med en rad uten prosjekt
  // (og uten `utenProsjekt`) ble avvist uten serverens status, så telefonen sto med «Sendt» mens
  // serveren hadde kladd. Avvisningen bærer nå `serverStatus`, som de andre avvisningene (M1).
  it("syncBatch: sending med rad uten prosjekt avvises med serverens status (kladd), ikke uten", async () => {
    const sid = await nySedel();
    const sedel = await prismaTimer.dailySheet.findUniqueOrThrow({ where: { id: sid } });
    const svar = await dag().syncBatch({
      sedler: [{
        clientUuid: sedel.clientUuid, aktivitetId: AKT, dato: sedel.dato.toISOString().slice(0, 10),
        status: "sent", pauseMin: 0,
        timer: [{ id: randomUUID(), lonnsartId: ORD, aktivitetId: AKT, timer: 1, fraTid: "08:00", tilTid: "09:00", pauseMin: 0 }],
        tillegg: [], maskiner: [], utlegg: [],
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } as any],
    });
    const r = svar.resultater[0] as { resultat: string; feilmelding?: string; serverStatus?: string | null };
    expect(r.resultat).toBe("avvist");
    expect(r.feilmelding).toContain("mangler prosjekt");
    expect(r.serverStatus).toBe("draft");
    expect((await prismaTimer.dailySheet.findUniqueOrThrow({ where: { id: sid } })).status).toBe("draft");
  });

  it("syncBatch: telefonen sender tillegget tilbake med sedelens prosjekt → står uten prosjekt", async () => {
    const sid = await nySedel();
    const tl = { id: await raUten(sid) }; // 2026-12-06: lagret tillegg (eldre, uten timerad) står ved synk
    const sedel = await prismaTimer.dailySheet.findUniqueOrThrow({ where: { id: sid } });
    const svar = await dag().syncBatch({
      sedler: [{
        clientUuid: sedel.clientUuid, projectId: P1, aktivitetId: AKT, dato: sedel.dato.toISOString().slice(0, 10),
        status: "draft", pauseMin: 0,
        timer: [],
        tillegg: [{ id: tl.id, projectId: P1, tilleggId: T_INGEN, antall: 1, byggeplassId: B1 }],
        maskiner: [], utlegg: [],
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } as any],
    });
    expect(svar.resultater[0]!.resultat).toBe("ok");
    expect(await tillegg(tl.id)).toMatchObject({ projectId: null, utenProsjekt: true, byggeplassId: null });
  });

  it("syncBatch: telefonen sender tillegget uten prosjekt på en sedel uten prosjekt → godtas, ikke avvist", async () => {
    const sid = await nySedel();
    const tl = { id: await raUten(sid) }; // 2026-12-06: lagret tillegg (eldre, uten timerad) står ved synk
    const sedel = await prismaTimer.dailySheet.findUniqueOrThrow({ where: { id: sid } });
    const svar = await dag().syncBatch({
      sedler: [{
        clientUuid: sedel.clientUuid, aktivitetId: AKT, dato: sedel.dato.toISOString().slice(0, 10),
        status: "draft", pauseMin: 0,
        timer: [],
        tillegg: [{ id: tl.id, tilleggId: T_INGEN, antall: 2 }],
        maskiner: [], utlegg: [],
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } as any],
    });
    expect(svar.resultater[0]!.resultat).toBe("ok");
    expect(await tillegg(tl.id)).toMatchObject({ projectId: null, utenProsjekt: true });
    expect(Number((await tillegg(tl.id)).antall)).toBe(2);
  });

  it("«rediger hele sedelen» (attestanten) beholder tillegget uten prosjekt", async () => {
    const sid = await nySedel("sent");
    const a = await raArbeid(sid);
    const tl = await raUten(sid);
    await dag(ATT).redigerSedelRader({
      sheetId: sid,
      nyeRader: {
        timer: [{
          originalId: a, projectId: P1, lonnsartId: ORD, aktivitetId: AKT, fraTid: "07:00", tilTid: "11:00",
          timer: 4, byggeplassId: B1, externalCostObjectId: null,
        }],
        tillegg: [{ originalId: tl, projectId: null, tilleggId: T_INGEN, antall: 2, kommentar: null }],
        maskin: [],
      },
    });
    const gjeldende = await prismaTimer.sheetTillegg.findMany({
      where: { sheetId: sid, attestertStatus: { not: "erstattet" } },
    });
    expect(gjeldende).toHaveLength(1);
    expect(gjeldende[0]).toMatchObject({ projectId: null, utenProsjekt: true, sheetTimerId: null });
    expect(Number(gjeldende[0]!.antall)).toBe(2);
  });

  it("«rediger hele sedelen»: et «Prosjekt»-tillegg kan ikke settes uten prosjekt", async () => {
    const sid = await nySedel("sent");
    const tl = await prismaTimer.sheetTillegg.create({
      data: { sheetId: sid, projectId: P1, tilleggId: T_PROSJEKT, antall: 1, attestertStatus: "pending", kortId: randomUUID() },
    });
    await raArbeid(sid);
    await expect(
      dag(ATT).redigerSedelRader({
        sheetId: sid,
        nyeRader: { timer: [], tillegg: [{ originalId: tl.id, projectId: null, tilleggId: T_PROSJEKT, antall: 1 }], maskin: [] },
      }),
    ).rejects.toMatchObject(BAD);
  });

  it("eksporten tar med tillegget uten prosjekt med «Uten prosjekt», aldri «Fravær»", async () => {
    const sid = await nySedel("accepted");
    const tl = await raUten(sid);
    await prismaTimer.sheetTillegg.update({ where: { id: tl }, data: { attestertStatus: "attestert" } });
    const sedel = await prismaTimer.dailySheet.findUniqueOrThrow({ where: { id: sid } });
    const d = sedel.dato.toISOString().slice(0, 10);
    const rapport = await rapportRouter.createCaller(ctx(ADMIN)).detaljEksport({
      organizationId: ORG, fra: d, til: d, fravaerEtikett: "Fravær", utenProsjektEtikett: "Uten prosjekt",
    });
    const rad = rapport.tillegg.find((r) => r.id === tl);
    expect(rad?.prosjekt).toBe("Uten prosjekt");
  });
});

describe("RETUR 2 V2 (Kontrollør 2026-12-07) — syncBatch-gravsteinen rydder tilleggets vedlegg", () => {
  // FASIT: «Det skal være mulig å endre reisetiden til forskjellige varianter etter bruker ens eget behov»
  // (Kenneth 2026-12-07). Hull 4: `sheet_tillegg_vedlegg.sheet_tillegg_id` er svak FK — gravsteinen
  // slettet tillegget og etterlot vedlegget. Mutant G2 (`if (paaSedel.length > 0)` → `if (false)`) gir rødt.
  const vedlegg = (sheetTilleggId: string) =>
    prismaTimer.sheetTilleggVedlegg.create({
      data: { sheetTilleggId, fileUrl: "/uploads/v2.jpg", fileName: "v2.jpg", mimeType: "image/jpeg", fileSize: 1 },
    });

  it("tillegg med vedlegg slettet fra telefonen → tillegg og vedlegg borte; tillegg på annen sedel beholder sitt", async () => {
    const sid = await nySedel();
    const annen = await nySedel();
    const ta = await raUten(sid);
    const tb = await raUten(annen);
    const va = await vedlegg(ta);
    const vb = await vedlegg(tb);
    const sedel = await prismaTimer.dailySheet.findUniqueOrThrow({ where: { id: sid } });
    const svar = await dag().syncBatch({
      sedler: [{
        clientUuid: sedel.clientUuid, aktivitetId: AKT, dato: sedel.dato.toISOString().slice(0, 10),
        status: "draft", pauseMin: 0,
        timer: [], tillegg: [], maskiner: [], utlegg: [],
        // Negativkontroll: tb står på en annen sedel — scopet bort, vedlegget står.
        slettedeIder: { timer: [], tillegg: [ta, tb], maskiner: [], utlegg: [] },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } as any],
    });
    expect(svar.resultater[0]!.resultat).toBe("ok");
    expect(await prismaTimer.sheetTillegg.findUnique({ where: { id: ta } })).toBeNull();
    expect(await prismaTimer.sheetTilleggVedlegg.findUnique({ where: { id: va.id } })).toBeNull();
    expect(await prismaTimer.sheetTillegg.findUnique({ where: { id: tb } })).not.toBeNull();
    expect(await prismaTimer.sheetTilleggVedlegg.findUnique({ where: { id: vb.id } })).not.toBeNull();
  });
});

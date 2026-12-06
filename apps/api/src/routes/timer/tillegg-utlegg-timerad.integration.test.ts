import { randomUUID } from "node:crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@sitedoc/db";
import { prismaTimer } from "@sitedoc/db-timer";
import { prismaMaskin } from "@sitedoc/db-maskin";
import { prismaVarelager } from "@sitedoc/db-varelager";
import { dagsseddelRouter } from "./dagsseddel";

/**
 * Runde 6 (Kenneth 2026-11-27: «Varer, utlegg, tillegg som registreres og maskintimer, disse
 * må knyttes til menneskets timer · reisetid og knyttes til prosjekt»; «disse endringene gjelder
 * dagskort. Ikke rør prosjektkort registreringen»). Mot EKTE Postgres (lokal sandkasse, aldri
 * test/prod).
 *
 * T1: dagskort — tillegg/utlegg med arbeidsrad lagres med `sheet_timer_id`; uten avvises.
 * T2: reiserad godtas; rad på annen sedel, annet prosjekt eller erstattet avvises.
 * T3: oppdater — bytte rad virker, utelatt = urørt, null avvises i dagskort.
 * T4: prosjektkort — uten feltet som før (NULL).
 * T5: fjernTimerRad og attestantens sletting nuller koblingen; tillegg/utlegg står.
 * T6: syncBatch — utelatt beholder, oppgitt lagres, ugyldig avvises, slettet timerad → NULL.
 * T7: svar 1 — arbeidsrad bytter prosjekt (attestant): tillegget følger med samme kobling,
 *     underprosjekt nullet. Reise via pennen tar også tillegget med.
 *
 * All data lages her med faste id-er (prefiks c0d1e5f7) og ryddes i afterAll.
 */

const id = (n: string) => `c0d1e5f7-0000-4000-8000-0000000000${n}`;
const ORG = id("01");
const ARB = id("03");
const ATT = id("04");
const P1 = id("11");
const P2 = id("12");
const ECO1 = id("31"); // i P1
const ECO2 = id("32"); // i P2
const ORD = id("41");
const REISE = id("42");
const AKT = id("43");
const TILLEGG = id("44");
const KATEGORI = id("45");
const TILLEGG_KREV = id("46"); // vedtak punkt 10: «Prosjekt og timerad»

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
const dag = (userId = ARB) => dagsseddelRouter.createCaller(ctx(userId));

let datoTeller = 0;
const nyDato = () => new Date(Date.UTC(2026, 8, 1) + datoTeller++ * 86_400_000);

async function nySedel(opts: { status?: string } = {}) {
  const sid = randomUUID();
  await prismaTimer.dailySheet.create({
    data: {
      id: sid, clientUuid: sid, organizationId: ORG, userId: ARB, registrertAvUserId: ARB,
      aktivitetId: AKT, dato: nyDato(), status: opts.status ?? "draft",
    },
  });
  return sid;
}

async function raArbeid(sheetId: string, f: { projectId?: string; fra?: string; til?: string; status?: string; eco?: string | null } = {}) {
  const r = await prismaTimer.sheetTimer.create({
    data: {
      sheetId, projectId: f.projectId ?? P1, lonnsartId: ORD, aktivitetId: AKT,
      fraTid: f.fra ?? "07:00", tilTid: f.til ?? "11:00", timer: 4, kortId: randomUUID(),
      attestertStatus: f.status ?? "pending", externalCostObjectId: f.eco ?? null,
    },
  });
  return r.id;
}

async function raReise(sheetId: string) {
  const r = await prismaTimer.sheetTimer.create({
    data: {
      sheetId, projectId: P1, lonnsartId: REISE, aktivitetId: AKT, erReise: true,
      reiseRetning: "retur", reiseKilde: "manuell", fraTid: "15:00", tilTid: "15:35", timer: 0.58,
    },
  });
  return r.id;
}

async function settModus(modus: "dagskort" | "prosjektkort") {
  await prisma.organizationSetting.update({ where: { organizationId: ORG }, data: { timerRegistreringsmodus: modus } });
}

const tillegg = (rid: string) => prismaTimer.sheetTillegg.findUniqueOrThrow({ where: { id: rid } });
const utlegg = (rid: string) => prismaTimer.sheetUtlegg.findUniqueOrThrow({ where: { id: rid } });

/** Eldre tillegg uten timerad (før 2026-12-06): skrevet rett i databasen, som eksisterende data. */
const eldreTillegg = async (sheetId: string, tilleggId = TILLEGG) =>
  prismaTimer.sheetTillegg.create({ data: { sheetId, projectId: P1, tilleggId, antall: 1 } });
const avvistUtenTimerad = { code: "BAD_REQUEST", cause: { feilNokkel: "timer.tillegg.timeradPaakrevd" } };
const avvistHarTillegg = { code: "PRECONDITION_FAILED", cause: { feilNokkel: "timer.feil.timeradHarTillegg" } };

const nyttTillegg = (sheetId: string, sheetTimerId?: string | null, projectId = P1) =>
  dag().tilfoyTilleggRad({ sheetId, projectId, tilleggId: TILLEGG, antall: 1, ...(sheetTimerId !== undefined ? { sheetTimerId } : {}) });
const nyttUtlegg = (sheetId: string, sheetTimerId?: string | null) =>
  dag().tilfoyUtleggRad({ sheetId, projectId: P1, expenseCategoryId: KATEGORI, belop: 120, ...(sheetTimerId !== undefined ? { sheetTimerId } : {}) });

async function ryddOpp() {
  const sedler = await prismaTimer.dailySheet.findMany({ where: { userId: { in: BRUKERE } }, select: { id: true } });
  const sids = sedler.map((s) => s.id);
  if (sids.length > 0) {
    for (const t of ["sheet_timer_forslag", "sheet_rad_historikk", "sheet_machines", "sheet_tillegg", "sheet_utlegg", "sheet_timer"]) {
      await prismaTimer.$executeRawUnsafe(`DELETE FROM "timer"."${t}" WHERE sheet_id = ANY($1::text[])`, sids);
    }
    await prismaTimer.dailySheet.deleteMany({ where: { id: { in: sids } } });
  }
  await prismaTimer.lonnsart.deleteMany({ where: { id: { in: [ORD, REISE] } } });
  await prismaTimer.aktivitet.deleteMany({ where: { id: AKT } });
  await prismaTimer.tillegg.deleteMany({ where: { id: { in: [TILLEGG, TILLEGG_KREV] } } });
  await prismaTimer.expenseCategory.deleteMany({ where: { id: KATEGORI } });
  await prisma.activity.deleteMany({ where: { actorUserId: { in: BRUKERE } } });
  await prisma.externalCostObject.deleteMany({ where: { id: { in: [ECO1, ECO2] } } });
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
      { id: ARB, email: "r6-arbeider@sitedoc.test", name: "Ola", role: "user" },
      { id: ATT, email: "r6-attestant@sitedoc.test", name: "Attestant", role: "user" },
    ],
  });
  await prisma.organization.create({ data: { id: ORG, name: "r6-firma" } });
  await prisma.organizationMember.createMany({
    data: BRUKERE.map((u) => ({ userId: u, organizationId: ORG, status: "aktiv" })),
  });
  await prisma.organizationModule.createMany({
    data: ["timer", "maskin", "varelager"].map((m) => ({ organizationId: ORG, moduleSlug: m, status: "aktiv" })),
  });
  await prisma.organizationSetting.create({
    data: {
      organizationId: ORG, reiseLonnsartId: REISE, tillattRedigerVedAttestering: true,
      tillattSelvAttestering: false, timerRegistreringsmodus: "dagskort",
    },
  });
  await prisma.project.createMany({
    data: [
      { id: P1, projectNumber: "R6-1", name: "r6 P1", primaryOrganizationId: ORG },
      { id: P2, projectNumber: "R6-2", name: "r6 P2", primaryOrganizationId: ORG },
    ],
  });
  await prisma.projectMember.createMany({
    data: [P1, P2].flatMap((p) => [
      { userId: ARB, projectId: p, role: "member" },
      { userId: ATT, projectId: p, role: "member", kanAttestere: true },
    ]),
  });
  await prisma.projectModule.createMany({
    data: [P1, P2].map((p) => ({ projectId: p, moduleSlug: "timer", organizationId: ORG, status: "aktiv" })),
  });
  await prisma.externalCostObject.create({
    data: { id: ECO1, organizationId: ORG, projectId: P1, proAdmId: "R6-E1", kortNavn: "Grøft", kilde: "manuell", opprettetAvUserId: ATT },
  });
  await prisma.externalCostObject.create({
    data: { id: ECO2, organizationId: ORG, projectId: P2, proAdmId: "R6-E2", kortNavn: "Kum", kilde: "manuell", opprettetAvUserId: ATT },
  });
  await prismaTimer.lonnsart.createMany({
    data: [
      { id: ORD, organizationId: ORG, type: "ordinaer", navn: "Timelønn", erStandardvalg: true, aktiv: true },
      { id: REISE, organizationId: ORG, type: "ordinaer", navn: "Reisetid", aktiv: true },
    ],
  });
  await prismaTimer.aktivitet.create({ data: { id: AKT, organizationId: ORG, navn: "Grunnarbeid" } });
  await prismaTimer.tillegg.create({ data: { id: TILLEGG, organizationId: ORG, navn: "Smuss", type: "avhuking" } });
  await prismaTimer.tillegg.create({
    data: { id: TILLEGG_KREV, organizationId: ORG, navn: "Kjøring", type: "antall", prosjektkrav: "prosjekt_og_timerad" },
  });
  await prismaTimer.expenseCategory.create({ data: { id: KATEGORI, organizationId: ORG, navn: "Parkering", ordning: "utlegg" } });
}

beforeAll(async () => {
  await ryddOpp();
  await seed();
});
afterAll(ryddOpp);

const avvist = { code: "BAD_REQUEST" };

describe("VAKTTEST 2026-11-28 (Kenneth: Godkjent steg 4–6 i testpanelet, runde 6+7) — runde 6 — T1 føring i dagskort", () => {
  it("tillegg og utlegg med arbeidsrad lagres med sheet_timer_id", async () => {
    const sid = await nySedel();
    const t = await raArbeid(sid);
    const tl = await nyttTillegg(sid, t);
    const ut = await nyttUtlegg(sid, t);
    expect((await tillegg(tl.id)).sheetTimerId).toBe(t);
    expect((await utlegg(ut.id)).sheetTimerId).toBe(t);
  });

  // Omskrevet med hjemmel (Kenneth 2026-12-06: «kost -> ingen timerad -> skal ikke være lov» og «ja» til «Hvert tillegg står på en timerad … Sletter du raden, spør modalen hva som skal skje med tillegget, slik den gjør for vare. Telefonen får samme regel.») — erstatter runde 11 («Ja, valgfri») for tillegg. Utlegg er
  // uendret: uten timerad lagres det med NULL.
  it("2026-12-06: tillegg uten timerad avvises i dagskort, også når prosjektet har timerad; utlegg lagres med NULL som før", async () => {
    const sid = await nySedel();
    await raArbeid(sid);
    await expect(nyttTillegg(sid)).rejects.toMatchObject(avvistUtenTimerad);
    await expect(nyttTillegg(sid, null)).rejects.toMatchObject(avvistUtenTimerad);
    expect(await prismaTimer.sheetTillegg.count({ where: { sheetId: sid } })).toBe(0);
    const ut = await nyttUtlegg(sid, null);
    expect((await utlegg(ut.id)).sheetTimerId).toBeNull();
  });

  it("2026-12-06: prosjekt uten timerad — tillegg med eget underprosjekt avvises, ingenting lagres", async () => {
    const sid = await nySedel();
    await expect(
      dag().tilfoyTilleggRad({ sheetId: sid, projectId: P1, tilleggId: TILLEGG, antall: 1, sheetTimerId: null, externalCostObjectId: ECO1 }),
    ).rejects.toMatchObject(avvistUtenTimerad);
    expect(await prismaTimer.sheetTillegg.count({ where: { sheetId: sid } })).toBe(0);
  });
});

describe("VAKTTEST 2026-11-28 (Kenneth: Godkjent steg 4–6 i testpanelet, runde 6+7) — runde 6 — T2 hvilken timerad", () => {
  it("reiserad godtas", async () => {
    const sid = await nySedel();
    const r = await raReise(sid);
    const tl = await nyttTillegg(sid, r);
    expect((await tillegg(tl.id)).sheetTimerId).toBe(r);
  });

  it("rad på annen sedel, annet prosjekt eller erstattet avvises", async () => {
    const sid = await nySedel();
    const annen = await raArbeid(await nySedel());
    const iP2 = await raArbeid(sid, { projectId: P2, fra: "11:00", til: "15:00" });
    const erstattet = await raArbeid(sid, { status: "erstattet" });
    await expect(nyttTillegg(sid, annen)).rejects.toMatchObject(avvist);
    await expect(nyttTillegg(sid, iP2)).rejects.toMatchObject(avvist);
    await expect(nyttTillegg(sid, erstattet)).rejects.toMatchObject(avvist);
    await expect(nyttUtlegg(sid, iP2)).rejects.toMatchObject(avvist);
  });
});

describe("VAKTTEST 2026-11-28 (Kenneth: Godkjent steg 4–6 i testpanelet, runde 6+7) — runde 6 — T3 oppdatering", () => {
  // Omskrevet med hjemmel (Kenneth 2026-12-06: «kost -> ingen timerad -> skal ikke være lov»):
  // null kobler utlegget fra som før, men tillegget avvises og står på raden.
  it("bytte rad virker, utelatt er urørt; null kobler utlegg fra, tillegg avvises (2026-12-06)", async () => {
    const sid = await nySedel();
    const a = await raArbeid(sid);
    const b = await raArbeid(sid, { fra: "11:00", til: "15:00" });
    const tl = await nyttTillegg(sid, a);
    const ut = await nyttUtlegg(sid, a);

    await dag().oppdaterTilleggRad({ id: tl.id, sheetTimerId: b });
    await dag().oppdaterUtleggRad({ id: ut.id, sheetTimerId: b });
    expect((await tillegg(tl.id)).sheetTimerId).toBe(b);
    expect((await utlegg(ut.id)).sheetTimerId).toBe(b);

    await dag().oppdaterTilleggRad({ id: tl.id, antall: 2 });
    await dag().oppdaterUtleggRad({ id: ut.id, belop: 200 });
    expect((await tillegg(tl.id)).sheetTimerId).toBe(b);
    expect((await utlegg(ut.id)).sheetTimerId).toBe(b);

    await expect(dag().oppdaterTilleggRad({ id: tl.id, sheetTimerId: null })).rejects.toMatchObject(avvistUtenTimerad);
    await dag().oppdaterUtleggRad({ id: ut.id, sheetTimerId: null });
    expect((await tillegg(tl.id)).sheetTimerId).toBe(b);
    expect((await utlegg(ut.id)).sheetTimerId).toBeNull();
  });
});

describe("VAKTTEST 2026-11-28 (Kenneth: Godkjent steg 4–6 i testpanelet, runde 6+7) — runde 6 — T4 prosjektkort er urørt", () => {
  it("uten feltet lagres tillegg og utlegg med NULL", async () => {
    await settModus("prosjektkort");
    try {
      const sid = await nySedel();
      await raArbeid(sid);
      const tl = await nyttTillegg(sid);
      const ut = await nyttUtlegg(sid);
      expect((await tillegg(tl.id)).sheetTimerId).toBeNull();
      expect((await utlegg(ut.id)).sheetTimerId).toBeNull();
    } finally {
      await settModus("dagskort");
    }
  });
});

describe("VAKTTEST 2026-11-28 (Kenneth: Godkjent steg 4–6 i testpanelet, runde 6+7) — runde 6 — T5 sletting nuller koblingen", () => {
  // Omskrevet med hjemmel (Kenneth 2026-12-06: «kost -> ingen timerad -> skal ikke være lov» og «ja» til «Hvert tillegg står på en timerad … Sletter du raden, spør modalen hva som skal skje med tillegget, slik den gjør for vare. Telefonen får samme regel.»): uten svar avvises slettingen og alt står; utlegg uten tillegg
  // mister koblingen som før.
  it("fjernTimerRad (2026-12-06): rad med tillegg avvises uten svar — raden, tillegget og utlegget står koblet", async () => {
    const sid = await nySedel();
    const t = await raArbeid(sid);
    const tl = await nyttTillegg(sid, t);
    const ut = await nyttUtlegg(sid, t);
    await expect(dag().fjernTimerRad({ id: t })).rejects.toMatchObject(avvistHarTillegg);
    expect(await prismaTimer.sheetTimer.count({ where: { id: t } })).toBe(1);
    expect((await tillegg(tl.id)).sheetTimerId).toBe(t);
    expect((await utlegg(ut.id)).sheetTimerId).toBe(t);
  });

  it("fjernTimerRad: utlegg står uten kobling (uendret)", async () => {
    const sid = await nySedel();
    const t = await raArbeid(sid);
    const ut = await nyttUtlegg(sid, t);
    await dag().fjernTimerRad({ id: t });
    expect((await utlegg(ut.id)).sheetTimerId).toBeNull();
  });

  it("T7 GATE O3 (2026-12-06): «Ja, slett» (slettTillegg: true) sletter tillegget med raden; utlegget står uten kobling", async () => {
    const sid = await nySedel();
    const t = await raArbeid(sid);
    const tl = await nyttTillegg(sid, t);
    const ut = await nyttUtlegg(sid, t);
    await dag().fjernTimerRad({ id: t, slettTillegg: true });
    expect(await prismaTimer.sheetTimer.count({ where: { id: t } })).toBe(0);
    expect(await prismaTimer.sheetTillegg.count({ where: { id: tl.id } })).toBe(0);
    expect((await utlegg(ut.id)).sheetTimerId).toBeNull();
  });

  // Omskrevet med hjemmel (Kenneth 2026-12-06: «kost -> ingen timerad -> skal ikke være lov» og «ja» til «Hvert tillegg står på en timerad … Sletter du raden, spør modalen hva som skal skje med tillegget, slik den gjør for vare. Telefonen får samme regel.»): attestantens sletting tar ikke koblingen stille — avvist med
  // «flytt tillegget først»; sletter attestanten tillegget i samme retting, går det.
  it("attestantens sletting av timeraden (2026-12-06): med tillegget igjen avvist; med tillegget fjernet går det", async () => {
    const sid = await nySedel();
    const a = await raArbeid(sid);
    const b = await raArbeid(sid, { fra: "11:00", til: "15:00" });
    const tl = await nyttTillegg(sid, a);
    await prismaTimer.dailySheet.update({ where: { id: sid }, data: { status: "sent" } });
    const avvisning = await dag(ATT).redigerSedelRader({
      sheetId: sid,
      nyeRader: {
        timer: [{ originalId: b, projectId: P1, lonnsartId: ORD, aktivitetId: AKT, fraTid: "11:00", tilTid: "15:00", timer: 4, pauseMin: 0 }],
        tillegg: [{ originalId: tl.id, projectId: P1, tilleggId: TILLEGG, antall: 1 }],
        maskin: [],
      },
    }).catch((e: unknown) => e);
    expect(avvisning).toMatchObject(avvistHarTillegg);
    expect((await tillegg(tl.id)).sheetTimerId).toBe(a);
    expect(await prismaTimer.sheetTimer.count({ where: { id: a } })).toBe(1);
    await dag(ATT).redigerSedelRader({
      sheetId: sid,
      nyeRader: {
        timer: [{ originalId: b, projectId: P1, lonnsartId: ORD, aktivitetId: AKT, fraTid: "11:00", tilTid: "15:00", timer: 4, pauseMin: 0 }],
        tillegg: [],
        maskin: [],
      },
    });
    expect(await prismaTimer.sheetTimer.count({ where: { id: a } })).toBe(0);
  });
});

describe("VAKTTEST 2026-11-28 (Kenneth: Godkjent steg 4–6 i testpanelet, runde 6+7) — runde 6 — T6 syncBatch", () => {
  const syncTimer = (rid: string, fra: string, til: string) => ({
    id: rid, projectId: P1, lonnsartId: ORD, aktivitetId: AKT, timer: 4, fraTid: fra, tilTid: til, pauseMin: 0,
  });
  const syncTillegg = (rid: string, ekstra: Record<string, unknown> = {}) => ({
    id: rid, projectId: P1, tilleggId: TILLEGG, antall: 1, ...ekstra,
  });
  const syncUtlegg = (rid: string, ekstra: Record<string, unknown> = {}) => ({
    id: rid, projectId: P1, expenseCategoryId: KATEGORI, belop: 50, ordningVedFoering: "utlegg",
    foertVed: new Date().toISOString(), ...ekstra,
  });
  async function sync(clientUuid: string, dato: string, del: Record<string, unknown>) {
    const sedel = {
      clientUuid, projectId: P1, aktivitetId: AKT, dato, status: "draft", pauseMin: 0,
      timer: [], tillegg: [], maskiner: [], utlegg: [], ...del,
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return (await dag().syncBatch({ sedler: [sedel as any] })).resultater[0]!;
  }

  it("oppgitt lagres; utelatt beholder; slettet timerad gir NULL; ugyldig avvises", async () => {
    const cu = randomUUID();
    const dato = nyDato().toISOString().slice(0, 10);
    const a = randomUUID();
    const b = randomUUID();
    const tl = randomUUID();
    const ut = randomUUID();
    const timer = [syncTimer(a, "07:00", "11:00"), syncTimer(b, "11:00", "15:00")];

    expect((await sync(cu, dato, { timer, tillegg: [syncTillegg(tl, { sheetTimerId: a })], utlegg: [syncUtlegg(ut, { sheetTimerId: b })] })).resultat).toBe("ok");
    expect((await tillegg(tl)).sheetTimerId).toBe(a);
    expect((await utlegg(ut)).sheetTimerId).toBe(b);

    // Eldre klient: feltet utelatt → koblingen beholdes.
    expect((await sync(cu, dato, { timer, tillegg: [syncTillegg(tl)], utlegg: [syncUtlegg(ut)] })).resultat).toBe("ok");
    expect((await tillegg(tl)).sheetTimerId).toBe(a);
    expect((await utlegg(ut)).sheetTimerId).toBe(b);

    // Timerad b slettes (versjonert tombstone, V19.9) → utlegget står uten kobling.
    const radB = await prismaTimer.sheetTimer.findUniqueOrThrow({ where: { id: b } });
    const etterSletting = await sync(cu, dato, {
      timer: [timer[0]], tillegg: [syncTillegg(tl)], utlegg: [syncUtlegg(ut)],
      slettedeIder: { timer: [], timerVersjoner: [{ id: b, serverVersjon: radB.updatedAt.toISOString() }], tillegg: [], maskiner: [], utlegg: [] },
    });
    expect(etterSletting.resultat).toBe("ok");
    expect(await prismaTimer.sheetTimer.count({ where: { id: b } })).toBe(0);
    expect((await utlegg(ut)).sheetTimerId).toBeNull();
    expect((await tillegg(tl)).sheetTimerId).toBe(a);

    // Oppgitt kobling til en rad som ikke finnes → avvist.
    const svar = await sync(cu, dato, { timer: [timer[0]], tillegg: [syncTillegg(tl, { sheetTimerId: randomUUID() })], utlegg: [] });
    expect(svar.resultat).not.toBe("ok");
    expect((await tillegg(tl)).sheetTimerId).toBe(a);
  });
});

describe("VAKTTEST 2026-12-06 GATE O3 vilkår 6 (Kenneth: «kost -> ingen timerad -> skal ikke være lov» · «Telefonen får samme regel») — syncBatch", () => {
  async function sync(clientUuid: string, dato: string, del: Record<string, unknown>) {
    const sedel = {
      clientUuid, projectId: P1, aktivitetId: AKT, dato, status: "draft", pauseMin: 0,
      timer: [], tillegg: [], maskiner: [], utlegg: [], ...del,
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return (await dag().syncBatch({ sedler: [sedel as any] })).resultater[0]!;
  }
  const t = (rid: string) => ({ id: rid, projectId: P1, lonnsartId: ORD, aktivitetId: AKT, timer: 4, fraTid: "07:00", tilTid: "11:00", pauseMin: 0 });

  it("nytt tillegg fra køen uten timerad avvises i dagskort-firma; ingenting lagres", async () => {
    const cu = randomUUID();
    const dato = nyDato().toISOString().slice(0, 10);
    const tl = randomUUID();
    const svar = await sync(cu, dato, { timer: [t(randomUUID())], tillegg: [{ id: tl, projectId: P1, tilleggId: TILLEGG, antall: 1 }] });
    expect(svar.resultat).not.toBe("ok");
    expect(await prismaTimer.sheetTillegg.count({ where: { id: tl } })).toBe(0);
  });

  it("negativkontroll: med timerad lagres det; lagret tillegg uten timerad (eldre) står ved ny synk", async () => {
    const cu = randomUUID();
    const dato = nyDato().toISOString().slice(0, 10);
    const a = randomUUID();
    const tl = randomUUID();
    expect((await sync(cu, dato, { timer: [t(a)], tillegg: [{ id: tl, projectId: P1, tilleggId: TILLEGG, antall: 1, sheetTimerId: a }] })).resultat).toBe("ok");
    const sid = (await tillegg(tl)).sheetId;
    const eldre = await eldreTillegg(sid);
    const svar = await sync(cu, dato, {
      timer: [t(a)],
      tillegg: [{ id: tl, projectId: P1, tilleggId: TILLEGG, antall: 1, sheetTimerId: a }, { id: eldre.id, projectId: P1, tilleggId: TILLEGG, antall: 2 }],
    });
    expect(svar.resultat).toBe("ok");
    expect((await tillegg(eldre.id)).sheetTimerId).toBeNull();
    expect(Number((await tillegg(eldre.id)).antall)).toBe(2);
  });

  it("prosjektkort-firma: nytt tillegg uten timerad fra køen lagres som før", async () => {
    await settModus("prosjektkort");
    try {
      const tl = randomUUID();
      const svar = await sync(randomUUID(), nyDato().toISOString().slice(0, 10), { timer: [t(randomUUID())], tillegg: [{ id: tl, projectId: P1, tilleggId: TILLEGG, antall: 1 }] });
      expect(svar.resultat).toBe("ok");
      expect((await tillegg(tl)).sheetTimerId).toBeNull();
    } finally {
      await settModus("dagskort");
    }
  });
});

describe("VAKTTEST 2026-11-28 (Kenneth: Godkjent steg 4–6 i testpanelet, runde 6+7) — runde 6 — T7 svar 1: timeraden bytter prosjekt", () => {
  it("attestant flytter arbeidsraden til P2: tillegg og utlegg følger, samme kobling, underprosjekt nullet", async () => {
    const sid = await nySedel();
    const a = await raArbeid(sid);
    const tl = await dag().tilfoyTilleggRad({ sheetId: sid, projectId: P1, tilleggId: TILLEGG, antall: 1, externalCostObjectId: ECO1, sheetTimerId: a });
    const ut = await nyttUtlegg(sid, a);
    await prismaTimer.dailySheet.update({ where: { id: sid }, data: { status: "sent" } });

    await dag(ATT).rettRadFelt({ radType: "timer", radId: a, felter: { projectId: P2, byggeplassId: null, externalCostObjectId: null } });

    const etterT = await tillegg(tl.id);
    const etterU = await utlegg(ut.id);
    expect((await prismaTimer.sheetTimer.findUniqueOrThrow({ where: { id: a } })).projectId).toBe(P2);
    expect(etterT.projectId).toBe(P2);
    expect(etterT.sheetTimerId).toBe(a);
    expect(etterT.externalCostObjectId).toBeNull();
    expect(etterU.projectId).toBe(P2);
    expect(etterU.sheetTimerId).toBe(a);
  });

  it("eier flytter reisen til P2 med pennen: tillegget følger", async () => {
    const sid = await nySedel();
    await raArbeid(sid, { projectId: P2, fra: "07:00", til: "11:00" });
    const r = await raReise(sid);
    const tl = await nyttTillegg(sid, r);
    await dag().oppdaterTimerRad({ id: r, fraTid: "15:00", tilTid: "15:35", projectId: P2, byggeplassId: null, externalCostObjectId: null });
    const etter = await tillegg(tl.id);
    expect(etter.projectId).toBe(P2);
    expect(etter.sheetTimerId).toBe(r);
  });
});

describe("VAKTTEST 2026-11-28 (Kenneth: Godkjent steg 4–6 i testpanelet, runde 6+7) — retur 1 runde 6 — tillegg og utlegg arver timeradens underprosjekt", () => {
  const eco = async (rid: string) => (await tillegg(rid)).externalCostObjectId;
  const ecoU = async (rid: string) => (await utlegg(rid)).externalCostObjectId;

  it("opprett: annet underprosjekt i input lagres som timeradens (utledes, avvises ikke)", async () => {
    const sid = await nySedel();
    const uten = await raArbeid(sid);
    const med = await raArbeid(sid, { fra: "11:00", til: "15:00", eco: ECO1 });
    const t1 = await dag().tilfoyTilleggRad({ sheetId: sid, projectId: P1, tilleggId: TILLEGG, antall: 1, externalCostObjectId: ECO1, sheetTimerId: uten });
    const t2 = await dag().tilfoyTilleggRad({ sheetId: sid, projectId: P1, tilleggId: TILLEGG, antall: 1, externalCostObjectId: null, sheetTimerId: med });
    const u1 = await dag().tilfoyUtleggRad({ sheetId: sid, projectId: P1, expenseCategoryId: KATEGORI, belop: 10, externalCostObjectId: ECO1, sheetTimerId: uten });
    const u2 = await dag().tilfoyUtleggRad({ sheetId: sid, projectId: P1, expenseCategoryId: KATEGORI, belop: 10, sheetTimerId: med });
    expect([t1.externalCostObjectId, t2.externalCostObjectId]).toEqual([null, ECO1]);
    expect([await eco(t1.id), await eco(t2.id), await ecoU(u1.id), await ecoU(u2.id)]).toEqual([null, ECO1, null, ECO1]);
    // Kortet følger underprosjektet: tillegget står i timeradens kort.
    const kortMed = (await prismaTimer.sheetTimer.findUniqueOrThrow({ where: { id: med } })).kortId;
    expect((await tillegg(t2.id)).kortId).toBe(kortMed);
  });

  it("oppdater: koblet rad får timeradens underprosjekt også når input sier noe annet", async () => {
    const sid = await nySedel();
    const a = await raArbeid(sid, { eco: ECO1 });
    const tl = await nyttTillegg(sid, a);
    const ut = await nyttUtlegg(sid, a);
    await dag().oppdaterTilleggRad({ id: tl.id, antall: 3, externalCostObjectId: null });
    await dag().oppdaterUtleggRad({ id: ut.id, belop: 99, externalCostObjectId: null });
    expect(await eco(tl.id)).toBe(ECO1);
    expect(await ecoU(ut.id)).toBe(ECO1);
  });

  it("timeraden får nytt underprosjekt (rettRadFelt): tillegg og utlegg følger; attestert tillegg står", async () => {
    const sid = await nySedel();
    const a = await raArbeid(sid);
    const tl = await nyttTillegg(sid, a);
    const fast = await nyttTillegg(sid, a);
    const ut = await nyttUtlegg(sid, a);
    await prismaTimer.sheetTillegg.update({ where: { id: fast.id }, data: { attestertStatus: "attestert" } });
    await prismaTimer.dailySheet.update({ where: { id: sid }, data: { status: "sent" } });
    await dag(ATT).rettRadFelt({ radType: "timer", radId: a, felter: { externalCostObjectId: ECO1 } });
    expect(await eco(tl.id)).toBe(ECO1);
    expect(await ecoU(ut.id)).toBe(ECO1);
    expect(await eco(fast.id)).toBeNull();
    expect((await tillegg(tl.id)).kortId).not.toBeNull();
  });

  it("eier retter timeradens underprosjekt (oppdaterTimerRad): tillegget følger", async () => {
    const sid = await nySedel();
    const a = await raArbeid(sid);
    const tl = await nyttTillegg(sid, a);
    await dag().oppdaterTimerRad({ id: a, fraTid: "07:00", tilTid: "11:00", externalCostObjectId: ECO1 });
    expect(await eco(tl.id)).toBe(ECO1);
  });

  it("prosjektbytte: tillegg og utlegg får timeradens underprosjekt i det nye prosjektet, ikke tomt", async () => {
    const sid = await nySedel();
    const a = await raArbeid(sid, { eco: ECO1 });
    const tl = await nyttTillegg(sid, a);
    const ut = await nyttUtlegg(sid, a);
    await prismaTimer.dailySheet.update({ where: { id: sid }, data: { status: "sent" } });
    await dag(ATT).rettRadFelt({ radType: "timer", radId: a, felter: { projectId: P2, byggeplassId: null, externalCostObjectId: ECO2 } });
    expect((await tillegg(tl.id)).projectId).toBe(P2);
    expect(await eco(tl.id)).toBe(ECO2);
    expect(await ecoU(ut.id)).toBe(ECO2);
  });

  it("syncBatch: koblet tillegg får timeradens underprosjekt", async () => {
    const cu = randomUUID();
    const dato = nyDato().toISOString().slice(0, 10);
    const a = randomUUID();
    const tl = randomUUID();
    const svar = await dag().syncBatch({
      sedler: [{
        clientUuid: cu, projectId: P1, aktivitetId: AKT, dato, status: "draft", pauseMin: 0,
        timer: [{ id: a, projectId: P1, lonnsartId: ORD, aktivitetId: AKT, timer: 4, fraTid: "07:00", tilTid: "11:00", pauseMin: 0, externalCostObjectId: ECO1 }],
        tillegg: [{ id: tl, projectId: P1, tilleggId: TILLEGG, antall: 1, externalCostObjectId: null, sheetTimerId: a }],
        maskiner: [], utlegg: [],
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } as any],
    });
    expect(svar.resultater[0]!.resultat).toBe("ok");
    expect(await eco(tl)).toBe(ECO1);
  });

  it("prosjektkort-firma: oppgitt underprosjekt beholdes (ingen kobling, ingen arv)", async () => {
    await settModus("prosjektkort");
    try {
      const sid = await nySedel();
      await raArbeid(sid);
      const tl = await dag().tilfoyTilleggRad({ sheetId: sid, projectId: P1, tilleggId: TILLEGG, antall: 1, externalCostObjectId: ECO1 });
      expect(tl.sheetTimerId).toBeNull();
      expect(await eco(tl.id)).toBe(ECO1);
    } finally {
      await settModus("dagskort");
    }
  });
});

describe("VAKTTEST 2026-11-28 (Kenneth: Godkjent steg 4–6 i testpanelet, runde 6+7) — retur 2 runde 6 — Kontrollørens vilkår", () => {
  const eco = async (rid: string) => (await tillegg(rid)).externalCostObjectId;
  const timerKort = async (rid: string) => (await prismaTimer.sheetTimer.findUniqueOrThrow({ where: { id: rid } })).kortId!;
  const send = (sid: string) => prismaTimer.dailySheet.update({ where: { id: sid }, data: { status: "sent" } });

  it("vilkår 1: flyttTimerRadEco (enkeltrad) — koblet tillegg og utlegg følger timeradens underprosjekt", async () => {
    const sid = await nySedel();
    const a = await raArbeid(sid);
    const tl = await nyttTillegg(sid, a);
    const ut = await nyttUtlegg(sid, a);
    await send(sid);
    await dag(ATT).flyttTimerRadEco({ timerRadId: a, externalCostObjectId: ECO1 });
    expect((await prismaTimer.sheetTimer.findUniqueOrThrow({ where: { id: a } })).externalCostObjectId).toBe(ECO1);
    expect(await eco(tl.id)).toBe(ECO1);
    expect((await utlegg(ut.id)).externalCostObjectId).toBe(ECO1);
    expect((await tillegg(tl.id)).kortId).toBe(await timerKort(a));
  });

  it("vilkår 2: flyttLinjeTilKort — flyttet tillegg kobles om i målkortet og står når en annen rad rettes", async () => {
    const sid = await nySedel();
    const a = await raArbeid(sid, { fra: "07:00", til: "11:00" });
    const b = await raArbeid(sid, { fra: "11:00", til: "15:00", eco: ECO1 });
    const tl = await nyttTillegg(sid, a);
    const ut = await nyttUtlegg(sid, a);
    await send(sid);
    const kortB = await timerKort(b);
    await dag(ATT).flyttLinjeTilKort({ sheetId: sid, radType: "tillegg", radId: tl.id, tilKortId: kortB });
    await dag(ATT).flyttLinjeTilKort({ sheetId: sid, radType: "utlegg", radId: ut.id, tilKortId: kortB });
    expect((await tillegg(tl.id)).sheetTimerId).toBe(b);
    expect((await utlegg(ut.id)).sheetTimerId).toBe(b);
    expect(await eco(tl.id)).toBe(ECO1);
    // En annen rad rettes → arven kjører over sedelen; den flyttede linja står.
    await dag(ATT).rettRadFelt({ radType: "timer", radId: a, felter: { fraTid: "07:30", tilTid: "11:00", timer: 3.5 } });
    expect(await eco(tl.id)).toBe(ECO1);
    expect((await utlegg(ut.id)).externalCostObjectId).toBe(ECO1);
    expect((await tillegg(tl.id)).kortId).toBe(kortB);
  });

  it("vilkår 2: ukoblet tillegg forblir ukoblet ved flytting", async () => {
    const sid = await nySedel();
    await raArbeid(sid, { fra: "07:00", til: "11:00" });
    const b = await raArbeid(sid, { fra: "11:00", til: "15:00", eco: ECO1 });
    const t = await prismaTimer.sheetTillegg.create({ data: { sheetId: sid, projectId: P1, tilleggId: TILLEGG, antall: 1 } });
    await dag().oppdaterTilleggRad({ id: t.id, antall: 1 }); // fyller kort-id
    await send(sid);
    await dag(ATT).flyttLinjeTilKort({ sheetId: sid, radType: "tillegg", radId: t.id, tilKortId: await timerKort(b) });
    expect((await tillegg(t.id)).sheetTimerId).toBeNull();
  });

  it("vilkår 3 (snudd 2026-12-01, Kenneth: «1 ja, men jeg ønsker å kunne flytte y \"enh\"->kort B · 2 nei, se kommentar i til 1 · 3 ja»; snudd igjen runde 23 funn 10, Kenneth 2026-12-01: «Alle linjer (vare, tillegg, maskin, utlegg) blir i kort A; brukeren fordeler selv med delingsfeltet»): delJobb — tillegg og utlegg på en rad som går helt til B blir i A, kobles om til A-raden og står i A også etter neste arv", async () => {
    const sid = await nySedel();
    const a = await raArbeid(sid, { fra: "07:00", til: "11:00" });
    const b = await raArbeid(sid, { fra: "11:00", til: "15:00" });
    const k = await timerKort(a);
    await prismaTimer.sheetTimer.update({ where: { id: b }, data: { kortId: k } }); // én jobb, to rader
    const tl = await nyttTillegg(sid, b);
    const ut = await nyttUtlegg(sid, b);
    await send(sid);
    const ecoA = (await prismaTimer.sheetTimer.findUniqueOrThrow({ where: { id: a } })).externalCostObjectId;
    const { kortIdB } = await dag(ATT).delJobb({ sheetId: sid, kortId: k, kl: "11:00", externalCostObjectIdB: ECO1 });
    expect(kortIdB).not.toBe(k);
    expect((await prismaTimer.sheetTimer.findUniqueOrThrow({ where: { id: b } })).externalCostObjectId).toBe(ECO1);
    // Funn 10: linjene blir i kort A og kobles om fra B-raden til A-raden (`radIAFor`).
    expect((await tillegg(tl.id)).sheetTimerId).toBe(a);
    expect((await utlegg(ut.id)).sheetTimerId).toBe(a);
    expect((await tillegg(tl.id)).kortId).toBe(k);
    expect((await utlegg(ut.id)).kortId).toBe(k);
    expect(await eco(tl.id)).toBe(ecoA);
    expect((await utlegg(ut.id)).externalCostObjectId).toBe(ecoA);
    // Neste arv (en annen rad rettes): tillegget og utlegget blir i A med A-radens underprosjekt.
    await dag(ATT).rettRadFelt({ radType: "timer", radId: a, felter: { fraTid: "07:30", tilTid: "11:00", timer: 3.5 } });
    expect(await eco(tl.id)).toBe(ecoA);
    expect((await utlegg(ut.id)).externalCostObjectId).toBe(ecoA);
    expect((await tillegg(tl.id)).kortId).toBe(k);
    expect((await utlegg(ut.id)).sheetTimerId).toBe(a);
  });
});


describe("VAKTTEST 2026-11-28 (Kenneth: Godkjent steg 7 i testpanelet, runde 6+7) — retur 3 runde 6 — flytting av koblet tillegg og utlegg (Kenneths regel)", () => {
  const eco = async (rid: string) => (await tillegg(rid)).externalCostObjectId;
  const timerRad = (rid: string) => prismaTimer.sheetTimer.findUniqueOrThrow({ where: { id: rid } });
  const send = (sid: string) => prismaTimer.dailySheet.update({ where: { id: sid }, data: { status: "sent" } });
  /** Et kort uten timerad på sedelen: et ukoblet tillegg med eget underprosjekt. */
  async function kortUtenTimerad(sid: string): Promise<string> {
    const t = await prismaTimer.sheetTillegg.create({
      data: { sheetId: sid, projectId: P1, tilleggId: TILLEGG, antall: 1, externalCostObjectId: ECO1 },
    });
    await dag().oppdaterTilleggRad({ id: t.id, antall: 1 }); // fyller kort-id
    return (await tillegg(t.id)).kortId!;
  }

  it("punkt 1: koblet tillegg bytter underprosjekt → timeraden flyttes, og alt koblet til den følger", async () => {
    const sid = await nySedel();
    const a = await raArbeid(sid);
    const tl = await nyttTillegg(sid, a);
    const tl2 = await nyttTillegg(sid, a);
    const ut = await nyttUtlegg(sid, a);
    await send(sid);
    await dag(ATT).flyttTimerRadEco({ timerRadId: tl.id, radType: "tillegg", externalCostObjectId: ECO1 });
    expect((await timerRad(a)).externalCostObjectId).toBe(ECO1);
    expect(await eco(tl.id)).toBe(ECO1);
    expect(await eco(tl2.id)).toBe(ECO1);
    expect((await utlegg(ut.id)).externalCostObjectId).toBe(ECO1);
    expect((await tillegg(tl.id)).sheetTimerId).toBe(a);
    // Neste arv angrer ingenting.
    await dag(ATT).rettRadFelt({ radType: "timer", radId: a, felter: { fraTid: "07:30", tilTid: "11:00", timer: 3.5 } });
    expect(await eco(tl.id)).toBe(ECO1);
    expect((await tillegg(tl.id)).kortId).toBe((await timerRad(a)).kortId);
  });

  it("punkt 1-vakt: timeraden er attestert → avvist, ingenting endret", async () => {
    const sid = await nySedel();
    const a = await raArbeid(sid);
    const tl = await nyttTillegg(sid, a);
    await send(sid);
    await prismaTimer.sheetTimer.update({ where: { id: a }, data: { attestertStatus: "attestert" } });
    await expect(
      dag(ATT).flyttTimerRadEco({ timerRadId: tl.id, radType: "tillegg", externalCostObjectId: ECO1 }),
    ).rejects.toMatchObject({ code: "PRECONDITION_FAILED", message: expect.stringContaining("Tillegget følger timeraden") });
    expect((await timerRad(a)).externalCostObjectId).toBeNull();
    expect(await eco(tl.id)).toBeNull();
  });

  it("punkt 1-retting: rettRadFelt med underprosjekt på koblet tillegg avvises; antall alene går", async () => {
    const sid = await nySedel();
    const a = await raArbeid(sid);
    const tl = await nyttTillegg(sid, a);
    await send(sid);
    await expect(
      dag(ATT).rettRadFelt({ radType: "tillegg", radId: tl.id, felter: { externalCostObjectId: ECO1 } }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST", message: "Underprosjektet følger timeraden. Flytt timeraden." });
    expect(await eco(tl.id)).toBeNull();
    await dag(ATT).rettRadFelt({ radType: "tillegg", radId: tl.id, felter: { antall: 2 } });
  });

  it("punkt 2-arbeider: ny timerad i vinduet → ny rads underprosjekt og kort, gammel kobling borte", async () => {
    const sid = await nySedel();
    const a = await raArbeid(sid, { fra: "07:00", til: "11:00" });
    const b = await raArbeid(sid, { fra: "11:00", til: "15:00", eco: ECO1 });
    const tl = await nyttTillegg(sid, a);
    await dag().oppdaterTilleggRad({ id: tl.id, sheetTimerId: b });
    const etter = await tillegg(tl.id);
    expect(etter.sheetTimerId).toBe(b);
    expect(etter.externalCostObjectId).toBe(ECO1);
    expect(etter.kortId).toBe((await timerRad(b)).kortId);
  });

  it("punkt 2-attestant: koblet tillegg eller utlegg til kort uten timerad → avvist, koblingen står", async () => {
    const sid = await nySedel();
    const a = await raArbeid(sid);
    const tl = await nyttTillegg(sid, a);
    const ut = await nyttUtlegg(sid, a);
    const tom = await kortUtenTimerad(sid);
    await send(sid);
    await expect(
      dag(ATT).flyttLinjeTilKort({ sheetId: sid, radType: "tillegg", radId: tl.id, tilKortId: tom }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST", message: "Kortet har ingen timerad å knytte tillegget til." });
    await expect(
      dag(ATT).flyttLinjeTilKort({ sheetId: sid, radType: "utlegg", radId: ut.id, tilKortId: tom }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST", message: "Kortet har ingen timerad å knytte utlegget til." });
    expect((await tillegg(tl.id)).sheetTimerId).toBe(a);
    expect((await utlegg(ut.id)).sheetTimerId).toBe(a);
    expect(await eco(tl.id)).toBeNull();
  });

  it("punkt 3: ukoblet tillegg får eget underprosjekt som før og kan flyttes til kort uten timerad", async () => {
    const sid = await nySedel();
    await raArbeid(sid);
    const t = await prismaTimer.sheetTillegg.create({ data: { sheetId: sid, projectId: P1, tilleggId: TILLEGG, antall: 1 } });
    await dag().oppdaterTilleggRad({ id: t.id, antall: 1 });
    const t2 = await prismaTimer.sheetTillegg.create({ data: { sheetId: sid, projectId: P1, tilleggId: TILLEGG, antall: 1 } });
    await dag().oppdaterTilleggRad({ id: t2.id, antall: 1 });
    const tom = await kortUtenTimerad(sid);
    await send(sid);
    await dag(ATT).flyttTimerRadEco({ timerRadId: t.id, radType: "tillegg", externalCostObjectId: ECO1 });
    expect(await eco(t.id)).toBe(ECO1);
    expect((await tillegg(t.id)).sheetTimerId).toBeNull();
    await dag(ATT).flyttLinjeTilKort({ sheetId: sid, radType: "tillegg", radId: t2.id, tilKortId: tom });
    expect((await tillegg(t2.id)).kortId).toBe(tom);
    expect((await tillegg(t2.id)).sheetTimerId).toBeNull();
  });
});

describe("VAKTTEST 2026-11-28 (Kenneth: «Andre trenger prosjekt og timerad») — vedtak punkt 10, leveranse A", () => {
  const krev = (sheetId: string, f: { sheetTimerId?: string | null; fraDagskort?: boolean } = {}) =>
    dag().tilfoyTilleggRad({ sheetId, projectId: P1, tilleggId: TILLEGG_KREV, antall: 2, ...f });

  // Omskrevet med hjemmel (Kenneth 2026-12-06: «kost -> ingen timerad -> skal ikke være lov»,
  // «Hvert tillegg står på en timerad»): typen uten valg krever også timerad i dagskortet.
  it("forvalget er «prosjekt»: en type uten valg krever også timerad i dagskortet (2026-12-06)", async () => {
    expect((await prismaTimer.tillegg.findUniqueOrThrow({ where: { id: TILLEGG } })).prosjektkrav).toBe("prosjekt");
    const sid = await nySedel();
    const t = await raArbeid(sid);
    await expect(
      dag().tilfoyTilleggRad({ sheetId: sid, projectId: P1, tilleggId: TILLEGG, antall: 1, fraDagskort: true }),
    ).rejects.toMatchObject(avvistUtenTimerad);
    const tl = await dag().tilfoyTilleggRad({ sheetId: sid, projectId: P1, tilleggId: TILLEGG, antall: 1, fraDagskort: true, sheetTimerId: t });
    expect((await tillegg(tl.id)).sheetTimerId).toBe(t);
  });

  it("«Prosjekt og timerad» fra dagskortets vindu: uten timerad avvises, med timerad lagres", async () => {
    const sid = await nySedel();
    const t = await raArbeid(sid);
    await expect(krev(sid, { fraDagskort: true })).rejects.toMatchObject(avvist);
    await expect(krev(sid, { fraDagskort: true, sheetTimerId: null })).rejects.toMatchObject(avvist);
    const tl = await krev(sid, { fraDagskort: true, sheetTimerId: t });
    expect((await tillegg(tl.id)).sheetTimerId).toBe(t);
  });

  // Omskrevet med hjemmel (Kenneth 2026-12-06: «Hvert tillegg står på en timerad»): i dagskort-firma
  // avvises tillegget også uten flagget (eldre klient); prosjektkort-firma lagrer som før.
  it("uten flagget: dagskort-firma avviser uten timerad (2026-12-06); prosjektkort-firma lagrer som før", async () => {
    const sid = await nySedel();
    await raArbeid(sid);
    await expect(krev(sid)).rejects.toMatchObject(avvistUtenTimerad);
    await settModus("prosjektkort");
    try {
      const tl = await krev(sid);
      expect((await tillegg(tl.id)).sheetTimerId).toBeNull();
    } finally {
      await settModus("dagskort");
    }
  });

  it("oppdater fra dagskortets vindu: koble fra eller bytte til typen uten timerad avvises; raden står", async () => {
    const sid = await nySedel();
    const t = await raArbeid(sid);
    const tl = await krev(sid, { fraDagskort: true, sheetTimerId: t });
    await expect(dag().oppdaterTilleggRad({ id: tl.id, sheetTimerId: null, fraDagskort: true })).rejects.toMatchObject(avvist);
    expect((await tillegg(tl.id)).sheetTimerId).toBe(t);
    // Antall alene: lagret kobling oppfyller kravet.
    await dag().oppdaterTilleggRad({ id: tl.id, antall: 3, fraDagskort: true });
    expect(Number((await tillegg(tl.id)).antall)).toBe(3);
    // Eldre tillegg uten timerad (før 2026-12-06) byttes til typen som krever timerad → avvist.
    const vanlig = await eldreTillegg(sid);
    await expect(
      dag().oppdaterTilleggRad({ id: vanlig.id, tilleggId: TILLEGG_KREV, fraDagskort: true }),
    ).rejects.toMatchObject(avvist);
    expect((await tillegg(vanlig.id)).tilleggId).toBe(TILLEGG);
  });
});

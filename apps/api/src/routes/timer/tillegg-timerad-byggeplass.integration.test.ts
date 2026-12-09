import { randomUUID } from "node:crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@sitedoc/db";
import { prismaTimer } from "@sitedoc/db-timer";
import { prismaMaskin } from "@sitedoc/db-maskin";
import { prismaVarelager } from "@sitedoc/db-varelager";
import { sisteTimerad } from "@sitedoc/shared";
import { dagsseddelRouter } from "./dagsseddel";

/**
 * Vedtak-timer-web.md § Dagskort-modus punkt 10, V2 (Kenneth 2026-11-29: «dersom timeraden er på
 * feil prosjekt, må den flyttes og smusstillegg arver flyttingen»; orkestrator: «For «Prosjekt og
 * timerad» følger tillegget timeraden helt, også ved senere flytting i alle stier»). Mot EKTE
 * Postgres (lokal sandkasse, aldri test/prod).
 *
 * Et tillegg av typen «Prosjekt og timerad» koblet til en timerad står på timeradens byggeplass:
 * ved føring, ved endring og når timeraden flyttes (eier, attestant, prosjektbytte, «Del opp»,
 * syncBatch). `flyttJobb` er prosjektkort-modus (urørt). «Prosjekt»-typen er uendret. Attestert tillegg står (S5).
 *
 * All data lages her med faste id-er (prefiks c0d1e5f9) og ryddes i afterAll.
 */

const id = (n: string) => `c0d1e5f9-0000-4000-8000-0000000000${n}`;
const ORG = id("01");
const ARB = id("03");
const ATT = id("04");
const P1 = id("11");
const P2 = id("12");
const B1 = id("21"); // i P1
const B2 = id("22"); // i P1
const B3 = id("23"); // i P2
const ORD = id("41");
const REISE = id("42");
const AKT = id("43");
const T_PROSJEKT = id("44"); // «Prosjekt»
const T_KREV = id("46"); // «Prosjekt og timerad»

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

async function raArbeid(sheetId: string, f: { fra?: string; til?: string; timer?: number; bp?: string | null } = {}) {
  const r = await prismaTimer.sheetTimer.create({
    data: {
      sheetId, projectId: P1, lonnsartId: ORD, aktivitetId: AKT,
      fraTid: f.fra ?? "07:00", tilTid: f.til ?? "11:00", timer: f.timer ?? 4, kortId: randomUUID(),
      attestertStatus: "pending", byggeplassId: f.bp === undefined ? B1 : f.bp,
    },
  });
  return r.id;
}

const tillegg = (rid: string) => prismaTimer.sheetTillegg.findUniqueOrThrow({ where: { id: rid } });
const timerad = (rid: string) => prismaTimer.sheetTimer.findUniqueOrThrow({ where: { id: rid } });
/** Fra dagskortets vindu. Klienten sender B2 — serveren skal lagre timeradens for «Prosjekt og timerad». */
const nytt = (sheetId: string, sheetTimerId: string | null, tilleggId = T_KREV, byggeplassId: string | null = B2) =>
  dag().tilfoyTilleggRad({ sheetId, projectId: P1, tilleggId, antall: 1, byggeplassId, sheetTimerId, fraDagskort: true });
const send = (sid: string) => prismaTimer.dailySheet.update({ where: { id: sid }, data: { status: "sent" } });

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
  await prismaTimer.tillegg.deleteMany({ where: { id: { in: [T_PROSJEKT, T_KREV] } } });
  await prisma.activity.deleteMany({ where: { actorUserId: { in: BRUKERE } } });
  await prisma.byggeplass.deleteMany({ where: { id: { in: [B1, B2, B3] } } });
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
      { id: ARB, email: "v2-arbeider@sitedoc.test", name: "Ola", role: "user" },
      { id: ATT, email: "v2-attestant@sitedoc.test", name: "Attestant", role: "user" },
    ],
  });
  await prisma.organization.create({ data: { id: ORG, name: "v2-firma" } });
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
      { id: P1, projectNumber: "V2-1", name: "v2 P1", primaryOrganizationId: ORG },
      { id: P2, projectNumber: "V2-2", name: "v2 P2", primaryOrganizationId: ORG },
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
  await prisma.byggeplass.createMany({
    data: [
      { id: B1, projectId: P1, name: "Meistervik" },
      { id: B2, projectId: P1, name: "Narvik" },
      { id: B3, projectId: P2, name: "Tromsø" },
    ],
  });
  await prismaTimer.lonnsart.createMany({
    data: [
      { id: ORD, organizationId: ORG, type: "ordinaer", navn: "Timelønn", erStandardvalg: true, aktiv: true },
      { id: REISE, organizationId: ORG, type: "ordinaer", navn: "Reisetid", aktiv: true },
    ],
  });
  await prismaTimer.aktivitet.create({ data: { id: AKT, organizationId: ORG, navn: "Grunnarbeid" } });
  await prismaTimer.tillegg.create({ data: { id: T_PROSJEKT, organizationId: ORG, navn: "Diett", type: "avhuking" } });
  await prismaTimer.tillegg.create({
    data: { id: T_KREV, organizationId: ORG, navn: "Smusstillegg", type: "avhuking", prosjektkrav: "prosjekt_og_timerad" },
  });
}

beforeAll(async () => {
  await ryddOpp();
  await seed();
});
afterAll(ryddOpp);

describe("V2 — føring: serveren lagrer timeradens byggeplass for «Prosjekt og timerad»", () => {
  it("opprett: timerad på Meistervik, klienten sender Narvik → Meistervik", async () => {
    const sid = await nySedel();
    const a = await raArbeid(sid);
    const tl = await nytt(sid, a);
    expect((await tillegg(tl.id)).byggeplassId).toBe(B1);
  });

  it("opprett: timerad uten byggeplass (= sedelens) → lagres uten (null), ikke klientens", async () => {
    const sid = await nySedel();
    const a = await raArbeid(sid, { bp: null });
    const tl = await nytt(sid, a);
    expect((await tillegg(tl.id)).byggeplassId).toBeNull();
  });

  it("«Prosjekt»-typen er uendret: klientens byggeplass lagres", async () => {
    const sid = await nySedel();
    const a = await raArbeid(sid);
    const tl = await nytt(sid, a, T_PROSJEKT);
    expect((await tillegg(tl.id)).byggeplassId).toBe(B2);
  });

  it("oppdater: klientens byggeplass overstyres; ny timerad gir dens byggeplass", async () => {
    const sid = await nySedel();
    const a = await raArbeid(sid, { fra: "07:00", til: "11:00" });
    const b = await raArbeid(sid, { fra: "11:00", til: "15:00", bp: B2 });
    const tl = await nytt(sid, a);
    await dag().oppdaterTilleggRad({ id: tl.id, byggeplassId: B2, fraDagskort: true });
    expect((await tillegg(tl.id)).byggeplassId).toBe(B1);
    await dag().oppdaterTilleggRad({ id: tl.id, sheetTimerId: b, fraDagskort: true });
    expect((await tillegg(tl.id)).byggeplassId).toBe(B2);
  });

  it("type byttes til «Prosjekt og timerad» på en koblet rad → timeradens byggeplass", async () => {
    const sid = await nySedel();
    const a = await raArbeid(sid);
    const tl = await nytt(sid, a, T_PROSJEKT);
    await dag().oppdaterTilleggRad({ id: tl.id, tilleggId: T_KREV, fraDagskort: true });
    expect((await tillegg(tl.id)).byggeplassId).toBe(B1);
  });
});

describe("V2 — tillegget følger timeraden når den flyttes (alle stier)", () => {
  it("eier flytter timeraden til Narvik (oppdaterTimerRad): «Prosjekt og timerad» følger, «Prosjekt» står", async () => {
    const sid = await nySedel();
    const a = await raArbeid(sid);
    const krev = await nytt(sid, a);
    const pros = await nytt(sid, a, T_PROSJEKT, B1);
    await dag().oppdaterTimerRad({ id: a, fraTid: "07:00", tilTid: "11:00", byggeplassId: B2 });
    expect((await timerad(a)).byggeplassId).toBe(B2);
    expect((await tillegg(krev.id)).byggeplassId).toBe(B2);
    expect((await tillegg(pros.id)).byggeplassId).toBe(B1);
  });

  it("attestant flytter timeraden (rettRadFelt): følger; attestert tillegg står", async () => {
    const sid = await nySedel();
    const a = await raArbeid(sid);
    const tl = await nytt(sid, a);
    const laast = await nytt(sid, a);
    await prismaTimer.sheetTillegg.update({ where: { id: laast.id }, data: { attestertStatus: "attestert" } });
    await send(sid);
    await dag(ATT).rettRadFelt({ radType: "timer", radId: a, felter: { byggeplassId: B2 } });
    expect((await timerad(a)).byggeplassId).toBe(B2);
    expect((await tillegg(tl.id)).byggeplassId).toBe(B2);
    expect((await tillegg(laast.id)).byggeplassId).toBe(B1);
  });

  it("timeraden bytter prosjekt (attestant): tillegget får nytt prosjekt og timeradens byggeplass der", async () => {
    const sid = await nySedel();
    const a = await raArbeid(sid);
    const tl = await nytt(sid, a);
    await send(sid);
    await dag(ATT).rettRadFelt({ radType: "timer", radId: a, felter: { projectId: P2, byggeplassId: B3, externalCostObjectId: null } });
    const etter = await tillegg(tl.id);
    expect(etter.projectId).toBe(P2);
    expect(etter.sheetTimerId).toBe(a);
    expect(etter.byggeplassId).toBe(B3);
  });

  it("«Del opp» (splittRadEier): tillegget står på byggeplassen til delen det havner på", async () => {
    const sid = await nySedel();
    const a = await raArbeid(sid, { fra: "07:00", til: "15:00", timer: 8 });
    const tl = await nytt(sid, a);
    await dag().splittRadEier({
      radType: "timer",
      radId: a,
      nyeRader: [
        { projectId: P1, lonnsartId: ORD, aktivitetId: AKT, fraTid: "07:00", tilTid: "09:00", timer: 2, byggeplassId: B2 },
        { projectId: P1, lonnsartId: ORD, aktivitetId: AKT, fraTid: "09:00", tilTid: "15:00", timer: 6, byggeplassId: B1 },
      ],
    });
    const etter = await tillegg(tl.id);
    expect(etter.sheetTimerId).not.toBeNull();
    const del = await timerad(etter.sheetTimerId!);
    expect(etter.byggeplassId).toBe(del.byggeplassId);
    expect(etter.byggeplassId).toBe(B2); // uten fordeling: første del (Narvik), ikke originalens Meistervik
  });

  it("syncBatch: koblet «Prosjekt og timerad» med annen byggeplass i payload → timeradens", async () => {
    const a = randomUUID();
    const tl = randomUUID();
    const svar = await dag().syncBatch({
      sedler: [{
        clientUuid: randomUUID(), projectId: P1, aktivitetId: AKT, dato: nyDato().toISOString().slice(0, 10),
        status: "draft", pauseMin: 0,
        timer: [{ id: a, projectId: P1, lonnsartId: ORD, aktivitetId: AKT, timer: 4, fraTid: "07:00", tilTid: "11:00", pauseMin: 0, byggeplassId: B1 }],
        tillegg: [{ id: tl, projectId: P1, tilleggId: T_KREV, antall: 1, byggeplassId: B2, sheetTimerId: a }],
        maskiner: [], utlegg: [],
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } as any],
    });
    expect(svar.resultater[0]!.resultat).toBe("ok");
    expect((await tillegg(tl)).byggeplassId).toBe(B1);
  });

  it("ukoblet tillegg av typen (prosjektkort, eldre data) står med egen byggeplass når en timerad flyttes", async () => {
    const sid = await nySedel();
    const a = await raArbeid(sid);
    // Eldre data: fra 2026-12-06 føres intet nytt tillegg uten timerad i dagskort-firma (Kenneth: «kost ->
    // ingen timerad -> skal ikke være lov»), så det ukoblede tillegget legges rett i databasen.
    const tl = await prismaTimer.sheetTillegg.create({ data: { sheetId: sid, projectId: P1, tilleggId: T_KREV, antall: 1, byggeplassId: B2 } });
    await dag().oppdaterTimerRad({ id: a, fraTid: "07:00", tilTid: "11:00", byggeplassId: B2 });
    await dag().oppdaterTimerRad({ id: a, fraTid: "07:00", tilTid: "11:00", byggeplassId: B1 });
    expect((await tillegg(tl.id)).byggeplassId).toBe(B2);
  });
});

describe("VAKTTEST 2026-11-29 (Kenneth: «Ikke rør prosjektkort registreringen») — prosjektkort-modus", () => {
  it("typen «Prosjekt og timerad» uten kobling: kortets byggeplass lagres som før", async () => {
    await prisma.organizationSetting.update({ where: { organizationId: ORG }, data: { timerRegistreringsmodus: "prosjektkort" } });
    try {
      const sid = await nySedel();
      await raArbeid(sid);
      const tl = await dag().tilfoyTilleggRad({ sheetId: sid, projectId: P1, tilleggId: T_KREV, antall: 1, byggeplassId: B2 });
      const lagret = await tillegg(tl.id);
      expect(lagret.byggeplassId).toBe(B2);
      expect(lagret.sheetTimerId).toBeNull();
    } finally {
      await prisma.organizationSetting.update({ where: { organizationId: ORG }, data: { timerRegistreringsmodus: "dagskort" } });
    }
  });
});

describe("MÅLING V1 (c) — attestantens retting og forvalget «sist opprettet»", () => {
  /** Velgerens rader slik dagskortet får dem (prosjektets, ikke erstattet) → forvalget. */
  async function forvalg(sid: string) {
    const rader = await prismaTimer.sheetTimer.findMany({ where: { sheetId: sid, projectId: P1, attestertStatus: { not: "erstattet" } } });
    return sisteTimerad(rader);
  }
  async function dagMedMorgenFortSist() {
    const sid = await nySedel();
    const etter = await raArbeid(sid, { fra: "11:00", til: "15:00" }); // ført først
    await new Promise((r) => setTimeout(r, 15));
    const morgen = await raArbeid(sid, { fra: "07:00", til: "11:00" }); // ført sist
    await send(sid);
    return { sid, etter, morgen };
  }
  const rad = (id: string | undefined, fraTid: string, tilTid: string, timer: number) =>
    ({ originalId: id ?? null, projectId: P1, lonnsartId: ORD, aktivitetId: AKT, fraTid, tilTid, timer, pauseMin: 0 });

  it("rettRadFelt beholder id og createdAt → forvalget er uendret (morgenraden ført sist)", async () => {
    const { sid, etter, morgen } = await dagMedMorgenFortSist();
    const foer = await timerad(etter);
    expect((await forvalg(sid))?.id).toBe(morgen);
    await dag(ATT).rettRadFelt({ radType: "timer", radId: etter, felter: { fraTid: "11:30", tilTid: "15:00", timer: 3.5 } });
    const etterpaa = await timerad(etter);
    expect(etterpaa.fraTid).toBe("11:30");
    expect(etterpaa.createdAt.getTime()).toBe(foer.createdAt.getTime());
    expect(await prismaTimer.sheetTimer.count({ where: { sheetId: sid } })).toBe(2);
    expect((await forvalg(sid))?.id).toBe(morgen);
  });

  it("redigerSedelRader med endret rad: oppdateres på stedet (samme id, samme createdAt) → forvalget er uendret", async () => {
    const { sid, etter, morgen } = await dagMedMorgenFortSist();
    const foer = await timerad(etter);
    await dag(ATT).redigerSedelRader({
      sheetId: sid,
      nyeRader: { timer: [rad(morgen, "07:00", "11:00", 4), rad(etter, "11:30", "15:00", 3.5)], tillegg: [], maskin: [] },
    });
    const alle = await prismaTimer.sheetTimer.findMany({ where: { sheetId: sid } });
    expect(alle.map((r) => r.id).sort()).toEqual([etter, morgen].sort());
    expect(alle.every((r) => r.attestertStatus !== "erstattet")).toBe(true);
    expect((await timerad(etter)).createdAt.getTime()).toBe(foer.createdAt.getTime());
    expect((await forvalg(sid))?.id).toBe(morgen);
  });

  it("redigerSedelRader som deler en rad: den nye delen får ny id og blir «sist opprettet» → forvalget flytter dit", async () => {
    const { sid, etter, morgen } = await dagMedMorgenFortSist();
    await dag(ATT).redigerSedelRader({
      sheetId: sid,
      nyeRader: {
        timer: [rad(morgen, "07:00", "11:00", 4), rad(etter, "11:00", "13:00", 2), rad(etter, "13:00", "15:00", 2)],
        tillegg: [],
        maskin: [],
      },
    });
    const ny = (await prismaTimer.sheetTimer.findMany({ where: { sheetId: sid } })).find((r) => r.id !== etter && r.id !== morgen);
    expect(ny?.fraTid).toBe("13:00");
    expect(ny?.parentRadId).toBe(etter);
    expect((await forvalg(sid))?.id).toBe(ny?.id);
  });
});

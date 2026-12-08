import { randomUUID } from "node:crypto";
import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { prisma } from "@sitedoc/db";
import { prismaTimer } from "@sitedoc/db-timer";
import { prismaMaskin } from "@sitedoc/db-maskin";
import { prismaVarelager } from "@sitedoc/db-varelager";
import { dagsseddelRouter } from "./dagsseddel";

/**
 * O20 (vedtak-timer-web.md § Reisevinduet pkt 26): «Flytt jobbens start/slutt» — `tilfoyTimerRad`
 * med `flyttRad` flytter kanten av jobben i samme kort og lagrer reisen i én transaksjon.
 * Mot EKTE Postgres (lokal sandkasse). Data med faste id-er (prefiks 01e20200) ryddes i afterAll.
 */

const id = (n: string) => `01e20200-0000-4000-8000-0000000000${n}`;
const ORG = id("01");
const ORG2 = id("03");
const USER = id("02");
const ANNEN = id("04");
const P1 = id("11");
const B1 = id("21");
const KONTOR = id("31");
const ORD = id("41");
const REISE = id("42");
const AKT = id("43");
const OT = id("44");
const PI = id("12"); // RETUR 1 runde 2: «Internt arbeid»
const KONTOR2 = id("32"); // RETUR 1 runde 2: Kontor Tromsø (fast)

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
const dag = (u = USER) => dagsseddelRouter.createCaller(ctx(u));

async function ryddSedler() {
  const sedler = await prismaTimer.dailySheet.findMany({ where: { userId: { in: [USER, ANNEN] } }, select: { id: true } });
  const sids = sedler.map((s) => s.id);
  if (sids.length > 0) {
    for (const t of ["sheet_timer_forslag", "sheet_rad_historikk", "sheet_machines", "sheet_tillegg", "sheet_utlegg", "sheet_timer"]) {
      await prismaTimer.$executeRawUnsafe(`DELETE FROM "timer"."${t}" WHERE sheet_id = ANY($1::text[])`, sids);
    }
    await prismaTimer.dailySheet.deleteMany({ where: { id: { in: sids } } });
  }
}

async function ryddOpp() {
  await ryddSedler();
  await prismaTimer.lonnsart.deleteMany({ where: { id: { in: [ORD, REISE, OT] } } });
  await prismaTimer.aktivitet.deleteMany({ where: { id: AKT } });
  await prisma.activity.deleteMany({ where: { actorUserId: { in: [USER, ANNEN] } } });
  await prisma.oppmotested.deleteMany({ where: { id: { in: [KONTOR, KONTOR2] } } });
  await prisma.byggeplass.deleteMany({ where: { id: B1 } });
  await prisma.projectModule.deleteMany({ where: { projectId: { in: [P1, PI] } } });
  await prisma.projectMember.deleteMany({ where: { projectId: { in: [P1, PI] } } });
  await prisma.project.deleteMany({ where: { id: { in: [P1, PI] } } });
  await prisma.organizationSetting.deleteMany({ where: { organizationId: { in: [ORG, ORG2] } } });
  await prisma.organizationModule.deleteMany({ where: { organizationId: { in: [ORG, ORG2] } } });
  await prisma.organizationMember.deleteMany({ where: { organizationId: { in: [ORG, ORG2] } } });
  await prisma.organization.deleteMany({ where: { id: { in: [ORG, ORG2] } } });
  await prisma.user.deleteMany({ where: { id: { in: [USER, ANNEN] } } });
}

async function seed() {
  await prisma.user.create({ data: { id: USER, email: "o20-flytt@sitedoc.test", name: "Arbeider O20", role: "user" } });
  await prisma.user.create({ data: { id: ANNEN, email: "o20-annen@sitedoc.test", name: "Annen O20", role: "user" } });
  await prisma.organization.create({ data: { id: ORG, name: "O20-firma" } });
  await prisma.organization.create({ data: { id: ORG2, name: "O20-annet-firma" } });
  for (const [u, o] of [[USER, ORG], [ANNEN, ORG], [USER, ORG2]] as const) {
    await prisma.organizationMember.create({ data: { userId: u, organizationId: o, status: "aktiv" } });
  }
  for (const o of [ORG, ORG2]) {
    await prisma.organizationModule.create({ data: { organizationId: o, moduleSlug: "timer", status: "aktiv" } });
  }
  await prisma.organizationSetting.create({ data: { organizationId: ORG, timerRegistreringsmodus: "prosjektkort", reiseLonnsartId: REISE, dagsnorm: 7.5, standardPauseMin: 30, standardPauseEtterTimer: 4 } });
  await prisma.project.create({ data: { id: P1, projectNumber: "O20-1", name: "O20 Instinniforbotn", primaryOrganizationId: ORG } });
  await prisma.projectMember.create({ data: { userId: USER, projectId: P1, role: "member" } });
  await prisma.projectModule.create({ data: { projectId: P1, moduleSlug: "timer", organizationId: ORG, status: "aktiv" } });
  await prisma.byggeplass.create({ data: { id: B1, projectId: P1, name: "O20 B1" } });
  await prisma.oppmotested.create({ data: { id: KONTOR, organizationId: ORG, navn: "Kontor Narvik", lat: 68.43, lng: 17.43 } });
  await prisma.oppmotested.create({ data: { id: KONTOR2, organizationId: ORG, navn: "Kontor Tromsø", lat: 69.65, lng: 18.96 } });
  await prisma.project.create({ data: { id: PI, projectNumber: "O20-INT", name: "Internt arbeid", type: "internt", primaryOrganizationId: ORG } });
  await prisma.projectMember.create({ data: { userId: USER, projectId: PI, role: "member" } });
  await prisma.projectModule.create({ data: { projectId: PI, moduleSlug: "timer", organizationId: ORG, status: "aktiv" } });
  await prismaTimer.lonnsart.create({
    data: { id: ORD, organizationId: ORG, type: "ordinaer", navn: "Timelønn", erStandardvalg: true, aktiv: true },
  });
  await prismaTimer.lonnsart.create({
    data: { id: REISE, organizationId: ORG, type: "ordinaer", navn: "Reisetid", erStandardvalg: false, aktiv: true },
  });
  await prismaTimer.lonnsart.create({
    data: { id: OT, organizationId: ORG, type: "ordinaer", navn: "Overtid 50 %", aktiv: true, overtidsnivaa: 50, rekkefolge: 2 },
  });
  await prismaTimer.aktivitet.create({ data: { id: AKT, organizationId: ORG, navn: "Anleggsarbeid" } });
}

async function lagSedel(dato: string, opts: { status?: string; org?: string; userId?: string } = {}) {
  const sid = randomUUID();
  await prismaTimer.dailySheet.create({
    data: {
      id: sid,
      clientUuid: sid,
      organizationId: opts.org ?? ORG,
      userId: opts.userId ?? USER,
      registrertAvUserId: opts.userId ?? USER,
      aktivitetId: AKT,
      dato: new Date(dato),
      status: opts.status ?? "draft",
    },
  });
  return sid;
}

const regel = { enhet: "minutter", terskelMin: 30, terskelM: null, underType: "arbeidstid", overType: "reisetid", kategori: "reisetid", grensepunktTreff: false };

/** Jobben 07:00–17:30 med 30 min pause = 10,0 t (én arbeidsrad), og kort-id-en den fikk. */
async function lagJobb(sid: string, fraTid = "07:00", tilTid = "17:30", timer = 10, pauseMin = 30) {
  const r = await dag().tilfoyTimerRad({
    sheetId: sid, projectId: P1, byggeplassId: B1, lonnsartId: ORD, aktivitetId: AKT,
    timer, fraTid, tilTid, pauseMin,
  });
  const lagret = await prismaTimer.sheetTimer.findUniqueOrThrow({ where: { id: r.id } });
  return { id: r.id, kortId: lagret.kortId as string };
}

const reise = (sid: string, kortId: string, over: Record<string, unknown> = {}) => ({
  sheetId: sid,
  projectId: P1,
  byggeplassId: B1,
  lonnsartId: REISE,
  aktivitetId: AKT,
  timer: 50 / 60,
  fraTid: "07:00",
  tilTid: "07:50",
  pauseMin: 0,
  kortId,
  reiseIKort: true,
  reiseKilde: "manuell" as const,
  reiseRetning: "ut" as const,
  reiseOppmotestedId: KONTOR,
  reiseKjoretidMin: 50,
  reiseAvstandM: 45000,
  reiseRegel: regel,
  ...over,
});

async function rader(sid: string) {
  return prismaTimer.sheetTimer.findMany({ where: { sheetId: sid }, orderBy: { fraTid: "asc" } });
}

describe("O20 — tilfoyTimerRad med flyttRad", () => {
  beforeAll(async () => {
    await ryddOpp();
    await seed();
  });
  afterAll(async () => {
    await ryddOpp();
  });
  beforeEach(async () => {
    await ryddSedler();
  });

  it("negativkontroll: Til-reise 07:00–07:50 uten flyttRad avvises som i dag (overlapp)", async () => {
    const sid = await lagSedel("2026-11-24");
    const jobb = await lagJobb(sid);
    await expect(dag().tilfoyTimerRad(reise(sid, jobb.kortId))).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(await rader(sid)).toHaveLength(1);
  });

  it("Til-reise 07:00–07:50: jobben blir 07:50–17:30 (9,17 t, pausen står) og reisen lagres i kortet", async () => {
    const sid = await lagSedel("2026-11-24");
    const jobb = await lagJobb(sid);
    const ny = await dag().tilfoyTimerRad(reise(sid, jobb.kortId, { flyttRad: { radId: jobb.id, nyFra: "07:50" } }));
    const [r, j] = await rader(sid);
    expect(r).toMatchObject({ id: ny.id, fraTid: "07:00", tilTid: "07:50", erReise: true, kortId: jobb.kortId });
    expect(j).toMatchObject({ id: jobb.id, fraTid: "07:50", tilTid: "17:30", pauseMin: 30 });
    expect(Number(j!.timer)).toBeCloseTo(9.17, 2);
  });

  // Kenneth 2026-12-08 (reise under terskel): «Reisen blir en egen rad med merket «Reise», men føres
  // som arbeidstid» — «07:00–07:04, arbeid 07:04–15:00 … alt inne i rammen». Arbeidstid-reisen
  // (erReise false + arbeidReiseRetning) flytter jobbens kant som reisetid gjør (O20).
  const arbeidstidReise = (sid: string, kortId: string, over: Record<string, unknown> = {}) => ({
    sheetId: sid,
    projectId: P1,
    byggeplassId: B1,
    lonnsartId: ORD,
    aktivitetId: AKT,
    erReise: false,
    arbeidReiseRetning: "ut" as const,
    timer: 4 / 60,
    fraTid: "07:00",
    tilTid: "07:04",
    pauseMin: 0,
    kortId,
    ...over,
  });

  it("arbeidstid-reise 07:00–07:04 (Til): jobben blir 07:04–17:30, raden bærer merket «ut»", async () => {
    const sid = await lagSedel("2026-11-24");
    const jobb = await lagJobb(sid);
    const ny = await dag().tilfoyTimerRad(arbeidstidReise(sid, jobb.kortId, { flyttRad: { radId: jobb.id, nyFra: "07:04" } }));
    const [r, j] = await rader(sid);
    expect(r).toMatchObject({ id: ny.id, fraTid: "07:00", tilTid: "07:04", erReise: false, arbeidReiseRetning: "ut", kortId: jobb.kortId });
    expect(j).toMatchObject({ id: jobb.id, fraTid: "07:04", tilTid: "17:30", pauseMin: 30 });
  });

  it("arbeidstid-reise 17:26–17:30 (Fra): jobbens slutt flyttes til 17:26", async () => {
    const sid = await lagSedel("2026-11-24");
    const jobb = await lagJobb(sid);
    await dag().tilfoyTimerRad(
      arbeidstidReise(sid, jobb.kortId, { fraTid: "17:26", tilTid: "17:30", arbeidReiseRetning: "retur", flyttRad: { radId: jobb.id, nyTil: "17:26" } }),
    );
    const j = await prismaTimer.sheetTimer.findUniqueOrThrow({ where: { id: jobb.id } });
    expect(j).toMatchObject({ fraTid: "07:00", tilTid: "17:26" });
  });

  it("negativkontroll: arbeidsrad uten reisemerke flytter aldri jobben", async () => {
    const sid = await lagSedel("2026-11-24");
    const jobb = await lagJobb(sid);
    await expect(
      dag().tilfoyTimerRad(arbeidstidReise(sid, jobb.kortId, { arbeidReiseRetning: null, flyttRad: { radId: jobb.id, nyFra: "07:04" } })),
    ).rejects.toThrow(/reise ført i jobbens kort/);
    expect(await rader(sid)).toHaveLength(1);
  });

  it("negativkontroll: arbeidstid-reise «ut» kan ikke flytte jobbens slutt", async () => {
    const sid = await lagSedel("2026-11-24");
    const jobb = await lagJobb(sid);
    await expect(
      dag().tilfoyTimerRad(
        arbeidstidReise(sid, jobb.kortId, { fraTid: "17:26", tilTid: "17:30", flyttRad: { radId: jobb.id, nyTil: "17:26" } }),
      ),
    ).rejects.toThrow(/jobbens start eller slutt/);
  });

  it("Fra-reise 17:00–17:40: jobbens slutt flyttes til 17:00", async () => {
    const sid = await lagSedel("2026-11-24");
    const jobb = await lagJobb(sid);
    await dag().tilfoyTimerRad(
      reise(sid, jobb.kortId, { fraTid: "17:00", tilTid: "17:40", timer: 40 / 60, reiseRetning: "retur", flyttRad: { radId: jobb.id, nyTil: "17:00" } }),
    );
    const j = await prismaTimer.sheetTimer.findUniqueOrThrow({ where: { id: jobb.id } });
    expect(j).toMatchObject({ fraTid: "07:00", tilTid: "17:00" });
    expect(Number(j.timer)).toBeCloseTo(9.5, 2);
    expect(await rader(sid)).toHaveLength(2);
  });

  it("avviser flytting som ikke er en kant: reise midt i jobben, feil tid og feil kant", async () => {
    const sid = await lagSedel("2026-11-24");
    const jobb = await lagJobb(sid);
    await expect(
      dag().tilfoyTimerRad(reise(sid, jobb.kortId, { fraTid: "10:00", tilTid: "10:30", timer: 0.5, flyttRad: { radId: jobb.id, nyFra: "10:30" } })),
    ).rejects.toThrow(/jobbens start eller slutt/);
    await expect(dag().tilfoyTimerRad(reise(sid, jobb.kortId, { flyttRad: { radId: jobb.id, nyFra: "08:00" } }))).rejects.toThrow(
      /jobbens start eller slutt/,
    );
    await expect(dag().tilfoyTimerRad(reise(sid, jobb.kortId, { flyttRad: { radId: jobb.id, nyTil: "07:50" } }))).rejects.toThrow(
      /jobbens start eller slutt/,
    );
    const j = await prismaTimer.sheetTimer.findUniqueOrThrow({ where: { id: jobb.id } });
    expect(j).toMatchObject({ fraTid: "07:00", tilTid: "17:30" });
    expect(await rader(sid)).toHaveLength(1);
  });

  it("avviser flytting som gir 0 minutter", async () => {
    const sid = await lagSedel("2026-11-24");
    const jobb = await lagJobb(sid, "07:00", "07:50", 50 / 60, 0);
    await expect(
      dag().tilfoyTimerRad(reise(sid, jobb.kortId, { flyttRad: { radId: jobb.id, nyFra: "07:50" } })),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(await rader(sid)).toHaveLength(1);
  });

  it("avviser flytting uten reiseIKort, og uten nøyaktig én av nyFra/nyTil (Zod)", async () => {
    const sid = await lagSedel("2026-11-24");
    const jobb = await lagJobb(sid);
    await expect(
      dag().tilfoyTimerRad(reise(sid, jobb.kortId, { reiseIKort: undefined, flyttRad: { radId: jobb.id, nyFra: "07:50" } })),
    ).rejects.toThrow(/reise ført i jobbens kort/);
    await expect(
      dag().tilfoyTimerRad(reise(sid, jobb.kortId, { flyttRad: { radId: jobb.id, nyFra: "07:50", nyTil: "17:00" } })),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(await rader(sid)).toHaveLength(1);
  });

  it("transaksjonen ruller tilbake når reisen avvises (maskin over jobbens arbeid etter flyttingen)", async () => {
    const sid = await lagSedel("2026-11-24");
    const jobb = await lagJobb(sid);
    // Maskin 10 t på jobben: etter flyttingen (9,17 t) er maskinen over arbeidet → w9 avviser i transaksjonen.
    await prismaTimer.sheetMachine.create({
      data: { sheetId: sid, sheetTimerId: jobb.id, vehicleId: randomUUID(), projectId: P1, byggeplassId: B1, timer: 10, kortId: jobb.kortId },
    });
    await expect(dag().tilfoyTimerRad(reise(sid, jobb.kortId, { flyttRad: { radId: jobb.id, nyFra: "07:50" } }))).rejects.toThrow();
    const j = await prismaTimer.sheetTimer.findUniqueOrThrow({ where: { id: jobb.id } });
    expect(j).toMatchObject({ fraTid: "07:00", tilTid: "17:30" });
    expect(Number(j.timer)).toBe(10);
    expect(await rader(sid)).toHaveLength(1);
  });

  it("regresjon: overlapp med et annet kort sperrer fortsatt, jobben står", async () => {
    const sid = await lagSedel("2026-11-24");
    const jobb = await lagJobb(sid);
    // Jobben starter 07:10; en annen jobb (eget kort) 06:00–07:10 som reisen også overlapper.
    await prismaTimer.sheetTimer.update({ where: { id: jobb.id }, data: { fraTid: "07:10", timer: 10 - 10 / 60 } });
    await prismaTimer.sheetTimer.create({
      data: {
        sheetId: sid, projectId: P1, lonnsartId: ORD, aktivitetId: AKT, timer: 1 + 10 / 60, fraTid: "06:00", tilTid: "07:10",
        erReise: false, kortId: randomUUID(),
      },
    });
    await expect(
      dag().tilfoyTimerRad(reise(sid, jobb.kortId, { flyttRad: { radId: jobb.id, nyFra: "07:50" } })),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect((await prismaTimer.sheetTimer.findUniqueOrThrow({ where: { id: jobb.id } })).fraTid).toBe("07:10");
  });

  it("en annen brukers sedel → FORBIDDEN, ingenting flyttet", async () => {
    const sid = await lagSedel("2026-11-24");
    const jobb = await lagJobb(sid);
    await expect(
      dag(ANNEN).tilfoyTimerRad(reise(sid, jobb.kortId, { flyttRad: { radId: jobb.id, nyFra: "07:50" } })),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect((await prismaTimer.sheetTimer.findUniqueOrThrow({ where: { id: jobb.id } })).fraTid).toBe("07:00");
  });

  it("sendt sedel → PRECONDITION_FAILED, ingenting flyttet", async () => {
    const sid = await lagSedel("2026-11-24");
    const jobb = await lagJobb(sid);
    await prismaTimer.dailySheet.update({ where: { id: sid }, data: { status: "sent" } });
    await expect(
      dag().tilfoyTimerRad(reise(sid, jobb.kortId, { flyttRad: { radId: jobb.id, nyFra: "07:50" } })),
    ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    expect((await prismaTimer.sheetTimer.findUniqueOrThrow({ where: { id: jobb.id } })).fraTid).toBe("07:00");
  });

  // TILLEGG (Kenneth 2026-11-25 «ja, fordel normaltid og overtid på nytt»): jobb delt i normal +
  // overtid (O5) fordeles på nytt med samme regel som `lagreJobbTid`.
  describe("TILLEGG — O5-jobb (normal + overtid) fordeles på nytt", () => {
    /** Jobben 07:00–17:30 lagret gjennom jobbskjemaet (O5): normal 07:00–15:00 + overtid 15:00–17:30. */
    async function lagO5Jobb(sid: string, fraTid = "07:00", tilTid = "17:30") {
      const min = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
      const j = await lagJobb(sid, fraTid, tilTid, Math.round(((min(tilTid) - min(fraTid) - 30) / 60) * 100) / 100, 30);
      await dag().lagreJobbTid({ sheetId: sid, kortId: j.kortId, fraTid, tilTid, pauseMin: 30, linjer: [{ radId: j.id, lonnsartId: ORD }] });
      return j;
    }
    const arbeid = async (sid: string) =>
      (await rader(sid))
        .filter((r) => !r.erReise)
        .map((r) => ({ fraTid: r.fraTid, tilTid: r.tilTid, timer: Number(r.timer), pauseMin: r.pauseMin, lonnsartId: r.lonnsartId }));

    it("forutsetning: O5 deler 07:00–17:30 i normal 07:00–15:00 (7,5) + overtid 15:00–17:30 (2,5)", async () => {
      const sid = await lagSedel("2026-11-24");
      await lagO5Jobb(sid);
      expect(await arbeid(sid)).toEqual([
        { fraTid: "07:00", tilTid: "15:00", timer: 7.5, pauseMin: 30, lonnsartId: ORD },
        { fraTid: "15:00", tilTid: "17:30", timer: 2.5, pauseMin: 0, lonnsartId: OT },
      ]);
    });

    it("Til 07:00–07:50: normal- og overtidsrader blir lik det O5 gir for 07:50–17:30", async () => {
      const fasit = await lagSedel("2026-11-25");
      await lagO5Jobb(fasit, "07:50", "17:30");
      const forventet = await arbeid(fasit);
      expect(forventet).toHaveLength(2);

      const sid = await lagSedel("2026-11-24");
      const jobb = await lagO5Jobb(sid);
      await dag().tilfoyTimerRad(reise(sid, jobb.kortId, { flyttRad: { radId: jobb.id, nyFra: "07:50" } }));
      expect(await arbeid(sid)).toEqual(forventet);
      expect(forventet[1]).toMatchObject({ fraTid: "15:50", tilTid: "17:30", timer: 1.67, lonnsartId: OT });
      expect((await rader(sid)).filter((r) => r.erReise)).toHaveLength(1);
    });

    it("Fra 17:00–17:40: overtiden tas først — lik det O5 gir for 07:00–17:00", async () => {
      const fasit = await lagSedel("2026-11-25");
      await lagO5Jobb(fasit, "07:00", "17:00");
      const forventet = await arbeid(fasit);

      const sid = await lagSedel("2026-11-24");
      const jobb = await lagO5Jobb(sid);
      const ot = (await rader(sid)).find((r) => r.lonnsartId === OT)!;
      await dag().tilfoyTimerRad(
        reise(sid, jobb.kortId, { fraTid: "17:00", tilTid: "17:40", timer: 40 / 60, reiseRetning: "retur", flyttRad: { radId: ot.id, nyTil: "17:00" } }),
      );
      expect(await arbeid(sid)).toEqual(forventet);
      expect(forventet).toEqual([
        { fraTid: "07:00", tilTid: "15:00", timer: 7.5, pauseMin: 30, lonnsartId: ORD },
        { fraTid: "15:00", tilTid: "17:00", timer: 2, pauseMin: 0, lonnsartId: OT },
      ]);
    });

    it("overtid blir 0 (Til 07:00–09:30): overtidslinja går, som O5 når jobben blir én linje", async () => {
      const fasit = await lagSedel("2026-11-25");
      await lagO5Jobb(fasit, "09:30", "17:30");
      const forventet = await arbeid(fasit);
      expect(forventet).toEqual([{ fraTid: "09:30", tilTid: "17:30", timer: 7.5, pauseMin: 30, lonnsartId: ORD }]);

      const sid = await lagSedel("2026-11-24");
      const jobb = await lagO5Jobb(sid);
      await dag().tilfoyTimerRad(reise(sid, jobb.kortId, { tilTid: "09:30", timer: 2.5, flyttRad: { radId: jobb.id, nyFra: "09:30" } }));
      expect(await arbeid(sid)).toEqual(forventet);
    });

    it("regresjon: jobb med én arbeidsrad flytter bare kanten (ingen overtidslinje lages)", async () => {
      const sid = await lagSedel("2026-11-24");
      const jobb = await lagJobb(sid);
      await dag().tilfoyTimerRad(reise(sid, jobb.kortId, { flyttRad: { radId: jobb.id, nyFra: "07:50" } }));
      expect(await arbeid(sid)).toEqual([{ fraTid: "07:50", tilTid: "17:30", timer: 9.17, pauseMin: 30, lonnsartId: ORD }]);
    });
  });
});

// RETUR 1 runde 2 (Kenneth 2026-11-26: «til annet oppmøtested -> feil i feilmeldingen» · «Reise på
// møte blokeres»): kontorreisen og «Annet sted» flytter kanten reisen faktisk overlapper; «Annet
// sted» står på sitt eget kort og flytter jobben i et annet kort (`flyttKortId`).
describe("VAKTTEST 2026-11-26 (Kenneth: «alt fungerer såvidt jeg kan se», runde 2) — RETUR 1 runde 2 — kontorreise og «Annet sted» flytter jobbens kant", () => {
  beforeAll(async () => {
    await ryddOpp();
    await seed();
  });
  afterAll(async () => {
    await ryddOpp();
  });
  beforeEach(async () => {
    await ryddSedler();
  });

  const kontorRetur = (sid: string, kortId: string, over: Record<string, unknown> = {}) =>
    reise(sid, kortId, {
      byggeplassId: null,
      fraTid: "07:00",
      tilTid: "10:50",
      timer: 230 / 60,
      reiseKilde: "overforing",
      reiseRetning: "retur",
      reiseOppmotestedId: KONTOR,
      reiseKjoretidMin: 230,
      reiseAvstandM: 250000,
      reiseRegel: { ...regel, overforing: { fra: { type: "kontor", oppmotestedId: KONTOR }, til: { type: "kontor", oppmotestedId: KONTOR2 }, periodeId: null } },
      ...over,
    });

  it("R2-2: hjemreise kontor → kontor (retur) over jobbens start — «Flytt jobbens start» godtas", async () => {
    const sid = await lagSedel("2026-11-24");
    const jobb = await lagJobb(sid);
    await dag().tilfoyTimerRad(kontorRetur(sid, jobb.kortId, { flyttRad: { radId: jobb.id, nyFra: "10:50" } }));
    const j = await prismaTimer.sheetTimer.findUniqueOrThrow({ where: { id: jobb.id } });
    expect(j).toMatchObject({ fraTid: "10:50", tilTid: "17:30" });
    expect(await rader(sid)).toHaveLength(2);
  });

  it("R2-2 vakt: «Fra byggeplass» (manuell retur) kan fortsatt ikke flytte jobbens start", async () => {
    const sid = await lagSedel("2026-11-24");
    const jobb = await lagJobb(sid);
    await expect(
      dag().tilfoyTimerRad(reise(sid, jobb.kortId, { reiseRetning: "retur", flyttRad: { radId: jobb.id, nyFra: "07:50" } })),
    ).rejects.toThrow(/jobbens start eller slutt/);
    expect(await rader(sid)).toHaveLength(1);
  });

  const annetSted = (sid: string, over: Record<string, unknown> = {}) =>
    reise(sid, "", {
      projectId: PI,
      byggeplassId: null,
      kortId: undefined,
      reiseIKort: undefined,
      fraTid: "07:00",
      tilTid: "10:00",
      timer: 3,
      reiseKjoretidMin: null,
      reiseAvstandM: null,
      reiseRegel: { ...regel, annetSted: { sted: "Gardermoen, Møte" } },
      ...over,
    });

  it("R2-3: «Annet sted» på «Internt arbeid» over jobbens start i et annet prosjekt — jobben flyttes, reisen står på eget kort", async () => {
    const sid = await lagSedel("2026-11-24");
    const jobb = await lagJobb(sid);
    const ny = await dag().tilfoyTimerRad(annetSted(sid, { flyttKortId: jobb.kortId, flyttRad: { radId: jobb.id, nyFra: "10:00" } }));
    const j = await prismaTimer.sheetTimer.findUniqueOrThrow({ where: { id: jobb.id } });
    expect(j).toMatchObject({ fraTid: "10:00", tilTid: "17:30", projectId: P1, kortId: jobb.kortId });
    const r = await prismaTimer.sheetTimer.findUniqueOrThrow({ where: { id: ny.id } });
    expect(r).toMatchObject({ projectId: PI, erReise: true, fraTid: "07:00", tilTid: "10:00" });
    expect(r.kortId).not.toBeNull();
    expect(r.kortId).not.toBe(jobb.kortId);
  });

  it("R2-3: «Annet sted» over jobbens slutt — «Flytt jobbens slutt» godtas", async () => {
    const sid = await lagSedel("2026-11-24");
    const jobb = await lagJobb(sid);
    await dag().tilfoyTimerRad(annetSted(sid, { fraTid: "17:00", tilTid: "19:00", timer: 2, flyttKortId: jobb.kortId, flyttRad: { radId: jobb.id, nyTil: "17:00" } }));
    const j = await prismaTimer.sheetTimer.findUniqueOrThrow({ where: { id: jobb.id } });
    expect(j).toMatchObject({ fraTid: "07:00", tilTid: "17:00" });
  });

  it("R2-3 vakt: `flyttKortId` på en vanlig reise avvises, ingenting flyttet", async () => {
    const sid = await lagSedel("2026-11-24");
    const jobb = await lagJobb(sid);
    await expect(
      dag().tilfoyTimerRad(reise(sid, jobb.kortId, { reiseIKort: undefined, kortId: undefined, flyttKortId: jobb.kortId, flyttRad: { radId: jobb.id, nyFra: "07:50" } })),
    ).rejects.toThrow(/«Annet sted»/);
    const j = await prismaTimer.sheetTimer.findUniqueOrThrow({ where: { id: jobb.id } });
    expect(j).toMatchObject({ fraTid: "07:00", tilTid: "17:30" });
  });
});

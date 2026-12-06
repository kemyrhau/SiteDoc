import { randomUUID } from "node:crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@sitedoc/db";
import { prismaTimer } from "@sitedoc/db-timer";
import { prismaMaskin } from "@sitedoc/db-maskin";
import { prismaVarelager } from "@sitedoc/db-varelager";
import { dagsseddelRouter } from "./timer/dagsseddel";
import { rapportRouter } from "./timer/rapport";

/**
 * Dagskort-modus punkt 4 (vedtak-timer-web.md), Kenneth 2026-11-28 (FASIT, ordrett):
 * «4. nei, reise kan starte dersom man skal på kurs eller møte. Da er ikke prosjekt opprettet.
 * Dersom reise startet fra innlogget prosjekt, foreslås prosjekt, byggeplass av systemet. Hvis
 * timeraden også hadde underprosjekt valgt, skal også underprosjekt foreslås.Vi skal foreslå, la
 * bruker fylle ut og bestemme ved lagring» og «3. dine anbefalinger» (mekanisme A, attestering (b)).
 *
 * Mot EKTE Postgres med migreringen `20261128120000_reise_uten_prosjekt` kjørt. Egne id-er
 * (prefiks f0a7e600), ryddes i afterAll.
 *
 * RU1 CHECK: reise uten prosjekt lagres; med byggeplass avvises den.
 * RU2 tilfoyTimerRad: «Uten prosjekt» lagrer reisen uten prosjekt; knytning, kort og arbeid avvises.
 * RU3 oppdaterTimerRad: reisen flyttes til og fra «Uten prosjekt»; fravær og arbeidstid avvises.
 * RU4 Attestering (b): den som attesterer sedelen, pluss firma-admin — uten firmavalget.
 * RU5 Rapport: reisen heter «Uten prosjekt», fraværet «Fravær».
 * RU6 syncBatch: telefonen sender reisen tilbake med flagget — sedelen avvises ikke.
 * RETUR 4 (Kenneth 2026-11-29: «Ja, alle tre»):
 * R8 Reise → «Uten prosjekt»: koblet tillegg avviser flyttingen; koblet utlegg følger med til null.
 * R9 Utlegg uten prosjekt: bare på en reise uten prosjekt; firmaets standardordning; eksporten.
 * KØ V5 (Kenneth 2026-11-30: «ja», «b»): «Valgfritt»-tillegg følger reisen begge veier med koblingen;
 * «Prosjekt»-tillegg og blandet sperrer. Krever også migreringen `20261130120000_tillegg_reise_uten_prosjekt`.
 */

const id = (n: string) => `f0a7e600-0000-4000-8000-0000000000${n}`;
const ORG = id("01");
const USER = id("03"); // arbeider
const LEDER = id("05"); // prosjektadmin på P1 (attesterer sedelen)
const LEDER_P2 = id("06"); // prosjektadmin bare på P2
const FADMIN = id("07"); // firma-admin
const P1 = id("11");
const P2 = id("12");
const BYGGEPLASS_1 = id("21");
const BYGGEPLASS_2 = id("22"); // RETUR 7 V2: reisen flyttes hit
const ORD = id("41");
const FRAV = id("42");
const AKT = id("44");
const TILLEGG = id("45");
const KAT = id("46");
const TILLEGG_VALGFRITT = id("47"); // KØ V5: prosjektkrav «ingen» («Valgfritt»)
const BRUKERE = [USER, LEDER, LEDER_P2, FADMIN];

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
const rapport = (userId: string) => rapportRouter.createCaller(ctx(userId));

let datoTeller = 0;
/** Unik dato pr. sedel, fra januar 2027 — RU5 og R9 bruker faste datoer i desember 2026. */
function nyDato(): string {
  return new Date(Date.UTC(2027, 0, 1) + datoTeller++ * 86_400_000).toISOString().slice(0, 10);
}

async function nySedel(status = "draft", dato = nyDato()) {
  const sid = randomUUID();
  await prismaTimer.dailySheet.create({
    data: {
      id: sid,
      clientUuid: sid,
      organizationId: ORG,
      userId: USER,
      registrertAvUserId: USER,
      aktivitetId: AKT,
      dato: new Date(dato),
      status,
    },
  });
  return sid;
}

async function arbeid(sheetId: string, projectId = P1) {
  const r = await prismaTimer.sheetTimer.create({
    data: { sheetId, projectId, lonnsartId: ORD, aktivitetId: AKT, fraTid: "07:00", tilTid: "09:00", timer: 2 },
  });
  return r.id;
}
async function reiseUtenProsjekt(sheetId: string) {
  const r = await prismaTimer.sheetTimer.create({
    data: {
      sheetId,
      projectId: null,
      utenProsjekt: true,
      erReise: true,
      reiseKilde: "manuell",
      lonnsartId: ORD,
      aktivitetId: AKT,
      fraTid: "10:00",
      tilTid: "11:00",
      timer: 1,
    },
  });
  return r.id;
}
async function reisePaaProsjekt(sheetId: string) {
  const r = await prismaTimer.sheetTimer.create({
    data: {
      sheetId,
      projectId: P1,
      byggeplassId: BYGGEPLASS_1,
      erReise: true,
      reiseKilde: "manuell",
      lonnsartId: ORD,
      aktivitetId: AKT,
      fraTid: "06:00",
      tilTid: "07:00",
      timer: 1,
    },
  });
  return r.id;
}
async function fravaer(sheetId: string) {
  const r = await prismaTimer.sheetTimer.create({
    data: { sheetId, projectId: null, utenProsjekt: true, lonnsartId: FRAV, aktivitetId: AKT, timer: 3 },
  });
  return r.id;
}
const rad = (rid: string) =>
  prismaTimer.sheetTimer.findUnique({
    where: { id: rid },
    select: { projectId: true, utenProsjekt: true, erReise: true, byggeplassId: true, kortId: true, attestertStatus: true },
  });

async function ryddOpp() {
  const sids = (await prismaTimer.dailySheet.findMany({ where: { userId: { in: BRUKERE } }, select: { id: true } })).map(
    (s) => s.id,
  );
  if (sids.length > 0) {
    for (const t of ["sheet_timer_forslag", "sheet_rad_historikk", "sheet_machines", "sheet_tillegg", "sheet_utlegg", "sheet_timer"]) {
      await prismaTimer.$executeRawUnsafe(`DELETE FROM "timer"."${t}" WHERE sheet_id = ANY($1::text[])`, sids);
    }
    await prismaTimer.dailySheet.deleteMany({ where: { id: { in: sids } } });
  }
  await prismaTimer.tillegg.deleteMany({ where: { id: { in: [TILLEGG, TILLEGG_VALGFRITT] } } });
  await prismaTimer.expenseCategory.deleteMany({ where: { id: KAT } });
  await prismaTimer.lonnsart.deleteMany({ where: { id: { in: [ORD, FRAV] } } });
  await prismaTimer.aktivitet.deleteMany({ where: { id: AKT } });
  await prisma.activity.deleteMany({ where: { actorUserId: { in: BRUKERE } } });
  await prisma.byggeplass.deleteMany({ where: { id: { in: [BYGGEPLASS_1, BYGGEPLASS_2] } } });
  await prisma.projectOrganization.deleteMany({ where: { projectId: { in: [P1, P2] } } });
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
      { id: USER, email: "reise-up-arbeider@sitedoc.test", name: "Arbeider", role: "user" },
      { id: LEDER, email: "reise-up-leder@sitedoc.test", name: "Leder P1", role: "user" },
      { id: LEDER_P2, email: "reise-up-leder-p2@sitedoc.test", name: "Leder P2", role: "user" },
      { id: FADMIN, email: "reise-up-fadmin@sitedoc.test", name: "Lønn", role: "user" },
    ],
  });
  await prisma.organization.create({ data: { id: ORG, name: "Reise-uten-prosjekt-firma" } });
  await prisma.organizationMember.createMany({
    data: [
      { userId: USER, organizationId: ORG, status: "aktiv" },
      { userId: LEDER, organizationId: ORG, status: "aktiv" },
      { userId: LEDER_P2, organizationId: ORG, status: "aktiv" },
      { userId: FADMIN, organizationId: ORG, status: "aktiv", firmaRoller: ["firma_admin"] },
    ],
  });
  await prisma.organizationModule.create({ data: { organizationId: ORG, moduleSlug: "timer", status: "aktiv" } });
  // Firmavalget «fravær attesteres av prosjektleder» står av (standard) — regel (b) gjelder uansett.
  await prisma.organizationSetting.create({ data: { organizationId: ORG } });
  await prisma.project.createMany({
    data: [
      { id: P1, projectNumber: "RUP-1", name: "Reise P1", primaryOrganizationId: ORG },
      { id: P2, projectNumber: "RUP-2", name: "Reise P2", primaryOrganizationId: ORG },
    ],
  });
  await prisma.projectOrganization.createMany({
    data: [
      { projectId: P1, organizationId: ORG },
      { projectId: P2, organizationId: ORG },
    ],
  });
  await prisma.projectMember.createMany({
    data: [
      { userId: USER, projectId: P1, role: "member" },
      { userId: USER, projectId: P2, role: "member" },
      { userId: LEDER, projectId: P1, role: "admin" },
      { userId: LEDER_P2, projectId: P2, role: "admin" },
    ],
  });
  await prisma.projectModule.createMany({
    data: [P1, P2].map((p) => ({ projectId: p, moduleSlug: "timer", organizationId: ORG, status: "aktiv" })),
  });
  await prisma.byggeplass.createMany({
    data: [
      { id: BYGGEPLASS_1, projectId: P1, name: "Reise B1" },
      { id: BYGGEPLASS_2, projectId: P1, name: "Reise B2" },
    ],
  });
  await prismaTimer.lonnsart.createMany({
    data: [
      { id: ORD, organizationId: ORG, type: "ordinaer", navn: "Timelønn", erStandardvalg: true, aktiv: true },
      { id: FRAV, organizationId: ORG, type: "fravaer", navn: "Egenmelding", aktiv: true },
    ],
  });
  await prismaTimer.aktivitet.create({ data: { id: AKT, organizationId: ORG, navn: "Kurs" } });
  await prismaTimer.tillegg.create({ data: { id: TILLEGG, organizationId: ORG, navn: "Smusstillegg", type: "avhuking" } });
  await prismaTimer.tillegg.create({
    data: { id: TILLEGG_VALGFRITT, organizationId: ORG, navn: "Diett", type: "avhuking", prosjektkrav: "ingen" },
  });
  await prismaTimer.expenseCategory.create({ data: { id: KAT, organizationId: ORG, navn: "Parkering", ordning: "utlegg" } });
}

beforeAll(async () => {
  await ryddOpp();
  await seed();
});
afterAll(ryddOpp);

// ════════════════════════════════════════════════════════════════════════════
describe("RU1 — CHECK på sheet_timer (tredje form)", () => {
  it("godtar reise uten prosjekt, byggeplass, underprosjekt og maskin", async () => {
    const sid = await nySedel();
    expect(await rad(await reiseUtenProsjekt(sid))).toMatchObject({ projectId: null, utenProsjekt: true, erReise: true });
  });
  it("avviser reise uten prosjekt med byggeplass (fravær-formen er uendret)", async () => {
    const sid = await nySedel();
    await expect(
      prismaTimer.sheetTimer.create({
        data: {
          sheetId: sid, projectId: null, utenProsjekt: true, erReise: true, byggeplassId: BYGGEPLASS_1,
          lonnsartId: ORD, aktivitetId: AKT, timer: 1,
        },
      }),
    ).rejects.toThrow(/check|constraint/i);
  });
});

// ════════════════════════════════════════════════════════════════════════════
describe("RU2 — tilfoyTimerRad med «Uten prosjekt»", () => {
  const ny = (sheetId: string, ekstra: Record<string, unknown> = {}) =>
    dag().tilfoyTimerRad({
      sheetId,
      utenProsjekt: true,
      erReise: true,
      lonnsartId: ORD,
      aktivitetId: AKT,
      timer: 1.5,
      fraTid: "08:00",
      tilTid: "09:30",
      pauseMin: 0,
      ...ekstra,
    } as never);

  it("Kenneth: «reise kan starte dersom man skal på kurs eller møte» — lagres uten prosjekt og uten kort", async () => {
    const sid = await nySedel();
    const r = await ny(sid);
    expect(await rad(r.id)).toMatchObject({ projectId: null, utenProsjekt: true, erReise: true, byggeplassId: null, kortId: null });
  });
  it("med byggeplass → BAD_REQUEST, ingenting skrevet", async () => {
    const sid = await nySedel();
    await expect(ny(sid, { byggeplassId: BYGGEPLASS_1 })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(await prismaTimer.sheetTimer.count({ where: { sheetId: sid } })).toBe(0);
  });
  it("i et kort (reiseIKort) → BAD_REQUEST, ingenting skrevet", async () => {
    const sid = await nySedel();
    await expect(ny(sid, { reiseIKort: true, kortId: randomUUID() })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(await prismaTimer.sheetTimer.count({ where: { sheetId: sid } })).toBe(0);
  });
  it("negativkontroll: arbeid (ikke reise) uten prosjekt med ordinær art avvises som før", async () => {
    const sid = await nySedel();
    await expect(ny(sid, { erReise: false })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(await prismaTimer.sheetTimer.count({ where: { sheetId: sid } })).toBe(0);
  });
});

// ════════════════════════════════════════════════════════════════════════════
describe("RU3 — oppdaterTimerRad: brukeren bestemmer ved lagring", () => {
  it("reise på prosjekt → «Uten prosjekt»: prosjekt og byggeplass nulles, flagget settes", async () => {
    const sid = await nySedel();
    const r = await reisePaaProsjekt(sid);
    await dag().oppdaterTimerRad({ id: r, projectId: null, fraTid: "06:00", tilTid: "07:00" } as never);
    expect(await rad(r)).toMatchObject({ projectId: null, utenProsjekt: true, byggeplassId: null, erReise: true });
  });
  it("«Uten prosjekt» → prosjekt: flagget går av", async () => {
    const sid = await nySedel();
    const r = await reiseUtenProsjekt(sid);
    await dag().oppdaterTimerRad({ id: r, projectId: P1, fraTid: "10:00", tilTid: "11:00" } as never);
    expect(await rad(r)).toMatchObject({ projectId: P1, utenProsjekt: false });
  });
  it("reise uten prosjekt kan ikke føres som arbeidstid", async () => {
    const sid = await nySedel();
    const r = await reiseUtenProsjekt(sid);
    await expect(dag().oppdaterTimerRad({ id: r, erReise: false, fraTid: "10:00", tilTid: "11:00" } as never)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(await rad(r)).toMatchObject({ erReise: true, utenProsjekt: true });
  });
  it("reise uten prosjekt beholder tidskravet (fraværets unntak gjelder ikke reise)", async () => {
    const sid = await nySedel();
    const r = await reiseUtenProsjekt(sid);
    await expect(dag().oppdaterTimerRad({ id: r, beskrivelse: "Kurs" } as never)).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "Fra- og til-tid er påkrevd på timer-rader",
    });
  });
  // RETUR 1 K1: vedtaket gjelder en reise som FØRES uten prosjekt, ikke et fravær som gjøres om.
  it("K1: fravær uten prosjekt kan ikke gjøres om til en reise — ingenting endres", async () => {
    const sid = await nySedel();
    const f = await fravaer(sid);
    await expect(
      dag().oppdaterTimerRad({ id: f, erReise: true, fraTid: "08:00", tilTid: "09:00" } as never),
    ).rejects.toMatchObject({ code: "BAD_REQUEST", message: "Fravær uten prosjekt kan ikke gjøres om til en reise. Før reisen som en ny rad." });
    expect(await rad(f)).toMatchObject({ projectId: null, utenProsjekt: true, erReise: false });
  });
  it("K1/R13: fravær uten prosjekt som reise MED prosjekt avvises av prosjektbytte-sperren", async () => {
    const sid = await nySedel();
    const f = await fravaer(sid);
    await expect(
      dag().oppdaterTimerRad({ id: f, erReise: true, projectId: P1, fraTid: "08:00", tilTid: "09:00" } as never),
    ).rejects.toMatchObject({ code: "BAD_REQUEST", message: "Prosjektet kan bare byttes på en reise. Arbeid føres på en ny jobb." });
    expect(await rad(f)).toMatchObject({ projectId: null, utenProsjekt: true, erReise: false });
  });
  // RETUR 1 T2: koblet maskin blir ikke stående på prosjektet mens reisen mister det.
  it("T2: reise med koblet maskin → «Uten prosjekt» avvises, ingenting endres", async () => {
    const sid = await nySedel();
    const r = await reisePaaProsjekt(sid);
    const m = await prismaTimer.sheetMachine.create({
      data: { sheetId: sid, sheetTimerId: r, vehicleId: randomUUID(), projectId: P1, timer: 1 },
    });
    await expect(
      dag().oppdaterTimerRad({ id: r, projectId: null, fraTid: "06:00", tilTid: "07:00" } as never),
    ).rejects.toMatchObject({ code: "BAD_REQUEST", message: expect.stringContaining("koblet til seg") });
    expect(await rad(r)).toMatchObject({ projectId: P1, utenProsjekt: false, byggeplassId: BYGGEPLASS_1 });
    expect(await prismaTimer.sheetMachine.findUnique({ where: { id: m.id }, select: { sheetTimerId: true, projectId: true } }))
      .toEqual({ sheetTimerId: r, projectId: P1 });
  });
  // RETUR 2 R3 (testfunn 4): målet er «Uten prosjekt» — teksten sier det, ikke «et annet prosjekt».
  it("R3: koblet maskin ved bytte til «Uten prosjekt» — meldingen nevner «Uten prosjekt» og har i18n-nøkkel", async () => {
    const sid = await nySedel();
    const r = await reisePaaProsjekt(sid);
    await prismaTimer.sheetMachine.create({
      data: { sheetId: sid, sheetTimerId: r, vehicleId: randomUUID(), projectId: P1, timer: 1 },
    });
    const feil = await dag()
      .oppdaterTimerRad({ id: r, projectId: null, fraTid: "06:00", tilTid: "07:00" } as never)
      .catch((e: { code?: string; message?: string; cause?: { feilNokkel?: string; feilParam?: Record<string, unknown> } }) => e);
    expect(feil).toMatchObject({ code: "BAD_REQUEST", message: expect.stringContaining("kan ikke flyttes til «Uten prosjekt»") });
    expect((feil as { message?: string }).message).not.toContain("annet prosjekt");
    expect((feil as { cause?: { feilNokkel?: string } }).cause?.feilNokkel).toBe("timer.reise.kobletHindrerUtenProsjekt");
    expect(typeof (feil as { cause?: { feilParam?: { koblet?: unknown } } }).cause?.feilParam?.koblet).toBe("string");
  });
  it("R3 negativkontroll: bytte til et annet prosjekt med koblet maskin har fortsatt «et annet prosjekt»", async () => {
    const sid = await nySedel();
    const r = await reisePaaProsjekt(sid);
    await prismaTimer.sheetMachine.create({
      data: { sheetId: sid, sheetTimerId: r, vehicleId: randomUUID(), projectId: P1, timer: 1 },
    });
    await expect(
      dag().oppdaterTimerRad({ id: r, projectId: P2, byggeplassId: null, fraTid: "06:00", tilTid: "07:00" } as never),
    ).rejects.toMatchObject({ code: "BAD_REQUEST", message: expect.stringContaining("kan ikke flyttes til et annet prosjekt") });
  });
  // RETUR 1 T3: knytning i input forsvinner ikke uten melding.
  for (const felt of ["byggeplassId", "externalCostObjectId"] as const) {
    it(`T3: bytte til «Uten prosjekt» med ${felt} i input → BAD_REQUEST, ingenting skrevet`, async () => {
      const sid = await nySedel();
      const r = await reisePaaProsjekt(sid);
      await expect(
        dag().oppdaterTimerRad({ id: r, projectId: null, [felt]: randomUUID(), fraTid: "06:00", tilTid: "07:00" } as never),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
      expect(await rad(r)).toMatchObject({ projectId: P1, utenProsjekt: false, byggeplassId: BYGGEPLASS_1 });
    });
  }
  it("negativkontroll: fravær uten prosjekt får ikke prosjekt", async () => {
    const sid = await nySedel();
    const f = await fravaer(sid);
    await expect(dag().oppdaterTimerRad({ id: f, projectId: P1 } as never)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(await rad(f)).toMatchObject({ projectId: null, utenProsjekt: true });
  });
});

// ════════════════════════════════════════════════════════════════════════════
describe("RU4 — attestering (b): den som attesterer sedelen, pluss firma-admin", () => {
  it("prosjektlederen på sedelens prosjekt attesterer reisen uten prosjekt (firmavalget av)", async () => {
    const sid = await nySedel("sent");
    const a = await arbeid(sid, P1);
    const r = await reiseUtenProsjekt(sid);
    expect((await dag(LEDER).hentForAttestering({ id: sid })).fravaerKanAttesteres).toBe(true);
    // B118: dagsvakten krever hele dagen — lederen har også rett til arbeidsraden på P1.
    await dag(LEDER).attesterRader({ radIder: { timerIder: [a, r] } });
    expect((await rad(r))?.attestertStatus).toBe("attestert");
  });
  it("negativkontroll: fravær på samme slags sedel følger F1 — prosjektlederen avvises", async () => {
    const sid = await nySedel("sent");
    await arbeid(sid, P1);
    const f = await fravaer(sid);
    await expect(dag(LEDER).attesterRader({ radIder: { timerIder: [f] } })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
  // RETUR 1 T1: F1 gjelder hele sedelen — én reise uten prosjekt løser ikke fraværet fra F1.
  it("T1: blandet sedel (fravær + reise uten prosjekt) — prosjektlederen avvises", async () => {
    const sid = await nySedel("sent");
    await arbeid(sid, P1);
    const r = await reiseUtenProsjekt(sid);
    const f = await fravaer(sid);
    expect((await dag(LEDER).hentForAttestering({ id: sid })).fravaerKanAttesteres).toBe(false);
    for (const radId of [r, f])
      await expect(dag(LEDER).attesterRader({ radIder: { timerIder: [radId] } })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect((await rad(r))?.attestertStatus).not.toBe("attestert");
    expect((await rad(f))?.attestertStatus).not.toBe("attestert");
  });
  // RETUR 2 R4 (testfunn 6): regelen står (T1), men meldingen for REISEraden sier at den er en reise.
  it("R4: blandet sedel — avvisningen av reiseraden sier «reise uten prosjekt», fraværsraden «Fravær» som før", async () => {
    const sid = await nySedel("sent");
    await arbeid(sid, P1);
    const r = await reiseUtenProsjekt(sid);
    const f = await fravaer(sid);
    const feilFor = (radId: string) =>
      dag(LEDER)
        .attesterRader({ radIder: { timerIder: [radId] } })
        .catch((e: { code?: string; message?: string; cause?: { feilNokkel?: string } }) => e);
    const reiseFeil = (await feilFor(r)) as { code?: string; message?: string; cause?: { feilNokkel?: string } };
    expect(reiseFeil).toMatchObject({ code: "FORBIDDEN", message: expect.stringContaining("Raden er en reise uten prosjekt") });
    expect(reiseFeil.cause?.feilNokkel).toBe("timer.attestering.reiseUtenProsjektMedFravaer");
    expect(await feilFor(f)).toMatchObject({ code: "FORBIDDEN", message: "Fravær uten prosjekt attesteres av lønnsansvarlig" });
  });
  it("leder uten prosjekt på sedelen avvises — meldingen sier ikke «Fravær»", async () => {
    const sid = await nySedel("sent");
    await arbeid(sid, P1);
    const r = await reiseUtenProsjekt(sid);
    const feil = await dag(LEDER_P2)
      .attesterRader({ radIder: { timerIder: [r] } })
      .catch((e: { code?: string; message?: string }) => e);
    expect(feil).toMatchObject({ code: "FORBIDDEN" });
    expect((feil as { message?: string }).message ?? "").not.toMatch(/Fravær/);
  });
  it("firma-admin attesterer reisen, også på en sedel uten prosjekt (kurs hele dagen)", async () => {
    const sid = await nySedel("sent");
    const r = await reiseUtenProsjekt(sid);
    await dag(FADMIN).attesterRader({ radIder: { timerIder: [r] } });
    expect((await rad(r))?.attestertStatus).toBe("attestert");
  });
});

// ════════════════════════════════════════════════════════════════════════════
describe("RU5 — rapport: «Uten prosjekt», aldri «Fravær» for reisen", () => {
  it("sammendrag og detaljeksport skiller reise og fravær", async () => {
    const dato = "2026-12-28";
    const sid = await nySedel("accepted", dato);
    await reiseUtenProsjekt(sid);
    await fravaer(sid);
    const periode = { organizationId: ORG, fra: dato, til: dato };
    const agg = await rapport(FADMIN).firmaPeriodeRapport(periode);
    const ansatt = agg.ansatte.find((a) => a.userId === USER)!;
    expect(ansatt.perProsjekt.map((p) => [p.prosjektId, p.prosjektNavn, p.timer]).sort()).toEqual(
      [[null, "Fravær", 3], [null, "Uten prosjekt", 1]].sort(),
    );
    const engelsk = await rapport(FADMIN).firmaPeriodeRapport({ ...periode, utenProsjektEtikett: "Without project" });
    expect(engelsk.ansatte.find((a) => a.userId === USER)!.perProsjekt.some((p) => p.prosjektNavn === "Without project")).toBe(true);
    const detalj = await rapport(FADMIN).detaljEksport({ ...periode, taMedUattesterte: true });
    expect(detalj.timerader.filter((r) => r.dato === dato).map((r) => r.prosjekt).sort()).toEqual(["Fravær", "Uten prosjekt"]);
  });
});

// ════════════════════════════════════════════════════════════════════════════
describe("RU6 — syncBatch: telefonen knekker ikke på en reise uten prosjekt fra web", () => {
  it("sedelen med reisen sendt tilbake med flagget avvises ikke, og reisen står", async () => {
    const dato = nyDato();
    const sid = await nySedel("draft", dato);
    const r = await reiseUtenProsjekt(sid);
    const svar = await dag().syncBatch({
      sedler: [
        {
          clientUuid: sid,
          projectId: null,
          aktivitetId: AKT,
          dato,
          status: "draft",
          pauseMin: 0,
          timer: [
            {
              id: r, lonnsartId: ORD, aktivitetId: AKT, timer: 1, fraTid: "10:00", tilTid: "11:00",
              pauseMin: 0, beskrivelse: "Kurs", utenProsjekt: true, erReise: true, reiseKilde: "manuell",
            },
          ],
          tillegg: [],
          maskiner: [],
          utlegg: [],
        },
      ] as never,
    });
    expect(svar.resultater[0]!.resultat).not.toBe("avvist");
    expect(await rad(r)).toMatchObject({ projectId: null, utenProsjekt: true, erReise: true });
  });
  it("negativkontroll: uten prosjekt, ikke fravær, ikke reise → fortsatt avvist, ingenting skrevet", async () => {
    const cu = randomUUID();
    const svar = await dag().syncBatch({
      sedler: [
        {
          clientUuid: cu, projectId: null, aktivitetId: AKT, dato: nyDato(), status: "draft", pauseMin: 0,
          timer: [{ id: randomUUID(), lonnsartId: ORD, aktivitetId: AKT, timer: 1, pauseMin: 0, utenProsjekt: true, erReise: false }],
          tillegg: [], maskiner: [], utlegg: [],
        },
      ] as never,
    });
    expect(svar.resultater[0]).toMatchObject({ resultat: "avvist", grunn: "utenProsjektKreverFravaer" });
    expect(await prismaTimer.dailySheet.count({ where: { clientUuid: cu } })).toBe(0);
  });
});

// ════════════════════════════════════════════════════════════════════════════
const utlegg = (uid: string) =>
  prismaTimer.sheetUtlegg.findUnique({
    where: { id: uid },
    select: { projectId: true, byggeplassId: true, externalCostObjectId: true, kortId: true, sheetTimerId: true, ordningVedFoering: true },
  });

describe("R8 — reise flyttes til «Uten prosjekt» med koblet tillegg eller utlegg", () => {
  it("koblet tillegg → flyttingen avvises med egen tekst og i18n-nøkkel, ingenting endres", async () => {
    const sid = await nySedel();
    const r = await reisePaaProsjekt(sid);
    const t = await prismaTimer.sheetTillegg.create({
      data: { sheetId: sid, sheetTimerId: r, tilleggId: TILLEGG, projectId: P1, antall: 1 },
    });
    const feil = await dag()
      .oppdaterTimerRad({ id: r, projectId: null, fraTid: "06:00", tilTid: "07:00" } as never)
      .catch((e: { code?: string; message?: string; cause?: { feilNokkel?: string; feilParam?: Record<string, unknown> } }) => e);
    expect(feil).toMatchObject({ code: "BAD_REQUEST", message: expect.stringContaining("«Smusstillegg»") });
    expect((feil as { cause?: { feilNokkel?: string } }).cause?.feilNokkel).toBe("timer.reise.tilleggHindrerUtenProsjekt");
    expect((feil as { cause?: { feilParam?: { koblet?: unknown } } }).cause?.feilParam?.koblet).toBe("«Smusstillegg»");
    expect(await rad(r)).toMatchObject({ projectId: P1, utenProsjekt: false, byggeplassId: BYGGEPLASS_1 });
    expect(await prismaTimer.sheetTillegg.findUnique({ where: { id: t.id }, select: { sheetTimerId: true, projectId: true } }))
      .toEqual({ sheetTimerId: r, projectId: P1 });
  });
  it("negativkontroll: tillegg koblet til en annen rad sperrer ikke", async () => {
    const sid = await nySedel();
    const r = await reisePaaProsjekt(sid);
    const a = await arbeid(sid);
    await prismaTimer.sheetTillegg.create({ data: { sheetId: sid, sheetTimerId: a, tilleggId: TILLEGG, projectId: P1, antall: 1 } });
    await dag().oppdaterTimerRad({ id: r, projectId: null, fraTid: "06:00", tilTid: "07:00" } as never);
    expect(await rad(r)).toMatchObject({ projectId: null, utenProsjekt: true });
  });
  it("koblet utlegg følger med til null — byggeplass, underprosjekt og kort nulles, koblingen står", async () => {
    const sid = await nySedel();
    const r = await reisePaaProsjekt(sid);
    const u = await prismaTimer.sheetUtlegg.create({
      data: { sheetId: sid, sheetTimerId: r, projectId: P1, byggeplassId: BYGGEPLASS_1, expenseCategoryId: KAT, belop: 50, ordningVedFoering: "utlegg" },
    });
    await dag().oppdaterTimerRad({ id: r, projectId: null, fraTid: "06:00", tilTid: "07:00" } as never);
    expect(await rad(r)).toMatchObject({ projectId: null, utenProsjekt: true });
    expect(await utlegg(u.id)).toMatchObject({ projectId: null, byggeplassId: null, externalCostObjectId: null, kortId: null, sheetTimerId: r });
  });
  it("tilbake til prosjekt: utlegget uten prosjekt følger reisen til prosjektet", async () => {
    const sid = await nySedel();
    const r = await reiseUtenProsjekt(sid);
    const u = await prismaTimer.sheetUtlegg.create({
      data: { sheetId: sid, sheetTimerId: r, projectId: null, expenseCategoryId: KAT, belop: 50, ordningVedFoering: "utlegg" },
    });
    await dag().oppdaterTimerRad({ id: r, projectId: P1, byggeplassId: BYGGEPLASS_1, fraTid: "10:00", tilTid: "11:00" } as never);
    expect(await utlegg(u.id)).toMatchObject({ projectId: P1, sheetTimerId: r });
  });
});

describe("R9 — utlegg på en reise uten prosjekt", () => {
  it("CHECK: utlegg uten prosjekt med byggeplass avvises av databasen", async () => {
    const sid = await nySedel();
    await expect(
      prismaTimer.sheetUtlegg.create({
        data: { sheetId: sid, projectId: null, byggeplassId: BYGGEPLASS_1, expenseCategoryId: KAT, belop: 10, ordningVedFoering: "utlegg" },
      }),
    ).rejects.toThrow(/sheet_utlegg_uten_prosjekt_chk/);
  });
  it("tilfoyUtleggRad: på reisen uten prosjekt lagres utlegget uten prosjekt med firmaets standardordning", async () => {
    const sid = await nySedel();
    const r = await reiseUtenProsjekt(sid);
    const ny = await dag().tilfoyUtleggRad({ sheetId: sid, projectId: null, expenseCategoryId: KAT, belop: 120, sheetTimerId: r });
    expect(await utlegg(ny.id)).toMatchObject({ projectId: null, byggeplassId: null, kortId: null, sheetTimerId: r, ordningVedFoering: "utlegg" });
  });
  it("negativkontroll: uten prosjekt uten timerad, på fravær, på arbeid eller med byggeplass → avvist, ingenting skrevet", async () => {
    const sid = await nySedel();
    const r = await reiseUtenProsjekt(sid);
    const f = await fravaer(sid);
    const a = await arbeid(sid);
    const grunn = { sheetId: sid, projectId: null, expenseCategoryId: KAT, belop: 10 };
    for (const forsok of [{}, { sheetTimerId: f }, { sheetTimerId: a }]) {
      await expect(dag().tilfoyUtleggRad({ ...grunn, ...forsok })).rejects.toMatchObject({
        code: "BAD_REQUEST",
        cause: expect.objectContaining({ feilNokkel: "timer.utlegg.utenProsjektKreverReise" }),
      });
    }
    await expect(dag().tilfoyUtleggRad({ ...grunn, sheetTimerId: r, byggeplassId: BYGGEPLASS_1 })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(await prismaTimer.sheetUtlegg.count({ where: { sheetId: sid } })).toBe(0);
  });
  it("oppdaterUtleggRad: beløpet kan endres; koblingen kan ikke tas bort", async () => {
    const sid = await nySedel();
    const r = await reiseUtenProsjekt(sid);
    const ny = await dag().tilfoyUtleggRad({ sheetId: sid, projectId: null, expenseCategoryId: KAT, belop: 120, sheetTimerId: r });
    await dag().oppdaterUtleggRad({ id: ny.id, belop: 80 });
    expect(Number((await prismaTimer.sheetUtlegg.findUnique({ where: { id: ny.id } }))?.belop)).toBe(80);
    await expect(dag().oppdaterUtleggRad({ id: ny.id, sheetTimerId: null })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(dag().oppdaterUtleggRad({ id: ny.id, byggeplassId: BYGGEPLASS_1 })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(await utlegg(ny.id)).toMatchObject({ projectId: null, byggeplassId: null, sheetTimerId: r });
  });
  it("detaljEksport: utleggslinjen heter «Uten prosjekt», aldri «Fravær», uten byggeplass", async () => {
    const dato = "2026-12-29";
    const sid = await nySedel("accepted", dato);
    await prismaTimer.dailySheet.update({ where: { id: sid }, data: { byggeplassId: BYGGEPLASS_1 } });
    const r = await reiseUtenProsjekt(sid);
    await prismaTimer.sheetUtlegg.create({
      data: { sheetId: sid, sheetTimerId: r, projectId: null, expenseCategoryId: KAT, belop: 75, ordningVedFoering: "utlegg" },
    });
    const detalj = await rapport(FADMIN).detaljEksport({ organizationId: ORG, fra: dato, til: dato, taMedUattesterte: true });
    expect(detalj.utlegg.filter((u) => u.dato === dato).map((u) => [u.prosjekt, u.byggeplass, u.belop])).toEqual([["Uten prosjekt", null, 75]]);
  });
});

describe("RETUR 5 V1 — syncBatch: utlegg uten prosjekt på en reise uten prosjekt står", () => {
  const reiseRad = (r: string) => ({
    id: r, lonnsartId: ORD, aktivitetId: AKT, timer: 1, fraTid: "10:00", tilTid: "11:00",
    pauseMin: 0, beskrivelse: "Kurs", utenProsjekt: true, erReise: true, reiseKilde: "manuell",
  });
  const utleggRad = (uid: string, ekstra: Record<string, unknown> = {}) => ({
    id: uid, expenseCategoryId: KAT, belop: 120, ordningVedFoering: "utlegg",
    foertVed: new Date().toISOString(), ...ekstra,
  });
  async function oppsett() {
    const dato = nyDato();
    const sid = await nySedel("draft", dato);
    const r = await reiseUtenProsjekt(sid);
    const u = await prismaTimer.sheetUtlegg.create({
      data: { sheetId: sid, sheetTimerId: r, projectId: null, expenseCategoryId: KAT, belop: 120, ordningVedFoering: "utlegg" },
    });
    return { dato, sid, r, uid: u.id };
  }
  const sync = (sid: string, dato: string, projectId: string | null, timer: unknown[], utlegg: unknown[]) =>
    dag().syncBatch({
      sedler: [
        { clientUuid: sid, projectId, aktivitetId: AKT, dato, status: "draft", pauseMin: 0, timer, tillegg: [], maskiner: [], utlegg },
      ] as never,
    });

  it("(a) telefonsedel uten prosjekt, utlegget uten prosjekt-felt → ikke avvist, utlegget står uten prosjekt på reisen", async () => {
    const { dato, sid, r, uid } = await oppsett();
    const svar = await sync(sid, dato, null, [reiseRad(r)], [utleggRad(uid)]);
    expect(svar.resultater[0]!.resultat).not.toBe("avvist");
    expect(await utlegg(uid)).toMatchObject({ projectId: null, byggeplassId: null, kortId: null, sheetTimerId: r });
  });
  it("(b) telefonsedel med P1, utlegget sendt med P1 eller uten → flyttes ikke stille til P1, koblingen står", async () => {
    for (const ekstra of [{ projectId: P1 }, {}]) {
      const { dato, sid, r, uid } = await oppsett();
      const svar = await sync(sid, dato, P1, [reiseRad(r)], [utleggRad(uid, ekstra)]);
      expect(svar.resultater[0]!.resultat).not.toBe("avvist");
      expect(await utlegg(uid)).toMatchObject({ projectId: null, byggeplassId: null, kortId: null, sheetTimerId: r });
    }
  });
  it("S14 negativkontroll: lagret utlegg uten prosjekt på fravær godtas ikke av synken", async () => {
    const dato = nyDato();
    const sid = await nySedel("draft", dato);
    const f = await fravaer(sid);
    const u = await prismaTimer.sheetUtlegg.create({
      data: { sheetId: sid, sheetTimerId: f, projectId: null, expenseCategoryId: KAT, belop: 50, ordningVedFoering: "utlegg" },
    });
    const svar = await sync(
      sid, dato, null,
      [{ id: f, lonnsartId: FRAV, aktivitetId: AKT, timer: 3, pauseMin: 0, utenProsjekt: true }],
      [utleggRad(u.id)],
    ).catch((e: unknown) => e);
    const avvist =
      svar instanceof Error ||
      (svar as { resultater: { resultat: string }[] }).resultater[0]!.resultat === "avvist";
    expect(avvist).toBe(true);
  });
});

describe("Samkjøring w1 V4 + R8 — «Ingen»-tillegg uten kobling", () => {
  // Snudd 2026-11-30 med FASIT (Kenneth: «b» — koblingen beholdes): CHECK-en godtar nå en timerad på et
  // tillegg uten prosjekt; byggeplass og underprosjekt avvises fortsatt. At timeraden er en reise uten
  // prosjekt, håndhever serveren (KØ V5 under).
  it("CHECK: et tillegg uten prosjekt kan kobles til en timerad, men ikke ha byggeplass", async () => {
    const sid = await nySedel();
    const r = await reiseUtenProsjekt(sid);
    await prismaTimer.sheetTillegg.create({
      data: { sheetId: sid, sheetTimerId: r, tilleggId: TILLEGG_VALGFRITT, projectId: null, utenProsjekt: true, antall: 1 },
    });
    await expect(
      prismaTimer.sheetTillegg.create({
        data: { sheetId: sid, byggeplassId: BYGGEPLASS_1, tilleggId: TILLEGG_VALGFRITT, projectId: null, utenProsjekt: true, antall: 1 },
      }),
    ).rejects.toThrow(/sheet_tillegg_uten_prosjekt_chk/);
  });
  it("R8 sperrer ikke: reisen flyttes til «Uten prosjekt» med et «Ingen»-tillegg på sedelen, tillegget står urørt", async () => {
    const sid = await nySedel();
    const r = await reisePaaProsjekt(sid);
    const t = await prismaTimer.sheetTillegg.create({
      data: { sheetId: sid, tilleggId: TILLEGG, projectId: null, utenProsjekt: true, antall: 1 },
    });
    await dag().oppdaterTimerRad({ id: r, projectId: null, fraTid: "06:00", tilTid: "07:00" } as never);
    expect(await rad(r)).toMatchObject({ projectId: null, utenProsjekt: true, erReise: true });
    expect(
      await prismaTimer.sheetTillegg.findUnique({ where: { id: t.id }, select: { sheetTimerId: true, projectId: true, utenProsjekt: true } }),
    ).toEqual({ sheetTimerId: null, projectId: null, utenProsjekt: true });
  });
});

describe("RETUR 6 punkt 3 (alternativ A) — egen ✓ for «Ingen»-tillegget på en sedel med fravær", () => {
  const ingenTillegg = async (sid: string) =>
    (await prismaTimer.sheetTillegg.create({ data: { sheetId: sid, tilleggId: TILLEGG, projectId: null, utenProsjekt: true, antall: 1 } })).id;
  type MedRett = { id: string; fravaerKanAttesteres?: boolean; tilleggUtenProsjektKanAttesteres?: boolean };
  const iFirmalista = async (userId: string, sid: string) =>
    ((await dag(userId).hentTilAttesteringFirma({ organizationId: ORG })) as unknown as MedRett[]).find((s) => s.id === sid);

  it("🔴 prosjektlederen får retten for tillegget, ikke for fraværet — detalj og firmaliste sier det samme, og serveren godtar tillegget", async () => {
    const sid = await nySedel("sent");
    const a = await arbeid(sid, P1);
    await fravaer(sid);
    const t = await ingenTillegg(sid);
    const detalj = (await dag(LEDER).hentForAttestering({ id: sid })) as unknown as MedRett;
    expect(detalj).toMatchObject({ fravaerKanAttesteres: false, tilleggUtenProsjektKanAttesteres: true });
    expect(await iFirmalista(LEDER, sid)).toMatchObject({ fravaerKanAttesteres: false, tilleggUtenProsjektKanAttesteres: true });
    // B118: dagsvakten krever hele dagen — arbeidsraden på P1 er også lederens (fraværet er ikke).
    await dag(LEDER).attesterRader({ radIder: { timerIder: [a], tilleggIder: [t] } });
    expect((await prismaTimer.sheetTillegg.findUnique({ where: { id: t } }))?.attestertStatus).toBe("attestert");
  });
});

describe("RETUR 6 punkt 7 — utlegg arver reisens byggeplass (Kenneth 2026-11-30 «følg anbefaling»)", () => {
  const bp = async (id: string) => (await prismaTimer.sheetUtlegg.findUnique({ where: { id }, select: { byggeplassId: true } }))?.byggeplassId;
  it("🔴 nytt utlegg på en reise med byggeplass står på reisens byggeplass, ikke null", async () => {
    const sid = await nySedel();
    const r = await reisePaaProsjekt(sid);
    const ny = await dag().tilfoyUtleggRad({ sheetId: sid, projectId: P1, expenseCategoryId: KAT, belop: 120, sheetTimerId: r });
    expect(await bp(ny.id)).toBe(BYGGEPLASS_1);
  });
  it("🔴 koblet utlegg uten byggeplass som redigeres, får reisens", async () => {
    const sid = await nySedel();
    const r = await reisePaaProsjekt(sid);
    const u = await prismaTimer.sheetUtlegg.create({
      data: { sheetId: sid, projectId: P1, expenseCategoryId: KAT, belop: 50, sheetTimerId: r, ordningVedFoering: "utlegg" },
    });
    await dag().oppdaterUtleggRad({ id: u.id, belop: 60 });
    expect(await bp(u.id)).toBe(BYGGEPLASS_1);
  });
  it("negativkontroll: utlegg på en arbeidsrad beholder eget valg (null) — bare reisen arves", async () => {
    const sid = await nySedel();
    const a = await arbeid(sid, P1);
    await prismaTimer.sheetTimer.update({ where: { id: a }, data: { byggeplassId: BYGGEPLASS_1 } });
    const ny = await dag().tilfoyUtleggRad({ sheetId: sid, projectId: P1, expenseCategoryId: KAT, belop: 120, sheetTimerId: a });
    expect(await bp(ny.id)).toBeNull();
  });});

describe("RETUR 7 V2 — utlegget følger reisen når reisen flyttes til en annen byggeplass", () => {
  it("🔴 reisen flyttes fra B1 til B2 → utlegget på reisen står på B2", async () => {
    const sid = await nySedel();
    const r = await reisePaaProsjekt(sid);
    const u = await prismaTimer.sheetUtlegg.create({
      data: { sheetId: sid, projectId: P1, byggeplassId: BYGGEPLASS_1, expenseCategoryId: KAT, belop: 50, sheetTimerId: r, ordningVedFoering: "utlegg" },
    });
    await dag().oppdaterTimerRad({ id: r, byggeplassId: BYGGEPLASS_2, fraTid: "06:00", tilTid: "07:00" } as never);
    expect((await prismaTimer.sheetTimer.findUnique({ where: { id: r } }))?.byggeplassId).toBe(BYGGEPLASS_2);
    expect((await prismaTimer.sheetUtlegg.findUnique({ where: { id: u.id } }))?.byggeplassId).toBe(BYGGEPLASS_2);
  });
});

describe("K3 — serveren sier hvem som attesterte og hvem en ventende rad går til", () => {
  type Felt = { id: string; attestertAvNavn: string | null; attestertAvDeg: boolean; attesteresAv: string };
  const rad = (rader: Felt[], id: string) => rader.find((r) => r.id === id)!;
  it("🔴 detaljen: prosjektlederen er «deg», firma-admin ser navnet; fraværet går til lønnsansvarlig", async () => {
    const sid = await nySedel("sent");
    const a = await arbeid(sid, P1);
    const f = await fravaer(sid);
    await dag(LEDER).attesterRader({ radIder: { timerIder: [a] } });
    const somLeder = (await dag(LEDER).hentForAttestering({ id: sid })).timer as unknown as Felt[];
    expect(rad(somLeder, a)).toMatchObject({ attestertAvNavn: "Leder P1", attestertAvDeg: true, attesteresAv: "prosjektleder" });
    expect(rad(somLeder, f)).toMatchObject({ attestertAvNavn: null, attestertAvDeg: false, attesteresAv: "lonnsansvarlig" });
    const somFirma = (await dag(FADMIN).hentForAttestering({ id: sid })).timer as unknown as Felt[];
    expect(rad(somFirma, a)).toMatchObject({ attestertAvNavn: "Leder P1", attestertAvDeg: false });
  });
  it("🔴 firmalista har de samme feltene", async () => {
    const dato = nyDato();
    const sid = await nySedel("sent", dato);
    const a = await arbeid(sid, P1);
    await dag(LEDER).attesterRader({ radIder: { timerIder: [a] } });
    const sedler = (await dag(FADMIN).hentTilAttesteringFirma({ organizationId: ORG, status: ["sent", "accepted"], fraOgMed: dato, tilOgMed: dato })) as unknown as { id: string; status: string; timer: Felt[] }[];
    const s = sedler.find((x) => x.id === sid)!;
    expect(rad(s.timer, a)).toMatchObject({ attestertAvNavn: "Leder P1", attestertAvDeg: false, attesteresAv: "prosjektleder" });
  });
});

describe("RETUR K3 V1 — mottakeren følger kanAttestereFravaer, ikke seeren", () => {
  type Felt = { id: string; attesteresAv: string };
  const mottaker = async (sid: string, id: string, art: "timer" | "tillegg" = "timer", seer = FADMIN) =>
    (((await dag(seer).hentForAttestering({ id: sid })) as unknown as Record<string, Felt[]>)[art] ?? []).find((r) => r.id === id)?.attesteresAv;
  const settFirmavalg = (paa: boolean) =>
    prisma.organizationSetting.update({ where: { organizationId: ORG }, data: { fravaerAttesteresAvProsjektleder: paa } });
  const ingenTillegg = async (sid: string) =>
    (await prismaTimer.sheetTillegg.create({ data: { sheetId: sid, tilleggId: TILLEGG, projectId: null, utenProsjekt: true, antall: 1 } })).id;

  it("🔴 «Ingen»-tillegg → prosjektleder (også sett av den ansatte selv og av prosjektlederen)", async () => {
    const sid = await nySedel("sent");
    await arbeid(sid, P1);
    const t = await ingenTillegg(sid);
    expect(await mottaker(sid, t, "tillegg")).toBe("prosjektleder");
    expect(await mottaker(sid, t, "tillegg", LEDER)).toBe("prosjektleder");
  });
  it("🔴 ren reise uten prosjekt → prosjektleder; uten prosjekt på sedelen → lønnsansvarlig", async () => {
    const sid = await nySedel("sent");
    await arbeid(sid, P1);
    const r = await reiseUtenProsjekt(sid);
    expect(await mottaker(sid, r)).toBe("prosjektleder");
    const alene = await nySedel("sent");
    const r2 = await reiseUtenProsjekt(alene);
    expect(await mottaker(alene, r2)).toBe("lonnsansvarlig");
  });
  it("🔴 fravær: firmavalg av → lønnsansvarlig, på → prosjektleder", async () => {
    const sid = await nySedel("sent");
    await arbeid(sid, P1);
    const f = await fravaer(sid);
    try {
      await settFirmavalg(false);
      expect(await mottaker(sid, f)).toBe("lonnsansvarlig");
      await settFirmavalg(true);
      expect(await mottaker(sid, f)).toBe("prosjektleder");
    } finally {
      await settFirmavalg(false);
    }
  });
  it("🔴 blandet sedel (T1): reisen følger fraværet → lønnsansvarlig; «Ingen»-tillegget går fortsatt til prosjektleder", async () => {
    const sid = await nySedel("sent");
    await arbeid(sid, P1);
    await fravaer(sid);
    const r = await reiseUtenProsjekt(sid);
    const t = await ingenTillegg(sid);
    expect(await mottaker(sid, r)).toBe("lonnsansvarlig");
    expect(await mottaker(sid, t, "tillegg")).toBe("prosjektleder");
  });
  it("🔴 firmalista gir samme mottaker som detaljen", async () => {
    const dato = nyDato();
    const sid = await nySedel("sent", dato);
    await arbeid(sid, P1);
    const r = await reiseUtenProsjekt(sid);
    const sedler = (await dag(FADMIN).hentTilAttesteringFirma({ organizationId: ORG, status: ["sent"], fraOgMed: dato, tilOgMed: dato })) as unknown as { id: string; timer: Felt[] }[];
    expect(sedler.find((x) => x.id === sid)?.timer.find((x) => x.id === r)?.attesteresAv).toBe("prosjektleder");
  });
});

// ════════════════════════════════════════════════════════════════════════════
const tl = (tid: string) =>
  prismaTimer.sheetTillegg.findUnique({
    where: { id: tid },
    select: { projectId: true, utenProsjekt: true, byggeplassId: true, externalCostObjectId: true, kortId: true, sheetTimerId: true },
  });
const flyttUten = (r: string) => dag().oppdaterTimerRad({ id: r, projectId: null, fraTid: "06:00", tilTid: "07:00" } as never);
const tilP1 = (r: string) =>
  dag().oppdaterTimerRad({ id: r, projectId: P1, byggeplassId: BYGGEPLASS_1, fraTid: "10:00", tilTid: "11:00" } as never);
const paaReise = (sid: string, r: string, tilleggId: string, ekstra: Record<string, unknown> = {}) =>
  prismaTimer.sheetTillegg.create({
    data: { sheetId: sid, sheetTimerId: r, tilleggId, projectId: P1, byggeplassId: BYGGEPLASS_1, antall: 1, ...ekstra },
  });

describe("VAKTTEST 2026-11-30 (Kenneth: «ja», «b») — KØ V5: «Valgfritt»-tillegg følger reisen", () => {
  it("til «Uten prosjekt»: «Valgfritt»-tillegget følger med og beholder koblingen; byggeplass nulles, prosjektkortet forlates", async () => {
    const sid = await nySedel();
    const r = await reisePaaProsjekt(sid);
    const prosjektKort = "8a8a8a8a-0000-4000-8000-0000000000aa";
    const t = await paaReise(sid, r, TILLEGG_VALGFRITT, { kortId: prosjektKort });
    await flyttUten(r);
    expect(await rad(r)).toMatchObject({ projectId: null, utenProsjekt: true });
    const etter = await tl(t.id);
    expect(etter).toMatchObject({
      projectId: null, utenProsjekt: true, byggeplassId: null, externalCostObjectId: null, sheetTimerId: r,
    });
    // Kort-id nulles ved flyttingen; `sikreKortId` gir så tillegget uten prosjekt en kort-id etter
    // regel 3, som ved føring (w1 V4, RETUR 7 V1 — attesteringen legger det likevel i «Uten prosjekt»).
    expect(etter?.kortId).not.toBe(prosjektKort);
  });

  it("blandet: «Valgfritt» + «Prosjekt» sperrer; bare det sperrende tillegget nevnes, ingenting endres", async () => {
    const sid = await nySedel();
    const r = await reisePaaProsjekt(sid);
    const v = await paaReise(sid, r, TILLEGG_VALGFRITT);
    await paaReise(sid, r, TILLEGG);
    const feil = await flyttUten(r).catch((e: { code?: string; cause?: { feilNokkel?: string; feilParam?: { koblet?: unknown } } }) => e);
    expect(feil).toMatchObject({ code: "BAD_REQUEST" });
    expect((feil as { cause?: { feilNokkel?: string } }).cause?.feilNokkel).toBe("timer.reise.tilleggHindrerUtenProsjekt");
    expect((feil as { cause?: { feilParam?: { koblet?: unknown } } }).cause?.feilParam?.koblet).toBe("«Smusstillegg»");
    expect(await rad(r)).toMatchObject({ projectId: P1, utenProsjekt: false });
    expect(await tl(v.id)).toMatchObject({ projectId: P1, utenProsjekt: false, sheetTimerId: r });
  });

  it("attestert «Valgfritt»-tillegg flyttes ikke: står på prosjektet og mister koblingen", async () => {
    const sid = await nySedel();
    const r = await reisePaaProsjekt(sid);
    const t = await paaReise(sid, r, TILLEGG_VALGFRITT, { attestertStatus: "attestert" });
    await flyttUten(r);
    expect(await tl(t.id)).toMatchObject({ projectId: P1, utenProsjekt: false, sheetTimerId: null });
  });

  it("tilbake til prosjekt: tillegget uten prosjekt følger reisen til prosjektet", async () => {
    const sid = await nySedel();
    const r = await reisePaaProsjekt(sid);
    const t = await paaReise(sid, r, TILLEGG_VALGFRITT);
    await flyttUten(r);
    await tilP1(r);
    expect(await rad(r)).toMatchObject({ projectId: P1, utenProsjekt: false });
    expect(await tl(t.id)).toMatchObject({ projectId: P1, utenProsjekt: false, sheetTimerId: r });
  });

  it("føring: tillegg uten prosjekt kobles til en reise uten prosjekt", async () => {
    const sid = await nySedel();
    const r = await reiseUtenProsjekt(sid);
    const ny = await dag().tilfoyTilleggRad({
      sheetId: sid, projectId: null, utenProsjekt: true, tilleggId: TILLEGG_VALGFRITT, antall: 1, sheetTimerId: r, fraDagskort: true,
    } as never);
    expect(await tl((ny as { id: string }).id)).toMatchObject({ projectId: null, utenProsjekt: true, sheetTimerId: r });
  });

  it("føring: tillegg uten prosjekt på fravær eller arbeid avvises fortsatt, ingenting lagres", async () => {
    const sid = await nySedel();
    const f = await fravaer(sid);
    const a = await arbeid(sid);
    for (const timerad of [f, a]) {
      await expect(
        dag().tilfoyTilleggRad({
          sheetId: sid, projectId: null, utenProsjekt: true, tilleggId: TILLEGG_VALGFRITT, antall: 1, sheetTimerId: timerad, fraDagskort: true,
        } as never),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    }
    expect(await prismaTimer.sheetTillegg.count({ where: { sheetId: sid } })).toBe(0);
  });

  it("oppdatering: et tillegg uten prosjekt kobles til reisen, og flyttes ikke til fravær", async () => {
    const sid = await nySedel();
    const r = await reiseUtenProsjekt(sid);
    const f = await fravaer(sid);
    const t = await prismaTimer.sheetTillegg.create({
      data: { sheetId: sid, tilleggId: TILLEGG_VALGFRITT, projectId: null, utenProsjekt: true, antall: 1 },
    });
    await dag().oppdaterTilleggRad({ id: t.id, sheetTimerId: r, fraDagskort: true } as never);
    expect(await tl(t.id)).toMatchObject({ projectId: null, sheetTimerId: r });
    await dag().oppdaterTilleggRad({ id: t.id, antall: 2, fraDagskort: true } as never);
    expect(await tl(t.id)).toMatchObject({ projectId: null, sheetTimerId: r });
    await expect(dag().oppdaterTilleggRad({ id: t.id, sheetTimerId: f, fraDagskort: true } as never)).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
    expect(await tl(t.id)).toMatchObject({ sheetTimerId: r });
  });

  it("syncBatch: telefonen sender tillegget uten kobling — koblingen til reisen står", async () => {
    const dato = nyDato();
    const sid = await nySedel("draft", dato);
    const r = await reiseUtenProsjekt(sid);
    const t = await prismaTimer.sheetTillegg.create({
      data: { sheetId: sid, sheetTimerId: r, tilleggId: TILLEGG_VALGFRITT, projectId: null, utenProsjekt: true, antall: 1 },
    });
    const svar = await dag().syncBatch({
      sedler: [
        {
          clientUuid: sid, projectId: null, aktivitetId: AKT, dato, status: "draft", pauseMin: 0,
          timer: [{
            id: r, lonnsartId: ORD, aktivitetId: AKT, timer: 1, fraTid: "10:00", tilTid: "11:00",
            pauseMin: 0, utenProsjekt: true, erReise: true, reiseKilde: "manuell",
          }],
          tillegg: [{ id: t.id, tilleggId: TILLEGG_VALGFRITT, antall: 1 }],
          maskiner: [], utlegg: [],
        },
      ] as never,
    });
    expect(svar.resultater[0]!.resultat).not.toBe("avvist");
    expect(await tl(t.id)).toMatchObject({ projectId: null, utenProsjekt: true, sheetTimerId: r });
  });
});

describe("VAKTTEST 2026-11-30 (Kenneth: «b») — RETUR KØ V5: serversperrene for koblingen uten prosjekt", () => {
  const foer = (sheetId: string, sheetTimerId: string) =>
    dag().tilfoyTilleggRad({
      sheetId, projectId: null, utenProsjekt: true, tilleggId: TILLEGG_VALGFRITT, antall: 1, sheetTimerId, fraDagskort: true,
    } as never);

  it("V1: reise uten prosjekt på en annen sedel avvises, ingenting lagres", async () => {
    const sid = await nySedel();
    const annen = await nySedel();
    const r = await reiseUtenProsjekt(annen);
    await expect(foer(sid, r)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(await prismaTimer.sheetTillegg.count({ where: { sheetId: { in: [sid, annen] } } })).toBe(0);
  });

  it("V1: erstattet reise uten prosjekt avvises, ingenting lagres", async () => {
    const sid = await nySedel();
    const r = await reiseUtenProsjekt(sid);
    await prismaTimer.sheetTimer.update({ where: { id: r }, data: { attestertStatus: "erstattet" } });
    await expect(foer(sid, r)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(await prismaTimer.sheetTillegg.count({ where: { sheetId: sid } })).toBe(0);
  });

  it("V2: sync — et tillegg uten prosjekt som står på et fravær (ikke en reise), mister koblingen", async () => {
    // `sikreTimeradKoblingEtterSync`: verken synken eller «Rediger sedel» lar en lagret reise bli
    // fravær (`erReise` følger raden), så tilstanden lages i databasen — kontrollen skal rydde den.
    const dato = nyDato();
    const sid = await nySedel("draft", dato);
    const f = await fravaer(sid);
    const t = await prismaTimer.sheetTillegg.create({
      data: { sheetId: sid, sheetTimerId: f, tilleggId: TILLEGG_VALGFRITT, projectId: null, utenProsjekt: true, antall: 1 },
    });
    const svar = await dag().syncBatch({
      sedler: [
        {
          clientUuid: sid, projectId: null, aktivitetId: AKT, dato, status: "draft", pauseMin: 0,
          timer: [{ id: f, lonnsartId: FRAV, aktivitetId: AKT, timer: 3, pauseMin: 0, utenProsjekt: true }],
          tillegg: [{ id: t.id, tilleggId: TILLEGG_VALGFRITT, antall: 1 }],
          maskiner: [], utlegg: [],
        },
      ] as never,
    });
    expect(svar.resultater[0]!.resultat).not.toBe("avvist");
    expect(await tl(t.id)).toMatchObject({ projectId: null, utenProsjekt: true, sheetTimerId: null });
  });

  it("V3: «Rediger sedel» deler «Valgfritt»-tillegget — den nye delen arver koblingen til reisen uten prosjekt", async () => {
    // Bare `pending`-rader redigeres; reisen er attestert og står, tillegget er til retting.
    const sid = await nySedel("sent");
    const r = await reiseUtenProsjekt(sid);
    await prismaTimer.sheetTimer.update({ where: { id: r }, data: { attestertStatus: "attestert" } });
    const t = await prismaTimer.sheetTillegg.create({
      data: {
        sheetId: sid, sheetTimerId: r, tilleggId: TILLEGG_VALGFRITT, projectId: null, utenProsjekt: true, antall: 3,
        attestertStatus: "pending",
      },
    });
    await dag(FADMIN).redigerSedelRader({
      sheetId: sid,
      nyeRader: {
        timer: [],
        tillegg: [
          { originalId: t.id, projectId: null, tilleggId: TILLEGG_VALGFRITT, antall: 1, kommentar: null },
          { originalId: t.id, projectId: null, tilleggId: TILLEGG_VALGFRITT, antall: 2, kommentar: null },
        ],
        maskin: [],
      },
    } as never);
    const gjeldende = await prismaTimer.sheetTillegg.findMany({
      where: { sheetId: sid, attestertStatus: { not: "erstattet" } },
    });
    expect(gjeldende).toHaveLength(2);
    const ny = gjeldende.find((g) => g.id !== t.id);
    expect(ny).toMatchObject({ projectId: null, utenProsjekt: true, parentRadId: t.id, sheetTimerId: r });
    expect(Number(ny!.antall)).toBe(2);
    expect(await tl(t.id)).toMatchObject({ sheetTimerId: r });
  });
});

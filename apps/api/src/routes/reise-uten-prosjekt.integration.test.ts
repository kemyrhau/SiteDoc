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
const ORD = id("41");
const FRAV = id("42");
const AKT = id("44");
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
/** Unik dato pr. sedel, i desember 2026 (RU5 spør på den perioden). */
function nyDato(): string {
  return new Date(Date.UTC(2026, 11, 1) + datoTeller++ * 86_400_000).toISOString().slice(0, 10);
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
  await prismaTimer.lonnsart.deleteMany({ where: { id: { in: [ORD, FRAV] } } });
  await prismaTimer.aktivitet.deleteMany({ where: { id: AKT } });
  await prisma.activity.deleteMany({ where: { actorUserId: { in: BRUKERE } } });
  await prisma.byggeplass.deleteMany({ where: { id: BYGGEPLASS_1 } });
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
  await prisma.byggeplass.create({ data: { id: BYGGEPLASS_1, projectId: P1, name: "Reise B1" } });
  await prismaTimer.lonnsart.createMany({
    data: [
      { id: ORD, organizationId: ORG, type: "ordinaer", navn: "Timelønn", erStandardvalg: true, aktiv: true },
      { id: FRAV, organizationId: ORG, type: "fravaer", navn: "Egenmelding", aktiv: true },
    ],
  });
  await prismaTimer.aktivitet.create({ data: { id: AKT, organizationId: ORG, navn: "Kurs" } });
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
    await arbeid(sid, P1);
    const r = await reiseUtenProsjekt(sid);
    expect((await dag(LEDER).hentForAttestering({ id: sid })).fravaerKanAttesteres).toBe(true);
    await dag(LEDER).attesterRader({ radIder: { timerIder: [r] } });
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

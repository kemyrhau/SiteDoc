import { randomUUID } from "node:crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@sitedoc/db";
import { prismaTimer } from "@sitedoc/db-timer";
import { prismaMaskin } from "@sitedoc/db-maskin";
import { prismaVarelager } from "@sitedoc/db-varelager";
import { dagsseddelRouter } from "./dagsseddel";

/**
 * B118 (Kenneth 2026-12-06 «vi må attestere pr dag -> en prosjektleder som attesterer sine
 * prosjekter, får sine rader merket med godkjent. … Neste attestator får attesterte rader ferdig
 * merket … men må attestere dagen sin også for egne prosjeter»). Mot EKTE Postgres (lokal
 * engangs-DB, aldri test/prod). Faste id-er med prefiks b1180000; alt ryddes.
 *
 * D1  Leder A attesterer dagen (attesterDager): bare hans linjer blir attestert; dagen står sendt.
 * D2  Dagsvakten: attesterRader med et utsnitt av lederens egne ventende linjer gir
 *     PRECONDITION_FAILED «Attester hele dagen»; alle egne linjer går gjennom.
 * D3  To ledere i rekke: når leder B har attestert sin del, blir dagen «accepted».
 * D4  En erstattet linje holder ikke dagen åpen — dagen blir «accepted».
 * D5  Firma-admin via attesterDager: alle linjer, også fravær uten prosjekt → «accepted».
 * D6  Dag uten lederens linjer hoppes over (hoppetOver); bare slike dager → nøkkelfeil.
 * D8  «Attester uke» (Kenneth 2026-12-17): ukas dager i ett kall — lederens dager attesteres,
 *     en dag uten hans linjer og en attestert dag hoppes over, uten feil.
 * D7  GATE R vilkår 1 (R4/R7): dag med timer, tillegg og maskinlinje.
 *     (a) attesterDager attesterer alle tre artene → «accepted» (R4: tillegg-løkka i ventendeMedRett).
 *     (b) attesterRader med bare timerne → «Attester hele dagen.» (R7: dagsvakten ser alle artene).
 */

const id = (n: string) => `b1180000-0000-4000-8000-0000000000${n}`;
const ORG = id("01");
const ANSATT = id("02");
const LEDER_A = id("03"); // admin på P1
const LEDER_B = id("04"); // admin på P2
const FADMIN = id("05");
const P1 = id("11");
const P2 = id("12");
const ORD = id("41");
const FRAV = id("42");
const AKT = id("43");
const TILLEGG = id("44");
const MASKIN = id("51"); // svak FK til maskin.equipment

const BRUKERE = [ANSATT, LEDER_A, LEDER_B, FADMIN];
const PROSJEKTER = [P1, P2];
const NR = randomUUID().slice(0, 8);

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
async function nySedel() {
  const sid = randomUUID();
  await prismaTimer.dailySheet.create({
    data: {
      id: sid,
      clientUuid: sid,
      organizationId: ORG,
      userId: ANSATT,
      registrertAvUserId: ANSATT,
      aktivitetId: AKT,
      dato: new Date(Date.UTC(2026, 10, 2) + datoTeller++ * 86_400_000),
      status: "sent",
    },
  });
  return sid;
}
// Hver linje får sitt eget tidsrom, så ingen overlapper.
async function arbeid(sheetId: string, projectId: string, fra: string, til: string, attestertStatus = "pending") {
  const r = await prismaTimer.sheetTimer.create({
    data: { sheetId, projectId, lonnsartId: ORD, aktivitetId: AKT, fraTid: fra, tilTid: til, timer: 1, attestertStatus },
  });
  return r.id;
}
async function fravaer(sheetId: string) {
  const r = await prismaTimer.sheetTimer.create({
    data: { sheetId, projectId: null, utenProsjekt: true, lonnsartId: FRAV, aktivitetId: AKT, timer: 1 },
  });
  return r.id;
}
async function tillegg(sheetId: string, projectId: string) {
  return (await prismaTimer.sheetTillegg.create({ data: { sheetId, tilleggId: TILLEGG, projectId, antall: 1 } })).id;
}
async function maskin(sheetId: string, projectId: string) {
  return (
    await prismaTimer.sheetMachine.create({
      data: { sheetId, vehicleId: MASKIN, projectId, timer: 2, fraTid: "10:00", tilTid: "12:00" },
    })
  ).id;
}
const artStatus = async (tilleggId: string, maskinId: string) => [
  (await prismaTimer.sheetTillegg.findUniqueOrThrow({ where: { id: tilleggId }, select: { attestertStatus: true } })).attestertStatus,
  (await prismaTimer.sheetMachine.findUniqueOrThrow({ where: { id: maskinId }, select: { attestertStatus: true } })).attestertStatus,
];
const status = async (sheetId: string) =>
  (await prismaTimer.dailySheet.findUniqueOrThrow({ where: { id: sheetId }, select: { status: true } })).status;
const radStatus = async (ider: string[]) =>
  (await prismaTimer.sheetTimer.findMany({ where: { id: { in: ider } }, select: { id: true, attestertStatus: true } }))
    .sort((a, b) => ider.indexOf(a.id) - ider.indexOf(b.id))
    .map((r) => r.attestertStatus);

async function ryddOpp() {
  const sedler = await prismaTimer.dailySheet.findMany({ where: { userId: { in: BRUKERE } }, select: { id: true } });
  const sids = sedler.map((s) => s.id);
  if (sids.length > 0) {
    for (const t of ["sheet_timer_forslag", "sheet_rad_historikk", "sheet_machines", "sheet_tillegg", "sheet_utlegg", "sheet_timer"]) {
      await prismaTimer.$executeRawUnsafe(`DELETE FROM "timer"."${t}" WHERE sheet_id = ANY($1::text[])`, sids);
    }
    await prismaTimer.dailySheet.deleteMany({ where: { id: { in: sids } } });
  }
  await prismaTimer.tillegg.deleteMany({ where: { id: TILLEGG } });
  await prismaTimer.lonnsart.deleteMany({ where: { id: { in: [ORD, FRAV] } } });
  await prismaTimer.aktivitet.deleteMany({ where: { id: AKT } });
  await prisma.activity.deleteMany({ where: { actorUserId: { in: BRUKERE } } });
  await prisma.projectOrganization.deleteMany({ where: { projectId: { in: PROSJEKTER } } });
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
      { id: ANSATT, email: "b118-ansatt@sitedoc.test", name: "Ansatt", role: "user" },
      { id: LEDER_A, email: "b118-leder-a@sitedoc.test", name: "Leder A", role: "user" },
      { id: LEDER_B, email: "b118-leder-b@sitedoc.test", name: "Leder B", role: "user" },
      { id: FADMIN, email: "b118-fadmin@sitedoc.test", name: "Lønn", role: "user" },
    ],
  });
  await prisma.organization.create({ data: { id: ORG, name: "B118-firma" } });
  await prisma.organizationMember.createMany({
    data: [
      { userId: ANSATT, organizationId: ORG, status: "aktiv" },
      { userId: LEDER_A, organizationId: ORG, status: "aktiv" },
      { userId: LEDER_B, organizationId: ORG, status: "aktiv" },
      { userId: FADMIN, organizationId: ORG, status: "aktiv", firmaRoller: ["firma_admin"] },
    ],
  });
  await prisma.organizationModule.create({ data: { organizationId: ORG, moduleSlug: "timer", status: "aktiv" } });
  await prisma.organizationSetting.create({ data: { organizationId: ORG } });
  await prisma.project.createMany({
    data: [
      { id: P1, projectNumber: `B118-1-${NR}`, name: "Bygg A", primaryOrganizationId: ORG },
      { id: P2, projectNumber: `B118-2-${NR}`, name: "Bygg B", primaryOrganizationId: ORG },
    ],
  });
  await prisma.projectOrganization.createMany({ data: PROSJEKTER.map((p) => ({ projectId: p, organizationId: ORG })) });
  await prisma.projectMember.createMany({
    data: [
      { userId: ANSATT, projectId: P1, role: "member" },
      { userId: ANSATT, projectId: P2, role: "member" },
      { userId: LEDER_A, projectId: P1, role: "admin" },
      { userId: LEDER_B, projectId: P2, role: "admin" },
    ],
  });
  await prisma.projectModule.createMany({
    data: PROSJEKTER.map((p) => ({ projectId: p, moduleSlug: "timer", organizationId: ORG, status: "aktiv" })),
  });
  await prismaTimer.lonnsart.createMany({
    data: [
      { id: ORD, organizationId: ORG, type: "ordinaer", navn: "Timelønn", erStandardvalg: true, aktiv: true },
      { id: FRAV, organizationId: ORG, type: "fravaer", navn: "Egenmelding", aktiv: true },
    ],
  });
  await prismaTimer.aktivitet.create({ data: { id: AKT, organizationId: ORG, navn: "Grunnarbeid" } });
  await prismaTimer.tillegg.create({ data: { id: TILLEGG, organizationId: ORG, navn: "Smuss", type: "avhuking" } });
}

beforeAll(async () => {
  await ryddOpp();
  await seed();
});
afterAll(ryddOpp);

describe("B118 — attestering pr. dag mot ekte Postgres", () => {
  it("D1 + D3: leder A attesterer dagen sin del; dagen står sendt til leder B har tatt sin — da «accepted»", async () => {
    const s = await nySedel();
    const a1 = await arbeid(s, P1, "07:00", "08:00");
    const a2 = await arbeid(s, P1, "08:00", "09:00");
    const b1 = await arbeid(s, P2, "09:00", "10:00");
    const svarA = await dag(LEDER_A).attesterDager({ sheetIds: [s] });
    expect(svarA.antallAttestert).toBe(2);
    expect(svarA.hoppetOver).toEqual([]);
    expect(await radStatus([a1, a2, b1])).toEqual(["attestert", "attestert", "pending"]);
    expect(await status(s)).toBe("sent");
    const svarB = await dag(LEDER_B).attesterDager({ sheetIds: [s] });
    expect(svarB.ferdigeSedler).toEqual([s]);
    expect(await radStatus([a1, a2, b1])).toEqual(["attestert", "attestert", "attestert"]);
    expect(await status(s)).toBe("accepted");
  });

  it("D2: attesterRader med et utsnitt av egne ventende linjer avvises; hele dagen går gjennom", async () => {
    const s = await nySedel();
    const a1 = await arbeid(s, P1, "07:00", "08:00");
    const a2 = await arbeid(s, P1, "08:00", "09:00");
    const b1 = await arbeid(s, P2, "09:00", "10:00");
    await expect(dag(LEDER_A).attesterRader({ radIder: { timerIder: [a1], tilleggIder: [], maskinIder: [] } })).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
      message: "Attester hele dagen.",
      cause: expect.objectContaining({ feilNokkel: "timer.feil.attesterHeleDagen" }),
    });
    expect(await radStatus([a1, a2, b1])).toEqual(["pending", "pending", "pending"]);
    // Linja på leder Bs prosjekt er ikke hans — den skal ikke med, og hindrer ikke.
    await dag(LEDER_A).attesterRader({ radIder: { timerIder: [a1, a2], tilleggIder: [], maskinIder: [] } });
    expect(await radStatus([a1, a2, b1])).toEqual(["attestert", "attestert", "pending"]);
  });

  it("D4: en erstattet linje holder ikke dagen åpen", async () => {
    const s = await nySedel();
    const gammel = await arbeid(s, P1, "07:00", "08:00", "erstattet");
    const ny = await arbeid(s, P1, "07:00", "08:30");
    await dag(LEDER_A).attesterDager({ sheetIds: [s] });
    expect(await radStatus([gammel, ny])).toEqual(["erstattet", "attestert"]);
    expect(await status(s)).toBe("accepted");
  });

  it("D5: firma-admin attesterer hele dagen via attesterDager, også fravær uten prosjekt", async () => {
    const s = await nySedel();
    const a1 = await arbeid(s, P1, "07:00", "08:00");
    const b1 = await arbeid(s, P2, "08:00", "09:00");
    const f = await fravaer(s);
    const svar = await dag(FADMIN).attesterDager({ sheetIds: [s] });
    expect(svar.antallAttestert).toBe(3);
    expect(await radStatus([a1, b1, f])).toEqual(["attestert", "attestert", "attestert"]);
    expect(await status(s)).toBe("accepted");
  });

  it("D6: dag uten lederens linjer hoppes over; bare slike dager gir nøkkelfeil", async () => {
    const medA = await nySedel();
    await arbeid(medA, P1, "07:00", "08:00");
    const utenA = await nySedel();
    const b1 = await arbeid(utenA, P2, "07:00", "08:00");
    const svar = await dag(LEDER_A).attesterDager({ sheetIds: [medA, utenA] });
    expect(svar.hoppetOver).toEqual([utenA]);
    expect(await radStatus([b1])).toEqual(["pending"]);
    await expect(dag(LEDER_A).attesterDager({ sheetIds: [utenA] })).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
      message: "Ingen linjer å attestere på dagen.",
      cause: expect.objectContaining({ feilNokkel: "timer.feil.ingenLinjerAaAttestere" }),
    });
  });

  it("D8: «Attester uke» — ukas dager i ett kall; dag uten lederens linjer og attestert dag hoppes over", async () => {
    const egne = [await nySedel(), await nySedel(), await nySedel()];
    const egneRader = [];
    for (const s of egne) egneRader.push(await arbeid(s, P1, "07:00", "08:00"));
    const andres = await nySedel();
    const b1 = await arbeid(andres, P2, "07:00", "08:00");
    const ferdig = await nySedel();
    await arbeid(ferdig, P1, "07:00", "08:00", "attestert");
    await prismaTimer.dailySheet.update({ where: { id: ferdig }, data: { status: "accepted" } });
    const svar = await dag(LEDER_A).attesterDager({ sheetIds: [...egne, andres, ferdig] });
    expect(svar.antallAttestert).toBe(3);
    expect([...svar.hoppetOver].sort()).toEqual([andres, ferdig].sort());
    expect(await radStatus(egneRader)).toEqual(["attestert", "attestert", "attestert"]);
    for (const s of egne) expect(await status(s)).toBe("accepted");
    expect(await radStatus([b1])).toEqual(["pending"]);
    expect(await status(andres)).toBe("sent");
  });

  it("D7a (GATE R, R4): attesterDager attesterer timer, tillegg og maskinlinje — dagen blir «accepted»", async () => {
    const s = await nySedel();
    const t = await arbeid(s, P1, "07:00", "08:00");
    const ti = await tillegg(s, P1);
    const m = await maskin(s, P1);
    const svar = await dag(LEDER_A).attesterDager({ sheetIds: [s] });
    expect(svar.antallAttestert).toBe(3);
    expect(await radStatus([t])).toEqual(["attestert"]);
    expect(await artStatus(ti, m)).toEqual(["attestert", "attestert"]);
    expect(await status(s)).toBe("accepted");
  });

  it("D7b (GATE R, R7): attesterRader med bare timerne, mens dagen har egne tillegg og maskinlinje, avvises", async () => {
    const s = await nySedel();
    const t = await arbeid(s, P1, "07:00", "08:00");
    const ti = await tillegg(s, P1);
    const m = await maskin(s, P1);
    await expect(
      dag(LEDER_A).attesterRader({ radIder: { timerIder: [t], tilleggIder: [], maskinIder: [] } }),
    ).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
      message: "Attester hele dagen.",
      cause: expect.objectContaining({ feilNokkel: "timer.feil.attesterHeleDagen" }),
    });
    expect(await radStatus([t])).toEqual(["pending"]);
    expect(await artStatus(ti, m)).toEqual(["pending", "pending"]);
    expect(await status(s)).toBe("sent");
  });
});

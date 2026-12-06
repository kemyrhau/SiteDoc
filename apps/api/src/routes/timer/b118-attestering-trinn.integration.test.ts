import { randomUUID } from "node:crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@sitedoc/db";
import { prismaTimer } from "@sitedoc/db-timer";
import { prismaMaskin } from "@sitedoc/db-maskin";
import { prismaVarelager } from "@sitedoc/db-varelager";
import { dagsseddelRouter } from "./dagsseddel";
import { rapportRouter } from "./rapport";
import { organisasjonRouter } from "../organisasjon";

/**
 * B118 leveranse 2 (Kenneth 2026-12-06, S2 B «Rekkefølge for attestering»; SVAR orkestrator
 * 2026-12-06). Mot EKTE Postgres (lokal engangs-DB, aldri test/prod). Prefiks b1182000; alt ryddes.
 *
 * T0  Firma UTEN innstillingsrad attesterer i ett trinn: siste linje → «accepted» (stille tomhet).
 * T1  To trinn: begge prosjektledere gir «sent»; lønnsansvarlig (firma-admin) via attesterDager
 *     gir «accepted» med seg selv som attestant, også når ingen egne linjer gjenstår.
 * T2  Lønnseksporten tar linjene først når dagen er «accepted» (to trinn).
 * T3  gjenaapneRader: prosjektleder kan trekke tilbake før trinn 2, ikke etter.
 * T4  Overlappvakten (B88/A-4) gjelder trinn 2.
 * T5  Bytte To → Ett: «Klar for lønn»-dagene blir «accepted» med attestanten og tiden for den
 *     SIST attesterte linja — aldri den som bytter. Dager med ventende linjer eller uavklart
 *     overlapp røres ikke.
 * S11 (GATE S) Normtak-sperren (B88) gjelder trinn 2: en «Klar for lønn»-dag i brudd avvises, står «sent».
 * S12 (GATE S) Lønnsansvarlig kan ikke attestere sin egen «Klar for lønn»-dag.
 * S9  (GATE S) Eldre app: `attester({id})` fra prosjektleder med to trinn gir «sent», ikke «accepted».
 */

const id = (n: string) => `b1182000-0000-4000-8000-0000000000${n}`;
const ORG = id("01");
const ANSATT = id("02");
const LEDER_A = id("03"); // admin på P1
const LEDER_B = id("04"); // admin på P2
const FADMIN = id("05");
const P1 = id("11");
const P2 = id("12");
const ORD = id("41");
const AKT = id("43");
const EGEN = id("44"); // Egenmelding — fravær med tak (fravaerNormtak default true)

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

const FORSTE_DATO = Date.UTC(2026, 10, 2);
let datoTeller = 0;
async function nySedel(userId = ANSATT) {
  const sid = randomUUID();
  await prismaTimer.dailySheet.create({
    data: {
      id: sid,
      clientUuid: sid,
      organizationId: ORG,
      userId,
      registrertAvUserId: userId,
      aktivitetId: AKT,
      dato: new Date(FORSTE_DATO + datoTeller++ * 86_400_000),
      status: "sent",
    },
  });
  return sid;
}
async function arbeid(sheetId: string, projectId: string, fra: string, til: string) {
  const r = await prismaTimer.sheetTimer.create({
    data: { sheetId, projectId, lonnsartId: ORD, aktivitetId: AKT, fraTid: fra, tilTid: til, timer: 1 },
  });
  return r.id;
}
/** Linje som alt er attestert i trinn 1 (rå — prosedyren ville stoppet på normtaket i trinn 1). */
async function attestertLinje(sheetId: string, data: { projectId: string | null; lonnsartId: string; timer: number; fra?: string; til?: string }) {
  const r = await prismaTimer.sheetTimer.create({
    data: {
      sheetId,
      projectId: data.projectId,
      utenProsjekt: data.projectId === null,
      lonnsartId: data.lonnsartId,
      aktivitetId: AKT,
      fraTid: data.fra ?? null,
      tilTid: data.til ?? null,
      timer: data.timer,
      attestertStatus: "attestert",
      attestertAvUserId: LEDER_A,
      attestertVed: new Date(),
    },
  });
  return r.id;
}
const sedel = (sheetId: string) =>
  prismaTimer.dailySheet.findUniqueOrThrow({
    where: { id: sheetId },
    select: { status: true, attestertAvUserId: true, attestertVed: true },
  });
async function settTrinn(trinn: "ett" | "to" | null) {
  await prisma.organizationSetting.deleteMany({ where: { organizationId: ORG } });
  if (trinn) await prisma.organizationSetting.create({ data: { organizationId: ORG, attesteringTrinn: trinn } });
}
/** En dag der begge prosjektlederne har attestert sin del (to trinn): «Klar for lønn». */
async function klarDag() {
  const s = await nySedel();
  const a = await arbeid(s, P1, "07:00", "08:00");
  const b = await arbeid(s, P2, "08:00", "09:00");
  await dag(LEDER_A).attesterDager({ sheetIds: [s] });
  await dag(LEDER_B).attesterDager({ sheetIds: [s] });
  return { s, a, b };
}

async function ryddOpp() {
  const sedler = await prismaTimer.dailySheet.findMany({ where: { userId: { in: BRUKERE } }, select: { id: true } });
  const sids = sedler.map((s) => s.id);
  if (sids.length > 0) {
    for (const t of ["sheet_timer_forslag", "sheet_rad_historikk", "sheet_machines", "sheet_tillegg", "sheet_utlegg", "sheet_timer"]) {
      await prismaTimer.$executeRawUnsafe(`DELETE FROM "timer"."${t}" WHERE sheet_id = ANY($1::text[])`, sids);
    }
    await prismaTimer.dailySheet.deleteMany({ where: { id: { in: sids } } });
  }
  await prismaTimer.lonnsart.deleteMany({ where: { id: { in: [ORD, EGEN] } } });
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
      { id: ANSATT, email: "b1182-ansatt@sitedoc.test", name: "Ansatt", role: "user" },
      { id: LEDER_A, email: "b1182-leder-a@sitedoc.test", name: "Leder A", role: "user" },
      { id: LEDER_B, email: "b1182-leder-b@sitedoc.test", name: "Leder B", role: "user" },
      { id: FADMIN, email: "b1182-fadmin@sitedoc.test", name: "Lønn", role: "user" },
    ],
  });
  await prisma.organization.create({ data: { id: ORG, name: "B118-trinn-firma" } });
  await prisma.organizationMember.createMany({
    data: [
      { userId: ANSATT, organizationId: ORG, status: "aktiv" },
      { userId: LEDER_A, organizationId: ORG, status: "aktiv" },
      { userId: LEDER_B, organizationId: ORG, status: "aktiv" },
      { userId: FADMIN, organizationId: ORG, status: "aktiv", firmaRoller: ["firma_admin"] },
    ],
  });
  await prisma.organizationModule.create({ data: { organizationId: ORG, moduleSlug: "timer", status: "aktiv" } });
  await prisma.project.createMany({
    data: [
      { id: P1, projectNumber: `B1182-1-${NR}`, name: "Bygg A", primaryOrganizationId: ORG },
      { id: P2, projectNumber: `B1182-2-${NR}`, name: "Bygg B", primaryOrganizationId: ORG },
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
      { id: EGEN, organizationId: ORG, type: "fravaer", navn: "Egenmelding", aktiv: true },
    ],
  });
  await prismaTimer.aktivitet.create({ data: { id: AKT, organizationId: ORG, navn: "Grunnarbeid" } });
}

beforeAll(async () => {
  await ryddOpp();
  await seed();
});
afterAll(ryddOpp);

describe("B118 leveranse 2 — rekkefølge for attestering mot ekte Postgres", () => {
  it("T0: firma uten innstillingsrad attesterer i ett trinn — siste linje gjør dagen «accepted»", async () => {
    await settTrinn(null);
    const s = await nySedel();
    await arbeid(s, P1, "07:00", "08:00");
    await arbeid(s, P2, "08:00", "09:00");
    await dag(LEDER_A).attesterDager({ sheetIds: [s] });
    expect((await sedel(s)).status).toBe("sent");
    await dag(LEDER_B).attesterDager({ sheetIds: [s] });
    const etter = await sedel(s);
    expect(etter.status).toBe("accepted");
    expect(etter.attestertAvUserId).toBe(LEDER_B);
  });

  it("T1: to trinn — prosjektlederne gir «sent», lønnsansvarlig attesterer dagen med sitt navn", async () => {
    await settTrinn("to");
    const { s } = await klarDag();
    const klar = await sedel(s);
    expect(klar.status).toBe("sent");
    expect(klar.attestertAvUserId).toBeNull();
    const svar = await dag(FADMIN).attesterDager({ sheetIds: [s] });
    expect(svar.hoppetOver).toEqual([]);
    expect(svar.ferdigeSedler).toEqual([s]);
    const etter = await sedel(s);
    expect(etter.status).toBe("accepted");
    expect(etter.attestertAvUserId).toBe(FADMIN);
  });

  it("T1b: to trinn — lønnsansvarlig først tar alle linjene og dagen på én gang", async () => {
    await settTrinn("to");
    const s = await nySedel();
    await arbeid(s, P1, "07:00", "08:00");
    await arbeid(s, P2, "08:00", "09:00");
    await dag(FADMIN).attesterDager({ sheetIds: [s] });
    expect((await sedel(s)).status).toBe("accepted");
  });

  it("T1c: to trinn — en prosjektleder på en «Klar for lønn»-dag har ingenting å attestere", async () => {
    await settTrinn("to");
    const { s } = await klarDag();
    await expect(dag(LEDER_A).attesterDager({ sheetIds: [s] })).rejects.toMatchObject({
      cause: expect.objectContaining({ feilNokkel: "timer.feil.ingenLinjerAaAttestere" }),
    });
    expect((await sedel(s)).status).toBe("sent");
  });

  it("T2: to trinn — lønnseksporten tar linjene først når dagen er attestert", async () => {
    await settTrinn("to");
    const { s, a, b } = await klarDag();
    const rapport = rapportRouter.createCaller(ctx(FADMIN));
    const dato = new Date(FORSTE_DATO + (datoTeller - 1) * 86_400_000).toISOString().slice(0, 10);
    const filtre = { organizationId: ORG, fra: dato, til: dato };
    const ider = async () => (await rapport.detaljEksport(filtre)).timerader.map((r) => r.id).sort();
    expect(await ider()).toEqual([]);
    const aggregatFor = await rapport.firmaPeriodeRapport({ ...filtre, kunEksporterbare: true });
    expect(aggregatFor.totalTimer).toBe(0);
    await dag(FADMIN).attesterDager({ sheetIds: [s] });
    expect(await ider()).toEqual([a, b].sort());
    const aggregatEtter = await rapport.firmaPeriodeRapport({ ...filtre, kunEksporterbare: true });
    expect(aggregatEtter.totalTimer).toBe(2);
  });

  it("T3: prosjektleder kan trekke tilbake før trinn 2, ikke etter", async () => {
    await settTrinn("to");
    const { s, a } = await klarDag();
    const ingen = { tilleggIder: [], maskinIder: [] };
    await dag(LEDER_A).gjenaapneRader({ radIder: { timerIder: [a], ...ingen } });
    await dag(LEDER_A).attesterDager({ sheetIds: [s] });
    await dag(FADMIN).attesterDager({ sheetIds: [s] });
    await expect(dag(LEDER_A).gjenaapneRader({ radIder: { timerIder: [a], ...ingen } })).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
      cause: expect.objectContaining({ feilNokkel: "timer.feil.gjenaapneEtterTrinn2" }),
    });
    expect((await sedel(s)).status).toBe("accepted");
    await dag(FADMIN).gjenaapneRader({ radIder: { timerIder: [a], ...ingen } });
    expect((await sedel(s)).status).toBe("sent");
  });

  it("T4: overlappvakten gjelder trinn 2 — dagen blir stående", async () => {
    await settTrinn("to");
    const { s } = await klarDag();
    await prismaTimer.dailySheet.update({ where: { id: s }, data: { konfliktVentendeSiden: new Date() } });
    await expect(dag(FADMIN).attesterDager({ sheetIds: [s] })).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    expect((await sedel(s)).status).toBe("sent");
  });

  it("T5: bytte To → Ett — «Klar for lønn» blir attestert av den som attesterte siste linje", async () => {
    await settTrinn("to");
    const { s, a, b } = await klarDag();
    const t1 = new Date("2026-12-04T10:00:00Z");
    const t2 = new Date("2026-12-05T08:00:00Z");
    await prismaTimer.sheetTimer.update({ where: { id: a }, data: { attestertVed: t2 } });
    await prismaTimer.sheetTimer.update({ where: { id: b }, data: { attestertVed: t1 } });
    // En klar dag med uavklart overlapp attesteres ikke av byttet.
    const { s: konflikt } = await klarDag();
    await prismaTimer.dailySheet.update({ where: { id: konflikt }, data: { konfliktVentendeSiden: new Date() } });
    // En dag med ventende linje er ikke klar og røres ikke.
    const venter = await nySedel();
    await arbeid(venter, P1, "07:00", "08:00");
    await arbeid(venter, P2, "08:00", "09:00");
    await dag(LEDER_A).attesterDager({ sheetIds: [venter] });

    const org = organisasjonRouter.createCaller(ctx(FADMIN));
    expect((await org.tellKlarForLonn({ organizationId: ORG })).antall).toBeGreaterThanOrEqual(1);
    await org.oppdaterSetting({ organizationId: ORG, attesteringTrinn: "ett" });

    const etter = await sedel(s);
    expect(etter.status).toBe("accepted");
    expect(etter.attestertAvUserId).toBe(LEDER_A);
    expect(etter.attestertVed?.toISOString()).toBe(t2.toISOString());
    expect((await sedel(venter)).status).toBe("sent");
    expect((await sedel(konflikt)).status).toBe("sent");
    expect((await org.tellKlarForLonn({ organizationId: ORG })).antall).toBe(0);
    const logg = await prisma.activity.findFirst({
      where: { actorUserId: FADMIN, organizationId: ORG, action: "bytt_attesteringtrinn" },
      select: { payload: true },
    });
    expect(logg?.payload).toMatchObject({ fra: "to", til: "ett", antallDager: expect.any(Number) });
  });

  it("S11 (GATE S): to trinn — en «Klar for lønn»-dag i normtak-brudd avvises for lønnsansvarlig og står «sent»", async () => {
    await settTrinn("to");
    const s = await nySedel();
    // Dagsnorm 7,5 t (default): arbeid 1 t + egenmelding 7,5 t = 8,5 t — brudd. Alle linjer attestert i trinn 1.
    await attestertLinje(s, { projectId: P1, lonnsartId: ORD, timer: 1, fra: "07:00", til: "08:00" });
    await attestertLinje(s, { projectId: null, lonnsartId: EGEN, timer: 7.5 });
    await expect(dag(FADMIN).attesterDager({ sheetIds: [s] })).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
      message: expect.stringMatching(/over dagsnormen 7,5 t/),
    });
    const etter = await sedel(s);
    expect(etter.status).toBe("sent");
    expect(etter.attestertAvUserId).toBeNull();
  });

  it("S12 (GATE S): to trinn — lønnsansvarlig kan ikke attestere sin egen «Klar for lønn»-dag", async () => {
    await settTrinn("to");
    const s = await nySedel(FADMIN);
    await attestertLinje(s, { projectId: P1, lonnsartId: ORD, timer: 1, fra: "07:00", til: "08:00" });
    await expect(dag(FADMIN).attesterDager({ sheetIds: [s] })).rejects.toMatchObject({ code: "FORBIDDEN" });
    const etter = await sedel(s);
    expect(etter.status).toBe("sent");
    expect(etter.attestertAvUserId).toBeNull();
  });

  it("S9 (GATE S): to trinn — eldre app sin attester({id}) fra prosjektleder gir «sent» (Klar for lønn), ikke «accepted»", async () => {
    await settTrinn("to");
    const s = await nySedel();
    const a = await arbeid(s, P1, "07:00", "08:00");
    await dag(LEDER_A).attester({ id: s });
    const etter = await sedel(s);
    expect(etter.status).toBe("sent");
    expect(etter.attestertAvUserId).toBeNull();
    const linje = await prismaTimer.sheetTimer.findUniqueOrThrow({ where: { id: a }, select: { attestertStatus: true, attestertAvUserId: true } });
    expect(linje).toEqual({ attestertStatus: "attestert", attestertAvUserId: LEDER_A });
    // Trinn 2 tar den etterpå.
    await dag(FADMIN).attesterDager({ sheetIds: [s] });
    expect((await sedel(s)).status).toBe("accepted");
  });
});

import { randomUUID } from "node:crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@sitedoc/db";
import { prismaTimer } from "@sitedoc/db-timer";
import { prismaMaskin } from "@sitedoc/db-maskin";
import { prismaVarelager } from "@sitedoc/db-varelager";
import { dagsseddelRouter } from "./timer/dagsseddel";
import { vareforbrukRouter } from "./vareforbruk";
import { sikreKortId } from "../services/timer/kortId";

/**
 * Kenneth 2026-12-06: «Web og server krever ikke beskrivelse i dagskort-modus, mens telefonen gjør
 * det. -> krev beskrivelse» · «Kan vare føres uten timerad?» — «nei». Svar 3 (orkestrator): timerad
 * med vare slettes ikke — «Flytt varen først». Prosjektkort-modus er unntatt og uendret.
 * Mot EKTE Postgres (lokal sandkasse, aldri test/prod). Prefiks 5a5e0d12, ryddes i afterAll.
 */

const id = (n: string) => `5a5e0d12-0000-4000-8000-0000000000${n}`;
const ORG = id("01");
const ORG_PK = id("02");
const USER = id("03");
const USER_PK = id("04");
const P1 = id("11");
const P2 = id("12");
const P_PK = id("13");
const ORD = id("41");
const REISE = id("42");
const AKT = id("43");
const ORD_PK = id("44");
const AKT_PK = id("45");
const VARE = id("61");
const VARE_PK = id("62");

const BRUKERE = [USER, USER_PK];

function ctx(userId: string) {
  return {
    prisma, prismaMaskin, prismaTimer, prismaVarelager, userId, actualUserId: userId,
    imperseringAktiv: false, sessionToken: null, tokenKilde: null, ipAddress: null, userAgent: null,
    req: { log: { info: () => {}, warn: () => {}, error: () => {} } },
    nyttSessionTokenForRespons: { value: null },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;
}
const dag = (u = USER) => dagsseddelRouter.createCaller(ctx(u));
const vare = (u = USER) => vareforbrukRouter.createCaller(ctx(u));

async function ryddOpp() {
  const sids = (await prismaTimer.dailySheet.findMany({ where: { userId: { in: BRUKERE } }, select: { id: true } })).map((s) => s.id);
  if (sids.length > 0) {
    for (const t of ["sheet_timer_forslag", "sheet_rad_historikk", "sheet_machines", "sheet_tillegg", "sheet_utlegg", "sheet_timer"]) {
      await prismaTimer.$executeRawUnsafe(`DELETE FROM "timer"."${t}" WHERE sheet_id = ANY($1::text[])`, sids);
    }
    await prismaTimer.dailySheet.deleteMany({ where: { id: { in: sids } } });
  }
  await prismaVarelager.vareforbruk.deleteMany({ where: { registrertAvUserId: { in: BRUKERE } } });
  await prismaVarelager.vare.deleteMany({ where: { id: { in: [VARE, VARE_PK] } } });
  await prismaTimer.lonnsart.deleteMany({ where: { id: { in: [ORD, REISE, ORD_PK] } } });
  await prismaTimer.aktivitet.deleteMany({ where: { id: { in: [AKT, AKT_PK] } } });
  await prisma.activity.deleteMany({ where: { actorUserId: { in: BRUKERE } } });
  await prisma.projectModule.deleteMany({ where: { projectId: { in: [P1, P2, P_PK] } } });
  await prisma.projectMember.deleteMany({ where: { projectId: { in: [P1, P2, P_PK] } } });
  await prisma.project.deleteMany({ where: { id: { in: [P1, P2, P_PK] } } });
  await prisma.organizationSetting.deleteMany({ where: { organizationId: { in: [ORG, ORG_PK] } } });
  await prisma.organizationModule.deleteMany({ where: { organizationId: { in: [ORG, ORG_PK] } } });
  await prisma.organizationMember.deleteMany({ where: { organizationId: { in: [ORG, ORG_PK] } } });
  await prisma.organization.deleteMany({ where: { id: { in: [ORG, ORG_PK] } } });
  await prisma.user.deleteMany({ where: { id: { in: BRUKERE } } });
}

async function seed() {
  await prisma.user.createMany({
    data: [
      { id: USER, email: "dk-beskr-1@sitedoc.test", name: "Arbeider Dagskort", role: "user" },
      { id: USER_PK, email: "dk-beskr-2@sitedoc.test", name: "Arbeider Prosjektkort", role: "user" },
    ],
  });
  await prisma.organization.createMany({ data: [{ id: ORG, name: "DK firma" }, { id: ORG_PK, name: "PK firma" }] });
  await prisma.organizationMember.createMany({
    data: [
      { userId: USER, organizationId: ORG, status: "aktiv" },
      { userId: USER_PK, organizationId: ORG_PK, status: "aktiv" },
    ],
  });
  await prisma.organizationModule.createMany({
    data: [ORG, ORG_PK].flatMap((o) => [
      { organizationId: o, moduleSlug: "timer", status: "aktiv" },
      { organizationId: o, moduleSlug: "varelager", status: "aktiv" },
    ]),
  });
  await prisma.organizationSetting.createMany({
    data: [
      { organizationId: ORG, reiseLonnsartId: REISE, timerRegistreringsmodus: "dagskort" },
      { organizationId: ORG_PK, timerRegistreringsmodus: "prosjektkort" },
    ],
  });
  await prisma.project.createMany({
    data: [
      { id: P1, projectNumber: "DK-1", name: "DK P1", primaryOrganizationId: ORG },
      { id: P2, projectNumber: "DK-2", name: "DK P2", primaryOrganizationId: ORG },
      { id: P_PK, projectNumber: "PK-9", name: "PK P", primaryOrganizationId: ORG_PK },
    ],
  });
  await prisma.projectMember.createMany({
    data: [
      { userId: USER, projectId: P1, role: "member" },
      { userId: USER, projectId: P2, role: "member" },
      { userId: USER_PK, projectId: P_PK, role: "member" },
    ],
  });
  await prisma.projectModule.createMany({
    data: [
      ...[P1, P2].flatMap((p) => [
        { projectId: p, moduleSlug: "timer", organizationId: ORG, status: "aktiv" },
        { projectId: p, moduleSlug: "varelager", organizationId: ORG, status: "aktiv" },
      ]),
      { projectId: P_PK, moduleSlug: "timer", organizationId: ORG_PK, status: "aktiv" },
      { projectId: P_PK, moduleSlug: "varelager", organizationId: ORG_PK, status: "aktiv" },
    ],
  });
  await prismaTimer.lonnsart.createMany({
    data: [
      { id: ORD, organizationId: ORG, type: "ordinaer", navn: "Timelønn", erStandardvalg: true, aktiv: true },
      { id: REISE, organizationId: ORG, type: "ordinaer", navn: "Reisetid", aktiv: true },
      { id: ORD_PK, organizationId: ORG_PK, type: "ordinaer", navn: "Timelønn", erStandardvalg: true, aktiv: true },
    ],
  });
  await prismaTimer.aktivitet.createMany({
    data: [
      { id: AKT, organizationId: ORG, navn: "Grunnarbeid" },
      { id: AKT_PK, organizationId: ORG_PK, navn: "Grunnarbeid" },
    ],
  });
  await prismaVarelager.vare.createMany({
    data: [
      { id: VARE, organizationId: ORG, navn: "Pukk 6-32", enhet: "tonn" },
      { id: VARE_PK, organizationId: ORG_PK, navn: "Pukk 6-32", enhet: "tonn" },
    ],
  });
}

let teller = 0;
const nyDato = () => new Date(Date.UTC(2026, 9, 1) + teller++ * 86_400_000).toISOString().slice(0, 10);

type Rad = { projectId?: string; beskrivelse?: string | null; erReise?: boolean; fraTid?: string; tilTid?: string };
/** Dag med rader skrevet rett i databasen (som eldre data / telefonen). */
async function lagDag(rader: Rad[], pk = false) {
  const sid = randomUUID();
  const dato = nyDato();
  await prismaTimer.dailySheet.create({
    data: {
      id: sid, clientUuid: sid, organizationId: pk ? ORG_PK : ORG, userId: pk ? USER_PK : USER,
      registrertAvUserId: pk ? USER_PK : USER, aktivitetId: pk ? AKT_PK : AKT, dato: new Date(dato), status: "draft",
    },
  });
  const ider: string[] = [];
  for (const r of rader) {
    const t = await prismaTimer.sheetTimer.create({
      data: {
        sheetId: sid, projectId: r.projectId ?? (pk ? P_PK : P1), lonnsartId: r.erReise ? REISE : pk ? ORD_PK : ORD,
        aktivitetId: pk ? AKT_PK : AKT, fraTid: r.fraTid ?? "07:00", tilTid: r.tilTid ?? "11:00", timer: 4,
        attestertStatus: "pending", erReise: r.erReise ?? false, beskrivelse: r.beskrivelse ?? null,
      },
    });
    ider.push(t.id);
  }
  await sikreKortId(prismaTimer, sid);
  return { sid, dato, ider };
}
const status = async (sid: string) => (await prismaTimer.dailySheet.findUniqueOrThrow({ where: { id: sid } })).status;

beforeAll(async () => {
  await ryddOpp();
  await seed();
});
afterAll(ryddOpp);

describe("Del 1 — beskrivelse kreves ved sending i dagskort-modus", () => {
  it("🔴 arbeidsrad uten tekst: «Send» avvises med manglerBeskrivelseSend, dagen står som kladd", async () => {
    const d = await lagDag([{}]);
    await expect(dag().send({ id: d.sid })).rejects.toThrow(/Mangler beskrivelse på 1 jobb/);
    expect(await status(d.sid)).toBe("draft");
  });
  it("negativkontroll: samme dag med tekst sendes", async () => {
    const d = await lagDag([{ beskrivelse: "Graving" }]);
    await dag().send({ id: d.sid });
    expect(await status(d.sid)).toBe("sent");
  });
  it("🔴 én tekst pr. kombinasjon holder; ny kombinasjon uten tekst sperrer", async () => {
    const ok = await lagDag([{ beskrivelse: "Graving" }, { fraTid: "11:00", tilTid: "15:00" }]);
    await dag().send({ id: ok.sid });
    expect(await status(ok.sid)).toBe("sent");
    const nei = await lagDag([{ beskrivelse: "Graving" }, { projectId: P2, fraTid: "11:00", tilTid: "15:00" }]);
    await expect(dag().send({ id: nei.sid })).rejects.toThrow(/Mangler beskrivelse på 1 jobb/);
  });
  it("🔴 reise krever aldri tekst i dagskort-modus (telefonens regel)", async () => {
    const d = await lagDag([{ beskrivelse: "Graving" }, { erReise: true, fraTid: "06:00", tilTid: "07:00" }]);
    await dag().send({ id: d.sid });
    expect(await status(d.sid)).toBe("sent");
  });
  it("prosjektkort-modus uendret: arbeid uten tekst sperrer fortsatt", async () => {
    const d = await lagDag([{}], true);
    await expect(dag(USER_PK).send({ id: d.sid })).rejects.toThrow(/Mangler beskrivelse/);
  });
});

describe("Del 2 — vare krever timerad i dagskort-modus", () => {
  const ny = (sid: string, dato: string, ekstra: Record<string, unknown> = {}, u = USER, p = P1, v = VARE) =>
    vare(u).opprett({ projectId: p, dato, vareId: v, antall: 2, dagsseddelId: sid, ...ekstra });

  it("🔴 vare på en dag uten timerad avvises, også uten krevTimerad (telefonens kø)", async () => {
    const d = await lagDag([{ beskrivelse: "Graving" }]);
    await expect(ny(d.sid, d.dato)).rejects.toThrow(/Varen må stå på en timerad/);
    await expect(ny(d.sid, d.dato, { sheetTimerId: randomUUID() })).rejects.toThrow(/Varen må stå på en timerad/);
    expect(await prismaVarelager.vareforbruk.count({ where: { dagsseddelId: d.sid } })).toBe(0);
  });
  it("negativkontroll: med gyldig timerad lagres varen koblet", async () => {
    const d = await lagDag([{ beskrivelse: "Graving" }]);
    const r = (await ny(d.sid, d.dato, { sheetTimerId: d.ider[0] })) as { sheetTimerId: string | null };
    expect(r.sheetTimerId).toBe(d.ider[0]);
  });
  it("prosjektkort-modus uendret: vare uten timerad lagres", async () => {
    const d = await lagDag([{ beskrivelse: "Graving" }], true);
    const r = (await ny(d.sid, d.dato, {}, USER_PK, P_PK, VARE_PK)) as { sheetTimerId: string | null };
    expect(r.sheetTimerId).toBeNull();
  });
  it("vare uten dag (prosjektets vareside) er utenfor regelen", async () => {
    const r = (await vare().opprett({ projectId: P1, dato: nyDato(), vareId: VARE, antall: 1 })) as { id: string };
    expect(r.id).toBeTruthy();
  });
  it("🔴 gammel linje uten timerad står, og kan kobles til en arbeidsrad med `oppdater`", async () => {
    const d = await lagDag([{ beskrivelse: "Graving" }]);
    const gammel = await prismaVarelager.vareforbruk.create({
      data: { projectId: P1, dato: new Date(d.dato), vareId: VARE, antall: 3, dagsseddelId: d.sid, registrertAvUserId: USER },
    });
    // Mengden kan rettes uten å koble (gamle linjer blokkerer ingenting).
    await vare().oppdater({ id: gammel.id, antall: 4 });
    // Ugyldig timerad avvises; gyldig kobler.
    await expect(vare().oppdater({ id: gammel.id, sheetTimerId: randomUUID() })).rejects.toThrow(/Varen må stå på en timerad/);
    await vare().oppdater({ id: gammel.id, sheetTimerId: d.ider[0]! });
    const etter = await prismaVarelager.vareforbruk.findUniqueOrThrow({ where: { id: gammel.id } });
    expect(etter.sheetTimerId).toBe(d.ider[0]);
    expect(Number(etter.antall)).toBe(4);
  });
});

describe("Kenneth 2026-12-06 — timerad med vare: kontrollspørsmål ja/nei/flytt varen først", () => {
  it("🔴 «Ja, slett» (`slettVarer`): raden og varen slettes sammen", async () => {
    const d = await lagDag([{ beskrivelse: "Graving" }, { fraTid: "11:00", tilTid: "15:00" }]);
    const v = await vare().opprett({ projectId: P1, dato: d.dato, vareId: VARE, antall: 1, dagsseddelId: d.sid, sheetTimerId: d.ider[1] });
    await dag().fjernTimerRad({ id: d.ider[1]!, slettVarer: true });
    expect(await prismaTimer.sheetTimer.count({ where: { id: d.ider[1] } })).toBe(0);
    expect(await prismaVarelager.vareforbruk.count({ where: { id: v.id } })).toBe(0);
  });
  it("🔴 attestert vare slettes aldri, heller ikke bekreftet; raden står", async () => {
    const d = await lagDag([{ beskrivelse: "Graving" }, { fraTid: "11:00", tilTid: "15:00" }]);
    const v = await vare().opprett({ projectId: P1, dato: d.dato, vareId: VARE, antall: 1, dagsseddelId: d.sid, sheetTimerId: d.ider[1] });
    await prismaVarelager.vareforbruk.update({ where: { id: v.id }, data: { attestertSnapshot: { antall: 1 } } });
    await expect(dag().fjernTimerRad({ id: d.ider[1]!, slettVarer: true })).rejects.toThrow(/attestert/);
    expect(await prismaTimer.sheetTimer.count({ where: { id: d.ider[1] } })).toBe(1);
    expect(await prismaVarelager.vareforbruk.count({ where: { id: v.id } })).toBe(1);
  });
  it("negativkontroll: varen på en annen timerad røres ikke av `slettVarer`", async () => {
    const d = await lagDag([{ beskrivelse: "Graving" }, { fraTid: "11:00", tilTid: "15:00" }]);
    const annen = await vare().opprett({ projectId: P1, dato: d.dato, vareId: VARE, antall: 1, dagsseddelId: d.sid, sheetTimerId: d.ider[0] });
    await dag().fjernTimerRad({ id: d.ider[1]!, slettVarer: true });
    expect(await prismaVarelager.vareforbruk.count({ where: { id: annen.id } })).toBe(1);
  });
});

describe("Uten bekreftelse — timerad med vare slettes ikke i dagskort-modus", () => {
  it("🔴 fjernTimerRad avvises med «flytt varen først»; raden og varen står", async () => {
    const d = await lagDag([{ beskrivelse: "Graving" }]);
    await vare().opprett({ projectId: P1, dato: d.dato, vareId: VARE, antall: 1, dagsseddelId: d.sid, sheetTimerId: d.ider[0] });
    await expect(dag().fjernTimerRad({ id: d.ider[0]! })).rejects.toThrow(/flytt varen til en annen timerad først/);
    expect(await prismaTimer.sheetTimer.count({ where: { id: d.ider[0] } })).toBe(1);
  });
  it("negativkontroll: timerad uten vare slettes", async () => {
    const d = await lagDag([{ beskrivelse: "Graving" }, { fraTid: "11:00", tilTid: "15:00" }]);
    await dag().fjernTimerRad({ id: d.ider[1]! });
    expect(await prismaTimer.sheetTimer.count({ where: { id: d.ider[1] } })).toBe(0);
  });
  it("prosjektkort-modus uendret: raden slettes, varen står", async () => {
    const d = await lagDag([{ beskrivelse: "Graving" }, { beskrivelse: "Mer", fraTid: "11:00", tilTid: "15:00" }], true);
    await prismaVarelager.vareforbruk.create({
      data: { projectId: P_PK, dato: new Date(d.dato), vareId: VARE_PK, antall: 1, dagsseddelId: d.sid, sheetTimerId: d.ider[1], registrertAvUserId: USER_PK },
    });
    await dag(USER_PK).fjernTimerRad({ id: d.ider[1]! });
    expect(await prismaTimer.sheetTimer.count({ where: { id: d.ider[1] } })).toBe(0);
  });
});

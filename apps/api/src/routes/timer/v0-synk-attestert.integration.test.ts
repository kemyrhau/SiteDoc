import { randomUUID } from "node:crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@sitedoc/db";
import { prismaTimer } from "@sitedoc/db-timer";
import { prismaMaskin } from "@sitedoc/db-maskin";
import { prismaVarelager } from "@sitedoc/db-varelager";
import { dagsseddelRouter } from "./dagsseddel";

/**
 * V0 (Kenneth 2026-12-02, B93: «arbeideren må be attestant om å sende tilbake for redigering ->
 * arbeider kan gjenåpne timerad som enda ikke er attestert») — telefonens synk rører aldri en
 * attestert rad. Mot EKTE Postgres (engangs-DB), gjennom `syncBatch` (`createCaller`).
 *
 *  1  Returnert dag: telefonen sender den attesterte linja endret (ny versjon) → linja står som
 *     «attestert» med uendret snapshot, verdier og updatedAt; svaret er `ok` med linja i
 *     `hoppetOver` (telefonen speiler serveren). Den ikke-attesterte linja skrives som før.
 *  2  Eldre app (uten serverVersjon/endretLokalt) sender samme linje → fortsatt `ok`, linja urørt.
 *  3  Attestert tillegg og maskin i payloaden → urørt; ikke-attestert tillegg skrives.
 *  4  Telefonens slettinger (tombstones) av attestert timer, tillegg og maskin → radene står.
 *  5  «erstattet» (attestantens rediger-historikk) behandles likt: urørt.
 *
 * Negativkontroll: på develop `2fe0f717` er 1–5 røde (raden får default «pending», mister
 * snapshot, eller slettes).
 */

const id = (n: string) => `0a700000-0000-4000-8000-0000000000${n}`;
const ARB = id("02");
const ORG = id("01");
const P = id("11");
const TL = id("41");
const AKT = id("44");
const TILLEGG = id("48");
const MASKIN = id("51");
const SNAPSHOT = { lonnsart: { navn: "Timelønn", sats: 412.5 }, attestertAv: "attestant" };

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
const dag = () => dagsseddelRouter.createCaller(ctx(ARB));

let datoTeller = 0;
const nyDato = () => new Date(Date.UTC(2026, 10, 2) + datoTeller++ * 86_400_000);
const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Returnert dag: linje A attestert (07–11), linje B ikke attestert (12–15), tillegg og maskin attestert. */
async function nyDag(laast: "attestert" | "erstattet" = "attestert") {
  const dato = nyDato();
  const sheetId = randomUUID();
  const kortId = randomUUID();
  await prismaTimer.dailySheet.create({
    data: { id: sheetId, clientUuid: sheetId, organizationId: ORG, userId: ARB, registrertAvUserId: ARB, aktivitetId: AKT, dato, status: "returned" },
  });
  const felles = { sheetId, aktivitetId: AKT, projectId: P, kortId, lonnsartId: TL, pauseMin: 0 };
  const a = await prismaTimer.sheetTimer.create({
    data: { ...felles, fraTid: "07:00", tilTid: "11:00", timer: 4, beskrivelse: "Attestert", attestertStatus: laast, attestertSnapshot: SNAPSHOT },
  });
  const b = await prismaTimer.sheetTimer.create({
    data: { ...felles, fraTid: "12:00", tilTid: "15:00", timer: 3, beskrivelse: "Åpen" },
  });
  const tillegg = await prismaTimer.sheetTillegg.create({
    data: { sheetId, tilleggId: TILLEGG, projectId: P, antall: 1, kommentar: "Attestert", kortId, attestertStatus: laast, attestertSnapshot: SNAPSHOT },
  });
  const maskin = await prismaTimer.sheetMachine.create({
    data: { sheetId, vehicleId: MASKIN, projectId: P, timer: 2, fraTid: "07:00", tilTid: "09:00", kortId, attestertStatus: laast, attestertSnapshot: SNAPSHOT },
  });
  return { sheetId, kortId, dato, a, b, tillegg, maskin };
}
type Dag = Awaited<ReturnType<typeof nyDag>>;

const sedel = (d: Dag, ekstra: Record<string, unknown>) => ({
  clientUuid: d.sheetId, projectId: P, aktivitetId: AKT, dato: iso(d.dato), status: "returned" as const,
  pauseMin: 0, timer: [], tillegg: [], maskiner: [], utlegg: [], ...ekstra,
});
async function synk(s: ReturnType<typeof sedel>) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const svar = await dag().syncBatch({ sedler: [s as any] });
  return svar.resultater[0]!;
}
const timerRad = (rid: string, fra: string, til: string, timer: number, ekstra: Record<string, unknown> = {}) => ({
  id: rid, projectId: P, lonnsartId: TL, aktivitetId: AKT, timer, fraTid: fra, tilTid: til, pauseMin: 0, ...ekstra,
});

/** Raden står nøyaktig som før synken: status, snapshot, verdier og updatedAt. */
async function forventUrort(d: Dag, laast = "attestert") {
  const a = await prismaTimer.sheetTimer.findUnique({ where: { id: d.a.id } });
  expect(a).not.toBeNull();
  expect(a!.attestertStatus).toBe(laast);
  expect(a!.attestertSnapshot).toEqual(SNAPSHOT);
  expect([a!.fraTid, a!.tilTid, Number(a!.timer), a!.beskrivelse]).toEqual(["07:00", "11:00", 4, "Attestert"]);
  expect(a!.updatedAt.toISOString()).toBe(d.a.updatedAt.toISOString());
}
async function forventTilleggMaskinUrort(d: Dag, laast = "attestert") {
  const t = await prismaTimer.sheetTillegg.findUnique({ where: { id: d.tillegg.id } });
  const m = await prismaTimer.sheetMachine.findUnique({ where: { id: d.maskin.id } });
  expect(t).not.toBeNull();
  expect(m).not.toBeNull();
  expect([t!.attestertStatus, Number(t!.antall), t!.kommentar]).toEqual([laast, 1, "Attestert"]);
  expect(t!.attestertSnapshot).toEqual(SNAPSHOT);
  expect([m!.attestertStatus, Number(m!.timer), m!.fraTid, m!.tilTid]).toEqual([laast, 2, "07:00", "09:00"]);
  expect(m!.attestertSnapshot).toEqual(SNAPSHOT);
}

async function ryddOpp() {
  const sedler = await prismaTimer.dailySheet.findMany({ where: { userId: ARB }, select: { id: true } });
  const sids = sedler.map((s) => s.id);
  if (sids.length > 0) {
    for (const t of ["sheet_timer_forslag", "sheet_rad_historikk", "sheet_machines", "sheet_tillegg", "sheet_utlegg", "sheet_timer"]) {
      await prismaTimer.$executeRawUnsafe(`DELETE FROM "timer"."${t}" WHERE sheet_id = ANY($1::text[])`, sids);
    }
    await prismaTimer.dailySheet.deleteMany({ where: { id: { in: sids } } });
  }
  await prismaMaskin.equipment.deleteMany({ where: { id: MASKIN } });
  await prismaTimer.tillegg.deleteMany({ where: { id: TILLEGG } });
  await prismaTimer.lonnsart.deleteMany({ where: { id: TL } });
  await prismaTimer.aktivitet.deleteMany({ where: { id: AKT } });
  await prisma.activity.deleteMany({ where: { actorUserId: ARB } });
  await prisma.projectModule.deleteMany({ where: { projectId: P } });
  await prisma.projectMember.deleteMany({ where: { projectId: P } });
  await prisma.project.deleteMany({ where: { id: P } });
  await prisma.organizationSetting.deleteMany({ where: { organizationId: ORG } });
  await prisma.organizationModule.deleteMany({ where: { organizationId: ORG } });
  await prisma.organizationMember.deleteMany({ where: { organizationId: ORG } });
  await prisma.organization.deleteMany({ where: { id: ORG } });
  await prisma.user.deleteMany({ where: { id: ARB } });
}

beforeAll(async () => {
  await ryddOpp();
  await prisma.user.create({ data: { id: ARB, email: "v0-arbeider@sitedoc.test", name: "Arbeider V0", role: "user" } });
  await prisma.organization.create({ data: { id: ORG, name: "V0-firma" } });
  await prisma.organizationMember.create({ data: { userId: ARB, organizationId: ORG, status: "aktiv" } });
  await prisma.organizationModule.createMany({
    data: ["timer", "maskin"].map((moduleSlug) => ({ organizationId: ORG, moduleSlug, status: "aktiv" })),
  });
  await prisma.organizationSetting.create({ data: { organizationId: ORG, timerRegistreringsmodus: "prosjektkort" } });
  await prisma.project.create({ data: { id: P, projectNumber: "V0-1", name: "V0 prosjekt", primaryOrganizationId: ORG } });
  await prisma.projectModule.create({ data: { projectId: P, moduleSlug: "timer", organizationId: ORG, status: "aktiv" } });
  await prisma.projectMember.create({ data: { userId: ARB, projectId: P, role: "member" } });
  await prismaTimer.lonnsart.create({
    data: { id: TL, organizationId: ORG, type: "ordinaer", navn: "Timelønn", erStandardvalg: true, aktiv: true, rekkefolge: 1 },
  });
  await prismaTimer.aktivitet.create({ data: { id: AKT, organizationId: ORG, navn: "Anleggsarbeid" } });
  await prismaTimer.tillegg.create({ data: { id: TILLEGG, organizationId: ORG, navn: "Smuss", type: "avhuking" } });
  await prismaMaskin.equipment.create({
    data: { id: MASKIN, organizationId: ORG, kategori: "anleggsmaskin", type: "gravemaskin", internNavn: "Graver", utleieEnhet: "time" },
  });
});
afterAll(ryddOpp);

describe("V0 — telefonens synk rører aldri en attestert rad", () => {
  it("🔴 1: attestert linje sendt endret → står attestert med snapshot; svaret ok med linja i hoppetOver", async () => {
    const d = await nyDag();
    const svar = await synk(
      sedel(d, {
        timer: [
          timerRad(d.a.id, "07:00", "12:00", 5, { kortId: d.kortId, serverVersjon: d.a.updatedAt.toISOString(), endretLokalt: true, beskrivelse: "Endret på telefonen" }),
          timerRad(d.b.id, "12:00", "16:00", 4, { kortId: d.kortId, serverVersjon: d.b.updatedAt.toISOString(), endretLokalt: true, beskrivelse: "Åpen" }),
        ],
      }),
    );
    expect(svar.resultat).toBe("ok");
    const data = (svar as { serverData: { hoppetOver?: string[]; rader: { id: string }[] } }).serverData;
    expect(data.hoppetOver).toContain(d.a.id);
    expect(data.rader.map((r) => r.id)).not.toContain(d.a.id);
    await forventUrort(d);
    // Den ikke-attesterte linja skrives som før (B93: kan gjenåpnes).
    const b = await prismaTimer.sheetTimer.findUniqueOrThrow({ where: { id: d.b.id } });
    expect([b.tilTid, Number(b.timer), b.attestertStatus]).toEqual(["16:00", 4, "pending"]);
  });

  it("🔴 2: eldre app (uten serverVersjon/endretLokalt) → ok, linja urørt", async () => {
    const d = await nyDag();
    const svar = await synk(sedel(d, { timer: [timerRad(d.a.id, "07:00", "11:00", 4, { beskrivelse: "Attestert" })] }));
    expect(svar.resultat).toBe("ok");
    await forventUrort(d);
  });

  it("🔴 3: attestert tillegg og maskin i payloaden → urørt; nytt tillegg skrives", async () => {
    const d = await nyDag();
    const nytt = randomUUID();
    const svar = await synk(
      sedel(d, {
        tillegg: [
          { id: d.tillegg.id, projectId: P, tilleggId: TILLEGG, antall: 3, kommentar: "Endret", kortId: d.kortId },
          // M2 RETUR (B118): nytt tillegg på et ÅPENT kort — på det stengte kortet (d.kortId) skrives
          // det ikke lenger (m2-synk.integration.test.ts S2).
          { id: nytt, projectId: P, tilleggId: TILLEGG, antall: 1, kortId: randomUUID() },
        ],
        maskiner: [{ id: d.maskin.id, projectId: P, vehicleId: MASKIN, timer: 5, fraTid: "07:00", tilTid: "12:00", kortId: d.kortId }],
      }),
    );
    expect(svar.resultat).toBe("ok");
    await forventTilleggMaskinUrort(d);
    expect(await prismaTimer.sheetTillegg.findUnique({ where: { id: nytt } })).not.toBeNull();
  });

  it("🔴 4: telefonens slettinger av attestert timer, tillegg og maskin → radene står", async () => {
    const d = await nyDag();
    const svar = await synk(
      sedel(d, {
        slettedeIder: {
          timer: [],
          timerVersjoner: [{ id: d.a.id, serverVersjon: d.a.updatedAt.toISOString() }],
          tillegg: [d.tillegg.id],
          maskiner: [d.maskin.id],
          utlegg: [],
        },
      }),
    );
    expect(svar.resultat).toBe("ok");
    await forventUrort(d);
    await forventTilleggMaskinUrort(d);
  });

  it("🔴 5: «erstattet» behandles likt — urørt ved endring og sletting", async () => {
    const d = await nyDag("erstattet");
    const svar = await synk(
      sedel(d, {
        timer: [timerRad(d.a.id, "07:00", "12:00", 5, { kortId: d.kortId, serverVersjon: d.a.updatedAt.toISOString(), endretLokalt: true })],
        tillegg: [{ id: d.tillegg.id, projectId: P, tilleggId: TILLEGG, antall: 3, kortId: d.kortId }],
        slettedeIder: { timer: [], timerVersjoner: [], tillegg: [], maskiner: [d.maskin.id], utlegg: [] },
      }),
    );
    expect(svar.resultat).toBe("ok");
    await forventUrort(d, "erstattet");
    await forventTilleggMaskinUrort(d, "erstattet");
  });
});

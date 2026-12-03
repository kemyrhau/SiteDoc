import { randomUUID } from "node:crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@sitedoc/db";
import { prismaTimer } from "@sitedoc/db-timer";
import { prismaMaskin } from "@sitedoc/db-maskin";
import { prismaVarelager } from "@sitedoc/db-varelager";
import { dagsseddelRouter } from "./timer/dagsseddel";
import { NokkelFeil } from "../trpc/feilformat";

/**
 * R33-L del B (Kenneth 2026-12-03): «Hvem kan returnere hele dagen: a» og «Attesterte linjer ved
 * retur -> åpne alle linjer slik at arbeideren kan rette opp et dagskort som er feil, selv om det
 * er to attesterte linjer, kan det hende den som attesterte dem gjorde det uten å vite hele
 * bildet». Mot EKTE Postgres (lokal engangs-DB, aldri test/prod). Faste id-er (prefiks 33a1e0d1).
 *
 * B1  `returner` åpner attesterte linjer (pending, attestant nullstilt) og legger spor
 *     (historikkpost med `aarsak: "retur"` + Activity `returner_dag`).
 * B2  `returnerRader` med et delvis utvalg avvises (`timer.feil.returHeleDagen`); alle ventende
 *     linjer valgt → hele dagen returneres, også den attesterte.
 * B3  Prosjektattestant uten ventende linje på eget prosjekt avvises (FORBIDDEN).
 * B4  Prosjektattestant med én ventende linje på eget prosjekt returnerer hele dagen, også linjer
 *     på et annet prosjekt.
 * B5  Firmaisolasjon: firmaadmin i et annet firma avvises (FORBIDDEN).
 * B6  En dag uten ventende linjer kan ikke returneres.
 * B7  Attesterte tillegg- og maskinlinjer åpnes også (L10, L11): pending, attestant nullstilt,
 *     historikkpost og id-ene i Activity.
 * B8  En dag som ikke er `sent` (kladd, returnert) kan ikke returneres, og ingenting skrives (L12).
 */

const id = (n: string) => `33a1e0d1-0000-4000-8000-0000000000${n}`;
const ORG = id("01");
const ORG2 = id("02");
const ANSATT = id("03");
const FADMIN = id("04");
const PL = id("05"); // attestant på P1 (kanAttestere), bare medlem på P2
const FREMMED = id("06"); // firmaadmin i ORG2
const P1 = id("11");
const P2 = id("12");
const ORD = id("41");
const AKT = id("43");
const TILLEGG = id("48");
const MASKIN = id("51"); // svak FK til maskin.equipment
const BRUKERE = [ANSATT, FADMIN, PL, FREMMED];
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
const som = (userId: string) => dagsseddelRouter.createCaller(ctx(userId));
const timerIder = (...ider: string[]) => ({ timerIder: ider, tilleggIder: [], maskinIder: [] });

let datoTeller = 0;
async function nySedel(status: "sent" | "draft" | "returned" = "sent") {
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
      status,
    },
  });
  return sid;
}
async function nyRad(sheetId: string, projectId: string, attestertStatus: "pending" | "attestert", fra: string, til: string) {
  const r = await prismaTimer.sheetTimer.create({
    data: {
      sheetId, projectId, lonnsartId: ORD, aktivitetId: AKT, fraTid: fra, tilTid: til, timer: 2, attestertStatus,
      ...(attestertStatus === "pending" ? {} : { attestertAvUserId: FADMIN, attestertVed: new Date() }),
    },
  });
  return r.id;
}
const rad = (radId: string) =>
  prismaTimer.sheetTimer.findUniqueOrThrow({
    where: { id: radId },
    select: { attestertStatus: true, attestertAvUserId: true, attestertVed: true },
  });
const attestertAv = { attestertStatus: "attestert", attestertAvUserId: FADMIN, attestertVed: new Date() };
const aapen = { attestertStatus: "pending", attestertAvUserId: null, attestertVed: null };
const statusFelt = { attestertStatus: true, attestertAvUserId: true, attestertVed: true } as const;
async function nyttTillegg(sheetId: string) {
  return (await prismaTimer.sheetTillegg.create({ data: { sheetId, tilleggId: TILLEGG, projectId: P1, antall: 1, ...attestertAv } })).id;
}
async function nyMaskin(sheetId: string) {
  return (
    await prismaTimer.sheetMachine.create({
      data: { sheetId, vehicleId: MASKIN, projectId: P1, timer: 2, fraTid: "07:00", tilTid: "09:00", ...attestertAv },
    })
  ).id;
}
const sedelStatus = async (sid: string) =>
  (await prismaTimer.dailySheet.findUniqueOrThrow({ where: { id: sid }, select: { status: true } })).status;

async function feilAv(kall: Promise<unknown>) {
  const feil = await kall.then(() => null, (e: unknown) => e as { code?: string; cause?: unknown });
  expect(feil, "kallet skulle vært avvist").not.toBeNull();
  return feil!;
}

async function ryddOpp() {
  const sids = (await prismaTimer.dailySheet.findMany({ where: { userId: { in: BRUKERE } }, select: { id: true } })).map((s) => s.id);
  if (sids.length > 0) {
    for (const t of ["sheet_timer_forslag", "sheet_rad_historikk", "sheet_machines", "sheet_tillegg", "sheet_utlegg", "sheet_timer"]) {
      await prismaTimer.$executeRawUnsafe(`DELETE FROM "timer"."${t}" WHERE sheet_id = ANY($1::text[])`, sids);
    }
    await prismaTimer.dailySheet.deleteMany({ where: { id: { in: sids } } });
  }
  await prismaTimer.tillegg.deleteMany({ where: { id: TILLEGG } });
  await prismaTimer.lonnsart.deleteMany({ where: { id: ORD } });
  await prismaTimer.aktivitet.deleteMany({ where: { id: AKT } });
  await prisma.activity.deleteMany({ where: { actorUserId: { in: BRUKERE } } });
  await prisma.projectModule.deleteMany({ where: { projectId: { in: [P1, P2] } } });
  await prisma.projectMember.deleteMany({ where: { projectId: { in: [P1, P2] } } });
  await prisma.project.deleteMany({ where: { id: { in: [P1, P2] } } });
  await prisma.organizationSetting.deleteMany({ where: { organizationId: { in: [ORG, ORG2] } } });
  await prisma.organizationModule.deleteMany({ where: { organizationId: { in: [ORG, ORG2] } } });
  await prisma.organizationMember.deleteMany({ where: { organizationId: { in: [ORG, ORG2] } } });
  await prisma.organization.deleteMany({ where: { id: { in: [ORG, ORG2] } } });
  await prisma.user.deleteMany({ where: { id: { in: BRUKERE } } });
}

beforeAll(async () => {
  await ryddOpp();
  await prisma.user.createMany({
    data: [
      { id: ANSATT, email: "r33lb-ansatt@sitedoc.test", name: "Ansatt", role: "user" },
      { id: FADMIN, email: "r33lb-fadmin@sitedoc.test", name: "Lønn", role: "user" },
      { id: PL, email: "r33lb-pl@sitedoc.test", name: "Prosjektleder", role: "user" },
      { id: FREMMED, email: "r33lb-fremmed@sitedoc.test", name: "Fremmed", role: "user" },
    ],
  });
  await prisma.organization.createMany({ data: [{ id: ORG, name: "R33L-B firma" }, { id: ORG2, name: "R33L-B annet firma" }] });
  await prisma.organizationMember.createMany({
    data: [
      { userId: ANSATT, organizationId: ORG, status: "aktiv", ansattnummer: "LB-1" },
      { userId: FADMIN, organizationId: ORG, status: "aktiv", firmaRoller: ["firma_admin"] },
      { userId: PL, organizationId: ORG, status: "aktiv" },
      { userId: FREMMED, organizationId: ORG2, status: "aktiv", firmaRoller: ["firma_admin"] },
    ],
  });
  await prisma.organizationModule.createMany({
    data: [ORG, ORG2].map((o) => ({ organizationId: o, moduleSlug: "timer", status: "aktiv" })),
  });
  await prisma.organizationSetting.createMany({ data: [{ organizationId: ORG }, { organizationId: ORG2 }] });
  await prisma.project.createMany({
    data: [
      { id: P1, projectNumber: `R33LB1-${NR}`, name: "Bygg 1", primaryOrganizationId: ORG },
      { id: P2, projectNumber: `R33LB2-${NR}`, name: "Bygg 2", primaryOrganizationId: ORG },
    ],
  });
  await prisma.projectMember.createMany({
    data: [
      { userId: ANSATT, projectId: P1, role: "member" },
      { userId: ANSATT, projectId: P2, role: "member" },
      { userId: PL, projectId: P1, role: "member", kanAttestere: true },
      { userId: PL, projectId: P2, role: "member" },
    ],
  });
  await prisma.projectModule.createMany({
    data: [P1, P2].map((p) => ({ projectId: p, moduleSlug: "timer", organizationId: ORG, status: "aktiv" })),
  });
  await prismaTimer.lonnsart.create({ data: { id: ORD, organizationId: ORG, type: "ordinaer", navn: "Timelønn", erStandardvalg: true, aktiv: true } });
  await prismaTimer.aktivitet.create({ data: { id: AKT, organizationId: ORG, navn: "Bygg" } });
  await prismaTimer.tillegg.create({ data: { id: TILLEGG, organizationId: ORG, navn: "Smuss", type: "avhuking" } });
});

afterAll(async () => {
  await ryddOpp();
});

describe("R33-L del B — en retur gjelder hele dagen", () => {
  it("🔴 B1: returner åpner attesterte linjer og legger spor", async () => {
    const s = await nySedel();
    const a1 = await nyRad(s, P1, "attestert", "07:00", "09:00");
    const a2 = await nyRad(s, P2, "attestert", "09:00", "11:00");
    const p = await nyRad(s, P1, "pending", "11:00", "13:00");

    await som(FADMIN).returner({ id: s, kommentar: "  Rett hele dagen  " });

    for (const r of [a1, a2, p]) {
      expect(await rad(r)).toEqual({ attestertStatus: "pending", attestertAvUserId: null, attestertVed: null });
    }
    const sedel = await prismaTimer.dailySheet.findUniqueOrThrow({ where: { id: s }, select: { status: true, lederKommentar: true } });
    expect(sedel).toEqual({ status: "returned", lederKommentar: "Rett hele dagen" });

    // Sporet: hvem som attesterte står i historikken, ikke slettet stille.
    const poster = await prismaTimer.sheetRadHistorikk.findMany({ where: { sheetId: s } });
    expect(poster.map((h) => h.originalRadId).sort()).toEqual([a1, a2].sort());
    for (const h of poster) {
      expect(h.snapshot).toMatchObject({ hendelse: "gjenaapnet", aarsak: "retur", attestertStatus: "attestert", attestertAvUserId: FADMIN });
      expect(h.erstattetAvUserId).toBe(FADMIN);
    }
    const akt = await prisma.activity.findFirstOrThrow({ where: { targetId: s, action: "returner_dag" } });
    expect(akt.actorUserId).toBe(FADMIN);
    expect((akt.payload as { aapnedeTimerIder: string[] }).aapnedeTimerIder.sort()).toEqual([a1, a2].sort());
  });

  it("🔴 B2: returnerRader med delvis utvalg avvises; alle ventende valgt returnerer hele dagen", async () => {
    const s = await nySedel();
    const a = await nyRad(s, P1, "attestert", "07:00", "09:00");
    const p1 = await nyRad(s, P1, "pending", "09:00", "11:00");
    const p2 = await nyRad(s, P2, "pending", "11:00", "13:00");

    const feil = await feilAv(som(FADMIN).returnerRader({ radIder: timerIder(p1), kommentar: "Bare én" }));
    expect(feil.code).toBe("PRECONDITION_FAILED");
    expect(feil.cause).toBeInstanceOf(NokkelFeil);
    expect((feil.cause as NokkelFeil).feilNokkel).toBe("timer.feil.returHeleDagen");
    expect((await rad(p1)).attestertStatus).toBe("pending");
    expect((await rad(a)).attestertStatus).toBe("attestert");
    expect(await sedelStatus(s)).toBe("sent");

    await som(FADMIN).returnerRader({ radIder: timerIder(p1, p2), kommentar: "Alle" });
    expect(await sedelStatus(s)).toBe("returned");
    for (const r of [a, p1, p2]) expect((await rad(r)).attestertStatus).toBe("pending");
  });

  it("🔴 B3: prosjektattestant uten ventende linje på eget prosjekt avvises", async () => {
    const s = await nySedel();
    const a = await nyRad(s, P1, "attestert", "07:00", "09:00");
    const p = await nyRad(s, P2, "pending", "09:00", "11:00");

    const feil = await feilAv(som(PL).returner({ id: s, kommentar: "Nei" }));
    expect(feil.code).toBe("FORBIDDEN");
    expect(await sedelStatus(s)).toBe("sent");
    expect((await rad(a)).attestertStatus).toBe("attestert");
    expect((await rad(p)).attestertStatus).toBe("pending");
  });

  it("🔴 B4: prosjektattestant med én ventende linje på eget prosjekt returnerer hele dagen", async () => {
    const s = await nySedel();
    // Linja på det andre prosjektet først: en «første linje»-regel ville nektet.
    const p2 = await nyRad(s, P2, "pending", "07:00", "09:00");
    const a2 = await nyRad(s, P2, "attestert", "09:00", "11:00");
    const p1 = await nyRad(s, P1, "pending", "11:00", "13:00");

    await som(PL).returner({ id: s, kommentar: "Rett dagen" });
    expect(await sedelStatus(s)).toBe("returned");
    for (const r of [p2, a2, p1]) expect((await rad(r)).attestertStatus).toBe("pending");
  });

  it("🔴 B5: firmaadmin i et annet firma avvises", async () => {
    const s = await nySedel();
    const a = await nyRad(s, P1, "attestert", "07:00", "09:00");
    await nyRad(s, P1, "pending", "09:00", "11:00");

    const feil = await feilAv(som(FREMMED).returner({ id: s, kommentar: "Nei" }));
    expect(feil.code).toBe("FORBIDDEN");
    expect(await sedelStatus(s)).toBe("sent");
    expect((await rad(a)).attestertStatus).toBe("attestert");
  });

  it("B6: en dag uten ventende linjer kan ikke returneres", async () => {
    const s = await nySedel();
    const a = await nyRad(s, P1, "attestert", "07:00", "09:00");
    const feil = await feilAv(som(FADMIN).returner({ id: s, kommentar: "Nei" }));
    expect(feil.code).toBe("PRECONDITION_FAILED");
    expect((await rad(a)).attestertStatus).toBe("attestert");
  });

  it("🔴 B7: attesterte tillegg- og maskinlinjer åpnes også, med spor (L10, L11)", async () => {
    const s = await nySedel();
    await nyRad(s, P1, "pending", "07:00", "09:00");
    const t = await nyttTillegg(s);
    const m = await nyMaskin(s);

    await som(FADMIN).returner({ id: s, kommentar: "Rett tillegg og maskin" });

    expect(await prismaTimer.sheetTillegg.findUniqueOrThrow({ where: { id: t }, select: statusFelt })).toEqual(aapen);
    expect(await prismaTimer.sheetMachine.findUniqueOrThrow({ where: { id: m }, select: statusFelt })).toEqual(aapen);
    const poster = await prismaTimer.sheetRadHistorikk.findMany({ where: { sheetId: s } });
    expect(poster.map((h) => [h.radType, h.originalRadId]).sort()).toEqual([["maskin", m], ["tillegg", t]].sort());
    for (const h of poster) {
      expect(h.snapshot).toMatchObject({ hendelse: "gjenaapnet", aarsak: "retur", attestertStatus: "attestert", attestertAvUserId: FADMIN });
    }
    const akt = await prisma.activity.findFirstOrThrow({ where: { targetId: s, action: "returner_dag" } });
    expect(akt.payload).toMatchObject({ aapnedeTilleggIder: [t], aapnedeMaskinIder: [m] });
  });

  it("🔴 B8: en dag som ikke er sendt, kan ikke returneres — ingenting skrives (L12)", async () => {
    for (const status of ["draft", "returned"] as const) {
      const s = await nySedel(status);
      // Ventende linje: B6-sperren slår ikke inn, bare statussperren stopper returen.
      const p = await nyRad(s, P1, "pending", "07:00", "09:00");
      const a = await nyRad(s, P1, "attestert", "09:00", "11:00");
      const t = await nyttTillegg(s);

      const feil = await feilAv(som(FADMIN).returner({ id: s, kommentar: "Nei" }));
      expect(feil.code, status).toBe("PRECONDITION_FAILED");
      expect(await sedelStatus(s), status).toBe(status);
      expect((await rad(p)).attestertStatus).toBe("pending");
      expect(await rad(a)).toMatchObject({ attestertStatus: "attestert", attestertAvUserId: FADMIN });
      expect((await prismaTimer.sheetTillegg.findUniqueOrThrow({ where: { id: t } })).attestertStatus).toBe("attestert");
      expect(await prismaTimer.sheetRadHistorikk.count({ where: { sheetId: s } })).toBe(0);
      expect(await prisma.activity.count({ where: { targetId: s, action: "returner_dag" } })).toBe(0);
    }
  });
});

import { randomUUID } from "node:crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@sitedoc/db";
import { prismaTimer } from "@sitedoc/db-timer";
import { prismaMaskin } from "@sitedoc/db-maskin";
import { prismaVarelager } from "@sitedoc/db-varelager";
import { dagsseddelRouter } from "./timer/dagsseddel";

/**
 * R33-B (Kenneth 2026-12-03): «1 merke + teller på web, innboks på telefon · 2 ett steg · 3 valgfri
 * tekst · 4 ja, kan dette være felter som er skjult når de ikke er relevante?». Arbeideren ber om
 * retur på en attestert/godkjent dag; attestanten returnerer i ett steg. Mot EKTE Postgres (lokal
 * engangs-DB, aldri test/prod). Faste id-er (prefiks 33b0e0d1).
 *
 * R1  Egen `accepted` dag og egen `sent` dag med attestert linje: felt + Activity `be_om_retur`.
 * R2  Negativkontroll: `draft`, `returned` og `sent` uten attestert linje → PRECONDITION_FAILED,
 *     ingenting skrives.
 * R3  En annens dag → FORBIDDEN (også for firma-admin); egen dag i et firma brukeren ikke hører
 *     til → FORBIDDEN.
 * R4  Idempotent: to kall gir én Activity og samme tidspunkt.
 * R5  `returForesporsler`: firma-admin ser dagen; prosjektleder bare med linje på eget prosjekt;
 *     fremmed firma ser ingenting; egen dag vises aldri.
 * R6  Forespørselen lukkes ved retur, ved gjenåpning og ved ny sending.
 * R7  F2: [Returner dagen] på `accepted` med forespørsel lykkes (alle linjer åpnes, spor); uten
 *     forespørsel avvises den fortsatt; uten rett på noen linje → FORBIDDEN.
 */

const id = (n: string) => `33b0e0d1-0000-4000-8000-0000000000${n}`;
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
async function nySedel(status: "sent" | "draft" | "returned" | "accepted" = "sent", org = ORG) {
  const sid = randomUUID();
  await prismaTimer.dailySheet.create({
    data: {
      id: sid,
      clientUuid: sid,
      organizationId: org,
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
      { id: ANSATT, email: "r33b-ansatt@sitedoc.test", name: "Ansatt", role: "user" },
      { id: FADMIN, email: "r33b-fadmin@sitedoc.test", name: "Lønn", role: "user" },
      { id: PL, email: "r33b-pl@sitedoc.test", name: "Prosjektleder", role: "user" },
      { id: FREMMED, email: "r33b-fremmed@sitedoc.test", name: "Fremmed", role: "user" },
    ],
  });
  await prisma.organization.createMany({ data: [{ id: ORG, name: "R33-B firma" }, { id: ORG2, name: "R33-B annet firma" }] });
  await prisma.organizationMember.createMany({
    data: [
      { userId: ANSATT, organizationId: ORG, status: "aktiv", ansattnummer: "B-1" },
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
      { id: P1, projectNumber: `R33B1-${NR}`, name: "Bygg 1", primaryOrganizationId: ORG },
      { id: P2, projectNumber: `R33B2-${NR}`, name: "Bygg 2", primaryOrganizationId: ORG },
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


const forespurt = (sid: string) =>
  prismaTimer.dailySheet.findUniqueOrThrow({
    where: { id: sid },
    select: { returForespurtVed: true, returForespurtAvUserId: true, returForespurtKommentar: true, status: true },
  });
const beOmAktiviteter = (sid: string) => prisma.activity.count({ where: { targetId: sid, action: "be_om_retur" } });

describe("R33-B — arbeideren ber om retur", () => {
  it("🔴 R1: egen godkjent dag og egen sendt dag med attestert linje", async () => {
    const a = await nySedel("accepted");
    await nyRad(a, P1, "attestert", "07:00", "09:00");
    const r = await som(ANSATT).beOmRetur({ id: a, kommentar: "  Feil prosjekt  " });
    expect(r.ok).toBe(true);
    const fa = await forespurt(a);
    expect(fa.returForespurtVed).not.toBeNull();
    expect(fa.returForespurtAvUserId).toBe(ANSATT);
    expect(fa.returForespurtKommentar).toBe("Feil prosjekt");
    expect(fa.status).toBe("accepted"); // ingen statusendring
    expect(await beOmAktiviteter(a)).toBe(1);

    const s = await nySedel("sent");
    await nyRad(s, P1, "attestert", "07:00", "09:00");
    await nyRad(s, P2, "pending", "09:00", "11:00");
    await som(ANSATT).beOmRetur({ id: s }); // kommentar er valgfri
    const fs = await forespurt(s);
    expect(fs.returForespurtVed).not.toBeNull();
    expect(fs.returForespurtKommentar).toBeNull();

    // Telefonens pull får tidspunktet (knappen skjules der); kommentaren blir på serveren.
    const pull = await som(ANSATT).hentEndringerSiden({ organizationId: ORG, maksDagerTilbake: 365 });
    const ia = pull.sedler.find((x: { id: string }) => x.id === a) as Record<string, unknown> | undefined;
    expect(ia?.returForespurtVed).toBe(fa.returForespurtVed!.toISOString());
    expect(ia).not.toHaveProperty("returForespurtKommentar");
  });

  it("🔴 R2: kladd, returnert og sendt uten attestert linje avvises — ingenting skrives", async () => {
    for (const status of ["draft", "returned", "sent"] as const) {
      const sid = await nySedel(status);
      await nyRad(sid, P1, "pending", "07:00", "09:00");
      const feil = await feilAv(som(ANSATT).beOmRetur({ id: sid, kommentar: "x" }));
      expect(feil.code, status).toBe("PRECONDITION_FAILED");
      expect((await forespurt(sid)).returForespurtVed, status).toBeNull();
      expect(await beOmAktiviteter(sid), status).toBe(0);
    }
  });

  it("🔴 R3: en annens dag og et fremmed firma avvises", async () => {
    const a = await nySedel("accepted");
    await nyRad(a, P1, "attestert", "07:00", "09:00");
    for (const u of [FADMIN, PL, FREMMED]) {
      expect((await feilAv(som(u).beOmRetur({ id: a }))).code, u).toBe("FORBIDDEN");
    }
    expect((await forespurt(a)).returForespurtVed).toBeNull();

    // Egen dag registrert i et firma arbeideren ikke hører til.
    const fremmed = await nySedel("accepted", ORG2);
    expect((await feilAv(som(ANSATT).beOmRetur({ id: fremmed }))).code).toBe("FORBIDDEN");
    expect((await forespurt(fremmed)).returForespurtVed).toBeNull();
  });

  it("🔴 R4: idempotent — to kall gir én Activity og samme tidspunkt", async () => {
    const a = await nySedel("accepted");
    await nyRad(a, P1, "attestert", "07:00", "09:00");
    const r1 = await som(ANSATT).beOmRetur({ id: a, kommentar: "første" });
    const r2 = await som(ANSATT).beOmRetur({ id: a, kommentar: "andre" });
    expect(new Date(r2.returForespurtVed!).getTime()).toBe(new Date(r1.returForespurtVed!).getTime());
    expect((await forespurt(a)).returForespurtKommentar).toBe("første");
    expect(await beOmAktiviteter(a)).toBe(1);
  });

  it("🔴 R5: returForesporsler følger attesteringsomfanget", async () => {
    const p1 = await nySedel("accepted");
    await nyRad(p1, P1, "attestert", "07:00", "09:00");
    const p2 = await nySedel("accepted");
    await nyRad(p2, P2, "attestert", "07:00", "09:00");
    const uten = await nySedel("accepted"); // ingen forespørsel
    await nyRad(uten, P1, "attestert", "07:00", "09:00");
    await som(ANSATT).beOmRetur({ id: p1, kommentar: "rett" });
    await som(ANSATT).beOmRetur({ id: p2 });

    const fa = (await som(FADMIN).returForesporsler({ organizationId: ORG })).map((s) => s.id);
    expect(fa).toEqual(expect.arrayContaining([p1, p2]));
    expect(fa).not.toContain(uten);
    const pl = (await som(PL).returForesporsler({ organizationId: ORG })).map((s) => s.id);
    expect(pl).toContain(p1);
    expect(pl).not.toContain(p2);
    const post = (await som(FADMIN).returForesporsler({ organizationId: ORG })).find((s) => s.id === p1)!;
    expect(post.ansatt.navn).toBe("Ansatt");
    expect(post.kommentar).toBe("rett");

    // Fremmed firma: ingen rett i ORG, og eget firma har ingen av dagene.
    expect(await som(FREMMED).returForesporsler({ organizationId: ORG })).toEqual([]);
    const egne = (await som(FREMMED).returForesporsler({ organizationId: ORG2 })).map((s) => s.id);
    expect(egne).not.toContain(p1);
    // Egen dag vises aldri: arbeideren uten rett får tom liste, og firma-admin ser ikke sin egen.
    expect(await som(ANSATT).returForesporsler({ organizationId: ORG })).toEqual([]);
    const egen = await nySedel("accepted");
    await prismaTimer.dailySheet.update({ where: { id: egen }, data: { userId: FADMIN, registrertAvUserId: FADMIN } });
    await nyRad(egen, P1, "attestert", "07:00", "09:00");
    await som(FADMIN).beOmRetur({ id: egen });
    expect((await som(FADMIN).returForesporsler({ organizationId: ORG })).map((s) => s.id)).not.toContain(egen);
  });

  it("🔴 R6: forespørselen lukkes ved retur, gjenåpning og ny sending", async () => {
    const lukket = async (sid: string) => {
      const f = await forespurt(sid);
      expect(f.returForespurtVed).toBeNull();
      expect(f.returForespurtAvUserId).toBeNull();
      expect(f.returForespurtKommentar).toBeNull();
    };
    // Retur på sendt dag.
    const s = await nySedel("sent");
    await nyRad(s, P1, "attestert", "07:00", "09:00");
    await nyRad(s, P1, "pending", "09:00", "11:00");
    await som(ANSATT).beOmRetur({ id: s, kommentar: "k" });
    await som(FADMIN).returner({ id: s, kommentar: "Rett" });
    await lukket(s);
    expect(await sedelStatus(s)).toBe("returned");

    // Gjenåpning av godkjent dag.
    const g = await nySedel("accepted");
    await nyRad(g, P1, "attestert", "07:00", "09:00");
    await som(ANSATT).beOmRetur({ id: g, kommentar: "k" });
    await som(FADMIN).gjenaapneAttestering({ sheetId: g });
    await lukket(g);

    // Ny sending: feltene står (manuelt) på en returnert dag — `send` lukker dem.
    const n = await nySedel("returned");
    await nyRad(n, P1, "pending", "07:00", "09:00");
    await prismaTimer.dailySheet.update({
      where: { id: n },
      data: { returForespurtVed: new Date(), returForespurtAvUserId: ANSATT, returForespurtKommentar: "k" },
    });
    await som(ANSATT).send({ id: n });
    await lukket(n);
  });
});

describe("R33-B F2 — [Returner dagen] på godkjent dag med forespørsel", () => {
  it("🔴 R7a: godkjent dag med forespørsel returneres i ett steg — alle linjer åpnes med spor", async () => {
    const a = await nySedel("accepted");
    const r1 = await nyRad(a, P1, "attestert", "07:00", "09:00");
    const r2 = await nyRad(a, P2, "attestert", "09:00", "11:00");
    await som(ANSATT).beOmRetur({ id: a, kommentar: "Feil" });
    // Prosjektlederen har rett på én linje (P1) — returnerer hele dagen (svar «a»).
    await som(PL).returner({ id: a, kommentar: "Rett opp" });
    expect(await sedelStatus(a)).toBe("returned");
    for (const r of [r1, r2]) expect(await rad(r)).toEqual(aapen);
    const spor = await prismaTimer.sheetRadHistorikk.count({ where: { sheetId: a } });
    expect(spor).toBe(2);
    expect(await prisma.activity.count({ where: { targetId: a, action: "returner_dag" } })).toBe(1);
    expect((await forespurt(a)).returForespurtVed).toBeNull();
  });

  it("🔴 R7b: godkjent dag UTEN forespørsel avvises fortsatt — ingenting skrives", async () => {
    const a = await nySedel("accepted");
    const r1 = await nyRad(a, P1, "attestert", "07:00", "09:00");
    const feil = await feilAv(som(FADMIN).returner({ id: a, kommentar: "Rett" }));
    expect(feil.code).toBe("PRECONDITION_FAILED");
    expect(await sedelStatus(a)).toBe("accepted");
    expect((await rad(r1)).attestertStatus).toBe("attestert");
  });

  it("🔴 R7c: uten rett på noen linje avvises — også med forespørsel", async () => {
    const a = await nySedel("accepted");
    await nyRad(a, P2, "attestert", "07:00", "09:00"); // PL er bare medlem på P2
    await som(ANSATT).beOmRetur({ id: a });
    expect((await feilAv(som(PL).returner({ id: a, kommentar: "Rett" }))).code).toBe("FORBIDDEN");
    expect((await feilAv(som(FREMMED).returner({ id: a, kommentar: "Rett" }))).code).toBe("FORBIDDEN");
    expect(await sedelStatus(a)).toBe("accepted");
    expect((await forespurt(a)).returForespurtVed).not.toBeNull();
  });
});

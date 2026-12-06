import { randomUUID } from "node:crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@sitedoc/db";
import { prismaTimer } from "@sitedoc/db-timer";
import { prismaMaskin } from "@sitedoc/db-maskin";
import { prismaVarelager } from "@sitedoc/db-varelager";
import { dagsseddelRouter } from "./dagsseddel";

/**
 * Sendt dag er sperret ved synk (Kenneth 2026-12-06: «Synk fra telefonen håndhever ikke de kravene web
 * har. Den kan også skrive på en sendt dag. -> sperr sendt dag på mobil -> kan gjenåpne dersom timene
 * ikke allerede er attestert -> samme på web.») — mot EKTE Postgres (engangs-DB), via `createCaller`.
 *
 *  SD1  Sendt dag, lik sending (svaret gikk tapt) → `ok`, ingen rad skrevet om (updatedAt uendret).
 *  SD2  Sendt dag, ny linje → `avvist sendtDagLaast`, serverens rader urørt, ny linje ikke skrevet.
 *  SD3  Sendt dag, attestantens linje (bare på serveren, c2b) står etter en lik sending.
 *  SD4  Kladd, timerad med byggeplass fra et annet prosjekt → `avvist byggeplassUtenforProsjekt`;
 *       den andre dagen i samme batch skrives.
 *  SD5  Kladd, maskin uten timerad men med arbeid i kortet → kobles til timeraden (`koblMaskinerTilJobb`).
 *  SD6  Kladd, maskin uten noe arbeid → `avvist` med `timer.maskin.utenArbeidAvvist`.
 *  SD7  Gjenåpning av sendt dag med attestert linje → PRECONDITION_FAILED; uten attestering → kladd.
 *  SD8  (GATE N2 vilkår 2) Sendt dag, endret hode (beskrivelse, pauseMin) → `avvist sendtDagLaast`, hodet urørt.
 *  SD9  (GATE N2 vilkår 3, N11) Kladd, tillegg uten prosjekt der typen krever prosjekt → `avvist
 *       tilleggUtenProsjektKreverIngen`, ingenting skrevet.
 *  X1/X1b/X2/X2b  Kontrollørens prober fra GATE N2, tatt inn som vakter.
 *
 * Egne id-er, prefiks 0a7d0000.
 */

const id = (n: string) => `0a7d0000-0000-4000-8000-0000000000${n}`;
const ARB = id("02");
const ORG = id("01");
const P = id("11");
const P2 = id("12");
const BP2 = id("22");
const TL = id("41");
const AKT = id("44");
const TILLEGG = id("48");
const MASKIN = id("51");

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
const nyDato = () => new Date(Date.UTC(2026, 10, 9) + datoTeller++ * 86_400_000);
const iso = (d: Date) => d.toISOString().slice(0, 10);

async function nySedel(status: "sent" | "draft") {
  const dato = nyDato();
  const sheetId = randomUUID();
  const kortId = randomUUID();
  await prismaTimer.dailySheet.create({
    data: { id: sheetId, clientUuid: sheetId, organizationId: ORG, userId: ARB, registrertAvUserId: ARB, aktivitetId: AKT, dato, status },
  });
  return { sheetId, kortId, dato };
}

/** Sendt dag med én timerad og ett tillegg, slik telefonen sendte den. */
async function sendtDag() {
  const s = await nySedel("sent");
  const t = await prismaTimer.sheetTimer.create({
    data: { sheetId: s.sheetId, aktivitetId: AKT, projectId: P, kortId: s.kortId, lonnsartId: TL, pauseMin: 0, fraTid: "07:00", tilTid: "15:00", timer: 8 },
  });
  const tl = await prismaTimer.sheetTillegg.create({
    data: { sheetId: s.sheetId, tilleggId: TILLEGG, projectId: P, antall: 1, kortId: s.kortId },
  });
  return { ...s, t, tl };
}
type SendtDag = Awaited<ReturnType<typeof sendtDag>>;

const timerRad = (rid: string, ekstra: Record<string, unknown> = {}) => ({
  id: rid, projectId: P, lonnsartId: TL, aktivitetId: AKT, timer: 8, fraTid: "07:00", tilTid: "15:00", pauseMin: 0, ...ekstra,
});
const sedel = (s: { sheetId: string; dato: Date }, status: "sent" | "draft", ekstra: Record<string, unknown>) => ({
  clientUuid: s.sheetId, projectId: P, aktivitetId: AKT, dato: iso(s.dato), status,
  pauseMin: 0, timer: [], tillegg: [], maskiner: [], utlegg: [], ...ekstra,
});
const likSending = (d: SendtDag, ekstra: Record<string, unknown> = {}) =>
  sedel(d, "sent", {
    timer: [timerRad(d.t.id, { kortId: d.kortId })],
    tillegg: [{ id: d.tl.id, tilleggId: TILLEGG, projectId: P, antall: 1, kortId: d.kortId }],
    ...ekstra,
  });
async function synk(...sedler: ReturnType<typeof sedel>[]) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const svar = await dag().syncBatch({ sedler: sedler as any });
  return svar.resultater;
}
type Avvist = { resultat: string; grunn?: string; feilNokkel?: string; serverStatus?: string };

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
  await prisma.byggeplass.deleteMany({ where: { id: BP2 } });
  await prisma.projectModule.deleteMany({ where: { projectId: { in: [P, P2] } } });
  await prisma.projectMember.deleteMany({ where: { projectId: { in: [P, P2] } } });
  await prisma.project.deleteMany({ where: { id: { in: [P, P2] } } });
  await prisma.organizationSetting.deleteMany({ where: { organizationId: ORG } });
  await prisma.organizationModule.deleteMany({ where: { organizationId: ORG } });
  await prisma.organizationMember.deleteMany({ where: { organizationId: ORG } });
  await prisma.organization.deleteMany({ where: { id: ORG } });
  await prisma.user.deleteMany({ where: { id: ARB } });
}

beforeAll(async () => {
  await ryddOpp();
  await prisma.user.create({ data: { id: ARB, email: "sd-arbeider@sitedoc.test", name: "Arbeider SD", role: "user" } });
  await prisma.organization.create({ data: { id: ORG, name: "SD-firma" } });
  await prisma.organizationMember.create({ data: { userId: ARB, organizationId: ORG, status: "aktiv" } });
  await prisma.organizationModule.createMany({
    data: ["timer", "maskin"].map((moduleSlug) => ({ organizationId: ORG, moduleSlug, status: "aktiv" })),
  });
  await prisma.organizationSetting.create({ data: { organizationId: ORG, timerRegistreringsmodus: "prosjektkort" } });
  for (const [pid, nr] of [[P, "SD-1"], [P2, "SD-2"]] as const) {
    await prisma.project.create({ data: { id: pid, projectNumber: nr, name: `SD ${nr}`, primaryOrganizationId: ORG } });
    await prisma.projectModule.create({ data: { projectId: pid, moduleSlug: "timer", organizationId: ORG, status: "aktiv" } });
    await prisma.projectMember.create({ data: { userId: ARB, projectId: pid, role: "member" } });
  }
  await prisma.byggeplass.create({ data: { id: BP2, projectId: P2, name: "SD byggeplass i P2" } });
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

describe("sendt dag er sperret ved synk", () => {
  it("SD1: lik sending gir ok og skriver ingenting", async () => {
    const d = await sendtDag();
    const [r] = await synk(likSending(d));
    expect(r!.resultat).toBe("ok");
    const t = await prismaTimer.sheetTimer.findUnique({ where: { id: d.t.id } });
    expect(t!.updatedAt.toISOString()).toBe(d.t.updatedAt.toISOString());
    const s = await prismaTimer.dailySheet.findUnique({ where: { id: d.sheetId } });
    expect(s!.status).toBe("sent");
  });

  it("SD2: ny linje gir avvist sendtDagLaast; serverens rader urørt og linja ikke skrevet", async () => {
    const d = await sendtDag();
    const ny = randomUUID();
    const [r] = await synk(
      likSending(d, {
        tillegg: [
          { id: d.tl.id, tilleggId: TILLEGG, projectId: P, antall: 1, kortId: d.kortId },
          { id: ny, tilleggId: TILLEGG, projectId: P, antall: 1, kortId: d.kortId },
        ],
      }),
    );
    const a = r as Avvist;
    expect([a.resultat, a.grunn, a.feilNokkel, a.serverStatus]).toEqual(["avvist", "sendtDagLaast", "timer.feil.sendtDagLaast", "sent"]);
    expect(await prismaTimer.sheetTillegg.findUnique({ where: { id: ny } })).toBeNull();
    const t = await prismaTimer.sheetTimer.findUnique({ where: { id: d.t.id } });
    expect(t!.updatedAt.toISOString()).toBe(d.t.updatedAt.toISOString());
  });

  it("SD2c (RETUR c61e07d7): telefonen tror dagen er kladd (sendt fra web) → avvist sendtDagLaast, ikke conflict", async () => {
    const d = await sendtDag();
    const ny = randomUUID();
    const [r] = await synk(
      sedel(d, "draft", {
        timer: [timerRad(d.t.id, { kortId: d.kortId })],
        tillegg: [
          { id: d.tl.id, tilleggId: TILLEGG, projectId: P, antall: 1, kortId: d.kortId },
          { id: ny, tilleggId: TILLEGG, projectId: P, antall: 1, kortId: d.kortId },
        ],
      }),
    );
    const a = r as Avvist;
    expect([a.resultat, a.grunn, a.feilNokkel, a.serverStatus]).toEqual(["avvist", "sendtDagLaast", "timer.feil.sendtDagLaast", "sent"]);
    expect(await prismaTimer.sheetTillegg.findUnique({ where: { id: ny } })).toBeNull();
    const s = await prismaTimer.dailySheet.findUnique({ where: { id: d.sheetId } });
    expect(s!.status).toBe("sent");
  });

  it("SD1b (RETUR c61e07d7): kladd på telefonen, lik sendt dag på serveren → ok med serverens status", async () => {
    const d = await sendtDag();
    const [r] = await synk(sedel(d, "draft", { timer: [timerRad(d.t.id, { kortId: d.kortId })], tillegg: [{ id: d.tl.id, tilleggId: TILLEGG, projectId: P, antall: 1, kortId: d.kortId }] }));
    expect(r!.resultat).toBe("ok");
    expect((r as { serverData?: { status?: string } }).serverData?.status).toBe("sent");
  });

  it("SD2b: endret timetall gir avvist og raden står med serverens verdi", async () => {
    const d = await sendtDag();
    const [r] = await synk(likSending(d, { timer: [timerRad(d.t.id, { kortId: d.kortId, timer: 9, tilTid: "16:00" })] }));
    expect((r as Avvist).grunn).toBe("sendtDagLaast");
    const t = await prismaTimer.sheetTimer.findUnique({ where: { id: d.t.id } });
    expect([Number(t!.timer), t!.tilTid]).toEqual([8, "15:00"]);
  });

  it("SD3: attestantens linje (bare på serveren) står etter en lik sending", async () => {
    const d = await sendtDag();
    const c2b = await prismaTimer.sheetTillegg.create({
      data: { sheetId: d.sheetId, tilleggId: TILLEGG, projectId: P, antall: 2, kortId: d.kortId },
    });
    const [r] = await synk(likSending(d));
    expect(r!.resultat).toBe("ok");
    expect(await prismaTimer.sheetTillegg.findUnique({ where: { id: c2b.id } })).not.toBeNull();
  });
});

describe("synken håndhever webens regler", () => {
  it("SD4: egen byggeplass fra et annet prosjekt avvises med beskjed; den andre dagen i batchen skrives", async () => {
    const feil = await nySedel("draft");
    const god = await nySedel("draft");
    const feilRad = randomUUID();
    const godRad = randomUUID();
    const [r1, r2] = await synk(
      sedel(feil, "draft", { timer: [timerRad(feilRad, { byggeplassId: BP2 })] }),
      sedel(god, "draft", { timer: [timerRad(godRad)] }),
    );
    expect([(r1 as Avvist).resultat, (r1 as Avvist).grunn, (r1 as Avvist).feilNokkel]).toEqual([
      "avvist", "byggeplassUtenforProsjekt", "timer.feil.byggeplassUtenforProsjekt",
    ]);
    expect(await prismaTimer.sheetTimer.findUnique({ where: { id: feilRad } })).toBeNull();
    expect(r2!.resultat).toBe("ok");
    expect(await prismaTimer.sheetTimer.findUnique({ where: { id: godRad } })).not.toBeNull();
  });

  it("SD5: maskin uten timerad, med arbeid i kortet, kobles til timeraden", async () => {
    const s = await nySedel("draft");
    const t = randomUUID();
    const m = randomUUID();
    const [r] = await synk(
      sedel(s, "draft", {
        timer: [timerRad(t)],
        maskiner: [{ id: m, vehicleId: MASKIN, projectId: P, timer: 4, fraTid: "07:00", tilTid: "11:00" }],
      }),
    );
    expect(r!.resultat).toBe("ok");
    const rad = await prismaTimer.sheetMachine.findUnique({ where: { id: m } });
    expect(rad!.sheetTimerId).toBe(t);
  });

  it("SD6: maskin uten noe arbeid avvises med utenArbeidAvvist", async () => {
    const s = await nySedel("draft");
    const m = randomUUID();
    const [r] = await synk(
      sedel(s, "draft", { maskiner: [{ id: m, vehicleId: MASKIN, projectId: P, timer: 4, fraTid: "07:00", tilTid: "11:00" }] }),
    );
    expect([(r as Avvist).resultat, (r as Avvist).feilNokkel]).toEqual(["avvist", "timer.maskin.utenArbeidAvvist"]);
    expect(await prismaTimer.sheetMachine.findUnique({ where: { id: m } })).toBeNull();
  });
});

describe("gjenåpning bare uten attestering", () => {
  it("SD7: attestert linje gir PRECONDITION_FAILED; uten attestering blir dagen kladd", async () => {
    const laast = await sendtDag();
    await prismaTimer.sheetTimer.update({ where: { id: laast.t.id }, data: { attestertStatus: "attestert" } });
    await expect(dag().gjenaapneDagsseddel({ id: laast.sheetId })).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    expect((await prismaTimer.dailySheet.findUnique({ where: { id: laast.sheetId } }))!.status).toBe("sent");

    const aapen = await sendtDag();
    await dag().gjenaapneDagsseddel({ id: aapen.sheetId });
    expect((await prismaTimer.dailySheet.findUnique({ where: { id: aapen.sheetId } }))!.status).toBe("draft");
  });
});

describe("GATE N2: hodet på en sendt dag og tillegg uten prosjekt", () => {
  it.each([
    ["beskrivelse", { beskrivelse: "Endret på telefonen" }],
    ["pauseMin", { pauseMin: 45 }],
  ])("SD8: endret %s på en sendt dag gir avvist sendtDagLaast; hodet står urørt", async (_felt, endring) => {
    const d = await sendtDag();
    const foer = await prismaTimer.dailySheet.findUniqueOrThrow({ where: { id: d.sheetId } });
    const [r] = await synk(likSending(d, endring));
    const a = r as Avvist;
    expect([a.resultat, a.grunn, a.feilNokkel, a.serverStatus]).toEqual(["avvist", "sendtDagLaast", "timer.feil.sendtDagLaast", "sent"]);
    const etter = await prismaTimer.dailySheet.findUniqueOrThrow({ where: { id: d.sheetId } });
    expect([etter.beskrivelse, etter.pauseMin, etter.updatedAt.toISOString()]).toEqual([
      foer.beskrivelse, foer.pauseMin, foer.updatedAt.toISOString(),
    ]);
  });

  it("SD9 (N11): tillegg uten prosjekt der typen krever prosjekt avvises; ingenting skrives", async () => {
    const s = await nySedel("draft");
    const tl = await prismaTimer.sheetTillegg.create({
      data: { sheetId: s.sheetId, tilleggId: TILLEGG, projectId: null, utenProsjekt: true, antall: 1 },
    });
    const [r] = await synk(sedel(s, "draft", { tillegg: [{ id: tl.id, tilleggId: TILLEGG, antall: 3 }] }));
    const a = r as Avvist;
    expect([a.resultat, a.grunn, a.feilNokkel]).toEqual(["avvist", "tilleggUtenProsjektKreverIngen", "timer.tillegg.tilleggUtenProsjektKreverIngen"]);
    expect(Number((await prismaTimer.sheetTillegg.findUniqueOrThrow({ where: { id: tl.id } })).antall)).toBe(1);
  });
});

describe("Kontrollørens prober (GATE N2) som vakter", () => {
  /** Attestantens linje (c2b): bare på serveren, finnes ikke på telefonen. */
  async function medAttestantLinje(d: SendtDag) {
    return prismaTimer.sheetTillegg.create({
      data: { sheetId: d.sheetId, tilleggId: TILLEGG, projectId: P, antall: 2, kortId: d.kortId },
    });
  }

  it.each(["draft", "sent"] as const)("X1/X1b: attestert dag (accepted) gir conflict når telefonen sender %s; ingenting skrives", async (telefon) => {
    const d = await sendtDag();
    await prismaTimer.dailySheet.update({ where: { id: d.sheetId }, data: { status: "accepted" } });
    const foer = await prismaTimer.dailySheet.findUniqueOrThrow({ where: { id: d.sheetId } });
    const ny = randomUUID();
    const [r] = await synk(
      sedel(d, telefon, {
        timer: [timerRad(d.t.id, { kortId: d.kortId, timer: 9, tilTid: "16:00" })],
        tillegg: [{ id: ny, tilleggId: TILLEGG, projectId: P, antall: 1, kortId: d.kortId }],
      }),
    );
    expect(r!.resultat).toBe("conflict");
    expect(await prismaTimer.sheetTillegg.findUnique({ where: { id: ny } })).toBeNull();
    const t = await prismaTimer.sheetTimer.findUniqueOrThrow({ where: { id: d.t.id } });
    expect([Number(t.timer), t.tilTid]).toEqual([8, "15:00"]);
    const etter = await prismaTimer.dailySheet.findUniqueOrThrow({ where: { id: d.sheetId } });
    expect([etter.status, etter.updatedAt.toISOString()]).toEqual(["accepted", foer.updatedAt.toISOString()]);
  });

  it("X2: lik kladd mot sendt dag gir ok; dagen står sendt og attestantens linje står", async () => {
    const d = await sendtDag();
    const c2b = await medAttestantLinje(d);
    const [r] = await synk(sedel(d, "draft", { timer: [timerRad(d.t.id, { kortId: d.kortId })], tillegg: [{ id: d.tl.id, tilleggId: TILLEGG, projectId: P, antall: 1, kortId: d.kortId }] }));
    expect(r!.resultat).toBe("ok");
    expect((await prismaTimer.dailySheet.findUniqueOrThrow({ where: { id: d.sheetId } })).status).toBe("sent");
    expect(await prismaTimer.sheetTillegg.findUnique({ where: { id: c2b.id } })).not.toBeNull();
  });

  it("X2b: kladd med ny linje mot sendt dag gir avvist sendtDagLaast; linja skrives ikke og attestantens linje står", async () => {
    const d = await sendtDag();
    const c2b = await medAttestantLinje(d);
    const ny = randomUUID();
    const [r] = await synk(
      sedel(d, "draft", {
        timer: [timerRad(d.t.id, { kortId: d.kortId })],
        tillegg: [
          { id: d.tl.id, tilleggId: TILLEGG, projectId: P, antall: 1, kortId: d.kortId },
          { id: ny, tilleggId: TILLEGG, projectId: P, antall: 1, kortId: d.kortId },
        ],
      }),
    );
    const a = r as Avvist;
    expect([a.resultat, a.grunn]).toEqual(["avvist", "sendtDagLaast"]);
    expect(await prismaTimer.sheetTillegg.findUnique({ where: { id: ny } })).toBeNull();
    expect(await prismaTimer.sheetTillegg.findUnique({ where: { id: c2b.id } })).not.toBeNull();
  });
});

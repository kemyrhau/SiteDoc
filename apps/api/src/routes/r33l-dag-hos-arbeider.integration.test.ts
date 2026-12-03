import { randomUUID } from "node:crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@sitedoc/db";
import { prismaTimer } from "@sitedoc/db-timer";
import { prismaMaskin } from "@sitedoc/db-maskin";
import { prismaVarelager } from "@sitedoc/db-varelager";
import { dagsseddelRouter } from "./timer/dagsseddel";
import { NokkelFeil } from "../trpc/feilformat";

/**
 * R33-L del A (Kenneth 2026-12-03: «hvis en attestant har sendt en dag tilbake til arbeideren. da
 * er timeraden kun tilgjengelig for arbeideren for redigering på web og telefon»): på en dag med
 * status `returned` avviser serveren attestantens linjehandlinger. Mot EKTE Postgres (lokal
 * engangs-DB, aldri test/prod). Faste id-er (prefiks 33a1e0d0), ryddes.
 *
 * L1  `attesterRader` på en ventende linje på en returnert dag avvises; linja står `pending`.
 * L2  `returnerRader` på en ventende linje på en returnert dag avvises; linja og kommentaren står.
 * L3  `gjenaapneRader` på en attestert linje på en returnert dag avvises; linja står `attestert`.
 * L4  Kontroll: på en innsendt dag virker `gjenaapneRader` og `returnerRader` (hele dagen, del B).
 * Alle tre avvisningene blir røde når `krevDagHosAttestant` fjernes.
 */

const id = (n: string) => `33a1e0d0-0000-4000-8000-0000000000${n}`;
const ORG = id("01");
const ANSATT = id("03");
const FADMIN = id("04");
const PJ = id("11");
const ORD = id("41");
const AKT = id("43");
const BRUKERE = [ANSATT, FADMIN];
const NR = randomUUID().slice(0, 8);
const KOMMENTAR = "Rett timene på mandag";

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
const leder = () => dagsseddelRouter.createCaller(ctx(FADMIN));
const radIder = (timerId: string) => ({ timerIder: [timerId], tilleggIder: [], maskinIder: [] });

let datoTeller = 0;
async function nySedel(status: "sent" | "returned", lederKommentar: string | null = null) {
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
      lederKommentar,
    },
  });
  return sid;
}
async function nyRad(sheetId: string, attestertStatus: "pending" | "attestert" | "returnert", fra: string, til: string) {
  const r = await prismaTimer.sheetTimer.create({
    data: {
      sheetId, projectId: PJ, lonnsartId: ORD, aktivitetId: AKT, fraTid: fra, tilTid: til, timer: 2, attestertStatus,
      ...(attestertStatus === "pending" ? {} : { attestertAvUserId: FADMIN, attestertVed: new Date() }),
    },
  });
  return r.id;
}
const radStatus = async (radId: string) =>
  (await prismaTimer.sheetTimer.findUniqueOrThrow({ where: { id: radId }, select: { attestertStatus: true } })).attestertStatus;

/** Feilen må være vaktens (nøkkelen), ikke en annen sperre. */
async function forventDagHosArbeider(kall: Promise<unknown>) {
  const feil = await kall.then(() => null, (e: unknown) => e as { code?: string; cause?: unknown });
  expect(feil, "kallet skulle vært avvist").not.toBeNull();
  expect(feil!.code).toBe("PRECONDITION_FAILED");
  expect(feil!.cause).toBeInstanceOf(NokkelFeil);
  expect((feil!.cause as NokkelFeil).feilNokkel).toBe("timer.feil.dagHosArbeider");
}

async function ryddOpp() {
  const sids = (await prismaTimer.dailySheet.findMany({ where: { userId: { in: BRUKERE } }, select: { id: true } })).map((s) => s.id);
  if (sids.length > 0) {
    for (const t of ["sheet_timer_forslag", "sheet_rad_historikk", "sheet_machines", "sheet_tillegg", "sheet_utlegg", "sheet_timer"]) {
      await prismaTimer.$executeRawUnsafe(`DELETE FROM "timer"."${t}" WHERE sheet_id = ANY($1::text[])`, sids);
    }
    await prismaTimer.dailySheet.deleteMany({ where: { id: { in: sids } } });
  }
  await prismaTimer.lonnsart.deleteMany({ where: { id: ORD } });
  await prismaTimer.aktivitet.deleteMany({ where: { id: AKT } });
  await prisma.activity.deleteMany({ where: { actorUserId: { in: BRUKERE } } });
  await prisma.projectMember.deleteMany({ where: { projectId: PJ } });
  await prisma.project.deleteMany({ where: { id: PJ } });
  await prisma.organizationSetting.deleteMany({ where: { organizationId: ORG } });
  await prisma.organizationModule.deleteMany({ where: { organizationId: ORG } });
  await prisma.organizationMember.deleteMany({ where: { organizationId: ORG } });
  await prisma.organization.deleteMany({ where: { id: ORG } });
  await prisma.user.deleteMany({ where: { id: { in: BRUKERE } } });
}

let S_RET = "";
let R_PEND = "";
let R_ATT = "";
let R_RET = "";
let S_SENT = "";
let K_PEND = "";
let K_ATT = "";

beforeAll(async () => {
  await ryddOpp();
  await prisma.user.createMany({
    data: [
      { id: ANSATT, email: "r33l-ansatt@sitedoc.test", name: "Ansatt", role: "user" },
      { id: FADMIN, email: "r33l-fadmin@sitedoc.test", name: "Lønn", role: "user" },
    ],
  });
  await prisma.organization.create({ data: { id: ORG, name: "R33L firma" } });
  await prisma.organizationMember.createMany({
    data: [
      { userId: ANSATT, organizationId: ORG, status: "aktiv", ansattnummer: "L-1" },
      { userId: FADMIN, organizationId: ORG, status: "aktiv", firmaRoller: ["firma_admin"] },
    ],
  });
  await prisma.organizationModule.create({ data: { organizationId: ORG, moduleSlug: "timer", status: "aktiv" } });
  await prisma.organizationSetting.create({ data: { organizationId: ORG } });
  await prisma.project.create({ data: { id: PJ, projectNumber: `R33L-${NR}`, name: "Bygg", primaryOrganizationId: ORG } });
  await prismaTimer.lonnsart.create({ data: { id: ORD, organizationId: ORG, type: "ordinaer", navn: "Timelønn", erStandardvalg: true, aktiv: true } });
  await prismaTimer.aktivitet.create({ data: { id: AKT, organizationId: ORG, navn: "Bygg" } });

  // Returnert dag: én linje returnert, én ventende, én attestert (delvis retur før R33-L).
  S_RET = await nySedel("returned", KOMMENTAR);
  R_RET = await nyRad(S_RET, "returnert", "07:00", "09:00");
  R_PEND = await nyRad(S_RET, "pending", "09:00", "11:00");
  R_ATT = await nyRad(S_RET, "attestert", "11:00", "13:00");
  // Kontroll: innsendt dag.
  S_SENT = await nySedel("sent");
  K_PEND = await nyRad(S_SENT, "pending", "07:00", "09:00");
  K_ATT = await nyRad(S_SENT, "attestert", "09:00", "11:00");
});

afterAll(async () => {
  await ryddOpp();
});

describe("R33-L del A — en returnert dag er arbeiderens", () => {
  it("🔴 L1: attesterRader på en ventende linje på en returnert dag avvises", async () => {
    await forventDagHosArbeider(leder().attesterRader({ radIder: radIder(R_PEND) }));
    expect(await radStatus(R_PEND)).toBe("pending");
  });

  it("🔴 L2: returnerRader på en ventende linje på en returnert dag avvises", async () => {
    await forventDagHosArbeider(leder().returnerRader({ radIder: radIder(R_PEND), kommentar: "Ny kommentar" }));
    expect(await radStatus(R_PEND)).toBe("pending");
    const sedel = await prismaTimer.dailySheet.findUniqueOrThrow({ where: { id: S_RET }, select: { status: true, lederKommentar: true } });
    expect(sedel).toEqual({ status: "returned", lederKommentar: KOMMENTAR });
  });

  it("🔴 L3: gjenaapneRader på en attestert linje på en returnert dag avvises", async () => {
    await forventDagHosArbeider(leder().gjenaapneRader({ radIder: radIder(R_ATT) }));
    expect(await radStatus(R_ATT)).toBe("attestert");
    expect(await radStatus(R_RET)).toBe("returnert");
  });

  it("L4: kontroll — på en innsendt dag virker gjenåpning og retur som før", async () => {
    await leder().gjenaapneRader({ radIder: radIder(K_ATT) });
    expect(await radStatus(K_ATT)).toBe("pending");
    // Del B: retur gjelder hele dagen — utvalget må dekke alle ventende linjer, og alle står `pending`.
    await leder().returnerRader({ radIder: { timerIder: [K_PEND, K_ATT], tilleggIder: [], maskinIder: [] }, kommentar: "Rett" });
    expect(await radStatus(K_PEND)).toBe("pending");
    expect(await radStatus(K_ATT)).toBe("pending");
    expect((await prismaTimer.dailySheet.findUniqueOrThrow({ where: { id: S_SENT } })).status).toBe("returned");
  });
});

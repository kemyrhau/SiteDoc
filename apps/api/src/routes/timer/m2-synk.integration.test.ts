import { randomUUID } from "node:crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@sitedoc/db";
import { prismaTimer } from "@sitedoc/db-timer";
import { prismaMaskin } from "@sitedoc/db-maskin";
import { prismaVarelager } from "@sitedoc/db-varelager";
import { dagsseddelRouter } from "./dagsseddel";
import { vareforbrukRouter } from "../vareforbruk";

/**
 * M2 + M1 RETUR (Kenneth 2026-12-02 «Nå er timer "nesten" perfekt. Vi mangler dette på telefon»;
 * B90 ja, B118, B120 A) — synken mot EKTE Postgres (engangs-DB), gjennom prosedyrene (`createCaller`).
 *
 *  J2  Attestert tillegg og maskin synket endret → `serverData.hoppetOverRader` med begge id-ene;
 *      serverradene urørt (status, snapshot, verdier).
 *  J3  Pull (`hentEndringerSiden`) med linje korrigert av attestanten → `korrigertAv: {navn, ved}`.
 *  J5  Regel 5: ny sending etter retur med returnert tillegg → tillegget står som «pending». Synken
 *      skriver tillegget fra payloaden (standard «pending»), så J5 kjøres også gjennom `send` (PC),
 *      som bruker samme `nullstillReturnerte` og ikke skriver linjene om (RETUR 2 B).
 *  S2  Stengt kort (B118, som web `krevNyLinjeKortAapen`): ny timer-, tillegg- og maskinlinje på et
 *      kort med attestert linje skrives ikke og meldes i `hoppetOver`/`hoppetOverRader` — aldri
 *      stille tap. Ny linje på et åpent kort skrives som før.
 *  S3  RETUR 3 (testagent 2026-12-03: vare «8/22 53 m3» ført uten nett ble lagret i kortet med attestert
 *      linje): telefonens vare går utenfor synken (`vareforbruk.opprett`, uten `krevTimerad`). Ny vare
 *      på stengt kort — koblet til timeraden, med oppgitt kort og etter regel 3 — avvises med
 *      `timer.feil.harAttestertLinje` og skrives ikke. Kontroll: kortet uten attestert linje tar varen.
 *  S4  RETUR 4 (Kontrollør: mutant MD `kortId ??` → `null ??` overlevde S3): «Del opp» gir to kort med samme
 *      nøkkel. En vare koblet til timeraden skal sjekkes mot DET kortet, ikke det eldste (regel 3):
 *      koblet til det nyeste, stengte kortet → avvist; koblet til det nyeste, åpne kortet når det
 *      eldste er stengt → skrevet på det åpne kortet.
 *  A1  SVAR RETUR 3 (M2 «status vises fra siste synk»): delvis attestering (`attesterRader` på én av to
 *      linjer) bumper sedelens `updatedAt`, så delta-pullen (`hentEndringerSiden` med markøren fra før)
 *      returnerer dagen med linja «attestert». Før rettingen sto dagen urørt og kom ikke med.
 *
 * Fiksturene er V0-fila sine (egne id-er, prefiks 0a720000). J4 (regel 3, senking godtas) står i
 * `fravaer-normtak.integration.test.ts` sammen med de andre normtak-testene.
 */

const id = (n: string) => `0a720000-0000-4000-8000-0000000000${n}`;
const ARB = id("02");
const ATT = id("04");
const ORG = id("01");
const P = id("11");
const TL = id("41");
const AKT = id("44");
const TILLEGG = id("48");
const MASKIN = id("51");
const VARE = id("61");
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
const dag = (userId = ARB) => dagsseddelRouter.createCaller(ctx(userId));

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
  await prismaVarelager.vareforbruk.deleteMany({ where: { registrertAvUserId: ARB } });
  await prismaVarelager.vare.deleteMany({ where: { id: VARE } });
  await prismaMaskin.equipment.deleteMany({ where: { id: MASKIN } });
  await prismaTimer.tillegg.deleteMany({ where: { id: TILLEGG } });
  await prismaTimer.lonnsart.deleteMany({ where: { id: TL } });
  await prismaTimer.aktivitet.deleteMany({ where: { id: AKT } });
  await prisma.activity.deleteMany({ where: { actorUserId: { in: [ARB, ATT] } } });
  await prisma.projectModule.deleteMany({ where: { projectId: P } });
  await prisma.projectMember.deleteMany({ where: { projectId: P } });
  await prisma.project.deleteMany({ where: { id: P } });
  await prisma.organizationSetting.deleteMany({ where: { organizationId: ORG } });
  await prisma.organizationModule.deleteMany({ where: { organizationId: ORG } });
  await prisma.organizationMember.deleteMany({ where: { organizationId: ORG } });
  await prisma.organization.deleteMany({ where: { id: ORG } });
  await prisma.user.deleteMany({ where: { id: { in: [ARB, ATT] } } });
}

beforeAll(async () => {
  await ryddOpp();
  await prisma.user.create({ data: { id: ARB, email: "m2-arbeider@sitedoc.test", name: "Arbeider M2", role: "user" } });
  await prisma.organization.create({ data: { id: ORG, name: "M2-firma" } });
  await prisma.user.create({ data: { id: ATT, email: "m2-attestant@sitedoc.test", name: "Attestant M2", role: "user" } });
  await prisma.organizationMember.createMany({
    data: [ARB, ATT].map((userId) => ({ userId, organizationId: ORG, status: "aktiv" })),
  });
  await prisma.organizationModule.createMany({
    data: ["timer", "maskin", "varelager"].map((moduleSlug) => ({ organizationId: ORG, moduleSlug, status: "aktiv" })),
  });
  await prisma.organizationSetting.create({ data: { organizationId: ORG, timerRegistreringsmodus: "prosjektkort" } });
  await prisma.project.create({ data: { id: P, projectNumber: "M2-1", name: "M2 prosjekt", primaryOrganizationId: ORG } });
  await prisma.projectModule.createMany({
    data: ["timer", "varelager"].map((moduleSlug) => ({ projectId: P, moduleSlug, organizationId: ORG, status: "aktiv" })),
  });
  await prisma.projectMember.createMany({
    data: [
      { userId: ARB, projectId: P, role: "member" },
      { userId: ATT, projectId: P, role: "member", kanAttestere: true },
    ],
  });
  await prismaTimer.lonnsart.create({
    data: { id: TL, organizationId: ORG, type: "ordinaer", navn: "Timelønn", erStandardvalg: true, aktiv: true, rekkefolge: 1 },
  });
  await prismaTimer.aktivitet.create({ data: { id: AKT, organizationId: ORG, navn: "Anleggsarbeid" } });
  await prismaTimer.tillegg.create({ data: { id: TILLEGG, organizationId: ORG, navn: "Smuss", type: "avhuking" } });
  await prismaVarelager.vare.create({ data: { id: VARE, organizationId: ORG, navn: "Pukk 8-22", enhet: "m3" } });
  await prismaMaskin.equipment.create({
    data: { id: MASKIN, organizationId: ORG, kategori: "anleggsmaskin", type: "gravemaskin", internNavn: "Graver", utleieEnhet: "time" },
  });
});
afterAll(ryddOpp);

type SynkData = {
  hoppetOver?: string[];
  hoppetOverRader?: { tillegg: string[]; maskin: string[] };
  rader: { id: string }[];
};
const data = (svar: unknown) => (svar as { serverData: SynkData }).serverData;

describe("M2 RETUR — synken på telefonens linjer", () => {
  it("J2: attestert tillegg og maskin synket endret → hoppetOverRader med begge id-ene, serverradene urørt", async () => {
    const d = await nyDag();
    const svar = await synk(
      sedel(d, {
        tillegg: [{ id: d.tillegg.id, projectId: P, tilleggId: TILLEGG, antall: 3, kommentar: "Endret", kortId: d.kortId }],
        maskiner: [{ id: d.maskin.id, projectId: P, vehicleId: MASKIN, timer: 5, fraTid: "07:00", tilTid: "12:00", kortId: d.kortId }],
      }),
    );
    expect(svar.resultat).toBe("ok");
    expect(data(svar).hoppetOverRader).toEqual({ tillegg: [d.tillegg.id], maskin: [d.maskin.id] });
    await forventTilleggMaskinUrort(d);
  });

  it("J5: regel 5 — ny sending etter retur med returnert tillegg → tillegget «pending», dagen sendt", async () => {
    const dato = nyDato();
    const sheetId = randomUUID();
    const kortId = randomUUID();
    await prismaTimer.dailySheet.create({
      data: { id: sheetId, clientUuid: sheetId, organizationId: ORG, userId: ARB, registrertAvUserId: ARB, aktivitetId: AKT, dato, status: "returned" },
    });
    const t = await prismaTimer.sheetTimer.create({
      data: { sheetId, aktivitetId: AKT, projectId: P, kortId, lonnsartId: TL, pauseMin: 0, fraTid: "07:00", tilTid: "11:00", timer: 4, attestertStatus: "returnert" },
    });
    const tl = await prismaTimer.sheetTillegg.create({
      data: { sheetId, tilleggId: TILLEGG, projectId: P, antall: 1, kortId, attestertStatus: "returnert" },
    });
    const svar = await dag().syncBatch({
      sedler: [
        {
          clientUuid: sheetId, projectId: P, aktivitetId: AKT, dato: iso(dato), status: "sent", pauseMin: 0,
          // Prosjektkort-modus: regel 2 krever beskrivelse før regel 5 prøves (RETUR 2 A).
          timer: [timerRad(t.id, "07:00", "11:00", 4, { kortId, serverVersjon: t.updatedAt.toISOString(), endretLokalt: true, beskrivelse: "Graving" })],
          tillegg: [{ id: tl.id, projectId: P, tilleggId: TILLEGG, antall: 2, kortId }],
          maskiner: [], utlegg: [],
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
        } as any,
      ],
    });
    expect(svar.resultater[0]!.resultat).toBe("ok");
    expect((await prismaTimer.dailySheet.findUniqueOrThrow({ where: { id: sheetId } })).status).toBe("sent");
    const etter = await prismaTimer.sheetTillegg.findUniqueOrThrow({ where: { id: tl.id } });
    expect([etter.attestertStatus, Number(etter.antall)]).toEqual(["pending", 2]);
  });

  it("J5 via send (PC): returnert dag med returnert timer, tillegg og maskin → send → alle «pending»", async () => {
    const dato = nyDato();
    const sheetId = randomUUID();
    const kortId = randomUUID();
    await prismaTimer.dailySheet.create({
      data: { id: sheetId, clientUuid: sheetId, organizationId: ORG, userId: ARB, registrertAvUserId: ARB, aktivitetId: AKT, dato, status: "returned" },
    });
    const t = await prismaTimer.sheetTimer.create({
      data: {
        sheetId, aktivitetId: AKT, projectId: P, kortId, lonnsartId: TL, pauseMin: 0, fraTid: "07:00", tilTid: "11:00", timer: 4,
        beskrivelse: "Graving", attestertStatus: "returnert",
      },
    });
    const tl = await prismaTimer.sheetTillegg.create({
      data: { sheetId, tilleggId: TILLEGG, projectId: P, antall: 1, kortId, attestertStatus: "returnert" },
    });
    const m = await prismaTimer.sheetMachine.create({
      data: { sheetId, vehicleId: MASKIN, projectId: P, timer: 2, fraTid: "07:00", tilTid: "09:00", kortId, sheetTimerId: t.id, attestertStatus: "returnert" },
    });
    await dag().send({ id: sheetId });
    expect((await prismaTimer.dailySheet.findUniqueOrThrow({ where: { id: sheetId } })).status).toBe("sent");
    expect((await prismaTimer.sheetTimer.findUniqueOrThrow({ where: { id: t.id } })).attestertStatus).toBe("pending");
    expect((await prismaTimer.sheetTillegg.findUniqueOrThrow({ where: { id: tl.id } })).attestertStatus).toBe("pending");
    expect((await prismaTimer.sheetMachine.findUniqueOrThrow({ where: { id: m.id } })).attestertStatus).toBe("pending");
  });

  it("S2: ny timer-, tillegg- og maskinlinje på stengt kort → ikke skrevet, meldt i hoppetOver/hoppetOverRader", async () => {
    const d = await nyDag();
    const nyTimer = randomUUID();
    const nyttTillegg = randomUUID();
    const nyttViaTimer = randomUUID(); // uten kortId — kortet utledes fra timeraden (sheetTimerId)
    const nyMaskin = randomUUID();
    const svar = await synk(
      sedel(d, {
        timer: [timerRad(nyTimer, "15:00", "16:00", 1, { kortId: d.kortId, endretLokalt: true })],
        tillegg: [
          { id: nyttTillegg, projectId: P, tilleggId: TILLEGG, antall: 1, kortId: d.kortId },
          { id: nyttViaTimer, projectId: P, tilleggId: TILLEGG, antall: 1, sheetTimerId: d.b.id },
        ],
        maskiner: [{ id: nyMaskin, projectId: P, vehicleId: MASKIN, timer: 1, fraTid: "15:00", tilTid: "16:00", kortId: d.kortId }],
      }),
    );
    expect(svar.resultat).toBe("ok");
    expect(data(svar).hoppetOver).toContain(nyTimer);
    expect(data(svar).hoppetOverRader?.tillegg.sort()).toEqual([nyttTillegg, nyttViaTimer].sort());
    expect(data(svar).hoppetOverRader?.maskin).toEqual([nyMaskin]);
    expect(await prismaTimer.sheetTimer.findUnique({ where: { id: nyTimer } })).toBeNull();
    expect(await prismaTimer.sheetTillegg.findUnique({ where: { id: nyttTillegg } })).toBeNull();
    expect(await prismaTimer.sheetTillegg.findUnique({ where: { id: nyttViaTimer } })).toBeNull();
    expect(await prismaTimer.sheetMachine.findUnique({ where: { id: nyMaskin } })).toBeNull();
    await forventUrort(d);
    await forventTilleggMaskinUrort(d);
  });

  it("S2 kontroll: ny linje på et åpent kort samme dag skrives som før", async () => {
    const d = await nyDag();
    const aapentKort = randomUUID();
    const nyTimer = randomUUID();
    const nyttTillegg = randomUUID();
    const svar = await synk(
      sedel(d, {
        timer: [timerRad(nyTimer, "15:00", "16:00", 1, { kortId: aapentKort, endretLokalt: true })],
        tillegg: [{ id: nyttTillegg, projectId: P, tilleggId: TILLEGG, antall: 1, kortId: aapentKort }],
      }),
    );
    expect(svar.resultat).toBe("ok");
    expect(data(svar).hoppetOver ?? []).not.toContain(nyTimer);
    expect(data(svar).hoppetOverRader).toBeUndefined();
    expect(await prismaTimer.sheetTimer.findUnique({ where: { id: nyTimer } })).not.toBeNull();
    expect(await prismaTimer.sheetTillegg.findUnique({ where: { id: nyttTillegg } })).not.toBeNull();
  });
});

describe("M2 + M1 RETUR 3 — ny vare fra telefonens kø på stengt kort", () => {
  const vare = () => vareforbrukRouter.createCaller(ctx(ARB));
  /** Som telefonens kø (`planleggVaresending`): klient-id, ingen `krevTimerad`. */
  const vareFraKo = (d: Dag, ekstra: Record<string, unknown> = {}) => ({
    id: randomUUID(), projectId: P, dato: iso(d.dato), vareId: VARE, antall: 53, dagsseddelId: d.sheetId, ...ekstra,
  });
  const avvist = { code: "PRECONDITION_FAILED", message: expect.stringContaining("attestert linje") };

  it("S3: koblet til timeraden, oppgitt kort og regel 3 → avvist, ingen rad skrevet", async () => {
    const d = await nyDag();
    const koblet = vareFraKo(d, { sheetTimerId: d.b.id });
    const oppgitt = vareFraKo(d, { kortId: d.kortId });
    const regel3 = vareFraKo(d); // uten kort og rad — samme nøkkel som kortet (prosjekt P)
    for (const inn of [koblet, oppgitt, regel3]) {
      await expect(vare().opprett(inn)).rejects.toMatchObject(avvist);
      expect(await prismaVarelager.vareforbruk.findUnique({ where: { id: inn.id } })).toBeNull();
    }
    await forventUrort(d);
  });

  it("S3 kontroll: kortet uten attestert linje (erstattet teller ikke) tar varen som før", async () => {
    const d = await nyDag("erstattet");
    const inn = vareFraKo(d, { sheetTimerId: d.b.id });
    await vare().opprett(inn);
    const rad = await prismaVarelager.vareforbruk.findUnique({ where: { id: inn.id } });
    expect(rad?.kortId).toBe(d.kortId);
  });

  /**
   * «Del opp»: to kort med samme nøkkel (prosjekt P) på én returnert dag. Kort A er eldst (radene
   * 1 t eldre), kort B nyest. Hvert kort har en åpen timerad; `stengt` sier hvilket kort som også
   * har en attestert linje.
   */
  async function delOppDag(stengt: "eldste" | "nyeste") {
    const dato = nyDato();
    const sheetId = randomUUID();
    const [kortA, kortB] = [randomUUID(), randomUUID()];
    await prismaTimer.dailySheet.create({
      data: { id: sheetId, clientUuid: sheetId, organizationId: ORG, userId: ARB, registrertAvUserId: ARB, aktivitetId: AKT, dato, status: "returned" },
    });
    const t0 = Date.now() - 2 * 3_600_000;
    const rad = (kortId: string, fra: string, til: string, timer: number, ms: number, attestert = false) =>
      prismaTimer.sheetTimer.create({
        data: {
          sheetId, aktivitetId: AKT, projectId: P, kortId, lonnsartId: TL, pauseMin: 0, fraTid: fra, tilTid: til, timer,
          createdAt: new Date(ms),
          ...(attestert ? { attestertStatus: "attestert", attestertSnapshot: SNAPSHOT } : {}),
        },
      });
    const aAapen = await rad(kortA, "07:00", "09:00", 2, t0);
    if (stengt === "eldste") await rad(kortA, "09:00", "10:00", 1, t0 + 1, true);
    const bAapen = await rad(kortB, "12:00", "14:00", 2, t0 + 3_600_000);
    if (stengt === "nyeste") await rad(kortB, "14:00", "15:00", 1, t0 + 3_600_001, true);
    return { sheetId, dato, kortA, kortB, aAapen, bAapen };
  }

  it("🔴 S4: «Del opp» — vare koblet til timeraden på det nyeste, stengte kortet (eldste åpent) → avvist", async () => {
    const d = await delOppDag("nyeste");
    const inn = { id: randomUUID(), projectId: P, dato: iso(d.dato), vareId: VARE, antall: 53, dagsseddelId: d.sheetId, sheetTimerId: d.bAapen.id };
    await expect(vare().opprett(inn)).rejects.toMatchObject(avvist);
    expect(await prismaVarelager.vareforbruk.findUnique({ where: { id: inn.id } })).toBeNull();
  });

  it("🔴 S4 omvendt: eldste kort stengt, vare koblet til timeraden på det nyeste, åpne kortet → skrevet der", async () => {
    const d = await delOppDag("eldste");
    const inn = { id: randomUUID(), projectId: P, dato: iso(d.dato), vareId: VARE, antall: 53, dagsseddelId: d.sheetId, sheetTimerId: d.bAapen.id };
    await vare().opprett(inn);
    const rad = await prismaVarelager.vareforbruk.findUnique({ where: { id: inn.id } });
    expect(rad?.kortId).toBe(d.kortB);
  });
});

describe("M2 SVAR RETUR 3 — delvis attestering når telefonen ved vanlig synk", () => {
  it("A1: attestant attesterer én av to linjer → delta-pullen med markøren fra før gir dagen med «attestert»", async () => {
    const dato = nyDato();
    const sheetId = randomUUID();
    const kortId = randomUUID();
    await prismaTimer.dailySheet.create({
      data: { id: sheetId, clientUuid: sheetId, organizationId: ORG, userId: ARB, registrertAvUserId: ARB, aktivitetId: AKT, dato, status: "sent" },
    });
    const felles = { sheetId, aktivitetId: AKT, projectId: P, kortId, lonnsartId: TL, pauseMin: 0 };
    const a = await prismaTimer.sheetTimer.create({ data: { ...felles, fraTid: "07:00", tilTid: "11:00", timer: 4 } });
    // B118: dagsvakten nekter attestanten å la en av SINE ventende linjer ligge. Den andre linja står
    // derfor uten prosjekt (fravær = lønnsansvarlig, ATT har ikke retten) — fortsatt en delvis dag.
    const b = await prismaTimer.sheetTimer.create({
      data: { ...felles, projectId: null, utenProsjekt: true, fraTid: "12:00", tilTid: "15:00", timer: 3 },
    });
    // Telefonens markør: etter at dagen ble skrevet (siste synk), før attesteringen.
    const foer = await prismaTimer.dailySheet.findUniqueOrThrow({ where: { id: sheetId } });
    const markor = new Date(foer.updatedAt.getTime() + 1).toISOString();
    await new Promise((r) => setTimeout(r, 20));

    await dag(ATT).attesterRader({ radIder: { timerIder: [a.id], tilleggIder: [], maskinIder: [] } });

    const etter = await prismaTimer.dailySheet.findUniqueOrThrow({ where: { id: sheetId } });
    expect(etter.status).toBe("sent"); // delvis: dagen er ikke ferdig attestert
    const pull = await dag(ARB).hentEndringerSiden({ sistSynkronisert: markor, organizationId: ORG });
    const s = pull.sedler.find((x) => x.id === sheetId);
    expect(s).toBeDefined();
    const status = new Map(s!.timer.map((t) => [t.id, (t as { attestertStatus?: string }).attestertStatus]));
    expect(status.get(a.id)).toBe("attestert");
    expect(status.get(b.id)).toBe("pending");
  });
});

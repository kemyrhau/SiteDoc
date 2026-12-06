import { randomUUID } from "node:crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@sitedoc/db";
import { prismaTimer } from "@sitedoc/db-timer";
import { prismaMaskin } from "@sitedoc/db-maskin";
import { prismaVarelager } from "@sitedoc/db-varelager";
import { dagsseddelRouter } from "./timer/dagsseddel";
import { vareforbrukRouter } from "./vareforbruk";
import { oppmotePeriodeRouter } from "./oppmotePeriode";
import { sikreKortId } from "../services/timer/kortId";

/**
 * Runde 22 (c2b) (Kenneth steg 9: «mangler å kunne legge til varer, tillegg, utlegg og reise»),
 * mot EKTE Postgres (lokal sandkasse): attestanten legger til tillegg, utlegg, vare, maskin og
 * reise på en sendt dag, og linja får merket «Lagt til av» (`linje_lagt_til`) — hos eieren
 * (`hentMedId`) og hos attestanten (`hentForAttestering`). Vakter: valget «rediger ved
 * attestering» av, annet firma, egen sedel og arbeid (bare eieren). Egen fil: rate-grensen på
 * mutasjoner pr. bruker. Faste id-er med prefiks d2ab0d02.
 */

const id = (n: string) => `d2ab0d02-0000-4000-8000-0000000000${n}`;
const ORG = id("01");
const ORG2 = id("02"); // annet firma
const ARB = id("03");
const ATT = id("04");
const ARB2 = id("05"); // ansatt i annet firma
const P1 = id("11");
const P3 = id("13"); // prosjekt i annet firma
const ORD = id("41");
const ORD2 = id("42");
const AKT = id("43");
const AKT2 = id("44");
const MASKIN = id("51");
const VARE = id("61");
const TL = id("71");
const TL2 = id("73");
const KAT = id("72");
const BRUKERE = [ARB, ATT, ARB2];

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
const vare = (userId: string) => vareforbrukRouter.createCaller(ctx(userId));
const oppmote = (userId: string) => oppmotePeriodeRouter.createCaller(ctx(userId));

let datoTeller = 0;
const nyDato = () => new Date(Date.UTC(2026, 10, 2) + datoTeller++ * 86_400_000);

/** Sedel med én arbeidsrad 07–11 (4 t) i P1. */
async function nyDag(o: { eier?: string; status?: string; org?: string; projectId?: string; lonnsart?: string; aktivitet?: string } = {}) {
  const sheetId = randomUUID();
  const dato = nyDato();
  const kortId = randomUUID();
  const eier = o.eier ?? ARB;
  await prismaTimer.dailySheet.create({
    data: {
      id: sheetId, clientUuid: sheetId, organizationId: o.org ?? ORG, userId: eier, registrertAvUserId: eier,
      aktivitetId: o.aktivitet ?? AKT, dato, status: o.status ?? "sent",
    },
  });
  const rad = await prismaTimer.sheetTimer.create({
    data: {
      sheetId, projectId: o.projectId ?? P1, lonnsartId: o.lonnsart ?? ORD, aktivitetId: o.aktivitet ?? AKT,
      fraTid: "07:00", tilTid: "11:00", timer: 4, kortId,
    },
  });
  await sikreKortId(prismaTimer, sheetId);
  return { sheetId, kortId, rad: rad.id, dato: dato.toISOString().slice(0, 10) };
}

/** Linjene på sedelen og merkepostene — det vaktene sier skal stå urørt. */
async function tilstand(sheetId: string) {
  const [timer, maskiner, tillegg, utlegg, varer, poster] = await Promise.all([
    prismaTimer.sheetTimer.count({ where: { sheetId } }),
    prismaTimer.sheetMachine.count({ where: { sheetId } }),
    prismaTimer.sheetTillegg.count({ where: { sheetId } }),
    prismaTimer.sheetUtlegg.count({ where: { sheetId } }),
    prismaVarelager.vareforbruk.count({ where: { dagsseddelId: sheetId } }),
    prisma.activity.count({ where: { targetId: sheetId, action: "linje_lagt_til" } }),
  ]);
  return { timer, maskiner, tillegg, utlegg, varer, poster };
}

// Kenneth 2026-12-06 («kost -> ingen timerad -> skal ikke være lov»): tillegget føres på dagens timerad i
// prosjektet (finnes ingen, avvises det som før).
const leggTilTillegg = async (userId: string, sheetId: string, projectId = P1, tilleggId = TL) => {
  const rad = await prismaTimer.sheetTimer.findFirst({ where: { sheetId, projectId, attestertStatus: { not: "erstattet" } }, select: { id: true } });
  return dag(userId).tilfoyTilleggRad({ sheetId, projectId, tilleggId, antall: 2, ...(rad ? { sheetTimerId: rad.id } : {}) });
};
const leggTilVare = (userId: string, d: { sheetId: string; rad: string; dato: string }, projectId = P1) =>
  vare(userId).opprett({ projectId, dato: d.dato, vareId: VARE, antall: 3, dagsseddelId: d.sheetId, sheetTimerId: d.rad });

async function ryddOpp() {
  const sedler = await prismaTimer.dailySheet.findMany({ where: { userId: { in: BRUKERE } }, select: { id: true } });
  const sids = sedler.map((s) => s.id);
  if (sids.length > 0) {
    for (const t of ["sheet_timer_forslag", "sheet_rad_historikk", "sheet_machines", "sheet_tillegg", "sheet_utlegg", "sheet_timer"]) {
      await prismaTimer.$executeRawUnsafe(`DELETE FROM "timer"."${t}" WHERE sheet_id = ANY($1::text[])`, sids);
    }
    await prismaVarelager.vareforbruk.deleteMany({ where: { dagsseddelId: { in: sids } } });
    await prismaTimer.dailySheet.deleteMany({ where: { id: { in: sids } } });
  }
  await prismaVarelager.vare.deleteMany({ where: { id: VARE } });
  await prismaMaskin.equipment.deleteMany({ where: { id: MASKIN } });
  await prismaTimer.tillegg.deleteMany({ where: { id: { in: [TL, TL2] } } });
  await prismaTimer.expenseCategory.deleteMany({ where: { id: KAT } });
  await prismaTimer.lonnsart.deleteMany({ where: { id: { in: [ORD, ORD2] } } });
  await prismaTimer.aktivitet.deleteMany({ where: { id: { in: [AKT, AKT2] } } });
  await prisma.activity.deleteMany({ where: { actorUserId: { in: BRUKERE } } });
  await prisma.projectModule.deleteMany({ where: { projectId: { in: [P1, P3] } } });
  await prisma.projectMember.deleteMany({ where: { projectId: { in: [P1, P3] } } });
  await prisma.project.deleteMany({ where: { id: { in: [P1, P3] } } });
  await prisma.organizationSetting.deleteMany({ where: { organizationId: { in: [ORG, ORG2] } } });
  await prisma.organizationModule.deleteMany({ where: { organizationId: { in: [ORG, ORG2] } } });
  await prisma.oppmotePeriode.deleteMany({ where: { organizationId: { in: [ORG, ORG2] } } });
  await prisma.oppmotested.deleteMany({ where: { organizationId: { in: [ORG, ORG2] } } });
  await prisma.organizationMember.deleteMany({ where: { organizationId: { in: [ORG, ORG2] } } });
  await prisma.organization.deleteMany({ where: { id: { in: [ORG, ORG2] } } });
  await prisma.user.deleteMany({ where: { id: { in: BRUKERE } } });
}

async function seed() {
  await prisma.user.createMany({
    data: [
      { id: ARB, email: "r22c2b-arbeider@sitedoc.test", name: "Ola arbeider", role: "user" },
      { id: ATT, email: "r22c2b-attestant@sitedoc.test", name: "Kari attestant", role: "user" },
      { id: ARB2, email: "r22c2b-arbeider2@sitedoc.test", name: "Per annet firma", role: "user" },
    ],
  });
  await prisma.organization.createMany({ data: [{ id: ORG, name: "r22c2b-firma" }, { id: ORG2, name: "r22c2b-annet" }] });
  await prisma.organizationMember.createMany({
    data: [
      { userId: ARB, organizationId: ORG, status: "aktiv" },
      { userId: ATT, organizationId: ORG, status: "aktiv" },
      { userId: ARB2, organizationId: ORG2, status: "aktiv" },
    ],
  });
  await prisma.organizationModule.createMany({
    data: [ORG, ORG2].flatMap((organizationId) =>
      ["timer", "maskin", "varelager"].map((moduleSlug) => ({ organizationId, moduleSlug, status: "aktiv" })),
    ),
  });
  // Begge firmaer tillater retting ved attestering: annet firma stoppes av firmagrensen, ikke valget.
  await prisma.organizationSetting.createMany({
    data: [ORG, ORG2].map((organizationId) => ({ organizationId, tillattRedigerVedAttestering: true })),
  });
  await prisma.project.createMany({
    data: [
      { id: P1, projectNumber: "C2B-1", name: "c2b P1", primaryOrganizationId: ORG },
      { id: P3, projectNumber: "C2B-3", name: "c2b P3", primaryOrganizationId: ORG2 },
    ],
  });
  await prisma.projectMember.createMany({
    data: [
      { userId: ARB, projectId: P1, role: "member" },
      { userId: ATT, projectId: P1, role: "member", kanAttestere: true },
      { userId: ARB2, projectId: P3, role: "member" },
    ],
  });
  await prisma.projectModule.createMany({
    data: [
      ...["timer", "varelager"].map((moduleSlug) => ({ projectId: P1, moduleSlug, organizationId: ORG, status: "aktiv" })),
      ...["timer", "varelager"].map((moduleSlug) => ({ projectId: P3, moduleSlug, organizationId: ORG2, status: "aktiv" })),
    ],
  });
  await prismaTimer.lonnsart.createMany({
    data: [
      { id: ORD, organizationId: ORG, type: "ordinaer", navn: "Timelønn", erStandardvalg: true, aktiv: true },
      { id: ORD2, organizationId: ORG2, type: "ordinaer", navn: "Timelønn", erStandardvalg: true, aktiv: true },
    ],
  });
  await prismaTimer.aktivitet.createMany({
    data: [
      { id: AKT, organizationId: ORG, navn: "Anleggsarbeid" },
      { id: AKT2, organizationId: ORG2, navn: "Anleggsarbeid" },
    ],
  });
  await prismaTimer.tillegg.createMany({
    data: [
      { id: TL, organizationId: ORG, navn: "Smusstillegg", type: "avhuking" },
      { id: TL2, organizationId: ORG2, navn: "Smusstillegg", type: "avhuking" },
    ],
  });
  await prismaTimer.expenseCategory.create({ data: { id: KAT, organizationId: ORG, navn: "Parkering" } });
  await prismaMaskin.equipment.create({ data: { id: MASKIN, organizationId: ORG, kategori: "anleggsmaskin", type: "gravemaskin" } });
  await prismaVarelager.vare.create({ data: { id: VARE, organizationId: ORG, navn: "Fugesand", enhet: "sekk" } });
}

beforeAll(async () => {
  await ryddOpp();
  await seed();
});
afterAll(ryddOpp);

describe("runde 22 (c2b) — attestanten legger til, merket «Lagt til av»", () => {
  it("tillegg, utlegg, vare, maskin og reise på en sendt dag: linja venter og får merket hos begge", async () => {
    const d = await nyDag();
    const tl = await leggTilTillegg(ATT, d.sheetId);
    const ut = await dag(ATT).tilfoyUtleggRad({ sheetId: d.sheetId, projectId: P1, expenseCategoryId: KAT, belop: 80 });
    const v = await leggTilVare(ATT, d);
    const m = await dag(ATT).maskin.tilfoy({ sheetId: d.sheetId, projectId: P1, vehicleId: MASKIN, timer: 2, sheetTimerId: d.rad });
    const r = await dag(ATT).tilfoyTimerRad({
      sheetId: d.sheetId, projectId: P1, lonnsartId: ORD, aktivitetId: AKT, timer: 1, fraTid: "15:00", tilTid: "16:00",
      erReise: true, reiseKilde: "manuell", reiseRetning: "retur",
    });

    // Linjene venter på attestering (attesteringen viser og attesterer dem som de andre).
    const [tlRad, mRad, rRad] = await Promise.all([
      prismaTimer.sheetTillegg.findUniqueOrThrow({ where: { id: tl.id } }),
      prismaTimer.sheetMachine.findUniqueOrThrow({ where: { id: m.id } }),
      prismaTimer.sheetTimer.findUniqueOrThrow({ where: { id: r.id } }),
    ]);
    expect([tlRad.attestertStatus, mRad.attestertStatus, rRad.attestertStatus]).toEqual(["pending", "pending", "pending"]);
    expect(rRad.erReise).toBe(true);
    expect((await prismaTimer.dailySheet.findUniqueOrThrow({ where: { id: d.sheetId } })).status).toBe("sent");

    const forventet = [`tillegg:${tl.id}`, `utlegg:${ut.id}`, `vare:${v.id}`, `maskin:${m.id}`, `reise:${r.id}`].sort();
    const hosAttestant = (await dag(ATT).hentForAttestering({ id: d.sheetId })).lagtTil;
    expect(Object.keys(hosAttestant).sort()).toEqual(forventet);
    expect(Object.values(hosAttestant).every((l) => l.avNavn === "Kari attestant" && !Number.isNaN(Date.parse(l.ved)))).toBe(true);
    // Attesteringslista (siden attestanten arbeider i) bærer de samme merkene.
    const liste = await dag(ATT).hentTilAttesteringFirma({ organizationId: ORG, fraOgMed: d.dato, tilOgMed: d.dato });
    const iLista = (liste as unknown as { id: string; lagtTil: Record<string, unknown> }[]).find((s) => s.id === d.sheetId);
    expect(Object.keys(iLista?.lagtTil ?? {}).sort()).toEqual(forventet);
    const hosEier = (await dag(ARB).hentMedId({ id: d.sheetId })).lagtTil;
    expect(Object.keys(hosEier).sort()).toEqual(forventet);
    expect(hosEier[`vare:${v.id}`]?.avNavn).toBe("Kari attestant");
  });

  it("eierens egne linjer får ikke merket", async () => {
    const d = await nyDag({ status: "draft" });
    await leggTilTillegg(ARB, d.sheetId);
    await leggTilVare(ARB, d);
    expect((await tilstand(d.sheetId)).poster).toBe(0);
    expect((await dag(ARB).hentMedId({ id: d.sheetId })).lagtTil).toEqual({});
  });

  it("valget «rediger ved attestering» av: nei, og ingenting endret", async () => {
    const d = await nyDag();
    const foer = await tilstand(d.sheetId);
    await prisma.organizationSetting.update({ where: { organizationId: ORG }, data: { tillattRedigerVedAttestering: false } });
    try {
      await expect(leggTilTillegg(ATT, d.sheetId)).rejects.toThrow(/Rediger ved attestering er ikke tillatt/);
      await expect(leggTilVare(ATT, d)).rejects.toThrow(/Rediger ved attestering er ikke tillatt/);
      await expect(
        dag(ATT).maskin.tilfoy({ sheetId: d.sheetId, projectId: P1, vehicleId: MASKIN, timer: 1, sheetTimerId: d.rad }),
      ).rejects.toThrow(/Rediger ved attestering er ikke tillatt/);
    } finally {
      await prisma.organizationSetting.update({ where: { organizationId: ORG }, data: { tillattRedigerVedAttestering: true } });
    }
    expect(await tilstand(d.sheetId)).toEqual(foer);
  });

  it("annet firma: nei, verken med det andre firmaets prosjekt eller med eget, og ingenting endret", async () => {
    const d = await nyDag({ eier: ARB2, org: ORG2, projectId: P3, lonnsart: ORD2, aktivitet: AKT2 });
    const foer = await tilstand(d.sheetId);
    await expect(leggTilTillegg(ATT, d.sheetId, P3, TL2)).rejects.toThrow();
    await expect(leggTilTillegg(ATT, d.sheetId, P1, TL)).rejects.toThrow();
    await expect(leggTilVare(ATT, d, P3)).rejects.toThrow();
    expect(await tilstand(d.sheetId)).toEqual(foer);
  });

  it("dagen er ikke sendt (attestert, returnert): nei for alle fem, og ingenting endret", async () => {
    for (const status of ["accepted", "returned"]) {
      const d = await nyDag({ status });
      const foer = await tilstand(d.sheetId);
      await expect(leggTilTillegg(ATT, d.sheetId)).rejects.toThrow();
      await expect(dag(ATT).tilfoyUtleggRad({ sheetId: d.sheetId, projectId: P1, expenseCategoryId: KAT, belop: 80 })).rejects.toThrow();
      await expect(leggTilVare(ATT, d)).rejects.toThrow();
      await expect(
        dag(ATT).maskin.tilfoy({ sheetId: d.sheetId, projectId: P1, vehicleId: MASKIN, timer: 1, sheetTimerId: d.rad }),
      ).rejects.toThrow();
      await expect(
        dag(ATT).tilfoyTimerRad({
          sheetId: d.sheetId, projectId: P1, lonnsartId: ORD, aktivitetId: AKT, timer: 1, fraTid: "15:00", tilTid: "16:00",
          erReise: true, reiseKilde: "manuell", reiseRetning: "retur",
        }),
      ).rejects.toThrow();
      expect(await tilstand(d.sheetId)).toEqual(foer);
      expect((await prismaTimer.dailySheet.findUniqueOrThrow({ where: { id: d.sheetId } })).status).toBe(status);
    }
    // Attestert dag: porten sier hvorfor (statuskravet i `krevDelJobbTilgang`).
    const attestert = await nyDag({ status: "accepted" });
    await expect(leggTilTillegg(ATT, attestert.sheetId)).rejects.toThrow(/venter på attestering \(status: accepted\)/);
  });

  it("merket leveres bare for linjer leseren får: en post for en linje utenfor listene filtreres bort", async () => {
    const d = await nyDag();
    const tl = await leggTilTillegg(ATT, d.sheetId);
    const fremmed = randomUUID();
    await prisma.activity.create({
      data: {
        organizationId: ORG, projectId: P1, actorUserId: ATT, action: "linje_lagt_til", targetType: "DailySheet",
        targetId: d.sheetId, payload: { sedelEier: ARB, radType: "tillegg", radId: fremmed },
      },
    });
    const hosAttestant = (await dag(ATT).hentForAttestering({ id: d.sheetId })).lagtTil;
    expect(Object.keys(hosAttestant)).toEqual([`tillegg:${tl.id}`]);
    const liste = await dag(ATT).hentTilAttesteringFirma({ organizationId: ORG, fraOgMed: d.dato, tilOgMed: d.dato });
    const iLista = (liste as unknown as { id: string; lagtTil: Record<string, unknown> }[]).find((s) => s.id === d.sheetId);
    expect(Object.keys(iLista?.lagtTil ?? {})).toEqual([`tillegg:${tl.id}`]);
  });

  it("egen sendt sedel og arbeid på en annens: nei, og ingenting endret", async () => {
    const egen = await nyDag({ eier: ATT });
    const foerEgen = await tilstand(egen.sheetId);
    await expect(leggTilTillegg(ATT, egen.sheetId)).rejects.toThrow();
    expect(await tilstand(egen.sheetId)).toEqual(foerEgen);

    const d = await nyDag();
    const foer = await tilstand(d.sheetId);
    await expect(
      dag(ATT).tilfoyTimerRad({ sheetId: d.sheetId, projectId: P1, lonnsartId: ORD, aktivitetId: AKT, timer: 1, fraTid: "12:00", tilTid: "13:00" }),
    ).rejects.toThrow(/Du eier ikke denne dagsseddelen/);
    expect(await tilstand(d.sheetId)).toEqual(foer);
  });
});

describe("runde 23 funn 5 — attestantens reise regnes fra arbeiderens oppmøtested (`oppmotePeriode.hentForSedel`)", () => {
  const KONTOR_ARB = id("81");
  const KONTOR_ATT = id("82");
  const periode = (userId: string) => (k: string) => async () => {
    const m = await prisma.organizationMember.findUniqueOrThrow({ where: { userId_organizationId: { userId, organizationId: ORG } } });
    await prisma.oppmotePeriode.create({
      data: { organizationId: ORG, organizationMemberId: m.id, type: "kontor", fast: true, oppmotestedId: k, fraDato: new Date("2026-01-01"), sattAvUserId: userId },
    });
  };
  const perioder = (userId: string, sheetId: string, projectId = P1) =>
    oppmote(userId).hentForSedel({ sheetId, projectId }).then((r) => r.perioder.map((p) => p.oppmotestedId));

  beforeAll(async () => {
    await prisma.oppmotested.createMany({
      data: [
        { id: KONTOR_ARB, organizationId: ORG, navn: "f5 Arbeiderens kontor", lat: 69.6, lng: 18.9 },
        { id: KONTOR_ATT, organizationId: ORG, navn: "f5 Attestantens kontor", lat: 69.7, lng: 19.0 },
      ],
    });
    await periode(ARB)(KONTOR_ARB)();
    await periode(ATT)(KONTOR_ATT)();
  });
  afterAll(async () => {
    await prisma.oppmotePeriode.deleteMany({ where: { oppmotestedId: { in: [KONTOR_ARB, KONTOR_ATT] } } });
    await prisma.oppmotested.deleteMany({ where: { id: { in: [KONTOR_ARB, KONTOR_ATT] } } });
  });

  it("VAKTTEST runde 23 funn 5: attestanten får ARBEIDERENS perioder for sedelen, ikke sine egne", async () => {
    const d = await nyDag();
    expect(await perioder(ATT, d.sheetId)).toEqual([KONTOR_ARB]);
    // Eieren får sine egne (samme lesing).
    expect(await perioder(ARB, d.sheetId)).toEqual([KONTOR_ARB]);
  });

  it("negativkontroll: uten tilgang til å legge til (valget av, ikke sendt, annet firma) — nei", async () => {
    const ikkeSendt = await nyDag({ status: "draft" });
    await expect(perioder(ATT, ikkeSendt.sheetId)).rejects.toThrow();
    const annet = await nyDag({ eier: ARB2, org: ORG2, projectId: P3, lonnsart: ORD2, aktivitet: AKT2 });
    await expect(perioder(ATT, annet.sheetId, P3)).rejects.toThrow();
    const d = await nyDag();
    // Firmaisolasjon: attestanten er også aktiv i annet firma og attesterer der (P3). Eget prosjekt
    // fra det andre firmaet åpner ikke arbeiderens perioder i dette firmaet.
    await prisma.organizationMember.create({ data: { userId: ATT, organizationId: ORG2, status: "aktiv" } });
    await prisma.projectMember.create({ data: { userId: ATT, projectId: P3, role: "member", kanAttestere: true } });
    try {
      await expect(perioder(ATT, d.sheetId, P3)).rejects.toThrow();
    } finally {
      await prisma.projectMember.deleteMany({ where: { userId: ATT, projectId: P3 } });
      await prisma.organizationMember.deleteMany({ where: { userId: ATT, organizationId: ORG2 } });
    }
    await prisma.organizationSetting.update({ where: { organizationId: ORG }, data: { tillattRedigerVedAttestering: false } });
    try {
      await expect(perioder(ATT, d.sheetId)).rejects.toThrow(/Rediger ved attestering er ikke tillatt/);
    } finally {
      await prisma.organizationSetting.update({ where: { organizationId: ORG }, data: { tillattRedigerVedAttestering: true } });
    }
  });
});

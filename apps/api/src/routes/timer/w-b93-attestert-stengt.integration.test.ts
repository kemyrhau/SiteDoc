import { randomUUID } from "node:crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@sitedoc/db";
import { prismaTimer } from "@sitedoc/db-timer";
import { prismaMaskin } from "@sitedoc/db-maskin";
import { prismaVarelager } from "@sitedoc/db-varelager";
import { dagsseddelRouter } from "./dagsseddel";

/**
 * W-B93 (Kenneth 2026-12-02, B93: «arbeideren må be attestant om å sende tilbake for redigering ->
 * arbeider kan gjenåpne timerad som enda ikke er attestert, men sendt inn til attesteringskø»;
 * B118: «vi kan ikke redigere et kort uten at vi risikerer å måtte røre et attestert kort»).
 * Mot EKTE Postgres (engangs-DB), gjennom ruterne (`createCaller`), som PC og telefon kaller.
 *
 *  1–7  Arbeiderens rad- og jobbprosedyrer avviser en attestert linje med oversatt nøkkel
 *       (`timer.feil.linjeAttestert` / `timer.feil.harAttestertLinje`), og raden står urørt.
 *  8    Godtatt forslag/sletting på PC (`forsonDagskort`) mot en attestert linje avvises.
 *  9    Synkens koblingsretting (`sikreTimeradKoblingEtterSync`) skriver ikke et attestert tillegg.
 *  10   Reise delt ved midnatt (`fjernDeltReise`): attestert del — denne eller partneren — slettes ikke.
 *  N1–N3 Negativkontroll: en ikke-attestert linje endres som før; attestanten gjenåpner og
 *       returnerer fortsatt;
 *       sletting av jobben avvises som før (eksisterende vakt, `krevKortSlettbar`).
 *
 * Rød på `c2a2f4f5` (V0): 1–10.
 */

const id = (n: string) => `0b930000-0000-4000-8000-0000000000${n}`;
const ARB = id("02");
const ATT = id("03");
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
const attestant = () => dagsseddelRouter.createCaller(ctx(ATT));

let datoTeller = 0;
const nyDato = () => new Date(Date.UTC(2026, 10, 2) + datoTeller++ * 86_400_000);
const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Returnert (eller innsendt) dag: linje A attestert (07–11), linje B ikke attestert (12–15), tillegg og maskin attestert. */
async function nyDag(laast: "attestert" | "erstattet" = "attestert", status: "returned" | "sent" = "returned") {
  const dato = nyDato();
  const sheetId = randomUUID();
  const kortId = randomUUID();
  await prismaTimer.dailySheet.create({
    data: { id: sheetId, clientUuid: sheetId, organizationId: ORG, userId: ARB, registrertAvUserId: ARB, aktivitetId: AKT, dato, status },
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
const LINJE = "timer.feil.linjeAttestert";
const HEL = "timer.feil.harAttestertLinje";
async function avvist(p: Promise<unknown>, noekkel: string) {
  const feil = await p.then(
    () => null,
    (e: unknown) => e as { code?: string; cause?: { feilNokkel?: string } },
  );
  expect(feil, "kallet skulle vært avvist").not.toBeNull();
  expect(feil!.code).toBe("PRECONDITION_FAILED");
  expect(feil!.cause?.feilNokkel).toBe(noekkel);
}
async function forventUrort(d: Dag) {
  const a = await prismaTimer.sheetTimer.findUniqueOrThrow({ where: { id: d.a.id } });
  expect([a.attestertStatus, a.fraTid, a.tilTid, Number(a.timer), a.beskrivelse, a.projectId]).toEqual(["attestert", "07:00", "11:00", 4, "Attestert", P]);
  expect(a.attestertSnapshot).toEqual(SNAPSHOT);
  expect(a.updatedAt.toISOString()).toBe(d.a.updatedAt.toISOString());
  const t = await prismaTimer.sheetTillegg.findUniqueOrThrow({ where: { id: d.tillegg.id } });
  expect([t.attestertStatus, Number(t.antall), t.kommentar]).toEqual(["attestert", 1, "Attestert"]);
  const m = await prismaTimer.sheetMachine.findUniqueOrThrow({ where: { id: d.maskin.id } });
  expect([m.attestertStatus, Number(m.timer)]).toEqual(["attestert", 2]);
}

async function ryddOpp() {
  const sedler = await prismaTimer.dailySheet.findMany({ where: { userId: ARB }, select: { id: true } });
  const sids = sedler.map((s) => s.id);
  if (sids.length > 0) {
    await prismaTimer.$executeRawUnsafe(
      `DELETE FROM "timer"."sheet_tillegg_vedlegg" WHERE sheet_tillegg_id IN (SELECT id FROM "timer"."sheet_tillegg" WHERE sheet_id = ANY($1::text[]))`,
      sids,
    );
    for (const t of ["sheet_timer_forslag", "sheet_rad_historikk", "sheet_machines", "sheet_tillegg", "sheet_utlegg", "sheet_timer"]) {
      await prismaTimer.$executeRawUnsafe(`DELETE FROM "timer"."${t}" WHERE sheet_id = ANY($1::text[])`, sids);
    }
    await prismaTimer.dailySheet.deleteMany({ where: { id: { in: sids } } });
  }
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
  await prisma.user.createMany({
    data: [
      { id: ARB, email: "wb93-arbeider@sitedoc.test", name: "Arbeider W-B93", role: "user" },
      { id: ATT, email: "wb93-attestant@sitedoc.test", name: "Attestant W-B93", role: "user" },
    ],
  });
  await prisma.organization.create({ data: { id: ORG, name: "W-B93-firma" } });
  await prisma.organizationMember.createMany({
    data: [ARB, ATT].map((userId) => ({ userId, organizationId: ORG, status: "aktiv" })),
  });
  await prisma.organizationModule.createMany({
    data: ["timer", "maskin"].map((moduleSlug) => ({ organizationId: ORG, moduleSlug, status: "aktiv" })),
  });
  await prisma.organizationSetting.create({ data: { organizationId: ORG, timerRegistreringsmodus: "prosjektkort", tillattRedigerVedAttestering: true } });
  await prisma.project.create({ data: { id: P, projectNumber: "WB93-1", name: "W-B93 prosjekt", primaryOrganizationId: ORG } });
  await prisma.projectModule.create({ data: { projectId: P, moduleSlug: "timer", organizationId: ORG, status: "aktiv" } });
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
  await prismaMaskin.equipment.create({
    data: { id: MASKIN, organizationId: ORG, kategori: "anleggsmaskin", type: "gravemaskin", internNavn: "Graver", utleieEnhet: "time" },
  });
});
afterAll(ryddOpp);

describe("W-B93 — attestert linje er stengt for arbeideren (server, PC og telefon)", () => {
  it("🔴 1: timelinje — endre og fjerne avvises", async () => {
    const d = await nyDag();
    await avvist(dag().oppdaterTimerRad({ id: d.a.id, fraTid: "07:00", tilTid: "12:00", timer: 5 }), LINJE);
    await avvist(dag().fjernTimerRad({ id: d.a.id }), LINJE);
    await forventUrort(d);
  });

  it("🔴 2: tillegg — endre og fjerne avvises", async () => {
    const d = await nyDag();
    await avvist(dag().oppdaterTilleggRad({ id: d.tillegg.id, antall: 3 }), LINJE);
    await avvist(dag().fjernTilleggRad({ id: d.tillegg.id }), LINJE);
    await forventUrort(d);
  });

  it("🔴 3: vedlegg på attestert tillegg — legge til og fjerne avvises", async () => {
    const d = await nyDag();
    const v = await prismaTimer.sheetTilleggVedlegg.create({
      data: { sheetTilleggId: d.tillegg.id, fileUrl: "/uploads/wb93.jpg", fileName: "wb93.jpg", mimeType: "image/jpeg", fileSize: 10 },
    });
    await avvist(
      dag().tilfoyTilleggVedlegg({ sheetTilleggId: d.tillegg.id, fileUrl: "/uploads/ny.jpg", fileName: "ny.jpg", mimeType: "image/jpeg", fileSize: 10 }),
      LINJE,
    );
    await avvist(dag().fjernTilleggVedlegg({ id: v.id }), LINJE);
    expect(await prismaTimer.sheetTilleggVedlegg.count({ where: { sheetTilleggId: d.tillegg.id } })).toBe(1);
  });

  it("🔴 4: maskin — endre og fjerne avvises", async () => {
    const d = await nyDag();
    await avvist(dag().maskin.oppdater({ id: d.maskin.id, timer: 5 }), LINJE);
    await avvist(dag().maskin.fjern({ id: d.maskin.id }), LINJE);
    await forventUrort(d);
  });

  it("🔴 5: dele opp en attestert linje avvises", async () => {
    const d = await nyDag();
    await avvist(
      dag().splittRadEier({
        radType: "timer",
        radId: d.a.id,
        nyeRader: [
          { projectId: P, lonnsartId: TL, aktivitetId: AKT, fraTid: "07:00", tilTid: "09:00", timer: 2 },
          { projectId: P, lonnsartId: TL, aktivitetId: AKT, fraTid: "09:00", tilTid: "11:00", timer: 2 },
        ],
      }),
      LINJE,
    );
    await forventUrort(d);
  });

  it("🔴 6: jobben med en attestert linje — tid avvises (underprosjekt og sted: eksisterende vakt)", async () => {
    const d = await nyDag();
    await avvist(
      dag().lagreJobbTid({ sheetId: d.sheetId, kortId: d.kortId, fraTid: "07:00", tilTid: "15:00", pauseMin: 0, linjer: [{ radId: d.a.id, lonnsartId: TL }, { radId: d.b.id, lonnsartId: TL }] }),
      HEL,
    );
    // Underprosjekt og sted (`flyttJobbEco`/`flyttJobb`) har egen vakt fra før — dekket i
    // `r1-retur-sedel.integration.test.ts` og `dagsseddel-flytt-jobb.test.ts`.
    await forventUrort(d);
  });

  it("🔴 7: jobbens tid stenges også når bare tillegget er attestert", async () => {
    const d = await nyDag();
    await prismaTimer.sheetTimer.update({ where: { id: d.a.id }, data: { attestertStatus: "pending", attestertSnapshot: undefined } });
    await avvist(
      dag().lagreJobbTid({ sheetId: d.sheetId, kortId: d.kortId, fraTid: "07:00", tilTid: "15:00", pauseMin: 0, linjer: [{ radId: d.a.id, lonnsartId: TL }, { radId: d.b.id, lonnsartId: TL }] }),
      HEL,
    );
  });

  it("🔴 8: forslag godtatt på PC (forsonDagskort) mot attestert linje avvises — også sletting", async () => {
    const d = await nyDag();
    const oppd = { id: d.a.id, projectId: P, lonnsartId: TL, aktivitetId: AKT, timer: 5, fraTid: "07:00", tilTid: "12:00", kortId: d.kortId };
    await avvist(dag().forsonDagskort({ sheetId: d.sheetId, oppdateringer: [oppd] }), LINJE);
    await avvist(dag().forsonDagskort({ sheetId: d.sheetId, slettinger: [d.a.id] }), LINJE);
    await forventUrort(d);
  });

  it("🔴 9: synkens koblingsretting skriver ikke et attestert tillegg", async () => {
    const d = await nyDag();
    // Koblingen peker på en erstattet linje — ugyldig for synken, som ellers nuller den.
    const e = await prismaTimer.sheetTimer.create({
      data: { sheetId: d.sheetId, aktivitetId: AKT, projectId: P, kortId: d.kortId, lonnsartId: TL, pauseMin: 0, fraTid: "16:00", tilTid: "17:00", timer: 1, attestertStatus: "erstattet" },
    });
    await prismaTimer.sheetTillegg.update({ where: { id: d.tillegg.id }, data: { sheetTimerId: e.id } });
    // Et nytt, åpent tillegg koblet til den åpne linja utløser koblingsrettingen for hele dagen.
    const svar = await synk(
      sedel(d, { tillegg: [{ id: randomUUID(), projectId: P, tilleggId: TILLEGG, antall: 1, kortId: d.kortId, sheetTimerId: d.b.id }] }),
    );
    expect(svar.resultat).toBe("ok");
    const t = await prismaTimer.sheetTillegg.findUniqueOrThrow({ where: { id: d.tillegg.id } });
    expect(t.sheetTimerId).toBe(e.id);
  });

  it("🔴 10: reise delt ved midnatt — en attestert del (denne eller partneren) slettes ikke", async () => {
    /** To sedler (dag og neste dag), hver med én del av samme reise. */
    async function deltReise(attestertDel: 1 | 2) {
      const delId = randomUUID();
      const ider: string[] = [];
      for (const del of [1, 2] as const) {
        const sheetId = randomUUID();
        await prismaTimer.dailySheet.create({
          data: { id: sheetId, clientUuid: sheetId, organizationId: ORG, userId: ARB, registrertAvUserId: ARB, aktivitetId: AKT, dato: nyDato(), status: "returned" },
        });
        const r = await prismaTimer.sheetTimer.create({
          data: {
            sheetId, aktivitetId: AKT, projectId: P, lonnsartId: TL, pauseMin: 0, erReise: true,
            fraTid: del === 1 ? "22:00" : "00:00", tilTid: del === 1 ? "24:00" : "02:00", timer: 2,
            reiseRegel: { midnatt: { delId, del } },
            ...(del === attestertDel ? { attestertStatus: "attestert", attestertSnapshot: SNAPSHOT } : {}),
          },
        });
        ider.push(r.id);
      }
      return ider as [string, string];
    }
    // Delen arbeideren trykker på er attestert.
    const [a1, a2] = await deltReise(1);
    await avvist(dag().fjernDeltReise({ id: a1 }), LINJE);
    // Delen arbeideren trykker på er åpen, men partneren på neste dag er attestert.
    const [b1, b2] = await deltReise(2);
    await avvist(dag().fjernDeltReise({ id: b1 }), LINJE);
    expect(await prismaTimer.sheetTimer.count({ where: { id: { in: [a1, a2, b1, b2] } } })).toBe(4);
    expect((await prismaTimer.sheetTimer.findUniqueOrThrow({ where: { id: b2 } })).attestertStatus).toBe("attestert");
  });

  it("N1: en ikke-attestert linje på samme dag endres som før (B93: kan gjenåpnes)", async () => {
    const d = await nyDag();
    await dag().oppdaterTimerRad({ id: d.b.id, fraTid: "12:00", tilTid: "16:00", timer: 4 });
    const b = await prismaTimer.sheetTimer.findUniqueOrThrow({ where: { id: d.b.id } });
    expect([b.tilTid, Number(b.timer)]).toEqual(["16:00", 4]);
    const oppd = { id: d.b.id, projectId: P, lonnsartId: TL, aktivitetId: AKT, timer: 5, fraTid: "12:00", tilTid: "17:00", kortId: d.kortId };
    await dag().forsonDagskort({ sheetId: d.sheetId, oppdateringer: [oppd] });
    expect((await prismaTimer.sheetTimer.findUniqueOrThrow({ where: { id: d.b.id } })).tilTid).toBe("17:00");
    await forventUrort(d);
  });

  it("N2: attestanten gjenåpner og sender fortsatt en attestert linje tilbake", async () => {
    const d = await nyDag("attestert", "sent");
    const ider = { timerIder: [d.a.id], tilleggIder: [], maskinIder: [] };
    await attestant().gjenaapneRader({ radIder: ider });
    expect((await prismaTimer.sheetTimer.findUniqueOrThrow({ where: { id: d.a.id } })).attestertStatus).toBe("pending");
    // R33-L del B: retur gjelder hele dagen — linja går tilbake som ventende på en returnert dag.
    await attestant().returner({ id: d.sheetId, kommentar: "Rett pausen" });
    const a = await prismaTimer.sheetTimer.findUniqueOrThrow({ where: { id: d.a.id } });
    expect(a.attestertStatus).toBe("pending");
    expect((await prismaTimer.dailySheet.findUniqueOrThrow({ where: { id: d.sheetId } })).status).toBe("returned");
  });

  it("N3: sletting av jobben avvises som før (eksisterende vakt)", async () => {
    const d = await nyDag();
    await expect(dag().slettKort({ id: d.sheetId, kortId: d.kortId })).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    await forventUrort(d);
  });
});

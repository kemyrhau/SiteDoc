import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { prisma } from "@sitedoc/db";
import { prismaTimer } from "@sitedoc/db-timer";
import { prismaMaskin } from "@sitedoc/db-maskin";
import { prismaVarelager } from "@sitedoc/db-varelager";
import { rapportRouter } from "./timer/rapport";

// RETUR 3 V2: pdf-render byttes ut, og HTML-en PDF-en ville fått tas vare på.
const pdfHtml = vi.hoisted(() => [] as string[]);
vi.mock("../services/pdf-render-klient", () => ({
  renderPdfViaContainer: async (html: string) => {
    pdfHtml.push(html);
    return { pdf: Buffer.from("%PDF-falsk"), renderTimeout: false };
  },
}));
import { byggDetaljRader, ALLE_RADTYPER } from "@sitedoc/shared";

/**
 * ORDRE 10.12 H3 (måling, Kenneth: «#7 uattesterte med -> hvor er timeradene?»). Excel med «Ta med
 * uattesterte»: arkene «Sammendrag», «Etter prosjekt» og «Etter dag» kommer fra firmaPeriodeRapport
 * (kunEksporterbare), «Detaljer» fra detaljEksport → byggDetaljRader. Fire sedler (sendt og kladd) med
 * uattesterte rader på to prosjekter (internt uten numre + kundeprosjekt) og én maskinrad. Måler at
 * alle fire arkene får rader, og at timesummen i Detaljer er lik Sammendrag.
 * Mot EKTE Postgres (lokal sandkasse); faste id-er med prefiks b4e6f8a2, ryddes i afterAll.
 */

const id = (n: string) => `b4e6f8a2-0000-4000-8000-0000000000${n}`;
const ORG = id("01");
const USER = id("02");
const FADMIN = id("03");
const PI = id("11");
const PK = id("12");
const ORD = id("41");
const AKT = id("42");
const BRUKERE = [USER, FADMIN];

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
const rapport = () => rapportRouter.createCaller(ctx(FADMIN));

// Mars 2027 — utenfor periodene de andre integrasjonstestene bruker.
const DAGER = ["2027-03-01", "2027-03-02", "2027-03-03", "2027-03-04"];
const periode = { organizationId: ORG, fra: DAGER[0]!, til: DAGER[3]! };

async function ryddOpp() {
  const sedler = await prismaTimer.dailySheet.findMany({ where: { userId: { in: BRUKERE } }, select: { id: true } });
  const sids = sedler.map((s) => s.id);
  if (sids.length > 0) {
    for (const t of ["sheet_timer_forslag", "sheet_rad_historikk", "sheet_machines", "sheet_tillegg", "sheet_utlegg", "sheet_timer"]) {
      await prismaTimer.$executeRawUnsafe(`DELETE FROM "timer"."${t}" WHERE sheet_id = ANY($1::text[])`, sids);
    }
    await prismaTimer.dailySheet.deleteMany({ where: { id: { in: sids } } });
  }
  await prismaTimer.lonnsart.deleteMany({ where: { id: ORD } });
  await prismaTimer.aktivitet.deleteMany({ where: { id: AKT } });
  for (const p of [PI, PK]) {
    await prisma.projectOrganization.deleteMany({ where: { projectId: p } });
    await prisma.projectModule.deleteMany({ where: { projectId: p } });
    await prisma.projectMember.deleteMany({ where: { projectId: p } });
  }
  await prisma.project.deleteMany({ where: { id: { in: [PI, PK] } } });
  await prisma.organizationSetting.deleteMany({ where: { organizationId: ORG } });
  await prisma.organizationModule.deleteMany({ where: { organizationId: ORG } });
  await prisma.organizationMember.deleteMany({ where: { organizationId: ORG } });
  await prisma.organization.deleteMany({ where: { id: ORG } });
  await prisma.user.deleteMany({ where: { id: { in: BRUKERE } } });
}

async function seed() {
  await prisma.user.createMany({
    data: [
      { id: USER, email: "h3-arbeider@sitedoc.test", name: "Arbeider", role: "user" },
      { id: FADMIN, email: "h3-fadmin@sitedoc.test", name: "Lønn", role: "user" },
    ],
  });
  await prisma.organization.create({ data: { id: ORG, name: "H3-firma" } });
  await prisma.organizationMember.createMany({
    data: [
      { userId: USER, organizationId: ORG, status: "aktiv" },
      { userId: FADMIN, organizationId: ORG, status: "aktiv", firmaRoller: ["firma_admin"] },
    ],
  });
  await prisma.organizationModule.create({ data: { organizationId: ORG, moduleSlug: "timer", status: "aktiv" } });
  await prisma.organizationSetting.create({ data: { organizationId: ORG } });
  await prisma.project.create({ data: { id: PI, name: "Internt arbeid", type: "internt", primaryOrganizationId: ORG, projectNumber: "SD-20270301-0001" } });
  await prisma.project.create({ data: { id: PK, name: "Boligfelt B12", primaryOrganizationId: ORG, projectNumber: "SD-20270301-0002" } });
  for (const p of [PI, PK]) {
    await prisma.projectOrganization.create({ data: { projectId: p, organizationId: ORG } });
    await prisma.projectModule.create({ data: { projectId: p, moduleSlug: "timer", organizationId: ORG, status: "aktiv" } });
    await prisma.projectMember.create({ data: { userId: USER, projectId: p, role: "member" } });
  }
  await prismaTimer.lonnsart.create({ data: { id: ORD, organizationId: ORG, type: "ordinaer", navn: "Timelønn", erStandardvalg: true, aktiv: true } });
  await prismaTimer.aktivitet.create({ data: { id: AKT, organizationId: ORG, navn: "Grunnarbeid" } });
  const statuser = ["sent", "sent", "draft", "sent"] as const;
  for (const [i, dato] of DAGER.entries()) {
    const sid = randomUUID();
    await prismaTimer.dailySheet.create({
      data: { id: sid, clientUuid: sid, organizationId: ORG, userId: USER, registrertAvUserId: USER, aktivitetId: AKT, dato: new Date(dato), status: statuser[i]! },
    });
    // Standardstatus «pending» = uattestert.
    await prismaTimer.sheetTimer.create({ data: { sheetId: sid, projectId: i % 2 === 0 ? PI : PK, lonnsartId: ORD, aktivitetId: AKT, timer: 7.5 } });
    if (i === 1) {
      await prismaTimer.sheetMachine.create({ data: { sheetId: sid, vehicleId: randomUUID(), projectId: PK, timer: 4 } });
    }
  }
}

beforeAll(async () => {
  await ryddOpp();
  await seed();
});
afterAll(ryddOpp);

describe("H3 — Excel med «Ta med uattesterte»: alle arkene får rader", () => {
  it("uten avkryssing: ingen rader i noe ark (bare attesterte)", async () => {
    const agg = await rapport().firmaPeriodeRapport({ ...periode, kunEksporterbare: true });
    const d = await rapport().detaljEksport(periode);
    expect(agg.ansatte.flatMap((a) => a.perProsjekt)).toHaveLength(0);
    expect(byggDetaljRader(d, ALLE_RADTYPER)).toHaveLength(0);
  });

  it("med avkryssing: Sammendrag, Etter prosjekt, Etter dag og Detaljer har radene, og timene stemmer", async () => {
    const agg = await rapport().firmaPeriodeRapport({ ...periode, kunEksporterbare: true, taMedUattesterte: true });
    const d = await rapport().detaljEksport({ ...periode, taMedUattesterte: true });
    const a = agg.ansatte.find((x) => x.userId === USER)!;
    const rader = byggDetaljRader(d, ALLE_RADTYPER);
    const detaljTimer = rader.reduce((s, r) => s + (r.timer ?? 0), 0);
    expect({
      sammendragTimer: a.totalTimer,
      etterProsjekt: a.perProsjekt.map((p) => p.prosjektNavn).sort(),
      etterDag: a.perDag.length,
      detaljer: rader.map((r) => r.type).sort(),
      detaljTimer,
    }).toEqual({
      sammendragTimer: 30,
      etterProsjekt: ["Boligfelt B12", "Internt arbeid"],
      etterDag: 4,
      detaljer: ["maskin", "timer", "timer", "timer", "timer"],
      detaljTimer: 30,
    });
  });
});

describe("Skjerm = eksport (Kenneth 2026-12-10): utvalget bestemmer hvilke ansatte som står", () => {
  it("🔴 uten kryss: en ansatt med bare uattesterte sedler står ikke i utvalget (skjermen viser «ingen rader»)", async () => {
    const agg = await rapport().firmaPeriodeRapport({ ...periode, kunEksporterbare: true });
    expect(agg.ansatte.find((x) => x.userId === USER)).toBeUndefined();
  });
  it("statuskortene (spørring uten utvalg) teller fortsatt sedlene som venter", async () => {
    const agg = await rapport().firmaPeriodeRapport(periode);
    expect(agg.ansatte.find((x) => x.userId === USER)).toBeDefined();
    expect(agg.statusFordeling.sent + agg.statusFordeling.kladd).toBeGreaterThan(0);
  });
});

describe("RETUR 2 (skjerm = eksport): «Sist registrert» følger krysset", () => {
  it("🔴 uten kryss: siste attesterte dag, ikke en senere uattestert sedel; med kryss: siste sedel", async () => {
    const forste = await prismaTimer.dailySheet.findFirst({ where: { userId: USER, dato: new Date(DAGER[0]!) }, select: { id: true } });
    await prismaTimer.sheetTimer.updateMany({ where: { sheetId: forste!.id }, data: { attestertStatus: "attestert" } });
    try {
      const uten = await rapport().firmaPeriodeRapport({ ...periode, kunEksporterbare: true });
      const a = uten.ansatte.find((x) => x.userId === USER)!;
      expect(a.sistRegistrert?.toISOString().slice(0, 10)).toBe(DAGER[0]);
      const med = await rapport().firmaPeriodeRapport({ ...periode, kunEksporterbare: true, taMedUattesterte: true });
      expect(med.ansatte.find((x) => x.userId === USER)!.sistRegistrert?.toISOString().slice(0, 10)).toBe(DAGER[3]);
    } finally {
      await prismaTimer.sheetTimer.updateMany({ where: { sheetId: forste!.id }, data: { attestertStatus: "pending" } });
    }
  });
});

describe("Ordre 11.12: detaljEksport bærer sedelens status, så rapporten viser «Sendt»/«Utkast»", () => {
  it("🔴 timeradene har seddelstatus fra sedelen, og raden viser den når den venter", async () => {
    const detalj = await rapport().detaljEksport({ ...periode, taMedUattesterte: true });
    const pr = new Map(detalj.timerader.map((r) => [r.dato, r.seddelstatus]));
    expect([...pr.entries()].sort()).toEqual([
      [DAGER[0], "sent"],
      [DAGER[1], "sent"],
      [DAGER[2], "draft"],
      [DAGER[3], "sent"],
    ]);
    // Maskinen i seed-en har ingen timerad-kobling → løs linje, samme sedelstatus.
    expect(detalj.maskinUtenTimerad.map((m) => m.seddelstatus)).toEqual(["sent"]);
    const rader = byggDetaljRader(detalj, ALLE_RADTYPER);
    expect(rader.filter((r) => r.type === "timer").map((r) => r.status).sort()).toEqual(["draft", "sent", "sent", "sent"]);
  });
});

describe("Ordre 11.12: ekstern PDF får bare attesterte, uansett krysset", () => {
  it("🔴 mottaker ekstern + taMedUattesterte: ingen attesterte rader gir tomt utvalg (ingen PDF)", async () => {
    const svar = await rapport().pdfEksport({
      ...periode,
      firmanavn: "H3-firma",
      filnavn: "x.pdf",
      footerGenerert: "",
      footerSide: "",
      footerAv: "",
      mottaker: "ekstern",
      taMedUattesterte: true,
      tekster: { ...Object.fromEntries(["dokumentTittel", "periode", "prosjekt", "ansatt", "alle", "ingenData", "sum", "sammendrag", "kolAnsattnr", "kolTotalTimer", "kolSedler", "kolSistRegistrert", "kolKladd", "kolSent", "kolAttestert", "detaljer", "subtotal", "kolDato", "kolByggeplass", "kolUnderprosjekt", "kolType", "kolBetegnelse", "kolAktivitet", "kolFra", "kolTil", "kolTimer", "kolMaskintimer", "kolAntall", "kolBelop", "kolMengde", "kolEnhet", "kolBeskrivelse", "kolStatus", "typeTimer", "typeMaskin", "typeTillegg", "typeUtlegg", "maskinUtenTimerad", "maskinIkkeEksporterbar"].map((k) => [k, k])), statusEtiketter: {} },
    } as never);
    expect(svar).toEqual({ tomtUtvalg: true });
  });
});

describe("RETUR 3 V2 (W15): intern PDF med krysset har «Status» også når malen ikke har kolonnen", () => {
  const TEKST_NOKLER = "dokumentTittel periode prosjekt ansatt alle ingenData sum sammendrag kolAnsattnr kolTotalTimer kolSedler kolSistRegistrert kolKladd kolSent kolAttestert detaljer subtotal kolDato kolByggeplass kolUnderprosjekt kolType kolBetegnelse kolAktivitet kolFra kolTil kolTimer kolMaskintimer kolAntall kolBelop kolMengde kolEnhet kolBeskrivelse kolStatus typeTimer typeMaskin typeTillegg typeUtlegg maskinUtenTimerad maskinIkkeEksporterbar".split(" ");
  const pdf = (taMedUattesterte: boolean) =>
    rapport().pdfEksport({
      ...periode,
      firmanavn: "H3-firma",
      filnavn: "x.pdf",
      footerGenerert: "",
      footerSide: "",
      footerAv: "",
      mottaker: "intern",
      taMedUattesterte,
      kolonner: ["dato", "ansatt", "timer"],
      tekster: { ...Object.fromEntries(TEKST_NOKLER.map((k) => [k, k === "kolStatus" ? "STATUSKOLONNE" : k])), statusEtiketter: {} },
    } as never);

  it("🔴 mal [dato, ansatt, timer] + krysset: PDF-en har Status-kolonnen", async () => {
    pdfHtml.length = 0;
    const svar = await pdf(true);
    expect(svar).toMatchObject({ tomtUtvalg: false });
    expect(pdfHtml).toHaveLength(1);
    expect(pdfHtml[0]).toContain("STATUSKOLONNE");
  });
});

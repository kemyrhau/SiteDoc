import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { prisma } from "@sitedoc/db";
import { prismaTimer } from "@sitedoc/db-timer";
import { prismaMaskin } from "@sitedoc/db-maskin";
import { prismaVarelager } from "@sitedoc/db-varelager";
import type { TimerRapportData } from "@sitedoc/pdf";

/**
 * Vedtak 2026-12-11 (Kenneth «Ja til begge»): maskintimer vises alltid internt. `firmaPeriodeRapport` gir
 * maskintimer pr. ansatt, prosjekt, dag og totalt, med samme radutvalg som timene: eksportveien
 * (`kunEksporterbare`) tar bare attesterte maskinrader, med mindre krysset er på. pdfEksport sender
 * maskintimene til sammendraget. Ekte Postgres (lokal sandkasse), faste id-er (prefiks 5a5c1e70).
 */

const fanget: TimerRapportData[] = [];
const fangetHtml: string[] = [];
const fangetFaktura: string[] = [];
vi.mock("../services/pdf-render-klient", () => ({
  renderPdfViaContainer: async () => ({ pdf: Buffer.from("pdf") }),
}));
vi.mock("@sitedoc/pdf", async (importOriginal) => {
  const ekte = await importOriginal<typeof import("@sitedoc/pdf")>();
  return {
    ...ekte,
    byggTimerRapportHtml: (data: TimerRapportData, tekster: unknown) => {
      fanget.push(data);
      const html = ekte.byggTimerRapportHtml(data, tekster as Parameters<typeof ekte.byggTimerRapportHtml>[1]);
      fangetHtml.push(html);
      return html;
    },
    byggFakturagrunnlagHtml: (...a: Parameters<typeof ekte.byggFakturagrunnlagHtml>) => {
      const html = ekte.byggFakturagrunnlagHtml(...a);
      fangetFaktura.push(html);
      return html;
    },
  };
});

// Importeres ETTER vi.mock (vitest heiser mockene uansett; rekkefølgen dokumenterer avhengigheten).
const { rapportRouter } = await import("./timer/rapport");

const id = (n: string) => `5a5c1e70-0000-4000-8000-0000000000${n}`;
const ORG = id("01");
const USER = id("02");
const FADMIN = id("03");
const P1 = id("11");
const P2 = id("12"); // RETUR 1 V2: prosjekt med bare maskintimer
const ORD = id("41");
const AKT = id("42");
const TL = id("43");
const KAT = id("44");
const REISE = id("45"); // reise-lønnsarten for «Eget tillegg» (reisevisning 2026-12-16)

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

const D1 = "2026-12-01"; // attestert: timer 7,5 + maskin 3 (attestert)
const D2 = "2026-12-02"; // sendt: timer 2 (pending) + maskin 2 (pending)
const D3 = "2026-12-03"; // attestert: timer 1, ingen maskin
const D4 = "2026-12-04"; // RETUR 1 V2: timer 6 på P1, bare maskin 1,5 på P2 (utenfor `periode`)
const periode = { organizationId: ORG, fra: D1, til: D3 };

async function nySedel(dato: string, status: string) {
  const sid = randomUUID();
  await prismaTimer.dailySheet.create({
    data: { id: sid, clientUuid: sid, organizationId: ORG, userId: USER, registrertAvUserId: USER, aktivitetId: AKT, dato: new Date(dato), status },
  });
  return sid;
}
async function timerRad(sheetId: string, timer: number, attestertStatus: string) {
  await prismaTimer.sheetTimer.create({ data: { sheetId, projectId: P1, lonnsartId: ORD, aktivitetId: AKT, timer, attestertStatus } });
}
async function maskinRad(sheetId: string, timer: number, attestertStatus: string, projectId = P1) {
  await prismaTimer.sheetMachine.create({ data: { sheetId, vehicleId: randomUUID(), projectId, timer, attestertStatus } });
}

async function ryddOpp() {
  const sedler = await prismaTimer.dailySheet.findMany({
    where: { userId: { in: BRUKERE } },
    select: { id: true },
  });
  const sids = sedler.map((s) => s.id);
  if (sids.length > 0) {
    for (const t of [
      "sheet_timer_forslag",
      "sheet_rad_historikk",
      "sheet_machines",
      "sheet_tillegg",
      "sheet_utlegg",
      "sheet_timer",
    ]) {
      await prismaTimer.$executeRawUnsafe(`DELETE FROM "timer"."${t}" WHERE sheet_id = ANY($1::text[])`, sids);
    }
    await prismaTimer.dailySheet.deleteMany({ where: { id: { in: sids } } });
  }
  await prismaTimer.lonnsart.deleteMany({ where: { id: { in: [ORD, REISE] } } });
  await prismaTimer.aktivitet.deleteMany({ where: { id: AKT } });
  await prismaTimer.tillegg.deleteMany({ where: { id: TL } });
  await prismaTimer.expenseCategory.deleteMany({ where: { id: KAT } });
  await prisma.projectOrganization.deleteMany({ where: { projectId: { in: [P1, P2] } } });
  await prisma.projectModule.deleteMany({ where: { projectId: { in: [P1, P2] } } });
  await prisma.projectMember.deleteMany({ where: { projectId: { in: [P1, P2] } } });
  await prisma.project.deleteMany({ where: { id: { in: [P1, P2] } } });
  await prisma.organizationSetting.deleteMany({ where: { organizationId: ORG } });
  await prisma.organizationModule.deleteMany({ where: { organizationId: ORG } });
  await prisma.organizationMember.deleteMany({ where: { organizationId: ORG } });
  await prisma.organization.deleteMany({ where: { id: ORG } });
  await prisma.user.deleteMany({ where: { id: { in: BRUKERE } } });
}

async function seed() {
  await prisma.user.createMany({
    data: [
      { id: USER, email: "maskin-alltid-arbeider@sitedoc.test", name: "Arbeider", role: "user" },
      { id: FADMIN, email: "maskin-alltid-fadmin@sitedoc.test", name: "Lønn", role: "user" },
    ],
  });
  await prisma.organization.create({ data: { id: ORG, name: "Maskin-firma" } });
  await prisma.organizationMember.createMany({
    data: [
      { userId: USER, organizationId: ORG, status: "aktiv" },
      { userId: FADMIN, organizationId: ORG, status: "aktiv", firmaRoller: ["firma_admin"] },
    ],
  });
  await prisma.organizationModule.create({ data: { organizationId: ORG, moduleSlug: "timer", status: "aktiv" } });
  await prisma.organizationSetting.create({ data: { organizationId: ORG } });
  await prisma.project.create({
    data: { id: P1, projectNumber: "MASK-1", name: "Maskin P1", primaryOrganizationId: ORG },
  });
  await prisma.projectOrganization.create({ data: { projectId: P1, organizationId: ORG } });
  await prisma.projectModule.create({
    data: { projectId: P1, moduleSlug: "timer", organizationId: ORG, status: "aktiv" },
  });
  await prisma.projectMember.create({ data: { userId: USER, projectId: P1, role: "member" } });
  await prisma.project.create({ data: { id: P2, projectNumber: "MASK-2", name: "Maskin P2", primaryOrganizationId: ORG } });
  await prisma.projectOrganization.create({ data: { projectId: P2, organizationId: ORG } });
  await prisma.projectModule.create({ data: { projectId: P2, moduleSlug: "timer", organizationId: ORG, status: "aktiv" } });
  await prisma.projectMember.create({ data: { userId: USER, projectId: P2, role: "member" } });
  await prismaTimer.lonnsart.create({
    data: { id: ORD, organizationId: ORG, type: "ordinaer", navn: "Timelønn", erStandardvalg: true, aktiv: true },
  });
  await prismaTimer.aktivitet.create({ data: { id: AKT, organizationId: ORG, navn: "Grunnarbeid" } });
  await prismaTimer.tillegg.create({ data: { id: TL, organizationId: ORG, navn: "Smusstillegg", type: "avhuking" } });
  await prismaTimer.expenseCategory.create({ data: { id: KAT, organizationId: ORG, navn: "Parkering" } });

  const s1 = await nySedel(D1, "accepted");
  await timerRad(s1, 7.5, "attestert");
  await maskinRad(s1, 3, "attestert");
  const s2 = await nySedel(D2, "sent");
  await timerRad(s2, 2, "pending");
  await maskinRad(s2, 2, "pending");
  const s3 = await nySedel(D3, "accepted");
  await timerRad(s3, 1, "attestert");
  // RETUR 1 V2, utenfor `periode`: timer på P1 og bare maskin på P2.
  const s4 = await nySedel(D4, "accepted");
  await timerRad(s4, 6, "attestert");
  await maskinRad(s4, 1.5, "attestert", P2);
}

beforeAll(async () => {
  await ryddOpp();
  await seed();
});
afterAll(ryddOpp);

const tekster = new Proxy({} as Record<string, unknown>, {
  get: (_m, k) => (k === "statusEtiketter" ? {} : String(k)),
});
const pdfInput = (ekstra: Record<string, unknown> = {}) => ({
  ...periode,
  firmanavn: "Maskin-firma",
  filnavn: "x.pdf",
  footerGenerert: "g",
  footerSide: "s",
  footerAv: "av",
  // teksterSchema krever hver nøkkel; Proxy-en svarer på alle.
  tekster: Object.fromEntries(
    [
      "dokumentTittel", "periode", "prosjekt", "ansatt", "alle", "ingenData", "sum", "sammendrag",
      "kolAnsattnr", "kolTotalTimer", "kolSedler", "kolSistRegistrert", "kolKladd", "kolSent",
      "kolAttestert", "detaljer", "subtotal", "kolDato", "kolByggeplass", "kolUnderprosjekt", "kolType",
      "kolBetegnelse", "kolAktivitet", "kolFra", "kolTil", "kolTimer", "kolMaskintimer", "kolAntall",
      "kolBelop", "kolMengde", "kolEnhet", "kolBeskrivelse", "kolStatus", "typeTimer", "typeMaskin",
      "typeTillegg", "typeUtlegg", "maskinUtenTimerad", "maskinIkkeEksporterbar", "statusEtiketter",
    ].map((k) => [k, tekster[k]]),
  ),
  ...ekstra,
});

describe("vedtak 2026-12-11 — maskintimer i rapportens aggregat", () => {
  it("🔴 skjermen uten utvalg: alle maskinrader (5), pr. ansatt, prosjekt og dag", async () => {
    const r = await rapport().firmaPeriodeRapport(periode);
    expect(r.totalMaskintimer).toBe(5);
    const a = r.ansatte[0]!;
    expect(a.maskintimer).toBe(5);
    expect(a.perProsjekt.find((p) => p.prosjektId === P1)?.maskintimer).toBe(5);
    expect(a.perDag.map((d) => [d.dato, d.maskintimer])).toEqual([[D1, 3], [D2, 2], [D3, 0]]);
  });

  it("🔴 eksportveien uten kryss: bare attesterte maskinrader (3); med kryss alle (5)", async () => {
    const uten = await rapport().firmaPeriodeRapport({ ...periode, kunEksporterbare: true });
    expect(uten.totalMaskintimer).toBe(3);
    expect(uten.ansatte[0]!.maskintimer).toBe(3);
    const med = await rapport().firmaPeriodeRapport({ ...periode, kunEksporterbare: true, taMedUattesterte: true });
    expect(med.totalMaskintimer).toBe(5);
  });

  it("🔴 maskintimer blandes aldri inn i timene", async () => {
    const r = await rapport().firmaPeriodeRapport(periode);
    expect(r.totalTimer).toBe(10.5);
  });

  it("🔴 periode uten maskin gir 0 (ikke utelatt)", async () => {
    const r = await rapport().firmaPeriodeRapport({ ...periode, fra: D3, til: D3 });
    expect(r.totalMaskintimer).toBe(0);
    expect(r.ansatte[0]!.maskintimer).toBe(0);
  });

  it("🔴 pdfEksport: sammendraget får maskintimene (intern)", async () => {
    fanget.length = 0;
    await rapport().pdfEksport(pdfInput() as never);
    expect(fanget.at(-1)!.ansatte[0]!.maskintimer).toBe(3);
  });

  it("🔴 RETUR 1 V2: prosjekt med bare maskintimer får egen linje (timer 0, maskintimer 1,5)", async () => {
    const r = await rapport().firmaPeriodeRapport({ ...periode, fra: D4, til: D4, kunEksporterbare: true });
    const pp = r.ansatte[0]!.perProsjekt;
    expect(pp.find((p) => p.prosjektId === P2)).toMatchObject({ timer: 0, maskintimer: 1.5 });
    expect(pp.find((p) => p.prosjektId === P1)).toMatchObject({ timer: 6, maskintimer: 0 });
    // «Etter prosjekt» summerer til det samme som Sammendrag.
    expect(pp.reduce((s, p) => s + (p.maskintimer ?? 0), 0)).toBe(r.ansatte[0]!.maskintimer);
  });

  it("🔴 RETUR 1 V1: PDF med mal uten maskintimer — intern får kolonnen med 0,00, ekstern ikke", async () => {
    const detaljer = (h: string) => h.slice(h.lastIndexOf("<table"));
    fangetHtml.length = 0;
    await rapport().pdfEksport(pdfInput({ fra: D3, til: D3, mottaker: "intern", kolonner: ["dato", "ansatt", "timer"] }) as never);
    const intern = detaljer(fangetHtml.at(-1)!);
    expect(intern).toContain("0,00");
    expect(intern).toContain("kolMaskintimer");
    fangetHtml.length = 0;
    await rapport().pdfEksport(pdfInput({ fra: D3, til: D3, mottaker: "ekstern", kolonner: ["dato", "ansatt", "timer"] }) as never);
    expect(detaljer(fangetHtml.at(-1)!)).not.toContain("kolMaskintimer");
  });
});

describe("del (b) — intern PDF: Detaljer som Poster", () => {
  const posterTekster = {
    overskrifter: { dato: "PDato", ansatt: "PAnsatt", aktivitetMaskin: "PAktMaskin", maskintimer: "PMaskin" },
    subtotal: "PSum {navn}",
    totalsum: "PTotal",
    herav: "PHerav {timer}",
    statusBlandet: "{status} +",
  };
  const detaljer = (h: string) => h.slice(h.lastIndexOf("<h2>"));

  it("🔴 intern med posterTekster: Poster-tabellen erstatter Detaljer (lønnsart som kolonne, Maskintimer, totalsum)", async () => {
    fangetHtml.length = 0;
    await rapport().pdfEksport(pdfInput({ mottaker: "intern", kolonner: ["dato", "ansatt", "timer"], posterTekster }) as never);
    const d = detaljer(fangetHtml.at(-1)!);
    expect(d).toContain("<th>PDato</th><th>PAnsatt</th><th>PAktMaskin</th>");
    expect(d).toContain('<th class="num">Timelønn</th>');
    expect(d).toContain('<th class="num">PMaskin</th>');
    expect(d).toContain("PTotal");
    // Detaljer-tabellens Type/Betegnelse-kolonner er borte.
    expect(d).not.toContain("kolBetegnelse");
  });

  it("🔴 med krysset: statuskolonne først, uattestert post merket, «herav ikke attestert» i totalsummen", async () => {
    fangetHtml.length = 0;
    await rapport().pdfEksport(pdfInput({ mottaker: "intern", kolonner: ["dato", "timer"], posterTekster, taMedUattesterte: true }) as never);
    const d = detaljer(fangetHtml.at(-1)!);
    expect(d).toContain("<tr><th>kolStatus</th><th>PDato</th>");
    expect(d).toContain("<td>sent</td><td>2026-12-02</td>");
    expect(d).toContain("PHerav 2,00");
  });

  it("🔴 RETUR 1 V1: blandet post gir «{status} +»; maskin med annen status får eget merke, lik status ingen", async () => {
    // D5 (utenfor `periode`): én jobb (samme kortId) med attestert og ventende timerad på en sendt sedel,
    // og to maskiner på den attesterte timeraden: én attestert (annen enn postens «sent»), én ventende (lik).
    const D5 = "2026-12-05";
    const sid = await nySedel(D5, "sent");
    const kort = randomUUID();
    const t1 = randomUUID();
    await prismaTimer.sheetTimer.create({ data: { id: t1, sheetId: sid, kortId: kort, projectId: P1, lonnsartId: ORD, aktivitetId: AKT, timer: 6, attestertStatus: "attestert" } });
    await prismaTimer.sheetTimer.create({ data: { sheetId: sid, kortId: kort, projectId: P1, lonnsartId: ORD, aktivitetId: AKT, timer: 1.5, attestertStatus: "pending" } });
    await prismaTimer.sheetMachine.create({ data: { sheetId: sid, sheetTimerId: t1, kortId: kort, vehicleId: randomUUID(), projectId: P1, timer: 2, attestertStatus: "attestert" } });
    await prismaTimer.sheetMachine.create({ data: { sheetId: sid, sheetTimerId: t1, kortId: kort, vehicleId: randomUUID(), projectId: P1, timer: 1, attestertStatus: "pending" } });

    fangetHtml.length = 0;
    await rapport().pdfEksport(pdfInput({ fra: D5, til: D5, mottaker: "intern", kolonner: ["dato", "timer"], posterTekster, taMedUattesterte: true }) as never);
    const d = detaljer(fangetHtml.at(-1)!);
    const rader = Array.from(d.matchAll(/<tr( class="([^"]*)")?>(.*?)<\/tr>/g)).filter((m) => !m[3]!.startsWith("<th"));
    const forsteCelle = (m: RegExpMatchArray) => /^<td[^>]*>(.*?)<\/td>/.exec(m[3]!)![1];
    const poster = rader.filter((m) => m[3]!.includes(D5));
    expect(poster).toHaveLength(1);
    expect(forsteCelle(poster[0]!)).toBe("sent +");
    const under = rader.filter((m) => (m[2] ?? "").split(" ").includes("under"));
    expect(under.map(forsteCelle).sort()).toEqual(["", "attestert"]);
  });

  it("🔴 kunden (ekstern) uendret: ingen Poster-tabell i Detaljer selv om posterTekster sendes", async () => {
    fangetHtml.length = 0;
    await rapport().pdfEksport(pdfInput({ mottaker: "ekstern", kolonner: ["dato", "ansatt", "timer"], posterTekster }) as never);
    expect(fangetHtml.at(-1)!).not.toContain("PAktMaskin");
  });
});

describe("Oppsett «Linjer» (C, ordre 2026-12-12) — PDF for begge mottakere", () => {
  const posterTekster = {
    overskrifter: {},
    subtotal: "LSum {navn}",
    totalsum: "LTotal",
    herav: "LHerav {timer}",
    statusBlandet: "{status} +",
  };
  const linjerTekster = {
    overskrifter: { dato: "LDato", ansatt: "LAnsatt", betegnelse: "LBet", timer: "LTimer", maskintimer: "LMaskin" },
    celleTekster: { "timer.eksport.maskinNoster": "↳ {navn}" },
    avsnitt: "LAvsnitt",
    sumKategori: "LSumKat",
    kategori: "LKat",
    mengde: "LMengde",
    katLonnsart: "LKatLonn",
    katMaskin: "LKatMaskin",
    katTillegg: "LKatTillegg",
    katUtlegg: "LKatUtlegg",
    enhetTimer: "t",
    enhetKr: "kr",
    arbeider: "LArbeider {n}",
  };
  const detaljer = (h: string) => h.slice(h.lastIndexOf("<h2>"));

  it("🔴 intern: linjene erstatter Detaljer — kolonnevalget, lønnsart i Betegnelse, maskintimer alltid, sum pr. kategori", async () => {
    fanget.length = 0;
    fangetHtml.length = 0;
    await rapport().pdfEksport(
      pdfInput({ mottaker: "intern", oppsett: "linjer", kolonner: ["dato", "ansatt", "betegnelse", "timer"], posterTekster, linjerTekster, taMedUattesterte: true }) as never,
    );
    const d = detaljer(fangetHtml.at(-1)!);
    expect(d).toContain("<th>LDato</th><th>LAnsatt</th><th>LBet</th><th class=\"num\">LTimer</th><th class=\"num\">LMaskin</th>");
    expect(d).toContain("LTotal");
    expect(d).toContain('<div class="kategorisum"><h3>LSumKat</h3>');
    // Runde 65: avsnittet heter som oppsettet.
    expect(d.startsWith("<h2>LAvsnitt</h2>")).toBe(true);
    expect(d).toContain("<td>LKatLonn</td>");
    expect(d).toContain("<td>LKatMaskin</td>");
    const p = fanget.at(-1)!.poster!;
    // Alle linjene: D1 (timer + maskin), D2 (timer + maskin, krysset på), D3 (timer).
    expect(p.rader.filter((r) => r.art === "post" || r.art === "under")).toHaveLength(5);
  });

  it("🔴 ekstern: bare attesterte linjer, «Arbeider n» i linjene og sammendraget, ikke fakturagrunnlagets postform", async () => {
    fanget.length = 0;
    fangetHtml.length = 0;
    await rapport().pdfEksport(
      pdfInput({ mottaker: "ekstern", oppsett: "linjer", ansattVisning: "nummer", kolonner: ["dato", "ansatt", "betegnelse", "timer"], posterTekster, linjerTekster }) as never,
    );
    const data = fanget.at(-1)!;
    const p = data.poster!;
    expect(p.kolonner.map((k) => k.overskrift)).toEqual(["LDato", "LAnsatt", "LBet", "LTimer"]);
    const linjer = p.rader.filter((r): r is Extract<typeof r, { celler: string[] }> => r.art === "post" || r.art === "under");
    // D2 (sendt, ikke attestert) er ute: D1 timer + maskin og D3 timer.
    expect(linjer).toHaveLength(3);
    expect(linjer.some((r) => r.celler[0] === D2)).toBe(false);
    // Maskinen i seeden har ingen timerad (egen jobb), så alle tre er første linje i sin jobb.
    expect(linjer.map((r) => r.celler[1])).toEqual(["LArbeider 1", "LArbeider 1", "LArbeider 1"]);
    expect(data.ansatte.map((a) => a.navn)).toEqual(["LArbeider 1"]);
    expect(fangetHtml.at(-1)!).not.toContain(">Arbeider<");
  });
  it("🔴 RETUR 1 V2: kunden med krysset — ingen statuskolonne og ingen statusmerke (status er intern)", async () => {
    fanget.length = 0;
    fangetHtml.length = 0;
    await rapport().pdfEksport(
      pdfInput({ mottaker: "ekstern", oppsett: "linjer", kolonner: ["dato", "ansatt", "betegnelse", "timer"], posterTekster, linjerTekster, taMedUattesterte: true }) as never,
    );
    const p = fanget.at(-1)!.poster!;
    // Krysset virker ikke for kunden: bare attesterte linjer (D1 timer + maskin, D3 timer), D2 er ute.
    const linjer = p.rader.filter((r): r is Extract<typeof r, { celler: string[] }> => r.art === "post" || r.art === "under");
    expect(linjer).toHaveLength(3);
    expect(linjer.some((r) => r.celler[0] === D2)).toBe(false);
    expect(p.statusOverskrift).toBeUndefined();
    expect(p.rader.some((r) => "status" in r && r.status)).toBe(false);
    expect(detaljer(fangetHtml.at(-1)!)).not.toContain("kolStatus");
  });

  it("kontroll V2: intern med krysset har statuskolonnen", async () => {
    fanget.length = 0;
    await rapport().pdfEksport(
      pdfInput({ mottaker: "intern", oppsett: "linjer", kolonner: ["dato", "timer"], posterTekster, linjerTekster, taMedUattesterte: true }) as never,
    );
    expect(fanget.at(-1)!.poster!.statusOverskrift).toBe("kolStatus");
  });

  it("🔴 runde 65: reise av — reise under terskel legges i timelønnslinjen (detaljEksport bærer arbeidReiseRetning)", async () => {
    const D6 = "2026-12-06";
    const sid = await nySedel(D6, "accepted");
    const kort = randomUUID();
    await prismaTimer.sheetTimer.create({ data: { sheetId: sid, kortId: kort, projectId: P1, lonnsartId: ORD, aktivitetId: AKT, timer: 0.25, fraTid: "06:45", tilTid: "07:00", arbeidReiseRetning: "ut", attestertStatus: "attestert" } });
    await prismaTimer.sheetTimer.create({ data: { sheetId: sid, kortId: kort, projectId: P1, lonnsartId: ORD, aktivitetId: AKT, timer: 7.5, fraTid: "07:00", tilTid: "15:00", attestertStatus: "attestert" } });

    const detalj = await rapport().detaljEksport({ organizationId: ORG, fra: D6, til: D6, fravaerEtikett: "f", utenProsjektEtikett: "u" } as never);
    expect(detalj.timerader.map((r) => r.arbeidReiseRetning).sort()).toEqual(["ut", null].sort());

    fanget.length = 0;
    await rapport().pdfEksport(
      pdfInput({ fra: D6, til: D6, mottaker: "intern", oppsett: "linjer", kolonner: ["dato", "betegnelse", "fraTid", "tilTid", "timer"], posterTekster, linjerTekster }) as never,
    );
    const p = fanget.at(-1)!.poster!;
    const linjer = p.rader.filter((r): r is Extract<typeof r, { celler: string[] }> => r.art === "post" || r.art === "under");
    expect(linjer).toHaveLength(1);
    expect(linjer[0]!.celler.slice(2, 5)).toEqual(["06:45", "15:00", "7,75"]);

    // Kontroll: med «Reise» valgt står de som to linjer.
    fanget.length = 0;
    await rapport().pdfEksport(
      pdfInput({ fra: D6, til: D6, mottaker: "intern", oppsett: "linjer", kolonner: ["dato", "betegnelse", "fraTid", "tilTid", "timer", "reise"], posterTekster, linjerTekster }) as never,
    );
    expect(fanget.at(-1)!.poster!.rader.filter((r) => r.art === "post" || r.art === "under")).toHaveLength(2);
  });

  it("🔴 dagssum (Kenneth 2026-12-16): to linjer samme dag gir sumlinjen i PDF-en; av eller eldre klient gir ingen", async () => {
    const D7 = "2026-12-07";
    const sid = await nySedel(D7, "accepted");
    const kort = randomUUID();
    await prismaTimer.sheetTimer.create({ data: { sheetId: sid, kortId: kort, projectId: P1, lonnsartId: ORD, aktivitetId: AKT, timer: 4, fraTid: "07:00", tilTid: "11:00", attestertStatus: "attestert" } });
    await prismaTimer.sheetTimer.create({ data: { sheetId: sid, kortId: kort, projectId: P1, lonnsartId: ORD, aktivitetId: AKT, timer: 3.5, fraTid: "11:30", tilTid: "15:00", attestertStatus: "attestert" } });
    const kjor = async (ekstra: Record<string, unknown>) => {
      fanget.length = 0;
      await rapport().pdfEksport(
        pdfInput({ fra: D7, til: D7, mottaker: "intern", oppsett: "linjer", kolonner: ["dato", "betegnelse", "fraTid", "tilTid", "timer"], posterTekster, ...ekstra }) as never,
      );
      return fanget.at(-1)!.poster!.rader.filter((r): r is Extract<typeof r, { celler: string[] }> => r.art === "sum").map((r) => r.celler);
    };
    const medDag = { linjerTekster: { ...linjerTekster, dagssum: "LDag {dato}: {timer} t" } };
    const sum = await kjor(medDag);
    expect(sum.map((c) => c[0])).toContain("LDag 07.12: 7,50 t");
    expect(sum.find((c) => c[0] === "LDag 07.12: 7,50 t")![4]).toBe("7,50");
    // Dagens Fra/Til på sumlinjen (Kenneth 2026-12-16).
    expect(sum.find((c) => c[0] === "LDag 07.12: 7,50 t")!.slice(2, 4)).toEqual(["07:00", "15:00"]);
    expect((await kjor({ ...medDag, dagssum: false })).map((c) => c[0])).not.toContain("LDag 07.12: 7,50 t");
    expect((await kjor({ linjerTekster })).some((c) => (c[0] ?? "").startsWith("LDag"))).toBe(false);
  });

  it("🔴 RETUR 1 V3: intern med «Arbeider n» i malen — navnet står i linjene og sammendraget (B128 gjelder bare kunden)", async () => {
    fanget.length = 0;
    fangetHtml.length = 0;
    await rapport().pdfEksport(
      pdfInput({ mottaker: "intern", oppsett: "linjer", ansattVisning: "nummer", kolonner: ["dato", "ansatt", "timer"], posterTekster, linjerTekster }) as never,
    );
    const data = fanget.at(-1)!;
    const linjer = data.poster!.rader.filter((r): r is Extract<typeof r, { celler: string[] }> => r.art === "post" || r.art === "under");
    const ansatte = linjer.map((r) => r.celler[1]).filter((c) => c !== "");
    expect(ansatte.length).toBeGreaterThan(0);
    expect(ansatte.every((c) => c === "Arbeider")).toBe(true);
    expect(data.ansatte.map((a) => a.navn)).toEqual(["Arbeider"]);
    expect(fangetHtml.at(-1)!).not.toContain("LArbeider");
  });

  it("🔴 kundens postform (Kenneth 2026-12-16): fraTil av gir PDF uten «Fra–til»; utelatt gir kolonnen som før", async () => {
    const D8 = "2026-12-08";
    const sid = await nySedel(D8, "accepted");
    await prismaTimer.sheetTimer.create({ data: { sheetId: sid, kortId: randomUUID(), projectId: P1, lonnsartId: ORD, aktivitetId: AKT, timer: 4, fraTid: "07:00", tilTid: "11:00", attestertStatus: "attestert" } });
    // fakturaTekster: hver nøkkel er sitt eget navn, «Fra–til» merket så overskriften kan finnes.
    const ft = Object.fromEntries(
      ["dokumentTittel", "periode", "prosjekt", "alle", "detteFaktureres", "jobber", "kategori", "mengde", "katLonnsart", "katMaskin",
        "katTillegg", "katUtlegg", "enhetTimer", "enhetKr", "kolDato", "kolAnsatt", "kolUnderprosjekt", "kolAktivitetMaskin", "kolFraTil",
        "kolMaskintimer", "kolUtlegg", "kolBeskrivelse", "sum", "arbeider"].map((k) => [k, k === "kolFraTil" ? "KolFraTil" : k]),
    );
    const kjor = async (ekstra: Record<string, unknown>) => {
      fangetFaktura.length = 0;
      await rapport().pdfEksport(pdfInput({ fra: D8, til: D8, mottaker: "ekstern", oppsett: "poster", fakturaTekster: ft, ...ekstra }) as never);
      return fangetFaktura.at(-1)!;
    };
    const med = await kjor({});
    expect(med).toContain("KolFraTil");
    expect(med).toContain("07:00–11:00");
    const uten = await kjor({ fraTil: false });
    expect(uten).not.toContain("KolFraTil");
    expect(uten).not.toContain("07:00–11:00");
  });

  it("🔴 reisevisning (Kenneth 2026-12-16): raden bærer over-terskel og reise-lønnsart; PDF-en viser valget", async () => {
    const D9 = "2026-12-09";
    await prismaTimer.lonnsart.create({ data: { id: REISE, organizationId: ORG, type: "reise", navn: "Reisetid", aktiv: true } });
    await prisma.organizationSetting.upsert({
      where: { organizationId: ORG },
      update: { reiseLonnsartId: REISE },
      create: { organizationId: ORG, reiseLonnsartId: REISE },
    });
    const regel = { enhet: "km", terskelMin: 30, terskelM: 50_000, underType: "arbeidstid", overType: "reisetid", kategori: "arbeidstid", grensepunktTreff: false };
    const sid = await nySedel(D9, "accepted");
    const kort = randomUUID();
    await prismaTimer.sheetTimer.create({ data: { sheetId: sid, kortId: kort, projectId: P1, lonnsartId: ORD, aktivitetId: AKT, timer: 7, fraTid: "07:00", tilTid: "14:00", attestertStatus: "attestert" } });
    await prismaTimer.sheetTimer.create({ data: { sheetId: sid, kortId: kort, projectId: P1, lonnsartId: ORD, aktivitetId: AKT, timer: 0.5, fraTid: "14:00", tilTid: "14:30", attestertStatus: "attestert", arbeidReiseRetning: "retur", reiseRegel: regel } });

    const detalj = await rapport().detaljEksport({ organizationId: ORG, fra: D9, til: D9 });
    const retur = detalj.timerader.find((r) => r.arbeidReiseRetning === "retur")!;
    expect(retur.reiseOverTerskel).toBe(false);
    expect(retur.reiseLonnsart).toEqual({ navn: "Reisetid", type: "reise", satsEnhet: null });
    expect(detalj.timerader.find((r) => r.arbeidReiseRetning == null)!.reiseOverTerskel).toBeNull();

    const betegnelser = async (ekstra: Record<string, unknown>) => {
      fanget.length = 0;
      await rapport().pdfEksport(
        pdfInput({ fra: D9, til: D9, mottaker: "intern", oppsett: "linjer", kolonner: ["dato", "betegnelse", "timer", "reise"], posterTekster, linjerTekster, ...ekstra }) as never,
      );
      return fanget.at(-1)!.poster!.rader.filter((r): r is Extract<typeof r, { celler: string[] }> => r.art === "post" || r.art === "under").map((r) => r.celler[1]);
    };
    expect(await betegnelser({})).toEqual(["Timelønn", "Timelønn"]);
    expect(await betegnelser({ reiseVisning: "egetTillegg" })).toEqual(["Timelønn", "Reisetid"]);
  });
});

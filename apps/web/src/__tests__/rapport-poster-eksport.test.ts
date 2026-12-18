// @vitest-environment jsdom
/**
 * Del (b) (Kenneth 2026-12-11: «ja til begge, ingen import leser lønnsfila»): intern Excel (Full eksport og
 * Lønnsgrunnlag) får arket «Poster» først og aktivt. Sammendrag, Etter prosjekt, Etter dag og Detaljer følger
 * uendret (én rad pr. linje). Kundens fakturagrunnlag har eget løp (`eksporterFakturaXlsx`) og er uendret.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import ExcelJS from "exceljs";
import { byggDetaljRader, ALLE_RADTYPER } from "@sitedoc/shared";
import { eksporterXlsx, eksporterFakturaXlsx, type AnsattRapportRad, type DetaljEksport, type EksportInput } from "@/lib/timer-rapport-eksport";

const ansatt: AnsattRapportRad = {
  userId: "u1", navn: "Kari", email: "k@x", ansattnummer: "12", totalTimer: 9, antallSedler: 1, sistRegistrert: null,
  statusFordeling: { draft: 0, sent: 1, accepted: 0, rejected: 0 } as unknown as AnsattRapportRad["statusFordeling"],
  perProsjekt: [{ prosjektId: "p1", prosjektNavn: "Kai 12", internProsjektNummer: null, eksternProsjektNummer: null, sitedocNummer: null, timer: 9 }],
  perDag: [{ dato: "2026-08-10", timer: 9 }],
};
const input: EksportInput = { ansatte: [ansatt], fra: "2026-08-10", til: "2026-08-16", firmanavn: "Testfirma" };
const timerad = (id: string, lonnsart: string, timer: number, maskiner: DetaljEksport["timerader"][number]["maskiner"] = []) => ({
  id, kortId: "k1", ansattId: "u1", dato: "2026-08-10", ansatt: "Kari", ansattnr: "12", prosjekt: "Kai 12", lonnsart,
  lonnsartType: null, satsEnhet: null, aktivitet: "Graving", fraTid: "07:00", tilTid: "16:00", timer, beskrivelse: null,
  erReise: false, reiseRetning: null, fraSted: null, tilSted: null, reiseAvstandM: null, reiseKjoretidMin: null,
  reiseKilde: null, tidKilde: null, normStatus: null, radstatus: "attestert", maskiner,
});
const detalj = {
  timerader: [
    timerad("t1", "Ordinær", 7.5, [{ id: "m1", navn: "Volvo", timer: 3, mengde: null, enhet: null, radstatus: "attestert", utleieEnhet: "time" }]),
    timerad("t2", "Overtid", 1.5),
  ],
  maskinUtenTimerad: [], maskinIkkeEksporterbar: [], tillegg: [], utlegg: [],
} as unknown as DetaljEksport;
const t = (k: string) => k;

let blob: Blob | null = null;
beforeEach(() => {
  blob = null;
  vi.stubGlobal("URL", { ...URL, createObjectURL: (b: Blob) => { blob = b; return "blob:x"; }, revokeObjectURL: () => {} });
});
afterEach(() => vi.unstubAllGlobals());

async function bok(opts: Parameters<typeof eksporterXlsx>[3]) {
  await eksporterXlsx(input, detalj, t as never, opts);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await blob!.arrayBuffer());
  const ark: Array<{ navn: string; rader: string[][]; nivaa: number[] }> = [];
  wb.eachSheet((ws) => {
    const rader: string[][] = [];
    const nivaa: number[] = [];
    const bredde = ws.getRow(1).cellCount;
    ws.eachRow((r) => {
      // ExcelJS gir hull for tomme celler og kutter tomme celler sist: fyll ut til hodets bredde.
      const v = r.values as unknown[];
      rader.push(Array.from({ length: bredde }, (_, i) => (v[i + 1] == null ? "" : String(v[i + 1]))));
      nivaa.push(r.outlineLevel ?? 0);
    });
    ark.push({ navn: ws.name, rader, nivaa });
  });
  return ark;
}

describe("Del (b) — intern Excel: arket «Poster» først", () => {
  it("🔴 Lønnsgrunnlag (intern, pr. ansatt): Poster først, så de fire arkene som før", async () => {
    const ark = await bok({ mottaker: "intern", gruppering: "ansatt", valgteKolonner: ["ansatt", "dato", "timer"] });
    expect(ark.map((a) => a.navn)).toEqual([
      "firma.timer.rapport.poster.ark",
      "timer.eksport.ark.sammendrag",
      "timer.eksport.ark.etterProsjekt",
      "timer.eksport.ark.etterDag",
      "timer.eksport.ark.detaljer",
    ]);
  });

  it("🔴 Poster: én post for jobben, maskinen som underlinje (outline), lønnsartene som kolonner, sum pr. ansatt", async () => {
    const [poster] = await bok({ mottaker: "intern", gruppering: "ansatt", valgteKolonner: ["ansatt", "dato", "timer"] });
    expect(poster!.rader[0]).toEqual([
      "firma.timer.rapport.faktura.kolPost", "timer.eksport.kolAnsatt", "timer.eksport.kolDato",
      "firma.timer.rapport.faktura.kolAktivitetMaskin", "Ordinær", "Overtid", "timer.eksport.kolMaskintimer",
    ]);
    expect(poster!.rader.slice(1)).toEqual([
      ["1", "Kari", "2026-08-10", "Graving", "7.5", "1.5", ""],
      ["1", "", "", "Volvo", "", "", "3"],
      ["", "firma.timer.rapport.detaljer.subtotal", "", "", "7.5", "1.5", "3"],
      ["", "firma.timer.rapport.detaljer.grandTotal", "", "", "7.5", "1.5", "3"],
    ]);
    expect(poster!.nivaa.slice(1)).toEqual([0, 1, 0, 0]);
  });

  it("🔴 Detaljer-arket er uendret: én rad pr. linje, ikke én pr. post", async () => {
    const ark = await bok({ mottaker: "intern", gruppering: "ingen", valgteKolonner: ["dato", "betegnelse", "timer"] });
    const detaljer = ark.find((a) => a.navn === "timer.eksport.ark.detaljer")!;
    const linjer = detaljer.rader.slice(1).filter((r) => r[0] === "2026-08-10");
    expect(linjer).toHaveLength(byggDetaljRader(detalj, ALLE_RADTYPER).length);
    expect(linjer.map((r) => r[2])).toEqual(["7.5", "1.5"]);
  });

  it("🔴 intern uten maskin i perioden: Maskintimer står i Poster med 0 i totalsummen", async () => {
    const utenMaskin = { ...detalj, timerader: [timerad("t2", "Overtid", 1.5)] } as unknown as DetaljEksport;
    await eksporterXlsx(input, utenMaskin, t as never, { mottaker: "intern", gruppering: "ingen", valgteKolonner: ["dato", "timer"] });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await blob!.arrayBuffer());
    const ws = wb.worksheets[0]!;
    const hode = (ws.getRow(1).values as unknown[]).slice(1);
    const total = (ws.getRow(ws.rowCount).values as unknown[]).slice(1);
    expect(hode).toContain("timer.eksport.kolMaskintimer");
    expect(total[hode.indexOf("timer.eksport.kolMaskintimer")]).toBe(0);
  });
});

describe("Oppsett «Linjer» (C, ordre 2026-12-12) — intern Excel", () => {
  it("🔴 arket «Linjer» først i stedet for «Poster», så de fire arkene som før", async () => {
    const ark = await bok({ mottaker: "intern", gruppering: "ingen", valgteKolonner: ["dato", "betegnelse", "timer"], oppsett: "linjer" });
    expect(ark.map((a) => a.navn)).toEqual([
      "firma.timer.rapport.linjer.ark",
      "timer.eksport.ark.sammendrag",
      "timer.eksport.ark.etterProsjekt",
      "timer.eksport.ark.etterDag",
      "timer.eksport.ark.detaljer",
    ]);
  });

  it("🔴 én linje pr. registrering, dato bare på første, maskinen på egen linje, «Sum pr. kategori» under", async () => {
    const [linjer] = await bok({ mottaker: "intern", gruppering: "ingen", valgteKolonner: ["dato", "betegnelse", "timer"], oppsett: "linjer" });
    const data = linjer!.rader.slice(1);
    const medDato = data.filter((r) => r.includes("2026-08-10"));
    expect(medDato).toHaveLength(1);
    // Tre linjer i jobben (Ordinær, Overtid, Volvo): samme postnummer.
    expect(data.filter((r) => r[0] === "1")).toHaveLength(3);
    // Time-maskinen foldes ikke inn på timeraden (Detaljer gjør det): egen linje med maskintimene.
    expect(data.filter((r) => r[0] === "1").map((r) => [r[2], r[3], r[4]])).toEqual([["Ordinær", "7.5", ""], ["timer.eksport.maskinNoster", "", "3"], ["Overtid", "1.5", ""]]);
    const katStart = data.findIndex((r) => r[1] === "firma.timer.rapport.linjer.sumKategori");
    expect(katStart).toBeGreaterThan(0);
    const kat = data.slice(katStart + 1).map((r) => r[2]);
    expect(kat).toEqual(expect.arrayContaining(["Ordinær", "Overtid", "Volvo"]));
  });

  it("kontroll: uten oppsett står «Poster» først", async () => {
    const ark = await bok({ mottaker: "intern", gruppering: "ingen", valgteKolonner: ["dato", "timer"] });
    expect(ark[0]!.navn).toBe("firma.timer.rapport.poster.ark");
  });
});

describe("RETUR 1 V1 — kundens Excel med «Linjer»: arket «Fakturagrunnlag» har linjene", () => {
  async function fakturaBok(oppsett?: "linjer") {
    await eksporterFakturaXlsx({ fra: "2026-08-10", til: "2026-08-16", firmanavn: "Testfirma" }, detalj, t as never, {
      radTyper: ALLE_RADTYPER,
      ansattSomNummer: false,
      gruppering: "ingen",
      valgteKolonner: ["dato", "ansatt", "betegnelse", "timer"],
      oppsett,
    });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await blob!.arrayBuffer());
    const ws = wb.getWorksheet("firma.timer.rapport.faktura.ark")!;
    const rader: string[][] = [];
    ws.eachRow({ includeEmpty: true }, (r) => {
      const v = r.values as unknown[];
      rader.push(Array.from({ length: Math.max(v.length - 1, 0) }, (_, i) => (v[i + 1] == null ? "" : String(v[i + 1]))));
    });
    return { navn: wb.worksheets.map((w) => w.name), rader };
  }

  it("🔴 dato bare på første linje, ingen kolonne «Aktivitet / maskin», «Sum pr. kategori» under", async () => {
    const { navn, rader } = await fakturaBok("linjer");
    expect(navn).toEqual(["firma.timer.rapport.faktura.ark", "timer.eksport.ark.detaljer"]);
    const flat = rader.flat();
    expect(flat).not.toContain("firma.timer.rapport.faktura.kolAktivitetMaskin");
    expect(flat.filter((c) => c === "2026-08-10")).toHaveLength(1);
    // Jobben: tre linjer (Ordinær, maskinen, Overtid) med samme postnummer.
    expect(rader.filter((r) => r[0] === "1")).toHaveLength(3);
    const kat = rader.findIndex((r) => r.includes("firma.timer.rapport.linjer.sumKategori"));
    const jobbSlutt = rader.map((r) => r[0]).lastIndexOf("1");
    expect(kat).toBeGreaterThan(jobbSlutt);
  });

  it("kontroll: uten oppsett har arket postene med «Aktivitet / maskin» og ingen kategorisum", async () => {
    const { rader } = await fakturaBok();
    const flat = rader.flat();
    expect(flat).toContain("firma.timer.rapport.faktura.kolAktivitetMaskin");
    expect(flat).not.toContain("firma.timer.rapport.linjer.sumKategori");
  });
});

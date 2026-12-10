// @vitest-environment jsdom
/**
 * B127/B128 Fakturagrunnlag «Poster», Excel (Kenneth 2026-12-10: «Ja til alt»). Arket «Fakturagrunnlag»
 * først og aktivt, kolonnen «Post» på hver rad, maskinens underlinje uten dato og ansatt (outline), kant
 * bare under posten; «Detaljer» bak.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import ExcelJS from "exceljs";
import { byggFakturaPoster, type DetaljEksportKilde } from "@sitedoc/shared";
import { fakturaArk, eksporterFakturaXlsx } from "@/lib/timer-rapport-eksport";

const t = (k: string, o?: Record<string, string>) => (o?.n !== undefined ? `${k}:${o.n}` : k);

type Timerad = DetaljEksportKilde["timerader"][number];
const timerad = (over: Partial<Timerad>): Timerad => ({
  id: "t", kortId: "k1", ansattId: "u1", dato: "2026-12-04", ansatt: "Kenneth Myrhaug", ansattnr: "1",
  prosjekt: "Sitedoc Boligfelt B12", lonnsart: "Timelønn", lonnsartType: "ordinaer", satsEnhet: null,
  aktivitet: "Graving", timer: 7.5, fraTid: "07:00", tilTid: "15:00", beskrivelse: null, radstatus: "attestert",
  erReise: false, reiseRetning: null, fraSted: null, tilSted: null, reiseAvstandM: null, reiseKjoretidMin: null,
  reiseKilde: null, tidKilde: null, normStatus: null, maskiner: [], ...over,
});
const kilde: DetaljEksportKilde = {
  timerader: [
    timerad({ id: "t1", maskiner: [{ id: "m1", navn: "Volvo EC220E", timer: 8, mengde: null, enhet: null, radstatus: "attestert", utleieEnhet: null }] }),
    timerad({ id: "t2", kortId: "k2", dato: "2026-12-08", ansattId: "u2", ansatt: "Berit" }),
  ],
  maskinUtenTimerad: [], maskinIkkeEksporterbar: [], tillegg: [], utlegg: [],
};

describe("fakturaArk — radene i arket «Fakturagrunnlag»", () => {
  const ark = fakturaArk(byggFakturaPoster(kilde), t, false);

  it("🔴 kolonnen «Post» står på hver rad i posten; underlinjen har tom dato, ansatt og prosjekt", () => {
    expect(ark.overskrift.slice(0, 4)).toEqual([
      "firma.timer.rapport.faktura.kolPost", "firma.timer.rapport.faktura.kolDato",
      "firma.timer.rapport.faktura.kolAnsatt", "firma.timer.rapport.faktura.kolProsjekt",
    ]);
    const [mannskap, maskin, post2, sum] = ark.rader;
    expect(mannskap!.celler.slice(0, 5)).toEqual([1, "2026-12-04", "Kenneth Myrhaug", "Sitedoc Boligfelt B12", "Graving"]);
    expect(maskin!.celler.slice(0, 5)).toEqual([1, "", "", "", "Volvo EC220E"]);
    expect(maskin!.nivaa).toBe(1);
    expect(post2!.celler[0]).toBe(2);
    expect(sum!.sum).toBe(true);
  });

  it("🔴 kanten står bare under posten, ikke mellom mannskap og maskin", () => {
    expect(ark.rader.map((r) => r.sistIPost)).toEqual([false, true, true, true]);
  });

  it("B128: «Arbeider n» i stedet for navnet", () => {
    const anonym = fakturaArk(byggFakturaPoster(kilde), t, true);
    expect(anonym.rader[0]!.celler[2]).toBe("firma.timer.rapport.faktura.arbeider:1");
    expect(JSON.stringify(anonym.rader)).not.toContain("Kenneth Myrhaug");
  });
});

describe("eksporterFakturaXlsx — boka", () => {
  afterEach(() => vi.restoreAllMocks());

  it("🔴 «Fakturagrunnlag» er første og aktive ark, med outline på maskinlinjen; «Detaljer» bak uten navn ved nummer", async () => {
    let blob: Blob | null = null;
    URL.createObjectURL = vi.fn((b: Blob) => { blob = b; return "blob:x"; }) as typeof URL.createObjectURL;
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    await eksporterFakturaXlsx({ fra: "2026-11-30", til: "2026-12-30", firmanavn: "Firma" }, { ...kilde, timerader: kilde.timerader.map((r) => ({ ...r, internProsjektnr: null, eksternProsjektnr: null, sitedocNr: null })) } as never, t, { ansattSomNummer: true });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await blob!.arrayBuffer());
    expect(wb.worksheets.map((w) => w.name)).toEqual(["firma.timer.rapport.faktura.ark", "timer.eksport.ark.detaljer"]);
    expect(wb.views[0]?.activeTab).toBe(0);
    const ws = wb.worksheets[0]!;
    expect(ws.getRow(3).outlineLevel).toBe(1);
    expect(ws.getRow(2).outlineLevel ?? 0).toBe(0);
    expect(ws.getRow(2).getCell(1).border?.bottom).toBeUndefined();
    expect(ws.getRow(3).getCell(1).border?.bottom?.style).toBe("thin");
    const detaljer = JSON.stringify(wb.worksheets[1]!.getSheetValues());
    expect(detaljer).not.toContain("Kenneth Myrhaug");
    expect(detaljer).toContain("firma.timer.rapport.faktura.arbeider:1");
    expect(detaljer).toContain("firma.timer.rapport.faktura.arbeider:2");
  });
});

// @vitest-environment jsdom
/**
 * B127/B128 Fakturagrunnlag «Poster», Excel (Kenneth 2026-12-10: «Ja til alt»). Arket «Fakturagrunnlag»
 * først og aktivt, kolonnen «Post» på hver rad, maskinens underlinje uten dato og ansatt (outline), kant
 * bare under posten; «Detaljer» bak.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import ExcelJS from "exceljs";
import { byggFakturaPoster, type DetaljEksportKilde } from "@sitedoc/shared";
import { fakturaArk, eksporterFakturaXlsx, linjerArk, linjerTabell, settTimerTallformat } from "@/lib/timer-rapport-eksport";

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

  it("🔴 «Fra–til» står etter betegnelsen, og fraTil: false tar den bort fra overskrift, post, underlinje og sum (Kenneth 2026-12-16)", () => {
    expect(ark.overskrift[5]).toBe("firma.timer.rapport.faktura.kolFraTil");
    expect(ark.rader[0]!.celler[5]).toBe("07:00–15:00");
    const uten = fakturaArk(byggFakturaPoster(kilde), t, false, false);
    expect(uten.overskrift).not.toContain("firma.timer.rapport.faktura.kolFraTil");
    expect(uten.overskrift).toHaveLength(ark.overskrift.length - 1);
    expect(uten.rader.map((r) => r.celler.length)).toEqual(ark.rader.map((r) => r.celler.length - 1));
    expect(uten.rader.flatMap((r) => r.celler)).not.toContain("07:00–15:00");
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

describe("Fra–til i kundens Excel (Kenneth 2026-12-16)", () => {
  afterEach(() => vi.restoreAllMocks());
  const bok = async (opts: { fraTil?: boolean }) => {
    let blob: Blob | null = null;
    URL.createObjectURL = vi.fn((b: Blob) => { blob = b; return "blob:x"; }) as typeof URL.createObjectURL;
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    await eksporterFakturaXlsx({ fra: "2026-11-30", til: "2026-12-30", firmanavn: "Firma" }, { ...kilde, timerader: kilde.timerader.map((r) => ({ ...r, internProsjektnr: null, eksternProsjektnr: null, sitedocNr: null })) } as never, t, { ansattSomNummer: false, ...opts });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await blob!.arrayBuffer());
    return JSON.stringify(wb.worksheets[0]!.getRow(1).values);
  };

  it("🔴 fraTil: false gir arket «Fakturagrunnlag» uten «Fra–til»; utelatt gir den som før", async () => {
    expect(await bok({})).toContain("firma.timer.rapport.faktura.kolFraTil");
    expect(await bok({ fraTil: false })).not.toContain("firma.timer.rapport.faktura.kolFraTil");
  });
});

describe("RETUR 2026-12-17 (8) C7: «Timer» i Excel-fila for kunden (eksporterFakturaXlsx)", () => {
  afterEach(() => vi.restoreAllMocks());
  const hode = async (valgteKolonner: string[]) => {
    let blob: Blob | null = null;
    URL.createObjectURL = vi.fn((b: Blob) => { blob = b; return "blob:x"; }) as typeof URL.createObjectURL;
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    await eksporterFakturaXlsx({ fra: "2026-11-30", til: "2026-12-30", firmanavn: "Firma" }, { ...kilde, timerader: kilde.timerader.map((r) => ({ ...r, internProsjektnr: null, eksternProsjektnr: null, sitedocNr: null })) } as never, t, { ansattSomNummer: false, valgteKolonner });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await blob!.arrayBuffer());
    return (wb.worksheets[0]!.getRow(1).values as unknown[]).filter((v) => typeof v === "string");
  };

  it("🔴 «timer» i valgteKolonner: «Timer» i overskriften på arket «Fakturagrunnlag», rett før Maskintimer; uten «timer» ingen kolonne", async () => {
    const med = await hode(["dato", "ansatt", "timer"]);
    const i = med.indexOf("timer.eksport.kolTimer");
    expect(i).toBeGreaterThan(0);
    expect(med[i + 1]).toBe("firma.timer.rapport.faktura.kolMaskintimer");
    expect(await hode(["dato", "ansatt"])).not.toContain("timer.eksport.kolTimer");
  });
});

describe("Dagssum i Excel (Kenneth 2026-12-16)", () => {
  afterEach(() => vi.restoreAllMocks());
  const tDag = (k: string, o?: Record<string, string>) => (o?.dato !== undefined ? `Sum ${o.dato}: ${o.timer} t` : t(k, o));
  // Ola 06.12: to linjer samme dag (4,00 + 3,50), Berit 08.12: én linje.
  const toLinjer: DetaljEksportKilde = {
    ...kilde,
    timerader: [
      timerad({ id: "a", dato: "2026-12-06", ansatt: "Ola", timer: 4, fraTid: "07:00", tilTid: "11:00" }),
      timerad({ id: "b", dato: "2026-12-06", ansatt: "Ola", timer: 3.5, fraTid: "11:30", tilTid: "15:00" }),
      timerad({ id: "c", kortId: "k2", dato: "2026-12-08", ansattId: "u2", ansatt: "Berit" }),
    ].map((r) => ({ ...r, internProsjektnr: null, eksternProsjektnr: null, sitedocNr: null })),
  };
  const ark = async (dagssum?: boolean) => {
    let blob: Blob | null = null;
    URL.createObjectURL = vi.fn((b: Blob) => { blob = b; return "blob:x"; }) as typeof URL.createObjectURL;
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    await eksporterFakturaXlsx({ fra: "2026-12-01", til: "2026-12-31", firmanavn: "Firma" }, toLinjer as never, tDag, {
      ansattSomNummer: false,
      oppsett: "linjer",
      valgteKolonner: ["dato", "ansatt", "fraTid", "tilTid", "timer"],
      dagssum,
      sprak: "nb",
    });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await blob!.arrayBuffer());
    return JSON.stringify(wb.worksheets[0]!.getSheetValues());
  };

  it("🔴 to linjer samme dag gir «Sum 06.12: 7,50 t» i arket; én linje (08.12) gir ingen", async () => {
    const v = await ark();
    expect(v).toContain("Sum 06.12: 7,50 t");
    expect(v).not.toContain("Sum 08.12");
  });

  it("🔴 parameteren av gir ingen sumlinje", async () => {
    expect(await ark(false)).not.toContain("Sum 06.12");
  });
});

describe("«Hver registrering for seg» i Excel: dagssummen har dagens Fra og Til (runde 69 steg 2)", () => {
  it("🔴 sumlinjen har 07:00 og 16:00 i Fra- og Til-kolonnene", () => {
    const k: DetaljEksportKilde = { ...kilde, timerader: [timerad({ id: "a" }), timerad({ id: "b", fraTid: "15:30", tilTid: "16:00", timer: 0.5 })], maskinUtenTimerad: [], maskinIkkeEksporterbar: [], tillegg: [], utlegg: [] };
    const tb = linjerTabell(k, t, { radTyper: ["timer"], mottaker: "ekstern", gruppering: "prosjekt", valgteKolonner: ["dato", "betegnelse", "fraTid", "tilTid", "timer"] });
    const ark = linjerArk(tb, t);
    const fra = ark.overskrift.indexOf("timer.eksport.kolFra");
    const dag = ark.rader.find((r) => r.sum && String(r.celler[1] ?? "").includes("dagssumLinje"))!;
    expect(fra).toBeGreaterThan(0);
    expect([dag.celler[fra], dag.celler[fra + 1]]).toEqual(["07:00", "16:00"]);
  });
});

describe("POST 2026-12-17 (7) B: timer fra minuttene får tallformat 0.00 i Excel", () => {
  it("🔴 uavrundet timer (440/60) får «0.00» og beholder verdien; lagrede tall (7,5 / 1,25) og tekst står urørt", () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("x");
    ws.addRow(["Timer", 440 / 60, 5 / 60, 7.5, 1.25, 3]);
    settTimerTallformat(wb);
    const c = (i: number) => ws.getRow(1).getCell(i);
    expect([c(2).numFmt, c(3).numFmt]).toEqual(["0.00", "0.00"]);
    expect(c(2).value).toBe(440 / 60);
    expect([c(1).numFmt, c(4).numFmt, c(5).numFmt, c(6).numFmt].every((f) => f === undefined || f === "General")).toBe(true);
  });
});

describe("POST 2026-12-17 (7) C: «Timer» i arket «Fakturagrunnlag»", () => {
  it("🔴 timerSum: overskriften «Timer» rett etter lønnsartene og før Maskintimer; posten har sum timer, maskinlinjen tom", () => {
    const g = byggFakturaPoster(kilde);
    const uten = fakturaArk(g, t, false);
    const med = fakturaArk(g, t, false, true, true);
    const i = med.overskrift.indexOf("timer.eksport.kolTimer");
    expect(i).toBe(uten.overskrift.indexOf("firma.timer.rapport.faktura.kolMaskintimer"));
    expect(med.overskrift[i + 1]).toBe("firma.timer.rapport.faktura.kolMaskintimer");
    expect(uten.overskrift).not.toContain("timer.eksport.kolTimer");
    const [mannskap, maskin] = med.rader;
    expect(mannskap!.celler[i]).toBe(kilde.timerader[0]!.timer);
    expect(maskin!.celler[i]).toBeNull();
    expect(med.rader.map((r) => r.celler.length)).toEqual(uten.rader.map((r) => r.celler.length + 1));
  });
});

describe("RETUR 2026-12-17 (9): «Timer» i arket er 7,50 for Ola 06.12 (ikke 7,49)", () => {
  it("🔴 posten og prosjektsummen har 7,5 i «Timer»", () => {
    const ola: DetaljEksportKilde = {
      ...kilde,
      timerader: [
        timerad({ id: "r1", lonnsart: "Reise ut", fraTid: "07:00", tilTid: "07:05", timer: 5 / 60 }),
        timerad({ id: "a", lonnsart: "Timelønn", fraTid: "07:05", tilTid: "14:55", timer: 440 / 60 }),
        timerad({ id: "r2", lonnsart: "Reise hjem", fraTid: "14:55", tilTid: "15:00", timer: 5 / 60 }),
      ],
    };
    const ark = fakturaArk(byggFakturaPoster(ola), t, false, true, true);
    const i = ark.overskrift.indexOf("timer.eksport.kolTimer");
    expect(ark.rader.filter((r) => !r.sum).map((r) => r.celler[i])).toEqual([7.5]);
    expect(ark.rader.filter((r) => r.sum).map((r) => r.celler[i])).toEqual([7.5]);
  });
});

// @vitest-environment jsdom
/**
 * B127/B128 Fakturagrunnlag «Poster», PDF. Kenneths føring: «vi kan benytte to rader for mannskap og maskin ->
 * men vi kan ikke benytte to skillelinjer, og vi kan ikke benytte dato på de to linjene».
 */
import { describe, it, expect } from "vitest";
import { byggFakturagrunnlagHtml, type FakturaPdfData, type FakturaPdfTekster } from "./fakturagrunnlag";

const T: FakturaPdfTekster = {
  dokumentTittel: "Fakturagrunnlag", periode: "Periode", prosjekt: "Prosjekt", alle: "Alle",
  detteFaktureres: "Dette faktureres", jobber: "Jobber", kategori: "Kategori", mengde: "Mengde",
  katLonnsart: "Lønnsart", katMaskin: "Maskin", katTillegg: "Tillegg", katUtlegg: "Utlegg",
  enhetTimer: "t", enhetKr: "kr", kolDato: "Dato", kolAnsatt: "Ansatt", kolUnderprosjekt: "Underprosjekt",
  kolAktivitetMaskin: "Mannskap / maskin", kolFraTil: "Fra–til", kolMaskintimer: "Maskintimer",
  kolUtlegg: "Utlegg", kolBeskrivelse: "Beskrivelse", sum: "Sum", arbeider: "Arbeider {n}",
};

const post = (over: Partial<FakturaPdfData["prosjekter"][number]["poster"][number]> = {}) => ({
  dato: "2026-12-04", ansattNavn: "Kenneth Myrhaug", ansattNummer: 1, underprosjekt: null, aktivitet: "Graving",
  fraTid: "07:00", tilTid: "17:00", timer: { Timelønn: 7.5, "Overtid 50 %": 2 }, tillegg: { Overtidsmat: 1 },
  utlegg: null, beskrivelse: null, maskiner: [{ navn: "Volvo EC220E", timer: 8 }], ...over,
});
const data = (over: Partial<FakturaPdfData> = {}): FakturaPdfData => ({
  firmanavn: "SITEDOC MYRHAUG", fra: "2026-11-30", til: "2026-12-30", prosjektFilter: null, topptekstLinjer: [],
  ansattSomNummer: false, lonnsarter: ["Timelønn", "Overtid 50 %"], tillegg: ["Overtidsmat"], harUtlegg: false, harMaskin: true,
  detteFaktureres: {
    lonnsarter: [{ navn: "Timelønn", timer: 15 }, { navn: "Overtid 50 %", timer: 4 }],
    maskiner: [{ navn: "Volvo EC220E", timer: 14.5 }],
    tillegg: [{ navn: "Overtidsmat", antall: 2 }],
    utlegg: null,
  },
  prosjekter: [{
    prosjekt: "Sitedoc Boligfelt B12",
    poster: [post(), post({ dato: "2026-12-08", maskiner: [{ navn: "Volvo EC220E", timer: 6.5 }] })],
    sum: { timer: { Timelønn: 15, "Overtid 50 %": 4 }, maskintimer: 14.5, tillegg: { Overtidsmat: 2 }, utlegg: 0 },
  }],
  totalt: { timer: { Timelønn: 15, "Overtid 50 %": 4 }, maskintimer: 14.5, tillegg: { Overtidsmat: 2 }, utlegg: 0 },
  ...over,
});

const doc = (html: string) => new DOMParser().parseFromString(html, "text/html");
const celler = (tr: Element) => Array.from(tr.querySelectorAll("td")).map((c) => c.textContent ?? "");

describe("Fakturagrunnlag «Poster» — PDF", () => {
  it("🔴 «Dette faktureres» står øverst med sum pr. lønnsart, maskin og tillegg", () => {
    const d = doc(byggFakturagrunnlagHtml(data(), T));
    expect(Array.from(d.querySelectorAll("h2")).map((h) => h.textContent)).toEqual(["Dette faktureres", "Jobber"]);
    const rader = Array.from(d.querySelectorAll("table.oversikt tbody tr")).map(celler);
    expect(rader).toEqual([
      ["Lønnsart", "Timelønn", "15,00 t"],
      ["Lønnsart", "Overtid 50 %", "4,00 t"],
      ["Maskin", "Volvo EC220E", "14,50 t"],
      ["Tillegg", "Overtidsmat", "2,00"],
    ]);
  });

  it("🔴 én post = én tbody; maskinen er underlinje uten dato og ansatt", () => {
    const d = doc(byggFakturagrunnlagHtml(data(), T));
    const poster = Array.from(d.querySelectorAll("tbody.post"));
    expect(poster).toHaveLength(2);
    const [mannskap, maskin] = Array.from(poster[0]!.querySelectorAll("tr"));
    expect(celler(mannskap!)).toEqual(["2026-12-04", "Kenneth Myrhaug", "Graving", "07:00–17:00", "7,50", "2,00", "", "1,00"]);
    expect(celler(maskin!)).toEqual(["", "", "Volvo EC220E", "", "", "", "8,00", ""]);
    expect(maskin!.getAttribute("data-linje")).toBe("maskin");
  });

  it("🔴 fraTil: false (bryteren i «Velg parameter», Kenneth 2026-12-16) tar «Fra–til» bort fra hode, post og underlinje", () => {
    const d = doc(byggFakturagrunnlagHtml(data({ fraTil: false }), T));
    expect(Array.from(d.querySelectorAll("table:not(.oversikt) thead th")).map((h) => h.textContent)).not.toContain("Fra–til");
    const [mannskap, maskin] = Array.from(d.querySelectorAll("tbody.post")[0]!.querySelectorAll("tr"));
    expect(celler(mannskap!)).toEqual(["2026-12-04", "Kenneth Myrhaug", "Graving", "7,50", "2,00", "", "1,00"]);
    expect(celler(maskin!)).toEqual(["", "", "Volvo EC220E", "", "", "8,00", ""]);
    const sub = d.querySelector("tr.sub")!;
    expect(sub.querySelector("td")!.getAttribute("colspan")).toBe("3");
  });

  it("🔴 skillelinja står under posten, ikke mellom mannskap og maskin", () => {
    const html = byggFakturagrunnlagHtml(data(), T);
    expect(html).toContain("tbody.post tr:last-child td { border-bottom: 1px solid #d1d5db; }");
    // Ingen generell kant på hver celle (den ga to skillelinjer i dagens fakturagrunnlag).
    expect(html).not.toMatch(/(^|\n)td \{[^}]*border-bottom/);
  });

  it("🔴 sum pr. prosjekt i hver kolonne", () => {
    const d = doc(byggFakturagrunnlagHtml(data(), T));
    const sum = d.querySelector("tr.sub")!;
    expect(celler(sum)).toEqual(["Sum Sitedoc Boligfelt B12", "15,00", "4,00", "14,50", "2,00"]);
  });

  it("🔴 B128: med «Arbeider 1, 2 …» står nummeret, aldri navnet", () => {
    const html = byggFakturagrunnlagHtml(data({ ansattSomNummer: true }), T);
    expect(html).toContain("Arbeider 1");
    expect(html).not.toContain("Kenneth Myrhaug");
  });

  it("bare kolonner som finnes i perioden: uten maskin og tillegg ingen slike kolonner", () => {
    const d = doc(byggFakturagrunnlagHtml(data({ harMaskin: false, tillegg: [] }), T));
    const head = Array.from(d.querySelectorAll("thead th")).map((h) => h.textContent);
    expect(head).not.toContain("Maskintimer");
    expect(head).not.toContain("Overtidsmat");
  });
});

describe("Fakturagrunnlag «Poster» — tomme summer", () => {
  it("🔴 et prosjekt uten utlegg viser tom celle, ikke 0,00, når perioden har utlegg", () => {
    const d = doc(byggFakturagrunnlagHtml(data({ harUtlegg: true }), T));
    const sum = celler(d.querySelector("tr.sub")!);
    expect(sum[sum.length - 1]).toBe("");
  });
});

describe("POST 2026-12-17 (7) C: «Timer» på jobblinjen", () => {
  it("🔴 timerSum + kolTimer: «Timer» rett etter lønnsartene, før Maskintimer; posten 9,50, maskinlinjen tom, sum 19,00", () => {
    const d = doc(byggFakturagrunnlagHtml(data({ timerSum: true }), { ...T, kolTimer: "Timer" }));
    const hode = Array.from(d.querySelectorAll("table:not(.oversikt) thead th")).map((h) => h.textContent);
    expect(hode.slice(hode.indexOf("Overtid 50 %") + 1, hode.indexOf("Overtid 50 %") + 3)).toEqual(["Timer", "Maskintimer"]);
    const [mannskap, maskin] = Array.from(d.querySelectorAll("tbody.post")[0]!.querySelectorAll("tr"));
    expect(celler(mannskap!)).toEqual(["2026-12-04", "Kenneth Myrhaug", "Graving", "07:00–17:00", "7,50", "2,00", "9,50", "", "1,00"]);
    expect(celler(maskin!)).toEqual(["", "", "Volvo EC220E", "", "", "", "", "8,00", ""]);
    const sub = d.querySelector("tr.sub")!;
    expect(sub.querySelector("td")!.getAttribute("colspan")).toBe("4");
    expect(celler(sub)).toContain("19,00");
  });

  it("🔴 uten timerSum (eller eldre klient uten kolTimer): ingen «Timer»-kolonne", () => {
    for (const html of [byggFakturagrunnlagHtml(data(), { ...T, kolTimer: "Timer" }), byggFakturagrunnlagHtml(data({ timerSum: true }), T)]) {
      expect(Array.from(doc(html).querySelectorAll("table:not(.oversikt) thead th")).map((h) => h.textContent)).not.toContain("Timer");
    }
  });
});

describe("RETUR 2026-12-17 (9): «Timer» bruker timerTotal (uavrundet sum), ikke summen av avrundede lønnsarter", () => {
  it("🔴 lønnsarter 0,08 + 0,08 + 7,33 med timerTotal 7,5 gir 7,50 på posten og i summen", () => {
    const timer = { "Reise ut": 0.08, Timelønn: 7.33, "Reise hjem": 0.08 };
    const d = doc(byggFakturagrunnlagHtml(data({
      timerSum: true, harMaskin: false, tillegg: [], lonnsarter: ["Reise ut", "Timelønn", "Reise hjem"],
      prosjekter: [{
        prosjekt: "P", poster: [post({ timer, timerTotal: 7.5, tillegg: {}, maskiner: [] })],
        sum: { timer, timerTotal: 7.5, maskintimer: 0, tillegg: {}, utlegg: 0 },
      }],
    }), { ...T, kolTimer: "Timer" }));
    const mannskap = d.querySelectorAll("tbody.post")[0]!.querySelector("tr")!;
    expect(celler(mannskap)).toContain("7,50");
    expect(celler(mannskap)).not.toContain("7,49");
    expect(celler(d.querySelector("tr.sub")!)).toContain("7,50");
  });
});

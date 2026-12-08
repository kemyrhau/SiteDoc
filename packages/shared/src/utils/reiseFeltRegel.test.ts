import { describe, it, expect } from "vitest";
import { reiseFeltEndret, fastEndeFor, Q1_ALLE_TRE, type ReiseFeltTilstand } from "./reiseFeltRegel";

// Kenneth 2026-12-08 (TILLEGG — feltregelen): feltet arbeideren ikke har rørt, regnes fra de to
// andre. Start endret → Slutt = Start + kjøretid. Slutt endret → Start = Slutt − kjøretid. Begge
// endret → ingenting regnes. Start satt, så kjøretid → Slutt regnes. Slutt satt, så kjøretid →
// Start regnes.
const grunn: ReiseFeltTilstand = {
  rekke: [],
  start: "07:00",
  slutt: "07:04",
  antallMin: null,
  kjoretidMin: 4,
  fastEnde: "start",
};

describe("reiseFeltEndret — Kenneths fem tilfeller", () => {
  it("1. Start endret → Slutt = Start + kjøretid", () => {
    const r = reiseFeltEndret(grunn, { felt: "start", verdi: "06:30" });
    expect(r).toMatchObject({ start: "06:30", slutt: "06:34", rekke: ["start"] });
  });

  it("2. Slutt endret → Start = Slutt − kjøretid", () => {
    const r = reiseFeltEndret(grunn, { felt: "slutt", verdi: "08:00" });
    expect(r).toMatchObject({ start: "07:56", slutt: "08:00", rekke: ["slutt"] });
  });

  it("3. begge endret → ingenting regnes", () => {
    const a = reiseFeltEndret(grunn, { felt: "start", verdi: "06:30" });
    const b = reiseFeltEndret(a, { felt: "slutt", verdi: "07:00" });
    expect(b).toMatchObject({ start: "06:30", slutt: "07:00", rekke: ["start", "slutt"] });
    const c = reiseFeltEndret(b, { felt: "start", verdi: "06:40" });
    expect(c).toMatchObject({ start: "06:40", slutt: "07:00" });
  });

  it("4. Start satt, så kjøretid → Slutt regnes", () => {
    const a = reiseFeltEndret(grunn, { felt: "start", verdi: "06:30" });
    const b = reiseFeltEndret(a, { felt: "antall", verdi: 20 });
    expect(b).toMatchObject({ start: "06:30", slutt: "06:50", antallMin: 20, rekke: ["start", "antall"] });
  });

  it("5. Slutt satt, så kjøretid → Start regnes", () => {
    const a = reiseFeltEndret(grunn, { felt: "slutt", verdi: "08:00" });
    const b = reiseFeltEndret(a, { felt: "antall", verdi: 20 });
    expect(b).toMatchObject({ start: "07:40", slutt: "08:00", rekke: ["slutt", "antall"] });
  });
});

describe("reiseFeltEndret — følgetilfeller", () => {
  it("kjøretid først, så Start → Slutt = Start + skrevet kjøretid", () => {
    const a = reiseFeltEndret(grunn, { felt: "antall", verdi: 10 });
    const b = reiseFeltEndret(a, { felt: "start", verdi: "06:00" });
    expect(b).toMatchObject({ start: "06:00", slutt: "06:10" });
  });

  it("bare kjøretid: enden reisen henger på står (fastEnde)", () => {
    expect(reiseFeltEndret(grunn, { felt: "antall", verdi: 10 })).toMatchObject({ start: "07:00", slutt: "07:10" });
    expect(
      reiseFeltEndret({ ...grunn, start: "06:56", slutt: "07:00", fastEnde: "slutt" }, { felt: "antall", verdi: 10 }),
    ).toMatchObject({ start: "06:50", slutt: "07:00" });
  });

  it("uten kjøretid regnes ingenting av ett felt", () => {
    const r = reiseFeltEndret({ ...grunn, kjoretidMin: null, slutt: null }, { felt: "start", verdi: "06:30" });
    expect(r).toMatchObject({ start: "06:30", slutt: null });
  });

  it("klokka går rundt midnatt", () => {
    expect(reiseFeltEndret(grunn, { felt: "start", verdi: "23:58" })).toMatchObject({ slutt: "00:02" });
  });

  it("tømt felt teller ikke som rørt", () => {
    const a = reiseFeltEndret(grunn, { felt: "start", verdi: "06:30" });
    const b = reiseFeltEndret(a, { felt: "start", verdi: null });
    expect(b.rekke).toEqual([]);
  });

  it(`alle tre rørt (Q1, standard «${Q1_ALLE_TRE}»): de to sist rettede står`, () => {
    const a = reiseFeltEndret(grunn, { felt: "start", verdi: "06:30" });
    const b = reiseFeltEndret(a, { felt: "slutt", verdi: "07:00" });
    const c = reiseFeltEndret(b, { felt: "antall", verdi: 10 });
    // Start er eldst → regnes: Slutt 07:00 − 10 min.
    expect(c).toMatchObject({ start: "06:50", slutt: "07:00", rekke: ["start", "slutt", "antall"] });
  });
});

// Q1 (Kenneth 2026-12-08, «Ja»): «Den klokka arbeideren rettet sist, står, og den andre regnes ut.
// Eksempel: Start 07:00, så Slutt 07:10, så Antall 0,25 t: Slutt står 07:10, Start blir 06:55.»
describe("Q1 — Kenneths eksempel", () => {
  it("Start 07:00, så Slutt 07:10, så Antall 0,25 t → Slutt står 07:10, Start blir 06:55", () => {
    let s = reiseFeltEndret(grunn, { felt: "start", verdi: "07:00" });
    s = reiseFeltEndret(s, { felt: "slutt", verdi: "07:10" });
    s = reiseFeltEndret(s, { felt: "antall", verdi: 15 });
    expect(s.slutt).toBe("07:10");
    expect(s.start).toBe("06:55");
  });

  it("speilet: Slutt 07:10, så Start 07:00, så Antall 0,25 t → Start står 07:00, Slutt blir 07:15", () => {
    let s = reiseFeltEndret(grunn, { felt: "slutt", verdi: "07:10" });
    s = reiseFeltEndret(s, { felt: "start", verdi: "07:00" });
    s = reiseFeltEndret(s, { felt: "antall", verdi: 15 });
    expect(s.start).toBe("07:00");
    expect(s.slutt).toBe("07:15");
  });

  it("negativkontroll: «startOgSluttStar» ville latt begge klokkene stå (07:00–07:10)", () => {
    let s = reiseFeltEndret(grunn, { felt: "start", verdi: "07:00" }, "startOgSluttStar");
    s = reiseFeltEndret(s, { felt: "slutt", verdi: "07:10" }, "startOgSluttStar");
    s = reiseFeltEndret(s, { felt: "antall", verdi: 15 }, "startOgSluttStar");
    expect(s.start).toBe("07:00");
    expect(s.slutt).toBe("07:10");
  });
});

// RETUR 2026-12-08 — Kenneth: «hvis også sluttiden endres av arbeidstaker, da regner vi ikke ut …
// dersom arbeidstaker da skriver i starttidsfeltet også, da endrer vi ikke sluttiden med ferdig
// utregnet tid». Begge klokkene rettet → begge står, uansett Antall imellom.
describe("begge klokkene rettet, Antall imellom", () => {
  it("Start 07:00 → Antall 0,25 t → Slutt 07:30 gir 07:00–07:30", () => {
    let s = reiseFeltEndret(grunn, { felt: "start", verdi: "07:00" });
    s = reiseFeltEndret(s, { felt: "antall", verdi: 15 });
    expect(s.slutt).toBe("07:15");
    s = reiseFeltEndret(s, { felt: "slutt", verdi: "07:30" });
    expect(s.start).toBe("07:00");
    expect(s.slutt).toBe("07:30");
  });

  it("speilet: Slutt 15:00 → Antall 0,25 t → Start 14:30 gir 14:30–15:00", () => {
    let s = reiseFeltEndret(grunn, { felt: "slutt", verdi: "15:00" });
    s = reiseFeltEndret(s, { felt: "antall", verdi: 15 });
    expect(s.start).toBe("14:45");
    s = reiseFeltEndret(s, { felt: "start", verdi: "14:30" });
    expect(s.start).toBe("14:30");
    expect(s.slutt).toBe("15:00");
  });

  it("negativkontroll: Antall skrevet sist gjelder Q1 fortsatt (Start 07:00 → Slutt 07:10 → 0,25 t gir 06:55–07:10)", () => {
    let s = reiseFeltEndret(grunn, { felt: "start", verdi: "07:00" });
    s = reiseFeltEndret(s, { felt: "slutt", verdi: "07:10" });
    s = reiseFeltEndret(s, { felt: "antall", verdi: 15 });
    expect([s.start, s.slutt]).toEqual(["06:55", "07:10"]);
  });
});

describe("fastEndeFor", () => {
  it("enden reisen henger på arbeidet med", () => {
    expect(fastEndeFor("tur", "forArbeid")).toBe("slutt");
    expect(fastEndeFor("retur", "etterArbeid")).toBe("start");
    expect(fastEndeFor("tur", "iRamme")).toBe("start");
    expect(fastEndeFor("retur", "iRamme")).toBe("slutt");
    expect(fastEndeFor("tur", undefined)).toBe("slutt");
  });
});

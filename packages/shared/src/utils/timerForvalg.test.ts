/**
 * S0 (Kenneth 2026-12-02 «B117. ja»): forvalgene flyttet fra web. Samme forventninger som webens
 * `lib/__tests__/registrerTimer.test.ts` og `lib/jobbSkjema.test.ts` (de står uendret og går
 * gjennom webens re-eksport).
 */
import { describe, expect, it } from "vitest";
import {
  byggeplassForRegistrering,
  gyldigRegistrerDato,
  nyJobbForslag,
  senesteTilTid,
  standardAktivitetId,
  standardRegistrerDato,
} from "./timerForvalg";

describe("standardAktivitetId", () => {
  it("Anleggsarbeid når aktiv, ellers første aktive, ellers første", () => {
    expect(standardAktivitetId([{ id: "a", navn: "X", aktiv: true }, { id: "b", navn: "Anleggsarbeid", aktiv: true }])).toBe("b");
    expect(standardAktivitetId([{ id: "a", navn: "X", aktiv: false }, { id: "b", navn: "Anleggsarbeid", aktiv: false }, { id: "c", navn: "Y", aktiv: true }])).toBe("c");
    expect(standardAktivitetId([{ id: "a", navn: "X", aktiv: false }])).toBe("a");
    expect(standardAktivitetId([])).toBeNull();
    expect(standardAktivitetId(undefined)).toBeNull();
  });
});

describe("byggeplassForRegistrering", () => {
  const byggeplasser = [{ id: "b1", projectId: "p1" }, { id: "b2", projectId: "p2" }];
  it("byggeplassen fra toppen følger med når den hører til prosjektet", () => {
    expect(byggeplassForRegistrering({ toppbarByggeplassId: "b1", projectId: "p1", byggeplasser })).toBe("b1");
  });
  it("annet prosjekts byggeplass, ukjent byggeplass eller uten prosjekt: null", () => {
    expect(byggeplassForRegistrering({ toppbarByggeplassId: "b2", projectId: "p1", byggeplasser })).toBeNull();
    expect(byggeplassForRegistrering({ toppbarByggeplassId: "bx", projectId: "p1", byggeplasser })).toBeNull();
    expect(byggeplassForRegistrering({ toppbarByggeplassId: "b1", projectId: null, byggeplasser })).toBeNull();
    expect(byggeplassForRegistrering({ toppbarByggeplassId: null, projectId: "p1", byggeplasser })).toBeNull();
  });
});

describe("standardRegistrerDato", () => {
  const naa = new Date(2026, 10, 25, 12); // onsdag 25.11.2026
  it("uten uke eller dato: i dag", () => {
    expect(standardRegistrerDato({ naa })).toBe("2026-11-25");
  });
  it("denne uka: i dag; tidligere uke: ukas mandag; fremtidig uke: i dag", () => {
    expect(standardRegistrerDato({ naa, ukeStart: new Date(2026, 10, 23) })).toBe("2026-11-25");
    expect(standardRegistrerDato({ naa, ukeStart: new Date(2026, 10, 16) })).toBe("2026-11-16");
    expect(standardRegistrerDato({ naa, ukeStart: new Date(2026, 10, 30) })).toBe("2026-11-25");
  });
  it("valgt enkeltdato vinner, men ikke etter i dag", () => {
    expect(standardRegistrerDato({ naa, valgtDato: "2026-11-20" })).toBe("2026-11-20");
    expect(standardRegistrerDato({ naa, valgtDato: "2026-12-01" })).toBe("2026-11-25");
  });
  it("lokal dato, ikke UTC: like etter midnatt er det fortsatt i dag", () => {
    expect(standardRegistrerDato({ naa: new Date(2026, 10, 25, 0, 30) })).toBe("2026-11-25");
  });
});

describe("gyldigRegistrerDato", () => {
  const naa = new Date(2026, 10, 25, 12);
  it("i dag og tidligere er gyldig; i morgen, tomt og ugyldig er ikke", () => {
    expect(gyldigRegistrerDato("2026-11-25", naa)).toBe(true);
    expect(gyldigRegistrerDato("2026-11-24", naa)).toBe(true);
    expect(gyldigRegistrerDato("2026-11-26", naa)).toBe(false);
    expect(gyldigRegistrerDato("", naa)).toBe(false);
    expect(gyldigRegistrerDato("2026-02-30", naa)).toBe(false);
  });
});

describe("nyJobbForslag", () => {
  it("ny dag: firmaets tider, merket «firma»", () => {
    expect(nyJobbForslag({ sisteTil: null, firmaStart: "07:00", firmaSlutt: "15:00", firmaPauseMin: 30 })).toEqual({
      fraTid: "07:00", tilTid: "15:00", pauseMin: 30, kilde: "firma",
    });
  });
  it("neste jobb: Fra = forrige slutt; Til = firmaets slutt bare når den er senere", () => {
    expect(nyJobbForslag({ sisteTil: "12:00", firmaStart: "07:00", firmaSlutt: "15:00", firmaPauseMin: 30 })).toEqual({
      fraTid: "12:00", tilTid: "15:00", pauseMin: 0, kilde: "forrige",
    });
    expect(nyJobbForslag({ sisteTil: "15:00", firmaStart: "07:00", firmaSlutt: "15:00", firmaPauseMin: 30 }).tilTid).toBe("");
    expect(nyJobbForslag({ sisteTil: "16:00", firmaStart: "07:00", firmaSlutt: "15:00", firmaPauseMin: 30 }).tilTid).toBe("");
  });
});

describe("senesteTilTid", () => {
  it("seneste til over hele dagen, null uten tider", () => {
    expect(senesteTilTid([{ tilTid: "15:00" }, { tilTid: null }, { tilTid: "16:30" }, { tilTid: "09:00" }])).toBe("16:30");
    expect(senesteTilTid([{ tilTid: null }])).toBeNull();
  });
  it("O19 pkt 23: del 1 av en reise delt ved midnatt (24:00) hoppes over; vanlig retur til 24:00 teller", () => {
    expect(
      senesteTilTid([{ tilTid: "15:00" }, { tilTid: "24:00", reiseRegel: { midnatt: { delId: "x", del: 1 } } }]),
    ).toBe("15:00");
    expect(senesteTilTid([{ tilTid: "15:00" }, { tilTid: "24:00", reiseRegel: { kategori: "reisetid" } }])).toBe("24:00");
  });
});

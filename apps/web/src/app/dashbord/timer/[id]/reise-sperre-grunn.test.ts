/**
 * VAKTTEST 2026-12-06 (Kenneth: «dersom vi har begrensede valg på et timekort, da må vi forklare hva
 * som mangler i utfyllingen for ulike kombinasjoner»): reisevinduets grå knapper har alltid en grunn —
 * også i tilstandene uten egen tekst (`forklaring` tom), og «Lagre oppmøtested».
 */
import { describe, expect, it } from "vitest";
import { oppmoteSperreGrunn, reiseRestGrunnNokkel, vistSperreGrunn } from "./ReiseKort";

const basis = { fraTid: "06:00", tilTid: "07:00", timer: 1, utenProsjektMidnatt: false, regelStatus: "klar" };

describe("VAKTTEST 2026-12-06 — reisevinduet: grå knapp uten egen tekst får restgrunnen", () => {
  it("Start og Slutt satt, 0 timer → «Slutt må være etter Start»", () => {
    expect(reiseRestGrunnNokkel({ ...basis, tilTid: "06:00", timer: 0 })).toBe("timer.sperre.reiseNullTimer");
  });
  it("reise uten prosjekt over midnatt → egen grunn", () => {
    expect(reiseRestGrunnNokkel({ ...basis, utenProsjektMidnatt: true })).toBe("timer.reiseKort.sperre.utenProsjektMidnatt");
  });
  it("reiseregelen feilet / laster → regelens grunn", () => {
    expect(reiseRestGrunnNokkel({ ...basis, regelStatus: "feilet" })).toBe("sperret.reiseRegelFeilet");
    expect(reiseRestGrunnNokkel({ ...basis, regelStatus: "laster" })).toBe("sperret.reiseRegelLaster");
  });
  it("ellers → «Reisen er ikke regnet ut: velg hvor du reiser fra og til»", () => {
    expect(reiseRestGrunnNokkel(basis)).toBe("timer.sperre.reiseIkkeBeregnet");
    expect(reiseRestGrunnNokkel({ ...basis, fraTid: null, tilTid: null, timer: 0 })).toBe("timer.sperre.reiseIkkeBeregnet");
  });

  it("grå knapp uten spesifikk tekst viser restgrunnen", () => {
    expect(vistSperreGrunn("", true, "REST")).toBe("REST");
  });
  it("spesifikk tekst vinner over restgrunnen", () => {
    expect(vistSperreGrunn("timer.feil.sluttForStart", true, "REST")).toBe("timer.feil.sluttForStart");
  });
  it("negativkontroll: aktiv knapp → ingen grunn", () => {
    expect(vistSperreGrunn("", false, "REST")).toBe("");
  });
});

describe("VAKTTEST 2026-12-06 — «Lagre oppmøtested» grå forklarer seg", () => {
  const o = { kontorKall: true, kanLagre: false, lagrer: false, sperret: true, velgKontor: null, kontorSperreTekst: "KONTOR" };
  it("kontor ikke valgt → «Velg kontor»", () => {
    expect(oppmoteSperreGrunn({ ...o, velgKontor: "timer.reiseKort.sperre.velgKontor" })).toBe("timer.reiseKort.sperre.velgKontor");
  });
  it("ellers kontorets sperretekst", () => {
    expect(oppmoteSperreGrunn(o)).toBe("KONTOR");
  });
  it("negativkontroll: knappen kan lagres, lagrer, eller ingen kontorreise → ingen grunn", () => {
    expect(oppmoteSperreGrunn({ ...o, kanLagre: true })).toBeNull();
    expect(oppmoteSperreGrunn({ ...o, lagrer: true })).toBeNull();
    expect(oppmoteSperreGrunn({ ...o, kontorKall: false })).toBeNull();
    expect(oppmoteSperreGrunn({ ...o, sperret: false })).toBeNull();
  });
});

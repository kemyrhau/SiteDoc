import { describe, it, expect } from "vitest";
import { valideerSubdomainKombinasjon } from "./mal";

/**
 * Kontraktssak-runde 1: `valideerSubdomainKombinasjon` er ÉN eier for lovlige
 * (domain, subdomain, category)-kombinasjoner (LOVLIG_SUBDOMAIN, svar-notat § 3).
 * Neste leser møter regelen der den håndheves, ikke i en schema-kommentar som drifter.
 *
 * Godkjenning leveranse 1 (Kenneth 2026-12-19, godkjenning-modul-utredning.md § 6.3):
 * Kontraktssak er samlet under dokumenttypen Godkjenning. Undertypen «kontrakt» er ikke
 * lenger lovlig for nye maler eller endringer; migreringen `20261219120000_godkjenning_steg1`
 * gjør de gamle kontraktssak-malene til godkjenningsmaler. Avvisningene under (HMS, kvalitet)
 * står som før. Eksisterende HMS-regler (avvik/sja/ruh) er BEVART.
 */
describe("valideerSubdomainKombinasjon — kontrakt retirert + bevarte HMS-regler", () => {
  it("kontrakt + oppgave + domain=bygg → avvist (samlet under Godkjenning, § 6.3)", () => {
    expect(() => valideerSubdomainKombinasjon("bygg", "kontrakt", "oppgave")).toThrow(
      /ikke lovlig/i,
    );
  });

  it("kontrakt under domain=godkjenning → avvist (godkjenning har ingen undertyper)", () => {
    expect(() =>
      valideerSubdomainKombinasjon("godkjenning", "kontrakt", "godkjenning"),
    ).toThrow(/ikke lovlig/i);
  });

  it("kontrakt + sjekkliste → avvist", () => {
    expect(() => valideerSubdomainKombinasjon("bygg", "kontrakt", "sjekkliste")).toThrow(
      /ikke lovlig/i,
    );
  });

  it("kontrakt + category=hms → avvist med «kan ikke være HMS»", () => {
    expect(() => valideerSubdomainKombinasjon("bygg", "kontrakt", "hms")).toThrow(
      /kan ikke være HMS/i,
    );
  });

  it("kontrakt + domain=hms → avvist med «kan ikke være HMS» (uansett akse)", () => {
    expect(() => valideerSubdomainKombinasjon("hms", "kontrakt", "oppgave")).toThrow(
      /kan ikke være HMS/i,
    );
  });

  it("kontrakt under domain=kvalitet → avvist (ikke lovlig par)", () => {
    expect(() => valideerSubdomainKombinasjon("kvalitet", "kontrakt", "oppgave")).toThrow(
      /ikke lovlig/i,
    );
  });

  // Bevarte HMS-regler (eksisterende avvik/sja/ruh):
  it("avvik + oppgave + domain=hms → OK", () => {
    expect(() => valideerSubdomainKombinasjon("hms", "avvik", "hms")).not.toThrow();
    expect(() => valideerSubdomainKombinasjon("hms", "avvik", "oppgave")).not.toThrow();
  });

  it("sja + oppgave → avvist (SJA er sjekkliste-format)", () => {
    expect(() => valideerSubdomainKombinasjon("hms", "sja", "oppgave")).toThrow(
      /sjekkliste-format/i,
    );
  });

  // Godkjenningsmal: kategori og domene følges ad (§ 2.1).
  it("godkjenning: kategori og domene «godkjenning» → OK", () => {
    expect(() => valideerSubdomainKombinasjon("godkjenning", null, "godkjenning")).not.toThrow();
  });

  it("godkjenning: kategori godkjenning med domene bygg → avvist", () => {
    expect(() => valideerSubdomainKombinasjon("bygg", null, "godkjenning")).toThrow(
      /godkjenningsmal/i,
    );
  });

  it("godkjenning: domene godkjenning med kategori oppgave → avvist", () => {
    expect(() => valideerSubdomainKombinasjon("godkjenning", null, "oppgave")).toThrow(
      /godkjenningsmal/i,
    );
  });

  it("tomt subdomain → alltid OK (ingen krav)", () => {
    expect(() => valideerSubdomainKombinasjon("bygg", null, "oppgave")).not.toThrow();
    expect(() => valideerSubdomainKombinasjon("bygg", undefined, "sjekkliste")).not.toThrow();
  });
});

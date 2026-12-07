import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

/**
 * Funn 5 (Kenneth 2026-12-07; ORDRE «RETT HULLENE» pkt 5): en arbeidstid-reise ført på web bærer
 * `arbeidReiseRetning` (reisemerket). Telefonen har ikke feltet; når den pusher raden på nytt,
 * skrev `syncBatch` den med deleteMany + createMany uten feltet → merket ble null (datatap).
 * Utelatt felt = bevar serverens verdi.
 */

vi.mock("../../trpc/tilgangskontroll", () => ({
  verifiserProsjekterTilhørerFirma: vi.fn(),
  autoriserAdminForFirma: vi.fn(),
  verifiserProsjektmedlem: vi.fn(),
  hentBrukersOrg: vi.fn(),
  krevBrukersOrg: vi.fn(),
  resolverOrgForEgenTimeføring: vi.fn(),
  verifiserAnsattIFirma: vi.fn(),
  resolverOrgFraInput: vi.fn(),
}));
vi.mock("../../services/timer", () => ({ krevTimerAktivert: vi.fn(), hentEffektivArbeidstid: vi.fn() }));

import { arbeidReiseRetningVedSync } from "./dagsseddel";

const kilde = readFileSync(join(__dirname, "dagsseddel.ts"), "utf8");
const arbeidsreise = { erReise: false, reiseRetning: null, arbeidReiseRetning: "ut" };

describe("Funn 5 — syncBatch bevarer reisemerket telefonen ikke bærer", () => {
  it("lagret arbeidstid-reise som pushes som arbeid: merket står", () => {
    expect(arbeidReiseRetningVedSync(arbeidsreise, false)).toBe("ut");
    expect(arbeidReiseRetningVedSync({ ...arbeidsreise, arbeidReiseRetning: "retur" }, false)).toBe("retur");
  });

  it("raden blir reisetid: merket nulles (reise har aldri merket)", () => {
    expect(arbeidReiseRetningVedSync(arbeidsreise, true)).toBeNull();
  });

  it("ny rad (intet lagret) og vanlig arbeidsrad: null", () => {
    expect(arbeidReiseRetningVedSync(undefined, false)).toBeNull();
    expect(arbeidReiseRetningVedSync({ erReise: false, reiseRetning: null, arbeidReiseRetning: null }, false)).toBeNull();
  });

  it("🔴 createMany i syncBatch skriver feltet fra den lagrede raden (lest før payload-replace)", () => {
    const create = kilde.indexOf("await tx.sheetTimer.createMany({\n                data: skrivTimerListe.map");
    expect(create).toBeGreaterThan(-1);
    const blokk = kilde.slice(create, kilde.indexOf("kortId: rf.erReise", create));
    expect(blokk).toContain("arbeidReiseRetning: arbeidReiseRetningVedSync(lagretArbeidReise.get(t.id), rf.erReise)");
    const les = kilde.indexOf("const lagretArbeidReise = new Map(");
    const slett = kilde.indexOf("await tx.sheetTimer.deleteMany({\n                where: { sheetId: sedel.id, id: { in: skrivTimerListe.map");
    expect(les).toBeGreaterThan(-1);
    expect(slett).toBeGreaterThan(les);
  });
});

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

  // Reise under terskel (Kenneth 2026-12-08: «Telefonen får et nytt felt lokalt»): ny app sender merket.
  it("sendt merke vinner — ny rad fra telefonen får «ut»/«retur»", () => {
    expect(arbeidReiseRetningVedSync(undefined, false, "ut")).toBe("ut");
    expect(arbeidReiseRetningVedSync(undefined, false, "retur")).toBe("retur");
    expect(arbeidReiseRetningVedSync(arbeidsreise, false, "retur")).toBe("retur");
  });

  // RETUR V1 (Kontrollør 2026-12-08): rad hentet før OTA har tom lokal kolonne — sendt null er ikke en sletting.
  it("🔴 sendt null tar ikke bort lagret merke; ny rad med null → null", () => {
    expect(arbeidReiseRetningVedSync(arbeidsreise, false, null)).toBe("ut");
    expect(arbeidReiseRetningVedSync(undefined, false, null)).toBeNull();
  });

  it("negativkontroll: reise har aldri merket, selv om telefonen sender det; utelatt = lagret står", () => {
    expect(arbeidReiseRetningVedSync(undefined, true, "ut")).toBeNull();
    expect(arbeidReiseRetningVedSync(arbeidsreise, false, undefined)).toBe("ut");
  });

  // RETUR 2 steg 2 (simulator 2026-12-08): «lagret retur-reise byttet til Arbeidstid → er_reise=0, men
  // arbeid_reise_retning blir ikke satt (lokalt og server).» Sikkerhetsnett: uten lagret og sendt merke
  // gir arbeidsraden merket fra postens `reiseRetning`.
  it("🔴 arbeidsrad uten merke, men med reiseRetning → merket fra retningen", () => {
    expect(arbeidReiseRetningVedSync(undefined, false, null, "retur")).toBe("retur");
    expect(arbeidReiseRetningVedSync(undefined, false, undefined, "ut")).toBe("ut");
  });

  it("negativkontroll: reise får aldri merket; uten retning → null; sendt merke vinner", () => {
    expect(arbeidReiseRetningVedSync(undefined, true, null, "retur")).toBeNull();
    expect(arbeidReiseRetningVedSync(undefined, false, null, null)).toBeNull();
    expect(arbeidReiseRetningVedSync(undefined, false, "ut", "retur")).toBe("ut");
  });

  it("🔴 syncBatch sender postens reiseRetning til regelen", () => {
    expect(kilde).toContain("arbeidReiseRetningVedSync(lagretArbeidReise.get(t.id), rf.erReise, t.arbeidReiseRetning, rf.reiseRetning)");
  });

  it("🔴 syncBatch-skjemaet deklarerer feltet (ellers stripper Zod det)", () => {
    const start = kilde.indexOf("  syncBatch: protectedProcedure");
    const slutt = kilde.indexOf("kortId: z.string().uuid().nullable().optional(),", start);
    expect(kilde.slice(start, slutt)).toContain('arbeidReiseRetning: z.enum(["ut", "retur"]).nullable().optional(),');
  });

  it("ny rad (intet lagret) og vanlig arbeidsrad: null", () => {
    expect(arbeidReiseRetningVedSync(undefined, false)).toBeNull();
    expect(arbeidReiseRetningVedSync({ erReise: false, reiseRetning: null, arbeidReiseRetning: null }, false)).toBeNull();
  });

  it("🔴 createMany i syncBatch skriver feltet fra den lagrede raden (lest før payload-replace)", () => {
    const create = kilde.indexOf("await tx.sheetTimer.createMany({\n                data: skrivTimerListe.map");
    expect(create).toBeGreaterThan(-1);
    const blokk = kilde.slice(create, kilde.indexOf("kortId: rf.erReise", create));
    expect(blokk).toContain("arbeidReiseRetning: arbeidReiseRetningVedSync(lagretArbeidReise.get(t.id), rf.erReise, t.arbeidReiseRetning, rf.reiseRetning)");
    const les = kilde.indexOf("const lagretArbeidReise = new Map(");
    const slett = kilde.indexOf("await tx.sheetTimer.deleteMany({\n                where: { sheetId: sedel.id, id: { in: skrivTimerListe.map");
    expect(les).toBeGreaterThan(-1);
    expect(slett).toBeGreaterThan(les);
  });
});

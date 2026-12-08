import { describe, it, expect } from "vitest";
import { arbeidReiseRetningFor, erReiseMerket, lokalKantFlytt, merkeVedLagring } from "./reiseArbeidstid";

/**
 * Reise under terskel (Kenneth 2026-12-08): «Reisen blir en egen rad med merket «Reise», men føres som
 * arbeidstid» · «Reisen starter kl. 07:00: 07:00–07:04, arbeid 07:04–15:00. Sum 7,5 t, alt inne i
 * rammen.» · TILLEGG: hjemtur 14:56–15:00, «samme regel gjelder begge veier».
 */
const jobb = (over: Record<string, unknown> = {}) => ({
  id: "jobb",
  fraTid: "07:00",
  tilTid: "15:00",
  erReise: false,
  arbeidReiseRetning: null,
  kortId: "k1",
  attestertStatus: null,
  timer: 7.5,
  ...over,
});

describe("arbeidReiseRetningFor", () => {
  const arbeid = { erReise: false };
  it("arbeidstid: tur → «ut», retur → «retur», overføring etter sin retning", () => {
    expect(arbeidReiseRetningFor(arbeid, { type: "tur" })).toBe("ut");
    expect(arbeidReiseRetningFor(arbeid, { type: "retur" })).toBe("retur");
    expect(arbeidReiseRetningFor(arbeid, { type: "overforing", retning: "retur" })).toBe("retur");
    expect(arbeidReiseRetningFor(arbeid, { type: "kontor" })).toBe("ut");
  });
  it("negativkontroll: reisetid har aldri merket; uten spor heller ikke", () => {
    expect(arbeidReiseRetningFor({ erReise: true }, { type: "tur" })).toBeNull();
    expect(arbeidReiseRetningFor(null, { type: "tur" })).toBeNull();
  });
});

describe("erReiseMerket — raden vises med merket «Reise»", () => {
  it("reisetid og arbeidstid-reise vises som reise", () => {
    expect(erReiseMerket({ erReise: true, arbeidReiseRetning: null }, false)).toBe(true);
    expect(erReiseMerket({ erReise: false, arbeidReiseRetning: "ut" }, false)).toBe(true);
  });
  it("negativkontroll: vanlig arbeid vises ikke som reise", () => {
    expect(erReiseMerket({ erReise: false, arbeidReiseRetning: null }, false)).toBe(false);
  });
});

describe("lokalKantFlytt — jobbens kant flyttes inne i rammen", () => {
  it("tur 07:00–07:04 → jobben starter 07:04, timer 7,43 (sum 7,5 med reisen)", () => {
    const r = lokalKantFlytt({ reise: { fraTid: "07:00", tilTid: "07:04" }, retning: "ut", rader: [jobb()] });
    expect(r).toMatchObject({ kortId: "k1", flytt: { radId: "jobb", kant: "start", tid: "07:04", radTimer: 7.43 } });
  });
  it("retur 14:56–15:00 → jobben slutter 14:56", () => {
    const r = lokalKantFlytt({ reise: { fraTid: "14:56", tilTid: "15:00" }, retning: "retur", rader: [jobb()] });
    expect(r).toMatchObject({ flytt: { kant: "slutt", tid: "14:56" } });
  });
  it("dagskort uten kort-id: jobben finnes likevel (kortId null tilbake)", () => {
    const r = lokalKantFlytt({ reise: { fraTid: "07:00", tilTid: "07:04" }, retning: "ut", rader: [jobb({ kortId: null })] });
    expect(r).toMatchObject({ kortId: null, flytt: { tid: "07:04" } });
  });
  it("redigering: raden selv (utenRadId) og andre arbeidstid-reiser er ikke jobb", () => {
    const egen = jobb({ id: "reise", fraTid: "07:00", tilTid: "07:04", arbeidReiseRetning: "ut", timer: 0.07 });
    const r = lokalKantFlytt({
      reise: { fraTid: "07:00", tilTid: "07:06" },
      retning: "ut",
      rader: [egen, jobb({ fraTid: "07:04", timer: 7.43 })],
      utenRadId: "reise",
    });
    expect(r).toMatchObject({ flytt: { radId: "jobb", tid: "07:06" } });
  });
  // Kontrollør RETUR MB7 (2026-12-08): en merket reiserad (`arbeidReiseRetning` satt) er aldri jobb —
  // verken når kanten velges her eller i `finnKantFlytt` (flagget `arbeidReise`).
  it("🔴 MB7: merket rad tidligst på samme kort (06:50–07:00) er ikke jobbens kant → jobben flyttes til 07:05", () => {
    const merket = jobb({ id: "merket", fraTid: "06:50", tilTid: "07:00", arbeidReiseRetning: "ut", timer: 0.17 });
    const r = lokalKantFlytt({ reise: { fraTid: "07:00", tilTid: "07:05" }, retning: "ut", rader: [merket, jobb()] });
    expect(r).toMatchObject({ flytt: { radId: "jobb", kant: "start", tid: "07:05" } });
  });
  it("🔴 MB7: merket rad tidligst på eget kort velges ikke som kant → jobben på sitt kort flyttes", () => {
    const merket = jobb({ id: "merket", fraTid: "06:50", tilTid: "07:00", arbeidReiseRetning: "ut", kortId: "k2", timer: 0.17 });
    const r = lokalKantFlytt({ reise: { fraTid: "07:00", tilTid: "07:05" }, retning: "ut", rader: [merket, jobb()] });
    expect(r).toMatchObject({ kortId: "k1", flytt: { radId: "jobb", tid: "07:05" } });
  });
  it("MB7 negativkontroll: dag med bare en merket rad har ingen jobb → ingen flytt", () => {
    const merket = jobb({ id: "merket", fraTid: "07:00", tilTid: "15:00", arbeidReiseRetning: "ut" });
    expect(lokalKantFlytt({ reise: { fraTid: "07:00", tilTid: "07:05" }, retning: "ut", rader: [merket] })).toBeNull();
  });
  it("negativkontroll: reise før jobben (06:56–07:00) flytter ingenting; reisetid-rad er ikke jobb", () => {
    expect(lokalKantFlytt({ reise: { fraTid: "06:56", tilTid: "07:00" }, retning: "ut", rader: [jobb()] })).toBeNull();
    expect(
      lokalKantFlytt({ reise: { fraTid: "07:00", tilTid: "07:04" }, retning: "ut", rader: [jobb({ erReise: true })] }),
    ).toBeNull();
  });
});

// RETUR 2 steg 2 (simulator 2026-12-08): «lagret retur-reise byttet til Arbeidstid → er_reise=0, men
// arbeid_reise_retning blir ikke satt (lokalt og server). Merket må settes fra reise_retning ved bytte.»
describe("merkeVedLagring — lagret reise byttet til Arbeidstid bærer merket", () => {
  const arbeid = { erReise: false };
  const reisetid = { erReise: true };

  it("🔴 lagret reisetid «retur» → arbeidstid uten merke fra vinduet: «retur»", () => {
    expect(merkeVedLagring({ reiseSpor: arbeid, arbeidReiseRetning: null }, { erReise: true, reiseRetning: "retur" })).toBe("retur");
  });

  it("🔴 lagret reisetid «ut» (eller uten retning) → «ut»", () => {
    expect(merkeVedLagring({ reiseSpor: arbeid, arbeidReiseRetning: null }, { erReise: true, reiseRetning: "ut" })).toBe("ut");
    expect(merkeVedLagring({ reiseSpor: arbeid, arbeidReiseRetning: null }, { erReise: true, reiseRetning: null })).toBe("ut");
  });

  it("🔴 lagret arbeidstid-reise beholder merket", () => {
    expect(merkeVedLagring({ reiseSpor: arbeid, arbeidReiseRetning: null }, { erReise: false, arbeidReiseRetning: "retur" })).toBe("retur");
  });

  it("vinduets merke vinner", () => {
    expect(merkeVedLagring({ reiseSpor: arbeid, arbeidReiseRetning: "ut" }, { erReise: true, reiseRetning: "retur" })).toBe("ut");
  });

  it("negativkontroll: reisetid har aldri merket; uten spor/ny rad uten merke → null", () => {
    expect(merkeVedLagring({ reiseSpor: reisetid, arbeidReiseRetning: null }, { erReise: true, reiseRetning: "retur" })).toBeNull();
    expect(merkeVedLagring({ reiseSpor: null, arbeidReiseRetning: null }, { erReise: true, reiseRetning: "retur" })).toBeNull();
    expect(merkeVedLagring({ reiseSpor: arbeid, arbeidReiseRetning: null }, null)).toBeNull();
    expect(merkeVedLagring({ reiseSpor: arbeid, arbeidReiseRetning: null }, { erReise: false, arbeidReiseRetning: null })).toBeNull();
  });
});

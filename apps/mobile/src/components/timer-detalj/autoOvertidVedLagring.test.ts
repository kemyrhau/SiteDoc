import { describe, it, expect } from "vitest";
import { autoOvertidVedLagring } from "./autoOvertidVedLagring";

// Kenneth 2026-11-28 «1 del altid, men la arbeideren bytte overtid til normert timelønn».
// Dagskortet (autoOvertid på): den delte overtidsraden 15:00–15:30 åpnes og byttes til
// Timelønn på uendret tid → ingen ny deling. Negativkontroll X2 (lagret rad overses → deler
// alltid) gjør første test rød; vakten i overtid-dagskort-vakt låser at TimerSeksjon sender raden.

const FORSLAG = { overTimer: 0.5 };
const DELT_OVERTIDSRAD = { fraTid: "15:00", tilTid: "15:30", pauseMin: 0 };

describe("autoOvertidVedLagring — dagskortets deling ved «Lagre»", () => {
  it("artsbytte på eksisterende delt rad med uendret tid: null (én rad, ingen deling)", () => {
    expect(
      autoOvertidVedLagring(true, FORSLAG, DELT_OVERTIDSRAD, { fraTid: "15:00", tilTid: "15:30", pauseMin: 0 }),
    ).toBeNull();
  });
  it("eksisterende rad med endret Til: forslaget sendes (deles)", () => {
    expect(
      autoOvertidVedLagring(true, FORSLAG, DELT_OVERTIDSRAD, { fraTid: "15:00", tilTid: "16:00", pauseMin: 0 }),
    ).toBe(FORSLAG);
  });
  it("ny rad (ingen lagret): forslaget sendes", () => {
    expect(autoOvertidVedLagring(true, FORSLAG, undefined, { fraTid: "13:30", tilTid: "15:30", pauseMin: 0 })).toBe(
      FORSLAG,
    );
  });
  it("prosjektkortet (autoOvertid av) eller intet forslag: null", () => {
    expect(autoOvertidVedLagring(false, FORSLAG, undefined, { fraTid: "13:30", tilTid: "15:30", pauseMin: 0 })).toBeNull();
    expect(autoOvertidVedLagring(true, null, undefined, { fraTid: "13:30", tilTid: "15:30", pauseMin: 0 })).toBeNull();
  });
  it("lagret rad uten pause-felt (null) mot pause 0: regnes som uendret", () => {
    expect(
      autoOvertidVedLagring(true, FORSLAG, { fraTid: "15:00", tilTid: "15:30", pauseMin: null }, {
        fraTid: "15:00",
        tilTid: "15:30",
        pauseMin: 0,
      }),
    ).toBeNull();
  });
});

// F5 (ORDRE F1–F6 MOBIL, 2026-12-04): «mangler overtidsart» i timeradvinduet, som web.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { vurderOvertidSplitt } from "@sitedoc/shared";
import { radensOvertid } from "./autoOvertidVedLagring";

describe("F5 radensOvertid", () => {
  const TIMELONN = { id: "timelonn", overtidsnivaa: null, aktiv: true, type: "ordinaer", rekkefolge: 1 };
  const OT50 = { id: "ot50", overtidsnivaa: 50, aktiv: true, type: "ordinaer", rekkefolge: 2 };
  const rad = { id: "ny", fraTid: "07:00", tilTid: "17:00", pauseMin: 0, erReise: false, overtidsnivaa: null };
  const vurder = (arter: typeof TIMELONN[] | (typeof TIMELONN | typeof OT50)[]) =>
    vurderOvertidSplitt([rad], 7.5, arter, { pauseFra: "11:00" });

  it("over normen uten overtidsart → nivået, ingen forslag", () => {
    expect(radensOvertid(vurder([TIMELONN]), "ny")).toEqual({ forslag: null, manglerNivaa: 50 });
  });
  it("negativkontroll: med overtidsart → forslaget, ikke mangler", () => {
    const r = radensOvertid(vurder([TIMELONN, OT50]), "ny");
    expect(r.forslag?.overtidLonnsart.id).toBe("ot50");
    expect(r.manglerNivaa).toBeNull();
  });
  it("en annen rad som mangler art gjelder ikke denne", () => {
    expect(radensOvertid(vurder([TIMELONN]), "annen")).toEqual({ forslag: null, manglerNivaa: null });
  });
  it("kildevakt: vinduet viser webens nøkkel", () => {
    const s = readFileSync(join(__dirname, "TimerSeksjon.tsx"), "utf8");
    expect(s).toMatch(/overtidManglerNivaa != null && \([\s\S]{0,200}timer\.overtidForslag\.manglerArt/);
  });
});

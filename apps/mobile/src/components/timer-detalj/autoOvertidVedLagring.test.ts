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

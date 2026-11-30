import { describe, it, expect } from "vitest";
import { tidEndretForOvertid } from "./overtidForslag";

// Kenneth 2026-11-28 «A, del automatisk»: raddialogen (web + mobil, begge modi) deler raden i
// normaltid + overtid ved lagring når tiden er ny eller endret. Lønnsartbytte på uendret tid står.
describe("VAKTTEST 2026-11-29 (Kenneth: Godkjent steg 1–4 i testpanelet, runde 13) — tidEndretForOvertid — når «Lagre» deler raden", () => {
  const rad = { fraTid: "15:00", tilTid: "17:00", pauseMin: 0 };

  it("ny rad deles alltid", () => {
    expect(tidEndretForOvertid(null, rad)).toBe(true);
  });
  it("uendret tid (bare lønnsart byttet) deles ikke", () => {
    expect(tidEndretForOvertid(rad, { ...rad })).toBe(false);
  });
  it("endret Fra eller Til deles", () => {
    expect(tidEndretForOvertid(rad, { ...rad, fraTid: "14:30" })).toBe(true);
    expect(tidEndretForOvertid(rad, { ...rad, tilTid: "18:00" })).toBe(true);
  });
  it("pause slått av/på deles; samme pause med annen lengde regnes som uendret (som før)", () => {
    expect(tidEndretForOvertid(rad, { ...rad, pauseMin: 30 })).toBe(true);
    expect(tidEndretForOvertid({ ...rad, pauseMin: 30 }, { ...rad, pauseMin: 15 })).toBe(false);
  });
  it("tom tid lagret som null er lik tom streng", () => {
    expect(tidEndretForOvertid({ fraTid: null, tilTid: null, pauseMin: 0 }, { fraTid: "", tilTid: "", pauseMin: 0 })).toBe(false);
  });
});

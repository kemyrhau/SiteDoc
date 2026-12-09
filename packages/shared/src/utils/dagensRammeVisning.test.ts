import { describe, it, expect } from "vitest";
import { dagensRammeVisning } from "./pauseBeregning";

// Kenneth 2026-12-07: «Reisen starter kl. 07:00: 07:00–07:04, arbeid 07:04–15:00. Sum 7,5 t,
// alt inne i rammen.» Mobil følger webens `rammeVisning` (2026-12-08).
const LAGRET = { fra: "07:05", til: "15:00" };

describe("dagensRammeVisning — rammen tar med reise under terskel", () => {
  it("🔴 tur som arbeidstid 07:00–07:05 + arbeid 07:05–15:00 → 07:00–15:00, ikke sedelens 07:05", () => {
    expect(
      dagensRammeVisning(
        [
          { fraTid: "07:05", tilTid: "15:00" },
          { fraTid: "07:00", tilTid: "07:05" },
        ],
        LAGRET,
      ),
    ).toEqual({ fra: "07:00", til: "15:00" });
  });
  it("🔴 hjemtur 14:56–15:00 etter arbeid til 14:56 → slutt 15:00", () => {
    expect(
      dagensRammeVisning(
        [
          { fraTid: "07:00", tilTid: "14:56" },
          { fraTid: "14:56", tilTid: "15:00" },
        ],
        { fra: "07:00", til: "14:56" },
      ),
    ).toEqual({ fra: "07:00", til: "15:00" });
  });
  it("negativkontroll: uten rader med tid står sedelens lagrede ramme", () => {
    expect(dagensRammeVisning([{ fraTid: null, tilTid: null }], LAGRET)).toEqual(LAGRET);
    expect(dagensRammeVisning([], LAGRET)).toEqual(LAGRET);
  });
});

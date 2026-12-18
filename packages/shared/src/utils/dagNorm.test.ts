import { describe, it, expect } from "vitest";
import { bestemDagtype, beregnDagensNorm } from "./dagNorm";

// 2026-12-05 = lørdag, 2026-12-06 = søndag, 2026-12-07 = mandag.
describe("bestemDagtype", () => {
  it("ukedagen gir hverdag, lørdag og søndag", () => {
    expect(bestemDagtype("2026-12-07")).toBe("hverdag");
    expect(bestemDagtype("2026-12-05")).toBe("lordag");
    expect(bestemDagtype("2026-12-06")).toBe("sondag");
  });

  it("helligdag i kalenderen går foran ukedagen (også en søndag)", () => {
    expect(bestemDagtype("2026-12-25", [{ type: "helligdag" }])).toBe("helligdag");
    expect(bestemDagtype("2026-04-05", [{ type: "helligdag" }])).toBe("helligdag");
  });

  it("andre kalendertyper endrer ikke dagtypen", () => {
    expect(bestemDagtype("2026-12-23", [{ type: "halvdag" }])).toBe("hverdag");
    expect(bestemDagtype("2026-07-11", [{ type: "fellesferie" }])).toBe("lordag");
  });
});

describe("beregnDagensNorm", () => {
  it("🔴 firma uten rader: lørdag og søndag får norm 0 (FEILER hvis dagsnormen brukes)", () => {
    expect(beregnDagensNorm({ dagtype: "lordag", dagsnorm: 7.5 })).toBe(0);
    expect(beregnDagensNorm({ dagtype: "sondag", dagsnorm: 7.5, helgNormer: {} })).toBe(0);
  });

  it("hverdag gir dagsnormen; negativ klampes til 0", () => {
    expect(beregnDagensNorm({ dagtype: "hverdag", dagsnorm: 7.5 })).toBe(7.5);
    expect(beregnDagensNorm({ dagtype: "hverdag", dagsnorm: -1 })).toBe(0);
  });

  it("avkrysset helgedag gjelder bare sin dag", () => {
    const helgNormer = { lordag: 5 };
    expect(beregnDagensNorm({ dagtype: "lordag", dagsnorm: 7.5, helgNormer })).toBe(7.5);
    expect(beregnDagensNorm({ dagtype: "sondag", dagsnorm: 7.5, helgNormer })).toBe(0);
  });

  // RETUR 2 (Kenneth 2026-12-09: «ja, følg kalenderen»). `dagsnorm` er hverdagsnormen for datoen slik
  // `hentEffektivArbeidstid` gir den — med sommertid når datoen ligger i perioden.
  describe("🔴 avkrysset helgedag følger firmakalenderen (FEILER hvis radens tall leses)", () => {
    const avkrysset = { lordag: 7.5 }; // radens tall er det gamle faste — skal ikke leses
    it("lørdag i sommertidsperiode gir sommertidsnormen", () => {
      expect(beregnDagensNorm({ dagtype: "lordag", dagsnorm: 7, helgNormer: avkrysset })).toBe(7);
    });
    it("lørdag uten periode gir dagsnormen", () => {
      expect(beregnDagensNorm({ dagtype: "lordag", dagsnorm: 8, helgNormer: { lordag: 5 } })).toBe(8);
    });
    it("lørdag uten avkrysning gir 0", () => {
      expect(beregnDagensNorm({ dagtype: "lordag", dagsnorm: 7, helgNormer: { sondag: 7.5 } })).toBe(0);
    });
    it("halvdag på avkrysset lørdag gir halvdagens timer (FEILER hvis halvdag bare gjelder hverdag)", () => {
      expect(
        beregnDagensNorm({
          dagtype: "lordag",
          dagsnorm: 7,
          helgNormer: avkrysset,
          kalender: [{ type: "halvdag", timerOverstyr: 4 }],
        }),
      ).toBe(4);
    });
    it("firma-fri på avkrysset lørdag gir 0", () => {
      expect(
        beregnDagensNorm({
          dagtype: "lordag",
          dagsnorm: 7,
          helgNormer: avkrysset,
          kalender: [{ type: "firma_fri", timerOverstyr: null }],
        }),
      ).toBe(0);
    });
    it("helligdag på avkrysset lørdag gir 0", () => {
      expect(beregnDagensNorm({ dagtype: "helligdag", dagsnorm: 7, helgNormer: avkrysset })).toBe(0);
      expect(
        beregnDagensNorm({
          dagtype: "lordag",
          dagsnorm: 7,
          helgNormer: avkrysset,
          kalender: [{ type: "helligdag", timerOverstyr: null }],
        }),
      ).toBe(0);
    });
  });

  it("helligdag og firma-fri gir 0, også når firmaet har helgenorm", () => {
    expect(beregnDagensNorm({ dagtype: "helligdag", dagsnorm: 7.5 })).toBe(0);
    expect(
      beregnDagensNorm({
        dagtype: "lordag",
        dagsnorm: 7.5,
        helgNormer: { lordag: 5 },
        kalender: [{ type: "firma_fri", timerOverstyr: null }],
      }),
    ).toBe(0);
  });

  it("halvdag med timer gir timene; halvdag uten timer gir dagsnormen", () => {
    expect(
      beregnDagensNorm({ dagtype: "hverdag", dagsnorm: 7.5, kalender: [{ type: "halvdag", timerOverstyr: 4 }] }),
    ).toBe(4);
    expect(
      beregnDagensNorm({ dagtype: "hverdag", dagsnorm: 7.5, kalender: [{ type: "halvdag", timerOverstyr: null }] }),
    ).toBe(7.5);
  });
});

import { describe, it, expect } from "vitest";
import { dagssumFraMinutter, timerFraMinutter } from "./timerFraMinutter";
import { arbeidOgReise, arbeidOgReiseVisning, arbeidUtenReise } from "./reiseSkille";
import { beregnKortSummer, sumIDag, sumlinjeMotNorm } from "./prosjektkort";
import { formaterTimer } from "./tallformat";

// Dagssum fra minutter (Kenneth 2026-12-08, «Ja»): «Summen regnes fra minuttene på radene som har
// fra/til, og avrundes én gang: dagen viser 7,50 t. Rader uten klokkeslett bruker timer som før.
// Bare visningen endres (banner, Send dagen-linja, kortet, web og telefon), ikke lønnsgrunnlaget.»
const felles = { projectId: "P", byggeplassId: null, attestertStatus: null };
const tur = { ...felles, timer: 0.08, fraTid: "07:00", tilTid: "07:05", pauseMin: 0 };
const jobb = { ...felles, timer: 7.33, fraTid: "07:05", tilTid: "14:25", pauseMin: 0 };
const hjem = { ...felles, timer: 0.08, fraTid: "14:25", tilTid: "14:30", pauseMin: 0 };

describe("dagssum fra minutter — bare visning", () => {
  it("🔴 7,33 + 0,08 + 0,08 med tider (reise ført som arbeidstid) → 7,50", () => {
    const rader = [tur, jobb, hjem].map((r) => ({ ...r, erReise: false }));
    expect(formaterTimer(arbeidOgReiseVisning(rader).arbeid, "nb")).toBe("7,50");
    expect(formaterTimer(sumIDag(rader), "nb")).toBe("7,50");
    expect(formaterTimer(sumlinjeMotNorm(rader, 7.5).registrert, "nb")).toBe("7,50");
    expect(formaterTimer(beregnKortSummer(rader, [], []).arbeid, "nb")).toBe("7,50");
  });

  it("🔴 to 5-minutters reiser → 0,17", () => {
    const rader = [{ ...tur, erReise: true }, { ...jobb, erReise: false }, { ...hjem, erReise: true }];
    const v = arbeidOgReiseVisning(rader);
    expect([formaterTimer(v.arbeid, "nb"), formaterTimer(v.reise, "nb")]).toEqual(["7,33", "0,17"]);
    expect(formaterTimer(beregnKortSummer(rader, [], []).reise, "nb")).toBe("0,17");
  });

  it("rad uten klokkeslett bruker timer som før", () => {
    expect(timerFraMinutter({ timer: 7.33 })).toBe(7.33);
    expect(timerFraMinutter({ timer: "2.5", fraTid: null, tilTid: null, pauseMin: 0 })).toBe(2.5);
  });

  it("uten kjent pause brukes lagret timer (raden som bærer pausen kan ikke regnes)", () => {
    expect(timerFraMinutter({ timer: 7.5, fraTid: "07:00", tilTid: "15:00" })).toBe(7.5);
  });

  it("pause trekkes fra; over midnatt legger til et døgn", () => {
    expect(timerFraMinutter({ timer: 7.5, fraTid: "07:00", tilTid: "15:00", pauseMin: 30 })).toBe(7.5);
    expect(timerFraMinutter({ timer: 4, fraTid: "22:00", tilTid: "02:00", pauseMin: 0 })).toBe(4);
    expect(timerFraMinutter({ timer: 0.33, fraTid: "23:50", tilTid: "00:10", pauseMin: 0 })).toBeCloseTo(1 / 3, 10);
  });

  // RETUR V1 (Kontrollør 2026-12-08): pausen må trekkes nøyaktig én gang — svaret skiller seg fra
  // lagret timer, så en mutant som glemmer eller dobler pausen faller ikke tilbake til lagret.
  it("🔴 pauserad 07:00–14:55 med 30 min, lagret 7,42 → 445/60", () => {
    expect(timerFraMinutter({ timer: 7.42, fraTid: "07:00", tilTid: "14:55", pauseMin: 30 })).toBeCloseTo(445 / 60, 10);
  });

  it("🔴 dagssum med pauserad + to 5-minutters reiser (arbeidstid) → 7,58 (455 min)", () => {
    const rader = [
      { ...felles, timer: 0.08, fraTid: "06:55", tilTid: "07:00", pauseMin: 0, erReise: false },
      { ...felles, timer: 7.42, fraTid: "07:00", tilTid: "14:55", pauseMin: 30, erReise: false },
      { ...felles, timer: 0.08, fraTid: "14:55", tilTid: "15:00", pauseMin: 0, erReise: false },
    ];
    expect(arbeidOgReise(rader).arbeid).toBeCloseTo(7.58, 10);
    expect(arbeidOgReiseVisning(rader).arbeid).toBeCloseTo(455 / 60, 10);
    expect(formaterTimer(beregnKortSummer(rader, [], []).arbeid, "nb")).toBe("7,58");
  });

  it("tider som avviker fra lagret timer mer enn avrundingen → lagret timer (det som betales)", () => {
    expect(timerFraMinutter({ timer: 2, fraTid: "11:00", tilTid: "15:30", pauseMin: 30 })).toBe(2);
    expect(timerFraMinutter({ timer: 7.32, fraTid: "07:05", tilTid: "14:25", pauseMin: 0 })).toBe(7.32);
  });

  it("lønnsgrunnlaget står: arbeidOgReise / arbeidUtenReise bruker lagret timer (7,49)", () => {
    const rader = [tur, jobb, hjem].map((r) => ({ ...r, erReise: false }));
    expect(arbeidOgReise(rader).arbeid).toBeCloseTo(7.49, 10);
    expect(arbeidUtenReise(rader)).toBeCloseTo(7.49, 10);
  });
});

describe("dagssumFraMinutter — lista (ORDRE 2026-12-08 «dagssum i lista»)", () => {
  it("🔴 7,33 + 0,08 + 0,08 → 7,50 (summen av minuttene, ingen avrunding pr. rad)", () => {
    const rader = [
      { timer: 7.33, fraTid: "07:05", tilTid: "14:55", pauseMin: 30 },
      { timer: 0.08, fraTid: "07:00", tilTid: "07:05", pauseMin: 0 },
      { timer: "0.08", fraTid: "14:55", tilTid: "15:00", pauseMin: 0 },
    ];
    expect(dagssumFraMinutter(rader)).toBeCloseTo(7.5, 10);
  });
  it("negativkontroll: rader uten fra/til gir lagret timer; tom dag gir 0", () => {
    expect(dagssumFraMinutter([{ timer: 7.33 }, { timer: "0.08" }])).toBeCloseTo(7.41, 10);
    expect(dagssumFraMinutter([])).toBe(0);
  });
});

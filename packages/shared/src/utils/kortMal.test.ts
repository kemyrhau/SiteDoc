/**
 * S0 (Kenneth 2026-12-02 «B117. ja»; plan GJ7): kortmalens data i shared. Rekkefølgen og
 * nøklene er de webens `KortMal.tsx` hadde; `kortLinjerPerRad` er sorteringen fra dagssidens
 * `rader47For` (§ 8.22 L3a, runde 22 c2, O14 pkt 5).
 */
import { describe, expect, it } from "vitest";
import { KORT_RAD_NOKKEL, KORT_RADER, kortLinjerPerRad, type KortLinjeAv } from "./kortMal";

type T = { id: string; arbeidstidReise?: boolean };
type L = KortLinjeAv<T, { id: string }, { id: string }, { id: string }, { id: string }>;

describe("KORT_RADER og KORT_RAD_NOKKEL", () => {
  it("radene 1–8 i fast rekkefølge", () => {
    expect(Object.entries(KORT_RADER)).toEqual([
      ["fraTil", 1], ["lonnsart", 2], ["hvaGjorde", 3], ["maskiner", 4],
      ["varer", 5], ["tillegg", 6], ["utlegg", 7], ["reise", 8],
    ]);
  });
  it("hver rad har sin etikettnøkkel", () => {
    expect(Object.keys(KORT_RAD_NOKKEL)).toEqual(Object.keys(KORT_RADER));
    expect(KORT_RAD_NOKKEL.hvaGjorde).toBe("timer.attestering.registrering.hvaGjordeDu");
    expect(KORT_RAD_NOKKEL.reise).toBe("timer.attestering.registrering.reise");
  });
});

describe("kortLinjerPerRad", () => {
  const linjer: L[] = [
    { type: "timer", rad: { id: "t1" }, maskiner: [{ id: "m1" }], varer: [{ id: "v1" }] },
    { type: "maskin", rad: { id: "m2" } },
    { type: "vare", rad: { id: "v2" } },
    { type: "tillegg", rad: { id: "ti1" } },
    { type: "utlegg", rad: { id: "u1" } },
    { type: "reise", rad: { id: "r1" } },
    { type: "timer", rad: { id: "t2", arbeidstidReise: true }, maskiner: [{ id: "m3" }], varer: [] },
  ];
  const r = kortLinjerPerRad(linjer, (t) => !!t.arbeidstidReise);
  const ider = (x: L[]) => x.map((l) => `${l.type}:${l.rad.id}`);

  it("maskiner og varer: timeradenes og de frittstående, i linjenes rekkefølge", () => {
    expect(ider(r.maskiner)).toEqual(["maskin:m1", "maskin:m2", "maskin:m3"]);
    expect(ider(r.varer)).toEqual(["vare:v1", "vare:v2"]);
  });
  it("reise: reiselinjer og arbeidstid-reisen (som reiselinje)", () => {
    expect(ider(r.reise)).toEqual(["reise:r1", "reise:t2"]);
  });
  it("tillegg og utlegg hver for seg; vanlig timerad står ikke i 4–8", () => {
    expect(ider(r.tillegg)).toEqual(["tillegg:ti1"]);
    expect(ider(r.utlegg)).toEqual(["utlegg:u1"]);
    expect([...r.maskiner, ...r.varer, ...r.reise, ...r.tillegg, ...r.utlegg].some((l) => l.type === "timer")).toBe(false);
  });
});

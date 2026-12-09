import { describe, it, expect } from "vitest";
import { klassifiserArbeidstid } from "./lonnsregel";
import { vurderOvertidSplitt } from "./overtidForslag";
import { beregnOvertidsgrunnlag, avvikRetning } from "./overtidsgrunnlag";

// H1a (B79, HO9): kjent norm 0 (helg/helligdag) skilles fra ukjent norm. Uten flagget
// gjelder dagens regel: norm ≤ 0 = ukjent → alt normaltid, ingen forslag, intet avvik.
const ORDINAER = { id: "ord", overtidsnivaa: null, aktiv: true, type: "ordinaer", rekkefolge: 1 };
const OT50 = { id: "ot50", overtidsnivaa: 50, aktiv: true, type: "ordinaer", rekkefolge: 2 };
const LORDAG_RAD = {
  id: "r1",
  fraTid: "07:00",
  tilTid: "17:30",
  pauseMin: 30,
  erReise: false,
  overtidsnivaa: null,
};

describe("klassifiserArbeidstid — kjent norm 0", () => {
  it("🔴 kjent norm 0 → alt arbeid er overtid (FEILER hvis normaltid)", () => {
    expect(klassifiserArbeidstid({ arbeidstimer: 10, dagsnorm: 0, normKjent: true })).toEqual([
      { overtidsnivaa: 50, timer: 10 },
    ]);
  });
  it("ukjent norm (uten flagg) → alt normaltid som før", () => {
    expect(klassifiserArbeidstid({ arbeidstimer: 10, dagsnorm: 0 })).toEqual([
      { overtidsnivaa: null, timer: 10 },
    ]);
  });
});

describe("vurderOvertidSplitt — kjent norm 0", () => {
  it("🔴 lørdag 10,0 t med kjent norm 0 foreslås som overtid i sin helhet", () => {
    const v = vurderOvertidSplitt([LORDAG_RAD], 0, [ORDINAER, OT50], { pauseFra: "11:00", normKjent: true });
    expect(v.forslag).toHaveLength(1);
    expect(v.forslag[0]!.normal).toBeNull();
    expect(v.forslag[0]!.overTimer).toBe(10);
    expect(v.forslag[0]!.overtidLonnsart.id).toBe("ot50");
  });
  it("norm 0 uten flagg og norm null gir ingen forslag (som før)", () => {
    expect(vurderOvertidSplitt([LORDAG_RAD], 0, [ORDINAER, OT50], { pauseFra: "11:00" }).forslag).toEqual([]);
    expect(
      vurderOvertidSplitt([LORDAG_RAD], null, [ORDINAER, OT50], { pauseFra: "11:00", normKjent: true }).forslag,
    ).toEqual([]);
  });
});

describe("beregnOvertidsgrunnlag/avvikRetning — kjent norm 0", () => {
  const rader = [{ timer: 10, overtidsnivaa: null, erReise: false, erFravaer: false }];
  it("🔴 kjent norm 0 med ordinære timer → avvik «over»", () => {
    const g = beregnOvertidsgrunnlag(rader, 0, { normKjent: true });
    expect(g.beregnetOvertid).toBe(10);
    expect(g.normKjent).toBe(true);
    expect(avvikRetning(g)).toBe("over");
  });
  it("ukjent norm 0 → intet avvik som før, og ingen normKjent på grunnlaget", () => {
    const g = beregnOvertidsgrunnlag(rader, 0);
    expect(g.beregnetOvertid).toBe(0);
    expect("normKjent" in g).toBe(false);
    expect(avvikRetning(g)).toBeNull();
  });
});

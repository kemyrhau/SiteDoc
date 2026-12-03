import { describe, it, expect } from "vitest";
import { kanBeOmRetur, erGyldigDagsseddelOvergang } from "./timerStatus";

/**
 * R33-B (Kenneth 2026-12-03 «felter som er skjult når de ikke er relevante»): [Be om retur] vises
 * bare på attestert/godkjent dag og bare mens ingen forespørsel er åpen.
 */
describe("R33-B — kanBeOmRetur", () => {
  it("vises på godkjent dag og på sendt dag med attestert linje", () => {
    expect(kanBeOmRetur({ status: "accepted", harAttestertLinje: true })).toBe(true);
    expect(kanBeOmRetur({ status: "accepted", harAttestertLinje: false })).toBe(true);
    expect(kanBeOmRetur({ status: "sent", harAttestertLinje: true })).toBe(true);
  });
  it("negativkontroll: skjult på kladd, returnert og sendt uten attestert linje", () => {
    for (const status of ["draft", "returned"]) {
      expect(kanBeOmRetur({ status, harAttestertLinje: true }), status).toBe(false);
      expect(kanBeOmRetur({ status, harAttestertLinje: false }), status).toBe(false);
    }
    expect(kanBeOmRetur({ status: "sent", harAttestertLinje: false })).toBe(false);
  });
  it("negativkontroll: skjult mens forespørselen er åpen", () => {
    expect(kanBeOmRetur({ status: "accepted", harAttestertLinje: true, returForespurtVed: "2026-12-03T10:00:00Z" })).toBe(false);
    expect(kanBeOmRetur({ status: "sent", harAttestertLinje: true, returForespurtVed: new Date() })).toBe(false);
    expect(kanBeOmRetur({ status: "accepted", harAttestertLinje: true, returForespurtVed: null })).toBe(true);
  });
  it("F2: attestant kan returnere en attestert dag (statustabellen)", () => {
    expect(erGyldigDagsseddelOvergang("accepted", "returned", "attestant")).toBe(true);
    expect(erGyldigDagsseddelOvergang("accepted", "returned", "arbeider")).toBe(false);
  });
});

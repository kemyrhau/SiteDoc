/** Vedtak punkt 10, V1 (Kenneth 2026-11-29: «Sist opprettet»). */
import { describe, expect, it } from "vitest";
import { sisteTimerad } from "./sisteTimerad";

const rad = (id: string, createdAt: string | null, erReise = false) => ({ id, createdAt, erReise });

describe("sisteTimerad — sist opprettet", () => {
  it("(a) ført i klokkeslett-rekkefølge: ettermiddagsraden er sist opprettet", () => {
    expect(sisteTimerad([rad("07-11", "2026-11-29T07:00:00Z"), rad("11-15", "2026-11-29T15:00:00Z")])?.id).toBe("11-15");
  });
  it("(b) morgenraden ført sist: morgenraden forvelges, uavhengig av klokkeslett", () => {
    expect(sisteTimerad([rad("07-11", "2026-11-29T16:00:00Z"), rad("11-15", "2026-11-29T15:00:00Z")])?.id).toBe("07-11");
  });
  it("arbeid foran en reise som er opprettet senere", () => {
    expect(sisteTimerad([rad("a", "2026-11-29T07:00:00Z"), rad("r", "2026-11-29T18:00:00Z", true)])?.id).toBe("a");
  });
  it("bare reise → sist opprettede reise", () => {
    expect(sisteTimerad([rad("r1", "2026-11-29T18:00:00Z", true), rad("r2", "2026-11-29T06:00:00Z", true)])?.id).toBe("r1");
  });
  it("Date-objekt tåles; rad uten createdAt regnes som eldst; tom liste → undefined", () => {
    expect(sisteTimerad([{ id: "d", createdAt: new Date("2026-11-29T09:00:00Z") }, rad("x", null)])?.id).toBe("d");
    expect(sisteTimerad([])).toBeUndefined();
  });
});

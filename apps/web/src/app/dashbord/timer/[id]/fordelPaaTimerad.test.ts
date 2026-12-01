import { describe, expect, it } from "vitest";
import { botteNokkel, fordelPaaTimerad } from "./fordelPaaTimerad";

// Leveranse (b) valg 2: kort B etter «Del opp» står i egen bøtte, også med samme underprosjekt som A.
type X = { id: string; sheetTimerId?: string | null; externalCostObjectId?: string | null; kortId?: string | null };
const tom = { timer: [] as { id: string }[], maskin: [] as X[], tillegg: [] as X[], utlegg: [] as X[] };

describe("fordelPaaTimerad — kort B", () => {
  it("uten kort B er nøkkelen som før (underprosjektet)", () => {
    expect(botteNokkel(null)).toBe("");
    expect(botteNokkel("e1")).toBe("e1");
    expect(botteNokkel("e1", "kB")).toBe("e1|kB");
  });

  it("tillegg uten timerad i kort B står i B-bøtta, ikke i A-bøtta", () => {
    const f = fordelPaaTimerad<{ id: string }, X, X, X, X>({
      bottene: [
        { ...tom, ecoId: null, timer: [{ id: "rA" }] },
        { ...tom, ecoId: null, kortB: "kB", timer: [{ id: "rB" }] },
      ],
      tillegg: [
        { id: "tA", kortId: "kA" },
        { id: "tB", kortId: "kB" },
      ],
      utlegg: [{ id: "uB", kortId: "kB" }],
      varer: [{ id: "vB", kortId: "kB" }],
    });
    expect(f.ingen.get("")?.tillegg.map((x) => x.id)).toEqual(["tA"]);
    expect(f.ingen.get("|kB")?.tillegg.map((x) => x.id)).toEqual(["tB"]);
    expect(f.ingen.get("|kB")?.utlegg.map((x) => x.id)).toEqual(["uB"]);
    expect(f.ingen.get("|kB")?.varer.map((x) => x.id)).toEqual(["vB"]);
  });

  it("maskin på timerad i kort B står under timeraden i B-bøtta", () => {
    const f = fordelPaaTimerad<{ id: string }, X, X, X, X>({
      bottene: [
        { ...tom, ecoId: "e1", timer: [{ id: "rA" }] },
        { ...tom, ecoId: "e1", kortB: "kB", timer: [{ id: "rB" }], maskin: [{ id: "mB", sheetTimerId: "rB", kortId: "kB" }] },
      ],
      tillegg: [],
      utlegg: [],
      varer: [],
    });
    expect(f.perRad.get("rB")?.maskin.map((m) => m.id)).toEqual(["mB"]);
    expect(f.andreTimerad.size).toBe(0);
  });
});

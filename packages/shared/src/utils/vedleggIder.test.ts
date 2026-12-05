import { describe, it, expect } from "vitest";
import { vedleggIder, byggBaseVedlegg } from "./vedleggIder";

describe("vedleggIder", () => {
  it("topp-nivå og tabellrader, uten duplikater", () => {
    const felt = {
      vedlegg: [{ id: "a" }, { id: "a" }, { ikkeId: 1 }],
      verdi: [{ _radId: "r", felter: { c: { vedlegg: [{ id: "b" }] }, d: { verdi: "x" } } }],
    };
    expect(vedleggIder(felt)).toEqual(["a", "b"]);
  });
  it("tomt for null, tall og felt uten vedlegg", () => {
    expect(vedleggIder(null)).toEqual([]);
    expect(vedleggIder(3)).toEqual([]);
    expect(vedleggIder({ verdi: "x" })).toEqual([]);
  });
  it("byggBaseVedlegg: pr. sendt felt fra basis", () => {
    const basis: Record<string, unknown> = { f: { vedlegg: [{ id: "a" }] }, g: undefined };
    expect(byggBaseVedlegg(["f", "g"], (id) => basis[id])).toEqual({ f: ["a"], g: [] });
  });
});

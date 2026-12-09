import { describe, it, expect } from "vitest";
import { vedleggIder, byggBaseVedlegg, vedleggUrler, byggBaseVedleggUrl } from "./vedleggIder";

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
  it("vedleggUrler: første url pr. id, også i rader", () => {
    const felt = {
      vedlegg: [{ id: "a", url: "/uploads/a1.jpg" }, { id: "a", url: "/uploads/a2.jpg" }, { id: "x" }],
      verdi: [{ felter: { c: { vedlegg: [{ id: "b", url: "/uploads/b.jpg" }] } } }],
    };
    expect(vedleggUrler(felt)).toEqual({ a: "/uploads/a1.jpg", b: "/uploads/b.jpg" });
  });
  it("byggBaseVedleggUrl: bare id-ene i baseVedlegg", () => {
    expect(byggBaseVedleggUrl({ f: ["a"], g: [] }, { a: "/uploads/a.jpg", b: "/uploads/b.jpg" })).toEqual({
      a: "/uploads/a.jpg",
    });
  });
});

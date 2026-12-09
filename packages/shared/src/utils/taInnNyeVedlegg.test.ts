import { describe, it, expect } from "vitest";
import { taInnNyeVedlegg } from "./taInnNyeVedlegg";

// Kenneth 2026-12-05: «Ja: bildene dukker opp i felt du ikke har endret selv.»
const b = (id: string) => ({ id, type: "bilde", url: `/uploads/privat/${id}.jpg`, filnavn: `${id}.jpg` });
const felt = (vedlegg: unknown[], verdi: unknown = null, kommentar = "") => ({ verdi, kommentar, vedlegg });
const rad = (id: string, vedlegg: unknown[], verdi: unknown = null) => ({ _radId: id, felter: { c: felt(vedlegg, verdi) } });

describe("taInnNyeVedlegg", () => {
  it("feltets egne: serverens ukjente vedlegg legges sist", () => {
    const ut = taInnNyeVedlegg(felt([b("a")]), felt([b("a"), b("web")]));
    expect(ut.vedlegg.map((v) => (v as { id: string }).id)).toEqual(["a", "web"]);
  });

  it("tabellcelle i lokal rad (matchet på _radId)", () => {
    const lokal = felt([], [rad("R", [b("tlf")])]);
    const server = felt([], [rad("R", [b("web")])]);
    const ut = taInnNyeVedlegg(lokal, server) as { verdi: { felter: { c: { vedlegg: { id: string }[] } } }[] };
    expect(ut.verdi[0]!.felter.c.vedlegg.map((v) => v.id)).toEqual(["tlf", "web"]);
  });

  it("kjent og fjernet (i basisen) kommer ikke tilbake", () => {
    const ut = taInnNyeVedlegg(felt([]), felt([b("x")]), ["x"]);
    expect(ut.vedlegg).toEqual([]);
  });

  it("id som finnes et annet sted i feltet (flyttet celle) dobbeltføres ikke", () => {
    const lokal = felt([], [rad("R", [b("x")]), rad("S", [])]);
    const server = felt([], [rad("R", []), rad("S", [b("x")])]);
    expect(taInnNyeVedlegg(lokal, server)).toBe(lokal);
  });

  it("verdi, kommentar og nye rader røres ikke", () => {
    const lokal = felt([], [rad("R", [], "min")], "lokal");
    const server = felt([b("w")], [rad("R", [], "deres"), rad("NY", [b("n")])], "server");
    const ut = taInnNyeVedlegg(lokal, server) as { verdi: unknown[]; kommentar: string; vedlegg: unknown[] };
    expect(ut.kommentar).toBe("lokal");
    expect(ut.verdi).toBe(lokal.verdi);
    expect(ut.vedlegg).toHaveLength(1);
  });

  it("ingenting nytt → samme referanse", () => {
    const lokal = felt([b("a")], [rad("R", [b("c")])]);
    expect(taInnNyeVedlegg(lokal, felt([b("a")], [rad("R", [b("c")])]))).toBe(lokal);
    expect(taInnNyeVedlegg(lokal, undefined)).toBe(lokal);
  });
});

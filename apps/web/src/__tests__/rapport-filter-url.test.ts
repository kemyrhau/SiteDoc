/**
 * Rapportsidens filter i adressen (Kenneth 2026-12-13 «Ja, bestill»).
 */
import { describe, it, expect } from "vitest";
import { erIsoDato, gyldigValg, lesRapportFilter, skrivRapportFilter } from "@/lib/rapport-filter-url";

const STD = { fra: "2026-12-01", til: "2026-12-31" };
const q = (s: string) => new URLSearchParams(s);

describe("rapport-filter-url", () => {
  it("🔴 uten parametere: standard, og ingenting skrives", () => {
    const f = lesRapportFilter(q(""), STD);
    expect(f).toEqual({ fra: STD.fra, til: STD.til, uattesterte: false, prosjekt: "", ansatt: "" });
    expect(skrivRapportFilter(f, STD)).toBe("");
    expect(lesRapportFilter(null, STD)).toEqual(f);
  });

  it("🔴 alle fem leses fra adressen", () => {
    expect(lesRapportFilter(q("fra=2026-11-01&til=2026-11-30&uattesterte=1&prosjekt=p-1&ansatt=u_2"), STD)).toEqual({
      fra: "2026-11-01",
      til: "2026-11-30",
      uattesterte: true,
      prosjekt: "p-1",
      ansatt: "u_2",
    });
  });

  it("🔴 ugyldig dato, ikke-eksisterende dato, bare én dato eller til før fra → standardperioden", () => {
    for (const s of ["fra=2026-13-01&til=2026-12-31", "fra=2026-02-30&til=2026-03-01", "fra=2026-11-01", "til=2026-11-30", "fra=2026-11-30&til=2026-11-01", "fra=1.11.2026&til=30.11.2026"]) {
      const f = lesRapportFilter(q(s), STD);
      expect([f.fra, f.til], s).toEqual([STD.fra, STD.til]);
    }
  });

  it("🔴 samme dag i fra og til er gyldig", () => {
    expect(lesRapportFilter(q("fra=2026-11-05&til=2026-11-05"), STD).til).toBe("2026-11-05");
  });

  it("uattesterte må være nøyaktig 1; id-er med fremmede tegn ignoreres", () => {
    expect(lesRapportFilter(q("uattesterte=true"), STD).uattesterte).toBe(false);
    expect(lesRapportFilter(q("prosjekt=<script>&ansatt=" + "a".repeat(65)), STD)).toMatchObject({ prosjekt: "", ansatt: "" });
  });

  it("🔴 skriver bare det som avviker fra standard, og rundturen gir samme filter", () => {
    const f = { fra: "2026-11-01", til: "2026-11-30", uattesterte: true, prosjekt: "p1", ansatt: "" };
    const s = skrivRapportFilter(f, STD);
    expect(s).toBe("fra=2026-11-01&til=2026-11-30&uattesterte=1&prosjekt=p1");
    expect(lesRapportFilter(q(s), STD)).toEqual(f);
    expect(skrivRapportFilter({ ...f, fra: STD.fra, til: STD.til, uattesterte: false }, STD)).toBe("prosjekt=p1");
  });

  it("🔴 gyldigValg: ukjent id → alle; ukjent liste (ikke hentet) → urørt", () => {
    expect(gyldigValg("x", [{ id: "a" }])).toBe("");
    expect(gyldigValg("a", [{ id: "a" }])).toBe("a");
    expect(gyldigValg("x", undefined)).toBe("x");
    expect(gyldigValg("", [{ id: "a" }])).toBe("");
  });

  it("erIsoDato", () => {
    expect(erIsoDato("2028-02-29")).toBe(true);
    expect(erIsoDato("2026-02-29")).toBe(false);
    expect(erIsoDato(null)).toBe(false);
  });
});

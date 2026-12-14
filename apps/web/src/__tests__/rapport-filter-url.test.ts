/**
 * Rapportsidens filter i adressen (Kenneth 2026-12-13 «Ja, bestill»).
 */
import { describe, it, expect } from "vitest";
import {
  erIsoDato,
  gyldigValg,
  lenkeOppsett,
  lesEksportLenke,
  lesVisningsOppsett,
  lesRapportFilter,
  skrivEksportLenke,
  skrivRapportFilter,
} from "@/lib/rapport-filter-url";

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

describe("Eksportlenken (Kenneth 2026-12-14)", () => {
  const KJENTE = ["poster", "dagbilag", "linjer"] as const;
  const p = (s: string) => new URLSearchParams(s);

  it("🔴 kjent mal, med og uten oppsett", () => {
    expect(lesEksportLenke(p("eksport=faktura&oppsett=linjer"), KJENTE)).toEqual({ mal: "faktura", oppsett: "linjer" });
    expect(lesEksportLenke(p("eksport=lonn"), KJENTE)).toEqual({ mal: "lonn", oppsett: null });
    expect(lesEksportLenke(p("eksport=full&oppsett=dagbilag"), KJENTE)).toEqual({ mal: "full", oppsett: "dagbilag" });
  });

  it("🔴 negativkontroll: ukjent mal eller ukjent oppsett → null", () => {
    expect(lesEksportLenke(p("eksport=tull"), KJENTE)).toBeNull();
    expect(lesEksportLenke(p("eksport=innebygd:faktura"), KJENTE)).toBeNull();
    expect(lesEksportLenke(p("eksport=faktura&oppsett=tull"), KJENTE)).toBeNull();
    expect(lesEksportLenke(p("eksport=faktura&oppsett="), KJENTE)).toBeNull();
    expect(lesEksportLenke(p("oppsett=linjer"), KJENTE)).toBeNull();
    expect(lesEksportLenke(null, KJENTE)).toBeNull();
  });

  it("🔴 kjent oppsett som ikke er bygget → malens eget", () => {
    expect(lenkeOppsett({ mal: "faktura", oppsett: "linjer" }, "poster", ["poster", "linjer"])).toBe("linjer");
    expect(lenkeOppsett({ mal: "faktura", oppsett: "linjer" }, "poster", ["poster"])).toBe("poster");
    expect(lenkeOppsett({ mal: "faktura", oppsett: null }, "poster", ["poster", "linjer"])).toBe("poster");
  });

  it("🔴 skriving: legges til filteret mens vinduet er åpent, borte uten lenke", () => {
    expect(skrivEksportLenke("fra=2026-11-01&til=2026-11-30", { mal: "faktura", oppsett: "linjer" })).toBe(
      "fra=2026-11-01&til=2026-11-30&eksport=faktura&oppsett=linjer",
    );
    expect(skrivEksportLenke("", { mal: "lonn", oppsett: null })).toBe("eksport=lonn");
    expect(skrivEksportLenke("prosjekt=p1", null)).toBe("prosjekt=p1");
  });
});

describe("lesVisningsOppsett (Kenneth 2026-12-14: ?oppsett= uten vinduet)", () => {
  const BYGGET = ["poster", "linjer"] as const;
  const p = (s: string) => new URLSearchParams(s);
  it("🔴 bygget oppsett uten eksport gir oppsettet", () => {
    expect(lesVisningsOppsett(p("oppsett=linjer"), BYGGET)).toBe("linjer");
    expect(lesVisningsOppsett(p("fra=2026-11-01&oppsett=poster"), BYGGET)).toBe("poster");
  });
  it("🔴 med eksport, ukjent, ikke bygget eller tomt → null", () => {
    expect(lesVisningsOppsett(p("eksport=faktura&oppsett=linjer"), BYGGET)).toBeNull();
    expect(lesVisningsOppsett(p("eksport=tull&oppsett=linjer"), BYGGET)).toBeNull();
    expect(lesVisningsOppsett(p("oppsett=dagbilag"), BYGGET)).toBeNull();
    expect(lesVisningsOppsett(p("oppsett=tull"), BYGGET)).toBeNull();
    expect(lesVisningsOppsett(p(""), BYGGET)).toBeNull();
  });
});

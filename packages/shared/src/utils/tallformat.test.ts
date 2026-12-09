/**
 * S0 (Kenneth 2026-12-02 «B117. ja»): desimalregelen flyttet fra web. Samme forventninger som
 * webens `__tests__/web-timer-timeformat.test.tsx` (som står uendret og går gjennom webens lag),
 * men språket er påkrevd her — shared har ikke i18next.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { formaterBelop, formaterMengde, formaterTimer, tallICelle, tallLokale } from "./tallformat";

const NBSP = " ";

describe("formaterTimer: nøyaktig to desimaler", () => {
  it("nb: komma og tusenskille", () => {
    expect(formaterTimer(0, "nb")).toBe("0,00");
    expect(formaterTimer(4, "nb")).toBe("4,00");
    expect(formaterTimer(4.5, "nb")).toBe("4,50");
    expect(formaterTimer(4.25, "nb")).toBe("4,25");
    expect(formaterTimer(1234.5, "nb")).toBe(`1${NBSP}234,50`);
  });
  it("desimaltegn etter språket; tomt eller ugyldig språk gir nb", () => {
    expect(formaterTimer(4.5, "en")).toBe("4.50");
    expect(formaterTimer(4.5, "!!")).toBe("4,50");
    expect(formaterTimer(4.5, "")).toBe("4,50");
    expect(formaterTimer(4.5, undefined)).toBe("4,50");
    expect(tallLokale("!!")).toBe("nb");
  });
});

describe("formaterBelop og formaterMengde", () => {
  it("beløp: to desimaler", () => {
    expect(formaterBelop(250, "nb")).toBe("250,00");
    expect(formaterBelop(1234.5, "nb")).toBe(`1${NBSP}234,50`);
  });
  it("mengde: én desimal, to når verdien har hundredeler", () => {
    expect(formaterMengde(2, "nb")).toBe("2,0");
    expect(formaterMengde(2.3, "nb")).toBe("2,3");
    expect(formaterMengde(2.25, "nb")).toBe("2,25");
    expect(formaterMengde(1234.5, "nb")).toBe(`1${NBSP}234,5`);
  });
});

describe("tallICelle: kolonnen bestemmer", () => {
  it("timer to desimaler, mengder én, øvrige to med komma uten tusenskille", () => {
    for (const k of ["timer", "maskintimer", "reisetimer", "overtid"]) expect([k, tallICelle(k, 2.3, "nb")]).toEqual([k, "2,30"]);
    for (const k of ["mengde", "varemengde", "antall"]) expect([k, tallICelle(k, 2.3, "nb")]).toEqual([k, "2,3"]);
    expect(tallICelle("belop", 100, "nb")).toBe("100,00");
    expect(tallICelle("belop", 1234.5, "nb")).toBe("1234,50");
  });
});

describe("VAKT S0: én regel — webens tallformat formaterer ikke selv", () => {
  it("apps/web/src/lib/tallformat.ts kaller shared og har ingen egen toLocaleString/toFixed", () => {
    const web = readFileSync(path.resolve(__dirname, "../../../../apps/web/src/lib/tallformat.ts"), "utf8");
    expect(web).toMatch(/from "@sitedoc\/shared"/);
    expect(web).not.toMatch(/toLocaleString|toFixed|Intl\./);
  });
});

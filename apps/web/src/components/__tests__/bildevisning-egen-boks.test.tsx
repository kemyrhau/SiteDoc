// @vitest-environment jsdom
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import type { ImgHTMLAttributes } from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, cleanup, act } from "@testing-library/react";

// Runde 41 (Kenneth): «bildet er for mye innzoomet. ferdig knappen vises ikke». Testagenten målte
// på lokaltest: visningen er 699 px høy (testpanelet åpent), vinduet 1031 px — `vh` ga et bilde på
// 927 px og klippet toppen med 114 px. Visningen skal måle sin egen boks, ikke vinduet.

vi.mock("@/components/SignertBilde", () => ({
  SignertBilde: ({ url, alt, ...rest }: ImgHTMLAttributes<HTMLImageElement> & { url: string }) => (
    // eslint-disable-next-line @next/next/no-img-element -- testdobbel for SignertBilde
    <img src={url} alt={alt} {...rest} />
  ),
}));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

import { BildeVisning } from "../BildeVisning";

const VINDU = { bredde: 1400, hoyde: 1031 };
let boks = { bredde: 1400, hoyde: 699 };
const RAD = 72; // knapperaden (pt-3 + knapper + pb-6)
let observatorer: Array<() => void> = [];

beforeEach(() => {
  boks = { bredde: 1400, hoyde: 699 };
  observatorer = [];
  vi.stubGlobal("innerHeight", VINDU.hoyde);
  vi.stubGlobal("innerWidth", VINDU.bredde);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      cb: () => void;
      constructor(cb: () => void) { this.cb = cb; observatorer.push(() => cb()); }
      observe() {}
      disconnect() {}
      unobserve() {}
    },
  );
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    const rad = this.closest("[data-bildevisning]")?.querySelector("[data-knapperad]") ? RAD : 0;
    if (this.hasAttribute("data-bildevisning")) return { width: boks.bredde, height: boks.hoyde, top: 0, left: 0 } as DOMRect;
    if (this.hasAttribute("data-bildeflate")) return { width: boks.bredde, height: boks.hoyde - rad, top: 0, left: 0 } as DOMRect;
    return { width: 0, height: 0, top: 0, left: 0 } as DOMRect;
  });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const felles = { url: "/uploads/o.jpg", alt: "o", antall: 3, indeks: 0, onEndreIndeks: () => {}, onLukk: () => {}, rundt: true };
const px = (s: string) => Number(s.replace("px", ""));

describe("BildeVisning måler sin egen boks", () => {
  it("🔴 sjekklistefeltet med Annoter/Slett: bildet holder seg innenfor boksen over knapperaden", () => {
    const { container } = render(<BildeVisning {...felles} storrelse="felt" handlinger={<button>Annoter</button>} />);
    const foto = container.querySelector<HTMLImageElement>('img[alt="o"]')!;
    expect(foto.style.maxHeight).not.toBe("");
    expect(px(foto.style.maxHeight)).toBeLessThanOrEqual(boks.hoyde - RAD);
    expect(px(foto.style.maxWidth)).toBeLessThanOrEqual(boks.bredde);
    // Ingen vindu-enheter igjen på bildet: de målte 1031, ikke boksen.
    expect(foto.className).not.toMatch(/vh|vw/);
    // Knapperaden er en egen rad i boksen, aldri inne i den klippede bildeflaten.
    const rad = container.querySelector("[data-knapperad]")!;
    expect(rad.closest("[data-bildeflate]")).toBeNull();
    expect(rad.className).toContain("shrink-0");
  });

  it("🔴 bildesiden: bildet er inntil 75 % av boksen, ikke av vinduet", () => {
    const { container } = render(<BildeVisning {...felles} />);
    const foto = container.querySelector<HTMLImageElement>('img[alt="o"]')!;
    expect(px(foto.style.maxHeight)).toBe(Math.floor(boks.hoyde * 0.75));
  });

  it("følger boksen når den endres (testpanelet minimeres: 699 → 999)", () => {
    const { container } = render(<BildeVisning {...felles} storrelse="felt" handlinger={<button>Annoter</button>} />);
    const foto = () => container.querySelector<HTMLImageElement>('img[alt="o"]')!;
    const for_ = px(foto().style.maxHeight);
    boks = { bredde: 1400, hoyde: 999 };
    act(() => observatorer.forEach((o) => o()));
    expect(px(foto().style.maxHeight)).toBeGreaterThan(for_);
    expect(px(foto().style.maxHeight)).toBeLessThanOrEqual(999 - RAD);
  });

  it("stort vindu: feltet viser bildet som før (90 % av høyden)", () => {
    boks = { bredde: 1400, hoyde: 1031 };
    const { container } = render(<BildeVisning {...felles} storrelse="felt" />);
    expect(px(container.querySelector<HTMLImageElement>('img[alt="o"]')!.style.maxHeight)).toBe(Math.floor(1031 * 0.9));
  });
});

describe("editoren (BildeAnnotering) har ingen vindu-enheter", () => {
  it("Avbryt/Ferdig i toppraden og verktøyraden ligger i boksen; tegneflaten måler seg selv", () => {
    const kilde = readFileSync(resolve(__dirname, "../rapportobjekter/BildeAnnotering.tsx"), "utf8");
    expect(kilde).not.toMatch(/\d+vh|\d+vw|100dvh|h-screen/);
    expect(kilde).toContain('className="fixed inset-0 z-50 flex flex-col bg-black"');
    expect(kilde).toContain('<div className="relative min-h-0 flex-1">');
  });
});

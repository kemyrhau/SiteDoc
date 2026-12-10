// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { useRef } from "react";
import { KolonneVelger, beregnVelgerPlass } from "@/components/ui/KolonneVelger";

/**
 * RETUR 4 (Kenneth 2026-12-10, runde 55 steg 1: «når velg parameter benyttes. da er en del av valgene skjult
 * nederst»). Målt rotårsak i attesteringen: velgeren hadde ingen posisjonert forelder, så `top-full`
 * ble regnet fra hele vinduet (top 772 px i et 768 px høyt vindu) — alle valgene lå under skjermkanten.
 * Nå står panelet fast i vinduet, regnet fra knappen, og er aldri høyere enn plassen som er igjen.
 */
const vindu = (hoyde: number, bredde = 1024) => ({ hoyde, bredde });

describe("beregnVelgerPlass — innenfor vinduet", () => {
  it("🔴 knapp øverst: åpner nedover, høyden er plassen under knappen", () => {
    const p = beregnVelgerPlass({ top: 100, bottom: 130, left: 300 }, vindu(768));
    expect(p).toEqual({ left: 300, top: 138, maxHeight: 768 - 130 - 16, retning: "ned" });
    expect(p.top! + p.maxHeight).toBeLessThanOrEqual(768);
  });

  it("🔴 knapp langt nede: åpner oppover, høyden er plassen over knappen", () => {
    const p = beregnVelgerPlass({ top: 600, bottom: 630, left: 300 }, vindu(768));
    expect(p).toEqual({ left: 300, bottom: 768 - 600 + 8, maxHeight: 600 - 16, retning: "opp" });
    expect(768 - p.bottom! - p.maxHeight).toBeGreaterThanOrEqual(0);
  });

  it("🔴 lavt vindu (500 px): panelet går aldri utenfor, uansett hvor knappen står", () => {
    for (const top of [40, 150, 240, 300, 460]) {
      const p = beregnVelgerPlass({ top, bottom: top + 30, left: 10 }, vindu(500));
      const ovre = p.retning === "ned" ? p.top! : 500 - p.bottom! - p.maxHeight;
      expect(ovre, String(top)).toBeGreaterThanOrEqual(0);
      expect(ovre + p.maxHeight, String(top)).toBeLessThanOrEqual(500);
    }
  });

  it("knapp ved høyre kant: panelet flyttes inn så hele bredden synes", () => {
    expect(beregnVelgerPlass({ top: 100, bottom: 130, left: 900 }, vindu(768, 1024)).left).toBe(1024 - 340 - 8);
  });
});

describe("KolonneVelger — fast plassering fra knappen", () => {
  afterEach(() => cleanup());
  const grupper = [{ id: "g", navn: "G", felter: Array.from({ length: 40 }, (_, i) => ({ id: `k${i}`, navn: `Kolonne ${i}` })) }];

  function Side() {
    const knapp = useRef<HTMLButtonElement>(null);
    return (
      <div>
        <button ref={knapp}>Velg parameter</button>
        <div>
          <KolonneVelger apen onLukk={() => {}} aktive={new Set()} onToggle={() => {}} grupper={grupper}
            sokPlaceholder="Søk" nullstillTekst="Nullstill" okTekst="OK" anker={knapp} />
        </div>
      </div>
    );
  }

  it("🔴 panelet er `fixed`, får høyde etter plassen og lista ruller inne i panelet", () => {
    Object.defineProperty(window, "innerHeight", { value: 600, configurable: true });
    const orig = HTMLElement.prototype.getBoundingClientRect;
    HTMLElement.prototype.getBoundingClientRect = function () {
      return this.tagName === "BUTTON" && this.textContent === "Velg parameter"
        ? ({ top: 450, bottom: 480, left: 20, right: 120, width: 100, height: 30, x: 20, y: 450 } as DOMRect)
        : orig.call(this);
    };
    try {
      const { container } = render(<Side />);
      const panel = container.querySelector("[data-kolonnevelger]") as HTMLElement;
      expect(panel.className).toMatch(/\bfixed\b/);
      expect(panel.className).not.toMatch(/top-full|max-h-\[70vh\]/);
      // Mer plass over (450) enn under (120): åpner oppover og er aldri høyere enn plassen over.
      expect(panel.getAttribute("data-kolonnevelger")).toBe("opp");
      expect(panel.style.maxHeight).toBe(`${450 - 16}px`);
      expect(panel.style.bottom).toBe(`${600 - 450 + 8}px`);
      expect(panel.querySelector(".overflow-y-auto")).toBeTruthy();
    } finally {
      HTMLElement.prototype.getBoundingClientRect = orig;
    }
  });
});

describe("RETUR 4 — nummerkolonnene er brede nok til et helt nummer", () => {
  it("🔴 SiteDoc-nr ≥ 144 px, Eksternt ≥ 115 px, Internt ≥ 80 px (målt: 14 px tekst + 16 px celleluft)", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const kilde = readFileSync(resolve(__dirname, "../components/attestering/AttesteringTabell.tsx"), "utf8");
    const blokk = kilde.slice(kilde.indexOf("const ATTESTERING_BREDDE"));
    const b = (k: string) => Number(new RegExp(`\\n  ${k}: (\\d+),`).exec(blokk)![1]);
    expect(b("sitedocNr")).toBeGreaterThanOrEqual(144);
    expect(b("eksterntProsjektnr")).toBeGreaterThanOrEqual(115);
    expect(b("prosjektnummer")).toBeGreaterThanOrEqual(80);
  });
});

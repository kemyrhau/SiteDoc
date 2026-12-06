// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import type { ImgHTMLAttributes } from "react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { render, cleanup } from "@testing-library/react";
import type { AnnoteringsLag } from "@sitedoc/shared";

/**
 * Én fil pr. annotert bilde (A2, `docs/claude/annotering-ett-bilde-plan.md`): web viser laget som
 * SVG oppå originalen. Uten lag er DOM-en den samme som før (ingen synlig endring for gamle bilder).
 */

vi.mock("@/components/SignertBilde", () => ({
  SignertBilde: ({ url, alt, ...rest }: ImgHTMLAttributes<HTMLImageElement> & { url: string }) => (
    // eslint-disable-next-line @next/next/no-img-element -- testdobbel for SignertBilde
    <img src={url} alt={alt} {...rest} />
  ),
}));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

import { AnnotertBilde } from "../AnnotertBilde";
import { BildeVisning } from "../BildeVisning";

afterEach(cleanup);

const LAG: AnnoteringsLag = {
  fabricVersion: "5.3.1",
  bredde: 400,
  hoyde: 300,
  objekter: [{ type: "circle", left: 10, top: 10, radius: 20, stroke: "#ef4444", strokeWidth: 3, fill: "" }],
};
const overlegg = (c: HTMLElement) => c.querySelector<HTMLImageElement>("img[data-annoteringslag]");

describe("AnnotertBilde", () => {
  it("uten lag: bare fotoet, ingen ramme (samme DOM som SignertBilde)", () => {
    const { container } = render(<AnnotertBilde url="/uploads/a.jpg" alt="a" className="h-full w-full object-cover" />);
    expect(container.querySelector("[data-annotert]")).toBeNull();
    expect(container.querySelectorAll("img")).toHaveLength(1);
    expect(container.querySelector("img")!.className).toBe("h-full w-full object-cover");
  });

  it("med lag: SVG-overlegg som <img> over fotoet, samme object-fit (cover)", () => {
    const { container } = render(
      <AnnotertBilde url="/uploads/o.jpg" lag={LAG} alt="o" rammeKlasse="block h-full w-full" className="h-full w-full object-cover" />,
    );
    const ramme = container.querySelector<HTMLElement>("[data-annotert]")!;
    expect(ramme.className).toBe("relative block h-full w-full");
    const o = overlegg(container)!;
    expect(o.getAttribute("src")).toMatch(/^data:image\/svg\+xml;charset=utf-8,/);
    expect(decodeURIComponent(o.getAttribute("src")!)).toContain("<circle");
    expect(o.style.objectFit).toBe("cover");
    expect(o.getAttribute("aria-hidden")).toBe("true");
    expect(container.querySelector('img[alt="o"]')!.className).toContain("block");
  });

  it("med lag og object-contain: overlegget bruker contain", () => {
    const { container } = render(<AnnotertBilde url="/uploads/o.jpg" lag={LAG} alt="o" className="max-h-[90vh] object-contain" />);
    expect(overlegg(container)!.style.objectFit).toBe("contain");
  });

  it("lag uten url: ingen flytende piler uten foto", () => {
    const { container } = render(<AnnotertBilde url={null} lag={LAG} alt="o" />);
    expect(overlegg(container)).toBeNull();
  });
});

describe("BildeVisning med lag", () => {
  const felles = { url: "/uploads/o.jpg", alt: "o", antall: 1, indeks: 0, onEndreIndeks: () => {}, onLukk: () => {}, rundt: true };

  it("lag → overlegg i fullskjerm (zoom og uten zoom)", () => {
    for (const zoom of [true, false]) {
      const { container, unmount } = render(<BildeVisning {...felles} lag={LAG} zoom={zoom} />);
      expect(overlegg(container)).not.toBeNull();
      unmount();
    }
  });

  it("uten lag → ingen overlegg (som før)", () => {
    const { container } = render(<BildeVisning {...felles} />);
    expect(overlegg(container)).toBeNull();
  });
});

describe("vakt: visningsstedene for vedlegg går gjennom visningsBilde", () => {
  // Et nytt visningssted som tegner `v.url` rått, ville vise originalen UTEN piler i ny modell.
  const kilde = (sti: string) => readFileSync(join(__dirname, "..", sti), "utf8");

  it("feltet (filmrull, fullskjerm, utskrift) og rapportvisningen", () => {
    const felt = kilde("rapportobjekter/FeltDokumentasjon.tsx");
    expect(felt.match(/visningsBilde\(/g)).toHaveLength(3);
    expect(felt).not.toMatch(/SignertBilde/);
    const rapport = kilde("RapportObjektVisning.tsx");
    // Hjelperen `visVedlegg` (TS2589-vern) + to visningssteder.
    expect(rapport).toContain("visningsBilde(v as unknown as AnnoterbartVedlegg)");
    expect(rapport.match(/\{\.\.\.visVedlegg\(bilde\)\}/g)).toHaveLength(2);
    expect(rapport).not.toMatch(/<SignertBilde/);
  });
});

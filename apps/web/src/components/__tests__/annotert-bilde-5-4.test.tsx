// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import type { ImgHTMLAttributes } from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, cleanup } from "@testing-library/react";
import type { AnnoteringsLag } from "@sitedoc/shared";

// 5:4-plassen viser hele bildet (contain, Kenneth 2026-12-05). Annoteringslaget ligger oppå som
// SVG-<img> (A2, annotering-ett-bilde-plan.md:49): pilen skal stå på samme sted i bildet som i
// editoren og ikke forskyves av luften på sidene av et stående bilde.

vi.mock("@/components/SignertBilde", () => ({
  SignertBilde: ({ url, alt, ...rest }: ImgHTMLAttributes<HTMLImageElement> & { url: string }) => (
    // eslint-disable-next-line @next/next/no-img-element -- testdobbel for SignertBilde
    <img src={url} alt={alt} {...rest} />
  ),
}));

import { AnnotertBilde } from "../AnnotertBilde";

afterEach(cleanup);

/** Rektangelet `object-fit` tegner et bilde (naturlig nb×nh) i i en ramme rb×rh. */
function tegnes(fit: "contain" | "cover", rb: number, rh: number, nb: number, nh: number) {
  const s = fit === "contain" ? Math.min(rb / nb, rh / nh) : Math.max(rb / nb, rh / nh);
  const b = nb * s;
  const h = nh * s;
  return { x: (rb - b) / 2, y: (rh - h) / 2, b, h };
}
/** Et punkt (andel av bildet) → piksel i rammen. */
const iRammen = (r: ReturnType<typeof tegnes>, ax: number, ay: number) => [r.x + ax * r.b, r.y + ay * r.h];

// Stående foto 3000×4000; editoren la lerretet som fotoet skalert likt (annoterings-html.ts
// `skala = min(maxW/img.width, maxH/img.height)`), så laget har fotoets sideforhold.
const FOTO = { b: 3000, h: 4000 };
const LAG: AnnoteringsLag = {
  fabricVersion: "5.3.1",
  bredde: 375,
  hoyde: 500,
  objekter: [{ type: "line", x1: 300, y1: 100, x2: 340, y2: 60, stroke: "#ef4444", strokeWidth: 3 }],
};
const RAMME = { b: 500, h: 400 }; // 5:4

describe("annotert bilde i 5:4-plassen (contain)", () => {
  it("pilspissen havner på samme piksel i fotoet og i laget", () => {
    const foto = tegnes("contain", RAMME.b, RAMME.h, FOTO.b, FOTO.h);
    const lag = tegnes("contain", RAMME.b, RAMME.h, LAG.bredde, LAG.hoyde);
    // Pilspissen (300, 100) i laget = (2400, 800) i fotoet = samme andel.
    const iLaget = iRammen(lag, 300 / LAG.bredde, 100 / LAG.hoyde);
    const iFotoet = iRammen(foto, 2400 / FOTO.b, 800 / FOTO.h);
    expect(iLaget[0]).toBeCloseTo(iFotoet[0]!, 6);
    expect(iLaget[1]).toBeCloseTo(iFotoet[1]!, 6);
    // Luft på sidene: fotoet starter ikke i rammens kant, og laget følger med.
    expect(foto.x).toBeGreaterThan(0);
    expect(lag.x).toBeCloseTo(foto.x, 6);
  });

  it("negativkontroll: laget med cover over et foto med contain forskyver pilen", () => {
    const foto = tegnes("contain", RAMME.b, RAMME.h, FOTO.b, FOTO.h);
    const lag = tegnes("cover", RAMME.b, RAMME.h, LAG.bredde, LAG.hoyde);
    const iLaget = iRammen(lag, 300 / LAG.bredde, 100 / LAG.hoyde);
    const iFotoet = iRammen(foto, 0.8, 0.2);
    expect(Math.abs(iLaget[0]! - iFotoet[0]!)).toBeGreaterThan(10);
  });

  it("rapportflatens props: overlegget bruker contain og dekker fotoets 5:4-boks", () => {
    const { container } = render(
      <AnnotertBilde
        url="/uploads/o.jpg"
        lag={LAG}
        alt="o"
        rammeKlasse="block w-full"
        className="w-full rounded border border-gray-200 bg-gray-50 object-contain"
        style={{ aspectRatio: "5/4" }}
      />,
    );
    const ramme = container.querySelector<HTMLElement>("[data-annotert]")!;
    expect(ramme.className).toBe("relative block w-full");
    const foto = container.querySelector<HTMLImageElement>('img[alt="o"]')!;
    expect(foto.style.aspectRatio).toBe("5/4");
    expect(foto.className).toMatch(/(^|\s)block(\s|$)/);
    const o = container.querySelector<HTMLImageElement>("img[data-annoteringslag]")!;
    expect(o.style.objectFit).toBe("contain");
    expect(o.className).toContain("absolute inset-0 h-full w-full");
    // Overlegget må være gjennomsiktig: bakgrunnen (bg-gray-50) hører bare til fotoet.
    expect(o.className).not.toContain("bg-");
  });

  it("rapportflatene sender AnnotertBilde med object-contain i 5:4", () => {
    const les = (rel: string) => readFileSync(resolve(__dirname, "..", rel), "utf8");
    for (const [fil, antall] of [["RapportObjektVisning.tsx", 2], ["rapportobjekter/FeltDokumentasjon.tsx", 1]] as const) {
      const treff = les(fil).match(/<AnnotertBilde[^>]*?rammeKlasse="block w-full"\s+className="[^"]*object-contain"\s+style=\{\{ aspectRatio: "5\/4" \}\}/g);
      expect(treff?.length ?? 0).toBe(antall);
    }
  });

  it("bildeoversiktens utskrift: laget arver contain og har gjennomsiktig bakgrunn", () => {
    const kilde = readFileSync(resolve(__dirname, "../../app/dashbord/[prosjektId]/bilder/page.tsx"), "utf8");
    expect(kilde).toMatch(/\.bilde img \{[^}]*object-fit: contain;[^}]*\}/);
    const lagRegel = kilde.match(/\.bilde \.foto img\.lag \{[^}]*\}/)?.[0] ?? "";
    expect(lagRegel).toContain("inset: 0");
    expect(lagRegel).toContain("background: transparent");
    expect(lagRegel).not.toContain("cover");
  });
});

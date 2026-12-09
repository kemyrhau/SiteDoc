// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import type { ImgHTMLAttributes, ReactNode } from "react";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";

/**
 * ORDRE 2026-12-04 «Bildevisning i sjekkliste» (Kontrollør-RETUR pkt 1). FASIT: «se og zoome inn på
 * bildene uten annotering» / «bla fra bilde til bilde og bakover igjen» / «zoome inn på et bilde som
 * ikke er i annoteringsmodus». Render-test av den felles visningen og bildesiden.
 */

vi.mock("@/components/SignertBilde", () => ({
  SignertBilde: ({ url, alt, ...rest }: ImgHTMLAttributes<HTMLImageElement> & { url: string }) => (
    // eslint-disable-next-line @next/next/no-img-element -- testdobbel for SignertBilde
    <img src={url} alt={alt} {...rest} />
  ),
}));

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (k: string, o?: Record<string, unknown>) => (o ? `${k}:${JSON.stringify(o)}` : k),
  }),
}));

import { BildeVisning, type BildeVisningProps } from "../BildeVisning";
import { BildeLightbox, type LightboxBilde } from "../BildeLightbox";

afterEach(cleanup);

function vis(p: Partial<BildeVisningProps> = {}) {
  const onEndreIndeks = vi.fn();
  const onLukk = vi.fn();
  const props: BildeVisningProps = {
    url: "/uploads/b.jpg",
    alt: "b.jpg",
    antall: 3,
    indeks: 1,
    onEndreIndeks,
    onLukk,
    rundt: true,
    ...p,
  };
  const r = render(<BildeVisning {...props} />);
  return { ...r, onEndreIndeks, onLukk, props };
}

/** Transformen på bildets zoom-flate (forelderen til <img>). */
const transform = () => (screen.getByAltText("b.jpg").parentElement as HTMLElement).style.transform;
const skala = () => Number(/scale\(([\d.]+)\)/.exec(transform())?.[1] ?? "NaN");
const tast = (key: string) => fireEvent.keyDown(window, { key });

describe("BildeVisning — bla", () => {
  it("«n / N» vises øverst som standard", () => {
    vis();
    expect(screen.getByText(`bildevisning.teller:${JSON.stringify({ n: 2, antall: 3 })}`)).toBeTruthy();
  });

  it("→ blar fram og ← blar tilbake", () => {
    const { onEndreIndeks } = vis();
    tast("ArrowRight");
    expect(onEndreIndeks).toHaveBeenLastCalledWith(2);
    tast("ArrowLeft");
    expect(onEndreIndeks).toHaveBeenLastCalledWith(0);
  });

  it("‹ › blar; rundt: siste → første og første → siste", () => {
    const sist = vis({ indeks: 2 });
    fireEvent.click(screen.getByLabelText("bildevisning.neste"));
    expect(sist.onEndreIndeks).toHaveBeenLastCalledWith(0);
    cleanup();
    const forst = vis({ indeks: 0 });
    fireEvent.click(screen.getByLabelText("bildevisning.forrige"));
    expect(forst.onEndreIndeks).toHaveBeenLastCalledWith(2);
  });

  it("uten rundt: stopper i endene (ingen knapp, piltast gjør ingenting)", () => {
    const { onEndreIndeks } = vis({ indeks: 2, rundt: false });
    expect(screen.queryByLabelText("bildevisning.neste")).toBeNull();
    expect(screen.getByLabelText("bildevisning.forrige")).toBeTruthy();
    tast("ArrowRight");
    expect(onEndreIndeks).not.toHaveBeenCalled();
    tast("ArrowLeft");
    expect(onEndreIndeks).toHaveBeenLastCalledWith(1);
  });

  it("Esc lukker", () => {
    const { onLukk } = vis();
    tast("Escape");
    expect(onLukk).toHaveBeenCalledTimes(1);
  });

  it("tastatur={false}: ←/→/Esc gjør ingenting (annoteringen ligger over)", () => {
    const { onLukk, onEndreIndeks } = vis({ tastatur: false });
    tast("Escape");
    tast("ArrowRight");
    tast("ArrowLeft");
    expect(onLukk).not.toHaveBeenCalled();
    expect(onEndreIndeks).not.toHaveBeenCalled();
  });
});

describe("BildeVisning — zoom", () => {
  it("zoom er på som standard; + zoomer inn, − og Tilpass tilbake", () => {
    vis();
    expect(skala()).toBe(1);
    fireEvent.click(screen.getByLabelText("bildevisning.zoomInn"));
    expect(skala()).toBeGreaterThan(1);
    fireEvent.click(screen.getByLabelText("bildevisning.tilpass"));
    expect(skala()).toBe(1);
  });

  it("musehjul opp zoomer inn", () => {
    const { container } = vis();
    fireEvent.wheel(container.firstChild as HTMLElement, { deltaY: -300 });
    expect(skala()).toBeGreaterThan(1);
  });

  it("bildebytte nullstiller zoomen", () => {
    const { rerender, props } = vis();
    fireEvent.click(screen.getByLabelText("bildevisning.zoomInn"));
    expect(skala()).toBeGreaterThan(1);
    rerender(<BildeVisning {...props} indeks={2} />);
    expect(skala()).toBe(1);
  });

  it("zoom={false}: ingen zoom-knapper, hjulet gjør ingenting", () => {
    const { container } = vis({ zoom: false });
    expect(screen.queryByLabelText("bildevisning.zoomInn")).toBeNull();
    fireEvent.wheel(container.firstChild as HTMLElement, { deltaY: -300 });
    expect(screen.getByAltText("b.jpg").parentElement?.style.transform ?? "").toBe("");
  });
});

describe("BildeVisning — knapper over bildet, knapperad under (runde 39 steg 3 + funn A)", () => {
  it("bildet ligger i en klippet flate; knapper og piler ligger etter den, på z-20", () => {
    const { container } = vis({ handlinger: <button>{"felt.annoter"}</button> });
    const flate = container.querySelector("[data-bildeflate]") as HTMLElement;
    expect(flate.className).toContain("overflow-hidden");
    expect(flate.contains(screen.getByAltText("b.jpg"))).toBe(true);
    for (const navn of ["bildevisning.zoomInn", "bildevisning.forrige", "bildevisning.neste", "bildevisning.lukk"]) {
      const knapp = screen.getByLabelText(navn);
      expect(flate.contains(knapp)).toBe(false);
      // Etter bildeflaten i DOM-en og på et høyere lag.
      expect(flate.compareDocumentPosition(knapp) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect((knapp.closest(".z-20") ?? knapp).className).toContain("z-20");
    }
  });

  it("handlinger står i en egen rad under bildet (ikke over det, ikke helt i kanten)", () => {
    const { container } = vis({ handlinger: <button>{"felt.annoter"}</button> });
    const rad = container.querySelector("[data-knapperad]") as HTMLElement;
    const flate = container.querySelector("[data-bildeflate]") as HTMLElement;
    expect(rad.contains(screen.getByText("felt.annoter"))).toBe(true);
    expect(flate.contains(rad)).toBe(false);
    expect(rad.className).not.toMatch(/\babsolute\b/);
    expect(rad.className).toContain("safe-area-inset-bottom");
    expect(flate.compareDocumentPosition(rad) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  // 90 % av visningens egen boks (målt, runde 41) — størrelsen testes i bildevisning-egen-boks.test.tsx.
  it("uten handlinger: ingen knapperad; umålt boks (0 px) gir aldri et bilde på 0 px", () => {
    const { container } = vis({ storrelse: "felt" });
    expect(container.querySelector("[data-knapperad]")).toBeNull();
    expect(screen.getByAltText("b.jpg").style.maxHeight).toBe("100%");
  });
});

describe("BildeLightbox (bildesiden)", () => {
  const bilder: LightboxBilde[] = [0, 1, 2].map((i) => ({
    id: `b${i}`,
    fileUrl: `/uploads/b${i}.jpg`,
    fileName: `b${i}.jpg`,
    createdAt: "2026-12-04T10:00:00.000Z",
    gpsLat: 69.65432,
    gpsLng: 18.95678,
    parentType: "sjekkliste",
    parentId: "s1",
    parentLabel: "BLD3 Byggelerers dagbok",
    prosjektId: "p1",
  }));

  it("metadata vises, zoom-knapper finnes, ingen teller øverst, stopper i endene", () => {
    const onEndreIndex = vi.fn();
    render(<BildeLightbox bilder={bilder} aktivIndex={2} onLukk={vi.fn()} onEndreIndex={onEndreIndex} />);
    expect(screen.getByText("b2.jpg")).toBeTruthy();
    expect(screen.getByText("69.65432, 18.95678")).toBeTruthy();
    expect(screen.getByText("BLD3 Byggelerers dagbok").closest("a")?.getAttribute("href")).toBe(
      "/dashbord/p1/sjekklister?sjekkliste=s1",
    );
    expect(screen.getByText("3 / 3")).toBeTruthy();
    expect(screen.queryByText(/bildevisning\.teller/)).toBeNull();
    expect(screen.getByLabelText("bildevisning.zoomInn")).toBeTruthy();
    expect(screen.queryByText("felt.annoter")).toBeNull();
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(onEndreIndex).not.toHaveBeenCalled();
  });
});

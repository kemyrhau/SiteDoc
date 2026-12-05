// @vitest-environment jsdom
/**
 * Runde 41 (Kenneth: «ferdig knappen vises ikke»): Avbryt og Ferdig er fylte knapper som synes også
 * deaktivert. Mens bildet laster står «Laster...». Kontrast ≥ 4,5:1 (WCAG AA) i hver tilstand,
 * regnet fra Tailwind-paletten for klassene komponenten faktisk bruker.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, act, cleanup } from "@testing-library/react";
import colors from "tailwindcss/colors";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
vi.mock("@/lib/trpc", () => ({ trpc: { useUtils: () => ({}) } }));
vi.mock("@/lib/hentMedFornyelse", () => ({ hentMedFornyelse: vi.fn() }));
vi.mock("@/components/SignertBilde", () => ({ byggBildeSrc: (u: string) => u }));

import { BildeAnnotering, ANNOTERING_KNAPP } from "../BildeAnnotering";

function hex(navn: string): string {
  if (navn === "white") return "#ffffff";
  const [farge, nyanse] = navn.split("-") as [string, string];
  return (colors as unknown as Record<string, Record<string, string>>)[farge]![nyanse]!;
}
function luminans(h: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) =>
    c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4,
  ) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function kontrast(a: string, b: string): number {
  const [l1, l2] = [luminans(hex(a)), luminans(hex(b))].sort((x, y) => y - x) as [number, number];
  return (l1 + 0.05) / (l2 + 0.05);
}

afterEach(cleanup);

describe("annoteringseditorens Avbryt/Ferdig", () => {
  it.each(Object.entries(ANNOTERING_KNAPP))("%s: tekst mot bakgrunn ≥ 4,5:1, og klassene bruker de fargene", (_n, k) => {
    expect(kontrast(k.tekst, k.bakgrunn)).toBeGreaterThanOrEqual(4.5);
    expect(k.klasse.split(" ")).toEqual(expect.arrayContaining([`bg-${k.bakgrunn}`, `text-${k.tekst}`]));
  });

  it("mens bildet laster: Ferdig er en fylt, deaktivert knapp med «Laster...»; etter bildeLastet: aktiv Ferdig", async () => {
    const { container } = render(<BildeAnnotering bildeUrl="/uploads/privat/a.jpg" onFerdig={() => {}} onAvbryt={() => {}} />);
    const avbryt = screen.getByText("handling.avbryt");
    expect(avbryt.className).toContain(ANNOTERING_KNAPP.avbryt.klasse);
    const lasterKnapp = screen.getByText("handling.laster") as HTMLButtonElement;
    expect(lasterKnapp.disabled).toBe(true);
    expect(lasterKnapp.className).toContain(ANNOTERING_KNAPP.ferdigAv.klasse);

    const iframe = container.querySelector("iframe")!;
    await act(async () => {
      window.dispatchEvent(new MessageEvent("message", { data: JSON.stringify({ type: "bildeLastet" }), source: iframe.contentWindow }));
    });
    const ferdig = screen.getByText("handling.ferdig") as HTMLButtonElement;
    expect(ferdig.disabled).toBe(false);
    expect(ferdig.className).toContain(ANNOTERING_KNAPP.ferdig.klasse);
    expect(screen.queryByText("handling.laster")).toBeNull();
  });

  it("bildet kunne ikke åpnes: Ferdig står deaktivert med sin egen tekst, ikke «Laster...»", async () => {
    const { container } = render(<BildeAnnotering bildeUrl="/uploads/privat/a.jpg" onFerdig={() => {}} onAvbryt={() => {}} />);
    const iframe = container.querySelector("iframe")!;
    await act(async () => {
      window.dispatchEvent(new MessageEvent("message", { data: JSON.stringify({ type: "bildeFeil" }), source: iframe.contentWindow }));
    });
    const ferdig = screen.getByText("handling.ferdig") as HTMLButtonElement;
    expect(ferdig.disabled).toBe(true);
    expect(screen.queryByText("handling.laster")).toBeNull();
  });
});

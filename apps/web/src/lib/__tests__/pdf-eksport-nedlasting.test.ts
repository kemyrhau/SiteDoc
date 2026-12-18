// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { FANE_LEVETID_MS, apnePdfFane, lastNedBase64, lukkPdfFane, visPdfIFane } from "../pdf-eksport-nedlasting";

/**
 * Ordre (34): blob-URL-en må leve til nettleseren har startet nedlastingen — å trekke
 * den tilbake i samme tikk som `click()` kan avbryte nedlastingen (Safari/WebKit).
 * Tomt utvalg (melding, ingen render) testes i api: `pdf-eksport-utfall.integration.test.ts`.
 */

describe("lastNedBase64", () => {
  const revoke = vi.fn();
  let klikket: HTMLAnchorElement | null = null;

  beforeEach(() => {
    vi.useFakeTimers();
    revoke.mockReset();
    klikket = null;
    // jsdom mangler createObjectURL/revokeObjectURL.
    (globalThis.URL as unknown as Record<string, unknown>).createObjectURL = () => "blob:falsk";
    (globalThis.URL as unknown as Record<string, unknown>).revokeObjectURL = revoke;
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      klikket = this;
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("klikker en lenke med filnavnet og blob-URL-en", () => {
    lastNedBase64(btoa("%PDF-1.4"), "SiteDoc-Timerapport.pdf", "application/pdf");
    expect(klikket?.download).toBe("SiteDoc-Timerapport.pdf");
    expect(klikket?.href).toBe("blob:falsk");
    expect(document.body.contains(klikket)).toBe(false);
  });

  it("trekker ikke blob-URL-en tilbake i samme tikk som klikket", () => {
    lastNedBase64(btoa("%PDF-1.4"), "x.pdf", "application/pdf");
    expect(revoke).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(revoke).toHaveBeenCalledWith("blob:falsk");
  });
});

/** Ordre 2026-12-12 (Kenneth: «ja, PDF i ny fane»). */
describe("PDF i ny fane", () => {
  const revoke = vi.fn();
  beforeEach(() => {
    vi.useFakeTimers();
    revoke.mockReset();
    (globalThis.URL as unknown as Record<string, unknown>).createObjectURL = () => "blob:fane";
    (globalThis.URL as unknown as Record<string, unknown>).revokeObjectURL = revoke;
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const lagFane = () => {
    const lyttere: Array<() => void> = [];
    const fane = {
      closed: false,
      opener: {} as unknown,
      location: { href: "about:blank" },
      close: vi.fn(() => { fane.closed = true; }),
      addEventListener: vi.fn((type: string, fn: () => void) => { if (type === "load") lyttere.push(fn); }),
      last: () => lyttere.forEach((fn) => fn()),
    };
    return fane;
  };

  it("apnePdfFane åpner en tom fane og kutter opener (fanen beholdes)", () => {
    const fane = lagFane();
    const open = vi.spyOn(window, "open").mockReturnValue(fane as unknown as Window);
    expect(apnePdfFane()).toBe(fane);
    expect(open).toHaveBeenCalledWith("", "_blank");
    expect(fane.opener).toBeNull();
  });

  it("apnePdfFane gir null når nettleseren blokkerer eller kaster", () => {
    vi.spyOn(window, "open").mockReturnValue(null);
    expect(apnePdfFane()).toBeNull();
    vi.spyOn(window, "open").mockImplementation(() => { throw new Error("blokkert"); });
    expect(apnePdfFane()).toBeNull();
  });

  it("visPdfIFane setter blob-URL-en i fanen og frigjør den når fanen har lastet", () => {
    const fane = lagFane();
    visPdfIFane(fane as unknown as Window, btoa("%PDF-1.4"));
    expect(fane.location.href).toBe("blob:fane");
    expect(revoke).not.toHaveBeenCalled();
    fane.last();
    expect(revoke).toHaveBeenCalledWith("blob:fane");
    vi.runAllTimers();
    expect(revoke).toHaveBeenCalledTimes(1);
  });

  it("visPdfIFane frigjør blob-URL-en etter levetiden når load aldri kommer", () => {
    const fane = lagFane();
    visPdfIFane(fane as unknown as Window, btoa("%PDF-1.4"));
    vi.advanceTimersByTime(FANE_LEVETID_MS - 1);
    expect(revoke).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(revoke).toHaveBeenCalledWith("blob:fane");
  });

  it("lukkPdfFane lukker en åpen fane, og tåler null og en fane som alt er lukket", () => {
    const fane = lagFane();
    lukkPdfFane(fane as unknown as Window);
    expect(fane.close).toHaveBeenCalledTimes(1);
    lukkPdfFane(fane as unknown as Window);
    expect(fane.close).toHaveBeenCalledTimes(1);
    expect(() => lukkPdfFane(null)).not.toThrow();
  });
});

// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Runde } from "../schema";
import { HØYDE_FELT, Testpanel } from "../Testpanel";
import { minneLagring, renderPanel, HØYT_VINDU, settVindushøyde } from "./panelOppsett";

// Vekst under taket måles i et høyt vindu (panelOppsett: settVindushøyde).
let tilbakeVindu: () => void = () => {};
beforeEach(() => {
  tilbakeVindu = settVindushøyde(HØYT_VINDU);
});
afterEach(() => tilbakeVindu());

/**
 * Ordre 2026-11-29 TESTPANEL-RETTING (runde 13 steg 6).
 * T1 — Kenneth 2026-11-29: «merknadvinduet er ikke aktivt. jeg kan ikke skrive der». Merknad og
 *      forbedring kan alltid skrives; bare Godkjent/Avvik og Neste låses til agenten er ferdig.
 * T2 — panelet melder sin synlige høyde i `--sitedoc-bunn-dekket` (kontrakt for useFlytendeListe).
 *      jsdom har ikke layout: høyden leses fra panelets style.height via getBoundingClientRect.
 */

vi.mock("next/navigation", () => ({ usePathname: () => "/dashbord/timer/mine" }));

type Status = Runde["steg"][number]["status"];
const lagRunde = (status: Status, pause = false): Runde => ({
  runde: "r13",
  hash: "5c2a91e0",
  pause,
  steg: [
    {
      nr: 1,
      hvaTestes: "Steg 1",
      handling: "Åpne vinduet",
      forventet: "Vinduet vises",
      agentSa: status === "venter_kenneth" ? "Vinduet vises" : null,
      agentVurdering: status === "venter_kenneth" ? "godkjent" : null,
      status,
      kenneth: null,
    },
  ],
});

async function vis(runde: Runde) {
  vi.stubGlobal("localStorage", minneLagring());
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ runde }))));
  const r = await renderPanel(<Testpanel />);
  await screen.findByText("Steg 1");
  return r;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.documentElement.removeAttribute("data-testpanel");
});

const merknad = () => screen.getByLabelText("Merknad") as HTMLTextAreaElement;
const forbedring = () => screen.getByLabelText("Forbedring") as HTMLTextAreaElement;
const knapp = (navn: string) => screen.getByRole("button", { name: navn }) as HTMLButtonElement;

describe("VAKTTEST 2026-11-29 (Kenneth: Godkjent steg 6 i testpanelet, runde 13; «merknadvinduet er ikke aktivt. jeg kan ikke skrive der») — T1", () => {
  it.each([
    ["mens agenten kjører", lagRunde("venter_agent")],
    ["før agenten har startet steget", lagRunde("klar")],
    ["under pause mens agenten kjører", lagRunde("venter_agent", true)],
    ["under pause mens Kenneth vurderer", lagRunde("venter_kenneth", true)],
  ])("%s: merknad og forbedring kan skrives og blir stående", async (_navn, runde) => {
    await vis(runde);
    expect(merknad().disabled).toBe(false);
    expect(forbedring().disabled).toBe(false);
    fireEvent.change(merknad(), { target: { value: "Knappen er grå" } });
    fireEvent.change(forbedring(), { target: { value: "Større tekst" } });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 600)); // én poll
    });
    expect(merknad().value).toBe("Knappen er grå");
    expect(forbedring().value).toBe("Større tekst");
  });

  it("mens agenten kjører: Godkjent, Avvik og Neste er fortsatt låst", async () => {
    await vis(lagRunde("venter_agent"));
    fireEvent.change(merknad(), { target: { value: "Feil" } });
    expect(knapp("Godkjent").disabled).toBe(true);
    expect(knapp("Avvik").disabled).toBe(true);
    expect(knapp("Neste").disabled).toBe(true);
  });
});

describe("VAKTTEST 2026-11-29 (Kenneth: Godkjent steg 6 i testpanelet, runde 13) — Ordre 2026-11-29 T2 — panelet melder sin høyde i --sitedoc-bunn-dekket", () => {
  const observert: Array<() => void> = [];
  beforeEach(() => {
    observert.length = 0;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const h = parseFloat(this.style.height) || 0;
      return { height: h, width: 0, top: 0, left: 0, right: 0, bottom: h, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
    });
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(private cb: () => void) {}
        observe() {
          observert.push(this.cb);
        }
        disconnect() {}
        unobserve() {}
      },
    );
  });
  const verdi = () => document.documentElement.style.getPropertyValue("--sitedoc-bunn-dekket");

  it("lik panelhøyden, endres ved minimering og tilbake, borte etter avmontering", async () => {
    const { unmount } = await vis(lagRunde("venter_kenneth"));
    const panel = screen.getByTestId("testpanel");
    expect(verdi()).toBe(panel.style.height);
    expect(verdi()).toBe(`${260 + HØYDE_FELT}px`);
    fireEvent.click(knapp("Minimer"));
    expect(verdi()).toBe("32px");
    fireEvent.click(knapp("Vis"));
    expect(verdi()).toBe(`${260 + HØYDE_FELT}px`);
    expect(observert.length).toBeGreaterThan(0);
    unmount();
    expect(verdi()).toBe("");
  });

  it("ResizeObserver melder ny høyde uten omrendring", async () => {
    await vis(lagRunde("venter_kenneth"));
    const panel = screen.getByTestId("testpanel");
    panel.style.height = "300px";
    observert.at(-1)!();
    expect(verdi()).toBe("300px");
  });
});

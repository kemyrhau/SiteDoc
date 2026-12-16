// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Runde } from "../schema";
import { HØYDE_ÅPEN, HØYDE_FELT, panelTak, Testpanel } from "../Testpanel";
import { minneLagring, renderPanel, settVindushøyde } from "./panelOppsett";

/**
 * Testpanel-høyde (Kenneth 2026-11-27: «modalen er så lang at den ligger bak testpanelet»).
 * Et modalt vindu ligger i top layer og sentreres mot hele viewporten (UA: inset 0,
 * max-height calc(100% - 2em - 6px)). Mens panelet er montert må vinduet holde seg over
 * panelet og rulle inni. jsdom har ikke layout, så testen måler regelen; selve plasseringen
 * er målt i Chromium (lokal-dev.md § Testpanel).
 */

vi.mock("next/navigation", () => ({ usePathname: () => "/dashbord/timer/mine" }));

const RUNDE: Runde = { runde: "hoyde", hash: "e80497c1", steg: [] };
let runde: Runde = RUNDE;
let tilbakeVindu: () => void = () => {};

beforeEach(() => {
  runde = RUNDE;
  tilbakeVindu = settVindushøyde(900);
  vi.stubGlobal("localStorage", minneLagring());
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ runde }))));
});

afterEach(() => {
  cleanup();
  tilbakeVindu();
  vi.unstubAllGlobals();
  document.documentElement.removeAttribute("data-testpanel");
});

/** Deklarasjonene i regelen for `html[data-testpanel] dialog:modal`, uten mellomrom. */
function dialogRegel(css: string): string | null {
  const m = /html\[data-testpanel\]\s+dialog:modal\s*\{([^}]*)\}/.exec(css);
  return m ? (m[1] ?? "").replace(/\s+/g, "") : null;
}

describe("Kenneth: «modalen er så lang at den ligger bak testpanelet»", () => {
  it("høyt SiteDoc-vindu holdes over panelet og ruller inni (bottom + max-height fra --testpanel-h)", async () => {
    await renderPanel(<Testpanel />);
    const panel = await screen.findByTestId("testpanel");
    const css = Array.from(panel.querySelectorAll("style")).map((s) => s.textContent ?? "").join("\n");
    const regel = dialogRegel(css);
    expect(regel).not.toBeNull();
    expect(regel).toContain("bottom:var(--testpanel-h)");
    expect(regel).toContain("max-height:calc(100vh-var(--testpanel-h)-2em-6px)");
    expect(document.documentElement.hasAttribute("data-testpanel")).toBe(true);
  });

  it("fullskjerm-overlegg (fixed inset-0, f.eks. bildevisningen) løftes over panelet (runde 39 funn A)", async () => {
    await renderPanel(<Testpanel />);
    const panel = await screen.findByTestId("testpanel");
    const css = Array.from(panel.querySelectorAll("style")).map((s) => s.textContent ?? "").join("\n");
    const m = /html\[data-testpanel\]\s+\.fixed\.inset-0\s*\{([^}]*)\}/.exec(css);
    expect(m?.[1]?.replace(/\s+/g, "")).toContain("bottom:var(--testpanel-h)");
  });
});

/** Steg klart for Kenneth med «Sjekk nå»: uten tak 260 + feltrad + sjekk-boks (minst 348 px). */
const MED_SJEKK: Runde = {
  runde: "hoyde",
  hash: "e80497c1",
  pause: true,
  agentNaa: "SJEKK: Normen for lørdag",
  steg: [
    {
      nr: 1,
      hvaTestes: "Normen",
      handling: "Åpne lørdag",
      forventet: "Godkjent betyr: normen vises",
      agentSa: "Normen vises",
      agentVurdering: "godkjent",
      status: "venter_kenneth",
      kenneth: null,
    },
  ],
};
const UTEN_SJEKK: Runde = { ...MED_SJEKK, pause: false, agentNaa: undefined };

const varH = () => document.documentElement.style.getPropertyValue("--testpanel-h");

describe("ORDRE 2026-12-14 — Kenneth: «Testvinduet tar for stor plass. … jeg kan ikke scrolle vinduet å se hva testen mener»", () => {
  it("åpent panel er maks 1/3 av vinduet (33vh); topplinja står fast, resten ruller inni", async () => {
    runde = MED_SJEKK;
    await renderPanel(<Testpanel />);
    const panel = await screen.findByTestId("testpanel");
    expect(screen.getByTestId("testpanel-sjekk")).toBeTruthy();
    const tak = panelTak(900);
    expect(tak).toBe(297);
    expect(panel.style.height).toBe(`${tak}px`);
    expect(panel.style.maxHeight).toBe("33vh");
    // Topplinja (Runde … · Pause · Minimer) er panelets egen rad, utenfor rulleområdet.
    const innhold = screen.getByTestId("testpanel-innhold");
    expect(innhold.parentElement).toBe(panel);
    expect(innhold.className.split(" ")).toEqual(expect.arrayContaining(["min-h-0", "flex-1", "overflow-y-auto"]));
    const topp = screen.getByRole("button", { name: "Minimer" }).parentElement!;
    expect(topp.parentElement).toBe(panel);
    expect(topp.className.split(" ")).toContain("shrink-0");
    expect(within(topp).getByText(/hoyde/)).toBeTruthy();
    for (const id of ["testpanel-sjekk", "testpanel-felt", "testpanel-knapper"]) {
      expect(innhold.contains(screen.getByTestId(id))).toBe(true);
    }
  });

  it("knappene (Godkjent/Avvik/Neste) står i en kolonne som blir stående øverst når innholdet rulles", async () => {
    runde = MED_SJEKK;
    await renderPanel(<Testpanel />);
    const knapper = await screen.findByTestId("testpanel-knapper");
    expect(knapper.className.split(" ")).toEqual(expect.arrayContaining(["sticky", "top-0", "self-start"]));
    for (const navn of ["Godkjent", "Avvik", "Neste"]) {
      expect(within(knapper).getByRole("button", { name: navn })).toBeTruthy();
    }
  });

  it("siden får luft nederst lik panelets høyde (body padding-bottom = --testpanel-h = panelhøyden)", async () => {
    runde = MED_SJEKK;
    await renderPanel(<Testpanel />);
    const panel = await screen.findByTestId("testpanel");
    const css = Array.from(panel.querySelectorAll("style")).map((s) => s.textContent ?? "").join("\n");
    const m = /html\[data-testpanel\]\s+body\s*\{([^}]*)\}/.exec(css);
    expect(m?.[1]?.replace(/\s+/g, "")).toContain("padding-bottom:var(--testpanel-h)");
    expect(varH()).toBe(panel.style.height);
    expect(varH()).toBe(`${panelTak(900)}px`);
  });

  it("taket er et tak, ikke en fast høyde: lite innhold i høyt vindu gir vanlig høyde", async () => {
    tilbakeVindu();
    tilbakeVindu = settVindushøyde(2000);
    runde = UTEN_SJEKK;
    await renderPanel(<Testpanel />);
    await screen.findByTestId("testpanel-felt");
    expect(varH()).toBe(`${HØYDE_ÅPEN + HØYDE_FELT}px`);
  });

  it("taket følger vinduet når det endres, og Minimer virker som før", async () => {
    runde = MED_SJEKK;
    await renderPanel(<Testpanel />);
    await screen.findByTestId("testpanel-sjekk");
    expect(varH()).toBe("297px");
    await act(async () => {
      settVindushøyde(600);
      window.dispatchEvent(new Event("resize"));
    });
    expect(varH()).toBe(`${panelTak(600)}px`);
    fireEvent.click(screen.getByRole("button", { name: "Minimer" }));
    expect(varH()).toBe("32px");
    expect(screen.queryByTestId("testpanel-innhold")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Vis" }));
    expect(varH()).toBe(`${panelTak(600)}px`);
  });
});

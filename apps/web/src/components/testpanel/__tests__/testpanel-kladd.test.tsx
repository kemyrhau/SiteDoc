// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Runde } from "../schema";
import { kladdNøkkel, Testpanel } from "../Testpanel";

/**
 * Kenneth 2026-11-28 (R9 steg 3): «Mine kommentarer som jeg legger inn i merknad forsvinner mens
 * jeg driver å tester forskjellige ting.» Målt rotårsak: feltene lå bare i React-tilstand, så en
 * full omlasting (impersonering start/stopp setter `window.location.href`, Cmd+Shift+R) tømte dem,
 * og et øyeblikk uten aktivt steg i pollingen nullstilte dem også.
 * R9 steg 2: «sette forventet tekst med bold skrift for å utheve forventet utfall».
 */

function runde(nr1: "venter_kenneth" | "ferdig" = "venter_kenneth"): Runde {
  return {
    runde: "kladd",
    hash: "9ea00f8d",
    steg: [
      {
        nr: 1,
        hvaTestes: "Steg én",
        handling: "Klikk A",
        forventet: "A vises",
        agentSa: "A vises",
        agentVurdering: "godkjent",
        status: nr1,
        kenneth:
          nr1 === "ferdig" ? { vurdering: "avvik", merknad: "Feil", forbedring: "", tid: "2026-11-28T10:00:00.000Z" } : null,
      },
      {
        nr: 2,
        hvaTestes: "Steg to",
        handling: "Klikk B",
        forventet: "B vises",
        agentSa: "B vises",
        agentVurdering: "godkjent",
        status: "venter_kenneth",
        kenneth: null,
      },
    ],
  };
}

let svar: { runde: Runde | null } = { runde: runde() };

// Egen minnelagring: jsdom-ens localStorage er ikke tilgjengelig i dette oppsettet.
function minneLagring(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, String(v)),
  };
}

beforeEach(() => {
  svar = { runde: runde() };
  vi.stubGlobal("localStorage", minneLagring());
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "POST") {
        svar = { runde: runde("ferdig") };
        return new Response(JSON.stringify(svar));
      }
      return new Response(JSON.stringify(svar));
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.documentElement.removeAttribute("data-testpanel");
});

async function vis(tekst = "Steg én") {
  const r = render(<Testpanel />);
  await screen.findByText(tekst);
  return r;
}

const poll = () =>
  act(async () => {
    await new Promise((ok) => setTimeout(ok, 600));
  });

const merknad = () => screen.getByLabelText("Merknad") as HTMLTextAreaElement;
const forbedring = () => screen.getByLabelText("Forbedring") as HTMLTextAreaElement;

describe("VAKTTEST 2026-11-28 (Kenneth: «Mine kommentarer som jeg legger inn i merknad forsvinner») — testpanelets kladd", () => {
  it("merknad, vurdering og forbedring står etter omlasting av siden", async () => {
    const { unmount } = await vis();
    fireEvent.click(screen.getByRole("button", { name: "Avvik" }));
    fireEvent.change(merknad(), { target: { value: "Lagre-knappen er dekket" } });
    fireEvent.change(forbedring(), { target: { value: "Større vindu" } });
    unmount(); // full omlasting: React-tilstanden er borte
    await vis();
    // CI-ustabil under last (2026-12-08): steget kan vises før kladden er lest inn — vent på verdiene.
    await waitFor(() => {
      expect(merknad().value).toBe("Lagre-knappen er dekket");
      expect(forbedring().value).toBe("Større vindu");
      expect(screen.getByRole("button", { name: "Avvik" }).getAttribute("aria-pressed")).toBe("true");
    });
  });

  it("pollingen overskriver aldri det som er skrevet, heller ikke når aktivt steg forsvinner et øyeblikk", async () => {
    await vis();
    fireEvent.change(merknad(), { target: { value: "Skrevet midt i testen" } });
    await poll();
    expect(merknad().value).toBe("Skrevet midt i testen");
    svar = { runde: null }; // aktiv.json byttes eller mangler et øyeblikk
    await poll();
    svar = { runde: runde() };
    await poll();
    expect(merknad().value).toBe("Skrevet midt i testen");
  });

  it("Neste lagrer og sletter kladden; neste steg starter tomt", async () => {
    await vis();
    fireEvent.click(screen.getByRole("button", { name: "Avvik" }));
    fireEvent.change(merknad(), { target: { value: "Feil" } });
    const k = kladdNøkkel(runde(), 1);
    expect(window.localStorage.getItem(k)).not.toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Neste" }));
    });
    await screen.findByText("Steg to");
    expect(window.localStorage.getItem(k)).toBeNull();
    expect(merknad().value).toBe("");
  });

  it("kladden gjelder ett steg i én runde og hash", () => {
    expect(kladdNøkkel(runde(), 1)).not.toBe(kladdNøkkel(runde(), 2));
    expect(kladdNøkkel(runde(), 1)).not.toBe(kladdNøkkel({ ...runde(), hash: "1db0cc5f" }, 1));
  });
});

describe("VAKTTEST 2026-11-28 (Kenneth: «sette forventet tekst med bold skrift») — Forventet", () => {
  it("forventet utfall står i fet skrift", async () => {
    await vis();
    const f = screen.getByTestId("testpanel-forventet");
    expect(f.textContent).toBe("A vises");
    expect(f.className).toContain("font-bold");
  });
});

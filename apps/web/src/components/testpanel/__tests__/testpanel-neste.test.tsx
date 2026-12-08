// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Runde } from "../schema";
import { Testpanel } from "../Testpanel";

/** (c) i komponenten: Neste-knappens låsing, og «Agenten kjører steget …» låser feltene. */

function runde(status: "venter_agent" | "venter_kenneth"): Runde {
  return {
    runde: "eksempel",
    hash: "99aa02d4",
    steg: [
      {
        nr: 1,
        hvaTestes: "Reisevinduet åpnes",
        handling: "Klikk Reise",
        forventet: "Vinduet vises",
        agentSa: status === "venter_kenneth" ? "Vinduet vises" : null,
        agentVurdering: status === "venter_kenneth" ? "godkjent" : null,
        status,
        kenneth: null,
      },
    ],
  };
}

async function vis(status: "venter_agent" | "venter_kenneth") {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify({ runde: runde(status) })));
  vi.stubGlobal("fetch", fetchMock);
  render(<Testpanel />);
  await act(async () => {
    await Promise.resolve();
  });
  await screen.findByText("Reisevinduet åpnes");
  return fetchMock;
}

const neste = () => screen.getByRole("button", { name: "Neste" });

// CI (2026-12-08): kladden lagres pr. runde, hash og steg i localStorage. På Node 20 (CI) virker
// jsdom-ens lagring og lever mellom testene i fila — «Feil tekst» fra Avvik-testen lekket inn i
// POST-testen. Lokalt (Node 25) er `localStorage` uten metoder, så det ble aldri sett. Fersk
// minnelagring pr. test gir samme svar lokalt og i CI (som `testpanel-kladd.test.tsx`).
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
  vi.stubGlobal("localStorage", minneLagring());
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.documentElement.removeAttribute("data-testpanel");
});

describe("Testpanel — Neste", () => {
  it("låst uten vurdering", async () => {
    await vis("venter_kenneth");
    expect((neste() as HTMLButtonElement).disabled).toBe(true);
  });

  it("låst ved Avvik uten merknad, åpnes når merknad fylles ut", async () => {
    await vis("venter_kenneth");
    fireEvent.click(screen.getByRole("button", { name: "Avvik" }));
    expect((neste() as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Merknad"), { target: { value: "   " } });
    expect((neste() as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Merknad"), { target: { value: "Feil tekst" } });
    expect((neste() as HTMLButtonElement).disabled).toBe(false);
  });

  it("åpen ved Godkjent med tom forbedring", async () => {
    await vis("venter_kenneth");
    fireEvent.click(screen.getByRole("button", { name: "Godkjent" }));
    expect((screen.getByLabelText("Forbedring") as HTMLTextAreaElement).value).toBe("");
    expect((neste() as HTMLButtonElement).disabled).toBe(false);
  });

  // Kenneth 2026-11-29: «merknadvinduet er ikke aktivt. jeg kan ikke skrive der» — merknaden er åpen.
  it("mens agenten kjører: tekst vises, vurdering og Neste er låst, merknaden kan skrives", async () => {
    await vis("venter_agent");
    expect(screen.getByText("Agenten kjører steget …")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Godkjent" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByLabelText("Merknad") as HTMLTextAreaElement).disabled).toBe(false);
    expect((neste() as HTMLButtonElement).disabled).toBe(true);
  });

  it("Neste sender svaret som POST", async () => {
    const fetchMock = await vis("venter_kenneth");
    fireEvent.click(screen.getByRole("button", { name: "Godkjent" }));
    fireEvent.change(screen.getByLabelText("Forbedring"), { target: { value: "Større knapp" } });
    await act(async () => {
      fireEvent.click(neste());
    });
    const postKall = fetchMock.mock.calls.find(
      (k) => (k as unknown[])[1] && ((k as unknown[])[1] as RequestInit).method === "POST",
    ) as unknown[] | undefined;
    expect(postKall).toBeDefined();
    expect(JSON.parse((postKall![1] as RequestInit).body as string)).toEqual({
      type: "svar",
      nr: 1,
      vurdering: "godkjent",
      merknad: "",
      forbedring: "Større knapp",
    });
  });

  it("setter bunnmarg-attributtet på <html> mens montert", async () => {
    await vis("venter_kenneth");
    expect(document.documentElement.hasAttribute("data-testpanel")).toBe(true);
    expect(document.documentElement.style.getPropertyValue("--testpanel-h")).toBe("260px");
    cleanup();
    expect(document.documentElement.hasAttribute("data-testpanel")).toBe(false);
  });
});

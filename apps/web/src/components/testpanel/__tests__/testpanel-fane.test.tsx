// @vitest-environment jsdom
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { act, cleanup, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { rundeSchema, type Runde } from "../schema";
import { FANE_NØKKEL, FANE_PREFIKS, FREMMED_FANE_TEKST, Testpanel } from "../Testpanel";
import { minneLagring, renderPanel } from "./panelOppsett";

/**
 * Kenneth 2026-12-06: «det er et problem at testpanelet vises på andre sider enn der agenten
 * jobber. nå skeddde akkurat det -> agenten åpnet et annet vindu enn der jeg startet testpanelet».
 * Runden får `fane`; agenten setter samme verdi i sessionStorage i sin fane. Bare den fanen viser
 * panelet og får «▶ TEST » i tittelen. Andre faner viser én linje og sender ingen POST.
 */

function lagRunde(fane?: string): Runde {
  return {
    runde: "fane",
    hash: "e6ef7d83",
    ...(fane ? { fane } : {}),
    steg: [
      {
        nr: 1,
        hvaTestes: "Steg 1",
        handling: "Handling 1",
        forventet: "Forventet 1",
        agentSa: "Så det",
        agentVurdering: "godkjent",
        status: "venter_kenneth",
        kenneth: null,
        markering: { tekst: "Søppelbøtte" },
      },
    ],
  };
}

describe("VAKTTEST 2026-12-06 (Kenneth: «testpanelet vises på andre sider enn der agenten jobber») — schema og API", () => {
  let dir: string;
  let fil: string;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "testpanel-fane-"));
    fil = path.join(dir, "fane.json");
    await writeFile(path.join(dir, "aktiv.json"), JSON.stringify({ fil: "fane.json" }));
    vi.stubEnv("SITEDOC_TESTPANEL_DIR", dir);
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("NEXT_PUBLIC_SITEDOC_TESTPANEL", "1");
  });
  afterEach(async () => {
    vi.unstubAllEnvs();
    await rm(dir, { recursive: true, force: true });
  });

  it("fane godtar bare [a-z0-9-]+ og er valgfri", () => {
    expect(rundeSchema.safeParse(lagRunde()).success).toBe(true);
    expect(rundeSchema.parse(lagRunde("runde-31")).fane).toBe("runde-31");
    for (const feil of ["", "Runde", "a b", "a_b", "æ"]) {
      expect(rundeSchema.safeParse({ ...lagRunde(), fane: feil }).success, feil).toBe(false);
    }
  });

  it("POST bevarer fane", async () => {
    await writeFile(fil, JSON.stringify(lagRunde("runde-31")));
    const { POST } = await import("@/app/api/testpanel/route");
    const svar = await POST(
      new Request("http://x/api/testpanel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "pause", pause: true }),
      }),
    );
    expect(svar.status).toBe(200);
    const etter = JSON.parse(await readFile(fil, "utf8")) as Record<string, unknown>;
    expect(etter.fane).toBe("runde-31");
    expect(etter.pause).toBe(true);
  });
});

describe("VAKTTEST 2026-12-06 (Kenneth: «testpanelet vises på andre sider enn der agenten jobber») — panelet", () => {
  let runde: Runde;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    document.title = "SiteDoc";
    window.sessionStorage.clear();
    fetchMock = vi.fn(async () => new Response(JSON.stringify({ runde })));
    vi.stubGlobal("localStorage", minneLagring());
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    window.sessionStorage.clear();
    document.body.innerHTML = "";
    document.documentElement.removeAttribute("data-testpanel");
  });

  const poster = () => fetchMock.mock.calls.filter((k) => (k[1] as RequestInit | undefined)?.method === "POST");

  it("agentens fane: fullt panel, og tittelen får «▶ TEST » — også når siden bytter tittel", async () => {
    runde = lagRunde("runde-31");
    window.sessionStorage.setItem(FANE_NØKKEL, "runde-31");
    await renderPanel(<Testpanel />);
    await screen.findByText("Steg 1");
    expect(screen.getByRole("button", { name: "Godkjent" })).toBeTruthy();
    expect(screen.queryByText(FREMMED_FANE_TEKST)).toBeNull();
    expect(document.title).toBe(`${FANE_PREFIKS}SiteDoc`);
    // Next bytter tittel ved navigering.
    await act(async () => {
      document.title = "Timer – SiteDoc";
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(document.title).toBe(`${FANE_PREFIKS}Timer – SiteDoc`);
  });

  it("annen fane (nøkkel mangler): bare linja, ingen knapper, ingen markering, ingen POST, ingen prefiks", async () => {
    runde = lagRunde("runde-31");
    const mål = document.createElement("button");
    mål.textContent = "Søppelbøtte";
    document.body.append(mål);
    await renderPanel(<Testpanel />);
    await screen.findByText(FREMMED_FANE_TEKST);
    const panel = screen.getByTestId("testpanel");
    expect(panel.querySelectorAll("button, textarea, a").length).toBe(0);
    expect(panel.style.height).toBe("32px");
    expect(screen.queryByText("Steg 1")).toBeNull();
    expect(screen.queryByTestId("testpanel-markering")).toBeNull();
    expect(document.querySelector("[data-testid='testpanel-tegning']")).toBeNull();
    expect(document.title).toBe("SiteDoc");
    expect(poster()).toHaveLength(0);
  });

  it("annen fane (annen nøkkel): bare linja", async () => {
    runde = lagRunde("runde-31");
    window.sessionStorage.setItem(FANE_NØKKEL, "runde-30");
    await renderPanel(<Testpanel />);
    await screen.findByText(FREMMED_FANE_TEKST);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("agenten setter nøkkelen etter at panelet er lastet: fanen blir agentens ved neste henting", async () => {
    runde = lagRunde("runde-31");
    await renderPanel(<Testpanel />);
    await screen.findByText(FREMMED_FANE_TEKST);
    window.sessionStorage.setItem(FANE_NØKKEL, "runde-31");
    await screen.findByText("Steg 1", undefined, { timeout: 2000 });
    expect(document.title).toBe(`${FANE_PREFIKS}SiteDoc`);
  });

  it("runde uten fane: fullt panel i alle faner, ingen prefiks", async () => {
    runde = lagRunde();
    await renderPanel(<Testpanel />);
    await screen.findByText("Steg 1");
    expect(screen.getByRole("button", { name: "Godkjent" })).toBeTruthy();
    expect(screen.queryByText(FREMMED_FANE_TEKST)).toBeNull();
    expect(document.title).toBe("SiteDoc");
  });
});

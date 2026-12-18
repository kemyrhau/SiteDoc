// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { rundeSchema, type Runde } from "../schema";
import { kladdNøkkel, Testpanel } from "../Testpanel";
import { minneLagring, renderPanel } from "./panelOppsett";

/**
 * VAKTTEST 2026-12-02 (Kenneth, runde 30 steg 2): «Er det mulig i testpanelet å bla frem og tilbake
 * i agentens teststeg for å analysere hva som skjedde? pil frem og pil tilbake. da vises også
 * agentens kommentar som tilhører hva agenten tester.»
 * Pilene ‹ › viser et annet steg kun til lesing: ingen POST, status og kladd i aktivt steg urørt.
 */

type Steg = Runde["steg"][number];
const TID = "2026-12-02T10:15:00.000Z";

function ferdigSteg(nr: number, vurdering: "godkjent" | "avvik", merknad: string): Steg {
  return {
    nr,
    hvaTestes: `Steg ${nr}`,
    handling: `Handling ${nr}`,
    forventet: `Forventet ${nr}`,
    agentSa: `Agenten så ${nr}`,
    agentVurdering: "godkjent",
    status: "ferdig",
    kenneth: { vurdering, merknad, forbedring: `Forbedring ${nr}`, tid: TID },
    agentLogg: [
      { tekst: `Går til timer (steg ${nr})`, tid: TID },
      { tekst: `Steg ${nr} besvart. Venter på Kenneths vurdering`, tid: TID },
    ],
  };
}

function aktivt(nr: number): Steg {
  return {
    nr,
    hvaTestes: `Steg ${nr}`,
    handling: `Handling ${nr}`,
    forventet: `Forventet ${nr}`,
    agentSa: `Agenten så ${nr}`,
    agentVurdering: "godkjent",
    status: "venter_kenneth",
    kenneth: null,
  };
}

const RUNDE: Runde = {
  runde: "bla",
  hash: "35f97430",
  agentNaa: "Steg 3 besvart",
  steg: [ferdigSteg(1, "godkjent", ""), ferdigSteg(2, "avvik", "Summen mangler"), aktivt(3)],
};


describe("VAKTTEST 2026-12-02 — bla frem og tilbake i stegene", () => {
  let runde: Runde;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    runde = structuredClone(RUNDE);
    vi.stubGlobal("localStorage", minneLagring());
    // Visningen lagres pr. fane (sessionStorage); fersk fane pr. test.
    vi.stubGlobal("sessionStorage", minneLagring());
    fetchMock = vi.fn(async () => new Response(JSON.stringify({ runde })));
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
    document.documentElement.removeAttribute("data-testpanel");
  });

  const poster = () => fetchMock.mock.calls.filter((k) => (k[1] as RequestInit | undefined)?.method === "POST");
  const klikk = async (navn: string) => {
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: navn }));
    });
  };

  it("schema: agentLogg er valgfri — runde uten logg validerer som før", () => {
    expect(rundeSchema.safeParse(RUNDE).success).toBe(true);
    const uten = structuredClone(RUNDE);
    for (const s of uten.steg) delete s.agentLogg;
    expect(rundeSchema.safeParse(uten).success).toBe(true);
    const tom = structuredClone(RUNDE);
    tom.steg[0]!.agentLogg = [{ tekst: "", tid: TID }];
    expect(rundeSchema.safeParse(tom).success).toBe(false);
  });

  it("POST 2026-12-16 (2): steget Kenneth blar til, står etter omlasting", async () => {
    await renderPanel(<Testpanel />);
    await screen.findByText("Steg 3");
    await klikk("Forrige steg");
    expect(screen.getByText(/viser steg 2 av 3/)).toBeTruthy();
    cleanup();
    await renderPanel(<Testpanel />);
    expect(await screen.findByText(/viser steg 2 av 3/)).toBeTruthy();
  });

  it("‹ viser forrige steg med agentens kommentarer og Kenneths svar, kun til lesing", async () => {
    await renderPanel(<Testpanel />);
    await screen.findByText("Steg 3");
    expect((screen.getByRole("button", { name: "Neste steg" }) as HTMLButtonElement).disabled).toBe(true);

    await klikk("Forrige steg");
    const bla = screen.getByTestId("testpanel-bla");
    expect(bla.textContent).toContain("Steg 2");
    expect(bla.textContent).toContain("Agenten så 2");
    expect(screen.getByTestId("testpanel-agentlogg").textContent).toContain("Steg 2 besvart. Venter på Kenneths vurdering");
    expect(screen.getByTestId("testpanel-bla-svar").textContent).toContain("Avvik");
    expect(screen.getByTestId("testpanel-bla-svar").textContent).toContain("Summen mangler");
    expect(screen.getByText(/viser steg 2 av 3/)).toBeTruthy();
    // Ingen handling i blavisningen.
    expect(screen.queryByRole("button", { name: "Godkjent" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Neste" })).toBeNull();
    expect(screen.queryByLabelText("Merknad")).toBeNull();

    await klikk("Forrige steg");
    expect(screen.getByTestId("testpanel-bla").textContent).toContain("Agenten så 1");
    expect((screen.getByRole("button", { name: "Forrige steg" }) as HTMLButtonElement).disabled).toBe(true);
    expect(poster()).toHaveLength(0);
  });

  it("› og «Tilbake til aktivt steg» gir aktivt steg med kladden intakt", async () => {
    window.localStorage.setItem(
      kladdNøkkel(RUNDE, 3),
      JSON.stringify({ vurdering: "avvik", merknad: "Halvskrevet", forbedring: "" }),
    );
    await renderPanel(<Testpanel />);
    // CI-ustabil under last (2026-12-08): feltet kan vises før kladden er lest inn — vent på verdien.
    const merknad = (await screen.findByLabelText("Merknad")) as HTMLTextAreaElement;
    await waitFor(() => expect(merknad.value).toBe("Halvskrevet"));

    await klikk("Forrige steg");
    await klikk("Forrige steg");
    await klikk("Neste steg");
    expect(screen.getByTestId("testpanel-bla").textContent).toContain("Agenten så 2");
    await klikk("Neste steg");
    expect(screen.queryByTestId("testpanel-bla")).toBeNull();
    expect((screen.getByLabelText("Merknad") as HTMLTextAreaElement).value).toBe("Halvskrevet");

    await klikk("Forrige steg");
    await klikk("Tilbake til aktivt steg");
    expect((screen.getByLabelText("Merknad") as HTMLTextAreaElement).value).toBe("Halvskrevet");
    expect(screen.getByRole("button", { name: "Avvik" }).getAttribute("aria-pressed")).toBe("true");
    expect(poster()).toHaveLength(0);
  });

  it("ferdig runde: pilene blar gjennom hele runden og tilbake til «Runden er ferdig»", async () => {
    runde.steg[2] = ferdigSteg(3, "godkjent", "");
    await renderPanel(<Testpanel />);
    await screen.findByText(/Runden er ferdig/);
    await klikk("Forrige steg");
    expect(screen.getByTestId("testpanel-bla").textContent).toContain("Agenten så 3");
    await klikk("Neste steg");
    expect(screen.getByText(/Runden er ferdig/)).toBeTruthy();
  });

  it("eldre steg uten agentLogg vises uten kommentarliste", async () => {
    delete runde.steg[1]!.agentLogg;
    await renderPanel(<Testpanel />);
    await screen.findByText("Steg 3");
    await klikk("Forrige steg");
    expect(screen.getByTestId("testpanel-bla").textContent).toContain("Agenten så 2");
    expect(screen.queryByTestId("testpanel-agentlogg")).toBeNull();
  });
});

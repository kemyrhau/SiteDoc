// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Runde } from "../schema";
import { Testpanel } from "../Testpanel";

/**
 * Runde 25 funn 3 (Kenneth 2026-12-02, steg 7: «Mens agenten jobber, blir jeg kastet ut av skriving i
 * dette feltet»). Målt: at agenten skriver runde-fila (agentNaa, markering, status, pause — også en
 * halvskrevet fil som gir 500) tar verken fokus eller tekst fra feltet Kenneth skriver i; pollingen
 * rendrer samme textarea på nytt. Vakten holder det slik. Fokus mistes når agenten klikker i siden
 * (samme nettleser) og når et SiteDoc-vindu åpnes/lukkes (verten flyttes) — se lokal-dev.md § 7.
 */
function runde(agentNaa: string, status: "venter_agent" | "venter_kenneth" = "venter_agent", over: Partial<Runde> = {}): Runde {
  return {
    runde: "fokus",
    hash: "9ea00f8d",
    agentNaa,
    steg: [{ nr: 1, hvaTestes: "Steg én", handling: "Klikk A", forventet: "A vises", agentSa: "", agentVurdering: null, status, kenneth: null, markering: null }],
    ...over,
  };
}

let svar: object = { runde: runde("går til Timer") };
let kode = 200;

beforeEach(() => {
  const m = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  });
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(svar), { status: kode })));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.documentElement.removeAttribute("data-testpanel");
});

const poll = () =>
  act(async () => {
    await new Promise((ok) => setTimeout(ok, 600));
  });

describe("VAKTTEST runde 25 funn 3 — agentens skriving av runde-fila tar ikke merknadsfeltet", () => {
  it.each<[string, () => void]>([
    ["agentNaa endres", () => void (svar = { runde: runde("klikker «Del opp»") })],
    ["markering settes", () => void (svar = { runde: { ...runde("klikker"), steg: [{ ...runde("x").steg[0]!, markering: { tekst: "Del opp" } }] } })],
    ["agenten er ferdig (venter_kenneth)", () => void (svar = { runde: runde("ferdig", "venter_kenneth") })],
    ["pause", () => void (svar = { runde: runde("venter", "venter_agent", { pause: true }) })],
    ["halvskrevet fil (500)", () => { kode = 500; svar = { feil: "Kan ikke lese" }; }],
  ])("%s: feltet beholder fokus og teksten", async (_navn, endre) => {
    kode = 200;
    svar = { runde: runde("går til Timer") };
    render(<Testpanel />);
    await screen.findByText("Steg én");
    for (const navn of ["Merknad", "Forbedring"]) {
      const felt = () => screen.getByLabelText(navn) as HTMLTextAreaElement;
      felt().focus();
      fireEvent.change(felt(), { target: { value: `skriver i ${navn}` } });
      endre();
      await poll();
      kode = 200;
      svar = { runde: runde("tilbake") };
      await poll();
      expect(document.activeElement).toBe(felt());
      expect(felt().value).toBe(`skriver i ${navn}`);
    }
  });
});

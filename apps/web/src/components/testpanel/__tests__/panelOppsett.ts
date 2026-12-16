import { act, render, type RenderResult } from "@testing-library/react";
import type { ReactElement } from "react";

/**
 * Felles oppsett for testpanel-testene (CI 2026-12-08/09, run 48182581884). Samme svar lokalt og i CI:
 *
 * 1. `minneLagring()` — fersk lagring pr. test. Kladden lagres pr. runde, hash og steg i localStorage.
 *    På Node 20 (CI) virker jsdom-ens lagring og lever mellom testene i en fil; lokalt (Node 25) er
 *    den uten metoder. Uten fersk lagring lekker kladd fra én test inn i den neste, bare i CI.
 *
 * 2. `renderPanel(ui)` — render og første henting inne i `act`. Ellers lander hentingen mens
 *    `findBy*` venter (utenfor `act`), og React-scheduleren gjør render og effekter. På en treg
 *    maskin gir den fra seg tråden etter 5 ms; `findBy*` slipper testen videre etter én
 *    `setTimeout(0)`, og effekten som leser stegets kladd (`setKladd(lesKladd(nøkkel))`) kjører da
 *    først etter at testen har skrevet i feltet — og tømmer det («expected '' to be 'skriver i
 *    Merknad'»). Gjenskapt lokalt ved å la scheduleren alltid gi fra seg tråden: rød med bare
 *    `findBy*` og med en fast venting etterpå, grønn med `renderPanel`. Inne i `act` går render og
 *    effekter via act-køen og er ferdige når `act` returnerer.
 */
export function minneLagring(): Storage {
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

/** Render panelet og la første henting (mocket fetch) lande inne i `act` (se punkt 2 over). */
export async function renderPanel(ui: ReactElement): Promise<RenderResult> {
  return act(async () => {
    const r = render(ui);
    await new Promise((ok) => setTimeout(ok, 20));
    return r;
  });
}

/**
 * Vindushøyde for testen (jsdom: 768 px). Panelet er maks 1/3 av vinduet (`panelTak`); testene som måler
 * vekst under taket (sjekk-boks, feltrad, punkt) kjøres i et høyt vindu, så taket ikke slår inn.
 * Taket selv er testet i `testpanel-hoyde.test.tsx`. Returnerer en funksjon som setter høyden tilbake.
 */
export function settVindushøyde(px: number): () => void {
  const før = Object.getOwnPropertyDescriptor(window, "innerHeight");
  Object.defineProperty(window, "innerHeight", { configurable: true, writable: true, value: px });
  return () => {
    if (før) Object.defineProperty(window, "innerHeight", før);
  };
}

/** Høyt vindu (2000 px → tak 660 px) for vekstlogikken under taket. */
export const HØYT_VINDU = 2000;

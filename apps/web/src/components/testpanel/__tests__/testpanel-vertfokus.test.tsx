// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { createPortal } from "react-dom";
import { afterEach, describe, expect, it } from "vitest";
import { useVert } from "../Vert";

/**
 * Runde 25 funn 3 (Kenneth 2026-12-02: «Testpanelet: tiltak 1 (anbefalt)»): når et SiteDoc-vindu
 * åpnes eller lukkes, flyttes panelverten (Vert.ts). Feltet Kenneth skrev i, får fokus og markør
 * tilbake — bare panelets eget felt, og bare når det hadde fokus rett før flyttingen.
 */
function Panel() {
  const vert = useVert();
  return vert ? createPortal(<textarea aria-label="Merknad" defaultValue="skriver merknaden her" />, vert) : null;
}

const felt = () => document.querySelector("textarea") as HTMLTextAreaElement;
const vent = () => act(async () => { await new Promise((ok) => setTimeout(ok, 0)); });

/** Som showModal i nettleseren: vinduet åpnes og setter fokus på sitt første element i samme oppgave. */
function åpneVindu(): HTMLDialogElement {
  const d = document.createElement("dialog");
  const knapp = document.createElement("button");
  knapp.textContent = "Lagre";
  d.appendChild(knapp);
  document.body.appendChild(d);
  d.setAttribute("open", "");
  knapp.focus();
  return d;
}

function skrivMidtI() {
  felt().focus();
  felt().setSelectionRange(4, 9);
}

afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
});

describe("VAKTTEST runde 25 funn 3 — fokus og markør står når panelverten flyttes", () => {
  it("vinduet åpnes (og tar fokus): feltet får fokus, markør og tekst tilbake inni vinduet", async () => {
    render(<Panel />);
    await vent();
    skrivMidtI();
    const d = åpneVindu();
    await vent();
    expect(felt().closest("dialog")).toBe(d);
    expect(document.activeElement).toBe(felt());
    expect([felt().selectionStart, felt().selectionEnd]).toEqual([4, 9]);
    expect(felt().value).toBe("skriver merknaden her");
  });

  it("vinduet lukkes mens Kenneth skriver: feltet beholder fokus og markør", async () => {
    render(<Panel />);
    await vent();
    const d = åpneVindu();
    await vent();
    skrivMidtI();
    d.removeAttribute("open");
    await vent();
    expect(felt().closest("dialog")).toBeNull();
    expect(document.activeElement).toBe(felt());
    expect([felt().selectionStart, felt().selectionEnd]).toEqual([4, 9]);
  });

  it("negativkontroll: fokus som er flyttet ut av panelet før vinduet åpnes, hentes ikke tilbake", async () => {
    render(<Panel />);
    await vent();
    const utenfor = document.createElement("input");
    document.body.appendChild(utenfor);
    skrivMidtI();
    utenfor.focus(); // Kenneth eller agenten klikker et annet sted
    await vent();
    åpneVindu();
    await vent();
    expect(document.activeElement).not.toBe(felt());
  });
});

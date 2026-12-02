"use client";

import { useEffect, useState } from "react";

/**
 * Flyttbar vert for testpanelet (retur 2026-11-27, Kenneth: «modalen deaktiverte testpanelet»).
 *
 * SiteDocs `Modal` åpner med native `dialog.showModal()`: nettleseren legger dialogen i top
 * layer og gjør ALT utenfor den inert — et klikk på panelet traff dialog-backdropen (målt i
 * Chromium). Også `popover` åpnet etter dialogen er inert. Det eneste som virker er å ligge
 * INNI dialogen. Panelet rendres derfor via portal inn i én fast vert, og verten flyttes inn i
 * det øverste åpne vinduet og tilbake til `body`. Verten flyttes, portalen byttes ikke, så
 * React-tilstanden (merknad, vurdering, tegning) står.
 */

/** Øverste åpne modal-vindu. Nestede vinduer ligger nestet i DOM, så siste treff er innerst. */
export function øversteVindu(rot: ParentNode = document, unntatt?: Element | null): HTMLDialogElement | null {
  let treff: HTMLDialogElement[];
  try {
    treff = Array.from(rot.querySelectorAll<HTMLDialogElement>("dialog:modal"));
  } catch {
    treff = [];
  }
  // jsdom (og eldre nettlesere) kjenner ikke `:modal` — fall tilbake til `dialog[open]`.
  if (treff.length === 0) treff = Array.from(rot.querySelectorAll<HTMLDialogElement>("dialog[open]"));
  const aktuelle = unntatt ? treff.filter((d) => !unntatt.contains(d)) : treff;
  return aktuelle[aktuelle.length - 1] ?? null;
}

type Skrivefelt = {
  felt: HTMLTextAreaElement | HTMLInputElement;
  start: number | null;
  slutt: number | null;
  retning: "forward" | "backward" | "none" | undefined;
};

/** Panelets eget skrivefelt med markørposisjon, ellers null. */
function skrivefelt(mål: EventTarget | Element | null, vert: Element): Skrivefelt | null {
  if (!(mål instanceof HTMLTextAreaElement || mål instanceof HTMLInputElement) || !vert.contains(mål)) return null;
  try {
    return { felt: mål, start: mål.selectionStart, slutt: mål.selectionEnd, retning: mål.selectionDirection ?? undefined };
  } catch {
    // Input-typer uten markør (checkbox o.l.) kaster ved lesing av selection.
    return null;
  }
}

export function useVert(): HTMLDivElement | null {
  const [vert, setVert] = useState<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = document.createElement("div");
    el.setAttribute("data-testpanel-vert", "");

    // Runde 25 funn 3 (Kenneth 2026-12-02 «tiltak 1»): å flytte verten tar fokus fra feltet Kenneth
    // skriver i. Skrivefeltet (textarea/input i panelet) som hadde fokus rett før flyttingen, får
    // fokus og markør tilbake. «Rett før» = har fokus nå (vinduet lukkes), eller mistet det i samme
    // oppgave som flyttingen (showModal setter fokus i vinduet før observatøren kaller `plasser`).
    // Fokus som Kenneth eller agenten flytter ellers, røres ikke.
    let forlatt: Skrivefelt | null = null;
    const ut = (e: FocusEvent) => {
      const felt = skrivefelt(e.target, el);
      if (!felt) return;
      forlatt = felt;
      setTimeout(() => {
        if (forlatt === felt) forlatt = null;
      }, 0);
    };
    el.addEventListener("focusout", ut);

    const plasser = () => {
      const mål: Element = øversteVindu(document, el) ?? document.body;
      if (el.parentNode === mål) return;
      const tilbake = skrivefelt(document.activeElement, el) ?? forlatt;
      mål.appendChild(el);
      forlatt = null;
      if (tilbake && el.contains(tilbake.felt)) {
        tilbake.felt.focus({ preventScroll: true });
        tilbake.felt.setSelectionRange(tilbake.start, tilbake.slutt, tilbake.retning);
      }
    };

    // Esc i panelet skal ikke lukke SiteDoc-vinduet (nettleserens cancel). Tegn slås fortsatt
    // av, for den lytteren ligger på window og ser ikke på defaultPrevented.
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape" && el.closest("dialog")) e.preventDefault();
    };
    el.addEventListener("keydown", esc);

    plasser();
    const observatør = new MutationObserver(plasser);
    observatør.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["open"] });
    setVert(el);
    return () => {
      observatør.disconnect();
      el.removeEventListener("keydown", esc);
      el.removeEventListener("focusout", ut);
      el.remove();
    };
  }, []);

  return vert;
}

"use client";

import { type CSSProperties, type RefObject, useLayoutEffect, useState } from "react";

/**
 * Nedtrekksliste som aldri klippes av en modal (Kenneth 2026-11-28 «Modalen må ikke skjules under
 * vinduet …», ui-standarder § Modalstørrelse). Lista legges `position: fixed`, målt fra feltet, og
 * blir derfor ikke kappet av dialogens eller midtfeltets `overflow`. Ingen portal: en portal til
 * `document.body` havner UNDER en `showModal()`-dialog (top layer), så lista må bli i dialogen.
 */

export type Vindu = { bredde: number; hoyde: number };
export type Anker = { top: number; bottom: number; left: number; width: number };

/** Avstand til vinduskanten og til feltet, px. */
const MARG = 8;
const LUFT = 4;
/** Under denne plassen (px) under feltet åpner lista oppover hvis det er mer plass over. */
const MIN_PLASS = 160;

/**
 * Ren plassering: under feltet, eller over når det er for lite plass under og mer over. Høyden
 * kappes til plassen som finnes i vinduet; bredden minst feltets, aldri utenfor høyre kant.
 */
export function beregnFlytendePlass(
  anker: Anker,
  vindu: Vindu,
  onsketHoyde: number,
  maksBredde = Infinity,
): CSSProperties {
  const plassUnder = vindu.hoyde - anker.bottom - MARG - LUFT;
  const plassOver = anker.top - MARG - LUFT;
  const oppover = plassUnder < Math.min(onsketHoyde, MIN_PLASS) && plassOver > plassUnder;
  const plass = Math.max(0, oppover ? plassOver : plassUnder);
  const left = Math.max(MARG, Math.min(anker.left, vindu.bredde - MARG - anker.width));
  const stil: CSSProperties = {
    position: "fixed",
    left,
    minWidth: Math.min(anker.width, vindu.bredde - 2 * MARG),
    maxWidth: Math.min(maksBredde, vindu.bredde - left - MARG),
    maxHeight: Math.min(onsketHoyde, plass),
  };
  if (oppover) stil.bottom = vindu.hoyde - anker.top + LUFT;
  else stil.top = anker.bottom + LUFT;
  return stil;
}

/**
 * Stil for en åpen liste forankret til `ankerRef`. Måles på nytt ved rulling (også inne i
 * modalens midtfelt — `capture`) og ved endret vindusstørrelse. `undefined` når lukket.
 */
export function useFlytendeListe(
  ankerRef: RefObject<HTMLElement | null>,
  apen: boolean,
  onsketHoyde: number,
  maksBredde = Infinity,
): CSSProperties | undefined {
  const [stil, setStil] = useState<CSSProperties | undefined>(undefined);

  useLayoutEffect(() => {
    if (!apen) {
      setStil(undefined);
      return;
    }
    function mal() {
      const el = ankerRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      setStil(
        beregnFlytendePlass(
          { top: r.top, bottom: r.bottom, left: r.left, width: r.width },
          { bredde: window.innerWidth, hoyde: window.innerHeight },
          onsketHoyde,
          maksBredde,
        ),
      );
    }
    mal();
    window.addEventListener("resize", mal);
    window.addEventListener("scroll", mal, true);
    return () => {
      window.removeEventListener("resize", mal);
      window.removeEventListener("scroll", mal, true);
    };
  }, [ankerRef, apen, onsketHoyde, maksBredde]);

  return stil;
}

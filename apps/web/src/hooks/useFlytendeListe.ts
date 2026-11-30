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

/** CSS-variabel (px) for flate som dekker bunnen av vinduet, f.eks. testpanelet. Mangler = 0. */
export const BUNN_DEKKET_VAR = "--sitedoc-bunn-dekket";

/** Leser `--sitedoc-bunn-dekket` fra `document.documentElement`; 0 når den mangler eller er ugyldig. */
export function lesBunnDekket(): number {
  if (typeof document === "undefined") return 0;
  const verdi = parseFloat(getComputedStyle(document.documentElement).getPropertyValue(BUNN_DEKKET_VAR));
  return Number.isFinite(verdi) && verdi > 0 ? verdi : 0;
}

/**
 * Ren plassering (Kenneth 2026-11-29 «ved smale vinduer vises ikke alltid nødvendig
 * informasjon»): under feltet når lista får plass der; ellers siden med mest plass (over når
 * det er mer plass over). Plass under = vinduets høyde − feltets bunn − `bunnDekket`
 * (flate som dekker bunnen, f.eks. testpanelet). Høyden kappes til plassen, så hele lista er
 * synlig (den ruller inni); bredden minst feltets, aldri utenfor høyre kant.
 */
export function beregnFlytendePlass(
  anker: Anker,
  vindu: Vindu,
  onsketHoyde: number,
  maksBredde = Infinity,
  bunnDekket = 0,
): CSSProperties {
  const plassUnder = vindu.hoyde - bunnDekket - anker.bottom - MARG - LUFT;
  const plassOver = anker.top - MARG - LUFT;
  const oppover = plassUnder < onsketHoyde && plassOver > plassUnder;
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
          lesBunnDekket(),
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

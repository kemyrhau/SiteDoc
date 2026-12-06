"use client";

import { useLayoutEffect, useState, type RefObject } from "react";

/** Bredde/høyde i px for en boks. */
export interface Boks {
  bredde: number;
  hoyde: number;
}

/**
 * Måler en boks (getBoundingClientRect ved montering, ResizeObserver etterpå). Bildevisningen
 * bruker dette i stedet for `vh`/`vw`: visningen kan være lavere enn vinduet (testpanelet, en
 * forelder med transform), og da ga `vh` et bilde som var høyere enn boksen (runde 41).
 */
export function useBoks(ref: RefObject<HTMLElement>): Boks | null {
  const [boks, settBoks] = useState<Boks | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const mal = () => {
      const r = el.getBoundingClientRect();
      settBoks((f) => (f && f.bredde === r.width && f.hoyde === r.height ? f : { bredde: r.width, hoyde: r.height }));
    };
    mal();
    if (typeof ResizeObserver === "undefined") return;
    const o = new ResizeObserver(mal);
    o.observe(el);
    return () => o.disconnect();
  }, [ref]);
  return boks;
}

/** Andel av visningens høyde/bredde, som før 2026-12-05 var `vh`/`vw`. */
export const BILDE_ANDEL = {
  felt: { flateHoyde: 0.9, bildeHoyde: 0.9, bredde: 0.9 },
  bildeside: { flateHoyde: 0.85, bildeHoyde: 0.75, bredde: 0.9 },
} as const;

/**
 * Største bilde og bildeflate i px: andelen av visningen, men aldri større enn bildeflaten
 * (visningen minus knapperaden). Slik synes hele bildet og knappene for enhver høyde.
 */
export function bildeMaks(storrelse: keyof typeof BILDE_ANDEL, visning: Boks, flate: Boks) {
  const a = BILDE_ANDEL[storrelse];
  const bredde = Math.floor(Math.min(visning.bredde * a.bredde, flate.bredde));
  return {
    flate: { hoyde: Math.floor(Math.min(visning.hoyde * a.flateHoyde, flate.hoyde)), bredde },
    bilde: { hoyde: Math.floor(Math.min(visning.hoyde * a.bildeHoyde, flate.hoyde)), bredde },
  };
}

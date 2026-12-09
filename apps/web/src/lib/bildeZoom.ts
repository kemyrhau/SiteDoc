/**
 * Zoom i fullskjerm-bildevisningen på web (ORDRE 2026-12-04 «Bildevisning i sjekkliste»:
 * «se og zoome inn på bildene»). Ren tilstand: skala + forskyvning (px) fra midten av flaten.
 * Bildet tegnes med `translate(x, y) scale(skala)` og `transform-origin: center`.
 */
export type ZoomTilstand = { skala: number; x: number; y: number };

export const ZOOM_MIN = 1;
export const ZOOM_MAKS = 5;
export const ZOOM_STEG = 1.5;
export const UZOOMET: ZoomTilstand = { skala: 1, x: 0, y: 0 };

/**
 * Ny skala `faktor × nåværende` (klemt til 1–5), med punktet `p` (px fra flatens midte, f.eks.
 * musepekeren) liggende fast. Ved skala 1 nullstilles forskyvningen.
 */
export function zoomMot(z: ZoomTilstand, faktor: number, p: { x: number; y: number } = { x: 0, y: 0 }): ZoomTilstand {
  const skala = Math.min(ZOOM_MAKS, Math.max(ZOOM_MIN, z.skala * faktor));
  if (skala <= ZOOM_MIN) return UZOOMET;
  const r = skala / z.skala;
  return { skala, x: p.x - (p.x - z.x) * r, y: p.y - (p.y - z.y) * r };
}

/** Flytt (dra) bildet; bare når det er zoomet. */
export function flytt(z: ZoomTilstand, dx: number, dy: number): ZoomTilstand {
  if (z.skala <= ZOOM_MIN) return z;
  return { ...z, x: z.x + dx, y: z.y + dy };
}

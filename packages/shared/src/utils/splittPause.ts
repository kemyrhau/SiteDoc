import { hhmmTilMin, pauseOverlappMin } from "./pauseBeregning";

/** Samme toleranse som serverens pausekontroll (timer). */
const PAUSE_TOLERANSE = 0.01;

/**
 * RETUR 1 (V20-S) — fordel bærerens pause ved SPLITT av en timer-rad. Originalens
 * `pauseMin` flyttes til den delraden som KRYSSER pausevinduet (størst overlapp;
 * uavgjort → første; krysser ingen → første). De øvrige får 0. Σ fordeling =
 * `originalPauseMin` (bæreren forsvinner ikke og dupliseres ikke), og timetallet
 * på delradene (klient-oppgitt, sum-validert mot originalen) røres aldri — kun
 * HVILKEN delrad som eier fradrags-markøren flyttes. Returnerer pauseMin pr.
 * delrad i samme rekkefølge som input.
 */
export function fordelPauseVedSplitt(
  nyeRader: readonly {
    fraTid?: string | null;
    tilTid?: string | null;
    timer?: number;
  }[],
  originalPauseMin: number,
  pauseVindu: string,
): number[] {
  const fordeling = new Array<number>(nyeRader.length).fill(0);
  if (originalPauseMin <= 0 || nyeRader.length === 0) return fordeling;
  // ORDRE 2026-11-13: delraden hvis timetall alt bærer HELE pausen
  // (timer = spenn − pause) eier markøren — pausen ligger i raden, ikke i et
  // klokkevindu. Ingen slik delrad → størst overlapp mot vinduet (gamle rader).
  const baererIdx = nyeRader.findIndex((r) => {
    if (!r.fraTid || !r.tilTid || r.timer === undefined) return false;
    const spenn = hhmmTilMin(r.tilTid) - hhmmTilMin(r.fraTid);
    return (
      spenn > originalPauseMin &&
      Math.abs(r.timer - (spenn - originalPauseMin) / 60) <= PAUSE_TOLERANSE
    );
  });
  if (baererIdx >= 0) {
    fordeling[baererIdx] = originalPauseMin;
    return fordeling;
  }
  const pauseFraMin = hhmmTilMin(pauseVindu);
  let beste = -1;
  let besteOverlapp = 0;
  for (let i = 0; i < nyeRader.length; i++) {
    const r = nyeRader[i]!;
    if (!r.fraTid || !r.tilTid) continue;
    const ov = pauseOverlappMin(
      hhmmTilMin(r.fraTid),
      hhmmTilMin(r.tilTid),
      pauseFraMin,
      originalPauseMin,
    );
    if (ov > besteOverlapp) {
      besteOverlapp = ov;
      beste = i;
    }
  }
  // Krysser ingen delrad vinduet → bæreren legges på første rad (RETUR punkt 1).
  fordeling[beste >= 0 ? beste : 0] = originalPauseMin;
  return fordeling;
}

/**
 * Funn 6 (Kenneth 2026-11-30, «Del opp» i prosjektkort; orkestrator: «rettes for alle tre
 * bruksstedene»): delenes timer regnet fra klokka. Hver del med Fra og Til (Til etter Fra) får
 * spennet i timer; originalens pause trekkes fra på delen serverens regel ville gitt den
 * (`fordelPauseVedSplitt` uten timetall: størst overlapp med pausevinduet, ellers første).
 * Uten kjent pausevindu bærer første del med klokke pausen. `null` = delen mangler klokke
 * (timetallet står). Serveren avgjør fortsatt summen.
 */
export function timerForSplittDeler(
  deler: readonly { fraTid: string | null; tilTid: string | null }[],
  originalPauseMin: number,
  pauseVindu: string | null,
): (number | null)[] {
  const medKlokke = deler.map((d) => !!d.fraTid && !!d.tilTid && hhmmTilMin(d.tilTid) > hhmmTilMin(d.fraTid));
  const pause = new Array<number>(deler.length).fill(0);
  const kandidater = deler.flatMap((d, i) => (medKlokke[i] ? [{ i, fraTid: d.fraTid, tilTid: d.tilTid }] : []));
  if (originalPauseMin > 0 && kandidater.length > 0) {
    const fordeling = pauseVindu
      ? fordelPauseVedSplitt(kandidater, originalPauseMin, pauseVindu)
      : kandidater.map((_k, j) => (j === 0 ? originalPauseMin : 0));
    kandidater.forEach((k, j) => (pause[k.i] = fordeling[j] ?? 0));
  }
  return deler.map((d, i) => {
    if (!medKlokke[i]) return null;
    const min = hhmmTilMin(d.tilTid!) - hhmmTilMin(d.fraTid!) - pause[i]!;
    return Math.round((Math.max(0, min) / 60) * 100) / 100;
  });
}

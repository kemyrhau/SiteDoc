/**
 * Vedtak-timer-web.md § Dagskort-modus punkt 10 (Kenneth 2026-11-28): «mange tillegg trenger
 * ikke timerad eller prosjekt. Andre trenger prosjekt og timerad». Tilleggsoppsettet bestemmer
 * pr. type hva tillegget føres mot.
 *
 * - `prosjekt` (forvalg, dagens oppførsel): prosjekt påkrevd, timerad valgfri.
 * - `prosjekt_og_timerad`: timerad påkrevd i dagskortets vindu på web og på serveren for det kallet.
 *
 * «Ingen» (uten prosjekt) kommer i leveranse B. Prosjektkort-modus er unntatt.
 */
export const TILLEGG_PROSJEKTKRAV = ["prosjekt", "prosjekt_og_timerad"] as const;

export type TilleggProsjektkrav = (typeof TILLEGG_PROSJEKTKRAV)[number];

/** Ukjent eller manglende verdi (eldre klient, eldre rad) = dagens oppførsel. */
export function lesTilleggProsjektkrav(verdi: unknown): TilleggProsjektkrav {
  return verdi === "prosjekt_og_timerad" ? "prosjekt_og_timerad" : "prosjekt";
}

export function tilleggKreverTimerad(verdi: unknown): boolean {
  return lesTilleggProsjektkrav(verdi) === "prosjekt_og_timerad";
}

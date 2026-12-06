/**
 * Bla mellom bilder i fullskjermvisningen (ORDRE 2026-12-04 «Bildevisning i sjekkliste»,
 * Kenneth: «jeg vil også kunne bla fra bilde til bilde og bakover igjen»). Felles for web
 * (`BildeVisning`) og telefon (`BildeVisning`).
 *
 * `rundt`: true = siste → første og første → siste (sjekklistefeltet på web, som før);
 * false = stopp i endene (bildesiden på web, sveip på telefonen).
 */
export type BlaRetning = -1 | 1;

/** Kan man bla i retningen? Tom liste eller ett bilde: aldri. */
export function kanBla(indeks: number, antall: number, retning: BlaRetning, rundt: boolean): boolean {
  if (antall <= 1) return false;
  if (rundt) return true;
  const ny = indeks + retning;
  return ny >= 0 && ny < antall;
}

/** Indeksen etter bla; uendret når det ikke går (se `kanBla`). */
export function blaIndeks(indeks: number, antall: number, retning: BlaRetning, rundt: boolean): number {
  if (!kanBla(indeks, antall, retning, rundt)) return indeks;
  return (indeks + retning + antall) % antall;
}

/** Gyldig indeks etter at listen har endret lengde (f.eks. bilde slettet): `null` ved tom liste. */
export function klemIndeks(indeks: number, antall: number): number | null {
  if (antall <= 0) return null;
  return Math.min(Math.max(indeks, 0), antall - 1);
}

/**
 * Indeksen som vises etter at bildet på `indeks` er slettet fra en liste med `antallFoer` bilder:
 * samme plass (neste bilde rykker inn), siste bilde når det var det siste, `null` når listen blir tom.
 */
export function indeksEtterSletting(indeks: number, antallFoer: number): number | null {
  return klemIndeks(indeks, antallFoer - 1);
}

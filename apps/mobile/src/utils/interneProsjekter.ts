/* Kenneth 2026-12-06: «Internt arbeid» for alle ansatte på telefonen, som på web
 * (`arbeiderProsjektWhere` i apps/api/src/trpc/tilgangskontroll.ts). */
/** Firmaene der brukeren er ansatt og Timer er aktiv — der «Internt arbeid» kan føres. */
export function timerFirmaIder(
  firmaer: ReadonlyArray<{ id: string; erAnsatt: boolean; aktiveFirmamoduler: readonly string[] }>,
): string[] {
  return firmaer.filter((f) => f.erAnsatt && f.aktiveFirmamoduler.includes("timer")).map((f) => f.id);
}

/**
 * Medlemsprosjektene pluss firmaets interne prosjekter («Internt arbeid»,
 * «Verksted/maskinvedlikehold»), uten duplikater. Bare `type === "internt"` hentes fra
 * timer-lista — andre prosjekter følger fortsatt medlemskapet.
 */
export function medInterneProsjekter<T extends { id: string }, U extends { id: string; type: string }>(
  mine: readonly T[],
  timerListe: readonly U[],
): Array<T | U> {
  const ider = new Set(mine.map((p) => p.id));
  const interne = timerListe.filter((p) => p.type === "internt" && !ider.has(p.id) && ider.add(p.id));
  return [...mine, ...interne];
}

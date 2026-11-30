/**
 * Reisevinduet punkt 32 (Kenneth 2026-11-28: «4i.ja, kanskje han førte mot feil prosjekt»): i
 * redigering av en lagret reise står dagens prosjekter først i prosjektfeltet, så resten i samme
 * rekkefølge som før. `dagens` er prosjekt-id-ene med rader på dagen (først nevnt først).
 */
export function dagensProsjekterForst<P extends { id: string }>(
  prosjekter: readonly P[],
  dagens: readonly (string | null | undefined)[],
): P[] {
  const rekke = [...new Set(dagens.filter((id): id is string => !!id))];
  const forst = rekke.flatMap((id) => prosjekter.filter((p) => p.id === id));
  return [...forst, ...prosjekter.filter((p) => !rekke.includes(p.id))];
}

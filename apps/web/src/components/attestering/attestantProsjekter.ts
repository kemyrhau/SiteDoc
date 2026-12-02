/**
 * Runde 25 funn 1 (Kenneth 2026-12-02: «bestille 1»): attestantens prosjektvelger er FIRMALISTA,
 * også interne prosjekter (Internt arbeid, Verksted/maskinvedlikehold). Kilden er
 * `prosjekt.hentForTimer` med `rolle: "attestering"` (firmaregelen, eid ∪ koblet, alle statuser) —
 * aldri `hentAlle`, som alltid tar interne ut (kundevendt liste).
 *
 * Utvalget speiler serverens attesteringsrett (`attesteringsFirmaer`): firmaadmin har
 * `prosjektKontekst` = `undefined` og får hele firmalista; en prosjektattestant får bare sine
 * prosjekter. Prosjekter radene allerede står på (`behold`) er alltid med, så valget ikke tømmes.
 */
export function attestantProsjekter<T extends { id: string }>(
  firmaliste: readonly T[] | null | undefined,
  prosjektKontekst: ReadonlySet<string> | undefined,
  behold: readonly (string | null | undefined)[] = [],
): T[] {
  return (firmaliste ?? []).filter(
    (p) => behold.includes(p.id) || !prosjektKontekst || prosjektKontekst.has(p.id),
  );
}

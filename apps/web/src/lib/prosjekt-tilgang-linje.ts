/**
 * Linja etter prosjektopprettelse (Kenneth 2026-12-01: «linjen etter prosjektopprettelse som
 * viser hvor mange som fikk tilgang»; 2026-12-02: ingen linje ved 0).
 *
 * `prosjekt.opprett` returnerer `tilgang` fra prosjekttilgang-evaluatoren. Opprett-sida bærer
 * tallene videre i adressen til prosjektets oversikt, som viser én linje i Medlemmer-kortet og
 * fjerner parameterne fra adressen.
 */
export interface TilgangEtterOpprett {
  /** Ansatte med regel «Alle prosjekter» som ble lagt inn automatisk. */
  lagtTil: number;
  /** Ansatte med regel «Prosjekter i egen avdeling» — ikke lagt inn (krever prosjekt–avdeling-kobling). */
  avdeling: number;
}

/** Søkestrengen opprett-sida legger på adressen. Tom når det ikke er noe å si (0 → ingen linje). */
export function tilgangSok(tilgang: { lagtTil: number; avdelingBehandletSomManuell: number } | undefined): string {
  if (!tilgang) return "";
  const { lagtTil, avdelingBehandletSomManuell: avdeling } = tilgang;
  if (lagtTil <= 0 && avdeling <= 0) return "";
  return `?tilgang=${lagtTil}&avdeling=${avdeling}`;
}

/** Leser tallene fra adressen på oversikten. null → ingen linje. */
export function lesTilgang(search: string): TilgangEtterOpprett | null {
  const p = new URLSearchParams(search);
  if (!p.has("tilgang")) return null;
  const tall = (v: string | null) => {
    const n = Number(v);
    return Number.isInteger(n) && n > 0 ? n : 0;
  };
  const lagtTil = tall(p.get("tilgang"));
  const avdeling = tall(p.get("avdeling"));
  if (lagtTil === 0 && avdeling === 0) return null;
  return { lagtTil, avdeling };
}

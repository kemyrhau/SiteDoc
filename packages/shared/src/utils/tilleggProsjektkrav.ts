/**
 * Vedtak-timer-web.md § Dagskort-modus punkt 10 (Kenneth 2026-11-28): «mange tillegg trenger
 * ikke timerad eller prosjekt. Andre trenger prosjekt og timerad». Tilleggsoppsettet bestemmer
 * pr. type hva tillegget føres mot.
 *
 * - `prosjekt` (forvalg, dagens oppførsel): prosjekt påkrevd, timerad valgfri.
 * - `prosjekt_og_timerad`: timerad påkrevd i dagskortets vindu på web og på serveren for det kallet.
 * - `ingen` (leveranse B, Kenneth 2026-11-28: «Tillegg uten prosjekt kan være knyttet til en
 *   kostnad på reise uten prosjekt»): føres uten prosjekt fra dagskortets vindu, og kan få et
 *   prosjekt direkte (2026-11-29: «direkte valg, som for reise»).
 *
 * Prosjektkort-modus er unntatt.
 */
export const TILLEGG_PROSJEKTKRAV = ["prosjekt", "prosjekt_og_timerad", "ingen"] as const;

export type TilleggProsjektkrav = (typeof TILLEGG_PROSJEKTKRAV)[number];

/** Ukjent eller manglende verdi (eldre klient, eldre rad) = dagens oppførsel. */
export function lesTilleggProsjektkrav(verdi: unknown): TilleggProsjektkrav {
  return verdi === "prosjekt_og_timerad" || verdi === "ingen" ? verdi : "prosjekt";
}

export function tilleggKreverTimerad(verdi: unknown): boolean {
  return lesTilleggProsjektkrav(verdi) === "prosjekt_og_timerad";
}

/** Leveranse B: bare typen «Ingen» kan stå uten prosjekt. */
export function tilleggKanStaaUtenProsjekt(verdi: unknown): boolean {
  return lesTilleggProsjektkrav(verdi) === "ingen";
}

export type TilleggUtenProsjektGrunn = "tilleggUtenProsjektKreverIngen" | "tilleggUtenProsjektMedKnytning";

/** Feiltekster (nb) til serverens avvisning; web viser samme med `timer.tillegg.<grunn>`. */
export const TILLEGG_UTEN_PROSJEKT_MELDING: Record<TilleggUtenProsjektGrunn, string> = {
  tilleggUtenProsjektKreverIngen: "Dette tillegget føres mot et prosjekt. Velg prosjektet det hører til.",
  tilleggUtenProsjektMedKnytning: "Et tillegg uten prosjekt kan ikke ha byggeplass, underprosjekt eller timerad.",
};

/**
 * Leveranse B: et tillegg uten prosjekt er gyldig bare for typen «Ingen», og uten byggeplass,
 * underprosjekt og timerad (som CHECK `sheet_tillegg_uten_prosjekt_chk`). Et tillegg med prosjekt
 * er alltid gyldig her. Returnerer grunnen, eller null.
 */
export function validerTilleggUtenProsjekt(
  rad: {
    utenProsjekt?: boolean | null;
    byggeplassId?: string | null;
    externalCostObjectId?: string | null;
    sheetTimerId?: string | null;
  },
  prosjektkrav: unknown,
): TilleggUtenProsjektGrunn | null {
  if (!rad.utenProsjekt) return null;
  if (!tilleggKanStaaUtenProsjekt(prosjektkrav)) return "tilleggUtenProsjektKreverIngen";
  if (rad.byggeplassId || rad.externalCostObjectId || rad.sheetTimerId) return "tilleggUtenProsjektMedKnytning";
  return null;
}

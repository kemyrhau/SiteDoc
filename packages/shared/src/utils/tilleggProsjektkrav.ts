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
  tilleggUtenProsjektMedKnytning:
    "Et tillegg uten prosjekt kan ikke ha byggeplass eller underprosjekt, og kan bare stå på en timerad uten prosjekt (kurs eller reise).",
};

/**
 * Leveranse B: et tillegg uten prosjekt er gyldig bare for typen «Valgfritt» (`ingen`), og uten
 * byggeplass og underprosjekt (CHECK `sheet_tillegg_uten_prosjekt_chk`). KØ V5 (Kenneth 2026-11-30:
 * «b»): en timerad er tillatt bare når den er en reise uten prosjekt (`timerad`, slått opp av
 * kalleren; utelatt = ukjent → avvises). Kenneth 2026-12-06 («kurs er også en timerad» · «ja»): også
 * en kursrad — enhver timerad uten prosjekt (reise eller fravær-art). Et tillegg med prosjekt er
 * alltid gyldig her.
 * Returnerer grunnen, eller null.
 */
export function validerTilleggUtenProsjekt(
  rad: {
    utenProsjekt?: boolean | null;
    byggeplassId?: string | null;
    externalCostObjectId?: string | null;
    sheetTimerId?: string | null;
  },
  prosjektkrav: unknown,
  timerad?: { erReise?: boolean | null; utenProsjekt?: boolean | null } | null,
): TilleggUtenProsjektGrunn | null {
  if (!rad.utenProsjekt) return null;
  if (!tilleggKanStaaUtenProsjekt(prosjektkrav)) return "tilleggUtenProsjektKreverIngen";
  if (rad.byggeplassId || rad.externalCostObjectId) return "tilleggUtenProsjektMedKnytning";
  if (rad.sheetTimerId && !timerad?.utenProsjekt) return "tilleggUtenProsjektMedKnytning";
  return null;
}

/**
 * KØ V5 (Kenneth 2026-11-30): en reise flyttes til «Uten prosjekt». Tillegg av typen «Valgfritt»
 * følger med; ett eneste tillegg som føres mot et prosjekt («Prosjekt», «Prosjekt og timerad»),
 * sperrer hele flyttingen (R8), også når typene er blandet. Returnerer tilleggene som sperrer.
 */
export function tilleggSomSperrerUtenProsjekt<T extends { prosjektkrav: unknown }>(tillegg: readonly T[]): T[] {
  return tillegg.filter((t) => !tilleggKanStaaUtenProsjekt(t.prosjektkrav));
}

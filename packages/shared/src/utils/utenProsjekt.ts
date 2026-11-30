/**
 * Fravær uten prosjekt (kort-id-spec § 11.2). Databasens CHECK sikrer formen
 * (ingen prosjekt, byggeplass, underprosjekt, maskin eller reise når flagget er
 * satt), men kan ikke lese lønnsarten. Denne funksjonen bærer resten: flagget
 * krever en lønnsart av typen «fravaer». Kalles fra hver server-skrivevei
 * (§ 11.4), syncBatch (§ 11.3) og F7 (lonnsart.oppdater).
 *
 * Reise uten prosjekt (vedtak-timer-web.md § Dagskort-modus punkt 4, Kenneth 2026-11-28: «nei,
 * reise kan starte dersom man skal på kurs eller møte. Da er ikke prosjekt opprettet.»): flagget
 * sammen med `erReise` er en reise uten prosjekt — ikke fravær, og uten krav til lønnsart. Den har
 * heller ingen prosjekt, byggeplass, underprosjekt eller maskin (CHECK-ens tredje form). Hva raden
 * ER, leses med `utenProsjektArt` — ett sted, så andre rader uten prosjekt (tillegg) kan gjenbruke.
 */

export type UtenProsjektGrunn =
  /** Flagget satt, men lønnsarten er ikke fravær. */
  | "utenProsjektKreverFravaer"
  /** Flagget satt sammen med prosjekt, byggeplass, underprosjekt, maskin eller reise. */
  | "utenProsjektMedKnytning"
  /** Uten flagg og uten prosjekt — arbeidsrad må ha prosjekt. */
  | "manglerProsjekt";

export interface UtenProsjektRad {
  utenProsjekt?: boolean | null;
  projectId?: string | null;
  byggeplassId?: string | null;
  externalCostObjectId?: string | null;
  vehicleId?: string | null;
  erReise?: boolean | null;
}

export type UtenProsjektResultat = { ok: true } | { ok: false; grunn: UtenProsjektGrunn };

/** Hva en rad uten prosjekt er: «fravaer», «reise», eller `null` når raden har prosjekt. */
export type UtenProsjektArt = "fravaer" | "reise";

/** Lagret rad (`utenProsjekt`-flagget, eller `projectId === null` på eldre lesere) → art. */
export function utenProsjektArt(rad: {
  utenProsjekt?: boolean | null;
  projectId?: string | null;
  erReise?: boolean | null;
}): UtenProsjektArt | null {
  if (!rad.utenProsjekt && rad.projectId !== null) return null;
  return rad.erReise ? "reise" : "fravaer";
}

export function validerUtenProsjekt(
  rad: UtenProsjektRad,
  lonnsartType: string | null | undefined,
): UtenProsjektResultat {
  if (rad.utenProsjekt) {
    const knytning = !!(rad.projectId || rad.byggeplassId || rad.externalCostObjectId || rad.vehicleId);
    // Reise uten prosjekt: ingen krav til lønnsart, men ingen knytning (CHECK-ens tredje form).
    if (rad.erReise) return knytning ? { ok: false, grunn: "utenProsjektMedKnytning" } : { ok: true };
    if (lonnsartType !== "fravaer") return { ok: false, grunn: "utenProsjektKreverFravaer" };
    if (knytning) return { ok: false, grunn: "utenProsjektMedKnytning" };
    return { ok: true };
  }
  if (!rad.projectId) return { ok: false, grunn: "manglerProsjekt" };
  return { ok: true };
}

/** Brukervendt melding (server-feil; api har ingen server-i18n). */
export const UTEN_PROSJEKT_MELDING: Record<UtenProsjektGrunn, string> = {
  utenProsjektKreverFravaer: "Rad uten prosjekt krever en lønnsart av typen fravær",
  utenProsjektMedKnytning: "En rad uten prosjekt kan ikke ha prosjekt, underprosjekt, byggeplass eller maskin",
  manglerProsjekt: "Prosjekt er påkrevd",
};

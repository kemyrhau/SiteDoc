/**
 * Feilteksten fra `prosjekt.settLivssyklus` (runde 26 funn 1: «livssyklus.gate.arkivMangler» vistes
 * rått på Firma → Prosjekter). Arkivgaten sender en i18n-nøkkel som melding på PRECONDITION_FAILED
 * (`livssyklus.gate.arkivMangler` / `arkivUtlopt` / `arkivForGammelt`); alle flater som kaller
 * mutasjonen viser feilen via denne, så nøkkelen aldri når brukeren.
 */
export const LIVSSYKLUS_GATE_PREFIKS = "livssyklus.gate.";

export function erLivssyklusGatefeil(feil: { message: string; data?: { code?: string } | null }): boolean {
  return feil.data?.code === "PRECONDITION_FAILED" && feil.message.startsWith(LIVSSYKLUS_GATE_PREFIKS);
}

export function livssyklusFeiltekst(
  feil: { message: string; data?: { code?: string } | null },
  t: (noekkel: string) => string,
): string {
  return erLivssyklusGatefeil(feil) ? t(feil.message) : feil.message;
}

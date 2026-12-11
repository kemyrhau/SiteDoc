/**
 * Hvorfor en eksport ikke ga fil (ordre 2026-12-11, Kenneth: «en blokering må fortelle hva som er
 * feil. at det fins 140 uattesterte linjer sier ingen ting om. hvorfor eksport ikke fungerer»).
 *
 * Årsaken regnes ut fra eksportens egne data (mottaker i malen, krysset, malens radtyper og om
 * perioden har timer), ikke fra det skjermen står på — et malklikk kan bytte mottaker i samme klikk.
 */
export type EksportSperreArsak = "laster" | "radtyper" | "ekstern" | "ikkeAttestert" | "ingenTimer";

export function eksportSperreArsak(a: {
  /** Rapporten er ikke lastet ennå. */
  laster?: boolean;
  /** Mottaker i malen/oppsettet er kunden (bare attesterte timer). */
  ekstern: boolean;
  /** «Ta med uattesterte» gjelder eksporten (bare intern). */
  taMedUattesterte: boolean;
  /** Rader i eksportens utvalg med malens radtyper, og med alle radtyper. `null` = ikke målt. */
  raderMedMalensTyper: number | null;
  raderMedAlleTyper: number | null;
  /** Perioden og filteret har timer i det hele tatt (alle sedler, attestert eller ikke). */
  periodenHarTimer: boolean;
}): EksportSperreArsak {
  if (a.laster) return "laster";
  if ((a.raderMedAlleTyper ?? 0) > 0 && a.raderMedMalensTyper === 0) return "radtyper";
  if (a.periodenHarTimer && a.ekstern) return "ekstern";
  if (a.periodenHarTimer && !a.taMedUattesterte) return "ikkeAttestert";
  return "ingenTimer";
}

/** i18n-nøkkelen for årsaken. */
export function eksportSperreNokkel(arsak: EksportSperreArsak): string {
  return `firma.timer.rapport.eksport.sperre.${arsak}`;
}

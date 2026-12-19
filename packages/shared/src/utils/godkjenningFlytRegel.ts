/**
 * Godkjenning — én godkjenningsmal alene i sin flyt.
 * TILLEGG 2 (Kenneth 2026-12-19, ordrett): «en begrensning -> jeg ønsker at en godkjenningsmal kun kan ha
 * denne ene i sin dokumentflyt. det kan kun opprettes en godkjenningsmal pr dokumentflyt. ingen oppgaver
 * eller sjekklister kan kobles inn i denne flyten».
 * TILLEGG 3 (Kenneth 2026-12-19, ordrett): «si fra ved oppretting hvorfor noe avvises, endten det er andre
 * maler fra før inne eller at noen legger til maler etterpå».
 * godkjenning-modul-utredning.md § 3.
 *
 * Én regel og ett sett nøkler for server (alle veier som skriver `dokumentflyt_maler`) og web (flytoppsettets
 * «+ Legg til mal», flytvelgeren i malbyggeren). Input er kategoriene (`ReportTemplate.category`).
 */
export type GodkjenningKoblingGrunn =
  /** Godkjenningsmal → flyt som har andre maler. */
  | "flytHarAndreMaler"
  /** Oppgave-/sjekklistemal → flyt med godkjenningsmal. */
  | "godkjenningsflyt"
  /** Andre godkjenningsmal → flyt med godkjenningsmal. */
  | "harGodkjenningsmal";

/** i18n-nøkkel for grunnen (nb + en) — samme tekst i UI og i serverens feil. */
export const GODKJENNING_KOBLING_NOKKEL: Record<GodkjenningKoblingGrunn, string> = {
  flytHarAndreMaler: "dokumentflyt.feil.flytHarAndreMaler",
  godkjenningsflyt: "dokumentflyt.feil.godkjenningsflyt",
  harGodkjenningsmal: "dokumentflyt.feil.harGodkjenningsmal",
};

/**
 * Hvorfor kan en mal av kategorien `ny` ikke kobles til en flyt som har malene `eksisterende`?
 * `null` = kan kobles.
 */
export function godkjenningKoblingGrunn(
  eksisterende: readonly string[],
  ny: string,
): GodkjenningKoblingGrunn | null {
  const harGodkjenning = eksisterende.includes("godkjenning");
  if (ny === "godkjenning") {
    if (harGodkjenning) return "harGodkjenningsmal";
    return eksisterende.length > 0 ? "flytHarAndreMaler" : null;
  }
  return harGodkjenning ? "godkjenningsflyt" : null;
}

/**
 * Et helt malsett for én flyt: `beholdt` står i flyten fra før, `nye` legges til i rekkefølge.
 * Returnerer grunnen for den første malen som ikke kan legges til.
 */
export function godkjenningMalsettGrunn(
  beholdt: readonly string[],
  nye: readonly string[],
): GodkjenningKoblingGrunn | null {
  const flyt = [...beholdt];
  for (const ny of nye) {
    const grunn = godkjenningKoblingGrunn(flyt, ny);
    if (grunn) return grunn;
    flyt.push(ny);
  }
  return null;
}

/**
 * Rapportsidens hurtigvalg for periode. Datoene regnes og formateres i lokal tid: `toISOString()` av lokal
 * midnatt ga dagen før øst for UTC (målt TZ=Europe/Oslo 13.12.2026: «Denne måneden» 2026-11-30–2026-12-30).
 *
 * «Denne måneden» = første dag i måneden til og med i dag (Kenneth 2026-12-13: «denne måneden 01.12 - dd.mm»).
 * Den er også standardperioden når siden åpner uten parametere. De andre valgene er uendret.
 */

export type HurtigPeriode = "denne-uken" | "forrige-uken" | "denne-maaneden" | "forrige-maaneden";

/** `YYYY-MM-DD` av datoens lokale kalenderdag. */
export function lokalIsoDato(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function hurtigPeriode(type: HurtigPeriode, naa: Date = new Date()): { fra: string; til: string } {
  const aar = naa.getFullYear();
  const mnd = naa.getMonth();
  let fra: Date;
  let til: Date;
  if (type === "denne-uken" || type === "forrige-uken") {
    const dag = (naa.getDay() + 6) % 7; // mandag = 0
    fra = new Date(aar, mnd, naa.getDate() - dag - (type === "forrige-uken" ? 7 : 0));
    til = new Date(fra.getFullYear(), fra.getMonth(), fra.getDate() + 6);
  } else if (type === "denne-maaneden") {
    fra = new Date(aar, mnd, 1);
    til = new Date(aar, mnd, naa.getDate());
  } else {
    fra = new Date(aar, mnd - 1, 1);
    til = new Date(aar, mnd, 0);
  }
  return { fra: lokalIsoDato(fra), til: lokalIsoDato(til) };
}

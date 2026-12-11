/**
 * Testdatoer som aldri havner på en helgedag (ordre 2026-12-11 «m1-integrasjonstesten glir inn i
 * helga»). Etter helg-normen (`4e1b320d`) er hele en lørdag eller søndag overtid i et firma uten
 * helgenorm, så en test som regner normal + overtid må stå på en hverdag. Datoer regnet fra i dag
 * gled før med kalenderen og ble røde i helga. Skal en test sjekke helg, bruker den en fast helgedag.
 */

const DAG_MS = 86_400_000;

const erHelg = (t: number): boolean => {
  const ukedag = new Date(t).getUTCDay();
  return ukedag === 0 || ukedag === 6;
};

/**
 * Den `n`-te hverdagen (0 = første) fra i dag + `fraDager`, talt i retning `retning`.
 * `hverdag(-2, 0)` = siste hverdag minst to dager tilbake; `hverdag(-2, 1)` = hverdagen før den.
 * Ulike `n` gir alltid ulike datoer. Returnerer `YYYY-MM-DD` (UTC).
 */
export function hverdag(fraDager: number, n: number, retning: 1 | -1 = fraDager < 0 ? -1 : 1, nå = Date.now()): string {
  const idag = new Date(nå);
  let t = Date.UTC(idag.getUTCFullYear(), idag.getUTCMonth(), idag.getUTCDate()) + fraDager * DAG_MS;
  let igjen = n;
  for (;;) {
    if (!erHelg(t)) {
      if (igjen === 0) break;
      igjen--;
    }
    t += retning * DAG_MS;
  }
  return new Date(t).toISOString().slice(0, 10);
}

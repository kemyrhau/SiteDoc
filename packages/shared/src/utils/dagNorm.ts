/**
 * H1a — norm pr. dagtype (B79 ja, B86 ja; Kenneth 2026-11-24, bestilt 2026-12-06). Spec:
 * `docs/claude/web-timeforing/4-17-attestering-del-i-l.md` del L.
 *
 * Én regel for server (`hentEffektivArbeidstid`), ukenormen og attesteringen. Rene funksjoner.
 *  - Dagtypen: helligdag i firmakalenderen går foran ukedagen; ellers lørdag, søndag eller hverdag.
 *  - Dagens norm: hverdag = firmaets dagsnorm; lørdag og søndag = dagsnormen når firmaet har krysset
 *    av dagen som arbeidsdag (RETUR 2, Kenneth 2026-12-09: «ja, følg kalenderen»), 0 uten avkrysning
 *    (standard); helligdag = 0. Kalenderdagen går foran ukedagen: halvdag gir timene på
 *    raden (`timerOverstyr`), firma-fri gir 0. Fellesferie og klemdager endrer ikke normen.
 *  - `dagsnorm` (hverdagsnormen) står uendret ved siden av; fraværstaket og normtaket leser den.
 */

export const DAGTYPER = ["hverdag", "lordag", "sondag", "helligdag"] as const;
export type Dagtype = (typeof DAGTYPER)[number];

/** Dagtypene firmaet kan gjøre til arbeidsdag (B79). */
export const HELG_DAGTYPER = ["lordag", "sondag"] as const;
export type HelgDagtype = (typeof HELG_DAGTYPER)[number];

/**
 * Firmaets avkryssede helgedager: nøkkelen finnes = arbeidsdag, mangler = fridag (norm 0). Tallet er
 * raden i `timer.dagtype_normer` og leses ikke lenger — en arbeidsdag får `dagsnorm` for datoen, så
 * sommertid og perioder i firmakalenderen følger med. Kolonnen fjernes eventuelt etter to-stegs-policyen.
 */
export type HelgNormer = Partial<Record<HelgDagtype, number>>;

/** Kalenderradene som endrer normen (B86). Andre typer ignoreres. */
export type KalenderNormRad = { type: string; timerOverstyr: number | null };

const ukedag = (isoDato: string): number => {
  const [aar, mnd, dag] = isoDato.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(aar ?? 1970, (mnd ?? 1) - 1, dag ?? 1)).getUTCDay();
};

/** Dagtypen for en dato (YYYY-MM-DD). En helligdag i kalenderen går foran ukedagen. */
export function bestemDagtype(isoDato: string, kalender: readonly { type: string }[] = []): Dagtype {
  if (kalender.some((k) => k.type === "helligdag")) return "helligdag";
  const d = ukedag(isoDato);
  if (d === 6) return "lordag";
  if (d === 0) return "sondag";
  return "hverdag";
}

const rund2 = (n: number): number => Math.round(n * 100) / 100;

/**
 * Dagens norm i timer. `dagsnorm` er firmaets hverdagsnorm (sommertid er alt tatt med).
 * Rekkefølge: helligdag → 0; firma-fri → 0; halvdag med timer → timene; lørdag/søndag →
 * `dagsnorm` hvis avkrysset, ellers 0; hverdag → `dagsnorm`.
 */
export function beregnDagensNorm(a: {
  dagtype: Dagtype;
  dagsnorm: number;
  helgNormer?: HelgNormer;
  kalender?: readonly KalenderNormRad[];
}): number {
  const kalender = a.kalender ?? [];
  if (a.dagtype === "helligdag" || kalender.some((k) => k.type === "helligdag")) return 0;
  if (kalender.some((k) => k.type === "firma_fri")) return 0;
  const halvdag = kalender.find((k) => k.type === "halvdag" && k.timerOverstyr !== null);
  if (halvdag) return rund2(Math.max(0, halvdag.timerOverstyr!));
  if (a.dagtype === "lordag" || a.dagtype === "sondag") {
    return a.helgNormer?.[a.dagtype] !== undefined ? Math.max(0, a.dagsnorm) : 0;
  }
  return Math.max(0, a.dagsnorm);
}

/** Bare halvdag, firma-fri og helligdag leses fra kalenderen for normen. */
export const KALENDERTYPER_FOR_NORM = ["helligdag", "halvdag", "firma_fri"] as const;

// ============================================================================
//  Ukenorm — avledet, ALDRI lagret verdi (ORDRE 2 STEG 1, designnotat § D1).
//
//  37,5 t (vinter) / 40 t (sommer) forekommer ALDRI som literal. Ukenormen er
//  emergent: summen av DAGENS NORM for ukens sju dager (man–søn, H1a/B79).
//  Lørdag og søndag gir 0 uten firmaets norm; helligdag og firma-fri gir 0,
//  halvdag gir timene på kalenderraden (B86) — regelen bor i `dagNorm.ts`, og
//  serverens injektor leser `hentEffektivArbeidstid(...).dagensNorm`.
//
//  Dagsnorm-oppslaget er en INJISERT avhengighet — samme regnestykke, to
//  datakilder:
//    · server: hentEffektivArbeidstid(orgId, dato).dagensNorm (eneste kaller i dag)
//  Injektoren fanger organizationId i en closure og returnerer den effektive
//  normen for datoen (0 for helligdag/firma_fri, redusert for halvdag). Denne
//  funksjonen er ren aritmetikk over de per-dag-verdiene — ingen regel-kunnskap,
//  ingen ny lagring, ingen ny innstilling.
//
//  Overgangsuker regnes BLANDET: en uke der sommertid starter onsdag får norm =
//  2 vinterdager + 3 sommerdager. Det er en konsekvens av modellen, ikke et
//  valg — og skal vises per uke i UI, aldri som fast tall.
// ============================================================================

export interface UkenormDag {
  /** ISO-dato YYYY-MM-DD. */
  dato: string;
  /** Effektiv dagsnorm i timer for denne datoen (fra injisert oppslag). */
  dagsnorm: number;
}

export interface UkenormResultat {
  /** Ukenorm i timer = Σ dagens norm for ukens dager (man–søn). */
  norm: number;
  /** Per-dag-nedbryting for ukens dager (transparens i UI). */
  perDag: UkenormDag[];
}

/**
 * Mandagens ISO-dato (YYYY-MM-DD, UTC) for uken en dato faller i. Delt uke-
 * nøkkel for klient-gruppering (attestantvarselet grupperer sedler pr. uke).
 * Godtar Date eller ISO-streng; tidssone-nøytral (UTC-kalenderdato).
 */
export function mandagIso(dato: Date | string): string {
  const d = typeof dato === "string" ? new Date(dato) : dato;
  const u = new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()),
  );
  const dag = u.getUTCDay(); // 0=søndag, 1=mandag
  const diff = dag === 0 ? -6 : 1 - dag;
  u.setUTCDate(u.getUTCDate() + diff);
  return u.toISOString().slice(0, 10);
}

/** Legg `n` dager til en ISO-dato (YYYY-MM-DD) i UTC. Ren, tidssone-nøytral. */
function leggTilDager(isoDato: string, n: number): string {
  const [aar, mnd, dag] = isoDato.split("-").map(Number);
  const d = new Date(Date.UTC(aar ?? 1970, (mnd ?? 1) - 1, dag ?? 1));
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/**
 * Beregn ukenorm fra ukestart (mandag, YYYY-MM-DD) ved å summere dagens norm
 * for man–søn via det injiserte oppslaget.
 *
 * @param ukestart      Mandagens ISO-dato (YYYY-MM-DD).
 * @param hentDagsnorm  Injisert: dato (YYYY-MM-DD) → effektiv dagsnorm i timer.
 *                      Skal returnere 0 for helligdag/firma_fri og redusert
 *                      norm for halvdag — kalender-kunnskapen bor i injektoren.
 * @param arbeidsdager  Antall dager fra ukestart (default 7 = man–søn, H1a). Helgen
 *                      bidrar med 0 når firmaet ikke har gjort den til arbeidsdag.
 */
export function beregnUkenorm(
  ukestart: string,
  hentDagsnorm: (dato: string) => number,
  arbeidsdager = 7,
): UkenormResultat {
  const perDag: UkenormDag[] = [];
  for (let i = 0; i < arbeidsdager; i++) {
    const dato = leggTilDager(ukestart, i);
    const dagsnorm = Math.max(0, hentDagsnorm(dato));
    perDag.push({ dato, dagsnorm });
  }
  const norm = Math.round(perDag.reduce((sum, d) => sum + d.dagsnorm, 0) * 100) / 100;
  return { norm, perDag };
}

/**
 * R33-F (Kenneth 2026-12-03: «arbeider skal alltid kunne selv bestemme fra til,
 * vi foreslår bare»): arbeiderens Fra/Til i Bekreft dag.
 *
 * - Flyttes Fra forbi Til (eller til lik), foreslås Til = ny Fra + forrige
 *   varighet, kappet ved 23:59 samme dato (som `rundTilNarmeste` og
 *   `manuellDag`). Arbeideren kan endre Til fritt etterpå.
 * - Står Til ≤ Fra etter arbeiderens egen retting, er det en melding under
 *   feltet og en sperre på [Bekreft] — feltet og resten av redigeringen står.
 *
 * REN: ingen React Native-avhengighet.
 */
import { hhmmTilMin, minTilHhmm } from "@sitedoc/shared";
import type { DagsforslagDag, DagsforslagRetting } from "./dagsforslag";

const SISTE_MINUTT = 23 * 60 + 59;
/** Varighet når forrige Fra/Til alt sto feil vei (samme som `manuellDag`). */
const RESERVE_VARIGHET_MIN = 60;

/**
 * Til-forslaget når arbeideren setter ny Fra. null = Til står (ny Fra er før Til).
 */
export function foreslaaTilVedNyFra(nyFra: string, fra: string, til: string): string | null {
  const nyFraMin = hhmmTilMin(nyFra);
  const tilMin = hhmmTilMin(til);
  if (nyFraMin < tilMin) return null;
  const varighet = tilMin - hhmmTilMin(fra);
  const neste = nyFraMin + (varighet > 0 ? varighet : RESERVE_VARIGHET_MIN);
  return minTilHhmm(Math.min(neste, SISTE_MINUTT));
}

/** Til ≤ Fra (samme dato). */
export function fraTilUgyldig(fra: string, til: string): boolean {
  return hhmmTilMin(til) <= hhmmTilMin(fra);
}

const hhmm = (iso: string) => {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

/**
 * Arbeidets Fra/Til slik datokortet viser dem: fra radene; uten arbeidsrader
 * fra arbeidsvinduet mellom reisene, ellers segmentet.
 */
export function arbeidFraTil(dag: Pick<DagsforslagDag, "rader" | "segmentStartIso" | "segmentSluttIso">): {
  fra: string;
  til: string;
} {
  const vanlige = dag.rader.filter((r) => !r.overforing);
  const arbeid = vanlige.filter((r) => !r.erReise);
  const ut = vanlige.find((r) => r.erReise && r.reiseRetning === "ut");
  const retur = vanlige.find((r) => r.erReise && r.reiseRetning === "retur");
  return {
    fra: arbeid[0]?.fraTid ?? ut?.tilTid ?? hhmm(dag.segmentStartIso),
    til: arbeid[arbeid.length - 1]?.tilTid ?? retur?.fraTid ?? hhmm(dag.segmentSluttIso),
  };
}

/** Arbeideren har selv rettet Fra eller Til på datoen. */
export function harFraTilRetting(retting: DagsforslagRetting | undefined, dato: string): boolean {
  const r = retting?.perDato?.[dato];
  return !!(r?.arbeidFra || r?.arbeidTil);
}

/** Datoer der arbeiderens egen retting gir Til ≤ Fra (fjernet arbeid teller ikke). */
export function datoerMedUgyldigFraTil(
  datoer: DagsforslagDag[],
  retting: DagsforslagRetting | undefined,
): string[] {
  return datoer
    .filter((d) => !d.blokkert && !retting?.perDato?.[d.dato]?.fjernArbeid && harFraTilRetting(retting, d.dato))
    .filter((d) => {
      const { fra, til } = arbeidFraTil(d);
      return fraTilUgyldig(fra, til);
    })
    .map((d) => d.dato);
}

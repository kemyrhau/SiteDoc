/**
 * Felles bildekomprimering for telefon og web (CLAUDE.md: «Bilder komprimeres til
 * 300–400 KB før opplasting»). Telefonen (`apps/mobile/src/services/bilde.ts`
 * `komprimer()`) og web (`apps/web/src/lib/komprimerBilde.ts`) bruker de samme
 * parameterne, slik at et bilde lastet opp fra PC gir samme resultat som fra
 * telefonen (grunnregel 5).
 *
 * Løkken: første forsøk på `BILDE_START_KVALITET`. Er fila over maks, senkes
 * kvaliteten fra `BILDE_TRINN_START` i steg på `BILDE_KVALITET_STEG` til maks er
 * nådd (eller kvaliteten er under `BILDE_MIN_KVALITET`). Havnet fila under min,
 * prøves én mellomkvalitet (+`BILDE_MELLOM_TILLEGG`) som brukes hvis den holder maks.
 */
export const BILDE_MAKS_BREDDE = 1920;
export const BILDE_MAL_MAKS_KB = 400;
export const BILDE_MAL_MIN_KB = 300;
/**
 * Bredde:høyde for bildeplassen i rapport, PDF og utskrift. Kamerabildet i appen beskjæres
 * fra midten til dette forholdet; bilder fra fil/galleri beholdes hele (Kenneth 2026-12-05).
 */
export const BILDE_FORHOLD = 5 / 4;
export const BILDE_START_KVALITET = 0.8;
export const BILDE_TRINN_START = 0.7;
export const BILDE_KVALITET_STEG = 0.1;
export const BILDE_MIN_KVALITET = 0.1;
export const BILDE_MELLOM_TILLEGG = 0.15;

export interface BildeUtsnitt {
  x: number;
  y: number;
  bredde: number;
  hoyde: number;
}

/** 5:4-utsnitt fra midten. Er bildet alt 5:4 (±0,01), brukes hele bildet. */
export function beregnBildeUtsnitt(bredde: number, hoyde: number): BildeUtsnitt {
  const forhold = bredde / hoyde;
  if (Math.abs(forhold - BILDE_FORHOLD) < 0.01) return { x: 0, y: 0, bredde, hoyde };
  if (forhold > BILDE_FORHOLD) {
    const nyBredde = Math.round(hoyde * BILDE_FORHOLD);
    return { x: Math.round((bredde - nyBredde) / 2), y: 0, bredde: nyBredde, hoyde };
  }
  const nyHoyde = Math.round(bredde / BILDE_FORHOLD);
  return { x: 0, y: Math.round((hoyde - nyHoyde) / 2), bredde, hoyde: nyHoyde };
}

/** Målstørrelse etter skalering til maks bredde. Skalerer aldri opp. */
export function beregnMalStorrelse(bredde: number, hoyde: number): { bredde: number; hoyde: number } {
  if (bredde <= BILDE_MAKS_BREDDE) return { bredde, hoyde };
  return { bredde: BILDE_MAKS_BREDDE, hoyde: Math.round((hoyde * BILDE_MAKS_BREDDE) / bredde) };
}

/** Pikselbudsjett for bilder som ikke beskjæres: samme antall piksler som et 5:4-bilde i 1920 bredde. */
export const BILDE_PIKSELBUDSJETT = BILDE_MAKS_BREDDE * Math.round(BILDE_MAKS_BREDDE / BILDE_FORHOLD);

export interface KomprimeringValg {
  /**
   * `true`: 5:4-utsnitt fra midten (bare appens kamera). Ellers (standard): hele bildet
   * beholdes, bare krympet til pikselbudsjettet.
   */
  beskjaer?: boolean;
}

/**
 * To veier (Kenneth 2026-12-05): «bilder tatt med kamera i appen, tar bildet direkte i 5:4»;
 * bilder fra galleri/bildearkiv og alle web-opplastinger beskjæres ikke — plassen i rapporten
 * er 5:4 og viser hele bildet. Telefonen: `taBilde()` og KameraModal → KAMERA; `velgBilde(r)` → FIL.
 */
export const KOMPRIMERING_KAMERA: KomprimeringValg = { beskjaer: true };
export const KOMPRIMERING_FIL: KomprimeringValg = { beskjaer: false };

/**
 * Kvitteringer (tillegg/utlegg) beskjæres ikke — Kenneth 2026-12-05: «hele kvitteringen
 * lagres og bare krympes i størrelse». Brukes av web og telefon.
 */
export const KVITTERING_KOMPRIMERING: KomprimeringValg = { beskjaer: false };

/**
 * Utsnitt og målstørrelse for ett bilde.
 * - Uten beskjæring (standard, `KOMPRIMERING_FIL`): hele bildet, skalert så bredde × høyde ≤ `BILDE_PIKSELBUDSJETT`.
 * - Beskjæring (`KOMPRIMERING_KAMERA`): 5:4 fra midten, maks 1920 bredde.
 *   En lang stående kvittering (1:3) blir da ~991×2974 i stedet for 640×1920, så teksten
 *   holder seg lesbar, og filstørrelsen havner i samme område som et vanlig bilde.
 * Skalerer aldri opp.
 */
export function planleggBildeKomprimering(
  bredde: number,
  hoyde: number,
  valg: KomprimeringValg = KOMPRIMERING_FIL,
): { utsnitt: BildeUtsnitt; mal: { bredde: number; hoyde: number } } {
  if (valg.beskjaer !== true) {
    const utsnitt = { x: 0, y: 0, bredde, hoyde };
    const piksler = bredde * hoyde;
    if (piksler <= BILDE_PIKSELBUDSJETT) return { utsnitt, mal: { bredde, hoyde } };
    const s = Math.sqrt(BILDE_PIKSELBUDSJETT / piksler);
    return { utsnitt, mal: { bredde: Math.floor(bredde * s), hoyde: Math.floor(hoyde * s) } };
  }
  const utsnitt = beregnBildeUtsnitt(bredde, hoyde);
  return { utsnitt, mal: beregnMalStorrelse(utsnitt.bredde, utsnitt.hoyde) };
}

/**
 * Kjører kvalitetsløkken over en koder (`kod(kvalitet)` → antall byte + resultat).
 * Ren og plattformuavhengig, slik at løkken testes uten canvas. Speiler telefonens
 * `komprimer()` trinn for trinn, også flyttallsaritmetikken (0,7 → 0,6 → … → 0,2;
 * mellomforsøket er telleren etter løkken + 0,15).
 */
export async function velgKomprimering<T>(
  kod: (kvalitet: number) => Promise<{ bytes: number; resultat: T }>,
): Promise<{ bytes: number; resultat: T; kvalitet: number }> {
  const maks = BILDE_MAL_MAKS_KB * 1024;
  const min = BILDE_MAL_MIN_KB * 1024;
  let siste = { ...(await kod(BILDE_START_KVALITET)), kvalitet: BILDE_START_KVALITET };
  let kvalitet = BILDE_TRINN_START;
  while (siste.bytes > maks && kvalitet >= BILDE_MIN_KVALITET) {
    siste = { ...(await kod(kvalitet)), kvalitet };
    kvalitet -= BILDE_KVALITET_STEG;
  }
  if (siste.bytes < min && kvalitet < BILDE_TRINN_START) {
    const mellom = kvalitet + BILDE_MELLOM_TILLEGG;
    const forsok = await kod(mellom);
    if (forsok.bytes <= maks) return { ...forsok, kvalitet: mellom };
  }
  return siste;
}

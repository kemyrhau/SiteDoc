/**
 * Desimalregelen for timer (Kenneth 2026-12-02: «la timer stå med to desimaler, en regel er
 * bedre enn to, litt her og litt der»; «timer to desimaler, mengder én desimal» → «ja»).
 * S0 (Kenneth 2026-12-02 «B117. ja»): flyttet fra `apps/web/src/lib/tallformat.ts`, så web og
 * telefon kan bruke én regel. Shared har ikke i18next: språket er påkrevd her, og webens
 * `lib/tallformat.ts` fyller inn aktivt i18next-språk.
 * - `formaterTimer`: timer (arbeid, reise, maskintimer) med nøyaktig 2 desimaler — «4,00», «0,92».
 * - `formaterMengde`: mengder (vare, antall på tillegg, maskinmengde) med 1 desimal, 2 når verdien
 *   har hundredeler, så lagret presisjon aldri avrundes bort — «2,3», «10,0», «2,25».
 * - `formaterBelop`: beløp med nøyaktig 2 desimaler.
 * Desimaltegn etter språket. Kun visning: det som sendes til serveren formateres aldri med disse.
 */

/** Språkkoden når Intl kjenner den, ellers `nb` (også for tom kode). */
export function tallLokale(sprak: string | null | undefined): string {
  if (!sprak) return "nb";
  try {
    Intl.NumberFormat.supportedLocalesOf([sprak]);
    return sprak;
  } catch {
    return "nb";
  }
}

export function formaterTimer(n: number, sprak: string | null | undefined): string {
  return n.toLocaleString(tallLokale(sprak), { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function formaterMengde(n: number, sprak: string | null | undefined): string {
  return n.toLocaleString(tallLokale(sprak), { minimumFractionDigits: 1, maximumFractionDigits: 2 });
}

export function formaterBelop(n: number, sprak: string | null | undefined): string {
  return n.toLocaleString(tallLokale(sprak), { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/**
 * Tallet i en tabellcelle etter kolonnen (`TIMER_TABELL_KOL`-nøklene): timer (arbeid, maskin, reise,
 * overtid) to desimaler, mengder (maskinmengde, varemengde, antall på tillegg) én. Øvrige
 * (beløp, km) to desimaler med komma, uten tusenskille — som før. Brukes av attesteringstabellen
 * og timerapportens Detaljer, så de følger samme regel.
 */
const TIMER_KOLONNER: ReadonlySet<string> = new Set(["timer", "maskintimer", "reisetimer", "overtid"]);
const MENGDE_KOLONNER: ReadonlySet<string> = new Set(["mengde", "varemengde", "antall"]);
export function tallICelle(k: string, n: number, sprak: string | null | undefined): string {
  if (TIMER_KOLONNER.has(k)) return formaterTimer(n, sprak);
  if (MENGDE_KOLONNER.has(k)) return formaterMengde(n, sprak);
  return n.toFixed(2).replace(".", ",");
}

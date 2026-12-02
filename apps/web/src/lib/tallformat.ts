import i18next from "i18next";

/**
 * Tallvisning i timer-web — desimalregelen (Kenneth 2026-12-02: «la timer stå med to desimaler,
 * en regel er bedre enn to, litt her og litt der»; «timer to desimaler, mengder én desimal» → «ja»):
 * - `formaterTimer`: timer (arbeid, reise, maskintimer) med nøyaktig 2 desimaler — «4,00», «0,92».
 * - `formaterMengde`: mengder (vare, antall på tillegg, maskinmengde) med 1 desimal, 2 når verdien
 *   har hundredeler, så lagret presisjon aldri avrundes bort — «2,3», «10,0», «2,25».
 * - `formaterBelop`: beløp med nøyaktig 2 desimaler.
 * Desimaltegn etter språket. Kun visning: det som sendes til serveren formateres aldri med disse.
 *
 * `sprak` utelatt → aktivt i18next-språk (samme som `i18n.language` i `useTranslation`);
 * komponentene re-rendres ved språkbytte, så verdien følger med. Mangler språket eller er
 * koden ugyldig for Intl, brukes `nb`.
 */
function lokale(sprak: string | undefined): string {
  const kode = sprak ?? i18next.language;
  if (!kode) return "nb";
  try {
    Intl.NumberFormat.supportedLocalesOf([kode]);
    return kode;
  } catch {
    return "nb";
  }
}

export function formaterTimer(n: number, sprak?: string): string {
  return n.toLocaleString(lokale(sprak), { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function formaterMengde(n: number, sprak?: string): string {
  return n.toLocaleString(lokale(sprak), { minimumFractionDigits: 1, maximumFractionDigits: 2 });
}

export function formaterBelop(n: number, sprak?: string): string {
  return n.toLocaleString(lokale(sprak), { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/**
 * Tallet i en tabellcelle etter kolonnen (`TIMER_TABELL_KOL`-nøklene): timer (arbeid, maskin, reise,
 * overtid) to desimaler, mengder (maskinmengde, varemengde, antall på tillegg) én. Øvrige
 * (beløp, km) to desimaler med komma, uten tusenskille — som før. Brukes av attesteringstabellen
 * og timerapportens Detaljer, så de følger samme regel.
 */
const TIMER_KOLONNER: ReadonlySet<string> = new Set(["timer", "maskintimer", "reisetimer", "overtid"]);
const MENGDE_KOLONNER: ReadonlySet<string> = new Set(["mengde", "varemengde", "antall"]);
export function tallICelle(k: string, n: number): string {
  if (TIMER_KOLONNER.has(k)) return formaterTimer(n);
  if (MENGDE_KOLONNER.has(k)) return formaterMengde(n);
  return n.toFixed(2).replace(".", ",");
}

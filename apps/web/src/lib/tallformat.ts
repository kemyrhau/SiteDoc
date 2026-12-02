import i18next from "i18next";
import {
  formaterBelop as delt_formaterBelop,
  formaterMengde as delt_formaterMengde,
  formaterTimer as delt_formaterTimer,
  tallICelle as delt_tallICelle,
} from "@sitedoc/shared";

/**
 * Tallvisning i timer-web — desimalregelen bor i `@sitedoc/shared` (`utils/tallformat.ts`, S0
 * Kenneth 2026-12-02 «B117. ja»: én regel for web og telefon). Denne fila fyller bare inn språket:
 * `sprak` utelatt → aktivt i18next-språk (samme som `i18n.language` i `useTranslation`);
 * komponentene re-rendres ved språkbytte, så verdien følger med. Mangler språket eller er
 * koden ugyldig for Intl, brukes `nb`. Ingen egen formatering her — den står i shared.
 */
const sprakEllerAktivt = (sprak: string | undefined): string | undefined => sprak ?? i18next.language;

export function formaterTimer(n: number, sprak?: string): string {
  return delt_formaterTimer(n, sprakEllerAktivt(sprak));
}

export function formaterMengde(n: number, sprak?: string): string {
  return delt_formaterMengde(n, sprakEllerAktivt(sprak));
}

export function formaterBelop(n: number, sprak?: string): string {
  return delt_formaterBelop(n, sprakEllerAktivt(sprak));
}

/** Tallet i en tabellcelle etter kolonnen — se `tallICelle` i shared. */
export function tallICelle(k: string, n: number): string {
  return delt_tallICelle(k, n, i18next.language);
}

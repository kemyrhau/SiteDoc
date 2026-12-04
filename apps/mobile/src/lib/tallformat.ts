import i18next from "i18next";
import {
  formaterBelop as delt_formaterBelop,
  formaterMengde as delt_formaterMengde,
  formaterTimer as delt_formaterTimer,
} from "@sitedoc/shared";

/**
 * F4 (ORDRE F1–F6 MOBIL, 2026-12-04): ett tallformat på telefonen, som web
 * (`apps/web/src/lib/tallformat.ts`). Desimalregelen bor i `@sitedoc/shared`
 * (`utils/tallformat.ts`, S0): timer to desimaler, mengder én (to ved
 * hundredeler), beløp to. Denne fila fyller bare inn aktivt i18next-språk.
 * Kun visning — verdier i inndatafelt og til serveren formateres ikke her.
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

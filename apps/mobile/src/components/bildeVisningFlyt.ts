/**
 * Ren flyt for fullskjerm-bildevisningen på telefonen (ORDRE 2026-12-04 «Bildevisning i sjekkliste»).
 * Ingen RN-import, så den kan testes i node. Brukes av `BildeVisning` og `FeltDokumentasjon`.
 *
 * Annoter fra visningen: visningen lukkes først, annoteringen åpnes når modalen er helt borte —
 * to modaler oppå hverandre virker ikke på iOS. iOS melder «borte» via `Modal.onDismiss`;
 * Android har ikke `onDismiss`, så der meldes det straks.
 */

import { blaIndeks, kanBla, type BlaRetning } from "@sitedoc/shared";

/** Indeks i visningen for et trykket bilde; `null` hvis id-en ikke er et bilde i lista. */
export function visningsIndeks(bilder: readonly { id: string }[], id: string): number | null {
  const i = bilder.findIndex((b) => b.id === id);
  return i < 0 ? null : i;
}

/** iOS venter på `onDismiss`; andre plattformer melder «lukket» straks. */
export function meldLukketStraks(os: string): boolean {
  return os !== "ios";
}

/** Verdien til `Modal.onDismiss`: bare på iOS. */
export function onDismissFor(os: string, onLukket?: () => void): (() => void) | undefined {
  return os === "ios" ? onLukket : undefined;
}

/** Lukk-knappen (X / tilbake). */
export function lukkVisning(os: string, onLukk: () => void, onLukket?: () => void): void {
  onLukk();
  if (meldLukketStraks(os)) onLukket?.();
}

/** «Annoter»-knappen i visningen. */
export function trykkAnnoter(
  os: string,
  id: string,
  onAnnoter: (id: string) => void,
  onLukket?: () => void,
): void {
  onAnnoter(id);
  if (meldLukketStraks(os)) onLukket?.();
}

/** Feltets `onAnnoter`: husk bildet og lukk visningen. */
export function annoterEtterLukk(
  id: string,
  husk: { current: string | null },
  lukk: (indeks: null) => void,
): void {
  husk.current = id;
  lukk(null);
}

/** Feltets `onLukket`: hent (og glem) bildet som skal annoteres, om noe. */
export function hentAnnoterEtterLukk(husk: { current: string | null }): string | null {
  const id = husk.current;
  husk.current = null;
  return id;
}

/**
 * Annoteringen er lukket (Ferdig/Avbryt). Ble den åpnet fra visningen, åpnes visningen igjen på
 * samme bilde (runde 40 steg 2, Kenneth 2026-12-05: «gå tilbake til bildevisningen»). Gir indeksen
 * og glemmer bildet; `null` når annoteringen kom fra verktøylinja eller bildet er borte.
 */
export function tilbakeTilVisning(husk: { current: string | null }, bilder: readonly { id: string }[]): number | null {
  const id = husk.current;
  husk.current = null;
  return id ? visningsIndeks(bilder, id) : null;
}

/**
 * ‹ › på telefonen (runde 39 funn B): neste indeks i retningen, eller `null` i enden. Stopper i
 * endene som sveipet (ingen rundgang).
 */
export function pilIndeks(indeks: number, antall: number, retning: BlaRetning): number | null {
  return kanBla(indeks, antall, retning, false) ? blaIndeks(indeks, antall, retning, false) : null;
}

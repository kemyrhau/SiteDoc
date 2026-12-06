import { useEffect, useRef } from "react";

/**
 * Retur runde 45 (Kenneth 2026-12-06 «dersom vi har begrensede valg på et timekort, da må vi forklare
 * hva som mangler»; ordren: «Lenken skal gi fokus i det feltet som faktisk fyller kravet»).
 *
 * `Modal` (`@sitedoc/ui`) åpner med `dialog.showModal()`, og nettleseren setter da fokus på første
 * fokuserbare element (lukkeknappen). Reacts `autoFocus` kjører før det og blir overstyrt. Hooken
 * setter fokus i neste bilde, etter at dialogen er åpnet. `aktiv` = vinduet ble åpnet for å fylle feltet.
 */
export function useFokusEtterAapning<T extends HTMLElement>(aktiv: boolean) {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (!aktiv) return;
    const id = requestAnimationFrame(() => ref.current?.focus());
    return () => cancelAnimationFrame(id);
  }, [aktiv]);
  return ref;
}

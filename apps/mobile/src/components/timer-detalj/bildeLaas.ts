import { useCallback, useRef, useState } from "react";

/**
 * o13 pkt. 4 (Kenneth 2026-12-05): synkron lås rundt et bildevalg (kamera/galleri → komprimering →
 * lokal lagring). `disabled={arbeider}` virker først etter neste tegning, så et dobbelttrykk i de
 * 2–3 s galleriet bruker på å åpne kunne starte to valg. Ref-en settes før første `await`.
 * Ren funksjon (testbar uten React): andre kall mens låsen er tatt, gjør ingenting.
 */
export async function kjorBildeLaast(
  laas: { current: boolean },
  arbeid: () => Promise<void>,
  settBehandler: (b: boolean) => void,
): Promise<void> {
  if (laas.current) return;
  laas.current = true;
  settBehandler(true);
  try {
    await arbeid();
  } finally {
    laas.current = false;
    settBehandler(false);
  }
}

/** `behandler` = true fra trykket til bildet ligger i lista (eller valget er avbrutt). */
export function useBildeLaas() {
  const laas = useRef(false);
  const [behandler, setBehandler] = useState(false);
  const kjor = useCallback(
    (arbeid: () => Promise<void>) => kjorBildeLaast(laas, arbeid, setBehandler),
    [],
  );
  return { behandler, kjor };
}

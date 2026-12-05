/**
 * Vedlegg-id-ene i et felt (topp-nivå `vedlegg` og i repeater-rader, rekursivt). Klienten sender
 * dem som `baseVedlegg` pr. sendt felt — de vedleggene den kjente til — så serveren bare sletter
 * et vedlegg klienten beviselig hadde og fjernet (Kontrollør-RETUR SLETT BILDE 2026-12-05). En stale
 * klient som aldri så et bilde en annen la til, kan da ikke slette det.
 */
export function vedleggIder(node: unknown, ut: string[] = []): string[] {
  if (Array.isArray(node)) {
    for (const el of node) vedleggIder(el, ut);
    return ut;
  }
  if (node === null || typeof node !== "object") return ut;
  for (const [nokkel, verdi] of Object.entries(node as Record<string, unknown>)) {
    if (nokkel === "vedlegg" && Array.isArray(verdi)) {
      for (const v of verdi) {
        const id = (v as { id?: unknown } | null)?.id;
        if (typeof id === "string" && !ut.includes(id)) ut.push(id);
      }
    } else {
      vedleggIder(verdi, ut);
    }
  }
  return ut;
}

/** `baseVedlegg` for de sendte feltene: id-ene i hvert felts basis (det klienten sist var synket mot). */
export function byggBaseVedlegg(
  feltIder: readonly string[],
  basis: (feltId: string) => unknown,
): Record<string, string[]> {
  return Object.fromEntries(feltIder.map((id) => [id, vedleggIder(basis(id))]));
}

/**
 * Url-en pr. vedlegg-id i en node (første forekomst, rekursivt) — klientens url-basis for «rydd
 * pil-kopi» (Kenneth 2026-12-05). Serveren rydder forrige utflatede kopi bare når klienten beviselig
 * kjente den (`baseVedleggUrl`); lokale url-er (file://) ignoreres der.
 */
export function vedleggUrler(node: unknown, ut: Record<string, string> = {}): Record<string, string> {
  if (Array.isArray(node)) {
    for (const el of node) vedleggUrler(el, ut);
    return ut;
  }
  if (node === null || typeof node !== "object") return ut;
  for (const [nokkel, verdi] of Object.entries(node as Record<string, unknown>)) {
    if (nokkel === "vedlegg" && Array.isArray(verdi)) {
      for (const v of verdi) {
        const { id, url } = (v ?? {}) as { id?: unknown; url?: unknown };
        if (typeof id === "string" && typeof url === "string" && !(id in ut)) ut[id] = url;
      }
    } else {
      vedleggUrler(verdi, ut);
    }
  }
  return ut;
}

/** `baseVedleggUrl`: url-basisen for vedleggene i `baseVedlegg` (de sendte feltene). */
export function byggBaseVedleggUrl(
  baseVedlegg: Record<string, readonly string[]>,
  urler: Record<string, string>,
): Record<string, string> {
  const ut: Record<string, string> = {};
  for (const ider of Object.values(baseVedlegg)) {
    for (const id of ider) if (urler[id] !== undefined) ut[id] = urler[id]!;
  }
  return ut;
}

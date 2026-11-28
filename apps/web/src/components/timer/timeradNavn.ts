/**
 * Timeradens navn slik brukeren kjenner den: «07:00–15:00 · Timelønn». Brukt i slettevinduet
 * (runde 9) og under maskinene i «Rediger arbeid» (runde 10), så samme rad heter det samme.
 */
export function timeradNavn(
  rad: { fraTid: string | null; tilTid: string | null; lonnsartId: string },
  lonnsarter: ReadonlyArray<{ id: string; navn: string }> | undefined,
): string {
  const tid = rad.fraTid && rad.tilTid ? `${rad.fraTid.slice(0, 5)}–${rad.tilTid.slice(0, 5)}` : null;
  const art = lonnsarter?.find((l) => l.id === rad.lonnsartId)?.navn ?? null;
  return [tid, art].filter(Boolean).join(" · ") || "—";
}

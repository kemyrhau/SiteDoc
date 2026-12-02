/**
 * Prosjektmodul-tilstand slik `modul.hentForProsjekt` sender den: `ProjectModule`-rader med
 * `status` (`aktiv|arkivert|slettet`), ikke `active`. Samme regel som web
 * (`sidebar-elementer.tsx`, `byggeplass-kontekst.tsx`) og serverens `krevProsjektModul`.
 */
export type ProsjektModulRad = { moduleSlug: string; status?: string | null };

export function prosjektModulAktiv(
  moduler: ReadonlyArray<ProsjektModulRad> | null | undefined,
  slug: string,
): boolean {
  return !!moduler?.some((m) => m.moduleSlug === slug && m.status === "aktiv");
}

/** P0 (mobil-timeforing-plan § 6): flaggene Hjem viser PSI-kortet, innsjekken og 3D-lenkene etter. */
export function hjemModulFlagg(moduler: ReadonlyArray<ProsjektModulRad> | null | undefined): {
  psi: boolean;
  tredje: boolean;
} {
  return { psi: prosjektModulAktiv(moduler, "psi"), tredje: prosjektModulAktiv(moduler, "3d-visning") };
}

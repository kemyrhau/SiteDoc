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

/** Modulene Hjem styrer etter. Oppgaver og Sjekklister er fundament (Kenneth-vedtak 2026-08-28), ikke moduler. */
export const HJEM_MODULER = {
  psi: "psi",
  tredje: "3d-visning",
  kontrollplan: "kontrollplan",
  hms: "hms-avvik",
} as const;

export type HjemModulFlagg = Record<keyof typeof HJEM_MODULER, boolean>;

/**
 * Flaggene Hjem viser PSI-kortet, innsjekken, 3D-lenkene, Kontrollplaner og HMS etter
 * (P0, R33-H). R33-H (Kenneth 2026-12-03: «kun skjul når en modul er avslått»): ukjent
 * modulstatus (`undefined`/`null`, aldri hentet og ingen lagret) → alt vises. En kjent liste
 * skjuler modulen som mangler eller ikke er `aktiv` (arkivert, slettet).
 */
export function hjemModulFlagg(moduler: ReadonlyArray<ProsjektModulRad> | null | undefined): HjemModulFlagg {
  const vis = (slug: string) => moduler == null || prosjektModulAktiv(moduler, slug);
  return {
    psi: vis(HJEM_MODULER.psi),
    tredje: vis(HJEM_MODULER.tredje),
    kontrollplan: vis(HJEM_MODULER.kontrollplan),
    hms: vis(HJEM_MODULER.hms),
  };
}

/**
 * R33-H: serverens svar går foran; uten svar (uten nett, eller før første svar) brukes siste
 * kjente status lagret på enheten. Ingen av delene → `undefined` (ukjent → vis).
 */
export function velgHjemModuler(
  server: ReadonlyArray<ProsjektModulRad> | null | undefined,
  lagret: ReadonlyArray<ProsjektModulRad> | null | undefined,
): ReadonlyArray<ProsjektModulRad> | undefined {
  return server ?? lagret ?? undefined;
}

/**
 * R33-H: lagret status gjelder bare prosjektet den ble lest for. Bytter brukeren prosjekt før
 * lesingen for det nye er ferdig, står forrige prosjekts verdi i tilstanden — den skal ikke brukes
 * (ukjent → `null` → vis), ellers skjuler Hjem moduler etter feil prosjekt.
 */
export function lagretForProsjekt(
  lagret: { projectId: string; moduler: ProsjektModulRad[] | null } | null | undefined,
  valgtProsjektId: string | null | undefined,
): ProsjektModulRad[] | null {
  return lagret != null && lagret.projectId === valgtProsjektId ? lagret.moduler : null;
}

/** Lagringsformen: bare de aktive slugene (mangler = av). Liten verdi, tåler SecureStore. */
export function modulerTilLagring(moduler: ReadonlyArray<ProsjektModulRad>): string {
  return JSON.stringify(moduler.filter((m) => m.status === "aktiv").map((m) => m.moduleSlug));
}

/** Tilbake til modulrader. Ugyldig eller tom verdi → `null` (ukjent). */
export function modulerFraLagring(raw: string | null | undefined): ProsjektModulRad[] | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    return parsed
      .filter((v): v is string => typeof v === "string")
      .map((moduleSlug) => ({ moduleSlug, status: "aktiv" }));
  } catch {
    return null;
  }
}

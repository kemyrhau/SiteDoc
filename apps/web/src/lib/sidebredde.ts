/**
 * Bredderegel for sider (POST 2026-12-17 (5) del B, Kenneth: «vi må tilby bredere visning ved behov»).
 * Regelen står i `docs/claude/retningslinjer/ui-standarder.md` § Sidebredde.
 *
 * - Tabellsider (rapport, lister) bruker hele bredden og følger sidefeltet når det kollapses.
 * - Skjema- og innstillingssider beholder `mx-auto max-w-7xl`.
 * - Små skjermer: full bredde uansett; en bred tabell ruller sideveis (`overflow-x-auto` rundt tabellen).
 */
export const SMAL_SIDE = "mx-auto max-w-7xl";
export const BRED_SIDE = "w-full min-w-0";

/** Firma → Timer: fanene som er tabeller/lister. Oversikt, Oppsett og Utleggskategorier er skjema. */
const FIRMA_TIMER_TABELLSIDER = ["rapport", "lonnsarter", "aktiviteter", "tillegg"] as const;

export function firmaTimerSidebredde(pathname: string): string {
  const del = pathname.replace(/^\/dashbord\/firma\/timer\/?/, "").split("/")[0] ?? "";
  return (FIRMA_TIMER_TABELLSIDER as readonly string[]).includes(del) ? BRED_SIDE : SMAL_SIDE;
}

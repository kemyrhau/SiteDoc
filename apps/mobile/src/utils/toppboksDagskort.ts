/**
 * Toppboksen på dagskortet (`app/timer/[id].tsx`). Kenneth 2026-12-06 («Ja, fjern den»):
 * en dag uten prosjekt viser «Uten prosjekt» og ingen «Velg byggeplass»-linje — byggeplass
 * hører til et prosjekt. Med prosjekt står boksen som før.
 */
export function toppboksDagskort(projectId: string | null | undefined): {
  utenProsjekt: boolean;
  visByggeplassLinje: boolean;
} {
  const utenProsjekt = !projectId;
  return { utenProsjekt, visByggeplassLinje: !utenProsjekt };
}

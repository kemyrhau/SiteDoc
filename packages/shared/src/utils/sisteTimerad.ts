/**
 * Vedtak punkt 10, V1 (Kenneth 2026-11-29: «det bør foreslå sist førte timerad» · «Sist opprettet»
 * · «sjekk om dette fungerer godt … Sist ført kan bety en morgenrad som ble ført sent»): timeraden
 * et tillegg av typen «Prosjekt og timerad» forvelges på. Regelen står bare her, så et bytte til
 * klokkeslett er en endring i `nyest`.
 *
 * Gjeldende regel: sist opprettet arbeidsrad (`createdAt`); finnes ingen arbeidsrad, sist opprettet
 * reise. Rad uten `createdAt` regnes som eldst. `rader` er velgerens rader (prosjektets, ikke
 * erstattet).
 */
export interface SisteTimeradRad {
  createdAt?: string | Date | null;
  erReise?: boolean | null;
}

const tid = (r: SisteTimeradRad): number => {
  if (!r.createdAt) return Number.NEGATIVE_INFINITY;
  const t = new Date(r.createdAt).getTime();
  return Number.isNaN(t) ? Number.NEGATIVE_INFINITY : t;
};

/** Regelen: er `r` nyere enn `beste`? (Likhet → den siste i lista.) */
const nyest = (r: SisteTimeradRad, beste: SisteTimeradRad): boolean => tid(r) >= tid(beste);

export function sisteTimerad<T extends SisteTimeradRad>(rader: readonly T[]): T | undefined {
  const siste = (liste: readonly T[]) =>
    liste.reduce<T | undefined>((beste, r) => (!beste || nyest(r, beste) ? r : beste), undefined);
  return siste(rader.filter((r) => !r.erReise)) ?? siste(rader.filter((r) => r.erReise));
}

/**
 * Plan § 8.22 L3a (Bilde 2-jobben): regler for jobbskjemaet på dagssiden (prosjektkort-modus).
 * Rene funksjoner — testes uten React. Tidsregnestykket er delt med serveren (`regnJobbTid`).
 */
import { erGyldigHhmm, hhmmTilMin, tilFraAntall } from "@sitedoc/shared";

// Forvalget for neste jobb bor i shared (S0, Kenneth 2026-12-02 «B117. ja»).
export { nyJobbForslag, senesteTilTid, type SkjemaKilde } from "@sitedoc/shared";

export type SkjemaArbeidsrad = {
  id: string;
  fraTid: string | null;
  tilTid: string | null;
  lonnsartId: string;
  pauseMin: number;
  attestertStatus?: string | null;
};

/**
 * Jobbens arbeidslinjer i rekkefølge når skjemaet kan vise jobben, ellers null (jobben står
 * som i dag). Skjemaet viser én linje, eller to der linje 2 er en overtidsart rett etter
 * linje 1. Mer enn to linjer, hull, linje uten fra–til eller attestert linje → null.
 */
export function jobbSkjemaLinjer<R extends SkjemaArbeidsrad>(
  arbeid: readonly R[],
  erOvertidsart: (lonnsartId: string) => boolean,
): R[] | null {
  if (arbeid.length < 1 || arbeid.length > 2) return null;
  if (arbeid.some((r) => !r.fraTid || !r.tilTid)) return null;
  if (arbeid.some((r) => r.attestertStatus === "attestert" || r.attestertStatus === "erstattet")) return null;
  const sortert = [...arbeid].sort((a, b) => hhmmTilMin(a.fraTid!) - hhmmTilMin(b.fraTid!));
  const [l1, l2] = sortert as [R, R | undefined];
  if (l2) {
    if (l2.fraTid !== l1.tilTid) return null;
    if (!erOvertidsart(l2.lonnsartId)) return null;
    if (erOvertidsart(l1.lonnsartId)) return null;
  }
  return sortert;
}

/** Pausefeltet som heltall minutter; tomt = 0, ugyldig = NaN (valideres av `validerJobbTid`). */
export function lesPauseMin(v: string): number {
  const s = v.trim();
  if (s === "") return 0;
  return /^\d+$/.test(s) ? Number(s) : Number.NaN;
}

/** Timefeltet som tall; komma eller punktum. Tomt, ugyldig eller ≤ 0 = null. */
export function lesTimer(v: string): number | null {
  const s = v.trim().replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(s) && !/^\.\d+$/.test(s)) return null;
  const n = Number(s);
  return n > 0 ? n : null;
}

/**
 * Plan § 8.22 O2: Til når arbeideren skriver timer — Fra + timer + pause, via den delte
 * `tilFraAntall` (pausepunkt = Fra, så hele pausen ligger i jobben, som `regnJobbTid` regner).
 * Tom/ugyldig Fra eller ugyldige timer → null (ingenting regnes ut).
 */
export function tilFraTimer(fra: string, timerTekst: string, pauseMin: number): string | null {
  if (!erGyldigHhmm(fra)) return null;
  const n = lesTimer(timerTekst);
  if (n === null || !Number.isInteger(pauseMin) || pauseMin < 0) return null;
  return tilFraAntall(fra, n, fra, pauseMin);
}

/**
 * Klokkefeltets steg i minutter (`step` = steg × 60) — samme regel som timevinduets `timeStep`:
 * firmaets runding, maks 30 (Chrome skjuler minuttene ved større steg), ellers 15.
 */
export function klokkeSteg(tidsrundingMinutter: number | null | undefined): number {
  return Math.min(tidsrundingMinutter && tidsrundingMinutter > 0 ? tidsrundingMinutter : 15, 30);
}

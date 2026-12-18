import type { TFunction } from "i18next";

/**
 * Ordre 2026-12-18 pkt 4 (Kenneth: «selv om tiden registreres som arbeid med standard timelønnn,
 * bør også disse linjer si at det er reise, selv om dette ikke teller som reisetid i summering»):
 * hoveren på merket «Reise» ved lønnsarten for reise ført som arbeidstid (`erArbeidstidReise`).
 * Raden bærer ikke terskelen (sporet lagres bare på reisetid), så firmaets terskel brukes: med
 * minutter-terskel og kortere reise sier den «under terskel», ellers «ført som arbeidstid».
 * Delt av attesteringstabellen og registreringspanelet.
 */
export function reiseArbeidHover(
  t: TFunction,
  innstilling: { reiseTerskelEnhet?: string | null; reiseTerskelMin?: number | null } | null | undefined,
  linje: { timer: number | null; betegnelse: string },
): string {
  const minutter = Math.round((linje.timer ?? 0) * 60);
  const art = linje.betegnelse;
  const terskelMin = innstilling?.reiseTerskelMin ?? null;
  if (innstilling?.reiseTerskelEnhet !== "km" && terskelMin != null && minutter < terskelMin) {
    return t("timer.attestering.registrering.reiseArbeid.underTerskel", { terskel: t("timer.reiseTerskel.min", { min: terskelMin }), art });
  }
  return t("timer.attestering.registrering.reiseArbeid.somArbeid", { art });
}

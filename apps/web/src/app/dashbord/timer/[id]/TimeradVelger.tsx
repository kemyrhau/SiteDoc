"use client";

import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { SokbarNedtrekk } from "@/components/timer/SokbarNedtrekk";
import { sisteTimerad } from "@sitedoc/shared";

/** Feltene velgeren trenger fra en timerad (sedelens `timer`-rader). */
export type TimeradValgRad = {
  id: string;
  projectId: string;
  fraTid: string | null;
  tilTid: string | null;
  timer: unknown;
  attestertStatus: string | null;
  erReise?: boolean;
  /** Vedtak punkt 10, V1: forvalget er sist opprettede timerad (`sisteTimerad`). */
  createdAt?: string | Date | null;
  /** Retur 1 runde 6: tillegg og utlegg arver timeradens underprosjekt. */
  externalCostObjectId?: string | null;
  /** Vedtak punkt 10 (Kenneth «1(1)»): tillegget foreslår timeradens byggeplass (null = sedelens). */
  byggeplassId?: string | null;
};

const tilTall = (v: unknown): number => (v === null || v === undefined ? 0 : Number(v));

/**
 * Runde 6 (Kenneth 2026-11-27: «Varer, utlegg, tillegg … disse må knyttes til menneskets timer ·
 * reisetid og knyttes til prosjekt»; bare dagskort). Timeradene et tillegg eller utlegg kan stå
 * på: prosjektets arbeid og reise, ikke erstattet. Forvalgt når prosjektet har én; ved redigering
 * radens egen. `timerader` utelatt (prosjektkort-modus, eller åpnet fra en jobb) = ingen velger,
 * og payloaden er som før.
 *
 * Retur 1 runde 6 (Kenneth: «Ja, arv timeraden»): underprosjektet utledes av serveren fra valgt
 * timerad (`ecoId` viser det).
 *
 * Runde 11 (Kenneth 2026-11-28: «diett og tillegg trenger i utgangspunktet ikke en timerad. men
 * det er viktig at man kan velge prosjekt å føre tillegg og utlegg mot rett prosjet», «Ja,
 * valgfri»): timeraden er frivillig. «Ingen timerad» står øverst og er forvalgt for ny rad, også
 * når prosjektet har én timerad; redigering viser radens egen. Uten timerad velger brukeren
 * underprosjekt selv (`koblet` = false). Prosjekt uten timerader: ingen velger.
 * `onKobleFra`: fra en timerad til «Ingen» får underprosjekt-feltet timeradens, så ingenting
 * forsvinner stille.
 */
export function useTimeradValg(
  timerader: readonly TimeradValgRad[] | undefined,
  projectId: string,
  lagret: string | null | undefined,
  onKobleFra?: (ecoId: string | null) => void,
  /** Kalles når brukeren velger en timerad (ikke ved åpning). Tillegget foreslår da byggeplassen. */
  onVelgRad?: (rad: TimeradValgRad) => void,
  /**
   * Vedtak punkt 10, V1: forvelg siste timerad (`sisteTimerad`) så lenge brukeren ikke har valgt
   * selv. Avledet, ikke lagret: slås forvalget av (typen byttes), står velgeren på «Ingen timerad».
   */
  forvalg = false,
) {
  const rader = useMemo(
    () =>
      (timerader ?? [])
        .filter((r) => r.projectId === projectId && r.attestertStatus !== "erstattet")
        .sort((a, b) => (a.fraTid ?? "").localeCompare(b.fraTid ?? "")),
    [timerader, projectId],
  );
  const [valgtId, setIdRaw] = useState<string>(() =>
    lagret && rader.some((r) => r.id === lagret) ? lagret : "",
  );
  const [brukerValgt, setBrukerValgt] = useState(false);
  const id = forvalg && !brukerValgt && !lagret ? (sisteTimerad(rader)?.id ?? "") : valgtId;
  const aktiv = timerader !== undefined && rader.length > 0;
  const valgt = rader.find((r) => r.id === id);
  const setId = (nyId: string) => {
    if (!nyId && valgt) onKobleFra?.(valgt.externalCostObjectId ?? null);
    const ny = nyId ? rader.find((r) => r.id === nyId) : undefined;
    if (ny) onVelgRad?.(ny);
    setBrukerValgt(true);
    setIdRaw(nyId);
  };
  return {
    aktiv,
    rader,
    id,
    setId,
    /** En timerad er valgt: underprosjektet arves av serveren og vises som tekst. */
    koblet: aktiv && !!valgt,
    payload: aktiv ? { sheetTimerId: valgt ? valgt.id : null } : {},
    /** Valgt timerads underprosjekt (null = uten); `undefined` = ingen rad valgt. */
    ecoId: valgt ? (valgt.externalCostObjectId ?? null) : undefined,
    /** V2: valgt timerads byggeplass (null = sedelens); `undefined` = ingen rad valgt. */
    byggeplassId: valgt ? (valgt.byggeplassId ?? null) : undefined,
  };
}

export function TimeradVelger({
  valg,
  pakrevd = false,
  pakrevdTekst,
  ingenTekst,
}: {
  valg: ReturnType<typeof useTimeradValg>;
  /** Vedtak punkt 10: tilleggstypen føres mot en timerad — feltet merkes og forklares. */
  pakrevd?: boolean;
  /** RETUR 4 R9: utlegg uten prosjekt forklarer kravet selv (reise uten prosjekt), ikke tilleggets tekst. */
  pakrevdTekst?: string;
  /**
   * Kenneth 2026-12-06 («Forsvinner: tillegg under «Ingen timerad»»): tillegg med prosjekt i
   * dagskortet har ikke «Ingen timerad» som valg — den tomme linja heter «Velg timerad» (ny rad)
   * eller «Mangler timerad» (eldre rad uten timerad). Utelatt = som før.
   */
  ingenTekst?: string;
}) {
  const { t } = useTranslation();
  if (!valg.aktiv) {
    // Krever typen timerad og prosjektet har ingen, sier vinduet hvorfor Lagre er sperret.
    if (!pakrevd) return null;
    return (
      <p className="text-sm text-amber-700" data-testid="timerad-pakrevd-ingen">
        {pakrevdTekst ?? t("timer.tillegg.timeradPaakrevdIngen")}
      </p>
    );
  }
  return (
    <div>
      <label className="mb-1 block text-sm font-medium text-gray-700">
        {t("timer.felt.timerad")}
        {pakrevd && <span className="ml-1 text-red-600">*</span>}
      </label>
      <SokbarNedtrekk
        value={valg.id}
        onChange={(e) => valg.setId(e.target.value)}
        className="w-full rounded border border-gray-300 px-3 py-2 text-sm"
        data-testid="timerad-velger"
      >
        <option value="">{ingenTekst ?? t("timer.timeradValg.ingen")}</option>
        {valg.rader.map((r) => {
          const v = { fra: r.fraTid ?? "", til: r.tilTid ?? "", timer: tilTall(r.timer) };
          return (
            <option key={r.id} value={r.id}>
              {r.erReise ? t("timer.timeradValg.reise", v) : t("timer.maskinTimerad.valg", v)}
            </option>
          );
        })}
      </SokbarNedtrekk>
      {pakrevd && !valg.id && (
        <p className="mt-1 text-xs text-amber-700" data-testid="timerad-pakrevd">
          {pakrevdTekst ?? t("timer.tillegg.timeradPaakrevd")}
        </p>
      )}
    </div>
  );
}

"use client";

import { CheckCircle2, ClipboardCheck, FileCheck, FileText } from "lucide-react";
import { useTranslation } from "react-i18next";

/**
 * Funn 3 (2026-08-22): visuelt skille mellom malkategoriene. Skillet bæres av ikon-FORMEN
 * (S/H-lesbar, jf. arkiv-vedtaket — ikke farge alene); fargen er kun dekor oppå.
 * `aria-label` gir samme skille for skjermleser.
 *
 * Godkjenning (Kenneth 2026-12-19: «kan vi lage et icon som definerer denne slik at vi ikke låser
 * prefiks til kun GM»): en godkjenningsmal kjennes på kategorien, aldri på prefikset, og vises
 * med `FileCheck` — samme form som merket for underprosjekt fra godkjenningssak (spec § 5.2).
 */
export function MalKategoriMerke({
  category,
  className = "h-3 w-3",
}: {
  category: string;
  className?: string;
}) {
  const { t } = useTranslation();
  if (category === "godkjenning")
    return (
      <FileCheck
        className={`${className} shrink-0 text-emerald-600`}
        aria-label={t("maler.godkjenningsmal")}
        data-mal-kategori="godkjenning"
      />
    );
  if (category === "sjekkliste")
    return <ClipboardCheck className={`${className} shrink-0 text-blue-600`} aria-label="Sjekklistemal" />;
  if (category === "oppgave")
    return <CheckCircle2 className={`${className} shrink-0 text-amber-600`} aria-label="Oppgavemal" />;
  return <FileText className={`${className} shrink-0 text-gray-400`} aria-label="Mal" />;
}

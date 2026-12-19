"use client";

import { useTranslation } from "react-i18next";
import { GODKJENNING_KOBLING_NOKKEL, type GodkjenningKoblingGrunn as Grunn } from "@sitedoc/shared";

/**
 * TILLEGG 3 (Kenneth 2026-12-19): «si fra ved oppretting hvorfor noe avvises, endten det er andre maler fra
 * før inne eller at noen legger til maler etterpå». Grunnen står som synlig tekst ved det deaktiverte valget
 * (ikke bare tooltip — virker på berøring). Samme nøkler som serverens feil (`godkjenningFlytVakt`).
 */
export function GodkjenningKoblingGrunn({ grunn }: { grunn: Grunn }) {
  const { t } = useTranslation();
  return (
    <span className="block text-[11px] leading-snug text-amber-700" data-kobling-grunn={grunn}>
      {t(GODKJENNING_KOBLING_NOKKEL[grunn])}
    </span>
  );
}

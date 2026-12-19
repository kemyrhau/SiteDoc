"use client";

import { useTranslation } from "react-i18next";
import { HjelpKnapp, HjelpFane } from "@/components/hjelp/HjelpModal";
import { OppgaveListe } from "../oppgaver/OppgaveListe";

/**
 * Godkjenning (godkjenning-modul-utredning.md § 8 rad 1): egen dokumenttype, lagret som oppgave
 * med godkjenningsmal. Samme liste og detalj som Oppgaver, men egne saker — serveren lukker dem
 * for alle utenfor flyten (§ 3.3), og Oppgaver viser dem ikke.
 */
export default function GodkjenningSide() {
  const { t } = useTranslation();
  return (
    <div>
      <div className="flex items-center justify-end pt-4" data-godkjenning-hjelp>
        <HjelpKnapp>
          <HjelpFane tittel={t("hjelp.godkjenning.tittel")}>
            <p className="mb-3">{t("hjelp.godkjenning.beskrivelse")}</p>
            <h4 className="mb-1 font-semibold">{t("hjelp.godkjenning.lesingTittel")}</h4>
            <p className="mb-3">{t("hjelp.godkjenning.lesingBeskrivelse")}</p>
            <h4 className="mb-1 font-semibold">{t("hjelp.godkjenning.opprettTittel")}</h4>
            <p>{t("hjelp.godkjenning.opprettBeskrivelse")}</p>
          </HjelpFane>
        </HjelpKnapp>
      </div>
      <OppgaveListe dokumenttype="godkjenning" />
    </div>
  );
}

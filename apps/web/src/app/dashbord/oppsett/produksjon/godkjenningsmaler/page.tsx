"use client";

import { MalListe } from "../_components/MalListe";
import { useTranslation } from "react-i18next";
import { HjelpKnapp, HjelpFane } from "@/components/hjelp/HjelpModal";
import { useToppbarFiltre } from "@/hooks/useToppbarFiltre";

/** Godkjenningsmaler (godkjenning-modul-utredning.md § 2.1): malbyggerens fjerde side. */
export default function GodkjenningsmalerSide() {
  useToppbarFiltre({ byggeplass: false });
  const { t } = useTranslation();
  return (
    <MalListe
      kategori="godkjenning"
      tittel={t("oppsett.godkjenningsmaler")}
      opprettTekst={t("maler.nyGodkjenningsmal")}
      tomTittel={t("maler.ingenGodkjenningsmaler")}
      tomBeskrivelse={t("maler.ingenGodkjenningsmalBeskrivelse")}
      hjelpInnhold={
        <HjelpKnapp>
          <HjelpFane tittel={t("hjelp.godkjenningsmaler.hvaTittel")}>
            <p className="text-sm text-gray-600">{t("hjelp.godkjenningsmaler.hva")}</p>
          </HjelpFane>
        </HjelpKnapp>
      }
    />
  );
}

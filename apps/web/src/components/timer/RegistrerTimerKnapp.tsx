"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useTranslation } from "react-i18next";
import { ChevronDown, Plus } from "lucide-react";
import { gyldigRegistrerDato } from "@/lib/registrerTimer";
import { lokalIsoDato, medRetur } from "@/lib/tilbake-adresse";
import { REGISTRER_AKTIV_KLASSE, RegistrerDatoFelt, useRegistrerTimer } from "./RegistrerDato";

/**
 * w2 (B1): «+ Registrer timer» — ett trykk fra Timer-sidene til utfylt jobb.
 *
 * Prosjektkort-modus: `opprett` (finn-eller-lag) lager dagen stille med prosjektet og
 * byggeplassen fra toppen; ny dag får første jobb fra serveren. Finnes dagen, åpner dagssiden
 * timervinduet for neste jobb (nytt kort), eller tilbyr gjenåpning når dagen er sendt.
 *
 * REGISTRER-DATO (Kenneth 2026-11-25): hovedknappen fører på i dag (ett klikk). Pilen ved siden
 * av åpner «Velg dato» — samme flyt på en tidligere dag; dagens seddel røres ikke. Ingen dag
 * etter i dag.
 *
 * Dagskort-modus: uendret — «Ny dagsseddel» åpner skjemaet (B12 A, plan § 8.1 pkt 13).
 */
export function RegistrerTimerKnapp({
  organizationId,
  projectId,
  retur,
  dato,
}: {
  /** Firmaet timene føres på (innlogget firma). */
  organizationId: string | null;
  /** Prosjektet fra toppen (B2 trinn 3). Null = arbeideren velger på dagen. */
  projectId: string | null;
  /** w14 (TK4–TK5): adressen knappen står på. Skjemaet og dagen går tilbake dit. */
  retur?: string | null;
  /** REGISTRER-DATO: datoen «Velg dato» starter på (YYYY-MM-DD). Uten: i dag. «I dag» bruker den ikke. */
  dato?: string | null;
}) {
  const { t } = useTranslation();
  const reg = useRegistrerTimer({ organizationId, projectId, retur });
  const [velgerAapen, setVelgerAapen] = useState(false);
  const [valgtDato, setValgtDato] = useState<string>("");
  const velgerRef = useRef<HTMLDivElement>(null);

  // Velgeren lukkes ved klikk utenfor eller Escape.
  useEffect(() => {
    if (!velgerAapen) return;
    function utenfor(e: MouseEvent) {
      if (velgerRef.current && !velgerRef.current.contains(e.target as Node)) setVelgerAapen(false);
    }
    function tast(e: KeyboardEvent) {
      if (e.key === "Escape") setVelgerAapen(false);
    }
    document.addEventListener("mousedown", utenfor);
    document.addEventListener("keydown", tast);
    return () => {
      document.removeEventListener("mousedown", utenfor);
      document.removeEventListener("keydown", tast);
    };
  }, [velgerAapen]);

  const { kanFoereTimer, ansattFirmanavn, prosjektkortModus, klar } = reg;

  const deaktivertKlasse =
    "inline-flex shrink-0 cursor-not-allowed items-center gap-1 rounded bg-gray-200 px-3 py-2 text-sm font-medium text-gray-400";
  const aktivKlasse = REGISTRER_AKTIV_KLASSE;

  // Kenneth-vedtak 2026-10-09 (2): deaktivert (synlig) hvis ikke ansatt i firmaet.
  if (!kanFoereTimer) {
    return (
      <span className={deaktivertKlasse} title={t("timer.ikkeAnsatt", { firma: ansattFirmanavn })}>
        <Plus className="h-4 w-4" />
        {prosjektkortModus ? t("timer.registrerTimer") : t("timer.nyDagsseddel")}
      </span>
    );
  }

  if (!prosjektkortModus) {
    return (
      <Link href={medRetur("/dashbord/timer/ny", retur)} className={aktivKlasse}>
        <Plus className="h-4 w-4" />
        {t("timer.nyDagsseddel")}
      </Link>
    );
  }

  const iDag = lokalIsoDato(new Date());

  function aapneVelger() {
    setValgtDato(dato && gyldigRegistrerDato(dato, new Date()) ? dato : iDag);
    setVelgerAapen((a) => !a);
  }

  /** `iso` = dagen jobben føres på (YYYY-MM-DD). Finnes seddelen, åpnes den (`eksisterte`). */
  function registrer(iso: string) {
    setVelgerAapen(false);
    reg.registrer(iso);
  }

  return (
    <div ref={velgerRef} className="relative flex shrink-0 flex-col items-end gap-1">
      <div className="inline-flex">
        <button
          type="button"
          onClick={() => registrer(lokalIsoDato(new Date()))}
          disabled={!klar || reg.opptatt}
          title={t("timer.registrerDato.iDagHint")}
          className={`${aktivKlasse} rounded-r-none`}
        >
          <Plus className="h-4 w-4" />
          {t("timer.registrerTimer")}
        </button>
        <button
          type="button"
          onClick={aapneVelger}
          disabled={!klar || reg.opptatt}
          title={t("timer.registrerDato.velgDato")}
          aria-label={t("timer.registrerDato.velgDato")}
          aria-expanded={velgerAapen}
          className={`${aktivKlasse} rounded-l-none border-l border-white/30 px-2`}
        >
          <ChevronDown className="h-4 w-4" />
        </button>
      </div>
      {velgerAapen && (
        <div
          role="dialog"
          aria-label={t("timer.registrerDato.velgDato")}
          className="absolute right-0 top-full z-20 mt-1 w-64 rounded-lg border border-gray-200 bg-white p-3 text-left shadow-lg"
        >
          <RegistrerDatoFelt
            id="registrer-dato"
            valgtDato={valgtDato}
            settValgtDato={setValgtDato}
            onRegistrer={registrer}
            opptatt={reg.opptatt}
          />
        </div>
      )}
      {reg.feil && <p className="max-w-xs text-right text-xs text-red-600">{reg.feil}</p>}
    </div>
  );
}

"use client";

// K3 (Kenneth 2026-11-30, «jeg liker alternativ b»): ett statusikon pr. jobb i handlingskolonnen,
// prikker i dagsraden og en forklaringslinje over tabellen. Hvem/når står i hoverteksten; trykk på
// ikonet viser samme tekst (mobil har ingen hover). Skisse: relay/attestering-status-forslag.html.

import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { ArrowRight, Check } from "lucide-react";
import type { JobbStatus, JobbStatusType } from "./attestering-tabell";

type IkonType = Exclude<JobbStatusType, "venterPaaMeg">;

const toSiffer = (n: number) => String(n).padStart(2, "0");

/** Tekst for hover og trykk: «Attestert av deg 30.11 kl. 14:02», «Attesteres av lønnsansvarlig». */
export function statusTekst(s: JobbStatus, t: TFunction): string {
  const tid = (ved: Date | string | null) => {
    if (!ved) return null;
    const d = new Date(ved);
    return { dato: `${toSiffer(d.getDate())}.${toSiffer(d.getMonth() + 1)}`, tid: `${toSiffer(d.getHours())}:${toSiffer(d.getMinutes())}` };
  };
  switch (s.type) {
    case "venterPaaMeg":
      return t("timer.attestering.status.venterPaaDeg");
    case "sendesVidere":
      return s.attesteresAv === "lonnsansvarlig"
        ? t("timer.attestering.tabell.attesteresAvLonnsansvarlig")
        : s.prosjekt
          ? t("timer.attestering.status.attesteresAvProsjektleder", { prosjekt: s.prosjekt })
          : t("timer.attestering.status.attesteresAvProsjektlederUtenNavn");
    case "ikkeAttestert":
      return t(s.returnert ? "timer.attestering.status.returnert" : "timer.attestering.status.ikkeAttestert");
    case "attestertAvDeg": {
      const v = tid(s.ved);
      return v ? t("timer.attestering.status.attestertAvDegVed", v) : t("timer.attestering.status.attestertAvDeg");
    }
    case "attestertAvAndre": {
      if (!s.navn) return t("timer.attestering.status.attestertAvUkjent");
      const v = tid(s.ved);
      return v ? t("timer.attestering.status.attestertAvAnnenVed", { navn: s.navn, ...v }) : t("timer.attestering.status.attestertAvAnnen", { navn: s.navn });
    }
  }
}

const IKON_KLASSE: Record<IkonType, string> = {
  attestertAvDeg: "bg-green-700 text-white",
  attestertAvAndre: "border-2 border-green-700 bg-white text-green-700",
  sendesVidere: "border-2 border-dashed border-gray-400 bg-white text-gray-400",
  ikkeAttestert: "border-2 border-gray-400 bg-white",
};

function IkonInnhold({ type }: { type: IkonType }) {
  if (type === "attestertAvDeg" || type === "attestertAvAndre") return <Check className="h-3 w-3" strokeWidth={3} />;
  if (type === "sendesVidere") return <ArrowRight className="h-3 w-3" strokeWidth={3} />;
  return null;
}

function Ikon({ type }: { type: IkonType }) {
  return (
    <span className={`inline-flex h-[22px] w-[22px] items-center justify-center rounded-full ${IKON_KLASSE[type]}`}>
      <IkonInnhold type={type} />
    </span>
  );
}

/** Jobbens ikon. Trykk viser teksten ved siden av (berøringsskjerm); `title` gir hoveren. */
export function StatusIkon({ status }: { status: JobbStatus }) {
  const { t } = useTranslation();
  const [vis, setVis] = useState(false);
  if (status.type === "venterPaaMeg") return null;
  const tekst = statusTekst(status, t);
  return (
    <span
      className="relative inline-flex items-center"
      // R10: samme kjennetegn som det gamle merket «Attesteres av lønnsansvarlig».
      data-testid={status.type === "sendesVidere" && status.attesteresAv === "lonnsansvarlig" ? "attesteres-av-lonnsansvarlig" : "jobb-status"}
      data-status={status.type}
    >
      <button type="button" title={tekst} aria-label={tekst} aria-expanded={vis} onClick={(e) => { e.stopPropagation(); setVis((v) => !v); }} className="inline-flex cursor-help rounded-full">
        <Ikon type={status.type} />
      </button>
      {vis && (
        <span role="status" data-status-tekst="" className="absolute right-0 top-full z-20 mt-1 whitespace-nowrap rounded border border-gray-200 bg-white px-2 py-1 text-xs text-gray-700 shadow">
          {tekst}
        </span>
      )}
    </span>
  );
}

const PRIKK_KLASSE: Record<JobbStatusType, string> = {
  attestertAvDeg: "bg-green-700",
  attestertAvAndre: "border-2 border-green-700",
  venterPaaMeg: "border-2 border-gray-500",
  sendesVidere: "bg-gray-300",
  ikkeAttestert: "border-2 border-gray-300",
};

/** Dagsraden: én prikk pr. jobb i samme fargekode som ikonene. */
export function StatusPrikker({ statuser }: { statuser: readonly (JobbStatus | null)[] }) {
  const { t } = useTranslation();
  const vise = statuser.filter((s): s is JobbStatus => s !== null);
  if (vise.length === 0) return null;
  return (
    <span className="ml-1.5 inline-flex items-center gap-[3px] align-middle" data-testid="jobb-prikker">
      {vise.map((s, i) => (
        <i key={i} title={statusTekst(s, t)} data-status={s.type} className={`inline-block h-2 w-2 rounded-full ${PRIKK_KLASSE[s.type]}`} />
      ))}
    </span>
  );
}

/** Forklaringslinja over tabellen: de fire ikonene. */
export function StatusForklaring() {
  const { t } = useTranslation();
  const typer: [IkonType, string][] = [
    ["attestertAvDeg", "timer.attestering.status.forklaringAttestertAvDeg"],
    ["attestertAvAndre", "timer.attestering.status.forklaringAttestertAvAndre"],
    ["sendesVidere", "timer.attestering.status.forklaringSendesVidere"],
    ["ikkeAttestert", "timer.attestering.status.forklaringIkkeAttestert"],
  ];
  return (
    <div className="flex flex-wrap gap-4 border-b border-gray-200 px-3 py-2 text-xs text-gray-500" aria-label={t("timer.attestering.status.forklaring")} data-testid="status-forklaring">
      {typer.map(([type, nokkel]) => (
        <span key={type} className="inline-flex items-center gap-1.5">
          <Ikon type={type} />
          {t(nokkel)}
        </span>
      ))}
    </div>
  );
}

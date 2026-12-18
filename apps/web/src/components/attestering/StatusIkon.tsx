"use client";

// K3 (Kenneth 2026-11-30, «jeg liker alternativ b»): ett statusikon pr. jobb i handlingskolonnen,
// prikker i dagsraden og en forklaringslinje over tabellen. Hvem/når står i hoverteksten; trykk på
// ikonet viser samme tekst (mobil har ingen hover). Skisse: relay/attestering-status-forslag.html.

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { ArrowRight, Check } from "lucide-react";
import type { EnJobbStatus, JobbStatus, JobbStatusDel, JobbStatusType } from "./attestering-tabell";

type IkonType = Exclude<JobbStatusType, "venterPaaMeg">;

const toSiffer = (n: number) => String(n).padStart(2, "0");

const smaaForbokstav = (tekst: string) => tekst.charAt(0).toLocaleLowerCase() + tekst.slice(1);

/** RETUR 8 punkt 2: delens navn — tillegget/lønnsarten, «Reise», ellers linjetypen. */
function delNavn(d: JobbStatusDel, t: TFunction): string {
  if (d.erReise) return t("timer.attestering.tabell.type.reise");
  return d.betegnelse || t(`timer.attestering.tabell.type.${d.linjeType}`);
}

/**
 * Tekst for hover og trykk: «Attestert av deg 30.11 kl. 14:02», «Attesteres av lønnsansvarlig».
 * Blandet jobb (RETUR 8 punkt 2): «Smusstilleg: attestert av deg 30.11 kl. 09:01 · Reise: attesteres av lønnsansvarlig».
 */
export function statusTekst(s: JobbStatus, t: TFunction): string {
  if (s.deler && s.deler.length > 0) {
    const deler = s.deler.map((d) => `${delNavn(d, t)}: ${smaaForbokstav(enStatusTekst(d.status, t))}`);
    return Array.from(new Set(deler)).join(" · ");
  }
  return enStatusTekst(s, t);
}

function enStatusTekst(s: EnJobbStatus, t: TFunction): string {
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

/**
 * B118 (S3, Kenneth 2026-12-06 «Som anbefalt»): en ferdig attestert jobb viser merket
 * «✓ Attestert · navn dd.mm» — «Attestert», aldri «Godkjent» (godkjenning er byggherrens kostnad).
 * Egen attestering står med eget navn. Hover har full tekst med klokkeslett (K3). Alle andre
 * statuser (ventende, blandet jobb) viser K3-ikonet som før.
 */
export function AttestertMerke({ status, egetNavn }: { status: JobbStatus; egetNavn: string | null }) {
  const { t } = useTranslation();
  if ((status.type !== "attestertAvDeg" && status.type !== "attestertAvAndre") || (status.deler && status.deler.length > 0)) {
    return <StatusIkon status={status} />;
  }
  const navn = status.type === "attestertAvDeg" ? egetNavn : status.navn;
  const d = status.ved ? new Date(status.ved) : null;
  const dato = d ? `${toSiffer(d.getDate())}.${toSiffer(d.getMonth() + 1)}` : null;
  return <StatusIkon status={status} merke={attestertMerkeTekst(t, navn, dato)} />;
}

/** «Attestert · Per 04.12», «Attestert · Per», «Attestert». */
export function attestertMerkeTekst(t: TFunction, navn: string | null, dato: string | null): string {
  if (navn && dato) return t("timer.attestering.status.merke", { navn, dato });
  if (navn) return t("timer.attestering.status.merkeUtenDato", { navn });
  return t("timer.attestering.status.merkeUtenNavn");
}

/**
 * Det grønne «✓ Attestert»-merket (B118 S3). Teksten brytes innenfor cella (ordre 2026-12-18
 * «overlapp»): på én linje var det bredere enn handlingscella og la seg over «Uten bevis» i Avvik.
 */
export function GronnMerke({ children, ...data }: { children: ReactNode } & Record<`data-${string}`, string>) {
  return (
    <span {...data} className="inline-flex items-center gap-1 rounded-2xl border border-green-700 bg-green-50 px-2 py-0.5 text-left text-xs font-medium leading-tight text-green-800">
      <Check className="h-3 w-3 shrink-0" strokeWidth={3} />
      <span>{children}</span>
    </span>
  );
}

/**
 * Jobbens ikon (eller B118-merket når `merke` er gitt). Trykk viser teksten ved siden av (berøringsskjerm); `title` gir hoveren.
 * RETUR 8 punkt 3 (runde 18): boblen tegnes i en portal på `document.body` med `position: fixed`,
 * så raden under eller tabellens overflow aldri ligger over eller klipper den.
 */
export function StatusIkon({ status, merke }: { status: JobbStatus; merke?: string }) {
  const { t } = useTranslation();
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);
  const knapp = useRef<HTMLButtonElement>(null);
  const vis = pos !== null;
  useEffect(() => {
    if (!vis) return;
    // Lukk ved rulling eller endret størrelse — boblen står fast i vinduet, ikke i raden.
    const lukk = () => setPos(null);
    window.addEventListener("scroll", lukk, true);
    window.addEventListener("resize", lukk);
    return () => {
      window.removeEventListener("scroll", lukk, true);
      window.removeEventListener("resize", lukk);
    };
  }, [vis]);
  if (status.type === "venterPaaMeg") return null;
  const tekst = statusTekst(status, t);
  const veksle = () => {
    if (vis) return setPos(null);
    const r = knapp.current?.getBoundingClientRect();
    setPos({ top: (r?.bottom ?? 0) + 4, right: Math.max(8, window.innerWidth - (r?.right ?? 0)) });
  };
  return (
    <span
      className="relative inline-flex items-center"
      // R10: samme kjennetegn som det gamle merket «Attesteres av lønnsansvarlig».
      data-testid={merke ? "attestert-merke" : status.type === "sendesVidere" && status.attesteresAv === "lonnsansvarlig" ? "attesteres-av-lonnsansvarlig" : "jobb-status"}
      data-status={status.type}
    >
      <button ref={knapp} type="button" title={tekst} aria-label={tekst} aria-expanded={vis} onClick={(e) => { e.stopPropagation(); veksle(); }} className="inline-flex cursor-help rounded-full">
        {merke ? (
          // B118 (S3): merket «✓ Attestert · navn dd.mm» i stedet for det runde ikonet; hover/trykk som før.
          <GronnMerke>{merke}</GronnMerke>
        ) : (
          <Ikon type={status.type} />
        )}
      </button>
      {pos &&
        typeof document !== "undefined" &&
        createPortal(
          <span
            role="status"
            data-status-tekst=""
            style={{ position: "fixed", top: pos.top, right: pos.right, maxWidth: "calc(100vw - 16px)" }}
            className="z-[1000] rounded border border-gray-200 bg-white px-2 py-1 text-xs text-gray-700 shadow"
          >
            {tekst}
          </span>,
          document.body,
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
    <span className="ml-1.5 inline-flex shrink-0 items-center gap-[3px] align-middle" data-testid="jobb-prikker">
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

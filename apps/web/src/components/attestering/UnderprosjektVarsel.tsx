"use client";

import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { ChevronDown } from "lucide-react";
import { Tooltip } from "@sitedoc/ui";
import type { UnderprosjektIUka, UnderprosjektMerke } from "./attestering-tabell";

/**
 * F4 (Kenneth 2026-12-18: «Underprosjekt, når det eksisterer er svært viktig å fremheve … Ved
 * attestering trenger vi tydelig varsel»): oransje merke i attesteringslista. Ett underprosjekt
 * → merket; flere ulike → nedtrekksmenyen «Underprosjekter (N) ▾».
 */
const ORANSJE = "border-orange-400 bg-orange-100 text-orange-800";

/** Klikk i merket eller menyen skal ikke åpne eller lukke raden det står på. */
const stopp = (e: MouseEvent) => e.stopPropagation();

/** F4: ett oransje merke med koden; hoveren viser fullt navn (kode · kortnavn). */
export function UnderprosjektMerkeVis({ merke, medTittel = false }: { merke: UnderprosjektMerke; medTittel?: boolean }) {
  const { t } = useTranslation();
  const tekst = medTittel ? t("timer.attestering.tabell.underprosjekt.merke", { kode: merke.kode }) : merke.kode;
  return (
    <Tooltip tekst={merke.navn ? `${merke.kode} · ${merke.navn}` : merke.kode} side="bottom" delayMs={150} wrapperClassName="relative inline-flex min-w-0">
      <span
        data-underprosjekt-merke={merke.id}
        className={`cursor-help truncate whitespace-nowrap rounded-lg border px-1.5 py-px text-[11px] font-medium leading-4 ${ORANSJE}`}
      >
        {tekst}
      </span>
    </Tooltip>
  );
}

/**
 * F4: varselet for en uke eller en dag. Ingen underprosjekt → ingenting; ett → merket; to eller
 * flere ulike → menyen. Et valg i menyen åpner dagene underprosjektet er ført på (`onVelg`).
 */
export function UnderprosjektVarsel({
  liste,
  medTittel = false,
  datoTekst,
  onVelg,
}: {
  liste: readonly UnderprosjektIUka[];
  medTittel?: boolean;
  datoTekst: (iso: string) => string;
  onVelg?: (u: UnderprosjektIUka) => void;
}) {
  if (liste.length === 0) return null;
  if (liste.length === 1) return <UnderprosjektMerkeVis merke={liste[0]!} medTittel={medTittel} />;
  return <UnderprosjektMeny liste={liste} datoTekst={datoTekst} onVelg={onVelg} />;
}

function UnderprosjektMeny({
  liste,
  datoTekst,
  onVelg,
}: {
  liste: readonly UnderprosjektIUka[];
  datoTekst: (iso: string) => string;
  onVelg?: (u: UnderprosjektIUka) => void;
}) {
  const { t } = useTranslation();
  const [aapen, setAapen] = useState(false);
  const knapp = useRef<HTMLButtonElement>(null);
  const meny = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  useLayoutEffect(() => {
    if (!aapen || !knapp.current) return;
    const r = knapp.current.getBoundingClientRect();
    setPos({ top: r.bottom + 4, left: r.left });
  }, [aapen]);

  useEffect(() => {
    if (!aapen) return;
    const lukk = (e: Event) => {
      const mal = e.target as Node | null;
      if (mal && (meny.current?.contains(mal) || knapp.current?.contains(mal))) return;
      setAapen(false);
    };
    const tast = (e: KeyboardEvent) => { if (e.key === "Escape") setAapen(false); };
    document.addEventListener("mousedown", lukk);
    document.addEventListener("keydown", tast);
    window.addEventListener("scroll", lukk, true);
    return () => {
      document.removeEventListener("mousedown", lukk);
      document.removeEventListener("keydown", tast);
      window.removeEventListener("scroll", lukk, true);
    };
  }, [aapen]);

  const innhold = aapen ? (
    <div
      ref={meny}
      role="menu"
      data-underprosjekt-liste=""
      onClick={stopp}
      style={pos ? { top: pos.top, left: pos.left } : undefined}
      className="fixed z-50 min-w-[14rem] max-w-[24rem] rounded-md border border-gray-200 bg-white py-1 text-xs text-gray-800 shadow-lg"
    >
      {liste.map((u) => (
        <button
          key={u.id}
          type="button"
          role="menuitem"
          data-underprosjekt-valg={u.id}
          onClick={() => { setAapen(false); onVelg?.(u); }}
          className="flex w-full items-baseline gap-2 px-3 py-1.5 text-left hover:bg-orange-50"
        >
          <span className={`shrink-0 rounded-lg border px-1.5 py-px text-[11px] font-medium leading-4 ${ORANSJE}`}>{u.kode}</span>
          <span className="min-w-0 flex-1 truncate">{u.navn ?? ""}</span>
          <span className="shrink-0 text-gray-500">{u.datoer.map(datoTekst).join(", ")}</span>
        </button>
      ))}
    </div>
  ) : null;

  return (
    <>
      <button
        ref={knapp}
        type="button"
        data-underprosjekt-meny=""
        aria-haspopup="menu"
        aria-expanded={aapen}
        onClick={(e) => { stopp(e); setAapen((v) => !v); }}
        className={`inline-flex items-center gap-0.5 whitespace-nowrap rounded-lg border px-1.5 py-px text-[11px] font-medium leading-4 ${ORANSJE}`}
      >
        {t("timer.attestering.tabell.underprosjekt.meny", { count: liste.length })}
        <ChevronDown className="h-3 w-3" />
      </button>
      {innhold && (typeof document !== "undefined" ? createPortal(innhold, document.body) : innhold)}
    </>
  );
}

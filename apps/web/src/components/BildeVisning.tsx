"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { X, ChevronLeft, ChevronRight, ZoomIn, ZoomOut, Maximize2 } from "lucide-react";
import { blaIndeks, kanBla, type BlaRetning } from "@sitedoc/shared";
import { SignertBilde } from "@/components/SignertBilde";
import { UZOOMET, ZOOM_STEG, flytt, zoomMot, type ZoomTilstand } from "@/lib/bildeZoom";

/**
 * Fullskjerm-bildevisning (ORDRE 2026-12-04 «Bildevisning i sjekkliste», Kenneth: «se og zoome
 * inn på bildene uten annotering» / «bla fra bilde til bilde og bakover igjen»).
 * Felles kjerne for sjekklistefeltet (`FeltDokumentasjon`: zoom, «n / N», går rundt) og
 * bildesiden (`BildeLightbox`: zoom, `visTeller={false}` — teller i metadata, stopper i endene).
 * Bla: ‹ › og ←/→; Esc lukker; klikk på bakgrunnen lukker.
 * Zoom: musehjul mot pekeren, + − og «Tilpass», dobbeltklikk, dra for å flytte når zoomet.
 */
export interface BildeVisningProps {
  url: string;
  alt: string;
  antall: number;
  indeks: number;
  onEndreIndeks: (indeks: number) => void;
  onLukk: () => void;
  /** true = siste → første (feltet); false = stopp i endene (bildesiden). */
  rundt: boolean;
  /** Zoom (hjul, knapper, dra). Standard på. */
  zoom?: boolean;
  /** «n / N» øverst. Standard på. */
  visTeller?: boolean;
  /** Tastaturet (←/→/Esc) — av mens noe ligger over (f.eks. annoteringen). Standard på. */
  tastatur?: boolean;
  /** `crossOrigin` på bildet (bildesiden). */
  crossOrigin?: "anonymous";
  /** Under bildet (bildesiden: metadata). */
  under?: ReactNode;
  /** Nederst på skjermen (feltet: Annoter / Slett). */
  handlinger?: ReactNode;
  /**
   * Størrelse som før 2026-12-04 (Kontrollør-RETUR pkt 4): «felt» = sjekklistefeltets visning
   * (bakgrunn black/80, bildet inntil 90vh × 90vw); «bildeside» = bildesidens (black/90, 75vh med
   * plass til metadata). Standard «bildeside».
   */
  storrelse?: "felt" | "bildeside";
}

/** Klassene pr. størrelse — feltet skal ikke vise bildet mindre enn før. */
export const STORRELSE = {
  felt: {
    bakgrunn: "bg-black/80",
    flate: "flex max-h-[90vh] max-w-[90vw] flex-col items-center",
    bilde: "max-h-[90vh] max-w-[90vw] rounded object-contain",
  },
  bildeside: {
    bakgrunn: "bg-black/90",
    flate: "flex max-h-[85vh] max-w-[90vw] flex-col items-center",
    bilde: "max-h-[75vh] max-w-full object-contain",
  },
} as const;

export function BildeVisning({
  url,
  alt,
  antall,
  indeks,
  onEndreIndeks,
  onLukk,
  rundt,
  zoom = true,
  visTeller = true,
  tastatur = true,
  crossOrigin,
  under,
  handlinger,
  storrelse = "bildeside",
}: BildeVisningProps) {
  const kl = STORRELSE[storrelse];
  const { t } = useTranslation();
  const [z, settZ] = useState<ZoomTilstand>(UZOOMET);
  const flateRef = useRef<HTMLDivElement>(null);
  const rotRef = useRef<HTMLDivElement>(null);
  const draRef = useRef<{ x: number; y: number } | null>(null);

  // Nytt bilde → utzoomet.
  useEffect(() => settZ(UZOOMET), [indeks, url]);

  const bla = (retning: BlaRetning) => {
    if (kanBla(indeks, antall, retning, rundt)) onEndreIndeks(blaIndeks(indeks, antall, retning, rundt));
  };
  const blaRef = useRef(bla);
  blaRef.current = bla;

  useEffect(() => {
    if (!tastatur) return;
    function tast(e: KeyboardEvent) {
      if (e.key === "Escape") onLukk();
      if (e.key === "ArrowLeft") blaRef.current(-1);
      if (e.key === "ArrowRight") blaRef.current(1);
    }
    window.addEventListener("keydown", tast);
    return () => window.removeEventListener("keydown", tast);
  }, [tastatur, onLukk]);

  /** Punkt (px) relativt til midten av bildeflaten. */
  const punkt = (klientX: number, klientY: number) => {
    const r = flateRef.current?.getBoundingClientRect();
    if (!r) return { x: 0, y: 0 };
    return { x: klientX - (r.left + r.width / 2), y: klientY - (r.top + r.height / 2) };
  };

  // Musehjul hvor som helst i visningen: ikke-passiv lytter, så siden bak ikke ruller.
  useEffect(() => {
    const el = rotRef.current;
    if (!zoom || !el) return;
    function hjul(e: WheelEvent) {
      e.preventDefault();
      const p = punkt(e.clientX, e.clientY);
      settZ((f) => zoomMot(f, Math.exp(-e.deltaY * 0.002), p));
    }
    el.addEventListener("wheel", hjul, { passive: false });
    return () => el.removeEventListener("wheel", hjul);
  }, [zoom]);

  const zoomet = zoom && z.skala > 1;
  const knapp = "rounded-full bg-white/10 p-2 text-white hover:bg-white/20";

  return (
    <div
      ref={rotRef}
      className={`fixed inset-0 z-50 flex items-center justify-center ${kl.bakgrunn}`}
      onClick={onLukk}
    >
      <button onClick={(e) => { e.stopPropagation(); onLukk(); }} className={`absolute right-4 top-4 z-10 ${knapp}`} aria-label={t("bildevisning.lukk")}>
        <X className="h-5 w-5" />
      </button>

      {visTeller && antall > 0 && (
        <span className="absolute left-1/2 top-5 z-10 -translate-x-1/2 text-sm text-white/80">
          {t("bildevisning.teller", { n: indeks + 1, antall })}
        </span>
      )}

      {zoom && (
        <div className="absolute left-4 top-4 z-10 flex gap-2" onClick={(e) => e.stopPropagation()}>
          <button onClick={() => settZ((f) => zoomMot(f, 1 / ZOOM_STEG))} disabled={!zoomet} className={`${knapp} disabled:opacity-40`} title={t("bildevisning.zoomUt")} aria-label={t("bildevisning.zoomUt")}>
            <ZoomOut className="h-5 w-5" />
          </button>
          <button onClick={() => settZ((f) => zoomMot(f, ZOOM_STEG))} className={knapp} title={t("bildevisning.zoomInn")} aria-label={t("bildevisning.zoomInn")}>
            <ZoomIn className="h-5 w-5" />
          </button>
          <button onClick={() => settZ(UZOOMET)} disabled={!zoomet} className={`${knapp} disabled:opacity-40`} title={t("bildevisning.tilpass")} aria-label={t("bildevisning.tilpass")}>
            <Maximize2 className="h-5 w-5" />
          </button>
        </div>
      )}

      {kanBla(indeks, antall, -1, rundt) && (
        <button onClick={(e) => { e.stopPropagation(); bla(-1); }} className="absolute left-4 z-10 rounded-full bg-white/10 p-3 text-white hover:bg-white/20" aria-label={t("bildevisning.forrige")}>
          <ChevronLeft className="h-6 w-6" />
        </button>
      )}
      {kanBla(indeks, antall, 1, rundt) && (
        <button onClick={(e) => { e.stopPropagation(); bla(1); }} className="absolute right-4 z-10 rounded-full bg-white/10 p-3 text-white hover:bg-white/20" aria-label={t("bildevisning.neste")}>
          <ChevronRight className="h-6 w-6" />
        </button>
      )}

      <div className={kl.flate} onClick={(e) => e.stopPropagation()}>
        {zoom ? (
          <div ref={flateRef} className="flex max-w-full items-center justify-center">
            <div
              className="max-w-full"
              style={{ transform: `translate(${z.x}px, ${z.y}px) scale(${z.skala})`, cursor: zoomet ? "grab" : "zoom-in" }}
              onDoubleClick={(e) => {
                const p = punkt(e.clientX, e.clientY);
                settZ((f) => (f.skala > 1 ? UZOOMET : zoomMot(f, 2, p)));
              }}
              onPointerDown={(e) => {
                if (z.skala <= 1) return;
                draRef.current = { x: e.clientX, y: e.clientY };
                e.currentTarget.setPointerCapture(e.pointerId);
              }}
              onPointerMove={(e) => {
                const d = draRef.current;
                if (!d) return;
                draRef.current = { x: e.clientX, y: e.clientY };
                settZ((f) => flytt(f, e.clientX - d.x, e.clientY - d.y));
              }}
              onPointerUp={() => { draRef.current = null; }}
            >
              <SignertBilde
                url={url}
                alt={alt}
                draggable={false}
                className={`${kl.bilde} select-none`}
                crossOrigin={crossOrigin}
              />
            </div>
          </div>
        ) : (
          <SignertBilde
            url={url}
            alt={alt}
            className={kl.bilde}
            crossOrigin={crossOrigin}
          />
        )}
        {under}
      </div>

      {handlinger && (
        <div className="absolute bottom-6 z-10 flex items-center gap-3" onClick={(e) => e.stopPropagation()}>
          {handlinger}
        </div>
      )}
    </div>
  );
}

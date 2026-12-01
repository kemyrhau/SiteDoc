"use client";

/** «Del opp»-familien: kort A og B side om side (rullefelt når bredden ikke rekker), med merket. */
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { ParRolle } from "./useDelOppPar";

/**
 * Runde 22 (c2), RETUR (Kenneth steg 8: vinduet «må være dynamisk med rullefelt»): ett rutenett for
 * paret overalt — A og B alltid side om side, hvert kort minst 632 px. Er det plass, fyller paret
 * bredden (`1fr`); rekker den ikke, ruller paret vannrett (`overflow-x-auto`), B brytes aldri under A.
 * `merke` er data-attributtet inngangen leter etter.
 */
export function DelOppKortPar({ kortA, kortB, merke = "data-del-par", className = "" }: {
  kortA: ReactNode;
  kortB: ReactNode;
  merke?: "data-del-par" | "data-kort-par";
  className?: string;
}) {
  return (
    <div
      {...{ [merke]: "" }}
      className={`grid gap-3 overflow-x-auto ${className}`}
      style={{ gridTemplateColumns: "repeat(2, minmax(632px, 1fr))" }}
    >
      {kortA}
      {kortB}
    </div>
  );
}

/** Merket «Kort A» / «Kort B» øverst i kortet. */
export function KortRolleMerke({ rolle }: { rolle: ParRolle }) {
  const { t } = useTranslation();
  return (
    <p data-par-rolle={rolle} className="text-xs font-semibold uppercase tracking-wide text-blue-700">
      {t(rolle === "a" ? "timer.attestering.registrering.kortA" : "timer.attestering.registrering.kortB")}
    </p>
  );
}

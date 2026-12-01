"use client";

/** «Del opp»-familien: kort A og B side om side (bred skjerm) eller under hverandre, med merket. */
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { ParRolle } from "./useDelOppPar";

/**
 * Runde 22 (c2): ett rutenett for paret overalt (attesteringens): side om side når hvert kort får
 * minst 632 px, ellers B under A. `merke` er data-attributtet inngangen leter etter.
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
      className={`grid gap-3 ${className}`}
      style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 632px), 1fr))" }}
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

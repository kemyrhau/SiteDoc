"use client";

/** «Del opp»-familien: kort A og B side om side (bred skjerm) eller under hverandre, med merket. */
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { ParRolle } from "./useDelOppPar";

export function DelOppKortPar({ kortA, kortB, oppsett = "side" }: { kortA: ReactNode; kortB: ReactNode; oppsett?: "side" | "under" }) {
  return (
    <div data-del-par="" className={oppsett === "side" ? "grid gap-3 lg:grid-cols-2" : "grid gap-3"}>
      {kortA}
      {kortB}
    </div>
  );
}

/** Merket «Kort A» / «Kort B» øverst i kortet. */
export function KortRolleMerke({ rolle }: { rolle: ParRolle }) {
  const { t } = useTranslation();
  return (
    <p data-par-rolle={rolle} className="mb-2 text-xs font-semibold uppercase tracking-wide text-blue-700">
      {t(rolle === "a" ? "timer.attestering.registrering.kortA" : "timer.attestering.registrering.kortB")}
    </p>
  );
}

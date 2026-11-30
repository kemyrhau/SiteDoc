"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Search } from "lucide-react";
import { useTranslation } from "react-i18next";
import { SOK_TERSKEL } from "./SokbarNedtrekk";
import { useFlytendeListe } from "@/hooks/useFlytendeListe";

export interface ProsjektForVelger {
  id: string;
  name: string;
  internalProjectNumber: string | null;
  // Fase 2 / T.10: "internt" markeres med merke i velgeren (ikke-prosjekt-tid).
  type?: string;
}

/**
 * Rekkefølgen i lista (Kenneth 2026-11-28 «nedtreksmenyen viser noe annet enn prosjekter»):
 * kundeprosjektene først, de interne (`type="internt"`) nederst — ellers kom de interne først
 * (serveren sorterer `type asc`). Rekkefølgen innen hver gruppe står som serveren ga den.
 */
export function ordneForVelger<P extends ProsjektForVelger>(prosjekter: P[]): { prosjekter: P[]; interne: P[] } {
  return {
    prosjekter: prosjekter.filter((p) => p.type !== "internt"),
    interne: prosjekter.filter((p) => p.type === "internt"),
  };
}

interface ProsjektRadVelgerProps {
  valgtId: string | null;
  onVelg: (id: string) => void;
  prosjekter: ProsjektForVelger[];
  placeholder?: string;
  disabled?: boolean;
}

/**
 * Lokal prosjekt-velger for timer-rad-modaler og dagsseddel-grupper.
 * Påvirker ikke global ProsjektKontekst eller toppbarens valgte prosjekt.
 * Søkbar når listen har flere enn SOK_TERSKEL (5) elementer (runde 9, Kenneth 2026-11-28).
 */
export function ProsjektRadVelger({
  valgtId,
  onVelg,
  prosjekter,
  placeholder,
  disabled,
}: ProsjektRadVelgerProps) {
  const { t } = useTranslation();
  const [apen, setApen] = useState(false);
  const [sok, setSok] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const knappRef = useRef<HTMLButtonElement>(null);
  // Modal-malen (2026-11-28): lista flyter `fixed` fra feltet, så en modal aldri klipper den.
  const flyt = useFlytendeListe(knappRef, apen && !disabled, 288);
  const listeStil = flyt && { ...flyt, width: flyt.minWidth };

  useEffect(() => {
    function handleKlikk(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setApen(false);
      }
    }
    document.addEventListener("click", handleKlikk);
    return () => document.removeEventListener("click", handleKlikk);
  }, []);

  const filtrerte = useMemo(() => {
    if (!sok.trim()) return prosjekter;
    const q = sok.toLowerCase();
    return prosjekter.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.internalProjectNumber?.toLowerCase().includes(q) ?? false),
    );
  }, [prosjekter, sok]);

  const valgt = prosjekter.find((p) => p.id === valgtId) ?? null;
  const { prosjekter: kunde, interne } = ordneForVelger(filtrerte);
  const medOverskrift = kunde.length > 0 && interne.length > 0;

  return (
    <div ref={ref} className="relative">
      <button
        ref={knappRef}
        type="button"
        onClick={() => setApen(!apen)}
        disabled={disabled}
        className="flex w-full items-center justify-between gap-2 rounded border border-gray-300 bg-white px-3 py-2 text-left text-sm text-gray-900 hover:border-gray-400 disabled:cursor-not-allowed disabled:bg-gray-50 disabled:text-gray-400"
      >
        <span className={valgt ? "" : "text-gray-400"}>
          {valgt
            ? `${valgt.name}${
                valgt.internalProjectNumber ? ` (${valgt.internalProjectNumber})` : ""
              }`
            : (placeholder ?? t("prosjektVelger.velgProsjekt"))}
        </span>
        <ChevronDown className="h-4 w-4 text-gray-400" />
      </button>
      {apen && !disabled && (
        <div
          data-flytende-liste=""
          style={listeStil}
          className="fixed z-50 max-h-72 overflow-y-auto rounded border border-gray-200 bg-white shadow-lg"
        >
          {prosjekter.length > SOK_TERSKEL && (
            <div className="sticky top-0 border-b border-gray-100 bg-white p-2">
              <div className="relative">
                <Search className="absolute left-2 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  value={sok}
                  onChange={(e) => setSok(e.target.value)}
                  placeholder={t("handling.sok")}
                  className="w-full rounded border border-gray-300 py-1.5 pl-8 pr-2 text-sm"
                  autoFocus
                />
              </div>
            </div>
          )}
          {filtrerte.length === 0 ? (
            <div className="px-3 py-4 text-center text-sm text-gray-500">
              {t("prosjektVelger.ingen")}
            </div>
          ) : (
            <ul>
              {[
                { navn: t("prosjektVelger.alleProsjekter"), rader: kunde },
                { navn: t("timer.internt"), rader: interne },
              ].flatMap((g) => [
                ...(medOverskrift && g.rader.length > 0
                  ? [
                      <li
                        key={`gruppe-${g.navn}`}
                        data-prosjekt-gruppe=""
                        className="px-3 pb-1 pt-2 text-xs font-semibold uppercase text-gray-500"
                      >
                        {g.navn}
                      </li>,
                    ]
                  : []),
                ...g.rader.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => {
                      onVelg(p.id);
                      setApen(false);
                      setSok("");
                    }}
                    className={`flex w-full flex-col items-start px-3 py-2 text-left text-sm hover:bg-gray-50 ${
                      p.id === valgtId ? "bg-blue-50" : ""
                    }`}
                  >
                    <span className="flex items-center gap-2 font-medium text-gray-900">
                      {p.name}
                      {p.type === "internt" && (
                        <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-amber-700">
                          {t("timer.internt")}
                        </span>
                      )}
                    </span>
                    {p.internalProjectNumber && (
                      <span className="text-xs text-gray-500">
                        {p.internalProjectNumber}
                      </span>
                    )}
                  </button>
                </li>
                )),
              ])}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

"use client";

/**
 * Kortmalen (runde 22 (c2), Kenneth 01.12 «kortmal ja» · steg 9 «jeg liker layout i denne varianten, men
 * mangler å kunne legge til varer, tillegg, utlegg og reise»): én jobb tegnes med de nummererte
 * radene 1 Fra–til · 2 Lønnsart · 3 Hva gjorde du · 4 Maskiner · 5 Varer · 6 Tillegg · 7 Utlegg ·
 * 8 Reise, med attesteringens utseende (rundt nummermerke, etikett `w-36`). Malen er presentasjon:
 * innholdet leveres av inngangen (attesteringen, prosjektkortet, dagskortets par), radene og numrene
 * bor bare her.
 */
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

/** Radene i fast rekkefølge; nummeret er radens plass i malen. */
export const KORT_RADER = {
  fraTil: 1,
  lonnsart: 2,
  hvaGjorde: 3,
  maskiner: 4,
  varer: 5,
  tillegg: 6,
  utlegg: 7,
  reise: 8,
} as const;
export type KortRadNavn = keyof typeof KORT_RADER;

/** Nummermerket og etiketten — også for innganger som har sine egne rad-elementer (`JobbSkjema`). */
export function KortEtikett({ nr, navn }: { nr: number; navn: ReactNode }) {
  return (
    <>
      <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-gray-100 text-[11px] font-semibold text-gray-600">
        {nr}
      </span>
      <span data-kort-etikett={nr} className="w-36 shrink-0 text-sm font-medium text-gray-900">{navn}</span>
    </>
  );
}

/** Én rad i kortet: nummermerke, etikett, innhold og (valgfritt) en handling til høyre. */
export function KortRad({
  nr,
  navn,
  hoyre,
  sist,
  children,
}: {
  nr: number;
  navn: string;
  hoyre?: ReactNode;
  sist?: boolean;
  children: ReactNode;
}) {
  return (
    <div data-del={nr} className={`flex items-start gap-3 px-4 py-2 ${sist ? "" : "border-b border-gray-100"}`}>
      <KortEtikett nr={nr} navn={navn} />
      <div className="min-w-0 flex-1">{children}</div>
      {hoyre && <div className="shrink-0">{hoyre}</div>}
    </div>
  );
}

/** «+ Vare», «+ Tillegg» … — lenken under innholdet i en rad. */
export function KortLeggTil({ tekst, onKlikk, testId }: { tekst: string; onKlikk: () => void; testId?: string }) {
  return (
    <button
      type="button"
      onClick={onKlikk}
      data-kort-legg-til={testId ?? ""}
      className="mt-1 text-sm font-medium text-sitedoc-primary hover:underline"
    >
      {tekst}
    </button>
  );
}

/** Tom rad («—»). */
export function KortTom() {
  return <span className="text-gray-400">—</span>;
}

/** Etiketten for en rad i malen (samme tekst overalt). */
export function useKortEtikett(): (rad: KortRadNavn) => string {
  const { t } = useTranslation();
  const nokkel: Record<KortRadNavn, string> = {
    fraTil: "timer.attestering.registrering.fraTil",
    lonnsart: "timer.attestering.registrering.lonnsart",
    hvaGjorde: "timer.attestering.registrering.hvaGjordeDu",
    maskiner: "timer.attestering.registrering.maskiner",
    varer: "timer.attestering.registrering.varer",
    tillegg: "timer.attestering.registrering.tillegg",
    utlegg: "timer.attestering.registrering.utlegg",
    reise: "timer.attestering.registrering.reise",
  };
  return (rad) => t(nokkel[rad]);
}

/** Skallet: hodet (merke, sted, Del opp/Angre — fra inngangen) og radene. */
export function KortMal({
  hode,
  className = "",
  children,
  ...data
}: { hode?: ReactNode; className?: string; children: ReactNode } & Record<`data-${string}`, string | undefined>) {
  return (
    <div {...data} data-kort-mal="" className={`min-w-0 rounded-lg border border-blue-300 bg-white text-sm text-gray-800 shadow-sm ${className}`}>
      {hode && <div className="border-b border-gray-200 px-4 py-2">{hode}</div>}
      {children}
    </div>
  );
}

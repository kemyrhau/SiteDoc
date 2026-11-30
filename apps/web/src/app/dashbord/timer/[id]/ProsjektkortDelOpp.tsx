"use client";

/**
 * «Del opp» for arbeideren i prosjektkort (Kenneth 2026-11-30: «Personlig liker bedre
 * oppdelingen i attestering vininduet»): samme vindu som attesteringen (`DelOppSkjema`), kort A
 * og B side om side etter delingen, «→ Kort B» / «← Kort A» på maskin, vare, tillegg, utlegg og
 * reise, og «↶ Angre del opp». Serveren avgjør hvem som får dele (`krevDelJobbTilgang`: eier på
 * utkast/returnert dag). Dagskort-visningen bruker ingenting herfra.
 */
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Scissors, Undo2 } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { DelOppSkjema, FlyttKnapp, VareFlyttSkjema, maalTekst, tallTekst } from "@/components/attestering/DelOpp";
import type { Eco } from "@/components/attestering/RegistreringPanel";
import type { FlyttMaal } from "@/components/attestering/attestering-tabell";

export type DelPar = { a: string; b: string };
export type ParRolle = "a" | "b";

/** Rollen kortet har i paret som står åpent, eller null. */
export function rolleIPar(par: DelPar | null, kortId: string | undefined): ParRolle | null {
  if (!par || !kortId) return null;
  return kortId === par.a ? "a" : kortId === par.b ? "b" : null;
}

/** «Del opp»-lenken i kortet og vinduet under den. */
export function DelOppIKort({ sheetId, organizationId, kortId, projectId, ecoId, fra, til, onDelt }: {
  sheetId: string;
  organizationId: string;
  kortId: string;
  projectId: string;
  ecoId: string | null;
  fra: string;
  til: string;
  onDelt: (kortIdB: string) => void;
}) {
  const { t } = useTranslation();
  const [aapen, setAapen] = useState(false);
  const { data: ecoRaw } = trpc.eksternKostObjekt.list.useQuery({ projectId, organizationId }, { enabled: aapen });
  if (!aapen) {
    return (
      <button
        type="button"
        data-del-opp-lenke=""
        onClick={() => setAapen(true)}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-sitedoc-primary hover:underline"
      >
        <Scissors className="h-3.5 w-3.5" />
        {t("timer.attestering.registrering.delOpp")}
      </button>
    );
  }
  return (
    <DelOppSkjema
      sheetId={sheetId}
      kortId={kortId}
      tidsrom={{ fra, til }}
      eco={(ecoRaw ?? []) as Eco[]}
      naaEco={ecoId}
      onAvbryt={() => setAapen(false)}
      onDelt={(kortIdB) => {
        setAapen(false);
        onDelt(kortIdB);
      }}
    />
  );
}

/** «↶ Angre del opp» på kort B — bare når serveren sier at delingen kan angres (`angreDelOppKort`). */
export function AngreDelOppKnapp({ sheetId, kortId, onAngret }: { sheetId: string; kortId: string; onAngret: (kortIdA: string) => void }) {
  const { t } = useTranslation();
  const [feil, setFeil] = useState<string | null>(null);
  const angre = trpc.timer.dagsseddel.angreDelJobb.useMutation({
    onSuccess: (d: { kortIdA: string }) => {
      setFeil(null);
      onAngret(d.kortIdA);
    },
    onError: (e: { message: string }) => setFeil(e.message),
  });
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button
        type="button"
        data-angre-del-opp=""
        onClick={() => angre.mutate({ sheetId, kortId })}
        disabled={angre.isPending}
        title={t("timer.attestering.registrering.angreDelOppHjelp")}
        className="inline-flex items-center gap-1.5 rounded-md border border-gray-300 bg-white px-2.5 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
      >
        <Undo2 className="h-3.5 w-3.5" />
        {t("timer.attestering.registrering.angreDelOpp")}
      </button>
      {feil && <span className="text-xs text-red-600">{feil}</span>}
    </span>
  );
}

type FlyttType = "maskin" | "tillegg" | "utlegg" | "reise" | "vare";

/**
 * Én linje i et kort i paret, med «→ Kort B» / «← Kort A» ved siden av. Vare spør om mengden
 * (som attesteringen); resten flyttes hele.
 */
export function MedFlytt({ sheetId, parRolle, tilKortId, radType, radId, vare, onFlyttet, children }: {
  sheetId: string;
  parRolle: ParRolle;
  tilKortId: string;
  radType: FlyttType;
  radId: string;
  vare?: { antall: number; enhet?: string | null };
  onFlyttet: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const [feil, setFeil] = useState<string | null>(null);
  const [mengdeTekst, setMengdeTekst] = useState<string | null>(null);
  const flytt = trpc.timer.dagsseddel.flyttLinjeTilKort.useMutation({
    onSuccess: (_d: unknown) => {
      setFeil(null);
      setMengdeTekst(null);
      onFlyttet();
    },
    onError: (e: { message: string }) => setFeil(e.message),
  });
  const maal: FlyttMaal = {
    kortId: tilKortId,
    nokkel: `${sheetId}:${tilKortId}`,
    navn: t(parRolle === "a" ? "timer.attestering.registrering.kortB" : "timer.attestering.registrering.kortA"),
    harTimerad: true,
  };
  const kildeNavn = t(parRolle === "a" ? "timer.attestering.registrering.kortA" : "timer.attestering.registrering.kortB");
  return (
    <div data-flytt-linje={`${radType}:${radId}`}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">{children}</div>
        <span className="shrink-0 pt-1.5">
          <FlyttKnapp
            maal={[maal]}
            parRolle={parRolle}
            disabled={flytt.isPending}
            onVelg={() =>
              vare
                ? setMengdeTekst(tallTekst(Math.min(1, vare.antall)))
                : flytt.mutate({ sheetId, radType, radId, tilKortId })
            }
          />
        </span>
      </div>
      {vare && mengdeTekst !== null && (
        <VareFlyttSkjema
          vare={vare}
          maalNavn={maalTekst(maal, parRolle, t)}
          kildeNavn={kildeNavn}
          tekst={mengdeTekst}
          opptatt={flytt.isPending}
          onTekst={setMengdeTekst}
          onAvbryt={() => setMengdeTekst(null)}
          onFlytt={(mengde) => flytt.mutate({ sheetId, radType: "vare", radId, tilKortId, mengde })}
        />
      )}
      {feil && <p className="mt-1 text-xs text-red-600">{feil}</p>}
    </div>
  );
}

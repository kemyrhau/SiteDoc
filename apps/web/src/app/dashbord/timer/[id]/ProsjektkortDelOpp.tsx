"use client";

/**
 * «Del opp» for arbeideren i prosjektkort (Kenneth 2026-11-30: «Personlig liker bedre
 * oppdelingen i attestering vininduet»): samme vindu som attesteringen (`DelOppSkjema`), kort A
 * og B side om side etter delingen, «→ Kort B» / «← Kort A» på maskin, vare, tillegg, utlegg og
 * reise, og «↶ Angre del opp». Flytt og angre står også etter omlasting, som i attesteringen. Serveren avgjør hvem som får dele (`krevDelJobbTilgang`: eier på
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

/** Et kort en linje kan flyttes til: samme dag og prosjekt, alle linjene venter (som `flyttMaal` i attesteringen). */
export type KortMaal = { kortId: string; projectId: string; ecoId: string | null; fra: string | null; til: string | null; harTimerad: boolean };

/**
 * Én linje i et kort med «→ …»-knappen ved siden av, som i attesteringen: i paret bare partneren
 * («→ Kort B» / «← Kort A»), ellers en meny med dagens andre kort på samme prosjekt (underprosjekt ·
 * fra–til). Står også etter omlasting. Vare spør om mengden; resten flyttes hele. Koblet tillegg og
 * utlegg tilbys bare kort med timerad (serveren avviser det samme).
 */
export function MedFlytt({ sheetId, organizationId, parRolle, maal: alleMaal, radType, radId, koblet = false, vare, onFlyttet, children }: {
  sheetId: string;
  organizationId: string | undefined;
  parRolle: ParRolle | null;
  maal: readonly KortMaal[];
  radType: FlyttType;
  radId: string;
  koblet?: boolean;
  vare?: { antall: number; enhet?: string | null };
  onFlyttet: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const [feil, setFeil] = useState<string | null>(null);
  const [vareMaal, setVareMaal] = useState<{ maal: FlyttMaal; tekst: string } | null>(null);
  const projectId = alleMaal[0]?.projectId ?? "";
  const { data: ecoer } = trpc.eksternKostObjekt.list.useQuery(
    { projectId, organizationId: organizationId ?? "" },
    { enabled: !parRolle && !!projectId && !!organizationId && alleMaal.some((m) => m.ecoId) },
  );
  const flytt = trpc.timer.dagsseddel.flyttLinjeTilKort.useMutation({
    onSuccess: (_d: unknown) => {
      setFeil(null);
      setVareMaal(null);
      onFlyttet();
    },
    onError: (e: { message: string }) => setFeil(e.message),
  });
  const uten = t("timer.attestering.registrering.uten");
  const maal: FlyttMaal[] = (koblet ? alleMaal.filter((m) => m.harTimerad) : alleMaal).map((m) => {
    const eco = m.ecoId ? (ecoer ?? []).find((e: { id: string }) => e.id === m.ecoId) as { proAdmId?: string } | undefined : undefined;
    const tid = m.fra && m.til ? `${m.fra}–${m.til}` : null;
    const navn = parRolle
      ? t(parRolle === "a" ? "timer.attestering.registrering.kortB" : "timer.attestering.registrering.kortA")
      : [eco?.proAdmId ?? uten, tid].filter(Boolean).join(" · ");
    return { kortId: m.kortId, nokkel: `${sheetId}:${m.kortId}`, navn, harTimerad: m.harTimerad };
  });
  if (maal.length === 0) return <>{children}</>;
  const kildeNavn = parRolle
    ? t(parRolle === "a" ? "timer.attestering.registrering.kortA" : "timer.attestering.registrering.kortB")
    : t("timer.attestering.registrering.flytt.detteKortet");
  return (
    <div data-flytt-linje={`${radType}:${radId}`}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">{children}</div>
        <span className="shrink-0 pt-1.5">
          <FlyttKnapp
            maal={maal}
            {...(parRolle ? { parRolle } : {})}
            disabled={flytt.isPending}
            onVelg={(m) =>
              vare
                ? setVareMaal({ maal: m, tekst: tallTekst(Math.min(1, vare.antall)) })
                : flytt.mutate({ sheetId, radType, radId, tilKortId: m.kortId })
            }
          />
        </span>
      </div>
      {vare && vareMaal && (
        <VareFlyttSkjema
          vare={vare}
          maalNavn={maalTekst(vareMaal.maal, parRolle ?? undefined, t)}
          kildeNavn={kildeNavn}
          tekst={vareMaal.tekst}
          opptatt={flytt.isPending}
          onTekst={(tekst) => setVareMaal({ ...vareMaal, tekst })}
          onAvbryt={() => setVareMaal(null)}
          onFlytt={(mengde) => flytt.mutate({ sheetId, radType: "vare", radId, tilKortId: vareMaal.maal.kortId, mengde })}
        />
      )}
      {feil && <p className="mt-1 text-xs text-red-600">{feil}</p>}
    </div>
  );
}

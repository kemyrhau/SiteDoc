"use client";

/**
 * «Del opp»-familien: flytting av én linje til et annet kort — knappen, mengdeskjemaet og
 * mutasjonen (`flyttLinjeTilKort`). Én versjon for attesteringen og prosjektkortet.
 */
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@sitedoc/ui";
import { trpc } from "@/lib/trpc";
import type { FlyttMaal } from "@/components/attestering/attestering-tabell";
import { lesTall, rund1, tallTekst } from "./DelOppVindu";
import type { ParRolle } from "./useDelOppPar";
import { DeltLinjeFelt, type DeltOppslag } from "./DeltLinjeFelt";

type T = (k: string, o?: Record<string, unknown>) => string;

/** D2b: teksten på knappen for ett mål — partneren i paret, ellers «underprosjekt · fra–til». */
export function maalTekst(m: FlyttMaal, parRolle: "a" | "b" | undefined, t: T): string {
  if (parRolle === "a") return t("timer.attestering.registrering.kortB");
  if (parRolle === "b") return t("timer.attestering.registrering.kortA");
  return m.navn;
}

/**
 * D2b: flytteknappen på en linje. I paret «→ Kort B» / «← Kort A»; alene «→ navn» for ett mål,
 * «→ Flytt til ▾» med liste for flere. Ingen mål → ingen knapp.
 */
export function FlyttKnapp({ maal, parRolle, disabled, onVelg }: { maal: readonly FlyttMaal[]; parRolle?: "a" | "b"; disabled?: boolean; onVelg: (m: FlyttMaal) => void }) {
  const { t } = useTranslation();
  const [aapen, setAapen] = useState(false);
  if (maal.length === 0) return null;
  const stil = "inline-flex h-7 items-center rounded border border-gray-200 bg-white px-2 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50";
  const tittel = t("timer.attestering.registrering.flytt.tittel");
  if (maal.length === 1) {
    const m = maal[0]!;
    const tekst = parRolle === "a" ? t("timer.attestering.registrering.flytt.tilKortB")
      : parRolle === "b" ? t("timer.attestering.registrering.flytt.tilKortA")
      : t("timer.attestering.registrering.flytt.til", { navn: m.navn });
    return <button type="button" data-flytt-knapp="" title={tittel} disabled={disabled} onClick={() => onVelg(m)} className={stil}>{tekst}</button>;
  }
  return (
    <span className="relative">
      <button type="button" data-flytt-knapp="" title={tittel} aria-expanded={aapen} disabled={disabled} onClick={() => setAapen((v) => !v)} className={stil}>
        {t("timer.attestering.registrering.flytt.flyttTil")} ▾
      </button>
      {aapen && (
        <span role="menu" data-flytt-liste="" className="absolute right-0 top-full z-20 mt-1 flex min-w-[12rem] flex-col rounded-md border border-gray-200 bg-white py-1 shadow-lg">
          {maal.map((m) => (
            <button key={m.kortId} type="button" role="menuitem" onClick={() => { setAapen(false); onVelg(m); }} className="px-3 py-1.5 text-left text-xs text-gray-800 hover:bg-gray-50">
              {m.navn}
            </button>
          ))}
        </span>
      )}
    </span>
  );
}

/**
 * «flytt y enh → Kort B» (Kenneth 2026-11-30): «Til Kort B: [1,00] av 4,00 stk · 3,00 stk blir i
 * Kort A» med Avbryt og Flytt. Samme skjema for vare, tillegg og maskintimer (`delMengde` på serveren).
 */
export function MengdeFlyttSkjema({ linje, maalNavn, kildeNavn, tekst, opptatt, onTekst, onAvbryt, onFlytt }: {
  linje: FlyttMengde; maalNavn: string; kildeNavn: string; tekst: string; opptatt: boolean;
  onTekst: (tekst: string) => void; onAvbryt: () => void; onFlytt: (mengde: number) => void;
}) {
  const { t } = useTranslation();
  const antall = Number(linje.antall);
  // Runde 24 SPØRSMÅL 2: mengden rundes til én desimal (høyst linjas antall); resten blir eksakt.
  const lest = lesTall(tekst);
  const mengde = lest === null ? null : lest <= antall ? Math.min(rund1(lest), antall) : lest;
  const gyldig = mengde !== null && mengde > 0 && mengde <= antall;
  const enhet = linje.enhet ?? "";
  return (
    <div data-mengde-flytt="" className="flex flex-wrap items-center gap-2 rounded-md border border-gray-200 bg-gray-50 px-3 py-2">
      <span className="font-medium text-gray-900">{t("timer.attestering.registrering.flytt.vareTil", { maal: maalNavn })}</span>
      <input
        autoFocus
        value={tekst}
        inputMode="decimal"
        aria-label={t("timer.attestering.registrering.flytt.mengde")}
        onChange={(e) => onTekst(e.target.value)}
        className="w-16 rounded border border-gray-300 px-2 py-1 text-right text-sm tabular-nums"
      />
      <span className="tabular-nums text-gray-700">{t("timer.attestering.registrering.flytt.vareAv", { antall: tallTekst(antall), enhet })}</span>
      {gyldig && (
        <span className="tabular-nums text-gray-500">
          · {t("timer.attestering.registrering.flytt.vareBlir", { rest: tallTekst(Math.round((antall - mengde) * 100) / 100), enhet, kilde: kildeNavn })}
        </span>
      )}
      <span className="ml-auto flex gap-2">
        <Button type="button" size="sm" variant="secondary" onClick={onAvbryt}>{t("handling.avbryt")}</Button>
        <Button type="button" size="sm" disabled={!gyldig || opptatt} onClick={() => gyldig && onFlytt(mengde)}>
          {t("timer.attestering.registrering.flytt.flytt")}
        </Button>
      </span>
    </div>
  );
}

export type FlyttRadType = "maskin" | "tillegg" | "utlegg" | "reise" | "vare";
/** En linje med antall (vare, tillegg) eller timer (maskin). Utlegg og reise har ingen og flyttes hele. */
export type FlyttMengde = { antall: number | string | { toString(): string }; enhet?: string | null };

/**
 * D2b: flytting av én linje til et annet kort (`flyttLinjeTilKort`). `knapp` gir «→ …»-knappen
 * (i paret «→ Kort B» / «← Kort A», ellers navn eller meny); en linje med mengde (vare, tillegg,
 * maskin) spør om mengden i `mengdeSkjema` (forslag 1, eller hele når det er mindre); koblet
 * tillegg og utlegg tilbys bare kort med timerad
 * (Kenneth runde 6: «kan kun flyttes til en annen gyldig timerad» — serveren avviser det samme).
 * Uten `onFeil` ligger feilen i `feil`.
 */
export function useFlyttTilKort({ sheetId, parRolle, onFlyttet, onFeil }: {
  sheetId: string;
  parRolle: ParRolle | null | undefined;
  onFlyttet: () => void;
  onFeil?: (feil: string | null) => void;
}) {
  const { t } = useTranslation();
  const [egenFeil, setEgenFeil] = useState<string | null>(null);
  const settFeil = onFeil ?? setEgenFeil;
  const [skjema, setSkjema] = useState<{ radType: FlyttRadType; radId: string; linje: FlyttMengde; maal: FlyttMaal; tekst: string } | null>(null);
  const mut = trpc.timer.dagsseddel.flyttLinjeTilKort.useMutation({
    onSuccess: (_d: unknown) => {
      settFeil(null);
      setSkjema(null);
      onFlyttet();
    },
    onError: (e: { message: string }) => settFeil(e.message),
  });
  const rolle = parRolle ?? undefined;
  const kildeNavn = rolle === "a" ? t("timer.attestering.registrering.kortA")
    : rolle === "b" ? t("timer.attestering.registrering.kortB")
    : t("timer.attestering.registrering.flytt.detteKortet");
  const knapp = (radType: FlyttRadType, radId: string, maal: readonly FlyttMaal[], valg: { koblet?: boolean; mengde?: FlyttMengde } = {}) => (
    <FlyttKnapp
      maal={valg.koblet ? maal.filter((m) => m.harTimerad) : maal}
      {...(rolle ? { parRolle: rolle } : {})}
      disabled={mut.isPending}
      onVelg={(m) =>
        valg.mengde
          ? setSkjema({ radType, radId, linje: valg.mengde, maal: m, tekst: tallTekst(Math.min(1, Number(valg.mengde.antall))) })
          : mut.mutate({ sheetId, radType, radId, tilKortId: m.kortId })
      }
    />
  );
  const mengdeSkjema = (radId: string) =>
    skjema?.radId === radId ? (
      <MengdeFlyttSkjema
        linje={skjema.linje}
        maalNavn={maalTekst(skjema.maal, rolle, t)}
        kildeNavn={kildeNavn}
        tekst={skjema.tekst}
        opptatt={mut.isPending}
        onTekst={(tekst) => setSkjema({ ...skjema, tekst })}
        onAvbryt={() => setSkjema(null)}
        onFlytt={(mengde) => mut.mutate({ sheetId, radType: skjema.radType, radId, tilKortId: skjema.maal.kortId, mengde })}
      />
    ) : null;
  return { knapp, mengdeSkjema, opptatt: mut.isPending, feil: onFeil ? null : egenFeil };
}

/**
 * Én linje med flytteknappen ved siden av og mengdefeltet under (for prosjektkortets linjer, som
 * ikke har attesteringens kolonne for knapper). Ingen mål → bare linja.
 */
export function FlyttTilKort({ sheetId, parRolle, maal, radType, radId, koblet = false, mengde, delt, onFlyttet, children }: {
  sheetId: string;
  parRolle: ParRolle | null;
  maal: readonly FlyttMaal[];
  radType: FlyttRadType;
  radId: string;
  koblet?: boolean;
  mengde?: FlyttMengde;
  /** Runde 22 (c1): de delte linjene — i paret får en linje med mengde feltet «Kort A [x] · Kort B y». */
  delt?: DeltOppslag;
  onFlyttet: () => void;
  children: ReactNode;
}) {
  const flytt = useFlyttTilKort({ sheetId, parRolle, onFlyttet });
  const synlige = koblet ? maal.filter((m) => m.harTimerad) : maal;
  if (synlige.length === 0) return <>{children}</>;
  const deltFelt =
    parRolle && mengde && delt && synlige.length === 1 && (radType === "vare" || radType === "tillegg" || radType === "maskin") ? (
      <DeltLinjeFelt
        sheetId={sheetId}
        radType={radType}
        radId={radId}
        egen={Number(mengde.antall)}
        rolle={parRolle}
        partnerKortId={synlige[0]!.kortId}
        oppslag={delt}
        enhet={mengde.enhet ?? null}
        onLagret={onFlyttet}
      />
    ) : null;
  return (
    <div data-flytt-linje={`${radType}:${radId}`}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">{children}</div>
        <span className="shrink-0 pt-1.5">{flytt.knapp(radType, radId, maal, { koblet, ...(mengde ? { mengde } : {}) })}</span>
      </div>
      {deltFelt}
      {flytt.mengdeSkjema(radId)}
      {flytt.feil && <p className="mt-1 text-xs text-red-600">{flytt.feil}</p>}
    </div>
  );
}

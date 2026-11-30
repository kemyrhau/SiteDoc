"use client";

/**
 * «Del opp» og flytting mellom kort — delt av attesteringen (`RegistreringPanel`) og arbeiderens
 * prosjektkort (Kenneth 2026-11-30: «Personlig liker bedre oppdelingen i attestering vininduet»).
 * Kenneth 2026-11-30: «denne burde utvikles som mal og gjenbrukes. Slik at vi bare lager en
 * versjon» — knappen, vinduet, kortparet, flyttingen (med mengde for vare) og angringen finnes bare
 * her; forskjellene styres med props. Serveren avgjør hvem som får dele (`krevDelJobbTilgang`).
 */
import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Scissors, Undo2 } from "lucide-react";
import { Button } from "@sitedoc/ui";
import { tolkKlokkeslett } from "@sitedoc/shared";
import { trpc } from "@/lib/trpc";
import { formaterNorsk } from "@/lib/timer-rapport-eksport";
import type { FlyttMaal } from "./attestering-tabell";
import { UnderprosjektValg, type Eco } from "./RegistreringPanel";

type MaskinVisning = { id: string; navn: string; timer: number; timerA: number; timerB: number };
type Forhandsvisning = { timerA: number; timerB: number; maskinPaaA: number; maskiner: MaskinVisning[] };
type DelingTekst = Record<string, { a: string; b: string }>;

export const tallTekst = (n: number) => formaterNorsk(n);
export const lesTall = (tekst: string): number | null => {
  const t = tekst.trim();
  if (!/^\d+([.,]\d{1,2})?$/.test(t)) return null;
  return Number(t.replace(",", "."));
};

/**
 * «Del opp» ved klokkeslett (bilde 8): del A er jobben som var, del B et eget kort.
 * O15 pkt 1 (plan § 4.16 «s2.ja»): hver maskin står med felt for A og B, fylt ut med serverens
 * forslag. A + B er maskinens timer — retter du den ene, regnes den andre. Varer, tillegg,
 * utlegg og reise blir i A («s3.nei»). O15 pkt 3 (K4): klokkeslettet tolkes (`tolkKlokkeslett`).
 */
export function DelOppSkjema({ sheetId, kortId, tidsrom, eco, naaEco, onAvbryt, onDelt }: {
  sheetId: string; kortId: string; tidsrom: { fra: string; til: string }; eco: readonly Eco[]; naaEco: string | null; onAvbryt: () => void; onDelt: (kortIdB: string) => void;
}) {
  const { t } = useTranslation();
  const [klTekst, setKlTekst] = useState("");
  const [klFeil, setKlFeil] = useState(false);
  const [ecoB, setEcoB] = useState<string | null>(naaEco);
  const [feil, setFeil] = useState<string | null>(null);
  const [visning, setVisning] = useState<Forhandsvisning | null>(null);
  const [deling, setDeling] = useState<DelingTekst>({});
  const del = trpc.timer.dagsseddel.delJobb.useMutation();
  const kl = tolkKlokkeslett(klTekst);
  const gyldig = kl !== null;

  const maskinDeling = (d: DelingTekst) =>
    (visning?.maskiner ?? []).map((m) => ({ id: m.id, timerA: lesTall(d[m.id]?.a ?? "") ?? -1, timerB: lesTall(d[m.id]?.b ?? "") ?? -1 }));
  const delingGyldig = maskinDeling(deling).every((d) => d.timerA >= 0 && d.timerB >= 0);

  function forhandsvis(ny: string, medDeling?: DelingTekst) {
    setFeil(null);
    if (!medDeling) setVisning(null);
    del.mutate(
      { sheetId, kortId, kl: ny, externalCostObjectIdB: ecoB, forhandsvis: true, ...(medDeling ? { maskinDeling: maskinDeling(medDeling) } : {}) },
      {
        onSuccess: (d: unknown) => {
          const v = (d as { forhandsvisning: Forhandsvisning | null }).forhandsvisning;
          setVisning(v);
          if (v && !medDeling) setDeling(Object.fromEntries(v.maskiner.map((m) => [m.id, { a: tallTekst(m.timerA), b: tallTekst(m.timerB) }])));
        },
        onError: (e: { message: string }) => setFeil(e.message),
      },
    );
  }

  // Forhåndsvisningen kommer når tolkeren gir en gyldig tid (ikke ved 5 tegn), litt etter siste tast.
  useEffect(() => {
    // Ugyldig klokkeslett: forhåndsvisningen av forrige tid står ikke igjen.
    if (!kl) {
      setVisning(null);
      setDeling({});
      return;
    }
    const tid = setTimeout(() => forhandsvis(kl), 400);
    return () => clearTimeout(tid);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- forhandsvis leser state ved kall
  }, [kl]);

  /** Retter du A, blir B resten — og omvendt (beslutning a: A + B = maskinens timer). */
  function settDel(m: MaskinVisning, side: "a" | "b", tekst: string) {
    const tall = lesTall(tekst);
    const rest = tall === null ? "" : tallTekst(Math.max(0, Math.round((m.timer - tall) * 100) / 100));
    setDeling((d) => ({ ...d, [m.id]: side === "a" ? { a: tekst, b: rest } : { a: rest, b: tekst } }));
  }

  function utfor() {
    if (!kl || !delingGyldig) return;
    setFeil(null);
    del.mutate(
      { sheetId, kortId, kl, externalCostObjectIdB: ecoB, maskinDeling: maskinDeling(deling) },
      { onSuccess: (d: unknown) => onDelt((d as { kortIdB: string }).kortIdB), onError: (e: { message: string }) => setFeil(e.message) },
    );
  }

  const maskinFelt = (m: MaskinVisning, side: "a" | "b") => (
    <input
      value={deling[m.id]?.[side] ?? ""}
      inputMode="decimal"
      aria-label={t(side === "a" ? "timer.attestering.registrering.maskinTimerA" : "timer.attestering.registrering.maskinTimerB", { maskin: m.navn })}
      onChange={(e) => settDel(m, side, e.target.value)}
      // Tomt eller ugyldig felt: ingenting sendes (ingen −1 til serveren), «Del opp» er sperret.
      onBlur={() => { if (kl && delingGyldig) forhandsvis(kl, deling); }}
      className="w-16 rounded border border-gray-300 px-2 py-1 text-right text-sm tabular-nums"
    />
  );

  return (
    <div data-del-opp="" className="mx-4 my-2 flex flex-col gap-2 rounded-md border border-gray-200 bg-gray-50 p-3">
      <label className="flex items-center gap-2">
        <span className="font-medium text-gray-900">{t("timer.attestering.registrering.delVed")}</span>
        <input
          autoFocus
          value={klTekst}
          placeholder="11:00"
          aria-label={t("timer.attestering.registrering.klokkeslett")}
          onChange={(e) => { setKlTekst(e.target.value); setKlFeil(false); }}
          onBlur={() => { if (kl) setKlTekst(kl); else setKlFeil(klTekst.trim() !== ""); }}
          className="w-20 rounded border border-gray-300 px-2 py-1 text-sm tabular-nums"
        />
        <span className="text-xs text-gray-500">{t("timer.attestering.registrering.timeneRegnes")}</span>
      </label>
      {klFeil && <p data-kl-feil="" className="text-sm text-red-600">{t("timer.attestering.registrering.klokkeslettFeil")}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <span className="w-16 font-medium text-gray-900">{t("timer.attestering.registrering.jobbA")}</span>
        <span className="tabular-nums">
          {tidsrom.fra}–{kl ?? "…"}
          {visning && ` · ${formaterNorsk(visning.timerA)} t`}
        </span>
        <span className="text-xs text-gray-500">{t("timer.attestering.registrering.somFor")}</span>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <span className="w-16 font-medium text-gray-900">{t("timer.attestering.registrering.jobbB")}</span>
        <span className="tabular-nums">
          {kl ?? "…"}–{tidsrom.til}
          {visning && ` · ${formaterNorsk(visning.timerB)} t`}
        </span>
        <UnderprosjektValg eco={eco} valgt={ecoB} onVelg={setEcoB} />
      </div>
      {visning && visning.maskiner.length > 0 && (
        <div className="flex flex-col gap-1.5 border-t border-gray-200 pt-2">
          {visning.maskiner.map((m) => (
            <div key={m.id} data-maskin-deling={m.id} className="flex flex-wrap items-center gap-3">
              <span className="min-w-[8rem] font-medium text-gray-900">{m.navn}</span>
              <span className="tabular-nums text-gray-500">{t("timer.attestering.registrering.timer", { timer: formaterNorsk(m.timer) })}</span>
              <span className="flex items-center gap-1.5">{t("timer.attestering.registrering.jobbA")} {maskinFelt(m, "a")} t</span>
              <span className="flex items-center gap-1.5">{t("timer.attestering.registrering.jobbB")} {maskinFelt(m, "b")} t</span>
            </div>
          ))}
        </div>
      )}
      {feil && <p className="text-sm text-red-600">{feil}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" size="sm" variant="secondary" onClick={onAvbryt}>{t("handling.avbryt")}</Button>
        <Button type="button" size="sm" disabled={!gyldig || !delingGyldig || del.isPending || !!feil} onClick={utfor}>
          <Scissors className="mr-1 h-3.5 w-3.5" />
          {t("timer.attestering.registrering.delOpp")}
        </Button>
      </div>
    </div>
  );
}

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

/** D2b: «Til kort B: [1,00] av 3,00 sekk · 2,00 sekk blir i kort A» med Avbryt og Flytt. */
export function VareFlyttSkjema({ vare, maalNavn, kildeNavn, tekst, opptatt, onTekst, onAvbryt, onFlytt }: {
  vare: { antall: number | string | { toString(): string }; enhet?: string | null }; maalNavn: string; kildeNavn: string; tekst: string; opptatt: boolean;
  onTekst: (tekst: string) => void; onAvbryt: () => void; onFlytt: (mengde: number) => void;
}) {
  const { t } = useTranslation();
  const antall = Number(vare.antall);
  const mengde = lesTall(tekst);
  const gyldig = mengde !== null && mengde > 0 && mengde <= antall;
  const enhet = vare.enhet ?? "";
  return (
    <div data-vare-flytt="" className="flex flex-wrap items-center gap-2 rounded-md border border-gray-200 bg-gray-50 px-3 py-2">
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

/** Kort A og B etter en deling — står på skjermen til brukeren lukker paret. */
export type DelPar = { a: string; b: string };
export type ParRolle = "a" | "b";

/** Rollen kortet har i paret som står åpent, eller null. */
export function rolleIPar(par: DelPar | null, kortId: string | null | undefined): ParRolle | null {
  if (!par || !kortId) return null;
  return kortId === par.a ? "a" : kortId === par.b ? "b" : null;
}

/** Partneren i paret, eller null når kortet ikke står i et par. */
export function partnerIPar(par: DelPar | null, kortId: string | null | undefined): string | null {
  const rolle = rolleIPar(par, kortId);
  return rolle === null || !par ? null : rolle === "a" ? par.b : par.a;
}

/**
 * «✂ Del opp»-knappen som åpner `DelOppSkjema`. `aapen` når knappen står ved vinduet og lukker det
 * igjen (attesteringen); uten står vinduet i knappens sted (prosjektkortet).
 */
export function DelOppKnapp({ aapen, onKlikk }: { aapen?: boolean; onKlikk: () => void }) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      data-del-opp-knapp=""
      onClick={onKlikk}
      {...(aapen !== undefined ? { "aria-expanded": aapen } : {})}
      className="inline-flex items-center gap-1.5 rounded-md border border-gray-300 bg-white px-2.5 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50"
    >
      <Scissors className="h-3.5 w-3.5" />
      {t("timer.attestering.registrering.delOpp")}
    </button>
  );
}

/**
 * D2h: «↶ Angre del opp» på kort B — vises bare når serveren sier at delingen kan angres
 * (`angreDelOppKort`), så den står også etter omlasting. Uten `onFeil` vises feilen under knappen.
 */
export function AngreDelOppKnapp({ sheetId, kortId, onAngret, onFeil }: {
  sheetId: string;
  kortId: string;
  onAngret: (kortIdA: string) => void;
  onFeil?: (feil: string | null) => void;
}) {
  const { t } = useTranslation();
  const [egenFeil, setEgenFeil] = useState<string | null>(null);
  const settFeil = onFeil ?? setEgenFeil;
  const angre = trpc.timer.dagsseddel.angreDelJobb.useMutation({
    onSuccess: (d: { kortIdA: string }) => {
      settFeil(null);
      onAngret(d.kortIdA);
    },
    onError: (e: { message: string }) => settFeil(e.message),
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
      {!onFeil && egenFeil && <span className="text-xs text-red-600">{egenFeil}</span>}
    </span>
  );
}

export type FlyttRadType = "maskin" | "tillegg" | "utlegg" | "reise" | "vare";
type VareMengde = { antall: number | string | { toString(): string }; enhet?: string | null };

/**
 * D2b: flytting av én linje til et annet kort (`flyttLinjeTilKort`). `knapp` gir «→ …»-knappen
 * (i paret «→ Kort B» / «← Kort A», ellers navn eller meny); vare spør om mengden i `vareSkjema`
 * (forslag 1, eller hele når det er mindre); koblet tillegg og utlegg tilbys bare kort med timerad
 * (Kenneth runde 6: «kan kun flyttes til en annen gyldig timerad» — serveren avviser det samme).
 * Uten `onFeil` ligger feilen i `feil`.
 */
export function useLinjeFlytt({ sheetId, parRolle, onFlyttet, onFeil }: {
  sheetId: string;
  parRolle: ParRolle | null | undefined;
  onFlyttet: () => void;
  onFeil?: (feil: string | null) => void;
}) {
  const { t } = useTranslation();
  const [egenFeil, setEgenFeil] = useState<string | null>(null);
  const settFeil = onFeil ?? setEgenFeil;
  const [vare, setVare] = useState<{ radId: string; vare: VareMengde; maal: FlyttMaal; tekst: string } | null>(null);
  const mut = trpc.timer.dagsseddel.flyttLinjeTilKort.useMutation({
    onSuccess: (_d: unknown) => {
      settFeil(null);
      setVare(null);
      onFlyttet();
    },
    onError: (e: { message: string }) => settFeil(e.message),
  });
  const rolle = parRolle ?? undefined;
  const kildeNavn = rolle === "a" ? t("timer.attestering.registrering.kortA")
    : rolle === "b" ? t("timer.attestering.registrering.kortB")
    : t("timer.attestering.registrering.flytt.detteKortet");
  const knapp = (radType: FlyttRadType, radId: string, maal: readonly FlyttMaal[], valg: { koblet?: boolean; vare?: VareMengde } = {}) => (
    <FlyttKnapp
      maal={valg.koblet ? maal.filter((m) => m.harTimerad) : maal}
      {...(rolle ? { parRolle: rolle } : {})}
      disabled={mut.isPending}
      onVelg={(m) =>
        valg.vare
          ? setVare({ radId, vare: valg.vare, maal: m, tekst: tallTekst(Math.min(1, Number(valg.vare.antall))) })
          : mut.mutate({ sheetId, radType, radId, tilKortId: m.kortId })
      }
    />
  );
  const vareSkjema = (radId: string) =>
    vare?.radId === radId ? (
      <VareFlyttSkjema
        vare={vare.vare}
        maalNavn={maalTekst(vare.maal, rolle, t)}
        kildeNavn={kildeNavn}
        tekst={vare.tekst}
        opptatt={mut.isPending}
        onTekst={(tekst) => setVare({ ...vare, tekst })}
        onAvbryt={() => setVare(null)}
        onFlytt={(mengde) => mut.mutate({ sheetId, radType: "vare", radId, tilKortId: vare.maal.kortId, mengde })}
      />
    ) : null;
  return { knapp, vareSkjema, opptatt: mut.isPending, feil: onFeil ? null : egenFeil };
}

/**
 * Én linje med flytteknappen ved siden av og mengdefeltet under (for prosjektkortets linjer, som
 * ikke har attesteringens kolonne for knapper). Ingen mål → bare linja.
 */
export function FlyttLinje({ sheetId, parRolle, maal, radType, radId, koblet = false, vare, onFlyttet, children }: {
  sheetId: string;
  parRolle: ParRolle | null;
  maal: readonly FlyttMaal[];
  radType: FlyttRadType;
  radId: string;
  koblet?: boolean;
  vare?: VareMengde;
  onFlyttet: () => void;
  children: ReactNode;
}) {
  const flytt = useLinjeFlytt({ sheetId, parRolle, onFlyttet });
  const synlige = koblet ? maal.filter((m) => m.harTimerad) : maal;
  if (synlige.length === 0) return <>{children}</>;
  return (
    <div data-flytt-linje={`${radType}:${radId}`}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">{children}</div>
        <span className="shrink-0 pt-1.5">{flytt.knapp(radType, radId, maal, { koblet, ...(vare ? { vare } : {}) })}</span>
      </div>
      {flytt.vareSkjema(radId)}
      {flytt.feil && <p className="mt-1 text-xs text-red-600">{flytt.feil}</p>}
    </div>
  );
}

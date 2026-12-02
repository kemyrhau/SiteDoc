"use client";

/**
 * «Del opp»-familien (§ 4.21 E, Kenneth 2026-11-30: «Slik at vi bare lager en versjon»): vinduet
 * og knappen som åpner det. Delt av attesteringen (`RegistreringPanel`) og arbeiderens prosjektkort.
 * Serveren avgjør hvem som får dele (`krevDelJobbTilgang`) og hvor linjene havner (punkt 2).
 */
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Scissors } from "lucide-react";
import { Button } from "@sitedoc/ui";
import { tolkKlokkeslett } from "@sitedoc/shared";
import { trpc } from "@/lib/trpc";
import { formaterNorsk } from "@/lib/timer-rapport-eksport";
import { formaterTimer } from "@/lib/tallformat";
import { UnderprosjektValg, type Eco } from "@/components/attestering/RegistreringPanel";

type MaskinVisning = { id: string; navn: string; timer: number; timerA: number; timerB: number };
type Forhandsvisning = { timerA: number; timerB: number; maskinPaaA: number; maskiner: MaskinVisning[] };
type DelingTekst = Record<string, { a: string; b: string }>;

/**
 * Desimalregelen (Kenneth 2026-12-02 «en regel er bedre enn to»): timer med to desimaler, mengder med én.
 * `tallTekst` er mengdefeltet (vare, tillegg): én desimal med komma; lagret verdi med hundredeler
 * (eldre data) vises med to — ellers ville A + B på skjermen avvike fra summen.
 */
export const tallTekst = (n: number) => {
  const r1 = rund1(n);
  return Math.abs(rund2(n) - r1) < 1e-9 ? r1.toFixed(1).replace(".", ",") : formaterNorsk(n);
};
/** Timefeltet (maskintimer): alltid to desimaler med komma, uten tusenskille (feltet leses tilbake). */
export const timerTekst = (n: number) => formaterNorsk(rund2(n));
/** Mengdefeltet runder det brukeren skriver til én desimal. */
export const rund1 = (n: number) => Math.round(n * 10) / 10;
/** Timefeltet runder til to desimaler. */
export const rund2 = (n: number) => Math.round(n * 100) / 100;
export const lesTall = (tekst: string): number | null => {
  const t = tekst.trim();
  if (!/^\d+([.,]\d{1,2})?$/.test(t)) return null;
  return Number(t.replace(",", "."));
};

/**
 * «Del opp» ved klokkeslett (bilde 8): del A er jobben som var, del B et eget kort.
 * O15 pkt 1 (plan § 4.16 «s2.ja»): hver maskin står med felt for A og B, fylt ut med serverens
 * forslag. A + B er maskinens timer — retter du den ene, regnes den andre. Varer, tillegg,
 * utlegg og reise følger tiden (punkt 2, Kenneth 2026-11-30). O15 pkt 3 (K4): klokkeslettet tolkes.
 */
export function DelOppVindu({ sheetId, kortId, tidsrom, eco, naaEco, onAvbryt, onDelt }: {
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
          if (v && !medDeling) setDeling(Object.fromEntries(v.maskiner.map((m) => [m.id, { a: timerTekst(m.timerA), b: timerTekst(m.timerB) }])));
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
    const rest = tall === null ? "" : timerTekst(Math.max(0, rund2(m.timer - (tall <= m.timer ? Math.min(rund2(tall), m.timer) : tall))));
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
      onBlur={() => {
        // Desimalregelen: det skrevne rundes til to desimaler (høyst maskinens timer); resten er eksakt.
        const tall = lesTall(deling[m.id]?.[side] ?? "");
        const egen = tall === null || tall > m.timer ? null : Math.min(rund2(tall), m.timer);
        const ny: DelingTekst =
          egen === null
            ? deling
            : { ...deling, [m.id]: { [side]: timerTekst(egen), [side === "a" ? "b" : "a"]: timerTekst(rund2(m.timer - egen)) } as { a: string; b: string } };
        if (ny !== deling) setDeling(ny);
        if (kl && maskinDeling(ny).every((d) => d.timerA >= 0 && d.timerB >= 0)) forhandsvis(kl, ny);
      }}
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
          {visning && ` · ${formaterTimer(visning.timerA)} t`}
        </span>
        <span className="text-xs text-gray-500">{t("timer.attestering.registrering.somFor")}</span>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <span className="w-16 font-medium text-gray-900">{t("timer.attestering.registrering.jobbB")}</span>
        <span className="tabular-nums">
          {kl ?? "…"}–{tidsrom.til}
          {visning && ` · ${formaterTimer(visning.timerB)} t`}
        </span>
        <UnderprosjektValg eco={eco} valgt={ecoB} onVelg={setEcoB} />
      </div>
      {visning && visning.maskiner.length > 0 && (
        <div className="flex flex-col gap-1.5 border-t border-gray-200 pt-2">
          {visning.maskiner.map((m) => (
            <div key={m.id} data-maskin-deling={m.id} className="flex flex-wrap items-center gap-3">
              <span className="min-w-[8rem] font-medium text-gray-900">{m.navn}</span>
              <span className="tabular-nums text-gray-500">{t("timer.attestering.registrering.timer", { timer: formaterTimer(m.timer) })}</span>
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

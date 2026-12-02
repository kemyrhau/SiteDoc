"use client";

/**
 * «Del opp»-familien, runde 22 (c1), Kenneth 01.12 «delt linje ja»: en linje med mengde i et kortpar
 * viser «Kort A [x] · Kort B y» der linja står — også før den er delt (da er partnerens del 0).
 * Brukeren skriver sin del; partnerens regnes ut (summen er låst). Første deling går gjennom
 * `flyttLinjeTilKort` med mengde; en delt linje gjennom `fordelDeltLinje`. 0 gir én linje i
 * partnerkortet, hele summen én linje her. Feilen fra serveren (også «fører ≤ arbeid») står ved feltet.
 */
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { trpc } from "@/lib/trpc";
import { lesTall, rund1, rund2, tallTekst, timerTekst } from "./DelOppVindu";
import type { ParRolle } from "./useDelOppPar";

/** Serverens delte linjer (`hentMedId.deltLinjer`, attesteringens sedel): A er kilden, B halvdelen. */
export type DeltLinjeServer = { radType: "vare" | "tillegg" | "maskin" | "timer"; aId: string; bId: string };
export type DeltRadType = "vare" | "tillegg" | "maskin";

/** Den delte linja raden står i (som A eller B), eller null. */
export function finnDelt(
  delt: readonly DeltLinjeServer[] | undefined,
  radType: DeltLinjeServer["radType"],
  radId: string,
): DeltLinjeServer | null {
  return (delt ?? []).find((d) => d.radType === radType && (d.aId === radId || d.bId === radId)) ?? null;
}

/** Merket på en rad som ble delt (timerad, vare, tillegg, maskin). */
export function DeltMerke() {
  const { t } = useTranslation();
  return (
    <span
      data-delt-merke=""
      title={t("timer.delOpp.deltTittel")}
      className="inline-flex items-center rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-amber-800 ring-1 ring-amber-200"
    >
      {t("timer.delOpp.delt")}
    </span>
  );
}

/** Oppslaget feltet trenger: de delte linjene og mengden på en linje i samme sedel. */
export type DeltOppslag = {
  delt: readonly DeltLinjeServer[];
  antallFor: (radType: DeltRadType, id: string) => number | null;
};

export function DeltLinjeFelt({ sheetId, radType, radId, egen, rolle, partnerKortId, oppslag, enhet, onLagret }: {
  sheetId: string;
  radType: DeltRadType;
  radId: string;
  /** Mengden på denne linja (vare/tillegg antall, maskinens timer). */
  egen: number;
  /** Kortet linja står i, i paret. */
  rolle: ParRolle;
  partnerKortId: string;
  oppslag: DeltOppslag;
  enhet?: string | null;
  onLagret: () => void;
}) {
  const { t } = useTranslation();
  const par = finnDelt(oppslag.delt, radType, radId);
  const partnerId = par ? (par.aId === radId ? par.bId : par.aId) : null;
  const partner = partnerId ? oppslag.antallFor(radType, partnerId) ?? 0 : 0;
  const sum = Math.round((egen + partner) * 100) / 100;
  // Desimalregelen (Kenneth 2026-12-02): maskintimer med to desimaler, mengder (vare, tillegg) med én.
  const tekstAv = radType === "maskin" ? timerTekst : tallTekst;
  const rund = radType === "maskin" ? rund2 : rund1;
  const [tekst, setTekst] = useState(tekstAv(egen));
  const [feil, setFeil] = useState<string | null>(null);
  useEffect(() => setTekst(tekstAv(egen)), [egen]);
  const ferdig = {
    onSuccess: (_d: unknown) => {
      setFeil(null);
      onLagret();
    },
    onError: (e: { message: string }) => {
      setFeil(e.message);
      setTekst(tekstAv(egen));
    },
  };
  const fordel = trpc.timer.dagsseddel.fordelDeltLinje.useMutation(ferdig);
  const flytt = trpc.timer.dagsseddel.flyttLinjeTilKort.useMutation(ferdig);
  const opptatt = fordel.isPending || flytt.isPending;

  const lagre = () => {
    const ny = lesTall(tekst);
    if (ny === null || ny < 0 || ny > sum) {
      setFeil(t("timer.delOpp.feil.fordelingUtenfor", { maks: tekstAv(sum) }));
      setTekst(tekstAv(egen));
      return;
    }
    // Feltet runder etter desimalregelen (høyst summen); partneren får resten eksakt.
    const v = Math.min(rund(ny), sum);
    if (v === Math.round(egen * 100) / 100) return;
    if (par) {
      const antallA = par.aId === radId ? v : Math.round((sum - v) * 100) / 100;
      fordel.mutate({ sheetId, radType, aId: par.aId, bId: par.bId, antallA });
      return;
    }
    // Ikke delt ennå: det som ikke står her, flyttes til partnerkortet (0 = hele linja).
    const mengde = Math.round((egen - v) * 100) / 100;
    flytt.mutate({ sheetId, radType, radId, tilKortId: partnerKortId, ...(v > 0 ? { mengde } : {}) });
  };

  const kortA = t("timer.attestering.registrering.kortA");
  const kortB = t("timer.attestering.registrering.kortB");
  const egetNavn = rolle === "a" ? kortA : kortB;
  const felt = (
    <input
      value={tekst}
      inputMode="decimal"
      disabled={opptatt}
      aria-label={t("timer.delOpp.deltFelt", { kort: egetNavn })}
      onChange={(e) => setTekst(e.target.value)}
      onBlur={lagre}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        if (e.key === "Escape") setTekst(tekstAv(egen));
      }}
      className="w-16 rounded border border-gray-300 px-1.5 py-0.5 text-right text-xs tabular-nums"
    />
  );
  const verdi = <span className="tabular-nums text-gray-800">{tekstAv(partner)}</span>;
  return (
    <div data-delt-linje={`${radType}:${radId}`} className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-gray-600">
      {par && <DeltMerke />}
      <span>{kortA}</span>
      {rolle === "a" ? felt : verdi}
      <span aria-hidden>·</span>
      <span>{kortB}</span>
      {rolle === "b" ? felt : verdi}
      {enhet ? <span>{enhet}</span> : null}
      {feil && (
        <span role="alert" data-delt-feil="" className="basis-full text-red-600">
          {feil}
        </span>
      )}
    </div>
  );
}

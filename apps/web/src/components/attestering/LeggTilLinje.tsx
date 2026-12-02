"use client";

import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { erReiseLonnsart, type ErReiseKontekst } from "@sitedoc/shared";
import { trpc } from "@/lib/trpc";
import { useManuellReiseWeb } from "@/hooks/useManuellReiseWeb";
import { KortLeggTil } from "@/components/timer/kort";
import { merkeModell } from "./utstyr-navn";

/**
 * Runde 22 (c2b) (Kenneth steg 9: «mangler å kunne legge til varer, tillegg, utlegg og reise»):
 * attestantens «+» i radene 4–8 i attesteringens kort. Lenken åpner et lite skjema i raden —
 * nedtrekk for hva og et tall (reise: retning, fra og til). Linja lagres i jobbens kort med
 * jobbens sted, venter på attestering og merkes «Lagt til av» hos arbeideren. Serveren krever
 * attesteringsrett, firmavalget «rediger ved attestering» og sendt dag (`sedelForNyLinje`).
 */

export type LeggTilType = "maskin" | "vare" | "tillegg" | "utlegg" | "reise";

/** Jobben linja legges i: kortet, stedet og arbeidsraden den kobles til. */
export interface LeggTilJobb {
  sheetId: string;
  orgId: string;
  projectId: string;
  kortId: string;
  byggeplassId: string | null;
  externalCostObjectId: string | null;
  /** Jobbens første arbeidsrad (maskin og vare kobles hit). */
  sheetTimerId: string | null;
  aktivitetId: string | null;
  dato: Date | string;
  arbeiderNavn: string | null;
  /** Runde 23 funn 5: dagens rader (dagsrammen) og jobbens Fra–til — reisens forslag regnes av dem. */
  dagsrader?: readonly { fraTid: string | null; tilTid: string | null; erReise: boolean }[];
  jobbTid?: { fra: string; til: string } | null;
}

const LENKE: Record<LeggTilType, string> = {
  maskin: "timer.prosjektkort.nyMaskin",
  vare: "timer.prosjektkort.nyVareKort",
  tillegg: "timer.kortMal.nyttTillegg",
  utlegg: "timer.kortMal.nyttUtlegg",
  reise: "timer.prosjektkort.nyReise",
};

const tilMin = (hhmm: string): number | null => {
  if (!/^\d{2}:\d{2}$/.test(hhmm)) return null;
  const [t, m] = hhmm.split(":").map(Number);
  return (t ?? 0) * 60 + (m ?? 0);
};

/** «2026-11-02» fra sedelens dato (vareforbruk tar datoen som tekst). */
const datoTekst = (d: Date | string) => (typeof d === "string" ? d.slice(0, 10) : d.toISOString().slice(0, 10));

const felt = "rounded border border-gray-300 px-2 py-1 text-sm";

export function LeggTilLinje({
  type,
  jobb,
  lonnsarter,
  reiseKtx,
  onLagret,
}: {
  type: LeggTilType;
  jobb: LeggTilJobb;
  lonnsarter: readonly { id: string; navn: string }[];
  reiseKtx: ErReiseKontekst | null;
  onLagret: () => void;
}) {
  const { t } = useTranslation();
  const [aapen, setAapen] = useState(false);
  if (!aapen) return <KortLeggTil tekst={t(LENKE[type])} onKlikk={() => setAapen(true)} testId={`att-${type}`} />;
  return <Skjema type={type} jobb={jobb} lonnsarter={lonnsarter} reiseKtx={reiseKtx} onLukk={() => setAapen(false)} onLagret={() => { setAapen(false); onLagret(); }} />;
}

function Skjema({
  type,
  jobb,
  lonnsarter,
  reiseKtx,
  onLukk,
  onLagret,
}: {
  type: LeggTilType;
  jobb: LeggTilJobb;
  lonnsarter: readonly { id: string; navn: string }[];
  reiseKtx: ErReiseKontekst | null;
  onLukk: () => void;
  onLagret: () => void;
}) {
  const { t } = useTranslation();
  const [valgt, setValgt] = useState("");
  const [tall, setTall] = useState("");
  const [retning, setRetning] = useState<"ut" | "retur">("ut");
  const [fra, setFra] = useState("");
  const [til, setTil] = useState("");
  const [feil, setFeil] = useState<string | null>(null);

  const org = { organizationId: jobb.orgId };
  const tillegg = trpc.timer.tillegg.list.useQuery(org, { enabled: type === "tillegg" });
  const kategorier = trpc.timer.expenseCategory.list.useQuery({ projectId: jobb.projectId, organizationId: jobb.orgId }, { enabled: type === "utlegg" });
  const varer = trpc.vareforbruk.katalogForFirma.useQuery(org, { enabled: type === "vare", retry: false });
  const maskiner = trpc.maskin.equipment.list.useQuery(org, { enabled: type === "maskin" });

  const reiseArter = useMemo(
    () => lonnsarter.filter((l) => reiseKtx !== null && erReiseLonnsart(l.id, l.navn, reiseKtx)),
    [lonnsarter, reiseKtx],
  );
  const valg: { id: string; navn: string }[] = useMemo(() => {
    if (type === "tillegg") return ((tillegg.data ?? []) as { id: string; navn: string; aktiv?: boolean }[]).filter((x) => x.aktiv !== false);
    if (type === "utlegg") return (kategorier.data ?? []) as { id: string; navn: string }[];
    // `katalogForFirma` svarer `{ varer, prosjektIderMedVarelager }`, ikke en liste (FUNN runde 23 steg 9).
    if (type === "vare") return (varer.data?.varer ?? []).map((v) => ({ id: v.id, navn: v.enhet ? `${v.navn} (${v.enhet})` : v.navn }));
    if (type === "maskin") {
      return ((maskiner.data ?? []) as unknown as { id: string; merke: string | null; modell: string | null; internNavn: string | null }[]).map((m) => ({
        id: m.id,
        navn: m.internNavn || merkeModell(m) || m.id,
      }));
    }
    return reiseArter;
  }, [type, tillegg.data, kategorier.data, varer.data, maskiner.data, reiseArter]);
  // Varelager av for firmaet (FORBIDDEN) eller annen feil i katalogen: står i velgeren, ikke krasj.
  const katalogFeil =
    type === "vare" && varer.error
      ? (varer.error as { data?: { code?: string } | null }).data?.code === "FORBIDDEN"
        ? t("timer.prosjektkort.varelagerAv")
        : varer.error.message
      : null;
  // Reisen foreslår firmaets reise-lønnsart (brukeren kan velge en annen).
  const valgtId = valgt || (type === "reise" ? (reiseKtx?.reiseLonnsartId && reiseArter.some((l) => l.id === reiseKtx.reiseLonnsartId) ? reiseKtx.reiseLonnsartId : "") : "");

  const ferdig = { onSuccess: (_d: unknown) => onLagret(), onError: (e: { message: string }) => setFeil(e.message) };
  const nyttTillegg = trpc.timer.dagsseddel.tilfoyTilleggRad.useMutation(ferdig);
  const nyttUtlegg = trpc.timer.dagsseddel.tilfoyUtleggRad.useMutation(ferdig);
  const nyMaskin = trpc.timer.dagsseddel.maskin.tilfoy.useMutation(ferdig);
  const nyReise = trpc.timer.dagsseddel.tilfoyTimerRad.useMutation(ferdig);
  const nyVare = trpc.vareforbruk.opprett.useMutation(ferdig);
  const lagrer = nyttTillegg.isPending || nyttUtlegg.isPending || nyMaskin.isPending || nyReise.isPending || nyVare.isPending;

  // Runde 23 funn 5 (Kenneth 2026-12-01: attestantens «+ Reise» bruker arbeiderens reisevindu, med
  // fra/til forvalgt; ruten vises i attesteringen og hos arbeideren): samme beregning som
  // arbeiderens vindu (`useManuellReiseWeb`), med ARBEIDERENS oppmøteperioder (`sedelFor`).
  // Ut = oppmøtested → byggeplass før jobben, Retur = byggeplass → oppmøtested etter. Feltene står
  // og kan rettes; sporet (oppmøtested, kjøretid, regel) lagres med reisen.
  const reise = useManuellReiseWeb({
    organizationId: type === "reise" ? jobb.orgId : "",
    dato: datoTekst(jobb.dato),
    projectId: jobb.projectId,
    byggeplassId: jobb.byggeplassId,
    dagsrader: jobb.dagsrader ?? [],
    resolverLonnsartId: valgt || null,
    valg: { type: retning === "ut" ? "tur" : "retur" },
    startTid: fra || null,
    sluttTid: til || null,
    jobbTid: jobb.jobbTid ?? null,
    sedelFor: type === "reise" ? { sheetId: jobb.sheetId, projectId: jobb.projectId } : null,
  });
  const forslag = type === "reise" ? reise.resultat : null;
  const visFra = fra || forslag?.fraTid || "";
  const visTil = til || forslag?.tilTid || "";
  const spor = forslag?.spor && forslag.spor.erReise ? forslag.spor : null;

  const antall = Number(tall.replace(",", "."));
  const fraMin = tilMin(visFra);
  const tilMinutt = tilMin(visTil);
  const reiseTimer = fraMin !== null && tilMinutt !== null && tilMinutt > fraMin ? (tilMinutt - fraMin) / 60 : null;
  const kanLagre =
    !!valgtId && !lagrer && (type === "reise" ? reiseTimer !== null && !!jobb.aktivitetId : tall.trim() !== "" && Number.isFinite(antall) && antall > 0);

  const sted = { byggeplassId: jobb.byggeplassId, externalCostObjectId: jobb.externalCostObjectId, kortId: jobb.kortId };
  function lagre() {
    setFeil(null);
    if (type === "tillegg") nyttTillegg.mutate({ sheetId: jobb.sheetId, projectId: jobb.projectId, tilleggId: valgtId, antall, ...sted, sheetTimerId: jobb.sheetTimerId });
    if (type === "utlegg") nyttUtlegg.mutate({ sheetId: jobb.sheetId, projectId: jobb.projectId, expenseCategoryId: valgtId, belop: antall, ...sted, sheetTimerId: jobb.sheetTimerId });
    if (type === "maskin") nyMaskin.mutate({ sheetId: jobb.sheetId, projectId: jobb.projectId, vehicleId: valgtId, timer: antall, ...sted, sheetTimerId: jobb.sheetTimerId });
    if (type === "vare") {
      nyVare.mutate({
        projectId: jobb.projectId, dato: datoTekst(jobb.dato), vareId: valgtId, antall, dagsseddelId: jobb.sheetId,
        sheetTimerId: jobb.sheetTimerId, ...sted,
      });
    }
    if (type === "reise" && reiseTimer !== null && jobb.aktivitetId) {
      nyReise.mutate({
        sheetId: jobb.sheetId, projectId: jobb.projectId, lonnsartId: valgtId, aktivitetId: jobb.aktivitetId,
        timer: reiseTimer, fraTid: visFra, tilTid: visTil, erReise: true, reiseKilde: "manuell", reiseRetning: retning,
        ...(spor
          ? {
              reiseOppmotestedId: spor.reiseOppmotestedId,
              reiseKjoretidMin: spor.reiseKjoretidMin,
              reiseAvstandM: spor.reiseAvstandM,
              reiseRegel: spor.reiseRegel as unknown as Record<string, unknown>,
            }
          : {}),
        ...sted, reiseIKort: true,
      });
    }
  }

  const enhet = type === "utlegg" ? t("timer.attestering.leggTil.belop") : type === "maskin" ? t("timer.attestering.leggTil.timer") : t("timer.attestering.leggTil.antall");
  return (
    <div data-legg-til-skjema={type} className="mt-1 flex flex-col gap-1.5 rounded border border-gray-200 bg-gray-50 p-2">
      <div className="flex flex-wrap items-center gap-2">
        {type === "reise" && (
          <span className="inline-flex overflow-hidden rounded border border-gray-300">
            {(["ut", "retur"] as const).map((r) => (
              <button
                key={r}
                type="button"
                data-retning={r}
                onClick={() => {
                  setRetning(r);
                  setFra("");
                  setTil("");
                }}
                className={`px-2 py-1 text-sm ${retning === r ? "bg-sitedoc-primary text-white" : "bg-white text-gray-700"}`}
              >
                {t(`timer.reise.retning.${r}`)}
              </button>
            ))}
          </span>
        )}
        <select
          aria-label={t("timer.attestering.leggTil.velg")}
          value={valgtId}
          onChange={(e) => setValgt(e.target.value)}
          className={`${felt} min-w-40`}
        >
          <option value="">{t("timer.attestering.leggTil.velg")}</option>
          {valg.map((v) => (
            <option key={v.id} value={v.id}>{v.navn}</option>
          ))}
        </select>
        {type === "reise" ? (
          <>
            <input type="time" aria-label={t("timer.attestering.leggTil.fra")} value={visFra} onChange={(e) => setFra(e.target.value)} className={felt} />
            <span>–</span>
            <input type="time" aria-label={t("timer.attestering.leggTil.til")} value={visTil} onChange={(e) => setTil(e.target.value)} className={felt} />
          </>
        ) : (
          <input
            type="text"
            inputMode="decimal"
            aria-label={enhet}
            placeholder={enhet}
            value={tall}
            onChange={(e) => setTall(e.target.value)}
            className={`${felt} w-24 tabular-nums`}
          />
        )}
        <button
          type="button"
          onClick={lagre}
          disabled={!kanLagre}
          className="rounded bg-sitedoc-primary px-2.5 py-1 text-sm font-medium text-white disabled:opacity-40"
        >
          {t("timer.attestering.leggTil.leggTil")}
        </button>
        <button type="button" onClick={onLukk} className="rounded px-2 py-1 text-sm text-gray-600 hover:bg-gray-100">
          {t("handling.avbryt")}
        </button>
      </div>
      <p className="text-xs text-gray-500">
        {t("timer.attestering.leggTil.merknad", { navn: jobb.arbeiderNavn ?? t("timer.attestering.leggTil.arbeideren") })}
      </p>
      {katalogFeil && <p role="alert" data-katalog-feil="" className="text-xs text-red-600">{katalogFeil}</p>}
      {feil && <p className="text-xs text-red-600">{feil}</p>}
    </div>
  );
}

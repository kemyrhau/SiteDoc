"use client";

// T7-2c2 (2026-05-16): Modal for å splitte én pending rad til N nye rader.
// Bruker splittRad-mutation fra T7-2c1. Sum av split-rader må === original
// (server-side toleranse Math.abs(diff) < 0.001).

import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { formaterTimer } from "@/lib/tallformat";
import { Plus } from "lucide-react";
import { Button, Modal } from "@sitedoc/ui";
import { KnappMedForklaring } from "@/components/KnappMedForklaring";
import { trpc } from "@/lib/trpc";
import { RedigerTimerRad } from "./RedigerTimerRad";
import { RedigerTilleggRad } from "./RedigerTilleggRad";
import { RedigerMaskinRad } from "./RedigerMaskinRad";
import { FolgerMedSeksjon, beregnFolgerMed, delEtikett, harFolgerMed } from "./FolgerMedSeksjon";
import { hhmmTilMin, timerForSplittDeler, type DelOppFordeling } from "@sitedoc/shared";
import type {
  RedigerTimerRadData,
  RedigerTilleggRadData,
  RedigerMaskinRadData,
  ProsjektValg,
} from "./rediger-types";

// Original-rad-typer (matcher AttesteringDetalj_Edit.tsx) — beholdes inline
// her for å unngå en delt types-fil med innslag fra to PR-er.
type TimerRadOriginal = {
  id: string;
  lonnsartId: string;
  aktivitetId: string;
  externalCostObjectId: string | null;
  projectId: string;
  byggeplassId: string | null;
  fraTid: string | null;
  tilTid: string | null;
  timer: unknown;
  // RETUR 4 (1b) runde 8: delene får originalens beskrivelse forhåndsutfylt.
  beskrivelse?: string | null;
  // Funn 6: originalens pause trekkes fra på delen som bærer den. Uten verdi utledes den av
  // spennet minus timer.
  pauseMin?: number | null;
};
// RETUR 4 (1b), Kenneth 2026-11-28 «splitt rader mangler visning av beskrivelse»: hver del har
// sin beskrivelse, forhåndsutfylt med originalens og lagret pr. del.
type SplittTimerDel = RedigerTimerRadData & { beskrivelse: string };
type TilleggRadOriginal = {
  id: string;
  tilleggId: string;
  projectId: string;
  antall: unknown;
  kommentar: string | null;
};
type MaskinRadOriginal = {
  id: string;
  vehicleId: string;
  projectId: string;
  // T7-4d (2026-05-16): ECO på maskin-rad. Server tar imot externalCostObjectId
  // i splittRad maskin-gren (T7-4b).
  externalCostObjectId: string | null;
  byggeplassId: string | null;
  fraTid: string | null;
  tilTid: string | null;
  timer: unknown;
  mengde: unknown;
  enhet: string | null;
};

// eierModus (P2 arbeider-splitt, 2026-07): når true kaller modalen
// splittRadEier (arbeider splitter EGEN rad i draft/returned) i stedet for
// leder-splittRad (attestering). Udefinert/false = leder-modus som før →
// attestering-callsites er uberørt.
type Props =
  | {
      radType: "timer";
      original: TimerRadOriginal;
      /** Funn 6: dagens pausevindu (HH:MM) når det er kjent; ellers bærer første del pausen. */
      pauseVindu?: string | null;
      sheetId: string;
      /** Sedelens firma — katalogene i redigeringsradene hentes for dette firmaet. */
      organizationId: string;
      prosjekter: ProsjektValg[];
      tidsrundingMinutter: number | null;
      eierModus?: boolean;
      onLukk: () => void;
      onLagret: () => void;
    }
  | {
      radType: "tillegg";
      original: TilleggRadOriginal;
      sheetId: string;
      /** Sedelens firma — katalogene i redigeringsradene hentes for dette firmaet. */
      organizationId: string;
      prosjekter: ProsjektValg[];
      tidsrundingMinutter: number | null;
      eierModus?: boolean;
      onLukk: () => void;
      onLagret: () => void;
    }
  | {
      radType: "maskin";
      original: MaskinRadOriginal;
      sheetId: string;
      /** Sedelens firma — katalogene i redigeringsradene hentes for dette firmaet. */
      organizationId: string;
      prosjekter: ProsjektValg[];
      tidsrundingMinutter: number | null;
      eierModus?: boolean;
      onLukk: () => void;
      onLagret: () => void;
    };

function tilTall(v: unknown): number {
  if (v === null || v === undefined) return 0;
  if (typeof v === "number") return v;
  return Number(v);
}

function nyKey(): string {
  return `split-${Math.random().toString(36).slice(2, 11)}`;
}

export function SplittRadModal(props: Props) {
  const { t } = useTranslation();
  const utils = trpc.useUtils();

  // Original-sum som split-rader må matche
  const originalSum =
    props.radType === "tillegg"
      ? tilTall(props.original.antall)
      : tilTall(props.original.timer);

  // Initial state: én split-rad pre-fylt med original-verdier
  const [splitTimer, setSplitTimer] = useState<SplittTimerDel[]>(() => {
    if (props.radType !== "timer") return [];
    const o = props.original;
    return [
      {
        key: nyKey(),
        originalId: null,
        projectId: o.projectId,
        lonnsartId: o.lonnsartId,
        aktivitetId: o.aktivitetId,
        externalCostObjectId: o.externalCostObjectId,
        byggeplassId: o.byggeplassId,
        fraTid: o.fraTid,
        tilTid: o.tilTid,
        timer: tilTall(o.timer),
        beskrivelse: o.beskrivelse ?? "",
      },
    ];
  });
  const [splitTillegg, setSplitTillegg] = useState<RedigerTilleggRadData[]>(() => {
    if (props.radType !== "tillegg") return [];
    const o = props.original;
    return [
      {
        key: nyKey(),
        originalId: null,
        projectId: o.projectId,
        tilleggId: o.tilleggId,
        antall: tilTall(o.antall),
        kommentar: o.kommentar,
      },
    ];
  });
  const [splitMaskin, setSplitMaskin] = useState<RedigerMaskinRadData[]>(() => {
    if (props.radType !== "maskin") return [];
    const o = props.original;
    return [
      {
        key: nyKey(),
        originalId: null,
        projectId: o.projectId,
        externalCostObjectId: o.externalCostObjectId,
        vehicleId: o.vehicleId,
        byggeplassId: o.byggeplassId,
        fraTid: o.fraTid,
        tilTid: o.tilTid,
        timer: tilTall(o.timer),
        mengde: o.mengde === null || o.mengde === undefined ? null : tilTall(o.mengde),
        enhet: o.enhet,
      },
    ];
  });

  const [feil, setFeil] = useState<string | null>(null);
  // Runde 8: «Følger med» — bare arbeiderens «Del opp» av en timerad. Lederens splitt er urørt.
  const medFolgerMed = props.radType === "timer" && props.eierModus === true;
  const folgerMedQuery = trpc.timer.dagsseddel.delOppKoblet.useQuery(
    { radId: props.original.id },
    { enabled: medFolgerMed },
  );
  const folgerMedData = medFolgerMed ? folgerMedQuery.data : undefined;
  const [folgerMedValg, setFolgerMedValg] = useState<Partial<DelOppFordeling>>({});
  const [vareIkkeFlyttet, setVareIkkeFlyttet] = useState(false);
  const delOppDeler = useMemo(
    () => splitTimer.map((r) => ({ projectId: r.projectId, fraTid: r.fraTid, tilTid: r.tilTid, timer: r.timer })),
    [splitTimer],
  );
  const folgerMed = useMemo(
    () => (folgerMedData && harFolgerMed(folgerMedData) ? beregnFolgerMed(delOppDeler, folgerMedData, folgerMedValg) : null),
    [folgerMedData, delOppDeler, folgerMedValg],
  );
  // RETUR 2 (b), Kenneth 2026-11-28: avvisningsteksten gjaldt verdiene da Lagre ble trykket —
  // den forsvinner når arbeideren retter, i stedet for å bli stående til neste lagring.
  useEffect(() => {
    setFeil(null);
  }, [splitTimer, splitTillegg, splitMaskin, folgerMedValg]);

  // Running sum based on radType
  const splitSum = useMemo(() => {
    if (props.radType === "timer") return splitTimer.reduce((acc, r) => acc + r.timer, 0);
    if (props.radType === "tillegg") return splitTillegg.reduce((acc, r) => acc + r.antall, 0);
    return splitMaskin.reduce((acc, r) => acc + r.timer, 0);
  }, [props.radType, splitTimer, splitTillegg, splitMaskin]);

  const gjenstaar = originalSum - splitSum;
  const erBalansert = Math.abs(gjenstaar) < 0.001;
  const radTeller =
    props.radType === "timer"
      ? splitTimer.length
      : props.radType === "tillegg"
        ? splitTillegg.length
        : splitMaskin.length;

  // Lokal lagring av mutation result. eierModus velger arbeider-prosedyren
  // (splittRadEier) — identisk input/output som leder-splittRad. Nøyaktig én
  // useMutation kalles per render (eierModus endres ikke i modalens levetid).
  const splittProsedyre = props.eierModus
    ? trpc.timer.dagsseddel.splittRadEier
    : trpc.timer.dagsseddel.splittRad;
  const lagre = splittProsedyre.useMutation({
    onSuccess: (data: unknown) => {
      void utils.timer.dagsseddel.hentForAttestering.invalidate({ id: props.sheetId });
      void utils.timer.dagsseddel.hentTilAttesteringFirma.invalidate();
      // Runde 8: varene ligger i en egen database. Ble de ikke delt, blir vinduet stående med beskjeden.
      if (typeof data === "object" && data !== null && "vareIkkeFlyttet" in data && data.vareIkkeFlyttet === true) {
        setVareIkkeFlyttet(true);
        return;
      }
      props.onLagret();
    },
    onError: (e: { message: string }) => setFeil(e.message),
  });

  function leggTilRad() {
    if (props.radType === "timer") {
      setSplitTimer((rader) => {
        const sisteTilTid = rader[rader.length - 1]?.tilTid ?? null;
        const o = props.original;
        return [
          ...rader,
          {
            key: nyKey(),
            originalId: null,
            projectId: o.projectId,
            lonnsartId: o.lonnsartId,
            aktivitetId: o.aktivitetId,
            externalCostObjectId: o.externalCostObjectId,
            byggeplassId: o.byggeplassId,
            fraTid: sisteTilTid,
            tilTid: null,
            timer: Math.max(0, gjenstaar),
            beskrivelse: o.beskrivelse ?? "",
          },
        ];
      });
    } else if (props.radType === "tillegg") {
      setSplitTillegg((rader) => {
        const o = props.original;
        return [
          ...rader,
          {
            key: nyKey(),
            originalId: null,
            projectId: o.projectId,
            tilleggId: o.tilleggId,
            antall: Math.max(0, gjenstaar),
            kommentar: null,
          },
        ];
      });
    } else {
      setSplitMaskin((rader) => {
        const o = props.original;
        // Arv ECO fra original. Runde 7: «Del opp maskin» deler bare timer — ingen velger; serveren gir delene timeradens.
        const sisteEco =
          rader[rader.length - 1]?.externalCostObjectId ?? o.externalCostObjectId;
        return [
          ...rader,
          {
            key: nyKey(),
            originalId: null,
            projectId: o.projectId,
            externalCostObjectId: sisteEco,
            vehicleId: o.vehicleId,
            byggeplassId: o.byggeplassId,
            // § 8.22 punkt 1: maskin har ikke fra–til — ny del får ingen skjult forhåndsutfylling.
            fraTid: null,
            tilTid: null,
            timer: Math.max(0, gjenstaar),
            mengde: null,
            enhet: o.enhet,
          },
        ];
      });
    }
  }

  function slettRad(key: string) {
    if (props.radType === "timer") {
      setSplitTimer((rader) => rader.filter((r) => r.key !== key));
    } else if (props.radType === "tillegg") {
      setSplitTillegg((rader) => rader.filter((r) => r.key !== key));
    } else {
      setSplitMaskin((rader) => rader.filter((r) => r.key !== key));
    }
  }

  // Funn 6 (Kenneth 2026-11-30; orkestrator: «rettes for alle tre bruksstedene»): rettes Fra
  // eller Til, regnes alle deler med klokke på nytt — spennet minus originalens pause på delen
  // som bærer den (`timerForSplittDeler`, samme regel som serveren). Timer kan rettes for hånd.
  function oppdaterTimer(key: string, felt: Partial<SplittTimerDel>) {
    setSplitTimer((rader) => {
      const neste = rader.map((r) => (r.key === key ? { ...r, ...felt } : r));
      if (props.radType !== "timer" || !("fraTid" in felt || "tilTid" in felt)) return neste;
      const o = props.original;
      const spennMin = o.fraTid && o.tilTid ? hhmmTilMin(o.tilTid) - hhmmTilMin(o.fraTid) : 0;
      const pauseMin =
        o.pauseMin ?? Math.max(0, Math.round(spennMin - tilTall(o.timer) * 60));
      const timer = timerForSplittDeler(neste, pauseMin, props.pauseVindu ?? null);
      return neste.map((r, i) => (timer[i] === null ? r : { ...r, timer: timer[i]! }));
    });
  }
  function oppdaterTillegg(key: string, felt: Partial<RedigerTilleggRadData>) {
    setSplitTillegg((rader) => rader.map((r) => (r.key === key ? { ...r, ...felt } : r)));
  }
  function oppdaterMaskin(key: string, felt: Partial<RedigerMaskinRadData>) {
    setSplitMaskin((rader) => rader.map((r) => (r.key === key ? { ...r, ...felt } : r)));
  }

  const folgerMedFeil = folgerMed !== null && folgerMed.feil.length > 0;
  // Gate-funn 1: uten svar fra `delOppKoblet` ville Lagre sendt uten `fordeling`, og serveren
  // la da alt på del 1 uten å si fra. Lagre venter derfor på svaret, og en feil vises.
  const folgerMedVenter = medFolgerMed && folgerMedData === undefined;

  function handleLagre() {
    setFeil(null);
    if (radTeller < 2) {
      setFeil(t("timer.splitt.feil.minst2Rader"));
      return;
    }
    if (!erBalansert) {
      setFeil(t("timer.splitt.feil.sumIkkeMatch"));
      return;
    }
    if (folgerMedVenter) return;
    if (props.radType === "timer") {
      for (const r of splitTimer) {
        if (!r.projectId || !r.lonnsartId || !r.aktivitetId || r.timer <= 0) {
          setFeil(t("timer.rediger.feil.timerInkomplett"));
          return;
        }
      }
      if (folgerMed && folgerMed.feil.length > 0) return;
      lagre.mutate({
        radType: "timer",
        radId: props.original.id,
        nyeRader: splitTimer.map((r) => ({
          projectId: r.projectId,
          lonnsartId: r.lonnsartId,
          aktivitetId: r.aktivitetId,
          externalCostObjectId: r.externalCostObjectId,
          byggeplassId: r.byggeplassId,
          fraTid: r.fraTid,
          tilTid: r.tilTid,
          timer: r.timer,
          beskrivelse: r.beskrivelse.trim() || null,
        })),
        ...(folgerMed ? { fordeling: folgerMed.fordeling } : {}),
      });
    } else if (props.radType === "tillegg") {
      for (const r of splitTillegg) {
        if (!r.projectId || !r.tilleggId || r.antall <= 0) {
          setFeil(t("timer.rediger.feil.tilleggInkomplett"));
          return;
        }
      }
      lagre.mutate({
        radType: "tillegg",
        radId: props.original.id,
        nyeRader: splitTillegg.map((r) => ({
          projectId: r.projectId,
          tilleggId: r.tilleggId,
          antall: r.antall,
          kommentar: r.kommentar,
        })),
      });
    } else {
      for (const r of splitMaskin) {
        if (!r.projectId || !r.vehicleId || r.timer <= 0) {
          setFeil(t("timer.rediger.feil.maskinInkomplett"));
          return;
        }
      }
      lagre.mutate({
        radType: "maskin",
        radId: props.original.id,
        nyeRader: splitMaskin.map((r) => ({
          projectId: r.projectId,
          externalCostObjectId: r.externalCostObjectId,
          vehicleId: r.vehicleId,
          byggeplassId: r.byggeplassId,
          fraTid: r.fraTid,
          tilTid: r.tilTid,
          timer: r.timer,
          mengde: r.mengde,
          enhet: r.enhet,
        })),
      });
    }
  }

  // Indikator-fargekoding
  const indikatorKlasse = erBalansert
    ? "bg-green-50 border-green-200 text-green-900"
    : gjenstaar < 0
      ? "bg-red-50 border-red-200 text-red-900"
      : "bg-amber-50 border-amber-200 text-amber-900";

  const indikatorTekst = erBalansert
    ? t("timer.splitt.balansert")
    : gjenstaar < 0
      ? t("timer.splitt.foredelt", { antall: formaterTimer(Math.abs(gjenstaar)) })
      : t("timer.splitt.gjenstaar", { antall: formaterTimer(gjenstaar) });

  return (
    <Modal
      open={true}
      onClose={props.onLukk}
      title={t(`timer.splitt.tittel.${props.radType}`)}
      className="max-w-6xl"
    >
      <div className="space-y-4">
        {/* Original referanse */}
        <section className="rounded-lg border border-gray-300 bg-gray-100 p-3 text-sm">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-600">
            {t("timer.splitt.original")}
          </p>
          <OriginalRefVisning radType={props.radType} original={props.original} prosjekter={props.prosjekter} />
        </section>

        {/* Split-rader */}
        <section className="rounded-lg border border-gray-200 bg-white p-3">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-600">
            {t("timer.splitt.splitRader")} ({radTeller})
          </p>
          {/* T7-2f: overflow-x-auto sikrer at rader ikke klippes på smale skjermer
              selv etter modal-bredde-økning til max-w-6xl. */}
          <div className="space-y-2 overflow-x-auto">
            {props.radType === "timer" &&
              splitTimer.map((rad, i) => (
                <div key={rad.key}>
                  {/* RETUR 2 (b): delens navn, samme som i «Følger med». */}
                  {folgerMed && <p className="mb-1 text-xs font-medium text-gray-600">{delEtikett(t, i, rad)}</p>}
                  <RedigerTimerRad
                    organizationId={props.organizationId}
                    rad={rad}
                    prosjekter={props.prosjekter}
                    tidsrundingMinutter={props.tidsrundingMinutter}
                    onChange={(felt) => oppdaterTimer(rad.key, felt)}
                    onSlett={i === 0 ? () => {} : () => slettRad(rad.key)}
                  />
                  {/* RETUR 4 (1b): delens beskrivelse — forhåndsutfylt, rettes pr. del. */}
                  <input
                    type="text"
                    aria-label={`${t("timer.jobbSkjema.hvaGjorde")} — ${delEtikett(t, i, rad)}`}
                    placeholder={t("timer.jobbSkjema.hvaGjorde")}
                    value={rad.beskrivelse}
                    onChange={(e) => oppdaterTimer(rad.key, { beskrivelse: e.target.value })}
                    className="mt-1 w-full rounded border border-gray-300 px-2 py-1 text-xs"
                  />
                </div>
              ))}
            {props.radType === "tillegg" &&
              splitTillegg.map((rad, i) => (
                <RedigerTilleggRad
                  key={rad.key}
                  organizationId={props.organizationId}
                  rad={rad}
                  prosjekter={props.prosjekter}
                  onChange={(felt) => oppdaterTillegg(rad.key, felt)}
                  onSlett={i === 0 ? () => {} : () => slettRad(rad.key)}
                />
              ))}
            {props.radType === "maskin" &&
              splitMaskin.map((rad, i) => (
                <RedigerMaskinRad
                  utenUnderprosjekt
                  key={rad.key}
                  organizationId={props.organizationId}
                  rad={rad}
                  prosjekter={props.prosjekter}
                  onChange={(felt) => oppdaterMaskin(rad.key, felt)}
                  onSlett={i === 0 ? () => {} : () => slettRad(rad.key)}
                />
              ))}
          </div>
          <button
            type="button"
            onClick={leggTilRad}
            className="mt-3 inline-flex items-center gap-1 rounded border border-gray-300 px-2 py-1 text-xs text-gray-700 hover:bg-gray-50"
          >
            <Plus className="h-3 w-3" />
            {t("timer.splitt.leggTilRad")}
          </button>
        </section>

        {folgerMed && folgerMedData && (
          <FolgerMedSeksjon
            deler={delOppDeler}
            data={folgerMedData}
            fordeling={folgerMed.fordeling}
            feil={folgerMed.feil}
            valg={folgerMedValg}
            onEndre={setFolgerMedValg}
          />
        )}

        {/* Gjenstår-indikator */}
        <div className={`rounded-lg border p-3 text-sm font-medium ${indikatorKlasse}`}>
          {indikatorTekst}
        </div>

        {medFolgerMed && folgerMedQuery.isError && (
          <p className="flex flex-wrap items-center gap-2 text-sm text-red-600" role="alert">
            {t("timer.splitt.folgerMed.lastFeil")}
            <button type="button" className="font-medium underline" onClick={() => void folgerMedQuery.refetch()}>
              {t("handling.provIgjen")}
            </button>
          </p>
        )}
        {feil && <p className="text-sm text-red-600">{feil}</p>}
        {vareIkkeFlyttet && <p className="text-sm text-amber-700">{t("timer.splitt.folgerMed.vareIkkeFlyttet")}</p>}

        {/* Footer */}
        <div className="flex justify-end gap-3 border-t border-gray-200 pt-4">
          <Button variant="secondary" onClick={props.onLukk} disabled={lagre.isPending}>
            {t("handling.avbryt")}
          </Button>
          {vareIkkeFlyttet ? (
            <Button onClick={props.onLagret}>{t("handling.lukk")}</Button>
          ) : (
            <KnappMedForklaring
              sperret={(!erBalansert || radTeller < 2 || folgerMedFeil || folgerMedVenter) && !lagre.isPending}
              forklaring={
                folgerMedVenter
                  ? t(folgerMedQuery.isError ? "timer.splitt.folgerMed.lastFeil" : "timer.splitt.folgerMed.laster")
                  : folgerMedFeil
                    ? t("timer.splitt.folgerMed.sumFeilSperre")
                    : t("sperret.splittBalanse")
              }
            >
              <Button
                onClick={handleLagre}
                disabled={!erBalansert || radTeller < 2 || folgerMedFeil || folgerMedVenter || lagre.isPending}
              >
                {lagre.isPending ? t("handling.lagrer") : t("timer.splitt.lagre")}
              </Button>
            </KnappMedForklaring>
          )}
        </div>
      </div>
    </Modal>
  );
}

// ----- Original referanse-visning -----

function OriginalRefVisning({
  radType,
  original,
  prosjekter,
}: {
  radType: "timer" | "tillegg" | "maskin";
  original: TimerRadOriginal | TilleggRadOriginal | MaskinRadOriginal;
  prosjekter: ProsjektValg[];
}) {
  const { t } = useTranslation();
  const prosjektNavn =
    prosjekter.find((p) => p.id === original.projectId)?.name ?? original.projectId;

  if (radType === "timer") {
    const o = original as TimerRadOriginal;
    return (
      <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-gray-700">
        <div>
          <span className="text-gray-500">{t("timer.felt.prosjekt")}: </span>
          <span className="font-medium">{prosjektNavn}</span>
        </div>
        <div>
          <span className="text-gray-500">{t("timer.felt.antallTimer")}: </span>
          <span className="font-mono font-medium">{formaterTimer(tilTall(o.timer))}t</span>
        </div>
        {(o.fraTid || o.tilTid) && (
          <div className="col-span-2">
            <span className="text-gray-500">{t("timer.felt.startTid")}: </span>
            <span className="font-mono">{o.fraTid ?? "—"}</span>
            <span className="mx-1">→</span>
            <span className="font-mono">{o.tilTid ?? "—"}</span>
          </div>
        )}
      </div>
    );
  }
  if (radType === "tillegg") {
    const o = original as TilleggRadOriginal;
    return (
      <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-gray-700">
        <div>
          <span className="text-gray-500">{t("timer.felt.prosjekt")}: </span>
          <span className="font-medium">{prosjektNavn}</span>
        </div>
        <div>
          <span className="text-gray-500">{t("timer.felt.antall")}: </span>
          <span className="font-mono font-medium">{formaterTimer(tilTall(o.antall))}</span>
        </div>
        {o.kommentar && (
          <div className="col-span-2">
            <span className="text-gray-500">{t("timer.felt.kommentar")}: </span>
            <span>{o.kommentar}</span>
          </div>
        )}
      </div>
    );
  }
  // maskin
  const o = original as MaskinRadOriginal;
  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-gray-700">
      <div>
        <span className="text-gray-500">{t("timer.felt.prosjekt")}: </span>
        <span className="font-medium">{prosjektNavn}</span>
      </div>
      <div>
        <span className="text-gray-500">{t("timer.felt.antallTimer")}: </span>
        <span className="font-mono font-medium">{formaterTimer(tilTall(o.timer))}t</span>
      </div>
      {/* § 8.22 punkt 1: maskinens referanse viser ikke fra–til. */}
      {o.mengde !== null && o.mengde !== undefined && (
        <div className="col-span-2">
          <span className="text-gray-500">{t("timer.splitt.mengde")}: </span>
          <span className="font-mono">{formaterTimer(tilTall(o.mengde))}</span>
          {o.enhet && <span className="ml-1 text-gray-600">{o.enhet}</span>}
        </div>
      )}
    </div>
  );
}

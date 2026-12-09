import { useEffect, useMemo, useState } from "react";
import { View, Text, Pressable } from "react-native";
import { useTranslation } from "react-i18next";
import { AlertTriangle } from "lucide-react-native";
import { finnOverlappVarsel, radProsjektId } from "@sitedoc/shared";
import { hentDatabase } from "../../../db/database";
import { hentReiseKnappLokalt } from "../../../services/timerKatalog";
import { bruddTekst } from "../../../services/maskinJobbLokalt";
import { trpc } from "../../../lib/trpc";
import { hentWebUrl } from "../../../config/auth";
import { apnLenke } from "../../../lib/apnLenke";
import { erReiseRadVisning } from "../../../utils/reiseRad";
import { reiserUtenBeskrivelse } from "../../../utils/beskrivelseRegel";
import { formaterTimer } from "../../../lib/tallformat";
import { TimerRadModal } from "../TimerSeksjon";
import { SplittRadModal } from "../SplittRadModal";
import { ReiseKort, type ReiseKortLagring } from "../ReiseKort";
import { aapnesIReiseKort, erReiseMerket, lokalKantFlytt, merkeVedLagring, reiseKortStartFraRad } from "../reiseArbeidstid";
import { leggTilTimerRad, oppdaterTimerRad, fjernTimerRad, type RadKontekst } from "./radLagring";
import type { Sedel, TimerRad } from "../../../types/timer-detalj";

/**
 * ORDRE 36b (revidert plan § 2): reise hører til dagen, ikke kortene.
 * Seksjonen ligger under kortene og over sum/Send. Tillegg og utlegg føres
 * på prosjektkortet (spec tillegg-utlegg-prosjektkort § 3) — ikke her.
 *
 * Prosjekt: forslaget er prosjektet med flest arbeidstimer i dag (ellers
 * dagens prosjekt). Reise velger bare prosjekt; byggeplass/underprosjekt
 * vises i modalen kun når prosjektet har flere (K3).
 */
export function DagSeksjon({
  sheetId,
  sedel,
  timerRader,
  reiseLonnsartId,
  prosjektNavn,
  harEquipmentCache,
  redigerbar,
  onEndret,
  aapneReise = null,
}: {
  sheetId: string;
  sedel: Sedel;
  timerRader: TimerRad[];
  reiseLonnsartId: string | null;
  prosjektNavn: (projectId: string) => string;
  harEquipmentCache: boolean;
  redigerbar: boolean;
  onEndret: () => void;
  /** Runde 45: «Fyll inn «Hva gjorde du?»» på et kort med bare reise — åpner reisen med markøren i feltet. */
  aapneReise?: { radId: string; n: number } | null;
}) {
  const { t } = useTranslation();
  const enhet = t("timer.timerEnhet");
  const k: RadKontekst = { sheetId, organizationId: sedel.organizationId };
  const [reiseModal, setReiseModal] = useState<{ rad: TimerRad | null; fokus?: boolean } | null>(null);
  const [splitt, setSplitt] = useState<TimerRad | null>(null);
  // Reise under terskel (Kenneth 2026-12-08) + simulator steg 4: en lagret reise (reisetid eller
  // arbeidstid-reise) åpner reisevinduet med «Føres som» (`aapnesIReiseKort`).
  const [redigerReise, setRedigerReise] = useState<TimerRad | null>(null);

  // Ordre (6): «+ Reise» følger den delte resolveren — skjult ved 0 eller ≥2
  // kandidater uten eksplisitt valg. Ny rad får lønnsarten låst.
  const reiseKnapp = useMemo(
    () => hentReiseKnappLokalt(sedel.organizationId),
    [sedel.organizationId],
  );
  const reiseKnappLonnsartId =
    reiseKnapp.status === "valgt" || reiseKnapp.status === "automatisk"
      ? reiseKnapp.lonnsartId
      : null;
  // Firmaadmin-signal: hentSetting krever firma-admin (feiler for andre og
  // offline → ingen tekst). Spørres kun når knappen er skjult.
  const adminSetting = trpc.organisasjon.hentSetting.useQuery(
    { organizationId: sedel.organizationId },
    { enabled: redigerbar && reiseKnappLonnsartId == null, retry: false },
  );
  const visReiseHint =
    redigerbar && reiseKnappLonnsartId == null && !!adminSetting.data
      ? reiseKnapp.status === "flere"
        ? "flere"
        : "ingen"
      : null;

  const erReise = (r: TimerRad) => erReiseRadVisning(r.erReise, r.lonnsartId, reiseLonnsartId);
  // Reise under terskel (Kenneth 2026-12-08): arbeidstid-reisen står i reiselista med merket «Reise»,
  // men teller som arbeid (`erReise` over er urørt).
  const reiseRader = timerRader.filter((r) => erReiseMerket(r, erReise(r)));
  // Runde 45: reisene som bærer et korts «Hva gjorde du?» (kortet har bare reise) — påkrevd felt.
  const reiserUtenTekst = redigerbar
    ? reiserUtenBeskrivelse(timerRader.map((r) => ({ ...r, projectId: radProsjektId(r, sedel) })))
    : [];
  useEffect(() => {
    if (!aapneReise || !redigerbar) return;
    const rad = timerRader.find((r) => r.id === aapneReise.radId);
    if (rad) setReiseModal({ rad, fokus: true });
    // Hvert trykk (`n`) åpner på nytt; radlista endres ikke av å åpne.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aapneReise]);

  const forslagProsjekt = useMemo(() => {
    const sum = new Map<string, number>();
    for (const r of timerRader) {
      if (erReiseRadVisning(r.erReise, r.lonnsartId, reiseLonnsartId)) continue;
      const pid = r.projectId ?? sedel.projectId;
      sum.set(pid, (sum.get(pid) ?? 0) + (r.timer ?? 0));
    }
    let best = sedel.projectId;
    let bestTimer = -1;
    for (const [pid, timer] of sum) {
      if (timer > bestTimer) {
        best = pid;
        bestTimer = timer;
      }
    }
    return best;
  }, [timerRader, reiseLonnsartId, sedel.projectId]);

  // Kenneth-vedtak 2026-11-15 (17): overlappende rader vises med varsel i
  // kortet — ingen toast, ingen stille dropp.
  const overlapp = useMemo(() => finnOverlappVarsel(timerRader), [timerRader]);

  const db = () => hentDatabase()!;

  /**
   * Lagrer reisen fra reisevinduet. Arbeidstid (Kenneth 2026-12-08): «Reisen starter kl. 07:00:
   * 07:00–07:04, arbeid 07:04–15:00. Sum 7,5 t, alt inne i rammen» — jobbens kant flyttes lokalt
   * (som web/server `finnKantFlytt`), og reisen legges på jobbens kort. Redigering = gammel rad
   * slettes og ny skrives (samme vei som ny reise).
   */
  function lagreReise(l: ReiseKortLagring, gammel: TimerRad | null) {
    // FASIT Q2 (Kenneth 2026-12-08): også reisetid som står inne i jobben (07:00–07:04 etter bytte)
    // flytter jobbens kant — «jobben står på 07:04».
    const kant =
      l.kantRetning != null
        ? lokalKantFlytt({
            reise: { fraTid: l.fraTid, tilTid: l.tilTid },
            retning: l.kantRetning,
            rader: timerRader
              .filter((r) => !r.utenProsjekt)
              .map((r) => ({
                id: r.id,
                fraTid: r.fraTid,
                tilTid: r.tilTid,
                erReise: erReise(r),
                arbeidReiseRetning: r.arbeidReiseRetning ?? null,
                kortId: r.kortId ?? null,
                attestertStatus: r.attestertStatus ?? null,
                timer: r.timer,
              })),
            utenRadId: gammel?.id ?? null,
          })
        : null;
    if (kant) {
      const jobb = timerRader.find((r) => r.id === kant.flytt.radId);
      if (jobb) {
        oppdaterTimerRad(db(), k, jobb.id, {
          projectId: jobb.projectId,
          byggeplassId: jobb.byggeplassId,
          lonnsartId: jobb.lonnsartId,
          aktivitetId: jobb.aktivitetId,
          timer: kant.flytt.radTimer ?? jobb.timer,
          externalCostObjectId: jobb.externalCostObjectId,
          fraTid: kant.flytt.kant === "start" ? kant.flytt.tid : jobb.fraTid,
          tilTid: kant.flytt.kant === "slutt" ? kant.flytt.tid : jobb.tilTid,
          beskrivelse: jobb.beskrivelse,
          pauseMin: jobb.pauseMin ?? 0,
        });
      }
    }
    if (gammel) fjernTimerRad(db(), k, gammel.id);
    leggTilTimerRad(
      db(),
      k,
      {
        projectId: l.projectId,
        byggeplassId: l.byggeplassId,
        lonnsartId: l.lonnsartId,
        aktivitetId: l.aktivitetId,
        timer: l.timer,
        externalCostObjectId: l.externalCostObjectId,
        fraTid: l.fraTid,
        tilTid: l.tilTid,
        beskrivelse: gammel?.beskrivelse ?? null,
        pauseMin: 0,
        kortId: kant?.kortId ?? gammel?.kortId ?? null,
      },
      [],
      l.reiseSpor,
      // RETUR 2 steg 2: bytte Reisetid → Arbeidstid bærer merket fra den lagrede reisens retning.
      merkeVedLagring(l, gammel ? { ...gammel, erReise: erReise(gammel) } : null),
    );
    setReiseModal(null);
    setRedigerReise(null);
    onEndret();
  }

  return (
    <View className="mt-4">
      <Text className="mb-2 px-4 text-sm font-semibold uppercase tracking-wide text-gray-700">
        {t("timer.dagsoversikt.dagen")}
      </Text>
      {overlapp && (
        <View className="mx-4 mb-2 flex-row items-start gap-2 rounded-lg bg-amber-50 px-3 py-2">
          <AlertTriangle size={16} color="#b45309" />
          <Text className="flex-1 text-sm text-amber-800">
            {t("timer.feil.overlapp", { ...overlapp })}
          </Text>
        </View>
      )}

      {/* Reise */}
      <View className="mx-4 rounded-lg border border-gray-200 bg-white">
        {reiseRader.map((r) => (
          <Pressable
            key={r.id}
            disabled={!redigerbar}
            onPress={() => (aapnesIReiseKort({ ...r, erReise: erReise(r) }) ? setRedigerReise(r) : setReiseModal({ rad: r }))}
            className="min-h-[44px] flex-row items-center gap-3 border-b border-gray-100 px-4 py-2 active:bg-gray-50"
          >
            <Text className="w-16 text-sm text-gray-500">
              {t("timer.prosjektkort.kolonne.reise")}
            </Text>
            <Text className="text-sm text-gray-900">
              {formaterTimer(r.timer ?? 0)} {enhet}
            </Text>
            <Text className="flex-1 text-right text-sm text-gray-500" numberOfLines={1}>
              {prosjektNavn(r.projectId ?? sedel.projectId)}
            </Text>
          </Pressable>
        ))}
        {redigerbar && reiseKnappLonnsartId != null && (
          <Pressable
            onPress={() => setReiseModal({ rad: null })}
            className="min-h-[44px] justify-center px-4 active:bg-gray-50"
          >
            <Text className="text-sm font-medium text-gray-700">
              + {t("timer.prosjektkort.kolonne.reise")}
            </Text>
          </Pressable>
        )}
        {visReiseHint && (
          <Pressable
            onPress={() =>
              void apnLenke(`${hentWebUrl()}/dashbord/firma/innstillinger#reise-regelsett`)
            }
            className="min-h-[44px] justify-center px-4 active:bg-gray-50"
          >
            <Text className="text-xs text-gray-500">
              {t(
                visReiseHint === "flere"
                  ? "timer.prosjektkort.reiseSkjultFlere"
                  : "timer.prosjektkort.reiseSkjultIngen",
              )}{" "}
              <Text className="text-sitedoc-primary">
                {t("timer.prosjektkort.reiseVelgLonnsart")}
              </Text>
            </Text>
          </Pressable>
        )}
      </View>

      {/* POST (13) L2 § 7 C: NY reise-rad → reise-kortet (Tur/Retur/overføring).
          Lagret reise åpnes i reisevinduet (`redigerReise`); overføring, attestert rad og
          «Hva gjorde du?»-fokus (runde 45) går til TimerRadModal. */}
      {reiseModal && !reiseModal.rad && (
        <ReiseKort
          organizationId={sedel.organizationId}
          userId={sedel.userId}
          dato={sedel.dato}
          projectId={forslagProsjekt}
          sedelByggeplassId={sedel.byggeplassId ?? null}
          aktivitetId={sedel.aktivitetId}
          dagsrader={timerRader.map((r) => ({ fraTid: r.fraTid, tilTid: r.tilTid, erReise: erReise(r), erOverforing: r.reiseKilde === "overforing" }))}
          resolverLonnsartId={reiseKnappLonnsartId}
          medOverforing
          skjulOverforingRetninger={timerRader.flatMap((r) =>
            r.reiseKilde === "overforing" && (r.reiseRetning === "ut" || r.reiseRetning === "retur")
              ? [r.reiseRetning]
              : [],
          )}
          onLagre={(l) => lagreReise(l, null)}
          onLukk={() => setReiseModal(null)}
        />
      )}

      {redigerReise && (
        <ReiseKort
          organizationId={sedel.organizationId}
          userId={sedel.userId}
          dato={sedel.dato}
          projectId={redigerReise.projectId ?? forslagProsjekt}
          sedelByggeplassId={sedel.byggeplassId ?? null}
          aktivitetId={redigerReise.aktivitetId ?? sedel.aktivitetId}
          dagsrader={timerRader
            .filter((r) => r.id !== redigerReise.id)
            .map((r) => ({ fraTid: r.fraTid, tilTid: r.tilTid, erReise: erReise(r), erOverforing: r.reiseKilde === "overforing" }))}
          resolverLonnsartId={reiseKnappLonnsartId}
          medOverforing={false}
          start={reiseKortStartFraRad({ ...redigerReise, erReise: erReise(redigerReise) })}
          handlinger={{
            onDelOpp: () => {
              setSplitt(redigerReise);
              setRedigerReise(null);
            },
            onSlett: () => {
              fjernTimerRad(db(), k, redigerReise.id);
              setRedigerReise(null);
              onEndret();
            },
          }}
          onLagre={(l) => lagreReise(l, redigerReise)}
          onLukk={() => setRedigerReise(null)}
        />
      )}

      {reiseModal?.rad && (
        <TimerRadModal
          sheetId={sheetId}
          organizationId={sedel.organizationId}
          defaultProjectId={forslagProsjekt}
          defaultEcoId={null}
          dato={sedel.dato}
          harEquipmentCache={harEquipmentCache}
          eksisterendeRader={reiseRader}
          alleTimerRader={timerRader}
          defaultAktivitetId={sedel.aktivitetId ?? null}
          eksisterendeRad={reiseModal.rad}
          tvungetValg={null}
          sedelByggeplassId={sedel.byggeplassId ?? null}
          reise={{ lonnsartId: reiseLonnsartId }}
          fokusBeskrivelse={reiseModal.fokus === true}
          reiseKreverTekst={reiserUtenTekst.some((r) => r.id === reiseModal.rad!.id)}
          handlinger={{
            onDelOpp: () => {
              setSplitt(reiseModal.rad);
              setReiseModal(null);
            },
            onSlett: () => {
              fjernTimerRad(db(), k, reiseModal.rad!.id);
              setReiseModal(null);
              onEndret();
            },
          }}
          onLagre={(
            projectId,
            byggeplassId,
            lonnsartId,
            aktivitetId,
            timer,
            externalCostObjectId,
            fraTid,
            tilTid,
            beskrivelse,
            pauseMin,
            maskin,
          ) => {
            const felt = {
              projectId,
              byggeplassId,
              lonnsartId,
              aktivitetId,
              timer,
              externalCostObjectId,
              fraTid,
              tilTid,
              beskrivelse,
              pauseMin,
            };
            if (reiseModal.rad) {
              // w9m (WM108): stoppet → modalen står med teksten, ingenting skrevet.
              const res = oppdaterTimerRad(db(), k, reiseModal.rad.id, felt, maskin);
              if (!res.ok && res.grunn === "maskinOverArbeid") return bruddTekst(t, db(), res.brudd);
            }
            setReiseModal(null);
            onEndret();
          }}
          onLukk={() => setReiseModal(null)}
        />
      )}

      {splitt && (
        <SplittRadModal
          radType="timer"
          original={splitt}
          organizationId={sedel.organizationId}
          onLagret={() => {
            setSplitt(null);
            onEndret();
          }}
          onLukk={() => setSplitt(null)}
        />
      )}
    </View>
  );
}

import { useState, useMemo } from "react";
import { View, Text, Pressable, ScrollView, ActivityIndicator } from "react-native";
import { Check, RotateCcw, AlertCircle, AlertTriangle } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { formaterMengde, formaterTimer } from "../../lib/tallformat";
import { useRouter } from "expo-router";
import { trpc } from "../../lib/trpc";
import { AttesteringRad } from "./AttesteringRad";
import { ReturnerModal } from "./ReturnerModal";
import { isoTidspunktTilHHMM, formatNorskDato } from "../../utils/dato";
import { prosjektVisningsnavn } from "../../utils/prosjektNavn";
import { attesteringBanner, kanAttestereDagen } from "../../utils/attesteringBanner";
import { attestertMerke } from "../../utils/attestertMerke";

type RadBase = {
  id: string;
  projectId: string;
  attestertStatus: string | null;
  // K3/B118: hvem som attesterte linja og når (hentForAttestering).
  attestertAvNavn?: string | null;
  attestertVed?: string | null;
};

type TimerRad = RadBase & {
  lonnsartId: string;
  aktivitetId: string;
  externalCostObjectId: string | null;
  timer: number | string;
  // V20 TILLEGG 2: radens matpause (bæreren > 0) — i payloaden (hentForAttestering
  // uten select). Vises skrivebeskyttet som undertekst på bæreren.
  pauseMin?: number | null;
};

type TilleggRad = RadBase & {
  tilleggId: string;
  antall: number | string;
  kommentar: string | null;
};

type MaskinRad = RadBase & {
  vehicleId: string;
  timer: number | string;
  mengde: number | string | null;
  enhet: string | null;
};

function tilTall(v: number | string | null | undefined): number {
  if (v === null || v === undefined) return 0;
  if (typeof v === "number") return v;
  return Number(v);
}

/**
 * Mobil-versjon av webs AttesteringDetalj. Firma-kontekst (ingen
 * prosjektKontekst-prop) — leder/firma-admin attesterer alle pending-
 * rader på sedelen. B118: dagen attesteres samlet («Attester dagen» →
 * `attesterDager`); ingen avkrysning pr. linje. Container-banner, returner. Ingen edit-modus eller ECO-flytting (web-only).
 */
export function AttesteringDetaljMobil({
  sheetId,
  tilbakeRute,
}: {
  sheetId: string;
  tilbakeRute: string;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const utils = trpc.useUtils();

  const [returnerVises, setReturnerVises] = useState(false);
  const [feil, setFeil] = useState<string | null>(null);

  const { data: sheet, isLoading } =
    trpc.timer.dagsseddel.hentForAttestering.useQuery(
      { id: sheetId },
      { retry: false },
    );

  // B118 (Kenneth 2026-12-06 «vi må attestere pr dag»): serveren tar alle ventende linjer
  // attestanten har rett til på dagen — samme vei som web.
  const attesterDager = trpc.timer.dagsseddel.attesterDager.useMutation({
    onSuccess: () => {
      void utils.timer.dagsseddel.hentForAttestering.invalidate({ id: sheetId });
      void utils.timer.dagsseddel.hentTilAttesteringFirma.invalidate();
      router.replace(tilbakeRute);
    },
    onError: (e: { message: string }) => setFeil(e.message),
  });

  const timerRader = (sheet?.timer ?? []) as unknown as TimerRad[];
  const tilleggRader = (sheet?.tillegg ?? []) as unknown as TilleggRad[];
  const maskinRader = (sheet?.maskiner ?? []) as unknown as MaskinRad[];
  // w7 (B15): egen sedel — kan leses, ikke attesteres/returneres (serveren avviser uansett).
  const egneTimer = sheet?.egneTimer === true;
  const counters = useMemo(() => {
    const alle = [...timerRader, ...tilleggRader, ...maskinRader];
    const total = alle.length;
    const attestert = alle.filter((r) => r.attestertStatus === "attestert").length;
    const returnert = alle.filter((r) => r.attestertStatus === "returnert").length;
    return { total, attestert, returnert, pending: total - attestert - returnert };
  }, [timerRader, tilleggRader, maskinRader]);

  // B118 leveranse 2: lønnsansvarlig attesterer også en «Klar for lønn»-dag (to trinn).
  const kanHandle = kanAttestereDagen(sheet?.status, counters, { egneTimer, lonnsansvarlig: sheet?.lonnsansvarlig === true });
  // R33-L del B: retur gjelder hele dagen og avhenger ikke av avkryssingen — serveren krever
  // minst én ventende linje (og attestrett på minst én av dem).
  const kanReturnere = sheet?.status === "sent" && counters.pending > 0;
  const banner = attesteringBanner(sheet?.status, counters);
  const totaltimer = timerRader.reduce((acc, r) => acc + tilTall(r.timer), 0);

  function handleAttester() {
    setFeil(null);
    attesterDager.mutate({ sheetIds: [sheetId] });
  }

  if (isLoading) {
    return (
      <View className="flex-1 items-center justify-center bg-white">
        <ActivityIndicator size="large" color="#1e40af" />
      </View>
    );
  }

  if (!sheet) {
    return (
      <View className="flex-1 items-center justify-center bg-white p-6">
        <Text className="text-sm text-red-600">
          {t("timer.detalj.ikkeFunnet")}
        </Text>
      </View>
    );
  }

  return (
    <View className="flex-1 bg-gray-50">
      <ScrollView className="flex-1" contentContainerClassName="pb-32">
        {/* Header-info */}
        <View className="border-b border-gray-200 bg-white px-4 py-3">
          <Text className="text-lg font-semibold text-gray-900">
            {formatNorskDato(sheet.dato as unknown as string)}
          </Text>
          <Text className="mt-0.5 text-sm text-gray-600">
            {prosjektVisningsnavn(sheet.prosjekt, t("timer.detalj.ukjentProsjekt"))}
          </Text>
          {sheet.ansatt && (
            <Text className="mt-0.5 text-sm text-gray-600">
              {t("timer.attestering.kol.ansatt")}:{" "}
              <Text className="font-medium text-gray-900">
                {sheet.ansatt.name ?? sheet.ansatt.email}
              </Text>
              {sheet.ansatt.ansattnummer ? (
                <Text className="text-xs text-gray-500">
                  {"  #"}
                  {sheet.ansatt.ansattnummer}
                </Text>
              ) : null}
            </Text>
          )}
        </View>

        {/* T.11: leder-synlighet — maskinarbeid uten gyldig maskinførerbevis.
            Informativt, ikke blokkerende. */}
        {maskinRader.length > 0 && sheet.manglerMaskinforerbevis && (
          <View className="mx-4 mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3">
            <View className="flex-row items-center gap-2">
              <AlertTriangle size={16} color="#b45309" />
              <Text className="flex-1 text-sm text-amber-800">
                {t("timer.maskinforerbevis.leder")}
              </Text>
            </View>
          </View>
        )}

        {/* Container-status-banner — R33-L: returnert dag sier «til retting» (`attesteringBanner`). */}
        {counters.total > 0 && (
          <View
            className={`mx-4 mt-4 rounded-lg border p-3 ${
              banner.tone === "gronn"
                ? "border-green-200 bg-green-50"
                : banner.tone === "gul"
                  ? "border-amber-200 bg-amber-50"
                  : "border-gray-200 bg-gray-50"
            }`}
          >
            <Text
              className={`text-sm ${
                banner.tone === "gronn" ? "text-green-900" : banner.tone === "gul" ? "text-amber-900" : "text-gray-700"
              }`}
            >
              {t(banner.nokkel, banner.verdier)}
            </Text>
          </View>
        )}

        {/* Sedel-detaljer read-only */}
        <View className="mx-4 mt-4 rounded-lg border border-gray-200 bg-white p-4">
          <Text className="mb-2 text-sm font-semibold text-gray-900">
            {t("timer.detalj.detaljer")}
          </Text>
          <View className="flex-row gap-3">
            <Felt
              label={t("timer.felt.startTid")}
              verdi={isoTidspunktTilHHMM(sheet.startAt as string | null) || "—"}
            />
            <Felt
              label={t("timer.felt.sluttTid")}
              verdi={isoTidspunktTilHHMM(sheet.endAt as string | null) || "—"}
            />
            <Felt label={t("timer.felt.pauseMin")} verdi={`${sheet.pauseMin} min`} />
          </View>
          {sheet.aktivitet && (
            <Text className="mt-3 text-xs text-gray-500">
              {t("timer.felt.aktivitet")}: {sheet.aktivitet.navn}
            </Text>
          )}
          {sheet.beskrivelse && (
            <Text className="mt-1 text-xs text-gray-500">
              {sheet.beskrivelse}
            </Text>
          )}
        </View>

        {/* Slice 4b-2: kontroll-badges — system-bestemt slutt-tid + arbeidstid
            over terskel (inkl. reise). Varsel, ikke blokkering. */}
        {sheet.sluttTidKilde === "system" && (
          <View className="mx-4 mt-3 flex-row items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2">
            <AlertTriangle size={14} color="#b45309" />
            <Text className="flex-1 text-xs text-amber-900">
              {t("timer.attestering.systemSluttBadge")}
            </Text>
          </View>
        )}
        {totaltimer > (sheet.arbeidstidVarselTimer ?? 13) && (
          <View className="mx-4 mt-3 flex-row items-center gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2">
            <AlertTriangle size={14} color="#b91c1c" />
            <Text className="flex-1 text-xs text-red-900">
              {t("timer.attestering.arbeidstidVarsel", {
                timer: formaterTimer(totaltimer),
                terskel: sheet.arbeidstidVarselTimer ?? 13,
              })}
            </Text>
          </View>
        )}

        {/* Timer-rader */}
        <Seksjon
          tittel={t("timer.detalj.timerRader")}
          undertittel={`${formaterTimer(totaltimer)} ${t("timer.timerEnhet")}`}
          tom={timerRader.length === 0}
        >
          {timerRader.map((rad) => (
            <AttesteringRad
              key={rad.id}
              status={rad.attestertStatus}
              merke={attestertMerke(rad, t)}
              hovedtekst={`${formaterTimer(tilTall(rad.timer))} ${t("timer.timerEnhet")}`}
              // V20 TILLEGG 2: bæreren viser matpausen skrivebeskyttet (parité med web).
              undertekst={
                rad.pauseMin && rad.pauseMin > 0
                  ? t("timer.matpause.trukket", { min: rad.pauseMin })
                  : null
              }
            />
          ))}
        </Seksjon>

        {/* Tillegg-rader */}
        <Seksjon
          tittel={t("timer.detalj.tilleggRader")}
          tom={tilleggRader.length === 0}
        >
          {tilleggRader.map((rad) => (
            <AttesteringRad
              key={rad.id}
              status={rad.attestertStatus}
              merke={attestertMerke(rad, t)}
              hovedtekst={formaterMengde(tilTall(rad.antall))}
              undertekst={rad.kommentar ?? null}
            />
          ))}
        </Seksjon>

        {/* Maskin-rader */}
        <Seksjon
          tittel={t("timer.detalj.maskinRader")}
          tom={maskinRader.length === 0}
        >
          {maskinRader.map((rad) => (
            <AttesteringRad
              key={rad.id}
              status={rad.attestertStatus}
              merke={attestertMerke(rad, t)}
              hovedtekst={`${formaterTimer(tilTall(rad.timer))} ${t("timer.timerEnhet")}`}
              undertekst={
                rad.mengde !== null
                  ? `${tilTall(rad.mengde)} ${rad.enhet ?? ""}`
                  : null
              }
            />
          ))}
        </Seksjon>

        {feil && (
          <View className="mx-4 mt-4 rounded-lg border border-red-200 bg-red-50 p-3">
            <View className="flex-row items-center gap-2">
              <AlertCircle size={16} color="#b91c1c" />
              <Text className="flex-1 text-sm text-red-700">{feil}</Text>
            </View>
          </View>
        )}
      </ScrollView>

      {/* Bunn-action-bar — w7 (B15): på egen sedel står forklaringen i stedet for knappene. */}
      {egneTimer ? (
        <View className="border-t border-gray-200 bg-white p-4">
          <Text className="text-center text-sm font-medium text-gray-900">{t("timer.attestering.egneTimer.merke")}</Text>
          <Text className="mt-1 text-center text-xs text-gray-600">{t("timer.attestering.egneTimer.forklaring")}</Text>
        </View>
      ) : (
      <View className="border-t border-gray-200 bg-white p-4">
        <View className="flex-row gap-2">
          <Pressable
            onPress={() => setReturnerVises(true)}
            disabled={!kanReturnere}
            className="flex-1 flex-row items-center justify-center gap-2 rounded-lg border border-red-300 bg-white py-3 active:bg-red-50 disabled:opacity-40"
            style={!kanReturnere ? { opacity: 0.4 } : undefined}
          >
            <RotateCcw size={16} color="#dc2626" />
            <Text className="text-base font-medium text-red-600">
              {t("timer.attestering.returnerDag")}
            </Text>
          </Pressable>
          <Pressable
            onPress={handleAttester}
            disabled={!kanHandle || attesterDager.isPending}
            className="flex-1 flex-row items-center justify-center gap-2 rounded-lg bg-green-600 py-3 active:bg-green-700 disabled:opacity-40"
            style={
              !kanHandle || attesterDager.isPending ? { opacity: 0.4 } : undefined
            }
          >
            <Check size={16} color="#ffffff" />
            <Text className="text-base font-semibold text-white">
              {attesterDager.isPending
                ? t("handling.lagrer")
                : t("timer.attestering.tabell.attesterDagen")}
            </Text>
          </Pressable>
        </View>
      </View>
      )}

      {returnerVises && (
        <ReturnerModal
          sheetId={sheetId}
          onLukket={() => {
            setReturnerVises(false);
            router.replace(tilbakeRute);
          }}
          onLukk={() => setReturnerVises(false)}
        />
      )}
    </View>
  );
}

function Felt({ label, verdi }: { label: string; verdi: string }) {
  return (
    <View className="flex-1">
      <Text className="text-xs text-gray-500">{label}</Text>
      <Text className="text-base text-gray-900">{verdi}</Text>
    </View>
  );
}

function Seksjon({
  tittel,
  undertittel,
  tom,
  children,
}: {
  tittel: string;
  undertittel?: string;
  tom: boolean;
  children: React.ReactNode;
}) {
  if (tom) return null;
  return (
    <View className="mt-4">
      <View className="border-b border-gray-200 bg-white px-4 py-2">
        <Text className="text-sm font-semibold uppercase tracking-wide text-gray-700">
          {tittel}
          {undertittel && (
            <Text className="text-xs font-normal text-gray-500"> · {undertittel}</Text>
          )}
        </Text>
      </View>
      {children}
    </View>
  );
}

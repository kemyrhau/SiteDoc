import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { erLinjeStengt, lesKorrigertAv } from "../../../utils/radStatus";

/**
 * M2 (Kenneth 2026-12-02 «Vi mangler dette på telefon»; MP18): linjas merker på telefonen, som PC-ens
 * prosjektkort — «Returnert», «Attestert» og «Korrigert av {navn}». Leses fra siste synk (lokale
 * kolonner), så merkene står også uten nett. Ingen status (eldre server, ny linje) → ingenting.
 */
export function LinjeMerke({
  attestertStatus,
  korrigertAv,
}: {
  attestertStatus?: string | null;
  korrigertAv?: string | null;
}) {
  const { t } = useTranslation();
  const korrigert = lesKorrigertAv(korrigertAv);
  const status =
    attestertStatus === "returnert"
      ? { tekst: t("timer.prosjektkort.status.returnert"), klasse: "text-amber-700" }
      : erLinjeStengt(attestertStatus)
        ? { tekst: t("timer.prosjektkort.status.attestert"), klasse: "text-green-700" }
        : null;
  if (!status && !korrigert) return null;
  return (
    <View className="flex-row flex-wrap gap-x-2" testID="linje-merke">
      {status && <Text className={`text-xs font-medium ${status.klasse}`}>{status.tekst}</Text>}
      {korrigert && (
        <Text className="text-xs text-gray-500">
          {korrigert.navn ? t("timer.korrigert.av", { navn: korrigert.navn }) : t("timer.korrigert.avUkjent")}
        </Text>
      )}
    </View>
  );
}

/**
 * B120 A: lesevinduets melding — serverens tekst (`timer.feil.linjeAttestert`) øverst i vinduet.
 */
export function LesemodusMelding() {
  const { t } = useTranslation();
  return (
    <View className="rounded-lg bg-amber-50 px-3 py-2" testID="lesemodus-melding">
      <Text className="text-sm text-amber-800">{t("timer.feil.linjeAttestert")}</Text>
    </View>
  );
}

/** Grå felt i lesevinduet; trykk når ikke feltene (lesing og rulling virker). */
export const LESEMODUS_STIL = { opacity: 0.55 } as const;

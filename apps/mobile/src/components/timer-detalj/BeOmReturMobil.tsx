/**
 * R33-B (Kenneth 2026-12-03 «2 ett steg · 3 valgfri tekst · 4 … felter som er skjult når de ikke
 * er relevante»): arbeiderens [Be om retur] på en attestert/godkjent dag. Leser dagens tilstand
 * selv fra den lokale databasen (`lesReturVisning`) og tegnes på nytt når køen sendes eller
 * pullen har kjørt. Knappen skrives lokalt med én gang (uten nett) og sendes av køen.
 */
import { useMemo, useState } from "react";
import { Modal, Pressable, Text, TextInput, View } from "react-native";
import { TastaturScrollView } from "./TastaturScrollView";
import { useTranslation } from "react-i18next";
import { AlertTriangle, Undo2, X } from "lucide-react-native";
import { useTimerSync } from "../../providers/TimerSyncProvider";
import {
  lesReturVisning,
  lukkReturForesporselFeil,
  registrerBeOmRetur,
  useReturForesporselVersjon,
} from "../../services/returForesporsel";
import { formatTidspunkt } from "../../utils/dato";

interface Props {
  sheetId: string;
  userId: string;
  /** Statusen dagen har nå — tvinger ny lesing når skjermen ser en ny status. */
  status: string;
}

export function BeOmReturMobil({ sheetId, userId, status }: Props) {
  const { t } = useTranslation();
  const { triggerSync, sistSynkronisert } = useTimerSync();
  const versjon = useReturForesporselVersjon();
  const [aapen, setAapen] = useState(false);
  const [kommentar, setKommentar] = useState("");
  const v = useMemo(
    () => lesReturVisning(sheetId),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sheetId, status, versjon, sistSynkronisert],
  );

  const send = () => {
    registrerBeOmRetur({ userId, sheetId, kommentar });
    setAapen(false);
    setKommentar("");
    void triggerSync();
  };

  return (
    <>
      {v.feil && (
        <View
          testID="retur-avvist"
          className="flex-row items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3"
        >
          <AlertTriangle size={16} color="#b91c1c" />
          <Text className="flex-1 text-sm text-red-900">
            {t("timer.returForesporsel.avvist", { feil: v.feil })}
          </Text>
          <Pressable
            onPress={() => lukkReturForesporselFeil(sheetId)}
            accessibilityLabel={t("handling.lukk")}
            hitSlop={8}
          >
            <X size={16} color="#7f1d1d" />
          </Pressable>
        </View>
      )}
      {v.venterNett ? (
        <Text testID="retur-forespurt" className="text-sm font-medium text-amber-800">
          {t("timer.returForesporsel.venterNett")}
        </Text>
      ) : v.forespurtVed ? (
        <Text testID="retur-forespurt" className="text-sm font-medium text-amber-800">
          {t("timer.returForesporsel.sendt", { tid: formatTidspunkt(v.forespurtVed) })}
        </Text>
      ) : null}
      {v.knapp && (
        <Pressable
          testID="be-om-retur"
          onPress={() => setAapen(true)}
          accessibilityHint={t("timer.returForesporsel.knappTittel")}
          className="flex-row items-center justify-center gap-2 rounded-lg border border-blue-300 bg-white py-3 active:bg-blue-50"
        >
          <Undo2 size={16} color="#1e40af" />
          <Text className="text-base font-medium text-sitedoc-primary">
            {t("timer.returForesporsel.knapp")}
          </Text>
        </Pressable>
      )}
      <Modal visible={aapen} transparent animationType="fade" onRequestClose={() => setAapen(false)}>
        <TastaturScrollView
          className="flex-1 bg-black/40"
          contentContainerStyle={{ flexGrow: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 32 }}
        >
          <View className="w-full max-w-sm rounded-2xl bg-white p-5">
            <Text className="mb-2 text-base font-semibold text-gray-900">
              {t("timer.returForesporsel.dialogTittel")}
            </Text>
            <Text className="mb-4 text-sm text-gray-600">{t("timer.returForesporsel.dialogTekst")}</Text>
            <Text className="mb-1 text-sm font-medium text-gray-700">
              {t("timer.returForesporsel.kommentarEtikett")}
            </Text>
            <TextInput
              value={kommentar}
              onChangeText={setKommentar}
              placeholder={t("timer.returForesporsel.kommentarPlassholder")}
              maxLength={1000}
              multiline
              className="mb-5 min-h-[72px] rounded-lg border border-gray-300 px-3 py-2 text-base text-gray-900"
            />
            <View className="flex-row justify-end gap-2">
              <Pressable onPress={() => setAapen(false)} className="rounded-lg px-4 py-2.5 active:bg-gray-100">
                <Text className="text-base font-medium text-gray-700">{t("handling.avbryt")}</Text>
              </Pressable>
              <Pressable
                testID="send-foresporsel"
                onPress={send}
                className="rounded-lg bg-blue-600 px-4 py-2.5 active:bg-blue-700"
              >
                <Text className="text-base font-semibold text-white">{t("timer.returForesporsel.send")}</Text>
              </Pressable>
            </View>
          </View>
        </TastaturScrollView>
      </Modal>
    </>
  );
}

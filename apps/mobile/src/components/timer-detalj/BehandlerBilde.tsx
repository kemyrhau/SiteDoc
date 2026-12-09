import { ActivityIndicator, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

/** o13 pkt. 4: vises fra trykk på kamera/galleri til miniatyren ligger i lista (se bildeLaas.ts). */
export function BehandlerBilde() {
  const { t } = useTranslation();
  return (
    <View className="mb-2 flex-row items-center gap-2">
      <ActivityIndicator size="small" color="#1e40af" />
      <Text className="text-xs text-gray-500">{t("timer.vedlegg.behandler")}</Text>
    </View>
  );
}

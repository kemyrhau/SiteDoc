import { View, Text } from "react-native";
import { Check } from "lucide-react-native";
import { AttesteringStatusBadge } from "./AttesteringStatusBadge";

/**
 * Én linje i attesteringsdetaljen (timer/tillegg/maskin). B118 (Kenneth 2026-12-06 «vi må
 * attestere pr dag»): linjen krysses ikke av — dagen attesteres samlet. En attestert linje viser
 * merket «✓ Attestert · navn dd.mm» (`attestertMerke`); andre linjer statusmerket som før.
 */
export function AttesteringRad({
  status,
  merke,
  hovedtekst,
  undertekst,
}: {
  status: string | null;
  merke: string | null;
  hovedtekst: string;
  undertekst?: string | null;
}) {
  return (
    <View className="flex-row items-center gap-3 border-b border-gray-100 bg-white px-4 py-3">
      <View className="flex-1">
        <Text className="text-sm font-medium text-gray-900" numberOfLines={1}>
          {hovedtekst}
        </Text>
        {undertekst && (
          <Text className="mt-0.5 text-xs text-gray-500" numberOfLines={1}>
            {undertekst}
          </Text>
        )}
      </View>
      {merke ? (
        <View testID="attestert-merke" className="flex-row items-center gap-1 rounded-full border border-green-700 bg-green-50 px-2 py-0.5">
          <Check size={12} color="#166534" strokeWidth={3} />
          <Text className="text-xs font-medium text-green-800">{merke}</Text>
        </View>
      ) : (
        <AttesteringStatusBadge status={status} />
      )}
    </View>
  );
}

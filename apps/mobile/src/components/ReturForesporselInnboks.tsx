/**
 * R33-B: attestantens innboksposter «{{navn}} ber om retur av {{dato}}». Tegnes bare når det
 * finnes åpne forespørsler (tom liste → ingenting). Trykk åpner dagen i attesteringen, der
 * [Returner dagen] virker direkte på en godkjent dag med forespørsel.
 */
import { Pressable, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { Undo2 } from "lucide-react-native";
import { trpc } from "../lib/trpc";
import { returInnboksPoster, type ReturForesporselRad } from "../utils/returInnboks";

/** Delt spørring (React Query slår sammen like kall) — Hjem bruker den også til telleren. */
export function useReturForesporsler(organizationId: string | null | undefined) {
  const q = trpc.timer.dagsseddel.returForesporsler.useQuery(
    { organizationId: organizationId ?? "" },
    { enabled: !!organizationId },
  );
  return returInnboksPoster(q.data as ReturForesporselRad[] | undefined);
}

export function ReturForesporselInnboks({
  organizationId,
  maks,
}: {
  organizationId: string | null | undefined;
  maks?: number;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const poster = useReturForesporsler(organizationId);
  if (poster.length === 0) return null;
  return (
    <>
      {poster.slice(0, maks ?? poster.length).map((p) => (
        <Pressable
          key={p.id}
          testID="retur-innboks-post"
          onPress={() => router.push(p.rute)}
          className="flex-row items-center border-b border-gray-100 bg-white px-4 py-3"
        >
          <View className="mr-3">
            <Undo2 size={18} color="#b45309" />
          </View>
          <View className="flex-1">
            <Text className="text-sm text-gray-900" numberOfLines={1}>
              {t("timer.returForesporsel.innboks", { navn: p.navn, dato: p.dato })}
            </Text>
            {p.kommentar && (
              <Text className="text-xs text-gray-500" numberOfLines={2}>
                {t("timer.returForesporsel.kommentar", { kommentar: p.kommentar })}
              </Text>
            )}
          </View>
        </Pressable>
      ))}
    </>
  );
}

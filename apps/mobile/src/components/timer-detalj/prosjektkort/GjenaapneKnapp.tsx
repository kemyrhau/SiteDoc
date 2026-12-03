/**
 * ORDRE 2026-11-15 (23): Gjenåpne-knappen i prosjektkort-modus — samme
 * utseende på samlesiden og kortskjermen. Vises bare for sendt sedel;
 * konflikt gir en sperret knapp med forklaring (aldri en blindvei).
 * R33-B: på en godkjent dag, og på en sendt dag med attestert linje (der nekter serveren
 * gjenåpning), står [Be om retur] i stedet.
 */
import { Pressable, Text } from "react-native";
import { useTranslation } from "react-i18next";
import { RotateCcw } from "lucide-react-native";
import { kanGjenaapneDagsseddel } from "../../../utils/gjenaapne-tilgang";
import { BeOmReturMobil } from "../BeOmReturMobil";

interface Props {
  sheetId: string;
  userId: string;
  status: string;
  /** Minst én attestert linje etter siste pull (timer, tillegg eller maskin). */
  harAttestertLinje: boolean;
  syncStatus: string;
  pending: boolean;
  onGjenaapne: () => void;
}

export function GjenaapneKnapp({ sheetId, userId, status, harAttestertLinje, syncStatus, pending, onGjenaapne }: Props) {
  const { t } = useTranslation();
  if (status === "accepted" || (status === "sent" && harAttestertLinje)) {
    return <BeOmReturMobil sheetId={sheetId} userId={userId} status={status} />;
  }
  if (status !== "sent") return null;
  if (kanGjenaapneDagsseddel(status, syncStatus)) {
    return (
      <>
        <Pressable
          onPress={onGjenaapne}
          disabled={pending}
          className="flex-row items-center justify-center gap-2 rounded-lg border border-blue-300 bg-white py-3 active:bg-blue-50 disabled:opacity-50"
        >
          <RotateCcw size={16} color="#1e40af" />
          <Text className="text-base font-medium text-sitedoc-primary">
            {t("timer.gjenaapne.knapp")}
          </Text>
        </Pressable>
        <Text className="text-center text-xs text-gray-500">{t("timer.gjenaapne.hjelp")}</Text>
      </>
    );
  }
  return (
    <>
      <Pressable
        disabled
        className="flex-row items-center justify-center gap-2 rounded-lg border border-gray-200 bg-gray-50 py-3 opacity-50"
      >
        <RotateCcw size={16} color="#9ca3af" />
        <Text className="text-base font-medium text-gray-400">{t("timer.gjenaapne.knapp")}</Text>
      </Pressable>
      <Text className="text-center text-xs text-gray-500">{t("timer.gjenaapne.sperretKonflikt")}</Text>
    </>
  );
}

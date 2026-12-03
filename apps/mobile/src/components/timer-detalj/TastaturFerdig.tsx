import {
  InputAccessoryView,
  View,
  Text,
  Pressable,
  Keyboard,
  Platform,
} from "react-native";
import { useTranslation } from "react-i18next";

/**
 * iOS-tastatur-«Ferdig» for numeriske felt (decimal-pad har ingen retur-tast
 * → kan ikke lukkes). Render én gang per modal og koble TextInput-ene til via
 * `inputAccessoryViewID={TASTATUR_FERDIG_ID}`. Android-keypad har egen dismiss
 * → komponenten rendrer ingenting der (og `inputAccessoryViewID` ignoreres).
 *
 * R33-T (Kenneth 2026-12-03, «Tastaturet skal ikke skjule felt eller Lagre»): med
 * `lagre` står skjemaets Lagre-knapp i linja over tastaturet, så den kan trykkes
 * uten å lukke tastaturet først. Linja er en del av tastaturets ramme, så rullelisten
 * (`automaticallyAdjustKeyboardInsets`) holder feltet med fokus over linja også.
 * Alle tekstfelt i skjemaet må da ha `inputAccessoryViewID={TASTATUR_FERDIG_ID}`.
 * Android: vinduet krymper (adjustResize), og Lagre nås ved å rulle som før.
 */
export const TASTATUR_FERDIG_ID = "tastatur-ferdig";

export type TastaturLagre = {
  onPress: () => void;
  deaktivert?: boolean;
  tekst?: string;
};

export function TastaturFerdig({ lagre }: { lagre?: TastaturLagre } = {}) {
  const { t } = useTranslation();
  if (Platform.OS !== "ios") return null;
  return (
    <InputAccessoryView nativeID={TASTATUR_FERDIG_ID}>
      <View className="flex-row items-center justify-between gap-3 border-t border-gray-200 bg-gray-100 px-3 py-2">
        <Pressable onPress={() => Keyboard.dismiss()} hitSlop={8}>
          <Text className="text-base font-semibold text-sitedoc-primary">
            {t("handling.ferdig")}
          </Text>
        </Pressable>
        {lagre ? (
          <Pressable
            onPress={() => {
              Keyboard.dismiss();
              lagre.onPress();
            }}
            disabled={lagre.deaktivert}
            accessibilityRole="button"
            accessibilityState={{ disabled: !!lagre.deaktivert }}
            className={`min-h-[40px] items-center justify-center rounded-lg px-5 ${
              lagre.deaktivert ? "bg-blue-300" : "bg-blue-600 active:bg-blue-700"
            }`}
          >
            <Text className="text-base font-semibold text-white">
              {lagre.tekst ?? t("handling.lagre")}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </InputAccessoryView>
  );
}

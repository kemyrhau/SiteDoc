import {
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useRef,
  type ReactNode,
} from "react";
import {
  InputAccessoryView,
  View,
  Text,
  TextInput,
  Pressable,
  Keyboard,
  Platform,
  type TextInputProps,
} from "react-native";
import { useTranslation } from "react-i18next";

/**
 * iOS-tastatur-«Ferdig» (decimal-pad har ingen retur-tast → kan ikke lukkes). Android-
 * keypad har egen dismiss → komponenten rendrer ingenting der.
 *
 * R33-T (Kenneth 2026-12-03, «Tastaturet skal ikke skjule felt eller Lagre»): med
 * `lagre` står skjemaets Lagre-knapp i linja over tastaturet, så den kan trykkes uten å
 * lukke tastaturet først. Linja er en del av tastaturets ramme, så rullelisten
 * (`automaticallyAdjustKeyboardInsets`) holder feltet med fokus over linja også.
 *
 * RETUR R33-T (simulator): i RN 0.81 (Fabric) kobler `InputAccessoryView` seg til ÉN
 * tekstinput — den første i vinduet med samme `nativeID`, og bare idet linja monteres
 * (`RCTInputAccessoryComponentView.didMoveToWindow`). Øvrige felt med samme id fikk ingen
 * linje. Derfor: hvert tekstfelt har sin egen linje med unik id (`TastaturTekstInput`),
 * montert rett etter feltet. Android: vinduet krymper (adjustResize), og Lagre nås ved å
 * rulle som før.
 */
export const TASTATUR_FERDIG_ID = "tastatur-ferdig";

export type TastaturLagre = {
  onPress: () => void;
  deaktivert?: boolean;
  tekst?: string;
};

export function TastaturFerdig({
  id = TASTATUR_FERDIG_ID,
  lagre,
  innhold,
}: { id?: string; lagre?: TastaturLagre; innhold?: ReactNode } = {}) {
  const { t } = useTranslation();
  if (Platform.OS !== "ios") return null;
  return (
    <InputAccessoryView nativeID={id}>
      {innhold ?? (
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
      )}
    </InputAccessoryView>
  );
}

export type TastaturTekstInputProps = TextInputProps & {
  /** Skjemaets Lagre i linja over tastaturet (iOS). */
  tastaturLagre?: TastaturLagre;
  /** Eget innhold i linja (Bekreft dag: «Ferdig» + «Bekreft»). */
  tastaturInnhold?: ReactNode;
};

/**
 * Tekstfelt med egen linje over tastaturet (iOS). Linja har unik id og monteres rett
 * etter feltet, så Fabric finner feltet (se over). `autoFocus` på iOS gis etter
 * monteringen — Fabric fokuserer ellers i feltets `didMoveToWindow`, før linja er koblet,
 * og første tastatur kom uten linje.
 */
export const TastaturTekstInput = forwardRef<TextInput, TastaturTekstInputProps>(
  function TastaturTekstInput({ tastaturLagre, tastaturInnhold, autoFocus, ...rest }, ref) {
    const id = `${TASTATUR_FERDIG_ID}-${useId()}`;
    const ios = Platform.OS === "ios";
    const indre = useRef<TextInput | null>(null);
    const settRef = useCallback(
      (node: TextInput | null) => {
        indre.current = node;
        if (typeof ref === "function") ref(node);
        else if (ref) ref.current = node;
      },
      [ref],
    );
    const fokusVedStart = useRef(ios && !!autoFocus);
    useEffect(() => {
      if (!fokusVedStart.current) return;
      const h = setTimeout(() => indre.current?.focus(), 0);
      return () => clearTimeout(h);
    }, []);
    return (
      <>
        <TextInput
          ref={settRef}
          {...rest}
          autoFocus={ios ? false : autoFocus}
          inputAccessoryViewID={ios ? id : undefined}
        />
        {ios ? <TastaturFerdig id={id} lagre={tastaturLagre} innhold={tastaturInnhold} /> : null}
      </>
    );
  },
);

import { useState } from "react";
import { View, Text, Platform, Modal, Pressable } from "react-native";
import DateTimePicker from "@react-native-community/datetimepicker";
import { useTranslation } from "react-i18next";
import { rundTilNarmeste } from "../../utils/tidsrunding";
import { TidFeltBoks } from "./TidFeltBoks";

/* ============================================================================
 *  FraTilTidFelt (T4-e 2026-05-16, T.5 2026-05-16)
 *
 *  Gjenbrukbar tids-velger for fra/til-tid per rad på dagsseddel (timer +
 *  maskin). Bruker @react-native-community/datetimepicker i mode="time".
 *
 *  State eies av forelder — komponenten er kontrollert via fraTid/tilTid (HH:MM
 *  eller null) + setters. Picker-toggle-state holdes internt.
 *
 *  Validering (fraTid < tilTid) gjøres av forelder ved lagre, ikke her.
 *
 *  T.5: tidsrundingMinutter rundes inn FØR onFraEndret/onTilEndret kalles.
 *  null = ingen avrunding (identity).
 * ============================================================================ */

interface Props {
  fraTid: string | null;
  tilTid: string | null;
  /** T.5: null = ingen runding. Verdier 15/30/60. */
  tidsrundingMinutter: number | null;
  onFraEndret: (hhmm: string) => void;
  onTilEndret: (hhmm: string) => void;
  /**
   * Fra/til obligatorisk på timer-rader (2026-07-13) — reverserer a2. Viser «*»
   * på etikettene. Maskin-rader utelater denne (fra/til er der valgfritt).
   */
  paakrevd?: boolean;
  /**
   * Ordre (17): «fra–til» som to trykkbare tider i én tekstlinje (reisekjeden
   * i Bekreft dag). Samme velger; default false = feltene som før.
   */
  kompakt?: boolean;
}

export function FraTilTidFelt({
  fraTid,
  tilTid,
  tidsrundingMinutter,
  onFraEndret,
  onTilEndret,
  paakrevd = false,
  kompakt = false,
}: Props) {
  const { t } = useTranslation();
  // Hvilket felt er åpent + utkast-verdien som scrolles (committes først ved
  // «Ferdig» på iOS; Android-dialogen committer ved OK).
  const [aktiv, setAktiv] = useState<null | "fra" | "til">(null);
  const [utkast, setUtkast] = useState<Date>(() => new Date());

  // T.5: minuteInterval er kun en hint (iOS/Android respekterer bare faste
  // verdier) → vi runder uansett ved commit via rundTilNarmeste.
  const minutt =
    tidsrundingMinutter === 15 || tidsrundingMinutter === 30
      ? tidsrundingMinutter
      : undefined;

  function aapne(felt: "fra" | "til") {
    setUtkast(hhmmTilDate(felt === "fra" ? fraTid : tilTid));
    setAktiv(felt);
  }

  function commit(dato: Date, felt: "fra" | "til") {
    const hhmm = rundTilNarmeste(dateTilHhmm(dato), tidsrundingMinutter);
    if (felt === "fra") onFraEndret(hhmm);
    else onTilEndret(hhmm);
  }

  return (
    <View className={kompakt ? "flex-row items-center" : "flex-row gap-2"}>
      {kompakt ? (
        <>
          <Pressable onPress={() => aapne("fra")} hitSlop={8} accessibilityLabel={t("timer.felt.startTid")}>
            <Text className="text-xs font-medium text-blue-700 underline">{fraTid ?? "--:--"}</Text>
          </Pressable>
          <Text className="text-xs text-gray-600">–</Text>
          <Pressable onPress={() => aapne("til")} hitSlop={8} accessibilityLabel={t("timer.felt.sluttTid")}>
            <Text className="text-xs font-medium text-blue-700 underline">{tilTid ?? "--:--"}</Text>
          </Pressable>
        </>
      ) : (
      <>
      <View className="flex-1">
        <Text className="mb-1 text-sm font-medium text-gray-700">
          {t("timer.felt.startTid")}
          {paakrevd ? " *" : ""}
        </Text>
        <TidFeltBoks verdi={fraTid} onPress={() => aapne("fra")} />
      </View>

      <View className="flex-1">
        <Text className="mb-1 text-sm font-medium text-gray-700">
          {t("timer.felt.sluttTid")}
          {paakrevd ? " *" : ""}
        </Text>
        <TidFeltBoks verdi={tilTid} onPress={() => aapne("til")} />
      </View>
      </>
      )}

      {/* iOS: full-bredde spinner i transparent bunn-ark-modal. Modal (ikke
          absolutt overlay) fordi den rendres på native-rot → escaper flex-1-
          kolonnen helt (ingen overflyt) og legger seg korrekt over forelder-
          pageSheet (z-order). «Ferdig» og trykk utenfor committer scrollet
          verdi; «Avbryt» lukker uten å røre feltet. R33-T (Kenneth 2026-12-03,
          «det første Lagre-trykket svelges ikke»): trykk utenfor forkastet før
          verdien, så Lagre etterpå lagret gammel tid. */}
      {Platform.OS === "ios" && aktiv !== null && (
        <Modal
          visible
          transparent
          animationType="slide"
          onRequestClose={() => setAktiv(null)}
        >
          <Pressable
            className="flex-1 justify-end bg-black/40"
            onPress={() => {
              commit(utkast, aktiv);
              setAktiv(null);
            }}
          >
            <Pressable
              className="rounded-t-2xl bg-white pb-6"
              onPress={() => {}}
            >
              <View className="flex-row items-center justify-between border-b border-gray-200 px-4 py-3">
                <Pressable onPress={() => setAktiv(null)} hitSlop={8}>
                  <Text className="text-base text-gray-600">
                    {t("handling.avbryt")}
                  </Text>
                </Pressable>
                <Text className="text-base font-semibold text-gray-900">
                  {aktiv === "fra"
                    ? t("timer.felt.startTid")
                    : t("timer.felt.sluttTid")}
                </Text>
                <Pressable
                  onPress={() => {
                    commit(utkast, aktiv);
                    setAktiv(null);
                  }}
                  hitSlop={8}
                >
                  <Text className="text-base font-semibold text-sitedoc-primary">
                    {t("handling.ferdig")}
                  </Text>
                </Pressable>
              </View>
              <DateTimePicker
                value={utkast}
                mode="time"
                is24Hour
                display="spinner"
                minuteInterval={minutt}
                onChange={(_, valgt) => {
                  if (valgt) setUtkast(valgt);
                }}
                style={{ width: "100%" }}
              />
            </Pressable>
          </Pressable>
        </Modal>
      )}

      {/* Android: behold native dialog (display="default") — committer ved OK,
          «dismissed» lar feltet stå urørt. */}
      {Platform.OS === "android" && aktiv !== null && (
        <DateTimePicker
          value={utkast}
          mode="time"
          is24Hour
          display="default"
          minuteInterval={minutt}
          onChange={(e, valgt) => {
            const felt = aktiv;
            setAktiv(null);
            if (e.type === "set" && valgt && felt) commit(valgt, felt);
          }}
        />
      )}
    </View>
  );
}

/**
 * Konverter HH:MM-streng til en Date hvor kun time/minutt-komponenten er
 * relevant. Datoen er i dag — picker'en bruker bare tid-feltene.
 * Null/ugyldig input → kl. 08:00 i dag (en sannsynlig start på arbeidsdag).
 */
function hhmmTilDate(hhmm: string | null): Date {
  const d = new Date();
  d.setSeconds(0, 0);
  if (!hhmm) {
    d.setHours(8, 0);
    return d;
  }
  const deler = hhmm.split(":");
  const timer = Number(deler[0] ?? 0);
  const minutter = Number(deler[1] ?? 0);
  d.setHours(isNaN(timer) ? 8 : timer, isNaN(minutter) ? 0 : minutter);
  return d;
}

function dateTilHhmm(d: Date): string {
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

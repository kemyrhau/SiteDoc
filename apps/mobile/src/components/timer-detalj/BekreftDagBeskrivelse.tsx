import { forwardRef, useEffect, useState, type ReactNode } from "react";
import { View, Text, Pressable, TextInput, Keyboard, Platform, type LayoutChangeEvent } from "react-native";
import { useTranslation } from "react-i18next";
import { harForslag, vekslForslag } from "../../utils/forslagVeksling";
import { TastaturTekstInput } from "./TastaturFerdig";

/**
 * ORDRE 36a (spec § 3) «Hva gjorde du i dag?» — ett felt pr. prosjekt med
 * arbeid i `/timer/bekreft-dag`. Påkrevd: nøytral ramme til arbeideren har
 * forsøkt å bekrefte med tomt felt (`visFeil`), da rød ramme + mikrotekst.
 * RETUR 36c: chip legges til / fjernes igjen (`vekslForslag`) — skrevet tekst
 * overskrives aldri. Tastaturet lukkes med «Ferdig»: iOS via skjermens
 * `InputAccessoryView` (egen linje pr. felt, `TastaturTekstInput`), Android via knappen under feltet mens
 * tastaturet er oppe. Ingenting skrives herfra — teksten holdes i
 * skjermens retting til [Bekreft og lagre].
 * RETUR 36c-2 (D4): feltet har makshøyde med intern scroll, så markøren aldri
 * havner under tastaturet; skjermen ruller selve feltet (`onFeltY`) over
 * tastaturet og på nytt når innholdet vokser (`onInnholdEndret`). «Ferdig» er
 * en fullbredde-knapp ≥ 44 pt.
 */
export const BekreftDagBeskrivelse = forwardRef<
  TextInput,
  {
    prosjektNavn: string | null;
    /** Vis prosjektnavnet i etiketten (flere prosjekter samme dag). */
    visProsjekt: boolean;
    verdi: string;
    chips: string[];
    visFeil: boolean;
    onEndre: (tekst: string) => void;
    onLayout?: (e: LayoutChangeEvent) => void;
    /**
     * iOS: innholdet i linja over tastaturet («Ferdig» + «Bekreft»). RETUR R33-T: hvert
     * korts felt har sin egen linje (`TastaturTekstInput`) — Fabric kobler en linje til
     * bare ett felt, så én delt id ga linje bare på første kort.
     */
    tastaturInnhold?: ReactNode;
    /** RETUR R33-T: førende tekst arvet fra lagrede rader samme dag — vises som plassholder. */
    arvetTekst?: string | null;
    /** Feltet fikk fokus — skjermen ruller det over tastaturet. */
    onFokus?: () => void;
    /** Tekstfeltets y innenfor kortet — rullemålet er feltet, ikke kortets topp. */
    onFeltY?: (y: number) => void;
    /** Innholdshøyden endret seg (ny linje) mens feltet har fokus. */
    onInnholdEndret?: () => void;
    /**
     * ORDRE 24 (Kenneth 2026-11-16): ETT sett «+ Maskin / + Varer» pr.
     * prosjektkort, under kortets felt — også når overtid gir flere
     * arbeidsrader. Kortet har én beskrivelse; radene har ingen egen tekst.
     */
    tillegg?: ReactNode;
  }
>(function BekreftDagBeskrivelse(
  {
    prosjektNavn,
    visProsjekt,
    verdi,
    chips,
    visFeil,
    onEndre,
    onLayout,
    tastaturInnhold,
    arvetTekst,
    onFokus,
    onFeltY,
    onInnholdEndret,
    tillegg,
  },
  ref,
) {
  const { t } = useTranslation();
  const [harFokus, setHarFokus] = useState(false);
  const [tastaturOppe, setTastaturOppe] = useState(false);
  useEffect(() => {
    if (Platform.OS !== "android") return;
    const vis = Keyboard.addListener("keyboardDidShow", () => setTastaturOppe(true));
    const skjul = Keyboard.addListener("keyboardDidHide", () => setTastaturOppe(false));
    return () => {
      vis.remove();
      skjul.remove();
    };
  }, []);
  return (
    <View onLayout={onLayout} className="gap-2 rounded-lg border border-gray-200 bg-white p-3">
      <Text className="text-sm font-medium text-gray-700">
        {t("timer.bekreftDag.beskrivelse.etikett")}
        {visProsjekt && prosjektNavn ? ` · ${prosjektNavn}` : ""}
      </Text>
      {chips.length > 0 ? (
        <View className="flex-row flex-wrap gap-2">
          {chips.map((c) => {
            const valgt = harForslag(verdi, c);
            return (
              <Pressable
                key={c}
                onPress={() => onEndre(vekslForslag(verdi, c))}
                // Funn 4 (Kenneth 2026-12-07): lang tidligere tekst rant ut av pillen — én linje, maks bredde.
                className={`max-w-full rounded-full border px-3 py-1 ${valgt ? "border-blue-600 bg-blue-50" : "border-gray-300"}`}
              >
                <Text numberOfLines={1} ellipsizeMode="tail" className={`text-sm ${valgt ? "text-blue-700" : "text-gray-700"}`}>
                  {c}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
      <TastaturTekstInput
        ref={ref}
        value={verdi}
        onChangeText={onEndre}
        tastaturInnhold={tastaturInnhold}
        onFocus={() => {
          setHarFokus(true);
          onFokus?.();
        }}
        onBlur={() => setHarFokus(false)}
        onLayout={(e) => onFeltY?.(e.nativeEvent.layout.y)}
        onContentSizeChange={() => {
          if (harFokus) onInnholdEndret?.();
        }}
        scrollEnabled
        placeholder={arvetTekst ?? t("timer.bekreftDag.beskrivelse.placeholder")}
        multiline
        textAlignVertical="top"
        className={`max-h-[140px] min-h-[56px] rounded-lg border px-3 py-3 text-base text-gray-900 ${
          visFeil ? "border-red-400 bg-red-50" : "border-gray-300 bg-white"
        }`}
      />
      {Platform.OS === "android" && harFokus && tastaturOppe ? (
        <Pressable
          onPress={() => Keyboard.dismiss()}
          className="min-h-[44px] items-center justify-center rounded-lg bg-blue-600 px-4"
        >
          <Text className="text-base font-semibold text-white">{t("handling.ferdig")}</Text>
        </Pressable>
      ) : null}
      {visFeil ? (
        <Text className="text-xs text-red-700">
          {t("timer.bekreftDag.beskrivelse.paakrevd", { prosjekt: prosjektNavn ?? "" })}
        </Text>
      ) : null}
      {tillegg ?? null}
    </View>
  );
});

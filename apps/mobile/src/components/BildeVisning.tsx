import { useCallback, useEffect, useRef, useState } from "react";
import { View, Text, Pressable, Modal, FlatList, useWindowDimensions, Platform, type ListRenderItemInfo } from "react-native";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useTranslation } from "react-i18next";
import { X, Pencil, ChevronLeft, ChevronRight } from "lucide-react-native";
import { klemIndeks } from "@sitedoc/shared";
import { AutentisertBilde } from "./AutentisertBilde";
import { AnnoteringsLagOverlegg } from "./AnnoteringsLagOverlegg";
import type { AnnoteringsLag } from "@sitedoc/shared";
import { BildeFallback } from "./BildeFallback";
import { useModalInnsetter } from "./ModalInnsetter";
import { lukkVisning, onDismissFor, pilIndeks, trykkAnnoter } from "./bildeVisningFlyt";

/**
 * Fullskjerm-bildevisning (ORDRE 2026-12-04 «Bildevisning i sjekkliste», Kenneth: «se og zoome
 * inn på bildene uten annotering» / «bla fra bilde til bilde og bakover igjen» / «hvis jeg trykker
 * i bildet, så ønsker jeg at bildet vises i … appen»).
 *  - Sveip fram/tilbake (vannrett side-liste, stopper i endene), «n / N» øverst.
 *  - ‹ › i tillegg til sveip (runde 39 funn B), skjult i endene.
 *  - Zoom med to fingre (1–5×), dobbelttrykk inn/ut, dra når zoomet — gesture-handler + reanimated,
 *    så det virker på både iOS og Android (ScrollView-zoom er bare iOS). Sveip er sperret mens
 *    bildet er zoomet.
 *  - «Annoter» (tillegg 2026-12-04: «fra et åpent bilde er det fint å kunne aktivere annotering
 *    ved behov») bare når `onAnnoter` er gitt (ikke lesemodus); kaller dagens annotering.
 */
/** `lag`: ny modell (url = originalen) — laget tegnes oppå og zoomer med bildet (A4). */
export type VisningsBilde = { id: string; uri: string; lag?: AnnoteringsLag };

const ZOOM_MAKS = 5;

export function BildeVisning({
  bilder,
  startIndeks,
  synlig,
  onLukk,
  onAnnoter,
  onLukket,
}: {
  bilder: readonly VisningsBilde[];
  startIndeks: number;
  synlig: boolean;
  onLukk: () => void;
  /** Annoter bildet som vises (id). Utelatt = ingen knapp (lesemodus). */
  onAnnoter?: (id: string) => void;
  /** Modalen er helt borte (iOS `onDismiss`; Android straks etter lukk). */
  onLukket?: () => void;
}) {
  const { t } = useTranslation();
  const { width, height } = useWindowDimensions();
  const [indeks, settIndeks] = useState(startIndeks);
  const [zoomet, settZoomet] = useState(false);
  const listeRef = useRef<FlatList<VisningsBilde>>(null);
  const innsett = useModalInnsetter();

  useEffect(() => {
    if (synlig) {
      settIndeks(startIndeks);
      settZoomet(false);
    }
  }, [synlig, startIndeks]);

  // Et bilde slettet mens visningen er åpen: hold indeksen gyldig.
  const gyldig = klemIndeks(indeks, bilder.length);
  const aktiv = gyldig === null ? null : bilder[gyldig];

  const lukk = useCallback(() => lukkVisning(Platform.OS, onLukk, onLukket), [onLukk, onLukket]);

  const gaaTil = (ny: number | null) => {
    if (ny === null) return;
    listeRef.current?.scrollToIndex({ index: ny, animated: true });
    settIndeks(ny);
    settZoomet(false);
  };
  const forrige = gyldig === null ? null : pilIndeks(gyldig, bilder.length, -1);
  const neste = gyldig === null ? null : pilIndeks(gyldig, bilder.length, 1);

  const side = useCallback(
    ({ item, index }: ListRenderItemInfo<VisningsBilde>) => (
      <ZoomBilde
        uri={item.uri}
        lag={item.lag}
        bredde={width}
        hoyde={height}
        aktiv={index === gyldig}
        onZoomEndret={settZoomet}
      />
    ),
    [width, height, gyldig],
  );

  return (
    <Modal
      visible={synlig}
      transparent
      animationType="fade"
      onRequestClose={lukk}
      onDismiss={onDismissFor(Platform.OS, onLukket)}
      supportedOrientations={["portrait", "landscape"]}
    >
      <GestureHandlerRootView style={{ flex: 1 }}>
        <View className="flex-1 bg-black">
          <FlatList
            ref={listeRef}
            data={bilder}
            keyExtractor={(b) => b.id}
            renderItem={side}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            scrollEnabled={!zoomet}
            initialScrollIndex={klemIndeks(startIndeks, bilder.length) ?? 0}
            getItemLayout={(_d, i) => ({ length: width, offset: width * i, index: i })}
            onMomentumScrollEnd={(e) => {
              const ny = Math.round(e.nativeEvent.contentOffset.x / width);
              if (ny !== indeks) {
                settIndeks(ny);
                settZoomet(false);
              }
            }}
          />
          {/* Topp- og bunnlinje ligger over lista uten å dekke den (sveip/zoom når bildet). */}
          <View className="absolute left-0 right-0 top-0 flex-row items-center justify-between px-4 pb-3" style={{ paddingTop: innsett.top + 12 }}>
            <View className="w-8" />
            {gyldig !== null && (
              <Text className="text-sm text-white/80">
                {t("bildevisning.teller", { n: gyldig + 1, antall: bilder.length })}
              </Text>
            )}
            <Pressable onPress={lukk} hitSlop={12} accessibilityRole="button" accessibilityLabel={t("bildevisning.lukk")} className="w-8 items-end">
              <X size={24} color="#ffffff" />
            </Pressable>
          </View>
          {forrige !== null && (
            <Pressable
              onPress={() => gaaTil(forrige)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={t("bildevisning.forrige")}
              className="absolute left-3 top-1/2 -mt-6 h-12 w-12 items-center justify-center rounded-full bg-white/15"
            >
              <ChevronLeft size={28} color="#ffffff" />
            </Pressable>
          )}
          {neste !== null && (
            <Pressable
              onPress={() => gaaTil(neste)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={t("bildevisning.neste")}
              className="absolute right-3 top-1/2 -mt-6 h-12 w-12 items-center justify-center rounded-full bg-white/15"
            >
              <ChevronRight size={28} color="#ffffff" />
            </Pressable>
          )}
          {onAnnoter && aktiv && (
            <View className="absolute bottom-0 self-center" style={{ paddingBottom: innsett.bottom + 16 }}>
              <Pressable
                onPress={() => trykkAnnoter(Platform.OS, aktiv.id, onAnnoter, onLukket)}
                accessibilityRole="button"
                className="flex-row items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2.5"
              >
                <Pencil size={14} color="#ffffff" />
                <Text className="text-sm font-medium text-white">{t("felt.annoter")}</Text>
              </Pressable>
            </View>
          )}
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}

/** Ett bilde med zoom (to fingre, dobbelttrykk) og dra når zoomet. Nullstilles når siden forlates. */
function ZoomBilde({
  uri,
  lag,
  bredde,
  hoyde,
  aktiv,
  onZoomEndret,
}: {
  uri: string;
  lag?: AnnoteringsLag;
  bredde: number;
  hoyde: number;
  aktiv: boolean;
  onZoomEndret: (zoomet: boolean) => void;
}) {
  const skala = useSharedValue(1);
  const lagretSkala = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const lagretX = useSharedValue(0);
  const lagretY = useSharedValue(0);
  const [kanDra, settKanDra] = useState(false);

  const meld = useCallback(
    (z: boolean) => {
      settKanDra(z);
      onZoomEndret(z);
    },
    [onZoomEndret],
  );

  // Forlatt side → utzoomet.
  useEffect(() => {
    if (!aktiv) {
      skala.value = 1;
      lagretSkala.value = 1;
      x.value = 0;
      y.value = 0;
      lagretX.value = 0;
      lagretY.value = 0;
      settKanDra(false);
    }
  }, [aktiv, skala, lagretSkala, x, y, lagretX, lagretY]);

  const nullstill = () => {
    "worklet";
    skala.value = withTiming(1);
    lagretSkala.value = 1;
    x.value = withTiming(0);
    y.value = withTiming(0);
    lagretX.value = 0;
    lagretY.value = 0;
    runOnJS(meld)(false);
  };

  const pinch = Gesture.Pinch()
    .onUpdate((e) => {
      skala.value = Math.min(ZOOM_MAKS, Math.max(0.8, lagretSkala.value * e.scale));
    })
    .onEnd(() => {
      if (skala.value <= 1.02) {
        nullstill();
      } else {
        lagretSkala.value = skala.value;
        runOnJS(meld)(true);
      }
    });

  const pan = Gesture.Pan()
    .enabled(kanDra)
    .averageTouches(true)
    .onUpdate((e) => {
      x.value = lagretX.value + e.translationX;
      y.value = lagretY.value + e.translationY;
    })
    .onEnd(() => {
      lagretX.value = x.value;
      lagretY.value = y.value;
    });

  const dobbelttrykk = Gesture.Tap()
    .numberOfTaps(2)
    .onEnd(() => {
      if (skala.value > 1) {
        nullstill();
      } else {
        skala.value = withTiming(2.5);
        lagretSkala.value = 2.5;
        runOnJS(meld)(true);
      }
    });

  const stil = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }, { translateY: y.value }, { scale: skala.value }],
  }));

  return (
    <GestureDetector gesture={Gesture.Simultaneous(pinch, pan, dobbelttrykk)}>
      <View style={{ width: bredde, height: hoyde }} className="items-center justify-center overflow-hidden">
        <Animated.View style={[{ width: bredde, height: hoyde }, stil]}>
          <AutentisertBilde
            fornyKilde="dokument"
            uri={uri}
            style={{ width: bredde, height: hoyde }}
            resizeMode="contain"
            fallback={
              <View style={{ width: bredde, height: hoyde }} className="items-center justify-center">
                <BildeFallback style={{ width: bredde * 0.6, height: bredde * 0.6 }} ikonStr={48} tekstKlasse="text-sm" />
              </View>
            }
          />
          {lag && <AnnoteringsLagOverlegg lag={lag} tilpasning="contain" />}
        </Animated.View>
      </View>
    </GestureDetector>
  );
}

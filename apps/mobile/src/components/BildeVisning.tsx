import { useCallback, useEffect, useRef, useState } from "react";
import { View, Text, Pressable, Modal, FlatList, useWindowDimensions, Platform, type ListRenderItemInfo } from "react-native";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useTranslation } from "react-i18next";
import { X, Pencil } from "lucide-react-native";
import { klemIndeks } from "@sitedoc/shared";
import { AutentisertBilde } from "./AutentisertBilde";
import { BildeFallback } from "./BildeFallback";
import { useModalInnsetter } from "./ModalInnsetter";

/**
 * Fullskjerm-bildevisning (ORDRE 2026-12-04 «Bildevisning i sjekkliste», Kenneth: «se og zoome
 * inn på bildene uten annotering» / «bla fra bilde til bilde og bakover igjen» / «hvis jeg trykker
 * i bildet, så ønsker jeg at bildet vises i … appen»).
 *  - Sveip fram/tilbake (vannrett side-liste, stopper i endene), «n / N» øverst.
 *  - Zoom med to fingre (1–5×), dobbelttrykk inn/ut, dra når zoomet — gesture-handler + reanimated,
 *    så det virker på både iOS og Android (ScrollView-zoom er bare iOS). Sveip er sperret mens
 *    bildet er zoomet.
 *  - «Annoter» (tillegg 2026-12-04: «fra et åpent bilde er det fint å kunne aktivere annotering
 *    ved behov») bare når `onAnnoter` er gitt (ikke lesemodus); kaller dagens annotering.
 */
export type VisningsBilde = { id: string; uri: string };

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

  const lukk = useCallback(() => {
    onLukk();
    if (Platform.OS !== "ios") onLukket?.();
  }, [onLukk, onLukket]);

  const side = useCallback(
    ({ item, index }: ListRenderItemInfo<VisningsBilde>) => (
      <ZoomBilde
        uri={item.uri}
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
      onDismiss={Platform.OS === "ios" ? onLukket : undefined}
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
          {onAnnoter && aktiv && (
            <View className="absolute bottom-0 self-center" style={{ paddingBottom: innsett.bottom + 16 }}>
              <Pressable
                onPress={() => {
                  onAnnoter(aktiv.id);
                  if (Platform.OS !== "ios") onLukket?.();
                }}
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
  bredde,
  hoyde,
  aktiv,
  onZoomEndret,
}: {
  uri: string;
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
        </Animated.View>
      </View>
    </GestureDetector>
  );
}

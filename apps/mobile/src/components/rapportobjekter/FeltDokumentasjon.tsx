import { useState, useCallback, useRef } from "react";
import { View, Text, TextInput, Pressable, Alert, Modal, ScrollView, InteractionManager, KeyboardAvoidingView, Platform } from "react-native";
import { AutentisertBilde } from "../AutentisertBilde";
import { ModalFlate } from "../ModalFlate";
import { useTranslation } from "react-i18next";
import { Camera, Images, Paperclip, Map, FileText, Trash2, Pencil, ChevronLeft, ChevronRight, ImageOff } from "lucide-react-native";
import * as DocumentPicker from "expo-document-picker";
import { randomUUID } from "expo-crypto";
import type { Vedlegg } from "../../hooks/useSjekklisteSkjema";
import { visningsBilde, KOMPRIMERING_KAMERA, type AnnoteringsLag } from "@sitedoc/shared";
import { AnnoteringsLagOverlegg } from "../AnnoteringsLagOverlegg";
import { komprimer, hentGps, velgBilder } from "../../services/bilde";
import { formatOpptakKort } from "../../utils/dato";
import { lastOppFil } from "../../services/opplasting";
import { lagreLokaltBilde, hentFilstorrelse, lokalBildeSti } from "../../services/lokalBilde";
import { useOpplastingsKo } from "../../providers/OpplastingsKoProvider";
import { BildeAnnotering } from "../BildeAnnotering";
import { KameraModal } from "../KameraModal";
import { BildeVisning } from "../BildeVisning";
import { annoterEtterLukk, hentAnnoterEtterLukk, meldLukketStraks, onDismissFor, tilbakeTilVisning, visningsIndeks } from "../bildeVisningFlyt";
import { TegningsSkjermbilde } from "../TegningsSkjermbilde";
import { useProsjekt } from "../../kontekst/ProsjektKontekst";
import { AUTH_CONFIG } from "../../config/auth";
import { annoteringsApning, byggKameraAnnotering, byggMobilAnnotering, byggNyModellAnnotering, erstattetVedlegg, forrigeKopiUrl, trengerMobilJpeg, type AnnoteringsFelter } from "../../lib/annoteringLagring";
import { miniatyrKilde } from "../../lib/miniatyrKilde";

// Et vedlegg med lokal URL er ikke lastet opp ennå (køen har ikke gitt det en
// server-URL). Speiler `erLokalUrl` i useSjekklisteSkjema.
function erLokalUrl(u: unknown): boolean {
  return typeof u === "string" && (u.startsWith("file://") || u.startsWith("/var/"));
}

interface FeltDokumentasjonProps {
  kommentar: string;
  vedlegg: Vedlegg[];
  onEndreKommentar: (kommentar: string) => void;
  onLeggTilVedlegg: (vedlegg: Vedlegg) => void;
  onFjernVedlegg: (vedleggId: string) => void;
  onErstattVedlegg?: (vedleggId: string, nyUrl: string, nyttFilnavn: string, annotering?: AnnoteringsFelter) => void;
  onFlyttVedlegg?: (vedleggId: string, retning: "opp" | "ned") => void;
  leseModus?: boolean;
  sjekklisteId?: string;
  oppgaveIdForKo?: string;
  objektId: string;
  skjulKommentar?: boolean;
}

export function FeltDokumentasjon({
  kommentar,
  vedlegg,
  onEndreKommentar,
  onLeggTilVedlegg,
  onFjernVedlegg,
  onErstattVedlegg,
  onFlyttVedlegg,
  leseModus,
  sjekklisteId,
  oppgaveIdForKo,
  objektId,
  skjulKommentar,
}: FeltDokumentasjonProps) {
  const [lasterOpp, settLasterOpp] = useState(false);
  // Fremdrift for galleri-batch (sekvensiell komprimering kan ta tid på enhet) —
  // så «Behandler bilde i/N» står synlig hele veien, ikke bare ved første.
  const [fremdrift, settFremdrift] = useState<{ ferdig: number; total: number } | null>(null);
  const [annoteringBilde, settAnnoteringBilde] = useState<string | null>(null);
  const [visTegningsModal, settVisTegningsModal] = useState(false);
  const [visKamera, settVisKamera] = useState(false);
  const gpsPromiseRef = useRef<Promise<{ lat: number; lng: number } | null> | null>(null);
  const [valgtVedleggId, settValgtVedleggId] = useState<string | null>(null);
  const [visKommentarModal, settVisKommentarModal] = useState(false);
  const [lokalKommentar, settLokalKommentar] = useState("");
  const { valgtProsjektId } = useProsjekt();
  const { leggIKo, feilendeVedleggIder } = useOpplastingsKo();

  // Felt-badge (D): vedlegg med lokal URL er ikke lastet opp ennå → kommer ikke
  // med i arkiv/PDF før køen har levert. Peker på HVILKEN rad som mangler noe.
  const lokaleVedlegg = vedlegg.filter((v) => erLokalUrl(v.url));
  const antallIkkeLastet = lokaleVedlegg.length;
  const noenFeilerVedvarende = lokaleVedlegg.some((v) => feilendeVedleggIder.has(v.id));
  const { t } = useTranslation();

  // Refs for callbacks — stabiliserer håndterBilde/håndterKameraBilde slik at
  // KameraModal IKKE re-rendres når repeater-state oppdateres
  const onLeggTilVedleggRef = useRef(onLeggTilVedlegg);
  onLeggTilVedleggRef.current = onLeggTilVedlegg;
  const leggIKoRef = useRef(leggIKo);
  leggIKoRef.current = leggIKo;
  const vedleggRef = useRef(vedlegg);
  vedleggRef.current = vedlegg;

  const håndterBilde = useCallback(async (bildeUri: string, gpsLat?: number, gpsLng?: number, opptakTidspunkt?: string | null) => {
    try {
      console.log("[BILDE] håndterBilde kalt, sjekklisteId:", sjekklisteId, "oppgaveId:", oppgaveIdForKo, "objektId:", objektId);
      // Unikt lagringsnavn per bilde (vedleggId, ikke bare Date.now()): i en rask
      // batch-løkke kan to iterasjoner treffe samme millisekund → samme lokalSti →
      // filene overskriver hverandre. Hygiene mot data-tap; visningsnavn er et eget
      // spørsmål (BACKLOG: lagringsnavn UUID vs. visningsnavn doknr_rad_bildenr).
      const vedleggId = randomUUID();
      const filnavn = `IMG_${Date.now()}_${vedleggId.slice(0, 8)}.jpg`;

      // 1. Lagre lokalt (instant, ~5ms)
      const lokalSti = await lagreLokaltBilde(bildeUri, filnavn);
      console.log("[BILDE] Lagret lokalt:", lokalSti.slice(-50));

      // 2. Hent filstørrelse
      const filstorrelse = await hentFilstorrelse(lokalSti);

      // 3. Vent til pågående interaksjoner er ferdige (unngår krasj ved re-render under kamera)
      await new Promise<void>((resolve) => {
        InteractionManager.runAfterInteractions(() => resolve());
      });

      // 4. Legg til vedlegg med LOKAL URI (vises umiddelbart i filmrullen)
      onLeggTilVedleggRef.current({
        id: vedleggId,
        type: "bilde",
        url: lokalSti,
        filnavn,
        // Når vedlegget ble lagt i dokumentet (prosess-metadata + endringslogg).
        opprettet: new Date().toISOString(),
        // Når bildet ble TATT. Galleri: EXIF (string) eller null når EXIF mangler.
        // Kamera/tegning: opptak = nå, sendes eksplisitt fra kaller. Utelates
        // opptakTidspunkt (undefined), regnes vedlegget som «før feltet» — men det
        // skjer ikke for nye bilder, alle bilde-kallere sender en verdi.
        opptakTidspunkt,
      });

      // 5. Legg i bakgrunnskø (asynkront, ikke-blokkerende)
      console.log("[BILDE] Legger i kø, vedleggId:", vedleggId);
      await leggIKoRef.current({
        sjekklisteId,
        oppgaveId: oppgaveIdForKo,
        objektId,
        vedleggId,
        lokalSti,
        filnavn,
        mimeType: "image/jpeg",
        filstorrelse,
        gpsLat,
        gpsLng,
        gpsAktivert: gpsLat != null,
      });
      // Del 2/3 (kamera): returner vedleggId så kameraøkta kan koble en etterfølgende
      // annotering til NØYAKTIG dette vedlegget (ikke-destruktiv erstatning, samme ID).
      return vedleggId;
    } catch (e) {
      const melding = e instanceof Error ? e.message : "Ukjent feil";
      console.error("Bildehåndtering feilet:", melding);
      return undefined;
    }
  }, [sjekklisteId, oppgaveIdForKo, objektId]);

  const håndterKameraBilde = useCallback(
    async (uri: string): Promise<{ vedleggId: string; uri: string } | null> => {
      try {
        // GPS ble startet da kameraet åpnet — hent resultatet (allerede klart eller nesten klart)
        const gpsPromise = gpsPromiseRef.current ?? hentGps();
        // Dev-logg pr. steg (telefontest 2026-10-29, funn 4/5): GPS venter opptil 5 s på High
        // innendørs før Balanced — tallene viser hvor tiden går. Miniatyren i kameraet venter ikke.
        const t0 = Date.now();
        const [komprimert, gps] = await Promise.all([
          // Appens kamera (KameraModal, 5:4-guide) er eneste sted bildet beskjæres til 5:4.
          komprimer(uri, KOMPRIMERING_KAMERA).then((k) => {
            if (__DEV__) console.log(`[kamera] komprimert ${Date.now() - t0} ms`);
            return k;
          }),
          gpsPromise.then((g) => {
            if (__DEV__) console.log(`[kamera] gps ${Date.now() - t0} ms (${g ? "fix" : "ingen"})`);
            return g;
          }),
        ]);
        // Kamerabilde: opptak = nå. Enhets-GPS er riktig kilde her (bildet tas i
        // dette øyeblikket på dette stedet) — kamera-veien er bevisst uendret.
        const vedleggId = await håndterBilde(komprimert.uri, gps?.lat, gps?.lng, new Date().toISOString());
        // Del 2/3: gi kameraøkta vedleggId + den komprimerte lokalstien, så miniatyren
        // kan vises og en annotering kobles til riktig vedlegg.
        return vedleggId ? { vedleggId, uri: komprimert.uri } : null;
      } catch (e) {
        console.error("Kamerabilde feilet:", e);
        return null;
      }
    },
    [håndterBilde],
  );

  // Del 2/3 (kamera): annoterer brukeren et bilde inne i kameraet, lagres laget via SAMME vei
  // som annoterings-modalen (onErstattVedlegg). Ny modell (A6): ingen fil og ingen kø. Gammel
  // modell (annotertUri finnes): kø med samme vedleggId, der kappløp-vernet sikrer at
  // annoteringen vinner selv om originalen ennå ikke er ferdig opplastet.
  // Funn 1c (telefontest 2026-10-29): laget og originalen lagres som i skjemaet (byggKameraAnnotering,
  // testet). Vedlegget leses fra ref — callbacken skal være stabil så KameraModal ikke re-rendres.
  const håndterAnnoterKameraBilde = useCallback(
    async (vedleggId: string, lag: AnnoteringsLag, annotertUri?: string) => {
      if (!onErstattVedlegg) return;
      const v = vedleggRef.current.find((x) => x.id === vedleggId);
      if (!annotertUri) {
        // Én fil pr. annotert bilde (A6): ingen ny fil og ingen køoppføring — fotoets egen
        // oppføring tar originalen opp, og laget følger feltet til serveren.
        if (!v) return;
        const { url, felter } = byggNyModellAnnotering(v, lag);
        onErstattVedlegg(vedleggId, url, v.filnavn, felter);
        return;
      }
      const filnavn = `annotert_${Date.now()}.jpg`;
      const lokalSti = await lagreLokaltBilde(annotertUri, filnavn);
      const { felter, beholdLokalSti } = byggKameraAnnotering(v, lag);
      // Rydd pil-kopi: forrige utflatede kopi (rå server-url, ikke originalen) — køen sender den.
      const forrigeUrl = forrigeKopiUrl(v, v ? erstattetVedlegg(v, lokalSti, filnavn, felter) : undefined);
      onErstattVedlegg(vedleggId, lokalSti, filnavn, felter);
      const filstorrelse = await hentFilstorrelse(lokalSti);
      await leggIKoRef.current({
        sjekklisteId,
        oppgaveId: oppgaveIdForKo,
        objektId,
        vedleggId,
        lokalSti,
        filnavn,
        mimeType: "image/jpeg",
        filstorrelse,
        gpsAktivert: false,
        beholdLokalSti,
        forrigeUrl,
      });
    },
    [onErstattVedlegg, sjekklisteId, oppgaveIdForKo, objektId],
  );

  const håndterVelgFil = useCallback(async () => {
    try {
      const resultat = await DocumentPicker.getDocumentAsync({
        type: ["application/pdf", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
        copyToCacheDirectory: true,
      });

      if (resultat.canceled || !resultat.assets[0]) return;

      await new Promise<void>((resolve) => {
        InteractionManager.runAfterInteractions(() => resolve());
      });

      const fil = resultat.assets[0];
      settLasterOpp(true);
      // Feltvedlegg er sensitivt (samme som web-FeltDokumentasjon som sender
      // ?privat=1, og som opplastingskøen som utleder privat fra sjekkliste-/
      // oppgave-/tillegg-/utlegg-id). Dette direktekallet går utenom køen, så
      // privat=true må settes eksplisitt — ellers havner PDF/Word-vedlegg på
      // åpen /uploads/-sti (S1-hull, funnet ved prod-opprydding 2026-08-15).
      const opplastet = await lastOppFil(fil.uri, fil.name, fil.mimeType ?? "application/octet-stream", true);

      onLeggTilVedlegg({
        id: randomUUID(),
        type: "fil",
        url: opplastet.fileUrl,
        filnavn: opplastet.fileName,
        opprettet: new Date().toISOString(),
      });
    } catch {
      Alert.alert(t("feil.tittel"), t("felt.kunneIkkeLasteOpp"));
    } finally {
      settLasterOpp(false);
    }
  }, [onLeggTilVedlegg]);

  const håndterTegningsSkjermbilde = useCallback((bildeUri: string) => {
    settVisTegningsModal(false);
    // Tegnings-skjermbilde lages nå → opptak = nå.
    håndterBilde(bildeUri, undefined, undefined, new Date().toISOString());
  }, [håndterBilde]);

  // Galleri-kobling: velgBilder komprimerer + henter GPS internt og returnerer ferdige
  // BildeResultat i trykk-rekkefølge (orderedSelection) — mates rett inn i håndterBilde
  // (ingen dobbel-komprimering). Sekvensielt (await i løkke), ikke parallelt: hvert
  // håndterBilde tildeler nesteBildeNr — parallelle kall ville race om nummeret.
  const håndterVelgGalleri = useCallback(async () => {
    settLasterOpp(true);
    try {
      const resultater = await velgBilder(10, true, (ferdig, total) =>
        settFremdrift({ ferdig, total }),
      );
      for (const res of resultater) {
        // Galleri: tid og sted fra EXIF (opptak), ikke fra valgtidspunktet.
        // opptakTidspunkt er string (EXIF) eller null (EXIF manglet) — begge sanne.
        await håndterBilde(res.uri, res.gpsLat, res.gpsLng, res.opptakTidspunkt ?? null);
      }
    } catch (feil) {
      // En batch-feil skal si fra, ikke svelges stille (før fanget finally kun
      // spinneren, og en kastet velgBilder forsvant uten spor).
      console.error("[BILDE] Galleri-batch feilet:", feil instanceof Error ? feil.message : feil);
    } finally {
      settLasterOpp(false);
      settFremdrift(null);
    }
  }, [håndterBilde]);

  const valgtVedlegg = vedlegg.find((v) => v.id === valgtVedleggId);

  // Fullskjerm-bildevisning (ORDRE 2026-12-04). «Annoter» der lukker visningen og åpner dagens
  // annotering for bildet når modalen er borte (to modaler oppå hverandre er ustabilt på iOS).
  const bildeVedlegg = vedlegg.filter((v) => v.type === "bilde");
  const [visningIndeks, settVisningIndeks] = useState<number | null>(null);
  const annoterEtterLukkRef = useRef<string | null>(null);
  const visningLukket = useCallback(() => {
    const id = hentAnnoterEtterLukk(annoterEtterLukkRef);
    if (!id) return;
    const v = vedleggRef.current.find((x) => x.id === id);
    if (!v || v.type !== "bilde") return;
    // Samme vei som verktøylinjas Annoter: valgt vedlegg + annoteringsApning.
    tilbakeRef.current = id;
    settValgtVedleggId(id);
    settAnnoteringBilde(annoteringsApning(v).kilde);
  }, []);

  // Runde 40 steg 2 (Kenneth 2026-12-05, mobil følger web): annotering åpnet fra visningen →
  // Ferdig/Avbryt åpner visningen igjen på samme bilde, når annoteringsmodalen er helt borte
  // (iOS: onDismiss; Android melder straks — to modaler oppå hverandre virker ikke på iOS).
  const tilbakeRef = useRef<string | null>(null);
  const annoteringLukket = useCallback(() => {
    settVisningIndeks(tilbakeTilVisning(tilbakeRef, vedleggRef.current.filter((x) => x.type === "bilde")));
  }, []);
  const lukkAnnotering = useCallback(() => {
    settAnnoteringBilde(null);
    if (meldLukketStraks(Platform.OS)) annoteringLukket();
  }, [annoteringLukket]);

  const håndterSlett = useCallback(() => {
    if (!valgtVedleggId) return;
    onFjernVedlegg(valgtVedleggId);
    settValgtVedleggId(null);
  }, [valgtVedleggId, onFjernVedlegg]);

  const håndterAnnoter = useCallback(() => {
    if (!valgtVedlegg || valgtVedlegg.type !== "bilde") return;
    settAnnoteringBilde(annoteringsApning(valgtVedlegg).kilde);
  }, [valgtVedlegg]);

  return (
    <View className="mt-2 gap-2">
      {/* Kommentarfelt — tappbar visning → modal */}
      {!skjulKommentar && (
        <>
          <Pressable
            onPress={() => {
              if (leseModus) return;
              settLokalKommentar(kommentar);
              settVisKommentarModal(true);
            }}
            className={`rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 ${
              leseModus ? "" : ""
            }`}
          >
            <Text
              className={`text-sm ${
                kommentar ? "text-gray-700" : "text-gray-400"
              } ${leseModus ? "text-gray-500" : ""}`}
            >
              {kommentar || t("felt.kommentarPlaceholder")}
            </Text>
          </Pressable>

          <Modal visible={visKommentarModal} animationType="slide" onRequestClose={() => {
            onEndreKommentar(lokalKommentar);
            settVisKommentarModal(false);
          }}>
            <ModalFlate kanter={["top", "bottom"]} className="flex-1 bg-white">
              <KeyboardAvoidingView
                behavior={Platform.OS === "ios" ? "padding" : undefined}
                className="flex-1"
              >
                <View className="flex-row items-center justify-between border-b border-gray-200 bg-[#1e40af] px-4 py-3">
                  <Pressable onPress={() => settVisKommentarModal(false)} hitSlop={8}>
                    <Text className="text-sm font-medium text-white">{t("handling.avbryt")}</Text>
                  </Pressable>
                  <Text className="flex-1 px-3 text-center text-base font-semibold text-white">{t("felt.kommentar")}</Text>
                  <Pressable
                    onPress={() => {
                      onEndreKommentar(lokalKommentar);
                      settVisKommentarModal(false);
                    }}
                    className="rounded-lg bg-white/20 px-4 py-1.5"
                  >
                    <Text className="text-sm font-semibold text-white">{t("felt.ferdig")}</Text>
                  </Pressable>
                </View>
                <TextInput
                  value={lokalKommentar}
                  onChangeText={settLokalKommentar}
                  placeholder={t("felt.skrivKommentar")}
                  multiline
                  autoFocus
                  textAlignVertical="top"
                  className="flex-1 px-4 py-3 text-base text-gray-900"
                />
              </KeyboardAvoidingView>
            </ModalFlate>
          </Modal>
        </>
      )}

      {/* Verktøylinje (kun synlig når vedlegg er valgt) */}
      {!leseModus && valgtVedlegg && (
        <View className="flex-row items-center gap-2">
          {onFlyttVedlegg && (
            <>
              <Pressable
                onPress={() => onFlyttVedlegg(valgtVedlegg.id, "opp")}
                disabled={vedlegg.indexOf(valgtVedlegg) === 0}
                className="flex-row items-center gap-0.5 rounded-lg bg-gray-100 px-2.5 py-1.5"
              >
                <ChevronLeft size={14} color={vedlegg.indexOf(valgtVedlegg) === 0 ? "#d1d5db" : "#374151"} />
              </Pressable>
              <Pressable
                onPress={() => onFlyttVedlegg(valgtVedlegg.id, "ned")}
                disabled={vedlegg.indexOf(valgtVedlegg) === vedlegg.length - 1}
                className="flex-row items-center gap-0.5 rounded-lg bg-gray-100 px-2.5 py-1.5"
              >
                <ChevronRight size={14} color={vedlegg.indexOf(valgtVedlegg) === vedlegg.length - 1 ? "#d1d5db" : "#374151"} />
              </Pressable>
            </>
          )}
          <Pressable
            onPress={håndterSlett}
            className="flex-row items-center gap-1.5 rounded-lg bg-red-50 px-3 py-1.5"
          >
            <Trash2 size={14} color="#ef4444" />
            <Text className="text-xs font-medium text-red-600">{t("handling.slett")}</Text>
          </Pressable>
          {valgtVedlegg.type === "bilde" && (
            <Pressable
              onPress={håndterAnnoter}
              className="flex-row items-center gap-1.5 rounded-lg bg-blue-50 px-3 py-1.5"
            >
              <Pencil size={14} color="#1e40af" />
              <Text className="text-xs font-medium text-blue-700">{t("felt.annoter")}</Text>
            </Pressable>
          )}
        </View>
      )}

      {/* Filmrull — horisontal vedleggliste */}
      {vedlegg.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8 }}
        >
          {vedlegg.map((v) => {
            const erValgt = v.id === valgtVedleggId;
            // Rå privat server-URL (uten sig=) 401-er i visning til data er refetchet. Kilden
            // avgjøres i miniatyrKilde (testet): et annotert vedlegg viser alltid det annoterte
            // bildet (aldri originalen), og AutentisertBilde fornyer en rå URL selv. KUN visning:
            // v.url (det som persisteres) er urørt.
            const bildeUrl = miniatyrKilde(v, AUTH_CONFIG.apiUrl, lokalBildeSti(v.filnavn));
            // Ny modell (url = originalen): laget tegnes oppå som SVG (A4). Gammel modell: intet lag.
            const lag = v.type === "bilde" ? visningsBilde(v).lag : undefined;
            // Opptaks-tid UNDER hvert bilde (Kenneth-vedtak 2026-09-04). Nøkkel-
            // tilstedeværelse skiller som i dokgen: undefined = vedlegg lagd før
            // feltet → vis historisk `opprettet`; null/"" = nytt bilde uten EXIF →
            // «Tidspunkt ikke tilgjengelig»; streng = opptakstidspunktet.
            const opptakTekst =
              v.type !== "bilde"
                ? ""
                : v.opptakTidspunkt === undefined
                  ? (v.opprettet ? formatOpptakKort(v.opprettet) : "")
                  : v.opptakTidspunkt === null || v.opptakTidspunkt === ""
                    ? t("felt.opptakTidMangler")
                    : formatOpptakKort(v.opptakTidspunkt);
            return (
              <Pressable
                key={v.id}
                // ORDRE 2026-12-04 (bildevisning): trykk på et bilde åpner fullskjermvisningen, også i
                // lesemodus. Markeringen (verktøylinja ‹ › Slett Annoter) er uendret, men på langt
                // trykk. Andre vedlegg markeres på trykk som før.
                onPress={() => {
                  if (v.type === "bilde") {
                    settVisningIndeks(visningsIndeks(bildeVedlegg, v.id));
                    return;
                  }
                  if (leseModus) return;
                  settValgtVedleggId(erValgt ? null : v.id);
                }}
                onLongPress={() => {
                  if (leseModus) return;
                  settValgtVedleggId(erValgt ? null : v.id);
                }}
              >
                <View className="w-[72px]">
                {v.type === "bilde" ? (
                  <View className="h-[72px] w-[72px]">
                    <AutentisertBilde
                      fornyKilde="dokument"
                      uri={bildeUrl}
                      className={`h-[72px] w-[72px] rounded-lg ${
                        erValgt ? "border-2 border-blue-500" : ""
                      }`}
                      resizeMode="cover"
                      // Funn C (req 3): et bilde som ikke lar seg laste vises som «finnes, kunne
                      // ikke lastes» — men KUN i terminaltilstand (taket nådd, 404, død lokal sti).
                      // Før satte første onError et klebrig merke pr. vedlegg, så en rå/utløpt URL
                      // aldri fikk fornye seg (telefontest 2026-10-29). Ny uri nullstiller.
                      fallback={
                        <View
                          className={`h-[72px] w-[72px] items-center justify-center rounded-lg bg-gray-100 px-1 ${
                            erValgt ? "border-2 border-blue-500" : "border border-gray-300"
                          }`}
                        >
                          <ImageOff size={20} color="#9ca3af" />
                          <Text className="mt-1 text-center text-[9px] text-gray-500" numberOfLines={2}>
                            {t("felt.vedleggKunneIkkeLastes")}
                          </Text>
                        </View>
                      }
                    />
                    {lag && (
                      <AnnoteringsLagOverlegg lag={lag} tilpasning="cover" innrykk={erValgt ? 2 : 0} hjorneRadius={8} />
                    )}
                    {/* Løpende bildenummer — refererbart i tekst («se bilde 07») */}
                    {v.bildeNr != null && (
                      <View className="absolute left-1 top-1 rounded bg-black/60 px-1">
                        <Text className="text-[10px] font-semibold text-white">
                          {String(v.bildeNr).padStart(2, "0")}
                        </Text>
                      </View>
                    )}
                  </View>
                ) : (
                  <View
                    className={`h-[72px] w-[72px] items-center justify-center rounded-lg bg-gray-100 ${
                      erValgt ? "border-2 border-blue-500" : ""
                    }`}
                  >
                    <FileText size={22} color="#6b7280" />
                    <Text className="mt-1 text-center text-[9px] text-gray-500" numberOfLines={1}>
                      {v.filnavn}
                    </Text>
                  </View>
                )}
                {opptakTekst !== "" && (
                  <Text
                    className="mt-0.5 text-center text-[9px] leading-tight text-gray-500"
                    numberOfLines={2}
                  >
                    {opptakTekst}
                  </Text>
                )}
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
      )}

      {/* Handlingsknapper */}
      {!leseModus && (
        <View className="flex-row gap-2">
          <Pressable
            onPress={() => {
              // Start GPS-henting parallelt med kamera — posisjon er klar når bildet tas
              gpsPromiseRef.current = hentGps();
              settVisKamera(true);
            }}
            disabled={lasterOpp}
            className="flex-1 flex-row items-center justify-center gap-1.5 rounded-lg border border-gray-300 bg-white py-2"
          >
            <Camera size={16} color="#6b7280" />
            <Text className="text-xs text-gray-600">{t("felt.taBilde")}</Text>
          </Pressable>
          <Pressable
            onPress={håndterVelgGalleri}
            disabled={lasterOpp}
            className="flex-1 flex-row items-center justify-center gap-1.5 rounded-lg border border-gray-300 bg-white py-2"
          >
            <Images size={16} color="#6b7280" />
            <Text className="text-xs text-gray-600">{t("felt.galleri")}</Text>
          </Pressable>
          <Pressable
            onPress={håndterVelgFil}
            disabled={lasterOpp}
            className="flex-1 flex-row items-center justify-center gap-1.5 rounded-lg border border-gray-300 bg-white py-2"
          >
            <Paperclip size={16} color="#6b7280" />
            <Text className="text-xs text-gray-600">{t("felt.velgFil")}</Text>
          </Pressable>
          {valgtProsjektId && (
            <Pressable
              onPress={() => settVisTegningsModal(true)}
              disabled={lasterOpp}
              className="flex-1 flex-row items-center justify-center gap-1.5 rounded-lg border border-gray-300 bg-white py-2"
            >
              <Map size={16} color="#6b7280" />
              <Text className="text-xs text-gray-600">{t("felt.tegning")}</Text>
            </Pressable>
          )}
        </View>
      )}

      {lasterOpp && (
        <Text className="text-center text-xs text-gray-400">
          {fremdrift
            ? t("felt.behandlerBilde", { ferdig: fremdrift.ferdig, total: fremdrift.total })
            : t("felt.lasterOppFil")}
        </Text>
      )}

      {/* Felt-badge (D): vedlegg som ennå ligger lokalt kommer ikke med i arkiv/PDF
          før køen har levert. Peker på hvilket felt/rad som mangler noe. */}
      {antallIkkeLastet > 0 && !leseModus && (
        <View
          className={`mt-1 flex-row items-center gap-1 self-start rounded px-2 py-1 ${
            noenFeilerVedvarende ? "bg-amber-50" : "bg-blue-50"
          }`}
        >
          <Text className={`text-xs ${noenFeilerVedvarende ? "text-amber-700" : "text-blue-600"}`}>
            {noenFeilerVedvarende
              ? t("felt.vedleggProverFortsatt", { count: antallIkkeLastet })
              : t("felt.vedleggLastesOpp", { count: antallIkkeLastet })}
          </Text>
        </View>
      )}

      <BildeVisning
        bilder={bildeVedlegg.map((v) => ({
          id: v.id,
          uri: miniatyrKilde(v, AUTH_CONFIG.apiUrl, lokalBildeSti(v.filnavn)),
          lag: visningsBilde(v).lag,
        }))}
        startIndeks={visningIndeks ?? 0}
        synlig={visningIndeks !== null}
        onLukk={() => settVisningIndeks(null)}
        onAnnoter={
          leseModus
            ? undefined
            : (id) => annoterEtterLukk(id, annoterEtterLukkRef, settVisningIndeks)
        }
        onLukket={visningLukket}
      />

      {/* Bildeannotering modal */}
      <Modal
        visible={!!annoteringBilde}
        animationType="slide"
        presentationStyle="fullScreen"
        onDismiss={onDismissFor(Platform.OS, annoteringLukket)}
      >
        {annoteringBilde && (
          <BildeAnnotering
            // Levende URL (RETUR svart gjenåpning): rett etter opplasting er vedleggets URL rå
            // (401); når data er hentet på nytt bærer valgtVedlegg den signerte — BildeAnnotering
            // laster den da. Øyeblikksbildet er reserve hvis vedlegget skulle forsvinne.
            // Redigerbar annotering (2026-10-28): med lag åpnes ORIGINALEN og laget legges på den;
            // uten lag det innbrente bildet (annotert før laget fantes). Kilden følger vedlegget
            // levende, så en rå URL byttes med den signerte når data er hentet på nytt.
            bildeUri={valgtVedlegg ? annoteringsApning(valgtVedlegg).kilde : annoteringBilde}
            lag={valgtVedlegg ? annoteringsApning(valgtVedlegg).lag : undefined}
            medJpeg={valgtVedlegg ? trengerMobilJpeg(valgtVedlegg) : false}
            fornyKilde="dokument"
            onFerdig={async (lag, annotert) => {
              lukkAnnotering();
              if (!annotert) {
                // Én fil pr. annotert bilde (A6): ingen ny fil og ingen køoppføring. Originalen
                // er bildet; laget følger feltet til serveren (en lokal original tas opp av sin
                // egen køoppføring først, `harLokaltVedlegg`).
                if (valgtVedlegg && valgtVedleggId && onErstattVedlegg) {
                  const { url, felter } = byggNyModellAnnotering(valgtVedlegg, lag);
                  onErstattVedlegg(valgtVedleggId, url, valgtVedlegg.filnavn, felter);
                }
                settValgtVedleggId(null);
                return;
              }
              if (valgtVedlegg && valgtVedleggId && onErstattVedlegg) {
                // Erstatt original med annotert bilde (unngår duplikat). .jpg — annoteringen
                // eksporteres nå som JPEG (annoterings-html.ts), ikke PNG (BACKLOG-772).
                const filnavn = `annotert_${Date.now()}.jpg`;
                const lokalSti = await lagreLokaltBilde(annotert, filnavn);
                // Laget + originalen lagres som på web; en lokal original (ikke oppe ennå) holdes i
                // køen og blir originalUrl når den er lastet opp.
                const { felter, beholdLokalSti } = byggMobilAnnotering(valgtVedlegg, lag);
                const forrigeUrl = forrigeKopiUrl(valgtVedlegg, erstattetVedlegg(valgtVedlegg, lokalSti, filnavn, felter));
                onErstattVedlegg(valgtVedleggId, lokalSti, filnavn, felter);
                // Legg i opplastingskø med samme vedlegg-ID
                const filstorrelse = await hentFilstorrelse(lokalSti);
                await leggIKoRef.current({
                  sjekklisteId,
                  oppgaveId: oppgaveIdForKo,
                  objektId,
                  vedleggId: valgtVedleggId,
                  lokalSti,
                  filnavn,
                  mimeType: "image/jpeg",
                  filstorrelse,
                  gpsAktivert: false,
                  beholdLokalSti,
                  forrigeUrl,
                });
                settValgtVedleggId(null);
              } else {
                // Fallback: lag ny (ingen original å erstatte)
                await håndterBilde(annotert);
              }
            }}
            onAvbryt={() => {
              lukkAnnotering();
              settValgtVedleggId(null);
            }}
          />
        )}
      </Modal>

      {/* Kamera modal — alltid i treet, styrt via visible-prop */}
      <KameraModal
        synlig={visKamera}
        onBilde={håndterKameraBilde}
        onAnnoterBilde={håndterAnnoterKameraBilde}
        onLukk={() => settVisKamera(false)}
      />

      {/* Tegnings-skjermbilde modal */}
      <Modal
        visible={visTegningsModal && !!valgtProsjektId}
        animationType="slide"
        presentationStyle="fullScreen"
        onRequestClose={() => settVisTegningsModal(false)}
      >
        {visTegningsModal && valgtProsjektId ? (
          <TegningsSkjermbilde
            prosjektId={valgtProsjektId}
            onFerdig={håndterTegningsSkjermbilde}
            onAvbryt={() => settVisTegningsModal(false)}
          />
        ) : null}
      </Modal>
    </View>
  );
}

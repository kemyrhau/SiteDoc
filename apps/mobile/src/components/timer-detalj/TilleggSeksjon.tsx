import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  View,
  Text,
  Pressable,
  TextInput,
  Modal,
  FlatList,
  Alert,
} from "react-native";
import { TastaturScrollView } from "./TastaturScrollView";
// eslint-disable-next-line no-restricted-imports -- pageSheet (2 modaler i fila) — simulator-målt 2026-08-31: SafeAreaView anvender arkets egen topp-inset (~10 pt), header-kontroller truffbare. fullScreen-feilen gjelder ikke pageSheet.
import { SafeAreaView } from "react-native-safe-area-context";
import { Plus, Trash2, Pencil, X, Check, Camera, ImagePlus, Clock, Split, FileText } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { eq } from "drizzle-orm";
import { randomUUID } from "expo-crypto";
import { hentDatabase } from "../../db/database";
import {
  sheetTilleggLocal,
  tilleggLocal,
  sheetTilleggVedleggLocal,
} from "../../db/schema";
import { finnProsjektLokalt } from "../../services/prosjektKatalog";
import { taBilde, velgBilde } from "../../services/bilde";
import { KVITTERING_KOMPRIMERING, KVITTERING_PDF_MAKS_MB, KVITTERING_PDF_MIME, erKvitteringPdf, radProsjektId } from "@sitedoc/shared";
import { velgKvitteringPdf } from "../../services/kvitteringPdf";
import { KvitteringPdfIkon } from "./KvitteringPdfIkon";
import { lagreLokaltBilde, slettLokaltBilde } from "../../services/lokalBilde";
import { fjernTilleggVedleggServer } from "../../services/bildeRegistrering";
import { useOpplastingsKo } from "../../providers/OpplastingsKoProvider";
import { AUTH_CONFIG } from "../../config/auth";
import { trpc } from "../../lib/trpc";
import { AutentisertBilde } from "../AutentisertBilde";
import { BildeFallback } from "../BildeFallback";
import type { TilleggRad, Tillegg, TimerRad } from "../../types/timer-detalj";
import { ProsjektVelgerModal, ProsjektFelt } from "./ProsjektVelger";
import { VelgerFelt } from "./VelgerFelt";
import { TastaturTekstInput, type TastaturLagre } from "./TastaturFerdig";
import { SplittRadModal } from "./SplittRadModal";
import { skrivLonnstillegg } from "../../services/tilleggUtleggSkriv";
import { useKortLaas, useProsjektkortModus } from "./prosjektkortKontekst";
import { KortLaasFelt } from "./KortLaasFelt";
import { vedleggKilde } from "../../lib/vedleggKilde";
import { LESEMODUS_STIL, LesemodusMelding, LinjeMerke } from "./prosjektkort/LinjeStatus";
import { erLinjeStengt } from "../../utils/radStatus";
import { useBildeLaas } from "./bildeLaas";
import { BehandlerBilde } from "./BehandlerBilde";
import { formaterMengde } from "../../lib/tallformat";
import { slettLinjeLokalt } from "../../services/slettLinjeLokalt";
import { BekreftSlettModal } from "./prosjektkort/BekreftSlettModal";

interface TilleggSeksjonProps {
  sheetId: string;
  organizationId: string;
  projectId: string;
  rader: TilleggRad[];
  redigerbar: boolean;
  /** M2 (S2): kortet har en attestert linje — «+» vises ikke (som web og B118). Standard false. */
  kortStengt?: boolean;
  onEndret: () => void;
  /**
   * ORDRE Tillegg/Utlegg (B2): ?-ikon ved overskriften. Prosjektkortet sender
   * det; dagskortet sender ingenting og ser seksjonen som før.
   */
  hjelpIkon?: ReactNode;
  /**
   * Spec tillegg-utlegg-prosjektkort (B1/T11): kortets lagrede felt på nye rader.
   * Prosjektkortet sender det; dagskortet sender ingenting → `null, null` = arv.
   * M8 (MK5): `kortId` = kortets id, så linja står i DETTE kortet også når to kort har samme
   * prosjekt/byggeplass/underprosjekt. Utelatt = regel 3 (eldste kort med samme nøkkel), som før.
   */
  kortFelt?: { byggeplassId: string | null; externalCostObjectId: string | null; kortId?: string | null };
  /**
   * Kenneth 2026-12-06 («Et tillegg som hører til et prosjekt, kan ikke stå uten jobb … Telefonen
   * får samme regel»): sedelens timerader (dagskortet). Gitt = vinduet krever en timerad i
   * tilleggets prosjekt. Utelatt (prosjektkortet) = som før.
   */
  timerader?: TimerRad[];
  /** Sedelens prosjekt — timerader uten eget prosjekt hører til det. */
  sedelProjectId?: string | null;
  /** «Flytt tillegget først» fra slett-spørsmålet: åpner dette tillegget. */
  aapneRadId?: string | null;
  onAapnet?: () => void;
}

export function TilleggSeksjon({
  sheetId,
  organizationId,
  projectId,
  rader,
  redigerbar,
  kortStengt = false,
  onEndret,
  hjelpIkon,
  kortFelt,
  timerader,
  sedelProjectId = null,
  aapneRadId = null,
  onAapnet,
}: TilleggSeksjonProps) {
  const { t } = useTranslation();
  const kortModus = useProsjektkortModus();
  const [visModal, setVisModal] = useState(false);
  const [redigerRadId, setRedigerRadId] = useState<string | null>(null);
  // P2 (arbeider-splitt): raden som splittes (kun draft/returned via redigerbar).
  const [splittRadId, setSplittRadId] = useState<string | null>(null);
  useEffect(() => {
    if (!aapneRadId) return;
    setRedigerRadId(aapneRadId);
    setVisModal(true);
    onAapnet?.();
  }, [aapneRadId, onAapnet]);

  const leggTil = useCallback(
    (
      radProjectId: string,
      tilleggId: string,
      antall: number,
      kommentar: string | null,
      sheetTimerId?: string | null,
    ) => {
      const db = hentDatabase();
      if (!db) return;
      skrivLonnstillegg(
        db,
        sheetId,
        {
          lokalId: randomUUID(),
          projectId: radProjectId,
          tilleggId,
          antall,
          kommentar,
          byggeplassId: kortFelt?.byggeplassId ?? null,
          externalCostObjectId: kortFelt?.externalCostObjectId ?? null,
          // M8: kortets id når linja føres på kortets eget prosjekt.
          ...(kortFelt?.kortId && radProjectId === projectId ? { kortId: kortFelt.kortId } : {}),
          ...(sheetTimerId ? { sheetTimerId } : {}),
        },
        Date.now(),
      );
      onEndret();
    },
    [sheetId, projectId, onEndret, kortFelt?.byggeplassId, kortFelt?.externalCostObjectId, kortFelt?.kortId],
  );

  const oppdater = useCallback(
    (
      radId: string,
      radProjectId: string,
      tilleggId: string,
      antall: number,
      kommentar: string | null,
      sheetTimerId?: string | null,
    ) => {
      const db = hentDatabase();
      if (!db) return;
      // Byggeplass/underprosjekt hører til prosjektet: bytte prosjekt (kun mulig
      // på dagskortet) nuller dem, så raden arver fra sedelen igjen.
      const prosjektByttet = rader.find((r) => r.id === radId)?.projectId !== radProjectId;
      db.update(sheetTilleggLocal)
        .set({
          projectId: radProjectId,
          tilleggId,
          antall,
          kommentar,
          ...(prosjektByttet ? { byggeplassId: null, externalCostObjectId: null } : {}),
          ...(sheetTimerId !== undefined ? { sheetTimerId } : {}),
          sistEndretLokalt: Date.now(),
        })
        .where(eq(sheetTilleggLocal.id, radId))
        .run();
      onEndret();
    },
    [onEndret, rader],
  );

  const fjern = useCallback(
    (radId: string) => {
      const db = hentDatabase();
      if (!db) return;
      // S-A: linje + tombstone atomisk. ORDRE 2026-12-08: vedlegg og kø går med.
      const filer = slettLinjeLokalt(db, { type: "tillegg", sheetId, radId, naa: Date.now() });
      onEndret();
      for (const f of filer) void slettLokaltBilde(f);
    },
    [onEndret, sheetId],
  );

  return (
    <View className="mt-4">
      <View className="flex-row items-center justify-between border-b border-gray-200 bg-white px-4 py-2">
        <View className="flex-row items-center gap-2">
          <Text className="text-sm font-semibold uppercase tracking-wide text-gray-700">
            {t("timer.kol.tillegg")}
          </Text>
          {hjelpIkon}
        </View>
        {redigerbar && !kortStengt && (
          <Pressable
            onPress={() => {
              setRedigerRadId(null);
              setVisModal(true);
            }}
            hitSlop={8}
            className="rounded-full bg-blue-600 p-1.5"
          >
            <Plus size={14} color="#ffffff" />
          </Pressable>
        )}
      </View>
      {rader.length === 0 ? (
        <View className="bg-white px-4 py-6">
          <Text className="text-center text-sm text-gray-400">
            {t("timer.ingenTilleggRader")}
          </Text>
        </View>
      ) : (
        rader.map((rad) => (
          <TilleggRadVis
            key={rad.id}
            rad={rad}
            redigerbar={redigerbar}
            laast={redigerbar && erLinjeStengt(rad.attestertStatus)}
            onRediger={() => {
              setRedigerRadId(rad.id);
              setVisModal(true);
            }}
            onSplitt={() => setSplittRadId(rad.id)}
            onSlett={() => fjern(rad.id)}
          />
        ))
      )}

      {visModal && (
        <TilleggRadModal
          eksisterendeRad={
            redigerRadId
              ? rader.find((r) => r.id === redigerRadId) ?? null
              : null
          }
          organizationId={organizationId}
          defaultProjectId={projectId}
          lesemodus={erLinjeStengt(rader.find((r) => r.id === redigerRadId)?.attestertStatus)}
          timerader={timerader}
          sedelProjectId={sedelProjectId}
          onLagre={(radProjectId, tilleggId, antall, kommentar, sheetTimerId) => {
            if (redigerRadId) {
              oppdater(redigerRadId, radProjectId, tilleggId, antall, kommentar, sheetTimerId);
            } else {
              leggTil(radProjectId, tilleggId, antall, kommentar, sheetTimerId);
            }
            setVisModal(false);
            setRedigerRadId(null);
          }}
          onLukk={() => {
            setVisModal(false);
            setRedigerRadId(null);
          }}
        />
      )}

      {/* P2 (arbeider-splitt): ren lokal Drizzle-splitt av valgt tillegg-rad. */}
      {splittRadId &&
        (() => {
          const rad = rader.find((r) => r.id === splittRadId);
          if (!rad) return null;
          return (
            <SplittRadModal
              radType="tillegg"
              original={rad}
              organizationId={organizationId}
              onLagret={() => {
                setSplittRadId(null);
                onEndret();
              }}
              onLukk={() => setSplittRadId(null)}
            />
          );
        })()}
    </View>
  );
}

function TilleggRadVis({
  rad,
  redigerbar,
  laast = false,
  onRediger,
  onSplitt,
  onSlett,
}: {
  rad: TilleggRad;
  redigerbar: boolean;
  /** M2 S3: attestert linje på redigerbar dag i dagskort-modus. Standard av = som før. */
  laast?: boolean;
  onRediger: () => void;
  onSplitt: () => void;
  onSlett: () => void;
}) {
  const { t } = useTranslation();
  // ORDRE 2026-12-08 (FASIT «jeg slettet ingen kort»): søppelbøtta spør i modal før sletting, som web.
  const [bekreftSlett, setBekreftSlett] = useState(false);
  const tillegg = useMemo(() => {
    const db = hentDatabase();
    if (!db) return null;
    const treff = db
      .select()
      .from(tilleggLocal)
      .where(eq(tilleggLocal.id, rad.tilleggId))
      .all()[0];
    return treff ?? null;
  }, [rad.tilleggId]);

  // Funn #2: antall kvittering-vedlegg på raden (synlighets-indikator).
  // o13 (Kenneth 2026-12-05): leses ved hver tegning, ikke memoisert på rad.id — et vedlegg
  // lagt til i vinduet endrer ikke rad.id, og 📷 viste 0 til kortet ble åpnet på nytt. Raden
  // tegnes på nytt når vinduet lukkes.
  const antallVedlegg = (() => {
    const db = hentDatabase();
    if (!db) return 0;
    return db
      .select({ id: sheetTilleggVedleggLocal.id })
      .from(sheetTilleggVedleggLocal)
      .where(eq(sheetTilleggVedleggLocal.sheetTilleggId, rad.id))
      .all().length;
  })();

  // M2 / B120 A: i prosjektkort-modus er en attestert linje stengt — ingen blyant, deling eller
  // søppelkasse; et trykk åpner vinduet som lesevindu. S3 (Kenneth 2026-12-02 «ja»): i dagskort-modus
  // det samme på en returnert dag (`laast`, standard av).
  const kortModus = useProsjektkortModus();
  const stengt = (kortModus && erLinjeStengt(rad.attestertStatus)) || laast;
  const navn = tillegg?.navn ?? rad.tilleggId;
  return (
    <>
    <Pressable
      disabled={!stengt}
      onPress={onRediger}
      className="flex-row items-center gap-2 border-b border-gray-100 bg-white px-4 py-3"
    >
      <View className="flex-1">
        <Text className="text-base text-gray-900">
          {navn}
        </Text>
        {(kortModus || laast) && <LinjeMerke attestertStatus={rad.attestertStatus} korrigertAv={rad.korrigertAv} />}
        {rad.kommentar && (
          <Text className="text-xs text-gray-500">{rad.kommentar}</Text>
        )}
        {antallVedlegg > 0 && (
          <View className="mt-0.5 flex-row items-center gap-1">
            <Camera size={11} color="#9ca3af" />
            <Text className="text-xs text-gray-500">{antallVedlegg}</Text>
          </View>
        )}
      </View>
      <Text className="font-mono text-base text-gray-900">{formaterMengde(rad.antall)}</Text>
      {redigerbar && !stengt && (
        <View className="flex-row gap-1">
          <Pressable
            onPress={onRediger}
            hitSlop={8}
            className="rounded p-1.5 active:bg-gray-100"
          >
            <Pencil size={16} color="#6b7280" />
          </Pressable>
          <Pressable
            onPress={onSplitt}
            hitSlop={8}
            className="rounded p-1.5 active:bg-gray-100"
          >
            <Split size={16} color="#6b7280" />
          </Pressable>
          <Pressable
            onPress={() => setBekreftSlett(true)}
            hitSlop={8}
            className="rounded p-1.5 active:bg-red-50"
          >
            <Trash2 size={16} color="#dc2626" />
          </Pressable>
        </View>
      )}
    </Pressable>
      <BekreftSlettModal
        synlig={bekreftSlett}
        tittel={t("timer.slettRad.tittel")}
        tekst={t("timer.slettRad.tekst", { navn })}
        bekreftTekst={t("timer.fjernTimerRad.bekreftRad")}
        onAvbryt={() => setBekreftSlett(false)}
        onBekreft={() => { setBekreftSlett(false); onSlett(); }}
      />
    </>
  );
}

type LokaltTilleggVedlegg = typeof sheetTilleggVedleggLocal.$inferSelect;

/**
 * Én kvittering-miniatyr. S1 Fase 1: server-vedlegg bor under /uploads/privat/
 * og serveres signatur-KUN. Bildeforespørselen bærer Bearer via `AutentisertBilde`
 * (mobilens motstykke til webs cookie-bårne <img>), så når den lokale filen er
 * borte (slettet etter opplasting) hentes en kortlevd signert URL via
 * `signerTilleggVedlegg` og vises autentisert. Lokal fil foretrekkes (offline/nett-fri
 * + sparer round-trip). Uten nett + uten lokal fil vises ingenting (degraderer).
 */
function VedleggBilde({
  v,
  redigerbar,
  onFjern,
}: {
  v: LokaltTilleggVedlegg;
  redigerbar: boolean;
  onFjern: (v: LokaltTilleggVedlegg) => void;
}) {
  const { t } = useTranslation();
  // Telefontest A funn 2: server-URL vinner over en lokal sti (fila slettes etter opplasting).
  const kilde = vedleggKilde(v);
  const signert = trpc.timer.dagsseddel.signerTilleggVedlegg.useQuery(
    { vedleggId: v.id },
    { enabled: kilde.signer },
  );
  const uri = kilde.lokal
    ? kilde.lokal
    : signert.data?.url
      ? `${AUTH_CONFIG.apiUrl}${signert.data.url}`
      : undefined;

  return (
    <View className="relative">
      {erKvitteringPdf(v.mimeType) ? (
        <KvitteringPdfIkon uri={uri} className="h-20 w-20" tilgjengelighetsnavn={t("timer.vedlegg.aapnePdf")} />
      ) : uri && (
        <AutentisertBilde
          fornyKilde="tilleggVedlegg"
          uri={uri}
          className="h-20 w-20 rounded-lg bg-gray-100"
          fallback={<BildeFallback className="h-20 w-20" />}
        />
      )}
      {!v.serverUrl && (
        <View className="absolute bottom-0 left-0 right-0 flex-row items-center justify-center gap-1 rounded-b-lg bg-black/50 py-0.5">
          <Clock size={10} color="#ffffff" />
          <Text className="text-[10px] text-white">
            {t("timer.vedlegg.venterOpplasting")}
          </Text>
        </View>
      )}
      {redigerbar && (
        <Pressable
          onPress={() => onFjern(v)}
          hitSlop={8}
          className="absolute -right-2 -top-2 rounded-full bg-red-600 p-1"
        >
          <X size={12} color="#ffffff" />
        </Pressable>
      )}
    </View>
  );
}

/**
 * Funn #2: kvittering-vedlegg på en tillegg-rad. Krever en lagret rad (id).
 * Offline-først: bildet tas + komprimeres (300–400 KB) + lagres lokalt, legges
 * i opplastings-køen, og synkes når nett er tilbake. «Venter på opplasting»
 * vises til `serverUrl` er satt.
 */
function VedleggSeksjon({
  sheetTilleggId,
  redigerbar,
}: {
  sheetTilleggId: string;
  redigerbar: boolean;
}) {
  const { t } = useTranslation();
  const { leggIKo, registrerTilleggVedleggCallback } = useOpplastingsKo();
  const [refreshKey, setRefreshKey] = useState(0);
  // o13 pkt. 4: synkron lås + «Behandler bildet …» fra trykk til miniatyren ligger i lista.
  const { behandler: arbeider, kjor } = useBildeLaas();

  const vedlegg = useMemo<LokaltTilleggVedlegg[]>(() => {
    const db = hentDatabase();
    if (!db) return [];
    return db
      .select()
      .from(sheetTilleggVedleggLocal)
      .where(eq(sheetTilleggVedleggLocal.sheetTilleggId, sheetTilleggId))
      .all();
    // refreshKey bumpes ved capture/fjern/kø-fullført
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheetTilleggId, refreshKey]);

  // Live-oppdatering når køen fullfører en opplasting (serverUrl settes).
  useEffect(
    () => registrerTilleggVedleggCallback(() => setRefreshKey((k) => k + 1)),
    [registrerTilleggVedleggCallback],
  );

  const leggVed = useCallback(
    (kilde: "kamera" | "galleri" | "pdf") =>
      kjor(async () => {
        // PDF (Kenneth 2026-12-05 «Ja»): urørt, under grensen; bilder komprimeres.
        let res: { uri: string; filstorrelse: number; gpsLat?: number; gpsLng?: number } | null;
        if (kilde === "pdf") {
          const pdf = await velgKvitteringPdf();
          if (pdf && "feil" in pdf) {
            Alert.alert(t("timer.vedlegg.tittel"), t("timer.vedlegg.pdfForStor", { maks: KVITTERING_PDF_MAKS_MB }));
            return;
          }
          res = pdf;
        } else {
          res = kilde === "kamera" ? await taBilde(true, KVITTERING_KOMPRIMERING) : await velgBilde(true, KVITTERING_KOMPRIMERING);
        }
        if (!res) return;
        const db = hentDatabase();
        if (!db) return;
        const vedleggId = randomUUID();
        const mimeType = kilde === "pdf" ? KVITTERING_PDF_MIME : "image/jpeg";
        const filnavn = `kvittering-${vedleggId}.${kilde === "pdf" ? "pdf" : "jpg"}`;
        const lokalSti = await lagreLokaltBilde(res.uri, filnavn);
        db.insert(sheetTilleggVedleggLocal)
          .values({
            id: vedleggId,
            sheetTilleggId,
            lokalSti,
            serverUrl: null,
            filnavn,
            mimeType,
            filstorrelse: res.filstorrelse,
            sistEndretLokalt: Date.now(),
          })
          .run();
        await leggIKo({
          sheetTilleggId,
          objektId: sheetTilleggId,
          vedleggId,
          lokalSti,
          filnavn,
          mimeType,
          filstorrelse: res.filstorrelse,
          gpsLat: res.gpsLat,
          gpsLng: res.gpsLng,
          gpsAktivert: kilde !== "pdf",
        });
        setRefreshKey((k) => k + 1);
      }),
    [sheetTilleggId, leggIKo, t, kjor],
  );

  const fjern = useCallback(async (v: LokaltTilleggVedlegg) => {
    const db = hentDatabase();
    if (!db) return;
    db.delete(sheetTilleggVedleggLocal)
      .where(eq(sheetTilleggVedleggLocal.id, v.id))
      .run();
    if (v.lokalSti) await slettLokaltBilde(v.lokalSti);
    if (v.serverUrl) fjernTilleggVedleggServer(v.id).catch(() => {});
    setRefreshKey((k) => k + 1);
  }, []);

  return (
    <View>
      <Text className="mb-1 text-sm font-medium text-gray-700">
        {t("timer.vedlegg.tittel")}
      </Text>
      {arbeider && <BehandlerBilde />}
      {vedlegg.length === 0 ? (
        !arbeider && (
          <Text className="mb-2 text-xs text-gray-400">
            {t("timer.vedlegg.ingen")}
          </Text>
        )
      ) : (
        <View className="mb-2 flex-row flex-wrap gap-2">
          {vedlegg.map((v) => (
            <VedleggBilde
              key={v.id}
              v={v}
              redigerbar={redigerbar}
              onFjern={fjern}
            />
          ))}
        </View>
      )}
      {redigerbar && (
        <View className="flex-row gap-2">
          <Pressable
            onPress={() => leggVed("kamera")}
            disabled={arbeider}
            className="flex-1 flex-row items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white py-3 active:bg-gray-50"
          >
            <Camera size={18} color="#1e40af" />
            <Text className="text-sm font-medium text-sitedoc-primary">
              {t("timer.vedlegg.leggTil")}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => leggVed("galleri")}
            disabled={arbeider}
            className="rounded-lg border border-gray-300 bg-white px-4 py-3 active:bg-gray-50"
          >
            <ImagePlus size={18} color="#1e40af" />
          </Pressable>
          <Pressable
            onPress={() => leggVed("pdf")}
            disabled={arbeider}
            accessibilityLabel={t("timer.vedlegg.leggTilPdf")}
            className="rounded-lg border border-gray-300 bg-white px-4 py-3 active:bg-gray-50"
          >
            <FileText size={18} color="#1e40af" />
          </Pressable>
        </View>
      )}
    </View>
  );
}

export function TilleggRadModal({
  lesemodus = false,
  eksisterendeRad,
  organizationId,
  defaultProjectId,
  onLagre,
  onLukk,
  timerader,
  sedelProjectId = null,
}: {
  eksisterendeRad: TilleggRad | null;
  organizationId: string;
  defaultProjectId: string;
  onLagre: (
    projectId: string,
    tilleggId: string,
    antall: number,
    kommentar: string | null,
    /** Valgt timerad (dagskortet); `undefined` = ingen velger (prosjektkortet, Bekreft dag). */
    sheetTimerId?: string | null,
  ) => void;
  /** Kenneth 2026-12-06: sedelens timerader — gitt = timerad påkrevd (se TilleggSeksjon). */
  timerader?: TimerRad[];
  sedelProjectId?: string | null;
  /** M2 / B120 A: attestert linje — samme vindu med grå felt, uten «Lagre», «Slett» og radhandlinger,
   *  og serverens melding øverst. Standard false = som før (dagskortet sender den aldri). */
  lesemodus?: boolean;
  onLukk: () => void;
}) {
  const { t } = useTranslation();
  // Prosjektkortet: prosjekt, byggeplass og underprosjekt er kortets — låst (spec § 5).
  const kortLaas = useKortLaas();
  const [valgtProjectId, setValgtProjectId] = useState<string>(
    eksisterendeRad?.projectId ?? defaultProjectId,
  );
  const [valgtTilleggId, setValgtTilleggId] = useState<string>(
    eksisterendeRad?.tilleggId ?? "",
  );
  const [antall, setAntall] = useState<string>(
    eksisterendeRad?.antall ? eksisterendeRad.antall.toFixed(2) : "1",
  );
  const [kommentar, setKommentar] = useState<string>(
    eksisterendeRad?.kommentar ?? "",
  );
  const [feil, setFeil] = useState<string | null>(null);
  const [visVelger, setVisVelger] = useState(false);
  const [visProsjektVelger, setVisProsjektVelger] = useState(false);

  const valgtProsjekt = useMemo(() => {
    return valgtProjectId ? finnProsjektLokalt(valgtProjectId) : null;
  }, [valgtProjectId]);
  // Kenneth 2026-12-06 («Et tillegg som hører til et prosjekt, kan ikke stå uten jobb»): i dagskortet
  // føres tillegget mot en timerad i prosjektet — forvalgt den siste. Et eldre tillegg uten timerad
  // kan rettes uten å kobles så lenge prosjektet står (serveren håndhever det samme).
  // KØ V5: et tillegg uten prosjekt (ført på web) står på kursreisen. Telefonen viser det under
  // sedelens prosjekt; den lagrede reisen uten prosjekt står derfor i lista, så koblingen beholdes
  // gjennom synken.
  const lagretTimerad = eksisterendeRad?.sheetTimerId ?? null;
  const prosjektTimerader = useMemo(
    () =>
      (timerader ?? [])
        .filter(
          (r) =>
            r.attestertStatus !== "erstattet" &&
            (radProsjektId(r, { projectId: sedelProjectId }) === valgtProjectId ||
              (!!r.utenProsjekt && !!r.erReise && r.id === lagretTimerad)),
        )
        .sort((a, b) => (a.fraTid ?? "").localeCompare(b.fraTid ?? "")),
    [timerader, sedelProjectId, valgtProjectId, lagretTimerad],
  );
  const [egenTimerad, setEgenTimerad] = useState<string | null | undefined>(undefined);
  const valgtTimeradId: string =
    egenTimerad !== undefined
      ? (egenTimerad ?? "")
      : eksisterendeRad
        ? (lagretTimerad && prosjektTimerader.some((r) => r.id === lagretTimerad) ? lagretTimerad : "")
        : (prosjektTimerader[prosjektTimerader.length - 1]?.id ?? "");
  const gammelUtenTimerad =
    !!eksisterendeRad && !eksisterendeRad.sheetTimerId && (eksisterendeRad.projectId ?? defaultProjectId) === valgtProjectId;
  const manglerTimerad = !!timerader && !!valgtProjectId && !valgtTimeradId && !gammelUtenTimerad;
  const tilleggKnapper = useMemo(() => {
    const liste = hentAktiveTillegg();
    return liste.length > 0 && liste.length <= TILLEGG_KNAPPER_MAKS ? liste : null;
  }, []);

  const valgtTillegg = useMemo(() => {
    if (!valgtTilleggId) return null;
    const db = hentDatabase();
    if (!db) return null;
    return (
      db
        .select()
        .from(tilleggLocal)
        .where(eq(tilleggLocal.id, valgtTilleggId))
        .all()[0] ?? null
    );
  }, [valgtTilleggId]);

  function lagre() {
    setFeil(null);
    if (!valgtProjectId) {
      setFeil(t("timer.feil.prosjektPaakrevd"));
      return;
    }
    if (!valgtTilleggId) {
      setFeil(t("timer.feil.tilleggPaakrevd"));
      return;
    }
    const tall = parseFloat(antall.replace(",", "."));
    if (isNaN(tall) || tall <= 0) {
      setFeil(t("timer.feil.ugyldigAntall"));
      return;
    }
    if (manglerTimerad) {
      setFeil(prosjektTimerader.length > 0 ? t("timer.tillegg.timeradPaakrevd") : t("timer.tillegg.timeradPaakrevdIngen"));
      return;
    }
    onLagre(
      valgtProjectId,
      valgtTilleggId,
      tall,
      kommentar.trim() || null,
      timerader ? (valgtTimeradId || null) : undefined,
    );
  }

  // R33-T: skjemaets Lagre i linja over hvert tekstfelts tastatur (TastaturTekstInput).
  const tastaturLagre: TastaturLagre | undefined = lesemodus ? undefined : { onPress: lagre };
  return (
    <Modal
      visible={true}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onLukk}
    >
      <SafeAreaView className="flex-1 bg-white" edges={["top"]}>
        <View className="flex-row items-center gap-2 border-b border-gray-200 px-4 py-3">
          <Text className="flex-1 text-lg font-semibold text-gray-900">
            {eksisterendeRad ? t("timer.rediger.tillegg") : t("timer.tilfoy.tillegg")}
          </Text>
          <Pressable onPress={onLukk} hitSlop={12}>
            <X size={24} color="#1f2937" />
          </Pressable>
        </View>

        <TastaturScrollView
          className="flex-1"
          contentContainerClassName="p-4 gap-4"
        >
          {lesemodus && <LesemodusMelding />}
          <View pointerEvents={lesemodus ? "none" : "auto"} className="gap-4" style={lesemodus ? LESEMODUS_STIL : undefined}>
          <View>
            <Text className="mb-1 text-sm font-medium text-gray-700">
              {t("timer.felt.prosjekt")} *
            </Text>
            <ProsjektFelt
              prosjektNavn={valgtProsjekt?.name ?? null}
              onTrykk={() => setVisProsjektVelger(true)}
              laast={!!kortLaas}
            />
          </View>
          {kortLaas && valgtProjectId && <KortLaasFelt projectId={valgtProjectId} kortLaas={kortLaas} />}

          <View>
            <Text className="mb-1 text-sm font-medium text-gray-700">
              {t("timer.felt.tillegg")} *
            </Text>
            {tilleggKnapper ? (
              <View className="flex-row flex-wrap gap-2">
                {tilleggKnapper.map((tl) => {
                  const valgt = tl.id === valgtTilleggId;
                  return (
                    <Pressable
                      key={tl.id}
                      onPress={() => setValgtTilleggId(tl.id)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: valgt }}
                      className={`min-h-[44px] justify-center rounded-lg border px-4 py-2 ${
                        valgt ? "border-blue-600 bg-blue-600" : "border-gray-300 bg-white"
                      }`}
                    >
                      <Text className={`text-base ${valgt ? "font-semibold text-white" : "text-gray-900"}`}>
                        {tl.navn}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : (
              <VelgerFelt
                verdi={valgtTillegg?.navn ?? null}
                placeholder={t("timer.velgTillegg")}
                onPress={() => setVisVelger(true)}
              />
            )}
          </View>

          <View>
            <Text className="mb-1 text-sm font-medium text-gray-700">
              {t("timer.felt.antall")} *
            </Text>
            <TastaturTekstInput
              value={antall}
              onChangeText={setAntall}
              keyboardType="decimal-pad"
              tastaturLagre={tastaturLagre}
              className="rounded-lg border border-gray-300 bg-white px-3 py-3 text-base text-gray-900"
            />
          </View>

          <View>
            <Text className="mb-1 text-sm font-medium text-gray-700">
              {t("timer.felt.kommentar")}
            </Text>
            <TastaturTekstInput
              value={kommentar}
              onChangeText={setKommentar}
              tastaturLagre={tastaturLagre}
              multiline
              numberOfLines={3}
              className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-base text-gray-900"
              style={{ textAlignVertical: "top", minHeight: 80 }}
            />
          </View>

          {/* Funn #2: kvittering-vedlegg — kun på lagret rad (krever id). For ny
              rad vises en hint om å lagre først. */}
          {eksisterendeRad ? (
            <VedleggSeksjon sheetTilleggId={eksisterendeRad.id} redigerbar={true} />
          ) : (
            <View>
              <Text className="mb-1 text-sm font-medium text-gray-700">
                {t("timer.vedlegg.tittel")}
              </Text>
              <Text className="text-xs text-gray-400">
                {t("timer.vedlegg.lagreForst")}
              </Text>
            </View>
          )}

          {timerader && (
            <View testID="tillegg-timerad-felt">
              <Text className="mb-1 text-sm font-medium text-gray-700">
                {t("timer.felt.timerad")}{gammelUtenTimerad ? "" : " *"}
              </Text>
              {prosjektTimerader.length === 0 ? (
                <Text className="text-sm text-amber-700">{t("timer.tillegg.timeradPaakrevdIngen")}</Text>
              ) : (
                <View className="gap-2">
                  {gammelUtenTimerad && !valgtTimeradId && (
                    <Text testID="tillegg-mangler-timerad" className="text-xs font-semibold text-amber-800">
                      {t("timer.vare.manglerTimerad")}
                    </Text>
                  )}
                  {prosjektTimerader.map((r) => {
                    const v = { fra: r.fraTid ?? "", til: r.tilTid ?? "", timer: Number(r.timer) };
                    const valgt = r.id === valgtTimeradId;
                    return (
                      <Pressable
                        key={r.id}
                        testID={`tillegg-timerad-${r.id}`}
                        onPress={() => setEgenTimerad(r.id)}
                        className={`rounded-lg border px-3 py-2 ${valgt ? "border-blue-600 bg-blue-50" : "border-gray-300 bg-white"}`}
                      >
                        <Text className={`text-sm ${valgt ? "font-semibold text-blue-700" : "text-gray-900"}`}>
                          {r.erReise ? t("timer.timeradValg.reise", v) : t("timer.maskinTimerad.valg", v)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              )}
            </View>
          )}

          {feil && <Text className="text-sm text-red-600">{feil}</Text>}

          {!lesemodus && (
          <Pressable
            onPress={lagre}
            className="mt-4 items-center rounded-lg bg-blue-600 px-6 py-4 active:bg-blue-700"
          >
            <Text className="text-base font-semibold text-white">
              {t("handling.lagre")}
            </Text>
          </Pressable>
          )}
          </View>
        </TastaturScrollView>

        {visVelger && (
          <TilleggVelgerModal
            valgtId={valgtTilleggId}
            onVelg={(id) => {
              setValgtTilleggId(id);
              setVisVelger(false);
            }}
            onLukk={() => setVisVelger(false)}
          />
        )}

        {visProsjektVelger && (
          <ProsjektVelgerModal
            organizationId={organizationId}
            valgtId={valgtProjectId}
            onVelg={(id) => {
              setValgtProjectId(id);
              setVisProsjektVelger(false);
            }}
            onLukk={() => setVisProsjektVelger(false)}
          />
        )}
      </SafeAreaView>
    </Modal>
  );
}

/** Firmaets aktive tillegg (lokal katalog) — felles for knappene og velgeren. */
function hentAktiveTillegg(): Tillegg[] {
  const db = hentDatabase();
  if (!db) return [];
  return db.select().from(tilleggLocal).where(eq(tilleggLocal.aktiv, true)).all();
}

/**
 * R33-T (Kenneth 2026-12-03, «tillegg velges med knapper»): ved så mange valg står
 * de som knapper rett i skjemaet — ett trykk, ingen egen velger. Flere valg → velgeren
 * med søk som før.
 */
export const TILLEGG_KNAPPER_MAKS = 7;

function TilleggVelgerModal({
  valgtId,
  onVelg,
  onLukk,
}: {
  valgtId: string;
  onVelg: (id: string) => void;
  onLukk: () => void;
}) {
  const { t } = useTranslation();
  const [sok, setSok] = useState("");

  const tilleggListe = useMemo<Tillegg[]>(hentAktiveTillegg, []);

  const filtrert = useMemo(() => {
    if (!sok.trim()) return tilleggListe;
    const q = sok.toLowerCase();
    return tilleggListe.filter(
      (l) =>
        l.navn.toLowerCase().includes(q) ||
        (l.kode ?? "").toLowerCase().includes(q),
    );
  }, [tilleggListe, sok]);

  return (
    <Modal
      visible={true}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onLukk}
    >
      <SafeAreaView className="flex-1 bg-white" edges={["top"]}>
        <View className="flex-row items-center gap-2 border-b border-gray-200 px-4 py-3">
          <Text className="flex-1 text-lg font-semibold text-gray-900">
            {t("timer.velgTillegg")}
          </Text>
          <Pressable onPress={onLukk} hitSlop={12}>
            <X size={24} color="#1f2937" />
          </Pressable>
        </View>
        {tilleggListe.length > TILLEGG_KNAPPER_MAKS && (
          <View className="border-b border-gray-200 px-4 py-2">
            <TextInput
              value={sok}
              onChangeText={setSok}
              placeholder={t("handling.sok")}
              className="rounded bg-gray-100 px-3 py-2 text-base"
            />
          </View>
        )}
        <FlatList
          data={filtrert}
          keyExtractor={(item) => item.id}
          automaticallyAdjustKeyboardInsets
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => (
            <Pressable
              onPress={() => onVelg(item.id)}
              className={`flex-row items-center border-b border-gray-100 px-4 py-3 ${
                item.id === valgtId ? "bg-blue-50" : ""
              }`}
            >
              <View className="flex-1">
                <Text className="text-base text-gray-900">{item.navn}</Text>
                <Text className="text-xs text-gray-500">
                  {[item.kode, item.type].filter(Boolean).join(" · ")}
                </Text>
              </View>
              {item.id === valgtId && <Check size={18} color="#1e40af" />}
            </Pressable>
          )}
          ListEmptyComponent={() => (
            <View className="px-4 py-8">
              <Text className="text-center text-gray-500">
                {t("timer.ingenTillegg")}
              </Text>
            </View>
          )}
        />
      </SafeAreaView>
    </Modal>
  );
}

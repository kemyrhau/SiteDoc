import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  View,
  Text,
  Pressable,
  TextInput,
  Modal,
  FlatList,
  Image,
} from "react-native";
import { TastaturScrollView } from "./TastaturScrollView";
// eslint-disable-next-line no-restricted-imports -- pageSheet (2 modaler i fila) — simulator-målt 2026-08-31: SafeAreaView anvender arkets egen topp-inset (~10 pt), header-kontroller truffbare. fullScreen-feilen gjelder ikke pageSheet.
import { SafeAreaView } from "react-native-safe-area-context";
import { Plus, Trash2, Pencil, X, Check, Camera, ImagePlus, Clock, FileText } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { eq } from "drizzle-orm";
import { randomUUID } from "expo-crypto";
import {
  krevesBelop,
  kreverKvittering,
  baeresAvSheetUtlegg,
  type UtleggOrdning,
} from "@sitedoc/shared";
import { hentDatabase } from "../../db/database";
import {
  dagsseddelLocal,
  sheetUtleggLocal,
  sheetUtleggVedleggLocal,
} from "../../db/schema";
import {
  hentUtleggskategorierLokalt,
  finnUtleggskategoriLokalt,
  utledOrdningLokalt,
  utledOrdningOgKildeLokalt,
} from "../../services/timerKatalog";
import { erKvitteringPdf } from "@sitedoc/shared";
import { hentKvittering, type KvitteringKilde } from "../../services/hentKvittering";
import { KvitteringPdfIkon } from "./KvitteringPdfIkon";
import { lagreLokaltBilde, slettLokaltBilde } from "../../services/lokalBilde";
import { fjernUtleggVedleggServer } from "../../services/bildeRegistrering";
import { useOpplastingsKo } from "../../providers/OpplastingsKoProvider";
import { AUTH_CONFIG } from "../../config/auth";
import { trpc } from "../../lib/trpc";
import { AutentisertBilde } from "../AutentisertBilde";
import { BildeFallback } from "../BildeFallback";
import type { UtleggRad, Utleggskategori } from "../../types/timer-detalj";
import { TastaturTekstInput, type TastaturLagre } from "./TastaturFerdig";
import { KnappMedForklaring } from "../KnappMedForklaring";
import { skrivUtlegg, type NyttUtlegg } from "../../services/tilleggUtleggSkriv";
import { useKortLaas } from "./prosjektkortKontekst";
import { KortLaasFelt } from "./KortLaasFelt";
import { vedleggKilde } from "../../lib/vedleggKilde";
import { formaterBelop } from "../../lib/tallformat";
import { useBildeLaas } from "./bildeLaas";
import {
  fjernUtkastbilde,
  hentUtkastbilde,
  lagreUtkastbilde,
  taUtkastbildeTilRad,
  utkastNokkelForVindu,
} from "../../services/utkastbilde";
import { BehandlerBilde } from "./BehandlerBilde";
import { slettLinjeLokalt } from "../../services/slettLinjeLokalt";
import { BekreftSlettModal } from "./prosjektkort/BekreftSlettModal";

/**
 * UtleggSeksjon (U4) — registrering av utlegg/fakturert på mobil, mockup 8c.
 * Speiler TilleggSeksjon, men bærer utleggs-semantikken:
 *  - Ordningen er UTLEDET (utledOrdningLokalt), aldri valgt av feltarbeideren.
 *  - `utlegg`: beløp + PÅKREVD kvittering (kamera-primær, beløp før bilde,
 *    Lagre gated på bildet). `fakturert`: ren avhuking, «dekket av firma»,
 *    ingen beløp. `sats` bæres av SheetTillegg → vises ikke her.
 *  - Raden stemples med `ordningVedFoering` (immutabelt) + `foertVed` ved
 *    føring — offline, uten server. Serveren re-utleder aldri ved sync.
 */
interface UtleggSeksjonProps {
  sheetId: string;
  organizationId: string;
  projectId: string;
  rader: UtleggRad[];
  redigerbar: boolean;
  /** M2 (S2): kortet har en attestert linje — «+» vises ikke (som web og B118). Standard false. */
  kortStengt?: boolean;
  onEndret: () => void;
  /**
   * ORDRE 36b (dag-seksjonen): dagens prosjekter. Med flere vises en
   * prosjekt-chip øverst i ny-modalen, forhåndsvalgt på `projectId`.
   * Dagskortet sender ingenting og ser modalen som før.
   */
  prosjektValg?: { id: string; navn: string }[];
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
}

/** Pille-tekst per ordning (undertekst, aldri et valg). */
function ordningPilleTekst(ordning: UtleggOrdning, t: (k: string) => string): string {
  return ordning === "fakturert"
    ? t("timer.utlegg.ordning.fakturert")
    : t("timer.utlegg.ordning.utlegg");
}

function OrdningPille({ ordning }: { ordning: UtleggOrdning }) {
  const { t } = useTranslation();
  return (
    <View className="rounded bg-teal-50 px-1.5 py-0.5">
      <Text className="text-[10px] font-bold text-teal-700">
        {ordningPilleTekst(ordning, t)}
      </Text>
    </View>
  );
}

export function UtleggSeksjon({
  sheetId,
  organizationId,
  projectId,
  rader,
  redigerbar,
  kortStengt = false,
  onEndret,
  prosjektValg,
  hjelpIkon,
  kortFelt,
}: UtleggSeksjonProps) {
  const { t } = useTranslation();
  const [visModal, setVisModal] = useState(false);
  const [redigerRadId, setRedigerRadId] = useState<string | null>(null);

  const oppdater = useCallback(
    (radId: string, belop: number | null, kommentar: string | null) => {
      const db = hentDatabase();
      if (!db) return;
      // Kun beløp (innenfor radens ordning) + kommentar er redigerbart —
      // kategori og ordningVedFoering er IMMUTABLE (som server oppdaterUtleggRad).
      db.update(sheetUtleggLocal)
        .set({ belop, kommentar, sistEndretLokalt: Date.now() })
        .where(eq(sheetUtleggLocal.id, radId))
        .run();
      onEndret();
    },
    [onEndret],
  );

  const fjern = useCallback(
    (radId: string) => {
      const db = hentDatabase();
      if (!db) return;
      // S-A: linje + tombstone atomisk. ORDRE 2026-12-08: vedlegg og kø går med.
      const filer = slettLinjeLokalt(db, { type: "utlegg", sheetId, radId, naa: Date.now() });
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
            {t("timer.kol.utlegg")}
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
            {t("timer.ingenUtleggRader")}
          </Text>
        </View>
      ) : (
        rader.map((rad) => (
          <UtleggRadVis
            key={rad.id}
            rad={rad}
            redigerbar={redigerbar}
            onRediger={() => {
              setRedigerRadId(rad.id);
              setVisModal(true);
            }}
            onSlett={() => fjern(rad.id)}
          />
        ))
      )}

      {visModal && (
        <UtleggRadModal
          eksisterendeRad={
            redigerRadId ? rader.find((r) => r.id === redigerRadId) ?? null : null
          }
          organizationId={organizationId}
          projectId={projectId}
          prosjektValg={prosjektValg}
          kortFelt={kortFelt}
          sheetId={sheetId}
          onLagreEndring={(belop, kommentar) => {
            if (redigerRadId) oppdater(redigerRadId, belop, kommentar);
            setVisModal(false);
            setRedigerRadId(null);
            onEndret();
          }}
          onOpprettet={() => {
            setVisModal(false);
            setRedigerRadId(null);
            onEndret();
          }}
          onLukk={() => {
            setVisModal(false);
            setRedigerRadId(null);
          }}
        />
      )}
    </View>
  );
}

function UtleggRadVis({
  rad,
  redigerbar,
  onRediger,
  onSlett,
}: {
  rad: UtleggRad;
  redigerbar: boolean;
  onRediger: () => void;
  onSlett: () => void;
}) {
  const { t } = useTranslation();
  const ordning = (rad.ordningVedFoering as UtleggOrdning) ?? "utlegg";
  const kategori = useMemo(
    () => finnUtleggskategoriLokalt(rad.expenseCategoryId),
    [rad.expenseCategoryId],
  );
  const navn = kategori?.navn ?? rad.expenseCategoryId;
  // ORDRE 2026-12-08 (FASIT «jeg slettet ingen kort»): søppelbøtta spør i modal før sletting, som web.
  const [bekreftSlett, setBekreftSlett] = useState(false);
  // o13 (Kenneth 2026-12-05): leses ved hver tegning, ikke memoisert på rad.id — et vedlegg
  // lagt til i vinduet endrer ikke rad.id, og 📷 viste 0 til kortet ble åpnet på nytt. Raden
  // tegnes på nytt når vinduet lukkes.
  const antallVedlegg = (() => {
    const db = hentDatabase();
    if (!db) return 0;
    return db
      .select({ id: sheetUtleggVedleggLocal.id })
      .from(sheetUtleggVedleggLocal)
      .where(eq(sheetUtleggVedleggLocal.sheetUtleggId, rad.id))
      .all().length;
  })();

  return (
    <View className="flex-row items-center gap-2 border-b border-gray-100 bg-white px-4 py-3">
      <View className="flex-1">
        <View className="flex-row items-center gap-2">
          <Text className="text-base text-gray-900">
            {navn}
          </Text>
          <OrdningPille ordning={ordning} />
        </View>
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
      {ordning === "fakturert" ? (
        <Text className="text-xs text-gray-500">
          {t("timer.utlegg.ordning.fakturert")}
        </Text>
      ) : (
        <Text className="font-mono text-base text-gray-900">
          {formaterBelop(rad.belop ?? 0)}
        </Text>
      )}
      {redigerbar && (
        <View className="flex-row gap-1">
          <Pressable onPress={onRediger} hitSlop={8} className="rounded p-1.5 active:bg-gray-100">
            <Pencil size={16} color="#6b7280" />
          </Pressable>
          <Pressable onPress={() => setBekreftSlett(true)} hitSlop={8} className="rounded p-1.5 active:bg-red-50">
            <Trash2 size={16} color="#dc2626" />
          </Pressable>
        </View>
      )}
      <BekreftSlettModal
        synlig={bekreftSlett}
        tittel={t("timer.slettRad.tittel")}
        tekst={t("timer.slettRad.tekst", { navn })}
        bekreftTekst={t("timer.fjernTimerRad.bekreftRad")}
        onAvbryt={() => setBekreftSlett(false)}
        onBekreft={() => { setBekreftSlett(false); onSlett(); }}
      />
    </View>
  );
}

type LokaltUtleggVedlegg = typeof sheetUtleggVedleggLocal.$inferSelect;

/** Én kvittering-miniatyr (speil av tillegg-VedleggBilde, signerUtleggVedlegg). */
function UtleggVedleggBilde({
  v,
  redigerbar,
  onFjern,
}: {
  v: LokaltUtleggVedlegg;
  redigerbar: boolean;
  onFjern: (v: LokaltUtleggVedlegg) => void;
}) {
  const { t } = useTranslation();
  // Telefontest A funn 2: server-URL vinner over en lokal sti (fila slettes etter opplasting).
  const kilde = vedleggKilde(v);
  const signert = trpc.timer.dagsseddel.signerUtleggVedlegg.useQuery(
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
          fornyKilde="utleggVedlegg"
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
 * Kvittering-håndtering på en LAGRET utlegg-rad (redigerings-modus). For
 * NYE rader tas bildet før lagring (kamera-primær, se UtleggRadModal). Speil
 * av tillegg-VedleggSeksjon.
 */
function UtleggVedleggSeksjon({
  sheetUtleggId,
  redigerbar,
  paakrevd,
}: {
  sheetUtleggId: string;
  redigerbar: boolean;
  paakrevd: boolean;
}) {
  const { t } = useTranslation();
  const { leggIKo, registrerUtleggVedleggCallback } = useOpplastingsKo();
  const [refreshKey, setRefreshKey] = useState(0);
  // o13 pkt. 4: synkron lås + «Behandler bildet …» fra trykk til miniatyren ligger i lista.
  const { behandler: arbeider, kjor } = useBildeLaas();

  const vedlegg = useMemo<LokaltUtleggVedlegg[]>(() => {
    const db = hentDatabase();
    if (!db) return [];
    return db
      .select()
      .from(sheetUtleggVedleggLocal)
      .where(eq(sheetUtleggVedleggLocal.sheetUtleggId, sheetUtleggId))
      .all();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheetUtleggId, refreshKey]);

  useEffect(
    () => registrerUtleggVedleggCallback(() => setRefreshKey((k) => k + 1)),
    [registrerUtleggVedleggCallback],
  );

  const leggVed = useCallback(
    (kilde: KvitteringKilde) =>
      kjor(async () => {
        const res = await hentKvittering(kilde, t);
        if (!res) return;
        const db = hentDatabase();
        if (!db) return;
        const vedleggId = randomUUID();
        const filnavn = `kvittering-${vedleggId}.${erKvitteringPdf(res.mimeType) ? "pdf" : "jpg"}`;
        const lokalSti = await lagreLokaltBilde(res.uri, filnavn);
        db.insert(sheetUtleggVedleggLocal)
          .values({
            id: vedleggId,
            sheetUtleggId,
            lokalSti,
            serverUrl: null,
            filnavn,
            mimeType: res.mimeType,
            filstorrelse: res.filstorrelse,
            sistEndretLokalt: Date.now(),
          })
          .run();
        await leggIKo({
          sheetUtleggId,
          objektId: sheetUtleggId,
          vedleggId,
          lokalSti,
          filnavn,
          mimeType: res.mimeType,
          filstorrelse: res.filstorrelse,
          gpsLat: res.gpsLat,
          gpsLng: res.gpsLng,
          gpsAktivert: !erKvitteringPdf(res.mimeType),
        });
        setRefreshKey((k) => k + 1);
      }),
    [sheetUtleggId, leggIKo, t, kjor],
  );

  const fjern = useCallback(async (v: LokaltUtleggVedlegg) => {
    const db = hentDatabase();
    if (!db) return;
    db.delete(sheetUtleggVedleggLocal).where(eq(sheetUtleggVedleggLocal.id, v.id)).run();
    if (v.lokalSti) await slettLokaltBilde(v.lokalSti);
    if (v.serverUrl) fjernUtleggVedleggServer(v.id).catch(() => {});
    setRefreshKey((k) => k + 1);
  }, []);

  return (
    <View>
      <Text className="mb-1 text-sm font-medium text-gray-700">
        {t("timer.vedlegg.tittel")}
        {paakrevd ? " *" : ""}
      </Text>
      {arbeider && <BehandlerBilde />}
      {vedlegg.length === 0 ? (
        !arbeider && <Text className="mb-2 text-xs text-gray-400">{t("timer.vedlegg.ingen")}</Text>
      ) : (
        <View className="mb-2 flex-row flex-wrap gap-2">
          {vedlegg.map((v) => (
            <UtleggVedleggBilde key={v.id} v={v} redigerbar={redigerbar} onFjern={fjern} />
          ))}
        </View>
      )}
      {redigerbar && (
        <View className="flex-row gap-2">
          <Pressable
            onPress={() => leggVed("kamera")}
            disabled={arbeider}
            className="flex-1 flex-row items-center gap-2 rounded-lg border border-dashed border-gray-300 bg-white px-3 py-3 active:bg-gray-50"
            style={{ minHeight: 44 }}
          >
            <Camera size={18} color="#1e40af" />
            <Text className="text-sm font-medium text-gray-600">
              {t("timer.utlegg.taBilde")}
            </Text>
          </Pressable>
          {/* Galleri-vei: skjermbilde av digital kvittering (Vipps/e-post) uten
              kamera. Samme velgBilde-pipeline (komprimering + GPS + HEIC→jpg). */}
          <Pressable
            onPress={() => leggVed("galleri")}
            disabled={arbeider}
            accessibilityLabel={t("timer.utlegg.velgFraBilder")}
            className="items-center justify-center rounded-lg border border-dashed border-gray-300 bg-white px-4 active:bg-gray-50"
            style={{ minHeight: 44 }}
          >
            <ImagePlus size={18} color="#1e40af" />
          </Pressable>
          <Pressable
            onPress={() => leggVed("pdf")}
            disabled={arbeider}
            accessibilityLabel={t("timer.vedlegg.leggTilPdf")}
            className="items-center justify-center rounded-lg border border-dashed border-gray-300 bg-white px-4 active:bg-gray-50"
            style={{ minHeight: 44 }}
          >
            <FileText size={18} color="#1e40af" />
          </Pressable>
        </View>
      )}
    </View>
  );
}

export function UtleggRadModal({
  eksisterendeRad,
  organizationId,
  projectId: startProjectId,
  prosjektValg,
  kortFelt,
  sheetId,
  onLagreEndring,
  onOpprettet,
  onOpprett,
  onLukk,
}: {
  eksisterendeRad: UtleggRad | null;
  organizationId: string;
  projectId: string;
  prosjektValg?: { id: string; navn: string }[];
  /**
   * Spec tillegg-utlegg-prosjektkort (B1/T11): kortets lagrede felt på nye rader.
   * Prosjektkortet sender det; dagskortet sender ingenting → `null, null` = arv.
   */
  kortFelt?: { byggeplassId: string | null; externalCostObjectId: string | null; kortId?: string | null };
  /** Sedelen raden skrives på. Ubrukt når `onOpprett` er satt. */
  sheetId: string;
  onLagreEndring: (belop: number | null, kommentar: string | null) => void;
  onOpprettet: () => void;
  /**
   * ORDRE Tillegg/Utlegg i Bekreft dag: når satt skriver modalen INGENTING —
   * utlegget (med pending kvittering, som kalleren nå eier) leveres hit og
   * skrives av kalleren senere via `skrivUtlegg`. Uten: skriv straks som før.
   */
  onOpprett?: (u: NyttUtlegg) => void;
  onLukk: () => void;
}) {
  const { t } = useTranslation();
  const { leggIKo } = useOpplastingsKo();
  // Prosjektkortet: byggeplass og underprosjekt er kortets — vist låst (spec § 5).
  const kortLaas = useKortLaas();
  const erRedigering = !!eksisterendeRad;
  const [projectId, setProjectId] = useState<string>(startProjectId);

  // Ny rad: id stemples ved åpning (stabil for pending-kvittering før lagring).
  const [nyRadId] = useState(() => randomUUID());
  const [valgtKategoriId, setValgtKategoriId] = useState<string>(
    eksisterendeRad?.expenseCategoryId ?? "",
  );
  const [belop, setBelop] = useState<string>(
    eksisterendeRad?.belop != null ? eksisterendeRad.belop.toFixed(2) : "",
  );
  const [kommentar, setKommentar] = useState<string>(eksisterendeRad?.kommentar ?? "");
  const [feil, setFeil] = useState<string | null>(null);
  const [visVelger, setVisVelger] = useState(false);
  // o13 pkt. 4: synkron lås + «Behandler bildet …» rundt kvitteringsvalget (ny rad).
  const { behandler: arbeider, kjor: kjorBildevalg } = useBildeLaas();

  // Pending kvittering (kun ny rad) — bilde tas FØR lagring (kamera-primær).
  const [pendingFoto, setPendingFoto] = useState<{
    lokalSti: string;
    filnavn: string;
    filstorrelse?: number;
    gpsLat?: number;
    gpsLng?: number;
    mimeType?: string;
  } | null>(null);

  // o13 vedtak A (Kenneth 2026-12-05): bildet i «nytt utlegg» på en sedel holdes som utkast pr.
  // (dag, kort) — X/sveip/avmontering sletter det ikke, neste åpning på samme kort viser det.
  // Dagen = (bruker, dato), så utkastet følger sedelen når synken gir den ny id.
  // Bekreft dag (`onOpprett`, ingen sedel ennå) og redigering bruker ikke utkastet.
  const utkastDag = useMemo(() => {
    if (!sheetId) return null;
    const r = hentDatabase()
      ?.select({ userId: dagsseddelLocal.userId, dato: dagsseddelLocal.dato })
      .from(dagsseddelLocal)
      .where(eq(dagsseddelLocal.id, sheetId))
      .all()[0];
    return r ?? null;
  }, [sheetId]);
  const utkastNokkel = utkastNokkelForVindu({
    erRedigering,
    bekreftDag: !!onOpprett,
    dag: utkastDag,
    kort: kortFelt,
  });
  useEffect(() => {
    if (!utkastNokkel) return;
    let aktiv = true;
    hentUtkastbilde(utkastNokkel)
      .then((b) => {
        if (aktiv && b) setPendingFoto((naa) => naa ?? b);
      })
      .catch(() => {});
    return () => {
      aktiv = false;
    };
  }, [utkastNokkel]);

  // Ordning: for eksisterende rad er den IMMUTABEL (radens stempel). For ny rad
  // utledes den on-device fra prosjekt + kategori (aldri valgt).
  const ordningOgKilde = useMemo(() => {
    if (erRedigering) {
      return {
        ordning: (eksisterendeRad!.ordningVedFoering as UtleggOrdning) ?? "utlegg",
        kilde: "firma-standard" as const,
      };
    }
    if (!valgtKategoriId) return null;
    return utledOrdningOgKildeLokalt(projectId, valgtKategoriId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [erRedigering, valgtKategoriId, projectId]);

  const ordning: UtleggOrdning | null = ordningOgKilde?.ordning ?? null;
  const kategori = useMemo(
    () => (valgtKategoriId ? finnUtleggskategoriLokalt(valgtKategoriId) : null),
    [valgtKategoriId],
  );

  function taKvittering(kilde: KvitteringKilde) {
    return kjorBildevalg(async () => {
      const res = await hentKvittering(kilde, t);
      if (!res) return;
      const filnavn = `kvittering-${randomUUID()}.${erKvitteringPdf(res.mimeType) ? "pdf" : "jpg"}`;
      if (utkastNokkel) {
        // Utkastet erstatter et eldre utkastbilde på samme kort (lagreUtkastbilde sletter det).
        setPendingFoto(
          await lagreUtkastbilde(utkastNokkel, utkastDag!, res.uri, {
            filnavn,
            filstorrelse: res.filstorrelse,
            gpsLat: res.gpsLat,
            gpsLng: res.gpsLng,
            mimeType: res.mimeType,
          }),
        );
        return;
      }
      // Erstatt evt. tidligere pending-bilde (rydd den gamle lokale fila).
      if (pendingFoto?.lokalSti) await slettLokaltBilde(pendingFoto.lokalSti);
      const lokalSti = await lagreLokaltBilde(res.uri, filnavn);
      setPendingFoto({
        lokalSti,
        filnavn,
        filstorrelse: res.filstorrelse,
        gpsLat: res.gpsLat,
        gpsLng: res.gpsLng,
        mimeType: res.mimeType,
      });
    });
  }

  async function lukkOgRyddPending() {
    // Vedtak A: utkastbildet blir liggende (vises igjen neste gang). Uten utkast (Bekreft dag):
    // rydd pending-bildet så det ikke blir foreldreløst.
    if (!utkastNokkel && pendingFoto?.lokalSti) await slettLokaltBilde(pendingFoto.lokalSti);
    onLukk();
  }

  function parseBelop(): number | null {
    const tall = parseFloat(belop.replace(",", "."));
    return isNaN(tall) ? null : tall;
  }

  // Lagre-gate (ny rad): utlegg krever beløp > 0 OG et pending kvitteringsbilde.
  const belopTall = parseBelop();
  const lagreGatetAv = useMemo<string | null>(() => {
    if (erRedigering) {
      if (ordning && krevesBelop(ordning) && (!belopTall || belopTall <= 0)) {
        return t("timer.feil.belopPaakrevd");
      }
      return null;
    }
    if (!valgtKategoriId || !ordning) return t("timer.feil.kategoriPaakrevd");
    if (krevesBelop(ordning) && (!belopTall || belopTall <= 0)) {
      return t("timer.feil.belopPaakrevd");
    }
    if (kreverKvittering(ordning) && !pendingFoto) {
      return t("timer.feil.kvitteringPaakrevd");
    }
    return null;
  }, [erRedigering, valgtKategoriId, ordning, belopTall, pendingFoto, t]);

  // Sperret pga. manglende kategori/beløp → forklar under knappen. Kvitterings-
  // tilfellet har alt sin egen hint (:818), og `arbeider` er en mutasjon (spinner
  // er signalet) — begge holdes utenfor. Sammenlikner mot samme `t()`-verdier som
  // `lagreGatetAv` returnerer, så det følger gate-logikken uten å duplisere den.
  const sperretUtlegg =
    !arbeider &&
    (lagreGatetAv === t("timer.feil.kategoriPaakrevd") ||
      lagreGatetAv === t("timer.feil.belopPaakrevd"));

  async function lagre() {
    setFeil(null);
    if (lagreGatetAv) {
      setFeil(lagreGatetAv);
      return;
    }
    const db = hentDatabase();
    if (!db) return;

    // Redigering: kun beløp + kommentar (ordning/kategori immutabel).
    if (erRedigering) {
      const belopVerdi = ordning && krevesBelop(ordning) ? belopTall : null;
      onLagreEndring(belopVerdi, kommentar.trim() || null);
      return;
    }

    // Ny rad: stemple ordning + foertVed ved føring (offline, uten server).
    if (!ordning) return;
    // Vedtak A: utkastbildet flyttes til raden (vanlig bildemappe), utkastet slettes.
    const kvittering =
      utkastNokkel && pendingFoto ? await taUtkastbildeTilRad(utkastNokkel, pendingFoto) : pendingFoto;
    const nytt: NyttUtlegg = {
      id: nyRadId,
      projectId,
      expenseCategoryId: valgtKategoriId,
      belop: krevesBelop(ordning) ? belopTall : null,
      kommentar: kommentar.trim() || null,
      ordningVedFoering: ordning,
      foertVed: Date.now(),
      kvittering,
      byggeplassId: kortFelt?.byggeplassId ?? null,
      externalCostObjectId: kortFelt?.externalCostObjectId ?? null,
      // M8: kortets id når utlegget føres på kortets eget prosjekt; utelatt = regel 3.
      ...(kortFelt?.kortId && projectId === startProjectId ? { kortId: kortFelt.kortId } : {}),
    };
    if (onOpprett) {
      onOpprett(nytt);
      return;
    }
    // Kvittering: persistér + enqueue ETTER at raden finnes (server-row-orden).
    const ko = skrivUtlegg(db, sheetId, nytt, randomUUID);
    if (ko) await leggIKo(ko);
    onOpprettet();
  }

  const visBelopFelt = ordning ? krevesBelop(ordning) : false;
  const visKamera = ordning ? baeresAvSheetUtlegg(ordning) : false;

  // R33-T: skjemaets Lagre i linja over hvert tekstfelts tastatur (TastaturTekstInput).
  const tastaturLagre: TastaturLagre | undefined = { onPress: lagre, deaktivert: !!lagreGatetAv || arbeider };
  return (
    <Modal
      visible={true}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={lukkOgRyddPending}
    >
      <SafeAreaView className="flex-1 bg-white" edges={["top"]}>
        <View className="flex-row items-center gap-2 border-b border-gray-200 px-4 py-3">
          <Text className="flex-1 text-lg font-semibold text-gray-900">
            {erRedigering ? t("timer.rediger.utlegg") : t("timer.tilfoy.utlegg")}
          </Text>
          <Pressable onPress={lukkOgRyddPending} hitSlop={12}>
            <X size={24} color="#1f2937" />
          </Pressable>
        </View>

        <TastaturScrollView
            className="flex-1"
            contentContainerClassName="p-4 gap-4"
          >
            {kortLaas && projectId && <KortLaasFelt projectId={projectId} kortLaas={kortLaas} />}
            {!erRedigering && prosjektValg && prosjektValg.length > 1 && (
              <View className="flex-row flex-wrap gap-2">
                {prosjektValg.map((p) => (
                  <Pressable
                    key={p.id}
                    onPress={() => setProjectId(p.id)}
                    accessibilityState={{ selected: p.id === projectId }}
                    className={`min-h-[36px] justify-center rounded-full border px-3 ${
                      p.id === projectId
                        ? "border-gray-900 bg-gray-900"
                        : "border-gray-300 bg-white active:bg-gray-50"
                    }`}
                  >
                    <Text className={`text-sm ${p.id === projectId ? "text-white" : "text-gray-700"}`}>
                      {p.navn}
                    </Text>
                  </Pressable>
                ))}
              </View>
            )}
            {/* Kategori — velges (ordning følger av den, aldri valgt separat). */}
            <View>
              <Text className="mb-1 text-sm font-medium text-gray-700">
                {t("timer.felt.utleggskategori")} *
              </Text>
              {erRedigering ? (
                <View className="flex-row items-center gap-2 rounded-lg border border-gray-200 bg-gray-50 px-3 py-3">
                  <Text className="flex-1 text-base text-gray-900">
                    {kategori?.navn ?? eksisterendeRad!.expenseCategoryId}
                  </Text>
                  {ordning && <OrdningPille ordning={ordning} />}
                </View>
              ) : (
                <Pressable
                  onPress={() => setVisVelger(true)}
                  className="flex-row items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-3"
                  style={{ minHeight: 44 }}
                >
                  <Text
                    className={`flex-1 text-base ${valgtKategoriId ? "text-gray-900" : "text-gray-400"}`}
                  >
                    {kategori?.navn ?? t("timer.velgUtleggskategori")}
                  </Text>
                  {ordning && <OrdningPille ordning={ordning} />}
                </Pressable>
              )}
              {/* Kilde-linje (8b): «firma-standard» / «overstyrt for prosjektet». */}
              {ordningOgKilde && !erRedigering && (
                <Text className="mt-1 text-xs text-gray-400">
                  {ordningOgKilde.kilde === "overstyrt"
                    ? t("timer.utlegg.kilde.overstyrt")
                    : t("timer.utlegg.kilde.firmaStandard")}
                </Text>
              )}
              {erRedigering && (
                <Text className="mt-1 text-xs text-gray-400">
                  {t("timer.utlegg.immutabel")}
                </Text>
              )}
            </View>

            {/* Beløp FØR bilde (bevisst rekkefølge, mockup 8c). Kun for utlegg. */}
            {visBelopFelt && (
              <View>
                <Text className="mb-1 text-sm font-medium text-gray-700">
                  {t("timer.felt.belop")} *
                </Text>
                <TastaturTekstInput
                  value={belop}
                  onChangeText={setBelop}
                  keyboardType="decimal-pad"
                  tastaturLagre={tastaturLagre}
                  placeholder="0,00"
                  className="rounded-lg border border-gray-300 bg-white px-3 py-3 text-lg font-bold text-gray-900"
                />
              </View>
            )}

            {/* Fakturert: ingen beløp — «dekket av firma». */}
            {ordning === "fakturert" && (
              <View className="rounded-lg bg-gray-50 px-3 py-3">
                <Text className="text-sm text-gray-600">
                  {t("timer.utlegg.dekketAvFirma")}
                </Text>
              </View>
            )}

            {/* Kamera — primær på mobil. Ny rad: pending-bilde før lagring.
                Eksisterende rad: full vedlegg-håndtering. */}
            {visKamera &&
              (erRedigering ? (
                <UtleggVedleggSeksjon
                  sheetUtleggId={eksisterendeRad!.id}
                  redigerbar={true}
                  paakrevd={!!ordning && kreverKvittering(ordning)}
                />
              ) : (
                <View>
                  <Text className="mb-1 text-sm font-medium text-gray-700">
                    {t("timer.vedlegg.tittel")}
                    {ordning && kreverKvittering(ordning) ? " *" : ""}
                  </Text>
                  {pendingFoto ? (
                    <View className="relative self-start">
                      {erKvitteringPdf(pendingFoto.mimeType) ? (
                        <KvitteringPdfIkon
                          uri={pendingFoto.lokalSti}
                          className="h-24 w-24"
                          tilgjengelighetsnavn={t("timer.vedlegg.aapnePdf")}
                        />
                      ) : (
                        <Image
                          source={{ uri: pendingFoto.lokalSti }}
                          className="h-24 w-24 rounded-lg bg-gray-100"
                        />
                      )}
                      <Pressable
                        onPress={async () => {
                          if (utkastNokkel) await fjernUtkastbilde(utkastNokkel);
                          else if (pendingFoto.lokalSti) await slettLokaltBilde(pendingFoto.lokalSti);
                          setPendingFoto(null);
                        }}
                        hitSlop={8}
                        className="absolute -right-2 -top-2 rounded-full bg-red-600 p-1"
                      >
                        <X size={12} color="#ffffff" />
                      </Pressable>
                    </View>
                  ) : arbeider ? (
                    <BehandlerBilde />
                  ) : (
                    <View className="flex-row gap-2">
                      <Pressable
                        onPress={() => taKvittering("kamera")}
                        disabled={arbeider}
                        className="flex-1 flex-row items-center gap-2 rounded-lg border border-dashed border-gray-300 bg-white px-3 py-3 active:bg-gray-50"
                        style={{ minHeight: 44 }}
                      >
                        <Camera size={18} color="#1e40af" />
                        <Text className="text-sm font-medium text-gray-600">
                          {t("timer.utlegg.taBilde")}
                        </Text>
                      </Pressable>
                      {/* Galleri-vei (ny rad): digital kvittering som skjermbilde.
                          Samme velgBilde-pipeline (komprimering + GPS + HEIC→jpg). */}
                      <Pressable
                        onPress={() => taKvittering("galleri")}
                        disabled={arbeider}
                        accessibilityLabel={t("timer.utlegg.velgFraBilder")}
                        className="items-center justify-center rounded-lg border border-dashed border-gray-300 bg-white px-4 active:bg-gray-50"
                        style={{ minHeight: 44 }}
                      >
                        <ImagePlus size={18} color="#1e40af" />
                      </Pressable>
                      <Pressable
                        onPress={() => taKvittering("pdf")}
                        disabled={arbeider}
                        accessibilityLabel={t("timer.vedlegg.leggTilPdf")}
                        className="items-center justify-center rounded-lg border border-dashed border-gray-300 bg-white px-4 active:bg-gray-50"
                        style={{ minHeight: 44 }}
                      >
                        <FileText size={18} color="#1e40af" />
                      </Pressable>
                    </View>
                  )}
                </View>
              ))}

            {/* Kommentar (valgfritt). */}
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

            {feil && <Text className="text-sm text-red-600">{feil}</Text>}

            <KnappMedForklaring sperret={sperretUtlegg} forklaring={t("sperret.utleggKategoriBelop")}>
              <Pressable
                onPress={lagre}
                disabled={!!lagreGatetAv || arbeider}
                className={`mt-4 items-center rounded-lg px-6 py-4 ${
                  lagreGatetAv || arbeider ? "bg-gray-300" : "bg-blue-600 active:bg-blue-700"
                }`}
                style={{ minHeight: 44 }}
              >
                <Text className="text-base font-semibold text-white">
                  {t("handling.lagre")}
                </Text>
              </Pressable>
            </KnappMedForklaring>
            {/* Gate-forklaring (mockup 8c): «Lagre aktiveres når bildet er tatt». */}
            {!erRedigering && ordning && kreverKvittering(ordning) && !pendingFoto && (
              <Text className="text-center text-xs text-gray-400">
                {t("timer.utlegg.kvitteringPaakrevd")}
              </Text>
            )}
          </TastaturScrollView>

        {visVelger && (
          <UtleggVelgerModal
            organizationId={organizationId}
            projectId={projectId}
            valgtId={valgtKategoriId}
            onVelg={(id) => {
              setValgtKategoriId(id);
              setVisVelger(false);
            }}
            onLukk={() => setVisVelger(false)}
          />
        )}
      </SafeAreaView>
    </Modal>
  );
}

function UtleggVelgerModal({
  organizationId,
  projectId,
  valgtId,
  onVelg,
  onLukk,
}: {
  organizationId: string;
  projectId: string;
  valgtId: string;
  onVelg: (id: string) => void;
  onLukk: () => void;
}) {
  const { t } = useTranslation();
  const [sok, setSok] = useState("");

  // Kategorier med UTLEDET ordning for DETTE prosjektet. Kun `utlegg` tilbys på
  // mobil: `lonnstillegg` (tidl. `sats`) bæres av SheetTillegg (lønnstillegg-
  // seksjonen), og `fakturert` er ikke lenger valgbar (modelljustering 2026-08-11).
  const kategorier = useMemo(() => {
    return hentUtleggskategorierLokalt(organizationId)
      .map((k: Utleggskategori) => ({
        kategori: k,
        ordning: utledOrdningLokalt(projectId, k.id),
      }))
      .filter(
        (r): r is { kategori: Utleggskategori; ordning: UtleggOrdning } =>
          r.ordning === "utlegg",
      );
  }, [organizationId, projectId]);

  const filtrert = useMemo(() => {
    if (!sok.trim()) return kategorier;
    const q = sok.toLowerCase();
    return kategorier.filter((r) => r.kategori.navn.toLowerCase().includes(q));
  }, [kategorier, sok]);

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
            {t("timer.velgUtleggskategori")}
          </Text>
          <Pressable onPress={onLukk} hitSlop={12}>
            <X size={24} color="#1f2937" />
          </Pressable>
        </View>
        {kategorier.length > 7 && (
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
          keyExtractor={(item) => item.kategori.id}
          automaticallyAdjustKeyboardInsets
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => (
            <Pressable
              onPress={() => onVelg(item.kategori.id)}
              className={`flex-row items-center gap-2 border-b border-gray-100 px-4 py-3 ${
                item.kategori.id === valgtId ? "bg-blue-50" : ""
              }`}
              style={{ minHeight: 44 }}
            >
              <View className="flex-1">
                <Text className="text-base text-gray-900">{item.kategori.navn}</Text>
              </View>
              <OrdningPille ordning={item.ordning} />
              {item.kategori.id === valgtId && <Check size={18} color="#1e40af" />}
            </Pressable>
          )}
          ListEmptyComponent={() => (
            <View className="px-4 py-8">
              <Text className="text-center text-gray-500">
                {t("timer.utlegg.ingenKategorier")}
              </Text>
            </View>
          )}
        />
      </SafeAreaView>
    </Modal>
  );
}

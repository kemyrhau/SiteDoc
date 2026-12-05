import { useCallback, useState, useMemo, useEffect, useRef } from "react";
import {
  View,
  Text,
  ScrollView,
  Pressable,
  TextInput,
  ActivityIndicator,
  Alert,
  Modal,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as Sharing from "expo-sharing";
import * as FileSystem from "expo-file-system/legacy";
import { ModalFlate } from "../../src/components/ModalFlate";
import { TegningsVisning } from "../../src/components/TegningsVisning";
import type { Markør } from "../../src/components/TegningsVisning";
import { AUTH_CONFIG } from "../../src/config/auth";
import { EksportPdfForhandsvisning } from "../../src/components/EksportPdfForhandsvisning";
import { formaterNummer } from "../../src/components/dokumentliste/DokumentRadHjelpere";
import { useNettverk } from "../../src/providers/NettverkProvider";
import { useLocalSearchParams, useRouter } from "expo-router";
import {
  ArrowLeft,
  Save,
  Check,
  AlertTriangle,
  Clock,
  CloudOff,
  Cloud,
  ClipboardCheck,
  Trash2,
  ChevronDown,
  MessageCircle,
  Send,
  Share2,
  Eye,
  Scale,
} from "lucide-react-native";
import { harBetingelse, harForelderObjekt, utledMinRolle, utledFlytRettighet, byggPosisjonsLedd, harBallenPosisjon, erAvsenderledd, erMedlemAvFlyt, retningsrettigheter, harMinstEttUtfyltFelt, harFeltVerdi, perspektivEtikett, TERMINALE_DOKUMENTSTATUSER, visByggeplassIkkeValgt, byggeplassByttInput, kanVelgeByggeplassDirekte } from "@sitedoc/shared";
import type { FlytMedlemInfo, FlytMedlemRedigering, HarBallenDokument } from "@sitedoc/shared";
import { useTranslation } from "react-i18next";
import { Flytlinje } from "../../src/components/Flytlinje";
import { ByggeplassIkkeValgtLinje } from "../../src/components/ByggeplassIkkeValgtLinje";
import type { FlytMedlem } from "../../src/components/Flytlinje";
import { DokumentHandlingslinje } from "../../src/components/DokumentHandlingslinje";
import { EmneFelt } from "../../src/components/EmneFelt";
import { useOppgaveSkjema } from "../../src/hooks/useOppgaveSkjema";
import { dokumentLokasjonsOmfang } from "../../src/lib/dokumentLokasjonsOmfang";
import { skalForeslaaLokasjon, visLokasjon } from "../../src/lib/lokasjonForslag";
import { LokasjonSeksjon, TegningVelgerListe } from "../../src/components/LokasjonSeksjon";
import type { LokasjonTegning } from "../../src/components/LokasjonSeksjon";
import { useByggeplass } from "../../src/kontekst/ByggeplassKontekst";
import { useAutoVaer } from "../../src/hooks/useAutoVaer";
import { useDuErHer } from "../../src/hooks/useDuErHer";
import { PUNKT_OMFANG, byttTegningInput, tegningBunnfelt } from "../../src/lib/tegningDuErHer";
import { useOversettelse } from "../../src/hooks/useOversettelse";
import { useOpplastingsKo } from "../../src/providers/OpplastingsKoProvider";
import { useAuth } from "../../src/providers/AuthProvider";
import { hentDokumentSpeil } from "../../src/services/dokumentSpeil";
import { StatusMerkelapp } from "../../src/components/StatusMerkelapp";
import { RapportObjektRenderer, DISPLAY_TYPER, UtfyllingSeksjoner } from "../../src/components/rapportobjekter";
import { SkjemaLagringProvider } from "../../src/kontekst/SkjemaLagringKontekst";
import { FeltWrapper } from "../../src/components/rapportobjekter/FeltWrapper";
import { trpc } from "../../src/lib/trpc";
import { flytFaggruppeIder } from "../../src/lib/flyt-faggrupper";
import { useProsjekt } from "../../src/kontekst/ProsjektKontekst";
import { hentDatabase } from "../../src/db/database";
import { oppgaveFeltdata, opplastingsKo } from "../../src/db/schema";
import { eq } from "drizzle-orm";

const PRIORITETER = [
  { verdi: "low", labelKey: "prioritet.lav", farge: "bg-gray-200 text-gray-700" },
  { verdi: "medium", labelKey: "prioritet.medium", farge: "bg-blue-100 text-blue-700" },
  { verdi: "high", labelKey: "prioritet.hoy", farge: "bg-orange-100 text-orange-700" },
  { verdi: "critical", labelKey: "prioritet.kritisk", farge: "bg-red-100 text-red-700" },
] as const;

interface Transfer {
  id: string;
  fromStatus: string;
  toStatus: string;
  comment: string | null;
  createdAt: Date | string;
  sender?: { id: string; name: string | null } | null;
  recipientUser?: { id: string; name: string | null } | null;
  recipientGroup?: { id: string; name: string | null } | null;
}

function formaterHistorikkDato(dato: Date | string): string {
  const d = new Date(dato);
  return d.toLocaleDateString("nb-NO", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formaterKlokke(dato: Date): string {
  return dato.toLocaleTimeString("nb-NO", { hour: "2-digit", minute: "2-digit" });
}

export default function OppgaveDetalj() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { bruker } = useAuth();
  const { valgtProsjektId } = useProsjekt();
  const { settSistTegning } = useByggeplass();
  const utils = trpc.useUtils();

  // State for inline redigering av tittel og beskrivelse
  const [visTittelModal, settVisTittelModal] = useState(false);
  const [visBeskrivelseModal, settVisBeskrivelseModal] = useState(false);
  const [visDialogModal, settVisDialogModal] = useState(false);
  // Tegningspunkt-redigering: åpne tegningen fra «Fra tegning»-kortet og sette/flytte
  // punktet (befaring-feltfunn 2026-10-20). Temp-posisjon settes fra lagret punkt ved
  // åpning, overskrives ved trykk, lagres via oppgave.oppdater.
  const [visTegningModal, settVisTegningModal] = useState(false);
  const [tegningTempPosX, settTegningTempPosX] = useState<number | null>(null);
  const [tegningTempPosY, settTegningTempPosY] = useState<number | null>(null);
  // Tegningsvelger når oppgaven mangler lokasjon (ORDRE 19): valg lagrer tegningen via
  // oppgave.oppdater; punktet settes deretter fra lokasjonsfeltet.
  const [visTegningVelger, settVisTegningVelger] = useState(false);
  const [tittelUtkast, settTittelUtkast] = useState("");
  const [beskrivelseUtkast, settBeskrivelseUtkast] = useState("");
  const [dialogTekst, settDialogTekst] = useState("");
  const [dialogFeil, settDialogFeil] = useState<string | null>(null);
  const [visFaggruppeListe, settVisFaggruppeListe] = useState<"oppretter" | "svarer" | null>(null);

  const { erPaaNettet } = useNettverk();
  const { ventende } = useOpplastingsKo();

  // Hent overføringer for historikk
  const detaljQuery = trpc.oppgave.hentMedId.useQuery(
    { id: id! },
    { enabled: !!id },
  );
  // Offline-LESING fase 2: skjermens egen hentMedId faller tilbake til speilet når
  // query-en er offline/feilet, så lokasjon/historikk vises som lagret versjon.
  const detaljSpeil = useMemo(
    () =>
      !detaljQuery.isSuccess && bruker?.id
        ? hentDokumentSpeil("oppgave", id!, bruker.id)
        : null,
    [detaljQuery.isSuccess, id, bruker?.id],
  );
  // eslint-disable-next-line
  const oppgaveDetalj = (detaljQuery.isSuccess ? detaljQuery.data : detaljSpeil?.dokument) as {
    transfers?: Transfer[];
    // fileUrl/imageWidth/imageHeight følger allerede med fra serveren (drawing-relasjonen
    // inkluderes uten select) — kun typingen manglet dem, derfor kunne ikke punktet åpnes.
    drawing?: { id: string; name: string; drawingNumber?: string | null; fileUrl?: string | null; imageWidth?: number | null; imageHeight?: number | null; byggeplassId?: string | null } | null;
    drawingId?: string | null;
    byggeplassId?: string | null;
    positionX?: number | null;
    positionY?: number | null;
    lokasjonOmfang?: "punkt" | "byggeplass" | "omrade" | null;
    lokasjonFritekst?: string | null;
    omradeId?: string | null;
    omrade?: { id: string; navn: string; type: string } | null;
    template?: { showLocation?: boolean } | null;
  } | undefined;
  const overforinger = oppgaveDetalj?.transfers;
  // Lokasjonsomfang (2026-09-04; område 2026-09-23): les fra det RÅ, typede
  // hentMedId-resultatet — ikke via `oppgave`-kastet fra useOppgaveSkjema (hooken typer
  // ikke lokasjonsfeltene, derav de gamle `as`-kastene). Samme DB-rad → uendret byggeplass-
  // oppførsel, og en ny enum-verdi faller ikke lenger stille ut.
  const lokasjonOmfangVisning = dokumentLokasjonsOmfang({
    lokasjonOmfang: oppgaveDetalj?.lokasjonOmfang,
    lokasjonFritekst: oppgaveDetalj?.lokasjonFritekst,
    omrade: oppgaveDetalj?.omrade,
  });

  // Bygninger og tegninger for lokasjonsfeltets forslag og tegningsvelger (ORDRE 19).
  const bygningerQuery = trpc.bygning.hentForProsjekt.useQuery(
    { projectId: valgtProsjektId! },
    { enabled: !!valgtProsjektId },
  );
  const bygninger = (bygningerQuery.data ?? []) as Array<{ id: string; name: string }>;
  const alleTegningerQuery = trpc.tegning.hentForProsjekt.useQuery(
    { projectId: valgtProsjektId! },
    { enabled: !!valgtProsjektId },
  );
  const tilgjengeligeTegninger = useMemo(
    () =>
      ((alleTegningerQuery.data ?? []) as unknown as Array<LokasjonTegning & { fileUrl: string | null }>).filter(
        (x) => x.fileUrl,
      ),
    [alleTegningerQuery.data],
  );
  // «Du er her» i tegningsmodalen — georeferansen hentes fra tegningslista (detaljens drawing er ikke typet med den)
  const duErHer = useDuErHer(
    visTegningModal,
    tilgjengeligeTegninger.find((x) => x.id === oppgaveDetalj?.drawing?.id)?.geoReference ?? null,
  );

  // Hent faggrupper for redigering
  const { data: mineFaggrupper } = trpc.medlem.hentMineFaggrupper.useQuery(
    { projectId: valgtProsjektId! },
    { enabled: !!valgtProsjektId },
  );
  const { data: alleFaggrupper } = trpc.faggruppe.hentForProsjekt.useQuery(
    { projectId: valgtProsjektId! },
    { enabled: !!valgtProsjektId },
  );

  // Flytdata for ny handlingsmeny
  const { data: minFlytInfo } = trpc.gruppe.hentMinFlytInfo.useQuery(
    { projectId: valgtProsjektId! },
    { enabled: !!valgtProsjektId },
  );
  const { data: dokumentflyterRå } = trpc.dokumentflyt.hentForProsjekt.useQuery(
    { projectId: valgtProsjektId! },
    { enabled: !!valgtProsjektId },
  );
  const { data: tilgjengeligeFlyter } = trpc.oppgave.hentTilgjengeligeFlyter.useQuery(
    { id: id! },
    { enabled: !!id },
  );

  const { data: mineTillatelserRå } = trpc.gruppe.hentMineTillatelser.useQuery(
    { projectId: valgtProsjektId! },
    { enabled: !!valgtProsjektId },
  );
  const mineTillatelser = useMemo(
    () => new Set<string>(mineTillatelserRå ?? []),
    [mineTillatelserRå],
  );

  // Utled flytmedlemmer og rolle
  const flytMedlemmer = useMemo((): FlytMedlem[] => {
    const op = oppgaveDetalj as unknown as { dokumentflytId?: string | null };
    if (!op?.dokumentflytId || !dokumentflyterRå) return [];
    const rå = dokumentflyterRå as unknown as Array<{
      id: string;
      medlemmer: FlytMedlem[];
    }>;
    const flyt = rå.find((df) => df.id === op.dokumentflytId);
    return flyt?.medlemmer ?? [];
  }, [oppgaveDetalj, dokumentflyterRå]);

  // 4b (dokumentflyten er nøkkelen): faggruppene `company`-feltet (FirmaObjekt) får tilby.
  // Inline kall (IKKE useMemo med de dype tRPC-typene i deps — tipper TS2589).
  const tillatteFaggruppeIder = flytFaggruppeIder(
    (oppgaveDetalj as unknown as { dokumentflytId?: string | null })?.dokumentflytId,
    dokumentflyterRå,
  );

  const minRolle = useMemo(() => {
    if (!minFlytInfo || !oppgaveDetalj) return undefined;
    const op = oppgaveDetalj as unknown as { dokumentflytId?: string | null; bestillerFaggruppe?: { id: string }; utforerFaggruppe?: { id: string } };
    if (!op.dokumentflytId) return undefined;
    const dokumentflyter = (dokumentflyterRå ?? []) as unknown as Array<{
      id: string;
      medlemmer: Array<{ rolle: string; faggruppeId?: string | null; projectMemberId?: string | null; groupId?: string | null }>;
    }>;
    const flyt = dokumentflyter.find((df) => df.id === op.dokumentflytId);
    if (!flyt) return null;
    const medlemmer = flyt.medlemmer.map((m): FlytMedlemInfo => ({
      rolle: m.rolle,
      faggruppeId: m.faggruppeId ?? null,
      projectMemberId: m.projectMemberId ?? null,
      groupId: m.groupId ?? null,
    }));
    return utledMinRolle(
      { ...minFlytInfo, userId: "", erAdmin: (minFlytInfo.adminNiva !== null) },
      medlemmer,
      { bestillerFaggruppeId: op.bestillerFaggruppe?.id ?? "", utforerFaggruppeId: op.utforerFaggruppe?.id ?? "" },
    );
  }, [minFlytInfo, oppgaveDetalj, dokumentflyterRå]);

  // Steg 3+4b (Fase 4): POSISJON-baserte rettigheter (harBallen + erAvsender + erMedlemAvFlyt + retningsrett).
  const posisjonRett = useMemo(() => {
    const tom = {
      harBallen: false, erAvsender: false, erMedlemAvFlyt: false,
      retningsrett: { kanSende: false, kanBesvare: false, kanVideresende: false, kanTerminere: false },
    };
    const aktivPosisjon = (oppgaveDetalj as { aktivPosisjon?: number | null } | undefined)?.aktivPosisjon;
    if (!minFlytInfo || aktivPosisjon == null) return tom;
    const ledd = byggPosisjonsLedd(
      flytMedlemmer.map((m) => ({
        steg: m.steg,
        klassifisering: m.klassifisering ?? null,
        kanTerminereUtenBall: m.kanTerminereUtenBall ?? false,
        erHovedansvarlig: m.erHovedansvarlig ?? false,
        brukerId: m.projectMember?.user?.id ?? null,
        gruppeId: m.group?.id ?? null,
        faggruppeId: m.faggruppe?.id ?? null,
      })),
    );
    const bruker = {
      userId: minFlytInfo.userId,
      gruppeIder: minFlytInfo.gruppeIder,
      faggruppeIder: (minFlytInfo as { faggruppeIder?: string[] }).faggruppeIder ?? [],
      erAdmin: (minFlytInfo.adminNiva !== null),
    };
    const erMedlemAv = (l: (typeof ledd)[number]): boolean =>
      l.brukerIder.has(bruker.userId) ||
      bruker.gruppeIder.some((g) => l.gruppeIder.has(g)) ||
      bruker.faggruppeIder.some((f) => l.faggruppeIder.has(f));
    const harBallen = harBallenPosisjon(ledd, aktivPosisjon, bruker);
    const seerLedd = ledd.find((l) => erMedlemAv(l) && l.kanTerminereUtenBall) ?? ledd.find(erMedlemAv) ?? null;
    return {
      harBallen,
      erAvsender: erAvsenderledd(ledd, aktivPosisjon, bruker),
      erMedlemAvFlyt: erMedlemAvFlyt(ledd, bruker),
      retningsrett: retningsrettigheter({ harBallen, seerLedd, kanVideresende: (minFlytInfo.adminNiva !== null) }),
    };
  }, [oppgaveDetalj, minFlytInfo, flytMedlemmer]);
  const harBallen = posisjonRett.harBallen;

  const flytRettighet = useMemo((): "redigerer" | "leser" | undefined => {
    if (!minFlytInfo || !oppgaveDetalj || !dokumentflyterRå) return undefined;
    const op = oppgaveDetalj as unknown as { dokumentflytId?: string | null };
    if (!op.dokumentflytId) return undefined;
    const rå = dokumentflyterRå as unknown as Array<{ id: string; medlemmer: FlytMedlemRedigering[] }>;
    const flyt = rå.find((df) => df.id === op.dokumentflytId);
    if (!flyt) return undefined;
    const fi = minFlytInfo as { projectMemberId: string; gruppeIder: string[]; faggruppeIder?: string[] };
    return utledFlytRettighet(flyt.medlemmer, {
      projectMemberId: fi.projectMemberId,
      gruppeIder: fi.gruppeIder,
      faggruppeIder: fi.faggruppeIder ?? [],
    });
  }, [minFlytInfo, oppgaveDetalj, dokumentflyterRå]);

  const rettighetInput = useMemo(() => {
    if (!minFlytInfo) return undefined;
    return {
      erAdmin: (minFlytInfo.adminNiva !== null),
      minRolle,
      tillatelser: mineTillatelser,
      harBallen,
      flytRettighet,
    };
  }, [minFlytInfo, minRolle, mineTillatelser, harBallen, flytRettighet]);

  const endreStatusMutasjon = trpc.oppgave.endreStatus.useMutation({
    onSuccess: () => {
      utils.oppgave.hentMedId.invalidate({ id: id! });
      utils.oppgave.hentForProsjekt.invalidate();
    },
    // Bekreftelsesarket (DokumentHandlingslinje) lukkes optimistisk FØR svar — uten dette
    // gikk et offline/avvist Send/Besvar/Videresend ut som falsk suksess: arbeideren så
    // arket lukke seg og trodde mottakeren fikk dokumentet.
    onError: (feil: { message?: string }) => {
      Alert.alert(t("feil.kunneIkkeEndreStatus"), feil.message || t("feil.sjekkNettverk"));
    },
  });

  const oppdaterMutasjon = trpc.oppgave.oppdater.useMutation({
    onSuccess: () => {
      utils.oppgave.hentMedId.invalidate({ id: id! });
    },
    // Prioritet/tittel/beskrivelse lagres via .mutate() og modalen lukkes straks — uten
    // dette gikk en offline/avvist lagring ut som stille suksess og endringen forsvant.
    onError: (feil: { message?: string }) => {
      Alert.alert(t("feil.kunneIkkeLagre"), feil.message || t("feil.sjekkNettverk"));
    },
  });

  const slettMutasjon = trpc.oppgave.slett.useMutation({
    onSuccess: () => {
      // Rydd opp lokal SQLite-data
      const db = hentDatabase();
      if (db && id) {
        try {
          db.delete(oppgaveFeltdata).where(eq(oppgaveFeltdata.oppgaveId, id)).run();
          db.delete(opplastingsKo).where(eq(opplastingsKo.oppgaveId, id)).run();
        } catch {
          // Ignorer SQLite-feil ved opprydding
        }
      }
      utils.oppgave.hentForProsjekt.invalidate();
      utils.oppgave.hentForTegning.invalidate();
      // Funn A: HMS-lista (`hms.hentDokumenter`) er en egen query som ikke fanges
      // av oppgave-invalideringene — uten denne henger et slettet/forkastet
      // HMS-utkast igjen i HMS-fanen til manuell refresh.
      utils.hms.hentDokumenter.invalidate();
      router.back();
    },
    onError: (feil: { message?: string }) => {
      Alert.alert(t("feil.kunneIkkeSlett"), feil.message || t("feil.ukjentFeil"));
    },
  });

  // Spor 2 / 5a: Send inn HMS-utkast (mobil oppretter HMS via oppgave.opprett → draft).
  const hmsSendInnMutasjon = trpc.oppgave.hmsSendInn.useMutation({
    onSuccess: () => {
      utils.oppgave.hentMedId.invalidate({ id: id! });
      utils.oppgave.hentForProsjekt.invalidate();
      // Funn A: etter Send inn flytter dokumentet status (draft → received) i
      // HMS-fanen — invalidér HMS-lista så det oppdateres uten manuell refresh.
      utils.hms.hentDokumenter.invalidate();
    },
    onError: (feil: { message?: string }) => {
      Alert.alert(t("feil.ukjentFeil"), feil.message ?? "");
    },
  });

  // Kommentarer/dialog
  const kommentarQuery = trpc.oppgave.hentKommentarer.useQuery(
    { taskId: id! },
    { enabled: !!id },
  );
  const kommentarer = (kommentarQuery.data ?? []) as Array<{
    id: string;
    content: string;
    createdAt: string;
    user: { id: string; name: string | null; email: string };
  }>;

  const leggTilKommentarMutasjon = trpc.oppgave.leggTilKommentar.useMutation({
    onSuccess: () => {
      utils.oppgave.hentKommentarer.invalidate({ taskId: id! });
      settDialogTekst("");
      settDialogFeil(null);
      settVisDialogModal(false);
    },
    // Uten dette går et avvist/tidsavbrutt send ut som «skjer ingen ting». Teksten
    // står (nullstilles kun i onSuccess) så brukeren kan prøve igjen.
    onError: () => {
      settDialogFeil(t("oppgave.kommentarSendFeilet"));
    },
  });

  const håndterSendKommentar = useCallback(() => {
    if (!dialogTekst.trim() || !id) return;
    // Kommentaren sendes til serveren — uten nett skjedde det tidligere ingenting
    // (ingen kø for kommentarer, kun bilder). Blokker med tydelig beskjed; teksten
    // står så den kan sendes når dekningen er tilbake. Speiler eksport-PDF-vakten under.
    if (!erPaaNettet) {
      settDialogFeil(t("oppgave.kommentarKreverTilkobling"));
      return;
    }
    settDialogFeil(null);
    leggTilKommentarMutasjon.mutate({ taskId: id, content: dialogTekst.trim() });
  }, [dialogTekst, id, erPaaNettet, leggTilKommentarMutasjon, t]);

  const håndterSlett = useCallback(() => {
    Alert.alert(
      t("oppgave.slettOppgave"),
      t("bekreft.slettOppgave"),
      [
        { text: t("handling.avbryt"), style: "cancel" },
        {
          text: t("handling.slett"),
          style: "destructive",
          onPress: () => slettMutasjon.mutate({ id: id! }),
        },
      ],
    );
  }, [id, slettMutasjon]);

  // Funn B: HMS-melder forkaster sitt eget utkast — egen mikrotekst (ingen har
  // sett det, det legges i papirkurven), ikke den generelle «Slett oppgave»-
  // advarselen. Samme (myke) slett-mutasjon; kun dialogteksten skiller.
  const håndterForkast = useCallback(() => {
    Alert.alert(
      t("hms.forkast.tittel"),
      t("hms.forkast.bekreft"),
      [
        { text: t("handling.avbryt"), style: "cancel" },
        {
          text: t("hms.handling.forkast"),
          style: "destructive",
          onPress: () => slettMutasjon.mutate({ id: id! }),
        },
      ],
    );
  }, [id, slettMutasjon]);

  const {
    oppgave,
    erLaster,
    hentFeltVerdi,
    hentTilfoyelser,
    sisteKollisjoner,
    avvisKollisjoner,
    avvisningVarsel,
    lukkAvvisningVarsel,
    settVerdi,
    settKommentar,
    leggTilVedlegg,
    fjernVedlegg,
    erstattVedlegg,
    flyttVedlegg,
    erSynlig,
    erFeltLåst,
    valideringsfeil,
    lagre,
    harEndringer,
    erRedigerbar,
    lagreStatus,
    synkStatus,
    offlineModus,
    offlineHentetVed,
    offlineIkkeLastet,
  } = useOppgaveSkjema(id!, rettighetInput);

  // eksport-PDF (2026-09-05): oppgave + HMS avvik/RUH får samme server-rendrede PDF + in-app
  // forhåndsvisning som sjekkliste (speiler sjekkliste/[id].tsx). Ingen lokal HTML-bygging.
  // `erPaaNettet` hentes øverst (dialog-vakten trenger den før dette punktet).
  const [eksportMelding, settEksportMelding] = useState<{ type: "feil" | "advarsel"; tekst: string } | null>(null);
  const arkivIntensjonRef = useRef<"del" | "forhandsvis">("del");
  const [pdfForhandsvisFil, settPdfForhandsvisFil] = useState<string | null>(null);
  const rendrArkiv = trpc.arkiv.rendr.useMutation({
    onSuccess: async (res: {
      pdfBase64: string;
      filnavn: string;
      komplett: boolean;
      renderTimeout: boolean;
      dokumenter: { manglendeVedlegg: string[] }[];
    }) => {
      try {
        const filsti = `${FileSystem.cacheDirectory}${res.filnavn}`;
        await FileSystem.writeAsStringAsync(filsti, res.pdfBase64, {
          encoding: FileSystem.EncodingType.Base64,
        });
        if (arkivIntensjonRef.current === "forhandsvis") {
          settPdfForhandsvisFil(filsti);
        } else {
          await Sharing.shareAsync(filsti, {
            mimeType: "application/pdf",
            dialogTitle: `Del ${oppgave?.title ?? "oppgave"}`,
            UTI: "com.adobe.pdf",
          });
        }
      } catch (feil) {
        console.warn("eksport-PDF-håndtering feilet:", feil);
      }
      const antallMangler = res.dokumenter[0]?.manglendeVedlegg.length ?? 0;
      if (res.renderTimeout) {
        settEksportMelding({ type: "advarsel", tekst: t("eksport.advarselTimeout") });
      } else if (antallMangler > 0) {
        settEksportMelding({ type: "advarsel", tekst: t("eksport.advarselMangler", { antall: antallMangler }) });
      } else {
        settEksportMelding(null);
      }
    },
    onError: (error: { message?: string }) => {
      settEksportMelding({ type: "feil", tekst: error.message ?? t("eksport.feil") });
    },
  });

  const håndterEksport = useCallback(() => {
    if (!id) return;
    if (!erPaaNettet) {
      settEksportMelding({ type: "advarsel", tekst: t("eksport.kreverTilkobling") });
      return;
    }
    arkivIntensjonRef.current = "del";
    settEksportMelding(null);
    rendrArkiv.mutate({ dokumenter: [{ id, type: "oppgave" }] });
  }, [id, erPaaNettet, rendrArkiv, t]);

  const håndterForhåndsvisPdf = useCallback(() => {
    if (!id) return;
    if (!erPaaNettet) {
      settEksportMelding({ type: "advarsel", tekst: t("eksport.kreverTilkobling") });
      return;
    }
    arkivIntensjonRef.current = "forhandsvis";
    settEksportMelding(null);
    rendrArkiv.mutate({ dokumenter: [{ id, type: "oppgave" }] });
  }, [id, erPaaNettet, rendrArkiv, t]);

  const delForhåndsvistPdf = useCallback(async () => {
    if (!pdfForhandsvisFil) return;
    try {
      await Sharing.shareAsync(pdfForhandsvisFil, {
        mimeType: "application/pdf",
        dialogTitle: `Del ${oppgave?.title ?? "oppgave"}`,
        UTI: "com.adobe.pdf",
      });
    } catch (feil) {
      console.warn("Deling fra forhåndsvisning feilet:", feil);
    }
  }, [pdfForhandsvisFil, oppgave?.title]);

  // On-demand oversettelse av firmainnhold
  const prosjektKildesprak = (detaljQuery.data as unknown as { template?: { project?: { sourceLanguage?: string } } })?.template?.project?.sourceLanguage;
  const {
    oversettelser,
    laster: oversettelseLaster,
    visOversettKnapp,
    oversettFelt,
  } = useOversettelse(
    valgtProsjektId ?? undefined,
    prosjektKildesprak,
    oppgave?.template?.objects ?? [],
  );

  // Auto-hent værdata basert på dato og prosjektlokasjon
  useAutoVaer({
    prosjektId: valgtProsjektId,
    alleObjekter: oppgave?.template?.objects ?? [],
    hentFeltVerdi,
    settVerdi,
  });

  // P2 (tom-besvarelse): speiler server-guarden fra lokal svar-tilstand (samme delte
  // helper som web + server). Deaktiverer Besvar til minst ett svar-felt er utfylt.
  const besvarDeaktivertGrunn = useMemo(() => {
    const objs = (oppgave?.template?.objects ?? []) as { id: string; type: string }[];
    const data = Object.fromEntries(objs.map((o) => [o.id, hentFeltVerdi(o.id)]));
    return harMinstEttUtfyltFelt(objs, data) ? null : t("statushandling.laast.tomBesvarelse");
  }, [oppgave?.template?.objects, hentFeltVerdi, t]);

  // Påkrevd-felt-teller (M2): live antall gjenstående påkrevde synlige felt. Deaktiverer
  // framover-primær (Send/Besvar) + caption. Read-only speiling av `valider()` — muterer ikke.
  const paakrevdeFeltGjenstaar = useMemo(() => {
    const objs = (oppgave?.template?.objects ?? []) as { id: string; type: string; required?: boolean }[];
    let n = 0;
    for (const o of objs) {
      if (DISPLAY_TYPER.has(o.type)) continue;
      if (!o.required) continue;
      if (!erSynlig(o as Parameters<typeof erSynlig>[0])) continue;
      const v = hentFeltVerdi(o.id).verdi;
      if (v === null || v === undefined || v === "" || (Array.isArray(v) && v.length === 0)) n++;
    }
    return n;
  }, [oppgave?.template?.objects, erSynlig, hentFeltVerdi]);

  // Autolagret-mikrotekst (M2): stemple tidspunkt når en lokal lagring fullfører.
  const [sisteLagretTid, settSisteLagretTid] = useState<Date | null>(null);
  useEffect(() => {
    if (lagreStatus === "lagret") settSisteLagretTid(new Date());
  }, [lagreStatus]);
  const sisteLagretTekst = useMemo(
    () => (sisteLagretTid ? t("dokument.lagretAutomatisk", { tid: formaterKlokke(sisteLagretTid) }) : null),
    [sisteLagretTid, t],
  );

  const håndterTilbake = useCallback(async () => {
    if (harEndringer) {
      await lagre();
    }
    router.back();
  }, [harEndringer, lagre, router]);

  // «Lagre og lukk» (M2): lagrer og navigerer tilbake. Validerer ALDRI — utkast skal
  // kunne være ufullstendige (fabel 2026-07-30). Autolagring har allerede persistert.
  const håndterLagreOgLukk = useCallback(async () => {
    await lagre();
    router.back();
  }, [lagre, router]);

  const endrePrioritet = useCallback(
    (nyPrioritet: string) => {
      if (!oppgave) return;
      oppdaterMutasjon.mutate({ id: oppgave.id, priority: nyPrioritet as "low" | "medium" | "high" | "critical" });
    },
    [oppgave, oppdaterMutasjon],
  );

  const lagreTittel = useCallback(() => {
    if (!oppgave || !tittelUtkast.trim()) return;
    oppdaterMutasjon.mutate({ id: oppgave.id, title: tittelUtkast.trim() });
    settVisTittelModal(false);
  }, [oppgave, tittelUtkast, oppdaterMutasjon]);

  const lagreBeskrivelse = useCallback(() => {
    if (!oppgave) return;
    oppdaterMutasjon.mutate({ id: oppgave.id, description: beskrivelseUtkast.trim() || undefined });
    settVisBeskrivelseModal(false);
  }, [oppgave, beskrivelseUtkast, oppdaterMutasjon]);

  // Beregn objekter og repeater-logikk FØR tidlige returns (hooks må alltid kjøres)
  const objekter = useMemo(() =>
    (oppgave?.template?.objects ?? []).slice().sort((a, b) => {
      const zoneA = (a.config as Record<string, unknown>)?.zone === "topptekst" ? 0 : 1;
      const zoneB = (b.config as Record<string, unknown>)?.zone === "topptekst" ? 0 : 1;
      if (zoneA !== zoneB) return zoneA - zoneB;
      return a.sortOrder - b.sortOrder;
    }),
  [oppgave]);
  const repeaterIder = useMemo(() => new Set(
    objekter.filter((o) => o.type === "repeater").map((o) => o.id),
  ), [objekter]);
  const repeaterBarnIder = useMemo(() => new Set(
    objekter.filter((o) => o.parentId && repeaterIder.has(o.parentId)).map((o) => o.id),
  ), [objekter, repeaterIder]);
  const barneObjekterMap = useMemo(() => {
    const m = new Map<string, typeof objekter>();
    for (const obj of objekter) {
      if (obj.parentId && repeaterIder.has(obj.parentId)) {
        const liste = m.get(obj.parentId) ?? [];
        liste.push(obj);
        m.set(obj.parentId, liste);
      }
    }
    return m;
  }, [objekter, repeaterIder]);

  if (erLaster) {
    return (
      <SafeAreaView className="flex-1 items-center justify-center bg-gray-50">
        <ActivityIndicator size="large" color="#1e40af" />
        <Text className="mt-3 text-sm text-gray-500">{t("oppgave.henter")}</Text>
      </SafeAreaView>
    );
  }

  // Offline/feilet OG dokumentet er ikke lastet ned — tydelig vei videre, ikke evig spinner.
  if (offlineIkkeLastet) {
    return (
      <SafeAreaView className="flex-1 items-center justify-center bg-gray-50 px-8">
        <CloudOff size={32} color="#9ca3af" />
        <Text className="mt-3 text-center text-base text-gray-600">{t("offline.ikkeLastetNed")}</Text>
        <Pressable onPress={() => router.back()} className="mt-4">
          <Text className="text-blue-600">{t("dokument.gaaTilbake")}</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  if (!oppgave) {
    return (
      <SafeAreaView className="flex-1 items-center justify-center bg-gray-50">
        <Text className="text-base text-gray-500">{t("oppgave.ikkeFunnet")}</Text>
        <Pressable onPress={() => router.back()} className="mt-4">
          <Text className="text-blue-600">{t("dokument.gaaTilbake")}</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  const nummer = formaterNummer(oppgave.template?.prefix, oppgave.number);
  // Kontraktssak-runde 1 (tavle 2, samme som web): egen klasse-linje med nummeret. Nummeret
  // flyttes ut av header-baren dit, så vanlige oppgaver er uendret.
  const erKontraktssak =
    (oppgaveDetalj as { template?: { subdomain?: string | null } } | undefined)?.template?.subdomain === "kontrakt";

  // Spor 2 / 5a + Beslutning 1 (Blokk 10): HMS-melder redigerer sitt eget dokument når ballen
  // ligger hos melder-leddet (Ledd 1) og saken ikke er terminal — utkast (draft) ELLER etter
  // Returner (responded). Behandler er read-only på melderens felt (5c). Speiler web-detaljen.
  const erHms = (oppgaveDetalj as { template?: { domain?: string } } | undefined)?.template?.domain === "hms";
  const bestillerUserId = (oppgaveDetalj as { bestillerUserId?: string } | undefined)?.bestillerUserId;
  const erMelder = !!bestillerUserId && bestillerUserId === bruker?.id;
  const hmsAktivPosisjon = (oppgaveDetalj as { aktivPosisjon?: number | null } | undefined)?.aktivPosisjon;
  const erTerminalHms = ["closed", "approved", "cancelled", "rejected"].includes(oppgave.status);
  const ballHosMelder =
    !erTerminalHms &&
    (oppgave.status === "draft" ||
      hmsAktivPosisjon === 1 ||
      (hmsAktivPosisjon == null && oppgave.status === "responded"));
  // Offline (speil-render) er ALLTID lesemodus, uansett rettighet/HMS-gren (LES-vedtaket).
  const leseModus = offlineModus ? true : erHms ? !(erMelder && ballHosMelder) : !erRedigerbar;
  // Godkjent-lås på vedlegg (Kenneth-vedtak 2026-10-21): på en avsluttet rapport (approved/
  // closed/cancelled) kan vedlegg ikke annoteres/erstattes/slettes — også for admin. Skiller
  // seg fra leseModus (som admin omgår); styrer KUN tilbehøret, ikke feltverdien.
  const vedleggLaast = TERMINALE_DOKUMENTSTATUSER.has(oppgave.status);

  // Tegningspunkt kan kun settes/flyttes i utkast: serveren (oppgave.oppdater) avviser
  // metadata-endring etter sending (append-only), kun `subject` slipper forbi. Visning
  // av punktet er alltid tillatt; redigering gates derfor på draft + online, ikke leseModus
  // (en mottaker i «received»/«in_progress» kan ellers ikke flytte oppretters punkt).
  const kanRedigerePunkt = !offlineModus && oppgave.status === "draft";

  // Sjekkliste-referanse
  const sjekklisteNummer = oppgave.checklist
    ? formaterNummer(oppgave.checklist.template?.prefix, oppgave.checklist.number)
    : null;

  return (
    // Annoteringseditoren sender ventende lagring før den fornyer en rå original (ORDRE 3, F1b).
    <SkjemaLagringProvider value={{ kanRedigere: !leseModus && !vedleggLaast, lagre }}>
    <SafeAreaView className="flex-1 bg-gray-100" edges={["top"]}>
      {/* Header */}
      <View className="bg-sitedoc-blue">
        <View className="flex-row items-center px-4 py-3">
          <Pressable onPress={håndterTilbake} hitSlop={12}>
            <ArrowLeft size={22} color="#ffffff" />
          </Pressable>
          <View className="flex-1 flex-row items-center gap-2 px-3">
            {nummer && !erKontraktssak && (
              <Text className="text-xs font-bold text-white/70">{nummer}</Text>
            )}
            <Text className="flex-1 text-sm font-semibold text-white" numberOfLines={1}>
              {oppgave.title}
            </Text>
          </View>
          <View className="flex-row items-center gap-1.5">
            {erRedigerbar && (
              <>
                {ventende > 0 && (
                  <View className="flex-row items-center gap-1">
                    <ActivityIndicator size="small" color="#fbbf24" />
                    <Text className="text-[10px] text-yellow-200">{ventende}</Text>
                  </View>
                )}
                {synkStatus === "synkroniserer" && <ActivityIndicator size="small" color="#93c5fd" />}
                {synkStatus === "lokalt_lagret" && ventende === 0 && <CloudOff size={14} color="#fbbf24" />}
                {synkStatus === "synkronisert" && ventende === 0 && lagreStatus === "idle" && <Cloud size={14} color="#86efac" />}
                {lagreStatus === "lagrer" && <ActivityIndicator size="small" color="#93c5fd" />}
                {lagreStatus === "lagret" && <Check size={16} color="#86efac" />}
                {lagreStatus === "feil" && <AlertTriangle size={16} color="#fca5a5" />}
              </>
            )}
            {/* Server-generert eksport-PDF (samme motor som web + sjekkliste). Offline:
                CloudOff signaliserer FØR tap at PDF krever nett. */}
            <Pressable
              onPress={håndterEksport}
              hitSlop={12}
              disabled={rendrArkiv.isPending}
              accessibilityLabel={erPaaNettet ? t("handling.lastNedPdf") : t("eksport.kreverTilkobling")}
            >
              {rendrArkiv.isPending
                ? <ActivityIndicator size="small" color="#ffffff" />
                : !erPaaNettet
                  ? <CloudOff size={18} color="#fbbf24" />
                  : <Share2 size={18} color="#ffffff" />}
            </Pressable>
            <StatusMerkelapp
              status={oppgave.status}
              perspektiv={perspektivEtikett(
                oppgave.status,
                { rolle: minRolle ?? null, harBallen, erAdmin: minFlytInfo?.adminNiva != null },
                "oppgave",
              )}
            />
            {(() => {
              const recipientGroup = (oppgaveDetalj as { recipientGroup?: { id: string; name: string | null } | null } | undefined)?.recipientGroup;
              if (!["sent", "received", "in_progress"].includes(oppgave.status)) return null;
              if (!recipientGroup?.name) return null;
              return (
                // Runde-2 (R5): seer-relativ «Venter på deg» / «Venter på: {navn}» (web-paritet).
                <View className="rounded bg-amber-50 px-1.5 py-0.5">
                  <Text className="text-xs font-medium text-amber-700">
                    {harBallen ? t("tabell.venterPaaDeg") : `${t("tabell.venterPaa")}: ${recipientGroup.name}`}
                  </Text>
                </View>
              );
            })()}
          </View>
        </View>
        {/* Flytlinje (M1) — én linje, tap → flyt-sheet */}
        {/* Steg 5: skjul flytlinje for HMS (paritet med web). */}
        {(oppgaveDetalj as { template?: { domain?: string } } | undefined)?.template?.domain !== "hms" && flytMedlemmer.length > 0 && (
          <Flytlinje
            medlemmer={flytMedlemmer}
            aktivPosisjon={(oppgaveDetalj as { aktivPosisjon?: number | null } | undefined)?.aktivPosisjon}
            harBallen={harBallen}
            meg={{ userId: minFlytInfo?.userId, gruppeIder: minFlytInfo?.gruppeIder }}
            overforinger={overforinger}
            flytNavn={(tilgjengeligeFlyter as { gjeldende?: { name?: string | null } | null } | null | undefined)?.gjeldende?.name ?? null}
            bundet={(tilgjengeligeFlyter as { gjeldende?: { bundet?: boolean } | null } | null | undefined)?.gjeldende?.bundet ?? false}
            formaterTid={formaterHistorikkDato}
          />
        )}
      </View>

      {/* Offline-LESING fase 2: viser lagret speil-versjon (tvungen lesemodus). */}
      {offlineModus && (
        <View className="flex-row items-center gap-2 bg-amber-50 px-3 py-2">
          <CloudOff size={14} color="#b45309" />
          <Text className="flex-1 text-xs text-amber-800">
            {offlineHentetVed != null
              ? t("offline.viserLagretVersjon", { tid: formaterHistorikkDato(new Date(offlineHentetVed)) })
              : t("offline.viserLagretVersjonUtenTid")}
          </Text>
        </View>
      )}

      {/* Kontraktssak-klasse (tavle 2, web-paritet): egen linje med nummeret, under header. */}
      {erKontraktssak && (
        <View className="flex-row items-center gap-1.5 border-b border-gray-200 bg-white px-4 py-2">
          <Scale size={14} color="#374151" />
          <Text className="text-sm text-gray-700">
            <Text className="font-medium">{t("dokumentklasse.kontraktssak")}</Text>
            {nummer ? ` · ${nummer}` : ""}
          </Text>
        </View>
      )}

      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={0}
      >

      {/* Innhold */}
      <ScrollView
        className="flex-1"
        contentContainerClassName="gap-2 p-3 pb-8"
        keyboardShouldPersistTaps="handled"
      >
        {/* Lokasjon (ORDRE 19) — felles felt med sjekklisten, øverst; skjules når malen sier
            showLocation === false (paritet med web). Tegning: trykk åpner tegningen for å
            sette/flytte punktet (utkast) eller se det. Uten lokasjon: tegningsvelger, og
            utkast får GPS-/sist-brukt-forslag som bekreftes med ett trykk. */}
        {visLokasjon(oppgaveDetalj?.template) && (() => {
          const tegning = oppgave.drawing;
          const kanÅpne = !!tegning && !!oppgaveDetalj?.drawing?.fileUrl;
          const tekst = tegning
            ? `${tegning.drawingNumber ? `${tegning.drawingNumber} ` : ""}${tegning.name}`
            : lokasjonOmfangVisning.slag === "byggeplass"
              ? lokasjonOmfangVisning.sted || t("lokasjonVelger.gjelderByggeplass")
              : lokasjonOmfangVisning.slag === "omrade"
                ? lokasjonOmfangVisning.navn || t("lokasjonVelger.omradeUtenNavn")
                : null;
          const undertekst = tegning
            ? kanÅpne
              ? kanRedigerePunkt ? t("oppgave.settPunktHint") : t("oppgave.sePunktHint")
              : null
            : lokasjonOmfangVisning.slag === "byggeplass" && lokasjonOmfangVisning.sted
              ? t("lokasjonVelger.gjelderByggeplass")
              : lokasjonOmfangVisning.slag === "omrade" && lokasjonOmfangVisning.navn && lokasjonOmfangVisning.typeNokkel
                ? t(lokasjonOmfangVisning.typeNokkel)
                : null;
          return (
            <LokasjonSeksjon
              tekst={tekst}
              undertekst={undertekst}
              kanRedigere={kanRedigerePunkt}
              foreslaa={kanRedigerePunkt && skalForeslaaLokasjon({
                status: oppgave.status,
                drawingId: oppgaveDetalj?.drawingId,
                lokasjonOmfang: oppgaveDetalj?.lokasjonOmfang,
              })}
              tegninger={tilgjengeligeTegninger}
              onAapne={
                kanÅpne
                  ? () => {
                      settTegningTempPosX(oppgaveDetalj?.positionX ?? null);
                      settTegningTempPosY(oppgaveDetalj?.positionY ?? null);
                      settVisTegningModal(true);
                    }
                  : !tekst && kanRedigerePunkt
                    ? () => settVisTegningVelger(true)
                    : undefined
              }
              onBekreftForslag={({ tegningId, byggeplassId }) => {
                oppdaterMutasjon.mutate({ id: id!, drawingId: tegningId, ...PUNKT_OMFANG });
                if (byggeplassId) settSistTegning(byggeplassId, tegningId);
              }}
            />
          );
        })()}
        {/* ORDRE (20) linja: byggeplass satt = oppgavens egen eller tegningens. «Velg» åpner
            tegningsvelgeren (mobil har ikke eget byggeplassvalg uten tegning). */}
        {visLokasjon(oppgaveDetalj?.template) && visByggeplassIkkeValgt({
          byggeplassId: oppgaveDetalj?.byggeplassId ?? oppgaveDetalj?.drawing?.byggeplassId ?? null,
          antallByggeplasser: bygninger.length,
          kanRedigere: kanRedigerePunkt && !leseModus,
        }) && <ByggeplassIkkeValgtLinje onVelg={() => settVisTegningVelger(true)} />}

        {/* Tittel */}
        <View className="rounded-lg bg-white p-4">
          <Text className="mb-1 text-xs font-medium text-gray-500">{t("oppgave.tittelLabel")}</Text>
          <Pressable
            onPress={() => {
              if (leseModus) return;
              settTittelUtkast(oppgave.title);
              settVisTittelModal(true);
            }}
          >
            <Text className="text-base font-semibold text-gray-900">{oppgave.title}</Text>
          </Pressable>
        </View>

        {/* Prioritet (skjulbar via mal) */}
        {(oppgave.template as Record<string, unknown>)?.showPriority !== false && (
        <View className="rounded-lg bg-white p-4">
          <Text className="mb-2 text-xs font-medium text-gray-500">{t("oppgave.prioritet")}</Text>
          <View className="flex-row gap-2">
            {PRIORITETER.map((p) => {
              const erValgt = oppgave.priority === p.verdi;
              return (
                <Pressable
                  key={p.verdi}
                  onPress={() => !leseModus && endrePrioritet(p.verdi)}
                  className={`rounded-full px-3 py-1.5 ${erValgt ? p.farge : "bg-gray-100"}`}
                >
                  <Text
                    className={`text-xs font-medium ${erValgt ? "" : "text-gray-500"}`}
                  >
                    {t(p.labelKey)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
        )}

        {/* Beskrivelse */}
        <View className="rounded-lg bg-white p-4">
          <Text className="mb-1 text-xs font-medium text-gray-500">{t("oppgave.beskrivelse")}</Text>
          <Pressable
            onPress={() => {
              if (leseModus) return;
              settBeskrivelseUtkast(oppgave.description ?? "");
              settVisBeskrivelseModal(true);
            }}
          >
            <Text className={`text-sm ${oppgave.description ? "text-gray-800" : "text-gray-400 italic"}`}>
              {/* Funn C: i leseModus gjør «Trykk for å legge til …» ingenting ved
                  trykk — vis nøytralt «—» i stedet for en falsk invitasjon. */}
              {oppgave.description || (leseModus ? "—" : t("oppgave.leggTilBeskrivelse"))}
            </Text>
          </Pressable>
        </View>

        {/* Sjekkliste-kobling */}
        {oppgave.checklist && (
          <Pressable
            onPress={() => router.push(`/sjekkliste/${oppgave.checklist!.id}`)}
            className="flex-row items-center gap-3 rounded-lg bg-blue-50 p-4"
          >
            <ClipboardCheck size={18} color="#2563eb" />
            <View className="flex-1">
              <Text className="text-xs font-medium text-blue-600">{t("oppgave.fraSjekkliste")}</Text>
              <Text className="text-sm text-blue-800">
                {sjekklisteNummer ? `${sjekklisteNummer} ` : ""}{oppgave.checklist.title}
              </Text>
            </View>
          </Pressable>
        )}

        {/* Emne — merkelapp for gjenfinning, synlig øverst i dokumentet også når tomt
            (ordre 2026-09-22). Redigerbart for den som kan redigere (samme leseModus),
            «Ingen emne» med etikett i lesemodus for andre. Skjules når malen sier
            showSubject === false. */}
        {(oppgave as { template?: { showSubject?: boolean } }).template?.showSubject !== false && (
          <View className="rounded-lg bg-white px-4 py-3">
            <EmneFelt
              emne={oppgave.subject ?? null}
              forslag={(oppgave as { template?: { subjects?: string[] } }).template?.subjects ?? []}
              leseModus={leseModus}
              onLagre={(emne) => oppdaterMutasjon.mutate({ id: oppgave.id, subject: emne })}
            />
          </View>
        )}

        {/* Kollisjons-/append-only-varsel (live): endringen din ble et NOTAT, ikke en endring —
            feltet var alt fylt. «Lagret» uten forklaring ville vært verre enn en tydelig feil. */}
        {sisteKollisjoner.length > 0 && (
          <View className="mb-3 flex-row items-start justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3">
            <Text className="flex-1 text-sm text-amber-800">
              {t("kollisjon.varsel.tekst", { antall: sisteKollisjoner.length })}
            </Text>
            <Pressable onPress={avvisKollisjoner} hitSlop={8}>
              <Text className="text-xs font-medium text-amber-700">{t("handling.lukk")}</Text>
            </Pressable>
          </View>
        )}

        {/* Avvisningsvarsel: en endring ble permanent avvist av serveren. Godkjent-teksten bare på
            avsluttet dokument, ellers en nøytral tekst (ORDRE 6). Vises ÉN gang; endringen beholdes lokalt. */}
        {avvisningVarsel && (
          <View className="mb-3 flex-row items-start justify-between gap-3 rounded-lg border border-red-300 bg-red-50 px-4 py-3">
            <Text className="flex-1 text-sm text-red-800">
              {t(avvisningVarsel)}
            </Text>
            <Pressable onPress={lukkAvvisningVarsel} hitSlop={8}>
              <Text className="text-xs font-medium text-red-700">{t("handling.lukk")}</Text>
            </Pressable>
          </View>
        )}

        {/* Malobjekter */}
        <UtfyllingSeksjoner
          objekter={objekter}
          feltStatus={(objekt) => {
            // Repeater-barn telles ikke som eget kontrollpunkt (repeateren teller for hele raden).
            if (repeaterBarnIder.has(objekt.id)) return null;
            return { synlig: erSynlig(objekt), harVerdi: harFeltVerdi(hentFeltVerdi(objekt.id).verdi) };
          }}
          render={(objekt) => {
          // Skip barn av repeatere — rendres inne i RepeaterObjekt
          if (repeaterBarnIder.has(objekt.id)) return null;
          // Sjekk synlighet (betinget felt)
          if (!erSynlig(objekt)) return null;

          // Signaturliste (SJA/HMS-runder): egen server-drevet ramme, ingen FeltWrapper.
          if (objekt.type === "signature_list") {
            return (
              <View key={objekt.id}>
                <RapportObjektRenderer
                  objekt={objekt}
                  verdi={null}
                  onEndreVerdi={() => {}}
                  leseModus={leseModus}
                  oppgaveIdForKo={oppgave.id}
                />
              </View>
            );
          }

          const erDisplay = DISPLAY_TYPER.has(objekt.type);
          // Bruk parentId fra DB (ny) med fallback til config (gammel)
          const erBetinget = harForelderObjekt(objekt) || harBetingelse(objekt.config);

          // Beregn nesting-nivå for gradert innrykk
          const hentNestingNivå = (obj: typeof objekt): number => {
            const pid = obj.parentId ?? (obj.config.conditionParentId as string | undefined);
            if (!pid) return 0;
            const forelder = objekter.find((o) => o.id === pid);
            if (!forelder) return 0;
            return 1 + hentNestingNivå(forelder);
          };
          const nestingNivå = hentNestingNivå(objekt);

          // Display-typer (heading, subtitle) rendres uten wrapper
          if (erDisplay) {
            return (
              <View key={objekt.id} className={erBetinget ? "ml-4 pl-3" : ""}>
                <RapportObjektRenderer
                  objekt={objekt}
                  verdi={null}
                  onEndreVerdi={() => {}}
                  leseModus={leseModus}
                />
              </View>
            );
          }

          // Utfyllbare felt med FeltWrapper
          const feltVerdi = hentFeltVerdi(objekt.id);
          // Append-only: verdi-feltet er låst, men kommentar/vedlegg er redigerbare
          const verdiLeseModus = leseModus || erFeltLåst(objekt.id);

          return (
            <FeltWrapper
              key={objekt.id}
              objekt={objekt}
              kommentar={feltVerdi.kommentar}
              vedlegg={feltVerdi.vedlegg}
              onEndreKommentar={(k) => settKommentar(objekt.id, k)}
              onLeggTilVedlegg={(v) => leggTilVedlegg(objekt.id, v)}
              onFjernVedlegg={(vId) => fjernVedlegg(objekt.id, vId)}
              onErstattVedlegg={(vId, nyUrl, nyttFilnavn, annotering) => erstattVedlegg(objekt.id, vId, nyUrl, nyttFilnavn, annotering)}
              onFlyttVedlegg={(vId, retning) => flyttVedlegg(objekt.id, vId, retning)}
              leseModus={leseModus}
              vedleggLaast={vedleggLaast}
              oppgaveIdForKo={oppgave.id}
              nestingNivå={nestingNivå}
              valideringsfeil={valideringsfeil[objekt.id]}
              oversettelser={oversettelser}
              oversettelseLaster={oversettelseLaster}
              onOversett={() => oversettFelt(objekt)}
              visOversettKnapp={visOversettKnapp}
              originalData={(feltVerdi as unknown as { original?: { spraak: string; verdi?: string; kommentar?: string } }).original}
              tilfoyelser={hentTilfoyelser(objekt.id)}
            >
              <RapportObjektRenderer
                objekt={objekt}
                verdi={feltVerdi.verdi}
                onEndreVerdi={(v) => settVerdi(objekt.id, v)}
                vedleggLaast={vedleggLaast}
                leseModus={verdiLeseModus}
                barneObjekter={barneObjekterMap.get(objekt.id)}
                oppgaveIdForKo={oppgave.id}
                tillatteFaggruppeIder={tillatteFaggruppeIder}
                forelderVerdi={
                  typeof objekt.config.styrendeFeltId === "string"
                    ? hentFeltVerdi(objekt.config.styrendeFeltId as string).verdi
                    : undefined
                }
                styrendeFelt={
                  typeof objekt.config.styrendeFeltId === "string"
                    ? objekter.find((o) => o.id === objekt.config.styrendeFeltId)
                    : undefined
                }
              />
            </FeltWrapper>
          );
          }}
        />

        {/* Dialog */}
        <View className="mt-4">
          <View className="flex-row items-center justify-between px-1 pb-2">
            <View className="flex-row items-center gap-2">
              <MessageCircle size={16} color="#6b7280" />
              <Text className="text-sm font-semibold text-gray-700">
                {t("oppgave.dialog")} {kommentarer.length > 0 ? `(${kommentarer.length})` : ""}
              </Text>
            </View>
            <Pressable
              onPress={() => {
                settDialogTekst("");
                settVisDialogModal(true);
              }}
              className="flex-row items-center gap-1 rounded-full bg-blue-50 px-3 py-1"
            >
              <Send size={12} color="#2563eb" />
              <Text className="text-xs font-medium text-blue-600">{t("oppgave.ny")}</Text>
            </Pressable>
          </View>
          {kommentarer.length > 0 ? (
            <View className="rounded-lg bg-white">
              {kommentarer.map((k, i) => (
                <View
                  key={k.id}
                  className={`px-3 py-2.5 ${i > 0 ? "border-t border-gray-100" : ""}`}
                >
                  <View className="flex-row items-center justify-between">
                    <Text className="text-xs font-medium text-gray-700">
                      {k.user.name ?? k.user.email}
                    </Text>
                    <Text className="text-xs text-gray-400">
                      {new Date(k.createdAt).toLocaleString("nb-NO", {
                        day: "2-digit",
                        month: "2-digit",
                        year: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </Text>
                  </View>
                  <Text className="mt-1 text-sm text-gray-800">{k.content}</Text>
                </View>
              ))}
            </View>
          ) : (
            <View className="rounded-lg bg-white px-3 py-4">
              <Text className="text-center text-xs text-gray-400">{t("oppgave.ingenKommentarer")}</Text>
            </View>
          )}
        </View>

        {/* Tidslinje */}
        {overforinger && overforinger.length > 0 && (
          <View className="mt-4">
            <View className="flex-row items-center gap-2 px-1 pb-2">
              <Clock size={16} color="#6b7280" />
              <Text className="text-sm font-semibold text-gray-700">{t("tidslinje.tittel")}</Text>
            </View>
            <View className="rounded-lg bg-white px-3 py-2">
              {overforinger.map((ovf, i) => {
                const erSiste = i === overforinger.length - 1;
                const harMottaker = ovf.recipientUser || ovf.recipientGroup;
                return (
                  <View key={ovf.id} className="flex-row">
                    {/* Vertikal linje + prikk */}
                    <View className="mr-3 items-center" style={{ width: 16 }}>
                      <View
                        className={`h-3 w-3 rounded-full ${erSiste ? "bg-blue-600" : "bg-gray-400"}`}
                        style={{ marginTop: 4 }}
                      />
                      {!erSiste && (
                        <View className="flex-1 bg-gray-200" style={{ width: 1 }} />
                      )}
                    </View>

                    {/* Innhold */}
                    <View className={`flex-1 ${!erSiste ? "pb-3" : ""}`}>
                      <View className="flex-row items-center gap-1.5">
                        <StatusMerkelapp status={ovf.fromStatus} />
                        <Text className="text-xs text-gray-400">→</Text>
                        <StatusMerkelapp status={ovf.toStatus} />
                        <Text className="ml-auto text-xs text-gray-400">
                          {formaterHistorikkDato(ovf.createdAt)}
                        </Text>
                      </View>
                      {/* Avsender → Mottaker */}
                      <View className="mt-0.5 flex-row items-center gap-1">
                        {ovf.sender?.name && (
                          <Text className="text-xs text-gray-500">{ovf.sender.name}</Text>
                        )}
                        {harMottaker && (
                          <>
                            <Text className="text-xs text-gray-400">→</Text>
                            <Text className="text-xs text-gray-500">
                              {ovf.recipientUser?.name ?? ovf.recipientGroup?.name}
                            </Text>
                          </>
                        )}
                      </View>
                      {ovf.comment && (
                        <Text className="mt-0.5 text-xs italic text-gray-500">
                          &ldquo;{ovf.comment}&rdquo;
                        </Text>
                      )}
                    </View>
                  </View>
                );
              })}
            </View>
          </View>
        )}
      </ScrollView>

      {/* Handlingslinje (M2) — P3-mønster: primær m/retning + split-▾.
          Spor 2 / 5a: HMS-melder med ballen (utkast/returnert) får dedikert Send inn/Forkast/
          Send tilbake i stedet for den generelle statuslinja — mobil oppretter HMS via
          oppgave.opprett (→ draft), så denne stien MÅ kunne sende inn + varsle behandler.
          Offline-LESING fase 2: skjult i offline-modus — ingen handlingsknapper fra speilet. */}
      {!offlineModus && (
      <View className="border-t border-gray-200 bg-white px-4 py-3">
        {/* Kontroll før sending: forhåndsvis den server-rendrede eksport-PDF-en i appen
            (speiler sjekkliste). Dekker oppgave + HMS avvik/RUH. */}
        <Pressable
          onPress={håndterForhåndsvisPdf}
          disabled={rendrArkiv.isPending}
          className="mb-3 flex-row items-center justify-center gap-2 rounded-lg border border-sitedoc-blue bg-white py-2.5"
          style={rendrArkiv.isPending ? { opacity: 0.5 } : undefined}
        >
          {rendrArkiv.isPending ? (
            <ActivityIndicator size="small" color="#1e40af" />
          ) : (
            <Eye size={16} color="#1e40af" />
          )}
          <Text className="text-sm font-semibold text-sitedoc-blue">{t("eksport.forhandsvis")}</Text>
        </Pressable>
        {eksportMelding && (
          <Text
            className={`mb-3 text-center text-xs ${eksportMelding.type === "feil" ? "text-red-600" : "text-amber-700"}`}
          >
            {eksportMelding.tekst}
          </Text>
        )}
        {erHms && erMelder && ballHosMelder ? (
          <View className="gap-2">
            <Text className="text-sm leading-relaxed text-gray-600">
              {oppgave.status === "draft" ? t("hms.utkast.forklaring") : t("hms.retur.forklaring")}
            </Text>
            <View className="flex-row gap-2">
              <Pressable
                onPress={() => hmsSendInnMutasjon.mutate({ id: id! })}
                disabled={hmsSendInnMutasjon.isPending}
                className="flex-1 items-center justify-center rounded-lg bg-sitedoc-blue py-3"
                style={hmsSendInnMutasjon.isPending ? { opacity: 0.5 } : undefined}
              >
                <Text className="text-base font-semibold text-white">
                  {oppgave.status === "draft" ? t("hms.handling.sendInn") : t("hms.handling.sendTilbake")}
                </Text>
              </Pressable>
              {oppgave.status === "draft" && (
                <Pressable
                  onPress={håndterForkast}
                  className="items-center justify-center rounded-lg border border-gray-300 px-5 py-3"
                >
                  <Text className="text-base font-semibold text-gray-700">{t("hms.handling.forkast")}</Text>
                </Pressable>
              )}
            </View>
          </View>
        ) : (
        <DokumentHandlingslinje
          status={oppgave.status}
          erLaster={endreStatusMutasjon.isPending}
          onEndreStatus={(nyStatus, kommentarTekst, mottaker) => {
            endreStatusMutasjon.mutate({
              id: id!,
              nyStatus: nyStatus as "draft" | "sent" | "received" | "in_progress" | "responded" | "approved" | "rejected" | "closed" | "cancelled",
              senderId: bruker?.id ?? "",
              kommentar: kommentarTekst,
              recipientUserId: mottaker?.userId,
              recipientGroupId: mottaker?.groupId,
              dokumentflytId: mottaker?.dokumentflytId,
            });
          }}
          onSlett={["draft", "cancelled"].includes(oppgave.status) ? håndterSlett : undefined}
          tilgjengeligeFlyter={(tilgjengeligeFlyter ?? null) as unknown as Parameters<typeof DokumentHandlingslinje>[0]["tilgjengeligeFlyter"]}
          minRolle={minRolle ?? null}
          adminNiva={minFlytInfo?.adminNiva ?? null}
          besvarDeaktivertGrunn={besvarDeaktivertGrunn}
          medlemmer={flytMedlemmer}
          aktivPosisjon={(oppgaveDetalj as { aktivPosisjon?: number | null } | undefined)?.aktivPosisjon}
          retningsrett={posisjonRett.retningsrett}
          harBallen={posisjonRett.harBallen}
          erAvsender={posisjonRett.erAvsender}
          erMedlemAvFlyt={posisjonRett.erMedlemAvFlyt}
          paakrevdeFeltGjenstaar={paakrevdeFeltGjenstaar}
          erRedigerbar={erRedigerbar}
          sisteLagretTekst={sisteLagretTekst}
          onLagreOgLukk={håndterLagreOgLukk}
        />
        )}
      </View>
      )}

      </KeyboardAvoidingView>

      {/* Forhåndsvisning av eksport-PDF (alltid montert, styrt av `synlig`) — speiler sjekkliste. */}
      <EksportPdfForhandsvisning
        synlig={pdfForhandsvisFil != null}
        filUri={pdfForhandsvisFil}
        tittel={oppgave?.title ?? t("eksport.forhandsvis")}
        onDel={delForhåndsvistPdf}
        onLukk={() => settPdfForhandsvisFil(null)}
      />

      {/* Tittel-redigeringsmodal */}
      <Modal visible={visTittelModal} animationType="slide" onRequestClose={() => settVisTittelModal(false)}>
        <ModalFlate kanter={["top", "bottom"]} className="flex-1 bg-white">
          <KeyboardAvoidingView
            behavior={Platform.OS === "ios" ? "padding" : undefined}
            className="flex-1"
          >
            <View className="flex-row items-center justify-between border-b border-gray-200 bg-[#1e40af] px-4 py-3">
              <Pressable onPress={() => settVisTittelModal(false)} hitSlop={8}>
                <Text className="text-sm font-medium text-white">{t("handling.avbryt")}</Text>
              </Pressable>
              <Text className="flex-1 px-3 text-center text-base font-semibold text-white">{t("oppgave.redigerTittel")}</Text>
              <Pressable
                onPress={lagreTittel}
                className="rounded-lg bg-white/20 px-4 py-1.5"
              >
                <Text className="text-sm font-semibold text-white">{t("oppgave.ferdig")}</Text>
              </Pressable>
            </View>
            <TextInput
              value={tittelUtkast}
              onChangeText={settTittelUtkast}
              placeholder={t("oppgave.tittelPlaceholder")}
              autoFocus
              className="flex-1 px-4 py-3 text-base text-gray-900"
            />
          </KeyboardAvoidingView>
        </ModalFlate>
      </Modal>

      {/* Beskrivelse-redigeringsmodal */}
      <Modal visible={visBeskrivelseModal} animationType="slide" onRequestClose={() => settVisBeskrivelseModal(false)}>
        <ModalFlate kanter={["top", "bottom"]} className="flex-1 bg-white">
          <KeyboardAvoidingView
            behavior={Platform.OS === "ios" ? "padding" : undefined}
            className="flex-1"
          >
            <View className="flex-row items-center justify-between border-b border-gray-200 bg-[#1e40af] px-4 py-3">
              <Pressable onPress={() => settVisBeskrivelseModal(false)} hitSlop={8}>
                <Text className="text-sm font-medium text-white">{t("handling.avbryt")}</Text>
              </Pressable>
              <Text className="flex-1 px-3 text-center text-base font-semibold text-white">{t("oppgave.beskrivelse")}</Text>
              <Pressable
                onPress={lagreBeskrivelse}
                className="rounded-lg bg-white/20 px-4 py-1.5"
              >
                <Text className="text-sm font-semibold text-white">{t("oppgave.ferdig")}</Text>
              </Pressable>
            </View>
            <TextInput
              value={beskrivelseUtkast}
              onChangeText={settBeskrivelseUtkast}
              placeholder={t("oppgave.beskrivelsePlaceholder")}
              multiline
              autoFocus
              textAlignVertical="top"
              className="flex-1 px-4 py-3 text-base text-gray-900"
            />
          </KeyboardAvoidingView>
        </ModalFlate>
      </Modal>

      {/* Dialog-modal */}
      <Modal visible={visDialogModal} animationType="slide" onRequestClose={() => settVisDialogModal(false)}>
        <ModalFlate kanter={["top", "bottom"]} className="flex-1 bg-white">
          <KeyboardAvoidingView
            behavior={Platform.OS === "ios" ? "padding" : undefined}
            className="flex-1"
          >
            <View className="flex-row items-center justify-between border-b border-gray-200 bg-[#1e40af] px-4 py-3">
              <Pressable onPress={() => { settVisDialogModal(false); settDialogFeil(null); }} hitSlop={8}>
                <Text className="text-sm font-medium text-white">{t("handling.avbryt")}</Text>
              </Pressable>
              <Text className="flex-1 px-3 text-center text-base font-semibold text-white">{t("oppgave.nyKommentar")}</Text>
              <Pressable
                onPress={håndterSendKommentar}
                disabled={!dialogTekst.trim() || leggTilKommentarMutasjon.isPending}
                className="rounded-lg bg-white/20 px-4 py-1.5"
              >
                <Text className="text-sm font-semibold text-white">
                  {leggTilKommentarMutasjon.isPending ? t("handling.sender") : t("handling.send")}
                </Text>
              </Pressable>
            </View>
            {dialogFeil && (
              <Text className="bg-amber-50 px-4 py-2 text-center text-xs text-amber-700">
                {dialogFeil}
              </Text>
            )}
            <TextInput
              value={dialogTekst}
              onChangeText={(tekst) => {
                settDialogTekst(tekst);
                if (dialogFeil) settDialogFeil(null);
              }}
              placeholder={t("oppgave.skrivKommentar")}
              multiline
              autoFocus
              textAlignVertical="top"
              className="flex-1 px-4 py-3 text-base text-gray-900"
            />
          </KeyboardAvoidingView>
        </ModalFlate>
      </Modal>

      {/* Tegningsvelger (ORDRE 19): oppgave uten lokasjon — valg lagrer tegningen. Åpnes også
          fra «Bytt tegning» i tegningsmodalen (ORDRE 28): punktet nullstilles og byggeplassen
          følger den nye tegningen på serveren. */}
      <Modal visible={visTegningVelger} animationType="slide" onRequestClose={() => settVisTegningVelger(false)}>
        <ModalFlate kanter={["top", "bottom"]} className="flex-1 bg-white">
          <View className="flex-row items-center justify-between bg-sitedoc-blue px-4 py-3">
            <Pressable onPress={() => settVisTegningVelger(false)} hitSlop={8}>
              <Text className="text-sm font-medium text-white">{t("handling.avbryt")}</Text>
            </Pressable>
            <Text className="text-sm font-semibold text-white">{t("lokasjonVelger.velgLokasjon")}</Text>
            <View style={{ width: 50 }} />
          </View>
          <TegningVelgerListe
            tegninger={tilgjengeligeTegninger}
            bygninger={bygninger}
            valgtTegningId={null}
            // ORDRE (20b) punkt 3: byggeplassene øverst — ett trykk setter byggeplass, tegning er
            // frivillig. Tegning/pin/område nullstilles (samme regel som web-chipen); med
            // drawingId null vinner ønsket byggeplass på serveren (velgTaskByggeplass).
            valgtByggeplassId={oppgaveDetalj?.byggeplassId ?? oppgaveDetalj?.drawing?.byggeplassId ?? null}
            // ORDRE (21): kun uten tegning — med tegning følger byggeplassen tegningen og byttes
            // ved å velge en tegning fra en annen byggeplass (byggeplassene skjules).
            onVelgByggeplass={kanVelgeByggeplassDirekte(oppgaveDetalj?.drawingId) ? (byggeplassId) => {
              if (byggeplassId !== (oppgaveDetalj?.byggeplassId ?? oppgaveDetalj?.drawing?.byggeplassId ?? null)) {
                oppdaterMutasjon.mutate({ id: id!, ...byggeplassByttInput(oppgaveDetalj?.lokasjonOmfang, byggeplassId) });
              }
              settVisTegningVelger(false);
            } : undefined}
            onVelg={(valgt) => {
              oppdaterMutasjon.mutate(byttTegningInput(id!, valgt.id));
              const byggeplassId = valgt.byggeplassId ?? valgt.byggeplass?.id ?? null;
              if (byggeplassId) settSistTegning(byggeplassId, valgt.id);
              settVisTegningVelger(false);
            }}
          />
        </ModalFlate>
      </Modal>

      {/* Tegningspunkt-modal: sett/flytt punktet på den tildelte tegningen. Åpnes kun
          når tegningen har en visbar fil (kanÅpne-vakten på kortet). onTrykk er aktiv
          bare utenfor lesemodus, så lesemodus ser punktet uten å kunne flytte det — bunnfeltet
          forklarer da låsen i stedet for Lagre. Blå «du er her»-prikk vises i begge modi. */}
      <Modal visible={visTegningModal} animationType="slide" onRequestClose={() => settVisTegningModal(false)}>
        <ModalFlate kanter={["top", "bottom"]} className="flex-1 bg-white">
          {(() => {
            const filUrl = oppgaveDetalj?.drawing?.fileUrl;
            if (!filUrl) return null;
            const tegningUrl = filUrl.startsWith("http") ? filUrl : `${AUTH_CONFIG.apiUrl}${filUrl}`;
            const markører: Markør[] =
              tegningTempPosX != null && tegningTempPosY != null
                ? [{ id: "pos", x: tegningTempPosX, y: tegningTempPosY, farge: "#ef4444" }]
                : [];
            const bunnfelt = tegningBunnfelt({ kanRedigerePunkt, offline: offlineModus, duErHer });
            return (
              <View className="flex-1">
                <TegningsVisning
                  tegningUrl={tegningUrl}
                  tegningNavn={
                    oppgave.drawing?.drawingNumber
                      ? `${oppgave.drawing.drawingNumber} ${oppgave.drawing.name}`
                      : oppgave.drawing?.name ?? t("oppgave.punktITegning")
                  }
                  onLukk={() => settVisTegningModal(false)}
                  onTrykk={
                    kanRedigerePunkt
                      ? (posX, posY) => {
                          settTegningTempPosX(posX);
                          settTegningTempPosY(posY);
                        }
                      : undefined
                  }
                  markører={markører}
                  gpsMarkør={duErHer}
                />
                {bunnfelt.visning === "lagre" ? (
                  <View className="flex-row items-center justify-between border-t border-gray-200 bg-white px-5 py-4">
                    {/* Bytt tegning (ORDRE 28) — samme plass som i sjekklisten. Tegningsmodalen
                        lukkes før velgeren åpnes (to Modaler oppå hverandre fryser iOS). */}
                    <Pressable
                      hitSlop={12}
                      onPress={() => {
                        settVisTegningModal(false);
                        settVisTegningVelger(true);
                      }}
                      className="rounded-lg px-3 py-2"
                    >
                      <Text className="text-sm font-medium text-blue-600">{t("felt.byttTegning")}</Text>
                    </Pressable>
                    <View className="flex-row items-center gap-3">
                    {bunnfelt.brukMinPosisjon && duErHer && (
                      <Pressable
                        hitSlop={8}
                        onPress={() => {
                          // Som et trykk på tegningen — lagres først med Lagre
                          settTegningTempPosX(duErHer.x);
                          settTegningTempPosY(duErHer.y);
                        }}
                        className="rounded-lg px-3 py-2.5"
                      >
                        <Text className="text-sm font-medium text-blue-600">{t("tegninger.brukMinPosisjon")}</Text>
                      </Pressable>
                    )}
                    <Pressable
                      hitSlop={8}
                      onPress={() => {
                        oppdaterMutasjon.mutate({
                          id: id!,
                          positionX: tegningTempPosX,
                          positionY: tegningTempPosY,
                          ...PUNKT_OMFANG,
                        });
                        settVisTegningModal(false);
                      }}
                      className="rounded-lg bg-blue-700 px-6 py-2.5"
                    >
                      <Text className="text-sm font-medium text-white">{t("handling.lagre")}</Text>
                    </Pressable>
                    </View>
                  </View>
                ) : (
                  <View className="border-t border-gray-200 bg-white px-5 py-4">
                    <Text className="text-center text-sm text-gray-500">
                      {offlineModus ? t("oppgave.punktLaastOffline") : t("oppgave.punktLaastSendt")}
                    </Text>
                  </View>
                )}
              </View>
            );
          })()}
        </ModalFlate>
      </Modal>
    </SafeAreaView>
    </SkjemaLagringProvider>
  );
}

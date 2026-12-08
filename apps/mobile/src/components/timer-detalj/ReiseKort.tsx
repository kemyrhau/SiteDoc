import { useEffect, useMemo, useState } from "react";
import { View, Text, Pressable, Modal, TextInput } from "react-native";
import { TastaturScrollView } from "./TastaturScrollView";
// eslint-disable-next-line no-restricted-imports -- pageSheet — samme mønster som SplittRadModal (simulator-målt 2026-08-31).
import { SafeAreaView } from "react-native-safe-area-context";
import { Check, X } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { randomUUID } from "expo-crypto";
import {
  fastEndeFor,
  manuellReiseTerskelTekst,
  medOverforingPeriodeId,
  periodeDatoFraOverforing,
  reiseFeltEndret,
  type ReiseFelt,
  type ReiseFeltEndring,
  type ReiseKortSperre,
} from "@sitedoc/shared";
import { forklaringTekst, useManuellReise, type ManuellReiseSpor, type ReiseKortValg } from "./useManuellReise";
import { VelgerFelt } from "./VelgerFelt";
import { FraTilTidFelt } from "./FraTilTidFelt";
import {
  erUtenOppmote,
  kjoreMinutterVist,
  reiseKortKanLagre,
  reiseKortRad,
  reiseKortSluttForStart,
  reiseKortTidRettet,
  TOMT_MANUELL_VALG,
  type ReiseKortManuellValg,
} from "./reiseKortManuell";
import { arbeidReiseRetningFor, foresSomBytte, kantRetningFor } from "./reiseArbeidstid";
import { RadHandlinger, type RadHandlingerProps } from "./prosjektkort/RadHandlinger";
import { hentOrganizationSettingLokalt } from "../../services/organizationSettingKatalog";
import { UnderprosjektVelgerModal } from "./TimerSeksjon";
import { KnappMedForklaring } from "../KnappMedForklaring";
import { hentByggeplasserForProsjektLokalt } from "../../services/byggeplassKatalog";
import { hentUnderprosjekterLokalt } from "../../services/timerKatalog";
import { registrerOverforing } from "../../services/oppmoteOverforing";
import { useTimerSync } from "../../providers/TimerSyncProvider";

/* ============================================================================
 *  POST 2026-11-15 (13) L2 § 7 C: reise-kortet («+ Reise»).
 *
 *  Erstatter `TimerRadModal` med `reise.laast` for NY reise-rad. Kortet viser
 *  Tur / Retur (+ overføringen første/siste dag i en periode, forhåndsvalgt),
 *  oppmøtestedet som tekst (bare når firmaet har flere), én resultatlinje og
 *  underprosjekt. Tid, kjøretid, lønnsart og aktivitet utledes — den ansatte
 *  velger aldri oppmøtested, maskin eller beskrivelse.
 *
 *  Lagre sperres (KnappMedForklaring) når resultatet har en sperre.
 *
 *  Del B (POST 2026-11-15 (13)): «Overføring til annet kontor» (≥ 2 aktive
 *  kontorer) setter et midlertidig oppmøtested ved lagring
 *  (`registrerOverforing`, optimistisk + kø); valg av eget faste kontor
 *  avslutter det. Kortlinjen «Midlertidig: X fra dd.mm · Avslutt» angrer.
 *
 *  O22 (vedtak-timer-web.md § Reisevinduet pkt 28): uten oppmøtested er kortet
 *  ikke sperret. Arbeideren skriver Start/Slutt selv (tidspunktet som henger på
 *  arbeidet er fylt ut), km-firma huker av for terskelen, og en blå tekst ber
 *  firmaadmin legge inn stedet. Offline — ingen nettkall (`reiseKortManuell.ts`).
 * ============================================================================ */

/** Antall timer skrevet av arbeideren («0,07» / «1.5») → minutter; tomt/ugyldig → null. */
function tilMinutter(tekst: string): number | null {
  const h = Number(tekst.trim().replace(",", "."));
  if (tekst.trim() === "" || !Number.isFinite(h) || h <= 0) return null;
  return Math.round(h * 60);
}

/** Timer til feltet: inntil to desimaler, norsk komma. */
function formaterAntall(timer: number): string {
  return (Math.round(timer * 100) / 100).toLocaleString("nb-NO");
}

/** YYYY-MM-DD → dd.mm */
function kortDato(d: string): string {
  return `${d.slice(8, 10)}.${d.slice(5, 7)}`;
}

export type ReiseKortLagring = {
  projectId: string;
  byggeplassId: string | null;
  lonnsartId: string;
  aktivitetId: string;
  timer: number;
  fraTid: string;
  tilTid: string;
  externalCostObjectId: string | null;
  reiseSpor: ManuellReiseSpor;
  /**
   * Funn 1 (Kenneth 2026-12-07): arbeideren skrev Start/Slutt selv med kjent oppmøtested.
   * Bekreft dag fester da tiden i reisekjeden (`perDato.reiseTid`), ellers flytter kjeden den.
   */
  tidRettet: boolean;
  /**
   * Reise under terskel (Kenneth 2026-12-08): «Reisen blir en egen rad med merket «Reise», men føres
   * som arbeidstid». Satt («ut»/«retur») når raden er arbeidstid; null på reisetid. Kalleren skriver
   * merket og flytter jobbens kant inne i rammen (`lokalKantFlytt`).
   */
  arbeidReiseRetning: "ut" | "retur" | null;
  /**
   * FASIT Q2 (Kenneth 2026-12-08): retningen jobbens kant flyttes etter når reisen står inne i jobben
   * (`lokalKantFlytt`) — arbeidstid-reisen og reisetid på vanlig tur/retur. null = ingen kantflytt.
   */
  kantRetning: "ut" | "retur" | null;
};

/** Funn 1: en ført reise som åpnes igjen (Bekreft dag) — kortet starter med disse valgene. */
export type ReiseKortStart = {
  retning: "tur" | "retur";
  startTid: string | null;
  sluttTid: string | null;
  kategoriValg: ReiseKortManuellValg["kategoriValg"];
  byggeplassId: string | null;
  externalCostObjectId: string | null;
};

const SPERRE_NOKKEL: Record<ReiseKortSperre, string> = {
  byggeplassPeriode: "timer.reiseKort.sperre.byggeplassPeriode",
  manglerKjoretid: "timer.reiseKort.sperre.manglerKjoretid",
  manglerDagstid: "timer.reiseKort.sperre.manglerDagstid",
  utenforDognet: "timer.reiseKort.sperre.utenforDognet",
  manglerArt: "timer.reiseTerskel.manglerArt",
  manglerRegel: "timer.reiseKort.sperre.manglerRegel",
};

export function ReiseKort({
  organizationId,
  userId,
  dato,
  projectId,
  sedelByggeplassId,
  aktivitetId,
  dagsrader,
  resolverLonnsartId,
  medOverforing,
  skjulOverforingRetninger = [],
  start,
  handlinger,
  onLagre,
  onLukk,
}: {
  organizationId: string;
  userId: string;
  dato: string;
  projectId: string;
  /** Sedelens (kontekstens) byggeplass — forhåndsvalgt mål. */
  sedelByggeplassId: string | null;
  /** Sedelens aktivitet — reise-raden får den automatisk. null → Lagre sperret. */
  aktivitetId: string | null;
  dagsrader: readonly { fraTid: string | null; tilTid: string | null; erReise: boolean; erOverforing?: boolean }[];
  resolverLonnsartId: string | null;
  /** false i Bekreft dag: der er overføringen alt en forslagsrad (unngår dobbel). */
  medOverforing: boolean;
  /** Retninger sedelen alt har en overføringsrad for — tilbys ikke igjen. */
  skjulOverforingRetninger?: ReadonlyArray<"ut" | "retur">;
  /** Funn 1: åpne en ført reise (Bekreft dag) i stedet for en ny. */
  start?: ReiseKortStart;
  /** Simulator steg 4 (2026-12-08): lagret reise i prosjektkortet — «Del opp» / «Slett» som i timer-raden. */
  handlinger?: RadHandlingerProps;
  onLagre: (l: ReiseKortLagring) => void;
  onLukk: () => void;
}) {
  const { t } = useTranslation();
  const { triggerSync } = useTimerSync();

  const byggeplasser = useMemo(
    () => hentByggeplasserForProsjektLokalt(projectId).map((b) => ({ id: b.id, navn: b.navn ?? "" })),
    [projectId],
  );
  const underprosjekter = useMemo(() => hentUnderprosjekterLokalt(projectId), [projectId]);
  const [byggeplassId, setByggeplassId] = useState<string | null>(
    start ? start.byggeplassId : (sedelByggeplassId ?? (byggeplasser.length === 1 ? byggeplasser[0]!.id : null)),
  );
  const [ecoId, setEcoId] = useState<string | null>(start?.externalCostObjectId ?? null);
  const [visEcoVelger, setVisEcoVelger] = useState(false);
  const [valg, setValgRaa] = useState<ReiseKortValg | null>(start ? { type: start.retning } : null);
  // O22 + funn 1: arbeiderens tider og føringsvalg — nullstilles når retningen byttes.
  const [manuell, setManuell] = useState<ReiseKortManuellValg>(
    start
      ? { startTid: start.startTid, sluttTid: start.sluttTid, kategoriValg: start.kategoriValg, fasteTider: true }
      : TOMT_MANUELL_VALG,
  );
  // Feltregelen (Kenneth 2026-12-08): feltene arbeideren har rørt, i rekkefølge (`reiseFeltEndret`).
  const [feltRekke, setFeltRekke] = useState<ReiseFelt[]>([]);
  // Q3 (Antall-felt på mobil: ja): det arbeideren skriver; null = vis timene fra resultatet.
  const [antallTekst, setAntallTekst] = useState<string | null>(null);
  const setValg = (v: ReiseKortValg | null) => {
    setValgRaa(v);
    setManuell(TOMT_MANUELL_VALG);
    setFeltRekke([]);
    setAntallTekst(null);
  };
  const tidsrundingMinutter = useMemo(
    () => hentOrganizationSettingLokalt(organizationId)?.tidsrundingMinutter ?? null,
    [organizationId],
  );

  const reise = useManuellReise({
    organizationId,
    userId,
    dato,
    projectId,
    byggeplassId,
    dagsrader,
    resolverLonnsartId,
    valg,
    skjulOverforingRetninger,
    medOverforing,
    kontekstByggeplassId: byggeplassId,
    manuellValg: manuell,
  });

  const { overforingValg, aktivtValg, resultat, oppmotestedNavn } = reise;
  // FASIT Kenneth 2026-12-07 («… alt inne i rammen»), også uten kjøretid: flyttet `løsReiseKort`
  // reisen inn i (eller ut av) rammen, tar feltene de flyttede tidene — ellers regner neste retting
  // fra de gamle (06:56–07:00). Etter synken flytter ikke resolveren mer (tidene står på kanten).
  const { flyttetTilRamme, fraTid: flyttetFra, tilTid: flyttetTil } = resultat;
  useEffect(() => {
    if (flyttetTilRamme) setManuell((m) => ({ ...m, startTid: flyttetFra, sluttTid: flyttetTil }));
  }, [flyttetTilRamme, flyttetFra, flyttetTil]);

  const erOverforing = aktivtValg.type === "overforing";
  const erKontor = aktivtValg.type === "kontor";
  const overforing = erOverforing ? reise.overforinger[aktivtValg.indeks] : undefined;
  const visByggeplassVelger = !erOverforing && !erKontor && byggeplasser.length > 1;
  const { kontorOppsett, kontorKall, kontorKonflikt, apenOverforing } = reise;
  const eco = underprosjekter.find((u) => u.id === ecoId) ?? null;

  const sperre = resultat.sperre;
  const kanLagre = reiseKortKanLagre({ resultat, kontorKonflikt, aktivitetId });
  const utenOppmote = erUtenOppmote(resultat);
  const sluttForStart = reiseKortSluttForStart(resultat);
  // O22: km-firma huker av om reisen var lengre enn terskelen (som web, O12 pkt 9).
  const regel = reise.regel;
  const kmFirma = regel?.reiseTerskelEnhet === "km" && regel.reiseTerskelM != null;
  // Funn 1 (mobil følger web, `ReiseKort.tsx:1641-1645`): med kjent oppmøtested og kjøretid kan
  // arbeideren rette Start/Slutt; under terskel kan turen føres som reisetid likevel (`:2021-2032`).
  const vanligTur = !erOverforing && !erKontor && !utenOppmote;
  // Funn 6: uten kjøretid/byggeplass (`utenKjoretid`) står feltene også med én tid tom — arbeideren skriver den.
  const utenKjoretid = vanligTur && resultat.utenKjoretid != null && resultat.utenKjoretid !== "utenOppmote";
  const kanRetteTid =
    vanligTur &&
    (utenKjoretid || (resultat.fraTid != null && resultat.tilTid != null)) &&
    sperre !== "manglerKjoretid" &&
    sperre !== "byggeplassPeriode";
  // Kenneth 2026-12-08 (FASIT 3: «Det skal være mulig å endre reisetiden til forskjellige varianter
  // etter bruker ens eget behov»): «Føres som» Reisetid/Arbeidstid, som web. km-firma har avhukingen.
  const visForesSom = vanligTur && !kmFirma && !!resultat.klassifisering;
  const kategori = manuell.kategoriValg ?? resultat.klassifisering?.kategori ?? null;
  const tidRetning: "tur" | "retur" = aktivtValg.type === "retur" ? "retur" : "tur";

  /**
   * Feltregelen (Kenneth 2026-12-08): feltet arbeideren ikke rørte regnes fra de to andre — Start
   * endret → Slutt = Start + kjøretid; Slutt endret → Start = Slutt − kjøretid; begge endret →
   * ingenting regnes. Ført reise (`start`): kjøretiden er radens varighet (som web).
   */
  function endreFelt(e: ReiseFeltEndring) {
    const antallMin =
      e.felt === "antall" ? null : antallTekst == null ? null : tilMinutter(antallTekst);
    const radVarighet =
      start && resultat.fraTid && resultat.tilTid && resultat.timer > 0 ? Math.round(resultat.timer * 60) : null;
    const ny = reiseFeltEndret(
      {
        rekke: feltRekke,
        start: manuell.startTid ?? resultat.fraTid,
        slutt: manuell.sluttTid ?? resultat.tilTid,
        antallMin,
        kjoretidMin: start ? radVarighet : resultat.utenKjoretid ? null : resultat.kjoretidMin,
        fastEnde: fastEndeFor(tidRetning, start ? null : resultat.naar),
      },
      e,
    );
    setFeltRekke([...ny.rekke]);
    setManuell((m) => ({ ...m, startTid: ny.start, sluttTid: ny.slutt }));
    if (e.felt !== "antall" && !ny.rekke.includes("antall")) setAntallTekst(null);
  }
  const antallVerdi =
    antallTekst ?? (resultat.fraTid && resultat.tilTid && resultat.timer > 0 ? formaterAntall(resultat.timer) : "");
  const antallFelt = (
    <View>
      <Text className="mb-1 text-sm font-medium text-gray-700">{t("timer.felt.antallTimer")}</Text>
      <TextInput
        value={antallVerdi}
        onChangeText={(tekst) => {
          setAntallTekst(tekst);
          endreFelt({ felt: "antall", verdi: tilMinutter(tekst) });
        }}
        keyboardType="decimal-pad"
        accessibilityLabel={t("timer.felt.antallTimer")}
        className="rounded-lg border border-gray-300 px-3 py-2.5 text-sm text-gray-900"
      />
    </View>
  );

  function lagre() {
    const rad = reiseKortRad({ resultat, kontorKonflikt, aktivitetId });
    if (!rad || !aktivitetId) return;
    const arbeidReiseRetning = arbeidReiseRetningFor(
      rad.reiseSpor,
      erOverforing && overforing
        ? { type: "overforing", retning: overforing.overforing.retning }
        : { type: aktivtValg.type === "retur" ? "retur" : erKontor ? "kontor" : "tur" },
    );
    let reiseSpor = rad.reiseSpor;
    if (erKontor && kontorKall) {
      // Perioden skrives FØR raden, så raden bærer periodens id i reiseRegel.
      const r = registrerOverforing({ userId, organizationId, ...kontorKall, id: randomUUID() });
      if (r.utfall === "konflikt") return;
      reiseSpor = medOverforingPeriodeId(reiseSpor, r.periodeId);
    }
    onLagre({
      projectId,
      byggeplassId: erKontor ? null : erOverforing ? (overforing?.byggeplassId ?? byggeplassId) : byggeplassId,
      lonnsartId: rad.lonnsartId,
      aktivitetId,
      timer: rad.timer,
      fraTid: rad.fraTid,
      tilTid: rad.tilTid,
      externalCostObjectId: ecoId,
      reiseSpor,
      tidRettet: reiseKortTidRettet(vanligTur, manuell),
      arbeidReiseRetning,
      kantRetning: vanligTur
        ? kantRetningFor({ arbeidReiseRetning, reiseSpor: rad.reiseSpor, retning: tidRetning })
        : arbeidReiseRetning,
    });
    if (erKontor) void triggerSync();
  }

  /** Avslutt uten reise: perioden slutter dagen før sedeldatoen (slettes om den startet i dag). */
  function avsluttOverforing() {
    registrerOverforing({
      userId,
      organizationId,
      handling: "slutt",
      dato: periodeDatoFraOverforing(dato, "00:00", "retur"),
    });
    setValg(null);
    void triggerSync();
  }

  const valgKnapp = (v: ReiseKortValg, tekst: string, key: string) => {
    const aktiv =
      v.type === aktivtValg.type &&
      (v.type !== "overforing" || (aktivtValg.type === "overforing" && v.indeks === aktivtValg.indeks)) &&
      (v.type !== "kontor" || (aktivtValg.type === "kontor" && v.oppmotestedId === aktivtValg.oppmotestedId));
    return (
      <Pressable
        key={key}
        onPress={() => setValg(v)}
        className={`rounded-lg border px-3 py-2.5 ${aktiv ? "border-blue-600 bg-blue-50" : "border-gray-300 bg-white"}`}
      >
        <Text className={`text-sm ${aktiv ? "font-medium text-blue-800" : "text-gray-800"}`}>{tekst}</Text>
      </Pressable>
    );
  };

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onLukk}>
      <SafeAreaView className="flex-1 bg-white">
        <View className="flex-row items-center justify-between border-b border-gray-200 px-4 py-3">
          <Pressable onPress={onLukk} hitSlop={8} accessibilityLabel={t("handling.avbryt")}>
            <X size={22} color="#374151" />
          </Pressable>
          <Text className="text-base font-semibold text-gray-900">{t("timer.reiseKort.tittel")}</Text>
          <View style={{ width: 22 }} />
        </View>
        <TastaturScrollView className="flex-1" contentContainerClassName="gap-4 p-4">
          <View className="flex-row flex-wrap gap-2">
            {valgKnapp({ type: "tur" }, t("timer.reiseKort.tur"), "tur")}
            {valgKnapp({ type: "retur" }, t("timer.reiseKort.retur"), "retur")}
          </View>
          {overforingValg.length > 0 && (
            <View className="gap-2">
              {overforingValg.map(({ o, indeks }) =>
                valgKnapp(
                  { type: "overforing", indeks },
                  t("timer.reiseKort.overforing", { fra: o.fraNavn, til: o.tilNavn }),
                  `ovf-${indeks}`,
                ),
              )}
            </View>
          )}

          {kontorOppsett && kontorOppsett.andre.length > 0 && (
            <View className="gap-2">
              <Text className="text-sm font-medium text-gray-700">{t("timer.reiseKort.annetKontor")}</Text>
              <View className="flex-row flex-wrap gap-2">
                {kontorOppsett.andre.map((id) =>
                  valgKnapp(
                    { type: "kontor", oppmotestedId: id },
                    t("timer.reiseKort.tilKontor", { navn: reise.kontorNavn(id) }),
                    `kontor-${id}`,
                  ),
                )}
              </View>
            </View>
          )}

          {!erOverforing && oppmotestedNavn && (
            <Text className="text-sm text-gray-700">
              {t("timer.reiseKort.fraOppmotested", { navn: oppmotestedNavn })}
            </Text>
          )}
          {/* O22: oppmøtested mangler — feltet sier det, og arbeideren skriver tiden selv. */}
          {utenOppmote && (
            <Text className="text-sm text-gray-700">
              {aktivtValg.type === "retur" ? t("timer.reiseKort.til") : t("timer.reiseKort.fra")}:{" "}
              {t("timer.reiseKort.oppmoteIkkeValgt")}
            </Text>
          )}

          {apenOverforing && apenOverforing.oppmotestedId && (
            <View className="flex-row items-center gap-2">
              <Text className="text-sm text-gray-700">
                {t("timer.reiseKort.midlertidigLinje", {
                  navn: reise.kontorNavn(apenOverforing.oppmotestedId),
                  dato: kortDato(apenOverforing.fraDato),
                })}
              </Text>
              <Text className="text-sm text-gray-400">·</Text>
              <Pressable onPress={avsluttOverforing} hitSlop={8}>
                <Text className="text-sm font-medium text-blue-700">{t("timer.reiseKort.avslutt")}</Text>
              </Pressable>
            </View>
          )}

          {visByggeplassVelger && (
            <View>
              <Text className="mb-1 text-sm font-medium text-gray-700">{t("timer.felt.byggeplass")}</Text>
              {byggeplasser.map((b) => (
                <Pressable
                  key={b.id}
                  onPress={() => setByggeplassId(b.id)}
                  className={`flex-row items-center justify-between border-b border-gray-100 px-3 py-2.5 ${
                    b.id === byggeplassId ? "bg-blue-50" : ""
                  }`}
                >
                  <Text className="text-sm text-gray-900">{b.navn}</Text>
                  {b.id === byggeplassId && <Check size={16} color="#1e40af" />}
                </Pressable>
              ))}
            </View>
          )}

          {/* Resultatlinjen: tid og kjøretid, deretter hvorfor arbeid/reise. */}
          {resultat.fraTid && resultat.tilTid && resultat.kjoretidMin != null && (
            <View>
              <Text className="text-sm font-medium text-gray-900">
                {t("timer.reiseKort.resultat", {
                  fraTid: resultat.fraTid,
                  tilTid: resultat.tilTid,
                  min: kjoreMinutterVist(resultat),
                })}
              </Text>
              {resultat.klassifisering && resultat.klassifisering.lonnsartId != null && (
                <Text className="mt-1 text-xs text-gray-500">
                  {forklaringTekst(
                    t,
                    resultat.klassifisering,
                    reise.lonnsartNavn(resultat.klassifisering.lonnsartId),
                  )}
                </Text>
              )}
            </View>
          )}

          {/* Funn 1: kjent oppmøtested — tiden kan rettes; tomt felt = forslaget over. */}
          {kanRetteTid && (
            <View className="gap-2">
              {utenKjoretid && (
                <Text className="text-xs text-gray-500">
                  {t(resultat.utenKjoretid === "utenByggeplass" ? "timer.reiseKort.utenByggeplass" : "timer.reiseKort.utenKjoretid")}
                </Text>
              )}
              <FraTilTidFelt
                fraTid={resultat.fraTid}
                tilTid={resultat.tilTid}
                tidsrundingMinutter={tidsrundingMinutter}
                onFraEndret={(hhmm) => endreFelt({ felt: "start", verdi: hhmm })}
                onTilEndret={(hhmm) => endreFelt({ felt: "slutt", verdi: hhmm })}
                paakrevd
              />
              {antallFelt}
              {sluttForStart && (
                <Text className="text-xs font-medium text-red-700">{t("timer.feil.sluttForStart")}</Text>
              )}
            </View>
          )}

          {/* Kenneth 2026-12-08 (FASIT 3): «Føres som» — regelen er valgt på forhånd. FASIT Q2: «Tidene
              står som de er når du bytter» — tidene som vises fryses som rettet (`foresSomBytte`). */}
          {visForesSom && (
            <View>
              <Text className="mb-2 text-sm font-medium text-gray-900">{t("timer.reiseKort.foresSom")}</Text>
              <View className="flex-row flex-wrap gap-2">
                {(["reisetid", "arbeidstid"] as const).map((k) => {
                  const aktiv = kategori === k;
                  return (
                    <Pressable
                      key={k}
                      onPress={() => setManuell((m) => foresSomBytte(m, resultat, k))}
                      accessibilityRole="button"
                      accessibilityState={{ selected: aktiv }}
                      className={`rounded-lg border px-3 py-2.5 ${aktiv ? "border-blue-600 bg-blue-50" : "border-gray-300 bg-white"}`}
                    >
                      <Text className={`text-sm ${aktiv ? "font-medium text-blue-800" : "text-gray-800"}`}>
                        {t(k === "reisetid" ? "timer.reisetid" : "timer.reiseKort.arbeidstid")}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          )}
          {/* FASIT 1–2: arbeidstid → egen rad merket «Reise», inne i arbeidsdagen. */}
          {vanligTur && kategori === "arbeidstid" && (
            <View className="rounded-lg border border-blue-100 bg-blue-50 px-3 py-2">
              <Text className="text-sm text-blue-900">
                {t(
                  resultat.klassifisering?.forklaring.type === "over"
                    ? "timer.reiseKort.arbeidstidInfo"
                    : "timer.reiseKort.underTerskelInfo",
                )}
              </Text>
            </View>
          )}

          {/* O22: manuell modus uten oppmøtested — Start/Slutt, antall timer, km-avhuking, blå tekst. */}
          {utenOppmote && (
            <View className="gap-3">
              <View className="rounded-lg border border-blue-100 bg-blue-50 px-3 py-2">
                <Text className="text-sm text-blue-900">{t("timer.reiseKort.utenOppmote")}</Text>
              </View>
              <FraTilTidFelt
                fraTid={resultat.fraTid}
                tilTid={resultat.tilTid}
                tidsrundingMinutter={tidsrundingMinutter}
                onFraEndret={(hhmm) => endreFelt({ felt: "start", verdi: hhmm })}
                onTilEndret={(hhmm) => endreFelt({ felt: "slutt", verdi: hhmm })}
                paakrevd
              />
              {antallFelt}
              {kmFirma && regel && resultat.klassifisering && (
                <Pressable
                  onPress={() =>
                    setManuell((m) => ({
                      ...m,
                      kategoriValg: m.kategoriValg === "reisetid" ? regel.reiseUnderTerskelType : "reisetid",
                    }))
                  }
                  className="flex-row items-center gap-2"
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: manuell.kategoriValg === "reisetid" }}
                >
                  <View
                    className={`h-5 w-5 items-center justify-center rounded border ${
                      manuell.kategoriValg === "reisetid" ? "border-blue-600 bg-blue-600" : "border-gray-400 bg-white"
                    }`}
                  >
                    {manuell.kategoriValg === "reisetid" && <Check size={14} color="#ffffff" />}
                  </View>
                  <Text className="text-sm text-gray-800">
                    {t("timer.reiseKort.merEnnKm", {
                      terskel: manuellReiseTerskelTekst(t, { type: "over", enhet: "km", terskelM: regel.reiseTerskelM! }),
                    })}
                  </Text>
                </Pressable>
              )}
              {resultat.klassifisering && resultat.klassifisering.lonnsartId != null && (
                <Text className="text-xs text-gray-500">
                  {forklaringTekst(
                    t,
                    resultat.klassifisering,
                    reise.lonnsartNavn(resultat.klassifisering.lonnsartId),
                  )}
                </Text>
              )}
              {sluttForStart && (
                <Text className="text-xs font-medium text-red-700">{t("timer.feil.sluttForStart")}</Text>
              )}
            </View>
          )}

          {/* Sperreårsaken synlig i kortet — på telefon er den ellers bare
              tilgjengelig ved trykk på den grå Lagre-knappen (L2 commit 9 / vilkår 1). */}
          {sperre && (
            <Text className="text-xs font-medium text-red-700">{t(SPERRE_NOKKEL[sperre])}</Text>
          )}
          {!sperre && kontorKonflikt && (
            <Text className="text-xs font-medium text-red-700">{t("timer.reiseKort.sperre.adminMidlertidig")}</Text>
          )}

          {underprosjekter.length > 0 && (
            <View>
              <Text className="mb-1 text-sm font-medium text-gray-700">{t("timer.felt.underprosjekt")}</Text>
              <VelgerFelt
                verdi={eco ? `${eco.proAdmId} — ${eco.kortNavn}` : null}
                placeholder={t("timer.velgUnderprosjekt")}
                onPress={() => setVisEcoVelger(true)}
              />
            </View>
          )}

          <KnappMedForklaring sperret={!kanLagre} forklaring={
              sperre
                ? t(SPERRE_NOKKEL[sperre])
                : kontorKonflikt
                  ? t("timer.reiseKort.sperre.adminMidlertidig")
                  : sluttForStart
                    ? t("timer.feil.sluttForStart")
                  : !aktivitetId
                    ? t("timer.feil.aktivitetPaakrevd")
                    : ""
            }>
            <Pressable
              onPress={lagre}
              disabled={!kanLagre}
              className={`items-center rounded-lg py-3 ${kanLagre ? "bg-blue-600" : "bg-gray-300"}`}
            >
              <Text className="text-sm font-semibold text-white">{t("handling.lagre")}</Text>
            </Pressable>
          </KnappMedForklaring>
          {handlinger ? <RadHandlinger handlinger={handlinger} /> : null}
        </TastaturScrollView>
        {visEcoVelger && (
          <UnderprosjektVelgerModal
            projectId={projectId}
            valgtId={ecoId}
            onVelg={(id) => {
              setEcoId(id);
              setVisEcoVelger(false);
            }}
            onLukk={() => setVisEcoVelger(false)}
          />
        )}
      </SafeAreaView>
    </Modal>
  );
}

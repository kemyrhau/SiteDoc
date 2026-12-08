import { useMemo, useState, type ReactNode } from "react";
import { View, Text, Pressable, Modal } from "react-native";
import { Clock } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { randomUUID } from "expo-crypto";
import {
  beregnJobbMaskinBrudd,
  dagensRammeVisning,
  byggNormtakBruddLinje,
  maskinKreverTimerad,
  timerFraMinutter,
  visVareforbrukKnapp,
} from "@sitedoc/shared";
import {
  matpauseKontekst,
  matpauseRegelTrigget,
  radKanBaerePause,
  pauseTrukketMinForRad,
} from "../../../services/matpause";
import { hentDatabase } from "../../../db/database";
import { useAuth } from "../../../providers/AuthProvider";
import { trpc } from "../../../lib/trpc";
import { useTimerSync } from "../../../providers/TimerSyncProvider";
import { useNettverk } from "../../../providers/NettverkProvider";
import { finnLonnsartLokalt, finnNormtakArtLokalt } from "../../../services/timerKatalog";
import { bruddForDag } from "../../../utils/fravaerNormtakMobil";
import { finnEquipmentLokalt } from "../../../services/maskinKatalog";
import { sikreLokalKortId } from "../../../services/kortIdLokal";
import { erReiseRadVisning } from "../../../utils/reiseRad";
import { formatNorskDato } from "../../../utils/dato";
import {
  linjerForProsjekt,
  statusOrd,
  dagsoversiktSum,
  dagSumTimer,
  type OversiktTimerRad,
  type OversiktMaskinRad,
  type ProsjektLinjer,
} from "../../../utils/dagsoversikt";
import { dagPaaKort } from "./dagPaaKort";
import { jobberUtenBeskrivelse, reiserUtenBeskrivelse } from "../../../utils/beskrivelseRegel";
import {
  kortNokkel,
  kortNokkelFor,
  kortValgFor,
  utenIdTilKort,
  utledetKortNokkel,
  raderPaaKort,
  lagretByggeplassForKort,
  vareByggeplassForKort,
  sendKnappTekst,
  type KortRad,
  type KortValg,
  type ProsjektKortValg,
  erProsjektKort,
  radProsjektId,
  type SedelKortKontekst,
} from "../../../lib/prosjektkortMobil";
import { formaterTimer, formaterMengde } from "../../../lib/tallformat";
import { TimerRadModal } from "../TimerSeksjon";
import { MaskinRadModal, TimeradVelgerModal } from "../MaskinSeksjon";
import { maskinerSomKreverRadenLokalt, utleieEnhetLokalt } from "../../../services/maskinKoblingLokal";
import { bruddTekst, lesJobbGrunnlag, skrivMedMaskinVakt } from "../../../services/maskinJobbLokalt";
import { arbeidsraderForMaskin, type TimeradKandidat } from "../../../utils/maskinTimerad";
import { SplittRadModal } from "../SplittRadModal";
import { KortVareforbrukModal } from "../KortVareforbrukModal";
import type { VisVarelinje } from "../VareforbrukLesListe";
import { ProsjektkortKontekst, type KortLaas } from "../prosjektkortKontekst";
import {
  leggTilTimerRad,
  oppdaterTimerRad,
  fjernTimerRad,
  oppdaterMaskinRad,
  fjernMaskinRad,
  type RadKontekst,
} from "./radLagring";
import {
  flyttKort,
  flyttMaskinRad,
  fjernTimerRadMedMaskiner,
  flyttVareLokalt,
  kortUtfallTekst,
  kortUtfallParametre,
  kanEndreVare,
  slettVarelinje,
  endreVareMengde,
  type KortUtfall,
  radInnhold,
  foelgKobletMaskin,
  loftByggeplassArv,
  trengerByggeplassLoft,
  type FlyttMaal,
} from "./kortRadFlytt";
import { KortValgModal } from "./KortValgModal";
import { FravaerKortModal } from "./FravaerKortModal";
import { skrivKortBeskrivelse } from "./kortBeskrivelse";
import { BekreftSlettModal } from "./BekreftSlettModal";
import { TastaturTekstInput, type TastaturLagre } from "../TastaturFerdig";
import type { Sedel, TimerRad, MaskinRad } from "../../../types/timer-detalj";
import { LinjeMerke } from "./LinjeStatus";
import { erLinjeStengt, kortHarLaastLinje, kortStengtNokkel, linjeTrykk } from "../../../utils/radStatus";

/**
 * ORDRE 36b (spec `dagsoversikt-beskrivelse-spec.md` § 2): dagsoversikten i
 * prosjektkort-modus. Erstatter samlesiden på `timer/[id]/prosjektkort` og
 * redigeringen på kortskjermen (`enkeltProsjekt`). Faste linjer pr. prosjekt,
 * bare grått og amber, to skriftstørrelser, ingen ikoner. Linjene åpner de
 * delte rad-modalene; ALL skriving går via `radLagring` (lagring C).
 *
 * Revidert plan RETUR 3: ett kort = (prosjekt, byggeplass, underprosjekt).
 * Prosjektnavnet står én gang, kortene under med «byggeplass · underprosjekt».
 * Rad-modalene åpnes med kortlås (byggeplass og underprosjekt grå); retting
 * går via «Flytt raden» (`kortRadFlytt.ts`). Reise hører til dagen
 * (`dagSeksjon`). Tillegg og utlegg hører til kortet (spec
 * tillegg-utlegg-prosjektkort § 3): samlesiden viser antallet i kortlinja,
 * føring skjer på kortskjermen.
 */

type TimerModal = {
  radId: string | null;
  kort: ProsjektKortValg;
  fokusBeskrivelse: boolean;
  /** M2 / B120 A: attestert linje åpnes som lesevindu. */
  lesemodus?: boolean;
};

type Flytt =
  | { radType: "timer"; rad: TimerRad; fra: ProsjektKortValg }
  | { radType: "maskin"; rad: MaskinRad; fra: ProsjektKortValg }
  | { radType: "vare"; vare: VisVarelinje; fra: ProsjektKortValg };

type KortBlokk = { valg: ProsjektKortValg; linjer: ProsjektLinjer<VisVarelinje> };

/** Effektiv byggeplass i kortlåsen — modalen viser kortets byggeplass. */
const laasFor = (k: ProsjektKortValg): KortLaas => ({ byggeplassId: k.byggeplassId, ecoId: k.ecoId });

type Splitt =
  | { radType: "timer"; original: TimerRad }
  | { radType: "maskin"; original: MaskinRad };

export function ProsjektkortDagsoversikt({
  sheetId,
  sedel,
  sedelKontekst,
  kort: alleKort,
  timerRader,
  maskinRader,
  varer,
  reiseLonnsartId,
  harEquipmentCache,
  varelagerProsjekter,
  normTimer,
  normtakTimer,
  ramme,
  rammeByggeplassNavn,
  prosjektNavn,
  byggeplassNavn,
  ecoNavn,
  dagSeksjon,
  tilleggRader,
  utleggRader,
  redigerbar,
  enkeltProsjekt = false,
  onAapneKort,
  onSkrivReiseBeskrivelse,
  onNyttKort,
  onEndreRamme,
  onEndreByggeplass,
  onSend,
  onPauseToggle,
  onEndret,
  onVarerLagret,
}: {
  sheetId: string;
  sedel: Sedel;
  sedelKontekst: SedelKortKontekst;
  /** Kortene i visningsrekkefølge (`kortNokler`). */
  kort: KortValg[];
  /** Alle dagens rader (overlapp og matpause gjelder hele dagen). */
  timerRader: TimerRad[];
  maskinRader: MaskinRad[];
  varer: VisVarelinje[];
  reiseLonnsartId: string | null;
  harEquipmentCache: boolean;
  varelagerProsjekter: string[];
  normTimer: number | null;
  /** U12: datoens eksakte norm (ukjent → null → intet tak). Bare B10 leser den. */
  normtakTimer: number | null;
  ramme: { fra: string; til: string; pauseMin: number };
  rammeByggeplassNavn: string | null;
  prosjektNavn: (projectId: string) => string;
  byggeplassNavn: (byggeplassId: string) => string | null;
  ecoNavn: (ecoId: string) => string;
  /**
   * Spec tillegg-utlegg-prosjektkort § 3.1: dagens tillegg/utlegg — telles pr.
   * kort i kortlinja («Tillegg n · Utlegg n»). Kortskjermen sender dem ikke.
   */
  tilleggRader?: readonly (KortRad & { attestertStatus?: string | null })[];
  utleggRader?: readonly KortRad[];
  /** Dagens reise — under kortene, over sum og Send. */
  dagSeksjon?: ReactNode;
  redigerbar: boolean;
  /** Kortskjermen: ett kort, uten sum-kort, Send og «+ Nytt prosjektkort». */
  enkeltProsjekt?: boolean;
  onAapneKort?: (kort: KortValg) => void;
  /** Runde 45: kortet har bare reise — reisen åpnes i «Dagen» med markøren i «Hva gjorde du?». */
  onSkrivReiseBeskrivelse?: (radId: string) => void;
  onNyttKort?: () => void;
  onEndreRamme?: () => void;
  onEndreByggeplass?: () => void;
  onSend?: () => void;
  /** 36b: kortskjermens matpause-flytt (dag-nivå); avhukingen vises i rad-modalen. */
  onPauseToggle?: (radId: string, vilHa: boolean) => void;
  onEndret: () => void;
  onVarerLagret: () => void;
}) {
  const { t } = useTranslation();
  const { bruker } = useAuth();
  const k: RadKontekst = { sheetId, organizationId: sedel.organizationId };
  // Spec § 11.2: fraværskortet (prosjekt `null`) har egen visning; resten er prosjektkort.
  const kort = useMemo(() => alleKort.filter(erProsjektKort), [alleKort]);

  const [timerModal, setTimerModal] = useState<TimerModal | null>(null);
  // ORDRE (33) c2: fraværskortet (spec § 11.5). `nyLinje` = åpnet fra «+ Fravær».
  const [fravaerKort, setFravaerKort] = useState<{ nyLinje: boolean } | null>(null);
  const [maskinModal, setMaskinModal] = useState<MaskinRad | null>(null);
  const [splitt, setSplitt] = useState<Splitt | null>(null);
  const [vareKort, setVareKort] = useState<ProsjektKortValg | null>(null);
  // Radform: ny vare ført fra en rad kobles til raden (`sheetTimerId`).
  const [vareRadId, setVareRadId] = useState<string | null>(null);
  const [vareValgt, setVareValgt] = useState<{ vare: VisVarelinje; kort: ProsjektKortValg } | null>(null);
  const [flytt, setFlytt] = useState<Flytt | null>(null);
  const [flyttFeil, setFlyttFeil] = useState<string | null>(null);
  // Kort-id d2c-2 (R24): «Flytt» av maskin som krever timerad — velg raden i målkortet.
  const [flyttTimerad, setFlyttTimerad] = useState<{
    radId: string;
    maal: FlyttMaal;
    kandidater: TimeradKandidat[];
  } | null>(null);
  // Kort-id d2c-2 (R24): sletting av timerad som bærer maskiner som krever den.
  const [slettTimerad, setSlettTimerad] = useState<{
    radId: string;
    maskiner: Array<{ id: string; navn: string }>;
  } | null>(null);
  const oppdaterVare = trpc.vareforbruk.oppdater.useMutation();
  // Punkt 7: «Endre mengde» (tekst i feltet; null = lukket) og «Slett» i vare-arket.
  const slettVare = trpc.vareforbruk.slett.useMutation();
  const [vareMengde, setVareMengde] = useState<string | null>(null);
  const [vareSlett, setVareSlett] = useState(false);
  const [vareFeil, setVareFeil] = useState<string | null>(null);
  const [vareLagrer, setVareLagrer] = useState(false);
  const { pushSedel } = useTimerSync();
  const { erPaaNettet } = useNettverk();

  // 36b: matpausen er dag-nivå — samme regel som dagskortets rad-kort.
  const { standardPauseMin } = useMemo(
    () => matpauseKontekst(sedel.organizationId, sedel.dato, timerRader),
    [sedel.organizationId, sedel.dato, timerRader],
  );
  const pauseRegelTrigget = useMemo(
    () => matpauseRegelTrigget(timerRader, standardPauseMin),
    [timerRader, standardPauseMin],
  );
  const matpauseFor = (rad: TimerRad) =>
    onPauseToggle && redigerbar && pauseRegelTrigget && radKanBaerePause(rad, standardPauseMin)
      ? {
          avhuket: rad.pauseMin > 0,
          trukketMin: pauseTrukketMinForRad(rad),
          // Lukker modalen: flyttet skrives med en gang, og en åpen modal ville
          // lagret radens gamle pause-bærer tilbake.
          onToggle: () => {
            setTimerModal(null);
            onPauseToggle(rad.id, !(rad.pauseMin > 0));
          },
        }
      : undefined;

  const oversiktTimer = useMemo<OversiktTimerRad[]>(
    () =>
      // Fraværskortets rader (spec § 11.2) er ikke prosjektrader — egen seksjon.
      timerRader.filter((r) => !r.utenProsjekt).map((r) => ({
        id: r.id,
        projectId: radProsjektId(r, sedel) ?? "",
        // Lagret verdi: null = arver dagens byggeplass (kortnøkkelen avgjør).
        byggeplassId: r.byggeplassId ?? null,
        externalCostObjectId: r.externalCostObjectId ?? null,
        kortId: r.kortId ?? null,
        timer: r.timer,
        fraTid: r.fraTid,
        tilTid: r.tilTid,
        pauseMin: r.pauseMin,
        beskrivelse: r.beskrivelse,
        erReise: erReiseRadVisning(r.erReise, r.lonnsartId, reiseLonnsartId),
        overtidsnivaa: finnLonnsartLokalt(r.lonnsartId)?.overtidsnivaa ?? null,
        // M2: linjas status fra siste synk (null = ukjent / ikke pullet).
        attestertStatus: r.attestertStatus ?? null,
      })),
    [timerRader, sedel.projectId, reiseLonnsartId],
  );
  const oversiktMaskin = useMemo<OversiktMaskinRad[]>(
    () =>
      maskinRader.map((r) => ({
        id: r.id,
        projectId: r.projectId ?? sedel.projectId,
        byggeplassId: r.byggeplassId ?? null,
        externalCostObjectId: r.externalCostObjectId ?? null,
        kortId: r.kortId ?? null,
        vehicleId: r.vehicleId,
        timer: r.timer,
        attestertStatus: r.attestertStatus ?? null,
      })),
    [maskinRader, sedel.projectId],
  );
  // Ordre c (T11): rader uten kort-id (varer fra serveren) → første kort med lik
  // nøkkel; samme regel som kortlista (`kortNokler`).
  const utenId = useMemo(
    () =>
      utenIdTilKort(sedelKontekst, [
        timerRader.filter((r) => !r.utenProsjekt),
        maskinRader,
        tilleggRader ?? [],
        utleggRader ?? [],
      ]),
    [sedelKontekst, timerRader, maskinRader, tilleggRader, utleggRader],
  );
  // Kortene grupperes pr. prosjekt (kortNokler sorterer prosjektene samlet).
  // Reise hører til dagen og telles bare i sum-kortet.
  // Reise under terskel (Kenneth 2026-12-08): «Reisen blir en egen rad med merket «Reise», men føres
  // som arbeidstid». Raden vises i dagens reiseliste (DagSeksjon), ikke som kortlinje, men teller som arbeid.
  const arbeidReiseIder = useMemo(
    () => new Set(timerRader.filter((r) => !r.utenProsjekt && r.arbeidReiseRetning != null).map((r) => r.id)),
    [timerRader],
  );
  const grupper = useMemo(() => {
    const arbeidTimer = oversiktTimer.filter((r) => !r.erReise && !arbeidReiseIder.has(r.id));
    const ut: { projectId: string; blokker: KortBlokk[] }[] = [];
    for (const valg of kort) {
      const linjer = linjerForProsjekt({
        projectId: valg.projectId,
        timer: arbeidTimer,
        maskin: oversiktMaskin,
        varer,
        utlegg: 0,
        harEquipmentCache,
        harVarelager: varelagerProsjekter.includes(valg.projectId),
        kort: { valg, sedel: sedelKontekst, utenId },
      });
      const siste = ut[ut.length - 1];
      if (siste?.projectId === valg.projectId) siste.blokker.push({ valg, linjer });
      else ut.push({ projectId: valg.projectId, blokker: [{ valg, linjer }] });
    }
    return ut;
  }, [kort, oversiktTimer, oversiktMaskin, varer, harEquipmentCache, varelagerProsjekter, sedelKontekst, utenId, arbeidReiseIder]);
  // Dagens ramme som web (Kenneth 2026-12-07 «… alt inne i rammen»): fra–til av alle dagens rader
  // med tid, også reise under terskel ført som arbeidstid; uten rader med tid står sedelens ramme.
  const visRamme = dagensRammeVisning(
    timerRader.filter((r) => r.attestertStatus !== "erstattet"),
    ramme,
  );
  // Dagssum fra minutter (Kenneth 2026-12-08): bare visning, avrundes én gang i `formaterTimer`.
  const reiseSum = oversiktTimer.filter((r) => r.erReise).reduce((a, r) => a + timerFraMinutter(r), 0);
  const arbeidReiseSum = oversiktTimer
    .filter((r) => !r.erReise && arbeidReiseIder.has(r.id))
    .reduce((a, r) => a + timerFraMinutter(r), 0);
  const kortSum = dagsoversiktSum(grupper.flatMap((g) => g.blokker.map((b) => b.linjer)));
  const sum = { ...kortSum, arbeid: kortSum.arbeid + arbeidReiseSum, reise: reiseSum };
  const status = statusOrd(sedel.status);

  // Radform (Kenneth 2026-11-12): kortet hver linje hører til (kortlås i
  // modalene) — samme filtrering som før via linjerForProsjekt.
  const kortFor = useMemo(() => {
    const timer = new Map<string, ProsjektKortValg>();
    const maskin = new Map<string, ProsjektKortValg>();
    const vare = new Map<string, ProsjektKortValg>();
    for (const g of grupper) {
      for (const b of g.blokker) {
        for (const r of [...b.linjer.arbeid, ...b.linjer.overtid]) timer.set(r.id, b.valg);
        for (const m of b.linjer.maskin) maskin.set(m.id, b.valg);
        for (const v of b.linjer.varer) vare.set(v.id, b.valg);
      }
    }
    return { timer, maskin, vare };
  }, [grupper]);
  // F6 (ORDRE F1–F6 MOBIL): webens `grupperPaaKort` (shared) via `dagPaaKort` — én linje
  // pr. rad i kortet sitt, maskin/varer under raden i samme kort, resten under «Uten rad».
  // Kortet hver linje står i er telefonens `kortNokkel`. Ingen sammenslåing.
  const { kort: kortGrupper, rader: dagRader } = useMemo(() => {
    const nokkel = (m: Map<string, ProsjektKortValg>) => (id: string) => {
      const v = m.get(id);
      return v ? kortNokkel(v) : undefined;
    };
    return dagPaaKort(
      {
        timer: oversiktTimer,
        maskin: maskinRader.map((m) => ({ ...m, projectId: m.projectId ?? sedel.projectId })),
        varer,
      },
      { timer: nokkel(kortFor.timer), maskin: nokkel(kortFor.maskin), vare: nokkel(kortFor.vare) },
    );
  }, [oversiktTimer, maskinRader, varer, kortFor, sedel.projectId]);
  const dag = { rader: dagRader };
  const kortEtterNokkel = useMemo(() => new Map(kort.map((v) => [kortNokkel(v), v])), [kort]);
  const kortUtenRader = kort.filter((valg) => !kortGrupper.some((g) => g.nokkel === kortNokkel(valg)));
  const blokkFor = (valg: ProsjektKortValg) =>
    grupper.flatMap((g) => g.blokker).find((b) => kortNokkel(b.valg) === kortNokkel(valg));
  const overtidSum = dag.rader.reduce((a, b) => a + (b.rad.overtidsnivaa != null ? b.rad.timer : 0), 0);
  // w9m (plan § 4.4): varselet pr. jobb, likt med serveren — førermaskiner mot
  // jobbens arbeid uten reise og uten pause. Døgn-maskiner varsles ikke her.
  const jobbBrudd = useMemo(() => {
    const d = hentDatabase();
    if (!d) return [];
    const g = lesJobbGrunnlag(d, sheetId, reiseLonnsartId);
    return beregnJobbMaskinBrudd(g.timer, g.maskin, g.pauseMin);
    // Radene og pausen er grunnlaget (lest fra SQLite) — ny lesing når de endres.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheetId, reiseLonnsartId, timerRader, maskinRader, sedel.pauseMin]);
  const maskinOverTak = grupper.flatMap((g) =>
    g.blokker.flatMap((b) => {
      const brudd = jobbBrudd.find(
        (j) =>
          j.nokkel === kortNokkel(b.valg) ||
          (!b.valg.kortId &&
            !j.kortId &&
            j.projectId === b.valg.projectId &&
            (j.externalCostObjectId ?? null) === (b.valg.ecoId ?? null)),
      );
      return brudd ? [{ valg: b.valg, maskinSum: brudd.maskinSum }] : [];
    }),
  );
  // Beslutning 3 + R33-T (Kenneth 2026-12-03, mobil-timeforing-plan § 3.3): Send sperres når
  // en arbeidsoppgave (kortet) ikke har tekst på noen arbeidsrad — én tekst pr. kort er nok.
  // «+ Beskrivelse» (vedtak § Beskrivelse pkt 2): shared `jobberSomManglerBeskrivelse` — et kort
  // uten tekst arver fra en arbeidsrad med tekst i et annet kort i samme kombinasjon (også senere).
  const kortUtenTekst = jobberUtenBeskrivelse(
    dag.rader.map((b) => ({ ...b.rad, attestertStatus: timerRader.find((r) => r.id === b.rad.id)?.attestertStatus ?? null })),
    (id) => {
      const v = kortFor.timer.get(id);
      return v ? { ...v, nokkel: kortNokkel(v) } : undefined;
    },
  );
  const manglerBeskrivelse = redigerbar ? ([...kortUtenTekst.values()][0] ?? null) : null;
  // Runde 45 (Kenneth 2026-12-06 «beskrivelse skal fylles ut»): et kort med bare reise uten tekst —
  // serverens synk avviser dagen (`kontrollerSending`), så telefonen sier fra og åpner reisen.
  const reiserUtenTekst = redigerbar
    ? reiserUtenBeskrivelse(timerRader.map((r) => ({ ...r, projectId: radProsjektId(r, sedel) })))
    : [];
  const reiseUtenTekst = reiserUtenTekst[0] ?? null;
  // ORDRE (33) c2 (U11/F4, TF9): fraværskortet teller i beskrivelses-sperren — ett felt pr. kort.
  const fravaerRader = timerRader.filter((r) => r.utenProsjekt);
  const fravaerManglerBeskrivelse =
    redigerbar && fravaerRader.some((r) => !(r.beskrivelse ?? "").trim());
  // B10 (ORDRE (33) c3, § 11.10.4): fravær med tak over resten av dagsnormen — det eneste
  // varselet om fravær og arbeid samme dag (N10). Ett trykk retter siste linje med tak;
  // med F9 = A sperres Send til bruddet er rettet. Hele dagens rader teller (N5).
  const normtakBrudd = useMemo(
    () =>
      bruddForDag({
        dagsnorm: normtakTimer,
        rader: timerRader.map((r) => ({
          id: r.id,
          lonnsartId: r.lonnsartId,
          timer: r.timer,
          erReise: erReiseRadVisning(r.erReise, r.lonnsartId, reiseLonnsartId),
        })),
        finnArt: finnNormtakArtLokalt,
      }),
    [normtakTimer, timerRader, reiseLonnsartId],
  );

  const timerRad = (id: string | null) => (id ? timerRader.find((r) => r.id === id) ?? null : null);
  const maskinNavn = (vehicleId: string) => {
    const e = finnEquipmentLokalt(vehicleId);
    if (!e) return vehicleId;
    return `${e.merke ?? ""} ${e.modell ?? ""}`.trim() || e.internNavn || vehicleId;
  };
  const t2 = (n: number) => `${formaterTimer(n)} ${t("timer.tEnhet")}`;

  const aapneTimer = (kortValg: ProsjektKortValg, radId: string | null, fokusBeskrivelse = false) => {
    // M2 / B120 A: en attestert linje åpnes som lesevindu — også når dagen ikke er redigerbar.
    const trykk = radId != null ? linjeTrykk(redigerbar, timerRader.find((r) => r.id === radId)?.attestertStatus) : null;
    const lesemodus = trykk === "les";
    if (radId != null ? trykk == null : !redigerbar) return;
    // M2 (S2): ny linje på et kort med attestert linje åpnes ikke.
    if (radId == null && kortErStengt(kortValg)) return;
    setTimerModal({ radId, kort: kortValg, fokusBeskrivelse, ...(lesemodus ? { lesemodus } : {}) });
  };
  // Maskinrader bærer aldri `uten_prosjekt` (K8) → alltid et prosjektkort.
  const kortForRad = (r: {
    projectId: string | null;
    byggeplassId?: string | null;
    externalCostObjectId?: string | null;
    kortId?: string | null;
  }): ProsjektKortValg => {
    const valg = kortValgFor(
      {
        projectId: r.projectId,
        byggeplassId: r.byggeplassId ?? null,
        externalCostObjectId: r.externalCostObjectId ?? null,
        kortId: r.kortId ?? null,
      },
      sedelKontekst,
    );
    // T11: linje uten id (vare fra serveren) → kortet den vises i.
    const kortId = valg.kortId ?? utenId.get(utledetKortNokkel(valg));
    return { ...valg, projectId: valg.projectId ?? "", ...(kortId ? { kortId } : {}) };
  };
  /**
   * Koblet = vises under en rad (samme regel som `raderForDag`: raden finnes og
   * prosjektet stemmer). Ellers «Uten rad» med egen flytt som før.
   */
  const erKoblet = (x: { sheetTimerId?: string | null; projectId: string | null }) =>
    x.sheetTimerId != null &&
    timerRader.some(
      (r) => r.id === x.sheetTimerId && radProsjektId(r, sedel) === (x.projectId ?? sedel.projectId),
    );
  // Kort-id d2c-2 (R24): kortets arbeidsrader — timeradene en maskin kan stå på.
  // RETUR 6 V2 (2026-12-08, web `page.tsx` `jobb`): en reise ført som arbeidstid er ikke jobbens
  // arbeidsrad — ellers ble turen kandidat (og `kandidater[0]` ved flytt av maskin).
  const arbeidsraderPaaKort = (kortValg: ProsjektKortValg): TimeradKandidat[] =>
    arbeidsraderForMaskin(
      raderPaaKort(timerRader, sedelKontekst, kortValg, utenId).filter((r) => !arbeidReiseIder.has(r.id)).map((r) => ({
        id: r.id,
        projectId: radProsjektId(r, sedel),
        kortId: r.kortId ?? null,
        timer: r.timer,
        erReise: erReiseRadVisning(r.erReise, r.lonnsartId, reiseLonnsartId),
        fraTid: r.fraTid,
        tilTid: r.tilTid,
      })),
    );
  // M2 (S2): kortet har en attestert linje → kortet mister «+» og «Del opp» (paritet med web, B118).
  // M2 RETUR vilkår 3: samme fire linjetyper som web og serveren (`hentKortInnhold`).
  const kortLinjer = (kortValg: ProsjektKortValg) => {
    const n = kortNokkel(kortValg);
    return {
      timer: raderPaaKort(timerRader, sedelKontekst, kortValg, utenId),
      maskin: maskinRader.filter((m) => kortNokkel(kortForRad(m)) === n),
      tillegg: (tilleggRader ?? []).filter((r) => kortNokkelFor(r, sedelKontekst) === n),
      varer: varer.filter((v) => {
        const vk = kortFor.vare.get(v.id);
        return vk != null && kortNokkel(vk) === n;
      }),
    };
  };
  const kortErStengt = (kortValg: ProsjektKortValg): boolean => kortHarLaastLinje(kortLinjer(kortValg));
  const startFlytt = (f: Flytt) => {
    setFlyttFeil(null);
    setFlytt(f);
  };

  const db = () => hentDatabase()!;
  // Ett trykk retter fraværslinja (N5/N6): ned til `rettTil`, eller slett ved 0.
  // Fra–til som ikke lenger stemmer med timene, tas bort (FM23: fravær uten klokkeslett).
  const rettNormtakBrudd = () => {
    if (!normtakBrudd || !redigerbar) return;
    const r = timerRad(normtakBrudd.radId);
    if (!r) return;
    if (normtakBrudd.rettTil <= 0) {
      fjernTimerRad(db(), k, r.id);
    } else {
      const res = oppdaterTimerRad(db(), k, r.id, {
        projectId: radProsjektId(r, sedel),
        byggeplassId: r.byggeplassId ?? null,
        lonnsartId: r.lonnsartId,
        aktivitetId: r.aktivitetId,
        timer: normtakBrudd.rettTil,
        externalCostObjectId: r.externalCostObjectId ?? null,
        fraTid: null,
        tilTid: null,
        beskrivelse: r.beskrivelse,
        pauseMin: r.pauseMin,
      });
      if (!res.ok) return;
    }
    onEndret();
  };
  const redigert = timerRad(timerModal?.radId ?? null);

  // RETUR 36c-2 P1 (a2): «Uten byggeplass» på en sedel med byggeplass —
  // løft arven ut før lagring, så NULL på raden betyr ekte «uten».
  const loftArvVedBehov = (kort: ProsjektKortValg) => {
    if (trengerByggeplassLoft(kort, sedelKontekst)) loftByggeplassArv(db(), sheetId, sedelKontekst);
  };

  // Ordre c (T12): «Flytt raden» får målkortets id — første kort med nøkkelen
  // (samme regel som kortlista). Finnes ikke noe kort der, eller «Flytt til nytt
  // kort»: ny id (spec § 2.4: nytt kort laget av brukeren får tilfeldig UUID).
  // w9m (plan § 4.4): flytt maskinen med serverens vakt — gir flyttingen et nytt
  // eller økt brudd på jobben, rulles den tilbake og teksten vises. Kort-id-en
  // utledes i vakten (`sikreLokalKortId`).
  const flyttMaskinMedVakt = (radId: string, maal: FlyttMaal, timeradId?: string): string | null => {
    const brudd = skrivMedMaskinVakt(db(), sheetId, reiseLonnsartId, (tx) =>
      flyttMaskinRad(tx, radId, maal, timeradId ?? null),
    );
    return brudd.length > 0 ? bruddTekst(t, db(), brudd) : null;
  };
  const flyttMaalKort = (til: ProsjektKortValg, nytt: boolean): ProsjektKortValg => ({
    ...til,
    kortId: (nytt ? undefined : utenId.get(utledetKortNokkel(til))) ?? randomUUID(),
  });
  // «Flytt til nytt kort» gjør en forskjell bare når det finnes et kort med
  // nøkkelen — og på samme nøkkel bare når kildekortet har flere arbeidsrader.
  const nyttKortTillatt = (fra: ProsjektKortValg) => (valg: ProsjektKortValg) =>
    utenId.has(utledetKortNokkel(valg)) &&
    (utledetKortNokkel(valg) !== utledetKortNokkel(fra) ||
      raderPaaKort(timerRader, sedelKontekst, fra, utenId).filter(
        (r) => !erReiseRadVisning(r.erReise, r.lonnsartId, reiseLonnsartId),
      ).length > 1);

  const utforFlytt = async (valgt: ProsjektKortValg, nytt = false) => {
    if (!flytt) return;
    // Kontrollør A1: også maskin og vare som flyttes alene får målkortets id.
    const til = flyttMaalKort(valgt, nytt);
    loftArvVedBehov(til);
    const maal: FlyttMaal = {
      projectId: til.projectId,
      byggeplassId: lagretByggeplassForKort(til, sedelKontekst),
      ecoId: til.ecoId,
      kortId: til.kortId ?? undefined,
    };
    if (flytt.radType === "timer") {
      // TILLEGG 2026-11-12 regel 1: raden tar med koblede maskiner OG varer,
      // timer og mengde uendret. Samme sti som «Endre kort» (server-varer først
      // etter push), så en synket vare aldri flyttes bare lokalt.
      const u = await flyttKort(
        db(),
        {
          sheetId,
          organizationId: sedel.organizationId,
          status: sedel.status,
          pauseMin: sedel.pauseMin,
          sedel: sedelKontekst,
          timerRader,
          maskinRader,
          reiseLonnsartId,
        },
        radInnhold({ rad: flytt.rad, maskinRader, varer }),
        flytt.fra,
        til,
        {
          erPaaNettet,
          pushSedel: () => pushSedel(sheetId),
          flyttVare: async (id, vm) => {
            await oppdaterVare.mutateAsync({
              id,
              projectId: vm.projectId,
              byggeplassId: vm.byggeplassId,
              externalCostObjectId: vm.ecoId,
            });
          },
        },
      );
      const feil = kortUtfallTekst(u, "flytt");
      if (u.utfall !== "ok" && u.utfall !== "uendret") onEndret();
      if (feil) {
        // ORDRE (35): overlapp bærer tidene, som på kortskjermen.
        setFlyttFeil(t(feil, { defaultValue: feil, ...kortUtfallParametre(u) }));
        if (u.utfall === "delvis") onVarerLagret();
        return;
      }
      setFlytt(null);
      onEndret();
      onVarerLagret();
      return;
    } else if (flytt.radType === "maskin") {
      // Kort-id d2c-2 (R24): maskin som krever timerad flyttes til en timerad i
      // målkortet — én rad: den; flere: brukeren velger; ingen: avvist med grunn.
      if (maskinKreverTimerad(utleieEnhetLokalt(db(), flytt.rad.vehicleId))) {
        const kandidater = arbeidsraderPaaKort(til);
        if (kandidater.length === 0) {
          setFlyttFeil(t("timer.maskinTimerad.flyttIngenArbeidsrad"));
          return;
        }
        if (kandidater.length > 1) {
          setFlyttTimerad({ radId: flytt.rad.id, maal, kandidater });
          return;
        }
        const avvist = flyttMaskinMedVakt(flytt.rad.id, maal, kandidater[0]!.id);
        if (avvist) {
          setFlyttFeil(avvist);
          return;
        }
      } else {
        const avvist = flyttMaskinMedVakt(flytt.rad.id, maal);
        if (avvist) {
          setFlyttFeil(avvist);
          return;
        }
      }
    } else {
      const v = flytt.vare;
      // Varer har ingen sedel-arv: kortets effektive byggeplass lagres (RETUR 4).
      const vareMaal: FlyttMaal = { ...maal, byggeplassId: vareByggeplassForKort(til) };
      // Linjen finnes på server: flytt der først (vaktene sjekker prosjekt og firma).
      if (v.syncStatus !== "pending" && v.syncStatus !== "avvist") {
        try {
          await oppdaterVare.mutateAsync({
            id: v.id,
            projectId: til.projectId,
            byggeplassId: vareMaal.byggeplassId,
            externalCostObjectId: til.ecoId,
          });
        } catch (e) {
          const melding = e instanceof Error ? e.message : String(e);
          setFlyttFeil(t(melding, { defaultValue: melding }));
          return;
        }
      }
      flyttVareLokalt(db(), v.id, vareMaal);
      sikreLokalKortId(db(), sheetId);
      setFlytt(null);
      onVarerLagret();
      return;
    }
    setFlytt(null);
    onEndret();
  };

  // Punkt 7: samme kall som kortsiden (`vareforbruk.oppdater`/`slett`) via
  // kortRadFlytt; ventende linje skrives bare lokalt.
  const lukkVare = () => {
    setVareValgt(null);
    setVareMengde(null);
    setVareSlett(false);
    setVareFeil(null);
  };
  const vareUtfall = (u: KortUtfall) => {
    if (u.utfall === "ok") {
      lukkVare();
      onVarerLagret();
      return;
    }
    if (u.utfall === "uendret") {
      setVareFeil(t("timer.feil.ugyldigAntall"));
      return;
    }
    const tekst =
      u.utfall === "offline" ? "timer.dagsoversikt.offlineVare" : kortUtfallTekst(u, "slett");
    setVareMengde(null);
    setVareSlett(false);
    setVareFeil(tekst ? t(tekst, { defaultValue: tekst }) : null);
  };
  const lagreVareMengde = async () => {
    if (!vareValgt || vareMengde === null || vareLagrer) return;
    setVareLagrer(true);
    try {
      vareUtfall(
        await endreVareMengde(db(), vareValgt.vare, Number(vareMengde.replace(",", ".")), {
          erPaaNettet,
          oppdaterVare: (input) => oppdaterVare.mutateAsync(input),
        }),
      );
    } finally {
      setVareLagrer(false);
    }
  };
  const bekreftSlettVare = async () => {
    if (!vareValgt || vareLagrer) return;
    setVareLagrer(true);
    try {
      vareUtfall(
        await slettVarelinje(db(), vareValgt.vare, {
          erPaaNettet,
          slettVare: async (id) => {
            await slettVare.mutateAsync({ id });
          },
        }),
      );
    } finally {
      setVareLagrer(false);
    }
  };

  const antallPaaKort = (rader: readonly KortRad[] | undefined, valg: ProsjektKortValg) =>
    (rader ?? []).filter((r) => kortNokkelFor(r, sedelKontekst) === kortNokkel(valg)).length;
  const kortHode = (valg: ProsjektKortValg) => {
    const tillegg = antallPaaKort(tilleggRader, valg);
    const utlegg = antallPaaKort(utleggRader, valg);
    return [
      valg.byggeplassId
        ? byggeplassNavn(valg.byggeplassId) ?? t("timer.byggeplass.ingenValgt")
        : t("timer.kortValg.utenByggeplass"),
      valg.ecoId ? ecoNavn(valg.ecoId) : null,
      tillegg > 0 ? `${t("timer.prosjektkort.kolonne.tillegg")} ${tillegg}` : null,
      utlegg > 0 ? `${t("timer.prosjektkort.kolonne.utlegg")} ${utlegg}` : null,
    ]
      .filter(Boolean)
      .join(" · ");
  };
  const kanForeVare = (projectId: string) =>
    visVareforbrukKnapp({ prosjektIderMedVarelager: varelagerProsjekter, projectId, erRedigerbar: redigerbar });
  const tidTekst = (r: { fraTid: string | null; tilTid: string | null }) =>
    r.fraTid && r.tilTid ? `${r.fraTid}–${r.tilTid}` : t("timer.dagsoversikt.utenTid");

  const maskinLinje = (m: MaskinRad) => (
    <View key={m.id}>
      <Verdi
        onPress={() => {
          // M2 / B120 A: attestert maskinlinje åpnes som lesevindu.
          if (linjeTrykk(redigerbar, m.attestertStatus) == null) return;
          setMaskinModal(m);
        }}
      >
        {maskinNavn(m.vehicleId)} · {t2(m.timer)}
      </Verdi>
      <LinjeMerke attestertStatus={m.attestertStatus} korrigertAv={m.korrigertAv} />
    </View>
  );
  const vareLinje = (v: VisVarelinje) => {
    const valg = kortFor.vare.get(v.id);
    return (
      <View key={v.id}>
        <Verdi
          onPress={() => {
            if (!valg || !kanForeVare(v.projectId)) return;
            setVareFeil(null);
            setVareValgt({ vare: v, kort: valg });
          }}
        >
          {v.vare.navn} {formaterMengde(v.antall)} {v.vare.enhet}
          {v.syncStatus === "pending" ? ` · ${t("timer.sync.venter")}` : ""}
        </Verdi>
        {/* Som VareforbrukLesListe: avvist linje viser serverens grunn. */}
        {v.syncStatus === "avvist" && v.feilmelding && (
          <Text className="text-sm text-amber-700">{t(v.feilmelding, { defaultValue: v.feilmelding })}</Text>
        )}
      </View>
    );
  };

  // ORDRE (27b): én linje pr. rad i kortet — «07:00–15:00 · 7,5 t · Timelønn».
  // Overtid er en linje som de andre; trykk åpner rad-vinduet for raden.
  // Kalles som funksjon (ikke komponent) så linjene ikke remountes ved hver render.
  // RETUR (27b), Kenneth 2026-11-16: maskin og varer registreres som før — under
  // linja de ble ført fra, med «+ Vare» koblet til linja (`setVareRadId(rad.id)`).
  function kortLinje({ rad, maskin, varer: radVarer }: (typeof dag.rader)[number], valg: ProsjektKortValg) {
    const lonnsart =
      rad.overtidsnivaa != null
        ? t("timer.dagsoversikt.overtid", { prosent: rad.overtidsnivaa })
        : finnLonnsartLokalt(timerRad(rad.id)?.lonnsartId ?? "")?.navn ?? null;
    const iBrudd = normtakBrudd?.radId === rad.id;
    return (
      <View key={rad.id}>
        <Pressable
          onPress={() => aapneTimer(valg, rad.id)}
          accessibilityRole="button"
          className="min-h-[44px] flex-row items-center gap-2 active:bg-gray-50"
        >
          <Clock size={16} color="#6b7280" />
          <Text
            className={`flex-1 text-sm ${iBrudd ? "text-amber-700" : "text-gray-900"}`}
            style={{ fontVariant: ["tabular-nums"] }}
          >
            {[tidTekst(rad), t2(rad.timer), lonnsart].filter(Boolean).join(" · ")}
          </Text>
        </Pressable>
        {/* M2 (MP18): «Returnert», «Attestert», «Korrigert av» fra siste synk. */}
        <LinjeMerke
          attestertStatus={timerRad(rad.id)?.attestertStatus}
          korrigertAv={timerRad(rad.id)?.korrigertAv}
        />
        {maskin.map((m) => maskinLinje(maskinRader.find((x) => x.id === m.id)!))}
        {radVarer.map(vareLinje)}
        {kanForeVare(rad.projectId) && !kortErStengt(valg) && (
          <Pressable
            onPress={() => {
              setVareRadId(rad.id);
              setVareKort(valg);
            }}
            className="min-h-[44px] justify-center active:bg-gray-50"
          >
            <Text className="text-sm font-medium text-gray-700">{t("timer.dagsoversikt.leggTilVare")}</Text>
          </Pressable>
        )}
      </View>
    );
  }

  // ORDRE (27b), timer.md § «Prosjektkort og dagskort — definisjon»: ett kort pr.
  // (prosjekt, byggeplass, underprosjekt) med linjene i tidsrekkefølge, én
  // beskrivelse og ett sett maskin/varer. Overtid deler aldri kortet.
  function prosjektkort(valg: ProsjektKortValg, gruppe: (typeof kortGrupper)[number] | undefined) {
    const rader = gruppe?.rader ?? [];
    const utenRad = gruppe?.utenRad ?? { maskin: [], varer: [] };
    const sumTimer = rader.reduce((a, b) => a + b.rad.timer, 0);
    // R33-T: kortet mangler tekst bare når ingen arbeidsrad i det har tekst. R33-S: og når
    // intet tidligere kort i samme kombinasjon har tekst (samme regel som Send-sperren).
    const utenTekst = kortUtenTekst.get(kortNokkel(valg)) ?? null;
    // Én beskrivelse pr. kort (ORDRE 24); gamle rader med ulik tekst vises alle, aldri skjult.
    const beskrivelser = [...new Set(rader.map((b) => (b.rad.beskrivelse ?? "").trim()).filter(Boolean))];
    const forsteRad = rader[0]?.rad ?? null;
    const stengt = kortErStengt(valg);
    return (
      <View
        key={kortNokkel(valg)}
        className="mx-4 mt-3 rounded-lg border border-gray-200 bg-white px-4 py-3"
        style={utenTekst && redigerbar ? { borderLeftWidth: 3, borderLeftColor: "#f59e0b" } : undefined}
      >
        {/* Som før (05c5488e `radBoks`): eneste prosjekt → navnet åpner raden (her kortets
            første linje); ellers åpner det kortet. Kort uten linjer: ingen handling, som før. */}
        <Pressable
          onPress={() =>
            enkeltProsjekt ? forsteRad && aapneTimer(valg, forsteRad.id) : onAapneKort?.(valg)
          }
          className="min-h-[44px] justify-center active:bg-gray-50"
        >
          <View className="flex-row items-baseline justify-between">
            <Text className="flex-1 text-base font-semibold text-gray-900">{prosjektNavn(valg.projectId)}</Text>
            {rader.length > 0 ? (
              <Text className="text-base font-semibold text-gray-900" style={{ fontVariant: ["tabular-nums"] }}>
                {t2(sumTimer)}
              </Text>
            ) : null}
          </View>
          <Text className="text-sm text-gray-500">{kortHode(valg)}</Text>
        </Pressable>
        {/* M2 + M1 RETUR 3 (b): stengt kort sier hvorfor «+» mangler og hva arbeideren gjør.
            R33-F: returnert dag → teksten sier hva som rettes (`kortStengtNokkel`). */}
        {redigerbar && stengt ? (
          <Text className="pb-1 text-sm text-gray-500">{t(kortStengtNokkel(sedel.status, kortLinjer(valg)))}</Text>
        ) : null}
        {rader.map((b) => kortLinje(b, valg))}
        {utenTekst ? (
          <Pressable onPress={() => aapneTimer(valg, utenTekst.id, true)} className="min-h-[44px] justify-center">
            <Text className="text-sm text-amber-700">{t("timer.dagsoversikt.manglerBeskrivelse")}</Text>
          </Pressable>
        ) : null}
        {beskrivelser.map((tekst) => (
          <Text key={tekst} className="py-2 text-sm text-gray-900">
            {tekst}
          </Text>
        ))}
        {/* Beslutning B: ukoblede (gamle) maskin- og varelinjer vises alltid, i kortet de hører til. */}
        {(utenRad.maskin.length > 0 || utenRad.varer.length > 0) && (
          <View>
            <Text className="py-2 text-sm font-semibold text-gray-700">{t("timer.dagsoversikt.utenRad")}</Text>
            {utenRad.maskin.map((m) => maskinLinje(maskinRader.find((x) => x.id === m.id)!))}
            {utenRad.varer.map(vareLinje)}
          </View>
        )}
        {forsteRad ? null : (
          // Kort uten arbeidsrad (nytt kort, eller bare maskin/varer/tillegg/utlegg):
          // «+ Legg til arbeid», så kortet ikke forsvinner.
          <>
            <Tom
              onPress={() => aapneTimer(valg, null)}
              leggTil={redigerbar && !stengt ? t("timer.prosjektkort.leggTilArbeid") : undefined}
            />
            {/* Som før: tom maskin åpner ny timer-rad med maskinseksjonen (P1). */}
            {blokkFor(valg)?.linjer.visMaskin && (
              <Tom
                onPress={() => aapneTimer(valg, null)}
                leggTil={redigerbar && !stengt ? t("timer.prosjektkort.leggTilMaskin") : undefined}
              />
            )}
            {kanForeVare(valg.projectId) && (
              <Tom
                onPress={() => {
                  setVareRadId(null);
                  setVareKort(valg);
                }}
                leggTil={redigerbar && !stengt ? t("timer.dagsoversikt.leggTilVare") : undefined}
              />
            )}
          </>
        )}
      </View>
    );
  }

  // TILLEGG (33) pkt 3: «Sum i dag» og Send-knappen leser samme tall (`dagSumTimer`).
  const dagSum = dagSumTimer({ arbeid: sum.arbeid, fravaer: fravaerRader.reduce((a, r) => a + r.timer, 0) });
  const sendTekst = sendKnappTekst(sedel.status, dagSum, sum.reise);

  // R33-T: skjemaets Lagre i linja over hvert tekstfelts tastatur (TastaturTekstInput).
  const tastaturLagre: TastaturLagre | undefined = undefined;
  return (
    <ProsjektkortKontekst.Provider value={true}>
      {dag.rader.length === 0 && kort.length === 0 && !enkeltProsjekt && (
        <Text className="mx-4 mt-4 text-sm text-gray-500">{t("timer.prosjektkort.ingenKort")}</Text>
      )}
      {kortGrupper.map((g) => {
        const valg = kortEtterNokkel.get(g.nokkel);
        return valg ? prosjektkort(valg, g) : null;
      })}
      {kortUtenRader.map((valg) => prosjektkort(valg, undefined))}

      {/* ORDRE (33) c2 — fraværskortet (U5/U10): art og timer pr. linje, én beskrivelse. */}
      {!enkeltProsjekt && fravaerRader.length > 0 && (
        <Pressable
          onPress={() => (redigerbar ? setFravaerKort({ nyLinje: false }) : undefined)}
          className="mx-4 mt-3 rounded-lg border border-gray-200 bg-white px-4 py-3 active:bg-gray-50"
        >
          <Text className="text-base font-semibold text-gray-900">{t("timer.fravaerKort.tittel")}</Text>
          {fravaerRader.map((r) => (
            <Text
              key={r.id}
              className={`py-1 text-sm ${normtakBrudd?.radId === r.id ? "text-amber-700" : "text-gray-700"}`}
              style={{ fontVariant: ["tabular-nums"] }}
            >
              {t("timer.fravaerKort.linje", {
                timer: formaterTimer(r.timer),
                art: finnLonnsartLokalt(r.lonnsartId)?.navn ?? "",
              })}
            </Text>
          ))}
          {fravaerManglerBeskrivelse ? (
            <Text className="py-1 text-sm text-amber-700">{t("timer.dagsoversikt.manglerBeskrivelse")}</Text>
          ) : (
            <Text className="py-1 text-sm text-gray-900">{fravaerRader.find((r) => r.beskrivelse)?.beskrivelse}</Text>
          )}
        </Pressable>
      )}

      {redigerbar && enkeltProsjekt && kort[0] && !kortErStengt(kort[0]) && (
        <Pressable
          onPress={() => aapneTimer(kort[0]!, null)}
          className="mx-4 mt-2 min-h-[44px] justify-center active:bg-gray-50"
        >
          <Text className="text-sm text-gray-700">{t("timer.prosjektkort.nyTimer")}</Text>
        </Pressable>
      )}

      {!enkeltProsjekt && (
        <>
          {redigerbar && (
            <Pressable onPress={onNyttKort} className="mx-4 mt-2 min-h-[44px] justify-center active:bg-gray-50">
              <Text className="text-base font-medium text-sitedoc-primary">{t("timer.prosjektkort.nyttKort")}</Text>
            </Pressable>
          )}
          {/* U1 inngang 1: «+ Fravær» rett under «+ Nytt prosjektkort». */}
          {redigerbar && (
            <Pressable
              onPress={() => setFravaerKort({ nyLinje: true })}
              className="mx-4 min-h-[44px] justify-center active:bg-gray-50"
            >
              <Text className="text-base font-medium text-sitedoc-primary">{t("timer.fravaerKort.leggTil")}</Text>
            </Pressable>
          )}

          {dagSeksjon}

          <View className="mx-4 mt-3 rounded-lg border border-gray-200 bg-white px-4 py-3">
            <View className="flex-row items-baseline justify-between">
              <Text className="text-sm text-gray-500">{t("timer.dagsoversikt.sumIDag")}</Text>
              <Text className="text-base font-semibold text-gray-900" style={{ fontVariant: ["tabular-nums"] }}>
                {t2(dagSum)}
              </Text>
            </View>
            {overtidSum > 0 || (sum.maskin != null && sum.maskin > 0) || sum.reise > 0 ? (
              <Text className="text-sm text-gray-500" style={{ fontVariant: ["tabular-nums"] }}>
                {[
                  overtidSum > 0 ? t("timer.dagsoversikt.sumOvertid", { timer: formaterTimer(overtidSum) }) : null,
                  sum.maskin != null && sum.maskin > 0
                    ? t("timer.prosjektkort.sumMaskin", { timer: formaterTimer(sum.maskin) })
                    : null,
                  sum.reise > 0 ? t("timer.prosjektkort.sumReise", { timer: formaterTimer(sum.reise) }) : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </Text>
            ) : null}
            {maskinOverTak.map((b) => (
              <Text key={kortNokkel(b.valg)} className="text-sm text-amber-700">
                {prosjektNavn(b.valg.projectId)} ·{" "}
                {t("timer.gruppe.maskin", { maskin: formaterTimer(b.maskinSum) })} ·{" "}
                {t("timer.rediger.maskinOverstiger")}
              </Text>
            ))}
            <Pressable
              onPress={() => redigerbar && onEndreRamme?.()}
              className="min-h-[44px] justify-center active:bg-gray-50"
            >
              <Text className="text-sm text-gray-500" style={{ fontVariant: ["tabular-nums"] }}>
                {t("timer.dagsoversikt.normRamme", {
                  norm: normTimer != null ? formaterTimer(normTimer) : "–",
                  fra: visRamme.fra,
                  til: visRamme.til,
                  pause: ramme.pauseMin,
                })}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => redigerbar && onEndreByggeplass?.()}
              className="min-h-[44px] justify-center active:bg-gray-50"
            >
              <Text className="text-sm text-gray-500">
                {rammeByggeplassNavn ?? t("timer.byggeplass.ingenValgt")}
              </Text>
            </Pressable>
            <Text className={`py-2 text-sm ${status.amber ? "text-amber-700" : "text-gray-500"}`}>
              {status.amber ? "● " : ""}
              {t(status.nokkel, {
                dato: sedel.attestertVed ? formatNorskDato(sedel.attestertVed) : "",
              })}
            </Text>
            {/* Kenneth 2026-12-06 (som web): én linje pr. jobb uten tekst, med prosjektet —
                «Fyll inn «Hva gjorde du?» på {prosjekt}». Trykk åpner raden med påkrevd felt. */}
            {redigerbar &&
              [...kortUtenTekst.values()].map((rad) => (
                <Pressable
                  key={rad.id}
                  testID="fyll-inn-beskrivelse"
                  onPress={() => aapneTimer(kortFor.timer.get(rad.id)!, rad.id, true)}
                  className="min-h-[44px] justify-center active:bg-gray-50"
                >
                  <Text className="text-sm text-amber-700">
                    {t("timer.sperre.fyllInnBeskrivelse", { prosjekt: prosjektNavn(kortFor.timer.get(rad.id)!.projectId) })}
                  </Text>
                </Pressable>
              ))}
            {redigerbar &&
              reiserUtenTekst.map((rad) => (
                <Pressable
                  key={rad.id}
                  testID="fyll-inn-beskrivelse-reise"
                  onPress={() => onSkrivReiseBeskrivelse?.(rad.id)}
                  className="min-h-[44px] justify-center active:bg-gray-50"
                >
                  <Text className="text-sm text-amber-700">
                    {t("timer.sperre.fyllInnBeskrivelse", { prosjekt: prosjektNavn(rad.projectId ?? sedel.projectId) })}
                  </Text>
                </Pressable>
              ))}
            {!manglerBeskrivelse && fravaerManglerBeskrivelse && (
              <Pressable
                onPress={() => setFravaerKort({ nyLinje: false })}
                className="min-h-[44px] justify-center active:bg-gray-50"
              >
                <Text className="text-sm text-amber-700">{t("timer.fravaerKort.sendSperret")}</Text>
              </Pressable>
            )}
            {normtakBrudd && (
              <View className="py-1">
                <Text className="text-sm text-amber-700" style={{ fontVariant: ["tabular-nums"] }}>
                  {byggNormtakBruddLinje(t, normtakBrudd.data, formaterTimer)}
                </Text>
                {redigerbar && (
                  <Pressable
                    onPress={rettNormtakBrudd}
                    accessibilityRole="button"
                    className="min-h-[44px] justify-center active:bg-gray-50"
                  >
                    <Text className="text-sm font-semibold text-amber-700">
                      {normtakBrudd.rettTil > 0
                        ? t("timer.normtak.rettTil", { timer: formaterTimer(normtakBrudd.rettTil) })
                        : t("timer.normtak.slettFravaer")}
                    </Text>
                  </Pressable>
                )}
              </View>
            )}
            {redigerbar && (
              <Pressable
                onPress={() =>
                  // Runde 45: kort med bare reise uten tekst → reisens vindu, etter kortene som mangler tekst.
                  reiseUtenTekst && !manglerBeskrivelse
                    ? onSkrivReiseBeskrivelse?.(reiseUtenTekst.id)
                    : manglerBeskrivelse
                    ? aapneTimer(kortFor.timer.get(manglerBeskrivelse.id)!, manglerBeskrivelse.id, true)
                    : fravaerManglerBeskrivelse
                      ? setFravaerKort({ nyLinje: false })
                      : normtakBrudd
                        ? undefined
                        : onSend?.()
                }
                disabled={normtakBrudd != null && !manglerBeskrivelse}
                className={`mt-2 min-h-[44px] items-center justify-center rounded-lg ${
                  normtakBrudd != null && !manglerBeskrivelse ? "bg-gray-400" : "bg-gray-900 active:bg-gray-700"
                }`}
              >
                <Text className="text-base font-semibold text-white">
                  {sendTekst.nokkel === "timer.detalj.sendPaaNytt"
                    ? t(sendTekst.nokkel)
                    : sendTekst.nokkel === "timer.prosjektkort.sendDagenMedReise"
                      ? t(sendTekst.nokkel, {
                          timer: formaterTimer(sendTekst.timer),
                          reise: formaterTimer(sendTekst.reise),
                        })
                      : t(sendTekst.nokkel, { timer: formaterTimer(sendTekst.timer) })}
                </Text>
              </Pressable>
            )}
          </View>
        </>
      )}

      {timerModal && (
        <ProsjektkortKontekst.Provider value={laasFor(timerModal.kort)}>
        <TimerRadModal
          sheetId={sheetId}
          organizationId={sedel.organizationId}
          defaultProjectId={timerModal.kort.projectId}
          defaultEcoId={timerModal.kort.ecoId}
          dato={sedel.dato}
          harEquipmentCache={harEquipmentCache}
          eksisterendeRader={timerRader.filter(
            (r) => radProsjektId(r, sedel) === timerModal.kort.projectId,
          )}
          alleTimerRader={timerRader}
          defaultAktivitetId={sedel.aktivitetId ?? null}
          eksisterendeRad={redigert}
          tvungetValg={null}
          sedelByggeplassId={sedel.byggeplassId ?? null}
          fokusBeskrivelse={timerModal.fokusBeskrivelse}
          lesemodus={timerModal.lesemodus ?? false}
          // V21 (Kenneth 2026-11-12): overtidsforslaget krever begge — samme
          // som dagskortets TimerSeksjon. Normal-delen lagres via onLagre,
          // overtid-delen som ny rad på samme kort (ingen koblet maskin).
          dagsnormTimer={normTimer}
          normtakDagsnorm={normtakTimer}
          onLeggTilOvertidDel={(
            projectId,
            _byggeplassId,
            lonnsartId,
            aktivitetId,
            timer,
            externalCostObjectId,
            fraTid,
            tilTid,
            beskrivelse,
            pauseMin,
          ) => {
            leggTilTimerRad(
              db(),
              k,
              {
                projectId,
                byggeplassId: lagretByggeplassForKort(timerModal.kort, sedelKontekst),
                lonnsartId,
                aktivitetId,
                timer,
                externalCostObjectId,
                fraTid,
                tilTid,
                beskrivelse,
                pauseMin,
                kortId: timerModal.kort.kortId ?? null,
              },
              [],
            );
            onEndret();
          }}
          handlinger={
            redigert
              ? {
                  onFlytt: () => {
                    setTimerModal(null);
                    startFlytt({ radType: "timer", rad: redigert, fra: timerModal.kort });
                  },
                  ...(kortErStengt(timerModal.kort)
                    ? {}
                    : {
                        onDelOpp: () => {
                          setTimerModal(null);
                          setSplitt({ radType: "timer", original: redigert });
                        },
                      }),
                  onSlett: () => {
                    // Kort-id d2c-2 (R24): maskiner som krever raden slettes med den —
                    // bekreftelsen navngir dem. Uten slike maskiner: som før.
                    const maskiner = maskinerSomKreverRadenLokalt(db(), redigert.id);
                    if (maskiner.length > 0) {
                      setSlettTimerad({ radId: redigert.id, maskiner });
                      return;
                    }
                    fjernTimerRad(db(), k, redigert.id);
                    setTimerModal(null);
                    onEndret();
                  },
                  matpause: matpauseFor(redigert),
                }
              : undefined
          }
          onLagre={(
            projectId,
            _byggeplassId,
            lonnsartId,
            aktivitetId,
            timer,
            externalCostObjectId,
            fraTid,
            tilTid,
            beskrivelse,
            pauseMin,
            maskin,
          ) => {
            loftArvVedBehov(timerModal.kort);
            const felt = {
              projectId,
              // Kortlåsen gir effektiv byggeplass; lagres som null når den arves.
              byggeplassId: lagretByggeplassForKort(timerModal.kort, sedelKontekst),
              lonnsartId,
              aktivitetId,
              timer,
              externalCostObjectId,
              fraTid,
              tilTid,
              beskrivelse,
              pauseMin,
            };
            if (redigert) {
              // w9m (WM108): stoppet → modalen står med teksten, ingenting skrevet.
              const res = oppdaterTimerRad(db(), k, redigert.id, felt, maskin);
              if (!res.ok && res.grunn === "maskinOverArbeid") return bruddTekst(t, db(), res.brudd);
            }
            const radId = redigert
              ? redigert.id
              : leggTilTimerRad(db(), k, { ...felt, kortId: timerModal.kort.kortId ?? null }, maskin.linjer);
            // Koblet maskin følger raden også på byggeplass (GO punkt 5).
            foelgKobletMaskin(db(), radId);
            // K5 (c1): én beskrivelse pr. kort — teksten skrives på kortets øvrige arbeidsrader.
            // R33-T (K5 endret, Kenneth 2026-12-03): radens egen tekst bevares — bare tomme rader
            // og rader med den gamle teksten får den nye.
            skrivKortBeskrivelse(db(), {
              sheetId: k.sheetId,
              radId,
              beskrivelse,
              forrigeTekst: redigert?.beskrivelse ?? null,
            });
            setTimerModal(null);
            onEndret();
          }}
          onLukk={() => setTimerModal(null)}
        />
        </ProsjektkortKontekst.Provider>
      )}

      {maskinModal && (
        <ProsjektkortKontekst.Provider value={laasFor(kortForRad(maskinModal))}>
        <MaskinRadModal
          sheetId={sheetId}
          organizationId={sedel.organizationId}
          defaultProjectId={maskinModal.projectId ?? sedel.projectId}
          defaultEcoId={maskinModal.externalCostObjectId ?? null}
          dato={sedel.dato}
          eksisterendeRad={maskinModal}
          lesemodus={erLinjeStengt(maskinModal.attestertStatus)}
          kortArbeidsrader={arbeidsraderPaaKort(kortForRad(maskinModal))}
          handlinger={{
            // TILLEGG 2026-11-12 regel 1: koblet maskin følger raden (flyttes med den).
            ...(erKoblet(maskinModal)
              ? { folgerRaden: true }
              : {
                  onFlytt: () => {
                    setMaskinModal(null);
                    startFlytt({ radType: "maskin", rad: maskinModal, fra: kortForRad(maskinModal) });
                  },
                }),
            ...(kortErStengt(kortForRad(maskinModal))
              ? {}
              : {
                  onDelOpp: () => {
                    setMaskinModal(null);
                    setSplitt({ radType: "maskin", original: maskinModal });
                  },
                }),
            onSlett: () => {
              fjernMaskinRad(db(), k, maskinModal.id);
              setMaskinModal(null);
              onEndret();
            },
          }}
          onLagre={(projectId, ecoId, vehicleId, timer, mengde, enhet, fraTid, tilTid, sheetTimerId) => {
            oppdaterMaskinRad(db(), k, maskinModal.id, {
              projectId,
              ecoId,
              vehicleId,
              timer,
              mengde,
              enhet,
              fraTid,
              tilTid,
              sheetTimerId,
            });
            setMaskinModal(null);
            onEndret();
          }}
          onLukk={() => setMaskinModal(null)}
        />
        </ProsjektkortKontekst.Provider>
      )}

      {splitt && (
        <SplittRadModal
          {...splitt}
          organizationId={sedel.organizationId}
          onLagret={() => {
            setSplitt(null);
            onEndret();
          }}
          onLukk={() => setSplitt(null)}
        />
      )}

      {bruker?.id && vareKort && (
        <KortVareforbrukModal
          synlig
          userId={bruker.id}
          organizationId={sedel.organizationId}
          sheetId={sheetId}
          projectId={vareKort.projectId}
          prosjektNavn={prosjektNavn(vareKort.projectId)}
          dato={sedel.dato}
          sedelByggeplassId={sedel.byggeplassId ?? null}
          kortLaas={{ byggeplassId: vareByggeplassForKort(vareKort), ecoId: vareKort.ecoId }}
          sheetTimerId={vareRadId}
          kortId={vareKort.kortId ?? null}
          onAvbryt={() => {
            setVareKort(null);
            setVareRadId(null);
          }}
          onLagret={() => {
            setVareKort(null);
            setVareRadId(null);
            onVarerLagret();
          }}
        />
      )}

      {/* Varelinje: ny vare (som før), «Flytt raden» (§ 5b), og (punkt 7) «Endre mengde» / «Slett». */}
      {vareValgt && (
        <Modal
          visible={vareMengde === null && !vareSlett}
          transparent
          animationType="fade"
          onRequestClose={lukkVare}
        >
          <Pressable className="flex-1 justify-end bg-black/40" onPress={lukkVare}>
            <Pressable className="rounded-t-2xl bg-white px-4 pb-8 pt-4" onPress={() => {}}>
              <Text className="mb-2 text-base font-semibold text-gray-900">
                {vareValgt.vare.vare.navn} {formaterMengde(vareValgt.vare.antall)}{" "}
                {vareValgt.vare.vare.enhet}
              </Text>
              {vareFeil && <Text className="mb-2 text-sm text-amber-700">{vareFeil}</Text>}
              {/* Låst linje (attestert, avvist, dagen ikke redigerbar) får ingen knapper. */}
              {kanEndreVare(vareValgt.vare, redigerbar) && (
                <>
                  <Pressable
                    onPress={() => {
                      setVareFeil(null);
                      // Inndatafelt: rå verdi med komma (F4 gjelder visning), tolkes av `Number(… .replace(",", "."))`.
                      setVareMengde(String(vareValgt.vare.antall).replace(".", ","));
                    }}
                    className="min-h-[44px] justify-center border-t border-gray-100 active:bg-gray-50"
                  >
                    <Text className="text-base text-gray-700">{t("timer.dagsoversikt.endreMengde")}</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      setVareFeil(null);
                      setVareSlett(true);
                    }}
                    className="min-h-[44px] justify-center border-t border-gray-100 active:bg-gray-50"
                  >
                    <Text className="text-base text-gray-900">{t("timer.dagsoversikt.slettVare")}</Text>
                  </Pressable>
                </>
              )}
              {erKoblet(vareValgt.vare) ? (
                // TILLEGG 2026-11-12 regel 1: koblet vare følger raden.
                <View className="min-h-[44px] justify-center border-t border-gray-100">
                  <Text className="text-sm text-gray-500">{t("timer.dagsoversikt.folgerRaden")}</Text>
                </View>
              ) : (
                <Pressable
                  onPress={() => {
                    const v = vareValgt;
                    setVareValgt(null);
                    startFlytt({ radType: "vare", vare: v.vare, fra: v.kort });
                  }}
                  className="min-h-[44px] justify-center border-t border-gray-100 active:bg-gray-50"
                >
                  <Text className="text-base text-gray-700">{t("timer.dagsoversikt.flyttRad")}</Text>
                </Pressable>
              )}
              <Pressable
                onPress={() => {
                  const v = vareValgt;
                  setVareValgt(null);
                  // Ny vare fra en koblet vare kobles til samme rad.
                  setVareRadId(v.vare.sheetTimerId ?? null);
                  setVareKort(v.kort);
                }}
                className="min-h-[44px] justify-center border-t border-gray-100 active:bg-gray-50"
              >
                <Text className="text-base text-gray-700">{t("timer.prosjektkort.nyVare")}</Text>
              </Pressable>
            </Pressable>
          </Pressable>
        </Modal>
      )}

      {vareValgt && vareMengde !== null && (
        <Modal visible transparent animationType="fade" onRequestClose={() => setVareMengde(null)}>
          <View className="flex-1 items-center justify-center bg-black/40 px-8">
            <View className="w-full max-w-sm rounded-2xl bg-white p-5">
              <Text className="mb-2 text-base font-semibold text-gray-900">{vareValgt.vare.vare.navn}</Text>
              <Text className="mb-1 text-sm font-medium text-gray-500">
                {`${t("timer.mengde")} (${vareValgt.vare.vare.enhet})`}
              </Text>
              <TastaturTekstInput
                value={vareMengde}
                onChangeText={setVareMengde}
                keyboardType="decimal-pad"
                autoFocus
                tastaturLagre={tastaturLagre}
                className="mb-2 rounded-lg border border-gray-300 px-3 py-2 text-base"
              />
              {vareFeil && <Text className="mb-2 text-sm text-amber-700">{vareFeil}</Text>}
              <View className="mt-2 flex-row justify-end gap-2">
                <Pressable
                  onPress={() => {
                    setVareMengde(null);
                    setVareFeil(null);
                  }}
                  className="rounded-lg px-4 py-2.5 active:bg-gray-100"
                >
                  <Text className="text-base font-medium text-gray-700">{t("handling.avbryt")}</Text>
                </Pressable>
                <Pressable
                  onPress={() => void lagreVareMengde()}
                  disabled={vareLagrer}
                  className="rounded-lg bg-gray-900 px-4 py-2.5 active:bg-gray-700"
                >
                  <Text className="text-base font-semibold text-white">
                    {vareLagrer ? t("handling.lagrer") : t("handling.lagre")}
                  </Text>
                </Pressable>
              </View>
            </View>
          </View>
        </Modal>
      )}

      <BekreftSlettModal
        synlig={!!vareValgt && vareSlett}
        tekst={t("timer.dagsoversikt.slettVareTekst", { navn: vareValgt?.vare.vare.navn ?? "" })}
        bekreftTekst={t("handling.slett")}
        onAvbryt={() => setVareSlett(false)}
        onBekreft={() => void bekreftSlettVare()}
      />

      <BekreftSlettModal
        synlig={!!slettTimerad}
        tittel={t("timer.fjernTimerRad.tittel")}
        tekst={t("timer.fjernTimerRad.maskiner", {
          count: slettTimerad?.maskiner.length ?? 0,
          navn: slettTimerad?.maskiner.map((m) => m.navn).join(", ") ?? "",
        })}
        bekreftTekst={t("timer.fjernTimerRad.bekreft")}
        onAvbryt={() => setSlettTimerad(null)}
        onBekreft={() => {
          if (!slettTimerad) return;
          fjernTimerRadMedMaskiner(
            db(),
            k,
            slettTimerad.radId,
            slettTimerad.maskiner.map((m) => m.id),
          );
          setSlettTimerad(null);
          setTimerModal(null);
          onEndret();
        }}
      />

      {flyttTimerad && (
        <TimeradVelgerModal
          rader={flyttTimerad.kandidater}
          valgtId={null}
          onVelg={(id) => {
            const avvist = flyttMaskinMedVakt(flyttTimerad.radId, flyttTimerad.maal, id);
            setFlyttTimerad(null);
            if (avvist) {
              setFlyttFeil(avvist);
              return;
            }
            setFlytt(null);
            onEndret();
          }}
          onLukk={() => setFlyttTimerad(null)}
        />
      )}

      {fravaerKort && (
        <FravaerKortModal
          userId={sedel.userId}
          organizationId={sedel.organizationId}
          dato={sedel.dato}
          dagsnorm={normtakTimer}
          dagRader={timerRader
            .filter((r) => !r.utenProsjekt)
            .map((r) => ({
              id: r.id,
              lonnsartId: r.lonnsartId,
              timer: r.timer,
              erReise: erReiseRadVisning(r.erReise, r.lonnsartId, reiseLonnsartId),
            }))}
          eksisterende={fravaerRader.map((r) => ({
            id: r.id,
            lonnsartId: r.lonnsartId,
            timer: r.timer,
            beskrivelse: r.beskrivelse,
          }))}
          nyLinje={fravaerKort.nyLinje}
          onLagret={() => {
            setFravaerKort(null);
            onEndret();
          }}
          onLukk={() => setFravaerKort(null)}
        />
      )}
      {flytt && (
        <KortValgModal
          organizationId={sedel.organizationId}
          modus={{ type: "flytt", fra: flytt.fra }}
          sedel={sedelKontekst}
          prosjektNavn={prosjektNavn}
          feil={flyttFeil}
          onVelg={(til) => void utforFlytt(til)}
          nyttKort={
            flytt.radType === "timer"
              ? { tillatt: nyttKortTillatt(flytt.fra), onVelg: (til) => void utforFlytt(til, true) }
              : undefined
          }
          onLukk={() => setFlytt(null)}
        />
      )}
    </ProsjektkortKontekst.Provider>
  );
}

function Verdi({ onPress, gra = false, children }: { onPress: () => void; gra?: boolean; children: ReactNode }) {
  return (
    <Pressable onPress={onPress} className="min-h-[44px] justify-center active:bg-gray-50">
      <Text className={`text-sm ${gra ? "text-gray-500" : "text-gray-900"}`} style={{ fontVariant: ["tabular-nums"] }}>
        {children}
      </Text>
    </Pressable>
  );
}

/**
 * Tom celle. RETUR 36c-2 (D2): `leggTil` gir en tydelig «+ Legg til …» der
 * trykket oppretter en ny rad — «–» ble lest som en rad som kunne redigeres.
 */
function Tom({ onPress, leggTil }: { onPress: () => void; leggTil?: string }) {
  return (
    <Pressable onPress={onPress} className="min-h-[44px] justify-center active:bg-gray-50">
      {leggTil ? (
        <Text className="text-sm font-medium text-gray-700">{leggTil}</Text>
      ) : (
        <Text className="text-sm text-gray-400">–</Text>
      )}
    </Pressable>
  );
}

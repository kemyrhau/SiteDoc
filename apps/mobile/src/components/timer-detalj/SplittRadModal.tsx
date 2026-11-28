// P2 (arbeider-splitt, 2026-07): mobil splitt-modal. Porter web-SplittRadModal
// (apps/web/src/components/timer/SplittRadModal.tsx): del én redigerbar rad i
// N nye rader der summen av delene MÅ === originalens timer/antall.
//
// ARKITEKTUR: mobil er offline-first. syncBatch gjør deleteMany+createMany per
// sedel (full reconcile), så en splitt er en REN LOKAL Drizzle-operasjon — IKKE
// et tRPC-kall. På bekreft: slett original lokal rad + sett inn N nye lokale
// rader, og kall onLagret (som markerer sedelen pending + triggerSync via
// seksjonens onEndret). Insert-feltene speiler seksjonenes leggTil NØYAKTIG.

import { useMemo, useState } from "react";
import {
  View,
  Text,
  Pressable,
  TextInput,
  Modal,
} from "react-native";
import { TastaturScrollView } from "./TastaturScrollView";
// eslint-disable-next-line no-restricted-imports -- pageSheet — simulator-målt 2026-08-31: SafeAreaView anvender arkets egen topp-inset (~10 pt), header-kontroller truffbare. fullScreen-feilen gjelder ikke pageSheet.
import { SafeAreaView } from "react-native-safe-area-context";
import { X, Plus, Trash2 } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { and, eq } from "drizzle-orm";
import { randomUUID } from "expo-crypto";
import { hentDatabase } from "../../db/database";
import { sikreLokalKortId } from "../../services/kortIdLokal";
import {
  sheetTimerLocal,
  sheetMachineLocal,
  sheetTilleggLocal,
  lonnsartLocal,
  aktivitetLocal,
  equipmentLocal,
  externalCostObjectLocal,
  dagsseddelLocal,
  sheetUtleggLocal,
  vareforbrukLocal,
  tilleggLocal,
  expenseCategoryLocal,
} from "../../db/schema";
import { beregnDelOppFordeling, byggNormtakBruddLinje, reiserForDelOpp, type DelOppFordeling } from "@sitedoc/shared";
import { trpc } from "../../lib/trpc";
import { useNettverk } from "../../providers/NettverkProvider";
import { planleggDelOppLokalt, synketVareFeil, type LokalKoblet } from "../../utils/delOppLokal";
import { FolgerMedSeksjon, harMobilFolgerMed, type MobilFolgerMed } from "./FolgerMedSeksjon";
import { hentDagsnormLokalt } from "../../services/arbeidstidSvarKatalog";
import { finnNormtakArtLokalt, hentReiseLonnsartId } from "../../services/timerKatalog";
import { lesTimerModusLokalt } from "../../services/organizationSettingKatalog";
import { erReiseRadVisning } from "../../utils/reiseRad";
import { splittDelVerdier, splittNormtakBrudd } from "../../utils/splittFravaer";
import type { TimerRad, MaskinRad, TilleggRad } from "../../types/timer-detalj";
import { VelgerFelt } from "./VelgerFelt";
import { enhetLokalt, hentKobledeMaskiner, maskinerOverRad } from "../../services/kobledeMaskiner";
import { TastaturFerdig, TASTATUR_FERDIG_ID } from "./TastaturFerdig";
import {
  LonnsartVelgerModal,
  AktivitetVelgerModal,
  UnderprosjektVelgerModal,
} from "./TimerSeksjon";
import { EquipmentVelgerModal, EnhetVelgerModal } from "./MaskinSeksjon";
import { KnappMedForklaring } from "../KnappMedForklaring";

type Props =
  | {
      radType: "timer";
      original: TimerRad;
      organizationId: string;
      onLukk: () => void;
      onLagret: () => void;
    }
  | {
      radType: "maskin";
      original: MaskinRad;
      organizationId: string;
      onLukk: () => void;
      onLagret: () => void;
    }
  | {
      radType: "tillegg";
      original: TilleggRad;
      organizationId: string;
      onLukk: () => void;
      onLagret: () => void;
    };

/** Intern del-modell — beløpet holdes som tekst for RN-desimaltasting. */
type TimerDel = {
  key: string;
  lonnsartId: string;
  aktivitetId: string;
  externalCostObjectId: string | null;
  timerTekst: string;
};
type MaskinDel = {
  key: string;
  vehicleId: string;
  externalCostObjectId: string | null;
  mengdeTekst: string;
  enhet: string | null;
  timerTekst: string;
};
type TilleggDel = {
  key: string;
  antallTekst: string;
};

function nyKey(): string {
  return `split-${Math.random().toString(36).slice(2, 11)}`;
}

function tilTall(tekst: string): number {
  const n = parseFloat(tekst.replace(",", "."));
  return isNaN(n) ? 0 : n;
}

/** Del `total` likt i `n` deler (2 desimaler). Siste del absorberer resten så
 *  summen alltid === total (unngår avrundingsdrift). */
function delLikt(total: number, n: number): string[] {
  const hver = Math.round((total / n) * 100) / 100;
  const deler: string[] = [];
  let rest = total;
  for (let i = 0; i < n - 1; i++) {
    deler.push(hver.toFixed(2));
    rest = Math.round((rest - hver) * 100) / 100;
  }
  deler.push(rest.toFixed(2));
  return deler;
}

export function SplittRadModal(props: Props) {
  const { t, i18n } = useTranslation();

  // Original-sum som delene må matche.
  const originalSum =
    props.radType === "tillegg"
      ? props.original.antall
      : props.original.timer;

  // ECO-velgeren trenger prosjekt-scope; timer/maskin arver original-prosjektet.
  const projectId =
    props.radType === "tillegg"
      ? props.original.projectId ?? ""
      : props.original.projectId ?? "";

  // ORDRE (33) SVAR pkt 3: «Del opp» på en fraværsrad viser bare art (fravær-arter) og
  // timer — ingen prosjekt, byggeplass, underprosjekt eller aktivitet pr. del.
  const erFravaerRad = props.radType === "timer" && props.original.utenProsjekt;

  // Én useState per rad-type (radType er konstant i modalens levetid, men hooks
  // må kalles ubetinget) — kun den aktive listen brukes. Init = 2 deler likt.
  const [timerDeler, setTimerDeler] = useState<TimerDel[]>(() => {
    if (props.radType !== "timer") return [];
    const o = props.original;
    return delLikt(o.timer, 2).map((b) => ({
      key: nyKey(),
      lonnsartId: o.lonnsartId,
      aktivitetId: o.aktivitetId,
      externalCostObjectId: o.externalCostObjectId,
      timerTekst: b,
    }));
  });
  const [maskinDeler, setMaskinDeler] = useState<MaskinDel[]>(() => {
    if (props.radType !== "maskin") return [];
    const o = props.original;
    return delLikt(o.timer, 2).map((b) => ({
      key: nyKey(),
      vehicleId: o.vehicleId,
      externalCostObjectId: o.externalCostObjectId,
      mengdeTekst: "",
      enhet: o.enhet,
      timerTekst: b,
    }));
  });
  const [tilleggDeler, setTilleggDeler] = useState<TilleggDel[]>(() => {
    if (props.radType !== "tillegg") return [];
    const o = props.original;
    return delLikt(o.antall, 2).map((b) => ({ key: nyKey(), antallTekst: b }));
  });

  const [feil, setFeil] = useState<string | null>(null);
  const [lagrer, setLagrer] = useState(false);

  // Runde 8 (Kenneth 2026-11-28 «A»): «Følger med» — maskin, vare, tillegg, utlegg og reise som
  // hører til timeraden. Ikke for fraværsrad (ingen prosjekt, ingen koblede rader).
  const { erPaaNettet } = useNettverk();
  const oppdaterVare = trpc.vareforbruk.oppdater.useMutation();
  const folgerMed = useMemo(
    () => (props.radType === "timer" && !props.original.utenProsjekt ? lesFolgerMedLokalt(props.original) : null),
    // Leses én gang når vinduet åpnes (radene endres ikke mens det er åpent).
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const [folgerMedValg, setFolgerMedValg] = useState<Partial<DelOppFordeling>>({});
  const [folgerMedTekst, setFolgerMedTekst] = useState<Record<string, string>>({});

  const radTeller =
    props.radType === "timer"
      ? timerDeler.length
      : props.radType === "maskin"
        ? maskinDeler.length
        : tilleggDeler.length;

  const splitSum = useMemo(() => {
    if (props.radType === "timer")
      return timerDeler.reduce((a, d) => a + tilTall(d.timerTekst), 0);
    if (props.radType === "maskin")
      return maskinDeler.reduce((a, d) => a + tilTall(d.timerTekst), 0);
    return tilleggDeler.reduce((a, d) => a + tilTall(d.antallTekst), 0);
  }, [props.radType, timerDeler, maskinDeler, tilleggDeler]);

  const gjenstaar = originalSum - splitSum;
  const balansert = Math.abs(gjenstaar) < 0.001;

  // På telefonen har alle deler originalens prosjekt og fra–til; bare timene skiller dem.
  const folgerMedBeregnet = useMemo(() => {
    if (!folgerMed || !harMobilFolgerMed(folgerMed.data) || props.radType !== "timer") return null;
    const o = props.original;
    const deler = timerDeler.map((d) => ({
      projectId: o.projectId,
      fraTid: o.fraTid,
      tilTid: o.tilTid,
      timer: tilTall(d.timerTekst),
    }));
    // Synket vare uten nett: låst på del 1 (kan bare rettes på nett).
    const valg: Partial<DelOppFordeling> = erPaaNettet
      ? folgerMedValg
      : {
          ...folgerMedValg,
          varer: [
            ...(folgerMedValg.varer ?? []).filter((v) => !folgerMed.data.varer.find((x) => x.id === v.id)?.synket),
            ...folgerMed.data.varer
              .filter((v) => v.synket)
              .map((v) => ({ id: v.id, antall: deler.map((_, i) => (i === 0 ? v.antall : 0)) })),
          ],
        };
    const r = beregnDelOppFordeling(deler, folgerMed.koblet, o.projectId, valg);
    return { ...r, synketFeil: synketVareFeil(folgerMed.lokal, r.fordeling, erPaaNettet) };
  }, [folgerMed, props.radType, props.original, timerDeler, folgerMedValg, erPaaNettet]);
  const folgerMedSperret =
    folgerMedBeregnet !== null && (folgerMedBeregnet.feil.length > 0 || folgerMedBeregnet.synketFeil.length > 0);

  function settFolgerMedTall(type: "maskiner" | "varer", id: string, del: number, tekst: string) {
    if (!folgerMedBeregnet) return;
    setFolgerMedTekst((m) => ({ ...m, [`${id}:${del}`]: tekst }));
    const verdi = Math.max(0, tilTall(tekst));
    setFolgerMedValg((v) => {
      if (type === "maskiner") {
        const naa = folgerMedBeregnet.fordeling.maskiner.find((m) => m.id === id)!.timer.map((x, j) => (j === del ? verdi : x));
        return { ...v, maskiner: [...(v.maskiner ?? []).filter((m) => m.id !== id), { id, timer: naa }] };
      }
      const naa = folgerMedBeregnet.fordeling.varer.find((m) => m.id === id)!.antall.map((x, j) => (j === del ? verdi : x));
      return { ...v, varer: [...(v.varer ?? []).filter((m) => m.id !== id), { id, antall: naa }] };
    });
  }
  function settFolgerMedDel(type: "tillegg" | "utlegg" | "reiser", id: string, del: number) {
    setFolgerMedValg((v) => ({ ...v, [type]: [...(v[type] ?? []).filter((x) => x.id !== id), { id, del }] }));
  }

  function leggTilDel() {
    setFolgerMedTekst({});
    const rest = Math.max(0, gjenstaar);
    const restTekst = rest.toFixed(2);
    if (props.radType === "timer") {
      const o = props.original;
      setTimerDeler((deler) => [
        ...deler,
        {
          key: nyKey(),
          lonnsartId: o.lonnsartId,
          aktivitetId: o.aktivitetId,
          externalCostObjectId: o.externalCostObjectId,
          timerTekst: restTekst,
        },
      ]);
    } else if (props.radType === "maskin") {
      const o = props.original;
      setMaskinDeler((deler) => [
        ...deler,
        {
          key: nyKey(),
          vehicleId: o.vehicleId,
          externalCostObjectId: deler[deler.length - 1]?.externalCostObjectId ?? o.externalCostObjectId,
          mengdeTekst: "",
          enhet: o.enhet,
          timerTekst: restTekst,
        },
      ]);
    } else {
      setTilleggDeler((deler) => [
        ...deler,
        { key: nyKey(), antallTekst: restTekst },
      ]);
    }
  }

  function slettDel(key: string) {
    setFolgerMedTekst({});
    if (props.radType === "timer")
      setTimerDeler((d) => d.filter((r) => r.key !== key));
    else if (props.radType === "maskin")
      setMaskinDeler((d) => d.filter((r) => r.key !== key));
    else setTilleggDeler((d) => d.filter((r) => r.key !== key));
  }

  function oppdaterTimer(key: string, felt: Partial<TimerDel>) {
    setTimerDeler((d) => d.map((r) => (r.key === key ? { ...r, ...felt } : r)));
  }
  function oppdaterMaskin(key: string, felt: Partial<MaskinDel>) {
    setMaskinDeler((d) => d.map((r) => (r.key === key ? { ...r, ...felt } : r)));
  }
  function oppdaterTillegg(key: string, felt: Partial<TilleggDel>) {
    setTilleggDeler((d) => d.map((r) => (r.key === key ? { ...r, ...felt } : r)));
  }

  async function handleLagre() {
    if (lagrer) return;
    setFeil(null);
    if (radTeller < 2) {
      setFeil(t("timer.splitt.feil.minst2Rader"));
      return;
    }
    if (!balansert) {
      setFeil(t("timer.splitt.feil.sumIkkeMatch"));
      return;
    }
    const db = hentDatabase();
    if (!db) return;

    if (props.radType === "timer") {
      for (const d of timerDeler) {
        if (!d.lonnsartId || !d.aktivitetId || tilTall(d.timerTekst) <= 0) {
          setFeil(t("timer.rediger.feil.timerInkomplett"));
          return;
        }
      }
      const o = props.original;
      // B10 (SVAR pkt 3): taket gjelder summen av delene — brudd sperrer lagring.
      if (erFravaerRad) {
        const sedel = db.select().from(dagsseddelLocal).where(eq(dagsseddelLocal.id, o.dagsseddelId)).all()[0];
        if (sedel) {
          const reiseId = hentReiseLonnsartId(sedel.organizationId);
          const dagRader = db
            .select()
            .from(sheetTimerLocal)
            .where(eq(sheetTimerLocal.dagsseddelId, o.dagsseddelId))
            .all()
            .map((r) => ({
              id: r.id,
              lonnsartId: r.lonnsartId,
              timer: r.timer,
              erReise: erReiseRadVisning(r.erReise ?? null, r.lonnsartId, reiseId),
            }));
          const brudd = splittNormtakBrudd({
            dagsnorm:
              hentDagsnormLokalt(sedel.organizationId, sedel.dato, undefined, { kunEksakt: true })?.dagsnorm ?? null,
            dagRader,
            originalId: o.id,
            deler: timerDeler.map((d) => ({ lonnsartId: d.lonnsartId, timer: tilTall(d.timerTekst) })),
            finnArt: finnNormtakArtLokalt,
          });
          if (brudd) {
            const fmt = (n: number) => n.toLocaleString(i18n.language, { maximumFractionDigits: 2 });
            setFeil(byggNormtakBruddLinje(t, brudd.data, fmt));
            return;
          }
        }
      }
      if (folgerMedSperret) return;
      // NY BESLUTNING maskinkobling (2026-11-12): en maskin har aldri flere timer enn raden den
      // står på. Runde 8: maskinen fordeles på delene, så vakten gjelder hver del for seg.
      // Uten «Følger med» (ingen koblede maskiner) blir alt på del 1, som før.
      const fmt = (n: number) => n.toLocaleString(i18n.language, { maximumFractionDigits: 2 });
      const enhet = enhetLokalt(db);
      const koblede = hentKobledeMaskiner(db, o.id);
      for (let i = 0; i < timerDeler.length; i++) {
        const delTimer = tilTall(timerDeler[i]!.timerTekst);
        const paaDel = koblede.map((m) => ({
          ...m,
          timer: folgerMedBeregnet
            ? (folgerMedBeregnet.fordeling.maskiner.find((f) => f.id === m.id)?.timer[i] ?? 0)
            : i === 0
              ? m.timer
              : 0,
        }));
        const over = maskinerOverRad(delTimer, paaDel, enhet);
        if (over.length > 0) {
          const m = over[0]!;
          const e = db.select().from(equipmentLocal).where(eq(equipmentLocal.id, m.vehicleId)).all()[0];
          const navn = (e ? `${e.merke ?? ""} ${e.modell ?? ""}`.trim() || e.internNavn : null) ?? t("timer.maskinSeksjon.merke");
          setFeil(t("timer.maskinSeksjon.overRad", { maskin: navn, maskinTimer: fmt(m.timer), radTimer: fmt(delTimer) }));
          return;
        }
      }
      // Runde 8: delenes id-er er kjent før noe skrives, så koblingene kan peke på dem.
      const delIder = timerDeler.map((_, i) => (i === 0 ? o.id : randomUUID()));
      const plan =
        folgerMed && folgerMedBeregnet
          ? planleggDelOppLokalt(
              timerDeler.map((d, i) => ({
                id: delIder[i]!,
                ecoId: d.externalCostObjectId,
                timer: tilTall(d.timerTekst),
              })),
              folgerMed.lokal,
              folgerMedBeregnet.fordeling,
            )
          : null;
      // Synket vare rettes på nett FØR noe skrives lokalt — feiler kallet, lagres ingenting.
      if (plan) {
        setLagrer(true);
        try {
          for (const v of plan.vareOppdater.filter((x) => x.nett)) {
            const lokal = folgerMed!.lokal.varer.find((x) => x.id === v.id)!;
            await oppdaterVare.mutateAsync({
              id: v.id,
              antall: v.antall,
              ...(v.ecoId !== lokal.ecoId ? { externalCostObjectId: v.ecoId } : {}),
            });
          }
        } catch (e) {
          setLagrer(false);
          setFeil(e instanceof Error ? e.message : String(e));
          return;
        }
        setLagrer(false);
      }
      // Lokal reconcile: GJENBRUK originalens id på del 1 (update), insert resten.
      // Rasjonale (S3-fiks): syncBatch sletter kun rader hvis id er i payloaden
      // (deleteMany id:{in:...}). Sletter vi originalen lokalt faller id-en ut av
      // payloaden → server beholder originalen → duplikat (alltid på returnerte,
      // synkede sedler). Ved å beholde original-id-en på del 1 forblir den i
      // payloaden → server sletter+gjenoppretter samme id, ingen orphan.
      // Insert-feltene speiler TimerSeksjon.leggTil; prosjekt/fra/til/beskrivelse
      // arves (står allerede på originalen — kun lønnsart/aktivitet/ECO/timer varierer).
      const [forsteTimer, ...restenTimer] = timerDeler;
      const forste = splittDelVerdier(o, { ...forsteTimer, timer: tilTall(forsteTimer.timerTekst) });
      db.update(sheetTimerLocal)
        .set({
          lonnsartId: forste.lonnsartId,
          aktivitetId: forste.aktivitetId,
          externalCostObjectId: forste.externalCostObjectId,
          timer: forste.timer,
          sistEndretLokalt: Date.now(),
        })
        .where(eq(sheetTimerLocal.id, o.id))
        .run();
      restenTimer.forEach((d, n) => {
        // M18 / spec § 11.4: deler av en fraværsrad forblir i fraværskortet (uten underprosjekt).
        const v = splittDelVerdier(o, { ...d, timer: tilTall(d.timerTekst) });
        db.insert(sheetTimerLocal)
          .values({
            id: delIder[n + 1]!,
            dagsseddelId: o.dagsseddelId,
            projectId: o.projectId,
            byggeplassId: v.byggeplassId,
            kortId: v.kortId,
            utenProsjekt: v.utenProsjekt,
            lonnsartId: v.lonnsartId,
            aktivitetId: v.aktivitetId,
            externalCostObjectId: v.externalCostObjectId,
            timer: v.timer,
            fraTid: o.fraTid,
            tilTid: o.tilTid,
            beskrivelse: o.beskrivelse,
            // O25: delene av en reise er reise — flagget følger originalen, aldri lønnsarten.
            erReise: o.erReise ?? null,
            sistEndretLokalt: Date.now(),
          })
          .run();
      });
      if (plan) skrivDelOppLokalt(db, plan);
    } else if (props.radType === "maskin") {
      for (const d of maskinDeler) {
        if (!d.vehicleId || tilTall(d.timerTekst) <= 0) {
          setFeil(t("timer.rediger.feil.maskinInkomplett"));
          return;
        }
      }
      const o = props.original;
      // S3-fiks (som timer): GJENBRUK original-id på del 1 (update) + insert resten,
      // så original-id-en blir i syncBatch-payloaden og ikke etterlater en orphan.
      // Insert-feltene speiler MaskinSeksjon.leggTil; prosjekt/fra/til arves
      // (utstyr/mengde/enhet/ECO/timer varierer per del).
      const [forsteMaskin, ...restenMaskin] = maskinDeler;
      const forsteMengde = forsteMaskin.mengdeTekst.trim()
        ? tilTall(forsteMaskin.mengdeTekst)
        : null;
      db.update(sheetMachineLocal)
        .set({
          externalCostObjectId: forsteMaskin.externalCostObjectId,
          vehicleId: forsteMaskin.vehicleId,
          timer: tilTall(forsteMaskin.timerTekst),
          mengde: forsteMengde,
          enhet: forsteMaskin.enhet,
          sistEndretLokalt: Date.now(),
        })
        .where(eq(sheetMachineLocal.id, o.id))
        .run();
      for (const d of restenMaskin) {
        const mengdeNum = d.mengdeTekst.trim() ? tilTall(d.mengdeTekst) : null;
        db.insert(sheetMachineLocal)
          .values({
            id: randomUUID(),
            dagsseddelId: o.dagsseddelId,
            // Kort-id d2c-2 (R24): delene arver koblingen til timeraden (del 1
            // beholder den, siden original-raden oppdateres).
            sheetTimerId: o.sheetTimerId ?? null,
            projectId: o.projectId,
            externalCostObjectId: d.externalCostObjectId,
            vehicleId: d.vehicleId,
            timer: tilTall(d.timerTekst),
            mengde: mengdeNum,
            enhet: d.enhet,
            fraTid: o.fraTid,
            tilTid: o.tilTid,
            sistEndretLokalt: Date.now(),
          })
          .run();
      }
    } else {
      for (const d of tilleggDeler) {
        if (tilTall(d.antallTekst) <= 0) {
          setFeil(t("timer.rediger.feil.tilleggInkomplett"));
          return;
        }
      }
      const o = props.original;
      // S3-fiks (som timer/maskin): GJENBRUK original-id på del 1 (update) + insert
      // resten. Insert-feltene speiler TilleggSeksjon.leggTil; prosjekt/tillegg/
      // kommentar arves fra originalen (kun antall varierer per del).
      const [forsteTillegg, ...restenTillegg] = tilleggDeler;
      db.update(sheetTilleggLocal)
        .set({
          antall: tilTall(forsteTillegg.antallTekst),
          sistEndretLokalt: Date.now(),
        })
        .where(eq(sheetTilleggLocal.id, o.id))
        .run();
      for (const d of restenTillegg) {
        db.insert(sheetTilleggLocal)
          .values({
            id: randomUUID(),
            dagsseddelId: o.dagsseddelId,
            projectId: o.projectId,
            tilleggId: o.tilleggId,
            antall: tilTall(d.antallTekst),
            kommentar: o.kommentar,
            // B5: delene arver originalens kort (byggeplass + underprosjekt).
            byggeplassId: o.byggeplassId ?? null,
            externalCostObjectId: o.externalCostObjectId ?? null,
            sistEndretLokalt: Date.now(),
          })
          .run();
      }
    }
    // Kort-id (prosjektkort-kortid-spec § 4.3, M9): delene får kortets id (lik nøkkel = samme
    // kort; endret underprosjekt → regel 3). Ingen visning endres.
    sikreLokalKortId(db, props.original.dagsseddelId);
    props.onLagret();
  }

  const indikatorKlasse = balansert
    ? "border-green-200 bg-green-50"
    : gjenstaar < 0
      ? "border-red-200 bg-red-50"
      : "border-amber-200 bg-amber-50";
  const indikatorTekstKlasse = balansert
    ? "text-green-800"
    : gjenstaar < 0
      ? "text-red-800"
      : "text-amber-800";
  const indikatorTekst = balansert
    ? t("timer.splitt.balansert")
    : gjenstaar < 0
      ? t("timer.splitt.foredelt", { antall: Math.abs(gjenstaar).toFixed(2) })
      : t("timer.splitt.gjenstaar", { antall: gjenstaar.toFixed(2) });

  const enhetTekst =
    props.radType === "tillegg"
      ? t("timer.felt.antall")
      : t("timer.kol.timer");

  return (
    <Modal
      visible={true}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={props.onLukk}
    >
      <SafeAreaView className="flex-1 bg-white" edges={["top"]}>
        <View className="flex-row items-center gap-2 border-b border-gray-200 px-4 py-3">
          <Text className="flex-1 text-lg font-semibold text-gray-900">
            {t(`timer.splitt.tittel.${props.radType}`)}
          </Text>
          <Pressable onPress={props.onLukk} hitSlop={12}>
            <X size={24} color="#1f2937" />
          </Pressable>
        </View>

        <TastaturScrollView
            className="flex-1"
            contentContainerClassName="p-4 gap-3"
          >
            {/* Original-referanse */}
            <View className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2">
              <Text className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                {t("timer.splitt.original")}
              </Text>
              <Text className="mt-0.5 font-mono text-base text-gray-900">
                {originalSum.toFixed(2)} {enhetTekst}
              </Text>
            </View>

            <Text className="text-xs font-semibold uppercase tracking-wide text-gray-500">
              {t("timer.splitt.splitRader")} ({radTeller})
            </Text>

            {props.radType === "timer" &&
              timerDeler.map((del, i) => (
                <TimerDelRad
                  key={del.key}
                  del={del}
                  indeks={i}
                  organizationId={props.organizationId}
                  projectId={projectId}
                  fravaer={erFravaerRad}
                  kanSlett={i > 0}
                  onChange={(felt) => oppdaterTimer(del.key, felt)}
                  onSlett={() => slettDel(del.key)}
                />
              ))}

            {props.radType === "maskin" &&
              maskinDeler.map((del, i) => (
                <MaskinDelRad
                  key={del.key}
                  del={del}
                  indeks={i}
                  organizationId={props.organizationId}
                  projectId={projectId}
                  kanSlett={i > 0}
                  onChange={(felt) => oppdaterMaskin(del.key, felt)}
                  onSlett={() => slettDel(del.key)}
                />
              ))}

            {props.radType === "tillegg" &&
              tilleggDeler.map((del, i) => (
                <TilleggDelRad
                  key={del.key}
                  del={del}
                  indeks={i}
                  kanSlett={i > 0}
                  onChange={(felt) => oppdaterTillegg(del.key, felt)}
                  onSlett={() => slettDel(del.key)}
                />
              ))}

            <Pressable
              onPress={leggTilDel}
              className="flex-row items-center justify-center gap-1 rounded-lg border border-dashed border-gray-300 bg-white py-2.5 active:bg-gray-50"
            >
              <Plus size={14} color="#1e40af" />
              <Text className="text-sm font-medium text-sitedoc-primary">
                {t("timer.splitt.leggTilRad")}
              </Text>
            </Pressable>

            {folgerMed && folgerMedBeregnet && (
              <FolgerMedSeksjon
                antallDeler={timerDeler.length}
                data={folgerMed.data}
                fordeling={folgerMedBeregnet.fordeling}
                feil={folgerMedBeregnet.feil}
                synketFeil={folgerMedBeregnet.synketFeil}
                paaNett={erPaaNettet}
                tekst={folgerMedTekst}
                onTall={settFolgerMedTall}
                onDel={settFolgerMedDel}
              />
            )}

            {/* Gjenstår-indikator */}
            <View className={`rounded-lg border px-3 py-2.5 ${indikatorKlasse}`}>
              <Text className={`text-sm font-medium ${indikatorTekstKlasse}`}>
                {indikatorTekst}
              </Text>
            </View>

            {feil && <Text className="text-sm text-red-600">{feil}</Text>}

            <KnappMedForklaring
              sperret={!balansert || radTeller < 2 || folgerMedSperret}
              forklaring={folgerMedSperret ? t("timer.splitt.folgerMed.sumFeilSperre") : t("sperret.splittBalanse")}
            >
            <Pressable
              onPress={() => void handleLagre()}
              disabled={!balansert || radTeller < 2 || folgerMedSperret || lagrer}
              className={`mt-2 items-center rounded-lg px-6 py-4 ${
                !balansert || radTeller < 2 || folgerMedSperret
                  ? "bg-gray-300"
                  : "bg-blue-600 active:bg-blue-700"
              }`}
            >
              <Text
                className={`text-base font-semibold ${
                  !balansert || radTeller < 2 || folgerMedSperret ? "text-gray-500" : "text-white"
                }`}
              >
                {t("timer.splitt.lagre")}
              </Text>
            </Pressable>
            </KnappMedForklaring>
          </TastaturScrollView>
        <TastaturFerdig />
      </SafeAreaView>
    </Modal>
  );
}

// ---- Runde 8: «Følger med» lokalt ----

type LokalDb = NonNullable<ReturnType<typeof hentDatabase>>;

function lesReiserLokalt(db: LokalDb, o: TimerRad): TimerRad[] {
  if (o.erReise || !o.projectId) return [];
  const sedel = db.select().from(dagsseddelLocal).where(eq(dagsseddelLocal.id, o.dagsseddelId)).all()[0];
  const prosjektkort = sedel ? lesTimerModusLokalt(sedel.organizationId) === "prosjektkort" : false;
  const rader = db
    .select()
    .from(sheetTimerLocal)
    .where(and(eq(sheetTimerLocal.dagsseddelId, o.dagsseddelId), eq(sheetTimerLocal.projectId, o.projectId)))
    .all();
  if (prosjektkort) {
    return rader.filter((r) => r.id !== o.id && r.erReise === true && o.kortId !== null && r.kortId === o.kortId);
  }
  const medRetning = (r: TimerRad) => ({ ...r, arbeidReiseRetning: null });
  const valgt = new Set(reiserForDelOpp(medRetning(o), rader.map(medRetning)).map((r) => r.id));
  return rader.filter((r) => valgt.has(r.id)).sort((a, b) => (a.fraTid ?? "").localeCompare(b.fraTid ?? ""));
}

/**
 * Radene som hører til timeraden, lest fra telefonens database: koblede maskiner, ventende og
 * synkede varer (ikke avviste), koblede tillegg og utlegg (`sheetTimerId`, hentet fra serveren)
 * og reisene — samme regel som serveren: i dagskort-modus de åpne reisene i timeradens prosjekt
 * uansett kort og byggeplass, ut bare under prosjektets første timerad og hjem under den siste
 * (`reiserForDelOpp`, testfunn steg 2 2026-11-28); i prosjektkort-modus reisene i samme kort.
 * Telefonen har ingen `arbeidReiseRetning` — arbeidsreiser er vanlige timerader her.
 * En reiserad har ingen «Følger med».
 */
function lesFolgerMedLokalt(o: TimerRad): {
  data: MobilFolgerMed;
  koblet: Parameters<typeof beregnDelOppFordeling>[1];
  lokal: LokalKoblet;
} | null {
  const db = hentDatabase();
  if (!db) return null;
  const maskiner = hentKobledeMaskiner(db, o.id);
  const varer = db
    .select()
    .from(vareforbrukLocal)
    .where(eq(vareforbrukLocal.sheetTimerId, o.id))
    .all()
    .filter((v) => v.syncStatus !== "avvist");
  const tillegg = db.select().from(sheetTilleggLocal).where(eq(sheetTilleggLocal.sheetTimerId, o.id)).all();
  const utlegg = db.select().from(sheetUtleggLocal).where(eq(sheetUtleggLocal.sheetTimerId, o.id)).all();
  const reiser = lesReiserLokalt(db, o);
  const utstyrNavn = (id: string) => {
    const e = db.select().from(equipmentLocal).where(eq(equipmentLocal.id, id)).all()[0];
    return (e ? `${e.merke ?? ""} ${e.modell ?? ""}`.trim() || e.internNavn : null) ?? "—";
  };
  const tilleggNavn = (id: string) => db.select().from(tilleggLocal).where(eq(tilleggLocal.id, id)).all()[0]?.navn ?? "—";
  const utleggNavn = (id: string) =>
    db.select().from(expenseCategoryLocal).where(eq(expenseCategoryLocal.id, id)).all()[0]?.navn ?? "—";
  return {
    data: {
      maskiner: maskiner.map((m) => ({ id: m.id, navn: utstyrNavn(m.vehicleId), timer: m.timer })),
      varer: varer.map((v) => ({
        id: v.id,
        navn: v.vareNavn,
        enhet: v.enhet,
        antall: v.antall,
        synket: v.syncStatus === "synced",
      })),
      tillegg: tillegg.map((r) => ({ id: r.id, navn: tilleggNavn(r.tilleggId) })),
      utlegg: utlegg.map((r) => ({ id: r.id, navn: utleggNavn(r.expenseCategoryId) })),
      reiser: reiser.map((r) => ({ id: r.id, retning: r.reiseRetning ?? null, fraTid: r.fraTid, tilTid: r.tilTid })),
    },
    koblet: {
      maskiner: maskiner.map((m) => ({ id: m.id, timer: m.timer })),
      varer: varer.map((v) => ({ id: v.id, antall: v.antall })),
      tillegg: tillegg.map((r) => ({ id: r.id })),
      utlegg: utlegg.map((r) => ({ id: r.id })),
      reiser: reiser.map((r) => ({ id: r.id, retning: r.reiseRetning ?? null, fraTid: r.fraTid })),
    },
    lokal: {
      maskiner: maskiner.map((m) => ({ id: m.id, ecoId: m.externalCostObjectId ?? null })),
      varer: varer.map((v) => ({ id: v.id, ecoId: v.externalCostObjectId ?? null, synket: v.syncStatus === "synced" })),
      tillegg: tillegg.map((r) => ({ id: r.id, ecoId: r.externalCostObjectId ?? null })),
      utlegg: utlegg.map((r) => ({ id: r.id, ecoId: r.externalCostObjectId ?? null })),
      reiser: reiser.map((r) => ({ id: r.id, ecoId: r.externalCostObjectId ?? null })),
    },
  };
}

/**
 * Skriver planen lokalt. Kort-id nulles der raden får nytt sted; `sikreLokalKortId` setter den
 * etterpå (maskin og vare følger timeradens kort, K6). Synket vare er rettet på nett før dette.
 */
function skrivDelOppLokalt(db: LokalDb, plan: ReturnType<typeof planleggDelOppLokalt>) {
  const naa = Date.now();
  for (const m of plan.maskinOppdater) {
    db.update(sheetMachineLocal)
      .set({ sheetTimerId: m.sheetTimerId, timer: m.timer, externalCostObjectId: m.ecoId, kortId: null, sistEndretLokalt: naa })
      .where(eq(sheetMachineLocal.id, m.id))
      .run();
  }
  for (const m of plan.maskinNye) {
    const kilde = db.select().from(sheetMachineLocal).where(eq(sheetMachineLocal.id, m.kildeId)).all()[0];
    if (!kilde) continue;
    db.insert(sheetMachineLocal)
      .values({
        id: randomUUID(),
        dagsseddelId: kilde.dagsseddelId,
        sheetTimerId: m.sheetTimerId,
        projectId: kilde.projectId,
        externalCostObjectId: m.ecoId,
        byggeplassId: kilde.byggeplassId,
        vehicleId: kilde.vehicleId,
        timer: m.timer,
        // Mengden blir på raden som beholdes (som serveren).
        mengde: null,
        enhet: kilde.enhet,
        fraTid: kilde.fraTid,
        tilTid: kilde.tilTid,
        sistEndretLokalt: naa,
      })
      .run();
  }
  for (const v of plan.vareOppdater) {
    db.update(vareforbrukLocal)
      .set({ sheetTimerId: v.sheetTimerId, antall: v.antall, externalCostObjectId: v.ecoId, kortId: null, sistEndretLokalt: naa })
      .where(eq(vareforbrukLocal.id, v.id))
      .run();
  }
  for (const v of plan.vareNye) {
    const kilde = db.select().from(vareforbrukLocal).where(eq(vareforbrukLocal.id, v.kildeId)).all()[0];
    if (!kilde) continue;
    db.insert(vareforbrukLocal)
      .values({
        id: randomUUID(),
        userId: kilde.userId,
        organizationId: kilde.organizationId,
        sheetId: kilde.sheetId,
        projectId: kilde.projectId,
        dato: kilde.dato,
        vareId: kilde.vareId,
        vareNavn: kilde.vareNavn,
        enhet: kilde.enhet,
        antall: v.antall,
        byggeplassId: kilde.byggeplassId,
        externalCostObjectId: v.ecoId,
        sheetTimerId: v.sheetTimerId,
        syncStatus: "pending",
        sistEndretLokalt: naa,
      })
      .run();
  }
  for (const r of plan.tillegg) {
    db.update(sheetTilleggLocal)
      .set({ sheetTimerId: r.sheetTimerId, externalCostObjectId: r.ecoId, kortId: null, sistEndretLokalt: naa })
      .where(eq(sheetTilleggLocal.id, r.id))
      .run();
  }
  for (const r of plan.utlegg) {
    db.update(sheetUtleggLocal)
      .set({ sheetTimerId: r.sheetTimerId, externalCostObjectId: r.ecoId, kortId: null, sistEndretLokalt: naa })
      .where(eq(sheetUtleggLocal.id, r.id))
      .run();
  }
  for (const r of plan.reiser) {
    db.update(sheetTimerLocal)
      .set({ externalCostObjectId: r.ecoId, kortId: null, sistEndretLokalt: naa })
      .where(eq(sheetTimerLocal.id, r.id))
      .run();
  }
}

// ---- Del-rader (per rad-type) ----

function DelHeader({
  indeks,
  kanSlett,
  onSlett,
}: {
  indeks: number;
  kanSlett: boolean;
  onSlett: () => void;
}) {
  const { t } = useTranslation();
  return (
    <View className="flex-row items-center justify-between">
      <Text className="text-xs font-semibold uppercase tracking-wide text-gray-500">
        {t("timer.splitt.del", { nr: indeks + 1 })}
      </Text>
      {kanSlett && (
        <Pressable
          onPress={onSlett}
          hitSlop={8}
          className="rounded p-1 active:bg-red-50"
        >
          <Trash2 size={16} color="#dc2626" />
        </Pressable>
      )}
    </View>
  );
}

function TimerDelRad({
  del,
  indeks,
  organizationId,
  projectId,
  fravaer,
  kanSlett,
  onChange,
  onSlett,
}: {
  del: TimerDel;
  indeks: number;
  /** ORDRE (28) F-L2: velgeren viser bare innlogget firmas arter. */
  organizationId: string;
  projectId: string;
  /** SVAR (33) pkt 3: fraværsrad — bare art (fravær-arter) og timer pr. del. */
  fravaer: boolean;
  kanSlett: boolean;
  onChange: (felt: Partial<TimerDel>) => void;
  onSlett: () => void;
}) {
  const { t } = useTranslation();
  const [visLonnsart, setVisLonnsart] = useState(false);
  const [visAktivitet, setVisAktivitet] = useState(false);
  const [visEco, setVisEco] = useState(false);

  const lonnsart = useMemo(() => {
    if (!del.lonnsartId) return null;
    const db = hentDatabase();
    if (!db) return null;
    return (
      db
        .select()
        .from(lonnsartLocal)
        .where(eq(lonnsartLocal.id, del.lonnsartId))
        .all()[0] ?? null
    );
  }, [del.lonnsartId]);

  const aktivitet = useMemo(() => {
    if (!del.aktivitetId) return null;
    const db = hentDatabase();
    if (!db) return null;
    return (
      db
        .select()
        .from(aktivitetLocal)
        .where(eq(aktivitetLocal.id, del.aktivitetId))
        .all()[0] ?? null
    );
  }, [del.aktivitetId]);

  const eco = useMemo(() => {
    if (!del.externalCostObjectId) return null;
    const db = hentDatabase();
    if (!db) return null;
    return (
      db
        .select()
        .from(externalCostObjectLocal)
        .where(eq(externalCostObjectLocal.id, del.externalCostObjectId))
        .all()[0] ?? null
    );
  }, [del.externalCostObjectId]);

  return (
    <View className="gap-2 rounded-lg border border-gray-200 bg-white p-3">
      <DelHeader indeks={indeks} kanSlett={kanSlett} onSlett={onSlett} />
      <View>
        <Text className="mb-1 text-sm font-medium text-gray-700">
          {t("timer.felt.lonnsart")} *
        </Text>
        <VelgerFelt
          verdi={lonnsart?.navn ?? null}
          placeholder={t("timer.velgLonnsart")}
          onPress={() => setVisLonnsart(true)}
        />
      </View>
      {!fravaer && (
        <>
      <View>
        <Text className="mb-1 text-sm font-medium text-gray-700">
          {t("timer.felt.aktivitet")} *
        </Text>
        <VelgerFelt
          verdi={aktivitet?.navn ?? null}
          placeholder={t("timer.velgAktivitet")}
          onPress={() => setVisAktivitet(true)}
        />
      </View>
      <View>
        <Text className="mb-1 text-sm font-medium text-gray-700">
          {t("timer.felt.underprosjekt")}
        </Text>
        <VelgerFelt
          verdi={eco ? `${eco.proAdmId} — ${eco.kortNavn}` : null}
          placeholder={t("timer.velgUnderprosjekt")}
          onPress={() => setVisEco(true)}
          onClear={() => onChange({ externalCostObjectId: null })}
        />
      </View>
        </>
      )}
      <View>
        <Text className="mb-1 text-sm font-medium text-gray-700">
          {t("timer.felt.antallTimer")} *
        </Text>
        <TextInput
          value={del.timerTekst}
          onChangeText={(v) => onChange({ timerTekst: v })}
          placeholder="0,00"
          keyboardType="decimal-pad"
          inputAccessoryViewID={TASTATUR_FERDIG_ID}
          className="rounded-lg border border-gray-300 bg-white px-3 py-3 text-base text-gray-900"
        />
      </View>

      {visLonnsart && (
        <LonnsartVelgerModal
          valgtId={del.lonnsartId}
          organizationId={organizationId}
          bareFravaer={fravaer}
          onVelg={(id) => {
            onChange({ lonnsartId: id });
            setVisLonnsart(false);
          }}
          onLukk={() => setVisLonnsart(false)}
        />
      )}
      {visAktivitet && (
        <AktivitetVelgerModal
          valgtId={del.aktivitetId}
          onVelg={(id) => {
            onChange({ aktivitetId: id });
            setVisAktivitet(false);
          }}
          onLukk={() => setVisAktivitet(false)}
        />
      )}
      {visEco && (
        <UnderprosjektVelgerModal
          projectId={projectId}
          valgtId={del.externalCostObjectId}
          onVelg={(id) => {
            onChange({ externalCostObjectId: id });
            setVisEco(false);
          }}
          onLukk={() => setVisEco(false)}
        />
      )}
    </View>
  );
}

function MaskinDelRad({
  del,
  indeks,
  organizationId,
  projectId,
  kanSlett,
  onChange,
  onSlett,
}: {
  del: MaskinDel;
  indeks: number;
  organizationId: string;
  projectId: string;
  kanSlett: boolean;
  onChange: (felt: Partial<MaskinDel>) => void;
  onSlett: () => void;
}) {
  const { t } = useTranslation();
  const [visEquipment, setVisEquipment] = useState(false);
  const [visEnhet, setVisEnhet] = useState(false);
  const [visEco, setVisEco] = useState(false);

  const equipment = useMemo(() => {
    if (!del.vehicleId) return null;
    const db = hentDatabase();
    if (!db) return null;
    return (
      db
        .select()
        .from(equipmentLocal)
        .where(eq(equipmentLocal.id, del.vehicleId))
        .all()[0] ?? null
    );
  }, [del.vehicleId]);

  const eco = useMemo(() => {
    if (!del.externalCostObjectId) return null;
    const db = hentDatabase();
    if (!db) return null;
    return (
      db
        .select()
        .from(externalCostObjectLocal)
        .where(eq(externalCostObjectLocal.id, del.externalCostObjectId))
        .all()[0] ?? null
    );
  }, [del.externalCostObjectId]);

  return (
    <View className="gap-2 rounded-lg border border-gray-200 bg-white p-3">
      <DelHeader indeks={indeks} kanSlett={kanSlett} onSlett={onSlett} />
      <View>
        <Text className="mb-1 text-sm font-medium text-gray-700">
          {t("timer.felt.utstyr")} *
        </Text>
        <VelgerFelt
          verdi={
            equipment
              ? `${equipment.merke ?? ""} ${equipment.modell ?? ""}`.trim() ||
                equipment.internNavn ||
                null
              : null
          }
          placeholder={t("timer.velgUtstyr")}
          onPress={() => setVisEquipment(true)}
          underTekst={
            equipment?.internNummer ? `#${equipment.internNummer}` : null
          }
        />
      </View>
      <View>
        <Text className="mb-1 text-sm font-medium text-gray-700">
          {t("timer.felt.antallTimer")} *
        </Text>
        <TextInput
          value={del.timerTekst}
          onChangeText={(v) => onChange({ timerTekst: v })}
          placeholder="0,00"
          keyboardType="decimal-pad"
          inputAccessoryViewID={TASTATUR_FERDIG_ID}
          className="rounded-lg border border-gray-300 bg-white px-3 py-3 text-base text-gray-900"
        />
      </View>
      <View>
        <Text className="mb-1 text-sm font-medium text-gray-700">
          {t("timer.felt.mengde")}
        </Text>
        <View className="flex-row items-center gap-2">
          <TextInput
            value={del.mengdeTekst}
            onChangeText={(v) => onChange({ mengdeTekst: v })}
            placeholder="0,00"
            keyboardType="decimal-pad"
            inputAccessoryViewID={TASTATUR_FERDIG_ID}
            className="flex-1 rounded-lg border border-gray-300 bg-white px-3 py-3 text-base text-gray-900"
          />
          <VelgerFelt
            verdi={del.enhet || null}
            placeholder={t("timer.felt.enhet")}
            onPress={() => setVisEnhet(true)}
          />
        </View>
      </View>
      <View>
        <Text className="mb-1 text-sm font-medium text-gray-700">
          {t("timer.felt.underprosjekt")}
        </Text>
        <VelgerFelt
          verdi={eco ? `${eco.proAdmId} — ${eco.kortNavn}` : null}
          placeholder={t("timer.velgUnderprosjekt")}
          onPress={() => setVisEco(true)}
          onClear={() => onChange({ externalCostObjectId: null })}
        />
      </View>

      {visEquipment && (
        <EquipmentVelgerModal
          organizationId={organizationId}
          valgtId={del.vehicleId}
          onVelg={(id) => {
            onChange({ vehicleId: id });
            setVisEquipment(false);
          }}
          onLukk={() => setVisEquipment(false)}
        />
      )}
      {visEnhet && (
        <EnhetVelgerModal
          valgt={del.enhet ?? ""}
          onVelg={(v) => {
            onChange({ enhet: v || null });
            setVisEnhet(false);
          }}
          onLukk={() => setVisEnhet(false)}
        />
      )}
      {visEco && (
        <UnderprosjektVelgerModal
          projectId={projectId}
          valgtId={del.externalCostObjectId}
          onVelg={(id) => {
            onChange({ externalCostObjectId: id });
            setVisEco(false);
          }}
          onLukk={() => setVisEco(false)}
        />
      )}
    </View>
  );
}

function TilleggDelRad({
  del,
  indeks,
  kanSlett,
  onChange,
  onSlett,
}: {
  del: TilleggDel;
  indeks: number;
  kanSlett: boolean;
  onChange: (felt: Partial<TilleggDel>) => void;
  onSlett: () => void;
}) {
  const { t } = useTranslation();
  return (
    <View className="gap-2 rounded-lg border border-gray-200 bg-white p-3">
      <DelHeader indeks={indeks} kanSlett={kanSlett} onSlett={onSlett} />
      <View>
        <Text className="mb-1 text-sm font-medium text-gray-700">
          {t("timer.felt.antall")} *
        </Text>
        <TextInput
          value={del.antallTekst}
          onChangeText={(v) => onChange({ antallTekst: v })}
          placeholder="0,00"
          keyboardType="decimal-pad"
          inputAccessoryViewID={TASTATUR_FERDIG_ID}
          className="rounded-lg border border-gray-300 bg-white px-3 py-3 text-base text-gray-900"
        />
      </View>
    </View>
  );
}

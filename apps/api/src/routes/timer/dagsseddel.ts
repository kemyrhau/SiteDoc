import { randomUUID } from "node:crypto";
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { Prisma, type PrismaClient as PrismaClientTimer } from "@sitedoc/db-timer";
import { prisma } from "@sitedoc/db";
import { attestantFelt, hentAttestantNavn, mottakerUtenProsjekt, type AttesteresAv } from "../../services/timer/attestantStatus";
import { hentAttesteringTrinn } from "../../services/timer/attesteringTrinn";
import { router, protectedProcedure } from "../../trpc/trpc";
import { NokkelFeil, nokkelFeil, type FeilParam } from "../../trpc/feilformat";
import type { Context } from "../../trpc/context";
import { signerHvisPrivat } from "../../utils/hmac";
import {
  lesMaskinJobbTilstand,
  krevIngenNyeMaskinBrudd,
  koblUkobledeForerMaskinerTilRad,
  koblMaskinerTilJobb,
  tallNb,
  type MaskinJobbTilstand,
} from "../../services/timer/maskinJobbVakt";
import { arvTimeradEcoForDeler, arvTimeradEcoForMaskiner } from "../../services/timer/arvTimeradEco";
import {
  verifiserProsjektmedlem,
  verifiserArbeiderProsjekter,
  verifiserProsjekterTilhørerFirma,
  hentBrukersOrg,
  resolverOrgFraInput,
  resolverOrgForEgenTimeføring,
  verifiserAnsattIFirma,
  erAnsattIFirma,
  erSiteDocAdmin,
  erFirmaAdmin,
  aktivtProsjektmedlemWhere,
  aktivtMedlemWhere,
  prosjektTilhørerFirmaWhere,
} from "../../trpc/tilgangskontroll";
import { krevTimerAktivert, hentEffektivArbeidstid } from "../../services/timer";

/**
 * H1a (B79/B86): dagens norm og om den er kjent. Svaret fra `hentEffektivArbeidstid` bærer
 * `dagensNorm`; mangler feltet (eldre mock/svar) brukes hverdagsnormen og 0 er ukjent som før.
 */
export function dagensNormAv(eff: { dagsnorm: number; dagensNorm?: number; dagtype?: string }): {
  norm: number;
  kjent: boolean;
  dagtype: string;
} {
  return eff.dagensNorm === undefined
    ? { norm: eff.dagsnorm, kjent: false, dagtype: "hverdag" }
    : { norm: eff.dagensNorm, kjent: true, dagtype: eff.dagtype ?? "hverdag" };
}
import {
  JOBBRAD,
  kortIdForSkriving,
  lastLagretKort,
  lastSedelKortKontekst,
  sikreKortId,
  validerOppgittKortId,
} from "../../services/timer/kortId";
import { erDagskortFirma, krevIngenVarePaaTimerad } from "../../services/timer/vareTimerad";
import {
  krevIngenTilleggPaaTimerad,
  krevTimeradForNyeSynkTillegg,
  krevTimeradForTillegg,
  koblingUgyldig,
  krevTimeradVedTilleggOppdatering,
  tilleggPaaTimerader,
} from "../../services/timer/tilleggTimerad";
import {
  byggHistorikkPost,
  byggSlettePost,
  lesVarerForSpor,
  skrivSlettespor,
} from "../../services/timer/slettespor";
import { hentSkSedler, lesSlettetOgKorrigert } from "../../services/timer/slettetKorrigert";
import {
  arvTimeradEcoForTilleggUtlegg,
  byggeplassForReiseUtlegg,
  byggeplassForTimeradTillegg,
  ecoForTimeradTilleggUtlegg,
} from "../../services/timer/arvTimeradEcoTilleggUtlegg";
import {
  lastAngreGrunnlag,
  delOppKortInfo,
  delOppParFra,
  finnAngreOpphav,
  flyttPoster,
  vurderAngre,
  snapshotFoer,
  snapshotEtter,
  reiseTiderFra,
  deltLinjerFra,
  deltLinjerUt,
  deltAvFor,
  deltPartnerI,
  type DeltLinjeType,
  ANGRE_FEILTEKST,
  ANGRE_IKKE_SISTE,
  ANGRE_IKKE_DELT,
  type InnFlyttet,
} from "../../services/timer/angreDelOpp";
import {
  HISTORIKK_HENDELSE_GJENAAPNET,
  hentKortStedNavn,
  hentRettedeFelter,
  hentUtstyrOppslag,
  hentVarerForSedler,
  stedFelter,
  type KortStedNavn,
  type RettetFelt,
  type SedelVare,
  type UtstyrOppslag,
  hentKorrigeringer,
  hentKorrigeringerForSedler,
  hentLagtTil,
  hentKorrigertAvPrDag,
  korrigerbareVerdier,
} from "../../services/timer/kortLeser";
import {
  krevRadInnenforTak,
  maksForSatsEnhet,
  takFeilmelding,
} from "./rad-tak";
import {
  krevByggeplassIProsjekt,
  krevByggeplasserIProsjekt,
  krevEcoerIProsjekt,
  kortFeltVedSync,
  lagByggeplassVasker,
  lagEcoVasker,
  maskinByggeplassVedSync,
} from "./byggeplass-rad";
import {
  hentErReiseKontekst,
  utledErReise,
  beregnReiseAvvik,
  validerReiseInvarianter,
  lesOverforingRute,
  overforingKontrollNokkel,
  arvReiseSpor,
  type ReiseRadInvariantInput,
  type ReiseSporKilde,
} from "./reise-sporbarhet";
import {
  harGyldigMaskinforerbevis,
  harGyldigMaskinforerbevisBatch,
} from "../../services/kompetanse/maskinforerbevis";
import {
  dagssumFraMinutter,
  tilErEtterFra,
  finnOverlappendeTidsrom,
  finnKantFlytt,
  finnTidsromKonflikt,
  beskrivOverlapp,
  linjeKanFlyttes,
  type OverlappRad,
  klokkeTilMin,
  utledOrdning,
  erGyldigOrdning,
  baeresAvSheetUtlegg,
  krevesBelop,
  UTLEGG_ORDNINGER,
  type UtleggOrdning,
  beregnUkenorm,
  beregnOvertidsgrunnlag,
  lesOvertidsgrunnlagFraSnapshot,
  type Overtidsgrunnlag,
  type ErReiseKontekst,
  effektiveTimerFraSpenn,
  pauseOverlappMin,
  pauseVinduForDag,
  hhmmTilMin,
  PAUSE_TERSKEL_TIMER,
  sisteUnikeMaskiner,
  parForRelink,
  planleggLinjeRelink,
  type ForsonRad,
  type RelinkPar,
  validerUtenProsjekt,
  UTEN_PROSJEKT_MELDING,
  type UtenProsjektRad,
  type UtenProsjektArt,
  beregnUkeOvertidsgrunnlag,
  type OvertidRad,
  ukeAvvikRader,
  beregnUkeregnestykke,
  ukevarselRader,
  lesFrossetUkeFraSnapshot,
  type Ukeregnestykke,
  type FrossetUkeregnestykke,
  type UkeAvvikRadInput,
  maskinKreverTimerad,
  erGyldigTimeradKobling,
  velgTimeradForMaskin,
  foreslaMaskinDeling,
  erGyldigMaskinDeling,
  jobbArbeidSum,
  beregnJobbMaskinBrudd,
  nyeEllerOkteBrudd,
  type JobbArbeidRad,
  type JobbMaskinRad,
  harNormtak,
  erFravaerArt,
  restForFravaerMedTak,
  vurderFravaerNormtak,
  erNormtakBrudd,
  type FravaerNormtakVurdering,
  type NormtakBruddData,
  lesTimerModus,
  regnJobbTid,
  validerJobbTid,
  fastPauseFraFor,
  type JobbTidLinje,
  jobberSomManglerBeskrivelse,
  dagskortRaderSomManglerBeskrivelse,
  leggTilDager,
  lesMidnattDel,
  annetStedTekst,
  finnApenAnnetStedReise,
  fullforDelOppFordeling,
  validerDelOppFordeling,
  reiserForDelOpp,
  type DelOppFordeling,
  type DelOppKoblet,
  type DelOppFeil,
  tilleggKreverTimerad,
  tilleggKanStaaUtenProsjekt,
  validerTilleggUtenProsjekt,
  tilleggSomSperrerUtenProsjekt,
  TILLEGG_UTEN_PROSJEKT_MELDING,
  fordelPauseVedSplitt,
  planleggJobbDeling,
  JOBB_DELING_FEILTEKST,
  JOBB_DELING_FEILNOKKEL,
  delMengde,
  fordelVedDelJobb,
  erGyldigDagsseddelOvergang,
  kvitteringPdfInnenforGrense,
  KVITTERING_PDF_MAKS_MB,
} from "@sitedoc/shared";
import {
  klassifiserSyncRader,
  type ServerRad as VersjonServerRad,
  type PayloadRad as VersjonPayloadRad,
  type Tombstone as VersjonTombstone,
} from "./sync-versjon";

const STATUS_VERDIER = ["draft", "sent", "returned", "accepted"] as const;
// Lukket ordning-enum for sync-input. Klienten STEMPLER ordningen ved føring
// (U4) — serveren re-utleder ALDRI ved sync (ordningen kan ha endret seg i
// mellomtiden; radens stempel er integritetsbæreren fra U1). Enum-validering +
// CHECK-speil + sats-avvisning her er sikkerhetsnettet mot en feilstemplet rad.
const SYNC_ORDNING_ENUM = z.enum(
  UTLEGG_ORDNINGER as unknown as [UtleggOrdning, ...UtleggOrdning[]],
);
type DagsseddelStatus = (typeof STATUS_VERDIER)[number];

/**
 * Sentinel: syncBatch prøvde å skrive en sedel som ble `accepted` (attestert av
 * leder) i vinduet mellom den utenfor-tx-lesningen (accepted-vakten) og den
 * betingede skrivingen inne i tx. Kastes fra tx-callbacken (ruller den tilbake)
 * og fanges i loop-catchen → `conflict`-resultat med server-tilstanden.
 */
class SedelAttestertConflict extends Error {}

/**
 * §2.D (ufravikelig, Fase 2 / T.10): valider at vehicleId (kostnadsbærer for
 * maskinvedlikehold på SheetTimer) tilhører firmaet. Equipment er svak FK
 * (db-maskin, ingen @relation), så org-isolasjon MÅ håndheves i app-lag — ellers
 * cross-firma-lekkasje av maskin-ID. Dynamisk import speiler tilgangskontroll.ts-
 * mønsteret (unngår sirkulær avhengighet i tRPC-laget).
 */
async function verifiserKjoretoyTilhørerFirma(
  vehicleId: string,
  organizationId: string,
): Promise<void> {
  const { prismaMaskin } = await import("@sitedoc/db-maskin");
  const utstyr = await prismaMaskin.equipment.findFirst({
    where: { id: vehicleId, organizationId },
    select: { id: true },
  });
  if (!utstyr) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Maskin/utstyr finnes ikke i firmaets register",
    });
  }
}

/**
 * Post 2026-11-14 (7) punkt 1: firmavakt for katalog-ID-er. Lønnsart, aktivitet
 * og tillegg er firma-eide kataloger; en ID fra et annet firma skal avvises før
 * den kobles til sedelen. Samme mønster som tilfoyTimerRad/tilfoyTilleggRad:
 * oppslag med `organizationId` i WHERE og avvisning når noe mangler. Tomme
 * lister og null/undefined hoppes over (feltet endres ikke).
 */
export async function krevKatalogIFirma(
  prismaTimer:
    | Prisma.TransactionClient
    | typeof import("@sitedoc/db-timer").prismaTimer,
  organizationId: string,
  ider: {
    lonnsartIder?: ReadonlyArray<string | null | undefined>;
    aktivitetIder?: ReadonlyArray<string | null | undefined>;
    tilleggIder?: ReadonlyArray<string | null | undefined>;
  },
): Promise<void> {
  const tx = prismaTimer as typeof import("@sitedoc/db-timer").prismaTimer;
  const unike = (l?: ReadonlyArray<string | null | undefined>): string[] =>
    [...new Set((l ?? []).filter((v): v is string => typeof v === "string" && v.length > 0))];
  const lonnsartIder = unike(ider.lonnsartIder);
  const aktivitetIder = unike(ider.aktivitetIder);
  const tilleggIder = unike(ider.tilleggIder);
  const [l, a, t] = await Promise.all([
    lonnsartIder.length
      ? tx.lonnsart
          .findMany({ where: { id: { in: lonnsartIder }, organizationId }, select: { id: true } })
          .then((r) => r.length)
      : Promise.resolve(0),
    aktivitetIder.length
      ? tx.aktivitet
          .findMany({ where: { id: { in: aktivitetIder }, organizationId }, select: { id: true } })
          .then((r) => r.length)
      : Promise.resolve(0),
    tilleggIder.length
      ? tx.tillegg
          .findMany({ where: { id: { in: tilleggIder }, organizationId }, select: { id: true } })
          .then((r) => r.length)
      : Promise.resolve(0),
  ]);
  if (l !== lonnsartIder.length) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Lønnsart finnes ikke i firmaets katalog" });
  }
  if (a !== aktivitetIder.length) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Aktivitet finnes ikke i firmaets katalog" });
  }
  if (t !== tilleggIder.length) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Tillegg finnes ikke i firmaets katalog" });
  }
}

/**
 * Status-livssyklus per Runde 1B-spec:
 *   draft     — redigerbar (av eier)
 *   sent      — låst (venter på leder)
 *   returned  — redigerbar (leder ba om endringer)
 *   accepted  — låst permanent (attestert)
 *
 * timerLockEtterDager (OrganizationSetting) sjekkes kun for status="draft".
 * null = ingen alders-grense.
 */
// Én kilde for hvilke statuser som er redigerbare. Brukes både av `erRedigerbar` (gate ved
// start) og av `forsonDagskort`s status-betingede updateMany (TOCTOU-guard i transaksjonen) —
// de to MÅ aldri drifte, ellers kan guarden slippe en status gaten avviste (eller motsatt).
const REDIGERBARE_STATUSER = ["draft", "returned"] as const;
function erRedigerbar(status: string): boolean {
  return (REDIGERBARE_STATUSER as readonly string[]).includes(status);
}

/**
 * Firma der brukeren kan attestere timer på prosjektet (H1, Kenneth 2026-11-08).
 * Attestering følger arbeidsgiveren (`DailySheet.organizationId`), ikke prosjekteier:
 * timer, lønnsart og prissnapshot er firmaets interne data. Rett i et firma gis av
 * firma-admin der, eller aktiv ansatt der som også er prosjektadmin/`kanAttestere`.
 * `null` = alle firma (sitedoc_admin).
 */
export async function attesteringsFirmaer(userId: string, projectId: string): Promise<string[] | null> {
  const bruker = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true },
  });
  if (!bruker) return [];
  if (bruker.role === "sitedoc_admin") return null;

  const [ansettelser, medlem] = await Promise.all([
    prisma.organizationMember.findMany({
      where: { userId },
      select: { organizationId: true, status: true, firmaRoller: true },
    }),
    prisma.projectMember.findFirst({
      where: aktivtProsjektmedlemWhere(userId, projectId),
      select: { role: true, kanAttestere: true },
    }),
  ]);
  const erLeder = medlem?.role === "admin" || medlem?.kanAttestere === true;
  // Samme status-regler som erFirmaAdmin (ikke deaktivert) og erAnsattIFirma (aktiv).
  return ansettelser
    .filter(
      (a) =>
        (a.status !== "deaktivert" && a.firmaRoller.includes("firma_admin")) ||
        (erLeder && a.status === "aktiv"),
    )
    .map((a) => a.organizationId);
}

/**
 * w10b (plan web-timeføring § 4.6 punkt 3, S1 A): hva brukeren kan attestere i ett firma.
 * `alle` = sitedoc_admin eller firma-admin (ikke deaktivert) i firmaet. Ellers, når brukeren er
 * AKTIV ansatt i firmaet: prosjektene der han er aktivt medlem med admin eller «kan attestere»
 * (FA3). Ingen deltakerfilter: lista er nøyaktig prosjektene der `attesteringsFirmaer` gir
 * firmaet, så lista og handlingene kan aldri være uenige. Tom liste = ingen tilgang.
 */
export type AttesteringsOmfang = { type: "alle" } | { type: "prosjekter"; prosjektIder: string[] };

export async function attesteringsOmfang(
  userId: string,
  organizationId: string,
): Promise<AttesteringsOmfang> {
  const [bruker, ansettelse] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { role: true } }),
    prisma.organizationMember.findUnique({
      where: { userId_organizationId: { userId, organizationId } },
      select: { status: true, firmaRoller: true },
    }),
  ]);
  if (!bruker) return { type: "prosjekter", prosjektIder: [] };
  if (bruker.role === "sitedoc_admin") return { type: "alle" };
  if (!ansettelse) return { type: "prosjekter", prosjektIder: [] };
  if (ansettelse.status !== "deaktivert" && ansettelse.firmaRoller.includes("firma_admin")) {
    return { type: "alle" };
  }
  if (ansettelse.status !== "aktiv") return { type: "prosjekter", prosjektIder: [] };
  const medlemskap = await prisma.projectMember.findMany({
    where: {
      userId,
      ...aktivtMedlemWhere,
      OR: [{ role: "admin" }, { kanAttestere: true }],
    },
    select: { projectId: true },
  });
  return {
    type: "prosjekter",
    prosjektIder: Array.from(new Set(medlemskap.map((m) => m.projectId))).sort(),
  };
}


/** Omfanget som kaster FORBIDDEN når det er tomt (samme feil som `autoriserAdminForFirma`). */
async function krevAttesteringsOmfang(userId: string, organizationId: string): Promise<AttesteringsOmfang> {
  const omfang = await attesteringsOmfang(userId, organizationId);
  if (omfang.type === "prosjekter" && omfang.prosjektIder.length === 0) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Krever firmaadmin-rettighet for det angitte firmaet",
    });
  }
  return omfang;
}

/**
 * Ordre d2b-2 (R13): prosjektene i `ider` som brukeren har tilgang til (samme regel som
 * `verifiserProsjektmedlem`). Prosjektattesteringen viser rader på andre prosjekter nedtonet;
 * navn og nummer gis bare for prosjekter brukeren selv har tilgang til (prosjektisolering).
 */
async function prosjekterMedTilgang(userId: string, ider: Iterable<string>): Promise<Set<string>> {
  const unike = Array.from(new Set(ider));
  const svar = await Promise.all(
    unike.map(async (id) => {
      try {
        await verifiserProsjektmedlem(userId, id);
        return id;
      } catch {
        return null;
      }
    }),
  );
  return new Set(svar.filter((id): id is string => id !== null));
}

/**
 * F1 (prosjektkort-kortid-spec.md § 11.4, Kenneth 2026-11-16): rett til å attestere fravær UTEN
 * prosjekt på en sedel. Standard: bare lønnsansvarlig (firma-admin i sedelens firma) og
 * sitedoc_admin. Med firmavalget `fravaerAttesteresAvProsjektleder` (lest fra SEDELENS firma, aldri
 * attestantens): også den som har attesteringsrett (FM7) på minst ett prosjekt sedelen har en
 * ikke-erstattet timerrad på. Sedel med bare fravær → bare firma-admin. Ingen oppslag på
 * prosjektmedlemskap med `null`.
 *
 * Dagskort-modus punkt 4 (vedtak-timer-web.md, Kenneth 2026-11-28, attestering (b)): en REISE
 * uten prosjekt (`art = "reise"`) attesteres som tillegg uten prosjekt — av den som attesterer
 * sedelen (attesteringsrett på minst ett prosjekt på sedelen) pluss firma-admin, UTEN firmavalget.
 * Fravær (`art = "fravaer"`, standard) følger F1 uendret.
 */
/** Hvem som attesterer en rad uten prosjekt: fravær (F1), reise (punkt 4) eller tillegg (V4). */
type UtenProsjektRettArt = UtenProsjektArt | "tillegg";

async function kanAttestereFravaer(
  userId: string,
  organizationId: string,
  prosjekterPaaSedel: readonly string[],
  /**
   * «fravaer» følger F1 og firmavalget. «reise» (dagskort-modus punkt 4) og «tillegg» (V4,
   * vedtak-timer-web.md § Dagskort-modus punkt 10) attesteres av den som attesterer sedelen
   * (attesteringsrett på et prosjekt på sedelen) og av firma-admin — uavhengig av firmavalget.
   */
  art: UtenProsjektRettArt = "fravaer",
): Promise<boolean> {
  const bruker = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
  if (!bruker) return false;
  if (bruker.role === "sitedoc_admin") return true;
  const ansettelse = await prisma.organizationMember.findUnique({
    where: { userId_organizationId: { userId, organizationId } },
    select: { status: true, firmaRoller: true },
  });
  if (ansettelse && ansettelse.status !== "deaktivert" && ansettelse.firmaRoller.includes("firma_admin")) {
    return true;
  }
  if (prosjekterPaaSedel.length === 0) return false;
  if (art === "fravaer") {
    const setting = await prisma.organizationSetting.findUnique({
      where: { organizationId },
      select: { fravaerAttesteresAvProsjektleder: true },
    });
    if (!setting?.fravaerAttesteresAvProsjektleder) return false;
  }
  for (const pid of prosjekterPaaSedel) {
    const firmaer = await attesteringsFirmaer(userId, pid);
    if (firmaer === null || firmaer.includes(organizationId)) return true;
  }
  return false;
}

/**
 * Ordre d2b-3 (spec prosjektkort-kortid § 12.6.0): hvem som får se navnet på radens prosjekt,
 * underprosjekt og byggeplass i attesteringen. Samme regel som firmalista for prosjektlederen
 * (w10b): tilgang til prosjektet (`verifiserProsjektmedlem`). I tillegg ser firma-admin i sedelens firma
 * (lønnsansvarlig) navnene på alle sedelens rader — de står allerede i firmalista
 * (`hentTilAttesteringFirma`), så detaljen viser ikke mindre. Rad uten prosjekt (fravær): synlig.
 *
 * RETUR 8 punkt 4 (Kenneth 2026-11-30, «2 ja»): den som ser sedelen og er aktivt medlem av
 * sedelens firma, ser også navnet når prosjektet eies av samme firma (`Project.primaryOrganizationId`),
 * uten prosjektmedlemskap. Prosjekt eid av et annet firma (eller uten eier): som før. Gir ingen
 * ny tilgang til sedler — kalleren har allerede sjekket at brukeren får se sedelen.
 */
async function navnSynlighet(
  userId: string,
  sedelOrgIder: Iterable<string>,
  prosjektIder: Iterable<string>,
): Promise<(organizationId: string, projectId: string | null | undefined) => boolean> {
  const orgIder = Array.from(new Set(sedelOrgIder));
  const unikeProsjekter = Array.from(new Set(prosjektIder));
  const [medTilgang, adminSvar, medlemskap, eiere] = await Promise.all([
    prosjekterMedTilgang(userId, unikeProsjekter),
    Promise.all(orgIder.map(async (org) => [org, await kanAttestereFravaer(userId, org, [])] as const)),
    orgIder.length
      ? prisma.organizationMember.findMany({
          where: { userId, organizationId: { in: orgIder }, status: { not: "deaktivert" } },
          select: { organizationId: true },
        })
      : Promise.resolve([]),
    unikeProsjekter.length
      ? prisma.project.findMany({ where: { id: { in: unikeProsjekter } }, select: { id: true, primaryOrganizationId: true } })
      : Promise.resolve([]),
  ]);
  const adminI = new Set(adminSvar.filter(([, ok]) => ok).map(([org]) => org));
  const medlemI = new Set(medlemskap.map((m) => m.organizationId));
  const eier = new Map(eiere.map((p) => [p.id, p.primaryOrganizationId]));
  return (organizationId, projectId) =>
    !projectId ||
    adminI.has(organizationId) ||
    medTilgang.has(projectId) ||
    (medlemI.has(organizationId) && eier.get(projectId) === organizationId);
}

/** Vedlegget attestanten får åpne: signert URL (aldri rå `/uploads/`-sti, S1). */
export interface AttesteringVedlegg {
  id: string;
  fileName: string;
  mimeType: string;
  fileUrl: string;
}

/**
 * Ordre d2b-3 (d): kvitteringene på utleggene, bare for rader brukeren kan attestere —
 * prosjektrad: attesteringsrett i sedelens firma på radens prosjekt (H1, `attesteringsFirmaer`);
 * rad uten prosjekt: lønnsansvarlig (firma-admin) i sedelens firma. Andre rader får `[]`.
 * URL-en signeres her (samme mønster som `signerUtleggVedlegg`, som mobilen bruker).
 */
async function utleggVedleggForAttestant(
  prismaTimer: PrismaTimerKlient,
  userId: string,
  rader: ReadonlyArray<{ id: string; projectId: string | null; organizationId: string }>,
): Promise<Map<string, AttesteringVedlegg[]>> {
  const ut = new Map<string, AttesteringVedlegg[]>();
  if (rader.length === 0) return ut;
  const rettCache = new Map<string, boolean>();
  const kanAttestere = async (org: string, pid: string | null): Promise<boolean> => {
    const nokkel = `${org}|${pid ?? ""}`;
    let ok = rettCache.get(nokkel);
    if (ok === undefined) {
      if (pid) {
        const firmaer = await attesteringsFirmaer(userId, pid);
        ok = firmaer === null || firmaer.includes(org);
      } else {
        ok = await kanAttestereFravaer(userId, org, []);
      }
      rettCache.set(nokkel, ok);
    }
    return ok;
  };
  const tillatte: string[] = [];
  for (const r of rader) if (await kanAttestere(r.organizationId, r.projectId)) tillatte.push(r.id);
  if (tillatte.length === 0) return ut;
  const vedlegg = await prismaTimer.sheetUtleggVedlegg.findMany({
    where: { sheetUtleggId: { in: tillatte } },
    select: { id: true, sheetUtleggId: true, fileName: true, mimeType: true, fileUrl: true },
    orderBy: { createdAt: "asc" },
  });
  for (const v of vedlegg) {
    const liste = ut.get(v.sheetUtleggId) ?? [];
    liste.push({
      id: v.id,
      fileName: v.fileName,
      mimeType: v.mimeType,
      fileUrl: signerHvisPrivat(v.fileUrl) ?? v.fileUrl,
    });
    ut.set(v.sheetUtleggId, liste);
  }
  return ut;
}

/** Prosjektene hver sedel har en ikke-erstattet timerrad på (F1-grunnlaget). */
async function prosjekterPaaSedler(
  prismaTimer: PrismaTimerKlient,
  sheetIds: readonly string[],
): Promise<Map<string, string[]>> {
  const ut = new Map<string, string[]>();
  if (sheetIds.length === 0) return ut;
  const rader = await prismaTimer.sheetTimer.findMany({
    where: {
      sheetId: { in: Array.from(new Set(sheetIds)) },
      projectId: { not: null },
      attestertStatus: { not: "erstattet" },
    },
    select: { sheetId: true, projectId: true },
    distinct: ["sheetId", "projectId"],
  });
  for (const r of rader) {
    if (!r.projectId) continue;
    const liste = ut.get(r.sheetId) ?? [];
    liste.push(r.projectId);
    ut.set(r.sheetId, liste);
  }
  return ut;
}

/**
 * `fravaerKanAttesteres` pr. sedel (F1) — samme regel som serveren håndhever, så klienten aldri
 * regner retten selv. `timer` er sedelens rader (erstattede hoppes over).
 */
async function fravaerRettPrSedel(
  userId: string,
  sedler: readonly {
    id: string;
    organizationId: string;
    timer: readonly { projectId: string | null; attestertStatus?: string | null; erReise?: boolean | null }[];
  }[],
  /**
   * RETUR 6 punkt 3 (orkestrator 2026-11-30, alternativ A): fast art i stedet for sedelens. «tillegg»
   * gir retten for «Ingen»-tillegget — det følger ikke firmavalget for fravær, også når sedelen har
   * fravær (`krevAttesteringsrett` med `tilleggUtenProsjekt`). Reisen følger sedelens art (T1).
   */
  fastArt?: UtenProsjektRettArt,
): Promise<Map<string, boolean>> {
  const ut = new Map<string, boolean>();
  const cache = new Map<string, boolean>();
  for (const s of sedler) {
    const prosjekter = Array.from(
      new Set(
        s.timer.flatMap((r) =>
          r.projectId && r.attestertStatus !== "erstattet" ? [r.projectId] : [],
        ),
      ),
    ).sort();
    const art = fastArt ?? utenProsjektArtForRader(s.timer.filter((r) => r.attestertStatus !== "erstattet"));
    const nokkel = `${s.organizationId}|${art}|${prosjekter.join(",")}`;
    let ok = cache.get(nokkel);
    if (ok === undefined) {
      ok = await kanAttestereFravaer(userId, s.organizationId, prosjekter, art);
      cache.set(nokkel, ok);
    }
    ut.set(s.id, ok);
  }
  return ut;
}

/**
 * RETUR 4 R10 (Kenneth 2026-11-29: «Ja, alle tre»): grunnen til at radene uten prosjekt står igjen
 * for denne brukeren — serveren sier det, klienten regner aldri retten selv. Den som ikke har
 * retten (F1 / attestering (b)), ser «Attesteres av lønnsansvarlig» (firma-admin har den alltid).
 * null = brukeren kan attestere dem, eller sedelen har ingen.
 */
export type UtenProsjektAttesteresAv = "lonnsansvarlig" | null;
function utenProsjektAttesteresAv(
  timer: readonly { projectId: string | null; attestertStatus?: string | null }[],
  kanAttestere: boolean,
): UtenProsjektAttesteresAv {
  if (kanAttestere) return null;
  return timer.some((r) => r.projectId === null && r.attestertStatus !== "erstattet") ? "lonnsansvarlig" : null;
}

/**
 * RETUR K3 V1: mottakeren for radene UTEN prosjekt pr. sedel — timerradene (fravær/reise, T1 via
 * `utenProsjektArtForRader`) og «Ingen»-tillegget (alltid «tillegg», RETUR 6 punkt 3). Samme regel
 * som `kanAttestereFravaer`, men for raden, ikke for seeren. Firmavalget leses fra SEDELENS firma.
 */
async function utenProsjektMottakerPrSedel(
  sedler: readonly {
    id: string;
    organizationId: string;
    timer: readonly { projectId: string | null; attestertStatus?: string | null; erReise?: boolean | null }[];
  }[],
): Promise<Map<string, { timer: AttesteresAv; tillegg: AttesteresAv }>> {
  const orgIder = Array.from(new Set(sedler.map((s) => s.organizationId)));
  const innst = orgIder.length
    ? await prisma.organizationSetting.findMany({
        where: { organizationId: { in: orgIder } },
        select: { organizationId: true, fravaerAttesteresAvProsjektleder: true },
      })
    : [];
  const valgPaa = new Set(innst.filter((i) => i.fravaerAttesteresAvProsjektleder).map((i) => i.organizationId));
  const ut = new Map<string, { timer: AttesteresAv; tillegg: AttesteresAv }>();
  for (const s of sedler) {
    const aktive = s.timer.filter((r) => r.attestertStatus !== "erstattet");
    const antall = new Set(aktive.flatMap((r) => (r.projectId ? [r.projectId] : []))).size;
    const firmavalg = valgPaa.has(s.organizationId);
    ut.set(s.id, {
      timer: mottakerUtenProsjekt(utenProsjektArtForRader(aktive), antall, firmavalg),
      tillegg: mottakerUtenProsjekt("tillegg", antall, firmavalg),
    });
  }
  return ut;
}

/**
 * Dagskort-modus punkt 4: hvilken regel radene UTEN prosjekt på en sedel følger. Én fraværsrad
 * gir den strengeste (F1, «fravaer»); bare reiser uten prosjekt gir «reise» (attestering (b)).
 * Mangler `erReise` (kalleren har ikke lest den), gjelder fravær — aldri løsere enn før.
 */
function utenProsjektArtForRader(
  rader: readonly { projectId: string | null; erReise?: boolean | null }[],
): UtenProsjektArt {
  const utenProsjekt = rader.filter((r) => r.projectId === null);
  return utenProsjekt.length > 0 && utenProsjekt.every((r) => r.erReise === true) ? "reise" : "fravaer";
}

/**
 * RETUR 2 R4 (testfunn 6): raden som avvises, er en reise uten prosjekt, men sedelen har også fravær
 * uten prosjekt — da gjelder fravær-regelen (T1), og meldingen sier at raden er en reise.
 */
function reiseMedFravaerAttesteringsFeil(): TRPCError {
  return nokkelFeil(
    "FORBIDDEN",
    "Raden er en reise uten prosjekt. Sedelen har også fravær, så reisen attesteres av lønnsansvarlig",
    "timer.attestering.reiseUtenProsjektMedFravaer",
  );
}

/** Feilteksten når rad uten prosjekt ikke kan attesteres — «Uten prosjekt» for en reise, aldri «Fravær». */
function utenProsjektAttesteringsFeil(art: UtenProsjektArt): string {
  return art === "reise"
    ? "Reise uten prosjekt attesteres av den som attesterer sedelen, eller lønnsansvarlig"
    : "Fravær uten prosjekt attesteres av lønnsansvarlig";
}

/**
 * Kaster FORBIDDEN med mindre brukeren kan attestere hver (sedel-firma, prosjekt).
 * Rad uten prosjekt (fravær, § 11.2) avgjøres av `kanAttestereFravaer` med
 * `prosjekterPaaSedel` (kalleren oppgir dem; mangler de, gjelder bare firma-admin).
 */
async function krevAttesteringsrett(
  userId: string,
  rader: {
    organizationId: string;
    projectId: string | null;
    prosjekterPaaSedel?: readonly string[];
    /** V4: raden er et tillegg uten prosjekt (ikke fravær) — se `kanAttestereFravaer`. */
    tilleggUtenProsjekt?: boolean;
    /** Dagskort-modus punkt 4: `true` = reise uten prosjekt (regel (b)); mangler → fravær (F1). */
    erReise?: boolean | null;
    /** RETUR 2 R4: raden ER en reise, men sedelens fravær gir F1 (`erReise` false) — bare meldingen. */
    radErReise?: boolean;
  }[],
): Promise<void> {
  const prosjektIder = Array.from(
    new Set(rader.flatMap((r) => (r.projectId ? [r.projectId] : []))),
  );
  const firmaPerProsjekt = new Map(
    await Promise.all(
      prosjektIder.map(async (pid) => [pid, await attesteringsFirmaer(userId, pid)] as const),
    ),
  );
  const fravaerSjekket = new Map<string, boolean>();
  for (const r of rader) {
    if (r.projectId === null) {
      const art: UtenProsjektRettArt = r.tilleggUtenProsjekt
        ? "tillegg"
        : r.erReise === true
          ? "reise"
          : "fravaer";
      const nokkel = `${r.organizationId}|${art}|${(r.prosjekterPaaSedel ?? []).join(",")}`;
      let ok = fravaerSjekket.get(nokkel);
      if (ok === undefined) {
        ok = await kanAttestereFravaer(userId, r.organizationId, r.prosjekterPaaSedel ?? [], art);
        fravaerSjekket.set(nokkel, ok);
      }
      if (!ok) {
        if (art === "fravaer" && r.radErReise) throw reiseMedFravaerAttesteringsFeil();
        throw new TRPCError({
          code: "FORBIDDEN",
          message:
            art === "tillegg"
              ? "Tillegg uten prosjekt attesteres av den som attesterer dagsseddelen, eller av firmaadministrator"
              : utenProsjektAttesteringsFeil(art),
        });
      }
      continue;
    }
    const firmaer = firmaPerProsjekt.get(r.projectId);
    if (firmaer === null) continue;
    if (!firmaer?.includes(r.organizationId)) {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: "Timer attesteres av firmaet den ansatte jobber for",
      });
    }
  }
}

/**
 * Radene `krevAttesteringsrett` skal sjekke for én hel sedel: ett innslag pr. prosjekt, og for
 * `null` ett for fravær (timer/maskin uten prosjekt) og ett for tillegg uten prosjekt (V4).
 */
function attesteringsRaderForSedel(
  organizationId: string,
  rader: { timer: { projectId: string | null }[]; tillegg: { projectId: string | null }[]; maskin: { projectId: string | null }[] },
  prosjekterPaaSedel: readonly string[],
  /** Dagskort-modus punkt 4: sedelens rader uten prosjekt er bare reiser → regel (b), ellers F1. */
  reiseUtenProsjekt = false,
) {
  const medProsjekt = Array.from(
    new Set(
      [...rader.timer, ...rader.tillegg, ...rader.maskin].flatMap((r) => (r.projectId ? [r.projectId] : [])),
    ),
  );
  const fravaer = [...rader.timer, ...rader.maskin].some((r) => r.projectId === null);
  const tillegg = rader.tillegg.some((r) => r.projectId === null);
  return [
    ...medProsjekt.map((projectId) => ({ organizationId, projectId: projectId as string | null, prosjekterPaaSedel })),
    ...(fravaer ? [{ organizationId, projectId: null, prosjekterPaaSedel, erReise: reiseUtenProsjekt }] : []),
    ...(tillegg ? [{ organizationId, projectId: null, prosjekterPaaSedel, tilleggUtenProsjekt: true }] : []),
  ];
}

/** Som `krevAttesteringsrett`, men slår opp sedlenes firma (og F1-grunnlaget) fra `sheetId`. */
async function krevAttesteringsrettForRader(
  prismaTimer: PrismaClientTimer,
  userId: string,
  rader: { sheetId: string; projectId: string | null; tilleggUtenProsjekt?: boolean; erReise?: boolean | null }[],
): Promise<void> {
  const sedler = await prismaTimer.dailySheet.findMany({
    where: { id: { in: Array.from(new Set(rader.map((r) => r.sheetId))) } },
    select: { id: true, organizationId: true },
  });
  const orgPerSedel = new Map(sedler.map((s) => [s.id, s.organizationId]));
  const sedlerUtenProsjekt = Array.from(new Set(rader.filter((r) => r.projectId === null).map((r) => r.sheetId)));
  const prosjekter = await prosjekterPaaSedler(prismaTimer, sedlerUtenProsjekt);
  // RETUR 1 T1: F1 gjelder hele sedelen. Regelen for radene uten prosjekt leses fra ALLE sedelens
  // rader uten prosjekt (som `hentForAttestering` og sedel-veiene) — én fraværsrad gir F1 også for
  // en reise uten prosjekt på samme sedel.
  const utenProsjektRader =
    sedlerUtenProsjekt.length > 0
      ? await prismaTimer.sheetTimer.findMany({
          where: { sheetId: { in: sedlerUtenProsjekt }, projectId: null, attestertStatus: { not: "erstattet" } },
          select: { sheetId: true, projectId: true, erReise: true },
        })
      : [];
  const artPerSedel = new Map(
    sedlerUtenProsjekt.map((sid) => [sid, utenProsjektArtForRader(utenProsjektRader.filter((r) => r.sheetId === sid))]),
  );
  await krevAttesteringsrett(
    userId,
    rader.map((r) => ({
      organizationId: orgPerSedel.get(r.sheetId) ?? "",
      projectId: r.projectId,
      prosjekterPaaSedel: prosjekter.get(r.sheetId) ?? [],
      tilleggUtenProsjekt: r.tilleggUtenProsjekt,
      erReise: r.projectId === null ? r.erReise === true && artPerSedel.get(r.sheetId) === "reise" : r.erReise,
      radErReise: r.projectId === null && r.erReise === true,
    })),
  );
}

/**
 * B10 (web-timeføring w5, Kenneth 2026-11-17): retting, deling og «rediger hele sedelen» ved
 * attestering krever ATTESTERINGSRETT på radene som røres — ikke lenger firmaadministrator.
 * Firmaadministrator og sitedoc_admin har attesteringsrett fra før (`attesteringsFirmaer`),
 * så de mister ingenting. Firmagrensen (sedelens firma) og prosjektgrensen (aktivt
 * prosjektmedlem med `kanAttestere`/admin) sjekkes her på serveren. Fravær uten prosjekt følger
 * F1-regelen (`kanAttestereFravaer`). Firmavalget «rediger ved attestering» sjekkes av kalleren.
 */
async function krevRettingVedAttestering(
  prismaTimer: PrismaTimerKlient,
  userId: string,
  sheet: { id: string; organizationId: string },
  prosjektIder: readonly (string | null)[],
  /**
   * V4: hva `null` i `prosjektIder` står for. Utelatt = fravær (som før). `tillegg` = et tillegg
   * uten prosjekt; `fravaer: false` når bare tillegg står uten prosjekt.
   */
  utenProsjekt?: { fravaer?: boolean; tillegg?: boolean },
): Promise<void> {
  const unike = Array.from(new Set(prosjektIder));
  const fravaerGrunnlag = unike.includes(null)
    ? ((await prosjekterPaaSedler(prismaTimer, [sheet.id])).get(sheet.id) ?? [])
    : [];
  const fravaer = utenProsjekt?.fravaer ?? !utenProsjekt?.tillegg;
  await krevAttesteringsrett(
    userId,
    unike.flatMap((projectId) => {
      const rad = { organizationId: sheet.organizationId, projectId, prosjekterPaaSedel: fravaerGrunnlag };
      if (projectId !== null) return [rad];
      return [
        ...(fravaer ? [rad] : []),
        ...(utenProsjekt?.tillegg ? [{ ...rad, tilleggUtenProsjekt: true }] : []),
      ];
    }),
  );
}

/** w7 (B15): feilteksten når en attestant prøver å attestere/rette egne timer. */
export const EGNE_TIMER_FEILTEKST = "Egne timer attesteres av en annen. Rett dem i Mine timer.";

/**
 * w7 (web-timeforing-plan.md § 8.3 B15/B16 A/B20 A, § 8.5): hvilke av sedlene som er brukerens
 * EGNE og sperret for attestering — eieren (`userId`) er den innloggede, og SEDELENS firma har
 * «Attestant kan attestere egne timer» = Nei (`tillattSelvAttestering`). Manglende innstillingsrad
 * leses som Nei. Gjelder alle roller, også firmaadministrator og sitedoc_admin: regelen handler om
 * eierskap, ikke rett. Brukes både av vakten (`krevIkkeEgenSedel`) og av listenes `egneTimer`-flagg.
 */
export async function egneSperredeSedler(
  sedler: readonly { id: string; userId: string; organizationId: string }[],
  userId: string,
): Promise<Set<string>> {
  const egne = sedler.filter((s) => s.userId === userId);
  if (egne.length === 0) return new Set();
  const orgIder = Array.from(new Set(egne.map((s) => s.organizationId)));
  const tillatt = await prisma.organizationSetting.findMany({
    where: { organizationId: { in: orgIder }, tillattSelvAttestering: true },
    select: { organizationId: true },
  });
  const tillattOrg = new Set(tillatt.map((t) => t.organizationId));
  return new Set(egne.filter((s) => !tillattOrg.has(s.organizationId)).map((s) => s.id));
}

/**
 * w7 (B15): kaster FORBIDDEN hvis én av sedlene er den innloggedes egen og firmaet sier Nei.
 * Kalles i alle prosedyrene som attesterer, returnerer, gjenåpner, retter eller deler, rett
 * etter attesteringsvakten, med sedelen kalleren alt har lastet (eier + firma). Eierens egne
 * handlinger i Mine timer (`gjenaapneDagsseddel`, `splittRadEier`, `syncBatch`) og lesing
 * (`hentForAttestering`) sperres ikke.
 */
async function krevIkkeEgenSedel(
  userId: string,
  sedler: readonly { id: string; userId: string; organizationId: string }[],
): Promise<void> {
  if ((await egneSperredeSedler(sedler, userId)).size > 0) {
    throw new TRPCError({ code: "FORBIDDEN", message: EGNE_TIMER_FEILTEKST });
  }
}

/** Som `krevIkkeEgenSedel`, men slår opp eier og firma fra sedel-id-ene (rad-baserte prosedyrer). */
async function krevIkkeEgenSedelPaaId(
  prismaTimer: PrismaTimerKlient,
  userId: string,
  sheetIder: readonly string[],
): Promise<void> {
  const sedler = await prismaTimer.dailySheet.findMany({
    where: { id: { in: Array.from(new Set(sheetIder)) } },
    select: { id: true, userId: true, organizationId: true },
  });
  await krevIkkeEgenSedel(userId, sedler);
}

/**
 * R33-L del B (Kenneth 2026-12-03: «det er ikke lov å sende en enkeltlinje … Kun hele dager kan
 * sendes i retur», «Hvem kan returnere hele dagen: a», «Attesterte linjer ved retur -> åpne alle
 * linjer slik at arbeideren kan rette opp et dagskort som er feil»): den ene returveien.
 * - Dagen må være `sent` og ha minst én ventende linje.
 * - Rett (svar a): attestanten må ha attesteringsrett på MINST ÉN ventende linje — prosjektlederen
 *   returnerer da hele dagen, også linjene på andre prosjekter. Firmagrensen holdes av
 *   `krevAttesteringsrett`.
 * - Alle attesterte linjer åpnes (`pending`, attestant og tidspunkt nullstilles). Sporet står:
 *   hver åpnet linje får en historikkpost (`hendelse: gjenaapnet`, `aarsak: retur`) med
 *   attestant og tidspunkt i snapshotet, og dagen får en Activity `returner_dag`.
 * - Ventende linjer står `pending`; dagen får `returned` og lederens kommentar.
 */
async function returnerHeleDagen(ctx: InnloggetCtx, sheetId: string, kommentar: string) {
  const pt = ctx.prismaTimer;
  const sheet = await pt.dailySheet.findUnique({
    where: { id: sheetId },
    select: { id: true, userId: true, organizationId: true, status: true },
  });
  if (!sheet) throw new TRPCError({ code: "NOT_FOUND" });
  if (sheet.status !== "sent") {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: `Kun innsendte dagssedler kan returneres (status: ${sheet.status})`,
    });
  }
  const iDagen = { sheetId, attestertStatus: { not: "erstattet" } };
  const [timer, tillegg, maskin] = await Promise.all([
    pt.sheetTimer.findMany({ where: iDagen }),
    pt.sheetTillegg.findMany({ where: iDagen }),
    pt.sheetMachine.findMany({ where: iDagen }),
  ]);
  const venter = (r: { attestertStatus: string | null }) => r.attestertStatus === "pending";
  const ventende = [
    ...timer.filter(venter).map((r) => ({ sheetId, projectId: r.projectId, erReise: r.erReise })),
    ...tillegg.filter(venter).map((r) => ({ sheetId, projectId: r.projectId, tilleggUtenProsjekt: r.projectId === null })),
    ...maskin.filter(venter).map((r) => ({ sheetId, projectId: r.projectId })),
  ];
  if (ventende.length === 0) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Dagen har ingen linjer som venter på attestering" });
  }
  // Svar a: rett på minst én ventende linje holder.
  let nektet: unknown = null;
  let harRett = false;
  for (const rad of ventende) {
    try {
      await krevAttesteringsrettForRader(pt, ctx.userId, [rad]);
      harRett = true;
      break;
    } catch (e) {
      if (!(e instanceof TRPCError) || e.code !== "FORBIDDEN") throw e;
      nektet = e;
    }
  }
  if (!harRett) throw nektet;
  await krevIkkeEgenSedel(ctx.userId, [sheet]);

  const attestert = (r: { attestertStatus: string | null }) => r.attestertStatus === "attestert";
  const aapnes = { timer: timer.filter(attestert), tillegg: tillegg.filter(attestert), maskin: maskin.filter(attestert) };
  const naa = new Date();
  const spor = (radType: "timer" | "tillegg" | "maskin", rad: { id: string; sheetId: string; parentRadId: string | null }) => {
    const post = byggHistorikkPost(radType, rad, ctx.userId, naa);
    return { ...post, snapshot: { ...(post.snapshot as Prisma.JsonObject), hendelse: HISTORIKK_HENDELSE_GJENAAPNET, aarsak: "retur" } };
  };
  const ider = (l: { id: string }[]) => ({ id: { in: l.map((r) => r.id) } });
  const tilbake = { attestertStatus: "pending", attestertAvUserId: null, attestertVed: null };
  await pt.$transaction(async (tx) => {
    const poster = [
      ...aapnes.timer.map((r) => spor("timer", r)),
      ...aapnes.tillegg.map((r) => spor("tillegg", r)),
      ...aapnes.maskin.map((r) => spor("maskin", r)),
    ];
    if (poster.length > 0) await tx.sheetRadHistorikk.createMany({ data: poster });
    await tx.sheetTimer.updateMany({ where: ider(aapnes.timer), data: tilbake });
    await tx.sheetTillegg.updateMany({ where: ider(aapnes.tillegg), data: tilbake });
    await tx.sheetMachine.updateMany({ where: ider(aapnes.maskin), data: tilbake });
    await tx.dailySheet.update({
      where: { id: sheetId },
      data: { status: "returned", lederKommentar: kommentar.trim(), attestertAvUserId: null, attestertVed: null },
    });
  });
  await prisma.activity.create({
    data: {
      actorUserId: ctx.userId,
      organizationId: sheet.organizationId,
      targetType: "DailySheet",
      targetId: sheetId,
      action: "returner_dag",
      payload: {
        sedelEier: sheet.userId,
        aapnedeTimerIder: aapnes.timer.map((r) => r.id),
        aapnedeTilleggIder: aapnes.tillegg.map((r) => r.id),
        aapnedeMaskinIder: aapnes.maskin.map((r) => r.id),
      },
    },
  });
  return pt.dailySheet.findUniqueOrThrow({ where: { id: sheetId } });
}

/**
 * R33-L del A (Kenneth 2026-12-03: «hvis en attestant har sendt en dag tilbake til arbeideren. da
 * er timeraden kun tilgjengelig for arbeideren for redigering på web og telefon»): attestantens
 * linjehandlinger (`attesterRader`, `returnerRader`, `gjenaapneRader`) virker bare på en dag som
 * ligger hos attestanten. `attester`/`returner` og rettingene (`utforRedigerSedelRader`,
 * `krevDelJobbTilgang`, `splittRad`, `flyttTimerRadEco`) krever `sent` fra før.
 */
async function krevDagHosAttestant(
  prismaTimer: PrismaTimerKlient,
  sheetIder: readonly string[],
  tillatt: readonly string[],
): Promise<void> {
  const sedler = await prismaTimer.dailySheet.findMany({
    where: { id: { in: Array.from(new Set(sheetIder)) } },
    select: { status: true },
  });
  if (sedler.some((s) => !tillatt.includes(s.status))) {
    throw nokkelFeil(
      "PRECONDITION_FAILED",
      "Dagen er sendt tilbake til arbeideren. Den kan ikke attesteres før arbeideren har sendt den på nytt.",
      "timer.feil.dagHosArbeider",
    );
  }
}

/**
 * «Del opp» for arbeideren (Kenneth 2026-11-30: «Personlig liker bedre oppdelingen i attestering
 * vininduet»): porten til `delJobb`, `flyttLinjeTilKort` og `angreDelJobb`. Eieren deler eget
 * utkast eller returnerte dag uten attesteringskrav (som `splittRadEier`); alle andre — også en
 * leder på egen innsendt sedel — møter attesteringens fire krav uendret. `eier` sier hvilken vei:
 * for eieren venter også en returnert linje (`venterFor`), og sedelen berøres for synk.
 */
async function krevDelJobbTilgang(
  ctx: { prisma: Context["prisma"]; prismaTimer: PrismaTimerKlient; userId: string },
  sheet: { id: string; userId: string; organizationId: string; status: string },
  projectId: string,
  feiltekstStatus: string,
): Promise<{ eier: boolean }> {
  if (sheet.userId === ctx.userId && erRedigerbar(sheet.status)) return { eier: true };
  await krevRettingVedAttestering(ctx.prismaTimer, ctx.userId, sheet, [projectId]);
  await krevIkkeEgenSedel(ctx.userId, [sheet]);
  const setting = await ctx.prisma.organizationSetting.findUnique({
    where: { organizationId: sheet.organizationId },
    select: { tillattRedigerVedAttestering: true },
  });
  if (!setting?.tillattRedigerVedAttestering) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "Rediger ved attestering er ikke tillatt for dette firmaet. Slå på i innstillinger.",
    });
  }
  if (sheet.status !== "sent") {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: `${feiltekstStatus} (status: ${sheet.status})` });
  }
  return { eier: false };
}

/**
 * Runde 22 (c2b) (Kenneth steg 9: «mangler å kunne legge til varer, tillegg, utlegg og reise»):
 * porten for en NY linje. Eieren — og admin på en annens åpne sedel — går som før
 * (`hentEgenDagsseddel` + åpen sedel). Er sedelen en annens og sendt, legger attestanten til under
 * de samme fire kravene som flytting i attesteringen (`krevDelJobbTilgang`); linja skrives da
 * ventende. Linje uten prosjekt kan bare eieren legge til.
 */
export async function sedelForNyLinje(
  ctx: { prisma: Context["prisma"]; prismaTimer: PrismaTimerKlient; userId: string },
  sheetId: string,
  projectId: string | null | undefined,
): Promise<{ sheet: Awaited<ReturnType<typeof hentEgenDagsseddel>>; attestant: boolean }> {
  const pt = ctx.prismaTimer as typeof import("@sitedoc/db-timer").prismaTimer;
  const funnet =
    (await pt.dailySheet.findUnique({ where: { id: sheetId } })) ??
    (await pt.dailySheet.findUnique({ where: { clientUuid: sheetId } }));
  if (funnet && projectId && funnet.userId !== ctx.userId && !erRedigerbar(funnet.status)) {
    await krevDelJobbTilgang(ctx, funnet, projectId, "Linjer kan bare legges til mens dagen venter på attestering");
    return { sheet: funnet, attestant: true };
  }
  const sheet = await hentEgenDagsseddel(ctx.prismaTimer, ctx.userId, sheetId);
  if (!erRedigerbar(sheet.status)) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: `Dagsseddel er låst (status: ${sheet.status})` });
  }
  return { sheet, attestant: false };
}

/** Attestantens vei for vare (`vareforbruk.opprett`): de samme fire kravene som `sedelForNyLinje`. */
export async function krevAttestantNyLinje(
  ctx: { prisma: Context["prisma"]; prismaTimer: PrismaTimerKlient; userId: string },
  sheet: { id: string; userId: string; organizationId: string; status: string },
  projectId: string,
): Promise<void> {
  await krevDelJobbTilgang(ctx, sheet, projectId, "Linjer kan bare legges til mens dagen venter på attestering");
}

export type LagtTilType = "tillegg" | "utlegg" | "vare" | "maskin" | "reise";

/** (c2b): merkene for linjene som faktisk leveres (radId i en av listene). */
function lagtTilFor(
  merker: Record<string, { avNavn: string | null; ved: string }> | undefined,
  lister: readonly (readonly { id: string }[])[],
): Record<string, { avNavn: string | null; ved: string }> {
  if (!merker) return {};
  const ider = new Set(lister.flatMap((l) => l.map((r) => r.id)));
  return Object.fromEntries(Object.entries(merker).filter(([n]) => ider.has(n.slice(n.indexOf(":") + 1))));
}

/**
 * (c2b) Merket «Lagt til av {navn} {tid}» (Kenneth 01.12, svar på (c2b)): en linje en annen enn
 * eieren legger til på sedelen, får en aktivitetspost som `hentLagtTil` leser. Eierens egne
 * linjer får ingen. Ikke-blokkerende, som `loggFlytting`.
 */
export async function loggLinjeLagtTil(
  ctx: { userId: string },
  sheet: { id: string; organizationId: string; userId: string },
  projectId: string | null,
  radType: LagtTilType,
  radId: string,
): Promise<void> {
  if (sheet.userId === ctx.userId) return;
  try {
    await prisma.activity.create({
      data: {
        actorUserId: ctx.userId,
        organizationId: sheet.organizationId,
        projectId,
        targetType: "DailySheet",
        targetId: sheet.id,
        action: "linje_lagt_til",
        payload: { sedelEier: sheet.userId, radType, radId } as Prisma.InputJsonValue,
      },
    });
  } catch {
    // Ikke-blokkerende.
  }
}

/** Linja venter: attesteringen krever «pending»; eieren på returnert dag også «returnert». */
function venterFor(eier: boolean): (status: string | null) => boolean {
  return (status) => status === "pending" || (eier && status === "returnert");
}

/**
 * Underprosjektet en rad eller jobb flyttes til: finnes, samme firma og prosjekt, aktivt og
 * åpent for timer. `null` (Uten) er alltid gyldig. Felles for `flyttTimerRadEco` og `delJobb`.
 */
async function validerEcoForFlytt(
  ecoId: string | null,
  organizationId: string,
  projectId: string,
): Promise<void> {
  if (ecoId === null) return;
  const eco = await prisma.externalCostObject.findUnique({ where: { id: ecoId } });
  if (!eco || eco.slettetVed !== null) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Underprosjektet finnes ikke" });
  }
  if (eco.organizationId !== organizationId) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Underprosjektet tilhører ikke firmaet" });
  }
  if (eco.projectId !== projectId) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Underprosjektet tilhører ikke samme prosjekt" });
  }
  if (eco.status !== "aktiv" || !eco.timerregistreringApen) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "Underprosjektet er ikke åpent for timer-registrering",
    });
  }
}

/**
 * w5 (bilde 7, K3): underprosjekt for hele jobben. Alle rader på kortet — timer (ikke reise, heller ikke arbeidstid-reise),
 * maskin, tillegg, utlegg og varer — får det nye underprosjektet. Kortets id beholdes (samme
 * jobb, ny nøkkel for alle radene samtidig, så K2–K4 holder). Alle linjer må vente på
 * attestering; en attestert linje flyttes ikke stille. R1 b1 (Kenneth 2026-11-23): på arbeiderens
 * egen returnerte sedel regnes `returnert` som ventende (`linjeKanFlyttes`). Kalleren har sjekket
 * tilgang, status og underprosjektet.
 */
export async function flyttHeleJobben(
  ctx: InnloggetCtx,
  args: {
    sheet: { id: string; organizationId: string; status: string };
    /** R1 b1: arbeiderens egen sedel (`flyttJobbEco`). Leders flyt sender `false`. */
    egenSedel: boolean;
    rad: { id: string; sheetId: string; kortId: string | null; projectId: string | null; externalCostObjectId: string | null };
    ecoId: string | null;
  },
) {
  const { sheet, rad, ecoId } = args;
  const pt = ctx.prismaTimer;
  const kortId = rad.kortId;
  if (!kortId) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Raden står ikke på en jobb" });
  }
  const hvor = { sheetId: sheet.id, kortId, attestertStatus: { not: "erstattet" } };
  const [timer, tillegg, maskiner, utlegg, varer] = await Promise.all([
    // RETUR O12 tillegg: en reise ført som arbeidstid er ingen jobbrad; arbeideren valgte dens
    // underprosjekt selv i reisevinduet, så den følger ikke jobben (`JOBBRAD`, grunnregel 2).
    pt.sheetTimer.findMany({ where: { ...hvor, ...JOBBRAD }, select: { id: true, attestertStatus: true } }),
    pt.sheetTillegg.findMany({ where: hvor, select: { id: true, attestertStatus: true } }),
    pt.sheetMachine.findMany({ where: hvor, select: { id: true, attestertStatus: true } }),
    pt.sheetUtlegg.findMany({ where: { sheetId: sheet.id, kortId }, select: { id: true } }),
    ctx.prismaVarelager.vareforbruk.findMany({
      where: { dagsseddelId: sheet.id, kortId },
      select: { id: true, attestertSnapshot: true },
    }),
  ]);
  const flyttbar = { status: sheet.status, egenSedel: args.egenSedel };
  if (
    [...timer, ...tillegg, ...maskiner].some((r) => !linjeKanFlyttes(r.attestertStatus, flyttbar)) ||
    varer.some((v) => v.attestertSnapshot !== null)
  ) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "Bare jobber der alle linjene venter på attestering kan flyttes. Gjenåpne linjene først.",
    });
  }
  const ider = (l: { id: string }[]) => ({ id: { in: l.map((r) => r.id) } });
  const data = { externalCostObjectId: ecoId };
  // w9 (WM97): hele jobben flyttes samlet; vakten i samme transaksjon (kort-id står).
  await pt.$transaction(async (tx) => {
    const maskinFoer = await lesMaskinJobbTilstand(tx, ctx.prismaMaskin, sheet.id);
    await tx.sheetTimer.updateMany({ where: ider(timer), data });
    await tx.sheetTillegg.updateMany({ where: ider(tillegg), data });
    await tx.sheetMachine.updateMany({ where: ider(maskiner), data });
    await tx.sheetUtlegg.updateMany({ where: ider(utlegg), data });
    await touchSedel(tx, sheet.id);
    await sikreKortId(tx, sheet.id);
    await krevIngenNyeMaskinBrudd(tx, ctx.prismaMaskin, sheet.id, maskinFoer);
  });
  if (varer.length > 0) {
    await ctx.prismaVarelager.vareforbruk.updateMany({ where: ider(varer), data });
  }
  await sikreKortId(pt, sheet.id);
  try {
    await prisma.activity.create({
      data: {
        actorUserId: ctx.userId,
        organizationId: sheet.organizationId,
        projectId: rad.projectId,
        targetType: "DailySheet",
        targetId: sheet.id,
        action: "jobb.eco-flyttet",
        payload: {
          kortId,
          fraEcoId: rad.externalCostObjectId,
          tilEcoId: ecoId,
          antall: {
            timer: timer.length,
            tillegg: tillegg.length,
            maskin: maskiner.length,
            utlegg: utlegg.length,
            vare: varer.length,
          },
        },
      },
    });
  } catch {
    // Ikke-blokkerende — flyttingen er allerede lagret.
  }
  return { kortId, antall: timer.length + tillegg.length + maskiner.length + utlegg.length + varer.length };
}

/** O8 D (§ 8.22): feiltekstene når en jobb ikke kan flyttes til et annet prosjekt. */
export const FLYTT_JOBB_FEIL = {
  utleggOrdning: "Utlegget føres annerledes på dette prosjektet. Fjern det først.",
  ikkeVentende: "Bare jobber der alle linjene venter på attestering kan flyttes. Gjenåpne linjene først.",
  // O12 pkt 18: jobben har en reise — klienten må si om den flyttes med ny tid eller slettes.
  reiseValgMangler: "Jobben har en reise. Velg om reisen flyttes med ny tid eller slettes.",
  reiseOverlapp: "Reisens nye tid overlapper en annen rad på dagsseddelen.",
} as const;

/** O12 pkt 18: arbeiderens valg for reisen i en jobb som flyttes. */
export const flyttJobbReiseSchema = z.object({
  valg: z.enum(["flytt", "slett"]),
  // Ny start–slutt pr. reiserad (fra ny kjøretid). Utelatt rad = gamle tider (mangler kjøretid).
  tider: z
    .array(
      z.object({
        id: z.string().uuid(),
        fraTid: z.string().regex(/^\d{2}:\d{2}$/),
        tilTid: z.string().regex(/^\d{2}:\d{2}$/),
        kjoretidMin: z.number().int().min(0).nullable().optional(),
      }),
    )
    .optional(),
});
export type FlyttJobbReiseValg = z.infer<typeof flyttJobbReiseSchema>;

/**
 * O8 D punkt 4: et utlegg følger jobben bare når ordningen på det nye prosjektet er den samme
 * som utlegget ble ført med (`ordningVedFoering`). Ellers avvises hele flyttingen.
 */
async function krevLikUtleggOrdning(
  ctx: InnloggetCtx,
  utlegg: readonly { expenseCategoryId: string; ordningVedFoering: string }[],
  args: { organizationId: string; projectId: string },
) {
  if (utlegg.length === 0) return;
  const kategoriIder = [...new Set(utlegg.map((u) => u.expenseCategoryId))];
  const [kategorier, overstyringer] = await Promise.all([
    ctx.prismaTimer.expenseCategory.findMany({
      where: { id: { in: kategoriIder }, organizationId: args.organizationId },
      select: { id: true, ordning: true },
    }),
    ctx.prismaTimer.prosjektOrdningOverstyring.findMany({
      where: { prosjektId: args.projectId, expenseCategoryId: { in: kategoriIder } },
      select: { expenseCategoryId: true, ordning: true },
    }),
  ]);
  for (const u of utlegg) {
    const kategori = kategorier.find((k) => k.id === u.expenseCategoryId);
    const overstyring = overstyringer.find((o) => o.expenseCategoryId === u.expenseCategoryId);
    const ordning = utledOrdning({
      firmaDefault: kategori && erGyldigOrdning(kategori.ordning) ? kategori.ordning : "utlegg",
      prosjektOverstyring: overstyring && erGyldigOrdning(overstyring.ordning) ? overstyring.ordning : null,
    });
    if (ordning !== u.ordningVedFoering) {
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: FLYTT_JOBB_FEIL.utleggOrdning });
    }
  }
}

/**
 * O8 D (§ 8.22, Kenneth 2026-11-22): arbeideren endrer prosjekt og byggeplass på et lagret jobbkort.
 * Timer (ikke reise), maskin, tillegg, utlegg og varer får nytt prosjekt og ny byggeplass. Nytt
 * prosjekt → underprosjekt «Uten» (punkt 1); samme prosjekt → underprosjektet står.
 *
 * - Reisen flyttes ikke (punkt 2): prosjekt, byggeplass og underprosjekt står. Den mister jobbens
 *   kort-id, og `sikreKortId` legger den etter sine egne felt (`velgReiseKort`: en annen jobb på
 *   samme sted, ellers eget kort). Med kort-id-en ville den stått i jobben på det nye prosjektet,
 *   og K2 (reise = kortets prosjekt) ville vært brutt.
 * - Jobben får ny kort-id. Den gamle kan være utledet av gammel nøkkel (`utledKortId`); beholdt,
 *   ville en senere rad på gammelt sted uten kort-id fått samme id (regel 3) og havnet i jobben.
 * - Alle linjene må vente på attestering, også reisen. Varer følger jobben også til et prosjekt
 *   uten varelager (punkt 3, Kenneth 2026-11-22: «I dag kan vi flytte fritt»). Utlegg krever lik
 *   ordning (punkt 4, `krevLikUtleggOrdning`).
 *
 * Kalleren har sjekket sedelen (egen, redigerbar), firma og byggeplass.
 */
/**
 * O14 pkt 1 (R1): `arbeidReiseRetning` etter en skriving i `oppdaterTimerRad`. Reise (`erReise`)
 * har aldri merket. Arbeid: oppgitt verdi vinner; en reisetid-reise som blir arbeidstid får
 * retningen fra `reiseRetning`; ellers står radens merke.
 */
export function arbeidReiseRetningEtter(
  rad: { erReise: boolean; reiseRetning: string | null; arbeidReiseRetning: string | null },
  postErReise: boolean,
  oppgitt: "ut" | "retur" | null | undefined,
): string | null {
  if (postErReise) return null;
  if (oppgitt !== undefined) return oppgitt;
  if (rad.erReise) return rad.reiseRetning === "retur" ? "retur" : "ut";
  return rad.arbeidReiseRetning;
}

/**
 * Funn 5 (Kenneth 2026-12-07; ORDRE «RETT HULLENE» pkt 5): `syncBatch` skriver telefonens timerrader
 * på nytt (deleteMany + createMany). Telefonen bærer ikke `arbeidReiseRetning`, så et reisemerke web
 * satte på en arbeidstid-reise ble null ved neste push. Utelatt felt = bevar serverens verdi, etter
 * samme regel som `oppdaterTimerRad` (`arbeidReiseRetningEtter`). Ny rad (intet lagret) → null.
 *
 * Reise under terskel (Kenneth 2026-12-08: «Telefonen får et nytt felt lokalt»): ny app sender
 * feltet. Sendt «ut»/«retur» vinner; reise har aldri merket. Sendt `null` og utelatt (eldre app)
 * → regelen over: rader hentet før OTA har tom lokal kolonne, og `null` fra dem skal ikke ta bort
 * merket web satte (RETUR V1, Kontrollør 2026-12-08). Telefonen har ingen sti som fjerner et merke
 * på en arbeidsrad — bytte til reisetid gir `erReise:true`, som nuller merket her.
 */
export function arbeidReiseRetningVedSync(
  lagret: { erReise: boolean; reiseRetning: string | null; arbeidReiseRetning: string | null } | undefined,
  postErReise: boolean,
  sendt?: "ut" | "retur" | null,
  postReiseRetning?: string | null,
): string | null {
  if (sendt != null) return postErReise ? null : sendt;
  if (lagret) return arbeidReiseRetningEtter(lagret, postErReise, undefined);
  // RETUR 2 steg 2 (simulator 2026-12-08): ny rad som er arbeid, men kommer med reisens retning — en
  // reise byttet til Arbeidstid — får merket fra retningen (samme regel som `arbeidReiseRetningEtter`).
  if (!postErReise && (postReiseRetning === "ut" || postReiseRetning === "retur")) return postReiseRetning;
  return null;
}

/**
 * O14 pkt 5 (R4): kortets jobblinjer for `lagreJobbTid` — `JOBBRAD` i JS (ikke reise, ikke
 * arbeidstid-reise) og ikke fravær uten prosjekt. Rekkefølgen er radenes.
 */
export function jobbLinjerIKort<
  R extends { kortId: string | null; erReise: boolean; arbeidReiseRetning: string | null; utenProsjekt: boolean },
>(rader: readonly R[], kortId: string): R[] {
  return rader.filter(
    (r) => r.kortId === kortId && !r.erReise && r.arbeidReiseRetning == null && !r.utenProsjekt,
  );
}

async function flyttJobbTilSted(
  ctx: InnloggetCtx,
  args: {
    /** Arbeiderens egen sedel (`flyttJobb`). R1 b1: `returnert` flyttes når sedelen er `returned`. */
    sheet: { id: string; organizationId: string; status: string };
    /** false = attestanten (leveranse (b) valg 1): bare «pending» flyttes, aldri «returnert». */
    egenSedel: boolean;
    kortId: string;
    fra: { projectId: string; byggeplassId: string | null; externalCostObjectId: string | null };
    til: { projectId: string; byggeplassId: string | null };
    /** O12 pkt 18: påkrevd når jobben har en reise. */
    reise?: FlyttJobbReiseValg;
  },
) {
  const { sheet, kortId, fra, til } = args;
  const pt = ctx.prismaTimer;
  const nyttProsjekt = til.projectId !== fra.projectId;
  const ecoId = nyttProsjekt ? null : fra.externalCostObjectId;
  const hvor = { sheetId: sheet.id, kortId, attestertStatus: { not: "erstattet" } };
  const [timer, reise, tillegg, maskiner, utlegg, varer] = await Promise.all([
    // O12 pkt 16/18: en reise ført som arbeidstid (merket) er reise her, ikke arbeid. Umerkede
    // arbeidstid-reiser fra før O12 er arbeid og følger stille med (R7, bevisst).
    pt.sheetTimer.findMany({
      where: { ...hvor, ...JOBBRAD },
      select: { id: true, attestertStatus: true },
    }),
    pt.sheetTimer.findMany({
      where: { ...hvor, OR: [{ erReise: true }, { arbeidReiseRetning: { not: null } }] },
      select: { id: true, attestertStatus: true, erReise: true, fraTid: true, tilTid: true },
    }),
    pt.sheetTillegg.findMany({ where: hvor, select: { id: true, attestertStatus: true } }),
    pt.sheetMachine.findMany({ where: hvor, select: { id: true, attestertStatus: true } }),
    pt.sheetUtlegg.findMany({
      where: { sheetId: sheet.id, kortId },
      select: { id: true, expenseCategoryId: true, ordningVedFoering: true },
    }),
    ctx.prismaVarelager.vareforbruk.findMany({
      where: { dagsseddelId: sheet.id, kortId },
      select: { id: true, attestertSnapshot: true },
    }),
  ]);
  const flyttbar = { status: sheet.status, egenSedel: args.egenSedel };
  if (
    [...timer, ...reise, ...tillegg, ...maskiner].some((r) => !linjeKanFlyttes(r.attestertStatus, flyttbar)) ||
    varer.some((v) => v.attestertSnapshot !== null)
  ) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: FLYTT_JOBB_FEIL.ikkeVentende });
  }
  // O12 pkt 18: ingenting endres før arbeideren har valgt hva som skjer med reisen.
  if (reise.length > 0 && !args.reise) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: FLYTT_JOBB_FEIL.reiseValgMangler });
  }
  const reiseValg = reise.length > 0 ? args.reise! : null;
  const nyeTider = new Map((reiseValg?.tider ?? []).map((t) => [t.id, t]));
  if (reiseValg?.valg === "flytt" && nyeTider.size > 0) {
    // Den nye tiden må ikke overlappe sedelens øvrige rader (som `tilfoyTimerRad`).
    const reiseIdSett = new Set(reise.map((r) => r.id));
    const ovrige = await pt.sheetTimer.findMany({
      where: { sheetId: sheet.id, attestertStatus: { not: "erstattet" } },
      select: { id: true, fraTid: true, tilTid: true },
    });
    const etter = reise.map((r) => {
      const n = nyeTider.get(r.id);
      return { fraTid: n?.fraTid ?? r.fraTid, tilTid: n?.tilTid ?? r.tilTid };
    });
    if (
      finnOverlappMotServer(
        ovrige.filter((o) => !reiseIdSett.has(o.id)),
        etter,
      ) ||
      finnTidsromKonflikt(etter) != null
    ) {
      throw new TRPCError({ code: "BAD_REQUEST", message: FLYTT_JOBB_FEIL.reiseOverlapp });
    }
  }
  // GATE O3 vilkår 5 (Kenneth 2026-12-06 «kost -> ingen timerad -> skal ikke være lov»): reisen som
  // slettes, tar ikke koblingen fra et tillegg stille — «Flytt tillegget først». Attestantens
  // «Flytt jobb» gjelder også i dagskort-firma.
  if (reiseValg?.valg === "slett") {
    await krevIngenTilleggPaaTimerad(pt, sheet.organizationId, sheet.id, reise.map((r) => r.id));
  }
  if (nyttProsjekt) {
    await krevLikUtleggOrdning(ctx, utlegg, { organizationId: sheet.organizationId, projectId: til.projectId });
  }
  const nyKortId = randomUUID();
  const ider = (l: { id: string }[]) => ({ id: { in: l.map((r) => r.id) } });
  const data = { projectId: til.projectId, byggeplassId: til.byggeplassId, externalCostObjectId: ecoId, kortId: nyKortId };
  await pt.$transaction(async (tx) => {
    const maskinFoer = await lesMaskinJobbTilstand(tx, ctx.prismaMaskin, sheet.id);
    await tx.sheetTimer.updateMany({ where: ider(timer), data });
    // O12 pkt 18: reisen flyttes med jobben (ny tid der kjøretiden finnes) eller slettes —
    // aldri stille `kortId: null`.
    if (reiseValg?.valg === "slett") {
      // SL1: reisen som slettes på en returnert dag, til historikken først.
      if (sheet.status === "returned") {
        const rader = await tx.sheetTimer.findMany({ where: ider(reise) });
        await skrivSlettespor(tx, rader.map((rad) => ({ radType: "timer" as const, rad })), ctx.userId);
      }
      await nullTilleggUtleggKobling(tx, sheet.id, reise.map((r) => r.id));
      await tx.sheetTimer.deleteMany({ where: ider(reise) });
    } else if (reiseValg?.valg === "flytt") {
      await tx.sheetTimer.updateMany({ where: ider(reise), data });
      for (const r of reise) {
        const n = nyeTider.get(r.id);
        if (!n) continue;
        const fraMin = klokkeTilMin(n.fraTid);
        const tilMin = klokkeTilMin(n.tilTid);
        if (fraMin == null || tilMin == null) continue;
        await tx.sheetTimer.update({
          where: { id: r.id },
          data: {
            fraTid: n.fraTid,
            tilTid: n.tilTid,
            timer: (tilMin - fraMin) / 60,
            ...(r.erReise && n.kjoretidMin != null ? { reiseKjoretidMin: n.kjoretidMin } : {}),
          },
        });
      }
    }
    if (reise.length > 0) await synkroniserHodePause(tx, sheet.id);
    await tx.sheetTillegg.updateMany({ where: ider(tillegg), data });
    await tx.sheetMachine.updateMany({ where: ider(maskiner), data });
    await tx.sheetUtlegg.updateMany({ where: ider(utlegg), data });
    await touchSedel(tx, sheet.id);
    // Brudd i flyttede kort eller reisen ruller tilbake; eldre brudd ellers på sedelen stopper ikke.
    const { brudd } = await sikreKortId(tx, sheet.id);
    const reiseIder = new Set(reise.map((r) => r.id));
    if (brudd.some((b) => b.kortId === nyKortId || reiseIder.has(b.radId))) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "kortUlikeRader" });
    }
    await krevIngenNyeMaskinBrudd(tx, ctx.prismaMaskin, sheet.id, maskinFoer);
    // Varene i SAMME transaksjon (Kontrollør 138 vilkår 2): feiler steget, står hele jobben på
    // gammelt sted. Timer og varelager er to klienter mot samme database, så rå SQL på `tx`, som
    // `slettKortMedAlt`. Sist i transaksjonen: `sikreKortId` over retter vare-kort-id på egen
    // tilkobling (`sikreVareKortId`), og en radlås tatt før den ville gitt vranglås.
    // Runde 22 steg 6: id-ene er én array-parameter (`= ANY`), ikke `Prisma.join`. I Next dev kan
    // `Prisma` og `prismaTimer` være fra to kopier av den genererte klienten (hot reload), og da
    // sendes en nestet `Prisma.join` som jsonb (500 «text = jsonb»).
    if (varer.length > 0) {
      await tx.$executeRaw`UPDATE "varelager"."vareforbruk"
        SET "project_id" = ${til.projectId}, "byggeplass_id" = ${til.byggeplassId},
            "external_cost_object_id" = ${ecoId}, "kort_id" = ${nyKortId}, "updated_at" = now()
        WHERE "id" = ANY(${varer.map((v) => v.id)})`;
    }
  });
  await sikreKortId(pt, sheet.id);
  try {
    await prisma.activity.create({
      data: {
        actorUserId: ctx.userId,
        organizationId: sheet.organizationId,
        projectId: til.projectId,
        targetType: "DailySheet",
        targetId: sheet.id,
        action: "jobb.sted-flyttet",
        payload: {
          fraKortId: kortId,
          kortId: nyKortId,
          fra,
          til: { ...til, externalCostObjectId: ecoId },
          antall: {
            timer: timer.length,
            tillegg: tillegg.length,
            maskin: maskiner.length,
            utlegg: utlegg.length,
            vare: varer.length,
            reise: reise.length,
            reiseValg: reiseValg?.valg ?? null,
          },
        },
      },
    });
  } catch {
    // Ikke-blokkerende — flyttingen er allerede lagret.
  }
  return { kortId: nyKortId, antall: timer.length + tillegg.length + maskiner.length + utlegg.length + varer.length };
}

/**
 * Hent dagsseddel og verifiser at innlogget bruker eier den (eller er admin).
 * Kaster NOT_FOUND hvis ikke funnet, FORBIDDEN hvis ikke eget.
 */
/**
 * w3a (A7, S4 C): stedet en maskin ført fra jobben (kall med kort-id) lagres med — timeradens
 * byggeplass og underprosjekt. Timeraden er den oppgitte, ellers jobbens første arbeidsrad i
 * samme prosjekt. Uten kort-id, eller uten slik rad, gjelder vinduets sted (tomt objekt).
 */
export async function jobbStedForMaskin(
  prismaTimer: Pick<PrismaClientTimer, "sheetTimer">,
  input: { sheetId: string; projectId: string; kortId?: string | null; sheetTimerId?: string | null },
): Promise<{ byggeplassId?: string | null; externalCostObjectId?: string | null }> {
  if (!input.kortId) return {};
  const sel = { byggeplassId: true, externalCostObjectId: true } as const;
  const felles = { sheetId: input.sheetId, projectId: input.projectId, ...JOBBRAD };
  const rad =
    (input.sheetTimerId
      ? await prismaTimer.sheetTimer.findFirst({ where: { ...felles, id: input.sheetTimerId }, select: sel })
      : null) ??
    (await prismaTimer.sheetTimer.findFirst({
      where: { ...felles, kortId: input.kortId },
      orderBy: [{ fraTid: "asc" }, { createdAt: "asc" }, { id: "asc" }],
      select: sel,
    }));
  return rad ? { byggeplassId: rad.byggeplassId, externalCostObjectId: rad.externalCostObjectId } : {};
}

/**
 * O19 (vedtak-timer-web § Reisevinduet pkt 23): den andre delen av en reise delt ved midnatt —
 * raden hos samme eier og firma med samme `reiseRegel.midnatt.delId`. null = raden er ikke delt,
 * eller partneren finnes ikke (slettet med «Bare denne»).
 */
async function finnMidnattPartner(
  prismaTimer: Prisma.TransactionClient | typeof import("@sitedoc/db-timer").prismaTimer,
  sheet: { userId: string; organizationId: string },
  rad: { id: string; sheetId: string; reiseRegel: unknown },
): Promise<{ id: string; sheetId: string; dato: string; fraTid: string | null; tilTid: string | null; status: string; del: 1 | 2 | null } | null> {
  const merke = lesMidnattDel(rad.reiseRegel);
  if (!merke) return null;
  const pt = prismaTimer as typeof import("@sitedoc/db-timer").prismaTimer;
  // Gate O19 vilkår 1: attestantens splitt kopierer `midnatt` til søsken på SAMME sedel
  // (arvReiseSpor). Partneren må derfor stå på en annen sedel og bære den andre delen. Er
  // partneren også splittet, velges delen nærmest midnatt (00:00 for del 2, 24:00 for del 1).
  const p = await pt.sheetTimer.findFirst({
    where: {
      id: { not: rad.id },
      sheetId: { not: rad.sheetId },
      sheet: { userId: sheet.userId, organizationId: sheet.organizationId },
      AND: [
        { reiseRegel: { path: ["midnatt", "delId"], equals: merke.delId } },
        { reiseRegel: { path: ["midnatt", "del"], equals: 3 - merke.del } },
      ],
    },
    orderBy: [{ fraTid: merke.del === 1 ? "asc" : "desc" }, { id: "asc" }],
    select: { id: true, sheetId: true, fraTid: true, tilTid: true, reiseRegel: true, sheet: { select: { dato: true, status: true } } },
  });
  if (!p) return null;
  return {
    id: p.id,
    sheetId: p.sheetId,
    dato: p.sheet.dato.toISOString().slice(0, 10),
    fraTid: p.fraTid,
    tilTid: p.tilTid,
    status: p.sheet.status,
    del: lesMidnattDel(p.reiseRegel)?.del ?? null,
  };
}

/**
 * P1-1 (Kenneth «P1: ja» 2026-11-23): felles firma-gate for å lese eller rette en ANNENS
 * dagsseddel — sitedoc_admin, eller firma-admin i sedelens firma med ansettelse som ikke er
 * deaktivert (`erFirmaAdmin`, samme kilde som `autoriserAdminForFirma`). Erstatter tre
 * inline-sjekker (`list`, `hentDagstotal`, `hentEgenDagsseddel`) som leste `firmaRoller` uten
 * status, slik at en deaktivert firma-admin kunne lese og rette firmaets sedler.
 */
async function erAdminForAnnensSedel(userId: string, organizationId: string): Promise<boolean> {
  if (await erSiteDocAdmin(userId)) return true;
  return erFirmaAdmin(userId, organizationId);
}

async function hentEgenDagsseddel(
  prismaTimer: Prisma.TransactionClient | typeof import("@sitedoc/db-timer").prismaTimer,
  ctxUserId: string,
  sheetId: string,
  // Kenneth-vedtak 2026-10-09 (2): EGEN timeføring krever aktivt ansettelsesforhold.
  // Default true (skrive-stiene: tilfoy/oppdater/fjern-rader, forson, oppdater sedel) →
  // eieren må være aktivt ansatt i sedelens firma. Lese- og livssyklus-stiene
  // (hentMedId, list/signer-vedlegg, send, gjenåpne, slett) sender `false` — de beholder
  // dagens tilgang (en sluttet ansatt skal fortsatt se og avvikle sine egne sedler).
  opts: { krevAnsatt?: boolean } = {},
) {
  const { krevAnsatt = true } = opts;
  // F4-1b (2026-07-11): identitets-robust oppslag. Mobil sender lokal id
  // (= clientUuid, jf. F4-1 pull-M2). For sedler laget FØR F4-1-invarianten
  // (`id = clientUuid` ved create) er server-PK `id` ≠ `clientUuid` → et rent
  // id-oppslag ga NOT_FOUND på alle ~14 arbeider-kallesteder (gjenåpne/rediger/
  // send/slett). Slå opp på `id` FØRST (server-id: post-invariant + web-klient),
  // fall tilbake til `clientUuid` (pre-invariant mobil-id). Begge @unique →
  // ingen migrering. Bakoverkompat: gammel klient sender server-id → treffer id;
  // ny mobil sender clientUuid → treffer clientUuid.
  const pt = prismaTimer as typeof import("@sitedoc/db-timer").prismaTimer;
  const sheet =
    (await pt.dailySheet.findUnique({ where: { id: sheetId } })) ??
    (await pt.dailySheet.findUnique({ where: { clientUuid: sheetId } }));
  // M4 (2026-07-10): NOT_FOUND uten melding ga tom feiltekst hos klienten. Alle
  // 14 kallesteder (hentMedId/oppdater/tilfoy*/oppdater*/fjern*/send/gjenaapne/
  // slett) propagerer feilen til tRPC uten å mappe på tom melding (verifisert:
  // eneste catch i fila på helper-veien er opprett-P2002, som ikke rører denne).
  if (!sheet) throw new TRPCError({ code: "NOT_FOUND", message: "Dagsseddelen finnes ikke" });

  // Eierskap: kun den som sedelen tilhører, eller admin/firmaadmin
  if (sheet.userId !== ctxUserId) {
    if (!(await erAdminForAnnensSedel(ctxUserId, sheet.organizationId))) {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: "Du eier ikke denne dagsseddelen",
      });
    }
    // Admin/firmaadmin som redigerer en ANNENS sedel beholder dagens tilgang
    // (attestering/retting) — ansatt-kravet gjelder kun EGEN timeføring under.
  } else if (krevAnsatt) {
    // Eieren fører egne timer → krev aktivt ansettelsesforhold i sedelens firma.
    await verifiserAnsattIFirma(ctxUserId, sheet.organizationId);
  }

  return sheet;
}

/**
 * F4-1d (2026-07-11): bump `DailySheet.updatedAt` eksplisitt når en rad-mutasjon
 * skriver barn-rader (SheetTimer/Tillegg/Machine/Vedlegg) uten selv å oppdatere
 * sedelen. Prisma bumper `@updatedAt` KUN når selve DailySheet-raden skrives —
 * en barn-`create/update/delete` gjør det ikke. `hentEndringerSiden` bruker
 * `updatedAt > sistSynk` som delta-vindu → uten dette blir web-førte rader
 * usynlige for mobil inkrementell pull (hodet vises, 0 rader; se F4-1d-diagnose).
 * Kall INNI samme `$transaction` som rad-skrivingen der en tx finnes, ellers
 * som eget element i en ny tx (atomisk med rad-writet). Returnerer PrismaPromise
 * så den kan legges rett i en `$transaction([...])`-array.
 */
function touchSedel(
  prismaTimer: Prisma.TransactionClient | typeof import("@sitedoc/db-timer").prismaTimer,
  sheetId: string,
) {
  const pt = prismaTimer as typeof import("@sitedoc/db-timer").prismaTimer;
  return pt.dailySheet.update({
    where: { id: sheetId },
    data: { updatedAt: new Date() },
  });
}

/**
 * D2b: aktivitetsloggen for «→ Kort B» (`flyttLinjeTilKort`). Ikke-blokkerende — flyttingen er
 * lagret. `etterPrRad` gir «Korrigert av» verdiene attestanten satte (som ✂ og «Del opp»).
 */
async function loggFlytting(
  ctx: Context & { userId: string },
  sheet: { id: string; organizationId: string; userId: string },
  projectId: string,
  payload: Record<string, unknown>,
): Promise<void> {
  try {
    await prisma.activity.create({
      data: {
        actorUserId: ctx.userId,
        organizationId: sheet.organizationId,
        projectId,
        targetType: "DailySheet",
        targetId: sheet.id,
        action: "flytt_linje",
        payload: { sedelEier: sheet.userId, ...payload } as Prisma.InputJsonValue,
      },
    });
  } catch {
    // Ikke-blokkerende.
  }
}

/** «Flytt til kort»: input som `flyttLinjeTilKort`. */
type FlyttLinjeInput = {
  sheetId: string;
  radType: "maskin" | "tillegg" | "utlegg" | "reise" | "vare";
  radId: string;
  tilKortId: string;
  mengde?: number;
};

/**
 * Kroppen i `flyttLinjeTilKort`, også brukt av `delJobb` (punkt 2) for linjene som følger del B.
 * `valg.kobleTil`: timeraden i målkortet linja kobles til (ellers størst overlapp / flest timer).
 * `valg.fraSheetTimerId`: koblingen som logges som «før» (ellers linjas egen).
 */
async function flyttLinje(
  ctx: InnloggetCtx,
  input: FlyttLinjeInput,
  valg: { kobleTil?: string; fraSheetTimerId?: string | null } = {},
): Promise<{ tilKortId: string; nyId: string | null }> {
    const pt = ctx.prismaTimer;
    const sheet = await pt.dailySheet.findUnique({
      where: { id: input.sheetId },
      select: { id: true, organizationId: true, status: true, userId: true },
    });
    if (!sheet) throw new TRPCError({ code: "NOT_FOUND" });

    // Linja (kilden), lest med feltene som avgjør kortet.
    // `status`: linjas attestert-status (null for utlegg og vare); om den venter, avgjøres etter porten.
    // `antall`: det som kan deles («flytt y enh») — vare og tillegg sitt antall, maskinens timer.
    type Kilde = {
      id: string; projectId: string | null; kortId: string | null; status: string | null; venter: boolean;
      antall?: number; sheetTimerId: string | null;
    };
    let kilde: Kilde | null = null;
    if (input.radType === "reise") {
      // Vanlig reise og arbeidstid-reise (punkt 4, 2026-12-01); aldri en jobbrad.
      const r = await pt.sheetTimer.findFirst({
        where: { id: input.radId, sheetId: sheet.id, OR: [{ erReise: true }, { arbeidReiseRetning: { not: null } }] },
      });
      if (r) kilde = { id: r.id, projectId: r.projectId, kortId: r.kortId, status: r.attestertStatus, venter: false, sheetTimerId: null };
    } else if (input.radType === "maskin") {
      const r = await pt.sheetMachine.findFirst({ where: { id: input.radId, sheetId: sheet.id } });
      if (r) kilde = { id: r.id, projectId: r.projectId, kortId: r.kortId, status: r.attestertStatus, venter: false, antall: Number(r.timer), sheetTimerId: r.sheetTimerId };
    } else if (input.radType === "tillegg") {
      const r = await pt.sheetTillegg.findFirst({ where: { id: input.radId, sheetId: sheet.id } });
      if (r) kilde = { id: r.id, projectId: r.projectId, kortId: r.kortId, status: r.attestertStatus, venter: false, antall: Number(r.antall), sheetTimerId: r.sheetTimerId };
    } else if (input.radType === "utlegg") {
      const r = await pt.sheetUtlegg.findFirst({ where: { id: input.radId, sheetId: sheet.id } });
      // Utlegg har ingen attestert-status: det venter når alle linjene i kortet venter (under).
      if (r) kilde = { id: r.id, projectId: r.projectId, kortId: r.kortId, status: null, venter: true, sheetTimerId: r.sheetTimerId };
    } else {
      const v = await ctx.prismaVarelager.vareforbruk.findFirst({ where: { id: input.radId, dagsseddelId: sheet.id } });
      if (v) kilde = { id: v.id, projectId: v.projectId, kortId: v.kortId, status: null, venter: v.attestertSnapshot === null, antall: Number(v.antall), sheetTimerId: v.sheetTimerId };
    }
    if (!kilde) throw new TRPCError({ code: "NOT_FOUND", message: "Linja finnes ikke på dagsseddelen. Last siden på nytt." });
    if (kilde.projectId === null) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Linjer uten prosjekt kan ikke flyttes til et annet kort" });
    }

    // «flytt y enh → Kort B» (Kenneth 2026-11-30): vare, tillegg og maskin kan flyttes delvis;
    // utlegg og reise har ikke antall og flyttes hele.
    if (input.mengde !== undefined && kilde.antall === undefined) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Linja har ikke antall og flyttes hel" });
    }
    const deling = delMengde(kilde.antall ?? 0, input.mengde);
    if (kilde.antall !== undefined && "feil" in deling) {
      const maks = tallNb(deling.maks);
      throw nokkelFeil("BAD_REQUEST", `Mengden som flyttes må være over 0 og høyst ${maks}`, "timer.delOpp.feil.mengdeUtenfor", { maks });
    }
    const delvis = !("feil" in deling) && !deling.hel ? deling : null;
    // «Del opp» (punkt 2) flytter en linje på vegne av delingen: den kobles til raden delingen
    // valgte, og loggen får koblingen linja hadde før delingen.
    const fraSheetTimerId = valg.fraSheetTimerId !== undefined ? valg.fraSheetTimerId : kilde.sheetTimerId;
    const { eier } = await krevDelJobbTilgang(ctx, sheet, kilde.projectId, "Kun innsendte dagssedler kan rettes");
    const venter = venterFor(eier);
    if (kilde.status !== null) kilde.venter = venter(kilde.status);
    if (kilde.kortId === input.tilKortId) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Linja står allerede i kortet" });
    }

    // Kortene på sedelen: kilde- og målkortets linjer (timer-basen).
    const ikkeErstattet = { attestertStatus: { not: "erstattet" } } as const;
    const kortRader = (kortId: string) =>
      Promise.all([
        pt.sheetTimer.findMany({
          where: { sheetId: sheet.id, kortId, ...ikkeErstattet },
          orderBy: [{ fraTid: "asc" }, { createdAt: "asc" }],
        }),
        pt.sheetTillegg.findMany({ where: { sheetId: sheet.id, kortId, ...ikkeErstattet } }),
        pt.sheetMachine.findMany({ where: { sheetId: sheet.id, kortId, ...ikkeErstattet } }),
        pt.sheetUtlegg.findMany({ where: { sheetId: sheet.id, kortId } }),
      ]);
    const [malTimer, malTillegg, malMaskin, malUtlegg] = await kortRader(input.tilKortId);
    const malLinjer = [...malTimer, ...malTillegg, ...malMaskin];
    // Kortets nøkkel: arbeid først (jobbens underprosjekt), ellers tillegg, maskin, utlegg, reise.
    const malArbeid = malTimer.filter((r) => !r.erReise && !r.arbeidReiseRetning);
    const malNokkel = malArbeid[0] ?? malTillegg[0] ?? malMaskin[0] ?? malUtlegg[0] ?? malTimer[0];
    if (!malNokkel) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Målkortet finnes ikke på dagsseddelen. Last siden på nytt." });
    }
    if (malNokkel.projectId !== kilde.projectId) {
      // Runde 23 funn 4 (Kenneth 01.12: paret beholdes som par): etter prosjektbytte på kort B står
      // paret i to prosjekter. Bare mellom kortene i et «Del opp»-par flyttes linja over, med samme
      // tilgang på målprosjektet; den føres da på målkortets prosjekt (`mal.projectId`).
      const g = (await lastAngreGrunnlag(ctx, [sheet.id])).get(sheet.id);
      const fra = kilde.kortId;
      const erPar =
        !!g && !!fra && delOppParFra(g).some((p) => (p.kortIdA === fra && p.kortIdB === input.tilKortId) || (p.kortIdB === fra && p.kortIdA === input.tilKortId));
      if (!erPar || malNokkel.projectId === null) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Linja kan bare flyttes til et kort på samme prosjekt" });
      }
      await krevDelJobbTilgang(ctx, sheet, malNokkel.projectId, "Kun innsendte dagssedler kan rettes");
    }
    // D2h: også en attestert vare i målkortet stopper flyttingen (varen har ingen status-kolonne).
    const malVarer = await ctx.prismaVarelager.vareforbruk.findMany({
      where: { dagsseddelId: sheet.id, kortId: input.tilKortId },
      select: { attestertSnapshot: true },
    });
    if (malLinjer.some((r) => !venter(r.attestertStatus)) || malVarer.some((v) => v.attestertSnapshot !== null)) {
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "Målkortet har linjer som ikke venter på attestering. Gjenåpne linjene først.",
      });
    }
    if (!kilde.venter) {
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Bare linjer som venter på attestering kan flyttes. Gjenåpne linja først." });
    }
    if (input.radType === "utlegg" && kilde.kortId) {
      const [kt, ktl, km] = await kortRader(kilde.kortId);
      if ([...kt, ...ktl, ...km].some((r) => !venter(r.attestertStatus))) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "Utlegg flyttes bare når alle linjene i kortet venter på attestering. Gjenåpne linjene først.",
        });
      }
    }
    const mal = {
      kortId: input.tilKortId,
      // Runde 23 funn 4: linja føres på målkortets prosjekt (lik kildens utenom et par i to prosjekter).
      projectId: malNokkel.projectId ?? kilde.projectId,
      externalCostObjectId: malNokkel.externalCostObjectId ?? null,
      byggeplassId: malNokkel.byggeplassId ?? null,
    };
    // Timeraden en maskin eller vare kobles til i målkortet (størst overlapp, ellers flest timer).
    const malRader = malArbeid.map((r) => ({
      id: r.id, kortId: r.kortId, projectId: r.projectId, timer: Number(r.timer), erReise: false,
      attestertStatus: r.attestertStatus, fraTid: r.fraTid, tilTid: r.tilTid,
    }));
    // Retur 3 runde 6: et koblet tillegg eller utlegg flyttes bare til et kort med gyldig timerad.
    const timeradIMaal = (hva: "tillegget" | "utlegget"): string => {
      const id = valg.kobleTil ?? velgTimeradForMaskin({ kortId: mal.kortId }, malRader);
      if (!id) throw new TRPCError({ code: "BAD_REQUEST", message: `Kortet har ingen timerad å knytte ${hva} til.` });
      return id;
    };

    // Runde 22 (c1), delt linje: står den andre halvdelen alt i målkortet, legges mengden på den i
    // stedet for å lage en ny linje — også når alt flyttes tilbake (én linje igjen, «Kost står
    // splittet etter tilbakeflytt»). Kilden beholdes alltid (id-en angringen kjenner).
    if ((input.radType === "vare" || input.radType === "tillegg" || input.radType === "maskin") && kilde.antall !== undefined) {
      const g = (await lastAngreGrunnlag(ctx, [sheet.id])).get(sheet.id);
      const p = deltPartnerI(g, input.radType, kilde.id, input.tilKortId);
      if (p) {
        const m = delvis ? delvis.tilB : kilde.antall;
        const partner = await lesDeltAntall(ctx, input.radType, p.partnerId);
        const igjen = rund2(kilde.antall - m);
        const inn = rund2(partner + m);
        const [antallA, antallB] = p.aId === kilde.id ? [igjen, inn] : [inn, igjen];
        await skrivFordeling(ctx, sheet.id, input.radType, p.aId, p.bId, antallA, antallB);
        await touchSedel(pt, sheet.id);
        await loggFlytting(ctx, sheet, kilde.projectId, {
          radType: input.radType, radId: kilde.id, fraKortId: kilde.kortId, tilKortId: input.tilKortId,
          mengde: m, nyId: null, sammenMed: p.partnerId, fraSheetTimerId,
        });
        return { tilKortId: input.tilKortId, nyId: null };
      }
    }

    // Vare: bare varelager-basen skrives, i én transaksjon der — ingen halv tilstand mellom basene.
    if (input.radType === "vare") {
      const mengde = delvis ? delvis.tilB : (kilde.antall ?? 0);
      const v = await ctx.prismaVarelager.vareforbruk.findUniqueOrThrow({ where: { id: kilde.id } });
      const sheetTimerId = valg.kobleTil ?? velgTimeradForMaskin({ kortId: mal.kortId }, malRader);
      let nyId: string | null = null;
      await ctx.prismaVarelager.$transaction(async (vtx) => {
        if (!delvis) {
          await vtx.vareforbruk.update({ where: { id: v.id }, data: { ...mal, sheetTimerId } });
          return;
        }
        await vtx.vareforbruk.update({ where: { id: v.id }, data: { antall: delvis.blirIgjen } });
        const ny = await vtx.vareforbruk.create({
          data: {
            dato: v.dato,
            vareId: v.vareId,
            antall: mengde,
            // Delt linje er retting, ikke en ny linje: den arver hvem som førte den.
            registrertAvUserId: v.registrertAvUserId,
            kommentar: v.kommentar,
            dagsseddelId: v.dagsseddelId,
            ...mal,
            sheetTimerId,
          },
        });
        nyId = ny.id;
      });
      await touchSedel(pt, sheet.id);
      await loggFlytting(ctx, sheet, kilde.projectId, { radType: "vare", radId: kilde.id, fraKortId: kilde.kortId, tilKortId: mal.kortId, mengde, nyId, fraSheetTimerId });
      return { tilKortId: mal.kortId, nyId };
    }

    const naa = new Date();
    const etterPrRad: Record<string, Record<string, string | number | null>> = {};
    let nyId: string | null = null;
    await pt.$transaction(async (tx) => {
      const maskinFoer = await lesMaskinJobbTilstand(tx, ctx.prismaMaskin, sheet.id);
      if (input.radType === "maskin") {
        const o = await tx.sheetMachine.findUniqueOrThrow({ where: { id: kilde.id } });
        await tx.sheetRadHistorikk.create({ data: byggHistorikkPost("maskin", o, ctx.userId, naa) });
        const sheetTimerId = valg.kobleTil ?? velgTimeradForMaskin({ kortId: mal.kortId, fraTid: o.fraTid, tilTid: o.tilTid }, malRader);
        if (delvis) {
          // Maskintimene deles; mengde og enhet blir i A (som «Del opp», beslutning b).
          const a = await tx.sheetMachine.update({ where: { id: o.id }, data: { timer: delvis.blirIgjen } });
          etterPrRad[a.id] = korrigerbareVerdier("maskin", a);
          const b = await tx.sheetMachine.create({
            data: {
              sheetId: o.sheetId, vehicleId: o.vehicleId, fraTid: o.fraTid, tilTid: o.tilTid,
              timer: delvis.tilB, attestertStatus: o.attestertStatus, parentRadId: o.id, ...mal, sheetTimerId,
            },
          });
          etterPrRad[b.id] = korrigerbareVerdier("maskin", b);
          nyId = b.id;
        } else {
          const ny = await tx.sheetMachine.update({ where: { id: o.id }, data: { ...mal, sheetTimerId } });
          etterPrRad[ny.id] = korrigerbareVerdier("maskin", ny);
        }
      } else if (input.radType === "tillegg") {
        const o = await tx.sheetTillegg.findUniqueOrThrow({ where: { id: kilde.id } });
        await tx.sheetRadHistorikk.create({ data: byggHistorikkPost("tillegg", o, ctx.userId, naa) });
        // Retur 2 runde 6 (vilkår 2): koblet tillegg kobles om til en timerad i målkortet,
        // ellers drar neste arv det tilbake til den gamle timeradens underprosjekt. Retur 3
        // (Kenneth: «kan kun flyttes til en annen gyldig timerad»): uten timerad i målkortet
        // avvises flyttet. Ukoblet (prosjektkort, eldre rad) forblir ukoblet.
        const data = o.sheetTimerId ? { ...mal, sheetTimerId: timeradIMaal("tillegget") } : mal;
        if (delvis) {
          const a = await tx.sheetTillegg.update({ where: { id: o.id }, data: { antall: delvis.blirIgjen } });
          etterPrRad[a.id] = korrigerbareVerdier("tillegg", a);
          const b = await tx.sheetTillegg.create({
            data: {
              sheetId: o.sheetId, tilleggId: o.tilleggId, utenProsjekt: o.utenProsjekt,
              antall: delvis.tilB, kommentar: o.kommentar, attestertStatus: o.attestertStatus, parentRadId: o.id,
              sheetTimerId: o.sheetTimerId, ...data,
            },
          });
          etterPrRad[b.id] = korrigerbareVerdier("tillegg", b);
          nyId = b.id;
        } else {
          const ny = await tx.sheetTillegg.update({ where: { id: o.id }, data });
          etterPrRad[ny.id] = korrigerbareVerdier("tillegg", ny);
        }
      } else if (input.radType === "reise") {
        const o = await tx.sheetTimer.findUniqueOrThrow({ where: { id: kilde.id } });
        await tx.sheetRadHistorikk.create({ data: byggHistorikkPost("timer", o, ctx.userId, naa) });
        const ny = await tx.sheetTimer.update({ where: { id: o.id }, data: mal });
        etterPrRad[ny.id] = korrigerbareVerdier("timer", ny);
      } else {
        // Utlegg: «Korrigert av» på utlegg kommer i D2f (leseren tar ikke radtypen ennå).
        // Retur 2 runde 6 (vilkår 2): som tillegget — koblet utlegg kobles om i målkortet.
        const o = await tx.sheetUtlegg.findUniqueOrThrow({ where: { id: kilde.id }, select: { sheetTimerId: true } });
        await tx.sheetUtlegg.update({
          where: { id: kilde.id },
          data: o.sheetTimerId ? { ...mal, sheetTimerId: timeradIMaal("utlegget") } : mal,
        });
      }
      await sikreKortId(tx, sheet.id);
      // Maskin høyst jobbens arbeidstimer (DO15) i målkortet: brudd ruller tilbake.
      await krevIngenNyeMaskinBrudd(tx, ctx.prismaMaskin, sheet.id, maskinFoer);
    });
    await touchSedel(pt, sheet.id);
    await loggFlytting(ctx, sheet, kilde.projectId, {
      radType: input.radType, radId: kilde.id, fraKortId: kilde.kortId, tilKortId: mal.kortId, etterPrRad,
      fraSheetTimerId, ...(delvis ? { mengde: delvis.tilB, nyId } : {}),
    });
    return { tilKortId: mal.kortId, nyId };
}

const rund2 = (n: number) => Math.round(n * 100) / 100;

/** Mengden på en linje som kan stå delt: vare/tillegg antall, maskinens timer. */
async function lesDeltAntall(ctx: InnloggetCtx, radType: DeltLinjeType, id: string): Promise<number> {
  if (radType === "vare") return Number((await ctx.prismaVarelager.vareforbruk.findUniqueOrThrow({ where: { id } })).antall);
  if (radType === "tillegg") return Number((await ctx.prismaTimer.sheetTillegg.findUniqueOrThrow({ where: { id } })).antall);
  return Number((await ctx.prismaTimer.sheetMachine.findUniqueOrThrow({ where: { id } })).timer);
}

/**
 * Runde 22 (c1), delt linje: skriver en ny fordeling av en delt linje (`aId` kilden, `bId` den nye
 * halvdelen; kalleren har låst summen). Blir én halvdel 0, står én linje igjen: kilden beholdes og
 * får hele mengden — med halvdelens plass (kort, prosjekt, underprosjekt, byggeplass, timerad) når
 * det er A som blir 0 (Kenneth/orkestrator svar 3: «slett A-linjen, så det blir én linje i B»).
 * Maskinen kjører vakten «fører ≤ arbeid» i samme transaksjon.
 */
async function skrivFordeling(
  ctx: InnloggetCtx,
  sheetId: string,
  radType: DeltLinjeType,
  aId: string,
  bId: string,
  antallA: number,
  antallB: number,
): Promise<void> {
  const total = rund2(antallA + antallB);
  if (radType === "vare") {
    await ctx.prismaVarelager.$transaction(async (vtx) => {
      const b = await vtx.vareforbruk.findUniqueOrThrow({ where: { id: bId } });
      if (antallB <= 0 || antallA <= 0) {
        const plass = antallA <= 0
          ? { kortId: b.kortId, projectId: b.projectId, externalCostObjectId: b.externalCostObjectId, byggeplassId: b.byggeplassId, sheetTimerId: b.sheetTimerId }
          : {};
        await vtx.vareforbruk.update({ where: { id: aId }, data: { antall: total, ...plass } });
        await vtx.vareforbruk.delete({ where: { id: bId } });
        return;
      }
      await vtx.vareforbruk.update({ where: { id: aId }, data: { antall: antallA } });
      await vtx.vareforbruk.update({ where: { id: bId }, data: { antall: antallB } });
    });
    return;
  }
  const naa = new Date();
  await ctx.prismaTimer.$transaction(async (tx) => {
    const maskinFoer = await lesMaskinJobbTilstand(tx, ctx.prismaMaskin, sheetId);
    if (radType === "tillegg") {
      const a = await tx.sheetTillegg.findUniqueOrThrow({ where: { id: aId } });
      const b = await tx.sheetTillegg.findUniqueOrThrow({ where: { id: bId } });
      await tx.sheetRadHistorikk.create({ data: byggHistorikkPost("tillegg", a, ctx.userId, naa) });
      await tx.sheetRadHistorikk.create({ data: byggHistorikkPost("tillegg", b, ctx.userId, naa) });
      if (antallB <= 0 || antallA <= 0) {
        const plass = antallA <= 0
          ? { kortId: b.kortId, projectId: b.projectId, externalCostObjectId: b.externalCostObjectId, byggeplassId: b.byggeplassId, sheetTimerId: b.sheetTimerId }
          : {};
        await tx.sheetTillegg.update({ where: { id: aId }, data: { antall: total, ...plass } });
        await tx.sheetTillegg.delete({ where: { id: bId } });
      } else {
        await tx.sheetTillegg.update({ where: { id: aId }, data: { antall: antallA } });
        await tx.sheetTillegg.update({ where: { id: bId }, data: { antall: antallB } });
      }
    } else {
      const a = await tx.sheetMachine.findUniqueOrThrow({ where: { id: aId } });
      const b = await tx.sheetMachine.findUniqueOrThrow({ where: { id: bId } });
      await tx.sheetRadHistorikk.create({ data: byggHistorikkPost("maskin", a, ctx.userId, naa) });
      await tx.sheetRadHistorikk.create({ data: byggHistorikkPost("maskin", b, ctx.userId, naa) });
      if (antallB <= 0 || antallA <= 0) {
        const plass = antallA <= 0
          ? { kortId: b.kortId, projectId: b.projectId, externalCostObjectId: b.externalCostObjectId, byggeplassId: b.byggeplassId, sheetTimerId: b.sheetTimerId }
          : {};
        await tx.sheetMachine.update({ where: { id: aId }, data: { timer: total, ...plass } });
        await tx.sheetMachine.delete({ where: { id: bId } });
      } else {
        await tx.sheetMachine.update({ where: { id: aId }, data: { timer: antallA } });
        await tx.sheetMachine.update({ where: { id: bId }, data: { timer: antallB } });
      }
    }
    await sikreKortId(tx, sheetId);
    await krevIngenNyeMaskinBrudd(tx, ctx.prismaMaskin, sheetId, maskinFoer);
  });
}

/**
 * Felt-formen for en timer-rad ved opprettelse. ÉN kilde, delt av `tilfoyTimerRad` og
 * `forsonDagskort` — ingen andre kopi av skrive-feltene (unngår drift mellom to
 * create-steder). Rene FK-skalarer (unchecked-create), som den eksisterende raden.
 */
function byggTimerRadData(
  sheetId: string,
  r: {
    // § 11.2: null = fravær uten prosjekt (kalleren har validert med krevGyldigUtenProsjekt).
    projectId: string | null;
    utenProsjekt?: boolean;
    byggeplassId?: string | null;
    lonnsartId: string;
    aktivitetId: string;
    timer: number;
    fraTid?: string | null;
    tilTid?: string | null;
    // V20/PK1: radens egen matpause (min). Kalleren setter den til den
    // vurderte verdien (vurderRadTimer), aldri rått fra klienten.
    pauseMin?: number | null;
    beskrivelse?: string | null;
    externalCostObjectId?: string | null;
    vehicleId?: string | null;
  },
  // LAG 2 (presisering 2): erReise MÅ settes på hver ny rad — de interaktive
  // skrivestiene sender ikke flagget, så kalleren utleder det (samme regel som
  // backfill/synk) og gir det hit. Ingen reise-rad fødes stille `false`.
  erReise: boolean,
  // Ordre (6): «+ Reise» merker raden manuell. Kun satt når erReise = true
  // (kalleren avviser ellers) — speiler validerReiseInvarianter.
  reiseKilde: "manuell" | null = null,
  // POST (13) L2 commit 8: web-reisekortet sender hele sporet (manuell/overføring).
  // Ferdig C2-validert av byggReiseFelterForSynk — samme felter som synken skriver.
  // Når satt overstyrer det `reiseKilde`; uten det er feltformen som før.
  reiseSpor: ReiseFelter | null = null,
): Prisma.SheetTimerUncheckedCreateInput {
  if (reiseSpor) {
    const { tidKilde: _tidKilde, ...spor } = reiseSpor;
    return {
      ...byggTimerRadData(sheetId, r, erReise, null),
      ...spor,
      erReise,
      reiseRegel: jsonEllerNull(spor.reiseRegel),
    };
  }
  return {
    sheetId,
    projectId: r.projectId,
    utenProsjekt: r.utenProsjekt === true,
    byggeplassId: r.byggeplassId ?? null,
    lonnsartId: r.lonnsartId,
    aktivitetId: r.aktivitetId,
    timer: r.timer,
    fraTid: r.fraTid ?? null,
    tilTid: r.tilTid ?? null,
    pauseMin: r.pauseMin ?? 0,
    beskrivelse: r.beskrivelse ?? null,
    externalCostObjectId: r.externalCostObjectId ?? null,
    vehicleId: r.vehicleId ?? null,
    // Interaktive web-rader bærer ikke reise-spor (kilde/retning/tall) — kun
    // flagget utledes. reiseKilde er null, unntatt «+ Reise» (manuell).
    erReise,
    reiseKilde: erReise ? reiseKilde : null,
  };
}

/** Reise-sporet som skal skrives på en rad etter C1/C2/C3-behandling i synken. */
type ReiseFelter = {
  erReise: boolean;
  reiseRetning: string | null;
  reiseOppmotestedId: string | null;
  reiseKjoretidMin: number | null;
  reiseAvstandM: number | null;
  reiseKilde: string | null;
  reiseRegel: unknown;
  tidKilde: string | null;
  reiseAvvik: boolean | null;
};

/** Json? til createMany: SQL NULL når vi ikke har en verdi (Prisma-krav). */
function jsonEllerNull(
  v: unknown,
): Prisma.InputJsonValue | typeof Prisma.DbNull {
  return v == null ? Prisma.DbNull : (v as Prisma.InputJsonValue);
}

// ──────────────────────────────────────────────────────────────────────────
//  V19 (overlapp PC ↔ mobil, Kenneth 2026-10-04 «b») — serverens vakt.
//  Spec timer-overlapp-pc-mobil-spec.md § 3 A-1. ÉN overlapp-regel og ÉN
//  forslags-skriving, så de to stedene flyten møter server-rader (A-1a
//  S2-handleren og A-1b eksisterende-sedel-grenen) aldri bygger hver sin union
//  eller sin egen statusvakt.
// ──────────────────────────────────────────────────────────────────────────

/** Mobilens payload-rad, redusert til det forslags-speilet trenger å bære. */
type OverlappPayloadRad = {
  id: string;
  projectId?: string | null;
  /** Kort-id-spec § 11.3: fravær uten prosjekt — ingen sedel-fallback i forslaget. */
  utenProsjekt?: boolean;
  byggeplassId?: string | null;
  lonnsartId: string;
  aktivitetId: string;
  fraTid?: string | null;
  tilTid?: string | null;
  timer: number;
  pauseMin?: number | null;
  beskrivelse?: string | null;
  externalCostObjectId?: string | null;
  vehicleId?: string | null;
  erReise?: boolean;
  reiseRetning?: "ut" | "retur" | null;
  reiseOppmotestedId?: string | null;
  reiseKjoretidMin?: number | null;
  reiseAvstandM?: number | null;
  reiseKilde?: "matrise" | "manuell" | "overforing" | null;
  reiseRegel?: unknown;
  tidKilde?: "stempel" | "utledet" | "manuell" | null;
  /** Kort-id (spec § 4.1): følger raden inn i forslaget og ut igjen ved forsoning. */
  kortId?: string | null;
};

/**
 * V19.7 — overlapp mellom mobilens rader og serverradene som OVERLEVER, avgjort av
 * den eksisterende `finnTidsromKonflikt` på UNIONEN (ingen ny kopi). Begge sider er
 * alt internt validert (payload ved SYNC-2 `:5441`, serverrader ved sine skrive-
 * stier), så et «overlapp»-treff i unionen er pr. definisjon et KRYSS (payload ×
 * server). Tid-løse rader hoppes over som i dag (reise før V8).
 */
function finnOverlappMotServer(
  serverRader: readonly { fraTid: string | null; tilTid: string | null }[],
  payloadRader: readonly { fraTid?: string | null; tilTid?: string | null }[],
): boolean {
  const konflikt = finnTidsromKonflikt([...serverRader, ...payloadRader]);
  return konflikt?.type === "overlapp";
}

/**
 * V19.1/§8.6 — skriv mobilens payload som FORSLAG (ikke på sheet_timer) i den tx-en
 * kalleren alt står i. Den status-betingede `updateMany` er BÅDE statusvakt og
 * radlås (samme mønster som `SedelAttestertConflict`-guarden `:5596` og
 * `forsonDagskort` `:2032`): 0 rader truffet ⇒ sedelen er låst (`sent`/`accepted`)
 * ⇒ returner `"laast"` UTEN å skrive noe (ingen forslag, ingen `konfliktVentendeSiden`
 * på en låst sedel). Ellers: idempotent erstatning av forslaget pr. sedel + `"overlapp"`.
 * INGEN `throw`, ingen egen feilklasse, ingen annen tx (v4.1 — én tx lukker
 * TOCTOU-vinduet den forkastede to-tx-varianten hadde).
 */
async function lagreOverlappForslag(
  tx: Prisma.TransactionClient,
  sheetId: string,
  // V19.9.6 (A'-4): hver rad kan bære `grunn` (default "overlapp" → V19-A-kallerne
  // uendret). "endret_begge"/"slettet_pc"/"slettet_telefon" styrer attestantens
  // årsaks-tekst (C-2) + paringen i parForslagMotSedel.
  payloadRader: readonly (OverlappPayloadRad & { grunn?: string })[],
  sedelProjectId: string | null,
): Promise<"overlapp" | "laast"> {
  const laast = await tx.dailySheet.updateMany({
    where: { id: sheetId, status: { notIn: ["sent", "accepted"] } },
    data: { konfliktVentendeSiden: new Date() },
  });
  if (laast.count === 0) {
    // Låst sedel → dagens server-wins (`laast`), ingen forslag, ingen felt satt.
    return "laast";
  }

  // Idempotent erstatning pr. sedel: ny push av samme forslag dobler ikke radene.
  await tx.sheetTimerForslag.deleteMany({ where: { sheetId } });
  if (payloadRader.length > 0) {
    await tx.sheetTimerForslag.createMany({
      data: payloadRader.map((r) => ({
        // id = mobilens rad-id (idempotent erstatning). projectId resolveres som
        // i radProsjekt (rad-nivå ?? sedel-nivå); upstream-validering (`:5390`)
        // garanterer at minst én er satt når vi når hit.
        id: r.id,
        sheetId,
        projectId: r.utenProsjekt ? null : (r.projectId ?? sedelProjectId)!,
        utenProsjekt: r.utenProsjekt === true,
        // CHECK (§ 11.2) gjelder også forslaget: ingen knytning uten prosjekt.
        byggeplassId: r.utenProsjekt ? null : (r.byggeplassId ?? null),
        lonnsartId: r.lonnsartId,
        aktivitetId: r.aktivitetId,
        fraTid: r.fraTid ?? null,
        tilTid: r.tilTid ?? null,
        timer: r.timer,
        pauseMin: r.pauseMin ?? 0,
        beskrivelse: r.beskrivelse ?? null,
        externalCostObjectId: r.utenProsjekt ? null : (r.externalCostObjectId ?? null),
        vehicleId: r.utenProsjekt ? null : (r.vehicleId ?? null),
        // Lag 2-sporet lagres slik mobilen sendte det (ingen C2/C3-kontroll —
        // forslaget er ikke lønnsdata; forsonDagskort re-utleder reise ved valget).
        erReise: r.utenProsjekt ? false : (r.erReise ?? false),
        reiseRetning: r.reiseRetning ?? null,
        reiseOppmotestedId: r.reiseOppmotestedId ?? null,
        reiseKjoretidMin: r.reiseKjoretidMin ?? null,
        reiseAvstandM: r.reiseAvstandM ?? null,
        reiseKilde: r.reiseKilde ?? null,
        reiseRegel: jsonEllerNull(r.reiseRegel),
        tidKilde: r.tidKilde ?? null,
        // Kort-id (spec § 4.1, T8): forslaget bærer radens kort; forsonDagskort skriver det tilbake.
        kortId: r.erReise ? null : (r.kortId ?? null),
        kilde: "mobil",
        // V19.9.6: default "overlapp" → V19-A-forslag uendret.
        grunn: r.grunn ?? "overlapp",
      })),
    });
  }
  return "overlapp";
}

// ──────────────────────────────────────────────────────────────────────────
//  V20 (pause — én kilde) — PK4/PK5/PK6-server. Radens `pauseMin` er kilden;
//  hodet `DailySheet.pauseMin` utledes (Σ rad). Spec timer-pause-en-kilde-spec.md.
// ──────────────────────────────────────────────────────────────────────────

/** Timebasert lønnsart — kun disse vurderes mot fra/til-spennet (PK4). */
function erTimebasert(satsEnhet: string | null | undefined): boolean {
  return satsEnhet == null || satsEnhet === "per_time";
}

const PAUSE_TOLERANSE = 0.01;

/**
 * PK5/PK6 — pausevinduet + firma-standardpause for en sedel. `rader` brukes kun
 * for `pauseReferanse = "ankomst"` (vinduet regnes fra tidligste rad-fraTid).
 */
async function hentPauseVinduForSedel(
  orgId: string,
  dato: Date,
  rader: readonly { fraTid?: string | null; reiseRegel?: unknown }[],
): Promise<{ pauseVindu: string; standardPauseMin: number }> {
  const eff = await hentEffektivArbeidstid(orgId, dato);
  return {
    pauseVindu: pauseVinduForDag(rader, {
      startTid: eff.startTid,
      pauseEtterTimer: eff.pauseEtterTimer,
      pauseReferanse: eff.pauseReferanse,
    }),
    standardPauseMin: eff.pauseMin,
  };
}

type RadVurdering = {
  // Hva som skal skrives som radens pauseMin.
  pauseMin: number;
  // Telling/logging (PK4b-3) — null = intet å telle.
  teller: null | "baerer" | "to_baerere" | "avvik";
  // Interaktiv ny klient (eksplisitt pauseMin) med inkonsistent timer → kast.
  kast: boolean;
};

/**
 * PK4 — kjernen i server-vakten. Avgjør radens `pauseMin` ut fra timetallet og
 * pausevinduet, i to modi:
 *   - `interaktiv`: en NY klient som oppgir `pauseMin` får streng kontroll —
 *     timer må stemme med formelen gitt den pausen, ellers `kast` (→ avvis).
 *     En GAMMEL klient (pauseMin ikke oppgitt) normaliseres som i synk (ingen
 *     bruker skal avvises for en app de ikke har oppdatert ennå).
 *   - `sync`: aldri `kast`. Normaliserer: (1) oppgitt pause konsistent → skriv;
 *     (2) skjult fradrag (timer stemmer med standardPauseMin og vinduet krysser
 *     raden) → sett bæreren hvis ingen annen bærer, ellers skriv uendret + tell;
 *     (3) stemmer med ingen → skriv uendret + tell (`timer_avvik_sync`).
 * Rør ALDRI `timer` (test 8/13). Kun timebaserte rader med fra+til vurderes.
 */
export function vurderRadTimer(args: {
  modus: "interaktiv" | "sync";
  satsEnhet: string | null | undefined;
  fraTid: string | null | undefined;
  tilTid: string | null | undefined;
  timer: number;
  pauseMinAngitt: number | undefined;
  pauseVindu: string;
  standardPauseMin: number;
  finnesAlleredeBaerer: boolean;
}): RadVurdering {
  const {
    modus,
    satsEnhet,
    fraTid,
    tilTid,
    timer,
    pauseMinAngitt,
    pauseVindu,
    standardPauseMin,
    finnesAlleredeBaerer,
  } = args;

  // Ikke-timebasert eller tid-løs rad vurderes aldri mot spennet — behold det
  // klienten sendte (km/dag/natt bærer aldri pause).
  if (!erTimebasert(satsEnhet) || !fraTid || !tilTid) {
    return { pauseMin: pauseMinAngitt ?? 0, teller: null, kast: false };
  }

  // ORDRE 2026-11-13 «pausen trekkes etter 4 ARBEIDStimer»: bæreren har HELE
  // pausen inne i raden (timer = spenn − pause), uansett klokkevindu. Gamle rader
  // (vindu-formelen, delvis overlapp) godtas fortsatt — ingen nye avvik/kast på
  // lagrede, sendte eller attesterte sedler (måling c).
  const spennMin = hhmmTilMin(tilTid) - hhmmTilMin(fraTid);
  const stemmerGammel = (pm: number) =>
    Math.abs(timer - effektiveTimerFraSpenn(fraTid, tilTid, pauseVindu, pm)) <=
    PAUSE_TOLERANSE;
  const stemmerNy = (pm: number) =>
    pm > 0 &&
    spennMin > pm &&
    Math.abs(timer - (spennMin - pm) / 60) <= PAUSE_TOLERANSE;
  const stemmer = (pm: number) => stemmerGammel(pm) || stemmerNy(pm);
  const krysser =
    pauseOverlappMin(
      hhmmTilMin(fraTid),
      hhmmTilMin(tilTid),
      hhmmTilMin(pauseVindu),
      standardPauseMin,
    ) > 0;

  // Interaktiv NY klient: streng kontrakt mot oppgitt pause.
  if (modus === "interaktiv" && pauseMinAngitt !== undefined) {
    return stemmer(pauseMinAngitt)
      ? { pauseMin: pauseMinAngitt, teller: null, kast: false }
      : { pauseMin: pauseMinAngitt, teller: null, kast: true };
  }

  // Normalisering (synk alltid; interaktiv gammel klient uten oppgitt pause).
  // PK4b-1: oppgitt pause (F5 per-rad i synk) konsistent → behold.
  if (pauseMinAngitt !== undefined && stemmer(pauseMinAngitt)) {
    return { pauseMin: pauseMinAngitt, teller: null, kast: false };
  }
  // PK4b-2: skjult fradrag. Starter fra pause 0/mangler.
  if (pauseMinAngitt === undefined || pauseMinAngitt === 0) {
    if (stemmer(0)) {
      return { pauseMin: 0, teller: null, kast: false };
    }
    if (
      (krysser && stemmerGammel(standardPauseMin)) ||
      stemmerNy(standardPauseMin)
    ) {
      return finnesAlleredeBaerer
        ? { pauseMin: 0, teller: "to_baerere", kast: false }
        : { pauseMin: standardPauseMin, teller: "baerer", kast: false };
    }
  }
  // PK4b-3: stemmer med ingen → godta som før (status quo), tell.
  return { pauseMin: pauseMinAngitt ?? 0, teller: "avvik", kast: false };
}

// RETUR 1 (V20-S): `fordelPauseVedSplitt` bor i shared (`utils/splittPause.ts`) — samme regel
// for klienten som regner delenes timer fra klokka. Re-eksporteres for testene.
export { fordelPauseVedSplitt };

/** PK4a — interaktiv avvisning når timetallet ikke stemmer med oppgitt pause. */
/**
 * Kort-id-spec § 11.2/F7: brukes lønnsarten på en rad eller et forslag uten prosjekt?
 * Bor her fordi forslagstabellen bare skal leses i denne fila (V19-vakt 1d), og er en
 * eksistenssjekk (id, take 1) — ingen rader bæres videre. Kalles fra `lonnsart.oppdater`
 * før typen endres bort fra fravær.
 */
export async function lonnsartBruktUtenProsjekt(
  pt: PrismaClientTimer,
  lonnsartId: string,
): Promise<boolean> {
  const hvor = { lonnsartId, utenProsjekt: true };
  const [paaRad, paaForslag] = await Promise.all([
    pt.sheetTimer.findMany({ where: hvor, select: { id: true }, take: 1 }),
    pt.sheetTimerForslag.findMany({ where: hvor, select: { id: true }, take: 1 }),
  ]);
  return paaRad.length + paaForslag.length > 0;
}

// ============================================================================
//  B10 — fravær med tak og dagsnormen (kort-id-spec § 11.10.4, server)
// ============================================================================

/** En rad slik taket ser den: timer, reise og lønnsartens type/markør. */
interface NormtakGrunnlagRad {
  id?: string;
  timer: number;
  erReise: boolean;
  attestertStatus?: string | null;
  lonnsart: { type: string; fravaerNormtak: boolean; navn: string } | null;
}

/** Timer med én desimal (5,5), to når det trengs (5,25) — som i specens tekster. */
function fmtTimer(n: number): string {
  const r = Math.round(n * 100) / 100;
  return r.toFixed(Number.isInteger(r * 10) ? 1 : 2).replace(".", ",");
}

/** Sedelens ikke-erstattede timer-rader med lønnsartens type/markør (firma-isolert). */
async function lastNormtakRader(
  pt: PrismaTimerKlient,
  sheetId: string,
  organizationId: string,
): Promise<NormtakGrunnlagRad[]> {
  const rader = await pt.sheetTimer.findMany({
    where: { sheetId, attestertStatus: { not: "erstattet" }, sheet: { organizationId } },
    select: {
      id: true,
      timer: true,
      erReise: true,
      attestertStatus: true,
      lonnsart: { select: { type: true, fravaerNormtak: true, navn: true } },
    },
  });
  return rader.map((r) => ({
    id: r.id,
    timer: Number(r.timer),
    erReise: r.erReise,
    attestertStatus: r.attestertStatus,
    lonnsart: r.lonnsart,
  }));
}

/** «… — 2,0 t arbeid og 2,0 t annet fravær er ført» (bare det som finnes). */
function fortTekst(arbeid: number, annetFravaer: number): string {
  const deler: string[] = [];
  if (arbeid > 0.001) deler.push(`${fmtTimer(arbeid)} t arbeid`);
  if (annetFravaer > 0.001) deler.push(`${fmtTimer(annetFravaer)} t annet fravær`);
  return deler.length === 0 ? "" : ` — ${deler.join(" og ")} er ført`;
}

/**
 * Bruddlinja (attestering, syncBatch-svar): «Egenmelding 7,5 t + arbeid 2,0 t = 9,5 t —
 * over dagsnormen 7,5 t». Annet fravær nevnes når det finnes.
 */
export function normtakBruddTekst(
  v: FravaerNormtakVurdering,
  dagsnorm: number,
  artNavn: string,
): string {
  const ledd = [`${artNavn} ${fmtTimer(v.fravaerMedTak)} t`];
  if (v.arbeid > 0.001) ledd.push(`arbeid ${fmtTimer(v.arbeid)} t`);
  if (v.fravaerUtenTak > 0.001) ledd.push(`annet fravær ${fmtTimer(v.fravaerUtenTak)} t`);
  const sum = v.fravaerMedTak + v.arbeid + v.fravaerUtenTak;
  return `${ledd.join(" + ")} = ${fmtTimer(sum)} t — over dagsnormen ${fmtTimer(dagsnorm)} t`;
}

/** Navnet på (første) fravær-art med tak på dagen, til tekstene. */
function normtakArtNavn(rader: readonly NormtakGrunnlagRad[]): string {
  return rader.find((r) => harNormtak(r.lonnsart))?.lonnsart?.navn ?? "Fraværet";
}

/**
 * Interaktive skriveveier (N2/N4/N5): en skriving som øker fravær med tak og etterlater
 * dagen over taket, avvises med tallene. Arbeid og fravær uten tak avvises aldri; en
 * skriving som senker fraværet godtas også på en dag som alt er i brudd. Normen er
 * firmaets effektive dagsnorm for datoen (N9); ukjent norm → intet tak.
 * Kalles bare når den skrevne raden har en art med tak (ingen ekstra spørring ellers).
 */
async function krevFravaerInnenforTak(
  pt: PrismaTimerKlient,
  sheet: { id: string; organizationId: string; dato: Date },
  etter: (foer: NormtakGrunnlagRad[]) => NormtakGrunnlagRad[],
): Promise<void> {
  const { dagsnorm } = await hentEffektivArbeidstid(sheet.organizationId, sheet.dato);
  if (!(dagsnorm > 0)) return;
  const foerRader = await lastNormtakRader(pt, sheet.id, sheet.organizationId);
  const foer = vurderFravaerNormtak({ dagsnorm, rader: foerRader });
  const etterRader = etter(foerRader);
  const v = vurderFravaerNormtak({ dagsnorm, rader: etterRader });
  if (!erNormtakBrudd(v) || v.fravaerMedTak <= foer.fravaerMedTak + 0.001) return;
  // Det den skrevne linja høyst kan være: norm − arbeid − alt annet fravær (F10).
  const skrevet = Math.max(0, v.fravaerMedTak - foer.fravaerMedTak);
  const annet = v.fravaerUtenTak + v.fravaerMedTak - skrevet;
  const hoyst = restForFravaerMedTak({ dagsnorm, arbeid: v.arbeid, annetFravaer: annet }) ?? 0;
  throw new TRPCError({
    code: "BAD_REQUEST",
    message: `${normtakArtNavn(etterRader)} kan høyst være ${fmtTimer(hoyst)} t denne dagen${fortTekst(
      v.arbeid,
      annet,
    )}`,
  });
}

/**
 * Bruddet slik klientene får det: tallene, ikke ferdig tekst — web og mobil bygger
 * linja med `t()` (i18n). Serverens egne feilmeldinger bruker `normtakBruddTekst`.
 */
export type NormtakBrudd = NormtakBruddData;

/** Taket for én sedel (lesere og attestering). */
export interface SedelNormtak {
  dagsnorm: number;
  vurdering: FravaerNormtakVurdering;
  /** Bruddet når dagen er i brudd, ellers null. */
  brudd: NormtakBrudd | null;
  /** Norsk linje til serverens feilmeldinger, ellers null. */
  bruddTekst: string | null;
}

function vurderSedelNormtak(
  rader: readonly NormtakGrunnlagRad[],
  dagsnorm: number,
): SedelNormtak {
  const vurdering = vurderFravaerNormtak({
    dagsnorm,
    rader: rader.filter((r) => r.attestertStatus !== "erstattet"),
  });
  if (!erNormtakBrudd(vurdering)) return { dagsnorm, vurdering, brudd: null, bruddTekst: null };
  const artNavn = normtakArtNavn(rader);
  return {
    dagsnorm,
    vurdering,
    brudd: {
      artNavn,
      fravaerMedTak: vurdering.fravaerMedTak,
      arbeid: vurdering.arbeid,
      fravaerUtenTak: vurdering.fravaerUtenTak,
      dagsnorm,
      tak: vurdering.tak ?? 0,
    },
    bruddTekst: normtakBruddTekst(vurdering, dagsnorm, artNavn),
  };
}

/**
 * F9 = A: attestering av en dato i brudd sperres med tallene. `returner`, `returnerRader`
 * og `redigerSedelRader` virker. Attesterte rader og snapshots røres ikke.
 */
async function krevIngenNormtakBrudd(
  pt: PrismaTimerKlient,
  sedler: readonly { id: string; organizationId: string; dato: Date }[],
): Promise<void> {
  for (const s of sedler) {
    const rader = await lastNormtakRader(pt, s.id, s.organizationId);
    // Uten fravær med tak kan dagen ikke være i brudd — normen slås ikke opp.
    if (!rader.some((r) => harNormtak(r.lonnsart))) continue;
    const { dagsnorm } = await hentEffektivArbeidstid(s.organizationId, s.dato);
    if (!(dagsnorm > 0)) continue;
    const r = vurderSedelNormtak(rader, dagsnorm);
    if (r.bruddTekst) {
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: `Kan ikke attestere ${s.dato.toISOString().slice(0, 10)}: ${r.bruddTekst}. Rett fraværet eller returner sedelen.`,
      });
    }
  }
}

function avvisTimerAvvik(
  fraTid: string,
  tilTid: string,
  timer: number,
  _pauseVindu: string,
  pauseMin: number,
): never {
  // ORDRE 2026-11-13: forventet etter ny regel — pausen ligger i raden
  // (spenn − pause; pausepunkt = fra gir full overlapp).
  const forventet = effektiveTimerFraSpenn(fraTid, tilTid, fraTid, pauseMin);
  throw new TRPCError({
    code: "BAD_REQUEST",
    message: `Antall timer (${timer}) stemmer ikke med tidsrommet ${fraTid}–${tilTid} (forventet ${forventet.toFixed(
      2,
    )} t). Juster fra/til eller antall.`,
  });
}

/**
 * V0 (Kenneth 2026-12-02, B93): attestert eller erstattet rad er låst for telefonens synk —
 * arbeideren må be attestanten sende dagen tilbake. `syncBatch` skriver aldri om, sletter eller
 * nullstiller en slik rad (timer, tillegg, maskin).
 */
const LAASTE_ATTESTERT_STATUSER = ["attestert", "erstattet"] as const;
function erLaastRad(status: string | null): boolean {
  return status === "attestert" || status === "erstattet";
}

/**
 * W-B93 (Kenneth 2026-12-02, B93 + B118): felles vakt i arbeiderens rad-prosedyrer — en
 * attestert eller erstattet linje kan verken endres, slettes eller få vedlegg av arbeideren,
 * fra PC eller telefon. `hel: true` når sletting av hele dagen eller jobben treffer en låst
 * linje. Attestantens prosedyrer (retur, gjenåpning, retting) kaller den ikke.
 */
function krevIkkeLaast(rader: { attestertStatus: string | null }[], opts: { hel?: boolean } = {}): void {
  if (!rader.some((r) => erLaastRad(r.attestertStatus))) return;
  throw opts.hel
    ? nokkelFeil(
        "PRECONDITION_FAILED",
        "Dagen eller jobben har en attestert linje. Be attestanten sende dagen tilbake for redigering.",
        "timer.feil.harAttestertLinje",
      )
    : nokkelFeil(
        "PRECONDITION_FAILED",
        "Linja er attestert. Be attestanten sende dagen tilbake for redigering.",
        "timer.feil.linjeAttestert",
      );
}

/**
 * W-B93 jobbnivå: en jobb (kort) med én attestert linje — timer, maskin, tillegg eller vare —
 * endres, flyttes eller deles ikke av arbeideren. Samme telling som slettevakten (`hentKortInnhold`):
 * erstattede rader er spor etter rettinger og teller ikke.
 */
async function krevJobbIkkeLaast(
  tx: Prisma.TransactionClient | PrismaClientTimer,
  sheetId: string,
  kortId: string,
): Promise<void> {
  const kort = await hentKortInnhold(tx, sheetId, kortId);
  if (kort.attestert) krevIkkeLaast([{ attestertStatus: "attestert" }], { hel: true });
}

/**
 * W-B93 RETUR runde 28 (B118: «vi kan ikke redigere et kort uten at vi risikerer å måtte røre et
 * attestert kort»): eieren legger ikke ny linje på et kort som har en låst linje. Gjelder bare en
 * OPPGITT kort-id (web «+» på kortet); uten id står regel 3 uendret (kjent rest, M1). Vare er
 * unntaket: `vareforbruk.opprett` sender kortet varen havner i (også regel 3, M2 + M1 RETUR 3). Attestantens
 * vei på en annens sendte dag (`sedelForNyLinje`/`krevAttestantNyLinje`) er uendret.
 */
export async function krevNyLinjeKortAapen(
  tx: Prisma.TransactionClient | PrismaClientTimer,
  userId: string,
  sheet: { id: string; userId: string },
  kortIder: (string | null | undefined)[],
): Promise<void> {
  if (sheet.userId !== userId) return;
  for (const kortId of new Set(kortIder.filter((k): k is string => !!k))) {
    await krevJobbIkkeLaast(tx, sheet.id, kortId);
  }
}

/**
 * M2 RETUR vilkår 3 (B118; Kenneth 2026-12-02 «Vi mangler dette på telefon»): synken legger aldri
 * en NY linje på et kort med en attestert linje — samme regel som web-mutasjonene
 * (`krevNyLinjeKortAapen`). Ny = id-en finnes ikke på serveren. Kortet regnes som `hentKortInnhold`
 * (timer, maskin, tillegg, vare). Maskin og tillegg uten egen kort-id følger timeradens kort (fra
 * payloaden, ellers serverens rad).
 * Linjene som stoppes, meldes i `hoppetOver` (timer) og `hoppetOverRader` (tillegg, maskin), så
 * telefonen speiler serverens dag — aldri stille tap. Utlegg har ingen slik kanal og er ikke med.
 * En kladd kan ikke ha attesterte linjer (B118 sperrer gjenåpning), så den slås ikke opp.
 */
export async function nyeLinjerPaaStengtKort(
  tx: Prisma.TransactionClient,
  sheet: { id: string; status: string } | null,
  lokal: {
    timer: { id: string; kortId?: string | null }[];
    tillegg: { id: string; kortId?: string | null; sheetTimerId?: string | null }[];
    maskiner: { id: string; kortId?: string | null; sheetTimerId?: string | null }[];
  },
): Promise<{ timer: Set<string>; tillegg: Set<string>; maskin: Set<string> }> {
  const ut = { timer: new Set<string>(), tillegg: new Set<string>(), maskin: new Set<string>() };
  if (!sheet || sheet.status === "draft") return ut;
  const timerKort = new Map(lokal.timer.map((t) => [t.id, t.kortId ?? null]));
  // Timeraden tillegget/maskinen henger på kan stå bare på serveren (ikke i payloaden).
  const mangler = [...lokal.tillegg, ...lokal.maskiner]
    .filter((r) => !r.kortId && r.sheetTimerId && !timerKort.has(r.sheetTimerId))
    .map((r) => r.sheetTimerId!);
  if (mangler.length) {
    const rader = await tx.sheetTimer.findMany({ where: { sheetId: sheet.id, id: { in: mangler } }, select: { id: true, kortId: true } });
    for (const r of rader) timerKort.set(r.id, r.kortId);
  }
  const kortFor = (r: { kortId?: string | null; sheetTimerId?: string | null }) =>
    r.kortId ?? (r.sheetTimerId ? timerKort.get(r.sheetTimerId) ?? null : null);
  const ider = (rader: { id: string }[]) => ({ sheetId: sheet.id, id: { in: rader.map((r) => r.id) } });
  const [finnesT, finnesTl, finnesM] = await Promise.all([
    lokal.timer.length ? tx.sheetTimer.findMany({ where: ider(lokal.timer), select: { id: true } }) : [],
    lokal.tillegg.length ? tx.sheetTillegg.findMany({ where: ider(lokal.tillegg), select: { id: true } }) : [],
    lokal.maskiner.length ? tx.sheetMachine.findMany({ where: ider(lokal.maskiner), select: { id: true } }) : [],
  ]);
  const finnes = new Set([...finnesT, ...finnesTl, ...finnesM].map((r) => r.id));
  const nye: { type: "timer" | "tillegg" | "maskin"; id: string; kort: string | null }[] = [
    ...lokal.timer.map((t) => ({ type: "timer" as const, id: t.id, kort: t.kortId ?? null })),
    ...lokal.tillegg.map((t) => ({ type: "tillegg" as const, id: t.id, kort: kortFor(t) })),
    ...lokal.maskiner.map((m) => ({ type: "maskin" as const, id: m.id, kort: kortFor(m) })),
  ].filter((n) => !finnes.has(n.id) && n.kort);
  const stengte = new Set<string>();
  for (const kortId of new Set(nye.map((n) => n.kort!))) {
    if ((await hentKortInnhold(tx, sheet.id, kortId)).attestert) stengte.add(kortId);
  }
  for (const n of nye) if (stengte.has(n.kort!)) ut[n.type].add(n.id);
  return ut;
}

/**
 * PK6 — hodet `DailySheet.pauseMin` = Σ aktive rad.pauseMin, utledet server-side
 * etter hver radskriving. ÉN kilde; ingen klient skriver hodet direkte. Kjøres i
 * samme tx som radskrivingen, og speiles til mobil ved pull. `erstattet`-rader
 * (firma-admin rediger-historikk) teller ikke.
 */
async function synkroniserHodePause(
  tx: Prisma.TransactionClient,
  sheetId: string,
): Promise<void> {
  const agg = await tx.sheetTimer.aggregate({
    where: { sheetId, attestertStatus: { not: "erstattet" } },
    _sum: { pauseMin: true },
  });
  // Bumper `updatedAt` samtidig (subsumerer touchSedel i radskrive-stiene) så
  // mobil pull ser endringen i én skriving.
  await tx.dailySheet.update({
    where: { id: sheetId },
    data: { pauseMin: agg._sum.pauseMin ?? 0, updatedAt: new Date() },
  });
}

/**
 * V19.5 (A-4) — attester-vakt. Attesteringen BLOKKERES så lenge en sedel har en
 * uavklart overlapp (`konfliktVentendeSiden` satt / forslag finnes). Lederen ser
 * forslaget og blokkeringen (C-2); utveien er retur, aldri attestering av et sett
 * arbeideren ikke har valgt. Delt helper begge attesteringsveiene kaller (M13:
 * `attesterRader` og `attester`), FØR `status: "accepted"` skrives — så regelen
 * finnes ett sted og kan ikke divergere.
 */
async function krevIngenUavklartOverlapp(
  prismaTimer: PrismaClientTimer,
  sheetIds: readonly string[],
): Promise<void> {
  if (sheetIds.length === 0) return;
  const uavklart = await prismaTimer.dailySheet.findFirst({
    where: { id: { in: Array.from(sheetIds) }, konfliktVentendeSiden: { not: null } },
    select: { id: true },
  });
  if (uavklart) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message:
        "Arbeideren har en uavklart overlapp mellom PC og mobil — avvent eller returner sedelen",
    });
  }
}

/** En synket timer-rad, redusert til feltene reise-behandlingen leser. */
type SynkTimerRad = {
  id: string;
  lonnsartId: string;
  byggeplassId?: string | null;
  erReise?: boolean;
  reiseRetning?: "ut" | "retur" | null;
  reiseOppmotestedId?: string | null;
  reiseKjoretidMin?: number | null;
  reiseAvstandM?: number | null;
  reiseKilde?: "matrise" | "manuell" | "overforing" | null;
  reiseRegel?: unknown;
  tidKilde?: "stempel" | "utledet" | "manuell" | null;
};

/**
 * LAG 2 (C1/C2/C3) — bygg reise-sporet for alle timer-rader på én sedel.
 *
 * K5 «mottak med sporbarhet»: sendte klienten erReise EKSPLISITT, valideres
 * invariantene (C2) og matrise-rader kontrolleres mot cellen (C3, reiseAvvik) —
 * men ingenting regnes om. Sendte den IKKE erReise (overgangsperioden), UTLEDES
 * flagget fra samme regel som backfillen (presisering 2), med null-spor.
 *
 * Returnerer et kart rad-id → felter, eller en navngitt feil (C2-brudd) som
 * kalleren bruker til å avvise HELE sedelen (resten av synken går gjennom).
 */
async function byggReiseFelterForSynk(
  rader: SynkTimerRad[],
  sedelByggeplassId: string | null,
  ktx: ErReiseKontekst,
  lonnsartNavnMap: Map<string, string>,
  gyldigeOppmotesteder: Set<string>,
): Promise<
  | { ok: true; felter: Map<string, ReiseFelter> }
  | { ok: false; feilmelding: string }
> {
  // Forhånds-hent matrisecellene for eksplisitte matrise-rader (C3). Ett oppslag
  // mot kjernen, aldri N — cellen bor i reisetid_matrise (public-schema).
  const matriseNokler = new Map<
    string,
    { oppmotestedId: string; byggeplassId: string }
  >();
  for (const r of rader) {
    if (r.erReise === true && r.reiseKilde === "matrise") {
      const bygg = r.byggeplassId ?? sedelByggeplassId ?? null;
      if (r.reiseOppmotestedId && bygg) {
        matriseNokler.set(`${r.reiseOppmotestedId}::${bygg}`, {
          oppmotestedId: r.reiseOppmotestedId,
          byggeplassId: bygg,
        });
      }
    }
  }
  const celleMap = new Map<
    string,
    { avstandM: number | null; kjoretidMin: number }
  >();
  if (matriseNokler.size > 0) {
    const celler = await prisma.reisetidMatrise.findMany({
      where: {
        OR: Array.from(matriseNokler.values()).map((n) => ({
          oppmotestedId: n.oppmotestedId,
          byggeplassId: n.byggeplassId,
        })),
      },
      select: { oppmotestedId: true, byggeplassId: true, avstandM: true, kjoretidMin: true },
    });
    for (const c of celler) {
      celleMap.set(`${c.oppmotestedId}::${c.byggeplassId}`, {
        avstandM: c.avstandM,
        kjoretidMin: c.kjoretidMin,
      });
    }
  }

  // L2 6b: overføringer kontrolleres mot OppmotestedAvstand (kontor↔kontor)
  // eller samme matrisecelle som over (kontor × byggeplass). Ett oppslag hver.
  const kontorNokler = new Map<string, { fra: string; til: string }>();
  const overforingNokkel = new Map<string, ReturnType<typeof overforingKontrollNokkel>>();
  const ekstraMatrise = new Map<string, { oppmotestedId: string; byggeplassId: string }>();
  for (const r of rader) {
    if (r.erReise !== true || r.reiseKilde !== "overforing") continue;
    const rute = lesOverforingRute(r.reiseRegel);
    if (!rute) continue;
    const n = overforingKontrollNokkel(rute, r.byggeplassId ?? sedelByggeplassId ?? null);
    overforingNokkel.set(r.id, n);
    if (n?.type === "kontor") kontorNokler.set(`${n.fra}::${n.til}`, n);
    if (n?.type === "matrise") {
      const k = `${n.oppmotestedId}::${n.byggeplassId}`;
      if (!celleMap.has(k)) ekstraMatrise.set(k, n);
    }
  }
  if (ekstraMatrise.size > 0) {
    const celler = await prisma.reisetidMatrise.findMany({
      where: { OR: Array.from(ekstraMatrise.values()) },
      select: { oppmotestedId: true, byggeplassId: true, avstandM: true, kjoretidMin: true },
    });
    for (const c of celler) {
      celleMap.set(`${c.oppmotestedId}::${c.byggeplassId}`, {
        avstandM: c.avstandM,
        kjoretidMin: c.kjoretidMin,
      });
    }
  }
  const kontorCelleMap = new Map<string, { avstandM: number | null; kjoretidMin: number | null }>();
  if (kontorNokler.size > 0) {
    const par = await prisma.oppmotestedAvstand.findMany({
      where: {
        OR: Array.from(kontorNokler.values()).map((n) => ({
          fraOppmotestedId: n.fra,
          tilOppmotestedId: n.til,
        })),
      },
      select: { fraOppmotestedId: true, tilOppmotestedId: true, avstandM: true, kjoretidMin: true },
    });
    for (const p of par) {
      kontorCelleMap.set(`${p.fraOppmotestedId}::${p.tilOppmotestedId}`, {
        avstandM: p.avstandM,
        kjoretidMin: p.kjoretidMin,
      });
    }
  }

  const felter = new Map<string, ReiseFelter>();
  for (const r of rader) {
    if (r.erReise === undefined) {
      // Overgangsperioden: klienten sendte ikke flagget → utled fra lønnsarten
      // (samme regel som backfillen). Ingen klassifisering fra arbeideren → spor
      // er null, reiseAvvik null (ikke kontrollerbart uten snapshot).
      // O25: grenen gjelder bare gamle app-bygg som ikke sender flagget; den eneste
      // som fortsatt gjetter reise fra lønnsarten. Fjernes når alle har fått OTA.
      const navn = lonnsartNavnMap.get(r.lonnsartId) ?? "";
      felter.set(r.id, {
        erReise: utledErReise(r.lonnsartId, navn, ktx),
        reiseRetning: null,
        reiseOppmotestedId: null,
        reiseKjoretidMin: null,
        reiseAvstandM: null,
        reiseKilde: null,
        reiseRegel: null,
        tidKilde: r.tidKilde ?? null,
        reiseAvvik: null,
      });
      continue;
    }

    // Eksplisitt erReise: C2-validering.
    const invariantInput: ReiseRadInvariantInput = {
      erReise: r.erReise,
      reiseRetning: r.reiseRetning ?? null,
      reiseKilde: r.reiseKilde ?? null,
      reiseOppmotestedId: r.reiseOppmotestedId ?? null,
      reiseKjoretidMin: r.reiseKjoretidMin ?? null,
      reiseAvstandM: r.reiseAvstandM ?? null,
      reiseRegel: r.reiseRegel ?? null,
    };
    const feil = validerReiseInvarianter(invariantInput, gyldigeOppmotesteder);
    if (feil) return { ok: false, feilmelding: feil };

    // C3-kontroll for matrise-rader (varsel, ingen omregning).
    let reiseAvvik: boolean | null = null;
    if (r.erReise && r.reiseKilde === "matrise") {
      const bygg = r.byggeplassId ?? sedelByggeplassId ?? null;
      const celle =
        r.reiseOppmotestedId && bygg
          ? celleMap.get(`${r.reiseOppmotestedId}::${bygg}`) ?? null
          : null;
      reiseAvvik = beregnReiseAvvik(
        { avstandM: r.reiseAvstandM ?? null, kjoretidMin: r.reiseKjoretidMin ?? null },
        celle,
      );
    }
    if (r.erReise && r.reiseKilde === "overforing") {
      const n = overforingNokkel.get(r.id) ?? null;
      const celle =
        n?.type === "kontor"
          ? kontorCelleMap.get(`${n.fra}::${n.til}`) ?? null
          : n?.type === "matrise"
            ? celleMap.get(`${n.oppmotestedId}::${n.byggeplassId}`) ?? null
            : null;
      // Uoppnåelig/ukjent celle (null/-1) gir ingen kontroll — ikke et avvik.
      reiseAvvik =
        celle && celle.kjoretidMin != null && celle.kjoretidMin >= 0
          ? beregnReiseAvvik(
              { avstandM: r.reiseAvstandM ?? null, kjoretidMin: r.reiseKjoretidMin ?? null },
              { avstandM: celle.avstandM, kjoretidMin: celle.kjoretidMin },
            )
          : null;
    }

    felter.set(r.id, {
      erReise: r.erReise,
      reiseRetning: r.reiseRetning ?? null,
      reiseOppmotestedId: r.reiseOppmotestedId ?? null,
      reiseKjoretidMin: r.reiseKjoretidMin ?? null,
      reiseAvstandM: r.reiseAvstandM ?? null,
      reiseKilde: r.reiseKilde ?? null,
      reiseRegel: r.reiseRegel ?? null,
      tidKilde: r.tidKilde ?? null,
      reiseAvvik,
    });
  }
  return { ok: true, felter };
}

async function sjekkAldersgrense(
  organizationId: string,
  status: string,
  dato: Date,
): Promise<void> {
  if (status !== "draft") return; // Kun draft har alders-grense
  const setting = await prisma.organizationSetting.findUnique({
    where: { organizationId },
    select: { timerLockEtterDager: true },
  });
  const grense = setting?.timerLockEtterDager;
  if (grense === null || grense === undefined) return; // null = ingen grense

  const naa = new Date();
  const dagerSiden = Math.floor((naa.getTime() - dato.getTime()) / (1000 * 60 * 60 * 24));
  if (dagerSiden > grense) {
    // M1 regel 1: samme tekst som før, nå med i18n-nøkkel (telefonens synk viser den).
    throw nokkelFeil(
      "PRECONDITION_FAILED",
      `Dagsseddel er låst — eldre enn ${grense} dager (firma-policy)`,
      "timer.feil.eldreEnnGrense",
      { grense },
    );
  }
}

/**
 * M1 regel 2 (B90 ja; Kenneth 2026-12-02 «Vi mangler dette på telefon»): ÉN kontroll før dagen
 * sendes — `send` (PC) og `syncBatch` (telefonen). Minst én timerrad; i prosjektkort-modus har
 * hver jobb «Hva gjorde du?» (`jobberSomManglerBeskrivelse`). Leser serverens rader (i synken:
 * etter skrivingen, inni tx-en → avvisning ruller tilbake).
 */
async function kontrollerSending(
  pt: PrismaTimerKlient,
  sheet: { id: string; organizationId: string },
): Promise<void> {
  const antallTimerRader = await pt.sheetTimer.count({ where: { sheetId: sheet.id } });
  if (antallTimerRader === 0) {
    throw nokkelFeil(
      "BAD_REQUEST",
      "Dagsseddel må ha minst én timer-rad før den kan sendes",
      "timer.feil.minstEnTimerRad",
    );
  }
  // Plan § 8.22 L2 (Kenneth 2026-11-21): i prosjektkort-modus sendes ikke dagen før hver
  // jobb har «Hva gjorde du?». R33-B (Kenneth 2026-12-03): kravet gjelder pr. kombinasjon
  // (prosjekt + effektiv byggeplass + underprosjekt) — et kort som arver den førende teksten
  // sperrer ikke. Dagskort-modus (Kenneth 2026-12-06 «Web og server krever ikke beskrivelse i
  // dagskort-modus, mens telefonen gjør det. -> krev beskrivelse»): telefonens regel for hele
  // dagen (`dagskortRaderSomManglerBeskrivelse`) — én tekst pr. kombinasjon, aldri reise. Gjelder
  // også rader fra før kravet; klientene åpner raden som mangler.
  const modus = await prisma.organizationSetting.findUnique({
    where: { organizationId: sheet.organizationId },
    select: { timerRegistreringsmodus: true },
  });
  const rader = await pt.sheetTimer.findMany({
    where: { sheetId: sheet.id },
    select: {
      id: true,
      kortId: true,
      projectId: true,
      erReise: true,
      attestertStatus: true,
      beskrivelse: true,
      byggeplassId: true,
      externalCostObjectId: true,
      fraTid: true,
    },
    orderBy: { createdAt: "asc" },
  });
  const { byggeplass: sedelByggeplass } = await lastSedelKortKontekst(pt, sheet.id);
  const antall =
    lesTimerModus(modus?.timerRegistreringsmodus) === "prosjektkort"
      ? jobberSomManglerBeskrivelse(rader, sedelByggeplass).length
      : dagskortRaderSomManglerBeskrivelse(rader, sedelByggeplass).length;
  if (antall > 0) {
    throw nokkelFeil(
      "BAD_REQUEST",
      `Mangler beskrivelse på ${antall} jobb(er) — fyll inn «Hva gjorde du?» før dagen sendes`,
      "timer.feil.manglerBeskrivelseSend",
      { antall },
    );
  }
}

/**
 * M1 regel 5: ny sending etter retur — returnerte linjer går til «venter» (pending) så lederen
 * kan attestere på nytt; attesterte beholdes. Audit-feltene nullstilles (sporet står i Activity).
 * Felles for `send` og `syncBatch`.
 */
/** Har synken latt attestert tillegg eller maskin stå? (Feltet sendes bare da.) */
function harHoppedeRader(h: { tillegg: string[]; maskin: string[] } | undefined): h is { tillegg: string[]; maskin: string[] } {
  return !!h && h.tillegg.length + h.maskin.length > 0;
}

async function nullstillReturnerte(pt: PrismaTimerKlient, sheetId: string): Promise<void> {
  const data = { attestertStatus: "pending", attestertAvUserId: null, attestertVed: null };
  await pt.sheetTimer.updateMany({ where: { sheetId, attestertStatus: "returnert" }, data });
  await pt.sheetTillegg.updateMany({ where: { sheetId, attestertStatus: "returnert" }, data });
  await pt.sheetMachine.updateMany({ where: { sheetId, attestertStatus: "returnert" }, data });
}

/**
 * M1 regel 3 (B90 ja) for synken: samme regel som `krevFravaerInnenforTak` — en synk som ØKER
 * fravær med tak og etterlater dagen over taket, avvises (tx rulles tilbake). En synk som
 * senker fraværet, eller en dag uten fravær med tak, godtas.
 */
async function krevSynkFravaerInnenforTak(
  pt: PrismaTimerKlient,
  sheet: { id: string; organizationId: string; dato: Date },
  foerRader: NormtakGrunnlagRad[],
): Promise<void> {
  const { dagsnorm } = await hentEffektivArbeidstid(sheet.organizationId, sheet.dato);
  if (!(dagsnorm > 0)) return;
  const foer = vurderFravaerNormtak({ dagsnorm, rader: foerRader });
  const etterRader = await lastNormtakRader(pt, sheet.id, sheet.organizationId);
  const v = vurderFravaerNormtak({ dagsnorm, rader: etterRader });
  if (!erNormtakBrudd(v) || v.fravaerMedTak <= foer.fravaerMedTak + 0.001) return;
  const tekst = normtakBruddTekst(v, dagsnorm, normtakArtNavn(etterRader));
  throw nokkelFeil("BAD_REQUEST", `Fraværet er over dagsnormen: ${tekst}`, "timer.feil.fravaerOverNorm", { tekst });
}

// T7-2c1: snapshot-helpers for audit-log ved rediger og splitt.
// Reduserer Prisma-rad til ren JSON-serialiserbar payload (Decimal → number).
// Returtype matcher Prisma.InputJsonValue så payload kan brukes direkte i activity.create.
type TimerSnapshot = {
  id: string;
  projectId: string | null;
  lonnsartId: string;
  aktivitetId: string;
  externalCostObjectId: string | null;
  byggeplassId: string | null;
  fraTid: string | null;
  tilTid: string | null;
  timer: number | null;
  parentRadId: string | null;
};
type TilleggSnapshot = {
  id: string;
  projectId: string | null;
  tilleggId: string;
  antall: number | null;
  kommentar: string | null;
  parentRadId: string | null;
};
type MaskinSnapshot = {
  id: string;
  projectId: string;
  externalCostObjectId: string | null;
  vehicleId: string;
  byggeplassId: string | null;
  fraTid: string | null;
  tilTid: string | null;
  timer: number | null;
  mengde: number | null;
  enhet: string | null;
  parentRadId: string | null;
};

type TimerRow = {
  id: string;
  projectId: string | null;
  lonnsartId: string;
  aktivitetId: string;
  externalCostObjectId: string | null;
  byggeplassId: string | null;
  fraTid: string | null;
  tilTid: string | null;
  timer: Prisma.Decimal;
  parentRadId: string | null;
};
type TilleggRow = {
  id: string;
  projectId: string | null;
  tilleggId: string;
  antall: Prisma.Decimal;
  kommentar: string | null;
  parentRadId: string | null;
};
type MaskinRow = {
  id: string;
  projectId: string;
  externalCostObjectId: string | null;
  vehicleId: string;
  byggeplassId: string | null;
  fraTid: string | null;
  tilTid: string | null;
  timer: Prisma.Decimal;
  mengde: Prisma.Decimal | null;
  enhet: string | null;
  parentRadId: string | null;
};

function snapshotTimer(r: TimerRow): TimerSnapshot {
  return {
    id: r.id,
    projectId: r.projectId,
    lonnsartId: r.lonnsartId,
    aktivitetId: r.aktivitetId,
    externalCostObjectId: r.externalCostObjectId,
    byggeplassId: r.byggeplassId,
    fraTid: r.fraTid,
    tilTid: r.tilTid,
    timer: Number(r.timer),
    parentRadId: r.parentRadId,
  };
}
function snapshotTillegg(r: TilleggRow): TilleggSnapshot {
  return {
    id: r.id,
    projectId: r.projectId,
    tilleggId: r.tilleggId,
    antall: Number(r.antall),
    kommentar: r.kommentar,
    parentRadId: r.parentRadId,
  };
}
function snapshotMaskin(r: MaskinRow): MaskinSnapshot {
  return {
    id: r.id,
    projectId: r.projectId,
    externalCostObjectId: r.externalCostObjectId,
    vehicleId: r.vehicleId,
    byggeplassId: r.byggeplassId,
    fraTid: r.fraTid,
    tilTid: r.tilTid,
    timer: Number(r.timer),
    mengde: r.mengde === null ? null : Number(r.mengde),
    enhet: r.enhet,
    parentRadId: r.parentRadId,
  };
}

// ============================================================================
//  ORDRE 2 STEG 1 — uke-nivå overtidsgrunnlag for attestert-snapshot.
//
//  Fabels krav (D2): ved attestering skrives et ETTERPRØVBART grunnlag for
//  overtidsvarselet attestanten handlet på — norm for uken, sum ordinært, sum
//  overtid, beregnet vs. valgt. Samme tidspunkt/mønster som pris-snapshotet.
//  Ren beregning: leser ukens ikke-erstattede rader (org-isolert) + effektiv
//  dagsnorm, rører ALDRI lonnsartId. attestertSnapshot er Json? → migreringsfri.
// ============================================================================

/** Legg n dager til en ISO-dato (YYYY-MM-DD) i UTC. */
function leggTilDagerIso(iso: string, n: number): string {
  const [aar, mnd, dag] = iso.split("-").map(Number);
  const d = new Date(Date.UTC(aar ?? 1970, (mnd ?? 1) - 1, dag ?? 1));
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Mandagens ISO-dato for uken en gitt dato faller i (UTC). */
function mandagIso(dato: Date): string {
  const d = new Date(
    Date.UTC(dato.getUTCFullYear(), dato.getUTCMonth(), dato.getUTCDate()),
  );
  const dag = d.getUTCDay(); // 0=søndag, 1=mandag
  const diff = dag === 0 ? -6 : 1 - dag;
  d.setUTCDate(d.getUTCDate() + diff);
  return d.toISOString().slice(0, 10);
}

type PrismaTimerKlient =
  | Prisma.TransactionClient
  | typeof import("@sitedoc/db-timer").prismaTimer;

async function byggUkeOvertidsgrunnlag(
  prismaTimer: PrismaTimerKlient,
  organizationId: string,
  userId: string,
  dato: Date,
): Promise<Overtidsgrunnlag> {
  return (await lastUkeOvertid(prismaTimer, organizationId, userId, dato)).grunnlag;
}

/** A4: ukeregnestykket for én ansatt og uke, slik attesteringen viser det. */
export interface UkeInfo {
  /** Mandagen (ISO). */
  ukestart: string;
  regnestykke: Ukeregnestykke;
  /** Alle arbeidsdager (man–fre med norm) er sendt eller attestert, eller uka er over. */
  komplett: boolean;
  /** Arbeidsdagene uten sendt eller attestert dagsseddel (ISO). */
  manglerDager: string[];
  /**
   * Ukeraden (Kenneth 2026-12-18 «"1 av 5 arbeidsdager registrert"»): arbeidsdagene i uka (man–fre
   * med norm, samme grunnlag som ukenormen) og hvor mange av dem som har dagsseddel, uansett status.
   */
  arbeidsdager: number;
  registrerteDager: number;
}

/** Dagens dato i Norge (ISO) — avgjør om uka er over. */
function idagOslo(): string {
  return new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Oslo" });
}

/**
 * Ukens overtidsgrunnlag + radene det er regnet av (ordre d2a: leserne peker ut
 * radene ukeavviket gjelder).
 *
 * A4 (plan § 4.17 del B, B85 ja; retter AM12): mandag–søndag, uten reise, og bare
 * dager som er sendt eller attestert — samme dager attesteringen viser. Ukeregnestykket
 * (`beregnUkeregnestykke`) er det samme skjermen viser og snapshotet fryser.
 */
export async function lastUkeOvertid(
  prismaTimer: PrismaTimerKlient,
  organizationId: string,
  userId: string,
  dato: Date,
): Promise<{
  grunnlag: Overtidsgrunnlag;
  uke: UkeInfo;
  rader: UkeAvvikRadInput[];
  dagsnorm: Map<string, number>;
}> {
  const ukestart = mandagIso(dato);
  const ukeslutt = leggTilDagerIso(ukestart, 6); // søndag

  // H1a (B79/B86): dagens norm for ukens sju dager — lørdag/søndag 0 uten firmaets norm,
  // helligdag og firma-fri 0, halvdag timene sine. Ukenormen summerer bare man–fre
  // (Kenneth 2026-12-06: «en uke kan ikke øke»); helgenormen virker bare på dagen.
  const dagsnormMap = new Map<string, number>();
  await Promise.all(
    [0, 1, 2, 3, 4, 5, 6].map(async (i) => {
      const iso = leggTilDagerIso(ukestart, i);
      const eff = await hentEffektivArbeidstid(
        organizationId,
        new Date(`${iso}T00:00:00.000Z`),
      );
      dagsnormMap.set(iso, dagensNormAv(eff).norm);
    }),
  );
  const uke = beregnUkenorm(ukestart, (iso) => dagsnormMap.get(iso) ?? 0);
  const ukeVindu = {
    gte: new Date(`${ukestart}T00:00:00.000Z`),
    lte: new Date(`${ukeslutt}T23:59:59.999Z`),
  };

  // Ukens aktive timer-rader for brukeren (org-isolert, ikke-erstattet) på sendte og
  // attesterte dager. Utkast og returnerte dager er «dager som mangler» (B53 A).
  const [rader, sedlerIUka] = await Promise.all([
    prismaTimer.sheetTimer.findMany({
      where: {
        attestertStatus: { not: "erstattet" },
        sheet: { organizationId, userId, status: { in: ["sent", "accepted"] }, dato: ukeVindu },
      },
      select: {
        id: true,
        fraTid: true,
        createdAt: true,
        timer: true,
        erReise: true,
        sheet: { select: { dato: true } },
        lonnsart: { select: { overtidsnivaa: true, type: true } },
      },
    }),
    // Alle statuser: «registrert» teller enhver seddel; «sendt» (komplett/mangler) bare sent/accepted.
    prismaTimer.dailySheet.findMany({
      where: { organizationId, userId, dato: ukeVindu },
      select: { dato: true, status: true },
    }),
  ]);

  // F-F1 (kort-id-spec § 11.10.4): fravær er ikke arbeid, men fyller dagens norm i
  // ukesummen (aldri mer) — derfor gruppert pr. dato med datoens dagsnorm.
  const perDato = new Map<string, OvertidRad[]>();
  const avvikRader: UkeAvvikRadInput[] = [];
  for (const r of rader) {
    const iso = r.sheet.dato.toISOString().slice(0, 10);
    const liste = perDato.get(iso) ?? [];
    const rad = {
      timer: Number(r.timer),
      overtidsnivaa: r.lonnsart?.overtidsnivaa ?? null,
      // V1: reise holdes utenfor overtidsgrunnlaget.
      erReise: r.erReise,
      erFravaer: erFravaerArt(r.lonnsart),
    };
    liste.push(rad);
    perDato.set(iso, liste);
    avvikRader.push({ ...rad, id: r.id, dato: iso, fraTid: r.fraTid, createdAt: r.createdAt });
  }
  const dager = [...perDato].map(([iso, liste]) => ({ dato: iso, dagsnorm: dagsnormMap.get(iso) ?? 0, rader: liste }));
  const regnestykke = beregnUkeregnestykke(dager, uke.norm);
  const grunnlag = beregnUkeOvertidsgrunnlag(dager, uke.norm);

  // B53 A: uka er komplett når alle arbeidsdager (man–fre med norm) er sendt eller
  // attestert, eller uka er over.
  const iso = (d: { dato: Date }) => d.dato.toISOString().slice(0, 10);
  const sendt = new Set(sedlerIUka.filter((d) => d.status === "sent" || d.status === "accepted").map(iso));
  const registrert = new Set(sedlerIUka.map(iso));
  const arbeidsdagListe = uke.perDag.filter((d) => d.dagsnorm > 0);
  const manglerDager = arbeidsdagListe.filter((d) => !sendt.has(d.dato)).map((d) => d.dato);
  const arbeidsdager = arbeidsdagListe.length;
  const registrerteDager = arbeidsdagListe.filter((d) => registrert.has(d.dato)).length;
  const komplett = manglerDager.length === 0 || idagOslo() > ukeslutt;
  return {
    // A4 RETUR vilkår 2: `komplett` og dagene som mangler fryses sammen med regnestykket.
    grunnlag: { ...grunnlag, ukeregnestykke: regnestykke, ukeKomplett: komplett, ukeManglerDager: manglerDager },
    uke: { ukestart, regnestykke, komplett, manglerDager, arbeidsdager, registrerteDager },
    rader: avvikRader,
    dagsnorm: dagsnormMap,
  };
}

/** Det frosne ukegrunnlaget på en ferdig attestert sedel (detaljen). */
type FrossetUke = { grunnlag: Overtidsgrunnlag | null; uke: FrossetUkeregnestykke | null };

/**
 * Ordre d2a / A4: pr. sedel id-ene til radene ukevarselet peker på (bare sedelens egne
 * rader) og ukeregnestykket. Én lasting pr. (firma, ansatt, uke). Linjene pekes ut først
 * når uka er komplett (B53 A). `frosset` lar detaljen bruke frosset regnestykke på ferdig
 * attestert sedel; snapshots fra før A4 har bare grunnlaget og pekes ut som før.
 */
async function hentUkeAvvikRadIder(
  prismaTimer: PrismaTimerKlient,
  sedler: ReadonlyArray<{ id: string; organizationId: string; userId: string; dato: Date; timer: ReadonlyArray<{ id: string }> }>,
  frosset?: (sheetId: string) => FrossetUke | null,
): Promise<{ ider: Map<string, string[]>; uke: Map<string, UkeInfo> }> {
  const uker = new Map<string, Promise<Awaited<ReturnType<typeof lastUkeOvertid>>>>();
  const ider = new Map<string, string[]>();
  const ukeInfo = new Map<string, UkeInfo>();
  await Promise.all(
    sedler.map(async (s) => {
      const nokkel = `${s.organizationId}:${s.userId}:${mandagIso(s.dato)}`;
      let uke = uker.get(nokkel);
      if (!uke) {
        uke = lastUkeOvertid(prismaTimer, s.organizationId, s.userId, s.dato);
        uker.set(nokkel, uke);
      }
      const u = await uke;
      const f = frosset?.(s.id) ?? null;
      const dagsnorm = (iso: string) => u.dagsnorm.get(iso) ?? 0;
      const egne = new Set(s.timer.map((r) => r.id));
      // A4 RETUR vilkår 2: et frosset regnestykke brukes bare når uka var komplett da det
      // ble fryst. Ellers regnes uka live, som i lista — samme regnestykke begge steder.
      const fryst = f?.uke?.komplett ? f.uke : null;
      const alle = fryst
        ? ukevarselRader(u.rader, fryst.regnestykke, dagsnorm)
        : f?.grunnlag && !f.uke
          ? ukeAvvikRader(u.rader, f.grunnlag, dagsnorm)
          : u.uke.komplett
            ? ukevarselRader(u.rader, u.uke.regnestykke, dagsnorm)
            : [];
      ider.set(s.id, alle.filter((id) => egne.has(id)));
      ukeInfo.set(s.id, fryst ? { ...u.uke, regnestykke: fryst.regnestykke, komplett: true, manglerDager: fryst.manglerDager } : u.uke);
    }),
  );
  return { ider, uke: ukeInfo };
}

// ---------------------------------------------------------------------------
//  Ordre d2a — felles berikelse for attesteringens tre lesere
// ---------------------------------------------------------------------------

type RadMedKort = {
  id: string;
  parentRadId?: string | null;
  byggeplassId?: string | null;
  externalCostObjectId?: string | null;
};
type TimerRadForBerikelse = RadMedKort & {
  sheetId: string;
  kortId: string | null;
  projectId: string | null;
  timer: Prisma.Decimal | number;
  erReise: boolean;
  attestertStatus: string | null;
};
type MaskinRadForBerikelse = RadMedKort & {
  sheetId: string;
  kortId: string | null;
  sheetTimerId: string | null;
  vehicleId: string;
};

interface KortBerikelse {
  sted: KortStedNavn;
  utstyr: UtstyrOppslag;
  varer: Map<string, SedelVare[]>;
  rettede: Map<string, RettetFelt[]>;
  ukeAvvik: Map<string, string[]>;
  /** A4: ukeregnestykket pr. sedel (samme objekt for sedlene i samme uke). */
  uke: Map<string, UkeInfo>;
}

/** Ett batchet oppslag for alle sedlene leseren gir tilbake. */
async function lastKortBerikelse(
  ctx: {
    prisma: typeof prisma;
    prismaTimer: PrismaTimerKlient;
    prismaMaskin: Parameters<typeof hentUtstyrOppslag>[0];
    prismaVarelager: Parameters<typeof hentVarerForSedler>[0];
  },
  sedler: ReadonlyArray<{
    id: string;
    organizationId: string;
    userId: string;
    dato: Date;
    byggeplassId?: string | null;
    timer: ReadonlyArray<TimerRadForBerikelse>;
    tillegg: ReadonlyArray<RadMedKort>;
    maskiner: ReadonlyArray<MaskinRadForBerikelse>;
  }>,
  frosset?: (sheetId: string) => FrossetUke | null,
): Promise<KortBerikelse> {
  const [sted, utstyr, varer, rettede, ukeAvvik] = await Promise.all([
    hentKortStedNavn(
      ctx.prisma,
      sedler.map((s) => ({
        organizationId: s.organizationId,
        byggeplassId: s.byggeplassId ?? null,
        rader: [...s.timer, ...s.tillegg, ...s.maskiner],
      })),
    ),
    hentUtstyrOppslag(ctx.prismaMaskin, sedler.flatMap((s) => s.maskiner.map((m) => m.vehicleId))),
    hentVarerForSedler(ctx.prismaVarelager, sedler),
    hentRettedeFelter(
      ctx.prismaTimer,
      ctx.prisma,
      sedler.flatMap((s) => [
        ...s.timer.map((rad) => ({ type: "timer" as const, rad })),
        ...s.tillegg.map((rad) => ({ type: "tillegg" as const, rad })),
        ...s.maskiner.map((rad) => ({ type: "maskin" as const, rad })),
      ]),
      new Map(sedler.map((s) => [s.id, s.userId])),
    ),
    hentUkeAvvikRadIder(ctx.prismaTimer, sedler, frosset),
  ]);
  return { sted, utstyr, varer, rettede, ukeAvvik: ukeAvvik.ider, uke: ukeAvvik.uke };
}

/**
 * Navn på byggeplass/underprosjekt + rettede felter. Bare nye felt.
 * `navnSynlig = false` (ordre d2b-3): raden står på et prosjekt brukeren ikke har tilgang til —
 * navnene sendes ikke (id-ene står, som før).
 */
function berikRad<R extends RadMedKort>(b: KortBerikelse, rad: R, navnSynlig = true) {
  const sted = navnSynlig ? stedFelter(b.sted, rad) : { byggeplassNavn: null, underprosjekt: null };
  return { ...rad, ...sted, rettedeFelter: b.rettede.get(rad.id) ?? [] };
}

/** Som berikRad + maskinens enhet og «mangler påkrevd timerad» (R24). */
function berikMaskinRad<R extends MaskinRadForBerikelse>(
  b: KortBerikelse,
  rad: R,
  timer: ReadonlyArray<TimerRadForBerikelse>,
  navnSynlig = true,
) {
  const utleieEnhet = b.utstyr.utleieEnhet.get(rad.vehicleId) ?? null;
  const manglerTimerad =
    maskinKreverTimerad(utleieEnhet) &&
    !erGyldigTimeradKobling(
      { sheetId: rad.sheetId, kortId: rad.kortId, sheetTimerId: rad.sheetTimerId },
      timer.map((t) => ({
        id: t.id,
        sheetId: t.sheetId,
        kortId: t.kortId,
        projectId: t.projectId,
        timer: Number(t.timer),
        erReise: t.erReise,
        attestertStatus: t.attestertStatus,
      })),
    );
  return { ...berikRad(b, rad, navnSynlig), utleieEnhet, manglerTimerad };
}

/** Rekkefølgen radene vises i (ordre d2a): fraTid, så opprettet. */
const RAD_REKKEFOLGE = [{ fraTid: "asc" as const }, { createdAt: "asc" as const }];


// `byggHistorikkPost` (T7-2b-oppfølger: snapshot av raden som flyttes ut ved retting, i SAMME
// transaksjon som endringen) og `byggSlettePost` (R1 b3 / SL1: markøren `hendelse: "slettet"`)
// bor i services/timer/slettespor.ts, delt med vare-ruten.

// ---------------------------------------------------------------------------
//  Ordre d2a — retting på stedet (redigerSedelRader valg (a), rettRadFelt)
// ---------------------------------------------------------------------------

type LagretRad = { id: string; sheetId: string; parentRadId: string | null };

/** Sammenlignbar verdi: Decimal og tall-strenger som tall, utelatt som null. */
function radVerdi(v: unknown): string | number | boolean | null {
  if (v === undefined || v === null) return null;
  if (typeof v === "number" || typeof v === "boolean") return v;
  if (typeof v === "string") return v;
  const n = Number(String(v));
  return Number.isFinite(n) ? n : String(v);
}

/** Endrer `data` noe på den lagrede raden? Bare feltene i `data` sammenlignes. */
function radErEndret(foer: object, data: Record<string, unknown>): boolean {
  const f = foer as Record<string, unknown>;
  return Object.keys(data).some((k) => radVerdi(f[k]) !== radVerdi(data[k]));
}

interface RadPlan<E extends LagretRad, D> {
  oppdater: { foer: E; data: D }[];
  opprett: { data: D; parentRadId: string | null; originalId: string | null }[];
  uendret: E[];
  slett: E[];
}

function planleggRadType<E extends LagretRad, D extends Record<string, unknown>>(
  eks: readonly E[],
  nye: readonly { originalId: string | null; data: D }[],
): RadPlan<E, D> {
  const brukt = new Set<string>();
  const perId = new Map(eks.map((r) => [r.id, r]));
  const plan: RadPlan<E, D> = { oppdater: [], opprett: [], uendret: [], slett: [] };
  for (const n of nye) {
    const foer = n.originalId ? perId.get(n.originalId) : undefined;
    if (foer && !brukt.has(foer.id)) {
      brukt.add(foer.id);
      if (radErEndret(foer, n.data)) plan.oppdater.push({ foer, data: n.data });
      else plan.uendret.push(foer);
    } else {
      // Ny rad, eller en ekstra del av samme original (deling i klienten).
      plan.opprett.push({ data: n.data, parentRadId: n.originalId, originalId: n.originalId });
    }
  }
  plan.slett = eks.filter((r) => !brukt.has(r.id));
  return plan;
}

type MaskinLagret = LagretRad & { sheetTimerId: string | null; kortId: string | null; vehicleId: string };
type TimerLagret = LagretRad & {
  kortId: string | null;
  projectId: string | null;
  timer: Prisma.Decimal | number;
  erReise: boolean;
  attestertStatus: string | null;
};

/** Plan for redigerSedelRader valg (a): hva som oppdateres, opprettes, slettes. */
function planleggRedigering<
  T extends TimerLagret,
  Ti extends LagretRad,
  M extends MaskinLagret,
  DT extends Record<string, unknown>,
  DTi extends Record<string, unknown>,
  DM extends Record<string, unknown> & { vehicleId: string; kortId: string | null },
>(inn: {
  eksTimer: readonly T[];
  eksTillegg: readonly Ti[];
  eksMaskin: readonly M[];
  nyeTimer: readonly { originalId: string | null; data: DT }[];
  nyeTillegg: readonly { originalId: string | null; data: DTi }[];
  nyeMaskin: readonly { originalId: string | null; data: DM }[];
}) {
  const timer = planleggRadType(inn.eksTimer, inn.nyeTimer);
  const tillegg = planleggRadType(inn.eksTillegg, inn.nyeTillegg);
  const maskinPlan = planleggRadType(inn.eksMaskin, inn.nyeMaskin);
  const slettet = new Set(timer.slett.map((r) => r.id));
  const maskinPerId = new Map(inn.eksMaskin.map((r) => [r.id, r]));
  const kobling = (id: string | null | undefined) => (id && !slettet.has(id) ? id : null);
  // HM70: deler av en maskinrad arver originalens kobling.
  const maskin = {
    ...maskinPlan,
    opprett: maskinPlan.opprett.map((n) => ({
      ...n,
      sheetTimerId: kobling(n.originalId ? maskinPerId.get(n.originalId)?.sheetTimerId : null),
    })),
  };
  return { timer, tillegg, maskin, eksTimer: inn.eksTimer };
}

/**
 * Ordre d2c-1 (R24 ved føring på PC, spec § 12.6 «Sperren ved føring»): en oppgitt
 * kobling må alltid være gyldig (også for døgn-maskin). Mangler den, kobles maskinen
 * automatisk i transaksjonen (w9-tillegget, `koblMaskinerTilJobb`). Gir timeradens kort-id (K6) når maskinen er koblet,
 * ellers null. Bare web kaller veiene som bruker den — syncBatch er uendret.
 */
async function krevKoblingVedFoering(
  prismaTimer: PrismaTimerKlient,
  prismaMaskin: Parameters<typeof hentUtstyrOppslag>[0],
  m: { sheetId: string; projectId: string; vehicleId: string; sheetTimerId: string | null },
): Promise<{ kortId: string | null } | null> {
  const utstyr = await hentUtstyrOppslag(prismaMaskin, [m.vehicleId]);
  const navn = utstyr.navn.get(m.vehicleId) ?? m.vehicleId;
  // w9-tillegget: uten oppgitt kobling kobler `koblMaskinerTilJobb` maskinen i
  // transaksjonen (jobb uten arbeid avvises der).
  if (!m.sheetTimerId) return null;
  const t = await prismaTimer.sheetTimer.findUnique({
    where: { id: m.sheetTimerId },
    select: { id: true, sheetId: true, kortId: true, projectId: true, timer: true, erReise: true, attestertStatus: true },
  });
  const gyldig =
    !!t &&
    t.sheetId === m.sheetId &&
    t.projectId === m.projectId &&
    erGyldigTimeradKobling(
      { sheetId: m.sheetId, kortId: t.kortId, sheetTimerId: t.id },
      [{ ...t, timer: Number(t.timer) }],
    );
  if (!t || !gyldig) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `Maskinen «${navn}» kan bare stå på en timerad med arbeid i samme prosjekt på denne dagsseddelen.`,
    });
  }
  return { kortId: t.kortId };
}

/**
 * Ordre d2c-1: maskinene på en timerad som krever timerad (R24), med navn.
 * Døgn-maskiner gis ikke tilbake — de kan stå uten timerad.
 */
async function maskinerSomKreverRaden(
  prismaTimer: PrismaTimerKlient,
  prismaMaskin: Parameters<typeof hentUtstyrOppslag>[0],
  sheetId: string,
  sheetTimerId: string,
): Promise<{ alle: string[]; krever: Array<{ id: string; navn: string }> }> {
  const koblede = await prismaTimer.sheetMachine.findMany({
    where: { sheetId, sheetTimerId },
    select: { id: true, vehicleId: true },
    orderBy: { createdAt: "asc" },
  });
  if (koblede.length === 0) return { alle: [], krever: [] };
  const utstyr = await hentUtstyrOppslag(prismaMaskin, koblede.map((m) => m.vehicleId));
  return {
    alle: koblede.map((m) => m.id),
    krever: koblede
      .filter((m) => maskinKreverTimerad(utstyr.utleieEnhet.get(m.vehicleId) ?? null))
      .map((m) => ({ id: m.id, navn: utstyr.navn.get(m.vehicleId) ?? m.vehicleId })),
  };
}

/**
 * w15f (LØSNING GODKJENT (a)): en reise med koblet maskin eller vare kan ikke bytte prosjekt.
 * Varen ville stått koblet til en rad på et annet prosjekt (`gyldigVareRad` sjekker ikke
 * `erReise`), og maskinen følger bare raden innen samme prosjekt. Ingen stille endring:
 * kallet avvises med navnene, som R24.
 */
async function krevIngenKoblingVedProsjektbytte(
  ctx: Pick<InnloggetCtx, "prismaTimer" | "prismaMaskin" | "prismaVarelager">,
  sheetId: string,
  sheetTimerId: string,
  /**
   * RETUR 2 R3: målet for flyttingen — «Uten prosjekt» får sin egen tekst. Utelatt = prosjekt (som før).
   * RETUR 4 R11: «arbeid» = en arbeidsrad til et annet prosjekt (egen tekst, ikke «Reisen har …»).
   */
  maal: "prosjekt" | "utenProsjekt" | "arbeid" = "prosjekt",
): Promise<void> {
  const [maskiner, varer] = await Promise.all([
    ctx.prismaTimer.sheetMachine.findMany({
      where: { sheetId, sheetTimerId },
      select: { vehicleId: true },
      orderBy: { createdAt: "asc" },
    }),
    ctx.prismaVarelager.vareforbruk.findMany({
      where: { dagsseddelId: sheetId, sheetTimerId },
      select: { vare: { select: { navn: true } } },
      orderBy: { createdAt: "asc" },
    }),
  ]);
  if (maskiner.length === 0 && varer.length === 0) {
    if (maal === "utenProsjekt") await krevIngenTilleggVedUtenProsjekt(ctx.prismaTimer, sheetId, sheetTimerId);
    return;
  }
  const utstyr = await hentUtstyrOppslag(ctx.prismaMaskin, maskiner.map((m) => m.vehicleId));
  const liste = (navn: string[]) => navn.map((n) => `«${n}»`).join(", ");
  const deler = [
    ...(maskiner.length > 0
      ? [`${maskiner.length === 1 ? "maskinen" : "maskinene"} ${liste(maskiner.map((m) => utstyr.navn.get(m.vehicleId) ?? m.vehicleId))}`]
      : []),
    ...(varer.length > 0 ? [`${varer.length === 1 ? "varen" : "varene"} ${liste(varer.map((v) => v.vare.navn))}`] : []),
  ];
  if (maal === "utenProsjekt") {
    // RETUR 2 R3 (testfunn 4): målet er «Uten prosjekt», ikke et annet prosjekt. Parameteren er bare
    // navnene, så teksten kan oversettes (`timer.reise.kobletHindrerUtenProsjekt`).
    throw nokkelFeil(
      "BAD_REQUEST",
      `Reisen har ${deler.join(" og ")} koblet til seg og kan ikke flyttes til «Uten prosjekt». Flytt koblingen til en timerad i jobben, eller fjern den først.`,
      "timer.reise.kobletHindrerUtenProsjekt",
      { koblet: [...maskiner.map((m) => utstyr.navn.get(m.vehicleId) ?? m.vehicleId), ...varer.map((v) => v.vare.navn)].map((n) => `«${n}»`).join(", ") },
    );
  }
  if (maal === "arbeid") {
    throw nokkelFeil(
      "BAD_REQUEST",
      `Timeraden har ${deler.join(" og ")} koblet til seg og kan ikke flyttes til et annet prosjekt. Flytt koblingen til en annen timerad, eller fjern den først.`,
      "timer.arbeid.kobletHindrerProsjektbytte",
      { koblet: [...maskiner.map((m) => utstyr.navn.get(m.vehicleId) ?? m.vehicleId), ...varer.map((v) => v.vare.navn)].map((n) => `«${n}»`).join(", ") },
    );
  }
  throw new TRPCError({
    code: "BAD_REQUEST",
    message: `Reisen har ${deler.join(" og ")} koblet til seg og kan ikke flyttes til et annet prosjekt. Flytt koblingen til en timerad i jobben, eller fjern den først.`,
  });
}

/**
 * RETUR 4 R8 (Kenneth 2026-11-29: «Ja, alle tre»): en reise med koblet tillegg som føres mot et
 * prosjekt («Prosjekt», «Prosjekt og timerad»), kan ikke flyttes til «Uten prosjekt» — avvises med
 * navnene, som maskin/vare. KØ V5 (Kenneth 2026-11-30: «ja», «b»): «Valgfritt»-tillegg sperrer ikke,
 * de følger reisen (`tilleggFoelgerUtenProsjekt`); blandet sperrer (`tilleggSomSperrerUtenProsjekt`).
 * Erstattede tillegg teller ikke. Utlegget følger med (`utleggFoelgerUtenProsjekt`).
 */
async function krevIngenTilleggVedUtenProsjekt(
  prismaTimer: PrismaTimerKlient,
  sheetId: string,
  sheetTimerId: string,
): Promise<void> {
  const tillegg = await prismaTimer.sheetTillegg.findMany({
    where: { sheetId, sheetTimerId, NOT: { attestertStatus: "erstattet" } },
    select: { tillegg: { select: { navn: true, prosjektkrav: true } } },
    orderBy: { createdAt: "asc" },
  });
  const sperrer = tilleggSomSperrerUtenProsjekt(tillegg.map((t) => t.tillegg));
  if (sperrer.length === 0) return;
  const koblet = sperrer.map((t) => `«${t.navn}»`).join(", ");
  throw nokkelFeil(
    "BAD_REQUEST",
    `Reisen har tillegg som føres mot et prosjekt (${koblet}), og kan ikke flyttes til «Uten prosjekt». Flytt dem til en annen timerad i jobben, eller fjern dem først. Et «Valgfritt»-tillegg følger reisen.`,
    "timer.reise.tilleggHindrerUtenProsjekt",
    { koblet },
  );
}

/**
 * KØ V5 (Kenneth 2026-11-30: «b»): reisen flyttes til «Uten prosjekt» → koblede «Valgfritt»-tillegg
 * følger med og beholder koblingen; prosjekt, byggeplass, underprosjekt og kort-id nulles (CHECK
 * `sheet_tillegg_uten_prosjekt_chk`). Andre typer har sperret før (`krevIngenTilleggVedUtenProsjekt`).
 * Attestert og erstattet står på prosjektet og mister koblingen (S5, som `tilleggUtleggFoelgerProsjekt`).
 */
async function tilleggFoelgerUtenProsjekt(
  tx: Prisma.TransactionClient,
  a: { sheetId: string; sheetTimerId: string },
): Promise<void> {
  const hvor = { sheetId: a.sheetId, sheetTimerId: a.sheetTimerId, projectId: { not: null } };
  const laast = ["attestert", "erstattet"];
  await tx.sheetTillegg.updateMany({ where: { ...hvor, attestertStatus: { in: laast } }, data: { sheetTimerId: null } });
  await tx.sheetTillegg.updateMany({
    // NULL-status er åpen (som maskinen): `notIn` alene tar ikke med NULL.
    where: { ...hvor, OR: [{ attestertStatus: null }, { attestertStatus: { notIn: laast } }] },
    data: { projectId: null, utenProsjekt: true, byggeplassId: null, externalCostObjectId: null, kortId: null },
  });
}

/**
 * RETUR 4 R8/R9: reisen flyttes til «Uten prosjekt» → koblede utlegg følger med til null.
 * Byggeplass, underprosjekt og kort-id nulles (CHECK `sheet_utlegg_uten_prosjekt_chk`); koblingen står.
 */
async function utleggFoelgerUtenProsjekt(
  tx: Prisma.TransactionClient,
  a: { sheetId: string; sheetTimerId: string },
): Promise<void> {
  await tx.sheetUtlegg.updateMany({
    where: { sheetId: a.sheetId, sheetTimerId: a.sheetTimerId },
    data: { projectId: null, byggeplassId: null, externalCostObjectId: null, kortId: null },
  });
}

/**
 * Runde 6 (Kenneth 2026-11-27: «Varer, utlegg, tillegg … disse må knyttes til menneskets
 * timer · reisetid og knyttes til prosjekt»; gjelder dagskort). Timeraden et tillegg eller
 * utlegg står på: samme sedel, samme prosjekt, ikke erstattet. Arbeid OG reise godtas (svar 3)
 * — raden trenger ikke arbeid, i motsetning til maskinen (`krevKoblingVedFoering`).
 */
async function krevTimeradForTilleggUtlegg(
  prismaTimer: PrismaTimerKlient,
  a: { sheetId: string; projectId: string | null; sheetTimerId: string; hva: "Tillegget" | "Utlegget" },
): Promise<void> {
  const t = await prismaTimer.sheetTimer.findUnique({
    where: { id: a.sheetTimerId },
    select: { sheetId: true, projectId: true, attestertStatus: true, erReise: true, utenProsjekt: true },
  });
  // RETUR 4 R9 (Kenneth 2026-11-29: «Ja, alle tre»): et utlegg uten prosjekt står bare på en
  // reise uten prosjekt (møte/kurs) — aldri på fravær, aldri ukoblet.
  if (a.projectId === null && !(t && t.sheetId === a.sheetId && t.projectId === null && t.erReise && t.utenProsjekt && t.attestertStatus !== "erstattet")) {
    throw utleggUtenProsjektFeil();
  }
  if (!t || t.sheetId !== a.sheetId || t.projectId !== a.projectId || t.attestertStatus === "erstattet") {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `${a.hva} kan bare stå på en timerad i samme prosjekt på denne dagsseddelen.`,
    });
  }
}

/**
 * Runde 6, ved føring (`tilfoyTilleggRad`/`tilfoyUtleggRad`, bare web kaller dem): oppgitt
 * timerad valideres i begge moduser. Runde 11 (Kenneth 2026-11-28: «diett og tillegg trenger i
 * utgangspunktet ikke en timerad», «Ja, valgfri»): uten timerad lagres raden med NULL, også i
 * dagskort-modus. Prosjektet er påkrevd av Zod.
 */
/**
 * Vedtak punkt 10, leveranse A (Kenneth 2026-11-28: «Andre trenger prosjekt og timerad»):
 * tilleggstypen med `prosjektkrav = "prosjekt_og_timerad"` avvises uten timerad når kallet kommer
 * fra dagskortets vindu på web (`fraDagskort`). Prosjektkortet og telefonen (`syncBatch`) sender
 * ikke flagget og er uendret. `sheetTimerId` er raden slik den blir lagret.
 */
async function krevTimeradForTilleggstype(
  prismaTimer: PrismaTimerKlient,
  args: { organizationId: string; tilleggId: string; sheetTimerId: string | null; fraDagskort?: boolean },
): Promise<void> {
  if (!args.fraDagskort || args.sheetTimerId) return;
  const type = await prismaTimer.tillegg.findFirst({
    where: { id: args.tilleggId, organizationId: args.organizationId },
    select: { prosjektkrav: true },
  });
  if (type && tilleggKreverTimerad(type.prosjektkrav)) {
    throw nokkelFeil(
      "BAD_REQUEST",
      "Dette tillegget føres mot en timerad. Velg timeraden det hører til.",
      "timer.tillegg.timeradPaakrevd",
    );
  }
}

/**
 * Vedtak punkt 10, leveranse B «Ingen» (Kenneth 2026-11-28: «Tillegg uten prosjekt kan være
 * knyttet til en kostnad på reise uten prosjekt»): et tillegg uten prosjekt må være av typen
 * «Valgfritt» (`ingen`) og står uten byggeplass og underprosjekt (CHECK `sheet_tillegg_uten_prosjekt_chk`).
 * KØ V5: timerad bare når den er en reise uten prosjekt på sedelen.
 */
async function krevGyldigTilleggUtenProsjekt(
  prismaTimer: PrismaTimerKlient,
  organizationId: string,
  tilleggId: string,
  rad: {
    utenProsjekt: boolean;
    byggeplassId?: string | null;
    externalCostObjectId?: string | null;
    sheetTimerId?: string | null;
    /** KØ V5: sedelen timeraden må stå på (påkrevd når `sheetTimerId` er satt). */
    sheetId?: string;
  },
): Promise<void> {
  if (!rad.utenProsjekt) return;
  const [type, timerad] = await Promise.all([
    prismaTimer.tillegg.findFirst({
      where: { id: tilleggId, organizationId },
      select: { prosjektkrav: true },
    }),
    // KØ V5 (Kenneth 2026-11-30: «b»): timeraden må være en reise uten prosjekt på samme sedel,
    // ikke erstattet (som utlegg i R9).
    rad.sheetTimerId && rad.sheetId
      ? prismaTimer.sheetTimer.findFirst({
          where: { id: rad.sheetTimerId, sheetId: rad.sheetId, attestertStatus: { not: "erstattet" } },
          select: { erReise: true, utenProsjekt: true },
        })
      : null,
  ]);
  const grunn = validerTilleggUtenProsjekt(rad, type?.prosjektkrav, timerad);
  if (grunn) throw nokkelFeil("BAD_REQUEST", TILLEGG_UTEN_PROSJEKT_MELDING[grunn], `timer.tillegg.${grunn}`);
}

/**
 * Leveranse B «Ingen»: føring av et tillegg uten prosjekt fra dagskortets vindu. Samme sperrer
 * som med prosjekt (låst sedel, aktiv Timer-modul, aldersgrense, firmaets katalog); typen må være
 * «Valgfritt», og raden lagres uten prosjekt, byggeplass og underprosjekt. KØ V5: timerad bare en
 * reise uten prosjekt.
 */
async function tilfoyTilleggUtenProsjekt(
  ctx: { prismaTimer: PrismaClientTimer },
  sheet: Awaited<ReturnType<typeof hentEgenDagsseddel>>,
  input: {
    sheetId: string;
    tilleggId: string;
    antall: number;
    kommentar?: string | null;
    byggeplassId?: string | null;
    externalCostObjectId?: string | null;
    sheetTimerId?: string | null;
    fraDagskort?: boolean;
  },
) {
  // «Bare i dagskortet» (som ved prosjektbytte i `oppdaterTilleggRad`): prosjektkortet og
  // telefonen fører aldri et tillegg uten prosjekt.
  if (!input.fraDagskort) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Et tillegg uten prosjekt kan bare føres i dagskortet.",
    });
  }
  if (!erRedigerbar(sheet.status)) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: `Dagsseddel er låst (status: ${sheet.status})` });
  }
  await krevTimerAktivert(sheet.organizationId);
  await sjekkAldersgrense(sheet.organizationId, sheet.status, sheet.dato);
  const tillegg = await ctx.prismaTimer.tillegg.findFirst({
    where: { id: input.tilleggId, organizationId: sheet.organizationId },
    select: { id: true },
  });
  if (!tillegg) throw new TRPCError({ code: "BAD_REQUEST", message: "Tillegg finnes ikke i firmaets katalog" });
  await krevGyldigTilleggUtenProsjekt(ctx.prismaTimer, sheet.organizationId, input.tilleggId, {
    utenProsjekt: true,
    byggeplassId: input.byggeplassId,
    externalCostObjectId: input.externalCostObjectId,
    sheetTimerId: input.sheetTimerId,
    sheetId: input.sheetId,
  });
  // Kenneth 2026-12-06 («Hvert tillegg står på en timerad» · «ja»): også uten prosjekt står tillegget
  // på en timerad — kursreisen (validert over). Ingen timerad avvises i dagskort-firma.
  await krevTimeradForTillegg(sheet.organizationId, input);
  const kortKontekst = await lastSedelKortKontekst(ctx.prismaTimer, input.sheetId);
  const [rad] = await ctx.prismaTimer.$transaction([
    ctx.prismaTimer.sheetTillegg.create({
      data: {
        sheetId: input.sheetId,
        projectId: null,
        utenProsjekt: true,
        tilleggId: input.tilleggId,
        antall: input.antall,
        kommentar: input.kommentar ?? null,
        // KØ V5 + 2026-12-06: koblet til en timerad uten prosjekt (validert over).
        sheetTimerId: input.sheetTimerId ?? null,
      },
    }),
    touchSedel(ctx.prismaTimer, input.sheetId),
  ]);
  const { kortIdFor } = await sikreKortId(ctx.prismaTimer, input.sheetId, { kontekst: kortKontekst });
  return { ...rad, kortId: kortIdFor.get(rad.id) ?? rad.kortId ?? null };
}

/** RETUR 4 R9: et utlegg uten prosjekt kan ikke få byggeplass, underprosjekt eller kort-id. */
function krevIngenStedUtenProsjekt(input: {
  byggeplassId?: string | null;
  externalCostObjectId?: string | null;
  kortId?: string | null;
}): void {
  if (input.byggeplassId || input.externalCostObjectId || input.kortId) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Et utlegg uten prosjekt har verken byggeplass eller underprosjekt.",
    });
  }
}

/** RETUR 4 R9: utlegg uten prosjekt som ikke står på en reise uten prosjekt. */
function utleggUtenProsjektFeil(): TRPCError {
  return nokkelFeil(
    "BAD_REQUEST",
    "Et utlegg uten prosjekt må stå på en reise uten prosjekt.",
    "timer.utlegg.utenProsjektKreverReise",
  );
}

async function krevTimeradVedFoering(
  prismaTimer: PrismaTimerKlient,
  input: { sheetId: string; projectId: string | null; sheetTimerId?: string | null },
  hva: "Tillegget" | "Utlegget",
): Promise<void> {
  if (!input.sheetTimerId) {
    if (input.projectId === null) throw utleggUtenProsjektFeil();
    return;
  }
  await krevTimeradForTilleggUtlegg(prismaTimer, {
    sheetId: input.sheetId,
    projectId: input.projectId,
    sheetTimerId: input.sheetTimerId,
    hva,
  });
}

/**
 * Retur 1 runde 6 («Ja, arv timeraden»): koblet tillegg/utlegg får timeradens underprosjekt,
 * uansett input. Ukoblet (prosjektkort, eldre rad) → input som før.
 */
async function medArvetTimeradEco<T extends { externalCostObjectId?: string | null }>(
  prismaTimer: PrismaTimerKlient,
  input: T,
  sheetTimerId: string | null | undefined,
): Promise<T> {
  const eco = await ecoForTimeradTilleggUtlegg(prismaTimer, sheetTimerId);
  return eco === undefined ? input : { ...input, externalCostObjectId: eco };
}

/** Runde 6, ved oppdatering: oppgitt id valideres mot radens prosjekt. Runde 11: null kobler fra. */
async function timeradVedOppdatering(
  prismaTimer: PrismaTimerKlient,
  rad: { sheetId: string; projectId: string | null },
  sheetTimerId: string | null,
  hva: "Tillegget" | "Utlegget",
): Promise<string | null> {
  await krevTimeradVedFoering(prismaTimer, { ...rad, sheetTimerId }, hva);
  return sheetTimerId;
}

/**
 * Runde 6, punkt 3 (svar 2 = alle stier): timerader som slettes → tillegg og utlegg på dem
 * mister koblingen i samme transaksjon og blir stående. No-op der kolonnen er NULL
 * (prosjektkort). Ingen peker viser til en rad som ikke finnes.
 */
async function nullTilleggUtleggKobling(
  tx: Prisma.TransactionClient,
  sheetId: string,
  timerIder: string[],
): Promise<void> {
  if (timerIder.length === 0) return;
  const hvor = { sheetId, sheetTimerId: { in: timerIder } };
  await tx.sheetTillegg.updateMany({ where: hvor, data: { sheetTimerId: null } });
  await tx.sheetUtlegg.updateMany({ where: hvor, data: { sheetTimerId: null } });
}

/** Runde 6, syncBatch: lagret timerad-kobling for tillegg og utlegg i payloaden. */
async function lesLagretTimerad(
  tx: Prisma.TransactionClient,
  sheetId: string,
  tilleggIder: string[],
  utleggIder: string[],
): Promise<Map<string, string | null>> {
  const [tillegg, utlegg] = await Promise.all([
    tilleggIder.length > 0
      ? tx.sheetTillegg.findMany({ where: { sheetId, id: { in: tilleggIder } }, select: { id: true, sheetTimerId: true } })
      : [],
    utleggIder.length > 0
      ? tx.sheetUtlegg.findMany({ where: { sheetId, id: { in: utleggIder } }, select: { id: true, sheetTimerId: true } })
      : [],
  ]);
  return new Map([...tillegg, ...utlegg].map((r) => [r.id, r.sheetTimerId]));
}

/**
 * Runde 6, syncBatch etter skrivingen: hver kobling på sedelen må peke på en timerad på
 * sedelen i samme prosjekt som ikke er erstattet. `oppgitte` (id-er klienten sendte kobling
 * for) avvises med BAD_REQUEST når den er ugyldig; en beholdt eller eldre kobling nulles.
 */
async function sikreTimeradKoblingEtterSync(
  tx: Prisma.TransactionClient,
  sheetId: string,
  oppgitte: string[],
): Promise<void> {
  const koblet = { sheetId, sheetTimerId: { not: null } };
  const sel = { id: true, sheetTimerId: true, projectId: true } as const;
  const [tillegg, utlegg] = await Promise.all([
    // W-B93: et attestert/erstattet tillegg skrives aldri av arbeiderens synk — heller ikke koblingen.
    tx.sheetTillegg.findMany({ where: { ...koblet, ...APEN_RAD }, select: sel }),
    tx.sheetUtlegg.findMany({ where: koblet, select: sel }),
  ]);
  if (tillegg.length === 0 && utlegg.length === 0) return;
  const timer = await tx.sheetTimer.findMany({
    where: { sheetId, attestertStatus: { not: "erstattet" } },
    select: { id: true, projectId: true, erReise: true, utenProsjekt: true },
  });
  const timerFor = new Map(timer.map((t) => [t.id, t]));
  // RETUR 4 R9 / KØ V5: uten prosjekt er tillegg og utlegg gyldige bare på en reise uten prosjekt.
  const ugyldig = (r: { sheetTimerId: string | null; projectId: string | null }) =>
    koblingUgyldig(r, r.sheetTimerId ? timerFor.get(r.sheetTimerId) : undefined);
  const oppgitt = new Set(oppgitte);
  if ([...tillegg, ...utlegg].some((r) => oppgitt.has(r.id) && ugyldig(r))) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Tillegg og utlegg kan bare stå på en timerad i samme prosjekt på denne dagsseddelen.",
    });
  }
  const nullTillegg = tillegg.filter(ugyldig).map((r) => r.id);
  const nullUtlegg = utlegg.filter(ugyldig).map((r) => r.id);
  if (nullTillegg.length > 0) {
    await tx.sheetTillegg.updateMany({ where: { id: { in: nullTillegg } }, data: { sheetTimerId: null } });
  }
  if (nullUtlegg.length > 0) {
    await tx.sheetUtlegg.updateMany({ where: { id: { in: nullUtlegg } }, data: { sheetTimerId: null } });
  }
}

/**
 * Runde 6: der en timerad går inn i en annen (sammenslåing, forslag som vinner), følger
 * tillegg og utlegg raden som står — som maskinen (Funn 5). Samme prosjekt i begge ender.
 */
async function flyttTilleggUtleggKobling(
  tx: Prisma.TransactionClient,
  sheetId: string,
  fraTimerIder: string[],
  tilTimerId: string,
): Promise<void> {
  if (fraTimerIder.length === 0) return;
  const hvor = { sheetId, sheetTimerId: { in: fraTimerIder } };
  await tx.sheetTillegg.updateMany({ where: hvor, data: { sheetTimerId: tilTimerId } });
  await tx.sheetUtlegg.updateMany({ where: hvor, data: { sheetTimerId: tilTimerId } });
}

/**
 * Runde 6, svar 1 (Kenneth: aldri sperre arbeid): timeraden bytter prosjekt → tillegg og
 * utlegg på raden følger til det nye prosjektet i samme transaksjon. Underprosjektet blir
 * timeradens (retur 1); byggeplass som ikke finnes i det nye prosjektet nullstilles; kort-id fylles på nytt
 * (`sikreKortId`, regel 3). Attestert tillegg står (S5) og mister koblingen i stedet, så
 * regelen «samme prosjekt» holder.
 */
async function tilleggUtleggFoelgerProsjekt(
  tx: Prisma.TransactionClient,
  a: { sheetId: string; sheetTimerId: string; projectId: string; organizationId: string },
): Promise<void> {
  // RETUR 4 R9: `not` alene tar ikke med NULL — utlegg uten prosjekt følger reisen tilbake til
  // prosjektet. KØ V5: tillegg uten prosjekt («Valgfritt» på reisen) likeså.
  const hvor = {
    sheetId: a.sheetId,
    sheetTimerId: a.sheetTimerId,
    OR: [{ projectId: { not: a.projectId } }, { projectId: null }],
  };
  const hvorUtlegg = hvor;
  const [tillegg, utlegg] = await Promise.all([
    tx.sheetTillegg.findMany({
      where: hvor,
      select: { id: true, attestertStatus: true, byggeplassId: true, externalCostObjectId: true },
    }),
    tx.sheetUtlegg.findMany({ where: hvorUtlegg, select: { id: true, byggeplassId: true, externalCostObjectId: true } }),
  ]);
  if (tillegg.length === 0 && utlegg.length === 0) return;
  const alle = [...tillegg, ...utlegg];
  // Retur 1 runde 6: underprosjektet er timeradens (allerede gyldig i det nye prosjektet).
  const [vaskBp, timeradEco] = await Promise.all([
    lagByggeplassVasker(alle.map((r) => r.byggeplassId)),
    ecoForTimeradTilleggUtlegg(tx, a.sheetTimerId),
  ]);
  const flytt = (r: { byggeplassId: string | null }) => ({
    projectId: a.projectId,
    byggeplassId: vaskBp(r.byggeplassId, a.projectId),
    externalCostObjectId: timeradEco ?? null,
    kortId: null,
  });
  for (const r of tillegg) {
    const laast = r.attestertStatus === "attestert" || r.attestertStatus === "erstattet";
    await tx.sheetTillegg.update({
      where: { id: r.id },
      data: laast ? { sheetTimerId: null } : { ...flytt(r), utenProsjekt: false },
    });
  }
  for (const r of utlegg) {
    await tx.sheetUtlegg.update({ where: { id: r.id }, data: flytt(r) });
  }
}

/**
 * R24 i attestantens retting (w9-tillegget): hvilke eksisterende maskinrader som
 * skal stå med gyldig kobling etter rettingen — endrede rader, og uendrede som
 * hadde en gyldig kobling før. `koblMaskinerTilJobb` kobler dem i transaksjonen
 * (nye rader legges til der). En uendret rad som var ukoblet før, røres ikke
 * (eldre data). Enheten vurderes av `koblMaskinerTilJobb`.
 */
async function maskinerSomSkalKobles(
  prismaTimer: PrismaTimerKlient,
  sheetId: string,
  plan: ReturnType<typeof planleggRedigering<TimerLagret, LagretRad, MaskinLagret, Record<string, unknown>, Record<string, unknown>, Record<string, unknown> & { vehicleId: string; kortId: string | null }>>,
): Promise<string[]> {
  if (plan.maskin.uendret.length === 0) return plan.maskin.oppdater.map((o) => o.foer.id);
  const ikkePending = await prismaTimer.sheetTimer.findMany({
    where: { sheetId, attestertStatus: { notIn: ["pending", "erstattet"] } },
    select: { id: true, sheetId: true, kortId: true, projectId: true, timer: true, erReise: true, attestertStatus: true },
  });
  const foer = [...plan.eksTimer, ...ikkePending].map((r) => ({
    id: r.id,
    sheetId: r.sheetId,
    kortId: r.kortId,
    projectId: r.projectId,
    timer: Number(r.timer),
    erReise: r.erReise,
    attestertStatus: r.attestertStatus,
  }));
  return [
    ...plan.maskin.oppdater.map((o) => o.foer.id),
    ...plan.maskin.uendret
      .filter((m) => erGyldigTimeradKobling({ sheetId, kortId: m.kortId, sheetTimerId: m.sheetTimerId }, foer))
      .map((m) => m.id),
  ];
}

/**
 * Bolk (g), 2026-07-09 — fra/til-gyldighet: når begge tider er satt, må til > fra.
 * Delt superRefine for timer- og maskin-rad-inputene (tilfoy + oppdater).
 */
/**
 * Kort-id-spec § 11.2/§ 11.4: skriveveier som tar fravær uten prosjekt. Prosjekt
 * er påkrevd som før, unntatt når `utenProsjekt` er satt — da skal det være tomt.
 * Eldre klient sender alltid prosjekt og aldri flagget (uendret kontrakt).
 */
const utenProsjektFelter = {
  projectId: z.string().uuid().nullable().optional(),
  utenProsjekt: z.boolean().optional(),
};

function refineProsjektEllerFravaer(
  val: { projectId?: string | null; utenProsjekt?: boolean },
  ctx: z.RefinementCtx,
): void {
  if (!val.utenProsjekt && !val.projectId) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: UTEN_PROSJEKT_MELDING.manglerProsjekt,
      path: ["projectId"],
    });
  }
}

/** § 11.2: lønnsarten må være fravær når flagget er satt (CHECK kan ikke lese den). */
function krevGyldigUtenProsjekt(rad: UtenProsjektRad, lonnsartType: string | null | undefined): void {
  const res = validerUtenProsjekt(rad, lonnsartType);
  if (!res.ok) {
    throw new TRPCError({ code: "BAD_REQUEST", message: UTEN_PROSJEKT_MELDING[res.grunn] });
  }
}

function refineFraForTil(
  val: { fraTid?: string | null; tilTid?: string | null },
  ctx: z.RefinementCtx,
): void {
  // Delt regel (@sitedoc/shared) — samme funksjon som syncBatch bruker (SYNC-2).
  if (!tilErEtterFra(val.fraTid, val.tilTid)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Til-tid må være etter fra-tid",
      path: ["tilTid"],
    });
  }
}

/**
 * Bolk (g), 2026-07-09 — overlapp-vakt: en arbeider kan ikke være to steder. To
 * TIMER-rader med begge tider satt kan ikke overlappe innen samme sheetId, PÅ
 * TVERS av prosjekt og ECO/underprosjekt (hard sperre — Kenneth 2026-07-09).
 * Berøring i endepunkt (12:00 slutt = 12:00 start) er IKKE overlapp. Rader uten
 * tider hoppes over; egen rad ekskluderes ved oppdatering. Kun ny/redigert rad
 * sjekkes — eksisterende overlapp retro-avvises ikke (samme scoping som B2).
 * Maskin-rader hører til en timer-rad og overlapp-sjekkes IKKE her.
 */
async function sjekkTimerOverlapp(
  prismaTimer:
    | Prisma.TransactionClient
    | typeof import("@sitedoc/db-timer").prismaTimer,
  sheetId: string,
  nyFra: string | null | undefined,
  nyTil: string | null | undefined,
  ekskluderRadId?: string,
): Promise<void> {
  if (!nyFra || !nyTil) return;
  const tx = prismaTimer as typeof import("@sitedoc/db-timer").prismaTimer;
  const andre = await tx.sheetTimer.findMany({
    where: {
      sheetId,
      attestertStatus: { not: "erstattet" },
      fraTid: { not: null },
      tilTid: { not: null },
      ...(ekskluderRadId ? { id: { not: ekskluderRadId } } : {}),
    },
    select: OVERLAPP_RAD_FELT,
  });
  // Delt regel (@sitedoc/shared) — samme overlapp-definisjon som syncBatch.
  const overlapp = finnOverlappendeTidsrom(nyFra, nyTil, andre);
  if (overlapp) {
    throw new TRPCError({ code: "BAD_REQUEST", message: await overlappMelding(overlapp, andre) });
  }
}

type JobbRad = Prisma.SheetTimerGetPayload<true>;
type JobbLonnsart = Parameters<typeof regnJobbTid>[0]["lonnsarter"][number] & { id: string };

/**
 * O5-fordelingen av en jobb (normal + overtid) på sedelens dag: `regnJobbTid` med firmaets
 * norm og pauseregel. Én kilde for `lagreJobbTid` og O20 (`flyttRad`) — ingen kopi av regelen.
 */
async function regnJobbTidPaaSedel<L extends JobbLonnsart>(
  sheet: { organizationId: string; dato: Date },
  a: {
    fraTid: string;
    tilTid: string;
    pauseMin: number;
    linje1Overtidsnivaa: number | null;
    /** Dagens andre rader (uten jobbens egne linjer). Reise teller ikke mot normen. */
    andre: readonly { id: string; fraTid: string | null; tilTid: string | null; pauseMin: number | null; erReise: boolean; lonnsartId: string }[];
    lonnsarter: readonly L[];
  },
) {
  const eff = await hentEffektivArbeidstid(sheet.organizationId, sheet.dato);
  const artFor = (id: string) => a.lonnsarter.find((l) => l.id === id) ?? null;
  return regnJobbTid({
    fraTid: a.fraTid,
    tilTid: a.tilTid,
    pauseMin: a.pauseMin,
    linje1Overtidsnivaa: a.linje1Overtidsnivaa,
    andreRader: a.andre
      .filter((r): r is typeof r & { fraTid: string; tilTid: string } => !!r.fraTid && !!r.tilTid)
      .map((r) => ({
        id: r.id,
        fraTid: r.fraTid,
        tilTid: r.tilTid,
        pauseMin: r.pauseMin ?? 0,
        erReise: r.erReise,
        overtidsnivaa: artFor(r.lonnsartId)?.overtidsnivaa ?? null,
      })),
    // H1a (HO9): dagens norm; kjent 0 (helg/helligdag) gir hele jobben som overtid.
    ...(() => {
      const d = dagensNormAv(eff);
      return d.kjent ? { norm: d.norm, normKjent: true } : { norm: d.norm > 0 ? d.norm : null };
    })(),
    lonnsarter: [...a.lonnsarter],
    pauseEtterTimer: eff.pauseEtterTimer,
    fastPauseFra: fastPauseFraFor(eff),
  });
}

/**
 * Skriver jobbens regnede linjer (`regnJobbTid`) i transaksjonen: linje 1 oppdateres, linje 2
 * oppdateres/opprettes, eller går når jobben ble én linje (maskinene følger linje 1, slettespor
 * på returnert dag). Varer på en slettet linje 2 flyttes av kalleren etter transaksjonen.
 * Delt av `lagreJobbTid` og O20 (`flyttRad`).
 */
/**
 * R1 (runde 1 timer, 2026-11-26): fordelingen for en ny jobb fra jobbskjemaet (`tilfoyTimerRad`
 * med `somJobb`). Samme kontroller og regel som `lagreJobbTid`: prosjektkort-modus, arbeid i et
 * nytt kort, arbeids-lønnsart, O5 (`regnJobbTidPaaSedel`). Ligger hele jobben over normen, får
 * linje 1 overtidsarten (gate 129 V1, som en ny jobb i `lagreJobbTid`).
 */
async function planleggNyJobb(
  ctx: { prisma: typeof prisma; prismaTimer: typeof import("@sitedoc/db-timer").prismaTimer },
  sheet: { id: string; organizationId: string; dato: Date },
  input: { kortId?: string | null; fraTid?: string | null; tilTid?: string | null; pauseMin?: number; lonnsartId: string; flyttRad?: unknown },
  erReise: boolean,
  utenProsjekt: boolean,
) {
  const avvis = (message: string): never => {
    throw new TRPCError({ code: "BAD_REQUEST", message });
  };
  if (erReise || utenProsjekt || input.flyttRad || !input.kortId || !input.fraTid || !input.tilTid) {
    return avvis("En ny jobb er arbeid med prosjekt, kort og Fra–til.");
  }
  const modus = await ctx.prisma.organizationSetting.findUnique({
    where: { organizationId: sheet.organizationId },
    select: { timerRegistreringsmodus: true },
  });
  if (lesTimerModus(modus?.timerRegistreringsmodus) !== "prosjektkort") {
    return avvis("Jobbskjemaet brukes bare når firmaet fører timer pr. prosjektkort.");
  }
  const dagensRader = await ctx.prismaTimer.sheetTimer.findMany({
    where: { sheetId: sheet.id, attestertStatus: { not: "erstattet" } },
  });
  if (jobbLinjerIKort(dagensRader, input.kortId).length > 0) {
    return avvis("Jobben har endret seg — last siden på nytt.");
  }
  const lonnsarter = await ctx.prismaTimer.lonnsart.findMany({
    where: { organizationId: sheet.organizationId },
    select: { id: true, navn: true, overtidsnivaa: true, aktiv: true, type: true, rekkefolge: true, satsEnhet: true, fravaerNormtak: true },
  });
  const art = lonnsarter.find((l) => l.id === input.lonnsartId);
  if (!art || harNormtak(art)) {
    return avvis("Jobbens lønnsart må være en arbeids-lønnsart. Reise og fravær føres for seg.");
  }
  const regnet = await regnJobbTidPaaSedel(sheet, {
    fraTid: input.fraTid,
    tilTid: input.tilTid,
    pauseMin: input.pauseMin ?? 0,
    linje1Overtidsnivaa: art.overtidsnivaa ?? null,
    andre: dagensRader,
    lonnsarter,
  });
  if (!regnet.ok) return avvis("Ugyldig tid.");
  const [l1, l2] = regnet.linjer as [JobbTidLinje, JobbTidLinje | undefined];
  return {
    l1,
    l2,
    linje1Lagres: regnet.helOvertid && regnet.overtidLonnsart ? regnet.overtidLonnsart.id : art.id,
    linje2Art: l2 ? (regnet.overtidLonnsart?.id ?? null) : null,
    helOvertid: regnet.helOvertid,
    overtidsnivaa: regnet.overtidsnivaa,
    overtidManglerArt: regnet.overtidManglerArt,
  };
}

async function skrivJobbLinjer(
  tx: Prisma.TransactionClient,
  a: {
    sheetId: string;
    sheetStatus: string;
    userId: string;
    kortId: string;
    rad1: JobbRad;
    rad2Foer: JobbRad | undefined;
    l1: JobbTidLinje;
    l2: JobbTidLinje | undefined;
    linje1Lagres: string;
    linje2Art: string | null;
  },
): Promise<string | null> {
  const { rad1, rad2Foer, l1, l2, linje2Art } = a;
  await tx.sheetTimer.update({
    where: { id: rad1.id },
    data: {
      lonnsartId: a.linje1Lagres,
      fraTid: l1.fraTid,
      tilTid: l1.tilTid,
      pauseMin: l1.pauseMin,
      timer: l1.timer,
    },
  });
  if (l2 && linje2Art) {
    if (rad2Foer) {
      await tx.sheetTimer.update({
        where: { id: rad2Foer.id },
        data: { lonnsartId: linje2Art, fraTid: l2.fraTid, tilTid: l2.tilTid, pauseMin: 0, timer: l2.timer },
      });
      return rad2Foer.id;
    }
    const ny = await tx.sheetTimer.create({
      data: {
        ...byggTimerRadData(
          a.sheetId,
          {
            projectId: rad1.projectId,
            byggeplassId: rad1.byggeplassId,
            lonnsartId: linje2Art,
            aktivitetId: rad1.aktivitetId,
            timer: l2.timer,
            fraTid: l2.fraTid,
            tilTid: l2.tilTid,
            pauseMin: 0,
            beskrivelse: rad1.beskrivelse,
            externalCostObjectId: rad1.externalCostObjectId,
            vehicleId: rad1.vehicleId,
          },
          false,
        ),
        kortId: a.kortId,
      },
    });
    return ny.id;
  }
  if (rad2Foer) {
    // Jobben ble én linje: linje 2 går, maskinene på den følger linje 1 (som fjernTimerRad,
    // men koblingen flyttes i stedet for å nulles — det er samme jobb).
    await tx.sheetMachine.updateMany({
      where: { sheetId: a.sheetId, sheetTimerId: rad2Foer.id },
      data: { sheetTimerId: rad1.id },
    });
    // Runde 6: tillegg og utlegg følger også linje 1.
    await flyttTilleggUtleggKobling(tx, a.sheetId, [rad2Foer.id], rad1.id);
    // SL1: linje 2 som går på en returnert dag, til historikken først.
    if (a.sheetStatus === "returned") {
      await skrivSlettespor(tx, [{ radType: "timer", rad: rad2Foer }], a.userId);
    }
    await tx.sheetTimer.delete({ where: { id: rad2Foer.id } });
  }
  return null;
}

/**
 * O20 (vedtak-timer-web § Reisevinduet pkt 26): flyttingen `tilfoyTimerRad` gjør med `flyttRad`.
 * Regnes av serveren med `finnKantFlytt` (samme regel som vinduet) og må være lik den klienten
 * sendte. Timer på en timebasert rad følger tiden (pausen står); km/dag-rader beholder timer.
 *
 * TILLEGG (Kenneth 2026-11-25 «ja, fordel normaltid og overtid på nytt»): står jobben som
 * normal + overtid (O5: to linjer, linje 2 på overtidsart, ingen attestert), regnes jobbens nye
 * Fra–til med O5-regelen (`regnJobbTidPaaSedel` → `regnJobbTid`) og skrives som `lagreJobbTid`
 * gjør (`skrivJobbLinjer`): overtid 0 → linje 2 går. Pausen står (summen av linjenes pause).
 */
async function planleggKantFlytt(
  prismaTimer: typeof import("@sitedoc/db-timer").prismaTimer,
  sheet: { organizationId: string; dato: Date },
  input: {
    sheetId: string;
    fraTid?: string | null;
    tilTid?: string | null;
    kortId?: string | null;
    reiseIKort?: boolean;
    flyttRad?: { radId: string; nyFra?: string; nyTil?: string };
    flyttKortId?: string;
    arbeidReiseRetning?: "ut" | "retur" | null;
  },
  erReise: boolean,
  sporRetning: string | null,
  /** RETUR 1 R2-2/R2-3: kontorreise og «Annet sted» — kanten reisen overlapper avgjør, ikke retningen. */
  friKant: boolean,
  /** RETUR 1 R2-3: «Annet sted» står på eget kort — jobben i kortet `flyttKortId` flyttes. */
  annetSted: boolean,
): Promise<{
  /** Kortet jobben står i (reisens kort, eller `flyttKortId` for «Annet sted»). */
  kortId: string;
  radId: string;
  foerFra: string;
  foerTil: string;
  nyFra: string;
  nyTil: string;
  timer: number | null;
  /** O5-jobb (normal + overtid): linjene skrives på nytt. null = bare kantraden flyttes. */
  fordel: {
    rad1: JobbRad;
    rad2Foer: JobbRad;
    l1: JobbTidLinje;
    l2: JobbTidLinje | undefined;
    linje1Lagres: string;
    linje2Art: string | null;
  } | null;
}> {
  const avvis = (message: string): never => {
    throw new TRPCError({ code: "BAD_REQUEST", message });
  };
  const f = input.flyttRad;
  if (!f) return avvis("Ingen flytting oppgitt");
  if (input.flyttKortId !== undefined && (!erReise || !annetSted)) {
    return avvis("Jobben i et annet kort flyttes bare for en reise til «Annet sted»");
  }
  // Kenneth 2026-12-08 (reise under terskel): en reise ført som arbeidstid (merket «Reise»,
  // `arbeidReiseRetning`) står i jobbens kort og flytter kanten som reisetid gjør — 07:00–07:04,
  // arbeid 07:04–15:00. En arbeidsrad uten merket flytter aldri jobben.
  const arbeidReise = !erReise && input.arbeidReiseRetning != null;
  const jobbKortId = input.flyttKortId ?? ((erReise && input.reiseIKort) || arbeidReise ? input.kortId : null);
  if (!(erReise || arbeidReise) || !jobbKortId) {
    return avvis("Jobben flyttes bare for en reise ført i jobbens kort");
  }
  // Kanten gir retningen: start = «Til byggeplass» (ut), slutt = «Fra byggeplass» (retur).
  const retning = f.nyFra !== undefined ? "ut" : "retur";
  const radRetning = erReise ? sporRetning : (input.arbeidReiseRetning ?? null);
  if (!friKant && radRetning != null && radRetning !== retning) {
    return avvis("Flyttingen gjelder ikke jobbens start eller slutt i dette kortet");
  }
  const rader = await prismaTimer.sheetTimer.findMany({
    where: { sheetId: input.sheetId },
    include: { lonnsart: { select: { satsEnhet: true, overtidsnivaa: true } } },
  });
  const plan = finnKantFlytt({
    reise: { fraTid: input.fraTid ?? null, tilTid: input.tilTid ?? null },
    retning,
    kortId: jobbKortId,
    rader: rader.map((r) => ({
      id: r.id,
      fraTid: r.fraTid,
      tilTid: r.tilTid,
      erReise: r.erReise,
      arbeidReise: !r.erReise && r.arbeidReiseRetning != null,
      kortId: r.kortId,
      attestertStatus: r.attestertStatus,
      timer: Number(r.timer),
    })),
  });
  const oppgitt = f.nyFra !== undefined ? { kant: "start", tid: f.nyFra } : { kant: "slutt", tid: f.nyTil };
  if (!plan || plan.radId !== f.radId || plan.kant !== oppgitt.kant || plan.tid !== oppgitt.tid) {
    return avvis("Flyttingen gjelder ikke jobbens start eller slutt i dette kortet");
  }
  const rad = rader.find((r) => r.id === plan.radId);
  if (!rad || !rad.fraTid || !rad.tilTid) return avvis("Jobben finnes ikke");
  const kant = {
    kortId: jobbKortId,
    radId: rad.id,
    foerFra: rad.fraTid,
    foerTil: rad.tilTid,
    nyFra: plan.kant === "start" ? plan.tid : rad.fraTid,
    nyTil: plan.kant === "slutt" ? plan.tid : rad.tilTid,
    timer: erTimebasert(rad.lonnsart?.satsEnhet) ? plan.radTimer : null,
  };

  // TILLEGG: O5-jobb (normal + overtid) fordeles på nytt.
  const aktive = rader.filter((r) => r.attestertStatus !== "erstattet");
  const linjer = jobbLinjerIKort(aktive, jobbKortId).sort(
    (a, b) => hhmmTilMin(a.fraTid ?? "00:00") - hhmmTilMin(b.fraTid ?? "00:00"),
  );
  const [r1, r2] = linjer as [JobbRad & (typeof rader)[number], (JobbRad & (typeof rader)[number]) | undefined];
  const erO5Jobb =
    linjer.length === 2 &&
    !!r2 &&
    !!r1.fraTid &&
    !!r1.tilTid &&
    !!r2.tilTid &&
    r2.fraTid === r1.tilTid &&
    r1.lonnsart?.overtidsnivaa == null &&
    r2.lonnsart?.overtidsnivaa != null &&
    !linjer.some((r) => r.attestertStatus === "attestert");
  if (!erO5Jobb || !r2 || !r1.fraTid || !r2.tilTid) return { ...kant, fordel: null };

  const lonnsarter = await prismaTimer.lonnsart.findMany({
    where: { organizationId: sheet.organizationId },
    select: {
      id: true,
      navn: true,
      overtidsnivaa: true,
      aktiv: true,
      type: true,
      rekkefolge: true,
      satsEnhet: true,
      fravaerNormtak: true,
    },
  });
  const regnet = await regnJobbTidPaaSedel(sheet, {
    fraTid: plan.kant === "start" ? plan.tid : r1.fraTid,
    tilTid: plan.kant === "slutt" ? plan.tid : r2.tilTid,
    pauseMin: (r1.pauseMin ?? 0) + (r2.pauseMin ?? 0),
    linje1Overtidsnivaa: null,
    // Den nye reisen står på dagen når O5 regner (reise teller ikke mot normen).
    andre: [
      ...aktive.filter((r) => r.id !== r1.id && r.id !== r2.id),
      { id: "__reise__", fraTid: input.fraTid ?? null, tilTid: input.tilTid ?? null, pauseMin: 0, erReise: true, lonnsartId: "" },
    ],
    lonnsarter,
  });
  if (!regnet.ok) return avvis("Flyttingen gir jobben ugyldig tid");
  const [l1, l2] = regnet.linjer as [JobbTidLinje, JobbTidLinje | undefined];
  return {
    ...kant,
    fordel: {
      rad1: r1,
      rad2Foer: r2,
      l1,
      l2,
      // Som `lagreJobbTid` (gate 129 V1): hele jobben over normen → linje 1 får overtidsarten.
      linje1Lagres: regnet.helOvertid && regnet.overtidLonnsart ? regnet.overtidLonnsart.id : r1.lonnsartId,
      linje2Art: l2 ? r2.lonnsartId : null,
    },
  };
}

/** R1 (a): feltene overlappmeldingen trenger (hva som sperrer, og kortet det står i). */
const OVERLAPP_RAD_FELT = {
  fraTid: true,
  tilTid: true,
  kortId: true,
  erReise: true,
  arbeidReiseRetning: true,
  byggeplassId: true,
  projectId: true,
} as const;

/**
 * R1 (a, Kenneth 2026-11-23): overlappmeldingen sier hva og hvor — «Tidsrommet overlapper reisen
 * 12:00–15:00 i kortet Narvik · 15:00–19:00». Kortet er byggeplassen (ellers prosjektet) og
 * kortets fra–til, regnet som kortets hode (`beskrivOverlapp`). Regelen er uendret.
 */
export async function overlappMelding(
  treff: OverlappRad,
  alle: readonly OverlappRad[],
): Promise<string> {
  const sted = beskrivOverlapp(treff, alle);
  const hva = sted.hva === "reise" ? "reisen" : "raden";
  const slutt = "Én arbeider kan ikke være to steder samtidig.";
  const navn = sted.kort ? await kortNavnForMelding(sted.kort) : null;
  if (!sted.kort || !navn) {
    return `Tidsrommet overlapper ${hva} ${sted.fra}–${sted.til} på samme dagsseddel. ${slutt}`;
  }
  return `Tidsrommet overlapper ${hva} ${sted.fra}–${sted.til} i kortet ${navn} · ${sted.kort.fra}–${sted.kort.til}. ${slutt}`;
}

async function kortNavnForMelding(kort: { byggeplassId: string | null; projectId: string | null }): Promise<string | null> {
  if (kort.byggeplassId) {
    const b = await prisma.byggeplass.findUnique({ where: { id: kort.byggeplassId }, select: { name: true } });
    if (b) return b.name;
  }
  if (kort.projectId) {
    const p = await prisma.project.findUnique({
      where: { id: kort.projectId },
      select: { name: true, internalProjectNumber: true },
    });
    if (p) return p.internalProjectNumber ? `${p.internalProjectNumber} — ${p.name}` : p.name;
  }
  return null;
}

/**
 * a2 (2026-07-06): Bygg en absolutt instant som representerer et veggur-
 * tidspunkt (HH:MM) på gitt dato i norsk tidssone (Europe/Oslo, DST-bevisst).
 * Serveren kjører UTC i Docker, så en naiv `new Date(`${dato}T${hhmm}`)` ville
 * lagret feil veggur-tid; vi anker eksplisitt til Oslo siden firma-kalenderens
 * standardtider er norske veggur-tider. Kun brukt til prefyll av arbeidstids-
 * vinduet — varsel/dagsnorm er varighetsbasert og dermed TZ-invariant.
 */
function osloVeggurTilInstant(dato: Date, hhmm: string): Date {
  const [timer = 0, minutter = 0] = hhmm.split(":").map(Number);
  const antattUtc = new Date(
    Date.UTC(
      dato.getUTCFullYear(),
      dato.getUTCMonth(),
      dato.getUTCDate(),
      timer,
      minutter,
      0,
    ),
  );
  // Mål Oslo-offset for datoen: hva viser Oslo-klokken for antattUtc?
  const osloVeggur = new Date(
    antattUtc.toLocaleString("sv-SE", { timeZone: "Europe/Oslo" }).replace(" ", "T") +
      "Z",
  );
  const offsetMs = osloVeggur.getTime() - antattUtc.getTime();
  return new Date(antattUtc.getTime() - offsetMs);
}

/** Instant → «HH:MM» i Europe/Oslo (24t). Invers av osloVeggurTilInstant. */
function instantTilOsloHHMM(d: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Oslo",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
}

/**
 * SAK 1 (web-friksjon 2026-08-20): auto-opprett ÉN timer-rad som dekker
 * arbeidstidsvinduet ved manuell sedel-opprettelse med prosjekt. Speiler mobils
 * genererForslag-PRINSIPP (forslag, fritt redigerbart) — men uten OT-splitt: én
 * rad på firmaets standard-lønnsart, akkurat det «Legg til timer-rad»-modalen
 * ellers ville prefylt (samme felt som tilfoyTimerRad; sedelen holder pauseMin,
 * timer-verdien har pausen trukket fra). Idempotent + defensiv: hopper over hvis
 * sedelen alt har rader, vindu mangler, standard-lønnsart mangler, eller vinduet
 * gir 0 timer. Første rad ⇒ ingen overlapp/maskin-validering nødvendig.
 */
async function opprettForsteTimerRadForslag(
  prismaTimer: typeof import("@sitedoc/db-timer").prismaTimer,
  args: {
    sheetId: string;
    orgId: string;
    projectId: string;
    aktivitetId: string;
    byggeplassId: string | null;
    dato: Date;
    startAt: Date | null;
    endAt: Date | null;
  },
): Promise<void> {
  const { sheetId, orgId, projectId, aktivitetId, byggeplassId, dato, startAt, endAt } =
    args;
  if (!startAt || !endAt) return;

  // Idempotens: kun på en tom sedel (re-send av samme clientUuid, eller en
  // eksisterende sedel, rører ingenting).
  const antallRader = await prismaTimer.sheetTimer.count({ where: { sheetId } });
  if (antallRader > 0) return;

  // Firmaets standard-lønnsart (samme kilde som modalens default + mobils
  // normaltid-rad). Uten en standard-lønnsart lages ingen rad — brukeren legger
  // til manuelt (modalen ville hatt samme tomme default).
  const standardLonnsart = await prismaTimer.lonnsart.findFirst({
    where: { organizationId: orgId, erStandardvalg: true, aktiv: true },
    select: { id: true, navn: true },
  });
  if (!standardLonnsart) return;

  const fraTid = instantTilOsloHHMM(startAt);
  const tilTid = instantTilOsloHHMM(endAt);

  // V20/PK9: pausen hentes fra NORMEN (V16), ikke hodet, og skrives PÅ raden som
  // bærer når regelen trigger. ORDRE 2026-11-13 «pausen trekkes etter 4
  // ARBEIDStimer»: sedelen er tom, så raden er dagens eneste — den bærer når
  // dagsbrutto > 5,5 t og spennet er lengre enn pausen; pausen ligger i raden
  // (timer = spenn − pause). Ingen skjult fradrag.
  const eff = await hentEffektivArbeidstid(orgId, dato);
  const bruttoTimer = (endAt.getTime() - startAt.getTime()) / 3_600_000;
  const spennMin = hhmmTilMin(tilTid) - hhmmTilMin(fraTid);
  const radPauseMin =
    bruttoTimer > PAUSE_TERSKEL_TIMER && spennMin > eff.pauseMin
      ? eff.pauseMin
      : 0;
  const timer = effektiveTimerFraSpenn(fraTid, tilTid, fraTid, radPauseMin);
  if (timer <= 0) return;

  // O25: dagens første rad er arbeid. Reise oppstår bare fra reisevinduet — også når
  // firmaets reise-lønnsart er standard-lønnsarten.
  const erReise = false;

  await prismaTimer.$transaction(async (tx) => {
    await tx.sheetTimer.create({
      data: {
        sheetId,
        projectId,
        byggeplassId,
        lonnsartId: standardLonnsart.id,
        aktivitetId,
        timer,
        fraTid,
        tilTid,
        pauseMin: radPauseMin,
        erReise,
      },
    });
    // PK6: hodet = Σ rad (her = radPauseMin), speiler bæreren.
    await synkroniserHodePause(tx, sheetId);
    // Kort-id (spec § 4.3): regel 3 — sedelen var tom, så raden får utledet id.
    await sikreKortId(tx, sheetId);
  });
}

// ============================================================================
//  Splitt-rad — delt input-skjema + validerings-kjerne (P2)
//  Delt av leder-`splittRad` (attestering, status=sent) og arbeider-
//  `splittRadEier` (eier, draft/returned). VALIDERINGEN deles; AUTORISASJON +
//  audit ligger per inngang (delte-kilder-prinsippet): leder markerer erstattet
//  + parentRadId + Activity-snapshot; arbeider sletter original (draft har ingen
//  attesterings-audit å bevare).
// ============================================================================
const splittRadInput = z.discriminatedUnion("radType", [
  z.object({
    radType: z.literal("timer"),
    radId: z.string().uuid(),
    nyeRader: z
      .array(
        z.object({
          // § 11.4: deler av en fraværsrad uten prosjekt forblir uten prosjekt —
          // prosjekt/flagg løses mot originalen i validerSplittFelles.
          ...utenProsjektFelter,
          lonnsartId: z.string().uuid(),
          aktivitetId: z.string().uuid(),
          externalCostObjectId: z.string().uuid().nullable().optional(),
          byggeplassId: z.string().uuid().nullable().optional(),
          fraTid: z.string().nullable().optional(),
          tilTid: z.string().nullable().optional(),
          timer: z.number().positive(),
          // RETUR 4 (1b) runde 8: delens beskrivelse. Utelatt (telefonen, eldre klient) → originalens.
          beskrivelse: z.string().nullable().optional(),
          // Kort-id (spec § 4.3): true → delen får eget kort (ny id). Uten → samme id
          // som originalen når nøkkelen er lik, ellers regel 3.
          egetKort: z.boolean().optional(),
        }),
      )
      .min(2, "Splitt krever minst 2 nye rader"),
    // Runde 8 (Kenneth 2026-11-27/28 «Ja, begge»): arbeiderens fordeling av koblede rader på
    // delene (indeks = plassen i `nyeRader`). Bare `splittRadEier` leser den. Utelatt rad =
    // forslaget (`foreslaDelOppFordeling`); utelatt felt helt = dagens atferd (alt på første del,
    // ingen reise flyttes).
    fordeling: z
      .object({
        maskiner: z.array(z.object({ id: z.string().uuid(), timer: z.array(z.number().min(0)) })).optional(),
        varer: z.array(z.object({ id: z.string().uuid(), antall: z.array(z.number().min(0)) })).optional(),
        tillegg: z.array(z.object({ id: z.string().uuid(), del: z.number().int().min(0) })).optional(),
        utlegg: z.array(z.object({ id: z.string().uuid(), del: z.number().int().min(0) })).optional(),
        reiser: z.array(z.object({ id: z.string().uuid(), del: z.number().int().min(0) })).optional(),
      })
      .optional(),
  }),
  z.object({
    radType: z.literal("tillegg"),
    radId: z.string().uuid(),
    nyeRader: z
      .array(
        z.object({
          projectId: z.string().uuid(),
          tilleggId: z.string().uuid(),
          antall: z.number().positive(),
          kommentar: z.string().nullable().optional(),
          // Tillegg på prosjektkortet (spec § 6): utelatt = delen arver originalens
          // kort når prosjektet er det samme (arvTilleggKort).
          byggeplassId: z.string().uuid().nullable().optional(),
          externalCostObjectId: z.string().uuid().nullable().optional(),
          // Kort-id (spec § 4.3): true → delen får eget kort (ny id). Uten → samme id
          // som originalen når nøkkelen er lik, ellers regel 3.
          egetKort: z.boolean().optional(),
        }),
      )
      .min(2, "Splitt krever minst 2 nye rader"),
  }),
  z.object({
    radType: z.literal("maskin"),
    radId: z.string().uuid(),
    nyeRader: z
      .array(
        z.object({
          projectId: z.string().uuid(),
          externalCostObjectId: z.string().uuid().nullable().optional(),
          vehicleId: z.string().uuid(),
          byggeplassId: z.string().uuid().nullable().optional(),
          fraTid: z.string().nullable().optional(),
          tilTid: z.string().nullable().optional(),
          timer: z.number().positive(),
          mengde: z.number().nullable().optional(),
          enhet: z.string().nullable().optional(),
        }),
      )
      .min(2, "Splitt krever minst 2 nye rader"),
  }),
]);
type SplittRadInput = z.infer<typeof splittRadInput>;

// ============================================================================
//  Runde 8 — arbeideren deler opp en timerad (Kenneth 2026-11-27: «del opp en timerad, må
//  ha mulighet å tillegne underprosjekt på hver av valgene -> vi må samtidig dele opp
//  tilhørende maskin, varer, tillegg/utlegg. reise må tilordnes rett prosjekt/underprosjekt»;
//  2026-11-28 «Ja, begge»). Regelen (forslag + summvakt) er `delOppTimerad.ts` i shared.
//  Bare åpne rader deles: attestert og erstattet står på første del (S5).
// ============================================================================

type DelOppTimerOriginal = {
  id: string;
  sheetId: string;
  kortId: string | null;
  projectId: string | null;
  erReise: boolean;
};

const APEN_RAD = { OR: [{ attestertStatus: null }, { attestertStatus: { notIn: ["attestert", "erstattet"] } }] };

/**
 * De koblede radene som følger delene, og reisene som hører til timeraden. Testfunn steg 2
 * (Kenneth 2026-11-28, forslaget godkjent): i dagskort-modus velges reisene på prosjekt
 * (`reiserForDelOpp`), fordi en reise fra eller til kontoret står i eget kort. Prosjektkort-modus:
 * reisene i timeradens kort, som før.
 */
async function lesDelOppKoblet(
  ctx: Pick<InnloggetCtx, "prismaTimer" | "prismaVarelager">,
  original: DelOppTimerOriginal,
  organizationId: string,
  medReise: boolean,
) {
  const pt = ctx.prismaTimer;
  const hvor = { sheetId: original.sheetId, sheetTimerId: original.id };
  const [maskiner, tillegg, utlegg, alleVarer, reiser] = await Promise.all([
    pt.sheetMachine.findMany({ where: { ...hvor, ...APEN_RAD }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] }),
    pt.sheetTillegg.findMany({
      where: { ...hvor, ...APEN_RAD },
      select: { id: true, projectId: true, byggeplassId: true, tilleggId: true, antall: true },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    }),
    pt.sheetUtlegg.findMany({
      where: hvor,
      select: { id: true, projectId: true, byggeplassId: true, expenseCategoryId: true, belop: true },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    }),
    ctx.prismaVarelager.vareforbruk.findMany({
      where: { dagsseddelId: original.sheetId, sheetTimerId: original.id },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      include: { vare: { select: { navn: true, enhet: true } } },
    }),
    medReise && original.projectId !== null && !original.erReise
      ? lesDelOppReiser(pt, original, organizationId)
      : Promise.resolve([]),
  ]);
  const varer = alleVarer.filter((v) => v.attestertSnapshot === null);
  const koblet: DelOppKoblet = {
    maskiner: maskiner.map((m) => ({ id: m.id, timer: Number(m.timer) })),
    varer: varer.map((v) => ({ id: v.id, antall: Number(v.antall) })),
    tillegg: tillegg.map((t) => ({ id: t.id })),
    utlegg: utlegg.map((u) => ({ id: u.id })),
    reiser: reiser.map((r) => ({
      id: r.id,
      retning: r.erReise ? r.reiseRetning : r.arbeidReiseRetning,
      fraTid: r.fraTid,
    })),
  };
  return { koblet, maskiner, tillegg, utlegg, varer, reiser };
}
type DelOppLest = Awaited<ReturnType<typeof lesDelOppKoblet>>;

/** Reisene til timeraden: prosjektkort → samme kort; dagskort → samme prosjekt (`reiserForDelOpp`). */
async function lesDelOppReiser(pt: PrismaTimerKlient, original: DelOppTimerOriginal, organizationId: string) {
  const modus = await prisma.organizationSetting.findUnique({
    where: { organizationId },
    select: { timerRegistreringsmodus: true },
  });
  const prosjektkort = lesTimerModus(modus?.timerRegistreringsmodus) === "prosjektkort";
  if (prosjektkort && !original.kortId) return [];
  const rader = await pt.sheetTimer.findMany({
    where: {
      sheetId: original.sheetId,
      projectId: original.projectId,
      ...(prosjektkort ? { kortId: original.kortId } : {}),
      ...APEN_RAD,
    },
    select: {
      id: true, projectId: true, byggeplassId: true, externalCostObjectId: true, kortId: true,
      erReise: true, reiseRetning: true, arbeidReiseRetning: true, fraTid: true, tilTid: true,
    },
    orderBy: [{ fraTid: "asc" }, { createdAt: "asc" }],
  });
  if (prosjektkort) {
    return rader.filter((r) => r.id !== original.id && (r.erReise === true || r.arbeidReiseRetning !== null));
  }
  const egen = rader.find((r) => r.id === original.id);
  const valgt = new Set(
    reiserForDelOpp({ ...original, arbeidReiseRetning: egen?.arbeidReiseRetning ?? null }, rader).map((r) => r.id),
  );
  return rader.filter((r) => valgt.has(r.id));
}

/** Uten fordeling fra klienten (eldre klient): alt på første del, reisene står. */
function alleHosForsteDel(koblet: DelOppKoblet, antallDeler: number): DelOppFordeling {
  const forst = (t: number) => Array.from({ length: antallDeler }, (_, i) => (i === 0 ? t : 0));
  return {
    maskiner: koblet.maskiner.map((m) => ({ id: m.id, timer: forst(m.timer) })),
    varer: koblet.varer.map((v) => ({ id: v.id, antall: forst(v.antall) })),
    tillegg: koblet.tillegg.map((t) => ({ id: t.id, del: 0 })),
    utlegg: koblet.utlegg.map((u) => ({ id: u.id, del: 0 })),
    reiser: [],
  };
}

/** Summvaktens funn som tekst, med maskinens og varens navn. */
async function delOppFeiltekst(
  ctx: Pick<InnloggetCtx, "prismaMaskin">,
  lest: DelOppLest,
  feil: DelOppFeil[],
): Promise<string> {
  const utstyr = await hentUtstyrOppslag(ctx.prismaMaskin, lest.maskiner.map((m) => m.vehicleId));
  const maskinNavn = (id: string) => {
    const m = lest.maskiner.find((x) => x.id === id);
    return m ? (utstyr.navn.get(m.vehicleId) ?? m.vehicleId) : id;
  };
  const vareNavn = (id: string) => lest.varer.find((x) => x.id === id)?.vare.navn ?? id;
  const linje = (f: DelOppFeil): string => {
    switch (f.type) {
      case "maskinSum":
        return `Maskinen «${maskinNavn(f.id)}» har ${tallNb(f.skal)} t. Delene må til sammen bli ${tallNb(f.skal)} t (nå ${tallNb(f.sum)} t).`;
      case "vareSum":
        return `Varen «${vareNavn(f.id)}» har ${tallNb(f.skal)}. Delene må til sammen bli ${tallNb(f.skal)} (nå ${tallNb(f.sum)}).`;
      case "maskinAnnetProsjekt":
        return `Maskinen «${maskinNavn(f.id)}» kan ikke følge del ${f.del + 1}, som er i et annet prosjekt.`;
      case "vareAnnetProsjekt":
        return `Varen «${vareNavn(f.id)}» kan ikke følge del ${f.del + 1}, som er i et annet prosjekt.`;
      default:
        return "Fordelingen stemmer ikke med radene på timeraden. Last siden på nytt.";
    }
  };
  return [...new Set(feil.map(linje))].join(" ");
}

/**
 * Fordelingen som skal skrives: klientens, fullført med forslaget, eller (uten felt) alt på
 * første del. Avviser feil sum, maskin/vare til annet prosjekt, og reise til en del uten
 * prosjekt eller til et annet prosjekt med maskin/vare koblet til reisen.
 */
async function lagDelOppFordeling(
  ctx: Pick<InnloggetCtx, "prismaTimer" | "prismaMaskin" | "prismaVarelager">,
  original: DelOppTimerOriginal,
  organizationId: string,
  deler: readonly { projectId?: string | null; fraTid?: string | null; tilTid?: string | null; timer: number }[],
  sendt: Partial<DelOppFordeling> | undefined,
): Promise<{ lest: DelOppLest; fordeling: DelOppFordeling }> {
  const lest = await lesDelOppKoblet(ctx, original, organizationId, sendt !== undefined);
  const delerR = deler.map((d) => ({ projectId: d.projectId ?? null, fraTid: d.fraTid ?? null, tilTid: d.tilTid ?? null, timer: d.timer }));
  const fordeling =
    sendt === undefined
      ? alleHosForsteDel(lest.koblet, deler.length)
      : fullforDelOppFordeling(delerR, lest.koblet, original.projectId, sendt);
  const feil = validerDelOppFordeling(delerR, lest.koblet, original.projectId, fordeling);
  if (feil.length > 0) {
    throw new TRPCError({ code: "BAD_REQUEST", message: await delOppFeiltekst(ctx, lest, feil) });
  }
  for (const r of fordeling.reiser) {
    const del = delerR[r.del]!;
    if (del.projectId === null) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Reisen kan ikke høre til en del uten prosjekt. Velg en annen del." });
    }
    if (del.projectId !== original.projectId) await krevIngenKoblingVedProsjektbytte(ctx, original.sheetId, r.id);
  }
  return { lest, fordeling };
}

/**
 * Skriver fordelingen i timer-transaksjonen, etter at delene er skrevet (`delIder[i]` = del i).
 * Maskin: første del med timer beholder raden, de andre får en kopi; underprosjektet er delens
 * (runde 7), byggeplassen følger når delen har en annen enn timeraden (A7). Tillegg og utlegg
 * flyttes hele (runde 6: prosjekt og underprosjekt følger timeraden). Reisen får delens prosjekt,
 * underprosjekt og byggeplass der delen avviker fra timeraden. Returnerer maskinrad pr. del
 * (til varer under maskin) og reisene som skal i delens kort.
 */
async function skrivDelOppTimer(
  tx: Prisma.TransactionClient,
  a: {
    organizationId: string;
    original: DelOppTimerOriginal & { byggeplassId: string | null; externalCostObjectId: string | null };
    deler: readonly { projectId?: string | null; byggeplassId?: string | null; externalCostObjectId?: string | null; fraTid?: string | null; tilTid?: string | null }[];
    delIder: string[];
    lest: DelOppLest;
    fordeling: DelOppFordeling;
  },
): Promise<{
  maskinPrDel: Map<string, Map<number, string>>;
  reiseTilDel: { id: string; del: number }[];
  tilleggTilDel: { id: string; del: number }[];
  utleggTilDel: { id: string; del: number }[];
}> {
  const { original, deler, delIder, lest, fordeling } = a;
  const byggeplassFor = (i: number, lagret: string | null) =>
    (deler[i]!.byggeplassId ?? null) !== (original.byggeplassId ?? null) ? (deler[i]!.byggeplassId ?? null) : lagret;
  const maskinPrDel = new Map<string, Map<number, string>>();
  for (const m of lest.maskiner) {
    const tall = fordeling.maskiner.find((f) => f.id === m.id)!.timer;
    const medTimer = tall.map((t, i) => (t > 0 ? i : -1)).filter((i) => i >= 0);
    const delerMed = medTimer.length > 0 ? medTimer : [0];
    const pr = new Map<number, string>();
    for (const [n, i] of delerMed.entries()) {
      const felles = {
        sheetTimerId: delIder[i]!,
        timer: tall[i] ?? 0,
        externalCostObjectId: deler[i]!.externalCostObjectId ?? null,
        byggeplassId: byggeplassFor(i, m.byggeplassId),
      };
      if (n === 0) {
        await tx.sheetMachine.update({ where: { id: m.id }, data: felles });
        pr.set(i, m.id);
      } else {
        const ny = await tx.sheetMachine.create({
          data: {
            ...felles,
            sheetId: m.sheetId,
            vehicleId: m.vehicleId,
            projectId: m.projectId,
            fraTid: m.fraTid ? (deler[i]!.fraTid ?? null) : null,
            tilTid: m.tilTid ? (deler[i]!.tilTid ?? null) : null,
            enhet: m.enhet,
            attestertStatus: "pending",
          },
        });
        pr.set(i, ny.id);
      }
    }
    maskinPrDel.set(m.id, pr);
  }
  const flyttHel = async (tabell: "sheetTillegg" | "sheetUtlegg", rader: { id: string; byggeplassId: string | null }[], valg: { id: string; del: number }[]) => {
    for (const r of rader) {
      const i = valg.find((v) => v.id === r.id)!.del;
      const data = { sheetTimerId: delIder[i]!, byggeplassId: byggeplassFor(i, r.byggeplassId), kortId: null };
      if (tabell === "sheetTillegg") await tx.sheetTillegg.update({ where: { id: r.id }, data });
      else await tx.sheetUtlegg.update({ where: { id: r.id }, data });
    }
  };
  await flyttHel("sheetTillegg", lest.tillegg, fordeling.tillegg);
  await flyttHel("sheetUtlegg", lest.utlegg, fordeling.utlegg);
  for (const r of fordeling.reiser) {
    const reise = lest.reiser.find((x) => x.id === r.id)!;
    const del = deler[r.del]!;
    const data: Prisma.SheetTimerUncheckedUpdateInput = {};
    if ((del.projectId ?? null) !== original.projectId) data.projectId = del.projectId ?? null;
    if ((del.externalCostObjectId ?? null) !== (original.externalCostObjectId ?? null)) data.externalCostObjectId = del.externalCostObjectId ?? null;
    if ((del.byggeplassId ?? null) !== (original.byggeplassId ?? null)) data.byggeplassId = del.byggeplassId ?? null;
    if (Object.keys(data).length > 0) await tx.sheetTimer.update({ where: { id: reise.id }, data });
  }
  // Tillegg og utlegg i et annet prosjekt enn delen de står på (også reisens), følger prosjektet.
  const tilProsjekt = [
    ...delIder.map((id, i) => ({ sheetTimerId: id, projectId: deler[i]!.projectId ?? null })),
    ...fordeling.reiser.map((r) => ({ sheetTimerId: r.id, projectId: deler[r.del]!.projectId ?? null })),
  ];
  for (const t of tilProsjekt) {
    if (t.projectId === null) continue;
    await tilleggUtleggFoelgerProsjekt(tx, {
      sheetId: original.sheetId,
      sheetTimerId: t.sheetTimerId,
      projectId: t.projectId,
      organizationId: a.organizationId,
    });
  }
  return { maskinPrDel, reiseTilDel: fordeling.reiser, tilleggTilDel: fordeling.tillegg, utleggTilDel: fordeling.utlegg };
}

/**
 * Varene (egen database, ingen felles transaksjon) etter timer-transaksjonen: første del med
 * antall beholder raden, de andre får en kopi. Underprosjektet er delens (runde 7), kortet delens.
 * Feil her ruller ikke tilbake timerne — den logges, og klienten får `vareIkkeFlyttet` (som
 * `oppdaterTimerRad`).
 */
async function skrivDelOppVarer(
  ctx: Pick<InnloggetCtx, "prismaTimer" | "prismaVarelager" | "req">,
  a: {
    original: { byggeplassId: string | null };
    deler: readonly { byggeplassId?: string | null; externalCostObjectId?: string | null }[];
    delIder: string[];
    lest: DelOppLest;
    fordeling: DelOppFordeling;
    maskinPrDel: Map<string, Map<number, string>>;
  },
): Promise<boolean> {
  const { deler, delIder, lest, fordeling, maskinPrDel } = a;
  if (lest.varer.length === 0) return false;
  try {
    const kort = new Map(
      (await ctx.prismaTimer.sheetTimer.findMany({ where: { id: { in: delIder } }, select: { id: true, kortId: true } })).map(
        (r) => [r.id, r.kortId] as const,
      ),
    );
    for (const v of lest.varer) {
      const tall = fordeling.varer.find((f) => f.id === v.id)!.antall;
      const medAntall = tall.map((t, i) => (t > 0 ? i : -1)).filter((i) => i >= 0);
      for (const [n, i] of (medAntall.length > 0 ? medAntall : [0]).entries()) {
        const maskin = v.sheetMachineId ? maskinPrDel.get(v.sheetMachineId) : undefined;
        const felles = {
          antall: tall[i] ?? 0,
          sheetTimerId: delIder[i]!,
          externalCostObjectId: deler[i]!.externalCostObjectId ?? null,
          byggeplassId:
            (deler[i]!.byggeplassId ?? null) !== (a.original.byggeplassId ?? null) ? (deler[i]!.byggeplassId ?? null) : v.byggeplassId,
          kortId: kort.get(delIder[i]!) ?? null,
          sheetMachineId: maskin ? (maskin.get(i) ?? null) : v.sheetMachineId,
        };
        if (n === 0) {
          await ctx.prismaVarelager.vareforbruk.update({ where: { id: v.id }, data: felles });
        } else {
          await ctx.prismaVarelager.vareforbruk.create({
            data: {
              ...felles,
              dato: v.dato,
              projectId: v.projectId,
              vareId: v.vareId,
              registrertAvUserId: v.registrertAvUserId,
              kommentar: v.kommentar,
              dagsseddelId: v.dagsseddelId,
            },
          });
        }
      }
    }
    return false;
  } catch (err) {
    ctx.req.log.error({ err, sheetTimerId: delIder[0] }, "splittRadEier: koblet vare ble ikke delt");
    return true;
  }
}

type TilleggKortKilde = {
  projectId: string;
  byggeplassId: string | null;
  externalCostObjectId: string | null;
};

/**
 * Tillegg på prosjektkortet (spec § 3.3/§ 6, B5): en splitt-del arver originalens
 * byggeplass og underprosjekt når klienten ikke sender feltene og delen står på
 * samme prosjekt. Flyttes delen til et annet prosjekt, passer ikke originalens kort
 * — da blir feltet NULL (arv fra sedelen). Oppgitt verdi (også null) vinner; den er
 * validert mot prosjektet i validerSplittFelles.
 */
export function arvTilleggKort(
  del: { projectId: string; byggeplassId?: string | null; externalCostObjectId?: string | null },
  original: TilleggKortKilde,
): { byggeplassId: string | null; externalCostObjectId: string | null } {
  const sammeProsjekt = del.projectId === original.projectId;
  return {
    byggeplassId:
      del.byggeplassId !== undefined ? del.byggeplassId : sammeProsjekt ? original.byggeplassId : null,
    externalCostObjectId:
      del.externalCostObjectId !== undefined
        ? del.externalCostObjectId
        : sammeProsjekt
          ? original.externalCostObjectId
          : null,
  };
}

/**
 * Delt validerings-kjerne for splitt (P2). Kalles av begge splitt-innganger FØR
 * transaksjonen: firma-grense på nye projectId, org-validering av nye maskin-
 * vehicleId, sum-validering (nye rader summerer til original), og maskin ≤ arbeid
 * post-state ved maskin-splitt. Kaster TRPCError ved brudd. Ren flytting fra
 * leder-`splittRad`s steg 6/6b/7 + maskin-kapasitet — atferdsbevarende.
 */
async function validerSplittFelles(
  prismaTimer:
    | Prisma.TransactionClient
    | typeof import("@sitedoc/db-timer").prismaTimer,
  input: SplittRadInput,
  sheet: { id: string; organizationId: string; pauseMin: number },
  original: { id: string; sum: number; utenProsjekt?: boolean },
): Promise<void> {
  // Fra/til obligatorisk på timer-rader (2026-07-13). REVERSERER a2-
  // degraderingen (2026-07-06). Nye split-rader er NYE rader → må ha begge
  // tider (tid-løse rader er ufullstendige lønnsdata + usynlige for overlapp-
  // vakten). Gjelder KUN timer-splitt; maskin/tillegg-rader er unntatt.
  if (input.radType === "timer") {
    // Unntak: deler av fravær uten prosjekt føres bare med timer (F3, FM14).
    const manglerTid = input.nyeRader.some(
      (r) => !(original.utenProsjekt || r.utenProsjekt) && (!r.fraTid || !r.tilTid),
    );
    if (manglerTid) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "Fra- og til-tid er påkrevd på timer-rader",
      });
    }
  }

  // § 11.4: timer-deler — en del er uten prosjekt når originalen er det (fravær
  // flyttes ikke til et prosjekt) eller delen selv har flagget; da må arten være fravær.
  // Typen trengs bare når en del blir uten prosjekt (validerUtenProsjekt krever ellers
  // kun projectId), så vanlig splitt slår ikke opp lønnsarten.
  const delerUtenProsjekt =
    input.radType === "timer" &&
    (original.utenProsjekt === true || input.nyeRader.some((r) => r.utenProsjekt === true));
  if (input.radType === "timer") {
    const typer = new Map(
      !delerUtenProsjekt
        ? []
        : (
            await prismaTimer.lonnsart.findMany({
              where: { id: { in: input.nyeRader.map((r) => r.lonnsartId) } },
              select: { id: true, type: true },
            })
          ).map((l) => [l.id, l.type]),
    );
    for (const del of input.nyeRader) {
      const utenProsjekt = original.utenProsjekt === true || del.utenProsjekt === true;
      krevGyldigUtenProsjekt({ ...del, utenProsjekt }, typer.get(del.lonnsartId));
    }
  }
  const nyeMedProsjekt = (input.nyeRader as { projectId?: string | null; byggeplassId?: string | null }[])
    .flatMap((r) => (r.projectId ? [{ ...r, projectId: r.projectId }] : []));
  // Firma-grense på alle nye projectId (delt helper).
  await verifiserProsjekterTilhørerFirma(
    nyeMedProsjekt.map((r) => r.projectId),
    sheet.organizationId,
  );
  // Ordre (12): byggeplassen må høre til radens prosjekt.
  await krevByggeplasserIProsjekt(nyeMedProsjekt);
  // Post (7) punkt 1: nye splitt-rader må bruke firmaets egne katalog-ID-er.
  if (input.radType === "timer") {
    await krevKatalogIFirma(prismaTimer, sheet.organizationId, {
      lonnsartIder: input.nyeRader.map((r) => r.lonnsartId),
      aktivitetIder: input.nyeRader.map((r) => r.aktivitetId),
    });
  } else if (input.radType === "tillegg") {
    await krevKatalogIFirma(prismaTimer, sheet.organizationId, {
      tilleggIder: input.nyeRader.map((r) => r.tilleggId),
    });
  }
  // Tillegg på prosjektkortet: et oppgitt underprosjekt må høre til radens prosjekt.
  if (input.radType === "tillegg") {
    await krevEcoerIProsjekt(input.nyeRader, sheet.organizationId);
  }
  // Maskin-splitt tar nye vehicleId fra input — org-valider hver unik mot
  // firmaets maskinregister. Timer-splitt arver original-radens vehicleId.
  if (input.radType === "maskin") {
    const splittVehicleIder = Array.from(
      new Set(input.nyeRader.map((r) => r.vehicleId)),
    );
    for (const vid of splittVehicleIder) {
      await verifiserKjoretoyTilhørerFirma(vid, sheet.organizationId);
    }
  }
  // Sum-validering: nye rader må summere til originalens sum-felt (timer/antall).
  const nySum = input.nyeRader.reduce(
    (acc, r) =>
      acc +
      (input.radType === "tillegg"
        ? (r as { antall: number }).antall
        : (r as { timer: number }).timer),
    0,
  );
  if (Math.abs(nySum - original.sum) >= 0.001) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `Sum av split-rader (${nySum}) matcher ikke original (${original.sum})`,
    });
  }
  // w9: maskin høyst jobbens arbeid sjekkes i transaksjonen etter skrivingen
  // (krevIngenNyeMaskinBrudd i splittRad/splittRadEier), for alle radtyper.
}

/** Rad-utsnitt (SheetTimer/SheetTimerForslag) → ForsonRad for paring og relink. */
type ForsonKilde = {
  id: string;
  projectId: string | null;
  utenProsjekt?: boolean;
  byggeplassId: string | null;
  lonnsartId: string;
  aktivitetId: string;
  timer: Prisma.Decimal | number;
  fraTid: string | null;
  tilTid: string | null;
  externalCostObjectId: string | null;
  grunn?: string | null;
};
function tilForsonRad(r: ForsonKilde): ForsonRad {
  return {
    id: r.id,
    projectId: r.projectId,
    ...(r.utenProsjekt ? { utenProsjekt: true } : {}),
    byggeplassId: r.byggeplassId,
    lonnsartId: r.lonnsartId,
    aktivitetId: r.aktivitetId,
    timer: Number(r.timer),
    fraTid: r.fraTid,
    tilTid: r.tilTid,
    externalCostObjectId: r.externalCostObjectId,
    grunn: (r.grunn ?? null) as ForsonRad["grunn"],
  };
}

/**
 * Telefontest B funn 5: les paringen FØR rad-skrivingene (samme `parForslagMotSedel` som
 * skjermen). Kun V19-A-par med ulike id-er gir relink.
 */
async function lesRelinkPar(tx: Prisma.TransactionClient, sheetId: string): Promise<RelinkPar[]> {
  const [foer, forslag] = await Promise.all([
    tx.sheetTimer.findMany({ where: { sheetId } }),
    tx.sheetTimerForslag.findMany({ where: { sheetId } }),
  ]);
  return parForRelink((foer ?? []).map(tilForsonRad), (forslag ?? []).map(tilForsonRad));
}

/**
 * Funn 5: maskinlinjer som hang på et forslag, følger raden som vant. `sheetTimerId`
 * relinkes alltid; prosjekt/byggeplass/underprosjekt bare når linjen var lik forslaget
 * (`planleggLinjeRelink`). Attesterte linjer røres aldri. Varer relinkes IKKE her —
 * mobilen sender dem først etter forsoningen (orkestrator-STOPP 2026-11-13).
 * Returnerer sluttradene med `relinketFra` (forslag-id-er slått inn i raden), så
 * mobilen kan relinke sine lokale linjer. Fortsatt en array: eldre apper itererer svaret.
 */
async function utforLinjeRelink<R extends ForsonKilde>(
  tx: Prisma.TransactionClient,
  sheetId: string,
  par: readonly RelinkPar[],
  slutt: R[],
): Promise<Array<R & { relinketFra: string[] }>> {
  if (par.length > 0) {
    const linjer = await tx.sheetMachine.findMany({
      where: { sheetId, sheetTimerId: { in: par.map((p) => p.fra.id) } },
      select: {
        id: true,
        sheetTimerId: true,
        projectId: true,
        byggeplassId: true,
        externalCostObjectId: true,
        attestertStatus: true,
      },
    });
    const plan = planleggLinjeRelink(
      par,
      linjer.filter((l) => l.attestertStatus !== "attestert"),
      slutt.map(tilForsonRad),
    );
    for (const p of plan) {
      await tx.sheetMachine.update({ where: { id: p.id }, data: p.data });
    }
  }
  return slutt.map((r) => ({
    ...r,
    relinketFra: par.filter((p) => p.tilId === r.id).map((p) => p.fra.id),
  }));
}

// Ordre d2a: kroppen til redigerSedelRader, delt med rettRadFelt (R21) slik at
// én rad rettes med nøyaktig de samme kontrollene som hele sedelen.
const redigerSedelRaderInput = z.object({
    sheetId: z.string().uuid(),
    // Pause-modell (vedtatt 2026-05-17): hvis begge satt, oppdater
    // DailySheet.pauseFra/pauseTil og deriv pauseMin fra differansen.
    // Hvis begge null, fjern pause-vinduet og sett pauseMin = 0.
    // Hvis undefined (ikke i payload), la pause-feltene være.
    pauseFra: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
      .nullable()
      .optional(),
    pauseTil: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
      .nullable()
      .optional(),
    nyeRader: z.object({
      timer: z.array(
        z.object({
          originalId: z.string().uuid().nullable(),
          // § 11.4: valgfritt `utenProsjekt`; en kjent fraværsrad uten prosjekt
          // beholder flagget når prosjekt ikke sendes (løses mot originalen).
          ...utenProsjektFelter,
          lonnsartId: z.string().uuid(),
          aktivitetId: z.string().uuid(),
          externalCostObjectId: z.string().uuid().nullable().optional(),
          byggeplassId: z.string().uuid().nullable().optional(),
          fraTid: z.string().nullable().optional(),
          tilTid: z.string().nullable().optional(),
          timer: z.number().positive(),
          // V20/PK3: radens matpause.
          pauseMin: z.number().int().min(0).optional(),
          // T.10: kostnadsbærer for maskinvedlikehold (svak FK → Equipment).
          vehicleId: z.string().uuid().nullable().optional(),
        }),
      ),
      tillegg: z.array(
        z.object({
          originalId: z.string().uuid().nullable(),
          // V4 (2026-11-29): null = tillegg uten prosjekt (typen «Ingen»); valideres under.
          projectId: z.string().uuid().nullable(),
          tilleggId: z.string().uuid(),
          antall: z.number().positive(),
          kommentar: z.string().nullable().optional(),
          // Tillegg på prosjektkortet (spec § 6): som timer — `?? null`.
          byggeplassId: z.string().uuid().nullable().optional(),
          externalCostObjectId: z.string().uuid().nullable().optional(),
        }),
      ),
      maskin: z.array(
        z.object({
          originalId: z.string().uuid().nullable(),
          projectId: z.string().uuid(),
          externalCostObjectId: z.string().uuid().nullable().optional(),
          vehicleId: z.string().uuid(),
          byggeplassId: z.string().uuid().nullable().optional(),
          fraTid: z.string().nullable().optional(),
          tilTid: z.string().nullable().optional(),
          timer: z.number().positive(),
          mengde: z.number().nullable().optional(),
          enhet: z.string().nullable().optional(),
        }),
      ),
    }),
  });
type RedigerSedelRaderSkjema = z.infer<typeof redigerSedelRaderInput>;
// Dagsvisningen i attesteringen punkt 7 (Kenneth 2026-11-28: «5.ja»): lederens «Rett» kan sette
// beskrivelsen. Feltet finnes bare internt (fra `rettRadFelt`); `redigerSedelRader` sitt skjema har
// det ikke, så Zod fjerner det der som før.
type RedigerSedelRaderInput = Omit<RedigerSedelRaderSkjema, "nyeRader"> & {
  nyeRader: Omit<RedigerSedelRaderSkjema["nyeRader"], "timer"> & {
    timer: (RedigerSedelRaderSkjema["nyeRader"]["timer"][number] & { beskrivelse?: string | null })[];
  };
};
type InnloggetCtx = Context & { userId: string };

async function utforRedigerSedelRader(
  ctx: InnloggetCtx,
  input: RedigerSedelRaderInput,
  logg: { action: string; ekstra?: Record<string, string | number | boolean | null | Record<string, string | number | boolean | null>> },
  /**
   * B10: prosjektene rettingen rører. Utelatt (hele sedelen rettes, pennen) = alle ventende
   * rader på sedelen pluss de nye radene — den som retter hele sedelen, må ha rett på alt.
   */
  rorteProsjekter?: readonly (string | null)[],
) {
  const sheet = await ctx.prismaTimer.dailySheet.findUnique({
    where: { id: input.sheetId },
    select: {
      id: true,
      organizationId: true,
      status: true,
      userId: true,
      pauseMin: true,
      dato: true,
    },
  });
  if (!sheet) throw new TRPCError({ code: "NOT_FOUND" });

  // Auth (B10, w5): attesteringsrett på radene som rettes — ikke lenger bare firma-admin.
  const prosjekterSomRores =
    rorteProsjekter ??
    [
      ...(
        await Promise.all([
          ctx.prismaTimer.sheetTimer.findMany({ where: { sheetId: sheet.id, attestertStatus: "pending" }, select: { projectId: true } }),
          ctx.prismaTimer.sheetTillegg.findMany({ where: { sheetId: sheet.id, attestertStatus: "pending" }, select: { projectId: true } }),
          ctx.prismaTimer.sheetMachine.findMany({ where: { sheetId: sheet.id, attestertStatus: "pending" }, select: { projectId: true } }),
        ])
      ).flat().map((r) => r.projectId),
      ...input.nyeRader.timer.map((r) => r.projectId ?? null),
      ...input.nyeRader.tillegg.map((r) => r.projectId),
      ...input.nyeRader.maskin.map((r) => r.projectId),
    ];
  // V4: tillegg med prosjekt (byggeplass/underprosjekt-sjekkene under gjelder bare dem).
  const tilleggMedProsjekt = input.nyeRader.tillegg.flatMap((r) =>
    r.projectId ? [{ ...r, projectId: r.projectId }] : [],
  );
  // V4: `null` kan stå for fravær (timer/maskin) og for tillegg uten prosjekt.
  // Uten null-rad blant de rørte prosjektene brukes flaggene ikke — da spørres ikke databasen.
  const tilleggUten =
    input.nyeRader.tillegg.some((r) => r.projectId === null) ||
    (prosjekterSomRores.includes(null) &&
      (await ctx.prismaTimer.sheetTillegg.count({
      where: { sheetId: sheet.id, attestertStatus: "pending", projectId: null },
      })) > 0);
  const fravaerUten =
    input.nyeRader.timer.some((r) => !r.projectId) ||
    (prosjekterSomRores.includes(null) &&
      (await ctx.prismaTimer.sheetTimer.count({
        where: { sheetId: sheet.id, attestertStatus: "pending", projectId: null },
      })) > 0) ||
    (rorteProsjekter?.includes(null) && !tilleggUten) === true;
  await krevRettingVedAttestering(ctx.prismaTimer, ctx.userId, sheet, prosjekterSomRores, {
    fravaer: fravaerUten || !tilleggUten,
    tillegg: tilleggUten,
  });
  await krevIkkeEgenSedel(ctx.userId, [sheet]);

  // Gate: flagget må være på
  const setting = await ctx.prisma.organizationSetting.findUnique({
    where: { organizationId: sheet.organizationId },
    select: { tillattRedigerVedAttestering: true },
  });
  if (!setting?.tillattRedigerVedAttestering) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message:
        "Rediger ved attestering er ikke tillatt for dette firmaet. Slå på i innstillinger.",
    });
  }

  if (sheet.status !== "sent") {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: `Kun innsendte dagssedler kan redigeres (status: ${sheet.status})`,
    });
  }

  // Fase 1b: firma-grense på alle nye-rad projectIds (delt helper).
  await verifiserProsjekterTilhørerFirma(
    [
      ...input.nyeRader.timer.flatMap((r) => (r.projectId ? [r.projectId] : [])),
      ...tilleggMedProsjekt.map((r) => r.projectId),
      ...input.nyeRader.maskin.map((r) => r.projectId),
    ],
    sheet.organizationId,
  );
  // Ordre (12): byggeplassen må høre til radens prosjekt (samme grense som ordre 10).
  await krevByggeplasserIProsjekt([
    ...input.nyeRader.timer.flatMap((r) => (r.projectId ? [{ ...r, projectId: r.projectId }] : [])),
    ...input.nyeRader.maskin,
    ...tilleggMedProsjekt,
  ]);
  // Tillegg på prosjektkortet: underprosjektet må høre til radens prosjekt.
  await krevEcoerIProsjekt(tilleggMedProsjekt, sheet.organizationId);

  // §2.D: org-valider alle rad-vehicleId (maskin-kostnadsbærer) mot firmaets
  // maskinregister — timer-rad (nullable) + maskin-rad (påkrevd), samme
  // grense som de andre skrive-stiene. Dedup pr. unik ID.
  const redigerVehicleIder = Array.from(
    new Set(
      [
        ...input.nyeRader.timer.map((r) => r.vehicleId),
        ...input.nyeRader.maskin.map((r) => r.vehicleId),
      ].filter((v): v is string => !!v),
    ),
  );
  for (const vid of redigerVehicleIder) {
    await verifiserKjoretoyTilhørerFirma(vid, sheet.organizationId);
  }

  // Valider originalId hvis gitt: må finnes på sedelen og være pending.
  // T7-2c1: henter også full rad-data for audit-snapshot.
  const eksisterendeIder = {
    timer: new Set<string>(),
    tillegg: new Set<string>(),
    maskin: new Set<string>(),
  };
  const [eksTimer, eksTillegg, eksMaskin] = await Promise.all([
    ctx.prismaTimer.sheetTimer.findMany({
      where: { sheetId: sheet.id, attestertStatus: "pending" },
    }),
    ctx.prismaTimer.sheetTillegg.findMany({
      where: { sheetId: sheet.id, attestertStatus: "pending" },
    }),
    ctx.prismaTimer.sheetMachine.findMany({
      where: { sheetId: sheet.id, attestertStatus: "pending" },
    }),
  ]);
  eksTimer.forEach((r) => eksisterendeIder.timer.add(r.id));
  eksTillegg.forEach((r) => eksisterendeIder.tillegg.add(r.id));
  eksMaskin.forEach((r) => eksisterendeIder.maskin.add(r.id));

  for (const rad of input.nyeRader.timer) {
    if (rad.originalId && !eksisterendeIder.timer.has(rad.originalId)) {
      throw new TRPCError({
        code: "NOT_FOUND",
        message: `Timer-rad ${rad.originalId} finnes ikke som pending på sedelen`,
      });
    }
  }
  for (const rad of input.nyeRader.tillegg) {
    if (rad.originalId && !eksisterendeIder.tillegg.has(rad.originalId)) {
      throw new TRPCError({
        code: "NOT_FOUND",
        message: `Tillegg-rad ${rad.originalId} finnes ikke som pending på sedelen`,
      });
    }
  }
  // V4: et tillegg som blir (eller er nytt) uten prosjekt, må ha typen «Ingen» og ingen knytning.
  // En rad som alt stod uten prosjekt, sjekkes bare for knytning (typen kan være endret siden).
  for (const rad of input.nyeRader.tillegg) {
    if (rad.projectId !== null) continue;
    const varUten = !!rad.originalId && eksTillegg.some((e) => e.id === rad.originalId && e.utenProsjekt);
    if (varUten) {
      if (rad.byggeplassId || rad.externalCostObjectId) {
        throw nokkelFeil(
          "BAD_REQUEST",
          TILLEGG_UTEN_PROSJEKT_MELDING.tilleggUtenProsjektMedKnytning,
          "timer.tillegg.tilleggUtenProsjektMedKnytning",
        );
      }
      continue;
    }
    await krevGyldigTilleggUtenProsjekt(ctx.prismaTimer, sheet.organizationId, rad.tilleggId, {
      utenProsjekt: true,
      byggeplassId: rad.byggeplassId ?? null,
      externalCostObjectId: rad.externalCostObjectId ?? null,
      sheetTimerId: null,
    });
  }
  for (const rad of input.nyeRader.maskin) {
    if (rad.originalId && !eksisterendeIder.maskin.has(rad.originalId)) {
      throw new TRPCError({
        code: "NOT_FOUND",
        message: `Maskin-rad ${rad.originalId} finnes ikke som pending på sedelen`,
      });
    }
  }

  // F-f (2026-07-13): fra/til-vakt på de nye TIMER-radene. redigerSedelRader
  // erstatter alle pending og poster hele timer-settet på nytt — men Zod har
  // fra/til nullable og manglet vakten de interaktive mutasjonene har. Samme
  // DELTE helper som syncBatch (`finnTidsromKonflikt`: fra<til + overlapp
  // innad i settet) + mangler-tid-vakt (gjenbruk fra validerSplittFelles,
  // ikke duplisert regel-logikk). Maskin/tillegg unntatt (som splitt).
  // Unntak: fravær uten prosjekt føres bare med timer (F3, FM14). En rad uten
  // prosjekt som ikke er gyldig fravær, avvises av krevGyldigUtenProsjekt under.
  const manglerTid = input.nyeRader.timer.some(
    (r) => !!r.projectId && (!r.fraTid || !r.tilTid),
  );
  if (manglerTid) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Fra- og til-tid er påkrevd på timer-rader",
    });
  }
  const tidsromKonflikt = finnTidsromKonflikt(input.nyeRader.timer);
  if (tidsromKonflikt) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message:
        tidsromKonflikt.type === "fra_etter_til"
          ? `Til-tid må være etter fra-tid (${tidsromKonflikt.rad.fraTid}–${tidsromKonflikt.rad.tilTid}).`
          : `Tidsrommet ${tidsromKonflikt.rad.fraTid}–${tidsromKonflikt.rad.tilTid} overlapper ${tidsromKonflikt.annen.fraTid}–${tidsromKonflikt.annen.tilTid} på samme dagsseddel. Én arbeider kan ikke være to steder samtidig.`,
    });
  }

  // LAG 0a (H5): lønnsart-bevisst tak på de nye timer-radene. Dette er veien
  // som manglet taket helt (.positive(), intet maks, lastet ikke lønnsarten) —
  // en firma-admin kunne føre 25 timer her. Ett batch-oppslag på satsEnhet,
  // samme regel som de andre skrivestiene. Ukjent lønnsart → 24-tak.
  // Post (7) punkt 1: aktivitet og tillegg i edit-settet må tilhøre sedelens
  // firma. Lønnsarten sjekkes mot satsEnhet-oppslaget under (samme spørring,
  // som før tålte en fremmed ID ved å gi satsEnhet=null).
  await krevKatalogIFirma(ctx.prismaTimer, sheet.organizationId, {
    aktivitetIder: input.nyeRader.timer.map((r) => r.aktivitetId),
    tilleggIder: input.nyeRader.tillegg.map((r) => r.tilleggId),
  });
  const redigerSatsEnhet = new Map<string, string | null>();
  // B10: artene i edit-settet (type + markør) til taket under.
  const redigerArt = new Map<string, { type: string; fravaerNormtak: boolean; navn: string }>();
  if (input.nyeRader.timer.length > 0) {
    const redigerLonnsartIder = Array.from(
      new Set(input.nyeRader.timer.map((r) => r.lonnsartId)),
    );
    const redigerLonnsarter = await ctx.prismaTimer.lonnsart.findMany({
      where: {
        id: { in: redigerLonnsartIder },
        organizationId: sheet.organizationId,
      },
      select: { id: true, satsEnhet: true, type: true, fravaerNormtak: true, navn: true },
    });
    if (redigerLonnsarter.length !== redigerLonnsartIder.length) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "Lønnsart finnes ikke i firmaets katalog",
      });
    }
    // § 11.2/§ 11.4: fravær uten prosjekt — flagget, eller en kjent rad uten
    // prosjekt som sendes uten prosjekt. Arten må være fravær; ellers prosjekt.
    const typeFor = new Map(redigerLonnsarter.map((l) => [l.id, l.type]));
    const eksUten = new Set(eksTimer.filter((r) => r.utenProsjekt).map((r) => r.id));
    for (const r of input.nyeRader.timer) {
      const utenProsjekt =
        r.utenProsjekt === true ||
        (!r.projectId && r.originalId !== null && eksUten.has(r.originalId));
      krevGyldigUtenProsjekt({ ...r, utenProsjekt }, typeFor.get(r.lonnsartId));
    }
    for (const l of redigerLonnsarter) {
      redigerSatsEnhet.set(l.id, l.satsEnhet);
      redigerArt.set(l.id, { type: l.type, fravaerNormtak: l.fravaerNormtak, navn: l.navn });
    }
    for (const r of input.nyeRader.timer) {
      krevRadInnenforTak(r.timer, redigerSatsEnhet.get(r.lonnsartId));
    }
  }

  // V20/PK4a — vurder timetallet pr. timer-rad mot pause + vindu. Edit
  // erstatter hele det pending timer-settet, så vinduet (PK5) regnes fra de
  // nye radenes fraTid, og bæreren spores på tvers av settet (kun-én).
  const { pauseVindu: redigerPauseVindu, standardPauseMin: redigerStdPause } =
    await hentPauseVinduForSedel(
      sheet.organizationId,
      sheet.dato,
      input.nyeRader.timer.map((r) => ({ fraTid: r.fraTid })),
    );
  let redigerBaererTatt = false;
  const timerPause: number[] = [];
  for (const r of input.nyeRader.timer) {
    const v = vurderRadTimer({
      modus: "interaktiv",
      satsEnhet: redigerSatsEnhet.get(r.lonnsartId),
      fraTid: r.fraTid,
      tilTid: r.tilTid,
      timer: r.timer,
      pauseMinAngitt: r.pauseMin,
      pauseVindu: redigerPauseVindu,
      standardPauseMin: redigerStdPause,
      finnesAlleredeBaerer: redigerBaererTatt,
    });
    if (v.kast) {
      avvisTimerAvvik(
        r.fraTid ?? "",
        r.tilTid ?? "",
        r.timer,
        redigerPauseVindu,
        r.pauseMin ?? 0,
      );
    }
    if (v.pauseMin > 0) redigerBaererTatt = true;
    timerPause.push(v.pauseMin);
  }
  // PK6: hodet = Σ rad.pauseMin. Edit erstatter alle pending (MOVE til
  // historikk), så post-state Σ = Σ de nye radenes vurderte pause.
  const redigerSumPause = timerPause.reduce((s, p) => s + p, 0);

  const naa = new Date();

  // O25: en rettet rad beholder originalens flagg; en ny rad i edit-settet er arbeid.
  // Lønnsarten avgjør aldri om noe er reise.
  const eksErReise = new Map(eksTimer.map((e) => [e.id, e.erReise]));
  const redigerErReise = (r: { originalId: string | null }) =>
    r.originalId ? (eksErReise.get(r.originalId) ?? false) : false;
  // B10 (§ 11.10.4): edit-settet erstatter alle pending timer-rader. Øker det fravær
  // med tak og etterlater dagen over taket, avvises det med tallene; en retting som
  // senker fraværet på en dag i brudd godtas (attestanten retter slik).
  if (input.nyeRader.timer.some((r) => harNormtak(redigerArt.get(r.lonnsartId)))) {
    await krevFravaerInnenforTak(ctx.prismaTimer, sheet, (foer) => [
      ...foer.filter((r) => r.attestertStatus !== "pending"),
      ...input.nyeRader.timer.map((r) => ({
        timer: r.timer,
        erReise: redigerErReise(r),
        lonnsart: redigerArt.get(r.lonnsartId) ?? null,
      })),
    ]);
  }
  // Pause-modell (2026-05-17): beregn pauseMin fra pauseFra/pauseTil.
  // Hvis begge undefined: ikke rør pause-feltene.
  // Hvis null eller delvis null: nullstill begge + pauseMin = 0.
  // Ellers: beregn minutter mellom HH:MM-tidspunktene.
  // V20/PK6: pauseFra/pauseTil er fortsatt vindu-kolonner (visning), men
  // hodet `pauseMin` er nå DERIVERT (Σ rad), ikke differansen av vinduet —
  // radens matpause er kilden. Validerer fortsatt at vinduet er gyldig.
  const paussFeltGitt =
    input.pauseFra !== undefined || input.pauseTil !== undefined;
  let pauseUpdate: {
    pauseFra: string | null;
    pauseTil: string | null;
  } | null = null;
  if (paussFeltGitt) {
    if (input.pauseFra && input.pauseTil) {
      const [fH = 0, fM = 0] = input.pauseFra.split(":").map(Number);
      const [tH = 0, tM = 0] = input.pauseTil.split(":").map(Number);
      const diff = tH * 60 + tM - (fH * 60 + fM);
      if (diff <= 0) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "pauseTil må være etter pauseFra",
        });
      }
      pauseUpdate = { pauseFra: input.pauseFra, pauseTil: input.pauseTil };
    } else {
      pauseUpdate = { pauseFra: null, pauseTil: null };
    }
  }

  // w9: maskin høyst jobbens arbeid sjekkes sist i transaksjonen under.


  // Kort-id (spec § 4.3): ny rad med `parentRadId` arver originalens id når nøkkelen
  // er lik; ellers regel 3 (sikreKortId etter transaksjonen).
  const redigerKortKontekst = await lastSedelKortKontekst(ctx.prismaTimer, sheet.id);
  const originalKort = new Map(
    [...eksTimer, ...eksTillegg, ...eksMaskin].map((r) => [r.id, r] as const),
  );
  // § 8.22 punkt 3: reise beholder også kortet når nøkkelen er uendret; arbeid↔reise → regel 3.
  const arvKortId = (
    rad: {
      originalId: string | null;
      projectId?: string | null;
      byggeplassId?: string | null;
      externalCostObjectId?: string | null;
    },
    erReise = false,
  ) => {
    const lagret = rad.originalId ? (originalKort.get(rad.originalId) ?? null) : null;
    return kortIdForSkriving(redigerKortKontekst, {
      lagret: lagret && ((lagret as { erReise?: boolean }).erReise ?? false) === erReise ? lagret : null,
      ny: {
        projectId: rad.projectId ?? null,
        byggeplassId: rad.byggeplassId ?? null,
        externalCostObjectId: rad.externalCostObjectId ?? null,
      },
    });
  };

  // Ordre d2a punkt 9 — valg (a): rettingen oppdaterer radene på stedet.
  // En rad med `originalId` beholder id, kort-id og koblingene (maskin og vare →
  // timerad). Bare rader som faktisk endres eller slettes får historikkpost; en
  // uendret rad røres ikke. Ekstra rader med samme `originalId` (deling i
  // klienten) opprettes med `parentRadId` = originalen; maskin-delene arver
  // originalens `sheetTimerId`. Rader uten `originalId` opprettes.
  // Målt før valget: telefonen bytter ut alle radene på en sedel ved henting
  // (timerSync.ts, pull-erstatning pr. sedel), og nettleseren leser bare
  // `parentRadId` (kanSplittes) — ingen av dem er avhengig av ny id ved retting.
  const plan = planleggRedigering({
    eksTimer,
    eksTillegg,
    eksMaskin,
    nyeTimer: input.nyeRader.timer.map((rad, i) => ({
      originalId: rad.originalId,
      data: {
        lonnsartId: rad.lonnsartId,
        aktivitetId: rad.aktivitetId,
        projectId: rad.projectId ?? null,
        utenProsjekt: !rad.projectId,
        externalCostObjectId: rad.externalCostObjectId ?? null,
        byggeplassId: rad.byggeplassId ?? null,
        fraTid: rad.fraTid ?? null,
        tilTid: rad.tilTid ?? null,
        timer: rad.timer,
        pauseMin: timerPause[i] ?? 0,
        vehicleId: rad.vehicleId ?? null,
        erReise: redigerErReise(rad),
        kortId: arvKortId(rad, redigerErReise(rad)),
        // Punkt 7: bare når «Rett» sender den; ellers sammenlignes og skrives den ikke.
        ...(rad.beskrivelse !== undefined ? { beskrivelse: rad.beskrivelse } : {}),
      },
    })),
    nyeTillegg: input.nyeRader.tillegg.map((rad) => ({
      originalId: rad.originalId,
      data: {
        tilleggId: rad.tilleggId,
        projectId: rad.projectId,
        utenProsjekt: rad.projectId === null,
        antall: rad.antall,
        kommentar: rad.kommentar ?? null,
        byggeplassId: rad.byggeplassId ?? null,
        externalCostObjectId: rad.externalCostObjectId ?? null,
        kortId: arvKortId(rad),
      },
    })),
    nyeMaskin: input.nyeRader.maskin.map((rad) => ({
      originalId: rad.originalId,
      data: {
        vehicleId: rad.vehicleId,
        projectId: rad.projectId,
        externalCostObjectId: rad.externalCostObjectId ?? null,
        byggeplassId: rad.byggeplassId ?? null,
        fraTid: rad.fraTid ?? null,
        tilTid: rad.tilTid ?? null,
        timer: rad.timer,
        mengde: rad.mengde ?? null,
        enhet: rad.enhet ?? null,
        kortId: arvKortId(rad),
      },
    })),
  });

  // R24 (§ 12.2, w9-tillegget): maskiner som er nye, endret, eller som mister en
  // kobling de hadde, kobles til jobbens timerad i transaksjonen under — en
  // uendret ukoblet rad røres ikke. Jobb uten arbeid → avvist.
  const maskinerSomKobles = await maskinerSomSkalKobles(ctx.prismaTimer, sheet.id, plan);

  // A7b (Kenneth 2026-11-27: «La den følge»): timerad som bytter underprosjekt eller
  // byggeplass i samme prosjekt, tar med maskinene i kortet — en ukoblet førermaskin kobles
  // først (med radens gamle kort-id), så får de koblede radens sted under. Samme regel som
  // `oppdaterTimerRad`. Prosjektbytte på arbeid tas i `prosjektByttetTimer` under. Koblet vare
  // (egen database) følger underprosjektet etter transaksjonen, som `flyttTimerRadEco`.
  const stedEndretTimer = plan.timer.oppdater.filter((o) => {
    const d = o.data as { projectId?: string | null; externalCostObjectId?: string | null; byggeplassId?: string | null };
    return (
      o.foer.projectId !== null &&
      (d.projectId ?? null) === o.foer.projectId &&
      ((d.externalCostObjectId ?? null) !== (o.foer.externalCostObjectId ?? null) ||
        (d.byggeplassId ?? null) !== (o.foer.byggeplassId ?? null))
    );
  });
  // A7b tillegg 2 (Kenneth 2026-11-28: «Ja, la den følge»): arbeid som bytter prosjekt i
  // rettingen, tar med maskin og vare — underprosjekt og byggeplass er timeradens i det nye
  // prosjektet. Reisen holdes utenfor (sperren under).
  const prosjektByttetTimer = plan.timer.oppdater.filter((o) => {
    const d = o.data as { projectId?: string | null; erReise?: boolean };
    return o.foer.projectId !== null && !!d.projectId && d.projectId !== o.foer.projectId && !d.erReise;
  });
  // A7c («LØSNING GODKJENT (a)»: en reise med koblet maskin eller vare bytter ikke prosjekt):
  // samme sperre som `oppdaterTimerRad` og `rettRadFelt`, her for `redigerSedelRader` (felles kropp).
  for (const o of plan.timer.oppdater) {
    const d = o.data as { projectId?: string | null; erReise?: boolean };
    const erReise = o.foer.erReise || !!d.erReise;
    if (erReise && (d.projectId ?? null) !== o.foer.projectId) {
      await krevIngenKoblingVedProsjektbytte(ctx, sheet.id, o.foer.id);
    }
  }
  const slettedeTimerIder = plan.timer.slett.map((r) => r.id);
  // Svar 3 (2026-12-06): timerad med vare slettes ikke i dagskort-modus — «Flytt varen først».
  await krevIngenVarePaaTimerad(sheet.organizationId, sheet.id, slettedeTimerIder);
  // Kenneth 2026-12-06: tillegg på en timerad som slettes — med mindre tillegget
  // slettes i samme plan.
  await krevIngenTilleggPaaTimerad(
    ctx.prismaTimer,
    sheet.organizationId,
    sheet.id,
    slettedeTimerIder,
    plan.tillegg.slett.map((r) => r.id),
  );
  await ctx.prismaTimer.$transaction(async (tx) => {
    const maskinFoer = await lesMaskinJobbTilstand(tx, ctx.prismaMaskin, sheet.id);
    // F4-1d: oppdater sedelen ALLTID (ikke bare ved pause-endring) — ellers
    // bumpes ikke updatedAt når leder kun redigerer rader, og de nye radene
    // blir usynlige for mobil inkrementell pull (updatedAt > sistSynk).
    await tx.dailySheet.update({
      where: { id: sheet.id },
      // PK6: hodet pauseMin = Σ rad (derivert). pauseFra/pauseTil er vindu.
      data: { ...(pauseUpdate ?? {}), pauseMin: redigerSumPause, updatedAt: new Date() },
    });
    // Historikk for rader som endres eller slettes (snapshot før endringen). SL1 (SV5): en
    // slettet rad får markøren `hendelse: "slettet"`; en retting står uten markør som før.
    const poster = [
      ...plan.timer.oppdater.map((o) => byggHistorikkPost("timer", o.foer, ctx.userId, naa)),
      ...plan.timer.slett.map((r) => byggSlettePost("timer", r, ctx.userId, naa)),
      ...plan.tillegg.oppdater.map((o) => byggHistorikkPost("tillegg", o.foer, ctx.userId, naa)),
      ...plan.tillegg.slett.map((r) => byggSlettePost("tillegg", r, ctx.userId, naa)),
      ...plan.maskin.oppdater.map((o) => byggHistorikkPost("maskin", o.foer, ctx.userId, naa)),
      ...plan.maskin.slett.map((r) => byggSlettePost("maskin", r, ctx.userId, naa)),
    ];
    if (poster.length > 0) await tx.sheetRadHistorikk.createMany({ data: poster });
    // Maskin som pekte på en timerad som slettes (bare døgn-maskiner slipper
    // gjennom R24): koblingen nulles — peker aldri på en rad som ikke finnes.
    if (slettedeTimerIder.length > 0) {
      await tx.sheetMachine.updateMany({
        where: { sheetId: sheet.id, sheetTimerId: { in: slettedeTimerIder } },
        data: { sheetTimerId: null },
      });
    }
    await tx.sheetMachine.deleteMany({ where: { id: { in: plan.maskin.slett.map((r) => r.id) } } });
    await tx.sheetTillegg.deleteMany({ where: { id: { in: plan.tillegg.slett.map((r) => r.id) } } });
    await nullTilleggUtleggKobling(tx, sheet.id, slettedeTimerIder);
    await tx.sheetTimer.deleteMany({ where: { id: { in: slettedeTimerIder } } });
    for (const o of [...stedEndretTimer, ...prosjektByttetTimer]) {
      await koblUkobledeForerMaskinerTilRad(tx, ctx.prismaMaskin, o.foer);
    }
    for (const o of plan.timer.oppdater) {
      await tx.sheetTimer.update({
        where: { id: o.foer.id },
        data: { ...o.data, parentRadId: o.foer.parentRadId ?? o.foer.id },
      });
    }
    for (const o of plan.tillegg.oppdater) {
      await tx.sheetTillegg.update({
        where: { id: o.foer.id },
        data: { ...o.data, parentRadId: o.foer.parentRadId ?? o.foer.id },
      });
    }
    for (const o of plan.maskin.oppdater) {
      await tx.sheetMachine.update({
        where: { id: o.foer.id },
        data: { ...o.data, parentRadId: o.foer.parentRadId ?? o.foer.id },
      });
    }
    for (const o of stedEndretTimer) {
      const d = o.data as { externalCostObjectId?: string | null; byggeplassId?: string | null };
      await tx.sheetMachine.updateMany({
        where: {
          sheetId: sheet.id,
          sheetTimerId: o.foer.id,
          projectId: o.foer.projectId ?? undefined,
          OR: [{ attestertStatus: null }, { attestertStatus: { notIn: ["attestert", "erstattet"] } }],
        },
        data: { byggeplassId: d.byggeplassId ?? null, externalCostObjectId: d.externalCostObjectId ?? null },
      });
    }
    for (const o of prosjektByttetTimer) {
      const d = o.data as { projectId: string; externalCostObjectId?: string | null; byggeplassId?: string | null };
      const hvor = { sheetId: sheet.id, sheetTimerId: o.foer.id, projectId: o.foer.projectId ?? undefined };
      await tx.sheetMachine.updateMany({
        where: { ...hvor, OR: [{ attestertStatus: null }, { attestertStatus: { notIn: ["attestert", "erstattet"] } }] },
        data: { projectId: d.projectId, byggeplassId: d.byggeplassId ?? null, externalCostObjectId: d.externalCostObjectId ?? null },
      });
      // Attestert og erstattet står i det gamle prosjektet (S5) og mister koblingen, som tillegget.
      await tx.sheetMachine.updateMany({
        where: { ...hvor, attestertStatus: { in: ["attestert", "erstattet"] } },
        data: { sheetTimerId: null },
      });
    }
    for (const n of plan.timer.opprett) {
      await tx.sheetTimer.create({
        data: { ...n.data, sheetId: sheet.id, attestertStatus: "pending", parentRadId: n.parentRadId },
      });
    }
    for (const n of plan.tillegg.opprett) {
      // Runde 6: et erstattende tillegg arver timeraden til raden det erstatter. KØ V5: også uten
      // prosjekt — `sikreTimeradKoblingEtterSync` under nuller den når den ikke er en reise uten prosjekt.
      const arvet = n.parentRadId
        ? ((await tx.sheetTillegg.findUnique({ where: { id: n.parentRadId }, select: { sheetTimerId: true } }))
            ?.sheetTimerId ?? null)
        : null;
      await tx.sheetTillegg.create({
        data: { ...n.data, sheetId: sheet.id, attestertStatus: "pending", parentRadId: n.parentRadId, sheetTimerId: arvet },
      });
    }
    // Runde 6, svar 1: timerad som bytter prosjekt tar tillegg og utlegg med seg (etter
    // tilleggenes egen retting, så koblingen holder «samme prosjekt»).
    for (const o of plan.timer.oppdater) {
      const nyttProsjekt = (o.data as { projectId?: string | null }).projectId ?? null;
      if (nyttProsjekt && nyttProsjekt !== o.foer.projectId) {
        await tilleggUtleggFoelgerProsjekt(tx, {
          sheetId: sheet.id,
          sheetTimerId: o.foer.id,
          projectId: nyttProsjekt,
          organizationId: sheet.organizationId,
        });
      }
    }
    // Runde 6: et tillegg attestanten flyttet til et annet prosjekt enn timeraden, mister koblingen.
    await sikreTimeradKoblingEtterSync(tx, sheet.id, []);
    // Retur 1 runde 6: tillegg og utlegg følger timeradens (ev. nye) underprosjekt.
    await arvTimeradEcoForTilleggUtlegg(tx, sheet.id);
    for (const n of plan.maskin.opprett) {
      const ny = await tx.sheetMachine.create({
        data: {
          ...n.data,
          sheetId: sheet.id,
          attestertStatus: "pending",
          parentRadId: n.parentRadId,
          sheetTimerId: n.sheetTimerId,
        },
      });
      maskinerSomKobles.push(ny.id);
    }
    // w9: kort-id før vakten, så nye rader vurderes i jobben de havner i.
    await sikreKortId(tx, sheet.id, { kontekst: redigerKortKontekst });
    await koblMaskinerTilJobb(tx, ctx.prismaMaskin, sheet.id, maskinerSomKobles);
    await krevIngenNyeMaskinBrudd(tx, ctx.prismaMaskin, sheet.id, maskinFoer);
  });
  // Varer på en slettet timerad: koblingen nulles (egen database — kan ikke
  // være i samme transaksjon). Feiler det, står varen som «uten kobling» i
  // leseren (timeraden finnes ikke); loggføres.
  if (slettedeTimerIder.length > 0) {
    try {
      await ctx.prismaVarelager.vareforbruk.updateMany({
        where: { dagsseddelId: sheet.id, sheetTimerId: { in: slettedeTimerIder } },
        data: { sheetTimerId: null },
      });
    } catch (e) {
      ctx.req.log.error({ err: e, sheetId: sheet.id }, "[rediger_sedel_rader] vare-kobling ikke nullet");
    }
  }
  // A7b + runde 7 (pkt 7, «Ja, arv timeraden»): koblet vare uten snapshot følger timeradens
  // nye underprosjekt. Feil her ruller ikke tilbake rettingen — den logges.
  for (const o of stedEndretTimer) {
    const eco = (o.data as { externalCostObjectId?: string | null }).externalCostObjectId ?? null;
    try {
      await ctx.prismaVarelager.$executeRawUnsafe(
        `UPDATE "varelager"."vareforbruk" SET "external_cost_object_id" = $1, "updated_at" = now()
         WHERE "dagsseddel_id" = $2 AND "sheet_timer_id" = $3 AND "project_id" = $4 AND "attestert_snapshot" IS NULL
           AND "external_cost_object_id" IS DISTINCT FROM $1`,
        eco,
        sheet.id,
        o.foer.id,
        o.foer.projectId,
      );
    } catch (err) {
      ctx.req.log.error(
        { err, sheetTimerId: o.foer.id, sheetId: sheet.id },
        "[rediger_sedel_rader] koblet vare ble ikke flyttet til radens underprosjekt",
      );
    }
  }
  // A7b tillegg 2: koblet vare uten snapshot følger timeraden til det nye prosjektet; attestert
  // vare står i det gamle og mister koblingen. `sikreKortId` under gir varen radens kort.
  for (const o of prosjektByttetTimer) {
    const d = o.data as { projectId: string; externalCostObjectId?: string | null; byggeplassId?: string | null };
    try {
      await ctx.prismaVarelager.$executeRawUnsafe(
        `UPDATE "varelager"."vareforbruk" SET "project_id" = $1, "byggeplass_id" = $2, "external_cost_object_id" = $3, "updated_at" = now()
         WHERE "dagsseddel_id" = $4 AND "sheet_timer_id" = $5 AND "project_id" = $6 AND "attestert_snapshot" IS NULL`,
        d.projectId,
        d.byggeplassId ?? null,
        d.externalCostObjectId ?? null,
        sheet.id,
        o.foer.id,
        o.foer.projectId,
      );
      await ctx.prismaVarelager.$executeRawUnsafe(
        `UPDATE "varelager"."vareforbruk" SET "sheet_timer_id" = NULL, "updated_at" = now()
         WHERE "dagsseddel_id" = $1 AND "sheet_timer_id" = $2 AND "project_id" = $3 AND "attestert_snapshot" IS NOT NULL`,
        sheet.id,
        o.foer.id,
        o.foer.projectId,
      );
    } catch (err) {
      ctx.req.log.error(
        { err, sheetTimerId: o.foer.id, sheetId: sheet.id },
        "[rediger_sedel_rader] koblet vare ble ikke flyttet til radens nye prosjekt",
      );
    }
  }
  const antallErstattet =
    plan.timer.oppdater.length + plan.timer.slett.length +
    plan.tillegg.oppdater.length + plan.tillegg.slett.length +
    plan.maskin.oppdater.length + plan.maskin.slett.length;
  // Kort-id: regel 3 for rader uten arvet id (rader uten original eller ny nøkkel).
  await sikreKortId(ctx.prismaTimer, sheet.id, { kontekst: redigerKortKontekst });

  // Activity-log (etter transaksjonen — separat så feilet log ikke ruller back).
  // T7-2c1: payload utvidet med originalerSnapshot + nyeSnapshot for revisjons-spor.
  await prisma.activity.create({
    data: {
      actorUserId: ctx.userId,
      organizationId: sheet.organizationId,
      targetType: "DailySheet",
      targetId: sheet.id,
      action: logg.action,
      payload: {
        ...logg.ekstra,
        antallErstattet,
        // Ordre d2a: radene oppdateres på stedet; antallErstattet = rader med historikkpost.
        rettevei: "oppdater_paa_stedet",
        antallOppdatert:
          plan.timer.oppdater.length + plan.tillegg.oppdater.length + plan.maskin.oppdater.length,
        antallSlettet: plan.timer.slett.length + plan.tillegg.slett.length + plan.maskin.slett.length,
        antallNyeTimer: input.nyeRader.timer.length,
        antallNyeTillegg: input.nyeRader.tillegg.length,
        antallNyeMaskin: input.nyeRader.maskin.length,
        sedelEier: sheet.userId,
        originalerSnapshot: {
          timer: eksTimer.map(snapshotTimer),
          tillegg: eksTillegg.map(snapshotTillegg),
          maskin: eksMaskin.map(snapshotMaskin),
        },
        nyeSnapshot: {
          timer: input.nyeRader.timer,
          tillegg: input.nyeRader.tillegg,
          maskin: input.nyeRader.maskin,
        },
      },
    },
  });

  return {
    antallErstattet,
    antallNyeTimer: input.nyeRader.timer.length,
    antallNyeTillegg: input.nyeRader.tillegg.length,
    antallNyeMaskin: input.nyeRader.maskin.length,
  };
}

// ============================================================================
//  «Slett dagsseddel» sletter alt (S1, plan § 8.22, Kenneth 2026-11-21)
// ============================================================================
// Bare et utkast kan slettes. Returnert dag rettes og sendes på nytt («returnert dag bør
// kun redigeres»); sendt og godkjent avvises som før. Slettingen tar alt som er ført på
// sedelen: timer, reise, maskin, tillegg, utlegg og GPS-forslag (kaskade), vedlegg på
// tillegg og kvitteringer på utlegg (svak FK, ingen kaskade) og varer med sedelens id
// (skjemaet `varelager`). Timer og varelager er to Prisma-klienter mot SAMME database
// (`DATABASE_URL`), så alt går i én Postgres-transaksjon: feiler ett steg, står dagen
// urørt. Flyttes varelager en dag til egen database, feiler vare-steget og hele
// slettingen ruller tilbake (lukket feil, aldri halvslettet).
// Står igjen med vilje: radhistorikken (`sheet_rad_historikk`, sporet etter rettinger) og
// filene på disk (ingen sletting av ett vedlegg rører disken i dag heller).

export interface SedelInnhold {
  timer: number;
  reise: number;
  maskin: number;
  varer: number;
  tillegg: number;
  utlegg: number;
}

export const SLETT_BARE_UTKAST = "En returnert dag kan ikke slettes. Rett den og send den på nytt.";
export const SLETT_LAAST = "Bare utkast kan slettes. Gjenåpne dagen først.";
export const SLETT_ATTESTERT =
  "Leder har attestert rader på denne dagen. Be leder gjenåpne dem før du sletter.";

/** Tell det som slettes med sedelen. Varer leses med rå SQL (annet skjema, samme database). */
async function tellSedelInnhold(
  tx: Prisma.TransactionClient | PrismaClientTimer,
  sheetId: string,
): Promise<SedelInnhold> {
  // Sekvensielt: kalles også inne i en interaktiv transaksjon (én forbindelse).
  const timer = await tx.sheetTimer.count({ where: { sheetId, erReise: false } });
  const reise = await tx.sheetTimer.count({ where: { sheetId, erReise: true } });
  const maskin = await tx.sheetMachine.count({ where: { sheetId } });
  const tillegg = await tx.sheetTillegg.count({ where: { sheetId } });
  const utlegg = await tx.sheetUtlegg.count({ where: { sheetId } });
  const varer = await tx.$queryRaw<Array<{ n: number }>>`
    SELECT count(*)::int AS n FROM "varelager"."vareforbruk" WHERE "dagsseddel_id" = ${sheetId}`;
  return { timer, reise, maskin, tillegg, utlegg, varer: varer[0]?.n ?? 0 };
}

/** Vakten: kaster når sedelen ikke kan slettes. Kjøres også inne i transaksjonen. */
async function krevSlettbar(
  tx: Prisma.TransactionClient | PrismaClientTimer,
  sheet: { id: string; status: string },
): Promise<void> {
  if (sheet.status !== "draft") {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: sheet.status === "returned" ? SLETT_BARE_UTKAST : SLETT_LAAST,
    });
  }
  // Forsvar (K4 A): attesterte rader skal aldri forsvinne ved et trykk. Et utkast skal ikke ha
  // noen, men gjenåpningens telling (gjenaapneDagsseddel) er billig å gjenta her.
  const attTimer = await tx.sheetTimer.count({ where: { sheetId: sheet.id, attestertStatus: "attestert" } });
  const attTillegg = await tx.sheetTillegg.count({ where: { sheetId: sheet.id, attestertStatus: "attestert" } });
  const attMaskin = await tx.sheetMachine.count({ where: { sheetId: sheet.id, attestertStatus: "attestert" } });
  const attVarer = await tx.$queryRaw<Array<{ n: number }>>`
    SELECT count(*)::int AS n FROM "varelager"."vareforbruk"
     WHERE "dagsseddel_id" = ${sheet.id} AND "attestert_snapshot" IS NOT NULL`;
  if (attTimer + attTillegg + attMaskin + (attVarer[0]?.n ?? 0) > 0) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: SLETT_ATTESTERT });
  }
}

/** Sletter sedelen med alt innhold i én transaksjon. Returnerer det som ble slettet. */
export async function slettSedelMedAlt(
  prismaTimer: PrismaClientTimer,
  sheetId: string,
): Promise<{ id: string; slettet: SedelInnhold }> {
  return prismaTimer.$transaction(async (tx) => {
    // Lås raden: en samtidig «send» venter til vi er ferdige, og vakten ser siste status.
    const laast = await tx.$queryRaw<Array<{ id: string; status: string }>>`
      SELECT "id", "status" FROM "timer"."daily_sheets" WHERE "id" = ${sheetId} FOR UPDATE`;
    const sheet = laast[0];
    if (!sheet) throw new TRPCError({ code: "NOT_FOUND", message: "Dagsseddelen finnes ikke" });
    await krevSlettbar(tx, sheet);
    const slettet = await tellSedelInnhold(tx, sheet.id);

    const tilleggIder = (await tx.sheetTillegg.findMany({ where: { sheetId: sheet.id }, select: { id: true } })).map((r) => r.id);
    const utleggIder = (await tx.sheetUtlegg.findMany({ where: { sheetId: sheet.id }, select: { id: true } })).map((r) => r.id);
    if (tilleggIder.length > 0) {
      await tx.sheetTilleggVedlegg.deleteMany({ where: { sheetTilleggId: { in: tilleggIder } } });
    }
    if (utleggIder.length > 0) {
      await tx.sheetUtleggVedlegg.deleteMany({ where: { sheetUtleggId: { in: utleggIder } } });
    }
    await tx.$executeRaw`DELETE FROM "varelager"."vareforbruk" WHERE "dagsseddel_id" = ${sheet.id}`;
    // Kaskade på sheetId: timer (med reise), forslag, tillegg, utlegg, maskin.
    await tx.dailySheet.delete({ where: { id: sheet.id } });
    return { id: sheet.id, slettet };
  });
}

// ============================================================================
//  «Slett jobben» sletter ett jobbkort (retur O8 tillegg 2, plan § 8.22 punkt 5)
// ============================================================================
// Kenneth 2026-11-22: «vi kan ikke slette feilført kort heller.» Jobbkortet er radene med samme
// kort-id på sedelen. Slettingen tar kortets timer, reise, maskiner (også de som hører til en
// av kortets timerader), tillegg med vedlegg, utlegg med kvitteringer og varer (kort-id eller
// en av kortets timerader). Dagsseddelen og de andre kortene står. Samme vern som «Slett dagen»
// (S1): ingen attestert rad og ingen vare med `attestert_snapshot` i kortet. Status: det som
// kan redigeres i dag (utkast og returnert, `erRedigerbar`), som «fjern rad». Rader med status
// «erstattet» (spor etter rettinger på en returnert dag) slettes ikke og telles ikke; heller
// ikke radhistorikken eller GPS-forslagene (`sheet_timer_forslag`).

export const SLETT_KORT_ATTESTERT =
  "Leder har attestert rader i denne jobben. Be leder gjenåpne dem før du sletter.";

const IKKE_ERSTATTET = { not: "erstattet" } as const;

/** Kortets innhold. Maskiner og varer følger også kortets timerader. */
async function hentKortInnhold(
  tx: Prisma.TransactionClient | PrismaClientTimer,
  sheetId: string,
  kortId: string,
) {
  const timer = await tx.sheetTimer.findMany({
    where: { sheetId, kortId, attestertStatus: IKKE_ERSTATTET },
    select: { id: true, erReise: true, attestertStatus: true },
  });
  const timerIder = timer.map((r) => r.id);
  const maskiner = await tx.sheetMachine.findMany({
    where: {
      sheetId,
      attestertStatus: IKKE_ERSTATTET,
      OR: [{ kortId }, ...(timerIder.length > 0 ? [{ sheetTimerId: { in: timerIder } }] : [])],
    },
    select: { id: true, attestertStatus: true },
  });
  const tillegg = await tx.sheetTillegg.findMany({
    where: { sheetId, kortId, attestertStatus: IKKE_ERSTATTET },
    select: { id: true, attestertStatus: true },
  });
  const utlegg = await tx.sheetUtlegg.findMany({ where: { sheetId, kortId }, select: { id: true } });
  const varer = await tx.$queryRaw<Array<{ id: string; attestert: boolean }>>`
    SELECT "id", ("attestert_snapshot" IS NOT NULL) AS attestert FROM "varelager"."vareforbruk"
     WHERE "dagsseddel_id" = ${sheetId}
       AND ("kort_id" = ${kortId}
            OR "sheet_timer_id" = ANY(${timerIder}))`;
  const innhold: SedelInnhold = {
    timer: timer.filter((r) => !r.erReise).length,
    reise: timer.filter((r) => r.erReise).length,
    maskin: maskiner.length,
    varer: varer.length,
    tillegg: tillegg.length,
    utlegg: utlegg.length,
  };
  const attestert =
    timer.some((r) => r.attestertStatus === "attestert") ||
    maskiner.some((r) => r.attestertStatus === "attestert") ||
    tillegg.some((r) => r.attestertStatus === "attestert") ||
    varer.some((v) => v.attestert);
  return { timer, maskiner, tillegg, utlegg, varer, innhold, attestert };
}

type KortInnhold = Awaited<ReturnType<typeof hentKortInnhold>>;

/** Vakten for ett kort: kaster når kortet ikke kan slettes. */
function krevKortSlettbar(sheet: { status: string }, kort: KortInnhold): void {
  if (!erRedigerbar(sheet.status)) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: `Dagsseddel er låst (status: ${sheet.status})` });
  }
  const n = Object.values(kort.innhold).reduce((a, b) => a + b, 0);
  if (n === 0) throw new TRPCError({ code: "NOT_FOUND", message: "Jobben finnes ikke på dagsseddelen" });
  if (kort.attestert) throw new TRPCError({ code: "PRECONDITION_FAILED", message: SLETT_KORT_ATTESTERT });
}

/**
 * R1 b3: `activity_log` for sletting på returnert dag (`fjern_timer_rad` / `slett_kort`). Prosjektet
 * er ikke kjent pr. sedel; logg-feil stopper ikke slettingen (som `del_jobb`).
 */
async function loggSlettingPaaRetur(
  userId: string,
  sheet: { id: string; organizationId: string; userId: string },
  action: "fjern_timer_rad" | "slett_kort",
  payload: Record<string, unknown>,
  projectId: string | null = null,
): Promise<void> {
  try {
    await prisma.activity.create({
      data: {
        actorUserId: userId,
        organizationId: sheet.organizationId,
        projectId,
        targetType: "DailySheet",
        targetId: sheet.id,
        action,
        payload: { sedelEier: sheet.userId, ...payload } as Prisma.InputJsonValue,
      },
    });
  } catch {
    // Sporet i `sheet_rad_historikk` står; bare loggposten mangler.
  }
}

/** Sletter ett jobbkort i én transaksjon. Dagsseddelen står. */
export async function slettKortMedAlt(
  prismaTimer: PrismaClientTimer,
  sheetId: string,
  kortId: string,
  /** R1 b3: den som sletter — på returnert dag skrives radene til historikken med denne. */
  aktorUserId?: string,
): Promise<{ id: string; kortId: string; slettet: SedelInnhold }> {
  return prismaTimer.$transaction(async (tx) => {
    // Lås sedelen: en samtidig «send» venter, og vakten ser siste status.
    const laast = await tx.$queryRaw<Array<{ id: string; status: string }>>`
      SELECT "id", "status" FROM "timer"."daily_sheets" WHERE "id" = ${sheetId} FOR UPDATE`;
    const sheet = laast[0];
    if (!sheet) throw new TRPCError({ code: "NOT_FOUND", message: "Dagsseddelen finnes ikke" });
    const kort = await hentKortInnhold(tx, sheet.id, kortId);
    krevKortSlettbar(sheet, kort);

    // R1 b3 / SL1: returnert dag — alle linjene til historikken før de slettes, også utlegg og
    // varer med innholdet (S2 ja). Varene leses med rå SQL på samme transaksjon (annet skjema,
    // samme database), så sporet og slettingen står eller faller sammen.
    const sporet = sheet.status === "returned" && !!aktorUserId;
    if (sporet) {
      const [t, m, ti, u, v] = await Promise.all([
        tx.sheetTimer.findMany({ where: { id: { in: kort.timer.map((r) => r.id) } } }),
        tx.sheetMachine.findMany({ where: { id: { in: kort.maskiner.map((r) => r.id) } } }),
        tx.sheetTillegg.findMany({ where: { id: { in: kort.tillegg.map((r) => r.id) } } }),
        tx.sheetUtlegg.findMany({ where: { id: { in: kort.utlegg.map((r) => r.id) } } }),
        lesVarerForSpor(tx, kort.varer.map((r) => r.id)),
      ]);
      await skrivSlettespor(
        tx,
        [
          ...t.map((rad) => ({ radType: "timer" as const, rad })),
          ...m.map((rad) => ({ radType: "maskin" as const, rad })),
          ...ti.map((rad) => ({ radType: "tillegg" as const, rad })),
          ...u.map((rad) => ({ radType: "utlegg" as const, rad })),
          ...v.map((rad) => ({ radType: "vare" as const, rad })),
        ],
        aktorUserId,
      );
    }

    const tilleggIder = kort.tillegg.map((r) => r.id);
    const utleggIder = kort.utlegg.map((r) => r.id);
    const vareIder = kort.varer.map((v) => v.id);
    if (vareIder.length > 0) {
      await tx.$executeRaw`DELETE FROM "varelager"."vareforbruk" WHERE "id" = ANY(${vareIder})`;
    }
    if (tilleggIder.length > 0) {
      await tx.sheetTilleggVedlegg.deleteMany({ where: { sheetTilleggId: { in: tilleggIder } } });
      await tx.sheetTillegg.deleteMany({ where: { id: { in: tilleggIder } } });
    }
    if (utleggIder.length > 0) {
      await tx.sheetUtleggVedlegg.deleteMany({ where: { sheetUtleggId: { in: utleggIder } } });
      await tx.sheetUtlegg.deleteMany({ where: { id: { in: utleggIder } } });
    }
    if (kort.maskiner.length > 0) {
      await tx.sheetMachine.deleteMany({ where: { id: { in: kort.maskiner.map((r) => r.id) } } });
    }
    if (kort.timer.length > 0) {
      await nullTilleggUtleggKobling(tx, sheet.id, kort.timer.map((r) => r.id));
      await tx.sheetTimer.deleteMany({ where: { id: { in: kort.timer.map((r) => r.id) } } });
    }
    return { id: sheet.id, kortId, slettet: kort.innhold };
  });
}

/**
 * PDF-kvittering (Kenneth 2026-12-05 «Ja»): sendes urørt, men over grensen avvises den også
 * her (`kvitteringPdfInnenforGrense`) — samme regel som web og telefon.
 */
const KVITTERING_PDF_FOR_STOR = {
  message: `PDF-kvitteringen er større enn ${KVITTERING_PDF_MAKS_MB} MB.`,
  path: ["fileSize"],
};

/** Linjestatuser som gjør at dagen ikke er ferdig attestert (erstattet = historikk, S5). */
const IKKE_FERDIG = ["pending", "returnert"] as const;

/** B118 leveranse 2: «Klar for lønn» — sendt, ingen ventende/returnerte linjer, minst én attestert. */
function erKlarForLonnSedel(s: {
  status: string;
  timer: { attestertStatus: string | null }[];
  tillegg: { attestertStatus: string | null }[];
  maskiner: { attestertStatus: string | null }[];
}): boolean {
  const linjer = [...s.timer, ...s.tillegg, ...s.maskiner].filter((l) => l.attestertStatus !== "erstattet");
  return (
    s.status === "sent" &&
    linjer.some((l) => l.attestertStatus === "attestert") &&
    !linjer.some((l) => (IKKE_FERDIG as readonly string[]).includes(l.attestertStatus ?? "pending"))
  );
}

type RadIderInput = { timerIder: string[]; tilleggIder: string[]; maskinIder: string[] };

/**
 * B118: de ventende timer-, tillegg- og maskinlinjene pr. dag som `userId` har attesteringsrett
 * til — prosjektlederen sine prosjekter, firma-admin alle. Retten avgjøres av samme regel som
 * `krevAttesteringsrettForRader` (én sjekk pr. dag, prosjekt og art), så utvalget og vakten
 * aldri kan avvike fra det `attesterRader` godtar.
 */
async function ventendeMedRett(
  prismaTimer: PrismaClientTimer,
  userId: string,
  sheetIds: readonly string[],
): Promise<Map<string, RadIderInput>> {
  const hvor = { where: { sheetId: { in: [...sheetIds] }, attestertStatus: "pending" } };
  const [timer, tillegg, maskin] = await Promise.all([
    prismaTimer.sheetTimer.findMany({ ...hvor, select: { id: true, sheetId: true, projectId: true, erReise: true } }),
    prismaTimer.sheetTillegg.findMany({ ...hvor, select: { id: true, sheetId: true, projectId: true } }),
    prismaTimer.sheetMachine.findMany({ ...hvor, select: { id: true, sheetId: true, projectId: true } }),
  ]);
  const rett = new Map<string, boolean>();
  const harRett = async (r: { sheetId: string; projectId: string | null; tilleggUtenProsjekt?: boolean; erReise?: boolean | null }) => {
    const nokkel = `${r.sheetId}|${r.projectId}|${r.tilleggUtenProsjekt === true}|${r.projectId === null && r.erReise === true}`;
    let ok = rett.get(nokkel);
    if (ok === undefined) {
      try {
        await krevAttesteringsrettForRader(prismaTimer, userId, [r]);
        ok = true;
      } catch (e) {
        if (!(e instanceof TRPCError) || e.code !== "FORBIDDEN") throw e;
        ok = false;
      }
      rett.set(nokkel, ok);
    }
    return ok;
  };
  const ut = new Map<string, RadIderInput>(sheetIds.map((id) => [id, { timerIder: [], tilleggIder: [], maskinIder: [] }]));
  for (const r of timer) if (await harRett(r)) ut.get(r.sheetId)!.timerIder.push(r.id);
  for (const r of tillegg) if (await harRett({ ...r, tilleggUtenProsjekt: r.projectId === null })) ut.get(r.sheetId)!.tilleggIder.push(r.id);
  for (const r of maskin) if (await harRett(r)) ut.get(r.sheetId)!.maskinIder.push(r.id);
  return ut;
}

/**
 * B118 leveranse 2 (S2 B): kan kalleren sette dagen «accepted»? Ett trinn: ja (leveranse 1).
 * To trinn: bare lønnsansvarlig — firma-admin eller sitedoc_admin (`attesteringsOmfang` «alle»).
 */
async function kanSetteDagenAttestert(
  ctx: { prisma: Context["prisma"]; userId: string },
  organizationId: string | null,
  cache: Map<string, boolean>,
): Promise<boolean> {
  const nokkel = organizationId ?? "";
  const kjent = cache.get(nokkel);
  if (kjent !== undefined) return kjent;
  const svar =
    (await hentAttesteringTrinn(ctx.prisma, organizationId)) === "ett" ||
    (organizationId !== null && (await attesteringsOmfang(ctx.userId, organizationId)).type === "alle");
  cache.set(nokkel, svar);
  return svar;
}

/**
 * B118 leveranse 2 — trinn 2 i `attesterDager`: lønnsansvarlig attesterer en «Klar for lønn»-dag
 * (`sent`, ingen ventende eller returnerte linjer, ingen egne linjer å ta). Samme vakter som
 * linjeattesteringen: rett i firmaet, ikke egen dag, dagen hos attestanten, overlapp (A-4/B88) og
 * normtak (B10). Vaktene kjøres først; `attester()` skrives etter linjeattesteringen i samme kall,
 * så en sperre på én dag aldri gir et halvt resultat. Dager kalleren ikke kan ta, er ikke med.
 */
async function attesterKlareDager(
  ctx: { prisma: Context["prisma"]; prismaTimer: PrismaClientTimer; userId: string },
  sheetIds: readonly string[],
): Promise<{ ider: string[]; attester: () => Promise<void> }> {
  const ingen = { ider: [] as string[], attester: async () => {} };
  if (sheetIds.length === 0) return ingen;
  const uferdig = { none: { attestertStatus: { in: [...IKKE_FERDIG] } } };
  const kandidater = await ctx.prismaTimer.dailySheet.findMany({
    where: { id: { in: [...sheetIds] }, status: "sent", timer: uferdig, tillegg: uferdig, maskiner: uferdig },
    select: { id: true, organizationId: true, dato: true },
  });
  const omfang = new Map<string, boolean>();
  const klare: typeof kandidater = [];
  for (const d of kandidater) {
    if (!d.organizationId) continue;
    let alle = omfang.get(d.organizationId);
    if (alle === undefined) {
      alle = (await attesteringsOmfang(ctx.userId, d.organizationId)).type === "alle";
      omfang.set(d.organizationId, alle);
    }
    if (alle) klare.push(d);
  }
  if (klare.length === 0) return ingen;
  const ider = klare.map((d) => d.id);
  await krevIkkeEgenSedelPaaId(ctx.prismaTimer, ctx.userId, ider);
  await krevDagHosAttestant(ctx.prismaTimer, ider, ["sent"]);
  await krevIngenUavklartOverlapp(ctx.prismaTimer, ider);
  await krevIngenNormtakBrudd(
    ctx.prismaTimer,
    klare.map((d) => ({ id: d.id, organizationId: d.organizationId!, dato: d.dato })),
  );
  return {
    ider,
    attester: async () => {
      const naa = new Date();
      await ctx.prismaTimer.dailySheet.updateMany({
        where: { id: { in: ider }, status: "sent" },
        data: { status: "accepted", attestertAvUserId: ctx.userId, attestertVed: naa, updatedAt: naa },
      });
    },
  };
}

/**
 * Attesterer linjene (`attesterRader` og `attesterDager`): samme vakter, snapshot og «accepted».
 * `dagsvakt` (B118): hver berørt dag må tas helt for kallerens linjer.
 */
async function utforAttesterRader(
  ctx: { prisma: Context["prisma"]; prismaTimer: PrismaClientTimer; userId: string },
  radIder: RadIderInput,
  dagsvakt: boolean,
): Promise<{ antallAttestert: number; ferdigeSedler: string[] }> {
      const { timerIder, tilleggIder, maskinIder } = radIder;
      if (timerIder.length + tilleggIder.length + maskinIder.length === 0) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Ingen rader valgt for attestering",
        });
      }

      const [timerRader, tilleggRader, maskinRader] = await Promise.all([
        ctx.prismaTimer.sheetTimer.findMany({
          where: { id: { in: timerIder } },
          include: { lonnsart: true, aktivitet: true },
        }),
        ctx.prismaTimer.sheetTillegg.findMany({
          where: { id: { in: tilleggIder } },
          include: { tillegg: true },
        }),
        ctx.prismaTimer.sheetMachine.findMany({
          where: { id: { in: maskinIder } },
        }),
      ]);

      if (
        timerRader.length !== timerIder.length ||
        tilleggRader.length !== tilleggIder.length ||
        maskinRader.length !== maskinIder.length
      ) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Én eller flere rader finnes ikke",
        });
      }

      const alle = [
        ...timerRader.map((r) => ({ sheetId: r.sheetId, projectId: r.projectId, attestertStatus: r.attestertStatus, erReise: r.erReise })),
        ...tilleggRader.map((r) => ({
          sheetId: r.sheetId,
          projectId: r.projectId,
          attestertStatus: r.attestertStatus,
          tilleggUtenProsjekt: r.projectId === null,
        })),
        ...maskinRader.map((r) => ({ sheetId: r.sheetId, projectId: r.projectId, attestertStatus: r.attestertStatus })),
      ];

      if (alle.some((r) => r.attestertStatus !== "pending")) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "Kun rader med status «pending» kan attesteres",
        });
      }

      // Auth: attesteringsrett per (sedel-firma, prosjekt) — H1.
      await krevAttesteringsrettForRader(ctx.prismaTimer, ctx.userId, alle);
      await krevIkkeEgenSedelPaaId(ctx.prismaTimer, ctx.userId, alle.map((r) => r.sheetId));
      await krevDagHosAttestant(ctx.prismaTimer, alle.map((r) => r.sheetId), ["sent"]);

      // B118 (Kenneth 2026-12-06 «vi må attestere pr dag»; S1): hver dag som berøres, attesteres
      // helt — alle ventende linjer kalleren har rett til. En eldre app krysser av alle som standard
      // og passerer; et utvalg som etterlater egne linjer på dagen, avvises.
      if (dagsvakt) {
        const valgteIder = new Set([...timerIder, ...tilleggIder, ...maskinIder]);
        const egne = await ventendeMedRett(ctx.prismaTimer, ctx.userId, Array.from(new Set(alle.map((r) => r.sheetId))));
        const mangler = [...egne.values()].some((d) =>
          [...d.timerIder, ...d.tilleggIder, ...d.maskinIder].some((id) => !valgteIder.has(id)),
        );
        if (mangler) {
          throw nokkelFeil("PRECONDITION_FAILED", "Attester hele dagen.", "timer.feil.attesterHeleDagen");
        }
      }

      const naa = new Date();
      const uniqueSheetIds = Array.from(new Set(alle.map((r) => r.sheetId)));

      // V19.5 (A-4): attesteringen blokkeres mens en sedel har uavklart overlapp
      // (PC ↔ mobil). Gjelder også delvis rad-attestering — ingen del av en sedel
      // med ventende valg skal attesteres. Delt helper (samme i `attester`).
      await krevIngenUavklartOverlapp(ctx.prismaTimer, uniqueSheetIds);

      // ORDRE 2 STEG 1 — uke-nivå overtidsgrunnlag per sedel (etterprøvbart
      // snapshot). Cache per (bruker + uke) så samme uke ikke beregnes flere
      // ganger. sheetGrunnlag: sheetId → grunnlag (null hvis org mangler).
      const sheetInfo = await ctx.prismaTimer.dailySheet.findMany({
        where: { id: { in: uniqueSheetIds } },
        select: { id: true, dato: true, userId: true, organizationId: true },
      });
      // B10 (F9 = A): en dato i brudd attesteres ikke — hele datoen, også arbeidsradene.
      await krevIngenNormtakBrudd(ctx.prismaTimer, sheetInfo);
      const ukeCache = new Map<string, Overtidsgrunnlag>();
      const sheetGrunnlag = new Map<string, Overtidsgrunnlag | null>();
      for (const sh of sheetInfo) {
        if (!sh.organizationId) {
          sheetGrunnlag.set(sh.id, null);
          continue;
        }
        const key = `${sh.userId}-${mandagIso(sh.dato)}`;
        let g = ukeCache.get(key);
        if (!g) {
          g = await byggUkeOvertidsgrunnlag(
            ctx.prismaTimer,
            sh.organizationId,
            sh.userId,
            sh.dato,
          );
          ukeCache.set(key, g);
        }
        sheetGrunnlag.set(sh.id, g);
      }

      // Bygg snapshot-operasjoner per rad (Fase 0 A.7)
      const operations = [
        ...timerRader.map((rad) =>
          ctx.prismaTimer.sheetTimer.update({
            where: { id: rad.id },
            data: {
              attestertStatus: "attestert",
              attestertAvUserId: ctx.userId,
              attestertVed: naa,
              attestertSnapshot: {
                lonnsartId: rad.lonnsart.id,
                kode: rad.lonnsart.kode,
                navn: rad.lonnsart.navn,
                type: rad.lonnsart.type,
                prisMotKunde: rad.lonnsart.prisMotKunde?.toString() ?? null,
                internkostnad: rad.lonnsart.internkostnad?.toString() ?? null,
                sats: rad.lonnsart.sats?.toString() ?? null,
                satsEnhet: rad.lonnsart.satsEnhet,
                aktivitetId: rad.aktivitet.id,
                aktivitetKode: rad.aktivitet.kode,
                aktivitetNavn: rad.aktivitet.navn,
                // ORDRE 2 STEG 1: etterprøvbart overtidsgrunnlag (uke-nivå).
                overtidsgrunnlag: (sheetGrunnlag.get(rad.sheetId) ?? null) as unknown as Prisma.InputJsonValue,
                attestertVed: naa.toISOString(),
              },
            },
          }),
        ),
        ...tilleggRader.map((rad) =>
          ctx.prismaTimer.sheetTillegg.update({
            where: { id: rad.id },
            data: {
              attestertStatus: "attestert",
              attestertAvUserId: ctx.userId,
              attestertVed: naa,
              attestertSnapshot: {
                tilleggId: rad.tillegg.id,
                kode: rad.tillegg.kode,
                navn: rad.tillegg.navn,
                type: rad.tillegg.type,
                prisMotKunde: rad.tillegg.prisMotKunde?.toString() ?? null,
                internkostnad: rad.tillegg.internkostnad?.toString() ?? null,
                attestertVed: naa.toISOString(),
              },
            },
          }),
        ),
        ...maskinRader.map((rad) =>
          ctx.prismaTimer.sheetMachine.update({
            where: { id: rad.id },
            data: {
              attestertStatus: "attestert",
              attestertAvUserId: ctx.userId,
              attestertVed: naa,
              attestertSnapshot: {
                vehicleId: rad.vehicleId,
                timer: rad.timer.toString(),
                mengde: rad.mengde !== null ? rad.mengde.toString() : null,
                enhet: rad.enhet,
                attestertVed: naa.toISOString(),
              },
            },
          }),
        ),
        // M2 RETUR 3 (Kenneth 2026-12-02 «Vi mangler dette på telefon»): delvis attestering
        // rører ellers ikke sedelen, og telefonens delta-pull (`updatedAt > sistSynk`) henter
        // da aldri «Attestert». Samme bump som `touchSedel`/`gjenaapneRader`.
        ctx.prismaTimer.dailySheet.updateMany({
          where: { id: { in: uniqueSheetIds } },
          data: { updatedAt: naa },
        }),
      ];

      await ctx.prismaTimer.$transaction(operations);

      // Post-transaction: dagen blir "accepted" når ingen linje står ventende eller returnert
      // (B118: «når siste linje er attestert»). En erstattet linje (S5) er historikk og teller ikke.
      // B118 leveranse 2: i et firma med to trinn setter bare lønnsansvarlig dagen «accepted»;
      // ellers står den «Klar for lønn» (`sent`, alle linjer attestert).
      const trinnCache = new Map<string, boolean>();
      for (const sheetId of uniqueSheetIds) {
        const [pendingT, pendingTL, pendingM] = await Promise.all([
          ctx.prismaTimer.sheetTimer.count({
            where: { sheetId, attestertStatus: { in: [...IKKE_FERDIG] } },
          }),
          ctx.prismaTimer.sheetTillegg.count({
            where: { sheetId, attestertStatus: { in: [...IKKE_FERDIG] } },
          }),
          ctx.prismaTimer.sheetMachine.count({
            where: { sheetId, attestertStatus: { in: [...IKKE_FERDIG] } },
          }),
        ]);
        const org = sheetInfo.find((sh) => sh.id === sheetId)?.organizationId ?? null;
        if (pendingT + pendingTL + pendingM === 0 && (await kanSetteDagenAttestert(ctx, org, trinnCache))) {
          await ctx.prismaTimer.dailySheet.update({
            where: { id: sheetId },
            data: {
              status: "accepted",
              attestertAvUserId: ctx.userId,
              attestertVed: naa,
            },
          });
        }
      }

      return { antallAttestert: alle.length, ferdigeSedler: uniqueSheetIds };
}

export const dagsseddelRouter = router({
  // List dagssedler for innlogget bruker, eller for et prosjekt (admin-perspektiv senere).
  list: protectedProcedure
    .input(
      z
        .object({
          projectId: z.string().uuid().optional(),
          // Hent egne sedler hvis userId ikke sendes
          userId: z.string().uuid().optional(),
          // Periode-filter — alt med dato i [fra, til] inklusivt. ISO-dato uten tidsone.
          fra: z.string().optional(),
          til: z.string().optional(),
          status: z.enum(STATUS_VERDIER).optional(),
          // Valgt/innlogget firma (Kenneth-vedtak 2026-10-09). Utelatt → egen org.
          organizationId: z.string().uuid().optional(),
        })
        .optional(),
    )
    .query(async ({ ctx, input }) => {
      const orgId = await resolverOrgFraInput(ctx.userId, input?.organizationId);

      // Default: kun egne dagssedler
      const userId = input?.userId ?? ctx.userId;

      // Hvis bruker ber om noen andres seddel: krev admin
      if (userId !== ctx.userId) {
        if (!(await erAdminForAnnensSedel(ctx.userId, orgId))) {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "Krever admin for å se andres dagssedler",
          });
        }
      }

      const where: Prisma.DailySheetWhereInput = {
        organizationId: orgId,
        userId,
        // T.1: DailySheet har ikke projectId — prosjekttilhørighet ligger på
        // rad-nivå (SheetTimer/SheetMachine/SheetTillegg). Prosjekt-kontekst-
        // filteret matcher sedler med ≥1 rad for prosjektet.
        ...(input?.projectId ? { timer: { some: { projectId: input.projectId } } } : {}),
        ...(input?.status ? { status: input.status } : {}),
        ...(input?.fra || input?.til
          ? {
              dato: {
                ...(input.fra ? { gte: new Date(input.fra) } : {}),
                ...(input.til ? { lte: new Date(input.til) } : {}),
              },
            }
          : {}),
      };

      const sedler = await ctx.prismaTimer.dailySheet.findMany({
        where,
        include: {
          aktivitet: { select: { id: true, navn: true, kode: true } },
          timer: true,
          tillegg: true,
          maskiner: true,
        },
        orderBy: [{ dato: "desc" }, { createdAt: "desc" }],
        take: 200,
      });

      // w15g (F80, del F «I Mine timer»): «Korrigert av [navn]» pr. dag — bare i eierens egen
      // liste. Leser en firma-admin en annens liste, kommer det ikke med (isolasjon).
      const korrigertAv =
        userId === ctx.userId
          ? await hentKorrigertAvPrDag({ prisma: ctx.prisma, prismaTimer: ctx.prismaTimer }, sedler)
          : new Map<string, never>();

      // Berik med totaltimer (sum av alle SheetTimer-rader) for liste-visning.
      // T.1: prosjekt(er) utledes fra radene (DailySheet har ikke projectId) —
      // distinct projectId på tvers av timer-/maskin-/tillegg-rader.
      return sedler.map((s) => {
        const prosjektIder = [
          ...new Set(
            [
              ...s.timer.map((t) => t.projectId),
              ...s.maskiner.map((m) => m.projectId),
              ...s.tillegg.map((t) => t.projectId),
            ].filter((id): id is string => !!id),
          ),
        ];
        return {
          ...s,
          prosjektIder,
          // Dagssum fra minutter (Kenneth 2026-12-08): bare visning — lista viser det dagen viser.
          totaltimer: dagssumFraMinutter(s.timer),
          antallRader: s.timer.length + s.tillegg.length + s.maskiner.length,
          korrigertAv: korrigertAv.get(s.id) ?? null,
        };
      });
    }),

  // Kenneth-vedtak 2026-10-09 (2): kan innlogget bruker føre EGNE timer i firmaet?
  // = aktivt ansettelsesforhold (samme regel som skrive-gaten `verifiserAnsattIFirma`,
  // ingen admin-bypass). Klienten bruker svaret til å deaktivere «Ny dagsseddel» med en
  // forklaring. `firmanavn` følger med (kun når sperret) til meldingsteksten.
  kanFoereTimer: protectedProcedure
    .input(z.object({ organizationId: z.string().uuid().optional() }).optional())
    .query(async ({ ctx, input }) => {
      const orgId = input?.organizationId ?? (await hentBrukersOrg(ctx.userId));
      if (!orgId) return { kanFoere: false, firmanavn: null };
      const kanFoere = await erAnsattIFirma(ctx.userId, orgId);
      let firmanavn: string | null = null;
      if (!kanFoere) {
        const org = await ctx.prisma.organization.findUnique({
          where: { id: orgId },
          select: { name: true },
        });
        firmanavn = org?.name ?? null;
      }
      return { kanFoere, firmanavn };
    }),

  // ORDRE 29: brukerens sist brukte maskiner (nyeste først, unike, N = 5) — løftes
  // øverst i maskinvelgeren. Kun EGNE sedler i firmaet; ikke ansatt → tom liste.
  sistBrukteMaskiner: protectedProcedure
    .input(z.object({ organizationId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      if (!(await erAnsattIFirma(ctx.userId, input.organizationId))) return [];
      const rader = await ctx.prismaTimer.sheetMachine.findMany({
        where: { sheet: { userId: ctx.userId, organizationId: input.organizationId } },
        orderBy: [{ sheet: { dato: "desc" } }, { createdAt: "desc" }],
        take: 50,
        select: { vehicleId: true },
      });
      return sisteUnikeMaskiner(rader.map((r) => r.vehicleId));
    }),

  hentMedId: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      const sheet = await hentEgenDagsseddel(ctx.prismaTimer, ctx.userId, input.id, { krevAnsatt: false });
      const [aktivitet, timer, tillegg, maskiner, utlegg, forslag] = await Promise.all([
        sheet.aktivitetId
          ? ctx.prismaTimer.aktivitet.findUnique({ where: { id: sheet.aktivitetId } })
          : Promise.resolve(null),
        ctx.prismaTimer.sheetTimer.findMany({
          where: { sheetId: sheet.id },
          orderBy: { createdAt: "asc" },
        }),
        ctx.prismaTimer.sheetTillegg.findMany({
          where: { sheetId: sheet.id },
          orderBy: { createdAt: "asc" },
        }),
        ctx.prismaTimer.sheetMachine.findMany({
          where: { sheetId: sheet.id },
          orderBy: { createdAt: "asc" },
        }),
        // U3 (2026-08-08): utlegg-rader (SheetUtlegg) — egen bærer, med
        // ordningVedFoering-stempel. Ordnings-pillen/kilde-linjen utledes
        // klient-side fra expenseCategory.list (samme delte utledning).
        ctx.prismaTimer.sheetUtlegg.findMany({
          where: { sheetId: sheet.id },
          orderBy: { createdAt: "asc" },
        }),
        // V19 (A-7): forslaget (mobilens overlappende rader) til EIEREN, så
        // sammenligningen på web (C-1) og mobil (M6) viser samme kilde. Dette er
        // ett av KUN to stedene forslaget leses — aldri en lønnsleser (M15).
        ctx.prismaTimer.sheetTimerForslag.findMany({
          where: { sheetId: sheet.id },
          orderBy: { mottattAt: "asc" },
        }),
      ]);
      // T.1 (2026-05-11): DailySheet har ikke projectId. Bruk første rad som proxy.
      const projectId =
        timer.find((t) => t.projectId)?.projectId ??
        maskiner[0]?.projectId ??
        tillegg[0]?.projectId ??
        utlegg[0]?.projectId ??
        null;
      const prosjekt = projectId
        ? await ctx.prisma.project.findUnique({
            where: { id: projectId },
            select: { id: true, name: true, projectNumber: true },
          })
        : null;
      // Funn #2: hent kvittering-vedlegg for tillegg-radene og fest per rad.
      const tilleggIder = tillegg.map((t) => t.id);
      const vedlegg = tilleggIder.length
        ? await ctx.prismaTimer.sheetTilleggVedlegg.findMany({
            where: { sheetTilleggId: { in: tilleggIder } },
            orderBy: { createdAt: "asc" },
          })
        : [];
      // Web-detalj viser fra svaret umiddelbart → signer privat-URL-er her
      // (målrettet signering, S1 Fase 1). Mobil-sync persisterer og signeres
      // ikke (den bruker signerTilleggVedlegg on-demand).
      const tilleggMedVedlegg = tillegg.map((t) => ({
        ...t,
        vedlegg: vedlegg
          .filter((v) => v.sheetTilleggId === t.id)
          .map((v) => ({ ...v, fileUrl: signerHvisPrivat(v.fileUrl) ?? v.fileUrl })),
      }));
      // U3: samme mønster for utlegg-radenes kvittering-vedlegg.
      const utleggIder = utlegg.map((u) => u.id);
      const utleggVedlegg = utleggIder.length
        ? await ctx.prismaTimer.sheetUtleggVedlegg.findMany({
            where: { sheetUtleggId: { in: utleggIder } },
            orderBy: { createdAt: "asc" },
          })
        : [];
      const utleggMedVedlegg = utlegg.map((u) => ({
        ...u,
        vedlegg: utleggVedlegg
          .filter((v) => v.sheetUtleggId === u.id)
          .map((v) => ({ ...v, fileUrl: signerHvisPrivat(v.fileUrl) ?? v.fileUrl })),
      }));
      // D5 (web-paritet 2026-07-09): eksponer maskinførerbevis-status til
      // arbeideren (mobil T.11 varsler arbeideren; web viste det kun i
      // attestering). Informativt, aldri blokkerende. Kun relevant m/ maskin-rader.
      const manglerMaskinforerbevis =
        maskiner.length > 0 &&
        !(await harGyldigMaskinforerbevis(sheet.userId, sheet.organizationId));
      // w15g (F80, del F): merket «Korrigert av» pr. rad — bare til eieren. En firma-admin som
      // leser en annens dagsseddel her, får tomt (isolasjon; attesteringen har egne lesere).
      // Eget toppnivåfelt: radene er urørt, så appen (timerSync) leser som før.
      const korrigeringer =
        sheet.userId === ctx.userId
          ? await hentKorrigeringer(
              { prisma: ctx.prisma, prismaTimer: ctx.prismaTimer, prismaMaskin: ctx.prismaMaskin },
              { id: sheet.id, userId: sheet.userId, organizationId: sheet.organizationId, timer, tillegg, maskiner },
            )
          : { timer: {}, tillegg: {}, maskin: {} };
      // (c2b): merket «Lagt til av» — linjene attestanten la til, bare til eieren (som korrigeringene).
      const lagtTil =
        sheet.userId === ctx.userId ? ((await hentLagtTil(ctx.prisma, [sheet.id])).get(sheet.id) ?? {}) : {};
      // «Del opp»: parene for alle som ser dagen; «↶ Angre» bare for eieren på redigerbar dag.
      const delOppInfo = await delOppKortInfo(ctx, [sheet.id], venterFor(true));
      const eierRedigerer = sheet.userId === ctx.userId && erRedigerbar(sheet.status);
      const delOpp = { par: delOppInfo.par, delt: delOppInfo.delt, angre: eierRedigerer ? delOppInfo.angre : new Map<string, string[]>() };
      // Runde 23 funn 6: «Delt av {navn} {tid}» på begge halvdelene — bare til eieren (som korrigeringene).
      const deltAv = sheet.userId === ctx.userId ? await deltAvFor(ctx.prisma, delOppInfo.delt.get(sheet.id) ?? [], sheet.userId) : {};
      return {
        ...sheet,
        aktivitet,
        timer,
        tillegg: tilleggMedVedlegg,
        maskiner,
        utlegg: utleggMedVedlegg,
        prosjekt,
        manglerMaskinforerbevis,
        // V19 (A-7): forslaget + konfliktVentendeSiden (fra ...sheet). Eieren
        // velger mellom PC og mobil (C-1); tomt array når ingen overlapp venter.
        forslag,
        korrigeringer,
        lagtTil,
        // «Del opp» for arbeideren (2026-11-30): kortene eieren kan angre delingen på — bare på
        // egen redigerbar dag (samme port som `angreDelJobb`); for alle andre tomt.
        angreDelOppKort: delOpp.angre.get(sheet.id) ?? [],
        // Kortparene fra «Del opp» (A/B), lest fra loggen — vises også etter omlasting.
        delOppPar: delOpp.par.get(sheet.id) ?? [],
        // Runde 22 (c1): de delte linjene («A [x] · B y»).
        deltLinjer: deltLinjerUt(delOpp.delt.get(sheet.id) ?? []),
        deltAv,
      };
    }),

  opprett: protectedProcedure
    .input(
      z.object({
        // Idempotens-nøkkel — klient genererer UUID, server upserter
        clientUuid: z.string().uuid(),
        aktivitetId: z.string().uuid(),
        avdelingId: z.string().uuid().nullable().optional(),
        byggeplassId: z.string().uuid().nullable().optional(),
        // SAK 1: prosjekt for auto-første-rad. Uten den lages ingen rad (dagens
        // oppførsel — tom sedel). Lagres IKKE på sedelen (T.1 dato-only); brukes
        // kun til å opprette den første timer-raden.
        projectId: z.string().uuid().nullable().optional(),
        dato: z.string(), // ISO-dato (YYYY-MM-DD)
        startAt: z.string().nullable().optional(), // ISO timestamp
        endAt: z.string().nullable().optional(),
        pauseMin: z.number().int().min(0).default(0),
        sluttTidKilde: z.enum(["bruker", "midnatt", "system"]).default("bruker"),
        beskrivelse: z.string().nullable().optional(),
        // Valgt/innlogget firma (Kenneth-vedtak 2026-10-09): sedelen lagres på DETTE
        // firmaet, ikke på medlemskapet. Serveren verifiserer tilgang. Utelatt → egen org.
        organizationId: z.string().uuid().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      // Kenneth-vedtak 2026-10-09 (2): egen timeføring krever aktivt ansettelsesforhold
      // i det valgte firmaet — ingen admin-bypass (jf. resolverOrgForEgenTimeføring).
      const orgId = await resolverOrgForEgenTimeføring(ctx.userId, input.organizationId);
      await krevTimerAktivert(orgId);

      // T.1: Web-opprett er dato-only — sedelen eies av arbeider/firma og har
      // ingen prosjekttilhørighet. Org-tilgang (resolverOrgFraInput + krevTimerAktivert)
      // er tilstrekkelig auth; prosjekt legges per rad på detalj-siden.

      // Verifiser at aktiviteten tilhører firmaet
      const aktivitet = await ctx.prismaTimer.aktivitet.findFirst({
        where: { id: input.aktivitetId, organizationId: orgId },
      });
      if (!aktivitet) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Aktivitet finnes ikke i firmaets katalog",
        });
      }

      // SAK 1: prosjekt for auto-første-rad må tilhøre firmaet (samme grense som
      // rad-mutasjonene). Verifiseres FØR sedel-opprettelse så en ugyldig
      // prosjekt-referanse ikke etterlater en sedel uten rad.
      if (input.projectId) {
        await verifiserProsjekterTilhørerFirma([input.projectId], orgId);
        // Runde 24 steg 8: arbeideren som fører egne timer — medlem eller internt prosjekt.
        await verifiserArbeiderProsjekter(ctx.userId, ctx.userId, [input.projectId], orgId);
        // Ordre (12): første rad får sedelens byggeplass — den må høre til radens
        // prosjekt. Sjekket før upserten, så en avvist sedel ikke blir liggende.
        await krevByggeplassIProsjekt(input.byggeplassId, input.projectId);
      }

      const dato = new Date(input.dato);

      // a2 (2026-07-06): Prefyll arbeidstids-vinduet fra firma-kalenderen når
      // klienten ikke sender et eksplisitt vindu. Vinduet er sekundært/
      // overstyrbart (auto-gen/badge/varsel bruker det) — ikke lenger et
      // påkrevd manuelt steg; radene + topp-sum er primær-flaten. pauseMin
      // forblir sedel-felt (maskin ≤ arbeid-validering bruker den som buffer).
      let startAtVerdi = input.startAt ? new Date(input.startAt) : null;
      let endAtVerdi = input.endAt ? new Date(input.endAt) : null;
      let pauseMinVerdi = input.pauseMin;
      if (!startAtVerdi && !endAtVerdi) {
        const norm = await hentEffektivArbeidstid(orgId, dato);
        startAtVerdi = osloVeggurTilInstant(dato, norm.startTid);
        endAtVerdi = osloVeggurTilInstant(dato, norm.sluttTid);
        pauseMinVerdi = norm.pauseMin;
      }

      // Idempotent upsert via clientUuid
      // T.1 (2026-05-11): projectId lagres ikke på DailySheet — kun på rad-nivå.
      // Klient sender projectId ved opprettelse av rader (leggTilTimerRad etc.).
      // @@unique([userId, dato]): én sedel per arbeider per dato (P2002 = duplikat-dato).
      try {
        const sheet = await ctx.prismaTimer.dailySheet.upsert({
          where: { clientUuid: input.clientUuid },
          create: {
            // Synk-identitet (2026-07-11): id == clientUuid ved create. Mobil
            // antar `id = clientUuid` (schema.ts:84) og pusher/puller på den ene
            // identiteten; server-generert uuid brøt antagelsen (pull-duplikat +
            // pull-så-redigert-P2002). Eksisterende sedler (id != clientUuid)
            // beholdes urørt — kun nye får invarianten.
            id: input.clientUuid,
            clientUuid: input.clientUuid,
            organizationId: orgId,
            userId: ctx.userId,
            registrertAvUserId: ctx.userId,
            aktivitetId: input.aktivitetId,
            avdelingId: input.avdelingId ?? null,
            byggeplassId: input.byggeplassId ?? null,
            dato,
            startAt: startAtVerdi,
            endAt: endAtVerdi,
            pauseMin: pauseMinVerdi,
            sluttTidKilde: input.sluttTidKilde,
            beskrivelse: input.beskrivelse ?? null,
            status: "draft",
          },
          // Re-send av samme clientUuid: returner eksisterende uten endring
          update: {},
        });
        // SAK 1: opprett auto-første-rad når klienten sendte prosjekt. Idempotent
        // (hopper over hvis sedelen alt har rader) — trygt selv om upsert traff
        // en eksisterende sedel via clientUuid-re-send.
        if (input.projectId) {
          await opprettForsteTimerRadForslag(ctx.prismaTimer, {
            sheetId: sheet.id,
            orgId,
            projectId: input.projectId,
            aktivitetId: input.aktivitetId,
            byggeplassId: input.byggeplassId ?? null,
            dato,
            startAt: startAtVerdi,
            endAt: endAtVerdi,
          });
        }
        return { ...sheet, eksisterte: false };
      } catch (e) {
        // D1 (web-paritet 2026-07-08): duplikat-dato er IKKE en feil — mobil
        // (finnEllerOpprettDagsseddel) åpner eksisterende sedel. Speiler den
        // atferden: hent sedelen for (userId, dato) og returner den urørt med
        // `eksisterte: true` så klienten kan redirecte + vise notis. P2002 kan
        // treffe enten @@unique([userId, dato]) eller clientUuid — findUnique på
        // (userId, dato) dekker begge (samme dato = samme sedel).
        // w2 (2026-11-17): kjennes igjen på `name` + `code`, ikke `instanceof` — bundlet i
        // Next (web-ruta /api/trpc) kaster timer-klientens runtime en annen feilklasse enn
        // `Prisma` herfra, så duplikat-dato ble 409 «Dette finnes allerede» i stedet for
        // `eksisterte: true` (samme grunn som `somPrismaFeil` i trpc/feilformat.ts).
        if (
          e instanceof Error &&
          e.name === "PrismaClientKnownRequestError" &&
          (e as { code?: unknown }).code === "P2002"
        ) {
          const eksisterende = await ctx.prismaTimer.dailySheet.findUnique({
            where: { userId_dato: { userId: ctx.userId, dato } },
          });
          if (eksisterende) return { ...eksisterende, eksisterte: true };
        }
        throw e;
      }
    }),

  oppdater: protectedProcedure
    .input(
      z.object({
        id: z.string().uuid(),
        aktivitetId: z.string().uuid().optional(),
        avdelingId: z.string().uuid().nullable().optional(),
        byggeplassId: z.string().uuid().nullable().optional(),
        dato: z.string().optional(),
        startAt: z.string().nullable().optional(),
        endAt: z.string().nullable().optional(),
        pauseMin: z.number().int().min(0).optional(),
        sluttTidKilde: z.enum(["bruker", "midnatt", "system"]).optional(),
        beskrivelse: z.string().nullable().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const sheet = await hentEgenDagsseddel(ctx.prismaTimer, ctx.userId, input.id);

      if (!erRedigerbar(sheet.status)) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: `Dagsseddel er låst (status: ${sheet.status})`,
        });
      }
      await sjekkAldersgrense(sheet.organizationId, sheet.status, sheet.dato);

      const data: Prisma.DailySheetUpdateInput = {};
      if (input.aktivitetId !== undefined) {
        await krevKatalogIFirma(ctx.prismaTimer, sheet.organizationId, {
          aktivitetIder: [input.aktivitetId],
        });
        data.aktivitet = { connect: { id: input.aktivitetId } };
      }
      if (input.avdelingId !== undefined) data.avdelingId = input.avdelingId;
      if (input.byggeplassId !== undefined) data.byggeplassId = input.byggeplassId;
      if (input.dato !== undefined) data.dato = new Date(input.dato);
      if (input.startAt !== undefined) {
        data.startAt = input.startAt ? new Date(input.startAt) : null;
      }
      if (input.endAt !== undefined) {
        data.endAt = input.endAt ? new Date(input.endAt) : null;
      }
      if (input.pauseMin !== undefined) data.pauseMin = input.pauseMin;
      if (input.beskrivelse !== undefined) data.beskrivelse = input.beskrivelse;
      // Slice 4b-2: eksplisitt sluttTidKilde vinner; ellers — endres slutt-tiden
      // manuelt (input.endAt satt) er det en bruker-bekreftet tid → "bruker"
      // (nullstiller evt. "system"/"midnatt"). Dekker web-redigering som ikke
      // sender feltet eksplisitt.
      if (input.sluttTidKilde !== undefined) {
        data.sluttTidKilde = input.sluttTidKilde;
      } else if (input.endAt !== undefined) {
        data.sluttTidKilde = "bruker";
      }

      // w9 (WM97): pausen i hodet teller bare for eldre rader uten jobb (bøtteregelen).
      // En pause-reduksjon som lager eller øker et brudd der, avvises.
      if (input.pauseMin === undefined) {
        return ctx.prismaTimer.dailySheet.update({ where: { id: input.id }, data });
      }
      return ctx.prismaTimer.$transaction(async (tx) => {
        const maskinFoer = await lesMaskinJobbTilstand(tx, ctx.prismaMaskin, input.id);
        const oppdatert = await tx.dailySheet.update({ where: { id: input.id }, data });
        await krevIngenNyeMaskinBrudd(tx, ctx.prismaMaskin, input.id, maskinFoer);
        return oppdatert;
      });
    }),

  // ----- Timer-rader (lønnsart × timer × aktivitet) -----------------------
  // Per C9 (2026-05-02): aktivitetId er per rad. Klient sender alltid
  // (default fra sedel hvis ikke overstyrt).
  tilfoyTimerRad: protectedProcedure
    .input(
      z.object({
        sheetId: z.string().uuid(),
        // § 11.4: valgfritt `utenProsjekt` (fravær); prosjekt påkrevd ellers.
        ...utenProsjektFelter,
        byggeplassId: z.string().uuid().nullable().optional(),
        lonnsartId: z.string().uuid(),
        aktivitetId: z.string().uuid(),
        // LAG 0a (H5): Zod kjenner ikke lønnsarten, så det faste taket er fjernet
        // her. Km-/time-taket legges lønnsart-bevisst i handleren (rad-tak.ts).
        timer: z.number().min(0),
        fraTid: z.string().nullable().optional(),
        tilTid: z.string().nullable().optional(),
        // V20/PK3: radens matpause. Valgfri — gammel klient sender den ikke
        // (serveren normaliserer da som i synk); ny klient sender den og får
        // streng kontroll mot timetallet.
        pauseMin: z.number().int().min(0).optional(),
        // T.12: fritekst per rad («hva jeg gjorde»).
        beskrivelse: z.string().nullable().optional(),
        externalCostObjectId: z.string().uuid().nullable().optional(),
        // T.10: kostnadsbærer for maskinvedlikehold (svak FK → Equipment).
        vehicleId: z.string().uuid().nullable().optional(),
        // O25: reisevinduet sender `erReise: true`. Utelatt = arbeid, med mindre et
        // reisespor (`reiseKilde`) følger med. Lønnsarten avgjør aldri om noe er reise.
        erReise: z.boolean().optional(),
        // Ordre 2026-11-14 (6): «+ Reise» sender kilden "manuell".
        // POST (13) L2 commit 8: reise-kortet kan også sende "overforing" og
        // hele sporet. Sporet lagres KUN på en reise (C2-validert som i synken);
        // uten kilde ignoreres feltene (null-spor).
        reiseKilde: z.enum(["manuell", "overforing"]).optional(),
        reiseRetning: z.enum(["ut", "retur"]).nullable().optional(),
        reiseOppmotestedId: z.string().uuid().nullable().optional(),
        reiseKjoretidMin: z.number().int().min(0).nullable().optional(),
        reiseAvstandM: z.number().int().min(0).nullable().optional(),
        reiseRegel: z.record(z.unknown()).nullable().optional(),
        // Kort-id (spec § 4.3): valgfri. Uten → regel 3 (eldste kort med samme nøkkel).
        kortId: z.string().uuid().nullable().optional(),
        // O12 pkt 3 (vedtak-timer-web § Reisevinduet): reisevinduet i prosjektkort-visning —
        // reisen lagres i kortet `kortId`. Uten flagget får reise ingen kort-id her (som før).
        reiseIKort: z.boolean().optional(),
        // O12 pkt 16: en reise ført som arbeidstid lagrer retningen. Bare på arbeidsrad.
        arbeidReiseRetning: z.enum(["ut", "retur"]).nullable().optional(),
        // O20 (vedtak-timer-web § Reisevinduet pkt 26): reisen overlapper bare kanten av jobben i
        // samme kort — jobbens start (nyFra) eller slutt (nyTil) flyttes i samme transaksjon.
        flyttRad: z
          .object({
            radId: z.string().uuid(),
            nyFra: z.string().regex(/^\d{2}:\d{2}$/).optional(),
            nyTil: z.string().regex(/^\d{2}:\d{2}$/).optional(),
          })
          .refine((f) => (f.nyFra === undefined) !== (f.nyTil === undefined), {
            message: "Oppgi enten nyFra eller nyTil",
          })
          .optional(),
        // RETUR 1 R2-3: «Annet sted» står på eget kort; jobben som flyttes står i dette kortet.
        flyttKortId: z.string().uuid().optional(),
        // R1 (runde 1 timer, 2026-11-26): ny jobb fra jobbskjemaet i ETT kall. Raden lages med
        // hele spennet og fordeles i samme transaksjon som `lagreJobbTid` gjør (normal + overtid,
        // `regnJobbTidPaaSedel` → `skrivJobbLinjer`). Uten flagget: som før (mobil og vinduene).
        somJobb: z.boolean().optional(),
      }).superRefine(refineFraForTil).superRefine(refineProsjektEllerFravaer),
    )
    .mutation(async ({ ctx, input }) => {
      // Fra/til obligatorisk på timer-rader (2026-07-13). REVERSERER a2-
      // degraderingen (2026-07-06) som gjorde per-rad fra/til valgfritt —
      // bevisst reversering: tid-løse timer-rader er ufullstendige lønnsdata
      // OG usynlige for overlapp-vakten (Kenneth-klassifisert bug, fabel-vedtak).
      // Unntak: fravær uten prosjekt føres bare med timer (kort-id-spec F3, Kenneth
      // 2026-11-16); en rad uten klokkeslett vurderes ikke mot overlapp (FM14).
      if (!input.utenProsjekt && (!input.fraTid || !input.tilTid)) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Fra- og til-tid er påkrevd på timer-rader",
        });
      }

      // (c2b): attestanten kan legge til en reise på en sendt dag (`sedelForNyLinje`) — bare en ny
      // reise; arbeid, ny jobb og flytting av andre rader er eierens. Ellers som før.
      const nyReise = (input.erReise ?? input.reiseKilde != null) && !input.flyttRad && !input.flyttKortId && !input.somJobb;
      const { sheet } = await sedelForNyLinje(ctx, input.sheetId, nyReise ? input.projectId : null);
      // W-B93 runde 28: kortet raden legges på (reise bare når den legges i kortet).
      const nyErReise = input.erReise ?? input.reiseKilde != null;
      await krevNyLinjeKortAapen(ctx.prismaTimer, ctx.userId, sheet, [nyErReise && !input.reiseIKort ? null : input.kortId]);
      // Funn 2 (modul-resolver): NYE rader krever aktiv Timer-firmatak. Slår
      // firmaet av Timer, kan ingen nye rader føres. Redigering/fjerning av rader
      // som alt finnes gates IKKE — en påbegynt dagsseddel skal aldri bli ulagrbar
      // fordi firmaet slår av Timer midt i en arbeidsdag (Kenneth-grense 2026-08-31).
      await krevTimerAktivert(sheet.organizationId);
      await sjekkAldersgrense(sheet.organizationId, sheet.status, sheet.dato);

      // Verifiser lønnsart + aktivitet tilhører samme firma
      const [lonnsart, aktivitet] = await Promise.all([
        ctx.prismaTimer.lonnsart.findFirst({
          where: { id: input.lonnsartId, organizationId: sheet.organizationId },
        }),
        ctx.prismaTimer.aktivitet.findFirst({
          where: { id: input.aktivitetId, organizationId: sheet.organizationId },
        }),
      ]);
      if (!lonnsart) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Lønnsart finnes ikke i firmaets katalog",
        });
      }
      if (!aktivitet) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Aktivitet finnes ikke i firmaets katalog",
        });
      }

      // LAG 0a (H5): lønnsart-bevisst tak. per_km → km-tak, ellers 24 timer.
      krevRadInnenforTak(input.timer, lonnsart.satsEnhet);

      // § 11.2: fravær uten prosjekt krever fravær-art og ingen knytning.
      const utenProsjekt = input.utenProsjekt === true;
      // Dagskort-modus punkt 4: reise uten prosjekt (flagg + reise) har ingen krav til fravær-art.
      krevGyldigUtenProsjekt({ ...input, erReise: input.erReise ?? input.reiseKilde != null }, lonnsart.type);
      const projectId = utenProsjekt ? null : (input.projectId as string);

      if (projectId) {
        // Fase 1b: firma-grense på rad-projectId (lukker cross-firma-lekkasje).
        await verifiserProsjekterTilhørerFirma([projectId], sheet.organizationId);
        // Runde 24 steg 8: arbeideren som fører egne timer — medlem eller internt prosjekt.
        await verifiserArbeiderProsjekter(ctx.userId, sheet.userId, [projectId], sheet.organizationId);
        // Ordre (10): byggeplassen må høre til radens prosjekt.
        await krevByggeplassIProsjekt(input.byggeplassId, projectId);
        // Gate (34): underprosjektet må høre til radens prosjekt og sedelens firma.
        await krevEcoerIProsjekt([{ ...input, projectId }], sheet.organizationId);
      }

      // §2.D: vehicleId (maskinvedlikehold-kostnadsbærer) må tilhøre firmaet.
      if (input.vehicleId) {
        await verifiserKjoretoyTilhørerFirma(input.vehicleId, sheet.organizationId);
      }

      // O25: reise bare fra reisevinduet — eksplisitt flagg, ellers et reisespor.
      // Lønnsarten avgjør aldri (firmaets reise-art kan være standard-arten).
      const erReiseKtx = await hentErReiseKontekst(sheet.organizationId);
      const erReise = input.erReise ?? input.reiseKilde != null;
      // Dagskort-modus punkt 4 (Kenneth 2026-11-28: «reise kan starte dersom man skal på kurs eller møte»):
      // rad uten prosjekt kan være reise — uten prosjekt, byggeplass, underprosjekt og maskin (CHECK-ens
      // tredje form). Erstatter § 11.2 «rad uten prosjekt kan ikke være reise».
      if (utenProsjekt && erReise) krevGyldigUtenProsjekt({ ...input, erReise }, lonnsart.type);
      // En reise uten prosjekt står ikke i en jobb (ingen kort-id, kortId.ts) — den kan ikke lagres i
      // et kort eller flytte en jobbs start/slutt.
      if (utenProsjekt && (input.reiseIKort || input.flyttRad || input.flyttKortId)) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "En reise uten prosjekt står ikke i en jobb. Velg prosjekt for å føre den i jobben.",
        });
      }
      // B10 (§ 11.10.4): ny fraværsrad med tak må holde seg innenfor resten av dagsnormen.
      if (harNormtak(lonnsart)) {
        await krevFravaerInnenforTak(ctx.prismaTimer, sheet, (foer) => [
          ...foer,
          { timer: input.timer, erReise, lonnsart },
        ]);
      }
      if (input.reiseKilde && !erReise) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Et reisespor kan bare lagres på en reise",
        });
      }
      // POST (13) L2 commit 8: sporet valideres (C2) og kontrolleres (C3) med
      // SAMME funksjon som synken — oppmøtestedet må høre til sedelens firma,
      // overføringen må ha retning/kjøretid/rute. Brudd → BAD_REQUEST, ingen rad.
      let reiseSpor: ReiseFelter | null = null;
      if (input.reiseKilde && erReise) {
        const firmaOppmotesteder = await prisma.oppmotested.findMany({
          where: { organizationId: sheet.organizationId },
          select: { id: true },
        });
        const spor = await byggReiseFelterForSynk(
          [
            {
              id: "ny",
              lonnsartId: input.lonnsartId,
              byggeplassId: input.byggeplassId ?? null,
              erReise: true,
              reiseKilde: input.reiseKilde,
              reiseRetning: input.reiseRetning ?? null,
              reiseOppmotestedId: input.reiseOppmotestedId ?? null,
              reiseKjoretidMin: input.reiseKjoretidMin ?? null,
              reiseAvstandM: input.reiseAvstandM ?? null,
              reiseRegel: input.reiseRegel ?? null,
              tidKilde: null,
            },
          ],
          null,
          erReiseKtx,
          new Map([[input.lonnsartId, lonnsart.navn]]),
          new Set(firmaOppmotesteder.map((o) => o.id)),
        );
        if (!spor.ok) {
          throw new TRPCError({ code: "BAD_REQUEST", message: spor.feilmelding });
        }
        reiseSpor = spor.felter.get("ny") ?? null;
      }

      // w9: maskin høyst jobbens arbeid sjekkes sist i transaksjonen under.

      // O20 (pkt 26): «Flytt jobbens start/slutt». Serveren regner flyttingen selv med samme
      // delte regel som vinduet (`finnKantFlytt`) og godtar bare nøyaktig den: en reise ført i
      // kortet, kantraden i samme kort, ny tid = reisens slutt (Til) eller start (Fra), raden
      // minst 1 minutt og timer over 0. Rettigheten er sedelens (egen, kladd/returnert, over).
      const flytt = input.flyttRad
        ? await planleggKantFlytt(
            ctx.prismaTimer,
            sheet,
            input,
            erReise,
            reiseSpor?.reiseRetning ?? input.reiseRetning ?? null,
            (reiseSpor?.reiseKilde ?? input.reiseKilde ?? null) === "overforing" ||
              annetStedTekst(reiseSpor?.reiseRegel ?? input.reiseRegel ?? null) != null,
            annetStedTekst(reiseSpor?.reiseRegel ?? input.reiseRegel ?? null) != null,
          )
        : null;

      // Bolk (g): overlapp-vakt — ny rads spenn kan ikke overlappe en annen
      // timer-rad på sedelen (på tvers av prosjekt/ECO). Med flytting sjekkes det i
      // transaksjonen, etter at jobbens kant er flyttet.
      if (!flytt) {
        await sjekkTimerOverlapp(
          ctx.prismaTimer,
          input.sheetId,
          input.fraTid,
          input.tilTid,
        );
      }

      // V20/PK4a — vurder timetallet mot radens pause og pausevinduet. Vinduet
      // (PK5) regnes fra alle rader på dagen (ankomst = tidligste fraTid, inkl.
      // den nye). `finnesAlleredeBaerer` holder kun-én-pr-dag.
      const eksisterendeRader = await ctx.prismaTimer.sheetTimer.findMany({
        where: { sheetId: input.sheetId, attestertStatus: { not: "erstattet" } },
        select: { fraTid: true, pauseMin: true, reiseRegel: true },
      });
      const { pauseVindu, standardPauseMin } = await hentPauseVinduForSedel(
        sheet.organizationId,
        sheet.dato,
        [...eksisterendeRader, { fraTid: input.fraTid }],
      );
      const vurdering = vurderRadTimer({
        modus: "interaktiv",
        satsEnhet: lonnsart.satsEnhet,
        fraTid: input.fraTid,
        tilTid: input.tilTid,
        timer: input.timer,
        pauseMinAngitt: input.pauseMin,
        pauseVindu,
        standardPauseMin,
        finnesAlleredeBaerer: eksisterendeRader.some(
          (r) => (r.pauseMin ?? 0) > 0,
        ),
      });
      // kast forutsetter fra og til (vurderRadTimer) — vakten smalner bare typen.
      if (vurdering.kast && input.fraTid && input.tilTid) {
        avvisTimerAvvik(
          input.fraTid,
          input.tilTid,
          input.timer,
          pauseVindu,
          input.pauseMin ?? 0,
        );
      }

      // R1: ny jobb fra jobbskjemaet — fordelingen regnes før skrivingen, skrives i samme
      // transaksjon. Samme regler som `lagreJobbTid` (prosjektkort, arbeids-lønnsart, O5).
      const jobb = input.somJobb ? await planleggNyJobb(ctx, sheet, input, erReise, utenProsjekt) : null;

      // F4-1d: rad-write + hode-synk (PK6) atomisk så mobil pull ser den nye
      // raden og hodet = Σ rad i samme skriving.
      const rad = await ctx.prismaTimer.$transaction(async (tx) => {
        const maskinFoer = await lesMaskinJobbTilstand(tx, ctx.prismaMaskin, input.sheetId);
        let flyttRad2Slettet = false;
        if (flytt?.fordel) {
          // TILLEGG: O5-jobben skrives på nytt — bare når linjene står slik de ble lest.
          const f = flytt.fordel;
          const naa = await tx.sheetTimer.findMany({ where: { id: { in: [f.rad1.id, f.rad2Foer.id] }, sheetId: input.sheetId } });
          const uendret = [f.rad1, f.rad2Foer].every((foer) => {
            const r = naa.find((n) => n.id === foer.id);
            return !!r && r.fraTid === foer.fraTid && r.tilTid === foer.tilTid && r.lonnsartId === foer.lonnsartId &&
              r.pauseMin === foer.pauseMin && r.attestertStatus === foer.attestertStatus;
          });
          if (!uendret) {
            throw new TRPCError({ code: "CONFLICT", message: "Jobben er endret. Lukk vinduet og prøv igjen." });
          }
          const rad2Id = await skrivJobbLinjer(tx, {
            sheetId: input.sheetId,
            sheetStatus: sheet.status,
            userId: ctx.userId,
            kortId: flytt.kortId,
            ...f,
          });
          flyttRad2Slettet = rad2Id === null;
          await sjekkTimerOverlapp(tx, input.sheetId, input.fraTid, input.tilTid);
        } else if (flytt) {
          // Bare raden slik den ble lest: endret i mellomtiden → ingenting skrives.
          const { count } = await tx.sheetTimer.updateMany({
            where: { id: flytt.radId, sheetId: input.sheetId, fraTid: flytt.foerFra, tilTid: flytt.foerTil },
            data: { fraTid: flytt.nyFra, tilTid: flytt.nyTil, ...(flytt.timer != null ? { timer: flytt.timer } : {}) },
          });
          if (count !== 1) {
            throw new TRPCError({ code: "CONFLICT", message: "Jobben er endret. Lukk vinduet og prøv igjen." });
          }
          await sjekkTimerOverlapp(tx, input.sheetId, input.fraTid, input.tilTid);
        }
        const ny = await tx.sheetTimer.create({
          data: {
            ...byggTimerRadData(
              input.sheetId,
              { ...input, projectId, utenProsjekt, pauseMin: vurdering.pauseMin },
              erReise,
              null,
              reiseSpor,
            ),
            // Kort-id regel 1; uten id → regel 3 i sikreKortId; reise får jobbens kort der (w12).
            // O12 pkt 3: reise fra prosjektkort-visning (`reiseIKort`) står i kortet den ble ført i.
            kortId: erReise ? (input.reiseIKort ? (input.kortId ?? null) : null) : (input.kortId ?? null),
            // O12 pkt 16: skrives her, ikke som default i byggTimerRadData (R1).
            arbeidReiseRetning: erReise ? null : (input.arbeidReiseRetning ?? null),
          },
        });
        // R1: jobbens linjer skrives i samme transaksjon — aldri bare raden.
        let rad2Id: string | null = null;
        if (jobb) {
          rad2Id = await skrivJobbLinjer(tx, {
            sheetId: input.sheetId,
            sheetStatus: sheet.status,
            userId: ctx.userId,
            kortId: input.kortId as string,
            rad1: ny,
            rad2Foer: undefined,
            l1: jobb.l1,
            l2: jobb.l2,
            linje1Lagres: jobb.linje1Lagres,
            linje2Art: jobb.linje2Art,
          });
        }
        await synkroniserHodePause(tx, input.sheetId);
        const { kortIdFor } = await sikreKortId(tx, input.sheetId, {
          kast: true,
          oppgitteKortIder: input.kortId ? [input.kortId] : [],
        });
        await krevIngenNyeMaskinBrudd(tx, ctx.prismaMaskin, input.sheetId, maskinFoer);
        const skrevet = jobb ? await tx.sheetTimer.findUniqueOrThrow({ where: { id: ny.id } }) : ny;
        return { ...skrevet, kortId: kortIdFor.get(ny.id) ?? skrevet.kortId, flyttRad2Slettet, rad2Id };
      });
      const { flyttRad2Slettet, rad2Id, ...nyRad } = rad;
      if (jobb) {
        // R1/R3: samme svar som `lagreJobbTid` om fordelingen.
        return {
          ...nyRad,
          rad2Id,
          helOvertid: jobb.helOvertid,
          overtidsnivaa: jobb.l2 ? jobb.overtidsnivaa : null,
          overtidManglerArt: jobb.overtidManglerArt,
        };
      }
      // TILLEGG: overtidslinja gikk (overtid 0) — varene på den følger linje 1, som `lagreJobbTid`
      // (egen database, ingen felles transaksjon).
      if (flyttRad2Slettet && flytt?.fordel) {
        try {
          await ctx.prismaVarelager.vareforbruk.updateMany({
            where: { dagsseddelId: input.sheetId, sheetTimerId: flytt.fordel.rad2Foer.id },
            data: { sheetTimerId: flytt.fordel.rad1.id },
          });
        } catch (err) {
          ctx.req.log.error({ err, sheetId: input.sheetId }, "tilfoyTimerRad/flyttRad: vare ble ikke flyttet til linje 1");
        }
      }
      if (nyReise) await loggLinjeLagtTil(ctx, sheet, nyRad.projectId, "reise", nyRad.id);
      return nyRad;
    }),

  // ----- O19 (vedtak-timer-web § Reisevinduet pkt 23–24): reise delt ved midnatt -----------
  // «Lagre» i web-reisevinduet skriver begge delene i én transaksjon — aldri bare én. Del 1
  // (start–24:00) og del 2 (00:00–slutt) står på hver sin sedel (D og D±1) hos samme eier og
  // firma. Paret kjennes på `reiseRegel.midnatt = { delId, del }`. Ingen ny kolonne.
  tilfoyDeltReise: protectedProcedure
    .input(
      z.object({
        sheetId: z.string().uuid(),
        // «fram»: vinduets sedel har del 1, del 2 dagen etter. «bak»: del 1 dagen før (pkt 24).
        vei: z.enum(["fram", "bak"]),
        del1: z.object({ fraTid: z.string(), tilTid: z.literal("24:00") }),
        del2: z.object({ fraTid: z.literal("00:00"), tilTid: z.string() }),
        projectId: z.string().uuid(),
        byggeplassId: z.string().uuid().nullable().optional(),
        lonnsartId: z.string().uuid(),
        aktivitetId: z.string().uuid(),
        beskrivelse: z.string().nullable().optional(),
        externalCostObjectId: z.string().uuid().nullable().optional(),
        // En delt reise er alltid reise med spor (samme felter som tilfoyTimerRad).
        reiseKilde: z.enum(["manuell", "overforing"]),
        reiseRetning: z.enum(["ut", "retur"]).nullable().optional(),
        reiseOppmotestedId: z.string().uuid().nullable().optional(),
        reiseKjoretidMin: z.number().int().min(0).nullable().optional(),
        reiseAvstandM: z.number().int().min(0).nullable().optional(),
        reiseRegel: z.record(z.unknown()),
        // Kort-id for delen på vinduets sedel (O12 pkt 3, som tilfoyTimerRad).
        kortId: z.string().uuid().nullable().optional(),
        reiseIKort: z.boolean().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const fra1 = klokkeTilMin(input.del1.fraTid);
      const til2 = klokkeTilMin(input.del2.tilTid);
      if (fra1 == null || til2 == null || fra1 <= 0 || fra1 >= 24 * 60 || til2 <= 0 || til2 >= 24 * 60) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Ugyldig tid for reise delt ved midnatt" });
      }

      const sheet = await hentEgenDagsseddel(ctx.prismaTimer, ctx.userId, input.sheetId);
      // W-B93 runde 28: dag D sitt oppgitte kort. Del 2 på nabodagen følger kort-regelen (kjent rest, M1).
      await krevNyLinjeKortAapen(ctx.prismaTimer, ctx.userId, sheet, [input.reiseIKort ? input.kortId : null]);
      if (!erRedigerbar(sheet.status)) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: `Dagsseddel er låst (status: ${sheet.status})` });
      }
      await krevTimerAktivert(sheet.organizationId);
      await sjekkAldersgrense(sheet.organizationId, sheet.status, sheet.dato);

      // Nabosedelen: samme eier og firma som vinduets sedel — aldri en id fra klienten.
      const datoD = sheet.dato.toISOString().slice(0, 10);
      const naboDato = leggTilDager(datoD, input.vei === "fram" ? 1 : -1);
      const naboDatoKort = `${naboDato.slice(8, 10)}.${naboDato.slice(5, 7)}`;
      const nabo = await ctx.prismaTimer.dailySheet.findUnique({
        where: { userId_dato: { userId: sheet.userId, dato: new Date(naboDato) } },
      });
      if (nabo && nabo.organizationId !== sheet.organizationId) {
        throw nokkelFeil(
          "PRECONDITION_FAILED",
          `Sedelen for ${naboDatoKort} er i et annet firma. Reisen deles ikke.`,
          "timer.reiseKort.naboSedelAnnetFirma",
          { dato: naboDatoKort },
        );
      }
      if (nabo && !erRedigerbar(nabo.status)) {
        const attestert = nabo.status === "accepted";
        throw nokkelFeil(
          "PRECONDITION_FAILED",
          `Sedelen for ${naboDatoKort} er ${attestert ? "attestert" : "sendt"}. Reisen deles ikke — åpne ${naboDatoKort} på nytt først.`,
          attestert ? "timer.reiseKort.naboSedelAttestert" : "timer.reiseKort.naboSedelSendt",
          { dato: naboDatoKort },
        );
      }
      if (nabo) await sjekkAldersgrense(nabo.organizationId, nabo.status, nabo.dato);

      // Samme kontroller som tilfoyTimerRad (lønnsart/aktivitet i firmaet, prosjekt, byggeplass,
      // underprosjekt, reise-art og spor).
      const [lonnsart, aktivitet] = await Promise.all([
        ctx.prismaTimer.lonnsart.findFirst({ where: { id: input.lonnsartId, organizationId: sheet.organizationId } }),
        ctx.prismaTimer.aktivitet.findFirst({ where: { id: input.aktivitetId, organizationId: sheet.organizationId } }),
      ]);
      if (!lonnsart) throw new TRPCError({ code: "BAD_REQUEST", message: "Lønnsart finnes ikke i firmaets katalog" });
      if (!aktivitet) throw new TRPCError({ code: "BAD_REQUEST", message: "Aktivitet finnes ikke i firmaets katalog" });
      await verifiserProsjekterTilhørerFirma([input.projectId], sheet.organizationId);
      // Runde 24 steg 8: arbeideren som fører egne timer — medlem eller internt prosjekt.
      await verifiserArbeiderProsjekter(ctx.userId, sheet.userId, [input.projectId], sheet.organizationId);
      await krevByggeplassIProsjekt(input.byggeplassId, input.projectId);
      await krevEcoerIProsjekt([input], sheet.organizationId);

      // O25: en delt reise kommer alltid fra reisevinduet og er reise uansett lønnsart.
      // Firmaets reise-lønnsart er bare vinduets forslag.
      const erReiseKtx = await hentErReiseKontekst(sheet.organizationId);
      const delId = randomUUID();
      const firmaOppmotesteder = await prisma.oppmotested.findMany({
        where: { organizationId: sheet.organizationId },
        select: { id: true },
      });
      const sporFor = async (del: 1 | 2) => {
        const spor = await byggReiseFelterForSynk(
          [
            {
              id: "ny",
              lonnsartId: input.lonnsartId,
              byggeplassId: input.byggeplassId ?? null,
              erReise: true,
              reiseKilde: input.reiseKilde,
              reiseRetning: input.reiseRetning ?? null,
              reiseOppmotestedId: input.reiseOppmotestedId ?? null,
              reiseKjoretidMin: input.reiseKjoretidMin ?? null,
              reiseAvstandM: input.reiseAvstandM ?? null,
              reiseRegel: { ...input.reiseRegel, midnatt: { delId, del } },
              tidKilde: null,
            },
          ],
          null,
          erReiseKtx,
          new Map([[input.lonnsartId, lonnsart.navn]]),
          new Set(firmaOppmotesteder.map((o) => o.id)),
        );
        if (!spor.ok) throw new TRPCError({ code: "BAD_REQUEST", message: spor.feilmelding });
        return spor.felter.get("ny") ?? null;
      };
      const [spor1, spor2] = await Promise.all([sporFor(1), sporFor(2)]);

      const timer1 = (24 * 60 - fra1) / 60;
      const timer2 = til2 / 60;
      krevRadInnenforTak(timer1, lonnsart.satsEnhet);
      krevRadInnenforTak(timer2, lonnsart.satsEnhet);

      // Delen på vinduets sedel og delen på nabodagen.
      const paaD = input.vei === "fram"
        ? { fraTid: input.del1.fraTid, tilTid: "24:00", timer: timer1, spor: spor1 }
        : { fraTid: "00:00", tilTid: input.del2.tilTid, timer: timer2, spor: spor2 };
      const paaNabo = input.vei === "fram"
        ? { fraTid: "00:00", tilTid: input.del2.tilTid, timer: timer2, spor: spor2 }
        : { fraTid: input.del1.fraTid, tilTid: "24:00", timer: timer1, spor: spor1 };

      // Arbeidstid-normen for en ny nabosedel (som `opprett`).
      const naboNorm = nabo ? null : await hentEffektivArbeidstid(sheet.organizationId, new Date(naboDato));

      const naboId = randomUUID();
      return ctx.prismaTimer.$transaction(async (tx) => {
        const naboSedel =
          nabo ??
          (await tx.dailySheet.create({
            data: {
              // Synk-identitet: id == clientUuid ved create (som `opprett`).
              id: naboId,
              clientUuid: naboId,
              organizationId: sheet.organizationId,
              userId: sheet.userId,
              registrertAvUserId: ctx.userId,
              aktivitetId: sheet.aktivitetId,
              avdelingId: sheet.avdelingId ?? null,
              byggeplassId: sheet.byggeplassId ?? null,
              dato: new Date(naboDato),
              startAt: naboNorm ? osloVeggurTilInstant(new Date(naboDato), naboNorm.startTid) : null,
              endAt: naboNorm ? osloVeggurTilInstant(new Date(naboDato), naboNorm.sluttTid) : null,
              pauseMin: naboNorm?.pauseMin ?? 0,
              sluttTidKilde: "bruker",
              status: "draft",
            },
          }));

        // Overlapp sjekkes inne i transaksjonen, pr. sedel.
        await sjekkTimerOverlapp(tx, sheet.id, paaD.fraTid, paaD.tilTid);
        await sjekkTimerOverlapp(tx, naboSedel.id, paaNabo.fraTid, paaNabo.tilTid);

        const felles = {
          projectId: input.projectId,
          byggeplassId: input.byggeplassId ?? null,
          lonnsartId: input.lonnsartId,
          aktivitetId: input.aktivitetId,
          beskrivelse: input.beskrivelse ?? null,
          externalCostObjectId: input.externalCostObjectId ?? null,
          vehicleId: null,
          pauseMin: 0,
        };
        const skriv = async (sedelId: string, del: typeof paaD, kortId: string | null) => {
          const maskinFoer = await lesMaskinJobbTilstand(tx, ctx.prismaMaskin, sedelId);
          const ny = await tx.sheetTimer.create({
            data: {
              ...byggTimerRadData(sedelId, { ...felles, fraTid: del.fraTid, tilTid: del.tilTid, timer: del.timer }, true, null, del.spor),
              kortId,
              arbeidReiseRetning: null,
            },
          });
          await synkroniserHodePause(tx, sedelId);
          const { kortIdFor } = await sikreKortId(tx, sedelId, { kast: true, oppgitteKortIder: kortId ? [kortId] : [] });
          await krevIngenNyeMaskinBrudd(tx, ctx.prismaMaskin, sedelId, maskinFoer);
          return { ...ny, kortId: kortIdFor.get(ny.id) ?? ny.kortId };
        };
        // Vinduets kort (O12 pkt 3) på D; på nabodagen velger kort-regelen (samme nøkkel, ellers eget).
        const radD = await skriv(sheet.id, paaD, input.reiseIKort ? (input.kortId ?? null) : null);
        const radNabo = await skriv(naboSedel.id, paaNabo, null);
        return { delId, rad: radD, naboRad: radNabo, naboSheetId: naboSedel.id, naboDato };
      });
    }),

  // O19 pkt 23: den andre delen av en reise delt ved midnatt (samme eier, firma og delId).
  finnReiseDel: protectedProcedure
    .input(z.object({ radId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      const rad = await ctx.prismaTimer.sheetTimer.findUnique({
        where: { id: input.radId },
        select: { id: true, sheetId: true, reiseRegel: true },
      });
      if (!rad) throw new TRPCError({ code: "NOT_FOUND" });
      const sheet = await hentEgenDagsseddel(ctx.prismaTimer, ctx.userId, rad.sheetId, { krevAnsatt: false });
      return finnMidnattPartner(ctx.prismaTimer, sheet, rad);
    }),

  // Runde 4 timer (Kenneth 2026-11-26: «annet sted, foreslå hjemmreise men ikke bloker annen
  // registrering»): siste «Annet sted»-utreise uten hjemreise, siste 31 dager t.o.m. sedelens dato,
  // på sedeleierens egne sedler i sedelens firma. Bare lesing for forslaget i reisevinduet — ingen
  // skrivevei eller sperre bygger på svaret.
  apenAnnetStedReise: protectedProcedure
    .input(z.object({ sheetId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      const sheet = await hentEgenDagsseddel(ctx.prismaTimer, ctx.userId, input.sheetId, { krevAnsatt: false });
      const til = new Date(sheet.dato);
      const fra = new Date(til);
      fra.setUTCDate(fra.getUTCDate() - 31);
      const sedler = await ctx.prismaTimer.dailySheet.findMany({
        where: { userId: sheet.userId, organizationId: sheet.organizationId, dato: { gte: fra, lte: til } },
        select: {
          dato: true,
          timer: {
            where: { reiseRegel: { not: Prisma.AnyNull } },
            select: {
              fraTid: true,
              tilTid: true,
              erReise: true,
              reiseRetning: true,
              arbeidReiseRetning: true,
              reiseRegel: true,
              reiseOppmotestedId: true,
              projectId: true,
              externalCostObjectId: true,
              attestertStatus: true,
            },
          },
        },
      });
      return finnApenAnnetStedReise(
        sedler.flatMap((s) =>
          s.timer.flatMap((r) =>
            r.projectId ? [{ ...r, projectId: r.projectId, dato: s.dato.toISOString().slice(0, 10) }] : [],
          ),
        ),
      );
    }),

  // O19 pkt 23: «Slett begge» — begge delene i én transaksjon. Er den andre sedelen låst, slettes
  // ingenting (klienten tilbyr da «Bare denne», som går via fjernTimerRad).
  fjernDeltReise: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      const rad = await ctx.prismaTimer.sheetTimer.findUnique({
        where: { id: input.id },
        select: { id: true, sheetId: true, reiseRegel: true, attestertStatus: true },
      });
      if (!rad) throw new TRPCError({ code: "NOT_FOUND" });
      const sheet = await hentEgenDagsseddel(ctx.prismaTimer, ctx.userId, rad.sheetId);
      if (!erRedigerbar(sheet.status)) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: `Dagsseddel er låst (status: ${sheet.status})` });
      }
      const partner = await finnMidnattPartner(ctx.prismaTimer, sheet, rad);
      if (!partner) throw new TRPCError({ code: "BAD_REQUEST", message: "Raden er ikke del av en reise delt ved midnatt" });
      // W-B93: begge delene må være åpne — en attestert del slettes ikke av arbeideren.
      krevIkkeLaast([
        rad,
        ...(await ctx.prismaTimer.sheetTimer.findMany({ where: { id: partner.id }, select: { attestertStatus: true } })),
      ]);
      if (!erRedigerbar(partner.status)) {
        const d = partner.dato;
        const kort = `${d.slice(8, 10)}.${d.slice(5, 7)}`;
        throw nokkelFeil(
          "PRECONDITION_FAILED",
          `Sedelen for ${kort} er låst. Bare denne delen kan slettes.`,
          "timer.reise.deltSlettLaast",
          { dato: kort },
        );
      }
      // GATE O3 vilkår 5 (Kenneth 2026-12-06 «kost -> ingen timerad -> skal ikke være lov»): en del
      // med tillegg (f.eks. losji på kursreisen over midnatt) slettes ikke stille — «Flytt tillegget først».
      await krevIngenTilleggPaaTimerad(ctx.prismaTimer, sheet.organizationId, rad.sheetId, [rad.id]);
      await krevIngenTilleggPaaTimerad(ctx.prismaTimer, sheet.organizationId, partner.sheetId, [partner.id]);
      await ctx.prismaTimer.$transaction(async (tx) => {
        for (const r of [
          { id: rad.id, sheetId: rad.sheetId, status: sheet.status },
          { id: partner.id, sheetId: partner.sheetId, status: partner.status },
        ]) {
          const maskinFoer = await lesMaskinJobbTilstand(tx, ctx.prismaMaskin, r.sheetId);
          // SL1: delen på en returnert sedel til historikken før den slettes (hver sedel for seg).
          if (r.status === "returned") {
            const hel = await tx.sheetTimer.findUnique({ where: { id: r.id } });
            if (hel) await skrivSlettespor(tx, [{ radType: "timer", rad: hel }], ctx.userId);
          }
          // Reise bærer ingen maskiner; koblinger nulles som i fjernTimerRad.
          await tx.sheetMachine.updateMany({ where: { sheetId: r.sheetId, sheetTimerId: r.id }, data: { sheetTimerId: null } });
          await nullTilleggUtleggKobling(tx, r.sheetId, [r.id]);
          await tx.sheetTimer.delete({ where: { id: r.id } });
          await synkroniserHodePause(tx, r.sheetId);
          await sikreKortId(tx, r.sheetId);
          await krevIngenNyeMaskinBrudd(tx, ctx.prismaMaskin, r.sheetId, maskinFoer);
        }
      });
      return { slettet: [rad.id, partner.id] };
    }),

  oppdaterTimerRad: protectedProcedure
    .input(
      z.object({
        id: z.string().uuid(),
        lonnsartId: z.string().uuid().optional(),
        aktivitetId: z.string().uuid().optional(),
        // LAG 0a (H5): tak fjernet fra Zod — settes lønnsart-bevisst i handleren.
        timer: z.number().min(0).optional(),
        // T.12: fritekst per rad («hva jeg gjorde»).
        beskrivelse: z.string().nullable().optional(),
        externalCostObjectId: z.string().uuid().nullable().optional(),
        // T.10: kostnadsbærer for maskinvedlikehold (svak FK → Equipment).
        vehicleId: z.string().uuid().nullable().optional(),
        // D2 (web-paritet 2026-07-08): per-rad fra/til (HH:MM). tilfoyTimerRad
        // hadde disse fra før; oppdater manglet dem → web kunne ikke lagre
        // tids-endringer. Nullable/optional — sendes kun når feltet er i bruk.
        fraTid: z.string().nullable().optional(),
        tilTid: z.string().nullable().optional(),
        // V20/PK3: radens matpause (se tilfoyTimerRad).
        pauseMin: z.number().int().min(0).optional(),
        // Ordre (10): byggeplass per rad. Utelatt = urørt (web sender kun ved
        // endring, så mobilens byggeplass overskrives ikke); null = tøm.
        byggeplassId: z.string().uuid().nullable().optional(),
        // w15f (§ 4.15 del F): prosjektet kan byttes på en reise som finnes. Utelatt eller
        // likt radens = urørt. Bare en rad som er reise før og etter skrivingen.
        // Dagskort-modus punkt 4: null = reise uten prosjekt («Uten prosjekt»).
        projectId: z.string().uuid().nullable().optional(),
        // O14 pkt 1 (R1): reisens retning når den føres som arbeidstid. Utelatt = regelen under.
        arbeidReiseRetning: z.enum(["ut", "retur"]).nullable().optional(),
        // O14 pkt 2 (R2): retningen på en reise ført som reisetid. Brukes bare når raden er
        // reisetid etter skrivingen. Utelatt = urørt.
        reiseRetning: z.enum(["ut", "retur"]).optional(),
        // O25: «Føres som» i reisevinduet — reisetid (true) eller arbeidstid (false).
        // Utelatt = radens flagg står, også ved bytte av lønnsart.
        erReise: z.boolean().optional(),
        // W-B116 (Kenneth 2026-12-02, SPØRSMÅL 1 ja): dagskortets nye kort-id for en arbeidsrad
        // som får ny nøkkel. Brukes bare når nøkkelen er endret (ellers står kortet); uten id → regel 3.
        kortId: z.string().uuid().optional(),
      }).superRefine(refineFraForTil),
    )
    .mutation(async ({ ctx, input }) => {

      const rad = await ctx.prismaTimer.sheetTimer.findUnique({
        where: { id: input.id },
      });
      if (!rad) throw new TRPCError({ code: "NOT_FOUND" });
      // Fra/til obligatorisk på timer-rader (2026-07-13). REVERSERER a2-
      // degraderingen (2026-07-06) som gjorde per-rad fra/til valgfritt —
      // bevisst reversering: tid-løse timer-rader er ufullstendige lønnsdata
      // OG usynlige for overlapp-vakten (Kenneth-klassifisert bug, fabel-vedtak).
      // Unntak: fravær uten prosjekt føres bare med timer (kort-id-spec F3, Kenneth
      // 2026-11-16); en rad uten klokkeslett vurderes ikke mot overlapp (FM14).
      // Reise uten prosjekt (Dagskort-modus punkt 4) er ikke fravær: den beholder tidskravet.
      if (!(rad.utenProsjekt && !rad.erReise) && (!input.fraTid || !input.tilTid)) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Fra- og til-tid er påkrevd på timer-rader",
        });
      }

      const sheet = await hentEgenDagsseddel(ctx.prismaTimer, ctx.userId, rad.sheetId);
      if (!erRedigerbar(sheet.status)) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: `Dagsseddel er låst (status: ${sheet.status})`,
        });
      }
      krevIkkeLaast([rad]); // W-B93
      await sjekkAldersgrense(sheet.organizationId, sheet.status, sheet.dato);

      // LAG 0a (H5): lønnsart-bevisst tak. Handleren laster ikke lønnsarten ellers,
      // så vi henter satsEnhet for den EFFEKTIVE lønnsarten (ny hvis satt, ellers
      // radens egen) når enten verdien eller lønnsarten endres — et bytte til en
      // time-lønnsart uten å endre en km-verdi skal også fanges. Ukjent lønnsart →
      // satsEnhet=null → konservativt 24-tak.
      if (input.timer !== undefined || input.lonnsartId !== undefined) {
        const effektivLonnsartId = input.lonnsartId ?? rad.lonnsartId;
        const effektivTimer = input.timer ?? Number(rad.timer);
        const lonnsart = await ctx.prismaTimer.lonnsart.findFirst({
          where: { id: effektivLonnsartId, organizationId: sheet.organizationId },
          select: { satsEnhet: true, type: true, fravaerNormtak: true, navn: true },
        });
        krevRadInnenforTak(effektivTimer, lonnsart?.satsEnhet);
        // B10 (§ 11.10.4): raden etter skrivingen erstatter seg selv i dagens sett.
        // En senking godtas alltid (taket avviser bare når fravær med tak øker).
        if (lonnsart && harNormtak(lonnsart)) {
          await krevFravaerInnenforTak(ctx.prismaTimer, sheet, (foer) => [
            ...foer.filter((r) => r.id !== rad.id),
            { id: rad.id, timer: effektivTimer, erReise: rad.erReise, lonnsart },
          ]);
        }
      }

      // Post (7) punkt 1: katalog-ID-er må tilhøre sedelens firma før connect.
      await krevKatalogIFirma(ctx.prismaTimer, sheet.organizationId, {
        lonnsartIder: [input.lonnsartId],
        aktivitetIder: [input.aktivitetId],
      });

      const data: Prisma.SheetTimerUpdateInput = {};
      if (input.lonnsartId !== undefined) {
        data.lonnsart = { connect: { id: input.lonnsartId } };
      }
      // O25: arbeid ↔ reise skifter bare med eksplisitt flagg («Føres som» i reisevinduet).
      // Et lønnsart-bytte alene beholder radens flagg.
      if (input.erReise !== undefined) data.erReise = input.erReise;
      if (input.aktivitetId !== undefined) {
        data.aktivitet = { connect: { id: input.aktivitetId } };
      }
      // w15f (§ 4.15 del F): prosjektbytte på en reise. Det nye prosjektet får sjekkene en ny
      // rad har (firma, byggeplass, underprosjekt) og medlemskap som synken (F53).
      // Dagskort-modus punkt 4 (Kenneth 2026-11-28: «reise kan starte dersom man skal på kurs eller
      // møte»): en reise kan også byttes til og fra «Uten prosjekt» (`projectId: null`). Fravær uten
      // prosjekt bytter aldri prosjekt.
      const reiseEtter = typeof data.erReise === "boolean" ? data.erReise : rad.erReise;
      const prosjektByttes = input.projectId !== undefined && input.projectId !== rad.projectId;
      const tilUtenProsjekt = prosjektByttes && input.projectId === null;
      const nyttProsjektId = prosjektByttes && input.projectId ? input.projectId : null;
      // RETUR 4 R11 (Kenneth 2026-11-29: «Ja, alle tre»): en arbeidsrad ført på feil prosjekt kan
      // flyttes til et annet prosjekt — bare i dagskort-modus («Ikke rør prosjektkort registreringen»),
      // aldri til «Uten prosjekt», og bare når raden er arbeid før og etter skrivingen.
      const arbeidByttes = prosjektByttes && !rad.erReise && !rad.utenProsjekt && !reiseEtter;
      if (prosjektByttes) {
        const fravaer = rad.utenProsjekt && !rad.erReise;
        if (fravaer || (!reiseEtter && !arbeidByttes)) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Prosjektet kan bare byttes på en reise. Arbeid føres på en ny jobb.",
          });
        }
        if (arbeidByttes) {
          if (input.projectId === null) {
            throw nokkelFeil(
              "BAD_REQUEST",
              "Arbeid føres alltid på et prosjekt. Velg et annet prosjekt.",
              "timer.arbeid.ikkeUtenProsjekt",
            );
          }
          const modus = await ctx.prisma.organizationSetting.findUnique({
            where: { organizationId: sheet.organizationId },
            select: { timerRegistreringsmodus: true },
          });
          if (lesTimerModus(modus?.timerRegistreringsmodus) === "prosjektkort") {
            throw new TRPCError({
              code: "BAD_REQUEST",
              message: "Prosjektet kan bare byttes på en reise. Arbeid føres på en ny jobb.",
            });
          }
        }
        if (rad.attestertStatus === "attestert" || rad.attestertStatus === "erstattet") {
          throw new TRPCError({
            code: "PRECONDITION_FAILED",
            message: arbeidByttes
              ? "En attestert timerad kan ikke flyttes til et annet prosjekt."
              : "En attestert reise kan ikke flyttes til et annet prosjekt.",
          });
        }
      }
      // RETUR 1 K1: vedtaket gjelder en reise som FØRES uten prosjekt, ikke et fravær som gjøres om
      // til en reise. Fravær uten prosjekt kan ikke få `erReise: true` (da ville det sluppet F1).
      if (rad.utenProsjekt && !rad.erReise && reiseEtter) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Fravær uten prosjekt kan ikke gjøres om til en reise. Før reisen som en ny rad.",
        });
      }
      if (tilUtenProsjekt) {
        // CHECK-ens tredje form: ingen prosjekt, byggeplass, underprosjekt eller maskin. Knytning i
        // input avvises av sjekken «Rad uten prosjekt» under (én sjekk, før noe skrives); her nulles
        // radens egne felt, og koblet maskin/vare sperrer.
        await krevIngenKoblingVedProsjektbytte(ctx, rad.sheetId, rad.id, "utenProsjekt");
        data.projectId = null;
        data.utenProsjekt = true;
        data.byggeplassId = null;
        data.externalCostObjectId = null;
        data.vehicleId = null;
      }
      if (nyttProsjektId) {
        await verifiserProsjekterTilhørerFirma([nyttProsjektId], sheet.organizationId);
        // Runde 24 steg 8: arbeideren som fører egne timer — medlem eller internt prosjekt.
        await verifiserArbeiderProsjekter(ctx.userId, sheet.userId, [nyttProsjektId], sheet.organizationId);
        await verifiserProsjektmedlem(ctx.userId, nyttProsjektId);
        // Utelatt byggeplass/underprosjekt = radens — de må høre til det nye prosjektet
        // (ingen stille tømming; pennen sender alle tre).
        await krevByggeplassIProsjekt(
          input.byggeplassId !== undefined ? input.byggeplassId : rad.byggeplassId,
          nyttProsjektId,
        );
        await krevEcoerIProsjekt(
          [
            {
              externalCostObjectId:
                input.externalCostObjectId !== undefined ? input.externalCostObjectId : rad.externalCostObjectId,
              projectId: nyttProsjektId,
            },
          ],
          sheet.organizationId,
        );
        await krevIngenKoblingVedProsjektbytte(ctx, rad.sheetId, rad.id, arbeidByttes ? "arbeid" : "prosjekt");
        data.projectId = nyttProsjektId;
        if (rad.utenProsjekt) data.utenProsjekt = false;
      }
      const prosjektEtter = prosjektByttes ? nyttProsjektId : rad.projectId;
      const utenProsjektEtter = prosjektByttes ? tilUtenProsjekt : rad.utenProsjekt;
      // En reise uten prosjekt kan ikke føres som arbeidstid uten å få et prosjekt (da ville den
      // blitt en rad uten prosjekt med arbeid — det er bare fravær).
      if (utenProsjektEtter && rad.erReise && !reiseEtter) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "En reise uten prosjekt kan ikke føres som arbeidstid. Velg prosjekt først." });
      }
      if (input.timer !== undefined) data.timer = input.timer;
      if (input.beskrivelse !== undefined) data.beskrivelse = input.beskrivelse;
      // Rad uten prosjekt (kort-id-spec § 11.2; reise uten prosjekt, Dagskort-modus punkt 4): har
      // aldri underprosjekt eller byggeplass.
      if (
        prosjektEtter === null &&
        (input.externalCostObjectId || input.byggeplassId || input.vehicleId)
      ) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "erReise" in rad && rad.erReise
            ? UTEN_PROSJEKT_MELDING.utenProsjektMedKnytning
            : "Fravær uten prosjekt kan ikke ha underprosjekt, byggeplass eller maskin",
        });
      }
      // § 11.2: lønnsarten på fravær uten prosjekt må forbli fravær (CHECK kan ikke lese den).
      // En reise uten prosjekt har ikke det kravet.
      if (rad.utenProsjekt && !rad.erReise && input.lonnsartId !== undefined && input.lonnsartId !== rad.lonnsartId) {
        const nyArt = await ctx.prismaTimer.lonnsart.findFirst({
          where: { id: input.lonnsartId, organizationId: sheet.organizationId },
          select: { type: true },
        });
        krevGyldigUtenProsjekt({ utenProsjekt: true, projectId: null }, nyArt?.type ?? null);
      }
      if (input.externalCostObjectId !== undefined) {
        // Gate (34): valideres mot RADENS prosjekt (etter skrivingen, w15f) og sedelens firma.
        if (prosjektEtter !== null) {
          await krevEcoerIProsjekt(
            [{ externalCostObjectId: input.externalCostObjectId, projectId: prosjektEtter }],
            sheet.organizationId,
          );
        }
        data.externalCostObjectId = input.externalCostObjectId;
      }
      if (input.vehicleId !== undefined) {
        // §2.D: valider mot firmaets maskinregister når en ID settes (ikke ved null).
        if (input.vehicleId) {
          await verifiserKjoretoyTilhørerFirma(input.vehicleId, sheet.organizationId);
        }
        data.vehicleId = input.vehicleId;
      }
      if (input.fraTid !== undefined) data.fraTid = input.fraTid;
      if (input.tilTid !== undefined) data.tilTid = input.tilTid;
      if (input.byggeplassId !== undefined) {
        // Ordre (10): mot radens prosjekt etter skrivingen (w15f: kan være byttet på en reise).
        if (prosjektEtter !== null) await krevByggeplassIProsjekt(input.byggeplassId, prosjektEtter);
        data.byggeplassId = input.byggeplassId;
      }

      // Ordre d2c-1 (R24): en timerad som bærer maskin som krever timerad, kan
      // ikke bli reise eller 0 timer. Sjekkes før taket — meldingen navngir maskinen.
      const blirReise = typeof data.erReise === "boolean" ? data.erReise : rad.erReise;
      const blirTimer = input.timer !== undefined ? input.timer : Number(rad.timer);
      if (blirReise || blirTimer <= 0) {
        const { krever } = await maskinerSomKreverRaden(ctx.prismaTimer, ctx.prismaMaskin, rad.sheetId, rad.id);
        if (krever.length > 0) {
          const navn = krever.map((m) => `«${m.navn}»`).join(", ");
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: `Raden bærer ${krever.length === 1 ? "maskinen" : "maskinene"} ${navn} og kan ikke bli ${blirReise ? "reise" : "0 timer"}. Flytt maskinen til en annen timerad, eller fjern den først.`,
          });
        }
      }

      // w9: maskin høyst jobbens arbeid sjekkes sist i transaksjonen under.

      // Bolk (g): overlapp-vakt på post-state fra/til (delvis oppdatering →
      // fall tilbake til radens eksisterende verdi). Egen rad ekskluderes.
      await sjekkTimerOverlapp(
        ctx.prismaTimer,
        rad.sheetId,
        input.fraTid !== undefined ? input.fraTid : rad.fraTid,
        input.tilTid !== undefined ? input.tilTid : rad.tilTid,
        input.id,
      );

      // V20/PK4a — vurder post-state timetall mot pause + vindu. Effektiv
      // lønnsart/tid/timer er ny verdi hvis satt, ellers radens egen.
      const vurderLonnsart = await ctx.prismaTimer.lonnsart.findFirst({
        where: {
          id: input.lonnsartId ?? rad.lonnsartId,
          organizationId: sheet.organizationId,
        },
        select: { satsEnhet: true },
      });
      const andreRader = await ctx.prismaTimer.sheetTimer.findMany({
        where: {
          sheetId: rad.sheetId,
          attestertStatus: { not: "erstattet" },
          id: { not: input.id },
        },
        select: { fraTid: true, pauseMin: true, reiseRegel: true },
      });
      const { pauseVindu, standardPauseMin } = await hentPauseVinduForSedel(
        sheet.organizationId,
        sheet.dato,
        [...andreRader, { fraTid: input.fraTid }],
      );
      const vurdering = vurderRadTimer({
        modus: "interaktiv",
        satsEnhet: vurderLonnsart?.satsEnhet,
        fraTid: input.fraTid,
        tilTid: input.tilTid,
        timer: input.timer ?? Number(rad.timer),
        pauseMinAngitt: input.pauseMin,
        pauseVindu,
        standardPauseMin,
        finnesAlleredeBaerer: andreRader.some((r) => (r.pauseMin ?? 0) > 0),
      });
      // kast forutsetter fra og til (vurderRadTimer) — vakten smalner bare typen.
      if (vurdering.kast && input.fraTid && input.tilTid) {
        avvisTimerAvvik(
          input.fraTid,
          input.tilTid,
          input.timer ?? Number(rad.timer),
          pauseVindu,
          input.pauseMin ?? 0,
        );
      }
      data.pauseMin = vurdering.pauseMin;

      // w3a (A7): radens sted etter skrivingen — koblet maskin og vare følger det.
      const nyttSted = {
        byggeplassId: input.byggeplassId !== undefined ? input.byggeplassId : rad.byggeplassId,
        externalCostObjectId:
          input.externalCostObjectId !== undefined ? input.externalCostObjectId : rad.externalCostObjectId,
      };
      // RETUR 4 R11: ved prosjektbytte følger ingen maskin (koblet maskin sperrer over); en ukoblet
      // førermaskin i kortet skal ikke kobles inn etter sperren og få stedet i et annet prosjekt.
      const stedEndret =
        rad.projectId !== null &&
        !prosjektByttes &&
        (nyttSted.byggeplassId !== rad.byggeplassId || nyttSted.externalCostObjectId !== rad.externalCostObjectId);

      // F4-1d: rad-write + hode-synk (PK6) atomisk.
      const oppdatert = await ctx.prismaTimer.$transaction(async (tx) => {
        const maskinFoer = await lesMaskinJobbTilstand(tx, ctx.prismaMaskin, rad.sheetId);
        // Kort-id (spec § 4.3; § 8.22 punkt 3 også for reise): uendret nøkkel → id står;
        // endret nøkkel (prosjekt/underprosjekt/byggeplass) eller arbeid↔reise → regel 3 i
        // sikreKortId.
        const postErReise = typeof data.erReise === "boolean" ? data.erReise : rad.erReise;
        // O14 pkt 1 (vedtak Reisevinduet pkt 16, R1): en reise forblir en reise. Reisetid nuller
        // reisemerket; Arbeidstid setter det (oppgitt, ellers fra reisens retning). Ingen CHECK
        // binder `arbeidReiseRetning`, så regelen står her.
        const retningEtter = arbeidReiseRetningEtter(rad, postErReise, input.arbeidReiseRetning);
        if (retningEtter !== rad.arbeidReiseRetning) data.arbeidReiseRetning = retningEtter;
        // Arbeidstid → Reisetid: reisen beholder retningen sin. O14 pkt 2 (R2): retningen
        // valgt i «Reise»-vinduet går foran.
        if (postErReise && input.reiseRetning) {
          if (input.reiseRetning !== rad.reiseRetning) data.reiseRetning = input.reiseRetning;
        } else if (postErReise && !rad.erReise && rad.arbeidReiseRetning) {
          data.reiseRetning = rad.arbeidReiseRetning;
        }
        // RETUR 5 (testpanel runde 46 steg 5, 2026-12-08): Reisetid → Arbeidstid. CHECK-en
        // `sheet_timer_er_reise_tom_naar_false` tillater ikke retning/kjøretid/avstand på en
        // arbeidsrad (23514 → 500). Feltene nullstilles som på telefonen (`nyTimerRad.ts`);
        // retningen bæres videre i `arbeidReiseRetning`. Kilde og regel står (sporet).
        if (!postErReise && rad.erReise) {
          data.reiseRetning = null;
          data.reiseKjoretidMin = null;
          data.reiseAvstandM = null;
          data.reiseOppmotestedId = null;
        }
        const reiseFoer = rad.erReise || rad.arbeidReiseRetning != null;
        const reiseEtter = postErReise || retningEtter != null;
        const radKortKontekst = await lastSedelKortKontekst(tx, rad.sheetId);
        const nyNokkel = {
          projectId: prosjektEtter,
          byggeplassId: input.byggeplassId !== undefined ? input.byggeplassId : rad.byggeplassId,
          externalCostObjectId:
            input.externalCostObjectId !== undefined ? input.externalCostObjectId : rad.externalCostObjectId,
        };
        data.kortId = kortIdForSkriving(radKortKontekst, {
          // Kortet står når raden er reise før og etter (Reisetid ↔ Arbeidstid), eller ved
          // uendret arbeid/reise. Ny nøkkel (underprosjekt) gir fortsatt eget kort.
          lagret: rad.erReise === postErReise || (reiseFoer && reiseEtter) ? rad : null,
          ny: nyNokkel,
        });
        // W-B116: arbeidsrad med ny nøkkel og oppgitt kort-id (dagskortet) → det kortet, ikke
        // regel 3. K1–K4 og låst kort sjekkes før skrivingen. Reise velger kort som før.
        if (data.kortId === null && input.kortId && !reiseEtter && prosjektEtter !== null) {
          await validerOppgittKortId(tx, radKortKontekst, input.kortId, nyNokkel);
          await krevNyLinjeKortAapen(tx, ctx.userId, sheet, [input.kortId]);
          data.kortId = input.kortId;
        }
        // A7-vakt (Kenneth 2026-11-27: «La den følge»): ukoblet førermaskin i radens kort
        // kobles til raden før den skrives, så updateMany under tar den med. Erstatter S4
        // («ukoblet maskin står») for førermaskin.
        if (stedEndret) {
          await koblUkobledeForerMaskinerTilRad(tx, ctx.prismaMaskin, rad);
        }
        const o = await tx.sheetTimer.update({
          where: { id: input.id },
          data,
        });
        // RETUR 4 R8: til «Uten prosjekt» følger utlegget med. KØ V5: «Valgfritt»-tillegg også
        // (andre typer har sperret over).
        if (tilUtenProsjekt) {
          await utleggFoelgerUtenProsjekt(tx, { sheetId: rad.sheetId, sheetTimerId: rad.id });
          await tilleggFoelgerUtenProsjekt(tx, { sheetId: rad.sheetId, sheetTimerId: rad.id });
        }
        // Runde 6, svar 1: reisen som bytter prosjekt tar tillegg og utlegg med seg (maskin
        // og vare sperrer fortsatt, krevIngenKoblingVedProsjektbytte).
        if (nyttProsjektId && nyttProsjektId !== rad.projectId) {
          await tilleggUtleggFoelgerProsjekt(tx, {
            sheetId: rad.sheetId,
            sheetTimerId: rad.id,
            projectId: nyttProsjektId,
            organizationId: sheet.organizationId,
          });
        }
        // w3a (A7): bytte av underprosjekt eller byggeplass tar med koblede maskiner i samme
        // prosjekt. Attestert og erstattet står (S5). Før sikreKortId, så kortet stemmer.
        if (stedEndret) {
          await tx.sheetMachine.updateMany({
            where: {
              sheetId: rad.sheetId,
              sheetTimerId: rad.id,
              projectId: rad.projectId ?? undefined,
              OR: [{ attestertStatus: null }, { attestertStatus: { notIn: ["attestert", "erstattet"] } }],
            },
            data: { byggeplassId: nyttSted.byggeplassId, externalCostObjectId: nyttSted.externalCostObjectId },
          });
        }
        await synkroniserHodePause(tx, rad.sheetId);
        // Retur 1 runde 6: tillegg og utlegg på raden følger radens underprosjekt.
        if (stedEndret || (nyttProsjektId && nyttProsjektId !== rad.projectId)) {
          await arvTimeradEcoForTilleggUtlegg(tx, rad.sheetId);
        }
        const { kortIdFor } = await sikreKortId(tx, rad.sheetId);
        await krevIngenNyeMaskinBrudd(tx, ctx.prismaMaskin, rad.sheetId, maskinFoer);
        return { ...o, kortId: kortIdFor.get(input.id) ?? o?.kortId ?? null };
      });
      // w3a (A7): koblede varer (egen database, ingen felles transaksjon) følger radens sted.
      // Kjøres ved hvert lagre (ikke bare ved bytte), så et nytt lagre retter en vare som ble
      // stående etter en feil. IS DISTINCT FROM: bare varer med annet sted skrives.
      // Attestert vare (snapshot satt) står (S5). Feil her ruller ikke tilbake timeraden —
      // den logges, og klienten får `vareIkkeFlyttet` (gate 107, vilkår 1).
      let vareIkkeFlyttet = false;
      if (rad.projectId !== null) {
        try {
          await ctx.prismaVarelager.$executeRawUnsafe(
            `UPDATE "varelager"."vareforbruk" SET "byggeplass_id" = $1, "external_cost_object_id" = $2, "updated_at" = now()
             WHERE "dagsseddel_id" = $3 AND "sheet_timer_id" = $4 AND "project_id" = $5 AND "attestert_snapshot" IS NULL
               AND ("byggeplass_id" IS DISTINCT FROM $1 OR "external_cost_object_id" IS DISTINCT FROM $2)`,
            nyttSted.byggeplassId,
            nyttSted.externalCostObjectId,
            rad.sheetId,
            rad.id,
            rad.projectId,
          );
        } catch (err) {
          vareIkkeFlyttet = true;
          ctx.req.log.error(
            { err, sheetTimerId: rad.id, sheetId: rad.sheetId },
            "oppdaterTimerRad: koblet vare ble ikke flyttet til radens sted",
          );
        }
      }
      return { ...oppdatert, vareIkkeFlyttet };
    }),

  fjernTimerRad: protectedProcedure
    .input(
      z.object({
        id: z.string().uuid(),
        // Ordre d2c-1: arbeideren har bekreftet at maskinene som krever raden
        // (navngitt i bekreftelsen), slettes sammen med den.
        slettMaskiner: z.boolean().optional(),
        // Kenneth 2026-12-06 («nå slettes varen som er registrert -> ja/nei -> flytt varen først»):
        // arbeideren har svart «Ja, slett» på kontrollspørsmålet som lister varene på raden.
        slettVarer: z.boolean().optional(),
        // Kenneth 2026-12-06 («ja»: «Sletter du jobben, spør modalen om tillegget skal slettes eller
        // flyttes, som for vare»): arbeideren har svart «Ja, slett» på spørsmålet som lister tilleggene.
        slettTillegg: z.boolean().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const rad = await ctx.prismaTimer.sheetTimer.findUnique({
        where: { id: input.id },
      });
      if (!rad) throw new TRPCError({ code: "NOT_FOUND" });

      const sheet = await hentEgenDagsseddel(ctx.prismaTimer, ctx.userId, rad.sheetId);
      if (!erRedigerbar(sheet.status)) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: `Dagsseddel er låst (status: ${sheet.status})`,
        });
      }
      krevIkkeLaast([rad]); // W-B93
      // Kenneth 2026-12-06: timerad med vare slettes bare når arbeideren har bekreftet at varen
      // slettes med den (`slettVarer`). Uten bekreftelse avvises slettingen — ingen vare forsvinner
      // i stillhet. Attestert vare slettes aldri (W-B93).
      const varerSomSlettes = input.slettVarer
        ? await ctx.prismaVarelager.vareforbruk.findMany({
            where: { dagsseddelId: rad.sheetId, sheetTimerId: rad.id },
            select: { id: true, attestertSnapshot: true },
          })
        : [];
      if (varerSomSlettes.some((v) => v.attestertSnapshot != null)) {
        throw nokkelFeil(
          "PRECONDITION_FAILED",
          "Linja er attestert. Be attestanten sende dagen tilbake for redigering.",
          "timer.feil.linjeAttestert",
        );
      }
      if (!input.slettVarer) await krevIngenVarePaaTimerad(sheet.organizationId, rad.sheetId, [rad.id]);
      const vareIder = varerSomSlettes.map((v) => v.id);
      // Kenneth 2026-12-06: tillegg med prosjekt på raden slettes bare med bekreftelse (`slettTillegg`);
      // uten avvises slettingen i dagskort-firma. Attestert tillegg slettes aldri (W-B93).
      const tilleggSomSlettes = input.slettTillegg ? await tilleggPaaTimerader(ctx.prismaTimer, rad.sheetId, [rad.id]) : [];
      krevIkkeLaast(tilleggSomSlettes);
      if (!input.slettTillegg) await krevIngenTilleggPaaTimerad(ctx.prismaTimer, sheet.organizationId, rad.sheetId, [rad.id]);
      const tilleggIder = tilleggSomSlettes.map((x) => x.id);

      // Ordre d2c-1 (R24): maskiner som krever raden, slettes bare etter bekreftelse
      // som navngir dem. Døgn-maskiner og varer blir stående uten kobling.
      const maskiner = await maskinerSomKreverRaden(ctx.prismaTimer, ctx.prismaMaskin, rad.sheetId, rad.id);
      if (maskiner.krever.length > 0 && !input.slettMaskiner) {
        const n = maskiner.krever.length;
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: `Raden har ${n} ${n === 1 ? "maskin" : "maskiner"}: ${maskiner.krever.map((m) => m.navn).join(", ")}. ${n === 1 ? "Den slettes" : "De slettes"} sammen med raden.`,
        });
      }
      const slettMaskinIder = maskiner.krever.map((m) => m.id);

      // F4-1d: rad-write + hode-synk (PK6) atomisk — sletting kan fjerne
      // bæreren, så hodet må re-utledes (Σ rad).
      const sporet = sheet.status === "returned";
      const slettet = await ctx.prismaTimer.$transaction(async (tx) => {
        const maskinFoer = await lesMaskinJobbTilstand(tx, ctx.prismaMaskin, rad.sheetId);
        // R1 b3: returnert dag — raden og maskinene som slettes med den, til historikken først.
        if (sporet) {
          const ved = new Date();
          const slettesMaskin =
            slettMaskinIder.length > 0 ? await tx.sheetMachine.findMany({ where: { id: { in: slettMaskinIder } } }) : [];
          await tx.sheetRadHistorikk.createMany({
            data: [
              byggSlettePost("timer", rad, ctx.userId, ved),
              ...slettesMaskin.map((m) => byggSlettePost("maskin", m, ctx.userId, ved)),
              ...tilleggSomSlettes.map((x) => byggSlettePost("tillegg", x, ctx.userId, ved)),
            ],
          });
        }
        if (maskiner.alle.length > 0) {
          await tx.sheetMachine.deleteMany({ where: { id: { in: slettMaskinIder } } });
          await tx.sheetMachine.updateMany({
            where: { sheetId: rad.sheetId, sheetTimerId: rad.id },
            data: { sheetTimerId: null },
          });
        }
        // Bekreftet vare slettes i samme transaksjon (rå SQL mot varelager-skjemaet, som
        // `slettKortMedAlt`); på en returnert dag med innholdet i sporet (SL1).
        if (vareIder.length > 0) {
          if (sporet) {
            const v = await lesVarerForSpor(tx, vareIder);
            await skrivSlettespor(tx, v.map((rad) => ({ radType: "vare" as const, rad })), ctx.userId);
          }
          await tx.$executeRaw`DELETE FROM "varelager"."vareforbruk" WHERE "id" = ANY(${vareIder})`;
        }
        // Bekreftede tillegg slettes med raden (vedlegg først, som `fjernTilleggRad`).
        if (tilleggIder.length > 0) {
          await tx.sheetTilleggVedlegg.deleteMany({ where: { sheetTilleggId: { in: tilleggIder } } });
          await tx.sheetTillegg.deleteMany({ where: { id: { in: tilleggIder } } });
        }
        // Runde 6: tillegg og utlegg på raden står, uten kobling (prosjektkort-modus, tillegg uten prosjekt).
        await nullTilleggUtleggKobling(tx, rad.sheetId, [input.id]);
        const s = await tx.sheetTimer.delete({ where: { id: input.id } });
        await synkroniserHodePause(tx, rad.sheetId);
        // w12: å slette arbeid kan endre hvilken jobb reisen står i (eller fjerne jobben).
        await sikreKortId(tx, rad.sheetId);
        // w9 (WM97): å slette arbeid kan få jobbens maskiner over arbeidet.
        await krevIngenNyeMaskinBrudd(tx, ctx.prismaMaskin, rad.sheetId, maskinFoer);
        return s;
      });
      // Varer på raden: koblingen nulles (egen database — kan ikke være i samme
      // transaksjon). Feiler det, står varen som «uten kobling» i leseren.
      try {
        await ctx.prismaVarelager.vareforbruk.updateMany({
          where: { dagsseddelId: rad.sheetId, sheetTimerId: rad.id },
          data: { sheetTimerId: null },
        });
      } catch (e) {
        ctx.req.log.error({ err: e, sheetId: rad.sheetId }, "[fjern_timer_rad] vare-kobling ikke nullet");
      }
      if (sporet) {
        await loggSlettingPaaRetur(
          ctx.userId,
          sheet,
          "fjern_timer_rad",
          { radId: rad.id, kortId: rad.kortId, parentRadId: rad.parentRadId, maskin: slettMaskinIder },
          rad.projectId,
        );
      }
      return slettet;
    }),

  // Plan § 8.22 L3a (Bilde 2-jobben): skjemaet lagrer jobbens Fra, Til og pause samlet.
  // Serveren regner selv lønnslinjene med den delte regelen `regnJobbTid` (samme som
  // skjemaets forhåndsvisning) og skriver dem i ÉN transaksjon: linje 1 er jobbens første
  // arbeidsrad (samme id, koblede maskiner står), linje 2 er overtidsdelen. Byttet lønnsart
  // på en linje som finnes, beholdes; bare en NY linje 2 får firmaets overtidsart. Reise,
  // tillegg, utlegg og varer røres ikke. Bare i prosjektkort-modus — dagskort-firma avvises.
  lagreJobbTid: protectedProcedure
    .input(
      z.object({
        sheetId: z.string().uuid(),
        kortId: z.string().uuid(),
        fraTid: z.string(),
        tilTid: z.string(),
        pauseMin: z.number().int().min(0),
        // Jobbens arbeidslinjer slik klienten har dem nå: linje 1 (finnes) og evt. linje 2.
        linjer: z
          .array(z.object({ radId: z.string().uuid(), lonnsartId: z.string().uuid() }))
          .min(1)
          .max(2),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const sheet = await hentEgenDagsseddel(ctx.prismaTimer, ctx.userId, input.sheetId);
      if (!erRedigerbar(sheet.status)) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: `Dagsseddel er låst (status: ${sheet.status})`,
        });
      }
      const modus = await ctx.prisma.organizationSetting.findUnique({
        where: { organizationId: sheet.organizationId },
        select: { timerRegistreringsmodus: true },
      });
      if (lesTimerModus(modus?.timerRegistreringsmodus) !== "prosjektkort") {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Jobbskjemaet brukes bare når firmaet fører timer pr. prosjektkort.",
        });
      }
      await sjekkAldersgrense(sheet.organizationId, sheet.status, sheet.dato);

      const tidFeil = validerJobbTid(input);
      if (tidFeil) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message:
            tidFeil === "format"
              ? "Fra og Til må være klokkeslett (TT:MM)."
              : tidFeil === "fraForTil"
                ? "Fra må være før Til."
                : "Pausen må være kortere enn jobben.",
        });
      }

      // Jobbens arbeidsrader nå. Klienten må ha samme bilde — ellers har jobben endret seg
      // et annet sted (mobil, en annen fane), og skrivingen ville gjette.
      const dagensRader = await ctx.prismaTimer.sheetTimer.findMany({
        where: { sheetId: input.sheetId, attestertStatus: { not: "erstattet" } },
        orderBy: [{ fraTid: "asc" }, { createdAt: "asc" }],
      });
      // O14 pkt 5 (R4): jobbens linjer er JOBBRAD — en reise ført som arbeidstid står i kortet som
      // reise og er ingen linje her (ellers telles den som linje 2 og slettes når jobben blir én).
      const jobbRader = jobbLinjerIKort(dagensRader, input.kortId);
      const oppgitte = input.linjer.map((l) => l.radId);
      if (
        jobbRader.length !== oppgitte.length ||
        jobbRader.some((r) => !oppgitte.includes(r.id)) ||
        jobbRader[0]?.id !== oppgitte[0]
      ) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Jobben har endret seg — last siden på nytt.",
        });
      }
      // W-B93: hele jobben er stengt når én linje i den er attestert (også tillegg, maskin, vare).
      await krevJobbIkkeLaast(ctx.prismaTimer, input.sheetId, input.kortId);
      const [rad1, rad2Foer] = jobbRader as [(typeof jobbRader)[number], (typeof jobbRader)[number] | undefined];
      const linje1LonnsartId = (input.linjer[0] as { lonnsartId: string }).lonnsartId;

      await krevKatalogIFirma(ctx.prismaTimer, sheet.organizationId, {
        lonnsartIder: input.linjer.map((l) => l.lonnsartId),
      });
      const lonnsarter = await ctx.prismaTimer.lonnsart.findMany({
        where: { organizationId: sheet.organizationId },
        select: {
          id: true,
          navn: true,
          overtidsnivaa: true,
          aktiv: true,
          type: true,
          rekkefolge: true,
          satsEnhet: true,
          fravaerNormtak: true,
        },
      });
      const artFor = (id: string) => lonnsarter.find((l) => l.id === id) ?? null;
      // O25: jobbens linjer er arbeid; firmaets reise-lønnsart avvises ikke (den kan være
      // standard-arten). Fravær med tak føres for seg.
      for (const l of input.linjer) {
        const art = artFor(l.lonnsartId);
        if (!art || harNormtak(art)) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Jobbens lønnsart må være en arbeids-lønnsart. Reise og fravær føres for seg.",
          });
        }
      }

      // Overlapp mot dagens andre rader (jobbens egne linjer skrives om).
      const jobbIder = new Set(jobbRader.map((r) => r.id));
      const andre = dagensRader.filter((r) => !jobbIder.has(r.id));
      const overlapp = finnOverlappendeTidsrom(input.fraTid, input.tilTid, andre);
      if (overlapp) {
        // R1 (a): meldingen sier hva og hvor (kortet regnes av alle dagens rader).
        throw new TRPCError({ code: "BAD_REQUEST", message: await overlappMelding(overlapp, dagensRader) });
      }

      const linje1Art = artFor(linje1LonnsartId);
      const regnet = await regnJobbTidPaaSedel(sheet, {
        fraTid: input.fraTid,
        tilTid: input.tilTid,
        pauseMin: input.pauseMin,
        linje1Overtidsnivaa: linje1Art?.overtidsnivaa ?? null,
        andre,
        lonnsarter,
      });
      if (!regnet.ok) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Ugyldig tid." });
      }
      const [l1, l2] = regnet.linjer as [JobbTidLinje, JobbTidLinje | undefined];
      // Gate 129 V1: flyttes tiden slik at hele jobben havner over normen, og linje 1 står på
      // en normalart, får linje 1 firmaets overtidsart — som en ny jobb. Et bevisst bytte av
      // lønnsart på uendret tid beholdes (arbeideren bestemmer, plan § 8.22).
      const tidEndret =
        input.fraTid !== rad1.fraTid ||
        input.tilTid !== (rad2Foer ?? rad1).tilTid ||
        input.pauseMin !== (rad1.pauseMin ?? 0);
      const linje1Lagres =
        tidEndret && regnet.helOvertid && regnet.overtidLonnsart ? regnet.overtidLonnsart.id : linje1LonnsartId;
      // Lønnsart på linje 2: byttet art beholdes; en ny linje får firmaets overtidsart.
      const linje2Art = l2
        ? rad2Foer
          ? (input.linjer[1]?.lonnsartId ?? rad2Foer.lonnsartId)
          : regnet.overtidLonnsart?.id ?? null
        : null;
      if (l2 && !rad2Foer) await krevTimerAktivert(sheet.organizationId);

      const resultat = await ctx.prismaTimer.$transaction(async (tx) => {
        const maskinFoer = await lesMaskinJobbTilstand(tx, ctx.prismaMaskin, input.sheetId);
        const rad2Id = await skrivJobbLinjer(tx, {
          sheetId: input.sheetId,
          sheetStatus: sheet.status,
          userId: ctx.userId,
          kortId: input.kortId,
          rad1,
          rad2Foer,
          l1,
          l2,
          linje1Lagres,
          linje2Art,
        });
        await synkroniserHodePause(tx, input.sheetId);
        await sikreKortId(tx, input.sheetId, { kast: true, oppgitteKortIder: [input.kortId] });
        await krevIngenNyeMaskinBrudd(tx, ctx.prismaMaskin, input.sheetId, maskinFoer);
        return { rad1Id: rad1.id, rad2Id, linje1LonnsartId: linje1Lagres };
      });
      // Varer på en slettet linje 2 følger linje 1 (egen database, ingen felles transaksjon).
      let vareIkkeFlyttet = false;
      if (rad2Foer && !resultat.rad2Id) {
        try {
          await ctx.prismaVarelager.vareforbruk.updateMany({
            where: { dagsseddelId: input.sheetId, sheetTimerId: rad2Foer.id },
            data: { sheetTimerId: rad1.id },
          });
        } catch (err) {
          vareIkkeFlyttet = true;
          ctx.req.log.error({ err, sheetId: input.sheetId }, "lagreJobbTid: vare ble ikke flyttet til linje 1");
        }
      }
      return {
        ...resultat,
        timer: regnet.timer,
        helOvertid: regnet.helOvertid,
        overtidsnivaa: l2 ? regnet.overtidsnivaa : null,
        // R3: over normen uten overtidsart — nivået som manglet, ellers null.
        overtidManglerArt: regnet.overtidManglerArt,
        vareIkkeFlyttet,
      };
    }),

  // Plan § 8.22 L3b: arbeideren velger underprosjekt for HELE jobben i hodet på jobbskjemaet.
  // Samme kjerne som attestantens «flytt hele jobben» (`flyttHeleJobben`): timer (ikke reise),
  // tillegg, maskiner og utlegg i én transaksjon, varer etterpå, kort-id beholdes. Tilgang som
  // `lagreJobbTid`: egen sedel (eller firmaadmin), redigerbar, prosjektkort-modus.
  flyttJobbEco: protectedProcedure
    .input(
      z.object({
        sheetId: z.string().uuid(),
        kortId: z.string().uuid(),
        externalCostObjectId: z.string().uuid().nullable(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const sheet = await hentEgenDagsseddel(ctx.prismaTimer, ctx.userId, input.sheetId);
      if (!erRedigerbar(sheet.status)) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: `Dagsseddel er låst (status: ${sheet.status})`,
        });
      }
      const modus = await ctx.prisma.organizationSetting.findUnique({
        where: { organizationId: sheet.organizationId },
        select: { timerRegistreringsmodus: true },
      });
      if (lesTimerModus(modus?.timerRegistreringsmodus) !== "prosjektkort") {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Jobbskjemaet brukes bare når firmaet fører timer pr. prosjektkort.",
        });
      }
      await sjekkAldersgrense(sheet.organizationId, sheet.status, sheet.dato);

      // Jobbens første arbeidsrad bærer prosjektet og dagens underprosjekt (hodet viser den).
      const forste = await ctx.prismaTimer.sheetTimer.findFirst({
        where: {
          sheetId: sheet.id,
          kortId: input.kortId,
          ...JOBBRAD,
          projectId: { not: null },
          attestertStatus: { not: "erstattet" },
        },
        orderBy: [{ fraTid: "asc" }, { createdAt: "asc" }, { id: "asc" }],
      });
      if (!forste || !forste.projectId) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Jobben finnes ikke på denne dagsseddelen." });
      }
      await validerEcoForFlytt(input.externalCostObjectId, sheet.organizationId, forste.projectId);
      // Retur 130: ingen kortslutning når første rad alt står på målet. Feilet vare-steget etter
      // transaksjonen, står varen igjen på det gamle underprosjektet; «Prøv igjen» sender samme
      // valg og må rette den. `flyttHeleJobben` er idempotent. Klienten sender ikke likt valg
      // ellers (`JobbSkjema.velgEco`).
      return flyttHeleJobben(ctx, {
        sheet,
        egenSedel: true,
        rad: {
          id: forste.id,
          sheetId: forste.sheetId,
          kortId: input.kortId,
          projectId: forste.projectId,
          externalCostObjectId: forste.externalCostObjectId,
        },
        ecoId: input.externalCostObjectId,
      });
    }),

  // O8 D (§ 8.22, Kenneth 2026-11-22): prosjekt og byggeplass endres på et lagret, redigerbart
  // jobbkort, og jobben flyttes dit (`flyttJobbTilSted`). Tilgang som `flyttJobbEco`; firma- og
  // byggeplass-grensen som når raden føres (`tilfoyTimerRad`).
  flyttJobb: protectedProcedure
    .input(
      z.object({
        sheetId: z.string().uuid(),
        kortId: z.string().uuid(),
        projectId: z.string().uuid(),
        byggeplassId: z.string().uuid().nullable(),
        // O12 pkt 18: påkrevd når jobben har en reise («Flytt reisen med ny tid» / «Slett reisen»).
        reise: flyttJobbReiseSchema.optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      // Leveranse (b) valg 1 (Kenneth 30.11: «så slipper brukere å lære ny måte i ulike vinduer»):
      // attestanten flytter en jobb på en innsendt sedel med samme sted-velger som arbeideren.
      // Tilgang som `delJobb` (`krevDelJobbTilgang`: attesteringsrett, ikke egen sedel, firmavalget
      // «rediger ved attestering», status sent) og attesteringsrett også på målprosjektet (som
      // `rettRadFelt`). Gjelder i begge timermoduser — attesteringen viser kort i begge.
      const raa = await ctx.prismaTimer.dailySheet.findUnique({
        where: { id: input.sheetId },
        select: { id: true, userId: true, organizationId: true, status: true, dato: true },
      });
      const attestant = !!raa && raa.userId !== ctx.userId && raa.status === "sent";
      const sheet = attestant ? raa : await hentEgenDagsseddel(ctx.prismaTimer, ctx.userId, input.sheetId);
      if (!attestant) {
        if (!erRedigerbar(sheet.status)) {
          throw new TRPCError({
            code: "PRECONDITION_FAILED",
            message: `Dagsseddel er låst (status: ${sheet.status})`,
          });
        }
        const modus = await ctx.prisma.organizationSetting.findUnique({
          where: { organizationId: sheet.organizationId },
          select: { timerRegistreringsmodus: true },
        });
        if (lesTimerModus(modus?.timerRegistreringsmodus) !== "prosjektkort") {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Jobbskjemaet brukes bare når firmaet fører timer pr. prosjektkort.",
          });
        }
      }
      await krevTimerAktivert(sheet.organizationId);
      await sjekkAldersgrense(sheet.organizationId, sheet.status, sheet.dato);
      await verifiserProsjekterTilhørerFirma([input.projectId], sheet.organizationId);
      // Runde 24 steg 8: arbeideren som fører egne timer — medlem eller internt prosjekt.
      await verifiserArbeiderProsjekter(ctx.userId, sheet.userId, [input.projectId], sheet.organizationId);
      await krevByggeplassIProsjekt(input.byggeplassId, input.projectId);

      const forste = await ctx.prismaTimer.sheetTimer.findFirst({
        where: {
          sheetId: sheet.id,
          kortId: input.kortId,
          ...JOBBRAD,
          projectId: { not: null },
          attestertStatus: { not: "erstattet" },
        },
        orderBy: [{ fraTid: "asc" }, { createdAt: "asc" }, { id: "asc" }],
      });
      if (!forste || !forste.projectId) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Jobben finnes ikke på denne dagsseddelen." });
      }
      if (attestant) {
        await krevDelJobbTilgang(ctx, sheet, forste.projectId, "Kun innsendte dagssedler kan flyttes");
        await krevRettingVedAttestering(ctx.prismaTimer, ctx.userId, sheet, [input.projectId]);
      }
      if (forste.projectId === input.projectId && forste.byggeplassId === input.byggeplassId) {
        return { kortId: input.kortId, antall: 0 };
      }
      return flyttJobbTilSted(ctx, {
        sheet,
        egenSedel: !attestant,
        kortId: input.kortId,
        fra: {
          projectId: forste.projectId,
          byggeplassId: forste.byggeplassId,
          externalCostObjectId: forste.externalCostObjectId,
        },
        til: { projectId: input.projectId, byggeplassId: input.byggeplassId },
        reise: input.reise,
      });
    }),

  // U-BEKREFT steg 2 (2026-10-01): FORSON et dagskort i konflikt. Arbeideren har valgt
  // pr. tidsrom i sammenligningsvisningen; her anvendes valgene ATOMISK på det redigerbare
  // web-kortet. Komponerer de SAMME skrivereglene som tilfoy/oppdaterTimerRad (byggTimerRadData
  // + erRedigerbar + firma-grenser + finnOverlappendeTidsrom + maskinvakten krevIngenNyeMaskinBrudd), men i
  // ÉN $transaction så en halvveis feil etterlater kortet UENDRET — et halvt anvendt valg på
  // lønnsdata er en tredje tilstand ingen har designet.
  //
  // Kun TIMER-rader (det sammenligningsvisningen stiller opp pr. tidsrom). `oppdateringer` =
  // valgt-lokal på et tidsrom begge hadde → erstatt server-raden IN-PLACE på dens id (ingen
  // duplikat). `nyeRader` = lokal-only beholdt → opprett. Valgt-server / server-only beholdt er
  // no-op (ligger alt på kortet). Svaret er det autoritative forsonede settet — klienten
  // speiler det til lokal, så flatene ikke kan divergere.
  //
  // 🔴 Modus C-vern ligger HER, ikke bare i UI-et: et kall mot en sent/accepted sedel avvises
  // av serveren (PRECONDITION_FAILED). Veien for et låst kort er lederens retur (Kenneth alt A).
  //
  // 🔴 Q3(b) — «ingen fjern»-invarianten er IMPLISITT og forutsetter at tomme sider ikke er
  // trykkbare: visningen (apps/mobile/src/components/timer-detalj/DagskortSammenligning.tsx:89
  // `kanTrykke`) lar deg aldri velge bort en enkeltstående rad — det fravalgte er alltid den
  // ANDRE siden av et tidsrom begge hadde. Derfor har denne mutasjonen ingen `fjern`-op.
  // Tillater en senere UI-endring at en enkeltstående rad velges bort, KAN serveren ikke
  // uttrykke det — og den som endrer visningen vil ikke se det her. Endres `kanTrykke`, må
  // forkast-veien bygges inn her samtidig.
  forsonDagskort: protectedProcedure
    .input(
      z.object({
        sheetId: z.string().uuid(),
        oppdateringer: z
          .array(
            z
              .object({
                id: z.string().uuid(),
                // § 11.3/§ 11.4: forslaget bærer flagget for fravær uten prosjekt.
                ...utenProsjektFelter,
                byggeplassId: z.string().uuid().nullable().optional(),
                lonnsartId: z.string().uuid(),
                aktivitetId: z.string().uuid(),
                // LAG 0a (H5): tak settes lønnsart-bevisst i handleren (rad-tak.ts).
                timer: z.number().min(0),
                fraTid: z.string(),
                tilTid: z.string(),
                // V20/PK3: radens matpause.
                pauseMin: z.number().int().min(0).optional(),
                beskrivelse: z.string().nullable().optional(),
                externalCostObjectId: z.string().uuid().nullable().optional(),
                vehicleId: z.string().uuid().nullable().optional(),
                // Kort-id (spec § 4.3): valgfri. Uten → forslagets id (samme tid/nøkkel),
                // ellers regel 2/3.
                kortId: z.string().uuid().nullable().optional(),
                // O25: forslagets eget reiseflagg. Utelatt = oppdatering beholder radens
                // flagg, ny rad er arbeid. Lønnsarten avgjør aldri.
                erReise: z.boolean().optional(),
              })
              .superRefine(refineFraForTil)
              .superRefine(refineProsjektEllerFravaer),
          )
          .default([]),
        nyeRader: z
          .array(
            z
              .object({
                ...utenProsjektFelter,
                byggeplassId: z.string().uuid().nullable().optional(),
                lonnsartId: z.string().uuid(),
                aktivitetId: z.string().uuid(),
                // LAG 0a (H5): tak settes lønnsart-bevisst i handleren (rad-tak.ts).
                timer: z.number().min(0),
                fraTid: z.string(),
                tilTid: z.string(),
                // V20/PK3: radens matpause.
                pauseMin: z.number().int().min(0).optional(),
                beskrivelse: z.string().nullable().optional(),
                externalCostObjectId: z.string().uuid().nullable().optional(),
                vehicleId: z.string().uuid().nullable().optional(),
                // Kort-id (spec § 4.3): valgfri. Uten → forslagets id (samme tid/nøkkel),
                // ellers regel 2/3.
                kortId: z.string().uuid().nullable().optional(),
                // O25: forslagets eget reiseflagg. Utelatt = oppdatering beholder radens
                // flagg, ny rad er arbeid. Lønnsarten avgjør aldri.
                erReise: z.boolean().optional(),
              })
              .superRefine(refineFraForTil)
              .superRefine(refineProsjektEllerFravaer),
          )
          .default([]),
        // V19.9.7 (A'-7): serverrad-id-er arbeideren valgte å SLETTE (valg «forslag»
        // på en slettet_telefon-slot). Slettes i SAMME tx, FØR overlapp-vakten.
        // Default [] → ren V19-A-forsoning uendret. Kommer fra byggForsonInputFraValg.
        slettinger: z.array(z.string().uuid()).default([]),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const sheet = await hentEgenDagsseddel(ctx.prismaTimer, ctx.userId, input.sheetId);
      // W-B93 runde 28: nye rader på et kort med låst linje avvises (oppgitt kort-id; en reise legges ikke i kortet her).
      await krevNyLinjeKortAapen(ctx.prismaTimer, ctx.userId, sheet, input.nyeRader.map((r) => (r.erReise ? null : r.kortId)));
      // 🔴 Modus C-vern i server-laget: låst sedel kan ikke forsones (retur via leder).
      if (!erRedigerbar(sheet.status)) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: `Dagsseddel er låst (status: ${sheet.status})`,
        });
      }
      // Nye rader krever aktiv Timer-firmatak (samme grense som tilfoyTimerRad). Oppdatering
      // av rader som alt finnes gates IKKE (en påbegynt sedel skal ikke bli ulagrbar).
      if (input.nyeRader.length > 0) {
        await krevTimerAktivert(sheet.organizationId);
      }
      await sjekkAldersgrense(sheet.organizationId, sheet.status, sheet.dato);

      const alleRader = [...input.oppdateringer, ...input.nyeRader];
      if (alleRader.length === 0 && input.slettinger.length === 0) {
        // Alt valgt-server / «behold PC for hele dagen» → ingen rad-endring. Men
        // forsoningen ER fullført: V19 (A-5) krever at forslaget slettes og
        // konfliktVentendeSiden nulles — ellers står invarianten (felt ⇔ forslag)
        // brutt og attesteringen forblir blokkert. Dagens tidlige `return` (ren
        // findMany) måtte derfor inn i tx-en. Samme status-betingede updateMany
        // som den fulle veien (TOCTOU: en sedel attestert i vinduet gir count 0).
        return ctx.prismaTimer.$transaction(async (tx) => {
          const laast = await tx.dailySheet.updateMany({
            where: { id: input.sheetId, status: { in: [...REDIGERBARE_STATUSER] } },
            data: { updatedAt: new Date(), konfliktVentendeSiden: null },
          });
          if (laast.count === 0) {
            throw new TRPCError({
              code: "PRECONDITION_FAILED",
              message:
                "Dagsseddel ble låst under forsoningen — den er attestert. Be leder returnere den.",
            });
          }
          const par = await lesRelinkPar(tx, input.sheetId);
          const slutt = await tx.sheetTimer.findMany({
            where: { sheetId: input.sheetId },
            orderBy: { createdAt: "asc" },
          });
          const svar = await utforLinjeRelink(tx, input.sheetId, par, slutt);
          await tx.sheetTimerForslag.deleteMany({ where: { sheetId: input.sheetId } });
          return svar;
        });
      }

      // Firma-grenser (samme regler som rad-mutasjonene): prosjekt, lønnsart, aktivitet og
      // evt. kjøretøy må tilhøre sedelens firma.
      const raderMedProsjekt = alleRader.flatMap((r) =>
        r.projectId ? [{ ...r, projectId: r.projectId }] : [],
      );
      await verifiserProsjekterTilhørerFirma(
        Array.from(new Set(raderMedProsjekt.map((r) => r.projectId))),
        sheet.organizationId,
      );
      // Runde 24 steg 8: arbeideren som fører egne timer — medlem eller internt prosjekt.
      await verifiserArbeiderProsjekter(ctx.userId, sheet.userId, raderMedProsjekt.map((r) => r.projectId), sheet.organizationId);
      // Ordre (12): byggeplassen må høre til radens prosjekt (samme grense som ordre 10).
      await krevByggeplasserIProsjekt(raderMedProsjekt);
      const lonnsartIder = Array.from(new Set(alleRader.map((r) => r.lonnsartId)));
      const aktivitetIder = Array.from(new Set(alleRader.map((r) => r.aktivitetId)));
      const [lonnsartTreff, aktivitetTreff] = await Promise.all([
        ctx.prismaTimer.lonnsart.findMany({
          where: { id: { in: lonnsartIder }, organizationId: sheet.organizationId },
          // LAG 0a (H5): satsEnhet lastes for det lønnsart-bevisste taket (én
          // spørring for alle rader, ikke pr. rad).
          select: { id: true, satsEnhet: true, type: true },
        }),
        ctx.prismaTimer.aktivitet.findMany({
          where: { id: { in: aktivitetIder }, organizationId: sheet.organizationId },
          select: { id: true },
        }),
      ]);
      if (lonnsartTreff.length !== lonnsartIder.length) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Lønnsart finnes ikke i firmaets katalog" });
      }
      if (aktivitetTreff.length !== aktivitetIder.length) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Aktivitet finnes ikke i firmaets katalog" });
      }
      // LAG 0a (H5): lønnsart-bevisst tak pr. rad fra det delte opplaget over.
      const satsEnhetEtterLonnsart = new Map(
        lonnsartTreff.map((l) => [l.id, l.satsEnhet]),
      );
      for (const r of alleRader) {
        krevRadInnenforTak(r.timer, satsEnhetEtterLonnsart.get(r.lonnsartId));
      }
      // § 11.2: fravær uten prosjekt krever fravær-art og ingen knytning.
      const typeEtterLonnsart = new Map(lonnsartTreff.map((l) => [l.id, l.type]));
      for (const r of alleRader) {
        krevGyldigUtenProsjekt(r, typeEtterLonnsart.get(r.lonnsartId));
      }
      const kjoretoyIder = Array.from(
        new Set(alleRader.map((r) => r.vehicleId).filter((v): v is string => !!v)),
      );
      for (const vid of kjoretoyIder) {
        await verifiserKjoretoyTilhørerFirma(vid, sheet.organizationId);
      }

      // Bygg SLUTT-settet og valider ÉN gang (ikke per rad — per-rad mot DB-mellomtilstand
      // ville gi falske overlapp-brudd mens flere rader endres i samme runde). Server-rader
      // som ikke oppdateres står; oppdaterte får nye verdier; nye legges til.
      const naavaerendeAlle = await ctx.prismaTimer.sheetTimer.findMany({
        where: { sheetId: input.sheetId },
      });
      // V19.9.7: rader som skal SLETTES holdes utenfor sluttsettet — ellers ville en
      // slettet rad telt i overlapp-/maskinvakten mot en ny rad som tar dens plass.
      const slettingerSet = new Set(input.slettinger);
      const naavaerende = naavaerendeAlle.filter((r) => !slettingerSet.has(r.id));
      // W-B93: et godtatt forslag eller en sletting som treffer en attestert/erstattet linje
      // avvises — telefonens synk hopper over samme rader (V0).
      const beroerteIder = new Set([...input.slettinger, ...input.oppdateringer.map((o) => o.id)]);
      krevIkkeLaast(naavaerendeAlle.filter((r) => beroerteIder.has(r.id)));
      // 🔴 Hver oppdatering MÅ treffe en eksisterende rad på DETTE kortet (in-place, ingen
      // duplikat, ingen kryss-sedel-skriving). Ukjent id → avvis.
      for (const o of input.oppdateringer) {
        if (!naavaerende.some((r) => r.id === o.id)) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Rad som skal erstattes finnes ikke på dagskortet",
          });
        }
      }
      // O25: lønnsarten avgjør aldri om noe er reise. En oppdatering beholder radens flagg
      // med mindre klienten sender forslagets eget (eksplisitte) flagg; en ny rad er arbeid
      // med mindre forslaget er en reise fra reisevinduet (flagget følger forslaget).
      const lagretErReise = new Map(naavaerendeAlle.map((r) => [r.id, r.erReise]));
      const erReiseFor = (r: { id?: string; erReise?: boolean }) =>
        r.erReise ?? (r.id ? (lagretErReise.get(r.id) ?? false) : false);
      const oppdatertEtterId = new Map(input.oppdateringer.map((o) => [o.id, o]));
      type SluttRad = {
        projectId: string | null;
        externalCostObjectId: string | null;
        timer: number;
        fraTid: string;
        tilTid: string;
        // Post (7) punkt 5: maskin-vakten måler mot arbeid uten reise.
        erReise: boolean;
        attestertStatus: string | null;
      };
      const sluttTimer: SluttRad[] = [
        ...naavaerende.map((r): SluttRad => {
          const o = oppdatertEtterId.get(r.id);
          return o
            ? {
                projectId: o.projectId ?? null,
                externalCostObjectId: o.externalCostObjectId ?? null,
                timer: o.timer,
                fraTid: o.fraTid,
                tilTid: o.tilTid,
                erReise: erReiseFor(o),
                attestertStatus: r.attestertStatus,
              }
            : {
                projectId: r.projectId ?? null,
                externalCostObjectId: r.externalCostObjectId,
                timer: Number(r.timer),
                fraTid: r.fraTid ?? "",
                tilTid: r.tilTid ?? "",
                erReise: r.erReise,
                attestertStatus: r.attestertStatus,
              };
        }),
        ...input.nyeRader.map((r): SluttRad => ({
          projectId: r.projectId ?? null,
          externalCostObjectId: r.externalCostObjectId ?? null,
          timer: r.timer,
          fraTid: r.fraTid,
          tilTid: r.tilTid,
          erReise: erReiseFor(r),
          attestertStatus: null,
        })),
      ];

      // Overlapp-vakt på SLUTT-settet (all-pairs), samme delte regel som rad-mutasjonene.
      const medTid = sluttTimer.filter((r) => r.fraTid && r.tilTid);
      for (let i = 0; i < medTid.length; i++) {
        const r = medTid[i]!;
        const andre = medTid
          .filter((_, j) => j !== i)
          .map((x) => ({ fraTid: x.fraTid, tilTid: x.tilTid }));
        const overlapp = finnOverlappendeTidsrom(r.fraTid, r.tilTid, andre);
        if (overlapp) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: `Tidsrommet overlapper en annen rad (${overlapp.fraTid}–${overlapp.tilTid}) på samme dagsseddel. Én arbeider kan ikke være to steder samtidig.`,
          });
        }
      }

      // w9: maskin høyst jobbens arbeid sjekkes sist i transaksjonen under.

      // 🔴 ATOMISK + TOCTOU-lukket: erRedigerbar leses over (:1638) UTENFOR transaksjonen. Blir
      // sedelen attestert i vinduet mellom validering og skriving, ville en array-$transaction
      // landet lønnsdata på et låst kort — Kenneths alt A håndhevet i skjermen, ikke i koden.
      // Vernet er samme mønster som SedelAttestertConflict-guarden (:5131): en status-betinget
      // updateMany ÅPNER den interaktive tx-en. UPDATE tar radlås til commit, så en samtidig
      // attestering ser enten draft/returned (vi vinner) eller har alt committet accepted
      // (count=0 → vi kaster → ALT rulles tilbake). updateMany erstatter samtidig touchSedel
      // (begge bumper updatedAt). Alle rad-writes + sluttlesningen kjører på samme `tx`.
      // O25: erReiseFor er løst over (før maskin-vakten, post (7) punkt 5) og
      // gjenbrukes for rad-skrivingen.

      // V20/PK4a — vurder timetallet mot pause + vindu for hver skrevne rad.
      // Vinduet (PK5) regnes fra hele sluttsettet. Bæreren spores på tvers av
      // batchen (kun-én-pr-dag): starter true hvis en BEHOLDT server-rad alt
      // bærer, settes når en skrevet rad blir bærer.
      const { pauseVindu, standardPauseMin } = await hentPauseVinduForSedel(
        sheet.organizationId,
        sheet.dato,
        sluttTimer.map((r) => ({ fraTid: r.fraTid })),
      );
      const beholdtBaerer = naavaerende.some(
        (r) => !oppdatertEtterId.has(r.id) && (r.pauseMin ?? 0) > 0,
      );
      let baererTatt = beholdtBaerer;
      const oppdateringPause = new Map<string, number>();
      const nyRadPause: number[] = [];
      for (const o of input.oppdateringer) {
        const v = vurderRadTimer({
          modus: "interaktiv",
          satsEnhet: satsEnhetEtterLonnsart.get(o.lonnsartId),
          fraTid: o.fraTid,
          tilTid: o.tilTid,
          timer: o.timer,
          pauseMinAngitt: o.pauseMin,
          pauseVindu,
          standardPauseMin,
          finnesAlleredeBaerer: baererTatt,
        });
        if (v.kast) {
          avvisTimerAvvik(o.fraTid, o.tilTid, o.timer, pauseVindu, o.pauseMin ?? 0);
        }
        if (v.pauseMin > 0) baererTatt = true;
        oppdateringPause.set(o.id, v.pauseMin);
      }
      for (const r of input.nyeRader) {
        const v = vurderRadTimer({
          modus: "interaktiv",
          satsEnhet: satsEnhetEtterLonnsart.get(r.lonnsartId),
          fraTid: r.fraTid,
          tilTid: r.tilTid,
          timer: r.timer,
          pauseMinAngitt: r.pauseMin,
          pauseVindu,
          standardPauseMin,
          finnesAlleredeBaerer: baererTatt,
        });
        if (v.kast) {
          avvisTimerAvvik(r.fraTid, r.tilTid, r.timer, pauseVindu, r.pauseMin ?? 0);
        }
        if (v.pauseMin > 0) baererTatt = true;
        nyRadPause.push(v.pauseMin);
      }

      return ctx.prismaTimer.$transaction(async (tx) => {
        const maskinFoer = await lesMaskinJobbTilstand(tx, ctx.prismaMaskin, input.sheetId);
        const laast = await tx.dailySheet.updateMany({
          where: { id: input.sheetId, status: { in: [...REDIGERBARE_STATUSER] } },
          // V19 (A-3/A-5): forsoningen avslutter overlappen → null
          // konfliktVentendeSiden i SAMME tx som forslaget slettes (invariant:
          // felt ⇔ forslag). Alltid trygt å nulle — var det ingen overlapp, var
          // feltet alt null.
          data: { updatedAt: new Date(), konfliktVentendeSiden: null },
        });
        if (laast.count === 0) {
          throw new TRPCError({
            code: "PRECONDITION_FAILED",
            message:
              "Dagsseddel ble låst under forsoningen — den er attestert. Be leder returnere den.",
          });
        }
        // Funn 5: paringen leses før skrivingene (relinken trenger før-bildet).
        const relinkPar = await lesRelinkPar(tx, input.sheetId);
        // V19.9.7 (A'-7): valgte slettinger (slettet_telefon → «forslag») utføres i
        // SAMME tx, FØR rad-skrivingen og overlapp-vakten. Scopet på sheetId så
        // arbeideren aldri kan slette rader på en annen sedel. Etter dette kjører
        // sluttsettets finnTidsromKonflikt på det som faktisk står igjen.
        if (input.slettinger.length > 0) {
          // SL1: valgte slettinger på en returnert dag til historikken først.
          if (sheet.status === "returned") {
            const rader = await tx.sheetTimer.findMany({
              where: { sheetId: input.sheetId, id: { in: input.slettinger } },
            });
            await skrivSlettespor(tx, rader.map((rad) => ({ radType: "timer" as const, rad })), ctx.userId);
          }
          // Svar 3 (2026-12-06): timerad med vare slettes ikke i dagskort-modus — «Flytt varen først».
          await krevIngenVarePaaTimerad(sheet.organizationId, input.sheetId, input.slettinger);
          await krevIngenTilleggPaaTimerad(tx, sheet.organizationId, input.sheetId, input.slettinger);
          await nullTilleggUtleggKobling(tx, input.sheetId, input.slettinger);
          await tx.sheetTimer.deleteMany({
            where: { sheetId: input.sheetId, id: { in: input.slettinger } },
          });
        }
        // Kort-id (spec § 4.1/4.3, T8): id-en følger forslagsraden. Oppdatering: oppgitt,
        // ellers forslagets id for samme rad-id, ellers regel 2 mot lagret rad. Ny rad:
        // oppgitt, ellers forslaget med samme tid og nøkkel, ellers regel 3 (sikreKortId).
        const kortKontekst = await lastSedelKortKontekst(tx, input.sheetId);
        const forslagKort = await tx.sheetTimerForslag.findMany({
          where: { sheetId: input.sheetId, kortId: { not: null } },
          select: { id: true, kortId: true, projectId: true, byggeplassId: true, externalCostObjectId: true, fraTid: true, tilTid: true },
        });
        const brukteForslag = new Set<string>();
        const forslagFor = (r: {
          id?: string;
          projectId?: string | null;
          byggeplassId?: string | null;
          externalCostObjectId?: string | null;
          fraTid: string;
          tilTid: string;
        }) => {
          const f =
            (r.id ? forslagKort.find((x) => x.id === r.id) : undefined) ??
            forslagKort.find(
              (x) =>
                !brukteForslag.has(x.id) &&
                x.projectId === (r.projectId ?? null) &&
                (x.byggeplassId ?? null) === (r.byggeplassId ?? null) &&
                (x.externalCostObjectId ?? null) === (r.externalCostObjectId ?? null) &&
                x.fraTid === r.fraTid &&
                x.tilTid === r.tilTid,
            );
          if (f) brukteForslag.add(f.id);
          return f?.kortId ?? null;
        };
        const lagredeForOppdatering = new Map(
          (
            await tx.sheetTimer.findMany({
              where: { sheetId: input.sheetId, id: { in: input.oppdateringer.map((o) => o.id) } },
              select: {
                id: true,
                kortId: true,
                projectId: true,
                byggeplassId: true,
                externalCostObjectId: true,
                erReise: true,
              },
            })
          ).map((r) => [r.id, r]),
        );
        for (const o of input.oppdateringer) {
          const erReise = erReiseFor(o);
          const lagretRad = lagredeForOppdatering.get(o.id) ?? null;
          await tx.sheetTimer.update({
            where: { id: o.id },
            data: {
              ...byggTimerRadData(
                input.sheetId,
                { ...o, projectId: o.projectId ?? null, pauseMin: oppdateringPause.get(o.id) ?? 0 },
                erReise,
              ),
              // § 8.22 punkt 3: reise beholder kortet ved uendret nøkkel (klientens id brukes ikke).
              kortId: kortIdForSkriving(kortKontekst, {
                oppgittKortId: erReise ? null : (o.kortId ?? forslagFor(o)),
                lagret: lagretRad && lagretRad.erReise === erReise ? lagretRad : null,
                ny: {
                  projectId: o.projectId ?? null,
                  byggeplassId: o.byggeplassId ?? null,
                  externalCostObjectId: o.externalCostObjectId ?? null,
                },
              }),
            },
          });
        }
        for (let i = 0; i < input.nyeRader.length; i++) {
          const r = input.nyeRader[i]!;
          const erReise = erReiseFor(r);
          await tx.sheetTimer.create({
            data: {
              ...byggTimerRadData(
                input.sheetId,
                { ...r, projectId: r.projectId ?? null, pauseMin: nyRadPause[i] ?? 0 },
                erReise,
              ),
              kortId: erReise ? null : (r.kortId ?? forslagFor(r)),
            },
          });
        }
        // V20/PK6: hodet = Σ rad etter alle skrivinger (slett + oppdater + ny).
        await synkroniserHodePause(tx, input.sheetId);
        const forsonet = await tx.sheetTimer.findMany({
          where: { sheetId: input.sheetId },
          orderBy: { createdAt: "asc" },
        });
        // Funn 5: linjer på forslaget følger raden som vant (før forslaget slettes).
        const svar = await utforLinjeRelink(tx, input.sheetId, relinkPar, forsonet);
        // Kort-id etter relinken, så koblet maskin følger raden den nå står på (K6).
        await sikreKortId(tx, input.sheetId, {
          kast: true,
          kontekst: kortKontekst,
          // Forslagets id kom fra klienten (syncBatch) → K1-sjekkes som oppgitt.
          oppgitteKortIder: [
            // Reisens id fra klienten brukes ikke (sikreKortId velger jobben, w12) og K1-sjekkes ikke.
            ...[...input.oppdateringer, ...input.nyeRader].flatMap((r) =>
              r.kortId && !erReiseFor(r) ? [r.kortId] : [],
            ),
            ...forslagKort.flatMap((f) => (f.kortId ? [f.kortId] : [])),
          ],
        });
        // V19 (A-5): forslaget er anvendt → slett det i samme tx.
        await tx.sheetTimerForslag.deleteMany({ where: { sheetId: input.sheetId } });
        // V19 (A-5, vakt): forsoningen skal ALDRI etterlate en overlapp. Dette er
        // sluttsettet (alle rad-writes committet i tx-en over) — kjør den delte
        // regelen og kast (ruller tx tilbake) hvis den brøt. Et halvt anvendt valg
        // som gjeninnfører overlappen er verre enn å avvise.
        const sluttKonflikt = finnTidsromKonflikt(
          forsonet.map((r) => ({ fraTid: r.fraTid, tilTid: r.tilTid })),
        );
        if (sluttKonflikt?.type === "overlapp") {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message:
              "Valget etterlater to overlappende tidsrom på dagsseddelen. Velg én side pr. tidsrom.",
          });
        }
        // w9: etter relinken og kort-id, så maskinene vurderes i jobben de står i.
        await krevIngenNyeMaskinBrudd(tx, ctx.prismaMaskin, input.sheetId, maskinFoer);
        return svar;
      });
    }),

  // ----- Tillegg-vedlegg (kvittering) — Funn #2 --------------------------
  // Bilde-/kvittering-vedlegg på en tillegg-rad. Filen lastes opp via REST
  // /upload (lokal disk); denne prosedyren registrerer kun metadata. Eierskap
  // verifiseres via tillegg-radens egen dagsseddel (hentEgenDagsseddel).
  tilfoyTilleggVedlegg: protectedProcedure
    .input(
      z.object({
        // Klient-generert id (= lokal vedleggId) for idempotens + id-konsistens
        // mot mobil-cachen (hindrer duplikater ved pull). Valgfri for kompat.
        id: z.string().uuid().optional(),
        sheetTilleggId: z.string().uuid(),
        fileUrl: z.string(),
        fileName: z.string(),
        mimeType: z.string(),
        fileSize: z.number().int().min(0),
        gpsLat: z.number().nullable().optional(),
        gpsLng: z.number().nullable().optional(),
      }).refine(kvitteringPdfInnenforGrense, KVITTERING_PDF_FOR_STOR),
    )
    .mutation(async ({ ctx, input }) => {
      const rad = await ctx.prismaTimer.sheetTillegg.findUnique({
        where: { id: input.sheetTilleggId },
      });
      if (!rad) throw new TRPCError({ code: "NOT_FOUND" });
      // Firma-grense: brukeren må eie dagsseddelen tillegg-raden ligger på.
      await hentEgenDagsseddel(ctx.prismaTimer, ctx.userId, rad.sheetId, { krevAnsatt: false });
      krevIkkeLaast([rad]); // W-B93: vedlegget er en del av det attestanten godkjente
      const data = {
        sheetTilleggId: input.sheetTilleggId,
        fileUrl: input.fileUrl,
        fileName: input.fileName,
        mimeType: input.mimeType,
        fileSize: input.fileSize,
        gpsLat: input.gpsLat ?? null,
        gpsLng: input.gpsLng ?? null,
      };
      // Idempotent upsert på klient-id (re-sync av samme vedlegg → ingen duplikat).
      // F4-1d: touchSedel så mobil pull ser vedlegget (pull synk-er vedlegg per
      // tillegg-rad). rad.sheetId er sedelen vedlegget hører til.
      if (input.id) {
        const [vedlegg] = await ctx.prismaTimer.$transaction([
          ctx.prismaTimer.sheetTilleggVedlegg.upsert({
            where: { id: input.id },
            create: { id: input.id, ...data },
            update: { fileUrl: input.fileUrl },
          }),
          touchSedel(ctx.prismaTimer, rad.sheetId),
        ]);
        return vedlegg;
      }
      const [vedlegg] = await ctx.prismaTimer.$transaction([
        ctx.prismaTimer.sheetTilleggVedlegg.create({ data }),
        touchSedel(ctx.prismaTimer, rad.sheetId),
      ]);
      return vedlegg;
    }),

  listTilleggVedlegg: protectedProcedure
    .input(z.object({ sheetId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      // Eierskap via egen dagsseddel. Returnerer alle vedlegg for sedlens
      // tillegg-rader (fileUrl = /uploads/...; aldri rå lagrings-nøkler).
      await hentEgenDagsseddel(ctx.prismaTimer, ctx.userId, input.sheetId, { krevAnsatt: false });
      const rader = await ctx.prismaTimer.sheetTillegg.findMany({
        where: { sheetId: input.sheetId },
        select: { id: true },
      });
      if (rader.length === 0) return [];
      const vedlegg = await ctx.prismaTimer.sheetTilleggVedlegg.findMany({
        where: { sheetTilleggId: { in: rader.map((r) => r.id) } },
        orderBy: { createdAt: "asc" },
      });
      // Web viser fra svaret → signer privat-URL-er (målrettet signering).
      return vedlegg.map((v) => ({ ...v, fileUrl: signerHvisPrivat(v.fileUrl) ?? v.fileUrl }));
    }),

  // M1 (S1 Fase 1): record-nøklet sign-query for én timer-kvittering.
  // Sensitive vedlegg bor under /uploads/privat/ og serveres signatur-KUN, så
  // mobil (naken <Image>, ingen cookie) trenger en signert URL for visning etter
  // at den lokale filen er slettet. Authz via samme eierskaps-sjekk som resten;
  // den rå /uploads/privat-URL-en signeres sentralt i tRPC-svaret.
  signerTilleggVedlegg: protectedProcedure
    .input(z.object({ vedleggId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      const vedlegg = await ctx.prismaTimer.sheetTilleggVedlegg.findUnique({
        where: { id: input.vedleggId },
        select: { fileUrl: true, sheetTilleggId: true },
      });
      if (!vedlegg) throw new TRPCError({ code: "NOT_FOUND" });
      const rad = await ctx.prismaTimer.sheetTillegg.findUnique({
        where: { id: vedlegg.sheetTilleggId },
        select: { sheetId: true },
      });
      if (!rad) throw new TRPCError({ code: "NOT_FOUND" });
      // Eierskaps-/firma-authz (kaster FORBIDDEN ellers).
      await hentEgenDagsseddel(ctx.prismaTimer, ctx.userId, rad.sheetId, { krevAnsatt: false });
      // M1: signer på stedet (mobil viser umiddelbart, persisterer ikke denne).
      return { url: signerHvisPrivat(vedlegg.fileUrl) ?? vedlegg.fileUrl };
    }),

  fjernTilleggVedlegg: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      const vedlegg = await ctx.prismaTimer.sheetTilleggVedlegg.findUnique({
        where: { id: input.id },
      });
      if (!vedlegg) throw new TRPCError({ code: "NOT_FOUND" });
      const rad = await ctx.prismaTimer.sheetTillegg.findUnique({
        where: { id: vedlegg.sheetTilleggId },
      });
      if (!rad) throw new TRPCError({ code: "NOT_FOUND" });
      const sheet = await hentEgenDagsseddel(ctx.prismaTimer, ctx.userId, rad.sheetId, { krevAnsatt: false });
      if (!erRedigerbar(sheet.status)) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: `Dagsseddel er låst (status: ${sheet.status})`,
        });
      }
      krevIkkeLaast([rad]); // W-B93
      // F4-1d: rad-write + touchSedel atomisk (sheet = sedelen tillegg-raden ligger på).
      const [slettet] = await ctx.prismaTimer.$transaction([
        ctx.prismaTimer.sheetTilleggVedlegg.delete({
          where: { id: input.id },
        }),
        touchSedel(ctx.prismaTimer, sheet.id),
      ]);
      return slettet;
    }),

  // ----- Tillegg-rader ---------------------------------------------------
  tilfoyTilleggRad: protectedProcedure
    .input(
      z.object({
        sheetId: z.string().uuid(),
        // Leveranse B «Ingen»: prosjekt påkrevd som før, unntatt når `utenProsjekt` er satt — da
        // skal det være tomt. Eldre klient sender alltid prosjekt og aldri flagget.
        projectId: z.string().uuid().nullable().optional(),
        utenProsjekt: z.boolean().optional(),
        tilleggId: z.string().uuid(),
        antall: z.number().min(0),
        kommentar: z.string().nullable().optional(),
        // Prosjektkortet: kortets byggeplass (null = arv) og underprosjekt.
        byggeplassId: z.string().uuid().nullable().optional(),
        externalCostObjectId: z.string().uuid().nullable().optional(),
        // Kort-id (spec § 4.3): valgfri. Uten → regel 3 (eldste kort med samme nøkkel).
        kortId: z.string().uuid().nullable().optional(),
        // Runde 6/11: timeraden (arbeid eller reise) raden står på. Valgfri, unntatt når
        // tilleggstypen krever den og kallet kommer fra dagskortets vindu (`fraDagskort`).
        sheetTimerId: z.string().uuid().nullable().optional(),
        // Vedtak punkt 10: satt av dagskortets vindu på web; da håndheves tilleggstypens krav.
        fraDagskort: z.boolean().optional(),
      }).superRefine((val, zctx) => {
        if (!!val.utenProsjekt === !!val.projectId) {
          zctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: val.utenProsjekt ? "Et tillegg uten prosjekt kan ikke ha prosjekt." : "Prosjekt mangler.",
            path: ["projectId"],
          });
        }
      }),
    )
    .mutation(async ({ ctx, input: inn }) => {
      if (inn.utenProsjekt) {
        const egen = await hentEgenDagsseddel(ctx.prismaTimer, ctx.userId, inn.sheetId);
        return tilfoyTilleggUtenProsjekt(ctx, egen, inn);
      }
      // (c2b): eieren som før, eller attestanten på en sendt dag (`sedelForNyLinje`).
      const { sheet } = await sedelForNyLinje(ctx, inn.sheetId, inn.projectId);
      await krevNyLinjeKortAapen(ctx.prismaTimer, ctx.userId, sheet, [inn.kortId]); // W-B93 runde 28
      let input = { ...inn, sheetId: sheet.id, projectId: inn.projectId as string };
      // Funn 2 (modul-resolver): NYE rader krever aktiv Timer-firmatak. Redigering/
      // fjerning av eksisterende rader gates IKKE — arbeid i gang skal aldri låses.
      await krevTimerAktivert(sheet.organizationId);
      await sjekkAldersgrense(sheet.organizationId, sheet.status, sheet.dato);
      // H3: samme firma-grense på rad-projectId som tilfoyTimerRad.
      await verifiserProsjekterTilhørerFirma([input.projectId], sheet.organizationId);
      // Runde 24 steg 8: arbeideren som fører egne timer — medlem eller internt prosjekt.
      await verifiserArbeiderProsjekter(ctx.userId, sheet.userId, [input.projectId], sheet.organizationId);
      // Retur 1 runde 6: koblet tillegg får timeradens underprosjekt (utledes, avvises ikke).
      input = await medArvetTimeradEco(ctx.prismaTimer, input, input.sheetTimerId);
      // Prosjektkortet: byggeplass og underprosjekt må høre til radens prosjekt.
      await krevByggeplasserIProsjekt([input]);
      await krevEcoerIProsjekt([input], sheet.organizationId);
      await krevTimeradVedFoering(ctx.prismaTimer, input, "Tillegget");
      // Kenneth 2026-12-06 («kost -> ingen timerad -> skal ikke være lov» · «kurs er også en
      // timerad» · «ja»): i dagskort-firma står hvert tillegg på en timerad.
      await krevTimeradForTillegg(sheet.organizationId, input);
      // V2 (vedtak punkt 10): «Prosjekt og timerad» står på timeradens byggeplass, ikke klientens.
      // Timeraden er validert i samme prosjekt over, så byggeplassen hører til prosjektet.
      const arvetBp = await byggeplassForTimeradTillegg(ctx.prismaTimer, input.tilleggId, input.sheetTimerId);
      if (arvetBp !== undefined) input = { ...input, byggeplassId: arvetBp };

      const tillegg = await ctx.prismaTimer.tillegg.findFirst({
        where: { id: input.tilleggId, organizationId: sheet.organizationId },
      });
      if (!tillegg) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Tillegg finnes ikke i firmaets katalog",
        });
      }
      await krevTimeradForTilleggstype(ctx.prismaTimer, {
        organizationId: sheet.organizationId,
        tilleggId: input.tilleggId,
        sheetTimerId: input.sheetTimerId ?? null,
        fraDagskort: input.fraDagskort,
      });

      // Kort-id (spec § 4.3): oppgitt id valideres før skriving (K1–K4); uten → regel 3.
      const kortKontekst = await lastSedelKortKontekst(ctx.prismaTimer, input.sheetId);
      await validerOppgittKortId(ctx.prismaTimer, kortKontekst, input.kortId, {
        projectId: input.projectId,
        byggeplassId: input.byggeplassId ?? null,
        externalCostObjectId: input.externalCostObjectId ?? null,
      });
      // F4-1d: rad-write + touchSedel atomisk.
      const [rad] = await ctx.prismaTimer.$transaction([
        ctx.prismaTimer.sheetTillegg.create({
          data: {
            sheetId: input.sheetId,
            projectId: input.projectId,
            tilleggId: input.tilleggId,
            antall: input.antall,
            kommentar: input.kommentar ?? null,
            byggeplassId: input.byggeplassId ?? null,
            externalCostObjectId: input.externalCostObjectId ?? null,
            kortId: input.kortId ?? null,
            sheetTimerId: input.sheetTimerId ?? null,
          },
        }),
        touchSedel(ctx.prismaTimer, input.sheetId),
      ]);
      const { kortIdFor } = await sikreKortId(ctx.prismaTimer, input.sheetId, { kontekst: kortKontekst });
      await loggLinjeLagtTil(ctx, sheet, input.projectId, "tillegg", rad.id);
      return { ...rad, kortId: kortIdFor.get(rad.id) ?? rad.kortId ?? null };
    }),

  oppdaterTilleggRad: protectedProcedure
    .input(
      z.object({
        id: z.string().uuid(),
        tilleggId: z.string().uuid().optional(),
        antall: z.number().min(0).optional(),
        kommentar: z.string().nullable().optional(),
        // Utelatt = urørt; null = arv/uten underprosjekt.
        byggeplassId: z.string().uuid().nullable().optional(),
        externalCostObjectId: z.string().uuid().nullable().optional(),
        // Runde 6/11: utelatt = urørt; oppgitt valideres; null kobler fra.
        sheetTimerId: z.string().uuid().nullable().optional(),
        // Leveranse B (Kenneth 2026-11-29: «direkte valg, som for reise»): utelatt = urørt;
        // null = «Uten prosjekt». Bare fra dagskortets vindu, og bare for typen «Ingen» eller
        // et tillegg som står uten prosjekt.
        projectId: z.string().uuid().nullable().optional(),
        // Vedtak punkt 10: satt av dagskortets vindu på web; da håndheves tilleggstypens krav.
        fraDagskort: z.boolean().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const rad = await ctx.prismaTimer.sheetTillegg.findUnique({
        where: { id: input.id },
      });
      if (!rad) throw new TRPCError({ code: "NOT_FOUND" });

      const sheet = await hentEgenDagsseddel(ctx.prismaTimer, ctx.userId, rad.sheetId);
      if (!erRedigerbar(sheet.status)) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: `Dagsseddel er låst (status: ${sheet.status})`,
        });
      }
      krevIkkeLaast([rad]); // W-B93
      await sjekkAldersgrense(sheet.organizationId, sheet.status, sheet.dato);

      // Leveranse B: prosjektet raden får (null = uten prosjekt). Byttes det, følger ikke
      // byggeplass, underprosjekt og timerad med fra det gamle prosjektet.
      const nyTypeId = input.tilleggId ?? rad.tilleggId;
      const prosjektEndres = input.projectId !== undefined && input.projectId !== rad.projectId;
      if (prosjektEndres) {
        const type = await ctx.prismaTimer.tillegg.findFirst({
          where: { id: nyTypeId, organizationId: sheet.organizationId },
          select: { prosjektkrav: true },
        });
        if (!input.fraDagskort || !(rad.utenProsjekt || tilleggKanStaaUtenProsjekt(type?.prosjektkrav))) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Prosjektet kan bare byttes i dagskortet, og bare for et tillegg som kan føres uten prosjekt.",
          });
        }
      }
      const nyttProsjekt = input.projectId !== undefined ? input.projectId : rad.projectId;
      const nyUten = nyttProsjekt === null;
      if (nyUten) {
        // Uten prosjekt: ingen byggeplass eller underprosjekt (CHECK). KØ V5: timeraden står bare
        // når den er en reise uten prosjekt (sjekkes under); byttes prosjektet uten ny timerad, ingen.
        input = {
          ...input,
          byggeplassId: null,
          externalCostObjectId: null,
          sheetTimerId: input.sheetTimerId !== undefined ? input.sheetTimerId : prosjektEndres ? null : rad.sheetTimerId,
        };
      } else if (prosjektEndres) {
        input = {
          ...input,
          byggeplassId: input.byggeplassId !== undefined ? input.byggeplassId : null,
          externalCostObjectId: input.externalCostObjectId !== undefined ? input.externalCostObjectId : null,
          sheetTimerId: input.sheetTimerId !== undefined ? input.sheetTimerId : null,
        };
      }
      await krevGyldigTilleggUtenProsjekt(ctx.prismaTimer, sheet.organizationId, nyTypeId, {
        utenProsjekt: nyUten,
        sheetTimerId: nyUten ? input.sheetTimerId : null,
        sheetId: rad.sheetId,
      });
      // Retur 1 runde 6: koblet rad (ny eller lagret kobling) får timeradens underprosjekt.
      if (!nyUten) {
        input = await medArvetTimeradEco(
          ctx.prismaTimer,
          input,
          input.sheetTimerId !== undefined ? input.sheetTimerId : rad.sheetTimerId,
        );
      }
      const radProsjekt = { sheetId: rad.sheetId, projectId: nyttProsjekt as string };

      const data: Prisma.SheetTilleggUpdateInput = {};
      if (prosjektEndres) {
        if (!nyUten) await verifiserProsjekterTilhørerFirma([nyttProsjekt as string], sheet.organizationId);
        // Runde 24 steg 8: arbeideren som fører egne timer — medlem eller internt prosjekt.
        await verifiserArbeiderProsjekter(ctx.userId, sheet.userId, nyUten ? [] : [nyttProsjekt as string], sheet.organizationId);
        data.projectId = nyttProsjekt;
        data.utenProsjekt = nyUten;
      }
      if (input.tilleggId !== undefined) {
        // Post (7) punkt 1: tillegget må tilhøre sedelens firma.
        await krevKatalogIFirma(ctx.prismaTimer, sheet.organizationId, {
          tilleggIder: [input.tilleggId],
        });
        data.tillegg = { connect: { id: input.tilleggId } };
      }
      if (input.antall !== undefined) data.antall = input.antall;
      if (input.kommentar !== undefined) data.kommentar = input.kommentar;
      // Prosjektkortet: valideres mot RADENS prosjekt (leveranse B: det nye, når det byttes).
      if (input.byggeplassId !== undefined) {
        if (!nyUten) await krevByggeplasserIProsjekt([{ byggeplassId: input.byggeplassId, projectId: radProsjekt.projectId }]);
        data.byggeplassId = input.byggeplassId;
      }
      if (input.externalCostObjectId !== undefined) {
        if (!nyUten) {
          await krevEcoerIProsjekt(
            [{ externalCostObjectId: input.externalCostObjectId, projectId: radProsjekt.projectId }],
            sheet.organizationId,
          );
        }
        data.externalCostObjectId = input.externalCostObjectId;
      }
      if (input.sheetTimerId !== undefined) {
        data.sheetTimerId = nyUten
          ? input.sheetTimerId
          : await timeradVedOppdatering(ctx.prismaTimer, radProsjekt, input.sheetTimerId, "Tillegget");
      }
      // Vedtak punkt 10: kravet gjelder raden slik den blir lagret (ny type, ny timerad).
      await krevTimeradForTilleggstype(ctx.prismaTimer, {
        organizationId: sheet.organizationId,
        tilleggId: nyTypeId,
        sheetTimerId: input.sheetTimerId !== undefined ? input.sheetTimerId : rad.sheetTimerId,
        fraDagskort: input.fraDagskort,
      });
      // Kenneth 2026-12-06: et tillegg (med eller uten prosjekt) kobles ikke fra timeraden og bytter
      // ikke prosjekt uten ny timerad i dagskort-firma. Et eldre tillegg uten timerad kan fortsatt rettes.
      await krevTimeradVedTilleggOppdatering(sheet.organizationId, {
        sheetTimerId: input.sheetTimerId !== undefined ? input.sheetTimerId : rad.sheetTimerId,
        varKoblet: rad.sheetTimerId != null,
        prosjektEndres,
      });
      // V2 (vedtak punkt 10): «Prosjekt og timerad» står på timeradens byggeplass, ikke klientens.
      const arvetBp = await byggeplassForTimeradTillegg(
        ctx.prismaTimer,
        nyTypeId,
        input.sheetTimerId !== undefined ? input.sheetTimerId : rad.sheetTimerId,
      );
      if (arvetBp !== undefined) data.byggeplassId = arvetBp;
      const nyByggeplass =
        arvetBp !== undefined ? arvetBp : input.byggeplassId !== undefined ? input.byggeplassId : rad.byggeplassId;

      // Kort-id (spec § 4.3): uendret nøkkel → står; ellers regel 3 (sikreKortId etterpå).
      const kortKontekst = await lastSedelKortKontekst(ctx.prismaTimer, rad.sheetId);
      data.kortId = kortIdForSkriving(kortKontekst, {
        lagret: rad,
        ny: {
          projectId: nyttProsjekt,
          byggeplassId: nyByggeplass,
          externalCostObjectId:
            input.externalCostObjectId !== undefined ? input.externalCostObjectId : rad.externalCostObjectId,
        },
      });
      // F4-1d: rad-write + touchSedel atomisk.
      const [oppdatert] = await ctx.prismaTimer.$transaction([
        ctx.prismaTimer.sheetTillegg.update({
          where: { id: input.id },
          data,
        }),
        touchSedel(ctx.prismaTimer, rad.sheetId),
      ]);
      const { kortIdFor } = await sikreKortId(ctx.prismaTimer, rad.sheetId, { kontekst: kortKontekst });
      return { ...oppdatert, kortId: kortIdFor.get(input.id) ?? oppdatert.kortId ?? null };
    }),

  fjernTilleggRad: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      const rad = await ctx.prismaTimer.sheetTillegg.findUnique({
        where: { id: input.id },
      });
      if (!rad) throw new TRPCError({ code: "NOT_FOUND" });

      const sheet = await hentEgenDagsseddel(ctx.prismaTimer, ctx.userId, rad.sheetId);
      if (!erRedigerbar(sheet.status)) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: `Dagsseddel er låst (status: ${sheet.status})`,
        });
      }
      krevIkkeLaast([rad]); // W-B93

      // F4-1d: rad-write + touchSedel atomisk. SL1: på returnert dag skrives sporet i samme
      // transaksjon.
      // RETUR (Kontrollør 2026-12-07): vedlegget (svak FK) slettes i samme transaksjon, først.
      const [, slettet] = await ctx.prismaTimer.$transaction([
        ctx.prismaTimer.sheetTilleggVedlegg.deleteMany({ where: { sheetTilleggId: input.id } }),
        ctx.prismaTimer.sheetTillegg.delete({ where: { id: input.id } }),
        touchSedel(ctx.prismaTimer, rad.sheetId),
        ...(sheet.status === "returned"
          ? [ctx.prismaTimer.sheetRadHistorikk.createMany({ data: [byggSlettePost("tillegg", rad, ctx.userId, new Date())] })]
          : []),
      ]);
      return slettet;
    }),

  // ----- Utlegg-vedlegg (kvittering) — U3 (2026-08-08) -------------------
  // Speiler tillegg-vedlegg 1:1, men på sheet_utlegg_vedlegg. Eierskap via
  // utlegg-radens egen dagsseddel (hentEgenDagsseddel). Fil lastes opp via REST
  // /upload (privat disk); prosedyren registrerer kun metadata.
  tilfoyUtleggVedlegg: protectedProcedure
    .input(
      z.object({
        id: z.string().uuid().optional(),
        sheetUtleggId: z.string().uuid(),
        fileUrl: z.string(),
        fileName: z.string(),
        mimeType: z.string(),
        fileSize: z.number().int().min(0),
        gpsLat: z.number().nullable().optional(),
        gpsLng: z.number().nullable().optional(),
      }).refine(kvitteringPdfInnenforGrense, KVITTERING_PDF_FOR_STOR),
    )
    .mutation(async ({ ctx, input }) => {
      const rad = await ctx.prismaTimer.sheetUtlegg.findUnique({
        where: { id: input.sheetUtleggId },
      });
      if (!rad) throw new TRPCError({ code: "NOT_FOUND" });
      await hentEgenDagsseddel(ctx.prismaTimer, ctx.userId, rad.sheetId, { krevAnsatt: false });
      const data = {
        sheetUtleggId: input.sheetUtleggId,
        fileUrl: input.fileUrl,
        fileName: input.fileName,
        mimeType: input.mimeType,
        fileSize: input.fileSize,
        gpsLat: input.gpsLat ?? null,
        gpsLng: input.gpsLng ?? null,
      };
      if (input.id) {
        const [vedlegg] = await ctx.prismaTimer.$transaction([
          ctx.prismaTimer.sheetUtleggVedlegg.upsert({
            where: { id: input.id },
            create: { id: input.id, ...data },
            update: { fileUrl: input.fileUrl },
          }),
          touchSedel(ctx.prismaTimer, rad.sheetId),
        ]);
        return vedlegg;
      }
      const [vedlegg] = await ctx.prismaTimer.$transaction([
        ctx.prismaTimer.sheetUtleggVedlegg.create({ data }),
        touchSedel(ctx.prismaTimer, rad.sheetId),
      ]);
      return vedlegg;
    }),

  listUtleggVedlegg: protectedProcedure
    .input(z.object({ sheetId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      await hentEgenDagsseddel(ctx.prismaTimer, ctx.userId, input.sheetId, { krevAnsatt: false });
      const rader = await ctx.prismaTimer.sheetUtlegg.findMany({
        where: { sheetId: input.sheetId },
        select: { id: true },
      });
      if (rader.length === 0) return [];
      const vedlegg = await ctx.prismaTimer.sheetUtleggVedlegg.findMany({
        where: { sheetUtleggId: { in: rader.map((r) => r.id) } },
        orderBy: { createdAt: "asc" },
      });
      return vedlegg.map((v) => ({ ...v, fileUrl: signerHvisPrivat(v.fileUrl) ?? v.fileUrl }));
    }),

  signerUtleggVedlegg: protectedProcedure
    .input(z.object({ vedleggId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      const vedlegg = await ctx.prismaTimer.sheetUtleggVedlegg.findUnique({
        where: { id: input.vedleggId },
        select: { fileUrl: true, sheetUtleggId: true },
      });
      if (!vedlegg) throw new TRPCError({ code: "NOT_FOUND" });
      const rad = await ctx.prismaTimer.sheetUtlegg.findUnique({
        where: { id: vedlegg.sheetUtleggId },
        select: { sheetId: true },
      });
      if (!rad) throw new TRPCError({ code: "NOT_FOUND" });
      await hentEgenDagsseddel(ctx.prismaTimer, ctx.userId, rad.sheetId, { krevAnsatt: false });
      return { url: signerHvisPrivat(vedlegg.fileUrl) ?? vedlegg.fileUrl };
    }),

  fjernUtleggVedlegg: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      const vedlegg = await ctx.prismaTimer.sheetUtleggVedlegg.findUnique({
        where: { id: input.id },
      });
      if (!vedlegg) throw new TRPCError({ code: "NOT_FOUND" });
      const rad = await ctx.prismaTimer.sheetUtlegg.findUnique({
        where: { id: vedlegg.sheetUtleggId },
      });
      if (!rad) throw new TRPCError({ code: "NOT_FOUND" });
      const sheet = await hentEgenDagsseddel(ctx.prismaTimer, ctx.userId, rad.sheetId, { krevAnsatt: false });
      if (!erRedigerbar(sheet.status)) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: `Dagsseddel er låst (status: ${sheet.status})`,
        });
      }
      const [slettet] = await ctx.prismaTimer.$transaction([
        ctx.prismaTimer.sheetUtleggVedlegg.delete({ where: { id: input.id } }),
        touchSedel(ctx.prismaTimer, sheet.id),
      ]);
      return slettet;
    }),

  // ----- Utlegg-rader (U3, ordningsmodell) -------------------------------
  // Ny bærer atskilt fra tillegg: beløp/kvittering per ExpenseCategory, med
  // utledet ordning (overstyring ?? firma-default) STEMPLET på raden ved insert.
  // Stempelet er immutabelt (ordningsbytte = korreksjon, ikke mutasjon) og er
  // integritetsbæreren CHECK-constrainten håndhever beløps-regelen mot.
  tilfoyUtleggRad: protectedProcedure
    .input(
      z.object({
        sheetId: z.string().uuid(),
        // RETUR 4 R9: null = utlegg på en reise uten prosjekt (krever koblet reise uten prosjekt).
        projectId: z.string().uuid().nullable(),
        expenseCategoryId: z.string().uuid(),
        // Nullable: 'fakturert' fører ingen beløp. Server utleder ordning og
        // håndhever beløps-regelen — klienten kan ikke overstyre den.
        belop: z.number().min(0).nullable().optional(),
        kommentar: z.string().nullable().optional(),
        // Prosjektkortet: kortets byggeplass (null = arv) og underprosjekt.
        byggeplassId: z.string().uuid().nullable().optional(),
        externalCostObjectId: z.string().uuid().nullable().optional(),
        // Kort-id (spec § 4.3): valgfri. Uten → regel 3 (eldste kort med samme nøkkel).
        kortId: z.string().uuid().nullable().optional(),
        // Runde 6: timeraden (arbeid eller reise) raden står på. Påkrevd i dagskort-modus.
        sheetTimerId: z.string().uuid().nullable().optional(),
      }),
    )
    .mutation(async ({ ctx, input: inn }) => {
      // (c2b): eieren som før, eller attestanten på en sendt dag (`sedelForNyLinje`).
      const { sheet } = await sedelForNyLinje(ctx, inn.sheetId, inn.projectId);
      await krevNyLinjeKortAapen(ctx.prismaTimer, ctx.userId, sheet, [inn.kortId]); // W-B93 runde 28
      let input = { ...inn, sheetId: sheet.id };
      // Funn 2 (modul-resolver): NYE rader krever aktiv Timer-firmatak. Redigering/
      // fjerning av eksisterende rader gates IKKE — arbeid i gang skal aldri låses.
      await krevTimerAktivert(sheet.organizationId);
      await sjekkAldersgrense(sheet.organizationId, sheet.status, sheet.dato);
      // H3: samme firma-grense på rad-projectId som tilfoyTimerRad — før
      // prosjekt-overstyringen under leses på projectId.
      const projectId = input.projectId;
      if (projectId === null) {
        // RETUR 4 R9: uten prosjekt finnes verken byggeplass, underprosjekt eller prosjektkort.
        krevIngenStedUtenProsjekt(input);
      } else {
        await verifiserProsjekterTilhørerFirma([projectId], sheet.organizationId);
        // Runde 24 steg 8: arbeideren som fører egne timer — medlem eller internt prosjekt.
        await verifiserArbeiderProsjekter(ctx.userId, sheet.userId, [projectId], sheet.organizationId);
        // Retur 1 runde 6: koblet utlegg får timeradens underprosjekt (utledes, avvises ikke).
        input = await medArvetTimeradEco(ctx.prismaTimer, input, input.sheetTimerId);
        // RETUR 6 punkt 7: utlegg på en reise står på reisens byggeplass, ikke klientens.
        const arvetBp = await byggeplassForReiseUtlegg(ctx.prismaTimer, input.sheetTimerId, projectId);
        if (arvetBp !== undefined) input = { ...input, byggeplassId: arvetBp };
        // Prosjektkortet: byggeplass og underprosjekt må høre til radens prosjekt.
        await krevByggeplasserIProsjekt([{ ...input, projectId }]);
        await krevEcoerIProsjekt([{ ...input, projectId }], sheet.organizationId);
      }
      await krevTimeradVedFoering(ctx.prismaTimer, input, "Utlegget");

      const kategori = await ctx.prismaTimer.expenseCategory.findFirst({
        where: { id: input.expenseCategoryId, organizationId: sheet.organizationId },
      });
      if (!kategori) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Utleggskategori finnes ikke i firmaets katalog",
        });
      }

      // Utled ordning: overstyring for DETTE prosjektet ?? firma-default.
      // RETUR 4 R9: uten prosjekt finnes ingen overstyring — firmaets standardordning gjelder.
      const overstyring =
        projectId === null
          ? null
          : await ctx.prismaTimer.prosjektOrdningOverstyring.findFirst({
              where: { prosjektId: projectId, expenseCategoryId: input.expenseCategoryId },
            });
      const firmaDefault: UtleggOrdning = erGyldigOrdning(kategori.ordning)
        ? kategori.ordning
        : "utlegg";
      const prosjektOverstyring: UtleggOrdning | null =
        overstyring && erGyldigOrdning(overstyring.ordning) ? overstyring.ordning : null;
      const ordning = utledOrdning({ firmaDefault, prosjektOverstyring });

      // lonnstillegg-ordning bæres av SheetTillegg (lønnsart), ikke av SheetUtlegg.
      // En ExpenseCategory med lonnstillegg-ordning har ingen lønnsart-kobling i
      // U1-modellen — avvis heller enn å skrive en semantisk feil rad. (Named
      // oppfølger: «bro ExpenseCategory→lønnsart» — se timer.md.)
      if (!baeresAvSheetUtlegg(ordning)) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message:
            "Kategori med ordning «lønnstillegg» føres som lønnstillegg, ikke utlegg. Kontakt firma-administrator.",
        });
      }

      // Beløps-regel (app-speil av CHECK): 'fakturert' → ingen beløp; ellers påkrevd.
      let belop: number | null;
      if (krevesBelop(ordning)) {
        if (input.belop === null || input.belop === undefined || input.belop <= 0) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Beløp er påkrevd for denne ordningen",
          });
        }
        belop = input.belop;
      } else {
        // fakturert: beløp skal alltid være null (håndheves av CHECK).
        belop = null;
      }

      // Kort-id (spec § 4.3): oppgitt id valideres før skriving (K1–K4); uten → regel 3.
      const kortKontekst = await lastSedelKortKontekst(ctx.prismaTimer, input.sheetId);
      await validerOppgittKortId(ctx.prismaTimer, kortKontekst, input.kortId, {
        projectId: input.projectId,
        byggeplassId: input.byggeplassId ?? null,
        externalCostObjectId: input.externalCostObjectId ?? null,
      });
      const [rad] = await ctx.prismaTimer.$transaction([
        ctx.prismaTimer.sheetUtlegg.create({
          data: {
            sheetId: input.sheetId,
            projectId: input.projectId,
            expenseCategoryId: input.expenseCategoryId,
            belop,
            kommentar: input.kommentar ?? null,
            ordningVedFoering: ordning,
            byggeplassId: input.byggeplassId ?? null,
            externalCostObjectId: input.externalCostObjectId ?? null,
            kortId: input.kortId ?? null,
            sheetTimerId: input.sheetTimerId ?? null,
          },
        }),
        touchSedel(ctx.prismaTimer, input.sheetId),
      ]);
      const { kortIdFor } = await sikreKortId(ctx.prismaTimer, input.sheetId, { kontekst: kortKontekst });
      await loggLinjeLagtTil(ctx, sheet, input.projectId, "utlegg", rad.id);
      return { ...rad, kortId: kortIdFor.get(rad.id) ?? rad.kortId ?? null };
    }),

  // Kun beløp (innenfor radens ordning) + kommentar er redigerbart. Kategori og
  // ordningVedFoering er IMMUTABLE — ordningsbytte = ny rad (korreksjon).
  oppdaterUtleggRad: protectedProcedure
    .input(
      z.object({
        id: z.string().uuid(),
        belop: z.number().min(0).nullable().optional(),
        kommentar: z.string().nullable().optional(),
        // Utelatt = urørt; null = arv/uten underprosjekt.
        byggeplassId: z.string().uuid().nullable().optional(),
        externalCostObjectId: z.string().uuid().nullable().optional(),
        // Runde 6: utelatt = urørt; oppgitt valideres; null avvises i dagskort-modus.
        sheetTimerId: z.string().uuid().nullable().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const rad = await ctx.prismaTimer.sheetUtlegg.findUnique({
        where: { id: input.id },
      });
      if (!rad) throw new TRPCError({ code: "NOT_FOUND" });
      // Retur 1 runde 6: koblet rad (ny eller lagret kobling) får timeradens underprosjekt.
      input = await medArvetTimeradEco(
        ctx.prismaTimer,
        input,
        input.sheetTimerId !== undefined ? input.sheetTimerId : rad.sheetTimerId,
      );
      // RETUR 6 punkt 7: koblet til en reise i samme prosjekt → reisens byggeplass.
      const arvetBp = await byggeplassForReiseUtlegg(
        ctx.prismaTimer,
        input.sheetTimerId !== undefined ? input.sheetTimerId : rad.sheetTimerId,
        rad.projectId,
      );
      if (arvetBp !== undefined) input = { ...input, byggeplassId: arvetBp };

      const sheet = await hentEgenDagsseddel(ctx.prismaTimer, ctx.userId, rad.sheetId);
      if (!erRedigerbar(sheet.status)) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: `Dagsseddel er låst (status: ${sheet.status})`,
        });
      }
      await sjekkAldersgrense(sheet.organizationId, sheet.status, sheet.dato);

      const ordning: UtleggOrdning = erGyldigOrdning(rad.ordningVedFoering)
        ? rad.ordningVedFoering
        : "utlegg";

      const data: Prisma.SheetUtleggUpdateInput = {};
      if (input.belop !== undefined) {
        if (krevesBelop(ordning)) {
          if (input.belop === null || input.belop <= 0) {
            throw new TRPCError({
              code: "BAD_REQUEST",
              message: "Beløp er påkrevd for denne ordningen",
            });
          }
          data.belop = input.belop;
        } else if (input.belop !== null) {
          // fakturert kan ikke få et beløp (CHECK ville uansett avvist).
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Denne ordningen fører ingen beløp",
          });
        }
      }
      if (input.kommentar !== undefined) data.kommentar = input.kommentar;
      // Prosjektkortet: valideres mot RADENS prosjekt.
      const radProsjekt = rad.projectId;
      if (radProsjekt === null) {
        // RETUR 4 R9: utlegg uten prosjekt har verken byggeplass eller underprosjekt.
        krevIngenStedUtenProsjekt(input);
      } else {
        if (input.byggeplassId !== undefined) {
          await krevByggeplasserIProsjekt([{ byggeplassId: input.byggeplassId, projectId: radProsjekt }]);
          data.byggeplassId = input.byggeplassId;
        }
        if (input.externalCostObjectId !== undefined) {
          await krevEcoerIProsjekt(
            [{ externalCostObjectId: input.externalCostObjectId, projectId: radProsjekt }],
            sheet.organizationId,
          );
          data.externalCostObjectId = input.externalCostObjectId;
        }
      }
      if (input.sheetTimerId !== undefined) {
        data.sheetTimerId = await timeradVedOppdatering(ctx.prismaTimer, rad, input.sheetTimerId, "Utlegget");
      }

      // Kort-id (spec § 4.3): uendret nøkkel → står; ellers regel 3 (sikreKortId etterpå).
      const kortKontekst = await lastSedelKortKontekst(ctx.prismaTimer, rad.sheetId);
      data.kortId = kortIdForSkriving(kortKontekst, {
        lagret: rad,
        ny: {
          projectId: rad.projectId,
          byggeplassId: input.byggeplassId !== undefined ? input.byggeplassId : rad.byggeplassId,
          externalCostObjectId:
            input.externalCostObjectId !== undefined ? input.externalCostObjectId : rad.externalCostObjectId,
        },
      });
      const [oppdatert] = await ctx.prismaTimer.$transaction([
        ctx.prismaTimer.sheetUtlegg.update({ where: { id: input.id }, data }),
        touchSedel(ctx.prismaTimer, rad.sheetId),
      ]);
      const { kortIdFor } = await sikreKortId(ctx.prismaTimer, rad.sheetId, { kontekst: kortKontekst });
      return { ...oppdatert, kortId: kortIdFor.get(input.id) ?? oppdatert.kortId ?? null };
    }),

  fjernUtleggRad: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      const rad = await ctx.prismaTimer.sheetUtlegg.findUnique({
        where: { id: input.id },
      });
      if (!rad) throw new TRPCError({ code: "NOT_FOUND" });

      const sheet = await hentEgenDagsseddel(ctx.prismaTimer, ctx.userId, rad.sheetId);
      if (!erRedigerbar(sheet.status)) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: `Dagsseddel er låst (status: ${sheet.status})`,
        });
      }

      // SL1: på returnert dag skrives sporet (med innholdet, S2 ja) i samme transaksjon.
      const [slettet] = await ctx.prismaTimer.$transaction([
        ctx.prismaTimer.sheetUtlegg.delete({ where: { id: input.id } }),
        touchSedel(ctx.prismaTimer, rad.sheetId),
        ...(sheet.status === "returned"
          ? [ctx.prismaTimer.sheetRadHistorikk.createMany({ data: [byggSlettePost("utlegg", rad, ctx.userId, new Date())] })]
          : []),
      ]);
      return slettet;
    }),

  // ----- Status-overgang -------------------------------------------------
  // draft → sent. Krever minst én timer-rad. Leder-attestering (sent → returned/accepted)
  // implementeres i Runde 1C.
  send: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      const sheet = await hentEgenDagsseddel(ctx.prismaTimer, ctx.userId, input.id, { krevAnsatt: false });

      if (sheet.status !== "draft" && sheet.status !== "returned") {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: `Kan ikke sende dagsseddel med status «${sheet.status}»`,
        });
      }

      // M1 (B90): samme kontroll og samme statustabell som telefonens synk (`syncBatch`).
      if (!erGyldigDagsseddelOvergang(sheet.status, "sent", "arbeider")) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: `Kan ikke sende dagsseddel med status «${sheet.status}»`,
        });
      }
      await kontrollerSending(ctx.prismaTimer, sheet);

      // Re-send etter returnering (2026-05-27; M1 regel 5): returnerte rader → pending så
      // leder kan attestere på nytt; attesterte beholdes.
      if (sheet.status === "returned") {
        await ctx.prismaTimer.$transaction((tx) => nullstillReturnerte(tx, sheet.id));
      }

      return ctx.prismaTimer.dailySheet.update({
        where: { id: sheet.id },
        data: { status: "sent" },
      });
    }),

  // Recall (UF-4, 2026-06-22): arbeider gjenåpner sin egen SENDTE (ikke godkjente)
  // dagsseddel for etter-registrering (f.eks. glemte maskintimer). sent → draft.
  // Guards: eier-only (hentEgenDagsseddel), KUN status="sent". "accepted" blokkeres
  // med tydelig melding (leder har godkjent → kontakt leder). draft/returned er alt
  // redigerbar → samme guard avviser.
  //
  // Vakt (2026-07-09, Kenneth): har leder attestert minst én rad, BLOKKERES
  // gjenåpning — arbeideren må be leder RETURNERE i stedet (attestertStatus=
  // "returnert" → status "returned", som er redigerbar). Ellers ville arbeideren
  // kastet lederens arbeid stille. Er ingen rad attestert, nullstilles rad-status
  // til pending (defensivt) og sedelen går til draft. Permanent audit-spor hører
  // hjemme i Activity-tabellen (T7-2b3). Leder-køen (status="sent") slipper
  // sedelen automatisk når status endres.
  gjenaapneDagsseddel: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      const sheet = await hentEgenDagsseddel(ctx.prismaTimer, ctx.userId, input.id, { krevAnsatt: false });

      // M4 (2026-07-10): distinkte koder for de tre avvisningene så klienten
      // kan mappe på e.data.code i stedet for delstreng på meldingen. Meldingene
      // er UENDRET (web-onError leser fortsatt e.message.includes("godkjent")).
      // accepted → CONFLICT, annen ikke-sent-status → BAD_REQUEST, attestert
      // rad → PRECONDITION_FAILED (under).
      if (sheet.status !== "sent") {
        if (sheet.status === "accepted") {
          throw new TRPCError({
            code: "CONFLICT",
            message:
              "Dagsseddelen er allerede godkjent av leder — kontakt leder for endring",
          });
        }
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `Kan ikke gjenåpne dagsseddel med status «${sheet.status}»`,
        });
      }
      // M1: samme statustabell som `send` og synken (packages/shared). Vaktene over gir meldingene.
      if (!erGyldigDagsseddelOvergang(sheet.status, "draft", "arbeider")) {
        throw new TRPCError({ code: "BAD_REQUEST", message: `Kan ikke gjenåpne dagsseddel med status «${sheet.status}»` });
      }

      // Attestert-vakt (2026-07-09): har leder attestert minst én rad, kan ikke
      // arbeideren gjenåpne selv — det ville kastet lederens arbeid uten varsel.
      // Han må be leder RETURNERE sedelen (retur-flyten setter attestertStatus=
      // "returnert" + status="returned", som er redigerbar).
      const [attTimer, attTillegg, attMaskin] = await ctx.prismaTimer.$transaction(
        [
          ctx.prismaTimer.sheetTimer.count({
            where: { sheetId: sheet.id, attestertStatus: "attestert" },
          }),
          ctx.prismaTimer.sheetTillegg.count({
            where: { sheetId: sheet.id, attestertStatus: "attestert" },
          }),
          ctx.prismaTimer.sheetMachine.count({
            where: { sheetId: sheet.id, attestertStatus: "attestert" },
          }),
        ],
      );
      if (attTimer + attTillegg + attMaskin > 0) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message:
            "Leder har alt attestert minst én rad — be leder returnere dagsseddelen for endring",
        });
      }

      await ctx.prismaTimer.$transaction([
        ctx.prismaTimer.sheetTimer.updateMany({
          where: { sheetId: sheet.id },
          data: {
            attestertStatus: "pending",
            attestertAvUserId: null,
            attestertVed: null,
          },
        }),
        ctx.prismaTimer.sheetTillegg.updateMany({
          where: { sheetId: sheet.id },
          data: {
            attestertStatus: "pending",
            attestertAvUserId: null,
            attestertVed: null,
          },
        }),
        ctx.prismaTimer.sheetMachine.updateMany({
          where: { sheetId: sheet.id },
          data: {
            attestertStatus: "pending",
            attestertAvUserId: null,
            attestertVed: null,
          },
        }),
      ]);

      return ctx.prismaTimer.dailySheet.update({
        where: { id: sheet.id },
        data: { status: "draft", attestertVed: null, attestertAvUserId: null },
      });
    }),

  // Det «Slett dagsseddel» vil slette, med antall (bekreftelsen på web). `kanSlettes` følger
  // samme vakt som `slett`; `grunn` er meldingen slettingen ville gitt.
  slettOversikt: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      const sheet = await hentEgenDagsseddel(ctx.prismaTimer, ctx.userId, input.id, { krevAnsatt: false });
      const innhold = await tellSedelInnhold(ctx.prismaTimer, sheet.id);
      try {
        await krevSlettbar(ctx.prismaTimer, sheet);
        return { innhold, kanSlettes: true as const, grunn: null };
      } catch (e) {
        if (e instanceof TRPCError) return { innhold, kanSlettes: false as const, grunn: e.message };
        throw e;
      }
    }),

  // Slett egen dagsseddel — bare utkast, med alt som er ført på den (S1, se slettSedelMedAlt).
  // Erstatter Kenneth-vedtak 2026-10-09 (2) (returnert-ikke-attestert kunne slettes):
  // «returnert dag bør kun redigeres» (plan § 8.22, 2026-11-21).
  slett: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      // Eierskap + identitets-robust oppslag (id eller clientUuid) før transaksjonen.
      const sheet = await hentEgenDagsseddel(ctx.prismaTimer, ctx.userId, input.id, { krevAnsatt: false });
      return slettSedelMedAlt(ctx.prismaTimer, sheet.id);
    }),

  // Det «Slett jobben» vil slette i ett kort, med antall (retur O8 tillegg 2). Samme vakt som
  // `slettKort`; `grunn` er meldingen slettingen ville gitt.
  slettKortOversikt: protectedProcedure
    .input(z.object({ id: z.string().uuid(), kortId: z.string().min(1) }))
    .query(async ({ ctx, input }) => {
      const sheet = await hentEgenDagsseddel(ctx.prismaTimer, ctx.userId, input.id, { krevAnsatt: false });
      const kort = await hentKortInnhold(ctx.prismaTimer, sheet.id, input.kortId);
      try {
        krevKortSlettbar(sheet, kort);
        return { innhold: kort.innhold, kanSlettes: true as const, grunn: null };
      } catch (e) {
        if (e instanceof TRPCError) return { innhold: kort.innhold, kanSlettes: false as const, grunn: e.message };
        throw e;
      }
    }),

  // Slett ett feilført jobbkort på egen dagsseddel (retur O8 tillegg 2, se slettKortMedAlt).
  slettKort: protectedProcedure
    .input(z.object({ id: z.string().uuid(), kortId: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      const sheet = await hentEgenDagsseddel(ctx.prismaTimer, ctx.userId, input.id, { krevAnsatt: false });
      // R1 b3: id-ene leses før slettingen, så loggen kan si hva som ble fjernet.
      const foer = sheet.status === "returned" ? await hentKortInnhold(ctx.prismaTimer, sheet.id, input.kortId) : null;
      const svar = await slettKortMedAlt(ctx.prismaTimer, sheet.id, input.kortId, ctx.userId);
      if (foer) {
        await loggSlettingPaaRetur(ctx.userId, sheet, "slett_kort", {
          kortId: input.kortId,
          timer: foer.timer.map((r) => r.id),
          maskin: foer.maskiner.map((r) => r.id),
          tillegg: foer.tillegg.map((r) => r.id),
          utlegg: foer.utlegg.map((r) => r.id),
          varer: foer.varer.map((v) => v.id),
        });
      }
      return svar;
    }),

  // ============================================================================
  //  Firma-attestering (T7-2a) — sedler på tvers av prosjekter
  // ============================================================================
  //
  // Brukes av /dashbord/attestering (w10b): firma-admin ser sedler med minst én rad på et
  // prosjekt firmaet deltar i (ProjectOrganization); prosjektlederen ser sedlene med rader
  // på sine prosjekter (`attesteringsOmfang`). Prosjektets egen liste er fjernet (§ 4.10).

  hentTilAttesteringFirma: protectedProcedure
    .input(
      z.object({
        organizationId: z.string().uuid(),
        // T7-4f-3: dato-range-filter for uke-navigasjon (valgfritt).
        // ISO-dato YYYY-MM-DD (start- og slutt-inklusive). Begge må gis sammen.
        fraOgMed: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        tilOgMed: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        // T7-5e: fane-filter på attestering-listen.
        // "sent" = venter på attestering (default, bakover-kompat).
        // "accepted" = ferdig attestert (read-only-visning).
        // ORDRE 2 STEG 1 (2026-08-20): tar nå ENTEN én status ELLER en liste
        // (multi-status i ett kall — aggregat-visningene trenger sent+accepted
        // for komplett uke). Enkelt-string beholdt → eksisterende web-kallere
        // (fane-filteret) er uendret.
        // R33-R (Kenneth 2026-12-03 «Ja, egen gruppe «Til retting»»): "returned" leses til
        // fanen «Til retting» — ren lesing, samme firma- og prosjektisolering som de andre.
        status: z
          .union([
            z.enum(["sent", "accepted", "returned"]),
            z.array(z.enum(["sent", "accepted", "returned"])).min(1),
          ])
          .optional()
          .default("sent"),
      }),
    )
    .query(async ({ ctx, input }) => {
      // w10b (§ 4.6): firma-admin/sitedoc_admin = alle; prosjektleder = sine prosjekter.
      const omfang = await krevAttesteringsOmfang(ctx.userId, input.organizationId);
      const leder = omfang.type === "prosjekter";

      // Ordre 2026-11-30 (Kenneth «Ja, bestill»): firmaets prosjekter = eier ∪ deltaker
      // (`prosjektTilhørerFirmaWhere`, samme regel som prosjektvelgeren). Kun deltakerraden slapp
      // ut prosjekter firmaet eier uten `ProjectOrganization` — bl.a. «Internt arbeid» og
      // «Verksted/maskinvedlikehold» fra `seedInterneProsjekter`.
      const prosjekter = await ctx.prisma.project.findMany({
        where:
          omfang.type === "prosjekter"
            ? { id: { in: omfang.prosjektIder } }
            : prosjektTilhørerFirmaWhere(input.organizationId),
        select: { id: true, name: true, projectNumber: true, internalProjectNumber: true, externalProjectNumber: true },
      });
      const prosjektIder = prosjekter.map((p) => p.id);
      // Firma-admin uten prosjekter har likevel sedler med bare «uten prosjekt» (fravær, tillegg).
      if (leder && prosjektIder.length === 0) return [];

      // T7-4f-3: dato-range-filter for uke-navigasjon. Bruker DateTime-instanser
      // med UTC for ren grense — DailySheet.dato lagres som timestamp.
      const datoFilter =
        input.fraOgMed && input.tilOgMed
          ? {
              gte: new Date(`${input.fraOgMed}T00:00:00.000Z`),
              lte: new Date(`${input.tilOgMed}T23:59:59.999Z`),
            }
          : undefined;

      // T7-2b1: delvis-attesterte sedler beholder sheet.status="sent" inntil ALLE
      // rader er attestert — eksisterende filter dekker dem. Inkluderer maskiner
      // og rad-status så klient kan vise fremdrift (X av Y attestert).
      // T7-5e: status-input styrer fane — "sent" venter, "accepted" attestert.
      // ORDRE 2 STEG 1: normaliser status til liste (union: én ELLER flere).
      const statuser = Array.isArray(input.status) ? input.status : [input.status];

      const sedler = await ctx.prismaTimer.dailySheet.findMany({
        where: {
          // H1: firmaets egne sedler — en annen arbeidsgivers sedler på samme
          // prosjekt attesteres av det firmaet, ikke her.
          organizationId: input.organizationId,
          status: { in: statuser },
          // Kort-id-spec § 11.4: en sedel med bare fravær uten prosjekt står i firmakøen.
          // w10b: prosjektlederen ser ikke sedler med bare fravær (§ 4.6 punkt 2).
          OR: [
            { timer: { some: { projectId: { in: prosjektIder } } } },
            ...(leder ? [] : [{ timer: { some: { utenProsjekt: true } } }]),
            // V4: tillegg uten prosjekt står i firmakøen som fravær.
            ...(leder ? [] : [{ tillegg: { some: { utenProsjekt: true } } }]),
          ],
          ...(datoFilter ? { dato: datoFilter } : {}),
        },
        include: {
          aktivitet: { select: { id: true, navn: true, kode: true } },
          // Filtrer ut "erstattet"-rader (audit-spor fra rediger-mutasjoner).
          // Uten dette vises gamle rader sammen med erstatningene i listen.
          // ORDRE 2 STEG 1: lonnsart.overtidsnivaa lastes for backstop-avledningen
          // (beregnet vs. valgt overtid) — brukes kun til beregning, rører aldri
          // rad.lonnsartId.
          timer: {
            where: { attestertStatus: { not: "erstattet" } },
            include: {
              lonnsart: {
                select: { overtidsnivaa: true, type: true, fravaerNormtak: true, navn: true },
              },
            },
            orderBy: RAD_REKKEFOLGE,
          },
          tillegg: { where: { attestertStatus: { not: "erstattet" } }, orderBy: { createdAt: "asc" } },
          maskiner: { where: { attestertStatus: { not: "erstattet" } }, orderBy: RAD_REKKEFOLGE },
          // Dagskortet viser «alt registrert den dagen» → utlegg med. `select`
          // (ikke `include`) → KUN beløp + kategorinavn i denne uke-scopede
          // firma-spørringen; henter IKKE kommentar (@db.Text), mvaSats,
          // ordningVedFoering, projectId eller timestamps unødig. Vedlegg er
          // UMULIG å dra med her: SheetUtleggVedlegg er svak FK uten @relation,
          // så Prisma har ingen relasjon å traversere (sterkere enn å «la være»
          // — de kan uansett ikke lekke via denne spørringen). Vedlegg ses i
          // detaljen (private, signeres per URL). SheetUtlegg har ingen
          // attestertStatus (ingen rediger-erstatt-modell) → intet erstattet-filter.
          utlegg: {
            select: {
              id: true,
              // Ordre d2b-3: prosjektet avgjør attesteringsretten til kvitteringen.
              projectId: true,
              belop: true,
              // w10b (S2 A, plan § 8.12): kortet utlegget hører til — for alle omfang (under).
              kortId: true,
              // Tillegg/utlegg på prosjektkortet (spec § 6): kortet raden hører til.
              byggeplassId: true,
              externalCostObjectId: true,
              // Retur 3 runde 6: koblet utlegg flyttes bare til et kort med timerad.
              sheetTimerId: true,
              expenseCategory: { select: { navn: true } },
            },
          },
        },
        orderBy: [{ dato: "asc" }, { createdAt: "asc" }],
      });

      // Berik med ansatt-info (cross-package til kjernen-DB)
      const userIder = Array.from(new Set(sedler.map((s) => s.userId)));

      // T7-4f-1: per-rad project-join — rader kan peke til andre prosjekt-IDer
      // enn firma-eide (cross-project shift). Batch alle unike på tvers av
      // timer/tillegg/maskiner i én findMany.
      const radProjectIder = new Set<string>();
      for (const s of sedler) {
        for (const r of s.timer) if (r.projectId) radProjectIder.add(r.projectId);
        for (const r of s.tillegg) if (r.projectId) radProjectIder.add(r.projectId);
        for (const r of s.maskiner) radProjectIder.add(r.projectId);
        for (const u of s.utlegg) if (u.projectId) radProjectIder.add(u.projectId);
      }

      const [brukere, medlemmer, ekstraProsjekter, orgSetting] = await Promise.all([
        prisma.user.findMany({
          where: { id: { in: userIder } },
          select: { id: true, name: true, email: true },
        }),
        prisma.organizationMember.findMany({
          where: { userId: { in: userIder }, organizationId: input.organizationId },
          // T7-4f-3: avdelingId for avdeling-filter-pill på klient
          select: { userId: true, ansattnummer: true, avdelingId: true },
        }),
        radProjectIder.size > 0
          ? prisma.project.findMany({
              where: { id: { in: Array.from(radProjectIder) } },
              select: { id: true, name: true, projectNumber: true, internalProjectNumber: true, externalProjectNumber: true },
            })
          : Promise.resolve([]),
        prisma.organizationSetting.findUnique({
          where: { organizationId: input.organizationId },
          select: { dagsnorm: true, tillattRedigerVedAttestering: true, tidsrundingMinutter: true },
        }),
      ]);

      const ansattnummerMap = new Map(medlemmer.map((m) => [m.userId, m.ansattnummer]));
      const avdelingIdMap = new Map(medlemmer.map((m) => [m.userId, m.avdelingId]));
      const brukerMap = new Map(
        brukere.map((b) => [
          b.id,
          {
            ...b,
            ansattnummer: ansattnummerMap.get(b.id) ?? null,
            avdelingId: avdelingIdMap.get(b.id) ?? null,
          },
        ]),
      );
      // Slå sammen firma-prosjekter (sedel-hode) + rad-prosjekter (alle unike).
      const prosjektMap = new Map<
        string,
        { id: string; name: string; projectNumber: string | null; internalProjectNumber: string | null }
      >();
      for (const p of prosjekter) prosjektMap.set(p.id, p);
      for (const p of ekstraProsjekter) prosjektMap.set(p.id, p);

      // Fallback til Prisma-default hvis settings-rad ikke finnes for firmaet.
      const dagsnorm = orgSetting ? Number(orgSetting.dagsnorm) : 7.5;
      const redigerTillatt = orgSetting?.tillattRedigerVedAttestering ?? false;
      // w10b (FA13): firmaets tidsrunding følger lista — prosjektlederen kan ikke lese
      // firmaets innstillinger (`hentSetting` krever firma-admin).
      const tidsrundingMinutter = orgSetting?.tidsrundingMinutter ?? null;

      // w10b (§ 4.6 punkt 2, R13): prosjektlederen får navn og nummer bare for prosjekter han
      // har tilgang til (`navnSynlighet`, som prosjektlista hadde). Firma-admin ser alt.
      const synlig = leder
        ? await navnSynlighet(ctx.userId, [input.organizationId], radProjectIder)
        : () => true;
      const prosjektFor = (projectId: string | null | undefined) =>
        projectId && synlig(input.organizationId, projectId) ? (prosjektMap.get(projectId) ?? null) : null;
      const mineProsjektIder = omfang.type === "prosjekter" ? omfang.prosjektIder : null;

      // T.11: avledet (live) sertifikat-flagg for leder-synlighet. Kun sedler
      // med maskin-rader er relevante — batch ett oppslag for deres eiere.
      const maskinUserIder = Array.from(
        new Set(
          sedler.filter((s) => s.maskiner.length > 0).map((s) => s.userId),
        ),
      );
      const maskinforerbevisMap = await harGyldigMaskinforerbevisBatch(
        maskinUserIder,
        input.organizationId,
      );

      // ORDRE 2 STEG 1 — backstop som LESE-avledning: server beregner
      // klassifisering (beregnet vs. valgt overtid) per sedel on-the-fly fra
      // radenes timer + EFFEKTIV dagsnorm (sommertid-bevisst, ikke flat
      // orgSetting.dagsnorm). Rører ALDRI rad.lonnsartId.
      //
      // ORDRE 2 STEG 2 — ukenorm per sedel (D3 per-ansatt-visningens norm-
      // kolonne). Batch effektiv dagsnorm for (a) hver sedels dato og (b) alle
      // fem arbeidsdager i hver representerte uke, så beregnUkenorm får hele
      // uken (overgangsuker/helligdager stemmer også for dager uten sedel).
      const unikeUker = Array.from(new Set(sedler.map((s) => mandagIso(s.dato))));
      const datoBehov = new Set<string>();
      for (const s of sedler) datoBehov.add(s.dato.toISOString().slice(0, 10));
      for (const uke of unikeUker) {
        // H1a: ukens sju dager (man–søn) med dagens norm; ukenormen summerer man–fre.
        for (let i = 0; i < 7; i++) datoBehov.add(leggTilDagerIso(uke, i));
      }
      // `effektivDagsnormMap` = hverdagsnormen (fraværstaket/normtaket, uendret);
      // `dagensNormMap` = dagens norm (normmerket, overtidsgrunnlaget, ukenormen — H1a).
      const effektivDagsnormMap = new Map<string, number>();
      const dagensNormMap = new Map<string, { norm: number; kjent: boolean; dagtype: string }>();
      await Promise.all(
        Array.from(datoBehov).map(async (iso) => {
          const eff = await hentEffektivArbeidstid(
            input.organizationId,
            new Date(`${iso}T00:00:00.000Z`),
          );
          effektivDagsnormMap.set(iso, eff.dagsnorm);
          dagensNormMap.set(iso, dagensNormAv(eff));
        }),
      );
      const ukenormMap = new Map<string, number>();
      for (const uke of unikeUker) {
        ukenormMap.set(
          uke,
          beregnUkenorm(uke, (iso) => dagensNormMap.get(iso)?.norm ?? 0).norm,
        );
      }

      // F1: firma-admin har alltid rett; samme regel som serveren håndhever.
      const fravaerRett = await fravaerRettPrSedel(ctx.userId, sedler);
      const tilleggUtenProsjektRett = await fravaerRettPrSedel(ctx.userId, sedler, "tillegg");
      // D2h: kortene som får «↶ Angre del opp» (serveren regner, klienten viser).
      const delOpp = await delOppKortInfo(ctx, sedler.map((s) => s.id));
      const angreKort = delOpp.angre;
      // (c2b): merket «Lagt til av» — filtreres pr. sedel på linjene som leveres under.
      const lagtTilPrSedel = await hentLagtTil(ctx.prisma, sedler.map((s) => s.id));
      // w7 (B15): egne sedler vises, men kan ikke attesteres/rettes når firmaet sier Nei.
      const egne = await egneSperredeSedler(sedler, ctx.userId);
      const kort = await lastKortBerikelse(ctx, sedler);
      // Ordre d2b-3 (d): kvitteringene i tabellen — firma-admin attesterer alle radene.
      const utleggVedlegg = await utleggVedleggForAttestant(
        ctx.prismaTimer,
        ctx.userId,
        sedler.flatMap((s) => s.utlegg.map((u) => ({ id: u.id, projectId: u.projectId, organizationId: s.organizationId }))),
      );

      // A4 RETUR vilkår 1 (B54 A): prosjektlederen får ukas totaltall, men tall pr. dag
      // bare for datoene der hen ser en sedel (ansatt + uke). Dager på andre prosjekter og
      // dager med bare fravær uten prosjekt står ikke i `dager[]`.
      const synligeDager = new Map<string, Set<string>>();
      if (leder) {
        for (const s of sedler) {
          const nokkel = `${s.userId}:${mandagIso(s.dato)}`;
          const sett = synligeDager.get(nokkel) ?? new Set<string>();
          sett.add(s.dato.toISOString().slice(0, 10));
          synligeDager.set(nokkel, sett);
        }
      }
      const ukeFor = (s: (typeof sedler)[number]): UkeInfo | null => {
        const u = kort.uke.get(s.id) ?? null;
        if (!u || !leder) return u;
        const sett = synligeDager.get(`${s.userId}:${mandagIso(s.dato)}`) ?? new Set<string>();
        return { ...u, regnestykke: { ...u.regnestykke, dager: u.regnestykke.dager.filter((d) => sett.has(d.dato)) } };
      };

      const attestantNavn = await hentAttestantNavn(
        prisma,
        sedler.flatMap((s) => [...s.timer, ...s.tillegg, ...s.maskiner]),
      );
      const mottakerPrSedel = await utenProsjektMottakerPrSedel(sedler);
      return sedler.map((s) => {
        // Første rad MED prosjekt (fravær uten prosjekt bærer ikke sedelens prosjekt).
        const projectId = s.timer.find((r) => r.projectId)?.projectId ?? null;
        const isoDato = s.dato.toISOString().slice(0, 10);
        const dagens = dagensNormMap.get(isoDato);
        const overtidsgrunnlag: Overtidsgrunnlag = beregnOvertidsgrunnlag(
          s.timer.map((r) => ({
            timer: Number(r.timer),
            overtidsnivaa: r.lonnsart?.overtidsnivaa ?? null,
            // V1: reise holdes utenfor overtidsgrunnlaget.
            erReise: r.erReise,
            // F-F1: fravær holdes utenfor arbeidstimer og overtid.
            erFravaer: erFravaerArt(r.lonnsart),
          })),
          dagens?.norm ?? 0,
          { normKjent: dagens?.kjent ?? false },
        );
        // B10 (§ 11.10.4): taket pr. dato — attestanten ser bruddet, attester sperres.
        const normtak = vurderSedelNormtak(
          s.timer.map((r) => ({ timer: Number(r.timer), erReise: r.erReise, lonnsart: r.lonnsart })),
          effektivDagsnormMap.get(isoDato) ?? 0,
        );
        const ukenorm = ukenormMap.get(mandagIso(s.dato)) ?? 0;
        // K3: hvem attesterte / hvem raden går til (statusikonet).
        const mottaker = mottakerPrSedel.get(s.id);
        const timerMedProsjekt = s.timer.map((r) => ({
          ...berikRad(kort, r, synlig(s.organizationId, r.projectId)),
          project: prosjektFor(r.projectId),
          ...attestantFelt(r, attestantNavn, ctx.userId, mottaker?.timer),
        }));
        const tilleggMedProsjekt = s.tillegg.map((r) => ({
          ...berikRad(kort, r, synlig(s.organizationId, r.projectId)),
          project: prosjektFor(r.projectId),
          ...attestantFelt(r, attestantNavn, ctx.userId, mottaker?.tillegg),
        }));
        const maskinerMedProsjekt = s.maskiner.map((r) => ({
          ...berikMaskinRad(kort, r, s.timer, synlig(s.organizationId, r.projectId)),
          project: prosjektFor(r.projectId),
          ...attestantFelt(r, attestantNavn, ctx.userId),
        }));
        return {
          ...s,
          // Ordre d2b-3 (d): kvitteringene pr. utlegg.
          // w10b (S2 A, Kenneth, plan § 8.12): kort-id og prosjekt (med navneskjul) på utlegget
          // for alle omfang — utlegget står i jobbens kort også for firma-admin (kort-id-spec § 6).
          utlegg: s.utlegg.map((u) => ({
            ...u,
            project: prosjektFor(u.projectId),
            vedlegg: utleggVedlegg.get(u.id) ?? [],
          })),
          // Ordre d2a: varer pr. sedel og radene ukeavviket peker på.
          varer: kort.varer.get(s.id) ?? [],
          ukeAvvikRadIder: kort.ukeAvvik.get(s.id) ?? [],
          // A4 (B50 A, B54 A): ukas regnestykke for ukelinja — ukas totaltall, også for
          // prosjektlederen; dagstallene bare for dager hen ser (vilkår 1).
          uke: ukeFor(s),
          fravaerKanAttesteres: fravaerRett.get(s.id) ?? false,
          // RETUR 6 punkt 3: retten for «Ingen»-tillegget (egen ✓ i gruppen «Uten prosjekt»).
          tilleggUtenProsjektKanAttesteres: tilleggUtenProsjektRett.get(s.id) ?? false,
          utenProsjektAttesteresAv: utenProsjektAttesteresAv(s.timer, fravaerRett.get(s.id) ?? false),
          angreDelOppKort: angreKort.get(s.id) ?? [],
          delOppPar: delOpp.par.get(s.id) ?? [],
          deltLinjer: deltLinjerUt(delOpp.delt.get(s.id) ?? []),
          lagtTil: lagtTilFor(lagtTilPrSedel.get(s.id), [s.timer, s.tillegg, s.maskiner, s.utlegg, kort.varer.get(s.id) ?? []]),
          // w7 (B15): sedelen er den innloggedes egen og firmaet sier Nei — PC/telefon skjuler knappene.
          egneTimer: egne.has(s.id),
          // B118 leveranse 2 (to trinn): sendt, alle linjer attestert — venter på lønnsansvarlig.
          klarForLonn: erKlarForLonnSedel(s),
          timer: timerMedProsjekt,
          tillegg: tilleggMedProsjekt,
          maskiner: maskinerMedProsjekt,
          ansatt: brukerMap.get(s.userId) ?? null,
          prosjekt: prosjektFor(projectId),
          totaltimer: s.timer.reduce((acc, t) => acc + Number(t.timer), 0),
          // C4 (V1): del totalen i arbeid vs. reise — attestanten ser reise som
          // en egen størrelse, aldri blandet inn i overtidsgrunnlaget. Tallene
          // kommer fra samme beregning som overtidsgrunnlaget (reise ekskludert).
          arbeidstimer: overtidsgrunnlag.arbeidstimer,
          reisetimer: overtidsgrunnlag.reisetimer,
          antallRader: s.timer.length + s.tillegg.length,
          tilleggHarKrav: s.tillegg.length > 0,
          // B6 v3 (H22): sedelens norm fra servicen pr. dato (sommertid +
          // normKilde), ikke den flate kolonnen. Flat `dagsnorm` er kun fallback.
          dagsnorm: effektivDagsnormMap.get(isoDato) ?? dagsnorm,
          // H1a: normmerket måles mot dagens norm; merket «Helg»/«Helligdag» leser dagtypen.
          // null = ukjent (eldre svar uten feltet) → klienten faller tilbake til `dagsnorm`.
          dagensNorm: dagens?.kjent ? dagens.norm : null,
          dagtype: dagens?.dagtype ?? "hverdag",
          redigerTillatt,
          // w10b: firmaets tidsrunding og prosjektene brukeren attesterer (null = alle).
          tidsrundingMinutter,
          mineProsjektIder,
          // ORDRE 2 STEG 1: beregnet vs. valgt overtid (dag-nivå) — attestanten
          // ser avvik, systemet retter aldri lonnsartId. Uke-nivå-varselet (D2)
          // bygges i STEG 3 oppå denne.
          overtidsgrunnlag,
          // ORDRE 2 STEG 2: ukenorm for sedelens uke (D3 per-ansatt norm-kolonne).
          ukenorm,
          // B10: bruddlinja (null = intet brudd). Attester sperres når den finnes.
          fravaerNormtakBrudd: normtak.brudd,
          // T.11: true når sedel har maskinarbeid og eier mangler gyldig bevis.
          manglerMaskinforerbevis:
            s.maskiner.length > 0 && !maskinforerbevisMap.get(s.userId),
        };
      });
    }),

  // Sidebar-gating for firma-attesterings-fanen.
  // w10b (B3): `kanAttestere` beholder betydningen (firma-admin/sitedoc_admin) — telefonen og
  // eldre apper leser bare den. `omfang` + `prosjektIder` styrer web-attesteringen.
  kanAttestereFirma: protectedProcedure
    .input(z.object({ organizationId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      const omfang = await attesteringsOmfang(ctx.userId, input.organizationId);
      if (omfang.type === "alle") {
        return { kanAttestere: true, omfang: "alle" as const, prosjektIder: [] as string[] };
      }
      return {
        kanAttestere: false,
        omfang: omfang.prosjektIder.length > 0 ? ("prosjekter" as const) : ("ingen" as const),
        prosjektIder: omfang.prosjektIder,
      };
    }),

  // w10b (B5, B6): firmaene der brukeren kan attestere, for menyen, søket og firmavalget på
  // attesteringssiden. Bare firma brukeren er ansatt i (sitedoc_admin velger firma i toppbaren).
  mineAttesteringsFirmaer: protectedProcedure.query(async ({ ctx }) => {
    const ansettelser = await prisma.organizationMember.findMany({
      where: { userId: ctx.userId },
      select: { organizationId: true },
    });
    const orgIder = Array.from(new Set(ansettelser.map((a) => a.organizationId)));
    const omfang = await Promise.all(
      orgIder.map(async (id) => [id, await attesteringsOmfang(ctx.userId, id)] as const),
    );
    const medOmfang = omfang.filter(([, o]) => o.type === "alle" || o.prosjektIder.length > 0);
    if (medOmfang.length === 0) return [];
    const [orgs, moduler] = await Promise.all([
      prisma.organization.findMany({
        where: { id: { in: medOmfang.map(([id]) => id) } },
        select: { id: true, name: true },
      }),
      prisma.organizationModule.findMany({
        where: { organizationId: { in: medOmfang.map(([id]) => id) }, moduleSlug: "timer", status: "aktiv" },
        select: { organizationId: true },
      }),
    ]);
    const navn = new Map(orgs.map((o) => [o.id, o.name]));
    const medTimer = new Set(moduler.map((m) => m.organizationId));
    return medOmfang
      .map(([id, o]) => ({
        id,
        navn: navn.get(id) ?? "",
        omfang: o.type === "alle" ? ("alle" as const) : ("prosjekter" as const),
        harTimerModul: medTimer.has(id),
      }))
      .sort((a, b) => a.navn.localeCompare(b.navn, "nb"));
  }),

  // SL2 (plan § 4.18 del B og D; vedtak-timer-web § Slettet og korrigert punkt 1–3): siden
  // «Slettet og korrigert», bare lesing. `egne: false` = attestanten: omfanget og navneskjulet fra
  // attesteringen (`attesteringsOmfang`, `navnSynlighet`), firmaets sedler uansett status (også
  // returnerte dager som ikke er sendt på nytt, og dager der alt er slettet — SV8).
  // `egne: true` = arbeideren i Mine timer: bare egne dager, alltid `ctx.userId` (B78, L1).
  // `antallSlettet` pr. dag er tallet i merket «N slettet» i Attestering (B76, L2).
  slettetOgKorrigert: protectedProcedure
    .input(
      z
        .object({
          organizationId: z.string().uuid().optional(),
          fraOgMed: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
          tilOgMed: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
          egne: z.boolean().default(false),
        })
        .refine((v) => v.fraOgMed <= v.tilOgMed, { message: "fraOgMed etter tilOgMed" })
        .refine(
          (v) => (Date.parse(`${v.tilOgMed}T00:00:00Z`) - Date.parse(`${v.fraOgMed}T00:00:00Z`)) / 86_400_000 <= 93,
          { message: "Perioden kan være høyst 93 dager" },
        ),
    )
    .query(async ({ ctx, input }) => {
      const fra = new Date(`${input.fraOgMed}T00:00:00.000Z`);
      const til = new Date(`${input.tilOgMed}T23:59:59.999Z`);
      const klienter = { prisma: ctx.prisma, prismaTimer: ctx.prismaTimer, prismaMaskin: ctx.prismaMaskin, prismaVarelager: ctx.prismaVarelager };
      if (input.egne) {
        // Arbeideren: valgt firma som Mine timer (`list`), bare egne sedler — aldri en annens.
        const orgId = await resolverOrgFraInput(ctx.userId, input.organizationId);
        const sedler = await hentSkSedler(ctx, { organizationId: orgId, fra, til, userId: ctx.userId });
        return lesSlettetOgKorrigert(klienter, sedler, { organizationId: orgId, iOmfang: () => true, synlig: () => true });
      }
      if (!input.organizationId) throw new TRPCError({ code: "BAD_REQUEST", message: "organizationId mangler" });
      const orgId = input.organizationId;
      const omfang = await krevAttesteringsOmfang(ctx.userId, orgId);
      const sedler = await hentSkSedler(ctx, { organizationId: orgId, fra, til });
      if (omfang.type === "alle") {
        return lesSlettetOgKorrigert(klienter, sedler, { organizationId: orgId, iOmfang: () => true, synlig: () => true });
      }
      // Prosjektlederen: bare linjer på prosjektene hen kan attestere (ikke fravær uten prosjekt),
      // og prosjektnavn i «før → etter» bare der hen har tilgang (`navnSynlighet`, R13).
      const mine = new Set(omfang.prosjektIder);
      const prosjektIder = new Set<string>(mine);
      for (const s of sedler) for (const r of [...s.timer, ...s.tillegg, ...s.maskiner]) if (typeof r.projectId === "string") prosjektIder.add(r.projectId);
      const synlig = await navnSynlighet(ctx.userId, [orgId], prosjektIder);
      return lesSlettetOgKorrigert(klienter, sedler, {
        organizationId: orgId,
        iOmfang: (projectId) => projectId !== null && mine.has(projectId),
        synlig: (projectId) => synlig(orgId, projectId),
      });
    }),

  // Hent én dagsseddel som prosjektleder (for attestering-detaljside).
  // Skiller seg fra hentMedId ved at den autoriserer på krevAttesteringsrett
  // (attesteringsrett i sedelens firma, H1) i stedet for eierskap. Beriker med ansatt-info fra kjernen.
  hentForAttestering: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      const sheet = await ctx.prismaTimer.dailySheet.findUnique({
        where: { id: input.id },
      });
      if (!sheet) throw new TRPCError({ code: "NOT_FOUND" });

      // T.1 (2026-05-11): Hent rader først for å få projectId (per rad-nivå).
      // Bruker første rad som proxy for autorisering (PR 2A — full per-rad-auth
      // kommer i senere PR per T.3).
      const [timer, tillegg, maskiner, forslag] = await Promise.all([
        // Filtrer ut "erstattet"-rader (audit-spor fra rediger-mutasjoner).
        ctx.prismaTimer.sheetTimer.findMany({
          where: { sheetId: sheet.id, attestertStatus: { not: "erstattet" } },
          orderBy: RAD_REKKEFOLGE,
        }),
        ctx.prismaTimer.sheetTillegg.findMany({
          where: { sheetId: sheet.id, attestertStatus: { not: "erstattet" } },
          orderBy: { createdAt: "asc" },
        }),
        ctx.prismaTimer.sheetMachine.findMany({
          where: { sheetId: sheet.id, attestertStatus: { not: "erstattet" } },
          orderBy: RAD_REKKEFOLGE,
        }),
        // V19 (A-7, C-2): forslaget LESES av attestanten — vist side om side med
        // radene, men ALDRI valgt eller attestert (V19.5). Attester-knappen er
        // blokkert av konfliktVentendeSiden (fra ...sheet). Andre av KUN to
        // forslags-lesere (M15).
        ctx.prismaTimer.sheetTimerForslag.findMany({
          where: { sheetId: sheet.id },
          orderBy: { mottattAt: "asc" },
        }),
      ]);
      // Kort-id-spec § 11.4: første rad MED prosjekt; en sedel med bare fravær uten
      // prosjekt autoriseres på fraværsregelen (F1) i stedet for å velte.
      const projectId =
        timer.find((r) => r.projectId)?.projectId ??
        maskiner[0]?.projectId ??
        tillegg.find((r) => r.projectId)?.projectId ??
        null;
      const harFravaerUtenProsjekt = timer.some((r) => r.projectId === null);
      // V4: en sedel med bare tillegg uten prosjekt autoriseres på tilleggsregelen.
      const harTilleggUtenProsjekt = tillegg.some((r) => r.projectId === null);
      if (!projectId && !harFravaerUtenProsjekt && !harTilleggUtenProsjekt) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "Dagsseddel har ingen rader — kan ikke autorisere",
        });
      }
      // H1: attesteringsrett i sedelens firma (firma-admin der, eller ansatt der
      // med prosjektleder-rett). Dekker også firma-admin-detalj-siden (T7-2b1).
      // Sedel med bare fravær → F1-regelen (bare firma-admin).
      const fravaerRett = await fravaerRettPrSedel(ctx.userId, [
        { id: sheet.id, organizationId: sheet.organizationId, timer },
      ]);
      if (projectId) {
        await krevAttesteringsrett(ctx.userId, [{ organizationId: sheet.organizationId, projectId }]);
      } else if (!harFravaerUtenProsjekt) {
        await krevAttesteringsrett(ctx.userId, [
          { organizationId: sheet.organizationId, projectId: null, prosjekterPaaSedel: [], tilleggUtenProsjekt: true },
        ]);
      } else if (!fravaerRett.get(sheet.id)) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: utenProsjektAttesteringsFeil(utenProsjektArtForRader(timer)),
        });
      }

      // T7-2d (2026-05-16): Per-rad prosjekt-join. SheetTimer/Tillegg/Machine
      // har "svak FK" til Project (A.20 — ingen Prisma @relation pga cross-package).
      // Vi bygger app-layer-join: hent alle unike projectIds, lookup i én query,
      // legg på rad som rad.project = { id, name, projectNumber }.
      const alleProjectIds = Array.from(
        new Set([
          ...timer.flatMap((r) => (r.projectId ? [r.projectId] : [])),
          ...tillegg.flatMap((r) => (r.projectId ? [r.projectId] : [])),
          ...maskiner.map((r) => r.projectId),
        ]),
      );

      const [aktivitet, prosjekt, prosjekterPerRad, brukerData, ansattMedlem, orgSetting] =
        await Promise.all([
          sheet.aktivitetId
            ? ctx.prismaTimer.aktivitet.findUnique({
                where: { id: sheet.aktivitetId },
              })
            : Promise.resolve(null),
          projectId
            ? ctx.prisma.project.findUnique({
                where: { id: projectId },
                select: { id: true, name: true, projectNumber: true, internalProjectNumber: true, externalProjectNumber: true },
              })
            : Promise.resolve(null),
          // T7-2d: per-rad prosjekt-lookup
          alleProjectIds.length > 0
            ? ctx.prisma.project.findMany({
                where: { id: { in: alleProjectIds } },
                select: { id: true, name: true, projectNumber: true, internalProjectNumber: true, externalProjectNumber: true },
              })
            : Promise.resolve([]),
          prisma.user.findUnique({
            where: { id: sheet.userId },
            select: { id: true, name: true, email: true },
          }),
          prisma.organizationMember.findUnique({
            where: {
              userId_organizationId: {
                userId: sheet.userId,
                organizationId: sheet.organizationId,
              },
            },
            select: { ansattnummer: true },
          }),
          // T7-2b2: hent firmaets flagg for å gate Rediger-knapp i UI.
          // Slice 4b-2: + arbeidstidVarselTimer for arbeidstids-varsel-badge.
          prisma.organizationSetting.findUnique({
            where: { organizationId: sheet.organizationId },
            select: {
              tillattRedigerVedAttestering: true,
              arbeidstidVarselTimer: true,
            },
          }),
        ]);

      // Ordre d2a: utleggene i detaljen (samme felt som firmalista + kort og beskrivelse).
      const utlegg = await ctx.prismaTimer.sheetUtlegg.findMany({
        where: { sheetId: sheet.id },
        select: {
          id: true,
          projectId: true,
          belop: true,
          kommentar: true,
          kortId: true,
          byggeplassId: true,
          externalCostObjectId: true,
          expenseCategory: { select: { navn: true } },
        },
        orderBy: { createdAt: "asc" },
      });

      // Ordre d2a: kort-berikelsen. Ferdig attestert sedel peker ukeavviket ut
      // fra det frosne grunnlaget (samme kilde som banneret under).
      // A4: snapshots fra A4 og senere har ukeregnestykket; eldre bare grunnlaget.
      const snap = sheet.status === "accepted" ? timer.find((r) => r.attestertSnapshot)?.attestertSnapshot : null;
      const frosset: FrossetUke | null = snap
        ? { grunnlag: lesOvertidsgrunnlagFraSnapshot(snap), uke: lesFrossetUkeFraSnapshot(snap) }
        : null;
      const kortBerikelse = await lastKortBerikelse(
        ctx,
        [{ ...sheet, timer, tillegg, maskiner }],
        () => frosset,
      );

      // T7-2d: bygg map og berik radene. Ordre d2b-3: navn på prosjekt, underprosjekt og
      // byggeplass bare der brukeren har tilgang (navnSynlighet); ellers `project: null` og
      // navnefeltene null — klienten viser «Annet prosjekt». Id-ene står.
      const synlig = await navnSynlighet(ctx.userId, [sheet.organizationId], [
        ...alleProjectIds,
        ...utlegg.flatMap((u) => (u.projectId ? [u.projectId] : [])),
      ]);
      const navnSynlig = (pid: string | null) => synlig(sheet.organizationId, pid);
      const prosjektMap = new Map(prosjekterPerRad.map((p) => [p.id, p]));
      const utleggProsjektIder = utlegg.flatMap((u) => (u.projectId && !prosjektMap.has(u.projectId) ? [u.projectId] : []));
      const utleggProsjektMap = new Map(
        (utleggProsjektIder.length > 0
          ? await ctx.prisma.project.findMany({
              where: { id: { in: utleggProsjektIder } },
              select: { id: true, name: true, projectNumber: true, internalProjectNumber: true, externalProjectNumber: true },
            })
          : []
        ).map((p) => [p.id, p]),
      );
      const prosjektFor = (pid: string | null) =>
        pid && navnSynlig(pid) ? (prosjektMap.get(pid) ?? utleggProsjektMap.get(pid) ?? null) : null;
      // K3: hvem attesterte / hvem raden går til (statusikonet).
      const attestantNavn = await hentAttestantNavn(prisma, [...timer, ...tillegg, ...maskiner]);
      const mottaker = (await utenProsjektMottakerPrSedel([{ id: sheet.id, organizationId: sheet.organizationId, timer }])).get(sheet.id);
      const timerMedProsjekt = timer.map((r) => ({
        ...berikRad(kortBerikelse, r, navnSynlig(r.projectId)),
        project: prosjektFor(r.projectId),
        ...attestantFelt(r, attestantNavn, ctx.userId, mottaker?.timer),
      }));
      const tilleggMedProsjekt = tillegg.map((r) => ({
        ...berikRad(kortBerikelse, r, navnSynlig(r.projectId)),
        project: prosjektFor(r.projectId),
        ...attestantFelt(r, attestantNavn, ctx.userId, mottaker?.tillegg),
      }));
      const maskinerMedProsjekt = maskiner.map((r) => ({
        ...berikMaskinRad(kortBerikelse, r, timer, navnSynlig(r.projectId)),
        project: prosjektFor(r.projectId),
        ...attestantFelt(r, attestantNavn, ctx.userId),
      }));
      // Ordre d2b-3 (d): kvitteringene, bare på rader brukeren kan attestere.
      const utleggVedlegg = await utleggVedleggForAttestant(
        ctx.prismaTimer,
        ctx.userId,
        utlegg.map((u) => ({ id: u.id, projectId: u.projectId, organizationId: sheet.organizationId })),
      );
      // Ordre d2b-3 (c): dagsnormen fra firmaets innstillinger — samme kilde som listene
      // (`hentEffektivArbeidstid` pr. dato i `hentTilAttesteringFirma`).
      const effDag = await hentEffektivArbeidstid(sheet.organizationId, sheet.dato);
      const { dagsnorm } = effDag;
      // H1a: normmerket mot dagens norm, merket «Helg»/«Helligdag» fra dagtypen.
      const dagensDag = dagensNormAv(effDag);

      const ansatt = brukerData
        ? { ...brukerData, ansattnummer: ansattMedlem?.ansattnummer ?? null }
        : null;
      const redigerTillatt = orgSetting?.tillattRedigerVedAttestering ?? false;

      // T.11: live sertifikat-status for seddel-eier (kun relevant ved
      // maskin-rader). Flagg for leder-synlighet — aldri blokkerende.
      const manglerMaskinforerbevis =
        maskiner.length > 0 &&
        !(await harGyldigMaskinforerbevis(sheet.userId, sheet.organizationId));

      const ukeRa = kortBerikelse.uke.get(sheet.id) ?? null;
      // B118 leveranse 2: «lonnsansvarlig» = omfang «alle» — telefonen viser «Attester dagen» på
      // en «Klar for lønn»-dag bare for lønnsansvarlig (serveren avgjør likevel i `attesterDager`).
      const omfangDetalj = await attesteringsOmfang(ctx.userId, sheet.organizationId);
      const lonnsansvarlig = omfangDetalj.type === "alle";
      const detaljOmfang = ukeRa ? omfangDetalj : null;
      const sedelIso = sheet.dato.toISOString().slice(0, 10);
      const ukeDetalj: UkeInfo | null =
        ukeRa && detaljOmfang?.type !== "alle"
          ? { ...ukeRa, regnestykke: { ...ukeRa.regnestykke, dager: ukeRa.regnestykke.dager.filter((d) => d.dato === sedelIso) } }
          : ukeRa;

      // ORDRE 2 STEG 3 ledd 2 (D2): uke-overtidsgrunnlag for detalj-banneret.
      // Kilde-regel (uendret fra STEG 1): attestert sedel leser FROSSET snapshot
      // (tallene som gjaldt ved attestering, ikke live omregning); uattestert
      // beregnes live så banneret speiler nåtilstand. Fallback til live når en
      // gammel snapshot mangler grunnlaget (attestert før STEG 1 fantes).
      let ukeOvertidsgrunnlag: Overtidsgrunnlag | null = null;
      if (sheet.status === "accepted") {
        const snap = timer.find((r) => r.attestertSnapshot)?.attestertSnapshot;
        ukeOvertidsgrunnlag = lesOvertidsgrunnlagFraSnapshot(snap);
      }
      if (!ukeOvertidsgrunnlag && sheet.organizationId) {
        ukeOvertidsgrunnlag = await byggUkeOvertidsgrunnlag(
          ctx.prismaTimer,
          sheet.organizationId,
          sheet.userId,
          sheet.dato,
        );
      }

      // B10 (§ 11.10.4): bruddlinja for detalj-banneret. Bare oppslag når sedelen
      // har fravær (ingen ekstra spørring for vanlige arbeidsdager).
      let fravaerNormtakBrudd: NormtakBrudd | null = null;
      if (timer.some((r) => r.lonnsartId) && sheet.status !== "accepted") {
        const rader = await lastNormtakRader(ctx.prismaTimer, sheet.id, sheet.organizationId);
        if (rader.some((r) => harNormtak(r.lonnsart))) {
          const { dagsnorm } = await hentEffektivArbeidstid(sheet.organizationId, sheet.dato);
          fravaerNormtakBrudd = vurderSedelNormtak(rader, dagsnorm).brudd;
        }
      }

      return {
        ...sheet,
        aktivitet,
        timer: timerMedProsjekt,
        tillegg: tilleggMedProsjekt,
        maskiner: maskinerMedProsjekt,
        // Ordre d2a: varer, utlegg og radene ukeavviket peker på.
        varer: kortBerikelse.varer.get(sheet.id) ?? [],
        // Ordre d2b-3: + prosjekt pr. utlegg (samme synlighet) og kvitteringene.
        utlegg: utlegg.map((u) => ({
          ...u,
          project: prosjektFor(u.projectId),
          vedlegg: utleggVedlegg.get(u.id) ?? [],
        })),
        ukeAvvikRadIder: kortBerikelse.ukeAvvik.get(sheet.id) ?? [],
        // A4 RETUR vilkår 4: banneret leser ukas regnestykke (frosset når uka var komplett ved
        // attestering, ellers live). Prosjektlederen får dagstall bare for denne dagen (B54 A).
        uke: ukeDetalj,
        prosjekt: prosjekt && navnSynlig(prosjekt.id) ? prosjekt : null,
        // Ordre d2b-3 (c): effektiv dagsnorm for datoen; 0 = ukjent (klienten viser ingen norm).
        dagsnorm,
        // H1a: dagens norm (null = ukjent → klienten bruker `dagsnorm`) og dagtypen.
        dagensNorm: dagensDag.kjent ? dagensDag.norm : null,
        dagtype: dagensDag.dagtype,
        tilleggHarKrav: tillegg.length > 0,
        ansatt,
        redigerTillatt,
        lonnsansvarlig,
        // Slice 4b-2: terskel for arbeidstids-varsel-badge i attestering.
        arbeidstidVarselTimer: orgSetting?.arbeidstidVarselTimer ?? 13,
        // T.11: flagg for leder — maskinarbeid uten gyldig maskinførerbevis.
        manglerMaskinforerbevis,
        // ORDRE 2 STEG 3 ledd 2: uke-nivå overtidsgrunnlag (norm/ord/overtid)
        // for D2-banneret. null når org mangler eller ingen rader.
        ukeOvertidsgrunnlag,
        // V19 (A-7/C-2): forslaget lederen SER (ikke velger) + konfliktVentendeSiden
        // (fra ...sheet) som blokkerer attester-knappen. Tomt når ingen overlapp.
        forslag,
        // Kort-id-spec § 11.4 (F1): serverens svar på om brukeren kan attestere
        // fraværsrader uten prosjekt på denne sedelen — klienten regner det aldri selv.
        fravaerKanAttesteres: fravaerRett.get(sheet.id) ?? false,
        // RETUR 6 punkt 3: retten for «Ingen»-tillegget (egen ✓ i gruppen «Uten prosjekt»).
        tilleggUtenProsjektKanAttesteres:
          (await fravaerRettPrSedel(ctx.userId, [{ id: sheet.id, organizationId: sheet.organizationId, timer }], "tillegg")).get(sheet.id) ?? false,
        // RETUR 4 R10: grunnen radene uten prosjekt står igjen (null = brukeren kan attestere dem).
        utenProsjektAttesteresAv: utenProsjektAttesteresAv(timer, fravaerRett.get(sheet.id) ?? false),
        // (c2b): merket «Lagt til av» på linjene attestanten ser.
        lagtTil:
          (
            await hentLagtTil(
              ctx.prisma,
              [sheet.id],
              new Set([
                ...timerMedProsjekt.map((r) => r.id),
                ...tilleggMedProsjekt.map((r) => r.id),
                ...maskinerMedProsjekt.map((r) => r.id),
                ...utlegg.map((r) => r.id),
                ...(kortBerikelse.varer.get(sheet.id) ?? []).map((r) => r.id),
              ]),
            )
          ).get(sheet.id) ?? {},
        // D2h: kortene som får «↶ Angre del opp».
        ...(await (async () => {
          const d = await delOppKortInfo(ctx, [sheet.id]);
          return { angreDelOppKort: d.angre.get(sheet.id) ?? [], delOppPar: d.par.get(sheet.id) ?? [], deltLinjer: deltLinjerUt(d.delt.get(sheet.id) ?? []) };
        })()),
        // w7 (B15): sedelen er den innloggedes egen og firmaet sier Nei — lesing er lov (B18 A).
        egneTimer: (await egneSperredeSedler([sheet], ctx.userId)).has(sheet.id),
        // B10: tallene bak «Egenmelding 7,5 t + arbeid 2,0 t = 9,5 t — over dagsnormen 7,5 t»; null = intet brudd.
        fravaerNormtakBrudd,
      };
    }),

  // Flytt ECO på en timer-rad (Steg 4a 2026-05-03). Lederen kan endre
  // kostnadsbærer (externalCostObjectId) på en innsendt sedel før attestering.
  // Kun ECO-feltet kan endres — øvrige felter (timer/lønnsart/aktivitet)
  // er ansattens domene og endres ved retur. Etter attestering låser
  // snapshot-pattern (A.7) verdien permanent.
  flyttTimerRadEco: protectedProcedure
    .input(
      z.object({
        // B7 (tillegg på prosjektkortet): `timerRadId` er rad-ID-en også for
        // tillegg — navnet beholdes for bakoverkompatibilitet med eldre web.
        timerRadId: z.string().uuid(),
        radType: z.enum(["timer", "tillegg"]).default("timer"),
        externalCostObjectId: z.string().uuid().nullable(),
        // w5 (bilde 7): true = hele jobben (kortet raden står på) flyttes, ikke bare raden.
        helJobb: z.boolean().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      let erTillegg = input.radType === "tillegg";
      let rad = erTillegg
        ? await ctx.prismaTimer.sheetTillegg.findUnique({ where: { id: input.timerRadId } })
        : await ctx.prismaTimer.sheetTimer.findUnique({ where: { id: input.timerRadId } });
      if (!rad) throw new TRPCError({ code: "NOT_FOUND" });
      let radId = input.timerRadId;

      const sheet = await ctx.prismaTimer.dailySheet.findUnique({
        where: { id: rad.sheetId },
      });
      if (!sheet) throw new TRPCError({ code: "NOT_FOUND" });

      // § 11.4: fravær uten prosjekt har ikke underprosjekt — flytt avvises.
      if (rad.projectId === null) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          // Tillegg (V4) og reise uten prosjekt (dagskort-modus punkt 4) heter «Uten prosjekt», aldri «Fravær».
          message: erTillegg
            ? "Et tillegg uten prosjekt kan ikke flyttes til et underprosjekt"
            : "erReise" in rad && rad.erReise
              ? "En reise uten prosjekt kan ikke flyttes til et underprosjekt. Velg prosjekt først."
              : "Fravær uten prosjekt kan ikke flyttes til et underprosjekt",
        });
      }
      // Timeraden til et koblet tillegg har samme prosjekt (R6-gyldighet).
      const prosjektId = rad.projectId;
      // T.1 (2026-05-11): projectId ligger på rad — bruk rad.projectId
      // for auth og ECO-validering.
      await krevAttesteringsrett(ctx.userId, [
        { organizationId: sheet.organizationId, projectId: rad.projectId },
      ]);
      await krevIkkeEgenSedel(ctx.userId, [sheet]);

      // Status-vakt: kun "sent" tillates. "returned" er hos ansatten,
      // "accepted" er låst av snapshot, "draft" har aldri vært innom leder.
      if (sheet.status !== "sent") {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: `Kan kun flytte ECO på innsendte sedler (status: ${sheet.status})`,
        });
      }

      // Retur 3 runde 6 (Kenneth: «et tillegg som bytter underprosjekt, da må den beholde sin
      // timerad, og både tillegget og timeraden flyttes»): et koblet tillegg flyttes ved at
      // timeraden flyttes — arven tar tillegget og alt annet koblet til raden med.
      if (erTillegg && !input.helJobb && "sheetTimerId" in rad && rad.sheetTimerId) {
        const timerad = await ctx.prismaTimer.sheetTimer.findUnique({ where: { id: rad.sheetTimerId } });
        if (timerad && timerad.sheetId === rad.sheetId) {
          const flyttbar = { status: sheet.status, egenSedel: false };
          if (!linjeKanFlyttes(rad.attestertStatus, flyttbar) || !linjeKanFlyttes(timerad.attestertStatus, flyttbar)) {
            throw new TRPCError({
              code: "PRECONDITION_FAILED",
              message: "Tillegget følger timeraden, og timeraden er attestert eller låst. Gjenåpne timeraden først.",
            });
          }
          rad = timerad;
          erTillegg = false;
          radId = timerad.id;
        }
      }

      // ECO-validering hvis ikke null — finnes, samme firma+prosjekt,
      // status=aktiv, åpen for timer-registrering
      await validerEcoForFlytt(input.externalCostObjectId, sheet.organizationId, prosjektId);

      // w5 (bilde 7, K3): underprosjektet gjelder hele jobben — timer, maskin, vare,
      // tillegg og utlegg på kortet flyttes sammen. Kortets id beholdes: det er samme jobb.
      if (input.helJobb) {
        // w12: reisen er ikke en jobb — den flyttes alene, og plassen regnes på nytt.
        // RETUR O12 vilkår 2: heller ikke reisen ført som arbeidstid (`arbeidReiseRetning`).
        if ("erReise" in rad && (rad.erReise || rad.arbeidReiseRetning)) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "reiseErIkkeJobb" });
        }
        return flyttHeleJobben(ctx, { sheet, egenSedel: false, rad, ecoId: input.externalCostObjectId });
      }

      const fraEcoId = rad.externalCostObjectId;
      // Kort-id (spec § 4.3; § 8.22 punkt 3 også for reise): nøkkelen endres → regel 3; koblet
      // maskin følger raden (K6).
      const kortKontekst = await lastSedelKortKontekst(ctx.prismaTimer, rad.sheetId);
      const nyKortId = kortIdForSkriving(kortKontekst, {
        lagret: rad,
        ny: {
          projectId: rad.projectId,
          byggeplassId: rad.byggeplassId,
          externalCostObjectId: input.externalCostObjectId,
        },
      });
      // Kort-id skrives bare når den endres (uendret id = ingen kolonne i data).
      const kortData = (rad.kortId ?? null) !== nyKortId ? { kortId: nyKortId } : {};
      // F4-1d: rad-write + touchSedel atomisk. w9 (WM97): kort-id og maskinvakten i samme
      // transaksjon — én timerad som bytter underprosjekt, kan ta arbeid fra jobbens maskiner.
      const oppdatert = await ctx.prismaTimer.$transaction(async (tx) => {
        const maskinFoer = await lesMaskinJobbTilstand(tx, ctx.prismaMaskin, rad.sheetId);
        // A7b (Kenneth 2026-11-27: «La den følge»): ukoblet førermaskin i radens kort kobles
        // til raden før den flyttes, så updateMany under tar den med (som `oppdaterTimerRad`).
        if (!erTillegg) await koblUkobledeForerMaskinerTilRad(tx, ctx.prismaMaskin, rad);
        const oppdatertRad = erTillegg
          ? await tx.sheetTillegg.update({
              where: { id: radId },
              data: { externalCostObjectId: input.externalCostObjectId, ...kortData },
            })
          : await tx.sheetTimer.update({
              where: { id: radId },
              data: { externalCostObjectId: input.externalCostObjectId, ...kortData },
            });
        // Runde 7 (Kenneth: «Ja, arv timeraden»): koblede maskiner følger timeradens nye
        // underprosjekt, som `oppdaterTimerRad` (A7). Attestert og erstattet står (S5).
        if (!erTillegg) {
          await tx.sheetMachine.updateMany({
            where: {
              sheetId: rad.sheetId,
              sheetTimerId: rad.id,
              projectId: rad.projectId ?? undefined,
              OR: [{ attestertStatus: null }, { attestertStatus: { notIn: ["attestert", "erstattet"] } }],
            },
            data: { externalCostObjectId: input.externalCostObjectId },
          });
        }
        await touchSedel(tx, rad.sheetId);
        // Retur 2 runde 6 (vilkår 1): timeraden bytter underprosjekt → koblede tillegg og
        // utlegg følger («Ja, arv timeraden»). Før sikreKortId, så kortet stemmer.
        if (!erTillegg) await arvTimeradEcoForTilleggUtlegg(tx, rad.sheetId);
        const { kortIdFor } = await sikreKortId(tx, rad.sheetId, { kontekst: kortKontekst });
        await krevIngenNyeMaskinBrudd(tx, ctx.prismaMaskin, rad.sheetId, maskinFoer);
        return {
          ...oppdatertRad,
          kortId: kortIdFor.get(radId) ?? oppdatertRad?.kortId ?? null,
        };
      });

      // Runde 7: koblede varer (egen database) følger raden, som `oppdaterTimerRad` (A7).
      // Attestert vare (snapshot satt) står. Feil her ruller ikke tilbake flyttingen — den logges.
      if (!erTillegg) {
        try {
          await ctx.prismaVarelager.$executeRawUnsafe(
            `UPDATE "varelager"."vareforbruk" SET "external_cost_object_id" = $1, "updated_at" = now()
             WHERE "dagsseddel_id" = $2 AND "sheet_timer_id" = $3 AND "project_id" = $4 AND "attestert_snapshot" IS NULL
               AND "external_cost_object_id" IS DISTINCT FROM $1`,
            input.externalCostObjectId,
            rad.sheetId,
            rad.id,
            rad.projectId,
          );
        } catch (err) {
          ctx.req.log.error(
            { err, sheetTimerId: rad.id, sheetId: rad.sheetId },
            "flyttTimerRadEco: koblet vare ble ikke flyttet til radens underprosjekt",
          );
        }
      }

      // Activity-log (best-effort — ikke blokker ved skrivefeil)
      try {
        await prisma.activity.create({
          data: {
            actorUserId: ctx.userId,
            organizationId: sheet.organizationId,
            projectId: rad.projectId,
            targetType: erTillegg ? "sheet_tillegg" : "sheet_timer",
            targetId: radId,
            action: erTillegg ? "tillegg.eco-flyttet" : "timer.eco-flyttet",
            payload: {
              sheetId: sheet.id,
              fraEcoId,
              tilEcoId: input.externalCostObjectId,
            },
          },
        });
      } catch {
        // Ikke-blokkerende — selve flyttingen er allerede committed.
      }

      return oppdatert;
    }),

  // ============================================================================
  //  w5 (bilde 8) — del hele jobben ved et klokkeslett
  //
  //  Del A er jobben som var; del B blir et eget kort med sitt underprosjekt. En
  //  timerrad som krysser klokkeslettet deles (første del beholder id-en, så maskin
  //  og vare koblet til raden blir på del A); rader etter klokkeslettet flyttes til
  //  del B med maskin og vare koblet til dem. Tillegg og utlegg blir på del A.
  //  Samme krav som `splittRad`: sendt sedel, firmavalget «rediger ved attestering»,
  //  attesteringsrett (B10), og alle rader på jobben venter. Endrede timerrader
  //  lagres i historikken.
  // ============================================================================
  delJobb: protectedProcedure
    .input(
      z.object({
        sheetId: z.string().uuid(),
        kortId: z.string().min(1),
        kl: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
        externalCostObjectIdB: z.string().uuid().nullable(),
        // true = bare regn ut delene (timer pr. del) og skriv ingenting. Samme krav som delingen.
        forhandsvis: z.boolean().optional(),
        // O15 pkt 1 (plan § 4.16 «s2.ja»): maskintimene pr. del. Mangler en maskin, brukes forslaget
        // (`foreslaMaskinDeling`). A + B må være maskinens timer — vinduet deler, retter ikke.
        maskinDeling: z
          .array(z.object({ id: z.string().uuid(), timerA: z.number().min(0), timerB: z.number().min(0) }))
          .optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const pt = ctx.prismaTimer;
      const sheet = await pt.dailySheet.findUnique({
        where: { id: input.sheetId },
        select: { id: true, organizationId: true, status: true, userId: true, dato: true },
      });
      if (!sheet) throw new TRPCError({ code: "NOT_FOUND" });

      const [timer, tillegg, maskiner, kortTimer] = await Promise.all([
        pt.sheetTimer.findMany({
          // O12 pkt 3/16: en reise i kortet er ingen jobbrad — den blir i del A (§ 8.22).
          where: { sheetId: sheet.id, kortId: input.kortId, attestertStatus: { not: "erstattet" }, ...JOBBRAD },
          orderBy: [{ fraTid: "asc" }, { createdAt: "asc" }],
        }),
        pt.sheetTillegg.findMany({ where: { sheetId: sheet.id, kortId: input.kortId, attestertStatus: { not: "erstattet" } }, select: { attestertStatus: true } }),
        pt.sheetMachine.findMany({ where: { sheetId: sheet.id, kortId: input.kortId, attestertStatus: { not: "erstattet" } } }),
        // O15: kortets arbeid slik maskinregelen leser det — også arbeidstid-reisen, som følger
        // tiden som vanlig reise (punkt 4, 2026-12-01).
        pt.sheetTimer.findMany({
          where: { sheetId: sheet.id, kortId: input.kortId, attestertStatus: { not: "erstattet" } },
          select: {
            id: true, projectId: true, timer: true, erReise: true, attestertStatus: true,
            reiseRetning: true, arbeidReiseRetning: true, fraTid: true, createdAt: true,
          },
        }),
      ]);
      const forsteRad = timer[0];
      if (!forsteRad) throw new TRPCError({ code: "NOT_FOUND", message: "Jobben har ingen timerrader" });
      const projectId = forsteRad.projectId;
      if (projectId === null) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: forsteRad.erReise
            ? "En reise uten prosjekt kan ikke deles på underprosjekter. Velg prosjekt først."
            : "Fravær uten prosjekt kan ikke deles på underprosjekter",
        });
      }
      const { eier } = await krevDelJobbTilgang(ctx, sheet, projectId, "Kun innsendte dagssedler kan deles");
      const venter = venterFor(eier);
      if ([...timer, ...tillegg, ...maskiner].some((r) => !venter(r.attestertStatus))) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "Bare jobber der alle linjene venter på attestering kan deles. Gjenåpne linjene først.",
        });
      }
      await validerEcoForFlytt(input.externalCostObjectIdB, sheet.organizationId, projectId);

      const { pauseVindu } = await hentPauseVinduForSedel(sheet.organizationId, sheet.dato, timer);
      const plan = planleggJobbDeling(
        timer.map((r) => ({ id: r.id, fraTid: r.fraTid, tilTid: r.tilTid, timer: Number(r.timer), pauseMin: r.pauseMin })),
        input.kl,
        (deler, pauseMin) => fordelPauseVedSplitt(deler, pauseMin, pauseVindu),
      );
      if ("feil" in plan) {
        throw nokkelFeil("BAD_REQUEST", JOBB_DELING_FEILTEKST[plan.feil], JOBB_DELING_FEILNOKKEL[plan.feil]);
      }

      // Runde 23 funn 10: tillegg, utlegg og vare blir i A (brukeren fordeler selv); bare reisen
      // følger tiden (`fordelVedDelJobb`), maskin følger vinduet. Delingen kobler linjene på rader
      // som går til B om til en rad i A (ellers drar K6 og `sikreVareKortId` dem til B uten logg),
      // og deretter flyttes reisen som følger B med `flyttLinje`, som logger flyttet. Raden i A
      // velges som for en maskin uten gyldig kobling (`velgTimeradForMaskin`).
      const tilB = new Set(plan.tilB);
      const deltA = new Map(plan.delt.map((d) => [d.id, d] as const));
      const raderIA = timer
        .filter((r) => !tilB.has(r.id))
        .map((r) => {
          const d = deltA.get(r.id);
          return {
            id: r.id,
            kortId: r.kortId,
            projectId: r.projectId,
            timer: d ? d.timerA : Number(r.timer),
            erReise: false,
            attestertStatus: r.attestertStatus,
            fraTid: r.fraTid,
            tilTid: d ? input.kl : r.tilTid,
          };
        });
      const radIAFor = (m: { fraTid?: string | null; tilTid?: string | null }) =>
        velgTimeradForMaskin({ kortId: input.kortId, fraTid: m.fraTid, tilTid: m.tilTid }, raderIA);
      // Jobbens to deler (punkt 2) og reisene i kortet. Arbeidstid-reisen (`erReise` false med
      // `arbeidReiseRetning`) følger samme regel som vanlig reise, som i ✂ (`reiserForDelOpp`):
      // Kenneth 2026-11-30 «så slipper brukere å lære ny måte i ulike vinduer». Retur → B, ut → A.
      const timerSum = (ider: string[]) => timer.filter((r) => ider.includes(r.id)).reduce((s, r) => s + Number(r.timer), 0);
      const sisteTil = timer.reduce<string | null>((t, r) => (r.tilTid && (!t || r.tilTid > t) ? r.tilTid : t), null);
      const delA = { projectId, fraTid: forsteRad.fraTid, tilTid: input.kl, timer: timerSum(plan.paaA) + plan.delt.reduce((s, d) => s + d.timerA, 0) };
      const delB = { projectId, fraTid: input.kl, tilTid: sisteTil, timer: timerSum(plan.tilB) + plan.delt.reduce((s, d) => s + d.timerB, 0) };
      const folgReiser = kortTimer
        .filter((r) => r.erReise || r.arbeidReiseRetning !== null)
        .sort((a, b) => (a.fraTid ?? "").localeCompare(b.fraTid ?? "") || a.createdAt.getTime() - b.createdAt.getTime())
        .map((r) => ({ id: r.id, retning: r.erReise ? r.reiseRetning : r.arbeidReiseRetning, fraTid: r.fraTid }));
      const reiserTilB = new Set(
        fordelVedDelJobb({ projectId, delA, delB, radDel: () => null, tillegg: [], utlegg: [], varer: [], reiser: folgReiser }).reiser,
      );
      // O15 pkt 1 (plan § 4.16 «s2.ja», Kenneth 2026-11-22): maskintimene deles mellom A og B.
      // Forslaget fyller A opp til A sitt arbeid; resten går til B, som får sin egen maskinrad.
      const KORT_B = "__del_b__";
      const arbeidFoer: JobbArbeidRad[] = kortTimer.map((r) => ({
        kortId: input.kortId,
        projectId: r.projectId,
        externalCostObjectId: null,
        timer: Number(r.timer),
        erReise: r.erReise,
        attestertStatus: r.attestertStatus,
      }));
      const arbeidEtter: JobbArbeidRad[] = kortTimer.flatMap((r, i) => {
        const a = arbeidFoer[i]!;
        const d = deltA.get(r.id);
        if (d) return [{ ...a, timer: d.timerA }, { ...a, kortId: KORT_B, timer: d.timerB }];
        return [tilB.has(r.id) || reiserTilB.has(r.id) ? { ...a, kortId: KORT_B } : a];
      });
      const utstyr = await hentUtstyrOppslag(ctx.prismaMaskin, maskiner.map((m) => m.vehicleId));
      const maskinNavn = (m: { vehicleId: string }) => utstyr.navn.get(m.vehicleId) ?? m.vehicleId;
      const forslag = foreslaMaskinDeling(
        maskiner.map((m) => ({
          id: m.id,
          timer: Number(m.timer),
          utleieEnhet: utstyr.utleieEnhet.get(m.vehicleId) ?? null,
          koblet: m.sheetTimerId !== null,
        })),
        jobbArbeidSum(arbeidEtter, { kortId: input.kortId, projectId: null, externalCostObjectId: null }),
      );
      const innsendt = new Map((input.maskinDeling ?? []).map((d) => [d.id, d] as const));
      if ([...innsendt.keys()].some((id) => !maskiner.some((m) => m.id === id))) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Maskinen hører ikke til jobben. Last siden på nytt." });
      }
      const maskinDeling = maskiner.map((m, i) => {
        const d = innsendt.get(m.id) ?? forslag[i]!;
        if (!erGyldigMaskinDeling(Number(m.timer), d)) {
          const param = { maskin: maskinNavn(m), timer: tallNb(Number(m.timer)) };
          throw nokkelFeil(
            "BAD_REQUEST",
            `Maskinen «${param.maskin}» har ${param.timer} t. Jobb A og jobb B må til sammen bli ${param.timer} t.`,
            "timer.attestering.registrering.maskinDelingSum",
            param,
          );
        }
        return { maskin: m, timerA: Math.round(d.timerA * 100) / 100, timerB: Math.round(d.timerB * 100) / 100 };
      });
      // Vakten «maskin høyst jobbens arbeidstimer» pr. del (samme regel som `krevIngenNyeMaskinBrudd`
      // etter skrivingen), også i forhåndsvisningen (DO5). Et gammelt brudd som ikke øker, stopper ikke.
      const maskinRad = (m: (typeof maskiner)[number], kortId: string, t: number): JobbMaskinRad => ({
        id: m.id,
        kortId,
        projectId: m.projectId,
        externalCostObjectId: null,
        timer: t,
        utleieEnhet: utstyr.utleieEnhet.get(m.vehicleId) ?? null,
      });
      const delBrudd = nyeEllerOkteBrudd(
        beregnJobbMaskinBrudd(arbeidFoer, maskiner.map((m) => maskinRad(m, input.kortId, Number(m.timer)))),
        beregnJobbMaskinBrudd(
          arbeidEtter,
          maskinDeling.flatMap((d) => [
            ...(d.timerA > 0 ? [maskinRad(d.maskin, input.kortId, d.timerA)] : []),
            ...(d.timerB > 0 ? [maskinRad(d.maskin, KORT_B, d.timerB)] : []),
          ]),
        ),
      );
      if (delBrudd.length > 0) {
        // Samme nøkkel og tekst som `krevIngenNyeMaskinBrudd`, med delen som jobbens navn.
        const delNavn = (b: (typeof delBrudd)[number]) => (b.kortId === KORT_B ? "Jobb B" : "Jobb A");
        const linje = (b: (typeof delBrudd)[number]) =>
          `${delNavn(b)}: maskin ${tallNb(b.maskinSum)} t, arbeid ${tallNb(b.arbeidSum)} t.`;
        const forste = delBrudd[0]!;
        throw nokkelFeil(
          "BAD_REQUEST",
          `${delBrudd.map(linje).join(" ")} En maskin med fører kan ikke ha flere timer enn arbeidet på jobben. Rett maskintimene, eller flytt hele jobben.`,
          "timer.maskin.overArbeidAvvist",
          { jobb: delNavn(forste), maskin: tallNb(forste.maskinSum), arbeid: tallNb(forste.arbeidSum) },
        );
      }
      // Maskin på en rad som går til B, kobles til en rad i A for timene som blir i A. Går hele
      // maskinen til B (A = 0), flyttes den i stedet (under).
      const tilBHel = new Set(maskinDeling.filter((d) => d.timerA <= 0 && d.timerB > 0).map((d) => d.maskin.id));
      const maskinOmkobling = maskiner
        .filter((m) => m.sheetTimerId && tilB.has(m.sheetTimerId) && !tilBHel.has(m.id))
        .map((m) => ({ id: m.id, sheetTimerId: radIAFor(m), fraSheetTimerId: m.sheetTimerId }));

      if (input.forhandsvis) {
        const rund = (n: number) => Math.round(n * 100) / 100;
        const timerFor = (ider: string[]) => timer.filter((r) => ider.includes(r.id)).reduce((s, r) => s + Number(r.timer), 0);
        return {
          forhandsvisning: {
            timerA: rund(timerFor(plan.paaA) + plan.delt.reduce((s, d) => s + d.timerA, 0)),
            timerB: rund(timerFor(plan.tilB) + plan.delt.reduce((s, d) => s + d.timerB, 0)),
            maskinPaaA: maskiner.length,
            maskiner: maskinDeling.map((d) => ({
              id: d.maskin.id,
              navn: maskinNavn(d.maskin),
              timer: Number(d.maskin.timer),
              timerA: d.timerA,
              timerB: d.timerB,
            })),
          },
        };
      }

      const nyKortId = randomUUID();
      const naa = new Date();
      const originaler = new Map(timer.map((r) => [r.id, r]));
      // w15g (RETUR, gate 120): verdiene hver rad fikk, pr. rad-id — «etter» i arbeiderens merke.
      const etterPrRad: Record<string, Record<string, string | number | null>> = {};
      const maskinDelt: { id: string; timerA: number; timerB: number; nyId: string | null }[] = [];
      let tilleggOmkoblet: { id: string; fraSheetTimerId: string | null }[] = [];
      let utleggOmkoblet: { id: string; fraSheetTimerId: string | null }[] = [];
      await pt.$transaction(async (tx) => {
        const raderIB: Parameters<typeof velgTimeradForMaskin>[1][number][] = [];
        const maskinFoer = await lesMaskinJobbTilstand(tx, ctx.prismaMaskin, sheet.id);
        // Eierens deling endrer et utkast: sedelen berøres, så appen henter den på nytt (som `splittRadEier`).
        if (eier) await touchSedel(tx, sheet.id);
        // Den opprinnelige jobben lagres i historikken (som ved retting i dag).
        await tx.sheetRadHistorikk.createMany({
          data: [...plan.delt.map((d) => d.id), ...plan.tilB].map((id) =>
            byggHistorikkPost("timer", originaler.get(id)!, ctx.userId, naa),
          ),
        });
        for (const d of plan.delt) {
          const o = originaler.get(d.id)!;
          const delA = await tx.sheetTimer.update({
            where: { id: o.id },
            data: { tilTid: input.kl, timer: d.timerA, pauseMin: d.pauseA },
          });
          etterPrRad[delA.id] = korrigerbareVerdier("timer", delA);
          const delB = await tx.sheetTimer.create({
            data: {
              sheetId: sheet.id,
              lonnsartId: o.lonnsartId,
              aktivitetId: o.aktivitetId,
              projectId: o.projectId,
              utenProsjekt: o.utenProsjekt,
              byggeplassId: o.byggeplassId,
              externalCostObjectId: input.externalCostObjectIdB,
              fraTid: input.kl,
              tilTid: o.tilTid,
              timer: d.timerB,
              pauseMin: d.pauseB,
              beskrivelse: o.beskrivelse,
              vehicleId: o.vehicleId,
              attestertStatus: "pending",
              parentRadId: o.id,
              ...arvReiseSpor(o as ReiseSporKilde),
              kortId: nyKortId,
            },
          });
          etterPrRad[delB.id] = korrigerbareVerdier("timer", delB);
          raderIB.push({ id: delB.id, kortId: nyKortId, projectId: delB.projectId, timer: d.timerB, erReise: false, attestertStatus: "pending", fraTid: delB.fraTid, tilTid: delB.tilTid });
        }
        if (plan.tilB.length > 0) {
          await tx.sheetTimer.updateMany({
            where: { id: { in: plan.tilB } },
            data: { externalCostObjectId: input.externalCostObjectIdB, kortId: nyKortId },
          });
          for (const id of plan.tilB) {
            etterPrRad[id] = korrigerbareVerdier("timer", { ...originaler.get(id)!, externalCostObjectId: input.externalCostObjectIdB });
            const o = originaler.get(id)!;
            raderIB.push({ id, kortId: nyKortId, projectId: o.projectId, timer: Number(o.timer), erReise: false, attestertStatus: "pending", fraTid: o.fraTid, tilTid: o.tilTid });
          }
        }
        // O15 pkt 1: maskintimene på B. Hel til B → maskinraden flyttes; ellers får A sine timer og
        // B en ny maskinrad i det nye kortet (mengde og enhet blir i A, beslutning b). Kortet settes
        // av K6 (`sikreKortId`) fra timeraden maskinen kobles til.
        const radIB = velgTimeradForMaskin({ kortId: nyKortId }, raderIB);
        for (const d of maskinDeling) {
          if (d.timerB <= 0 || !radIB) continue;
          const m = d.maskin;
          await tx.sheetRadHistorikk.create({ data: byggHistorikkPost("maskin", m, ctx.userId, naa) });
          if (d.timerA <= 0) {
            const flyttet = await tx.sheetMachine.update({
              where: { id: m.id },
              data: { sheetTimerId: radIB, externalCostObjectId: input.externalCostObjectIdB, kortId: nyKortId },
            });
            etterPrRad[flyttet.id] = korrigerbareVerdier("maskin", flyttet);
            maskinDelt.push({ id: m.id, timerA: 0, timerB: d.timerB, nyId: null });
            continue;
          }
          const delA = await tx.sheetMachine.update({ where: { id: m.id }, data: { timer: d.timerA } });
          etterPrRad[delA.id] = korrigerbareVerdier("maskin", delA);
          const delB = await tx.sheetMachine.create({
            data: {
              sheetId: sheet.id,
              vehicleId: m.vehicleId,
              projectId: m.projectId,
              byggeplassId: m.byggeplassId,
              externalCostObjectId: input.externalCostObjectIdB,
              timer: d.timerB,
              attestertStatus: "pending",
              parentRadId: m.id,
              sheetTimerId: radIB,
              kortId: nyKortId,
            },
          });
          etterPrRad[delB.id] = korrigerbareVerdier("maskin", delB);
          maskinDelt.push({ id: m.id, timerA: d.timerA, timerB: d.timerB, nyId: delB.id });
        }
        for (const m of maskinOmkobling) {
          await tx.sheetMachine.update({ where: { id: m.id }, data: { sheetTimerId: m.sheetTimerId } });
        }
        // Retur 2 runde 6 (vilkår 3, § 8.22): tillegg og utlegg blir i del A. Koblet til en rad som
        // går til B → kobles om til en rad i A (som varen), ellers drar arven dem til B.
        if (plan.tilB.length > 0) {
          const hvorB = { sheetId: sheet.id, sheetTimerId: { in: plan.tilB } };
          const radIA = radIAFor({});
          // Runde 23 funn 10: koblingen før delingen logges, så «↶ Angre del opp» setter den tilbake
          // (linjene blir nå i A og flyttes ikke lenger til B, der flyttet logget den).
          const omk = (l: { id: string; sheetTimerId: string | null }) => ({ id: l.id, fraSheetTimerId: l.sheetTimerId });
          tilleggOmkoblet = (await tx.sheetTillegg.findMany({ where: hvorB, select: { id: true, sheetTimerId: true } })).map(omk);
          utleggOmkoblet = (await tx.sheetUtlegg.findMany({ where: hvorB, select: { id: true, sheetTimerId: true } })).map(omk);
          await tx.sheetTillegg.updateMany({ where: hvorB, data: { sheetTimerId: radIA } });
          await tx.sheetUtlegg.updateMany({ where: hvorB, data: { sheetTimerId: radIA } });
        }
        await synkroniserHodePause(tx, sheet.id);
        // w9 (WM98): begge delene sjekkes etter delingen — også maskiner uten klokkeslett
        // eller uten kobling til en delt rad, som de to vaktene over slipper.
        await sikreKortId(tx, sheet.id);
        await krevIngenNyeMaskinBrudd(tx, ctx.prismaMaskin, sheet.id, maskinFoer);
      });
      // Varer koblet til rader som gikk til del B, blir i A og kobles til en rad i A (eget skjema,
      // egen klient). Kort og underprosjekt er A sine, som før delingen.
      // D2h: koblingen varen hadde, lagres i loggen så «↶ Angre del opp» kan sette den tilbake.
      let vareOmkoblet: { id: string; fraSheetTimerId: string | null }[] = [];
      if (plan.tilB.length > 0) {
        const varer = await ctx.prismaVarelager.vareforbruk.findMany({
          where: { dagsseddelId: sheet.id, sheetTimerId: { in: plan.tilB } },
          select: { id: true, sheetTimerId: true },
        });
        vareOmkoblet = varer.map((v) => ({ id: v.id, fraSheetTimerId: v.sheetTimerId }));
        if (varer.length > 0) {
          await ctx.prismaVarelager.vareforbruk.updateMany({
            where: { id: { in: varer.map((v) => v.id) } },
            data: { sheetTimerId: radIAFor({}) },
          });
        }
      }
      await touchSedel(pt, sheet.id);
      await sikreKortId(pt, sheet.id);

      try {
        await prisma.activity.create({
          data: {
            actorUserId: ctx.userId,
            organizationId: sheet.organizationId,
            projectId,
            targetType: "DailySheet",
            targetId: sheet.id,
            action: "del_jobb",
            payload: {
              sedelEier: sheet.userId,
              kl: input.kl,
              tilEcoId: input.externalCostObjectIdB,
              delt: plan.delt.map((d) => d.id),
              tilB: plan.tilB,
              // D2h: kortene og koblingene før delingen — «↶ Angre del opp» leser dem.
              kortIdA: input.kortId,
              kortIdB: nyKortId,
              maskinOmkoblet: maskinOmkobling.map((m) => ({ id: m.id, fraSheetTimerId: m.fraSheetTimerId })),
              vareOmkoblet,
              tilleggOmkoblet,
              utleggOmkoblet,
              maskinDelt,
              etterPrRad,
            },
          },
        });
      } catch {
        // Ikke-blokkerende — delingen er allerede lagret.
      }

      // Runde 23 funn 10 (Kenneth 01.12 «ja, bestill … 10»): «Del opp» fordeler ingenting automatisk.
      // Vare, tillegg, utlegg (og maskin, over) blir i kort A — brukeren fordeler selv med
      // delingsfeltet. Bare reisen følger tiden (ut → A, retur → B), flyttet etter delingen med
      // `flyttLinje` (loggen etter `del_jobb`), så «↶ Angre del opp» angrer den som andre flytt.
      for (const id of reiserTilB) await flyttLinje(ctx, { sheetId: sheet.id, radType: "reise", radId: id, tilKortId: nyKortId }, { fraSheetTimerId: null });
      return { kortIdB: nyKortId, delt: plan.delt.length, flyttet: plan.tilB.length, forhandsvisning: null };
    }),

  /**
   * D2b (plan § 4.16 del G, B68 ja, B74 ja): flytt én linje — maskin, tillegg, utlegg, reise
   * eller vare — til et annet kort på samme dagsseddel og samme prosjekt. I paret etter «Del
   * opp» og i et kort som åpnes alene. Samme krav som «Del opp» (DO9): attesteringsrett på
   * prosjektet, ikke egen sedel, «rediger ved attestering» på, dagen sendt og linja venter.
   * Målkortet må vente helt (et attestert kort gjenåpnes først). Linja får målkortets kort-id,
   * underprosjekt og byggeplass; maskin og vare kobles til en timerad i målkortet. Vare, tillegg
   * og maskin kan deles (`mengde`, Kenneth 2026-11-30 «flytt y enh → Kort B»): resten blir
   * stående, den nye linja står i målkortet.
   */
  flyttLinjeTilKort: protectedProcedure
    .input(
      z.object({
        sheetId: z.string().uuid(),
        radType: z.enum(["maskin", "tillegg", "utlegg", "reise", "vare"]),
        radId: z.string().uuid(),
        tilKortId: z.string().min(1),
        // Vare/tillegg (antall) og maskin (timer): mengden som flyttes. Mangler den, flyttes hele linja.
        mengde: z.number().positive().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => flyttLinje(ctx, input)),

  /**
   * D2h (plan § 4.16 del H, Kenneth 2026-11-25): «↶ Angre del opp» på kort B. Kort B slås sammen
   * med kort A slik jobben var før delingen: verdiene hentes fra historikken «Del opp» skrev, ikke
   * fra en sum. Linjer flyttet fra A til B etterpå går tilbake til A; en vare delt med mengde slås
   * sammen med kilden. Ett steg tilbake. Samme krav som «Del opp»; i tillegg venter alle linjene i
   * A og B, radene «Del opp» skrev er urørt, og B har ingen linjer fra et tredje kort
   * (`vurderAngre`). Ingen bekreftelse — angringen kan gjøres om med «Del opp».
   */
  /**
   * Runde 22 (c1), Kenneth 01.12 «delt linje ja»: «A [x] · B y» — ny fordeling av en delt linje.
   * Summen er låst (B = summen − x). x = summen sletter B; x = 0 gir én linje i B. Samme port som
   * flytting i paret (`krevDelJobbTilgang`), begge halvdelene må vente.
   */
  fordelDeltLinje: protectedProcedure
    .input(z.object({
      sheetId: z.string().uuid(),
      radType: z.enum(["vare", "tillegg", "maskin"]),
      aId: z.string().uuid(),
      bId: z.string().uuid(),
      antallA: z.number().min(0),
    }))
    .mutation(async ({ ctx, input }) => {
      const sheet = await ctx.prismaTimer.dailySheet.findUnique({
        where: { id: input.sheetId },
        select: { id: true, organizationId: true, status: true, userId: true },
      });
      if (!sheet) throw new TRPCError({ code: "NOT_FOUND" });
      const g = (await lastAngreGrunnlag(ctx, [sheet.id])).get(sheet.id);
      const delt = g ? deltLinjerFra(g) : [];
      if (!delt.some((d) => d.radType === input.radType && d.aId === input.aId && d.bId === input.bId)) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Linja er ikke delt lenger. Last siden på nytt." });
      }
      // Halvdelene: prosjekt og om de venter (vare: ikke attestert; tillegg/maskin: status).
      const les = async (id: string): Promise<{ projectId: string | null; antall: number; status: string | null; vare: boolean; attestert: boolean }> => {
        if (input.radType === "vare") {
          const v = await ctx.prismaVarelager.vareforbruk.findFirstOrThrow({ where: { id, dagsseddelId: sheet.id } });
          return { projectId: v.projectId, antall: Number(v.antall), status: null, vare: true, attestert: v.attestertSnapshot !== null };
        }
        const r = input.radType === "tillegg"
          ? await ctx.prismaTimer.sheetTillegg.findFirstOrThrow({ where: { id, sheetId: sheet.id } }).then((x) => ({ projectId: x.projectId, antall: Number(x.antall), status: x.attestertStatus }))
          : await ctx.prismaTimer.sheetMachine.findFirstOrThrow({ where: { id, sheetId: sheet.id } }).then((x) => ({ projectId: x.projectId, antall: Number(x.timer), status: x.attestertStatus }));
        return { ...r, vare: false, attestert: false };
      };
      const [a, b] = await Promise.all([les(input.aId), les(input.bId)]);
      if (!a.projectId || !b.projectId) throw new TRPCError({ code: "BAD_REQUEST", message: "Linjer uten prosjekt kan ikke fordeles" });
      const { eier } = await krevDelJobbTilgang(ctx, sheet, a.projectId, "Kun innsendte dagssedler kan rettes");
      if (b.projectId !== a.projectId) await krevDelJobbTilgang(ctx, sheet, b.projectId, "Kun innsendte dagssedler kan rettes");
      const venter = venterFor(eier);
      const venterL = (l: typeof a) => (l.vare ? !l.attestert : venter(l.status));
      if (!venterL(a) || !venterL(b)) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Bare linjer som venter på attestering kan fordeles. Gjenåpne linja først." });
      }
      const total = rund2(a.antall + b.antall);
      const antallA = rund2(input.antallA);
      if (antallA > total) {
        const maks = tallNb(total);
        throw nokkelFeil("BAD_REQUEST", `Mengden må være mellom 0 og ${maks}`, "timer.delOpp.feil.fordelingUtenfor", { maks });
      }
      const antallB = rund2(total - antallA);
      await skrivFordeling(ctx, sheet.id, input.radType, input.aId, input.bId, antallA, antallB);
      await touchSedel(ctx.prismaTimer, sheet.id);
      try {
        await prisma.activity.create({
          data: {
            actorUserId: ctx.userId,
            organizationId: sheet.organizationId,
            projectId: a.projectId,
            targetType: "DailySheet",
            targetId: sheet.id,
            action: "fordel_delt_linje",
            payload: { sedelEier: sheet.userId, radType: input.radType, aId: input.aId, bId: input.bId, antallA, antallB } as Prisma.InputJsonValue,
          },
        });
      } catch {
        // Ikke-blokkerende — fordelingen er lagret.
      }
      return { antallA, antallB };
    }),

  angreDelJobb: protectedProcedure
    .input(z.object({ sheetId: z.string().uuid(), kortId: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      const pt = ctx.prismaTimer;
      const sheet = await pt.dailySheet.findUnique({
        where: { id: input.sheetId },
        select: { id: true, organizationId: true, status: true, userId: true },
      });
      if (!sheet) throw new TRPCError({ code: "NOT_FOUND" });
      const g = (await lastAngreGrunnlag(ctx, [sheet.id])).get(sheet.id);
      const { opphav: o, deltVidere } = finnAngreOpphav(g?.opphav ?? [], input.kortId);
      if (!g || !o) {
        throw new TRPCError(deltVidere ? { code: "PRECONDITION_FAILED", message: ANGRE_IKKE_SISTE } : { code: "NOT_FOUND", message: ANGRE_IKKE_DELT });
      }
      const forsteA = g.tilstand.timer.find((r) => r.kortId === o.kortIdA) ?? g.tilstand.timer.find((r) => r.kortId === o.kortIdB);
      const projectId = forsteA?.projectId ?? null;
      if (projectId === null) throw new TRPCError({ code: "NOT_FOUND", message: ANGRE_FEILTEKST.manglerA });
      const { eier } = await krevDelJobbTilgang(ctx, sheet, projectId, "Kun innsendte dagssedler kan rettes");
      const v = vurderAngre(o, g.tilstand, flyttPoster(g.poster, o.ved), venterFor(eier));
      if ("feil" in v) {
        throw new TRPCError({ code: v.feil === "manglerA" || v.feil === "manglerB" ? "NOT_FOUND" : "PRECONDITION_FAILED", message: ANGRE_FEILTEKST[v.feil] });
      }
      const snap = (type: "timer" | "maskin", id: string) => {
        const s = snapshotFoer(g.historikk, type, id, o.ved);
        if (!s) throw new TRPCError({ code: "PRECONDITION_FAILED", message: ANGRE_FEILTEKST.rettet });
        return s;
      };
      const str = (x: unknown) => (typeof x === "string" ? x : null);
      // Kort A sitt sted (prosjekt, underprosjekt og byggeplass) slik det var før delingen. Prosjektet
      // tas med (runde 22 c1): kort B kan ha byttet prosjekt etter delingen (`jobb.sted-flyttet`).
      const forsteSnap = snap("timer", (o.delt[0] ?? o.tilB[0])!);
      const aMal = {
        kortId: o.kortIdA,
        projectId: str(forsteSnap.projectId) ?? projectId,
        externalCostObjectId: str(forsteSnap.externalCostObjectId),
        byggeplassId: str(forsteSnap.byggeplassId),
      };

      const naa = new Date();
      const etterPrRad: Record<string, Record<string, string | number | null>> = {};
      const slettet: { radType: string; snapshot: unknown }[] = [];
      const ikkeErstattet = { attestertStatus: { not: "erstattet" } } as const;
      // GATE O3 vilkår 5 (Kenneth 2026-12-06 «kost -> ingen timerad -> skal ikke være lov»): et
      // tillegg på B-delen mister ikke timeraden når delen slås sammen igjen — det følger A-raden,
      // som maskin og vare (`radIA`). Ingenting slettes, så modalen har ingenting å spørre om.
      let tilleggPaaB: string[] = [];
      await pt.$transaction(async (tx) => {
        const maskinFoer = await lesMaskinJobbTilstand(tx, ctx.prismaMaskin, sheet.id);
        const hist = (type: "timer" | "maskin" | "tillegg", rad: { id: string; sheetId: string; parentRadId?: string | null }) =>
          tx.sheetRadHistorikk.create({ data: byggHistorikkPost(type, rad, ctx.userId, naa) });

        // Timeradene: del A får verdiene fra før delingen; del B slettes; rader som gikk til B, kommer tilbake.
        for (const id of o.delt) {
          const s = snap("timer", id);
          await hist("timer", await tx.sheetTimer.findUniqueOrThrow({ where: { id } }));
          const ny = await tx.sheetTimer.update({
            where: { id },
            data: { fraTid: str(s.fraTid), tilTid: str(s.tilTid), timer: String(s.timer ?? 0), pauseMin: Number(s.pauseMin ?? 0) },
          });
          etterPrRad[id] = korrigerbareVerdier("timer", ny);
        }
        for (const id of o.tilB) {
          const s = snap("timer", id);
          await hist("timer", await tx.sheetTimer.findUniqueOrThrow({ where: { id } }));
          const ny = await tx.sheetTimer.update({
            where: { id },
            data: {
              kortId: o.kortIdA,
              projectId: str(s.projectId) ?? aMal.projectId,
              externalCostObjectId: str(s.externalCostObjectId),
              byggeplassId: str(s.byggeplassId),
            },
          });
          etterPrRad[id] = korrigerbareVerdier("timer", ny);
        }
        if (v.plan.bDeler.length > 0) {
          const bRader = await tx.sheetTimer.findMany({ where: { id: { in: v.plan.bDeler } } });
          slettet.push(...bRader.map((r) => ({ radType: "timer", snapshot: JSON.parse(JSON.stringify(r)) as unknown })));
          tilleggPaaB = (await tilleggPaaTimerader(tx, sheet.id, v.plan.bDeler)).map((t) => t.id);
          await nullTilleggUtleggKobling(tx, sheet.id, v.plan.bDeler);
          await tx.sheetTimer.deleteMany({ where: { id: { in: v.plan.bDeler } } });
        }
        // Timeradene i A etter sammenslåingen — maskin og vare kobles til en av dem.
        const aRader = (await tx.sheetTimer.findMany({ where: { sheetId: sheet.id, kortId: o.kortIdA, ...ikkeErstattet, ...JOBBRAD } })).map((r) => ({
          id: r.id, kortId: r.kortId, projectId: r.projectId, timer: Number(r.timer), erReise: false,
          attestertStatus: r.attestertStatus, fraTid: r.fraTid, tilTid: r.tilTid,
        }));
        const aIder = new Set(aRader.map((r) => r.id));
        const radIA = (m: { fraTid?: string | null; tilTid?: string | null }) =>
          velgTimeradForMaskin({ kortId: o.kortIdA, fraTid: m.fraTid, tilTid: m.tilTid }, aRader);

        // Maskin: delt → A får timene fra før, B-raden slettes; hel til B → tilbake som før.
        for (const md of o.maskinDelt) {
          const s = snap("maskin", md.id);
          const m = await tx.sheetMachine.findUniqueOrThrow({ where: { id: md.id } });
          await hist("maskin", m);
          // Runde 22 (c1): A-delen kan ha tatt B-delens plass (delt linje, x = 0) — den får også
          // plassen fra før delingen da.
          const ny = md.nyId && m.kortId === o.kortIdA
            ? await tx.sheetMachine.update({ where: { id: m.id }, data: { timer: String(s.timer ?? 0) } })
            : await tx.sheetMachine.update({
                where: { id: m.id },
                data: {
                  ...(md.nyId ? { timer: String(s.timer ?? 0) } : {}),
                  kortId: o.kortIdA,
                  projectId: str(s.projectId) ?? aMal.projectId,
                  externalCostObjectId: str(s.externalCostObjectId),
                  byggeplassId: str(s.byggeplassId),
                  sheetTimerId: str(s.sheetTimerId) && aIder.has(str(s.sheetTimerId)!) ? str(s.sheetTimerId) : radIA(m),
                },
              });
          etterPrRad[ny.id] = korrigerbareVerdier("maskin", ny);
          const b = md.nyId ? await tx.sheetMachine.findUnique({ where: { id: md.nyId } }) : null;
          if (b) {
            slettet.push({ radType: "maskin", snapshot: JSON.parse(JSON.stringify(b)) as unknown });
            await tx.sheetMachine.delete({ where: { id: b.id } });
          }
        }
        for (const mo of o.maskinOmkoblet) {
          const m = await tx.sheetMachine.findUnique({ where: { id: mo.id } });
          if (!m || m.kortId !== o.kortIdA) continue;
          const til = mo.fraSheetTimerId && aIder.has(mo.fraSheetTimerId) ? mo.fraSheetTimerId : radIA(m);
          if (til !== m.sheetTimerId) await tx.sheetMachine.update({ where: { id: m.id }, data: { sheetTimerId: til } });
        }

        // Linjer flyttet fra A til B etter delingen: tilbake til A (varene under, sist). Koblingen
        // linja hadde før flyttet settes tilbake når raden står i A; ellers velges en rad i A.
        const kobling = (l: InnFlyttet, ellers: string | null) =>
          l.fraSheetTimerId && aIder.has(l.fraSheetTimerId) ? l.fraSheetTimerId : ellers;
        // Maskin delt av vinduet: del A har alt fått timene fra før delingen (over).
        const vinduDelt = new Set(o.maskinDelt.filter((m) => m.nyId).map((m) => m.id));
        for (const l of v.plan.innFlyttet) {
          if (l.radType === "maskin" && l.slaaSammenMed) {
            // Delvis flyttet (Kenneth 2026-11-30): timene legges tilbake på kilden, den nye raden slettes.
            const b = await tx.sheetMachine.findUniqueOrThrow({ where: { id: l.id } });
            slettet.push({ radType: "maskin", snapshot: JSON.parse(JSON.stringify(b)) as unknown });
            if (!vinduDelt.has(l.slaaSammenMed)) {
              const k = await tx.sheetMachine.findUniqueOrThrow({ where: { id: l.slaaSammenMed } });
              await hist("maskin", k);
              const ny = await tx.sheetMachine.update({ where: { id: k.id }, data: { timer: Math.round((Number(k.timer) + Number(b.timer)) * 100) / 100 } });
              etterPrRad[ny.id] = korrigerbareVerdier("maskin", ny);
            }
            await tx.sheetMachine.delete({ where: { id: l.id } });
          } else if (l.radType === "maskin") {
            const m = await tx.sheetMachine.findUniqueOrThrow({ where: { id: l.id } });
            await hist("maskin", m);
            const ny = await tx.sheetMachine.update({ where: { id: m.id }, data: { ...aMal, sheetTimerId: kobling(l, radIA(m)) } });
            etterPrRad[ny.id] = korrigerbareVerdier("maskin", ny);
          } else if (l.radType === "tillegg" && l.slaaSammenMed) {
            const b = await tx.sheetTillegg.findUniqueOrThrow({ where: { id: l.id } });
            const k = await tx.sheetTillegg.findUniqueOrThrow({ where: { id: l.slaaSammenMed } });
            slettet.push({ radType: "tillegg", snapshot: JSON.parse(JSON.stringify(b)) as unknown });
            await hist("tillegg", k);
            const ny = await tx.sheetTillegg.update({ where: { id: k.id }, data: { antall: Math.round((Number(k.antall) + Number(b.antall)) * 100) / 100 } });
            etterPrRad[ny.id] = korrigerbareVerdier("tillegg", ny);
            await tx.sheetTillegg.delete({ where: { id: l.id } });
          } else if (l.radType === "tillegg") {
            const t = await tx.sheetTillegg.findUniqueOrThrow({ where: { id: l.id } });
            await hist("tillegg", t);
            const ny = await tx.sheetTillegg.update({
              where: { id: l.id },
              data: { ...aMal, ...(t.sheetTimerId || l.fraSheetTimerId ? { sheetTimerId: kobling(l, radIA({})) } : {}) },
            });
            etterPrRad[ny.id] = korrigerbareVerdier("tillegg", ny);
          } else if (l.radType === "reise") {
            await hist("timer", await tx.sheetTimer.findUniqueOrThrow({ where: { id: l.id } }));
            // Runde 23 funn 2: tidene fra før reisen ble flyttet til B (prosjektbyttet kan ha endret dem).
            const ny = await tx.sheetTimer.update({
              where: { id: l.id },
              data: { ...aMal, ...reiseTiderFra(snapshotEtter(g.historikk, "timer", l.id, o.ved)) },
            });
            etterPrRad[ny.id] = korrigerbareVerdier("timer", ny);
          } else if (l.radType === "utlegg") {
            const u = await tx.sheetUtlegg.findUniqueOrThrow({ where: { id: l.id }, select: { sheetTimerId: true } });
            await tx.sheetUtlegg.update({
              where: { id: l.id },
              data: { ...aMal, ...(u.sheetTimerId || l.fraSheetTimerId ? { sheetTimerId: kobling(l, radIA({})) } : {}) },
            });
          }
        }
        // Runde 23 funn 10: tillegg og utlegg koblet om til A ved delingen får koblingen fra før.
        for (const l of o.tilleggOmkoblet) {
          if (!l.fraSheetTimerId || !aIder.has(l.fraSheetTimerId)) continue;
          await tx.sheetTillegg.updateMany({ where: { id: l.id, sheetId: sheet.id, kortId: o.kortIdA }, data: { sheetTimerId: l.fraSheetTimerId } });
        }
        for (const l of o.utleggOmkoblet) {
          if (!l.fraSheetTimerId || !aIder.has(l.fraSheetTimerId)) continue;
          await tx.sheetUtlegg.updateMany({ where: { id: l.id, sheetId: sheet.id, kortId: o.kortIdA }, data: { sheetTimerId: l.fraSheetTimerId } });
        }
        // Prosjektkort-modus: uendret (koblingen nulles som før).
        if (tilleggPaaB.length > 0 && (await erDagskortFirma(sheet.organizationId))) {
          const aRad = radIA({});
          if (!aRad) {
            throw nokkelFeil(
              "PRECONDITION_FAILED",
              `Timeraden har ${tilleggPaaB.length} tillegg — flytt tillegget til en annen timerad først`,
              "timer.feil.timeradHarTillegg",
              { antall: tilleggPaaB.length },
            );
          }
          await tx.sheetTillegg.updateMany({
            where: { id: { in: tilleggPaaB }, sheetId: sheet.id, sheetTimerId: null },
            data: { ...aMal, sheetTimerId: aRad },
          });
        }
        await synkroniserHodePause(tx, sheet.id);
        await sikreKortId(tx, sheet.id);
        await krevIngenNyeMaskinBrudd(tx, ctx.prismaMaskin, sheet.id, maskinFoer);

        // Varene i SAMME transaksjon, sist (som jobb-sted): rå SQL på `tx` — timer og varelager er to
        // klienter mot samme database, og `sikreKortId` over retter vare-kort-id på egen tilkobling.
        const vareRad = radIA({});
        for (const l of v.plan.innFlyttet) {
          if (l.radType !== "vare") continue;
          if (l.slaaSammenMed) {
            const [ny] = await tx.$queryRaw<Record<string, unknown>[]>`SELECT * FROM "varelager"."vareforbruk" WHERE "id" = ${l.id}`;
            if (ny) slettet.push({ radType: "vare", snapshot: JSON.parse(JSON.stringify(ny)) as unknown });
            await tx.$executeRaw`UPDATE "varelager"."vareforbruk" AS k
              SET "antall" = k."antall" + n."antall", "updated_at" = now()
              FROM "varelager"."vareforbruk" AS n
              WHERE k."id" = ${l.slaaSammenMed} AND n."id" = ${l.id}`;
            await tx.$executeRaw`DELETE FROM "varelager"."vareforbruk" WHERE "id" = ${l.id}`;
          } else {
            await tx.$executeRaw`UPDATE "varelager"."vareforbruk"
              SET "kort_id" = ${o.kortIdA}, "project_id" = ${aMal.projectId}, "external_cost_object_id" = ${aMal.externalCostObjectId},
                  "byggeplass_id" = ${aMal.byggeplassId}, "sheet_timer_id" = ${kobling(l, vareRad)}, "updated_at" = now()
              WHERE "id" = ${l.id}`;
          }
        }
        // Koblingen varen hadde før delingen — etter linjene som kom tilbake fra B (runde 23 funn 10:
        // en vare som ble koblet om i A og så flyttet for hånd, får koblingen fra før delingen).
        for (const vo of o.vareOmkoblet) {
          if (!vo.fraSheetTimerId || !aIder.has(vo.fraSheetTimerId)) continue;
          await tx.$executeRaw`UPDATE "varelager"."vareforbruk" SET "sheet_timer_id" = ${vo.fraSheetTimerId}, "updated_at" = now()
            WHERE "id" = ${vo.id} AND "dagsseddel_id" = ${sheet.id} AND "kort_id" = ${o.kortIdA}`;
        }
      });
      await touchSedel(pt, sheet.id);
      await sikreKortId(pt, sheet.id);

      try {
        await prisma.activity.create({
          data: {
            actorUserId: ctx.userId,
            organizationId: sheet.organizationId,
            projectId,
            targetType: "DailySheet",
            targetId: sheet.id,
            action: "angre_del_jobb",
            payload: {
              sedelEier: sheet.userId,
              delJobbId: o.postId,
              kortIdA: o.kortIdA,
              kortIdB: o.kortIdB,
              innFlyttet: v.plan.innFlyttet,
              slettet,
              etterPrRad,
            } as Prisma.InputJsonValue,
          },
        });
      } catch {
        // Ikke-blokkerende — angringen er allerede lagret.
      }
      return { kortIdA: o.kortIdA };
    }),

  // ============================================================================
  //  T7-2b1 — Per-rad-attestering (2026-05-14)
  //
  //  attesterRader er primær-mutation for attestering; `attester` beholdes som tynn wrapper.
  //  R33-L del B: retur gjelder alltid hele dagen. `returner` (sheetId) er den ene returveien;
  //  `returnerRader` står for eldre apper og godtar bare et utvalg som dekker alle ventende
  //  linjer på dagene det berører (ellers `timer.feil.returHeleDagen`).
  //
  //  Per-rad-status lever på SheetTimer/SheetTillegg/SheetMachine.attestertStatus
  //  ("pending" | "attestert" | "returnert"). Sedel-status på DailySheet.status
  //  er fortsatt arbeider-flyt-status ("draft" | "sent" | "returned" | "accepted").
  //  Sedel går til "accepted" først når ALLE rader er "attestert".
  // ============================================================================

  attesterRader: protectedProcedure
    .input(
      z.object({
        radIder: z.object({
          timerIder: z.array(z.string().uuid()).default([]),
          tilleggIder: z.array(z.string().uuid()).default([]),
          maskinIder: z.array(z.string().uuid()).default([]),
        }),
      }),
    )
    .mutation(async ({ ctx, input }) => utforAttesterRader(ctx, input.radIder, true)),

  /**
   * B118 (Kenneth 2026-12-06 «vi må attestere pr dag»; S1): attesterer hele dager — på hver dag
   * alle ventende linjer kalleren har rett til (prosjektlederen sine prosjekter, firma-admin alle).
   * Serveren velger linjene. En dag uten egne ventende linjer hoppes over og meldes i `hoppetOver`.
   * Web («Attester», «Attester valgte dager») og telefonen («Attester dagen») bruker denne.
   */
  attesterDager: protectedProcedure
    .input(z.object({ sheetIds: z.array(z.string().uuid()).min(1).max(400) }))
    .mutation(async ({ ctx, input }) => {
      const sheetIds = Array.from(new Set(input.sheetIds));
      const egne = await ventendeMedRett(ctx.prismaTimer, ctx.userId, sheetIds);
      const radIder: RadIderInput = { timerIder: [], tilleggIder: [], maskinIder: [] };
      const hoppetOver: string[] = [];
      for (const id of sheetIds) {
        const d = egne.get(id)!;
        if (d.timerIder.length + d.tilleggIder.length + d.maskinIder.length === 0) {
          hoppetOver.push(id);
          continue;
        }
        radIder.timerIder.push(...d.timerIder);
        radIder.tilleggIder.push(...d.tilleggIder);
        radIder.maskinIder.push(...d.maskinIder);
      }
      // B118 leveranse 2 (trinn 2): en dag uten egne ventende linjer som står «Klar for lønn»,
      // attesteres av lønnsansvarlig her — samme vei og samme vakter, ingen egen prosedyre.
      const klare = await attesterKlareDager(ctx, hoppetOver);
      const ikkeTatt = hoppetOver.filter((id) => !klare.ider.includes(id));
      if (ikkeTatt.length === sheetIds.length) {
        throw nokkelFeil("PRECONDITION_FAILED", "Ingen linjer å attestere på dagen.", "timer.feil.ingenLinjerAaAttestere");
      }
      const svar =
        radIder.timerIder.length + radIder.tilleggIder.length + radIder.maskinIder.length > 0
          ? await utforAttesterRader(ctx, radIder, false)
          : { antallAttestert: 0, ferdigeSedler: [] as string[] };
      await klare.attester();
      return { ...svar, ferdigeSedler: [...svar.ferdigeSedler, ...klare.ider], hoppetOver: ikkeTatt };
    }),

  returnerRader: protectedProcedure
    .input(
      z.object({
        radIder: z.object({
          timerIder: z.array(z.string().uuid()).default([]),
          tilleggIder: z.array(z.string().uuid()).default([]),
          maskinIder: z.array(z.string().uuid()).default([]),
        }),
        kommentar: z.string().min(1).max(2000),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { timerIder, tilleggIder, maskinIder } = input.radIder;
      if (timerIder.length + tilleggIder.length + maskinIder.length === 0) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Ingen rader valgt for retur",
        });
      }

      const [timerRader, tilleggRader, maskinRader] = await Promise.all([
        ctx.prismaTimer.sheetTimer.findMany({
          where: { id: { in: timerIder } },
          select: { id: true, sheetId: true, projectId: true, attestertStatus: true },
        }),
        ctx.prismaTimer.sheetTillegg.findMany({
          where: { id: { in: tilleggIder } },
          select: { id: true, sheetId: true, projectId: true, attestertStatus: true },
        }),
        ctx.prismaTimer.sheetMachine.findMany({
          where: { id: { in: maskinIder } },
          select: { id: true, sheetId: true, projectId: true, attestertStatus: true },
        }),
      ]);

      if (
        timerRader.length !== timerIder.length ||
        tilleggRader.length !== tilleggIder.length ||
        maskinRader.length !== maskinIder.length
      ) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Én eller flere rader finnes ikke",
        });
      }

      const alle = [...timerRader, ...tilleggRader, ...maskinRader];
      if (alle.some((r) => r.attestertStatus !== "pending")) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "Kun rader med status «pending» kan returneres",
        });
      }

      await krevAttesteringsrettForRader(ctx.prismaTimer, ctx.userId, [
        ...timerRader,
        ...tilleggRader.map((r) => ({ ...r, tilleggUtenProsjekt: r.projectId === null })),
        ...maskinRader,
      ]);
      await krevIkkeEgenSedelPaaId(ctx.prismaTimer, ctx.userId, alle.map((r) => r.sheetId));
      await krevDagHosAttestant(ctx.prismaTimer, alle.map((r) => r.sheetId), ["sent"]);

      // R33-L del B: bare hele dager returneres. Eldre apper sender de avkryssede linjene (som
      // standard alle ventende). Mangler én ventende linje på dagen, avvises kallet.
      const uniqueSheetIds = Array.from(new Set(alle.map((r) => r.sheetId)));
      const valgt = new Set(alle.map((r) => r.id));
      const iDagene = { where: { sheetId: { in: uniqueSheetIds }, attestertStatus: "pending" }, select: { id: true } };
      const ventendeIDagene = (
        await Promise.all([
          ctx.prismaTimer.sheetTimer.findMany(iDagene),
          ctx.prismaTimer.sheetTillegg.findMany(iDagene),
          ctx.prismaTimer.sheetMachine.findMany(iDagene),
        ])
      ).flat();
      if (ventendeIDagene.some((r) => !valgt.has(r.id))) {
        throw nokkelFeil(
          "PRECONDITION_FAILED",
          "Bare hele dager kan sendes tilbake. Velg alle linjene, eller oppdater appen.",
          "timer.feil.returHeleDagen",
        );
      }
      for (const sheetId of uniqueSheetIds) {
        await returnerHeleDagen(ctx, sheetId, input.kommentar);
      }

      return { antallReturnert: alle.length, returnerSedler: uniqueSheetIds };
    }),

  // F4-2 (2026-07-11): leder angrer en fullført attestering. `attesterRader`
  // flipper sedelen til "accepted" når alle rader er attestert (:2112), og da
  // forsvinner attesterings-/retur-handlingene på web (gated på status "sent").
  // Denne mutasjonen er den rene inversen: reverser HELE attesteringen på
  // sedel-nivå → status "sent" (tilbake i leder-køen for ny vurdering), alle
  // rader tilbake til "pending". Adskilt fra rad-retur (`returnerRader`), som er
  // for delvis flyt UNDER attestering. Speiler auth (unike projectId +
  // krevAttesteringsrett, som returnerRader) og rad-reset (som gjenaapneDagsseddel).
  gjenaapneAttestering: protectedProcedure
    .input(z.object({ sheetId: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      const sheet = await ctx.prismaTimer.dailySheet.findUnique({
        where: { id: input.sheetId },
      });
      if (!sheet) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Dagsseddelen finnes ikke" });
      }

      // Precondition: kun en fullført attestering kan gjenåpnes.
      if (sheet.status !== "accepted") {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: `Kun godkjente dagssedler kan gjenåpnes (status: ${sheet.status})`,
        });
      }

      // Leder-auth: samme oppslag som returnerRader — unike projectId fra
      // sedelens rader, krevAttesteringsrett på hver (H1). En accepted-sedel har alltid
      // rader (ble accepted fordi alle ble attestert); tom sedel → kan ikke
      // autorisere (speiler hentForAttestering).
      const [timerRader, tilleggRader, maskinRader] = await Promise.all([
        ctx.prismaTimer.sheetTimer.findMany({
          where: { sheetId: sheet.id },
          select: { projectId: true, erReise: true },
        }),
        ctx.prismaTimer.sheetTillegg.findMany({
          where: { sheetId: sheet.id },
          select: { projectId: true },
        }),
        ctx.prismaTimer.sheetMachine.findMany({
          where: { sheetId: sheet.id },
          select: { projectId: true },
        }),
      ]);
      const uniqueProjectIds = Array.from(
        new Set(
          [...timerRader, ...tilleggRader, ...maskinRader].map((r) => r.projectId),
        ),
      );
      if (uniqueProjectIds.length === 0) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "Dagsseddel har ingen rader — kan ikke autorisere",
        });
      }
      // § 11.4/F1: rad uten prosjekt (null) avgjøres av fraværsregelen; bare reiser uten
      // prosjekt → regel (b) (Dagskort-modus punkt 4).
      const prosjekterPaaSedel = uniqueProjectIds.filter((p): p is string => p !== null);
      const reiseUtenProsjekt = utenProsjektArtForRader(timerRader) === "reise";
      await krevAttesteringsrett(
        ctx.userId,
        attesteringsRaderForSedel(
          sheet.organizationId,
          { timer: timerRader, tillegg: tilleggRader, maskin: maskinRader },
          prosjekterPaaSedel,
          reiseUtenProsjekt,
        ),
      );
      await krevIkkeEgenSedel(ctx.userId, [sheet]);

      // Reverser attesteringen (samme rad-reset som gjenaapneDagsseddel): alle
      // rader → "pending", nullstill attestertAvUserId/attestertVed; sedel →
      // "sent" (tilbake i leder-køen), nullstill sedel-attestering.
      await ctx.prismaTimer.$transaction([
        ctx.prismaTimer.sheetTimer.updateMany({
          where: { sheetId: sheet.id },
          data: { attestertStatus: "pending", attestertAvUserId: null, attestertVed: null },
        }),
        ctx.prismaTimer.sheetTillegg.updateMany({
          where: { sheetId: sheet.id },
          data: { attestertStatus: "pending", attestertAvUserId: null, attestertVed: null },
        }),
        ctx.prismaTimer.sheetMachine.updateMany({
          where: { sheetId: sheet.id },
          data: { attestertStatus: "pending", attestertAvUserId: null, attestertVed: null },
        }),
        ctx.prismaTimer.dailySheet.update({
          where: { id: sheet.id },
          data: { status: "sent", attestertVed: null, attestertAvUserId: null },
        }),
      ]);

      return { sheetId: sheet.id, status: "sent" as const };
    }),

  // ============================================================================
  //  T7-2b2 — Firma-admin rediger-modus (2026-05-14)
  //
  //  Erstatter alle pending-rader på en sedel med ny rad-sett. Originaler
  //  markeres attestertStatus="erstattet" og beholdes for audit (parentRadId
  //  peker fra ny rad til original). Gates på
  //  OrganizationSetting.tillattRedigerVedAttestering (default false).
  //  Skriver Activity-rad for hver rediger-operasjon.
  // ============================================================================

  redigerSedelRader: protectedProcedure
    .input(redigerSedelRaderInput)
    .mutation(({ ctx, input }) => utforRedigerSedelRader(ctx, input, { action: "rediger_sedel_rader" })),

  // ============================================================================
  //  Ordre d2a (R21) — rett ett felt på én rad
  //
  //  Raden oppdateres på stedet: samme id, kort-id og kobling (maskin/vare →
  //  timerad). Går gjennom utforRedigerSedelRader med hele sedelens ventende
  //  rader der bare denne raden er endret — samme kontroller som når hele
  //  sedelen rettes (firmaadministrator, firmavalget, sendt sedel, ventende rad,
  //  overlapp, maskin innenfor arbeid, katalog, maskinregister, R24). Bare raden
  //  som endres får historikkpost.
  // ============================================================================
  rettRadFelt: protectedProcedure
    .input(
      z.discriminatedUnion("radType", [
        z.object({
          radType: z.literal("timer"),
          radId: z.string().uuid(),
          felter: z
            .object({
              projectId: z.string().uuid().nullable(),
              lonnsartId: z.string().uuid(),
              aktivitetId: z.string().uuid(),
              externalCostObjectId: z.string().uuid().nullable(),
              byggeplassId: z.string().uuid().nullable(),
              fraTid: z.string().nullable(),
              tilTid: z.string().nullable(),
              timer: z.number().positive(),
              pauseMin: z.number().int().min(0),
              vehicleId: z.string().uuid().nullable(),
              // Dagsvisningen i attesteringen punkt 7 (Kenneth 2026-11-28: «5.ja»): lederen retter
              // «Hva gjorde du». Tom tekst lagres som null.
              beskrivelse: z.string().nullable(),
            })
            .partial()
            .strict(),
        }),
        z.object({
          radType: z.literal("tillegg"),
          radId: z.string().uuid(),
          felter: z
            .object({
              projectId: z.string().uuid(),
              tilleggId: z.string().uuid(),
              antall: z.number().positive(),
              kommentar: z.string().nullable(),
              byggeplassId: z.string().uuid().nullable(),
              externalCostObjectId: z.string().uuid().nullable(),
            })
            .partial()
            .strict(),
        }),
        z.object({
          radType: z.literal("maskin"),
          radId: z.string().uuid(),
          felter: z
            .object({
              projectId: z.string().uuid(),
              externalCostObjectId: z.string().uuid().nullable(),
              vehicleId: z.string().uuid(),
              byggeplassId: z.string().uuid().nullable(),
              fraTid: z.string().nullable(),
              tilTid: z.string().nullable(),
              timer: z.number().positive(),
              mengde: z.number().nullable(),
              enhet: z.string().nullable(),
            })
            .partial()
            .strict(),
        }),
      ]),
    )
    .mutation(async ({ ctx, input }) => {
      const pt = ctx.prismaTimer;
      const funnet =
        input.radType === "timer"
          ? await pt.sheetTimer.findUnique({ where: { id: input.radId }, select: { sheetId: true, attestertStatus: true, projectId: true } })
          : input.radType === "tillegg"
            ? await pt.sheetTillegg.findUnique({ where: { id: input.radId }, select: { sheetId: true, attestertStatus: true, projectId: true } })
            : await pt.sheetMachine.findUnique({ where: { id: input.radId }, select: { sheetId: true, attestertStatus: true, projectId: true } });
      if (!funnet) throw new TRPCError({ code: "NOT_FOUND", message: "Raden finnes ikke" });
      const sheetId = funnet.sheetId;
      const sedel = await pt.dailySheet.findUniqueOrThrow({ where: { id: sheetId }, select: { organizationId: true } });
      // B10 (w5): attesteringsrett på radens prosjekt — og på et nytt prosjekt hvis det rettes.
      const nyttProsjekt = "projectId" in input.felter ? (input.felter.projectId ?? null) : undefined;
      const rorte = [funnet.projectId, ...(nyttProsjekt !== undefined ? [nyttProsjekt] : [])];
      await krevRettingVedAttestering(
        pt,
        ctx.userId,
        { id: sheetId, organizationId: sedel.organizationId },
        rorte,
        input.radType === "tillegg" ? { tillegg: true, fravaer: false } : undefined,
      );
      await krevIkkeEgenSedelPaaId(pt, ctx.userId, [sheetId]);
      if (funnet.attestertStatus !== "pending") {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "Bare rader som venter på attestering kan rettes. Gjenåpne raden først.",
        });
      }
      // Retur 3 runde 6 (Kenneths regel): et koblet tillegg har timeradens underprosjekt. Å sette
      // underprosjekt eller prosjekt på tillegget alene ville arven angre stille — avvises.
      if (input.radType === "tillegg") {
        const t = await pt.sheetTillegg.findUnique({
          where: { id: input.radId },
          select: { sheetTimerId: true, externalCostObjectId: true },
        });
        const timerad = t?.sheetTimerId
          ? await pt.sheetTimer.findUnique({
              where: { id: t.sheetTimerId },
              select: { projectId: true, externalCostObjectId: true },
            })
          : null;
        const f = input.felter;
        if (
          timerad &&
          (("externalCostObjectId" in f && (f.externalCostObjectId ?? null) !== (timerad.externalCostObjectId ?? null)) ||
            ("projectId" in f && f.projectId !== timerad.projectId))
        ) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Underprosjektet følger timeraden. Flytt timeraden." });
        }
      }

      // w15f (F51): underprosjektet på en timerad holdes mot radens prosjekt etter skrivingen.
      // Byttes prosjektet uten underprosjekt, tømmes det; sendes det, må det høre til det nye.
      // Byggeplassen holdes alt mot prosjektet i utforRedigerSedelRader (ordre 12).
      let timerFelter =
        input.radType === "timer"
          ? {
              ...input.felter,
              ...("beskrivelse" in input.felter ? { beskrivelse: input.felter.beskrivelse?.trim() || null } : {}),
            }
          : null;
      if (
        timerFelter &&
        nyttProsjekt !== undefined &&
        nyttProsjekt !== null &&
        nyttProsjekt !== funnet.projectId
      ) {
        if (!("externalCostObjectId" in timerFelter)) {
          timerFelter = { ...timerFelter, externalCostObjectId: null };
        } else if (timerFelter.externalCostObjectId) {
          await krevEcoerIProsjekt(
            [{ externalCostObjectId: timerFelter.externalCostObjectId, projectId: nyttProsjekt }],
            sedel.organizationId,
          );
        }
        // LØSNING GODKJENT (a): en reise med koblet maskin eller vare bytter ikke prosjekt.
        const erReise = await pt.sheetTimer.findUnique({ where: { id: input.radId }, select: { erReise: true } });
        if (erReise?.erReise) await krevIngenKoblingVedProsjektbytte(ctx, sheetId, input.radId);
      }

      const [timer, tillegg, maskin] = await Promise.all([
        pt.sheetTimer.findMany({ where: { sheetId, attestertStatus: "pending" } }),
        pt.sheetTillegg.findMany({ where: { sheetId, attestertStatus: "pending" } }),
        pt.sheetMachine.findMany({ where: { sheetId, attestertStatus: "pending" } }),
      ]);
      const num = (v: Prisma.Decimal | number | null): number | null => (v === null ? null : Number(v));
      const nyeRader: RedigerSedelRaderInput["nyeRader"] = {
        timer: timer.map((r) => {
          if (!r.lonnsartId || !r.aktivitetId) {
            throw new TRPCError({
              code: "PRECONDITION_FAILED",
              message: "En rad på sedelen mangler lønnsart eller aktivitet. Rett hele sedelen.",
            });
          }
          const rad = {
            originalId: r.id as string | null,
            projectId: r.projectId,
            utenProsjekt: r.utenProsjekt,
            lonnsartId: r.lonnsartId,
            aktivitetId: r.aktivitetId,
            externalCostObjectId: r.externalCostObjectId,
            byggeplassId: r.byggeplassId,
            fraTid: r.fraTid,
            tilTid: r.tilTid,
            timer: Number(r.timer),
            pauseMin: r.pauseMin,
            vehicleId: r.vehicleId,
          };
          return timerFelter && r.id === input.radId ? { ...rad, ...timerFelter } : rad;
        }),
        tillegg: tillegg.map((r) => {
          const rad = {
            originalId: r.id as string | null,
            projectId: r.projectId,
            tilleggId: r.tilleggId,
            antall: Number(r.antall),
            kommentar: r.kommentar,
            byggeplassId: r.byggeplassId,
            externalCostObjectId: r.externalCostObjectId,
          };
          return input.radType === "tillegg" && r.id === input.radId ? { ...rad, ...input.felter } : rad;
        }),
        maskin: maskin.map((r) => {
          const rad = {
            originalId: r.id as string | null,
            projectId: r.projectId,
            externalCostObjectId: r.externalCostObjectId,
            vehicleId: r.vehicleId,
            byggeplassId: r.byggeplassId,
            fraTid: r.fraTid,
            tilTid: r.tilTid,
            timer: Number(r.timer),
            mengde: num(r.mengde),
            enhet: r.enhet,
          };
          return input.radType === "maskin" && r.id === input.radId ? { ...rad, ...input.felter } : rad;
        }),
      };

      await utforRedigerSedelRader(
        ctx,
        { sheetId, nyeRader },
        {
          action: "rett_rad_felt",
          ekstra: { radType: input.radType, radId: input.radId, felter: { ...(timerFelter ?? input.felter) } },
        },
        rorte,
      );

      const etter =
        input.radType === "timer"
          ? await pt.sheetTimer.findUnique({ where: { id: input.radId } })
          : input.radType === "tillegg"
            ? await pt.sheetTillegg.findUnique({ where: { id: input.radId } })
            : await pt.sheetMachine.findUnique({ where: { id: input.radId } });
      if (!etter) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Raden forsvant under rettingen" });
      return etter;
    }),

  // ============================================================================
  //  Ordre d2a (R23) — gjenåpne enkeltrader
  //
  //  Attesterte rader blir ventende igjen (attestant og tidspunkt nulles). En
  //  ferdig attestert sedel går tilbake til «sendt». Samme tilgang som
  //  attesteringen. Én historikkpost pr. rad, merket som gjenåpning slik at
  //  leseren ikke viser den som en retting. `gjenaapneAttestering` er urørt.
  // ============================================================================
  gjenaapneRader: protectedProcedure
    .input(
      z.object({
        radIder: z.object({
          timerIder: z.array(z.string().uuid()).default([]),
          tilleggIder: z.array(z.string().uuid()).default([]),
          maskinIder: z.array(z.string().uuid()).default([]),
        }),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { timerIder, tilleggIder, maskinIder } = input.radIder;
      if (timerIder.length + tilleggIder.length + maskinIder.length === 0) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Ingen rader valgt" });
      }
      const [timerRader, tilleggRader, maskinRader] = await Promise.all([
        ctx.prismaTimer.sheetTimer.findMany({ where: { id: { in: timerIder } } }),
        ctx.prismaTimer.sheetTillegg.findMany({ where: { id: { in: tilleggIder } } }),
        ctx.prismaTimer.sheetMachine.findMany({ where: { id: { in: maskinIder } } }),
      ]);
      if (
        timerRader.length !== timerIder.length ||
        tilleggRader.length !== tilleggIder.length ||
        maskinRader.length !== maskinIder.length
      ) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Én eller flere rader finnes ikke" });
      }
      const alle = [...timerRader, ...tilleggRader, ...maskinRader];
      if (alle.some((r) => r.attestertStatus !== "attestert")) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "Bare attesterte rader kan gjenåpnes",
        });
      }
      await krevAttesteringsrettForRader(
        ctx.prismaTimer,
        ctx.userId,
        [
          ...timerRader.map((r) => ({ sheetId: r.sheetId, projectId: r.projectId, erReise: r.erReise })),
          ...tilleggRader.map((r) => ({ sheetId: r.sheetId, projectId: r.projectId, tilleggUtenProsjekt: r.projectId === null })),
          ...maskinRader.map((r) => ({ sheetId: r.sheetId, projectId: r.projectId })),
        ],
      );
      await krevIkkeEgenSedelPaaId(ctx.prismaTimer, ctx.userId, alle.map((r) => r.sheetId));
      // En attestert linje på en returnert dag gjenåpnes ikke: dagen er arbeiderens (R33-L).
      await krevDagHosAttestant(ctx.prismaTimer, alle.map((r) => r.sheetId), ["sent", "accepted"]);
      // B118 leveranse 2: i to trinn er en attestert dag lønnsansvarliges. Prosjektlederen kan
      // trekke tilbake sin attestering fram til trinn 2, ikke etter.
      const attesterteDager = await ctx.prismaTimer.dailySheet.findMany({
        where: { id: { in: [...new Set(alle.map((r) => r.sheetId))] }, status: "accepted" },
        select: { organizationId: true },
      });
      for (const orgId of new Set(attesterteDager.map((d) => d.organizationId))) {
        if (
          (await hentAttesteringTrinn(ctx.prisma, orgId)) === "to" &&
          (!orgId || (await attesteringsOmfang(ctx.userId, orgId)).type !== "alle")
        ) {
          throw nokkelFeil(
            "PRECONDITION_FAILED",
            "Dagen er attestert av lønnsansvarlig. Bare lønnsansvarlig kan gjenåpne den.",
            "timer.feil.gjenaapneEtterTrinn2",
          );
        }
      }

      const naa = new Date();
      const sheetIder = [...new Set(alle.map((r) => r.sheetId))];
      const merket = (
        radType: "timer" | "tillegg" | "maskin",
        rad: { id: string; sheetId: string; parentRadId: string | null },
      ): Prisma.SheetRadHistorikkCreateManyInput => {
        const post = byggHistorikkPost(radType, rad, ctx.userId, naa);
        return {
          ...post,
          snapshot: { ...(post.snapshot as Prisma.JsonObject), hendelse: HISTORIKK_HENDELSE_GJENAAPNET },
        };
      };
      const tilbake = { attestertStatus: "pending", attestertAvUserId: null, attestertVed: null };
      await ctx.prismaTimer.$transaction(async (tx) => {
        await tx.sheetRadHistorikk.createMany({
          data: [
            ...timerRader.map((r) => merket("timer", r)),
            ...tilleggRader.map((r) => merket("tillegg", r)),
            ...maskinRader.map((r) => merket("maskin", r)),
          ],
        });
        await tx.sheetTimer.updateMany({ where: { id: { in: timerIder } }, data: tilbake });
        await tx.sheetTillegg.updateMany({ where: { id: { in: tilleggIder } }, data: tilbake });
        await tx.sheetMachine.updateMany({ where: { id: { in: maskinIder } }, data: tilbake });
        // Ferdig attestert sedel → sendt (tilbake i attestantens kø).
        await tx.dailySheet.updateMany({
          where: { id: { in: sheetIder }, status: "accepted" },
          data: { status: "sent", attestertVed: null, attestertAvUserId: null },
        });
        await tx.dailySheet.updateMany({ where: { id: { in: sheetIder } }, data: { updatedAt: naa } });
      });

      const sedler = await ctx.prismaTimer.dailySheet.findMany({
        where: { id: { in: sheetIder } },
        select: { id: true, organizationId: true, userId: true },
      });
      for (const sedel of sedler) {
        await prisma.activity.create({
          data: {
            actorUserId: ctx.userId,
            organizationId: sedel.organizationId,
            targetType: "DailySheet",
            targetId: sedel.id,
            action: "gjenaapne_rader",
            payload: {
              sedelEier: sedel.userId,
              timerIder: timerRader.filter((r) => r.sheetId === sedel.id).map((r) => r.id),
              tilleggIder: tilleggRader.filter((r) => r.sheetId === sedel.id).map((r) => r.id),
              maskinIder: maskinRader.filter((r) => r.sheetId === sedel.id).map((r) => r.id),
            },
          },
        });
      }
      return { antall: alle.length, sheetIder };
    }),

  // ============================================================================
  //  T7-2c1 — Firma-admin splitter én pending rad (2026-05-16)
  //
  //  Erstatter én pending rad (timer/tillegg/maskin) med N nye rader. Sum
  //  av nye rader må === original (Math.abs(diff) < 0.001). Original
  //  markeres "erstattet", nye rader får parentRadId = original.id.
  //  Maskin: kun timer sum-valideres; mengde distribueres fritt.
  //  Gates på tillattRedigerVedAttestering. Skriver Activity-rad med
  //  originalSnapshot + nyeSnapshot.
  // ============================================================================

  splittRad: protectedProcedure
    .input(splittRadInput)
    .mutation(async ({ ctx, input }) => {
      // 1) Hent original rad ut fra radType
      const original =
        input.radType === "timer"
          ? await ctx.prismaTimer.sheetTimer.findUnique({ where: { id: input.radId } })
          : input.radType === "tillegg"
            ? await ctx.prismaTimer.sheetTillegg.findUnique({ where: { id: input.radId } })
            : await ctx.prismaTimer.sheetMachine.findUnique({ where: { id: input.radId } });
      if (!original) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: `${input.radType}-rad ${input.radId} finnes ikke`,
        });
      }
      if (original.attestertStatus !== "pending") {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: `Rad har status "${original.attestertStatus}" — kun pending kan splittes`,
        });
      }

      // 2) Hent sedel for auth + status-sjekk
      const sheet = await ctx.prismaTimer.dailySheet.findUnique({
        where: { id: original.sheetId },
        select: {
          id: true,
          organizationId: true,
          status: true,
          userId: true,
          pauseMin: true,
          dato: true,
        },
      });
      if (!sheet) throw new TRPCError({ code: "NOT_FOUND" });

      // 3) Auth (B10, w5): attesteringsrett på originalens prosjekt og alle delenes prosjekt.
      await krevRettingVedAttestering(
        ctx.prismaTimer,
        ctx.userId,
        sheet,
        [
          original.projectId,
          ...input.nyeRader.map((r) => ("projectId" in r ? (r.projectId ?? null) : original.projectId)),
        ],
        input.radType === "tillegg" ? { tillegg: true, fravaer: false } : undefined,
      );
      await krevIkkeEgenSedel(ctx.userId, [sheet]);

      // 4) Gate: tillattRedigerVedAttestering må være på
      const setting = await ctx.prisma.organizationSetting.findUnique({
        where: { organizationId: sheet.organizationId },
        select: { tillattRedigerVedAttestering: true },
      });
      if (!setting?.tillattRedigerVedAttestering) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message:
            "Rediger ved attestering er ikke tillatt for dette firmaet. Slå på i innstillinger.",
        });
      }

      // 5) Sedel-status
      if (sheet.status !== "sent") {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: `Kun innsendte dagssedler kan splittes (status: ${sheet.status})`,
        });
      }

      // 6) Delt validerings-kjerne (P2, atferdsbevarende — flyttet fra steg
      //    6/6b/7 + maskin-kapasitet): firma-grense på nye projectId, org-
      //    validering av nye maskin-vehicleId, sum-validering, og maskin ≤
      //    arbeid post-state ved maskin-splitt.
      const originalSum =
        input.radType === "tillegg"
          ? Number((original as { antall: Prisma.Decimal }).antall)
          : Number((original as { timer: Prisma.Decimal }).timer);
      await validerSplittFelles(ctx.prismaTimer, input, sheet, {
        id: original.id,
        sum: originalSum,
        utenProsjekt: (original as { utenProsjekt?: boolean }).utenProsjekt === true,
      });

      // Kort-id (spec § 4.3): delene beholder originalens id når nøkkelen er lik; `egetKort`
      // gir ny id; ellers regel 3 (sikreKortId etter skrivingen). Reise likeså (§ 8.22 punkt 3).
      const splittKontekst = await lastSedelKortKontekst(ctx.prismaTimer, sheet.id);
      const splittKort = (del: {
        projectId?: string | null;
        byggeplassId?: string | null;
        externalCostObjectId?: string | null;
        egetKort?: boolean;
      }): string | null => {
        if (del.egetKort) return (original as { erReise?: boolean }).erReise ? null : randomUUID();
        return kortIdForSkriving(splittKontekst, {
          lagret: original as {
            kortId: string | null;
            projectId: string | null;
            byggeplassId: string | null;
            externalCostObjectId: string | null;
          },
          ny: {
            projectId: del.projectId ?? null,
            byggeplassId: del.byggeplassId ?? null,
            externalCostObjectId: del.externalCostObjectId ?? null,
          },
        });
      };
      // 8) Transaksjon: marker original "erstattet" + opprett nye med parentRadId
      const naa = new Date();
      // w15g (RETUR, gate 120): verdiene hver del fikk, pr. rad-id — «etter» i arbeiderens merke.
      const etterPrRad: Record<string, Record<string, string | number | null>> = {};
      if (input.radType === "timer") {
        // RETUR 1 (V20-S): er originalen bærer, flytt pausen til delraden som
        // krysser pausevinduet (PK5). Ikke bare re-utled hodet — da ville
        // delradenes timetall fortsatt bære fradraget skjult (P1).
        const originalPauseMin = (original as { pauseMin: number }).pauseMin;
        const andreRader = await ctx.prismaTimer.sheetTimer.findMany({
          where: {
            sheetId: sheet.id,
            attestertStatus: { not: "erstattet" },
            id: { not: original.id },
          },
          select: { fraTid: true, reiseRegel: true },
        });
        const { pauseVindu } = await hentPauseVinduForSedel(
          sheet.organizationId,
          sheet.dato,
          [...andreRader, ...input.nyeRader],
        );
        const splittPause = fordelPauseVedSplitt(
          input.nyeRader,
          originalPauseMin,
          pauseVindu,
        );
        // Invariant (RETUR punkt 2): Σ delrad.pauseMin = originalens pauseMin.
        const sumPause = splittPause.reduce((s, p) => s + p, 0);
        if (sumPause !== originalPauseMin) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: `Splitt bevarte ikke pausen (original ${originalPauseMin}, fordelt ${sumPause})`,
          });
        }
        await ctx.prismaTimer.$transaction(async (tx) => {
          const maskinFoer = await lesMaskinJobbTilstand(tx, ctx.prismaMaskin, sheet.id);
          // T7-2b-oppfølger (2026-07-13): MOVE originalen til historikk (INSERT
          // snapshot) + slett fra hovedtabellen i SAMME tx — ikke status="erstattet".
          await tx.sheetRadHistorikk.createMany({
            data: [byggHistorikkPost("timer", original, ctx.userId, naa)],
          });
          // Ordre d2a: første del oppdaterer originalen på stedet (samme id), så
          // maskiner og varer som sto på timeraden, står på første del. De andre
          // delene opprettes.
          for (let i = 0; i < input.nyeRader.length; i++) {
            const rad = input.nyeRader[i]!;
            const skriv = (data: Prisma.SheetTimerUncheckedCreateInput) =>
              i === 0
                ? tx.sheetTimer.update({ where: { id: original.id }, data })
                : tx.sheetTimer.create({ data });
            const lagret = await skriv({
                sheetId: sheet.id,
                lonnsartId: rad.lonnsartId,
                aktivitetId: rad.aktivitetId,
                // § 11.4: validerSplittFelles har løst flagget (uten prosjekt ⇔ fravær-del).
                projectId: rad.projectId ?? null,
                utenProsjekt: !rad.projectId,
                externalCostObjectId: rad.externalCostObjectId ?? null,
                byggeplassId: rad.byggeplassId ?? null,
                fraTid: rad.fraTid ?? null,
                tilTid: rad.tilTid ?? null,
                timer: rad.timer,
                // RETUR 1: bæreren flyttet til delraden i pausevinduet.
                pauseMin: splittPause[i] ?? 0,
                // T.10: split = samme arbeid → arv original-radens kostnadsbærer.
                // Allerede org-validert da originalen ble opprettet — ingen ny sjekk.
                vehicleId: (original as { vehicleId: string | null }).vehicleId ?? null,
                // w10a (A9): alle delene får originalens beskrivelse, som `delJobb` gjør.
                beskrivelse:
                  rad.beskrivelse !== undefined
                    ? rad.beskrivelse
                    : ((original as { beskrivelse: string | null }).beskrivelse ?? null),
                attestertStatus: "pending",
                parentRadId: original.id,
                // LAG 2: split = samme arbeid → arv hele reise-sporet (sporbarhet).
                ...arvReiseSpor(original as ReiseSporKilde),
                kortId: splittKort(rad),
            });
            etterPrRad[lagret.id] = korrigerbareVerdier("timer", lagret);
          }
          // PK6: hodet = Σ rad etter splitten (bumper updatedAt).
          await synkroniserHodePause(tx, sheet.id);
          // w9: kort-id før vakten, så delene vurderes i jobben de havner i.
          await sikreKortId(tx, sheet.id, { kontekst: splittKontekst });
          await krevIngenNyeMaskinBrudd(tx, ctx.prismaMaskin, sheet.id, maskinFoer);
        });
      } else if (input.radType === "tillegg") {
        const [, , ...nyeTillegg] = await ctx.prismaTimer.$transaction([
          // T7-2b-oppfølger (2026-07-13): MOVE originalen til historikk + slett
          // fra hovedtabellen i SAMME tx — ikke status="erstattet".
          ctx.prismaTimer.sheetRadHistorikk.createMany({
            data: [byggHistorikkPost("tillegg", original, ctx.userId, naa)],
          }),
          ctx.prismaTimer.sheetTillegg.delete({ where: { id: original.id } }),
          ...input.nyeRader.map((rad) =>
            ctx.prismaTimer.sheetTillegg.create({
              data: {
                sheetId: sheet.id,
                tilleggId: rad.tilleggId,
                projectId: rad.projectId,
                antall: rad.antall,
                kommentar: rad.kommentar ?? null,
                ...arvTilleggKort(rad, original as TilleggKortKilde),
                kortId: splittKort({ ...rad, ...arvTilleggKort(rad, original as TilleggKortKilde) }),
                attestertStatus: "pending",
                parentRadId: original.id,
              },
            }),
          ),
        ]);
        for (const t of nyeTillegg) etterPrRad[t.id] = korrigerbareVerdier("tillegg", t);
      } else {
        // Runde 7 (Kenneth: «Ja, arv timeraden»; «Del opp maskin» deler bare timer): delene
        // står på originalens timerad og får timeradens underprosjekt i samme prosjekt.
        const maskinDeler = await arvTimeradEcoForDeler(ctx.prismaTimer, original, input.nyeRader);
        // w9: maskin høyst jobbens arbeid sjekkes sist i transaksjonen.
        await ctx.prismaTimer.$transaction(async (tx) => {
          const maskinFoer = await lesMaskinJobbTilstand(tx, ctx.prismaMaskin, sheet.id);
          // T7-2b-oppfølger (2026-07-13): MOVE originalen til historikk + slett
          // fra hovedtabellen i SAMME tx — ikke status="erstattet".
          await tx.sheetRadHistorikk.createMany({
            data: [byggHistorikkPost("maskin", original, ctx.userId, naa)],
          });
          await tx.sheetMachine.delete({ where: { id: original.id } });
          for (const rad of maskinDeler) {
            const lagret = await tx.sheetMachine.create({
              data: {
                sheetId: sheet.id,
                vehicleId: rad.vehicleId,
                projectId: rad.projectId,
                externalCostObjectId: rad.externalCostObjectId ?? null,
                byggeplassId: rad.byggeplassId ?? null,
                fraTid: rad.fraTid ?? null,
                tilTid: rad.tilTid ?? null,
                timer: rad.timer,
                mengde: rad.mengde ?? null,
                enhet: rad.enhet ?? null,
                attestertStatus: "pending",
                parentRadId: original.id,
                // Ordre d2a: delene står på samme timerad som originalen.
                sheetTimerId: (original as { sheetTimerId: string | null }).sheetTimerId ?? null,
                kortId: splittKort(rad),
              },
            });
            etterPrRad[lagret.id] = korrigerbareVerdier("maskin", lagret);
          }
          // w9: kort-id før vakten, så delene vurderes i jobben de havner i.
          await sikreKortId(tx, sheet.id, { kontekst: splittKontekst });
          await krevIngenNyeMaskinBrudd(tx, ctx.prismaMaskin, sheet.id, maskinFoer);
        });
      }

      // F4-1d: bump sedelens updatedAt så de nye split-radene når mobil pull.
      await touchSedel(ctx.prismaTimer, sheet.id);
      // Kort-id: regel 3 for deler uten arvet id.
      await sikreKortId(ctx.prismaTimer, sheet.id, { kontekst: splittKontekst });

      // 9) Activity-log med snapshots
      const originalSnapshot =
        input.radType === "timer"
          ? snapshotTimer(original as TimerRow)
          : input.radType === "tillegg"
            ? snapshotTillegg(original as TilleggRow)
            : snapshotMaskin(original as MaskinRow);
      await prisma.activity.create({
        data: {
          actorUserId: ctx.userId,
          organizationId: sheet.organizationId,
          targetType: "DailySheet",
          targetId: sheet.id,
          action: "splitt_rad",
          payload: {
            radType: input.radType,
            antallNye: input.nyeRader.length,
            sedelEier: sheet.userId,
            originalSnapshot,
            nyeSnapshot: input.nyeRader,
            etterPrRad,
          },
        },
      });

      return {
        radType: input.radType,
        antallNye: input.nyeRader.length,
      };
    }),

  // ============================================================================
  //  splittRadEier — ARBEIDER splitter egen rad i draft/returned (P2).
  //  Autorisasjon: sheet.userId === ctx.userId (eier, ALDRI rolle-basert).
  //  Status: kun draft/returned — avvises server-side (ikke bare UI-skjuling).
  //  Semantikk: ren utkast-redigering — SLETT original + opprett N plain rader
  //  (ingen erstattet/parentRadId/Activity; en draft/returnert rad har ingen
  //  attesterings-audit å bevare — speiler fjernTimerRad + tilfoyTimerRad).
  //  Deler validerings-kjernen (validerSplittFelles) med leder-splittRad.
  // ============================================================================
  splittRadEier: protectedProcedure
    .input(splittRadInput)
    .mutation(async ({ ctx, input }) => {
      // 1) Hent original rad ut fra radType
      const original =
        input.radType === "timer"
          ? await ctx.prismaTimer.sheetTimer.findUnique({ where: { id: input.radId } })
          : input.radType === "tillegg"
            ? await ctx.prismaTimer.sheetTillegg.findUnique({ where: { id: input.radId } })
            : await ctx.prismaTimer.sheetMachine.findUnique({ where: { id: input.radId } });
      if (!original) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: `${input.radType}-rad ${input.radId} finnes ikke`,
        });
      }

      // 2) Hent sedel for auth + status-sjekk
      const sheet = await ctx.prismaTimer.dailySheet.findUnique({
        where: { id: original.sheetId },
        select: {
          id: true,
          organizationId: true,
          status: true,
          userId: true,
          pauseMin: true,
          dato: true,
        },
      });
      if (!sheet) throw new TRPCError({ code: "NOT_FOUND" });

      // 3) Auth: KUN eier av sedelen (aldri rolle-/admin-basert — arbeider
      //    redigerer eget utkast).
      if (sheet.userId !== ctx.userId) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Kun eier av dagsseddelen kan splitte egne rader",
        });
      }

      // 4) Status: kun draft/returned. Server-side avvisning (ikke bare
      //    UI-skjuling av knappen).
      if (!erRedigerbar(sheet.status)) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: `Kun utkast/returnerte dagssedler kan splittes av eier (status: ${sheet.status})`,
        });
      }
      krevIkkeLaast([original]); // W-B93: arbeideren deler ikke en attestert linje

      // 5) Delt validerings-kjerne (samme som leder-splittRad).
      const originalSum =
        input.radType === "tillegg"
          ? Number((original as { antall: Prisma.Decimal }).antall)
          : Number((original as { timer: Prisma.Decimal }).timer);
      await validerSplittFelles(ctx.prismaTimer, input, sheet, {
        id: original.id,
        sum: originalSum,
        utenProsjekt: (original as { utenProsjekt?: boolean }).utenProsjekt === true,
      });
      // Runde 24 steg 8: eierens nye deler — medlem eller internt prosjekt.
      await verifiserArbeiderProsjekter(ctx.userId, sheet.userId, (input.nyeRader as { projectId?: string | null }[]).map((r) => r.projectId), sheet.organizationId);

      // Kort-id (spec § 4.3): delene beholder originalens id når nøkkelen er lik; `egetKort`
      // gir ny id; ellers regel 3 (sikreKortId etter skrivingen). Reise likeså (§ 8.22 punkt 3).
      const splittKontekst = await lastSedelKortKontekst(ctx.prismaTimer, sheet.id);
      const splittKort = (del: {
        projectId?: string | null;
        byggeplassId?: string | null;
        externalCostObjectId?: string | null;
        egetKort?: boolean;
      }): string | null => {
        if (del.egetKort) return (original as { erReise?: boolean }).erReise ? null : randomUUID();
        return kortIdForSkriving(splittKontekst, {
          lagret: original as {
            kortId: string | null;
            projectId: string | null;
            byggeplassId: string | null;
            externalCostObjectId: string | null;
          },
          ny: {
            projectId: del.projectId ?? null,
            byggeplassId: del.byggeplassId ?? null,
            externalCostObjectId: del.externalCostObjectId ?? null,
          },
        });
      };
      // 6) Transaksjon: SLETT original + opprett N plain rader. Radene speiler
      //    tilfoy*-radene (ingen attestertStatus/parentRadId satt → skjema-
      //    default, identisk med normalt tillagte draft-rader).
      let vareIkkeFlyttet = false;
      if (input.radType === "timer") {
        // RETUR 1 (V20-S): samme bærer-flytting som leder-splittRad — pausen
        // følger delraden som krysser pausevinduet (PK5), ikke bare hodet.
        const originalPauseMin = (original as { pauseMin: number }).pauseMin;
        const andreRader = await ctx.prismaTimer.sheetTimer.findMany({
          where: {
            sheetId: sheet.id,
            attestertStatus: { not: "erstattet" },
            id: { not: original.id },
          },
          select: { fraTid: true, reiseRegel: true },
        });
        const { pauseVindu } = await hentPauseVinduForSedel(
          sheet.organizationId,
          sheet.dato,
          [...andreRader, ...input.nyeRader],
        );
        const splittPause = fordelPauseVedSplitt(
          input.nyeRader,
          originalPauseMin,
          pauseVindu,
        );
        const sumPause = splittPause.reduce((s, p) => s + p, 0);
        if (sumPause !== originalPauseMin) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: `Splitt bevarte ikke pausen (original ${originalPauseMin}, fordelt ${sumPause})`,
          });
        }
        // Runde 8: koblede rader og reiser fordeles på delene. Uten `fordeling` (eldre klient)
        // står alt på del 1 som før, og arven (runde 6/7) gir dem del 1s underprosjekt.
        const timerOriginal = original as DelOppTimerOriginal & {
          byggeplassId: string | null;
          externalCostObjectId: string | null;
        };
        const delOpp = await lagDelOppFordeling(ctx, timerOriginal, sheet.organizationId, input.nyeRader, input.fordeling);
        const delIder: string[] = [];
        let maskinPrDel = new Map<string, Map<number, string>>();
        await ctx.prismaTimer.$transaction(async (tx) => {
          const maskinFoer = await lesMaskinJobbTilstand(tx, ctx.prismaMaskin, sheet.id);
          // Ordre d2a: første del oppdaterer originalen på stedet (samme id), så
          // maskiner og varer som sto på timeraden, står på første del. De andre
          // delene opprettes.
          for (let i = 0; i < input.nyeRader.length; i++) {
            const rad = input.nyeRader[i]!;
            const skriv = (data: Prisma.SheetTimerUncheckedCreateInput) =>
              i === 0
                ? tx.sheetTimer.update({ where: { id: original.id }, data })
                : tx.sheetTimer.create({ data });
            const skrevet = await skriv({
                sheetId: sheet.id,
                lonnsartId: rad.lonnsartId,
                aktivitetId: rad.aktivitetId,
                // § 11.4: validerSplittFelles har løst flagget (uten prosjekt ⇔ fravær-del).
                projectId: rad.projectId ?? null,
                utenProsjekt: !rad.projectId,
                externalCostObjectId: rad.externalCostObjectId ?? null,
                byggeplassId: rad.byggeplassId ?? null,
                fraTid: rad.fraTid ?? null,
                tilTid: rad.tilTid ?? null,
                timer: rad.timer,
                // RETUR 1: bæreren flyttet til delraden i pausevinduet.
                pauseMin: splittPause[i] ?? 0,
                // Split = samme arbeid → arv original-radens kostnadsbærer.
                vehicleId:
                  (original as { vehicleId: string | null }).vehicleId ?? null,
                // LAG 2: arv hele reise-sporet (samme arbeid → samme spor).
                ...arvReiseSpor(original as ReiseSporKilde),
                // RETUR 2 (c), Kenneth 2026-11-28 «timerader ble registrert uten å beskrivelse»:
                // alle delene får originalens beskrivelse, som `splittRad` (w10a A9) og `delJobb`.
                beskrivelse:
                  rad.beskrivelse !== undefined
                    ? rad.beskrivelse
                    : ((original as { beskrivelse: string | null }).beskrivelse ?? null),
                kortId: splittKort(rad),
            });
            delIder.push(skrevet.id);
          }
          // Runde 8: maskin, tillegg, utlegg og reise følger delene; arven gir dem delens
          // underprosjekt (runde 6/7) FØR kort-id, så regel 3 legger dem i delens kort.
          const skrevetDelOpp = await skrivDelOppTimer(tx, {
            organizationId: sheet.organizationId,
            original: timerOriginal,
            deler: input.nyeRader,
            delIder,
            lest: delOpp.lest,
            fordeling: delOpp.fordeling,
          });
          maskinPrDel = skrevetDelOpp.maskinPrDel;
          await arvTimeradEcoForTilleggUtlegg(tx, sheet.id);
          // PK6: hodet = Σ rad etter splitten (bumper updatedAt).
          await synkroniserHodePause(tx, sheet.id);
          // w9: kort-id før vakten, så delene vurderes i jobben de havner i.
          const { kortIdFor } = await sikreKortId(tx, sheet.id, { kontekst: splittKontekst });
          // (b) Reisen står i kortet til delen den hører til (også en reise ført som arbeidstid).
          // RETUR 2 (a): tillegg og utlegg likeså — som ved føring står de i timeradens kort;
          // uten dette ga radens egen byggeplass (ofte ingen) egne jobber hos leder.
          const delKort = (del: number) => kortIdFor.get(delIder[del]!) ?? null;
          const { reiseTilDel, tilleggTilDel, utleggTilDel } = skrevetDelOpp;
          for (const r of reiseTilDel) {
            const kortId = delKort(r.del);
            if (kortId) await tx.sheetTimer.update({ where: { id: r.id }, data: { kortId } });
          }
          for (const r of tilleggTilDel) {
            const kortId = delKort(r.del);
            if (kortId) await tx.sheetTillegg.update({ where: { id: r.id }, data: { kortId } });
          }
          for (const r of utleggTilDel) {
            const kortId = delKort(r.del);
            if (kortId) await tx.sheetUtlegg.update({ where: { id: r.id }, data: { kortId } });
          }
          if (reiseTilDel.length + tilleggTilDel.length + utleggTilDel.length > 0) await sikreKortId(tx, sheet.id);
          await krevIngenNyeMaskinBrudd(tx, ctx.prismaMaskin, sheet.id, maskinFoer);
        });
        vareIkkeFlyttet = await skrivDelOppVarer(ctx, {
          original: timerOriginal,
          deler: input.nyeRader,
          delIder,
          lest: delOpp.lest,
          fordeling: delOpp.fordeling,
          maskinPrDel,
        });
      } else if (input.radType === "tillegg") {
        await ctx.prismaTimer.$transaction([
          ctx.prismaTimer.sheetTillegg.delete({ where: { id: original.id } }),
          ...input.nyeRader.map((rad) =>
            ctx.prismaTimer.sheetTillegg.create({
              data: {
                sheetId: sheet.id,
                tilleggId: rad.tilleggId,
                projectId: rad.projectId,
                antall: rad.antall,
                kommentar: rad.kommentar ?? null,
                ...arvTilleggKort(rad, original as TilleggKortKilde),
                kortId: splittKort({ ...rad, ...arvTilleggKort(rad, original as TilleggKortKilde) }),
              },
            }),
          ),
        ]);
      } else {
        // Runde 7 (Kenneth: «Ja, arv timeraden»; «Del opp maskin» deler bare timer): delene
        // står på originalens timerad og får timeradens underprosjekt i samme prosjekt.
        const maskinDeler = await arvTimeradEcoForDeler(ctx.prismaTimer, original, input.nyeRader);
        await ctx.prismaTimer.$transaction(async (tx) => {
          const maskinFoer = await lesMaskinJobbTilstand(tx, ctx.prismaMaskin, sheet.id);
          await tx.sheetMachine.delete({ where: { id: original.id } });
          for (const rad of maskinDeler) {
            await tx.sheetMachine.create({
              data: {
                sheetId: sheet.id,
                vehicleId: rad.vehicleId,
                projectId: rad.projectId,
                externalCostObjectId: rad.externalCostObjectId ?? null,
                byggeplassId: rad.byggeplassId ?? null,
                fraTid: rad.fraTid ?? null,
                tilTid: rad.tilTid ?? null,
                timer: rad.timer,
                mengde: rad.mengde ?? null,
                enhet: rad.enhet ?? null,
                // Ordre d2a: delene står på samme timerad som originalen.
                sheetTimerId: (original as { sheetTimerId: string | null }).sheetTimerId ?? null,
                kortId: splittKort(rad),
              },
            });
          }
          // w9: kort-id før vakten, så delene vurderes i jobben de havner i.
          await sikreKortId(tx, sheet.id, { kontekst: splittKontekst });
          await krevIngenNyeMaskinBrudd(tx, ctx.prismaMaskin, sheet.id, maskinFoer);
        });
      }

      // F4-1d: bump sedelens updatedAt så de nye split-radene når mobil pull.
      await touchSedel(ctx.prismaTimer, sheet.id);
      // Kort-id: regel 3 for deler uten arvet id.
      await sikreKortId(ctx.prismaTimer, sheet.id, { kontekst: splittKontekst });

      return { radType: input.radType, antallNye: input.nyeRader.length, vareIkkeFlyttet };
    }),

  // @deprecated Thin wrapper — kaller attesterRader for alle pending-rader på sedelen.
  // Beholdes for bakoverkompatibilitet (mobil-app pre-T7-2b1). Fjernes 1 uke etter
  // at klient-migrering er deployet til prod.
  attester: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      const sheet = await ctx.prismaTimer.dailySheet.findUnique({
        where: { id: input.id },
        // ORDRE 2 STEG 1: dato/userId/organizationId trengs til uke-grunnlaget.
        select: {
          status: true,
          dato: true,
          userId: true,
          organizationId: true,
        },
      });
      if (!sheet) throw new TRPCError({ code: "NOT_FOUND" });
      if (sheet.status !== "sent") {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: `Kun innsendte dagssedler kan attesteres (status: ${sheet.status})`,
        });
      }

      // V19.5 (A-4): samme overlapp-blokk som attesterRader (denne er thin-wrapper,
      // men vakten speiles her så begge veiene er dekket — M13).
      await krevIngenUavklartOverlapp(ctx.prismaTimer, [input.id]);

      const [timer, tillegg, maskin] = await Promise.all([
        ctx.prismaTimer.sheetTimer.findMany({
          where: { sheetId: input.id, attestertStatus: "pending" },
          select: { id: true },
        }),
        ctx.prismaTimer.sheetTillegg.findMany({
          where: { sheetId: input.id, attestertStatus: "pending" },
          select: { id: true },
        }),
        ctx.prismaTimer.sheetMachine.findMany({
          where: { sheetId: input.id, attestertStatus: "pending" },
          select: { id: true },
        }),
      ]);

      // Delegér til ny mutation-logikk via direkte funksjonskall ville krevd
      // ekstrahert helper; for å holde diff'en mindre, gjentar vi minimal
      // valideringslogikk her — autorisering og snapshot gjøres samme måte
      // som attesterRader.
      const timerRader = await ctx.prismaTimer.sheetTimer.findMany({
        where: { id: { in: timer.map((r) => r.id) } },
        include: { lonnsart: true, aktivitet: true },
      });
      const tilleggRader = await ctx.prismaTimer.sheetTillegg.findMany({
        where: { id: { in: tillegg.map((r) => r.id) } },
        include: { tillegg: true },
      });
      const maskinRader = await ctx.prismaTimer.sheetMachine.findMany({
        where: { id: { in: maskin.map((r) => r.id) } },
      });

      const alle = [...timerRader, ...tilleggRader, ...maskinRader];
      if (alle.length === 0) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "Ingen rader å attestere på sedelen",
        });
      }

      // § 11.4/F1: rad uten prosjekt (null) avgjøres av fraværsregelen med sedelens prosjekter;
      // V4: tillegg uten prosjekt av sedelens attestant eller firma-admin.
      const prosjekterPaaSedel =
        (await prosjekterPaaSedler(ctx.prismaTimer, [input.id])).get(input.id) ?? [];
      const reiseUtenProsjekt = utenProsjektArtForRader(timerRader) === "reise";
      await krevAttesteringsrett(
        ctx.userId,
        attesteringsRaderForSedel(
          sheet.organizationId,
          { timer: timerRader, tillegg: tilleggRader, maskin: maskinRader },
          prosjekterPaaSedel,
          reiseUtenProsjekt,
        ),
      );
      await krevIkkeEgenSedel(ctx.userId, [{ id: input.id, userId: sheet.userId, organizationId: sheet.organizationId }]);

      // B10 (F9 = A): dato i brudd attesteres ikke — uansett hvilke rader som er
      // pending. Fravær som alt er attestert, kan komme i brudd når arbeid føres
      // senere (N5); sperren må derfor se hele datoen. Normen slås bare opp når
      // datoen har fravær med tak (`krevIngenNormtakBrudd`).
      await krevIngenNormtakBrudd(ctx.prismaTimer, [
        { id: input.id, organizationId: sheet.organizationId, dato: sheet.dato },
      ]);

      const naa = new Date();

      // ORDRE 2 STEG 1: uke-nivå overtidsgrunnlag for etterprøvbart snapshot.
      // Enkelt-sedel → én beregning. null hvis org mangler (defensivt).
      const settAttestert = await kanSetteDagenAttestert(ctx, sheet.organizationId, new Map());
      const ukeGrunnlag: Overtidsgrunnlag | null = sheet.organizationId
        ? await byggUkeOvertidsgrunnlag(
            ctx.prismaTimer,
            sheet.organizationId,
            sheet.userId,
            sheet.dato,
          )
        : null;

      await ctx.prismaTimer.$transaction([
        ...timerRader.map((rad) =>
          ctx.prismaTimer.sheetTimer.update({
            where: { id: rad.id },
            data: {
              attestertStatus: "attestert",
              attestertAvUserId: ctx.userId,
              attestertVed: naa,
              attestertSnapshot: {
                lonnsartId: rad.lonnsart.id,
                kode: rad.lonnsart.kode,
                navn: rad.lonnsart.navn,
                type: rad.lonnsart.type,
                prisMotKunde: rad.lonnsart.prisMotKunde?.toString() ?? null,
                internkostnad: rad.lonnsart.internkostnad?.toString() ?? null,
                sats: rad.lonnsart.sats?.toString() ?? null,
                satsEnhet: rad.lonnsart.satsEnhet,
                aktivitetId: rad.aktivitet.id,
                aktivitetKode: rad.aktivitet.kode,
                aktivitetNavn: rad.aktivitet.navn,
                // ORDRE 2 STEG 1: etterprøvbart overtidsgrunnlag (uke-nivå).
                overtidsgrunnlag: ukeGrunnlag as unknown as Prisma.InputJsonValue,
                attestertVed: naa.toISOString(),
              },
            },
          }),
        ),
        ...tilleggRader.map((rad) =>
          ctx.prismaTimer.sheetTillegg.update({
            where: { id: rad.id },
            data: {
              attestertStatus: "attestert",
              attestertAvUserId: ctx.userId,
              attestertVed: naa,
              attestertSnapshot: {
                tilleggId: rad.tillegg.id,
                kode: rad.tillegg.kode,
                navn: rad.tillegg.navn,
                type: rad.tillegg.type,
                prisMotKunde: rad.tillegg.prisMotKunde?.toString() ?? null,
                internkostnad: rad.tillegg.internkostnad?.toString() ?? null,
                attestertVed: naa.toISOString(),
              },
            },
          }),
        ),
        ...maskinRader.map((rad) =>
          ctx.prismaTimer.sheetMachine.update({
            where: { id: rad.id },
            data: {
              attestertStatus: "attestert",
              attestertAvUserId: ctx.userId,
              attestertVed: naa,
              attestertSnapshot: {
                vehicleId: rad.vehicleId,
                timer: rad.timer.toString(),
                mengde: rad.mengde !== null ? rad.mengde.toString() : null,
                enhet: rad.enhet,
                attestertVed: naa.toISOString(),
              },
            },
          }),
        ),
        // B118 leveranse 2: i to trinn setter bare lønnsansvarlig dagen «accepted»; ellers står
        // den «Klar for lønn» (samme regel som `utforAttesterRader`).
        settAttestert
          ? ctx.prismaTimer.dailySheet.update({
              where: { id: input.id },
              data: {
                status: "accepted",
                attestertAvUserId: ctx.userId,
                attestertVed: naa,
              },
            })
          : ctx.prismaTimer.dailySheet.update({ where: { id: input.id }, data: { updatedAt: naa } }),
      ]);

      return ctx.prismaTimer.dailySheet.findUniqueOrThrow({
        where: { id: input.id },
      });
    }),

  // R33-L del B: den ene returveien — hele dagen, attesterte linjer åpnes (`returnerHeleDagen`).
  returner: protectedProcedure
    .input(
      z.object({
        id: z.string().uuid(),
        kommentar: z.string().min(1).max(2000),
      }),
    )
    .mutation(({ ctx, input }) => returnerHeleDagen(ctx, input.id, input.kommentar)),

  // ============================================================================
  //  Mobil offline-sync (Runde 2)
  // ============================================================================

  /**
   * Pull: hent alle dagssedler for innlogget bruker som er endret etter
   * gitt timestamp. Brukes ved app-oppstart, ved nett-gjenkomst og ved
   * pull-to-refresh på mobil.
   *
   * Returnerer fulle sedler med rader (timer + tillegg) — mobil overskriver
   * lokal kopi så lenge lokal har syncStatus="synced". Hvis lokal har
   * "pending"-endringer, markeres lokal "conflict" (server-wins-regel).
   */
  hentEndringerSiden: protectedProcedure
    .input(
      z.object({
        sistSynkronisert: z.string().optional(), // ISO timestamp eller undefined for full pull
        // Begrens til siste N dager hvis full pull, for å unngå å laste hele historikken
        maksDagerTilbake: z.number().int().min(1).max(365).default(90),
        // Valgt/innlogget firma (Kenneth-vedtak 2026-10-09). Utelatt → egen org.
        organizationId: z.string().uuid().optional(),
      }),
    )
    .query(async ({ ctx, input }) => {
      const orgId = await resolverOrgFraInput(ctx.userId, input.organizationId);
      await krevTimerAktivert(orgId);

      const sistSynk = input.sistSynkronisert
        ? new Date(input.sistSynkronisert)
        : null;

      // Full pull (ingen sistSynk): hent kun nyere enn maksDagerTilbake
      const minDato = new Date();
      minDato.setDate(minDato.getDate() - input.maksDagerTilbake);

      const where: Prisma.DailySheetWhereInput = {
        organizationId: orgId,
        userId: ctx.userId,
        ...(sistSynk
          ? { updatedAt: { gt: sistSynk } }
          : { dato: { gte: minDato } }),
      };

      // ORDRE 1a: autoritativt id-sett for delete-propagering server→mobil.
      // Serveren enumererer ALLE levende sedler i et EKSPLISITT intervall
      // (dato >= minDato, uavhengig av updatedAt-cursoren) og sender intervallet
      // med i svaret. Klienten sletter kun lokale sedler INNENFOR intervallet som
      // mangler her (vakt 1), aldri pending/avvist (vakt 2). `where`-grenene over
      // (inkrementell updatedAt vs. full dato) gjør at klienten IKKE trygt kan
      // utlede vinduet selv — derfor er `slettevindu` autoritativt fra serveren.
      const slettevindu = {
        fraDato: minDato.toISOString().slice(0, 10),
        tilDato: null as string | null,
      };
      const levendeSedler = await ctx.prismaTimer.dailySheet.findMany({
        where: { organizationId: orgId, userId: ctx.userId, dato: { gte: minDato } },
        select: { id: true, clientUuid: true },
      });

      const sedler = await ctx.prismaTimer.dailySheet.findMany({
        where,
        include: {
          // T7-2b-oppfølger (2026-07-13): rulleringsvern — filtrer bort
          // "erstattet"-rader (samme filter som aktiv-helper 394/403 + web-
          // attestering 1835-1837). No-op etter migreringen som FLYTTER dem til
          // historikk, men hindrer at gamle rader lekker ×N til mobil-pull.
          timer: { where: { attestertStatus: { not: "erstattet" } } },
          tillegg: { where: { attestertStatus: { not: "erstattet" } } },
          maskiner: { where: { attestertStatus: { not: "erstattet" } } },
          // U4: utlegg har ikke attestertStatus (U1-modell) → intet filter.
          utlegg: true,
        },
        orderBy: { updatedAt: "desc" },
      });

      // Funn #2: vedlegg har svak FK (ingen @relation) → kan ikke include-es.
      // Hent metadata separat for alle tillegg-rader og grupper per rad-id.
      const alleTilleggIder = sedler.flatMap((s) => s.tillegg.map((tl) => tl.id));
      const alleVedlegg = alleTilleggIder.length
        ? await ctx.prismaTimer.sheetTilleggVedlegg.findMany({
            where: { sheetTilleggId: { in: alleTilleggIder } },
            orderBy: { createdAt: "asc" },
          })
        : [];
      const vedleggPerRad = new Map<string, typeof alleVedlegg>();
      for (const v of alleVedlegg) {
        const liste = vedleggPerRad.get(v.sheetTilleggId) ?? [];
        liste.push(v);
        vedleggPerRad.set(v.sheetTilleggId, liste);
      }

      // U4: samme mønster for utlegg-kvitteringer (svak FK, hentes separat).
      const alleUtleggIder = sedler.flatMap((s) => s.utlegg.map((u) => u.id));
      const alleUtleggVedlegg = alleUtleggIder.length
        ? await ctx.prismaTimer.sheetUtleggVedlegg.findMany({
            where: { sheetUtleggId: { in: alleUtleggIder } },
            orderBy: { createdAt: "asc" },
          })
        : [];
      const utleggVedleggPerRad = new Map<string, typeof alleUtleggVedlegg>();
      for (const v of alleUtleggVedlegg) {
        const liste = utleggVedleggPerRad.get(v.sheetUtleggId) ?? [];
        liste.push(v);
        utleggVedleggPerRad.set(v.sheetUtleggId, liste);
      }

      // V19 (A-7, V19.7b): KUN antall forslag pr. sedel — ALDRI forslags-radene i
      // pull-responsen (M15: ingen lønnsleser ser forslaget). Sammen med
      // konfliktVentendeSiden på hodet lar dette mobilens pull-vakt (B-3b) skille
      // «valget tatt på PC» (felt=null ∧ antall=0) fra en ventende overlapp.
      const forslagPerSedel = new Map<string, number>();
      if (sedler.length > 0) {
        const forslagTellinger = await ctx.prismaTimer.sheetTimerForslag.groupBy({
          by: ["sheetId"],
          where: { sheetId: { in: sedler.map((s) => s.id) } },
          _count: { _all: true },
        });
        for (const t of forslagTellinger) {
          forslagPerSedel.set(t.sheetId, t._count._all);
        }
      }

      // M2 (Kenneth 2026-12-02 «Vi mangler dette på telefon»): «Korrigert av» pr. linje, som PC-ens
      // merke (B73). Bare egne sedler (where over: userId = ctx.userId) → isolasjon som `hentMedId`.
      // Batchet: et fast antall spørringer uansett antall dager.
      const korrigeringerPrSedel = await hentKorrigeringerForSedler(
        { prisma: ctx.prisma, prismaTimer: ctx.prismaTimer, prismaMaskin: ctx.prismaMaskin },
        orgId,
        sedler.map((s) => ({
          id: s.id,
          userId: s.userId,
          organizationId: s.organizationId,
          timer: s.timer,
          tillegg: s.tillegg,
          maskiner: s.maskiner,
        })),
      );
      // Nytt felt på linjen; eldre app leser det ikke. Navn + tidspunkt, aldri e-post.
      const korrigertAv = (sedelId: string, radType: "timer" | "tillegg" | "maskin", radId: string) => {
        const k = korrigeringerPrSedel.get(sedelId)?.get(`${radType}:${radId}`);
        return k ? { navn: k.avNavn, ved: k.ved.toISOString() } : null;
      };

      return {
        serverTid: new Date().toISOString(),
        // ORDRE 1a: intervallet id-settet gjelder for + de levende sedlene i det.
        slettevindu,
        levendeSedler,
        sedler: sedler.map((s) => ({
          id: s.id,
          clientUuid: s.clientUuid,
          userId: s.userId,
          organizationId: s.organizationId,
          // T.1 (2026-05-11): projectId på rad-nivå — proxy via første rad.
          // § 11.4: første rad MED prosjekt (en fraværsrad uten prosjekt først skal ikke gi null).
          projectId:
            s.timer.find((t) => t.projectId)?.projectId ?? s.maskiner[0]?.projectId ?? null,
          aktivitetId: s.aktivitetId,
          avdelingId: s.avdelingId,
          byggeplassId: s.byggeplassId,
          dato: s.dato.toISOString().slice(0, 10),
          startAt: s.startAt?.toISOString() ?? null,
          endAt: s.endAt?.toISOString() ?? null,
          pauseMin: s.pauseMin,
          sluttTidKilde: s.sluttTidKilde,
          status: s.status,
          beskrivelse: s.beskrivelse,
          lederKommentar: s.lederKommentar,
          attestertVed: s.attestertVed?.toISOString() ?? null,
          // V19 (A-7, V19.7b): overlapp-tilstand på HODET (aldri radene). Mobilen
          // slipper lokal conflict KUN når konfliktVentendeSiden=null ∧
          // antallForslag=0 (valget tatt på PC); ellers består M8.
          konfliktVentendeSiden: s.konfliktVentendeSiden?.toISOString() ?? null,
          antallForslag: forslagPerSedel.get(s.id) ?? 0,
          // LAG 2 (L2-B TILLEGG 1): norm-sporet følger sedelen tilbake til mobil,
          // så en pull ikke sletter normStatus/normSnapshot telefonen skrev.
          normStatus: s.normStatus,
          normSnapshot: s.normSnapshot,
          updatedAt: s.updatedAt.toISOString(),
          // T7-3b1 (2026-05-14): expose projectId per rad så mobil kan lagre
          // per-rad-attribusjon offline. Tidligere proxyet vi via første rad
          // til sedel-nivå (sedelProjectId over) — den feltet beholdes for
          // bakoverkompatibilitet med pre-T7-3b1-klienter.
          // T4-d (2026-05-16): expose fraTid/tilTid per timer/maskin-rad.
          timer: s.timer.map((t) => ({
            id: t.id,
            projectId: t.projectId,
            // Fraværskortet (spec § 11.3): uten feltet faller telefonen tilbake til sedelens
            // prosjekt (`""`) og lagrer en rad uten prosjekt som prosjektrad (målt 2026-12-06).
            utenProsjekt: t.utenProsjekt,
            // V19.9.1 (A'-6): radversjonen (ISO-ms) så mobilen lagrer server_versjon
            // og sender den tilbake i syncBatch. Forslagsrader tas ALDRI med (M15).
            updatedAt: t.updatedAt.toISOString(),
            // F3: per-rad byggeplass i pull-respons så mobil kan speile override.
            byggeplassId: t.byggeplassId,
            lonnsartId: t.lonnsartId,
            aktivitetId: t.aktivitetId,
            externalCostObjectId: t.externalCostObjectId,
            vehicleId: t.vehicleId,
            timer: Number(t.timer),
            fraTid: t.fraTid,
            tilTid: t.tilTid,
            beskrivelse: t.beskrivelse,
            // F5: per-rad matpause-bærer i pull-respons så mobil kan speile den.
            pauseMin: t.pauseMin,
            // LAG 2 (L2-B TILLEGG 1): reise-sporet MÅ returneres i pull, ellers
            // nuller mobilens rad-erstatning (delete+reinsert) K5-sporet som
            // telefonen skrev og serveren lagret — samme feilklasse som :4734.
            // Mobilen skiller «felt mangler» (gammel klient/server) fra null.
            erReise: t.erReise,
            reiseRetning: t.reiseRetning,
            reiseOppmotestedId: t.reiseOppmotestedId,
            reiseKjoretidMin: t.reiseKjoretidMin,
            reiseAvstandM: t.reiseAvstandM,
            reiseKilde: t.reiseKilde,
            reiseRegel: t.reiseRegel,
            tidKilde: t.tidKilde,
            reiseAvvik: t.reiseAvvik,
            // Kort-id (spec § 4.1): telefonen får serverens id på rader ført på web.
            kortId: t.kortId,
            // M2: linjas status (pending|attestert|returnert) og «Korrigert av» til telefonen.
            attestertStatus: t.attestertStatus,
            korrigertAv: korrigertAv(s.id, "timer", t.id),
          })),
          tillegg: s.tillegg.map((tl) => ({
            id: tl.id,
            projectId: tl.projectId,
            tilleggId: tl.tilleggId,
            antall: Number(tl.antall),
            kommentar: tl.kommentar,
            // Prosjektkortet: kortets byggeplass (null = arv) og underprosjekt.
            byggeplassId: tl.byggeplassId,
            externalCostObjectId: tl.externalCostObjectId,
            // Kort-id (spec § 4.1): telefonen får serverens id på rader ført på web.
            kortId: tl.kortId,
            // M2: linjas status og «Korrigert av».
            attestertStatus: tl.attestertStatus,
            korrigertAv: korrigertAv(s.id, "tillegg", tl.id),
            // Funn #2: kvittering-vedlegg per tillegg-rad (metadata).
            vedlegg: (vedleggPerRad.get(tl.id) ?? []).map((v) => ({
              id: v.id,
              fileUrl: v.fileUrl,
              fileName: v.fileName,
              mimeType: v.mimeType,
              fileSize: v.fileSize,
            })),
          })),
          maskiner: s.maskiner.map((m) => ({
            id: m.id,
            projectId: m.projectId,
            externalCostObjectId: m.externalCostObjectId,
            // ORDRE 36b: maskinens byggeplass (kortet) — mobil skriver den lokalt.
            byggeplassId: m.byggeplassId,
            // Del B pkt 1: returner koblingen så mobil beholder den ved pull.
            sheetTimerId: m.sheetTimerId,
            vehicleId: m.vehicleId,
            timer: Number(m.timer),
            mengde: m.mengde !== null ? Number(m.mengde) : null,
            enhet: m.enhet,
            fraTid: m.fraTid,
            tilTid: m.tilTid,
            // Kort-id (spec § 4.1): telefonen får serverens id på rader ført på web.
            kortId: m.kortId,
            // M2: linjas status og «Korrigert av».
            attestertStatus: m.attestertStatus,
            korrigertAv: korrigertAv(s.id, "maskin", m.id),
          })),
          // U4: utlegg-rader + kvittering-vedlegg. `foertVed` = createdAt (radens
          // føringstidspunkt, ikke synk-tid) så mobil beholder det reviderbare
          // stempelet. ordningVedFoering er immutabelt — mobil viser, endrer ikke.
          utlegg: s.utlegg.map((u) => ({
            id: u.id,
            projectId: u.projectId,
            expenseCategoryId: u.expenseCategoryId,
            belop: u.belop !== null ? Number(u.belop) : null,
            kommentar: u.kommentar,
            ordningVedFoering: u.ordningVedFoering,
            foertVed: u.createdAt.toISOString(),
            byggeplassId: u.byggeplassId,
            externalCostObjectId: u.externalCostObjectId,
            // Kort-id (spec § 4.1): telefonen får serverens id på rader ført på web.
            kortId: u.kortId,
            vedlegg: (utleggVedleggPerRad.get(u.id) ?? []).map((v) => ({
              id: v.id,
              fileUrl: v.fileUrl,
              fileName: v.fileName,
              mimeType: v.mimeType,
              fileSize: v.fileSize,
            })),
          })),
        })),
      };
    }),

  /**
   * Push: batch-upsert fra mobil. Tar en array av lokale dagssedler med
   * tilhørende rader. Hver seddel kjøres i sin egen $transaction —
   * resultater er uavhengige per seddel.
   *
   * Returnerer Array<{clientUuid, resultat, serverData?, feilmelding?}>:
   *   - "ok"       — opprettet eller oppdatert OK
   *   - "conflict" — server-versjonen er låst (accepted) eller nyere — server-wins
   *   - "feilet"   — andre feil (validering, FK-brudd, transient)
   *
   * Ingen rollback på tvers av sedler — én korrupt seddel blokkerer ikke
   * de andre. Mobil håndterer hver seddel separat basert på resultat.
   */
  syncBatch: protectedProcedure
    .input(
      z.object({
        sedler: z.array(
          z.object({
            clientUuid: z.string().uuid(),
            // F4-4 (2026-07-11): sedel-nivå projectId er en fallback-shim (T.1:
            // rad-nivå er kanon). Var påkrevd `.uuid()` → en tom/plassholder-
            // sedel som sendte "" (pull-plassholder `serverSedel.projectId ?? ""`)
            // fikk Zod til å avvise HELE batchen (poison) før prosedyren kjørte.
            // Tåler "" (#37-klient), null (#38) og undefined → normaliser til
            // null. Ekte ugyldig ikke-uuid-streng avvises fortsatt.
            projectId: z
              .union([z.string().uuid(), z.literal("")])
              .nullable()
              .optional()
              .transform((v) => v || null),
            aktivitetId: z.string().uuid(),
            avdelingId: z.string().uuid().nullable().optional(),
            byggeplassId: z.string().uuid().nullable().optional(),
            dato: z.string(), // ISO YYYY-MM-DD
            startAt: z.string().nullable().optional(),
            endAt: z.string().nullable().optional(),
            pauseMin: z.number().int().min(0).default(0),
            status: z.enum(STATUS_VERDIER),
            sluttTidKilde: z
              .enum(["bruker", "midnatt", "system"])
              .default("bruker"),
            // LAG 2 (C1 / B5): lønnsnormens kilde følger sedelen fra mobilen.
            // Optional → eldre klienter uten feltet lar dem stå null.
            normStatus: z
              .enum(["server", "cachet", "ukjent"])
              .nullable()
              .optional(),
            normSnapshot: z.unknown().optional(),
            beskrivelse: z.string().nullable().optional(),
            // T7-3b1: projectId per rad (optional). Bruk rad-nivå hvis satt,
            // ellers fall tilbake til lokal.projectId (sedel-nivå, kompat-shim
            // for pre-T7-3b1-klienter).
            timer: z.array(
              z.object({
                id: z.string().uuid(),
                projectId: z.string().uuid().optional(),
                // Kort-id-spec § 11.3: fravær uten prosjekt. true → prosjekt, byggeplass,
                // underprosjekt og maskin lagres NULL; ingen sedel-fallback. Eldre klient
                // sender ikke feltet (se kjentUtenProsjekt under).
                utenProsjekt: z.boolean().optional(),
                lonnsartId: z.string().uuid(),
                aktivitetId: z.string().uuid(),
                externalCostObjectId: z.string().uuid().nullable().optional(),
                // LAG 0a (H5): tak settes lønnsart-bevisst i handleren (rad-tak.ts).
                timer: z.number().min(0),
                // SYNC-2 (2026-07-10): fra/til per rad — MÅ deklareres her ellers
                // stripper Zod dem (T4-d koblet kun lese-/online-siden, aldri
                // sync-skrivesiden → tider ført på web ble slettet ved mobilsynk).
                fraTid: z.string().nullable().optional(),
                tilTid: z.string().nullable().optional(),
                // T.12: fritekst per rad («hva jeg gjorde»).
                beskrivelse: z.string().nullable().optional(),
                // F3 (2026-07-14): per-rad byggeplass (override av sedel-nivå).
                // Optional → eldre klienter uten feltet → arv fra sedel-nivå.
                byggeplassId: z.string().uuid().nullable().optional(),
                // F5 (2026-07-14): per-rad matpause-bærer (min). Optional →
                // eldre klienter uten feltet → 0. Ingen sedel-arv (per-rad-eid).
                pauseMin: z.number().int().min(0).optional(),
                // T.10: kostnadsbærer for maskinvedlikehold (svak FK → Equipment).
                vehicleId: z.string().uuid().nullable().optional(),
                // LAG 2 (C1): reise-sporet. MÅ deklareres her ellers stripper Zod
                // det (M6) — da kastes klassifiseringen stille. Alle optional:
                // sendes erReise eksplisitt brukes verdien (C2 validerer), ellers
                // utledes flagget i handleren (presisering 2, overgangsperioden).
                erReise: z.boolean().optional(),
                reiseRetning: z.enum(["ut", "retur"]).nullable().optional(),
                // Reise under terskel (Kenneth 2026-12-08): arbeidstid-reise merket «Reise».
                // Utelatt (eldre app) → serverens lagrede merke står (Funn 5).
                arbeidReiseRetning: z.enum(["ut", "retur"]).nullable().optional(),
                reiseOppmotestedId: z.string().uuid().nullable().optional(),
                reiseKjoretidMin: z.number().int().nullable().optional(),
                reiseAvstandM: z.number().int().nullable().optional(),
                reiseKilde: z.enum(["matrise", "manuell", "overforing"]).nullable().optional(),
                // Json-snapshot av regelen. z.unknown() → vilkårlig Json; C2 krever
                // at den finnes for matrise-rader.
                reiseRegel: z.unknown().optional(),
                tidKilde: z
                  .enum(["stempel", "utledet", "manuell"])
                  .nullable()
                  .optional(),
                // V19.9.1/2 (A'-2): radversjonen telefonen fikk ved pull/push-`ok`
                // (`SheetTimer.updatedAt`, ISO-ms) + om telefonen selv har rørt raden.
                // Begge optional/nullable → eldre app uten feltene → «ukjent versjon»
                // (R9–R11/S4, innhold avgjør). ALDRI stille overskriving.
                serverVersjon: z.string().datetime().nullable().optional(),
                endretLokalt: z.boolean().optional(),
                // Kort-id (prosjektkort-kortid-spec § 4.1, B1 = A): valgfri. Uten → regel 2/3
                // på serveren (eldre klient). Vises aldri i UI.
                kortId: z.string().uuid().nullable().optional(),
              }),
            ),
            tillegg: z.array(
              z.object({
                id: z.string().uuid(),
                projectId: z.string().uuid().optional(),
                tilleggId: z.string().uuid(),
                antall: z.number().min(0),
                kommentar: z.string().nullable().optional(),
                // Prosjektkortet (spec tillegg-utlegg-prosjektkort § 3.6): raden bærer
                // kortets byggeplass og underprosjekt. Optional → eldre klienter uten
                // feltene gir NULL (= arver sedelens byggeplass, uten underprosjekt).
                byggeplassId: z.string().uuid().nullable().optional(),
                externalCostObjectId: z.string().uuid().nullable().optional(),
                // Kort-id (prosjektkort-kortid-spec § 4.1, B1 = A): valgfri. Uten → regel 2/3
                // på serveren (eldre klient). Vises aldri i UI.
                kortId: z.string().uuid().nullable().optional(),
                // Runde 6: timeraden. Utelatt = behold lagret kobling; null = ingen kobling.
                sheetTimerId: z.string().uuid().nullable().optional(),
              }),
            ),
            maskiner: z
              .array(
                z.object({
                  id: z.string().uuid(),
                  projectId: z.string().uuid().optional(),
                  externalCostObjectId: z.string().uuid().nullable().optional(),
                  // Del B pkt 1: svak FK → timer-raden maskinen ble ført sammen med.
                  // Optional/nullable → eldre klienter uten feltet lar det stå null.
                  sheetTimerId: z.string().uuid().nullable().optional(),
                  // ORDRE 36b: maskinen bærer kortets byggeplass (samme kort som
                  // timer-raden). Optional → eldre klienter uten feltet beholder
                  // sedel-arven (lokal.byggeplassId); null = eksplisitt ingen.
                  byggeplassId: z.string().uuid().nullable().optional(),
                  vehicleId: z.string().uuid(),
                  timer: z.number().min(0).max(24),
                  mengde: z.number().min(0).nullable().optional(),
                  enhet: z.string().max(20).nullable().optional(),
                  // SYNC-2: fra/til per maskin-rad (datatap-fiks, samme som timer).
                  fraTid: z.string().nullable().optional(),
                  tilTid: z.string().nullable().optional(),
                  // Kort-id (§ 4.1). Koblet maskin får timerradens id uansett (K6).
                  kortId: z.string().uuid().nullable().optional(),
                }),
              )
              .default([]),
            // U4 (2026-08-11): utlegg-rader (SheetUtlegg). Speiler tillegg, men
            // bærer klientens `ordningVedFoering`-STEMPEL (utledet ved føring på
            // enheten) + `foertVed` (føringstidspunktet). Serveren stoler på
            // stempelet — re-utleder ALDRI (offline-raden skal bære ordningen som
            // gjaldt da arbeideren førte, ikke en admin-endring som kom etter).
            // Optional/default [] → eldre klienter uten feltet uendret.
            utlegg: z
              .array(
                z.object({
                  id: z.string().uuid(),
                  projectId: z.string().uuid().optional(),
                  expenseCategoryId: z.string().uuid(),
                  // null KUN for 'fakturert' (håndheves av CHECK + app-speil under).
                  belop: z.number().min(0).nullable().optional(),
                  kommentar: z.string().nullable().optional(),
                  ordningVedFoering: SYNC_ORDNING_ENUM,
                  // Prosjektkortet (§ 3.6): som tillegg — utelatt = NULL = arv.
                  byggeplassId: z.string().uuid().nullable().optional(),
                  externalCostObjectId: z.string().uuid().nullable().optional(),
                  // Klientens føringstidspunkt (ISO). Skrives til createdAt så
                  // stempelet er reviderbart: «ført 3. aug, ordningen var X da» —
                  // ikke synk-dagen. Uten dette ville en rad som lå offline i tre
                  // uker se ut som ført på synk-dagen (tillegg-hullet — se timer.md).
                  foertVed: z.string(),
                  // Kort-id (§ 4.1): valgfri, som tillegg.
                  kortId: z.string().uuid().nullable().optional(),
                  // Runde 6: som tillegg.
                  sheetTimerId: z.string().uuid().nullable().optional(),
                }),
              )
              .default([]),
            // S-A (2026-07-13): rad-id-er arbeideren har slettet lokalt. Server
            // kjører deleteMany({ sheetId, id: { in } }) per type I TILLEGG til
            // payload-replace, så slettinger propagerer (S3-payload-policy sletter
            // ellers kun sendte rader). Optional → #37-klienter uten feltet
            // beholder dagens ikke-propagering (legacy, bakoverkompat).
            slettedeIder: z
              .object({
                timer: z.array(z.string().uuid()).default([]),
                tillegg: z.array(z.string().uuid()).default([]),
                maskiner: z.array(z.string().uuid()).default([]),
                // U4: utlegg-slettinger propagerer som de andre typene. Optional
                // → eldre slettedeIder-objekt uten feltet defaulter til [].
                utlegg: z.array(z.string().uuid()).default([]),
                // V19.9.1 (A'-2): timer-tombstones MED versjonen kopiert fra raden da
                // den ble slettet lokalt → S1–S4-klassifisering (slett vs. avvik). Den
                // gamle `timer: string[]` beholdes (eldre app → S4, trygg retning).
                // Rader i `timerVersjoner` har forrang; `timer` dekker kun id-er som
                // IKKE finnes der (ingen dobbeltbehandling).
                timerVersjoner: z
                  .array(
                    z.object({
                      id: z.string().uuid(),
                      serverVersjon: z.string().datetime().nullable(),
                    }),
                  )
                  .optional(),
              })
              .optional(),
          }),
        ).max(100), // Begrens batch-størrelse for å unngå tidsavbrudd
        // Valgt/innlogget firma (Kenneth-vedtak 2026-10-09). Utelatt → egen org.
        organizationId: z.string().uuid().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      // Kenneth-vedtak 2026-10-09 (2): egen timeføring (mobil-synk) krever aktivt
      // ansettelsesforhold i firmaet — ingen admin-bypass.
      const orgId = await resolverOrgForEgenTimeføring(ctx.userId, input.organizationId);
      await krevTimerAktivert(orgId);

      // LAG 2 (C1/C2): batch-nivå kontekst for reise-behandlingen — hentes ÉN gang
      // for hele synken, ikke per sedel. erReiseKontekst speiler backfillen; navne-
      // kartet brukes til utledning (overgangsperioden); oppmøtested-settet til
      // C2-firmagrensen.
      const erReiseKtx: ErReiseKontekst = await hentErReiseKontekst(orgId);
      const [lonnsarterForReise, firmaOppmotesteder] = await Promise.all([
        ctx.prismaTimer.lonnsart.findMany({
          where: { organizationId: orgId },
          select: { id: true, navn: true },
        }),
        ctx.prisma.oppmotested.findMany({
          where: { organizationId: orgId },
          select: { id: true },
        }),
      ]);
      const lonnsartNavnMap = new Map(
        lonnsarterForReise.map((l) => [l.id, l.navn]),
      );
      const gyldigeOppmotesteder = new Set(firmaOppmotesteder.map((o) => o.id));

      // SYNC-1 (2026-07-10): `avvist` = permanent avvisning klienten ikke kan
      // rette via retry (P2002-duplikat, katalog-mismatch, maskin>arbeid,
      // FORBIDDEN — og fra SYNC-2 overlapp/`fra<til`). Mobil gjør `avvist`
      // terminal (forlater pending, rødt banner). `feilet` = transient (behold
      // pending, retry neste tick). Bakoverkompat: eldre klient (#37) faller til
      // else på ukjent `avvist` og beholder pending — samme som dagens oppførsel.
      type ResultatRad = {
        clientUuid: string;
        resultat: "ok" | "conflict" | "avvist" | "feilet";
        // A-2 (V19): eksplisitt årsak på conflict — mobilen skal aldri igjen
        // gjette fra identitet (M3). "overlapp" → forslag lagret, velg; "laast"/
        // "nyere" → server-wins; "dato_kollisjon" → re-nøkle + additiv push (V19.4).
        // Valgfritt → eldre klient ignorerer feltet (A-2, § 8.4).
        aarsak?: "laast" | "nyere" | "dato_kollisjon" | "overlapp";
        serverData?: {
          id: string;
          // Synk-identitet (2026-07-11): server-sedelens clientUuid. Kun satt på
          // kollisjon-conflict (S2) så mobil kan re-nøkle lokal sedel til den
          // identiteten push treffer. Valgfritt → #37-klient ignorerer feltet.
          clientUuid?: string;
          status: DagsseddelStatus;
          lederKommentar: string | null;
          attestertVed: string | null;
          updatedAt: string;
          // V19.9.8 (A'-5): versjonene for radene som FAKTISK ble skrevet (lest
          // tilbake etter skriving) + rad-id-er som ble hoppet over (serverraden
          // står, telefonen henter den ved neste pull). Begge `ok` og
          // `conflict/overlapp`. Valgfritt → eldre klient ignorerer dem.
          // Kort-id (spec § 4.1): serverens løste id pr. skrevet rad. Valgfritt.
          rader?: { id: string; updatedAt: string; kortId?: string | null }[];
          hoppetOver?: string[];
          // M2 (regel 4): attestert/erstattet tillegg og maskin telefonen sendte, som serveren
          // lot stå. Egen kanal (ikke `hoppetOver`, som eldre app speiler som timerrader).
          // Valgfritt → eldre klient ignorerer det.
          hoppetOverRader?: { tillegg: string[]; maskin: string[] };
          // Telefontest A funn 1: false = serveren skrev INGENTING fra pushen (tidlig
          // V19-A-overlapp, A-1a, laast) — heller ikke tillegg/utlegg/maskin. true =
          // avvik-veien skrev hode, uomstridte rader, tillegg og utlegg. Mobilen lar da
          // sist-synket stå og sender linjene på nytt etter forsoningen. Valgfritt →
          // eldre klient ignorerer det.
          skrevet?: boolean;
        };
        feilmelding?: string;
        // w9m (plan § 5): i18n-nøkkel + parametre når avvisningen bærer en
        // `NokkelFeil` (S1). Valgfritt → eldre klient viser `feilmelding` som før.
        feilNokkel?: string;
        feilParam?: FeilParam;
        // M1: serverens status på dagen ved `avvist` (null = dagen finnes ikke der). Telefonen
        // setter dagen tilbake til den (en avvist sending står som kladd/returnert, ikke «sendt»).
        // Valgfritt → eldre app ignorerer det.
        serverStatus?: DagsseddelStatus | null;
        // Kort-id-spec § 11.3: maskinlesbar grunn på avvisning. Valgfritt → eldre
        // klient ignorerer feltet.
        grunn?: "utenProsjektKreverFravaer";
        // B10 (§ 11.10.4, F9 = A): synken lagrer alltid; ligger dagen over taket etter
        // skrivingen, returneres bruddlinja. Valgfritt → eldre klient ignorerer feltet.
        fravaerNormtakBrudd?: NormtakBrudd;
      };

      const resultater: ResultatRad[] = [];

      for (const lokal of input.sedler) {
        // M1: status på serveren før synken — følger `avvist` tilbake (se `serverStatus`).
        let serverStatusFoer: DagsseddelStatus | null = null;
        try {
          // Sjekk eksisterende — verifiser eierskap + om låst
          const eksisterende = await ctx.prismaTimer.dailySheet.findUnique({
            where: { clientUuid: lokal.clientUuid },
          });

          if (eksisterende) {
            if (eksisterende.userId !== ctx.userId) {
              resultater.push({
                clientUuid: lokal.clientUuid,
                resultat: "avvist",
                feilmelding: "Dagsseddel eies av annen bruker",
              });
              continue;
            }
            if (eksisterende.organizationId !== orgId) {
              resultater.push({
                clientUuid: lokal.clientUuid,
                resultat: "avvist",
                feilmelding: "Dagsseddel tilhører annet firma",
              });
              continue;
            }
            // ORDRE mobil synk (a) (Kenneth 2026-12-06 «dersom vi har begrensede valg på et timekort, da
            // må vi forklare hva som mangler»): serverens status er kjent fra her — også avvisningene
            // før statusovergangen (prosjekt) bærer den, så telefonen ikke står med «Sendt».
            serverStatusFoer = eksisterende.status as DagsseddelStatus;
            // Server-wins: hvis server har accepted, klient kan ikke endre
            if (eksisterende.status === "accepted") {
              resultater.push({
                clientUuid: lokal.clientUuid,
                resultat: "conflict",
                serverData: {
                  id: eksisterende.id,
                  status: eksisterende.status as DagsseddelStatus,
                  lederKommentar: eksisterende.lederKommentar,
                  attestertVed: eksisterende.attestertVed?.toISOString() ?? null,
                  updatedAt: eksisterende.updatedAt.toISOString(),
                },
                feilmelding: "Sedlen er attestert og kan ikke endres",
              });
              continue;
            }
            // Server-wins: hvis server-status er sent og klient prøver å redigere innhold,
            // er det konflikt (kun "send"-overgang draft→sent eller returned→sent er OK)
            if (
              eksisterende.status === "sent" &&
              lokal.status !== "sent"
            ) {
              resultater.push({
                clientUuid: lokal.clientUuid,
                resultat: "conflict",
                serverData: {
                  id: eksisterende.id,
                  status: eksisterende.status as DagsseddelStatus,
                  lederKommentar: eksisterende.lederKommentar,
                  attestertVed: eksisterende.attestertVed?.toISOString() ?? null,
                  updatedAt: eksisterende.updatedAt.toISOString(),
                },
                feilmelding: "Sedlen er sendt til attestering og venter på leder",
              });
              continue;
            }
          } else if (lokal.projectId) {
            // Ny seddel — verifiser prosjekttilgang. F4-4: sedel-nivå projectId
            // kan nå være null (tom/plassholder-sedel). Rad-nivå-medlemskap
            // sjekkes uansett under (radProjectIder); org-tilgang er allerede
            // sikret (resolverOrgFraInput + krevTimerAktivert). Konsistent med web
            // `opprett` (T.1: dato-only, org-tilgang tilstrekkelig).
            await verifiserProsjektmedlem(ctx.userId, lokal.projectId);
          }

          // Verifiser aktivitet tilhører firmaet
          const aktivitet = await ctx.prismaTimer.aktivitet.findFirst({
            where: { id: lokal.aktivitetId, organizationId: orgId },
          });
          if (!aktivitet) {
            resultater.push({
              clientUuid: lokal.clientUuid,
              resultat: "avvist",
              feilmelding: "Aktivitet finnes ikke i firmaets katalog",
            });
            continue;
          }

          // Verifiser alle lønnsarter, aktiviteter (per rad) og tillegg tilhører firmaet
          const lonnsartIder = Array.from(
            new Set(lokal.timer.map((t) => t.lonnsartId)),
          );
          const aktivitetIderIRader = Array.from(
            new Set(lokal.timer.map((t) => t.aktivitetId)),
          );
          const tilleggIder = Array.from(
            new Set(lokal.tillegg.map((tl) => tl.tilleggId)),
          );
          const [lonnsartTreff, aktivitetIRaderTreff, tilleggTreff] = await Promise.all([
            lonnsartIder.length === 0
              ? Promise.resolve([])
              : ctx.prismaTimer.lonnsart.findMany({
                  where: { id: { in: lonnsartIder }, organizationId: orgId },
                  // LAG 0a (H5): satsEnhet for det lønnsart-bevisste taket.
                  // § 11.3: type for fravær uten prosjekt. B10: markøren for taket.
                  select: { id: true, satsEnhet: true, type: true, fravaerNormtak: true },
                }),
            aktivitetIderIRader.length === 0
              ? Promise.resolve([])
              : ctx.prismaTimer.aktivitet.findMany({
                  where: { id: { in: aktivitetIderIRader }, organizationId: orgId },
                  select: { id: true },
                }),
            tilleggIder.length === 0
              ? Promise.resolve([])
              : ctx.prismaTimer.tillegg.findMany({
                  where: { id: { in: tilleggIder }, organizationId: orgId },
                  select: { id: true },
                }),
          ]);
          if (lonnsartTreff.length !== lonnsartIder.length) {
            resultater.push({
              clientUuid: lokal.clientUuid,
              resultat: "avvist",
              feilmelding: "En eller flere lønnsarter finnes ikke i firmaets katalog",
            });
            continue;
          }
          // LAG 0a (H5): lønnsart-bevisst tak pr. timer-rad fra det delte opplaget
          // over. syncBatch kaster ikke — den avviser pr. sedel (push + continue),
          // så vi bruker maksForSatsEnhet/takFeilmelding direkte i stedet for
          // krevRadInnenforTak. Ukjent satsEnhet → 24-tak (konservativt).
          const syncSatsEnhet = new Map(
            lonnsartTreff.map((l) => [l.id, l.satsEnhet]),
          );
          const overskridendeTimerRad = lokal.timer.find(
            (t) => t.timer > maksForSatsEnhet(syncSatsEnhet.get(t.lonnsartId)),
          );
          if (overskridendeTimerRad) {
            resultater.push({
              clientUuid: lokal.clientUuid,
              resultat: "avvist",
              feilmelding: takFeilmelding(
                overskridendeTimerRad.timer,
                syncSatsEnhet.get(overskridendeTimerRad.lonnsartId),
              ),
            });
            continue;
          }
          if (aktivitetIRaderTreff.length !== aktivitetIderIRader.length) {
            resultater.push({
              clientUuid: lokal.clientUuid,
              resultat: "avvist",
              feilmelding: "En eller flere aktiviteter finnes ikke i firmaets katalog",
            });
            continue;
          }
          if (tilleggTreff.length !== tilleggIder.length) {
            resultater.push({
              clientUuid: lokal.clientUuid,
              resultat: "avvist",
              feilmelding: "Et eller flere tillegg finnes ikke i firmaets katalog",
            });
            continue;
          }

          // U4: utleggskategorier tilhører firmaet (mirror av tillegg-sjekken).
          const utleggKatIder = Array.from(
            new Set(lokal.utlegg.map((u) => u.expenseCategoryId)),
          );
          const utleggKatTreff =
            utleggKatIder.length === 0
              ? []
              : await ctx.prismaTimer.expenseCategory.findMany({
                  where: { id: { in: utleggKatIder }, organizationId: orgId },
                  select: { id: true },
                });
          if (utleggKatTreff.length !== utleggKatIder.length) {
            resultater.push({
              clientUuid: lokal.clientUuid,
              resultat: "avvist",
              feilmelding:
                "En eller flere utleggskategorier finnes ikke i firmaets katalog",
            });
            continue;
          }

          // U4: valider hver utlegg-rads STEMPEL uten å re-utlede. sats bæres av
          // SheetTillegg (lønnsart), ikke SheetUtlegg → avvis (klient-bug, velgeren
          // skjuler sats). Beløps-regel = app-speil av CHECK: 'fakturert' → belop
          // NULL, ellers belop > 0. Feil er permanent (klienten må rette) → avvist.
          const utleggStempelFeil = lokal.utlegg.find((u) => {
            const ordning = u.ordningVedFoering as UtleggOrdning;
            if (!baeresAvSheetUtlegg(ordning)) return true; // sats
            if (krevesBelop(ordning)) {
              return u.belop === null || u.belop === undefined || u.belop <= 0;
            }
            return u.belop !== null && u.belop !== undefined; // fakturert m/ beløp
          });
          if (utleggStempelFeil) {
            const ordning = utleggStempelFeil.ordningVedFoering as UtleggOrdning;
            resultater.push({
              clientUuid: lokal.clientUuid,
              resultat: "avvist",
              feilmelding: !baeresAvSheetUtlegg(ordning)
                ? "Utlegg med ordning «lønnstillegg» føres som lønnstillegg, ikke utlegg."
                : "Utlegg-rad bryter beløps-regelen for sin ordning.",
            });
            continue;
          }

          // Kort-id-spec § 11.3: fravær uten prosjekt. Ny klient sender flagget; en
          // eldre klient sender raden med sedelens prosjekt (eller uten), og da beholder
          // en rad serveren kjenner som uten prosjekt flagget så lenge arten fortsatt er
          // fravær. Byttet art → vanlig arbeidsrad på prosjektet klienten sendte.
          const syncLonnsartType = new Map(lonnsartTreff.map((l) => [l.id, l.type]));
          // Bare rader med fraværsart uten flagg kan arve det (eldre klient) — andre
          // trenger ikke oppslaget, så en vanlig sync koster ingen ekstra spørring.
          const kandidaterUtenFlagg = lokal.timer
            .filter(
              (t) => t.utenProsjekt !== true && syncLonnsartType.get(t.lonnsartId) === "fravaer",
            )
            .map((t) => t.id);
          const kjentUtenProsjekt = new Set(
            kandidaterUtenFlagg.length === 0
              ? []
              : (
                  await ctx.prismaTimer.sheetTimer.findMany({
                    where: {
                      id: { in: kandidaterUtenFlagg },
                      utenProsjekt: true,
                      sheet: { userId: ctx.userId },
                    },
                    select: { id: true },
                  })
                ).map((r) => r.id),
          );
          const utenProsjektIder = new Set<string>();
          // Dagskort-modus punkt 4 (Kenneth 2026-11-28): en reise uten prosjekt ført på web kommer
          // tilbake fra telefonen med flagget (timerSync henter serverens `utenProsjekt`). Den avviser
          // ikke sedelen — knytningene nulles under, som for fravær. Telefonen fører den ikke selv ennå.
          const utenProsjektUtenFravaer = lokal.timer.find(
            (t) => t.utenProsjekt === true && t.erReise !== true && syncLonnsartType.get(t.lonnsartId) !== "fravaer",
          );
          if (utenProsjektUtenFravaer) {
            resultater.push({
              clientUuid: lokal.clientUuid,
              resultat: "avvist",
              grunn: "utenProsjektKreverFravaer",
              feilmelding: UTEN_PROSJEKT_MELDING.utenProsjektKreverFravaer,
            });
            continue;
          }
          for (const t of lokal.timer) {
            const fravaer = syncLonnsartType.get(t.lonnsartId) === "fravaer";
            if (t.utenProsjekt === true || (kjentUtenProsjekt.has(t.id) && fravaer)) {
              utenProsjektIder.add(t.id);
              // CHECK (§ 11.2): ingen knytning på en rad uten prosjekt.
              t.projectId = undefined;
              t.byggeplassId = null;
              t.externalCostObjectId = null;
              t.vehicleId = null;
            }
          }
          // RETUR 5 V1: et lagret utlegg uten prosjekt på en reise uten prosjekt står som det står.
          // Telefonen lagrer det med sedelens prosjekt (eller ingenting) og sender det tilbake slik —
          // det er ikke et valg av prosjekt. Prosjektet forblir null og koblingen står (som RU6 for
          // reisen). Gjelder bare når telefonen ikke sender et annet prosjekt eller en annen kobling.
          const utleggUtenProsjektIder = new Set<string>();
          const utleggKandidater = lokal.utlegg
            .filter((u) => !u.projectId || u.projectId === lokal.projectId)
            .map((u) => u.id);
          if (utleggKandidater.length > 0 && utenProsjektIder.size > 0) {
            const lagretUtenProsjekt = await ctx.prismaTimer.sheetUtlegg.findMany({
              where: {
                id: { in: utleggKandidater },
                projectId: null,
                sheetTimerId: { in: [...utenProsjektIder] },
                sheet: { userId: ctx.userId },
              },
              select: { id: true, sheetTimerId: true },
            });
            const reiseUtenProsjekt = new Set(
              lagretUtenProsjekt.length === 0
                ? []
                : (
                    await ctx.prismaTimer.sheetTimer.findMany({
                      where: {
                        id: { in: lagretUtenProsjekt.map((u) => u.sheetTimerId!) },
                        erReise: true,
                        utenProsjekt: true,
                        attestertStatus: { not: "erstattet" },
                      },
                      select: { id: true },
                    })
                  ).map((r) => r.id),
            );
            const lagretKobling = new Map(lagretUtenProsjekt.map((u) => [u.id, u.sheetTimerId!]));
            for (const u of lokal.utlegg) {
              const kobling = lagretKobling.get(u.id);
              if (!kobling || !reiseUtenProsjekt.has(kobling)) continue;
              if (u.sheetTimerId !== undefined && u.sheetTimerId !== kobling) continue;
              utleggUtenProsjektIder.add(u.id);
              // CHECK: ingen byggeplass, underprosjekt eller kort-id uten prosjekt.
              u.projectId = undefined;
              u.byggeplassId = null;
              u.externalCostObjectId = null;
              u.kortId = null;
              u.sheetTimerId = kobling;
            }
          }

          // V4 (2026-11-29): tillegg uten prosjekt føres på web. Telefonen kjenner ikke flagget og
          // sender raden tilbake uten prosjekt eller med sedelens — et tillegg serveren har lagret
          // uten prosjekt, beholder det da (ingen sedel-fallback, ingen avvisning). Sender telefonen
          // et annet prosjekt, er tillegget flyttet dit.
          const tilleggKandidater = lokal.tillegg
            .filter((tl) => !tl.projectId || tl.projectId === lokal.projectId)
            .map((tl) => tl.id);
          const tilleggUtenProsjektLagret =
            tilleggKandidater.length === 0
              ? []
              : await ctx.prismaTimer.sheetTillegg.findMany({
                  where: { id: { in: tilleggKandidater }, utenProsjekt: true, sheet: { userId: ctx.userId } },
                  select: { id: true, sheetTimerId: true },
                });
          const tilleggUtenProsjektIder = new Set(tilleggUtenProsjektLagret.map((r) => r.id));
          const tilleggLagretKobling = new Map(tilleggUtenProsjektLagret.map((r) => [r.id, r.sheetTimerId]));
          for (const tl of lokal.tillegg) {
            if (!tilleggUtenProsjektIder.has(tl.id)) continue;
            tl.projectId = undefined;
            tl.byggeplassId = null;
            tl.externalCostObjectId = null;
            // KØ V5: koblingen til reisen uten prosjekt står når telefonen ikke sender en annen.
            // Sender den ingen, blir `sheetTimerId` stående `undefined`: lagret kobling brukes
            // (`lagretTimerad`) uten å telle som oppgitt, så `sikreTimeradKoblingEtterSync` nuller en
            // ugyldig kobling i stedet for å avvise sedelen (RETUR KØ V5).
            const kobling = tilleggLagretKobling.get(tl.id) ?? null;
            if (tl.sheetTimerId !== undefined && tl.sheetTimerId !== kobling) tl.sheetTimerId = null;
          }

          // T7-3b1: verifiser medlemskap på alle unike per-rad-projectId.
          // Sedel-nivå er allerede sjekket (linje 1970); rad-nivå-IDer som
          // avviker fra sedel-nivå må sjekkes separat. Hopper over rad-IDer
          // identisk med sedel-nivå for å unngå dobbelt-DB-spørring.
          const radProjectIder = Array.from(
            new Set(
              [
                ...lokal.timer.map((t) => t.projectId),
                ...lokal.tillegg.map((t) => t.projectId),
                ...lokal.maskiner.map((m) => m.projectId),
                ...lokal.utlegg.map((u) => u.projectId),
              ].filter((p): p is string => !!p && p !== lokal.projectId),
            ),
          );
          for (const pid of radProjectIder) {
            await verifiserProsjektmedlem(ctx.userId, pid);
          }

          // F4-4 (2026-07-11): resolver rad-nivå projectId (kanon per T.1) med
          // sedel-nivå fallback (nå nullbar). DB-feltet er NOT NULL — en rad
          // uten noe prosjekt avvises synlig (SYNC-1) i stedet for en rå DB-feil
          // + evig retry. En tom sedel (0 rader) passerer (ingen rad å resolvere)
          // og lagres som bart sedelhode.
          const radProsjekt = (radId: string | undefined): string | null =>
            radId ?? lokal.projectId ?? null;
          // § 11.3: en rad uten prosjekt har bevisst ingen prosjekt — ingen sedel-fallback.
          const timerProsjekt = (t: { id: string; projectId?: string }): string | null =>
            utenProsjektIder.has(t.id) ? null : radProsjekt(t.projectId);
          const alleRadProsjekt = [
            ...lokal.timer
              .filter((t) => !utenProsjektIder.has(t.id))
              .map((t) => radProsjekt(t.projectId)),
            ...lokal.tillegg
              .filter((tl) => !tilleggUtenProsjektIder.has(tl.id))
              .map((tl) => radProsjekt(tl.projectId)),
            ...lokal.maskiner.map((m) => radProsjekt(m.projectId)),
            ...lokal.utlegg
              .filter((u) => !utleggUtenProsjektIder.has(u.id))
              .map((u) => radProsjekt(u.projectId)),
          ];
          if (alleRadProsjekt.some((p) => !p)) {
            resultater.push({
              clientUuid: lokal.clientUuid,
              resultat: "avvist",
              feilmelding:
                "En rad mangler prosjekt — velg prosjekt på hver rad før innsending",
              serverStatus: serverStatusFoer,
            });
            continue;
          }

          // Fase 1b: firma-grense på alle RESOLVERTE rad-projectIds (med
          // sedel-nivå fallback). Medlemskaps-løkka over filtrerer bort rad-IDer
          // == lokal.projectId og hopper sedel-nivå for eksisterende sedler —
          // firma-grensen dekker den luken (foreign projectId via re-sync av
          // egen eksisterende sedel). Delt helper, samme grense som de andre
          // skrive-stiene. Beholder medlemskaps-løkka (G1-policy utenfor 1b).
          // F4-4: `.filter` narrower til string[] (guarden over garanterer
          // ingen null; tom sedel gir tomt array → helper er no-op).
          await verifiserProsjekterTilhørerFirma(
            alleRadProsjekt.filter((p): p is string => !!p),
            orgId,
          );

          // Ordre (12): byggeplassen må høre til radens prosjekt. Synken avviser ALDRI
          // på dette — en avvist sedel blokkerer mobilens offline-kø. Byggeplass utenfor
          // radens prosjekt lagres som null (prosjektet beholdes) og logges. Kartene
          // bygges fra payloaden FØR vaskingen under, så en rad med fremmed byggeplass
          // blir null og ikke arver sedelens byggeplass.
          const vaskByggeplass = await lagByggeplassVasker([
            lokal.byggeplassId,
            ...lokal.timer.map((t) => t.byggeplassId),
            ...lokal.maskiner.map((m) => m.byggeplassId),
            ...lokal.tillegg.map((tl) => tl.byggeplassId),
            ...lokal.utlegg.map((u) => u.byggeplassId),
          ]);
          // Prosjektkortet: tillegg/utlegg bærer underprosjekt — vaskes mot radens
          // prosjekt og firmaet (fremmed → null, aldri avvisning: offline-køen).
          // POST (14): også timer-/maskinrader — samme vasker, samme regel.
          const vaskEco = await lagEcoVasker(
            [
              ...lokal.timer.map((t) => t.externalCostObjectId),
              ...lokal.maskiner.map((m) => m.externalCostObjectId),
              ...lokal.tillegg.map((tl) => tl.externalCostObjectId),
              ...lokal.utlegg.map((u) => u.externalCostObjectId),
            ],
            orgId,
          );
          let byggeplassVasket = 0;
          const vaskTell = (b: string | null | undefined, p: string | null): string | null => {
            const v = vaskByggeplass(b, p);
            if (b && !v) byggeplassVasket++;
            return v;
          };
          const syncTimerByggeplass = new Map(
            lokal.timer.map((t) => [
              t.id,
              utenProsjektIder.has(t.id)
                ? null
                : vaskTell(t.byggeplassId ?? lokal.byggeplassId, radProsjekt(t.projectId)),
            ]),
          );
          const syncMaskinByggeplass = new Map(
            lokal.maskiner.map((m) => [
              m.id,
              maskinByggeplassVedSync(m, lokal.byggeplassId, (b) =>
                vaskTell(b, radProsjekt(m.projectId)),
              ),
            ]),
          );
          // Forslags-veiene (V19) lagrer payloadens egne byggeplass-felt — vask dem
          // på stedet. Sedelhodet holdes innenfor sedelens prosjekter; en sedel uten
          // kjent prosjekt (tom, uten sedel-prosjekt) har ingen grense å måle mot.
          for (const t of lokal.timer) {
            if (t.byggeplassId) t.byggeplassId = vaskByggeplass(t.byggeplassId, radProsjekt(t.projectId));
          }
          const sedelProsjekter = Array.from(
            new Set([...alleRadProsjekt, lokal.projectId].filter((p): p is string => !!p)),
          );
          if (
            lokal.byggeplassId &&
            sedelProsjekter.length > 0 &&
            !sedelProsjekter.some((p) => vaskByggeplass(lokal.byggeplassId, p))
          ) {
            lokal.byggeplassId = null;
            byggeplassVasket++;
          }
          if (byggeplassVasket > 0) {
            console.warn(
              `[timer_byggeplass_grense] sedel=${lokal.clientUuid} felt=${byggeplassVasket}: byggeplass utenfor radens prosjekt lagret som null (ordre 12)`,
            );
          }

          // POST (14): underprosjekt på timer-/maskinrader vaskes mot radens
          // prosjekt og sedelens firma FØR maskinvakten og skrivingen — fremmed
          // → null, aldri avvisning (offline-køen), som tillegg/utlegg.
          let ecoVasket = 0;
          for (const r of [...lokal.timer, ...lokal.maskiner]) {
            if (!r.externalCostObjectId) continue;
            const v = vaskEco(r.externalCostObjectId, radProsjekt(r.projectId));
            if (!v) {
              r.externalCostObjectId = null;
              ecoVasket++;
            }
          }
          if (ecoVasket > 0) {
            console.warn(
              `[timer_eco_grense] sedel=${lokal.clientUuid} rader=${ecoVasket}: underprosjekt utenfor radens prosjekt/firma lagret som null (POST 14)`,
            );
          }

          // §2.D: valider alle rad-vehicleId (maskin-kostnadsbærer) mot firmaets
          // maskinregister — timer-rad (nullable) + maskin-rad (påkrevd). Samlet
          // pr. unik ID for å unngå N oppslag.
          const alleVehicleIder = Array.from(
            new Set(
              [
                ...lokal.timer.map((t) => t.vehicleId),
                ...lokal.maskiner.map((m) => m.vehicleId),
              ].filter((v): v is string => !!v),
            ),
          );
          for (const vid of alleVehicleIder) {
            await verifiserKjoretoyTilhørerFirma(vid, orgId);
          }

          const dato = new Date(lokal.dato);

          // V20/PK4b — normaliser radenes pause (ALDRI avvis — eldre app må kunne
          // synke). Pausevinduet (PK5) følger firmaets pauseReferanse; bæreren
          // tildeles kun-én pr. dag. Payloadens hode-pause (lokal.pauseMin)
          // ignoreres — hodet utledes server-side (PK6, synkroniserHodePause).
          const { pauseVindu: syncPauseVindu, standardPauseMin: syncStdPause } =
            await hentPauseVinduForSedel(orgId, dato, lokal.timer);
          let syncBaererTatt = false;
          let syncAvvikAntall = 0;
          const syncPauseEtterId = new Map<string, number>();
          for (const t of lokal.timer) {
            const v = vurderRadTimer({
              modus: "sync",
              satsEnhet: syncSatsEnhet.get(t.lonnsartId),
              fraTid: t.fraTid,
              tilTid: t.tilTid,
              timer: t.timer,
              pauseMinAngitt: t.pauseMin ?? undefined,
              pauseVindu: syncPauseVindu,
              standardPauseMin: syncStdPause,
              finnesAlleredeBaerer: syncBaererTatt,
            });
            if (v.pauseMin > 0) syncBaererTatt = true;
            if (v.teller === "avvik" || v.teller === "to_baerere") {
              syncAvvikAntall++;
            }
            syncPauseEtterId.set(t.id, v.pauseMin);
          }
          if (syncAvvikAntall > 0) {
            // PK4b-3: stemmer med ingen / kun-én-vern → skrevet uendret, telt.
            console.warn(
              `[timer_avvik_sync] sedel=${lokal.clientUuid} rader=${syncAvvikAntall}: timetall uten bevist pause skrevet uendret (V20/PK4b-3)`,
            );
          }
          // Klient kan ikke sette accepted — lederen attesterer på server
          // Klient kan sette draft, sent (etter "send"-knapp), eller behold returned
          const innkommendeStatus =
            lokal.status === "accepted" ? "sent" : lokal.status;
          // M1 (B90 ja; Kenneth 2026-12-02 «Vi mangler dette på telefon»): samme statustabell
          // som `send` (packages/shared `erGyldigDagsseddelOvergang`). Ny sedel = kladd.
          const statusFoer = eksisterende?.status ?? "draft";
          serverStatusFoer = eksisterende ? (eksisterende.status as DagsseddelStatus) : null;
          if (!erGyldigDagsseddelOvergang(statusFoer, innkommendeStatus, "arbeider")) {
            resultater.push({
              clientUuid: lokal.clientUuid,
              resultat: "avvist",
              feilmelding: `Kan ikke endre dagsseddel fra «${statusFoer}» til «${innkommendeStatus}»`,
              feilNokkel: "timer.feil.ugyldigStatusovergang",
              feilParam: { fra: statusFoer, til: innkommendeStatus },
              serverStatus: serverStatusFoer,
            });
            continue;
          }
          // M1 regel 1: dagen eldre enn firmaets grense for etterføring (som PC: bare kladd).
          // Kaster nokkelFeil → `avvist` i catch-en under; ingenting skrives.
          await sjekkAldersgrense(orgId, statusFoer, dato);

          // SYNC-2 (2026-07-10): fra<til + overlapp-vakt på timer-radene FØR
          // createMany. Web-mutasjonene (tilfoyTimerRad/oppdaterTimerRad) hadde
          // vakten; synkveien omgikk den. Overlapp sjekkes INNAD i settet —
          // syncBatch erstatter alle rader (deleteMany+createMany), så
          // post-state = eksakt lokal.timer og ingen rad finnes i basen ennå.
          // Avvisning er permanent (arbeideren må rette) → "avvist" (SYNC-1).
          const tidsromKonflikt = finnTidsromKonflikt(lokal.timer);
          if (tidsromKonflikt) {
            resultater.push({
              clientUuid: lokal.clientUuid,
              resultat: "avvist",
              feilmelding:
                tidsromKonflikt.type === "fra_etter_til"
                  ? `Til-tid må være etter fra-tid (${tidsromKonflikt.rad.fraTid}–${tidsromKonflikt.rad.tilTid}).`
                  : `Tidsrommet ${tidsromKonflikt.rad.fraTid}–${tidsromKonflikt.rad.tilTid} overlapper ${tidsromKonflikt.annen.fraTid}–${tidsromKonflikt.annen.tilTid} på samme dagsseddel. Én arbeider kan ikke være to steder samtidig.`,
            });
            continue;
          }

          // M5 (2026-07-10): fra<til-vakt på MASKIN-radene FØR createMany. Web-
          // mutasjonene (maskin.tilfoy/oppdater) har `refineFraForTil`; synkveien
          // omgikk den (SYNC-2 dekket kun timer-rader). Delt regel (tilErEtterFra,
          // @sitedoc/shared). Kun fra<til — maskin-vs-maskin-overlapp er egen
          // BACKLOG-utredning (maskin-rader hører til en timer-rad, overlapp-
          // sjekkes ikke). Permanent (arbeideren må rette) → "avvist" (SYNC-1).
          const maskinFraTilFeil = lokal.maskiner.find(
            (m) => !tilErEtterFra(m.fraTid, m.tilTid),
          );
          if (maskinFraTilFeil) {
            resultater.push({
              clientUuid: lokal.clientUuid,
              resultat: "avvist",
              feilmelding: `Maskin: til-tid må være etter fra-tid (${maskinFraTilFeil.fraTid}–${maskinFraTilFeil.tilTid}).`,
            });
            continue;
          }

          // LAG 2 (C1/C2/C3): bygg reise-sporet for sedelens rader. Eksplisitt
          // erReise valideres (C2) + matrise-rader kontrolleres (C3); ellers
          // utledes flagget (overgangsperioden). C2-brudd avviser HELE sedelen med
          // navngitt feil (SYNC-1) — resten av batchen går gjennom. Utenfor tx:
          // rene oppslag, ingen skriving.
          const reiseResultat = await byggReiseFelterForSynk(
            // Ordre (12): vasket byggeplass pr. rad (arv fra sedelen er alt løst opp).
            lokal.timer.map((t) => ({ ...t, byggeplassId: syncTimerByggeplass.get(t.id) ?? null })),
            null,
            erReiseKtx,
            lonnsartNavnMap,
            gyldigeOppmotesteder,
          );
          if (!reiseResultat.ok) {
            resultater.push({
              clientUuid: lokal.clientUuid,
              resultat: "avvist",
              feilmelding: reiseResultat.feilmelding,
            });
            continue;
          }
          const reiseFelterMap = reiseResultat.felter;

          // w9 (B22 A, WM99/WM100): maskin høyst jobbens arbeid sjekkes INNE i
          // transaksjonen etter skrivingen og kort-id, på det som faktisk er lagret
          // (ikke payloaden). Brudd → TRPCError → sedelen rulles tilbake og blir
          // `avvist`. Reise teller ikke som arbeid (S3: overgangsbryteren er fjernet).

          // Per-seddel transaksjon: upsert sedel + erstatt rader atomisk
          // T.1 (2026-05-11): projectId/byggeplassId lagres på rad-nivå.
          // Mobil sender fortsatt lokal.projectId på sedel-nivå inntil mobil-PR
          // er ute — vi propagerer den til alle rader her.
          // Tx-resultatet er enten den skrevne sedelen (`ok`) eller — ved V19-
          // overlapp — en markør (`overlapp`) om at forslaget ble lagret og
          // header/rader IKKE skrevet. A-1b håndteres HER inni tx-en (ikke som
          // en egen tx), så statusvakten i lagreOverlappForslag ligger innenfor
          // samme grense som rad-skrivingen (v4.1-rettelsen).
          type SyncTxResultat =
            | {
                slag: "ok";
                sedel: Awaited<ReturnType<typeof ctx.prismaTimer.dailySheet.findUniqueOrThrow>>;
                skrevneRader: { id: string; updatedAt: string }[];
                hoppetOver: string[];
                hoppetOverRader?: { tillegg: string[]; maskin: string[] };
              }
            | {
                slag: "overlapp";
                aarsak: "overlapp" | "laast";
                skrevneRader: { id: string; updatedAt: string }[];
                hoppetOver: string[];
                hoppetOverRader?: { tillegg: string[]; maskin: string[] };
                skrevet: boolean;
              };
          const txResultat: SyncTxResultat = await ctx.prismaTimer.$transaction(async (tx) => {
            // 2b (2026-07-16, TOCTOU-fiks): accepted-vakten (over) leser
            // `eksisterende` 277 linjer / 8+ await FØR denne tx. En leder som
            // attesterer i det vinduet ble ellers stille overskrevet
            // (accepted→sent + av-attesterte rader) fordi upsert matchet KUN på
            // clientUuid uten status-betingelse. Her: create for ny sedel, ellers
            // betinget updateMany(status notIn accepted). updateMany er atomisk
            // selv om attesteringen committer mellom lesning og skriving — WHERE
            // matcher da ikke → count 0 → conflict (rull tilbake, meld server).
            const eksisterendeITx = await tx.dailySheet.findUnique({
              where: { clientUuid: lokal.clientUuid },
              // SL1: statusen FØR synken avgjør om slettingene under skal spores.
              select: { id: true, status: true },
            });
            // w9: tilstanden før synken (ny sedel: tom).
            const maskinFoer: MaskinJobbTilstand = eksisterendeITx
              ? await lesMaskinJobbTilstand(tx, ctx.prismaMaskin, eksisterendeITx.id)
              : { timer: [], maskin: [], pauseMin: 0 };
            // M1 regel 3: fraværet med tak FØR synken (ny sedel: ingenting). Bare når payloaden
            // har en art med tak — en vanlig synk koster ingen ekstra spørring.
            const harTak = lonnsartTreff.some((l) => harNormtak(l));
            const normtakFoer =
              harTak && eksisterendeITx ? await lastNormtakRader(tx, eksisterendeITx.id, orgId) : [];

            // V19.9 (A-1b) — klassifiser payload-radene og tombstones mot
            // serverradene FØR noe skrives (spec § 9.3, inni tx-en). Resultatet
            // styrer hva som faktisk skrives:
            //   skrivTimerIder  = payload-rad-id-er som skal til sheet_timer
            //   slettTimerIder  = tombstones serveren er enig i (S1)
            //   avvikForslag    = rader til forslag (m/ grunn; R4/R7/R10/S2'/S4)
            //   hoppetOverIder  = serverraden står (R3/R5/R8)
            // Ny sedel: ingen serverrader → alt er «skriv» (R6/R11), ingen avvik.
            let skrivTimerIder = new Set<string>(lokal.timer.map((t) => t.id));
            let slettTimerIder: string[] = lokal.slettedeIder?.timer ?? [];
            let avvikForslag: (OverlappPayloadRad & { grunn: string })[] = [];
            let hoppetOverIder: string[] = [];

            if (eksisterendeITx) {
              // Les HELE serverradene (innhold + updatedAt + reise-sporet trengs for
              // slettet_telefon-kopien) via tx — TOCTOU-lukket.
              const serverTimerFull = await tx.sheetTimer.findMany({
                where: { sheetId: eksisterendeITx.id },
              });
              const serverById = new Map(serverTimerFull.map((s) => [s.id, s]));

              // Payload resolved likt som ved skriving (projectId/byggeplass) så
              // innholds-sammenligningen (radInnholdLikt) treffer post-state.
              const payloadVersjon: VersjonPayloadRad[] = lokal.timer.map((t) => ({
                id: t.id,
                serverVersjon: t.serverVersjon ?? null,
                endretLokalt: t.endretLokalt,
                projectId: timerProsjekt(t),
                utenProsjekt: utenProsjektIder.has(t.id),
                byggeplassId: syncTimerByggeplass.get(t.id) ?? null,
                lonnsartId: t.lonnsartId,
                aktivitetId: t.aktivitetId,
                externalCostObjectId: t.externalCostObjectId ?? null,
                vehicleId: t.vehicleId ?? null,
                timer: t.timer,
                fraTid: t.fraTid ?? null,
                tilTid: t.tilTid ?? null,
                beskrivelse: t.beskrivelse ?? null,
                pauseMin: t.pauseMin ?? 0,
              }));

              // Tombstones: `timerVersjoner` (m/ versjon) har forrang; eldre
              // `timer: string[]` → ukjent versjon (S4, trygg retning). Ingen id
              // behandles to ganger.
              const versjonerIder = new Set(
                (lokal.slettedeIder?.timerVersjoner ?? []).map((d) => d.id),
              );
              const tombstones: VersjonTombstone[] = [
                ...(lokal.slettedeIder?.timerVersjoner ?? []).map((d) => ({
                  id: d.id,
                  serverVersjon: d.serverVersjon,
                })),
                ...(lokal.slettedeIder?.timer ?? [])
                  .filter((id) => !versjonerIder.has(id))
                  .map((id) => ({ id, serverVersjon: undefined })),
              ];

              const klass = klassifiserSyncRader(
                serverTimerFull as unknown as VersjonServerRad[],
                payloadVersjon,
                tombstones,
              );
              skrivTimerIder = new Set(klass.skriv);
              slettTimerIder = klass.slett;
              hoppetOverIder = klass.hoppOver;

              // Bygg forslags-radene: payload-kilde = telefonens rad; server-kilde
              // (slettet_telefon) = KOPI av serverraden (samme id, V19.9.6).
              // § 11.3: flagget løst over (også eldre klients kjente fraværsrad).
              const payloadById = new Map(
                lokal.timer.map((t) => [t.id, { ...t, utenProsjekt: utenProsjektIder.has(t.id) }]),
              );
              avvikForslag = klass.avvik.map((a) => {
                if (a.kilde === "payload") {
                  return { ...payloadById.get(a.id)!, grunn: a.grunn };
                }
                const s = serverById.get(a.id)!;
                return {
                  id: s.id,
                  projectId: s.projectId,
                  utenProsjekt: s.utenProsjekt,
                  byggeplassId: s.byggeplassId,
                  lonnsartId: s.lonnsartId,
                  aktivitetId: s.aktivitetId,
                  fraTid: s.fraTid,
                  tilTid: s.tilTid,
                  timer: Number(s.timer),
                  pauseMin: s.pauseMin,
                  beskrivelse: s.beskrivelse,
                  externalCostObjectId: s.externalCostObjectId,
                  vehicleId: s.vehicleId,
                  erReise: s.erReise,
                  reiseRetning: s.reiseRetning,
                  reiseOppmotestedId: s.reiseOppmotestedId,
                  reiseKjoretidMin: s.reiseKjoretidMin,
                  reiseAvstandM: s.reiseAvstandM,
                  reiseKilde: s.reiseKilde,
                  reiseRegel: s.reiseRegel,
                  tidKilde: s.tidKilde,
                  // Kort-id-spec § 2.2/§ 4.1: forslaget bærer radens kort-id også når
                  // kilden er serverraden (slettet_telefon), så et godkjent forslag
                  // havner på samme kort.
                  kortId: s.kortId ?? null,
                  grunn: a.grunn,
                } as OverlappPayloadRad & { grunn: string };
              });

              // V0 (Kenneth 2026-12-02, B93): en attestert eller erstattet timerad er låst —
              // telefonen skriver aldri om, sletter eller lager forslag mot den. Den går til
              // `hoppetOver`, så telefonen speiler serverens rad (V19.9-kanalen); eldre apper
              // som ikke kjenner feltet får `ok` og synker resten av dagen som før.
              const laasteTimer = new Set(
                serverTimerFull.filter((s) => erLaastRad(s.attestertStatus)).map((s) => s.id),
              );
              if (laasteTimer.size > 0) {
                const beroert = [
                  ...lokal.timer.map((t) => t.id),
                  ...tombstones.map((d) => d.id),
                ].filter((id) => laasteTimer.has(id));
                skrivTimerIder = new Set([...skrivTimerIder].filter((id) => !laasteTimer.has(id)));
                slettTimerIder = slettTimerIder.filter((id) => !laasteTimer.has(id));
                avvikForslag = avvikForslag.filter((a) => !laasteTimer.has(a.id));
                hoppetOverIder = [...new Set([...hoppetOverIder, ...beroert])];
              }

              // V19.1 har FORRANG (V19.9.5): post-state-unionen = overlevende
              // serverrader (hoppede/avvikende/uberørte) ∪ «skriv»-rader. Overlapp
              // i TID der → HELE payloaden blir forslag som i V19-A (grunn pr. rad:
              // avvik beholder sin, resten "overlapp"), ingen skriving.
              const skrivServerIder = new Set(
                [...skrivTimerIder].filter((id) => serverById.has(id)),
              );
              const slettSet = new Set(slettTimerIder);
              const overlevendeServerRader = serverTimerFull.filter(
                (s) => !skrivServerIder.has(s.id) && !slettSet.has(s.id),
              );
              const skrivRader = lokal.timer.filter((t) => skrivTimerIder.has(t.id));
              if (finnOverlappMotServer(overlevendeServerRader, skrivRader)) {
                const grunnById = new Map(
                  klass.avvik
                    .filter((a) => a.kilde === "payload")
                    .map((a) => [a.id, a.grunn]),
                );
                // V19.9 (fabel-vilkår a): hoppOver-radene er telefonens STALE kopi av
                // rader PC-en har endret og telefonen ikke rørte (R3). I ren V19-A gikk
                // de med i forslaget og ble valgbare på tid — «appen for hele dagen»
                // rullet da PC-endringen tilbake. V19.9 VET hvilke det er → hold dem
                // UTE av forslaget (PC-versjonen står urørt på serveren).
                const hoppetOverSet = new Set(hoppetOverIder);
                const payloadMedGrunn = lokal.timer
                  .filter((t) => !hoppetOverSet.has(t.id))
                  .map((t) => ({
                    ...t,
                    grunn: grunnById.get(t.id) ?? "overlapp",
                  }));
                // V19.9-A2 (d): tombstone-avvik (slettet_telefon, S2'/S4) er IKKE i
                // lokal.timer — det er en KOPI av serverraden. I ikke-overlapp-grenen
                // går det med i forslaget; her må det også med, ellers forsvinner
                // telefonens sletting stille. (Payload-kilde-avvik ligger alt i
                // payloadMedGrunn via lokal.timer; server-kilde er kun slettet_telefon.)
                const tombstoneForslag = avvikForslag.filter(
                  (a) => a.grunn === "slettet_telefon",
                );
                const aarsak = await lagreOverlappForslag(
                  tx,
                  eksisterendeITx.id,
                  [...payloadMedGrunn, ...tombstoneForslag],
                  lokal.projectId ?? null,
                );
                return { slag: "overlapp", aarsak, skrevneRader: [], hoppetOver: hoppetOverIder, skrevet: false };
              }
            }

            let sedel;
            if (!eksisterendeITx) {
              sedel = await tx.dailySheet.create({
                data: {
                  // Synk-identitet (2026-07-11): id == clientUuid ved create —
                  // se opprett-blokken over. Gjør server-id lik mobil-lokal-id
                  // (= clientUuid) så push/pull nøkler på samme identitet.
                  id: lokal.clientUuid,
                  clientUuid: lokal.clientUuid,
                  organizationId: orgId,
                  userId: ctx.userId,
                  registrertAvUserId: ctx.userId,
                  aktivitetId: lokal.aktivitetId,
                  avdelingId: lokal.avdelingId ?? null,
                  byggeplassId: lokal.byggeplassId ?? null,
                  dato,
                  startAt: lokal.startAt ? new Date(lokal.startAt) : null,
                  endAt: lokal.endAt ? new Date(lokal.endAt) : null,
                  pauseMin: lokal.pauseMin,
                  sluttTidKilde: lokal.sluttTidKilde,
                  // LAG 2 (C1/B5): normens kilde + snapshot følger sedelen.
                  normStatus: lokal.normStatus ?? null,
                  normSnapshot: jsonEllerNull(lokal.normSnapshot),
                  status: innkommendeStatus,
                  beskrivelse: lokal.beskrivelse ?? null,
                  syncStatus: "synced",
                  syncedAt: new Date(),
                },
              });
            } else {
              const oppdatertAntall = await tx.dailySheet.updateMany({
                where: {
                  clientUuid: lokal.clientUuid,
                  status: { notIn: ["accepted"] },
                },
                data: {
                  aktivitetId: lokal.aktivitetId,
                  avdelingId: lokal.avdelingId ?? null,
                  byggeplassId: lokal.byggeplassId ?? null,
                  dato,
                  startAt: lokal.startAt ? new Date(lokal.startAt) : null,
                  endAt: lokal.endAt ? new Date(lokal.endAt) : null,
                  pauseMin: lokal.pauseMin,
                  sluttTidKilde: lokal.sluttTidKilde,
                  // LAG 2 (C1/B5): normens kilde + snapshot følger sedelen.
                  normStatus: lokal.normStatus ?? null,
                  normSnapshot: jsonEllerNull(lokal.normSnapshot),
                  status: innkommendeStatus,
                  beskrivelse: lokal.beskrivelse ?? null,
                  syncStatus: "synced",
                  syncedAt: new Date(),
                },
              });
              if (oppdatertAntall.count === 0) {
                // Sedelen ble attestert i vinduet → konflikt. Kastes → tx rulles
                // tilbake, ingenting skrevet; fanges i loop-catchen under.
                throw new SedelAttestertConflict();
              }
              sedel = await tx.dailySheet.findUniqueOrThrow({
                where: { clientUuid: lokal.clientUuid },
              });
            }

            // S3 (2026-07-11): IKKE slett-og-gjenopprett hele sedelen. Slett kun
            // radene mobil faktisk sender (som den gjenoppretter autoritativt
            // under) og la server-rader som IKKE er i payloaden stå. Dette
            // bevarer web-førte rader mobil aldri pullet — ved en dato-kollisjon
            // (S2/M1) pushes mobilens rader additivt inn på server-sedelen uten
            // å stryke web-radene. Konsekvens (akseptert beslutning): mobil rad-
            // SLETTING propagerer ikke automatisk — «aldri mist data» prioriteres
            // over sletting-propagering. Delte rad-id (samme rad på web og mobil)
            // gjenoppbygges fra mobil-versjonen (mobil eier egne rader).
            // V19.9: KUN «skriv»-radene erstattes (deleteMany deres id + createMany
            // under). Hoppede/avvikende serverrader står urørt. tillegg/maskin/utlegg
            // er IKKE versjonert → full payload-replace som før.
            // M2 RETUR vilkår 3 (B118): ny linje på et kort med attestert linje skrives ikke.
            const paaStengtKort = await nyeLinjerPaaStengtKort(tx, eksisterendeITx ?? null, lokal);
            if (paaStengtKort.timer.size > 0) {
              skrivTimerIder = new Set([...skrivTimerIder].filter((id) => !paaStengtKort.timer.has(id)));
              avvikForslag = avvikForslag.filter((a) => !paaStengtKort.timer.has(a.id));
              hoppetOverIder = [...new Set([...hoppetOverIder, ...paaStengtKort.timer])];
            }
            const skrivTimerListe = lokal.timer.filter((t) => skrivTimerIder.has(t.id));
            // V0: attestert/erstattet tillegg og maskin står urørt (verken payload-replace eller
            // sletting). Ingen `hoppetOver`-kanal for disse ennå → telefonen får `ok`, serveren beholder raden.
            // Slås bare opp når telefonen faktisk sender eller sletter slike rader.
            const laasteIder = async (
              tabell: "tillegg" | "maskin",
              ider: string[],
            ): Promise<Set<string>> => {
              if (!eksisterendeITx || ider.length === 0) return new Set();
              const hvor = {
                sheetId: eksisterendeITx.id,
                id: { in: ider },
                attestertStatus: { in: [...LAASTE_ATTESTERT_STATUSER] },
              };
              const rader =
                tabell === "tillegg"
                  ? await tx.sheetTillegg.findMany({ where: hvor, select: { id: true } })
                  : await tx.sheetMachine.findMany({ where: hvor, select: { id: true } });
              return new Set(rader.map((r) => r.id));
            };
            const laastTillegg = await laasteIder("tillegg", [
              ...lokal.tillegg.map((tl) => tl.id),
              ...(lokal.slettedeIder?.tillegg ?? []),
            ]);
            const laastMaskin = await laasteIder("maskin", [
              ...lokal.maskiner.map((m) => m.id),
              ...(lokal.slettedeIder?.maskiner ?? []),
            ]);
            for (const id of paaStengtKort.tillegg) laastTillegg.add(id);
            for (const id of paaStengtKort.maskin) laastMaskin.add(id);
            const skrivTillegg = lokal.tillegg.filter((tl) => !laastTillegg.has(tl.id));
            const skrivMaskiner = lokal.maskiner.filter((m) => !laastMaskin.has(m.id));
            const tilleggIder = skrivTillegg.map((tl) => tl.id);
            const maskinIder = skrivMaskiner.map((m) => m.id);
            const utleggIderPayload = lokal.utlegg.map((u) => u.id);
            // Kort-id (spec § 4.1): regel 2 trenger radens LAGREDE id og nøkkel — les dem
            // før payload-replace sletter radene. Regel 3 + K6 + validering: sikreKortId under.
            const kortKontekst = await lastSedelKortKontekst(tx, sedel.id);
            const lagretKort = await lastLagretKort(tx, sedel.id, {
              timer: skrivTimerListe.map((t) => t.id),
              tillegg: tilleggIder,
              maskin: maskinIder,
              utlegg: utleggIderPayload,
            });
            const kortVedSync = (
              id: string,
              oppgitt: string | null | undefined,
              ny: { projectId: string | null; byggeplassId: string | null; externalCostObjectId: string | null },
            ) => kortIdForSkriving(kortKontekst, { oppgittKortId: oppgitt, lagret: lagretKort.get(id) ?? null, ny });
            // Reisen beholder sin LAGREDE id når nøkkelen er uendret (§ 8.22 punkt 3); ny eller flyttet
            // reise → regelen i sikreKortId. R33-T (Kenneth 2026-12-03, A — «ført i kortet = står i
            // kortet»): en ny eller annen id fra telefonen brukes når et arbeidskort i samme skriving har
            // den med samme prosjekt (K1/K2 — arbeidsradens id K1-sjekkes under). Ellers som før.
            const arbeidKortProsjekt = new Map<string, string | null>();
            for (const t of skrivTimerListe) {
              if (reiseFelterMap.get(t.id)?.erReise || !t.kortId) continue;
              if (!arbeidKortProsjekt.has(t.kortId)) arbeidKortProsjekt.set(t.kortId, timerProsjekt(t));
            }
            const reiseKortVedSync = (
              id: string,
              oppgitt: string | null | undefined,
              ny: { projectId: string | null; byggeplassId: string | null; externalCostObjectId: string | null },
            ) => {
              const lagret = lagretKort.get(id) ?? null;
              const lagretReise = lagret?.erReise === true ? lagret : null;
              if (
                oppgitt &&
                oppgitt !== lagretReise?.kortId &&
                arbeidKortProsjekt.has(oppgitt) &&
                arbeidKortProsjekt.get(oppgitt) === ny.projectId
              ) {
                return oppgitt;
              }
              return kortIdForSkriving(kortKontekst, { lagret: lagretReise, ny });
            };
            // Runde 6: telefonen sender ikke timerad-koblingen ennå (runde C). Utelatt felt =
            // behold koblingen web satte — les den før payload-replace sletter radene.
            const lagretTimerad = await lesLagretTimerad(tx, sedel.id, tilleggIder, utleggIderPayload);
            // Funn 5: reisemerket (`arbeidReiseRetning`) telefonen ikke bærer — les før payload-replace.
            const lagretArbeidReise = new Map(
              skrivTimerListe.length > 0
                ? (
                    await tx.sheetTimer.findMany({
                      where: { sheetId: sedel.id, id: { in: skrivTimerListe.map((t) => t.id) } },
                      select: { id: true, erReise: true, reiseRetning: true, arbeidReiseRetning: true },
                    })
                  ).map((r) => [r.id, r] as const)
                : [],
            );
            // GATE O3 vilkår 6 (Kenneth 2026-12-06 «kost -> ingen timerad -> skal ikke være lov»):
            // nytt tillegg fra køen uten timerad avvises i dagskort-firma, som vare.
            await krevTimeradForNyeSynkTillegg(orgId, skrivTillegg, lagretTimerad);
            const oppgitteKortIder = [
              ...skrivTimerListe.filter((t) => !reiseFelterMap.get(t.id)?.erReise),
              ...skrivTillegg,
              ...skrivMaskiner,
              ...lokal.utlegg,
            ].flatMap((r) => (r.kortId ? [r.kortId] : []));
            if (skrivTimerListe.length > 0) {
              await tx.sheetTimer.deleteMany({
                where: { sheetId: sedel.id, id: { in: skrivTimerListe.map((t) => t.id) } },
              });
            }
            if (tilleggIder.length > 0) {
              await tx.sheetTillegg.deleteMany({
                where: { sheetId: sedel.id, id: { in: tilleggIder } },
              });
            }
            if (maskinIder.length > 0) {
              await tx.sheetMachine.deleteMany({
                where: { sheetId: sedel.id, id: { in: maskinIder } },
              });
            }
            if (utleggIderPayload.length > 0) {
              // U4: payload-replace, samme S3-policy. Vedlegg (SheetUtleggVedlegg)
              // har svak FK og bevares — samme id gjenopprettes under, vedlegget
              // re-kobles (som tillegg-vedlegg). Vedlegg-opplasting går egen kø.
              await tx.sheetUtlegg.deleteMany({
                where: { sheetId: sedel.id, id: { in: utleggIderPayload } },
              });
            }

            // S-A KRAV 2 (2026-07-13): propagér arbeiderens rad-slettinger. I
            // TILLEGG til payload-replace over — ellers ville en slettet rad som
            // IKKE er i payloaden overleve på server (S3-policy) og re-pull'es.
            // Scopet på sheetId: sedel.id (arbeider kan aldri slette rader på en
            // annen sedel). Ligger i SAMME transaksjon + etter samme inline-vakt
            // (eierskap ctx.userId + status draft/returnert/sent-overgang) som
            // payload-replace — hviler ikke på klient-låsen. Idempotent (trygt
            // ved re-send etter partiell batch-feil).
            if (lokal.slettedeIder) {
              // V19.9: timer-slettinger er KLASSIFISERT (slettTimerIder) — en
              // tombstone mot en PC-endret rad ble avvik (slettet_telefon), ikke en
              // stille sletting. tillegg/maskin/utlegg er uendret (ikke versjonert).
              const slettTimer = slettTimerIder;
              const slettTillegg = lokal.slettedeIder.tillegg.filter((id) => !laastTillegg.has(id));
              const slettMaskin = lokal.slettedeIder.maskiner.filter((id) => !laastMaskin.has(id));
              const slettUtlegg = lokal.slettedeIder.utlegg;
              // SL1: appens slettinger på en returnert dag til historikken først — bare rader som
              // faktisk står på sedelen nå, så samme batch sendt to ganger gir én post.
              if (eksisterendeITx?.status === "returned") {
                const hvor = (ider: string[]) => ({ sheetId: sedel.id, id: { in: ider } });
                const [t, ti, m, u] = await Promise.all([
                  slettTimer.length > 0 ? tx.sheetTimer.findMany({ where: hvor(slettTimer) }) : [],
                  slettTillegg.length > 0 ? tx.sheetTillegg.findMany({ where: hvor(slettTillegg) }) : [],
                  slettMaskin.length > 0 ? tx.sheetMachine.findMany({ where: hvor(slettMaskin) }) : [],
                  slettUtlegg.length > 0 ? tx.sheetUtlegg.findMany({ where: hvor(slettUtlegg) }) : [],
                ]);
                await skrivSlettespor(
                  tx,
                  [
                    ...t.map((rad) => ({ radType: "timer" as const, rad })),
                    ...ti.map((rad) => ({ radType: "tillegg" as const, rad })),
                    ...m.map((rad) => ({ radType: "maskin" as const, rad })),
                    ...u.map((rad) => ({ radType: "utlegg" as const, rad })),
                  ],
                  ctx.userId,
                );
              }
              if (slettTimer.length > 0) {
                // Svar 3 (2026-12-06): timerad med vare slettes ikke i dagskort-modus — «Flytt varen først».
                await krevIngenVarePaaTimerad(orgId, sedel.id, slettTimer);
                // Kenneth 2026-12-06: telefonen sletter tillegget i samme batch, ellers avvises det.
                await krevIngenTilleggPaaTimerad(tx, orgId, sedel.id, slettTimer, slettTillegg);
                await nullTilleggUtleggKobling(tx, sedel.id, slettTimer);
                await tx.sheetTimer.deleteMany({
                  where: { sheetId: sedel.id, id: { in: slettTimer } },
                });
              }
              if (slettTillegg.length > 0) {
                // RETUR (Kontrollør 2026-12-07): vedlegget har svak FK — ryddes først, som
                // `fjernTimerRad`/`slettKortMedAlt`, ellers blir det foreldreløst. Bare tillegg som
                // faktisk står på sedelen (scopet som slettingen under).
                const paaSedel = await tx.sheetTillegg.findMany({
                  where: { sheetId: sedel.id, id: { in: slettTillegg } },
                  select: { id: true },
                });
                if (paaSedel.length > 0) {
                  await tx.sheetTilleggVedlegg.deleteMany({
                    where: { sheetTilleggId: { in: paaSedel.map((r) => r.id) } },
                  });
                }
                await tx.sheetTillegg.deleteMany({
                  where: { sheetId: sedel.id, id: { in: slettTillegg } },
                });
              }
              if (slettMaskin.length > 0) {
                await tx.sheetMachine.deleteMany({
                  where: { sheetId: sedel.id, id: { in: slettMaskin } },
                });
              }
              // U4: propagér utlegg-slettinger (default [] for eldre klienter).
              if (slettUtlegg.length > 0) {
                await tx.sheetUtlegg.deleteMany({
                  where: { sheetId: sedel.id, id: { in: slettUtlegg } },
                });
              }
            }

            // T7-3b1: rad-nivå projectId overstyrer sedel-nivå hvis satt.
            // Faller tilbake til lokal.projectId (sedel-nivå) for pre-T7-3b1
            // klienter som ikke sender per-rad projectId.
            if (skrivTimerListe.length > 0) {
              // LEGACY-VERN (2026-07-13): fra/til-obligatorisk-regelen fra de
              // interaktive mutasjonene (tilfoyTimerRad/oppdaterTimerRad/splitt)
              // håndheves BEVISST IKKE her. Eksisterende prod-rader OG GPS-auto-
              // genererte rader kan mangle tider og round-trip'er via syncBatch —
              // å avvise dem ville låst mobil-synk. Kun fra<til + overlapp
              // (SYNC-2, over) håndheves på synkveien.
              await tx.sheetTimer.createMany({
                data: skrivTimerListe.map((t) => {
                  // LAG 2 (C1): reise-sporet bygget over (C2/C3 alt kjørt). Hver rad
                  // har en oppføring; utledet erReise for rader uten eksplisitt flagg.
                  const rf = reiseFelterMap.get(t.id)!;
                  return {
                    id: t.id,
                    sheetId: sedel.id,
                    projectId: timerProsjekt(t),
                    utenProsjekt: utenProsjektIder.has(t.id),
                    // F3: per-rad byggeplass overstyrer sedel-nivå; null → arv
                    // fra dagskortet (sedel-verdien). Bakoverkompat: eldre klient
                    // sender ikke feltet → t.byggeplassId undefined → sedel-nivå.
                    // Ordre (12): oppløst og vasket mot radens prosjekt over.
                    byggeplassId: syncTimerByggeplass.get(t.id) ?? null,
                    lonnsartId: t.lonnsartId,
                    aktivitetId: t.aktivitetId,
                    externalCostObjectId: t.externalCostObjectId ?? null,
                    vehicleId: t.vehicleId ?? null,
                    timer: t.timer,
                    // SYNC-2: persister fra/til (før: strippet + utelatt → datatap).
                    fraTid: t.fraTid ?? null,
                    tilTid: t.tilTid ?? null,
                    beskrivelse: t.beskrivelse ?? null,
                    // V20/PK4b: radens vurderte matpause (normalisert — bæreren
                    // tildeles der timetallet beviser fradraget, aldri avvist).
                    pauseMin: syncPauseEtterId.get(t.id) ?? 0,
                    // LAG 2 (C1): reise-sporet persisteres (M6 — før stripte Zod det).
                    erReise: rf.erReise,
                    reiseRetning: rf.reiseRetning,
                    reiseOppmotestedId: rf.reiseOppmotestedId,
                    reiseKjoretidMin: rf.reiseKjoretidMin,
                    reiseAvstandM: rf.reiseAvstandM,
                    reiseKilde: rf.reiseKilde,
                    reiseRegel: jsonEllerNull(rf.reiseRegel),
                    tidKilde: rf.tidKilde,
                    reiseAvvik: rf.reiseAvvik,
                    arbeidReiseRetning: arbeidReiseRetningVedSync(lagretArbeidReise.get(t.id), rf.erReise, t.arbeidReiseRetning, rf.reiseRetning),
                    // Kort-id regel 1/2; ny eller flyttet reise får kortet av sikreKortId.
                    kortId: rf.erReise
                      ? reiseKortVedSync(t.id, t.kortId, {
                          projectId: timerProsjekt(t),
                          byggeplassId: syncTimerByggeplass.get(t.id) ?? null,
                          externalCostObjectId: t.externalCostObjectId ?? null,
                        })
                      : kortVedSync(t.id, t.kortId, {
                          projectId: timerProsjekt(t),
                          byggeplassId: syncTimerByggeplass.get(t.id) ?? null,
                          externalCostObjectId: t.externalCostObjectId ?? null,
                        }),
                  };
                }),
              });
            }
            // V20/PK6: hodet = Σ rad.pauseMin etter delete+create av timer-rader.
            // Ignorerer payloadens lokal.pauseMin (satt på sedelen over) — hodet
            // er utledet, ikke klient-skrevet.
            await synkroniserHodePause(tx, sedel.id);
            if (skrivTillegg.length > 0) {
              await tx.sheetTillegg.createMany({
                data: skrivTillegg.map((tl) => {
                  if (tilleggUtenProsjektIder.has(tl.id)) {
                    const uten = { projectId: null, byggeplassId: null, externalCostObjectId: null };
                    return {
                      id: tl.id,
                      sheetId: sedel.id,
                      ...uten,
                      utenProsjekt: true,
                      tilleggId: tl.tilleggId,
                      antall: tl.antall,
                      kommentar: tl.kommentar ?? null,
                      kortId: kortVedSync(tl.id, tl.kortId, uten),
                      sheetTimerId: tl.sheetTimerId !== undefined ? tl.sheetTimerId : (lagretTimerad.get(tl.id) ?? null),
                    };
                  }
                  const kf = kortFeltVedSync(tl, radProsjekt(tl.projectId)!, vaskTell, vaskEco);
                  return {
                    id: tl.id,
                    sheetId: sedel.id,
                    projectId: radProsjekt(tl.projectId)!,
                    tilleggId: tl.tilleggId,
                    antall: tl.antall,
                    kommentar: tl.kommentar ?? null,
                    ...kf,
                    kortId: kortVedSync(tl.id, tl.kortId, { projectId: radProsjekt(tl.projectId)!, ...kf }),
                    sheetTimerId: tl.sheetTimerId !== undefined ? tl.sheetTimerId : (lagretTimerad.get(tl.id) ?? null),
                  };
                }),
              });
            }
            if (skrivMaskiner.length > 0) {
              await tx.sheetMachine.createMany({
                data: skrivMaskiner.map((m) => ({
                  id: m.id,
                  sheetId: sedel.id,
                  // Del B pkt 1: bevar koblingen til timer-raden gjennom sync.
                  sheetTimerId: m.sheetTimerId ?? null,
                  projectId: radProsjekt(m.projectId)!,
                  externalCostObjectId: m.externalCostObjectId ?? null,
                  byggeplassId: syncMaskinByggeplass.get(m.id) ?? null,
                  vehicleId: m.vehicleId,
                  timer: m.timer,
                  mengde: m.mengde ?? null,
                  enhet: m.enhet ?? null,
                  // SYNC-2: persister fra/til (datatap-fiks, samme som timer).
                  fraTid: m.fraTid ?? null,
                  tilTid: m.tilTid ?? null,
                  // Kort-id regel 1/2; koblet maskin overstyres til timerradens (K6) i sikreKortId.
                  kortId: kortVedSync(m.id, m.kortId, {
                    projectId: radProsjekt(m.projectId)!,
                    byggeplassId: syncMaskinByggeplass.get(m.id) ?? null,
                    externalCostObjectId: m.externalCostObjectId ?? null,
                  }),
                })),
              });
            }
            if (lokal.utlegg.length > 0) {
              // U4: skriv utlegg-radene med klientens STEMPEL, uten re-utledning.
              // `ordningVedFoering` = det klienten utledet ved føring; CHECK-
              // constrainten i db-timer håndhever beløps-regelen mot stempelet.
              // `createdAt` settes eksplisitt til klientens føringstidspunkt
              // (overstyrer @default(now())) så stempelet er reviderbart i tid —
              // IKKE synk-tidspunktet (tillegg-hullet, flagget i timer.md).
              await tx.sheetUtlegg.createMany({
                data: lokal.utlegg.map((u) => {
                  if (utleggUtenProsjektIder.has(u.id)) {
                    // RETUR 5 V1: uten prosjekt — verken sted, underprosjekt eller kort-id.
                    return {
                      id: u.id,
                      sheetId: sedel.id,
                      projectId: null,
                      expenseCategoryId: u.expenseCategoryId,
                      belop: u.belop ?? null,
                      kommentar: u.kommentar ?? null,
                      ordningVedFoering: u.ordningVedFoering,
                      byggeplassId: null,
                      externalCostObjectId: null,
                      kortId: null,
                      createdAt: new Date(u.foertVed),
                      sheetTimerId: u.sheetTimerId ?? null,
                    };
                  }
                  const kf = kortFeltVedSync(u, radProsjekt(u.projectId)!, vaskTell, vaskEco);
                  return {
                    id: u.id,
                    sheetId: sedel.id,
                    projectId: radProsjekt(u.projectId)!,
                    expenseCategoryId: u.expenseCategoryId,
                    belop: u.belop ?? null,
                    kommentar: u.kommentar ?? null,
                    ordningVedFoering: u.ordningVedFoering,
                    ...kf,
                    kortId: kortVedSync(u.id, u.kortId, { projectId: radProsjekt(u.projectId)!, ...kf }),
                    createdAt: new Date(u.foertVed),
                    sheetTimerId: u.sheetTimerId !== undefined ? u.sheetTimerId : (lagretTimerad.get(u.id) ?? null),
                  };
                }),
              });
            }
            // Runde 6: oppgitt kobling må være gyldig (samme sedel og prosjekt); en beholdt
            // kobling står bare hvis timeraden fortsatt finnes i samme prosjekt, ellers NULL.
            // Ingen oppgitt og ingen lagret kobling (prosjektkort, eldre data) → ingenting å sjekke.
            const oppgitteKoblinger = [
              ...skrivTillegg.filter((r) => r.sheetTimerId).map((r) => r.id),
              ...lokal.utlegg.filter((r) => r.sheetTimerId).map((r) => r.id),
            ];
            if (oppgitteKoblinger.length > 0 || [...lagretTimerad.values()].some(Boolean)) {
              await sikreTimeradKoblingEtterSync(tx, sedel.id, oppgitteKoblinger);
              // Retur 1 runde 6: koblet tillegg/utlegg får timeradens underprosjekt.
              await arvTimeradEcoForTilleggUtlegg(tx, sedel.id);
            }

            // Kort-id (spec § 4.1): regel 3 for rader uten id, K6 for koblet maskin, og
            // K1–K4 over hele sedelens post-tilstand (skrevne + hoppede rader). Brudd →
            // TRPCError `kortUlikeRader` → tx rulles tilbake → `avvist` (SYNC-1, catch under).
            await sikreKortId(tx, sedel.id, { kast: true, oppgitteKortIder, kontekst: kortKontekst });
            // w9 (B22 A): ny regel fra første dag også ved synk.
            await krevIngenNyeMaskinBrudd(tx, ctx.prismaMaskin, sedel.id, maskinFoer);

            // M1 (B90 ja): reglene 3, 2 og 5 på serverens tilstand ETTER skrivingen — samme
            // funksjoner som PC-veien. Brudd → nokkelFeil → tx rulles tilbake → `avvist`.
            const statusFoerITx = eksisterendeITx?.status ?? "draft";
            if (harTak) {
              await krevSynkFravaerInnenforTak(tx, { id: sedel.id, organizationId: orgId, dato }, normtakFoer);
            }
            if (innkommendeStatus === "sent" && statusFoerITx !== "sent") {
              await kontrollerSending(tx, { id: sedel.id, organizationId: orgId });
              if (statusFoerITx === "returned") await nullstillReturnerte(tx, sedel.id);
            }
            // M2 / regel 4: attestert tillegg og maskin som telefonen sendte, står urørt — meld
            // dem så telefonen speiler serverens linje (som `hoppetOver` for timerrader).
            const hoppetOverRader = { tillegg: [...laastTillegg], maskin: [...laastMaskin] };

            // V19.9.8 (A'-5): les tilbake versjonene for radene som FAKTISK ble
            // skrevet (etter createMany → updatedAt er satt). Mobilen skriver dem
            // som server_versjon; hoppede rader røres ALDRI (stale innhold, hentes
            // ved neste pull — sedel-hodets updatedAt er bumpet).
            const skrevneRader = skrivTimerListe.length
              ? (
                  await tx.sheetTimer.findMany({
                    where: {
                      sheetId: sedel.id,
                      id: { in: skrivTimerListe.map((t) => t.id) },
                    },
                    select: { id: true, updatedAt: true, kortId: true },
                  })
                ).map((r) => ({ id: r.id, updatedAt: r.updatedAt.toISOString(), kortId: r.kortId }))
              : [];

            // V19.9.5 (A-1b steg 5): uomstridte rader og hodet ER skrevet (over);
            // hvis avvik-settet ikke er tomt, lagres forslaget i SAMME tx (grunn pr.
            // rad) og konfliktVentendeSiden settes → svar conflict/overlapp. Ellers ok.
            if (avvikForslag.length > 0) {
              const aarsak = await lagreOverlappForslag(
                tx,
                sedel.id,
                avvikForslag,
                lokal.projectId ?? null,
              );
              return {
                slag: "overlapp",
                aarsak,
                skrevneRader,
                hoppetOver: hoppetOverIder,
                hoppetOverRader,
                skrevet: true,
              };
            }

            return { slag: "ok", sedel, skrevneRader, hoppetOver: hoppetOverIder, hoppetOverRader };
          });

          // A-1b overlapp: forslaget er lagret (eller sedelen var låst → "laast").
          // V19-A/laast: sheet_timer URØRT. V19.9 versjonsavvik: de uomstridte radene
          // ER skrevet (`skrevneRader`), avvikende gikk til forslag. Svar conflict med
          // eksplisitt årsak + sedelens identitet + versjonene (V19.9.8) så mobilen
          // setter syncStatus = "conflict", skriver server_versjon for skrevne rader
          // og lar de hoppede være (B-1/B'-4).
          if (txResultat.slag === "overlapp") {
            const serverSedel = await ctx.prismaTimer.dailySheet.findUnique({
              where: { clientUuid: lokal.clientUuid },
            });
            if (serverSedel) {
              resultater.push({
                clientUuid: lokal.clientUuid,
                resultat: "conflict",
                aarsak: txResultat.aarsak,
                serverData: {
                  id: serverSedel.id,
                  clientUuid: serverSedel.clientUuid,
                  status: serverSedel.status as DagsseddelStatus,
                  lederKommentar: serverSedel.lederKommentar,
                  attestertVed: serverSedel.attestertVed?.toISOString() ?? null,
                  updatedAt: serverSedel.updatedAt.toISOString(),
                  rader: txResultat.skrevneRader,
                  hoppetOver: txResultat.hoppetOver,
                  ...(harHoppedeRader(txResultat.hoppetOverRader)
                    ? { hoppetOverRader: txResultat.hoppetOverRader }
                    : {}),
                  skrevet: txResultat.skrevet,
                },
              });
            } else {
              // Falt bort mellom tx og re-lesning (svært sjelden) → la klient retry.
              resultater.push({
                clientUuid: lokal.clientUuid,
                resultat: "feilet",
                feilmelding: "Sedelen endret tilstand under synk",
              });
            }
            continue;
          }

          const oppdatert = txResultat.sedel;
          // B10: bruddet regnes av det serveren nå har (ikke payloaden) — bare når
          // sedelen har fravær med tak, så en vanlig sync koster ingen ekstra spørring.
          let fravaerNormtakBrudd: NormtakBrudd | undefined;
          if (lonnsartTreff.some((l) => harNormtak(l))) {
            const { dagsnorm } = await hentEffektivArbeidstid(orgId, oppdatert.dato);
            if (dagsnorm > 0) {
              const v = vurderSedelNormtak(
                await lastNormtakRader(ctx.prismaTimer, oppdatert.id, orgId),
                dagsnorm,
              );
              fravaerNormtakBrudd = v.brudd ?? undefined;
            }
          }
          resultater.push({
            clientUuid: lokal.clientUuid,
            resultat: "ok",
            ...(fravaerNormtakBrudd ? { fravaerNormtakBrudd } : {}),
            serverData: {
              id: oppdatert.id,
              status: oppdatert.status as DagsseddelStatus,
              lederKommentar: oppdatert.lederKommentar,
              attestertVed: oppdatert.attestertVed?.toISOString() ?? null,
              updatedAt: oppdatert.updatedAt.toISOString(),
              // V19.9.8 (A'-5): versjonene for skrevne rader + hoppede rad-id-er.
              rader: txResultat.skrevneRader,
              hoppetOver: txResultat.hoppetOver,
              ...(harHoppedeRader(txResultat.hoppetOverRader)
                ? { hoppetOverRader: txResultat.hoppetOverRader }
                : {}),
            },
          });
        } catch (e) {
          if (e instanceof SedelAttestertConflict) {
            // 2b: sedelen ble attestert av leder i skrive-vinduet. Returner
            // server-tilstanden som `conflict` (samme form som accepted-vakten
            // over). Klienten overskriver lokal med serverData og setter
            // syncStatus="conflict" (timerSync.ts) — den skal PULLE server-
            // tilstand, ikke retry blindt (en retry ville få samme conflict).
            const attestert = await ctx.prismaTimer.dailySheet.findUnique({
              where: { clientUuid: lokal.clientUuid },
            });
            if (attestert) {
              resultater.push({
                clientUuid: lokal.clientUuid,
                resultat: "conflict",
                serverData: {
                  id: attestert.id,
                  status: attestert.status as DagsseddelStatus,
                  lederKommentar: attestert.lederKommentar,
                  attestertVed: attestert.attestertVed?.toISOString() ?? null,
                  updatedAt: attestert.updatedAt.toISOString(),
                },
                feilmelding: "Sedlen ble attestert av leder og kan ikke endres",
              });
              continue;
            }
            // Falt bort mellom tx-rollback og re-lesning (svært sjelden) → la
            // klient retry (transient).
            resultater.push({
              clientUuid: lokal.clientUuid,
              resultat: "feilet",
              feilmelding: "Sedelen endret tilstand under synk",
            });
            continue;
          }
          if (e instanceof TRPCError) {
            // Tilgangsfeil (FORBIDDEN fra verifiserProsjektmedlem) er permanent
            // — klienten kan ikke fikse dette med retry → `avvist` (SYNC-1).
            resultater.push({
              clientUuid: lokal.clientUuid,
              resultat: "avvist",
              feilmelding: e.message,
              ...(e.cause instanceof NokkelFeil
                ? { feilNokkel: e.cause.feilNokkel, feilParam: e.cause.feilParam }
                : {}),
              serverStatus: serverStatusFoer,
            });
            continue;
          }
          if (e instanceof Prisma.PrismaClientKnownRequestError) {
            // S2 (2026-07-11): P2002 på @@unique([userId, dato]) er en
            // identitetskollisjon — server har allerede en sedel for denne
            // datoen under en ANNEN clientUuid (registrert på web/annen enhet).
            // Speil `opprett` (findUnique userId_dato) og returner `conflict`
            // med server-sedelens identitet i stedet for `avvist`, så mobil kan
            // forsone (re-nøkle + additiv push) i stedet for å miste arbeiderens
            // offline-rader. `dato` er ikke i scope her (block-scoped i try) —
            // recompute fra lokal.
            if (e.code === "P2002") {
              const kollisjonDato = new Date(lokal.dato);
              const eksisterende = await ctx.prismaTimer.dailySheet.findUnique({
                where: {
                  userId_dato: { userId: ctx.userId, dato: kollisjonDato },
                },
              });
              // Kun ekte dato-kollisjon (annen clientUuid) blir conflict. Annen
              // P2002 (f.eks. rad-id-PK) → behold `avvist` (permanent, klienten
              // kan ikke rette via retry).
              if (
                eksisterende &&
                eksisterende.clientUuid !== lokal.clientUuid
              ) {
                // A-1a (V19.7, M11) — den VANLIGSTE saken: dagen er ført på PC
                // først, telefonen pusher etterpå og får P2002. Her, FØR mobilen
                // nøkler om, sjekkes overlapp mot server-sedelens rader. Alle
                // server-rader overlever (mobilens rader finnes ikke på serveren
                // ennå — create-en traff P2002), så unionen = serverRader ∪ payload.
                // Treff → forslag lagret i egen tx (lesning + skriving på SAMME tx,
                // test 1c TOCTOU) → "overlapp"/"laast". Ikke treff → "dato_kollisjon"
                // (dagens re-nøkle + additiv push, V19.4). sheet_timer URØRT uansett.
                const aarsak = await ctx.prismaTimer.$transaction(async (tx) => {
                  const serverRader = await tx.sheetTimer.findMany({
                    where: { sheetId: eksisterende.id },
                    select: { fraTid: true, tilTid: true },
                  });
                  if (!finnOverlappMotServer(serverRader, lokal.timer)) {
                    return "dato_kollisjon" as const;
                  }
                  return await lagreOverlappForslag(
                    tx,
                    eksisterende.id,
                    // § 11.3: flagget følger raden inn i forslaget.
                    lokal.timer.map((t) => ({ ...t, utenProsjekt: t.utenProsjekt === true })),
                    lokal.projectId ?? null,
                  );
                });
                resultater.push({
                  clientUuid: lokal.clientUuid,
                  resultat: "conflict",
                  // A-2: eksplisitt årsak. "dato_kollisjon" speiler dagens oppførsel
                  // (re-nøkle + additiv push); "overlapp" → forslag lagret, velg;
                  // "laast" → server-sedelen er sent/accepted, server-wins.
                  aarsak,
                  serverData: {
                    id: eksisterende.id,
                    clientUuid: eksisterende.clientUuid,
                    status: eksisterende.status as DagsseddelStatus,
                    lederKommentar: eksisterende.lederKommentar,
                    attestertVed:
                      eksisterende.attestertVed?.toISOString() ?? null,
                    updatedAt: eksisterende.updatedAt.toISOString(),
                    // Funn 1: A-1a skriver ingenting fra pushen.
                    skrevet: false,
                  },
                  // Ingen feilmelding: dette er et MASKINSIGNAL til mobilen om å
                  // forsone identiteten (re-nøkle + additiv re-push, timerSync M1),
                  // ikke en handling arbeideren skal gjøre. Brukerteksten eies av
                  // klienten (i18n `timer.sync.slattSammen`) — serveren har ingen
                  // i18n, og den gamle strengen «dine timer slås sammen med den»
                  // beskrev en manuell fremtidig handling som ikke lenger finnes.
                });
                continue;
              }
              resultater.push({
                clientUuid: lokal.clientUuid,
                resultat: "avvist",
                feilmelding: "Duplisert dagsseddel for samme dato",
              });
              continue;
            }
            // Andre Prisma-koder kan være transiente (DB-blip, deadlock) →
            // `feilet` så de retries.
            resultater.push({
              clientUuid: lokal.clientUuid,
              resultat: "feilet",
              feilmelding: `DB-feil: ${e.code}`,
            });
            continue;
          }
          // Ukjent feil — la klient retry
          const melding = e instanceof Error ? e.message : "Ukjent feil";
          resultater.push({
            clientUuid: lokal.clientUuid,
            resultat: "feilet",
            feilmelding: melding,
          });
        }
      }

      return { serverTid: new Date().toISOString(), resultater };
    }),

  // ============================================================================
  //  Maskin-rader (C9 2026-05-02) — sheet_machines lever i db-timer fordi
  //  Timer eier dagsseddelen. Equipment-katalog leveres av Maskin-modul via
  //  service-lag (cross-modul-konvensjon per arkitektur-syntese § 6.1.1).
  //  Equipment er svak FK (ingen @relation) → org-isolasjon MÅ håndheves i
  //  app-lag: §2.D validerer vehicleId mot firmaets register på alle
  //  SheetMachine-skrive-stier (verifiserKjoretoyTilhørerFirma).
  // ============================================================================

  maskin: router({
    tilfoy: protectedProcedure
      .input(
        z.object({
          sheetId: z.string().uuid(),
          projectId: z.string().uuid(),
          externalCostObjectId: z.string().uuid().nullable().optional(),
          byggeplassId: z.string().uuid().nullable().optional(),
          vehicleId: z.string().uuid(),
          timer: z.number().min(0).max(24),
          mengde: z.number().min(0).nullable().optional(),
          enhet: z.string().max(20).nullable().optional(),
          fraTid: z.string().nullable().optional(),
          tilTid: z.string().nullable().optional(),
          // Kort-id (spec § 4.3): valgfri. Uten → regel 3.
          kortId: z.string().uuid().nullable().optional(),
          // Ordre d2c-1 (R24): timeraden maskinen gikk på. Påkrevd for maskin som
          // krever timerad; da følger maskinen radens kort (K6).
          sheetTimerId: z.string().uuid().nullable().optional(),
        }).superRefine(refineFraForTil),
      )
      .mutation(async ({ ctx, input: inn0 }) => {
        // (c2b): eieren som før, eller attestanten på en sendt dag (`sedelForNyLinje`).
        const { sheet } = await sedelForNyLinje(ctx, inn0.sheetId, inn0.projectId);
        await krevNyLinjeKortAapen(ctx.prismaTimer, ctx.userId, sheet, [inn0.kortId]); // W-B93 runde 28
        const inn = { ...inn0, sheetId: sheet.id };
        await sjekkAldersgrense(sheet.organizationId, sheet.status, sheet.dato);

        // w3a (A7, S4 C): føring fra jobben (kall med kort-id) lagres med timeradens sted —
        // den oppgitte timeraden, ellers jobbens første arbeidsrad. Uten kort-id (dagskort-
        // modus) lagres vinduets sted uendret.
        const input = { ...inn, ...(await jobbStedForMaskin(ctx.prismaTimer, inn)) };

        // §2.D: vehicleId (maskin-kostnadsbærer) må tilhøre firmaet. Svak FK
        // mot Equipment (db-maskin) → org-isolasjon håndheves i app-lag.
        await verifiserKjoretoyTilhørerFirma(input.vehicleId, sheet.organizationId);
        // POST (14): firma-grense på rad-projectId — som tilfoyTimerRad.
        await verifiserProsjekterTilhørerFirma([input.projectId], sheet.organizationId);
        // Runde 24 steg 8: arbeideren som fører egne timer — medlem eller internt prosjekt.
        await verifiserArbeiderProsjekter(ctx.userId, sheet.userId, [input.projectId], sheet.organizationId);
        // Ordre (10): byggeplassen må høre til radens prosjekt.
        await krevByggeplassIProsjekt(input.byggeplassId, input.projectId);
        // POST (14): underprosjektet må høre til radens prosjekt og sedelens firma.
        await krevEcoerIProsjekt([input], sheet.organizationId);

        // w9: maskin høyst jobbens arbeid sjekkes sist i transaksjonen under.

        // Ordre d2c-1 (R24): kobling til timerad før skriving.
        const kobling = await krevKoblingVedFoering(ctx.prismaTimer, ctx.prismaMaskin, {
          sheetId: input.sheetId,
          projectId: input.projectId,
          vehicleId: input.vehicleId,
          sheetTimerId: input.sheetTimerId ?? null,
        });
        if (kobling && input.kortId && input.kortId !== kobling.kortId) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Maskinen må stå i samme prosjektkort som timeraden den går på.",
          });
        }

        // Kort-id (spec § 4.3): oppgitt id valideres før skriving; uten → regel 3.
        const kortKontekst = await lastSedelKortKontekst(ctx.prismaTimer, input.sheetId);
        await validerOppgittKortId(ctx.prismaTimer, kortKontekst, input.kortId, {
          projectId: input.projectId,
          byggeplassId: input.byggeplassId ?? null,
          externalCostObjectId: input.externalCostObjectId ?? null,
        });
        // F4-1d: rad-write + touchSedel atomisk.
        const rad = await ctx.prismaTimer.$transaction(async (tx) => {
          const maskinFoer = await lesMaskinJobbTilstand(tx, ctx.prismaMaskin, input.sheetId);
          const ny = await tx.sheetMachine.create({
            data: {
              sheetId: input.sheetId,
              projectId: input.projectId,
              externalCostObjectId: input.externalCostObjectId ?? null,
              byggeplassId: input.byggeplassId ?? null,
              vehicleId: input.vehicleId,
              timer: input.timer,
              mengde: input.mengde ?? null,
              enhet: input.enhet ?? null,
              fraTid: input.fraTid ?? null,
              tilTid: input.tilTid ?? null,
              kortId: input.kortId ?? kobling?.kortId ?? null,
              sheetTimerId: kobling ? (input.sheetTimerId ?? null) : null,
            },
          });
          await touchSedel(tx, input.sheetId);
          const { kortIdFor } = await sikreKortId(tx, input.sheetId, { kontekst: kortKontekst });
          const koblet = await koblMaskinerTilJobb(tx, ctx.prismaMaskin, input.sheetId, [ny.id]);
          // Runde 7 (Kenneth: «Ja, arv timeraden»): koblet maskin får timeradens underprosjekt.
          const arvet = await arvTimeradEcoForMaskiner(tx, [ny.id]);
          await krevIngenNyeMaskinBrudd(tx, ctx.prismaMaskin, input.sheetId, maskinFoer);
          return {
            ...ny,
            externalCostObjectId: arvet.has(ny.id) ? (arvet.get(ny.id) ?? null) : ny.externalCostObjectId,
            sheetTimerId: koblet?.get(ny.id) ?? ny.sheetTimerId,
            kortId: kortIdFor.get(ny.id) ?? ny.kortId ?? null,
          };
        });
        await loggLinjeLagtTil(ctx, sheet, input.projectId, "maskin", rad.id);
        return rad;
      }),

    oppdater: protectedProcedure
      .input(
        z.object({
          id: z.string().uuid(),
          vehicleId: z.string().uuid().optional(),
          externalCostObjectId: z.string().uuid().nullable().optional(),
          timer: z.number().min(0).max(24).optional(),
          mengde: z.number().min(0).nullable().optional(),
          enhet: z.string().max(20).nullable().optional(),
          // Maskin-fra-til (2026-05-17): la rediger-modus oppdatere
          // fra/til-tid. tilfoy-routen aksepterte allerede disse — oppdater
          // var glemt. Symmetri med SheetTimer.oppdater (T.4 PR 2).
          fraTid: z.string().nullable().optional(),
          tilTid: z.string().nullable().optional(),
          // Ordre (10): som oppdaterTimerRad — utelatt = urørt, null = tøm.
          byggeplassId: z.string().uuid().nullable().optional(),
          // Ordre d2c-1 (R24): utelatt = urørt, null = uten timerad.
          sheetTimerId: z.string().uuid().nullable().optional(),
        }).superRefine(refineFraForTil),
      )
      .mutation(async ({ ctx, input }) => {
        const rad = await ctx.prismaTimer.sheetMachine.findUnique({
          where: { id: input.id },
        });
        if (!rad) throw new TRPCError({ code: "NOT_FOUND" });

        const sheet = await hentEgenDagsseddel(
          ctx.prismaTimer,
          ctx.userId,
          rad.sheetId,
        );
        if (!erRedigerbar(sheet.status)) {
          throw new TRPCError({
            code: "PRECONDITION_FAILED",
            message: `Dagsseddel er låst (status: ${sheet.status})`,
          });
        }
        krevIkkeLaast([rad]); // W-B93
        await sjekkAldersgrense(sheet.organizationId, sheet.status, sheet.dato);

        // §2.D: valider ny vehicleId mot firmaets maskinregister når en ID
        // settes. vehicleId er optional (ikke nullable) → if dekker undefined.
        if (input.vehicleId) {
          await verifiserKjoretoyTilhørerFirma(input.vehicleId, sheet.organizationId);
        }

        const data: Prisma.SheetMachineUpdateInput = {};
        if (input.vehicleId !== undefined) data.vehicleId = input.vehicleId;
        if (input.timer !== undefined) data.timer = input.timer;
        if (input.mengde !== undefined) data.mengde = input.mengde;
        if (input.enhet !== undefined) data.enhet = input.enhet;
        if (input.externalCostObjectId !== undefined) {
          // POST (14): valideres mot RADENS prosjekt og sedelens firma.
          await krevEcoerIProsjekt(
            [{ externalCostObjectId: input.externalCostObjectId, projectId: rad.projectId }],
            sheet.organizationId,
          );
          data.externalCostObjectId = input.externalCostObjectId;
        }
        if (input.fraTid !== undefined) data.fraTid = input.fraTid;
        if (input.tilTid !== undefined) data.tilTid = input.tilTid;
        if (input.byggeplassId !== undefined) {
          await krevByggeplassIProsjekt(input.byggeplassId, rad.projectId);
          data.byggeplassId = input.byggeplassId;
        }

        // w9: maskin høyst jobbens arbeid sjekkes sist i transaksjonen under.

        // Ordre d2c-1 (R24): raden slik den blir, må ha gyldig kobling når maskinen
        // krever timerad — også en eldre ukoblet rad som endres.
        const kobling = await krevKoblingVedFoering(ctx.prismaTimer, ctx.prismaMaskin, {
          sheetId: rad.sheetId,
          projectId: rad.projectId,
          vehicleId: input.vehicleId ?? rad.vehicleId,
          sheetTimerId: input.sheetTimerId !== undefined ? input.sheetTimerId : rad.sheetTimerId,
        });
        if (input.sheetTimerId !== undefined) data.sheetTimerId = kobling ? input.sheetTimerId : null;

        // F4-1d: rad-write + touchSedel atomisk. Kort-id: uendret nøkkel → står; ellers
        // regel 3 (koblet maskin følger raden, K6).
        const kortKontekst = await lastSedelKortKontekst(ctx.prismaTimer, rad.sheetId);
        data.kortId = kobling ? kobling.kortId : kortIdForSkriving(kortKontekst, {
          lagret: rad,
          ny: {
            projectId: rad.projectId,
            byggeplassId: input.byggeplassId !== undefined ? input.byggeplassId : rad.byggeplassId,
            externalCostObjectId:
              input.externalCostObjectId !== undefined ? input.externalCostObjectId : rad.externalCostObjectId,
          },
        });
        return ctx.prismaTimer.$transaction(async (tx) => {
          const maskinFoer = await lesMaskinJobbTilstand(tx, ctx.prismaMaskin, rad.sheetId);
          const oppdatert = await tx.sheetMachine.update({ where: { id: input.id }, data });
          await touchSedel(tx, rad.sheetId);
          const { kortIdFor } = await sikreKortId(tx, rad.sheetId, { kontekst: kortKontekst });
          const koblet = await koblMaskinerTilJobb(tx, ctx.prismaMaskin, rad.sheetId, [input.id]);
          // Runde 7: koblet maskin får timeradens underprosjekt (utledes, avvises ikke).
          const arvet = await arvTimeradEcoForMaskiner(tx, [input.id]);
          await krevIngenNyeMaskinBrudd(tx, ctx.prismaMaskin, rad.sheetId, maskinFoer);
          return {
            ...oppdatert,
            ...(arvet.has(input.id) ? { externalCostObjectId: arvet.get(input.id) ?? null } : {}),
            sheetTimerId: koblet?.get(input.id) ?? oppdatert.sheetTimerId,
            kortId: kortIdFor.get(input.id) ?? oppdatert.kortId ?? null,
          };
        });
      }),

    fjern: protectedProcedure
      .input(z.object({ id: z.string().uuid() }))
      .mutation(async ({ ctx, input }) => {
        const rad = await ctx.prismaTimer.sheetMachine.findUnique({
          where: { id: input.id },
        });
        if (!rad) throw new TRPCError({ code: "NOT_FOUND" });

        const sheet = await hentEgenDagsseddel(
          ctx.prismaTimer,
          ctx.userId,
          rad.sheetId,
        );
        if (!erRedigerbar(sheet.status)) {
          throw new TRPCError({
            code: "PRECONDITION_FAILED",
            message: `Dagsseddel er låst (status: ${sheet.status})`,
          });
        }
        krevIkkeLaast([rad]); // W-B93

        // F4-1d: rad-write + touchSedel atomisk. SL1: på returnert dag skrives sporet i samme
        // transaksjon.
        const [slettet] = await ctx.prismaTimer.$transaction([
          ctx.prismaTimer.sheetMachine.delete({ where: { id: input.id } }),
          touchSedel(ctx.prismaTimer, rad.sheetId),
          ...(sheet.status === "returned"
            ? [ctx.prismaTimer.sheetRadHistorikk.createMany({ data: [byggSlettePost("maskin", rad, ctx.userId, new Date())] })]
            : []),
        ]);
        return slettet;
      }),
  }),

  // ============================================================================
  //  hentDagstotal (C9 2026-05-02) — sum timer på tvers av prosjekter for én
  //  bruker × én dato. Brukstilfelle: mobil viser «Du har ført Xt i dag på N
  //  prosjekter» øverst i ny-dagsseddel-flyten. Multi-sedel per dag er gyldig
  //  per unique-constraint (userId, projectId, dato).
  // ============================================================================

  hentDagstotal: protectedProcedure
    .input(
      z.object({
        userId: z.string().uuid().optional(), // default = innlogget bruker
        dato: z.string(), // ISO YYYY-MM-DD
        // Valgt/innlogget firma (Kenneth-vedtak 2026-10-09). Utelatt → egen org.
        organizationId: z.string().uuid().optional(),
      }),
    )
    .query(async ({ ctx, input }) => {
      const orgId = await resolverOrgFraInput(ctx.userId, input.organizationId);
      const userId = input.userId ?? ctx.userId;

      // Hvis bruker ber om noen andres dagstotal: krev admin
      if (userId !== ctx.userId) {
        if (!(await erAdminForAnnensSedel(ctx.userId, orgId))) {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "Krever admin for å se andres dagstotal",
          });
        }
      }

      const dato = new Date(input.dato);

      const sedler = await ctx.prismaTimer.dailySheet.findMany({
        where: {
          organizationId: orgId,
          userId,
          dato,
        },
        include: { timer: true },
      });

      // T.1 (2026-05-11): projectId ligger på rad. Aggregér per (sheetId, projectId)
      // for å beholde dagens UI-kontrakt («Du har ført Xt på N prosjekter»).
      type SheetProsjektRad = {
        sheetId: string;
        // Kort-id-spec § 11.4: null = fravær uten prosjekt (egen bøtte «Fravær»).
        projectId: string | null;
        status: string;
        timer: number;
      };
      const radPerProsjekt = new Map<string, SheetProsjektRad>();
      for (const s of sedler) {
        for (const t of s.timer) {
          const noekkel = `${s.id}|${t.projectId}`;
          const eksisterende = radPerProsjekt.get(noekkel);
          if (eksisterende) {
            eksisterende.timer += Number(t.timer);
          } else {
            radPerProsjekt.set(noekkel, {
              sheetId: s.id,
              projectId: t.projectId,
              status: s.status,
              timer: Number(t.timer),
            });
          }
        }
      }
      const projektIder = Array.from(
        new Set(
          Array.from(radPerProsjekt.values()).flatMap((r) => (r.projectId ? [r.projectId] : [])),
        ),
      );
      const prosjekter =
        projektIder.length === 0
          ? []
          : await prisma.project.findMany({
              where: { id: { in: projektIder } },
              select: { id: true, name: true },
            });
      const prosjektMap = new Map(prosjekter.map((p) => [p.id, p]));

      const perProsjekt = Array.from(radPerProsjekt.values()).map((r) => ({
        sheetId: r.sheetId,
        projectId: r.projectId,
        projectNavn: r.projectId ? (prosjektMap.get(r.projectId)?.name ?? null) : null,
        status: r.status,
        timer: r.timer,
      }));

      const totalTimer = perProsjekt.reduce((acc, p) => acc + p.timer, 0);

      return {
        dato: input.dato,
        userId,
        totalTimer,
        antallSedler: sedler.length,
        perProsjekt,
      };
    }),
});

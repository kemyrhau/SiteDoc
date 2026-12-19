export { utledMinRolle, utledDokumentRettighet, beregnHarBallen, utledFlytRettighet, TERMINALE_DOKUMENTSTATUSER } from "./flytRolle";
export type { FlytBrukerInfo, FlytMedlemInfo, DokumentKontekst, DokumentRettighet, DokumentRettighetInput, HarBallenDokument, HarBallenBruker, FlytMedlemRedigering, FlytRedigeringBruker } from "./flytRolle";
export { hentRolleFiltrertHandlinger, erTillattForRolle, hentHandlingEierRoller, flytRettighetNoekkel, ROLLE_HANDLINGER_DEFAULTS, PROSJEKTADMIN_ROLLE } from "./statusHandlinger";
export type { RettighetsOverrides, AdminNiva } from "./statusHandlinger";
export { vaerkodeTilTekst, finnVaerTimeIndeks, byggVaerSnapshot } from "./vaer";
export type { VaerHourly, VaerSnapshot } from "./vaer";
export { nesteBildeNr, nummererRepeaterBilder, leggTilVedleggIRad } from "./bildeNr";
export { kanBla, blaIndeks, klemIndeks, indeksEtterSletting, type BlaRetning } from "./bildeBla";
export { erLokalVedleggUrl, erServerVedleggUrl, bevarOriginalUrl, vedleggSignatur, vedleggEndret, harLokaltVedlegg, sammenstillMedLokaleVedlegg, utelatFeltMedLokaleVedlegg } from "./vedleggLokal";
export { feltKartFraRad, medFeltKart, settVedleggUrlIDokument, settOriginalUrlIDokument, flatUtOriginaler } from "./repeaterRad";
export { beregnSynligeMapper } from "./mappeTilgang";
export type { MappeTilgangInput, BrukerTilgangInfo, SynligeMapperResultat } from "./mappeTilgang";
export { hentStatusHandlinger, hentPosisjonFiltrertHandlinger } from "./statusHandlinger";
export type { StatusHandling, PosisjonHandlingKontekst } from "./statusHandlinger";
export { IKKE_SLETTET, KUN_SLETTET, PAPIRKURV_DAGER, dagerIgjen } from "./softDelete";
export { GRATIS_DOKUMENT_GRENSE, grenseNaadd } from "./prosjektGrense";
export type { GrenseVilkaar } from "./prosjektGrense";
export { beregnTransformasjon, gpsTilTegning, tegningTilGps, erInnenforTegning, beregnKalibreringsFeil, beregnByggeplassGeofence, avstandMeter } from "./georeferanse";
export type { Transformasjon } from "./georeferanse";
export {
  utledMmPrPiksel,
  parseMalestokk,
  finnMalestokkFraTekst,
  loesGrepMalestokk,
  pikselAvstand,
  malMm,
  malPolylinjeMm,
  malArealMm2,
  kanMale,
  utledScaleKildeVedLagring,
  kalibrerMalestokk,
  laasVinkel,
  aksehjelpelinje,
  snapTilPunkt,
  snapTil90Linje,
  filtrerSynligePunkter,
  beregnSnap,
  inverseRoterKlikk,
} from "./maaling";
export type { Punkt, ScaleKilde, Hjelpelinjer, Utsnitt, Referanselinje, LaasDetalj, SnapInn, SnapResultat } from "./maaling";
export {
  TOM_MALETILSTAND,
  minPunkter,
  aktivMaling,
  harPaagaaende,
  startMaling,
  leggTilPunkt,
  settFerdig,
  gjenoppta,
  flyttPunkt,
  flyttPunktIMaling,
  velgMaling,
  slettAktiv,
  slettAlle,
  avsluttAktiv,
  finnNaermestePunkt,
  finnMalingTreff,
  finnNaermesteKant,
  settInnPunktPaaKant,
  nyKantPunktIndeks,
  fjernPunkt,
} from "./malinger";
export type { MaleVerktoy, Maling, MaleTilstand } from "./malinger";
export { avstandM, gjenkjennSted, tolkStart, tolkSlutt, velgDestinasjon, erInnenfor, polygonArealM2, sentroidePunkter, erEnkeltPolygon, korridorFraLinje, tilGeofencer, geofenceForm, GEOFENCE_GRENSER } from "./sted";
export type { GpsPunkt, Geofence, Sirkel, Polygon, Treff, TolketSted, Startsted, Sluttsted, Destinasjon, VelgDestinasjonArgs } from "./sted";
export { klassifiserReise, løsReiseLonnsartId, grensepunktTraff, erReiseLonnsart, REISE_LONNSART_REGEX } from "./reise";
export type {
  ReiseKategori,
  ReiseRegelsett,
  ReiseEnhet,
  ReiseMaaling,
  ReiseGrensepunkt,
  ErReiseKontekst,
  ReiseRetning,
  ReiseKilde,
  TidKilde,
  NormStatus,
  ReiseRegelSnapshot,
  OverforingSnapshot,
  NormSnapshot,
} from "./reise";
export {
  løsReiseKnappLonnsart,
  reiseLonnsartKandidater,
  arbeidOgReise,
  arbeidOgReiseVisning,
  arbeidUtenReise,
  sendDagenTekst,
} from "./reiseSkille";
export { dagssumFraMinutter, timerFraMinutter, type MinuttRad } from "./timerFraMinutter";
export type {
  ReiseKnappLonnsart,
  ReiseKnappResultat,
  ArbeidReiseRad,
  SendDagenTekst,
} from "./reiseSkille";
export {
  klassifiserManuellReise,
  tilManuellReiseSpor,
  manuellReiseForklaringTekst,
  manuellReiseTerskelTekst,
  manuellReiseManglerArt,
  løsReiseKort,
  løsOverforingKort,
  medOverforingPeriodeId,
  kontorReiseRute,
  annetStedTekst,
  løsAnnetStedKort,
  løsAnnetStedHjemreise,
  finnApenAnnetStedReise,
  finnDagsramme,
  klokkeTilMin,
  minTilKlokke,
  delVedMidnatt,
  midnattPartnerDato,
  lesMidnattDel,
  finnReiseSomEnderPaaKontor,
  finnKantFlytt,
  sluttEtterStartIJobb,
  startEtterSluttIJobb,
  finnJobbTid,
} from "./reiseManuell";
export { sekvenserReisekjede } from "./reiseKjede";
export type { KjedeKort } from "./reiseKjede";
export type {
  ManuellReiseInput,
  ManuellReiseForklaring,
  ManuellReiseKlassifisering,
  ManuellReiseSpor,
  ReiseKortRetning,
  ReiseKortNaar,
  ReiseKortSperre,
  OverforingKortInput,
  ReiseKortInput,
  ReiseKortResultat,
  ReiseKortUtenKjoretid,
  MidnattVei,
  MidnattDel,
  MidnattDeling,
  MidnattMerke,
  KantFlyttRad,
  KantFlytt,
  AnnetStedReiseRad,
  ApenAnnetStedReise,
} from "./reiseManuell";
export { løsOppmote, finnFastOppmotested, trengerOppmoteValg, tilIsoDato, finnPeriodeKonflikt, finnOverforinger, byggOverforingOppslag, leggTilDager, periodeDatoFraOverforing, planleggOverforing, erApenOverforing, erEgenOverforing, finnEgenOverforing, overforingKonflikt, kontorOverforingOppsett, kontorOverforingRetning, gjeldendeMidlertidig, gjelderFraForslag, sisteDagForslag, avsluttSisteDagForslag, planleggOppmoteBytte, planleggAvslutt } from "./oppmote";
export type { OppmotePeriodeType, OppmotePeriodeInput, OppmoteResultat, Overforing, OverforingSted, DagsforslagOverforingOppslag, DagsforslagOverforingCelle, OverforingPeriode, OverforingPlan, KontorOverforingOppsett, OppmoteByttValg, OppmoteByttKall, OppmoteBytte } from "./oppmote";
export { utmTilWgs84, ntmTilWgs84, konverterTilWgs84, detekterKoordinatSystem, EPSG_TIL_SYSTEM } from "./koordinatKonvertering";
export type { KoordinatSystem } from "./koordinatKonvertering";
export { wgs84TilUtm, wgs84TilNtm, wgs84TilProjeksjon, gpsTil3D, tredjeTilGps } from "./koordinatBro";
export type { IfcOpprinnelse } from "./koordinatBro";
export { kompetanseStatus } from "./kompetanseStatus";
export type { KompetanseStatus } from "./kompetanseStatus";
export { harTegningsmarkor } from "./tegningsmarkor";
export type { MarkorFelter } from "./tegningsmarkor";
export { finnTegningsnummer, finnTegningstype, TEGNINGSNUMMER_MONSTER } from "./tegningMetadata";
export { byggBibliotekRader, bibliotekFaseHeadingLabel, faseFraHeadingLabel } from "./bibliotekRader";
export type { BibliotekFeltData, BibliotekRadData } from "./bibliotekRader";
export {
  nesteLedd,
  forrigeBallLedd,
  avledStatus,
  harBallenPosisjon,
  retningsrettigheter,
  finnPosisjon,
  gjenapnePosisjon,
  byggPosisjonsLedd,
  utledMottakerForPosisjon,
  ansvarsmerkeKey,
  seerErBakover,
  erAvsenderledd,
  erMedlemAvFlyt,
} from "./flytPosisjon";
export type {
  LeddKlassifisering,
  FlytPosisjonLedd,
  FlytBruker,
  AvledStatusFakta,
  AvledetVisning,
  RaFlytMedlem,
  Mottaker,
} from "./flytPosisjon";
export { normaliserRegnummer, erGyldigRegnummer } from "./regnummer";
export { prefiksFraReferanse } from "./prefiks";
export { formaterNummer } from "./dokumentnummer";
export { lesSignaturVerdi, formaterSignaturLinje, formaterSignaturTidspunkt, signaturTidspunktNaa } from "./signaturVerdi";
export type { SignaturVerdi } from "./signaturVerdi";
export {
  EPSILON_MASKIN_TIMER,
  maskinBucketNokkel,
  maskinJobbNokkel,
  jobbArbeidSum,
  beregnJobbMaskinBrudd,
  nyeEllerOkteBrudd,
  maskinHoyst,
  maskinHoystPerRad,
  maskinForslagFraJobb,
  overMaskinHoyst,
  doegnOverArbeid,
} from "./maskinKapasitet";
export type {
  JobbArbeidRad,
  JobbMaskinRad,
  MaskinJobbBrudd,
  DoegnOverArbeid,
} from "./maskinKapasitet";
export {
  byggDetaljRader,
  kolonnerMedInnhold,
  grupperDetaljRader,
  flatDetaljRader,
  losTimerKolonner,
  visningsStatus,
  erAttestertStatus,
  kolonnerMedStatus,
  medMaskintimerIntern,
  TIMER_KOL_KEYS,
  PROSJEKTNUMMER_KOLONNER,
  TIMER_KOL_KEYS_UTEN_PROSJEKTNUMMER,
  TIMER_KOL_I18N,
  TIMER_KOL_BREDDE,
  INTERNE_TIMER_KOLONNER,
  ALLE_RADTYPER,
  TIMER_TABELL_NYE_KOL,
  TIMER_TABELL_KOL_KEYS,
  TIMER_TABELL_KOL,
  TIMER_TABELL_STANDARD,
  TIMER_TABELL_KOL_BREDDE,
  TIMER_TABELL_TILLAGT,
  erOvertidsnivaa,
  sumOvertidTimer,
  timerTabellVerdi,
  vareOgMengdeTekst,
  antallUnderlinjer,
} from "./timerDetaljRader";
export type {
  DetaljRadType,
  ProsjektNumre,
  DetaljRad,
  DetaljEksportKilde,
  KildeMaskin,
  KildeLosMaskin,
  MaskinMerke,
  KolonneTilstedevaerelse,
  TimerKolKey,
  TimerKolBredde,
  Gruppering,
  DetaljSubtotal,
  DetaljGruppe,
  DetaljVisuellRad,
  TimerTabellKolKey,
  TimerTabellRadType,
  TimerTabellKolDef,
  TimerTabellMaskin,
  TimerTabellVare,
  TimerTabellLinje,
} from "./timerDetaljRader";
export {
  byggFakturaPoster,
  brukerFakturaPoster,
  brukerLinjer,
  FAKTURA_OPPSETT,
  FAKTURA_OPPSETT_BYGGET,
  type FakturaOppsett,
  type FakturaGrunnlag,
  type FakturaPost,
  type FakturaProsjekt,
  type FakturaSum,
  type FakturaMaskinLinje,
  type FakturaGruppe,
  type StatusAndel,
  statusRang,
} from "./fakturaPoster";
export {
  POSTER_TEKST_KOLONNER,
  POSTER_UTEN_EGEN_KOLONNE,
  POSTER_I_TALLBLOKK,
  posterKolonner,
  posterRekkefolgeTilValg,
  internPosterTabell,
  erPosterTall,
  posterCelleTekst,
  fakturaPosterKolonner,
  byggPosterTabell,
  erBlandetStatus,
  type PosterTekstKol,
  type PosterKol,
  type PosterKolonne,
  type PosterCelle,
  type PosterRad,
  type PosterTabell,
} from "./posterTabell";
export {
  LINJER_UTEN_KOLONNE,
  LINJER_TALL_KOLONNER,
  LINJER_SUM_KOLONNER,
  LINJER_JOBB_KOLONNER,
  linjerKolonner,
  byggLinjerTabell,
  kategoriSumRader,
  linjerRekkefolgeTilValg,
  LINJER_REISE_GRUPPE,
  REISE_AV_BRYTER,
  REISE_OVER_TERSKEL_VED_REISE_AV,
  reiseAvIValg,
  type KategoriSumRad,
  type KategoriSum,
  type LinjerTabell,
} from "./linjerTabell";
export {
  detaljCelleVerdi,
  detaljTypeEtikett,
  detaljBetegnelse,
  lonnsartTypeEtikett,
  satsEnhetEtikett,
  statusEtikett,
  detaljCelleNokler,
  oversettFraKart,
  KJENTE_EKSPORT_STATUSER,
  DETALJ_CELLE_NAVN_NOKLER,
  type DetaljOversett,
} from "./detaljCelle";
export {
  OVERTID_NIVAA_50,
  OVERTID_NIVAA_100,
  klassifiserArbeidstid,
  bruktAvNorm,
  velgOvertidLonnsart,
} from "./lonnsregel";
export type { ArbeidstidSegment, DognRad, OvertidLonnsartKandidat } from "./lonnsregel";
export { foreslaOvertidSplitt, vurderOvertidSplitt, tidEndretForOvertid } from "./overtidForslag";
export type { OvertidTidFelt } from "./overtidForslag";
export { regnJobbTid, validerJobbTid, erGyldigHhmm } from "./jobbTid";
export type { JobbTidLinje, JobbTidFeil, JobbTidResultat } from "./jobbTid";
export { tolkKlokkeslett } from "./klokkeslett";
export { foreslaMaskinDeling, erGyldigMaskinDeling } from "./maskinDeling";
export type { DelbarMaskin, MaskinDelingForslag } from "./maskinDeling";
export type {
  OvertidForslagRad,
  OvertidForslagDel,
  OvertidForslag,
  OvertidManglerArt,
  OvertidVurdering,
} from "./overtidForslag";
export {
  DEFAULT_PAUSE_ETTER_TIMER,
  pauseVinduFra,
  hhmmTilMin,
  minTilHhmm,
  pauseOverlappMin,
  effektiveTimerFraSpenn,
  tilFraAntall,
  PAUSE_TERSKEL_TIMER,
  pauseMinForDag,
  pauseVinduForDag,
  utledArbeidstidFraRader,
  dagensRammeVisning,
  avgjorRadPauseMin,
  avgjorRadPause,
  pauseFraForRad,
  fastPauseFraFor,
  dagPauseMinForNyttArbeid,
  dagsBruttoTimer,
  dagManglerPause,
  forsokInnsending,
  svarPaaPauseSporsmaal,
  fraFraTilOgAntall,
} from "./pauseBeregning";
export {
  tilErEtterFra,
  tidsromOverlapper,
  finnOverlappendeTidsrom,
  finnTidsromKonflikt,
  finnOverlappVarsel,
} from "./tidsromValidering";
export type { Tidsrom, TidsromKonflikt, OverlappVarsel } from "./tidsromValidering";
export {
  byggForsonInputFraValg,
  parForslagMotSedel,
  aktivtHelhetsvalg,
  helhetsvalgNokler,
  overlappBlokkererAttestering,
} from "./forsonValg";
export type {
  ForsonSide,
  ForsonGrunn,
  ForsonRad,
  ForsonOppdatering,
  ForsonNyRad,
  ForsonInput,
  OverlappSlot,
} from "./forsonValg";
export { parForRelink, planleggLinjeRelink } from "./forsonRelink";
export type { RelinkPar, RelinkLinje, RelinkData, RelinkPlan } from "./forsonRelink";
export { radInnholdLikt } from "./radInnhold";
export type { RadInnhold } from "./radInnhold";
export { finnSedlerÅSlette } from "./timerSyncSletting";
export type { Slettevindu, LokalSedelUtsnitt } from "./timerSyncSletting";
export { carveArbeidstider } from "./carveArbeidstid";
export type { CarveSegment, CarvetVindu } from "./carveArbeidstid";
export { beregnUkenorm, mandagIso } from "./ukenorm";
export {
  DAGTYPER,
  HELG_DAGTYPER,
  KALENDERTYPER_FOR_NORM,
  bestemDagtype,
  beregnDagensNorm,
} from "./dagNorm";
export type { Dagtype, HelgDagtype, HelgNormer, KalenderNormRad } from "./dagNorm";
export {
  harNormtak,
  erFravaerArt,
  restForFravaerMedTak,
  vurderFravaerNormtak,
  erNormtakBrudd,
  NORMTAK_TOLERANSE,
  byggNormtakBruddLinje,
} from "./fravaerNormtak";
export type {
  NormtakLonnsart,
  NormtakRad,
  FravaerNormtakVurdering,
  NormtakBruddData,
} from "./fravaerNormtak";
export type { UkenormResultat, UkenormDag } from "./ukenorm";
export { STANDARD_ARBEIDSTID_FALLBACK } from "./arbeidstidDefault";
export {
  beregnOvertidsgrunnlag,
  beregnUkeOvertidsgrunnlag,
  lesOvertidsgrunnlagFraSnapshot,
  beregnUkeAvvik,
  avvikRetning,
  ukeAvvikRader,
  beregnUkeregnestykke,
  harUkevarsel,
  ukevarselRader,
  lesUkeregnestykkeFraSnapshot,
  lesFrossetUkeFraSnapshot,
} from "./overtidsgrunnlag";
export type {
  OvertidRad,
  Overtidsgrunnlag,
  UkeSedelInput,
  UkeAvvik,
  UkeAvvikRadInput,
  Ukeregnestykke,
  FrossetUkeregnestykke,
  UkeregnestykkeDag,
  UkeregnestykkeDagInput,
} from "./overtidsgrunnlag";
// Kort-id-spec § 12 (ordre d2a): kort-gruppering, maskin → timerad (R24), prosjektnummer (E4).
export { grupperPaaKort, byggKortRader } from "./kortGruppering";
export type {
  KortRadBase,
  KortTimerInn,
  KortKobletInn,
  KortInn,
  KortLinjeGruppe,
  KortGruppe,
  KortGruppering,
  KortRadTimerInn,
  KortRadMaskinInn,
  KortRadVareInn,
  KortLinjeMaskin,
  KortLinjeVare,
  KortRadLinje,
} from "./kortGruppering";
export { maskinKreverTimerad, erGyldigTimeradKobling, finnMaskinerUtenTimerad, velgTimeradForMaskin } from "./maskinKobling";
export type { KoblingTimerRad, KoblingMaskinRad, KandidatTimerRad } from "./maskinKobling";
export { visProsjektnummer } from "./prosjektnummer";
export type { ProsjektnummerKilde } from "./prosjektnummer";
export {
  harFeltVerdi,
  beregnLaasteFelter,
  erUtfyllbartFelt,
  feltErBesvart,
  harMinstEttUtfyltFelt,
  IKKE_UTFYLLBARE_FELTTYPER,
} from "./feltLaasing";
export { løsKollisjonsVerdi, verdiErLik } from "./kollisjonReset";
export { TILBEHOR_REN_FJERNING_BASE } from "./rapportobjektTilbehor";
export { avgjorDokumentTilgang } from "./avgjorDokumentTilgang";
export type { TilgangsFakta, TilgangsResultat } from "./avgjorDokumentTilgang";
export {
  normaliserGrense,
  harGrense,
  grenseStatus,
  formaterGrense,
  beregnAvvik,
  byggAvvikLinje,
  byggKravHerkomst,
  utenforKravOppfylt,
  lesKravType,
  løsGrense,
} from "./grenseSjekk";
export type { Grense, GrenseStatus, KravType, GrenseVariant } from "./grenseSjekk";
export {
  erBetingelseOppfylt,
  erObjektSynlig,
  harEgetUtloserSett,
  settForelderBetingelseVerdier,
  BETINGELSE_EGEN_NOKKEL,
} from "./betingelse";
export type { SynlighetsObjekt } from "./betingelse";
export {
  grupperMedOverskrift,
  beregnSeksjonUtfylling,
  kanSlasSammen,
  nesteKollapsTilstand,
  IKKE_TELLBARE_FELTTYPER,
  SEKSJONSGRENSE_TYPER,
} from "./seksjoner";
export type { Seksjon, SeksjonUtfylling, SeksjonTilstand } from "./seksjoner";
export {
  HURTIGVALG_STANDARD,
  PERIODE_NOEKKEL,
  grenserForHurtigvalg,
  effektiveGrenser,
  innenforPeriode,
  erUgyldigIntervall,
  filtrerPaaPeriode,
  periodeDato,
  STATUS_PERIODEFELT,
} from "./periode";
export type { Periode, PeriodeHurtigvalg, PeriodeFelt, PeriodeRad } from "./periode";
export { ENDELSE_FRA_MIME, saniter, sikreEndelse } from "./filnavn";
export { velgOfflineListeKilde, velgDokumentVisning, velgHjemProsjektVisning } from "./offlineListe";
export type {
  OfflineListeKilde,
  OfflineListeTilstand,
  OfflineListeInput,
  OfflineListeValg,
  DokumentVisningInput,
  DokumentVisningValg,
  HjemProsjektVisning,
  HjemProsjektInput,
} from "./offlineListe";
export {
  avledSjekklisteFremdrift,
  avledPunktFremdrift,
  tellGodkjente,
  ukerTilFrist,
  isoUkeRef,
  avledPunktTilstand,
  OVER_FRIST_KANT,
} from "./kontrollplanFremdrift";
export type {
  PunktFremdrift,
  PunktTilstand,
  TilstandVisning,
  UkeRef,
} from "./kontrollplanFremdrift";
export { perspektivEtikett, utledPerspektiv, kvitteringEtikett, noeytralEtikett } from "./perspektivEtikett";
export {
  timerStatusEtikett,
  DAGSSEDDEL_STATUSER,
  DAGSSEDDEL_OVERGANGER,
  erGyldigDagsseddelOvergang,
  LAASTE_RAD_STATUSER,
  erLaastRadStatus,
  type DagsseddelStatus,
  type DagsseddelRolle,
} from "./timerStatus";
export type {
  BadgeVariant,
  Perspektiv,
  PerspektivDokumentType,
  PerspektivSeerKontekst,
  PerspektivEtikett,
} from "./perspektivEtikett";
export {
  UTLEGG_ORDNINGER,
  erGyldigOrdning,
  utledOrdning,
  baeresAvSheetUtlegg,
  krevesBelop,
  kreverKvittering,
  tillaterKvittering,
  eksportRute,
} from "./utleggOrdning";
export type {
  UtleggOrdning,
  UtledOrdningInput,
  EksportRute,
} from "./utleggOrdning";
export {
  LAGRING_MODELLER,
  DB_SNITT_BYTES,
  tomModellSum,
  aggregerLagring,
  dbVolumEstimatBytes,
  manglerStorrelsePerModell,
  formaterBytes,
} from "./lagring";
export type {
  LagringModell,
  LagringRad,
  ModellSum,
  ProsjektAggregat,
} from "./lagring";

/**
 * Generer et unikt prosjektnummer med prefiks og sekvensielt nummer.
 * Format: SD-YYYYMMDD-XXXX (f.eks. SD-20260228-0001)
 */
export function generateProjectNumber(sequentialNumber: number): string {
  const now = new Date();
  const date = now.toISOString().slice(0, 10).replace(/-/g, "");
  const seq = String(sequentialNumber).padStart(4, "0");
  return `SD-${date}-${seq}`;
}

/**
 * Sjekk om en dokumentstatus-overgang er gyldig.
 */
export function isValidStatusTransition(
  current: string,
  next: string,
): boolean {
  const validTransitions: Record<string, string[]> = {
    // Lukk-som-slette-port (Kenneth-vedtak 2026-08-21, fabel-svar): draft→cancelled
    // var en død referanse til en uoppnåelig status (målt prod: 0 cancelled-rader) —
    // fjernet. Sletting går via slettevakten (draft||closed), ikke denne tabellen.
    draft: ["sent"],
    // F2 (D-1): `sent` er transient (auto→received) og har ingen produserbare handlinger.
    // Trekk tilbake flyttet til received→draft; sent→cancelled utgår.
    sent: ["received"],
    // F2: Trekk tilbake → received→draft (redigerbar kladd hos avsender, før mottaker har svart).
    // Fase 3.6 (2026-08-01, fabel-løsning 1): `received→sent` GJENINNFØRT. §8A fjernet den fordi den
    // var en recipient-løs no-op i den GAMLE modellen; posisjonsmodellen (Fase 3) ruter `sent→nesteLedd`
    // (ignorerer recipient-input, aldri no-op) og guarder med `verifiserRetningsrett` (kun ball-holder),
    // så «Send → = neste ledd» (veileder § 2.2) gir mening fra ETHVERT ledd — dette FULLFØRER P1, reverserer
    // den ikke. Simulator-fasit: 1 Send→2, 2 Send→3, 3 Send→4. UI-tilbudet (statusHandlinger/flytmatrise-def)
    // holdes URØRT til Fase 4 steg 4 wirer «Send til N·X →» fra received → dormant/additiv kapabilitet her.
    // responded→sent + approved→sent forblir fjernet (responded=besvart/tilbake, approved=terminal H6).
    // F6 (Godkjenn fra Mottatt): `approved` gir en Registrator→Godkjenner-flyt (uten utfører) en
    // direkte godkjenn-vei fra Mottatt — TILLEGG til responded→approved, ikke erstatning.
    // Runde-2 (2026-08-02): `in_progress` kollapset HELT (Q1=A) — fjernet som mål fra received (nås
    // aldri) og som kilde (in_progress-nøkkelen utgår). avledStatus gir alltid received/«Hos N».
    received: ["responded", "cancelled", "dismissed", "draft", "approved", "sent"],
    // Pilot-fiks B (2026-08-02, fabel-bindende): `responded→sent` GJENINNFØRT — samme klasse som
    // Fase 3.6 `received→sent`. Et kontroll-ledд som mottar Besvar og IKKE er siste ledд skal Sende
    // FRAMOVER (nesteLedd, ball-guardet via verifiserRetningsrett), ikke Godkjenne. Ruter via
    // posisjon (aldri recipient-løs no-op — det var §8A-bekymringen i den GAMLE modellen).
    // Runde-2 (2026-08-02): `responded→in_progress` («Send tilbake») FJERNET — bakover er nå Besvar ←
    // (fra received), én bakover-vei. `in_progress` kollapses HELT (Q1=A) og skrives aldri.
    responded: ["approved", "sent"],
    // §8A-fiks (2026-07-29): `approved→sent` FJERNET — samme recipient-løse no-op.
    // H6-REVISJON (Kenneth-vedtak 2026-08-21, fabel-svar «Lukk som slette-port»):
    // approved→closed GJENINNFØRT som «Lukk» — administrativ exit (KUN admin i klienten,
    // gatet i posisjonHandlingTillatt). H6s «Godkjent lukkes ALDRI» gjaldt Lukk som
    // konkurrerende TERMINAL; med Lukk som port til sletting er approved fortsatt stedet
    // dokumentasjonsverdien bor — Godkjent = stoppsted i FLYTEN, Lukk = exit. Gjenåpne beholdt.
    approved: ["draft", "closed"],
    // F3: `rejected`-oppføringen utgår (merget inn i in_progress). `status` er String —
    // eksisterende `rejected`-rader migreres til `in_progress` ved deploy (se migrering).
    // Lukk (Kenneth 2026-08-21): closed→deleted (Slett, via slettevakt) + closed→draft (Gjenåpne).
    // closed er levende igjen (approved/dismissed→closed). cancelled fjernet (uoppnåelig, 0 rader).
    closed: ["draft", "deleted"],
    // F4: Avvist er ikke lenger terminal — dismissed→draft (Gjenåpne). Lukk (2026-08-21):
    // dismissed→closed (administrativ exit, port til sletting — avvist tas ut av flyt).
    dismissed: ["draft", "closed"],
  };

  return validTransitions[current]?.includes(next) ?? false;
}

/**
 * Statusoverganger som krever en ikke-tom begrunnelse/kommentar.
 *
 * Bryter bevisst «fritekst = valgfritt»-presedensen. P2 (Kenneth-vedtak 2026-07-21,
 * valg B) utvidet fra kun `dismissed` (Avvis, F1) til hele kommentar-klassen:
 *   - `dismissed`   — Avvis (F1)
 *   - `in_progress` — Send tilbake (responded→in_progress, F3)
 *   - `responded`   — Besvar
 * Videresend (`forwarded`) og Send (`sent`) er UNNTAK — krever ikke kommentar.
 * Hver mål-status er enekilde til sin handling (målt Ledd 1), så `nyStatus` alene
 * skiller de fleste rent uten per-flate if-er.
 *
 * Gjenåpne-vedtak (Kenneth 2026-09-26): Gjenåpning (terminal→draft) endrer et ferdig
 * kvalitetsdokument — arkivet skal bære HVORFOR → begrunnelse påkrevd. Trekk tilbake
 * (received→draft) angrer din egen usendte ball; ingen mottaker finnes å forklare noe
 * til → IKKE påkrevd. Begge har `nyStatus="draft"`, så `fraStatus` er det eneste som
 * skiller dem — derav den valgfrie parameteren. Uten `fraStatus` faller draft tilbake
 * til «ikke påkrevd» (bakoverkompat med enkelt-arg-kallere).
 *
 * Delt kilde for server-validering (Zod-gate i endreStatus + HMS gjenåpne) og klient-
 * validering (web + mobil handlingsmeny), så regelen ikke kan divergere mellom lagene.
 */
// Runde-2 (2026-08-02): `in_progress` («Send tilbake») fjernet fra klassen — handlingen finnes ikke mer.
const STATUS_KREVER_BEGRUNNELSE: ReadonlySet<string> = new Set([
  "dismissed",
  "responded",
]);

// Gjenåpne-vedtak: de terminale kildene som, ved gjenåpning til draft, endrer et ferdig
// kvalitetsdokument. `received` (trekk tilbake) er bevisst UTELATT — usendt egen ball.
const GJENAPNE_FRA_TERMINAL: ReadonlySet<string> = new Set([
  "approved",
  "closed",
  "dismissed",
]);

export function statusKreverBegrunnelse(nyStatus: string, fraStatus?: string): boolean {
  // Gjenåpning (terminal→draft) krever begrunnelse; trekk tilbake (received→draft) ikke.
  if (nyStatus === "draft") {
    return fraStatus !== undefined && GJENAPNE_FRA_TERMINAL.has(fraStatus);
  }
  return STATUS_KREVER_BEGRUNNELSE.has(nyStatus);
}

export { beregnSignaturStatus, delSignertManko } from "./signaturliste";
export type { SignaturChipStatus, SisteRundeSammendrag, SignaturStatus } from "./signaturliste";

export { reduserStatushendelser, reduserUtfylling, beregnDokumentSignatur } from "./dokumentMetadata";
export type {
  Statushendelse,
  Statushendelser,
  StatusTransferRad,
  UtfyltGruppe,
  Utfylling,
  DokumentSignaturstatus,
  MalfeltSignatur,
} from "./dokumentMetadata";

export { normaliserOpsjon } from "./opsjon";

export {
  radMatcherFilter,
  filtrerRader,
  matcherFristFilter,
} from "./tabellFilter";
export type { TabellFilterConfig } from "./tabellFilter";

export {
  normaliserSok,
  synonymerFor,
  boundedLev,
  matchScore,
  KJERNE_SYNONYMER,
} from "./sokMatch";

export { UPLOADS_PREFIKS, UPLOADS_PRIVAT_PREFIKS, erRaaUploadsUrl, erForgiftetUploadsUrl, raaUploadsSti, raaVedleggIData } from "./uploadsSti";
export { vedleggIder, byggBaseVedlegg, vedleggUrler, byggBaseVedleggUrl } from "./vedleggIder";
export { taInnNyeVedlegg } from "./taInnNyeVedlegg";

export {
  SIGNERT_BILDE_DEBOUNCE_MS,
  SIGNERT_BILDE_MAKS_FORSOK,
  SIGNERT_LENKE_MAKS_FORSOK,
  SIGNERT_BILDE_BACKOFF_BASIS_MS,
  backoffForsokMs,
  lesExpFraUrl,
  erUtloptSignatur,
  lagInvalideringsDebounce,
  lagNokkelDebounce,
  type InvalideringsSti,
  type NokkelDebounce,
} from "./signertBildePolicy";

export {
  filendelseFraUrl,
  byggTegningNedlastingsnavn,
  unikNedlastingsnavn,
} from "./tegningNedlasting";
export { utledKildeformat, TEGNING_STATUS_NOEKKEL } from "./kildeformat";
export {
  lesTimerModus,
  beregnKortSummer,
  sumIDag,
  dagSummer,
  utledKortByggeplass,
  type KortByggeplassArv,
  kortStatus,
  jobbManglerBeskrivelse,
  radGirJobbBeskrivelse,
  jobberSomManglerBeskrivelse,
  reiseSomBaererBeskrivelse,
  dagskortRaderSomManglerBeskrivelse,
  forendeBeskrivelse,
  beskrivelseKombinasjon,
  type BeskrivelseRad,
  type BeskrivelseSedelByggeplass,
  trafikklysSone,
  sumlinjeMotNorm,
  sumlinjeDag,
  visVareforbrukKnapp,
  kortDagsseddelId,
  kortVareforbrukInput,
  vareTimerader,
  slaaSammenVarelinjer,
  type KortVareforbrukInput,
  type TimerModus,
  type KortTimerRad,
  type KortMaskinRad,
  type KortVareLinje,
  type VareSum,
  type KortSummer,
  type KortByggeplass,
  kortNokkel,
  fraKortNokkel,
  radProsjektId,
  type KortValg,
  type KortNokkel,
} from "./prosjektkort";

export {
  SIST_BRUKTE_MASKINER_ANTALL,
  sammenlignInternNummer,
  sisteUnikeMaskiner,
  sorterMaskiner,
} from "./maskinSortering";
export { formaterKjoretid } from "./kjoretid";
export { skalVarsleSkjulteTimer } from "./timerSkjultVarsel";
export {
  erGjesteprosjekt,
  skjulFirmaModulForGjest,
  gjesteprosjekterIAndreFirma,
  erAdminUtenGjestegruppe,
  velgerGjestegruppe,
  gjesteIderForNullstilling,
  skalNullstilleProsjekt,
  type ProsjektForNullstilling,
} from "./gjesteprosjekt";
export {
  velgTimerByggeplass,
  velgByggeplassUtenGjett,
  velgFilterByggeplass,
  rensLagretByggeplassValg,
} from "./standardByggeplass";
export type { StandardByggeplassInput, FilterByggeplassInput } from "./standardByggeplass";
export {
  velgByggeplassKilde,
  antallByggeplasser,
  vedProsjektTrykk,
  vedByggeplassTrykk,
  erByggeplassAvhuket,
  oppdaterBygningMap,
} from "./prosjektByggeplassValg";
export type {
  ByggeplassValgRad,
  ByggeplassKilde,
  ProsjektTrykkHandling,
  ByggeplassValg,
} from "./prosjektByggeplassValg";
export {
  visByggeplassIkkeValgt, byggeplassByttInput, kanVelgeByggeplassDirekte,
} from "./byggeplassIkkeValgt";
export type { ByggeplassIkkeValgtInput } from "./byggeplassIkkeValgt";

export {
  md5Hex,
  kortIdNokkel,
  effektivKortByggeplass,
  utledKortId,
  utledReiseKortId,
  losKortId,
  kortPaaSedelFraRader,
  validerKortInvariant,
  type KortNokkelFelt,
  type KortPaaSedel,
  type KortInvariantRad,
  type KortInvariantBrudd,
} from "./kortId";
// w12 (B32 B, B34 B), w15c (B43 B, B44, B48 A): hvilket kort en reiserad står i — én regel for server, web og SQL.
export { velgReiseKort, jobberFraArbeidsrader, jobbRekkefolge, egetReiseKort, arbeidsreiseKortId, b33Prosjekt } from "./reiseKort";
export type { ReiseKortJobb, ReiseKortReise, ReiseKortArbeidsrad } from "./reiseKort";

// Fravær uten prosjekt (kort-id-spec § 11.2).
export {
  validerUtenProsjekt,
  utenProsjektArt,
  type UtenProsjektArt,
  UTEN_PROSJEKT_MELDING,
  type UtenProsjektGrunn,
  type UtenProsjektRad,
  type UtenProsjektResultat,
} from "./utenProsjekt";
export { erArbeidstidReise } from "./arbeidstidReise";
export {
  aktiveTimerRader,
  beskrivOverlapp,
  reiseUtenforArbeid,
  linjeKanFlyttes,
  type OverlappRad,
  type OverlappSted,
} from "./returSedel";
// HM1 tillegg A: «Meld HMS» viser domain hms-maler (web + mobil).
export { erMeldbarHmsMal, type MeldHmsSubdomain } from "./meldHmsMal";
// HM2: undertype → dokumentform, delt av server (mal.ts) og malbyggeren.
export { SUBDOMAIN_FORM, formForSubdomain, type MalForm, type FormSubdomain } from "./subdomainForm";
export {
  godkjenningKoblingGrunn,
  godkjenningMalsettGrunn,
  GODKJENNING_KOBLING_NOKKEL,
  type GodkjenningKoblingGrunn,
} from "./godkjenningFlytRegel";
// A3 (web-timeforing-plan § 4.17 del D, B55): «Reise under terskel» i attesteringen.
export { reiseUnderTerskel, type ReiseUnderTerskel, type ReiseUnderTerskelRad } from "./reiseUnderTerskel";
export { reiseFeltEndret, fastEndeFor, Q1_ALLE_TRE, type ReiseFelt, type ReiseFeltTilstand, type ReiseFeltEndring, type Q1Valg } from "./reiseFeltRegel";
// Runde 8 timer: arbeideren deler opp en timerad — forslag og summvakt for koblede rader.
export {
  foreslaDelOppFordeling,
  fullforDelOppFordeling,
  validerDelOppFordeling,
  beregnDelOppFordeling,
  reiserForDelOpp,
} from "./delOppTimerad";
export type { DelOppDel, DelOppKoblet, DelOppFordeling, DelOppFeil, DelOppSedelRad } from "./delOppTimerad";
export { fordelPauseVedSplitt, timerForSplittDeler } from "./splittPause";
export { planleggJobbDeling, delMengde, fordelVedDelJobb, JOBB_DELING_FEILTEKST, JOBB_DELING_FEILNOKKEL } from "./delOpp";
export type { JobbTimerRad, JobbDeltRad, JobbDelingPlan, JobbDelingFeil, DelJobbFolger, DelJobbFolgerInput, DelJobbRadDel } from "./delOpp";
export {
  TILLEGG_PROSJEKTKRAV,
  TILLEGG_UTEN_PROSJEKT_MELDING,
  lesTilleggProsjektkrav,
  tilleggKanStaaUtenProsjekt,
  tilleggKreverTimerad,
  validerTilleggUtenProsjekt,
  tilleggSomSperrerUtenProsjekt,
} from "./tilleggProsjektkrav";
export type { TilleggUtenProsjektGrunn } from "./tilleggProsjektkrav";
export type { TilleggProsjektkrav } from "./tilleggProsjektkrav";
export { sisteTimerad } from "./sisteTimerad";
export type { SisteTimeradRad } from "./sisteTimerad";
// S0 (Kenneth 2026-12-02 «B117. ja»): timerlogikk flyttet fra web, så telefonen kan bruke samme regler.
export { tallLokale, formaterTimer, formaterMengde, formaterBelop, tallICelle } from "./tallformat";
export {
  standardAktivitetId,
  byggeplassForRegistrering,
  standardRegistrerDato,
  gyldigRegistrerDato,
  senesteTilTid,
  nyJobbForslag,
} from "./timerForvalg";
export type { SkjemaKilde } from "./timerForvalg";
export {
  byggeplasserForProsjekt,
  velgStandardByggeplass,
  byggeplassErEndret,
  byggeplassPayload,
  radByggeplassLinje,
  foreslaByggeplassVedProsjektbytte,
} from "./timerByggeplass";
export type { TimerByggeplassValg } from "./timerByggeplass";
export { fordelPaaTimerad, botteNokkel, harInnhold } from "./fordelPaaTimerad";
export type { TimeradInnhold, TimeradFordeling } from "./fordelPaaTimerad";
export { KORT_RADER, KORT_RAD_NOKKEL, kortLinjerPerRad } from "./kortMal";
export type { KortRadNavn, KortLinjeAv } from "./kortMal";

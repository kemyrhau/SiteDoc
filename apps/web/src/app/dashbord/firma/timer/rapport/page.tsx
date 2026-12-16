"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslation } from "react-i18next";
import { useSession } from "next-auth/react";
import { ChevronDown, ChevronRight, Download, X } from "lucide-react";
import { apnePdfFane, lastNedBase64, lukkPdfFane, visPdfIFane } from "@/lib/pdf-eksport-nedlasting";
import { trpc } from "@/lib/trpc";
import {
  gyldigValg,
  lenkeOppsett,
  lesEksportLenke,
  lesVisningsOppsett,
  lesRapportFilter,
  skrivEksportLenke,
  skrivRapportFilter,
  type EksportLenke,
} from "@/lib/rapport-filter-url";
import { hurtigPeriode, type HurtigPeriode } from "@/lib/rapport-periode";
import {
  ALLE_RADTYPER,
  byggDetaljRader,
  brukerFakturaPoster,
  brukerLinjer,
  dagssumPaa,
  lesReiseVisning,
  medReiseVisning,
  type ReiseVisning,
  FAKTURA_OPPSETT,
  FAKTURA_OPPSETT_BYGGET,
  type FakturaOppsett,
  TIMER_KOL_KEYS,
  TIMER_KOL_KEYS_UTEN_PROSJEKTNUMMER,
  PROSJEKTNUMMER_KOLONNER,
  TIMER_KOL_I18N,
  INTERNE_TIMER_KOLONNER,
  type DetaljRadType,
  type Gruppering,
  type TimerKolKey,
  kolonnerMedStatus,
} from "@sitedoc/shared";
import { Spinner } from "@sitedoc/ui";
import { KnappMedForklaring } from "@/components/KnappMedForklaring";
import { useFirma } from "@/kontekst/firma-kontekst";
import { useSistBrukteMal } from "@/hooks/useSistBrukteMal";
import { SonetonetSidehode } from "@/components/layout/SonetonetSidehode";
import { HjelpKnapp, HjelpFane } from "@/components/hjelp/HjelpModal";
import { OppsettForhandsvisning } from "@/components/timer/OppsettForhandsvisning";
import { TimerRapportDetaljer } from "@/components/timer/TimerRapportDetaljer";
import { KolonneVelger, type KolonneVelgerGruppe } from "@/components/ui/KolonneVelger";
import { kolTekst } from "@/lib/timer-rapport-eksport";
import { eksportSperreArsak, eksportSperreNokkel, type EksportSperreArsak } from "@/lib/timer-eksport-sperre";
import { formaterTimer } from "@/lib/tallformat";

type StatusFordeling = { kladd: number; sent: number; attestert: number };

type AnsattRad = {
  userId: string;
  navn: string | null;
  email: string;
  ansattnummer: string | null;
  totalTimer: number;
  /** Vedtak 2026-12-11: maskintimer vises alltid internt. Valgfri for eldre API-svar. */
  maskintimer?: number;
  antallSedler: number;
  sistRegistrert: string | null;
  statusFordeling: StatusFordeling;
  perProsjekt: Array<{
    prosjektId: string;
    prosjektNavn: string;
    prosjektNummer: string | null;
    internProsjektNummer: string | null;
    timer: number;
    maskintimer?: number;
  }>;
  perDag: Array<{ dato: string; timer: number; maskintimer?: number }>;
};

type RapportResultat = {
  ansatte: AnsattRad[];
  prosjekter: Array<{ id: string; navn: string; nummer: string | null }>;
  totalTimer: number;
  totalMaskintimer?: number;
  antallSedler: number;
  statusFordeling: StatusFordeling;
};

type SortKolonne =
  | "navn"
  | "ansattnummer"
  | "totalTimer"
  | "maskintimer"
  | "antallSedler"
  | "sistRegistrert";
type SortRetning = "asc" | "desc";

type DetaljVy = "dag" | "uke";

type Mottaker = "intern" | "ekstern";
type Orientering = "auto" | "staaende" | "liggende";
type Topptekst = { linjer: string[] } | null;

/** Configen en lagret utskriftsmal bærer (configVersion 2, fase 4). `format`
 *  (xlsx|pdf) = filtype (v1, urørt); `orientering` (auto|staaende|liggende) =
 *  PDF-sideformat (eget felt, ikke omdøping av `format`). */
type MalConfig = {
  radTyper: DetaljRadType[];
  format: "xlsx" | "pdf";
  mottaker: Mottaker;
  gruppering: Gruppering;
  orientering: Orientering;
  topptekst: Topptekst;
  /** configVersion 3: valgt kolonnesett + rekkefølge (rekkefølgen I arrayet ER
   *  kolonnerekkefølgen). Tom → standardsett i standardrekkefølge (uendret atferd). */
  kolonner: TimerKolKey[];
  /** configVersion 5 (B127/B128): fakturagrunnlagets oppsett (gjelder mottaker «ekstern»; utelatt = poster)
   *  og ansatt som navn eller «Arbeider 1, 2 …». */
  oppsett: FakturaOppsett;
  ansattVisning: "navn" | "nummer";
  /** «Linjer»: sumlinje under dager med flere linjer (Kenneth 2026-12-16). Utelatt i lagret mal = på. */
  dagssum: boolean;
  /** Kundens postform: kolonnen «Fra–til» (Kenneth 2026-12-16). Utelatt i lagret mal = på. */
  fraTil: boolean;
  /** Reisevisning (Kenneth 2026-12-16): «Som registrert» / «I arbeidstiden» / «Eget tillegg». Utelatt = som registrert. */
  reiseVisning: ReiseVisning;
};

/** En lagret mal slik list-endepunktet returnerer den (config er Json). */
type LagretMal = { id: string; name: string; eierId: string | null; config: unknown };

/** Tolk mal-config defensivt: ukjente/tomme felt faller tilbake til v1-default
 *  (alt · Excel · intern · ingen · auto · ingen topptekst), så en configVersion-1-
 *  rad leses uten atferdsendring og en fremtidig form aldri krasjer klienten. */
function lesConfig(config: unknown): MalConfig {
  const c = (config ?? {}) as {
    radTyper?: unknown;
    format?: unknown;
    mottaker?: unknown;
    gruppering?: unknown;
    orientering?: unknown;
    topptekst?: unknown;
    kolonner?: unknown;
    oppsett?: unknown;
    ansattVisning?: unknown;
    dagssum?: unknown;
    fraTil?: unknown;
    reiseVisning?: unknown;
  };
  const radTyper = Array.isArray(c.radTyper)
    ? c.radTyper.filter((r): r is DetaljRadType =>
        ALLE_RADTYPER.includes(r as DetaljRadType),
      )
    : [];
  const tp = c.topptekst as { linjer?: unknown } | null | undefined;
  const linjer =
    tp && Array.isArray(tp.linjer)
      ? tp.linjer.filter((l): l is string => typeof l === "string")
      : null;
  // configVersion 3: `kolonner` — kjente nøkler i lagret rekkefølge; ukjente filtreres
  // bort (relikvier fra en fremtidig/gammel form). Utelatt/tom → standardsett (v1/v2-rader).
  const kolonner = Array.isArray(c.kolonner)
    ? c.kolonner.filter((k): k is TimerKolKey =>
        (TIMER_KOL_KEYS as readonly string[]).includes(k as string),
      )
    : [];
  return {
    radTyper: radTyper.length > 0 ? radTyper : [...ALLE_RADTYPER],
    format: c.format === "pdf" ? "pdf" : "xlsx",
    mottaker: c.mottaker === "ekstern" ? "ekstern" : "intern",
    gruppering:
      c.gruppering === "ansatt" || c.gruppering === "prosjekt" ? c.gruppering : "ingen",
    orientering:
      c.orientering === "staaende" || c.orientering === "liggende"
        ? c.orientering
        : "auto",
    topptekst: linjer && linjer.length > 0 ? { linjer } : null,
    kolonner,
    // «Ta med uattesterte» er et filter på siden, ikke en del av malen (Kenneth 2026-12-10: «det som
    // vises i vinduet -> skal med i eksport»). Gamle maler med feltet leses, og feltet ignoreres.
    // v1–v4-maler uten feltene: poster og navn (B127/B128).
    oppsett: (FAKTURA_OPPSETT as readonly unknown[]).includes(c.oppsett) ? (c.oppsett as FakturaOppsett) : "poster",
    ansattVisning: c.ansattVisning === "nummer" ? "nummer" : "navn",
    dagssum: dagssumPaa(typeof c.dagssum === "boolean" ? c.dagssum : undefined),
    fraTil: c.fraTil !== false,
    reiseVisning: lesReiseVisning(c.reiseVisning),
  };
}

/** Malnavn med filtype-suffiks: «Full eksport» → «Full eksport (.xlsx)». Filtypen
 *  ligger i `config.format` og sier hva mal-raden produserer (Kenneth 2026-08-27) —
 *  menyen viste før bare navnet uten å røpe om det ble .xlsx eller .pdf. */
function medFiltype(navn: string, format: "xlsx" | "pdf"): string {
  return `${navn} (.${format})`;
}

/** Innebygd mal (KODE, ikke DB-rad) — alltid tilgjengelig, kan ikke slettes.
 *  «Rediger» åpner redigereren forhåndsutfylt som grunnlag for «Lagre som ny».
 *  `id` er en stabil kode-id (samme strengfelt som `EksportOppsett.id` for lagrede)
 *  — brukes til «sist brukt»-markering. */
type InnebygdMal = { id: string; navn: string; config: MalConfig };

/** Innebygde maler etter fase 4: Full eksport · Lønnsgrunnlag (ansatt-gruppert) ·
 *  Fakturagrunnlag (ekstern · prosjekt · liggende · firmatopp). Bygges med t() fordi
 *  Fakturagrunnlag-toppteksten bærer det oversatte malnavnet som dokumenttittel. */
function byggInnebygde(t: (k: string) => string): InnebygdMal[] {
  return [
    {
      id: "innebygd:full",
      navn: t("firma.timer.rapport.maler.fullEksport"),
      config: {
        radTyper: [...ALLE_RADTYPER],
        format: "xlsx",
        mottaker: "intern",
        gruppering: "ingen",
        orientering: "auto",
        topptekst: null,
        // Full eksport = alle kolonner i standardrekkefølge (eksplisitt sett → alle
        // tre flater viser det samme, jf. flateparitet-vedtaket). RETUR 2: de tre
        // nummerkolonnene er av som standard og kommer ikke med automatisk.
        kolonner: [...TIMER_KOL_KEYS_UTEN_PROSJEKTNUMMER],
        oppsett: "poster",
        ansattVisning: "navn",
        dagssum: true,
        fraTil: true,
        reiseVisning: "somRegistrert",
      },
    },
    {
      id: "innebygd:lonn",
      navn: t("firma.timer.rapport.maler.lonnsgrunnlag"),
      config: {
        radTyper: [...ALLE_RADTYPER],
        format: "xlsx",
        mottaker: "intern",
        gruppering: "ansatt",
        orientering: "auto",
        topptekst: null,
        kolonner: [...TIMER_KOL_KEYS_UTEN_PROSJEKTNUMMER],
        oppsett: "poster",
        ansattVisning: "navn",
        dagssum: true,
        fraTil: true,
        reiseVisning: "somRegistrert",
      },
    },
    {
      id: "innebygd:faktura",
      navn: t("firma.timer.rapport.maler.fakturagrunnlag"),
      config: {
        radTyper: [...ALLE_RADTYPER],
        format: "pdf",
        mottaker: "ekstern",
        gruppering: "prosjekt",
        orientering: "liggende",
        // {firma}/{periode}/{prosjekt} flettes server-side; midtlinjen er dokumenttittelen.
        topptekst: {
          linjer: [
            "{firma}",
            t("firma.timer.rapport.maler.fakturagrunnlag"),
            "{periode}",
            "{prosjekt}",
          ],
        },
        // Fakturagrunnlag til byggherre: eget kolonnesett UTEN ansatt (personen skal
        // ofte ikke vises på fakturaen — Kenneth 2026-09-01). Ansattnr/status droppes
        // uansett strukturelt av ekstern-regelen.
        kolonner: [
          // Fra og Til (Kenneth 2026-12-16): etter Aktivitet, før Timer.
          "dato", "prosjekt", "type", "betegnelse", "aktivitet", "fraTid", "tilTid",
          "timer", "maskintimer", "antall", "belop", "mengde", "enhet", "beskrivelse",
        ],
        oppsett: "poster",
        ansattVisning: "navn",
        dagssum: true,
        fraTil: true,
        reiseVisning: "somRegistrert",
      },
    },
  ];
}

function isoUkeNokkel(datoStr: string): string {
  const d = new Date(datoStr);
  const year = d.getUTCFullYear();
  const dag = new Date(Date.UTC(year, d.getUTCMonth(), d.getUTCDate()));
  // ISO 8601 ukeberegning
  const dayNum = (dag.getUTCDay() + 6) % 7;
  dag.setUTCDate(dag.getUTCDate() - dayNum + 3);
  const firstThursday = new Date(Date.UTC(dag.getUTCFullYear(), 0, 4));
  const diff = (dag.getTime() - firstThursday.getTime()) / 86400000;
  const uke = 1 + Math.round((diff - 3 + ((firstThursday.getUTCDay() + 6) % 7)) / 7);
  return `${dag.getUTCFullYear()}-U${String(uke).padStart(2, "0")}`;
}

/** Alle oversatte PDF-overskrifter/etiketter (1:1 med teksterSchema server-side).
 *  PDF-overskrifter er synlige strenger → gjennom t(), som arknavnene. */
function byggPdfTekster(
  t: (key: string) => string,
  statusEtiketter: Record<string, string>,
): {
  [K in
    | "dokumentTittel" | "periode" | "prosjekt" | "ansatt" | "alle" | "ingenData" | "sum"
    | "sammendrag" | "kolAnsattnr" | "kolTotalTimer" | "kolSedler" | "kolSistRegistrert"
    | "kolKladd" | "kolSent" | "kolAttestert" | "detaljer" | "subtotal" | "kolDato" | "kolByggeplass" | "kolUnderprosjekt"
    | "kolInterntProsjektnr" | "kolEksterntProsjektnr" | "kolSitedocNr" | "kolType"
    | "kolBetegnelse" | "kolAktivitet" | "kolFra" | "kolTil" | "kolTimer" | "kolMaskintimer"
    | "kolAntall" | "kolBelop" | "kolMengde" | "kolEnhet" | "kolBeskrivelse" | "kolStatus"
    | "typeTimer" | "typeMaskin" | "typeTillegg" | "typeUtlegg" | "maskinUtenTimerad"
    | "maskinIkkeEksporterbar"]: string;
} & { statusEtiketter: Record<string, string> } {
  const k = (s: string): string => t(`firma.timer.rapport.pdf.${s}`);
  return {
    dokumentTittel: k("dokumentTittel"),
    periode: k("periode"),
    prosjekt: k("prosjekt"),
    ansatt: k("ansatt"),
    alle: k("alle"),
    ingenData: k("ingenData"),
    sum: k("sum"),
    sammendrag: k("sammendrag"),
    kolAnsattnr: k("kolAnsattnr"),
    kolTotalTimer: k("kolTotalTimer"),
    kolSedler: k("kolSedler"),
    kolSistRegistrert: k("kolSistRegistrert"),
    kolKladd: k("kolKladd"),
    kolSent: k("kolSent"),
    kolAttestert: k("kolAttestert"),
    detaljer: k("detaljer"),
    subtotal: k("subtotal"),
    kolDato: k("kolDato"),
    kolByggeplass: k("kolByggeplass"),
    kolUnderprosjekt: k("kolUnderprosjekt"),
    // RETUR 2: samme kolonnenavn som skjermen og Excel (`timer.eksport.*`).
    kolInterntProsjektnr: t(`timer.eksport.${TIMER_KOL_I18N.prosjektnummer}`),
    kolEksterntProsjektnr: t(`timer.eksport.${TIMER_KOL_I18N.eksterntProsjektnr}`),
    kolSitedocNr: t(`timer.eksport.${TIMER_KOL_I18N.sitedocNr}`),
    kolType: k("kolType"),
    kolBetegnelse: k("kolBetegnelse"),
    kolAktivitet: k("kolAktivitet"),
    kolFra: k("kolFra"),
    kolTil: k("kolTil"),
    kolTimer: k("kolTimer"),
    kolMaskintimer: k("kolMaskintimer"),
    kolAntall: k("kolAntall"),
    kolBelop: k("kolBelop"),
    kolMengde: k("kolMengde"),
    kolEnhet: k("kolEnhet"),
    kolBeskrivelse: k("kolBeskrivelse"),
    kolStatus: k("kolStatus"),
    typeTimer: k("typeTimer"),
    typeMaskin: k("typeMaskin"),
    typeTillegg: k("typeTillegg"),
    typeUtlegg: k("typeUtlegg"),
    maskinUtenTimerad: k("maskinUtenTimerad"),
    maskinIkkeEksporterbar: k("maskinIkkeEksporterbar"),
    statusEtiketter,
  };
}

/**
 * `useSearchParams()` krever Suspense-boundary under `next build`-prerender (samme mønster som
 * `firma/timer/oppsett/page.tsx`).
 */
export default function TimerRapportSide() {
  return (
    <Suspense fallback={null}>
      <TimerRapportSideInnhold />
    </Suspense>
  );
}

function TimerRapportSideInnhold() {
  const { t, i18n } = useTranslation();
  const { data: session } = useSession();
  const { valgtFirma, kanAdministrereFirma } = useFirma();
  const orgId = valgtFirma?.id;
  // Sist brukte mal (localStorage per bruker, delt hook) — kun til «Sist brukt»-
  // markering i menyen, aldri omorganisering. Nøkkel per bruker + firma-flate.
  const { sistBrukt, settSistBrukt } = useSistBrukteMal(session?.user?.id);
  const eksportMalNøkkel = orgId ? `timereksport:${orgId}` : "";
  const sistBruktMalId = orgId ? sistBrukt(eksportMalNøkkel) : null;
  const harTimer = valgtFirma?.aktiveFirmamoduler.includes("timer") ?? false;
  const utils = trpc.useUtils();

  const standardPeriode = useMemo(() => hurtigPeriode("denne-maaneden"), []);
  // Filter fra lenken (Kenneth 2026-12-13 «Ja, bestill»): fra, til, uattesterte, prosjekt og ansatt står ferdig
  // valgt når siden åpner. Ugyldige verdier gir dagens standard; uten parametere som før.
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [fraAdressen] = useState(() => lesRapportFilter(searchParams, standardPeriode));
  // Lenke som åpner eksportvinduet direkte (Kenneth 2026-12-14): satt mens vinduet lenken åpnet står åpent.
  const [eksportLenke, setEksportLenke] = useState<EksportLenke<FakturaOppsett> | null>(() =>
    lesEksportLenke(searchParams, FAKTURA_OPPSETT),
  );
  const [fra, setFra] = useState(fraAdressen.fra);
  const [til, setTil] = useState(fraAdressen.til);
  const [valgtProsjektId, setValgtProsjektId] = useState<string>(fraAdressen.prosjekt);
  const [valgtAnsattId, setValgtAnsattId] = useState<string>(fraAdressen.ansatt);
  const [sortKolonne, setSortKolonne] = useState<SortKolonne>("totalTimer");
  const [sortRetning, setSortRetning] = useState<SortRetning>("desc");
  const [ekspandertUserId, setEkspandertUserId] = useState<string | null>(null);
  const [detaljVy, setDetaljVy] = useState<DetaljVy>("dag");
  const [eksportÅpen, setEksportÅpen] = useState(false);
  const [eksporterer, setEksporterer] = useState(false);
  // Tilpasset-modalen ER redigereren (fase 3): radvalg + format + navn + lagring.
  // `redigererMalId` = null → ny/innebygd (kun «Lagre som ny»); satt → en lagret
  // mal åpnet for redigering (får «Lagre»/«Slett»). valgteRadTyper+format er den
  // arbeidende configen; malNavn navnefeltet.
  const [tilpassetÅpen, setTilpassetÅpen] = useState(false);
  const [valgteRadTyper, setValgteRadTyper] = useState<DetaljRadType[]>([...ALLE_RADTYPER]);
  const [tilpassetFormat, setTilpassetFormat] = useState<"xlsx" | "pdf">("xlsx");
  // Fase 4-akser (config v2): mottaker · gruppering · orientering · topptekst.
  // Toppteksten redigeres som flerlinjet tekst (én linje pr. rad) og konverteres
  // til/fra `{linjer}` ved lagring/lasting.
  const [mottaker, setMottaker] = useState<Mottaker>("intern");
  const [gruppering, setGruppering] = useState<Gruppering>("ingen");
  const [orientering, setOrientering] = useState<Orientering>("auto");
  const [topptekstTekst, setTopptekstTekst] = useState("");
  // config v3: valgt kolonnesett + rekkefølge. Tom → dynamisk standardsett. Styrer
  // detaljvisningen (skjerm) live og skrives ut av Excel/PDF (flateparitet).
  const [valgteKolonner, setValgteKolonner] = useState<TimerKolKey[]>([]);
  // Ordre (31): «Ta med uattesterte» — av som standard (eksporten tar bare attesterte
  // rader). Delt av eksportmenyen og mal-redigereren; lagres i malen (config v4).
  // Filter på siden (Kenneth 2026-12-10): av = skjermen og eksporten viser bare attesterte rader.
  // Huskes ikke, som de andre filtrene (Fra, Til, Prosjekt, Ansatt).
  const [taMedUattesterte, setTaMedUattesterte] = useState(fraAdressen.uattesterte);
  // B127/B128: fakturagrunnlagets oppsett og visningen av ansatt (malens config v5).
  // `?oppsett=` uten `eksport` (Kenneth 2026-12-14): tabellen i det oppsettet, uten vinduet; ingenting lagres.
  const [oppsett, setOppsett] = useState<FakturaOppsett>(
    () => lesVisningsOppsett(searchParams, FAKTURA_OPPSETT_BYGGET) ?? "poster",
  );
  const [ansattVisning, setAnsattVisning] = useState<"navn" | "nummer">("navn");
  // «Linjer»: dagssum under dager med flere linjer (Kenneth 2026-12-16). På som standard.
  const [dagssum, setDagssum] = useState(true);
  // Kundens postform: «Fra–til» av/på i «Velg parameter» (Kenneth 2026-12-16). På som standard.
  const [fraTil, setFraTil] = useState(true);
  // Reisevisning i eksporten (Kenneth 2026-12-16), alle oppsett og begge mottakere. Standard = som registrert.
  const [reiseVisning, setReiseVisning] = useState<ReiseVisning>("somRegistrert");
  const [visKolonneVelger, setVisKolonneVelger] = useState(false);
  // Egen åpne-tilstand for velgeren i detalj-filterraden (samme `valgteKolonner`
  // som mal-editoren, men egen popover så de to ikke slår hverandre av/på).
  const [visKolonneVelgerDetalj, setVisKolonneVelgerDetalj] = useState(false);
  const [malNavn, setMalNavn] = useState("");
  const [redigererMalId, setRedigererMalId] = useState<string | null>(null);
  // 1c: try/finally uten catch svelget kastet → «virker ikke» uten spor. Vis
  // feilen til brukeren så den blir konkret (og logg for feilsøking).
  const [eksportFeil, setEksportFeil] = useState<string | null>(null);
  // Ordre (34): PDF-eksporten gir alltid et synlig utfall — bekreftelse med filnavn,
  // eller melding om at utvalget er tomt (i stedet for en PDF som bare sier «ingen data»).
  const [eksportInfo, setEksportInfo] = useState<
    { type: "lastetNed"; filnavn: string; apnet: boolean } | { type: "sperre"; arsak: EksportSperreArsak; radtyper?: string } | null
  >(null);

  const { data: prosjekter } = trpc.timer.rapport.hentFirmaProsjekterMedTimer.useQuery(
    { organizationId: orgId! },
    { enabled: !!orgId && harTimer },
  );
  const { data: ansatte } = trpc.timer.rapport.hentFirmaAnsatteMedTimer.useQuery(
    { organizationId: orgId! },
    { enabled: !!orgId && harTimer },
  );

  // Prosjekt/ansatt fra lenken som ikke finnes i firmaets lister → «Alle». Serveren sjekker firma-grensen uansett.
  useEffect(() => {
    const g = gyldigValg(valgtProsjektId, prosjekter);
    if (g !== valgtProsjektId) setValgtProsjektId(g);
  }, [prosjekter, valgtProsjektId]);
  useEffect(() => {
    const g = gyldigValg(valgtAnsattId, ansatte);
    if (g !== valgtAnsattId) setValgtAnsattId(g);
  }, [ansatte, valgtAnsattId]);

  // Adressen endret utenfra (lenke mens siden står åpen, tilbake/fram): valgene settes på nytt fra den
  // (runde 67). Adressen siden selv skrev (`skrevet`), eller som alt svarer til valgene, gir ingenting,
  // så siden går ikke i løkke med sin egen `router.replace`.
  const adresse = searchParams?.toString() ?? "";
  const forrigeAdresse = useRef(adresse);
  const skrevet = useRef(new Set<string>());
  useEffect(() => {
    if (adresse === forrigeAdresse.current) return;
    forrigeAdresse.current = adresse;
    // En av sidens egne skrivinger (også en eldre, når brukeren endret to ganger før adressen kom).
    if (skrevet.current.delete(adresse)) return;
    const naa = skrivEksportLenke(
      skrivRapportFilter(
        { fra, til, uattesterte: taMedUattesterte, prosjekt: valgtProsjektId, ansatt: valgtAnsattId },
        standardPeriode,
      ),
      eksportLenke,
    );
    if (adresse === naa) return;
    skrevet.current.clear();
    const f = lesRapportFilter(searchParams, standardPeriode);
    setFra(f.fra);
    setTil(f.til);
    setTaMedUattesterte(f.uattesterte);
    setValgtProsjektId(f.prosjekt);
    setValgtAnsattId(f.ansatt);
    // En lenke med `eksport` åpner vinduet også når siden alt står åpen.
    const lenke = lesEksportLenke(searchParams, FAKTURA_OPPSETT);
    setEksportLenke(lenke);
    if (lenke) åpneFraLenke(lenke);
    const visning = lesVisningsOppsett(searchParams, FAKTURA_OPPSETT_BYGGET);
    if (visning) setOppsett(visning);
    // Bare adressen styrer: valgene leses inne i effekten for å sammenligne, ikke for å utløse den.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adresse]);

  // Adressen følger filteret, uten ny historikk; bare verdier som avviker fra standard skrives.
  useEffect(() => {
    const ny = skrivEksportLenke(
      skrivRapportFilter(
        { fra, til, uattesterte: taMedUattesterte, prosjekt: valgtProsjektId, ansatt: valgtAnsattId },
        standardPeriode,
      ),
      eksportLenke,
    );
    if (ny === (searchParams?.toString() ?? "")) return;
    skrevet.current.add(ny);
    router.replace(ny ? `${pathname}?${ny}` : pathname, { scroll: false });
    // searchParams/router/pathname er med vilje utelatt: adressen skrives bare når filteret endres.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fra, til, taMedUattesterte, valgtProsjektId, valgtAnsattId, standardPeriode, eksportLenke]);
  const { data: rapport, isLoading } = trpc.timer.rapport.firmaPeriodeRapport.useQuery(
    {
      organizationId: orgId!,
      fra,
      til,
      prosjektId: valgtProsjektId || undefined,
      ansattId: valgtAnsattId || undefined,
      fravaerEtikett: t("timer.detalj.fravaerUtenProsjekt"),
      utenProsjektEtikett: t("timer.detalj.utenProsjekt"),
      // Skjerm = eksport: samme utvalg som eksporten (eksporterbare lønnsarter, og bare attesterte
      // rader uten krysset i filterraden).
      kunEksporterbare: true,
      taMedUattesterte,
    },
    { enabled: !!orgId && harTimer },
  );
  // Statuskortene («Sent til attestering», «Attestert») teller alle sedler i perioden, også dem
  // utvalget skjuler, så man ser at noe venter.
  const { data: statusRapport } = trpc.timer.rapport.firmaPeriodeRapport.useQuery(
    {
      organizationId: orgId!,
      fra,
      til,
      prosjektId: valgtProsjektId || undefined,
      ansattId: valgtAnsattId || undefined,
      fravaerEtikett: t("timer.detalj.fravaerUtenProsjekt"),
      utenProsjektEtikett: t("timer.detalj.utenProsjekt"),
    },
    { enabled: !!orgId && harTimer },
  );

  // Ordre 11.12 (Kenneth: «ja, bare attesterte til kunden, men da bør vi opplyse at perioden som er
  // valgt inneholder uattesterte timerader som ikke er med»): ved mottaker ekstern hentes timene med
  // og uten uattesterte for perioden og filteret; differansen er timene som ikke blir med.
  const eksternFelles = {
    organizationId: orgId!,
    fra,
    til,
    prosjektId: valgtProsjektId || undefined,
    ansattId: valgtAnsattId || undefined,
    fravaerEtikett: t("timer.detalj.fravaerUtenProsjekt"),
    utenProsjektEtikett: t("timer.detalj.utenProsjekt"),
    kunEksporterbare: true,
  };
  const eksternVakt = { enabled: !!orgId && harTimer && mottaker === "ekstern" };
  const { data: attestertRapport } = trpc.timer.rapport.firmaPeriodeRapport.useQuery(eksternFelles, eksternVakt);
  const { data: alleRapport } = trpc.timer.rapport.firmaPeriodeRapport.useQuery(
    { ...eksternFelles, taMedUattesterte: true },
    eksternVakt,
  );
  const ikkeAttestertTimer =
    mottaker === "ekstern" && attestertRapport && alleRapport
      ? Math.max(0, Math.round((alleRapport.totalTimer - attestertRapport.totalTimer) * 100) / 100)
      : 0;
  // Ordre 2026-12-11 (Kenneth: «at det fins 140 uattesterte linjer sier ingen ting om. hvorfor eksport
  // ikke fungerer»): opplysningen sier hva eksporten tar med, og er ikke en sperre. Er ingenting
  // attestert, står den ikke — da gir eksporten sperren med årsaken.
  const attestertTimer = attestertRapport?.totalTimer ?? 0;
  const eksternOpplysning =
    ikkeAttestertTimer > 0 && attestertTimer > 0
      ? t(taMedUattesterte ? "firma.timer.rapport.ekstern.merkedeUte" : "firma.timer.rapport.ekstern.uattesterteUte", {
          attestert: formaterTimer(attestertTimer),
          timer: formaterTimer(ikkeAttestertTimer),
        })
      : null;

  // Detaljradene som skjermen viser (og eksporten skriver ut) — samme filtre som
  // sammendraget. Hentes eagerly: skjermen ER dokumentet, så radene må stå på
  // flaten. Virtualiseringen i TimerRapportDetaljer bærer volumet (tusenvis av
  // rader på et stort firma; ingen terskel — Kenneth-vedtak 2026-08-27).
  const { data: detalj, isLoading: detaljLaster } =
    trpc.timer.rapport.detaljEksport.useQuery(
      {
        organizationId: orgId!,
        fra,
        til,
        prosjektId: valgtProsjektId || undefined,
        ansattId: valgtAnsattId || undefined,
        fravaerEtikett: t("timer.detalj.fravaerUtenProsjekt"),
        utenProsjektEtikett: t("timer.detalj.utenProsjekt"),
        // Skjerm = eksport: krysset i filterraden styrer begge.
        taMedUattesterte,
      },
      { enabled: !!orgId && harTimer },
    );

  // Lagrede utskriftsmaler (fase 3): firmaets (eierId=null) + kallerens egne
  // personlige. Serveren filtrerer bort andres personlige.
  const { data: maler } = trpc.timer.eksportOppsett.list.useQuery(
    { organizationId: orgId! },
    { enabled: !!orgId && harTimer },
  );
  const lagreMal = trpc.timer.eksportOppsett.lagre.useMutation();
  const oppdaterMal = trpc.timer.eksportOppsett.oppdater.useMutation();
  const slettMal = trpc.timer.eksportOppsett.slett.useMutation();

  // Cast bryter tRPC-ens dype Json-inferens på `config` (TS2589) — LagretMal
  // bærer config som `unknown`, som er den formen klienten uansett tolker via lesConfig.
  const malerListe = (maler ?? []) as unknown as LagretMal[];
  const mineMalene = malerListe.filter((m) => m.eierId !== null);
  const firmaMalene = malerListe.filter((m) => m.eierId === null);

  // Innebygde maler (kode) — bygges med t() for oversatt navn + Fakturagrunnlag-topptekst.
  const innebygde = useMemo(() => byggInnebygde(t), [t]);

  // Lenken åpner vinduet slik «Rediger» på den innebygde malen gjør; oppsettet fra lenken brukes når det
  // er bygget i denne versjonen, ellers malens eget. Ingenting lagres.
  function åpneFraLenke(lenke: EksportLenke<FakturaOppsett>) {
    const mal = innebygde.find((m) => m.id === `innebygd:${lenke.mal}`);
    if (!mal) return;
    åpneRedigerer(mal);
    setOppsett(lenkeOppsett(lenke, mal.config.oppsett, FAKTURA_OPPSETT_BYGGET));
  }
  useEffect(() => {
    if (eksportLenke) åpneFraLenke(eksportLenke);
    // Bare ved åpning av siden; lenke utenfra mens siden står åpen håndteres i adresse-effekten.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Lukkes vinduet (Avbryt, Eksporter, Lagre), fjernes lenkens parametere fra adressen; filtrene står.
  const vinduVarÅpent = useRef(false);
  useEffect(() => {
    if (vinduVarÅpent.current && !tilpassetÅpen) setEksportLenke(null);
    vinduVarÅpent.current = tilpassetÅpen;
  }, [tilpassetÅpen]);

  // Viktig: useMemo MÅ kalles før alle conditional returns under,
  // ellers brytes Rules of Hooks (React error #310 — flagget i memory
  // som tidligere ftd-økonomi-bug 2026-04).
  const rapportData = (rapport ?? null) as RapportResultat | null;
  // Vedtak 2026-12-11 (Kenneth «Ja til begge»): maskintimer vises alltid for intern mottaker, også
  // 0,00. Kunden (ekstern) ser maskin bare når det finnes maskintimer, som i fakturagrunnlaget.
  const visMaskin = mottaker !== "ekstern" || (rapportData?.totalMaskintimer ?? 0) > 0;
  const sorterteAnsatte = useMemo(() => {
    if (!rapportData) return [];
    const arr = [...rapportData.ansatte];
    arr.sort((a, b) => {
      const dir = sortRetning === "asc" ? 1 : -1;
      switch (sortKolonne) {
        case "navn":
          return ((a.navn ?? a.email).localeCompare(b.navn ?? b.email)) * dir;
        case "ansattnummer":
          return ((a.ansattnummer ?? "").localeCompare(b.ansattnummer ?? "")) * dir;
        case "totalTimer":
          return (a.totalTimer - b.totalTimer) * dir;
        case "maskintimer":
          return ((a.maskintimer ?? 0) - (b.maskintimer ?? 0)) * dir;
        case "antallSedler":
          return (a.antallSedler - b.antallSedler) * dir;
        case "sistRegistrert": {
          const ad = a.sistRegistrert ? new Date(a.sistRegistrert).getTime() : 0;
          const bd = b.sistRegistrert ? new Date(b.sistRegistrert).getTime() : 0;
          return (ad - bd) * dir;
        }
        default:
          return 0;
      }
    });
    return arr;
  }, [rapportData, sortKolonne, sortRetning]);

  if (!orgId) {
    return (
      <div className="flex items-center justify-center py-12">
        <Spinner />
      </div>
    );
  }

  if (!harTimer) {
    return (
      <div className="rounded-lg border border-amber-200 bg-amber-50 p-6">
        <h2 className="text-base font-semibold text-amber-900">
          {t("firma.timer.rapport.modulIkkeAktivert.tittel")}
        </h2>
        <p className="mt-2 text-sm text-amber-800">
          {t("firma.timer.rapport.modulIkkeAktivert.beskrivelse")}
        </p>
      </div>
    );
  }

  function settHurtigPeriode(type: HurtigPeriode) {
    const p = hurtigPeriode(type);
    setFra(p.fra);
    setTil(p.til);
  }


  function bytteSort(kolonne: SortKolonne) {
    if (sortKolonne === kolonne) {
      setSortRetning(sortRetning === "asc" ? "desc" : "asc");
    } else {
      setSortKolonne(kolonne);
      setSortRetning("desc");
    }
  }

  /** Utforming-config for en eksport. Bygges fra en mal (brukMal), fra modalen
   *  («Eksporter uten å lagre») eller som full-default (de direkte format-knappene). */
  const FULL_CONFIG: MalConfig = {
    radTyper: [...ALLE_RADTYPER],
    format: "xlsx",
    mottaker: "intern",
    gruppering: "ingen",
    orientering: "auto",
    topptekst: null,
    // Tom → dynamisk standardsett (dagens atferd for de direkte format-knappene og
    // en blank ny mal); brukeren materialiserer et eksplisitt sett i kolonnevelgeren.
    kolonner: [],
    oppsett: "poster",
    ansattVisning: "navn",
    dagssum: true,
    fraTil: true,
    reiseVisning: "somRegistrert",
  };

  /** `utFormat` = filtypen som produseres (csv|xlsx|pdf). `cfg` bærer fase 4-aksene
   *  (radvalg · mottaker · gruppering · orientering · topptekst). Excel og PDF følger
   *  SAMME cfg. CSV er sammendrag (respekterer kun mottaker). */
  async function håndterEksport(
    utFormat: "csv" | "xlsx" | "pdf",
    cfg: MalConfig = FULL_CONFIG,
  ) {
    const radTyper = cfg.radTyper;
    setEksportÅpen(false);
    setEksportFeil(null);
    setEksportInfo(null);
    // Ordre 2026-12-11: ingen eksport uten en melding som sier hvorfor (før: stille return).
    if (!rapportData) {
      setEksportInfo({ type: "sperre", arsak: "laster" });
      return;
    }
    // RETUR runde 63 (Kenneth: «en blokering må fortelle hva som er feil»): knappen er aktiv også når
    // perioden er uten timer; klikket gir årsaken ved knappen, uten fane og uten serverkall.
    const periodenHarTimer = (statusRapport?.ansatte.length ?? rapportData.ansatte.length) > 0;
    if (!periodenHarTimer) {
      setEksportInfo({ type: "sperre", arsak: "ingenTimer" });
      return;
    }
    // Ordre 2026-12-12 (Kenneth: «ja, PDF i ny fane»): fanen åpnes her, i klikket og før første
    // `await`, så popup-sperren slipper den gjennom. Ingen fil → fanen lukkes. `null` = blokkert.
    const fane = utFormat === "pdf" ? apnePdfFane() : null;
    // Ordre 11.12 (Kenneth: «ja, bare attesterte til kunden»): mottaker ekstern (også
    // fakturagrunnlaget) får bare attesterte rader, uansett krysset. Intern følger krysset.
    const ekstern = cfg.mottaker === "ekstern";
    const kryssIEksport = !ekstern && taMedUattesterte;
    // Ordre 2026-12-11 (Kenneth: «en blokering må fortelle hva som er feil»): ingen fil → årsaken,
    // regnet fra eksportens egne data (mottaker fra malen, krysset, malens radtyper), ikke skjermen.
    const sperre = (detaljForArsak: Parameters<typeof byggDetaljRader>[0] | null) => {
      const arsak = eksportSperreArsak({
        ekstern,
        taMedUattesterte: kryssIEksport,
        raderMedMalensTyper: detaljForArsak ? byggDetaljRader(detaljForArsak, radTyper).length : null,
        raderMedAlleTyper: detaljForArsak ? byggDetaljRader(detaljForArsak, [...ALLE_RADTYPER]).length : null,
        periodenHarTimer,
      });
      setEksportInfo({
        type: "sperre",
        arsak,
        radtyper: radTyper.map((rt) => t(`timer.eksport.type${rt.charAt(0).toUpperCase()}${rt.slice(1)}`)).join(", "),
      });
    };
    const detaljInput = {
      organizationId: orgId!,
      fra,
      til,
      prosjektId: valgtProsjektId || undefined,
      ansattId: valgtAnsattId || undefined,
      fravaerEtikett: t("timer.detalj.fravaerUtenProsjekt"),
      utenProsjektEtikett: t("timer.detalj.utenProsjekt"),
      taMedUattesterte: kryssIEksport,
    };
    setEksporterer(true);
    try {
      if (utFormat === "pdf") {
        // PDF bygges SERVER-side (samme HTML→PDF-motor som arkiv). Klienten
        // sender oversatte overskrifter/filnavn + radvalg + status-etiketter inn
        // (ingen server-i18n); serveren gjenbruker firmaPeriodeRapport + detaljEksport.
        // Status-etikett-mappen kommer fra SAMME kilde som Excel (lazy — unngå
        // exceljs-bundle i initial load; helperen selv drar ikke inn exceljs).
        const { byggStatusEtiketter, byggFakturaTekster, byggPosterPdfTekster, byggLinjerPdfTekster } = await import("@/lib/timer-rapport-eksport");
        const linjer = brukerLinjer(cfg);
        const poster = brukerFakturaPoster(cfg);
        const res = await utils.timer.rapport.pdfEksport.fetch({
          organizationId: orgId!,
          fra,
          til,
          prosjektId: valgtProsjektId || undefined,
          ansattId: valgtAnsattId || undefined,
          fravaerEtikett: t("timer.detalj.fravaerUtenProsjekt"),
          utenProsjektEtikett: t("timer.detalj.utenProsjekt"),
          firmanavn: valgtFirma?.name ?? "firma",
          filnavn: `SiteDoc-${t("firma.timer.rapport.pdf.filnavn")}-${fra}-${til}.pdf`,
          footerGenerert: t("firma.timer.rapport.pdf.footerGenerert", {
            dato: new Date().toLocaleDateString("nb-NO"),
          }),
          footerSide: t("firma.timer.rapport.pdf.footerSide"),
          footerAv: t("firma.timer.rapport.pdf.footerAv"),
          radTyper,
          // Fase 4-akser. topptekst-linjene sendes rå (med {firma}/{periode}/
          // {prosjekt}) — serveren flettes dem fra rapportfilteret.
          mottaker: cfg.mottaker,
          gruppering: cfg.gruppering,
          orientering: cfg.orientering,
          topptekstLinjer: cfg.topptekst?.linjer,
          kolonner: cfg.kolonner.length > 0 ? cfg.kolonner : undefined,
          taMedUattesterte: kryssIEksport,
          reiseVisning: cfg.reiseVisning,
          tekster: byggPdfTekster(t, byggStatusEtiketter(t)),
          // Del (b): intern mottaker får Detaljer som Poster.
          ...(ekstern && !linjer ? {} : { posterTekster: byggPosterPdfTekster(t) }),
          // B127/B128: fakturagrunnlaget (mottaker ekstern) får postene.
          ...(poster
            ? { oppsett: cfg.oppsett, ansattVisning: cfg.ansattVisning, fakturaTekster: byggFakturaTekster(t), fraTil: cfg.fraTil }
            : {}),
          // Oppsett «Linjer» (C): begge mottakere; api bygger linjene og trenger tekstene.
          ...(linjer ? { oppsett: "linjer" as const, ansattVisning: cfg.ansattVisning, linjerTekster: byggLinjerPdfTekster(t), dagssum: cfg.dagssum } : {}),
        });
        if (res.tomtUtvalg) {
          // Årsaken trenger radene i samme utvalg (malens radtyper mot alle).
          lukkPdfFane(fane);
          sperre(await utils.timer.rapport.detaljEksport.fetch(detaljInput));
          return;
        }
        lastNedBase64(res.pdf, res.filnavn, "application/pdf");
        if (fane && !fane.closed) visPdfIFane(fane, res.pdf);
        setEksportInfo({ type: "lastetNed", filnavn: res.filnavn, apnet: fane !== null && !fane.closed });
        return;
      }

      // Detalj-radene hentes KUN her (ved eksport-klikk), med SAMME filtre som
      // skjermrapporten. detaljEksport filtrerer alltid på skalEksporteres
      // (det ER lønnseksporten). .xlsx får detalj-arkene; CSV forblir sammendrag.
      // Reisevisningen (Kenneth 2026-12-16) gjelder hele eksporten: «Som registrert» gir dataene urørt.
      const detalj = medReiseVisning(await utils.timer.rapport.detaljEksport.fetch(detaljInput), cfg.reiseVisning);
      // Ordre 10.12 H2: samme regel som PDF-en (rapport.ts pdfEksport) — ingen rader i utvalget
      // gir meldingen og ingen fil, uansett format. Tidligere laget Excel/CSV en fil med 0,00 t.
      if (byggDetaljRader(detalj, radTyper).length === 0) {
        sperre(detalj);
        return;
      }

      const mod = await import("@/lib/timer-rapport-eksport");
      // B127/B128: fakturagrunnlaget i Excel = arket «Fakturagrunnlag» først, så «Detaljer».
      if (utFormat === "xlsx" && brukerFakturaPoster(cfg)) {
        await mod.eksporterFakturaXlsx({ fra, til, firmanavn: valgtFirma?.name ?? "firma" }, detalj, t, {
          radTyper,
          ansattSomNummer: cfg.ansattVisning === "nummer",
          gruppering: cfg.gruppering,
          valgteKolonner: cfg.kolonner.length > 0 ? cfg.kolonner : undefined,
          fraTil: cfg.fraTil,
        });
        return;
      }
      // Oppsett «Linjer» (C) til kunden: arket «Fakturagrunnlag» med linjene, så «Detaljer».
      if (utFormat === "xlsx" && ekstern && brukerLinjer(cfg)) {
        await mod.eksporterFakturaXlsx({ fra, til, firmanavn: valgtFirma?.name ?? "firma" }, detalj, t, {
          radTyper,
          ansattSomNummer: cfg.ansattVisning === "nummer",
          gruppering: cfg.gruppering,
          valgteKolonner: cfg.kolonner.length > 0 ? cfg.kolonner : undefined,
          oppsett: "linjer",
          dagssum: cfg.dagssum,
          sprak: i18n.language,
        });
        return;
      }
      // Aggregatet til eksporten hentes med kunEksporterbare=true — time-summene
      // ekskluderer lønnsarter merket skalEksporteres=false, så aggregat-arkene
      // matcher detalj-arkene. Skjermens `rapportData` (alle timer) brukes kun
      // som «har data»-vakt over; eksporten skal ikke speile ikke-eksporterbare.
      const eksportRapport = await utils.timer.rapport.firmaPeriodeRapport.fetch({
        organizationId: orgId!,
        fra,
        til,
        prosjektId: valgtProsjektId || undefined,
        ansattId: valgtAnsattId || undefined,
        fravaerEtikett: t("timer.detalj.fravaerUtenProsjekt"),
        utenProsjektEtikett: t("timer.detalj.utenProsjekt"),
        kunEksporterbare: true,
        // Ordre (31): aggregat-arkene får SAMME radutvalg som detalj-arkene.
        taMedUattesterte: kryssIEksport,
      });
      const input = {
        ansatte: eksportRapport.ansatte.map((a) => ({
          ...a,
          sistRegistrert:
            typeof a.sistRegistrert === "string"
              ? a.sistRegistrert
              : a.sistRegistrert
                ? new Date(a.sistRegistrert).toISOString()
                : null,
        })),
        fra,
        til,
        firmanavn: valgtFirma?.name ?? "firma",
      };
      if (utFormat === "csv") {
        mod.eksporterCsv(input, t, { mottaker: cfg.mottaker });
      } else {
        await mod.eksporterXlsx(input, detalj, t, {
          radTyper,
          mottaker: cfg.mottaker,
          gruppering: cfg.gruppering,
          // Ordre 11.12: med krysset og mottaker intern står «Status» i Detaljer.
          valgteKolonner: cfg.kolonner.length > 0 ? kolonnerMedStatus(cfg.kolonner, cfg.mottaker, kryssIEksport) : undefined,
          oppsett: cfg.oppsett,
          dagssum: cfg.dagssum,
          sprak: i18n.language,
        });
      }
    } catch (e) {
      // 1c: gjør det tause kastet synlig. Loggen bevarer stacken for å pinne
      // det faktiske kastet (exceljs-runtime mistenkt); brukeren får en konkret
      // melding i stedet for en fil som aldri kom.
      console.error("[timer-eksport] eksport feilet", e);
      lukkPdfFane(fane);
      const melding = e instanceof Error ? e.message : String(e);
      // Ordre (34): PDF-feilen sier også hva brukeren kan gjøre.
      setEksportFeil(
        utFormat === "pdf" ? t("firma.timer.rapport.eksport.pdfFeilet", { melding }) : melding,
      );
    } finally {
      setEksporterer(false);
    }
  }

  /* ---- Lagrede maler (fase 3/4) — åpne/bruk/lagre/slett ---- */

  /** Sett hele modal-tilstanden fra en config (delt av «Ny», «Rediger» og innebygd). */
  function settModalFraConfig(cfg: MalConfig) {
    setValgteRadTyper([...cfg.radTyper]);
    setTilpassetFormat(cfg.format);
    setMottaker(cfg.mottaker);
    setGruppering(cfg.gruppering);
    setOrientering(cfg.orientering);
    setTopptekstTekst(cfg.topptekst ? cfg.topptekst.linjer.join("\n") : "");
    setValgteKolonner([...cfg.kolonner]);
    setOppsett(cfg.oppsett);
    setAnsattVisning(cfg.ansattVisning);
    setDagssum(cfg.dagssum);
    setFraTil(cfg.fraTil);
    setReiseVisning(cfg.reiseVisning);
  }

  /** Bygg config fra gjeldende modal-tilstand. Topptekst: én linje pr. rad, tomme
   *  linjer filtreres bort; ingen linjer → null. */
  function modalConfig(): MalConfig {
    const linjer = topptekstTekst
      .split("\n")
      .map((l) => l.trimEnd())
      .filter((l) => l.trim().length > 0);
    return {
      radTyper: valgteRadTyper,
      format: tilpassetFormat,
      mottaker,
      gruppering,
      orientering,
      topptekst: linjer.length > 0 ? { linjer } : null,
      kolonner: valgteKolonner,
      oppsett,
      ansattVisning,
      dagssum,
      fraTil,
      reiseVisning,
    };
  }

  /** Åpne redigereren for en NY mal (blank) eller forhåndsutfylt fra en innebygd. */
  function åpneRedigerer(forhåndsutfylt?: InnebygdMal) {
    setRedigererMalId(null);
    setMalNavn(forhåndsutfylt?.navn ?? "");
    settModalFraConfig(forhåndsutfylt?.config ?? FULL_CONFIG);
    setEksportÅpen(false);
    setTilpassetÅpen(true);
  }

  /** Åpne en lagret mal for redigering (får «Lagre»/«Slett»). */
  function redigerMal(m: LagretMal) {
    setRedigererMalId(m.id);
    setMalNavn(m.name);
    settModalFraConfig(lesConfig(m.config));
    setEksportÅpen(false);
    setTilpassetÅpen(true);
  }

  /** Klikk på en mal-rad = ANVEND malen på skjermen (radvalg · mottaker · gruppering
   *  styrer detaljvisningen; format/orientering/topptekst huskes til utskrift). Modell-
   *  skifte 2026-08-27: malen er en visningskontroll, ikke en skjult eksport-knapp —
   *  du ser dokumentet på flaten før du skriver det ut. */
  //  Menyen står åpen etter valget (ordre 10.12 H1, Kenneth: «da lukkes modalen før jeg kan
  //  trykke eksport eller foreta andre valg»), så «Ta med uattesterte» og formatet kan velges
  //  etterpå. Den lukkes av et format (håndterEksport) eller et klikk utenfor.
  //  Ordre 2026-12-11 (Kenneth: «ja, malen skal eksportere med én gang»): klikket legger malen på
  //  skjermen OG eksporterer i malens format; menyen lukkes. Erstatter H1 (menyen sto åpen så krysset
  //  kunne settes etterpå — krysset står nå i filterraden).
  function brukMal(m: LagretMal) {
    const cfg = lesConfig(m.config);
    settModalFraConfig(cfg);
    if (orgId) settSistBrukt(eksportMalNøkkel, m.id);
    void håndterEksport(cfg.format, cfg);
  }

  /** Klikk på en innebygd mal-rad = som brukMal: legger malen på skjermen og eksporterer. */
  function brukInnebygd(mal: InnebygdMal) {
    settModalFraConfig(mal.config);
    if (orgId) settSistBrukt(eksportMalNøkkel, mal.id);
    void håndterEksport(mal.config.format, mal.config);
  }

  /** Config for «skriv ut det som vises»: skjermens gjeldende akser (radvalg ·
   *  mottaker · gruppering · orientering · topptekst) med valgt filtype. `modalConfig`
   *  leser de SAMME page-state-feltene som nå styrer detaljvisningen. */
  function skjermConfig(format: "xlsx" | "pdf"): MalConfig {
    return { ...modalConfig(), format };
  }

  async function lagreSomNy(nivaa: "firma" | "personlig") {
    if (!orgId || !malNavn.trim()) return;
    setEksportFeil(null);
    try {
      await lagreMal.mutateAsync({
        organizationId: orgId,
        name: malNavn.trim(),
        config: modalConfig(),
        nivaa,
      });
      await utils.timer.eksportOppsett.list.invalidate();
      setTilpassetÅpen(false);
    } catch (e) {
      setEksportFeil(e instanceof Error ? e.message : String(e));
    }
  }

  async function lagreEndring() {
    if (!orgId || !redigererMalId || !malNavn.trim()) return;
    setEksportFeil(null);
    try {
      await oppdaterMal.mutateAsync({
        id: redigererMalId,
        organizationId: orgId,
        name: malNavn.trim(),
        config: modalConfig(),
      });
      await utils.timer.eksportOppsett.list.invalidate();
      setTilpassetÅpen(false);
    } catch (e) {
      setEksportFeil(e instanceof Error ? e.message : String(e));
    }
  }

  async function slettMalen() {
    if (!orgId || !redigererMalId) return;
    setEksportFeil(null);
    try {
      await slettMal.mutateAsync({ id: redigererMalId, organizationId: orgId });
      await utils.timer.eksportOppsett.list.invalidate();
      setTilpassetÅpen(false);
    } catch (e) {
      setEksportFeil(e instanceof Error ? e.message : String(e));
    }
  }

  const harData = !!rapportData && rapportData.ansatte.length > 0;

  return (
    <div>
      <SonetonetSidehode sone="firma" className="mb-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-semibold text-gray-900">
              {t("firma.timer.rapport.tittel")}
            </h1>
            {/* Hjelpeteksten for eksportvalgene (hjelpetekster.md § Firma → Timer → Rapport). */}
            <HjelpKnapp>
              <HjelpFane tittel={t("firma.timer.rapport.hjelp.tittel")}>
                <p data-hjelp="uattesterte">
                  {t("firma.timer.rapport.eksport.taMedUattesterte")}: {t("firma.timer.rapport.eksport.taMedUattesterteHint")}
                </p>
                <p className="mt-2" data-hjelp="oppsett">
                  {t("firma.timer.rapport.hjelp.oppsett", {
                    ekstern: t("firma.timer.rapport.tilpasset.mottakerEkstern"),
                    poster: t("firma.timer.rapport.oppsett.poster"),
                    detteFaktureres: t("firma.timer.rapport.faktura.detteFaktureres"),
                    dagbilag: t("firma.timer.rapport.oppsett.dagbilag"),
                    linjer: t("firma.timer.rapport.oppsett.linjer"),
                  })}
                </p>
                <p className="mt-2" data-hjelp="ekstern">
                  {t("firma.timer.rapport.hjelp.ekstern", {
                    ekstern: t("firma.timer.rapport.tilpasset.mottakerEkstern"),
                    valg: t("firma.timer.rapport.eksport.taMedUattesterte"),
                  })}
                </p>
                <p className="mt-2" data-hjelp="maskintimer">
                  {t("firma.timer.rapport.hjelp.maskintimer", {
                    ekstern: t("firma.timer.rapport.tilpasset.mottakerEkstern"),
                  })}
                </p>
                <p className="mt-2" data-hjelp="poster">
                  {t("firma.timer.rapport.hjelp.poster", {
                    ekstern: t("firma.timer.rapport.tilpasset.mottakerEkstern"),
                  })}
                </p>
                <p className="mt-2" data-hjelp="ansattSomNummer">
                  {t("firma.timer.rapport.hjelp.ansattSomNummer", {
                    valg: t("firma.timer.rapport.oppsett.ansattSomNummer"),
                    detaljer: t("timer.eksport.ark.detaljer"),
                  })}
                </p>
                <p className="mt-2" data-hjelp="delLenke">
                  {t("firma.timer.rapport.hjelp.delLenke")}
                </p>
              </HjelpFane>
            </HjelpKnapp>
          </div>
          <div className="relative">
            <button
              type="button"
              onClick={() => setEksportÅpen(!eksportÅpen)}
              // RETUR runde 63: aktiv også uten timer i perioden — klikket sier hvorfor det ikke blir fil.
              disabled={eksporterer}
              className="inline-flex items-center gap-2 rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {eksporterer ? <Spinner size="sm" /> : <Download className="h-4 w-4" />}
              {t("firma.timer.rapport.eksport.knapp")}
            </button>
            {/* Ordre 2026-12-11: utfallet står ved knappen der brukeren klikket — filnavnet, eller
                hvorfor det ikke ble fil. */}
            {eksportInfo && !eksportÅpen && (
              <div
                role="status"
                data-eksport-info={eksportInfo.type === "sperre" ? eksportInfo.arsak : "lastetNed"}
                className={`absolute right-0 top-full z-20 mt-1 flex w-[340px] items-start justify-between gap-3 rounded-md border px-3 py-2 text-sm shadow-sm ${
                  eksportInfo.type === "lastetNed"
                    ? "border-green-200 bg-green-50 text-green-800"
                    : "border-amber-200 bg-amber-50 text-amber-900"
                }`}
              >
                <span>
                  {eksportInfo.type === "lastetNed"
                    ? t(
                        eksportInfo.apnet
                          ? "firma.timer.rapport.eksport.lastetNedApnet"
                          : "firma.timer.rapport.eksport.lastetNed",
                        { filnavn: eksportInfo.filnavn },
                      )
                    : t(eksportSperreNokkel(eksportInfo.arsak), {
                        valg: t("firma.timer.rapport.eksport.taMedUattesterte"),
                        radtyper: eksportInfo.radtyper ?? "",
                      })}
                </span>
                <button
                  type="button"
                  onClick={() => setEksportInfo(null)}
                  aria-label={t("handling.lukk")}
                  className="text-current opacity-60 hover:opacity-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}
            {eksportÅpen && (
              <>
                <div
                  className="fixed inset-0 z-10"
                  onClick={() => setEksportÅpen(false)}
                />
                <div className="absolute right-0 top-full z-20 mt-1 min-w-[220px] rounded-md border border-gray-200 bg-white py-1 shadow-lg">
                  {/* Lagrede maler — «Mine» øverst, så «Firmaets». Klikk på raden
                      legger malen på skjermen og eksporterer (brukMal); «Rediger»
                      åpner redigereren. */}
                  {mineMalene.length > 0 && (
                    <MalSeksjon
                      tittel={t("firma.timer.rapport.maler.mine")}
                      maler={mineMalene}
                      onBruk={brukMal}
                      onRediger={redigerMal}
                      redigerTekst={t("firma.timer.rapport.maler.rediger")}
                      sistBruktId={sistBruktMalId ?? undefined}
                      sistBruktTekst={t("firma.timer.rapport.maler.sistBrukt")}
                    />
                  )}
                  {firmaMalene.length > 0 && (
                    <MalSeksjon
                      tittel={t("firma.timer.rapport.maler.firma")}
                      maler={firmaMalene}
                      onBruk={brukMal}
                      onRediger={redigerMal}
                      redigerTekst={t("firma.timer.rapport.maler.rediger")}
                      sistBruktId={sistBruktMalId ?? undefined}
                      sistBruktTekst={t("firma.timer.rapport.maler.sistBrukt")}
                    />
                  )}

                  {/* Innebygde maler (kode): Full eksport · Lønnsgrunnlag ·
                      Fakturagrunnlag. Rad-klikk legger malens config på skjermen
                      og eksporterer (brukInnebygd); «Rediger» åpner redigereren
                      forhåndsutfylt. */}
                  <div className="px-3 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-wide text-gray-400">
                    {t("firma.timer.rapport.maler.innebygd")}
                  </div>
                  {innebygde.map((mal) => (
                    <div key={mal.id} className="flex items-center hover:bg-gray-50">
                      <button
                        type="button"
                        onClick={() => brukInnebygd(mal)}
                        className="flex flex-1 items-center gap-2 truncate px-3 py-1.5 text-left text-sm text-gray-700"
                        title={medFiltype(mal.navn, mal.config.format)}
                      >
                        <span className="truncate">
                          {medFiltype(mal.navn, mal.config.format)}
                        </span>
                        {sistBruktMalId === mal.id && (
                          <SistBruktMerke tekst={t("firma.timer.rapport.maler.sistBrukt")} />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => åpneRedigerer(mal)}
                        className="px-2 py-1.5 text-xs text-gray-400 hover:text-sitedoc-primary"
                      >
                        {t("firma.timer.rapport.maler.rediger")}
                      </button>
                    </div>
                  ))}

                  {/* «Skriv ut det som vises»: eksporterer skjermens gjeldende akser
                      (radvalg · mottaker · gruppering), ikke en egen full-default. */}
                  <div className="my-1 border-t border-gray-100" />
                  <button
                    type="button"
                    onClick={() => håndterEksport("csv", skjermConfig("xlsx"))}
                    className="block w-full px-3 py-1.5 text-left text-sm text-gray-700 hover:bg-gray-50"
                  >
                    {t("firma.timer.rapport.eksport.csv")}
                  </button>
                  <button
                    type="button"
                    onClick={() => håndterEksport("xlsx", skjermConfig("xlsx"))}
                    className="block w-full px-3 py-1.5 text-left text-sm text-gray-700 hover:bg-gray-50"
                  >
                    {t("firma.timer.rapport.eksport.excel")}
                  </button>
                  <button
                    type="button"
                    onClick={() => håndterEksport("pdf", skjermConfig("pdf"))}
                    className="block w-full px-3 py-1.5 text-left text-sm text-gray-700 hover:bg-gray-50"
                  >
                    {t("firma.timer.rapport.eksport.pdf")}
                  </button>

                  <div className="my-1 border-t border-gray-100" />
                  <button
                    type="button"
                    onClick={() => åpneRedigerer()}
                    className="block w-full px-3 py-1.5 text-left text-sm font-medium text-sitedoc-primary hover:bg-gray-50"
                  >
                    {t("firma.timer.rapport.maler.ny")}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </SonetonetSidehode>

      {tilpassetÅpen && (
        <TilpassetModal
          navn={malNavn}
          setNavn={setMalNavn}
          valgteRadTyper={valgteRadTyper}
          setValgteRadTyper={setValgteRadTyper}
          format={tilpassetFormat}
          setFormat={setTilpassetFormat}
          mottaker={mottaker}
          setMottaker={setMottaker}
          gruppering={gruppering}
          setGruppering={setGruppering}
          orientering={orientering}
          setOrientering={setOrientering}
          topptekstTekst={topptekstTekst}
          setTopptekstTekst={setTopptekstTekst}
          valgteKolonner={valgteKolonner}
          setValgteKolonner={setValgteKolonner}
          oppsett={oppsett}
          setOppsett={setOppsett}
          dagssum={dagssum}
          setDagssum={setDagssum}
          fraTil={fraTil}
          setFraTil={setFraTil}
          reiseVisning={reiseVisning}
          setReiseVisning={setReiseVisning}
          ansattVisning={ansattVisning}
          setAnsattVisning={setAnsattVisning}
          visKolonneVelger={visKolonneVelger}
          setVisKolonneVelger={setVisKolonneVelger}
          redigererEksisterende={redigererMalId !== null}
          kanLagreFirma={kanAdministrereFirma}
          lagrer={lagreMal.isPending || oppdaterMal.isPending || slettMal.isPending}
          onAvbryt={() => setTilpassetÅpen(false)}
          onEksporter={() => {
            setTilpassetÅpen(false);
            void håndterEksport(tilpassetFormat === "pdf" ? "pdf" : "xlsx", modalConfig());
          }}
          onLagreSomNy={lagreSomNy}
          onLagreEndring={lagreEndring}
          onSlett={slettMalen}
          t={t}
        />
      )}

      {/* 1c: eksport-feil synlig for bruker (ellers svelget i try/finally). */}
      {eksportFeil && (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {t("firma.timer.rapport.eksport.feil")}: {eksportFeil}
        </div>
      )}

      {eksternOpplysning && (
        <div data-ekstern-opplysning="skjerm" className="mb-4 rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-900">
          {eksternOpplysning}
        </div>
      )}


      {/* Filter-rad */}
      <div className="mb-4 rounded-lg border border-gray-200 bg-white p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="mb-1 block text-xs text-gray-600">
              {t("firma.timer.rapport.filter.fra")}
            </label>
            <input
              type="date"
              value={fra}
              onChange={(e) => setFra(e.target.value)}
              className="rounded-md border border-gray-300 px-3 py-1.5 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-gray-600">
              {t("firma.timer.rapport.filter.til")}
            </label>
            <input
              type="date"
              value={til}
              onChange={(e) => setTil(e.target.value)}
              className="rounded-md border border-gray-300 px-3 py-1.5 text-sm"
            />
          </div>
          <div className="flex flex-wrap gap-1">
            <HurtigKnapp onClick={() => settHurtigPeriode("denne-uken")}>
              {t("firma.timer.rapport.filter.denneUken")}
            </HurtigKnapp>
            <HurtigKnapp onClick={() => settHurtigPeriode("forrige-uken")}>
              {t("firma.timer.rapport.filter.forrigeUken")}
            </HurtigKnapp>
            <HurtigKnapp onClick={() => settHurtigPeriode("denne-maaneden")}>
              {t("firma.timer.rapport.filter.denneMaaneden")}
            </HurtigKnapp>
            <HurtigKnapp onClick={() => settHurtigPeriode("forrige-maaneden")}>
              {t("firma.timer.rapport.filter.forrigeMaaneden")}
            </HurtigKnapp>
          </div>
          <div>
            <label className="mb-1 block text-xs text-gray-600">
              {t("firma.timer.rapport.filter.prosjekt")}
            </label>
            <select
              value={valgtProsjektId}
              onChange={(e) => setValgtProsjektId(e.target.value)}
              className="rounded-md border border-gray-300 px-3 py-1.5 text-sm"
            >
              <option value="">{t("firma.timer.rapport.filter.alleProsjekter")}</option>
              {(prosjekter ?? []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.navn}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs text-gray-600">
              {t("firma.timer.rapport.filter.ansatt")}
            </label>
            <select
              value={valgtAnsattId}
              onChange={(e) => setValgtAnsattId(e.target.value)}
              className="rounded-md border border-gray-300 px-3 py-1.5 text-sm"
            >
              <option value="">{t("firma.timer.rapport.filter.alleAnsatte")}</option>
              {(ansatte ?? []).map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name ?? a.email}
                </option>
              ))}
            </select>
          </div>
          {/* Kenneth 2026-12-10: «dersom ta med uattesterte ikke er huket av, skal de heller ikke vises
              i skjermbildet». Styrer skjermen og eksporten likt. */}
          <label
            className="flex cursor-pointer items-center gap-2 self-end pb-1.5 text-sm text-gray-700"
            title={t("firma.timer.rapport.eksport.taMedUattesterteHint")}
          >
            <input
              type="checkbox"
              checked={taMedUattesterte}
              onChange={(e) => setTaMedUattesterte(e.target.checked)}
              className="h-4 w-4 rounded border-gray-300 text-sitedoc-primary"
            />
            {t("firma.timer.rapport.eksport.taMedUattesterte")}
          </label>
        </div>
      </div>

      {/* Sammendrag */}
      {rapportData && (
        <div className={`mb-4 grid grid-cols-2 gap-3 ${visMaskin ? "sm:grid-cols-6" : "sm:grid-cols-5"}`}>
          <Stat label={t("firma.timer.rapport.sammendrag.totalTimer")} verdi={formaterTimer(rapportData.totalTimer)} fremhev />
          {visMaskin && (
            <Stat label={t("firma.timer.rapport.sammendrag.maskintimer")} verdi={formaterTimer(rapportData.totalMaskintimer ?? 0)} data-maskin="kort" />
          )}
          <Stat label={t("firma.timer.rapport.sammendrag.antallAnsatte")} verdi={String(rapportData.ansatte.length)} />
          <Stat label={t("firma.timer.rapport.sammendrag.antallSedler")} verdi={String(rapportData.antallSedler)} />
          <Stat label={t("firma.timer.rapport.sammendrag.sent")} verdi={String((statusRapport ?? rapportData).statusFordeling.sent)} />
          <Stat label={t("firma.timer.rapport.sammendrag.attestert")} verdi={String((statusRapport ?? rapportData).statusFordeling.attestert)} />
        </div>
      )}

      {/* Tabell */}
      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <Spinner />
        </div>
      ) : !rapportData || rapportData.ansatte.length === 0 ? (
        <div className="rounded-lg border border-gray-200 bg-white p-12 text-center text-sm text-gray-600">
          {taMedUattesterte ? t("firma.timer.rapport.tom") : t("firma.timer.rapport.tomAttesterte", { valg: t("firma.timer.rapport.eksport.taMedUattesterte") })}
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border border-gray-200 bg-white">
          <table className="w-full text-sm">
            <thead className="border-b border-gray-200 bg-gray-50">
              <tr className="text-left text-xs font-medium uppercase tracking-wide text-gray-500">
                <th className="w-8 px-3 py-3"></th>
                <SortHeader k="navn" aktiv={sortKolonne} retning={sortRetning} onClick={bytteSort}>
                  {t("firma.timer.rapport.kolonne.ansatt")}
                </SortHeader>
                <SortHeader k="ansattnummer" aktiv={sortKolonne} retning={sortRetning} onClick={bytteSort}>
                  {t("firma.timer.rapport.kolonne.ansattnummer")}
                </SortHeader>
                <SortHeader k="totalTimer" aktiv={sortKolonne} retning={sortRetning} onClick={bytteSort} høyre>
                  {t("firma.timer.rapport.kolonne.totalTimer")}
                </SortHeader>
                {visMaskin && (
                  <SortHeader k="maskintimer" aktiv={sortKolonne} retning={sortRetning} onClick={bytteSort} høyre>
                    {t("firma.timer.rapport.kolonne.maskintimer")}
                  </SortHeader>
                )}
                <SortHeader k="antallSedler" aktiv={sortKolonne} retning={sortRetning} onClick={bytteSort} høyre>
                  {t("firma.timer.rapport.kolonne.sedler")}
                </SortHeader>
                <SortHeader k="sistRegistrert" aktiv={sortKolonne} retning={sortRetning} onClick={bytteSort}>
                  {t("firma.timer.rapport.kolonne.sistRegistrert")}
                </SortHeader>
                <th className="px-3 py-3">{t("firma.timer.rapport.kolonne.status")}</th>
              </tr>
            </thead>
            <tbody>
              {sorterteAnsatte.map((a) => {
                const ekspandert = ekspandertUserId === a.userId;
                return (
                  <>
                    <tr
                      key={a.userId}
                      className="border-b border-gray-100 hover:bg-gray-50 cursor-pointer"
                      onClick={() => setEkspandertUserId(ekspandert ? null : a.userId)}
                    >
                      <td className="px-3 py-2">
                        {ekspandert ? <ChevronDown className="h-4 w-4 text-gray-400" /> : <ChevronRight className="h-4 w-4 text-gray-400" />}
                      </td>
                      <td className="px-3 py-2 font-medium text-gray-900">{a.navn ?? a.email}</td>
                      <td className="px-3 py-2 font-mono text-xs text-gray-600">{a.ansattnummer ?? "—"}</td>
                      <td className="px-3 py-2 text-right font-semibold text-gray-900">{formaterTimer(a.totalTimer)}</td>
                      {visMaskin && (
                        <td className="px-3 py-2 text-right text-gray-700" data-maskin="ansatt">{formaterTimer(a.maskintimer ?? 0)}</td>
                      )}
                      <td className="px-3 py-2 text-right text-gray-600">{a.antallSedler}</td>
                      <td className="px-3 py-2 text-gray-600">
                        {a.sistRegistrert ? new Date(a.sistRegistrert).toLocaleDateString("nb-NO") : "—"}
                      </td>
                      <td className="px-3 py-2">
                        <StatusBadges fordeling={a.statusFordeling} t={t} />
                      </td>
                    </tr>
                    {ekspandert && (
                      <tr className="border-b border-gray-100 bg-gray-50">
                        <td colSpan={visMaskin ? 8 : 7} className="px-6 py-4">
                          <Detaljvisning ansatt={a} vy={detaljVy} setVy={setDetaljVy} t={t} />
                        </td>
                      </tr>
                    )}
                  </>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Detaljer — skjermens speiling av dokumentet. Radvalg · mottaker · gruppering
          er visningskontroller (styrer denne tabellen OG utskriften); filterraden over
          styrer HVILKE data. «Eksporter» skriver ut nøyaktig det som vises her. */}
      {harData && (
        <div className="mt-6">
          <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
            <h2 className="text-base font-semibold text-gray-900">
              {t("firma.timer.rapport.detaljer.tittel")}
            </h2>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                {RADTYPER.map((rt) => (
                  <label
                    key={rt}
                    className="flex cursor-pointer items-center gap-1.5 text-sm text-gray-700"
                  >
                    <input
                      type="checkbox"
                      checked={valgteRadTyper.includes(rt)}
                      onChange={() =>
                        setValgteRadTyper((forr) =>
                          forr.includes(rt)
                            ? forr.filter((x) => x !== rt)
                            : [...forr, rt],
                        )
                      }
                      className="h-4 w-4 rounded border-gray-300 text-sitedoc-primary"
                    />
                    {t(`timer.eksport.type${rt.charAt(0).toUpperCase()}${rt.slice(1)}`)}
                  </label>
                ))}
              </div>
              <Segment
                verdi={mottaker}
                valg={[
                  { v: "intern", tekst: t("firma.timer.rapport.tilpasset.mottakerIntern") },
                  { v: "ekstern", tekst: t("firma.timer.rapport.tilpasset.mottakerEkstern") },
                ]}
                onVelg={setMottaker}
              />
              <Segment
                verdi={gruppering}
                valg={[
                  { v: "ingen", tekst: t("firma.timer.rapport.tilpasset.grupperingIngen") },
                  { v: "ansatt", tekst: t("firma.timer.rapport.tilpasset.grupperingAnsatt") },
                  { v: "prosjekt", tekst: t("firma.timer.rapport.tilpasset.grupperingProsjekt") },
                ]}
                onVelg={setGruppering}
              />
              {/* Kolonnevelger — der brukeren SER tabellen (Kenneth-gate 2026-09-01).
                  Redigerer samme `valgteKolonner` som mal-editoren; ingen egen kilde. */}
              <TimerKolonnePanel
                valgteKolonner={valgteKolonner}
                setValgteKolonner={setValgteKolonner}
                mottaker={mottaker}
                apen={visKolonneVelgerDetalj}
                setApen={setVisKolonneVelgerDetalj}
                t={t}
                dagssum={oppsett === "linjer" ? { paa: dagssum, sett: setDagssum } : undefined}
                fraTil={brukerFakturaPoster({ mottaker, oppsett }) ? { paa: fraTil, sett: setFraTil } : undefined}
                reise={{ valg: reiseVisning, sett: setReiseVisning }}
              />
            </div>
          </div>
          {mottaker === "ekstern" && (
            <p className="mb-2 text-xs text-gray-500">
              {t("firma.timer.rapport.tilpasset.eksternNote")}
            </p>
          )}
          <TimerRapportDetaljer
            detalj={detalj}
            isLoading={detaljLaster}
            valgteRadTyper={valgteRadTyper}
            mottaker={mottaker}
            gruppering={gruppering}
            valgteKolonner={valgteKolonner}
            onKolonneRekkefolge={setValgteKolonner}
            taMedUattesterte={taMedUattesterte}
            ansattSomNummer={ansattVisning === "nummer"}
            oppsett={oppsett}
            dagssum={dagssum}
            fraTil={fraTil}
            reiseVisning={reiseVisning}
          />
        </div>
      )}
    </div>
  );
}

/** Segmentert valgknapp-gruppe (forhåndsdefinerte valg fremfor fritekst). Generisk
 *  over string-unionen den styrer. */
function Segment<T extends string>({
  verdi,
  valg,
  onVelg,
}: {
  verdi: T;
  valg: Array<{ v: T; tekst: string }>;
  onVelg: (v: T) => void;
}) {
  return (
    <div className="inline-flex flex-wrap overflow-hidden rounded-md border border-gray-300">
      {valg.map((o, i) => (
        <button
          key={o.v}
          type="button"
          onClick={() => onVelg(o.v)}
          className={`px-3 py-1.5 text-sm ${i > 0 ? "border-l border-gray-300" : ""} ${
            verdi === o.v ? "bg-sitedoc-primary text-white" : "bg-white text-gray-700"
          }`}
        >
          {o.tekst}
        </button>
      ))}
    </div>
  );
}

/**
 * Kolonnevelger-knapp + panel for timer-detaljene. ÉN implementasjon delt av to
 * innganger: detalj-tabellens filterrad (der brukeren SER tabellen) og mal-editoren.
 * Begge redigerer SAMME `valgteKolonner` (malens `config.kolonner`) — ingen ny
 * tilstand, ingen andre-kilde (Kenneth-gate 2026-09-01: velgeren skal være der du
 * ser tabellen). Ekstern skjuler de interne kolonnene (status/ansattnr) fra lista —
 * personvern-regelen, ikke en preferanse. Tom `valgteKolonner` seedes med
 * standardsettet så velgeren har noe å vise; første endring materialiserer et
 * eksplisitt sett. Dato er alltid-på (låst).
 */
/** Id-en til dagssum-valget i «Velg parameter» — ikke en kolonnenøkkel. */
const DAGSSUM_VALG = "__dagssum__";
/** Id-en til «Fra–til»-valget i kundens postform — ikke en kolonnenøkkel. */
const FRATIL_VALG = "__fraTil__";
/** Id-ene til de tre reisevisningene i «Velg parameter» (ett valgt om gangen) — ikke kolonnenøkler. */
const REISE_VALG: Record<ReiseVisning, string> = {
  somRegistrert: "__reise_somRegistrert__",
  iArbeid: "__reise_iArbeid__",
  egetTillegg: "__reise_egetTillegg__",
};

function TimerKolonnePanel({
  valgteKolonner,
  setValgteKolonner,
  mottaker,
  apen,
  setApen,
  t,
  dagssum,
  fraTil,
  reise,
}: {
  valgteKolonner: TimerKolKey[];
  setValgteKolonner: (v: TimerKolKey[]) => void;
  mottaker: Mottaker;
  apen: boolean;
  setApen: (v: boolean) => void;
  t: (k: string) => string;
  /** «Linjer»: dagssum som eget valg (Kenneth 2026-12-16). Utelatt = valget vises ikke (andre oppsett). */
  dagssum?: { paa: boolean; sett: (v: boolean) => void };
  /** Kundens postform: «Fra–til» som eget valg (Kenneth 2026-12-16). Utelatt = valget vises ikke. */
  fraTil?: { paa: boolean; sett: (v: boolean) => void };
  /** Reisevisning (Kenneth 2026-12-16): tre faste valg, ett aktivt. Utelatt = valgene vises ikke. */
  reise?: { valg: ReiseVisning; sett: (v: ReiseVisning) => void };
}) {
  const eksternMal = mottaker === "ekstern";
  const tilgjengeligeKoler = TIMER_KOL_KEYS.filter(
    (k) => !(eksternMal && INTERNE_TIMER_KOLONNER.includes(k)),
  );
  // RETUR 2: uten valg er de tre nummerkolonnene av (standard); brukeren slår dem på her.
  const effektivKolonner: TimerKolKey[] = (
    valgteKolonner.length > 0
      ? valgteKolonner
      : tilgjengeligeKoler.filter((k) => !(PROSJEKTNUMMER_KOLONNER as readonly string[]).includes(k))
  ).filter((k) => tilgjengeligeKoler.includes(k));
  const kolNavn = kolTekst(t);
  const kolonneGrupper: KolonneVelgerGruppe[] = [
    {
      id: "kolonner",
      navn: t("kolonne.kolonner"),
      felter: tilgjengeligeKoler.map((k) => ({
        id: k,
        navn: kolNavn(TIMER_KOL_I18N[k]),
        laast: k === "dato",
      })),
    },
  ];
  // Visning: valg som ikke er kolonner (dagssum i Linjer, «Fra–til» i kundens postform).
  const visning = [
    ...(dagssum ? [{ id: DAGSSUM_VALG, navn: t("firma.timer.rapport.linjer.dagssum"), b: dagssum }] : []),
    ...(fraTil ? [{ id: FRATIL_VALG, navn: t("timer.kol.fraTil"), b: fraTil }] : []),
  ];
  if (visning.length > 0) {
    kolonneGrupper.push({ id: "visning", navn: t("firma.timer.rapport.linjer.visning"), felter: visning.map(({ id, navn }) => ({ id, navn })) });
  }
  if (reise) {
    kolonneGrupper.push({
      id: "reiseVisning",
      navn: t("firma.timer.rapport.reiseVisning.tittel"),
      felter: (Object.keys(REISE_VALG) as ReiseVisning[]).map((v) => ({ id: REISE_VALG[v], navn: t(`firma.timer.rapport.reiseVisning.${v}`) })),
    });
  }
  // Visningsvalgene står sist blant de valgte og flyttes ikke inn i kolonnevalget.
  const aktive = [
    ...effektivKolonner,
    ...visning.filter((v) => v.b.paa).map((v) => v.id),
    ...(reise ? [REISE_VALG[reise.valg]] : []),
  ];
  function kolToggle(id: string) {
    if (id === "__reset__") {
      setValgteKolonner([]); // tilbake til dynamisk standardsett
      dagssum?.sett(true);
      fraTil?.sett(true);
      reise?.sett("somRegistrert");
      return;
    }
    const reiseValg = (Object.keys(REISE_VALG) as ReiseVisning[]).find((v) => REISE_VALG[v] === id);
    if (reiseValg) {
      // Ett valg om gangen: et klikk velger det (et klikk på det valgte gjør ingenting).
      reise?.sett(reiseValg);
      return;
    }
    if (id === DAGSSUM_VALG) {
      dagssum?.sett(!dagssum.paa);
      return;
    }
    if (id === FRATIL_VALG) {
      fraTil?.sett(!fraTil.paa);
      return;
    }
    const base = effektivKolonner;
    const nøkkel = id as TimerKolKey;
    setValgteKolonner(
      base.includes(nøkkel) ? base.filter((k) => k !== nøkkel) : [...base, nøkkel],
    );
  }
  function kolReorder(ny: string[]) {
    setValgteKolonner(
      ny.filter((k): k is TimerKolKey => (TIMER_KOL_KEYS as readonly string[]).includes(k)),
    );
  }
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setApen(!apen)}
        className="inline-flex items-center gap-1.5 rounded-md border border-gray-300 bg-white px-2.5 py-1.5 text-sm text-gray-700 hover:bg-gray-50"
      >
        {t("kolonne.velgParameter")}
        <span className="text-gray-400">({effektivKolonner.length})</span>
      </button>
      <KolonneVelger
        apen={apen}
        onLukk={() => setApen(false)}
        aktive={new Set(aktive)}
        onToggle={kolToggle}
        grupper={kolonneGrupper}
        sokPlaceholder={t("firma.timer.rapport.tilpasset.kolonnerSok")}
        nullstillTekst={t("handling.nullstill")}
        okTekst={t("handling.ok")}
        sorterbar
        rekkefolge={aktive}
        onRekkefolgeEndring={kolReorder}
      />
    </div>
  );
}

function HurtigKnapp({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-md border border-gray-300 bg-white px-2 py-1 text-xs text-gray-700 hover:bg-gray-50"
    >
      {children}
    </button>
  );
}

function Stat({ label, verdi, fremhev, "data-maskin": dataMaskin }: { label: string; verdi: string; fremhev?: boolean; "data-maskin"?: string }) {
  return (
    <div className="rounded-lg border border-gray-200 bg-white p-3" data-maskin={dataMaskin}>
      <div className={`text-2xl font-semibold ${fremhev ? "text-sitedoc-primary" : "text-gray-900"}`}>{verdi}</div>
      <div className="text-xs uppercase tracking-wide text-gray-500">{label}</div>
    </div>
  );
}

function SortHeader({
  k,
  aktiv,
  retning,
  onClick,
  høyre,
  children,
}: {
  k: SortKolonne;
  aktiv: SortKolonne;
  retning: SortRetning;
  onClick: (k: SortKolonne) => void;
  høyre?: boolean;
  children: React.ReactNode;
}) {
  return (
    <th
      className={`cursor-pointer select-none px-3 py-3 hover:text-gray-900 ${høyre ? "text-right" : ""}`}
      onClick={() => onClick(k)}
    >
      <span className="inline-flex items-center gap-1">
        {children}
        {aktiv === k && <span className="text-gray-400">{retning === "asc" ? "↑" : "↓"}</span>}
      </span>
    </th>
  );
}

function StatusBadges({ fordeling, t }: { fordeling: StatusFordeling; t: (k: string) => string }) {
  return (
    <div className="flex flex-wrap gap-1">
      {fordeling.kladd > 0 && (
        <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-700">
          {t("firma.timer.rapport.status.kladd")}: {fordeling.kladd}
        </span>
      )}
      {fordeling.sent > 0 && (
        <span className="rounded-full bg-blue-100 px-2 py-0.5 text-xs text-blue-800">
          {t("firma.timer.rapport.status.sent")}: {fordeling.sent}
        </span>
      )}
      {fordeling.attestert > 0 && (
        <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs text-green-800">
          {t("firma.timer.rapport.status.attestert")}: {fordeling.attestert}
        </span>
      )}
    </div>
  );
}

function Detaljvisning({
  ansatt,
  vy,
  setVy,
  t,
}: {
  ansatt: AnsattRad;
  vy: DetaljVy;
  setVy: (v: DetaljVy) => void;
  t: (k: string) => string;
}) {
  const perPeriode = useMemo(() => {
    if (vy === "dag") return ansatt.perDag;
    const map = new Map<string, number>();
    for (const d of ansatt.perDag) {
      const uke = isoUkeNokkel(d.dato);
      map.set(uke, (map.get(uke) ?? 0) + d.timer);
    }
    return Array.from(map.entries()).map(([dato, timer]) => ({ dato, timer }));
  }, [ansatt.perDag, vy]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-medium text-gray-900">
          {ansatt.navn ?? ansatt.email}
        </h3>
        <div className="flex gap-1">
          <button
            type="button"
            onClick={() => setVy("dag")}
            className={`rounded-md px-2 py-1 text-xs ${vy === "dag" ? "bg-sitedoc-primary text-white" : "bg-white text-gray-700 border border-gray-300"}`}
          >
            {t("firma.timer.rapport.detalj.perDag")}
          </button>
          <button
            type="button"
            onClick={() => setVy("uke")}
            className={`rounded-md px-2 py-1 text-xs ${vy === "uke" ? "bg-sitedoc-primary text-white" : "bg-white text-gray-700 border border-gray-300"}`}
          >
            {t("firma.timer.rapport.detalj.perUke")}
          </button>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {/* Per periode */}
        <div className="rounded-lg border border-gray-200 bg-white p-3">
          <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">
            {vy === "dag" ? t("firma.timer.rapport.detalj.perDag") : t("firma.timer.rapport.detalj.perUke")}
          </h4>
          <table className="w-full text-xs">
            <tbody>
              {perPeriode.map((d) => (
                <tr key={d.dato} className="border-t border-gray-100 first:border-t-0">
                  <td className="py-1 text-gray-700">{d.dato}</td>
                  <td className="py-1 text-right font-medium text-gray-900">{formaterTimer(d.timer)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Per prosjekt */}
        <div className="rounded-lg border border-gray-200 bg-white p-3">
          <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">
            {t("firma.timer.rapport.detalj.perProsjekt")}
          </h4>
          <table className="w-full text-xs">
            <tbody>
              {ansatt.perProsjekt
                .slice()
                .sort((a, b) => b.timer - a.timer)
                .map((p) => (
                  <tr key={p.prosjektId ?? `uten:${p.prosjektNavn}`} className="border-t border-gray-100 first:border-t-0">
                    <td className="py-1 text-gray-700">
                      {p.prosjektNavn}
                      {p.internProsjektNummer && (
                        <span className="ml-1 font-mono text-[10px] text-gray-400">{p.internProsjektNummer}</span>
                      )}
                    </td>
                    <td className="py-1 text-right font-medium text-gray-900">{formaterTimer(p.timer)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/** Radtypene i visningsrekkefølge — samme fire som eksport-radvalget. */
const RADTYPER: DetaljRadType[] = ["timer", "maskin", "tillegg", "utlegg"];

/** Én mal-seksjon i eksport-nedtrekket (Mine / Firmaets). Rad-klikk eksporterer;
 *  «Rediger» åpner redigereren. */
/** Liten «Sist brukt»-etikett — markerer sist eksporterte mal uten å endre
 *  listerekkefølgen (en meny som stokker seg selv flytter seg under hånden). */
function SistBruktMerke({ tekst }: { tekst: string }) {
  return (
    <span className="shrink-0 rounded bg-sitedoc-primary/10 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-sitedoc-primary">
      {tekst}
    </span>
  );
}

function MalSeksjon({
  tittel,
  maler,
  onBruk,
  onRediger,
  redigerTekst,
  sistBruktId,
  sistBruktTekst,
}: {
  tittel: string;
  maler: LagretMal[];
  onBruk: (m: LagretMal) => void;
  onRediger: (m: LagretMal) => void;
  redigerTekst: string;
  sistBruktId?: string;
  sistBruktTekst: string;
}) {
  return (
    <>
      <div className="px-3 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-wide text-gray-400">
        {tittel}
      </div>
      {maler.map((m) => (
        <div key={m.id} className="flex items-center hover:bg-gray-50">
          <button
            type="button"
            onClick={() => onBruk(m)}
            className="flex flex-1 items-center gap-2 truncate px-3 py-1.5 text-left text-sm text-gray-700"
            title={medFiltype(m.name, lesConfig(m.config).format)}
          >
            <span className="truncate">
              {medFiltype(m.name, lesConfig(m.config).format)}
            </span>
            {sistBruktId === m.id && <SistBruktMerke tekst={sistBruktTekst} />}
          </button>
          <button
            type="button"
            onClick={() => onRediger(m)}
            className="px-2 py-1.5 text-xs text-gray-400 hover:text-sitedoc-primary"
          >
            {redigerTekst}
          </button>
        </div>
      ))}
    </>
  );
}

/**
 * Redigereren (fase 3) — Tilpasset-modalen med lagring. Navnefelt + radvalg +
 * format, og lagringsveier avhengig av modus:
 *  - alltid: «Eksporter uten å lagre» (fase-2-oppførselen).
 *  - alltid: «Lagre som min» (+ «Lagre som firma» for firma-admin).
 *  - når en lagret mal er åpnet: «Lagre» (oppdater) + «Slett» (med in-modal
 *    bekreftelse, ikke confirm() — UI-standard).
 * Gruppering/kolonnevalg er fase 4 (ikke bygd her).
 */
function TilpassetModal({
  navn,
  setNavn,
  valgteRadTyper,
  setValgteRadTyper,
  format,
  setFormat,
  mottaker,
  setMottaker,
  gruppering,
  setGruppering,
  orientering,
  setOrientering,
  topptekstTekst,
  setTopptekstTekst,
  valgteKolonner,
  setValgteKolonner,
  oppsett,
  setOppsett,
  dagssum,
  setDagssum,
  fraTil,
  setFraTil,
  reiseVisning,
  setReiseVisning,
  ansattVisning,
  setAnsattVisning,
  visKolonneVelger,
  setVisKolonneVelger,
  redigererEksisterende,
  kanLagreFirma,
  lagrer,
  onAvbryt,
  onEksporter,
  onLagreSomNy,
  onLagreEndring,
  onSlett,
  t,
}: {
  navn: string;
  setNavn: (v: string) => void;
  valgteRadTyper: DetaljRadType[];
  setValgteRadTyper: (v: DetaljRadType[]) => void;
  format: "xlsx" | "pdf";
  setFormat: (f: "xlsx" | "pdf") => void;
  mottaker: Mottaker;
  setMottaker: (m: Mottaker) => void;
  gruppering: Gruppering;
  setGruppering: (g: Gruppering) => void;
  orientering: Orientering;
  setOrientering: (o: Orientering) => void;
  topptekstTekst: string;
  setTopptekstTekst: (v: string) => void;
  valgteKolonner: TimerKolKey[];
  setValgteKolonner: (v: TimerKolKey[]) => void;
  oppsett: FakturaOppsett;
  setOppsett: (v: FakturaOppsett) => void;
  dagssum: boolean;
  setDagssum: (v: boolean) => void;
  fraTil: boolean;
  setFraTil: (v: boolean) => void;
  reiseVisning: ReiseVisning;
  setReiseVisning: (v: ReiseVisning) => void;
  ansattVisning: "navn" | "nummer";
  setAnsattVisning: (v: "navn" | "nummer") => void;
  visKolonneVelger: boolean;
  setVisKolonneVelger: (v: boolean) => void;
  redigererEksisterende: boolean;
  kanLagreFirma: boolean;
  lagrer: boolean;
  onAvbryt: () => void;
  onEksporter: () => void;
  onLagreSomNy: (nivaa: "firma" | "personlig") => void;
  onLagreEndring: () => void;
  onSlett: () => void;
  t: (k: string) => string;
}) {
  const [bekrefterSlett, setBekrefterSlett] = useState(false);
  // Auto-orientering avledes av om beskrivelse-kolonnen er med (grovt: brukeren har
  // valgt en radtype som bærer beskrivelse). Vises som hint; det faktiske valget
  // gjøres i rendereren fra de faktiske radene.
  const beskrivelseSannsynlig =
    valgteRadTyper.includes("timer") ||
    valgteRadTyper.includes("tillegg") ||
    valgteRadTyper.includes("utlegg");
  const autoResultat = beskrivelseSannsynlig
    ? t("firma.timer.rapport.tilpasset.orienteringLiggende")
    : t("firma.timer.rapport.tilpasset.orienteringStaaende");

  function toggle(rt: DetaljRadType) {
    setValgteRadTyper(
      valgteRadTyper.includes(rt)
        ? valgteRadTyper.filter((x) => x !== rt)
        : [...valgteRadTyper, rt],
    );
  }
  const ingenValgt = valgteRadTyper.length === 0;
  const utenNavn = navn.trim().length === 0;

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/30 p-4">
      {/* Runde 58 steg 4: høyden følger vinduet (max-h-full innenfor p-4); tittel og knapper står
          fast, innholdet ruller inne i modalen. Før ble toppen kuttet på en lav skjerm. */}
      <div data-mal-modal="" className="flex max-h-full w-full max-w-md flex-col rounded-lg border border-gray-200 bg-white shadow-xl">
        <div data-mal-modal-topp="" className="shrink-0 border-b border-gray-100 px-4 py-3">
          <h2 className="text-sm font-semibold text-gray-900">
            {t("firma.timer.rapport.tilpasset.tittel")}
          </h2>
        </div>

        <div data-mal-modal-innhold="" className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">
          {/* Navn */}
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-500">
              {t("firma.timer.rapport.tilpasset.navn")}
            </label>
            <input
              type="text"
              value={navn}
              onChange={(e) => setNavn(e.target.value)}
              placeholder={t("firma.timer.rapport.tilpasset.navnPlaceholder")}
              className="w-full rounded-md border border-gray-300 px-3 py-1.5 text-sm focus:border-sitedoc-primary focus:outline-none"
            />
          </div>

          {/* Rader */}
          <div>
            <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">
              {t("firma.timer.rapport.tilpasset.rader")}
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              {RADTYPER.map((rt) => (
                <label key={rt} className="flex cursor-pointer items-center gap-2 text-sm text-gray-700">
                  <input
                    type="checkbox"
                    checked={valgteRadTyper.includes(rt)}
                    onChange={() => toggle(rt)}
                    className="h-4 w-4 rounded border-gray-300 text-sitedoc-primary"
                  />
                  {t(`timer.eksport.type${rt.charAt(0).toUpperCase()}${rt.slice(1)}`)}
                </label>
              ))}
            </div>
          </div>


          {/* Mottaker (fase 4) — regel, ikke avhuking. Ekstern fjerner status+ID strukturelt. */}
          <div>
            <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">
              {t("firma.timer.rapport.tilpasset.mottaker")}
            </div>
            <Segment
              verdi={mottaker}
              valg={[
                { v: "intern", tekst: t("firma.timer.rapport.tilpasset.mottakerIntern") },
                { v: "ekstern", tekst: t("firma.timer.rapport.tilpasset.mottakerEkstern") },
              ]}
              onVelg={setMottaker}
            />
            {mottaker === "ekstern" && (
              <p className="mt-1.5 text-xs text-gray-500">
                {t("firma.timer.rapport.tilpasset.eksternNote")}
              </p>
            )}
          </div>

          {/* B127/B128: oppsettet gjelder alle mottakere (vedtak § Rapportsiden pkt 3, ordre 2026-12-12);
              «Arbeider 1, 2 …» bare for kunden. «Dagbilag» er vedtatt, men ikke bygget. */}
          <div data-oppsett-valg="">
              <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">
                {t("firma.timer.rapport.oppsett.tittel")}
              </div>
              {/* Runde 65 (Kenneth 2026-12-13 «1. ja»): navn som sier hva du får, og en liten forhåndsvisning
                  av samme eksempeldag under hvert valg. Config-verdiene (poster/linjer/dagbilag) er uendret. */}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {FAKTURA_OPPSETT.map((o) => {
                  const bygget = FAKTURA_OPPSETT_BYGGET.includes(o);
                  const valgt = oppsett === o;
                  return (
                    <button
                      key={o}
                      type="button"
                      disabled={!bygget}
                      aria-pressed={valgt}
                      title={t(`firma.timer.rapport.oppsett.${o}Hint`)}
                      onClick={() => setOppsett(o)}
                      className={`flex min-w-0 flex-col gap-1.5 rounded-md border p-2 text-left text-sm ${
                        valgt
                          ? "border-sitedoc-primary bg-blue-50 ring-1 ring-sitedoc-primary"
                          : "border-gray-300 bg-white hover:bg-gray-50"
                      } disabled:cursor-not-allowed disabled:opacity-50`}
                    >
                      <span className="font-medium text-gray-900">
                        {t(`firma.timer.rapport.oppsett.${o}`)}
                        {!bygget && <span className="ml-1 text-xs font-normal">({t("firma.timer.rapport.oppsett.kommer")})</span>}
                      </span>
                      {o === "poster" && (
                        <span className="text-xs text-gray-500">{t("firma.timer.rapport.oppsett.posterUndertekst")}</span>
                      )}
                      <OppsettForhandsvisning oppsett={o} />
                    </button>
                  );
                })}
              </div>
              <p className="mt-1.5 text-xs text-gray-500">{t(`firma.timer.rapport.oppsett.${oppsett}Hint`)}</p>
              {mottaker === "ekstern" && (
                <label className="mt-3 flex cursor-pointer items-center gap-2 text-sm text-gray-700">
                <input
                  type="checkbox"
                  checked={ansattVisning === "nummer"}
                  onChange={(e) => setAnsattVisning(e.target.checked ? "nummer" : "navn")}
                  className="h-4 w-4 rounded border-gray-300 text-sitedoc-primary"
                />
                {t("firma.timer.rapport.oppsett.ansattSomNummer")}
                </label>
              )}
          </div>

          {/* Gruppering (fase 4) — ren presentasjon, rører aldri radsettet. */}
          <div>
            <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">
              {t("firma.timer.rapport.tilpasset.gruppering")}
            </div>
            <Segment
              verdi={gruppering}
              valg={[
                { v: "ingen", tekst: t("firma.timer.rapport.tilpasset.grupperingIngen") },
                { v: "ansatt", tekst: t("firma.timer.rapport.tilpasset.grupperingAnsatt") },
                { v: "prosjekt", tekst: t("firma.timer.rapport.tilpasset.grupperingProsjekt") },
              ]}
              onVelg={setGruppering}
            />
          </div>

          {/* Kolonner (config v3) — valgt sett + rekkefølge (drabar). Styrer skjerm,
              Excel OG PDF likt (flateparitet). Samme velger som detalj-filterraden
              (TimerKolonnePanel), redigerer samme `valgteKolonner`. */}
          <div>
            <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">
              {t("firma.timer.rapport.tilpasset.kolonner")}
            </div>
            <TimerKolonnePanel
              valgteKolonner={valgteKolonner}
              setValgteKolonner={setValgteKolonner}
              mottaker={mottaker}
              apen={visKolonneVelger}
              setApen={setVisKolonneVelger}
              t={t}
              dagssum={oppsett === "linjer" ? { paa: dagssum, sett: setDagssum } : undefined}
              fraTil={brukerFakturaPoster({ mottaker, oppsett }) ? { paa: fraTil, sett: setFraTil } : undefined}
              reise={{ valg: reiseVisning, sett: setReiseVisning }}
            />
            <p className="mt-1.5 text-xs text-gray-500">
              {t("firma.timer.rapport.tilpasset.kolonnerHjelp")}
            </p>
          </div>

          {/* Format */}
          <div>
            <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">
              {t("firma.timer.rapport.tilpasset.format")}
            </div>
            <Segment
              verdi={format}
              valg={[
                { v: "xlsx", tekst: t("firma.timer.rapport.tilpasset.formatExcel") },
                { v: "pdf", tekst: t("firma.timer.rapport.tilpasset.formatPdf") },
              ]}
              onVelg={setFormat}
            />
          </div>

          {/* Orientering + topptekst — kun relevant for PDF (dokumentet som sendes). */}
          {format === "pdf" && (
            <>
              <div>
                <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">
                  {t("firma.timer.rapport.tilpasset.orientering")}
                </div>
                <Segment
                  verdi={orientering}
                  valg={[
                    {
                      v: "auto",
                      tekst: `${t("firma.timer.rapport.tilpasset.orienteringAuto")} (${autoResultat})`,
                    },
                    { v: "staaende", tekst: t("firma.timer.rapport.tilpasset.orienteringStaaende") },
                    { v: "liggende", tekst: t("firma.timer.rapport.tilpasset.orienteringLiggende") },
                  ]}
                  onVelg={setOrientering}
                />
              </div>

              <div>
                <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-500">
                  {t("firma.timer.rapport.tilpasset.topptekst")}
                </div>
                <textarea
                  value={topptekstTekst}
                  onChange={(e) => setTopptekstTekst(e.target.value)}
                  rows={4}
                  placeholder={t("firma.timer.rapport.tilpasset.topptekstPlaceholder")}
                  className="w-full rounded-md border border-gray-300 px-3 py-1.5 text-sm focus:border-sitedoc-primary focus:outline-none"
                />
                <p className="mt-1 text-xs text-gray-500">
                  {t("firma.timer.rapport.tilpasset.topptekstHjelp")}
                </p>
              </div>
            </>
          )}

          {/* Lagre-valg (forhåndsdefinerte knapper, ikke fritekst-nivåvalg) */}
          <div>
            <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">
              {t("firma.timer.rapport.tilpasset.lagreGruppe")}
            </div>
            <div className="flex flex-wrap gap-2">
              {redigererEksisterende && (
                <KnappMedForklaring sperret={(ingenValgt || utenNavn) && !lagrer} forklaring={t("sperret.rapportOppsett")}>
                  <button
                    type="button"
                    onClick={onLagreEndring}
                    disabled={ingenValgt || utenNavn || lagrer}
                    className="rounded-md bg-sitedoc-primary px-3 py-1.5 text-sm font-medium text-white hover:bg-sitedoc-primary/90 disabled:opacity-50"
                  >
                    {t("firma.timer.rapport.tilpasset.lagre")}
                  </button>
                </KnappMedForklaring>
              )}
              <KnappMedForklaring sperret={(ingenValgt || utenNavn) && !lagrer} forklaring={t("sperret.rapportOppsett")}>
                <button
                  type="button"
                  onClick={() => onLagreSomNy("personlig")}
                  disabled={ingenValgt || utenNavn || lagrer}
                  className="rounded-md border border-sitedoc-primary px-3 py-1.5 text-sm font-medium text-sitedoc-primary hover:bg-sitedoc-primary/5 disabled:opacity-50"
                >
                  {t("firma.timer.rapport.tilpasset.lagreSomMin")}
                </button>
              </KnappMedForklaring>
              {kanLagreFirma && (
                <KnappMedForklaring sperret={(ingenValgt || utenNavn) && !lagrer} forklaring={t("sperret.rapportOppsett")}>
                  <button
                    type="button"
                    onClick={() => onLagreSomNy("firma")}
                    disabled={ingenValgt || utenNavn || lagrer}
                    className="rounded-md border border-sitedoc-primary px-3 py-1.5 text-sm font-medium text-sitedoc-primary hover:bg-sitedoc-primary/5 disabled:opacity-50"
                  >
                    {t("firma.timer.rapport.tilpasset.lagreSomFirma")}
                  </button>
                </KnappMedForklaring>
              )}
            </div>
            {/* Si HVA som mangler når lagre-knappene er avslått — knappen forklarer
                seg selv i stedet for å se ødelagt ut (Kenneth-gate 2026-09-01). */}
            {(utenNavn || ingenValgt) && (
              <p className="mt-1.5 text-xs text-gray-500">
                {utenNavn
                  ? t("firma.timer.rapport.tilpasset.lagreKreverNavn")
                  : t("firma.timer.rapport.tilpasset.lagreKreverRad")}
              </p>
            )}
          </div>
        </div>

        {/* Footer: slett (venstre) · avbryt + eksporter (høyre). Slett bekreftes
            in-modal, aldri via confirm() (UI-standard). */}
        <div data-mal-modal-knapper="" className="flex shrink-0 items-center justify-between gap-2 border-t border-gray-100 px-4 py-3">
          <div>
            {redigererEksisterende &&
              (bekrefterSlett ? (
                <div className="flex items-center gap-2">
                  <span className="text-sm text-gray-600">
                    {t("firma.timer.rapport.tilpasset.slettBekreft")}
                  </span>
                  <button
                    type="button"
                    onClick={onSlett}
                    disabled={lagrer}
                    className="rounded-md bg-red-600 px-2.5 py-1 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
                  >
                    {t("firma.timer.rapport.tilpasset.slett")}
                  </button>
                  <button
                    type="button"
                    onClick={() => setBekrefterSlett(false)}
                    className="text-sm text-gray-500 hover:text-gray-700"
                  >
                    {t("firma.timer.rapport.tilpasset.avbryt")}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setBekrefterSlett(true)}
                  className="rounded-md border border-red-200 px-3 py-1.5 text-sm text-red-600 hover:bg-red-50"
                >
                  {t("firma.timer.rapport.tilpasset.slett")}
                </button>
              ))}
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onAvbryt}
              className="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50"
            >
              {t("firma.timer.rapport.tilpasset.avbryt")}
            </button>
            <KnappMedForklaring sperret={ingenValgt} forklaring={t("sperret.velgRadtype")}>
              <button
                type="button"
                onClick={onEksporter}
                disabled={ingenValgt}
                className="rounded-md bg-sitedoc-primary px-3 py-1.5 text-sm font-medium text-white hover:bg-sitedoc-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {/* Knappen sier hva som faktisk skjer (du får en fil), ikke hva vi
                    IKKE gjør (mikrotekst-standard). Teksten følger valgt filtype. */}
                {format === "pdf"
                  ? t("firma.timer.rapport.tilpasset.lastNedPdf")
                  : t("firma.timer.rapport.tilpasset.lastNedExcel")}
              </button>
            </KnappMedForklaring>
          </div>
        </div>
      </div>
    </div>
  );
}

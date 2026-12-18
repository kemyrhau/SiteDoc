import {
  grupperPaaKort,
  visProsjektnummer,
  overlappBlokkererAttestering,
  timerTabellVerdi,
  antallUnderlinjer,
  beregnJobbMaskinBrudd,
  doegnOverArbeid,
  maskinJobbNokkel,
  erArbeidstidReise,
  erFravaerArt,
  erOvertidsnivaa,
  reiseUnderTerskel,
  type ReiseUnderTerskel,
  type TimerTabellLinje,
  type TimerTabellKolKey,
  type TimerTabellMaskin,
  type TimerTabellVare,
  type KortLinjeGruppe,
} from "@sitedoc/shared";
import type { AttUke } from "./ukelinje";
import type { MaskinRad, RadProsjekt, TilleggRad, TimerRad } from "./attestering-buckets";
import { radIKontekst } from "./attestering-buckets";
import { sedelKreverVurdering } from "./sedel-vurdering";

/**
 * Modellen bak firma-attesteringens Sedler-fane (spec prosjektkort-kortid § 12.6 d2b-1,
 * § 12.8.5). Ren funksjon: sedlene fra `hentTilAttesteringFirma` → dag (dagseddel) →
 * prosjektsedler (kort, via `grupperPaaKort`, T35) → linjer (H10: timeraden med sine
 * maskiner og varer). Ingen egen bøtting på underprosjekt eller radtype.
 *
 * Komponenten (`AttesteringTabell`) tegner modellen med `TimerRadTabell`; her ligger
 * alt som kan testes uten DOM: hva en linje viser, hva ✓ sender, sperrer, filter og
 * utvalget.
 */

export type RadIder = { timerIder: string[]; maskinIder: string[]; tilleggIder: string[] };

type Rettet = { felt: string; foer: string | number | null; avNavn: string | null; ved: Date | string };
type Beriket = {
  kortId: string | null;
  createdAt?: Date | string | null;
  byggeplassNavn?: string | null;
  underprosjekt?: { proAdmId: string | null; kortNavn: string | null; navn: string | null } | null;
  rettedeFelter?: Rettet[];
  /** K3: serverens svar — hvem attesterte, om det var den innloggede, og hvem en ventende rad går til. */
  attestertAvNavn?: string | null;
  attestertAvDeg?: boolean;
  attestertVed?: Date | string | null;
  attesteresAv?: "prosjektleder" | "lonnsansvarlig";
};
type MedProsjektnummer = {
  project?: (NonNullable<RadProsjekt> & { projectNumber?: string | null; externalProjectNumber?: string | null }) | null;
};

export type AttTimer = TimerRad & Beriket & MedProsjektnummer;
export type AttMaskin = MaskinRad & Beriket & MedProsjektnummer & { utleieEnhet?: string | null; manglerTimerad?: boolean };
export type AttTillegg = TilleggRad & Beriket & MedProsjektnummer;
export type AttVare = {
  id: string;
  navn: string | null;
  enhet: string | null;
  antall: number;
  projectId: string | null;
  sheetTimerId: string | null;
  kortId: string | null;
  attestert: boolean;
  createdAt?: Date | string | null;
};
export type AttUtlegg = {
  id: string;
  /** R6: timeraden utlegget er koblet til (dagskort). Retur 3: styrer flyttmålene. */
  sheetTimerId?: string | null;
  belop: unknown;
  expenseCategory: { navn: string } | null;
  kortId: string | null;
  projectId?: string | null;
  /** Ordre d2b-2: prosjektlista gir prosjektet; `null` = annet prosjekt uten tilgang. */
  project?: MedProsjektnummer["project"];
  /**
   * Ordre d2b-3 (d): kvitteringene, server-signert. Serveren sender dem bare på rader
   * brukeren kan attestere; ellers `[]`.
   */
  vedlegg?: AttVedlegg[];
};
export type AttVedlegg = { id: string; fileName: string; mimeType: string; fileUrl: string };

export type AttSedel = {
  id: string;
  dato: Date | string;
  totaltimer: number;
  /** Dagsnormen; null der kilden ikke har den (detaljsiden) — da står ingen «av norm»-tekst. */
  dagsnorm: number | null;
  /** H1a (B79/B86): dagens norm fra serveren (0 helg/helligdag); null/mangler = bruk `dagsnorm`. */
  dagensNorm?: number | null;
  /** H1a: hverdag | lordag | sondag | helligdag — merket «Helg»/«Helligdag». */
  dagtype?: string;
  pauseMin: number;
  tilleggHarKrav: boolean;
  redigerTillatt: boolean;
  manglerMaskinforerbevis: boolean;
  normStatus?: "server" | "cachet" | "ukjent" | null;
  konfliktVentendeSiden?: Date | string | null;
  ansatt: { id: string; name: string | null; email: string; ansattnummer: string | null; avdelingId: string | null } | null;
  prosjekt?: RadProsjekt;
  timer: AttTimer[];
  maskiner: AttMaskin[];
  tillegg: AttTillegg[];
  utlegg: AttUtlegg[];
  varer?: AttVare[];
  ukeAvvikRadIder?: string[];
  /** A4: ukas regnestykke fra serveren (ukelinja, «N t kan trekkes» på dagen). */
  uke?: AttUke | null;
  /**
   * A4 (B53 A): attestert dag vist under ukelinja på fanen «Venter», fordi uka har ukevarsel.
   * Dagen er låst som på fanen «Attestert» og har ↺.
   */
  attestertVisning?: boolean;
  /** Dagens status fra serveren (`DailySheet.status`); `returned` = hos arbeideren til retting. */
  status?: string;
  fravaerKanAttesteres?: boolean;
  /**
   * RETUR 6 punkt 3 (alternativ A): serverens rett for «Ingen»-tillegget — sedelens attestant
   * attesterer det uansett firmavalget for fravær. Reisen uten prosjekt følger `fravaerKanAttesteres` (T1).
   */
  tilleggUtenProsjektKanAttesteres?: boolean;
  /**
   * RETUR 4 R10: serverens grunn til at radene uten prosjekt står igjen for brukeren
   * («lonnsansvarlig»), null = hen kan attestere dem. Klienten regner aldri retten selv.
   */
  utenProsjektAttesteresAv?: "lonnsansvarlig" | null;
  /** D2h: kort-id-ene som får «↶ Angre del opp» (kort B fra «Del opp», regnet av serveren). */
  angreDelOppKort?: string[];
  /** § 4.21 E: kortparene etter «Del opp» (fra loggen, `delOppParFra`) — `useDelOppPar` leser dem. */
  delOppPar?: { kortIdA: string; kortIdB: string }[];
  /** Runde 22 (c1): de delte linjene (fra loggen, `deltLinjerFra`) — «Kort A [x] · Kort B y» og «Delt». */
  deltLinjer?: { radType: "vare" | "tillegg" | "maskin" | "timer"; aId: string; bId: string }[];
  /** Runde 22 (c2b): merket «Lagt til av» pr. `${radType}:${radId}` (aktivitetsposten `linje_lagt_til`). */
  lagtTil?: Record<string, { avNavn: string | null; ved: Date | string }>;
  /** w7 (B15): sedelen er attestantens egen og firmaet sier Nei — vises, men kan ikke attesteres/rettes. */
  egneTimer?: boolean;
  /** w10a (A6): dagens «Kommentar» (`DailySheet.beskrivelse`), vist i kortet som «Kommentar til dagen». */
  beskrivelse?: string | null;
};

/** Oppslag og tekster modellen trenger (komponenten sender `t()` og katalogene). */
export interface AttDeps {
  lonnsartNavn: (id: string) => string;
  aktivitetNavn: (id: string) => string;
  maskinNavn: (id: string) => string;
  tilleggNavn: (id: string) => string;
  avdelingNavn: (id: string | null) => string | null;
  /** Sedelens sperre-tekst (B10 fraværstak), eller null. */
  normtakLinje: (s: AttSedel) => string | null;
  /**
   * Ukeavvikets tekst på en merket linje (T29/T39), eller null. `linjeTimer` = timene på linja;
   * A4b: «kan trekkes» begrenses til dem.
   */
  ukeAvvikTekst: (s: AttSedel, linjeTimer: number) => string | null;
  /** w9: forklaringen på merket «Maskin over arbeid» — «Maskin 7,5 t, arbeid 4,5 t». */
  maskinOverArbeidForklaring: (maskinTimer: number, arbeidTimer: number) => string;
  /**
   * A3 (§ 4.17 del D, B55): merket «Reise under terskel» med forklaringen. Uten den får
   * reiselinja ikke merke (testene som ikke gjelder A3).
   */
  reiseUnderTerskelMerke?: (u: ReiseUnderTerskel) => AvvikMerke;
  tekst: {
    forslagSperre: string;
    maskinUtenTimerad: string;
    maskinforerbevis: string;
    /** w1 (B7): korte merker i Avvik på skjerm; forklaringen vises på hover/trykk. */
    merkeUtenTimerad: string;
    merkeUtenTimeradForklaring: string;
    merkeUtenForerbevis: string;
    /** w9 (B21 A / B23 B): jobbens maskiner har flere timer enn arbeidet. */
    merkeMaskinOverArbeid: string;
    tilleggskrav: string;
    /**
     * Ordre 2026-12-18 pkt 3 (Kenneth: «lag hover for tilleggskrav»): forklaringen på merket.
     * Merket settes når dagen har tillegg (`tilleggHarKrav` = serverens `tillegg.length > 0`);
     * forklaringen nevner tilleggene. Utelatt → merket uten hover som før.
     */
    tilleggskravForklaring?: (tillegg: string) => string;
    tilByggherre: string;
    fravaerUtenProsjekt: string;
    /** «Uten prosjekt», aldri «Fravær»: reise uten prosjekt (dagskort-modus punkt 4) og tillegg uten prosjekt (V4). Utelatt → fravær-teksten. */
    utenProsjekt?: string;
    /** Rad på et prosjekt brukeren ikke har tilgang til (R13: navnet sendes ikke). */
    annetProsjekt: string;
    reise: string;
    /** w12 (§ 4.11 C1): reiselinja uten underprosjekt i en jobb som har ett. */
    utenUnderprosjekt: string;
    statusVenter: string;
    statusAttestert: string;
    statusReturnert: string;
  };
}

export type AttKilde =
  | { type: "timer"; rad: AttTimer; maskiner: AttMaskin[]; varer: AttVare[] }
  | { type: "maskin"; rad: AttMaskin }
  | { type: "vare"; rad: AttVare }
  | { type: "tillegg"; rad: AttTillegg }
  | { type: "utlegg"; rad: AttUtlegg };

/**
 * Ett avvik slik skjermen viser det (w1, B7). Med `forklaring` tegnes et kort merke på
 * én linje, og forklaringen vises når pekeren holdes over (trykk på berøringsskjerm).
 * Uten `forklaring` står teksten som før.
 */
/**
 * Et merke med forklaring på hover. `linjer` (A4b): forklaringen vist som én opplysning pr.
 * linje uten bryting inne i linja; `forklaring` er de samme delene på én linje (tekstflater).
 */
/**
 * `heleDagen`: merket gjelder dagen, ikke bare linja (ordre 2026-12-18 pkt C, «Tilleggskrav»): det
 * står på dagsraden også når dagen har flere jobber, eller tillegget ligger i en annen jobb.
 */
export type AvvikMerke = { tekst: string; forklaring: string | null; linjer?: readonly string[]; heleDagen?: true };

export interface AttLinje {
  nokkel: string;
  sheetId: string;
  kortNokkel: string;
  linje: TimerTabellLinje;
  kilde: AttKilde;
  /** Det ✓, retur og gjenåpne sender for linja (R10): timeraden + maskinene på den. */
  radIder: RadIder;
  /** Vare- og utleggslinjer har ingen egen ✓ — de følger kortet (R10). */
  harHandling: boolean;
  ventende: boolean;
  attestert: boolean;
  /** Grunnen til at datoen er sperret (B10/V19, R11), eller null. */
  sperre: string | null;
  projectId: string | null;
  /** Felt → verdien før retting (T57: «var 5,00» i cella). */
  rettet: Record<string, string | number | null>;
  /** Avvikene som merker på skjermen (w1). `linje.avvik` bærer hele teksten (filter, ukeoversikt). */
  avvikMerker: AvvikMerke[];
}

export interface AttKort {
  nokkel: string;
  sheetId: string;
  /** Kortets prosjekt (K2: ett prosjekt pr. kort); null = fravær uten prosjekt. */
  projectId: string | null;
  /** Firmaets interne nummer (kolonnen «Internt prosjektnr»). */
  prosjektnummer: string;
  /** RETUR 2: byggherrens eksterne nummer og SiteDoc-nummeret (valgfrie kolonner, av som standard). */
  eksterntProsjektnr: string;
  sitedocNr: string;
  prosjekt: string;
  underprosjekt: string | null;
  /**
   * F4 (Kenneth 2026-12-18: «Ved attestering trenger vi tydelig varsel»): underprosjektet for
   * merket i attesteringslista — `id` skiller underprosjektene, `kode` står i merket
   * (kortnavn, ellers ProAdm-id), `navn` i hoveren. Null når jobben ikke har underprosjekt.
   */
  underprosjektMerke: UnderprosjektMerke | null;
  byggeplass: string | null;
  /**
   * Kortet har bare reiserader: reise alene i et kort (w12, § 4.11 C7) eller den gamle blokken
   * «Reise» for reise uten kort-id (C9). Jobbraden sier «Reise», og kortet har ikke
   * underprosjektvalget i hodet.
   */
  reise: boolean;
  linjer: AttLinje[];
}

export interface AttDag {
  sedel: AttSedel;
  dato: string;
  ansatt: string;
  ansattnr: string | null;
  sperre: string | null;
  kort: AttKort[];
}

const tall = (v: unknown): number | null => (v === null || v === undefined || v === "" ? null : Number(v));

export function isoDato(d: Date | string): string {
  if (typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d)) return d;
  return new Date(d).toISOString().slice(0, 10);
}

/**
 * Datoen slik attesteringens skjerm viser den (w1, tillegget til B7): «17.11.». Året står
 * i årsvelgeren ved ukevalget. Spenner tabellen over flere år (prosjektets attestering har
 * ikke ukevalg), står året med — «17.11.2026» — så to datoer aldri ser like ut.
 * Eksporten har egen formatering og beholder året (`timer-rapport-eksport.ts`).
 */
export function visDato(iso: string, medAar: boolean): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  return medAar ? `${m[3]}.${m[2]}.${m[1]}` : `${m[3]}.${m[2]}.`;
}

/** Har tabellen dager fra mer enn ett kalenderår? Da må året stå i datoen. */
export function spennerFlereAar(dager: readonly { dato: string }[]): boolean {
  return new Set(dager.map((d) => d.dato.slice(0, 4))).size > 1;
}

/** F4: ett underprosjekt slik merket viser det. */
export interface UnderprosjektMerke {
  id: string;
  kode: string;
  navn: string | null;
}

/** F4: merket for en rad med underprosjekt — koden (ProAdm-id, ellers kortnavn); `navn` er kortnavnet til hoveren. */
export function underprosjektMerkeFra(rad: Partial<Beriket> & { externalCostObjectId?: string | null }): UnderprosjektMerke | null {
  const id = rad.externalCostObjectId;
  const u = rad.underprosjekt;
  if (!id || !u) return null;
  // Skissen (Kenneth 2026-12-18): merket viser koden (ProAdm-id, «AGT-U1»); uten den kortnavnet.
  const kode = u.proAdmId?.trim() || u.kortNavn?.trim() || u.navn?.trim();
  if (!kode) return null;
  const navn = u.kortNavn?.trim() || u.navn?.trim() || null;
  return { id, kode, navn: navn && navn !== kode ? navn : null };
}

/** F4: ett underprosjekt i uka (eller dagen) med datoene det er ført på. */
export interface UnderprosjektIUka extends UnderprosjektMerke {
  datoer: string[];
}

/**
 * F4: de ulike underprosjektene i dagene, i rekkefølgen de først står (dato, så jobb). Samme
 * underprosjekt flere dager er ett innslag med alle datoene. Ett innslag → merket; to eller
 * flere → nedtrekksmenyen «Underprosjekter (N)» (Kenneth 2026-12-18).
 */
export function underprosjekterIDager(dager: readonly { dato: string; kort: readonly { underprosjektMerke: UnderprosjektMerke | null }[] }[]): UnderprosjektIUka[] {
  const ut = new Map<string, UnderprosjektIUka>();
  for (const d of [...dager].sort((a, b) => a.dato.localeCompare(b.dato))) {
    for (const k of d.kort) {
      const m = k.underprosjektMerke;
      if (!m) continue;
      const funnet = ut.get(m.id);
      if (!funnet) ut.set(m.id, { ...m, datoer: [d.dato] });
      else if (!funnet.datoer.includes(d.dato)) funnet.datoer.push(d.dato);
    }
  }
  return [...ut.values()];
}

function underprosjektTekst(rad: Partial<Beriket> & { externalCostObjectId?: string | null }, tilByggherre: string): string | null {
  const u = rad.underprosjekt;
  if (!u) return null;
  const navn = [u.proAdmId, u.kortNavn ?? u.navn].filter(Boolean).join(" · ");
  // «Til byggherre» (STOPP a): synlig tekst i cella, ikke bare et merke i kortet.
  return navn ? `${navn} · ${tilByggherre}` : tilByggherre;
}

function maskinTilLinje(m: AttMaskin, deps: AttDeps): TimerTabellMaskin {
  return {
    id: m.id,
    navn: deps.maskinNavn(m.vehicleId),
    fraTid: m.fraTid,
    tilTid: m.tilTid,
    timer: tall(m.timer),
    mengde: tall(m.mengde),
    enhet: m.enhet,
    utenTimerad: m.manglerTimerad === true,
  };
}

function vareTilLinje(v: AttVare): TimerTabellVare {
  return { id: v.id, navn: v.navn, enhet: v.enhet, mengde: v.antall };
}

function linjeStatus(attestertStatus: string | null | undefined, deps: AttDeps): string {
  if (attestertStatus === "attestert") return deps.tekst.statusAttestert;
  if (attestertStatus === "returnert") return deps.tekst.statusReturnert;
  return deps.tekst.statusVenter;
}

function rettetMap(r: Partial<Beriket> | undefined): Record<string, string | number | null> {
  const ut: Record<string, string | number | null> = {};
  for (const f of r?.rettedeFelter ?? []) if (!(f.felt in ut)) ut[f.felt] = f.foer;
  return ut;
}

/**
 * w9 (B21 A, B23 B, S2): merket «Maskin over arbeid» pr. jobb (`maskinJobbNokkel`).
 * Førermaskinene (sum) over jobbens arbeid = gammelt brudd; hver døgn-maskin for seg
 * over arbeidet = varsel. Samme delte regel som serveren. Bare jobber med ventende
 * rader får merket — det stopper ikke ✓. Eldre rader uten jobb vurderes i bøtta
 * (prosjekt + underprosjekt, med pause) og merkes på samlekortet.
 */
export function maskinOverArbeidMerker(s: AttSedel, deps: AttDeps): Map<string, AvvikMerke> {
  const timer = s.timer.map((r) => ({
    kortId: r.kortId,
    projectId: r.projectId,
    externalCostObjectId: r.externalCostObjectId ?? null,
    timer: tall(r.timer) ?? 0,
    erReise: r.erReise === true,
  }));
  const maskin = s.maskiner.map((m) => ({
    kortId: m.kortId,
    projectId: m.projectId,
    externalCostObjectId: m.externalCostObjectId ?? null,
    timer: tall(m.timer) ?? 0,
    utleieEnhet: m.utleieEnhet ?? null,
  }));
  const ventende = new Set(
    [...s.timer, ...s.maskiner]
      .filter((r) => r.attestertStatus === "pending")
      .map((r) => maskinJobbNokkel({ kortId: r.kortId, projectId: r.projectId, externalCostObjectId: r.externalCostObjectId ?? null })),
  );
  const forklaringer = new Map<string, string[]>();
  const legg = (nokkel: string, maskinTimer: number, arbeidTimer: number) => {
    if (!ventende.has(nokkel)) return;
    const liste = forklaringer.get(nokkel) ?? [];
    liste.push(deps.maskinOverArbeidForklaring(maskinTimer, arbeidTimer));
    forklaringer.set(nokkel, liste);
  };
  for (const b of beregnJobbMaskinBrudd(timer, maskin, s.pauseMin)) legg(b.nokkel, b.maskinSum, b.arbeidSum);
  for (const d of doegnOverArbeid(timer, maskin, s.pauseMin)) legg(d.nokkel, d.maskinTimer, d.arbeidSum);
  return new Map(
    [...forklaringer].map(([nokkel, liste]) => [nokkel, { tekst: deps.tekst.merkeMaskinOverArbeid, forklaring: liste.join(" · ") }]),
  );
}

/**
 * B118 leveranse 2 (S2 B, to trinn): dagen står «Klar for lønn» — sendt, og alle linjer med
 * handling er attestert (ingen ventende eller returnert). Lønnsansvarlig attesterer dagen.
 */
export function erKlarForLonn(dag: AttDag): boolean {
  if (dag.sedel.status !== "sent") return false;
  const linjer = dag.kort.flatMap((k) => k.linjer).filter((l) => l.harHandling);
  return linjer.length > 0 && linjer.every((l) => l.attestert);
}

/** Bygg dag → kort → linjer for sedlene (sortert på dato, så ansatt). */
export function byggAttesteringModell(sedler: readonly AttSedel[], deps: AttDeps): AttDag[] {
  const sortert = [...sedler].sort(
    (a, b) =>
      isoDato(a.dato).localeCompare(isoDato(b.dato)) ||
      (a.ansatt?.name ?? "").localeCompare(b.ansatt?.name ?? "", "nb"),
  );
  return sortert.map((s) => byggDag(s, deps));
}

function byggDag(s: AttSedel, deps: AttDeps): AttDag {
  const dato = isoDato(s.dato);
  const ansatt = s.ansatt?.name ?? s.ansatt?.email ?? "";
  const ansattnr = s.ansatt?.ansattnummer ?? null;
  const avdeling = deps.avdelingNavn(s.ansatt?.avdelingId ?? null);
  const forslag = overlappBlokkererAttestering(s.konfliktVentendeSiden ?? null) ? deps.tekst.forslagSperre : null;
  const normtak = deps.normtakLinje(s);
  const sperre = [normtak, forslag].filter(Boolean).join(" · ") || null;
  const ukeIder = new Set(s.ukeAvvikRadIder ?? []);
  const maskinOverArbeid = maskinOverArbeidMerker(s, deps);

  const gruppering = grupperPaaKort<AttTimer, AttMaskin, AttVare, AttTillegg, AttUtlegg>({
    timer: s.timer,
    maskiner: s.maskiner,
    varer: s.varer ?? [],
    tillegg: s.tillegg,
    utlegg: s.utlegg,
  });

  // `prosjekt`: objektet = navn og nummer; `null` med projectId = annet prosjekt uten
  // tilgang (prosjektlista, R13); `undefined` = ikke oppgitt (vare).
  const felles = (projectId: string | null | undefined, prosjekt: MedProsjektnummer["project"], beriket: Partial<Beriket> & { externalCostObjectId?: string | null; erReise?: boolean | null }) => ({
    dato,
    ansatt,
    ansattnr,
    // RETUR 2 (Kenneth 2026-12-10: «kan vi gjøre det valgfritt å vise prosjektnummer, eksternt/internt sd-»):
    // tre valgfrie kolonner, av som standard, lagret pr. bruker i `tabelloppsett`.
    prosjektnummer: visProsjektnummer(prosjekt ?? null) || null,
    eksterntProsjektnr: prosjekt?.externalProjectNumber?.trim() || null,
    sitedocNr: prosjekt?.projectNumber?.trim() || null,
    prosjekt:
      prosjekt?.name ??
      (projectId === null
        ? beriket.erReise && deps.tekst.utenProsjekt
          ? deps.tekst.utenProsjekt
          : deps.tekst.fravaerUtenProsjekt
        : projectId && prosjekt === null ? deps.tekst.annetProsjekt : ""),
    avdeling,
    byggeplass: beriket.byggeplassNavn ?? null,
    underprosjekt: beriket.externalCostObjectId ? underprosjektTekst(beriket, deps.tekst.tilByggherre) : null,
    kort: null,
  });

  const lagLinje = (g: KortLinjeGruppe<AttTimer, AttMaskin, AttVare, AttTillegg, AttUtlegg>, kortNokkel: string, i: number): AttLinje => {
    const avvik: string[] = [];
    const avvikMerker: AvvikMerke[] = [];
    // Hele teksten i `avvik`; merket (kort tekst + forklaring) i `avvikMerker`.
    const leggTilAvvik = (tekst: string, merke?: AvvikMerke) => {
      avvik.push(tekst);
      avvikMerker.push(merke ?? { tekst, forklaring: null });
    };
    const utenTimerad = () =>
      leggTilAvvik(deps.tekst.maskinUtenTimerad, { tekst: deps.tekst.merkeUtenTimerad, forklaring: deps.tekst.merkeUtenTimeradForklaring });
    const utenForerbevis = () =>
      leggTilAvvik(deps.tekst.maskinforerbevis, { tekst: deps.tekst.merkeUtenForerbevis, forklaring: deps.tekst.maskinforerbevis });
    const nokkel = `${s.id}:${g.type}:${g.rad.id}`;
    const base = { nokkel, sheetId: s.id, kortNokkel, sperre, avvikMerker };
    // w9: «Maskin over arbeid» på jobbens linjer med maskin; jobbraden samler merkene.
    const overArbeid = (rad: { kortId: string | null; projectId: string | null; externalCostObjectId?: string | null }) => {
      const merke = maskinOverArbeid.get(maskinJobbNokkel({ ...rad, externalCostObjectId: rad.externalCostObjectId ?? null }));
      if (merke) leggTilAvvik(`${merke.tekst} (${merke.forklaring ?? ""})`, merke);
    };
    if (g.type === "timer" || g.type === "reise") {
      // w12 (§ 4.11 C1): reiselinja er en timelinje uten maskiner og varer (K6).
      const r = g.rad;
      const gMaskiner = g.type === "timer" ? g.maskiner : [];
      const gVarer = g.type === "timer" ? g.varer : [];
      const maskiner = gMaskiner.map((m) => maskinTilLinje(m, deps));
      if (sperre) leggTilAvvik(sperre);
      if (ukeIder.has(r.id)) {
        const ukeTekst = deps.ukeAvvikTekst(s, tall(r.timer) ?? 0);
        if (ukeTekst) leggTilAvvik(ukeTekst);
      }
      if (maskiner.some((m) => m.utenTimerad)) utenTimerad();
      if (maskiner.length > 0 && s.manglerMaskinforerbevis) utenForerbevis();
      if (maskiner.length > 0) overArbeid(r);
      // A3 (B55): reise under terskelen, ført som reisetid — attestanten vurderer føringen.
      const underTerskel = reiseUnderTerskel(r);
      if (underTerskel && deps.reiseUnderTerskelMerke) {
        const merke = deps.reiseUnderTerskelMerke(underTerskel);
        leggTilAvvik(merke.tekst, merke);
      }
      const ventende = r.attestertStatus === "pending";
      return {
        ...base,
        kilde: { type: "timer", rad: r, maskiner: gMaskiner, varer: gVarer },
        radIder: { timerIder: [r.id], maskinIder: gMaskiner.map((m) => m.id), tilleggIder: [] },
        harHandling: true,
        ventende,
        attestert: r.attestertStatus === "attestert",
        projectId: r.projectId,
        rettet: { ...rettetMap(r), ...Object.fromEntries(gMaskiner.flatMap((m) => Object.entries(rettetMap(m)).map(([f, v]) => [`maskin.${m.id}.${f}`, v]))) },
        linje: {
          id: r.id,
          type: "timer",
          ...felles(r.projectId, r.project, r),
          betegnelse: deps.lonnsartNavn(r.lonnsartId),
          aktivitet: deps.aktivitetNavn(r.aktivitetId),
          fraTid: r.fraTid,
          tilTid: r.tilTid,
          timer: tall(r.timer),
          pauseMin: r.pauseMin ?? null,
          maskiner,
          varer: gVarer.map(vareTilLinje),
          antall: null,
          belop: null,
          lonnsartType: null,
          satsEnhet: null,
          erReise: r.erReise ?? null,
          beskrivelse: r.beskrivelse,
          status: linjeStatus(r.attestertStatus, deps),
          avvik,
        },
      };
    }
    if (g.type === "maskin") {
      const m = g.rad;
      const ml = maskinTilLinje(m, deps);
      if (sperre) leggTilAvvik(sperre);
      if (ml.utenTimerad) utenTimerad();
      if (s.manglerMaskinforerbevis) utenForerbevis();
      overArbeid(m);
      return {
        ...base,
        kilde: { type: "maskin", rad: m },
        radIder: { timerIder: [], maskinIder: [m.id], tilleggIder: [] },
        harHandling: true,
        ventende: m.attestertStatus === "pending",
        attestert: m.attestertStatus === "attestert",
        projectId: m.projectId,
        rettet: Object.fromEntries(Object.entries(rettetMap(m)).map(([f, v]) => [`maskin.${m.id}.${f}`, v])),
        linje: tomLinje(m.id, "maskin", { ...felles(m.projectId, m.project, m), fraTid: m.fraTid, tilTid: m.tilTid, maskiner: [ml], status: linjeStatus(m.attestertStatus, deps), avvik }),
      };
    }
    if (g.type === "tillegg") {
      const r = g.rad;
      if (sperre) leggTilAvvik(sperre);
      if (s.tilleggHarKrav) {
        const navn = [...new Set(s.tillegg.map((x) => deps.tilleggNavn(x.tilleggId)))].join(", ");
        const forklaring = deps.tekst.tilleggskravForklaring?.(navn) ?? null;
        leggTilAvvik(deps.tekst.tilleggskrav, { tekst: deps.tekst.tilleggskrav, forklaring, heleDagen: true });
      }
      return {
        ...base,
        kilde: { type: "tillegg", rad: r },
        radIder: { timerIder: [], maskinIder: [], tilleggIder: [r.id] },
        harHandling: true,
        ventende: r.attestertStatus === "pending",
        attestert: r.attestertStatus === "attestert",
        projectId: r.projectId,
        rettet: rettetMap(r),
        linje: tomLinje(r.id, "tillegg", {
          ...felles(r.projectId, r.project, r),
          ...(r.projectId === null ? { prosjekt: deps.tekst.utenProsjekt ?? deps.tekst.fravaerUtenProsjekt } : {}),
          betegnelse: deps.tilleggNavn(r.tilleggId),
          antall: tall(r.antall),
          beskrivelse: r.kommentar,
          status: linjeStatus(r.attestertStatus, deps),
          avvik,
        }),
      };
    }
    if (g.type === "vare") {
      const v = g.rad;
      return {
        ...base,
        kilde: { type: "vare", rad: v },
        radIder: { timerIder: [], maskinIder: [], tilleggIder: [] },
        harHandling: false,
        ventende: !v.attestert,
        attestert: v.attestert,
        projectId: v.projectId,
        rettet: {},
        linje: tomLinje(v.id, "vare", { ...felles(v.projectId, undefined, {}), varer: [vareTilLinje(v)], status: v.attestert ? deps.tekst.statusAttestert : deps.tekst.statusVenter, avvik }),
      };
    }
    const u = g.rad;
    void i;
    return {
      ...base,
      kilde: { type: "utlegg", rad: u },
      radIder: { timerIder: [], maskinIder: [], tilleggIder: [] },
      harHandling: false,
      ventende: false,
      attestert: false,
      projectId: u.projectId ?? null,
      rettet: {},
      linje: tomLinje(u.id, "utlegg", {
        ...felles(u.projectId, u.project, {}),
        // RETUR 6 punkt 2: et utlegg uten prosjekt står alltid på en reise uten prosjekt (R9) —
        // «Uten prosjekt», aldri «Fravær».
        ...(u.projectId === null ? { prosjekt: deps.tekst.utenProsjekt ?? deps.tekst.fravaerUtenProsjekt } : {}),
        betegnelse: u.expenseCategory?.navn ?? "",
        belop: tall(u.belop),
        status: "",
        avvik,
      }),
    };
  };

  const kort: AttKort[] = [];
  // F4: merket hentes fra første timer- eller maskinrad i kortet som har underprosjekt.
  const merkeFor = (linjer: readonly AttLinje[]): UnderprosjektMerke | null => {
    for (const l of linjer) {
      if (l.kilde.type !== "timer" && l.kilde.type !== "maskin") continue;
      const m = underprosjektMerkeFra(l.kilde.rad);
      if (m) return m;
    }
    return null;
  };
  const erReiselinje = (l: AttLinje) => l.kilde.type === "timer" && l.kilde.rad.erReise === true;
  const leggTilKort = (nokkel: string, linjer: AttLinje[]) => {
    if (linjer.length === 0) return;
    const forste = linjer[0]!.linje;
    // F31 (w15c): et kort er reise når det har reise og ikke arbeid (timer eller maskin) —
    // tillegg og utlegg i reisekortet gjør det ikke til en jobb uten timer.
    const reise =
      linjer.some(erReiselinje) &&
      !linjer.some((l) => (l.kilde.type === "timer" && l.kilde.rad.erReise !== true) || l.kilde.type === "maskin");
    // C1 (B34 B): reise uten underprosjekt i en jobb med underprosjekt står som «Uten».
    if (!reise && forste.underprosjekt) {
      for (const l of linjer) if (erReiselinje(l) && !l.linje.underprosjekt) l.linje = { ...l.linje, underprosjekt: deps.tekst.utenUnderprosjekt };
    }
    kort.push({
      nokkel,
      sheetId: s.id,
      projectId: linjer[0]!.projectId,
      prosjektnummer: forste.prosjektnummer ?? "",
      eksterntProsjektnr: forste.eksterntProsjektnr ?? "",
      sitedocNr: forste.sitedocNr ?? "",
      prosjekt: forste.prosjekt,
      underprosjekt: forste.underprosjekt,
      underprosjektMerke: forste.underprosjekt ? merkeFor(linjer) : null,
      byggeplass: forste.byggeplass,
      reise,
      linjer,
    });
  };

  // Reise uten kort-id (skal ikke finnes etter w12-utfyllingen) står i egen blokk først, som
  // før — den skjules aldri (§ 4.11 C9). Reise med kort-id står sist i jobbens kort (C1).
  // RETUR 6 punkt 3 (alternativ A): reise uten prosjekt, utlegget på den (R9) og «Ingen»-tillegg står
  // samlet i gruppen «Uten prosjekt» — aldri under fraværet, og utlegget følger reisen.
  const reiseUtenProsjekt = gruppering.reise.filter((r) => (r.projectId ?? null) === null);
  const reiseMedProsjekt = gruppering.reise.filter((r) => (r.projectId ?? null) !== null);
  // RETUR 7 V1: serveren (`sikreKortId`) kan gi et «Ingen»-tillegg fraværets kort-id. Poster uten
  // prosjekt (tillegg, utlegg, reise) tas ut av kortet også når de HAR kort-id.
  const posterUtenProsjekt = [
    ...gruppering.kort.flatMap((k) => k.linjer.filter(erPostUtenProsjekt)),
    ...gruppering.utenKort.filter(erPostUtenProsjekt),
  ];
  const utenKort = gruppering.utenKort.filter((g) => !erPostUtenProsjekt(g));
  if (reiseMedProsjekt.length > 0) {
    const nokkel = `${s.id}:reise`;
    leggTilKort(nokkel, reiseMedProsjekt.map((r, i) => lagLinje({ type: "reise", rad: r }, nokkel, i)));
  }
  if (reiseUtenProsjekt.length + posterUtenProsjekt.length > 0) {
    const nokkel = `${s.id}:utenProsjekt`;
    const grupper = [...reiseUtenProsjekt.map((r) => ({ type: "reise" as const, rad: r })), ...posterUtenProsjekt];
    leggTilKort(nokkel, grupper.map((g, i) => lagLinje(g, nokkel, i)));
  }
  for (const k of gruppering.kort) {
    const nokkel = `${s.id}:${k.kortId}`;
    const linjer = k.linjer.filter((g) => !erPostUtenProsjekt(g));
    if (linjer.length > 0) leggTilKort(nokkel, linjer.map((g, i) => lagLinje(g, nokkel, i)));
  }
  if (utenKort.length > 0) {
    const nokkel = `${s.id}:utenKort`;
    leggTilKort(nokkel, utenKort.map((g, i) => lagLinje(g, nokkel, i)));
  }

  return { sedel: s, dato, ansatt, ansattnr, sperre, kort };
}

function tomLinje(id: string, type: TimerTabellLinje["type"], over: Partial<TimerTabellLinje> & Pick<TimerTabellLinje, "dato" | "ansatt" | "prosjekt" | "status" | "avvik">): TimerTabellLinje {
  return {
    id,
    type,
    ansattnr: null,
    prosjektnummer: null,
    eksterntProsjektnr: null,
    sitedocNr: null,
    avdeling: null,
    byggeplass: null,
    underprosjekt: null,
    kort: null,
    betegnelse: "",
    aktivitet: null,
    fraTid: null,
    tilTid: null,
    timer: null,
    pauseMin: null,
    maskiner: [],
    varer: [],
    antall: null,
    belop: null,
    lonnsartType: null,
    satsEnhet: null,
    erReise: null,
    beskrivelse: null,
    ...over,
  };
}

/* ------------------------------------------------------------------ */
/*  Summer                                                              */
/* ------------------------------------------------------------------ */

/**
 * O15 pkt 5 (vedtak § Dagsvisningen pkt 5, R10): kortet har bare reise — reisetid eller reise
 * ført som arbeidstid (vedtak Reisevinduet pkt 16: en reise forblir reise) — og ingen maskin.
 * Tillegg og utlegg gjør det ikke til en jobb (F31). Brukes bare til tellingen «2 jobber · 1 reise»
 * og hoveren (pkt 7); `kort.reise`, `jobbTimer` og C1 er urørt.
 */
export function erBareReiseKort(kort: Pick<AttKort, "linjer">): boolean {
  const timer = kort.linjer.flatMap((l) => (l.kilde.type === "timer" ? [l.kilde] : []));
  return (
    timer.length > 0 &&
    timer.every((k) => k.rad.erReise === true || erArbeidstidReise(k.rad)) &&
    !kort.linjer.some((l) => l.kilde.type === "maskin" || (l.kilde.type === "timer" && l.kilde.maskiner.length > 0))
  );
}

/**
 * Summene for et utvalg linjer. `timer` er alle timer (dagsraden, gruppen); `reise` er
 * reiselinjenes del av dem — jobbraden viser `timer − reise` og «reise X t» i grått (§ 4.11 C4).
 */
export function sumLinjer(linjer: readonly AttLinje[]): { timer: number; maskintimer: number; reise: number } {
  let timer = 0;
  let maskintimer = 0;
  let reise = 0;
  for (const l of linjer) {
    if (l.linje.type === "timer") {
      timer += l.linje.timer ?? 0;
      if (l.linje.erReise) reise += l.linje.timer ?? 0;
    }
    for (const m of l.linje.maskiner) maskintimer += m.timer ?? 0;
  }
  return { timer, maskintimer, reise };
}

/* ------------------------------------------------------------------ */
/*  Oversiktsraden (A1, plan § 4.17 del B): normmerket, lønnsartmerkene  */
/*  og varselet på linja                                                */
/* ------------------------------------------------------------------ */

/** Lønnsarten slik oversiktsraden trenger den (katalogen `timer.lonnsart.list`). */
export type LonnsartInfo = { navn?: string | null; type?: string | null; overtidsnivaa?: number | null };
export type LonnsartOppslag = (id: string) => LonnsartInfo | undefined;

/**
 * Varselet en linje bærer (A1, punkt 3 og 8): overtid og fravær er gule — på lønnsartmerket i
 * oversiktsraden og på linja. Null = vanlig linje, ingen farge.
 */
export type LinjeVarsel = "overtid" | "fravaer" | "reise";

const round2 = (n: number) => Math.round(n * 100) / 100;

export function linjeVarsel(l: AttLinje, lonnsart: LonnsartOppslag): LinjeVarsel | null {
  if (l.kilde.type !== "timer") return null;
  const r = l.kilde.rad;
  // A3 (B55): reise under terskelen ført som reisetid er gul; annen reise er ikke det.
  if (r.erReise === true) return reiseUnderTerskel(r) ? "reise" : null;
  const art = lonnsart(r.lonnsartId);
  if (erFravaerArt(art ? { type: art.type ?? null } : null)) return "fravaer";
  if (erOvertidsnivaa(art?.overtidsnivaa)) return "overtid";
  return null;
}

/**
 * Dagens timer slik normmerket måler dem (A1, punkt 1 og 2; § 8.22): arbeid uten reise, fravær
 * som fyller normen, og reisen for seg. `avvik` = arbeid + fravær − dagsnorm (null uten norm).
 * Reise ført som arbeidstid er arbeid (vedtak reisevinduet punkt 20). Samme oppdeling som
 * serverens fraværstak (`vurderFravaerNormtak`): reise teller ikke, fravær er lønnsart av typen fravær.
 */
export interface DagensTimer {
  arbeid: number;
  overtid: number;
  fravaer: number;
  reise: number;
  /** Alt som er ført: arbeid + fravær + reise. */
  sum: number;
  norm: number | null;
  avvik: number | null;
}

/** H1a: normen normmerket måles mot — dagens norm når serveren har den, ellers dagsnormen. */
export function normForMerke(s: { dagsnorm: number | null; dagensNorm?: number | null }): number | null {
  return s.dagensNorm != null ? s.dagensNorm : s.dagsnorm;
}

/** H1a: «Helg» eller «Helligdag» for dagen; null på en hverdag (eller uten dagtype). */
export function dagtypeMerkeNokkel(dagtype: string | undefined): "helg" | "helligdag" | null {
  if (dagtype === "lordag" || dagtype === "sondag") return "helg";
  if (dagtype === "helligdag") return "helligdag";
  return null;
}

export function dagensTimer(
  rader: readonly { timer: unknown; erReise?: boolean | null; lonnsartId: string }[],
  norm: number | null,
  lonnsart: LonnsartOppslag,
): DagensTimer {
  let arbeid = 0;
  let overtid = 0;
  let fravaer = 0;
  let reise = 0;
  for (const r of rader) {
    const t = tall(r.timer) ?? 0;
    const art = lonnsart(r.lonnsartId);
    if (r.erReise === true) reise += t;
    else if (erFravaerArt(art ? { type: art.type ?? null } : null)) fravaer += t;
    else {
      arbeid += t;
      if (erOvertidsnivaa(art?.overtidsnivaa)) overtid += t;
    }
  }
  arbeid = round2(arbeid);
  fravaer = round2(fravaer);
  reise = round2(reise);
  return {
    arbeid,
    overtid: round2(overtid),
    fravaer,
    reise,
    sum: round2(arbeid + fravaer + reise),
    norm,
    avvik: norm == null ? null : round2(arbeid + fravaer - norm),
  };
}

/** Ett lønnsartmerke på oversiktsraden: «Overtid 50 % 2,5», med linjene bak tallet. */
export interface LonnsartMerke {
  nokkel: string;
  navn: string;
  timer: number;
  varsel: LinjeVarsel | null;
  linjer: { fraTid: string | null; tilTid: string | null; timer: number }[];
}

/**
 * Lønnsartmerkene for et utvalg linjer (A1, punkt 6): ett merke pr. lønnsart med timene,
 * reisen for seg. Bare timelinjer; tillegg og utlegg står på linjene som før. Rekkefølgen
 * følger klokkeslettet.
 */
export function lonnsartMerker(linjer: readonly AttLinje[], lonnsart: LonnsartOppslag): LonnsartMerke[] {
  const timer = linjer
    .filter((l) => l.kilde.type === "timer")
    .sort((a, b) => (a.linje.fraTid ?? "").localeCompare(b.linje.fraTid ?? ""));
  const ut = new Map<string, LonnsartMerke>();
  for (const l of timer) {
    if (l.kilde.type !== "timer") continue;
    const r = l.kilde.rad;
    const nokkel = `${r.lonnsartId}:${r.erReise === true ? "reise" : ""}`;
    let m = ut.get(nokkel);
    if (!m) {
      m = { nokkel, navn: l.linje.betegnelse, timer: 0, varsel: null, linjer: [] };
      ut.set(nokkel, m);
    }
    const t = l.linje.timer ?? 0;
    m.timer = round2(m.timer + t);
    m.varsel = m.varsel ?? linjeVarsel(l, lonnsart);
    m.linjer.push({ fraTid: l.linje.fraTid, tilTid: l.linje.tilTid, timer: t });
  }
  return [...ut.values()];
}

/* ------------------------------------------------------------------ */
/*  Navnefeltet i dagsrad og jobbrad (O13, vedtak § Dagsvisningen pkt 2) */
/* ------------------------------------------------------------------ */

/**
 * Kolonnene navnefeltet legger seg over (B14c B): de er tomme i dagsraden og jobbraden.
 * A1 (§ 4.17): Betegnelse og Fra–til bærer lønnsartmerkene (`LONNSART_KOLONNER`) og er ikke lenger
 * en del av navnefeltet. A2: Prosjekt-kolonnen er navnefeltets hjem i standardoppsettet; Pr.nr. og
 * Underprosjekt, valgt i «Velg parameter», står i feltet når de står ved siden av.
 */
// RETUR 2 (Kenneth 2026-12-10: «kan vi gjøre det valgfritt å vise prosjektnummer, eksternt/internt sd-»): de tre
// nummerkolonnene er ikke lenger i feltet — en bruker som slår dem på, skal se nummeret i jobbraden.
export const NAVNEFELT_KOLONNER: readonly TimerTabellKolKey[] = ["prosjekt", "underprosjekt"];

/** A1: lønnsartmerkene i oversiktsraden står i Betegnelse og over Fra–til når den står rett etter. */
export const LONNSART_KOLONNER: readonly TimerTabellKolKey[] = ["betegnelse", "fraTil"];

/**
 * Feltet med lønnsartmerkene (A1): fra Betegnelse og over de av `LONNSART_KOLONNER` som står
 * rett etter. Null når Betegnelse er skjult.
 */
export function lonnsartPlass(kolonner: readonly TimerTabellKolKey[]): { fra: TimerTabellKolKey; antall: number } | null {
  const start = kolonner.indexOf("betegnelse");
  if (start === -1) return null;
  let slutt = start;
  while (slutt + 1 < kolonner.length && LONNSART_KOLONNER.includes(kolonner[slutt + 1]!)) slutt++;
  return { fra: "betegnelse", antall: slutt - start + 1 };
}

/**
 * Hvor prosjektnavnet står i dagsraden og jobbraden, for brukerens kolonneoppsett (R2):
 *  - `spenn`: over de synlige av `NAVNEFELT_KOLONNER` (Prosjekt, Pr.nr., Underprosjekt) som står
 *    sammenhengende fra den første synlige av dem;
 *  - `kolonne`: ingen av dem synlige → første synlige tekstkolonne etter Ansatt, utenom
 *    lønnsartfeltet (`lonnsartPlass`);
 *  - `ansatt`: finnes ingen → i Ansatt-cella under navnet.
 * `tomme`: cellene som står tomme i dagsraden og jobbraden — feltets kolonner utenfor feltet
 * (brukeren har flyttet en annen kolonne mellom), og Byggeplass, som hoveren på navnet bærer.
 * `utenfor` (avvikskolonnen) er aldri i feltet og aldri tom.
 */
export type NavnefeltPlass =
  | { type: "spenn"; fra: TimerTabellKolKey; antall: number; tomme: ReadonlySet<TimerTabellKolKey> }
  | { type: "kolonne"; kolonne: TimerTabellKolKey; tomme: ReadonlySet<TimerTabellKolKey> }
  | { type: "ansatt"; tomme: ReadonlySet<TimerTabellKolKey> };

// RETUR 2: nummerkolonnene bærer nummeret, aldri navnet.
const IKKE_NAVNEKOLONNE: ReadonlySet<TimerTabellKolKey> = new Set<TimerTabellKolKey>(["dato", "ansatt", "ansattnr", "avvik", "prosjektnummer", "eksterntProsjektnr", "sitedocNr"]);

export function navnefeltPlass(
  kolonner: readonly TimerTabellKolKey[],
  erTall: (k: TimerTabellKolKey) => boolean,
  utenfor?: TimerTabellKolKey,
): NavnefeltPlass {
  // `utenfor`: kolonnen som bærer avviket når Avvik er skjult (Betegnelse). Den står utenfor
  // feltet med avviket sitt, og feltet slutter foran den (gate O13 trinn 2, vilkår 1).
  const feltKol = new Set(NAVNEFELT_KOLONNER.filter((k) => k !== utenfor));
  const tomme = new Set<TimerTabellKolKey>(["byggeplass"]);
  const start = kolonner.findIndex((k) => feltKol.has(k));
  if (start !== -1) {
    let slutt = start;
    while (slutt + 1 < kolonner.length && feltKol.has(kolonner[slutt + 1]!)) slutt++;
    for (let i = 0; i < kolonner.length; i++) if (feltKol.has(kolonner[i]!) && (i < start || i > slutt)) tomme.add(kolonner[i]!);
    return { type: "spenn", fra: kolonner[start]!, antall: slutt - start + 1, tomme };
  }
  const etterAnsatt = kolonner.indexOf("ansatt");
  // Gate A1–A3 vilkår 1: kolonnene lønnsartfeltet ligger over, er opptatt — spennet tegnes
  // først, så navnet ville ikke stått der.
  const lp = lonnsartPlass(kolonner);
  const lStart = lp ? kolonner.indexOf(lp.fra) : -1;
  const iLonnsartFelt = (i: number) => lp != null && i >= lStart && i < lStart + lp.antall;
  const kolonne = kolonner.find((k, i) => i > etterAnsatt && !erTall(k) && !IKKE_NAVNEKOLONNE.has(k) && k !== utenfor && !iLonnsartFelt(i));
  if (kolonne) {
    tomme.delete(kolonne);
    return { type: "kolonne", kolonne, tomme };
  }
  return { type: "ansatt", tomme };
}

/**
 * Linjas lønnsartnavn over de tomme cellene foran Betegnelse (B14c B): Betegnelse spenner
 * bakover over kolonnene i navnefeltet som står tomme på linja (`skjul`, verdien står i raden
 * over), så navnet ikke kuttes. Står en av dem med verdi (annet underprosjekt), stopper spennet der.
 */
export function linjeSpenn(
  plass: NavnefeltPlass,
  kolonner: readonly TimerTabellKolKey[],
  skjul: readonly TimerTabellKolKey[],
): { fra: TimerTabellKolKey; til: TimerTabellKolKey } | undefined {
  if (plass.type !== "spenn") return undefined;
  const fraI = kolonner.indexOf(plass.fra);
  const b = kolonner.indexOf("betegnelse");
  // A1: Betegnelse står rett etter navnefeltet (ikke lenger inni det).
  if (b === -1 || b < fraI || b > fraI + plass.antall) return undefined;
  let fra = b;
  while (fra - 1 >= fraI && skjul.includes(kolonner[fra - 1]!)) fra--;
  return fra < b ? { fra: kolonner[fra]!, til: "betegnelse" } : undefined;
}

/* ------------------------------------------------------------------ */
/*  Filter (R8, T42)                                                    */
/* ------------------------------------------------------------------ */

/** Filteret på Avvik-kolonnen: «krever vurdering» (dagens knapp) og «har avvik». */
export const AVVIK_FILTER = { kreverVurdering: "kreverVurdering", harAvvik: "harAvvik" } as const;

/** Kolonner med avkrysningsfilter (verdiene som finnes i utvalget). */
export const FILTER_KOLONNER: readonly TimerTabellKolKey[] = [
  "dato", "ansatt", "ansattnr", "prosjektnummer", "eksterntProsjektnr", "sitedocNr", "prosjekt", "avdeling", "byggeplass", "underprosjekt",
  "type", "betegnelse", "aktivitet", "maskin", "enhet", "vare", "vareenhet", "status",
];

/** Alle verdier en linje har i kolonnen (alle underlinjer, T41). */
export function linjeVerdier(k: TimerTabellKolKey, l: TimerTabellLinje): string[] {
  const ut: string[] = [];
  const n = antallUnderlinjer(l);
  for (let u = 0; u < n; u++) {
    const v = timerTabellVerdi(k, l, u);
    if (v !== null && v !== "") ut.push(String(v));
  }
  return ut;
}

/** Verdiene som finnes i utvalget, sortert. */
export function filterAlternativer(dager: readonly AttDag[], k: TimerTabellKolKey): string[] {
  const sett = new Set<string>();
  for (const d of dager) for (const kort of d.kort) for (const l of kort.linjer) for (const v of linjeVerdier(k, l.linje)) sett.add(v);
  return [...sett].sort((a, b) => a.localeCompare(b, "nb", { numeric: true }));
}

export interface AttFilter {
  verdier: Record<string, string>;
  beskrivelseSok: string;
}

function linjeTreffer(l: AttLinje, sedel: AttSedel, f: AttFilter): boolean {
  for (const [k, verdi] of Object.entries(f.verdier)) {
    if (!verdi) continue;
    const valgt = new Set(verdi.split(","));
    if (k === "avvik") {
      const ok =
        (valgt.has(AVVIK_FILTER.kreverVurdering) &&
          // Uten kjent dagsnorm vurderes ikke «over normen»: predikatet krever dagsnorm > 0,
          // så 0 = ukjent. (d2b-2 sendte uendelig, som ga «ført ≠ norm» på alt — rettet i d2b-3.)
          sedelKreverVurdering({ ...sedel, dagsnorm: sedel.dagsnorm ?? 0 })) ||
        (valgt.has(AVVIK_FILTER.harAvvik) && l.linje.avvik.length > 0);
      if (!ok) return false;
      continue;
    }
    // En linje treffer når én av underlinjene treffer (T41).
    if (!linjeVerdier(k as TimerTabellKolKey, l.linje).some((v) => valgt.has(v))) return false;
  }
  const sok = f.beskrivelseSok.trim().toLowerCase();
  if (sok && !(l.linje.beskrivelse ?? "").toLowerCase().includes(sok)) return false;
  return true;
}

/** Filtrer: kortene består, men bare med linjene som treffer; kort og dager uten treff faller bort. */
export function filtrerModell(dager: readonly AttDag[], f: AttFilter): AttDag[] {
  const ut: AttDag[] = [];
  for (const d of dager) {
    const kort = d.kort
      .map((k) => ({ ...k, linjer: k.linjer.filter((l) => linjeTreffer(l, d.sedel, f)) }))
      .filter((k) => k.linjer.length > 0);
    if (kort.length > 0) ut.push({ ...d, kort });
  }
  return ut;
}

/* ------------------------------------------------------------------ */
/*  Handlinger (R10, R11, T30, T43)                                     */
/* ------------------------------------------------------------------ */

export function slaaSammen(linjer: readonly AttLinje[]): RadIder {
  const ut: RadIder = { timerIder: [], maskinIder: [], tilleggIder: [] };
  for (const l of linjer) {
    ut.timerIder.push(...l.radIder.timerIder);
    ut.maskinIder.push(...l.radIder.maskinIder);
    ut.tilleggIder.push(...l.radIder.tilleggIder);
  }
  return ut;
}

/**
 * RETUR 6 punkt 3 (orkestrator 2026-11-30, alternativ A): posten hører til gruppen «Uten prosjekt» —
 * «Ingen»-tillegg, utlegg på reise uten prosjekt (R9) og reisen selv. Fravær uten prosjekt gjør det ikke.
 */
export function erPostUtenProsjekt(k: { type: string; rad: unknown }): boolean {
  const rad = (k.rad ?? {}) as { projectId?: string | null; erReise?: boolean | null };
  if ((rad.projectId ?? null) !== null) return false;
  if (k.type === "tillegg" || k.type === "utlegg") return true;
  return (k.type === "timer" || k.type === "reise") && rad.erReise === true;
}

export const antallRader = (r: RadIder) => r.timerIder.length + r.maskinIder.length + r.tilleggIder.length;

/**
 * Kan linja velges i denne konteksten (F1, `radIKontekst`)? Firma-admin har ingen kontekst; prosjektlederen har sine prosjekter (w10b).
 * w7 (B15): aldri på attestantens egen sedel (`egneTimer`) — knappene skjules, linja tones ned og
 * «Attester utvalget» hopper over den. Serveren håndhever det samme (`krevIkkeEgenSedel`).
 */
export function linjeIKontekst(l: AttLinje, sedel: AttSedel, prosjektKontekst?: ReadonlySet<string>): boolean {
  if (sedel.egneTimer) return false;
  const rett = l.kilde.type === "tillegg" && l.projectId === null ? sedel.tilleggUtenProsjektKanAttesteres : sedel.fravaerKanAttesteres;
  return radIKontekst(l.projectId, prosjektKontekst, rett);
}

/**
 * K3 (Kenneth 2026-11-30, alternativ B): jobbens status, ett ikon pr. jobb. Bare linjer med
 * handling teller (utlegg og varer arver jobbens status). Rekkefølge: venter på meg (✓ og ↩ som
 * før) → sendes videre (en ventende linje som ikke er min; serveren sier til hvem) → ikke attestert
 * (ventende uten kjent mottaker, eller returnert) → attestert av deg / av andre. Klienten regner
 * ikke retten: «min» er `linjeIKontekst`, som leser serverens flagg.
 */
export type JobbStatusType = "venterPaaMeg" | "sendesVidere" | "ikkeAttestert" | "attestertAvDeg" | "attestertAvAndre";
export type EnJobbStatus =
  | { type: "venterPaaMeg" }
  | { type: "sendesVidere"; attesteresAv: "prosjektleder" | "lonnsansvarlig"; prosjekt: string | null }
  | { type: "ikkeAttestert"; returnert: boolean }
  | { type: "attestertAvDeg"; ved: Date | string | null }
  | { type: "attestertAvAndre"; navn: string | null; ved: Date | string | null };
/**
 * RETUR 8 punkt 2 (runde 18): en blandet jobb (linjene har ulik status, f.eks. tillegg attestert
 * og reise som venter på lønnsansvarlig) lister delene i hover/trykk-teksten. Ikonet er jobbens.
 */
export type JobbStatusDel = { betegnelse: string; erReise: boolean; linjeType: string; status: EnJobbStatus };
export type JobbStatus = EnJobbStatus & { deler?: JobbStatusDel[] };

type MedAttestant = { attestertAvNavn?: string | null; attestertAvDeg?: boolean; attestertVed?: Date | string | null; attesteresAv?: "prosjektleder" | "lonnsansvarlig"; attestertStatus?: string | null };
const attestantAv = (l: AttLinje): MedAttestant => (l.kilde.type === "timer" || l.kilde.type === "maskin" || l.kilde.type === "tillegg" ? (l.kilde.rad as MedAttestant) : {});
const sistVed = (ved: readonly (Date | string | null | undefined)[]): Date | string | null =>
  ved.reduce<Date | string | null>((a, v) => (v && (!a || new Date(v).getTime() > new Date(a).getTime()) ? v : a), null);

export function jobbStatus(
  kort: Pick<AttKort, "linjer" | "prosjekt">,
  sedel: AttSedel,
  prosjektKontekst?: ReadonlySet<string>,
): JobbStatus | null {
  const handling = kort.linjer.filter((l) => l.harHandling);
  if (handling.length === 0) return null;
  const status = statusForLinjer(handling, kort.prosjekt, sedel, prosjektKontekst);
  if (handling.length < 2) return status;
  const deler: JobbStatusDel[] = handling.map((l) => ({
    betegnelse: l.linje.betegnelse,
    erReise: l.linje.erReise === true,
    linjeType: l.linje.type,
    status: statusForLinjer([l], kort.prosjekt, sedel, prosjektKontekst),
  }));
  // Blandet = noe er attestert og noe ikke, eller ventende deler går til ulike mottakere. Attestert
  // av deg og av andre er samme gruppe (K3-nit: ikonet nevner da den andre, som før).
  const nokkel = (d: EnJobbStatus) =>
    d.type === "attestertAvDeg" || d.type === "attestertAvAndre" ? "attestert" : `${d.type}|${"attesteresAv" in d ? d.attesteresAv : ""}`;
  return new Set(deler.map((d) => nokkel(d.status))).size > 1 ? { ...status, deler } : status;
}

function statusForLinjer(
  handling: readonly AttLinje[],
  prosjekt: string,
  sedel: AttSedel,
  prosjektKontekst?: ReadonlySet<string>,
): EnJobbStatus {
  const kort = { prosjekt };
  const ventende = handling.filter((l) => l.ventende);
  if (ventende.some((l) => linjeIKontekst(l, sedel, prosjektKontekst))) return { type: "venterPaaMeg" };
  if (ventende.length > 0) {
    // RETUR K3 V1: radens mottaker fra serveren (`kanAttestereFravaer`-regelen), aldri den
    // seerspesifikke R10-grunnen. Uten prosjekt nevnes ikke kortets navn («Uten prosjekt»).
    const forste = ventende.find((l) => attestantAv(l).attesteresAv != null);
    const mottaker = forste ? attestantAv(forste).attesteresAv : undefined;
    return mottaker && forste
      ? { type: "sendesVidere", attesteresAv: mottaker, prosjekt: forste.projectId === null ? null : kort.prosjekt }
      : { type: "ikkeAttestert", returnert: false };
  }
  if (!handling.every((l) => l.attestert)) {
    return { type: "ikkeAttestert", returnert: handling.some((l) => attestantAv(l).attestertStatus === "returnert") };
  }
  const felt = handling.map(attestantAv);
  const ved = sistVed(felt.map((f) => f.attestertVed));
  if (felt.every((f) => f.attestertAvDeg === true)) return { type: "attestertAvDeg", ved };
  const annen = felt.find((f) => f.attestertAvDeg !== true);
  return { type: "attestertAvAndre", navn: annen?.attestertAvNavn ?? null, ved: sistVed(felt.filter((f) => f.attestertAvDeg !== true).map((f) => f.attestertVed)) };
}

/**
 * Utvalget: ventende linjer med handling, uten sperre (R11). Sperrede linjer sendes
 * aldri — serveren avviser hele kallet (HM30); antallet som ble stående, meldes.
 */
export function byggUtvalg(
  linjer: readonly AttLinje[],
  sedelFor: (sheetId: string) => AttSedel | undefined,
  prosjektKontekst?: ReadonlySet<string>,
): { radIder: RadIder; antallLinjer: number; stoende: number } {
  const kandidater = linjer.filter((l) => {
    const s = sedelFor(l.sheetId);
    return l.harHandling && l.ventende && !!s && linjeIKontekst(l, s, prosjektKontekst);
  });
  const sendes = kandidater.filter((l) => !l.sperre);
  return { radIder: slaaSammen(sendes), antallLinjer: sendes.length, stoende: kandidater.length - sendes.length };
}

/* ------------------------------------------------------------------ */
/*  Grupperinger (R12, d2b-2): dag · prosjekt · ansatt                   */
/* ------------------------------------------------------------------ */

export type Gruppering = "dag" | "prosjekt" | "ansatt";

export interface AttGruppe {
  nokkel: string;
  tittel: string;
  dager: AttDag[];
}

const UTEN_PROSJEKT = "uten-prosjekt";

/**
 * Samme modell, annen gruppering. «Etter prosjekt» grupperer på **radens** prosjekt
 * (HM12/T28): et kort deles om radene står på flere prosjekter, så hver gruppe har bare
 * sitt prosjekts rader. «Etter ansatt» samler den ansattes dager. «dag» = ingen gruppe.
 */
export function grupperModell(dager: readonly AttDag[], gruppering: Gruppering): AttGruppe[] | null {
  if (gruppering === "dag") return null;
  const grupper = new Map<string, { tittel: string; dager: Map<string, AttDag> }>();
  const iGruppe = (nokkel: string, tittel: string) => {
    let g = grupper.get(nokkel);
    if (!g) {
      g = { tittel, dager: new Map() };
      grupper.set(nokkel, g);
    }
    return g;
  };

  for (const d of dager) {
    if (gruppering === "ansatt") {
      const id = d.sedel.ansatt?.id ?? d.ansatt;
      const tittel = d.ansattnr ? `${d.ansatt} (${d.ansattnr})` : d.ansatt;
      iGruppe(id, tittel).dager.set(d.sedel.id, d);
      continue;
    }
    for (const k of d.kort) {
      // K2: ett prosjekt pr. kort — delingen slår bare til om et kort likevel har flere.
      const pidAv = (l: AttLinje) => l.projectId ?? UTEN_PROSJEKT;
      const pider = [...new Set(k.linjer.map(pidAv))];
      for (const pid of pider) {
        const linjer = k.linjer.filter((l) => pidAv(l) === pid);
        const forste = linjer[0]!.linje;
        // RETUR 2 (Kenneth 2026-12-10: «det holder med prosjektnavnet»): overskriften er bare prosjektnavnet.
        const tittel = forste.prosjekt;
        const g = iGruppe(pid, tittel);
        const delKort: AttKort = {
          ...k,
          nokkel: pider.length > 1 ? `${k.nokkel}:${pid}` : k.nokkel,
          projectId: pid === UTEN_PROSJEKT ? null : pid,
          prosjektnummer: forste.prosjektnummer ?? "",
          eksterntProsjektnr: forste.eksterntProsjektnr ?? "",
          sitedocNr: forste.sitedocNr ?? "",
          prosjekt: forste.prosjekt,
          linjer,
        };
        const dag = g.dager.get(d.sedel.id);
        g.dager.set(d.sedel.id, dag ? { ...dag, kort: [...dag.kort, delKort] } : { ...d, kort: [delKort] });
      }
    }
  }

  return [...grupper.entries()]
    .map(([nokkel, g]) => ({ nokkel, tittel: g.tittel, dager: [...g.dager.values()] }))
    .sort(
      (a, b) =>
        Number(a.nokkel === UTEN_PROSJEKT) - Number(b.nokkel === UTEN_PROSJEKT) ||
        a.tittel.localeCompare(b.tittel, "nb", { numeric: true }),
    );
}

/* ------------------------------------------------------------------ */
/*  Ukeoversikten (R12, R18, T45)                                      */
/* ------------------------------------------------------------------ */

export interface UkeRad {
  nokkel: string;
  navn: string;
  /** Ansatt-id når raden er én ansatt (norm og hover-dagskort). */
  ansattId: string | null;
  /** Timer pr. dato (ISO) = summen av tabellens timerlinjer den dagen (T45). */
  perDag: Record<string, number>;
  sum: number;
  /** Dagene raden bygger på, pr. dato — hover-dagskortet. */
  dagerPrDato: Record<string, AttDag[]>;
  under: UkeRad[];
}

type Bidrag = { nokkel: string; navn: string; ansattId: string | null; dato: string; timer: number; dag: AttDag };

function samle(bidrag: readonly Bidrag[]): UkeRad[] {
  const rader = new Map<string, UkeRad>();
  for (const b of bidrag) {
    let r = rader.get(b.nokkel);
    if (!r) {
      r = { nokkel: b.nokkel, navn: b.navn, ansattId: b.ansattId, perDag: {}, sum: 0, dagerPrDato: {}, under: [] };
      rader.set(b.nokkel, r);
    }
    r.perDag[b.dato] = (r.perDag[b.dato] ?? 0) + b.timer;
    r.sum += b.timer;
    const liste = r.dagerPrDato[b.dato] ?? [];
    if (!liste.includes(b.dag)) liste.push(b.dag);
    r.dagerPrDato[b.dato] = liste;
  }
  return [...rader.values()].sort((a, b) => a.navn.localeCompare(b.navn, "nb", { numeric: true }));
}

/**
 * Ukeoversiktens rader fra tabellens linjer: timene føres på **radens** prosjekt (HM12)
 * og er summen av tabellens timerlinjer for samme dag (T45). Akse «ansatt» har prosjektene
 * under hver ansatt; akse «prosjekt» har de ansatte under hvert prosjekt.
 */
export function byggUkeoversikt(dager: readonly AttDag[], akse: "ansatt" | "prosjekt"): UkeRad[] {
  const bidrag: (Bidrag & { under: Omit<Bidrag, "dag"> })[] = [];
  for (const d of dager) {
    const ansattId = d.sedel.ansatt?.id ?? d.ansatt;
    for (const k of d.kort) {
      for (const l of k.linjer) {
        if (l.linje.type !== "timer") continue;
        const timer = l.linje.timer ?? 0;
        const pid = l.projectId ?? UTEN_PROSJEKT;
        // RETUR 2 (Kenneth 2026-12-10: «det holder med prosjektnavnet»): ukeoversikten viser bare prosjektnavnet.
        const pNavn = l.linje.prosjekt;
        const ansatt = { nokkel: ansattId, navn: d.ansatt, ansattId };
        const prosjekt = { nokkel: pid, navn: pNavn, ansattId: null };
        const [topp, under] = akse === "ansatt" ? [ansatt, prosjekt] : [prosjekt, ansatt];
        bidrag.push({ ...topp, dato: d.dato, timer, dag: d, under: { ...under, dato: d.dato, timer } });
      }
    }
  }
  const topp = samle(bidrag);
  for (const r of topp) {
    r.under = samle(bidrag.filter((b) => b.nokkel === r.nokkel).map((b) => ({ ...b.under, dag: b.dag })));
  }
  return topp;
}

/* ------------------------------------------------------------------ */
/*  D2b — flytt en linje til et annet kort                              */
/* ------------------------------------------------------------------ */

/** Kortets kort-id, eller null for reiseblokken og «uten kort» (de er ingen jobb å flytte til). */
export function kortIdAv(kort: Pick<AttKort, "nokkel" | "sheetId">): string | null {
  const id = kort.nokkel.slice(kort.sheetId.length + 1);
  return id === "" || id === "reise" || id === "utenKort" || id === "utenProsjekt" ? null : id;
}

/** `harTimerad`: kortet har arbeid (retur 3 runde 6 — koblet tillegg og utlegg flyttes bare dit). */
export type FlyttMaal = { kortId: string; nokkel: string; navn: string; harTimerad: boolean };

const minutt = (hhmm: string | null | undefined): number | null => {
  if (!hhmm || !/^\d{2}:\d{2}$/.test(hhmm)) return null;
  const [t, m] = hhmm.split(":").map(Number);
  return (t ?? 0) * 60 + (m ?? 0);
};
const klokke = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

/**
 * Ett kort som kandidat for flytting — felles form for attesteringen og prosjektkortet (Kenneth
 * 2026-11-30: «denne burde utvikles som mal og gjenbrukes. Slik at vi bare lager en versjon»).
 */
export type FlyttKandidat = {
  kortId: string | null;
  nokkel: string;
  sheetId: string;
  projectId: string | null;
  /** Alle linjene i kortet venter (attestert eller ikke ventende linje → ikke et mål). */
  alleVenter: boolean;
  harTimerad: boolean;
  /** «underprosjekt · fra–til». */
  navn: string;
};

/**
 * D2b: kortene en linje i `kilde` kan flyttes til — andre kort på samme dagsseddel og samme
 * prosjekt, med ekte kort-id, der alle linjene venter. Det samme sjekker serveren
 * (`flyttLinjeTilKort`); lista styrer bare hvilken knapp som vises. Står kilden i et par
 * (`partnerKortId`), er bare partneren et mål — også når prosjektbytte har gitt kort B et annet
 * prosjekt (runde 23 funn 4, Kenneth 01.12: paret beholdes som par; linja føres på hvert korts
 * prosjekt). Brukes av attesteringen (`flyttMaal`) og prosjektkortet (`page.tsx`).
 */
export function velgFlyttMaal(kilde: Pick<FlyttKandidat, "kortId" | "nokkel" | "sheetId" | "projectId">, kandidater: readonly FlyttKandidat[], partnerKortId: string | null = null): FlyttMaal[] {
  if (kilde.projectId === null || kilde.kortId === null) return [];
  return kandidater.flatMap((k) =>
    k.nokkel === kilde.nokkel || k.sheetId !== kilde.sheetId || k.kortId === null || !k.alleVenter ||
    (partnerKortId !== null ? k.kortId !== partnerKortId : k.projectId !== kilde.projectId)
      ? []
      : [{ kortId: k.kortId, nokkel: k.nokkel, navn: k.navn, harTimerad: k.harTimerad }],
  );
}

/** «underprosjekt · fra–til» for et kort, fra arbeidslinjenes klokkeslett. */
export function flyttMaalNavn(under: string | null | undefined, utenTekst: string, fraer: readonly (string | null | undefined)[], tiler: readonly (string | null | undefined)[]): string {
  const fra = fraer.map(minutt).filter((x): x is number => x !== null);
  const til = tiler.map(minutt).filter((x): x is number => x !== null);
  const tid = fra.length > 0 && til.length > 0 ? `${klokke(Math.min(...fra))}–${klokke(Math.max(...til))}` : null;
  return [under || utenTekst, tid].filter(Boolean).join(" · ");
}

/** D2b i attesteringen (skissen `d2ab-losning.png`): `velgFlyttMaal` over dagens kort. */
export function flyttMaal(kort: AttKort, dagensKort: readonly AttKort[], utenTekst: string, partnerKortId: string | null = null): FlyttMaal[] {
  return velgFlyttMaal(
    { kortId: kortIdAv(kort), nokkel: kort.nokkel, sheetId: kort.sheetId, projectId: kort.projectId },
    dagensKort.map((k) => {
      const arbeid = k.linjer.filter(
        (l) => l.kilde.type === "timer" && l.kilde.rad.erReise !== true && !l.kilde.rad.arbeidReiseRetning,
      );
      return {
        kortId: kortIdAv(k),
        nokkel: k.nokkel,
        sheetId: k.sheetId,
        projectId: k.projectId,
        alleVenter: k.linjer.every((l) => !l.harHandling || l.ventende),
        harTimerad: arbeid.length > 0,
        navn: flyttMaalNavn(k.underprosjekt?.split(" · ")[0]?.trim(), utenTekst, arbeid.map((l) => l.linje.fraTid), arbeid.map((l) => l.linje.tilTid)),
      };
    }),
    partnerKortId,
  );
}

/**
 * RETUR 4 R10 (Kenneth 2026-11-29: «Ja, alle tre»): ventende linjer uten prosjekt som står igjen fordi
 * serveren sier at lønnsansvarlig attesterer dem (`utenProsjektAttesteresAv`). Bare linjer utenfor
 * konteksten — har brukeren retten, er listen tom.
 */
export function linjerForLonnsansvarlig(
  linjer: readonly AttLinje[],
  sedelFor: (sheetId: string) => AttSedel | undefined,
  prosjektKontekst?: ReadonlySet<string>,
): AttLinje[] {
  return linjer.filter((l) => {
    const s = sedelFor(l.sheetId);
    return (
      !!s &&
      s.utenProsjektAttesteresAv === "lonnsansvarlig" &&
      // RETUR 5 V2: bare timerlinjer (fravær, reise). Tillegg uten prosjekt attesteres av
      // sedelens attestant (w1 V4); utlegg følger kortet.
      l.kilde.type === "timer" &&
      l.projectId === null &&
      l.harHandling &&
      l.ventende &&
      !linjeIKontekst(l, s, prosjektKontekst)
    );
  });
}

// ============================================================================
//  Attesteringslista (Kenneth 2026-12-06 B125 «en rad pr dag … mulig å åpne opp dagen»;
//  17.12 «Vi må også attestere en uke av gangen pr ansatt»): én lukket rad pr. ansatt (uka),
//  én lukket rad pr. dag, og hover på hver del av dagsraden. Rene funksjoner; komponenten tegner.
// ============================================================================

/** En rad under den åpnede ansatte: dagen med føring, eller en arbeidsdag uten føring. */
export type UkelisteRad = { type: "dag"; dato: string; dag: AttDag } | { type: "ingenForing"; dato: string };

/**
 * Dagene til én ansatt i uka, sortert på dato. Arbeidsdagene serveren sier mangler
 * (`uke.manglerDager`) og som ikke har en dag i lista, står som «Ingen føring».
 */
export function ukelisteRader(dager: readonly AttDag[], uke: AttUke | null | undefined): UkelisteRad[] {
  const ut: UkelisteRad[] = dager.map((dag) => ({ type: "dag" as const, dato: dag.dato, dag }));
  const har = new Set(dager.map((d) => d.dato));
  for (const iso of uke?.manglerDager ?? []) if (!har.has(iso)) ut.push({ type: "ingenForing", dato: iso });
  return ut.sort((a, b) => a.dato.localeCompare(b.dato));
}

/**
 * «Attester uke (N dager)»: dagene i uka som kan attesteres (samme regel som avkrysningen,
 * `kanVelges`). Dager uten føring, attesterte og låste dager er ikke med.
 */
export function ukeValgbare(rader: readonly UkelisteRad[], kanVelges: (dag: AttDag) => boolean): string[] {
  return rader.flatMap((r) => (r.type === "dag" && kanVelges(r.dag) ? [r.dag.sedel.id] : []));
}

/** Ukeradens attesteringsstatus: attesterte dager av dagene med seddel i uka. */
export interface UkeAttestStatus {
  attestert: number;
  dager: number;
}

/**
 * Ukestatus (Kenneth 2026-12-18 «der vises ikke ukeraden at uken /deler av uken er godkjent»):
 * dagene med seddel i uka — de som står i lista (`dager`, aldri «Ingen føring») og ansattens
 * attesterte dager fra fanen «Attestert» (`attesterteUtenfor`, sedel-id-er; svar A: de teller selv
 * om de ikke står som rader). En dag er attestert når hele dagen er det (`status === "accepted"`);
 * delvis attestert dag er fortsatt `sent` og teller ikke.
 */
export function ukeAttestStatus(dager: readonly AttDag[], attesterteUtenfor: readonly string[]): UkeAttestStatus {
  const alle = new Set(dager.map((d) => d.sedel.id));
  const attestert = new Set(dager.filter((d) => dagAttestert(d.sedel)).map((d) => d.sedel.id));
  for (const id of attesterteUtenfor) {
    alle.add(id);
    attestert.add(id);
  }
  return { attestert: attestert.size, dager: alle.size };
}

/** Hele dagen er attestert (serverens `DailySheet.status`). */
export function dagAttestert(s: Pick<AttSedel, "status">): boolean {
  return s.status === "accepted";
}

/** Dagens fra–til på dagsraden: første «fra» og siste «til» blant linjene med klokkeslett. */
export function dagFraTil(linjer: readonly AttLinje[]): string | null {
  const min = (hhmm: string) => {
    const [h, m] = hhmm.split(":").map(Number);
    return (h ?? 0) * 60 + (m ?? 0);
  };
  let fra: string | null = null;
  let til: string | null = null;
  let tilMin = -1;
  for (const l of linjer) {
    const f = l.linje.fraTid;
    const t = l.linje.tilTid;
    if (!f || !t) continue;
    if (fra === null || min(f) < min(fra)) fra = f;
    // En linje over midnatt (til før fra) slutter neste døgn: den regnes etter alle andre.
    const slutt = min(t) < min(f) ? min(t) + 1440 : min(t);
    if (slutt > tilMin) {
      tilMin = slutt;
      til = t;
    }
  }
  return fra && til ? `${fra}–${til}` : null;
}

/** Tallformatene hoveren trenger (komponenten sender dem med språket). */
export interface DagHoverTall {
  timer: (n: number) => string;
  mengde: (n: number) => string;
  belop: (n: number) => string;
}

/** Hover på Maskin-cella: maskinene med timer, så varene med mengde — hver én gang. */
export function dagMaskinHover(linjer: readonly AttLinje[], tall: DagHoverTall): string[] {
  const maskiner = new Map<string, { navn: string; timer: number }>();
  const varer = new Map<string, { navn: string; enhet: string | null; mengde: number | null }>();
  for (const l of linjer) {
    for (const m of l.linje.maskiner) {
      const navn = m.navn ?? "";
      const g = maskiner.get(navn) ?? { navn, timer: 0 };
      g.timer += m.timer ?? 0;
      maskiner.set(navn, g);
    }
    for (const v of l.linje.varer) {
      const navn = v.navn ?? "";
      const nokkel = `${navn}|${v.enhet ?? ""}`;
      const g = varer.get(nokkel) ?? { navn, enhet: v.enhet, mengde: null };
      if (v.mengde != null) g.mengde = (g.mengde ?? 0) + v.mengde;
      varer.set(nokkel, g);
    }
  }
  return [
    ...[...maskiner.values()].filter((m) => m.navn).map((m) => (m.timer > 0 ? `${m.navn} · ${tall.timer(m.timer)}` : m.navn)),
    ...[...varer.values()].filter((v) => v.navn).map((v) =>
      v.mengde != null ? `${v.navn} · ${[tall.mengde(v.mengde), v.enhet].filter(Boolean).join(" ")}` : v.navn,
    ),
  ];
}

/** Hover på Timer- og Overtid-cella: lønnsartene med timer, tilleggene og utleggene. */
export function dagTimerHover(linjer: readonly AttLinje[], tall: DagHoverTall): string[] {
  const lonnsarter = new Map<string, number>();
  const tillegg = new Map<string, number>();
  const utlegg = new Map<string, number>();
  const leggTil = (m: Map<string, number>, k: string, n: number) => {
    if (k) m.set(k, (m.get(k) ?? 0) + n);
  };
  for (const l of linjer) {
    const k = l.linje.betegnelse;
    if (l.kilde.type === "timer") leggTil(lonnsarter, k, l.linje.timer ?? 0);
    else if (l.kilde.type === "tillegg") leggTil(tillegg, k, l.linje.antall ?? 1);
    else if (l.kilde.type === "utlegg") leggTil(utlegg, k, l.linje.belop ?? 0);
  }
  return [
    ...[...lonnsarter].map(([navn, t]) => `${navn} · ${tall.timer(t)}`),
    ...[...tillegg].map(([navn, n]) => (n !== 1 ? `${navn} · ${tall.mengde(n)}` : navn)),
    ...[...utlegg].map(([navn, b]) => `${navn} · ${tall.belop(b)}`),
  ];
}

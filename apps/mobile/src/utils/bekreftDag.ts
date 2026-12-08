import { eq } from "drizzle-orm";
import { arbeidsdagLocal } from "../db/schema";
import {
  samleDagsforslagInput,
  type LokalDb,
  type DagsforslagInputDag,
} from "../services/dagsforslagInput";
import {
  beregnDagsforslag,
  avgjorSluttDagHandling,
  skalMarkereAvsluttet,
  type BeregnDagsforslagInput,
  type Dagsforslag,
  type DagsforslagRetting,
  type SluttDagHandling,
  type AnvendDagsforslagResultat,
} from "./dagsforslag";
import { anvendDagsforslag, harLonnUtlegg, type LonnUtlegg } from "./dagsforslagAnvend";
import { nesteLokaleMidnatt } from "./dagsegment";
import { lokalIsoDato } from "./dato";
import type { MaskinJobbBrudd } from "@sitedoc/shared";
import {
  maskinBruddForTillegg,
  maskinerForDato,
  maskinerOverRaden,
  tilleggRader,
  tilleggUtenRad,
  vaktGrunnlag,
  type TilleggPerRad,
} from "./bekreftDagTillegg";
import { kortMedArbeid } from "./beskrivelseKort";
import { enhetLokalt } from "../services/kobledeMaskiner";
import { fordelTilleggPaaKort } from "./tilleggPaaKort";
import { kortNokkel } from "../lib/prosjektkortMobil";
import { avsluttBesok, type BesokSted } from "../services/arbeidsdagBesok";
import { slettUtkastRad } from "./prosjektkortUtkast";
import { harFraTilRetting } from "./fraTilRetting";
import { finnSedelIAnnetFirma, finnSendteDatoer } from "../services/dagsseddelOpprett";

/**
 * L3-D / w9m: maskin med fører > jobbens arbeid (uten pause) → ingenting skrives, skjermen står.
 * ORDRE 36a: tom beskrivelse på et prosjekt med arbeid → ingenting skrives.
 * PRESISERING TILLEGG: maskin/vare på en rad som ikke finnes lenger → ingenting
 * skrives; linjene kastes aldri stille.
 */
export type BekreftDagHandling =
  | SluttDagHandling
  | { type: "maskinBrudd"; brudd: MaskinJobbBrudd[] }
  | { type: "manglerBeskrivelse"; nokler: string[] }
  | { type: "tilleggUtenRad"; nokler: string[] }
  | { type: "tilleggUtleggUtenDag" }
  | { type: "sedelIAnnetFirma"; dato: string }
  | { type: "datoSendtUnderveis"; datoer: string[] };

/**
 * ORDRE (26): datoene skjermens forslag regnet som åpne (timer, beskrivelse,
 * maskin/varer) pluss datoen hver tillegg-/utleggslinje er knyttet til
 * (`knyttLonnUtleggTilKort`), der den lokale sedelen NÅ er sendt — f.eks.
 * sendt fra web eller en annen enhet og hentet av timerSync mens Bekreft dag
 * sto åpen (forslaget er en useMemo uten sync-avhengighet). Tom = ingen konflikt.
 */
export function datoerSendtUnderveis(
  db: LokalDb,
  userId: string,
  forslag: Dagsforslag,
  lonnUtlegg?: LonnUtlegg,
): string[] {
  const datoer = forslag.datoer.filter((d) => !d.blokkert).map((d) => d.dato);
  for (const l of [...(lonnUtlegg?.tillegg ?? []), ...(lonnUtlegg?.utlegg ?? [])]) {
    if (l.dato !== undefined) datoer.push(l.dato);
  }
  return finnSendteDatoer(db, { userId, datoer });
}

/**
 * ORDRE 36a (spec § 3): prosjektene som har arbeid (ikke reise) på en åpen
 * dato, i forslagets rekkefølge. Fjernet arbeid (`fjernArbeid`) har ingen
 * arbeidsrader og teller ikke.
 */
export function prosjekterMedArbeid(forslag: Dagsforslag): string[] {
  const ider: string[] = [];
  for (const d of forslag.datoer) {
    if (d.blokkert) continue;
    for (const r of d.rader) {
      if (!r.erReise && r.timer > 0 && !ider.includes(r.projectId)) ider.push(r.projectId);
    }
  }
  return ider;
}

/**
 * ORDRE Tillegg/Utlegg i Bekreft dag: standardprosjektet for lønnstillegg og
 * utlegg = prosjektet med flest arbeidstimer (ikke reise) på åpne datoer.
 * Likt → første i forslagets rekkefølge. Uten arbeid → forslagets prosjekt.
 */
export function prosjektMedFlestTimer(forslag: Dagsforslag): string | null {
  const sum = new Map<string, number>();
  for (const d of forslag.datoer) {
    if (d.blokkert) continue;
    for (const r of d.rader) {
      if (r.erReise || r.timer <= 0) continue;
      sum.set(r.projectId, (sum.get(r.projectId) ?? 0) + r.timer);
    }
  }
  let best: string | null = null;
  for (const [id, timer] of sum) if (best == null || timer > (sum.get(best) ?? 0)) best = id;
  return best ?? forslag.prosjektId ?? null;
}

/**
 * ORDRE 36a/36b: kortnøklene der kortet står uten beskrivelse. Ett kort =
 * én beskrivelse (Kenneth 2026-11-16, ORDRE 24) — også når overtid deler
 * kortet i flere arbeidsrader. Ett kort pr. (dato, prosjekt) — RETUR (24): første
 * datos kort har nøkkelen projectId, senere datoer `${dato}|${projectId}`.
 */
export function manglerBeskrivelse(forslag: Dagsforslag): string[] {
  return kortMedArbeid(forslag)
    .filter((k) => !forslag.beskrivelsePerKort?.[k.nokkel]?.trim())
    .map((k) => k.nokkel);
}

/**
 * L3-A «Bekreft dag» (spec § 10, helhetsplan § 3 G1, Kenneth 2026-11-06).
 *
 * GPS gir FORSLAG til sted, prosjekt og reise. Forslaget blir lønnsgrunnlag
 * først når arbeideren bekrefter i `/timer/bekreft-dag`. Arbeider-valget i
 * skjermen er autoritativt.
 *
 * Invariant: `forberedBekreftDag` gjør KUN select + ren utregning. All skriving
 * (sedler, rader, arbeidsdagens status) skjer i `bekreftDag`/`avsluttDagUtenSedel`,
 * som kun kalles fra [Bekreft og lagre] / [Avslutt dag]. Avbrudd = dagen står
 * `paagaar`.
 */

export type ForberedBekreftDagParam = {
  userId: string;
  orgId: string;
  dag: DagsforslagInputDag;
  sluttIso: string;
  endLat: number | null;
  endLng: number | null;
  kontekstByggeplassId: string | null;
  aktivtProsjektId: string | null;
  sisteSegmentKilde: "bruker" | "system";
  /** A2: arbeiderens byggeplassvalg — ny lese-fase (select) ved bytte. */
  valgtByggeplassId?: string | null;
};

/** LES + REGN. Ingen skriving. Skjermen kaller på nytt ved hver retting. */
export function forberedBekreftDag(
  db: LokalDb,
  p: ForberedBekreftDagParam,
  retting?: DagsforslagRetting,
): { input: BeregnDagsforslagInput; forslag: Dagsforslag } {
  const input = samleDagsforslagInput(db, p);
  return { input, forslag: beregnDagsforslag({ ...input, retting }) };
}

/** ORDRE 36a: prosjektbytte flytter teksten når det nye prosjektet ikke har egen. */
export function flyttBeskrivelse(
  b: Record<string, string> | undefined,
  fra: string | null,
  til: string | null,
): Record<string, string> | undefined {
  if (!b || !fra || !til || fra === til || !b[fra]?.trim() || b[til]?.trim()) return b;
  return { ...b, [til]: b[fra]! };
}

/**
 * RETUR 4 (P6): prosjektbytte når det gamle prosjektet har flere kort. Teksten
 * står da under kortnøkkelen til kortet som arver dagens byggeplass, ikke under
 * `projectId` — begge kildene flyttes (projectId først), aldri over eksisterende.
 */
export function flyttBeskrivelseVedProsjektbytte(
  b: Record<string, string> | undefined,
  fra: string | null,
  til: string | null,
  dagByggeplassId: string | null,
): Record<string, string> | undefined {
  const arvKort = fra ? kortNokkel({ projectId: fra, byggeplassId: dagByggeplassId, ecoId: null }) : null;
  return flyttBeskrivelse(flyttBeskrivelse(b, fra, til), arvKort, til);
}

/** SKRIV — kun fra [Bekreft og lagre]. Avslutter dagen når H7 sier det. */
export function bekreftDag(
  db: LokalDb,
  forslag: Dagsforslag,
  ctx: {
    userId: string;
    orgId: string;
    erAnsatt: boolean | null;
    nyId: () => string;
    naa: () => number;
    /** ORDRE 36c: null = manuell modus (ingen arbeidsdag å avslutte). */
    arbeidsdagId: string | null;
    /** ORDRE 36c: valgt underprosjekt i manuell modus. Utelatt/null = uten. */
    ecoId?: string | null;
    /** Ordre c (spec § 5.1): underprosjekt pr. kort, nøkkel = kortets nøkkel. Utelatt for et kort = `ecoId`. */
    ecoPerKort?: Record<string, string | null>;
    /** RETUR 36c-3: eksplisitt «Ingen byggeplass» (manuell) — løfter sedelens arv. */
    utenByggeplassValgt?: boolean;
    sluttIso: string;
    endLat: number | null;
    endLng: number | null;
    /** L4-A (§ 2.2): byggeplassen slutt-GPS traff (null = ingen treff). */
    sluttSted?: BesokSted | null;
    /**
     * Utkast for prosjektkort: nøkkelen til skjermens utkast. Slettes rett etter
     * at en sedel faktisk ble skrevet (`forsteLagredeSheetId`); hver stopp beholder
     * det. Filene røres ikke — køen eier kvitteringene etter Bekreft.
     */
    utkastNokkel?: string;
  },
  tilleggPerRad?: TilleggPerRad,
  /** ORDRE Tillegg/Utlegg i Bekreft dag: lønnstillegg + utlegg fra minnet. */
  lonnUtlegg?: LonnUtlegg,
):
  | { handling: SluttDagHandling; resultat: AnvendDagsforslagResultat }
  | { handling: { type: "tilleggUtleggUtenDag" }; resultat: AnvendDagsforslagResultat | null }
  | { handling: { type: "maskinBrudd"; brudd: MaskinJobbBrudd[] }; resultat: null }
  | { handling: { type: "manglerBeskrivelse"; nokler: string[] }; resultat: null }
  | { handling: { type: "tilleggUtenRad"; nokler: string[] }; resultat: null }
  | { handling: { type: "sedelIAnnetFirma"; dato: string }; resultat: null }
  | { handling: { type: "datoSendtUnderveis"; datoer: string[] }; resultat: null } {
  // ORDRE 36a: beskrivelsen er påkrevd — sjekkes først, ingenting skrives.
  const mangler = manglerBeskrivelse(forslag);
  if (mangler.length > 0) {
    return { handling: { type: "manglerBeskrivelse", nokler: mangler }, resultat: null };
  }
  // ORDRE Tillegg/Utlegg i Bekreft dag: linjene trenger en åpen dato sin sedel.
  // Alle datoer blokkert → stopp FØR noe skrives (aldri stille tap).
  if (harLonnUtlegg(lonnUtlegg) && !forslag.datoer.some((d) => !d.blokkert)) {
    return { handling: { type: "tilleggUtleggUtenDag" }, resultat: null };
  }
  // ORDRE 24 (Kenneth 2026-11-16): kortets ene sett maskin/varer fordeles på
  // kortets arbeidsrader (varer → første rad; maskin fyller første rad, resten
  // på neste) FØR vaktene — så maskin ≤ radens timer holder pr. rad.
  const tillegg = tilleggPerRad ? fordelTilleggPaaKort(forslag, tilleggPerRad) : undefined;
  if (tillegg) {
    // PRESISERING TILLEGG: linjer uten rad (raden forsvant) → stopp, ingenting skrives.
    const utenRad = tilleggUtenRad(forslag, tillegg);
    if (utenRad.length > 0) {
      return { handling: { type: "tilleggUtenRad", nokler: utenRad }, resultat: null };
    }
    // Regel 2: maskinens egne timer ≤ radens (D1: kun maskiner med fører).
    const over = maskinerOverRaden(forslag, tillegg, enhetLokalt(db));
    if (over.length > 0) {
      return {
        handling: {
          type: "maskinBrudd",
          brudd: over.map((o) => ({
            nokkel: o.kortId ? `kort:${o.kortId}` : o.nokkel,
            kortId: o.kortId,
            projectId: o.projectId,
            externalCostObjectId: ctx.ecoId ?? null,
            maskinSum: o.maskin.timer,
            arbeidSum: o.radTimer,
          })),
        },
        resultat: null,
      };
    }
    // Vakten kjøres FØR noe skrives — samme sum-regel som serveren, pr. sedel (dato).
    const datoer = [...new Set(tilleggRader(forslag).map((r) => r.dato))];
    for (const dato of datoer) {
      const maskiner = maskinerForDato(forslag, tillegg, dato);
      if (maskiner.length === 0) continue;
      const brudd = maskinBruddForTillegg(vaktGrunnlag(db, ctx.userId, forslag, dato), maskiner);
      if (brudd.length > 0) return { handling: { type: "maskinBrudd", brudd }, resultat: null };
    }
  }
  // Gate (34): en dato med sedel i et annet firma stopper hele Bekreft FØR noe
  // skrives — `anvendDagsforslag` er ikke én transaksjon over datoene.
  const annetFirma = finnSedelIAnnetFirma(db, {
    userId: ctx.userId,
    orgId: ctx.orgId,
    datoer: forslag.datoer.filter((d) => !d.blokkert).map((d) => d.dato),
  });
  if (annetFirma) {
    return { handling: { type: "sedelIAnnetFirma", dato: annetFirma }, resultat: null };
  }
  // ORDRE (26): en dato skjermen regnet som åpen er sendt siden forslaget ble
  // tegnet → stopp FØR første skriving; ingenting skrives. Skjermen regner
  // forslaget ut på nytt, og nytt trykk er en ren retry. Veien herfra til
  // skrivingen er synkron, så vakt og skriving er ett udelt steg.
  const sendtUnderveis = datoerSendtUnderveis(db, ctx.userId, forslag, lonnUtlegg);
  if (sendtUnderveis.length > 0) {
    return { handling: { type: "datoSendtUnderveis", datoer: sendtUnderveis }, resultat: null };
  }
  // Pkt 3b (2026-12-08): uten arbeidsdag er dagen ført manuelt — ikke «fylt ut automatisk».
  const resultat = anvendDagsforslag(db, forslag, { ...ctx, manuell: ctx.arbeidsdagId === null }, tillegg, lonnUtlegg);
  // RETUR (Kontrollør M3): alle datoer ble sendt mellom forslag og Bekreft →
  // ingen åpen sedel, linjene ble ikke skrevet. Da ble heller ingen timer skrevet
  // (`forsteLagredeSheetId` settes ved første lagrede dato). Samme stopp som
  // vakten over: skjermen blir stående med linjene og kvitteringene — aldri
  // navigering bort (unmount ville slettet bildene) og aldri stille tap.
  if (harLonnUtlegg(lonnUtlegg) && !resultat.lonnUtleggSkrevet) {
    return { handling: { type: "tilleggUtleggUtenDag" }, resultat };
  }
  // Utkast: en sedel ble skrevet → det ikke bekreftede prosjektkortet er bekreftet.
  // Ingen sedel (alt sendt, ikke ansatt, kilde/prosjekt mangler) → utkastet står.
  if (ctx.utkastNokkel && resultat.forsteLagredeSheetId != null) {
    slettUtkastRad(db, { userId: ctx.userId, orgId: ctx.orgId, nokkel: ctx.utkastNokkel });
  }
  // H7: avgjør handlingen FØR arbeidsdagen røres. Sendt sedel, ikke ansatt og
  // manglende kilde/prosjekt holder dagen åpen (A4 venter Kenneth).
  const handling = avgjorSluttDagHandling(resultat);
  if (ctx.arbeidsdagId && skalMarkereAvsluttet(handling)) {
    db.update(arbeidsdagLocal)
      .set({
        endAt: ctx.sluttIso,
        endLat: ctx.endLat,
        endLng: ctx.endLng,
        status: "avsluttet",
        generertDagsseddelId: resultat.startSheetId,
        sistEndretLokalt: ctx.naa(),
      })
      .where(eq(arbeidsdagLocal.id, ctx.arbeidsdagId))
      .run();
    // L4-A: besøkene lukkes i samme steg som dagen — H7 holder dagen åpen → ingen avreise.
    avsluttBesok(db, {
      nyId: ctx.nyId,
      arbeidsdagId: ctx.arbeidsdagId,
      sluttIso: ctx.sluttIso,
      sluttSted: ctx.sluttSted ?? null,
      naaIso: new Date(ctx.naa()).toISOString(),
    });
  }
  return { handling, resultat };
}

/** [Avslutt dag] ved tomt forslag / ikke ansatt (K14 a): lukker dagen uten sedel. */
export function avsluttDagUtenSedel(
  db: LokalDb,
  p: {
    arbeidsdagId: string;
    sluttIso: string;
    endLat: number | null;
    endLng: number | null;
    naa: () => number;
    /** L4-A (§ 2.2): byggeplassen slutt-GPS traff (null = ingen treff). */
    sluttSted?: BesokSted | null;
    nyId: () => string;
    /**
     * Utkast for prosjektkort (`dag:<arbeidsdagId>`): slettes i samme transaksjon
     * som dagen avsluttes. Kvitteringsstiene returneres — kalleren sletter filene
     * ETTER commit.
     */
    utkast?: { userId: string; orgId: string; nokkel: string };
  },
): string[] {
  let kvitteringer: string[] = [];
  db.transaction((tx) => {
    tx.update(arbeidsdagLocal)
      .set({
        endAt: p.sluttIso,
        endLat: p.endLat,
        endLng: p.endLng,
        status: "avsluttet",
        generertDagsseddelId: null,
        sistEndretLokalt: p.naa(),
      })
      .where(eq(arbeidsdagLocal.id, p.arbeidsdagId))
      .run();
    avsluttBesok(tx as unknown as LokalDb, {
      nyId: p.nyId,
      arbeidsdagId: p.arbeidsdagId,
      sluttIso: p.sluttIso,
      sluttSted: p.sluttSted ?? null,
      naaIso: new Date(p.naa()).toISOString(),
    });
    if (p.utkast) kvitteringer = slettUtkastRad(tx as unknown as LokalDb, p.utkast);
  });
  return kvitteringer;
}

/**
 * A4-grenen (isolert): alle datoer har sendt/godkjent sedel. H7 beholdes inntil
 * Kenneth avgjør — skjermen viser lesemodus og [Lukk], ingenting opprettes.
 */
export function erAlleDatoerSendt(forslag: Dagsforslag): boolean {
  return forslag.datoer.length > 0 && forslag.datoer.every((d) => d.blokkert);
}

/**
 * «Ingen timer å føre»: ingen rader på noen åpen dato. Tomt `datoer` (katalog
 * mangler) teller som tomt; `prosjektUkjent` gjør IKKE — der er veien ut å
 * velge prosjekt i skjermen.
 */
export function erTomtForslag(forslag: Dagsforslag, retting?: DagsforslagRetting): boolean {
  if (forslag.prosjektUkjent || erAlleDatoerSendt(forslag)) return false;
  // R33-F (Kenneth 2026-12-03: «vi foreslår bare»): 0 t fordi arbeideren selv
  // har rettet Fra/Til er ikke et tomt forslag — redigeringen skal stå.
  return forslag.datoer
    .filter((d) => !d.blokkert)
    .every(
      (d) =>
        d.rader.length === 0 &&
        d.raderDroppetUtenLonnsart === 0 &&
        !harFraTilRetting(retting, d.dato),
    );
}

/** DEL 5 a: datoene i forslaget som alt er sendt/godkjent (lagres ikke). */
export function sendteDatoer(forslag: Dagsforslag): string[] {
  return forslag.datoer.filter((d) => d.blokkert).map((d) => d.dato);
}

/**
 * DEL 5 a/c: hvorfor «Bekreft og lagre» ikke kan lagre nå — null = kan lagre.
 * Hver sperre har en melding i skjermen (`timer.bekreftDag.sperre.<årsak>`);
 * ingen sperre er stille. Pågående lagring (dobbelttrykk) er ikke en sperre —
 * knappen viser da laste-indikator.
 */
export type BekreftSperre =
  | "ikkeKlar"
  | "ikkeInnlogget"
  | "dagLukket"
  | "manglerProsjekt"
  | "sluttIkkeGodkjent"
  | "kjedeKonflikt"
  | "manglerLonnsart"
  | "tidUgyldig";

export function bekreftSperre(a: {
  harDb: boolean;
  harBeregnet: boolean;
  harBruker: boolean;
  manuell: boolean;
  harArbeidsdagId: boolean;
  manglerProsjekt: boolean;
  /** c: sluttiden er anslått og ikke godkjent eller rettet av arbeideren. */
  sluttIkkeGodkjent: boolean;
  /** Ordre (17) punkt 2: reisekjeden overlapper eller går over midnatt. */
  kjedeKonflikt?: boolean;
  /** ORDRE (28) V2/T19: en linje står med «Velg lønnsart» — aldri stille droppet. */
  manglerLonnsart?: boolean;
  /** R33-F: arbeiderens Fra/Til står med Til ≤ Fra — meldingen står under feltet. */
  tidUgyldig?: boolean;
}): BekreftSperre | null {
  if (!a.harDb) return "ikkeKlar";
  if (!a.harBruker) return "ikkeInnlogget";
  if (!a.manuell && !a.harArbeidsdagId) return "dagLukket";
  if (!a.harBeregnet) return "dagLukket";
  if (a.manglerProsjekt) return "manglerProsjekt";
  if (a.sluttIkkeGodkjent) return "sluttIkkeGodkjent";
  if (a.kjedeKonflikt) return "kjedeKonflikt";
  if (a.manglerLonnsart) return "manglerLonnsart";
  if (a.tidUgyldig) return "tidUgyldig";
  return null;
}

/**
 * DEL 5 c: arbeiderens retting av en anslått sluttid — `steg` minutter fram
 * eller tilbake. Aldri før start + 15 min; kan gå forbi midnatt (arbeideren
 * velger det selv — d kapper bare estimatet).
 */
export function stegSluttIso(gjeldendeIso: string, startIso: string, stegMin: number): string {
  const min = new Date(startIso).getTime() + 15 * 60_000;
  return new Date(Math.max(min, new Date(gjeldendeIso).getTime() + stegMin * 60_000)).toISOString();
}

/**
 * DEL 5 c/d: sluttiden slik Bekreft dag viser den. Nøyaktig midnatt etter
 * start vises som «24:00» på startdatoen (estimatet er kappet der); en slutt
 * på en senere dato bærer datoen, så det er tydelig at timer føres der.
 */
export function visSluttTid(
  startIso: string,
  sluttIso: string,
): { tid: string; dato: string | null } {
  const slutt = new Date(sluttIso);
  const hhmm = `${String(slutt.getHours()).padStart(2, "0")}:${String(slutt.getMinutes()).padStart(2, "0")}`;
  if (slutt.getTime() === nesteLokaleMidnatt(startIso).getTime()) {
    return { tid: "24:00", dato: null };
  }
  const startDato = lokalIsoDato(new Date(startIso));
  const sluttDato = lokalIsoDato(slutt);
  return { tid: hhmm, dato: sluttDato === startDato ? null : sluttDato };
}

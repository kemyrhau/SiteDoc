/**
 * LAG 0b (2026-10-02) — SKRIVE-fasen for et dagsseddel-forslag.
 *
 * Motstykket til den rene `beregnDagsforslag` (`dagsforslag.ts`): her, og KUN
 * her, skjer DB-skrivingen. `anvendDagsforslag` tar det ferdig-beregnede
 * forslaget og persisterer det — find-or-create av sedel, UF-1-append (utvid
 * arbeidstid-vinduet), blokkert-sendt-vakt og insert av de beregnede radene.
 *
 * 🔴 Den EKSISTERENDE persisteringen fra det gamle `opprettDagsseddelForSegment`
 * er flyttet hit uendret — utregningen er løftet ut, skrivingen er den samme.
 * Funksjonen returnerer utfallet («ble noe faktisk skrevet?») så kalleren kan
 * markere arbeidsdagen `avsluttet` FØRST når skrivingen lyktes (H7).
 */
import { and, eq } from "drizzle-orm";
import { hentDatabase } from "../db/database";
import { beskrivelseForRad, kortForRad, kortMedArbeid, type BeskrivelseKort } from "./beskrivelseKort";
import {
  sheetTimerLocal,
  dagsseddelLocal,
  sheetMachineLocal,
  vareforbrukLocal,
} from "../db/schema";
import { loftByggeplassArv, trengerByggeplassLoft } from "../components/timer-detalj/prosjektkort/kortRadFlytt";
import { kortValgFor, lagretByggeplassForKort } from "../lib/prosjektkortMobil";
import { finnEllerOpprettDagsseddel } from "../services/dagsseddelOpprett";
import type { Dagsforslag, AnvendDagsforslagResultat } from "./dagsforslag";
import { radTilleggNokkel, sedelKontekstForRad, sedelKontekstLokalt, type BekreftDagTillegg, type TilleggPerRad } from "./bekreftDagTillegg";
import { skrivLonnstillegg, skrivUtlegg, type NyttLonnstillegg, type NyttUtlegg } from "../services/tilleggUtleggSkriv";
import type { NyKoOppforing } from "../providers/OpplastingsKoProvider";
import { sikreLokalKortId } from "../services/kortIdLokal";

/**
 * ORDRE Tillegg/Utlegg i Bekreft dag: lønnstillegg og utlegg holdt i minnet på
 * skjermen. Knyttet til sedel + prosjekt (ikke rad). ORDRE 25: skrives på
 * sedelen for linjas datokort (`dato`); uten dato på første åpne dato sin sedel
 * (`forsteLagredeSheetId`). ORDRE 26: dato uten åpen sedel → `DatokortUtenSedelFeil`.
 */
export type LonnUtlegg = { tillegg: NyttLonnstillegg[]; utlegg: NyttUtlegg[] };

export function harLonnUtlegg(l: LonnUtlegg | undefined): l is LonnUtlegg {
  return !!l && (l.tillegg.length > 0 || l.utlegg.length > 0);
}

type LokalDb = NonNullable<ReturnType<typeof hentDatabase>>;

export type { AnvendDagsforslagResultat };

/**
 * ORDRE (26): en tillegg-/utleggslinje med datokort finner ingen åpen sedel for
 * datoen. `bekreftDag` stopper dette før skriving (`datoerSendtUnderveis`);
 * feilen betyr at vakten er forbigått — linja flyttes aldri til en annen dato.
 */
export class DatokortUtenSedelFeil extends Error {
  constructor(readonly datoer: string[]) {
    super(`Tillegg/utlegg på datokort uten åpen sedel: ${datoer.join(", ")}`);
    this.name = "DatokortUtenSedelFeil";
  }
}

/**
 * Anvend et beregnet dagsforslag: skriv sedler + rader. Injiserbare `nyId`/`naa`
 * så funksjonen kan drives i test uten expo-crypto. Kaster videre hvis en
 * DB-skriving feiler — kalleren fanger og lar arbeidsdagen stå `aktiv`.
 */
export function anvendDagsforslag(
  db: LokalDb,
  forslag: Dagsforslag,
  ctx: {
    userId: string;
    orgId: string;
    /**
     * Ansatt i `orgId`? `false` → ingen sedel skrives (serveren ville nektet den
     * for alltid). `null` = ukjent (aldri hentet) → skriv som før; serveren er porten.
     */
    erAnsatt: boolean | null;
    nyId: () => string;
    naa: () => number;
    /**
     * ORDRE 36c: underprosjekt på kortet (manuell Bekreft dag) — settes på
     * arbeidsrader, maskin og varer. Utelatt/null = uten, som før.
     */
    ecoId?: string | null;
    /**
     * Ordre c (spec § 5.1): underprosjekt pr. kort (nøkkel = kortets nøkkel i
     * `beskrivelsePerKort`). Utelatt for et kort = `ecoId`.
     */
    ecoPerKort?: Record<string, string | null>;
    /**
     * RETUR 36c-3: brukeren valgte «Ingen byggeplass» eksplisitt (manuell
     * Bekreft dag). Har en eksisterende sedel byggeplass A, løftes arven
     * (`loftByggeplassArv`) før radene skrives — ellers ville den nye raden
     * arvet A. Utelatt (GPS-veien) = som før.
     */
    utenByggeplassValgt?: boolean;
    /**
     * ORDRE 2026-12-08 pkt 3b: manuell Bekreft dag («+», «+ Nytt prosjektkort») — arbeideren
     * førte dagen selv, så sedelen er ikke «fylt ut automatisk» (`autoGenerert` false).
     * Utelatt (GPS-veien) = automatisk, som før.
     */
    manuell?: boolean;
  },
  /**
   * L3-D + PRESISERING TILLEGG: maskin og varer pr. arbeidsrad fra bekreft-dag
   * (nøkkel `radTilleggNokkel`) — skrives koblet til raden, på radens sedel.
   */
  tilleggPerRad?: TilleggPerRad,
  /** ORDRE Tillegg/Utlegg i Bekreft dag — se `LonnUtlegg`. */
  lonnUtlegg?: LonnUtlegg,
): AnvendDagsforslagResultat {
  let startSheetId: string | null = null;
  let blokkertSendt = false;
  let totalRader = 0;
  let harEksisterendeRader = false;
  const vekForOverlapp: Array<{ fraTid: string; tilTid: string }> = [];
  let manglerLonnsart = false;
  // DEL 5 a: hvilke datoer som ble skrevet og hvilke som var sendt — gir en
  // sann melding ved delvis lagring.
  const lagredeDatoer: string[] = [];
  const blokkerteDatoer: string[] = [];
  let forsteLagredeSheetId: string | null = null;
  /** ORDRE 25: åpen sedel pr. dato — tillegg/utlegg lagres på datokortets sedel. */
  const sedelPerDato = new Map<string, string>();

  if (ctx.erAnsatt === false) {
    return {
      startSheetId: null,
      blokkertSendt: false,
      ingenRader: true,
      harEksisterendeRader: false,
      vekForOverlapp: [],
      prosjektUkjent: false,
      ikkeAnsatt: true,
      manglerLonnsart: false,
      lagredeDatoer: [],
      blokkerteDatoer: [],
      forsteLagredeSheetId: null,
    };
  }

  // Ingen utledet prosjekt/aktivitet → ingenting å skrive (manuell flyt).
  // `prosjektUkjent` bæres videre så kalleren skiller «velg prosjekt» fra
  // «db/aktivitet manglet» (begge har startSheetId null).
  if (forslag.prosjektId == null || forslag.aktivitetId == null) {
    return {
      startSheetId: null,
      blokkertSendt: false,
      ingenRader: true,
      harEksisterendeRader: false,
      vekForOverlapp: [],
      prosjektUkjent: forslag.prosjektUkjent,
      ikkeAnsatt: false,
      manglerLonnsart: false,
      lagredeDatoer: [],
      blokkerteDatoer: [],
      forsteLagredeSheetId: null,
    };
  }

  // ORDRE (26): en linje med datokort må peke på en åpen dato i forslaget —
  // sjekkes FØR noe skrives (ren sjekk, ingen db). Se `DatokortUtenSedelFeil`.
  const aapneDatoer = new Set(forslag.datoer.filter((d) => !d.blokkert).map((d) => d.dato));
  const utenAapenDato = [...(lonnUtlegg?.tillegg ?? []), ...(lonnUtlegg?.utlegg ?? [])]
    .map((l) => l.dato)
    .filter((dato): dato is string => dato !== undefined && !aapneDatoer.has(dato));
  if (harLonnUtlegg(lonnUtlegg) && utenAapenDato.length > 0) throw new DatokortUtenSedelFeil(utenAapenDato);

  const ecoForKort = (k: BeskrivelseKort | undefined | null): string | null => {
    const valgt = k ? ctx.ecoPerKort?.[k.nokkel] : undefined;
    return valgt !== undefined ? valgt : (ctx.ecoId ?? null);
  };
  // Ordre c: forslagets kort-id → id-en som skrives pr. sedel. Har sedelen alt
  // et kort med id-en, men med annet prosjekt eller underprosjekt (K2/K3),
  // får forslagskortet en ny id — det eksisterende kortet røres aldri.
  const skrevetKortId = new Map<string, string>();
  const kortIdForSkriving = (
    sheetId: string,
    kortId: string | undefined,
    projectId: string,
    eco: string | null,
  ): string | null => {
    if (!kortId) return null;
    const memo = `${sheetId}|${kortId}|${eco ?? ""}`;
    const kjent = skrevetKortId.get(memo);
    if (kjent) return kjent;
    const sedelProsjekt = sedelKontekstLokalt(db, sheetId)?.projectId ?? null;
    const brudd = db
      .select({ projectId: sheetTimerLocal.projectId, eco: sheetTimerLocal.externalCostObjectId })
      .from(sheetTimerLocal)
      .where(and(eq(sheetTimerLocal.dagsseddelId, sheetId), eq(sheetTimerLocal.kortId, kortId)))
      .all()
      .some((r) => (r.projectId ?? sedelProsjekt) !== projectId || (r.eco ?? null) !== eco);
    const ut = brudd ? ctx.nyId() : kortId;
    skrevetKortId.set(memo, ut);
    return ut;
  };

  for (const d of forslag.datoer) {
    const ramme = sedelRammeIso(d);
    // UF-0/UF-1: sedel-opprettelse + idempotens via delt helper (org-backfill
    // følger med). Skriver KUN sedel-nivå-felt på NY draft; eksisterende røres ikke.
    const resultat = finnEllerOpprettDagsseddel(db, {
      userId: ctx.userId,
      orgId: ctx.orgId,
      dato: d.dato,
      prosjektId: forslag.prosjektId,
      aktivitetId: forslag.aktivitetId,
      byggeplassId: d.byggeplassId,
      startAt: ramme.startIso,
      endAt: ramme.sluttIso,
      pauseMin: d.pauseMin,
      autoGenerert: !ctx.manuell,
      deltVedMidnatt: d.deltVedMidnatt,
      sluttTidKilde: d.sluttTidKilde,
      // B5: norm-kilde/-snapshot skrives på NY draft (sedel-nivå); eksisterende
      // sedel røres ikke (finnEllerOpprettDagsseddel setter kun på ny draft).
      normStatus: d.normStatus,
      normSnapshot: d.normSnapshot,
    });
    if (d.erStartSegment) {
      startSheetId = resultat.id;
    }

    // Sendt/godkjent → kan ikke appende (ville gi server-konflikt). Recall er UF-4.
    if (
      resultat.eksisterte &&
      resultat.status !== "draft" &&
      resultat.status !== "returned"
    ) {
      blokkertSendt = true;
      blokkerteDatoer.push(d.dato);
      continue;
    }
    lagredeDatoer.push(d.dato);
    forsteLagredeSheetId ??= resultat.id;
    sedelPerDato.set(d.dato, resultat.id);
    if (d.raderDroppetUtenLonnsart > 0) manglerLonnsart = true;

    // RETUR 36c pkt 1: arbeidsrader arver sedelens byggeplass (null). Fantes
    // sedelen alt med en ANNEN byggeplass enn den valgte, skrives den valgte
    // eksplisitt — ellers havner kortet under sedelens byggeplass. Lik/ny sedel
    // beholder arv, så «Endre ramme» tar radene med som før.
    const eksplisittByggeplassId =
      resultat.eksisterte &&
      d.byggeplassId != null &&
      sedelByggeplass(db, resultat.id) !== d.byggeplassId
        ? d.byggeplassId
        : null;

    // RETUR 36c-3: «Ingen byggeplass» på en eksisterende sedel med A — samme
    // løft som prosjektkort-stien (RETUR 36c-2 P1 a2), FØR radene skrives:
    // arvende rader får A, hodet blir NULL, og den nye raden er ekte «uten».
    if (ctx.utenByggeplassValgt && resultat.eksisterte && d.byggeplassId == null) {
      const sedel = sedelKontekstLokalt(db, resultat.id);
      if (sedel && trengerByggeplassLoft({ projectId: forslag.prosjektId, byggeplassId: null, ecoId: null }, sedel)) {
        loftByggeplassArv(db, resultat.id, sedel);
      }
    }

    // Redigerbar draft/returned → append: utvid arbeidstid-vinduet til å dekke
    // den nye økten. Rad-innsettingen under bruker sedel-id → appender rader.
    if (resultat.eksisterte) {
      if (d.harEksisterendeRader) harEksisterendeRader = true;
      utvidArbeidstidsvindu(
        db,
        resultat.id,
        ramme.startIso,
        ramme.sluttIso,
        d.sluttTidKilde,
      );
    }

    // R33-T (Kenneth 2026-12-03, A — «ført i kortet = står i kortet»): reisen bærer kortet
    // den føres i. Har datoen ett kort for reisens prosjekt, får reisen det kortets id;
    // flere kort (delt kort) → ingen id, serverens regel (`velgReiseKort`) avgjør som før.
    const arbeidsKortId = (rad: (typeof d.rader)[number]) =>
      kortIdForSkriving(resultat.id, rad.kortId, rad.projectId, ecoForKort(kortForRad(forslag, rad, d)));
    const reiseKortId = (projectId: string): string | null => {
      const ider = new Set(
        d.rader.filter((r) => !r.erReise && r.projectId === projectId).map(arbeidsKortId),
      );
      const [eneste] = [...ider];
      return ider.size === 1 && eneste ? eneste : null;
    };
    for (const rad of d.rader) {
      const radId = ctx.nyId();
      const radKort = rad.erReise ? undefined : kortForRad(forslag, rad, d);
      const radEco = rad.erReise ? null : ecoForKort(radKort);
      const radKortId = rad.erReise
        ? reiseKortId(rad.projectId)
        : kortIdForSkriving(resultat.id, rad.kortId, rad.projectId, radEco);
      const radByggeplass = rad.erReise ? rad.byggeplassId : (rad.byggeplassId ?? eksplisittByggeplassId);
      db.insert(sheetTimerLocal)
        .values({
          id: radId,
          dagsseddelId: resultat.id,
          projectId: rad.projectId,
          lonnsartId: rad.lonnsartId,
          aktivitetId: rad.aktivitetId,
          externalCostObjectId: radEco,
          timer: rad.timer,
          fraTid: rad.fraTid,
          tilTid: rad.tilTid,
          // ORDRE 36a/36b: «Hva gjorde du i dag?» fra radens eget kort;
          // reise beskriver seg selv (retning + destinasjon).
          beskrivelse: rad.erReise ? null : beskrivelseForRad(forslag, rad, d),
          pauseMin: rad.pauseMin,
          // B1: reise-sporet (M1 — innsettingen skrev det ikke før). byggeplassId
          // settes nå faktisk (destinasjonen på reise-rader; null → arv på
          // arbeidsrader, unntatt når kortets byggeplass avviker fra en
          // eksisterende sedels — RETUR 36c pkt 1). reiseRegel JSON-stringifies (TEXT-kolonne).
          erReise: rad.erReise,
          reiseRetning: rad.reiseRetning,
          // Reise under terskel (Kenneth 2026-12-08): merket «Reise» på arbeidstid-reisen; aldri på reise.
          arbeidReiseRetning: rad.erReise ? null : (rad.arbeidReiseRetning ?? null),
          reiseOppmotestedId: rad.reiseOppmotestedId,
          byggeplassId: radByggeplass,
          reiseKjoretidMin: rad.reiseKjoretidMin,
          reiseAvstandM: rad.reiseAvstandM,
          reiseKilde: rad.reiseKilde,
          reiseRegel: rad.reiseRegel ? JSON.stringify(rad.reiseRegel) : null,
          tidKilde: rad.tidKilde,
          // Ordre c (spec § 5.1): kortets id; reise: datoens eneste kort for prosjektet (R33-T A).
          kortId: radKortId,
          sistEndretLokalt: ctx.naa(),
        })
        .run();
      totalRader++;
      const nokkel = radTilleggNokkel(d.dato, rad);
      const tillegg = nokkel ? tilleggPerRad?.[nokkel] : undefined;
      if (tillegg && (tillegg.maskiner.length > 0 || tillegg.varer.length > 0)) {
        skrivTillegg(db, tillegg, {
          ...ctx,
          sheetId: resultat.id,
          dato: d.dato,
          rad: { id: radId, projectId: rad.projectId, byggeplassId: radByggeplass, externalCostObjectId: radEco },
        });
      }
    }
    // ORDRE 34 pkt 3 (#9): hodet = Σ rad.pauseMin også ved append på en
    // eksisterende sedel (speiler serverens PK6 `synkroniserHodePause`).
    synkHodePauseLokalt(db, resultat.id);
    vekForOverlapp.push(...d.vekForOverlapp);
  }

  // ORDRE Tillegg/Utlegg i Bekreft dag. ORDRE 25 (Kenneth 2026-11-16): hver
  // linje på sedelen for sitt datokort (`dato`, satt av `knyttLonnUtleggTilKort`).
  // Uten dato (prosjekt uten arbeid) → første åpne dato sin sedel, som før 25.
  // ORDRE (26): en linje MED dato flyttes aldri til en annen dato. Er datoen
  // ikke lagret her, er vakten `datoerSendtUnderveis` i `bekreftDag` forbigått
  // → feil kastes FØR noen linje skrives. Ingen åpen sedel (alt ble blokkert)
  // → `lonnUtleggSkrevet` false; `bekreftDag` gjør det til stoppen
  // `tilleggUtleggUtenDag`, og skjermen blir stående med linjene.
  let lonnUtleggSkrevet = false;
  const utleggKo: NyKoOppforing[] = [];
  if (harLonnUtlegg(lonnUtlegg) && forsteLagredeSheetId) {
    const forste = forsteLagredeSheetId;
    const utenSedel = [...lonnUtlegg.tillegg, ...lonnUtlegg.utlegg]
      .map((l) => l.dato)
      .filter((dato): dato is string => dato !== undefined && !sedelPerDato.has(dato));
    if (utenSedel.length > 0) throw new DatokortUtenSedelFeil(utenSedel);
    // T12 (spec tillegg-utlegg-prosjektkort § 5, B6): linja bærer kortets
    // byggeplass (effektiv). Lik sedelens → null (arv), som timeradene
    // (`lagretByggeplassForKort`). Underprosjektet er dagens valg og settes
    // bare på dagens prosjekt — et ECO tilhører alltid sitt prosjekt.
    // Ordre c: linja med valgt kort (`kortId`) får kortets underprosjekt og id.
    const alleKort = kortMedArbeid(forslag);
    const plassering = (l: { projectId: string; byggeplassId?: string | null; dato?: string; kortId?: string }) => {
      const sheetId = l.dato !== undefined ? sedelPerDato.get(l.dato)! : forste;
      const sedel = sedelKontekstLokalt(db, sheetId);
      const bp = l.byggeplassId ?? null;
      const kort = l.kortId ? alleKort.find((k) => k.kortId === l.kortId) : undefined;
      const eco = kort ? ecoForKort(kort) : l.projectId === forslag.prosjektId ? (ctx.ecoId ?? null) : null;
      const kortId = kort ? kortIdForSkriving(sheetId, kort.kortId, l.projectId, eco) : null;
      return {
        sheetId,
        felt: {
          byggeplassId: sedel ? lagretByggeplassForKort({ projectId: l.projectId, byggeplassId: bp, ecoId: null }, sedel) : bp,
          externalCostObjectId: eco,
          ...(kortId ? { kortId } : {}),
        },
      };
    };
    // Kenneth 2026-12-06 («Et tillegg som hører til et prosjekt, kan ikke stå uten jobb»): lønns-
    // tillegget føres mot en timerad i prosjektet på dagen — kortets, arbeid før reise, den siste.
    // Uten timerad på prosjektet (bare tillegg den dagen) lagres det som før, uten kobling.
    const timeradFor = (sheetId: string, projectId: string, kortId: string | undefined): string | null => {
      const rader = db
        .select({ id: sheetTimerLocal.id, projectId: sheetTimerLocal.projectId, kortId: sheetTimerLocal.kortId, erReise: sheetTimerLocal.erReise, fraTid: sheetTimerLocal.fraTid })
        .from(sheetTimerLocal)
        .where(eq(sheetTimerLocal.dagsseddelId, sheetId))
        .all()
        .filter((r) => r.projectId === projectId)
        .sort((a, b) => Number(!!a.erReise) - Number(!!b.erReise) || (b.fraTid ?? "").localeCompare(a.fraTid ?? ""));
      return (kortId ? rader.find((r) => r.kortId === kortId) : undefined)?.id ?? rader[0]?.id ?? null;
    };
    for (const l of lonnUtlegg.tillegg) {
      const { sheetId, felt } = plassering(l);
      const sheetTimerId = timeradFor(sheetId, l.projectId, "kortId" in felt ? felt.kortId : undefined);
      skrivLonnstillegg(db, sheetId, { ...l, ...felt, ...(sheetTimerId ? { sheetTimerId } : {}) }, ctx.naa());
    }
    for (const u of lonnUtlegg.utlegg) {
      const { sheetId, felt } = plassering(u);
      const ko = skrivUtlegg(db, sheetId, { ...u, ...felt }, ctx.nyId);
      if (ko) utleggKo.push(ko);
    }
    lonnUtleggSkrevet = true;
  }

  // Kort-id (prosjektkort-kortid-spec § 2.4, M9): samme regel som serveren (regel 3, K6).
  for (const sheetId of new Set(sedelPerDato.values())) sikreLokalKortId(db, sheetId);
  return {
    lonnUtleggSkrevet,
    utleggKo,
    startSheetId,
    blokkertSendt,
    ingenRader: totalRader === 0,
    harEksisterendeRader,
    vekForOverlapp,
    prosjektUkjent: false,
    ikkeAnsatt: false,
    manglerLonnsart,
    lagredeDatoer,
    blokkerteDatoer,
    forsteLagredeSheetId,
  };
}

function sedelByggeplass(db: LokalDb, sheetId: string): string | null {
  return (
    db
      .select({ byggeplassId: dagsseddelLocal.byggeplassId })
      .from(dagsseddelLocal)
      .where(eq(dagsseddelLocal.id, sheetId))
      .all()[0]?.byggeplassId ?? null
  );
}

/**
 * Matpause-invarianten (`services/matpause.ts`): `dagsseddel_local.pauseMin =
 * Σ sheet_timer_local.pauseMin`. Uten denne ble hodet stående på en eldre verdi
 * (f.eks. 0) etter append, mens bærer-raden fikk 30 — ramme-linjen viste
 * «pause 0 min» til neste pull. Skriver kun ved avvik.
 */
export function synkHodePauseLokalt(db: LokalDb, sheetId: string): void {
  const sum = db
    .select({ pauseMin: sheetTimerLocal.pauseMin })
    .from(sheetTimerLocal)
    .where(eq(sheetTimerLocal.dagsseddelId, sheetId))
    .all()
    .reduce((s, r) => s + (r.pauseMin ?? 0), 0);
  const sedel = db
    .select({ pauseMin: dagsseddelLocal.pauseMin })
    .from(dagsseddelLocal)
    .where(eq(dagsseddelLocal.id, sheetId))
    .all()[0];
  if (!sedel || sedel.pauseMin === sum) return;
  db.update(dagsseddelLocal)
    .set({ pauseMin: sum, syncStatus: "pending", sistEndretLokalt: Date.now() })
    .where(eq(dagsseddelLocal.id, sheetId))
    .run();
}

/**
 * Sedelens ramme (ORDRE 2026-12-08 «mobil lagrer dagens start som web»; Kenneth 07.12 «… alt inne
 * i rammen»): segmentets vindu, utvidet med reisen som ligger inne i rammen (`arbeidReiseRetning`,
 * arbeidstid). Web lagrer 07:00–15:00 når turen 07:00–07:04 ligger i rammen; segmentet starter på
 * arbeidet (07:04). Reisetid-rader (`erReise`) ligger utenfor rammen og flytter den ikke. Rader over
 * midnatt (til ≤ fra) hoppes over.
 */
export function sedelRammeIso(
  d: Pick<Dagsforslag["datoer"][number], "dato" | "rader" | "segmentStartIso" | "segmentSluttIso">,
): { startIso: string; sluttIso: string } {
  const iso = (hhmm: string) => new Date(`${d.dato}T${hhmm}:00`).toISOString();
  let startIso = d.segmentStartIso;
  let sluttIso = d.segmentSluttIso;
  for (const r of d.rader) {
    if (!r.arbeidReiseRetning || r.erReise || !r.fraTid || !r.tilTid || r.tilTid <= r.fraTid) continue;
    const fra = iso(r.fraTid);
    const til = iso(r.tilTid);
    if (new Date(fra).getTime() < new Date(startIso).getTime()) startIso = fra;
    if (new Date(til).getTime() > new Date(sluttIso).getTime()) sluttIso = til;
  }
  return { startIso, sluttIso };
}

/**
 * UF-1: utvid sedelens arbeidstid-vindu så det dekker en appendet økt.
 * startAt = tidligste, endAt = seneste. Markerer pending for re-sync.
 */
function utvidArbeidstidsvindu(
  db: LokalDb,
  sheetId: string,
  nyStartIso: string,
  nySluttIso: string,
  sluttTidKilde: "bruker" | "midnatt" | "system",
): void {
  const sedel = db
    .select({ startAt: dagsseddelLocal.startAt, endAt: dagsseddelLocal.endAt })
    .from(dagsseddelLocal)
    .where(eq(dagsseddelLocal.id, sheetId))
    .all()[0];
  if (!sedel) return;

  const tidligste =
    sedel.startAt && sedel.startAt < nyStartIso ? sedel.startAt : nyStartIso;
  // F-b (2026-07-13): utvid endAt KUN når slutt-tiden er bruker-BEKREFTET
  // ("bruker"). "system"/"midnatt" er gjettede slutt-tider — de skal IKKE skyve
  // «Arbeidstid i dag»-vinduet ut med fabrikkerte tider.
  const seneste =
    sluttTidKilde === "bruker"
      ? sedel.endAt && sedel.endAt > nySluttIso
        ? sedel.endAt
        : nySluttIso
      : (sedel.endAt ?? nySluttIso);

  db.update(dagsseddelLocal)
    .set({
      startAt: tidligste,
      endAt: seneste,
      syncStatus: "pending",
      sistEndretLokalt: Date.now(),
    })
    .where(eq(dagsseddelLocal.id, sheetId))
    .run();
}

/**
 * L3-D + PRESISERING TILLEGG (2026-11-12): maskin og varer legges på RADEN de
 * ble registrert på i Bekreft dag — og arver radens prosjekt, effektive
 * byggeplass og underprosjekt (`kortValgFor`). Ingen auto-kobling, ingen
 * tidsmatching. Maskinen har ikke fra–til, bare egne timer (≤ radens — vakten
 * i `bekreftDag`). Varer skrives pending og sendes når sedelen er synket
 * (`planleggVaresending`).
 */
function skrivTillegg(
  db: LokalDb,
  tillegg: BekreftDagTillegg,
  ctx: {
    userId: string; orgId: string; nyId: () => string; naa: () => number; sheetId: string; dato: string;
    /** Radens verdier slik de nettopp ble skrevet — ingen ny lesing (3b). */
    rad: { id: string; projectId: string; byggeplassId: string | null; externalCostObjectId: string | null };
  },
): void {
  // ORDRE Tillegg/Utlegg 3b: ingen gren returnerer stille. Sedel uten prosjekt
  // → radens prosjekt som kontekst (`sedelKontekstForRad`).
  const rad = ctx.rad;
  const sedel = sedelKontekstForRad(db, ctx.sheetId, rad.projectId);
  const kort = kortValgFor(rad, sedel);
  for (const m of tillegg.maskiner) {
    db.insert(sheetMachineLocal)
      .values({
        id: ctx.nyId(),
        dagsseddelId: ctx.sheetId,
        sheetTimerId: rad.id,
        projectId: kort.projectId,
        vehicleId: m.vehicleId,
        externalCostObjectId: kort.ecoId,
        // Lagret som raden (null = arv fra sedelen), som `foelgKobletMaskin`.
        byggeplassId: rad.byggeplassId ?? null,
        timer: m.timer,
        mengde: m.mengde,
        enhet: m.enhet,
        fraTid: null,
        tilTid: null,
        sistEndretLokalt: ctx.naa(),
      })
      .run();
  }
  for (const v of tillegg.varer) {
    db.insert(vareforbrukLocal)
      .values({
        id: ctx.nyId(),
        userId: ctx.userId,
        organizationId: ctx.orgId,
        sheetId: ctx.sheetId,
        // Tillegg står bare på arbeidsrader (prosjekt satt); fraværsrader bærer aldri varer (K8).
        projectId: kort.projectId ?? rad.projectId,
        dato: ctx.dato,
        vareId: v.vareId,
        vareNavn: v.vareNavn,
        enhet: v.enhet,
        antall: v.antall,
        // Varen bærer byggeplassen eksplisitt (serveren arver ikke) — radens effektive.
        byggeplassId: kort.byggeplassId,
        externalCostObjectId: kort.ecoId,
        sheetTimerId: rad.id,
        syncStatus: "pending",
        feilmelding: null,
        sistEndretLokalt: ctx.naa(),
      })
      .run();
  }
}

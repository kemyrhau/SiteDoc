import { eq } from "drizzle-orm";
import { finnOverlappendeTidsrom } from "@sitedoc/shared";
import type { hentDatabase } from "../../../db/database";
import {
  dagsseddelLocal,
  sheetMachineLocal,
  sheetTilleggLocal,
  sheetTimerLocal,
  sheetUtleggLocal,
  slettedeRaderLocal,
  vareforbrukLocal,
} from "../../../db/schema";
import {
  effektivByggeplass,
  radHorerTilKort,
  utledetKortNokkel,
  lagretByggeplassForKort,
  raderPaaKort,
  vareByggeplassForKort,
  type KortValg,
  type SedelKortKontekst,
} from "../../../lib/prosjektkortMobil";
import { erReiseRadVisning } from "../../../utils/reiseRad";
import type { MaskinRad, TimerRad } from "../../../types/timer-detalj";
import { fjernTimerRad, skrivTimerRadUtenVakt, type RadKontekst } from "./radLagring";
import { sikreLokalKortId } from "../../../services/kortIdLokal";
import { ryddVedleggOgKo } from "../../../services/slettLinjeLokalt";
import { utleieEnhetLokalt } from "../../../services/maskinKoblingLokal";
import {
  bruddParam,
  jobbNavnLokalt,
  nyeMaskinBrudd,
  type JobbGrunnlag,
} from "../../../services/maskinJobbLokalt";

type LokalDb = NonNullable<ReturnType<typeof hentDatabase>>;

/* ============================================================================
 *  ORDRE 36b: kort-spesifikke skrivinger — «Flytt raden» og kortets
 *  byggeplass på koblet maskin. Ligger UTENFOR `radLagring.ts` med vilje:
 *  radLagring er en kopi av dagskortets skrivesemantikk og holdes lik den av
 *  `radLagring-glue-vakt.test.ts`. Dette er ny atferd som dagskortet ikke har.
 *
 *  Mål-byggeplassen er det som SKAL LAGRES (`lagretByggeplassForKort`):
 *  `null` = arver sedelens byggeplass.
 * ============================================================================ */

export type FlyttMaal = {
  projectId: string;
  byggeplassId: string | null;
  ecoId: string | null;
  /**
   * Ordre c (T12, spec § 7 «Flytt raden»): målkortets id — et kort som finnes,
   * eller en ny id («Flytt til nytt kort»). Utelatt = id-en avgjøres av
   * normaliseringen (regel 3: eldste kort med nøkkelen, ellers utledet).
   */
  kortId?: string;
};

/**
 * Koblede maskiner følger timer-raden (Kenneth GO punkt 5): prosjekt,
 * byggeplass og underprosjekt kopieres fra timer-raden. Gjelder ALLE koblede
 * maskiner (NY BESLUTNING 2026-11-12: 0..n pr. rad). Timene røres aldri.
 * Ingen koblet maskin → no-op.
 */
export function foelgKobletMaskin(db: LokalDb, timerRadId: string): void {
  const rad = db
    .select({
      projectId: sheetTimerLocal.projectId,
      byggeplassId: sheetTimerLocal.byggeplassId,
      externalCostObjectId: sheetTimerLocal.externalCostObjectId,
    })
    .from(sheetTimerLocal)
    .where(eq(sheetTimerLocal.id, timerRadId))
    .all()[0];
  if (!rad) return;
  const maskiner = db
    .select()
    .from(sheetMachineLocal)
    .where(eq(sheetMachineLocal.sheetTimerId, timerRadId))
    .all();
  for (const maskin of maskiner) {
    if (
      maskin.projectId === rad.projectId &&
      (maskin.byggeplassId ?? null) === (rad.byggeplassId ?? null) &&
      (maskin.externalCostObjectId ?? null) === (rad.externalCostObjectId ?? null)
    ) {
      continue;
    }
    db.update(sheetMachineLocal)
      .set({
        projectId: rad.projectId,
        byggeplassId: rad.byggeplassId ?? null,
        externalCostObjectId: rad.externalCostObjectId ?? null,
        sistEndretLokalt: Date.now(),
      })
      .where(eq(sheetMachineLocal.id, maskin.id))
      .run();
  }
}

/**
 * Flytt en timer-rad til et annet kort. Alle andre felt beholdes (tider,
 * lønnsart, aktivitet, beskrivelse, matpause); underprosjektet tas fra
 * målkortet. Koblet maskin følger.
 */
export function flyttTimerRad(db: LokalDb, kontekst: RadKontekst, rad: TimerRad, til: FlyttMaal): void {
  // w9m: uten maskinvakt pr. rad — `flyttKort` har vaktet hele flyttet (`girNyttBrudd`).
  skrivTimerRadUtenVakt(db, kontekst, rad.id, {
    projectId: til.projectId,
    byggeplassId: til.byggeplassId,
    lonnsartId: rad.lonnsartId,
    aktivitetId: rad.aktivitetId,
    timer: rad.timer,
    externalCostObjectId: til.ecoId,
    fraTid: rad.fraTid,
    tilTid: rad.tilTid,
    beskrivelse: rad.beskrivelse,
    pauseMin: rad.pauseMin,
  });
  if (til.kortId) {
    // T12: raden får målkortets id. Koblet maskin/vare får timerradens id (K6) i
    // normaliseringen under — de følger raden til kortet.
    db.update(sheetTimerLocal).set({ kortId: til.kortId }).where(eq(sheetTimerLocal.id, rad.id)).run();
  }
  foelgKobletMaskin(db, rad.id);
  if (til.kortId) sikreLokalKortId(db, kontekst.sheetId);
}

/**
 * Flytt en maskin-rad alene. Kapasitetssjekken gjøres av kalleren før flytt.
 * Kort-id d2c-2 (R24): `sheetTimerId` er timeraden i målkortet maskinen skal stå
 * på — kalleren har valgt den for en maskin som krever timerad. Utelatt (døgn-
 * maskin) → maskinen kobles løs som før, ellers ville neste lagring av den gamle
 * timer-raden dratt den tilbake.
 * Kontrollør A1 (ordre c): kort-id-en følger flyttet — målkortets id når den er
 * gitt, ellers `null` så normaliseringen (`sikreLokalKortId`, kalleren) utleder
 * den på nytt. Den gamle id-en blir aldri stående på en ny nøkkel.
 */
export function flyttMaskinRad(
  db: LokalDb,
  radId: string,
  til: FlyttMaal,
  sheetTimerId: string | null = null,
): void {
  db.update(sheetMachineLocal)
    .set({
      projectId: til.projectId,
      byggeplassId: til.byggeplassId,
      externalCostObjectId: til.ecoId,
      sheetTimerId,
      kortId: til.kortId ?? null,
      sistEndretLokalt: Date.now(),
    })
    .where(eq(sheetMachineLocal.id, radId))
    .run();
}

/**
 * Kort-id d2c-2 (spec § 12.2 «Sperren ved føring», HM67 a): slett en timerad og
 * maskinene som krever den (R24). Kalleren har vist bekreftelsen som navngir dem
 * (`maskinerSomKreverRadenLokalt`). Døgn-maskiner og varer blir stående i kortet
 * uten rad, som før. Raden slettes først (samme sti som før, `fjernTimerRad`); så
 * maskinene, med tombstone, i én transaksjon. Stopper det mellom de to, står
 * maskinene under «Uten rad» som før — ingenting slettes uten at raden er borte.
 */
export function fjernTimerRadMedMaskiner(
  db: LokalDb,
  kontekst: RadKontekst,
  radId: string,
  maskinIder: readonly string[],
): void {
  fjernTimerRad(db, kontekst, radId);
  if (maskinIder.length === 0) return;
  db.transaction((tx) => {
    for (const id of maskinIder) {
      // Bare maskiner som faktisk sto på raden — en id fra et gammelt skjermbilde røres ikke.
      const [m] = tx
        .select({ sheetTimerId: sheetMachineLocal.sheetTimerId })
        .from(sheetMachineLocal)
        .where(eq(sheetMachineLocal.id, id))
        .all();
      if (!m || m.sheetTimerId !== radId) continue;
      tx.delete(sheetMachineLocal).where(eq(sheetMachineLocal.id, id)).run();
      tx.insert(slettedeRaderLocal)
        .values({ radId: id, dagsseddelId: kontekst.sheetId, radType: "maskin", slettetVed: Date.now() })
        .onConflictDoNothing()
        .run();
    }
  });
}

/**
 * Lokal del av vare-flytt. En `pending` linje sendes med de nye verdiene ved
 * neste sync (`vareforbruk.opprett`); en `synced` linje må i tillegg flyttes
 * på server (`vareforbruk.oppdater`) — det gjør kalleren FØR denne kalles.
 * Linjen finnes kanskje ikke lokalt (bare på server) → no-op.
 * Kontrollør A1: kort-id som i `flyttMaskinRad` (målets id, ellers `null`).
 */
export function flyttVareLokalt(db: LokalDb, vareId: string, til: FlyttMaal): void {
  db.update(vareforbrukLocal)
    .set({
      projectId: til.projectId,
      byggeplassId: til.byggeplassId,
      externalCostObjectId: til.ecoId,
      kortId: til.kortId ?? null,
      sistEndretLokalt: Date.now(),
    })
    .where(eq(vareforbrukLocal.id, vareId))
    .run();
}

/**
 * RETUR 36c-2 P1 (a2): trengs løft før kortet `kort` kan lagres? Ja når kortet
 * er «Uten byggeplass» og en rad uten byggeplass ellers ville arvet sedelens.
 */
export function trengerByggeplassLoft(kort: KortValg, sedel: SedelKortKontekst): boolean {
  return kort.byggeplassId === null && effektivByggeplass(kort.projectId, null, sedel) !== null;
}

/**
 * RETUR 36c-2 P1 (a2): «Uten byggeplass» på en sedel som har byggeplass A —
 * løft arven ut, uten migrering. Arvende timer-, maskin-, tillegg- og
 * utleggrader (byggeplass NULL, samme prosjekt som A) får A skrevet eksplisitt, og sedelens byggeplass
 * nullstilles. Etterpå betyr NULL på en rad ekte «uten» for server, web og
 * gamle klienter (`rad ?? sedel` = null). Reise-rader har aldri byggeplass og
 * røres ikke. Én transaksjon; kalleren markerer sedelen endret (sync).
 * Ingen arv å løfte → no-op (false).
 */
export function loftByggeplassArv(db: LokalDb, sheetId: string, sedel: SedelKortKontekst): boolean {
  const a = sedel.byggeplass;
  if (!a) return false;
  const arver = (projectId: string | null, byggeplassId: string | null) =>
    !byggeplassId && (projectId ?? sedel.projectId) === a.projectId;
  const naa = Date.now();
  db.transaction((tx) => {
    const timer = tx
      .select({
        id: sheetTimerLocal.id,
        projectId: sheetTimerLocal.projectId,
        byggeplassId: sheetTimerLocal.byggeplassId,
        erReise: sheetTimerLocal.erReise,
      })
      .from(sheetTimerLocal)
      .where(eq(sheetTimerLocal.dagsseddelId, sheetId))
      .all();
    for (const r of timer) {
      if (r.erReise || !arver(r.projectId, r.byggeplassId)) continue;
      tx.update(sheetTimerLocal)
        .set({ byggeplassId: a.id, sistEndretLokalt: naa })
        .where(eq(sheetTimerLocal.id, r.id))
        .run();
    }
    const maskiner = tx
      .select({ id: sheetMachineLocal.id, projectId: sheetMachineLocal.projectId, byggeplassId: sheetMachineLocal.byggeplassId })
      .from(sheetMachineLocal)
      .where(eq(sheetMachineLocal.dagsseddelId, sheetId))
      .all();
    for (const m of maskiner) {
      if (!arver(m.projectId, m.byggeplassId)) continue;
      tx.update(sheetMachineLocal)
        .set({ byggeplassId: a.id, sistEndretLokalt: naa })
        .where(eq(sheetMachineLocal.id, m.id))
        .run();
    }
    // Tillegg/utlegg på prosjektkortet (2026-11-13): de arver som timer — uten
    // løft ville de hoppet til «uten byggeplass»-kortet.
    const tillegg = tx
      .select({ id: sheetTilleggLocal.id, projectId: sheetTilleggLocal.projectId, byggeplassId: sheetTilleggLocal.byggeplassId })
      .from(sheetTilleggLocal)
      .where(eq(sheetTilleggLocal.dagsseddelId, sheetId))
      .all();
    for (const r of tillegg) {
      if (!arver(r.projectId, r.byggeplassId)) continue;
      tx.update(sheetTilleggLocal).set({ byggeplassId: a.id, sistEndretLokalt: naa }).where(eq(sheetTilleggLocal.id, r.id)).run();
    }
    const utlegg = tx
      .select({ id: sheetUtleggLocal.id, projectId: sheetUtleggLocal.projectId, byggeplassId: sheetUtleggLocal.byggeplassId })
      .from(sheetUtleggLocal)
      .where(eq(sheetUtleggLocal.dagsseddelId, sheetId))
      .all();
    for (const r of utlegg) {
      if (!arver(r.projectId, r.byggeplassId)) continue;
      tx.update(sheetUtleggLocal).set({ byggeplassId: a.id, sistEndretLokalt: naa }).where(eq(sheetUtleggLocal.id, r.id)).run();
    }
    tx.update(dagsseddelLocal)
      .set({ byggeplassId: null, sistEndretLokalt: naa, syncStatus: "pending" })
      .where(eq(dagsseddelLocal.id, sheetId))
      .run();
  });
  return true;
}

/* ============================================================================
 *  ORDRE 36c-kort (Kenneth OK 2026-11-09): «Endre kort» og «Slett kort» på
 *  kortskjermen. Kortet = (prosjekt, effektiv byggeplass, underprosjekt).
 *  Rekkefølge: redigerbar → brudd-sjekk → nett → server-varer → lokal
 *  transaksjon. Feil før lokal skriving stopper uten å røre timer/maskin.
 *  Reise hører til dagen og røres ikke. Tillegg og utlegg hører til kortet
 *  (spec tillegg-utlegg-prosjektkort, B4): de flyttes og slettes med det.
 *
 *  Sammenslåing (b, «ja foreløpig»): skjer på datanivå — radene får målkortets
 *  nøkkel. Ingen egen visning; kortvisningen kan endres uten å røre dette.
 * ============================================================================ */

export type KortVare = {
  id: string;
  projectId: string;
  byggeplassId?: string | null;
  externalCostObjectId?: string | null;
  syncStatus?: "pending" | "synced" | "avvist";
  /** Punkt 7: serveren har attestert linjen (`hentMineForDato`). Låst. */
  attestert?: boolean;
};

/** Linjen finnes på server (synket, eller bare kjent fra server) → serverkall først. */
export function vareFinnesPaaServer(v: KortVare): boolean {
  return v.syncStatus !== "pending" && v.syncStatus !== "avvist";
}

export type KortInnhold = {
  /** Arbeid på kortet (reise er dagsnivå og tas ikke med). */
  timer: TimerRad[];
  /** Maskin på kortet + maskin koblet (`sheetTimerId`) til kortets timer. */
  maskin: MaskinRad[];
  varer: KortVare[];
  /** Tillegg/utlegg på kortet (B4). Mangler for én rad (`radInnhold`) = ingen. */
  tillegg?: KortLinje[];
  utlegg?: KortLinje[];
};

/** Tillegg- eller utleggrad slik kortet ser den. NULL byggeplass = arv. */
export type KortLinje = {
  id: string;
  projectId: string | null;
  byggeplassId?: string | null;
  externalCostObjectId?: string | null;
};

export function kortInnhold(args: {
  timerRader: readonly TimerRad[];
  maskinRader: readonly MaskinRad[];
  varer: readonly KortVare[];
  tilleggRader?: readonly KortLinje[];
  utleggRader?: readonly KortLinje[];
  sedel: SedelKortKontekst;
  kort: KortValg;
  reiseLonnsartId: string | null;
}): KortInnhold {
  const { sedel, kort } = args;
  const timer = raderPaaKort(args.timerRader, sedel, kort).filter(
    (r) => !erReiseRadVisning(r.erReise, r.lonnsartId, args.reiseLonnsartId),
  );
  const timerIder = new Set(timer.map((r) => r.id));
  const maskin = args.maskinRader.filter(
    (m) =>
      (m.sheetTimerId != null && timerIder.has(m.sheetTimerId)) ||
      radHorerTilKort(m, sedel, kort),
  );
  return {
    timer,
    maskin,
    varer: raderPaaKort(args.varer, sedel, kort),
    tillegg: raderPaaKort(args.tilleggRader ?? [], sedel, kort),
    utlegg: raderPaaKort(args.utleggRader ?? [], sedel, kort),
  };
}

/**
 * TILLEGG 2026-11-12 regel 1: raden eier prosjekt/byggeplass/underprosjekt.
 * Innholdet til ÉN rad = raden + maskiner og varer koblet til den
 * (`sheetTimerId`). Flytt av raden tar dem med, timer og mengde uendret.
 * Ukoblede linjer («Uten rad») blir der de er.
 */
export function radInnhold<V extends KortVare & { sheetTimerId?: string | null }>(args: {
  rad: TimerRad;
  maskinRader: readonly MaskinRad[];
  varer: readonly V[];
}): KortInnhold {
  return {
    timer: [args.rad],
    maskin: args.maskinRader.filter((m) => m.sheetTimerId === args.rad.id),
    varer: args.varer.filter((v) => v.sheetTimerId === args.rad.id),
  };
}

export type KortUtfall =
  | { utfall: "ok" }
  | { utfall: "laast" }
  | { utfall: "uendret" }
  /** w9m: nytt eller økt maskinbrudd på en jobb — parametrene til `timer.maskin.overArbeidAvvist`. */
  | { utfall: "brudd"; jobb: string; maskin: string; arbeid: string }
  | { utfall: "offline" }
  /** RETUR (33) c pkt 1: kortets tider overlapper et kort med målnøkkelen (samme regel som lagring av en rad). */
  | { utfall: "overlapp"; fra: string; til: string; annenFra: string; annenTil: string }
  /** 36c-kort-3: timer og maskin er flyttet, (noen) synkede varer ikke. `melding` = serverens avslag. */
  | { utfall: "delvis"; melding?: string }
  | { utfall: "serverFeil"; melding: string };

/**
 * Feiltekst for et utfall (i18n-nøkkel eller serverens melding); `null` = ingen
 * feil. RETUR 36c-kort-2: «offline» skal aldri gi et stille trykk.
 */
export function kortUtfallTekst(u: KortUtfall, handling: "slett" | "flytt"): string | null {
  switch (u.utfall) {
    case "ok":
    case "uendret":
      return null;
    case "brudd":
      return "timer.maskin.overArbeidAvvist";
    case "offline":
      return handling === "slett" ? "timer.kort.offlineSlett" : "timer.kort.offlineFlytt";
    case "laast":
      return "timer.detalj.laast";
    case "overlapp":
      return "timer.feil.overlapp";
    case "delvis":
      return "timer.kort.delvisFlyttet";
    case "serverFeil":
      return u.melding;
  }
}

/** RETUR (33) c pkt 1: interpolasjon til teksten — overlapp bærer tidene (som `timer.feil.overlapp` ved lagring av en rad). */
export function kortUtfallParametre(u: KortUtfall): Record<string, string> {
  if (u.utfall === "overlapp") return { fra: u.fra, til: u.til, annenFra: u.annenFra, annenTil: u.annenTil };
  if (u.utfall === "brudd") return { jobb: u.jobb, maskin: u.maskin, arbeid: u.arbeid };
  return {};
}

/**
 * RETUR 36c-kort-2: `NOT_FOUND` fra server-varen = linja finnes ikke lenger
 * der (typisk slettet i et tidligere forsøk som falt midt i løkka). Regnes som
 * lyktes, ellers sitter kortet fast. Alle andre feil stopper før lokal skriving.
 * Gjelder bare `slettKort` — ved flytt kan NOT_FOUND bety at MÅLET mangler.
 */
export function erIkkeFunnet(e: unknown): boolean {
  return (e as { data?: { code?: string } } | null)?.data?.code === "NOT_FOUND";
}

/** Dagens rader + statusen — det brudd-sjekken og redigerbar-sperren trenger. */
export type KortDag = {
  sheetId: string;
  organizationId: string;
  status: string;
  pauseMin: number;
  sedel: SedelKortKontekst;
  timerRader: readonly TimerRad[];
  maskinRader: readonly MaskinRad[];
  /** Ordre (6): reise teller ikke som arbeid i maskin-kontrollen (visnings-fallback for rader uten flagg). */
  reiseLonnsartId: string | null;
};

/**
 * RETUR (33) c pkt 1 (Kenneth 2026-11-16): «Endre kort» til en nøkkel som alt
 * har kort. Kortet beholder id-en og står som eget kort (K7) — men først
 * sjekkes tidene: overlapper en av kortets rader en rad på et kort med
 * målnøkkelen, gjelder samme regel som når en rad lagres i dag
 * (`TimerSeksjon.tsx`, `finnOverlappendeTidsrom` → sperre med
 * `timer.feil.overlapp`). Ingen ny regel. Reise er dagsnivå og tas ikke med.
 */
export function finnKortKollisjon(
  dag: KortDag,
  innhold: KortInnhold,
  til: KortValg,
): Extract<KortUtfall, { utfall: "overlapp" }> | null {
  const flyttes = new Set(innhold.timer.map((r) => r.id));
  // Uten kort-id: alle kort med målnøkkelen, uansett id.
  const andre = raderPaaKort(dag.timerRader, dag.sedel, { ...til, kortId: null }).filter(
    (r) => !flyttes.has(r.id) && !erReiseRadVisning(r.erReise, r.lonnsartId, dag.reiseLonnsartId),
  );
  for (const r of innhold.timer) {
    const annen = finnOverlappendeTidsrom(r.fraTid, r.tilTid, andre);
    if (annen && r.fraTid && r.tilTid && annen.fraTid && annen.tilTid) {
      return { utfall: "overlapp", fra: r.fraTid, til: r.tilTid, annenFra: annen.fraTid, annenTil: annen.tilTid };
    }
  }
  return null;
}

function erRedigerbar(status: string): boolean {
  return status === "draft" || status === "returned";
}

/**
 * w9m (plan § 4.4): gir endringen et NYTT eller ØKT maskinbrudd på en jobb?
 * Samme regel som serveren (`nyeEllerOkteBrudd`): førermaskiner mot jobbens
 * arbeid uten reise og uten pause; døgn-maskiner telles ikke. `til` = null:
 * kortets rader forsvinner (slett). Flyttede rader beholder kortet sitt, eller
 * får målkortets id når målet har en (som `flyttKort`).
 */
function girNyttBrudd(db: LokalDb, dag: KortDag, innhold: KortInnhold, til: KortValg | null): KortUtfall | null {
  const flyttes = new Set([...innhold.timer.map((r) => r.id), ...innhold.maskin.map((m) => m.id)]);
  type R = { id: string; kortId: string | null; projectId: string | null; externalCostObjectId: string | null; timer: number | null };
  const naa = (r: R) => ({
    kortId: r.kortId ?? null,
    projectId: r.projectId ?? dag.sedel.projectId,
    externalCostObjectId: r.externalCostObjectId ?? null,
    timer: r.timer ?? 0,
  });
  const etterpaa = (r: R) =>
    flyttes.has(r.id) && til
      ? {
          kortId: til.kortId ?? r.kortId ?? null,
          projectId: til.projectId,
          externalCostObjectId: til.ecoId,
          timer: r.timer ?? 0,
        }
      : naa(r);
  const behold = (r: { id: string }) => til !== null || !flyttes.has(r.id);
  // Ordre (6): reise er ikke arbeid (mobil-SQLite har ingen erstattede rader).
  const foer: JobbGrunnlag = {
    timer: dag.timerRader.map((r) => ({
      ...naa(r),
      erReise: erReiseRadVisning(r.erReise, r.lonnsartId, dag.reiseLonnsartId),
    })),
    maskin: dag.maskinRader.map((m) => ({ ...naa(m), id: m.id, utleieEnhet: utleieEnhetLokalt(db, m.vehicleId) })),
    pauseMin: dag.pauseMin,
  };
  const etter: JobbGrunnlag = {
    timer: dag.timerRader.filter(behold).map((r) => ({
      ...etterpaa(r),
      erReise: erReiseRadVisning(r.erReise, r.lonnsartId, dag.reiseLonnsartId),
    })),
    maskin: dag.maskinRader
      .filter(behold)
      .map((m) => ({ ...etterpaa(m), id: m.id, utleieEnhet: utleieEnhetLokalt(db, m.vehicleId) })),
    pauseMin: dag.pauseMin,
  };
  const b = nyeMaskinBrudd(foer, etter)[0];
  return b ? { utfall: "brudd", ...bruddParam(b, jobbNavnLokalt(db, b)) } : null;
}

/**
 * «Slett kort»: timer (tombstone med serverVersjon), maskin (også koblet) og
 * varer. Varer har ingen tombstone: en linje som finnes på server slettes der
 * først (`slettVare`); offline med slike linjer → «offline» uten skriving.
 * Sedelen blir stående (tom) — kalleren markerer den endret.
 */
export async function slettKort(
  db: LokalDb,
  dag: KortDag,
  innhold: KortInnhold,
  server: { erPaaNettet: boolean; slettVare: (id: string) => Promise<void> },
): Promise<KortUtfall> {
  if (!erRedigerbar(dag.status)) return { utfall: "laast" };
  const brudd = girNyttBrudd(db, dag, innhold, null);
  if (brudd) return brudd;
  const serverVarer = innhold.varer.filter(vareFinnesPaaServer);
  if (serverVarer.length > 0 && !server.erPaaNettet) return { utfall: "offline" };
  for (const v of serverVarer) {
    try {
      await server.slettVare(v.id);
    } catch (e) {
      if (erIkkeFunnet(e)) continue;
      return { utfall: "serverFeil", melding: e instanceof Error ? e.message : String(e) };
    }
  }
  slettKortLokalt(db, dag.sheetId, innhold);
  return { utfall: "ok" };
}

/** Lokal del av «Slett kort», ÉN transaksjon. Kalles etter server-varene. */
export function slettKortLokalt(db: LokalDb, sheetId: string, innhold: KortInnhold): void {
  const naa = Date.now();
  // Leses før tx (som fjernTimerRad): null = ukjent versjon → S4.
  const versjon = new Map(
    innhold.timer.map((r) => [
      r.id,
      db
        .select({ serverVersjon: sheetTimerLocal.serverVersjon })
        .from(sheetTimerLocal)
        .where(eq(sheetTimerLocal.id, r.id))
        .all()[0]?.serverVersjon ?? null,
    ]),
  );
  db.transaction((tx) => {
    for (const r of innhold.timer) {
      tx.delete(sheetTimerLocal).where(eq(sheetTimerLocal.id, r.id)).run();
      tx.insert(slettedeRaderLocal)
        .values({ radId: r.id, dagsseddelId: sheetId, radType: "timer", serverVersjon: versjon.get(r.id) ?? null, slettetVed: naa })
        .onConflictDoNothing()
        .run();
    }
    for (const m of innhold.maskin) {
      tx.delete(sheetMachineLocal).where(eq(sheetMachineLocal.id, m.id)).run();
      tx.insert(slettedeRaderLocal)
        .values({ radId: m.id, dagsseddelId: sheetId, radType: "maskin", slettetVed: naa })
        .onConflictDoNothing()
        .run();
    }
    for (const v of innhold.varer) {
      tx.delete(vareforbrukLocal).where(eq(vareforbrukLocal.id, v.id)).run();
    }
    // B4: kortets tillegg og utlegg slettes med tombstone (som rad-slett i seksjonene).
    for (const r of innhold.tillegg ?? []) {
      tx.delete(sheetTilleggLocal).where(eq(sheetTilleggLocal.id, r.id)).run();
      tx.insert(slettedeRaderLocal)
        .values({ radId: r.id, dagsseddelId: sheetId, radType: "tillegg", slettetVed: naa })
        .onConflictDoNothing()
        .run();
    }
    for (const r of innhold.utlegg ?? []) {
      tx.delete(sheetUtleggLocal).where(eq(sheetUtleggLocal.id, r.id)).run();
      tx.insert(slettedeRaderLocal)
        .values({ radId: r.id, dagsseddelId: sheetId, radType: "utlegg", slettetVed: naa })
        .onConflictDoNothing()
        .run();
    }
    // ORDRE 2026-12-08: vedlegg og køoppføringer går med linjene (ingen opplasting til en slettet linje).
    ryddVedleggOgKo(tx, "tillegg", (innhold.tillegg ?? []).map((r) => r.id));
    ryddVedleggOgKo(tx, "utlegg", (innhold.utlegg ?? []).map((r) => r.id));
  });
}

/**
 * «Endre kort»: ett mål for alle kortets rader. Timer via `flyttTimerRad`
 * (koblet maskin følger), frie maskiner via `flyttMaskinRad`. «Uten byggeplass»
 * løfter sedelens arv (`loftByggeplassArv`). Finnes målkortet, slås kortene
 * sammen (datanivå).
 *
 * 36c-kort-3: synkede varer kan først flyttes på server når server-sedelen har
 * en timer-rad på målprosjektet (RETUR 4 i `vareforbruk.oppdater`). Rekkefølge:
 * lokal flytt av timer/maskin (+ lokale varer) → push sedelen (`pushSedel`) →
 * `flyttVare` per synket vare → lokal vareflytt for hver vare server godtok.
 * Feiler push eller en vare: «delvis» — resten blir på dette kortet, og et nytt
 * «Endre kort» der flytter dem (timer-steget er da tomt).
 *
 * Kollisjonssjekken (`finnKortKollisjon`) gjelder begge kallerne: «Endre kort»
 * (hele kortet) og «Flytt raden» (én timer-rad med koblet maskin/vare).
 */
export async function flyttKort(
  db: LokalDb,
  dag: KortDag,
  innhold: KortInnhold,
  fra: KortValg,
  til: KortValg,
  server: {
    erPaaNettet: boolean;
    pushSedel: () => Promise<boolean>;
    flyttVare: (id: string, til: FlyttMaal) => Promise<void>;
  },
): Promise<KortUtfall> {
  if (!erRedigerbar(dag.status)) return { utfall: "laast" };
  // Ordre c (T12): målets id skrives på alle radene som flyttes. «Endre kort»:
  // målet bærer kildens id → id-en beholdes. «Flytt raden»: målkortets id eller
  // en ny id («Flytt til nytt kort») — da er samme nøkkel ingen no-op.
  const maalKortId = til.kortId ?? fra.kortId ?? undefined;
  if (utledetKortNokkel(fra) === utledetKortNokkel(til) && maalKortId === (fra.kortId ?? undefined)) {
    return { utfall: "uendret" };
  }
  // Spec § 11.4: fraværskortet (prosjekt `null`) flyttes ikke og er aldri mål.
  if (fra.projectId === null || til.projectId === null) return { utfall: "uendret" };
  // RETUR (33) c pkt 1 + ORDRE (35): tidskollisjon mot kort med målnøkkelen —
  // både «Endre kort» og «Flytt raden» (samme utfall, samme melding).
  const kollisjon = finnKortKollisjon(dag, innhold, til);
  if (kollisjon) return kollisjon;
  const brudd = girNyttBrudd(db, dag, innhold, til);
  if (brudd) return brudd;
  // Varer har ingen sedel-arv: kortets effektive byggeplass lagres (RETUR 4).
  const vareMaal: FlyttMaal = { projectId: til.projectId, byggeplassId: vareByggeplassForKort(til), ecoId: til.ecoId };
  const serverVarer = innhold.varer.filter(vareFinnesPaaServer);
  if (serverVarer.length > 0 && !server.erPaaNettet) return { utfall: "offline" };
  if (trengerByggeplassLoft(til, dag.sedel)) loftByggeplassArv(db, dag.sheetId, dag.sedel);
  const maal: FlyttMaal = {
    projectId: til.projectId,
    byggeplassId: lagretByggeplassForKort(til, dag.sedel),
    ecoId: til.ecoId,
  };
  const kontekst: RadKontekst = { sheetId: dag.sheetId, organizationId: dag.organizationId };
  const timerIder = new Set(innhold.timer.map((r) => r.id));
  db.transaction((tx) => {
    // tx har samme skrive-API som db; hjelperne åpner ingen egen transaksjon.
    const t = tx as unknown as LokalDb;
    for (const r of innhold.timer) flyttTimerRad(t, kontekst, r, maal);
    for (const m of innhold.maskin) {
      if (m.sheetTimerId != null && timerIder.has(m.sheetTimerId)) continue; // fulgte timer-raden
      flyttMaskinRad(t, m.id, maal);
    }
    // Bare lokale (pending/avvist) varer — de sendes med nye verdier ved sync.
    for (const v of innhold.varer) if (!vareFinnesPaaServer(v)) flyttVareLokalt(t, v.id, vareMaal);
    // B4: tillegg og utlegg følger kortet med samme lagrede verdier som timer (arv = NULL).
    const naa = Date.now();
    const felt = { projectId: maal.projectId, byggeplassId: maal.byggeplassId, externalCostObjectId: maal.ecoId, sistEndretLokalt: naa };
    for (const r of innhold.tillegg ?? []) t.update(sheetTilleggLocal).set(felt).where(eq(sheetTilleggLocal.id, r.id)).run();
    for (const r of innhold.utlegg ?? []) t.update(sheetUtleggLocal).set(felt).where(eq(sheetUtleggLocal.id, r.id)).run();
    if (maalKortId) {
      // T12: hver rad-lagring over normaliserer sedelen mens kortet er halvveis
      // flyttet (kortets nøkkel = flertallets), så en tidlig rad kan ha fått ny
      // id. Mål-id-en skrives derfor på alle flyttede rader til slutt.
      const kortId = maalKortId;
      for (const r of innhold.timer) t.update(sheetTimerLocal).set({ kortId }).where(eq(sheetTimerLocal.id, r.id)).run();
      for (const m of innhold.maskin) t.update(sheetMachineLocal).set({ kortId }).where(eq(sheetMachineLocal.id, m.id)).run();
      for (const r of innhold.tillegg ?? []) t.update(sheetTilleggLocal).set({ kortId }).where(eq(sheetTilleggLocal.id, r.id)).run();
      for (const r of innhold.utlegg ?? []) t.update(sheetUtleggLocal).set({ kortId }).where(eq(sheetUtleggLocal.id, r.id)).run();
      for (const v of innhold.varer) if (!vareFinnesPaaServer(v)) t.update(vareforbrukLocal).set({ kortId }).where(eq(vareforbrukLocal.id, v.id)).run();
    }
    // Kontrollør A1: flyttMaskinRad/flyttVareLokalt nullstiller id-en uten mål-id — utled på nytt.
    sikreLokalKortId(t, dag.sheetId);
    if (serverVarer.length > 0) {
      t.update(dagsseddelLocal)
        .set({ sistEndretLokalt: Date.now(), syncStatus: "pending" })
        .where(eq(dagsseddelLocal.id, dag.sheetId))
        .run();
    }
  });
  if (serverVarer.length === 0) return { utfall: "ok" };
  const pushet = await server.pushSedel().catch(() => false);
  if (!pushet) return { utfall: "delvis" };
  for (const v of serverVarer) {
    try {
      await server.flyttVare(v.id, vareMaal);
    } catch (e) {
      // Ikke `erIkkeFunnet` her: `oppdater` gir også NOT_FOUND når målet
      // (underprosjektet) mangler — en avvist flytt må stoppe (RETUR 36c-kort-2b).
      return { utfall: "delvis", melding: e instanceof Error ? e.message : String(e) };
    }
    // Kontrollør A1: synket vare får mål-id-en lokalt når serveren har godtatt flyttet.
    flyttVareLokalt(db, v.id, maalKortId ? { ...vareMaal, kortId: maalKortId } : vareMaal);
  }
  if (serverVarer.length > 0) sikreLokalKortId(db, dag.sheetId);
  return { utfall: "ok" };
}

/* ============================================================================
 *  Punkt 7 (Kenneth 2026-11-13): «Endre mengde» og «Slett» i vare-arket på
 *  dagsoversikten. Samme kall som kortsiden (`vareforbruk.oppdater`/`slett`)
 *  og samme lokale sletting av ventende `vareforbruk_local`. Ingen ny vei.
 * ============================================================================ */

/** Arket viser knappene bare for en redigerbar, ikke-avvist, ikke-attestert linje. */
export function kanEndreVare(v: KortVare, redigerbar: boolean): boolean {
  return redigerbar && v.syncStatus !== "avvist" && !v.attestert;
}

function feilmelding(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/**
 * Slett én varelinje. Finnes den på server, slettes den der først (offline →
 * «offline» uten skriving; NOT_FOUND = alt slettet). Ventende linje slettes
 * bare lokalt — den har aldri vært sendt.
 */
export async function slettVarelinje(
  db: LokalDb,
  v: KortVare,
  server: { erPaaNettet: boolean; slettVare: (id: string) => Promise<void> },
): Promise<KortUtfall> {
  if (vareFinnesPaaServer(v)) {
    if (!server.erPaaNettet) return { utfall: "offline" };
    try {
      await server.slettVare(v.id);
    } catch (e) {
      if (!erIkkeFunnet(e)) return { utfall: "serverFeil", melding: feilmelding(e) };
    }
  }
  db.delete(vareforbrukLocal).where(eq(vareforbrukLocal.id, v.id)).run();
  return { utfall: "ok" };
}

/**
 * Ny mengde på én varelinje. Synket linje oppdateres på server først
 * (`vareforbruk.oppdater`), deretter lokal kopi; ventende linje sendes med ny
 * mengde ved neste sync. Mengde ≤ 0 eller ugyldig → «uendret».
 */
export async function endreVareMengde(
  db: LokalDb,
  v: KortVare,
  antall: number,
  server: { erPaaNettet: boolean; oppdaterVare: (input: { id: string; antall: number }) => Promise<unknown> },
): Promise<KortUtfall> {
  if (!Number.isFinite(antall) || antall <= 0) return { utfall: "uendret" };
  if (vareFinnesPaaServer(v)) {
    if (!server.erPaaNettet) return { utfall: "offline" };
    try {
      await server.oppdaterVare({ id: v.id, antall });
    } catch (e) {
      return { utfall: "serverFeil", melding: feilmelding(e) };
    }
  }
  db.update(vareforbrukLocal)
    .set({ antall, sistEndretLokalt: Date.now() })
    .where(eq(vareforbrukLocal.id, v.id))
    .run();
  return { utfall: "ok" };
}

import { prosjektFeltFraServer, prosjektFeltTilServer } from "../utils/utenProsjektSynk";
import { eq, and, gt, gte, lte, inArray, isNull, isNotNull, notInArray, or } from "drizzle-orm";
import { finnSedlerÅSlette, radProsjektId } from "@sitedoc/shared";
import { hentDatabase } from "../db/database";
import {
  dagsseddelLocal,
  sheetTimerLocal,
  sheetTilleggLocal,
  sheetTilleggVedleggLocal,
  sheetMachineLocal,
  sheetUtleggLocal,
  sheetUtleggVedleggLocal,
  slettedeRaderLocal,
  vareforbrukLocal,
  arbeidsdagLocal,
} from "../db/schema";
import { sikreLokalKortId } from "./kortIdLokal";
import type { trpc } from "../lib/trpc";
import i18n from "../lib/i18n";
import { varsleKoen } from "../lib/koTrigger";
import { leggTilbakeUsendteLinjer, taLokaltOyeblikksbilde, type LokaltOyeblikksbilde } from "../lib/konfliktWebUsendte";
import type { LokalDb } from "./dagsforslagInput";
import { kodSynkFeil, NETTFEIL_NOKKEL, transientSynkFeil } from "../utils/synkFeil";
import { radStatusFraServer, statusEtterAvvistSending } from "../utils/radStatus";
import { korrigertAvFraKort, speilHoppedeTilleggOgMaskin, STOPPET_NOKKEL, type KortForSpeiling } from "./speilLaasteRader";

/**
 * LAG 2 (TILLEGG 1) — reise-/tid-spor på en pull-rad, ALLE valgfrie. En GAMMEL
 * server (prod uten L2-A) UTELATER feltene (undefined), en ny server sender dem
 * (kan være null). Pull-koden skiller `undefined` (mangler → bevar lokalt) fra
 * `null` (server sa eksplisitt «ingen»). Eksplisitt type så skillet ikke
 * forsvinner om den inferrerte klient-typen gjør feltene non-optional.
 */
type SporFelter = {
  erReise?: boolean | null;
  reiseRetning?: "ut" | "retur" | null;
  reiseOppmotestedId?: string | null;
  reiseKjoretidMin?: number | null;
  reiseAvstandM?: number | null;
  reiseKilde?: "matrise" | "manuell" | "overforing" | null;
  reiseRegel?: unknown;
  tidKilde?: "stempel" | "utledet" | "manuell" | null;
  // Reise under terskel (Kenneth 2026-12-08): arbeidstid-reise merket «Reise». Eldre server → undefined.
  arbeidReiseRetning?: "ut" | "retur" | null;
  // V19.9.1 (B'-2): radversjonen fra pull (`SheetTimer.updatedAt`, ISO-ms). Mangler
  // på en eldre server → undefined → lagres som null (ukjent versjon).
  updatedAt?: string;
};

/**
 * V19.9 (RETUR 1, vilkår 3) — en sedel der push-`ok` meldte at serveren HOPPET OVER
 * rader (serverraden er nyere). Speiles fra `hentMedId` etter at den synkrone
 * `anvendSvar` har kjørt. `naa` = sedelens nye `sistSynkronisert` (samme stempel).
 */
/** Prosjektkortets felt på tillegg/utlegg (2026-11-13). null = arv. */
type KortFelt = { byggeplassId: string | null; externalCostObjectId: string | null };

/**
 * Kort-id fra en server-rad (prosjektkort-kortid-spec § 4.1). Eldre server utelater feltet →
 * null her; `sikreLokalKortId` etter pull fyller det med samme regel som serveren.
 * Cast via unknown (dyp tRPC-type → TS2589).
 */
function kortIdFraServer(rad: unknown): string | null {
  return (rad as { kortId?: string | null }).kortId ?? null;
}

/**
 * Kortfeltene fra et pull-svar: serverens verdi når feltet FINNES (også null),
 * ellers den lokale (gammel server utelater feltene — mangler ≠ null).
 */
export function kortFeltFraServer(server: Partial<KortFelt>, lokal: KortFelt | undefined): KortFelt {
  return {
    byggeplassId: server.byggeplassId !== undefined ? server.byggeplassId : (lokal?.byggeplassId ?? null),
    externalCostObjectId:
      server.externalCostObjectId !== undefined
        ? server.externalCostObjectId
        : (lokal?.externalCostObjectId ?? null),
  };
}

type HoppetSpeiling = {
  sheetId: string;
  hoppedeIder: string[];
  naa: number;
  // M2 (regel 4): attestert tillegg og maskin serveren lot stå (`serverData.hoppetOverRader`).
  hoppedeTillegg?: string[];
  hoppedeMaskiner?: string[];
};
/** ORDRE 36e: per sedel-id — `sistEndretLokalt` og tombstone-id-ene payloaden bar. */
type LestVedBygg = { endret: Map<string, number>; tombstoneIder: Map<string, string[]> };

/** Rå timer-rad fra `hentMedId` (full Prisma-rad). Smal cast FØR bruk (unngår TS2589). */
type RaaTimerRad = {
  id: string;
  projectId: string | null;
  byggeplassId?: string | null;
  lonnsartId: string;
  aktivitetId: string;
  externalCostObjectId?: string | null;
  timer: number | string;
  fraTid: string | null;
  tilTid: string | null;
  beskrivelse: string | null;
  pauseMin?: number | null;
  erReise?: boolean | null;
  reiseRetning?: "ut" | "retur" | null;
  reiseOppmotestedId?: string | null;
  reiseKjoretidMin?: number | null;
  reiseAvstandM?: number | null;
  reiseKilde?: "matrise" | "manuell" | "overforing" | null;
  reiseRegel?: unknown;
  tidKilde?: "stempel" | "utledet" | "manuell" | null;
  arbeidReiseRetning?: "ut" | "retur" | null;
  updatedAt: string | Date;
};

/** Normaliser en tRPC-levert tidsverdi (streng/Date) til ISO-ms (= server_versjon-format). */
function tilIsoVersjon(v: string | Date): string {
  return typeof v === "string" ? v : new Date(v).toISOString();
}

/* ============================================================================
 *  Timer offline-sync — orkestrerer push (lokale pending → server) og pull
 *  (server-endringer → lokal) mot timer.dagsseddel.syncBatch og
 *  timer.dagsseddel.hentEndringerSiden.
 *
 *  Kalles fra TimerSyncProvider ved nett-gjenkomst, hver 30. sek aktiv-app
 *  og ved manuell pull-to-refresh.
 *
 *  Konflikthåndtering:
 *    - server-wins: hvis server returnerer "conflict", overskrives lokal
 *      med serverData og syncStatus settes til "conflict" så bruker varsles.
 *    - hvis "feilet": behold pending, increment fail-tellingen er ikke nødvendig
 *      siden vi ikke har eksponentiell backoff her — neste interval prøver igjen.
 * ============================================================================ */

type SyncResultat = {
  // `merged` = automatisk dato-kollisjon-forsoning (M1) — IKKE en konflikt.
  // Skilt fra `conflict` (server-wins, krever bruker-avklaring) så en fremtidig
  // konsument av run-telleren ikke rapporterer en merge som falsk alarm. Merk:
  // brukertallet i statusbaren kommer fra DB-status (`tellConflict`), ikke herfra
  // — merge setter `syncStatus="pending"`, så den telles aldri som konflikt der.
  push: { ok: number; merged: number; conflict: number; avvist: number; feilet: number };
  pull: { mottatt: number; slettet: number };
  feil?: string;
};

type TrpcKlient = ReturnType<typeof trpc.useUtils>["client"];

const STORAGE_KEY_SIST_SYNK = "timer_sist_synk";

/**
 * Hent sist-synkronisert ISO timestamp fra dagsseddel_local — brukes som
 * "siden"-parameter ved neste pull. Vi tar max(sistSynkronisert) som proxy
 * for "vi har sett opp til denne tidspunkten" (server returnerer serverTid
 * ved hver pull, men vi lagrer ikke en separat global state — bruk
 * dagsseddel-rader som kilde).
 */
/**
 * Synk-retur 3 (2026-12-06): status for en lokal dag som står «sendt» + avvist, gitt serverens status.
 * `undefined` = vet ikke (nettfeil) → urørt. `null` = serveren har ikke dagen → kladd.
 */
export function statusForFastlaastSending(
  lokal: { status: string | null; syncStatus: string | null },
  serverStatus: string | null | undefined,
): "draft" | "returned" | null {
  if (lokal.syncStatus !== "avvist") return null;
  return statusEtterAvvistSending(lokal.status, serverStatus);
}

async function rettFastlaasteSendinger(klient: TrpcKlient, userId: string, tidsavbruddMs: number): Promise<void> {
  const db = hentDatabase();
  if (!db) return;
  const fastlaast = db
    .select({ id: dagsseddelLocal.id, status: dagsseddelLocal.status, syncStatus: dagsseddelLocal.syncStatus })
    .from(dagsseddelLocal)
    .where(
      and(
        eq(dagsseddelLocal.userId, userId),
        eq(dagsseddelLocal.status, "sent"),
        eq(dagsseddelLocal.syncStatus, "avvist"),
      ),
    )
    .all();
  for (const sedel of fastlaast) {
    let serverStatus: string | null | undefined;
    try {
      const svar = await medTimeout(klient.timer.dagsseddel.hentMedId.query({ id: sedel.id }), tidsavbruddMs);
      serverStatus = (svar as unknown as { status?: string | null }).status;
    } catch (e) {
      const code = (e as { data?: { code?: string } } | null)?.data?.code;
      serverStatus = code === "NOT_FOUND" ? null : undefined;
    }
    const tilbake = statusForFastlaastSending(sedel, serverStatus);
    if (!tilbake) continue;
    db.update(dagsseddelLocal)
      .set({ status: tilbake })
      .where(
        and(
          eq(dagsseddelLocal.id, sedel.id),
          eq(dagsseddelLocal.status, "sent"),
          eq(dagsseddelLocal.syncStatus, "avvist"),
        ),
      )
      .run();
  }
}

function hentSistSynkronisert(userId: string): string | null {
  const db = hentDatabase();
  if (!db) return null;
  const rader = db
    .select({ sistSynkronisert: dagsseddelLocal.sistSynkronisert })
    .from(dagsseddelLocal)
    .where(eq(dagsseddelLocal.userId, userId))
    .all();
  let maks: number | null = null;
  for (const r of rader) {
    if (r.sistSynkronisert !== null && (maks === null || r.sistSynkronisert > maks)) {
      maks = r.sistSynkronisert;
    }
  }
  // Marker den lokal-globale storage hvis vi har en — for å unngå ny full-pull
  // ved fersk innlogging når lokal DB er tom
  // (For Runde 2 holder vi det enkelt: bruk maks-fra-rader)
  void STORAGE_KEY_SIST_SYNK;
  return maks ? new Date(maks).toISOString() : null;
}

/**
 * Antall pending dagssedler — eksponeres via TimerSyncProvider for badge.
 */
export function tellPending(userId: string): number {
  const db = hentDatabase();
  if (!db) return 0;
  const rader = db
    .select({ id: dagsseddelLocal.id })
    .from(dagsseddelLocal)
    .where(
      and(
        eq(dagsseddelLocal.userId, userId),
        eq(dagsseddelLocal.syncStatus, "pending"),
      ),
    )
    .all();
  return rader.length;
}

/**
 * Antall conflict dagssedler — eksponeres via TimerSyncProvider for badge.
 */
export function tellConflict(userId: string, orgId?: string | null): number {
  const db = hentDatabase();
  if (!db) return 0;
  // POST (14): med orgId → bare valgt firma (statusbar/Mer-merke). Uten →
  // firma-bredt; brukes kun av TimerSyncProvider som endringssignal.
  if (orgId === null) return 0;
  const rader = db
    .select({ id: dagsseddelLocal.id })
    .from(dagsseddelLocal)
    .where(
      and(
        eq(dagsseddelLocal.userId, userId),
        orgId ? eq(dagsseddelLocal.organizationId, orgId) : undefined,
        eq(dagsseddelLocal.syncStatus, "conflict"),
      ),
    )
    .all();
  return rader.length;
}

/**
 * Antall avviste dagssedler (SYNC-1) — permanent avvist av server, terminal.
 * Eksponeres via TimerSyncProvider for rødt statusbar-varsel.
 */
export function tellAvvist(userId: string, orgId?: string | null): number {
  const db = hentDatabase();
  if (!db) return 0;
  // POST (14): med orgId → bare valgt firma (statusbar/Mer-merke). Uten →
  // firma-bredt; brukes kun av TimerSyncProvider som endringssignal.
  if (orgId === null) return 0;
  const rader = db
    .select({ id: dagsseddelLocal.id })
    .from(dagsseddelLocal)
    .where(
      and(
        eq(dagsseddelLocal.userId, userId),
        orgId ? eq(dagsseddelLocal.organizationId, orgId) : undefined,
        eq(dagsseddelLocal.syncStatus, "avvist"),
      ),
    )
    .all();
  return rader.length;
}

/**
 * Klassifiser en kastet syncBatch-feil for gift-isolering (fiks A).
 * `400` (BAD_REQUEST/Zod) = ugyldig data klienten ikke kan rette via retry →
 * **permanent** (isoler + quarantine kun den giftige sedelen). Alt annet
 * (`401`/`403`/`5xx`/nettverk/ingen status) → **transient** (behold ALLE pending,
 * retry hele neste tick — aldri tap av gyldige timer). tRPC-klientfeil bærer
 * HTTP-status i `e.data.httpStatus`. Auth (401) er transient: token-rotasjonen
 * er passiv (`lib/trpc`), så en hard 401 stopper push til re-login, men dataene
 * blir trygt stående pending — ikke quarantine.
 */
function erPermanentFeil(e: unknown): boolean {
  const status = (e as { data?: { httpStatus?: number } } | null)?.data
    ?.httpStatus;
  return status === 400;
}

/**
 * FUNN 2026-10-05 (synk-henger): øvre grense på ETT nettkall. Uten dette kan et kall
 * som aldri settler henge `syncTimer` for alltid. Målt på test: push 22:17 committet
 * på server (200, 1 rad) men svaret nådde aldri telefonen → `await` settler aldri →
 * `syncTimer` returnerer aldri → TimerSyncProviders reentrancy-vakt (`syncerRef`,
 * nullstilt i `finally`) låser seg PERMANENT → hver 30s-tick no-op-er, ingen nye kall,
 * sedelen står `pending`. Timeouten gjør at kallet ALLTID settler (resolve eller en
 * `SynkTidsavbrudd`-reject), så `finally` kjører og neste tick prøver igjen. En timeout
 * klassifiseres som TRANSIENT (ingen httpStatus 400) → pending beholdes, push er
 * idempotent → ingen datatap, ingen endring i HVA synken gjør.
 */
export const SYNK_NETT_TIDSAVBRUDD_MS = 20 * 1000;

/** Feil kastet når et nettkall ikke settler innen tidsgrensen (transient). */
export class SynkTidsavbrudd extends Error {
  constructor(melding: string) {
    super(melding);
    this.name = "SynkTidsavbrudd";
  }
}

/**
 * Bind `p` til en øvre tidsgrense. Settler alltid: med `p`-resultatet hvis det kommer
 * først, ellers en `SynkTidsavbrudd`-reject. `clearTimeout` i begge grener så en løst
 * promise ikke etterlater en hengende timer. Det underliggende kallet avbrytes IKKE
 * (fetch har ingen abort her) — men resultatet forkastes når timeouten vant, og
 * serveren er idempotent, så en sen ankomst er ufarlig.
 */
function medTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new SynkTidsavbrudd(i18n.t("timer.sync.tidsavbrudd"))),
      ms,
    );
    p.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e as Error);
      },
    );
  });
}

/**
 * Hovedinngang: push pending → pull server-endringer.
 * Returnerer telling som UI kan vise.
 */
export async function syncTimer(
  klient: TrpcKlient,
  userId: string,
  // FUNN 2026-10-05: øvre grense pr. nettkall (default prod-verdi; testen injiserer
  // en liten verdi for å bevise at et hengende kall ikke lenger henger synken).
  tidsavbruddMs: number = SYNK_NETT_TIDSAVBRUDD_MS,
  // Kenneth-vedtak 2026-10-09: timer følger «Mitt firma». Sendes som organizationId på
  // PULL (hentEndringerSiden). PUSH bruker hver sedels egen org (robust mot firma-bytte).
  // Utelatt (eldre kall) → serveren faller tilbake til brukerens medlemskap (bakoverkompat).
  firmaId?: string,
): Promise<SyncResultat> {
  return kjorTimerSync(klient, userId, tidsavbruddMs, firmaId, null);
}

/**
 * 36c-kort-3: push ÉN sedel nå (samme push-vei som `syncTimer`, uten pull) og
 * si om den ble `synced`. «Endre kort» trenger server-sedelens timer-rad på
 * målprosjektet før synkede varer kan flyttes (`vareforbruk.oppdater`).
 * Sedelen må være `pending`; ellers sendes ingenting og svaret er dagens status.
 */
export async function pushEnSedel(
  klient: TrpcKlient,
  userId: string,
  sheetId: string,
  firmaId?: string,
  tidsavbruddMs: number = SYNK_NETT_TIDSAVBRUDD_MS,
): Promise<boolean> {
  await kjorTimerSync(klient, userId, tidsavbruddMs, firmaId, sheetId);
  const db = hentDatabase();
  if (!db) return false;
  const sedel = db.select().from(dagsseddelLocal).where(eq(dagsseddelLocal.id, sheetId)).all()[0];
  return sedel?.syncStatus === "synced";
}

/**
 * F1 (2026-11-13) — redning av foreldreløse utlegg. Før F1 re-nøklet ikke
 * `forsonSedelIdentitet` `sheet_utlegg_local`; utlegg ble stående på en sedel-id
 * som ikke lenger har noe hode, og ble aldri pushet.
 *
 * Koblingen gammel id → ny id lagres ingen steder. Den ENESTE gjenværende sporet
 * er `arbeidsdag_local.generert_dagsseddel_id` (ble heller ikke re-nøklet før F1):
 * den peker fortsatt på gammel id og bærer (userId, dato). Server har én sedel pr.
 * (userId, dato) (`DailySheet @@unique([userId, dato])`), så den lokale sedelen på
 * samme (userId, dato) er målet. Flytter KUN når koblingen er entydig (én dato,
 * nøyaktig én lokal sedel); ellers står utlegget urørt — ingen gjetting.
 * Rekkevidde: GPS-dager (manuell dag setter ikke pekeren), utlegg på dagens
 * start-sedel, og arbeidsdager som ikke er ryddet (14 døgn, `RYDD_ETTER_MS`).
 * En synket mål-sedel settes `pending` så utlegget pushes (og pull ikke erstatter
 * radene med serverens sett). Returnerer antall flyttede utlegg.
 */
export function reddForeldreloseUtlegg(db: LokalDb, userId: string, naa: number): number {
  const sedelIder = new Set(
    db.select({ id: dagsseddelLocal.id }).from(dagsseddelLocal).all().map((r) => r.id),
  );
  const foreldrelose = [
    ...new Set(
      db
        .select({ dagsseddelId: sheetUtleggLocal.dagsseddelId })
        .from(sheetUtleggLocal)
        .all()
        .map((r) => r.dagsseddelId),
    ),
  ].filter((id) => !sedelIder.has(id));

  let flyttet = 0;
  for (const gammelId of foreldrelose) {
    const dager = db
      .select({ dato: arbeidsdagLocal.dato })
      .from(arbeidsdagLocal)
      .where(
        and(
          eq(arbeidsdagLocal.generertDagsseddelId, gammelId),
          eq(arbeidsdagLocal.userId, userId),
        ),
      )
      .all();
    const datoer = [...new Set(dager.map((d) => d.dato))];
    if (datoer.length !== 1) continue;
    const kandidater = db
      .select({ id: dagsseddelLocal.id, syncStatus: dagsseddelLocal.syncStatus })
      .from(dagsseddelLocal)
      .where(and(eq(dagsseddelLocal.userId, userId), eq(dagsseddelLocal.dato, datoer[0])))
      .all();
    if (kandidater.length !== 1) continue;
    const maal = kandidater[0];
    const antall = db
      .select({ id: sheetUtleggLocal.id })
      .from(sheetUtleggLocal)
      .where(eq(sheetUtleggLocal.dagsseddelId, gammelId))
      .all().length;
    db.transaction((tx) => {
      tx.update(sheetUtleggLocal)
        .set({ dagsseddelId: maal.id })
        .where(eq(sheetUtleggLocal.dagsseddelId, gammelId))
        .run();
      tx.update(arbeidsdagLocal)
        .set({ generertDagsseddelId: maal.id })
        .where(eq(arbeidsdagLocal.generertDagsseddelId, gammelId))
        .run();
      if (maal.syncStatus === "synced") {
        tx.update(dagsseddelLocal)
          .set({ syncStatus: "pending", sistEndretLokalt: naa })
          .where(eq(dagsseddelLocal.id, maal.id))
          .run();
      }
    });
    flyttet += antall;
  }
  return flyttet;
}

/** Felles kropp. `kunSedelId` ≠ null: push bare den sedelen, og ingen pull. */
async function kjorTimerSync(
  klient: TrpcKlient,
  userId: string,
  tidsavbruddMs: number,
  firmaId: string | undefined,
  kunSedelId: string | null,
): Promise<SyncResultat> {
  const db = hentDatabase();
  if (!db) {
    return { push: { ok: 0, merged: 0, conflict: 0, avvist: 0, feilet: 0 }, pull: { mottatt: 0, slettet: 0 } };
  }

  const resultat: SyncResultat = {
    push: { ok: 0, merged: 0, conflict: 0, avvist: 0, feilet: 0 },
    pull: { mottatt: 0, slettet: 0 },
  };
  // ORDRE 36e (pkt. 1c): kjøringens start — pull-vakten under beskytter timer-
  // rader skrevet MENS denne kjøringen pågår.
  const kjoringStartet = Date.now();

  // Forson lokal sedel-identitet mot server-identiteten (2026-07-11).
  // Synk-identitet er clientUuid = lokal `id`. Når en lokal sedel har en ANNEN
  // id enn den serveren bruker for samme (userId, dato) — offline-opprettet med
  // egen clientUuid, eller kollisjon — flyttes arbeiderens rader til `tilId`
  // (aldri mist data), og sedelhodet re-nøkles til `tilId`. Finnes `tilId`
  // allerede lokalt (server-sedelen er pullet fra før), merges radene inn og
  // dublett-hodet slettes. Brukes av M1 (conflict) og M2 (pull-guard).
  const forsonSedelIdentitet = (fraId: string, tilId: string): void => {
    if (fraId === tilId) return;
    // F1 (2026-11-13): alt i ÉN transaksjon — en avbrutt forsoning skal aldri
    // etterlate halvparten av radene på en id som ikke lenger har noe hode.
    db.transaction((tx) => {
      // Flytt arbeiderens rader til mål-identiteten. Rad-id er globalt unike
      // (uuid) → ingen PK-kollisjon med målets egne rader.
      tx.update(sheetTimerLocal)
        .set({ dagsseddelId: tilId })
        .where(eq(sheetTimerLocal.dagsseddelId, fraId))
        .run();
      tx.update(sheetTilleggLocal)
        .set({ dagsseddelId: tilId })
        .where(eq(sheetTilleggLocal.dagsseddelId, fraId))
        .run();
      tx.update(sheetMachineLocal)
        .set({ dagsseddelId: tilId })
        .where(eq(sheetMachineLocal.dagsseddelId, fraId))
        .run();
      // S-A: flytt tombstones med, så slette-intensjonen følger den re-nøklede
      // sedelen og propagerer på neste push (i stedet for å bli foreldreløs).
      tx.update(slettedeRaderLocal)
        .set({ dagsseddelId: tilId })
        .where(eq(slettedeRaderLocal.dagsseddelId, fraId))
        .run();
      // Prosjektkort L3: vareforbruk ført fra kortet følger sedelen (sendes med dagsseddelId).
      tx.update(vareforbrukLocal).set({ sheetId: tilId }).where(eq(vareforbrukLocal.sheetId, fraId)).run();
      // F1 (2026-11-13): utlegg følger sedelen. Manglet før → utlegg ble stående
      // på gammel id og ble aldri pushet (datatap). Vedlegg (`sheet_utlegg_vedlegg_local`,
      // `sheet_tillegg_vedlegg_local`) og opplastingskøen peker på RAD-id, som ikke
      // endres her → de følger raden uten egen omnøkling.
      tx.update(sheetUtleggLocal)
        .set({ dagsseddelId: tilId })
        .where(eq(sheetUtleggLocal.dagsseddelId, fraId))
        .run();
      // F1: arbeidsdagens (svake) peker til sedelen den genererte følger også, så
      // koblingen dag → sedel ikke peker på en id som ikke finnes.
      tx.update(arbeidsdagLocal)
        .set({ generertDagsseddelId: tilId })
        .where(eq(arbeidsdagLocal.generertDagsseddelId, fraId))
        .run();
      const maalFinnes = tx
        .select({ id: dagsseddelLocal.id })
        .from(dagsseddelLocal)
        .where(eq(dagsseddelLocal.id, tilId))
        .all()[0];
      if (maalFinnes) {
        // Mål-sedelen finnes: radene er flyttet over — fjern dublett-hodet.
        tx.delete(dagsseddelLocal).where(eq(dagsseddelLocal.id, fraId)).run();
      } else {
        // Re-nøkle sedelhodet til mål-identiteten (behold alle felt).
        tx.update(dagsseddelLocal)
          .set({ id: tilId })
          .where(eq(dagsseddelLocal.id, fraId))
          .run();
      }
    });
  };

  // V19.9.8 (B'-4) — etter push-`ok`/`conflict-overlapp`: skriv radversjonen
  // (`updatedAt`) serveren leste tilbake for radene som FAKTISK ble skrevet, og
  // restemple dem som synket. Gjelder KUN `serverData.rader` — `hoppetOver` RØRES
  // ALDRI (serverraden der er nyere; telefonens stale kopi henter versjon + innhold
  // ved neste pull). Restemplingen setter `sistEndretLokalt = naa` KUN for rader som
  // ikke ble endret ETTER payloaden ble bygget (`sistEndretLokalt <= byggetVed`) —
  // en rad brukeren rørte mid-push beholder sitt nyere stempel og pushes på nytt.
  // 🔴 Aldri sett versjon på en rad hvis innholdet ikke ble lagret (hoppetOver/feil).
  const skrivRadVersjoner = (
    dagsseddelId: string,
    rader: ReadonlyArray<{ id: string; updatedAt: string; kortId?: string | null }> | undefined,
    naa: number,
    byggetVed: number,
  ) => {
    if (!rader || rader.length === 0) return;
    for (const rad of rader) {
      db.update(sheetTimerLocal)
        // Kort-id: serverens løste id (regel 1–3) når svaret bærer den; eldre server → urørt.
        .set({ serverVersjon: rad.updatedAt, ...(rad.kortId !== undefined ? { kortId: rad.kortId } : {}) })
        .where(
          and(
            eq(sheetTimerLocal.id, rad.id),
            eq(sheetTimerLocal.dagsseddelId, dagsseddelId),
          ),
        )
        .run();
    }
    // Restemple i én batch: kun skrevne rader som ikke er rørt etter byggetVed.
    db.update(sheetTimerLocal)
      .set({ sistEndretLokalt: naa })
      .where(
        and(
          eq(sheetTimerLocal.dagsseddelId, dagsseddelId),
          inArray(
            sheetTimerLocal.id,
            rader.map((rad) => rad.id),
          ),
          lte(sheetTimerLocal.sistEndretLokalt, byggetVed),
        ),
      )
      .run();
  };

  // Anvend syncBatch-resultater på lokal DB + oppdater tellere. Delt mellom
  // normal batch-send og per-item-fallback (gift-isolering ved permanent feil).
  // `byggetVed` = tidspunktet payloaden ble lest (før mutate) — styrer rad-
  // restemplingen (V19.9.8), så en mid-push-redigering ikke stemples som synket.
  // ORDRE 36e (pkt. 1): `lest` = hva payloaden faktisk bar — sedelens
  // `sistEndretLokalt` slik den ble lest, og tombstone-id-ene som ble sendt. En
  // sedel endret MENS pushen var i luften (f.eks. «Bekreft dag») forblir pending,
  // ellers erstatter pullen i samme kjøring radene med serverens og nye rader
  // forsvinner stille. Sammenligner stempel mot stempel (ingen klokke-avhengighet).
  const anvendSvar = (
    svar: Awaited<ReturnType<typeof klient.timer.dagsseddel.syncBatch.mutate>>,
    naa: number,
    byggetVed: number,
    lest: LestVedBygg,
  ): HoppetSpeiling[] => {
    // V19.9 (RETUR 1, vilkår 3): sedler der serveren HOPPET OVER rader (serverraden
    // er nyere). Delta-pullen henter dem ikke (hodets updatedAt er bumpet, men
    // sistSynkronisert er satt til naa her → cursoren forbi). Samles og speiles via
    // hentMedId ETTER denne (synkrone) funksjonen, i async-kalleren.
    const speilinger: HoppetSpeiling[] = [];
    for (const r of svar.resultater) {
      if (r.resultat === "ok" && r.serverData) {
        const naaEndret = db
          .select({ sistEndretLokalt: dagsseddelLocal.sistEndretLokalt })
          .from(dagsseddelLocal)
          .where(eq(dagsseddelLocal.id, r.clientUuid))
          .all()[0]?.sistEndretLokalt;
        const endretUnderPush = naaEndret !== lest.endret.get(r.clientUuid);
        db.update(dagsseddelLocal)
          .set({
            syncStatus: endretUnderPush ? "pending" : "synced",
            status: r.serverData.status,
            lederKommentar: r.serverData.lederKommentar,
            attestertVed: r.serverData.attestertVed,
            feilmelding: null,
            sistSynkronisert: naa,
          })
          .where(eq(dagsseddelLocal.id, r.clientUuid))
          .run();
        // V19.9.8: skriv versjon for skrevne rader (ikke hoppetOver) + restemple.
        skrivRadVersjoner(r.clientUuid, r.serverData.rader, naa, byggetVed);
        // Plan A: linjene payloaden bar, finnes nå på serveren. En linje opprettet eller
        // endret under pushen (stempel > byggetVed) merkes ikke — den sendes neste gang.
        // RETUR 2 D: linjene serveren hoppet over (`hoppetOverRader`) er ikke skrevet — en ny
        // linje serveren stoppet, står med paaServer = false, så speilingen kan si fra om den.
        const hoppedeRader = (r.serverData as { hoppetOverRader?: { tillegg?: string[]; maskin?: string[] } })
          .hoppetOverRader;
        const hoppedeTillegg = hoppedeRader?.tillegg ?? [];
        const hoppedeMaskiner = hoppedeRader?.maskin ?? [];
        for (const [tabell, hoppede] of [
          [sheetTilleggLocal, hoppedeTillegg],
          [sheetUtleggLocal, []],
          [sheetMachineLocal, hoppedeMaskiner],
        ] as const) {
          db.update(tabell)
            .set({ paaServer: true })
            .where(
              and(
                eq(tabell.dagsseddelId, r.clientUuid),
                lte(tabell.sistEndretLokalt, byggetVed),
                ...(hoppede.length > 0 ? [notInArray(tabell.id, [...hoppede])] : []),
              ),
            )
            .run();
        }
        // M2 DIAGNOSE (regel 5): serveren satte returnerte linjer til «pending» da dagen ble sendt
        // (`nullstillReturnerte`, synken og `send`). Delta-pullen henter aldri dagen telefonen selv
        // sendte (sistSynkronisert = nå), så telefonen gjør det samme her — ellers henger «Returnert».
        // En sendt dag har aldri returnerte linjer på serveren. Hoppede linjer speiles under.
        if (r.serverData.status === "sent") {
          for (const tabell of [sheetTimerLocal, sheetTilleggLocal, sheetMachineLocal] as const) {
            db.update(tabell)
              .set({ attestertStatus: "pending" })
              .where(and(eq(tabell.dagsseddelId, r.clientUuid), eq(tabell.attestertStatus, "returnert")))
              .run();
          }
        }
        // V19.9 (RETUR 1, vilkår 3): hoppede rader må speiles fra serveren (ellers
        // står telefonen med stale innhold + stale versjon → neste redigering gir R4).
        if (
          (r.serverData.hoppetOver && r.serverData.hoppetOver.length > 0) ||
          hoppedeTillegg.length + hoppedeMaskiner.length > 0
        ) {
          speilinger.push({
            sheetId: r.clientUuid,
            hoppedeIder: r.serverData.hoppetOver ?? [],
            naa,
            hoppedeTillegg,
            hoppedeMaskiner,
          });
        }
        // S-A KRAV 3: sedelen er bekreftet synket — server har kjørt deleteMany
        // på de sendte slettedeIder. Rydd tombstones for sedelen KUN her (ikke
        // conflict/avvist/feilet). deleteMany er idempotent → en tapt rydding
        // (partiell batch) er trygg, tombstonen re-sendes bare neste tick.
        // ORDRE 36e: kun tombstones payloaden bar — en sletting gjort under pushen
        // er ikke sendt og må leve til neste push (ellers gjenoppstår raden).
        const sendte = lest.tombstoneIder.get(r.clientUuid) ?? [];
        if (sendte.length > 0) {
          db.delete(slettedeRaderLocal)
            .where(
              and(
                eq(slettedeRaderLocal.dagsseddelId, r.clientUuid),
                inArray(slettedeRaderLocal.radId, sendte),
              ),
            )
            .run();
        }
        resultat.push.ok++;
      } else if (r.resultat === "conflict" && r.serverData) {
        // V19-B (B-1): serveren sender nå EKSPLISITT `aarsak` på conflict (V19-A,
        // A-2) — mobilen gjetter ikke lenger fra identitet (M3). Fire utfall:
        //   "overlapp"      → forslaget er lagret på server (sheet_timer urørt).
        //                     Omnøkle som i dag (M14, ufarlig), men sett `conflict`
        //                     (IKKE pending) → ingen push av rader. Arbeideren
        //                     velger i sammenligningen (B-3). konflikt++.
        //   "dato_kollisjon"→ dagens S2-merge: omnøkle + `pending` → additiv re-push
        //                     (V19.4, rader uten overlapp slås sammen). merged++.
        //   "laast"/"nyere" → server-wins som i dag: `conflict`, radene beholdes
        //                     lokalt (M8), lesevisning/retur-vei.
        //   ukjent verdi    → behandles som "laast" (konservativt, ingen auto-merge).
        //   feltet MANGLER  → gammel server (pre-V19-A): fall tilbake til dagens
        //                     identitets-diskriminator (ulik id = dato_kollisjon-
        //                     merge, lik id = server-wins) så en pre-V19-A-server
        //                     ikke regresjonerer til conflict på en ren merge.
        const serverClientUuid = r.serverData.clientUuid;
        const ulikIdentitet = !!serverClientUuid && serverClientUuid !== r.clientUuid;
        const raaAarsak = r.aarsak;
        let aarsak: "overlapp" | "dato_kollisjon" | "laast" | "nyere";
        if (
          raaAarsak === "overlapp" ||
          raaAarsak === "dato_kollisjon" ||
          raaAarsak === "laast" ||
          raaAarsak === "nyere"
        ) {
          aarsak = raaAarsak;
        } else if (raaAarsak === undefined) {
          aarsak = ulikIdentitet ? "dato_kollisjon" : "laast";
        } else {
          aarsak = "laast";
        }

        // Omnøkling trengs når serveren oppga en annen identitet (S2/A-1a). M14:
        // flytter kun id-en, rører ikke syncStatus — trygt for alle årsaker.
        const målId = ulikIdentitet ? serverClientUuid! : r.clientUuid;
        if (ulikIdentitet) {
          forsonSedelIdentitet(r.clientUuid, serverClientUuid!);
        }

        if (aarsak === "dato_kollisjon") {
          // Automatisk sammenslåing — ikke en konflikt. `pending` → radene sendes
          // inn på server-sedelen neste tick. Egen teller (merged) så run-resultatet
          // ikke rapporterer falsk alarm. Statusbaren (DB-basert) viser «venter».
          db.update(dagsseddelLocal)
            .set({
              syncStatus: "pending",
              konfliktAarsak: null,
              status: r.serverData.status,
              lederKommentar: r.serverData.lederKommentar,
              attestertVed: r.serverData.attestertVed,
              // Beskriver det som ALT har skjedd (automatisk forsoning). Klienten
              // eier brukerkopien via i18n; `r.feilmelding ??` er vern mot en
              // fremtidig server-variant.
              feilmelding: r.feilmelding ?? i18n.t("timer.sync.slattSammen"),
              sistSynkronisert: naa,
            })
            .where(eq(dagsseddelLocal.id, målId))
            .run();
          resultat.push.merged++;
        } else {
          // "overlapp" | "laast" | "nyere" → conflict. Radene beholdes lokalt (M8
          // beskytter dem på pull). konfliktAarsak lagres så pull-vakten (B-3b) kan
          // slippe en overlapp-konflikt når valget er tatt på PC — og ALDRI en
          // laast/nyere. For overlapp eier klienten brukerkopien (overlappKonflikt);
          // for laast/nyere brancher banneret på `status` (datatap-ordre 2026-09-30).
          db.update(dagsseddelLocal)
            .set({
              syncStatus: "conflict",
              konfliktAarsak: aarsak,
              status: r.serverData.status,
              lederKommentar: r.serverData.lederKommentar,
              attestertVed: r.serverData.attestertVed,
              feilmelding:
                aarsak === "overlapp"
                  ? i18n.t("timer.sync.pcOgsaEndret")
                  : (r.feilmelding ?? null),
              // Telefontest A funn 1: `skrevet: false` = serveren skrev ingenting fra
              // pushen (heller ikke tillegg/utlegg/maskin). Sist-synket står da, så
              // forsoningen ser hvilke linjer som aldri ble sendt. Mangler feltet
              // (eldre server) → som før.
              ...(r.serverData.skrevet === false ? {} : { sistSynkronisert: naa }),
            })
            .where(eq(dagsseddelLocal.id, målId))
            .run();
          resultat.push.conflict++;
          // V19.9.8 (B'-4): ved overlapp-conflict ER de uomstridte radene skrevet på
          // server (`serverData.rader`); skriv deres versjon + restemple (samme regel
          // som `ok`). laast/nyere skrev ingenting (rader tomt/undefined → no-op).
          if (aarsak === "overlapp") {
            skrivRadVersjoner(målId, r.serverData.rader, naa, byggetVed);
          }
          // B-2: statusbaren plukker opp conflict (tellConflict), og sedelens banner
          // ([id].tsx) viser overlapp-teksten + knapp til sammenligningen. Et ekte
          // OS-push-varsel krever `expo-notifications` (ikke installert) — flagget
          // til orkestrator; surfacingen er statusbar + banner.
        }
      } else if (r.resultat === "avvist") {
        // SYNC-1: permanent avvisning — terminal. Raden forlater pending
        // (stopper retry) og settes til "avvist" så [id].tsx + statusbar viser
        // rødt banner med feilmeldingen. Arbeideren må rette (redigering setter
        // syncStatus tilbake til "pending") eller slette sedelen.
        // M1 (B90 ja, plan § 3.3): en avvist SENDING står ikke som «sendt» — dagen går tilbake til
        // serverens status (ny dag → kladd), så arbeideren kan rette den og sende på nytt. Eldre
        // server uten `serverStatus` → status urørt (som før).
        const tilbake = statusEtterAvvistSending(
          db
            .select({ status: dagsseddelLocal.status })
            .from(dagsseddelLocal)
            .where(eq(dagsseddelLocal.id, r.clientUuid))
            .all()[0]?.status,
          (r as { serverStatus?: string | null }).serverStatus,
        );
        db.update(dagsseddelLocal)
          .set({
            syncStatus: "avvist",
            feilmelding: kodSynkFeil(r, "Avvist av server"),
            sistSynkronisert: naa,
            ...(tilbake ? { status: tilbake } : {}),
          })
          .where(eq(dagsseddelLocal.id, r.clientUuid))
          .run();
        resultat.push.avvist++;
      } else {
        // "feilet" — transient, behold pending, lagre feilmelding, retry neste tick
        db.update(dagsseddelLocal)
          .set({ feilmelding: kodSynkFeil(r, "Ukjent feil") })
          .where(eq(dagsseddelLocal.id, r.clientUuid))
          .run();
        resultat.push.feilet++;
      }
    }
    return speilinger;
  };

  // V19.9 (RETUR 1, vilkår 3) — hent serverens kort og speil KUN de hoppede radene:
  // serverens innhold + `server_versjon = updatedAt` + `sistEndretLokalt = naa`
  // (= sedelens sistSynkronisert). En rad som er borte på serveren (R8, slettet på PC)
  // slettes lokalt. Feiler hentingen/timeouten: restemple de hoppede radene til `naa`
  // (neste push → `endretLokalt = false` → R3, ingen falsk konflikt) UTEN å røre
  // server_versjon, og la neste `ok` med hoppetOver prøve speilingen igjen.
  const speilHoppedeRader = async (speilinger: HoppetSpeiling[]): Promise<void> => {
    for (const sp of speilinger) {
      const hoppedeTillegg = sp.hoppedeTillegg ?? [];
      const hoppedeMaskiner = sp.hoppedeMaskiner ?? [];
      if (sp.hoppedeIder.length + hoppedeTillegg.length + hoppedeMaskiner.length === 0) continue;
      try {
        const kort = await medTimeout(
          klient.timer.dagsseddel.hentMedId.query({ id: sp.sheetId }),
          tidsavbruddMs,
        );
        // M2: tillegg og maskin serveren lot stå — speil serverens linje (status, innhold, merke).
        let ikkeLagret = speilHoppedeTilleggOgMaskin(db, sp, kort as unknown as KortForSpeiling);
        const korrigeringer = (kort as unknown as KortForSpeiling).korrigeringer;
        const serverRader = (kort as { timer: RaaTimerRad[] }).timer;
        const serverById = new Map(serverRader.map((t) => [t.id, t]));
        for (const id of sp.hoppedeIder) {
          const s = serverById.get(id);
          if (!s) {
            // R8: raden er slettet på PC → slett lokalt. RETUR 2 D: en rad uten serverversjon var
            // ny på telefonen — serveren stoppet den (stengt kort, B118), og arbeideren skal se det.
            const lokalRad = db
              .select({ serverVersjon: sheetTimerLocal.serverVersjon })
              .from(sheetTimerLocal)
              .where(and(eq(sheetTimerLocal.id, id), eq(sheetTimerLocal.dagsseddelId, sp.sheetId)))
              .all()[0];
            if (lokalRad && !lokalRad.serverVersjon) ikkeLagret++;
            db.delete(sheetTimerLocal)
              .where(
                and(
                  eq(sheetTimerLocal.id, id),
                  eq(sheetTimerLocal.dagsseddelId, sp.sheetId),
                ),
              )
              .run();
            continue;
          }
          // Erstatt lokal rad med serverens autoritative innhold + versjon + stempel.
          const reiseRegel =
            s.reiseRegel == null
              ? null
              : typeof s.reiseRegel === "string"
                ? s.reiseRegel
                : JSON.stringify(s.reiseRegel);
          db.delete(sheetTimerLocal).where(eq(sheetTimerLocal.id, id)).run();
          db.insert(sheetTimerLocal)
            .values({
              id: s.id,
              dagsseddelId: sp.sheetId,
              // Fraværskortet (spec § 11.3): hoppet rad uten prosjekt står uten prosjekt.
              ...prosjektFeltFraServer(
                { projectId: s.projectId ?? "", utenProsjekt: (s as { utenProsjekt?: boolean | null }).utenProsjekt },
                "",
              ),
              byggeplassId: s.byggeplassId ?? null,
              lonnsartId: s.lonnsartId,
              aktivitetId: s.aktivitetId,
              externalCostObjectId: s.externalCostObjectId ?? null,
              // Kort-id: V19.9 — hoppet rad står med serverens lagrede id.
              kortId: kortIdFraServer(s),
              timer: Number(s.timer),
              fraTid: s.fraTid ?? null,
              tilTid: s.tilTid ?? null,
              beskrivelse: s.beskrivelse ?? null,
              pauseMin: s.pauseMin ?? 0,
              erReise: s.erReise ?? null,
              reiseRetning: s.reiseRetning ?? null,
              reiseOppmotestedId: s.reiseOppmotestedId ?? null,
              reiseKjoretidMin: s.reiseKjoretidMin ?? null,
              reiseAvstandM: s.reiseAvstandM ?? null,
              reiseKilde: s.reiseKilde ?? null,
              reiseRegel,
              tidKilde: s.tidKilde ?? null,
              arbeidReiseRetning: s.arbeidReiseRetning ?? null,
              serverVersjon: tilIsoVersjon(s.updatedAt),
              // M2: linjas status og «Korrigert av» fra serverens kort.
              ...radStatusFraServer({
                attestertStatus: (s as { attestertStatus?: string }).attestertStatus,
                korrigertAv: korrigertAvFraKort(korrigeringer?.timer?.[s.id]),
              }),
              sistEndretLokalt: sp.naa,
            })
            .run();
        }
        // RETUR 2 D (aldri stille tap): samme melding som PC gir for ny linje på stengt kort
        // (`krevNyLinjeKortAapen`), i dagens eksisterende melding-felt (gult banner på prosjektkortet).
        if (ikkeLagret > 0) {
          db.update(dagsseddelLocal)
            .set({ feilmelding: kodSynkFeil({ feilNokkel: STOPPET_NOKKEL }, i18n.t(STOPPET_NOKKEL)) })
            .where(eq(dagsseddelLocal.id, sp.sheetId))
            .run();
        }
      } catch {
        // Henting/timeout feilet: restemple hoppede rader (endretLokalt=false → R3
        // neste push) UTEN å røre server_versjon. Neste `ok` med hoppetOver prøver igjen.
        // M2: hoppede tillegg/maskin står som de er til neste synk eller pull.
        for (const id of sp.hoppedeIder) {
          db.update(sheetTimerLocal)
            .set({ sistEndretLokalt: sp.naa })
            .where(
              and(
                eq(sheetTimerLocal.id, id),
                eq(sheetTimerLocal.dagsseddelId, sp.sheetId),
              ),
            )
            .run();
        }
      }
    }
  };

  // F1 (2026-11-13): redd utlegg som eldre app-versjoner lot ligge igjen på en
  // forsonet (borte) sedel-id, FØR push-utvalget — så den reddede sedelen er med.
  if (kunSedelId === null) reddForeldreloseUtlegg(db, userId, Date.now());

  // M2 + M1 RETUR 3 (Kenneth 2026-12-02 «Vi mangler dette på telefon»; M2 «status vises fra siste
  // synk»): pull-markøren leses FØR pushen. Push-ok stempler sedelen med telefonens `Date.now()`
  // (`sistSynkronisert` er også «siste godtatte push», `harUsendteLinjer` i forsoningSpeil.ts), og
  // høyeste stempel er markøren — lest etter pushen gikk den forbi serverens `updatedAt` for dagene
  // pushen nettopp skrev, og for det attestanten endret mellom forrige pull og pushen. Med markøren
  // fra før henter pullen (`updatedAt > markør`) dem, med alt serveren satte i samme push
  // (linjestatus, kort-id, «Korrigert av»), og stempler dem med serverens tid.
  const markorFoerPush = hentSistSynkronisert(userId);

  /* ---------------- PUSH: lokale pending → server ----------------- */
  const pendingSedler = db
    .select()
    .from(dagsseddelLocal)
    .where(
      and(
        eq(dagsseddelLocal.userId, userId),
        eq(dagsseddelLocal.syncStatus, "pending"),
        kunSedelId ? eq(dagsseddelLocal.id, kunSedelId) : undefined,
      ),
    )
    .all();

  if (pendingSedler.length > 0) {
    // POST (14): grupper pr. firma FØR oppdeling i batcher à 100 (server-grense).
    // Serveren lagrer hele batchen på `organizationId` — en blandet batch etter
    // firmabytte ville lagt sedel fra firma A på firma B.
    const batches = delPendingIBatcher(pendingSedler);

    for (const batch of batches) {
      // V19.9.8 (B'-4): tidspunktet payloaden LESES — styrer rad-restemplingen i
      // anvendSvar (en rad endret etter dette stemplet pushes på nytt, ikke synket).
      const byggetVed = Date.now();
      const lest: LestVedBygg = {
        endret: new Map(batch.map((sedel) => [sedel.id, sedel.sistEndretLokalt])),
        tombstoneIder: new Map(),
      };
      const sedlerMedRader = batch.map((sedel) => {
        // Kort-id (spec § 4.1): sedelens rader gyldige (K1–K4, K6) før de leses til payload.
        sikreLokalKortId(db, sedel.id);
        const timer = db
          .select()
          .from(sheetTimerLocal)
          .where(eq(sheetTimerLocal.dagsseddelId, sedel.id))
          .all();
        const tillegg = db
          .select()
          .from(sheetTilleggLocal)
          .where(eq(sheetTilleggLocal.dagsseddelId, sedel.id))
          .all();
        // Runde 8: koblingen sendes bare når timeraden finnes på sedelen i samme prosjekt —
        // ellers avviser serveren hele synken; utelatt felt = serveren beholder sin kobling.
        const timerProsjekt = new Map(timer.map((t) => [t.id, radProsjektId(t, sedel)]));
        const koblingTilTimerad = (r: { sheetTimerId?: string | null; projectId: string | null }) => {
          const id = r.sheetTimerId ?? null;
          if (!id || !timerProsjekt.has(id)) return {};
          return timerProsjekt.get(id) === radProsjektId(r, sedel) ? { sheetTimerId: id } : {};
        };
        const maskiner = db
          .select()
          .from(sheetMachineLocal)
          .where(eq(sheetMachineLocal.dagsseddelId, sedel.id))
          .all();
        const utlegg = db
          .select()
          .from(sheetUtleggLocal)
          .where(eq(sheetUtleggLocal.dagsseddelId, sedel.id))
          .all();
        // S-A: tombstones for lokalt slettede rader på denne sedelen.
        // ORDRE 36e (pkt. 2): sedel-tombstones går via `slett`, aldri i push.
        const tombstones = db
          .select()
          .from(slettedeRaderLocal)
          .where(eq(slettedeRaderLocal.dagsseddelId, sedel.id))
          .all()
          .filter((t) => t.radType !== "sedel");
        lest.tombstoneIder.set(
          sedel.id,
          tombstones.map((t) => t.radId),
        );

        return {
          clientUuid: sedel.id,
          // F4-4 (2026-07-11): sedel-nivå projectId er en fallback-shim (T.1:
          // rad-nivå er kanon). Lokal kolonne er notNull-text og er "" for
          // pull-plassholder-sedler (tom server-sedel) → send null, ikke "",
          // så serverens uuid-validering ikke avviser hele batchen.
          projectId: sedel.projectId || null,
          aktivitetId: sedel.aktivitetId,
          avdelingId: sedel.avdelingId ?? null,
          byggeplassId: sedel.byggeplassId ?? null,
          dato: sedel.dato,
          startAt: sedel.startAt ?? null,
          endAt: sedel.endAt ?? null,
          pauseMin: sedel.pauseMin,
          // Slice 4b-2: kilde for slutt-tiden (bruker/midnatt/system). Lokal
          // kolonne er text (string); tRPC-input er enum-union → cast.
          sluttTidKilde: (sedel.sluttTidKilde ?? "bruker") as
            | "bruker"
            | "midnatt"
            | "system",
          status: sedel.status,
          beskrivelse: sedel.beskrivelse ?? null,
          // B5 (L2-B): lønnsnormens kilde + snapshot følger sedelen opp. normSnapshot
          // lagres som JSON-streng lokalt → parse til objekt (server Zod = z.unknown()).
          // Gammel server (uten feltene) stripper dem stille — ingen feil.
          normStatus: (sedel.normStatus ?? null) as
            | "server"
            | "cachet"
            | "ukjent"
            | null,
          normSnapshot: sedel.normSnapshot
            ? (JSON.parse(sedel.normSnapshot) as unknown)
            : null,
          // T7-3b1: send projectId per rad. Faller tilbake til sedel-nivå
          // hvis rad-nivå ikke er satt (legacy-data + lokal backfill).
          // Server bruker rad-nivå hvis satt, ellers sedel-nivå (kompat-shim).
          // T4-d (2026-05-16): send fraTid/tilTid per timer/maskin-rad.
          timer: timer.map((t) => ({
            id: t.id,
            // F4-4: rad-fallback må ikke bli "" (sedel.projectId kan være "").
            // Tom → undefined (utelates; rad-nivå-input er .uuid().optional()).
            // Fraværskortet (spec § 11.3): `utenProsjekt: true`, intet prosjekt,
            // byggeplass eller underprosjekt. Eldre server stripper flagget (M7).
            ...prosjektFeltTilServer(
              {
                projectId: t.projectId,
                utenProsjekt: t.utenProsjekt,
                byggeplassId: t.byggeplassId ?? null,
                externalCostObjectId: t.externalCostObjectId ?? null,
              },
              sedel.projectId,
            ),
            lonnsartId: t.lonnsartId,
            aktivitetId: t.aktivitetId,
            // Kort-id (spec § 4.1, regel 1). Reise sender null; eldre server stripper feltet.
            kortId: t.kortId ?? null,
            timer: t.timer,
            fraTid: t.fraTid ?? null,
            tilTid: t.tilTid ?? null,
            // T.12: fritekst per rad («hva jeg gjorde»).
            beskrivelse: t.beskrivelse ?? null,
            // F3: per-rad byggeplass (null = arv fra sedel-nivå på server) — i spreaden over.
            // F5: per-rad matpause-bærer (min). 0 = ingen pause på raden.
            pauseMin: t.pauseMin ?? 0,
            // LAG 2 (B1): reise-sporet opp til server (M6 — MÅ sendes eksplisitt
            // ellers stripper Zod dem). O25: flagget sendes alltid eksplisitt —
            // null lokalt (eldre rad) er reise bare med reisespor, ellers arbeid;
            // serveren gjetter aldri av lønnsarten for denne appen. reiseRegel
            // parses fra JSON-streng til objekt (server Zod = z.unknown()). Gammel
            // server uten feltene stripper dem stille — raden lagres uten spor.
            erReise: t.erReise ?? t.reiseKilde != null,
            reiseRetning: (t.reiseRetning ?? null) as "ut" | "retur" | null,
            reiseOppmotestedId: t.reiseOppmotestedId ?? null,
            reiseKjoretidMin: t.reiseKjoretidMin ?? null,
            reiseAvstandM: t.reiseAvstandM ?? null,
            reiseKilde: (t.reiseKilde ?? null) as "matrise" | "manuell" | "overforing" | null,
            reiseRegel: t.reiseRegel
              ? (JSON.parse(t.reiseRegel) as unknown)
              : null,
            tidKilde: (t.tidKilde ?? null) as
              | "stempel"
              | "utledet"
              | "manuell"
              | null,
            // Reise under terskel (Kenneth 2026-12-08) — Kontrollør RETUR V1: bare «ut»/«retur» sendes.
            // Tom lokal kolonne (rad hentet før OTA) utelates, så serverens lagrede merke står; telefonen
            // har ingen sti som tar bort et merke (bytte til Reisetid gir erReise, som serveren nuller).
            ...(!t.erReise && (t.arbeidReiseRetning === "ut" || t.arbeidReiseRetning === "retur")
              ? { arbeidReiseRetning: t.arbeidReiseRetning as "ut" | "retur" }
              : {}),
            // V19.9.1/2 (B'-3): radversjonen telefonen fikk ved pull/push-`ok`
            // (null = ukjent, eldre/pending rad → server bruker innholdsregelen)
            // + om telefonen selv har rørt raden siden sist synk. `endretLokalt`:
            // raden er lokalt endret når dens stempel avviker fra sedelens
            // sist-synket-tid (V19.9.2). Aldri-synket sedel (sistSynkronisert =
            // null) → `!== null` er true = endretLokalt (trygg retning).
            serverVersjon: t.serverVersjon ?? null,
            endretLokalt: t.sistEndretLokalt !== sedel.sistSynkronisert,
          })),
          tillegg: tillegg.map((tl) => ({
            id: tl.id,
            // F4-4: samme fallback-normalisering som timer-rader.
            projectId: tl.projectId || sedel.projectId || undefined,
            tilleggId: tl.tilleggId,
            antall: tl.antall,
            kommentar: tl.kommentar ?? null,
            // Prosjektkortet (2026-11-13): kortets byggeplass + underprosjekt
            // (null = arv). Gammel server stripper feltene stille.
            byggeplassId: tl.byggeplassId ?? null,
            externalCostObjectId: tl.externalCostObjectId ?? null,
            kortId: tl.kortId ?? null,
            // Runde 8: koblingen sendes bare når timeraden finnes på sedelen i samme prosjekt.
            // Ellers utelates den, og serveren beholder eller nuller sin egen (ingen avvisning).
            ...koblingTilTimerad(tl),
          })),
          maskiner: maskiner.map((m) => ({
            id: m.id,
            // Del B pkt 1: send koblingen til timer-raden så FK-en overlever sync.
            sheetTimerId: m.sheetTimerId ?? null,
            // F4-4: samme fallback-normalisering som timer-rader.
            projectId: m.projectId || sedel.projectId || undefined,
            // T7-4e (2026-05-16): send ECO per maskin-rad. Server (T7-4b
            // syncBatch) tar imot feltet og kjører sum(maskin) ≤ sum(timer)-
            // validering per (projectId, ECO). Drizzle-kolonnen ble lagt til
            // i T7-4a; sync-laget glemte å speile før T7-4e.
            externalCostObjectId: m.externalCostObjectId ?? null,
            // ORDRE 36b: maskinens egen byggeplass (kortnøkkelen). null = arv fra sedelen.
            byggeplassId: m.byggeplassId ?? null,
            kortId: m.kortId ?? null,
            vehicleId: m.vehicleId,
            timer: m.timer,
            mengde: m.mengde,
            enhet: m.enhet,
            fraTid: m.fraTid ?? null,
            tilTid: m.tilTid ?? null,
          })),
          // U4: utlegg-rader. `ordningVedFoering` = klientens STEMPEL (utledet
          // ved føring), sendes uendret — server re-utleder ALDRI. `foertVed`
          // konverteres fra Unix ms til ISO → server createdAt (reviderbart stempel).
          utlegg: utlegg.map((u) => ({
            id: u.id,
            projectId: u.projectId || sedel.projectId || undefined,
            expenseCategoryId: u.expenseCategoryId,
            belop: u.belop ?? null,
            kommentar: u.kommentar ?? null,
            byggeplassId: u.byggeplassId ?? null,
            externalCostObjectId: u.externalCostObjectId ?? null,
            kortId: u.kortId ?? null,
            ...koblingTilTimerad(u),
            ordningVedFoering: u.ordningVedFoering as
              | "lonnstillegg"
              | "utlegg"
              | "fakturert",
            foertVed: new Date(u.foertVed).toISOString(),
          })),
          // S-A: propagér lokale rad-slettinger. Gruppert per radType → server
          // kjører deleteMany({ sheetId, id: { in } }) i tillegg til payload-
          // replace. Utelates når tomt (feltet er .optional() på server → #37-
          // klienter uten feltet beholder dagens ikke-propagering / legacy).
          slettedeIder: tombstones.length
            ? {
                timer: tombstones
                  .filter((t) => t.radType === "timer")
                  .map((t) => t.radId),
                // V19.9.1 (B'-3): timer-tombstones MED versjonen kopiert fra raden
                // da den ble slettet lokalt → S1–S4 (slett vs. avvik slettet_telefon).
                // `timer` (over) beholdes for bakoverkompat; serveren dedupliserer
                // (timerVersjoner har forrang). null = ukjent versjon (eldre
                // tombstone) → S4, trygg retning.
                timerVersjoner: tombstones
                  .filter((t) => t.radType === "timer")
                  .map((t) => ({
                    id: t.radId,
                    serverVersjon: t.serverVersjon ?? null,
                  })),
                tillegg: tombstones
                  .filter((t) => t.radType === "tillegg")
                  .map((t) => t.radId),
                maskiner: tombstones
                  .filter((t) => t.radType === "maskin")
                  .map((t) => t.radId),
                // U4: utlegg-slettinger propagerer som de andre typene.
                utlegg: tombstones
                  .filter((t) => t.radType === "utlegg")
                  .map((t) => t.radId),
              }
            : undefined,
        };
      });

      // Kenneth-vedtak 2026-10-09: sedelen lagres på SITT firma. Batchen er homogen
      // pr. firma (delPendingIBatcher, POST 14) — send sedlenes egen org så serveren
      // lagrer på riktig firma, ikke et avledet medlemskap.
      const batchOrgId = batch[0]?.organizationId ?? firmaId;
      try {
        const svar = await medTimeout(
          klient.timer.dagsseddel.syncBatch.mutate({
            sedler: sedlerMedRader,
            organizationId: batchOrgId,
          }),
          tidsavbruddMs,
        );
        // V19.9 (RETUR 1, vilkår 3): anvendSvar samler hoppede sedler; speil dem
        // fra hentMedId etterpå (async, utenfor den synkrone DB-skrivingen).
        await speilHoppedeRader(anvendSvar(svar, Date.now(), byggetVed, lest));
      } catch (e) {
        if (!erPermanentFeil(e)) {
          // Transient (nettverk/5xx/401): behold ALLE pending — ingen quarantine,
          // ingen tap av timer. Stopp denne ticken; retry hele batchen neste tick.
          // SVAR RETUR 3: nettfeil lagres som nøkkel, ikke rå «Network request failed».
          const melding = transientSynkFeil(e, i18n.t(NETTFEIL_NOKKEL));
          // FUNN 2026-10-06: skriv feilmeldingen på ALLE sedlene i batchen, ikke
          // bare den første. Ved transient feil beholdes alle pending (ingen tap),
          // men uten dette viste sedel 2..N «Venter …» uten forklaring — den
          // samme stille-tomheten pending-banneret (:304) nettopp lukket for én
          // sedel. Én kolonne per sedel; ingen endring i HVA synken gjør.
          for (const sedel of batch) {
            db.update(dagsseddelLocal)
              .set({ feilmelding: melding })
              .where(eq(dagsseddelLocal.id, sedel.id))
              .run();
          }
          resultat.feil = melding;
          resultat.push.feilet += batch.length;
          // Transient → stopp denne ticken (retry hele neste gang).
          return resultat;
        }

        // Permanent (400/Zod): batchen inneholder ≥1 «gift»-sedel som ble avvist,
        // og HELE batchen ble forkastet av Zod FØR noe ble skrevet på server.
        // Send hver sedel ALENE for å isolere giften: gode sedler synker, kun
        // giften quarantines (gjenbruker conflict-tilstand + -banner). Ingen
        // return-abort — vi fortsetter til neste batch etterpå.
        for (const item of sedlerMedRader) {
          try {
            const enkeltSvar = await medTimeout(
              klient.timer.dagsseddel.syncBatch.mutate({
                sedler: [item],
                organizationId: batchOrgId,
              }),
              tidsavbruddMs,
            );
            // Samme byggetVed — item ble lest i samme payload-bygg (over).
            await speilHoppedeRader(anvendSvar(enkeltSvar, Date.now(), byggetVed, lest));
          } catch (e2) {
            if (!erPermanentFeil(e2)) {
              // Transient midt i isolering — behold pending, prøv neste sedel.
              const melding = transientSynkFeil(e2, i18n.t(NETTFEIL_NOKKEL));
              db.update(dagsseddelLocal)
                .set({ feilmelding: melding })
                .where(eq(dagsseddelLocal.id, item.clientUuid))
                .run();
              resultat.feil = melding;
              resultat.push.feilet++;
              continue;
            }
            // Giften isolert (permanent 400/Zod) → terminal `avvist` (SYNC-1) så
            // den slutter å blokkere køen og synliggjøres for arbeider med rødt
            // banner + feilmelding.
            const melding = e2 instanceof Error ? e2.message : "Ugyldig data";
            db.update(dagsseddelLocal)
              .set({
                syncStatus: "avvist",
                feilmelding: `Kan ikke sendes (ugyldig data): ${melding}`,
              })
              .where(eq(dagsseddelLocal.id, item.clientUuid))
              .run();
            resultat.push.avvist++;
          }
        }
      }
    }
  }

  // Telefontest A funn 2: nye rader på serveren → vekk opplastingskøen, så en kvittering
  // som fikk 404 fordi raden ikke fantes ennå, registreres nå og ikke etter backoff.
  if (resultat.push.ok + resultat.push.merged > 0) varsleKoen();

  if (kunSedelId) return resultat;

  /* ---------------- SLETT: sedler slettet i prosjektkortet ---------------- */
  // ORDRE 36e (pkt. 2): en sedel slettet lokalt (prosjektkortet) ligger som
  // tombstone (radType "sedel") til serveren har svart. OK/NOT_FOUND → ryddes.
  // Avslått (sendt/attestert i mellomtiden) → ryddes, sedelen hentes inn igjen
  // av pull og får beskjeden. Nett-/ukjent feil → tombstonen lever, pull
  // hopper over sedelen og neste tick prøver igjen.
  const avslatteSlettinger = new Set<string>();
  const sedelTombstones = db
    .select({ radId: slettedeRaderLocal.radId })
    .from(slettedeRaderLocal)
    .where(eq(slettedeRaderLocal.radType, "sedel"))
    .all();
  for (const { radId } of sedelTombstones) {
    let rydd = false;
    try {
      await medTimeout(klient.timer.dagsseddel.slett.mutate({ id: radId }), tidsavbruddMs);
      rydd = true;
    } catch (e) {
      const code = (e as { data?: { code?: string } } | null)?.data?.code;
      if (code === "NOT_FOUND") rydd = true;
      // Server avviser sendt sedel med PRECONDITION_FAILED; FORBIDDEN = ikke lov.
      if (code === "PRECONDITION_FAILED" || code === "FORBIDDEN") {
        rydd = true;
        avslatteSlettinger.add(radId);
      }
    }
    if (rydd) {
      db.delete(slettedeRaderLocal).where(eq(slettedeRaderLocal.radId, radId)).run();
    }
  }
  // Tombstones som fortsatt lever (slett ikke bekreftet) — pull hopper over dem.
  const levendeSedelTombstones = new Set(
    db
      .select({ radId: slettedeRaderLocal.radId })
      .from(slettedeRaderLocal)
      .where(eq(slettedeRaderLocal.radType, "sedel"))
      .all()
      .map((t) => t.radId),
  );

  /* ------- Fastlåst «sendt + avvist» (synk-retur 3, 2026-12-06) ------- */
  // En dag avvist FØR serveren sendte `serverStatus` står lokalt som «sendt» + avvist, mens
  // serveren har kladd. Delta-pullen henter den aldri (serveren har ikke endret den), og den brede
  // vakten under hopper over avvist. Spør serveren om disse dagene: bare HODETS status rettes
  // (`statusEtterAvvistSending`); radene, «avvist» og feilmeldingen står, så lokalt arbeid som ikke
  // er synket røres ikke. Selvavsluttende: etter rettingen er dagen ikke «sendt» lenger.
  await rettFastlaasteSendinger(klient, userId, tidsavbruddMs);

  /* ---------------- PULL: server-endringer → lokal ---------------- */
  // Avslått sletting: sedelen kan være uendret siden forrige pull → hent alt
  // (som ved fersk innlogging) så den kommer tilbake. Sjelden.
  const sistSynk = avslatteSlettinger.size > 0 ? null : markorFoerPush;
  try {
    const svar = await medTimeout(
      klient.timer.dagsseddel.hentEndringerSiden.query({
        sistSynkronisert: sistSynk ?? undefined,
        maksDagerTilbake: 90,
        // Kenneth-vedtak 2026-10-09: pull endringer for «Mitt firma» (utelatt → medlemskap).
        organizationId: firmaId,
      }),
      tidsavbruddMs,
    );

    const naa = Date.now();
    const serverTidMs = new Date(svar.serverTid).getTime();
    void naa;

    for (const serverSedel of svar.sedler) {
      // ORDRE 36e (pkt. 2): sedel slettet lokalt, slett ikke bekreftet ennå.
      if (
        levendeSedelTombstones.has(serverSedel.clientUuid) ||
        levendeSedelTombstones.has(serverSedel.id)
      ) {
        continue;
      }
      // Synk-identitet (2026-07-11): clientUuid er den ene identiteten. Match
      // primært på clientUuid (invariant), fallback server-id for lokal data
      // pullet før invarianten (der lokal id = server-id).
      let lokal =
        db
          .select()
          .from(dagsseddelLocal)
          .where(eq(dagsseddelLocal.id, serverSedel.clientUuid))
          .all()[0] ??
        db
          .select()
          .from(dagsseddelLocal)
          .where(eq(dagsseddelLocal.id, serverSedel.id))
          .all()[0];

      // M2 (pull-guard, 2026-07-11): ingen id-match, men finnes en lokal sedel
      // for samme (userId, dato) under en annen id → forson mot server-
      // identiteten i stedet for å lage duplikat. Pending/avvist offline-arbeid
      // røres IKKE her (push + M1 forsoner det ved neste kollisjon-conflict);
      // kun synced/conflict re-nøkles trygt.
      if (!lokal) {
        const kandidat = db
          .select()
          .from(dagsseddelLocal)
          .where(
            and(
              eq(dagsseddelLocal.userId, serverSedel.userId),
              eq(dagsseddelLocal.dato, serverSedel.dato),
            ),
          )
          .all()
          .find(
            (s) => s.id !== serverSedel.clientUuid && s.id !== serverSedel.id,
          );
        if (kandidat) {
          if (
            kandidat.syncStatus === "pending" ||
            kandidat.syncStatus === "avvist"
          ) {
            continue;
          }
          forsonSedelIdentitet(kandidat.id, serverSedel.clientUuid);
          lokal = db
            .select()
            .from(dagsseddelLocal)
            .where(eq(dagsseddelLocal.id, serverSedel.clientUuid))
            .all()[0];
        }
      }

      // Lokal identitet framover = clientUuid (invariant). Lokal data som
      // matchet på server-id-fallback beholder eksisterende id (ikke bryt
      // allerede synkede sedler der id != clientUuid).
      const maalId = lokal ? lokal.id : serverSedel.clientUuid;

      // Hvis lokal har "pending"-endringer: ikke overskriv — pending vinner
      // og syncBatch håndterer push neste gang.
      // SYNC-1: "avvist" er en lokal terminal-tilstand arbeideren må rette eller
      // slette — pull skal ikke stille resette den til "synced".
      // For BEGGE: hode OG rader er upushet eget arbeid som er nyere lokalt →
      // hopp over ALT (den brede vakten).
      if (
        lokal &&
        (lokal.syncStatus === "pending" || lokal.syncStatus === "avvist")
      ) {
        continue;
      }

      // ORDRE 36e (pkt. 1c) — sikkerhetsnett: en SYNCED sedel med en timer-rad som
      // aldri er pushet (ingen serverVersjon) og som er skrevet under DENNE
      // kjøringen, er nytt arbeid en skrivevei ikke fikk markert pending i tide.
      // Radstatningen under ville slettet den → sett pending og hopp over; neste
      // push sender den. Vinduet [kjoringStartet, nå] holder eldre rader uten
      // versjon (før V19.9.8) og server-stemplede rader (klokkeavvik) utenfor.
      if (lokal && lokal.syncStatus === "synced") {
        const pullNaa = Date.now();
        const upushet = db
          .select({ id: sheetTimerLocal.id })
          .from(sheetTimerLocal)
          .where(
            and(
              eq(sheetTimerLocal.dagsseddelId, lokal.id),
              isNull(sheetTimerLocal.serverVersjon),
              gte(sheetTimerLocal.sistEndretLokalt, kjoringStartet),
              lte(sheetTimerLocal.sistEndretLokalt, pullNaa),
            ),
          )
          .all();
        // o13 (Kenneth 2026-12-05, «… plutselig så ble tillegget borte i kortet»): samme
        // nett for tillegg og utlegg. De har ingen serverVersjon; «aldri sendt» = paaServer
        // ikke satt (Plan A). Uten dette sletter radstatningen under dem (sheetTillegg/
        // sheetUtlegg slettes og settes inn fra serveren).
        // o13 pkt. 1 (Kenneth 2026-12-05, «bildet til diett forsvant»): nettet har ikke
        // lenger bare kjøringsvinduet. En linje skrevet ETTER sedelens siste synk
        // (sistEndretLokalt > sistSynkronisert) er heller ikke sendt — uansett om den kom
        // før kjøringen startet. Den evige-pending-vakten: en linje serveren avviste for
        // godt (B118) ble sendt i en push som lyktes, og push-ok stempler sistSynkronisert
        // = nå > linjas stempel → nettet slipper den. En linje serveren alt har (id i
        // pullen) holder heller ikke sedelen.
        const serverLinjeIder = new Set<string>([
          ...serverSedel.tillegg.map((r) => r.id),
          ...(((serverSedel as { utlegg?: Array<{ id: string }> }).utlegg ?? []).map((r) => r.id)),
        ]);
        const sistSynk = lokal.sistSynkronisert ?? 0;
        const usendtLinje = [sheetTilleggLocal, sheetUtleggLocal].some((tabell) =>
          db
            .select({ id: tabell.id })
            .from(tabell)
            .where(
              and(
                eq(tabell.dagsseddelId, lokal.id),
                or(isNull(tabell.paaServer), eq(tabell.paaServer, false)),
                or(
                  and(
                    gte(tabell.sistEndretLokalt, kjoringStartet),
                    lte(tabell.sistEndretLokalt, pullNaa),
                  ),
                  gt(tabell.sistEndretLokalt, sistSynk),
                ),
              ),
            )
            .all()
            .some((r) => !serverLinjeIder.has(r.id)),
        );
        if (upushet.length > 0 || usendtLinje) {
          db.update(dagsseddelLocal)
            .set({ syncStatus: "pending" })
            .where(eq(dagsseddelLocal.id, lokal.id))
            .run();
          continue;
        }
      }

      // 🔴 "conflict" (datatap-ordre 2026-09-30, AVVIK 1): server-wins-grenen
      // (:271-286) satte conflict FORDI serveren avviste pushen (accepted/sent-
      // vaktene i dagsseddel.ts returnerte FØR radene ble skrevet). Sedelens
      // lokale rader finnes derfor KUN her — de er IKKE på server, og er det
      // eneste eksemplaret til konflikten er løst (avklaringsveien behold/forkast
      // kommer i egen ordre, U-BEKREFT).
      //
      // Men vakten kan IKKE hoppe over alt (som den brede over): da når aldri
      // lederens retur telefonen — status blir stående `sent`/`accepted` lokalt
      // for alltid, og arbeideren står fast i conflict uten utvei. Derfor: la
      // HODET oppdateres fra server (status/lederkommentar/attestering = utveien),
      // men hopp over RADERSTATNINGEN under, og BEHOLD `syncStatus:"conflict"` så
      // neste pull fortsatt beskytter de lokale radene.
      //
      // Minimalt hode: KUN status/lederKommentar/attestertVed/sistSynkronisert.
      // projectId/dato/tider/beskrivelse røres IKKE — den lokale header-en er
      // del av det eneste eksemplaret til konflikten er løst, og skal ikke
      // klobbes av server-versjonen (presisering, orkestrator TILLEGG 5).
      let webLostBilde: LokaltOyeblikksbilde | null = null;
      if (lokal && lokal.syncStatus === "conflict") {
        // V19.7b (B-3b): veien ut av lokal `conflict` når valget er tatt på PC.
        // Slipp raderstatningen KUN når (a) årsaken er "overlapp" OG (b) serveren
        // sier forslaget er borte: `konfliktVentendeSiden = null ∧ antallForslag = 0`
        // (forsonDagskort slettet forslaget + nullet feltet i samme tx, A-5). For
        // ALLE andre årsaker (laast/nyere/ukjent) — og mot en GAMMEL server uten
        // feltene (undefined ≠ null → ikke løst) — består M8 uendret: hodet
        // oppdateres (lederens retur når telefonen), radene beholdes, syncStatus
        // forblir conflict. `konflikt_aarsak` er tilstand med én leser (her).
        const ss = serverSedel as unknown as {
          konfliktVentendeSiden?: string | null;
          antallForslag?: number;
        };
        const overlappLostPaaPc =
          lokal.konfliktAarsak === "overlapp" &&
          ss.konfliktVentendeSiden === null &&
          ss.antallForslag === 0;
        if (overlappLostPaaPc) {
          // Plan A: les telefonens linjer FØR raderstatningen sletter dem.
          webLostBilde = taLokaltOyeblikksbilde(db, maalId);
        }
        if (!overlappLostPaaPc) {
          // Minimalt hode: KUN status/lederKommentar/attestertVed/sistSynkronisert.
          db.update(dagsseddelLocal)
            .set({
              status: serverSedel.status as "draft" | "sent" | "returned" | "accepted",
              lederKommentar: serverSedel.lederKommentar,
              attestertVed: serverSedel.attestertVed,
              sistSynkronisert: serverTidMs,
            })
            .where(eq(dagsseddelLocal.id, maalId))
            .run();
          continue;
        }
        // Valget er tatt på PC → behandle sedelen videre som `synced`: fall gjennom
        // til den vanlige hode- + rad-erstatningen under (serverens forsonede sett
        // vinner). Synced-grenene nuller `konfliktAarsak` og setter syncStatus.
      }

      const timestamps = {
        sistEndretLokalt: serverTidMs,
        sistSynkronisert: serverTidMs,
      };

      // T.1 (2026-05-11): server returnerer projectId fra første rad.
      // null kan oppstå hvis sedelen er helt tom (ingen timer/maskin/tillegg)
      // — det er en forbigående tilstand som blir korrigert ved neste sync
      // når rader er lagt til. Lokal lagring tolererer "" som plassholder
      // (Drizzle-typen forventer string).
      const sedelProjectId = serverSedel.projectId ?? "";

      // LAG 2 (TILLEGG 1): norm-spor på sedelen. Samme mangler≠null-skille som
      // radene — ny server sender normStatus/normSnapshot, gammel utelater dem
      // (undefined → bevar lokalt på update). normSnapshot lagres som JSON-streng.
      // Cast via unknown (ikke intersection med den dype tRPC-typen → TS2589).
      const ssNorm = serverSedel as unknown as {
        normStatus?: "server" | "cachet" | "ukjent" | null;
        normSnapshot?: unknown;
      };
      const normSnapshotStr =
        ssNorm.normSnapshot == null ? null : JSON.stringify(ssNorm.normSnapshot);

      if (!lokal) {
        // Ny seddel fra server (typisk en seddel registrert på en annen enhet).
        // Lokal id = clientUuid (invariant) så push/pull nøkler likt.
        db.insert(dagsseddelLocal)
          .values({
            id: maalId,
            userId: serverSedel.userId,
            organizationId: serverSedel.organizationId,
            projectId: sedelProjectId,
            aktivitetId: serverSedel.aktivitetId ?? "",
            avdelingId: serverSedel.avdelingId,
            byggeplassId: serverSedel.byggeplassId,
            dato: serverSedel.dato,
            startAt: serverSedel.startAt,
            endAt: serverSedel.endAt,
            pauseMin: serverSedel.pauseMin,
            sluttTidKilde: serverSedel.sluttTidKilde ?? "bruker",
            status: serverSedel.status as "draft" | "sent" | "returned" | "accepted",
            beskrivelse: serverSedel.beskrivelse,
            lederKommentar: serverSedel.lederKommentar,
            attestertVed: serverSedel.attestertVed,
            // Ny sedel fra server (annen enhet) → norm fra server (null når
            // feltet mangler; ingen lokal verdi finnes å bevare på en ny rad).
            normStatus: ssNorm.normStatus ?? null,
            normSnapshot: normSnapshotStr,
            syncStatus: "synced",
            // Synced ⇒ ingen konflikt-årsak (V19-B).
            konfliktAarsak: null,
            feilmelding: null,
            ...timestamps,
          })
          .run();
      } else {
        // Eksisterende synced/conflict — overskriv med server-versjon
        db.update(dagsseddelLocal)
          .set({
            projectId: sedelProjectId,
            aktivitetId: serverSedel.aktivitetId ?? "",
            avdelingId: serverSedel.avdelingId,
            byggeplassId: serverSedel.byggeplassId,
            dato: serverSedel.dato,
            startAt: serverSedel.startAt,
            endAt: serverSedel.endAt,
            pauseMin: serverSedel.pauseMin,
            sluttTidKilde: serverSedel.sluttTidKilde ?? "bruker",
            status: serverSedel.status as "draft" | "sent" | "returned" | "accepted",
            beskrivelse: serverSedel.beskrivelse,
            lederKommentar: serverSedel.lederKommentar,
            attestertVed: serverSedel.attestertVed,
            // Norm-spor: skriv KUN når server sendte feltet (ny server). Mangler
            // (gammel server, undefined) → ikke i .set() → lokal verdi bevares.
            ...(ssNorm.normStatus !== undefined
              ? { normStatus: ssNorm.normStatus }
              : {}),
            ...(ssNorm.normSnapshot !== undefined
              ? { normSnapshot: normSnapshotStr }
              : {}),
            syncStatus: "synced",
            // Synced ⇒ ingen konflikt-årsak (V19-B/B-3b: nulles når en overlapp-
            // konflikt slippes etter valg på PC, og for enhver synced sedel).
            konfliktAarsak: null,
            feilmelding: null,
            sistSynkronisert: serverTidMs,
          })
          .where(eq(dagsseddelLocal.id, maalId))
          .run();
      }

      // LAG 2 (L2-B TILLEGG 1) — snapshot lokalt reise-spor FØR rad-erstatningen.
      // Pull gjør delete+reinsert fra server; returnerer en GAMMEL server (prod
      // uten L2-A) ikke spor-feltene (mangler ≠ null), ville den rå reinsertingen
      // NULLE sporet telefonen skrev — K5-sporet slettet av vanlig bruk uten at
      // noen sier fra. Bevares per rad-id: server-verdi når den FINNES i svaret,
      // ellers den lokale (prod-tilfellet). Ny server sender feltene → server vinner.
      const sporFor = new Map(
        db
          .select()
          .from(sheetTimerLocal)
          .where(eq(sheetTimerLocal.dagsseddelId, maalId))
          .all()
          .map((r) => [r.id, r]),
      );

      // Erstatt rader (samme atom-policy som server). Trygt her: pending og
      // avvist er hoppet over av den brede vakten, og conflict av sin egen gren
      // (som kun oppdaterer hodet og `continue`-er før hit). Det er nettopp de
      // tre tilstandene der lokale rader kan finnes som IKKE er på server
      // (upushet offline-arbeid eller server-wins-conflict der pushen ble avvist
      // før skriving). Vi sletter derfor kun rader på SYNCED-sedler, som per
      // definisjon stemmer med server.
      // Prosjektkortet (2026-11-13): samme «mangler ≠ null»-regel for kortfeltene
      // på tillegg/utlegg. En gammel server utelater dem → behold lokal verdi,
      // ellers ville en pull flytte radene fra kortet til dagen uten at noen ser det.
      const kortFor = new Map<string, KortFelt>(
        [
          ...db.select().from(sheetTilleggLocal).where(eq(sheetTilleggLocal.dagsseddelId, maalId)).all(),
          ...db.select().from(sheetUtleggLocal).where(eq(sheetUtleggLocal.dagsseddelId, maalId)).all(),
        ].map((r) => [r.id, { byggeplassId: r.byggeplassId, externalCostObjectId: r.externalCostObjectId }]),
      );

      db.delete(sheetTimerLocal)
        .where(eq(sheetTimerLocal.dagsseddelId, maalId))
        .run();
      db.delete(sheetTilleggLocal)
        .where(eq(sheetTilleggLocal.dagsseddelId, maalId))
        .run();
      db.delete(sheetMachineLocal)
        .where(eq(sheetMachineLocal.dagsseddelId, maalId))
        .run();
      // U4: utlegg-rader erstattes med samme atom-policy (vedlegg-tabellen RØRES
      // IKKE her — samme som tillegg-vedlegg; upushede lokale kvitteringer består).
      db.delete(sheetUtleggLocal)
        .where(eq(sheetUtleggLocal.dagsseddelId, maalId))
        .run();

      // S-A KRAV 1 pull-race-guard: sett med rad-id-er som har en LEVENDE
      // tombstone på denne sedelen. Rad-id er globalt unik på tvers av de tre
      // typene (uuid) → ett sett holder. Under-innsettingen hopper disse over,
      // så en rad arbeideren nettopp slettet ikke gjenoppstår fra en pull som
      // fortsatt bærer serverens kopi (og dermed ville re-pushet + omgjort
      // slettingen server-side). Tombstonen lever til synken er bekreftet (KRAV 3).
      const levendeTombstoneIder = new Set(
        db
          .select({ radId: slettedeRaderLocal.radId })
          .from(slettedeRaderLocal)
          .where(eq(slettedeRaderLocal.dagsseddelId, maalId))
          .all()
          .map((rad) => rad.radId),
      );

      // T7-3b1: server returnerer projectId per rad. Vi lagrer dette på rad-
      // nivå lokalt. Faller tilbake til sedel-nivå for legacy server-respons
      // som mangler t.projectId (pre-T7-3b1 server).
      // T4-d (2026-05-16): server returnerer også fraTid/tilTid på timer-
      // og maskin-rader. Default null hvis ikke satt.
      for (const t of serverSedel.timer) {
        if (levendeTombstoneIder.has(t.id)) continue; // S-A KRAV 1
        // LAG 2 (TILLEGG 1): spor fra server når feltet FINNES i svaret (ny
        // server, L2-A), ellers bevar lokalt (gammel server utelater feltet →
        // undefined; mangler ≠ null). `reiseRegel` serialiseres som JSON-streng
        // lokalt; server sender objekt → stringify, mangler → behold lokal streng.
        const sp = sporFor.get(t.id);
        // Cast via unknown (ikke intersection med den dype tRPC-typen → TS2589).
        const tr = t as unknown as SporFelter;
        const srvRegel = tr.reiseRegel;
        const reiseRegel =
          srvRegel !== undefined
            ? srvRegel === null
              ? null
              : JSON.stringify(srvRegel)
            : (sp?.reiseRegel ?? null);
        db.insert(sheetTimerLocal)
          .values({
            id: t.id,
            dagsseddelId: maalId,
            // Fraværskortet (spec § 11.3): serverens `utenProsjekt` vinner over sedelens prosjekt.
            ...prosjektFeltFraServer(
              { projectId: t.projectId, utenProsjekt: (t as { utenProsjekt?: boolean | null }).utenProsjekt },
              sedelProjectId,
            ),
            lonnsartId: t.lonnsartId,
            aktivitetId: t.aktivitetId,
            externalCostObjectId: t.externalCostObjectId,
            kortId: kortIdFraServer(t),
            timer: t.timer,
            fraTid: t.fraTid ?? null,
            tilTid: t.tilTid ?? null,
            // T.12: fritekst per rad («hva jeg gjorde»).
            beskrivelse: t.beskrivelse ?? null,
            // F3: per-rad byggeplass fra server-respons (null = arv fra sedel).
            byggeplassId: t.byggeplassId ?? null,
            // F5: per-rad matpause-bærer fra server-respons (min).
            pauseMin: t.pauseMin ?? 0,
            // LAG 2 spor — server-verdi når tilstede, ellers bevart lokalt.
            erReise: tr.erReise !== undefined ? tr.erReise : (sp?.erReise ?? null),
            reiseRetning:
              tr.reiseRetning !== undefined
                ? tr.reiseRetning
                : (sp?.reiseRetning ?? null),
            reiseOppmotestedId:
              tr.reiseOppmotestedId !== undefined
                ? tr.reiseOppmotestedId
                : (sp?.reiseOppmotestedId ?? null),
            reiseKjoretidMin:
              tr.reiseKjoretidMin !== undefined
                ? tr.reiseKjoretidMin
                : (sp?.reiseKjoretidMin ?? null),
            reiseAvstandM:
              tr.reiseAvstandM !== undefined
                ? tr.reiseAvstandM
                : (sp?.reiseAvstandM ?? null),
            reiseKilde:
              tr.reiseKilde !== undefined ? tr.reiseKilde : (sp?.reiseKilde ?? null),
            reiseRegel,
            tidKilde: tr.tidKilde !== undefined ? tr.tidKilde : (sp?.tidKilde ?? null),
            // Reise under terskel (Kenneth 2026-12-08): server-verdi når tilstede, ellers bevart lokalt.
            arbeidReiseRetning:
              tr.arbeidReiseRetning !== undefined
                ? tr.arbeidReiseRetning
                : (sp?.arbeidReiseRetning ?? null),
            // V19.9.1 (B'-2): lagre radversjonen fra pull (`updatedAt`, ISO-ms) så
            // neste push sender den tilbake som `serverVersjon`. `updatedAt` finnes
            // på alle rader fra en V19.9-A-server; en eldre server utelater feltet
            // → null (ukjent versjon, innhold avgjør på server). Test 10/(c) feiler
            // hvis en hentet rad får NULL mot en ny server.
            serverVersjon: tr.updatedAt ?? null,
            // M2: linjas status og «Korrigert av» (eldre server → null).
            ...radStatusFraServer(t),
            sistEndretLokalt: serverTidMs,
          })
          .run();
      }
      for (const tl of serverSedel.tillegg) {
        if (levendeTombstoneIder.has(tl.id)) continue; // S-A KRAV 1 (+ vedlegg)
        db.insert(sheetTilleggLocal)
          .values({
            id: tl.id,
            dagsseddelId: maalId,
            projectId: tl.projectId ?? sedelProjectId,
            tilleggId: tl.tilleggId,
            antall: tl.antall,
            kommentar: tl.kommentar,
            ...kortFeltFraServer(tl as unknown as Partial<KortFelt>, kortFor.get(tl.id)),
            kortId: kortIdFraServer(tl),
            // Runde 8: koblingen til timeraden (eldre server uten feltet → null).
            sheetTimerId: (tl as { sheetTimerId?: string | null }).sheetTimerId ?? null,
            paaServer: true,
            // M2: linjas status og «Korrigert av» (eldre server → null).
            ...radStatusFraServer(tl),
            sistEndretLokalt: serverTidMs,
          })
          .run();
        // Funn #2: upsert kvittering-vedlegg per rad. Additivt — lokale vedlegg
        // som ennå ikke er lastet opp (ingen server-rad) RØRES IKKE (egen tabell,
        // ikke omfattet av sheetTilleggLocal-deleteMany over). Id-konsistens
        // (klient-id == server-id) hindrer duplikater.
        for (const v of (tl as { vedlegg?: Array<{
          id: string; fileUrl: string; fileName: string; mimeType: string; fileSize: number;
        }> }).vedlegg ?? []) {
          const finnes = db
            .select()
            .from(sheetTilleggVedleggLocal)
            .where(eq(sheetTilleggVedleggLocal.id, v.id))
            .all()[0];
          if (finnes) {
            db.update(sheetTilleggVedleggLocal)
              // Funn 2: serveren har vedlegget → bekreftet.
              .set({ serverUrl: v.fileUrl, registrert: serverTidMs, sistEndretLokalt: serverTidMs })
              .where(eq(sheetTilleggVedleggLocal.id, v.id))
              .run();
          } else {
            db.insert(sheetTilleggVedleggLocal)
              .values({
                id: v.id,
                sheetTilleggId: tl.id,
                lokalSti: null,
                serverUrl: v.fileUrl,
                filnavn: v.fileName,
                mimeType: v.mimeType,
                filstorrelse: v.fileSize,
                registrert: serverTidMs,
                sistEndretLokalt: serverTidMs,
              })
              .run();
          }
        }
      }
      for (const m of serverSedel.maskiner ?? []) {
        if (levendeTombstoneIder.has(m.id)) continue; // S-A KRAV 1
        db.insert(sheetMachineLocal)
          .values({
            id: m.id,
            dagsseddelId: maalId,
            // Del B pkt 1: bevar koblingen til timer-raden ved pull.
            sheetTimerId: m.sheetTimerId ?? null,
            projectId: m.projectId ?? sedelProjectId,
            // T7-4e: skriv ECO på maskin lokalt. Server (T7-4b hentEndringerSiden)
            // returnerer feltet i maskiner-mappingen.
            externalCostObjectId: m.externalCostObjectId ?? null,
            // ORDRE 36b: maskinens byggeplass fra server (null = arv fra sedel).
            byggeplassId: m.byggeplassId ?? null,
            kortId: kortIdFraServer(m),
            vehicleId: m.vehicleId,
            timer: m.timer,
            mengde: m.mengde,
            enhet: m.enhet,
            fraTid: m.fraTid ?? null,
            tilTid: m.tilTid ?? null,
            paaServer: true,
            // M2: linjas status og «Korrigert av» (eldre server → null).
            ...radStatusFraServer(m),
            sistEndretLokalt: serverTidMs,
          })
          .run();
      }
      // U4: utlegg-rader + kvittering-vedlegg (speil av tillegg-loopen).
      // `foertVed` (ISO fra server) → Unix ms lokalt. ordningVedFoering skrives
      // uendret (immutabelt stempel). Vedlegg upsertes per rad (id-konsistens).
      for (const u of (serverSedel as { utlegg?: Array<{
        id: string; projectId: string; expenseCategoryId: string;
        belop: number | null; kommentar: string | null;
        ordningVedFoering: string; foertVed: string;
        vedlegg?: Array<{ id: string; fileUrl: string; fileName: string; mimeType: string; fileSize: number }>;
      }> }).utlegg ?? []) {
        if (levendeTombstoneIder.has(u.id)) continue; // S-A KRAV 1 (+ vedlegg)
        db.insert(sheetUtleggLocal)
          .values({
            id: u.id,
            dagsseddelId: maalId,
            projectId: u.projectId ?? sedelProjectId,
            expenseCategoryId: u.expenseCategoryId,
            belop: u.belop,
            kommentar: u.kommentar,
            ordningVedFoering: u.ordningVedFoering,
            foertVed: new Date(u.foertVed).getTime(),
            ...kortFeltFraServer(u as unknown as Partial<KortFelt>, kortFor.get(u.id)),
            kortId: kortIdFraServer(u),
            sheetTimerId: (u as { sheetTimerId?: string | null }).sheetTimerId ?? null,
            paaServer: true,
            sistEndretLokalt: serverTidMs,
          })
          .run();
        for (const v of u.vedlegg ?? []) {
          const finnes = db
            .select()
            .from(sheetUtleggVedleggLocal)
            .where(eq(sheetUtleggVedleggLocal.id, v.id))
            .all()[0];
          if (finnes) {
            db.update(sheetUtleggVedleggLocal)
              // Funn 2: serveren har vedlegget → bekreftet.
              .set({ serverUrl: v.fileUrl, registrert: serverTidMs, sistEndretLokalt: serverTidMs })
              .where(eq(sheetUtleggVedleggLocal.id, v.id))
              .run();
          } else {
            db.insert(sheetUtleggVedleggLocal)
              .values({
                id: v.id,
                sheetUtleggId: u.id,
                lokalSti: null,
                serverUrl: v.fileUrl,
                filnavn: v.fileName,
                mimeType: v.mimeType,
                filstorrelse: v.fileSize,
                registrert: serverTidMs,
                sistEndretLokalt: serverTidMs,
              })
              .run();
          }
        }
      }
      // Plan A (2026-11-13): overlapp-konflikten er løst på web. Serveren avviste hele
      // pushen (`skrevet: false`), så linjer som aldri nådde den, finnes bare i bildet.
      // Legg dem tilbake (ikke de med `paaServer` — de er slettet på web) og koble
      // maskiner/ventende varer om. Noe lagt tilbake → `pending`, neste push sender det.
      if (webLostBilde) {
        const ss = serverSedel as unknown as {
          timer: Array<{ id: string }>;
          tillegg: Array<{ id: string }>;
          maskiner?: Array<{ id: string }>;
          utlegg?: Array<{ id: string }>;
        };
        const serverIder = new Set(
          [...ss.timer, ...ss.tillegg, ...(ss.maskiner ?? []), ...(ss.utlegg ?? [])].map((r) => r.id),
        );
        const { lagtTilbake } = leggTilbakeUsendteLinjer(
          db,
          maalId,
          webLostBilde,
          serverIder,
          levendeTombstoneIder,
          sedelProjectId,
          Date.now(),
        );
        if (lagtTilbake > 0) {
          db.update(dagsseddelLocal)
            .set({ syncStatus: "pending" })
            .where(eq(dagsseddelLocal.id, maalId))
            .run();
        }
      }
      // Kort-id: rader fra eldre server (uten feltet) og linjer lagt tilbake får id her.
      sikreLokalKortId(db, maalId);
    }

    // ORDRE 1a: delete-propagering server→mobil. Serveren oppga et EKSPLISITT
    // intervall (`slettevindu`) + de levende sedlene i det. Fjern lokale sedler
    // innenfor intervallet som IKKE lenger finnes på server. Vakt 1 (kun innenfor
    // vinduet) og vakt 2 (aldri pending/avvist) håndheves i finnSedlerÅSlette
    // (@sitedoc/shared, enhetstestet) — rotårsaksfiks i sync-laget, ikke en
    // klient-dedup som maskerer. `gte`-filteret er kun en kandidat-innsnevring;
    // den delte funksjonen forblir den autoritative vakten.
    const levendeNokler = new Set<string>();
    for (const s of svar.levendeSedler) {
      levendeNokler.add(s.id);
      if (s.clientUuid) levendeNokler.add(s.clientUuid);
    }
    const lokaleIVindu = db
      .select({
        id: dagsseddelLocal.id,
        dato: dagsseddelLocal.dato,
        syncStatus: dagsseddelLocal.syncStatus,
      })
      .from(dagsseddelLocal)
      .where(
        and(
          eq(dagsseddelLocal.userId, userId),
          gte(dagsseddelLocal.dato, svar.slettevindu.fraDato),
        ),
      )
      .all();
    const skalSlettes = finnSedlerÅSlette(
      lokaleIVindu,
      levendeNokler,
      svar.slettevindu,
    );
    for (const sheetId of skalSlettes) {
      db.delete(sheetTimerLocal).where(eq(sheetTimerLocal.dagsseddelId, sheetId)).run();
      db.delete(sheetTilleggLocal).where(eq(sheetTilleggLocal.dagsseddelId, sheetId)).run();
      db.delete(sheetMachineLocal).where(eq(sheetMachineLocal.dagsseddelId, sheetId)).run();
      db.delete(sheetUtleggLocal).where(eq(sheetUtleggLocal.dagsseddelId, sheetId)).run();
      db.delete(dagsseddelLocal).where(eq(dagsseddelLocal.id, sheetId)).run();
    }
    resultat.pull.slettet = skalSlettes.length;

    // ORDRE 36e (pkt. 2): avslått sletting — sedelen er tilbake fra pull; si fra.
    for (const id of avslatteSlettinger) {
      db.update(dagsseddelLocal)
        .set({ feilmelding: i18n.t("timer.sync.slettAvslaatt") })
        .where(eq(dagsseddelLocal.id, id))
        .run();
    }

    resultat.pull.mottatt = svar.sedler.length;
  } catch (e) {
    resultat.feil = e instanceof Error ? e.message : "Pull feilet";
  }

  await reddUregistrerteKvitteringer(db, klient, tidsavbruddMs);

  return resultat;
}

/**
 * Telefontest A funn 2 — redning for kvitteringer køen allerede har gitt fra seg: fila er
 * lastet opp (`serverUrl`), men serveren har aldri bekreftet raden (`registrert` er null).
 * Det var tilstanden før funn 2 (registreringen kunne feile stille og lokalfila ble slettet
 * likevel). Registreres på nytt via den idempotente serverruta (upsert på id), men kun på
 * sedler som fortsatt kan endres (draft/returned). Feil svelges — neste sync prøver igjen.
 */
async function reddUregistrerteKvitteringer(
  db: NonNullable<ReturnType<typeof hentDatabase>>,
  klient: TrpcKlient,
  tidsavbruddMs: number,
): Promise<void> {
  const aapne = ["draft", "returned"] as const;
  const utlegg = db
    .select({
      id: sheetUtleggVedleggLocal.id,
      radId: sheetUtleggVedleggLocal.sheetUtleggId,
      serverUrl: sheetUtleggVedleggLocal.serverUrl,
      filnavn: sheetUtleggVedleggLocal.filnavn,
      mimeType: sheetUtleggVedleggLocal.mimeType,
      filstorrelse: sheetUtleggVedleggLocal.filstorrelse,
    })
    .from(sheetUtleggVedleggLocal)
    .innerJoin(sheetUtleggLocal, eq(sheetUtleggLocal.id, sheetUtleggVedleggLocal.sheetUtleggId))
    .innerJoin(dagsseddelLocal, eq(dagsseddelLocal.id, sheetUtleggLocal.dagsseddelId))
    .where(
      and(
        isNotNull(sheetUtleggVedleggLocal.serverUrl),
        isNull(sheetUtleggVedleggLocal.registrert),
        inArray(dagsseddelLocal.status, aapne),
      ),
    )
    .all();
  for (const v of utlegg) {
    if (!v.serverUrl) continue;
    try {
      await medTimeout(
        klient.timer.dagsseddel.tilfoyUtleggVedlegg.mutate({
          id: v.id,
          sheetUtleggId: v.radId,
          fileUrl: v.serverUrl,
          fileName: v.filnavn,
          mimeType: v.mimeType,
          fileSize: v.filstorrelse ?? 0,
        }),
        tidsavbruddMs,
      );
      db.update(sheetUtleggVedleggLocal)
        .set({ registrert: Date.now() })
        .where(eq(sheetUtleggVedleggLocal.id, v.id))
        .run();
    } catch (e) {
      console.warn("[TIMER-SYNC] Utlegg-kvittering ikke registrert:", v.id, e instanceof Error ? e.message : e);
    }
  }

  const tillegg = db
    .select({
      id: sheetTilleggVedleggLocal.id,
      radId: sheetTilleggVedleggLocal.sheetTilleggId,
      serverUrl: sheetTilleggVedleggLocal.serverUrl,
      filnavn: sheetTilleggVedleggLocal.filnavn,
      mimeType: sheetTilleggVedleggLocal.mimeType,
      filstorrelse: sheetTilleggVedleggLocal.filstorrelse,
    })
    .from(sheetTilleggVedleggLocal)
    .innerJoin(sheetTilleggLocal, eq(sheetTilleggLocal.id, sheetTilleggVedleggLocal.sheetTilleggId))
    .innerJoin(dagsseddelLocal, eq(dagsseddelLocal.id, sheetTilleggLocal.dagsseddelId))
    .where(
      and(
        isNotNull(sheetTilleggVedleggLocal.serverUrl),
        isNull(sheetTilleggVedleggLocal.registrert),
        inArray(dagsseddelLocal.status, aapne),
      ),
    )
    .all();
  for (const v of tillegg) {
    if (!v.serverUrl) continue;
    try {
      await medTimeout(
        klient.timer.dagsseddel.tilfoyTilleggVedlegg.mutate({
          id: v.id,
          sheetTilleggId: v.radId,
          fileUrl: v.serverUrl,
          fileName: v.filnavn,
          mimeType: v.mimeType,
          fileSize: v.filstorrelse ?? 0,
        }),
        tidsavbruddMs,
      );
      db.update(sheetTilleggVedleggLocal)
        .set({ registrert: Date.now() })
        .where(eq(sheetTilleggVedleggLocal.id, v.id))
        .run();
    } catch (e) {
      console.warn("[TIMER-SYNC] Tillegg-kvittering ikke registrert:", v.id, e instanceof Error ? e.message : e);
    }
  }
}

/**
 * Marker lokal seddel som "synced" etter at conflict er bekreftet av bruker.
 * Brukes når UI viser conflict-banner og bruker velger "Bruk server-versjonen".
 */
export function bekreftConflict(sheetId: string): void {
  const db = hentDatabase();
  if (!db) return;
  // Telefontest A funn 1: har forsoningen (anvendForsonetLokalt) satt `pending` fordi
  // tillegg/utlegg/maskin aldri nådde serveren, står `pending` — neste push sender dem.
  const naa = db
    .select({ syncStatus: dagsseddelLocal.syncStatus })
    .from(dagsseddelLocal)
    .where(eq(dagsseddelLocal.id, sheetId))
    .get();
  db.update(dagsseddelLocal)
    // V19-B (B-3): valget er tatt → synced, konflikt-årsak nulles.
    .set({
      syncStatus: naa?.syncStatus === "pending" ? "pending" : "synced",
      konfliktAarsak: null,
      feilmelding: null,
    })
    .where(eq(dagsseddelLocal.id, sheetId))
    .run();
}

/**
 * Hjelpere for UI: hent én seddel + dens rader fra lokal DB.
 */
export function hentSedelLokalt(sheetId: string) {
  const db = hentDatabase();
  if (!db) return null;
  const sedel = db
    .select()
    .from(dagsseddelLocal)
    .where(eq(dagsseddelLocal.id, sheetId))
    .all()[0];
  if (!sedel) return null;
  const timer = db
    .select()
    .from(sheetTimerLocal)
    .where(eq(sheetTimerLocal.dagsseddelId, sheetId))
    .all();
  const tillegg = db
    .select()
    .from(sheetTilleggLocal)
    .where(eq(sheetTilleggLocal.dagsseddelId, sheetId))
    .all();
  return { sedel, timer, tillegg };
}

/**
 * Bygg-hjelper: filterer ut pending-sedler eldre enn N dager fra UI.
 * Ikke i bruk for Runde 2 — bevart for fremtidig opprydning.
 */
export function pendingEldreEnn(userId: string, dagerTilbake: number): string[] {
  const db = hentDatabase();
  if (!db) return [];
  const grense = Date.now() - dagerTilbake * 24 * 60 * 60 * 1000;
  const rader = db
    .select({ id: dagsseddelLocal.id })
    .from(dagsseddelLocal)
    .where(
      and(
        eq(dagsseddelLocal.userId, userId),
        eq(dagsseddelLocal.syncStatus, "pending"),
        gt(dagsseddelLocal.sistEndretLokalt, grense),
      ),
    )
    .all();
  return rader.map((r) => r.id);
}

void inArray;

/**
 * POST (14): ventende sedler gruppert pr. `organizationId` (første forekomst gir
 * rekkefølgen), deretter delt i batcher à maks `maks` (server-grense 100). Hver
 * batch har dermed ett firma, så `syncBatch({ organizationId })` blir riktig.
 */
export function delPendingIBatcher<T extends { organizationId: string }>(
  sedler: readonly T[],
  maks = 100,
): T[][] {
  const prFirma = new Map<string, T[]>();
  for (const s of sedler) {
    const liste = prFirma.get(s.organizationId);
    if (liste) liste.push(s);
    else prFirma.set(s.organizationId, [s]);
  }
  const batches: T[][] = [];
  for (const liste of prFirma.values()) {
    for (let i = 0; i < liste.length; i += maks) batches.push(liste.slice(i, i + maks));
  }
  return batches;
}

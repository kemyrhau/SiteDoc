import { useSyncExternalStore } from "react";
import { and, asc, eq, sql } from "drizzle-orm";
import { randomUUID } from "expo-crypto";
import { hentDatabase } from "../db/database";
import { kanBeOmRetur } from "@sitedoc/shared";
import {
  dagsseddelLocal,
  returForesporselKo,
  sheetMachineLocal,
  sheetTilleggLocal,
  sheetTimerLocal,
} from "../db/schema";
import type { trpc } from "../lib/trpc";

/* ============================================================================
 *  R33-B — «Be om retur» uten nett (Kenneth 2026-12-03 «2 ett steg · 3 valgfri tekst»)
 *
 *  1. `registrerBeOmRetur` setter `retur_forespurt_ved` på den lokale dagen med én gang (knappen
 *     forsvinner og «Retur forespurt» vises uten nett) og legger kallet i retur_foresporsel_ko.
 *  2. `sendReturForesporselKo` (TimerSyncProvider, etter syncBatch) sender kallene i rekkefølge.
 *     `ok` sletter raden. Permanent avvisning (CONFLICT, NOT_FOUND, FORBIDDEN, BAD_REQUEST,
 *     PRECONDITION_FAILED) sletter raden, nuller den lokale forespørselen og lagrer meldingen
 *     som dagens banner — aldri stille tap. Nettfeil lar køen stå (forsøk +1) og stopper.
 *  Pullen overskriver `retur_forespurt_ved` fra serveren; serveren vinner.
 * ============================================================================ */

type TrpcKlient = ReturnType<typeof trpc.useUtils>["client"];

let versjon = 0;
const lyttere = new Set<() => void>();
function bump(): void {
  versjon += 1;
  for (const l of lyttere) l();
}
/** Hook: endres når en forespørsel registreres eller køen sendes — legg i avhengighetene. */
export function useReturForesporselVersjon(): number {
  return useSyncExternalStore(
    (l) => {
      lyttere.add(l);
      return () => {
        lyttere.delete(l);
      };
    },
    () => versjon,
  );
}

/** Optimistisk lokal skriving + kø. Idempotent: en dag med åpen forespørsel legges ikke i køen. */
export function registrerBeOmRetur(args: { userId: string; sheetId: string; kommentar?: string | null }): boolean {
  const db = hentDatabase();
  if (!db) return false;
  const dag = db
    .select({ ved: dagsseddelLocal.returForespurtVed })
    .from(dagsseddelLocal)
    .where(and(eq(dagsseddelLocal.id, args.sheetId), eq(dagsseddelLocal.userId, args.userId)))
    .get();
  if (!dag) return false;
  if (dag.ved) return true;
  const naa = Date.now();
  db.update(dagsseddelLocal)
    .set({ returForespurtVed: new Date(naa).toISOString(), returForesporselFeil: null })
    .where(eq(dagsseddelLocal.id, args.sheetId))
    .run();
  db.insert(returForesporselKo)
    .values({
      id: randomUUID(),
      userId: args.userId,
      sheetId: args.sheetId,
      kommentar: args.kommentar?.trim() || null,
      opprettet: naa,
      forsok: 0,
      feilmelding: null,
    })
    .run();
  bump();
  return true;
}

/** Står en forespørsel i køen for dagen (ikke sendt ennå)? Gir «sendes når du er på nett». */
export function harVentendeReturForesporsel(sheetId: string): boolean {
  const db = hentDatabase();
  if (!db) return false;
  return !!db.select({ id: returForesporselKo.id }).from(returForesporselKo).where(eq(returForesporselKo.sheetId, sheetId)).get();
}

/** Har dagen minst én attestert linje (timer, tillegg eller maskin) etter siste pull? */
export function harAttestertLinjeLokalt(sheetId: string): boolean {
  const db = hentDatabase();
  if (!db) return false;
  for (const tabell of [sheetTimerLocal, sheetTilleggLocal, sheetMachineLocal]) {
    const rad = db
      .select({ id: tabell.id })
      .from(tabell)
      .where(and(eq(tabell.dagsseddelId, sheetId), eq(tabell.attestertStatus, "attestert")))
      .get();
    if (rad) return true;
  }
  return false;
}

export type ReturVisning = {
  /** [Be om retur] vises. */
  knapp: boolean;
  /** «Retur forespurt {{tid}}» vises med dette tidspunktet (null = skjult). */
  forespurtVed: string | null;
  /** «Sendes når du er på nett» — forespørselen står i køen. */
  venterNett: boolean;
  /** Avvist forespørsel (banner, kan lukkes). null = skjult. */
  feil: string | null;
};

/**
 * Hva dagen viser om retur (Kenneth «4 … felter som er skjult når de ikke er relevante»):
 * knappen bare der `kanBeOmRetur` sier ja og ingen forespørsel er åpen eller i kø;
 * «Retur forespurt» bare mens forespørselen er åpen; avvisningen bare når den finnes.
 */
export function returVisning(p: {
  status: string;
  harAttestertLinje: boolean;
  returForespurtVed: string | null;
  iKo: boolean;
  feil: string | null;
}): ReturVisning {
  const apen = !!p.returForespurtVed || p.iKo;
  return {
    knapp: !apen && kanBeOmRetur({ status: p.status, harAttestertLinje: p.harAttestertLinje, returForespurtVed: null }),
    forespurtVed: apen ? (p.returForespurtVed ?? null) : null,
    venterNett: p.iKo,
    feil: p.feil || null,
  };
}

/** Les dagens retur-tilstand fra den lokale databasen. */
export function lesReturVisning(sheetId: string): ReturVisning {
  const db = hentDatabase();
  const tom: ReturVisning = { knapp: false, forespurtVed: null, venterNett: false, feil: null };
  if (!db) return tom;
  const dag = db
    .select({
      status: dagsseddelLocal.status,
      ved: dagsseddelLocal.returForespurtVed,
      feil: dagsseddelLocal.returForesporselFeil,
    })
    .from(dagsseddelLocal)
    .where(eq(dagsseddelLocal.id, sheetId))
    .get();
  if (!dag) return tom;
  return returVisning({
    status: dag.status,
    harAttestertLinje: harAttestertLinjeLokalt(sheetId),
    returForespurtVed: dag.ved,
    iKo: harVentendeReturForesporsel(sheetId),
    feil: dag.feil,
  });
}

/** Lukk banneret for en avvist forespørsel. */
export function lukkReturForesporselFeil(sheetId: string): void {
  const db = hentDatabase();
  if (!db) return;
  db.update(dagsseddelLocal).set({ returForesporselFeil: null }).where(eq(dagsseddelLocal.id, sheetId)).run();
  bump();
}

/** Server-avvisning som ikke løses ved å prøve igjen (vs. nett-/tokenfeil). */
function erPermanent(e: unknown): boolean {
  const kode = (e as { data?: { code?: string } })?.data?.code;
  return (
    kode === "CONFLICT" ||
    kode === "NOT_FOUND" ||
    kode === "FORBIDDEN" ||
    kode === "BAD_REQUEST" ||
    kode === "PRECONDITION_FAILED"
  );
}

/** Send brukerens ventende forespørsler i rekkefølge. Nettfeil stopper og lar køen stå. */
export async function sendReturForesporselKo(
  klient: TrpcKlient,
  userId: string,
): Promise<{ sendt: number; avvist: number; venter: number }> {
  const db = hentDatabase();
  const res = { sendt: 0, avvist: 0, venter: 0 };
  if (!db) return res;
  const ko = db
    .select()
    .from(returForesporselKo)
    .where(eq(returForesporselKo.userId, userId))
    .orderBy(asc(returForesporselKo.opprettet), sql`rowid`)
    .all();

  for (let i = 0; i < ko.length; i++) {
    const kall = ko[i]!;
    try {
      await klient.timer.dagsseddel.beOmRetur.mutate({
        id: kall.sheetId,
        ...(kall.kommentar ? { kommentar: kall.kommentar } : {}),
      });
      res.sendt++;
    } catch (e) {
      if (!erPermanent(e)) {
        db.update(returForesporselKo)
          .set({ forsok: kall.forsok + 1, feilmelding: e instanceof Error ? e.message : String(e) })
          .where(eq(returForesporselKo.id, kall.id))
          .run();
        res.venter = ko.length - i;
        break;
      }
      console.warn("[RETUR-FORESPORSEL] avvist av server:", e);
      // Aldri stille tap: forespørselen er ikke registrert — knappen kommer tilbake og
      // dagen viser hvorfor.
      db.update(dagsseddelLocal)
        .set({ returForespurtVed: null, returForesporselFeil: e instanceof Error ? e.message : String(e) })
        .where(eq(dagsseddelLocal.id, kall.sheetId))
        .run();
      res.avvist++;
    }
    db.delete(returForesporselKo)
      .where(and(eq(returForesporselKo.id, kall.id), eq(returForesporselKo.userId, userId)))
      .run();
  }
  if (ko.length > 0) bump();
  return res;
}

import { erKvitteringPdf } from "@sitedoc/shared";
import type { UtleggOrdning } from "@sitedoc/shared";
import { sheetTilleggLocal, sheetUtleggLocal, sheetUtleggVedleggLocal } from "../db/schema";
import type { LokalDb } from "./dagsforslagInput";
import type { NyKoOppforing } from "../providers/OpplastingsKoProvider";
import { sikreLokalKortId } from "./kortIdLokal";

/** Kvitteringsbilde tatt i modalen, lagret lokalt — ikke registrert ennå. */
export type PendingKvittering = {
  lokalSti: string;
  filnavn: string;
  filstorrelse?: number;
  gpsLat?: number;
  gpsLng?: number;
  /** Utelatt = "image/jpeg" (utkast fra før PDF-kvittering). PDF: Kenneth 2026-12-05 «Ja». */
  mimeType?: string;
};

/**
 * Ett nytt utlegg slik `UtleggRadModal` bygger det (ORDRE Tillegg/Utlegg i
 * Bekreft dag). Ordning og `foertVed` stemples i modalen ved føring — samme
 * øyeblikk som før — selv om Bekreft dag skriver raden senere.
 */
export type NyttUtlegg = {
  id: string;
  projectId: string;
  expenseCategoryId: string;
  belop: number | null;
  kommentar: string | null;
  ordningVedFoering: UtleggOrdning;
  foertVed: number;
  kvittering: PendingKvittering | null;
  /** Prosjektkortets byggeplass/underprosjekt (2026-11-13). Utelatt/null = arv. */
  byggeplassId?: string | null;
  externalCostObjectId?: string | null;
  /**
   * Bekreft dag (ORDRE 25, Kenneth 2026-11-16): datokortets dato — linja
   * lagres på den datoens dagsseddel. Utelatt (utkast fra før 25) =
   * startdatoens kort (`kortForLinje`). Skrives ikke til DB.
   */
  dato?: string;
  /**
   * Ordre c (spec § 5.1): kortet linja hører til (Bekreft dag: valgt kort).
   * Skrives på raden; utelatt = regel 3 (`sikreLokalKortId`), som før.
   */
  kortId?: string;
};

/**
 * Skriver utleggsraden + evt. kvitterings-vedlegg på `sheetId`. Raden skrives
 * FØR vedlegget (server-row-orden). Returnerer køoppføringen som kalleren
 * legger i opplastingskøen (`leggIKo`) — null uten kvittering.
 * Delt av prosjektkortet (modalen skriver straks) og Bekreft dag (skriver ved
 * [Bekreft og lagre]).
 */
export function skrivUtlegg(
  db: LokalDb,
  sheetId: string,
  u: NyttUtlegg,
  nyId: () => string,
): NyKoOppforing | null {
  db.insert(sheetUtleggLocal)
    .values({
      id: u.id,
      dagsseddelId: sheetId,
      projectId: u.projectId,
      expenseCategoryId: u.expenseCategoryId,
      belop: u.belop,
      kommentar: u.kommentar,
      ordningVedFoering: u.ordningVedFoering,
      foertVed: u.foertVed,
      byggeplassId: u.byggeplassId ?? null,
      externalCostObjectId: u.externalCostObjectId ?? null,
      kortId: u.kortId ?? null,
      sistEndretLokalt: u.foertVed,
    })
    .run();
  // Kort-id (prosjektkort-kortid-spec § 2.4, M9): samme regel som serveren (regel 3, K6).
  sikreLokalKortId(db, sheetId);
  const k = u.kvittering;
  if (!k) return null;
  const vedleggId = nyId();
  db.insert(sheetUtleggVedleggLocal)
    .values({
      id: vedleggId,
      sheetUtleggId: u.id,
      lokalSti: k.lokalSti,
      serverUrl: null,
      filnavn: k.filnavn,
      mimeType: k.mimeType ?? "image/jpeg",
      filstorrelse: k.filstorrelse,
      sistEndretLokalt: u.foertVed,
    })
    .run();
  return {
    sheetUtleggId: u.id,
    objektId: u.id,
    vedleggId,
    lokalSti: k.lokalSti,
    filnavn: k.filnavn,
    mimeType: k.mimeType ?? "image/jpeg",
    filstorrelse: k.filstorrelse,
    gpsLat: k.gpsLat,
    gpsLng: k.gpsLng,
    gpsAktivert: !erKvitteringPdf(k.mimeType),
  };
}

/**
 * Ett lønnstillegg fra Bekreft dag (samme felt som `TilleggRadModal.onLagre`).
 * Knyttet til sedel + prosjekt, ikke til en arbeidsrad.
 */
export type NyttLonnstillegg = {
  lokalId: string;
  projectId: string;
  tilleggId: string;
  antall: number;
  kommentar: string | null;
  /** Prosjektkortets byggeplass/underprosjekt (2026-11-13). Utelatt/null = arv. */
  byggeplassId?: string | null;
  externalCostObjectId?: string | null;
  /**
   * Bekreft dag (ORDRE 25, Kenneth 2026-11-16): datokortets dato — linja
   * lagres på den datoens dagsseddel. Utelatt (utkast fra før 25) =
   * startdatoens kort (`kortForLinje`). Skrives ikke til DB.
   */
  dato?: string;
  /**
   * Ordre c (spec § 5.1): kortet linja hører til (Bekreft dag: valgt kort).
   * Skrives på raden; utelatt = regel 3 (`sikreLokalKortId`), som før.
   */
  kortId?: string;
  /**
   * Kenneth 2026-12-06 («Et tillegg som hører til et prosjekt, kan ikke stå uten jobb»): timeraden
   * tillegget føres mot (dagskort). Utelatt = ingen kobling, som før.
   */
  sheetTimerId?: string | null;
};

/** Skriver lønnstillegget på `sheetId` — samme verdier som prosjektkortets `leggTil`. */
export function skrivLonnstillegg(db: LokalDb, sheetId: string, l: NyttLonnstillegg, naa: number): void {
  db.insert(sheetTilleggLocal)
    .values({
      id: l.lokalId,
      dagsseddelId: sheetId,
      projectId: l.projectId,
      tilleggId: l.tilleggId,
      antall: l.antall,
      kommentar: l.kommentar,
      byggeplassId: l.byggeplassId ?? null,
      externalCostObjectId: l.externalCostObjectId ?? null,
      kortId: l.kortId ?? null,
      sheetTimerId: l.sheetTimerId ?? null,
      sistEndretLokalt: naa,
    })
    .run();
  // Kort-id (prosjektkort-kortid-spec § 2.4, M9): samme regel som serveren (regel 3, K6).
  sikreLokalKortId(db, sheetId);
}

import { eq, inArray } from "drizzle-orm";
import {
  opplastingsKo,
  sheetMachineLocal,
  sheetTilleggLocal,
  sheetTilleggVedleggLocal,
  sheetUtleggLocal,
  sheetUtleggVedleggLocal,
  slettedeRaderLocal,
} from "../db/schema";
import type { LokalDb } from "./dagsforslagInput";

type Tx = Parameters<Parameters<LokalDb["transaction"]>[0]>[0];

/**
 * ORDRE 2026-12-08 (FASIT «jeg slettet ingen kort», Kenneth 2026-12-08): en tillegg-/utleggslinje
 * som slettes lokalt, tar vedleggsradene og køoppføringene sine med i SAMME transaksjon som
 * tombstonen. Før ble bildet stående i køen, registrert mot en linje som ikke fantes, og ryddet
 * stille bort («Forkaster kvittering»).
 *
 * Returnerer de lokale filstiene som kaller sletter etterpå (`slettLokaltBilde`) — filsletting
 * er asynkron og React Native-avhengig, så den holdes utenfor denne rene funksjonen.
 */
export function ryddVedleggOgKo(tx: Tx, type: "tillegg" | "utlegg", radIder: readonly string[]): string[] {
  if (radIder.length === 0) return [];
  const ider = [...radIder];
  const filer = new Set<string>();
  if (type === "tillegg") {
    for (const v of tx.select({ s: sheetTilleggVedleggLocal.lokalSti }).from(sheetTilleggVedleggLocal).where(inArray(sheetTilleggVedleggLocal.sheetTilleggId, ider)).all()) {
      if (v.s) filer.add(v.s);
    }
    for (const k of tx.select({ s: opplastingsKo.lokalSti }).from(opplastingsKo).where(inArray(opplastingsKo.sheetTilleggId, ider)).all()) {
      filer.add(k.s);
    }
    tx.delete(sheetTilleggVedleggLocal).where(inArray(sheetTilleggVedleggLocal.sheetTilleggId, ider)).run();
    tx.delete(opplastingsKo).where(inArray(opplastingsKo.sheetTilleggId, ider)).run();
  } else {
    for (const v of tx.select({ s: sheetUtleggVedleggLocal.lokalSti }).from(sheetUtleggVedleggLocal).where(inArray(sheetUtleggVedleggLocal.sheetUtleggId, ider)).all()) {
      if (v.s) filer.add(v.s);
    }
    for (const k of tx.select({ s: opplastingsKo.lokalSti }).from(opplastingsKo).where(inArray(opplastingsKo.sheetUtleggId, ider)).all()) {
      filer.add(k.s);
    }
    tx.delete(sheetUtleggVedleggLocal).where(inArray(sheetUtleggVedleggLocal.sheetUtleggId, ider)).run();
    tx.delete(opplastingsKo).where(inArray(opplastingsKo.sheetUtleggId, ider)).run();
  }
  return [...filer];
}

/**
 * Søppelbøtta på tillegg, utlegg og maskin (etter «Slett rad» i modalen): linja slettes og
 * tombstonen skrives atomisk (S-A), og for tillegg/utlegg ryddes vedlegg og kø (`ryddVedleggOgKo`).
 */
export function slettLinjeLokalt(
  db: LokalDb,
  a: { type: "tillegg" | "utlegg" | "maskin"; sheetId: string; radId: string; naa: number },
): string[] {
  let filer: string[] = [];
  db.transaction((tx) => {
    if (a.type === "tillegg") tx.delete(sheetTilleggLocal).where(eq(sheetTilleggLocal.id, a.radId)).run();
    else if (a.type === "utlegg") tx.delete(sheetUtleggLocal).where(eq(sheetUtleggLocal.id, a.radId)).run();
    else tx.delete(sheetMachineLocal).where(eq(sheetMachineLocal.id, a.radId)).run();
    tx.insert(slettedeRaderLocal)
      .values({ radId: a.radId, dagsseddelId: a.sheetId, radType: a.type, slettetVed: a.naa })
      .onConflictDoNothing()
      .run();
    if (a.type !== "maskin") filer = ryddVedleggOgKo(tx, a.type, [a.radId]);
  });
  return filer;
}

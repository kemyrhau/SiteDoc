import { and, eq } from "drizzle-orm";
import { sheetMachineLocal, sheetTilleggLocal } from "../db/schema";
import type { LokalDb } from "./dagsforslagInput";
import { radStatusFraServer } from "../utils/radStatus";

/**
 * M2 (Kenneth 2026-12-02 «Vi mangler dette på telefon»; B93 ja, regel 4): synken skriver aldri om
 * en attestert linje. Serveren melder tillegg og maskin den lot stå (`hoppetOverRader`); telefonen
 * erstatter sin kopi med serverens linje fra `hentMedId` — innhold, status og «Korrigert av».
 * En linje som er borte på serveren, slettes lokalt (som timerradene, R8).
 *
 * RETUR 2 D (aldri stille tap): en NY linje serveren stoppet på et stengt kort (B118), finnes ikke
 * på serveren. Funksjonen gir tilbake hvor mange linjer telefonen hadde som serveren ikke har, så
 * kalleren kan vise arbeideren at de ikke ble lagret.
 */

/** RETUR 2 D: meldingen PC gir for ny linje på stengt kort (`krevNyLinjeKortAapen`). */
export const STOPPET_NOKKEL = "timer.feil.harAttestertLinje";

type Tall = number | string | { toString(): string } | null;
type KorrigeringUt = { avNavn?: string | null; ved?: string | Date } | undefined;

export type KortForSpeiling = {
  tillegg?: Array<{
    id: string;
    projectId: string | null;
    tilleggId: string;
    antall: Tall;
    kommentar: string | null;
    byggeplassId?: string | null;
    externalCostObjectId?: string | null;
    sheetTimerId?: string | null;
    kortId?: string | null;
    attestertStatus?: string | null;
  }>;
  maskiner?: Array<{
    id: string;
    projectId: string | null;
    vehicleId: string;
    timer: Tall;
    mengde: Tall;
    enhet: string | null;
    fraTid?: string | null;
    tilTid?: string | null;
    byggeplassId?: string | null;
    externalCostObjectId?: string | null;
    sheetTimerId?: string | null;
    kortId?: string | null;
    attestertStatus?: string | null;
  }>;
  korrigeringer?: Partial<Record<"timer" | "tillegg" | "maskin", Record<string, KorrigeringUt>>>;
};

/** `hentMedId`-korrigering → pull-formen `{navn, ved}` (null = ingen). */
export function korrigertAvFraKort(k: KorrigeringUt): { navn: string | null; ved: string } | null {
  if (!k?.ved) return null;
  return { navn: k.avNavn ?? null, ved: new Date(k.ved).toISOString() };
}

const tall = (v: Tall): number | null => (v === null || v === undefined ? null : Number(v.toString()));

export function speilHoppedeTilleggOgMaskin(
  db: LokalDb,
  sp: { sheetId: string; naa: number; hoppedeTillegg?: string[]; hoppedeMaskiner?: string[] },
  kort: KortForSpeiling,
): number {
  let ikkeLagret = 0;
  const tillegg = new Map((kort.tillegg ?? []).map((t) => [t.id, t]));
  for (const id of sp.hoppedeTillegg ?? []) {
    const lokal = db.select().from(sheetTilleggLocal).where(eq(sheetTilleggLocal.id, id)).all()[0];
    db.delete(sheetTilleggLocal)
      .where(and(eq(sheetTilleggLocal.id, id), eq(sheetTilleggLocal.dagsseddelId, sp.sheetId)))
      .run();
    const s = tillegg.get(id);
    if (!s) {
      if (lokal && !lokal.paaServer) ikkeLagret++; // ny linje (R8-sletting på PC gir ingen melding)
      continue;
    }
    db.insert(sheetTilleggLocal)
      .values({
        id: s.id,
        dagsseddelId: sp.sheetId,
        projectId: s.projectId ?? lokal?.projectId ?? "",
        tilleggId: s.tilleggId,
        antall: tall(s.antall) ?? 0,
        kommentar: s.kommentar ?? null,
        byggeplassId: s.byggeplassId ?? null,
        externalCostObjectId: s.externalCostObjectId ?? null,
        sheetTimerId: s.sheetTimerId ?? null,
        kortId: s.kortId ?? lokal?.kortId ?? null,
        paaServer: true,
        ...radStatusFraServer({
          attestertStatus: s.attestertStatus,
          korrigertAv: korrigertAvFraKort(kort.korrigeringer?.tillegg?.[s.id]),
        }),
        sistEndretLokalt: sp.naa,
      })
      .run();
  }
  const maskiner = new Map((kort.maskiner ?? []).map((m) => [m.id, m]));
  for (const id of sp.hoppedeMaskiner ?? []) {
    const lokal = db.select().from(sheetMachineLocal).where(eq(sheetMachineLocal.id, id)).all()[0];
    db.delete(sheetMachineLocal)
      .where(and(eq(sheetMachineLocal.id, id), eq(sheetMachineLocal.dagsseddelId, sp.sheetId)))
      .run();
    const s = maskiner.get(id);
    if (!s) {
      if (lokal && !lokal.paaServer) ikkeLagret++; // ny linje (R8-sletting på PC gir ingen melding)
      continue;
    }
    db.insert(sheetMachineLocal)
      .values({
        id: s.id,
        dagsseddelId: sp.sheetId,
        projectId: s.projectId ?? lokal?.projectId ?? "",
        vehicleId: s.vehicleId,
        timer: tall(s.timer) ?? 0,
        mengde: tall(s.mengde),
        enhet: s.enhet ?? null,
        fraTid: s.fraTid ?? null,
        tilTid: s.tilTid ?? null,
        byggeplassId: s.byggeplassId ?? null,
        externalCostObjectId: s.externalCostObjectId ?? null,
        sheetTimerId: s.sheetTimerId ?? null,
        kortId: s.kortId ?? lokal?.kortId ?? null,
        paaServer: true,
        ...radStatusFraServer({
          attestertStatus: s.attestertStatus,
          korrigertAv: korrigertAvFraKort(kort.korrigeringer?.maskin?.[s.id]),
        }),
        sistEndretLokalt: sp.naa,
      })
      .run();
  }
  return ikkeLagret;
}

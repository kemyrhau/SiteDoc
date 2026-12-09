import { and, eq, inArray } from "drizzle-orm";
import type { hentDatabase } from "../db/database";
import { dagsseddelLocal, sheetTimerLocal } from "../db/schema";
import type { LagretBeskrivelseRad } from "../utils/beskrivelseRegel";
import { erReiseRadVisning } from "../utils/reiseRad";

type LokalDb = NonNullable<ReturnType<typeof hentDatabase>>;

/**
 * RETUR R33-T (avvik 2): arbeidsradene som alt er lagret på datoene, med effektivt
 * prosjekt og byggeplass (raden, ellers sedelens) — grunnlaget for den førende teksten i
 * Bekreft dag. Fraværsrader (`utenProsjekt`) er ikke arbeidsoppgaver og tas ikke med.
 * Bare select.
 */
export function hentLagredeArbeidsrader(
  db: LokalDb,
  args: { userId: string; datoer: readonly string[]; reiseLonnsartId: string | null },
): LagretBeskrivelseRad[] {
  if (args.datoer.length === 0) return [];
  const sedler = db
    .select({ id: dagsseddelLocal.id, dato: dagsseddelLocal.dato, projectId: dagsseddelLocal.projectId, byggeplassId: dagsseddelLocal.byggeplassId })
    .from(dagsseddelLocal)
    .where(and(eq(dagsseddelLocal.userId, args.userId), inArray(dagsseddelLocal.dato, [...args.datoer])))
    .all();
  if (sedler.length === 0) return [];
  const sedelFor = new Map(sedler.map((s) => [s.id, s]));
  return db
    .select()
    .from(sheetTimerLocal)
    .where(inArray(sheetTimerLocal.dagsseddelId, sedler.map((s) => s.id)))
    .all()
    .filter((r) => !r.utenProsjekt)
    .map((r) => {
      const s = sedelFor.get(r.dagsseddelId)!;
      return {
        id: r.id,
        dato: s.dato,
        projectId: r.projectId ?? s.projectId,
        byggeplassId: r.byggeplassId ?? s.byggeplassId ?? null,
        ecoId: r.externalCostObjectId ?? null,
        fraTid: r.fraTid ?? null,
        beskrivelse: r.beskrivelse ?? null,
        erReise: erReiseRadVisning(r.erReise ?? null, r.lonnsartId, args.reiseLonnsartId),
        attestertStatus: r.attestertStatus ?? null,
      };
    });
}

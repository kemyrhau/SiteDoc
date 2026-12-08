import { and, eq } from "drizzle-orm";
import { reiserForDelOpp } from "@sitedoc/shared";
import type { hentDatabase } from "../db/database";
import { dagsseddelLocal, sheetTimerLocal } from "../db/schema";
import type { TimerRad } from "../types/timer-detalj";
import { lesTimerModusLokalt } from "./organizationSettingKatalog";

type LokalDb = NonNullable<ReturnType<typeof hentDatabase>>;

/**
 * Runde 8 «Del opp» på telefonen: reisene som følger med timeraden — samme regel som serverens
 * `lesDelOppReiser` (testfunn steg 2, Kenneth 2026-11-28). Dagskort-modus: de åpne reisene i
 * timeradens prosjekt uansett kort og byggeplass, ut bare under prosjektets første timerad og
 * hjem under den siste (shared `reiserForDelOpp`). Prosjektkort-modus: reisene i samme kort.
 * Reise under terskel (Kenneth 2026-12-08): telefonen bærer `arbeidReiseRetning` — en arbeidstid-
 * reise er reise her også (samme regel som serveren).
 */
export function lesReiserLokalt(db: LokalDb, o: TimerRad): TimerRad[] {
  if (o.erReise || o.arbeidReiseRetning != null || !o.projectId) return [];
  const sedel = db.select().from(dagsseddelLocal).where(eq(dagsseddelLocal.id, o.dagsseddelId)).all()[0];
  const prosjektkort = sedel ? lesTimerModusLokalt(sedel.organizationId) === "prosjektkort" : false;
  const rader = db
    .select()
    .from(sheetTimerLocal)
    .where(and(eq(sheetTimerLocal.dagsseddelId, o.dagsseddelId), eq(sheetTimerLocal.projectId, o.projectId)))
    .all();
  if (prosjektkort) {
    return rader.filter(
      (r) =>
        r.id !== o.id &&
        (r.erReise === true || r.arbeidReiseRetning != null) &&
        o.kortId !== null &&
        r.kortId === o.kortId,
    );
  }
  const medRetning = (r: TimerRad) => ({
    ...r,
    arbeidReiseRetning: r.arbeidReiseRetning === "ut" || r.arbeidReiseRetning === "retur" ? r.arbeidReiseRetning : null,
  });
  const valgt = new Set(reiserForDelOpp(medRetning(o), rader.map(medRetning)).map((r) => r.id));
  return rader.filter((r) => valgt.has(r.id)).sort((a, b) => (a.fraTid ?? "").localeCompare(b.fraTid ?? ""));
}

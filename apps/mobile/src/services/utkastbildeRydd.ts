import { hentDatabase } from "../db/database";
import { dagsseddelLocal } from "../db/schema";
import { ryddUtkastbilder } from "./utkastbilde";

/**
 * o13 rydderegel 1 + 3 mot den lokale databasen: utkastbilder på sedler som ikke lenger finnes
 * lokalt (dagen slettet her eller av synken) eller som er eldre enn 30 dager, slettes. Kjøres etter
 * hver timersynk (TimerSyncProvider). Best-effort: feil velter aldri synken.
 */
export async function ryddUtkastbilderMotDb(): Promise<void> {
  const db = hentDatabase();
  if (!db) return;
  const ider = new Set(
    db.select({ id: dagsseddelLocal.id }).from(dagsseddelLocal).all().map((r) => r.id),
  );
  await ryddUtkastbilder((id) => ider.has(id));
}

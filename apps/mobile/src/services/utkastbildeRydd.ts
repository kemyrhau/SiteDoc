import { hentDatabase } from "../db/database";
import { dagsseddelLocal } from "../db/schema";
import { ryddUtkastbilder } from "./utkastbilde";

/**
 * o13 rydderegel 1 + 3 mot den lokale databasen: utkastbilder på dager (bruker + dato) som ikke
 * lenger har sedel lokalt (dagen slettet her eller av synken; ny sedel-id fra forsoningen teller
 * ikke som slettet) eller som er eldre enn 30 dager, slettes. Kjøres etter
 * hver timersynk (TimerSyncProvider). Best-effort: feil velter aldri synken.
 */
export async function ryddUtkastbilderMotDb(): Promise<void> {
  const db = hentDatabase();
  if (!db) return;
  const dager = new Set(
    db
      .select({ userId: dagsseddelLocal.userId, dato: dagsseddelLocal.dato })
      .from(dagsseddelLocal)
      .all()
      .map((r) => `${r.userId}::${r.dato}`),
  );
  await ryddUtkastbilder((d) => dager.has(`${d.userId}::${d.dato}`));
}

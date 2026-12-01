import { TRPCError } from "@trpc/server";
import { effektivTilstand, modulFamilie } from "./resolver";

/**
 * Serversperre for prosedyrer som bare modulskjulte prosjektsider bruker (Kenneth 01.12:
 * «Sider som bare skal finnes når en modul er på, skal selv sjekke modulen, ikke bare
 * menyen.»). Kalles ETTER medlemskaps-/adminsjekken, så ikke-medlemmer fortsatt får FORBIDDEN.
 *
 * Kun prosjektfamilien (ProjectModule `aktiv`, via `effektivTilstand`). Firmamodulene har egne
 * adaptere (`krevTimerAktivert`, `krevVarelagerAktivert`, `krevMaskinAktivert`).
 * Samme feilkode som vareforbruk (`PRECONDITION_FAILED`).
 */
export async function krevProsjektModul(projectId: string, slug: string): Promise<void> {
  if (modulFamilie(slug) !== "prosjekt") {
    throw new Error(`krevProsjektModul: «${slug}» er ikke en prosjektmodul`);
  }
  if (!(await effektivTilstand(slug, { prosjektId: projectId }))) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: `Modulen «${slug}» er ikke aktivert på dette prosjektet`,
    });
  }
}

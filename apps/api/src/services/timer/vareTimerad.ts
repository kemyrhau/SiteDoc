import { prisma } from "@sitedoc/db";
import { prismaVarelager } from "@sitedoc/db-varelager";
import { lesTimerModus } from "@sitedoc/shared";
import { nokkelFeil } from "../../trpc/feilformat";

/* ============================================================================
 *  Vare krever timerad i dagskort-modus (Kenneth 2026-12-06, «Kan vare føres uten timerad?»:
 *  «nei»). Grunnregelen «Varer, utlegg, tillegg … disse må knyttes til menneskets timer»
 *  (vedtak-timer-web.md § Dagskort-modus) gjelder; runde 12-valget «Ingen timerad» for vare er
 *  fjernet. Prosjektkort-modus er unntatt og uendret. Eksisterende linjer uten timerad røres ikke.
 * ============================================================================ */

/** Fører firmaet timer i dagskort-modus (firmavalget, standard dagskort)? */
export async function erDagskortFirma(organizationId: string): Promise<boolean> {
  const s = await prisma.organizationSetting.findUnique({
    where: { organizationId },
    select: { timerRegistreringsmodus: true },
  });
  return lesTimerModus(s?.timerRegistreringsmodus) === "dagskort";
}

/** Ny vare på en dag i et dagskort-firma uten gyldig timerad avvises. */
export function vareTimeradPaakrevdFeil() {
  return nokkelFeil(
    "BAD_REQUEST",
    "Varen må stå på en timerad med arbeid i samme prosjekt på dagsseddelen.",
    "vareforbruk.timeradPaakrevd",
  );
}

/**
 * Svar 3 (orkestrator 2026-12-06): en timerad som en vare står på slettes ikke i dagskort-modus —
 * «Flytt varen først», ingen stille flytting. Permanent avvisning (PRECONDITION_FAILED), også for
 * telefonens synk. Prosjektkort-modus: uendret.
 */
export async function krevIngenVarePaaTimerad(
  organizationId: string,
  sheetId: string,
  timerIder: readonly string[],
): Promise<void> {
  if (timerIder.length === 0) return;
  const antall = await prismaVarelager.vareforbruk.count({
    where: { dagsseddelId: sheetId, sheetTimerId: { in: [...timerIder] } },
  });
  if (antall === 0 || !(await erDagskortFirma(organizationId))) return;
  throw nokkelFeil(
    "PRECONDITION_FAILED",
    `Timeraden har ${antall} vare(r) — flytt varen til en annen timerad først`,
    "timer.feil.timeradHarVare",
    { antall },
  );
}

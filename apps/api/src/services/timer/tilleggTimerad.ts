import type { Prisma, PrismaClient } from "@sitedoc/db-timer";
import { nokkelFeil } from "../../trpc/feilformat";
import { erDagskortFirma } from "./vareTimerad";

/* ============================================================================
 *  Tillegg krever timerad i dagskort-modus. Kenneth 2026-12-06: «kost -> ingen timerad -> skal
 *  ikke være lov», «kurs er også en timerad», og «ja» til: «Hvert tillegg står på en timerad. På en
 *  prosjektdag står kost på en jobb. På en kursdag står kost og losji på kursraden eller på
 *  kursreisen, begge uten prosjekt. Sletter du raden, spør modalen hva som skal skje med
 *  tillegget, slik den gjør for vare. Telefonen får samme regel.»
 *
 *  - Hvert tillegg føres mot en timerad (ny rad, eller når en rad kobles fra / bytter prosjekt):
 *    med prosjekt en timerad i samme prosjekt, uten prosjekt en reise uten prosjekt (kursreisen,
 *    KØ V5, `validerTilleggUtenProsjekt`). 🟡 Kursraden venter på svar (GATE O3 punkt 2). Erstatter runde 11-valget «Ingen timerad».
 *  - Eldre tillegg uten timerad blir stående (ingen migrering, ingen sletting) og kan redigeres
 *    uten å kobles.
 *  - Prosjektkort-modus er unntatt og uendret.
 * ============================================================================ */

type Klient = PrismaClient | Prisma.TransactionClient;

/** Nytt tillegg uten timerad i et dagskort-firma avvises. */
export function tilleggTimeradPaakrevdFeil() {
  return nokkelFeil(
    "BAD_REQUEST",
    "Dette tillegget føres mot en timerad. Velg timeraden det hører til.",
    "timer.tillegg.timeradPaakrevd",
  );
}

/** Ved føring: et tillegg uten timerad avvises i dagskort-firma, med og uten prosjekt. */
export async function krevTimeradForTillegg(
  organizationId: string,
  rad: { sheetTimerId?: string | null },
): Promise<void> {
  if (rad.sheetTimerId) return;
  if (await erDagskortFirma(organizationId)) throw tilleggTimeradPaakrevdFeil();
}

/**
 * Ved oppdatering: raden slik den blir lagret. Avvises bare når en koblet rad kobles fra, eller
 * prosjektet byttes uten ny timerad — et eldre tillegg uten timerad kan fortsatt rettes.
 */
export async function krevTimeradVedTilleggOppdatering(
  organizationId: string,
  args: { sheetTimerId: string | null; varKoblet: boolean; prosjektEndres: boolean },
): Promise<void> {
  if (args.sheetTimerId) return;
  if (!args.varKoblet && !args.prosjektEndres) return;
  if (await erDagskortFirma(organizationId)) throw tilleggTimeradPaakrevdFeil();
}

/**
 * Telefonens kø (`syncBatch`), GATE O3 vilkår 6: et NYTT tillegg (ikke lagret på sedelen før)
 * uten timerad avvises i et dagskort-firma — permanent avvisning, som vare uten timerad
 * (`vareforbruk.ts`, Kenneth 2026-12-06 «nei»). Lagrede tillegg (også eldre uten timerad) står.
 */
export async function krevTimeradForNyeSynkTillegg(
  organizationId: string,
  rader: ReadonlyArray<{ id: string; sheetTimerId?: string | null }>,
  lagret: ReadonlyMap<string, string | null>,
): Promise<void> {
  if (!rader.some((r) => !lagret.has(r.id) && !r.sheetTimerId)) return;
  if (await erDagskortFirma(organizationId)) throw tilleggTimeradPaakrevdFeil();
}

/**
 * Synk (`sikreTimeradKoblingEtterSync`): koblingen er gyldig når timeraden finnes i samme prosjekt.
 * Uten prosjekt: tillegg og utlegg bare på en reise uten prosjekt (KØ V5, RETUR 4 R9) — ferie og
 * sykdom bærer ikke tillegg. 🟡 Kursraden («kurs er også en timerad», Kenneth 2026-12-06) venter på
 * svar: dataene skiller ikke kurs fra ferie og sykdom (GATE O3 punkt 2).
 */
export function koblingUgyldig(
  rad: { projectId: string | null },
  timerad: { projectId: string | null; erReise: boolean; utenProsjekt: boolean } | undefined,
): boolean {
  if (!timerad || timerad.projectId !== rad.projectId) return true;
  if (rad.projectId !== null) return false;
  return !(timerad.utenProsjekt && timerad.erReise);
}

/** Tillegg som står på timeradene (utenom `unntatt`, som slettes i samme kall). */
export async function tilleggPaaTimerader(
  klient: Klient,
  sheetId: string,
  timerIder: readonly string[],
  unntatt: readonly string[] = [],
) {
  if (timerIder.length === 0) return [];
  return klient.sheetTillegg.findMany({
    where: {
      sheetId,
      sheetTimerId: { in: [...timerIder] },
      ...(unntatt.length > 0 ? { id: { notIn: [...unntatt] } } : {}),
    },
  });
}

/**
 * En timerad som et tillegg står på, slettes ikke i dagskort-modus uten bekreftelse
 * — «Flytt tillegget først», ingen stille frakobling. Permanent avvisning (PRECONDITION_FAILED),
 * også for telefonens synk. Prosjektkort-modus: uendret (koblingen nulles som før).
 */
export async function krevIngenTilleggPaaTimerad(
  klient: Klient,
  organizationId: string,
  sheetId: string,
  timerIder: readonly string[],
  unntatt: readonly string[] = [],
): Promise<void> {
  const tillegg = await tilleggPaaTimerader(klient, sheetId, timerIder, unntatt);
  if (tillegg.length === 0 || !(await erDagskortFirma(organizationId))) return;
  throw nokkelFeil(
    "PRECONDITION_FAILED",
    `Timeraden har ${tillegg.length} tillegg — flytt tillegget til en annen timerad først`,
    "timer.feil.timeradHarTillegg",
    { antall: tillegg.length },
  );
}

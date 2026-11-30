import type { Prisma, PrismaClient as PrismaClientTimer } from "@sitedoc/db-timer";
import { tilleggKreverTimerad } from "@sitedoc/shared";

/**
 * Retur 1 runde 6 (Kenneth 2026-11-27: «Ja, arv timeraden»): tillegg og utlegg som er koblet
 * til en timerad (bare dagskort — prosjektkort lagrer aldri kobling), har alltid timeradens
 * underprosjekt. Serveren utleder (ikke avviser): et annet underprosjekt i input lagres som
 * timeradens. Ukoblede rader (eldre data, prosjektkort) beholder eget valg. Attestert og
 * erstattet tillegg står (S5). Samme mønster som runde 7 for maskin og vare
 * (`arvTimeradEco.ts` på `fix/timer-r7`); slås sammen etter begge merger.
 */

type EcoTx = Prisma.TransactionClient | PrismaClientTimer;

/** Timeradens underprosjekt; `undefined` når raden ikke finnes eller ikke er oppgitt (ingen arv). */
export async function ecoForTimeradTilleggUtlegg(
  prismaTimer: Pick<EcoTx, "sheetTimer">,
  sheetTimerId: string | null | undefined,
): Promise<string | null | undefined> {
  if (!sheetTimerId) return undefined;
  const t = await prismaTimer.sheetTimer.findUnique({
    where: { id: sheetTimerId },
    select: { externalCostObjectId: true },
  });
  return t ? (t.externalCostObjectId ?? null) : undefined;
}

/**
 * Vedtak punkt 10, V2 (Kenneth 2026-11-29: «dersom timeraden er på feil prosjekt, må den flyttes
 * og smusstillegg arver flyttingen»): et tillegg av typen «Prosjekt og timerad» som er koblet til
 * en timerad, står på timeradens byggeplass. Gir timeradens `byggeplassId` (null = sedelens, som
 * på timeraden), eller `undefined` når det ikke arves (annen type, ingen kobling, rad finnes ikke).
 */
export async function byggeplassForTimeradTillegg(
  prismaTimer: Pick<EcoTx, "sheetTimer" | "tillegg">,
  tilleggId: string,
  sheetTimerId: string | null | undefined,
): Promise<string | null | undefined> {
  if (!sheetTimerId) return undefined;
  const [type, timerad] = await Promise.all([
    prismaTimer.tillegg.findUnique({ where: { id: tilleggId }, select: { prosjektkrav: true } }),
    prismaTimer.sheetTimer.findUnique({ where: { id: sheetTimerId }, select: { byggeplassId: true } }),
  ]);
  if (!type || !timerad || !tilleggKreverTimerad(type.prosjektkrav)) return undefined;
  return timerad.byggeplassId ?? null;
}

/**
 * RETUR 6 punkt 7 (Kenneth 2026-11-30, «følg anbefaling»): et utlegg koblet til en REISE i samme
 * prosjekt står på reisens byggeplass, slik tillegget står på timeradens (V2). Gir reisens
 * `byggeplassId` (null = sedelens, som på reisen), eller `undefined` når det ikke arves (arbeidsrad,
 * annet prosjekt, uten prosjekt, ingen kobling).
 */
export async function byggeplassForReiseUtlegg(
  prismaTimer: Pick<EcoTx, "sheetTimer">,
  sheetTimerId: string | null | undefined,
  projectId: string | null,
): Promise<string | null | undefined> {
  if (!sheetTimerId || projectId === null) return undefined;
  const t = await prismaTimer.sheetTimer.findUnique({
    where: { id: sheetTimerId },
    select: { projectId: true, byggeplassId: true, erReise: true },
  });
  if (!t || !t.erReise || t.projectId !== projectId) return undefined;
  return t.byggeplassId ?? null;
}

/**
 * Gir alle koblede tillegg og utlegg på sedelen timeradens underprosjekt der det avviker.
 * V2 (vedtak punkt 10): et tillegg av typen «Prosjekt og timerad» får også timeradens byggeplass,
 * når det står i timeradens prosjekt. Alle stier som flytter en timerad, kaller denne.
 * Kalles i transaksjonen etter skrivingen og FØR `sikreKortId`: kort-id nulles på radene
 * som endres, så regel 3 legger dem i kortet som passer det nye stedet.
 * Returnerer antall rader som ble endret.
 */
export async function arvTimeradEcoForTilleggUtlegg(tx: EcoTx, sheetId: string): Promise<number> {
  const koblet = { sheetId, sheetTimerId: { not: null } };
  const [tillegg, utlegg] = await Promise.all([
    tx.sheetTillegg.findMany({
      where: koblet,
      select: {
        id: true,
        sheetTimerId: true,
        projectId: true,
        byggeplassId: true,
        externalCostObjectId: true,
        attestertStatus: true,
        tillegg: { select: { prosjektkrav: true } },
      },
    }),
    tx.sheetUtlegg.findMany({
      where: koblet,
      select: { id: true, sheetTimerId: true, projectId: true, byggeplassId: true, externalCostObjectId: true },
    }),
  ]);
  const aapneTillegg = tillegg.filter((r) => r.attestertStatus !== "attestert" && r.attestertStatus !== "erstattet");
  if (aapneTillegg.length === 0 && utlegg.length === 0) return 0;
  const timer = await tx.sheetTimer.findMany({
    where: { id: { in: [...new Set([...aapneTillegg, ...utlegg].map((r) => r.sheetTimerId!))] } },
    select: { id: true, projectId: true, byggeplassId: true, externalCostObjectId: true, erReise: true },
  });
  const timerad = new Map(timer.map((t) => [t.id, t]));
  const ecoPerRad = new Map(timer.map((t) => [t.id, t.externalCostObjectId ?? null]));
  const avvik = (r: { sheetTimerId: string | null; externalCostObjectId: string | null }) =>
    ecoPerRad.has(r.sheetTimerId!) && (r.externalCostObjectId ?? null) !== ecoPerRad.get(r.sheetTimerId!);
  /** V2: timeradens byggeplass for typen «Prosjekt og timerad» i samme prosjekt; ellers `undefined`. */
  const arvetByggeplass = (r: (typeof aapneTillegg)[number]): string | null | undefined => {
    const t = timerad.get(r.sheetTimerId!);
    if (!t || t.projectId !== r.projectId || !tilleggKreverTimerad(r.tillegg.prosjektkrav)) return undefined;
    return t.byggeplassId ?? null;
  };
  let endret = 0;
  for (const r of aapneTillegg) {
    const bp = arvetByggeplass(r);
    const bpAvvik = bp !== undefined && (r.byggeplassId ?? null) !== bp;
    if (!avvik(r) && !bpAvvik) continue;
    await tx.sheetTillegg.update({
      where: { id: r.id },
      data: {
        externalCostObjectId: ecoPerRad.get(r.sheetTimerId!) ?? null,
        ...(bp !== undefined ? { byggeplassId: bp } : {}),
        kortId: null,
      },
    });
    endret++;
  }
  // RETUR 6 punkt 7: utlegg på en reise i samme prosjekt følger reisens byggeplass.
  const reisensByggeplass = (r: (typeof utlegg)[number]): string | null | undefined => {
    const t = timerad.get(r.sheetTimerId!);
    if (!t || !t.erReise || r.projectId === null || t.projectId !== r.projectId) return undefined;
    return t.byggeplassId ?? null;
  };
  for (const r of utlegg) {
    const bp = reisensByggeplass(r);
    const bpAvvik = bp !== undefined && (r.byggeplassId ?? null) !== bp;
    if (!avvik(r) && !bpAvvik) continue;
    await tx.sheetUtlegg.update({
      where: { id: r.id },
      data: {
        externalCostObjectId: ecoPerRad.get(r.sheetTimerId!) ?? null,
        ...(bp !== undefined ? { byggeplassId: bp } : {}),
        kortId: null,
      },
    });
    endret++;
  }
  return endret;
}

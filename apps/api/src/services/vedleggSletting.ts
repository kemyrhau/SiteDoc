import { unlink } from "node:fs/promises";
import { join, resolve, sep } from "node:path";
import { erRaaUploadsUrl, UPLOADS_PREFIKS } from "@sitedoc/shared";
import type { Prisma, PrismaClient } from "@sitedoc/db";
import { kanoniserForSletting } from "../utils/hmac";

/**
 * Sletting av bilde/vedlegg i sjekkliste og oppgave (Kenneth 2026-12-05: «jeg sletter bildet ->
 * da skal alle tilhørende bilder slettes fra server»). Serveren avleder slettingen fra lagringen:
 * et vedlegg som forsvinner fra dokumentet, slettes helt — andre kopier i `data`, `Image`-radene og
 * filene (viste bilde + `originalUrl`). Gjelder tabellrad og utenfor, web og telefon, og virker
 * offline på telefonen fordi slettingen følger vanlig synk.
 *
 * Vern:
 *  - Slettesettet beregnes ETTER kollisjonsmergen, og bare fra felt klienten faktisk sendte. Et
 *    felt telefonen holder tilbake (lokal URL) sendes ikke og sletter derfor ingenting.
 *  - Bare vedlegg klienten beviselig kjente til slettes: id-en må stå i klientens `baseVedlegg` for
 *    feltet (Kontrollør-RETUR 2026-12-05). Mergen lar innkommende `vedlegg` vinne blindt, så en
 *    stale klient som aldri så et bilde en annen la til, ville ellers slettet det permanent. Uten
 *    `baseVedlegg` (eldre app) slettes ingenting — data oppfører seg som før.
 *  - Et vedlegg som fortsatt finnes i et sendt felt (flyttet, eller bevart av mergen) slettes ikke.
 *  - Filer slettes etter commit, og bare når ingen `Image`-rad eller sjekkliste/oppgave refererer dem.
 *  - Godkjent-låsen avviser vedleggsendring i `oppdaterData` før vi kommer hit.
 */

export interface SlettetVedlegg {
  id: string;
  /** Rå `/uploads/`-stier (viste bilde og original) som hørte til vedlegget. */
  stier: string[];
}

const erObjekt = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === "object" && !Array.isArray(v);

/** Alle vedlegg (med id) i en node: topp-nivå `vedlegg` og nestet i repeater-rader, rekursivt. */
export function samleVedlegg(node: unknown, ut = new Map<string, string[]>()): Map<string, string[]> {
  if (Array.isArray(node)) {
    for (const el of node) samleVedlegg(el, ut);
    return ut;
  }
  if (!erObjekt(node)) return ut;
  for (const [nokkel, verdi] of Object.entries(node)) {
    if (nokkel === "vedlegg" && Array.isArray(verdi)) {
      for (const v of verdi) {
        if (!erObjekt(v) || typeof v.id !== "string") continue;
        const stier = ut.get(v.id) ?? [];
        for (const u of [v.url, v.originalUrl]) {
          if (typeof u !== "string") continue;
          const sti = kanoniserForSletting(u);
          if (erRaaUploadsUrl(sti) && !stier.includes(sti)) stier.push(sti);
        }
        ut.set(v.id, stier);
      }
    } else {
      samleVedlegg(verdi, ut);
    }
  }
  return ut;
}

/** Kopi av noden uten vedlegg med id i `ider` (alle `vedlegg`-lister, også i rader). */
export function fjernVedlegg(node: unknown, ider: ReadonlySet<string>): unknown {
  if (Array.isArray(node)) return node.map((el) => fjernVedlegg(el, ider));
  if (!erObjekt(node)) return node;
  const ut: Record<string, unknown> = {};
  for (const [nokkel, verdi] of Object.entries(node)) {
    ut[nokkel] =
      nokkel === "vedlegg" && Array.isArray(verdi)
        ? verdi.filter((v) => !(erObjekt(v) && typeof v.id === "string" && ider.has(v.id)))
        : fjernVedlegg(verdi, ider);
  }
  return ut;
}

/**
 * Hvilke vedlegg ble slettet ved denne lagringen? Vedlegg som fantes i et SENDT felt før, som
 * klienten hadde i sin basis for feltet (`baseVedlegg`), og som ikke finnes i noe sendt felt etter
 * mergen. Returnerer `data` der gjenværende kopier av de
 * slettede (f.eks. topp-nivå-kopien `settVedleggUrl` legger når raden ikke er synket ennå) er fjernet.
 */
export function beregnVedleggSletting(args: {
  eksisterende: Record<string, unknown>;
  merget: Record<string, unknown>;
  sendteFelt: readonly string[];
  /** Klientens kjente vedlegg-id-er pr. sendt felt. Mangler den, slettes ingenting. */
  baseVedlegg: Record<string, readonly string[]> | undefined;
}): { data: Record<string, unknown>; slettede: SlettetVedlegg[] } {
  const { eksisterende, merget, sendteFelt, baseVedlegg } = args;
  if (!baseVedlegg) return { data: merget, slettede: [] };
  const for_ = new Map<string, string[]>();
  const etter = new Map<string, string[]>();
  for (const feltId of sendteFelt) {
    const kjent = new Set(baseVedlegg[feltId] ?? []);
    for (const [id, stier] of samleVedlegg(eksisterende[feltId])) {
      if (kjent.has(id)) for_.set(id, stier);
    }
    samleVedlegg(merget[feltId], etter);
  }
  const ider = new Set([...for_.keys()].filter((id) => !etter.has(id)));
  if (ider.size === 0) return { data: merget, slettede: [] };

  // Stier fra alle kopier i dokumentet (kopien utenfor de sendte feltene kan ha en annen URL).
  const alle = samleVedlegg(eksisterende);
  const slettede = [...ider].map((id) => ({
    id,
    stier: [...new Set([...(for_.get(id) ?? []), ...(alle.get(id) ?? [])])],
  }));
  return { data: fjernVedlegg(merget, ider) as Record<string, unknown>, slettede };
}

/** Slett `Image`-radene for de slettede vedleggene i dette dokumentet (inne i transaksjonen). */
export async function slettBilderader(
  tx: Prisma.TransactionClient,
  dokument: { checklistId: string } | { taskId: string },
  slettede: SlettetVedlegg[],
): Promise<number> {
  if (slettede.length === 0) return 0;
  const res = await tx.image.deleteMany({
    where: {
      ...dokument,
      OR: [
        { vedleggId: { in: slettede.map((s) => s.id) } },
        { fileUrl: { in: slettede.flatMap((s) => s.stier) } },
      ],
    },
  });
  return res.count;
}

// Samme rot som `routes/upload.ts` skriver til.
const UPLOADS_ROT = resolve(join(process.cwd(), "uploads"));

/** Disk-sti for en rå `/uploads/`-sti, eller null hvis den peker ut av uploads-roten. */
export function diskSti(sti: string, rot = UPLOADS_ROT): string | null {
  if (!erRaaUploadsUrl(sti)) return null;
  const full = resolve(rot, sti.slice(UPLOADS_PREFIKS.length));
  return full.startsWith(rot + sep) ? full : null;
}

const likeMonster = (s: string) => `%${s.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

type Referanser = (sti: string) => Promise<boolean>;

/** Refererer noen fortsatt fila? `Image`-rad eller data i en sjekkliste/oppgave. */
export function byggReferansesjekk(prisma: PrismaClient): Referanser {
  return async (sti) => {
    if ((await prisma.image.count({ where: { fileUrl: sti } })) > 0) return true;
    const m = likeMonster(sti);
    const treff = await prisma.$queryRaw<unknown[]>`
      SELECT 1 FROM checklists WHERE data::text LIKE ${m}
      UNION ALL
      SELECT 1 FROM tasks WHERE data::text LIKE ${m}
      LIMIT 1`;
    return treff.length > 0;
  };
}

/**
 * Etter commit: slett filene til de slettede vedleggene, når ingen refererer dem lenger. Logger
 * hver sletting (dokument, vedlegg, rå sti — aldri signatur). Feil her velter ikke lagringen.
 */
export async function slettVedleggFiler(args: {
  dokumentId: string;
  slettede: SlettetVedlegg[];
  erReferert: Referanser;
  slett?: (fil: string) => Promise<void>;
  rot?: string;
}): Promise<string[]> {
  const { dokumentId, slettede, erReferert, slett = (f) => unlink(f), rot } = args;
  const slettet: string[] = [];
  for (const v of slettede) {
    for (const sti of v.stier) {
      const fil = diskSti(sti, rot);
      if (!fil) continue;
      try {
        if (await erReferert(sti)) continue;
        await slett(fil);
        slettet.push(sti);
        console.info(`[VEDLEGG-SLETT] dokument=${dokumentId} vedlegg=${v.id} sti=${sti}`);
      } catch (feil) {
        if ((feil as NodeJS.ErrnoException)?.code === "ENOENT") continue;
        console.warn(`[VEDLEGG-SLETT] feilet dokument=${dokumentId} vedlegg=${v.id} sti=${sti}`, feil);
      }
    }
  }
  return slettet;
}

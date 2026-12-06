import { existsSync } from "node:fs";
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
  /** Kopirydding: vedleggets url etter erstatningen. `Image`-raden flyttes dit (`slettKopiBilderader`). */
  nyUrl?: string;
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

/** Alle etterkommere (barn, barnebarn …) pr. felt fra malens `parentId`. Felt uten barn utelates. */
export function etterkommerePrFelt(objekter: readonly { id: string; parentId?: string | null }[]): Record<string, string[]> {
  const barn = new Map<string, string[]>();
  for (const o of objekter) {
    if (!o.parentId) continue;
    barn.set(o.parentId, [...(barn.get(o.parentId) ?? []), o.id]);
  }
  const ut: Record<string, string[]> = {};
  for (const forelder of barn.keys()) {
    const samlet: string[] = [];
    const ko = [...(barn.get(forelder) ?? [])];
    while (ko.length > 0) {
      const id = ko.shift()!;
      if (samlet.includes(id)) continue;
      samlet.push(id);
      ko.push(...(barn.get(id) ?? []));
    }
    ut[forelder] = samlet;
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
  /**
   * Etterkommer-felt pr. felt (`etterkommerePrFelt`). Spøkelsesplassen: `settVedleggUrl` legger et
   * radbilde serveren ikke fant på toppnivå under barnefeltets id når tabellfeltet ennå ikke er
   * synket. En id klienten oppga for tabellfeltet regnes da også som «fantes før» der — bare under
   * det sendte feltets egne etterkommere, aldri for id-er klienten ikke oppga (runde 40 RETUR 2).
   */
  etterkommere?: Readonly<Record<string, readonly string[]>>;
}): { data: Record<string, unknown>; slettede: SlettetVedlegg[] } {
  const { eksisterende, merget, sendteFelt, baseVedlegg, etterkommere } = args;
  if (!baseVedlegg) return { data: merget, slettede: [] };
  const for_ = new Map<string, string[]>();
  const etter = new Map<string, string[]>();
  for (const feltId of sendteFelt) {
    const kjent = new Set(baseVedlegg[feltId] ?? []);
    for (const kilde of [feltId, ...(etterkommere?.[feltId] ?? [])]) {
      for (const [id, stier] of samleVedlegg(eksisterende[kilde])) {
        if (kjent.has(id) && !for_.has(id)) for_.set(id, stier);
      }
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

const kanonisk = (u: unknown): string | null => {
  if (typeof u !== "string") return null;
  const sti = kanoniserForSletting(u);
  return erRaaUploadsUrl(sti) ? sti : null;
};

/** Første forekomst pr. vedlegg-id: kanonisk `url` og `originalUrl` (null når ikke rå `/uploads/`). */
function vedleggUrler(node: unknown, ut = new Map<string, { url: string | null; originalUrl: string | null }>()) {
  if (Array.isArray(node)) {
    for (const el of node) vedleggUrler(el, ut);
    return ut;
  }
  if (!erObjekt(node)) return ut;
  for (const [nokkel, verdi] of Object.entries(node)) {
    if (nokkel === "vedlegg" && Array.isArray(verdi)) {
      for (const v of verdi) {
        if (!erObjekt(v) || typeof v.id !== "string" || ut.has(v.id)) continue;
        ut.set(v.id, { url: kanonisk(v.url), originalUrl: kanonisk(v.originalUrl) });
      }
    } else {
      vedleggUrler(verdi, ut);
    }
  }
  return ut;
}

/**
 * Rydd forrige pil-kopi ved ny annotering (Kenneth 2026-12-05: «ikke ønskelig å lagre to bilder for
 * hver gang»). Ny annotering beholder vedleggets id og får en ny utflatet `url`; den forrige utflatede
 * fila ble liggende. Her ryddes den forrige `url` (U0) for et vedlegg X i et sendt felt når:
 *  - klienten beviselig kjente U0: X står i `baseVedlegg[felt]` og `baseVedleggUrl[X] = U0`
 *    (stale-vern som slettingen; uten url-basis ryddes ingenting),
 *  - X finnes før og etter mergen med SAMME `originalUrl` (en annotering, ikke et nytt bilde),
 *  - U0 ≠ X sin url etter mergen, og U0 ≠ `originalUrl` (første annotering rydder ingenting —
 *    originalen røres aldri),
 *  - U0 står ikke igjen noe sted i dokumentet etter mergen.
 * Returnerer stiene som skal ryddes (Image-rader på `fileUrl`, filer etter commit med referansesjekk).
 */
export function beregnKopiRydding(args: {
  eksisterende: Record<string, unknown>;
  merget: Record<string, unknown>;
  sendteFelt: readonly string[];
  baseVedlegg: Record<string, readonly string[]> | undefined;
  baseVedleggUrl: Record<string, string> | undefined;
}): SlettetVedlegg[] {
  const { eksisterende, merget, sendteFelt, baseVedlegg, baseVedleggUrl } = args;
  if (!baseVedlegg || !baseVedleggUrl) return [];
  const for_ = vedleggUrler(eksisterende);
  const alleEtter = new Set([...samleVedlegg(merget).values()].flat());
  const ut: SlettetVedlegg[] = [];
  for (const feltId of sendteFelt) {
    const kjent = new Set(baseVedlegg[feltId] ?? []);
    for (const [id, etter] of vedleggUrler(merget[feltId])) {
      if (!kjent.has(id)) continue;
      const u0 = kanonisk(baseVedleggUrl[id]);
      const foer = for_.get(id);
      if (!u0 || !foer || !etter.originalUrl) continue;
      if (foer.originalUrl !== etter.originalUrl) continue;
      if (u0 === etter.url || u0 === etter.originalUrl) continue;
      if (alleEtter.has(u0) || ut.some((r) => r.stier.includes(u0))) continue;
      ut.push({ id, stier: [u0], ...(etter.url ? { nyUrl: etter.url } : {}) });
    }
  }
  return ut;
}

/**
 * Rydd pil-kopi på telefonen (orkestrator-ordre 2026-12-05): telefonen synker ikke et felt med lokal
 * url, så en ny annotering når serveren via `settVedleggUrl` (køen), ikke `oppdaterData`. Køraden
 * husker forrige utflatede kopi (`forrigeUrl`); den ryddes med samme vern som `beregnKopiRydding`:
 *  - kjent: serverens nåværende `url` for vedlegget er `forrigeUrl` (en stale kø-rad rydder ingenting),
 *  - vedlegget har en `originalUrl` på serveren, og `forrigeUrl` er ikke den (originalen røres aldri),
 *  - `forrigeUrl` ≠ ny url, og den står ikke igjen noe sted i dokumentet etter patchen.
 * Uten `forrigeUrl` (eldre app, første annotering) ryddes ingenting.
 */
export function beregnUrlPatchRydding(args: {
  foer: Record<string, unknown>;
  etter: Record<string, unknown>;
  vedleggId: string;
  forrigeUrl: string | undefined;
  nyUrl: string;
}): SlettetVedlegg[] {
  const { foer, etter, vedleggId, forrigeUrl, nyUrl } = args;
  const u0 = kanonisk(forrigeUrl);
  if (!u0) return [];
  const naa = vedleggUrler(foer).get(vedleggId);
  if (!naa || naa.url !== u0) return [];
  if (!naa.originalUrl || naa.originalUrl === u0) return [];
  if (u0 === kanonisk(nyUrl)) return [];
  if ([...samleVedlegg(etter).values()].flat().includes(u0)) return [];
  const ny = kanonisk(nyUrl);
  return [{ id: vedleggId, stier: [u0], ...(ny ? { nyUrl: ny } : {}) }];
}

/**
 * `Image`-radene til ryddede kopier. Vedleggets egen rad (`vedleggId`) på kopien FLYTTES til
 * vedleggets nye url — bildet er der fortsatt, bare fila byttes. Før ble den slettet, og et
 * mobil-annotert bilde (raden på den utflatede kopien) forsvant fra Bilder-modulen når det ble
 * annotert på nytt på web — og ved overgangen til én fil pr. annotert bilde (A6), der `url` går
 * tilbake til originalen. Andre rader på kopien (uten `vedleggId`, eldre klienter) slettes som før.
 * Returnerer antall slettede.
 */
export async function slettKopiBilderader(
  tx: Prisma.TransactionClient,
  dokument: { checklistId: string } | { taskId: string },
  ryddet: SlettetVedlegg[],
): Promise<number> {
  if (ryddet.length === 0) return 0;
  for (const r of ryddet) {
    if (!r.nyUrl) continue;
    await tx.image.updateMany({
      where: { ...dokument, vedleggId: r.id, fileUrl: { in: r.stier } },
      data: { fileUrl: r.nyUrl },
    });
  }
  const res = await tx.image.deleteMany({
    where: { ...dokument, fileUrl: { in: ryddet.flatMap((r) => r.stier) } },
  });
  return res.count;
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

/**
 * Uploads-roten for filslettingen: samme mappe som `routes/upload.ts` skriver til.
 * Web kjører tRPC-routeren i Next-prosessen (`app/api/trpc`), med cwd `apps/web`. I Docker er
 * uploads-volumet montert der også, men lokalt finnes ikke `apps/web/uploads`. Da ga hver
 * `unlink` ENOENT, som svelges, og sletting fra web lot filene ligge (runde 40 steg 6/7/11).
 * Finnes ikke egen `uploads`, brukes API-ets (`../api/uploads`).
 */
export function finnUploadsRot(cwd = process.cwd(), finnes: (sti: string) => boolean = existsSync): string {
  const egen = resolve(join(cwd, "uploads"));
  if (finnes(egen)) return egen;
  const api = resolve(join(cwd, "..", "api", "uploads"));
  return finnes(api) ? api : egen;
}
const UPLOADS_ROT = finnUploadsRot();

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

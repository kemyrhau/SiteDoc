import type { Prisma, PrismaClient } from "@sitedoc/db";
import {
  godkjenningMalsettGrunn,
  GODKJENNING_KOBLING_NOKKEL,
  type GodkjenningKoblingGrunn,
} from "@sitedoc/shared";
import { nokkelFeil } from "../trpc/feilformat";

type Db = PrismaClient | Prisma.TransactionClient;

/** Norsk `message` (logg/fallback); brukeren ser nøkkelens tekst (`klientfeilLink`). Samme ordlyd som nb.json. */
const MELDING: Record<GodkjenningKoblingGrunn, string> = {
  flytHarAndreMaler: "Flyten har andre maler. En godkjenningsmal må ha en flyt for seg selv.",
  godkjenningsflyt: "Flyten er en godkjenningsflyt. Den kan bare ha godkjenningsmalen.",
  harGodkjenningsmal: "Flyten har allerede en godkjenningsmal.",
};

/**
 * TILLEGG 2/3 (Kenneth 2026-12-19): «det kan kun opprettes en godkjenningsmal pr dokumentflyt. ingen
 * oppgaver eller sjekklister kan kobles inn i denne flyten» · «si fra ved oppretting hvorfor noe avvises,
 * endten det er andre maler fra før inne eller at noen legger til maler etterpå».
 *
 * `templateIds` = malsettet flyten FÅR. Maler som står i flyten `flytId` fra før er «beholdt»; resten
 * legges til i rekkefølge. Kaster BAD_REQUEST med grunnens i18n-nøkkel (samme tekst som web viser).
 */
export async function validerFlytMalsett(
  db: Db,
  templateIds: readonly string[],
  flytId?: string,
): Promise<void> {
  const unike = [...new Set(templateIds)];
  if (unike.length === 0) return;
  const maler = await db.reportTemplate.findMany({
    where: { id: { in: unike } },
    select: { id: true, category: true },
  });
  const kategori = new Map(maler.map((m) => [m.id, m.category]));
  const fraFor = flytId
    ? new Set(
        (await db.dokumentflytMal.findMany({ where: { dokumentflytId: flytId }, select: { templateId: true } })).map(
          (k) => k.templateId,
        ),
      )
    : new Set<string>();
  const beholdt = unike.filter((id) => fraFor.has(id)).map((id) => kategori.get(id) ?? "");
  const nye = unike.filter((id) => !fraFor.has(id)).map((id) => kategori.get(id) ?? "");
  kast(godkjenningMalsettGrunn(beholdt, nye));
}

/**
 * For mal-veiene (opprett/oppdater/kopier): malen `templateId` skal stå i flytene `flytIder`.
 * Hver flyt valideres med sine øvrige maler («fra før») pluss denne («legges til»).
 */
export async function validerMalIFlyter(
  db: Db,
  templateId: string,
  flytIder: readonly string[],
): Promise<void> {
  if (flytIder.length === 0) return;
  const mal = await db.reportTemplate.findUnique({ where: { id: templateId }, select: { category: true } });
  if (!mal) return;
  for (const flytId of new Set(flytIder)) {
    const andre = await db.dokumentflytMal.findMany({
      where: { dokumentflytId: flytId, templateId: { not: templateId } },
      select: { template: { select: { category: true } } },
    });
    kast(godkjenningMalsettGrunn(andre.map((k) => k.template.category), [mal.category]));
  }
}

function kast(grunn: GodkjenningKoblingGrunn | null): void {
  if (grunn) throw nokkelFeil("BAD_REQUEST", MELDING[grunn], GODKJENNING_KOBLING_NOKKEL[grunn]);
}

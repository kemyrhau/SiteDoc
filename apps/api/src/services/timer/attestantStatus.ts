import type { prisma } from "@sitedoc/db";

/**
 * K3 (Kenneth 2026-11-30, «jeg liker alternativ b»): statusikonet i attesteringen. Serveren sier
 * hvem som attesterte en rad og hvem en ventende rad går til; klienten regner ikke retten.
 *
 * - `attestertAvNavn`: navnet på den som attesterte (null = ikke attestert eller ukjent bruker).
 * - `attestertAvDeg`: den innloggede attesterte raden.
 * - `attesteresAv`: hvem raden går til etter dagens regel — prosjektleder for en rad med prosjekt;
 *   for en rad uten prosjekt samme regel som `kanAttestereFravaer` (`mottakerUtenProsjekt`). Gjelder
 *   raden, aldri seeren. Vises bare der raden ikke er brukerens. Gir ingen attesteringsrett.
 */
export type AttesteresAv = "prosjektleder" | "lonnsansvarlig";

export interface AttestantFelt {
  attestertAvNavn: string | null;
  attestertAvDeg: boolean;
  attesteresAv: AttesteresAv;
}

type RadMedAttestant = { projectId: string | null; attestertAvUserId?: string | null };

/** Navnene på alle som har attestert en av radene (ett oppslag). */
export async function hentAttestantNavn(
  prismaCore: Pick<typeof prisma, "user">,
  rader: readonly RadMedAttestant[],
): Promise<Map<string, string>> {
  const ider = [...new Set(rader.map((r) => r.attestertAvUserId).filter((id): id is string => !!id))];
  if (ider.length === 0) return new Map();
  const brukere = await prismaCore.user.findMany({ where: { id: { in: ider } }, select: { id: true, name: true, email: true } });
  return new Map(brukere.map((b) => [b.id, b.name ?? b.email]));
}

/**
 * RETUR K3 V1: hvem som attesterer en rad UTEN prosjekt — samme regel som `kanAttestereFravaer`
 * (`routes/timer/dagsseddel.ts`), uavhengig av hvem som ser. «tillegg» og «reise» attesteres av den
 * som attesterer sedelen (prosjektleder på et prosjekt sedelen har), «fravaer» bare når firmavalget
 * `fravaerAttesteresAvProsjektleder` er på. Uten prosjekt på sedelen: bare lønnsansvarlig.
 * På en blandet sedel følger reisen fraværet (T1) — kalleren gir da `art = "fravaer"`.
 */
export function mottakerUtenProsjekt(
  art: "fravaer" | "reise" | "tillegg",
  antallProsjekterPaaSedel: number,
  fravaerAttesteresAvProsjektleder: boolean,
): AttesteresAv {
  if (antallProsjekterPaaSedel === 0) return "lonnsansvarlig";
  if (art === "fravaer" && !fravaerAttesteresAvProsjektleder) return "lonnsansvarlig";
  return "prosjektleder";
}

export function attestantFelt(
  r: RadMedAttestant,
  navn: ReadonlyMap<string, string>,
  userId: string,
  /** Mottaker for en rad uten prosjekt (`mottakerUtenProsjekt`); mangler → lønnsansvarlig. */
  utenProsjekt: AttesteresAv = "lonnsansvarlig",
): AttestantFelt {
  const av = r.attestertAvUserId ?? null;
  return {
    attestertAvNavn: av ? (navn.get(av) ?? null) : null,
    attestertAvDeg: av !== null && av === userId,
    attesteresAv: r.projectId === null ? utenProsjekt : "prosjektleder",
  };
}

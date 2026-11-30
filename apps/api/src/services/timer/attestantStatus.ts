import type { prisma } from "@sitedoc/db";

/**
 * K3 (Kenneth 2026-11-30, «jeg liker alternativ b»): statusikonet i attesteringen. Serveren sier
 * hvem som attesterte en rad og hvem en ventende rad går til; klienten regner ikke retten.
 *
 * - `attestertAvNavn`: navnet på den som attesterte (null = ikke attestert eller ukjent bruker).
 * - `attestertAvDeg`: den innloggede attesterte raden.
 * - `attesteresAv`: hvem raden går til etter dagens regel — prosjektleder for en rad med prosjekt,
 *   lønnsansvarlig (firma-admin) for en rad uten. Vises bare der raden ikke er brukerens.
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

export function attestantFelt(r: RadMedAttestant, navn: ReadonlyMap<string, string>, userId: string): AttestantFelt {
  const av = r.attestertAvUserId ?? null;
  return {
    attestertAvNavn: av ? (navn.get(av) ?? null) : null,
    attestertAvDeg: av !== null && av === userId,
    attesteresAv: r.projectId === null ? "lonnsansvarlig" : "prosjektleder",
  };
}

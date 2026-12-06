import type { prisma as prismaKjerne } from "@sitedoc/db";
import type { PrismaClient as PrismaClientTimer } from "@sitedoc/db-timer";

/**
 * B118 leveranse 2 (Kenneth 2026-12-06, S2 B «Rekkefølge for attestering»).
 *
 * - «ett» (standard): dagen er attestert når siste linje er attestert — leveranse 1.
 * - «to»: prosjektlederne attesterer sine linjer; dagen står da «Klar for lønn» (status `sent`,
 *   ingen ventende eller returnerte linjer) til lønnsansvarlig (firma-admin) attesterer dagen.
 *
 * Én leser for innstillingen. Manglende rad eller ukjent verdi er «ett» (samme mønster som
 * `tillattSelvAttestering`); integrasjonstesten T0 feiler hvis det glipper.
 */
export type AttesteringTrinn = "ett" | "to";

export function lesAttesteringTrinn(verdi: string | null | undefined): AttesteringTrinn {
  return verdi === "to" ? "to" : "ett";
}

export async function hentAttesteringTrinn(
  kjerne: Pick<typeof prismaKjerne, "organizationSetting">,
  organizationId: string | null,
): Promise<AttesteringTrinn> {
  if (!organizationId) return "ett";
  const s = await kjerne.organizationSetting.findUnique({
    where: { organizationId },
    select: { attesteringTrinn: true },
  });
  return lesAttesteringTrinn(s?.attesteringTrinn);
}

/**
 * Lønnseksporten: en attestert linje går til lønn i ett trinn; i to trinn først når dagen er
 * attestert (`accepted`). Prosjektlederens attestering alene går ikke til lønn.
 */
export function linjeTilLonn(
  attestertStatus: string | null,
  sedelStatus: string,
  trinn: AttesteringTrinn,
): boolean {
  return attestertStatus === "attestert" && (trinn === "ett" || sedelStatus === "accepted");
}

/** DB-utvalget av dager for eksporten: i to trinn bare attesterte dager (`linjeTilLonn`). */
export function sedelUtvalgLonn(kunAttesterte: boolean, trinn: AttesteringTrinn): { status?: "accepted" } {
  return kunAttesterte && trinn === "to" ? { status: "accepted" } : {};
}

type AttestertLinje = { attestertStatus: string | null; attestertAvUserId: string | null; attestertVed: Date | null };

/**
 * Den sist attesterte linja på dagen (timer, tillegg og maskin samlet). Bytte til ett trinn gir
 * dagen denne attestanten og dette tidspunktet: regelen for ett trinn, aldri den som bytter
 * (SVAR orkestrator 2026-12-06: «ingen skal stå som attestant for timer de ikke har sett»).
 */
export function sisteAttestering(linjer: readonly AttestertLinje[]): { userId: string; ved: Date } | null {
  let siste: { userId: string; ved: Date } | null = null;
  for (const l of linjer) {
    if (l.attestertStatus !== "attestert" || !l.attestertAvUserId || !l.attestertVed) continue;
    if (!siste || l.attestertVed.getTime() > siste.ved.getTime()) {
      siste = { userId: l.attestertAvUserId, ved: l.attestertVed };
    }
  }
  return siste;
}

const IKKE_FERDIG = ["pending", "returnert"];
const ingenUferdige = { none: { attestertStatus: { in: IKKE_FERDIG } } };

/**
 * «Klar for lønn»: dagen ligger hos attestanten (`sent`), ingen linje venter eller er returnert,
 * og minst én linje er attestert. En dag uten linjer (bare utlegg) er ikke med: den har ingen
 * attestant å arve og tas av lønnsansvarlig selv.
 */
export function klarForLonnWhere(organizationId: string) {
  return {
    organizationId,
    status: "sent",
    timer: ingenUferdige,
    tillegg: ingenUferdige,
    maskiner: ingenUferdige,
    OR: [
      { timer: { some: { attestertStatus: "attestert" } } },
      { tillegg: { some: { attestertStatus: "attestert" } } },
      { maskiner: { some: { attestertStatus: "attestert" } } },
    ],
  };
}

/**
 * Dagene bytte til ett trinn attesterer: «Klar for lønn» uten uavklart overlapp (A-4/B88). En dag
 * med overlapp blir stående til den er avklart; da tar lønnsansvarlig den med «Attester».
 */
function tilEttTrinnWhere(organizationId: string) {
  return { ...klarForLonnWhere(organizationId), konfliktVentendeSiden: null };
}

/** Tallet i modalen ved bytte til ett trinn — nøyaktig dagene `fullforKlareDagerEttTrinn` tar. */
export async function tellKlareDager(prismaTimer: PrismaClientTimer, organizationId: string): Promise<number> {
  return prismaTimer.dailySheet.count({ where: tilEttTrinnWhere(organizationId) });
}

/**
 * Bytte til ett trinn: hver «Klar for lønn»-dag får regelen for ett trinn — `accepted` med
 * attestanten og tiden for den sist attesterte linja. Én transaksjon i timer-basen. Idempotent:
 * kjøres ved hver lagring av «ett», så en avbrutt kjøring retter seg selv neste gang.
 */
export async function fullforKlareDagerEttTrinn(
  prismaTimer: PrismaClientTimer,
  organizationId: string,
): Promise<number> {
  const linje = { where: { attestertStatus: "attestert" }, select: { attestertStatus: true, attestertAvUserId: true, attestertVed: true } };
  return prismaTimer.$transaction(async (tx) => {
    const dager = await tx.dailySheet.findMany({
      where: tilEttTrinnWhere(organizationId),
      select: { id: true, timer: linje, tillegg: linje, maskiner: linje },
    });
    const naa = new Date();
    let antall = 0;
    for (const d of dager) {
      const siste = sisteAttestering([...d.timer, ...d.tillegg, ...d.maskiner]);
      if (!siste) continue;
      const { count } = await tx.dailySheet.updateMany({
        where: { id: d.id, status: "sent", konfliktVentendeSiden: null },
        data: { status: "accepted", attestertAvUserId: siste.userId, attestertVed: siste.ved, updatedAt: naa },
      });
      antall += count;
    }
    return antall;
  });
}

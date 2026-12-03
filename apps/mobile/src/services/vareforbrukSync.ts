import { and, eq, asc, ne } from "drizzle-orm";
import { kortDagsseddelId, kortVareforbrukInput, type KortVareforbrukInput } from "@sitedoc/shared";
import { hentDatabase } from "../db/database";
import { dagsseddelLocal, sheetTimerLocal, vareforbrukLocal } from "../db/schema";
import type { trpc } from "../lib/trpc";
import { sikreLokalKortId } from "./kortIdLokal";
import { STOPPET_NOKKEL } from "./speilLaasteRader";
import { kodSynkFeil } from "../utils/synkFeil";
import i18n from "../lib/i18n";

/* ============================================================================
 *  Vareforbruk fra prosjektkortet — offline-kø (Prosjektkort L3, 2026-11-06)
 *
 *  Linjen skrives lokalt med klient-uuid og sendes via `vareforbruk.opprett`
 *  med samme id → idempotent (tapt svar + ny sending gir én rad på server).
 *
 *  Koblingen til sedelen (`dagsseddelId`) krever at sedelen finnes på server
 *  med en timerrad for prosjektet. Linjen venter derfor til sedelen er
 *  `synced`. Ved `dato_kollisjon` nøkler `forsonSedelIdentitet` om
 *  `sheet_id`, så linjen kobles til server-sedelen.
 * ============================================================================ */

type TrpcKlient = ReturnType<typeof trpc.useUtils>["client"];

type VareLinjeLokal = typeof vareforbrukLocal.$inferSelect;
type SedelLokal = { id: string; projectId: string; syncStatus: string };

/**
 * M8 (MK5): `kortId` legges på utenfor den delte byggeren (som web, `KortVareforbrukModal`),
 * kun for ukoblet vare på en synket sedel. Serveren godtar feltet (`vareforbruk.opprett`).
 */
export type VaresendingInput = KortVareforbrukInput & { kortId?: string };
export type Varesending = { handling: "vent" } | { handling: "send"; input: VaresendingInput };

/**
 * Ren beslutning: send nå eller vent på sedelen.
 *  - sedel synket → send, koblet når kortet har en timerrad for prosjektet;
 *  - sedel pending/conflict → vent (koblingen ville blitt avvist på server);
 *  - sedel mangler lokalt eller er avvist → send uten kobling (som på web).
 */
export function planleggVaresending(
  linje: Pick<
    VareLinjeLokal,
    "id" | "sheetId" | "projectId" | "dato" | "vareId" | "antall" | "byggeplassId" | "externalCostObjectId"
  > & { sheetTimerId?: string | null; kortId?: string | null },
  sedel: SedelLokal | null,
  timerRader: readonly { id?: string; projectId: string | null }[],
): Varesending {
  const basis = {
    id: linje.id,
    kortProsjektId: linje.projectId,
    dato: linje.dato,
    vareId: linje.vareId,
    antall: linje.antall,
    byggeplassId: linje.byggeplassId,
    // ORDRE 36b: varen arver kortets underprosjekt (null på linjer fra før kolonnen).
    externalCostObjectId: linje.externalCostObjectId ?? null,
  };
  if (!sedel || sedel.syncStatus === "avvist") {
    return { handling: "send", input: kortVareforbrukInput(basis) };
  }
  if (sedel.syncStatus !== "synced") return { handling: "vent" };
  const timer = timerRader.map((r) => ({ id: r.id, projectId: r.projectId ?? sedel.projectId }));
  // Radform: koblingen sendes kun når raden fortsatt står på sedelen for varens
  // prosjekt (flyttet/slettet rad → linjen sendes ukoblet og vises under «Uten rad»).
  const rad = linje.sheetTimerId
    ? timer.find((r) => r.id === linje.sheetTimerId && r.projectId === linje.projectId)
    : undefined;
  const dagsseddelId = kortDagsseddelId(sedel.id, timer, linje.projectId);
  // M8 (MK5): ukoblet vare bærer kortets id, så den står i DETTE kortet og ikke i eldste kort
  // med samme nøkkel. Koblet vare følger timerraden (K6, serveren); uten sedel blir id NULL.
  const kortId = !rad && dagsseddelId && linje.kortId ? linje.kortId : null;
  return {
    handling: "send",
    input: {
      ...kortVareforbrukInput({ ...basis, dagsseddelId, sheetTimerId: rad?.id ?? null }),
      ...(kortId ? { kortId } : {}),
    },
  };
}

/** Server-avvisning som ikke løses ved å prøve igjen (vs. nett-/tokenfeil). */
export function erPermanentAvvisning(e: unknown): boolean {
  const kode = (e as { data?: { code?: string } })?.data?.code;
  // PRECONDITION_FAILED: Varelager slått av for prosjektet (`krevVarelagerForProsjekt`).
  return (
    kode === "BAD_REQUEST" ||
    kode === "FORBIDDEN" ||
    kode === "NOT_FOUND" ||
    kode === "CONFLICT" ||
    kode === "PRECONDITION_FAILED"
  );
}

/** Serverens i18n-nøkkel på en avvisning (`nokkelFeil`), om den har en. */
function feilNokkel(e: unknown): string | undefined {
  return (e as { data?: { feilNokkel?: string } })?.data?.feilNokkel;
}

/**
 * Send brukerens ventende varelinjer. Nettfeil lar linjen stå pending.
 *
 * M2 + M1 RETUR 3 (Kenneth 2026-12-02 «Vi mangler dette på telefon»; B118): en ny vare på et kort
 * som ble stengt mens telefonen var uten nett, avvises av serveren (`timer.feil.harAttestertLinje`).
 * Linja står som avvist med grunnen under seg, og dagen får samme gule banner som timer, tillegg
 * og maskin synken stoppet (RETUR 2 D) — aldri stille tap.
 */
export async function syncVareforbruk(
  klient: TrpcKlient,
  userId: string,
): Promise<{ sendt: number; avvist: number; venter: number }> {
  const db = hentDatabase();
  const res = { sendt: 0, avvist: 0, venter: 0 };
  if (!db) return res;

  const ventende = db
    .select()
    .from(vareforbrukLocal)
    .where(and(eq(vareforbrukLocal.userId, userId), eq(vareforbrukLocal.syncStatus, "pending")))
    .orderBy(asc(vareforbrukLocal.sistEndretLokalt))
    .all();

  for (const linje of ventende) {
    const sedel =
      db
        .select({
          id: dagsseddelLocal.id,
          projectId: dagsseddelLocal.projectId,
          syncStatus: dagsseddelLocal.syncStatus,
        })
        .from(dagsseddelLocal)
        .where(eq(dagsseddelLocal.id, linje.sheetId))
        .get() ?? null;
    const timerRader = sedel
      ? db
          .select({ id: sheetTimerLocal.id, projectId: sheetTimerLocal.projectId })
          .from(sheetTimerLocal)
          .where(eq(sheetTimerLocal.dagsseddelId, sedel.id))
          .all()
      : [];

    const plan = planleggVaresending(linje, sedel, timerRader);
    if (plan.handling === "vent") {
      res.venter++;
      continue;
    }
    try {
      await klient.vareforbruk.opprett.mutate(plan.input);
      db.update(vareforbrukLocal)
        .set({ syncStatus: "synced", feilmelding: null })
        .where(eq(vareforbrukLocal.id, linje.id))
        .run();
      res.sendt++;
    } catch (e) {
      const melding = e instanceof Error ? e.message : String(e);
      if (erPermanentAvvisning(e)) {
        const stengt = feilNokkel(e) === STOPPET_NOKKEL;
        db.update(vareforbrukLocal)
          .set({ syncStatus: "avvist", feilmelding: stengt ? STOPPET_NOKKEL : melding })
          .where(eq(vareforbrukLocal.id, linje.id))
          .run();
        if (stengt && sedel) {
          db.update(dagsseddelLocal)
            .set({ feilmelding: kodSynkFeil({ feilNokkel: STOPPET_NOKKEL }, i18n.t(STOPPET_NOKKEL)) })
            .where(eq(dagsseddelLocal.id, sedel.id))
            .run();
        }
        res.avvist++;
      } else {
        db.update(vareforbrukLocal)
          .set({ feilmelding: melding })
          .where(eq(vareforbrukLocal.id, linje.id))
          .run();
        res.venter++;
      }
    }
  }
  return res;
}

export type LokalVarelinje = {
  id: string;
  projectId: string;
  antall: number;
  vare: { navn: string; enhet: string };
  /** ORDRE 36b: kortnøkkelens B og UP (null = sedelens byggeplass / uten UP). */
  byggeplassId: string | null;
  externalCostObjectId: string | null;
  /** Radform: timerraden linjen er ført fra (null = «Uten rad»). */
  sheetTimerId: string | null;
  syncStatus: "pending" | "synced" | "avvist";
  feilmelding: string | null;
};

/** Kortets lokale varelinjer (alle statuser) for sammenslåing med server-svaret. */
export function hentLokaleVarelinjer(sheetId: string, projectId?: string): LokalVarelinje[] {
  const db = hentDatabase();
  if (!db) return [];
  const vilkaar = projectId
    ? and(eq(vareforbrukLocal.sheetId, sheetId), eq(vareforbrukLocal.projectId, projectId))
    : eq(vareforbrukLocal.sheetId, sheetId);
  return db
    .select()
    .from(vareforbrukLocal)
    .where(vilkaar)
    .orderBy(asc(vareforbrukLocal.sistEndretLokalt))
    .all()
    .map((l) => ({
      id: l.id,
      projectId: l.projectId,
      antall: l.antall,
      vare: { navn: l.vareNavn, enhet: l.enhet },
      byggeplassId: l.byggeplassId ?? null,
      externalCostObjectId: l.externalCostObjectId ?? null,
      sheetTimerId: l.sheetTimerId ?? null,
      syncStatus: l.syncStatus,
      feilmelding: l.feilmelding,
    }));
}

/** Skriv en ny linje fra kortet (offline-trygt). Sendes ved neste synk. */
export function lagreLokalVarelinje(args: {
  id: string;
  userId: string;
  organizationId: string;
  sheetId: string;
  projectId: string;
  dato: string;
  vareId: string;
  vareNavn: string;
  enhet: string;
  antall: number;
  byggeplassId: string | null;
  /** ORDRE 36b: kortets underprosjekt. */
  externalCostObjectId?: string | null;
  /** Radform: timerraden varen føres fra (null = ikke koblet). */
  sheetTimerId?: string | null;
  /** M8 (MK5): kortet varen føres i. Utelatt = regel 3 (eldste kort med samme nøkkel). */
  kortId?: string | null;
}): void {
  const db = hentDatabase();
  if (!db) throw new Error("Database ikke tilgjengelig");
  db.insert(vareforbrukLocal)
    .values({
      ...args,
      externalCostObjectId: args.externalCostObjectId ?? null,
      sheetTimerId: args.sheetTimerId ?? null,
      kortId: args.kortId ?? null,
      syncStatus: "pending",
      feilmelding: null,
      sistEndretLokalt: Date.now(),
    })
    .run();
  // Kort-id (prosjektkort-kortid-spec § 2.4, M9): samme regel som serveren (regel 3, K6).
  sikreLokalKortId(db, args.sheetId);
}
/** Arbeiderens valg i vare-modalen (før det er bundet til en sedel). */
export type VarelinjeValg = {
  vareId: string;
  vareNavn: string;
  enhet: string;
  antall: number;
  byggeplassId: string | null;
};

/**
 * L3-D vedtak B: med `onVelgLinje` returneres linja til kalleren (bekreft-dag
 * holder den i minnet til Bekreft); uten lagres den som før (prosjektkortet).
 */
export function fullforVarelinje(
  valg: VarelinjeValg,
  p: { onVelgLinje?: (valg: VarelinjeValg) => void; lagre: (valg: VarelinjeValg) => void },
): "valgt" | "lagret" {
  if (p.onVelgLinje) {
    p.onVelgLinje(valg);
    return "valgt";
  }
  p.lagre(valg);
  return "lagret";
}

/**
 * ORDRE 34 pkt 2: hva modalen gjør etter «Før på kortet». `forblirApen`
 * (Bekreft dag) nullstiller vare/antall og står åpen til [Ferdig]; ellers lukkes
 * den som før (prosjektkortet).
 */
export function vareModalEtterLagre(forblirApen: boolean): "nullstill" | "lukk" {
  return forblirApen ? "nullstill" : "lukk";
}

export type FortVarelinje = { navn: string; antall: number; enhet: string };

/** Arbeiderens lokale varelinjer for prosjektet på datoen (alle sedler). */
export function hentLokaleVarelinjerForDag(
  userId: string,
  projectId: string,
  dato: string,
): FortVarelinje[] {
  const db = hentDatabase();
  if (!db) return [];
  return db
    .select({ navn: vareforbrukLocal.vareNavn, antall: vareforbrukLocal.antall, enhet: vareforbrukLocal.enhet })
    .from(vareforbrukLocal)
    .where(
      and(
        eq(vareforbrukLocal.userId, userId),
        eq(vareforbrukLocal.projectId, projectId),
        eq(vareforbrukLocal.dato, dato),
        // ORDRE 35 C3: avviste linjer ble aldri ført — vises ikke som «Ført i dag».
        ne(vareforbrukLocal.syncStatus, "avvist"),
      ),
    )
    .orderBy(asc(vareforbrukLocal.sistEndretLokalt))
    .all();
}

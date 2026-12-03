// ============================================================================
//  Timer-status — ÉN kilde for farge (BadgeVariant) OG ord (etikettKey).
//  (Del 7, mobil↔web-konsistens.)
//
//  Samme form som `noeytralEtikett` (perspektivEtikett.ts) — dokumentflytens
//  paritet-mekanisme. Fire timer-komponenter (web+mobil × sedel+rad) og
//  lønnseksporten leste før hver sin hardkodede tabell; de leser nå denne, så
//  farge og ord ikke kan drifte mellom flatene.
//
//  To vokabularer, ingen overlapp:
//   · sedel-status (DailySheet.status):  draft · sent · returned · accepted
//   · rad-status  (attestertStatus):     pending · attestert · returnert
//
//  Fargemapping (orkestrator-vedtak, belegg = dokumentflytens palett):
//   draft/utkast→default · sent/sendt→primary · returned/returnert→danger
//   (nærmeste slektning `dismissed`→danger; amber finnes IKKE i paletten) ·
//   accepted/attestert→success (huset: `approved`→success).
//
//  🔴 «Attestering ≠ Godkjenning» (CLAUDE.md, låst 2026-04-26): accepted heter
//  «Attestert» på BEGGE flater. Webs gamle «Godkjent» var den andre modulens
//  begrep på timer-flaten — rettet i `timer.statusType.accepted`.
// ============================================================================

import type { BadgeVariant } from "./perspektivEtikett";

const TIMER_STATUS: Record<string, { etikettKey: string; variant: BadgeVariant }> = {
  // Sedel-status (DailySheet.status)
  draft: { etikettKey: "timer.statusType.draft", variant: "default" },
  sent: { etikettKey: "timer.statusType.sent", variant: "primary" },
  returned: { etikettKey: "timer.statusType.returned", variant: "danger" },
  accepted: { etikettKey: "timer.statusType.accepted", variant: "success" },
  // Rad-status (attestertStatus) — deler radStatus.*-navnerommet på tvers av
  // flater (allerede felles) så sedel og rad viser samme ord for samme tilstand.
  pending: { etikettKey: "timer.attestering.radStatus.pending", variant: "default" },
  attestert: { etikettKey: "timer.attestering.radStatus.attestert", variant: "success" },
  returnert: { etikettKey: "timer.attestering.radStatus.returnert", variant: "danger" },
};

/**
 * Farge + i18n-nøkkel for en timer-status (sedel ELLER rad). SAMME fallback som
 * `noeytralEtikett`: ukjent status → status-strengen selv + `default` (skjul
 * aldri en verdi vi ikke kjenner — gjelder også `erstattet` og fremtidige).
 * Rad-badgene normaliserer null → "pending" FØR kallet (radens hvilende
 * tilstand), så tom rad-status gir «Venter», ikke rå streng.
 */
export function timerStatusEtikett(
  status: string,
): { etikettKey: string; variant: BadgeVariant } {
  const celle = TIMER_STATUS[status];
  return celle
    ? { etikettKey: celle.etikettKey, variant: celle.variant }
    : { etikettKey: status, variant: "default" };
}

// ============================================================================
//  Statustabell for dagsseddelen (M1, B90 ja; Kenneth 2026-12-02 «Vi mangler dette på
//  telefon»). ÉN tabell for `send`, `gjenaapneDagsseddel` og `syncBatch` på serveren og for
//  telefonens «Send dagen» — så PC og telefon følger samme overganger.
//  Egen tabell: `isValidStatusTransition` (index.ts) er dokumentflytens og røres ikke.
// ============================================================================

export const DAGSSEDDEL_STATUSER = ["draft", "sent", "returned", "accepted"] as const;
export type DagsseddelStatus = (typeof DAGSSEDDEL_STATUSER)[number];
export type DagsseddelRolle = "arbeider" | "attestant";

/**
 * Lovlige overganger pr. rolle. Samme status → samme status betyr «lagre uten å bytte»
 * (ny synk av en dag i samme tilstand).
 *  - arbeider: kladd sendes; returnert dag rettes og sendes på nytt; sendt dag gjenåpnes
 *    (B118: hele dagen, kun før noe er attestert — vakten står i `gjenaapneDagsseddel`).
 *  - attestant: sendt dag returneres eller attesteres; attestert dag gjenåpnes til sendt.
 *    R33-B F2: attestert dag returneres direkte — bare med åpen forespørsel om retur (vakten
 *    står i `returnerHeleDagen`).
 */
export const DAGSSEDDEL_OVERGANGER: Record<DagsseddelRolle, Record<DagsseddelStatus, readonly DagsseddelStatus[]>> = {
  arbeider: {
    draft: ["draft", "sent"],
    returned: ["returned", "sent"],
    sent: ["sent", "draft"],
    accepted: [],
  },
  attestant: {
    draft: [],
    sent: ["returned", "accepted"],
    returned: [],
    accepted: ["sent", "returned"],
  },
};

/** Er `fra → til` lov for `rolle`? Ukjent status = nei. */
export function erGyldigDagsseddelOvergang(fra: string, til: string, rolle: DagsseddelRolle): boolean {
  const lov = DAGSSEDDEL_OVERGANGER[rolle][fra as DagsseddelStatus];
  return !!lov && lov.includes(til as DagsseddelStatus);
}

/** Linjestatus som stenger linja for arbeideren (B93 ja, regel 4). Samme som serverens `erLaastRad`. */
export const LAASTE_RAD_STATUSER = ["attestert", "erstattet"] as const;
export function erLaastRadStatus(status: string | null | undefined): boolean {
  return status === "attestert" || status === "erstattet";
}

/**
 * R33-B (Kenneth 2026-12-03 «felter som er skjult når de ikke er relevante»): [Be om retur] vises
 * bare på en attestert/godkjent dag — `accepted`, eller `sent` med minst én attestert linje (der
 * kan arbeideren ikke gjenåpne selv) — og bare mens ingen forespørsel er åpen. Samme regel som
 * serverens `beOmRetur`.
 */
export function kanBeOmRetur(dag: {
  status: string;
  harAttestertLinje: boolean;
  returForespurtVed?: string | Date | null;
}): boolean {
  if (dag.returForespurtVed) return false;
  return dag.status === "accepted" || (dag.status === "sent" && dag.harAttestertLinje);
}

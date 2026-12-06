/**
 * T.4 — Effektiv arbeidstid per dato.
 *
 * Brukes som:
 *   - Forhåndsutfylling i mobil TimerRadModal/MaskinRadModal (T4-e)
 *   - Default-utgangspunkt for auto-fordeling normaltid/overtid (senere PR)
 *   - Beregningsgrunnlag for SummeringsBanner i web/mobil
 *
 * Logikk (fase-0-beslutninger.md § T.4):
 *   1) Hent firma-default fra OrganizationSetting (standardStartTid/SluttTid/PauseMin)
 *   2) Hvis `dato` faller innenfor en aktiv sommertid-periode — dvs. det finnes
 *      en aktiv `sommertid_start`-rad ≤ dato OG en aktiv `sommertid_slutt`-rad
 *      ≥ dato i samme år — overstyr feltene fra sommertid_start-raden der de
 *      er satt.
 *   3) Beregn dagsnorm = (sluttTid - startTid) - pauseMin, i timer.
 *
 *   4) H1a (B79/B86, 2026-12-06): dagtypen og dagens norm (`bestemDagtype`/`beregnDagensNorm`
 *      i @sitedoc/shared `dagNorm.ts`). Kalenderraden for datoen (helligdag, halvdag med
 *      `timerOverstyr`, firma-fri) og firmaets normer for lørdag/søndag (`timer.dagtype_normer`)
 *      gir `dagensNorm`. `dagsnorm` står uendret som hverdagsnormen: fraværstaket, normtaket og
 *      appen leser den som før.
 */

import { prisma } from "@sitedoc/db";
import { prismaTimer } from "@sitedoc/db-timer";
import {
  STANDARD_ARBEIDSTID_FALLBACK,
  KALENDERTYPER_FOR_NORM,
  bestemDagtype,
  beregnDagensNorm,
  type Dagtype,
  type HelgNormer,
} from "@sitedoc/shared";

export type EffektivArbeidstid = {
  startTid: string; // HH:MM
  sluttTid: string; // HH:MM
  pauseMin: number;
  dagsnorm: number; // timer — "fast": dagsnorm-kolonnen; "kalender": slutt−start−pause
  // B6 v3 (H22): svaret er ÉN utledning av lønnsnormen. Telefonen cacher det
  // pr. dato; server-varsel og web-sedel kaller servicen i stedet for å lese
  // den flate kolonnen. `pauseEtterTimer`/`pauseReferanse` følger med (B3).
  normKilde: "fast" | "kalender";
  pauseEtterTimer: number;
  pauseReferanse: "fastStart" | "ankomst";
  /** H1a: hverdag | lordag | sondag | helligdag (helligdag i firmakalenderen går foran ukedagen). */
  dagtype: Dagtype;
  /** H1a: normen for nettopp denne datoen — 0 lørdag/søndag uten firmaets norm, helligdag og
   *  firma-fri; halvdagens timer. Normmerket, ukenormen og overtidsforslaget leser denne. */
  dagensNorm: number;
};

// Sikkerhetsnett ved manglende OrganizationSetting (skal ikke skje i prod —
// settings opprettes ved firma-onboarding — men vi defaulter for å unngå krasj).
// ORDRE 2 STEG 1 (2026-08-20): delt kilde — se @sitedoc/shared arbeidstidDefault.
const DEFAULT_START_TID = STANDARD_ARBEIDSTID_FALLBACK.startTid;
const DEFAULT_SLUTT_TID = STANDARD_ARBEIDSTID_FALLBACK.sluttTid;
const DEFAULT_PAUSE_MIN = STANDARD_ARBEIDSTID_FALLBACK.pauseMin;

export async function hentEffektivArbeidstid(
  organizationId: string,
  dato: Date,
): Promise<EffektivArbeidstid> {
  const setting = await prisma.organizationSetting.findUnique({
    where: { organizationId },
    select: {
      standardStartTid: true,
      standardSluttTid: true,
      standardPauseMin: true,
      standardPauseEtterTimer: true,
      normKilde: true,
      pauseReferanse: true,
      dagsnorm: true,
    },
  });

  const normKilde: "fast" | "kalender" =
    setting?.normKilde === "kalender" ? "kalender" : "fast";
  const pauseEtterTimer = setting?.standardPauseEtterTimer ?? 4.0;
  const pauseReferanse: "fastStart" | "ankomst" =
    setting?.pauseReferanse === "fastStart" ? "fastStart" : "ankomst";

  let startTid = setting?.standardStartTid ?? DEFAULT_START_TID;
  let sluttTid = setting?.standardSluttTid ?? DEFAULT_SLUTT_TID;
  let pauseMin = setting?.standardPauseMin ?? DEFAULT_PAUSE_MIN;

  const aar = dato.getUTCFullYear();

  // B6 v3: sesong-overstyring gjelder KUN "kalender". "fast" bruker standard-
  // dagens tider (sesong ignoreres) og lovnormen fra dagsnorm-kolonnen.
  if (normKilde === "kalender") {
    // Siste aktive sommertid_start ≤ dato i samme år.
    const sommertidStart = await prisma.arbeidstidsKalender.findFirst({
      where: {
        organizationId,
        aar,
        type: "sommertid_start",
        dato: { lte: dato },
        aktiv: true,
      },
      orderBy: { dato: "desc" },
      select: {
        standardStartTid: true,
        standardSluttTid: true,
        pauseMin: true,
      },
    });

    if (sommertidStart) {
      // Vi er innenfor potensiell sommertid — sjekk at perioden ikke alt er
      // avsluttet ved å lete etter en aktiv sommertid_slutt ≥ dato samme år.
      const sommertidSlutt = await prisma.arbeidstidsKalender.findFirst({
        where: {
          organizationId,
          aar,
          type: "sommertid_slutt",
          dato: { gte: dato },
          aktiv: true,
        },
        select: { id: true },
      });

      if (sommertidSlutt) {
        if (sommertidStart.standardStartTid !== null) {
          startTid = sommertidStart.standardStartTid;
        }
        if (sommertidStart.standardSluttTid !== null) {
          sluttTid = sommertidStart.standardSluttTid;
        }
        if (sommertidStart.pauseMin !== null) {
          pauseMin = sommertidStart.pauseMin;
        }
      }
    }
  }

  // "fast" → lovnorm fra kolonnen (sesong ignoreres); "kalender" → utledet.
  const dagsnorm =
    normKilde === "fast"
      ? Number(setting?.dagsnorm ?? 7.5)
      : beregnDagsnorm(startTid, sluttTid, pauseMin);
  const { dagtype, dagensNorm } = await hentDagensNorm(organizationId, dato, dagsnorm);
  return {
    startTid,
    sluttTid,
    pauseMin,
    dagsnorm,
    normKilde,
    pauseEtterTimer,
    pauseReferanse,
    dagtype,
    dagensNorm,
  };
}

/** H1a: kalenderraden for datoen og firmaets helgenormer → dagtype og dagens norm. */
async function hentDagensNorm(
  organizationId: string,
  dato: Date,
  dagsnorm: number,
): Promise<{ dagtype: Dagtype; dagensNorm: number }> {
  const iso = dato.toISOString().slice(0, 10);
  const [kalenderRader, normRader] = await Promise.all([
    prisma.arbeidstidsKalender.findMany({
      where: {
        organizationId,
        dato: new Date(`${iso}T00:00:00.000Z`),
        type: { in: [...KALENDERTYPER_FOR_NORM] },
        aktiv: true,
      },
      select: { type: true, timerOverstyr: true },
    }),
    prismaTimer.dagtypeNorm.findMany({
      where: { organizationId },
      select: { dagtype: true, norm: true },
    }),
  ]);
  const kalender = (kalenderRader ?? []).map((k) => ({
    type: k.type,
    timerOverstyr: k.timerOverstyr === null ? null : Number(k.timerOverstyr),
  }));
  const helgNormer: HelgNormer = {};
  for (const r of normRader ?? []) {
    if (r.dagtype === "lordag" || r.dagtype === "sondag") helgNormer[r.dagtype] = Number(r.norm);
  }
  const dagtype = bestemDagtype(iso, kalender);
  return { dagtype, dagensNorm: beregnDagensNorm({ dagtype, dagsnorm, helgNormer, kalender }) };
}

function beregnDagsnorm(
  startTid: string,
  sluttTid: string,
  pauseMin: number,
): number {
  const startMinutter = hhmmTilMinutter(startTid);
  const sluttMinutter = hhmmTilMinutter(sluttTid);
  const arbeidsMinutter = sluttMinutter - startMinutter - pauseMin;
  return Math.max(0, arbeidsMinutter / 60);
}

function hhmmTilMinutter(hhmm: string): number {
  const deler = hhmm.split(":");
  const timer = Number(deler[0] ?? 0);
  const minutter = Number(deler[1] ?? 0);
  return timer * 60 + minutter;
}

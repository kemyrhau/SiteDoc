"use client";

// O17 (vedtak-timer-web.md § Reisevinduet pkt 21): en reise mellom to kontorer (tur 3) vises som
// «{fra-kontor} → {til-kontor}» i radteksten — kortlisten, hover-linja og attesteringen. Kjennetegnet
// er ruten i `reiseRegel.overforing` (`kontorReiseRute`, shared), som eksporten også bruker.
// Navnet vises slik det er lagret (beslutning 2). Ukjent navn → null, og kalleren beholder dagens
// tekst — ingenting fabrikkeres.

import { annetStedTekst, kontorReiseRute } from "@sitedoc/shared";
import { trpc } from "@/lib/trpc";

type Oversett = (key: string, opts?: Record<string, unknown>) => string;

/** Ren: radteksten for en kontorreise, eller null (ikke kontor ↔ kontor, eller navn ukjent). */
export function kontorReiseTekst(
  t: Oversett,
  reiseRegel: unknown,
  kontorNavn: (id: string) => string | null | undefined,
): string | null {
  const rute = kontorReiseRute(reiseRegel);
  if (!rute) return null;
  const fra = kontorNavn(rute.fraKontorId);
  const til = kontorNavn(rute.tilKontorId);
  if (!fra || !til) return null;
  return t("timer.prosjektkort.reiseRute", { fra, til });
}

/**
 * Runde 4 timer (Kenneth 2026-11-26: «annet sted, foreslå hjemmreise men ikke bloker annen
 * registrering»): hjemreisen fra et «Annet sted» vises «{sted} → {oppmøtested}». Ren; null når
 * raden ikke er en «Annet sted»-reise med retning retur, eller oppmøtestedets navn er ukjent —
 * kalleren beholder da dagens tekst («Fra {sted}»). Utreisen er uendret («Til {sted}»).
 */
export function annetStedRuteTekst(
  t: Oversett,
  rad: {
    erReise?: boolean;
    reiseRetning?: string | null;
    arbeidReiseRetning?: string | null;
    reiseRegel?: unknown;
    reiseOppmotestedId?: string | null;
  },
  kontorNavn: (id: string) => string | null | undefined,
): string | null {
  const sted = annetStedTekst(rad.reiseRegel);
  const retning = rad.erReise ? rad.reiseRetning : rad.arbeidReiseRetning;
  if (!sted || retning !== "retur" || !rad.reiseOppmotestedId) return null;
  const til = kontorNavn(rad.reiseOppmotestedId);
  return til ? t("timer.prosjektkort.reiseRute", { fra: sted, til }) : null;
}

/**
 * Runde 24 steg 7 (Kenneth 2026-12-01: «agentens merknad stemmer»): en vanlig reise med
 * oppmøtested vises med ruten, som attesteringen (`ReiseRadMerke`): ut «{oppmøtested} → {sted}»,
 * retur «{sted} → {oppmøtested}». Ren; null for kontorreise og «Annet sted» (egne tekster), uten
 * retning eller oppmøtested, og når oppmøtestedets navn er ukjent — kalleren beholder da
 * «Til/Fra {sted}». Ingenting fabrikkeres.
 */
export function oppmoteRuteTekst(
  t: Oversett,
  rad: {
    erReise?: boolean;
    reiseRetning?: string | null;
    arbeidReiseRetning?: string | null;
    reiseRegel?: unknown;
    reiseOppmotestedId?: string | null;
  },
  sted: string,
  kontorNavn: (id: string) => string | null | undefined,
): string | null {
  if (kontorReiseRute(rad.reiseRegel) || annetStedTekst(rad.reiseRegel)) return null;
  const retning = rad.erReise ? rad.reiseRetning : rad.arbeidReiseRetning;
  if (!rad.reiseOppmotestedId || !sted || (retning !== "ut" && retning !== "retur")) return null;
  const kontor = kontorNavn(rad.reiseOppmotestedId);
  if (!kontor) return null;
  return retning === "ut"
    ? t("timer.prosjektkort.reiseRute", { fra: kontor, til: sted })
    : t("timer.prosjektkort.reiseRute", { fra: sted, til: kontor });
}

/**
 * Firmaets oppmøtesteder som navneoppslag. Spørringen kjøres bare når en av radene har
 * kontor-rute eller er en «Annet sted»-reise (`reiseRegler`), eller når `medOppmote` (en reise med
 * oppmøtested, runde 24 steg 7), og deler cache med reisevinduet og `ReiseRadMerke`.
 */
export function useKontorNavn(
  organizationId: string | null | undefined,
  reiseRegler: readonly unknown[],
  medOppmote = false,
): (id: string) => string | null {
  const trengs =
    !!organizationId && (medOppmote || reiseRegler.some((r) => kontorReiseRute(r) != null || annetStedTekst(r) != null));
  const { data: steder } = trpc.oppmotested.hentForFirma.useQuery(
    { organizationId: organizationId ?? "" },
    { enabled: trengs },
  );
  return (id: string) => steder?.find((s) => s.id === id)?.navn ?? null;
}

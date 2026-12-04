import { tidEndretForOvertid, type OvertidTidFelt } from "@sitedoc/shared";

/** Tidsfeltene på en lagret rad, slik TimerRad bærer dem. */
export type LagretRadTid = { fraTid?: string | null; tilTid?: string | null; pauseMin?: number | null };

/**
 * Den automatiske delingen dagskortets «Lagre» sender (O5 B på mobil, Kenneth 2026-11-28
 * «A, del automatisk»). Kenneth 2026-11-28 «1 del altid, men la arbeideren bytte overtid til
 * normert timelønn»: en eksisterende rad deles bare når Fra, Til eller pause er endret — et
 * bytte av lønnsart på uendret tid står som én rad. Prosjektkortet (`autoOvertid` av) → null.
 */
export function autoOvertidVedLagring<T>(
  autoOvertid: boolean,
  overtidForslag: T | null,
  eksisterendeRad: LagretRadTid | null | undefined,
  naa: OvertidTidFelt,
): T | null {
  if (!autoOvertid || !overtidForslag) return null;
  const foer: OvertidTidFelt | null = eksisterendeRad
    ? {
        fraTid: eksisterendeRad.fraTid ?? null,
        tilTid: eksisterendeRad.tilTid ?? null,
        pauseMin: eksisterendeRad.pauseMin ?? 0,
      }
    : null;
  return tidEndretForOvertid(foer, naa) ? overtidForslag : null;
}

/**
 * F5 (ORDRE F1–F6 MOBIL, 2026-12-04): radens del av `vurderOvertidSplitt` — forslaget,
 * eller nivået når raden går over normen og firmaet mangler en aktiv overtidsart med
 * nivået. Da sier timeradvinduet fra med webens tekst (`timer.overtidForslag.manglerArt`,
 * som `JobbSkjema.tsx`), og raden lagres som normaltid.
 */
export function radensOvertid<F extends { radId: string }>(
  vurdering: { forslag: readonly F[]; manglerArt: { nivaa: number; radIder: readonly string[] } | null },
  radId: string,
): { forslag: F | null; manglerNivaa: number | null } {
  const forslag = vurdering.forslag.find((f) => f.radId === radId) ?? null;
  const manglerNivaa = !forslag && vurdering.manglerArt?.radIder.includes(radId) ? vurdering.manglerArt.nivaa : null;
  return { forslag, manglerNivaa };
}

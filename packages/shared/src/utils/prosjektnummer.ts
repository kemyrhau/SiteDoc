// ============================================================================
//  Prosjektnummer til visning (kort-id-spec § 12.3 E4, HM59).
//
//  Én regel for kolonnen «Prosjektnr» i attesteringen, oversiktsraden og
//  eksporten: firmaets interne nummer; mangler det, står feltet tomt.
//  SD-nummeret brukes aldri her (Kenneth 2026-12-10: «Kunden vil aldri benytte
//  SD- nummeret- det er et nummer i db for sitedoc.» — «ja, fjern SD-nummeret»).
//  `visSiteDocNummer` (prosjektoppsettet) påvirker derfor ikke denne regelen.
// ============================================================================

export interface ProsjektnummerKilde {
  internalProjectNumber?: string | null;
  /** SD-nummeret. Leses ikke her; feltet står så kallerne kan sende prosjektet som det er. */
  projectNumber?: string | null;
  /** `Project.visSiteDocNummer`. Leses ikke her (se over). */
  visSiteDocNummer?: boolean | null;
}

export function visProsjektnummer(p: ProsjektnummerKilde | null | undefined): string {
  return p?.internalProjectNumber?.trim() ?? "";
}

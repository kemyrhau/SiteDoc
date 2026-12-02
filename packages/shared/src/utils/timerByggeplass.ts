/**
 * Ordre 2026-11-05 (10) — byggeplass per timer-/maskin-rad i web-dagsseddelen.
 * Rene hjelpere for dialogens adaptive felt (0 = skjult, 1 = auto, 2+ = nedtrekk).
 * S0 (Kenneth 2026-12-02 «B117. ja»): flyttet fra `apps/web/src/lib/timerByggeplass.ts`, så
 * telefonen kan bruke samme forvalg (M4/D1). Typen het `ByggeplassValg` på web; navnet er
 * opptatt i shared (`prosjektByggeplassValg.ts`), derfor `TimerByggeplassValg`.
 */

export type TimerByggeplassValg = { id: string; projectId: string; name: string };

/** Byggeplassene som hører til radens prosjekt — kun disse er gyldige valg. */
export function byggeplasserForProsjekt<T extends { projectId: string }>(
  alle: readonly T[] | undefined,
  projectId: string,
): T[] {
  return (alle ?? []).filter((b) => b.projectId === projectId);
}

/**
 * Forhåndsvalg for en NY rad. Gjeldende verdi beholdes bare hvis den hører til
 * prosjektet (prosjektbytte → nullstilles). Én kandidat velges automatisk;
 * ellers toppbarens byggeplass hvis den hører til prosjektet; ellers tomt.
 */
export function velgStandardByggeplass(args: {
  gjeldende: string | null;
  kandidater: readonly { id: string }[];
  toppbar: string | null;
}): string | null {
  const { gjeldende, kandidater, toppbar } = args;
  const finnes = (id: string | null) =>
    !!id && kandidater.some((k) => k.id === id);
  if (finnes(gjeldende)) return gjeldende;
  if (kandidater.length === 1) return kandidater[0]!.id;
  if (finnes(toppbar)) return toppbar;
  return null;
}

/**
 * Ordre (12) B — «utelatt = urørt». En ny rad sender alltid byggeplassen; en
 * eksisterende rad bare når brukeren har endret den, så en byggeplass satt på mobil
 * ikke overskrives av en web-redigering av et annet felt.
 */
export function byggeplassErEndret(args: {
  erNy: boolean;
  opprinnelig: string | null;
  byggeplassId: string | null;
}): boolean {
  return args.erNy || args.byggeplassId !== args.opprinnelig;
}

/** Feltet i mutasjonens payload: med når endret, ellers utelatt (ikke null). */
export function byggeplassPayload(bp: {
  endret: boolean;
  byggeplassId: string | null;
}): { byggeplassId?: string | null } {
  return bp.endret ? { byggeplassId: bp.byggeplassId } : {};
}

/**
 * V22 — sekundærlinja «Prosjekt · Byggeplass» under timer-raden (web-paritet med
 * mobilens `ByggeplassLinjeTekst`). Radens egen byggeplass vises i vanlig styrke;
 * ellers arves sedelens, nedtonet med «(fra dagskortet)» / «(fra dagen)» i
 * prosjektkort-modus — men bare når den hører til radens prosjekt (sekundær-
 * prosjekt-rader arver ikke). Ingen av delene → «Ingen byggeplass».
 */
export function radByggeplassLinje(args: {
  radByggeplassId: string | null;
  sedelByggeplassId: string | null;
  projectId: string;
  byggeplasser: readonly TimerByggeplassValg[] | undefined;
  kortModus: boolean;
  t: (nokkel: string) => string;
}): { tekst: string; arvet: boolean; ingen: boolean } {
  const arvet = args.radByggeplassId == null;
  const id = args.radByggeplassId ?? args.sedelByggeplassId;
  const bp = id ? (args.byggeplasser ?? []).find((b) => b.id === id) : undefined;
  if (!bp || (arvet && bp.projectId !== args.projectId)) {
    return { tekst: args.t("timer.byggeplass.ingenValgt"), arvet: false, ingen: true };
  }
  if (!arvet) return { tekst: bp.name, arvet: false, ingen: false };
  const fra = args.kortModus ? "timer.byggeplass.fraDagen" : "timer.byggeplass.fraDagskort";
  return { tekst: `${bp.name} (${args.t(fra)})`, arvet: true, ingen: false };
}

/**
 * RETUR 3 R6 (Kenneth 2026-11-29, steg 9: «ageentens forslag er rett»): byttes prosjektet på en
 * lagret reise i Rediger, foreslås byggeplassen i denne rekkefølgen:
 *   1. reisens forrige byggeplass i målprosjektet, når den er kjent;
 *   2. byggeplassen til dagens nærmeste rad i samme prosjekt — helst raden før reisen, ellers
 *      raden etter. En rad uten egen byggeplass har sedelens, når den hører til prosjektet;
 *   3. som før (`velgStandardByggeplass`): én kandidat velges automatisk, ellers tomt.
 * Bare forvalg — arbeideren kan endre det før lagring.
 */
export function foreslaByggeplassVedProsjektbytte(args: {
  kandidater: readonly { id: string }[];
  /** Reisens forrige byggeplass i målprosjektet (null = ukjent). */
  forrige: string | null;
  /** Reisens fra-tid — skiller raden før fra raden etter. */
  reiseFraTid: string | null;
  /** Dagens øvrige rader i målprosjektet (uten reisen selv). */
  rader: readonly { byggeplassId: string | null; fraTid: string | null }[];
  sedelByggeplassId: string | null;
}): string | null {
  const { kandidater, forrige, reiseFraTid, rader, sedelByggeplassId } = args;
  const finnes = (id: string | null): id is string => !!id && kandidater.some((k) => k.id === id);
  if (finnes(forrige)) return forrige;
  const medSted = rader
    .map((r) => ({ fraTid: r.fraTid, bp: r.byggeplassId ?? sedelByggeplassId }))
    .filter((r): r is { fraTid: string | null; bp: string } => finnes(r.bp));
  const fra = reiseFraTid ?? "";
  const foer = medSted
    .filter((r) => r.fraTid != null && r.fraTid < fra)
    .sort((a, b) => (a.fraTid! < b.fraTid! ? 1 : -1))[0];
  if (foer) return foer.bp;
  const etter = medSted
    .filter((r) => r.fraTid == null || r.fraTid >= fra)
    .sort((a, b) => (a.fraTid ?? "99:99") < (b.fraTid ?? "99:99") ? -1 : 1)[0];
  if (etter) return etter.bp;
  return velgStandardByggeplass({ gjeldende: null, kandidater, toppbar: null });
}

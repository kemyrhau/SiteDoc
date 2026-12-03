/* ============================================================================
 *  Beskrivelse pr. arbeidsoppgave på telefonen (R33-T, Kenneth 2026-12-03:
 *  «hensikten er at en arbeidsoppgave som henger sammen har en beskrivelse. jeg
 *  trenger ikke flere for et prosjektkort» / «Ja -> vi har ikke definert dette
 *  tidligere»). Regelen står i mobil-timeforing-plan.md § 3.3:
 *   - Kombinasjonen prosjekt + byggeplass + underprosjekt er arbeidsoppgaven.
 *   - Første tekst i kombinasjonen den dagen er førende; nye rader arver den, og
 *     feltet er da valgfritt. En rad kan ha egen tekst.
 *   - Kravet gjelder første timerad i en ny kombinasjon uten tekst den dagen.
 *   - Ikke krav når bare tiden endres, og aldri for reise eller maskin.
 * ============================================================================ */

export type BeskrivelseKombinasjon = {
  projectId: string | null;
  byggeplassId: string | null;
  ecoId: string | null;
};

export type BeskrivelseRadInfo = BeskrivelseKombinasjon & {
  id: string;
  fraTid: string | null;
  beskrivelse: string | null;
  erReise: boolean;
};

const samme = (a: BeskrivelseKombinasjon, b: BeskrivelseKombinasjon) =>
  a.projectId === b.projectId &&
  (a.byggeplassId ?? null) === (b.byggeplassId ?? null) &&
  (a.ecoId ?? null) === (b.ecoId ?? null);

/**
 * Den førende teksten for kombinasjonen: første arbeidsrad (etter fra-tid, rader
 * uten tid sist) med tekst. `unntattId` = raden som redigeres (teller ikke selv).
 */
export function forendeBeskrivelse(
  rader: readonly BeskrivelseRadInfo[],
  kombinasjon: BeskrivelseKombinasjon,
  unntattId?: string | null,
): string | null {
  const kandidater = rader
    .map((r, i) => ({ r, i }))
    .filter(({ r }) => r.id !== unntattId && !r.erReise && samme(r, kombinasjon))
    .sort((a, b) => {
      const fa = a.r.fraTid;
      const fb = b.r.fraTid;
      if (fa !== fb) {
        if (fa === null) return 1;
        if (fb === null) return -1;
        return fa < fb ? -1 : 1;
      }
      return a.i - b.i;
    });
  for (const { r } of kandidater) {
    const tekst = (r.beskrivelse ?? "").trim();
    if (tekst) return tekst;
  }
  return null;
}

/**
 * Krever raddialogen beskrivelse? Bare en arbeidsrad uten tekst i en kombinasjon
 * uten førende tekst — og for en lagret rad bare når kombinasjonen er endret
 * (endres bare tiden, kreves ingenting).
 */
export function kreverBeskrivelse(args: {
  tekst: string;
  erReise: boolean;
  forende: string | null;
  nyRad: boolean;
  kombinasjonEndret: boolean;
}): boolean {
  if (args.erReise || args.tekst.trim() || args.forende) return false;
  return args.nyRad || args.kombinasjonEndret;
}

/** Teksten som lagres: radens egen, ellers den førende (arv). */
export function beskrivelseSomLagres(tekst: string, forende: string | null): string | null {
  return tekst.trim() || forende || null;
}

/**
 * Send-sperren (prosjektkort): første arbeidsrad i en jobb der ingen arbeidsrad har
 * tekst. `jobb` gir radens jobb (kortet); rader i samme jobb deler kravet.
 */
export function forsteJobbUtenBeskrivelse<T extends { id: string; beskrivelse: string | null; erReise: boolean }>(
  rader: readonly T[],
  jobb: (id: string) => unknown,
): T | null {
  const harTekst = new Set<unknown>();
  for (const r of rader) {
    if (!r.erReise && (r.beskrivelse ?? "").trim()) harTekst.add(jobb(r.id) ?? r.id);
  }
  return rader.find((r) => !r.erReise && !harTekst.has(jobb(r.id) ?? r.id)) ?? null;
}

/** Lagret arbeidsrad på dagen (lokal DB) med datoen den står på. */
export type LagretBeskrivelseRad = BeskrivelseRadInfo & { dato: string };

/**
 * RETUR R33-T (simulator, avvik 2): Bekreft dag arver den førende teksten fra rader som
 * alt er lagret på datoen i samme kombinasjon — Kenneths regel gjelder hele dagen
 * («første beskrivelse er førende»). Gir nøkkel i `beskrivelsePerKort` → arvet tekst for
 * kortene der lagrede rader har tekst. Arv mellom kort i samme forslag: `arvIForslag` (R33-A).
 */
export function arvetKortBeskrivelse(
  kort: readonly { nokkel: string; dato: string; projectId: string; byggeplassId: string | null }[],
  lagrede: readonly LagretBeskrivelseRad[],
  ecoForKort: (nokkel: string) => string | null,
): Record<string, string> {
  const ut: Record<string, string> = {};
  for (const k of kort) {
    const tekst = forendeBeskrivelse(
      lagrede.filter((r) => r.dato === k.dato),
      { projectId: k.projectId, byggeplassId: k.byggeplassId, ecoId: ecoForKort(k.nokkel) },
    );
    if (tekst) ut[k.nokkel] = tekst;
  }
  return ut;
}

/** Kortets egen tekst vinner; tomt kort får den arvede (som `beskrivelseSomLagres`). */
export function medArvetBeskrivelse(
  egne: Readonly<Record<string, string>> | undefined,
  arv: Readonly<Record<string, string>>,
): Record<string, string> {
  const ut: Record<string, string> = { ...(egne ?? {}) };
  for (const [nokkel, tekst] of Object.entries(arv)) {
    if (!(ut[nokkel] ?? "").trim()) ut[nokkel] = tekst;
  }
  return ut;
}

/**
 * R33-A (Kenneth 2026-12-03: «Ja, arv» — «dersom vi er i samme underprosjekt -> første
 * beskrivelse er førende, arbeider fyller ut frivillig ved behov»): i samme Bekreft dag-forslag
 * arver et kort uten egen tekst teksten fra det FØRSTE kortet før det i samme kombinasjon
 * (dato + prosjekt + byggeplass + underprosjekt) som har egen tekst. Gjelder også «Del til eget
 * kort». Bare kort etter tekstkortet arver: et tomt kort 1 dekkes ikke til av kort 2.
 * `kort` er i forslagets rekkefølge.
 */
export function arvIForslag(
  kort: readonly { nokkel: string; dato: string; projectId: string; byggeplassId: string | null }[],
  egne: Readonly<Record<string, string>> | undefined,
  ecoForKort: (nokkel: string) => string | null,
): Record<string, string> {
  const forste = new Map<string, string>();
  const ut: Record<string, string> = {};
  for (const k of kort) {
    const nokkel = JSON.stringify([k.dato, k.projectId, k.byggeplassId ?? null, ecoForKort(k.nokkel) ?? null]);
    const egen = (egne?.[k.nokkel] ?? "").trim();
    if (egen) {
      if (!forste.has(nokkel)) forste.set(nokkel, egen);
    } else {
      const arv = forste.get(nokkel);
      if (arv) ut[k.nokkel] = arv;
    }
  }
  return ut;
}

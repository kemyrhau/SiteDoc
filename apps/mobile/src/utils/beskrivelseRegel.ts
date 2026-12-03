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

import {
  beskrivelseKombinasjon,
  forendeBeskrivelse as delForende,
  type BeskrivelseSedelByggeplass,
} from "@sitedoc/shared";

/*
 * R33-S (Kontrollør, gate R33-B): kombinasjonen og den førende teksten hentes fra shared
 * (`beskrivelseKombinasjon`/`forendeBeskrivelse`, samme regel som serverens sperre) — effektiv
 * byggeplass (radens, ellers sedelens når den hører til radens prosjekt), ikke rå `byggeplassId`.
 * Telefonen beholder bare det shared ikke har: rekkefølgen i Bekreft dag (`arvIForslag`).
 */

/** Valgt kombinasjon i en dialog/kort: prosjekt + byggeplass (rå; `null` = sedelens) + underprosjekt. */
export type BeskrivelseValg = {
  projectId: string | null;
  byggeplassId: string | null;
  ecoId: string | null;
};

export type BeskrivelseRadInfo = BeskrivelseValg & {
  id: string;
  fraTid: string | null;
  beskrivelse: string | null;
  erReise: boolean;
  /** `erstattet` teller ikke (som serveren). */
  attestertStatus: string | null;
};

export type { BeskrivelseSedelByggeplass };

/** Kombinasjonens nøkkel (shared): effektiv byggeplass mot sedelens. `null` uten prosjekt. */
export function kombinasjonFor(v: BeskrivelseValg, sedelByggeplass?: BeskrivelseSedelByggeplass): string | null {
  return beskrivelseKombinasjon(
    { projectId: v.projectId, byggeplassId: v.byggeplassId, externalCostObjectId: v.ecoId },
    sedelByggeplass,
  );
}

const tilDelt = (r: BeskrivelseRadInfo) => ({
  id: r.id,
  projectId: r.projectId,
  byggeplassId: r.byggeplassId,
  externalCostObjectId: r.ecoId,
  fraTid: r.fraTid,
  beskrivelse: r.beskrivelse,
  erReise: r.erReise,
  attestertStatus: r.attestertStatus,
});

/**
 * Den førende teksten for valgt kombinasjon (shared `forendeBeskrivelse`): første arbeidsrad
 * (etter fra-tid, rader uten tid sist) med tekst. `unntattId` = raden som redigeres.
 */
export function forendeForValg(
  rader: readonly BeskrivelseRadInfo[],
  valg: BeskrivelseValg,
  sedelByggeplass?: BeskrivelseSedelByggeplass,
  unntattId?: string | null,
): string | null {
  return delForende(
    rader.filter((r) => r.id !== unntattId).map(tilDelt),
    kombinasjonFor(valg, sedelByggeplass),
    sedelByggeplass,
  );
}

/** Er kombinasjonen endret? Effektiv byggeplass: `null` ↔ sedelens egen er ingen endring. */
export function kombinasjonEndret(
  fra: BeskrivelseValg,
  til: BeskrivelseValg,
  sedelByggeplass?: BeskrivelseSedelByggeplass,
): boolean {
  return kombinasjonFor(fra, sedelByggeplass) !== kombinasjonFor(til, sedelByggeplass);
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

type SperreRad = { id: string; beskrivelse: string | null; erReise: boolean; fraTid?: string | null };

/** `a` er før `b` (`HH:MM`; uten klokkeslett er sist, likt er ikke før). */
const forTid = (a: string | null | undefined, b: string | null | undefined) =>
  a != null && (b == null || a < b);

/**
 * Send-sperren (prosjektkort): jobbene (kortene) som mangler tekst, med jobbens første arbeidsrad,
 * i radenes rekkefølge. `jobb` gir radens jobb; rader i samme jobb deler kravet.
 *
 * R33-S (svar 2026-12-03, Kenneth «Ja, arv» / «første beskrivelse er førende»): med `kombinasjon`
 * (shared-nøkkelen, `kombinasjonFor`) arver et kort uten tekst fra et TIDLIGERE kort i samme
 * kombinasjon — en arbeidsrad med tekst som starter før kortets første arbeidsrad. Samme
 * rekkefølgeregel som R33-A: et tomt kort 1 dekkes ikke til av kort 2.
 */
export function jobberUtenBeskrivelse<T extends SperreRad>(
  rader: readonly T[],
  jobb: (id: string) => unknown,
  kombinasjon?: (id: string) => string | null,
): Map<unknown, T> {
  const nokkel = (r: T) => jobb(r.id) ?? r.id;
  const arbeid = rader.filter((r) => !r.erReise);
  const medTekst = arbeid.filter((r) => (r.beskrivelse ?? "").trim());
  const harTekst = new Set(medTekst.map(nokkel));
  const start = new Map<unknown, string | null>();
  for (const r of arbeid) {
    const n = nokkel(r);
    const t = r.fraTid ?? null;
    if (!start.has(n) || forTid(t, start.get(n))) start.set(n, t);
  }
  const arver = (r: T) => {
    const k = kombinasjon?.(r.id);
    if (k == null) return false;
    const n = nokkel(r);
    return medTekst.some((t) => nokkel(t) !== n && kombinasjon!(t.id) === k && forTid(t.fraTid, start.get(n)));
  };
  const ut = new Map<unknown, T>();
  for (const r of arbeid) {
    const n = nokkel(r);
    if (!ut.has(n) && !harTekst.has(n) && !arver(r)) ut.set(n, r);
  }
  return ut;
}

/** Første jobb som mangler tekst (`jobberUtenBeskrivelse`), eller `null`. */
export function forsteJobbUtenBeskrivelse<T extends SperreRad>(
  rader: readonly T[],
  jobb: (id: string) => unknown,
  kombinasjon?: (id: string) => string | null,
): T | null {
  return [...jobberUtenBeskrivelse(rader, jobb, kombinasjon).values()][0] ?? null;
}

/** Lagret arbeidsrad på dagen (lokal DB) med datoen den står på. */
export type LagretBeskrivelseRad = BeskrivelseRadInfo & { dato: string };

/**
 * RETUR R33-T (simulator, avvik 2): Bekreft dag arver den førende teksten fra rader som
 * alt er lagret på datoen i samme kombinasjon — Kenneths regel gjelder hele dagen
 * («første beskrivelse er førende»). Gir nøkkel i `beskrivelsePerKort` → arvet tekst for
 * kortene der lagrede rader har tekst. Arv mellom kort i samme forslag: `arvIForslag` (R33-A).
 *
 * R33-S: kortets og de lagrede radenes byggeplass er allerede løst (`radens ?? sedelens`, som
 * kortets identitet i `kortMedArbeid`) og sendes som egen byggeplass til shared. Formelen gir
 * samme likhet som serverens effektive byggeplass: den skiller seg bare for et sekundærprosjekt
 * uten egen byggeplass, og der på begge sider likt.
 */
export function arvetKortBeskrivelse(
  kort: readonly { nokkel: string; dato: string; projectId: string; byggeplassId: string | null }[],
  lagrede: readonly LagretBeskrivelseRad[],
  ecoForKort: (nokkel: string) => string | null,
): Record<string, string> {
  const ut: Record<string, string> = {};
  for (const k of kort) {
    const tekst = forendeForValg(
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
    const nokkel = JSON.stringify([
      k.dato,
      kombinasjonFor({ projectId: k.projectId, byggeplassId: k.byggeplassId, ecoId: ecoForKort(k.nokkel) }),
    ]);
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

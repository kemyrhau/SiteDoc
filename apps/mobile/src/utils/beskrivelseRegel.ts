/* ============================================================================
 *  Beskrivelse pr. arbeidsoppgave på telefonen (R33-T, Kenneth 2026-12-03:
 *  «hensikten er at en arbeidsoppgave som henger sammen har en beskrivelse. jeg
 *  trenger ikke flere for et prosjektkort» / «Ja -> vi har ikke definert dette
 *  tidligere»). Regelen står i mobil-timeforing-plan.md § 3.3:
 *   - Kombinasjonen prosjekt + byggeplass + underprosjekt er arbeidsoppgaven.
 *   - Første tekst i kombinasjonen den dagen er førende; nye rader arver den, og
 *     feltet er da valgfritt. En rad kan ha egen tekst.
 *   - Kravet gjelder første timerad i en ny kombinasjon uten tekst den dagen.
 *   - Ikke krav når bare tiden endres, og aldri for reise eller maskin — unntatt reise som
 *     står alene i et kort (runde 45, `reiserUtenBeskrivelse`, samme regel som serveren).
 * ============================================================================ */

import {
  beskrivelseKombinasjon,
  forendeBeskrivelse as delForende,
  dagskortRaderSomManglerBeskrivelse,
  jobberSomManglerBeskrivelse,
  radProsjektId,
  reiseSomBaererBeskrivelse,
  type BeskrivelseSedelByggeplass,
} from "@sitedoc/shared";

/*
 * R33-S (Kontrollør, gate R33-B): kombinasjonen og den førende teksten hentes fra shared
 * (`beskrivelseKombinasjon`/`forendeBeskrivelse`, samme regel som serverens sperre) — effektiv
 * byggeplass (radens, ellers sedelens når den hører til radens prosjekt), ikke rå `byggeplassId`.
 * Bekreft dag (`arvIForslag`) bruker samme førende tekst; kortene har ingen fra-tid, så rekkefølgen
 * er forslagets.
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

type SperreRad = {
  id: string;
  beskrivelse: string | null;
  erReise: boolean;
  fraTid?: string | null;
  attestertStatus?: string | null;
};

/** Kortet en rad står i: telefonens kortnøkkel + kortets valg (kombinasjonen). */
export type SperreKort = BeskrivelseValg & { nokkel: string };

/**
 * Send-sperren (prosjektkort): kortene som mangler tekst, med kortets første arbeidsrad, i
 * radenes rekkefølge.
 *
 * «+ Beskrivelse» (ORDRE F1–F6 MOBIL 2026-12-04, vedtak-timer-web.md § Beskrivelse pkt 2):
 * regelen er shared `jobberSomManglerBeskrivelse` — samme som web og serverens `send`. Et kort
 * uten tekst arver når en arbeidsrad i et annet kort i samme kombinasjon har tekst, også en
 * senere (erstatter R33-S «bare tidligere kort»). Reise sendes ikke inn: på telefonen krever
 * reise aldri tekst (O14 pkt 4 gjelder web). Rader uten kort teller ikke (vises ikke i kort).
 */
export function jobberUtenBeskrivelse<T extends SperreRad>(
  rader: readonly T[],
  kortAv: (id: string) => SperreKort | undefined,
): Map<string, T> {
  const arbeid = rader.filter((r) => !r.erReise && kortAv(r.id) !== undefined);
  const delte = arbeid.map((r) => {
    const k = kortAv(r.id)!;
    return {
      id: r.id,
      kortId: k.nokkel,
      projectId: k.projectId,
      byggeplassId: k.byggeplassId,
      externalCostObjectId: k.ecoId,
      erReise: false,
      attestertStatus: r.attestertStatus ?? null,
      beskrivelse: r.beskrivelse,
      fraTid: r.fraTid ?? null,
    };
  });
  const ut = new Map<string, T>();
  for (const nokkel of jobberSomManglerBeskrivelse(delte)) {
    const forste = arbeid.find((r) => kortAv(r.id)!.nokkel === nokkel);
    if (forste) ut.set(nokkel, forste);
  }
  return ut;
}

/** Lokal timerad slik serveren grupperer den: kort-id-en, ellers raden alene (`rad:<id>`). */
type ReiseSperreRad = {
  id: string;
  kortId?: string | null;
  /** Radens prosjekt (`radProsjektId`); `null` = uten prosjekt. */
  projectId: string | null;
  erReise: boolean | null;
  attestertStatus?: string | null;
  beskrivelse: string | null;
  fraTid?: string | null;
};

/**
 * Runde 45 (Kenneth 2026-12-06 «beskrivelse skal fylles ut» / «dersom vi har begrensede valg på et
 * timekort, da må vi forklare hva som mangler»): reisene som må få «Hva gjorde du?» før dagen
 * sendes — én pr. kort med bare reise uten tekst (O14 pkt 4), kortets første reise. Samme regel
 * som web og serverens sperre (`kontrollerSending` → shared `jobberSomManglerBeskrivelse`, gruppert
 * på kort-id): før sa telefonen ingenting, og synken avviste dagen. Reise i et kort med arbeid
 * krever aldri tekst (`jobberUtenBeskrivelse` dekker arbeidet).
 */
export function reiserUtenBeskrivelse<T extends ReiseSperreRad>(rader: readonly T[]): T[] {
  const delte = rader.map((r) => ({
    id: r.id,
    kortId: r.kortId ?? null,
    projectId: r.projectId,
    erReise: r.erReise === true,
    attestertStatus: r.attestertStatus ?? null,
    beskrivelse: r.beskrivelse,
    fraTid: r.fraTid ?? null,
  }));
  return jobberSomManglerBeskrivelse(delte).flatMap((nokkel) => {
    const kort = delte.filter((d) => (d.kortId ?? `rad:${d.id}`) === nokkel);
    const baerer = reiseSomBaererBeskrivelse(kort);
    const rad = baerer ? rader.find((r) => r.id === baerer.id) : undefined;
    return rad ? [rad] : [];
  });
}

/** Første kort som mangler tekst (`jobberUtenBeskrivelse`), eller `null`. */
export function forsteJobbUtenBeskrivelse<T extends SperreRad>(
  rader: readonly T[],
  kortAv: (id: string) => SperreKort | undefined,
): T | null {
  return [...jobberUtenBeskrivelse(rader, kortAv).values()][0] ?? null;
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
 * R33-A + F1–F6 (vedtak § Beskrivelse pkt 2, Kenneth 2026-12-04: «Har et senere kort i samme
 * kombinasjon tekst, dekker den også kort 1. Telefonen følger web.»): i samme Bekreft dag-forslag
 * får et kort uten egen tekst kombinasjonens førende tekst fra shared `forendeBeskrivelse`
 * (via `forendeForValg`) — første kort i forslaget med tekst i samme kombinasjon (dato + prosjekt +
 * byggeplass + underprosjekt), også når det står etter. Gjelder også «Del til eget kort».
 * `kort` er i forslagets rekkefølge.
 */
export function arvIForslag(
  kort: readonly { nokkel: string; dato: string; projectId: string; byggeplassId: string | null }[],
  egne: Readonly<Record<string, string>> | undefined,
  ecoForKort: (nokkel: string) => string | null,
): Record<string, string> {
  const ut: Record<string, string> = {};
  for (const k of kort) {
    if ((egne?.[k.nokkel] ?? "").trim()) continue;
    const valg = (x: (typeof kort)[number]): BeskrivelseValg => ({
      projectId: x.projectId,
      byggeplassId: x.byggeplassId,
      ecoId: ecoForKort(x.nokkel),
    });
    const datoensKort: BeskrivelseRadInfo[] = kort
      .filter((x) => x.dato === k.dato)
      .map((x) => ({
        ...valg(x),
        id: x.nokkel,
        fraTid: null,
        beskrivelse: (egne?.[x.nokkel] ?? "").trim() || null,
        erReise: false,
        attestertStatus: null,
      }));
    const arv = forendeForValg(datoensKort, valg(k));
    if (arv) ut[k.nokkel] = arv;
  }
  return ut;
}

type DagskortSperreRad = {
  id: string;
  projectId: string | null;
  utenProsjekt?: boolean | null;
  byggeplassId?: string | null;
  externalCostObjectId?: string | null;
  fraTid?: string | null;
  beskrivelse: string | null;
  erReise?: boolean | null;
  attestertStatus?: string | null;
};

/**
 * Send-sperren i dagskort-modus (Kenneth 2026-12-06: «Web og server krever ikke beskrivelse i
 * dagskort-modus, mens telefonen gjør det. -> krev beskrivelse»; svar 1: «Sperren gjelder alle
 * arbeidsrader ved sending og åpner raden direkte»). Shared `dagskortRaderSomManglerBeskrivelse` —
 * samme regel som serverens `send`: første arbeidsrad pr. kombinasjon uten tekst. Rader uten eget
 * prosjekt hører til sedelens (eldre data); fravær (`utenProsjekt`) og reise teller ikke.
 */
export function dagskortRaderUtenTekst<T extends DagskortSperreRad>(
  rader: readonly T[],
  sedelProjectId: string | null,
  sedelByggeplass?: BeskrivelseSedelByggeplass,
): T[] {
  const delte = rader.map((r) => ({
    id: r.id,
    projectId: radProsjektId(r, { projectId: sedelProjectId }) || null,
    byggeplassId: r.byggeplassId ?? null,
    externalCostObjectId: r.externalCostObjectId ?? null,
    fraTid: r.fraTid ?? null,
    beskrivelse: r.beskrivelse,
    erReise: r.erReise === true,
    attestertStatus: r.attestertStatus ?? null,
  }));
  const ider = new Set(dagskortRaderSomManglerBeskrivelse(delte, sedelByggeplass).map((r) => r.id));
  return rader.filter((r) => ider.has(r.id));
}

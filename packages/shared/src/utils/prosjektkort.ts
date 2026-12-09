import { effektivKortByggeplass, kortIdNokkel } from "./kortId";
import { timerFraMinutter } from "./timerFraMinutter";
/**
 * Prosjektkort L1/L2 (2026-11-05): rene utledninger for samlesiden i
 * prosjektkort-modus. Kortet er en VISNING over samme `DailySheet` (modell A) —
 * ingen ny lagring. Tallene her følger spec-prosjektkort § 3.1: erstattede rader
 * (`attestertStatus = "erstattet"`, attestørens korreksjon har tatt over) telles
 * aldri, reise skilles fra arbeid via `erReise`. Delt mellom web og mobil (L2)
 * så kortsummene er identiske på begge flater.
 */

export type TimerModus = "dagskort" | "prosjektkort";

/** Ukjent/manglende verdi → dagskort (default, gamle klienter). */
export function lesTimerModus(verdi: string | null | undefined): TimerModus {
  return verdi === "prosjektkort" ? "prosjektkort" : "dagskort";
}

type Tall = unknown;

export type KortTimerRad = {
  projectId: string;
  byggeplassId: string | null;
  timer: Tall;
  erReise?: boolean;
  attestertStatus: string | null;
  /** Dagssum fra minutter (Kenneth 2026-12-08): med fra, til og pause regnes summene av minuttene. */
  fraTid?: string | null;
  tilTid?: string | null;
  pauseMin?: number | null;
};

export type KortMaskinRad = {
  projectId: string;
  byggeplassId: string | null;
  timer: Tall;
  attestertStatus: string | null;
};

export type KortVareLinje = {
  projectId: string;
  antall: number;
  vare: { enhet: string };
};

function tilTall(v: Tall): number {
  if (typeof v === "number") return v;
  if (typeof v === "string") return parseFloat(v) || 0;
  if (v && typeof v === "object" && "toString" in v) {
    return parseFloat(String(v)) || 0;
  }
  return 0;
}

const gjelder = (r: { attestertStatus: string | null }) =>
  r.attestertStatus !== "erstattet";

/** Varekolonnen: én enhet → summert mengde; ulike enheter → antall linjer. */
export type VareSum =
  | { type: "mengde"; antall: number; enhet: string }
  | { type: "linjer"; antall: number }
  | null;

export type KortSummer = {
  arbeid: number;
  maskin: number;
  reise: number;
  varer: VareSum;
};

export function beregnKortSummer(
  timer: readonly KortTimerRad[],
  maskin: readonly KortMaskinRad[],
  varer: readonly KortVareLinje[],
): KortSummer {
  let arbeid = 0;
  let reise = 0;
  for (const r of timer) {
    if (!gjelder(r)) continue;
    // Dagssum fra minutter (Kenneth 2026-12-08): bare visning — avrundes én gang der den vises.
    if (r.erReise) reise += timerFraMinutter(r);
    else arbeid += timerFraMinutter(r);
  }
  const maskinSum = maskin
    .filter(gjelder)
    .reduce((acc, r) => acc + tilTall(r.timer), 0);

  let vareSum: VareSum = null;
  if (varer.length > 0) {
    const enheter = new Set(varer.map((v) => v.vare.enhet));
    vareSum =
      enheter.size === 1
        ? {
            type: "mengde",
            antall: varer.reduce((acc, v) => acc + v.antall, 0),
            enhet: varer[0]!.vare.enhet,
          }
        : { type: "linjer", antall: varer.length };
  }
  return { arbeid, maskin: maskinSum, reise, varer: vareSum };
}

/**
 * «Sum i dag» = alle timer-rader (arbeid + reise) som ikke er erstattet.
 * Total for dagen — toppteksten og «Send dagen (X t)». Normsammenligningen
 * bruker `sumlinjeMotNorm`, ikke denne.
 */
export function sumIDag(timer: readonly KortTimerRad[]): number {
  return timer.filter(gjelder).reduce((acc, r) => acc + timerFraMinutter(r), 0);
}

/** Σ maskin- eller reisetimer for hele dagen (bunnlinja). */
export function dagSummer(
  timer: readonly KortTimerRad[],
  maskin: readonly KortMaskinRad[],
): { maskin: number; reise: number } {
  const s = beregnKortSummer(timer, maskin, []);
  return { maskin: s.maskin, reise: s.reise };
}

export type KortByggeplass =
  | { type: "ingen" }
  | { type: "en"; id: string }
  | { type: "flere"; antall: number };

/**
 * Prosjektsjekk for arv: med `arv` satt teller sedelens byggeplass bare for
 * rader uten egen når den hører til kortets prosjekt (samme regel som webens
 * `radByggeplassLinje`). Ukjent byggeplass teller ikke. Uten `arv`: dagens
 * oppførsel (arv uten sjekk).
 */
export interface KortByggeplassArv {
  projectId: string;
  byggeplassProsjekt: (byggeplassId: string) => string | null | undefined;
}

/**
 * Distinkt byggeplass over kortets timer- og maskinrader. Rad uten egen
 * byggeplass arver sedelens (`null` = dagens byggeplass). Erstattede rader
 * teller ikke.
 */
export function utledKortByggeplass(
  rader: readonly { byggeplassId: string | null; attestertStatus: string | null }[],
  sedelByggeplassId: string | null,
  arv?: KortByggeplassArv,
): KortByggeplass {
  const arvGjelder =
    sedelByggeplassId != null &&
    (!arv || arv.byggeplassProsjekt(sedelByggeplassId) === arv.projectId);
  const ider = new Set<string>();
  for (const r of rader) {
    if (!gjelder(r)) continue;
    const id = r.byggeplassId ?? (arvGjelder ? sedelByggeplassId : null);
    if (id) ider.add(id);
  }
  if (ider.size === 0) return { type: "ingen" };
  if (ider.size === 1) return { type: "en", id: [...ider][0]! };
  return { type: "flere", antall: ider.size };
}

/** Kortets merke: én returnert rad → «Returnert»; alle attestert → «Attestert». */
export function kortStatus(
  rader: readonly { attestertStatus: string | null }[],
): "returnert" | "attestert" | null {
  const aktuelle = rader.filter(gjelder);
  if (aktuelle.some((r) => r.attestertStatus === "returnert")) return "returnert";
  if (
    aktuelle.length > 0 &&
    aktuelle.every((r) => r.attestertStatus === "attestert")
  ) {
    return "attestert";
  }
  return null;
}

/**
 * Plan § 8.22 L2 «ikke ferdig» (Kenneth 2026-11-21) + R33-B (Kenneth 2026-12-03, «første
 * beskrivelse er førende»): «Hva gjorde du?» kreves én gang pr. KOMBINASJON på dagen —
 * prosjekt + effektiv byggeplass + underprosjekt (`kortIdNokkel`). Første arbeidsrad med tekst
 * (etter `fraTid`) er førende; et nytt kort i samme kombinasjon arver og er frivillig. Overtid som
 * deler arbeidet i flere rader trenger ikke ny tekst. Reise, erstattede rader og fravær (uten
 * prosjekt) teller ikke. En jobb uten arbeidsrader mangler ingenting.
 */
export type BeskrivelseRad = {
  id: string;
  kortId?: string | null;
  projectId: string | null;
  erReise?: boolean | null;
  attestertStatus: string | null;
  beskrivelse: string | null;
  /** Radens egen byggeplass (`null` = sedelens, M1). Kombinasjonen leses bare når feltet er med. */
  byggeplassId?: string | null;
  /** Underprosjekt. */
  externalCostObjectId?: string | null;
  /** `HH:MM` — avgjør hvilken tekst som er førende. */
  fraTid?: string | null;
};

/** Sedelens byggeplass, for effektiv byggeplass (M1). */
export type BeskrivelseSedelByggeplass = { id: string; projectId: string } | null | undefined;

const erArbeid = (r: Omit<BeskrivelseRad, "id" | "kortId">) =>
  gjelder(r) && r.erReise !== true && r.projectId != null;

/** Raden er en arbeidsrad som gir jobben «Hva gjorde du?» — samme filter som sperren bruker. */
export function radGirJobbBeskrivelse(r: Omit<BeskrivelseRad, "id" | "kortId">): boolean {
  return erArbeid(r) && (r.beskrivelse ?? "").trim() !== "";
}

/**
 * R33-B: radens beskrivelses-kombinasjon (`kortIdNokkel`, effektiv byggeplass). `null` for en rad
 * uten prosjekt (fravær). Samme nøkkel som kortet, så rader i samme kort har samme kombinasjon.
 */
export function beskrivelseKombinasjon(
  r: { projectId: string | null; byggeplassId?: string | null; externalCostObjectId?: string | null },
  sedelByggeplass?: BeskrivelseSedelByggeplass,
): string | null {
  if (r.projectId == null) return null;
  return kortIdNokkel({
    projectId: r.projectId,
    byggeplassId: effektivKortByggeplass(r.projectId, r.byggeplassId ?? null, sedelByggeplass),
    ecoId: r.externalCostObjectId ?? null,
  });
}

const fraTidSort = (a: { fraTid?: string | null }, b: { fraTid?: string | null }) =>
  a.fraTid && b.fraTid ? a.fraTid.localeCompare(b.fraTid) : a.fraTid ? -1 : b.fraTid ? 1 : 0;

/**
 * R33-B: kombinasjonens førende tekst — teksten på tidligste arbeidsrad (`fraTid`; rad uten
 * klokkeslett sist, ellers radenes rekkefølge) med tekst. `null` når kombinasjonen ikke har tekst.
 * Reise, erstattede rader og fravær teller ikke.
 */
export function forendeBeskrivelse(
  rader: readonly BeskrivelseRad[],
  kombinasjon: string | null,
  sedelByggeplass?: BeskrivelseSedelByggeplass,
): string | null {
  if (kombinasjon == null) return null;
  const forste = rader
    .filter((r) => radGirJobbBeskrivelse(r) && beskrivelseKombinasjon(r, sedelByggeplass) === kombinasjon)
    .sort(fraTidSort)[0];
  return forste ? (forste.beskrivelse ?? "").trim() : null;
}

const erReiseRad = (r: Omit<BeskrivelseRad, "id" | "kortId">) =>
  gjelder(r) && r.erReise === true && r.projectId != null;

/**
 * O14 pkt 4 (R5, vedtak Reisevinduet): et kort med bare reise er også en jobb — det mangler
 * beskrivelse til en av reisene har tekst. Et kort med arbeid er uendret (reisens tekst teller ikke).
 * Ser bare på kortets egne rader; arv fra kombinasjonen gjøres av `jobberSomManglerBeskrivelse`.
 */
export function jobbManglerBeskrivelse(
  rader: readonly Omit<BeskrivelseRad, "id" | "kortId">[],
): boolean {
  const arbeid = rader.filter(erArbeid);
  if (arbeid.length > 0) return !arbeid.some(radGirJobbBeskrivelse);
  const reiser = rader.filter(erReiseRad);
  return reiser.length > 0 && !reiser.some((r) => (r.beskrivelse ?? "").trim() !== "");
}

/**
 * Runde 45 (Kenneth 2026-12-06 «dersom vi har begrensede valg på et timekort, da må vi forklare hva
 * som mangler»): raden «Hva gjorde du?» skrives på når kortet ikke har arbeid — kortets første
 * reise (`fraTid`), samme regel som `jobbManglerBeskrivelse` (O14 pkt 4). `null` når kortet har
 * arbeid (kortets eget felt) eller ingen reise.
 */
export function reiseSomBaererBeskrivelse<T extends Omit<BeskrivelseRad, "kortId">>(
  rader: readonly T[],
): T | null {
  if (rader.some(erArbeid)) return null;
  return [...rader.filter(erReiseRad)].sort(fraTidSort)[0] ?? null;
}

/**
 * Sedelens jobber som mangler beskrivelse, i radenes rekkefølge. Jobben er kort-id-en; en rad
 * uten kort-id (eldre data) er sin egen jobb med nøkkelen `rad:<id>`. Delt mellom kortets merke,
 * klientens sperre i «Send dagen» og serverens sperre i `send`.
 *
 * R33-B: et kort med arbeid mangler ikke når en arbeidsrad i et annet kort i samme kombinasjon
 * har tekst (arver den førende). Et kort med bare reise er uendret (O14 pkt 4).
 */
export function jobberSomManglerBeskrivelse(
  rader: readonly BeskrivelseRad[],
  sedelByggeplass?: BeskrivelseSedelByggeplass,
): string[] {
  const jobber = new Map<string, BeskrivelseRad[]>();
  for (const r of rader) {
    const nokkel = r.kortId ?? `rad:${r.id}`;
    const liste = jobber.get(nokkel);
    if (liste) liste.push(r);
    else jobber.set(nokkel, [r]);
  }
  const medTekst = new Set(
    rader.filter(radGirJobbBeskrivelse).map((r) => beskrivelseKombinasjon(r, sedelByggeplass)),
  );
  const arver = (liste: BeskrivelseRad[]) =>
    liste.some((r) => erArbeid(r) && medTekst.has(beskrivelseKombinasjon(r, sedelByggeplass)));
  return [...jobber]
    .filter(([, liste]) => jobbManglerBeskrivelse(liste) && !arver(liste))
    .map(([nokkel]) => nokkel);
}

/**
 * Dagskort-modus (Kenneth 2026-12-06 «Web og server krever ikke beskrivelse i dagskort-modus, mens
 * telefonen gjør det. -> krev beskrivelse»): telefonens regel (mobil-timeforing-plan § 3.3) for hele
 * dagen. Én tekst pr. kombinasjon (prosjekt + effektiv byggeplass + underprosjekt) holder — de andre
 * radene arver. Gir én rad pr. kombinasjon uten tekst: den tidligste arbeidsraden (`fraTid`), som
 * sperren åpner. Reise, erstattede rader og fravær (uten prosjekt) krever aldri tekst.
 * Prosjektkort-modus bruker `jobberSomManglerBeskrivelse` (pr. kort, også reise alene).
 */
export function dagskortRaderSomManglerBeskrivelse<T extends BeskrivelseRad>(
  rader: readonly T[],
  sedelByggeplass?: BeskrivelseSedelByggeplass,
): T[] {
  const medTekst = new Set(
    rader.filter(radGirJobbBeskrivelse).map((r) => beskrivelseKombinasjon(r, sedelByggeplass)),
  );
  const forste = new Map<string, T>();
  for (const r of [...rader].filter(erArbeid).sort(fraTidSort)) {
    const k = beskrivelseKombinasjon(r, sedelByggeplass);
    if (k == null || medTekst.has(k) || forste.has(k)) continue;
    forste.set(k, r);
  }
  return [...forste.values()];
}

/**
 * Trafikklys for dagsummen relativt til dagsnorm — samme regel som dagskortets
 * topp-sum (rund kun for farge, nærmeste 15 min).
 */
export function trafikklysSone(
  registrert: number,
  norm: number | null,
): "grå" | "grønn" | "gul" | "blå" {
  if (norm === null) return "grå";
  const rundet = Math.round(registrert * 4) / 4;
  if (Math.abs(rundet - norm) < 0.001) return "grønn";
  return rundet > norm ? "gul" : "blå";
}

/**
 * Sumlinja «Sum i dag X t av Y t» + trafikklys (Kenneth 2026-11-14, låst):
 * reise er ikke overtid og teller ikke mot normen — samme regel som
 * `foreslaOvertidSplitt`. Registrert-tallet er derfor arbeid uten reise
 * (eksplisitt `erReise`-flagg, frosset fra `erReiseLonnsart`) og uten
 * erstattede rader. Reisen vises fortsatt separat (« · reise X t»).
 * Delt web/mobil — ingen lokal logikk på flatene.
 */
export function sumlinjeMotNorm(
  timer: readonly KortTimerRad[],
  norm: number | null,
): { registrert: number; sone: ReturnType<typeof trafikklysSone> } {
  const registrert = timer
    .filter((r) => gjelder(r) && !r.erReise)
    .reduce((acc, r) => acc + timerFraMinutter(r), 0);
  return { registrert, sone: trafikklysSone(registrert, norm) };
}

/**
 * Bunnlinja på dagen «Arbeid X t av N t · maskin Y t · reise Z t · sum i dag T t»
 * (Kenneth 2026-11-21, plan § 8.21 + § 8.22 — snur 2026-11-14): reisetid er lønnet
 * arbeid og legges til totalen; maskintimer vises, men legges ikke til.
 * Trafikklyset regnes fortsatt mot normen uten reise (`sumlinjeMotNorm`):
 * reise er ikke overtid, jf. `foreslaOvertidSplitt`. Erstattede rader teller
 * ikke.
 */
export function sumlinjeDag(
  timer: readonly KortTimerRad[],
  maskin: readonly KortMaskinRad[],
  norm: number | null,
): {
  arbeid: number;
  maskin: number;
  reise: number;
  totalt: number;
  sone: ReturnType<typeof trafikklysSone>;
} {
  const s = beregnKortSummer(timer, maskin, []);
  const { sone } = sumlinjeMotNorm(timer, norm);
  return {
    arbeid: s.arbeid,
    maskin: s.maskin,
    reise: s.reise,
    totalt: s.arbeid + s.reise,
    sone,
  };
}

/* ------------------------------------------------------------------ */
/*  L3 (2026-11-06): vareforbruk fra kortet — delt web/mobil.          */
/* ------------------------------------------------------------------ */

/** «+ Vareforbruk» vises kun i et redigerbart kort der Varelager er på for prosjektet. */
export function visVareforbrukKnapp(args: {
  prosjektIderMedVarelager: readonly string[] | null | undefined;
  projectId: string;
  erRedigerbar: boolean;
}): boolean {
  return (
    args.erRedigerbar &&
    (args.prosjektIderMedVarelager ?? []).includes(args.projectId)
  );
}

/**
 * Sedel-koblingen for en ny varelinje. API-et (`vareforbruk.opprett`) avviser
 * en `dagsseddelId` uten timerrad for samme prosjekt — et kort med bare maskin
 * eller tillegg fører derfor linjen uten kobling (som på prosjektsiden).
 */
export function kortDagsseddelId(
  sedelId: string,
  timer: readonly { projectId: string }[],
  projectId: string,
): string | undefined {
  return timer.some((r) => r.projectId === projectId) ? sedelId : undefined;
}

export type KortVareforbrukInput = {
  id?: string;
  projectId: string;
  dato: string;
  vareId: string;
  antall: number;
  byggeplassId: string | null;
  /** ORDRE 36b: kortets underprosjekt — sendes kun når kortet har ett. */
  externalCostObjectId?: string;
  dagsseddelId?: string;
  /** Radform (2026-11-12): timerraden varen er ført fra — kun sammen med `dagsseddelId`. */
  sheetTimerId?: string;
};

/**
 * w1 (plan web-timeføring § 6 (g), WM11): timeradene en vare ført på PC kan kobles til —
 * jobbens arbeidsrader (samme prosjekt, ikke reise, mer enn 0 timer, ikke erstattet), sortert
 * på fra-tid. Samme utvalg som maskinvinduets timerad (d2c-1). Den første er forvalgt, så
 * varen står på jobbens ordinære linje i attesteringen uten ekstra trykk (føring 3);
 * mobilen kobler til linja «+ Vare» trykkes fra (`ProsjektkortDagsoversikt`).
 */
export function vareTimerader<T extends { id: string; projectId: string; fraTid?: string | null; timer: Tall; erReise?: boolean | null; attestertStatus?: string | null }>(
  timer: readonly T[],
  projectId: string,
): T[] {
  return timer
    .filter((r) => r.projectId === projectId && r.attestertStatus !== "erstattet" && !r.erReise && Number(r.timer) > 0)
    .sort((a, b) => (a.fraTid ?? "").localeCompare(b.fraTid ?? ""));
}

/** Opprett-input fra kortet. Prosjektet (og underprosjektet, 36b) er alltid kortets — kan ikke velges. */
export function kortVareforbrukInput(args: {
  kortProsjektId: string;
  dato: string;
  vareId: string;
  antall: number;
  byggeplassId: string | null;
  externalCostObjectId?: string | null;
  dagsseddelId?: string;
  sheetTimerId?: string | null;
  id?: string;
}): KortVareforbrukInput {
  return {
    ...(args.id ? { id: args.id } : {}),
    projectId: args.kortProsjektId,
    dato: args.dato,
    vareId: args.vareId,
    antall: args.antall,
    byggeplassId: args.byggeplassId,
    ...(args.externalCostObjectId ? { externalCostObjectId: args.externalCostObjectId } : {}),
    ...(args.dagsseddelId ? { dagsseddelId: args.dagsseddelId } : {}),
    ...(args.dagsseddelId && args.sheetTimerId ? { sheetTimerId: args.sheetTimerId } : {}),
  };
}

/**
 * Server-linjer + lokale (ikke synket) i én liste. En lokal linje som alt er
 * synket har samme id som server-raden (klient-id) → telles én gang.
 */
export function slaaSammenVarelinjer<T extends { id: string }>(
  server: readonly T[],
  lokale: readonly T[],
): T[] {
  const kjente = new Set(server.map((v) => v.id));
  return [...server, ...lokale.filter((v) => !kjente.has(v.id))];
}

// ---------------------------------------------------------------------------
// Kortnøkkel — delt kilde (prosjektkort-kortid-spec § 2.3: flyttet fra
// apps/mobile/src/lib/prosjektkortMobil.ts, som re-eksporterer; web trenger den i § 5).
// Samme strengform som `kortIdNokkel` i ./kortId (K2–K4).
// ---------------------------------------------------------------------------

/** Kortets nøkkel: prosjekt + effektiv byggeplass + underprosjekt. `null` skrives «ingen». */
export type KortValg = {
  /** `null` bare for fraværskortet (spec § 11.2, K8). */
  projectId: string | null;
  byggeplassId: string | null;
  ecoId: string | null;
};
export type KortNokkel = string;

const KORT_INGEN = "ingen";

export function kortNokkel(k: KortValg): KortNokkel {
  return `${k.projectId ?? KORT_INGEN}|${k.byggeplassId ?? KORT_INGEN}|${k.ecoId ?? KORT_INGEN}`;
}

export function fraKortNokkel(nokkel: KortNokkel): KortValg {
  const [pid, bp, up] = nokkel.split("|");
  return {
    // Bare «ingen» er fraværskortet; tom streng (eldre sedel) forblir «Ukjent prosjekt».
    projectId: pid === KORT_INGEN ? null : (pid ?? ""),
    byggeplassId: !bp || bp === KORT_INGEN ? null : bp,
    ecoId: !up || up === KORT_INGEN ? null : up,
  };
}

/**
 * Radens prosjekt (spec § 11.2, FM4). `utenProsjekt` → `null` (fraværskortet);
 * ellers radens eget prosjekt, så sedelens. ENESTE sted sedelens prosjekt arves for en timerrad —
 * glue-vakt i mobil (`radProsjektId-vakt.test.ts`).
 *
 * Tom streng (eldre sedel uten prosjekt) beholdes som `""` — «Ukjent prosjekt»
 * som i dag. Ble den `null`, fikk en slik rad fraværskortets nøkkel
 * (`ingen|…`) og ble slått sammen med det.
 */
export function radProsjektId(
  rad: { projectId?: string | null; utenProsjekt?: boolean | null },
  sedel: { projectId?: string | null },
): string | null {
  if (rad.utenProsjekt) return null;
  return rad.projectId ?? sedel.projectId ?? null;
}

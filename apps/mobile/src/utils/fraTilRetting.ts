/**
 * F1 Bekreft dag (vedtak-timer-web.md § Fra og Til i Bekreft dag pkt 1, grunnregel 2 og 5):
 * arbeideren bestemmer alltid selv Fra og Til; appen foreslår bare.
 *
 * - Når Fra settes, foreslås Til med webens kode (`tilFraAntall`, som
 *   `tilFraTimer` i `apps/web/src/lib/jobbSkjema.ts`): Fra + dagsnorm + pausen
 *   når den faller i tiden. Forbi midnatt stopper den ved 23:59 som web. Hver
 *   ny Fra foreslår på nytt; Til kan rettes fritt.
 * - Står Til ≤ Fra etter arbeiderens egen retting, er det en melding under
 *   feltet og en sperre på [Bekreft] — feltet og resten av redigeringen står.
 *
 * REN: ingen React Native-avhengighet.
 */
import { hhmmTilMin, pauseVinduFra, tilFraAntall } from "@sitedoc/shared";
import type { DagsforslagDag, DagsforslagRetting, DagsforslagRettingDato } from "./dagsforslag";

/**
 * Til-forslaget når arbeideren setter Fra. null = ingen dagsnorm å regne med
 * (Til står som den er).
 */
export function foreslaaTilFraNorm(a: {
  fra: string;
  dagsnorm: number | null | undefined;
  pauseMin: number;
  pauseEtterTimer: number;
}): string | null {
  if (!a.dagsnorm || a.dagsnorm <= 0) return null;
  return tilFraAntall(a.fra, a.dagsnorm, pauseVinduFra(a.fra, a.pauseEtterTimer), Math.max(0, a.pauseMin));
}

/** Til ≤ Fra (samme dato). */
export function fraTilUgyldig(fra: string, til: string): boolean {
  return hhmmTilMin(til) <= hhmmTilMin(fra);
}

const hhmm = (iso: string) => {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

/**
 * Arbeidets Fra/Til slik datokortet viser dem: fra radene; uten arbeidsrader
 * fra arbeidsvinduet mellom reisene, ellers segmentet.
 *
 * Funn 3 (Kenneth 2026-12-07, «Til kl. 07:00» mens linja viste 07:00–15:00): en reise i
 * kjeden (`kjedeNokkel`, f.eks. manuell reise under terskel med `erReise: false`) er ikke
 * arbeidet — den står bakerst i `rader` og ga «Til» = reisens slutt. Fra er tidligste
 * arbeidsstart, Til seneste arbeidsslutt.
 */
export function arbeidFraTil(dag: Pick<DagsforslagDag, "rader" | "segmentStartIso" | "segmentSluttIso">): {
  fra: string;
  til: string;
} {
  const vanlige = dag.rader.filter((r) => !r.overforing);
  const arbeid = vanlige.filter((r) => !r.erReise && r.kjedeNokkel == null);
  const ut = vanlige.find((r) => r.erReise && r.reiseRetning === "ut");
  const retur = vanlige.find((r) => r.erReise && r.reiseRetning === "retur");
  const fraTider = arbeid.flatMap((r) => (r.fraTid ? [r.fraTid] : []));
  const tilTider = arbeid.flatMap((r) => (r.tilTid ? [r.tilTid] : []));
  const tidligst = fraTider.length ? fraTider.reduce((a, b) => (hhmmTilMin(b) < hhmmTilMin(a) ? b : a)) : null;
  const senest = tilTider.length ? tilTider.reduce((a, b) => (hhmmTilMin(b) > hhmmTilMin(a) ? b : a)) : null;
  return {
    fra: tidligst ?? ut?.tilTid ?? hhmm(dag.segmentStartIso),
    til: senest ?? retur?.fraTid ?? hhmm(dag.segmentSluttIso),
  };
}

/**
 * Toppens start i Bekreft dag (ORDRE 2026-12-08 pkt 3a): tidligste Fra blant radene som lagres på
 * datoen — også reise og overføring. Uten rader med tid: segmentets start. Før sto segmentet alene,
 * og en fjernet GPS-reise (`fjernReise`) ble stående i toppen: arbeid fra 07:00 minus reisens
 * 205 min ga «03:35–15:00».
 */
export function toppStartIso(dag: Pick<DagsforslagDag, "dato" | "rader" | "segmentStartIso">): string {
  const fra = dag.rader.flatMap((r) => (r.fraTid ? [hhmmTilMin(r.fraTid)] : []));
  if (fra.length === 0) return dag.segmentStartIso;
  return new Date(new Date(`${dag.dato}T00:00:00`).getTime() + Math.min(...fra) * 60_000).toISOString();
}

/** Arbeideren har selv rettet Fra eller Til på datoen. */
export function harFraTilRetting(retting: DagsforslagRetting | undefined, dato: string): boolean {
  const r = retting?.perDato?.[dato];
  return !!(r?.arbeidFra || r?.arbeidTil);
}

/** Datoer der arbeiderens egen retting gir Til ≤ Fra (fjernet arbeid teller ikke). */
export function datoerMedUgyldigFraTil(
  datoer: DagsforslagDag[],
  retting: DagsforslagRetting | undefined,
): string[] {
  return datoer
    .filter((d) => !d.blokkert && !retting?.perDato?.[d.dato]?.fjernArbeid && harFraTilRetting(retting, d.dato))
    .filter((d) => {
      const { fra, til } = arbeidFraTil(d);
      return fraTilUgyldig(fra, til);
    })
    .map((d) => d.dato);
}

type PerDato = DagsforslagRetting["perDato"];

/**
 * F1 pkt 5 (grunnregel 2): ±15/±60 på sluttiden flytter slutten — arbeiderens
 * rettinger (pause, lønnsart, overtid, fjerninger, Fra) står. Bare en rettet
 * Til hørte til forrige slutt og faller bort.
 */
export function utenArbeidTil(perDato: PerDato): PerDato {
  if (!perDato) return perDato;
  return Object.fromEntries(
    Object.entries(perDato).map(([dato, r]) => {
      const { arbeidTil: _til, ...rest } = r;
      return [dato, rest];
    }),
  );
}

/** F1 pkt 5: datobytte i manuell modus — rettingene følger med til ny dato (web beholder). */
/**
 * Arbeiderens retting av datoen slås inn i den lagrede (`rettDato` i Bekreft dag). Skriver arbeideren
 * Fra eller Til selv, er kanten ikke lenger lagt mot en reise — flagget (`arbeidFraMotReise`) tas bort,
 * så firmaets tidsrunding gjelder igjen (Reise under terskel, simulator steg 1 RETUR 2, 2026-12-08).
 */
export function rettDatoEndring(
  gammel: DagsforslagRettingDato | undefined,
  endring: DagsforslagRettingDato,
): DagsforslagRettingDato {
  const ny: DagsforslagRettingDato = { ...gammel, ...endring };
  if ("arbeidFra" in endring && !("arbeidFraMotReise" in endring)) delete ny.arbeidFraMotReise;
  if ("arbeidTil" in endring && !("arbeidTilMotReise" in endring)) delete ny.arbeidTilMotReise;
  return ny;
}

export function flyttPerDato(perDato: PerDato, fraDato: string, tilDato: string): PerDato {
  const r = perDato?.[fraDato];
  if (!r || fraDato === tilDato) return perDato;
  return { [tilDato]: r };
}

/** F1 pkt 4: pausefeltet som web (`min={0}`, heltall, ingen øvre grense). null = ikke et tall. */
export function lesPauseMin(tekst: string): number | null {
  if (!/^\d+$/.test(tekst.trim())) return null;
  return Number(tekst.trim());
}

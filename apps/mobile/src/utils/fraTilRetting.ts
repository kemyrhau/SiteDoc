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
import type { DagsforslagDag, DagsforslagRetting } from "./dagsforslag";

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

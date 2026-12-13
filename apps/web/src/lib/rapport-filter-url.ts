/**
 * Rapportsidens filter i adressen (Kenneth 2026-12-13: «alt ble bra, men lenkene åpner ikke. kan du sjekke
 * hvorfor» · «Ja, bestill»). Siden åpner med periode og filter fra lenken, og adressen følger det som vises.
 *
 * Parametere (alle valgfrie): `fra`/`til` (`YYYY-MM-DD`), `uattesterte=1`, `prosjekt`, `ansatt`.
 * Bare verdier som avviker fra standard skrives, så siden uten parametere er som før.
 * Prosjekt/ansatt valideres mot firmaets lister i siden; firma-grensen sjekkes i server-laget.
 */

export interface RapportFilter {
  fra: string;
  til: string;
  uattesterte: boolean;
  /** "" = alle prosjekter. */
  prosjekt: string;
  /** "" = alle ansatte. */
  ansatt: string;
}

export const RAPPORT_FILTER_PARAM = {
  fra: "fra",
  til: "til",
  uattesterte: "uattesterte",
  prosjekt: "prosjekt",
  ansatt: "ansatt",
} as const;

/** Lengste id vi tar inn fra adressen (uuid/cuid er godt under). */
const MAKS_ID = 64;

/** Ekte kalenderdato på formen `YYYY-MM-DD` (2026-02-30 er ugyldig). */
export function erIsoDato(s: string | null | undefined): s is string {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function lesId(v: string | null): string {
  if (!v) return "";
  return /^[A-Za-z0-9_-]+$/.test(v) && v.length <= MAKS_ID ? v : "";
}

type Params = { get(navn: string): string | null };

export function lesRapportFilter(params: Params | null | undefined, standard: { fra: string; til: string }): RapportFilter {
  const fra = params?.get(RAPPORT_FILTER_PARAM.fra) ?? null;
  const til = params?.get(RAPPORT_FILTER_PARAM.til) ?? null;
  // Perioden tas bare inn som et gyldig par (til ≥ fra); ellers standardperioden.
  const periodeOk = erIsoDato(fra) && erIsoDato(til) && fra <= til;
  return {
    fra: periodeOk ? fra : standard.fra,
    til: periodeOk ? til : standard.til,
    uattesterte: params?.get(RAPPORT_FILTER_PARAM.uattesterte) === "1",
    prosjekt: lesId(params?.get(RAPPORT_FILTER_PARAM.prosjekt) ?? null),
    ansatt: lesId(params?.get(RAPPORT_FILTER_PARAM.ansatt) ?? null),
  };
}

/** Query-streng uten «?»; tom når alt er standard. */
export function skrivRapportFilter(f: RapportFilter, standard: { fra: string; til: string }): string {
  const p = new URLSearchParams();
  if (f.fra !== standard.fra || f.til !== standard.til) {
    p.set(RAPPORT_FILTER_PARAM.fra, f.fra);
    p.set(RAPPORT_FILTER_PARAM.til, f.til);
  }
  if (f.uattesterte) p.set(RAPPORT_FILTER_PARAM.uattesterte, "1");
  if (f.prosjekt) p.set(RAPPORT_FILTER_PARAM.prosjekt, f.prosjekt);
  if (f.ansatt) p.set(RAPPORT_FILTER_PARAM.ansatt, f.ansatt);
  return p.toString();
}

/** Valgt id som ikke finnes i lista (når lista er hentet) → "" (alle). */
export function gyldigValg(id: string, liste: ReadonlyArray<{ id: string }> | undefined): string {
  if (!id || !liste) return id;
  return liste.some((x) => x.id === id) ? id : "";
}

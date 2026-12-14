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

/* ---- Lenke som åpner eksportvinduet direkte (Kenneth 2026-12-14) ----
 * «Lenken åpner vinduet direkte»: `?eksport=<mal>&oppsett=<oppsett>` åpner redigeringsvinduet for en
 * innebygd mal forhåndsutfylt, som «Rediger» i Eksporter-menyen. Ingenting lagres. Parameterne står i
 * adressen mens vinduet er åpent og fjernes når det lukkes.
 */

export const EKSPORT_LENKE_PARAM = { eksport: "eksport", oppsett: "oppsett" } as const;

/** Verdiene er de innebygde malenes id uten «innebygd:». */
export const EKSPORT_LENKE_MALER = ["faktura", "lonn", "full"] as const;
export type EksportLenkeMal = (typeof EKSPORT_LENKE_MALER)[number];

export interface EksportLenke<O extends string = string> {
  mal: EksportLenkeMal;
  /** null = malens eget oppsett. */
  oppsett: O | null;
}

/**
 * Ukjent mal eller ukjent oppsett → null (vinduet åpnes ikke, ingen feil). `kjenteOppsett` er alle
 * oppsett som finnes (`FAKTURA_OPPSETT`), også de som ikke er bygget i denne versjonen.
 */
export function lesEksportLenke<O extends string>(
  params: Params | null | undefined,
  kjenteOppsett: readonly O[],
): EksportLenke<O> | null {
  const mal = params?.get(EKSPORT_LENKE_PARAM.eksport) ?? null;
  if (!mal || !(EKSPORT_LENKE_MALER as readonly string[]).includes(mal)) return null;
  const oppsett = params?.get(EKSPORT_LENKE_PARAM.oppsett) ?? null;
  if (oppsett === null) return { mal: mal as EksportLenkeMal, oppsett: null };
  if (!(kjenteOppsett as readonly string[]).includes(oppsett)) return null;
  return { mal: mal as EksportLenkeMal, oppsett: oppsett as O };
}

/** Filterets query-streng med lenkens parametere lagt til (bare mens vinduet er åpent). */
export function skrivEksportLenke(filterQs: string, lenke: EksportLenke | null): string {
  if (!lenke) return filterQs;
  const p = new URLSearchParams(filterQs);
  p.set(EKSPORT_LENKE_PARAM.eksport, lenke.mal);
  if (lenke.oppsett) p.set(EKSPORT_LENKE_PARAM.oppsett, lenke.oppsett);
  return p.toString();
}

/** Oppsettet vinduet åpnes med: lenkens, når det er bygget i denne versjonen; ellers malens eget. */
export function lenkeOppsett<O extends string>(lenke: EksportLenke<O>, malensOppsett: O, bygget: readonly O[]): O {
  return lenke.oppsett !== null && bygget.includes(lenke.oppsett) ? lenke.oppsett : malensOppsett;
}

/**
 * `?oppsett=<…>` uten `eksport` (Kenneth 2026-12-14): tabellen på rapportsiden vises i oppsettet, uten at
 * vinduet åpnes og uten lagring. Med `eksport` gjelder eksportlenken (null her). Oppsett som ikke er bygget
 * i denne versjonen, eller ukjent verdi → null (dagens visning).
 */
export function lesVisningsOppsett<O extends string>(params: Params | null | undefined, bygget: readonly O[]): O | null {
  if (params?.get(EKSPORT_LENKE_PARAM.eksport) != null) return null;
  const oppsett = params?.get(EKSPORT_LENKE_PARAM.oppsett) ?? null;
  return oppsett !== null && (bygget as readonly string[]).includes(oppsett) ? (oppsett as O) : null;
}

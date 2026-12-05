import { vedleggIder } from "@sitedoc/shared";

/**
 * Vedlegg-basis for «slett bilde» (Kontrollør-RETUR 2 2026-12-05): id-ene telefonen KJENTE pr. felt
 * (også i tabellceller). Serveren sletter bare `baseVedlegg ∖ etter` (api.md § Sletting av bilde).
 *
 * Basisen lagres i SQLite sammen med kladden (`basis_vedlegg`). Ved init med en usynket kladd må den
 * lagrede basisen brukes — ALDRI serverens nåværende vedlegg: et bilde en annen la til mens
 * telefonen var offline, står på serveren men ikke i kladden, og ville da blitt slettet.
 */
export type VedleggBasis = Record<string, string[]>;

/** Id-ene pr. felt i en feltdata-map (`{ [feltId]: { vedlegg, verdi … } }`). */
export function vedleggBasisFra(felt: Record<string, unknown>): VedleggBasis {
  return Object.fromEntries(Object.entries(felt).map(([id, f]) => [id, vedleggIder(f)]));
}

/**
 * Basisen ved init.
 *  - Usynket kladd brukes: den lagrede basisen; felt den mangler (og kladder fra før kolonnen fantes)
 *    får id-ene i kladden selv — da sletter serveren ingenting den ikke fikk se.
 *  - Ellers: serverens vedlegg (det telefonen nå er synket mot).
 */
export function velgVedleggBasis(args: {
  server: Record<string, unknown>;
  kladd: Record<string, unknown> | null;
  lagret: VedleggBasis | null;
}): VedleggBasis {
  const { server, kladd, lagret } = args;
  if (!kladd) return vedleggBasisFra(server);
  return { ...vedleggBasisFra(kladd), ...(lagret ?? {}) };
}

/** `baseVedlegg` for de sendte feltene. */
export function baseVedleggFor(sendteIder: readonly string[], basis: VedleggBasis): VedleggBasis {
  return Object.fromEntries(sendteIder.map((id) => [id, basis[id] ?? []]));
}

/** Les lagret basis (JSON-kolonnen); ugyldig/tom → null. */
export function lesVedleggBasis(json: string | null | undefined): VedleggBasis | null {
  if (!json) return null;
  try {
    const v = JSON.parse(json) as unknown;
    if (!v || typeof v !== "object" || Array.isArray(v)) return null;
    const ut: VedleggBasis = {};
    for (const [id, ider] of Object.entries(v as Record<string, unknown>)) {
      if (Array.isArray(ider)) ut[id] = ider.filter((x): x is string => typeof x === "string");
    }
    return ut;
  } catch {
    return null;
  }
}

import { vedleggIder, vedleggUrler } from "@sitedoc/shared";

/**
 * Vedlegg-basis for «slett bilde» og «rydd pil-kopi» (Kontrollør-RETUR 2 + orkestrator-ordre
 * 2026-12-05): id-ene telefonen KJENTE pr. felt (også i tabellceller) og url-en den kjente pr.
 * vedlegg. Serveren sletter bare `baseVedlegg ∖ etter`, og rydder forrige utflatede kopi bare når
 * url-en står i `baseVedleggUrl` (api.md § Sletting av bilde).
 *
 * Basisen lagres i SQLite sammen med kladden (`basis_vedlegg`). Ved init med en usynket kladd må den
 * lagrede basisen brukes — ALDRI serverens nåværende vedlegg: et bilde en annen la til (eller
 * annoterte) mens telefonen var offline, står på serveren men ikke i kladden, og ville da blitt
 * slettet/ryddet.
 */
export type VedleggBasis = Record<string, string[]>;
export interface KladdBasis {
  /** Vedlegg-id-er pr. felt. */
  ider: VedleggBasis;
  /** Url pr. vedlegg-id. */
  urler: Record<string, string>;
}

/** Id-ene pr. felt i en feltdata-map (`{ [feltId]: { vedlegg, verdi … } }`). */
export function vedleggBasisFra(felt: Record<string, unknown>): VedleggBasis {
  return Object.fromEntries(Object.entries(felt).map(([id, f]) => [id, vedleggIder(f)]));
}

/**
 * Basisen ved init.
 *  - Usynket kladd brukes: den lagrede basisen; felt og vedlegg den mangler (og kladder fra før
 *    kolonnen/url-ene fantes) får kladdens egne id-er og url-er — da sletter eller rydder serveren
 *    ingenting den ikke fikk se (kladdens url er den som sendes, så den ryddes aldri).
 *  - Ellers: serverens vedlegg (det telefonen nå er synket mot).
 */
export function velgVedleggBasis(args: {
  server: Record<string, unknown>;
  kladd: Record<string, unknown> | null;
  lagret: KladdBasis | null;
}): KladdBasis {
  const { server, kladd, lagret } = args;
  if (!kladd) return { ider: vedleggBasisFra(server), urler: vedleggUrler(server) };
  return {
    ider: { ...vedleggBasisFra(kladd), ...(lagret?.ider ?? {}) },
    urler: { ...vedleggUrler(kladd), ...(lagret?.urler ?? {}) },
  };
}

/**
 * Køen har lastet opp vedlegget og lagt det på serveren (`settVedleggUrl`): telefonen kjenner det nå
 * i feltet som bærer det (tabellfeltet for et radbilde). Slettes bildet før feltet ble sendt, oppgir
 * `baseVedlegg` id-en, så serveren sletter det — også kopien `settVedleggUrl` la på toppnivå under
 * barnefeltet (runde 40 RETUR 2, 2026-12-05). Muterer `basis.ider`; returnerer om den endret seg.
 */
export function leggTilKjentVedlegg(basis: KladdBasis, felt: Record<string, unknown>, vedleggId: string): boolean {
  for (const [feltId, f] of Object.entries(felt)) {
    if (!vedleggIder(f).includes(vedleggId)) continue;
    const kjente = basis.ider[feltId] ?? [];
    if (kjente.includes(vedleggId)) return false;
    basis.ider[feltId] = [...kjente, vedleggId];
    return true;
  }
  return false;
}

/**
 * Samme for kladden i SQLite når skjermen er lukket (køen skriver da bare SQLite). Kladd uten
 * lagret basis (null) trenger ingenting: init bruker da kladdens egne id-er. Ny JSON, eller null
 * når ingenting endres.
 */
export function kjentVedleggIKladd(basisJson: string | null | undefined, felt: Record<string, unknown>, vedleggId: string): string | null {
  const basis = lesVedleggBasis(basisJson);
  if (!basis || !leggTilKjentVedlegg(basis, felt, vedleggId)) return null;
  return skrivVedleggBasis(basis);
}

/** `baseVedlegg` for de sendte feltene. */
export function baseVedleggFor(sendteIder: readonly string[], basis: VedleggBasis): VedleggBasis {
  return Object.fromEntries(sendteIder.map((id) => [id, basis[id] ?? []]));
}

/** Til JSON-kolonnen (format 2: `{ v: 2, ider, urler }`). */
export function skrivVedleggBasis(basis: KladdBasis): string {
  return JSON.stringify({ v: 2, ider: basis.ider, urler: basis.urler });
}

const idListe = (v: unknown): string[] | null =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : null;

/**
 * Les lagret basis (JSON-kolonnen); ugyldig/tom → null. Tåler format 1 (bare `Record<felt, id[]>`,
 * skrevet av 3ca7873e) — da uten url-er, så ingenting ryddes for den kladden.
 */
export function lesVedleggBasis(json: string | null | undefined): KladdBasis | null {
  if (!json) return null;
  try {
    const v = JSON.parse(json) as unknown;
    if (!v || typeof v !== "object" || Array.isArray(v)) return null;
    const o = v as Record<string, unknown>;
    const erV2 = o.v === 2 && o.ider && typeof o.ider === "object" && !Array.isArray(o.ider);
    const iderKilde = (erV2 ? o.ider : o) as Record<string, unknown>;
    const ider: VedleggBasis = {};
    for (const [id, liste] of Object.entries(iderKilde)) {
      const l = idListe(liste);
      if (l) ider[id] = l;
    }
    const urler: Record<string, string> = {};
    if (erV2 && o.urler && typeof o.urler === "object" && !Array.isArray(o.urler)) {
      for (const [id, url] of Object.entries(o.urler as Record<string, unknown>)) {
        if (typeof url === "string") urler[id] = url;
      }
    }
    return { ider, urler };
  } catch {
    return null;
  }
}

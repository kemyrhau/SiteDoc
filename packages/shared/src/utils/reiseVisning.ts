/**
 * Reisevisning i eksporten (Kenneth 2026-12-16: «Jeg tror valg filtrering i eksport er det viktigste. Ikke selve
 * registreringen. Den trenger ingen endring»). Samme registrerte data kan vises på tre måter:
 *
 * - `somRegistrert` (standard): som arbeideren førte den.
 * - `iArbeid` (V1, «reisetiden inkludert i arbeidstiden»): reise under terskel — reiserad og arbeidstid-reise —
 *   blir arbeid i lønnsarten til arbeidslinjen den hører til (Kenneth: «Arbeid + reisetid = ukenorm» — overtid
 *   bare der arbeidet er overtid; Ola søndag 06.12 → Overtid 50 %).
 * - `egetTillegg` (V2, «reisetiden som eget tillegg»): arbeidstid-reise under terskel blir reise i
 *   reise-lønnsarten registreringen ville gitt.
 *
 * Reise over terskel (V3) står alltid som registrert. Ingen tid flyttes: hver rad beholder timer og fra–til,
 * så dagens sum er lik i alle valg, og fra–til følger timene på hver linje.
 */
import { erArbeidstidReise } from "./arbeidstidReise";
import type { DetaljEksportKilde } from "./timerDetaljRader";

export const REISE_VISNINGER = ["somRegistrert", "iArbeid", "egetTillegg"] as const;
export type ReiseVisning = (typeof REISE_VISNINGER)[number];

/** Lagret verdi → valg. Utelatt eller ukjent = «Som registrert», så lagrede maler gir samme tall som før. */
export function lesReiseVisning(v: unknown): ReiseVisning {
  return (REISE_VISNINGER as readonly unknown[]).includes(v) ? (v as ReiseVisning) : "somRegistrert";
}

/**
 * Er reisen over terskel, slik regelen avgjorde da den ble ført? Leser snapshotet (`reiseRegel`):
 * regelens svar (`regelKategori` når arbeideren overstyrte, ellers `kategori`) mot `overType` når under- og
 * over-typen er ulike. Ellers målingen mot terskelen (`≥`, som `klassifiserReise`). `null` = ukjent.
 */
export function reiseOverTerskel(rad: {
  reiseRegel?: unknown;
  reiseAvstandM?: number | null;
  reiseKjoretidMin?: number | null;
}): boolean | null {
  const regel = rad.reiseRegel;
  if (!regel || typeof regel !== "object") return null;
  const r = regel as Record<string, unknown>;
  const verdikt = r.regelKategori ?? r.kategori;
  if (r.underType !== r.overType && (verdikt === r.underType || verdikt === r.overType)) return verdikt === r.overType;
  const tall = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
  if (r.enhet === "km") {
    const terskel = tall(r.terskelM);
    const avstand = tall(rad.reiseAvstandM);
    return terskel == null || avstand == null ? null : avstand >= terskel;
  }
  const terskel = tall(r.terskelMin);
  const kjoretid = tall(rad.reiseKjoretidMin);
  return terskel == null || kjoretid == null ? null : kjoretid >= terskel;
}

type Timerad = DetaljEksportKilde["timerader"][number];

/**
 * Arbeidslinjen en reise hører til (Kenneth 2026-12-16 «arbeidslinjen ved siden av, samme dag og samme jobb»):
 * samme ansatt, dato og jobb (`kortId`), ikke reise. Ut-reisen hører til jobbens første arbeidslinje, returen til
 * den siste. Uten `kortId`, eller uten arbeid i jobben, finnes ingen (`null`).
 */
/** Retningen ut/retur for en reiserad eller en arbeidstid-reise. */
const retningAv = (r: Timerad): "ut" | "retur" | null => {
  const v = r.erReise ? r.reiseRetning : r.arbeidReiseRetning;
  return v === "ut" || v === "retur" ? v : null;
};

function tilhorendeArbeid(r: Timerad, rader: readonly Timerad[]): Timerad | null {
  if (!r.kortId) return null;
  const arbeid = rader
    .filter(
      (a) =>
        a !== r &&
        a.kortId === r.kortId &&
        a.dato === r.dato &&
        (a.ansattId ?? a.ansatt) === (r.ansattId ?? r.ansatt) &&
        !a.erReise &&
        !erArbeidstidReise(a),
    )
    .sort((a, b) => (a.fraTid ?? "").localeCompare(b.fraTid ?? "") || (a.tilTid ?? "").localeCompare(b.tilTid ?? ""));
  if (arbeid.length === 0) return null;
  return retningAv(r) === "retur" ? arbeid[arbeid.length - 1]! : arbeid[0]!;
}

/** Kilden med reisen vist etter valget. «Som registrert» (og utelatt) gir kilden urørt. */
export function medReiseVisning(kilde: DetaljEksportKilde, valg?: ReiseVisning | null): DetaljEksportKilde {
  if (!valg || valg === "somRegistrert") return kilde;
  const timerader = kilde.timerader.map((r): Timerad => {
    if (r.reiseOverTerskel !== false) return r;
    if (valg === "iArbeid" && (r.erReise || erArbeidstidReise(r))) {
      const a = tilhorendeArbeid(r, kilde.timerader);
      if (!a) return r;
      return {
        ...r,
        erReise: false,
        arbeidReiseRetning: retningAv(r),
        reiseRetning: null,
        lonnsart: a.lonnsart,
        lonnsartType: a.lonnsartType,
        satsEnhet: a.satsEnhet,
      };
    }
    if (valg === "egetTillegg" && erArbeidstidReise(r) && r.reiseLonnsart) {
      return {
        ...r,
        erReise: true,
        reiseRetning: retningAv(r),
        arbeidReiseRetning: null,
        lonnsart: r.reiseLonnsart.navn,
        lonnsartType: r.reiseLonnsart.type,
        satsEnhet: r.reiseLonnsart.satsEnhet,
      };
    }
    return r;
  });
  return { ...kilde, timerader };
}

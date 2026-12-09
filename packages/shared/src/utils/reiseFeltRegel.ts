import { klokkeTilMin, minTilKlokke, type ReiseKortNaar } from "./reiseManuell";

/**
 * Feltregelen i reisevinduet (Kenneth 2026-12-08, TILLEGG til «reise under terskel»): feltet
 * arbeideren ikke har rørt, regnes fra de to andre.
 *  - Start endret → Slutt = Start + kjøretid.
 *  - Slutt endret → Start = Slutt − kjøretid.
 *  - Begge endret → ingenting regnes.
 *  - Start satt, så kjøretid → Slutt regnes.
 *  - Slutt satt, så kjøretid → Start regnes.
 * «Kjøretid» er «Antall timer» når arbeideren har skrevet det, ellers firmaets kjøretid.
 * Web og mobil bruker samme regel. Fasit: `reiseFeltRegel.test.ts`.
 */
export type ReiseFelt = "start" | "slutt" | "antall";

/**
 * Q1 — alle tre feltene er rørt. Besvart (Kenneth 2026-12-08, «Ja»): «Den klokka arbeideren rettet
 * sist, står, og den andre regnes ut. Eksempel: Start 07:00, så Slutt 07:10, så Antall 0,25 t: Slutt
 * står 07:10, Start blir 06:55.»
 *  - «sistRettetStar» (vedtatt): når Antall skrives sist, står klokka rettet sist og den andre regnes.
 *    Ble en klokke rettet sist, står begge klokkene (RETUR 2026-12-08, Kenneths setning over).
 *  - «startOgSluttStar»: Start og Slutt står, kjøretiden regnes av dem.
 */
export type Q1Valg = "sistRettetStar" | "startOgSluttStar";
export const Q1_ALLE_TRE: Q1Valg = "sistRettetStar";

export interface ReiseFeltTilstand {
  /** Feltene arbeideren har rørt, eldst først (hvert felt én gang). */
  rekke: readonly ReiseFelt[];
  /** Start og Slutt slik vinduet viser dem nå (HH:MM). */
  start: string | null;
  slutt: string | null;
  /** Kjøretiden arbeideren skrev i «Antall timer» (minutter). null = ikke skrevet. */
  antallMin: number | null;
  /** Firmaets kjøretid (minutter). null = ukjent. */
  kjoretidMin: number | null;
  /** Enden som står når bare kjøretiden endres — enden reisen henger på arbeidet med. */
  fastEnde: "start" | "slutt";
}

export type ReiseFeltEndring =
  | { felt: "start" | "slutt"; verdi: string | null }
  | { felt: "antall"; verdi: number | null };

function flytt(klokke: string | null, min: number | null): string | null {
  const m = klokkeTilMin(klokke);
  if (m == null || min == null) return null;
  return minTilKlokke((((m + min) % 1440) + 1440) % 1440);
}

/** Ny tilstand etter at arbeideren endret ett felt. Start og Slutt i svaret er de vinduet skal vise. */
export function reiseFeltEndret(
  s: ReiseFeltTilstand,
  e: ReiseFeltEndring,
  q1: Q1Valg = Q1_ALLE_TRE,
): ReiseFeltTilstand {
  const tom = e.verdi == null || e.verdi === "";
  const rekke = [...s.rekke.filter((f) => f !== e.felt), ...(tom ? [] : [e.felt])];
  let { start, slutt, antallMin } = s;
  if (e.felt === "antall") antallMin = e.verdi;
  else if (e.felt === "start") start = e.verdi;
  else slutt = e.verdi;
  const ny = { ...s, rekke, start, slutt, antallMin };
  if (tom) return ny;

  // Feltene som står: de to sist rørte. Er alle tre rørt: Kenneth 2026-12-08 «hvis også sluttiden
  // endres av arbeidstaker, da regner vi ikke ut» — begge klokkene står når en klokke ble rettet sist
  // (Start → Antall → Slutt gir 07:00–07:30). Q1 gjelder bare når Antall skrives sist.
  const star: ReiseFelt[] =
    rekke.length >= 3 && (q1 === "startOgSluttStar" || rekke[rekke.length - 1] !== "antall")
      ? ["start", "slutt"]
      : rekke.slice(-2);
  const har = (f: ReiseFelt) => star.includes(f);
  const varighet = har("antall") ? antallMin : s.kjoretidMin;

  if (star.length === 1) {
    if (har("start")) return { ...ny, slutt: flytt(start, varighet) ?? slutt };
    if (har("slutt")) return { ...ny, start: flytt(slutt, varighet == null ? null : -varighet) ?? start };
    // Bare kjøretiden: enden reisen henger på står.
    if (s.fastEnde === "start") return { ...ny, slutt: flytt(start, antallMin) ?? slutt };
    return { ...ny, start: flytt(slutt, antallMin == null ? null : -antallMin) ?? start };
  }
  if (har("start") && har("slutt")) return ny;
  if (har("start")) return { ...ny, slutt: flytt(start, antallMin) ?? slutt };
  return { ...ny, start: flytt(slutt, antallMin == null ? null : -antallMin) ?? start };
}

/**
 * Enden som står når bare kjøretiden endres: den reisen henger på arbeidet med. Før arbeid →
 * Slutt; etter arbeid → Start; inne i rammen → tur Start (07:00), retur Slutt (15:00).
 */
export function fastEndeFor(retning: "tur" | "retur", naar: ReiseKortNaar | null | undefined): "start" | "slutt" {
  const n = naar ?? (retning === "tur" ? "forArbeid" : "etterArbeid");
  if (n === "forArbeid") return "slutt";
  if (n === "etterArbeid") return "start";
  return retning === "tur" ? "start" : "slutt";
}

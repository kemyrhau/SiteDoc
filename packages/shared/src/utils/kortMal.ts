/**
 * Kortmalens data (S0, Kenneth 2026-12-02 «B117. ja»; plan GJ7): radenes faste rekkefølge, deres
 * i18n-nøkler og fordelingen av kortets linjer på radene 4–8. Selve kortet (`KortMal.tsx`) er DOM
 * og blir på web; telefonen tar dataene i bruk i M4/D1. Flyttet fra
 * `apps/web/src/components/timer/kort/KortMal.tsx` og `rader47For` i dagssiden.
 */

/** Radene i fast rekkefølge; nummeret er radens plass i malen. */
export const KORT_RADER = {
  fraTil: 1,
  lonnsart: 2,
  hvaGjorde: 3,
  maskiner: 4,
  varer: 5,
  tillegg: 6,
  utlegg: 7,
  reise: 8,
} as const;
export type KortRadNavn = keyof typeof KORT_RADER;

/** Radens etikett (i18n-nøkkel) i kortmalen (`useKortEtikett` på web). */
export const KORT_RAD_NOKKEL: Readonly<Record<KortRadNavn, string>> = {
  fraTil: "timer.attestering.registrering.fraTil",
  lonnsart: "timer.attestering.registrering.lonnsart",
  hvaGjorde: "timer.attestering.registrering.hvaGjordeDu",
  maskiner: "timer.attestering.registrering.maskiner",
  varer: "timer.attestering.registrering.varer",
  tillegg: "timer.attestering.registrering.tillegg",
  utlegg: "timer.attestering.registrering.utlegg",
  reise: "timer.attestering.registrering.reise",
};

/** En linje på kortet: timerad (med sine maskiner og varer), frittstående maskin/vare, tillegg, utlegg eller reise. */
export type KortLinjeAv<T, M, V, Ti, U> =
  | { type: "timer"; rad: T; maskiner: M[]; varer: V[] }
  | { type: "maskin"; rad: M }
  | { type: "vare"; rad: V }
  | { type: "tillegg"; rad: Ti }
  | { type: "utlegg"; rad: U }
  | { type: "reise"; rad: T };

/**
 * Kortets linjer fordelt på radene 4–8 (§ 8.22 L3a, runde 22 c2): 4 maskiner (frittstående og
 * timeradenes), 5 varer (likeså), 6 tillegg, 7 utlegg, 8 reise — reiselinjer og arbeidstid-reiser
 * (O14 pkt 5; maskin og vare på den står i 4 og 5).
 */
export function kortLinjerPerRad<T, M, V, Ti, U>(
  linjer: readonly KortLinjeAv<T, M, V, Ti, U>[],
  erArbeidstidReise: (rad: T) => boolean,
): Record<"maskiner" | "varer" | "reise" | "tillegg" | "utlegg", KortLinjeAv<T, M, V, Ti, U>[]> {
  type L = KortLinjeAv<T, M, V, Ti, U>;
  return {
    maskiner: linjer.flatMap((l): L[] =>
      l.type === "maskin" ? [l] : l.type === "timer" ? l.maskiner.map((rad) => ({ type: "maskin", rad })) : [],
    ),
    varer: linjer.flatMap((l): L[] =>
      l.type === "vare" ? [l] : l.type === "timer" ? l.varer.map((rad) => ({ type: "vare", rad })) : [],
    ),
    reise: linjer.flatMap((l): L[] =>
      l.type === "reise" ? [l] : l.type === "timer" && erArbeidstidReise(l.rad) ? [{ type: "reise", rad: l.rad }] : [],
    ),
    tillegg: linjer.filter((l) => l.type === "tillegg"),
    utlegg: linjer.filter((l) => l.type === "utlegg"),
  };
}

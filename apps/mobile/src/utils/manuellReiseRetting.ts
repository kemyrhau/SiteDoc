/**
 * Funn 1 + RETUR (Kontrollør 2026-12-07): manuell reise i Bekreft dag — lagre (ny eller redigert)
 * og fjerne, med festet tid i reisekjeden (`perDato[dato].reiseTid[nøkkel]`).
 *
 * - Rettet Start/Slutt (`tidRettet`) festes, ellers legger kjeden reisen selv.
 * - Redigert indeks erstatter reisen; ny reise legges til.
 * - Nøkkelen er reisens id (`manuellReiseNokkel`), så festet tid følger reisen når en annen
 *   fjernes. Fjernes reisen, fjernes også dens festede tid.
 *
 * REN: ingen React Native-avhengighet.
 */
import { manuellReiseNokkel, type DagsforslagManuellReise, type DagsforslagRetting } from "./dagsforslag";

export function lagreManuellReise(
  x: DagsforslagRetting,
  a: {
    /** null = ny reise. */
    indeks: number | null;
    reise: DagsforslagManuellReise;
    tidRettet: boolean;
    /** Datoen reisekjeden legger reisen på (fest skrives der). */
    dato: string;
  },
): DagsforslagRetting {
  const liste = x.manuellReise ?? [];
  const redigerer = a.indeks != null && a.indeks >= 0 && a.indeks < liste.length;
  const i = redigerer ? a.indeks! : liste.length;
  const manuellReise = redigerer ? liste.map((m, j) => (j === i ? a.reise : m)) : [...liste, a.reise];
  if (!a.tidRettet || !a.reise.fraTid || !a.reise.tilTid) return { ...x, manuellReise };
  const perDato = x.perDato ?? {};
  const r = perDato[a.dato] ?? {};
  return {
    ...x,
    manuellReise,
    perDato: {
      ...perDato,
      [a.dato]: {
        ...r,
        reiseTid: { ...(r.reiseTid ?? {}), [manuellReiseNokkel(a.reise, i)]: { fraTid: a.reise.fraTid, tilTid: a.reise.tilTid } },
      },
    },
  };
}

export function fjernManuellReise(x: DagsforslagRetting, indeks: number): DagsforslagRetting {
  const liste = x.manuellReise ?? [];
  const fjernet = liste[indeks];
  if (!fjernet) return x;
  const nokkel = manuellReiseNokkel(fjernet, indeks);
  const perDato = x.perDato
    ? Object.fromEntries(
        Object.entries(x.perDato).map(([dato, r]) => {
          if (!r.reiseTid?.[nokkel]) return [dato, r];
          const { [nokkel]: _bort, ...reiseTid } = r.reiseTid;
          return [dato, { ...r, reiseTid }];
        }),
      )
    : x.perDato;
  return { ...x, manuellReise: liste.filter((_, j) => j !== indeks), perDato };
}

/**
 * Funn 1 + RETUR (Kontrollør 2026-12-07): manuell reise i Bekreft dag — lagre (ny eller redigert)
 * og fjerne, med festet tid i reisekjeden (`perDato[dato].reiseTid[nøkkel]`).
 *
 * - Rettet Start/Slutt (`tidRettet`) festes, ellers legger kjeden reisen selv.
 * - Redigert indeks erstatter reisen; ny reise legges til.
 * - Nøkkelen er reisens id (`manuellReiseNokkel`), så festet tid følger reisen når en annen
 *   fjernes. Fjernes reisen, fjernes også dens festede tid.
 *
 * - Kantflytt mot rettet arbeid (Kontrollør RETUR / simulator steg 1, 2026-12-08): har arbeideren
 *   rettet arbeidets Fra (tur) eller Til (retur), er arbeidet et fast punkt i kjeden og viker ikke
 *   for reisen. Står reisen over jobbens kant (`finnKantFlytt`, samme regel som web og
 *   prosjektkortet), flyttes den rettede kanten én gang, ved lagring: «arbeid 07:04–15:00».
 *   Retter arbeideren kanten tilbake etterpå, står det (overlapp sperres som før). Den flyttede kanten
 *   merkes `arbeidFraMotReise`/`arbeidTilMotReise`, så firmaets tidsrunding ikke tar den tilbake
 *   (simulator steg 1, RETUR 2: 07:05 ble rundet til 07:00).
 *
 * REN: ingen React Native-avhengighet.
 */
import { finnKantFlytt } from "@sitedoc/shared";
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
    /**
     * Retningen jobbens kant flyttes i (`ReiseKortLagring.kantRetning`) og arbeidet slik det vises
     * på datoen (`arbeidFraTil`). Utelatt/null → ingen kantflytt mot rettet arbeid.
     */
    kant?: { retning: "ut" | "retur"; arbeid: { fra: string; til: string } } | null;
  },
): DagsforslagRetting {
  const liste = x.manuellReise ?? [];
  const redigerer = a.indeks != null && a.indeks >= 0 && a.indeks < liste.length;
  const i = redigerer ? a.indeks! : liste.length;
  const manuellReise = redigerer ? liste.map((m, j) => (j === i ? a.reise : m)) : [...liste, a.reise];
  const perDato = x.perDato ?? {};
  let r = perDato[a.dato] ?? {};
  const kantRettet = a.kant ? (a.kant.retning === "ut" ? r.arbeidFra != null : r.arbeidTil != null) : false;
  const flytt =
    a.kant && kantRettet
      ? finnKantFlytt({
          reise: { fraTid: a.reise.fraTid, tilTid: a.reise.tilTid },
          retning: a.kant.retning,
          kortId: "arbeid",
          rader: [{ id: "arbeid", fraTid: a.kant.arbeid.fra, tilTid: a.kant.arbeid.til, erReise: false, kortId: "arbeid" }],
        })
      : null;
  if (flytt) {
    r =
      flytt.kant === "start"
        ? { ...r, arbeidFra: flytt.tid, arbeidFraMotReise: true, arbeidTil: r.arbeidTil ?? a.kant!.arbeid.til }
        : { ...r, arbeidTil: flytt.tid, arbeidTilMotReise: true };
  }
  const fest = a.tidRettet && a.reise.fraTid && a.reise.tilTid;
  if (!fest && !flytt) return { ...x, manuellReise };
  return {
    ...x,
    manuellReise,
    perDato: {
      ...perDato,
      [a.dato]: fest
        ? {
            ...r,
            reiseTid: { ...(r.reiseTid ?? {}), [manuellReiseNokkel(a.reise, i)]: { fraTid: a.reise.fraTid!, tilTid: a.reise.tilTid! } },
          }
        : r,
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

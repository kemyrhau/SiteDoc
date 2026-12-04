/**
 * F6 (ORDRE F1–F6 MOBIL, 2026-12-04): dagsoversikten grupperer med webens
 * `grupperPaaKort` (`packages/shared/src/utils/kortGruppering.ts`) i stedet for
 * telefonens egen (`utils/dagsoversiktRader.ts`, fjernet).
 *
 * Telefonen sier hvilket kort hver rad står i (`kortNokkel`, også for linjer uten
 * kort-id — T11); den nøkkelen går inn som `kortId`. Shared-regelen bestemmer resten:
 * - linjene i kortet etter Fra (uten tid sist; likt → ført rekkefølge), kortene etter
 *   første arbeidsrad (`jobbRekkefolge`);
 * - maskin/vare står under timeraden de er koblet til når raden er i SAMME kort,
 *   ellers som egen linje — her vist under «Uten rad» som før.
 * Telefonen har ikke `createdAt` lokalt; innkommende rekkefølge (SQLite) brukes som
 * ført rekkefølge. Rader uten kort vises ikke (som før). Ingen rad slås sammen.
 *
 * REN: ingen React Native-avhengighet.
 */
import { grupperPaaKort } from "@sitedoc/shared";

export type DagBoks<T, M, V> = { rad: T; maskin: M[]; varer: V[] };
export type DagKort<T, M, V> = {
  nokkel: string;
  rader: DagBoks<T, M, V>[];
  utenRad: { maskin: M[]; varer: V[] };
};

type Inn = { id: string; fraTid?: string | null };
type KobletInn = Inn & { sheetTimerId?: string | null };
type KortAv = (id: string) => string | undefined;

export function dagPaaKort<T extends Inn, M extends KobletInn, V extends KobletInn>(
  inn: { timer: readonly T[]; maskin: readonly M[]; varer: readonly V[] },
  kortAv: { timer: KortAv; maskin: KortAv; vare: KortAv },
): { kort: DagKort<T, M, V>[]; rader: DagBoks<T, M, V>[] } {
  const pakk = <X extends KobletInn>(liste: readonly X[], av: KortAv) =>
    liste.flatMap((rad, i) => {
      const kortId = av(rad.id);
      if (kortId === undefined) return [];
      return [
        {
          id: rad.id,
          kortId,
          fraTid: rad.fraTid ?? null,
          createdAt: new Date(i),
          sheetTimerId: rad.sheetTimerId ?? null,
          erReise: false,
          rad,
        },
      ];
    });
  const g = grupperPaaKort({
    timer: pakk(inn.timer, kortAv.timer),
    maskiner: pakk(inn.maskin, kortAv.maskin),
    varer: pakk(inn.varer, kortAv.vare),
  });
  const kort = g.kort.map((k): DagKort<T, M, V> => {
    const ut: DagKort<T, M, V> = { nokkel: k.kortId, rader: [], utenRad: { maskin: [], varer: [] } };
    for (const l of k.linjer) {
      if (l.type === "timer") {
        ut.rader.push({
          rad: l.rad.rad,
          maskin: l.maskiner.map((m) => m.rad),
          varer: l.varer.map((v) => v.rad),
        });
      } else if (l.type === "maskin") ut.utenRad.maskin.push(l.rad.rad);
      else if (l.type === "vare") ut.utenRad.varer.push(l.rad.rad);
    }
    return ut;
  });
  return { kort, rader: kort.flatMap((k) => k.rader) };
}

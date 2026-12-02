/**
 * Runde 12 (Kenneth 2026-11-28): «en timerad skal vise -> hvilke maskin(er)-> hvilke vare(r) -> og
 * hvilket tillegg» og «jeg har ikke sakt at maskin og vare skal være knyttet til hverandre».
 * Tillegget fra testen av runde 11: koblet og ukoblet skal skilles med et blikk, og det som ikke
 * har timerad står i «Ingen timerad»-gruppa, aldri rett under en timerad.
 *
 * Fordeler dagskortets rader i ett prosjekt (bare dagskort-modus):
 * - **Under timeraden** (`perRad`): maskin på en timerad i samme underprosjekt, og vare, tillegg og
 *   utlegg på en timerad i prosjektet. En vare står aldri under maskinen.
 * - **Maskin på timerad i et annet underprosjekt** (`andreTimerad`): står i sitt eget
 *   underprosjekt, så summen pr. underprosjekt står, med en linje som sier hvilken timerad.
 * - **Ingen timerad** (`ingen` pr. underprosjekt): resten — også kobling til en timerad som ikke
 *   finnes lenger. Underprosjekt uten egen bøtte (bare tillegg/utlegg/vare uten underprosjekt i et
 *   prosjekt der alt arbeid er på underprosjekt) havner i `utenBotte`.
 *
 * Hver rad havner på nøyaktig ett sted — ingenting forsvinner.
 *
 * S0 (Kenneth 2026-12-02 «B117. ja»): flyttet fra `apps/web/src/app/dashbord/timer/[id]/`, så
 * telefonens kortmal kan bruke samme fordeling (M4/D1).
 */

type MedTimerad = { id: string; sheetTimerId?: string | null; externalCostObjectId?: string | null; kortId?: string | null };

export type TimeradInnhold<M, V, T, U> = { maskin: M[]; varer: V[]; tillegg: T[]; utlegg: U[] };

export type TimeradFordeling<M, V, T, U> = {
  perRad: Map<string, TimeradInnhold<M, V, T, U>>;
  /** Bøttenøkkel (underprosjekt-id, "" = uten) → maskiner koblet til timerad i en annen bøtte. */
  andreTimerad: Map<string, M[]>;
  /** Bøttenøkkel → det som står uten timerad i bøtta. */
  ingen: Map<string, TimeradInnhold<M, V, T, U>>;
  utenBotte: TimeradInnhold<M, V, T, U>;
};

/**
 * Bøttas nøkkel: underprosjektet, og kort B etter «Del opp» (leveranse (b) valg 2 — kort B står i
 * egen boks også med samme underprosjekt som A). Uten kort B er nøkkelen som før.
 */
export const botteNokkel = (ecoId: string | null | undefined, kortB?: string | null): string =>
  `${ecoId ?? ""}${kortB ? `|${kortB}` : ""}`;

const tom = <M, V, T, U>(): TimeradInnhold<M, V, T, U> => ({ maskin: [], varer: [], tillegg: [], utlegg: [] });

export function fordelPaaTimerad<
  R extends { id: string },
  M extends MedTimerad,
  V extends MedTimerad,
  T extends MedTimerad,
  U extends MedTimerad,
>(inn: {
  bottene: ReadonlyArray<{ ecoId: string | null; kortB?: string | null; timer: readonly R[]; maskin: readonly M[]; tillegg: readonly T[]; utlegg: readonly U[] }>;
  /** Tillegg/utlegg uten underprosjekt (prosjektets egen liste). */
  tillegg: readonly T[];
  utlegg: readonly U[];
  varer: readonly V[];
}): TimeradFordeling<M, V, T, U> {
  const radBotte = new Map<string, string>();
  for (const b of inn.bottene) for (const r of b.timer) radBotte.set(r.id, botteNokkel(b.ecoId, b.kortB));
  const bottene = new Set(inn.bottene.map((b) => botteNokkel(b.ecoId, b.kortB)));
  // Kort B: en linje uten timerad i kort B står i B-bøtta (`kortId`), ikke i A-bøtta.
  const kortBBotte = new Map(inn.bottene.flatMap((b) => (b.kortB ? [[b.kortB, botteNokkel(b.ecoId, b.kortB)] as const] : [])));

  const perRad = new Map<string, TimeradInnhold<M, V, T, U>>();
  const andreTimerad = new Map<string, M[]>();
  const ingen = new Map<string, TimeradInnhold<M, V, T, U>>();
  const utenBotte = tom<M, V, T, U>();

  const paaRad = (id: string) => {
    let x = perRad.get(id);
    if (!x) perRad.set(id, (x = tom()));
    return x;
  };
  const ingenFor = (eco: string | null | undefined, kortId?: string | null) => {
    const k = (kortId && kortBBotte.get(kortId)) || botteNokkel(eco);
    if (!bottene.has(k)) return utenBotte;
    let x = ingen.get(k);
    if (!x) ingen.set(k, (x = tom()));
    return x;
  };
  const koblet = (r: MedTimerad) => (r.sheetTimerId && radBotte.has(r.sheetTimerId) ? r.sheetTimerId : null);

  for (const b of inn.bottene) {
    const k = botteNokkel(b.ecoId, b.kortB);
    for (const m of b.maskin) {
      const rad = koblet(m);
      if (rad && radBotte.get(rad) === k) paaRad(rad).maskin.push(m);
      else if (rad) andreTimerad.set(k, [...(andreTimerad.get(k) ?? []), m]);
      else ingenFor(b.ecoId, b.kortB).maskin.push(m);
    }
  }
  for (const v of inn.varer) {
    const rad = koblet(v);
    (rad ? paaRad(rad) : ingenFor(v.externalCostObjectId, v.kortId)).varer.push(v);
  }
  const alleTillegg = [...inn.tillegg, ...inn.bottene.flatMap((b) => b.tillegg)];
  const alleUtlegg = [...inn.utlegg, ...inn.bottene.flatMap((b) => b.utlegg)];
  for (const x of alleTillegg) {
    const rad = koblet(x);
    (rad ? paaRad(rad) : ingenFor(x.externalCostObjectId, x.kortId)).tillegg.push(x);
  }
  for (const x of alleUtlegg) {
    const rad = koblet(x);
    (rad ? paaRad(rad) : ingenFor(x.externalCostObjectId, x.kortId)).utlegg.push(x);
  }
  return { perRad, andreTimerad, ingen, utenBotte };
}

export const harInnhold = (x: TimeradInnhold<unknown, unknown, unknown, unknown> | undefined): boolean =>
  !!x && x.maskin.length + x.varer.length + x.tillegg.length + x.utlegg.length > 0;

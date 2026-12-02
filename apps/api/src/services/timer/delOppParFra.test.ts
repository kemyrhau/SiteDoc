import { describe, it, expect } from "vitest";
import { delOppParFra, type AngreGrunnlag } from "./angreDelOpp";

// S23 (Kontrollørens nit, (b)): «Et par vises bare når begge kortene har linjer» — et kort som er
// tømt (linjene flyttet bort eller slettet), skal ikke stå i et par på skjermen.
const grunnlag = (kortMedLinjer: string[]): AngreGrunnlag =>
  ({
    opphav: [{ kortIdA: "kA", kortIdB: "kB" }],
    poster: [],
    historikk: [],
    tilstand: {
      timer: kortMedLinjer.map((kortId, i) => ({ id: `t${i}`, kortId })),
      tillegg: [],
      maskiner: [],
      utlegg: [],
      varer: [],
    },
  }) as unknown as AngreGrunnlag;

describe("S23: delOppParFra — paret krever linjer i begge kortene", () => {
  it("begge kortene har linjer: paret sendes", () => {
    expect(delOppParFra(grunnlag(["kA", "kB"]))).toEqual([{ kortIdA: "kA", kortIdB: "kB" }]);
  });

  it("kort B er tomt: ingen par", () => {
    expect(delOppParFra(grunnlag(["kA"]))).toEqual([]);
  });

  it("kort A er tomt: ingen par", () => {
    expect(delOppParFra(grunnlag(["kB"]))).toEqual([]);
  });
});

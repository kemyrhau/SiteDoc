import { describe, it, expect } from "vitest";
import {
  ukeAttestStatus,
  dagAttestert,
  ukelisteRader,
  ukeValgbare,
  dagFraTil,
  dagMaskinHover,
  dagTimerHover,
  underprosjekterIDager,
  underprosjektMerkeFra,
  type AttDag,
  type AttLinje,
} from "@/components/attestering/attestering-tabell";
import type { AttUke } from "@/components/attestering/ukelinje";

/**
 * Attesteringslista (Kenneth 2026-12-06 B125 «en rad pr dag … mulig å åpne opp dagen»; 17.12
 * «Vi må også attestere en uke av gangen pr ansatt»): modellen bak ukeraden og dagsraden.
 */

type LinjeOver = Partial<AttLinje["linje"]> & { kildeType?: AttLinje["kilde"]["type"] };
function linje(over: LinjeOver = {}): AttLinje {
  const { kildeType = "timer", ...l } = over;
  return {
    nokkel: Math.random().toString(36),
    sheetId: "s1",
    kortNokkel: "k1",
    linje: {
      fraTid: null, tilTid: null, timer: null, antall: null, belop: null, betegnelse: "",
      maskiner: [], varer: [], ...l,
    } as AttLinje["linje"],
    kilde: { type: kildeType } as AttLinje["kilde"],
    radIder: { timerIder: [], maskinIder: [], tilleggIder: [] },
    harHandling: true, ventende: true, attestert: false, sperre: null, projectId: "p1", rettet: {}, avvikMerker: [],
  };
}
function dag(id: string, dato: string, egne = false): AttDag {
  return {
    sedel: { id, egneTimer: egne } as AttDag["sedel"],
    dato, ansatt: "Ola", ansattnr: null, sperre: null, kort: [],
  };
}
const uke = (mangler: string[]): AttUke => ({ ukestart: "2026-12-07", regnestykke: {} as AttUke["regnestykke"], komplett: false, manglerDager: mangler });
const tall = { timer: (n: number) => `${n.toFixed(2)} t`, mengde: (n: number) => String(n), belop: (n: number) => `${n} kr` };

describe("ukelisteRader — én rad pr. dag, «Ingen føring» på manglende arbeidsdager", () => {
  it("sorterer dagene og fyller inn manglende arbeidsdager", () => {
    const r = ukelisteRader([dag("s3", "2026-12-09"), dag("s1", "2026-12-07")], uke(["2026-12-08", "2026-12-10", "2026-12-11"]));
    expect(r.map((x) => `${x.dato}:${x.type}`)).toEqual([
      "2026-12-07:dag", "2026-12-08:ingenForing", "2026-12-09:dag", "2026-12-10:ingenForing", "2026-12-11:ingenForing",
    ]);
  });
  it("en dag som finnes, står aldri også som «Ingen føring»", () => {
    const r = ukelisteRader([dag("s1", "2026-12-08")], uke(["2026-12-08"]));
    expect(r).toHaveLength(1);
    expect(r[0]!.type).toBe("dag");
  });
  it("uten ukeregnestykke: bare dagene", () => {
    expect(ukelisteRader([dag("s1", "2026-12-08")], null)).toHaveLength(1);
  });
});

describe("ukeValgbare — «Attester uke (N dager)»", () => {
  it("tar dagene regelen godtar og hopper over «Ingen føring»", () => {
    const rader = ukelisteRader([dag("s1", "2026-12-07"), dag("s2", "2026-12-08", true), dag("s3", "2026-12-09")], uke(["2026-12-10"]));
    expect(ukeValgbare(rader, (d) => d.sedel.egneTimer !== true)).toEqual(["s1", "s3"]);
  });
  it("ingen dag kan velges → tom liste (ingen knapp)", () => {
    expect(ukeValgbare(ukelisteRader([dag("s1", "2026-12-07")], null), () => false)).toEqual([]);
  });
});

describe("dagFraTil — dagsradens fra–til", () => {
  it("første fra og siste til, linjer uten klokkeslett telles ikke", () => {
    expect(
      dagFraTil([
        linje({ fraTid: "11:30", tilTid: "15:30" }),
        linje({ fraTid: "06:40", tilTid: "07:00" }),
        linje({ fraTid: null, tilTid: null }),
        linje({ fraTid: "15:30", tilTid: "16:05" }),
      ]),
    ).toBe("06:40–16:05");
  });
  it("ingen klokkeslett → null", () => {
    expect(dagFraTil([linje()])).toBeNull();
  });
  it("linje over midnatt (til før fra) gir siste til neste døgn", () => {
    expect(
      dagFraTil([
        linje({ fraTid: "15:00", tilTid: "22:00" }),
        linje({ fraTid: "22:00", tilTid: "01:30" }),
      ]),
    ).toBe("15:00–01:30");
  });
});

describe("hover på dagsradens deler", () => {
  const dagLinjer = [
    linje({
      betegnelse: "Ordinær", timer: 4,
      maskiner: [{ id: "m1", navn: "Volvo", timer: 4, fraTid: null, tilTid: null, mengde: null, enhet: null, utenTimerad: false }],
      varer: [{ id: "v1", navn: "0-22", enhet: "tonn", mengde: 18 }],
    }),
    linje({
      betegnelse: "Ordinær", timer: 3.5,
      maskiner: [{ id: "m2", navn: "Volvo", timer: 3.5, fraTid: null, tilTid: null, mengde: null, enhet: null, utenTimerad: false }],
      varer: [{ id: "v2", navn: "8/22", enhet: "m3", mengde: 12.5 }],
    }),
    linje({ kildeType: "tillegg", betegnelse: "Smusstillegg", antall: 1 }),
    linje({ kildeType: "utlegg", betegnelse: "Parkering", belop: 120 }),
  ];
  it("Maskin: maskinene summert pr. maskin, så varene", () => {
    expect(dagMaskinHover(dagLinjer, tall)).toEqual(["Volvo · 7.50 t", "0-22 · 18 tonn", "8/22 · 12.5 m3"]);
  });
  it("Timer: lønnsartene summert, tilleggene og utleggene", () => {
    expect(dagTimerHover(dagLinjer, tall)).toEqual(["Ordinær · 7.50 t", "Smusstillegg", "Parkering · 120 kr"]);
  });
  it("ingen maskin eller vare → tom (ingen hover)", () => {
    expect(dagMaskinHover([linje({ betegnelse: "Ordinær", timer: 2 })], tall)).toEqual([]);
  });
});

describe("F4: underprosjektene i uka", () => {
  const kort = (id: string | null, kode = "U") => ({ underprosjektMerke: id ? { id, kode, navn: null } : null });
  it("samme underprosjekt to dager er ett innslag med begge datoene; rekkefølge etter første dato", () => {
    const liste = underprosjekterIDager([
      { dato: "2026-12-10", kort: [kort("b", "B"), kort("a", "A")] },
      { dato: "2026-12-09", kort: [kort("a", "A"), kort(null)] },
    ]);
    expect(liste.map((u) => [u.id, u.datoer])).toEqual([["a", ["2026-12-09", "2026-12-10"]], ["b", ["2026-12-10"]]]);
  });
  it("uten underprosjekt: tom liste", () => {
    expect(underprosjekterIDager([{ dato: "2026-12-09", kort: [kort(null)] }])).toEqual([]);
  });
  it("merket bruker koden (ProAdm-id), ellers kortnavnet; navnet (kortnavnet) bare når det er annet enn koden", () => {
    expect(underprosjektMerkeFra({ externalCostObjectId: "e1", underprosjekt: { proAdmId: "AGT-U1", kortNavn: "Underprosjekt U1 (agent-test)", navn: null } })).toEqual({ id: "e1", kode: "AGT-U1", navn: "Underprosjekt U1 (agent-test)" });
    expect(underprosjektMerkeFra({ externalCostObjectId: "e1", underprosjekt: { proAdmId: null, kortNavn: "Kum 3", navn: null } })).toEqual({ id: "e1", kode: "Kum 3", navn: null });
    expect(underprosjektMerkeFra({ externalCostObjectId: "e1", underprosjekt: { proAdmId: "12", kortNavn: null, navn: "12" } })).toEqual({ id: "e1", kode: "12", navn: null });
    expect(underprosjektMerkeFra({ externalCostObjectId: null, underprosjekt: { proAdmId: "12", kortNavn: "X", navn: null } })).toBeNull();
  });
});

describe("ukeAttestStatus (ordre 2026-12-18)", () => {
  const dag = (id: string, status?: string) => ({ sedel: { id, status } }) as never;
  it("teller dager med seddel; accepted = attestert, sent (også delvis) = ikke", () => {
    expect(ukeAttestStatus([dag("a", "accepted"), dag("b", "sent"), dag("c", "sent")], [])).toEqual({ attestert: 1, dager: 3 });
    expect(ukeAttestStatus([], [])).toEqual({ attestert: 0, dager: 0 });
  });
  it("svar A: attesterte dager utenfor lista telles med, uten dobbelttelling", () => {
    expect(ukeAttestStatus([dag("a", "accepted"), dag("b", "sent")], ["a", "x"])).toEqual({ attestert: 2, dager: 3 });
  });
  it("dagAttestert er serverens status", () => {
    expect(dagAttestert({ status: "accepted" })).toBe(true);
    expect(dagAttestert({ status: "sent" })).toBe(false);
    expect(dagAttestert({})).toBe(false);
  });
});

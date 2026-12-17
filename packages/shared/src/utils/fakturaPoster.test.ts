/**
 * B127/B128 Fakturagrunnlag «Poster» (Kenneth 2026-12-10: «Ja til alt»; føringen «vi kan benytte to rader
 * for mannskap og maskin -> men vi kan ikke benytte to skillelinjer, og vi kan ikke benytte dato på de to
 * linjene»). Fasit for postbyggeren: én post pr. ansatt, dag og jobb (kortId), maskin som underlinje.
 */
import { describe, it, expect } from "vitest";
import { byggFakturaPoster } from "./fakturaPoster";
import type { DetaljEksportKilde } from "./timerDetaljRader";

type Timerad = DetaljEksportKilde["timerader"][number];
const timerad = (over: Partial<Timerad>): Timerad => ({
  id: "t", kortId: "k1", ansattId: "u1", dato: "2026-12-04", ansatt: "Kenneth Myrhaug", ansattnr: "1",
  prosjekt: "Sitedoc Boligfelt B12", lonnsart: "Timelønn", lonnsartType: "ordinaer", satsEnhet: null,
  aktivitet: "Graving", timer: 7.5, fraTid: "07:00", tilTid: "15:00", beskrivelse: null, radstatus: "attestert",
  erReise: false, reiseRetning: null, fraSted: null, tilSted: null, reiseAvstandM: null, reiseKjoretidMin: null,
  reiseKilde: null, tidKilde: null, normStatus: null, maskiner: [], ...over,
});
const maskin = (navn: string, timer: number) => ({ id: `m-${navn}`, navn, timer, mengde: null, enhet: null, radstatus: "attestert", utleieEnhet: null });
const tom: DetaljEksportKilde = { timerader: [], maskinUtenTimerad: [], maskinIkkeEksporterbar: [], tillegg: [], utlegg: [] };

describe("byggFakturaPoster — én post pr. ansatt, dag og jobb", () => {
  it("🔴 timelønn + overtid + tillegg + maskin på samme jobb er ÉN post; maskinen er underlinje", () => {
    const g = byggFakturaPoster({
      ...tom,
      timerader: [
        timerad({ id: "t1", maskiner: [maskin("Volvo EC220E", 8)] }),
        timerad({ id: "t2", lonnsart: "Overtid 50 %", timer: 2, fraTid: "15:00", tilTid: "17:00" }),
      ],
      tillegg: [{ id: "g1", kortId: "k1", ansattId: "u1", dato: "2026-12-04", ansatt: "Kenneth Myrhaug", ansattnr: "1", prosjekt: "Sitedoc Boligfelt B12", tillegg: "Overtidsmat", antall: 1, kommentar: null, radstatus: "attestert" }],
    });
    expect(g.prosjekter).toHaveLength(1);
    const [p] = g.prosjekter[0]!.poster;
    expect(g.prosjekter[0]!.poster).toHaveLength(1);
    expect(p).toMatchObject({
      nr: 1, dato: "2026-12-04", ansattNavn: "Kenneth Myrhaug", ansattNummer: 1, aktivitet: "Graving",
      fraTid: "07:00", tilTid: "17:00", timer: { Timelønn: 7.5, "Overtid 50 %": 2 }, tillegg: { Overtidsmat: 1 },
      maskiner: [{ navn: "Volvo EC220E", timer: 8 }],
    });
    expect(g.lonnsarter).toEqual(["Timelønn", "Overtid 50 %"]);
    expect(g.tillegg).toEqual(["Overtidsmat"]);
  });

  it("🔴 to jobber samme dag for samme arbeider blir to poster, aldri slått sammen", () => {
    const g = byggFakturaPoster({
      ...tom,
      timerader: [
        timerad({ id: "t1", kortId: "kA", timer: 4, fraTid: "07:00", tilTid: "11:00" }),
        timerad({ id: "t2", kortId: "kB", timer: 3.5, fraTid: "11:30", tilTid: "15:00" }),
      ],
    });
    expect(g.prosjekter[0]!.poster.map((p) => [p.nr, p.timer.Timelønn, p.fraTid])).toEqual([
      [1, 4, "07:00"],
      [2, 3.5, "11:30"],
    ]);
  });

  it("🔴 rader uten kortId gjettes aldri sammen: hver rad er sin egen post", () => {
    const g = byggFakturaPoster({
      ...tom,
      timerader: [timerad({ id: "t1", kortId: null }), timerad({ id: "t2", kortId: null, lonnsart: "Overtid 50 %", timer: 1 })],
    });
    expect(g.prosjekter[0]!.poster).toHaveLength(2);
  });

  it("🔴 maskin uten timerad er en egen post med bare maskinlinja", () => {
    const g = byggFakturaPoster({
      ...tom,
      timerader: [timerad({ id: "t1" })],
      maskinUtenTimerad: [{ ...maskin("Hjullaster", 10), kortId: "k1", ansattId: "u1", dato: "2026-12-04", ansatt: "Kenneth Myrhaug", ansattnr: "1", prosjekt: "Sitedoc Boligfelt B12" }],
    });
    const poster = g.prosjekter[0]!.poster;
    expect(poster).toHaveLength(2);
    expect(poster.find((p) => p.maskiner.length > 0)).toMatchObject({ timer: {}, maskiner: [{ navn: "Hjullaster", timer: 10 }] });
  });

  it("🔴 summer: «Dette faktureres» pr. kategori, sum pr. prosjekt og totalt", () => {
    const g = byggFakturaPoster({
      ...tom,
      timerader: [
        timerad({ id: "t1", kortId: "k1", maskiner: [maskin("Volvo EC220E", 8)] }),
        timerad({ id: "t2", kortId: "k2", dato: "2026-12-08", maskiner: [maskin("Volvo EC220E", 6.5)] }),
        timerad({ id: "t3", kortId: "k3", prosjekt: "Internt arbeid", lonnsart: "Overtid 50 %", timer: 2 }),
      ],
      utlegg: [{ id: "u", kortId: "k1", ansattId: "u1", dato: "2026-12-04", ansatt: "Kenneth Myrhaug", ansattnr: "1", prosjekt: "Sitedoc Boligfelt B12", kategori: "Parkering", belop: 120, kommentar: null, seddelstatus: "accepted" }],
    });
    expect(g.detteFaktureres).toEqual({
      lonnsarter: [{ navn: "Timelønn", timer: 15 }, { navn: "Overtid 50 %", timer: 2 }],
      maskiner: [{ navn: "Volvo EC220E", timer: 14.5 }],
      tillegg: [],
      utlegg: 120,
    });
    expect(g.prosjekter.map((p) => [p.prosjekt, p.sum.timer, p.sum.maskintimer, p.sum.utlegg])).toEqual([
      ["Internt arbeid", { "Overtid 50 %": 2 }, 0, 0],
      ["Sitedoc Boligfelt B12", { Timelønn: 15 }, 14.5, 120],
    ]);
    expect(g.totalt).toEqual({ timer: { Timelønn: 15, "Overtid 50 %": 2 }, timerTotal: 17, maskintimer: 14.5, tillegg: {}, utlegg: 120 });
  });

  it("🔴 B128: hver ansatt får et fast nummer gjennom rapporten, etter første forekomst", () => {
    const g = byggFakturaPoster({
      ...tom,
      timerader: [
        timerad({ id: "t1", kortId: "k1", ansattId: "uB", ansatt: "Berit", dato: "2026-12-05" }),
        timerad({ id: "t2", kortId: "k2", ansattId: "uA", ansatt: "Arne", dato: "2026-12-04" }),
        timerad({ id: "t3", kortId: "k3", ansattId: "uB", ansatt: "Berit", dato: "2026-12-04", prosjekt: "Internt arbeid" }),
      ],
    });
    const alle = g.prosjekter.flatMap((p) => p.poster.map((x) => [x.ansattNavn, x.ansattNummer]));
    expect(new Set(alle.map((x) => JSON.stringify(x)))).toEqual(new Set([JSON.stringify(["Arne", 1]), JSON.stringify(["Berit", 2])]));
  });

  it("radvalget gjelder: uten maskin forsvinner underlinjene", () => {
    const g = byggFakturaPoster({ ...tom, timerader: [timerad({ id: "t1", maskiner: [maskin("Volvo", 8)] })] }, { radTyper: ["timer"] });
    expect(g.prosjekter[0]!.poster[0]!.maskiner).toEqual([]);
    expect(g.harMaskin).toBe(false);
  });
});

describe("RETUR 3 — kanttilfeller", () => {
  it("🔴 V1: maskin på en ikke-eksporterbar timerad er en egen post og er med i summene", () => {
    const g = byggFakturaPoster({
      ...tom,
      timerader: [timerad({ id: "t1" })],
      maskinIkkeEksporterbar: [{ ...maskin("Gravemaskin 14 t", 5), kortId: "k1", ansattId: "u1", dato: "2026-12-04", ansatt: "Kenneth Myrhaug", ansattnr: "1", prosjekt: "Sitedoc Boligfelt B12" }],
    });
    const poster = g.prosjekter[0]!.poster;
    expect(poster).toHaveLength(2);
    expect(poster.find((p) => Object.keys(p.timer).length === 0)).toMatchObject({ maskiner: [{ navn: "Gravemaskin 14 t", timer: 5 }] });
    expect(g.detteFaktureres.maskiner).toEqual([{ navn: "Gravemaskin 14 t", timer: 5 }]);
    expect(g.prosjekter[0]!.sum.maskintimer).toBe(5);
    expect(g.totalt.maskintimer).toBe(5);
  });

  it("🔴 V3: to ansatte, samme dato, prosjekt og kortId blir to poster", () => {
    const g = byggFakturaPoster({
      ...tom,
      timerader: [
        timerad({ id: "t1", kortId: "kFelles", ansattId: "uA", ansatt: "Arne" }),
        timerad({ id: "t2", kortId: "kFelles", ansattId: "uB", ansatt: "Berit" }),
      ],
    });
    const poster = g.prosjekter[0]!.poster;
    expect(poster.map((p) => p.ansattNavn)).toEqual(["Arne", "Berit"]);
    expect(poster.map((p) => p.timer.Timelønn)).toEqual([7.5, 7.5]);
  });
});

describe("Postens fra–til tar med reisen (Kenneth 2026-12-16 «ta med reisen»)", () => {
  it("🔴 Ola 06.12: reise 07:00–07:05, arbeid 07:05–14:55 og 14:55–15:00 gir 07:00–15:00; aktiviteten er uten reise", () => {
    const g = byggFakturaPoster({
      ...tom,
      timerader: [
        timerad({ id: "r", lonnsart: "Reisetid", aktivitet: "Reise", fraTid: "07:00", tilTid: "07:05", timer: 0.08, erReise: true }),
        timerad({ id: "a", lonnsart: "Overtid 50 %", fraTid: "07:05", tilTid: "14:55", timer: 7.33 }),
        timerad({ id: "b", fraTid: "14:55", tilTid: "15:00", timer: 0.08 }),
      ],
    });
    const p = g.prosjekter[0]!.poster[0]!;
    expect([p.fraTid, p.tilTid]).toEqual(["07:00", "15:00"]);
    expect(p.aktivitet).toBe("Graving");
  });

  it("🔴 en linje over midnatt gir postens slutt etter midnatt", () => {
    const g = byggFakturaPoster({
      ...tom,
      timerader: [
        timerad({ id: "a", fraTid: "18:00", tilTid: "22:00", timer: 4 }),
        timerad({ id: "b", fraTid: "22:00", tilTid: "02:00", timer: 4 }),
      ],
    });
    const p = g.prosjekter[0]!.poster[0]!;
    expect([p.fraTid, p.tilTid]).toEqual(["18:00", "02:00"]);
  });
});

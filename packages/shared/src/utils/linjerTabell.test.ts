/**
 * Oppsett «Linjer» (C) — Kenneth 2026-12-12 «Neste i køen er fakturagrunnlaget «Linjer» (C)-> go»; føringen
 * 2026-12-10: «vi kan benytte to rader for mannskap og maskin -> men vi kan ikke benytte to skillelinjer, og
 * vi kan ikke benytte dato på de to linjene, slik at ddet ser ut som om at det er en egen rad».
 */
import { describe, it, expect } from "vitest";
import { byggLinjerTabell, kategoriSumRader, linjerKolonner, LINJER_UTEN_KOLONNE, LINJER_REISE_GRUPPE, REISE_AV_BRYTER, REISE_OVER_TERSKEL_VED_REISE_AV, reiseAvIValg, dagssumDato, dagssumPaa } from "./linjerTabell";
import { detaljCelleVerdi, oversettFraKart, detaljCelleNokler } from "./detaljCelle";
import { erPosterTall, posterCelleTekst, type PosterRad } from "./posterTabell";
import { brukerFakturaPoster, brukerLinjer, FAKTURA_OPPSETT_BYGGET } from "./fakturaPoster";
import { byggDetaljRader, type DetaljEksportKilde, type DetaljRad } from "./timerDetaljRader";

type Timerad = DetaljEksportKilde["timerader"][number];
const timerad = (over: Partial<Timerad>): Timerad => ({
  id: "t", kortId: "k1", ansattId: "u1", dato: "2026-12-04", ansatt: "Ola", ansattnr: "7",
  prosjekt: "P1", lonnsart: "Timelønn", lonnsartType: null, satsEnhet: null,
  aktivitet: "Graving", timer: 6, fraTid: "07:00", tilTid: "13:00", beskrivelse: null, radstatus: "attestert",
  erReise: false, reiseRetning: null, fraSted: null, tilSted: null, reiseAvstandM: null, reiseKjoretidMin: null,
  reiseKilde: null, tidKilde: null, normStatus: null, maskiner: [], ...over,
});
const maskin = (navn: string, timer: number, radstatus = "attestert") => ({
  id: `m-${navn}`, navn, timer, mengde: null, enhet: null, radstatus, utleieEnhet: null,
});
type Tillegg = DetaljEksportKilde["tillegg"][number];
const tillegg = (over: Partial<Tillegg>): Tillegg => ({
  id: "ti", kortId: "k1", ansattId: "u1", dato: "2026-12-04", ansatt: "Ola", ansattnr: "7", prosjekt: "P1",
  tillegg: "Overtidsmat", antall: 1, kommentar: null, radstatus: "attestert", ...over,
});
type Utlegg = DetaljEksportKilde["utlegg"][number];
const utlegg = (over: Partial<Utlegg>): Utlegg => ({
  id: "u", kortId: "k1", ansattId: "u1", dato: "2026-12-04", ansatt: "Ola", ansattnr: "7", prosjekt: "P1",
  kategori: "Parkering", belop: 120, kommentar: null, seddelstatus: "accepted", ...over,
});
const tom: DetaljEksportKilde = { timerader: [], maskinUtenTimerad: [], maskinIkkeEksporterbar: [], tillegg: [], utlegg: [] };
const sumTekst = (n: string | null) => (n ? `Sum ${n}` : "Totalt");
const t = (k: string, o?: Record<string, string>) => (o?.navn ? `${k}:${o.navn}` : k);
const ALLE = ["timer", "maskin", "tillegg", "utlegg"] as const;
const KOL = ["dato", "ansatt", "prosjekt", "type", "betegnelse", "fraTid", "timer", "maskintimer", "antall", "belop"];

const bygg = (kilde: DetaljEksportKilde, over: Partial<Parameters<typeof byggLinjerTabell>[1]> = {}) =>
  byggLinjerTabell(kilde, { radTyper: [...ALLE], mottaker: "intern", gruppering: "prosjekt", valgteKolonner: KOL, t, sumTekst, ...over });
const linjer = (rader: PosterRad[]) => rader.filter((r): r is Extract<PosterRad, { art: "post" | "under" }> => r.art === "post" || r.art === "under");
const kol = (tb: ReturnType<typeof bygg>, id: string) => tb.kolonner.findIndex((k) => k.id === id);

describe("«Linjer» — én jobb er én blokk", () => {
  const kilde: DetaljEksportKilde = {
    ...tom,
    timerader: [
      timerad({ id: "a", fraTid: "07:00", tilTid: "11:00", timer: 4, maskiner: [maskin("Volvo", 4)] }),
      timerad({ id: "b", lonnsart: "Overtid 50 %", fraTid: "15:00", tilTid: "16:30", timer: 1.5 }),
    ],
    tillegg: [tillegg({})],
    utlegg: [utlegg({})],
  };

  it("🔴 én linje pr. timelinje, maskin, tillegg og utlegg — alle i samme jobb", () => {
    const tb = bygg(kilde);
    const l = linjer(tb.rader);
    expect(l.map((r) => r.celler[kol(tb, "betegnelse")])).toEqual([
      "Timelønn",
      "timer.eksport.maskinNoster:Volvo",
      "Overtid 50 %",
      "Overtidsmat",
      "Parkering",
    ]);
    expect(l.map((r) => r.art)).toEqual(["post", "under", "under", "under", "under"]);
    expect(new Set(l.map((r) => r.nr))).toEqual(new Set([1]));
  });

  it("🔴 dato, ansatt og prosjekt bare på første linje; tallene står på hver linje", () => {
    const tb = bygg(kilde);
    const l = linjer(tb.rader);
    expect(l[0]!.celler[kol(tb, "dato")]).toBe("2026-12-04");
    expect(l[0]!.celler[kol(tb, "ansatt")]).toBe("Ola");
    expect(l[0]!.celler[kol(tb, "prosjekt")]).toBe("P1");
    for (const r of l.slice(1)) {
      expect(r.celler[kol(tb, "dato")]).toBe("");
      expect(r.celler[kol(tb, "ansatt")]).toBe("");
      expect(r.celler[kol(tb, "prosjekt")]).toBe("");
    }
    expect(l[1]!.celler[kol(tb, "maskintimer")]).toBe(4);
    expect(l[2]!.celler[kol(tb, "timer")]).toBe(1.5);
  });

  it("🔴 skillelinja står bare under jobbens siste linje", () => {
    const l = linjer(bygg(kilde).rader);
    expect(l.map((r) => r.sistIPost)).toEqual([false, false, false, false, true]);
  });

  it("🔴 to jobber samme dag (to prosjektkort) blir to blokker, i fra-tid-rekkefølge", () => {
    const tb = bygg({
      ...tom,
      timerader: [
        timerad({ id: "sen", kortId: "k2", fraTid: "12:00", tilTid: "15:00", timer: 3 }),
        timerad({ id: "tidlig", kortId: "k1", fraTid: "07:00", tilTid: "11:00", timer: 4 }),
      ],
    });
    const l = linjer(tb.rader);
    expect(l.map((r) => [r.art, r.nr, r.celler[kol(tb, "fraTid")], r.sistIPost])).toEqual([
      ["post", 1, "07:00", true],
      ["post", 2, "12:00", true],
    ]);
    // Begge er egne jobber: dato og ansatt på begge.
    expect(l.map((r) => r.celler[kol(tb, "dato")])).toEqual(["2026-12-04", "2026-12-04"]);
  });

  it("🔴 uten kortId er raden sin egen jobb, men maskinen blir under timeraden sin", () => {
    const tb = bygg({
      ...tom,
      timerader: [
        timerad({ id: "a", kortId: null, maskiner: [maskin("Cat", 2)] }),
        timerad({ id: "b", kortId: null, fraTid: "14:00", tilTid: "15:00", timer: 1 }),
      ],
    });
    expect(linjer(tb.rader).map((r) => [r.art, r.nr])).toEqual([
      ["post", 1],
      ["under", 1],
      ["post", 2],
    ]);
  });

  it("🔴 to ansatte samme dag og prosjektkort er to jobber", () => {
    const tb = bygg({
      ...tom,
      timerader: [timerad({ id: "a" }), timerad({ id: "b", ansattId: "u2", ansatt: "Kari" })],
    });
    expect(linjer(tb.rader).map((r) => [r.art, r.celler[kol(tb, "ansatt")]])).toEqual([
      ["post", "Kari"],
      ["post", "Ola"],
    ]);
  });
});

describe("«Linjer» — gruppering og rekkefølge (prosjekt → dag → ansatt)", () => {
  const kilde: DetaljEksportKilde = {
    ...tom,
    timerader: [
      timerad({ id: "1", prosjekt: "P2", dato: "2026-12-03", kortId: "a" }),
      timerad({ id: "2", prosjekt: "P1", dato: "2026-12-05", kortId: "b" }),
      timerad({ id: "3", prosjekt: "P1", dato: "2026-12-04", kortId: "c", ansattId: "u2", ansatt: "Kari" }),
      timerad({ id: "4", prosjekt: "P1", dato: "2026-12-04", kortId: "d" }),
    ],
  };

  it("🔴 prosjekt som overskrift med sum; inne i prosjektet dag, så ansatt", () => {
    const tb = bygg(kilde);
    expect(tb.rader.map((r) => (r.art === "gruppe" ? `#${r.navn}` : r.art === "sum" ? `=${r.navn}` : r.art === "total" ? "total" : `${r.celler[kol(tb, "dato")]} ${r.celler[kol(tb, "ansatt")]}`))).toEqual([
      "#P1",
      "2026-12-04 Kari",
      "2026-12-04 Ola",
      "2026-12-05 Ola",
      "=P1",
      "#P2",
      "2026-12-03 Ola",
      "=P2",
      "total",
    ]);
  });

  it("🔴 gruppering «ingen»: ingen overskrift eller gruppesum, bare totalen", () => {
    const tb = bygg(kilde, { gruppering: "ingen" });
    expect(tb.rader.some((r) => r.art === "gruppe" || r.art === "sum")).toBe(false);
    expect(tb.rader[tb.rader.length - 1]!.art).toBe("total");
    expect(linjer(tb.rader).map((r) => r.celler[kol(tb, "prosjekt")])).toEqual(["P1", "P1", "P1", "P2"]);
  });

  it("gruppering «ansatt»: ansatt som overskrift", () => {
    const tb = bygg(kilde, { gruppering: "ansatt" });
    expect(tb.rader.filter((r) => r.art === "gruppe").map((r) => r.art === "gruppe" && r.navn)).toEqual(["Kari", "Ola"]);
  });
});

describe("«Linjer» — summer", () => {
  const kilde: DetaljEksportKilde = {
    ...tom,
    timerader: [
      timerad({ id: "a", timer: 4, maskiner: [maskin("Volvo", 3)] }),
      timerad({ id: "b", lonnsart: "Overtid 50 %", fraTid: "15:00", timer: 1.5, radstatus: "pending", seddelstatus: "sent" }),
      timerad({ id: "c", prosjekt: "P2", kortId: "k9", timer: 2, maskiner: [maskin("Volvo", 1)] }),
    ],
    tillegg: [tillegg({ antall: 2 })],
    utlegg: [utlegg({ belop: 120 })],
  };

  it("🔴 sum-rad pr. gruppe og total: timer, maskintimer, antall, beløp", () => {
    const tb = bygg(kilde);
    const sum = tb.rader.filter((r): r is Extract<PosterRad, { art: "sum" }> => r.art === "sum");
    const total = tb.rader.find((r): r is Extract<PosterRad, { art: "total" }> => r.art === "total")!;
    expect(sum[0]!.celler[0]).toBe("Sum P1");
    expect([kol(tb, "timer"), kol(tb, "maskintimer"), kol(tb, "antall"), kol(tb, "belop")].map((i) => sum[0]!.celler[i])).toEqual([5.5, 3, 2, 120]);
    expect([kol(tb, "timer"), kol(tb, "maskintimer")].map((i) => total.celler[i])).toEqual([7.5, 4]);
    expect(sum[0]!.ikkeAttestertTimer).toBe(1.5);
    expect(total.ikkeAttestertTimer).toBe(1.5);
  });

  it("🔴 sum pr. kategori: timer pr. lønnsart, maskintimer pr. maskin, tillegg pr. type, utlegg i kr", () => {
    expect(bygg(kilde).kategoriSum).toEqual({
      lonnsarter: [
        { navn: "Timelønn", timer: 6 },
        { navn: "Overtid 50 %", timer: 1.5 },
      ],
      maskiner: [{ navn: "Volvo", timer: 4 }],
      tillegg: [{ navn: "Overtidsmat", antall: 2 }],
      utlegg: 120,
    });
    expect(kategoriSumRader(bygg(kilde).kategoriSum).map((r) => [r.kategori, r.navn, r.verdi, r.enhet])).toEqual([
      ["lonnsart", "Timelønn", 6, "timer"],
      ["lonnsart", "Overtid 50 %", 1.5, "timer"],
      ["maskin", "Volvo", 4, "timer"],
      ["tillegg", "Overtidsmat", 2, "antall"],
      ["utlegg", "", 120, "kr"],
    ]);
  });
});

describe("«Linjer» — kolonner, status og mottaker", () => {
  it("🔴 følger kolonnevalget, også reise-, mengde- og statuskolonnene når de er valgt", () => {
    const tb = bygg(
      { ...tom, timerader: [timerad({ erReise: true, reiseRetning: "ut", reiseAvstandM: 12500, reiseKjoretidMin: 18, radstatus: "pending", seddelstatus: "sent" })] },
      { valgteKolonner: ["dato", "reise", "retning", "avstandKm", "kjoretidMin", "mengde", "status"] },
    );
    expect(tb.kolonner.map((k) => k.id)).toEqual(["dato", "reise", "retning", "avstandKm", "kjoretidMin", "mengde", "status", "maskintimer"]);
    const l = linjer(tb.rader)[0]!;
    expect(l.celler.slice(1, 5)).toEqual(["timer.eksport.reiseJa", "timer.reise.retning.ut", 12.5, 18]);
    expect(l.celler[6]).toBe("timer.statusType.sent");
    expect(LINJER_UTEN_KOLONNE).toEqual([]);
  });

  it("🔴 intern får alltid maskintimer; ekstern mister de interne kolonnene (ansattnr, status)", () => {
    const kilde = { ...tom, timerader: [timerad({})] };
    expect(bygg(kilde, { valgteKolonner: ["dato", "timer"] }).kolonner.map((k) => k.id)).toEqual(["dato", "timer", "maskintimer"]);
    expect(
      bygg(kilde, { mottaker: "ekstern", valgteKolonner: ["dato", "ansattnr", "timer", "status"] }).kolonner.map((k) => k.id),
    ).toEqual(["dato", "timer"]);
  });

  it("🔴 B128: kunden får «Arbeider n» i ansattkolonnen", () => {
    const tb = bygg(
      { ...tom, timerader: [timerad({ id: "a" }), timerad({ id: "b", ansattId: "u2", ansatt: "Kari", dato: "2026-12-05", kortId: "k2" })] },
      { mottaker: "ekstern", ansattTekst: (_n, nr) => `Arbeider ${nr}` },
    );
    expect(linjer(tb.rader).map((r) => r.celler[kol(tb, "ansatt")])).toEqual(["Arbeider 1", "Arbeider 2"]);
  });

  it("🔴 statusmerke: hver linje har sin status; en linje med annen status enn første får eget merke", () => {
    const tb = bygg({
      ...tom,
      timerader: [
        timerad({ id: "a" }),
        timerad({ id: "b", fraTid: "14:00", radstatus: "pending", seddelstatus: "sent" }),
        timerad({ id: "c", fraTid: "16:00" }),
      ],
    });
    expect(linjer(tb.rader).map((r) => [r.status, r.art === "under" ? r.egetMerke : null])).toEqual([
      ["attestert", null],
      ["sent", true],
      ["attestert", false],
    ]);
  });

  it("tallkolonnene er høyrejustert og formateres etter kolonnen", () => {
    const tb = bygg({ ...tom, timerader: [timerad({ timer: 6 })] }, { valgteKolonner: ["dato", "timer", "reise", "kjoretidMin", "betegnelse"] });
    const k = (id: string) => tb.kolonner.find((x) => x.id === id)!;
    expect([erPosterTall(k("timer")), erPosterTall(k("kjoretidMin")), erPosterTall(k("betegnelse")), erPosterTall(k("dato"))]).toEqual([true, true, false, false]);
    expect(posterCelleTekst(k("timer"), 6, "nb")).toBe("6,00");
    expect(posterCelleTekst(k("kjoretidMin"), 18, "nb")).toBe("18");
  });
});

describe("Malvalget «Linjer»", () => {
  it("🔴 «linjer» er bygget og kan velges; dagbilag kommer", () => {
    expect(FAKTURA_OPPSETT_BYGGET).toEqual(["poster", "linjer"]);
  });
  it("🔴 «linjer» gjelder begge mottakere; kundens Poster-form bare ved «poster»", () => {
    expect(brukerLinjer({ oppsett: "linjer" })).toBe(true);
    expect(brukerLinjer({ oppsett: "poster" })).toBe(false);
    expect(brukerFakturaPoster({ mottaker: "ekstern", oppsett: "linjer" })).toBe(false);
    expect(brukerFakturaPoster({ mottaker: "ekstern", oppsett: "poster" })).toBe(true);
    expect(brukerFakturaPoster({ mottaker: "ekstern" })).toBe(true);
    expect(brukerFakturaPoster({ mottaker: "intern", oppsett: "poster" })).toBe(false);
  });
});

describe("detaljCelle — oversettelse fra kart (api)", () => {
  it("🔴 kartet oversetter, fletter {navn} og gir ukjent nøkkel tilbake rå", () => {
    const tk = oversettFraKart({ "timer.eksport.maskinNoster": "↳ {navn}", "timer.eksport.typeTimer": "Timer" });
    const r = byggDetaljRader({ ...tom, timerader: [timerad({ maskiner: [maskin("Volvo", 2)] })] }, ["timer", "maskin"]);
    expect(detaljCelleVerdi(r[0]!, "type", tk, false)).toBe("Timer");
    expect(detaljCelleVerdi(r[1]!, "betegnelse", tk, false)).toBe("↳ Volvo");
    expect(detaljCelleVerdi({ ...(r[0] as DetaljRad), status: "ukjent-x" }, "status", tk, false)).toBe("ukjent-x");
  });
  it("nøkkellista dekker alle oversatte celler", () => {
    const n = detaljCelleNokler();
    for (const k of ["timer.eksport.typeTimer", "timer.eksport.maskinNoster", "timer.reise.retning.ut", "firma.timer.type.diett", "timer.reise.norm.ukjent"]) {
      expect(n).toContain(k);
    }
  });
  it("kortId følger raden, og maskinen arver timeradens", () => {
    const r = byggDetaljRader({ ...tom, timerader: [timerad({ kortId: "kX", maskiner: [maskin("Volvo", 2)] })] }, ["timer", "maskin"]);
    expect(r.map((x) => x.kortId)).toEqual(["kX", "kX"]);
    expect(linjerKolonner(r, "intern", ["dato"])).toEqual(["dato", "maskintimer"]);
  });
});

describe("Runde 65 — reise slått av i «Velg parameter»", () => {
  // Kenneth 2026-12-13: «dersom reisen er under terskel, bør reiseraden inngå i vanlig timelønn» ·
  // «2. ja, men da må reisetiden summeres sammen med arbeidstid».
  const kilde: DetaljEksportKilde = {
    ...tom,
    timerader: [
      timerad({ id: "tur", fraTid: "06:45", tilTid: "07:00", timer: 0.25, arbeidReiseRetning: "ut", radstatus: "pending" }),
      timerad({ id: "arb", fraTid: "07:00", tilTid: "15:00", timer: 7.5 }),
      timerad({ id: "over", lonnsart: "Reisetid", fraTid: "15:00", tilTid: "16:30", timer: 1.5, erReise: true, reiseRetning: "retur", reiseKjoretidMin: 90 }),
    ],
  };
  const KOL_UTEN_REISE = ["dato", "betegnelse", "fraTid", "tilTid", "timer", "retning", "kjoretidMin"];
  const KOL_MED_REISE = [...KOL_UTEN_REISE, "reise"];

  it("🔴 reise av: reisen under terskel legges i timelønnslinjen (timer summert, fra–til over begge)", () => {
    const tb = bygg(kilde, { valgteKolonner: KOL_UTEN_REISE, gruppering: "ingen" });
    const l = linjer(tb.rader);
    expect(l).toHaveLength(2);
    const timelonn = l.find((r) => r.celler[kol(tb, "betegnelse")] === "Timelønn")!;
    expect(timelonn.celler[kol(tb, "timer")]).toBe(7.75);
    expect(timelonn.celler[kol(tb, "fraTid")]).toBe("06:45");
    expect(timelonn.celler[kol(tb, "tilTid")]).toBe("15:00");
    // Laveste status av de to, og fordelingen viser begge.
    expect(timelonn.status).toBe("pending");
    expect(timelonn.art === "post" && timelonn.statusFordeling).toEqual([{ status: "pending", timer: 0.25 }, { status: "attestert", timer: 7.5 }]);
  });

  it("🔴 reise av: hele reisegruppen er borte fra kolonnene, selv om den er valgt", () => {
    const tb = bygg(kilde, { valgteKolonner: KOL_UTEN_REISE, gruppering: "ingen" });
    expect(tb.kolonner.map((k) => k.id)).toEqual(["dato", "betegnelse", "fraTid", "tilTid", "timer", "maskintimer"]);
  });

  it("🔴 reise over terskel blir egen linje (egen lønnsart), uten reisekolonner", () => {
    const tb = bygg(kilde, { valgteKolonner: KOL_UTEN_REISE, gruppering: "ingen" });
    expect(linjer(tb.rader).some((r) => r.celler[kol(tb, "betegnelse")] === "Reisetid")).toBe(true);
  });

  it("🔴 summene er de samme, og «herav ikke attestert» regnes av de opprinnelige radene", () => {
    const tb = bygg(kilde, { valgteKolonner: KOL_UTEN_REISE, gruppering: "ingen" });
    const total = tb.rader.find((r) => r.art === "total")!;
    expect(total.art === "total" && total.celler[kol(tb, "timer")]).toBe(9.25);
    expect(total.art === "total" && total.ikkeAttestertTimer).toBe(0.25);
  });

  it("🔴 reise på: alt som i runde 65 (tre linjer, reisekolonnene står)", () => {
    const tb = bygg(kilde, { valgteKolonner: KOL_MED_REISE, gruppering: "ingen" });
    expect(linjer(tb.rader)).toHaveLength(3);
    expect(kol(tb, "retning")).toBeGreaterThan(-1);
  });

  it("tomt kolonnevalg (standardsettet) slår ikke sammen", () => {
    expect(reiseAvIValg([])).toBe(false);
    expect(reiseAvIValg(undefined)).toBe(false);
    expect(linjer(bygg(kilde, { valgteKolonner: [], gruppering: "ingen" }).rader)).toHaveLength(3);
  });

  it("uten arbeidslinje i jobben står reisen som vanlig linje (timene forsvinner aldri)", () => {
    const alene: DetaljEksportKilde = {
      ...tom,
      timerader: [timerad({ id: "tur", timer: 0.25, arbeidReiseRetning: "ut" }), timerad({ id: "ot", kortId: "k2", lonnsart: "Overtid", timer: 2 })],
    };
    const tb = bygg(alene, { valgteKolonner: KOL_UTEN_REISE, gruppering: "ingen" });
    expect(linjer(tb.rader)).toHaveLength(2);
    expect(linjer(tb.rader).map((r) => r.celler[kol(tb, "timer")]).sort()).toEqual([0.25, 2]);
  });

  describe("RETUR 2026-12-16: reisen går i den tilstøtende arbeidslinjen (ut → første, retur → siste)", () => {
    const KOL = ["dato", "betegnelse", "fraTid", "tilTid", "timer"];
    const vis = (rader: Timerad[]) => {
      const tb = bygg({ ...tom, timerader: rader }, { valgteKolonner: KOL, gruppering: "ingen" });
      const c = (id: string) => kol(tb, id);
      return linjer(tb.rader).map((r) => [r.celler[c("betegnelse")], r.celler[c("fraTid")], r.celler[c("tilTid")], r.celler[c("timer")]]);
    };

    it("🔴 «Reise» på: reisekolonnen sier «Ja» også på reise ført som arbeidstid (V2 spesifisert)", () => {
      const tb = bygg(
        { ...tom, timerader: [timerad({ id: "tur", fraTid: "07:00", tilTid: "07:04", timer: 0.07, arbeidReiseRetning: "ut" }), timerad({ id: "a", fraTid: "07:04", tilTid: "15:00" })] },
        { valgteKolonner: [...KOL, "reise"], gruppering: "ingen" },
      );
      expect(linjer(tb.rader).map((r) => r.celler[kol(tb, "reise")])).toEqual(["timer.eksport.reiseJa", "timer.eksport.reiseNei"]);
    });

    it("🔴 A ukedag: én linje 07:00–15:00, 7,5 — avrundet, ikke 7.500000000000001", () => {
      expect(
        vis([
          timerad({ id: "tur", fraTid: "07:00", tilTid: "07:04", timer: 0.07, arbeidReiseRetning: "ut" }),
          timerad({ id: "a", fraTid: "07:04", tilTid: "14:56", timer: 7.36 }),
          timerad({ id: "ret", fraTid: "14:56", tilTid: "15:00", timer: 0.07, arbeidReiseRetning: "retur" }),
        ]),
      ).toEqual([["Timelønn", "07:00", "15:00", 7.5]]);
    });

    it("🔴 Ola søndag 06.12: returen går i Overtid-linjen; turen ført som reisetid står for seg", () => {
      expect(
        vis([
          timerad({ id: "tur", dato: "2026-12-06", lonnsart: "Reisetid", fraTid: "07:00", tilTid: "07:05", timer: 0.08, erReise: true, reiseRetning: "ut" }),
          timerad({ id: "a", dato: "2026-12-06", lonnsart: "Overtid 50 %", fraTid: "07:05", tilTid: "14:55", timer: 7.83 }),
          timerad({ id: "ret", dato: "2026-12-06", fraTid: "14:55", tilTid: "15:00", timer: 0.08, arbeidReiseRetning: "retur" }),
        ]),
      ).toEqual([
        ["Reisetid", "07:00", "07:05", 0.08],
        ["Overtid 50 %", "07:05", "15:00", 7.91],
      ]);
    });

    it("🔴 arbeidslinjene i omvendt rekkefølge i kilden: ut i Timelønn, retur i Overtid (sortert på fra-tid)", () => {
      expect(
        vis([
          timerad({ id: "a2", lonnsart: "Overtid 50 %", fraTid: "15:00", tilTid: "17:00", timer: 2 }),
          timerad({ id: "a1", fraTid: "07:00", tilTid: "15:00", timer: 8 }),
          timerad({ id: "tur", fraTid: "06:55", tilTid: "07:00", timer: 0.08, arbeidReiseRetning: "ut" }),
          timerad({ id: "ret", fraTid: "17:00", tilTid: "17:05", timer: 0.08, arbeidReiseRetning: "retur" }),
        ]),
      ).toEqual([
        ["Timelønn", "06:55", "15:00", 8.08],
        ["Overtid 50 %", "15:00", "17:05", 2.08],
      ]);
    });

    it("🔴 C Timelønn + Overtid: turen i Timelønn, returen i Overtid — fra–til henger sammen", () => {
      expect(
        vis([
          timerad({ id: "tur", fraTid: "07:00", tilTid: "07:04", timer: 0.07, arbeidReiseRetning: "ut" }),
          timerad({ id: "a1", fraTid: "07:04", tilTid: "14:30", timer: 7.43 }),
          timerad({ id: "a2", lonnsart: "Overtid 50 %", fraTid: "14:30", tilTid: "16:56", timer: 2.43 }),
          timerad({ id: "ret", fraTid: "16:56", tilTid: "17:00", timer: 0.07, arbeidReiseRetning: "retur" }),
        ]),
      ).toEqual([
        ["Timelønn", "07:00", "14:30", 7.5],
        ["Overtid 50 %", "14:30", "17:00", 2.5],
      ]);
    });
  });

  it("reisen legges aldri i en reise over terskel, selv med samme lønnsart", () => {
    const sammeArt: DetaljEksportKilde = {
      ...tom,
      timerader: [timerad({ id: "tur", timer: 0.25, arbeidReiseRetning: "ut" }), timerad({ id: "over", timer: 1.5, erReise: true, reiseRetning: "retur" })],
    };
    const l = linjer(bygg(sammeArt, { valgteKolonner: ["dato", "betegnelse", "timer"], gruppering: "ingen" }).rader);
    expect(l).toHaveLength(2);
  });

  it("🔴 tur og retur under terskel går begge i timelønnslinjen (ingen timer forsvinner)", () => {
    const begge: DetaljEksportKilde = {
      ...tom,
      timerader: [
        timerad({ id: "tur", fraTid: "06:45", tilTid: "07:00", timer: 0.25, arbeidReiseRetning: "ut" }),
        timerad({ id: "arb", fraTid: "07:00", tilTid: "15:00", timer: 7.5 }),
        timerad({ id: "retur", fraTid: "15:00", tilTid: "15:15", timer: 0.25, arbeidReiseRetning: "retur" }),
      ],
    };
    const tb = bygg(begge, { valgteKolonner: ["dato", "betegnelse", "fraTid", "tilTid", "timer"], gruppering: "ingen" });
    const l = linjer(tb.rader);
    expect(l).toHaveLength(1);
    expect(l[0]!.celler.slice(2, 5)).toEqual(["06:45", "15:15", 8]);
    const total = tb.rader.find((r) => r.art === "total")!;
    expect(total.art === "total" && total.celler[kol(tb, "timer")]).toBe(8);
  });

  it("🔴 RETUR 2 V1: reise over terskel med samme lønnsart som arbeidet står fortsatt som egen linje", () => {
    const k: DetaljEksportKilde = {
      ...tom,
      timerader: [
        timerad({ id: "arb", fraTid: "07:00", tilTid: "15:00", timer: 7.5 }),
        timerad({ id: "over", fraTid: "15:00", tilTid: "16:30", timer: 1.5, erReise: true, reiseRetning: "retur", reiseKjoretidMin: 90 }),
      ],
    };
    const tb = bygg(k, { valgteKolonner: ["dato", "betegnelse", "fraTid", "tilTid", "timer"], gruppering: "ingen" });
    const l = linjer(tb.rader);
    expect(l).toHaveLength(2);
    expect(l.map((r) => r.celler[kol(tb, "timer")]).sort()).toEqual([1.5, 7.5]);
  });

  it("🔴 RETUR 2 V2: en maskin nøstet under reisen under terskel står under den sammenslåtte timelinjen og telles med", () => {
    const k: DetaljEksportKilde = {
      ...tom,
      timerader: [
        timerad({ id: "tur", fraTid: "06:45", tilTid: "07:00", timer: 0.25, arbeidReiseRetning: "ut", maskiner: [maskin("Varebil", 0.25)] }),
        timerad({ id: "arb", fraTid: "07:00", tilTid: "15:00", timer: 7.5 }),
      ],
    };
    const tb = bygg(k, { valgteKolonner: ["dato", "betegnelse", "fraTid", "tilTid", "timer", "maskintimer"], gruppering: "ingen" });
    const l = linjer(tb.rader);
    expect(l).toHaveLength(2);
    expect(l[0]!.art).toBe("post");
    expect(l[0]!.celler[kol(tb, "timer")]).toBe(7.75);
    expect(l[1]!.art).toBe("under");
    expect(l[1]!.celler[kol(tb, "maskintimer")]).toBe(0.25);
    const total = tb.rader.find((r) => r.art === "total")!;
    expect(total.art === "total" && total.celler[kol(tb, "maskintimer")]).toBe(0.25);
  });

  it("reise i en annen jobb slås ikke inn i denne jobben", () => {
    const toJobber: DetaljEksportKilde = { ...tom, timerader: [timerad({ id: "tur", kortId: "k2", timer: 0.25, arbeidReiseRetning: "ut" }), timerad({ id: "arb", timer: 7.5 })] };
    expect(linjer(bygg(toJobber, { valgteKolonner: KOL_UTEN_REISE, gruppering: "ingen" }).rader)).toHaveLength(2);
  });

  it("bryterne: «Reise» alene, over terskel som egen linje", () => {
    expect(REISE_AV_BRYTER).toBe("reise");
    expect(REISE_OVER_TERSKEL_VED_REISE_AV).toBe("egenLinje");
    expect(LINJER_REISE_GRUPPE).toEqual(["reise", "retning", "fraSted", "tilSted", "avstandKm", "kjoretidMin", "reiseKilde"]);
  });
});

describe("Dagssum (Kenneth 2026-12-16: «jeg savner dagens sum når det er flere enn en linje»)", () => {
  const dagssumTekst = (dato: string, timer: number) => `Sum ${dagssumDato(dato)}: ${timer} t`;
  type Sum = Extract<PosterRad, { art: "sum" }>;
  const dagsummer = (tb: ReturnType<typeof bygg>) => tb.rader.filter((r): r is Sum => r.art === "sum" && r.dag === true);
  // Ola 06.12 som i lokaltest: reise 0,08 + arbeid 7,33 + reise 0,08 = 7,49, pluss et tillegg og et utlegg.
  const ola0612: DetaljEksportKilde = {
    ...tom,
    timerader: [
      timerad({ id: "r1", dato: "2026-12-06", lonnsart: "Reise", fraTid: "06:55", tilTid: "07:00", timer: 0.08, erReise: true }),
      timerad({ id: "a", dato: "2026-12-06", fraTid: "07:00", tilTid: "14:20", timer: 7.33 }),
      timerad({ id: "r2", dato: "2026-12-06", lonnsart: "Reise", fraTid: "14:20", tilTid: "14:25", timer: 0.08, erReise: true }),
    ],
    tillegg: [tillegg({ dato: "2026-12-06", antall: 1 })],
    utlegg: [utlegg({ dato: "2026-12-06", belop: 120 })],
  };

  it("🔴 flere timelinjer samme dag: sumlinje rett under dagens linjer, «Sum 06.12: 7,49 t», bare timer (antall og kr tomme)", () => {
    const tb = bygg(ola0612, { dagssumTekst });
    const i = tb.rader.findIndex((r) => r.art === "sum" && r.dag === true);
    expect(i).toBeGreaterThan(0);
    expect(tb.rader[i - 1]!.art === "post" || tb.rader[i - 1]!.art === "under").toBe(true);
    expect(tb.rader.slice(i + 1).some((r) => r.art === "post" || r.art === "under")).toBe(false);
    const d = tb.rader[i] as Sum;
    expect(d.celler[0]).toBe("Sum 06.12: 7.49 t");
    // POST 2026-12-17 (7) A: «Sumlinjen viser timer, ikke antall».
    expect([kol(tb, "timer"), kol(tb, "antall"), kol(tb, "belop")].map((k) => d.celler[k])).toEqual([7.49, null, null]);
  });

  it("🔴 sumlinjen viser dagens Fra/Til med reisen (Kenneth 2026-12-16 «ta med reisen i sum timer linjen»)", () => {
    const tb = bygg(ola0612, { dagssumTekst, valgteKolonner: [...KOL, "tilTid"] });
    const d = dagsummer(tb)[0]!;
    expect([d.celler[kol(tb, "fraTid")], d.celler[kol(tb, "tilTid")]]).toEqual(["06:55", "14:25"]);
  });

  it("🔴 Fra/Til på sumlinjen: linje over midnatt slutter senest; Fra/Til ikke valgt gir ingen celle", () => {
    const natt: DetaljEksportKilde = {
      ...tom,
      timerader: [
        timerad({ id: "a", dato: "2026-12-06", fraTid: "18:00", tilTid: "22:00", timer: 4 }),
        timerad({ id: "b", dato: "2026-12-06", fraTid: "22:00", tilTid: "02:00", timer: 4 }),
      ],
    };
    const tb = bygg(natt, { dagssumTekst, valgteKolonner: [...KOL, "tilTid"] });
    const d = dagsummer(tb)[0]!;
    expect([d.celler[kol(tb, "fraTid")], d.celler[kol(tb, "tilTid")]]).toEqual(["18:00", "02:00"]);
    const uten = bygg(ola0612, { dagssumTekst, valgteKolonner: KOL.filter((k) => k !== "fraTid") });
    expect(kol(uten, "fraTid")).toBe(-1);
    expect(dagsummer(uten)[0]!.celler.filter((c) => typeof c === "string")).toEqual(["Sum 06.12: 7.49 t"]);
  });

  it("🔴 POST 2026-12-17 (7) B: timer fra minuttene (5/60 + 440/60 + 5/60) gir «Sum 06.12: 7.5 t», ikke 7,49", () => {
    const kilde: DetaljEksportKilde = {
      ...tom,
      timerader: [
        timerad({ id: "r1", dato: "2026-12-06", fraTid: "07:00", tilTid: "07:05", timer: 5 / 60 }),
        timerad({ id: "a", dato: "2026-12-06", fraTid: "07:05", tilTid: "14:55", timer: 440 / 60 }),
        timerad({ id: "r2", dato: "2026-12-06", fraTid: "14:55", tilTid: "15:00", timer: 5 / 60 }),
      ],
    };
    const tb = bygg(kilde, { dagssumTekst });
    const d = dagsummer(tb)[0]!;
    expect(d.celler[0]).toBe("Sum 06.12: 7.5 t");
    expect(d.celler[kol(tb, "timer")]).toBe(7.5);
    expect(tb.rader.find((r) => r.art === "total")!.celler[kol(tb, "timer")]).toBe(7.5);
  });

  it("🔴 én linje samme dag gir ingen sumlinje", () => {
    const kilde: DetaljEksportKilde = { ...tom, timerader: [timerad({ dato: "2026-12-06" })] };
    expect(dagsummer(bygg(kilde, { dagssumTekst }))).toEqual([]);
  });

  it("🔴 parameteren av (ingen dagssumTekst) gir ingen sumlinje", () => {
    expect(dagsummer(bygg(ola0612))).toEqual([]);
  });

  it("🔴 to arbeidere og to dager: én sumlinje pr. arbeider og dag med flere linjer", () => {
    const kilde: DetaljEksportKilde = {
      ...tom,
      timerader: [
        timerad({ id: "a1", dato: "2026-12-06", timer: 4 }),
        timerad({ id: "a2", dato: "2026-12-06", fraTid: "12:00", timer: 3 }),
        timerad({ id: "b1", dato: "2026-12-06", ansattId: "u2", ansatt: "Kari", kortId: "k2", timer: 5 }),
        timerad({ id: "c1", dato: "2026-12-07", timer: 2 }),
        timerad({ id: "c2", dato: "2026-12-07", kortId: "k3", fraTid: "14:00", timer: 1 }),
      ],
    };
    expect(dagsummer(bygg(kilde, { dagssumTekst })).map((d) => d.celler[0])).toEqual(["Sum 06.12: 7 t", "Sum 07.12: 3 t"]);
  });

  it("🔴 bare tillegg og utlegg samme dag (Kost + Overtidsmat) gir ingen sumlinje", () => {
    const kari = { ansattId: "u2", ansatt: "Kari", dato: "2026-12-06" };
    const bareTillegg: DetaljEksportKilde = {
      ...tom,
      tillegg: [tillegg({ ...kari, id: "k1", kortId: "a", tillegg: "Kost" }), tillegg({ ...kari, id: "k2", kortId: "b", tillegg: "Overtidsmat" })],
      utlegg: [utlegg({ ...kari, kortId: "c" })],
    };
    expect(dagsummer(bygg(bareTillegg, { dagssumTekst }))).toEqual([]);
  });

  it("🔴 POST 2026-12-17 (7) A: Kari 06.12 (Reisetid 1,00 + Kost 1,0 + Overtidsmat 1,0) har én timelinje → ingen sumlinje; to timelinjer gir den", () => {
    const kari = { ansattId: "u2", ansatt: "Kari", dato: "2026-12-06" };
    const kari0612: DetaljEksportKilde = {
      ...tom,
      timerader: [timerad({ ...kari, id: "r", kortId: "a", lonnsart: "Reisetid", fraTid: "06:00", tilTid: "07:00", timer: 1, erReise: true })],
      tillegg: [tillegg({ ...kari, id: "k1", kortId: "a", tillegg: "Kost", antall: 1 }), tillegg({ ...kari, id: "k2", kortId: "a", tillegg: "Overtidsmat", antall: 1 })],
    };
    expect(dagsummer(bygg(kari0612, { dagssumTekst }))).toEqual([]);
    const toTimelinjer: DetaljEksportKilde = {
      ...kari0612,
      timerader: [...kari0612.timerader, timerad({ ...kari, id: "t", kortId: "a", fraTid: "07:00", tilTid: "15:00", timer: 7.5 })],
    };
    const tb = bygg(toTimelinjer, { dagssumTekst });
    const d = dagsummer(tb);
    expect(d.map((x) => x.celler[0])).toEqual(["Sum 06.12: 8.5 t"]);
    expect(d[0]!.celler[kol(tb, "antall")]).toBeNull();
  });

  it("gruppering «Etter ansatt» summerer dagen på tvers av prosjektene", () => {
    const kilde: DetaljEksportKilde = {
      ...tom,
      timerader: [timerad({ id: "a", dato: "2026-12-06", timer: 4 }), timerad({ id: "b", dato: "2026-12-06", prosjekt: "P2", kortId: "k2", timer: 3 })],
    };
    expect(dagsummer(bygg(kilde, { dagssumTekst, gruppering: "ansatt" })).map((d) => d.celler[0])).toEqual(["Sum 06.12: 7 t"]);
    expect(dagsummer(bygg(kilde, { dagssumTekst, gruppering: "prosjekt" }))).toEqual([]);
  });

  it("dagssumDato og standard", () => {
    expect(dagssumDato("2026-12-06")).toBe("06.12");
    expect(dagssumDato("06.12.2026")).toBe("06.12.2026");
    expect([dagssumPaa(undefined), dagssumPaa(true), dagssumPaa(false)]).toEqual([true, true, false]);
  });
});

/**
 * Oppsett «Linjer» (C) — Kenneth 2026-12-12 «Neste i køen er fakturagrunnlaget «Linjer» (C)-> go»; føringen
 * 2026-12-10: «vi kan benytte to rader for mannskap og maskin -> men vi kan ikke benytte to skillelinjer, og
 * vi kan ikke benytte dato på de to linjene, slik at ddet ser ut som om at det er en egen rad».
 */
import { describe, it, expect } from "vitest";
import { byggLinjerTabell, kategoriSumRader, linjerKolonner, LINJER_UTEN_KOLONNE } from "./linjerTabell";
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
    const tb = bygg({ ...tom, timerader: [timerad({ timer: 6 })] }, { valgteKolonner: ["dato", "timer", "kjoretidMin", "betegnelse"] });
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

/**
 * Del (b): rapportens Detaljer som Poster (Kenneth 2026-12-11 «Ja til begge»; «ja til begge, ingen import
 * leser lønnsfila»). Fasit for status pr. post, grupperingen og kolonne-oversettelsen.
 */
import { describe, it, expect } from "vitest";
import { byggFakturaPoster, statusRang } from "./fakturaPoster";
import { byggPosterTabell, posterKolonner, posterRekkefolgeTilValg, fakturaPosterKolonner, posterCelleTekst, POSTER_UTEN_EGEN_KOLONNE } from "./posterTabell";
import { byggDetaljRader, kundeTimerValgt } from "./timerDetaljRader";
import type { DetaljEksportKilde, TimerKolKey } from "./timerDetaljRader";

type Timerad = DetaljEksportKilde["timerader"][number];
const timerad = (over: Partial<Timerad>): Timerad => ({
  id: "t", kortId: "k1", ansattId: "u1", dato: "2026-12-04", ansatt: "Ola", ansattnr: "7",
  prosjekt: "P1", lonnsart: "Timelønn", lonnsartType: null, satsEnhet: null,
  aktivitet: "Graving", timer: 6, fraTid: "07:00", tilTid: "13:00", beskrivelse: null, radstatus: "attestert",
  erReise: false, reiseRetning: null, fraSted: null, tilSted: null, reiseAvstandM: null, reiseKjoretidMin: null,
  reiseKilde: null, tidKilde: null, normStatus: null, maskiner: [], ...over,
});
const maskin = (navn: string, timer: number, radstatus = "attestert", seddelstatus?: string) => ({
  id: `m-${navn}`, navn, timer, mengde: null, enhet: null, radstatus, seddelstatus, utleieEnhet: null,
});
const tom: DetaljEksportKilde = { timerader: [], maskinUtenTimerad: [], maskinIkkeEksporterbar: [], tillegg: [], utlegg: [] };
const sumTekst = (n: string | null) => (n ? `Sum ${n}` : "Totalt");

describe("Poster — status pr. post", () => {
  it("🔴 blandet status: posten får laveste status og fordeling i timer, laveste først", () => {
    const g = byggFakturaPoster({
      ...tom,
      timerader: [
        timerad({ id: "a", timer: 6 }),
        timerad({ id: "b", lonnsart: "Overtid 50 %", timer: 1.5, radstatus: "pending", seddelstatus: "sent" }),
      ],
    });
    const p = g.grupper[0]!.poster[0]!;
    expect(p.status).toBe("sent");
    expect(p.statusFordeling).toEqual([
      { status: "sent", timer: 1.5 },
      { status: "attestert", timer: 6 },
    ]);
    expect(g.grupper[0]!.ikkeAttestertTimer).toBe(1.5);
    expect(g.ikkeAttestertTimer).toBe(1.5);
  });

  it("🔴 en maskin med annen status enn posten får eget merke; lik status gir ikke", () => {
    const g = byggFakturaPoster({
      ...tom,
      timerader: [timerad({ maskiner: [maskin("Volvo", 6, "pending", "sent"), maskin("Cat", 2)] })],
    });
    const t = byggPosterTabell(g, posterKolonner(["dato", "timer"]), { maskinAlltid: true, sumTekst });
    const under = t.rader.filter((r) => r.art === "under");
    expect(under.map((r) => r.art === "under" && [r.status, r.egetMerke])).toEqual([
      ["sent", true],
      ["attestert", false],
    ]);
  });

  it("rangering: returnert < utkast < sendt < attestert", () => {
    expect(["attestert", "sent", "draft", "returned"].sort((a, b) => statusRang(a) - statusRang(b))).toEqual([
      "returned", "draft", "sent", "attestert",
    ]);
    expect(statusRang("accepted")).toBe(statusRang("attestert"));
  });

  it("🔴 RETUR 1 V2: post med bare tillegg / bare utlegg får tilleggets / utleggets status, ikke reserveverdien", () => {
    const felles = { dato: "2026-12-04", ansatt: "Ola", ansattnr: "7", prosjekt: "P1" };
    const g = byggFakturaPoster({
      ...tom,
      tillegg: [{ ...felles, id: "g", kortId: "kT", ansattId: "u1", tillegg: "Diett", antall: 1, kommentar: null, radstatus: "pending", seddelstatus: "sent" }],
      utlegg: [{ ...felles, id: "u", kortId: "kU", ansattId: "u1", kategori: "Parkering", belop: 50, kommentar: null, seddelstatus: "returned" }],
    });
    const poster = g.grupper[0]!.poster;
    expect(poster.find((p) => Object.keys(p.tillegg).length > 0)!.status).toBe("sent");
    expect(poster.find((p) => p.utlegg !== null)!.status).toBe("returned");
  });

  it("🔴 RETUR 1 V2: timer (attestert) + tillegg (sendt) i samme jobb er blandet, laveste «sent»", () => {
    const g = byggFakturaPoster({
      ...tom,
      timerader: [timerad({})],
      tillegg: [{ id: "g", kortId: "k1", ansattId: "u1", dato: "2026-12-04", ansatt: "Ola", ansattnr: "7", prosjekt: "P1", tillegg: "Diett", antall: 1, kommentar: null, radstatus: "pending", seddelstatus: "sent" }],
    });
    const p = g.grupper[0]!.poster[0]!;
    expect(g.grupper[0]!.poster).toHaveLength(1);
    expect(p.status).toBe("sent");
    expect(p.statusFordeling.map((a) => a.status)).toEqual(["sent", "attestert"]);
  });

  it("post med bare maskin får maskinens status", () => {
    const g = byggFakturaPoster({
      ...tom,
      maskinUtenTimerad: [{ ...maskin("Volvo", 3, "pending", "draft"), dato: "2026-12-04", ansatt: "Ola", ansattnr: "7", prosjekt: "P1" }],
    });
    expect(g.grupper[0]!.poster[0]!.status).toBe("draft");
  });
});

describe("Poster — gruppering etter malen", () => {
  const kilde: DetaljEksportKilde = {
    ...tom,
    timerader: [
      timerad({ id: "1", kortId: "a", ansattId: "u2", ansatt: "Kari", prosjekt: "P2" }),
      timerad({ id: "2", kortId: "b", ansattId: "u1", ansatt: "Ola", prosjekt: "P1", dato: "2026-12-05" }),
      timerad({ id: "3", kortId: "c", ansattId: "u1", ansatt: "Ola", prosjekt: "P2" }),
    ],
  };

  it("🔴 ansatt: én gruppe pr. ansatt, sortert på navn, med sum", () => {
    const g = byggFakturaPoster(kilde, { gruppering: "ansatt" });
    expect(g.grupper.map((x) => [x.navn, x.poster.length, x.sum.timer.Timelønn])).toEqual([
      ["Kari", 1, 6],
      ["Ola", 2, 12],
    ]);
    expect(g.grupper.flatMap((x) => x.poster.map((p) => p.nr))).toEqual([1, 2, 3]);
  });

  it("🔴 ingen: én liste uten navn; tabellen har ingen gruppelinje, bare totalsum", () => {
    const g = byggFakturaPoster(kilde, { gruppering: "ingen" });
    expect(g.grupper).toHaveLength(1);
    expect(g.grupper[0]!.navn).toBe("");
    const t = byggPosterTabell(g, posterKolonner(["dato", "timer"]), { maskinAlltid: true, sumTekst });
    expect(t.rader.map((r) => r.art)).toEqual(["post", "post", "post", "total"]);
  });

  it("prosjekt (standard): grupper = prosjekter, fakturagrunnlaget uendret", () => {
    const g = byggFakturaPoster(kilde);
    expect(g.grupper.map((x) => x.navn)).toEqual(g.prosjekter.map((x) => x.prosjekt));
    expect(g.grupper.map((x) => x.poster.map((p) => p.nr))).toEqual(g.prosjekter.map((x) => x.poster.map((p) => p.nr)));
  });
});

describe("Poster — kolonne-oversettelsen", () => {
  it("🔴 tallblokken står der «Timer» står; Aktivitet blir «Aktivitet / maskin» på sin plass", () => {
    expect(posterKolonner(["ansatt", "aktivitet", "dato", "timer", "beskrivelse"])).toEqual([
      "ansatt", "aktivitetMaskin", "dato", "tall", "beskrivelse",
    ]);
  });

  it("🔴 uten «Timer»: blokken der Lønnsart/Type står; «Aktivitet / maskin» rett foran", () => {
    expect(posterKolonner(["dato", "betegnelse", "prosjekt"])).toEqual(["dato", "aktivitetMaskin", "tall", "prosjekt"]);
  });

  it("🔴 «Timer» vinner over Lønnsart når begge er valgt", () => {
    expect(posterKolonner(["dato", "betegnelse", "prosjekt", "timer"])).toEqual(["dato", "prosjekt", "aktivitetMaskin", "tall"]);
  });

  it("uten timer og lønnsart: blokken etter siste tekstkolonne", () => {
    expect(posterKolonner(["dato", "prosjekt", "maskintimer"])).toEqual(["dato", "prosjekt", "aktivitetMaskin", "tall"]);
  });

  it("🔴 kolonnene uten egen kolonne i Poster faller bort; nummerkolonnene følger valget", () => {
    const valgt: TimerKolKey[] = ["dato", "sitedocNr", ...POSTER_UTEN_EGEN_KOLONNE, "timer", "prosjektnummer"];
    expect(posterKolonner(valgt)).toEqual(["dato", "sitedocNr", "aktivitetMaskin", "tall", "prosjektnummer"]);
  });

  it("🔴 tallblokken: lønnsartene, Maskintimer, tilleggene, Utlegg; intern Maskintimer 0,00 i sum", () => {
    const g = byggFakturaPoster({
      ...tom,
      timerader: [timerad({}), timerad({ id: "b", lonnsart: "Overtid", timer: 1 })],
      tillegg: [{ id: "g", kortId: "k1", ansattId: "u1", dato: "2026-12-04", ansatt: "Ola", ansattnr: "7", prosjekt: "P1", tillegg: "Diett", antall: 1, kommentar: null, radstatus: "attestert" }],
    });
    const t = byggPosterTabell(g, posterKolonner(["dato", "timer"]), { maskinAlltid: true, sumTekst });
    expect(t.kolonner.map((k) => k.id)).toEqual(["dato", "aktivitetMaskin", "lonnsart:Timelønn", "lonnsart:Overtid", "maskintimer", "tillegg:Diett"]);
    const total = t.rader.find((r) => r.art === "total")!;
    expect(total.art === "total" && total.celler).toEqual(["Totalt", "", 6, 1, 0, 1]);
  });

  it("🔴 kunden (maskinAlltid av) uten maskin: ingen Maskintimer-kolonne", () => {
    const g = byggFakturaPoster({ ...tom, timerader: [timerad({})] });
    const t = byggPosterTabell(g, fakturaPosterKolonner(g), { maskinAlltid: false, sumTekst });
    expect(t.kolonner.map((k) => k.id)).toEqual(["dato", "ansatt", "prosjekt", "aktivitetMaskin", "fraTil", "lonnsart:Timelønn"]);
  });

  it("underlinjen har ikke dato, ansatt eller tid; postlinjen bærer feltene", () => {
    const g = byggFakturaPoster({
      ...tom,
      timerader: [timerad({ internProsjektnr: " 4711 ", byggeplass: "Felt A", maskiner: [maskin("Volvo", 2)] })],
    });
    const t = byggPosterTabell(g, posterKolonner(["dato", "ansatt", "ansattnr", "prosjektnummer", "byggeplass", "fraTid", "tilTid", "timer"]), { maskinAlltid: true, sumTekst });
    const [gruppe, post, under] = t.rader;
    expect(gruppe).toEqual({ art: "gruppe", navn: "P1" });
    expect(post!.art === "post" && post!.celler).toEqual(["2026-12-04", "Ola", "7", "4711", "Felt A", "07:00", "13:00", "Graving", 6, null]);
    expect(under!.art === "under" && under!.celler).toEqual(["", "", "", "", "", "", "", "Volvo", null, 2]);
  });
});

describe("Poster — flytting i hodet skriver malens valg", () => {
  it("🔴 tekstkolonnene bytter plass; kolonner uten Poster-kolonne står urørt", () => {
    const valgte: TimerKolKey[] = ["dato", "ansatt", "type", "timer", "mengde", "beskrivelse"];
    // Poster: dato, ansatt, aktivitetMaskin, tall…, beskrivelse → ansatt flyttes foran dato.
    expect(posterRekkefolgeTilValg(valgte, ["ansatt", "dato", "aktivitetMaskin", "lonnsart:Timelønn", "maskintimer", "beskrivelse"]))
      .toEqual(["ansatt", "dato", "type", "aktivitet", "timer", "mengde", "beskrivelse"]);
  });

  it("tallblokken flyttes som «Timer»", () => {
    const valgte: TimerKolKey[] = ["dato", "aktivitet", "timer", "beskrivelse"];
    expect(posterRekkefolgeTilValg(valgte, ["lonnsart:A", "maskintimer", "dato", "aktivitetMaskin", "beskrivelse"]))
      .toEqual(["timer", "dato", "aktivitet", "beskrivelse"]);
  });
});

describe("POST 2026-12-17 (7) C: «Timer» på jobblinjen i kundens postform", () => {
  // Ola 06.12: tur 0,08 + jobb 7,33 + hjem 0,08 (fra minuttene: 5/60 + 440/60 + 5/60) i én jobb.
  const ola: DetaljEksportKilde = {
    ...tom,
    timerader: [
      timerad({ id: "r1", lonnsart: "Reisetid", fraTid: "07:00", tilTid: "07:05", timer: 5 / 60 }),
      timerad({ id: "a", fraTid: "07:05", tilTid: "14:55", timer: 440 / 60, maskiner: [maskin("Volvo", 2)] }),
      timerad({ id: "r2", lonnsart: "Reisetid", fraTid: "14:55", tilTid: "15:00", timer: 5 / 60 }),
    ],
  };

  it("🔴 «Timer» valgt: kolonnen «Timer» rett etter lønnsartene, før Maskintimer; posten og summene har 7,50", () => {
    const g = byggFakturaPoster(ola);
    const t = byggPosterTabell(g, fakturaPosterKolonner(g), { maskinAlltid: false, sumTekst, timerSum: true });
    const ider = t.kolonner.map((k) => k.id);
    expect(ider.slice(ider.indexOf("fraTil") + 1)).toEqual([...g.lonnsarter.map((l) => `lonnsart:${l}`), "timer", "maskintimer"]);
    expect(g.lonnsarter).toHaveLength(2);
    const i = ider.indexOf("timer");
    const post = t.rader.find((r) => r.art === "post")!;
    expect(post.art === "post" && post.celler[i]).toBeCloseTo(7.5, 9);
    expect(posterCelleTekst(t.kolonner[i]!, post.art === "post" ? post.celler[i]! : null, "nb")).toBe("7,50");
    // Maskinens underlinje har ingen timer; ingen ny linje.
    const under = t.rader.filter((r) => r.art === "under");
    expect(under).toHaveLength(1);
    expect(under[0]!.art === "under" && under[0]!.celler[i]).toBeNull();
    const total = t.rader.find((r) => r.art === "total")!;
    expect(total.art === "total" && total.celler[i]).toBeCloseTo(7.5, 9);
  });

  it("🔴 «Timer» ikke valgt: ingen kolonne", () => {
    const g = byggFakturaPoster(ola);
    const t = byggPosterTabell(g, fakturaPosterKolonner(g), { maskinAlltid: false, sumTekst });
    expect(t.kolonner.map((k) => k.id)).not.toContain("timer");
  });

  it("🔴 kundeTimerValgt følger det effektive valget: eksplisitt med/uten «timer», tomt = standardsettet (med timer)", () => {
    const rader = byggDetaljRader(ola, ["timer", "maskin", "tillegg", "utlegg"]);
    expect(kundeTimerValgt(rader, ["dato", "timer"])).toBe(true);
    expect(kundeTimerValgt(rader, ["dato", "ansatt"])).toBe(false);
    expect(kundeTimerValgt(rader, [])).toBe(true);
    expect(kundeTimerValgt(rader, undefined)).toBe(true);
  });
});

describe("RETUR 2026-12-17 (9): «Timer» summerer uavrundede lønnsarter (Ola 06.12 = 7,50, ikke 7,49)", () => {
  // Ola 06.12 på lokaltest: tre lønnsarter i én jobb, 0,0833 + 0,0833 + 7,3333 (vises 0,08 / 0,08 / 7,33).
  const ola: DetaljEksportKilde = {
    ...tom,
    timerader: [
      timerad({ id: "r1", lonnsart: "Reise ut", fraTid: "07:00", tilTid: "07:05", timer: 5 / 60 }),
      timerad({ id: "a", lonnsart: "Timelønn", fraTid: "07:05", tilTid: "14:55", timer: 440 / 60 }),
      timerad({ id: "r2", lonnsart: "Reise hjem", fraTid: "14:55", tilTid: "15:00", timer: 5 / 60 }),
    ],
  };

  it("🔴 postens Timer, prosjektsummen og totalsummen er 7,50; lønnsartcellene og -summene er hver for seg rundet én gang", () => {
    const g = byggFakturaPoster(ola, { gruppering: "prosjekt" });
    expect(g.prosjekter[0]!.poster[0]!.timerTotal).toBe(7.5);
    expect(g.prosjekter[0]!.sum.timerTotal).toBe(7.5);
    expect(g.totalt.timerTotal).toBe(7.5);
    const t = byggPosterTabell(g, fakturaPosterKolonner(g), { maskinAlltid: false, sumTekst, timerSum: true });
    const i = t.kolonner.findIndex((k) => k.id === "timer");
    const tall = (art: string) => t.rader.filter((r) => r.art === art).map((r) => ("celler" in r ? r.celler[i] : undefined));
    expect(tall("post")).toEqual([7.5]);
    expect(tall("sum")).toEqual([7.5]);
    expect(tall("total")).toEqual([7.5]);
    // Lønnsartkolonnenes summer er regnet av uavrundede timer og rundet én gang.
    expect(g.prosjekter[0]!.sum.timer).toEqual({ "Reise ut": 0.08, Timelønn: 7.33, "Reise hjem": 0.08 });
  });
});

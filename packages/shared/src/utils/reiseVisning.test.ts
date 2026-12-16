/**
 * Reisevisning i eksporten — Kenneth 2026-12-16: «Jeg tror valg filtrering i eksport er det viktigste. Ikke selve
 * registreringen. Den trenger ingen endring» · «Arbeid + reisetid = ukenorm».
 */
import { describe, it, expect } from "vitest";
import { lesReiseVisning, medReiseVisning, reiseOverTerskel, type ReiseVisning } from "./reiseVisning";
import { byggFakturaPoster } from "./fakturaPoster";
import { byggLinjerTabell, dagssumDato } from "./linjerTabell";
import type { DetaljEksportKilde } from "./timerDetaljRader";

type Timerad = DetaljEksportKilde["timerader"][number];
const timerad = (over: Partial<Timerad>): Timerad => ({
  id: "t", kortId: "k1", ansattId: "u1", dato: "2026-12-06", ansatt: "Ola", ansattnr: "7",
  prosjekt: "P1", lonnsart: "Timelønn", lonnsartType: null, satsEnhet: null,
  aktivitet: "Graving", timer: 6, fraTid: "07:00", tilTid: "13:00", beskrivelse: null, radstatus: "attestert",
  erReise: false, reiseRetning: null, fraSted: null, tilSted: null, reiseAvstandM: null, reiseKjoretidMin: null,
  reiseKilde: null, tidKilde: null, normStatus: null, maskiner: [], ...over,
});
const tom: DetaljEksportKilde = { timerader: [], maskinUtenTimerad: [], maskinIkkeEksporterbar: [], tillegg: [], utlegg: [] };
const REISETID = { navn: "Reisetid", type: "reise", satsEnhet: null };

// Ola søndag 06.12 som i lokaltest: ut-reisen ført som reisetid, returen som arbeidstid, hele dagen overtid.
const tur = timerad({ id: "tur", lonnsart: "Reisetid", fraTid: "07:00", tilTid: "07:05", timer: 0.08, erReise: true, reiseRetning: "ut", reiseOverTerskel: false });
const arbeid = timerad({ id: "a", lonnsart: "Overtid 50 %", fraTid: "07:05", tilTid: "14:55", timer: 7.33 });
const retur = timerad({ id: "retur", lonnsart: "Timelønn", fraTid: "14:55", tilTid: "15:00", timer: 0.08, arbeidReiseRetning: "retur", reiseOverTerskel: false, reiseLonnsart: REISETID });
const ola: DetaljEksportKilde = { ...tom, timerader: [tur, arbeid, retur] };

const vis = (k: DetaljEksportKilde, v: ReiseVisning) => medReiseVisning(k, v).timerader;
const sum = (rader: readonly Timerad[]) => Math.round(rader.reduce((s, r) => s + r.timer, 0) * 100) / 100;
const tider = (rader: readonly Timerad[]) => rader.map((r) => `${r.fraTid}–${r.tilTid}`);

describe("medReiseVisning — samme registrering, tre visninger", () => {
  it("🔴 «Som registrert» (og utelatt) gir kilden urørt", () => {
    expect(medReiseVisning(ola, "somRegistrert")).toBe(ola);
    expect(medReiseVisning(ola, undefined)).toBe(ola);
  });

  it("🔴 «I arbeidstiden» (V1): begge reisene blir arbeid i arbeidets lønnsart — søndag gir Overtid 50 %", () => {
    const r = vis(ola, "iArbeid");
    expect(r.map((x) => [x.lonnsart, x.erReise])).toEqual([
      ["Overtid 50 %", false],
      ["Overtid 50 %", false],
      ["Overtid 50 %", false],
    ]);
    // Reisemerket følger med, så «Reise» av (vedtak pkt 7) kan slå den inn i arbeidslinjen.
    expect(r.map((x) => x.arbeidReiseRetning ?? null)).toEqual(["ut", null, "retur"]);
    expect(sum(r)).toBe(7.49);
    expect(tider(r)).toEqual(tider(ola.timerader));
  });

  it("🔴 «I arbeidstiden» på en ukedag innenfor normen gir normal lønnsart", () => {
    const ukedag: DetaljEksportKilde = { ...tom, timerader: [tur, { ...arbeid, lonnsart: "Timelønn" }, retur] };
    expect(vis(ukedag, "iArbeid").map((x) => x.lonnsart)).toEqual(["Timelønn", "Timelønn", "Timelønn"]);
  });

  it("🔴 lønnsartskifte midt i dagen: ut-reisen får jobbens første arbeidslinje, returen den siste", () => {
    const skift: DetaljEksportKilde = {
      ...tom,
      timerader: [
        tur,
        timerad({ id: "a1", lonnsart: "Timelønn", fraTid: "07:05", tilTid: "11:00", timer: 3.92 }),
        timerad({ id: "a2", lonnsart: "Overtid 50 %", fraTid: "11:00", tilTid: "14:55", timer: 3.92 }),
        retur,
      ],
    };
    expect(vis(skift, "iArbeid").map((x) => x.lonnsart)).toEqual(["Timelønn", "Timelønn", "Overtid 50 %", "Overtid 50 %"]);
  });

  it("🔴 en annen jobb samme dag, en annen arbeider eller en reise uten jobb brukes aldri som arbeidslinje", () => {
    const annen: DetaljEksportKilde = {
      ...tom,
      timerader: [
        { ...tur, kortId: "k2" },
        arbeid,
        timerad({ id: "kari", ansattId: "u2", ansatt: "Kari", kortId: "k3", lonnsart: "Timelønn" }),
        { ...tur, id: "turKari", ansattId: "u2", ansatt: "Kari", kortId: "k1" },
        { ...tur, id: "utenJobb", kortId: null },
      ],
    };
    const r = vis(annen, "iArbeid");
    expect(r.filter((x) => x.id.startsWith("tur") || x.id === "utenJobb").map((x) => [x.id, x.lonnsart, x.erReise])).toEqual([
      ["tur", "Reisetid", true],
      ["turKari", "Reisetid", true],
      ["utenJobb", "Reisetid", true],
    ]);
  });

  it("🔴 «Eget tillegg» (V2): arbeidstid-reisen blir reise i reise-lønnsarten; arbeidet står uten reisen", () => {
    const r = vis(ola, "egetTillegg");
    expect(r.map((x) => [x.lonnsart, x.erReise, x.reiseRetning])).toEqual([
      ["Reisetid", true, "ut"],
      ["Overtid 50 %", false, null],
      ["Reisetid", true, "retur"],
    ]);
    expect(r[2]!.arbeidReiseRetning).toBeNull();
    expect(r[2]!.lonnsartType).toBe("reise");
    expect(sum(r)).toBe(7.49);
    expect(tider(r)).toEqual(tider(ola.timerader));
  });

  it("🔴 over terskel (V3), ukjent terskel og manglende reise-lønnsart står som registrert", () => {
    const k: DetaljEksportKilde = {
      ...tom,
      timerader: [
        { ...tur, reiseOverTerskel: true },
        arbeid,
        { ...retur, reiseOverTerskel: null },
        { ...retur, id: "utenArt", reiseLonnsart: null },
        { ...retur, id: "over", reiseOverTerskel: true },
      ],
    };
    for (const v of ["iArbeid", "egetTillegg"] as const) {
      const r = vis(k, v);
      expect(r.filter((x) => x.id !== "a" && x.id !== "utenArt").map((x) => x.lonnsart)).toEqual(["Reisetid", "Timelønn", "Timelønn"]);
    }
    expect(vis(k, "egetTillegg").find((x) => x.id === "utenArt")!.lonnsart).toBe("Timelønn");
  });
});

describe("Reisevisning i posten og i «Hver registrering for seg»", () => {
  it("🔴 posten: timene flyttes mellom lønnsartene, summen og fra–til står", () => {
    const post = (v: ReiseVisning) => byggFakturaPoster(medReiseVisning(ola, v)).prosjekter[0]!.poster[0]!;
    expect(post("somRegistrert").timer).toEqual({ Reisetid: 0.08, "Overtid 50 %": 7.33, Timelønn: 0.08 });
    expect(post("iArbeid").timer).toEqual({ "Overtid 50 %": 7.49 });
    expect(post("egetTillegg").timer).toEqual({ Reisetid: 0.16, "Overtid 50 %": 7.33 });
    for (const v of ["somRegistrert", "iArbeid", "egetTillegg"] as const) {
      expect([post(v).fraTid, post(v).tilTid]).toEqual(["07:00", "15:00"]);
    }
  });

  it("🔴 dagssummen er lik i alle tre, med samme Fra/Til", () => {
    const t = (k: string) => k;
    const dag = (v: ReiseVisning) => {
      const tb = byggLinjerTabell(medReiseVisning(ola, v), {
        radTyper: ["timer"], mottaker: "intern", gruppering: "prosjekt",
        valgteKolonner: ["dato", "betegnelse", "fraTid", "tilTid", "timer", "reise"], t,
        sumTekst: (n) => n ?? "Totalt", dagssumTekst: (d, timer) => `Sum ${dagssumDato(d)}: ${timer} t`,
      });
      const kol = (id: string) => tb.kolonner.findIndex((k) => k.id === id);
      const d = tb.rader.find((r) => r.art === "sum" && r.dag === true) as Extract<(typeof tb.rader)[number], { art: "sum" }>;
      return [d.celler[0], d.celler[kol("fraTid")], d.celler[kol("tilTid")]];
    };
    for (const v of ["somRegistrert", "iArbeid", "egetTillegg"] as const) expect(dag(v)).toEqual(["Sum 06.12: 7.49 t", "07:00", "15:00"]);
  });
});

describe("reiseOverTerskel — regelens svar fra snapshotet", () => {
  const snap = (over: Record<string, unknown>) => ({ enhet: "km", terskelMin: 30, terskelM: 50_000, underType: "arbeidstid", overType: "reisetid", kategori: "arbeidstid", ...over });

  it("🔴 regelens svar avgjør: kategori, eller regelKategori når arbeideren overstyrte", () => {
    expect(reiseOverTerskel({ reiseRegel: snap({}) })).toBe(false);
    expect(reiseOverTerskel({ reiseRegel: snap({ kategori: "reisetid" }) })).toBe(true);
    // Ola-turen: regelen sa arbeidstid (under), arbeideren valgte reisetid → fortsatt under terskel.
    expect(reiseOverTerskel({ reiseRegel: snap({ kategori: "reisetid", regelKategori: "arbeidstid" }) })).toBe(false);
  });

  it("🔴 lik under- og over-type: målingen mot terskelen (≥); uten måling eller snapshot ukjent", () => {
    const lik = snap({ overType: "arbeidstid" });
    expect(reiseOverTerskel({ reiseRegel: lik, reiseAvstandM: 49_999 })).toBe(false);
    expect(reiseOverTerskel({ reiseRegel: lik, reiseAvstandM: 50_000 })).toBe(true);
    expect(reiseOverTerskel({ reiseRegel: lik })).toBeNull();
    expect(reiseOverTerskel({ reiseRegel: { ...lik, enhet: "minutter" }, reiseKjoretidMin: 30 })).toBe(true);
    expect(reiseOverTerskel({ reiseRegel: null })).toBeNull();
  });

  it("🔴 lesReiseVisning: utelatt eller ukjent = «Som registrert»", () => {
    expect(lesReiseVisning(undefined)).toBe("somRegistrert");
    expect(lesReiseVisning("tull")).toBe("somRegistrert");
    expect(lesReiseVisning("egetTillegg")).toBe("egetTillegg");
  });
});

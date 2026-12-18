import { describe, it, expect } from "vitest";
import {
  byggDetaljRader,
  kolonnerMedInnhold,
  grupperDetaljRader,
  flatDetaljRader,
  losTimerKolonner,
  medMaskintimerIntern,
  ALLE_RADTYPER,
  TIMER_KOL_KEYS,
  TIMER_KOL_I18N,
  TIMER_KOL_BREDDE,
  TIMER_KOL_KEYS_UTEN_PROSJEKTNUMMER,
  PROSJEKTNUMMER_KOLONNER,
  TIMER_TABELL_STANDARD,
  TIMER_TABELL_KOL,
  TIMER_TABELL_KOL_KEYS,
  timerTabellVerdi,
  type DetaljEksportKilde,
} from "./timerDetaljRader";

function kilde(over: Partial<DetaljEksportKilde> = {}): DetaljEksportKilde {
  return {
    timerader: [],
    maskinUtenTimerad: [],
    maskinIkkeEksporterbar: [],
    tillegg: [],
    utlegg: [],
    ...over,
  };
}

const timerad = (o: Partial<DetaljEksportKilde["timerader"][number]> = {}) => ({
  id: "t1",
  dato: "2026-08-10",
  ansatt: "Ola",
  ansattnr: "104",
  prosjekt: "Kai 12",
  lonnsart: "Normaltid",
  lonnsartType: "ordinaer" as string | null,
  satsEnhet: null as string | null,
  aktivitet: "Graving",
  fraTid: "07:00",
  tilTid: "15:00",
  timer: 7.5,
  beskrivelse: "gravde",
  radstatus: "attestert",
  // LAG 2 D2 — default: vanlig arbeidsrad uten reise-spor.
  erReise: false,
  reiseRetning: null as "ut" | "retur" | null,
  fraSted: null as string | null,
  tilSted: null as string | null,
  reiseAvstandM: null as number | null,
  reiseKjoretidMin: null as number | null,
  reiseKilde: null as "matrise" | "manuell" | null,
  tidKilde: null as "stempel" | "utledet" | "manuell" | null,
  normStatus: null as "server" | "cachet" | "ukjent" | null,
  maskiner: [],
  ...o,
});

describe("byggDetaljRader", () => {
  it("bygger én timerad med nøstet maskin under (begge typer valgt)", () => {
    const rader = byggDetaljRader(
      kilde({
        timerader: [
          timerad({
            maskiner: [
              { id: "m1", navn: "Gravemaskin", timer: 4, mengde: null, enhet: null, radstatus: "attestert", utleieEnhet: null },
            ],
          }),
        ],
      }),
      ALLE_RADTYPER,
    );
    expect(rader.map((r) => r.type)).toEqual(["timer", "maskin"]);
    expect(rader[0]!.timer).toBe(7.5);
    expect(rader[0]!.maskintimer).toBeNull();
    expect(rader[1]!.nivaa).toBe(1);
    expect(rader[1]!.maskinMerke).toBe("noster");
    expect(rader[1]!.maskintimer).toBe(4);
    expect(rader[1]!.timer).toBeNull();
  });

  it("timer avvalgt + maskin valgt: nøstet maskin blir egen normal rad (nivaa 0, merke null)", () => {
    const rader = byggDetaljRader(
      kilde({
        timerader: [
          timerad({
            maskiner: [
              { id: "m1", navn: "Gravemaskin", timer: 4, mengde: null, enhet: null, radstatus: "attestert", utleieEnhet: null },
            ],
          }),
        ],
      }),
      ["maskin"],
    );
    expect(rader).toHaveLength(1);
    expect(rader[0]!.type).toBe("maskin");
    expect(rader[0]!.nivaa).toBe(0);
    expect(rader[0]!.maskinMerke).toBeNull();
    // arver identitet fra sin (skjulte) timerad
    expect(rader[0]!.dato).toBe("2026-08-10");
    expect(rader[0]!.ansatt).toBe("Ola");
    expect(rader[0]!.prosjekt).toBe("Kai 12");
  });

  it("radvalg trekker fra: kun tillegg valgt gir kun tillegg-rader", () => {
    const rader = byggDetaljRader(
      kilde({
        timerader: [timerad()],
        tillegg: [
          { id: "a1", dato: "2026-08-11", ansatt: "Ola", ansattnr: "104", prosjekt: "Kai 12", tillegg: "Diett", antall: 1, kommentar: null, radstatus: "sent" },
        ],
        utlegg: [
          { id: "u1", dato: "2026-08-12", ansatt: "Kari", ansattnr: "117", prosjekt: "Kai 12", kategori: "Parkering", belop: 120, kommentar: null, seddelstatus: "sent" },
        ],
      }),
      ["tillegg"],
    );
    expect(rader.map((r) => r.type)).toEqual(["tillegg"]);
    expect(rader[0]!.antall).toBe(1);
  });

  it("er kronologisk på tvers av typer (dato asc), stabil innen dato", () => {
    const rader = byggDetaljRader(
      kilde({
        timerader: [timerad({ id: "t2", dato: "2026-08-15" })],
        tillegg: [
          { id: "a1", dato: "2026-08-10", ansatt: "Ola", ansattnr: "104", prosjekt: "Kai 12", tillegg: "Diett", antall: 1, kommentar: null, radstatus: "sent" },
        ],
        utlegg: [
          { id: "u1", dato: "2026-08-12", ansatt: "Kari", ansattnr: "117", prosjekt: "Kai 12", kategori: "Parkering", belop: 120, kommentar: null, seddelstatus: "sent" },
        ],
      }),
      ALLE_RADTYPER,
    );
    expect(rader.map((r) => r.dato)).toEqual(["2026-08-10", "2026-08-12", "2026-08-15"]);
    expect(rader.map((r) => r.type)).toEqual(["tillegg", "utlegg", "timer"]);
  });

  it("holder timerad + nøstet maskin samlet selv når en annen type deler dato", () => {
    const rader = byggDetaljRader(
      kilde({
        timerader: [
          timerad({
            dato: "2026-08-10",
            maskiner: [{ id: "m1", navn: "Gravemaskin", timer: 4, mengde: 100, enhet: "m3", radstatus: "attestert", utleieEnhet: null }],
          }),
        ],
        utlegg: [
          { id: "u1", dato: "2026-08-10", ansatt: "Kari", ansattnr: "117", prosjekt: "Kai 12", kategori: "Parkering", belop: 120, kommentar: null, seddelstatus: "sent" },
        ],
      }),
      ALLE_RADTYPER,
    );
    // timer-blokka (timer + maskin) kommer før utlegg (kildens rekkefølge), og maskin er rett under sin timerad
    expect(rader.map((r) => r.type)).toEqual(["timer", "maskin", "utlegg"]);
  });

  it("løse maskiner vises kun når maskin er valgt, med riktig merke", () => {
    const k = kilde({
      maskinUtenTimerad: [
        { id: "m2", navn: "Hjullaster", timer: 2, mengde: null, enhet: null, radstatus: "sent", utleieEnhet: null, dato: "2026-08-09", ansatt: "Per", ansattnr: "9", prosjekt: "Kai 12" },
      ],
      maskinIkkeEksporterbar: [
        { id: "m3", navn: "Dumper", timer: 3, mengde: null, enhet: null, radstatus: "sent", utleieEnhet: null, dato: "2026-08-09", ansatt: "Per", ansattnr: "9", prosjekt: "Kai 12" },
      ],
    });
    expect(byggDetaljRader(k, ["timer"])).toHaveLength(0);
    const rader = byggDetaljRader(k, ["maskin"]);
    expect(rader.map((r) => r.maskinMerke)).toEqual(["utenTimerad", "ikkeEksporterbar"]);
  });
});

describe("byggDetaljRader — maskin foldet inn på timeraden (maskin.md § faktureringsenheten)", () => {
  const timeMaskin = { id: "m1", navn: "Volvo EC220E", timer: 7.5, mengde: 100, enhet: "m3", radstatus: "attestert", utleieEnhet: "time" };
  const doegnMaskin = { id: "m2", navn: "Heatwork", timer: 24, mengde: null, enhet: null, radstatus: "attestert", utleieEnhet: "doegn" };
  const ukjentMaskin = { id: "m3", navn: "Aggregat", timer: 8, mengde: null, enhet: null, radstatus: "attestert", utleieEnhet: null };

  it("utleieEnhet=time → maskintimene foldes inn PÅ timeraden (ingen egen linje)", () => {
    const rader = byggDetaljRader(
      kilde({ timerader: [timerad({ maskiner: [timeMaskin] })] }),
      ALLE_RADTYPER,
    );
    // Kun ÉN rad (timeraden) — maskinen har ingen egen linje.
    expect(rader.map((r) => r.type)).toEqual(["timer"]);
    expect(rader[0]!.timer).toBe(7.5); // operatørens arbeidstimer
    expect(rader[0]!.maskintimer).toBe(7.5); // maskintimene på samme linje
    expect(rader[0]!.mengde).toBe(100); // mengde foldet inn (én maskin)
    expect(rader[0]!.enhet).toBe("m3");
    expect(rader[0]!.maskinnavn).toBe("Volvo EC220E"); // identiteten bevart
  });

  it("NEGATIV KONTROLL: utleieEnhet=doegn → egen nøstet linje, folder IKKE", () => {
    const rader = byggDetaljRader(
      kilde({ timerader: [timerad({ maskiner: [doegnMaskin] })] }),
      ALLE_RADTYPER,
    );
    expect(rader.map((r) => r.type)).toEqual(["timer", "maskin"]);
    expect(rader[0]!.maskintimer).toBeNull(); // ikke foldet inn
    expect(rader[0]!.maskinnavn).toBeNull();
    expect(rader[1]!.nivaa).toBe(1);
    expect(rader[1]!.maskinMerke).toBe("noster");
    expect(rader[1]!.maskintimer).toBe(24);
  });

  it("NEGATIV KONTROLL: utleieEnhet=null (ukjent) → ALDRI gjettet, egen nøstet linje", () => {
    const rader = byggDetaljRader(
      kilde({ timerader: [timerad({ maskiner: [ukjentMaskin] })] }),
      ALLE_RADTYPER,
    );
    expect(rader.map((r) => r.type)).toEqual(["timer", "maskin"]);
    expect(rader[0]!.maskintimer).toBeNull();
    expect(rader[1]!.nivaa).toBe(1);
  });

  it("blandet: time-maskin foldes, døgn-maskin på egen linje samtidig", () => {
    const rader = byggDetaljRader(
      kilde({ timerader: [timerad({ maskiner: [timeMaskin, doegnMaskin] })] }),
      ALLE_RADTYPER,
    );
    expect(rader.map((r) => r.type)).toEqual(["timer", "maskin"]);
    expect(rader[0]!.maskintimer).toBe(7.5); // kun time-maskinen
    expect(rader[0]!.maskinnavn).toBe("Volvo EC220E");
    expect(rader[1]!.betegnelse).toBe("Heatwork"); // døgn-maskinen står alene
  });

  it("flere time-maskiner: maskintimer summeres, mengde blir tom (tvetydig), begge navn med", () => {
    const rader = byggDetaljRader(
      kilde({
        timerader: [
          timerad({
            maskiner: [
              timeMaskin,
              { id: "m4", navn: "CAT 320", timer: 5, mengde: 50, enhet: "m3", radstatus: "attestert", utleieEnhet: "time" },
            ],
          }),
        ],
      }),
      ALLE_RADTYPER,
    );
    expect(rader.map((r) => r.type)).toEqual(["timer"]);
    expect(rader[0]!.maskintimer).toBe(12.5);
    expect(rader[0]!.mengde).toBeNull(); // to maskiner → tvetydig sum
    expect(rader[0]!.maskinnavn).toBe("Volvo EC220E, CAT 320");
  });

  it("time-maskin, men maskin-radtype avvalgt → ingen maskininfo på timeraden", () => {
    const rader = byggDetaljRader(
      kilde({ timerader: [timerad({ maskiner: [timeMaskin] })] }),
      ["timer"],
    );
    expect(rader.map((r) => r.type)).toEqual(["timer"]);
    expect(rader[0]!.maskintimer).toBeNull();
    expect(rader[0]!.maskinnavn).toBeNull();
  });

  it("timer avvalgt + maskin valgt: time-maskinen blir egen rad (timeraden finnes ikke å folde inn på)", () => {
    const rader = byggDetaljRader(
      kilde({ timerader: [timerad({ maskiner: [timeMaskin] })] }),
      ["maskin"],
    );
    expect(rader).toHaveLength(1);
    expect(rader[0]!.type).toBe("maskin");
    expect(rader[0]!.nivaa).toBe(0);
    expect(rader[0]!.maskintimer).toBe(7.5);
  });
});

describe("kolonnerMedInnhold", () => {
  it("kun timer-rader → belop/antall/mengde/enhet tomme", () => {
    const rader = byggDetaljRader(kilde({ timerader: [timerad({ maskiner: [] })] }), ["timer"]);
    const kol = kolonnerMedInnhold(rader);
    expect(kol.timer).toBe(true);
    expect(kol.aktivitet).toBe(true);
    expect(kol.beskrivelse).toBe(true);
    expect(kol.belop).toBe(false);
    expect(kol.antall).toBe(false);
    expect(kol.maskintimer).toBe(false);
    expect(kol.mengde).toBe(false);
    expect(kol.enhet).toBe(false);
    expect(kol.fraTid).toBe(true);
    expect(kol.tilTid).toBe(true);
  });

  it("klokkeslett lander på timer-raden, er null på tillegg/utlegg/maskin", () => {
    const rader = byggDetaljRader(
      kilde({
        timerader: [
          timerad({
            maskiner: [
              { id: "m1", navn: "Gravemaskin", timer: 4, mengde: null, enhet: null, radstatus: "attestert", utleieEnhet: null },
            ],
          }),
        ],
        tillegg: [
          { id: "a1", dato: "2026-08-10", ansatt: "Ola", ansattnr: "104", prosjekt: "Kai 12", tillegg: "Diett", antall: 1, kommentar: null, radstatus: "sent" },
        ],
      }),
      ["timer", "maskin", "tillegg"],
    );
    const timerRad = rader.find((r) => r.type === "timer");
    expect(timerRad?.fraTid).toBe("07:00");
    expect(timerRad?.tilTid).toBe("15:00");
    // maskin nøstet under timeraden bærer ikke klokkeslett (det er arbeidsradens)
    expect(rader.find((r) => r.type === "maskin")?.fraTid).toBeNull();
    expect(rader.find((r) => r.type === "tillegg")?.tilTid).toBeNull();
  });
});

describe("grupperDetaljRader (fase 4)", () => {
  // Radsett med to ansatte på to prosjekter, tvers-flettet, + en nøstet maskin.
  const rader = byggDetaljRader(
    kilde({
      timerader: [
        timerad({ id: "t1", dato: "2026-08-10", ansatt: "Ola", prosjekt: "Kai 12", timer: 7.5,
          maskiner: [{ id: "m1", navn: "Gravemaskin", timer: 4, mengde: null, enhet: null, radstatus: "attestert", utleieEnhet: null }] }),
        timerad({ id: "t2", dato: "2026-08-11", ansatt: "Kari", prosjekt: "Bru 3", timer: 8 }),
        timerad({ id: "t3", dato: "2026-08-12", ansatt: "Ola", prosjekt: "Bru 3", timer: 5 }),
      ],
    }),
    ALLE_RADTYPER,
  );

  it("gruppering «ingen» → én gruppe uten overskrift, rekkefølge uendret", () => {
    const g = grupperDetaljRader(rader, "ingen");
    expect(g).toHaveLength(1);
    expect(g[0]!.overskrift).toBeNull();
    expect(g[0]!.rader).toBe(rader);
    // Subtotal = sum over alle timer-rader (maskin bidrar ikke til timer).
    expect(g[0]!.subtotal.timer).toBe(20.5);
    expect(g[0]!.subtotal.maskintimer).toBe(4);
  });

  it("gruppering «ansatt» → bøtter sortert på navn, nøstet maskin følger sin timerad", () => {
    const g = grupperDetaljRader(rader, "ansatt");
    expect(g.map((x) => x.overskrift)).toEqual(["Kari", "Ola"]);
    const ola = g.find((x) => x.overskrift === "Ola")!;
    // Ola: timerad+maskin (10.) og timerad (12.) → 3 rader, maskin rett etter sin timerad.
    expect(ola.rader.map((r) => r.type)).toEqual(["timer", "maskin", "timer"]);
    expect(ola.subtotal.timer).toBe(12.5);
    expect(ola.subtotal.maskintimer).toBe(4);
    expect(g.find((x) => x.overskrift === "Kari")!.subtotal.timer).toBe(8);
  });

  it("gruppering «prosjekt» → bøtter på prosjekt; subtotal.antall/belop null når fraværende", () => {
    const g = grupperDetaljRader(rader, "prosjekt");
    expect(g.map((x) => x.overskrift)).toEqual(["Bru 3", "Kai 12"]);
    const bru = g.find((x) => x.overskrift === "Bru 3")!;
    expect(bru.subtotal.timer).toBe(13); // Kari 8 + Ola 5
    expect(bru.subtotal.antall).toBeNull(); // ingen tillegg
    expect(bru.subtotal.belop).toBeNull(); // ingen utlegg
  });

  it("grand total = sum av gruppe-subtotaler (ingen dobbelttelling)", () => {
    const g = grupperDetaljRader(rader, "prosjekt");
    const grand = g.reduce((s, x) => s + (x.subtotal.timer ?? 0), 0);
    expect(grand).toBe(20.5);
  });
});

describe("flatDetaljRader (virtualiserings-flate)", () => {
  const rader = byggDetaljRader(
    kilde({
      timerader: [
        timerad({ id: "t1", dato: "2026-08-10", ansatt: "Ola", prosjekt: "Kai 12", timer: 7.5,
          maskiner: [{ id: "m1", navn: "Gravemaskin", timer: 4, mengde: null, enhet: null, radstatus: "attestert", utleieEnhet: null }] }),
        timerad({ id: "t2", dato: "2026-08-11", ansatt: "Kari", prosjekt: "Bru 3", timer: 8 }),
        timerad({ id: "t3", dato: "2026-08-12", ansatt: "Ola", prosjekt: "Bru 3", timer: 5 }),
      ],
    }),
    ALLE_RADTYPER,
  );

  it("«ingen» → kun rad-er + én avsluttende grandtotal (verken header eller subtotal)", () => {
    const flate = flatDetaljRader(grupperDetaljRader(rader, "ingen"));
    expect(flate.filter((r) => r.kind === "header")).toHaveLength(0);
    expect(flate.filter((r) => r.kind === "subtotal")).toHaveLength(0);
    const grand = flate.filter((r) => r.kind === "grandtotal");
    expect(grand).toHaveLength(1);
    expect(flate.at(-1)!.kind).toBe("grandtotal");
    // 4 rader (t1 + nøstet maskin + t2 + t3) + grandtotal.
    expect(flate).toHaveLength(5);
    if (grand[0]!.kind === "grandtotal") expect(grand[0]!.subtotal.timer).toBe(20.5);
  });

  it("«ansatt» → header + rader + subtotal pr. gruppe, så én grandtotal til slutt", () => {
    const flate = flatDetaljRader(grupperDetaljRader(rader, "ansatt"));
    // 2 headere (Kari, Ola), 2 subtotaler, 1 grandtotal, 4 rader = 9.
    expect(flate.filter((r) => r.kind === "header").map((r) => r.kind === "header" && r.overskrift))
      .toEqual(["Kari", "Ola"]);
    expect(flate.filter((r) => r.kind === "subtotal")).toHaveLength(2);
    expect(flate.filter((r) => r.kind === "grandtotal")).toHaveLength(1);
    expect(flate.at(-1)!.kind).toBe("grandtotal");
    // Rekkefølge innen Ola-gruppen: header → timer → maskin → timer → subtotal.
    const olaHeader = flate.findIndex((r) => r.kind === "header" && r.overskrift === "Ola");
    expect(flate[olaHeader + 1]!.kind).toBe("rad");
    expect(flate[olaHeader + 4]!.kind).toBe("subtotal");
  });

  it("tomt radsett → kun grandtotal med null-summer", () => {
    const flate = flatDetaljRader(grupperDetaljRader([], "ingen"));
    expect(flate).toHaveLength(1);
    expect(flate[0]!.kind).toBe("grandtotal");
    if (flate[0]!.kind === "grandtotal") expect(flate[0]!.subtotal.timer).toBeNull();
  });
});

describe("medMaskintimerIntern (vedtak 2026-12-11)", () => {
  it("🔴 intern: etter «timer», ellers sist; finnes den, uendret; ekstern uendret", () => {
    expect(medMaskintimerIntern(["dato", "timer", "belop"], "intern")).toEqual(["dato", "timer", "maskintimer", "belop"]);
    expect(medMaskintimerIntern(["dato"], "intern")).toEqual(["dato", "maskintimer"]);
    expect(medMaskintimerIntern(["maskintimer", "dato"], "intern")).toEqual(["maskintimer", "dato"]);
    expect(medMaskintimerIntern(["dato", "timer"], "ekstern")).toEqual(["dato", "timer"]);
  });
});

describe("losTimerKolonner (flateparitet — ÉN sannhet for skjerm/PDF/Excel)", () => {
  const rader = byggDetaljRader(kilde({ timerader: [timerad()] }), ALLE_RADTYPER);

  it("config satt → ordrett brukervalg i valgt rekkefølge (ingen drop-tom)", () => {
    // «mengde» har ingen data på en ren timerad, men er eksplisitt valgt → skal STÅ (B1).
    // Vedtak 2026-12-11: intern får «maskintimer» rett etter «timer» også når den ikke er valgt.
    expect(losTimerKolonner(rader, "intern", ["prosjekt", "dato", "timer", "mengde"])).toEqual([
      "prosjekt",
      "dato",
      "timer",
      "maskintimer",
      "mengde",
    ]);
  });

  it("ekstern VINNER over kolonnevalget: ansattnr/status filtreres bort strukturelt", () => {
    const valgt = ["dato", "ansattnr", "ansatt", "status", "timer"];
    expect(losTimerKolonner(rader, "ekstern", valgt)).toEqual(["dato", "ansatt", "timer"]);
    // Intern beholder dem (samme brukervalg), pluss maskintimer (vedtak 2026-12-11).
    expect(losTimerKolonner(rader, "intern", valgt)).toEqual([...valgt, "maskintimer"]);
  });

  it("ukjente nøkler i config filtreres bort (relikvi fra annen form)", () => {
    expect(losTimerKolonner(rader, "ekstern", ["dato", "finnesikke", "timer"])).toEqual([
      "dato",
      "timer",
    ]);
  });

  it("tom/utelatt config → dynamisk standardsett (intern: med ansattnr + status)", () => {
    const koler = losTimerKolonner(rader, "intern", []);
    expect(koler.slice(0, 6)).toEqual([
      "dato",
      "ansatt",
      "ansattnr",
      "prosjekt",
      "type",
      "betegnelse",
    ]);
    expect(koler).toContain("status");
    // Tomme kolonner (ingen tillegg/utlegg-data) droppes i dynamisk modus. Maskintimer står for
    // intern uansett (vedtak 2026-12-11); ekstern dropper den som før.
    expect(koler).toContain("maskintimer");
    expect(losTimerKolonner(rader, "ekstern", [])).not.toContain("maskintimer");
    expect(koler).not.toContain("belop");
  });

  it("tom config + ekstern → ansattnr/status utelatt fra standardsettet", () => {
    const koler = losTimerKolonner(rader, "ekstern", []);
    expect(koler).not.toContain("ansattnr");
    expect(koler).not.toContain("status");
    expect(koler).toContain("ansatt");
  });
});

/* ------------------------------------------------------------------ */
/*  LAG 2 D2 — reise-sporet i detaljeksporten                          */
/* ------------------------------------------------------------------ */

const reiserad = (o: Partial<DetaljEksportKilde["timerader"][number]> = {}) =>
  timerad({
    id: "reise-ut",
    lonnsart: "Reise til prosjekt",
    aktivitet: "Reise",
    erReise: true,
    reiseRetning: "ut",
    fraSted: "Kontor Narvik",
    tilSted: "Grønnåsen",
    reiseAvstandM: 42000,
    reiseKjoretidMin: 48,
    reiseKilde: "matrise",
    tidKilde: "utledet",
    normStatus: "server",
    ...o,
  });

describe("LAG 2 D2 — reise-spor følger raden til detaljeksport", () => {
  it("reise-feltene flyter gjennom byggDetaljRader på timeraden", () => {
    const rader = byggDetaljRader(
      kilde({ timerader: [reiserad()] }),
      ALLE_RADTYPER,
    );
    const rad = rader[0]!;
    expect(rad.type).toBe("timer");
    expect(rad.erReise).toBe(true);
    expect(rad.reiseRetning).toBe("ut");
    expect(rad.fraSted).toBe("Kontor Narvik");
    expect(rad.tilSted).toBe("Grønnåsen");
    expect(rad.reiseAvstandM).toBe(42000);
    expect(rad.reiseKjoretidMin).toBe(48);
    expect(rad.reiseKilde).toBe("matrise");
    expect(rad.tidKilde).toBe("utledet");
    expect(rad.normStatus).toBe("server");
  });

  it("ikke-timer-rader bærer null reise-felt (type-fremmed)", () => {
    const rader = byggDetaljRader(
      kilde({
        tillegg: [
          {
            id: "x1", dato: "2026-08-10", ansatt: "Ola", ansattnr: "104",
            prosjekt: "Kai 12", tillegg: "Diett", antall: 1,
            kommentar: null, radstatus: "attestert",
          },
        ],
      }),
      ALLE_RADTYPER,
    );
    const rad = rader[0]!;
    expect(rad.type).toBe("tillegg");
    expect(rad.erReise).toBeNull();
    expect(rad.reiseRetning).toBeNull();
  });

  // GATE 1(a): en matrise-reise-rad UTEN km (gammel backfill-rad, ingen etappe)
  // skal ikke gi en avstandKm-kolonne — ingen fabrikkert «0 km». «Reise: Ja» står
  // likevel. Dette er stille-tomhet-ærlighet: tomt felt ≠ et tall.
  it("matrise-reise uten km gir INGEN avstandKm-kolonne, men reise vises", () => {
    const rader = byggDetaljRader(
      kilde({ timerader: [reiserad({ reiseAvstandM: null, reiseKjoretidMin: null })] }),
      ALLE_RADTYPER,
    );
    const innhold = kolonnerMedInnhold(rader);
    expect(innhold.reise).toBe(true);
    expect(innhold.avstandKm).toBe(false);
    expect(innhold.kjoretidMin).toBe(false);
    const koler = losTimerKolonner(rader, "intern", []);
    expect(koler).toContain("reise");
    expect(koler).not.toContain("avstandKm");
    expect(koler).not.toContain("kjoretidMin");
  });

  it("avstandKm-kolonnen vises når en reise-rad har avstand", () => {
    const rader = byggDetaljRader(
      kilde({ timerader: [reiserad()] }),
      ALLE_RADTYPER,
    );
    expect(kolonnerMedInnhold(rader).avstandKm).toBe(true);
    expect(losTimerKolonner(rader, "intern", [])).toContain("avstandKm");
  });

  it("en ren arbeidsliste (ingen reise) får INGEN reise-kolonner — uendret eksport", () => {
    const rader = byggDetaljRader(kilde({ timerader: [timerad()] }), ALLE_RADTYPER);
    const koler = losTimerKolonner(rader, "intern", []);
    for (const k of ["reise", "retning", "fraSted", "tilSted", "avstandKm", "kjoretidMin", "reiseKilde", "tidKilde", "normStatus"]) {
      expect(koler).not.toContain(k);
    }
  });

  it("proveniens-kolonnene (kilde/tidKilde/normStatus) strippes for EKSTERN mottaker", () => {
    const rader = byggDetaljRader(kilde({ timerader: [reiserad()] }), ALLE_RADTYPER);
    const intern = losTimerKolonner(rader, "intern", []);
    const ekstern = losTimerKolonner(rader, "ekstern", []);
    expect(intern).toContain("reiseKilde");
    expect(intern).toContain("tidKilde");
    expect(intern).toContain("normStatus");
    expect(ekstern).not.toContain("reiseKilde");
    expect(ekstern).not.toContain("tidKilde");
    expect(ekstern).not.toContain("normStatus");
    // fra/til-sted + avstand er IKKE proveniens → beholdes for byggherre.
    expect(ekstern).toContain("fraSted");
    expect(ekstern).toContain("avstandKm");
  });

  it("lonnsartType/satsEnhet vises kun ved ikke-ordinær type / sats-enhet", () => {
    // Ren ordinær liste → ingen av dem.
    const vanlig = byggDetaljRader(kilde({ timerader: [timerad()] }), ALLE_RADTYPER);
    expect(losTimerKolonner(vanlig, "intern", [])).not.toContain("lonnsartType");
    expect(losTimerKolonner(vanlig, "intern", [])).not.toContain("satsEnhet");
    // Km-art (satsEnhet per_km) → begge vises.
    const km = byggDetaljRader(
      kilde({ timerader: [timerad({ lonnsartType: "diett", satsEnhet: "per_km" })] }),
      ALLE_RADTYPER,
    );
    expect(losTimerKolonner(km, "intern", [])).toContain("lonnsartType");
    expect(losTimerKolonner(km, "intern", [])).toContain("satsEnhet");
  });
});

/* ------------------------------------------------------------------ */
/*  T13 (tillegg-utlegg-prosjektkort-spec § 9, B8) — byggeplass og     */
/*  underprosjekt følger ALLE radtyper til detaljeksporten             */
/* ------------------------------------------------------------------ */

describe("T13 — byggeplass/underprosjekt på alle radtyper (B8)", () => {
  const sted = { byggeplass: "Blokk A", underprosjekt: "1001 · Fundament" };
  const fullKilde = kilde({
    timerader: [
      timerad({
        ...sted,
        maskiner: [
          { id: "m1", navn: "Graver", timer: 2, mengde: null, enhet: null, radstatus: "attestert", utleieEnhet: "doegn", ...sted },
        ],
      }),
    ],
    maskinUtenTimerad: [
      { id: "m2", navn: "Dumper", timer: 1, mengde: null, enhet: null, radstatus: "attestert", utleieEnhet: null, dato: "2026-08-10", ansatt: "Ola", ansattnr: "104", prosjekt: "Kai 12", ...sted },
    ],
    tillegg: [
      { id: "ti1", dato: "2026-08-10", ansatt: "Ola", ansattnr: "104", prosjekt: "Kai 12", tillegg: "Smuss", antall: 1, kommentar: null, radstatus: "attestert", ...sted },
    ],
    utlegg: [
      { id: "u1", dato: "2026-08-10", ansatt: "Ola", ansattnr: "104", prosjekt: "Kai 12", kategori: "Parkering", belop: 50, kommentar: null, seddelstatus: "attestert", ...sted },
    ],
  });

  it("hver radtype bærer byggeplass og underprosjekt", () => {
    const rader = byggDetaljRader(fullKilde, ALLE_RADTYPER);
    expect(rader.map((r) => r.type).sort()).toEqual(["maskin", "maskin", "tillegg", "timer", "utlegg"]);
    for (const r of rader) {
      expect(r.byggeplass).toBe("Blokk A");
      expect(r.underprosjekt).toBe("1001 · Fundament");
    }
  });

  it("kilde uten feltene (eldre API) gir null, ikke undefined", () => {
    const rader = byggDetaljRader(
      kilde({
        tillegg: [
          { id: "ti1", dato: "2026-08-10", ansatt: "Ola", ansattnr: "104", prosjekt: "Kai 12", tillegg: "Smuss", antall: 1, kommentar: null, radstatus: "attestert" },
        ],
      }),
      ALLE_RADTYPER,
    );
    expect(rader[0]!.byggeplass).toBeNull();
    expect(rader[0]!.underprosjekt).toBeNull();
  });

  it("kolonnene finnes og vises i dynamisk modus kun når de har innhold, også for ekstern", () => {
    expect(TIMER_KOL_KEYS).toContain("byggeplass");
    expect(TIMER_KOL_KEYS).toContain("underprosjekt");
    const med = byggDetaljRader(fullKilde, ALLE_RADTYPER);
    for (const m of ["intern", "ekstern"] as const) {
      const koler = losTimerKolonner(med, m, []);
      expect(koler.indexOf("byggeplass")).toBe(koler.indexOf("prosjekt") + 1);
      expect(koler.indexOf("underprosjekt")).toBe(koler.indexOf("prosjekt") + 2);
    }
    // Negativkontroll: rader uten sted → kolonnene droppes (vanlig timeliste uendret).
    const uten = byggDetaljRader(kilde({ timerader: [timerad()] }), ALLE_RADTYPER);
    expect(losTimerKolonner(uten, "intern", [])).not.toContain("byggeplass");
    expect(losTimerKolonner(uten, "intern", [])).not.toContain("underprosjekt");
  });

  it("i18n-nøkkel og bredde finnes for begge kolonnene", () => {
    expect(TIMER_KOL_I18N.byggeplass).toBe("kolByggeplass");
    expect(TIMER_KOL_I18N.underprosjekt).toBe("kolUnderprosjekt");
    expect(TIMER_KOL_BREDDE.byggeplass.excel).toBeGreaterThan(0);
    expect(TIMER_KOL_BREDDE.underprosjekt.excel).toBeGreaterThan(0);
  });
});

/**
 * RETUR 2 fix/prosjektnr-uten-sd (Kenneth 2026-12-10: «kan vi gjøre det valgfritt å vise prosjektnummer,
 * eksternt/internt sd-»). Tre valgfrie kolonner — av som standard, hver med sitt felt.
 */
describe("RETUR 2 — prosjektnumrene er valgfrie kolonner", () => {
  const NUMRE = { internProsjektnr: " 1001 ", eksternProsjektnr: "BH-9", sitedocNr: "SD-20260101-0001" };
  const NOKLER = ["prosjektnummer", "eksterntProsjektnr", "sitedocNr"] as const;

  it("🔴 radene bærer de tre numrene (trimmet), også tillegg og utlegg", () => {
    const rader = byggDetaljRader(
      kilde({
        timerader: [timerad(NUMRE)],
        tillegg: [{ id: "a1", dato: "2026-08-11", ansatt: "Ola", ansattnr: "104", prosjekt: "Kai 12", tillegg: "Diett", antall: 1, kommentar: null, radstatus: "sent", ...NUMRE }],
        utlegg: [{ id: "u1", dato: "2026-08-12", ansatt: "Kari", ansattnr: "117", prosjekt: "Kai 12", kategori: "Parkering", belop: 120, kommentar: null, seddelstatus: "sent", ...NUMRE }],
      }),
      ALLE_RADTYPER,
    );
    for (const r of rader) {
      expect([r.internProsjektnr, r.eksternProsjektnr, r.sitedocNr]).toEqual(["1001", "BH-9", "SD-20260101-0001"]);
    }
  });

  it("🔴 standard (dynamisk sett uten valg): ingen av de tre, selv når radene har numrene", () => {
    const rader = byggDetaljRader(kilde({ timerader: [timerad(NUMRE)] }), ALLE_RADTYPER);
    const k = losTimerKolonner(rader, "intern", null);
    for (const n of NOKLER) expect(k).not.toContain(n);
    expect(TIMER_KOL_KEYS_UTEN_PROSJEKTNUMMER).not.toEqual(expect.arrayContaining([...NOKLER].slice(0, 1)));
    for (const n of NOKLER) expect(TIMER_TABELL_STANDARD).not.toContain(n);
  });

  it("🔴 valgt: kolonnene står i brukerens rekkefølge, med navnene Internt/Eksternt prosjektnr og SiteDoc-nr", () => {
    const rader = byggDetaljRader(kilde({ timerader: [timerad(NUMRE)] }), ALLE_RADTYPER);
    expect(losTimerKolonner(rader, "intern", ["dato", "sitedocNr", "prosjektnummer", "eksterntProsjektnr"])).toEqual(
      ["dato", "sitedocNr", "prosjektnummer", "eksterntProsjektnr", "maskintimer"],
    );
    expect(NOKLER.map((k) => TIMER_KOL_I18N[k])).toEqual(["kolInterntProsjektnr", "kolEksterntProsjektnr", "kolSitedocNr"]);
    expect([...PROSJEKTNUMMER_KOLONNER]).toEqual([...NOKLER]);
  });

  it("🔴 attesteringens celleverdi: hver kolonne viser sitt felt", () => {
    const l = { prosjektnummer: "1001", eksterntProsjektnr: "BH-9", sitedocNr: "SD-1", maskiner: [], varer: [] } as unknown as Parameters<typeof timerTabellVerdi>[1];
    expect(timerTabellVerdi("prosjektnummer", l)).toBe("1001");
    expect(timerTabellVerdi("eksterntProsjektnr", l)).toBe("BH-9");
    expect(timerTabellVerdi("sitedocNr", l)).toBe("SD-1");
  });

  it("🔴 gammelt lagret oppsett: `prosjektnummer` er fortsatt en gyldig nøkkel og heter «Internt prosjektnr»", () => {
    expect(TIMER_TABELL_KOL_KEYS).toContain("prosjektnummer");
    expect(TIMER_TABELL_KOL.prosjektnummer.i18n).toBe("kolInterntProsjektnr");
  });
});

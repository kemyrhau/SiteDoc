import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { sendtDagEndring, sendtDagHodeEndring, type SendtDagServerRader } from "../../services/timer/sendtDagSynk";
import { finnKortFeltUtenforProsjekt } from "./byggeplass-rad";

/**
 * Sendt dag er sperret ved synk (Kenneth 2026-12-06): «Synk fra telefonen håndhever ikke de kravene
 * web har. Den kan også skrive på en sendt dag. -> sperr sendt dag på mobil -> kan gjenåpne dersom
 * timene ikke allerede er attestert -> samme på web.» Rene regler her; kildevakter for at syncBatch
 * bruker dem. Atferden mot ekte Postgres: `sendt-dag-synk.integration.test.ts`.
 */

const SERVER: SendtDagServerRader = {
  timer: [{ id: "t1", lonnsartId: "l1", timer: 7.5, fraTid: "07:00", tilTid: "15:00" }],
  tillegg: [{ id: "tl1", tilleggId: "d1", antall: 1 }],
  maskiner: [{ id: "m1", vehicleId: "v1", timer: 4 }],
  utlegg: [{ id: "u1", expenseCategoryId: "k1", belop: 250 }],
};
const LIK = {
  timer: [{ id: "t1", lonnsartId: "l1", timer: 7.5, fraTid: "07:00", tilTid: "15:00" }],
  tillegg: [{ id: "tl1", tilleggId: "d1", antall: 1 }],
  maskiner: [{ id: "m1", vehicleId: "v1", timer: 4 }],
  utlegg: [{ id: "u1", expenseCategoryId: "k1", belop: 250 }],
};

describe("sendtDagEndring — hva telefonen prøver å skrive på en sendt dag", () => {
  it("lik sending (svaret gikk tapt, telefonen sender igjen) er ingen endring", () => {
    expect(sendtDagEndring(LIK, SERVER)).toBeNull();
  });
  it("rader som bare finnes på serveren (attestanten la til, c2b) er ingen endring og røres ikke", () => {
    expect(sendtDagEndring({ ...LIK, tillegg: [] }, SERVER)).toBeNull();
  });
  it.each([
    ["ny tillegg-linje", { ...LIK, tillegg: [...LIK.tillegg, { id: "tl2", tilleggId: "d1", antall: 1 }] }, { type: "tillegg", id: "tl2", slag: "ny" }],
    ["endret timetall", { ...LIK, timer: [{ ...LIK.timer[0]!, timer: 8 }] }, { type: "timer", id: "t1", slag: "endret" }],
    ["endret til-tid", { ...LIK, timer: [{ ...LIK.timer[0]!, tilTid: "16:00" }] }, { type: "timer", id: "t1", slag: "endret" }],
    // GATE N2 vilkår 3, mutant N6: fra-tid sammenlignes.
    ["endret fra-tid", { ...LIK, timer: [{ ...LIK.timer[0]!, fraTid: "06:00" }] }, { type: "timer", id: "t1", slag: "endret" }],
    // GATE N2 vilkår 3, mutant N7: tilleggets antall sammenlignes.
    ["endret antall på tillegg", { ...LIK, tillegg: [{ ...LIK.tillegg[0]!, antall: 2 }] }, { type: "tillegg", id: "tl1", slag: "endret" }],
    ["ny maskin", { ...LIK, maskiner: [...LIK.maskiner, { id: "m2", vehicleId: "v2", timer: 1 }] }, { type: "maskin", id: "m2", slag: "ny" }],
    ["endret utleggsbeløp", { ...LIK, utlegg: [{ ...LIK.utlegg[0]!, belop: 300 }] }, { type: "utlegg", id: "u1", slag: "endret" }],
    ["slettet linje", { ...LIK, slettedeIder: { timer: [], tillegg: ["tl1"], maskiner: [], utlegg: [] } }, { type: "tillegg", id: "tl1", slag: "slettet" }],
  ])("%s gir avvisning", (_navn, lokal, forventet) => {
    expect(sendtDagEndring(lokal, SERVER)).toEqual(forventet);
  });
  it("en rad telefonen ikke har rørt (endretLokalt false) og som er borte på serveren, er ingen endring", () => {
    const lokal = { ...LIK, timer: [...LIK.timer, { id: "t9", lonnsartId: "l1", timer: 1, endretLokalt: false, serverVersjon: "2026-12-06T08:00:00.000Z" }] };
    expect(sendtDagEndring(lokal, SERVER)).toBeNull();
  });
  it("sletting av en rad serveren ikke har, er ingen endring", () => {
    expect(sendtDagEndring({ ...LIK, slettedeIder: { timer: ["borte"], tillegg: [], maskiner: [], utlegg: [] } }, SERVER)).toBeNull();
  });
  it("tall sammenlignes som tall (Decimal «7.50» = 7.5)", () => {
    expect(sendtDagEndring(LIK, { ...SERVER, timer: [{ ...SERVER.timer[0]!, timer: Number("7.50") }] })).toBeNull();
  });
});

/**
 * GATE N2 vilkår 2: hodefeltene på en sendt dag tapes ikke uten beskjed. Et endret hode avvises
 * med `sendtDagLaast`, akkurat som en endret linje. Byggeplass er ikke med (serveren normaliserer den).
 */
describe("sendtDagHodeEndring — hodet på en sendt dag", () => {
  const SERVER_HODE = {
    aktivitetId: "a1",
    avdelingId: null,
    beskrivelse: "Graving",
    startAt: new Date("2026-12-04T06:00:00.000Z"),
    endAt: new Date("2026-12-04T14:00:00.000Z"),
    pauseMin: 30,
  };
  const LIKT_HODE = {
    aktivitetId: "a1",
    avdelingId: null,
    beskrivelse: "Graving",
    startAt: "2026-12-04T06:00:00.000Z",
    endAt: "2026-12-04T14:00:00.000Z",
    pauseMin: 30,
  };
  it("likt hode er ingen endring (også når telefonen utelater tomme felt)", () => {
    expect(sendtDagHodeEndring(LIKT_HODE, SERVER_HODE)).toBeNull();
    expect(sendtDagHodeEndring({ ...LIKT_HODE, avdelingId: undefined }, SERVER_HODE)).toBeNull();
  });
  it("tom beskrivelse og ingen beskrivelse er det samme", () => {
    expect(sendtDagHodeEndring({ ...LIKT_HODE, beskrivelse: "" }, { ...SERVER_HODE, beskrivelse: null })).toBeNull();
  });
  it.each([
    ["beskrivelse", { beskrivelse: "Graving og fylling" }],
    ["pauseMin", { pauseMin: 45 }],
    ["aktivitetId", { aktivitetId: "a2" }],
    ["avdelingId", { avdelingId: "d1" }],
    ["startAt", { startAt: "2026-12-04T05:00:00.000Z" }],
    ["endAt", { endAt: null }],
  ])("endret %s gir avvisning", (felt, endring) => {
    expect(sendtDagHodeEndring({ ...LIKT_HODE, ...endring }, SERVER_HODE)).toEqual({ type: "hode", id: felt, slag: "endret" });
  });
});

describe("finnKortFeltUtenforProsjekt — byggeplass og underprosjekt utenfor radens prosjekt", () => {
  const vaskB = (b: string | null | undefined, p: string | null | undefined) => (b === "bA" && p === "A" ? b : null);
  const vaskE = (e: string | null | undefined, p: string | null | undefined) => (e === "eA" && p === "A" ? e : null);
  it("egen byggeplass i et annet prosjekt gir funn", () => {
    expect(finnKortFeltUtenforProsjekt([{ type: "timer", id: "t1", projectId: "B", byggeplassId: "bA" }], vaskB, vaskE)).toEqual({
      felt: "byggeplass", type: "timer", id: "t1",
    });
  });
  it("eget underprosjekt i et annet prosjekt gir funn", () => {
    expect(finnKortFeltUtenforProsjekt([{ type: "maskin", id: "m1", projectId: "B", externalCostObjectId: "eA" }], vaskB, vaskE)).toEqual({
      felt: "underprosjekt", type: "maskin", id: "m1",
    });
  });
  it("riktig prosjekt eller ingen verdi gir ingen funn", () => {
    expect(
      finnKortFeltUtenforProsjekt(
        [
          { type: "timer", id: "t1", projectId: "A", byggeplassId: "bA", externalCostObjectId: "eA" },
          { type: "tillegg", id: "tl1", projectId: "B", byggeplassId: null },
        ],
        vaskB,
        vaskE,
      ),
    ).toBeNull();
  });
});

const KILDE = readFileSync(join(__dirname, "dagsseddel.ts"), "utf8").replace(/\/\/[^\n]*/g, "");
const blokk = (start: string, slutt: string) => {
  const i = KILDE.indexOf(start);
  expect(i, start).toBeGreaterThan(0);
  return KILDE.slice(i, KILDE.indexOf(slutt, i + start.length));
};
const SYNK = blokk("  syncBatch: protectedProcedure", "\n  hentDagstotal: protectedProcedure");
const GJEN = blokk("  gjenaapneDagsseddel: protectedProcedure", "\n    }),\n");

describe("syncBatch håndhever det web håndhever (kildevakt)", () => {
  it("punkt 1: sendt → sendt skriver ingenting; ny/endret linje avvises med sendtDagLaast og serverens status", () => {
    expect(SYNK).toContain("sendtDagEndring(lokal, await lesSendtDagRader(ctx.prismaTimer, eksisterende.id))");
    // GATE N2 vilkår 2: hodet sammenlignes først, med samme avvisning.
    expect(SYNK).toContain("sendtDagHodeEndring(lokal, eksisterende) ??");
    expect(SYNK).toContain('grunn: "sendtDagLaast"');
    expect(SYNK).toContain('"timer.feil.sendtDagLaast"');
  });
  it("RETUR c61e07d7: en sendt dag er sendtDagLaast også når telefonen tror dagen er kladd — aldri versjonskonflikt", () => {
    // Testagenten 2026-12-06: web sendte dagen mens telefonen hadde kladd → «conflict», grå Gjenåpne.
    expect(SYNK).not.toContain("Sedlen er sendt til attestering og venter på leder");
    expect(SYNK).not.toMatch(/eksisterende\.status === "sent" &&\s*lokal\.status !== "sent"/);
    // Konflikt står bare for attestert dag (accepted).
    expect(SYNK).toContain("Sedlen er attestert og kan ikke endres");
  });
  it("punkt 3 maskin: samme kobling som web (koblMaskinerTilJobb) før maskinvakten", () => {
    const i = SYNK.indexOf("await koblMaskinerTilJobb(tx, ctx.prismaMaskin, sedel.id,");
    expect(i).toBeGreaterThan(0);
    expect(i).toBeLessThan(SYNK.indexOf("await krevIngenNyeMaskinBrudd(tx, ctx.prismaMaskin, sedel.id, maskinFoer)"));
  });
  it("punkt 3 byggeplass/underprosjekt: avvisning med beskjed, ikke stille nulling", () => {
    expect(SYNK).toContain("finnKortFeltUtenforProsjekt(");
    expect(SYNK).toContain('"timer.feil.byggeplassUtenforProsjekt"');
    expect(SYNK).toContain('"timer.feil.underprosjektUtenforProsjekt"');
    expect(SYNK).toContain("arvet byggeplass utenfor radens prosjekt");
    expect(SYNK).not.toContain("[timer_eco_grense]");
  });
  it("punkt 3 tillegg: prosjektkravet med den delte regelen; timeradkravet først i D1 (som webens prosjektkort)", () => {
    expect(SYNK).toContain("validerTilleggUtenProsjekt(");
  });
});

describe("gjenåpning bare uten attestering (punkt 2, kildevakt)", () => {
  it("attestert timer-, tillegg- eller maskinrad gir PRECONDITION_FAILED før noe skrives", () => {
    for (const t of ["sheetTimer", "sheetTillegg", "sheetMachine"]) {
      expect(GJEN).toContain(`ctx.prismaTimer.${t}.count({`);
    }
    expect(GJEN).toContain('attestertStatus: "attestert"');
    const vakt = GJEN.indexOf('code: "PRECONDITION_FAILED"');
    expect(vakt).toBeGreaterThan(0);
    expect(vakt).toBeLessThan(GJEN.indexOf("updateMany("));
  });
});

// @vitest-environment jsdom
/**
 * RETUR 2 fix/prosjektnr-uten-sd (Kenneth 2026-12-10: «kan vi gjøre det valgfritt å vise prosjektnummer,
 * eksternt/internt sd-», «det holder med prosjektnavnet»). Excel-eksporten følger malens kolonnevalg:
 * uten valg ingen av de tre nummerkolonnene; med valg nettopp de valgte, i Detaljer og «Etter prosjekt».
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import ExcelJS from "exceljs";
import {
  eksporterXlsx,
  perProsjektOverskrifter,
  perProsjektRader,
  type AnsattRapportRad,
  type DetaljEksport,
  type EksportInput,
} from "@/lib/timer-rapport-eksport";

const NUMRE = { internProsjektnr: "INT-77", eksternProsjektnr: "EXT-88", sitedocNr: "SD-20260101-0099" };
const ansatt: AnsattRapportRad = {
  userId: "u1", navn: "Kari", email: "k@x", ansattnummer: "12", totalTimer: 7.5, antallSedler: 1, sistRegistrert: null,
  statusFordeling: { draft: 0, sent: 1, accepted: 0, rejected: 0 } as unknown as AnsattRapportRad["statusFordeling"],
  perProsjekt: [{ prosjektId: "p1", prosjektNavn: "Kai 12", internProsjektNummer: "INT-77", eksternProsjektNummer: "EXT-88", sitedocNummer: "SD-20260101-0099", timer: 7.5 }],
  perDag: [{ dato: "2026-08-10", timer: 7.5 }],
};
const input: EksportInput = { ansatte: [ansatt], fra: "2026-08-10", til: "2026-08-16", firmanavn: "Testfirma" };
const detalj: DetaljEksport = {
  timerader: [{
    id: "t1", dato: "2026-08-10", ansatt: "Kari", ansattnr: "12", prosjekt: "Kai 12", lonnsart: "Ordinær", lonnsartType: "ordinaer",
    satsEnhet: null, aktivitet: "Graving", fraTid: "07:00", tilTid: "15:00", timer: 7.5, beskrivelse: null, erReise: false,
    reiseRetning: null, fraSted: null, tilSted: null, reiseAvstandM: null, reiseKjoretidMin: null, reiseKilde: null, tidKilde: null,
    normStatus: null, radstatus: "sent", maskiner: [], ...NUMRE,
  }],
  maskinUtenTimerad: [], maskinIkkeEksporterbar: [], tillegg: [], utlegg: [],
};
const t = (k: string) => k.replace(/^timer\.eksport\./, "");

let blob: Blob | null = null;
beforeEach(() => {
  blob = null;
  vi.stubGlobal("URL", { ...URL, createObjectURL: (b: Blob) => { blob = b; return "blob:x"; }, revokeObjectURL: () => {} });
});
afterEach(() => vi.unstubAllGlobals());

async function ark(valgteKolonner?: string[]): Promise<Record<string, string[][]>> {
  await eksporterXlsx(input, detalj, t as never, { valgteKolonner });
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await blob!.arrayBuffer());
  const ut: Record<string, string[][]> = {};
  wb.eachSheet((ws) => {
    const rader: string[][] = [];
    ws.eachRow((r) => rader.push((r.values as unknown[]).slice(1).map((v) => (v == null ? "" : String(v)))));
    ut[ws.name] = rader;
  });
  return ut;
}
const alt = (a: Record<string, string[][]>) => JSON.stringify(a);

describe("RETUR 2 — Excel følger valget av prosjektnummer-kolonner", () => {
  it("🔴 uten valg (standard): ingen av de tre numrene noe sted i arbeidsboka", async () => {
    const a = await ark();
    for (const x of ["INT-77", "EXT-88", "SD-20260101-0099", "kolInterntProsjektnr", "kolEksterntProsjektnr", "kolSitedocNr"]) {
      expect(alt(a)).not.toContain(x);
    }
  });

  it("🔴 med valg: Detaljer og «Etter prosjekt» får nettopp de valgte, med riktig felt", async () => {
    const a = await ark(["dato", "ansatt", "prosjekt", "eksterntProsjektnr", "sitedocNr", "timer"]);
    const tekst = alt(a);
    expect(tekst).toContain("EXT-88");
    expect(tekst).toContain("SD-20260101-0099");
    expect(tekst).not.toContain("INT-77");
    const detaljer = a["ark.detaljer"]!;
    // Vedtak 2026-12-11: intern mottaker får «Maskintimer» etter timene selv om malen ikke har den.
    expect(detaljer[0]).toEqual(["kolDato", "kolAnsatt", "kolProsjekt", "kolEksterntProsjektnr", "kolSitedocNr", "kolTimer", "kolMaskintimer"]);
    expect(detaljer[1]!.slice(3, 5)).toEqual(["EXT-88", "SD-20260101-0099"]);
    // Del (b): arket «Poster» først, med de samme valgte numrene (kolonnen «Post» står foran).
    expect(Object.keys(a)[0]).toBe("firma.timer.rapport.poster.ark");
    const poster = a["firma.timer.rapport.poster.ark"]!;
    expect(poster[0]!.slice(0, 6)).toEqual(["firma.timer.rapport.faktura.kolPost", "kolDato", "kolAnsatt", "kolProsjekt", "kolEksterntProsjektnr", "kolSitedocNr"]);
    expect(poster[1]!.slice(4, 6)).toEqual(["EXT-88", "SD-20260101-0099"]);
  });

  it("🔴 «Etter prosjekt»: bare navnet uten valg; valgt internt gir «Internt prosjektnr»", () => {
    expect(perProsjektOverskrifter()).toEqual(["kolAnsatt", "kolAnsattnr", "kolProsjekt", "kolTimer"]);
    expect(perProsjektRader([ansatt])).toEqual([["Kari", "12", "Kai 12", "7,50"]]);
    expect(perProsjektOverskrifter(["prosjektnummer"])).toEqual(["kolAnsatt", "kolAnsattnr", "kolProsjekt", "kolInterntProsjektnr", "kolTimer"]);
    expect(perProsjektRader([ansatt], ["timer", "prosjektnummer"])).toEqual([["Kari", "12", "Kai 12", "INT-77", "7,50"]]);
  });
});

describe("RETUR 2 — rapportsidens innebygde maler har ingen av de tre", () => {
  it("🔴 «Full eksport» og «Lønnsgrunnlag» bygger på listen uten prosjektnumrene", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const side = readFileSync(resolve(__dirname, "../app/dashbord/firma/timer/rapport/page.tsx"), "utf8");
    expect(side.match(/kolonner: \[\.\.\.TIMER_KOL_KEYS_UTEN_PROSJEKTNUMMER\]/g)).toHaveLength(2);
    expect(side).not.toMatch(/kolonner: \[\.\.\.TIMER_KOL_KEYS\]/);
  });
});

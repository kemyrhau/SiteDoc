// @vitest-environment jsdom
/**
 * Vedtak 2026-12-11 (Kenneth «Ja til begge»): maskintimer vises alltid for intern mottaker, også 0,00 —
 * i Excel (Sammendrag, Etter prosjekt, Etter dag, Detaljer) og CSV (sist). Kunden (ekstern) uendret.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import ExcelJS from "exceljs";
import { eksporterXlsx, eksporterCsv, type AnsattRapportRad, type DetaljEksport, type EksportInput } from "@/lib/timer-rapport-eksport";

const ansatt = (maskintimer?: number): AnsattRapportRad => ({
  userId: "u1", navn: "Kari", email: "k@x", ansattnummer: "12", totalTimer: 7.5, maskintimer, antallSedler: 1, sistRegistrert: null,
  statusFordeling: { kladd: 0, sent: 1, attestert: 0 },
  perProsjekt: [{ prosjektId: "p1", prosjektNavn: "Kai 12", internProsjektNummer: null, eksternProsjektNummer: null, sitedocNummer: null, timer: 7.5, maskintimer }],
  perDag: [{ dato: "2026-08-10", timer: 7.5, maskintimer }],
});
const input = (m?: number): EksportInput => ({ ansatte: [ansatt(m)], fra: "2026-08-10", til: "2026-08-16", firmanavn: "Testfirma" });
const detalj: DetaljEksport = {
  timerader: [{
    id: "t1", dato: "2026-08-10", ansatt: "Kari", ansattnr: "12", prosjekt: "Kai 12", lonnsart: "Ordinær", lonnsartType: "ordinaer",
    satsEnhet: null, aktivitet: "Graving", fraTid: "07:00", tilTid: "15:00", timer: 7.5, beskrivelse: null, erReise: false,
    reiseRetning: null, fraSted: null, tilSted: null, reiseAvstandM: null, reiseKjoretidMin: null, reiseKilde: null, tidKilde: null,
    normStatus: null, radstatus: "accepted", maskiner: [], internProsjektnr: null, eksternProsjektnr: null, sitedocNr: null,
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

async function ark(mottaker: "intern" | "ekstern", m?: number, valgteKolonner?: string[]): Promise<Record<string, string[][]>> {
  await eksporterXlsx(input(m), detalj, t as never, { mottaker, valgteKolonner });
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await blob!.arrayBuffer());
  const ut: Record<string, string[][]> = {};
  wb.eachSheet((ws) => {
    const rader: string[][] = [];
    ws.eachRow((r) => rader.push((r.values as unknown[]).slice(1).map((v) => (v == null ? "" : typeof v === "object" ? "formel" : String(v)))));
    ut[ws.name] = rader;
  });
  return ut;
}

describe("vedtak 2026-12-11 — maskintimer alltid internt i Excel og CSV", () => {
  it("🔴 intern uten maskin: Sammendrag har «Maskintimer» etter Total timer med 0,00", async () => {
    const a = await ark("intern");
    const sam = a["ark.sammendrag"]!;
    expect(sam[0]!.slice(0, 4)).toEqual(["kolAnsatt", "kolAnsattnr", "kolTotalTimer", "kolMaskintimer"]);
    expect(sam[1]![3]).toBe("0,00");
  });

  it("🔴 intern: «Etter prosjekt» og «Etter dag» har Maskintimer med verdien", async () => {
    const a = await ark("intern", 2.5);
    expect(a["ark.etterProsjekt"]![0]!.at(-1)).toBe("kolMaskintimer");
    expect(a["ark.etterProsjekt"]![1]!.at(-1)).toBe("2,50");
    expect(a["ark.etterDag"]![0]!.at(-1)).toBe("kolMaskintimer");
    expect(a["ark.etterDag"]![1]!.at(-1)).toBe("2,50");
  });

  it("🔴 intern: Detaljer har Maskintimer også når malens valg ikke har kolonnen", async () => {
    const a = await ark("intern", undefined, ["dato", "ansatt", "timer"]);
    expect(a["ark.detaljer"]![0]).toEqual(["kolDato", "kolAnsatt", "kolTimer", "kolMaskintimer"]);
  });

  it("🔴 ekstern (kunden) uendret: ingen Maskintimer i aggregat-arkene eller Detaljer uten maskin", async () => {
    const a = await ark("ekstern", undefined, ["dato", "ansatt", "timer"]);
    for (const navn of ["ark.sammendrag", "ark.etterProsjekt", "ark.etterDag", "ark.detaljer"]) {
      expect(JSON.stringify(a[navn])).not.toContain("kolMaskintimer");
    }
  });

  it("🔴 CSV intern: «Maskintimer» står sist (0,00), så posisjonene foran er uendret; ekstern uten", async () => {
    eksporterCsv(input(), t as never, { mottaker: "intern" });
    const linjer = (await blob!.text()).replace(/^﻿/, "").split("\r\n");
    expect(linjer[0]!.split(";")).toEqual([
      "kolAnsatt", "kolAnsattnr", "kolTotalTimer", "kolSedler", "kolSistRegistrert", "kolKladd", "kolSent", "kolAttestert", "ark.etterProsjekt", "kolMaskintimer",
    ]);
    expect(linjer[1]!.split(";").at(-1)).toBe("0,00");
    eksporterCsv(input(), t as never, { mottaker: "ekstern" });
    expect(await blob!.text()).not.toContain("kolMaskintimer");
  });
});

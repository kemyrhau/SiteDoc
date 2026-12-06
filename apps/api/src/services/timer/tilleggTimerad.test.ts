import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * VAKTTEST 2026-12-06. Kenneth: «kost -> ingen timerad -> skal ikke være lov», «kost og losji kan
 * kreves ved kurs -> kurs er ikke et prosjekt -> hvordan løser vi det?», «kurs er også en timerad»,
 * og «ja» til: «Hvert tillegg står på en timerad. På en prosjektdag står kost på en jobb. På en
 * kursdag står kost og losji på kursraden eller på kursreisen, begge uten prosjekt. Sletter du
 * raden, spør modalen hva som skal skje med tillegget, slik den gjør for vare. Telefonen får samme
 * regel.» Forsvinner: «Ingen timerad» for tillegg, og den egne dagslinja for kost.
 */
const modus = vi.hoisted(() => ({ dagskort: true }));
vi.mock("./vareTimerad", () => ({ erDagskortFirma: async () => modus.dagskort }));

import {
  koblingUgyldig,
  krevIngenTilleggPaaTimerad,
  krevTimeradForTillegg,
  krevTimeradVedTilleggOppdatering,
} from "./tilleggTimerad";

const nokkel = async (p: Promise<unknown>) => {
  try {
    await p;
    return null;
  } catch (e) {
    return (e as { cause?: { feilNokkel?: string } }).cause?.feilNokkel ?? "ukjent";
  }
};

beforeEach(() => {
  modus.dagskort = true;
});

describe("føring: hvert tillegg krever timerad i dagskort-firma", () => {
  it("kost uten rad avvises — med og uten prosjekt", async () => {
    expect(await nokkel(krevTimeradForTillegg("o", {}))).toBe("timer.tillegg.timeradPaakrevd");
    expect(await nokkel(krevTimeradForTillegg("o", { sheetTimerId: null }))).toBe("timer.tillegg.timeradPaakrevd");
  });
  it("med timerad → ok (jobb, kursrad eller kursreise)", async () => {
    expect(await nokkel(krevTimeradForTillegg("o", { sheetTimerId: "r1" }))).toBeNull();
  });
  it("prosjektkort-firma er uendret", async () => {
    modus.dagskort = false;
    expect(await nokkel(krevTimeradForTillegg("o", {}))).toBeNull();
  });
});

describe("synk: kursrad og kursreise beholder koblingen (telefonens synk)", () => {
  const kursrad = { projectId: null, erReise: false, utenProsjekt: true };
  const kursreise = { projectId: null, erReise: true, utenProsjekt: true };
  const jobb = { projectId: "p1", erReise: false, utenProsjekt: false };
  it("kost uten prosjekt på kursraden og losji på kursreisen er gyldige", () => {
    expect(koblingUgyldig({ projectId: null }, kursrad, "tillegg")).toBe(false);
    expect(koblingUgyldig({ projectId: null }, kursreise, "tillegg")).toBe(false);
  });
  it("tillegg med prosjekt står på en jobb i samme prosjekt", () => {
    expect(koblingUgyldig({ projectId: "p1" }, jobb, "tillegg")).toBe(false);
    expect(koblingUgyldig({ projectId: null }, jobb, "tillegg")).toBe(true);
    expect(koblingUgyldig({ projectId: "p1" }, kursrad, "tillegg")).toBe(true);
    expect(koblingUgyldig({ projectId: "p1" }, undefined, "tillegg")).toBe(true);
  });
  it("negativkontroll R9: utlegg uten prosjekt bare på reisen, ikke på kursraden", () => {
    expect(koblingUgyldig({ projectId: null }, kursreise, "utlegg")).toBe(false);
    expect(koblingUgyldig({ projectId: null }, kursrad, "utlegg")).toBe(true);
  });
});

describe("oppdatering: eldre tillegg uten timerad kan rettes, men ingen kobles fra", () => {
  const args = { sheetTimerId: null, varKoblet: false, prosjektEndres: false };
  it("eldre rad uten timerad, samme prosjekt → ok", async () => {
    expect(await nokkel(krevTimeradVedTilleggOppdatering("o", args))).toBeNull();
  });
  it("koblet rad kobles fra → avvist", async () => {
    expect(await nokkel(krevTimeradVedTilleggOppdatering("o", { ...args, varKoblet: true }))).toBe(
      "timer.tillegg.timeradPaakrevd",
    );
  });
  it("prosjektbytte (også til «Uten prosjekt») uten timerad → avvist", async () => {
    expect(await nokkel(krevTimeradVedTilleggOppdatering("o", { ...args, prosjektEndres: true }))).toBe(
      "timer.tillegg.timeradPaakrevd",
    );
    expect(await nokkel(krevTimeradVedTilleggOppdatering("o", { ...args, sheetTimerId: "fr1", prosjektEndres: true }))).toBeNull();
  });
});

describe("sletting av timerad med tillegg", () => {
  const klient = (antall: number) => {
    const findMany = vi.fn(async () => Array.from({ length: antall }, (_, i) => ({ id: `t${i}` })));
    return { k: { sheetTillegg: { findMany } } as never, findMany };
  };
  it("tillegg på raden → PRECONDITION_FAILED med antall", async () => {
    const { k } = klient(1);
    expect(await nokkel(krevIngenTilleggPaaTimerad(k, "o", "s1", ["r1"]))).toBe("timer.feil.timeradHarTillegg");
  });
  it("tillegg som slettes i samme kall er unntatt; tillegg uten prosjekt telles også", async () => {
    const { k, findMany } = klient(0);
    expect(await nokkel(krevIngenTilleggPaaTimerad(k, "o", "s1", ["r1"], ["t9"]))).toBeNull();
    expect(findMany).toHaveBeenCalledWith({
      where: { sheetId: "s1", sheetTimerId: { in: ["r1"] }, id: { notIn: ["t9"] } },
    });
  });
  it("prosjektkort-firma: uendret (koblingen nulles som før)", async () => {
    modus.dagskort = false;
    const { k } = klient(2);
    expect(await nokkel(krevIngenTilleggPaaTimerad(k, "o", "s1", ["r1"]))).toBeNull();
  });
});

describe("dagsseddel-ruteren bruker kravet i alle skriveveier", () => {
  const src = readFileSync(resolve(__dirname, "../../routes/timer/dagsseddel.ts"), "utf8");
  const blokk = (navn: string, lengde = 12000) => {
    const i = src.indexOf(`\n  ${navn}: `);
    expect(i).toBeGreaterThan(0);
    return src.slice(i, i + lengde);
  };
  it("tilfoyTilleggRad (med og uten prosjekt) og oppdaterTilleggRad", () => {
    expect(blokk("tilfoyTilleggRad")).toContain("krevTimeradForTillegg(");
    const uten = src.slice(src.indexOf("async function tilfoyTilleggUtenProsjekt("));
    expect(uten.slice(0, uten.indexOf("sheetTillegg.create("))).toContain("krevTimeradForTillegg(");
    expect(blokk("oppdaterTilleggRad", 20000)).toContain("krevTimeradVedTilleggOppdatering(");
  });
  it("fjernTimerRad spør (slettTillegg) og sletter tilleggene i samme transaksjon", () => {
    const b = blokk("fjernTimerRad");
    expect(b).toContain("slettTillegg: z.boolean().optional()");
    expect(b).toContain("krevIngenTilleggPaaTimerad(");
    expect(b).toMatch(/sheetTillegg\.deleteMany\(\{ where: \{ id: \{ in: tilleggIder \} \} \}\)/);
  });
  it("synk bruker koblingUgyldig for tillegg og utlegg", () => {
    const i = src.indexOf("async function sikreTimeradKoblingEtterSync(");
    const b = src.slice(i, i + 3000);
    expect(b).toContain('"tillegg")');
    expect(b).toContain('"utlegg")');
  });
  it("redigerSedelRader, forsonDagskort og syncBatch sperrer", () => {
    expect(src.match(/krevIngenTilleggPaaTimerad\(/g)?.length).toBeGreaterThanOrEqual(4);
  });
});

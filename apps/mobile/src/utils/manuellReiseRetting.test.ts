/**
 * RETUR (Kontrollør 2026-12-07) på funn 1. FASIT: «Det skal være mulig å endre reisetiden til
 * forskjellige varianter etter bruker ens eget behov» (Kenneth 2026-12-07).
 * V1: rettet Start/Slutt festes i Bekreft dag. Hull 3: festet tid følger reisens identitet, ikke indeksen.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { fjernManuellReise, lagreManuellReise } from "./manuellReiseRetting";
import { manuellReiseNokkel, type DagsforslagManuellReise, type DagsforslagRetting } from "./dagsforslag";
import { reiseKortTidRettet } from "../components/timer-detalj/reiseKortManuell";

const reise = (id: string | undefined, fraTid: string, tilTid: string): DagsforslagManuellReise => ({
  id,
  projectId: "p1",
  byggeplassId: null,
  lonnsartId: "l1",
  aktivitetId: "a1",
  timer: 0.5,
  fraTid,
  tilTid,
});
const DATO = "2026-12-07";

describe("V1 — rettet tid festes i Bekreft dag", () => {
  it("🔴 rettet → festet under reisens nøkkel", () => {
    const r = lagreManuellReise({}, { indeks: null, reise: reise("a", "06:00", "06:45"), tidRettet: true, dato: DATO });
    expect(r.perDato?.[DATO]?.reiseTid).toEqual({ "manuell-a": { fraTid: "06:00", tilTid: "06:45" } });
  });

  it("ikke rettet → ikke festet (kjeden legger reisen)", () => {
    const r = lagreManuellReise({}, { indeks: null, reise: reise("a", "06:15", "07:00"), tidRettet: false, dato: DATO });
    expect(r.perDato).toBeUndefined();
    expect(r.manuellReise).toHaveLength(1);
  });

  it("🔴 redigert indeks erstatter, legger ikke til", () => {
    const start: DagsforslagRetting = { manuellReise: [reise("a", "06:15", "07:00"), reise("b", "15:00", "15:45")] };
    const r = lagreManuellReise(start, { indeks: 1, reise: reise("b", "15:30", "16:15"), tidRettet: true, dato: DATO });
    expect(r.manuellReise?.map((m) => [m.id, m.fraTid])).toEqual([["a", "06:15"], ["b", "15:30"]]);
    expect(r.perDato?.[DATO]?.reiseTid?.["manuell-b"]).toEqual({ fraTid: "15:30", tilTid: "16:15" });
  });

  it("🔴 reisevinduet melder rettet tid bare når arbeideren skrev den (mutant tidRettet → false)", () => {
    expect(reiseKortTidRettet(true, { startTid: "06:00", sluttTid: null })).toBe(true);
    expect(reiseKortTidRettet(true, { startTid: null, sluttTid: "07:10" })).toBe(true);
    expect(reiseKortTidRettet(true, { startTid: null, sluttTid: null })).toBe(false);
    expect(reiseKortTidRettet(false, { startTid: "06:00", sluttTid: null })).toBe(false);
    const kort = fs.readFileSync(path.join(__dirname, "../components/timer-detalj/ReiseKort.tsx"), "utf8");
    expect(kort).toContain("tidRettet: reiseKortTidRettet(vanligTur, manuell),");
    const bekreft = fs.readFileSync(path.join(__dirname, "../../app/timer/bekreft-dag.tsx"), "utf8");
    // Endret av vedtak Kenneth 2026-12-08 (reise under terskel): kallet bærer også kantflytten (simulator steg 1).
    expect(bekreft).toContain("lagreManuellReise(x, { indeks, reise: ny, tidRettet: l.tidRettet, dato, kant })");
  });
});

describe("Hull 3 — festet tid følger reisens identitet", () => {
  it("🔴 fjernes første reise, står den andres festede tid fortsatt på den andre", () => {
    let r: DagsforslagRetting = {};
    r = lagreManuellReise(r, { indeks: null, reise: reise("a", "06:00", "06:45"), tidRettet: true, dato: DATO });
    r = lagreManuellReise(r, { indeks: null, reise: reise("b", "15:30", "16:15"), tidRettet: true, dato: DATO });
    r = fjernManuellReise(r, 0);
    expect(r.manuellReise?.map((m) => m.id)).toEqual(["b"]);
    const nokkel = manuellReiseNokkel(r.manuellReise![0]!, 0);
    expect(r.perDato?.[DATO]?.reiseTid?.[nokkel]).toEqual({ fraTid: "15:30", tilTid: "16:15" });
    // Den fjernede reisens festede tid er borte — ingen annen reise kan arve den.
    expect(Object.keys(r.perDato?.[DATO]?.reiseTid ?? {})).toEqual(["manuell-b"]);
  });

  it("eldre utkast uten id nøkles på indeks (som før)", () => {
    expect(manuellReiseNokkel({}, 2)).toBe("manuell-2");
    expect(manuellReiseNokkel({ id: "x" }, 2)).toBe("manuell-x");
  });

  it("🔴 kjeden og Bekreft dag bruker samme nøkkel (kildevakt)", () => {
    const forslag = fs.readFileSync(path.join(__dirname, "dagsforslag.ts"), "utf8");
    expect(forslag).toContain("kjedeNokkel: manuellReiseNokkel(r, i),");
    const bekreft = fs.readFileSync(path.join(__dirname, "../../app/timer/bekreft-dag.tsx"), "utf8");
    expect(bekreft).not.toMatch(/`manuell-\$\{i\}`/);
    expect(bekreft).toContain("onPress={() => setRetting((x) => fjernManuellReise(x, i))}");
    expect(bekreft).toContain("?? randomUUID(),");
  });
});

// Endret av vedtak Kenneth 2026-12-08 (reise under terskel): «Før som reisetid likevel» er erstattet av
// «Føres som» Reisetid/Arbeidstid, som også vises når en ført reise åpnes igjen (føringsmåten kan endres).
describe("RETUR punkt 2 — ført reise åpnes med «Føres som» (vedtak 2026-12-08)", () => {
  it("🔴 «Føres som» krever vanlig tur og klassifisering, ikke `!start`", () => {
    const kort = fs.readFileSync(path.join(__dirname, "../components/timer-detalj/ReiseKort.tsx"), "utf8");
    expect(kort).toContain("const visForesSom = vanligTur && !kmFirma && !!resultat.klassifisering;");
    expect(kort).not.toContain("const underTerskel");
  });
});

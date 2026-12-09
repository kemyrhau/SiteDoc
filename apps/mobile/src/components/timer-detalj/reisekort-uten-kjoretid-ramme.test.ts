/**
 * FASIT Kenneth 2026-12-07: «Reisen starter kl. 07:00: 07:00–07:04, arbeid 07:04–15:00. Sum 7,5 t,
 * alt inne i rammen.» Orkestrator 2026-12-08: også uten kjøretid. Flyttingen bor i delt
 * `løsReiseKort` (`reiseManuell-utenkjoretid-iramme.test.ts`); her vaktes koblingen i mobilens vindu.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { manuellReiseInput, TOMT_MANUELL_VALG } from "./reiseKortManuell";

const kort = fs.readFileSync(path.join(__dirname, "ReiseKort.tsx"), "utf8");

describe("Reise uten kjøretid — mobilens felt følger flyttingen inn i rammen", () => {
  it("🔴 feltene tar de flyttede tidene når resultatet er flyttet (ellers regner neste retting fra 06:56)", () => {
    expect(kort).toMatch(/if \(flyttetTilRamme\) setManuell\(\(m\) => \(\{ \.\.\.m, startTid: flyttetFra, sluttTid: flyttetTil \}\)\)/);
  });
  it("🔴 en lagret reise som åpnes igjen sender fasteTider — tidene flyttes ikke", () => {
    expect(kort).toMatch(/kategoriValg: start\.kategoriValg, fasteTider: true/);
    const v = { startTid: "06:56", sluttTid: "07:00", kategoriValg: null, fasteTider: true };
    expect(manuellReiseInput({ kilde: "ikkeValgt" }, v)).toMatchObject({ fasteTider: true });
  });
  it("negativkontroll: ny reise sender ikke fasteTider", () => {
    expect(manuellReiseInput({ kilde: "ikkeValgt" }, TOMT_MANUELL_VALG)).not.toHaveProperty("fasteTider");
  });
});

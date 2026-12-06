import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { toppboksDagskort } from "./toppboksDagskort";

// Synk-ordre punkt 4 (Kenneth 2026-12-06 «Ja, fjern den»): dag uten prosjekt → «Uten prosjekt»
// og ingen «Velg byggeplass» i toppboksen. Med prosjekt uendret.
const her = dirname(fileURLToPath(import.meta.url));
const SIDE = readFileSync(join(her, "../../app/timer/[id].tsx"), "utf-8")
  .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
  .replace(/\/\/[^\n]*/g, "");
const LINJE = /\{toppboks\.visByggeplassLinje && \(\s*<Text className="text-xs text-gray-600">\s*\{byggeplassInfo\.navn \?\? t\("timer\.byggeplass\.velg"\)\}/;
// Tittelen kommer fra develop (62fd3538, `utenProsjektTittel`) — orkestrator-ordre «rebase» 2026-12-06.
const TITTEL = /if \(!sedel\.projectId\) return utenProsjektTittel;/;

describe("Toppboksen på dagskortet", () => {
  it("uten prosjekt: «Uten prosjekt», ingen byggeplass-linje", () => {
    expect(toppboksDagskort(null)).toEqual({ utenProsjekt: true, visByggeplassLinje: false });
    expect(toppboksDagskort("")).toEqual({ utenProsjekt: true, visByggeplassLinje: false });
  });
  it("negativkontroll: med prosjekt står linja som før", () => {
    expect(toppboksDagskort("p1")).toEqual({ utenProsjekt: false, visByggeplassLinje: true });
  });
  it("siden bruker regelen for tittel og byggeplass-linje", () => {
    expect(SIDE).toMatch(TITTEL);
    expect(SIDE).toMatch(LINJE);
  });
  it("negativkontroll: ubetinget linje fanges", () => {
    expect(SIDE.replace("{toppboks.visByggeplassLinje && (", "{(")).not.toMatch(LINJE);
  });
});

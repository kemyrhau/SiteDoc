import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it, expect } from "vitest";
import { dagskortStandardProsjekt, delDagskortRader, utenProsjektTittelNokkel } from "./dagskortFravaer";

// TF10 (dagskort-modus-delen) — F6: rader uten prosjekt vises i gruppen «Fravær», ikke på sedelens prosjekt.
describe("TF10 / F6 — dagskort-modus: fravær uten prosjekt i egen gruppe", () => {
  it("fraværsrader skilles ut; øvrige rader står i samme rekkefølge som før", () => {
    const rader = [
      { id: "a", utenProsjekt: false },
      { id: "f", utenProsjekt: true },
      { id: "b", utenProsjekt: null },
      { id: "c" },
    ];
    const { prosjektRader, fravaerRader } = delDagskortRader(rader);
    expect(prosjektRader.map((r) => r.id)).toEqual(["a", "b", "c"]);
    expect(fravaerRader.map((r) => r.id)).toEqual(["f"]);
  });

  it("dag uten fravær: uendret (vakt for dagskort-modus)", () => {
    const rader = [{ id: "a", utenProsjekt: false }, { id: "b", utenProsjekt: false }];
    expect(delDagskortRader(rader)).toEqual({ prosjektRader: rader, fravaerRader: [] });
  });

  it("sedel uten prosjekt (startet fra fraværskortet) får ingen tom prosjektgruppe; ellers sedelens prosjekt", () => {
    expect(dagskortStandardProsjekt("")).toEqual([]);
    expect(dagskortStandardProsjekt("p1")).toEqual(["p1"]);
  });
});

// VAKTTEST runde 45 mobil (Kenneth 2026-12-06 «dersom vi har begrensede valg på et timekort, da må vi
// forklare hva som mangler»; orkestrator: mobil følger web). Testagenten (Kari, dagskort 06.12): en
// kursreise uten prosjekt sto som «Ukjent prosjekt» øverst og i gruppen «Fravær». Web kaller gruppen
// «Uten prosjekt» når den har en reise eller et tillegg uten prosjekt (`utenProsjektNavn`).
describe("runde 45 mobil — gruppen uten prosjekt heter som på web", () => {
  it("kursreise uten prosjekt → «Uten prosjekt»", () => {
    expect(utenProsjektTittelNokkel([{ utenProsjekt: true, erReise: true }], [])).toBe("timer.detalj.utenProsjekt");
  });
  it("eldre rad uten reise-flagg, men med reisespor → «Uten prosjekt»", () => {
    expect(utenProsjektTittelNokkel([{ utenProsjekt: true, erReise: null, reiseKilde: "manuell" }], [])).toBe(
      "timer.detalj.utenProsjekt",
    );
  });
  it("tillegg uten prosjekt → «Uten prosjekt»", () => {
    expect(utenProsjektTittelNokkel([], [{ projectId: null }])).toBe("timer.detalj.utenProsjekt");
  });
  it("negativkontroll: bare fravær → «Fravær»; erstattet reise og reise med prosjekt teller ikke", () => {
    expect(utenProsjektTittelNokkel([{ utenProsjekt: true, erReise: false }], [])).toBe("timer.fravaerKort.tittel");
    expect(utenProsjektTittelNokkel([{ utenProsjekt: true, erReise: true, attestertStatus: "erstattet" }], [])).toBe(
      "timer.fravaerKort.tittel",
    );
    expect(utenProsjektTittelNokkel([{ utenProsjekt: false, erReise: true }], [{ projectId: "p1" }])).toBe(
      "timer.fravaerKort.tittel",
    );
  });
});

describe("runde 45 mobil — dagskort-skjermen bruker navnet øverst og på gruppen", () => {
  const skjerm = readFileSync(resolve(__dirname, "../../app/timer/[id].tsx"), "utf8");
  const TOPP = /if \(!sedel\.projectId\) return utenProsjektTittel;/;
  const GRUPPE = /\{fravaerTimerRader\.length > 0 && \([\s\S]{0,200}?\{utenProsjektTittel\}<\/Text>/;
  it("toppboksen og gruppen uten prosjekt bruker webens navn", () => {
    expect(skjerm).toContain("const utenProsjektTittel = t(utenProsjektTittelNokkel(timerRader, tilleggRader));");
    expect(skjerm).toMatch(TOPP);
    expect(skjerm).toMatch(GRUPPE);
  });
  it("negativkontroll: fast «Fravær»-tittel eller «Ukjent prosjekt» øverst → vakta feiler", () => {
    const fast = skjerm.replace("{utenProsjektTittel}</Text>", '{t("timer.fravaerKort.tittel")}</Text>');
    expect(fast).not.toBe(skjerm);
    expect(fast).not.toMatch(GRUPPE);
    const ukjent = skjerm.replace("if (!sedel.projectId) return utenProsjektTittel;", "");
    expect(ukjent).not.toBe(skjerm);
    expect(ukjent).not.toMatch(TOPP);
  });
});

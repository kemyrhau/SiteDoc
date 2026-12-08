/**
 * Funn 1 (Kenneth 2026-12-07): «jeg kan ikke styre reisetiden til noe annet dersom jeg må. Jeg kan
 * heller ikke redigere reisetiden. Dette er forskjellig fra Webb.» Mobil følger web: Start/Slutt
 * også med kjent oppmøtested, «Føres som» Reisetid/Arbeidstid (vedtak 2026-12-08), og ført reise i Bekreft dag
 * åpnes i reisevinduet (web-pennen). Logikken er dekket i `reiseKortManuell.test.ts`; her vaktes koblingen.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const les = (rel: string) => fs.readFileSync(path.join(__dirname, rel), "utf8");

describe("Funn 1 — reisetiden kan rettes på mobil som på web", () => {
  const kort = les("ReiseKort.tsx");
  const bekreft = les("../../../app/timer/bekreft-dag.tsx");

  it("🔴 reisevinduet viser Start/Slutt med kjent oppmøtested", () => {
    expect(kort).toMatch(/\{kanRetteTid && \(\s*<View className="gap-2">[\s\S]{0,400}?<FraTilTidFelt/);
    // Endret av vedtak Kenneth 2026-12-08 (reise under terskel): feltene går via feltregelen.
    expect(kort).toContain('onFraEndret={(hhmm) => endreFelt({ felt: "start", verdi: hhmm })}');
    expect(kort).toContain('onTilEndret={(hhmm) => endreFelt({ felt: "slutt", verdi: hhmm })}');
    expect(kort).toContain("reiseFeltEndret(");
    expect(kort).toContain("fastEndeFor(tidRetning");
  });

  // Endret av vedtak Kenneth 2026-12-08 (reise under terskel): «Før som reisetid likevel» er
  // erstattet av «Føres som» Reisetid/Arbeidstid; byttet fryser tidene som vises (Q2).
  it("🔴 «Føres som» Reisetid/Arbeidstid erstatter «Før som reisetid likevel»", () => {
    expect(kort).not.toContain("forSomReisetidLikevel");
    expect(kort).not.toContain("lagreSomReisetid");
    expect(kort).toContain('t("timer.reiseKort.foresSom")');
    // FASIT Q2 (Kenneth 2026-12-08): byttet fryser tidene som vises (`foresSomBytte.test.ts`).
    expect(kort).toContain("onPress={() => setManuell((m) => foresSomBytte(m, resultat, k))}");
  });

  it("🔴 Antall-felt (Q3) og arbeidReiseRetning i lagringen", () => {
    expect(kort).toContain('endreFelt({ felt: "antall", verdi: tilMinutter(tekst) })');
    expect(kort).toMatch(/\{antallFelt\}[\s\S]*\{antallFelt\}/);
    expect(kort).toContain("arbeidReiseRetning = arbeidReiseRetningFor(");
  });

  it("🔴 Bekreft dag: ført reise er trykkbar og åpner reisevinduet med reisen", () => {
    expect(bekreft).toContain("onPress={() => setRedigerReiseIndeks(i)}");
    expect(bekreft).toContain("start={redigerReiseIndeks != null ? reiseKortStartFor(redigerReiseIndeks) : undefined}");
    // Rettet tid festes i reisekjeden under reisens nøkkel (RETUR: ren funksjon, testet i `manuellReiseRetting.test.ts`).
    // Endret av vedtak Kenneth 2026-12-08 (reise under terskel): kallet bærer også kantflytten (simulator steg 1).
    expect(bekreft).toContain("lagreManuellReise(x, { indeks, reise: ny, tidRettet: l.tidRettet, dato, kant })");
  });

  // Endret av vedtak Kenneth 2026-12-08 (reise under terskel): nøklene kortet nå bruker.
  it("i18n: «Føres som»-tekstene finnes i nb og en", () => {
    for (const sprak of ["nb", "en"]) {
      const j = JSON.parse(les(`../../../../../packages/shared/src/i18n/${sprak}.json`));
      for (const n of ["timer.reiseKort.foresSom", "timer.reiseKort.arbeidstid", "timer.reiseKort.underTerskelInfo"]) {
        expect(j[n] ?? n.split(".").reduce((o: unknown, k) => (o as Record<string, unknown>)?.[k], j)).toBeTruthy();
      }
    }
  });
});

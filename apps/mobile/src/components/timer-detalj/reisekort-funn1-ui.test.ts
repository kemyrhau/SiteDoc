/**
 * Funn 1 (Kenneth 2026-12-07): «jeg kan ikke styre reisetiden til noe annet dersom jeg må. Jeg kan
 * heller ikke redigere reisetiden. Dette er forskjellig fra Webb.» Mobil følger web: Start/Slutt
 * også med kjent oppmøtested, «Før som reisetid likevel» under terskel, og ført reise i Bekreft dag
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
    expect(kort).toContain("onFraEndret={(hhmm) => setManuell((m) => ({ ...m, startTid: hhmm }))}");
  });

  it("🔴 under terskel: «Før som reisetid likevel» setter føringsvalget og lagrer", () => {
    expect(kort).toContain('t("timer.reiseKort.forSomReisetidLikevel")');
    expect(kort).toContain('setManuell((m) => ({ ...m, kategoriValg: "reisetid" }));');
    expect(kort).toMatch(/lagreSomReisetid \|\| resultat\.klassifisering\?\.kategori !== "reisetid"/);
  });

  it("🔴 Bekreft dag: ført reise er trykkbar og åpner reisevinduet med reisen", () => {
    expect(bekreft).toContain("onPress={() => setRedigerReiseIndeks(i)}");
    expect(bekreft).toContain("start={redigerReiseIndeks != null ? reiseKortStartFor(redigerReiseIndeks) : undefined}");
    // Rettet tid festes i reisekjeden under reisens nøkkel (RETUR: ren funksjon, testet i `manuellReiseRetting.test.ts`).
    expect(bekreft).toContain("lagreManuellReise(x, { indeks, reise: ny, tidRettet: l.tidRettet, dato })");
  });

  it("i18n: knappeteksten finnes i nb og en", () => {
    for (const sprak of ["nb", "en"]) {
      const j = JSON.parse(les(`../../../../../packages/shared/src/i18n/${sprak}.json`));
      expect(j["timer.reiseKort.forSomReisetidLikevel"] ?? j.timer?.reiseKort?.forSomReisetidLikevel).toBeTruthy();
    }
  });
});

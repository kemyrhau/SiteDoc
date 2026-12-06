import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Runde 43 steg 2 (orkestrator 2026-12-06, hull rettet uten hjemmel):
 * 1. Etter «Ja, slett» sto varen igjen på skjermen til siden ble lastet på nytt — databasen var
 *    tom. Begge slett-mutasjonene for timerad henter vare-lista på nytt.
 * 2. «+ Reise → Annet sted»: Lagre var grå uten forklaring når Start/Slutt manglet.
 */
const side = readFileSync(resolve(__dirname, "page.tsx"), "utf8");
const reise = readFileSync(resolve(__dirname, "ReiseKort.tsx"), "utf8");

describe("runde 43 — retting", () => {
  it("hver fjernTimerRad-mutasjon invaliderer vare-lista", () => {
    const blokker = side.split("trpc.timer.dagsseddel.fjernTimerRad.useMutation(").slice(1);
    expect(blokker.length).toBe(2);
    for (const b of blokker) {
      const onSuccess = b.slice(0, b.indexOf("onError"));
      expect(onSuccess).toContain("utils.vareforbruk.hentMineForDato.invalidate()");
    }
  });

  it("reisevinduet forklarer manglende Start/Slutt før aktivitet", () => {
    const i = reise.indexOf("const forklaring =");
    const blokk = reise.slice(i, i + 3000);
    const tid = blokk.indexOf('t("timer.reiseKort.sperre.fyllStartSlutt")');
    const akt = blokk.lastIndexOf('t("timer.feil.aktivitetPaakrevd")');
    expect(tid).toBeGreaterThan(0);
    expect(tid).toBeLessThan(akt);
  });
});

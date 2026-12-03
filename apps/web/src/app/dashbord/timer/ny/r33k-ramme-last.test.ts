/**
 * R33-K (Kenneth 2026-12-03, valg a): Fra og Til i «Arbeidstid i dag» kan ikke redigeres —
 * verken på «Ny dagsseddel» eller i «Rediger header» på detaljsiden. De vises som tekst fra
 * kalenderen/firmaet; tid rettes på radene. Pause kan fortsatt redigeres på «Ny dagsseddel».
 *
 * Kildevakt: begge sidene er store og tRPC-tunge; vakten leser «Arbeidstid i dag»-blokken og
 * blir rød hvis Fra eller Til igjen blir et felt (time-input eller setter i onChange).
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const nySide = readFileSync(resolve(__dirname, "page.tsx"), "utf8");
const detaljSide = readFileSync(resolve(__dirname, "../[id]/page.tsx"), "utf8");

/** Blokken fra «Arbeidstid i dag»-overskriften til neste felt etter rammen (beskrivelse). */
function rammeBlokk(kilde: string, start: number): string {
  const fra = kilde.indexOf('t("timer.arbeidstidIDag")', start);
  expect(fra).toBeGreaterThan(-1);
  const til = kilde.indexOf('t("timer.felt.beskrivelse")', fra);
  expect(til).toBeGreaterThan(fra);
  return kilde.slice(fra, til);
}

describe("R33-K — Fra og Til kan ikke redigeres", () => {
  it("«Ny dagsseddel»: Fra og Til er tekst, Pause er et felt", () => {
    const blokk = rammeBlokk(nySide, 0);
    expect(blokk).not.toMatch(/type="time"/);
    expect(blokk).not.toMatch(/setStartAt|setEndAt/);
    expect(blokk).toMatch(/data-testid="ramme-fra"[^>]*>\s*\{startAt \|\| "—"\}/);
    expect(blokk).toMatch(/data-testid="ramme-til"[^>]*>\s*\{endAt \|\| "—"\}/);
    // Pause kan redigeres som før.
    expect(blokk).toMatch(/type="number"[\s\S]*value=\{pauseMin\}[\s\S]*onChange=\{\(e\) => \{\s*setPauseMin\(/);
  });

  it("«Ny dagsseddel»: Fra og Til settes bare fra kalenderen/firmaet", () => {
    const settere = nySide.match(/setStartAt\([^)]*\)|setEndAt\([^)]*\)/g) ?? [];
    expect(settere.sort()).toEqual(
      [
        "setEndAt(STANDARD_ARBEIDSTID_FALLBACK.sluttTid)",
        "setEndAt(effektiv.sluttTid)",
        "setStartAt(STANDARD_ARBEIDSTID_FALLBACK.startTid)",
        "setStartAt(effektiv.startTid)",
      ].sort(),
    );
  });

  it("«Rediger header»: Fra og Til er tekst og har ingen setter", () => {
    const dialogStart = detaljSide.indexOf("function RedigerHeaderDialog(");
    expect(dialogStart).toBeGreaterThan(-1);
    const dialog = detaljSide.slice(dialogStart);
    const blokk = rammeBlokk(detaljSide, dialogStart);
    expect(blokk).not.toMatch(/type="time"/);
    expect(dialog).not.toMatch(/setStartAt|setEndAt/);
    expect(blokk).toMatch(/data-testid="ramme-fra"[^>]*>\s*\{startAt \|\| "—"\}/);
    expect(blokk).toMatch(/data-testid="ramme-til"[^>]*>\s*\{endAt \|\| "—"\}/);
  });
});

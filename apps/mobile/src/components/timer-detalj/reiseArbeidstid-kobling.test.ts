/**
 * Reise under terskel (Kenneth 2026-12-08): «Reisen blir en egen rad med merket «Reise», men føres
 * som arbeidstid.» Logikken er testet i `reiseArbeidstid.test.ts`, `dagsforslag.arbeidReise.test.ts`
 * og `kortIdLokal.test.ts`; her vaktes koblingen i skjermene (kildeskanning).
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const les = (rel: string) => fs.readFileSync(path.join(__dirname, rel), "utf8");

describe("reise under terskel — koblingen i skjermene", () => {
  const dag = les("prosjektkort/DagSeksjon.tsx");
  const oversikt = les("prosjektkort/ProsjektkortDagsoversikt.tsx");
  const bekreft = les("../../../app/timer/bekreft-dag.tsx");

  it("🔴 DagSeksjon: arbeidstid-reisen står i reiselista og åpner reisevinduet", () => {
    expect(dag).toContain("timerRader.filter((r) => erReiseMerket(r, erReise(r)))");
    // Endret av vedtak Kenneth 2026-12-08 (reise under terskel): simulator steg 4 — all lagret reise
    // (også reisetid) åpner reisevinduet; kategorien kommer fra raden (`reiseKortStartFraRad`).
    expect(dag).toContain("aapnesIReiseKort({ ...r, erReise: erReise(r) }) ? setRedigerReise(r)");
    expect(dag).toContain("start={reiseKortStartFraRad({ ...redigerReise, erReise: erReise(redigerReise) })}");
  });

  it("🔴 DagSeksjon: lagring flytter jobbens kant og skriver merket", () => {
    expect(dag).toContain("lokalKantFlytt({");
    // FASIT Q2: reisetid inne i jobben flytter også kanten (`kantRetning`).
    expect(dag).toContain("retning: l.kantRetning,");
    // RETUR 2 steg 2 (simulator 2026-12-08): lagret reise byttet til Arbeidstid får merket fra
    // `reiseRetning` når vinduet ikke bærer det (`merkeVedLagring`).
    expect(dag).toContain("merkeVedLagring(l, gammel ? { ...gammel, erReise: erReise(gammel) } : null),\n    );");
    expect(dag).toContain("utenRadId: gammel?.id ?? null");
  });

  it("🔴 prosjektkortet: arbeidstid-reisen er ikke kortlinje, men teller i arbeidssummen", () => {
    expect(oversikt).toContain("oversiktTimer.filter((r) => !r.erReise && !arbeidReiseIder.has(r.id))");
    expect(oversikt).toContain("arbeid: kortSum.arbeid + arbeidReiseSum");
  });

  it("🔴 Bekreft dag: merket «Reise» og arbeidReiseRetning i utkastet", () => {
    expect(bekreft).toContain("arbeidReiseRetning: l.arbeidReiseRetning,");
    expect(bekreft).not.toMatch(/r\.reiseSpor && !r\.reiseSpor\.erReise\s*\?\s*"timer\.prosjektkort\.kolonne\.arbeid"/);
    expect(bekreft).toContain('m.arbeidReiseRetning ? "arbeidstid" : null');
    // RE-GATE 2 V2 (Kontrollør 2026-12-08): arbeiderens egen Fra/Til tar bort merket «mot reisen»
    // (ellers rundes rettet tid aldri) — skjermens `rettDato` går gjennom `rettDatoEndring`.
    expect(bekreft).toContain("perDato: { ...r.perDato, [dato]: rettDatoEndring(r.perDato?.[dato], endring) },");
  });
});

// RETUR 6 V2 (Kontrollør RE-GATE 4, 2026-12-08): som web `page.tsx` `jobb` — en reise ført som
// arbeidstid er ikke kortets arbeidsrad for maskin (kandidat, og `kandidater[0]` ved flytt).
describe("RETUR 6 V2 — prosjektkortets maskinkandidater uten arbeidstid-reise", () => {
  it("🔴 arbeidsraderPaaKort holder arbeidstid-reisen utenfor", () => {
    const kilde = les("prosjektkort/ProsjektkortDagsoversikt.tsx");
    const start = kilde.indexOf("const arbeidsraderPaaKort = ");
    expect(start).toBeGreaterThan(-1);
    const blokk = kilde.slice(start, kilde.indexOf("erReise: erReiseRadVisning", start));
    expect(blokk).toContain(".filter((r) => !arbeidReiseIder.has(r.id))");
  });
});

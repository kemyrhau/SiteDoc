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
    expect(dag).toContain("r.arbeidReiseRetning != null && !erReise(r) ? setArbeidReise(r)");
    expect(dag).toContain('kategoriValg: "arbeidstid"');
  });

  it("🔴 DagSeksjon: lagring flytter jobbens kant og skriver merket", () => {
    expect(dag).toContain("lokalKantFlytt({");
    // FASIT Q2: reisetid inne i jobben flytter også kanten (`kantRetning`).
    expect(dag).toContain("retning: l.kantRetning,");
    expect(dag).toContain("l.arbeidReiseRetning,\n    );");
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
  });
});

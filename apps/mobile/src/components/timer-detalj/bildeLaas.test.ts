import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { kjorBildeLaast } from "./bildeLaas";

// o13 pkt. 4 (Kenneth 2026-12-05, «bildet til diett forsvant»): galleriet bruker 2–3 s på å åpne,
// og etter valget går det 1–3 s før miniatyren kommer (målt i simulator 05.12). I det vinduet viste
// vinduet ingenting, og `disabled={arbeider}` slår først inn etter neste tegning — et dobbelttrykk
// rakk å starte to bildevalg. Låsen er synkron (ref), og «Behandler bildet …» vises hele veien.

describe("kjorBildeLaast — synkron lås mot dobbelttrykk", () => {
  it("andre trykk mens det første pågår, starter ikke et nytt bildevalg", async () => {
    const laas = { current: false };
    let kall = 0;
    let slipp!: () => void;
    const arbeid = () =>
      new Promise<void>((r) => {
        kall++;
        slipp = r;
      });
    const tilstand: boolean[] = [];
    const a = kjorBildeLaast(laas, arbeid, (b) => tilstand.push(b));
    const b = kjorBildeLaast(laas, arbeid, (b) => tilstand.push(b));
    expect(kall).toBe(1);
    slipp();
    await Promise.all([a, b]);
    expect(tilstand).toEqual([true, false]);
    expect(laas.current).toBe(false);
  });

  it("låsen slippes også når bildevalget feiler", async () => {
    const laas = { current: false };
    await expect(
      kjorBildeLaast(laas, async () => { throw new Error("avbrutt"); }, () => {}),
    ).rejects.toThrow("avbrutt");
    expect(laas.current).toBe(false);
    let kall = 0;
    await kjorBildeLaast(laas, async () => { kall++; }, () => {});
    expect(kall).toBe(1);
  });
});

const les = (fil: string) => readFileSync(resolve(__dirname, fil), "utf8");

describe("bildevalgene bruker låsen og viser «Behandler bildet …»", () => {
  // TilleggSeksjon: VedleggSeksjon. UtleggSeksjon: VedleggSeksjon + UtleggRadModal (ny rad).
  for (const [fil, antall] of [["TilleggSeksjon.tsx", 1], ["UtleggSeksjon.tsx", 2]] as const) {
    it(`${fil}: ${antall} bildevalg går gjennom useBildeLaas og viser behandler-teksten`, () => {
      const kilde = les(fil);
      expect(kilde.match(/useBildeLaas\(\)/g)?.length ?? 0).toBe(antall);
      expect(kilde.match(/<BehandlerBilde \/>/g)?.length ?? 0).toBe(antall);
      // Ingen bildevalg rundt låsen: taBilde/velgBilde kalles bare inne i kjor(...).
      expect(kilde).not.toMatch(/setArbeider\(true\);\s*try \{\s*const res = kilde === "kamera"/);
    });

    // Kontrollør gate J (ii): «Ingen vedlegg» skal ikke stå samtidig med «Behandler bildet …».
    it(`${fil}: «Ingen vedlegg» skjules mens bildet behandles`, () => {
      const kilde = les(fil);
      const ingen = [...kilde.matchAll(/t\("timer\.vedlegg\.ingen"\)/g)];
      expect(ingen.length).toBe(1);
      const foran = kilde.slice(Math.max(0, ingen[0]!.index! - 160), ingen[0]!.index!);
      expect(foran).toMatch(/!arbeider && \(?\s*<Text[^>]*>\s*\{?$/);
    });
  }
});

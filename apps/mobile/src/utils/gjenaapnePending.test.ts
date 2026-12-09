import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// o13 (Kenneth 2026-12-05, «Hele utlegget og tillegget ble borte»): Gjenåpne skrev «synced» over
// «pending» på tre steder, og neste pull slettet linjer som ikke var sendt. Alle Gjenåpne-veiene skal
// gå gjennom `settSedelKladdLokalt` (rører ikke syncStatus). Atferden testes i timerSync.test.ts;
// her vaktes at ingen vei skriver sin egen kopi. Mobil har ikke komponent-tester: kildevakt.
const les = (fil: string) => readFileSync(resolve(__dirname, "../..", fil), "utf8");

describe("Gjenåpne skriver aldri «synced» over «pending»", () => {
  it("settSedelKladdLokalt setter ikke syncStatus", () => {
    const kilde = les("src/utils/sendtDag.ts");
    const kropp = kilde.slice(kilde.indexOf("export function settSedelKladdLokalt"));
    expect(kropp.slice(0, kropp.indexOf("\n}\n"))).not.toContain("syncStatus");
  });

  for (const fil of [
    "app/timer/[id].tsx",
    "src/components/timer-detalj/prosjektkort/useGjenaapneDagsseddel.ts",
    "src/hooks/useArbeidsdag.ts",
    "app/timer/bekreft-dag.tsx",
  ]) {
    it(`${fil}: gjenåpning går gjennom settSedelKladdLokalt`, () => {
      const kilde = les(fil);
      expect(kilde).toContain("settSedelKladdLokalt(");
      expect(kilde).not.toMatch(/status: "draft",\s*syncStatus: "synced"/);
    });
  }
});

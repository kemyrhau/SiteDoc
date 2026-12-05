import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect } from "vitest";

// Slett bilde (Kontrollør-RETUR 2026-12-05): telefonen sender vedlegg-id-ene den kjente pr. sendt
// felt (`baseVedlegg`, fra `basisRef` — server-synket basis, også offline) i samme synk-kall.
const her = dirname(fileURLToPath(import.meta.url));
const utenKommentarer = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
const HOOKS = [les("useSjekklisteSkjema.ts"), les("useOppgaveSkjema.ts")];
function les(f: string) {
  return utenKommentarer(readFileSync(join(her, f), "utf-8"));
}
const sender = (k: string) =>
  /data: utenLokale,\s*base,\s*baseVedlegg: byggBaseVedlegg\(sendteIder, \(id\) => basisRef\.current\[id\]\),\s*\}\);/.test(k);

describe("telefon-hookene sender baseVedlegg", () => {
  it("sjekkliste og oppgave", () => {
    for (const k of HOOKS) expect(sender(k)).toBe(true);
  });
  it("negativkontroll", () => {
    for (const k of HOOKS) {
      const m = k.replace(/\s*baseVedlegg: byggBaseVedlegg\([^\n]*\n/, "\n");
      expect(m).not.toBe(k);
      expect(sender(m)).toBe(false);
    }
  });
});

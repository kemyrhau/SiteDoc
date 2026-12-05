import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";

// Slett bilde (Kontrollør-RETUR 2026-12-05): web sender vedlegg-id-ene den kjente pr. sendt felt
// (`baseVedlegg`) — serveren sletter bare disse — og flytter basisen til det som ble sendt.
const utenKommentarer = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
const HOOKS = {
  sjekkliste: utenKommentarer(readFileSync(join(__dirname, "../useSjekklisteSkjema.ts"), "utf-8")),
  oppgave: utenKommentarer(readFileSync(join(__dirname, "../useOppgaveSkjema.ts"), "utf-8")),
};
const DOK = { sjekkliste: "sjekklisteId", oppgave: "oppgaveId" } as const;
const vakter = {
  init: (k: string) =>
    /basisVedleggRef\.current = Object\.fromEntries\(\s*Object\.entries\(initialisert\)\.map\(\(\[id, fv\]\) => \[id, vedleggIder\(fv\)\]\),?\s*\);/.test(k),
  sender: (k: string, dok: string) =>
    k.includes("const baseVedlegg = Object.fromEntries(sendt.map((id) => [id, basisVedleggRef.current[id] ?? []]));") &&
    k.includes(`oppdaterDataMutasjon.mutateAsync({ id: ${dok}, data, base, baseVedlegg })`),
  avanserer: (k: string) => k.includes("for (const id of sendt) basisVedleggRef.current[id] = vedleggIder(data[id]);"),
};

describe("web-hookene sender baseVedlegg", () => {
  for (const navn of ["sjekkliste", "oppgave"] as const) {
    it(navn, () => {
      const k = HOOKS[navn];
      expect(vakter.init(k)).toBe(true);
      expect(vakter.sender(k, DOK[navn])).toBe(true);
      expect(vakter.avanserer(k)).toBe(true);
    });
    it(`${navn}: negativkontroll`, () => {
      const k = HOOKS[navn];
      const m1 = k.replace("data, base, baseVedlegg }", "data, base }");
      const m2 = k.replace("basisVedleggRef.current[id] = vedleggIder(data[id]);", "");
      const m3 = k.replace("[id, vedleggIder(fv)]", "[id, []]");
      for (const m of [m1, m2, m3]) expect(m).not.toBe(k);
      expect(vakter.sender(m1, DOK[navn])).toBe(false);
      expect(vakter.avanserer(m2)).toBe(false);
      expect(vakter.init(m3)).toBe(false);
    });
  }
});

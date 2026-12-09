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
    k.includes(`oppdaterDataMutasjon.mutateAsync({ id: ${dok}, data, base, baseVedlegg, baseVedleggUrl })`),
  avanserer: (k: string) =>
    /for \(const id of sendt\) \{\s*basisVedleggRef\.current\[id\] = vedleggIder\(data\[id\]\);/.test(k),
  // Rydd pil-kopi: url-basisen settes ved init, sendes for vedleggene i baseVedlegg og avanseres.
  urlInit: (k: string) => k.includes("basisVedleggUrlRef.current = vedleggUrler(initialisert);"),
  urlSender: (k: string) =>
    k.includes("const baseVedleggUrl = byggBaseVedleggUrl(baseVedlegg, basisVedleggUrlRef.current);"),
  urlAvanserer: (k: string) => k.includes("Object.assign(basisVedleggUrlRef.current, vedleggUrler(data[id]));"),
};

describe("web-hookene sender baseVedlegg", () => {
  for (const navn of ["sjekkliste", "oppgave"] as const) {
    it(navn, () => {
      const k = HOOKS[navn];
      expect(vakter.init(k)).toBe(true);
      expect(vakter.sender(k, DOK[navn])).toBe(true);
      expect(vakter.avanserer(k)).toBe(true);
      expect(vakter.urlInit(k)).toBe(true);
      expect(vakter.urlSender(k)).toBe(true);
      expect(vakter.urlAvanserer(k)).toBe(true);
    });
    it(`${navn}: negativkontroll`, () => {
      const k = HOOKS[navn];
      const m1 = k.replace("data, base, baseVedlegg, baseVedleggUrl }", "data, base, baseVedlegg }");
      const m2 = k.replace("basisVedleggRef.current[id] = vedleggIder(data[id]);", "");
      const m3 = k.replace("[id, vedleggIder(fv)]", "[id, []]");
      for (const m of [m1, m2, m3]) expect(m).not.toBe(k);
      expect(vakter.sender(m1, DOK[navn])).toBe(false);
      expect(vakter.avanserer(m2)).toBe(false);
      expect(vakter.init(m3)).toBe(false);
      const m4 = k.replace("vedleggUrler(initialisert);", "{};");
      const m5 = k.replace("byggBaseVedleggUrl(baseVedlegg, basisVedleggUrlRef.current)", "{}");
      const m6 = k.replace("Object.assign(basisVedleggUrlRef.current, vedleggUrler(data[id]));", "");
      for (const m of [m4, m5, m6]) expect(m).not.toBe(k);
      expect(vakter.urlInit(m4)).toBe(false);
      expect(vakter.urlSender(m5)).toBe(false);
      expect(vakter.urlAvanserer(m6)).toBe(false);
    });
  }
});

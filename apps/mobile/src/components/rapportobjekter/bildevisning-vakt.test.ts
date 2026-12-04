import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect } from "vitest";

// ORDRE 2026-12-04 «Bildevisning i sjekkliste» (telefon). Mobil har ingen renderer — kildevakter.
// - Trykk på et bilde åpner fullskjermvisningen, også i lesemodus.
// - Langt trykk gir markeringen (verktøylinja) som før; ingen funksjon fjernes.
// - «Annoter» i visningen bare utenfor lesemodus, og den går via dagens annotering.

const her = dirname(fileURLToPath(import.meta.url));
const utenKommentarer = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
const FELT = utenKommentarer(readFileSync(join(her, "FeltDokumentasjon.tsx"), "utf-8"));
const VISNING = utenKommentarer(readFileSync(join(her, "..", "BildeVisning.tsx"), "utf-8"));

const trykkAapnerVisning = (k: string) =>
  /onPress=\{\(\) => \{\s*if \(v\.type === "bilde"\) \{\s*settVisningIndeks\(/.test(k);
const langtTrykkMarkerer = (k: string) =>
  /onLongPress=\{\(\) => \{\s*if \(leseModus\) return;\s*settValgtVedleggId\(erValgt \? null : v\.id\);/.test(k);
const annoterIkkeILesemodus = (k: string) => /onAnnoter=\{\s*leseModus\s*\?\s*undefined/.test(k);
const annoterViaDagensVei = (k: string) =>
  /settValgtVedleggId\(id\);\s*settAnnoteringBilde\(annoteringsApning\(v\)\.kilde\);/.test(k);

describe("bildevisning (telefon) — kildevakter", () => {
  it("trykk åpner visningen før lesemodus-sjekken; langt trykk markerer", () => {
    expect(trykkAapnerVisning(FELT)).toBe(true);
    expect(langtTrykkMarkerer(FELT)).toBe(true);
    expect(FELT).toContain("<BildeVisning");
  });

  it("Annoter i visningen: ikke i lesemodus, samme vei som verktøylinja", () => {
    expect(annoterIkkeILesemodus(FELT)).toBe(true);
    expect(annoterViaDagensVei(FELT)).toBe(true);
    // Verktøylinjas Annoter står (ingen funksjon fjernet).
    expect(FELT).toContain("onPress={håndterAnnoter}");
  });

  it("visningen zoomer med gest (iOS + Android), sveip sperres når zoomet, «n / N»", () => {
    expect(VISNING).toContain("Gesture.Pinch()");
    expect(VISNING).toContain("scrollEnabled={!zoomet}");
    expect(VISNING).toContain('t("bildevisning.teller"');
    expect(VISNING).toContain("<GestureHandlerRootView");
  });

  it("negativkontroll: mutanter gir rødt", () => {
    const lesemodusFoerst = FELT.replace(
      /onPress=\{\(\) => \{\s*if \(v\.type === "bilde"\)/,
      'onPress={() => {\n                  if (leseModus) return;\n                  if (v.type === "bilde")',
    );
    const utenLangtTrykk = FELT.replace("onLongPress={", "onPressOut={");
    const annoterAlltid = FELT.replace(/onAnnoter=\{\s*leseModus\s*\?\s*undefined\s*:/, "onAnnoter={");
    const egenAnnotering = FELT.replace("settAnnoteringBilde(annoteringsApning(v).kilde);", "settAnnoteringBilde(v.url);");
    for (const [m, vakt] of [
      [lesemodusFoerst, trykkAapnerVisning],
      [utenLangtTrykk, langtTrykkMarkerer],
      [annoterAlltid, annoterIkkeILesemodus],
      [egenAnnotering, annoterViaDagensVei],
    ] as const) {
      expect(m).not.toBe(FELT);
      expect(vakt(m)).toBe(false);
    }
  });
});

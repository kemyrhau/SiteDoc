import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect, vi } from "vitest";
import {
  visningsIndeks,
  meldLukketStraks,
  onDismissFor,
  lukkVisning,
  trykkAnnoter,
  annoterEtterLukk,
  hentAnnoterEtterLukk,
  pilIndeks,
} from "./bildeVisningFlyt";

// ORDRE 2026-12-04 «Bildevisning i sjekkliste» (telefon, Kontrollør-RETUR pkt 3).
// FASIT: «hvis jeg trykker i bildet, så ønsker jeg at bildet vises i … appen» / «fra et åpent
// bilde er det fint å kunne aktivere annotering ved behov».

const BILDER = [{ id: "a" }, { id: "b" }, { id: "c" }];

/**
 * Simulerer feltet + visningen slik komponentene kobler dem: feltets tilstand (åpen indeks,
 * husket bilde, åpnet annotering) og modalens `onDismiss`, som bare iOS kaller.
 */
function felt(os: string) {
  const t = { indeks: null as number | null, annotert: [] as string[] };
  const husk = { current: null as string | null };
  const sett = (i: number | null) => { t.indeks = i; };
  const onLukket = () => {
    const id = hentAnnoterEtterLukk(husk);
    if (id) t.annotert.push(id);
  };
  return {
    t,
    trykk: (id: string) => sett(visningsIndeks(BILDER, id)),
    annoter: () => trykkAnnoter(os, BILDER[t.indeks ?? 0].id, (id) => annoterEtterLukk(id, husk, sett), onLukket),
    lukk: () => lukkVisning(os, () => sett(null), onLukket),
    /** Modalen er borte: iOS kaller `onDismiss`, Android har ingen. */
    modalBorte: () => onDismissFor(os, onLukket)?.(),
  };
}

describe("bildevisning (telefon) — flyt", () => {
  it("‹ › blar ett bilde og stopper i endene (som sveipet)", () => {
    expect(pilIndeks(0, 3, 1)).toBe(1);
    expect(pilIndeks(1, 3, -1)).toBe(0);
    expect(pilIndeks(2, 3, 1)).toBeNull();
    expect(pilIndeks(0, 3, -1)).toBeNull();
    expect(pilIndeks(0, 1, 1)).toBeNull();
  });

  it("trykk på bilde 2 åpner visningen på bilde 2 («2 / 3»)", () => {
    expect(visningsIndeks(BILDER, "b")).toBe(1);
    expect(visningsIndeks(BILDER, "c")).toBe(2);
    expect(visningsIndeks(BILDER, "x")).toBeNull();
    const f = felt("ios");
    f.trykk("b");
    expect(f.t.indeks).toBe(1);
  });

  it("bare iOS venter på onDismiss", () => {
    const cb = vi.fn();
    expect(onDismissFor("ios", cb)).toBe(cb);
    expect(onDismissFor("android", cb)).toBeUndefined();
    expect(meldLukketStraks("ios")).toBe(false);
    expect(meldLukketStraks("android")).toBe(true);
  });

  for (const os of ["ios", "android"]) {
    it(`${os}: Annoter lukker visningen, og annoteringen åpnes for bildet som vises etter lukk`, () => {
      const f = felt(os);
      f.trykk("c");
      f.annoter();
      expect(f.t.indeks).toBeNull();
      f.modalBorte();
      expect(f.t.annotert).toEqual(["c"]);
    });

    it(`${os}: lukk uten Annoter åpner ingen annotering`, () => {
      const f = felt(os);
      f.trykk("a");
      f.lukk();
      f.modalBorte();
      expect(f.t.indeks).toBeNull();
      expect(f.t.annotert).toEqual([]);
    });
  }

  it("iOS: annoteringen åpnes ikke før modalen er borte (to modaler oppå hverandre virker ikke)", () => {
    const f = felt("ios");
    f.trykk("b");
    f.annoter();
    expect(f.t.annotert).toEqual([]);
    f.modalBorte();
    expect(f.t.annotert).toEqual(["b"]);
  });
});

// Kildevakter: komponentene bruker flyten (ellers vokter testene over ingenting).
const her = dirname(fileURLToPath(import.meta.url));
const utenKommentarer = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
const FELT = utenKommentarer(readFileSync(join(her, "rapportobjekter", "FeltDokumentasjon.tsx"), "utf-8"));
const VISNING = utenKommentarer(readFileSync(join(her, "BildeVisning.tsx"), "utf-8"));

const vakter = {
  aapning: (k: string) => k.includes("settVisningIndeks(visningsIndeks(bildeVedlegg, v.id));"),
  annoter: (k: string) => /onAnnoter=\{\s*leseModus\s*\?\s*undefined\s*:\s*\(id\) => annoterEtterLukk\(id, annoterEtterLukkRef, settVisningIndeks\)/.test(k),
  lukket: (k: string) => k.includes("const id = hentAnnoterEtterLukk(annoterEtterLukkRef);") && k.includes("onLukket={visningLukket}"),
  dismiss: (k: string) => k.includes("onDismiss={onDismissFor(Platform.OS, onLukket)}"),
  lukk: (k: string) => k.includes("lukkVisning(Platform.OS, onLukk, onLukket)") && k.includes("onRequestClose={lukk}"),
  piler: (k: string) =>
    k.includes("pilIndeks(gyldig, bilder.length, -1)") && k.includes("pilIndeks(gyldig, bilder.length, 1)") &&
    k.includes("onPress={() => gaaTil(forrige)}") && k.includes("onPress={() => gaaTil(neste)}") &&
    // Pila skal faktisk bla lista, ikke bare bytte teller (Kontrollør P3).
    /const gaaTil = \(ny: number \| null\) => \{\s*if \(ny === null\) return;\s*listeRef\.current\?\.scrollToIndex\(\{ index: ny, animated: true \}\);/.test(k),
  annoterKnapp: (k: string) => k.includes("onPress={() => trykkAnnoter(Platform.OS, aktiv.id, onAnnoter, onLukket)}"),
};

describe("bildevisning (telefon) — kildevakter for flyten", () => {
  it("feltet og visningen bruker flyten", () => {
    expect(vakter.aapning(FELT)).toBe(true);
    expect(vakter.annoter(FELT)).toBe(true);
    expect(vakter.lukket(FELT)).toBe(true);
    expect(vakter.dismiss(VISNING)).toBe(true);
    expect(vakter.lukk(VISNING)).toBe(true);
    expect(vakter.annoterKnapp(VISNING)).toBe(true);
    expect(vakter.piler(VISNING)).toBe(true);
  });

  it("negativkontroll: mutanter gir rødt", () => {
    const mutanter: [string, string, (k: string) => boolean][] = [
      [FELT, FELT.replace("settVisningIndeks(visningsIndeks(bildeVedlegg, v.id));", "settVisningIndeks(0);"), vakter.aapning],
      [FELT, FELT.replace("annoterEtterLukk(id, annoterEtterLukkRef, settVisningIndeks)", "settAnnoteringBilde(id)"), vakter.annoter],
      [VISNING, VISNING.replace("onDismiss={onDismissFor(Platform.OS, onLukket)}", ""), vakter.dismiss],
      [VISNING, VISNING.replace("onPress={() => gaaTil(neste)}", "onPress={() => undefined}"), vakter.piler],
      [VISNING, VISNING.replace("listeRef.current?.scrollToIndex({ index: ny, animated: true });", ""), vakter.piler],
      [VISNING, VISNING.replace("trykkAnnoter(Platform.OS, aktiv.id, onAnnoter, onLukket)", "onAnnoter(aktiv.id)"), vakter.annoterKnapp],
    ];
    for (const [kilde, m, vakt] of mutanter) {
      expect(m).not.toBe(kilde);
      expect(vakt(m)).toBe(false);
    }
  });
});

// RETUR 3 RUNDE 40 steg 2 — FASIT (Kenneth): «vi burde bare lukke anoterinen og gå tilbake til
// bildevisningen.» Mobil følger web: annotering åpnet FRA visningen → Ferdig/Avbryt åpner
// visningen igjen på samme bilde. Åpnet fra verktøylinja → ingen visning.
describe("tilbake til visningen etter annotering", () => {
  it("🔴 husket bilde → indeksen det står på, og glemmes etterpå", async () => {
    const m = await import("./bildeVisningFlyt");
    const husk = { current: "c" as string | null };
    expect(m.tilbakeTilVisning(husk, BILDER)).toBe(2);
    expect(husk.current).toBeNull();
    expect(m.tilbakeTilVisning(husk, BILDER)).toBeNull();
  });

  it("bildet er borte (slettet) → ingen visning", async () => {
    const m = await import("./bildeVisningFlyt");
    expect(m.tilbakeTilVisning({ current: "x" }, BILDER)).toBeNull();
  });

  it("🔴 feltet kobler det: visningen husker bildet, annoteringsmodalen åpner visningen igjen", () => {
    const kilde = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "rapportobjekter/FeltDokumentasjon.tsx"), "utf8");
    // Visningen lukket for å annotere → husk bildet for tilbaketuren.
    expect(kilde).toMatch(/visningLukket = useCallback\(\(\) => \{[\s\S]{0,400}tilbakeRef\.current = id;/);
    // Annoteringsmodalen: iOS venter på onDismiss, Android melder straks (som visningen).
    expect(kilde).toMatch(/onDismiss=\{onDismissFor\(Platform\.OS, annoteringLukket\)\}/);
    expect(kilde).toMatch(/const lukkAnnotering = useCallback\(\(\) => \{\s*settAnnoteringBilde\(null\);\s*if \(meldLukketStraks\(Platform\.OS\)\) annoteringLukket\(\);/);
    // Både Ferdig og Avbryt lukker via lukkAnnotering — ingen direkte settAnnoteringBilde(null) igjen.
    expect(kilde.match(/settAnnoteringBilde\(null\)/g)?.length).toBe(1);
    expect(kilde).toMatch(/settVisningIndeks\(tilbakeTilVisning\(tilbakeRef, vedleggRef\.current\.filter/);
  });
});

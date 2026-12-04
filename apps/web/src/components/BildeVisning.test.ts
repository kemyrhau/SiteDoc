import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect } from "vitest";

// ORDRE 2026-12-04 «Bildevisning i sjekkliste» + RETTING pkt 2: bildesiden (`BildeLightbox`) deler
// kjernen og zoomer som feltet; ellers som før — teller i metadata, stopp i endene, ingen Annoter. Sjekklistefeltet får zoom, går rundt, og tastaturet er av mens annoteringen ligger over.

const her = dirname(fileURLToPath(import.meta.url));
const utenKommentarer = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
const LIGHTBOX = utenKommentarer(readFileSync(join(her, "BildeLightbox.tsx"), "utf-8"));
const FELT = utenKommentarer(readFileSync(join(her, "rapportobjekter", "FeltDokumentasjon.tsx"), "utf-8"));

/** Innholdet i første `<BildeVisning … />`. */
const visning = (kilde: string) => {
  const i = kilde.indexOf("<BildeVisning");
  if (i < 0) return "";
  const slutt = kilde.slice(i).search(/\n\s*\/>\n\s*\);/);
  return slutt < 0 ? "" : kilde.slice(i, i + slutt);
};

const bildesidenRiktig = (kilde: string) => {
  const v = visning(kilde);
  return (
    !/\bzoom=\{false\}/.test(v) &&
    !v.includes("handlinger=") &&
    /\bvisTeller=\{false\}/.test(v) &&
    /\brundt=\{false\}/.test(v) &&
    v.includes("{aktivIndex + 1} / {bilder.length}")
  );
};

const feltetsVisning = (kilde: string) => {
  const v = visning(kilde);
  return (
    /\brundt\b(?!=\{false\})/.test(v) &&
    !/\bzoom=\{false\}/.test(v) &&
    v.includes("tastatur={annoteringVedleggId === null}") &&
    v.includes('storrelse="felt"') &&
    v.includes("setLightboxIdx(indeksEtterSletting(lightboxIdx, bildeVedlegg.length))") &&
    v.includes("settAnnoteringVedleggId(lbBilde.id)") &&
    /leseModus \? undefined/.test(v)
  );
};

describe("BildeVisning — kildevakter", () => {
  it("bildesiden: zoomer, teller i metadata, stopper i endene, ingen Annoter", () => {
    expect(bildesidenRiktig(LIGHTBOX)).toBe(true);
  });

  it("negativkontroll: bildesiden uten zoom eller med rundgang → vakta feiler", () => {
    const utenZoom = LIGHTBOX.replace("<BildeVisning", "<BildeVisning\n      zoom={false}");
    const rundt = LIGHTBOX.replace("rundt={false}", "rundt");
    expect(utenZoom).not.toBe(LIGHTBOX);
    expect(rundt).not.toBe(LIGHTBOX);
    expect(bildesidenRiktig(utenZoom)).toBe(false);
    expect(bildesidenRiktig(rundt)).toBe(false);
  });

  it("sjekklistefeltet: zoom, går rundt, Annoter i visningen, tastatur av under annoteringen, størrelse og slett-indeks som før", () => {
    expect(feltetsVisning(FELT)).toBe(true);
  });

  it("negativkontroll: feltet uten Annoter eller med zoom={false} → vakta feiler", () => {
    const utenAnnoter = FELT.replace("settAnnoteringVedleggId(lbBilde.id)", "void 0");
    const utenZoom = FELT.replace("<BildeVisning", "<BildeVisning\n            zoom={false}");
    const alltidTastatur = FELT.replace("tastatur={annoteringVedleggId === null}", "");
    const mindre = FELT.replace('storrelse="felt"', 'storrelse="bildeside"');
    const feilSlett = FELT.replace("indeksEtterSletting(lightboxIdx, bildeVedlegg.length)", "indeksEtterSletting(lightboxIdx + 1, bildeVedlegg.length)");
    for (const m of [utenAnnoter, utenZoom, alltidTastatur, mindre, feilSlett]) {
      expect(m).not.toBe(FELT);
      expect(feltetsVisning(m)).toBe(false);
    }
  });
});

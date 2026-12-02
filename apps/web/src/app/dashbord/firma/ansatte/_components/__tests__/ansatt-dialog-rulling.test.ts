import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * VAKTTEST 2026-12-02 (Kenneth runde 26 steg 4: «Personkortets modal vistes ikke nederst. mangler
 * scroll») — «Inviter ny ansatt» og «Rediger ansatt»: innholdet ruller innenfor skjermhøyden, og
 * knapperaden står fast nederst over testpanelet (`--sitedoc-bunn-dekket`).
 */
const kilde = readFileSync(join(__dirname, "../../page.tsx"), "utf-8");

function dialog(navn: "InviterModal" | "RedigerModal"): string {
  const start = kilde.indexOf(`function ${navn}(`);
  expect(start, navn).toBeGreaterThan(-1);
  const slutt = kilde.indexOf("\nfunction ", start + 1);
  return kilde.slice(start, slutt === -1 ? undefined : slutt);
}

describe("Ansatt-dialogene ruller, knappene er alltid synlige", () => {
  for (const navn of ["InviterModal", "RedigerModal"] as const) {
    it(`🔴 ${navn}: bakgrunnen holder av plass for testpanelet`, () => {
      expect(dialog(navn)).toMatch(
        /data-ansatt-dialog=""[\s\S]{0,200}paddingBottom: "calc\(1rem \+ var\(--sitedoc-bunn-dekket, 0px\)\)"/,
      );
    });

    it(`🔴 ${navn}: boksen er begrenset til tilgjengelig høyde og stabler loddrett`, () => {
      expect(dialog(navn)).toMatch(/className="flex max-h-full w-full max-w-md flex-col rounded-lg bg-white shadow-xl"/);
      expect(dialog(navn)).not.toMatch(/max-h-\[90vh\]/);
    });

    it(`🔴 ${navn}: feltene ruller, knapperaden ligger utenfor rulleflaten`, () => {
      const d = dialog(navn);
      expect(d).toMatch(/<form onSubmit=\{handleSubmit\} className="flex min-h-0 flex-1 flex-col">/);
      const inn = d.indexOf('data-dialog-innhold=""');
      const knapper = d.indexOf('data-dialog-knapper=""');
      expect(inn).toBeGreaterThan(-1);
      expect(knapper).toBeGreaterThan(inn);
      expect(d.slice(inn, inn + 120)).toMatch(/min-h-0 flex-1 space-y-4 overflow-y-auto/);
      // Rulleflaten lukkes før knapperaden: `</div>` rett foran knapperaden.
      expect(d.slice(0, knapper)).toMatch(/<\/div>\s*<div\s*$/);
      expect(d.slice(knapper, knapper + 120)).toMatch(/shrink-0/);
      expect(d.slice(knapper)).toMatch(/type="submit"/);
    });
  }
});

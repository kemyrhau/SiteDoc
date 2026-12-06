import { describe, it, expect } from "vitest";
import {
  KVITTERING_PDF_MAKS_BYTE,
  KVITTERING_PDF_MAKS_MB,
  erKvitteringPdf,
  kontrollerKvitteringFil,
  kvitteringPdfInnenforGrense,
} from "./kvitteringFil";

// Kenneth 2026-12-05 «Ja»: kvitteringer kan legges ved som PDF; PDF komprimeres ikke, men har grense.
describe("kvittering som PDF — felles regel", () => {
  it("grensen er 10 MB", () => {
    expect(KVITTERING_PDF_MAKS_MB).toBe(10);
    expect(KVITTERING_PDF_MAKS_BYTE).toBe(10 * 1024 * 1024);
  });

  it("PDF under/lik grensen godtas som pdf (sendes urørt)", () => {
    expect(kontrollerKvitteringFil("application/pdf", 300_000)).toEqual({ ok: true, art: "pdf" });
    expect(kontrollerKvitteringFil("application/pdf", KVITTERING_PDF_MAKS_BYTE)).toEqual({ ok: true, art: "pdf" });
  });

  it("PDF over grensen avvises med årsak pdfForStor", () => {
    expect(kontrollerKvitteringFil("application/pdf", KVITTERING_PDF_MAKS_BYTE + 1)).toEqual({ ok: false, aarsak: "pdfForStor" });
  });

  it("bilde går til komprimering uansett størrelse", () => {
    expect(kontrollerKvitteringFil("image/jpeg", 50 * 1024 * 1024)).toEqual({ ok: true, art: "bilde" });
    expect(kontrollerKvitteringFil("image/heic", 1)).toEqual({ ok: true, art: "bilde" });
  });

  it("annen type avvises", () => {
    expect(kontrollerKvitteringFil("application/msword", 10)).toEqual({ ok: false, aarsak: "ugyldigType" });
    expect(kontrollerKvitteringFil(undefined, 10)).toEqual({ ok: false, aarsak: "ugyldigType" });
  });

  it("erKvitteringPdf tåler store bokstaver og null", () => {
    expect(erKvitteringPdf("Application/PDF")).toBe(true);
    expect(erKvitteringPdf("image/jpeg")).toBe(false);
    expect(erKvitteringPdf(null)).toBe(false);
  });

  it("serverens sjekk: bare PDF over grensen avvises", () => {
    expect(kvitteringPdfInnenforGrense({ mimeType: "application/pdf", fileSize: KVITTERING_PDF_MAKS_BYTE })).toBe(true);
    expect(kvitteringPdfInnenforGrense({ mimeType: "application/pdf", fileSize: KVITTERING_PDF_MAKS_BYTE + 1 })).toBe(false);
    expect(kvitteringPdfInnenforGrense({ mimeType: "image/jpeg", fileSize: 50 * 1024 * 1024 })).toBe(true);
    expect(kvitteringPdfInnenforGrense({ mimeType: "application/octet-stream", fileSize: 50 * 1024 * 1024 })).toBe(true);
  });
});

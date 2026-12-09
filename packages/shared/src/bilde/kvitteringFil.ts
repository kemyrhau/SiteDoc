/**
 * Hva som kan legges ved som kvittering (tillegg/utlegg), felles for web, telefon og server.
 * Kenneth 2026-12-05 «Ja»: kvitteringer kan legges ved som PDF (web-filvelger og telefonens
 * dokumentvelger). Bilder komprimeres (`komprimering.ts`); PDF sendes urørt, men under en
 * størrelsesgrense.
 */
export const KVITTERING_PDF_MIME = "application/pdf";
/** 10 MB: skannet kvittering fra telefon ≈ 0,2–3 MB, nettbutikk-PDF < 1 MB. */
export const KVITTERING_PDF_MAKS_MB = 10;
export const KVITTERING_PDF_MAKS_BYTE = KVITTERING_PDF_MAKS_MB * 1024 * 1024;

export type KvitteringFilKontroll =
  | { ok: true; art: "bilde" | "pdf" }
  | { ok: false; aarsak: "pdfForStor" | "ugyldigType" };

export function erKvitteringPdf(mimeType: string | null | undefined): boolean {
  return (mimeType ?? "").toLowerCase() === KVITTERING_PDF_MIME;
}

/** Avgjør om en fil kan legges ved som kvittering. Bildets størrelse sjekkes ikke (komprimeres). */
export function kontrollerKvitteringFil(mimeType: string | null | undefined, storrelse: number): KvitteringFilKontroll {
  const type = (mimeType ?? "").toLowerCase();
  if (erKvitteringPdf(type)) {
    return storrelse > KVITTERING_PDF_MAKS_BYTE ? { ok: false, aarsak: "pdfForStor" } : { ok: true, art: "pdf" };
  }
  if (type.startsWith("image/")) return { ok: true, art: "bilde" };
  return { ok: false, aarsak: "ugyldigType" };
}

/**
 * Serverens sjekk (Zod-refine i `tilfoyTillegg-/tilfoyUtleggVedlegg`): bare PDF over grensen
 * avvises. Andre typer slippes som før (bilder komprimeres på klienten; eldre klienter sender
 * `application/octet-stream` når nettleseren ikke oppgir type).
 */
export function kvitteringPdfInnenforGrense(v: { mimeType: string; fileSize: number }): boolean {
  return !(erKvitteringPdf(v.mimeType) && v.fileSize > KVITTERING_PDF_MAKS_BYTE);
}

/**
 * RETUR 2 V3 (runde 65, Kenneth 2026-12-13 «1. ja»): PDF-avsnittet heter som oppsettet. Tekstene web sender til
 * `pdfEksport` må bære `avsnitt`, ellers står det stille «Detaljer» igjen.
 */
import { describe, it, expect } from "vitest";
import { byggLinjerPdfTekster, byggPosterPdfTekster } from "@/lib/timer-rapport-eksport";

const t = (k: string) => `T(${k})`;

describe("PDF-avsnittets overskrift følger oppsettet", () => {
  it("🔴 «Hver registrering for seg» sender sitt navn som avsnitt", () => {
    expect(byggLinjerPdfTekster(t).avsnitt).toBe("T(firma.timer.rapport.oppsett.linjer)");
  });
  it("🔴 «Én linje pr. jobb» sender sitt navn som avsnitt", () => {
    expect(byggPosterPdfTekster(t).avsnitt).toBe("T(firma.timer.rapport.oppsett.poster)");
  });
});

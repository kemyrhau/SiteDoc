import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// Kenneth 2026-12-05 «Ja»: PDF fra telefonens filvelger kan legges ved som kvittering.
// Telefonen følger webens regel (`kontrollerKvitteringFil`, 10 MB).
const getDocumentAsync = vi.fn();
const shareAsync = vi.fn();
const openURL = vi.fn();
const getInfoAsync = vi.fn();
vi.mock("expo-file-system/legacy", () => ({ getInfoAsync: (...a: unknown[]) => getInfoAsync(...a) }));
vi.mock("expo-document-picker", () => ({ getDocumentAsync: (...a: unknown[]) => getDocumentAsync(...a) }));
vi.mock("expo-sharing", () => ({ shareAsync: (...a: unknown[]) => shareAsync(...a) }));
vi.mock("react-native", () => ({ Linking: { openURL: (...a: unknown[]) => openURL(...a) } }));

import { velgKvitteringPdf, aapneKvitteringPdf } from "./kvitteringPdf";
import { KVITTERING_PDF_MAKS_BYTE } from "@sitedoc/shared";

beforeEach(() => {
  getDocumentAsync.mockReset();
  shareAsync.mockReset();
  openURL.mockReset();
  getInfoAsync.mockReset();
});

describe("velgKvitteringPdf", () => {
  it("ber dokumentvelgeren om PDF og kopi til cache (virker uten nett)", async () => {
    getDocumentAsync.mockResolvedValue({ canceled: true, assets: null });
    expect(await velgKvitteringPdf()).toBeNull();
    expect(getDocumentAsync).toHaveBeenCalledWith({ type: "application/pdf", copyToCacheDirectory: true });
  });

  it("PDF under grensen går gjennom urørt (samme uri, ingen komprimering)", async () => {
    getDocumentAsync.mockResolvedValue({ canceled: false, assets: [{ uri: "file:///c/a.pdf", size: 400_000, mimeType: "application/pdf" }] });
    expect(await velgKvitteringPdf()).toEqual({ uri: "file:///c/a.pdf", filstorrelse: 400_000 });
  });

  it("PDF over grensen avvises", async () => {
    getDocumentAsync.mockResolvedValue({ canceled: false, assets: [{ uri: "file:///c/s.pdf", size: KVITTERING_PDF_MAKS_BYTE + 1, mimeType: "application/pdf" }] });
    expect(await velgKvitteringPdf()).toEqual({ feil: "pdfForStor" });
  });

  // Gate D merknad 2: ukjent størrelse skal ikke slippe forbi grensen.
  it("ukjent størrelse leses fra fila og kontrolleres mot grensen", async () => {
    getDocumentAsync.mockResolvedValue({ canceled: false, assets: [{ uri: "file:///c/u.pdf", mimeType: "application/pdf" }] });
    getInfoAsync.mockResolvedValueOnce({ exists: true, size: 500_000 });
    expect(await velgKvitteringPdf()).toEqual({ uri: "file:///c/u.pdf", filstorrelse: 500_000 });
    expect(getInfoAsync).toHaveBeenCalledWith("file:///c/u.pdf");
    getInfoAsync.mockResolvedValueOnce({ exists: true, size: KVITTERING_PDF_MAKS_BYTE + 1 });
    expect(await velgKvitteringPdf()).toEqual({ feil: "pdfForStor" });
  });

  it("størrelse som ikke kan leses avvises", async () => {
    getDocumentAsync.mockResolvedValue({ canceled: false, assets: [{ uri: "file:///c/u.pdf", mimeType: "application/pdf" }] });
    getInfoAsync.mockResolvedValueOnce({ exists: false });
    expect(await velgKvitteringPdf()).toEqual({ feil: "pdfForStor" });
    getInfoAsync.mockRejectedValueOnce(new Error("ingen tilgang"));
    expect(await velgKvitteringPdf()).toEqual({ feil: "pdfForStor" });
  });

  it("kjent størrelse leser ikke fila", async () => {
    getDocumentAsync.mockResolvedValue({ canceled: false, assets: [{ uri: "file:///c/a.pdf", size: 400_000, mimeType: "application/pdf" }] });
    await velgKvitteringPdf();
    expect(getInfoAsync).not.toHaveBeenCalled();
  });
});

describe("aapneKvitteringPdf", () => {
  it("lokal fil åpnes via delingsarket, server-URL i nettleseren", async () => {
    await aapneKvitteringPdf("file:///lokal/a.pdf");
    expect(shareAsync).toHaveBeenCalledWith("file:///lokal/a.pdf", { mimeType: "application/pdf", UTI: "com.adobe.pdf" });
    await aapneKvitteringPdf("https://api.example/uploads/privat/a.pdf?sig=1");
    expect(openURL).toHaveBeenCalledWith("https://api.example/uploads/privat/a.pdf?sig=1");
  });
});

describe("kallstedene (kildevakter)", () => {
  const les = (rel: string) => readFileSync(resolve(__dirname, "..", rel), "utf8");
  const tillegg = les("components/timer-detalj/TilleggSeksjon.tsx");
  const utlegg = les("components/timer-detalj/UtleggSeksjon.tsx");
  const skriv = les("services/tilleggUtleggSkriv.ts");

  it("tillegg: PDF-knapp, PDF-mime i kø og lokal tabell, PDF-ikon, varsel via t()", () => {
    expect(tillegg).toContain('onPress={() => leggVed("pdf")}');
    expect(tillegg).toContain('const mimeType = kilde === "pdf" ? KVITTERING_PDF_MIME : "image/jpeg";');
    expect(tillegg.match(/^\s+mimeType,$/gm)?.length ?? 0).toBe(2);
    expect(tillegg).not.toContain('mimeType: "image/jpeg"');
    expect(tillegg).toContain("<KvitteringPdfIkon");
    expect(tillegg).toContain('t("timer.vedlegg.pdfForStor", { maks: KVITTERING_PDF_MAKS_MB })');
  });

  it("utlegg: PDF-knapp på lagret og ny rad, mime fra kvitteringen, PDF-ikon begge steder", () => {
    expect(utlegg).toContain('onPress={() => leggVed("pdf")}');
    expect(utlegg).toContain('onPress={() => taKvittering("pdf")}');
    // o13 vedtak A: + utkastbildet i nytt utlegg (lagreUtkastbilde) bærer mime-typen → 4.
    expect(utlegg.match(/mimeType: res\.mimeType,/g)?.length ?? 0).toBe(4);
    expect(utlegg).not.toContain('mimeType: "image/jpeg",');
    expect(utlegg.match(/<KvitteringPdfIkon/g)?.length ?? 0).toBe(2);
    expect(les("services/hentKvittering.ts")).toContain('t("timer.vedlegg.pdfForStor", { maks: KVITTERING_PDF_MAKS_MB })');
  });

  // Gate D merknad 1 (P14): ny rad som venter på lagring viser PDF-ikon, ikke <Image>.
  it("utlegg: pendingFoto-raden viser PDF-ikonet for PDF og bildet ellers", () => {
    const blokk = utlegg.slice(utlegg.indexOf("{pendingFoto ? ("), utlegg.indexOf("source={{ uri: pendingFoto.lokalSti }}"));
    expect(blokk).toMatch(/\{erKvitteringPdf\(pendingFoto\.mimeType\) \? \(\s*<KvitteringPdfIkon\s+uri=\{pendingFoto\.lokalSti\}/);
    expect(blokk).toContain(") : (\n");
    expect(blokk).toContain("<Image");
  });

  it("ny rad (skrivUtlegg) bærer kvitteringens mime, bilde som før uten mime", () => {
    expect(skriv.match(/mimeType: k\.mimeType \?\? "image\/jpeg",/g)?.length ?? 0).toBe(2);
  });

  it("bilder komprimeres fortsatt med kvitteringsprofilen", () => {
    expect(tillegg).toContain("await taBilde(true, KVITTERING_KOMPRIMERING) : await velgBilde(true, KVITTERING_KOMPRIMERING)");
    expect(les("services/hentKvittering.ts")).toContain("await taBilde(true, KVITTERING_KOMPRIMERING) : await velgBilde(true, KVITTERING_KOMPRIMERING)");
  });
});

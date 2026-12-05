// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeAll } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { nb } from "@sitedoc/shared";

// Kenneth 2026-12-05 «Ja»: «timeføringen viser et PDF-ikon» — bilde vises som før.
vi.mock("@/components/SignertBilde", () => ({
  SignertBilde: (p: { url: string; alt?: string }) => <img src={p.url} alt={p.alt ?? ""} data-testid="kvittering-bilde" />,
}));
vi.mock("@/components/SignertLenke", () => ({
  SignertLenke: (p: { url: string; children: React.ReactNode; title?: string }) => (
    <a href={p.url} title={p.title} data-testid="signert-lenke">{p.children}</a>
  ),
}));

import { KvitteringMiniatyr } from "../KvitteringMiniatyr";
import { Kvitteringer } from "../attestering/Kvitteringer";

beforeAll(async () => {
  if (!i18n.isInitialized) {
    await i18n.use(initReactI18next).init({
      lng: "nb",
      resources: { nb: { translation: nb as Record<string, string> } },
      interpolation: { escapeValue: false },
      react: { useSuspense: false },
    });
  }
});
afterEach(cleanup);

const pdf = { fileUrl: "/uploads/privat/a.pdf", fileName: "kvittering.pdf", mimeType: "application/pdf" };
const bilde = { fileUrl: "/uploads/privat/b.jpg", fileName: "kvittering.jpg", mimeType: "image/jpeg" };

describe("KvitteringMiniatyr (timer-detalj)", () => {
  it("PDF vises som PDF-ikon, ikke som bilde", () => {
    render(<KvitteringMiniatyr v={pdf} alt="x" className="h-14 w-14" />);
    expect(screen.getByTestId("kvittering-pdf")).toBeTruthy();
    expect(screen.queryByTestId("kvittering-bilde")).toBeNull();
  });

  it("bilde vises som miniatyr som før", () => {
    render(<KvitteringMiniatyr v={bilde} alt="x" className="h-14 w-14" />);
    expect(screen.getByTestId("kvittering-bilde")).toBeTruthy();
    expect(screen.queryByTestId("kvittering-pdf")).toBeNull();
  });

  it("aapnePdf: PDF åpnes via signert lenke; bilde får ingen lenke (redigeringsvisning uendret)", () => {
    render(<KvitteringMiniatyr v={pdf} alt="x" className="h-16 w-16" aapnePdf />);
    expect(screen.getByTestId("signert-lenke").getAttribute("href")).toBe(pdf.fileUrl);
    cleanup();
    render(<KvitteringMiniatyr v={bilde} alt="x" className="h-16 w-16" aapnePdf />);
    expect(screen.queryByTestId("signert-lenke")).toBeNull();
  });
});

describe("Kvitteringer (attestering)", () => {
  it("PDF får PDF-ikon, bilde miniatyr", () => {
    render(<Kvitteringer vedlegg={[{ id: "1", ...pdf }, { id: "2", ...bilde }]} />);
    expect(screen.getAllByTestId("kvittering-pdf")).toHaveLength(1);
    expect(screen.getAllByTestId("kvittering-bilde")).toHaveLength(1);
  });
});

describe("timer-detalj: kvitteringsopplasting godtar PDF", () => {
  const kilde = readFileSync(resolve(__dirname, "../../app/dashbord/timer/[id]/page.tsx"), "utf8");
  it("filvelgeren godtar PDF (tillegg + utlegg)", () => {
    expect(kilde.match(/accept="image\/\*,application\/pdf"/g)?.length ?? 0).toBe(2);
    expect(kilde).not.toMatch(/accept="image\/\*"/);
  });
  it("PDF sendes urørt, bilde komprimeres; PDF over grensen stoppes med t()", () => {
    expect(kilde.match(/const sendt = erKvitteringPdf\(fil\.type\) \? fil : await komprimerBilde\(fil, KVITTERING_KOMPRIMERING\);/g)?.length ?? 0).toBe(2);
    expect(kilde.match(/kontrollerKvitteringFil\(fil\.type, fil\.size\)\.ok === false/g)?.length ?? 0).toBe(2);
    expect(kilde.match(/setVedleggFeil\(t\("timer\.vedlegg\.pdfForStor", \{ maks: KVITTERING_PDF_MAKS_MB \}\)\)/g)?.length ?? 0).toBe(2);
  });
  it("alle fire kvitteringsvisninger går via KvitteringMiniatyr", () => {
    expect(kilde.match(/<KvitteringMiniatyr/g)?.length ?? 0).toBe(4);
    expect(kilde).not.toContain("<SignertBilde");
  });
  it("teksten finnes i nb med {{maks}}", () => {
    expect(nb["timer.vedlegg.pdfForStor"]).toContain("{{maks}}");
  });
});

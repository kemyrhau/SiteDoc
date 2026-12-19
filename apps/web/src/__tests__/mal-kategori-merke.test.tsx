// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { MalKategoriMerke } from "@/components/MalKategoriMerke";
import { hørerTilMalListe } from "@/app/dashbord/oppsett/produksjon/_components/mal-liste-filter";

/**
 * TILLEGG 2026-12-19 (godkjenning leveranse 1). FASIT, Kenneth: «kan vi lage et icon som definerer
 * denne slik at vi ikke låser prefiks til kun GM». Godkjenningsmalen kjennes på kategorien og vises
 * med `FileCheck`; prefikset er fritt.
 */

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (k: string) => k, i18n: { language: "nb" } }),
}));

afterEach(() => cleanup());

function ikonKlasse(category: string): string {
  const { container } = render(<MalKategoriMerke category={category} />);
  return container.querySelector("svg")?.getAttribute("class") ?? "";
}

describe("MalKategoriMerke", () => {
  it("godkjenning gir FileCheck med aria-label «Godkjenningsmal» (i18n)", () => {
    const { container } = render(<MalKategoriMerke category="godkjenning" />);
    const svg = container.querySelector("svg");
    expect(svg?.getAttribute("class")).toContain("lucide-file-check");
    expect(svg?.getAttribute("aria-label")).toBe("maler.godkjenningsmal");
  });

  it("de andre kategoriene har egne former, ikke FileCheck", () => {
    expect(ikonKlasse("oppgave")).not.toContain("lucide-file-check");
    expect(ikonKlasse("sjekkliste")).not.toContain("lucide-file-check");
    expect(ikonKlasse("ukjent")).not.toContain("lucide-file-check");
  });
});

describe("godkjenningsmal med annet prefiks enn GM", () => {
  it("står i Godkjenningsmaler uansett prefiks — kategorien avgjør", () => {
    const mal = { category: "godkjenning", domain: "godkjenning", prefix: "TEO" };
    expect(hørerTilMalListe(mal, "godkjenning")).toBe(true);
    expect(hørerTilMalListe(mal, "oppgave")).toBe(false);
  });

  it("en oppgavemal med prefiks GM er fortsatt en oppgavemal", () => {
    const mal = { category: "oppgave", domain: "bygg", prefix: "GM" };
    expect(hørerTilMalListe(mal, "oppgave")).toBe(true);
    expect(hørerTilMalListe(mal, "godkjenning")).toBe(false);
  });
});

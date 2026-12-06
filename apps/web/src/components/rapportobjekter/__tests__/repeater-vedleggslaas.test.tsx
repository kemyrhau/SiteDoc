// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect, vi, afterEach, beforeAll } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { nb } from "@sitedoc/shared";
import { RepeaterObjekt } from "../RepeaterObjekt";

/**
 * Godkjent-lås på vedlegg (Kenneth-vedtak 2026-10-21: «kun visning på godkjent», også admin) skal
 * gjelde radfeltenes vedlegg i repeateren. Runde 39 steg 5: admin så «Annoter»/«Slett bilde» på
 * godkjent BLD-020 — bildene lå i en repeater-rad, og repeateren fikk aldri låsen.
 * Barnefeltene mockes: vi tester at repeateren gir radfeltets tilbehør lesemodus.
 */
// Props rendereren får for radfeltene (nøstet repeater får låsen herfra).
const rendererProps: Array<{ vedleggLaast?: boolean }> = [];
vi.mock("../RapportObjektRenderer", () => ({
  RapportObjektRenderer: (p: { vedleggLaast?: boolean }) => {
    rendererProps.push(p);
    return null;
  },
  DISPLAY_TYPER: new Set<string>(),
  tilbehorVisning: (_t: string, lese: boolean) => ({ vis: true, leseModus: lese }),
}));
vi.mock("../FeltDokumentasjon", () => ({
  FeltDokumentasjon: ({ leseModus }: { leseModus?: boolean }) => (
    <div data-testid="tilbehor" data-lese={String(!!leseModus)} />
  ),
}));

beforeAll(async () => {
  if (!i18n.isInitialized) {
    await i18n.use(initReactI18next).init({
      lng: "nb",
      fallbackLng: "nb",
      resources: { nb: { translation: nb as Record<string, string> } },
      interpolation: { escapeValue: false },
      react: { useSuspense: false },
    });
  }
});

afterEach(() => {
  cleanup();
  rendererProps.length = 0;
});

const objekt = { id: "rep", type: "repeater", label: "Rad", required: false, config: {}, sortOrder: 0, parentId: null };
const barn = [{ id: "f1", type: "text_field", label: "Tekst", required: false, config: {}, sortOrder: 1, parentId: "rep" }];
const rader = [{ _radId: "r1", felter: { f1: { verdi: "A", kommentar: "", vedlegg: [] } } }];

const lese = () => screen.getByTestId("tilbehor").getAttribute("data-lese");

describe("RepeaterObjekt — godkjent-lås på radfeltenes vedlegg", () => {
  it("vedleggLaast gir radfeltets tilbehør lesemodus, selv når feltverdien er redigerbar (admin)", () => {
    render(<RepeaterObjekt objekt={objekt} verdi={rader} onEndreVerdi={vi.fn()} barneObjekter={barn} vedleggLaast />);
    expect(lese()).toBe("true");
  });

  it("låsen sendes videre til radfeltenes renderer (en repeater i en repeater er også låst)", () => {
    render(<RepeaterObjekt objekt={objekt} verdi={rader} onEndreVerdi={vi.fn()} barneObjekter={barn} vedleggLaast />);
    expect(rendererProps.length).toBeGreaterThan(0);
    expect(rendererProps.every((p) => p.vedleggLaast === true)).toBe(true);
  });

  it("radene låses IKKE: «Legg til rad» og «Slett rad» virker med låsen når feltet kan redigeres", () => {
    const onEndreVerdi = vi.fn();
    const { container } = render(
      <RepeaterObjekt objekt={objekt} verdi={rader} onEndreVerdi={onEndreVerdi} barneObjekter={barn} vedleggLaast />,
    );
    fireEvent.click(screen.getByText(i18n.t("felt.leggTilRad")));
    expect((onEndreVerdi.mock.calls.at(-1)?.[0] as unknown[]).length).toBe(2);
    const slett = container.querySelector("button.text-red-300") as HTMLButtonElement | null;
    expect(slett).not.toBeNull();
    fireEvent.click(slett!);
    expect((onEndreVerdi.mock.calls.at(-1)?.[0] as unknown[]).length).toBe(0);
  });

  it("uten lås: tilbehøret følger lesemodus som før", () => {
    render(<RepeaterObjekt objekt={objekt} verdi={rader} onEndreVerdi={vi.fn()} barneObjekter={barn} />);
    expect(lese()).toBe("false");
  });
});

// Kildevakt: begge detaljsidene sender låsen både til FeltWrapper og til feltets renderer
// (som er repeateren for repeater-felt).
const sider = ["sjekklister/[sjekklisteId]", "oppgaver/[oppgaveId]"].map((s) =>
  readFileSync(join(__dirname, "../../../app/dashbord/[prosjektId]", s, "page.tsx"), "utf-8"),
);
const sendesTilRenderer = (k: string) =>
  /vedleggLaast=\{vedleggLaast\}\s*leseModus=\{verdiLeseModus\}\s*prosjektId=\{params\.prosjektId\}\s*barneObjekter=/.test(k);

describe("detaljsidene sender godkjent-låsen til repeateren", () => {
  it("sjekkliste og oppgave", () => {
    for (const k of sider) expect(sendesTilRenderer(k)).toBe(true);
  });
  it("negativkontroll: uten låsen til rendereren gir rødt", () => {
    for (const k of sider) {
      const m = k.replace(/vedleggLaast=\{vedleggLaast\}(\s*leseModus=\{verdiLeseModus\}\s*prosjektId=\{params\.prosjektId\}\s*barneObjekter=)/, "$1");
      expect(m).not.toBe(k);
      expect(sendesTilRenderer(m)).toBe(false);
    }
  });
});

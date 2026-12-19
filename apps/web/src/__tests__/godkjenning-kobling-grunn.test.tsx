// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, cleanup, screen } from "@testing-library/react";
import { FaggruppeTilknytningModal } from "@/app/dashbord/oppsett/produksjon/_components/FaggruppeTilknytningModal";

/**
 * TILLEGG 3 (Kenneth 2026-12-19): «si fra ved oppretting hvorfor noe avvises, endten det er andre maler
 * fra før inne eller at noen legger til maler etterpå». Flyter malen ikke kan kobles til vises deaktivert
 * med grunnen som synlig tekst — samme nøkler som serveren (`godkjenningFlytVakt.test.ts`).
 * Flytoppsettets «+ Legg til mal» bruker samme regel og komponent (`GodkjenningKoblingGrunn`).
 */

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (k: string) => k, i18n: { language: "nb" } }),
}));

const flyter = [
  { id: "fOppgave", name: "Avvik", faggruppeId: "fg", maler: [{ template: { id: "av", category: "oppgave" } }] },
  { id: "fGodkjenning", name: "Godkjenning", faggruppeId: "fg", maler: [{ template: { id: "gm", category: "godkjenning" } }] },
  { id: "fTom", name: "Tom", faggruppeId: "fg", maler: [] },
];

vi.mock("@/lib/trpc", () => ({
  trpc: {
    faggruppe: { hentForProsjekt: { useQuery: () => ({ data: [{ id: "fg", name: "Byggherre" }], isLoading: false }) } },
    dokumentflyt: { hentForProsjekt: { useQuery: () => ({ data: flyter, isLoading: false }) } },
  },
}));

// jsdom mangler <dialog>.showModal (Modal i @sitedoc/ui).
HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
  this.setAttribute("open", "");
};
HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
  this.removeAttribute("open");
};

afterEach(() => cleanup());

function vis(kategori: "oppgave" | "sjekkliste" | "godkjenning", malId?: string) {
  render(
    <FaggruppeTilknytningModal
      open
      onClose={() => {}}
      prosjektId="p"
      kategori={kategori}
      malId={malId}
      valgteWorkflowIds={new Set()}
      onBekreft={() => {}}
    />,
  );
}

function rad(navn: string): { boks: HTMLInputElement; grunn: string | null } {
  const label = screen.getByText(navn).closest("label")!;
  return {
    boks: label.querySelector("input") as HTMLInputElement,
    grunn: label.querySelector("[data-kobling-grunn]")?.textContent ?? null,
  };
}

describe("flytvelgeren sier hvorfor en kobling avvises", () => {
  it("(1) godkjenningsmal → flyt med andre maler: deaktivert, «Flyten har andre maler …»", () => {
    vis("godkjenning");
    expect(rad("Avvik").boks.disabled).toBe(true);
    expect(rad("Avvik").grunn).toBe("dokumentflyt.feil.flytHarAndreMaler");
  });

  it("(2) oppgave-/sjekklistemal → godkjenningsflyt: deaktivert, «Flyten er en godkjenningsflyt …»", () => {
    vis("oppgave");
    expect(rad("Godkjenning").boks.disabled).toBe(true);
    expect(rad("Godkjenning").grunn).toBe("dokumentflyt.feil.godkjenningsflyt");
    cleanup();
    vis("sjekkliste");
    expect(rad("Godkjenning").grunn).toBe("dokumentflyt.feil.godkjenningsflyt");
  });

  it("(3) andre godkjenningsmal → godkjenningsflyt: deaktivert, «Flyten har allerede en godkjenningsmal.»", () => {
    vis("godkjenning");
    expect(rad("Godkjenning").boks.disabled).toBe(true);
    expect(rad("Godkjenning").grunn).toBe("dokumentflyt.feil.harGodkjenningsmal");
  });

  it("lovlige valg er åpne og uten grunn", () => {
    vis("godkjenning");
    expect(rad("Tom").boks.disabled).toBe(false);
    expect(rad("Tom").grunn).toBeNull();
    cleanup();
    vis("oppgave");
    expect(rad("Avvik").boks.disabled).toBe(false);
  });

  it("redigering: malen som alt står i flyten teller ikke mot seg selv", () => {
    vis("godkjenning", "gm");
    expect(rad("Godkjenning").boks.disabled).toBe(false);
    expect(rad("Godkjenning").grunn).toBeNull();
  });
});

// @vitest-environment jsdom
/**
 * KØ-runde 2026-11-30 (Kenneth: «i bilde #1 vises ikke valg gjort i #2 … ordet ingen -> det betyr
 * egentlig at smusstillegg kan føres mot alt, også ingen prosjekt. misvisende ord … 2 , med hover som
 * forklarer»): tilleggslisten viser «Føres mot» pr. type. «ingen» vises som «Valgfritt», og bare den
 * har en Tooltip som forklarer. Ukjent verdi leses som «Prosjekt» (lesTilleggProsjektkrav).
 */
import type { ReactNode } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ data: {} as Record<string, unknown> }));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (k: string) => k, i18n: { language: "nb" } }),
}));
vi.mock("@/kontekst/firma-kontekst", () => ({
  useFirma: () => ({ valgtFirma: { id: "org1", name: "Test AS" }, isLoading: false }),
}));
vi.mock("@sitedoc/ui", async (importActual) => ({
  ...(await importActual<Record<string, unknown>>()),
  Tooltip: ({ tekst, children }: { tekst: string; children: ReactNode }) => (
    <span data-tooltip={tekst}>{children}</span>
  ),
}));
vi.mock("@/lib/trpc", () => {
  const lag = (sti: string[]): unknown =>
    new Proxy(() => {}, {
      get: (_m, navn: string) => {
        const key = sti.join(".");
        if (navn === "useQuery") return () => ({ data: h.data[key], isLoading: false, refetch: () => {} });
        if (navn === "useMutation") return () => ({ mutate: () => {}, isPending: false });
        if (navn === "useUtils") return () => lag([]);
        return lag([...sti, navn]);
      },
      apply: () => undefined,
    });
  return { trpc: lag([]) };
});

import TilleggSide from "./page";

const rad = (id: string, prosjektkrav: string | undefined) => ({
  id,
  type: "avhuking",
  kode: null,
  navn: `T-${id}`,
  prisMotKunde: null,
  internkostnad: null,
  skalEksporteres: true,
  tvungenKommentar: false,
  rekkefolge: 1,
  aktiv: true,
  seedNivaa: null,
  prosjektkrav,
});

function rendre(krav: Array<string | undefined>) {
  cleanup();
  h.data = { "timer.tillegg.list": krav.map((k, i) => rad(`t${i}`, k)) };
  render(<TilleggSide />);
  return screen.getAllByTestId("tillegg-fores-mot");
}

afterEach(cleanup);

const P = "firma.timer.tillegg.prosjektkrav";

describe("VAKTTEST 2026-11-30 (Kenneth: «2 , med hover som forklarer») — «Føres mot» i tilleggslisten", () => {
  it("kolonnen har overskrift og viser valget pr. rad", () => {
    const celler = rendre(["prosjekt", "prosjekt_og_timerad", "ingen"]);
    expect(screen.getByRole("columnheader", { name: "firma.timer.tillegg.foresMot" })).toBeTruthy();
    expect(celler.map((c) => c.textContent)).toEqual([`${P}.prosjekt`, `${P}.prosjekt_og_timerad`, `${P}.ingen`]);
  });

  it("ukjent eller manglende verdi vises som «Prosjekt»", () => {
    const celler = rendre(["tull", undefined]);
    expect(celler.map((c) => c.textContent)).toEqual([`${P}.prosjekt`, `${P}.prosjekt`]);
  });

  it("bare «Valgfritt» har Tooltip med forklaringen", () => {
    const celler = rendre(["prosjekt", "prosjekt_og_timerad", "ingen"]);
    const tips = celler.map((c) => c.querySelector("[data-tooltip]")?.getAttribute("data-tooltip") ?? null);
    expect(tips).toEqual([null, null, `${P}.ingenHjelp`]);
  });
});

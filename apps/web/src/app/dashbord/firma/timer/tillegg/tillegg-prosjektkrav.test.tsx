// @vitest-environment jsdom
/**
 * Vedtak-timer-web.md § Dagskort-modus punkt 10, leveranse A (Kenneth 2026-11-28: «3.ja. Men mange
 * tillegg trenger ikke timerad eller prosjekt. Andre trenger prosjekt og timerad»): tilleggsoppsettet
 * har valget «Føres mot» pr. type. Dialogen viser lagret verdi og sender valget ved opprett og rediger.
 */
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  data: {} as Record<string, unknown>,
  kall: [] as Array<{ sti: string; input: Record<string, unknown> }>,
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (k: string) => k, i18n: { language: "nb" } }),
}));
vi.mock("@/kontekst/firma-kontekst", () => ({
  useFirma: () => ({ valgtFirma: { id: "org1", name: "Test AS" }, isLoading: false }),
}));
vi.mock("@sitedoc/ui", async (importActual) => ({
  ...(await importActual<Record<string, unknown>>()),
  Modal: ({ open, title, children }: { open: boolean; title: string; children: ReactNode }) =>
    open ? (
      <div role="dialog" aria-label={title}>
        {children}
      </div>
    ) : null,
}));
vi.mock("@/lib/trpc", () => {
  const lag = (sti: string[]): unknown =>
    new Proxy(() => {}, {
      get: (_m, navn: string) => {
        const key = sti.join(".");
        if (navn === "useQuery") return () => ({ data: h.data[key], isLoading: false, refetch: () => {} });
        if (navn === "useMutation")
          return () => ({ mutate: (input: Record<string, unknown>) => h.kall.push({ sti: key, input }), isPending: false });
        if (navn === "useUtils") return () => lag([]);
        return lag([...sti, navn]);
      },
      apply: () => undefined,
    });
  return { trpc: lag([]) };
});

import TilleggSide from "./page";

const RAD = {
  id: "ti1",
  type: "antall",
  kode: null,
  navn: "Kjøring",
  prisMotKunde: null,
  internkostnad: null,
  skalEksporteres: true,
  tvungenKommentar: false,
  rekkefolge: 1,
  aktiv: true,
  seedNivaa: null,
};

function rendre(prosjektkrav: string) {
  cleanup();
  h.kall = [];
  h.data = { "timer.tillegg.list": [{ ...RAD, prosjektkrav }] };
  render(<TilleggSide />);
}

const dialog = () => screen.getByRole("dialog");
const krav = () => within(dialog()).getByTestId("tillegg-prosjektkrav") as HTMLSelectElement;
const lagre = () => fireEvent.submit(dialog().querySelector("form")!);
const sendt = (sti: string) => h.kall.find((k) => k.sti === sti)?.input;

afterEach(cleanup);

describe("VAKTTEST 2026-11-28 (Kenneth: «3.ja … Andre trenger prosjekt og timerad») — «Føres mot» i tilleggsoppsettet", () => {
  it("rediger: dialogen viser lagret «Prosjekt og timerad» og sender den uendret", () => {
    rendre("prosjekt_og_timerad");
    fireEvent.click(screen.getByTitle("handling.rediger"));
    expect(krav().value).toBe("prosjekt_og_timerad");
    lagre();
    expect(sendt("timer.tillegg.oppdater")).toMatchObject({ id: "ti1", prosjektkrav: "prosjekt_og_timerad" });
  });

  it("rediger: et nytt valg sendes", () => {
    rendre("prosjekt");
    fireEvent.click(screen.getByTitle("handling.rediger"));
    expect(krav().value).toBe("prosjekt");
    fireEvent.change(krav(), { target: { value: "prosjekt_og_timerad" } });
    lagre();
    expect(sendt("timer.tillegg.oppdater")).toMatchObject({ id: "ti1", prosjektkrav: "prosjekt_og_timerad" });
  });

  it("opprett: forvalget er «Prosjekt», og valget sendes", () => {
    rendre("prosjekt");
    fireEvent.click(screen.getByRole("button", { name: /firma.timer.tillegg.leggTil/ }));
    expect(krav().value).toBe("prosjekt");
    fireEvent.change(within(dialog()).getAllByRole("textbox")[0]!, { target: { value: "Bompenger" } });
    fireEvent.change(krav(), { target: { value: "prosjekt_og_timerad" } });
    lagre();
    expect(sendt("timer.tillegg.opprett")).toMatchObject({ navn: "Bompenger", prosjektkrav: "prosjekt_og_timerad" });
  });
});

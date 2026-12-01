// @vitest-environment jsdom
/**
 * Runde 23 funn 8: Firma → Timer → «Oppsett» lastet uten slutt. Siden viste spinner så lenge
 * `onboarding.status` manglet data og leste aldri feilen. Feiler spørringen (f.eks. «Ikke ditt
 * firma»), skal serverens feil stå — ingen evig spinner.
 */
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ status: { data: undefined as unknown, isLoading: false, error: null as Error | null } }));

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k: string) => k, i18n: { language: "nb" } }) }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/dashbord/firma/timer/oppsett",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/kontekst/firma-kontekst", () => ({ useFirma: () => ({ valgtFirma: { id: "org1" }, isLoading: false }) }));
vi.mock("@/lib/trpc", () => {
  const lag = (sti: string[]): unknown =>
    new Proxy(() => {}, {
      get: (_m, navn: string) => {
        if (navn === "then") return undefined;
        if (navn === "useQuery") return () => (sti.join(".") === "timer.onboarding.status" ? h.status : { data: undefined, isLoading: false, error: null });
        if (navn === "useMutation") return () => ({ mutate: vi.fn(), isPending: false });
        if (navn === "useUtils") return () => lag([]);
        return lag([...sti, navn]);
      },
    });
  return { trpc: lag([]) };
});

import TimerOppsettSide from "./page";

afterEach(cleanup);

describe("VAKTTEST runde 23 funn 8 — Oppsett laster ikke uten slutt", () => {
  it("statusen feiler: serverens feil står, ingen spinner", () => {
    h.status = { data: undefined, isLoading: false, error: new Error("Ikke ditt firma") };
    const { container } = render(<TimerOppsettSide />);
    const feil = container.querySelector("[data-oppsett-feil]");
    expect(feil?.textContent).toBe("Ikke ditt firma");
    expect(feil?.getAttribute("role")).toBe("alert");
  });

  it("kontroll: statusen laster — ingen feil vises", () => {
    h.status = { data: undefined, isLoading: true, error: null };
    const { container } = render(<TimerOppsettSide />);
    expect(container.querySelector("[data-oppsett-feil]")).toBeNull();
  });
});

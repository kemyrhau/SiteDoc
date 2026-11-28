// @vitest-environment jsdom
/**
 * RETUR 5 runde 8 (Kontrollørens vilkår B11), Kenneth 2026-11-28: «splitt rader mangler visning av
 * beskrivelse». Arbeiderens «Del opp» på dagssiden sender radens beskrivelse inn i splitt-vinduet
 * (`page.tsx`, `SplittRadModal` i `eierModus`), så delene forhåndsutfylles med den.
 * Dagen er #7 (`testdata-dag7.ts`): r1 har beskrivelsen «Forskaling».
 */
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { dag7Data } from "./testdata-dag7";

const h = vi.hoisted(() => ({
  splitt: [] as Record<string, unknown>[],
  data: {} as Record<string, unknown>,
  sok: "",
  kall: [] as { sti: string; input: Record<string, unknown> }[],
}));

vi.mock("@/kontekst/firma-kontekst", () => ({
  useFirma: () => ({ velgFirma: () => {} }),
}));

vi.mock("@/kontekst/prosjekt-kontekst", () => ({
  useProsjekt: () => ({ prosjektId: null }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  useParams: () => ({ id: "s1" }),
  useSearchParams: () => new URLSearchParams(h.sok),
  usePathname: () => "/dashbord/timer/s1",
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (k: string, o?: Record<string, unknown>) => (o ? `${k}${JSON.stringify(o)}` : k),
    i18n: { language: "nb" },
  }),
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

vi.mock("@/kontekst/byggeplass-kontekst", async (importActual) => ({
  ...(await importActual<Record<string, unknown>>()),
  useByggeplass: () => ({ aktivByggeplass: null, standardTegning: null }),
}));

// Mutasjonene kaller `onSuccess` som tRPC gjør etter et vellykket kall.
vi.mock("@/lib/trpc", () => {
  const lag = (sti: string[]): unknown =>
    new Proxy(() => {}, {
      get: (_m, navn: string) => {
        const key = sti.join(".");
        if (navn === "useQuery") {
          return (_i: unknown, opt?: { enabled?: boolean }) => ({
            data: opt?.enabled === false ? undefined : h.data[key],
            error: null,
            isLoading: false,
            refetch: () => {},
          });
        }
        if (navn === "useMutation") {
          return (opts?: { onSuccess?: (d: unknown, i: unknown) => void }) => {
            const kjor = (input: Record<string, unknown>) => {
              h.kall.push({ sti: key, input });
              opts?.onSuccess?.({}, input);
              return {};
            };
            return {
              mutate: kjor,
              mutateAsync: async (input: Record<string, unknown>) => kjor(input),
              isPending: false,
              reset: () => {},
              error: null,
            };
          };
        }
        if (navn === "useUtils") return () => lag([]);
        return lag([...sti, navn]);
      },
      apply: () => undefined,
    });
  return { trpc: lag([]) };
});

// Splitt-vinduet fanges: testen ser hva siden sender inn som original.
vi.mock("@/components/timer/SplittRadModal", () => ({
  SplittRadModal: (p: { original: Record<string, unknown> }) => {
    h.splitt.push(p.original);
    return null;
  },
}));

import Side from "./page";

afterEach(cleanup);

describe("«Del opp» på dagssiden sender radens beskrivelse til splitt-vinduet", () => {
  // Dagskort-modus viser timerradens «Del opp» rett på kortet; vinduet rendres ett sted for alle moduser.
  it("dagskort-modus", () => {
    h.data = dag7Data("dagskort");
    h.splitt.length = 0;
    render(<Side />);
    for (const b of screen.getAllByRole("button").filter((x) => x.getAttribute("aria-expanded") === "false")) fireEvent.click(b);
    // Dagen har også en maskinrad med «Del opp»; testen leter fram timerraden r1.
    for (const k of screen.getAllByTitle("timer.rediger.splittRad")) fireEvent.click(k);
    const sendt = h.splitt.find((o) => o.id === "r1");
    expect(sendt?.id).toBe("r1");
    expect(sendt?.beskrivelse).toBe("Forskaling");
  });
});

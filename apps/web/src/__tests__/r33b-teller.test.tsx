// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, cleanup, fireEvent } from "@testing-library/react";
import type { ReactNode } from "react";

/**
 * R33-B (Kenneth 2026-12-03 «1 merke + teller på web»): telleren i Attesteringens fanerekke står
 * bare når det finnes åpne forespørsler om retur (skjult ved 0), og trykk viser den eldste — i
 * riktig fane.
 */

type Sedel = { id: string; status: string };
const h = vi.hoisted(() => {
  const server: { sedler: Sedel[]; foresporsler: { id: string; dato: string; status: string }[] } = { sedler: [], foresporsler: [] };
  const sporringer: unknown[] = [];
  const lag = (sti: string[]): unknown =>
    new Proxy(() => {}, {
      get(_m, p: string | symbol) {
        if (typeof p !== "string" || p === "then") return undefined;
        const navn = sti.join(".");
        if (p === "useQuery")
          return (input: { status?: string | string[] } | undefined) => {
            if (navn === "timer.dagsseddel.kanAttestereFirma") return { data: { omfang: "alle", prosjektIder: [] }, isLoading: false };
            if (navn === "timer.dagsseddel.returForesporsler") return { data: server.foresporsler, isLoading: false };
            if (navn === "timer.dagsseddel.hentTilAttesteringFirma") {
              sporringer.push(input?.status);
              const st = ([] as string[]).concat(input?.status ?? "sent");
              return { data: server.sedler.filter((s) => st.includes(s.status)), isLoading: false };
            }
            return { data: undefined, isLoading: false };
          };
        if (p === "useMutation") return () => ({ mutate: () => {}, isPending: false });
        if (p === "useUtils") return () => lag([]);
        if (p === "invalidate") return () => Promise.resolve();
        return lag([...sti, p]);
      },
    });
  const sok = { verdi: new URLSearchParams() };
  return { server, sporringer, sok, trpc: lag([]) };
});

vi.mock("@/lib/trpc", () => ({ trpc: h.trpc }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  useSearchParams: () => h.sok.verdi,
  useParams: () => ({ id: "s1" }),
  usePathname: () => "/dashbord/attestering",
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (k: string) => k, i18n: { language: "nb" } }),
}));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("@/components/attestering/useAttesteringsFirma", () => ({
  useAttesteringsFirma: () => ({ orgId: "o1", firmaer: [{ id: "o1", name: "Testfirma" }], laster: false }),
}));
vi.mock("@/components/layout/SonetonetSidehode", () => ({
  SonetonetSidehode: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/attestering/Ukeoversikt", () => ({ Ukeoversikt: () => null }));
vi.mock("@/components/attestering/useAttesteringModell", () => ({
  useAttesteringModell: (_org: unknown, sedler: Sedel[]) => sedler,
}));
vi.mock("@/components/timer/AttesteringDetalj", () => ({
  AttesteringDetalj: ({ tilbakeUrl }: { tilbakeUrl: string }) => <a data-testid="tilbake" href={tilbakeUrl} />,
}));
vi.mock("@/components/attestering/AttesteringTabell", () => ({
  AttesteringTabell: ({ dager, readOnly }: { dager: Sedel[]; readOnly: boolean }) => (
    <div data-testid="tabell" data-readonly={String(readOnly)}>
      {dager.map((d) => (
        <span key={d.id} data-dag={d.id}>{d.id}</span>
      ))}
    </div>
  ),
}));

import AttesteringSide from "@/app/dashbord/attestering/page";

afterEach(() => {
  cleanup();
  h.server.foresporsler = [];
  h.sok.verdi = new URLSearchParams();
});
const teller = () => document.querySelector("[data-retur-teller]") as HTMLButtonElement | null;
const aktiv = () => (document.querySelector('[data-fane].border-blue-600') as HTMLElement | null)?.getAttribute("data-fane");

describe("R33-B — teller i Attestering", () => {
  it("negativkontroll: ingen forespørsel → ingen teller", () => {
    h.server.sedler = [{ id: "a", status: "accepted" }];
    render(<AttesteringSide />);
    expect(teller()).toBeNull();
  });
  it("teller viser antallet; trykk åpner fanen til den eldste forespørselen", () => {
    h.server.sedler = [{ id: "a", status: "accepted" }];
    h.server.foresporsler = [
      { id: "a", dato: "2026-11-02", status: "accepted" },
      { id: "b", dato: "2026-11-20", status: "sent" },
    ];
    render(<AttesteringSide />);
    expect(teller()!.textContent).toBe("timer.returForesporsel.teller");
    expect(aktiv()).toBe("sent");
    fireEvent.click(teller()!);
    expect(aktiv()).toBe("accepted");
  });
});

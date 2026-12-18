// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, cleanup, fireEvent, screen } from "@testing-library/react";
import type { ReactNode } from "react";

/**
 * R33-R (Kenneth 2026-12-03 «Ja, egen gruppe «Til retting»»): firmaets attestering har fanen
 * «Til retting» ved siden av «Venter». En returnert dag (status `returned`) ligger der og ikke i
 * «Venter»; sendt på nytt (status `sent`) ligger den i «Venter». Fanen har ingen handlinger
 * (skrivebeskyttet). Tabellen og modellen er erstattet: testen ser hvilke dager siden gir
 * tabellen pr. fane, og hvilke statuser den spør serveren om.
 */

type Sedel = { id: string; status: string; ansatt?: { id: string } };
const h = vi.hoisted(() => {
  const server: { sedler: Sedel[] } = { sedler: [] };
  const sporringer: unknown[] = [];
  const lag = (sti: string[]): unknown =>
    new Proxy(() => {}, {
      get(_m, p: string | symbol) {
        if (typeof p !== "string" || p === "then") return undefined;
        const navn = sti.join(".");
        if (p === "useQuery")
          return (input: { status?: string | string[] } | undefined) => {
            if (navn === "timer.dagsseddel.kanAttestereFirma") return { data: { omfang: "alle", prosjektIder: [] }, isLoading: false };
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
  AttesteringTabell: ({ dager, readOnly, attesterteIUka }: { dager: Sedel[]; readOnly: boolean; attesterteIUka?: (id: string) => readonly string[] }) => (
    <div data-testid="tabell" data-readonly={String(readOnly)} data-attesterte-u1={(attesterteIUka?.("u1") ?? []).join(",")}>
      {dager.map((d) => (
        <span key={d.id} data-dag={d.id}>{d.id}</span>
      ))}
    </div>
  ),
}));

import AttesteringSide from "@/app/dashbord/attestering/page";
import AttesteringDetaljSide from "@/app/dashbord/attestering/[id]/page";

afterEach(() => {
  cleanup();
  h.sporringer.length = 0;
  h.sok.verdi = new URLSearchParams();
});

const fane = (f: string) => document.querySelector(`[data-fane="${f}"]`) as HTMLButtonElement;
const dagerITabell = () => Array.from(document.querySelectorAll("[data-dag]")).map((e) => e.getAttribute("data-dag"));
const readOnly = () => screen.getByTestId("tabell").getAttribute("data-readonly");

describe("R33-R — «Til retting» i attesteringen", () => {
  it("returnert dag ligger i «Til retting», ikke i «Venter»; fanen er skrivebeskyttet", () => {
    h.server.sedler = [
      { id: "venter-1", status: "sent" },
      { id: "returnert-1", status: "returned" },
      { id: "attestert-1", status: "accepted" },
    ];
    render(<AttesteringSide />);
    // Siden spør serveren om «returned» som egen gruppe.
    expect(h.sporringer).toContain("returned");
    expect(fane("returned").textContent).toContain("timer.attestering.fane.tilRetting");
    expect(fane("returned").textContent).toContain("1");

    // Venter (standard): bare den sendte dagen.
    expect(dagerITabell()).toEqual(["venter-1"]);
    expect(readOnly()).toBe("false");

    fireEvent.click(fane("returned"));
    expect(dagerITabell()).toEqual(["returnert-1"]);
    expect(readOnly()).toBe("true");
  });

  it("etter ny sending ligger dagen i «Venter», og «Til retting» er tom", () => {
    h.server.sedler = [{ id: "dag-1", status: "returned" }];
    const v = render(<AttesteringSide />);
    expect(dagerITabell()).toEqual([]);
    fireEvent.click(fane("returned"));
    expect(dagerITabell()).toEqual(["dag-1"]);

    // Arbeideren sender på nytt.
    h.server.sedler = [{ id: "dag-1", status: "sent" }];
    v.rerender(<AttesteringSide />);
    expect(dagerITabell()).toEqual([]);
    expect(fane("returned").textContent).not.toMatch(/\d/);
    fireEvent.click(fane("sent"));
    expect(dagerITabell()).toEqual(["dag-1"]);
  });
});

describe("ukestatus (ordre 2026-12-18, svar A) — siden gir tabellen ansattens attesterte dager", () => {
  it("«Venter»: tabellen får de attesterte dagene i uka pr. ansatt fra «Attestert»-dataene", () => {
    h.server.sedler = [
      { id: "venter-1", status: "sent", ansatt: { id: "u1" } },
      { id: "attestert-1", status: "accepted", ansatt: { id: "u1" } },
      { id: "attestert-2", status: "accepted", ansatt: { id: "u1" } },
      { id: "annen-ansatt", status: "accepted", ansatt: { id: "u2" } },
    ];
    render(<AttesteringSide />);
    expect(dagerITabell()).toEqual(["venter-1"]);
    expect(screen.getByTestId("tabell").getAttribute("data-attesterte-u1")).toBe("attestert-1,attestert-2");
  });
});

describe("R33-R (R4) — detaljsiden åpnet fra «Til retting»", () => {
  it("fraFane=returned gir tilbake-lenke til fanen «Til retting»", () => {
    h.sok.verdi = new URLSearchParams("fraVisning=sedler&fraUke=0&fraFane=returned");
    render(<AttesteringDetaljSide />);
    const url = new URL(screen.getByTestId("tilbake").getAttribute("href")!, "http://x");
    expect(url.pathname).toBe("/dashbord/attestering");
    expect(url.searchParams.get("fane")).toBe("returned");
  });
});

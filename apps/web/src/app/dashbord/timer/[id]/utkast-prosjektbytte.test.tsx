// @vitest-environment jsdom
/**
 * Runde 21 funn 3: «Registrer timer» lager et utkast på prosjektet i toppen. Lagres utkastet og
 * flyttes til et annet prosjekt, får jobben ny kort-id (`flyttJobb`). Da sto utkastet med det
 * gamle prosjektet igjen som et tomt kort til siden ble lastet på nytt. Negativkontroll: et
 * vanlig lagret kort som flyttes (som før).
 */
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DAG7_SEDEL, dag7Data } from "./testdata-dag7";

const h = vi.hoisted(() => ({
  data: {} as Record<string, unknown>,
  kall: [] as { sti: string; input: Record<string, unknown> }[],
  feil: {} as Record<string, unknown>,
  /** Svar fra en mutasjon pr. sti (standard `{ id: "ny" }`). */
  svar: {} as Record<string, unknown>,
  velgFirma: vi.fn(),
  sok: "",
}));

vi.mock("@/kontekst/firma-kontekst", () => ({
  useFirma: () => ({ velgFirma: h.velgFirma }),
}));

vi.mock("@/kontekst/prosjekt-kontekst", () => ({
  useProsjekt: () => ({ prosjektId: "p1" }) /* toppens prosjekt: «Registrer timer» lager utkast på p1 */,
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
  Modal: ({ open, title, children, bunn }: { open: boolean; title: string; children: ReactNode; bunn?: ReactNode }) =>
    open ? (
      <div role="dialog" aria-label={title}>
        {children}
        {bunn ? <div data-modal-bunn="">{bunn}</div> : null}
      </div>
    ) : null,
}));

vi.mock("@/kontekst/byggeplass-kontekst", async (importActual) => ({
  ...(await importActual<Record<string, unknown>>()),
  useByggeplass: () => ({ aktivByggeplass: null, standardTegning: null }),
}));

vi.mock("@/lib/registrerTimer", async (a) => ({ ...(await a<Record<string, unknown>>()), nyKortId: () => "k-utkast" }));

vi.mock("@/lib/trpc", () => {
  const lag = (sti: string[]): unknown =>
    new Proxy(() => {}, {
      get: (_m, navn: string) => {
        const key = sti.join(".");
        if (navn === "useQuery") {
          return (_i: unknown, opt?: { enabled?: boolean }) => ({
            data: opt?.enabled === false ? undefined : h.data[key],
            error: opt?.enabled === false ? null : (h.feil[key] ?? null),
            isLoading: false,
            refetch: () => {},
          });
        }
        if (navn === "useMutation") {
          const logg = (input: Record<string, unknown>) => {
            h.kall.push({ sti: key, input });
            return h.svar[key] ?? { id: "ny" };
          };
          return () => ({
            mutate: logg,
            mutateAsync: async (input: Record<string, unknown>) => logg(input),
            isPending: false,
            reset: () => {},
          });
        }
        if (navn === "useUtils") return () => lag([]);
        return lag([...sti, navn]);
      },
      apply: () => undefined,
    });
  return { trpc: lag([]) };
});

import Side from "./page";

function rendre(status = "draft", linjeStatus: { timer?: string; tillegg?: string } = {}) {
  h.sok = "";
  h.kall = [];
  h.feil = {};
  h.svar = { "timer.dagsseddel.flyttJobb": { kortId: "k-ny", antall: 2 } };
  h.data = {
    ...dag7Data("prosjektkort"),
    "timer.dagsseddel.hentMedId": {
      ...DAG7_SEDEL,
      status,
      timer: DAG7_SEDEL.timer.map((r) => ({ ...r, attestertStatus: linjeStatus.timer ?? r.attestertStatus })),
      tillegg: DAG7_SEDEL.tillegg.map((r) => ({ ...r, attestertStatus: linjeStatus.tillegg ?? r.attestertStatus })),
    },
    "prosjekt.hentForTimer": [
      { id: "p1", name: "Skole", internalProjectNumber: "2041" },
      { id: "p2", name: "Bru", internalProjectNumber: "2042" },
    ],
    "bygning.hentForFirma": [{ id: "b2", projectId: "p2", name: "Brukar" }],
  };
  return render(<Side />);
}

const kortHoder = () => screen.getAllByRole("button").filter((b) => b.getAttribute("aria-expanded") != null);
const aapneForste = () => {
  const k = kortHoder()[0]!;
  if (k.getAttribute("aria-expanded") !== "true") fireEvent.click(k);
};
const vent = () => new Promise((r) => setTimeout(r, 0));

afterEach(cleanup);

const titler = () => Array.from(document.querySelectorAll("[aria-expanded]")).map((b) => b.textContent ?? "");

describe("runde 21 funn 3 — overskriften etter prosjektbytte", () => {
  it("lagret utkast flyttet til p2: bare det nye prosjektet, ingen tomt kort for det gamle", async () => {
    const r = rendre();
    const s0 = h.data["timer.dagsseddel.hentMedId"] as typeof DAG7_SEDEL;
    fireEvent.click(screen.getByText("timer.prosjektkort.registrerTimer"));
    expect(titler().filter((x) => x.startsWith("2041"))).toHaveLength(3);
    const ny = { ...s0.timer[1]!, id: "r9", fraTid: "16:00", tilTid: "17:00", externalCostObjectId: null, kortId: "k-utkast" };
    h.data = { ...h.data, "timer.dagsseddel.hentMedId": { ...s0, timer: [...s0.timer, ny] } };
    await act(async () => { r.rerender(<Side />); await vent(); });
    expect(titler().filter((x) => x.startsWith("2041"))).toHaveLength(3);
    // Prosjektbyttet i kortet: flyttJobb.
    const skjema = within(screen.getByTestId("jobb-skjema"));
    await act(async () => {
      fireEvent.change(skjema.getByRole("combobox", { name: "timer.felt.prosjekt" }), { target: { value: "p2" } });
      await vent();
    });
    expect(h.kall.find((k) => k.sti === "timer.dagsseddel.flyttJobb")?.input).toMatchObject({ kortId: "k-utkast", projectId: "p2" });
    h.data = { ...h.data, "timer.dagsseddel.hentMedId": { ...s0, timer: [...s0.timer, { ...ny, projectId: "p2", kortId: "k-ny" }] } };
    await act(async () => { r.rerender(<Side />); await vent(); });
    expect(titler().filter((x) => x.startsWith("2042"))).toHaveLength(1);
    expect(titler().filter((x) => x.startsWith("2041"))).toHaveLength(2);
  });

  it("negativkontroll: et vanlig lagret kort flyttes som før (ett kort på p2, ingen ekstra)", async () => {
    const r = rendre();
    aapneForste();
    const skjema = within(screen.getByTestId("jobb-skjema"));
    await act(async () => {
      fireEvent.change(skjema.getByRole("combobox", { name: "timer.felt.prosjekt" }), { target: { value: "p2" } });
      await vent();
    });
    const kortId = h.kall.find((k) => k.sti === "timer.dagsseddel.flyttJobb")!.input.kortId;
    const s = h.data["timer.dagsseddel.hentMedId"] as typeof DAG7_SEDEL;
    const flytt = <T extends { kortId: string | null; projectId: string | null }>(x: T) => (x.kortId === kortId ? { ...x, projectId: "p2", kortId: "k-ny" } : x);
    h.data = { ...h.data, "timer.dagsseddel.hentMedId": { ...s, timer: s.timer.map(flytt), maskiner: s.maskiner.map(flytt), tillegg: s.tillegg.map(flytt), utlegg: s.utlegg.map(flytt) } };
    await act(async () => { r.rerender(<Side />); await vent(); });
    expect(titler().filter((x) => x.startsWith("2042"))).toHaveLength(1);
    expect(titler().filter((x) => x.startsWith("2041"))).toHaveLength(1);
  });
});

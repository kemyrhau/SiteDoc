// @vitest-environment jsdom
/**
 * w15a (B41 A, plan § 4.15 del G): kortet som ble laget eller valgt, er åpent når dagen vises.
 * - «+ Registrer timer» på ny dag (`?registrer=1&nyttProsjekt=p1`): jobbens kort er åpent,
 *   ingen vindu åpnes, og adressen ryddes (omlasting kjører ikke flyten igjen).
 * - Dagen fantes (`&eksisterte=1`): «Legg til timer-rad» åpnes som før, og adressen ryddes.
 * - «Ny dagsseddel» (`?nyttProsjekt=p1`, uten `registrer`): jobbens kort er åpent.
 * Dagen har én jobb (k1) på p1 — kopi av #7 uten jobb 2.
 */
import type { ReactNode } from "react";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DAG7_SEDEL, dag7Data } from "./testdata-dag7";

const h = vi.hoisted(() => ({
  data: {} as Record<string, unknown>,
  sok: "",
  replace: vi.fn(),
  push: vi.fn(),
  status: null as string | null,
}));

vi.mock("@/kontekst/firma-kontekst", () => ({
  useFirma: () => ({ velgFirma: () => {} }),
}));

vi.mock("@/kontekst/prosjekt-kontekst", () => ({
  useProsjekt: () => ({ prosjektId: null }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: h.push, replace: h.replace, back: () => {} }),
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
  Modal: ({ open, title, children, bunn, onClose }: { open: boolean; title: string; children: ReactNode; bunn?: ReactNode; onClose?: () => void }) =>
    open ? (
      <div role="dialog" aria-label={title}>
        {/* Vinduets X/Esc (`onClose`). */}
        <button type="button" data-lukk-vindu="" onClick={onClose}>lukk</button>
        {children}
        {bunn ? <div data-modal-bunn="">{bunn}</div> : null}
      </div>
    ) : null,
}));

vi.mock("@/kontekst/byggeplass-kontekst", async (importActual) => ({
  ...(await importActual<Record<string, unknown>>()),
  useByggeplass: () => ({ aktivByggeplass: null, standardTegning: null }),
}));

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
          return () => ({ mutate: () => {}, mutateAsync: async () => ({}), isPending: false });
        }
        if (navn === "useUtils") return () => lag([]);
        return lag([...sti, navn]);
      },
      apply: () => undefined,
    });
  return { trpc: lag([]) };
});

import Side from "./page";

const RETUR = "/dashbord/timer/mine";

/** Dagen med bare jobb 1 (k1) på p1. */
function rendre(sok: string) {
  h.sok = sok;
  h.replace.mockClear();
  h.push.mockClear();
  const kunJobb1 = <T extends { kortId?: string | null }>(rader: readonly T[]) =>
    rader.filter((r) => r.kortId === "k1");
  h.data = {
    ...dag7Data("prosjektkort"),
    "timer.dagsseddel.hentMedId": {
      ...DAG7_SEDEL,
      ...(h.status ? { status: h.status } : {}),
      timer: kunJobb1(DAG7_SEDEL.timer).map((r) => (h.status ? { ...r, attestertStatus: "pending" } : r)),
      maskiner: kunJobb1(DAG7_SEDEL.maskiner),
      tillegg: kunJobb1(DAG7_SEDEL.tillegg),
      utlegg: kunJobb1(DAG7_SEDEL.utlegg),
    },
    "vareforbruk.hentMineForDato": [],
  };
  return render(<Side />);
}

/** Kortets overskrift-knapp (har `aria-expanded`). */
function kortknapper() {
  return screen.getAllByRole("button").filter((b) => b.hasAttribute("aria-expanded"));
}

describe("w15a — kortet er åpent etter «+ Registrer timer»", () => {
  afterEach(cleanup);

  it("ny dag: jobbens kort er åpent, ingen vindu, adressen ryddes (retur står)", async () => {
    rendre(`registrer=1&nyttProsjekt=p1&retur=${encodeURIComponent(RETUR)}`);
    const knapper = kortknapper();
    expect(knapper).toHaveLength(1);
    expect(knapper[0]!.getAttribute("aria-expanded")).toBe("true");
    expect(screen.queryByRole("dialog")).toBeNull();
    await vi.waitFor(() => expect(h.replace).toHaveBeenCalledTimes(1));
    const [adresse, valg] = h.replace.mock.calls[0]!;
    expect(adresse).toBe(`/dashbord/timer/s1?retur=${encodeURIComponent(RETUR)}`);
    expect(valg).toEqual({ scroll: false });
  });

  it("dagen fantes (L3a): skjemaet for neste jobb åpnes — Fra = forrige slutt, Til = firmaets slutt (etter Fra)", async () => {
    rendre("registrer=1&nyttProsjekt=p1&eksisterte=1");
    expect(screen.queryByRole("dialog")).toBeNull();
    const skjema = screen.getByTestId("jobb-skjema");
    expect(within(skjema).getByLabelText<HTMLInputElement>("timer.jobbSkjema.fra").value).toBe("15:00");
    // Sedelens slutt er 16:00 lokal tid (endAt 15:00Z) og ligger etter Fra → foreslås.
    // Slutt før Fra gir tom Til: `jobbSkjema.test.ts`.
    expect(within(skjema).getByLabelText<HTMLInputElement>("timer.jobbSkjema.til").value).toBe("16:00");
    expect(within(skjema).getByTestId("skjema-kilde").textContent).toContain("timer.jobbSkjema.kildeForrige");
    await vi.waitFor(() => expect(h.replace).toHaveBeenCalledTimes(1));
    expect(h.replace.mock.calls[0]![0]).toBe("/dashbord/timer/s1");
  });

  it("«Ny dagsseddel» (nyttProsjekt uten registrer): jobbens kort er åpent", () => {
    rendre("nyttProsjekt=p1");
    const knapper = kortknapper();
    expect(knapper).toHaveLength(1);
    expect(knapper[0]!.getAttribute("aria-expanded")).toBe("true");
    expect(h.replace).not.toHaveBeenCalled();
  });
});

describe("ordre 2026-12-18 pkt D — «Gjenåpne dagsseddel?» Avbryt (Kenneth: «da kommer jeg ikke tilbake til timer oversikt der jeg kom fra»)", () => {
  afterEach(() => {
    cleanup();
    h.status = null;
  });

  it("åpnet av «+ Registrer timer» (sendt dag): Avbryt går tilbake til lista brukeren kom fra", async () => {
    h.status = "sent";
    rendre(`registrer=1&nyttProsjekt=p1&eksisterte=1&retur=${encodeURIComponent(RETUR)}`);
    const vindu = await screen.findByRole("dialog", { name: "timer.gjenaapne.bekreftTittel" });
    within(vindu).getByRole("button", { name: "handling.avbryt" }).click();
    await vi.waitFor(() => expect(h.push).toHaveBeenCalledWith(RETUR));
  });

  it("negativkontroll: brukeren trykket «Gjenåpne» på sedelen selv — Avbryt lukker bare vinduet", async () => {
    h.status = "sent";
    rendre(`retur=${encodeURIComponent(RETUR)}`);
    screen.getByRole("button", { name: /timer\.gjenaapne\.knapp/ }).click();
    const vindu = await screen.findByRole("dialog", { name: "timer.gjenaapne.bekreftTittel" });
    within(vindu).getByRole("button", { name: "handling.avbryt" }).click();
    await vi.waitFor(() => expect(screen.queryByRole("dialog", { name: "timer.gjenaapne.bekreftTittel" })).toBeNull());
    expect(h.push).not.toHaveBeenCalled();
  });

  it("V1: fra prosjektets timer (retur=/dashbord/<prosjektId>/timer) — Avbryt går til akkurat den adressen", async () => {
    h.status = "sent";
    const PROSJEKT = "/dashbord/p1/timer";
    rendre(`registrer=1&nyttProsjekt=p1&eksisterte=1&retur=${encodeURIComponent(PROSJEKT)}`);
    const vindu = await screen.findByRole("dialog", { name: "timer.gjenaapne.bekreftTittel" });
    within(vindu).getByRole("button", { name: "handling.avbryt" }).click();
    await vi.waitFor(() => expect(h.push).toHaveBeenCalledTimes(1));
    expect(h.push).toHaveBeenCalledWith(PROSJEKT);
  });

  it("M11: X/Esc (vinduets onClose) går samme vei som Avbryt — tilbake fra flyten, bare lukk ellers", async () => {
    h.status = "sent";
    const PROSJEKT = "/dashbord/p1/timer";
    rendre(`registrer=1&nyttProsjekt=p1&eksisterte=1&retur=${encodeURIComponent(PROSJEKT)}`);
    let vindu = await screen.findByRole("dialog", { name: "timer.gjenaapne.bekreftTittel" });
    (vindu.querySelector("[data-lukk-vindu]") as HTMLButtonElement).click();
    await vi.waitFor(() => expect(h.push).toHaveBeenCalledWith(PROSJEKT));
    cleanup();
    rendre(`retur=${encodeURIComponent(PROSJEKT)}`);
    screen.getByRole("button", { name: /timer\.gjenaapne\.knapp/ }).click();
    vindu = await screen.findByRole("dialog", { name: "timer.gjenaapne.bekreftTittel" });
    (vindu.querySelector("[data-lukk-vindu]") as HTMLButtonElement).click();
    await vi.waitFor(() => expect(screen.queryByRole("dialog", { name: "timer.gjenaapne.bekreftTittel" })).toBeNull());
    expect(h.push).not.toHaveBeenCalled();
  });
});

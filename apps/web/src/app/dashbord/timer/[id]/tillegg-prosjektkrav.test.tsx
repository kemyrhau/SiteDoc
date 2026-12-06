// @vitest-environment jsdom
/**
 * Vedtak-timer-web.md § Dagskort-modus punkt 10, leveranse A (Kenneth 2026-11-28: «Men mange
 * tillegg trenger ikke timerad eller prosjekt. Andre trenger prosjekt og timerad»; «1(1)»):
 * - tilleggstypen «Prosjekt og timerad» sperrer Lagre i dagskortets vindu til en timerad er valgt,
 *   og vinduet sender `fraDagskort` så serveren håndhever det samme;
 * - en valgt timerad foreslår byggeplassen (timeradens, ellers sedelens); feltet står og kan rettes.
 * Prosjektkort-modus er uendret. Dag #7 (`testdata-dag7.ts`): r1 og r2 på p1.
 */
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DAG7_SEDEL, dag7Data } from "./testdata-dag7";

const h = vi.hoisted(() => ({
  data: {} as Record<string, unknown>,
  kall: [] as Array<{ sti: string; input: unknown }>,
}));

vi.mock("@/kontekst/firma-kontekst", () => ({ useFirma: () => ({ velgFirma: () => {} }) }));
vi.mock("@/kontekst/prosjekt-kontekst", () => ({ useProsjekt: () => ({ prosjektId: null }) }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  useParams: () => ({ id: "s1" }),
  useSearchParams: () => new URLSearchParams(),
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
          return () => ({
            mutate: (input: unknown) => h.kall.push({ sti: key, input }),
            mutateAsync: async () => ({}),
            isPending: false,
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

type Rad = Record<string, unknown>;

const BYGGEPLASSER = [
  { id: "b1", name: "Hus A", projectId: "p1" },
  { id: "b2", name: "Hus B", projectId: "p1" },
];

function rendre(over: { sedel?: Rad; krav?: string; modus?: string } = {}) {
  cleanup();
  h.kall = [];
  const [r1, r2] = DAG7_SEDEL.timer;
  h.data = {
    ...dag7Data(over.modus ?? "dagskort"),
    "timer.dagsseddel.hentMedId": {
      ...DAG7_SEDEL,
      byggeplassId: "b2",
      timer: [{ ...r1!, byggeplassId: "b1" }, { ...r2!, byggeplassId: null }],
      ...over.sedel,
    },
    "timer.tillegg.list": [
      { id: "ti1", navn: "Smusstillegg", aktiv: true, enhet: "stk", type: "avhuking", prosjektkrav: over.krav ?? "prosjekt" },
    ],
    "bygning.hentForFirma": BYGGEPLASSER,
  };
  return render(<Side />);
}

const knapper = (navn: string) => screen.queryAllByRole("button", { name: new RegExp(navn) });
const dialog = () => screen.getByRole("dialog");
const lagre = () => within(dialog()).getByRole("button", { name: "handling.lagre" }) as HTMLButtonElement;
const velger = () => within(dialog()).getByTestId("timerad-velger") as HTMLSelectElement;
const byggeplass = () =>
  within(dialog()).getByRole("option", { name: "Hus A" }).closest("select") as HTMLSelectElement;
/** Stjernen (`*`) i Timerad-feltets etikett. */
const stjerne = () =>
  Array.from(dialog().querySelectorAll("label")).find((l) => l.textContent?.startsWith("timer.felt.timerad"))
    ?.querySelector("span") ?? null;
const tilfoy = () => h.kall.find((k) => k.sti === "timer.dagsseddel.tilfoyTilleggRad")?.input;

function nyttTillegg() {
  fireEvent.click(knapper("timer.detalj.leggTil")[0]!);
  fireEvent.click(within(dialog()).getByText("Smusstillegg"));
}

afterEach(cleanup);

describe("VAKTTEST 2026-11-28 (Kenneth: «Andre trenger prosjekt og timerad») — tilleggstypens krav i dagskortets vindu", () => {
  // VAKTTEST endret 2026-11-29 (Kenneth: «det bør foreslå sist førte timerad»): siste timerad er
  // forvalgt, så Lagre er åpent fra start. Sperren gjelder når brukeren velger «Ingen timerad».
  it("«Prosjekt og timerad»: siste timerad forvalgt; «Ingen timerad» sperrer Lagre og merker feltet; da sendes timerad og fraDagskort", () => {
    rendre({ krav: "prosjekt_og_timerad" });
    nyttTillegg();
    expect(velger().value).toBe("r2");
    expect(lagre().disabled).toBe(false);
    expect(stjerne()).not.toBeNull(); // RETUR 1 vilkår 3: Timerad-feltet er merket påkrevd
    fireEvent.change(velger(), { target: { value: "" } });
    expect(lagre().disabled).toBe(true);
    expect(within(dialog()).getByTestId("timerad-pakrevd").textContent).toBe("timer.tillegg.timeradPaakrevd");
    fireEvent.click(lagre());
    expect(tilfoy()).toBeUndefined();
    fireEvent.change(velger(), { target: { value: "r1" } });
    expect(lagre().disabled).toBe(false);
    expect(within(dialog()).queryByTestId("timerad-pakrevd")).toBeNull();
    fireEvent.click(lagre());
    expect(tilfoy()).toMatchObject({ projectId: "p1", tilleggId: "ti1", sheetTimerId: "r1", fraDagskort: true });
  });

  it("«Prosjekt og timerad» i prosjekt uten timerader: Lagre sperret med forklaring", () => {
    rendre({ krav: "prosjekt_og_timerad", sedel: { timer: [], maskiner: [] } });
    nyttTillegg();
    expect(within(dialog()).getByTestId("timerad-pakrevd-ingen").textContent).toBe("timer.tillegg.timeradPaakrevdIngen");
    expect(lagre().disabled).toBe(true);
  });

  // Kenneth 2026-12-06 («Et tillegg som hører til et prosjekt, kan ikke stå uten jobb») opphever
  // runde 11 for «Prosjekt»-typen i dagskortet: timeraden er påkrevd også her.
  it("«Prosjekt» (2026-12-06): siste timerad forvalgt og merket påkrevd; uten timerad er Lagre sperret", () => {
    rendre();
    nyttTillegg();
    expect(velger().value).not.toBe("");
    expect(stjerne()).not.toBeNull();
    expect(lagre().disabled).toBe(false);
    fireEvent.change(velger(), { target: { value: "" } });
    expect(within(dialog()).getByTestId("timerad-pakrevd")).toBeTruthy();
    expect(lagre().disabled).toBe(true);
    fireEvent.click(lagre());
    expect(tilfoy()).toBeUndefined();
  });
});

describe("VAKTTEST 2026-11-28 (Kenneth: «1(1)») — byggeplassen foreslås fra valgt timerad", () => {
  it("timerad med byggeplass → dens; timerad uten → sedelens; feltet kan rettes etterpå", () => {
    rendre();
    nyttTillegg();
    expect(byggeplass().value).toBe(""); // dagens forvalg: to byggeplasser, ingen toppbar
    fireEvent.change(velger(), { target: { value: "r1" } });
    expect(byggeplass().value).toBe("b1");
    fireEvent.change(velger(), { target: { value: "r2" } });
    expect(byggeplass().value).toBe("b2");
    fireEvent.change(byggeplass(), { target: { value: "b1" } });
    expect(byggeplass().value).toBe("b1");
    fireEvent.click(lagre());
    expect(tilfoy()).toMatchObject({ sheetTimerId: "r2", byggeplassId: "b1" });
  });

  it("uten valgt timerad: dagens forvalg står urørt", () => {
    rendre();
    nyttTillegg();
    fireEvent.click(lagre());
    expect(tilfoy()).toMatchObject({ byggeplassId: null });
  });
});

describe("VAKTTEST 2026-11-28 (Kenneth: «Ikke rør prosjektkort registreringen») — typen «Prosjekt og timerad» utenfor dagskortet", () => {
  /** Åpner jobb 2 (TILL-001) og trykker «Legg til» i lenkeraden (som jobb-vinduer.test.tsx). */
  function fraJobb2() {
    const kort = screen.getAllByRole("button").find((b) => b.textContent?.includes("TILL-001"));
    fireEvent.click(kort!);
    fireEvent.click(screen.getByRole("button", { name: "timer.kortMal.nyttTillegg" }));
    fireEvent.click(within(dialog()).getByText("Smusstillegg"));
  }

  it("prosjektkort-modus, fra en jobb: Lagre åpent uten timerad, ingen merking, sendes uten fraDagskort", () => {
    rendre({ krav: "prosjekt_og_timerad", modus: "prosjektkort" });
    fraJobb2();
    expect(within(dialog()).queryByTestId("timerad-pakrevd")).toBeNull();
    expect(within(dialog()).queryByTestId("timerad-pakrevd-ingen")).toBeNull();
    expect(lagre().disabled).toBe(false);
    fireEvent.click(lagre());
    const inn = tilfoy() as Record<string, unknown> | undefined;
    expect(inn).toMatchObject({ projectId: "p1", tilleggId: "ti1", kortId: "k2" });
    expect(inn).not.toHaveProperty("fraDagskort");
  });

  it("prosjektkort-modus, rediger tillegget i jobb 1: Lagre åpent uten timerad, sendes uten fraDagskort", () => {
    rendre({ krav: "prosjekt_og_timerad", modus: "prosjektkort" });
    const kort = screen.getAllByRole("button").find((b) => b.textContent?.includes("07:00"));
    fireEvent.click(kort!);
    const li = screen.getByText("Smusstillegg").closest("li")!;
    fireEvent.click(within(li as HTMLElement).getByTitle("handling.rediger"));
    expect(within(dialog()).queryByTestId("timerad-pakrevd")).toBeNull();
    expect(lagre().disabled).toBe(false);
    fireEvent.click(lagre());
    const inn = h.kall.find((k) => k.sti === "timer.dagsseddel.oppdaterTilleggRad")?.input;
    expect(inn).toMatchObject({ id: "t1" });
    expect(inn).not.toHaveProperty("fraDagskort");
  });
});

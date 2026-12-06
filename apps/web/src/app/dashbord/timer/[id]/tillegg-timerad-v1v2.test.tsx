// @vitest-environment jsdom
/**
 * Vedtak-timer-web.md § Dagskort-modus punkt 10, V1–V2 (Kenneth 2026-11-29, testrunde 14 steg 4:
 * «Hvorfor foreslår vi ikke en timerad for smusstillegg. det bør foreslå sist førte timerad» ·
 * «dersom timeraden er på feil prosjekt, må den flyttes og smusstillegg arver flyttingen»;
 * «Sist opprettet»). Gjelder bare typen «Prosjekt og timerad» i dagskortets
 * vindu. Dag #7: r1 07:00–15:00 på Hus A, r2 15:00–16:00 uten byggeplass (= sedelens Hus B).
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
const tilfoy = () => h.kall.find((k) => k.sti === "timer.dagsseddel.tilfoyTilleggRad")?.input;

function nyttTillegg() {
  fireEvent.click(knapper("timer.detalj.leggTil")[0]!);
  fireEvent.click(within(dialog()).getByText("Smusstillegg"));
}

const byggeplassTekst = () => within(dialog()).queryByTestId("timerad-byggeplass");

afterEach(cleanup);

describe("V1 — sist opprettede timerad forvalgt for «Prosjekt og timerad»", () => {
  it("(a) ført i klokkeslett-rekkefølge: sist opprettede (r2 15–16) er forvalgt og sendes", () => {
    rendre({ krav: "prosjekt_og_timerad" });
    nyttTillegg();
    expect(velger().value).toBe("r2");
    fireEvent.click(lagre());
    expect(tilfoy()).toMatchObject({ sheetTimerId: "r2", fraDagskort: true });
  });

  it("(b) morgenraden ført sist: morgenraden (r1 07–15) forvelges, ikke den seneste på klokka", () => {
    const [r1, r2] = DAG7_SEDEL.timer;
    rendre({
      krav: "prosjekt_og_timerad",
      sedel: { timer: [{ ...r1!, byggeplassId: "b1", createdAt: "2026-11-20T16:30:00.000Z" }, { ...r2!, byggeplassId: null }] },
    });
    nyttTillegg();
    expect(velger().value).toBe("r1");
  });

  it("brukeren velger «Ingen timerad»: forvalget kommer ikke tilbake", () => {
    rendre({ krav: "prosjekt_og_timerad" });
    nyttTillegg();
    fireEvent.change(velger(), { target: { value: "" } });
    expect(velger().value).toBe("");
    expect(lagre().disabled).toBe(true);
  });

  // Kenneth 2026-12-06 opphever runde 11 for tillegg med prosjekt i dagskortet: samme forvalg.
  it("«Prosjekt» (2026-12-06): siste timerad forvalgt, som «Prosjekt og timerad»", () => {
    rendre();
    nyttTillegg();
    expect(velger().value).not.toBe("");
  });

  it("redigering: radens egen timerad (her ingen), ikke forvalget", () => {
    rendre({ krav: "prosjekt_og_timerad" });
    const li = screen.getByText("Smusstillegg").closest("li")!;
    fireEvent.click(within(li as HTMLElement).getByTitle("handling.rediger"));
    expect(velger().value).toBe("");
  });
});

describe("V2 — byggeplassen kommer fra timeraden for «Prosjekt og timerad»", () => {
  it("vises som tekst (timeradens, ellers sedelens), feltet står ikke, og byggeplass sendes ikke", () => {
    rendre({ krav: "prosjekt_og_timerad" });
    nyttTillegg();
    // r2 står uten byggeplass → sedelens (Hus B).
    expect(byggeplassTekst()?.textContent).toContain('timer.tillegg.byggeplassFraTimerad{"navn":"Hus B"}');
    expect(byggeplassTekst()?.textContent).toContain("timer.tillegg.byggeplassFraTimeradHjelp");
    expect(within(dialog()).queryByRole("option", { name: "Hus A" })).toBeNull();
    fireEvent.change(velger(), { target: { value: "r1" } });
    expect(byggeplassTekst()?.textContent).toContain('{"navn":"Hus A"}');
    fireEvent.click(lagre());
    const inn = tilfoy() as Record<string, unknown>;
    expect(inn).toMatchObject({ sheetTimerId: "r1" });
    expect(inn).not.toHaveProperty("byggeplassId");
  });

  it("uten valgt timerad: ingen tekst (Lagre er sperret)", () => {
    rendre({ krav: "prosjekt_og_timerad" });
    nyttTillegg();
    fireEvent.change(velger(), { target: { value: "" } });
    expect(byggeplassTekst()).toBeNull();
  });

  it("«Prosjekt» med valgt timerad: uendret «1(1)» — feltet står, ingen tekst", () => {
    rendre();
    nyttTillegg();
    fireEvent.change(velger(), { target: { value: "r1" } });
    expect(byggeplassTekst()).toBeNull();
    expect(byggeplass().value).toBe("b1");
  });
});

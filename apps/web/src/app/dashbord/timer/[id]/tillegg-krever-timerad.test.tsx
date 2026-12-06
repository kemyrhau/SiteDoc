// @vitest-environment jsdom
/**
 * VAKTTEST 2026-12-06. Kenneth: «kost -> ingen timerad -> skal ikke være lov», «kurs er også en
 * timerad», og «ja» til: «Hvert tillegg står på en timerad. På en prosjektdag står kost på en jobb.
 * På en kursdag står kost og losji på kursraden eller på kursreisen, begge uten prosjekt. Sletter du
 * raden, spør modalen hva som skal skje med tillegget, slik den gjør for vare. Telefonen får samme
 * regel.» Forsvinner: «Ingen timerad» for tillegg, og den egne dagslinja for kost.
 * Dag #7 (`testdata-dag7.ts`): r1 07:00–15:00 og r2 på p1; tillegget t1 «Smusstillegg».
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
vi.mock("@/lib/trpc", () => {
  const lag = (sti: string[]): unknown =>
    new Proxy(() => {}, {
      get: (_m, navn: string) => {
        const key = sti.join(".");
        if (navn === "useQuery") {
          return (i: unknown, opt?: { enabled?: boolean }) => ({
            // Serveren avviser `projectId: ""` (Zod uuid) — da kommer ingen data (RETUR 6 punkt 1).
            data:
              opt?.enabled === false || (i as { projectId?: unknown } | undefined)?.projectId === ""
                ? undefined
                : h.data[key],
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

function rendre(over: { sedel?: Rad; data?: Record<string, unknown> } = {}) {
  cleanup();
  h.kall = [];
  h.data = {
    ...dag7Data("dagskort"),
    "timer.dagsseddel.hentMedId": { ...DAG7_SEDEL, ...over.sedel },
    ...over.data,
  };
  return render(<Side />);
}

const dialog = () => screen.getByRole("dialog");
const timerRad = (tid: string) => screen.getByText(tid).closest("li") as HTMLElement;
const fjernKall = () => h.kall.find((k) => k.sti === "timer.dagsseddel.fjernTimerRad")?.input;
const PAA_R1 = { tillegg: [{ ...DAG7_SEDEL.tillegg[0]!, sheetTimerId: "r1" }] };
const lagre = () => within(dialog()).getByRole("button", { name: "handling.lagre" }) as HTMLButtonElement;
const velger = () => within(dialog()).getByTestId("timerad-velger") as HTMLSelectElement;
const nyttKall = () => h.kall.find((k) => k.sti === "timer.dagsseddel.tilfoyTilleggRad")?.input;
function nyttTillegg() {
  fireEvent.click(screen.queryAllByRole("button", { name: /timer.detalj.leggTil/ })[0]!);
  fireEvent.click(within(dialog()).getByText("Smusstillegg"));
}

afterEach(cleanup);

describe("VAKTTEST 2026-12-06 — tillegg krever timerad i dagskortet (web)", () => {
  it("W1 GATE O3: nytt tillegg med prosjekt og «Velg timerad» — Lagre er sperret, ingenting sendes", () => {
    rendre();
    nyttTillegg();
    const p = within(dialog()).queryByTestId("tillegg-prosjekt") as HTMLSelectElement | null;
    if (p && p.value !== "p1") fireEvent.change(p, { target: { value: "p1" } });
    fireEvent.change(velger(), { target: { value: "" } });
    expect(velger().options[0]!.textContent).toBe("timer.vare.velgTimerad");
    expect(lagre().disabled).toBe(true);
    fireEvent.click(lagre());
    expect(nyttKall()).toBeUndefined();
    // Negativkontroll: med timeraden valgt går det, og raden sendes med.
    fireEvent.change(velger(), { target: { value: "r1" } });
    expect(lagre().disabled).toBe(false);
    fireEvent.click(lagre());
    expect(nyttKall()).toMatchObject({ projectId: "p1", sheetTimerId: "r1", fraDagskort: true });
  });

  it("sletter du jobben, navngir modalen tillegget og spør: Ja, slett sletter det med raden", () => {
    rendre({ sedel: PAA_R1 });
    fireEvent.click(within(timerRad("07:00–15:00")).getByTitle("handling.slett"));
    const liste = within(dialog()).getByTestId("slett-rad-tillegg");
    expect(liste.textContent).toContain("Smusstillegg");
    expect(within(dialog()).getByRole("button", { name: "nei" })).toBeTruthy();
    fireEvent.click(within(dialog()).getByRole("button", { name: "timer.fjernTimerRad.jaSlett" }));
    expect(fjernKall()).toMatchObject({ id: "r1", slettTillegg: true });
  });

  it("«Flytt tillegget først» åpner tillegget med timeraden valgt — ingenting slettes", () => {
    rendre({ sedel: PAA_R1 });
    fireEvent.click(within(timerRad("07:00–15:00")).getByTitle("handling.slett"));
    fireEvent.click(within(dialog()).getByTestId("slett-rad-flytt-tillegg"));
    expect(fjernKall()).toBeUndefined();
    expect((within(dialog()).getByTestId("timerad-velger") as HTMLSelectElement).value).toBe("r1");
  });

  it("negativkontroll: rad uten tillegg spør som før, uten slettTillegg", () => {
    rendre();
    fireEvent.click(within(timerRad("07:00–15:00")).getByTitle("handling.slett"));
    expect(within(dialog()).queryByTestId("slett-rad-tillegg")).toBeNull();
    fireEvent.click(within(dialog()).getByRole("button", { name: "timer.fjernTimerRad.bekreftRad" }));
    expect(fjernKall()).not.toHaveProperty("slettTillegg");
  });

  it("eldre tillegg med prosjekt uten timerad står, merket «Mangler timerad»", () => {
    rendre();
    const li = screen.getByText("Smusstillegg").closest("li") as HTMLElement;
    expect(within(li).getByTestId("tillegg-mangler-timerad").textContent).toBe("timer.vare.manglerTimerad");
  });

  it("eldre tillegg uten prosjekt og uten rad står også, merket «Mangler timerad» — ingen egen dagslinje", () => {
    rendre({
      sedel: { tillegg: [{ ...DAG7_SEDEL.tillegg[0]!, projectId: null, utenProsjekt: true, sheetTimerId: null }] },
    });
    expect(screen.queryByText("timer.timeradValg.forDagen")).toBeNull();
    const li = screen.getByText("Smusstillegg").closest("li") as HTMLElement;
    expect(within(li).getByTestId("tillegg-mangler-timerad")).toBeTruthy();
  });
});

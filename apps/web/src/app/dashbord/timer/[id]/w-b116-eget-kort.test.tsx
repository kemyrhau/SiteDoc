// @vitest-environment jsdom
/**
 * W-B116 (Kenneth 2026-12-02: «B116. nei -> ikke slå sammen rader i dagskortmodus», «Ja på begge»).
 * Dagskort-vinduet («Legg til timer» / «Rediger timer-rad») sender egen kort-id:
 *  1  Ny rad i dagskort-modus: `tilfoyTimerRad` får en NY kort-id (ikke k1/k2, ikke tom). Serveren
 *     brukte før regel 3 (eldste kort med samme nøkkel) — raden ble slått sammen.
 *  2  Lagret dagskort-rad som får nytt underprosjekt: `oppdaterTimerRad` får en ny kort-id.
 *  N1 Lagret dagskort-rad med uendret nøkkel: ingen kort-id sendes (kortet står).
 *  N2 Prosjektkort-modus er uendret: ny timerad i en jobb sendes med jobbens kort-id.
 * Dag #7 (`testdata-dag7.ts`): r1 (k1) og r2 (k2, e1) på p1. Rød på `84da2e21`: 1 og 2.
 */
import type { ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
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
            // W-B116: overtid-delingen lagrer med mutateAsync — logges også.
            mutateAsync: async (input: unknown) => {
              h.kall.push({ sti: key, input });
              return { id: "ny" };
            },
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

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function rendre(modus: "dagskort" | "prosjektkort") {
  cleanup();
  h.kall = [];
  h.data = { ...dag7Data(modus), "timer.dagsseddel.hentMedId": DAG7_SEDEL };
  return render(<Side />);
}
const kall = (sti: string) => h.kall.filter((k) => k.sti === `timer.dagsseddel.${sti}`).map((k) => k.input as Record<string, unknown>);
const tider = (d: HTMLElement) => Array.from(d.querySelectorAll<HTMLInputElement>('input[type="time"]'));
const vent = () => new Promise((r) => setTimeout(r, 0));
// «Lagre» står i modalens bunn med `form=`; jsdom sender ikke skjemaet fra den, så skjemaet sendes direkte.
async function lagre(d: HTMLElement) {
  fireEvent.submit(d.querySelector("form")!);
  await act(vent);
  await act(vent);
}
/** Pennen på dagskort-raden med `timer` (f.eks. «7,50»). */
function redigerRad(timer: string) {
  const penn = screen
    .getAllByTitle("handling.rediger")
    .find((b) => b.parentElement?.parentElement?.textContent?.startsWith(timer));
  expect(penn, `penn for ${timer}`).toBeDefined();
  fireEvent.click(penn!);
  return screen.getByRole("dialog", { name: "timer.detalj.redigerTimerRad" });
}

afterEach(cleanup);

describe("W-B116 — dagskort-vinduet gir raden eget kort", () => {
  it("🔴 1: ny rad i dagskort-modus sendes med ny kort-id (overtid-delen i samme kort)", async () => {
    rendre("dagskort");
    fireEvent.click(screen.getAllByRole("button", { name: /timer\.detalj\.tilfoyTimer/ })[0]!);
    const d = screen.getByRole("dialog", { name: "timer.detalj.tilfoyTimer" });
    const velg = (option: string, verdi: string) =>
      fireEvent.change(within(d).getByRole("option", { name: option }).closest("select")!, { target: { value: verdi } });
    velg("Timelønn", "l1");
    velg("Arbeid", "a1");
    const [fra, til] = tider(d);
    fireEvent.change(fra!, { target: { value: "16:00" } });
    fireEvent.change(til!, { target: { value: "17:00" } });
    await lagre(d);
    const k = kall("tilfoyTimerRad");
    expect(k.length).toBeGreaterThan(0);
    expect(k[0]!.kortId).toMatch(UUID);
    expect(["k1", "k2"]).not.toContain(k[0]!.kortId);
    // Dagen er over normen: raden deles i normal- og overtid-del — begge i det nye kortet.
    expect(new Set(k.map((x) => x.kortId)).size).toBe(1);
  });

  it("🔴 2: lagret dagskort-rad med nytt underprosjekt sendes med ny kort-id", async () => {
    rendre("dagskort");
    const d = redigerRad("7,50");
    const eco = within(d).getByRole("option", { name: "TILL-001 — Tillegg 1" }).closest("select") as HTMLSelectElement;
    fireEvent.change(eco, { target: { value: "e1" } });
    await lagre(d);
    const o = kall("oppdaterTimerRad");
    expect(o).toHaveLength(1);
    expect(o[0]).toMatchObject({ id: "r1", externalCostObjectId: "e1" });
    expect(o[0]!.kortId).toMatch(UUID);
    expect(["k1", "k2"]).not.toContain(o[0]!.kortId);
  });

  it("N1: lagret dagskort-rad med uendret nøkkel sendes uten kort-id", async () => {
    rendre("dagskort");
    const d = redigerRad("7,50");
    fireEvent.change(d.querySelector("textarea")!, { target: { value: "Støyping" } });
    await lagre(d);
    const o = kall("oppdaterTimerRad");
    expect(o).toHaveLength(1);
    expect(o[0]).not.toHaveProperty("kortId");
  });

  it("N2: prosjektkort-modus uendret — ny timerad i jobb 2 med jobbens underprosjekt får jobbens kort-id", async () => {
    rendre("prosjektkort");
    fireEvent.click(screen.getAllByRole("button").find((b) => b.textContent?.includes("TILL-001"))!);
    fireEvent.click(screen.getByRole("button", { name: "timer.prosjektkort.nyTimer" }));
    const d = screen.getByRole("dialog");
    const [lonnsart, aktivitet] = Array.from(d.querySelectorAll("select"));
    fireEvent.change(lonnsart!, { target: { value: "l1" } });
    fireEvent.change(aktivitet!, { target: { value: "a1" } });
    const eco = within(d).getByRole("option", { name: "TILL-001 — Tillegg 1" }).closest("select") as HTMLSelectElement;
    fireEvent.change(eco, { target: { value: "e1" } });
    const [fra, til] = tider(d);
    fireEvent.change(fra!, { target: { value: "16:00" } });
    fireEvent.change(til!, { target: { value: "17:00" } });
    fireEvent.change(d.querySelector("textarea")!, { target: { value: "Opprydding" } });
    await lagre(d);
    const k = kall("tilfoyTimerRad");
    expect(k.length).toBeGreaterThan(0);
    expect(k.every((x) => x.kortId === "k2")).toBe(true);
  });
});

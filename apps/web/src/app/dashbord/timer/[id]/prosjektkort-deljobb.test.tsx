// @vitest-environment jsdom
/**
 * Steg 2 (Kenneth 2026-11-30: «Personlig liker bedre oppdelingen i attestering vininduet»):
 * «Del opp» i prosjektkortet for arbeideren — samme vindu som attesteringen, kort A og B side om
 * side, flytt mellom kortene og «Angre del opp». Vakt: dagskort-modus viser ingen «Del opp».
 */
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DAG7_SEDEL, dag7Data } from "./testdata-dag7";

const h = vi.hoisted(() => ({
  data: {} as Record<string, unknown>,
  kall: [] as { sti: string; input: Record<string, unknown> }[],
  feil: {} as Record<string, unknown>,
  /** Svar fra en mutasjon pr. sti (standard `{ id: "ny" }`). */
  svar: {} as Record<string, unknown>,
  velgFirma: vi.fn(),
}));

vi.mock("@/kontekst/firma-kontekst", () => ({
  useFirma: () => ({ velgFirma: h.velgFirma }),
}));

vi.mock("@/kontekst/prosjekt-kontekst", () => ({
  useProsjekt: () => ({ prosjektId: null }),
}));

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
  type Opt = { onSuccess?: (d: unknown) => void };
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
          return (krok?: Opt) => {
            const logg = (input: Record<string, unknown>, opt?: Opt) => {
              h.kall.push({ sti: key, input });
              const d = h.svar[key] ?? { id: "ny" };
              opt?.onSuccess?.(d);
              krok?.onSuccess?.(d);
              return d;
            };
            return { mutate: logg, mutateAsync: async (input: Record<string, unknown>) => logg(input), isPending: false };
          };
        }
        if (navn === "useUtils") return () => lag([]);
        return lag([...sti, navn]);
      },
      apply: () => undefined,
    });
  return { trpc: lag([]) };
});

import Side from "./page";

/** Dagen etter en deling kl. 15:30: k2 15:00–15:30 (A, med tillegget) og k3 15:30–16:00 (B). */
function sedel(status = "draft", angre: string[] = []) {
  const [r1, r2] = DAG7_SEDEL.timer;
  return {
    ...DAG7_SEDEL,
    status,
    timer: [r1!, { ...r2!, tilTid: "15:30", timer: "0.5" }, { ...r2!, id: "r3", fraTid: "15:30", tilTid: "16:00", timer: "0.5", kortId: "k3", createdAt: "2026-11-20T15:30:00.000Z" }],
    tillegg: [{ ...DAG7_SEDEL.tillegg[0]!, kortId: "k2" }],
    angreDelOppKort: angre,
  };
}

function rendre(modus = "prosjektkort", status = "draft", angre: string[] = []) {
  h.kall = [];
  h.feil = {};
  h.svar = { "timer.dagsseddel.delJobb": { kortIdB: "k3" }, "timer.dagsseddel.angreDelJobb": { kortIdA: "k2" } };
  h.data = { ...dag7Data(modus), "timer.dagsseddel.hentMedId": sedel(status, angre) };
  return render(<Side />);
}

const kortKnapp = () => screen.getAllByRole("button").find((b) => b.textContent?.includes("TILL-001"))!;

/** Åpner k2, trykker «Del opp», skriver 15:30 og utfører. */
function delOpp() {
  fireEvent.click(kortKnapp());
  const lenke = document.querySelector("[data-del-opp-lenke]") as HTMLElement;
  expect(lenke).not.toBeNull();
  fireEvent.click(lenke);
  const skjema = document.querySelector("[data-del-opp]") as HTMLElement;
  fireEvent.change(within(skjema).getByLabelText("timer.attestering.registrering.klokkeslett"), { target: { value: "15:30" } });
  const knapper = within(skjema).getAllByRole("button", { name: "timer.attestering.registrering.delOpp" });
  fireEvent.click(knapper[knapper.length - 1]!);
}

describe("steg 2 — «Del opp» i prosjektkortet for arbeideren", () => {
  afterEach(cleanup);

  it("utkast: kortet har «Del opp»; delingen sender delJobb og viser kort A og B side om side", () => {
    rendre();
    expect(document.querySelector("[data-del-par]")).toBeNull();
    delOpp();
    const utfort = h.kall.filter((k) => k.sti === "timer.dagsseddel.delJobb" && !k.input.forhandsvis);
    expect(utfort).toHaveLength(1);
    expect(utfort[0]!.input).toMatchObject({ sheetId: "s1", kortId: "k2", kl: "15:30" });
    const par = document.querySelector("[data-del-par]") as HTMLElement;
    expect(par).not.toBeNull();
    expect(Array.from(par.querySelectorAll("[data-par-rolle]")).map((e) => e.getAttribute("data-par-rolle"))).toEqual(["a", "b"]);
  });

  it("i paret flytter «→ Kort B» tillegget til k3 med flyttLinjeTilKort", () => {
    rendre();
    delOpp();
    const linje = document.querySelector('[data-flytt-linje="tillegg:t1"]') as HTMLElement;
    expect(linje).not.toBeNull();
    fireEvent.click(linje.querySelector("[data-flytt-knapp]")!);
    expect(h.kall.find((k) => k.sti === "timer.dagsseddel.flyttLinjeTilKort")?.input).toEqual({ sheetId: "s1", radType: "tillegg", radId: "t1", tilKortId: "k3" });
  });

  it("flytt-knappene står bare i paret, ikke i et kort som er åpent alene", () => {
    rendre();
    fireEvent.click(kortKnapp());
    expect(document.querySelector("[data-flytt-linje]")).toBeNull();
  });

  it("«Angre del opp» vises når serveren sier k3 kan angres, og sender angreDelJobb", () => {
    rendre("prosjektkort", "draft", ["k3"]);
    delOpp();
    const angre = document.querySelector("[data-angre-del-opp]") as HTMLElement;
    expect(angre).not.toBeNull();
    fireEvent.click(angre);
    expect(h.kall.find((k) => k.sti === "timer.dagsseddel.angreDelJobb")?.input).toEqual({ sheetId: "s1", kortId: "k3" });
    expect(document.querySelector("[data-del-par]")).toBeNull();
  });

  it("uten angre-liste fra serveren: ingen «Angre del opp»", () => {
    rendre();
    delOpp();
    expect(document.querySelector("[data-angre-del-opp]")).toBeNull();
  });

  it("innsendt dag: ingen «Del opp»", () => {
    rendre("prosjektkort", "sent");
    fireEvent.click(kortKnapp());
    expect(document.querySelector("[data-del-opp-lenke]")).toBeNull();
  });

  it("vakt: dagskort-modus viser ingen «Del opp» og ingen flytt-knapper", () => {
    rendre("dagskort", "draft", ["k3"]);
    for (const b of screen.getAllByRole("button")) if (b.textContent?.includes("TILL-001")) fireEvent.click(b);
    expect(document.querySelector("[data-del-opp-lenke]")).toBeNull();
    expect(document.querySelector("[data-angre-del-opp]")).toBeNull();
    expect(document.querySelector("[data-flytt-linje]")).toBeNull();
    expect(screen.queryByText("timer.attestering.registrering.delOpp")).toBeNull();
  });
});

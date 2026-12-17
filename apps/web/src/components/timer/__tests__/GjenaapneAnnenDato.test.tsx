// @vitest-environment jsdom
/**
 * POST 2026-12-17 (5) del A (Kenneth: «jeg vil ha åpne annen dato i "gjenåpne dagseddel"»): vinduet
 * «Gjenåpne dagsseddel?» får samme datofelt som «+ Registrer timer» (samme komponent, samme nøkler og
 * hjelpetekst, ingen dag etter i dag). Knappen åpner valgt dato via samme vei (`opprett` = lag eller
 * åpne). «Gjenåpne» gjelder fortsatt vinduets dag — den dagen åpnes ikke herfra.
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  data: {} as Record<string, unknown>,
  kall: [] as { sti: string; input: Record<string, unknown> }[],
  push: [] as string[],
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: (u: string) => h.push.push(u), replace: () => {}, back: () => {} }),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (k: string, o?: Record<string, unknown>) => (o ? `${k}${JSON.stringify(o)}` : k),
    i18n: { language: "nb" },
  }),
}));
vi.mock("@/kontekst/byggeplass-kontekst", () => ({
  useByggeplass: () => ({ aktivByggeplass: null }),
}));
vi.mock("@/lib/trpc", () => {
  const lag = (sti: string[]): unknown =>
    new Proxy(() => {}, {
      get: (_m, navn: string) => {
        const key = sti.join(".");
        if (navn === "useQuery") {
          return (_i: unknown, opt?: { enabled?: boolean }) => ({
            data: opt?.enabled === false ? undefined : h.data[key],
          });
        }
        if (navn === "useMutation") {
          return () => ({
            mutate: (
              input: Record<string, unknown>,
              o?: { onSuccess?: (s: { id: string; eksisterte?: boolean }) => void },
            ) => {
              h.kall.push({ sti: key, input });
              o?.onSuccess?.({ id: "s1", eksisterte: false });
            },
            isPending: false,
          });
        }
        return lag([...sti, navn]);
      },
    });
  return { trpc: lag([]) };
});

import { GjenaapneAnnenDato } from "../RegistrerDato";
import { RegistrerTimerKnapp } from "../RegistrerTimerKnapp";

function prosjektkortData() {
  h.data = {
    "timer.dagsseddel.kanFoereTimer": { kanFoere: true, firmanavn: "A.Markussen AS" },
    "organisasjon.hentArbeidstidDefaults": { timerRegistreringsmodus: "prosjektkort" },
    "timer.aktivitet.list": [{ id: "a1", navn: "Anleggsarbeid", aktiv: true }],
    "prosjekt.hentForTimer": [{ id: "p1" }],
    "bygning.hentForFirma": [],
  };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 25, 12, 0));
  prosjektkortData();
  h.kall = [];
  h.push = [];
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const opprettKall = () => h.kall.filter((k) => k.sti === "timer.dagsseddel.opprett");
const knapp = () => screen.getByTestId("registrer-dato-knapp") as HTMLButtonElement;

describe("Gjenåpne dagsseddel? — åpne annen dato", () => {
  it("samme datofelt som Registrer timer: Dato, datoinput til i dag, samme hjelpetekst; starter på vinduets dag", () => {
    render(<GjenaapneAnnenDato organizationId="o1" projectId="p1" dagDato="2026-11-25" />);
    const felt = screen.getByLabelText("timer.felt.dato") as HTMLInputElement;
    expect(felt.type).toBe("date");
    expect(felt.value).toBe("2026-11-25");
    expect(felt.max).toBe("2026-11-25");
    expect(screen.getByText("timer.registrerDato.hint")).toBeTruthy();
  });

  it("gjenbruk: Registrer timer-velgeren og Gjenåpne-vinduet tegner samme felt-komponent", () => {
    render(<RegistrerTimerKnapp organizationId="o1" projectId="p1" />);
    fireEvent.click(screen.getByLabelText("timer.registrerDato.velgDato"));
    expect(screen.getAllByTestId("registrer-dato-felt")).toHaveLength(1);
    cleanup();
    render(<GjenaapneAnnenDato organizationId="o1" projectId="p1" dagDato="2026-11-25" />);
    expect(screen.getAllByTestId("registrer-dato-felt")).toHaveLength(1);
  });

  it("velg 24.11 → opprett (lag eller åpne) med 24.11, så dagssiden for den dagen; vinduet lukkes først", () => {
    const rekkefølge: string[] = [];
    const lukk = vi.fn(() => rekkefølge.push(`lukk@${h.push.length}`));
    render(<GjenaapneAnnenDato organizationId="o1" projectId="p1" retur="/dashbord/timer" dagDato="2026-11-25" foerNavigering={lukk} />);
    fireEvent.change(screen.getByLabelText("timer.felt.dato"), { target: { value: "2026-11-24" } });
    expect(knapp().textContent).toBe('timer.registrerDato.registrer{"dato":"24.11."}');
    fireEvent.click(knapp());
    expect(opprettKall()).toHaveLength(1);
    expect(opprettKall()[0]!.input.dato).toBe("2026-11-24");
    expect(opprettKall()[0]!.input.projectId).toBe("p1");
    expect(opprettKall()[0]!.input.organizationId).toBe("o1");
    expect(h.push[0]).toContain("/dashbord/timer/s1?registrer=1&nyttProsjekt=p1");
    expect(h.push[0]).toContain("retur=");
    expect(rekkefølge).toEqual(["lukk@0"]);
  });

  it("vinduets egen dag og en dag etter i dag kan ikke åpnes herfra", () => {
    render(<GjenaapneAnnenDato organizationId="o1" projectId="p1" dagDato="2026-11-20" />);
    const felt = screen.getByLabelText("timer.felt.dato");
    expect(knapp().disabled).toBe(true);
    fireEvent.click(knapp());
    fireEvent.change(felt, { target: { value: "2026-11-26" } });
    expect(knapp().disabled).toBe(true);
    fireEvent.click(knapp());
    expect(opprettKall()).toHaveLength(0);
    fireEvent.change(felt, { target: { value: "2026-11-25" } });
    expect(knapp().disabled).toBe(false);
  });

  it("dagskort-modus eller ikke ansatt: ingen datofelt (som Registrer timer)", () => {
    h.data["organisasjon.hentArbeidstidDefaults"] = { timerRegistreringsmodus: "dagskort" };
    render(<GjenaapneAnnenDato organizationId="o1" projectId="p1" dagDato="2026-11-25" />);
    expect(screen.queryByTestId("registrer-dato-felt")).toBeNull();
    cleanup();
    prosjektkortData();
    h.data["timer.dagsseddel.kanFoereTimer"] = { kanFoere: false, firmanavn: "A.Markussen AS" };
    render(<GjenaapneAnnenDato organizationId="o1" projectId="p1" dagDato="2026-11-25" />);
    expect(screen.queryByTestId("registrer-dato-felt")).toBeNull();
  });
});

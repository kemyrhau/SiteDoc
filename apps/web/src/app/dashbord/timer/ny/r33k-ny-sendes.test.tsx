// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, cleanup, fireEvent, screen } from "@testing-library/react";

/**
 * R33-K RETUR (Kontrollør K1, K3): «Ny dagsseddel» sender Fra og Til fra kalenderen/firmaet
 * uendret til `opprett`, og en pause brukeren har satt står når datoen endres — mens Fra og
 * Til følger kalenderen for den nye datoen. Testene ser på mutasjonens input.
 */

const h = vi.hoisted(() => {
  const data: Record<string, unknown> = {};
  const kall: { sti: string; input: Record<string, unknown> }[] = [];
  const lag = (sti: string[]): unknown =>
    new Proxy(() => {}, {
      get(_m, p: string | symbol) {
        if (typeof p !== "string" || p === "then") return undefined;
        const navn = sti.join(".");
        if (p === "useQuery")
          return (input: unknown) => {
            const d = data[navn];
            return { data: typeof d === "function" ? d(input) : d, isLoading: false };
          };
        if (p === "useMutation")
          return () => ({
            mutate: (input: Record<string, unknown>) => kall.push({ sti: navn, input }),
            isPending: false,
          });
        if (p === "useUtils") return () => lag([]);
        return lag([...sti, p]);
      },
    });
  return { data, kall, trpc: lag([]) };
});

vi.mock("@/lib/trpc", () => ({ trpc: h.trpc }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/dashbord/timer/ny",
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (k: string) => k, i18n: { language: "nb" } }),
}));
vi.mock("@/kontekst/prosjekt-kontekst", () => ({ useProsjekt: () => ({ prosjektId: "p1" }) }));
vi.mock("@/kontekst/firma-kontekst", () => ({ useFirma: () => ({ valgtFirma: { id: "o1", name: "Testfirma" } }) }));
vi.mock("@/components/timer/OppmoteSporsmaalModal", () => ({ OppmoteSporsmaalModal: () => null }));

import NyDagsseddelSide from "@/app/dashbord/timer/ny/page";

afterEach(() => {
  cleanup();
  h.kall.length = 0;
});

/** Kalenderen: fredag 4.12 07:00–15:00 (30 min), lørdag 5.12 halvdag 08:00–12:00 (0 min). */
const KALENDER: Record<string, { startTid: string; sluttTid: string; pauseMin: number }> = {
  "2026-12-04": { startTid: "07:00", sluttTid: "15:00", pauseMin: 30 },
  "2026-12-05": { startTid: "08:00", sluttTid: "12:00", pauseMin: 0 },
};

function vis() {
  h.data["organisasjon.hentEffektivArbeidstid"] = (input: { dato: string }) => KALENDER[input.dato];
  h.data["timer.aktivitet.list"] = [{ id: "a1", navn: "Anleggsarbeid", aktiv: true }];
  h.data["prosjekt.hentForTimer"] = [{ id: "p1", name: "Boligfelt", internalProjectNumber: "1050" }];
  h.data["timer.dagsseddel.kanFoereTimer"] = { kanFoere: true, firmanavn: "Testfirma" };
  return render(<NyDagsseddelSide />);
}

const dato = () => document.querySelector('input[type="date"]') as HTMLInputElement;
const pause = () => document.querySelector('input[type="number"]') as HTMLInputElement;
const tekst = (id: string) => screen.getByTestId(id).textContent;
const iso = (d: string, hhmm: string) => new Date(`${d}T${hhmm}:00`).toISOString();
const sendInn = () => {
  fireEvent.submit(document.querySelector("form")!);
  return h.kall.filter((k) => k.sti === "timer.dagsseddel.opprett").map((k) => k.input);
};

describe("R33-K — «Ny dagsseddel» sender rammen fra kalenderen", () => {
  it("K3: opprett får Fra og Til fra kalenderen, uendret", () => {
    vis();
    fireEvent.change(dato(), { target: { value: "2026-12-04" } });
    expect(tekst("ramme-fra")).toBe("07:00");
    expect(tekst("ramme-til")).toBe("15:00");
    const sendt = sendInn();
    expect(sendt).toHaveLength(1);
    expect(sendt[0]).toMatchObject({
      projectId: "p1",
      dato: "2026-12-04",
      startAt: iso("2026-12-04", "07:00"),
      endAt: iso("2026-12-04", "15:00"),
      pauseMin: 30,
    });
  });

  it("K1: en redigert pause står når datoen endres; Fra og Til følger kalenderen for ny dato", () => {
    vis();
    fireEvent.change(dato(), { target: { value: "2026-12-04" } });
    fireEvent.change(pause(), { target: { value: "45" } });
    fireEvent.change(dato(), { target: { value: "2026-12-05" } });
    expect(tekst("ramme-fra")).toBe("08:00");
    expect(tekst("ramme-til")).toBe("12:00");
    expect(pause().value).toBe("45");
    const sendt = sendInn();
    expect(sendt[0]).toMatchObject({
      dato: "2026-12-05",
      startAt: iso("2026-12-05", "08:00"),
      endAt: iso("2026-12-05", "12:00"),
      pauseMin: 45,
    });
  });

  it("negativkontroll: uten redigert pause følger pausen kalenderen ved datobytte", () => {
    vis();
    fireEvent.change(dato(), { target: { value: "2026-12-04" } });
    expect(pause().value).toBe("30");
    fireEvent.change(dato(), { target: { value: "2026-12-05" } });
    expect(pause().value).toBe("0");
  });
});

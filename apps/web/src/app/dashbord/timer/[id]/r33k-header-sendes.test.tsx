// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, cleanup, fireEvent, screen } from "@testing-library/react";

/**
 * R33-K RETUR (Kontrollør K2): «Rediger header» (`RedigerHeaderDialog`) sender sedelens Fra og
 * Til uendret til `oppdater` — også når datoen flyttes (samme klokkeslett på ny dato).
 * Testen ser på mutasjonens input. Samme oppsett som `r33b-dialog-arv.test.tsx`.
 */

const h = vi.hoisted(() => {
  const data: Record<string, unknown> = {};
  const kall: { sti: string; input: Record<string, unknown> }[] = [];
  const lag = (sti: string[]): unknown =>
    new Proxy(() => {}, {
      get(_m, p: string | symbol) {
        if (typeof p !== "string" || p === "then") return undefined;
        const navn = sti.join(".");
        if (p === "useQuery") return () => ({ data: data[navn], isLoading: false });
        if (p === "useMutation")
          return () => ({
            mutate: (input: Record<string, unknown>) => kall.push({ sti: navn, input }),
            mutateAsync: async (input: Record<string, unknown>) => {
              kall.push({ sti: navn, input });
              return { id: "ny" };
            },
            isPending: false,
          });
        if (p === "useUtils") return () => lag([]);
        if (p === "invalidate") return () => Promise.resolve();
        return lag([...sti, p]);
      },
    });
  return { data, kall, trpc: lag([]) };
});

vi.mock("@/lib/trpc", () => ({ trpc: h.trpc }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  useParams: () => ({ id: "s1" }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/dashbord/timer/s1",
}));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: { user: { name: "Ola" } } }) }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o ? `${k}${JSON.stringify(o)}` : k), i18n: { language: "nb" } }),
}));
vi.mock("@/components/timer/MaskinVelger", () => ({ MaskinVelger: () => null }));
vi.mock("@/kontekst/prosjekt-kontekst", () => ({ useProsjekt: () => ({ prosjektId: null }) }));
vi.mock("@/kontekst/firma-kontekst", () => ({ useFirma: () => ({ firmaId: "o1", firma: null }) }));
vi.mock("@/kontekst/byggeplass-kontekst", async (orig) => ({
  ...(await orig<object>()),
  useByggeplass: () => ({ aktivByggeplass: null }),
}));

const proto = HTMLDialogElement.prototype as unknown as { showModal?: () => void; close?: () => void };
proto.showModal ??= function (this: HTMLDialogElement) { this.setAttribute("open", ""); };
proto.close ??= function (this: HTMLDialogElement) { this.removeAttribute("open"); };

import DagsseddelDetaljSide from "@/app/dashbord/timer/[id]/page";

afterEach(() => {
  cleanup();
  h.kall.length = 0;
});

/** Lokal veggur → ISO, samme regning som siden (`tidIso`). */
const iso = (d: string, hhmm: string) => new Date(`${d}T${hhmm}:00`).toISOString();

function vis() {
  h.data["timer.dagsseddel.hentMedId"] = {
    id: "s1", userId: "u1", organizationId: "o1", dato: "2026-11-21T00:00:00.000Z", status: "draft",
    // Rammen 06:30–16:00 avviker med vilje fra firmaets standard (07:00) — den skal sendes uendret.
    startAt: iso("2026-11-21", "06:30"), endAt: iso("2026-11-21", "16:00"), pauseMin: 0,
    beskrivelse: null, aktivitetId: "a1", aktivitet: { id: "a1", navn: "Anleggsarbeid" },
    attestertVed: null, lederKommentar: null, manglerMaskinforerbevis: false,
    timer: [], maskiner: [], tillegg: [], utlegg: [],
  };
  h.data["organisasjon.hentArbeidstidDefaults"] = {
    timerRegistreringsmodus: "dagskort", standardStartTid: "07:00", standardSluttTid: "15:00",
    standardPauseMin: 30, standardPauseEtterTimer: 5.5,
  };
  h.data["prosjekt.hentForTimer"] = [{ id: "p1", name: "Boligfelt", internalProjectNumber: "1050" }];
  h.data["timer.lonnsart.list"] = [{ id: "l1", navn: "Timelønn", type: "ordinaer", aktiv: true }];
  h.data["timer.aktivitet.list"] = [{ id: "a1", navn: "Anleggsarbeid", aktiv: true }];
  return render(<DagsseddelDetaljSide />);
}

const aapneHeader = () => {
  fireEvent.click(screen.getAllByRole("button").find((b) => b.textContent === "handling.rediger")!);
  return document.querySelector("dialog[open]") as HTMLDialogElement;
};
const lagre = (d: HTMLDialogElement) => {
  fireEvent.submit(d.querySelector("form")!);
  return h.kall.filter((k) => k.sti === "timer.dagsseddel.oppdater").map((k) => k.input);
};

describe("R33-K — «Rediger header» sender rammen uendret", () => {
  it("K2: oppdater får sedelens Fra og Til uendret", () => {
    vis();
    const d = aapneHeader();
    expect(d.querySelector('[data-testid="ramme-fra"]')!.textContent).toBe("06:30");
    expect(d.querySelector('[data-testid="ramme-til"]')!.textContent).toBe("16:00");
    const sendt = lagre(d);
    expect(sendt).toHaveLength(1);
    expect(sendt[0]).toMatchObject({
      id: "s1",
      dato: "2026-11-21",
      startAt: iso("2026-11-21", "06:30"),
      endAt: iso("2026-11-21", "16:00"),
    });
  });

  it("K2: datoen flyttes — samme Fra og Til på ny dato", () => {
    vis();
    const d = aapneHeader();
    fireEvent.change(d.querySelector('input[type="date"]')!, { target: { value: "2026-11-23" } });
    const sendt = lagre(d);
    expect(sendt[0]).toMatchObject({
      dato: "2026-11-23",
      startAt: iso("2026-11-23", "06:30"),
      endAt: iso("2026-11-23", "16:00"),
    });
  });
});

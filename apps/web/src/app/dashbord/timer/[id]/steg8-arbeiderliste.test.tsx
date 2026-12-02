// @vitest-environment jsdom
/**
 * Runde 24 steg 8 A — Kenneth 2026-12-01: «Anbefaling (A)». Dagssiden (`timer/[id]`) har to
 * prosjektlister: arbeiderlista (`hentForTimer` uten `rolle` — medlem ∪ internt; det lagringen
 * godtar) og firmalista (`rolle: "navn"` — bare til navn).
 * 1. Navn (Kenneth: «begge valgene er greie»): en rad på et prosjekt utenfor arbeiderlista viser
 *    prosjektnavnet, ikke «Ukjent prosjekt».
 * 2. Forvalg (Kontrollør RETUR `ba602461`): et prosjekt utenfor arbeiderlista forvelges aldri —
 *    hverken fra `?nyttProsjekt=` eller toppbar-prosjektet; velgeren åpnes i stedet.
 * Dagen har én jobb (k1) på p1 «Skole». Arbeiderlista har bare p2 «Kontor»; firmalista har p1,
 * p2 og pX «Fremmed».
 */
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DAG7_SEDEL, dag7Data } from "./testdata-dag7";

const h = vi.hoisted(() => ({
  data: {} as Record<string, unknown>,
  sok: "",
  topp: null as string | null,
  replace: vi.fn(),
}));

vi.mock("@/kontekst/firma-kontekst", () => ({
  useFirma: () => ({ velgFirma: () => {} }),
}));

vi.mock("@/kontekst/prosjekt-kontekst", () => ({
  useProsjekt: () => ({ prosjektId: h.topp }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: h.replace, back: () => {} }),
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

vi.mock("@/lib/trpc", () => {
  const lag = (sti: string[]): unknown =>
    new Proxy(() => {}, {
      get: (_m, navn: string) => {
        const key = sti.join(".");
        if (navn === "useQuery") {
          return (inn: unknown, opt?: { enabled?: boolean }) => ({
            // hentForTimer: med `rolle` = firmalista, uten = arbeiderlista (steg 8 A).
            data:
              opt?.enabled === false
                ? undefined
                : key === "prosjekt.hentForTimer" && (inn as { rolle?: string } | undefined)?.rolle
                  ? h.data["prosjekt.hentForTimer#firma"]
                  : h.data[key],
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

const SKOLE = { id: "p1", name: "Skole", internalProjectNumber: "2041" };
const KONTOR = { id: "p2", name: "Kontor", internalProjectNumber: "9001" };
const FREMMED = { id: "pX", name: "Fremmed", internalProjectNumber: "7777" };

function rendre(sok: string, topp: string | null = null) {
  h.sok = sok;
  h.topp = topp;
  h.replace.mockClear();
  const kunJobb1 = <T extends { kortId?: string | null }>(rader: readonly T[]) =>
    rader.filter((r) => r.kortId === "k1");
  h.data = {
    ...dag7Data("prosjektkort"),
    "prosjekt.hentForTimer": [KONTOR],
    "prosjekt.hentForTimer#firma": [SKOLE, KONTOR, FREMMED],
    "timer.dagsseddel.hentMedId": {
      ...DAG7_SEDEL,
      timer: kunJobb1(DAG7_SEDEL.timer),
      maskiner: kunJobb1(DAG7_SEDEL.maskiner),
      tillegg: kunJobb1(DAG7_SEDEL.tillegg),
      utlegg: kunJobb1(DAG7_SEDEL.utlegg),
    },
    "vareforbruk.hentMineForDato": [],
  };
  return render(<Side />);
}

/** Tekst utenfor nedtrekkslister (et <option> er et valg, ikke et kort). */
const kortTekst = (m: RegExp) => screen.queryAllByText(m).filter((e) => e.tagName !== "OPTION");

/** Velgeren «Registrer timer» (NyProsjektDialog for ny jobb). */
const velger = () => screen.queryByRole("dialog", { name: "timer.registrerTimer" });

describe("steg 8 A — navn fra firmalista", () => {
  afterEach(cleanup);

  it("rad på prosjekt utenfor arbeiderlista viser prosjektnavnet, ikke «Ukjent prosjekt»", () => {
    rendre("");
    expect(screen.getAllByText(/Skole/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/timer\.detalj\.ukjentProsjekt/)).toBeNull();
  });
});

describe("steg 8 A — forvalget står i arbeiderlista", () => {
  afterEach(cleanup);

  it("?nyttProsjekt= utenfor arbeiderlista forvelges ikke — velgeren åpnes, ingen jobb for pX", async () => {
    rendre("registrer=1&nyttProsjekt=pX&eksisterte=1");
    await vi.waitFor(() => expect(velger()).not.toBeNull());
    expect(screen.queryByTestId("jobb-skjema")).toBeNull();
  });

  it("negativkontroll: ?nyttProsjekt= i arbeiderlista forvelges — skjemaet åpnes uten velger", async () => {
    rendre("registrer=1&nyttProsjekt=p2&eksisterte=1");
    await vi.waitFor(() => expect(screen.queryByTestId("jobb-skjema")).not.toBeNull());
    expect(velger()).toBeNull();
  });

  it("toppbar-prosjekt utenfor arbeiderlista: «Registrer timer» åpner velgeren", () => {
    rendre("", "pX");
    const skjemaFoer = screen.queryAllByTestId("jobb-skjema").length;
    fireEvent.click(screen.getByText("timer.prosjektkort.registrerTimer"));
    expect(velger()).not.toBeNull();
    // Ingen ny jobb for pX: antallet skjema er som før klikket.
    expect(screen.queryAllByTestId("jobb-skjema")).toHaveLength(skjemaFoer);
    // Velgeren tilbyr bare arbeiderlista — pX står ikke der.
    expect(screen.queryByText(/Fremmed/)).toBeNull();
  });

  it("negativkontroll: toppbar-prosjekt i arbeiderlista åpner skjemaet direkte", () => {
    rendre("", "p2");
    // Det nye kortet bærer prosjektnavnet; før klikket står «Kontor» ingen steder.
    expect(kortTekst(/Kontor/)).toHaveLength(0);
    fireEvent.click(screen.getByText("timer.prosjektkort.registrerTimer"));
    expect(kortTekst(/Kontor/).length).toBeGreaterThan(0);
    expect(velger()).toBeNull();
  });
});

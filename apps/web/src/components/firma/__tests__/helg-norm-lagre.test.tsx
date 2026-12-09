// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { useSyncExternalStore } from "react";
import { render, screen, fireEvent, cleanup, act } from "@testing-library/react";
import { HelgNormSeksjon } from "../HelgNormSeksjon";

/**
 * RETUR 4 (Kenneth, testpanel runde 52 steg 1: «Lagreknappen er aktiv selv når ingenting er
 * endret»). «Lagre» i «Helg som arbeidsdag» er sperret til minst én avkrysning avviker fra det som
 * er lagret: rett etter lasting, etter av-og-på tilbake til lagret, og etter vellykket lagring.
 *
 * Serveren mockes som en liten butikk: `hent` gir det lagrede, `lagre` skriver og kaller
 * `onSuccess` (som invaliderer). Uendret svar gir samme objekt, slik React Query sin structural
 * sharing gjør — da kjører ikke `useEffect([normer])` på nytt.
 */

type Svar = { lordag: number | null; sondag: number | null };
let lagret: Svar = { lordag: null, sondag: null };
const lyttere = new Set<() => void>();
const sett = (ny: Svar) => {
  if (ny.lordag !== lagret.lordag || ny.sondag !== lagret.sondag) lagret = ny; // structural sharing
  lyttere.forEach((l) => l());
};
const abonner = (l: () => void) => {
  lyttere.add(l);
  return () => lyttere.delete(l);
};

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
vi.mock("@/kontekst/firma-kontekst", () => ({ useFirma: () => ({ valgtFirma: { id: "org-1" } }) }));
vi.mock("@/lib/trpc", () => ({
  trpc: {
    timer: {
      dagtypeNorm: {
        hent: { useQuery: () => ({ data: useSyncExternalStore(abonner, () => lagret) }) },
        lagre: {
          useMutation: (o: { onSuccess?: () => void }) => ({
            mutate: (inn: Svar) => {
              sett({ lordag: inn.lordag, sondag: inn.sondag });
              o.onSuccess?.();
            },
            isPending: false,
            isError: false,
          }),
        },
      },
    },
    organisasjon: { hentSetting: { useQuery: () => ({ data: { dagsnorm: 7.5 } }) } },
    useUtils: () => ({ timer: { dagtypeNorm: { hent: { invalidate: () => sett(lagret) } } } }),
  },
}));

const lagreKnapp = () => screen.getByRole("button", { name: /helgNorm\.lagre/ }) as HTMLButtonElement;
const boks = (dag: "lordag" | "sondag") =>
  screen.getByRole("checkbox", { name: `firma.innstillinger.helgNorm.${dag}` }) as HTMLInputElement;

beforeEach(() => {
  lagret = { lordag: null, sondag: null };
});
afterEach(cleanup);

describe("«Lagre» i Helg som arbeidsdag følger det lagrede", () => {
  it("sperret rett etter lasting (ingen avkrysning lagret)", () => {
    render(<HelgNormSeksjon />);
    expect(lagreKnapp().disabled).toBe(true);
  });

  it("sperret rett etter lasting (lørdag lagret som arbeidsdag)", () => {
    lagret = { lordag: 7.5, sondag: null };
    render(<HelgNormSeksjon />);
    expect(boks("lordag").checked).toBe(true);
    expect(lagreKnapp().disabled).toBe(true);
  });

  it("🔴 av og tilbake igjen: sperret på nytt (FEILER med et skitten-flagg)", () => {
    render(<HelgNormSeksjon />);
    fireEvent.click(boks("lordag"));
    expect(lagreKnapp().disabled).toBe(false);
    fireEvent.click(boks("lordag"));
    expect(lagreKnapp().disabled).toBe(true);
  });

  it("søndag alene avkrysset: aktiv (FEILER hvis bare lørdag sammenlignes)", () => {
    render(<HelgNormSeksjon />);
    fireEvent.click(boks("sondag"));
    expect(lagreKnapp().disabled).toBe(false);
  });

  it("etter vellykket lagring: sperret igjen", () => {
    lagret = { lordag: 7.5, sondag: null };
    render(<HelgNormSeksjon />);
    fireEvent.click(boks("sondag"));
    fireEvent.click(boks("sondag")); // tilbake: likt lagret
    fireEvent.click(boks("lordag")); // av: avviker
    expect(lagreKnapp().disabled).toBe(false);
    act(() => fireEvent.click(lagreKnapp()));
    expect(lagret).toEqual({ lordag: null, sondag: null });
    expect(boks("lordag").checked).toBe(false);
    expect(lagreKnapp().disabled).toBe(true);
  });
});

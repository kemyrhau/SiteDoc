/**
 * VAKTTEST dagssum på sendt/låst dag (Kenneth 2026-12-02, runde 29 steg 4: «dagen har ikke noen
 * overskriftsrad som summerer hver timerad i dette siste bildet. heg må summere alle radene selv» ·
 * B92: «husk å summere kortene til dagens hode, gjelder både prosjektkort og dagskort visning»).
 * Dagssummen sto bare på utkast/returnert (bak `erRedigerbar`). Nå står den med samme tall på
 * sendt, returnert og attestert dag i begge visninger; send-/slett-knappene står fortsatt bare på
 * redigerbar dag.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ data: {} as Record<string, unknown> }));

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

vi.mock("@/kontekst/prosjekt-kontekst", () => ({
  useProsjekt: () => ({ prosjektId: null }),
}));

vi.mock("@/lib/trpc", () => {
  const lag = (sti: string[]): unknown =>
    new Proxy(() => {}, {
      get: (_m, navn: string) => {
        if (navn === "useQuery") {
          const key = sti.join(".");
          return (_i: unknown, opt?: { enabled?: boolean }) => ({
            data: opt?.enabled === false ? undefined : h.data[key],
            isLoading: false,
            refetch: () => {},
          });
        }
        if (navn === "useMutation") {
          return () => ({ mutate: () => {}, mutateAsync: async () => {}, isPending: false });
        }
        if (navn === "useUtils") return () => lag([]);
        return lag([...sti, navn]);
      },
      apply: () => undefined,
    });
  return { trpc: lag([]) };
});

import Side from "./page";
import { dag7Data, DAG7_SEDEL } from "./testdata-dag7";

function rendre(modus: "prosjektkort" | "dagskort", status: string) {
  h.data = { ...dag7Data(modus), "timer.dagsseddel.hentMedId": { ...DAG7_SEDEL, status } };
  return renderToStaticMarkup(<Side />);
}

/** Dagssum-teksten slik utkastet viser den: prosjektkortets bunnlinje / dagskortets banner. */
const SUM = {
  prosjektkort: /timer\.prosjektkort\.sumArbeid\{[^<]*timer\.prosjektkort\.sumTotalt\{[^}]*\}/,
  dagskort: /timer\.summering\{[^<]*/,
} as const;

describe("dagssummen står på sendt, returnert og attestert dag — begge visninger", () => {
  for (const modus of ["prosjektkort", "dagskort"] as const) {
    const utkast = rendre(modus, "draft").match(SUM[modus])?.[0];

    it(`${modus}: utkastet har dagssummen (fornuftssjekk)`, () => {
      expect(utkast).toBeTruthy();
      // Desimalregelen: timer med to desimaler.
      expect(utkast).toMatch(/\d,\d\d/);
    });

    for (const status of ["sent", "returned", "accepted"]) {
      it(`${modus} ${status}: samme dagssum som utkastet`, () => {
        expect(rendre(modus, status).match(SUM[modus])?.[0]).toBe(utkast);
      });
    }

    it(`${modus} sendt: ingen send-/slett-knapp`, () => {
      const html = rendre(modus, "sent");
      expect(html).not.toContain("timer.prosjektkort.sendDagen");
      expect(html).not.toContain("timer.detalj.sendTilLeder");
      expect(html).not.toContain("timer.detalj.slett<");
    });
  }
});

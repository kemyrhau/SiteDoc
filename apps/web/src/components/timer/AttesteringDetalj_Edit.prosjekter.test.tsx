// @vitest-environment jsdom
/**
 * Runde 25 funn 1 (Kenneth 2026-12-02: «bestille 1»): redigeringsmodusen i attesteringen
 * (`AttesteringDetaljEdit`) tilbyr firmalista med interne prosjekter — kilden er
 * `prosjekt.hentForTimer` med `rolle: "attestering"`, ikke `hentAlle` (som tar interne ut).
 * En prosjektattestant (`prosjektKontekst`) får bare sine prosjekter, pluss radens eget.
 */
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ data: {} as Record<string, unknown>, input: {} as Record<string, unknown> }));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (k: string) => k, i18n: { language: "nb" } }),
}));

vi.mock("@/lib/trpc", () => {
  const lag = (sti: string[]): unknown =>
    new Proxy(() => {}, {
      get: (_m, navn: string) => {
        const key = sti.join(".");
        if (navn === "useQuery") {
          return (inn: unknown) => {
            h.input[key] = inn;
            return { data: h.data[key], error: null, isLoading: false, refetch: () => {} };
          };
        }
        if (navn === "useMutation") return () => ({ mutate: () => {}, mutateAsync: async () => ({}), isPending: false });
        if (navn === "useUtils") return () => lag([]);
        return lag([...sti, navn]);
      },
      apply: () => undefined,
    });
  return { trpc: lag([]) };
});

import { AttesteringDetaljEdit } from "./AttesteringDetalj_Edit";

const FIRMALISTE = [
  { id: "pA", name: "Skole", internalProjectNumber: "1001" },
  { id: "pB", name: "Hall", internalProjectNumber: "1002" },
  { id: "pI", name: "Internt arbeid", internalProjectNumber: null, type: "internt" },
];

const RAD = {
  id: "t1",
  lonnsartId: "l1",
  aktivitetId: "a1",
  externalCostObjectId: null,
  projectId: "pA",
  byggeplassId: null,
  fraTid: "07:00",
  tilTid: "15:00",
  timer: "8",
  attestertStatus: "pending",
};

function vis(prosjektKontekst?: ReadonlySet<string>) {
  h.data = { "prosjekt.hentForTimer": FIRMALISTE };
  h.input = {};
  return render(
    <AttesteringDetaljEdit
      sheetId="s1"
      organizationId="org1"
      timerRader={[RAD]}
      tilleggRader={[]}
      maskinRader={[]}
      prosjektKontekst={prosjektKontekst}
      onAvbryt={() => {}}
      onLagret={() => {}}
    />,
  );
}

/** Alle prosjekt-id-er som står som valg i en nedtrekksliste. */
const valg = (c: HTMLElement) =>
  Array.from(c.querySelectorAll("option")).map((o) => o.value).filter((v) => v.startsWith("p"));

describe("runde 25 funn 1 — redigeringsmodusens prosjektvalg", () => {
  afterEach(cleanup);

  it("henter firmalista med rolle «attestering», og det interne prosjektet står som valg", () => {
    const { container } = vis();
    expect(h.input["prosjekt.hentForTimer"]).toEqual({ organizationId: "org1", rolle: "attestering" });
    expect(valg(container)).toEqual(expect.arrayContaining(["pA", "pB", "pI"]));
  });

  it("negativkontroll: prosjektattestant får bare sine prosjekter og radens eget — ikke det interne", () => {
    const { container } = vis(new Set(["pB"]));
    const ider = valg(container);
    expect(ider).toEqual(expect.arrayContaining(["pA", "pB"]));
    expect(ider).not.toContain("pI");
  });
});

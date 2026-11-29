// @vitest-environment jsdom
/**
 * Runde 12 timer (Kenneth 2026-11-28): «en timerad skal vise -> hvilke maskin(er)-> hvilke vare(r)
 * -> og hvilket tillegg». Tillegget fra testen av runde 11: koblet og ukoblet skal skilles med et
 * blikk, og det som ikke har timerad står i «Ingen timerad», aldri rett under en timerad.
 * Dagen er #7 (`testdata-dag7.ts`), dagskort-modus.
 */
import type { ReactNode } from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DAG7_SEDEL, dag7Data } from "./testdata-dag7";
import { fordelPaaTimerad } from "./fordelPaaTimerad";

type Kall = { sti: string; input: Record<string, unknown> };
type MutOpt = { onSuccess?: (d: unknown) => void; onError?: (e: { message: string }) => void };

const h = vi.hoisted(() => ({
  data: {} as Record<string, unknown>,
  kall: [] as Kall[],
  /** Mutasjoner som feiler (sti → melding). */
  feiler: {} as Record<string, string>,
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
          return (_i: unknown, opt?: { enabled?: boolean }) => ({
            data: opt?.enabled === false ? undefined : h.data[key],
            error: null,
            isLoading: false,
            refetch: () => {},
          });
        }
        if (navn === "useMutation") {
          // Kaller onSuccess/onError (hook og kall) så kjeden maskin → vare kan måles.
          return (hookOpt?: MutOpt) => ({
            mutate: (input: Record<string, unknown>, kallOpt?: MutOpt) => {
              h.kall.push({ sti: key, input });
              const feil = h.feiler[key];
              if (feil) {
                hookOpt?.onError?.({ message: feil });
                kallOpt?.onError?.({ message: feil });
              } else {
                hookOpt?.onSuccess?.({ id: "ny" });
                kallOpt?.onSuccess?.({ id: "ny" });
              }
            },
            // Runde 5: maskinvinduet sender varelinjene med mutateAsync (samme logg og feil).
            mutateAsync: async (input: Record<string, unknown>) => {
              h.kall.push({ sti: key, input });
              const feil = h.feiler[key];
              if (feil) throw new Error(feil);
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

function rendre(over: { sedel?: Record<string, unknown>; data?: Record<string, unknown> } = {}) {
  cleanup();
  h.kall = [];
  h.feiler = {};
  h.data = {
    ...dag7Data("dagskort"),
    "timer.dagsseddel.hentMedId": { ...DAG7_SEDEL, ...over.sedel },
    "modul.effektivTilstand": { maskin: true },
    ...over.data,
  };
  return render(<Side />);
}

afterEach(cleanup);

const underRad = (id: string) => document.querySelector(`[data-timerad-innhold="${id}"]`) as HTMLElement | null;
const ingenBlokker = () => Array.from(document.querySelectorAll<HTMLElement>("[data-ingen-timerad]"));
const tekst = (el: Element | null | undefined) => el?.textContent ?? "";
/** Teller hvor mange ganger et navn står i dagskortet (hver rad ett sted). */
const antall = (navn: string) => document.body.innerHTML.split(navn).length - 1;
const TILLEGG = DAG7_SEDEL.tillegg[0]!;
const UTLEGG = DAG7_SEDEL.utlegg[0]!;
const R16 = { ...DAG7_SEDEL.timer[0]!, id: "r16", fraTid: "16:00", tilTid: "17:00", timer: "1", pauseMin: 0, beskrivelse: null };

describe("VAKTTEST 2026-11-28 (Kenneth: Godkjent steg 1, 3 og 4 i testpanelet, runde 12) — Runde 12 — timeraden viser det som hører til den", () => {
  it("dagen fra #7: under 15–16 står maskinen og så varen; ukoblet tillegg, utlegg og døgnmaskin i «Ingen timerad»", () => {
    rendre();
    const r2 = underRad("r2")!;
    const lister = Array.from(r2.querySelectorAll(":scope > ul")).map((ul) => ul.textContent ?? "");
    expect(lister).toHaveLength(2);
    expect(lister[0]).toContain("Gravemaskin G-12");
    expect(lister[1]).toContain("Pukk 6-32");
    // r1 har ingenting koblet: ingen blokk under den.
    expect(underRad("r1")).toBeNull();
    // Hovedbøtta: «Ingen timerad» med overskrift, tillegg, utlegg og døgnmaskinen.
    const [ingen] = ingenBlokker();
    expect(ingenBlokker()).toHaveLength(1);
    expect(tekst(ingen!.querySelector("h4"))).toBe("timer.timeradValg.ingen");
    expect(tekst(ingen)).toContain("Smusstillegg");
    expect(tekst(ingen)).toContain("Parkering");
    expect(tekst(ingen)).toContain("Gravemaskin G-12");
    expect(ingen!.closest("[data-timerad-innhold]")).toBeNull();
    expect(antall("Smusstillegg")).toBe(1);
  });

  it("tillegg og utlegg på en timerad står under den i rekkefølgen maskin → vare → tillegg → utlegg", () => {
    rendre({
      sedel: {
        tillegg: [{ ...TILLEGG, sheetTimerId: "r2", externalCostObjectId: "e1" }],
        utlegg: [{ ...UTLEGG, sheetTimerId: "r2", externalCostObjectId: "e1" }],
      },
    });
    const lister = Array.from(underRad("r2")!.querySelectorAll(":scope > ul")).map((ul) => ul.textContent ?? "");
    expect(lister).toHaveLength(4);
    expect(lister[0]).toContain("Gravemaskin G-12");
    expect(lister[1]).toContain("Pukk 6-32");
    expect(lister[2]).toContain("Smusstillegg");
    expect(lister[3]).toContain("Parkering");
    // Bare døgnmaskinen står uten timerad.
    expect(tekst(ingenBlokker()[0])).not.toContain("Smusstillegg");
    expect(antall("Smusstillegg")).toBe(1);
  });

  it("steg 6: timeraden 16–17 slettes — tillegget på den står i «Ingen timerad», ikke under 15–16", () => {
    const sedel = DAG7_SEDEL;
    const paa16 = { ...TILLEGG, sheetTimerId: "r16" };
    // Før: tillegget står under 16–17.
    rendre({ sedel: { timer: [...sedel.timer, R16], tillegg: [paa16] } });
    expect(tekst(underRad("r16"))).toContain("Smusstillegg");
    expect(tekst(underRad("r2"))).not.toContain("Smusstillegg");
    // Etter: raden er borte, serveren har nullet koblingen — eller koblingen peker på en rad som ikke finnes.
    for (const tillegg of [[{ ...paa16, sheetTimerId: null }], [paa16]]) {
      rendre({ sedel: { tillegg } });
      expect(underRad("r16")).toBeNull();
      expect(tekst(underRad("r2"))).not.toContain("Smusstillegg");
      expect(tekst(ingenBlokker()[0])).toContain("Smusstillegg");
      expect(antall("Smusstillegg")).toBe(1);
    }
  });

  it("ukoblet uten egen bøtte (alt arbeid på underprosjekt): «Ingen timerad» står under bøttene", () => {
    const sedel = DAG7_SEDEL;
    rendre({
      sedel: {
        timer: sedel.timer.map((r) => ({ ...r, externalCostObjectId: "e1" })),
        maskiner: sedel.maskiner.filter((m) => m.id !== "m0"),
      },
    });
    const blokker = ingenBlokker();
    expect(blokker).toHaveLength(1);
    expect(tekst(blokker[0])).toContain("Smusstillegg");
    expect(tekst(blokker[0])).toContain("Parkering");
    expect(antall("Smusstillegg")).toBe(1);
  });
});

describe("VAKTTEST 2026-11-28 (Kenneth: Godkjent steg 1, 3 og 4 i testpanelet, runde 12) — Runde 12 — fordelPaaTimerad: hver rad havner på nøyaktig ett sted", () => {
  it("koblet, annen bøtte, ukoblet, død kobling og uten bøtte", () => {
    type Rad = { id: string; sheetTimerId?: string | null; externalCostObjectId?: string | null };
    const f = fordelPaaTimerad<{ id: string }, Rad, Rad, Rad, Rad>({
      bottene: [
        { ecoId: null, timer: [{ id: "a" }], maskin: [{ id: "m1", sheetTimerId: "a" }, { id: "m2", sheetTimerId: "b" }, { id: "m3" }], tillegg: [], utlegg: [] },
        { ecoId: "e1", timer: [{ id: "b" }], maskin: [], tillegg: [{ id: "t2", sheetTimerId: "a", externalCostObjectId: "e1" }, { id: "t3", externalCostObjectId: "e1" }], utlegg: [] },
      ],
      tillegg: [{ id: "t1", sheetTimerId: "borte" }],
      utlegg: [{ id: "u1", externalCostObjectId: "e9" }],
      varer: [{ id: "v1", sheetTimerId: "b", externalCostObjectId: "e1" }, { id: "v2" }],
    });
    const ider = (x: { id: string }[] | undefined) => (x ?? []).map((r) => r.id);
    expect(ider(f.perRad.get("a")?.maskin)).toEqual(["m1"]);
    expect(ider(f.perRad.get("a")?.tillegg)).toEqual(["t2"]);
    expect(ider(f.perRad.get("b")?.varer)).toEqual(["v1"]);
    expect(ider(f.andreTimerad.get(""))).toEqual(["m2"]);
    expect(ider(f.ingen.get("")?.maskin)).toEqual(["m3"]);
    expect(ider(f.ingen.get("")?.tillegg)).toEqual(["t1"]);
    expect(ider(f.ingen.get("")?.varer)).toEqual(["v2"]);
    expect(ider(f.ingen.get("e1")?.tillegg)).toEqual(["t3"]);
    expect(ider(f.utenBotte.utlegg)).toEqual(["u1"]);
  });
});

// @vitest-environment jsdom
/**
 * Steg 2 (Kenneth 2026-11-30: «Personlig liker bedre oppdelingen i attestering vininduet»):
 * «Del opp» i prosjektkortet for arbeideren — samme vindu som attesteringen, kort A og B side om
 * side, flytt mellom kortene og «Angre del opp». Vakt: dagskort-modus viser ingen «Del opp».
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { act } from "react";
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

vi.mock("@/lib/trpc", async () => {
  // Runde 22: spørringene er ekte hooks (som tRPC), så en hook etter en tidlig retur gir
  // «Rendered more hooks» også i testen.
  const { useRef } = await vi.importActual<typeof import("react")>("react");
  type Opt = { onSuccess?: (d: unknown) => void; onError?: (e: { message: string }) => void };
  const lag = (sti: string[]): unknown =>
    new Proxy(() => {}, {
      get: (_m, navn: string) => {
        const key = sti.join(".");
        if (navn === "useQuery") {
          return (_i: unknown, opt?: { enabled?: boolean }) => {
            useRef(null);
            return {
              data: opt?.enabled === false ? undefined : h.data[key],
              error: null,
              isLoading: false,
              refetch: () => {},
            };
          };
        }
        if (navn === "useMutation") {
          return (krok?: Opt) => {
            const logg = (input: Record<string, unknown>, opt?: Opt) => {
              h.kall.push({ sti: key, input });
              if (h.svar[key] instanceof Error) throw h.svar[key];
              const d = h.svar[key] ?? { id: "ny" };
              opt?.onSuccess?.(d);
              krok?.onSuccess?.(d);
              return d;
            };
            // Runde 22 (c1): en avvist mutate med onError-krok går dit (som tRPC), ellers kastes den.
            const mutate = (input: Record<string, unknown>, opt?: Opt) => {
              try {
                return logg(input, opt);
              } catch (e) {
                if (!krok?.onError) throw e;
                krok.onError(e as { message: string });
              }
            };
            return { mutate, mutateAsync: async (input: Record<string, unknown>) => logg(input), isPending: false };
          };
        }
        if (navn === "useUtils") return () => lag([]);
        // `trpc.useQueries((tq) => [...])`: hver spørring gir dataene for stien sin.
        if (navn === "useQueries") {
          return (f: (tq: unknown) => { sti: string }[]) => {
            useRef(null);
            return f(spor([])).map((q) => ({ data: h.data[q.sti] }));
          };
        }
        return lag([...sti, navn]);
      },
      apply: () => undefined,
    });
  const spor = (sti: string[]): unknown =>
    new Proxy(() => {}, { get: (_m, navn: string) => spor([...sti, navn]), apply: () => ({ sti: sti.join(".") }) });
  return { trpc: lag([]) };
});

import Side from "./page";

/** Dagen etter en deling kl. 15:30: k2 15:00–15:30 (A, med tillegget) og k3 15:30–16:00 (B). */
function sedel(status = "draft", angre: string[] = [], par = false) {
  const [r1, r2] = DAG7_SEDEL.timer;
  return {
    ...DAG7_SEDEL,
    status,
    timer: [r1!, { ...r2!, tilTid: "15:30", timer: "0.5" }, { ...r2!, id: "r3", fraTid: "15:30", tilTid: "16:00", timer: "0.5", kortId: "k3", createdAt: "2026-11-20T15:30:00.000Z" }],
    tillegg: [{ ...DAG7_SEDEL.tillegg[0]!, kortId: "k2" }],
    angreDelOppKort: angre,
    // Paret serveren leser av loggen (`delOppPar`, Activity `del_jobb`).
    delOppPar: par ? [{ kortIdA: "k2", kortIdB: "k3" }] : [],
  };
}

function rendre(modus = "prosjektkort", status = "draft", angre: string[] = [], par = false) {
  h.kall = [];
  h.feil = {};
  h.svar = { "timer.dagsseddel.delJobb": { kortIdB: "k3" }, "timer.dagsseddel.angreDelJobb": { kortIdA: "k2" } };
  h.data = { ...dag7Data(modus), "timer.dagsseddel.hentMedId": sedel(status, angre, par) };
  return render(<Side />);
}

const kortKnapp = () => screen.getAllByRole("button").find((b) => b.textContent?.includes("TILL-001"))!;

/** Åpner k2, trykker «Del opp», skriver 15:30 og utfører. */
function delOpp() {
  fireEvent.click(kortKnapp());
  const lenke = document.querySelector("[data-del-opp-knapp]") as HTMLElement;
  expect(lenke).not.toBeNull();
  fireEvent.click(lenke);
  const skjema = document.querySelector("[data-del-opp]") as HTMLElement;
  fireEvent.change(within(skjema).getByLabelText("timer.attestering.registrering.klokkeslett"), { target: { value: "15:30" } });
  const knapper = within(skjema).getAllByRole("button", { name: "timer.attestering.registrering.delOpp" });
  fireEvent.click(knapper[knapper.length - 1]!);
}

describe("steg 2 — «Del opp» i prosjektkortet for arbeideren", () => {
  afterEach(cleanup);

  it("utkast: kortet har «Del opp»; delingen sender delJobb, og paret fra serveren står side om side", () => {
    const { rerender } = rendre();
    expect(document.querySelector("[data-del-par]")).toBeNull();
    delOpp();
    const utfort = h.kall.filter((k) => k.sti === "timer.dagsseddel.delJobb" && !k.input.forhandsvis);
    expect(utfort).toHaveLength(1);
    expect(utfort[0]!.input).toMatchObject({ sheetId: "s1", kortId: "k2", kl: "15:30" });
    // Dagen hentes på nytt; serveren sender paret.
    h.data["timer.dagsseddel.hentMedId"] = sedel("draft", [], true);
    rerender(<Side />);
    const par = document.querySelector("[data-del-par]") as HTMLElement;
    expect(par).not.toBeNull();
    expect(Array.from(par.querySelectorAll("[data-par-rolle]")).map((e) => e.getAttribute("data-par-rolle"))).toEqual(["a", "b"]);
  });

  it("vakt: paret står etter omlasting — det kommer fra serveren, ikke fra sidens minne", () => {
    rendre("prosjektkort", "draft", [], true);
    const par = document.querySelector("[data-del-par]") as HTMLElement;
    expect(par).not.toBeNull();
    expect(Array.from(par.querySelectorAll("[data-par-rolle]")).map((e) => e.getAttribute("data-par-rolle"))).toEqual(["a", "b"]);
    cleanup();
    // Negativkontroll: uten `delOppPar` fra serveren står kortene hver for seg.
    rendre();
    expect(document.querySelector("[data-del-par]")).toBeNull();
  });

  it("hodet på et kort i paret lukker paret på skjermen", () => {
    rendre("prosjektkort", "draft", [], true);
    fireEvent.click(kortKnapp());
    expect(document.querySelector("[data-del-par]")).toBeNull();
  });

  it("i paret flytter «→ Kort B» tillegget til k3 med flyttLinjeTilKort", () => {
    rendre("prosjektkort", "draft", [], true);
    const linje = document.querySelector('[data-flytt-linje="tillegg:t1"]') as HTMLElement;
    expect(linje).not.toBeNull();
    fireEvent.click(linje.querySelector("[data-flytt-knapp]")!);
    expect(h.kall.find((k) => k.sti === "timer.dagsseddel.flyttLinjeTilKort")?.input).toEqual({ sheetId: "s1", radType: "tillegg", radId: "t1", tilKortId: "k3" });
  });

  it("retur 1 (runde 21): etter omlasting — uten par — har kortet flytt-meny til dagens andre kort på prosjektet", () => {
    rendre();
    fireEvent.click(kortKnapp());
    expect(document.querySelector("[data-del-par]")).toBeNull();
    const linje = document.querySelector('[data-flytt-linje="tillegg:t1"]') as HTMLElement;
    expect(linje).not.toBeNull();
    fireEvent.click(linje.querySelector("[data-flytt-knapp]")!);
    const valg = within(linje).getAllByRole("menuitem");
    // k1 (07:00–15:00, uten underprosjekt) og k3 (15:30–16:00 på TILL-001).
    expect(valg.map((v) => v.textContent)).toEqual(["timer.attestering.registrering.uten · 07:00–15:00", "TILL-001 · 15:30–16:00"]);
    fireEvent.click(valg[1]!);
    expect(h.kall.find((k) => k.sti === "timer.dagsseddel.flyttLinjeTilKort")?.input).toEqual({ sheetId: "s1", radType: "tillegg", radId: "t1", tilKortId: "k3" });
  });

  it("retur 1: «Angre del opp» står på kort B etter omlasting når serveren sier det", () => {
    rendre("prosjektkort", "draft", ["k3"]);
    const b = screen.getAllByRole("button").filter((x) => x.textContent?.includes("TILL-001"));
    // To kort på TILL-001: k2 (A) og k3 (B). B er det siste.
    fireEvent.click(b[b.length - 1]!);
    expect(document.querySelector("[data-angre-del-opp]")).not.toBeNull();
  });

  it("retur 2: vare flyttes med mengde — «1 av 5 m3», resten blir i kort A", () => {
    rendre("prosjektkort", "draft", [], true);
    const linje = document.querySelector('[data-flytt-linje="vare:f1"]') as HTMLElement;
    expect(linje).not.toBeNull();
    fireEvent.click(linje.querySelector("[data-flytt-knapp]")!);
    const skjema = linje.querySelector("[data-mengde-flytt]") as HTMLElement;
    expect(skjema).not.toBeNull();
    expect(skjema.textContent).toContain('timer.attestering.registrering.flytt.vareTil{"maal":"timer.attestering.registrering.kortB"}');
    expect(skjema.textContent).toContain('timer.attestering.registrering.flytt.vareBlir{"rest":"4,0","enhet":"m3","kilde":"timer.attestering.registrering.kortA"}');
    fireEvent.click(within(skjema).getByRole("button", { name: "timer.attestering.registrering.flytt.flytt" }));
    expect(h.kall.find((k) => k.sti === "timer.dagsseddel.flyttLinjeTilKort")?.input).toEqual({ sheetId: "s1", radType: "vare", radId: "f1", tilKortId: "k3", mengde: 1 });
  });

  it("VAKTTEST runde 24 spm 2: mengdeskjemaet runder til én desimal — «1,26» flytter 1,3, resten 3,7", () => {
    rendre("prosjektkort", "draft", [], true);
    const linje = document.querySelector('[data-flytt-linje="vare:f1"]') as HTMLElement;
    fireEvent.click(linje.querySelector("[data-flytt-knapp]")!);
    const skjema = linje.querySelector("[data-mengde-flytt]") as HTMLElement;
    fireEvent.change(within(skjema).getByRole("textbox"), { target: { value: "1,26" } });
    expect(skjema.textContent).toContain('"rest":"3,7"');
    fireEvent.click(within(skjema).getByRole("button", { name: "timer.attestering.registrering.flytt.flytt" }));
    expect(h.kall.find((k) => k.sti === "timer.dagsseddel.flyttLinjeTilKort")?.input).toEqual({ sheetId: "s1", radType: "vare", radId: "f1", tilKortId: "k3", mengde: 1.3 });
  });

  it("flytt y enh: tillegg med antall 4 — «2» går til kort B med mengde", () => {
    rendre("prosjektkort", "draft", [], true);
    const s = h.data["timer.dagsseddel.hentMedId"] as ReturnType<typeof sedel>;
    h.data["timer.dagsseddel.hentMedId"] = { ...s, tillegg: s.tillegg.map((x) => ({ ...x, antall: "4" })) };
    cleanup();
    render(<Side />);
    const linje = document.querySelector('[data-flytt-linje="tillegg:t1"]') as HTMLElement;
    fireEvent.click(linje.querySelector("[data-flytt-knapp]")!);
    const skjema = linje.querySelector("[data-mengde-flytt]") as HTMLElement;
    expect(skjema).not.toBeNull();
    fireEvent.change(within(skjema).getByRole("textbox"), { target: { value: "2" } });
    fireEvent.click(within(skjema).getByRole("button", { name: "timer.attestering.registrering.flytt.flytt" }));
    expect(h.kall.find((k) => k.sti === "timer.dagsseddel.flyttLinjeTilKort")?.input).toEqual({ sheetId: "s1", radType: "tillegg", radId: "t1", tilKortId: "k3", mengde: 2 });
  });

  it("flytt y enh: maskintimer — 0,5 av 1 t går til kort B", () => {
    rendre("prosjektkort", "draft", [], true);
    const linje = document.querySelector('[data-flytt-linje="maskin:m1"]') as HTMLElement;
    expect(linje).not.toBeNull();
    fireEvent.click(linje.querySelector("[data-flytt-knapp]")!);
    const skjema = linje.querySelector("[data-mengde-flytt]") as HTMLElement;
    fireEvent.change(within(skjema).getByRole("textbox"), { target: { value: "0,5" } });
    fireEvent.click(within(skjema).getByRole("button", { name: "timer.attestering.registrering.flytt.flytt" }));
    expect(h.kall.find((k) => k.sti === "timer.dagsseddel.flyttLinjeTilKort")?.input).toEqual({ sheetId: "s1", radType: "maskin", radId: "m1", tilKortId: "k3", mengde: 0.5 });
  });

  it("avhukingstillegg (antall 1) flyttes helt, uten mengdeskjema", () => {
    rendre("prosjektkort", "draft", [], true);
    const linje = document.querySelector('[data-flytt-linje="tillegg:t1"]') as HTMLElement;
    fireEvent.click(linje.querySelector("[data-flytt-knapp]")!);
    expect(linje.querySelector("[data-mengde-flytt]")).toBeNull();
  });

  it("negativkontroll: attestert linje i målkortet — ingen flytt-knapp (som attesteringens flyttMaal)", () => {
    rendre();
    const s = h.data["timer.dagsseddel.hentMedId"] as ReturnType<typeof sedel>;
    h.data["timer.dagsseddel.hentMedId"] = { ...s, timer: s.timer.map((r) => (r.kortId === "k2" ? r : { ...r, attestertStatus: "accepted" })) };
    cleanup();
    render(<Side />);
    fireEvent.click(kortKnapp());
    expect(document.querySelector('[data-flytt-linje="tillegg:t1"]')).toBeNull();
  });

  it("«Angre del opp» vises når serveren sier k3 kan angres, og sender angreDelJobb", () => {
    rendre("prosjektkort", "draft", ["k3"], true);
    const angre = document.querySelector("[data-angre-del-opp]") as HTMLElement;
    expect(angre).not.toBeNull();
    fireEvent.click(angre);
    expect(h.kall.find((k) => k.sti === "timer.dagsseddel.angreDelJobb")?.input).toEqual({ sheetId: "s1", kortId: "k3" });
  });

  it("uten angre-liste fra serveren: ingen «Angre del opp»", () => {
    rendre();
    delOpp();
    expect(document.querySelector("[data-angre-del-opp]")).toBeNull();
  });

  it("innsendt dag: ingen «Del opp»", () => {
    rendre("prosjektkort", "sent");
    fireEvent.click(kortKnapp());
    expect(document.querySelector("[data-del-opp-knapp]")).toBeNull();
  });

});

/**
 * Leveranse (b) valg 2 (Kenneth 30.11: «så slipper brukere å lære ny måte i ulike vinduer» · «jeg
 * ønsker å kunne flytte y "enh"->kort B»): dagskortet får «Del opp», kort B i egen boks rett under A,
 * merket, flytt og «Angre del opp» — samme komponenter som prosjektkortet. Erstatter vakten «dagskort-
 * modus viser ingen «Del opp»» (runde 21).
 */
/**
 * Runde 22 (blokkerte): «Rendered more hooks than during the previous render» på en redigerbar
 * prosjektkort-dag — `trpc.useQueries` (underprosjektene) sto etter de tidlige returnene for
 * lasting/ikke funnet. Vakten rendrer siden først uten sedel (lasting) og så lastet, i begge
 * modusene; en hook etter returnene gir feilen igjen.
 */
describe("runde 22 steg 6 — serverfeil når kort B byttes prosjekt", () => {
  afterEach(cleanup);
  it("kort B i paret: flyttJobb feiler → kortet viser feilen, aldri stille tilbake", async () => {
    rendre("prosjektkort", "draft", ["k3"], true);
    h.data["prosjekt.hentForTimer"] = [
      ...((h.data["prosjekt.hentForTimer"] as { id: string }[] | undefined) ?? []),
      { id: "p-ny", name: "Agent Bygger bygg", internalProjectNumber: "9" },
    ];
    h.svar["timer.dagsseddel.flyttJobb"] = new Error("Raw query failed");
    // Paret: kort A og kort B side om side; B er det andre skjemaet.
    const skjemaB = () => within(document.querySelector("[data-del-par]") as HTMLElement).getAllByTestId("jobb-skjema")[1]!;
    const skjema = within(skjemaB());
    await act(async () => {
      fireEvent.change(skjema.getByRole("combobox", { name: "timer.felt.prosjekt" }), { target: { value: "p-ny" } });
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(h.kall.filter((k) => k.sti === "timer.dagsseddel.flyttJobb")).toHaveLength(1);
    // Feilen står ved nedtrekkene i kort B, der stedet ble valgt (hull, retur 8fc5cc79).
    expect(within(skjemaB()).getByTestId("sted-feil").textContent).toContain("Raw query failed");
    // `visTekst: false`: teksten gjentas ikke nederst i kort B.
    expect(skjemaB().textContent!.split("Raw query failed")).toHaveLength(2);
  });
});

describe("runde 22 — siden går fra lasting til lastet uten hook-feil", () => {
  afterEach(cleanup);
  for (const modus of ["prosjektkort", "dagskort"]) {
    it(`${modus}, redigerbar sedel med par: lasting → lastet`, () => {
      const feil = vi.spyOn(console, "error").mockImplementation(() => {});
      h.kall = [];
      h.data = { ...dag7Data(modus), "timer.dagsseddel.hentMedId": undefined };
      const { rerender } = render(<Side />);
      h.data["timer.dagsseddel.hentMedId"] = sedel("draft", ["k3"], true);
      expect(() => rerender(<Side />)).not.toThrow();
      expect(document.querySelector("[data-del-opp-knapp]")).not.toBeNull();
      feil.mockRestore();
    });
  }
});

describe("valg 2 — «Del opp» i dagskortet", () => {
  afterEach(cleanup);
  const bokser = () => Array.from(document.querySelectorAll("[data-dagskort-del-opp]")) as HTMLElement[];

  it("uten par: «Del opp» pr. jobb, ingen merke og ingen flytt — delingen sender delJobb for jobbens kort", () => {
    rendre("dagskort");
    expect(document.querySelector("[data-par-rolle]")).toBeNull();
    expect(document.querySelector("[data-flytt-linje]")).toBeNull();
    // Bøtta med TILL-001-jobben (k2): «Del opp» åpner det samme vinduet.
    const boks = bokser().find((b) => b.parentElement?.textContent?.includes("TILL-001"))!;
    fireEvent.click(boks.querySelector("[data-del-opp-knapp]")!);
    const skjema = document.querySelector("[data-del-opp]") as HTMLElement;
    fireEvent.change(within(skjema).getByLabelText("timer.attestering.registrering.klokkeslett"), { target: { value: "15:30" } });
    const knapper = within(skjema).getAllByRole("button", { name: "timer.attestering.registrering.delOpp" });
    fireEvent.click(knapper[knapper.length - 1]!);
    expect(h.kall.find((k) => k.sti === "timer.dagsseddel.delJobb" && !k.input.forhandsvis)?.input).toMatchObject({ sheetId: "s1", kortId: "k2", kl: "15:30" });
  });

  it("med par: A og B står side om side i kortmalen (rad 1–8), med merket «Kort A» / «Kort B»", () => {
    rendre("dagskort", "draft", [], true);
    const roller = Array.from(document.querySelectorAll("[data-par-rolle]")).map((e) => e.getAttribute("data-par-rolle"));
    expect(roller).toEqual(["a", "b"]);
    // Runde 22 (c2): B-kortet har bare k3-raden (15:30–16:00); A-kortet har k2 (15:00–15:30).
    const boksB = document.querySelector('[data-par-rolle="b"]')!.closest("[data-kort-mal]") as HTMLElement;
    const boksA = document.querySelector('[data-par-rolle="a"]')!.closest("[data-kort-mal]") as HTMLElement;
    expect(boksA.getAttribute("data-dagskort-par-kort")).toBe("k2");
    expect(boksB.getAttribute("data-dagskort-par-kort")).toBe("k3");
    expect(boksA.parentElement!.hasAttribute("data-kort-par")).toBe(true);
    expect(boksA.nextElementSibling).toBe(boksB);
    for (const boks of [boksA, boksB]) {
      expect(Array.from(boks.querySelectorAll("[data-kort-etikett]")).map((e) => e.getAttribute("data-kort-etikett"))).toEqual(
        ["1", "2", "3", "4", "5", "6", "7", "8"],
      );
    }
    expect(boksB.textContent).toContain("15:30");
    expect(boksB.textContent).toContain("16:00");
    expect(boksA.textContent).not.toContain("16:00");
    cleanup();
    // Negativkontroll: uten par fra serveren står k3 i samme boks som k2 (som i dag).
    rendre("dagskort");
    expect(document.querySelector("[data-par-rolle]")).toBeNull();
  });

  it("med par: «+ Tillegg» (rad 6) i kort B fører tillegget i kort B (k3), ikke i A", () => {
    rendre("dagskort", "draft", [], true);
    const boksB = document.querySelector('[data-dagskort-par-kort="k3"]') as HTMLElement;
    fireEvent.click(within(boksB).getByRole("button", { name: "timer.kortMal.nyttTillegg" }));
    const velger = screen.getByRole("dialog");
    // Velgeren fra rad 6 viser bare tilleggene.
    expect(within(velger).queryByText("Parkering")).toBeNull();
    fireEvent.click(within(velger).getByText("Smusstillegg"));
    fireEvent.submit(screen.getByRole("dialog").querySelector("form")!);
    expect(h.kall.at(-1)?.sti).toBe("timer.dagsseddel.tilfoyTilleggRad");
    expect(h.kall.at(-1)?.input).toMatchObject({ projectId: "p1", kortId: "k3" });
  });

  it("med par: «+ Utlegg» (rad 7) i kort B fører utlegget i kort B (k3)", () => {
    rendre("dagskort", "draft", [], true);
    const boksB = document.querySelector('[data-dagskort-par-kort="k3"]') as HTMLElement;
    fireEvent.click(within(boksB).getByRole("button", { name: "timer.kortMal.nyttUtlegg" }));
    const velger = screen.getByRole("dialog");
    expect(within(velger).queryByText("Smusstillegg")).toBeNull();
    fireEvent.click(within(velger).getByText("Parkering"));
    const dialog = screen.getByRole("dialog");
    fireEvent.change(dialog.querySelector('input[inputmode="decimal"], input[type="number"], input[type="text"]')!, {
      target: { value: "120" },
    });
    fireEvent.submit(dialog.querySelector("form")!);
    expect(h.kall.at(-1)?.sti).toBe("timer.dagsseddel.tilfoyUtleggRad");
    expect(h.kall.at(-1)?.input).toMatchObject({ projectId: "p1", kortId: "k3" });
  });

  it("med par: hvert kort har sine egne «+»-lenker (maskin, tillegg, utlegg)", () => {
    rendre("dagskort", "draft", [], true);
    for (const k of ["k2", "k3"]) {
      const boks = document.querySelector(`[data-dagskort-par-kort="${k}"]`) as HTMLElement;
      const lenker = Array.from(boks.querySelectorAll("[data-kort-legg-til]")).map((e) => e.getAttribute("data-kort-legg-til"));
      expect(lenker).toEqual(expect.arrayContaining(["maskin", "tillegg", "utlegg"]));
    }
  });

  it("innsendt dag med par: som før (c1) — ingen kortmal og ingen «+»-lenker", () => {
    rendre("dagskort", "sent", [], true);
    expect(document.querySelector("[data-dagskort-par-kort]")).toBeNull();
    expect(document.querySelector("[data-kort-legg-til]")).toBeNull();
  });

  it("flytt y enh: 4 tillegg → 2 til kort B (2+2) med mengde", () => {
    rendre("dagskort", "draft", [], true);
    const s = h.data["timer.dagsseddel.hentMedId"] as ReturnType<typeof sedel>;
    h.data["timer.dagsseddel.hentMedId"] = { ...s, tillegg: s.tillegg.map((x) => ({ ...x, antall: "4" })) };
    cleanup();
    render(<Side />);
    const linje = document.querySelector('[data-flytt-linje="tillegg:t1"]') as HTMLElement;
    expect(linje).not.toBeNull();
    fireEvent.click(linje.querySelector("[data-flytt-knapp]")!);
    const skjema = linje.querySelector("[data-mengde-flytt]") as HTMLElement;
    fireEvent.change(within(skjema).getByRole("textbox"), { target: { value: "2" } });
    fireEvent.click(within(skjema).getByRole("button", { name: "timer.attestering.registrering.flytt.flytt" }));
    expect(h.kall.find((k) => k.sti === "timer.dagsseddel.flyttLinjeTilKort")?.input).toEqual({ sheetId: "s1", radType: "tillegg", radId: "t1", tilKortId: "k3", mengde: 2 });
  });

  it("«Angre del opp» står i dagskortet når serveren sier k3 kan angres, og sender angreDelJobb", () => {
    rendre("dagskort", "draft", ["k3"], true);
    const angre = document.querySelector("[data-angre-del-opp]") as HTMLElement;
    expect(angre).not.toBeNull();
    fireEvent.click(angre);
    expect(h.kall.find((k) => k.sti === "timer.dagsseddel.angreDelJobb")?.input).toEqual({ sheetId: "s1", kortId: "k3" });
  });

  it("innsendt dag i dagskortet: ingen «Del opp», ingen flytt, ingen angre", () => {
    rendre("dagskort", "sent", ["k3"], true);
    expect(document.querySelector("[data-del-opp-knapp]")).toBeNull();
    expect(document.querySelector("[data-flytt-linje]")).toBeNull();
    expect(document.querySelector("[data-angre-del-opp]")).toBeNull();
  });

  it("vakt: ✂ finnes ikke i dagskortet eller prosjektkortet", () => {
    for (const modus of ["dagskort", "prosjektkort"]) {
      rendre(modus, "draft", [], true);
      expect(document.body.textContent).not.toContain("✂");
      cleanup();
    }
  });
});

describe("én versjon (Kenneth 2026-11-30: «Slik at vi bare lager en versjon»)", () => {
  it("prosjektkortet og attesteringen henter del opp, flytt og angre fra den samme komponenten", async () => {
    const { readFileSync, existsSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const side = readFileSync(resolve(__dirname, "page.tsx"), "utf8");
    const panel = readFileSync(resolve(__dirname, "../../../../components/attestering/RegistreringPanel.tsx"), "utf8");
    expect(existsSync(resolve(__dirname, "ProsjektkortDelOpp.tsx"))).toBe(false);
    expect(existsSync(resolve(__dirname, "../../../../components/attestering/DelOpp.tsx"))).toBe(false);
    expect(side).toMatch(/from "@\/components\/timer\/del-opp"/);
    expect(panel).toMatch(/from "@\/components\/timer\/del-opp"/);
    // Ingen egne kopier av mutasjonene eller av paret: de bor i familien (components/timer/del-opp).
    expect(side).not.toMatch(/useState<DelPar/);
    for (const kilde of [side, panel]) {
      expect(kilde).not.toMatch(/flyttLinjeTilKort\.useMutation|angreDelJobb\.useMutation/);
    }
  });

  it("leveranse (b): fire innganger — prosjektkortet, dagskortet, attesteringslista og sedelsiden — bruker de samme komponentene", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const les = (sti: string) => readFileSync(resolve(__dirname, sti), "utf8");
    const side = les("page.tsx");
    const panel = les("../../../../components/attestering/RegistreringPanel.tsx");
    const tabell = les("../../../../components/attestering/AttesteringTabell.tsx");
    const sedelside = les("../../../../components/timer/AttesteringDetalj.tsx");
    const del = (navn: string) => side.slice(side.indexOf(`function ${navn}(`), side.indexOf("\n}\n", side.indexOf(`function ${navn}(`)));
    // Prosjektkortet og dagskortet (`DagskortKortHode`) i samme fil, samme familie.
    for (const k of ["<DelOppKnapp", "<DelOppVindu", "<AngreDelOpp", "<KortRolleMerke"]) {
      expect(del("ProsjektkortSamleside")).toContain(k);
      expect(del("DagskortKortHode")).toContain(k);
    }
    // Flytt i dagskortet går gjennom den samme `iPar` → `FlyttTilKort` som prosjektkortet.
    expect(side).toMatch(/iPar\(jobbFor\(kortId\), radType/);
    // Attesteringslista: kortet er `RegistreringPanel` med familien og `StedVelger`.
    for (const k of ["<DelOppVindu", "<AngreDelOpp", "<StedVelger"]) expect(panel).toContain(k);
    expect(tabell).toContain("<RegistreringPanel");
    // Sedelsiden tegner dagen med den samme tabellen (ikke en kopi).
    expect(sedelside).toMatch(/from "@\/components\/attestering\/AttesteringTabell"/);
    expect(sedelside).toContain("<AttesteringTabell");
    // Ingen egen splitt-variant igjen noe sted.
    for (const kilde of [side, panel, tabell, sedelside, les("../../../../components/timer/AttesteringDetalj_Edit.tsx")]) {
      expect(kilde).not.toMatch(/SplittRadModal|delOppKoblet/);
    }
  });
});

/**
 * Runde 22 (c1), Kenneth 01.12 «delt linje ja»: i paret står «Kort A [x] · Kort B y» under linja,
 * summen låst. Første deling går via flyttLinjeTilKort med mengde; delt linje via fordelDeltLinje.
 * «Delt»-merket og «Angre del opp» står i parets hode.
 */
describe("runde 22 (c1) — delt linje og parets hode", () => {
  afterEach(cleanup);
  /** Paret k2/k3 med vare f1 (5 m3) i k2; `delt` legger halvdelen f2 (2 m3) i k3 og timerparet r2/r3. */
  function rendreDelt(delt: boolean, angre: string[] = []) {
    rendre("prosjektkort", "draft", angre, true);
    const s = h.data["timer.dagsseddel.hentMedId"] as ReturnType<typeof sedel> & { varer?: { id: string; antall: string; kortId?: string }[] };
    const varer = (h.data["vareforbruk.hentMineForDato"] as { id: string; antall: string | number; kortId?: string | null }[] | undefined) ?? [];
    if (delt) {
      const f1 = varer.find((v) => v.id === "f1")!;
      h.data["vareforbruk.hentMineForDato"] = [...varer.map((v) => (v.id === "f1" ? { ...v, antall: "3" } : v)), { ...f1, id: "f2", antall: "2", kortId: "k3" }];
    }
    h.data["timer.dagsseddel.hentMedId"] = {
      ...s,
      deltLinjer: delt
        ? [{ radType: "vare", aId: "f1", bId: "f2" }, { radType: "timer", aId: "r2", bId: "r3" }]
        : [],
    };
    cleanup();
    return render(<Side />);
  }
  const felt = (id: string) => document.querySelector(`[data-delt-linje="vare:${id}"]`) as HTMLElement;

  it("udelt vare i paret: feltet viser Kort A 5 · Kort B 0; 4 i A flytter 1 til kort B med mengde", () => {
    rendreDelt(false);
    const f = felt("f1");
    expect(f).not.toBeNull();
    expect(f.querySelector("[data-delt-merke]")).toBeNull();
    const inn = within(f).getByRole("textbox");
    expect((inn as HTMLInputElement).value).toBe("5,0");
    fireEvent.change(inn, { target: { value: "4" } });
    fireEvent.blur(inn);
    expect(h.kall.find((k) => k.sti === "timer.dagsseddel.flyttLinjeTilKort")?.input).toEqual({ sheetId: "s1", radType: "vare", radId: "f1", tilKortId: "k3", mengde: 1 });
  });

  it("udelt vare: 0 i A flytter hele linja (uten mengde)", () => {
    rendreDelt(false);
    const inn = within(felt("f1")).getByRole("textbox");
    fireEvent.change(inn, { target: { value: "0" } });
    fireEvent.blur(inn);
    expect(h.kall.find((k) => k.sti === "timer.dagsseddel.flyttLinjeTilKort")?.input).toEqual({ sheetId: "s1", radType: "vare", radId: "f1", tilKortId: "k3" });
  });

  it("delt vare: merket «Delt», summen låst; ny fordeling sender fordelDeltLinje med A-delen", () => {
    rendreDelt(true);
    const f = felt("f1");
    expect(f.querySelector("[data-delt-merke]")).not.toBeNull();
    expect(f.textContent).toContain("2");
    const inn = within(f).getByRole("textbox");
    fireEvent.change(inn, { target: { value: "4,5" } });
    inn.focus();
    fireEvent.keyDown(inn, { key: "Enter" });
    expect(h.kall.find((k) => k.sti === "timer.dagsseddel.fordelDeltLinje")?.input).toEqual({ sheetId: "s1", radType: "vare", aId: "f1", bId: "f2", antallA: 4.5 });
    expect(h.kall.some((k) => k.sti === "timer.dagsseddel.flyttLinjeTilKort")).toBe(false);
  });

  it("delt vare: over summen sendes ikke; feilen står ved feltet", () => {
    rendreDelt(true);
    const f = felt("f1");
    const inn = within(f).getByRole("textbox");
    fireEvent.change(inn, { target: { value: "6" } });
    fireEvent.blur(inn);
    expect(h.kall.some((k) => k.sti === "timer.dagsseddel.fordelDeltLinje")).toBe(false);
    expect(within(f).getByRole("alert").textContent).toContain('timer.delOpp.feil.fordelingUtenfor{"maks":"5,0"}');
  });

  it("serverfeil (f.eks. «fører ≤ arbeid») står ved feltet", () => {
    rendreDelt(true);
    h.svar["timer.dagsseddel.fordelDeltLinje"] = new Error("Maskintimer kan ikke overstige arbeidstimene");
    const f = felt("f1");
    const inn = within(f).getByRole("textbox");
    fireEvent.change(inn, { target: { value: "1" } });
    fireEvent.blur(inn);
    expect(h.kall.filter((k) => k.sti === "timer.dagsseddel.fordelDeltLinje")).toHaveLength(1);
    expect(within(f).getByRole("alert").textContent).toBe("Maskintimer kan ikke overstige arbeidstimene");
    // Feltet står tilbake på serverens tall.
    expect((inn as HTMLInputElement).value).toBe("3,0");
  });

  // VAKTTEST runde 24 SPØRSMÅL 2 (Kenneth 2026-12-01 «2, ja»: «kanskje det holder med en desimal»).
  it("VAKTTEST runde 24 spm 2: feltet viser én desimal og runder det skrevne; A + B = summen", () => {
    rendreDelt(true);
    const f = felt("f1");
    const inn = within(f).getByRole("textbox") as HTMLInputElement;
    expect(inn.value).toBe("3,0");
    expect(f.textContent).toContain("2,0");
    fireEvent.change(inn, { target: { value: "4,46" } });
    fireEvent.blur(inn);
    // 4,46 → 4,5 i A; serveren gir B = 5 − 4,5 (ingen avrundingstap).
    expect(h.kall.find((k) => k.sti === "timer.dagsseddel.fordelDeltLinje")?.input).toEqual({ sheetId: "s1", radType: "vare", aId: "f1", bId: "f2", antallA: 4.5 });
  });

  it("VAKTTEST runde 24 spm 2: udelt — det skrevne rundes, resten flyttes eksakt", () => {
    rendreDelt(false);
    const inn = within(felt("f1")).getByRole("textbox");
    fireEvent.change(inn, { target: { value: "4,26" } });
    fireEvent.blur(inn);
    expect(h.kall.find((k) => k.sti === "timer.dagsseddel.flyttLinjeTilKort")?.input).toEqual({ sheetId: "s1", radType: "vare", radId: "f1", tilKortId: "k3", mengde: 0.7 });
  });

  it("VAKTTEST runde 24 spm 2: en del med hundredeler (eldre data) vises med to, så summen på skjermen stemmer", () => {
    rendreDelt(true);
    const varer = h.data["vareforbruk.hentMineForDato"] as { id: string; antall: string }[];
    h.data["vareforbruk.hentMineForDato"] = varer.map((v) => (v.id === "f2" ? { ...v, antall: "2.25" } : v));
    cleanup();
    render(<Side />);
    const f = felt("f1");
    expect((within(f).getByRole("textbox") as HTMLInputElement).value).toBe("3,0");
    expect(f.textContent).toContain("2,25");
  });

  it("parets hode: «Delt» når en timerad i kortet er delt, og «Angre del opp» står i hodet", () => {
    rendreDelt(true, ["k3"]);
    const hoder = Array.from(document.querySelectorAll("[data-par-hode]"));
    expect(hoder).toHaveLength(2);
    expect(hoder.every((x) => x.querySelector("[data-delt-merke]"))).toBe(true);
    expect(hoder[1]!.querySelector("[data-angre-del-opp]")).not.toBeNull();
    // Ikke også nederst i kortet.
    expect(document.querySelectorAll("[data-angre-del-opp]")).toHaveLength(1);
  });

  it("negativkontroll: uten delte linjer fra serveren — intet «Delt»-merke i hodet", () => {
    rendreDelt(false);
    expect(document.querySelectorAll("[data-par-hode]")).toHaveLength(2);
    expect(document.querySelector("[data-par-hode] [data-delt-merke]")).toBeNull();
  });
});

/**
 * RETUR (c2) — FASIT (Kenneth): «Jeg ønsker den i alle splitt vinduer» · steg 8: vinduet «må være
 * dynamisk med rullefelt». (a) siden med et par bruker hele bredden, (b)/(c) prosjektkortets skjema
 * er kortmalens rader med nummeret, (d) paret ruller vannrett i stedet for å bryte B under A.
 */
/**
 * Runde 23 funn 4 (Kenneth 01.12: paret beholdes som par): etter prosjektbytte står kort B (k3) i
 * p2. Paret, mengdefeltet og «→ Kort B» står likevel; i dagskortet tegnes paret samlet hos A.
 */
describe("runde 23 funn 4 — kort B i et annet prosjekt", () => {
  afterEach(cleanup);
  function rendreToProsjekter(modus: "prosjektkort" | "dagskort") {
    rendre(modus, "draft", [], true);
    const s = h.data["timer.dagsseddel.hentMedId"] as ReturnType<typeof sedel>;
    h.data["timer.dagsseddel.hentMedId"] = {
      ...s,
      timer: s.timer.map((r) => (r.kortId === "k3" ? { ...r, projectId: "p2", externalCostObjectId: null } : r)),
    };
    h.data["prosjekt.hentForTimer"] = [
      ...(h.data["prosjekt.hentForTimer"] as unknown[]),
      { id: "p2", name: "Barnehage", internalProjectNumber: "2042" },
    ];
    cleanup();
    return render(<Side />);
  }

  it("VAKTTEST runde 23 funn 4: dagskort — paret står samlet hos A, B viser prosjektet, tillegget har «→ Kort B»", () => {
    rendreToProsjekter("dagskort");
    const par = document.querySelectorAll("[data-kort-par]");
    expect(par).toHaveLength(1);
    const boksB = par[0]!.querySelector('[data-dagskort-par-kort="k3"]') as HTMLElement;
    expect(boksB).not.toBeNull();
    expect(boksB.querySelector("[data-par-prosjekt]")?.textContent).toBe("Barnehage");
    expect(boksB.textContent).toContain("16:00");
    // Gruppen til p2 hadde bare kort B — den tegnes ikke på nytt.
    expect(document.querySelectorAll('[data-dagskort-par-kort="k3"]')).toHaveLength(1);
    const linje = document.querySelector('[data-flytt-linje="tillegg:t1"]') as HTMLElement;
    expect(linje).not.toBeNull();
    fireEvent.click(linje.querySelector("[data-flytt-knapp]")!);
    expect(h.kall.find((k) => k.sti === "timer.dagsseddel.flyttLinjeTilKort")?.input).toMatchObject({ radType: "tillegg", radId: "t1", tilKortId: "k3" });
  });

  it("VAKTTEST runde 23 funn 4: prosjektkort — varen har mengdefeltet mot kort B i p2", () => {
    rendreToProsjekter("prosjektkort");
    const f = document.querySelector('[data-delt-linje="vare:f1"]') as HTMLElement;
    expect(f).not.toBeNull();
    const inn = within(f).getByRole("textbox");
    fireEvent.change(inn, { target: { value: "4" } });
    fireEvent.blur(inn);
    expect(h.kall.find((k) => k.sti === "timer.dagsseddel.flyttLinjeTilKort")?.input).toEqual({ sheetId: "s1", radType: "vare", radId: "f1", tilKortId: "k3", mengde: 1 });
  });
});

/** Runde 23 funn 6 (Kenneth 01.12): arbeideren ser delingen som «Delt av {navn} {tid}» på begge kortene. */
describe("runde 23 funn 6 — «Delt av» hos arbeideren", () => {
  afterEach(cleanup);
  const ved = "2026-11-20T14:32:00.000Z";
  function rendreSendt(deltAv: Record<string, { avNavn: string | null; ved: string }>) {
    rendre("prosjektkort", "sent", [], true);
    const s = h.data["timer.dagsseddel.hentMedId"] as ReturnType<typeof sedel>;
    h.data["timer.dagsseddel.hentMedId"] = { ...s, deltAv, korrigeringer: { timer: {}, tillegg: {}, maskin: {} } };
    cleanup();
    return render(<Side />);
  }
  /** Kortene er trekkspill (ett åpent om gangen): åpne hvert kort og samle merkene underveis. */
  const merkerIAlleKort = () => {
    const funnet = new Set<string>();
    const knapper = screen.getAllByRole("button").filter((x) => x.hasAttribute("aria-expanded"));
    for (const b of knapper) {
      if (b.getAttribute("aria-expanded") === "false") fireEvent.click(b);
      for (const e of Array.from(document.querySelectorAll("[data-delt-av-merke]"))) funnet.add(`${e.getAttribute("data-delt-av-merke")}|${e.textContent}`);
      expect(document.querySelector("[data-korrigert-merke], [data-korrigert-felter]")).toBeNull();
    }
    return Array.from(funnet);
  };

  it("VAKTTEST runde 23 funn 6: sendt dag — «Delt av Kari Leder» på begge timeradene og varen", () => {
    rendreSendt({
      "timer:r2": { avNavn: "Kari Leder", ved },
      "timer:r3": { avNavn: "Kari Leder", ved },
      "vare:f1": { avNavn: "Kari Leder", ved },
    });
    const merker = merkerIAlleKort();
    expect(merker.map((m) => m.split("|")[0])).toEqual(expect.arrayContaining(["timer:r2", "timer:r3", "vare:f1"]));
    const r2 = merker.find((m) => m.startsWith("timer:r2|"))!;
    expect(r2).toContain("timer.korrigert.deltAvMedTid");
    expect(r2).toContain("Kari Leder");
  });

  it("negativkontroll: uten deltAv fra serveren — intet merke", () => {
    rendreSendt({});
    expect(merkerIAlleKort()).toEqual([]);
  });
});

describe("runde 23 funn 7 og 9A — dagskortet smalt, bare paret bredt; rullefeltet fast nederst", () => {
  afterEach(cleanup);
  const gruppe = () => document.querySelector("[data-kort-par]")!.closest("section") as HTMLElement;
  const utenforParet = (g: HTMLElement) => Array.from(g.querySelectorAll("button")).filter((b) => !b.closest("[data-kort-par]"));

  it("VAKTTEST runde 23 funn 7: dagskortet med par beholder max-w-3xl, og paret bryter ut", () => {
    rendre("dagskort", "draft", [], true);
    expect(document.querySelector("[data-side-ramme]")!.className).toContain("max-w-3xl");
    expect(document.querySelector("[data-kort-par]")!.closest("[data-par-bryter-ut]")).not.toBeNull();
  });

  it("VAKTTEST runde 23 funn 7: gruppe med bare paret har ikke de gamle «+ Vare» og «Legg til»", () => {
    rendre("dagskort", "draft", [], true);
    // Bare paret i prosjektet: k1 (r1) tas bort.
    const s = h.data["timer.dagsseddel.hentMedId"] as ReturnType<typeof sedel>;
    h.data["timer.dagsseddel.hentMedId"] = { ...s, timer: s.timer.filter((r) => r.id !== "r1") };
    cleanup();
    render(<Side />);
    // De gamle seksjonene står utenfor paret (kortmalen i paret har sine egne «+»).
    const gamle = utenforParet(gruppe());
    expect(gamle.filter((b) => /timer\.detalj\.tilfoyVare/.test(b.textContent ?? ""))).toEqual([]);
    expect(gamle.filter((b) => b.textContent?.trim() === "timer.detalj.leggTil")).toEqual([]);
  });

  it("negativkontroll: gruppe med et kort som ikke er delt beholder «+ Vare» og «Legg til»", () => {
    rendre("dagskort", "draft", [], true);
    const gamle = utenforParet(gruppe());
    expect(gamle.filter((b) => /timer\.detalj\.tilfoyVare/.test(b.textContent ?? ""))).toHaveLength(1);
    expect(gamle.filter((b) => b.textContent?.trim() === "timer.detalj.leggTil")).toHaveLength(1);
  });

  // Runde 47 steg 3 (Kenneth 2026-12-08: «avvik — se bilde», rullefeltet midt i kortene med testpanelet):
  // rulleflaten er dashbordets `<main>`, som panelet alt krymper — feltet står på `bottom: 0` og
  // løftes ikke en gang til med `--sitedoc-bunn-dekket`.
  it("🔴 9A: paret har et eget rullefelt fast nederst i rulleflaten, ikke løftet med panelhøyden (alle flatene)", () => {
    for (const [modus, merke] of [["prosjektkort", "[data-del-par]"], ["dagskort", "[data-kort-par]"]] as const) {
      rendre(modus, "draft", [], true);
      const felt = document.querySelector(merke)!.parentElement!.querySelector("[data-par-rullefelt]") as HTMLElement;
      expect(felt.className).toContain("sticky");
      expect(felt.style.bottom).toBe("0px");
      expect(felt.getAttribute("style")).not.toContain("--sitedoc-bunn-dekket");
      cleanup();
    }
  });

  it("vakt: testpanelets CSS krymper dashbordets høydelåste ramme — derfor trengs ingen ekstra løft", () => {
    const rot = join(__dirname, "../../../..");
    const panel = readFileSync(join(rot, "components/testpanel/Testpanel.tsx"), "utf8");
    expect(panel).toContain("html[data-testpanel] .h-screen { height: calc(100vh - var(--testpanel-h)); }");
    const layout = readFileSync(join(rot, "app/dashbord/layout.tsx"), "utf8");
    expect(layout).toContain('<div className="flex h-screen flex-col overflow-hidden">');
    expect(layout).toContain('<main className="flex-1 overflow-y-auto">');
  });
});

describe("RETUR (c2) — én mal og dynamisk bredde i prosjektkortet og dagskortet", () => {
  afterEach(cleanup);
  const smal = () => document.querySelector(".max-w-3xl");

  it("(a) med par faller prosjektkortet ikke tilbake til max-w-3xl — uten par står den (dagskortet: runde 23 funn 7)", () => {
    rendre("prosjektkort", "draft", [], true);
    expect(document.querySelector("[data-del-par]")).not.toBeNull();
    expect(smal()).toBeNull();
    cleanup();
    for (const modus of ["prosjektkort", "dagskort"]) {
      rendre(modus);
      expect(smal()).not.toBeNull();
      cleanup();
    }
  });

  it("(b)(c) prosjektkortets skjema er KortRad 1–8 med nummeret i merket", () => {
    rendre("prosjektkort", "draft", [], true);
    const skjemaer = within(document.querySelector("[data-del-par]") as HTMLElement).getAllByTestId("jobb-skjema");
    expect(skjemaer).toHaveLength(2);
    for (const s of skjemaer) {
      const rader = Array.from(s.querySelectorAll(":scope > [data-del]"));
      expect(rader.map((r) => r.getAttribute("data-del"))).toEqual(["1", "2", "3", "4", "5", "6", "7", "8"]);
      for (const r of rader) {
        expect(r.querySelector("[data-kort-etikett]")!.getAttribute("data-kort-etikett")).toBe(r.getAttribute("data-del"));
        expect(r.querySelector("span")!.textContent).toBe(r.getAttribute("data-del"));
      }
    }
  });

  it("(d) paret står side om side med rullefelt: to kolonner på minst 632 px og overflow-x", () => {
    for (const [modus, merke] of [["prosjektkort", "[data-del-par]"], ["dagskort", "[data-kort-par]"]] as const) {
      rendre(modus, "draft", [], true);
      const par = document.querySelector(merke) as HTMLElement;
      expect(par.className).toContain("overflow-x-auto");
      expect(par.getAttribute("style")).toContain("repeat(2, minmax(632px, 1fr))");
      cleanup();
    }
  });
});

describe("VAKTTEST 2026-12-06 (Kenneth: «dersom vi har begrensede valg på et timekort, da må vi forklare hva som mangler») — kort i paret", () => {
  afterEach(cleanup);
  it("kort B med bare reise: «+ Maskin»/«+ Vare» forklares der lenkene ville stått", () => {
    rendre("dagskort", "draft", [], true);
    cleanup();
    const s = h.data["timer.dagsseddel.hentMedId"] as { timer: Array<Record<string, unknown>> };
    s.timer = s.timer.map((r) => (r.kortId === "k3" ? { ...r, erReise: true, reiseKilde: "manuell" } : r));
    render(<Side />);
    const boksB = document.querySelector('[data-dagskort-par-kort="k3"]') as HTMLElement;
    expect(within(boksB).getByTestId("par-maskin-sperre").textContent).toBe("timer.sperre.maskinVareKreverTimer");
    expect(within(boksB).queryByTestId("maskin")).toBeNull();
  });
  it("negativkontroll: kortene i paret har timerad → lenkene tilbys, ingen grunn", () => {
    rendre("dagskort", "draft", [], true);
    expect(document.querySelector('[data-testid="par-maskin-sperre"]')).toBeNull();
    expect(document.querySelector('[data-testid="par-vare-sperre"]')).toBeNull();
  });
});

// @vitest-environment jsdom
/**
 * Dagskort-modus (Kenneth 2026-12-06: «Web og server krever ikke beskrivelse i dagskort-modus, mens
 * telefonen gjør det. -> krev beskrivelse»). Svar 1: sperren gjelder alle arbeidsrader ved sending
 * og åpner raden direkte. Svar 2: retting følger telefonens regel (ny rad eller endret kombinasjon).
 * Dag #7: r1 (p1, uten underprosjekt, «Forskaling»), r2 (p1 / TILL-001, uten tekst).
 */
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DAG7_SEDEL, dag7Data } from "./testdata-dag7";

const h = vi.hoisted(() => ({
  data: {} as Record<string, unknown>,
  kall: [] as Array<{ sti: string; input: unknown }>,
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
          return () => ({
            mutate: (input: unknown) => h.kall.push({ sti: key, input }),
            mutateAsync: async () => ({}),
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

type Rad = Record<string, unknown>;

function rendre(over: { sedel?: Rad; data?: Record<string, unknown> } = {}) {
  cleanup();
  h.kall = [];
  h.data = {
    ...dag7Data("dagskort"),
    "timer.dagsseddel.hentMedId": { ...DAG7_SEDEL, ...over.sedel },
    ...over.data,
  };
  return render(<Side />);
}

const knapper = (navn: string) => screen.queryAllByRole("button", { name: new RegExp(navn) });
const sendKnapp = () => knapper("timer.detalj.sendTilLeder")[0]!;
const vindu = () => screen.queryByRole("dialog", { name: /timer\.detalj\.(redigerTimerRad|tilfoyTimer)$/ });
const tekstfelt = () => vindu()!.querySelector("textarea") as HTMLTextAreaElement;
const lagreKnapp = () => within(vindu()!).getByRole("button", { name: "handling.lagre" }) as HTMLButtonElement;
const sendt = () => h.kall.filter((k) => k.sti === "timer.dagsseddel.send");
const MELDING = 'timer.feil.manglerBeskrivelseSend{"antall":1}';

afterEach(cleanup);

describe("Dagskort — «Send» sperres uten beskrivelse (Kenneth 2026-12-06 «krev beskrivelse»)", () => {
  it("arbeidsrad uten tekst: ikke sendt, melding, raden åpnes med påkrevd felt", () => {
    rendre();
    fireEvent.click(sendKnapp());
    expect(sendt()).toEqual([]);
    expect(screen.getByText(MELDING)).toBeTruthy();
    expect(vindu()).toBeTruthy();
    expect(tekstfelt().required).toBe(true);
    expect(lagreKnapp().disabled).toBe(true);
    fireEvent.change(tekstfelt(), { target: { value: "Støp" } });
    expect(lagreKnapp().disabled).toBe(false);
  });

  it("negativkontroll: alle kombinasjoner har tekst → ingen sperre", () => {
    const sedel = DAG7_SEDEL as unknown as { timer: Rad[] };
    rendre({ sedel: { timer: sedel.timer.map((r) => ({ ...r, beskrivelse: r.beskrivelse ?? "Støp" })) } });
    fireEvent.click(sendKnapp());
    expect(screen.queryByText(MELDING)).toBeNull();
    expect(vindu()).toBeNull();
  });

  it("negativkontroll: reise uten tekst sperrer ikke", () => {
    const sedel = DAG7_SEDEL as unknown as { timer: Rad[] };
    rendre({ sedel: { timer: sedel.timer.map((r) => (r.id === "r2" ? { ...r, erReise: true } : r)) } });
    fireEvent.click(sendKnapp());
    expect(screen.queryByText(MELDING)).toBeNull();
  });

  it("negativkontroll: prosjektkort-modus bruker ikke dagskort-sperren", () => {
    rendre({ data: dag7Data("prosjektkort") });
    expect(knapper("timer.detalj.sendTilLeder")).toHaveLength(0);
  });
});

describe("Dagskort — raddialogen følger telefonens regel (svar 2)", () => {
  it("lagret rad uten tekst åpnet med blyanten: bare tiden endres → ikke påkrevd", () => {
    // Blyanten som åpner r2 (TILL-001, uten tekst) — finn den blant radenes blyanter.
    const antall = (rendre(), screen.getAllByTitle("handling.rediger").length);
    let funnet = false;
    for (let i = 0; i < antall && !funnet; i++) {
      rendre();
      fireEvent.click(screen.getAllByTitle("handling.rediger")[i]!);
      funnet = vindu() !== null && tekstfelt() !== null && tekstfelt().value === "";
    }
    expect(funnet).toBe(true);
    expect(tekstfelt().value).toBe("");
    expect(tekstfelt().required).toBe(false);
  });

  it("ny rad i en kombinasjon uten tekst: påkrevd; med førende tekst: valgfri", () => {
    const sedel = DAG7_SEDEL as unknown as { timer: Rad[] };
    rendre({ sedel: { timer: sedel.timer.map((r) => ({ ...r, beskrivelse: null })) } });
    fireEvent.click(knapper("timer.detalj.tilfoyTimer")[0]!);
    expect(tekstfelt().required).toBe(true);
    rendre();
    fireEvent.click(knapper("timer.detalj.tilfoyTimer")[0]!);
    expect(tekstfelt().required).toBe(false);
  });

  it("lagret rad med tekst: ikke påkrevd", () => {
    rendre();
    fireEvent.click(screen.getAllByTitle("handling.rediger")[0]!);
    expect(tekstfelt().value).toBe("Forskaling");
    expect(tekstfelt().required).toBe(false);
  });
});

describe("Dagskort — vare krever timerad i siden (Kenneth 2026-12-06 «nei»)", () => {
  const VARE_UTEN = [{ ...(dag7Data("dagskort")["vareforbruk.hentMineForDato"] as Rad[])[0], sheetTimerId: null, kortId: null }];

  it("eldre vare uten timerad merkes «Mangler timerad»", () => {
    rendre({ data: { "vareforbruk.hentMineForDato": VARE_UTEN } });
    expect(screen.getAllByTestId("vare-mangler-timerad").length).toBe(1);
  });

  it("negativkontroll: vare på timerad har intet merke", () => {
    rendre();
    expect(screen.queryByTestId("vare-mangler-timerad")).toBeNull();
  });

  it("«+ Vare» i dagskortet har ikke «Ingen timerad»", () => {
    rendre();
    fireEvent.click(knapper("timer.detalj.tilfoyVare")[0]!);
    const velger = screen.getByTestId("vare-timerad-velger") as HTMLSelectElement;
    expect(Array.from(velger.options).map((o) => o.value)).not.toContain("");
  });
});

describe("Dagskort — slett timerad med vare (Kenneth 2026-12-06 «ja/nei -> flytt varen først»)", () => {
  const slettKnapper = () => screen.getAllByTitle("handling.slett");
  const slettDialog = () => screen.queryByRole("dialog", { name: "timer.fjernTimerRad.tittel" });
  const fjernKall = () => h.kall.filter((k) => k.sti === "timer.dagsseddel.fjernTimerRad").map((k) => k.input);
  /** Klikk søppelkassene til spørsmålet lister varen (raden r2 bærer varen i dag #7). */
  function aapneMedVare() {
    for (const k of slettKnapper()) {
      fireEvent.click(k);
      if (screen.queryByTestId("slett-rad-varer")) return;
      // Andre søppelkasser (maskin, vare, reise) åpner sitt eget spørsmål — lukk det.
      for (const d of screen.queryAllByRole("dialog")) {
        const avbryt = within(d).queryAllByRole("button", { name: /^(handling\.avbryt|nei)$/ })[0];
        if (avbryt) fireEvent.click(avbryt);
      }
    }
    throw new Error("ingen rad med vare");
  }

  it("🔴 spørsmålet lister varen; «Ja, slett» sletter raden med varen", () => {
    rendre();
    aapneMedVare();
    const d = slettDialog()!;
    expect(within(d).getByTestId("slett-rad-varer").textContent).toContain("timer.fjernTimerRad.varer");
    fireEvent.click(within(d).getByRole("button", { name: "timer.fjernTimerRad.jaSlett" }));
    expect(fjernKall()).toEqual([expect.objectContaining({ id: "r2", slettVarer: true })]);
  });

  it("🔴 «Nei»: ingenting skjer", () => {
    rendre();
    aapneMedVare();
    fireEvent.click(within(slettDialog()!).getByRole("button", { name: "nei" }));
    expect(slettDialog()).toBeNull();
    expect(fjernKall()).toEqual([]);
  });

  it("🔴 «Flytt varen først»: spørsmålet lukkes og vare-vinduet åpnes", () => {
    rendre();
    aapneMedVare();
    fireEvent.click(within(slettDialog()!).getByRole("button", { name: "timer.fjernTimerRad.flyttVare" }));
    expect(slettDialog()).toBeNull();
    expect(screen.getByRole("dialog", { name: "vareforbruk.modal.rediger" })).toBeTruthy();
    expect(fjernKall()).toEqual([]);
  });

  it("negativkontroll: rad uten vare — vanlig spørsmål, ingen `slettVarer`", () => {
    rendre({ data: { "vareforbruk.hentMineForDato": [] } });
    fireEvent.click(slettKnapper()[0]!);
    expect(screen.queryByTestId("slett-rad-varer")).toBeNull();
    fireEvent.click(within(slettDialog()!).getByRole("button", { name: /timer\.fjernTimerRad\.bekreft/ }));
    expect(fjernKall()).toHaveLength(1);
    expect(fjernKall()[0]).not.toHaveProperty("slettVarer");
  });
});

// @vitest-environment jsdom
/**
 * Vedtak-timer-web.md § Dagskort-modus punkt 10, V4 «Ingen» (Kenneth 2026-11-29: «direkte valg,
 * som for reise»): typen «Ingen» føres uten prosjekt i dagskortets tilleggsvindu, og prosjektet
 * velges direkte — et «Ingen»-tillegg kan få et prosjekt, og et tillegg med prosjekt kan settes uten.
 * «Prosjekt»-typen og prosjektkort-modus er uendret. Dag #7 (`testdata-dag7.ts`): t1 på p1.
 */
import type { ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DAG7_SEDEL, dag7Data } from "./testdata-dag7";

const h = vi.hoisted(() => ({
  data: {} as Record<string, unknown>,
  kall: [] as Array<{ sti: string; input: unknown }>,
  opts: {} as Record<string, { onError?: (e: { message: string }) => void } | undefined>,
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
  Modal: ({ open, title, children }: { open: boolean; title: string; children: ReactNode }) =>
    open ? (
      <div role="dialog" aria-label={title}>
        {children}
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
          return (o?: { onError?: (e: { message: string }) => void }) => (h.opts[key] = o, {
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

function rendre(over: { krav?: string; modus?: string; tillegg?: Rad[]; medProsjektType?: boolean } = {}) {
  cleanup();
  h.kall = [];
  const data = dag7Data(over.modus ?? "dagskort");
  h.data = {
    ...data,
    "timer.dagsseddel.hentMedId": { ...DAG7_SEDEL, ...(over.tillegg ? { tillegg: over.tillegg } : {}) },
    "timer.tillegg.list": [
      { id: "ti1", navn: "Smusstillegg", aktiv: true, enhet: "stk", type: "avhuking", prosjektkrav: over.krav ?? "ingen" },
      ...(over.medProsjektType
        ? [{ id: "ti2", navn: "Diett", aktiv: true, enhet: "stk", type: "avhuking", prosjektkrav: "prosjekt" }]
        : []),
    ],
    "bygning.hentForFirma": [{ id: "b1", name: "Hus A", projectId: "p1" }],
  };
  return render(<Side />);
}

const dialog = () => screen.getByRole("dialog");
const lagre = () => within(dialog()).getByRole("button", { name: "handling.lagre" }) as HTMLButtonElement;
const prosjekt = () => within(dialog()).queryByTestId("tillegg-prosjekt") as HTMLSelectElement | null;
const kall = (sti: string) => h.kall.find((k) => k.sti === `timer.dagsseddel.${sti}`)?.input as Rad | undefined;

function nyttTillegg() {
  fireEvent.click(screen.queryAllByRole("button", { name: /timer.detalj.leggTil/ })[0]!);
  fireEvent.click(within(dialog()).getByText("Smusstillegg"));
}
function redigerTillegg() {
  const li = screen.getByText("Smusstillegg").closest("li")!;
  fireEvent.click(within(li as HTMLElement).getByTitle("handling.rediger"));
}

const UTEN = { ...DAG7_SEDEL.tillegg[0]!, projectId: null, utenProsjekt: true, byggeplassId: null };

afterEach(cleanup);

describe("VAKTTEST 2026-11-29 (Kenneth: «direkte valg, som for reise») — typen «Ingen» i dagskortets vindu", () => {
  // Omskrevet med hjemmel 2026-12-06 (Kenneth: «kurs er også en timerad» · «ja»: «Hvert tillegg står
  // på en timerad»): uten timerad uten prosjekt på dagen sier vinduet hva som mangler, og Lagre sperres.
  it("nytt tillegg: står uten prosjekt, uten byggeplass; uten kurs/reise uten prosjekt sperres Lagre (2026-12-06)", () => {
    rendre();
    nyttTillegg();
    expect(prosjekt()!.value).toBe("");
    expect(within(dialog()).getByTestId("tillegg-uten-prosjekt").textContent).toBe("timer.tillegg.utenProsjektTekst");
    expect(within(dialog()).getByTestId("timerad-pakrevd-ingen").textContent).toBe("timer.tillegg.timeradPaakrevdUtenProsjekt");
    expect(lagre().disabled).toBe(true);
    fireEvent.click(lagre());
    expect(kall("tilfoyTilleggRad")).toBeUndefined();
  });

  it("nytt tillegg: velges et prosjekt, kommer byggeplass og timerad tilbake og prosjektet sendes", () => {
    rendre();
    nyttTillegg();
    fireEvent.change(prosjekt()!, { target: { value: "p1" } });
    expect(within(dialog()).queryByTestId("tillegg-uten-prosjekt")).toBeNull();
    expect(within(dialog()).getByTestId("timerad-velger")).toBeTruthy();
    fireEvent.click(lagre());
    expect(kall("tilfoyTilleggRad")).toMatchObject({ projectId: "p1", tilleggId: "ti1", fraDagskort: true });
    expect(kall("tilfoyTilleggRad")).not.toHaveProperty("utenProsjekt");
  });

  // Omskrevet med hjemmel 2026-12-06: uten prosjekt velges kursreisen (KØ V5). 🟡 Kursraden venter
  // på svar (GATE O3 punkt 2): dataene skiller ikke kurs fra ferie og sykdom.
  it("redigering: et tillegg med prosjekt settes uten prosjekt, på kursreisen (2026-12-06)", () => {
    rendreMedReise();
    redigerTillegg();
    expect(prosjekt()!.value).toBe("p1");
    fireEvent.change(prosjekt()!, { target: { value: "" } });
    fireEvent.change(velger()!, { target: { value: "ru1" } });
    fireEvent.click(lagre());
    expect(kall("oppdaterTilleggRad")).toMatchObject({ id: "t1", projectId: null, fraDagskort: true, sheetTimerId: "ru1" });
  });

  // Kenneth 2026-12-06: et tillegg som får prosjekt, føres mot en timerad i prosjektet.
  it("redigering: et tillegg uten prosjekt får et prosjekt og en timerad (2026-12-06)", () => {
    rendre({ tillegg: [UTEN] });
    redigerTillegg();
    expect(prosjekt()!.value).toBe("");
    fireEvent.change(prosjekt()!, { target: { value: "p1" } });
    expect(lagre().disabled).toBe(true);
    const v = within(dialog()).getByTestId("timerad-velger") as HTMLSelectElement;
    fireEvent.change(v, { target: { value: v.options[1]!.value } });
    fireEvent.click(lagre());
    expect(kall("oppdaterTilleggRad")).toMatchObject({ id: "t1", projectId: "p1", fraDagskort: true, sheetTimerId: v.options[1]!.value });
  });

  it("redigering uten prosjektbytte sender ikke prosjektet", () => {
    rendre({ tillegg: [UTEN] });
    redigerTillegg();
    fireEvent.click(lagre());
    expect(kall("oppdaterTilleggRad")).toMatchObject({ id: "t1" });
    expect(kall("oppdaterTilleggRad")).not.toHaveProperty("projectId");
  });

  it("dagskortet viser gruppen som «Uten prosjekt», aldri «Fravær»", () => {
    rendre({ tillegg: [UTEN] });
    expect(screen.queryAllByText("timer.detalj.utenProsjekt").length).toBeGreaterThan(0);
    expect(screen.queryAllByText("timer.detalj.fravaerUtenProsjekt")).toHaveLength(0);
  });
});

describe("W4 (Kontrollør 2026-11-29) — typebytte mens tillegget står uten prosjekt", () => {
  it("«Ingen» satt uten prosjekt, typen byttes til «Prosjekt»: nedtrekket står, Lagre sperret til et prosjekt er valgt", () => {
    rendre({ medProsjektType: true });
    redigerTillegg();
    fireEvent.change(prosjekt()!, { target: { value: "" } });
    fireEvent.change(within(dialog()).getByDisplayValue("Smusstillegg"), { target: { value: "ti2" } });
    expect(prosjekt()).not.toBeNull();
    expect(prosjekt()!.value).toBe("");
    const uten = Array.from(prosjekt()!.options).find((o) => o.value === "")!;
    expect(uten.disabled).toBe(true);
    expect(within(dialog()).getByTestId("tillegg-uten-prosjekt").textContent).toBe(
      "timer.tillegg.tilleggUtenProsjektKreverIngen",
    );
    expect(lagre().disabled).toBe(true);
    fireEvent.change(prosjekt()!, { target: { value: "p1" } });
    expect(lagre().disabled).toBe(false);
    fireEvent.click(lagre());
    expect(kall("oppdaterTilleggRad")).toMatchObject({ id: "t1", tilleggId: "ti2" });
    expect(kall("oppdaterTilleggRad")).not.toHaveProperty("utenProsjekt");
  });
});

describe("VAKTTEST 2026-11-29 — negativkontroll: «Prosjekt»-typen og prosjektkort-modus er uendret", () => {
  it("prosjektkort-modus, nytt «Ingen»-tillegg fra en jobb: ingen prosjektvelger, sendes med kortets prosjekt og uten utenProsjekt", () => {
    rendre({ modus: "prosjektkort" });
    const kort = screen.getAllByRole("button").find((b) => b.textContent?.includes("TILL-001"));
    fireEvent.click(kort!);
    fireEvent.click(screen.getByRole("button", { name: "timer.kortMal.nyttTillegg" }));
    fireEvent.click(within(dialog()).getByText("Smusstillegg"));
    expect(prosjekt()).toBeNull();
    expect(within(dialog()).queryByTestId("tillegg-uten-prosjekt")).toBeNull();
    fireEvent.click(lagre());
    expect(kall("tilfoyTilleggRad")).toMatchObject({ projectId: "p1", tilleggId: "ti1", kortId: "k2" });
    expect(kall("tilfoyTilleggRad")).not.toHaveProperty("utenProsjekt");
    expect(kall("tilfoyTilleggRad")).not.toHaveProperty("fraDagskort");
  });

  it("«Prosjekt»: ingen prosjektvelger, sendes med gruppens prosjekt", () => {
    rendre({ krav: "prosjekt" });
    nyttTillegg();
    expect(prosjekt()).toBeNull();
    fireEvent.click(lagre());
    expect(kall("tilfoyTilleggRad")).toMatchObject({ projectId: "p1" });
  });

  it("«Prosjekt»-tillegg som alt står uten prosjekt: Lagre sperres til et prosjekt er valgt", () => {
    rendre({ krav: "prosjekt", tillegg: [UTEN] });
    redigerTillegg();
    expect(lagre().disabled).toBe(false); // står som lagret — ingen endring av prosjektet
    expect(Array.from(prosjekt()!.options).map((o) => o.value)).toContain("");
    fireEvent.change(prosjekt()!, { target: { value: "p1" } });
    // Kenneth 2026-12-06: med prosjekt kreves også en timerad.
    const v = within(dialog()).getByTestId("timerad-velger") as HTMLSelectElement;
    fireEvent.change(v, { target: { value: v.options[1]!.value } });
    fireEvent.click(lagre());
    expect(kall("oppdaterTilleggRad")).toMatchObject({ projectId: "p1" });
  });

  it("prosjektkort-modus: ingen prosjektvelger for «Ingen»-typen", () => {
    rendre({ modus: "prosjektkort" });
    const kort = screen.getAllByRole("button").find((b) => b.textContent?.includes("07:00"));
    fireEvent.click(kort!);
    redigerTillegg();
    expect(prosjekt()).toBeNull();
    fireEvent.click(lagre());
    expect(kall("oppdaterTilleggRad")).not.toHaveProperty("projectId");
    expect(kall("oppdaterTilleggRad")).not.toHaveProperty("fraDagskort");
  });
});

describe("RETUR 6 punkt 5/6 (runde 16 steg 13)", () => {
  it("punkt 5: den røde meldingen forsvinner når prosjektet rettes i Rediger tillegg", () => {
    rendre({ krav: "prosjekt", tillegg: [UTEN] });
    redigerTillegg();
    fireEvent.click(lagre());
    act(() => h.opts["timer.dagsseddel.oppdaterTilleggRad"]!.onError!({ message: "Krever prosjekt" }));
    expect(within(dialog()).getByText("Krever prosjekt").className).toContain("text-red-600");
    fireEvent.change(prosjekt()!, { target: { value: "p1" } });
    expect(within(dialog()).queryByText("Krever prosjekt")).toBeNull();
  });
  it("punkt 6: «Uten prosjekt»-gruppen med bare tillegg får ikke «Ingen timer-rader»", () => {
    rendre({ tillegg: [UTEN] });
    expect(screen.queryAllByText("timer.detalj.utenProsjekt").length).toBeGreaterThan(0);
    expect(screen.queryAllByText("timer.detalj.ingenTimer")).toHaveLength(0);
  });
});

// KØ V5: sedelen har en reise uten prosjekt (ru1) og et fravær (fr1) i gruppen «Uten prosjekt».
const RU = {
  ...DAG7_SEDEL.timer[0]!, id: "ru1", projectId: null, utenProsjekt: true, erReise: true, reiseKilde: "manuell",
  fraTid: "06:00", tilTid: "06:30", timer: "0.5", pauseMin: 0, kortId: null, beskrivelse: "Kurs",
};
const FR = {
  ...DAG7_SEDEL.timer[0]!, id: "fr1", projectId: null, utenProsjekt: true, erReise: false,
  fraTid: null, tilTid: null, timer: "2", pauseMin: 0, kortId: null, beskrivelse: null,
};
function rendreMedReise(tillegg?: Rad[]) {
  rendre(tillegg ? { tillegg } : {});
  cleanup();
  h.data = {
    ...h.data,
    "timer.dagsseddel.hentMedId": {
      ...(h.data["timer.dagsseddel.hentMedId"] as Rad),
      timer: [...DAG7_SEDEL.timer, RU, FR],
    },
  };
  return render(<Side />);
}
const velger = () => within(dialog()).queryByTestId("timerad-velger") as HTMLSelectElement | null;
const valg = () => Array.from(velger()!.querySelectorAll("option")).map((o) => o.value);

describe("VAKTTEST 2026-11-30 (Kenneth: «b») — KØ V5: «Valgfritt»-tillegg uten prosjekt kobles til reisen", () => {
  // Omskrevet med hjemmel 2026-12-06 (Kenneth: «kost -> ingen timerad -> skal ikke være lov» · «ja»):
  // velgeren viser kursreisen; «Ingen timerad» finnes ikke lenger, kursreisen er forvalgt. Fraværet
  // (fr1) vises ikke — 🟡 kursraden venter på svar (GATE O3 punkt 2).
  it("nytt tillegg uten prosjekt: velgeren viser kursreisen, ikke fraværet, og den er forvalgt (2026-12-06)", () => {
    rendreMedReise();
    nyttTillegg();
    expect(prosjekt()!.value).toBe("");
    expect(valg()).toEqual(["", "ru1"]);
    expect(velger()!.options[0]!.textContent).toBe("timer.vare.velgTimerad");
    expect(velger()!.value).toBe("ru1");
    fireEvent.click(lagre());
    expect(kall("tilfoyTilleggRad")).toMatchObject({ projectId: null, utenProsjekt: true, sheetTimerId: velger()!.value });
  });

  it("VAKTTEST 2026-12-06: kost uten rad — «Velg timerad» sperrer Lagre", () => {
    rendreMedReise();
    nyttTillegg();
    fireEvent.change(velger()!, { target: { value: "" } });
    expect(lagre().disabled).toBe(true);
    fireEvent.click(lagre());
    expect(kall("tilfoyTilleggRad")).toBeUndefined();
  });

  it("valgt reise sendes som timerad", () => {
    rendreMedReise();
    nyttTillegg();
    fireEvent.change(velger()!, { target: { value: "ru1" } });
    fireEvent.click(lagre());
    expect(kall("tilfoyTilleggRad")).toMatchObject({ projectId: null, utenProsjekt: true, sheetTimerId: "ru1" });
  });

  it("redigering: tillegget koblet til reisen viser koblingen og sender den", () => {
    rendreMedReise([{ ...UTEN, sheetTimerId: "ru1" }]);
    redigerTillegg();
    expect(velger()!.value).toBe("ru1");
    fireEvent.click(lagre());
    expect(kall("oppdaterTilleggRad")).toMatchObject({ sheetTimerId: "ru1" });
    expect(kall("oppdaterTilleggRad")).not.toHaveProperty("projectId");
  });
});

describe("VAKTTEST 2026-12-06 (Kenneth: «På en kursdag står kost og losji på kursraden eller på kursreisen, begge uten prosjekt») — «Legg til» på «Uten prosjekt»", () => {
  // Gruppen «Uten prosjekt» åpner velgeren med prosjekt null. Før: tom tilleggsliste (RETUR 4 R9),
  // bare utlegg — kost og losji kunne ikke føres på kursreisen. Nå: tillegg med prosjektkrav «ingen».
  const leggTilUten = () => {
    const knapper = screen.queryAllByRole("button", { name: /timer.detalj.leggTil/ });
    fireEvent.click(knapper[knapper.length - 1]!);
  };
  function rendreMedReiseOgTyper() {
    rendre({ medProsjektType: true });
    cleanup();
    h.data = {
      ...h.data,
      "timer.dagsseddel.hentMedId": { ...(h.data["timer.dagsseddel.hentMedId"] as Rad), timer: [...DAG7_SEDEL.timer, RU, FR] },
    };
    return render(<Side />);
  }

  it("menyen viser «Ingen»-tillegget, ikke «Prosjekt»-typen, og det lagres på kursreisen uten prosjekt", () => {
    rendreMedReiseOgTyper();
    leggTilUten();
    expect(within(dialog()).queryByText("Smusstillegg")).not.toBeNull();
    expect(within(dialog()).queryByText("Diett")).toBeNull();
    fireEvent.click(within(dialog()).getByText("Smusstillegg"));
    expect(prosjekt()!.value).toBe("");
    expect(velger()!.value).toBe("ru1");
    fireEvent.click(lagre());
    expect(kall("tilfoyTilleggRad")).toMatchObject({ projectId: null, utenProsjekt: true, sheetTimerId: "ru1" });
  });

  it("negativkontroll: «Legg til» på prosjektgruppen viser fortsatt begge typene", () => {
    rendreMedReiseOgTyper();
    fireEvent.click(screen.queryAllByRole("button", { name: /timer.detalj.leggTil/ })[0]!);
    expect(within(dialog()).queryByText("Smusstillegg")).not.toBeNull();
    expect(within(dialog()).queryByText("Diett")).not.toBeNull();
  });
});

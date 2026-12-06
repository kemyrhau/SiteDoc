// @vitest-environment jsdom
/**
 * Runde 6 timer (Kenneth 2026-11-27: «Varer, utlegg, tillegg som registreres og maskintimer, disse
 * må knyttes til menneskets timer · reisetid og knyttes til prosjekt»; «disse endringene gjelder
 * dagskort. Ikke rør prosjektkort registreringen»). Dagskortets tillegg- og utleggsvindu får
 * «Timerad»: prosjektets arbeid og reise, forvalgt når det er én, radens egen ved redigering.
 * Uten timerader (prosjektkort / fra en jobb) ingen velger og payload som før.
 * Runde 11 (Kenneth 2026-11-28: «diett og tillegg trenger i utgangspunktet ikke en timerad»,
 * «Ja, valgfri»): «Ingen timerad» øverst og forvalgt for ny rad, Lagre er aldri sperret av
 * velgeren, «Legg til» står også i et prosjekt uten timer, og uten timerad velges underprosjekt.
 * Kenneth 2026-12-06 («Et tillegg som hører til et prosjekt, kan ikke stå uten jobb», «Forsvinner:
 * tillegg under «Ingen timerad»») opphever runde 11 for TILLEGG med prosjekt i dagskortet: siste
 * timerad forvalgt, den tomme linja heter «Velg timerad», og Lagre er sperret uten timerad. Utlegg
 * er uendret (valgfri). Testene under som gjaldt tillegg, er skrevet om til det vedtaket.
 * Dag #7 (`testdata-dag7.ts`): r1 og r2 på p1, r2 i underprosjekt e1.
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
          return (i: unknown, opt?: { enabled?: boolean }) => ({
            // Serveren avviser `projectId: ""` (Zod uuid) — da kommer ingen data (RETUR 6 punkt 1).
            data:
              opt?.enabled === false || (i as { projectId?: unknown } | undefined)?.projectId === ""
                ? undefined
                : h.data[key],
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
const dialog = () => screen.getByRole("dialog");
const lagre = () => within(dialog()).getByRole("button", { name: "handling.lagre" }) as HTMLButtonElement;
const velger = () => within(dialog()).getByTestId("timerad-velger") as HTMLSelectElement;
const ecoVelger = () =>
  within(dialog()).getByRole("option", { name: "TILL-001 — Tillegg 1" }).closest("select") as HTMLSelectElement;

function nyttTillegg() {
  fireEvent.click(knapper("timer.detalj.leggTil")[0]!);
  fireEvent.click(within(dialog()).getByText("Smusstillegg"));
}
function nyttUtlegg() {
  fireEvent.click(knapper("timer.detalj.leggTil")[0]!);
  fireEvent.click(within(dialog()).getByText("Parkering"));
}
function redigerTillegg() {
  const li = screen.getByText("Smusstillegg").closest("li")!;
  fireEvent.click(within(li as HTMLElement).getByTitle("handling.rediger"));
}

afterEach(cleanup);

describe("VAKTTEST 2026-11-28 (Kenneth: Godkjent steg 4–6 i testpanelet, runde 6+7) — Runde 6 — tillegg og utlegg på timerad i dagskortet", () => {
  it("nytt tillegg (2026-12-06): velgeren viser «Velg timerad» og prosjektets timerader, siste forvalgt, Lagre sperret uten timerad, valget sendes", () => {
    rendre();
    nyttTillegg();
    const v = velger();
    expect(Array.from(v.options).map((o) => o.value)).toEqual(["", "r1", "r2"]);
    expect(v.options[0]!.textContent).toBe("timer.vare.velgTimerad");
    expect(v.value).not.toBe("");
    expect(lagre().disabled).toBe(false);
    fireEvent.change(v, { target: { value: "" } });
    expect(lagre().disabled).toBe(true);
    fireEvent.change(v, { target: { value: "r2" } });
    expect(lagre().disabled).toBe(false);
    fireEvent.click(lagre());
    const kall = h.kall.find((k) => k.sti === "timer.dagsseddel.tilfoyTilleggRad");
    expect(kall?.input).toMatchObject({ projectId: "p1", tilleggId: "ti1", sheetTimerId: "r2" });
  });

  it("nytt utlegg: samme velger, valget sendes", () => {
    rendre();
    nyttUtlegg();
    fireEvent.change(velger(), { target: { value: "r1" } });
    fireEvent.click(lagre());
    const kall = h.kall.find((k) => k.sti === "timer.dagsseddel.tilfoyUtleggRad");
    expect(kall?.input).toMatchObject({ projectId: "p1", expenseCategoryId: "c1", sheetTimerId: "r1" });
  });

  it("redigering: radens egen timerad er valgt og sendes med", () => {
    rendre({ sedel: { tillegg: [{ ...DAG7_SEDEL.tillegg[0]!, sheetTimerId: "r1" }] } });
    redigerTillegg();
    expect(velger().value).toBe("r1");
    fireEvent.click(lagre());
    const kall = h.kall.find((k) => k.sti === "timer.dagsseddel.oppdaterTilleggRad");
    expect(kall?.input).toMatchObject({ id: "t1", sheetTimerId: "r1" });
  });

  it("én timerad i prosjektet (2026-12-06): timeraden forvalgt; reise vises som reise; erstattet rad er ikke med", () => {
    const [r1, r2] = DAG7_SEDEL.timer;
    rendre({
      sedel: {
        timer: [
          { ...r1!, erReise: true, fraTid: "06:20", tilTid: "07:00", timer: "0.67" },
          { ...r2!, attestertStatus: "erstattet" },
        ],
        maskiner: [],
      },
    });
    nyttTillegg();
    const v = velger();
    expect(Array.from(v.options).map((o) => o.value)).toEqual(["", "r1"]);
    expect(v.value).toBe("r1");
    expect(v.options[1]!.textContent).toContain("timer.timeradValg.reise");
    expect(lagre().disabled).toBe(false);
  });

  it("prosjekt uten timerad (2026-12-06): «Legg til» står, vinduet sier «Registrer timer på prosjektet først», Lagre sperret", () => {
    rendre({ sedel: { timer: [], maskiner: [] }, data: { "vareforbruk.hentMineForDato": [] } });
    expect(screen.getByText("Smusstillegg")).toBeTruthy();
    expect(knapper("timer.detalj.leggTil").length).toBeGreaterThan(0);
    nyttTillegg();
    expect(within(dialog()).queryByTestId("timerad-velger")).toBeNull();
    expect(within(dialog()).getByTestId("timerad-pakrevd-ingen")).toBeTruthy();
    expect(lagre().disabled).toBe(true);
    fireEvent.click(lagre());
    expect(h.kall.find((k) => k.sti === "timer.dagsseddel.tilfoyTilleggRad")).toBeUndefined();
  });
});

describe("VAKTTEST 2026-11-28 (Kenneth: Godkjent steg 4–6 i testpanelet, runde 6+7) — Retur 1 runde 6 — tillegg og utlegg arver timeradens underprosjekt", () => {
  const ecoTekst = () => within(dialog()).getByTestId("timerad-underprosjekt").textContent;

  it("valgt timerad: ingen nedtrekk for underprosjekt; lesetekst følger timeraden; underprosjekt sendes ikke", () => {
    rendre();
    nyttTillegg();
    fireEvent.change(velger(), { target: { value: "r1" } });
    expect(within(dialog()).queryByRole("option", { name: "TILL-001 — Tillegg 1" })).toBeNull();
    expect(ecoTekst()).toBe("timer.felt.underprosjekt: —");
    fireEvent.change(velger(), { target: { value: "r2" } });
    expect(ecoTekst()).toBe("timer.felt.underprosjekt: TILL-001 — Tillegg 1");
    fireEvent.change(velger(), { target: { value: "r1" } });
    expect(ecoTekst()).toBe("timer.felt.underprosjekt: —");
    fireEvent.click(lagre());
    const kall = h.kall.find((k) => k.sti === "timer.dagsseddel.tilfoyTilleggRad");
    expect(kall?.input).toMatchObject({ sheetTimerId: "r1" });
    expect(kall?.input).not.toHaveProperty("externalCostObjectId");
  });

  it("utlegg: samme lesetekst, underprosjekt sendes ikke", () => {
    rendre();
    nyttUtlegg();
    fireEvent.change(velger(), { target: { value: "r2" } });
    expect(ecoTekst()).toBe("timer.felt.underprosjekt: TILL-001 — Tillegg 1");
    fireEvent.click(lagre());
    const kall = h.kall.find((k) => k.sti === "timer.dagsseddel.tilfoyUtleggRad");
    expect(kall?.input).not.toHaveProperty("externalCostObjectId");
  });

  it("eldre tillegg i prosjekt uten timerad: ingen velger, Lagre tillatt, ingen kobling sendes", () => {
    rendre({ sedel: { timer: [], maskiner: [] }, data: { "vareforbruk.hentMineForDato": [] } });
    redigerTillegg();
    expect(within(dialog()).queryByTestId("timerad-velger")).toBeNull();
    expect(within(dialog()).queryByTestId("timerad-underprosjekt")).toBeNull();
    expect(lagre().disabled).toBe(false);
    fireEvent.click(lagre());
    const kall = h.kall.find((k) => k.sti === "timer.dagsseddel.oppdaterTilleggRad");
    expect(kall?.input).toMatchObject({ id: "t1" });
    expect(kall?.input).not.toHaveProperty("sheetTimerId");
  });
});

describe("VAKTTEST 2026-11-28 (Kenneth: Godkjent steg 1, 2, 4, 5 og 7 i testpanelet, runde 11) — Runde 11 — timerad valgfri for tillegg og utlegg (Kenneth 2026-11-28: «Ja, valgfri»)", () => {
  it("nytt tillegg uten timerad (2026-12-06): Lagre sperret, ingenting sendes", () => {
    rendre();
    nyttTillegg();
    fireEvent.change(velger(), { target: { value: "" } });
    expect(within(dialog()).queryByTestId("timerad-underprosjekt")).toBeNull();
    fireEvent.change(ecoVelger(), { target: { value: "e1" } });
    expect(within(dialog()).getByTestId("timerad-pakrevd")).toBeTruthy();
    expect(lagre().disabled).toBe(true);
    fireEvent.click(lagre());
    expect(h.kall.find((k) => k.sti === "timer.dagsseddel.tilfoyTilleggRad")).toBeUndefined();
  });

  it("nytt utlegg med «Ingen timerad»: lagres uten kobling", () => {
    rendre();
    nyttUtlegg();
    fireEvent.click(lagre());
    const kall = h.kall.find((k) => k.sti === "timer.dagsseddel.tilfoyUtleggRad");
    expect(kall?.input).toMatchObject({ projectId: "p1", expenseCategoryId: "c1", sheetTimerId: null });
  });

  it("redigering (2026-12-06): et koblet tillegg kan ikke kobles fra — underprosjektet står som timeradens, Lagre sperret", () => {
    rendre({ sedel: { tillegg: [{ ...DAG7_SEDEL.tillegg[0]!, sheetTimerId: "r2", externalCostObjectId: "e1" }] } });
    redigerTillegg();
    expect(velger().value).toBe("r2");
    fireEvent.change(velger(), { target: { value: "" } });
    expect(ecoVelger().value).toBe("e1");
    expect(lagre().disabled).toBe(true);
    fireEvent.click(lagre());
    expect(h.kall.find((k) => k.sti === "timer.dagsseddel.oppdaterTilleggRad")).toBeUndefined();
  });

  it("ny rad: fra en timerad tilbake til tom forvelger timeradens underprosjekt; Lagre sperret (2026-12-06)", () => {
    rendre();
    nyttTillegg();
    fireEvent.change(velger(), { target: { value: "r2" } });
    fireEvent.change(velger(), { target: { value: "" } });
    expect(ecoVelger().value).toBe("e1");
    expect(lagre().disabled).toBe(true);
  });
});

// RETUR 4 R9 (Kenneth 2026-11-29: «Ja, alle tre»): utlegg på en reise uten prosjekt. Vinduet har
// ingen byggeplass/underprosjekt, reisen er påkrevd, og tillegg tilbys ikke (føres alltid på prosjekt).
const UTEN_REISE: Rad = {
  ...DAG7_SEDEL.timer[0]!, id: "ru", projectId: null, utenProsjekt: true, erReise: true, reiseKilde: "manuell",
  reiseRetning: "retur", kortId: null, byggeplassId: null, externalCostObjectId: null, pauseMin: 0,
  beskrivelse: null, fraTid: "16:00", tilTid: "17:00", timer: "1",
} as Rad;
const FRAVAER: Rad = { ...UTEN_REISE, id: "rf", erReise: false, reiseKilde: null, reiseRetning: null } as Rad;
const utenProsjektSedel = (timer: Rad[]) => ({ sedel: { timer, maskiner: [], tillegg: [], utlegg: [], varer: [] } });

describe("R9 — utlegg på reise uten prosjekt", () => {
  it("🔴 utlegget lagres uten prosjekt på reisen, uten byggeplass og underprosjekt", () => {
    rendre(utenProsjektSedel([UTEN_REISE]));
    fireEvent.click(knapper("timer.detalj.leggTil")[0]!);
    expect(within(dialog()).queryByText("Smusstillegg")).toBeNull();
    fireEvent.click(within(dialog()).getByText("Parkering"));
    expect(velger().value).toBe("ru");
    expect(within(dialog()).queryByTestId("timerad-underprosjekt")).toBeNull();
    fireEvent.click(lagre());
    const kall = h.kall.find((k) => k.sti === "timer.dagsseddel.tilfoyUtleggRad");
    expect(kall?.input).toMatchObject({ projectId: null, expenseCategoryId: "c1", sheetTimerId: "ru" });
    const input = kall?.input as Record<string, unknown>;
    expect(input.byggeplassId ?? null).toBeNull();
    expect(input.externalCostObjectId ?? null).toBeNull();
  });

  it("negativkontroll: gruppen uten prosjekt med bare fravær har ingen «Legg til»", () => {
    rendre(utenProsjektSedel([FRAVAER]));
    expect(knapper("timer.detalj.leggTil")).toHaveLength(0);
  });
});

describe("RETUR 6 punkt 1 — utleggets navn uten prosjekt", () => {
  const utlegg = {
    id: "uu", projectId: null, expenseCategoryId: "c1", belop: "50", kommentar: null, ordningVedFoering: "utlegg",
    attestertStatus: "pending", byggeplassId: null, externalCostObjectId: null, kortId: null, sheetTimerId: "ru",
    createdAt: "2026-11-20T09:00:00.000Z",
  };
  it("🔴 utlegget på reisen uten prosjekt heter «Parkering», aldri «—»", () => {
    rendre({ sedel: { timer: [UTEN_REISE], maskiner: [], tillegg: [], utlegg: [utlegg], varer: [] } });
    expect(screen.getAllByText(/Parkering/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/^— ·/)).toBeNull();
  });
});

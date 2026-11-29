// @vitest-environment jsdom
/**
 * Dagskort-modus punkt 4, RETUR 2 (orkestrator 2026-11-29, Kenneth: «anbefalingen på alle 3
 * spørsmålene»): «Uten prosjekt» kan velges når en lagret reise redigeres i dagskortet — samme valg
 * og samme sperrer som ny reise. R1: begge veier. R2: en reise uten prosjekt åpnes med «Uten prosjekt»
 * valgt, og Lagre uten endring sender ikke `projectId`. Prosjektkort-modus er urørt (vakt).
 */
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DAG7_SEDEL, dag7Data } from "./testdata-dag7";

const h = vi.hoisted(() => ({
  data: {} as Record<string, unknown>,
  kall: [] as { sti: string; input: unknown }[],
  // Serverens avvisning pr. kall (A7c); tomt = kallet lykkes.
  feil: {} as Record<string, string>,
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
          return (opt?: { onError?: (e: { message: string }) => void }) => ({
            mutate: (input: unknown) => {
              h.kall.push({ sti: key, input });
              if (h.feil[key]) opt?.onError?.({ message: h.feil[key]! });
            },
            mutateAsync: async (input: unknown) => {
              h.kall.push({ sti: key, input });
              // Som tRPC: avvisningen går til useMutation-ens onError og kastes.
              if (h.feil[key]) { opt?.onError?.({ message: h.feil[key]! }); throw new Error(h.feil[key]); }
              return {};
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

const BYGGEPLASSER = [
  { id: "b1", name: "Blokk A", projectId: "p1" },
  { id: "b2", name: "Narvik", projectId: "p1" },
  { id: "b9", name: "Bjerkvik hovedbygg", projectId: "p2" },
];
type Rad = Record<string, unknown>;
const ARBEID1: Rad = { ...DAG7_SEDEL.timer[0]!, byggeplassId: "b1", externalCostObjectId: "e1" } as Rad;
const REISE: Rad = {
  ...DAG7_SEDEL.timer[0]!,
  id: "rr",
  kortId: "k1",
  lonnsartId: "lr",
  externalCostObjectId: "e1",
  byggeplassId: "b1",
  pauseMin: 0,
  beskrivelse: null,
  erReise: true,
  reiseKilde: "manuell",
  reiseRetning: "retur",
  fraTid: "15:00",
  tilTid: "15:30",
  timer: "0.5",
} as Rad;

function rendre(timer: Rad[], modus: "prosjektkort" | "dagskort" = "prosjektkort") {
  cleanup();
  h.kall.length = 0;
  h.feil = {};
  h.data = {
    ...dag7Data(modus),
    "timer.dagsseddel.hentMedId": { ...DAG7_SEDEL, timer, maskiner: [], tillegg: [], utlegg: [] },
    "vareforbruk.hentMineForDato": [],
    "bygning.hentForFirma": BYGGEPLASSER,
    "prosjekt.hentForTimer": [
      { id: "p1", name: "Skole", internalProjectNumber: "2041" },
      { id: "p2", name: "Bjerkvik skole", internalProjectNumber: "1060" },
    ],
    "organisasjon.hentArbeidstidDefaults": { timerRegistreringsmodus: modus, reiseLonnsartId: "lr", reiseGrenser: [] },
    "timer.lonnsart.list": [
      { id: "l1", navn: "Timelønn", type: "ordinaer", aktiv: true, satsEnhet: "time" },
      { id: "lr", navn: "Reise", type: "ordinaer", aktiv: true, satsEnhet: "time" },
    ],
  };
  return render(<Side />);
}
function aapneForste() {
  const hode = screen.getAllByRole("button").filter((b) => b.hasAttribute("aria-expanded"))[0]!;
  if (hode.getAttribute("aria-expanded") !== "true") fireEvent.click(hode);
}
// O14 pkt 2 (R2): pennen på reisen åpner «Reise»-vinduet i redigering.
function pennenPaaReise() {
  const linje = document.querySelector('[data-reiselinje="rr"]') as HTMLElement;
  fireEvent.click(linje.querySelector('[title="handling.rediger"]')!);
  return screen.getByRole("dialog", { name: "timer.reiseKort.tittel" });
}
const prosjektFelt = (d: HTMLElement) =>
  Array.from(d.querySelectorAll("select")).find((s) => Array.from(s.options).some((o) => o.value === "p2")) as HTMLSelectElement;
const byggeplassFelt = (d: HTMLElement) =>
  Array.from(d.querySelectorAll("select")).find((s) => Array.from(s.options).some((o) => o.value === "b1" || o.value === "b9")) as HTMLSelectElement | undefined;
async function lagre(d: HTMLElement) {
  const form = d.querySelector("form");
  if (form) fireEvent.submit(form);
  else fireEvent.click(Array.from(d.querySelectorAll("button")).find((b) => b.textContent === "handling.lagre")!);
  await Promise.resolve();
  await Promise.resolve();
}
const oppdaterKall = () => h.kall.filter((k) => k.sti === "timer.dagsseddel.oppdaterTimerRad").map((k) => k.input as Record<string, unknown>);


const UTEN: Rad = { ...REISE, id: "ru", projectId: null, utenProsjekt: true, kortId: null, byggeplassId: null, externalCostObjectId: null, beskrivelse: "Kurs", fraTid: "16:00", tilTid: "17:00", timer: "1" } as Rad;
const pennPaa = (tid: string) =>
  Array.from(document.querySelectorAll('[title="handling.rediger"]')).find((b) =>
    (b.closest("li, tr, [data-reiselinje]")?.textContent ?? "").includes(tid),
  ) as HTMLElement;
function aapneAlle() {
  for (const b of screen.getAllByRole("button").filter((x) => x.getAttribute("aria-expanded") === "false")) fireEvent.click(b);
}
function timervindu(tid: string) {
  aapneAlle();
  fireEvent.click(pennPaa(tid));
  return screen.getByRole("dialog", { name: "timer.detalj.redigerTimerRad" });
}

const utenValg = (f: HTMLSelectElement) => Array.from(f.options).find((o) => o.textContent === "timer.detalj.utenProsjekt");
const P1REISE: Rad = { ...REISE, beskrivelse: "Kjøring" } as Rad;

describe("Dagskort-modus punkt 4, RETUR 2 — «Uten prosjekt» i Rediger", () => {
  afterEach(cleanup);

  // R2 (testfunn 2): målt på 71971da3..b1500373 — feltet viste første prosjekt («p1», i testen B12) som valgt.
  it("R2: en lagret reise uten prosjekt åpnes med «Uten prosjekt» valgt", () => {
    rendre([ARBEID1, UTEN], "dagskort");
    const f = prosjektFelt(timervindu("16:00–17:00"));
    expect(utenValg(f)).toBeDefined();
    expect(f.value).toBe("");
    expect(f.options[f.selectedIndex]!.textContent).toBe("timer.detalj.utenProsjekt");
  });

  it("R2: Lagre uten endring sender ikke projectId (reisen blir stående uten prosjekt)", async () => {
    rendre([ARBEID1, UTEN], "dagskort");
    await lagre(timervindu("16:00–17:00"));
    const k = oppdaterKall();
    expect(k).toHaveLength(1);
    expect(k[0]).toMatchObject({ id: "ru" });
    expect(k[0]).not.toHaveProperty("projectId");
  });

  it("R1: prosjekt → «Uten prosjekt» sender projectId null og tømmer byggeplass og underprosjekt", async () => {
    rendre([ARBEID1, P1REISE], "dagskort");
    const d = timervindu("15:00–15:30");
    const f = prosjektFelt(d);
    expect(f.options[0]!.textContent).toBe("timer.detalj.utenProsjekt");
    fireEvent.change(f, { target: { value: "" } });
    await lagre(d);
    expect(oppdaterKall().at(-1)).toMatchObject({ id: "rr", projectId: null, byggeplassId: null, externalCostObjectId: null });
  });

  it("R1: «Uten prosjekt» → prosjekt sender prosjektet og foreslått byggeplass", async () => {
    rendre([ARBEID1, UTEN], "dagskort");
    const d = timervindu("16:00–17:00");
    fireEvent.change(prosjektFelt(d), { target: { value: "p2" } });
    await lagre(d);
    expect(oppdaterKall().at(-1)).toMatchObject({ id: "ru", projectId: "p2", byggeplassId: "b9", externalCostObjectId: null });
  });

  it("R1 (midnatt, som reisevinduet): en reise delt ved midnatt kan ikke settes uten prosjekt — Lagre sperret med forklaring", async () => {
    const DELT: Rad = { ...P1REISE, fraTid: "22:00", tilTid: "24:00", timer: "2", reiseRegel: { midnatt: { delId: "d1", del: 1 } } } as Rad;
    rendre([ARBEID1, DELT], "dagskort");
    const d = timervindu("22:00–24:00");
    const lagreKnapp = () => Array.from(document.querySelectorAll("button")).find((b) => b.textContent === "handling.lagre") as HTMLButtonElement;
    expect(lagreKnapp().disabled).toBe(false);
    fireEvent.change(prosjektFelt(d), { target: { value: "" } });
    expect(lagreKnapp().disabled).toBe(true);
    expect(document.body.textContent).toContain("timer.reiseKort.sperre.utenProsjektMidnatt");
    await lagre(d);
    expect(oppdaterKall()).toHaveLength(0);
  });

  // RETUR 4 R11 (Kenneth 2026-11-29: «Ja, alle tre»): arbeidsraden kan bytte prosjekt i dagskortet,
  // så feltet er åpent — men «Uten prosjekt» er fortsatt bare for en reise.
  it("vakt: en arbeidsrad i dagskortet får ikke «Uten prosjekt» (RETUR 4 R11: feltet er åpent for andre prosjekter)", () => {
    rendre([ARBEID1, P1REISE], "dagskort");
    const f = prosjektFelt(timervindu("07:00–15:00"));
    expect(f.disabled).toBe(false);
    expect(utenValg(f)).toBeUndefined();
  });

  it("vakt (Kenneth: «Ikke rør prosjektkort registreringen»): pennen på en reise i prosjektkortet har ikke «Uten prosjekt»", () => {
    rendre([ARBEID1, REISE], "prosjektkort");
    const hode = screen.getAllByRole("button").filter((b) => b.hasAttribute("aria-expanded"))[0]!;
    if (hode.getAttribute("aria-expanded") !== "true") fireEvent.click(hode);
    const linje = document.querySelector('[data-reiselinje="rr"]') as HTMLElement;
    fireEvent.click(linje.querySelector('[title="handling.rediger"]')!);
    const d = screen.getByRole("dialog", { name: "timer.reiseKort.tittel" });
    expect(prosjektFelt(d).value).toBe("p1");
    expect(utenValg(prosjektFelt(d))).toBeUndefined();
  });
});

describe("RETUR 3 R6 (Kenneth 2026-11-29, steg 9: «ageentens forslag er rett») — byggeplass foreslås ved prosjektbytte", () => {
  afterEach(cleanup);

  // Målt på 254c57cb: p1 har to byggeplasser, så ingenting ble foreslått («B12 · Ingen byggeplass»).
  it("«Uten prosjekt» → prosjekt med flere byggeplasser: dagens rad før reisen gir byggeplassen", async () => {
    rendre([ARBEID1, UTEN], "dagskort");
    const d = timervindu("16:00–17:00");
    fireEvent.change(prosjektFelt(d), { target: { value: "p1" } });
    expect(byggeplassFelt(d)!.value).toBe("b1");
    await lagre(d);
    expect(oppdaterKall().at(-1)).toMatchObject({ id: "ru", projectId: "p1", byggeplassId: "b1" });
  });

  it("ingen rad før reisen: raden etter gir byggeplassen", async () => {
    const TIDLIG: Rad = { ...UTEN, fraTid: "06:00", tilTid: "07:00" } as Rad;
    const ARBEID_B2: Rad = { ...ARBEID1, byggeplassId: "b2" } as Rad;
    rendre([ARBEID_B2, TIDLIG], "dagskort");
    const d = timervindu("06:00–07:00");
    fireEvent.change(prosjektFelt(d), { target: { value: "p1" } });
    expect(byggeplassFelt(d)!.value).toBe("b2");
  });

  it("forrige byggeplass i prosjektet går foran dagens rad (prosjekt → «Uten prosjekt» → tilbake)", () => {
    const REISE_B2: Rad = { ...P1REISE, byggeplassId: "b2" } as Rad;
    rendre([ARBEID1, REISE_B2], "dagskort");
    const d = timervindu("15:00–15:30");
    fireEvent.change(prosjektFelt(d), { target: { value: "" } });
    fireEvent.change(prosjektFelt(d), { target: { value: "p1" } });
    expect(byggeplassFelt(d)!.value).toBe("b2");
  });

  it("byggeplassen arbeideren valgte i vinduet huskes når prosjektet byttes bort og tilbake", () => {
    rendre([ARBEID1, UTEN], "dagskort");
    const d = timervindu("16:00–17:00");
    fireEvent.change(prosjektFelt(d), { target: { value: "p1" } });
    fireEvent.change(byggeplassFelt(d)!, { target: { value: "b2" } });
    fireEvent.change(prosjektFelt(d), { target: { value: "p2" } });
    fireEvent.change(prosjektFelt(d), { target: { value: "p1" } });
    expect(byggeplassFelt(d)!.value).toBe("b2");
  });

  it("forslaget er et forvalg: arbeideren kan velge en annen byggeplass før lagring", async () => {
    rendre([ARBEID1, UTEN], "dagskort");
    const d = timervindu("16:00–17:00");
    fireEvent.change(prosjektFelt(d), { target: { value: "p1" } });
    fireEvent.change(byggeplassFelt(d)!, { target: { value: "b2" } });
    await lagre(d);
    expect(oppdaterKall().at(-1)).toMatchObject({ id: "ru", projectId: "p1", byggeplassId: "b2" });
  });
});

describe("RETUR 3 R7 (Kenneth 2026-11-29, steg 10) — avvisningen synes ved Lagre", () => {
  afterEach(cleanup);
  const MELDING = "Reisen har maskin eller vare koblet til seg («Kalk») og kan ikke flyttes til «Uten prosjekt».";

  // Målt på 254c57cb: meldingen sto sist i skjemaet (rullefeltet), under alle feltene.
  it("dagskort: serverens avvisning står i den faste bunnen ved Lagre, ikke nederst i rullefeltet", async () => {
    rendre([ARBEID1, P1REISE], "dagskort");
    h.feil = { "timer.dagsseddel.oppdaterTimerRad": MELDING };
    const d = timervindu("15:00–15:30");
    fireEvent.change(prosjektFelt(d), { target: { value: "" } });
    await lagre(d);
    const bunn = d.querySelector("[data-modal-bunn]") as HTMLElement;
    expect(bunn.querySelector('[role="alert"]')?.textContent).toBe(MELDING);
    expect(d.querySelector("form")!.textContent).not.toContain(MELDING);
  });

  it("vakt (prosjektkort urørt): i prosjektkort-visning står feilen i skjemaet som før", async () => {
    rendre([{ ...ARBEID1, beskrivelse: "Mur" } as Rad, REISE], "prosjektkort");
    h.feil = { "timer.dagsseddel.oppdaterTimerRad": MELDING };
    aapneForste();
    fireEvent.click(screen.getAllByTitle("timer.jobbSkjema.aapneVinduHint")[0]!);
    const d = screen.getByRole("dialog", { name: "timer.detalj.redigerTimerRad" });
    await lagre(d);
    expect(oppdaterKall()).toHaveLength(1);
    await waitFor(() => expect(d.querySelector("form")!.textContent).toContain(MELDING));
    expect((d.querySelector("[data-modal-bunn]") as HTMLElement).textContent).not.toContain(MELDING);
  });
});


// @vitest-environment jsdom
/**
 * w15f (web-timeforing-plan § 4.15 del H pkt. 24): pennen på en reiselinje på dagssiden.
 * Prosjektfeltet er åpent for en reiserad og låst for en arbeidsrad. Bytte av prosjekt tømmer
 * underprosjektet og foreslår byggeplass; linja «havner i» følger feltene; kallet sender prosjekt,
 * byggeplass og underprosjekt sammen. Uendret prosjekt sender ikke `projectId`.
 */
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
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
            mutateAsync: async (input: unknown) => { h.kall.push({ sti: key, input }); return {}; },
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

describe("w15f — pennen på reiselinja (del H pkt. 24)", () => {
  afterEach(cleanup);

  // Reisevinduet punkt 32 opphever w15f («prosjekt-valget for reiser er fjernet») for lagrede reiser.
  it("VAKTTEST 2026-11-29 (Kenneth: Godkjent steg 8 i testpanelet, runde 13) — Kenneth 2026-11-28 «4i.ja, kanskje han førte mot feil prosjekt»: pennen på reiseraden åpner «Reise» med prosjekt- og byggeplassfelt", () => {
    rendre([ARBEID1, REISE]);
    aapneForste();
    const d = pennenPaaReise();
    expect(prosjektFelt(d).disabled).toBe(false);
    expect(prosjektFelt(d).value).toBe("p1");
    expect(byggeplassFelt(d)?.value).toBe("b1");
    expect(d.querySelector('[data-testid="reise-kort-sted"]')).toBeNull();
  });

  it("punkt 32: bytte til p2 tømmer underprosjektet, foreslår byggeplass og sender prosjekt, byggeplass og underprosjekt; tidene står", async () => {
    // p2 har ingen jobb: reisen står alene og må ha beskrivelse (O14 pkt 4).
    rendre([ARBEID1, { ...REISE, beskrivelse: "Kjøring" }]);
    aapneForste();
    const d = pennenPaaReise();
    fireEvent.change(prosjektFelt(d), { target: { value: "p2" } });
    await lagre(d);
    const k = oppdaterKall();
    expect(k).toHaveLength(1);
    expect(k[0]).toMatchObject({ id: "rr", projectId: "p2", byggeplassId: "b9", externalCostObjectId: null, fraTid: "15:00", tilTid: "15:30" });
  });

  it("punkt 32: bytte til et prosjekt med jobb krever ingen beskrivelse — reisen havner i jobbens kort", async () => {
    const P2JOBB = { ...ARBEID1, id: "a2", kortId: "k2", projectId: "p2", byggeplassId: "b9", externalCostObjectId: null, fraTid: "15:30", tilTid: "16:00", timer: "0.5" } as Rad;
    rendre([ARBEID1, P2JOBB, REISE]);
    aapneForste();
    const d = pennenPaaReise();
    fireEvent.change(prosjektFelt(d), { target: { value: "p2" } });
    await lagre(d);
    expect(oppdaterKall().at(-1)).toMatchObject({ id: "rr", projectId: "p2", byggeplassId: "b9" });
  });

  // Prosjektlista kommer i en annen rekkefølge enn dagens (p3 er ikke på dagen): «dagens først» må flytte p1 og p2 opp.
  const ULIK_REKKEFOLGE = [
    { id: "p3", name: "Annet prosjekt", internalProjectNumber: "9000" },
    { id: "p2", name: "Bjerkvik skole", internalProjectNumber: "1060" },
    { id: "p1", name: "Skole", internalProjectNumber: "2041" },
  ];
  const verdier = (f: HTMLSelectElement) => Array.from(f.options).map((o) => o.value).filter((v) => v !== "");

  it("punkt 32: dagens prosjekter står først i prosjektfeltet — reisens prosjekt, så dagens andre, så resten", () => {
    rendre([{ ...ARBEID1, projectId: "p2", byggeplassId: "b9", externalCostObjectId: null } as Rad, REISE]);
    h.data["prosjekt.hentForTimer"] = ULIK_REKKEFOLGE;
    aapneForste();
    const d = pennenPaaReise();
    expect(verdier(prosjektFelt(d))).toEqual(["p1", "p2", "p3"]);
  });

  it("punkt 32 i dagskort-modus: timervinduet har dagens prosjekter først", () => {
    rendre([{ ...ARBEID1, projectId: "p2", byggeplassId: "b9", externalCostObjectId: null } as Rad, REISE], "dagskort");
    h.data["prosjekt.hentForTimer"] = ULIK_REKKEFOLGE;
    for (const b of screen.getAllByRole("button").filter((x) => x.getAttribute("aria-expanded") === "false")) fireEvent.click(b);
    const penn = Array.from(document.querySelectorAll('[title="handling.rediger"]')).find((b) =>
      (b.closest("li, tr, [data-reiselinje]")?.textContent ?? "").includes("15:00–15:30"),
    ) as HTMLElement;
    fireEvent.click(penn);
    const d = screen.getByRole("dialog", { name: "timer.detalj.redigerTimerRad" });
    expect(verdier(prosjektFelt(d))).toEqual(["p1", "p2", "p3"]);
  });

  it("punkt 32: står A7c i veien (koblet maskin eller vare), viser vinduet serverens melding og blir stående", async () => {
    // p2 har ingen jobb: reisen står alene og må ha beskrivelse (O14 pkt 4).
    rendre([ARBEID1, { ...REISE, beskrivelse: "Kjøring" }]);
    aapneForste();
    const d = pennenPaaReise();
    h.feil["timer.dagsseddel.oppdaterTimerRad"] = "Reisen har koblet maskin — koble fra først.";
    fireEvent.change(prosjektFelt(d), { target: { value: "p2" } });
    await lagre(d);
    expect(d.textContent).toContain("Reisen har koblet maskin — koble fra først.");
    expect(screen.getByRole("dialog", { name: "timer.reiseKort.tittel" })).toBe(d);
  });

  it("punkt 32 i dagskort-modus: pennen på reisen åpner timervinduet med åpent prosjektfelt; bytte sender projectId", async () => {
    rendre([ARBEID1, REISE], "dagskort");
    for (const b of screen.getAllByRole("button").filter((x) => x.getAttribute("aria-expanded") === "false")) fireEvent.click(b);
    const penn = Array.from(document.querySelectorAll('[title="handling.rediger"]')).find((b) =>
      (b.closest("li, tr, [data-reiselinje]")?.textContent ?? "").includes("15:00–15:30"),
    ) as HTMLElement;
    fireEvent.click(penn);
    const d = screen.getByRole("dialog", { name: "timer.detalj.redigerTimerRad" });
    expect(prosjektFelt(d).disabled).toBe(false);
    fireEvent.change(prosjektFelt(d), { target: { value: "p2" } });
    await lagre(d);
    expect(oppdaterKall().at(-1)).toMatchObject({ id: "rr", projectId: "p2", externalCostObjectId: null });
  });

  it("VAKT prosjektkort-modus (Kenneth 2026-11-29: «Ikke rør prosjektkort registreringen»): prosjektfeltet er låst for en arbeidsrad", () => {
    rendre([ARBEID1]);
    aapneForste();
    // L3a: arbeidslinja står i jobbskjemaet — blyanten i skjemaets hode.
    fireEvent.click(screen.getAllByTitle("timer.jobbSkjema.aapneVinduHint")[0]!);
    const d = screen.getByRole("dialog", { name: "timer.detalj.redigerTimerRad" });
    expect(prosjektFelt(d).disabled).toBe(true);
    // Kenneth 2026-12-06 (grunnregel 7): det låste feltet sier hvorfor.
    expect(within(d).getByTestId("prosjekt-laast").textContent).toBe("timer.sperre.prosjektKort");
  });

  // RETUR 4 R11 (Kenneth 2026-11-29: «Ja, alle tre» — en arbeidsrad skal kunne flyttes til et annet
  // prosjekt når den er ført feil): åpent i dagskort-visning; «Uten prosjekt» er fortsatt bare reise.
  const pennenPaaArbeid = () => {
    for (const b of screen.getAllByRole("button").filter((x) => x.getAttribute("aria-expanded") === "false")) fireEvent.click(b);
    const penn = Array.from(document.querySelectorAll('[title="handling.rediger"]')).find((b) =>
      (b.closest("li, tr, [data-reiselinje]")?.textContent ?? "").includes("07:00–15:00"),
    ) as HTMLElement;
    fireEvent.click(penn);
    return screen.getByRole("dialog", { name: "timer.detalj.redigerTimerRad" });
  };

  it("🔴 RETUR 4 R11 (Kenneth 2026-11-29: «Ja, alle tre»): i dagskort-modus er prosjektfeltet åpent for en arbeidsrad; bytte sender prosjekt, byggeplass og underprosjekt", async () => {
    rendre([ARBEID1], "dagskort");
    const d = pennenPaaArbeid();
    expect(prosjektFelt(d).disabled).toBe(false);
    expect(within(d).queryByTestId("prosjekt-laast")).toBeNull();
    expect(Array.from(prosjektFelt(d).options).some((o) => o.value === "")).toBe(false);
    fireEvent.change(prosjektFelt(d), { target: { value: "p2" } });
    await lagre(d);
    expect(oppdaterKall().at(-1)).toMatchObject({ id: ARBEID1.id, projectId: "p2", externalCostObjectId: null });
  });

  it("🔴 RETUR 4 R11: overtid-delingen tar prosjektbyttet med på begge delene", async () => {
    rendre([ARBEID1], "dagskort");
    h.data["timer.lonnsart.list"] = [
      { id: "l1", navn: "Timelønn", type: "ordinaer", aktiv: true, satsEnhet: "time", overtidsnivaa: null, rekkefolge: 1 },
      { id: "lo", navn: "Overtid 50%", type: "ordinaer", aktiv: true, satsEnhet: "time", overtidsnivaa: 50, rekkefolge: 2 },
    ];
    h.data["organisasjon.hentEffektivArbeidstid"] = { dagsnorm: 7.5, pauseReferanse: "ankomst", pauseEtterTimer: 4 };
    cleanup();
    render(<Side />);
    const d = pennenPaaArbeid();
    fireEvent.change(prosjektFelt(d), { target: { value: "p2" } });
    const slutt = Array.from(d.querySelectorAll('input[type="time"]')).find((i) => (i as HTMLInputElement).value === "15:00") as HTMLInputElement;
    fireEvent.change(slutt, { target: { value: "17:00" } });
    await lagre(d);
    await new Promise((r) => setTimeout(r, 0));
    const ny = h.kall.filter((k) => k.sti === "timer.dagsseddel.tilfoyTimerRad").map((k) => k.input as Record<string, unknown>);
    expect(ny.at(-1)).toMatchObject({ projectId: "p2", lonnsartId: "lo" });
    expect(oppdaterKall().at(-1)).toMatchObject({ id: ARBEID1.id, projectId: "p2" });
  });

  it("negativkontroll R11: fravær uten prosjekt har låst prosjektfelt i dagskort-modus", () => {
    const FRAVAER: Rad = { ...ARBEID1, id: "rf", projectId: null, utenProsjekt: true, kortId: null, byggeplassId: null, externalCostObjectId: null } as Rad;
    rendre([FRAVAER], "dagskort");
    const d = pennenPaaArbeid();
    expect(prosjektFelt(d).disabled).toBe(true);
    expect(within(d).getByTestId("prosjekt-laast").textContent).toBe("timer.sperre.prosjektFravaer");
  });

  it("uendret prosjekt sender ikke projectId", async () => {
    rendre([ARBEID1, REISE]);
    aapneForste();
    const d = pennenPaaReise();
    await lagre(d);
    const k = oppdaterKall();
    expect(k).toHaveLength(1);
    expect(k[0]).not.toHaveProperty("projectId");
  });
});

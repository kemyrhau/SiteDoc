// @vitest-environment jsdom
/**
 * ORDRE 10.12 (test.sitedoc.no-funn) — Eksporter-menyen på firma/timer/rapport.
 *  H1 (Kenneth: «ved trykk eksport -> bytte av innebygd grunnlag -> da lukkes modalen før jeg kan trykke
 *     eksport eller foreta andre valg»): en mal legges på skjermen og menyen står åpen, så «Ta med
 *     uattesterte» og formatet kan velges. Et format eller et klikk utenfor lukker den.
 *  H2 («#5 eksporten som xls -> ingen timerader», «#6 … ingen attesterte rader -> eksport kan ikke
 *     foretas?»): uten rader i utvalget lager ingen av formatene en fil; alle viser samme melding.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, fireEvent, cleanup, waitFor, screen } from "@testing-library/react";
import type { ReactNode } from "react";

const h = vi.hoisted(() => {
  const tomDetalj = { timerader: [], maskinUtenTimerad: [], maskinIkkeEksporterbar: [], tillegg: [], utlegg: [] };
  const ansatt = {
    userId: "u1", navn: "Kari", email: "k@x", ansattnummer: "12", totalTimer: 31.07, antallSedler: 4, sistRegistrert: null,
    statusFordeling: { kladd: 0, sent: 4, attestert: 0 }, perProsjekt: [], perDag: [],
  };
  const rapport = { ansatte: [ansatt], prosjekter: [], totalTimer: 31.07, antallSedler: 4, statusFordeling: { kladd: 0, sent: 4, attestert: 0 } };
  const state = {
    detaljFetch: [] as unknown[],
    detaljSvar: tomDetalj as unknown,
    pdfSvar: { tomtUtvalg: true } as unknown,
    pdfInput: [] as unknown[],
    maler: [] as unknown[],
  };
  const fetchers: Record<string, (input: unknown) => Promise<unknown>> = {
    "timer.rapport.detaljEksport": async (input) => { state.detaljFetch.push(input); return state.detaljSvar; },
    "timer.rapport.firmaPeriodeRapport": async () => rapport,
    "timer.rapport.pdfEksport": async (input) => { state.pdfInput.push(input); return state.pdfSvar; },
  };
  const lag = (sti: string[]): unknown =>
    new Proxy(() => {}, {
      get(_m, p: string | symbol) {
        if (typeof p !== "string" || p === "then") return undefined;
        const navn = sti.join(".");
        if (p === "useQuery") {
          const data: Record<string, unknown> = {
            "timer.rapport.firmaPeriodeRapport": rapport,
            "timer.rapport.detaljEksport": tomDetalj,
            "timer.eksportOppsett.list": state.maler,
            "timer.rapport.hentFirmaProsjekterMedTimer": [],
            "timer.rapport.hentFirmaAnsatteMedTimer": [],
          };
          return () => ({ data: data[navn], isLoading: false });
        }
        if (p === "useMutation") return () => ({ mutateAsync: async () => {}, isPending: false });
        if (p === "useUtils") return () => lag([]);
        if (p === "fetch") return fetchers[navn];
        if (p === "invalidate") return () => Promise.resolve();
        return lag([...sti, p]);
      },
    });
  const eksport = { xlsx: vi.fn(async () => {}), csv: vi.fn(() => {}), pdf: vi.fn(() => {}), faktura: vi.fn(async () => {}) };
  return { trpc: lag([]), state, tomDetalj, eksport };
});

vi.mock("@/lib/trpc", () => ({ trpc: h.trpc }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: { user: { id: "u-leder", name: "Kari Leder" } } }) }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (k: string) => k, i18n: { language: "nb" } }),
}));
vi.mock("@/kontekst/firma-kontekst", () => ({
  useFirma: () => ({ valgtFirma: { id: "org1", name: "Firma", aktiveFirmamoduler: ["timer"] }, kanAdministrereFirma: true }),
}));
vi.mock("@/hooks/useSistBrukteMal", () => ({ useSistBrukteMal: () => ({ sistBrukt: () => null, settSistBrukt: () => {} }) }));
vi.mock("@/components/layout/SonetonetSidehode", () => ({ SonetonetSidehode: ({ children }: { children: ReactNode }) => <div>{children}</div> }));
vi.mock("@/components/timer/TimerRapportDetaljer", () => ({ TimerRapportDetaljer: () => null }));
vi.mock("@/components/ui/KolonneVelger", () => ({ KolonneVelger: () => null }));
vi.mock("@/lib/pdf-eksport-nedlasting", () => ({ lastNedBase64: h.eksport.pdf }));
vi.mock("@/lib/timer-rapport-eksport", () => ({
  kolTekst: () => (k: string) => k,
  byggStatusEtiketter: () => ({}),
  eksporterXlsx: h.eksport.xlsx,
  eksporterCsv: h.eksport.csv,
  eksporterFakturaXlsx: h.eksport.faktura,
  byggFakturaTekster: () => ({ detteFaktureres: "Dette faktureres" }),
}));

import TimerRapportSide from "@/app/dashbord/firma/timer/rapport/page";

const EN_RAD = {
  id: "t1", dato: "2026-12-01", ansatt: "Kari", ansattnr: "12", prosjekt: "Internt arbeid", lonnsart: "Ordinær", lonnsartType: "ordinaer",
  satsEnhet: null, aktivitet: null, fraTid: "07:00", tilTid: "15:00", timer: 7.5, beskrivelse: null, erReise: false,
  reiseRetning: null, fraSted: null, tilSted: null, reiseAvstandM: null, reiseKjoretidMin: null, reiseKilde: null, tidKilde: null,
  normStatus: null, radstatus: "pending", maskiner: [], internProsjektnr: null, eksternProsjektnr: null, sitedocNr: null,
};
const MENY_KRYSS = "firma.timer.rapport.eksport.taMedUattesterte";
const åpneMeny = () => fireEvent.click(screen.getByText("firma.timer.rapport.eksport.knapp"));
const menyÅpen = () => screen.queryByText(MENY_KRYSS) !== null;

beforeEach(() => {
  h.state.detaljFetch.length = 0;
  h.state.detaljSvar = h.tomDetalj;
  h.state.pdfSvar = { tomtUtvalg: true };
  h.eksport.xlsx.mockClear();
  h.eksport.csv.mockClear();
  h.eksport.pdf.mockClear();
  h.eksport.faktura.mockClear();
  h.state.pdfInput.length = 0;
  h.state.maler = [];
});
afterEach(cleanup);

describe("H1 — valg av mal lukker ikke Eksporter-menyen", () => {
  it.each([
    "firma.timer.rapport.maler.fullEksport",
    "firma.timer.rapport.maler.lonnsgrunnlag",
    "firma.timer.rapport.maler.fakturagrunnlag",
  ])("🔴 %s: menyen står åpen, og «Ta med uattesterte» kan krysses av etterpå", (mal) => {
    render(<TimerRapportSide />);
    åpneMeny();
    fireEvent.click(screen.getByText((tekst) => tekst.startsWith(mal)));
    expect(menyÅpen()).toBe(true);
    const kryss = screen.getByLabelText(MENY_KRYSS) as HTMLInputElement;
    fireEvent.click(kryss);
    expect(kryss.checked).toBe(true);
  });

  it("🔴 RETUR 2 V1: en lagret mal lukker heller ikke menyen", () => {
    h.state.maler = [{ id: "m1", name: "Min mal", eierId: "u-leder", config: { radTyper: ["timer"], format: "xlsx", mottaker: "intern" } }];
    render(<TimerRapportSide />);
    åpneMeny();
    fireEvent.click(screen.getByText((tekst) => tekst.startsWith("Min mal")));
    expect(menyÅpen()).toBe(true);
    const kryss = screen.getByLabelText(MENY_KRYSS) as HTMLInputElement;
    fireEvent.click(kryss);
    expect(kryss.checked).toBe(true);
  });

  it("et klikk utenfor lukker menyen", () => {
    const { container } = render(<TimerRapportSide />);
    åpneMeny();
    fireEvent.click(container.querySelector(".fixed.inset-0") as HTMLElement);
    expect(menyÅpen()).toBe(false);
  });

  it("valget i menyen følger med i eksporten (mal → kryss → Excel)", async () => {
    h.state.detaljSvar = { ...h.tomDetalj, timerader: [EN_RAD] };
    render(<TimerRapportSide />);
    åpneMeny();
    fireEvent.click(screen.getByText((tekst) => tekst.startsWith("firma.timer.rapport.maler.lonnsgrunnlag")));
    fireEvent.click(screen.getByLabelText(MENY_KRYSS));
    fireEvent.click(screen.getByText("firma.timer.rapport.eksport.excel"));
    expect(menyÅpen()).toBe(false);
    await waitFor(() => expect(h.eksport.xlsx).toHaveBeenCalledTimes(1));
    expect(h.state.detaljFetch).toEqual([expect.objectContaining({ taMedUattesterte: true })]);
  });
});

describe("H2 — ingen rader i utvalget: ingen fil, samme melding for alle formatene", () => {
  it.each([
    "firma.timer.rapport.eksport.csv",
    "firma.timer.rapport.eksport.excel",
    "firma.timer.rapport.eksport.pdf",
  ])("🔴 %s: ingen fil, meldingen «tomtUtvalgAttesterte»", async (knapp) => {
    render(<TimerRapportSide />);
    åpneMeny();
    fireEvent.click(screen.getByText(knapp));
    await waitFor(() => expect(screen.getByText("firma.timer.rapport.eksport.tomtUtvalgAttesterte")).toBeTruthy());
    expect(h.eksport.xlsx).not.toHaveBeenCalled();
    expect(h.eksport.csv).not.toHaveBeenCalled();
    expect(h.eksport.pdf).not.toHaveBeenCalled();
  });

  it("🔴 med «Ta med uattesterte» og fortsatt tomt: meldingen «tomtUtvalg», ingen fil", async () => {
    render(<TimerRapportSide />);
    åpneMeny();
    fireEvent.click(screen.getByLabelText(MENY_KRYSS));
    fireEvent.click(screen.getByText("firma.timer.rapport.eksport.excel"));
    await waitFor(() => expect(screen.getByText("firma.timer.rapport.eksport.tomtUtvalg")).toBeTruthy());
    expect(h.eksport.xlsx).not.toHaveBeenCalled();
  });

  it.each(["firma.timer.rapport.eksport.excel", "firma.timer.rapport.eksport.csv"])(
    "🔴 RETUR 2 V2: %s — rader finnes bare av en radtype malen har valgt bort: ingen fil, meldingen vises",
    async (knapp) => {
      h.state.detaljSvar = { ...h.tomDetalj, timerader: [EN_RAD] };
      h.state.maler = [{ id: "m2", name: "Bare maskin", eierId: "u-leder", config: { radTyper: ["maskin"], format: "xlsx", mottaker: "intern" } }];
      render(<TimerRapportSide />);
      åpneMeny();
      fireEvent.click(screen.getByText((tekst) => tekst.startsWith("Bare maskin")));
      fireEvent.click(screen.getByText(knapp));
      await waitFor(() => expect(screen.getByText("firma.timer.rapport.eksport.tomtUtvalgAttesterte")).toBeTruthy());
      expect(h.state.detaljFetch).toHaveLength(1);
      expect(h.eksport.xlsx).not.toHaveBeenCalled();
      expect(h.eksport.csv).not.toHaveBeenCalled();
    },
  );

  it("med rader lages Excel- og CSV-fila som før", async () => {
    h.state.detaljSvar = { ...h.tomDetalj, timerader: [EN_RAD] };
    render(<TimerRapportSide />);
    åpneMeny();
    fireEvent.click(screen.getByText("firma.timer.rapport.eksport.excel"));
    await waitFor(() => expect(h.eksport.xlsx).toHaveBeenCalledTimes(1));
    åpneMeny();
    fireEvent.click(screen.getByText("firma.timer.rapport.eksport.csv"));
    await waitFor(() => expect(h.eksport.csv).toHaveBeenCalledTimes(1));
  });
});

describe("B127/B128 — fakturagrunnlaget bruker postene", () => {
  it("🔴 en gammel lagret mal (mottaker ekstern, uten oppsett) leses som «poster»", async () => {
    h.state.maler = [{ id: "m1", name: "Kundemal", eierId: null, config: { radTyper: ["timer"], format: "pdf", mottaker: "ekstern" } }];
    render(<TimerRapportSide />);
    åpneMeny();
    fireEvent.click(screen.getByText((tekst) => tekst.startsWith("Kundemal")));
    fireEvent.click(screen.getByText("firma.timer.rapport.eksport.pdf"));
    await waitFor(() => expect(h.state.pdfInput).toHaveLength(1));
    expect(h.state.pdfInput[0]).toMatchObject({ mottaker: "ekstern", oppsett: "poster", ansattVisning: "navn", fakturaTekster: expect.any(Object) });
  });

  it("🔴 innebygd Fakturagrunnlag til Excel: arket med postene, ikke dagens bok", async () => {
    h.state.detaljSvar = { ...h.tomDetalj, timerader: [EN_RAD] };
    render(<TimerRapportSide />);
    åpneMeny();
    fireEvent.click(screen.getByText((tekst) => tekst.startsWith("firma.timer.rapport.maler.fakturagrunnlag")));
    fireEvent.click(screen.getByText("firma.timer.rapport.eksport.excel"));
    await waitFor(() => expect(h.eksport.faktura).toHaveBeenCalledTimes(1));
    expect(h.eksport.xlsx).not.toHaveBeenCalled();
  });

  it("Lønnsgrunnlag (intern) er uendret: ingen oppsett i PDF-kallet, dagens Excel", async () => {
    h.state.detaljSvar = { ...h.tomDetalj, timerader: [EN_RAD] };
    render(<TimerRapportSide />);
    åpneMeny();
    fireEvent.click(screen.getByText((tekst) => tekst.startsWith("firma.timer.rapport.maler.lonnsgrunnlag")));
    fireEvent.click(screen.getByText("firma.timer.rapport.eksport.pdf"));
    await waitFor(() => expect(h.state.pdfInput).toHaveLength(1));
    expect(h.state.pdfInput[0]).not.toHaveProperty("oppsett");
    åpneMeny();
    fireEvent.click(screen.getByText("firma.timer.rapport.eksport.excel"));
    await waitFor(() => expect(h.eksport.xlsx).toHaveBeenCalledTimes(1));
    expect(h.eksport.faktura).not.toHaveBeenCalled();
  });
});

describe("RETUR 2 — hjelpeteksten (?-ikonet) beskriver Oppsett og «Arbeider 1, 2 …»", () => {
  it("🔴 ?-ikonet på rapportsiden viser eksportvalgene", () => {
    render(<TimerRapportSide />);
    fireEvent.click(screen.getByTitle("hjelp.tittel"));
    expect(document.querySelector("[data-hjelp='oppsett']")?.textContent).toBe("firma.timer.rapport.hjelp.oppsett");
    expect(document.querySelector("[data-hjelp='ansattSomNummer']")?.textContent).toBe("firma.timer.rapport.hjelp.ansattSomNummer");
    expect(document.querySelector("[data-hjelp='uattesterte']")).not.toBeNull();
  });

  it("🔴 nb/en: teksten nevner valgene med samme navn som knappene (plassholdere, ikke hardkodet)", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    for (const sprak of ["nb", "en", "sv", "de"]) {
      const d = JSON.parse(readFileSync(join(__dirname, `../../../../packages/shared/src/i18n/${sprak}.json`), "utf8")) as Record<string, string>;
      for (const ph of ["{{ekstern}}", "{{poster}}", "{{detteFaktureres}}", "{{dagbilag}}", "{{linjer}}"]) expect(d["firma.timer.rapport.hjelp.oppsett"]).toContain(ph);
      for (const ph of ["{{valg}}", "{{detaljer}}"]) expect(d["firma.timer.rapport.hjelp.ansattSomNummer"]).toContain(ph);
    }
  });
});

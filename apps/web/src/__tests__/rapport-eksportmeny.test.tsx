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
    queryInput: [] as Array<{ navn: string; input: unknown }>,
    /** Utvalget (bare attesterte) er tomt, men perioden har timer. */
    rapportTom: false,
    rapportFetch: [] as unknown[],
    /** Ordre 11.12: totalTimer med (alle) og uten (attestert) uattesterte, når satt. */
    eksternTotaler: null as null | { attestert: number; alle: number },
    /** RETUR 3 V1: radene skjermens detaljtabell får (useQuery). */
    skjermDetalj: tomDetalj as unknown,
    ekteDetaljer: false,
  };
  const fetchers: Record<string, (input: unknown) => Promise<unknown>> = {
    "timer.rapport.detaljEksport": async (input) => { state.detaljFetch.push(input); return state.detaljSvar; },
    "timer.rapport.firmaPeriodeRapport": async (input) => { state.rapportFetch.push(input); return rapport; },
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
            "timer.rapport.detaljEksport": state.skjermDetalj,
            "timer.eksportOppsett.list": state.maler,
            "timer.rapport.hentFirmaProsjekterMedTimer": [],
            "timer.rapport.hentFirmaAnsatteMedTimer": [],
          };
          return (input: unknown) => {
            state.queryInput.push({ navn, input });
            if (state.rapportTom && navn === "timer.rapport.firmaPeriodeRapport" && (input as { kunEksporterbare?: boolean }).kunEksporterbare) {
              return { data: { ...rapport, ansatte: [], totalTimer: 0, antallSedler: 0, statusFordeling: { kladd: 0, sent: 0, attestert: 0 } }, isLoading: false };
            }
            const tot = state.eksternTotaler;
            if (tot && navn === "timer.rapport.firmaPeriodeRapport" && (input as { kunEksporterbare?: boolean }).kunEksporterbare) {
              const alle = (input as { taMedUattesterte?: boolean }).taMedUattesterte === true;
              return { data: { ...rapport, totalTimer: alle ? tot.alle : tot.attestert }, isLoading: false };
            }
            return { data: data[navn], isLoading: false };
          };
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
// RETUR 3 V1: detaljtabellen virtualiseres; jsdom har ingen høyde, så alle rader rendres.
vi.mock("@tanstack/react-virtual", () => ({
  useVirtualizer: ({ count }: { count: number }) => ({
    getVirtualItems: () => Array.from({ length: count }, (_, i) => ({ index: i, key: i, start: i * 30 })),
    getTotalSize: () => count * 30,
    measureElement: () => {},
  }),
}));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: { user: { id: "u-leder", name: "Kari Leder" } } }) }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (k: string, o?: Record<string, unknown>) => (o && "timer" in o ? `${k}:${String(o.timer)}` : k),
    i18n: { language: "nb" },
  }),
}));
vi.mock("@/kontekst/firma-kontekst", () => ({
  useFirma: () => ({ valgtFirma: { id: "org1", name: "Firma", aktiveFirmamoduler: ["timer"] }, kanAdministrereFirma: true }),
}));
vi.mock("@/hooks/useSistBrukteMal", () => ({ useSistBrukteMal: () => ({ sistBrukt: () => null, settSistBrukt: () => {} }) }));
vi.mock("@/components/layout/SonetonetSidehode", () => ({ SonetonetSidehode: ({ children }: { children: ReactNode }) => <div>{children}</div> }));
// RETUR 3 V1: `ekteDetaljer` rendrer den ekte detaljtabellen (siden → komponenten), ellers null.
vi.mock("@/components/timer/TimerRapportDetaljer", async (importOriginal) => {
  const ekte = await importOriginal<typeof import("@/components/timer/TimerRapportDetaljer")>();
  return {
    TimerRapportDetaljer: (p: Parameters<typeof ekte.TimerRapportDetaljer>[0]) =>
      h.state.ekteDetaljer ? <ekte.TimerRapportDetaljer {...p} /> : null,
  };
});
vi.mock("@/hooks/useTabelloppsett", () => ({ useTabelloppsett: () => ({ kolonneBredder: {}, handleBreddeEndring: () => {} }) }));
vi.mock("@/components/ui/KolonneVelger", () => ({ KolonneVelger: () => null }));
vi.mock("@/lib/pdf-eksport-nedlasting", () => ({ lastNedBase64: h.eksport.pdf }));
vi.mock("@/lib/timer-rapport-eksport", async (importOriginal) => ({
  // RETUR 3 V1: de ekte celle-hjelperne (typeEtikett, betegnelse, statusetiketter …) til detaljtabellen.
  ...(await importOriginal<typeof import("@/lib/timer-rapport-eksport")>()),
  kolTekst: () => (k: string) => k,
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
const menyÅpen = () => screen.queryByText("firma.timer.rapport.eksport.csv") !== null;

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
  h.state.queryInput.length = 0;
  h.state.rapportFetch.length = 0;
  h.state.eksternTotaler = null;
  h.state.skjermDetalj = h.tomDetalj;
  h.state.ekteDetaljer = false;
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

  it("krysset i filterraden følger med i eksporten (kryss → mal → Excel)", async () => {
    h.state.detaljSvar = { ...h.tomDetalj, timerader: [EN_RAD] };
    render(<TimerRapportSide />);
    fireEvent.click(screen.getByLabelText(MENY_KRYSS));
    åpneMeny();
    fireEvent.click(screen.getByText((tekst) => tekst.startsWith("firma.timer.rapport.maler.lonnsgrunnlag")));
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

describe("Skjerm = eksport (Kenneth 2026-12-10: «det som vises i vinduet -> skal med i eksport»)", () => {
  const siste = (navn: string) => [...h.state.queryInput].reverse().find((q) => q.navn === navn)?.input as Record<string, unknown>;
  const rapportKall = () => h.state.queryInput.filter((q) => q.navn === "timer.rapport.firmaPeriodeRapport").map((q) => q.input as Record<string, unknown>);

  it("🔴 krysset står i filterraden, ikke i Eksporter-menyen, og er av som standard", () => {
    render(<TimerRapportSide />);
    const kryss = screen.getByLabelText(MENY_KRYSS) as HTMLInputElement;
    expect(kryss.checked).toBe(false);
    åpneMeny();
    expect(screen.getAllByLabelText(MENY_KRYSS)).toHaveLength(1);
  });

  it("🔴 uten kryss henter skjermen bare attesterte rader (detaljer, summer og ansatt-tabell); med kryss alle", () => {
    render(<TimerRapportSide />);
    expect(siste("timer.rapport.detaljEksport")).toMatchObject({ taMedUattesterte: false });
    expect(rapportKall()).toContainEqual(expect.objectContaining({ kunEksporterbare: true, taMedUattesterte: false }));
    fireEvent.click(screen.getByLabelText(MENY_KRYSS));
    expect(siste("timer.rapport.detaljEksport")).toMatchObject({ taMedUattesterte: true });
    expect(rapportKall().slice(-2)).toContainEqual(expect.objectContaining({ kunEksporterbare: true, taMedUattesterte: true }));
  });

  it("statuskortene teller alle: én rapportspørring uten utvalg", () => {
    render(<TimerRapportSide />);
    expect(rapportKall().some((i) => i.kunEksporterbare === undefined && i.taMedUattesterte === undefined)).toBe(true);
  });

  it("🔴 eksporten bruker samme utvalg som skjermen (Excel og PDF)", async () => {
    h.state.detaljSvar = { ...h.tomDetalj, timerader: [EN_RAD] };
    render(<TimerRapportSide />);
    const skjerm = siste("timer.rapport.detaljEksport");
    åpneMeny();
    fireEvent.click(screen.getByText("firma.timer.rapport.eksport.excel"));
    await waitFor(() => expect(h.eksport.xlsx).toHaveBeenCalledTimes(1));
    const { organizationId, fra, til, prosjektId, ansattId, taMedUattesterte } = skjerm;
    expect(h.state.detaljFetch[0]).toMatchObject({ organizationId, fra, til, prosjektId, ansattId, taMedUattesterte });
    // Summene (Sammendrag-arkene) bygges av samme aggregatutvalg som skjermens kort og tabell.
    // Skjermens sumspørring er den første med utvalg (ordre 11.12 la til to ekstern-spørringer etter den).
    const skjermSum = rapportKall().filter((i) => i.kunEksporterbare)[0]!;
    const { fravaerEtikett: _f, utenProsjektEtikett: _u, ...utvalg } = skjermSum;
    expect(h.state.rapportFetch.at(-1)).toMatchObject(utvalg);
    // Excel får nøyaktig radene skjermen viser.
    expect((h.eksport.xlsx.mock.calls[0] as unknown[])[1]).toBe(h.state.detaljSvar);
  });

  it("🔴 malvalg endrer ikke krysset — heller ikke en gammel mal med taMedUattesterte: true", () => {
    h.state.maler = [{ id: "g", name: "Gammel mal", eierId: "u-leder", config: { radTyper: ["timer"], format: "xlsx", mottaker: "intern", taMedUattesterte: true } }];
    render(<TimerRapportSide />);
    åpneMeny();
    fireEvent.click(screen.getByText((tekst) => tekst.startsWith("Gammel mal")));
    expect((screen.getByLabelText(MENY_KRYSS) as HTMLInputElement).checked).toBe(false);
    fireEvent.click(screen.getByLabelText(MENY_KRYSS));
    fireEvent.click(screen.getByText((tekst) => tekst.startsWith("firma.timer.rapport.maler.fullEksport")));
    expect((screen.getByLabelText(MENY_KRYSS) as HTMLInputElement).checked).toBe(true);
  });

  it("🔴 tom skjerm uten kryss: meldingen peker til filterraden, og eksporten gir samme melding uten fil", async () => {
    h.state.rapportTom = true;
    try {
      render(<TimerRapportSide />);
      expect(screen.getByText("firma.timer.rapport.tomAttesterte")).toBeTruthy();
      åpneMeny();
      fireEvent.click(screen.getByText("firma.timer.rapport.eksport.excel"));
      await waitFor(() => expect(screen.getByText("firma.timer.rapport.eksport.tomtUtvalgAttesterte")).toBeTruthy());
      expect(h.eksport.xlsx).not.toHaveBeenCalled();
    } finally {
      h.state.rapportTom = false;
    }
  });
});

describe("RETUR 1 (skjerm-branchen) — statuskort og eksportkall", () => {
  it("🔴 V1: uten kryss og med en uattestert sedel teller «Sent til attestering» den (ufiltrert spørring)", () => {
    h.state.rapportTom = true;
    try {
      render(<TimerRapportSide />);
      const etikett = screen.getByText("firma.timer.rapport.sammendrag.sent");
      expect(etikett.parentElement?.textContent).toContain("4");
      expect(etikett.parentElement?.textContent).not.toMatch(/\b0\b/);
    } finally {
      h.state.rapportTom = false;
    }
  });

  it("🔴 V2: med krysset på får pdfEksport taMedUattesterte: true", async () => {
    render(<TimerRapportSide />);
    fireEvent.click(screen.getByLabelText(MENY_KRYSS));
    åpneMeny();
    fireEvent.click(screen.getByText("firma.timer.rapport.eksport.pdf"));
    await waitFor(() => expect(h.state.pdfInput).toHaveLength(1));
    expect(h.state.pdfInput[0]).toMatchObject({ taMedUattesterte: true });
  });

  it("🔴 V3: aggregatkallet i eksportveien (firmaPeriodeRapport) får krysset", async () => {
    h.state.detaljSvar = { ...h.tomDetalj, timerader: [EN_RAD] };
    render(<TimerRapportSide />);
    fireEvent.click(screen.getByLabelText(MENY_KRYSS));
    åpneMeny();
    fireEvent.click(screen.getByText("firma.timer.rapport.eksport.excel"));
    await waitFor(() => expect(h.eksport.xlsx).toHaveBeenCalledTimes(1));
    expect(h.state.rapportFetch.at(-1)).toMatchObject({ kunEksporterbare: true, taMedUattesterte: true });
  });
});

describe("Ordre 11.12 — Excel for mottaker intern får «Status» med krysset", () => {
  const mal = { id: "k1", name: "Kolonnemal", eierId: "u-leder", config: { radTyper: ["timer"], format: "xlsx", mottaker: "intern", kolonner: ["dato", "ansatt", "timer"] } };

  it("🔴 med krysset: malens kolonner + «Status»", async () => {
    h.state.maler = [mal];
    h.state.detaljSvar = { ...h.tomDetalj, timerader: [EN_RAD] };
    render(<TimerRapportSide />);
    fireEvent.click(screen.getByLabelText(MENY_KRYSS));
    åpneMeny();
    fireEvent.click(screen.getByText((tekst) => tekst.startsWith("Kolonnemal")));
    fireEvent.click(screen.getByText("firma.timer.rapport.eksport.excel"));
    await waitFor(() => expect(h.eksport.xlsx).toHaveBeenCalledTimes(1));
    const opts = (h.eksport.xlsx.mock.calls[0] as unknown[])[3] as { valgteKolonner?: string[] };
    expect(opts.valgteKolonner).toEqual(["dato", "ansatt", "timer", "status"]);
  });

  it("uten krysset: malens kolonner som før", async () => {
    h.state.maler = [mal];
    h.state.detaljSvar = { ...h.tomDetalj, timerader: [{ ...EN_RAD, radstatus: "attestert" }] };
    render(<TimerRapportSide />);
    åpneMeny();
    fireEvent.click(screen.getByText((tekst) => tekst.startsWith("Kolonnemal")));
    fireEvent.click(screen.getByText("firma.timer.rapport.eksport.excel"));
    await waitFor(() => expect(h.eksport.xlsx).toHaveBeenCalledTimes(1));
    const opts = (h.eksport.xlsx.mock.calls[0] as unknown[])[3] as { valgteKolonner?: string[] };
    expect(opts.valgteKolonner).toEqual(["dato", "ansatt", "timer"]);
  });
});

describe("Runde 58 steg 4 — «Rediger» for eksportmalen passer vinduet", () => {
  it("🔴 modalen har vinduets høyde, innholdet ruller, tittel og knapper står utenfor rullefeltet", () => {
    h.state.maler = [{ id: "m1", name: "Min mal", eierId: "u-leder", config: { radTyper: ["timer"], format: "xlsx", mottaker: "intern" } }];
    const { container } = render(<TimerRapportSide />);
    åpneMeny();
    fireEvent.click(screen.getAllByText("firma.timer.rapport.maler.rediger").at(-1)!);
    const modal = container.querySelector("[data-mal-modal]") as HTMLElement;
    expect(modal).not.toBeNull();
    // Høyden begrenses av overlegget (fixed inset-0 p-4), panelet er en kolonne.
    expect(modal.className).toMatch(/\bmax-h-full\b/);
    expect(modal.className).toMatch(/\bflex-col\b/);
    const innhold = modal.querySelector("[data-mal-modal-innhold]") as HTMLElement;
    expect(innhold.className).toMatch(/\boverflow-y-auto\b/);
    expect(innhold.className).toMatch(/\bmin-h-0\b/);
    const topp = modal.querySelector("[data-mal-modal-topp]") as HTMLElement;
    const knapper = modal.querySelector("[data-mal-modal-knapper]") as HTMLElement;
    for (const fast of [topp, knapper]) {
      expect(fast.className).toMatch(/\bshrink-0\b/);
      expect(innhold.contains(fast)).toBe(false);
    }
    expect(topp.textContent).toContain("firma.timer.rapport.tilpasset.tittel");
    expect(knapper.textContent).toContain("firma.timer.rapport.tilpasset.avbryt");
  });
});

describe("Ordre 11.12 — ekstern eksport: bare attesterte, med opplysning om uattesterte", () => {
  const kundemal = (format: string) => ({ id: "e1", name: "Kundemal", eierId: "u-leder", config: { radTyper: ["timer"], format, mottaker: "ekstern" } });
  const velgKundemal = () => {
    åpneMeny();
    fireEvent.click(screen.getByText((tekst) => tekst.startsWith("Kundemal")));
  };

  it("🔴 1: med krysset får ekstern bare attesterte — PDF, Excel (fakturagrunnlag) og CSV", async () => {
    h.state.maler = [kundemal("pdf")];
    h.state.detaljSvar = { ...h.tomDetalj, timerader: [{ ...EN_RAD, radstatus: "attestert" }] };
    render(<TimerRapportSide />);
    fireEvent.click(screen.getByLabelText(MENY_KRYSS));
    velgKundemal();
    fireEvent.click(screen.getByText("firma.timer.rapport.eksport.pdf"));
    await waitFor(() => expect(h.state.pdfInput).toHaveLength(1));
    expect(h.state.pdfInput[0]).toMatchObject({ mottaker: "ekstern", taMedUattesterte: false });

    åpneMeny();
    fireEvent.click(screen.getByText("firma.timer.rapport.eksport.excel"));
    await waitFor(() => expect(h.eksport.faktura).toHaveBeenCalledTimes(1));
    åpneMeny();
    fireEvent.click(screen.getByText("firma.timer.rapport.eksport.csv"));
    await waitFor(() => expect(h.eksport.csv).toHaveBeenCalledTimes(1));
    expect(h.state.detaljFetch).toHaveLength(2);
    for (const kall of h.state.detaljFetch) expect(kall).toMatchObject({ taMedUattesterte: false });
    expect(h.state.rapportFetch.at(-1)).toMatchObject({ kunEksporterbare: true, taMedUattesterte: false });
  });

  it("intern følger fortsatt krysset", async () => {
    h.state.detaljSvar = { ...h.tomDetalj, timerader: [EN_RAD] };
    render(<TimerRapportSide />);
    fireEvent.click(screen.getByLabelText(MENY_KRYSS));
    åpneMeny();
    fireEvent.click(screen.getByText("firma.timer.rapport.eksport.excel"));
    await waitFor(() => expect(h.eksport.xlsx).toHaveBeenCalledTimes(1));
    expect(h.state.detaljFetch.at(-1)).toMatchObject({ taMedUattesterte: true });
  });

  it("🔴 2: ekstern og uattesterte i perioden — tekst på skjermen og i menyen, med timene", () => {
    h.state.maler = [kundemal("xlsx")];
    h.state.eksternTotaler = { attestert: 20, alle: 32.5 };
    const { container } = render(<TimerRapportSide />);
    expect(container.querySelector("[data-ekstern-opplysning]")).toBeNull();
    velgKundemal();
    const skjerm = container.querySelector('[data-ekstern-opplysning="skjerm"]');
    expect(skjerm?.textContent).toBe("firma.timer.rapport.ekstern.uattesterteUte:12,50");
    expect(container.querySelector('[data-ekstern-opplysning="meny"]')?.textContent).toBe("firma.timer.rapport.ekstern.uattesterteUte:12,50");
  });

  it("🔴 2: med krysset og ekstern sier teksten at merkede rader ikke blir med", () => {
    h.state.maler = [kundemal("xlsx")];
    h.state.eksternTotaler = { attestert: 20, alle: 32.5 };
    const { container } = render(<TimerRapportSide />);
    fireEvent.click(screen.getByLabelText(MENY_KRYSS));
    velgKundemal();
    expect(container.querySelector('[data-ekstern-opplysning="skjerm"]')?.textContent).toBe("firma.timer.rapport.ekstern.merkedeUte:12,50");
  });

  it("2: alt attestert — ingen tekst", () => {
    h.state.maler = [kundemal("xlsx")];
    h.state.eksternTotaler = { attestert: 20, alle: 20 };
    const { container } = render(<TimerRapportSide />);
    velgKundemal();
    expect(container.querySelector("[data-ekstern-opplysning]")).toBeNull();
  });

  it("🔴 3: ingen attesterte rader til kunden — melding om at radene ikke er attestert, ingen fil", async () => {
    h.state.maler = [kundemal("xlsx")];
    h.state.eksternTotaler = { attestert: 0, alle: 12.5 };
    h.state.detaljSvar = h.tomDetalj;
    render(<TimerRapportSide />);
    fireEvent.click(screen.getByLabelText(MENY_KRYSS));
    velgKundemal();
    fireEvent.click(screen.getByText("firma.timer.rapport.eksport.excel"));
    await waitFor(() => expect(screen.getByText("firma.timer.rapport.eksport.tomtUtvalgEkstern")).toBeTruthy());
    expect(h.eksport.faktura).not.toHaveBeenCalled();
    expect(h.eksport.xlsx).not.toHaveBeenCalled();
  });
});

describe("RETUR 3 V1 — rapportsiden med krysset viser merket (W19)", () => {
  it("🔴 krysset på + uattestert rad: merket «Sendt» og «herav ikke attestert» står på siden", () => {
    h.state.ekteDetaljer = true;
    h.state.skjermDetalj = { ...h.tomDetalj, timerader: [{ ...EN_RAD, radstatus: "pending", seddelstatus: "sent" }] };
    const { container } = render(<TimerRapportSide />);
    expect(container.querySelector('[data-status="sent"]')).toBeNull();
    fireEvent.click(screen.getByLabelText(MENY_KRYSS));
    expect(container.querySelector('[data-status="sent"]')?.textContent).toBe("timer.statusType.sent");
    expect(container.textContent).toContain("firma.timer.rapport.detaljer.heravIkkeAttestert:7,50");
  });
});

describe("vedtak 2026-12-11 — maskintimer alltid internt på skjermen", () => {
  it("🔴 intern uten maskin: statuskortet «Maskintimer» og ansatt-tabellen viser 0,00", () => {
    const { container } = render(<TimerRapportSide />);
    const kort = container.querySelector('[data-maskin="kort"]');
    expect(kort?.textContent).toContain("firma.timer.rapport.sammendrag.maskintimer");
    expect(kort?.textContent).toContain("0,00");
    expect(container.querySelector('[data-maskin="ansatt"]')?.textContent).toBe("0,00");
    expect(container.textContent).toContain("firma.timer.rapport.kolonne.maskintimer");
  });

  it("🔴 kunden (ekstern) uten maskintimer: ingen maskinkort, ingen maskinkolonne", () => {
    h.state.maler = [{ id: "m1", name: "Kundemal", eierId: null, config: { radTyper: ["timer"], format: "pdf", mottaker: "ekstern" } }];
    const { container } = render(<TimerRapportSide />);
    åpneMeny();
    fireEvent.click(screen.getByText((tekst) => tekst.startsWith("Kundemal")));
    expect(container.querySelector("[data-maskin]")).toBeNull();
  });
});

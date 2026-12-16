// @vitest-environment jsdom
/**
 * ORDRE 10.12 (test.sitedoc.no-funn) — Eksporter-menyen på firma/timer/rapport.
 *  Ordre 2026-12-11 (Kenneth: «ja, malen skal eksportere med én gang. Men en blokering må fortelle hva
 *     som er feil. at det fins 140 uattesterte linjer sier ingen ting om. hvorfor eksport ikke fungerer»):
 *     et malklikk legger malen på skjermen og eksporterer i malens format; menyen lukkes (erstatter H1,
 *     der menyen sto åpen). Uten fil sier meldingen ved knappen årsaken (`data-eksport-info`).
 *  H2 («#5 eksporten som xls -> ingen timerader», «#6 … ingen attesterte rader -> eksport kan ikke
 *     foretas?»): uten rader i utvalget lager ingen av formatene en fil.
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
    /** RETUR 1 2026-12-16: «Velg parameter» tegnes som klikkbare felt (ellers null). */
    ekteVelger: false,
    /** Ordre 2026-12-11: skjermens rapport (med utvalg) er ikke lastet ennå. */
    rapportLaster: false,
    /** RETUR runde 63: perioden har ingen timer i det hele tatt (alle firmaPeriodeRapport-spørringer tomme). */
    periodeUtenTimer: false,
    /** Filter fra lenken (2026-12-13): sidens adresse (query uten «?») og firmaets lister. */
    adresse: "",
    prosjektListe: [] as Array<{ id: string; name: string }>,
    ansattListe: [] as Array<{ id: string; name: string }>,
  };
  const nav = { replace: vi.fn((_url: string, _opts?: unknown) => {}) };
  /** Eksportlenken (2026-12-14): lagring og «sist brukt» skal ikke røres. */
  const lagring = { mutasjon: vi.fn(async (_i?: unknown) => {}), sistBrukt: vi.fn((_n?: string, _id?: string) => {}) };
  const fetchers: Record<string, (input: unknown) => Promise<unknown>> = {
    "timer.rapport.detaljEksport": async (input) => { state.detaljFetch.push(input); return state.detaljSvar; },
    "timer.rapport.firmaPeriodeRapport": async (input) => { state.rapportFetch.push(input); return rapport; },
    "timer.rapport.pdfEksport": async (input) => {
      state.pdfInput.push(input);
      if (state.pdfSvar instanceof Error) throw state.pdfSvar;
      return state.pdfSvar;
    },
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
            "timer.rapport.hentFirmaProsjekterMedTimer": state.prosjektListe,
            "timer.rapport.hentFirmaAnsatteMedTimer": state.ansattListe,
          };
          return (input: unknown) => {
            state.queryInput.push({ navn, input });
            if (state.periodeUtenTimer && navn === "timer.rapport.firmaPeriodeRapport") {
              return { data: { ...rapport, ansatte: [], totalTimer: 0, antallSedler: 0, statusFordeling: { kladd: 0, sent: 0, attestert: 0 } }, isLoading: false };
            }
            if (state.rapportLaster && navn === "timer.rapport.firmaPeriodeRapport" && (input as { kunEksporterbare?: boolean }).kunEksporterbare) {
              return { data: undefined, isLoading: true };
            }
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
        if (p === "useMutation") return () => ({ mutateAsync: lagring.mutasjon, mutate: lagring.mutasjon, isPending: false });
        if (p === "useUtils") return () => lag([]);
        if (p === "fetch") return fetchers[navn];
        if (p === "invalidate") return () => Promise.resolve();
        return lag([...sti, p]);
      },
    });
  const eksport = { xlsx: vi.fn(async () => {}), csv: vi.fn(() => {}), pdf: vi.fn(() => {}), faktura: vi.fn(async () => {}) };
  /** Ordre 2026-12-12: den nye fanen. `blokkert` = nettleseren stoppet `window.open`. */
  const lagFane = () => {
    const f = { closed: false, close: vi.fn(() => { f.closed = true; }) };
    return f;
  };
  const fane = {
    blokkert: false,
    siste: null as null | ReturnType<typeof lagFane>,
    apne: vi.fn((): unknown => {
      if (fane.blokkert) return null;
      fane.siste = lagFane();
      return fane.siste;
    }),
    vis: vi.fn((_f: unknown, _b64: string) => {}),
  };
  return { trpc: lag([]), state, tomDetalj, eksport, fane, nav, lagring };
});

vi.mock("@/lib/trpc", () => ({ trpc: h.trpc }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(h.state.adresse),
  useRouter: () => ({ replace: h.nav.replace, push: vi.fn() }),
  usePathname: () => "/dashbord/firma/timer/rapport",
}));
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
    // RETUR 1 V2/V3: opplysningen viser attestert/ikke attestert; radtype-sperren viser malens radtyper.
    t: (k: string, o?: Record<string, unknown>) =>
      o && "attestert" in o
        ? `${k}:${String(o.attestert)}/${String(o.timer)}`
        : o && "timer" in o
          ? `${k}:${String(o.timer)}`
          : o && k.endsWith("sperre.radtyper")
            ? `${k}|${String(o.radtyper)}`
            : k,
    i18n: { language: "nb" },
  }),
}));
vi.mock("@/kontekst/firma-kontekst", () => ({
  useFirma: () => ({ valgtFirma: { id: "org1", name: "Firma", aktiveFirmamoduler: ["timer"] }, kanAdministrereFirma: true }),
}));
vi.mock("@/hooks/useSistBrukteMal", () => ({ useSistBrukteMal: () => ({ sistBrukt: () => null, settSistBrukt: h.lagring.sistBrukt }) }));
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
vi.mock("@/components/ui/KolonneVelger", () => ({
  // RETUR 1 2026-12-16: med `ekteVelger` tegnes feltene som knapper (id + om det er valgt), så valg kan klikkes.
  KolonneVelger: (p: { apen: boolean; aktive: Set<string>; onToggle: (id: string) => void; grupper: Array<{ felter: Array<{ id: string }> }> }) =>
    h.state.ekteVelger && p.apen ? (
      <div data-velger="">
        {p.grupper.flatMap((g) => g.felter).map((f) => (
          <button key={f.id} type="button" data-velger-felt={f.id} aria-pressed={p.aktive.has(f.id)} onClick={() => p.onToggle(f.id)} />
        ))}
      </div>
    ) : null,
}));
// Ordre 2026-12-12: `lukkPdfFane` er den ekte; åpning og visning er spioner.
vi.mock("@/lib/pdf-eksport-nedlasting", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/pdf-eksport-nedlasting")>()),
  lastNedBase64: h.eksport.pdf,
  apnePdfFane: h.fane.apne,
  visPdfIFane: h.fane.vis,
}));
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
const SPERRE = "firma.timer.rapport.eksport.sperre.";
/** Utfallet ved knappen: årsaken (`sperre.*`) eller «lastetNed». */
const eksportInfo = () => document.querySelector("[data-eksport-info]")?.getAttribute("data-eksport-info") ?? null;
const velgMal = (navn: string) => fireEvent.click(screen.getByText((tekst) => tekst.startsWith(navn)));
/** Vent til en eksport er ferdig (knappen er sperret mens den går), og åpne menyen igjen. */
const åpneMenyIgjen = async () => {
  await waitFor(() => expect((screen.getByText("firma.timer.rapport.eksport.knapp").closest("button") as HTMLButtonElement).disabled).toBe(false));
  åpneMeny();
};

beforeEach(() => {
  h.state.adresse = "";
  h.state.prosjektListe = [];
  h.state.ansattListe = [];
  h.nav.replace.mockClear();
  h.lagring.mutasjon.mockClear();
  h.lagring.sistBrukt.mockClear();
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
  h.state.rapportLaster = false;
  h.state.periodeUtenTimer = false;
  h.fane.blokkert = false;
  h.fane.siste = null;
  h.fane.apne.mockClear();
  h.fane.vis.mockClear();
});
afterEach(cleanup);

describe("Ordre 2026-12-11 — malklikk eksporterer med én gang (erstatter H1)", () => {
  it.each([
    ["firma.timer.rapport.maler.fullEksport", "xlsx"],
    ["firma.timer.rapport.maler.lonnsgrunnlag", "xlsx"],
    ["firma.timer.rapport.maler.fakturagrunnlag", "pdf"],
  ] as const)("🔴 %s: menyen lukkes, og fila lages i malens format", async (mal, fil) => {
    h.state.detaljSvar = { ...h.tomDetalj, timerader: [EN_RAD] };
    h.state.pdfSvar = { pdf: "AA==", filnavn: "f.pdf" };
    render(<TimerRapportSide />);
    åpneMeny();
    velgMal(mal);
    expect(menyÅpen()).toBe(false);
    await waitFor(() => expect(h.eksport[fil]).toHaveBeenCalledTimes(1));
  });

  it("🔴 en lagret mal eksporterer også, i malens format (PDF)", async () => {
    h.state.maler = [{ id: "m1", name: "Min mal", eierId: "u-leder", config: { radTyper: ["timer"], format: "pdf", mottaker: "intern" } }];
    h.state.pdfSvar = { pdf: "AA==", filnavn: "r.pdf" };
    render(<TimerRapportSide />);
    åpneMeny();
    velgMal("Min mal");
    expect(menyÅpen()).toBe(false);
    await waitFor(() => expect(h.eksport.pdf).toHaveBeenCalledTimes(1));
    expect(h.state.pdfInput[0]).toMatchObject({ radTyper: ["timer"], mottaker: "intern" });
    await waitFor(() => expect(eksportInfo()).toBe("lastetNed"));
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
    velgMal("firma.timer.rapport.maler.lonnsgrunnlag");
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
  ])("🔴 %s: ingen fil, årsaken «ingen attesterte timer» ved knappen", async (knapp) => {
    render(<TimerRapportSide />);
    åpneMeny();
    fireEvent.click(screen.getByText(knapp));
    await waitFor(() => expect(eksportInfo()).toBe("ikkeAttestert"));
    expect(screen.getByText(`${SPERRE}ikkeAttestert`)).toBeTruthy();
    expect(h.eksport.xlsx).not.toHaveBeenCalled();
    expect(h.eksport.csv).not.toHaveBeenCalled();
    expect(h.eksport.pdf).not.toHaveBeenCalled();
  });

  it("🔴 med «Ta med uattesterte» og fortsatt tomt: årsaken «ingen timer», ingen fil", async () => {
    render(<TimerRapportSide />);
    fireEvent.click(screen.getByLabelText(MENY_KRYSS));
    åpneMeny();
    fireEvent.click(screen.getByText("firma.timer.rapport.eksport.excel"));
    await waitFor(() => expect(eksportInfo()).toBe("ingenTimer"));
    expect(h.eksport.xlsx).not.toHaveBeenCalled();
  });

  it.each(["firma.timer.rapport.eksport.excel", "firma.timer.rapport.eksport.csv"])(
    "🔴 RETUR 2 V2: %s — rader finnes bare av en radtype malen har valgt bort: ingen fil, årsaken er radtypene",
    async (knapp) => {
      h.state.detaljSvar = { ...h.tomDetalj, timerader: [EN_RAD] };
      h.state.maler = [{ id: "m2", name: "Bare maskin", eierId: "u-leder", config: { radTyper: ["maskin"], format: "xlsx", mottaker: "intern" } }];
      render(<TimerRapportSide />);
      åpneMeny();
      velgMal("Bare maskin");
      await waitFor(() => expect(eksportInfo()).toBe("radtyper"));
      await åpneMenyIgjen();
      fireEvent.click(screen.getByText(knapp));
      await waitFor(() => expect(h.state.detaljFetch).toHaveLength(2));
      await waitFor(() => expect(eksportInfo()).toBe("radtyper"));
      // RETUR 1 V3: meldingen nevner malens radtyper.
      expect(screen.getByText(`${SPERRE}radtyper|timer.eksport.typeMaskin`)).toBeTruthy();
      expect(h.eksport.xlsx).not.toHaveBeenCalled();
      expect(h.eksport.csv).not.toHaveBeenCalled();
    },
  );

  it("🔴 RETUR 1 V1: PDF-mal, serveren svarer tomt, radene er av en radtype malen har valgt bort: sperren «radtyper»", async () => {
    h.state.detaljSvar = { ...h.tomDetalj, timerader: [EN_RAD] };
    h.state.pdfSvar = { tomtUtvalg: true };
    h.state.maler = [{ id: "m3", name: "Maskin-PDF", eierId: "u-leder", config: { radTyper: ["maskin"], format: "pdf", mottaker: "intern" } }];
    render(<TimerRapportSide />);
    åpneMeny();
    velgMal("Maskin-PDF");
    await waitFor(() => expect(h.state.pdfInput).toHaveLength(1));
    await waitFor(() => expect(eksportInfo()).toBe("radtyper"));
    expect(screen.getByText(`${SPERRE}radtyper|timer.eksport.typeMaskin`)).toBeTruthy();
    expect(h.eksport.pdf).not.toHaveBeenCalled();
  });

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
    velgMal("Kundemal");
    await waitFor(() => expect(h.state.pdfInput).toHaveLength(1));
    expect(h.state.pdfInput[0]).toMatchObject({ mottaker: "ekstern", oppsett: "poster", ansattVisning: "navn", fakturaTekster: expect.any(Object) });
  });

  it("🔴 innebygd Fakturagrunnlag til Excel: arket med postene, ikke dagens bok", async () => {
    h.state.detaljSvar = { ...h.tomDetalj, timerader: [EN_RAD] };
    render(<TimerRapportSide />);
    åpneMeny();
    velgMal("firma.timer.rapport.maler.fakturagrunnlag");
    // Fakturagrunnlag er PDF i malen; Excel-linja bruker malens oppsett etterpå.
    await waitFor(() => expect(h.state.pdfInput).toHaveLength(1));
    await åpneMenyIgjen();
    fireEvent.click(screen.getByText("firma.timer.rapport.eksport.excel"));
    await waitFor(() => expect(h.eksport.faktura).toHaveBeenCalledTimes(1));
    expect(h.eksport.xlsx).not.toHaveBeenCalled();
  });

  it("Lønnsgrunnlag (intern) er uendret: ingen oppsett i PDF-kallet, dagens Excel", async () => {
    h.state.detaljSvar = { ...h.tomDetalj, timerader: [EN_RAD] };
    render(<TimerRapportSide />);
    åpneMeny();
    velgMal("firma.timer.rapport.maler.lonnsgrunnlag");
    await waitFor(() => expect(h.eksport.xlsx).toHaveBeenCalledTimes(1));
    await åpneMenyIgjen();
    fireEvent.click(screen.getByText("firma.timer.rapport.eksport.pdf"));
    await waitFor(() => expect(h.state.pdfInput).toHaveLength(1));
    expect(h.state.pdfInput[0]).not.toHaveProperty("oppsett");
    expect(h.eksport.faktura).not.toHaveBeenCalled();
  });
});

describe("Oppsett «Linjer» (C, ordre 2026-12-12) — begge mottakere", () => {
  const linjerMal = (mottaker: "intern" | "ekstern", format: "pdf" | "xlsx") => ({
    id: `l-${mottaker}-${format}`,
    name: `Linjer ${mottaker} ${format}`,
    eierId: null,
    config: { radTyper: ["timer"], format, mottaker, oppsett: "linjer", ansattVisning: "nummer" },
  });

  it("🔴 intern PDF: oppsett «linjer», linjerTekster og posterTekster sendes, ingen fakturaTekster", async () => {
    h.state.maler = [linjerMal("intern", "pdf")];
    render(<TimerRapportSide />);
    åpneMeny();
    velgMal("Linjer intern pdf");
    await waitFor(() => expect(h.state.pdfInput).toHaveLength(1));
    const inn = h.state.pdfInput[0] as Record<string, unknown>;
    expect(inn).toMatchObject({ mottaker: "intern", oppsett: "linjer", linjerTekster: expect.any(Object), posterTekster: expect.any(Object) });
    expect(inn).not.toHaveProperty("fakturaTekster");
    const lt = inn.linjerTekster as { celleTekster: Record<string, string>; overskrifter: Record<string, string> };
    expect(Object.keys(lt.celleTekster).length).toBeGreaterThan(5);
    expect(lt.overskrifter.dato).toBeTruthy();
  });

  it("🔴 kunden PDF: linjene, ikke fakturagrunnlagets poster", async () => {
    h.state.maler = [linjerMal("ekstern", "pdf")];
    render(<TimerRapportSide />);
    åpneMeny();
    velgMal("Linjer ekstern pdf");
    await waitFor(() => expect(h.state.pdfInput).toHaveLength(1));
    const inn = h.state.pdfInput[0] as Record<string, unknown>;
    // RETUR 1 V4: uten posterTekster bygger api ikke linjene (kunden får stille gamle Detaljer).
    expect(inn).toMatchObject({ mottaker: "ekstern", oppsett: "linjer", ansattVisning: "nummer", linjerTekster: expect.any(Object), posterTekster: expect.any(Object) });
    expect(inn).not.toHaveProperty("fakturaTekster");
  });

  it("🔴 intern Excel: dagens bok med oppsett «linjer» (arket «Linjer» først)", async () => {
    h.state.detaljSvar = { ...h.tomDetalj, timerader: [EN_RAD] };
    h.state.maler = [linjerMal("intern", "xlsx")];
    render(<TimerRapportSide />);
    åpneMeny();
    velgMal("Linjer intern xlsx");
    await waitFor(() => expect(h.eksport.xlsx).toHaveBeenCalledTimes(1));
    expect((h.eksport.xlsx.mock.calls[0] as unknown[])[3]).toMatchObject({ oppsett: "linjer", mottaker: "intern" });
    expect(h.eksport.faktura).not.toHaveBeenCalled();
  });

  it("🔴 mal-redigereren viser Oppsett for intern, «Linjer» kan velges, «Arbeider 1, 2 …» bare for kunden", () => {
    h.state.maler = [{ id: "m1", name: "Min mal", eierId: "u-leder", config: { radTyper: ["timer"], format: "xlsx", mottaker: "intern" } }];
    const { container } = render(<TimerRapportSide />);
    åpneMeny();
    fireEvent.click(screen.getAllByText("firma.timer.rapport.maler.rediger").at(-1)!);
    const modal = container.querySelector("[data-mal-modal]") as HTMLElement;
    // Velg mottaker intern i modalen (uansett hvilken mal «Rediger» åpnet).
    fireEvent.click(Array.from(modal.querySelectorAll("button")).find((b) => b.textContent === "firma.timer.rapport.tilpasset.mottakerIntern")!);
    const valg = container.querySelector("[data-oppsett-valg]") as HTMLElement;
    expect(valg).not.toBeNull();
    const linjer = Array.from(valg.querySelectorAll("button")).find((b) => b.textContent?.startsWith("firma.timer.rapport.oppsett.linjer"));
    expect(linjer?.disabled).toBe(false);
    expect(linjer?.textContent).not.toContain("oppsett.kommer");
    expect(valg.textContent).not.toContain("firma.timer.rapport.oppsett.ansattSomNummer");
  });

  it("🔴 runde 65: hvert valg har en forhåndsvisning av eksempeldagen; «Én linje pr. jobb» har undertekst", () => {
    h.state.maler = [{ id: "m1", name: "Min mal", eierId: "u-leder", config: { radTyper: ["timer"], format: "xlsx", mottaker: "intern" } }];
    const { container } = render(<TimerRapportSide />);
    åpneMeny();
    fireEvent.click(screen.getAllByText("firma.timer.rapport.maler.rediger").at(-1)!);
    const valg = container.querySelector("[data-oppsett-valg]") as HTMLElement;
    expect(valg.textContent).toContain("firma.timer.rapport.oppsett.tittel");
    const vis = Array.from(valg.querySelectorAll("[data-forhandsvisning]")).map((e) => e.getAttribute("data-forhandsvisning"));
    expect(vis).toEqual(["poster", "dagbilag", "linjer"]);
    const poster = valg.querySelector("[data-forhandsvisning='poster']")!;
    // Alt på én linje, maskinen på underlinjen.
    expect(poster.querySelectorAll("[data-linje]")).toHaveLength(2);
    const linjer = valg.querySelector("[data-forhandsvisning='linjer']")!;
    // Hver registrering for seg: to registreringer (2 + 3 linjer), dato på hver registrerings første linje.
    expect(linjer.querySelectorAll("[data-linje]")).toHaveLength(5);
    expect(linjer.textContent!.split("firma.timer.rapport.oppsett.eksempel.dato").length - 1).toBe(2);
    expect(valg.textContent).toContain("firma.timer.rapport.oppsett.posterUndertekst");
  });

  it("🔴 eksempelet viser forskjellen (Kenneth 2026-12-14): to registreringer for 01.12 Ola, summen 7,50 pr. jobb", () => {
    h.state.maler = [{ id: "m1", name: "Min mal", eierId: "u-leder", config: { radTyper: ["timer"], format: "xlsx", mottaker: "intern" } }];
    const { container } = render(<TimerRapportSide />);
    åpneMeny();
    fireEvent.click(screen.getAllByText("firma.timer.rapport.maler.rediger").at(-1)!);
    const valg = container.querySelector("[data-oppsett-valg]") as HTMLElement;
    const E = "firma.timer.rapport.oppsett.eksempel.";
    const tekster = (vis: string) =>
      Array.from(valg.querySelectorAll(`[data-forhandsvisning='${vis}'] [data-linje]`)).map((l) =>
        Array.from(l.querySelectorAll("span")).map((s) => s.textContent).filter(Boolean).join(" "),
      );
    // «Hver registrering for seg»: to rader for 01.12 Ola, Timelønn 4,00 og 3,50.
    expect(tekster("linjer")).toEqual([
      `${E}dato ${E}ansatt ${E}timelonn 4,00`,
      `${E}overtid 1,00`,
      `${E}dato ${E}ansatt ${E}timelonn 3,50`,
      `${E}maskin 2,00`,
      `${E}diett 1`,
    ]);
    // «Én linje pr. jobb»: summen.
    expect(tekster("poster")).toEqual([`${E}dato ${E}ansatt ${E}timelonn 7,50 ${E}overtid 1,00 ${E}diett 1`, `${E}maskin 2,00`]);
    // «Ett bilag pr. dag» følger samme eksempeldag (dagens sum).
    expect(valg.querySelector("[data-forhandsvisning='dagbilag']")!.textContent).toContain(`${E}timelonn 7,50`);
  });

  it("🔴 runde 66: forhåndsvisningen holder seg inne i kortet (brytes, ingen tabell, min-w-0) og har ingen skillelinje i jobben", () => {
    // Testagenten målte 41 px utenfor kortet med tabellen. jsdom måler ikke layout, så testen krever det som
    // holder innholdet inne: ingen tabell (kan ikke brytes), linjer som brytes, og min-w-0 i grid-kortet og roten.
    h.state.maler = [{ id: "m1", name: "Min mal", eierId: "u-leder", config: { radTyper: ["timer"], format: "xlsx", mottaker: "intern" } }];
    const { container } = render(<TimerRapportSide />);
    åpneMeny();
    fireEvent.click(screen.getAllByText("firma.timer.rapport.maler.rediger").at(-1)!);
    const valg = container.querySelector("[data-oppsett-valg]") as HTMLElement;
    expect(valg.querySelector("table")).toBeNull();
    for (const kort of Array.from(valg.querySelectorAll("button"))) expect(kort.className).toMatch(/\bmin-w-0\b/);
    for (const vis of Array.from(valg.querySelectorAll("[data-forhandsvisning]"))) {
      expect(vis.className).toMatch(/\bmin-w-0\b/);
      expect(vis.className).toMatch(/\bbreak-words\b/);
      for (const l of Array.from(vis.querySelectorAll("[data-linje]"))) expect(l.className).not.toMatch(/\bborder/);
    }
    for (const l of Array.from(valg.querySelectorAll("[data-forhandsvisning='poster'] [data-linje], [data-forhandsvisning='linjer'] [data-linje]"))) {
      expect(l.className).toMatch(/\bflex-wrap\b/);
    }
  });

  it("🔴 kunden Excel: arket «Fakturagrunnlag» med linjene", async () => {
    h.state.detaljSvar = { ...h.tomDetalj, timerader: [EN_RAD] };
    h.state.maler = [linjerMal("ekstern", "xlsx")];
    render(<TimerRapportSide />);
    åpneMeny();
    velgMal("Linjer ekstern xlsx");
    await waitFor(() => expect(h.eksport.faktura).toHaveBeenCalledTimes(1));
    expect((h.eksport.faktura.mock.calls[0] as unknown[])[3]).toMatchObject({ oppsett: "linjer", ansattSomNummer: true });
    expect(h.eksport.xlsx).not.toHaveBeenCalled();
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

  it("🔴 malvalg endrer ikke krysset — heller ikke en gammel mal med taMedUattesterte: true", async () => {
    h.state.maler = [{ id: "g", name: "Gammel mal", eierId: "u-leder", config: { radTyper: ["timer"], format: "xlsx", mottaker: "intern", taMedUattesterte: true } }];
    render(<TimerRapportSide />);
    åpneMeny();
    velgMal("Gammel mal");
    expect((screen.getByLabelText(MENY_KRYSS) as HTMLInputElement).checked).toBe(false);
    fireEvent.click(screen.getByLabelText(MENY_KRYSS));
    await åpneMenyIgjen();
    velgMal("firma.timer.rapport.maler.fullEksport");
    expect((screen.getByLabelText(MENY_KRYSS) as HTMLInputElement).checked).toBe(true);
  });

  it("🔴 tom skjerm uten kryss: meldingen peker til filterraden, og eksporten gir samme melding uten fil", async () => {
    h.state.rapportTom = true;
    try {
      render(<TimerRapportSide />);
      expect(screen.getByText("firma.timer.rapport.tomAttesterte")).toBeTruthy();
      åpneMeny();
      fireEvent.click(screen.getByText("firma.timer.rapport.eksport.excel"));
      await waitFor(() => expect(eksportInfo()).toBe("ikkeAttestert"));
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
    velgMal("Kolonnemal");
    await waitFor(() => expect(h.eksport.xlsx).toHaveBeenCalledTimes(1));
    const opts = (h.eksport.xlsx.mock.calls[0] as unknown[])[3] as { valgteKolonner?: string[] };
    expect(opts.valgteKolonner).toEqual(["dato", "ansatt", "timer", "status"]);
  });

  it("uten krysset: malens kolonner som før", async () => {
    h.state.maler = [mal];
    h.state.detaljSvar = { ...h.tomDetalj, timerader: [{ ...EN_RAD, radstatus: "attestert" }] };
    render(<TimerRapportSide />);
    åpneMeny();
    velgMal("Kolonnemal");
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
    h.state.pdfSvar = { pdf: "AA==", filnavn: "k.pdf" };
    render(<TimerRapportSide />);
    fireEvent.click(screen.getByLabelText(MENY_KRYSS));
    velgKundemal();
    await waitFor(() => expect(h.state.pdfInput).toHaveLength(1));
    expect(h.state.pdfInput[0]).toMatchObject({ mottaker: "ekstern", taMedUattesterte: false });

    await åpneMenyIgjen();
    fireEvent.click(screen.getByText("firma.timer.rapport.eksport.excel"));
    await waitFor(() => expect(h.eksport.faktura).toHaveBeenCalledTimes(1));
    await åpneMenyIgjen();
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

  it("🔴 2: ekstern og uattesterte i perioden — opplysning (ikke sperre) bare på skjermen, med timene", async () => {
    h.state.maler = [kundemal("xlsx")];
    h.state.eksternTotaler = { attestert: 20, alle: 32.5 };
    h.state.detaljSvar = { ...h.tomDetalj, timerader: [{ ...EN_RAD, radstatus: "attestert" }] };
    const { container } = render(<TimerRapportSide />);
    expect(container.querySelector("[data-ekstern-opplysning]")).toBeNull();
    velgKundemal();
    const skjerm = container.querySelector('[data-ekstern-opplysning="skjerm"]') as HTMLElement;
    // RETUR 1 V2: attestert-tallet (20,00) står i opplysningen, ikke bare de uattesterte (12,50).
    expect(skjerm.textContent).toBe("firma.timer.rapport.ekstern.uattesterteUte:20,00/12,50");
    // Informasjon, ikke sperre: blå boks, ikke amber.
    expect(skjerm.className).toMatch(/\bbg-blue-50\b/);
    expect(skjerm.className).not.toMatch(/amber/);
    // Eksporten virker: fila lages.
    await waitFor(() => expect(h.eksport.faktura).toHaveBeenCalledTimes(1));
    await åpneMenyIgjen();
    expect(container.querySelector('[data-ekstern-opplysning="meny"]')).toBeNull();
  });

  it("🔴 2: med krysset og ekstern sier teksten at merkede rader ikke blir med", () => {
    h.state.maler = [kundemal("xlsx")];
    h.state.eksternTotaler = { attestert: 20, alle: 32.5 };
    const { container } = render(<TimerRapportSide />);
    fireEvent.click(screen.getByLabelText(MENY_KRYSS));
    velgKundemal();
    expect(container.querySelector('[data-ekstern-opplysning="skjerm"]')?.textContent).toBe("firma.timer.rapport.ekstern.merkedeUte:20,00/12,50");
  });

  it("2: alt attestert — ingen tekst", () => {
    h.state.maler = [kundemal("xlsx")];
    h.state.eksternTotaler = { attestert: 20, alle: 20 };
    const { container } = render(<TimerRapportSide />);
    velgKundemal();
    expect(container.querySelector("[data-ekstern-opplysning]")).toBeNull();
  });

  it("🔴 3: ingen attesterte rader til kunden — sperren sier at kunden bare får attesterte, ingen fil", async () => {
    h.state.maler = [kundemal("xlsx")];
    h.state.eksternTotaler = { attestert: 0, alle: 12.5 };
    h.state.detaljSvar = h.tomDetalj;
    const { container } = render(<TimerRapportSide />);
    fireEvent.click(screen.getByLabelText(MENY_KRYSS));
    velgKundemal();
    await waitFor(() => expect(eksportInfo()).toBe("ekstern"));
    expect(screen.getByText(`${SPERRE}ekstern`)).toBeTruthy();
    // Attestert 0: ingen opplysning som sier at eksporten tar med noe.
    expect(container.querySelector("[data-ekstern-opplysning]")).toBeNull();
    expect(h.eksport.faktura).not.toHaveBeenCalled();
    expect(h.eksport.xlsx).not.toHaveBeenCalled();
  });

  it("🔴 kundemal valgt mens skjermen står på Intern: sperren er likevel «ekstern» (årsaken fra malen, ikke skjermen)", async () => {
    h.state.maler = [kundemal("pdf")];
    h.state.pdfSvar = { tomtUtvalg: true };
    render(<TimerRapportSide />);
    velgKundemal();
    await waitFor(() => expect(eksportInfo()).toBe("ekstern"));
    expect(h.eksport.pdf).not.toHaveBeenCalled();
  });

  it("🔴 rapporten laster ennå: sperren «laster», ikke et stille klikk", async () => {
    h.state.rapportLaster = true;
    render(<TimerRapportSide />);
    åpneMeny();
    velgMal("firma.timer.rapport.maler.fullEksport");
    await waitFor(() => expect(eksportInfo()).toBe("laster"));
    expect(h.eksport.xlsx).not.toHaveBeenCalled();
  });

  it("🔴 sperren står ved knappen, ikke som banner øverst", async () => {
    h.state.maler = [kundemal("xlsx")];
    render(<TimerRapportSide />);
    velgKundemal();
    await waitFor(() => expect(eksportInfo()).toBe("ekstern"));
    const knapp = screen.getByText("firma.timer.rapport.eksport.knapp").closest("button")!;
    expect(knapp.parentElement!.contains(document.querySelector("[data-eksport-info]"))).toBe(true);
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
    velgMal("Kundemal");
    expect(container.querySelector("[data-maskin]")).toBeNull();
  });
});

describe("Ordre 2026-12-12 — PDF åpnes også i ny fane (Kenneth: «ja, PDF i ny fane»)", () => {
  const meldingVedKnappen = () => document.querySelector("[data-eksport-info]")?.textContent ?? "";

  it("🔴 malklikk (PDF): fanen åpnes i klikket, før første await, og får PDF-en", async () => {
    h.state.pdfSvar = { pdf: "AA==", filnavn: "f.pdf" };
    render(<TimerRapportSide />);
    åpneMeny();
    velgMal("firma.timer.rapport.maler.fakturagrunnlag");
    // Synkront etter klikket — ingen waitFor: popup-sperren slipper bare fanen gjennom i klikket.
    expect(h.fane.apne).toHaveBeenCalledTimes(1);
    expect(h.state.pdfInput).toHaveLength(0);
    await waitFor(() => expect(h.fane.vis).toHaveBeenCalledWith(h.fane.siste, "AA=="));
    expect(h.eksport.pdf).toHaveBeenCalledTimes(1);
    expect(h.fane.siste?.close).not.toHaveBeenCalled();
    await waitFor(() => expect(meldingVedKnappen()).toBe("firma.timer.rapport.eksport.lastetNedApnet"));
  });

  it("🔴 PDF-linjen i menyen: fanen åpnes i klikket og får PDF-en", async () => {
    h.state.pdfSvar = { pdf: "BB==", filnavn: "p.pdf" };
    render(<TimerRapportSide />);
    åpneMeny();
    fireEvent.click(screen.getByText("firma.timer.rapport.eksport.pdf"));
    expect(h.fane.apne).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(h.fane.vis).toHaveBeenCalledWith(h.fane.siste, "BB=="));
    await waitFor(() => expect(meldingVedKnappen()).toBe("firma.timer.rapport.eksport.lastetNedApnet"));
  });

  it("🔴 sperre (tomt utvalg): fanen lukkes, ingen visning, årsaken ved knappen", async () => {
    h.state.pdfSvar = { tomtUtvalg: true };
    render(<TimerRapportSide />);
    åpneMeny();
    fireEvent.click(screen.getByText("firma.timer.rapport.eksport.pdf"));
    await waitFor(() => expect(eksportInfo()).toMatch(/^(ekstern|ikkeAttestert|radtyper|ingenTimer)$/));
    expect(h.fane.siste?.close).toHaveBeenCalledTimes(1);
    expect(h.fane.vis).not.toHaveBeenCalled();
    expect(h.eksport.pdf).not.toHaveBeenCalled();
  });

  it("🔴 feil: fanen lukkes og feilen vises", async () => {
    h.state.pdfSvar = new Error("render nede");
    const feil = vi.spyOn(console, "error").mockImplementation(() => {});
    render(<TimerRapportSide />);
    åpneMeny();
    fireEvent.click(screen.getByText("firma.timer.rapport.eksport.pdf"));
    await waitFor(() => expect(h.fane.siste?.close).toHaveBeenCalledTimes(1));
    expect(h.fane.vis).not.toHaveBeenCalled();
    expect(await screen.findByText((tekst) => tekst.includes("firma.timer.rapport.eksport.pdfFeilet"))).toBeTruthy();
    feil.mockRestore();
  });

  it("🔴 blokkert fane: fila lastes bare ned, og meldingen er som før", async () => {
    h.fane.blokkert = true;
    h.state.pdfSvar = { pdf: "AA==", filnavn: "b.pdf" };
    render(<TimerRapportSide />);
    åpneMeny();
    fireEvent.click(screen.getByText("firma.timer.rapport.eksport.pdf"));
    await waitFor(() => expect(h.eksport.pdf).toHaveBeenCalledTimes(1));
    expect(h.fane.vis).not.toHaveBeenCalled();
    await waitFor(() => expect(meldingVedKnappen()).toBe("firma.timer.rapport.eksport.lastetNed"));
  });

  it("🔴 brukeren lukket den tomme fanen: fila lastes ned, meldingen sier ikke «åpnet»", async () => {
    h.state.pdfSvar = { pdf: "AA==", filnavn: "l.pdf" };
    render(<TimerRapportSide />);
    åpneMeny();
    fireEvent.click(screen.getByText("firma.timer.rapport.eksport.pdf"));
    h.fane.siste!.closed = true;
    await waitFor(() => expect(h.eksport.pdf).toHaveBeenCalledTimes(1));
    expect(h.fane.vis).not.toHaveBeenCalled();
    await waitFor(() => expect(meldingVedKnappen()).toBe("firma.timer.rapport.eksport.lastetNed"));
  });

  it("🔴 Excel og CSV åpner ingen fane", async () => {
    h.state.detaljSvar = { ...h.tomDetalj, timerader: [EN_RAD] };
    render(<TimerRapportSide />);
    åpneMeny();
    fireEvent.click(screen.getByText("firma.timer.rapport.eksport.excel"));
    await waitFor(() => expect(h.eksport.xlsx).toHaveBeenCalledTimes(1));
    await åpneMenyIgjen();
    fireEvent.click(screen.getByText("firma.timer.rapport.eksport.csv"));
    await waitFor(() => expect(h.eksport.csv).toHaveBeenCalledTimes(1));
    expect(h.fane.apne).not.toHaveBeenCalled();
  });

  it("🔴 rapporten laster: ingen fane åpnes", async () => {
    h.state.rapportLaster = true;
    render(<TimerRapportSide />);
    åpneMeny();
    fireEvent.click(screen.getByText("firma.timer.rapport.eksport.pdf"));
    await waitFor(() => expect(eksportInfo()).toBe("laster"));
    expect(h.fane.apne).not.toHaveBeenCalled();
  });
});

describe("RETUR runde 63 — periode uten timer: knappen er aktiv og sier hvorfor (Kenneth: «en blokering må fortelle hva som er feil»)", () => {
  const knapp = () => screen.getByText("firma.timer.rapport.eksport.knapp").closest("button") as HTMLButtonElement;
  const ingentingSendt = () => {
    expect(h.fane.apne).not.toHaveBeenCalled();
    expect(h.state.pdfInput).toHaveLength(0);
    expect(h.state.detaljFetch).toHaveLength(0);
    expect(h.state.rapportFetch).toHaveLength(0);
    expect(h.eksport.pdf).not.toHaveBeenCalled();
    expect(h.eksport.xlsx).not.toHaveBeenCalled();
    expect(h.eksport.csv).not.toHaveBeenCalled();
    expect(h.eksport.faktura).not.toHaveBeenCalled();
  };
  beforeEach(() => { h.state.periodeUtenTimer = true; });

  it("🔴 Eksporter-knappen er IKKE deaktivert når perioden er uten timer", () => {
    render(<TimerRapportSide />);
    expect(knapp().disabled).toBe(false);
  });

  it.each([
    "firma.timer.rapport.eksport.pdf",
    "firma.timer.rapport.eksport.excel",
    "firma.timer.rapport.eksport.csv",
  ])("🔴 %s: «ingen timer i perioden» ved knappen, ingen fane og ingen serverkall", async (linje) => {
    render(<TimerRapportSide />);
    åpneMeny();
    fireEvent.click(screen.getByText(linje));
    await waitFor(() => expect(eksportInfo()).toBe("ingenTimer"));
    expect(screen.getByRole("status").textContent).toContain(`${SPERRE}ingenTimer`);
    ingentingSendt();
  });

  it.each([
    "firma.timer.rapport.maler.fakturagrunnlag",
    "firma.timer.rapport.maler.fullEksport",
  ])("🔴 malklikk %s: samme melding, ingen fane og ingen serverkall", async (mal) => {
    render(<TimerRapportSide />);
    åpneMeny();
    velgMal(mal);
    await waitFor(() => expect(eksportInfo()).toBe("ingenTimer"));
    ingentingSendt();
  });
});

describe("Filter fra lenken (Kenneth 2026-12-13 «Ja, bestill»)", () => {
  const sisteRapportInput = () => {
    // Skjermens spørring: hver visning spør firmaPeriodeRapport fire ganger (skjerm, statuskort og kundens
    // to), så skjermens er den første av de fire siste. Den siste har alltid taMedUattesterte: true.
    const r = h.state.queryInput.filter((q) => q.navn === "timer.rapport.firmaPeriodeRapport");
    return r[r.length - 4]!.input as Record<string, unknown>;
  };
  const PERIODE = "fra=2026-11-01&til=2026-11-30";

  it("🔴 siden åpner med fra, til, uattesterte, prosjekt og ansatt fra adressen", () => {
    h.state.adresse = `${PERIODE}&uattesterte=1&prosjekt=p1&ansatt=a1`;
    h.state.prosjektListe = [{ id: "p1", name: "Prosjekt 1" }];
    h.state.ansattListe = [{ id: "a1", name: "Kari" }];
    const { container } = render(<TimerRapportSide />);
    const datoer = Array.from(container.querySelectorAll('input[type="date"]')) as HTMLInputElement[];
    expect(datoer.map((d) => d.value)).toEqual(["2026-11-01", "2026-11-30"]);
    const i = sisteRapportInput();
    expect(i).toMatchObject({ fra: "2026-11-01", til: "2026-11-30", prosjektId: "p1", ansattId: "a1", taMedUattesterte: true });
    // Adressen er alt riktig: ingen omskriving.
    expect(h.nav.replace).not.toHaveBeenCalled();
  });

  it("🔴 prosjekt/ansatt som ikke finnes i firmaets lister → «Alle», og adressen rettes", () => {
    h.state.adresse = `${PERIODE}&prosjekt=fremmed&ansatt=fremmed`;
    h.state.prosjektListe = [{ id: "p1", name: "Prosjekt 1" }];
    h.state.ansattListe = [{ id: "a1", name: "Kari" }];
    render(<TimerRapportSide />);
    const i = sisteRapportInput();
    expect(i.prosjektId).toBeUndefined();
    expect(i.ansattId).toBeUndefined();
    expect(h.nav.replace).toHaveBeenLastCalledWith(`/dashbord/firma/timer/rapport?${PERIODE}`, { scroll: false });
  });

  it("🔴 ugyldig periode → dagens standard", () => {
    h.state.adresse = "fra=2020-05-30&til=2020-05-01";
    render(<TimerRapportSide />);
    const i = sisteRapportInput();
    expect(i.fra).not.toBe("2020-05-30");
    expect(i.til).not.toBe("2020-05-01");
    expect(h.nav.replace).toHaveBeenLastCalledWith("/dashbord/firma/timer/rapport", { scroll: false });
  });

  it("🔴 hjelpefanen sier at adressen kan deles", () => {
    render(<TimerRapportSide />);
    fireEvent.click(screen.getByTitle("hjelp.tittel"));
    expect(document.querySelector("[data-hjelp='delLenke']")?.textContent).toBe("firma.timer.rapport.hjelp.delLenke");
  });

  it("🔴 uten parametere: ingen omskriving av adressen", () => {
    render(<TimerRapportSide />);
    expect(h.nav.replace).not.toHaveBeenCalled();
  });

  it("🔴 endring av filteret oppdaterer adressen med replace (ingen ny historikk)", () => {
    const { container } = render(<TimerRapportSide />);
    const [fraInput] = Array.from(container.querySelectorAll('input[type="date"]')) as HTMLInputElement[];
    fireEvent.change(fraInput!, { target: { value: "2026-01-02" } });
    const url = h.nav.replace.mock.calls.at(-1)![0];
    expect(url).toMatch(/^\/dashbord\/firma\/timer\/rapport\?fra=2026-01-02&til=\d{4}-\d{2}-\d{2}$/);
    const kryss = container.querySelector('input[type="checkbox"][title="firma.timer.rapport.eksport.taMedUattesterteHint"]')
      ?? (screen.getByText("firma.timer.rapport.eksport.taMedUattesterte").closest("label")!.querySelector("input") as HTMLInputElement);
    fireEvent.click(kryss!);
    expect(h.nav.replace.mock.calls.at(-1)![0]).toMatch(/&uattesterte=1$/);
  });
});

describe("«Denne måneden» = 01. til i dag (Kenneth 2026-12-13 «denne måneden 01.12 - dd.mm»)", () => {
  const iDag = () => {
    const n = new Date();
    const p = (x: number) => String(x).padStart(2, "0");
    return { fra: `${n.getFullYear()}-${p(n.getMonth() + 1)}-01`, til: `${n.getFullYear()}-${p(n.getMonth() + 1)}-${p(n.getDate())}` };
  };

  it("🔴 siden åpner uten parametere med første dag i måneden til i dag, i lokal tid", () => {
    const { container } = render(<TimerRapportSide />);
    const datoer = Array.from(container.querySelectorAll('input[type="date"]')) as HTMLInputElement[];
    expect(datoer.map((d) => d.value)).toEqual([iDag().fra, iDag().til]);
    expect(h.nav.replace).not.toHaveBeenCalled();
  });

  it("🔴 hurtigvalget «Denne måneden» gir det samme etter et annet valg", () => {
    const { container } = render(<TimerRapportSide />);
    fireEvent.click(screen.getByText("firma.timer.rapport.filter.forrigeMaaneden"));
    fireEvent.click(screen.getByText("firma.timer.rapport.filter.denneMaaneden"));
    const datoer = Array.from(container.querySelectorAll('input[type="date"]')) as HTMLInputElement[];
    expect(datoer.map((d) => d.value)).toEqual([iDag().fra, iDag().til]);
  });
});

describe("Runde 67: siden følger adressen når den endres utenfra", () => {
  const datoer = (c: HTMLElement) => (Array.from(c.querySelectorAll('input[type="date"]')) as HTMLInputElement[]).map((d) => d.value);
  const rapportInput = () => {
    // Skjermens spørring: hver visning spør firmaPeriodeRapport fire ganger (skjerm, statuskort og kundens
    // to), så skjermens er den første av de fire siste. Den siste har alltid taMedUattesterte: true.
    const r = h.state.queryInput.filter((q) => q.navn === "timer.rapport.firmaPeriodeRapport");
    return r[r.length - 4]!.input as Record<string, unknown>;
  };

  it("🔴 ny lenke mens siden står åpen (eller tilbake/fram) setter valgene fra adressen", () => {
    h.state.adresse = "fra=2026-11-01&til=2026-11-30";
    const { container, rerender } = render(<TimerRapportSide />);
    expect(datoer(container)).toEqual(["2026-11-01", "2026-11-30"]);
    h.state.adresse = "fra=2026-10-01&til=2026-10-31&uattesterte=1";
    rerender(<TimerRapportSide />);
    expect(datoer(container)).toEqual(["2026-10-01", "2026-10-31"]);
    expect(rapportInput()).toMatchObject({ fra: "2026-10-01", til: "2026-10-31", taMedUattesterte: true });
    // Adressen var allerede riktig: siden skriver den ikke om.
    expect(h.nav.replace).not.toHaveBeenCalled();
  });

  it("🔴 ingen løkke: adressen siden selv skrev, også en eldre skriving, setter ikke valgene tilbake", () => {
    const { container, rerender } = render(<TimerRapportSide />);
    const [fraInput] = Array.from(container.querySelectorAll('input[type="date"]')) as HTMLInputElement[];
    fireEvent.change(fraInput!, { target: { value: "2026-01-02" } });
    const forste = h.nav.replace.mock.calls.at(-1)![0].split("?")[1]!;
    fireEvent.change(fraInput!, { target: { value: "2026-01-03" } });
    const andre = h.nav.replace.mock.calls.at(-1)![0].split("?")[1]!;
    const kall = h.nav.replace.mock.calls.length;
    // Navigasjonen kommer etter begge endringene: først den eldre skrivingen, så den nyeste.
    h.state.adresse = forste;
    rerender(<TimerRapportSide />);
    expect(datoer(container)[0]).toBe("2026-01-03");
    h.state.adresse = andre;
    rerender(<TimerRapportSide />);
    expect(datoer(container)[0]).toBe("2026-01-03");
    expect(h.nav.replace.mock.calls.length).toBe(kall);
  });

  it("🔴 GATE D V1: A → B → tilbake til A gir valgene fra A igjen", () => {
    const A = "fra=2026-11-01&til=2026-11-30";
    const B = "fra=2026-10-01&til=2026-10-31&uattesterte=1";
    h.state.adresse = A;
    const { container, rerender } = render(<TimerRapportSide />);
    h.state.adresse = B;
    rerender(<TimerRapportSide />);
    expect(datoer(container)).toEqual(["2026-10-01", "2026-10-31"]);
    h.state.adresse = A;
    rerender(<TimerRapportSide />);
    expect(datoer(container)).toEqual(["2026-11-01", "2026-11-30"]);
    expect(rapportInput()).toMatchObject({ fra: "2026-11-01", til: "2026-11-30", taMedUattesterte: false });
  });

  it("🔴 GATE D V2: ny adresse med ansatt mens siden står åpen gir ansattId i spørringen", () => {
    h.state.ansattListe = [{ id: "a1", name: "Kari" }];
    const { rerender } = render(<TimerRapportSide />);
    expect(rapportInput().ansattId).toBeUndefined();
    h.state.adresse = "fra=2026-11-01&til=2026-11-30&ansatt=a1";
    rerender(<TimerRapportSide />);
    expect(rapportInput()).toMatchObject({ fra: "2026-11-01", ansattId: "a1" });
  });

  it("🔴 tilbake til adressen uten parametere gir standardperioden", () => {
    h.state.adresse = "fra=2026-11-01&til=2026-11-30&prosjekt=p1";
    h.state.prosjektListe = [{ id: "p1", name: "P1" }];
    const { container, rerender } = render(<TimerRapportSide />);
    h.state.adresse = "";
    rerender(<TimerRapportSide />);
    expect(datoer(container)[0]).toMatch(/-01$/);
    expect(rapportInput().prosjektId).toBeUndefined();
  });
});

describe("Eksportlenken (Kenneth 2026-12-14: «Lenken åpner vinduet direkte»)", () => {
  const modal = () => document.querySelector("[data-mal-modal]") as HTMLElement | null;
  const valgtOppsett = () =>
    Array.from(modal()!.querySelectorAll('button[aria-pressed="true"]'))
      .map((b) => b.textContent ?? "")
      .find((t) => t.startsWith("firma.timer.rapport.oppsett."));
  const navn = () => (modal()!.querySelector("input[type='text'], input:not([type])") as HTMLInputElement).value;
  const sisteAdresse = () => h.nav.replace.mock.calls.at(-1)![0];

  it("🔴 eksport=faktura&oppsett=linjer åpner Fakturagrunnlag med «Linjer» valgt", () => {
    h.state.adresse = "eksport=faktura&oppsett=linjer";
    render(<TimerRapportSide />);
    expect(modal()).not.toBeNull();
    expect(navn()).toBe("firma.timer.rapport.maler.fakturagrunnlag");
    expect(valgtOppsett()).toMatch(/^firma\.timer\.rapport\.oppsett\.linjer/);
    // Adressen var riktig: siden skriver den ikke om mens vinduet står åpent.
    expect(h.nav.replace).not.toHaveBeenCalled();
  });

  it("🔴 uten oppsett: malens eget oppsett («Poster»)", () => {
    h.state.adresse = "eksport=faktura";
    render(<TimerRapportSide />);
    expect(valgtOppsett()).toMatch(/^firma\.timer\.rapport\.oppsett\.poster/);
  });

  it("🔴 negativkontroll: ukjent mal eller ukjent oppsett åpner ingenting og gir ingen feil", () => {
    for (const adresse of ["eksport=tull", "eksport=faktura&oppsett=tull", "oppsett=linjer"]) {
      h.state.adresse = adresse;
      render(<TimerRapportSide />);
      expect(modal()).toBeNull();
      cleanup();
    }
  });

  it("🔴 lukking fjerner eksport/oppsett fra adressen; filtrene står", () => {
    h.state.adresse = "fra=2026-11-01&til=2026-11-30&eksport=faktura&oppsett=linjer";
    render(<TimerRapportSide />);
    expect(modal()).not.toBeNull();
    fireEvent.click(screen.getByText("firma.timer.rapport.tilpasset.avbryt"));
    expect(modal()).toBeNull();
    expect(sisteAdresse()).toBe("/dashbord/firma/timer/rapport?fra=2026-11-01&til=2026-11-30");
    expect(h.nav.replace).toHaveBeenLastCalledWith(expect.any(String), { scroll: false });
  });

  it("🔴 ingenting lagres: ingen mutasjon og ingen «sist brukt»", () => {
    h.state.adresse = "eksport=faktura&oppsett=linjer";
    render(<TimerRapportSide />);
    fireEvent.click(screen.getByText("firma.timer.rapport.tilpasset.avbryt"));
    expect(h.lagring.mutasjon).not.toHaveBeenCalled();
    expect(h.lagring.sistBrukt).not.toHaveBeenCalled();
  });

  it("🔴 lenke utenfra mens siden står åpen åpner vinduet; Avbryt fjerner eksport/oppsett, filtrene står", () => {
    h.state.adresse = "fra=2026-11-01&til=2026-11-30";
    const { rerender } = render(<TimerRapportSide />);
    expect(modal()).toBeNull();
    // Samme filtre, bare lenken kommer til: ingen filterendring som skriver adressen på nytt.
    h.state.adresse = "fra=2026-11-01&til=2026-11-30&eksport=faktura&oppsett=linjer";
    rerender(<TimerRapportSide />);
    expect(modal()).not.toBeNull();
    expect(valgtOppsett()).toMatch(/^firma\.timer\.rapport\.oppsett\.linjer/);
    expect(h.nav.replace).not.toHaveBeenCalled();
    // RETUR 1 (E12): lenken utenfra må også fjernes når vinduet lukkes.
    fireEvent.click(screen.getByText("firma.timer.rapport.tilpasset.avbryt"));
    expect(modal()).toBeNull();
    expect(h.nav.replace).toHaveBeenLastCalledWith("/dashbord/firma/timer/rapport?fra=2026-11-01&til=2026-11-30", { scroll: false });
  });

  it("vinduet åpnet fra menyen (ikke lenken) skriver ikke eksport i adressen", () => {
    render(<TimerRapportSide />);
    åpneMeny();
    fireEvent.click(screen.getAllByText("firma.timer.rapport.maler.rediger").at(-1)!);
    expect(modal()).not.toBeNull();
    expect(h.nav.replace).not.toHaveBeenCalled();
  });
});

describe("Oppsettlenken (Kenneth 2026-12-14: tabellen i valgt oppsett, uten vinduet)", () => {
  const modal = () => document.querySelector("[data-mal-modal]");
  const linjerTabell = () => document.querySelector("[data-kategorisum]");
  beforeEach(() => {
    h.state.ekteDetaljer = true;
    h.state.skjermDetalj = { ...h.tomDetalj, timerader: [EN_RAD] };
  });

  it("🔴 oppsett=linjer viser linjer-tabellen og åpner ikke vinduet; ingenting lagres", () => {
    h.state.adresse = "fra=2026-11-01&til=2026-11-30&oppsett=linjer";
    render(<TimerRapportSide />);
    expect(modal()).toBeNull();
    expect(linjerTabell()).not.toBeNull();
    expect(h.lagring.mutasjon).not.toHaveBeenCalled();
    expect(h.lagring.sistBrukt).not.toHaveBeenCalled();
  });

  it("🔴 negativkontroll: uten oppsett, ukjent eller ikke bygget oppsett gir dagens visning", () => {
    for (const adresse of ["", "oppsett=tull", "oppsett=dagbilag", "oppsett=poster"]) {
      h.state.adresse = adresse;
      render(<TimerRapportSide />);
      expect(modal()).toBeNull();
      expect(linjerTabell()).toBeNull();
      cleanup();
    }
  });

  it("🔴 lenke utenfra mens siden står åpen bytter tabellen, uten vinduet", () => {
    h.state.adresse = "fra=2026-11-01&til=2026-11-30";
    const { rerender } = render(<TimerRapportSide />);
    expect(linjerTabell()).toBeNull();
    h.state.adresse = "fra=2026-11-01&til=2026-11-30&oppsett=linjer";
    rerender(<TimerRapportSide />);
    expect(modal()).toBeNull();
    expect(linjerTabell()).not.toBeNull();
  });

  it("med eksport= gjelder eksportlenken som før: vinduet åpnes", () => {
    h.state.adresse = "eksport=faktura&oppsett=linjer";
    render(<TimerRapportSide />);
    expect(modal()).not.toBeNull();
  });
});

describe("«Hver registrering for seg» (Kenneth 2026-12-16): Fra/Til som standard + dagssum", () => {
  const RAD2 = { ...EN_RAD, id: "t2", fraTid: "15:30", tilTid: "16:00", timer: 0.5 };
  const DAGSSUM = "firma.timer.rapport.linjer.dagssumLinje:";
  const STANDARD_FAKTURA = ["dato", "prosjekt", "type", "betegnelse", "aktivitet", "fraTid", "tilTid", "timer", "maskintimer", "antall", "belop", "mengde", "enhet", "beskrivelse"];

  it("🔴 Fakturagrunnlag: Fra og Til står etter Aktivitet, før Timer, i eksporten", async () => {
    render(<TimerRapportSide />);
    åpneMeny();
    velgMal("firma.timer.rapport.maler.fakturagrunnlag");
    await waitFor(() => expect(h.state.pdfInput).toHaveLength(1));
    expect((h.state.pdfInput[0] as { kolonner: string[] }).kolonner).toEqual(STANDARD_FAKTURA);
  });

  it("🔴 Fakturagrunnlag med «Hver registrering for seg»: tabellen har Fra og Til mellom Aktivitet og Timer", () => {
    h.state.ekteDetaljer = true;
    h.state.skjermDetalj = { ...h.tomDetalj, timerader: [{ ...EN_RAD, radstatus: "attestert" }] };
    h.state.adresse = "eksport=faktura&oppsett=linjer";
    const { container } = render(<TimerRapportSide />);
    // Hodets kolonner (unike, i rekkefølge); kolonne-id-ene er Detaljer-nøklene.
    const hode = Array.from(new Set(Array.from(container.querySelectorAll("[data-kolonne]")).map((e) => e.getAttribute("data-kolonne"))));
    const i = (k: string) => hode.indexOf(k);
    expect(i("aktivitet")).toBeGreaterThan(-1);
    expect(hode.slice(i("aktivitet"), i("aktivitet") + 4)).toEqual(["aktivitet", "fraTid", "tilTid", "timer"]);
  });

  it("🔴 to linjer samme dag: sumlinjen står i tabellen; én linje gir ingen", () => {
    h.state.ekteDetaljer = true;
    h.state.adresse = "oppsett=linjer";
    h.state.skjermDetalj = { ...h.tomDetalj, timerader: [EN_RAD, RAD2] };
    const { container, unmount } = render(<TimerRapportSide />);
    expect(container.textContent).toContain(`${DAGSSUM}8,00`);
    unmount();
    h.state.skjermDetalj = { ...h.tomDetalj, timerader: [EN_RAD] };
    const { container: c2 } = render(<TimerRapportSide />);
    expect(c2.textContent).not.toContain(DAGSSUM);
  });

  it("🔴 mal med dagssum av: ingen sumlinje i tabellen, og eksporten får dagssum: false", async () => {
    h.state.ekteDetaljer = true;
    h.state.skjermDetalj = { ...h.tomDetalj, timerader: [EN_RAD, RAD2] };
    h.state.maler = [{ id: "m1", name: "Uten dagssum", eierId: null, config: { radTyper: ["timer"], format: "pdf", mottaker: "intern", oppsett: "linjer", dagssum: false } }];
    const { container } = render(<TimerRapportSide />);
    åpneMeny();
    velgMal("Uten dagssum");
    await waitFor(() => expect(h.state.pdfInput).toHaveLength(1));
    expect((h.state.pdfInput[0] as { dagssum?: boolean }).dagssum).toBe(false);
    expect(container.textContent).not.toContain(DAGSSUM);
  });

  it("kontroll: lagret mal uten feltet (eldre) gir dagssum på", async () => {
    h.state.maler = [{ id: "m1", name: "Gammel", eierId: null, config: { radTyper: ["timer"], format: "pdf", mottaker: "intern", oppsett: "linjer" } }];
    render(<TimerRapportSide />);
    åpneMeny();
    velgMal("Gammel");
    await waitFor(() => expect(h.state.pdfInput).toHaveLength(1));
    expect((h.state.pdfInput[0] as { dagssum?: boolean }).dagssum).toBe(true);
  });
});

describe("RETUR 1 2026-12-16 — «Dagssum» i «Velg parameter» (Kenneth: «den er heller ikke med som parameter»)", () => {
  const RAD2 = { ...EN_RAD, id: "t2", fraTid: "15:30", tilTid: "16:00", timer: 0.5 };
  const DAGSSUM = "firma.timer.rapport.linjer.dagssumLinje:";
  const felt = (id: string, i = -1) => Array.from(document.querySelectorAll(`[data-velger-felt="${id}"]`)).at(i) as HTMLButtonElement | undefined;
  const åpneVelger = (i = -1) => fireEvent.click(screen.getAllByText("kolonne.velgParameter").at(i)!);
  beforeEach(() => {
    h.state.ekteVelger = true;
  });
  afterEach(() => {
    h.state.ekteVelger = false;
  });

  it("🔴 Linjer: klikk på «Dagssum» fjerner sumlinjen, nytt klikk gir den tilbake (S15)", () => {
    h.state.ekteDetaljer = true;
    h.state.adresse = "oppsett=linjer";
    h.state.skjermDetalj = { ...h.tomDetalj, timerader: [EN_RAD, RAD2] };
    const { container } = render(<TimerRapportSide />);
    expect(container.textContent).toContain(DAGSSUM);
    åpneVelger();
    expect(felt("__dagssum__")!.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(felt("__dagssum__")!);
    expect(container.textContent).not.toContain(DAGSSUM);
    expect(felt("__dagssum__")!.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(felt("__dagssum__")!);
    expect(container.textContent).toContain(DAGSSUM);
  });

  it("🔴 «Én linje pr. jobb» har ikke valget «Dagssum»; Linjer har det (S16)", () => {
    h.state.ekteDetaljer = true;
    const { unmount } = render(<TimerRapportSide />);
    åpneVelger();
    expect(felt("timer")).toBeDefined();
    expect(felt("__dagssum__")).toBeUndefined();
    unmount();
    h.state.adresse = "oppsett=linjer";
    render(<TimerRapportSide />);
    åpneVelger();
    expect(felt("__dagssum__")).toBeDefined();
  });

  it("🔴 «Lagre som min» og «Lagre» med dagssum av sender config.dagssum === false (S18)", async () => {
    // Ny mal (create): lenken åpner Fakturagrunnlag med Linjer i vinduet.
    h.state.adresse = "eksport=faktura&oppsett=linjer";
    const { unmount } = render(<TimerRapportSide />);
    åpneVelger();
    fireEvent.click(felt("__dagssum__")!);
    fireEvent.click(screen.getByText("firma.timer.rapport.tilpasset.lagreSomMin"));
    await waitFor(() => expect(h.lagring.mutasjon).toHaveBeenCalledTimes(1));
    expect((h.lagring.mutasjon.mock.calls[0]![0] as { config: { dagssum: unknown } }).config.dagssum).toBe(false);
    unmount();

    // Lagret mal (update).
    h.lagring.mutasjon.mockClear();
    h.state.adresse = "";
    h.state.maler = [{ id: "m1", name: "Min mal", eierId: "u-leder", config: { radTyper: ["timer"], format: "xlsx", mottaker: "intern", oppsett: "linjer" } }];
    render(<TimerRapportSide />);
    åpneMeny();
    // «Rediger» i raden til «Min mal» (ikke en innebygd).
    let rad: HTMLElement | null = screen.getByText((tekst) => tekst.startsWith("Min mal"));
    while (rad && !Array.from(rad.querySelectorAll("button")).some((b) => b.textContent === "firma.timer.rapport.maler.rediger")) rad = rad.parentElement;
    fireEvent.click(Array.from(rad!.querySelectorAll("button")).find((b) => b.textContent === "firma.timer.rapport.maler.rediger")!);
    expect((document.querySelector("[data-mal-modal] input") as HTMLInputElement).value).toBe("Min mal");
    åpneVelger();
    fireEvent.click(felt("__dagssum__")!);
    fireEvent.click(screen.getByText("firma.timer.rapport.tilpasset.lagre"));
    await waitFor(() => expect(h.lagring.mutasjon).toHaveBeenCalledTimes(1));
    const kall = h.lagring.mutasjon.mock.calls[0]![0] as { id?: string; config: { dagssum: unknown } };
    expect(kall.id).toBe("m1");
    expect(kall.config.dagssum).toBe(false);
  });
});

describe("Fra–til i kundens postform (Kenneth 2026-12-16: «entreprenøren skal kunne ta Fra/Til bort -> ved hjelp av parametre»)", () => {
  const harKol = (c: HTMLElement) => c.querySelector('[data-kolonne="fraTil"]') !== null;
  const felt = (id: string) => Array.from(document.querySelectorAll(`[data-velger-felt="${id}"]`)).at(-1) as HTMLButtonElement | undefined;
  const åpneVelger = () => fireEvent.click(screen.getAllByText("kolonne.velgParameter").at(-1)!);
  const kundemal = (ekstra: Record<string, unknown>) => [
    { id: "m1", name: "Kundemal", eierId: null, config: { radTyper: ["timer"], format: "pdf", mottaker: "ekstern", ...ekstra } },
  ];
  beforeEach(() => {
    h.state.ekteDetaljer = true;
    h.state.skjermDetalj = { ...h.tomDetalj, timerader: [EN_RAD] };
  });
  afterEach(() => {
    h.state.ekteVelger = false;
  });

  it("🔴 lagret kunde-mal uten feltet (eldre) viser «Fra–til» som før, og PDF-en får fraTil: true", async () => {
    h.state.maler = kundemal({});
    const { container } = render(<TimerRapportSide />);
    åpneMeny();
    velgMal("Kundemal");
    await waitFor(() => expect(h.state.pdfInput).toHaveLength(1));
    expect((h.state.pdfInput[0] as { fraTil?: boolean }).fraTil).toBe(true);
    expect(harKol(container)).toBe(true);
    expect(container.textContent).toContain("07:00–15:00");
  });

  it("🔴 kunde-mal med fraTil av: ingen kolonne på skjermen, PDF og Excel får fraTil: false", async () => {
    h.state.maler = kundemal({ fraTil: false });
    h.state.detaljSvar = { ...h.tomDetalj, timerader: [EN_RAD] };
    const { container } = render(<TimerRapportSide />);
    åpneMeny();
    velgMal("Kundemal");
    await waitFor(() => expect(h.state.pdfInput).toHaveLength(1));
    expect((h.state.pdfInput[0] as { fraTil?: boolean }).fraTil).toBe(false);
    expect(harKol(container)).toBe(false);
    expect(container.textContent).not.toContain("07:00–15:00");
    await åpneMenyIgjen();
    fireEvent.click(screen.getByText("firma.timer.rapport.eksport.excel"));
    await waitFor(() => expect(h.eksport.faktura).toHaveBeenCalledTimes(1));
    expect(((h.eksport.faktura.mock.calls[0] as unknown[])[3] as { fraTil?: boolean }).fraTil).toBe(false);
  });

  it("🔴 «Velg parameter»: «Fra–til» finnes bare i kundens postform; klikk tar kolonnen bort og tilbake; «Lagre som min» sender fraTil: false", async () => {
    h.state.ekteVelger = true;
    // Kundens postform: lenken åpner Fakturagrunnlag i vinduet.
    h.state.adresse = "eksport=faktura";
    const { container, unmount } = render(<TimerRapportSide />);
    åpneVelger();
    expect(felt("__fraTil__")!.getAttribute("aria-pressed")).toBe("true");
    expect(felt("__dagssum__")).toBeUndefined();
    expect(harKol(container)).toBe(true);
    fireEvent.click(felt("__fraTil__")!);
    expect(harKol(container)).toBe(false);
    fireEvent.click(felt("__fraTil__")!);
    expect(harKol(container)).toBe(true);
    fireEvent.click(felt("__fraTil__")!);
    fireEvent.click(screen.getByText("firma.timer.rapport.tilpasset.lagreSomMin"));
    await waitFor(() => expect(h.lagring.mutasjon).toHaveBeenCalledTimes(1));
    expect((h.lagring.mutasjon.mock.calls[0]![0] as { config: { fraTil: unknown } }).config.fraTil).toBe(false);
    unmount();
    // Linjer og intern har ikke valget.
    for (const adresse of ["eksport=faktura&oppsett=linjer", ""]) {
      h.state.adresse = adresse;
      const r = render(<TimerRapportSide />);
      åpneVelger();
      expect(felt("timer")).toBeDefined();
      expect(felt("__fraTil__")).toBeUndefined();
      r.unmount();
    }
  });
});

describe("Reisevisning i eksporten (Kenneth 2026-12-16: «Jeg tror valg filtrering i eksport er det viktigste. Ikke selve registreringen»)", () => {
  // Ola søndag 06.12: ut-reisen ført som reisetid, returen som arbeidstid, arbeidet er overtid.
  const OLA = [
    { ...EN_RAD, id: "tur", kortId: "k1", ansattId: "u1", ansatt: "Ola", dato: "2026-12-06", lonnsart: "Reisetid", fraTid: "07:00", tilTid: "07:05", timer: 0.08, erReise: true, reiseRetning: "ut", reiseOverTerskel: false },
    { ...EN_RAD, id: "a", kortId: "k1", ansattId: "u1", ansatt: "Ola", dato: "2026-12-06", lonnsart: "Overtid 50 %", fraTid: "07:05", tilTid: "14:55", timer: 7.33 },
    { ...EN_RAD, id: "retur", kortId: "k1", ansattId: "u1", ansatt: "Ola", dato: "2026-12-06", lonnsart: "Timelønn", fraTid: "14:55", tilTid: "15:00", timer: 0.08, arbeidReiseRetning: "retur", reiseOverTerskel: false, reiseLonnsart: { navn: "Reisetid", type: "reise", satsEnhet: null } },
  ];
  const felt = (id: string) => Array.from(document.querySelectorAll(`[data-velger-felt="${id}"]`)).at(-1) as HTMLButtonElement | undefined;
  const åpneVelger = () => fireEvent.click(screen.getAllByText("kolonne.velgParameter").at(-1)!);
  const valgt = () => ["somRegistrert", "iArbeid", "egetTillegg"].filter((v) => felt(`__reise_${v}__`)?.getAttribute("aria-pressed") === "true");
  afterEach(() => {
    h.state.ekteVelger = false;
  });

  it("🔴 lagret mal uten feltet (eldre) gir «Som registrert»: PDF-en får det, og Excel får radene urørt", async () => {
    h.state.detaljSvar = { ...h.tomDetalj, timerader: OLA };
    h.state.maler = [{ id: "m1", name: "Gammel", eierId: null, config: { radTyper: ["timer"], format: "pdf", mottaker: "intern" } }];
    render(<TimerRapportSide />);
    åpneMeny();
    velgMal("Gammel");
    await waitFor(() => expect(h.state.pdfInput).toHaveLength(1));
    expect((h.state.pdfInput[0] as { reiseVisning?: string }).reiseVisning).toBe("somRegistrert");
    await åpneMenyIgjen();
    fireEvent.click(screen.getByText("firma.timer.rapport.eksport.excel"));
    await waitFor(() => expect(h.eksport.xlsx).toHaveBeenCalledTimes(1));
    const rader = ((h.eksport.xlsx.mock.calls[0] as unknown[])[1] as { timerader: Array<{ lonnsart: string }> }).timerader;
    expect(rader.map((r) => r.lonnsart)).toEqual(["Reisetid", "Overtid 50 %", "Timelønn"]);
  });

  it("🔴 mal med «I arbeidstiden»: Excel får reisen som arbeid i arbeidets lønnsart, PDF-en får valget", async () => {
    h.state.detaljSvar = { ...h.tomDetalj, timerader: OLA };
    h.state.maler = [{ id: "m1", name: "V1", eierId: null, config: { radTyper: ["timer"], format: "xlsx", mottaker: "ekstern", reiseVisning: "iArbeid" } }];
    render(<TimerRapportSide />);
    åpneMeny();
    velgMal("V1");
    await waitFor(() => expect(h.eksport.faktura).toHaveBeenCalledTimes(1));
    const rader = ((h.eksport.faktura.mock.calls[0] as unknown[])[1] as { timerader: Array<{ lonnsart: string; timer: number }> }).timerader;
    expect(rader.map((r) => r.lonnsart)).toEqual(["Overtid 50 %", "Overtid 50 %", "Overtid 50 %"]);
    expect(rader.reduce((s, r) => s + r.timer, 0)).toBeCloseTo(7.49);
    await åpneMenyIgjen();
    fireEvent.click(screen.getByText("firma.timer.rapport.eksport.pdf"));
    await waitFor(() => expect(h.state.pdfInput).toHaveLength(1));
    expect((h.state.pdfInput[0] as { reiseVisning?: string }).reiseVisning).toBe("iArbeid");
  });

  it("🔴 «Velg parameter»: tre valg, ett aktivt, for begge mottakere; «Eget tillegg» endrer tabellen; lagring sender valget", async () => {
    h.state.ekteVelger = true;
    h.state.ekteDetaljer = true;
    h.state.skjermDetalj = { ...h.tomDetalj, timerader: OLA };
    h.state.adresse = "eksport=faktura&oppsett=linjer";
    const { container } = render(<TimerRapportSide />);
    åpneVelger();
    expect(valgt()).toEqual(["somRegistrert"]);
    const reiselinjer = () => (container.textContent?.match(/Reisetid/g) ?? []).length;
    const før = reiselinjer();
    fireEvent.click(felt("__reise_egetTillegg__")!);
    expect(valgt()).toEqual(["egetTillegg"]);
    expect(reiselinjer()).toBeGreaterThan(før);
    fireEvent.click(felt("__reise_iArbeid__")!);
    expect(valgt()).toEqual(["iArbeid"]);
    expect(reiselinjer()).toBe(0);
    fireEvent.click(screen.getByText("firma.timer.rapport.tilpasset.lagreSomMin"));
    await waitFor(() => expect(h.lagring.mutasjon).toHaveBeenCalledTimes(1));
    expect((h.lagring.mutasjon.mock.calls[0]![0] as { config: { reiseVisning: unknown } }).config.reiseVisning).toBe("iArbeid");
  });

  it("🔴 valget finnes også i lønnsgrunnlaget (intern) og i kundens postform", () => {
    h.state.ekteVelger = true;
    for (const adresse of ["", "eksport=faktura"]) {
      h.state.adresse = adresse;
      const r = render(<TimerRapportSide />);
      åpneVelger();
      expect(valgt()).toEqual(["somRegistrert"]);
      r.unmount();
    }
  });
});

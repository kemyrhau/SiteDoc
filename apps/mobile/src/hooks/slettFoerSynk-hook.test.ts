/**
 * Slett et bilde før feltet nådde serveren, gjennom DE EKTE mobil-hookene fra sletting til
 * lagringskall (runde 40 RETUR 2, 2026-12-05). FASIT (Kenneth): «jeg sletter bildet -> da skal alle
 * tilhørende bilder slettes fra server» og «denne skal virke for alle typer dokumenter».
 *
 * Forløp på telefonen: et nytt bilde har lokal url, så hooket holder hele feltet (tabellfeltet) unna
 * lagringen. Køen laster opp og `settVedleggUrl` legger bildet på serveren. Slettes bildet før
 * feltet ble sendt, må `baseVedlegg` likevel oppgi id-en — ellers sletter serveren ingenting og
 * kopien, `Image`-raden og fila blir stående.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const mutateAsync = vi.fn(async (_input: unknown) => ({}));
const tilstand: { data: unknown; callback: ((...a: unknown[]) => unknown) | null } = { data: undefined, callback: null };

// SQLite-kladden: én rad, chain som drizzle-kallene i hookene (filtrene ignoreres — ett dokument).
const kladd: { rader: Record<string, unknown>[] } = { rader: [] };
const fakeDb = {
  select: () => ({ from: () => ({ where: () => ({ all: () => kladd.rader.map((r) => ({ ...r })) }) }) }),
  update: () => ({
    set: (v: Record<string, unknown>) => ({ where: () => ({ run: () => { kladd.rader = kladd.rader.map((r) => ({ ...r, ...v })); } }) }),
  }),
  insert: () => ({ values: (v: Record<string, unknown>) => ({ run: () => { kladd.rader.push({ ...v }); } }) }),
};

vi.mock("react-native", () => ({ AppState: { addEventListener: () => ({ remove: () => {} }) } }));
vi.mock("expo-crypto", () => ({ randomUUID: () => "rad-id" }));
vi.mock("../db/database", () => ({ hentDatabase: () => fakeDb }));
vi.mock("../services/dokumentSpeil", () => ({ lagreDokumentSpeil: vi.fn(), hentDokumentSpeil: () => null }));
vi.mock("../providers/NettverkProvider", () => ({ useNettverk: () => ({ erPaaNettet: true }) }));
vi.mock("../providers/AuthProvider", () => ({ useAuth: () => ({ bruker: { id: "u1" } }) }));
vi.mock("../providers/OpplastingsKoProvider", () => {
  const registrerCallback = (cb: (...a: unknown[]) => unknown) => {
    tilstand.callback = cb;
    return () => {};
  };
  return { useOpplastingsKo: () => ({ registrerCallback }) };
});
vi.mock("../lib/trpc", () => {
  const query = () => ({ data: tilstand.data, isSuccess: true, isError: false, fetchStatus: "idle", dataUpdatedAt: 1 });
  const mut = () => ({ mutateAsync });
  const gren = { invalidate: vi.fn(async () => undefined) };
  return {
    trpc: {
      useUtils: () => ({ sjekkliste: { hentMedId: gren }, oppgave: { hentMedId: gren } }),
      sjekkliste: { hentMedId: { useQuery: query }, oppdaterData: { useMutation: mut } },
      oppgave: { hentMedId: { useQuery: query }, oppdaterData: { useMutation: mut } },
    },
  };
});

import { renderHook, act } from "../test/renderHook";
import { useSjekklisteSkjema } from "./useSjekklisteSkjema";
import { useOppgaveSkjema } from "./useOppgaveSkjema";
import { lesVedleggBasis } from "../lib/vedleggBasis";

const REP = "11111111-1111-4111-8111-111111111111";
const BARN = "22222222-2222-4222-8222-222222222222";
const FELT = "33333333-3333-4333-8333-333333333333";
const LOKAL = "file:///data/sitedoc-bilder/v1.jpg";
const SERVER = "/uploads/privat/v1.jpg";

function dokument() {
  return {
    id: "d1",
    status: "draft",
    number: 1,
    description: null,
    priority: "medium",
    bestillerFaggruppeId: "b",
    utforerFaggruppeId: "u",
    template: {
      projectId: "p1",
      name: "Mal",
      prefix: "BLD",
      objects: [
        { id: REP, type: "repeater", label: "Tabell", required: false, sortOrder: 0, config: {}, parentId: null },
        { id: BARN, type: "text_field", label: "Barn", required: false, sortOrder: 0, config: {}, parentId: REP },
        { id: FELT, type: "text_field", label: "Felt", required: false, sortOrder: 1, config: {}, parentId: null },
      ],
    },
    data: {},
  };
}

const bilde = (url: string) => ({ id: "v1", type: "bilde", filnavn: "v1.jpg", url });
const rad = (vedlegg: unknown[]) => [{ _radId: "r1", felter: { [BARN]: { verdi: null, kommentar: "", vedlegg } } }];

type Felles = Pick<ReturnType<typeof useSjekklisteSkjema>, "settVerdi" | "leggTilVedlegg" | "fjernVedlegg">;
const HOOKS: [string, "sjekkliste" | "oppgave", () => Felles][] = [
  ["sjekkliste", "sjekkliste", () => useSjekklisteSkjema("d1")],
  ["oppgave", "oppgave", () => useOppgaveSkjema("d1")],
];

const sendt = () =>
  mutateAsync.mock.calls.map((k) => k[0] as { data: Record<string, unknown>; baseVedlegg: Record<string, string[]> });
const kladdBasis = () => lesVedleggBasis(kladd.rader[0]?.basisVedlegg as string | undefined);

const kjor = () => act(async () => { await vi.runAllTimersAsync(); });

beforeEach(() => {
  vi.useFakeTimers();
  mutateAsync.mockClear();
  kladd.rader = [];
  tilstand.data = dokument();
  tilstand.callback = null;
});
afterEach(() => vi.useRealTimers());

describe.each(HOOKS)("%s på telefonen: slett før feltet nådde serveren", (_navn, type, bruk) => {
  it("🔴 tabellrad: bildet slettes etter opplastingen, før raden ble sendt → baseVedlegg oppgir id-en", async () => {
    const { result, unmount } = await renderHook(bruk);
    await act(async () => result.current.settVerdi(REP, rad([bilde(LOKAL)])));
    await kjor();
    // Lokal url → tabellfeltet holdes unna lagringen.
    expect(sendt().some((s) => REP in s.data)).toBe(false);

    // Køen er ferdig: settVedleggUrl har lagt bildet på serveren.
    await act(async () => { tilstand.callback?.("d1", type, BARN, "v1", SERVER, { lokalSti: LOKAL, hendelse: "fullfort" }); });
    // Brukeren sletter bildet før den planlagte lagringen gikk.
    await act(async () => result.current.settVerdi(REP, rad([])));
    await kjor();

    const siste = sendt().filter((s) => REP in s.data).at(-1);
    expect(siste?.baseVedlegg[REP]).toEqual(["v1"]);
    await unmount();
  });

  it("🔴 felt: samme forløp utenfor tabell → baseVedlegg oppgir id-en", async () => {
    const { result, unmount } = await renderHook(bruk);
    await act(async () => result.current.leggTilVedlegg(FELT, bilde(LOKAL) as never));
    await kjor();
    expect(sendt().some((s) => FELT in s.data)).toBe(false);

    await act(async () => { tilstand.callback?.("d1", type, FELT, "v1", SERVER, { lokalSti: LOKAL, hendelse: "fullfort" }); });
    await act(async () => result.current.fjernVedlegg(FELT, "v1"));
    await kjor();

    const siste = sendt().filter((s) => FELT in s.data).at(-1);
    expect(siste?.baseVedlegg[FELT]).toEqual(["v1"]);
    await unmount();
  });

  it("🔴 tabellrad som alt lå på serveren: etter slettingen er tabellfeltet likt serveren, men sendes likevel", async () => {
    const d = dokument();
    (d as { data: Record<string, unknown> }).data = { [REP]: { verdi: rad([]), kommentar: "", vedlegg: [] } };
    tilstand.data = d;
    const { result, unmount } = await renderHook(bruk);
    await act(async () => result.current.settVerdi(REP, rad([bilde(LOKAL)])));
    await kjor();
    await act(async () => { tilstand.callback?.("d1", type, BARN, "v1", SERVER, { lokalSti: LOKAL, hendelse: "fullfort" }); });
    await act(async () => result.current.settVerdi(REP, rad([])));
    await kjor();
    const siste = sendt().filter((s) => REP in s.data).at(-1);
    expect(siste?.baseVedlegg[REP]).toEqual(["v1"]);
    await unmount();
  });

  it("🔴 kjent vedlegg lagres i kladden (basis_vedlegg) før noe er sendt", async () => {
    const { result, unmount } = await renderHook(bruk);
    await act(async () => result.current.settVerdi(REP, rad([bilde(LOKAL)])));
    await kjor();
    await act(async () => { tilstand.callback?.("d1", type, BARN, "v1", SERVER, { lokalSti: LOKAL, hendelse: "fullfort" }); });
    await act(async () => result.current.settVerdi(REP, rad([])));
    // Bare den synkrone SQLite-skrivingen (unmount-flush), ingen lagring til serveren.
    await unmount();
    expect(kladdBasis()?.ider[REP]).toContain("v1");
  });

  it("negativ: et annet dokuments opplasting gjør ikke id-en kjent", async () => {
    const { result, unmount } = await renderHook(bruk);
    await act(async () => result.current.settVerdi(REP, rad([bilde(LOKAL)])));
    await kjor();
    await act(async () => { tilstand.callback?.("annet", type, BARN, "v1", SERVER, { lokalSti: LOKAL, hendelse: "fullfort" }); });
    await act(async () => result.current.settVerdi(REP, rad([])));
    await kjor();
    const siste = sendt().filter((s) => REP in s.data).at(-1);
    expect(siste?.baseVedlegg[REP]).toEqual([]);
    await unmount();
  });
});

// @vitest-environment jsdom
/**
 * Slett bilde og rydd pil-kopi gjennom DET EKTE web-hooket, fra lasting til lagring (testpanel
 * runde 40 steg 6/7/11, 2026-12-05): sjekkliste fra web lot filene ligge. Hooket lastes med
 * server-data (signerte URL-er, som `hentMedId` gir), bildet slettes / annoteres, og vi måler hva
 * som faktisk sendes til `oppdaterData`.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

const mutateAsync = vi.fn(async (_input: unknown) => ({}));
const tilstand: { data: unknown } = { data: undefined };

vi.mock("@/lib/trpc", () => {
  const mut = () => ({ mutate: vi.fn(), mutateAsync });
  const query = () => ({ data: tilstand.data, isLoading: false, error: null, refetch: vi.fn() });
  const utilsGren = { invalidate: vi.fn(async () => undefined) };
  return {
    trpc: {
      useUtils: () => ({ sjekkliste: { hentMedId: utilsGren }, oppgave: { hentMedId: utilsGren } }),
      bilde: { slettMedUrl: { useMutation: mut } },
      sjekkliste: { hentMedId: { useQuery: query }, oppdaterData: { useMutation: mut } },
      oppgave: { hentMedId: { useQuery: query }, oppdaterData: { useMutation: mut } },
    },
  };
});

import { useSjekklisteSkjema } from "../useSjekklisteSkjema";
import { useOppgaveSkjema } from "../useOppgaveSkjema";

const SIG = "?exp=9999999999&sig=abc";
const FELT = "11111111-1111-4111-8111-111111111111";

function dokument(vedlegg: Record<string, unknown>[]) {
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
      objects: [{ id: FELT, type: "text_field", label: "Felt", required: false, sortOrder: 0, config: {}, parentId: null }],
    },
    data: { [FELT]: { verdi: null, kommentar: "", vedlegg } },
  };
}

const sisteSendt = () => mutateAsync.mock.calls.at(-1)?.[0] as {
  data: Record<string, { vedlegg: { id: string; url: string }[] }>;
  baseVedlegg: Record<string, string[]>;
  baseVedleggUrl: Record<string, string>;
};

type Felles = Pick<ReturnType<typeof useSjekklisteSkjema>, "hentFeltVerdi" | "fjernVedlegg" | "oppdaterVedlegg">;
const HOOKS: [string, () => Felles][] = [
  ["sjekkliste", () => useSjekklisteSkjema("d1")],
  ["oppgave", () => useOppgaveSkjema("d1")],
];

beforeEach(() => {
  vi.useFakeTimers();
  mutateAsync.mockClear();
});
afterEach(() => vi.useRealTimers());

describe.each(HOOKS)("%s fra web: slettingen bærer basisen fra lastingen", (_navn, bruk) => {
  it("🔴 slett et bilde kjent ved lasting → baseVedlegg har id-en", async () => {
    tilstand.data = dokument([{ id: "v1", type: "bilde", filnavn: "a.jpg", url: `/uploads/privat/a.jpg${SIG}` }]);
    const { result } = renderHook(bruk);
    await act(async () => {});
    act(() => result.current.fjernVedlegg(FELT, "v1"));
    await act(async () => {
      await vi.runAllTimersAsync();
    });
    const s = sisteSendt();
    expect(s.data[FELT]?.vedlegg).toEqual([]);
    expect(s.baseVedlegg[FELT]).toEqual(["v1"]);
  });

  it("🔴 ny annotering av en kopi kjent ved lasting → baseVedleggUrl har den kjente kopien", async () => {
    tilstand.data = dokument([
      { id: "v1", type: "bilde", filnavn: "a.jpg", url: `/uploads/privat/kopi1.jpg${SIG}`, originalUrl: `/uploads/privat/orig.jpg${SIG}` },
    ]);
    const { result } = renderHook(bruk);
    await act(async () => {});
    act(() => result.current.oppdaterVedlegg(FELT, "v1", { url: "/uploads/privat/orig.jpg", originalUrl: "/uploads/privat/orig.jpg" }));
    await act(async () => {
      await vi.runAllTimersAsync();
    });
    const s = sisteSendt();
    expect(s.baseVedlegg[FELT]).toEqual(["v1"]);
    // Serveren kanoniserer (`kanonisk` i `beregnKopiRydding`), så signert form er ufarlig.
    expect(s.baseVedleggUrl.v1?.split("?")[0]).toBe("/uploads/privat/kopi1.jpg");
  });
});

const RAD_FELT = "22222222-2222-4222-8222-222222222222";
function dokumentMedRad(url: string, originalUrl: string) {
  const d = dokument([]);
  d.template.objects = [
    { id: FELT, type: "repeater", label: "Tabell", required: false, sortOrder: 0, config: {}, parentId: null },
    { id: RAD_FELT, type: "text_field", label: "Barn", required: false, sortOrder: 0, config: {}, parentId: FELT },
  ] as typeof d.template.objects;
  d.data = {
    [FELT]: {
      verdi: [{ _radId: "r1", felter: { [RAD_FELT]: { verdi: null, kommentar: "", vedlegg: [{ id: "v1", type: "bilde", filnavn: "a.jpg", url, originalUrl }] } } }],
      kommentar: "",
      vedlegg: [],
    } as never,
  };
  return d;
}

describe.each(HOOKS)("%s fra web: fersk signatur når inn i tabellrader (steg 5)", (_navn, bruk) => {
  it("🔴 etter refetch med ny signatur får radens vedlegg den ferske url-en og originalUrl-en", async () => {
    vi.useRealTimers();
    const GAMMEL = "?exp=1&sig=gammel";
    const NY = "?exp=9999999999&sig=ny";
    tilstand.data = dokumentMedRad(`/uploads/privat/kopi.jpg${GAMMEL}`, `/uploads/privat/orig.jpg${GAMMEL}`);
    const { result, rerender } = renderHook(bruk);
    await act(async () => {});
    tilstand.data = dokumentMedRad(`/uploads/privat/kopi.jpg${NY}`, `/uploads/privat/orig.jpg${NY}`);
    rerender();
    await act(async () => {});
    const rader = result.current.hentFeltVerdi(FELT).verdi as { felter: Record<string, { vedlegg: { url: string; originalUrl?: string }[] }> }[];
    const v = rader[0]?.felter[RAD_FELT]?.vedlegg[0];
    expect(v?.url).toBe(`/uploads/privat/kopi.jpg${NY}`);
    expect(v?.originalUrl).toBe(`/uploads/privat/orig.jpg${NY}`);
  });
});

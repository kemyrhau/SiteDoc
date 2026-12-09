/**
 * Godkjent-lås-kanten (gate E @ 5c8cf4f9, Kontrollør-probe c): etter en PERMANENT avvisning skal
 * det avviste feltet ikke sendes med neste lagring. Før flyttet permanent-grenen bare `basisRef`,
 * ikke `vedleggBasisRef`; `lagreUtvalg` så da et kjent vedlegg som manglet lokalt og sendte feltet
 * igjen — serveren avviste HELE forespørselen, og et annet endret felt ble merket synkronisert uten
 * å ha nådd serveren. Gjennom de EKTE mobil-hookene, sjekkliste og oppgave.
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
const FELT2 = "44444444-4444-4444-8444-444444444444";
beforeEach(() => {
  vi.useFakeTimers();
  mutateAsync.mockReset();
  mutateAsync.mockImplementation(async (inp: unknown) => {
    const d = (inp as { data: Record<string, unknown> }).data;
    if (FELT in d) throw Object.assign(new Error("låst"), { data: { code: "FORBIDDEN", httpStatus: 403 } });
    return {};
  });
  kladd.rader = [];
  const d = dokument();
  d.template.objects.push({ id: FELT2, type: "text_field", label: "F2", required: false, sortOrder: 2, config: {}, parentId: null });
  (d as { data: Record<string, unknown> }).data = { [FELT]: { verdi: null, kommentar: "", vedlegg: [bilde(SERVER)] } };
  tilstand.data = d;
  tilstand.callback = null;
});
afterEach(() => vi.useRealTimers());
describe.each(HOOKS)("permanent avvisning — %s", (_n, _t, bruk) => {
  it("🔴 etter permanent avvisning sendes ikke det avviste feltet med neste endring av et annet felt", async () => {
    const { result, unmount } = await renderHook(bruk);
    await act(async () => result.current.fjernVedlegg(FELT, "v1"));
    await kjor();
    const før = sendt().length;
    expect(sendt().at(-1)?.data && FELT in sendt().at(-1)!.data).toBe(true);
    await act(async () => result.current.settVerdi(FELT2, "ny verdi"));
    await kjor();
    const etter = sendt().slice(før);
    expect(etter.some((s) => FELT2 in s.data)).toBe(true);
    expect(etter.some((s) => FELT in s.data)).toBe(false);
    await unmount();
  });
});

/**
 * Åpent skjema henter bilder andre har lagret (ORDRE 2026-12-05, FASIT Kenneth «Ja»: «bildene dukker
 * opp i felt du ikke har endret selv»). Telefonen henter på nytt ved fokus (AppState → focusManager)
 * og etter egen lagring. Gjennom DE EKTE mobil-hookene, sjekkliste og oppgave.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const mutateAsync = vi.fn(async (_input: unknown) => ({}));
const tilstand: { data: unknown; oppdatert: number; callback: ((...a: unknown[]) => unknown) | null } = { data: undefined, oppdatert: 1, callback: null };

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
  const query = () => ({ data: tilstand.data, isSuccess: true, isError: false, fetchStatus: "idle", dataUpdatedAt: tilstand.oppdatert });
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

const SIG = "?exp=9999999999&sig=abc";
const A = "11111111-1111-4111-8111-111111111111";
const R = "22222222-2222-4222-8222-222222222222";
const C = "33333333-3333-4333-8333-333333333333";
const B = "44444444-4444-4444-8444-444444444444";

const bilde = (id: string) => ({ id, type: "bilde", filnavn: `${id}.jpg`, url: `/uploads/privat/${id}.jpg${SIG}` });
const felt = (vedlegg: unknown[], verdi: unknown = null) => ({ verdi, kommentar: "", vedlegg });

function dokument(aVedlegg: unknown[], radVedlegg: unknown[]) {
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
        { id: A, type: "text_field", label: "A", required: false, sortOrder: 0, config: {}, parentId: null },
        { id: R, type: "repeater", label: "Tabell", required: false, sortOrder: 1, config: {}, parentId: null },
        { id: C, type: "text_field", label: "Celle", required: false, sortOrder: 0, config: {}, parentId: R },
        { id: B, type: "text_field", label: "B", required: false, sortOrder: 2, config: {}, parentId: null },
      ],
    },
    data: {
      [A]: felt(aVedlegg),
      [R]: felt([], [{ _radId: "r1", felter: { [C]: felt(radVedlegg) } }]),
      [B]: felt([]),
    },
  };
}

type Felles = Pick<ReturnType<typeof useSjekklisteSkjema>, "hentFeltVerdi" | "settVerdi" | "settKommentar" | "fjernVedlegg">;
const lokalSti = (id: string) => `file:///data/sitedoc-bilder/${id}.jpg`;
const lokalBilde = (id: string) => ({ id, type: "bilde", filnavn: `${id}.jpg`, url: lokalSti(id) });
type MedLeggTil = Felles & { leggTilVedlegg: (id: string, v: never) => void };
const HOOKS: [string, () => Felles][] = [
  ["sjekkliste", () => useSjekklisteSkjema("d1")],
  ["oppgave", () => useOppgaveSkjema("d1")],
];

const ider = (v: unknown) => ((v as { id: string }[] | undefined) ?? []).map((x) => x.id);
const celleIder = (fv: { verdi: unknown }) =>
  ider((fv.verdi as { felter: Record<string, { vedlegg: unknown }> }[])[0]?.felter[C]?.vedlegg);
const sendt = () =>
  mutateAsync.mock.calls.map((k) => k[0] as { data: Record<string, { vedlegg: unknown }>; baseVedlegg: Record<string, string[]>; baseVedleggUrl?: Record<string, string> });
const kjor = () => act(async () => { await vi.runAllTimersAsync(); });

async function annenOktLagrer(rerender: () => Promise<void>) {
  tilstand.data = dokument([bilde("v1"), bilde("web")], [bilde("webR")]);
  tilstand.oppdatert += 1;
  await rerender();
  await act(async () => {});
}

beforeEach(() => {
  vi.useFakeTimers();
  mutateAsync.mockReset();
  mutateAsync.mockImplementation(async () => ({}));
  kladd.rader = [];
  tilstand.data = dokument([bilde("v1")], []);
  tilstand.oppdatert = 1;
  tilstand.callback = null;
});
afterEach(() => vi.useRealTimers());

describe.each(HOOKS)("%s på telefonen: åpent skjema henter bilder andre har lagret", (type, bruk) => {
  it("🔴 1. bildet dukker opp i urørt felt og urørt tabellcelle; kladden får rå url og kjent basis", async () => {
    const { result, rerender, unmount } = await renderHook(bruk);
    await annenOktLagrer(rerender);
    expect(ider(result.current.hentFeltVerdi(A).vedlegg)).toEqual(["v1", "web"]);
    expect(celleIder(result.current.hentFeltVerdi(R))).toEqual(["webR"]);
    const kladdFelt = JSON.parse(kladd.rader[0]?.feltVerdier as string) as Record<string, unknown>;
    expect(ider((kladdFelt[A] as { vedlegg: unknown }).vedlegg)).toEqual(["v1", "web"]);
    expect(JSON.stringify(kladdFelt)).not.toContain("sig=");
    expect(lesVedleggBasis(kladd.rader[0]?.basisVedlegg as string | undefined)?.ider[A]).toEqual(["v1", "web"]);
    await unmount();
  });

  it("2. felt med lokal endring røres ikke", async () => {
    const { result, rerender, unmount } = await renderHook(bruk);
    await act(async () => result.current.settKommentar(A, "skriver nå"));
    await annenOktLagrer(rerender);
    expect(ider(result.current.hentFeltVerdi(A).vedlegg)).toEqual(["v1"]);
    expect(result.current.hentFeltVerdi(A).kommentar).toBe("skriver nå");
    await unmount();
  });

  it("🔴 3. neste lagring sender ikke det innhentede feltet, og sletter ingenting når det sendes", async () => {
    const { result, rerender, unmount } = await renderHook(bruk);
    await annenOktLagrer(rerender);
    await act(async () => result.current.settVerdi(B, "ny"));
    await kjor();
    expect(sendt().map((s) => Object.keys(s.data))).toEqual([[B]]);
    await act(async () => result.current.settKommentar(A, "senere"));
    await kjor();
    const s = sendt().at(-1)!;
    expect(ider(s.data[A]?.vedlegg)).toEqual(["v1", "web"]);
    expect(s.baseVedlegg[A]).toEqual(["v1", "web"]);
    // Url-basisen er rå (serveren avviser signerte url-er og rydder pil-kopi bare mot rå sti).
    expect(s.baseVedleggUrl?.web).toBe("/uploads/privat/web.jpg");
    await unmount();
  });

  it("4. et bilde brukeren slettet, kommer ikke tilbake fra en henting som ennå har det", async () => {
    const { result, rerender, unmount } = await renderHook(bruk);
    await act(async () => result.current.fjernVedlegg(A, "v1"));
    await kjor();
    await annenOktLagrer(rerender);
    expect(ider(result.current.hentFeltVerdi(A).vedlegg)).toEqual(["web"]);
    await unmount();
  });

  it("5. henting mens en lagring er i luften venter: kladden skrives ikke under sendingen, neste henting tar bildet inn", async () => {
    const { result, rerender, unmount } = await renderHook(bruk);
    let slipp!: () => void;
    mutateAsync.mockImplementationOnce(() => new Promise((r) => { slipp = () => r({}); }));
    await act(async () => result.current.settVerdi(B, "sendes"));
    await act(async () => { await vi.advanceTimersByTimeAsync(2500); });
    expect(mutateAsync).toHaveBeenCalledTimes(1);
    await annenOktLagrer(rerender);
    expect(ider(result.current.hentFeltVerdi(A).vedlegg)).toEqual(["v1"]);
    await act(async () => { slipp(); await vi.runAllTimersAsync(); });
    await annenOktLagrer(rerender); // invalideringen etter lagringen henter på nytt
    expect(ider(result.current.hentFeltVerdi(A).vedlegg)).toEqual(["v1", "web"]);
    await unmount();
  });

  it("🔴 6. bilde lastet opp i økta, slettet og sendt, kommer ikke tilbake fra en eldre henting (gate F)", async () => {
    tilstand.data = dokument([], []);
    const { result, rerender, unmount } = await renderHook(bruk as () => MedLeggTil);
    await act(async () => result.current.leggTilVedlegg(A, lokalBilde("v2") as never));
    await kjor();
    await act(async () => { tilstand.callback?.("d1", type, A, "v2", "/uploads/privat/v2.jpg", { lokalSti: lokalSti("v2"), hendelse: "fullfort" }); });
    await act(async () => result.current.fjernVedlegg(A, "v2"));
    await kjor();
    expect(sendt().filter((s) => A in s.data).at(-1)?.baseVedlegg[A]).toEqual(["v2"]);
    // Eldre henting (startet før serveren slettet v2) kommer fram etter lagringen.
    tilstand.data = dokument([bilde("v2")], []);
    tilstand.oppdatert += 1;
    await rerender();
    await act(async () => {});
    expect(ider(result.current.hentFeltVerdi(A).vedlegg)).toEqual([]);
    await unmount();
  });

  it("7. felt med lokalt vedlegg (file://) røres ikke av hentingen", async () => {
    const { result, rerender, unmount } = await renderHook(bruk as () => MedLeggTil);
    await act(async () => result.current.leggTilVedlegg(A, lokalBilde("v3") as never));
    await kjor();
    await annenOktLagrer(rerender);
    expect(ider(result.current.hentFeltVerdi(A).vedlegg)).toEqual(["v1", "v3"]);
    await unmount();
  });
});

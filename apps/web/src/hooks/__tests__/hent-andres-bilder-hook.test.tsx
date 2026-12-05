// @vitest-environment jsdom
/**
 * Åpen sjekkliste/oppgave henter bilder andre har lagret (ORDRE 2026-12-05, FASIT Kenneth «Ja»:
 * «bildene dukker opp i felt du ikke har endret selv»). Gjennom DE EKTE web-hookene: dokumentet
 * lastes, serveren får et bilde fra en annen økt, queryen henter på nytt (fokus/refetch).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { StrictMode, useEffect, useState } from "react";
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
const HOOKS: [string, () => Felles][] = [
  ["sjekkliste", () => useSjekklisteSkjema("d1")],
  ["oppgave", () => useOppgaveSkjema("d1")],
];

const ider = (v: unknown) => ((v as { id: string }[] | undefined) ?? []).map((x) => x.id);
const celleIder = (fv: { verdi: unknown }) =>
  ider((fv.verdi as { felter: Record<string, { vedlegg: unknown }> }[])[0]?.felter[C]?.vedlegg);
const sendt = () =>
  mutateAsync.mock.calls.map((k) => k[0] as { data: Record<string, { vedlegg: unknown }>; base: Record<string, unknown>; baseVedlegg: Record<string, string[]>; baseVedleggUrl?: Record<string, string> });

async function last(bruk: () => Felles) {
  tilstand.data = dokument([bilde("v1")], []);
  const h = renderHook(bruk);
  await act(async () => {});
  return h;
}
async function annenOktLagrer(rerender: () => void) {
  tilstand.data = dokument([bilde("v1"), bilde("web")], [bilde("webR")]);
  rerender();
  await act(async () => {});
}
const kjor = () => act(async () => { await vi.runAllTimersAsync(); });

beforeEach(() => {
  vi.useFakeTimers();
  mutateAsync.mockClear();
});
afterEach(() => vi.useRealTimers());

describe.each(HOOKS)("%s på web: åpent skjema henter bilder andre har lagret", (_n, bruk) => {
  it("🔴 1. bildet dukker opp i urørt felt og urørt tabellcelle etter ny henting", async () => {
    const { result, rerender } = await last(bruk);
    await annenOktLagrer(rerender);
    expect(ider(result.current.hentFeltVerdi(A).vedlegg)).toEqual(["v1", "web"]);
    expect(celleIder(result.current.hentFeltVerdi(R))).toEqual(["webR"]);
  });

  it("2. felt med lokal endring røres ikke", async () => {
    const { result, rerender } = await last(bruk);
    act(() => result.current.settKommentar(A, "skriver nå"));
    await annenOktLagrer(rerender);
    expect(ider(result.current.hentFeltVerdi(A).vedlegg)).toEqual(["v1"]);
    expect(result.current.hentFeltVerdi(A).kommentar).toBe("skriver nå");
  });

  it("🔴 3. neste lagring sender ikke det innhentede feltet, og sletter ingenting når det sendes", async () => {
    const { result, rerender } = await last(bruk);
    await annenOktLagrer(rerender);
    act(() => result.current.settVerdi(B, "ny"));
    await kjor();
    expect(sendt().map((s) => Object.keys(s.data))).toEqual([[B]]);
    // Endres feltet senere, kjenner basisen bildet: det sendes med og står (ingen sletting).
    act(() => result.current.settKommentar(A, "senere"));
    await kjor();
    const s = sendt().at(-1)!;
    expect(ider(s.data[A]?.vedlegg)).toEqual(["v1", "web"]);
    expect(s.baseVedlegg[A]).toEqual(["v1", "web"]);
    // Url-basisen er rå (serveren avviser signerte url-er og rydder pil-kopi bare mot rå sti).
    expect(s.baseVedleggUrl?.web).toBe("/uploads/privat/web.jpg");
  });

  it("4. et bilde brukeren slettet, kommer ikke tilbake fra en henting som ennå har det", async () => {
    const { result, rerender } = await last(bruk);
    act(() => result.current.fjernVedlegg(A, "v1"));
    await kjor();
    await annenOktLagrer(rerender); // serveren svarer fortsatt med v1 (gammel henting) + web
    expect(ider(result.current.hentFeltVerdi(A).vedlegg)).toEqual(["web"]);
  });

  it("5. felt som er i luften, røres ikke før lagringen er ferdig", async () => {
    const { result, rerender } = await last(bruk);
    let slipp!: () => void;
    mutateAsync.mockImplementationOnce(() => new Promise((r) => { slipp = () => r({}); }));
    act(() => result.current.settKommentar(A, "sendes"));
    await act(async () => { await vi.advanceTimersByTimeAsync(2500); });
    await annenOktLagrer(rerender);
    expect(ider(result.current.hentFeltVerdi(A).vedlegg)).toEqual(["v1"]);
    await act(async () => { slipp(); await vi.runAllTimersAsync(); });
    await annenOktLagrer(rerender); // invalideringen etter lagringen henter på nytt
    expect(ider(result.current.hentFeltVerdi(A).vedlegg)).toEqual(["v1", "web"]);
  });

  it("6. cellebilde hentet inn, så endres tabellen: base for tabellen er serverens verdi (gate F)", async () => {
    const { result, rerender } = await last(bruk);
    await annenOktLagrer(rerender);
    const rader = result.current.hentFeltVerdi(R).verdi as unknown[];
    act(() => result.current.settVerdi(R, [...rader, { _radId: "r2", felter: {} }]));
    await kjor();
    const s = sendt().at(-1)!;
    const server = (tilstand.data as { data: Record<string, { verdi: unknown }> }).data[R]!.verdi;
    expect(s.base[R]).toEqual(server);
  });
});

// Runde 41 steg 7 (Kenneth: «jeg sletter bildet -> da skal alle tilhørende bilder slettes fra server» —
// et bilde brukeren ikke slettet, slettes aldri). Next 14 App Router kjører React Strict Mode i dev, som
// kaller state-updatere to ganger: innhentingen må vise bildet OG bare føre det i basisen når det vises.
describe.each(HOOKS)("%s på web i Strict Mode: innhentet bilde vises og slettes aldri", (_n, bruk) => {
  // Som siden: komponenten har annen state som oppdateres i samme effekt-runde FØR skjema-hooken.
  // Da har fiberen ventende oppdateringer, React regner ikke updateren ut på forhånd («eager»), og
  // Strict Mode kjører den to ganger under render.
  function useSomSiden() {
    const [, settTeller] = useState(0);
    const data = tilstand.data;
    useEffect(() => settTeller((n) => n + 1), [data]);
    return bruk();
  }
  async function lastStreng() {
    tilstand.data = dokument([bilde("v1")], []);
    const h = renderHook(useSomSiden, { wrapper: StrictMode as never });
    await act(async () => {});
    return h;
  }
  // Ingen lagring sender i baseVedlegg et bilde som mangler i data uten at brukeren slettet det.
  const ingenUtilsiktetSletting = (slettetAvBruker: string[] = []) => {
    for (const s of sendt()) {
      for (const [id, base] of Object.entries(s.baseVedlegg)) {
        const sendte = ider(s.data[id]?.vedlegg);
        expect(base.filter((v) => !sendte.includes(v) && !slettetAvBruker.includes(v))).toEqual([]);
      }
    }
  };

  it("🔴 a. innhentet bilde vises i skjemaets verdi", async () => {
    const { result, rerender } = await lastStreng();
    await annenOktLagrer(rerender);
    expect(ider(result.current.hentFeltVerdi(A).vedlegg)).toEqual(["v1", "web"]);
    expect(celleIder(result.current.hentFeltVerdi(R))).toEqual(["webR"]);
  });

  it("🔴 b. samme felt endres i tekst etter innhentingen — bildet står etter lagring", async () => {
    const { result, rerender } = await lastStreng();
    await annenOktLagrer(rerender);
    act(() => result.current.settVerdi(A, "tekst fra A"));
    await kjor();
    const s = sendt().at(-1)!;
    expect(ider(s.data[A]?.vedlegg)).toEqual(["v1", "web"]);
    ingenUtilsiktetSletting();
  });

  it("c. samme forløp uten innhenting (stale fane) — baseVedlegg nevner aldri bildet A ikke kjente", async () => {
    // Serveren har «web», men A har ikke hentet på nytt. A kjenner bare v1, så baseVedlegg er [v1] og
    // serveren lar ukjente vedlegg stå (oppdaterData: «vedlegg klienten ikke kjente står», 5c8cf4f9).
    const { result } = await lastStreng();
    act(() => result.current.settVerdi(A, "tekst fra A"));
    await kjor();
    const s = sendt().at(-1)!;
    expect(s.baseVedlegg[A]).toEqual(["v1"]);
    expect(ider(s.data[A]?.vedlegg)).toEqual(["v1"]);
    ingenUtilsiktetSletting();
  });
});

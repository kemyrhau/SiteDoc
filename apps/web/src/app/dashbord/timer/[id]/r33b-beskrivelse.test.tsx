// @vitest-environment jsdom
/**
 * R33-B (Kenneth 2026-12-03, «første beskrivelse er førende»): `JobbSkjema` sitt «Hva gjorde du?»
 * er jobbens førende tekst. Blur skriver bare til tomme linjer og linjer med den gamle førende
 * teksten (K5-paritet med telefonen); en linjes egen tekst står. Arver jobben tekst fra et annet kort
 * i samme kombinasjon, er feltet frivillig. Samme trpc-proxy-mock som O2.
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  kall: [] as { sti: string; input: Record<string, unknown> }[],
  /** Mutasjoner som feiler (nøkkel = tRPC-sti). */
  feilMut: {} as Record<string, string>,
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (k: string, o?: Record<string, unknown>) => (o ? `${k}${JSON.stringify(o)}` : k),
    i18n: { language: "nb" },
  }),
}));

vi.mock("@/lib/trpc", () => {
  const lag = (sti: string[]): unknown =>
    new Proxy(() => {}, {
      get: (_m, navn: string) => {
        const key = sti.join(".");
        if (navn === "useQuery") return () => ({ data: undefined, error: null, isLoading: false });
        if (navn === "useMutation") {
          const logg = (input: Record<string, unknown>) => {
            h.kall.push({ sti: key, input });
            if (h.feilMut[key]) throw new Error(h.feilMut[key]);
            return { id: "ny" };
          };
          return () => ({ mutateAsync: async (input: Record<string, unknown>) => logg(input), isPending: false });
        }
        if (navn === "useUtils") return () => lag([]);
        return lag([...sti, navn]);
      },
      apply: () => undefined,
    });
  return { trpc: lag([]) };
});



import { JobbSkjema, type SkjemaLinje } from "./JobbSkjema";

const TL = { id: "tl", navn: "Timelønn", overtidsnivaa: null, aktiv: true, type: "ordinaer", rekkefolge: 1 };
const OT = { id: "ot", navn: "Overtid 50 %", overtidsnivaa: 50, aktiv: true, type: "ordinaer", rekkefolge: 2 };
const OPPDATER = "timer.dagsseddel.oppdaterTimerRad";

const L1: SkjemaLinje = { id: "r1", fraTid: "07:00", tilTid: "15:00", pauseMin: 0, lonnsartId: "tl", timer: 7.5, beskrivelse: "Forskaling" };
const L2: SkjemaLinje = { id: "r2", fraTid: "15:00", tilTid: "17:00", pauseMin: 0, lonnsartId: "ot", timer: 2, beskrivelse: "Støp" };

function rendre(linjer: SkjemaLinje[], arvetBeskrivelse: string | null = null) {
  h.kall = [];
  render(
    <JobbSkjema
      sheetId="s1"
      kortId="k1"
      linjer={linjer}
      kilde={null}
      lonnsarter={[TL, OT]}
      velgbareLonnsarter={[TL, OT]}
      andreRader={[]}
      norm={7.5}
      pauseEtterTimer={4}
      fastPauseFra={null}
      datoTekst="03.12."
      projectId="p1"
      ecoId={null}
      organizationId="o1"
      rader47={[]}
      onUlagret={vi.fn()}
      arvetBeskrivelse={arvetBeskrivelse}
    />,
  );
}
const vent = () => new Promise((r) => setTimeout(r, 0));
const felt = () => screen.getByLabelText<HTMLTextAreaElement>("timer.jobbSkjema.hvaGjorde");
const oppdatert = () => h.kall.filter((k) => k.sti === OPPDATER).map((k) => [k.input.id, k.input.beskrivelse]);

afterEach(() => {
  cleanup();
  h.feilMut = {};
});

/** R33-B (Kenneth 2026-12-03): «første beskrivelse er førende, arbeider fyller ut frivillig ved behov». */
describe("R33-B — jobbfeltet er den førende teksten og overskriver ikke linjens egen", () => {
  it("feltet viser første linjes tekst; blur skriver bare til linjer med den gamle førende teksten", async () => {
    rendre([L1, L2]);
    expect(felt().value).toBe("Forskaling");
    fireEvent.change(felt(), { target: { value: "Forskaling vegg" } });
    fireEvent.blur(felt());
    await vent();
    // L2 har egen tekst («Støp») — den står.
    expect(oppdatert()).toEqual([["r1", "Forskaling vegg"]]);
  });

  it("tom linje (overtid uten tekst) får den nye førende teksten", async () => {
    rendre([L1, { ...L2, beskrivelse: null }]);
    fireEvent.change(felt(), { target: { value: "Forskaling vegg" } });
    fireEvent.blur(felt());
    await vent();
    expect(oppdatert()).toEqual([
      ["r1", "Forskaling vegg"],
      ["r2", "Forskaling vegg"],
    ]);
  });

  it("første linje uten tekst: feltet viser neste linjes tekst som førende", () => {
    rendre([{ ...L1, beskrivelse: null }, L2]);
    expect(felt().value).toBe("Støp");
  });

  it("arvet tekst fra kombinasjonen: frivillig — ikke rød, uten stjerne, plassholder «Som før»", () => {
    rendre([{ ...L1, beskrivelse: null }], "Forskaling");
    expect(felt().className).not.toContain("border-red-400");
    expect(felt().placeholder).toBe('timer.jobbSkjema.somFor{"tekst":"Forskaling"}');
    expect(screen.queryByText("timer.jobbSkjema.hvaGjorde *")).toBeNull();
  });

  it("negativkontroll: uten arvet tekst er tomt felt rødt og påkrevd", () => {
    rendre([{ ...L1, beskrivelse: null }]);
    expect(felt().className).toContain("border-red-400");
    expect(screen.getByText("timer.jobbSkjema.hvaGjorde *")).toBeTruthy();
  });
});

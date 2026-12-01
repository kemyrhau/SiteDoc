// @vitest-environment jsdom
/**
 * Runde 23 funn 3 (Kenneth 2026-12-01: «feilen og sperren forsvinner når verdien er gyldig og
 * lagret. Vakttest: rett verdi → ingen sperre»). Arbeidstiden senkes under maskintimene, serveren
 * avviser (`krevIngenNyeMaskinBrudd`). Maskinen rettes i maskinvinduet: jobbens data endres og
 * skjemaet prøver lagringen én gang til. Samme trpc-proxy-mock som M1.
 */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  kall: [] as { sti: string; input: unknown }[],
  /** Mutasjoner som feiler (nøkkel = tRPC-sti). */
  feilMut: {} as Record<string, string>,
  /** Mutasjoner som holdes åpne til løftet løses (nøkkel = tRPC-sti). */
  hold: {} as Record<string, Promise<void>>,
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
          return () => ({
            mutateAsync: async (input: Record<string, unknown>) => {
              h.kall.push({ sti: key, input });
              const holdt = h.hold[key];
              if (holdt) await holdt;
              if (h.feilMut[key]) throw new Error(h.feilMut[key]);
              return { id: "ny" };
            },
            isPending: false,
          });
        }
        if (navn === "useUtils") return () => lag([]);
        return lag([...sti, navn]);
      },
      // utils.timer.dagsseddel.hentMedId.invalidate(...) havner her.
      apply: (_t, _this, args: unknown[]) => {
        h.kall.push({ sti: sti.join("."), input: args[0] });
        return undefined;
      },
    });
  return { trpc: lag([]) };
});

import { JobbSkjema, ulagretPaaDagen, type SkjemaLinje } from "./JobbSkjema";

const TL = { id: "tl", navn: "Timelønn", overtidsnivaa: null, aktiv: true, type: "ordinaer", rekkefolge: 1 };
const LAGRE = "timer.dagsseddel.lagreJobbTid";
const MASKINFEIL = "maskin 4 t, arbeid 3,5 t";
const LAGRET: SkjemaLinje = { id: "r1", fraTid: "08:00", tilTid: "15:30", pauseMin: 30, lonnsartId: "tl", timer: 7, beskrivelse: null };

function skjema(linjer: SkjemaLinje[], dataNokkel: string, onUlagret: (k: string, u: boolean) => void) {
  return (
    <JobbSkjema
      sheetId="s1"
      kortId="k2"
      linjer={linjer}
      kilde={null}
      lonnsarter={[TL]}
      velgbareLonnsarter={[TL]}
      andreRader={[]}
      norm={7.5}
      pauseEtterTimer={4}
      fastPauseFra={null}
      datoTekst="20.11."
      projectId="p1"
      ecoId={null}
      organizationId="o1"
      rader47={[]}
      onUlagret={onUlagret}
      dataNokkel={dataNokkel}
      tidsrundingMinutter={null}
    />
  );
}
const vent = () => new Promise((r) => setTimeout(r, 0));
const kallTil = (sti: string) => h.kall.filter((k) => k.sti === sti);
const tilFelt = () => screen.getByLabelText<HTMLInputElement>("timer.jobbSkjema.til");

/** Til senkes til 12:00 (arbeid 3,5 t) og serveren avviser: maskinfeilen står. */
async function avvist() {
  h.kall = [];
  h.feilMut[LAGRE] = MASKINFEIL;
  const onUlagret = vi.fn();
  const r = render(skjema([LAGRET], "maskin:4", onUlagret));
  fireEvent.change(tilFelt(), { target: { value: "12:00" } });
  fireEvent.blur(tilFelt());
  await act(vent);
  await act(vent);
  expect(kallTil(LAGRE)).toHaveLength(1);
  expect(screen.getByTestId("ikke-lagret").textContent).toContain(MASKINFEIL);
  expect(onUlagret.mock.calls.at(-1)).toEqual(["k2", true]);
  return { ...r, onUlagret };
}

afterEach(() => {
  cleanup();
  h.feilMut = {};
  h.hold = {};
});

describe("VAKTTEST runde 23 funn 3 — rett verdi → ingen sperre", () => {
  it("maskinen rettes i maskinvinduet (jobbens data endres): skjemaet lagrer på nytt, feilen og sperren forsvinner", async () => {
    const { rerender, onUlagret } = await avvist();
    delete h.feilMut[LAGRE];
    rerender(skjema([LAGRET], "maskin:3,5", onUlagret));
    await act(vent);
    await act(vent);
    expect(kallTil(LAGRE)).toHaveLength(2);
    expect(kallTil(LAGRE)[1]?.input).toMatchObject({ kortId: "k2", fraTid: "08:00", tilTid: "12:00" });
    expect(screen.queryByTestId("ikke-lagret")).toBeNull();
    expect(onUlagret.mock.calls.at(-1)).toEqual(["k2", false]);
  });

  it("arbeidet er lagret et annet sted med samme verdi som skjemaet: ingenting å lagre, feilen og sperren forsvinner", async () => {
    const { rerender, onUlagret } = await avvist();
    rerender(skjema([{ ...LAGRET, tilTid: "12:00", timer: 3.5 }], "maskin:3,5", onUlagret));
    await act(vent);
    await act(vent);
    expect(kallTil(LAGRE)).toHaveLength(1);
    expect(screen.queryByTestId("ikke-lagret")).toBeNull();
    expect(onUlagret.mock.calls.at(-1)).toEqual(["k2", false]);
  });

  it("negativkontroll: fortsatt avvist etter endringen — ny feil står, sperren står", async () => {
    const { rerender, onUlagret } = await avvist();
    rerender(skjema([LAGRET], "maskin:3,9", onUlagret));
    await act(vent);
    await act(vent);
    expect(kallTil(LAGRE)).toHaveLength(2);
    expect(screen.getByTestId("ikke-lagret").textContent).toContain(MASKINFEIL);
    expect(onUlagret.mock.calls.at(-1)).toEqual(["k2", true]);
  });

  it("negativkontroll: uendrede data (avvisningen henter skjermen på nytt) gir ingen ny lagring", async () => {
    const { rerender, onUlagret } = await avvist();
    rerender(skjema([LAGRET], "maskin:4", onUlagret));
    await act(vent);
    await act(vent);
    expect(kallTil(LAGRE)).toHaveLength(1);
    expect(screen.getByTestId("ikke-lagret")).toBeTruthy();
  });
});

describe("VAKTTEST runde 23 funn 3 — sperren gjelder kort på dagen", () => {
  it("et kort som ikke finnes lenger sperrer ikke «Send dagen»", () => {
    expect(ulagretPaaDagen(new Set(["gammelt-kort"]), ["kA", "kB"])).toBe(false);
  });
  it("R1 står: et kort på dagen med ulagret endring sperrer", () => {
    expect(ulagretPaaDagen(new Set(["gammelt-kort", "kB"]), ["kA", "kB"])).toBe(true);
  });
});

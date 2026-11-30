// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, cleanup, screen, fireEvent } from "@testing-library/react";

/**
 * Funn 6 (Kenneth 2026-11-30, runde 20; orkestrator: «rettes for alle tre bruksstedene. Det er en
 * regnefeil, ikke en funksjon»): i «Del opp» regnes delens timer fra klokka når Fra eller Til
 * rettes. Originalens pause trekkes fra på delen som krysser pausevinduet (serverens regel,
 * `fordelPauseVedSplitt` i shared); uten kjent vindu bærer første del den. Timer kan fortsatt
 * rettes for hånd. Vakt: lederens vei (attestering, `splittRad`) og arbeiderens vei (dagskort,
 * `splittRadEier`) sender det samme som før — bare timetallet er nytt.
 */

const h = vi.hoisted(() => {
  const data: Record<string, unknown> = {};
  const kall = {
    mutate: [] as unknown[],
    query: [] as string[],
    refetch: 0,
    onError: undefined as ((e: { message: string }) => void) | undefined,
  };
  const queryFeil = { aktiv: false };
  const lag = (sti: string[]): unknown =>
    new Proxy(() => {}, {
      get(_m, p: string | symbol) {
        if (typeof p !== "string" || p === "then") return undefined;
        const navn = sti.join(".");
        if (p === "useQuery")
          return (_i: unknown, o?: { enabled?: boolean }) => {
            if (o?.enabled !== false) kall.query.push(navn);
            const av = o?.enabled === false;
            return {
              data: av ? undefined : data[navn],
              isLoading: !av && data[navn] === undefined && !queryFeil.aktiv,
              isError: !av && queryFeil.aktiv,
              refetch: () => { kall.refetch++; return Promise.resolve(); },
            };
          };
        if (p === "useMutation")
          return (opts?: { onError?: (e: { message: string }) => void }) => {
            kall.onError = opts?.onError;
            return { mutate: (i: unknown) => kall.mutate.push(i), isPending: false };
          };
        if (p === "useUtils") return () => lag([]);
        if (p === "invalidate") return () => Promise.resolve();
        return lag([...sti, p]);
      },
    });
  return { data, kall, queryFeil, trpc: lag([]) };
});

vi.mock("@/lib/trpc", () => ({ trpc: h.trpc }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o ? `${k}${JSON.stringify(o)}` : k), i18n: { language: "nb" } }),
}));
// Redigeringsraden hentes med katalogene sine; her trengs bare timer-tallet.
vi.mock("@/components/timer/RedigerTimerRad", () => ({
  RedigerTimerRad: (p: { rad: { timer: number; projectId: string; fraTid: string | null; tilTid: string | null }; onChange: (f: Record<string, unknown>) => void }) => (
    <div>
      <input aria-label="timer" value={p.rad.timer} onChange={(e) => p.onChange({ timer: Number(e.target.value) })} />
      <input aria-label="prosjekt" value={p.rad.projectId} onChange={(e) => p.onChange({ projectId: e.target.value })} />
      <input aria-label="fra" value={p.rad.fraTid ?? ""} onChange={(e) => p.onChange({ fraTid: e.target.value })} />
      <input aria-label="til" value={p.rad.tilTid ?? ""} onChange={(e) => p.onChange({ tilTid: e.target.value })} />
    </div>
  ),
}));

const proto = HTMLDialogElement.prototype as unknown as { showModal?: () => void; close?: () => void };
proto.showModal ??= function (this: HTMLDialogElement) { this.setAttribute("open", ""); };
proto.close ??= function (this: HTMLDialogElement) { this.removeAttribute("open"); };

import { SplittRadModal } from "@/components/timer/SplittRadModal";


function vis(a: { eierModus: boolean; pauseVindu?: string | null }) {
  return render(
    <SplittRadModal
      radType="timer"
      original={{
        id: "rad1", lonnsartId: "l1", aktivitetId: "a1", externalCostObjectId: "eco1", projectId: "P1",
        byggeplassId: null, fraTid: "07:00", tilTid: "15:30", timer: 8, pauseMin: 30, beskrivelse: "Vegg",
      }}
      pauseVindu={a.pauseVindu}
      sheetId="s1"
      organizationId="o1"
      prosjekter={[]}
      tidsrundingMinutter={null}
      eierModus={a.eierModus}
      onLukk={() => {}}
      onLagret={() => {}}
    />,
  );
}

const sett = (felt: string, i: number, verdi: string) =>
  fireEvent.change(screen.getAllByLabelText(felt)[i]!, { target: { value: verdi } });
const timer = (i: number) => (screen.getAllByLabelText("timer")[i] as HTMLInputElement).value;

/** Del i to ved 11:00 — bare klokka rettes, timetallet skrives aldri. */
function delVed11() {
  fireEvent.click(screen.getByText("timer.splitt.leggTilRad"));
  sett("til", 0, "11:00");
  sett("fra", 1, "11:00");
  sett("til", 1, "15:30");
}

beforeEach(() => {
  h.data["timer.dagsseddel.delOppKoblet"] = { projectId: "P1", maskiner: [], varer: [], tillegg: [], utlegg: [], reiser: [] };
  h.kall.mutate.length = 0;
});
afterEach(cleanup);

describe("Funn 6 — timer fra klokka i «Del opp»", () => {
  it("pausevinduet 11:00 ligger i del 2: 07–11 = 4 t, 11–15:30 = 4,5 − 0,5 = 4 t", () => {
    vis({ eierModus: true, pauseVindu: "11:00" });
    delVed11();
    expect(timer(0)).toBe("4");
    expect(timer(1)).toBe("4");
  });

  it("pausevinduet 09:00 ligger i del 1: 07–11 = 3,5 t, 11–15:30 = 4,5 t", () => {
    vis({ eierModus: true, pauseVindu: "09:00" });
    delVed11();
    expect(timer(0)).toBe("3.5");
    expect(timer(1)).toBe("4.5");
  });

  it("uten kjent pausevindu (attestering) bærer første del pausen; summen går opp", () => {
    vis({ eierModus: false });
    delVed11();
    expect(timer(0)).toBe("3.5");
    expect(timer(1)).toBe("4.5");
  });

  it("pausen utledes av spennet når originalen ikke har pauseMin", () => {
    render(
      <SplittRadModal
        radType="timer"
        original={{
          id: "rad1", lonnsartId: "l1", aktivitetId: "a1", externalCostObjectId: "eco1", projectId: "P1",
          byggeplassId: null, fraTid: "07:00", tilTid: "15:30", timer: 8,
        }}
        sheetId="s1" organizationId="o1" prosjekter={[]} tidsrundingMinutter={null}
        onLukk={() => {}} onLagret={() => {}}
      />,
    );
    delVed11();
    expect(timer(0)).toBe("3.5");
    expect(timer(1)).toBe("4.5");
  });

  it("timer kan rettes for hånd etter klokka", () => {
    vis({ eierModus: true, pauseVindu: "11:00" });
    delVed11();
    sett("timer", 0, "5");
    expect(timer(0)).toBe("5");
    expect(timer(1)).toBe("4");
  });
});

describe("Vakt: bare timeutregningen er endret (attestering og dagskort)", () => {
  const forventetDel = (fra: string, til: string, t: number) => ({
    projectId: "P1", lonnsartId: "l1", aktivitetId: "a1", externalCostObjectId: "eco1",
    byggeplassId: null, fraTid: fra, tilTid: til, timer: t, beskrivelse: "Vegg",
  });

  it("attestering (lederens vei): sender delene med samme felt som før, og ingen fordeling", () => {
    vis({ eierModus: false });
    delVed11();
    fireEvent.click(screen.getByText("timer.splitt.lagre"));
    expect(h.kall.mutate).toHaveLength(1);
    const sendt = h.kall.mutate[0] as { radType: string; radId: string; nyeRader: unknown[]; fordeling?: unknown };
    expect(sendt.radType).toBe("timer");
    expect(sendt.radId).toBe("rad1");
    expect(sendt.fordeling).toBeUndefined();
    expect(sendt.nyeRader).toEqual([
      (forventetDel("07:00", "11:00", 3.5)),
      (forventetDel("11:00", "15:30", 4.5)),
    ]);
  });

  it("dagskort (arbeiderens vei): sender delene og «Følger med»-fordelingen som før", () => {
    vis({ eierModus: true, pauseVindu: "11:00" });
    delVed11();
    fireEvent.click(screen.getByText("timer.splitt.lagre"));
    expect(h.kall.mutate).toHaveLength(1);
    const sendt = h.kall.mutate[0] as { nyeRader: unknown[] };
    expect(sendt.nyeRader).toEqual([
      (forventetDel("07:00", "11:00", 4)),
      (forventetDel("11:00", "15:30", 4)),
    ]);
  });

  it("Fra/Til uendret: timetallet røres ikke (bare beskrivelse rettet)", () => {
    vis({ eierModus: false });
    fireEvent.click(screen.getByText("timer.splitt.leggTilRad"));
    sett("timer", 0, "6");
    sett("timer", 1, "2");
    expect(timer(0)).toBe("6");
    expect(timer(1)).toBe("2");
  });
});

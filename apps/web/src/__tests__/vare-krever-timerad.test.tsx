// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, fireEvent, cleanup } from "@testing-library/react";

/**
 * Dagskort-modus (Kenneth 2026-12-06, «Kan vare føres uten timerad?» → «nei»): vare-vinduet har
 * ikke «Ingen timerad», sender alltid `krevTimerad`, og kan ikke lagre uten arbeidsrad. En eldre
 * linje uten timerad vises med «Mangler timerad» og en velger som kobler den (`oppdater`).
 */

type Kall = { sti: string; input: Record<string, unknown> };
const h = vi.hoisted(() => {
  const kall: Kall[] = [];
  const lag = (sti: string[]): unknown =>
    new Proxy(() => {}, {
      get(_m, p: string | symbol) {
        if (typeof p !== "string" || p === "then") return undefined;
        const navn = sti.join(".");
        if (p === "useQuery") return () => ({ data: undefined, isLoading: false });
        if (p === "useMutation")
          return () => ({ mutate: (input: Record<string, unknown>) => kall.push({ sti: navn, input }), isPending: false });
        if (p === "useUtils") return () => lag([]);
        if (p === "invalidate") return () => Promise.resolve();
        return lag([...sti, p]);
      },
    });
  return { kall, trpc: lag([]) };
});

vi.mock("@/lib/trpc", () => ({ trpc: h.trpc }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (k: string, o?: Record<string, unknown>) => (o ? `${k}${JSON.stringify(o)}` : k),
    i18n: { language: "nb" },
  }),
}));
vi.mock("@/components/timer/RadByggeplassFelt", () => ({
  useRadByggeplass: () => ({ kandidater: [], byggeplassId: null, setByggeplassId: () => {} }),
  RadByggeplassFelt: () => null,
}));
vi.mock("@/components/varelager/VareVelger", () => ({
  VareVelger: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <select data-testid="vare" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">-</option>
      <option value="vare1">Betong</option>
    </select>
  ),
}));

const proto = HTMLDialogElement.prototype as unknown as { showModal?: () => void; close?: () => void };
proto.showModal ??= function (this: HTMLDialogElement) { this.setAttribute("open", ""); };
proto.close ??= function (this: HTMLDialogElement) { this.removeAttribute("open"); };

import { KortVareforbrukModal } from "@/components/timer/KortVareforbrukModal";

afterEach(() => {
  cleanup();
  h.kall.length = 0;
});

const ARBEID = [
  { id: "t1", projectId: "pA", fraTid: "07:00", tilTid: "11:00", timer: "4", erReise: false, attestertStatus: null },
  { id: "t2", projectId: "pA", fraTid: "11:30", tilTid: "15:00", timer: "3.5", erReise: false, attestertStatus: null },
];
const REISE = [{ id: "r1", projectId: "pA", fraTid: "06:00", tilTid: "07:00", timer: "1", erReise: true, attestertStatus: null }];
const VARE = { id: "v1", antall: 2, vare: { id: "vare1", navn: "Betong", enhet: "m3" } };

function vis(o: { dagskort: boolean; rader?: typeof ARBEID; rad?: typeof VARE & { sheetTimerId?: string | null } }) {
  return render(
    <KortVareforbrukModal
      projectId="pA"
      prosjektNavn="Prosjekt A"
      dato="2026-12-06"
      dagsseddelId="s1"
      timerRader={o.rader ?? ARBEID}
      varer={[{ id: "vare1", navn: "Betong", varenummer: null, enhet: "m3" }]}
      byggeplasser={undefined}
      rad={o.rad}
      dagskortModus={o.dagskort}
      onClose={() => {}}
    />,
  );
}
const lagreKnapp = (v: ReturnType<typeof vis>) =>
  v.getAllByRole("button").find((b) => /vareLagre|handling\.lagre$/.test(b.textContent ?? ""))! as HTMLButtonElement;
const fyll = (v: ReturnType<typeof vis>) => {
  fireEvent.change(v.getByTestId("vare"), { target: { value: "vare1" } });
  fireEvent.change(v.getByRole("spinbutton"), { target: { value: "3" } });
};
const kallTil = (sti: string) => h.kall.filter((k) => k.sti === sti).map((k) => k.input);

describe("Dagskort — ny vare krever timerad (Kenneth 2026-12-06 «nei»)", () => {
  it("ingen «Ingen timerad»; første arbeidsrad forvalgt; lagres med krevTimerad", () => {
    const v = vis({ dagskort: true });
    const velger = v.getByTestId("vare-timerad-velger") as HTMLSelectElement;
    expect(Array.from(velger.options).map((o) => o.value)).toEqual(["t1", "t2"]);
    expect(velger.value).toBe("t1");
    fyll(v);
    fireEvent.click(lagreKnapp(v));
    expect(kallTil("vareforbruk.opprett")).toEqual([
      expect.objectContaining({ sheetTimerId: "t1", krevTimerad: true, dagsseddelId: "s1" }),
    ]);
  });

  it("uten arbeidsrad (bare reise): melding, Lagre sperret, ingenting sendes", () => {
    const v = vis({ dagskort: true, rader: REISE });
    expect(v.getByTestId("vare-mangler-arbeidsrad").textContent).toBe("timer.vare.forTimerForst");
    expect(v.queryByTestId("vare-timerad-velger")).toBeNull();
    fireEvent.change(v.getByTestId("vare"), { target: { value: "vare1" } });
    fireEvent.change(v.getByRole("spinbutton"), { target: { value: "3" } });
    expect(lagreKnapp(v).disabled).toBe(true);
    fireEvent.click(lagreKnapp(v));
    expect(kallTil("vareforbruk.opprett")).toEqual([]);
  });

  it("negativkontroll: utenfor dagskort-modus står «Ingen timerad» som før", () => {
    const v = vis({ dagskort: false });
    const velger = v.getByTestId("vare-timerad-velger") as HTMLSelectElement;
    expect(Array.from(velger.options).map((o) => o.value)).toEqual(["", "t1", "t2"]);
    expect(v.queryByTestId("vare-mangler-arbeidsrad")).toBeNull();
  });
});

describe("Dagskort — eldre vare uten timerad kobles i rette-vinduet", () => {
  it("«Mangler timerad» + velger; valgt rad sendes med oppdater", () => {
    const v = vis({ dagskort: true, rad: { ...VARE, sheetTimerId: null } });
    expect(v.getByText("timer.vare.manglerTimerad")).toBeTruthy();
    const velger = v.getByTestId("vare-koble-timerad") as HTMLSelectElement;
    expect(Array.from(velger.options).map((o) => o.value)).toEqual(["", "t1", "t2"]);
    fireEvent.change(velger, { target: { value: "t2" } });
    fireEvent.click(lagreKnapp(v));
    expect(kallTil("vareforbruk.oppdater")).toEqual([{ id: "v1", antall: 2, sheetTimerId: "t2" }]);
  });

  it("uten valg: bare mengden lagres — dataene endres ikke", () => {
    const v = vis({ dagskort: true, rad: { ...VARE, sheetTimerId: null } });
    fireEvent.click(lagreKnapp(v));
    expect(kallTil("vareforbruk.oppdater")).toEqual([{ id: "v1", antall: 2 }]);
  });

  it("negativkontroll: vare med timerad har ingen velger og intet merke", () => {
    const v = vis({ dagskort: true, rad: { ...VARE, sheetTimerId: "t1" } });
    expect(v.queryByTestId("vare-koble-timerad")).toBeNull();
    expect(v.queryByText("timer.vare.manglerTimerad")).toBeNull();
  });
});

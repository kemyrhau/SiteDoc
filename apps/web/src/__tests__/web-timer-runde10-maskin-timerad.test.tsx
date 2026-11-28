// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, cleanup, fireEvent, screen } from "@testing-library/react";

/**
 * Runde 10 (Kenneth 2026-11-28: «Det er ikke mulig å se hvilken timerad maskinen er tilknyttet i
 * rediger arbeid modalen»). Under hver maskin i «Rediger arbeid» (`RedigerRadModal`) står en grå
 * linje «på 07:00–15:00 · Timelønn» eller «Uten timerad». Slettes timeraden i vinduet, bytter
 * linjen straks. Koblingen vises bare — den sendes ikke ved lagring.
 *
 * Negativkontroll mot develop `d2856748`: linjen fantes ikke → testene røde.
 */

const h = vi.hoisted(() => {
  const data: Record<string, unknown> = {};
  const kall: Array<{ prosedyre: string; input: unknown }> = [];
  const lag = (sti: string[]): unknown =>
    new Proxy(() => {}, {
      get(_m, p: string | symbol) {
        if (typeof p !== "string" || p === "then") return undefined;
        const navn = sti.join(".");
        if (p === "useQuery") return () => ({ data: data[navn], isLoading: false });
        if (p === "useMutation")
          return () => ({ mutate: (input: unknown) => kall.push({ prosedyre: navn, input }), isPending: false });
        if (p === "useUtils") return () => lag([]);
        return lag([...sti, p]);
      },
    });
  return { data, kall, trpc: lag([]) };
});

vi.mock("@/lib/trpc", () => ({ trpc: h.trpc }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: { user: { name: "Kari Leder" } } }) }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (k: string, o?: Record<string, unknown>) => (o && "rad" in o ? `${k}:${String(o.rad)}` : k),
    i18n: { language: "nb" },
  }),
}));

const proto = HTMLDialogElement.prototype as unknown as { showModal?: () => void; close?: () => void };
proto.showModal ??= function (this: HTMLDialogElement) { this.setAttribute("open", ""); };
proto.close ??= function (this: HTMLDialogElement) { this.removeAttribute("open"); };

import { RedigerRadModal } from "@/components/attestering/RedigerRadModal";

afterEach(() => {
  cleanup();
  h.kall.length = 0;
  for (const k of Object.keys(h.data)) delete h.data[k];
});

const UTSTYR = [
  { id: "v1", merke: "Volvo", modell: "EC140", internNavn: null, internNummer: "1", kategori: "anleggsmaskin" },
  { id: "v2", merke: "Cat", modell: "308", internNavn: null, internNummer: "2", kategori: "anleggsmaskin" },
  { id: "v3", merke: "Hitachi", modell: "ZX", internNavn: null, internNummer: "3", kategori: "anleggsmaskin" },
];
const timer = (id: string, fra: string, til: string, lonnsartId: string, eco: string | null = null) => ({
  id, projectId: "p1", externalCostObjectId: eco, lonnsartId, aktivitetId: "a1",
  fraTid: fra, tilTid: til, timer: "4", attestertStatus: "pending", kortId: "k1",
});
const maskin = (id: string, vehicleId: string, sheetTimerId: string | null) => ({
  id, vehicleId, projectId: "p1", externalCostObjectId: null, byggeplassId: null, fraTid: null, tilTid: null,
  timer: "1", mengde: null, enhet: null, kortId: "k1", attestertStatus: "pending", sheetTimerId,
});

function vis() {
  h.data["timer.dagsseddel.hentForAttestering"] = {
    id: "s1", organizationId: "o1", ansatt: { id: "u1", name: "Ola", email: "ola@x", ansattnummer: null },
    prosjekt: { name: "P1" }, tillegg: [], pauseFra: null, pauseTil: null,
    timer: [timer("t1", "07:00", "11:00", "l1"), timer("t2", "11:30", "15:30", "l2"), timer("t9", "16:00", "18:00", "l2", "e9")],
    maskiner: [maskin("m1", "v1", "t1"), maskin("m2", "v2", null), maskin("m3", "v3", "t9")],
  };
  h.data["maskin.equipment.list"] = UTSTYR;
  h.data["timer.lonnsart.list"] = [{ id: "l1", navn: "Timelønn" }, { id: "l2", navn: "Overtid 50 %" }];
  return render(<RedigerRadModal sheetId="s1" projectId="p1" ecoId={null} onLukk={() => {}} />);
}
const linjer = () => screen.getAllByTestId("maskin-timerad").map((e) => e.textContent);

describe("Runde 10 — «Rediger arbeid» viser maskinens timerad", () => {
  it("koblet maskin: «på 07:00–11:00 · Timelønn»; uten kobling: «Uten timerad»; rad utenfor vinduet: fra sedelen", () => {
    vis();
    expect(linjer()).toEqual([
      "timer.rediger.maskinPaaTimerad:07:00–11:00 · Timelønn",
      "timer.rediger.maskinUtenTimerad",
      "timer.rediger.maskinPaaTimerad:16:00–18:00 · Overtid 50 %",
    ]);
  });

  it("timeraden slettes i vinduet: maskinens linje blir straks «Uten timerad»", () => {
    vis();
    // Første søppelbøtte = første arbeidsrad (t1).
    fireEvent.click(screen.getAllByRole("button", { name: "timer.rediger.slettRad" })[0]!);
    expect(linjer()[0]).toBe("timer.rediger.maskinUtenTimerad");
  });

  it("koblingen sendes ikke ved lagring (bare visning)", () => {
    vis();
    // Slett andre arbeidsrad (t2, uten maskin) og lagre.
    fireEvent.click(screen.getAllByRole("button", { name: "timer.rediger.slettRad" })[1]!);
    fireEvent.click(screen.getByRole("button", { name: "timer.rediger.lagre" }));
    expect(h.kall).toHaveLength(1);
    expect(JSON.stringify(h.kall[0]!.input)).not.toContain("sheetTimerId");
  });
});

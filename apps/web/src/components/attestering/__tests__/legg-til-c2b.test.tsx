// @vitest-environment jsdom
/**
 * Runde 22 (c2b) — Kenneth steg 9 «mangler å kunne legge til varer, tillegg, utlegg og reise».
 * Attestantens «+» sender linja til jobbens kort (kortId, sted, arbeidsrad); reisen sendes som
 * manuell reise i kortet. Merket «Lagt til av {navn} {tid}» står bare når posten er levert.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, within } from "@testing-library/react";

const h = vi.hoisted(() => {
  const kall: { sti: string; input: unknown }[] = [];
  const data: Record<string, unknown> = {};
  const lag = (sti: string[]): unknown =>
    new Proxy(() => {}, {
      get(_m, p: string | symbol) {
        if (typeof p !== "string" || p === "then") return undefined;
        const navn = sti.join(".");
        if (p === "useQuery") return () => ({ data: data[navn], error: data[`feil:${navn}`] ?? null });
        if (p === "useMutation") return () => ({ mutate: (input: unknown) => kall.push({ sti: navn, input }), isPending: false });
        return lag([...sti, p]);
      },
    });
  return { kall, data, trpc: lag([]) };
});

vi.mock("@/lib/trpc", () => ({ trpc: h.trpc }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o ? `${k}${JSON.stringify(o)}` : k) }),
}));

import { LeggTilLinje, type LeggTilJobb } from "../LeggTilLinje";
import { LagtTilMerke, LagtTilProvider } from "@/components/timer/KorrigertMerke";

const JOBB: LeggTilJobb = {
  sheetId: "s1", orgId: "org1", projectId: "pA", kortId: "kA", byggeplassId: "bp1", externalCostObjectId: null,
  sheetTimerId: "t1", aktivitetId: "a1", dato: "2026-11-30T00:00:00.000Z", arbeiderNavn: "Ola",
};

beforeEach(() => {
  h.kall.length = 0;
  h.data["timer.tillegg.list"] = [{ id: "tl1", navn: "Smuss", aktiv: true }];
  // Serverens faktiske svarform (`vareforbruk.ts` katalogForFirma): et objekt, ikke en liste.
  h.data["vareforbruk.katalogForFirma"] = { varer: [{ id: "v1", navn: "Pukk", enhet: "tonn", varenummer: null }], prosjektIderMedVarelager: ["pA"] };
  delete h.data["feil:vareforbruk.katalogForFirma"];
});
afterEach(cleanup);

function aapne(type: Parameters<typeof LeggTilLinje>[0]["type"], lonnsarter: { id: string; navn: string }[] = []) {
  const r = render(
    <LeggTilLinje type={type} jobb={JOBB} lonnsarter={lonnsarter} reiseKtx={{ reiseLonnsartId: "lr", grensepunktLonnsartIds: [] }} onLagret={() => {}} />,
  );
  fireEvent.click(r.container.querySelector(`[data-kort-legg-til="att-${type}"]`) as HTMLElement);
  return within(r.container.querySelector(`[data-legg-til-skjema="${type}"]`) as HTMLElement);
}

describe("(c2b) attestantens «+»", () => {
  it("tillegg lagres i jobbens kort med sted og arbeidsrad", () => {
    const s = aapne("tillegg");
    fireEvent.change(s.getByLabelText("timer.attestering.leggTil.velg"), { target: { value: "tl1" } });
    fireEvent.change(s.getByLabelText("timer.attestering.leggTil.antall"), { target: { value: "2,5" } });
    fireEvent.click(s.getByRole("button", { name: "timer.attestering.leggTil.leggTil" }));
    expect(h.kall).toEqual([{
      sti: "timer.dagsseddel.tilfoyTilleggRad",
      input: { sheetId: "s1", projectId: "pA", tilleggId: "tl1", antall: 2.5, byggeplassId: "bp1", externalCostObjectId: null, kortId: "kA", sheetTimerId: "t1" },
    }]);
  });

  it("vare sendes med sedelens dato og dagsseddelId", () => {
    const s = aapne("vare");
    fireEvent.change(s.getByLabelText("timer.attestering.leggTil.velg"), { target: { value: "v1" } });
    fireEvent.change(s.getByLabelText("timer.attestering.leggTil.antall"), { target: { value: "3" } });
    fireEvent.click(s.getByRole("button", { name: "timer.attestering.leggTil.leggTil" }));
    expect(h.kall[0]).toMatchObject({ sti: "vareforbruk.opprett", input: { dato: "2026-11-30", dagsseddelId: "s1", vareId: "v1", antall: 3, kortId: "kA" } });
  });

  it("reise sendes som manuell reise i kortet med retning og timer fra fra–til; reise-arten er foreslått", () => {
    const s = aapne("reise", [{ id: "l1", navn: "Ordinær" }, { id: "lr", navn: "Reise" }]);
    expect((s.getByLabelText("timer.attestering.leggTil.velg") as HTMLSelectElement).value).toBe("lr");
    fireEvent.click(s.getByRole("button", { name: "timer.reise.retning.retur" }));
    fireEvent.change(s.getByLabelText("timer.attestering.leggTil.fra"), { target: { value: "15:00" } });
    fireEvent.change(s.getByLabelText("timer.attestering.leggTil.til"), { target: { value: "16:30" } });
    fireEvent.click(s.getByRole("button", { name: "timer.attestering.leggTil.leggTil" }));
    expect(h.kall).toEqual([{
      sti: "timer.dagsseddel.tilfoyTimerRad",
      input: {
        sheetId: "s1", projectId: "pA", lonnsartId: "lr", aktivitetId: "a1", timer: 1.5, fraTid: "15:00", tilTid: "16:30",
        erReise: true, reiseKilde: "manuell", reiseRetning: "retur", byggeplassId: "bp1", externalCostObjectId: null, kortId: "kA", reiseIKort: true,
      },
    }]);
  });

  it("FUNN runde 23 steg 9: vare-velgeren viser katalogens varer (svaret er { varer, … })", () => {
    const s = aapne("vare");
    const velg = s.getByLabelText("timer.attestering.leggTil.velg") as HTMLSelectElement;
    expect(Array.from(velg.options).map((o) => o.textContent)).toEqual(["timer.attestering.leggTil.velg", "Pukk (tonn)"]);
  });

  it("FUNN runde 23 steg 9: Varelager av (FORBIDDEN) står som feil i velgeren, ingen krasj", () => {
    h.data["vareforbruk.katalogForFirma"] = undefined;
    h.data["feil:vareforbruk.katalogForFirma"] = Object.assign(new Error("Varelager-modulen er ikke aktivert"), { data: { code: "FORBIDDEN" } });
    const s = aapne("vare");
    expect(s.getByRole("alert").textContent).toBe("timer.prosjektkort.varelagerAv");
    expect((s.getByLabelText("timer.attestering.leggTil.velg") as HTMLSelectElement).options).toHaveLength(1);
  });

  it("«Legg til» er av til både valg og tall er satt", () => {
    const s = aapne("tillegg");
    const knapp = s.getByRole("button", { name: "timer.attestering.leggTil.leggTil" }) as HTMLButtonElement;
    expect(knapp.disabled).toBe(true);
    fireEvent.change(s.getByLabelText("timer.attestering.leggTil.velg"), { target: { value: "tl1" } });
    expect(knapp.disabled).toBe(true);
    fireEvent.click(knapp);
    expect(h.kall).toHaveLength(0);
  });
});

describe("(c2b) merket «Lagt til av»", () => {
  it("står når posten er levert, ellers ingenting", () => {
    const a = render(
      <LagtTilProvider lagtTil={{ "tillegg:x1": { avNavn: "Kari", ved: "2026-11-30T13:32:00.000Z" } }}>
        <LagtTilMerke type="tillegg" radId="x1" />
        <LagtTilMerke type="tillegg" radId="x2" />
        <LagtTilMerke type="vare" radId="x1" />
      </LagtTilProvider>,
    );
    const merker = a.container.querySelectorAll("[data-lagt-til-merke]");
    expect(merker).toHaveLength(1);
    expect(merker[0]!.getAttribute("data-lagt-til-merke")).toBe("tillegg:x1");
    expect(merker[0]!.textContent).toContain("timer.korrigert.lagtTilAvMedTid");
    expect(merker[0]!.textContent).toContain('"navn":"Kari"');
    cleanup();
    const b = render(<LagtTilMerke type="tillegg" radId="x1" />);
    expect(b.container.querySelector("[data-lagt-til-merke]")).toBeNull();
  });
});

describe("runde 23 funn 5 — attestantens «+ Reise» regnes fra arbeiderens oppmøtested", () => {
  const NOKLER = [
    "organisasjon.hentArbeidstidDefaults", "oppmotested.hentForFirma", "oppmotested.hentMatriseForFirma",
    "oppmotePeriode.hentMine", "oppmotePeriode.hentForSedel", "timer.lonnsart.list",
  ];
  const fast = (oppmotestedId: string) => ({ id: `p-${oppmotestedId}`, type: "kontor", fast: true, oppmotestedId, projectId: null, fraDato: "2026-01-01", tilDato: null });
  beforeEach(() => {
    h.data["organisasjon.hentArbeidstidDefaults"] = {
      reiseLonnsartId: "lr", reiseGrenser: [], reiseTerskelEnhet: "minutter", reiseTerskelMin: 30, reiseTerskelM: null,
      reiseUnderTerskelType: "arbeidstid", reiseOverTerskelType: "reisetid",
    };
    h.data["oppmotested.hentForFirma"] = [
      { id: "narvik", navn: "Kontor Narvik", lat: 0, lng: 0, radiusM: 100 },
      { id: "tromso", navn: "Kontor Tromsø", lat: 0, lng: 0, radiusM: 100 },
    ];
    h.data["oppmotested.hentMatriseForFirma"] = [
      { oppmotestedId: "narvik", byggeplassId: "bp1", kjoretidMin: 60, avstandM: 60000 },
      { oppmotestedId: "tromso", byggeplassId: "bp1", kjoretidMin: 10, avstandM: 5000 },
    ];
    // Den innloggede (attestanten) møter i Tromsø; arbeideren i Narvik.
    h.data["oppmotePeriode.hentMine"] = { perioder: [fast("tromso")], trengerValg: false };
    h.data["oppmotePeriode.hentForSedel"] = { perioder: [fast("narvik")] };
    h.data["timer.lonnsart.list"] = [
      { id: "l1", navn: "Ordinær", aktiv: true, erStandardvalg: true, type: "ordinaer" },
      { id: "lr", navn: "Reise", aktiv: true, erStandardvalg: false, type: "ordinaer" },
    ];
  });
  afterEach(() => {
    for (const k of NOKLER) delete h.data[k];
  });
  const JOBB_DAG: LeggTilJobb = { ...JOBB, dagsrader: [{ fraTid: "07:00", tilTid: "15:00", erReise: false }], jobbTid: { fra: "07:00", til: "15:00" } };
  function aapneReise() {
    const r = render(
      <LeggTilLinje type="reise" jobb={JOBB_DAG} lonnsarter={[{ id: "l1", navn: "Ordinær" }, { id: "lr", navn: "Reise" }]} reiseKtx={{ reiseLonnsartId: "lr", grensepunktLonnsartIds: [] }} onLagret={() => {}} />,
    );
    fireEvent.click(r.container.querySelector('[data-kort-legg-til="att-reise"]') as HTMLElement);
    return within(r.container.querySelector('[data-legg-til-skjema="reise"]') as HTMLElement);
  }
  const verdi = (s: ReturnType<typeof aapneReise>, navn: string) => (s.getByLabelText(navn) as HTMLInputElement).value;

  it("VAKTTEST runde 23 funn 5: Ut er forvalgt fra arbeiderens oppmøtested (Narvik, 60 min) og lagres med ruten", () => {
    const s = aapneReise();
    expect(verdi(s, "timer.attestering.leggTil.fra")).toBe("06:00");
    expect(verdi(s, "timer.attestering.leggTil.til")).toBe("07:00");
    fireEvent.click(s.getByRole("button", { name: "timer.attestering.leggTil.leggTil" }));
    expect(h.kall[0]).toMatchObject({
      sti: "timer.dagsseddel.tilfoyTimerRad",
      input: { fraTid: "06:00", tilTid: "07:00", timer: 1, reiseRetning: "ut", reiseOppmotestedId: "narvik", reiseKjoretidMin: 60, reiseAvstandM: 60000, kortId: "kA" },
    });
    expect((h.kall[0]!.input as { reiseRegel?: unknown }).reiseRegel).toBeTruthy();
  });

  it("VAKTTEST runde 23 funn 5: Retur er forvalgt etter jobben (15:00–16:00), og rettet tid står", () => {
    const s = aapneReise();
    fireEvent.click(s.getByRole("button", { name: "timer.reise.retning.retur" }));
    expect(verdi(s, "timer.attestering.leggTil.fra")).toBe("15:00");
    expect(verdi(s, "timer.attestering.leggTil.til")).toBe("16:00");
    fireEvent.change(s.getByLabelText("timer.attestering.leggTil.til"), { target: { value: "16:30" } });
    fireEvent.click(s.getByRole("button", { name: "timer.attestering.leggTil.leggTil" }));
    expect(h.kall[0]).toMatchObject({ input: { fraTid: "15:00", tilTid: "16:30", timer: 1.5, reiseRetning: "retur", reiseOppmotestedId: "narvik" } });
  });

  it("negativkontroll: uten periodene (ikke lastet) — ingen forslag og ingen rute, som før", () => {
    delete h.data["oppmotePeriode.hentForSedel"];
    const s = aapneReise();
    expect(verdi(s, "timer.attestering.leggTil.fra")).toBe("");
    expect(h.kall).toEqual([]);
  });
});

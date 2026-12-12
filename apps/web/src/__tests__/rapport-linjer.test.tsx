// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";

/**
 * Oppsett «Linjer» (C, ordre 2026-12-12). Kenneth: «vi kan benytte to rader for mannskap og maskin -> men vi kan
 * ikke benytte to skillelinjer, og vi kan ikke benytte dato på de to linjene». Skjermen: én linje pr. registrering,
 * dato bare på jobbens første linje, kant bare under jobben, «Sum pr. kategori» under.
 */
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (k: string, o?: Record<string, unknown>) => (o && "count" in o ? `${k}:${String(o.count)}/${String(o.jobber ?? "")}` : k),
    i18n: { language: "nb" },
  }),
}));
vi.mock("@tanstack/react-virtual", () => ({
  useVirtualizer: ({ count }: { count: number }) => ({
    getVirtualItems: () => Array.from({ length: count }, (_, i) => ({ index: i, key: i, start: i * 30 })),
    getTotalSize: () => count * 30,
    measureElement: () => {},
  }),
}));
vi.mock("@/hooks/useTabelloppsett", () => ({ useTabelloppsett: () => ({ kolonneBredder: {}, handleBreddeEndring: () => {} }) }));

import { TimerRapportDetaljer } from "@/components/timer/TimerRapportDetaljer";

afterEach(() => cleanup());

const rad = (id: string, lonnsart: string, timer: number, maskiner: unknown[] = []) => ({
  id, kortId: "k1", ansattId: "u1", dato: "2026-12-01", ansatt: "Ola", ansattnr: null, prosjekt: "Skole", lonnsart,
  lonnsartType: null, satsEnhet: null, aktivitet: "Arbeid", fraTid: "07:00", tilTid: "13:00", timer, beskrivelse: null,
  erReise: false, reiseRetning: null, fraSted: null, tilSted: null, reiseAvstandM: null, reiseKjoretidMin: null,
  reiseKilde: null, tidKilde: null, normStatus: null, radstatus: "attestert", seddelstatus: "accepted", maskiner,
});
const maskin = { id: "m1", navn: "Volvo EC220", timer: 3, enhet: "time", radstatus: "attestert" };
const detalj = {
  timerader: [rad("a", "Ordinær", 6, [maskin]), rad("b", "Overtid", 1.5)],
  maskinUtenTimerad: [], maskinIkkeEksporterbar: [], tillegg: [], utlegg: [],
} as never;

const vis = () =>
  render(
    <TimerRapportDetaljer
      detalj={detalj}
      isLoading={false}
      valgteRadTyper={["timer", "maskin"]}
      mottaker="intern"
      gruppering="ingen"
      valgteKolonner={["dato", "ansatt", "betegnelse", "timer"]}
      oppsett="linjer"
    />,
  );

describe("Oppsett «Linjer» — skjermen", () => {
  it("🔴 tre linjer i én jobb: dato bare på første, telling «linjer · jobber»", () => {
    const { container } = vis();
    expect(container.querySelector("[data-posttelling]")?.textContent).toBe("firma.timer.rapport.linjer.telling:3/1");
    const tekst = container.textContent ?? "";
    expect(tekst.split("2026-12-01").length - 1).toBe(1);
    expect(tekst).toContain("Volvo EC220");
  });

  it("🔴 «Sum pr. kategori» under tabellen med lønnsart og maskin", () => {
    const { container } = vis();
    const ks = container.querySelector("[data-kategorisum]");
    expect(ks).not.toBeNull();
    expect(ks!.querySelectorAll("[data-kategori='lonnsart']")).toHaveLength(2);
    expect(ks!.querySelector("[data-kategori='maskin']")?.textContent).toContain("Volvo EC220");
  });

  it("kontroll: uten oppsett «linjer» står Poster, uten kategorisum", () => {
    const { container } = render(
      <TimerRapportDetaljer detalj={detalj} isLoading={false} valgteRadTyper={["timer", "maskin"]} mottaker="intern" gruppering="ingen" />,
    );
    expect(container.querySelector("[data-posttelling]")?.textContent).toContain("firma.timer.rapport.poster.telling");
    expect(container.querySelector("[data-kategorisum]")).toBeNull();
  });
});

describe("RETUR 1 V5 — «Arbeider n» bare for kunden", () => {
  const medNummer = (mottaker: "intern" | "ekstern") =>
    render(
      <TimerRapportDetaljer
        detalj={detalj}
        isLoading={false}
        valgteRadTyper={["timer", "maskin"]}
        mottaker={mottaker}
        gruppering="ingen"
        valgteKolonner={["dato", "ansatt", "timer"]}
        oppsett="linjer"
        ansattSomNummer
      />,
    );

  it("🔴 intern med ansattSomNummer og Linjer: navnet står, ikke «Arbeider n»", () => {
    const tekst = medNummer("intern").container.textContent ?? "";
    expect(tekst).toContain("Ola");
    expect(tekst).not.toContain("firma.timer.rapport.faktura.arbeider");
  });

  it("kontroll: kunden får «Arbeider n», ikke navnet", () => {
    const tekst = medNummer("ekstern").container.textContent ?? "";
    expect(tekst).toContain("firma.timer.rapport.faktura.arbeider");
    expect(tekst).not.toContain("Ola");
  });
});

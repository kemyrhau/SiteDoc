// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";

/**
 * Del (b) RETUR 1 (Kontrollør, vilkår V3 og V4). Kenneth: «Ja til begge» (Detaljer følger malens Poster-oppsett).
 * V3: tellingen over tabellen er antall poster, ikke rader (planen: «Antallet over tabellen blir antall poster»).
 * V4: kundens kolonner er faste — hodet er ikke flyttbart, og malens kolonnevalg skrives ikke over.
 */
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (k: string, o?: Record<string, unknown>) => (o && "count" in o ? `${k}:${String(o.count)}` : k),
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

const rad = (id: string, lonnsart: string, timer: number) => ({
  id, kortId: "k1", ansattId: "u1", dato: "2026-12-01", ansatt: "Ola", ansattnr: null, prosjekt: "Skole", lonnsart,
  lonnsartType: null, satsEnhet: null, aktivitet: "Arbeid", fraTid: null, tilTid: null, timer, beskrivelse: null,
  erReise: false, reiseRetning: null, fraSted: null, tilSted: null, reiseAvstandM: null, reiseKjoretidMin: null,
  reiseKilde: null, tidKilde: null, normStatus: null, radstatus: "attestert", seddelstatus: "accepted", maskiner: [],
});
const detalj = {
  timerader: [rad("a", "Ordinær", 6), rad("b", "Overtid", 1.5)],
  maskinUtenTimerad: [], maskinIkkeEksporterbar: [], tillegg: [], utlegg: [],
} as never;

describe("Del (b) RETUR 1 V3 — tellingen er antall poster", () => {
  it("🔴 to timerader i samme jobb gir «1» over tabellen", () => {
    const { container } = render(
      <TimerRapportDetaljer detalj={detalj} isLoading={false} valgteRadTyper={["timer"]} mottaker="intern" gruppering="ingen" />,
    );
    expect(container.querySelector("[data-posttelling]")?.textContent).toBe("firma.timer.rapport.poster.telling:1");
  });
});

describe("Del (b) RETUR 1 V4 — kundens kolonner kan ikke flyttes", () => {
  it("🔴 kunden: ingen flyttehåndtak i hodet, og kolonnevalget skrives aldri", () => {
    const flytt = vi.fn();
    const { container } = render(
      <TimerRapportDetaljer
        detalj={detalj}
        isLoading={false}
        valgteRadTyper={["timer"]}
        mottaker="ekstern"
        gruppering="ingen"
        valgteKolonner={["dato", "ansatt", "timer"]}
        onKolonneRekkefolge={flytt}
      />,
    );
    expect(container.querySelectorAll('[aria-label="kolonne.flytt"]')).toHaveLength(0);
    expect(flytt).not.toHaveBeenCalled();
  });

  it("kontroll: intern med samme callback har flyttehåndtak", () => {
    const { container } = render(
      <TimerRapportDetaljer
        detalj={detalj}
        isLoading={false}
        valgteRadTyper={["timer"]}
        mottaker="intern"
        gruppering="ingen"
        valgteKolonner={["dato", "ansatt", "timer"]}
        onKolonneRekkefolge={vi.fn()}
      />,
    );
    expect(container.querySelectorAll('[aria-label="kolonne.flytt"]').length).toBeGreaterThan(0);
  });
});

describe("POST 2026-12-17 (7) C — «Timer» på kundens jobblinje (skjerm)", () => {
  const vis = (valgteKolonner: string[]) =>
    render(
      <TimerRapportDetaljer
        detalj={detalj}
        isLoading={false}
        valgteRadTyper={["timer"]}
        mottaker="ekstern"
        gruppering="ingen"
        valgteKolonner={valgteKolonner as never}
      />,
    ).container.textContent ?? "";

  it("🔴 «Timer» valgt: jobblinjen viser postens sum (6 + 1,5 = 7,50)", () => {
    expect(vis(["dato", "ansatt", "timer"])).toContain("7,50");
  });

  it("🔴 «Timer» ikke valgt: ingen sum-kolonne", () => {
    expect(vis(["dato", "ansatt"])).not.toContain("7,50");
  });
});

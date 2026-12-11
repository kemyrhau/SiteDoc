// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";

/**
 * Ordre 11.12 (Kenneth: «Når uattesterte er med, da ser jeg ikke forskjell på attesterte og
 * uattesterte.»). Med krysset: uattestert rad får et dempet merke i «Status» («Sendt»/«Utkast»),
 * attestert rad ingen merke, summen «herav ikke attestert», og «Status» står også når malen
 * ikke har kolonnen. Uten krysset: som før.
 */
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o?.timer ? `${k}:${o.timer}` : k), i18n: { language: "nb" } }),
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

const rad = (id: string, radstatus: string, seddelstatus: string, timer: number) => ({
  id, dato: "2026-12-01", ansatt: "Ola", ansattnr: null, prosjekt: "Skole", lonnsart: "Ordinær", lonnsartType: null,
  satsEnhet: null, aktivitet: "Arbeid", fraTid: null, tilTid: null, timer, beskrivelse: null, erReise: false,
  reiseRetning: null, fraSted: null, tilSted: null, reiseAvstandM: null, reiseKjoretidMin: null, reiseKilde: null,
  tidKilde: null, normStatus: null, radstatus, seddelstatus, maskiner: [],
  internProsjektnr: null, eksternProsjektnr: null, sitedocNr: null,
});
const vis = (taMedUattesterte: boolean, valgteKolonner?: string[]) =>
  render(
    <TimerRapportDetaljer
      detalj={{ timerader: [rad("a", "attestert", "accepted", 7.5), rad("b", "pending", "sent", 2), rad("c", "pending", "draft", 1)], maskinUtenTimerad: [], maskinIkkeEksporterbar: [], tillegg: [], utlegg: [] } as never}
      isLoading={false}
      valgteRadTyper={["timer"]}
      mottaker="intern"
      gruppering="ansatt"
      valgteKolonner={valgteKolonner}
      taMedUattesterte={taMedUattesterte}
    />,
  );

describe("Ordre 11.12 — rapportens Detaljer skiller attesterte fra uattesterte", () => {
  it("🔴 med krysset: merke «Sendt» og «Utkast» på de uattesterte, ingen merke på den attesterte", () => {
    const { container } = vis(true);
    const merker = Array.from(container.querySelectorAll("[data-status]")).map((e) => [e.getAttribute("data-status"), e.textContent]);
    expect(merker).toEqual([
      ["sent", "timer.statusType.sent"],
      ["draft", "timer.statusType.draft"],
    ]);
    expect(container.querySelector('[data-linje="r1"]')!.textContent).toContain("timer.attestering.radStatus.attestert");
  });

  it("🔴 med krysset: summen viser «herav ikke attestert»", () => {
    const { container } = vis(true);
    const tekst = container.textContent ?? "";
    expect(tekst).toContain("firma.timer.rapport.detaljer.heravIkkeAttestert:3,00");
  });

  it("🔴 med krysset: «Status» står også når malen ikke har kolonnen", () => {
    const { container } = vis(true, ["dato", "ansatt", "timer"]);
    expect(container.querySelectorAll("[data-status]")).toHaveLength(2);
  });

  it("uten krysset: ingen merker, ingen «herav», og malens kolonner står", () => {
    const { container } = vis(false, ["dato", "ansatt", "timer"]);
    expect(container.querySelectorAll("[data-status]")).toHaveLength(0);
    expect(container.textContent).not.toContain("heravIkkeAttestert");
    expect(container.textContent).not.toContain("timer.statusType");
  });
});

describe("Ordre 11.12 — mottaker ekstern med krysset: merket står ved datoen", () => {
  it("🔴 uattesterte rader merkes i datocellen (ingen Status-kolonne), attestert uten merke", () => {
    const { container } = render(
      <TimerRapportDetaljer
        detalj={{ timerader: [rad("a", "attestert", "accepted", 7.5), rad("b", "pending", "sent", 2)], maskinUtenTimerad: [], maskinIkkeEksporterbar: [], tillegg: [], utlegg: [] } as never}
        isLoading={false}
        valgteRadTyper={["timer"]}
        mottaker="ekstern"
        gruppering="ingen"
        taMedUattesterte
      />,
    );
    const merker = Array.from(container.querySelectorAll("[data-status]"));
    expect(merker.map((e) => e.getAttribute("data-status"))).toEqual(["sent"]);
    expect(container.textContent).not.toContain("timer.attestering.radStatus.attestert");
  });
});

describe("Runde 59 steg 1 — sum-etiketten kuttes ikke", () => {
  it("🔴 navn og «herav ikke attestert» står i ett felt over kolonnene foran første sum, på hver sin linje, uten avkutting", () => {
    const { container } = render(
      <TimerRapportDetaljer
        detalj={{ timerader: [{ ...rad("b", "pending", "sent", 1), ansatt: "Kari Nordmann" }], maskinUtenTimerad: [], maskinIkkeEksporterbar: [], tillegg: [], utlegg: [] } as never}
        isLoading={false}
        valgteRadTyper={["timer"]}
        mottaker="intern"
        gruppering="ansatt"
        valgteKolonner={["dato", "ansatt", "prosjekt", "betegnelse", "timer", "status"]}
        taMedUattesterte
      />,
    );
    const felt = container.querySelector("[data-sum-etikett]") as HTMLElement;
    expect(felt).not.toBeNull();
    // Feltet går over dato, ansatt, prosjekt og betegnelse (fire kolonner foran «timer»).
    expect((felt.parentElement as HTMLElement).style.gridColumn).toBe("span 4");
    expect(felt.className).toMatch(/\bwhitespace-normal\b/);
    expect(felt.closest(".truncate")).toBeNull();
    expect(felt.firstElementChild?.textContent).toBe("firma.timer.rapport.detaljer.subtotal");
    expect(felt.querySelector("[data-herav]")?.textContent).toBe("firma.timer.rapport.detaljer.heravIkkeAttestert:1,00");
  });
});

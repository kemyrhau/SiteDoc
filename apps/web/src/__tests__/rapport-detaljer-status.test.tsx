// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";

/**
 * Ordre 11.12 (Kenneth: «Når uattesterte er med, da ser jeg ikke forskjell på attesterte og
 * uattesterte.»). Med krysset: uattestert rad får et dempet merke i «Status» («Sendt»/«Utkast»),
 * RETUR 4: alle rader får merke i den faste venstrekolonnen (attestert grønt), summen «herav ikke attestert», og tekstkolonnen «Status» skjult
 * på skjermen når merket står fast. Intern: alltid «Maskintimer». Uten krysset: som før.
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
  it("🔴 RETUR 4: med krysset får alle rader merke — «Attestert» grønt, «Sendt» blått, «Utkast» grått", () => {
    const { container } = vis(true);
    const merker = Array.from(container.querySelectorAll("[data-status]")).map((e) => [e.getAttribute("data-status"), e.textContent, (e.className.match(/bg-(green|blue|gray)-100/) ?? [])[1]]);
    expect(merker).toEqual([
      ["attestert", "timer.attestering.radStatus.attestert", "green"],
      ["sent", "timer.statusType.sent", "blue"],
      ["draft", "timer.statusType.draft", "gray"],
    ]);
  });

  it("🔴 RETUR 4: merket står i den faste venstrekolonnen (sticky), først i raden", () => {
    const { container } = vis(true);
    const merke = container.querySelector('[data-linje="post1"] [data-status]') as HTMLElement;
    const celle = merke.parentElement as HTMLElement;
    expect(celle.style.position).toBe("sticky");
    expect(celle.style.left).toBe("0px");
    expect(celle.parentElement!.firstElementChild).toBe(celle);
  });

  it("🔴 med krysset: summen viser «herav ikke attestert»", () => {
    const { container } = vis(true);
    const tekst = container.textContent ?? "";
    expect(tekst).toContain("firma.timer.rapport.detaljer.heravIkkeAttestert:3,00");
  });

  it("🔴 Kontrollør f8386fb1: med krysset står «Status» én gang — det faste merket, tekstkolonnen skjult på skjermen", () => {
    const { container } = vis(true, ["dato", "ansatt", "timer", "status"]);
    expect(container.textContent!.split("timer.eksport.kolStatus").length - 1).toBe(1);
    expect(container.querySelector('[data-linje="post1"]')!.textContent).toContain("timer.attestering.radStatus.attestert");
  });

  it("🔴 Kontrollør f8386fb1: den faste kolonnen har ingen blå stripe og hvit bunn", () => {
    const { container } = vis(true);
    const celle = container.querySelector('[data-linje="post1"] [data-status]')!.parentElement as HTMLElement;
    expect(celle.className).toContain("bg-white");
    expect(celle.className).not.toContain("border-l-4");
  });

  it("🔴 vedtak 2026-12-11: intern får «Maskintimer» selv uten maskin og uten kolonnen i malen; ekstern ikke", () => {
    const { container } = vis(false, ["dato", "ansatt", "timer"]);
    expect(container.textContent).toContain("timer.eksport.kolMaskintimer");
    const ekstern = render(
      <TimerRapportDetaljer
        detalj={{ timerader: [rad("a", "attestert", "accepted", 7.5)], maskinUtenTimerad: [], maskinIkkeEksporterbar: [], tillegg: [], utlegg: [] } as never}
        isLoading={false}
        valgteRadTyper={["timer"]}
        mottaker="ekstern"
        gruppering="ingen"
        valgteKolonner={["dato", "ansatt", "timer"]}
      />,
    );
    expect(ekstern.container.textContent).not.toContain("timer.eksport.kolMaskintimer");
  });

  it("uten krysset: ingen merker, ingen «herav», og malens kolonner står", () => {
    const { container } = vis(false, ["dato", "ansatt", "timer"]);
    expect(container.querySelectorAll("[data-status]")).toHaveLength(0);
    expect(container.textContent).not.toContain("heravIkkeAttestert");
    expect(container.textContent).not.toContain("timer.statusType");
  });
});

describe("Ordre 11.12 — mottaker ekstern med krysset: merket står ved datoen", () => {
  it("🔴 ekstern med krysset: merket i den faste kolonnen også uten Status-kolonne", () => {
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
    expect(merker.map((e) => e.getAttribute("data-status"))).toEqual(["attestert", "sent"]);
    expect((merker[1]!.parentElement as HTMLElement).style.position).toBe("sticky");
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

describe("Del (b) — Poster: blandet status og maskin som underlinje", () => {
  const maskin = (navn: string, radstatus: string, seddelstatus?: string) => ({
    id: `m-${navn}`, navn, timer: 2, mengde: null, enhet: null, radstatus, seddelstatus, utleieEnhet: null,
  });
  const visPost = (taMedUattesterte: boolean) =>
    render(
      <TimerRapportDetaljer
        detalj={{
          timerader: [
            { ...rad("a", "attestert", "accepted", 6), kortId: "k1", maskiner: [maskin("Volvo", "pending", "sent"), maskin("Cat", "pending", "sent")] },
            { ...rad("b", "pending", "sent", 1.5), kortId: "k1", lonnsart: "Overtid" },
          ],
          maskinUtenTimerad: [], maskinIkkeEksporterbar: [], tillegg: [], utlegg: [],
        } as never}
        isLoading={false}
        valgteRadTyper={["timer", "maskin"]}
        mottaker="intern"
        gruppering="ingen"
        valgteKolonner={["dato", "ansatt", "timer"]}
        taMedUattesterte={taMedUattesterte}
      />,
    );

  it("🔴 én post for samme jobb: laveste status med «+», fordelingen i timer ved hover", () => {
    const { container } = visPost(true);
    expect(container.querySelectorAll('[data-linje^="post"]')).toHaveLength(1);
    const merke = container.querySelector('[data-linje^="post"] [data-status]') as HTMLElement;
    expect(merke.getAttribute("data-status")).toBe("sent");
    expect(merke.textContent).toBe("firma.timer.rapport.poster.statusBlandet");
    expect(merke.getAttribute("title")).toBe("firma.timer.rapport.poster.statusAndel:1,50 · firma.timer.rapport.poster.statusAndel:6,00");
  });

  it("🔴 maskinene er underlinjer uten dato; lik status som posten gir ikke eget merke", () => {
    const { container } = visPost(true);
    const under = Array.from(container.querySelectorAll('[data-linje^="under"]'));
    expect(under).toHaveLength(2);
    // Posten er «sent» (laveste), maskinene er «sent» → ingen egne merker.
    expect(under.map((u) => u.querySelector("[data-status]"))).toEqual([null, null]);
    const celler = Array.from(under[0]!.children).map((e) => e.textContent);
    expect(celler.slice(1, 4)).toEqual(["", "", "Volvo"]);
  });

  it("🔴 maskin med annen status enn posten får eget merke", () => {
    const { container } = render(
      <TimerRapportDetaljer
        detalj={{
          timerader: [{ ...rad("a", "attestert", "accepted", 6), kortId: "k1", maskiner: [maskin("Volvo", "pending", "sent")] }],
          maskinUtenTimerad: [], maskinIkkeEksporterbar: [], tillegg: [], utlegg: [],
        } as never}
        isLoading={false}
        valgteRadTyper={["timer", "maskin"]}
        mottaker="intern"
        gruppering="ingen"
        taMedUattesterte
      />,
    );
    expect(container.querySelector('[data-linje^="under"] [data-status]')?.getAttribute("data-status")).toBe("sent");
  });

  it("uten krysset: ingen merker, men posten og underlinjene står", () => {
    const { container } = visPost(false);
    expect(container.querySelectorAll("[data-status]")).toHaveLength(0);
    expect(container.querySelectorAll('[data-linje^="under"]')).toHaveLength(2);
    expect(container.querySelector("[data-posttelling]")?.textContent).toBe("firma.timer.rapport.poster.telling");
  });
});

// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";

/**
 * RETUR 3 M12 fix/prosjektnr-uten-sd (Kenneth 2026-12-10: «kan vi gjøre det valgfritt å vise prosjektnummer,
 * eksternt/internt sd-»). Rapportens detaljvisning: hver nummerkolonne viser sitt eget felt; uten valg
 * står ingen av dem.
 */
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k: string) => k, i18n: { language: "nb" } }) }));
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

const tillegg = {
  id: "g1", dato: "2026-11-16", ansatt: "Ola", ansattnr: null, prosjekt: "Skole", tillegg: "Kost", antall: 2,
  kommentar: null, radstatus: "attestert",
  internProsjektnr: "INT-77", eksternProsjektnr: "EXT-88", sitedocNr: "SD-20260101-0099",
};
const vis = (valgteKolonner?: string[]) =>
  render(
    <TimerRapportDetaljer
      detalj={{ timerader: [], maskinUtenTimerad: [], maskinIkkeEksporterbar: [], tillegg: [tillegg], utlegg: [] } as never}
      isLoading={false}
      valgteRadTyper={["tillegg"]}
      mottaker="intern"
      gruppering="ingen"
      valgteKolonner={valgteKolonner}
    />,
  );

describe("RETUR 3 M12 — rapportens detaljvisning og de tre prosjektnumrene", () => {
  it("🔴 valgt: hver kolonne viser sitt felt, i malens rekkefølge", () => {
    const { container } = vis(["dato", "sitedocNr", "prosjektnummer", "eksterntProsjektnr"]);
    const celler = Array.from(container.querySelector('[data-linje="post0"]')!.children).map((e) => e.textContent);
    // Del (b) Poster: numrene i malens rekkefølge, så «Aktivitet / maskin» og tallblokken (Maskintimer
    // alltid internt, tillegget «Kost»).
    expect(celler.slice(1)).toEqual(["SD-20260101-0099", "INT-77", "EXT-88", "", "", "2,0"]);
  });

  it("🔴 uten valg: ingen av numrene", () => {
    const { container } = vis();
    expect(container.textContent).not.toMatch(/INT-77|EXT-88|SD-20260101-0099/);
  });
});

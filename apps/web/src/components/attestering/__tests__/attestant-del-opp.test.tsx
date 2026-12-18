// @vitest-environment jsdom
/**
 * VAKTTEST «attestanten kan Del opp» (Kenneth 2026-12-02: «men attestanten må også kunne dele kort.»).
 * Serveren (`delJobb`) deler bare en jobb der ALLE linjene venter. Rendret panel:
 *  - alle venter → «Del opp»-knappen ved Fra–til;
 *  - én linje attestert → forklaringen der knappen var, ingen knapp;
 *  - hele kortet attestert (runde 30 steg 4: Fra–til-raden sto tom) → forklaringen, ingen knapp;
 *  - firmavalget «rediger ved attestering» av → verken knapp eller forklaring.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";

vi.mock("@/lib/trpc", () => {
  const lag = (sti: string[]): unknown =>
    new Proxy(() => {}, {
      get: (_m, p: string | symbol) => {
        if (typeof p !== "string" || p === "then") return undefined;
        if (p === "useQuery") return () => ({ data: undefined, isLoading: false });
        if (p === "useMutation") return () => ({ mutate: () => {}, mutateAsync: async () => ({}), isPending: false });
        if (p === "useUtils") return () => lag([]);
        return lag([...sti, p]);
      },
    });
  return { trpc: lag([]) };
});
vi.mock("@/kontekst/firma-kontekst", () => ({ useFirma: () => ({ valgtFirma: { id: "org1" } }) }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: { user: { id: "u-att" } } }) }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o ? `${k}${JSON.stringify(o)}` : k), i18n: { language: "nb" } }),
}));

import { RegistreringPanel } from "../RegistreringPanel";
import type { AttKort, AttLinje, AttSedel } from "../attestering-tabell";

function timerLinje(id: string, fra: string, til: string, status: "venter" | "attestert"): AttLinje {
  const rad = {
    id, kortId: "k1", fraTid: fra, tilTid: til, pauseMin: 0, timer: 2, erReise: false, projectId: "p1",
    lonnsartId: "l1", aktivitetId: null, ecoId: null, byggeplassId: null, attestertStatus: status === "attestert" ? "attestert" : "pending",
    reiseRegel: null,
  };
  return {
    nokkel: `s1:${id}`, sheetId: "s1", kortNokkel: "s1:k1",
    linje: { fraTid: fra, tilTid: til, timer: 2, maskiner: [], avvik: [], aktivitet: null, betegnelse: "Timelønn" },
    kilde: { type: "timer", rad, maskiner: [], varer: [] },
    radIder: { timer: [id], maskin: [] },
    harHandling: true, ventende: status === "venter", attestert: status === "attestert",
    sperre: null, projectId: "p1", rettet: {}, avvikMerker: [],
  } as unknown as AttLinje;
}

function kortMed(statuser: ("venter" | "attestert")[]): AttKort {
  return {
    nokkel: "s1:k1", sheetId: "s1", projectId: "p1", prosjektnummer: "P1", eksterntProsjektnr: "", sitedocNr: "", prosjekt: "Prosjekt 1",
    underprosjekt: null, underprosjektMerke: null, byggeplass: null, reise: false,
    linjer: statuser.map((s, i) => timerLinje(`t${i}`, i === 0 ? "07:00" : "09:00", i === 0 ? "09:00" : "11:00", s)),
  };
}

const sedel = (redigerTillatt: boolean): AttSedel =>
  ({
    id: "s1", dato: "2026-11-21T00:00:00.000Z", totaltimer: 4, dagsnorm: 7.5, pauseMin: 0, tilleggHarKrav: false,
    redigerTillatt, manglerMaskinforerbevis: false, ansatt: null, timer: [], maskiner: [], tillegg: [], utlegg: [], varer: [],
  }) as AttSedel;

/** Som `AttesteringTabell.registrering`: kanAttestere = egne linjer finnes, kanRette = valget + en ventende. */
function vis(statuser: ("venter" | "attestert")[], redigerTillatt = true) {
  const kort = kortMed(statuser);
  const s = sedel(redigerTillatt);
  return render(
    <RegistreringPanel
      kort={kort}
      sedel={s}
      orgId="org1"
      kanAttestere={true}
      kanRette={redigerTillatt && kort.linjer.some((l) => l.ventende)}
      lonnsarter={[{ id: "l1", navn: "Timelønn" }]}
      onEndret={() => {}}
      onLukk={() => {}}
    />,
  );
}

const knapp = (c: HTMLElement) => c.querySelector("[data-del-opp-knapp]");
const forklaring = (c: HTMLElement) => c.querySelector('[data-testid="del-opp-ikke-alle-venter"]');

describe("Attestantens «Del opp» følger serverens krav om at alle linjer venter", () => {
  afterEach(cleanup);

  it("alle linjene venter → knappen, ingen forklaring", () => {
    const { container } = vis(["venter", "venter"]);
    expect(knapp(container)).not.toBeNull();
    expect(forklaring(container)).toBeNull();
  });

  it("🔴 én linje attestert → forklaringen der knappen var, ingen knapp", () => {
    const { container } = vis(["venter", "attestert"]);
    expect(knapp(container)).toBeNull();
    expect(forklaring(container)?.textContent).toBe("timer.attestering.registrering.ikkeAlleVenterDelOpp");
  });

  it("🔴 runde 30 steg 4: hele kortet attestert → forklaringen står, Fra–til-raden er ikke tom", () => {
    const { container } = vis(["attestert", "attestert"]);
    expect(knapp(container)).toBeNull();
    expect(forklaring(container)?.textContent).toBe("timer.attestering.registrering.ikkeAlleVenterDelOpp");
  });

  it("negativkontroll: firmavalget av → verken knapp eller forklaring", () => {
    const { container } = vis(["venter", "attestert"], false);
    expect(knapp(container)).toBeNull();
    expect(forklaring(container)).toBeNull();
  });
});

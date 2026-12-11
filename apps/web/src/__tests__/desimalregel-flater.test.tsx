// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, cleanup, fireEvent, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * VAKTTEST desimalregelen pr. flate (Kenneth 2026-12-02: «la timer stå med to desimaler, en regel
 * er bedre enn to, litt her og litt der» + «ja» på «timer to desimaler, mengder én desimal»).
 * RETUR 686e4ca4 (Kontrollør): hver flate rendres, så testen blir rød om komponenten velger feil
 * formatter — ikke bare om hjelperen er feil. Flatene: delingsfeltet «Kort A [x] · Kort B y» for
 * maskin, sedelsidens «Rediger», «Høyst» i «Rediger arbeid», «Følger med» i dagskortet, og
 * timerapporten (Detaljer + firmarapporten).
 */

const h = vi.hoisted(() => {
  const data: Record<string, unknown> = {};
  const kall: Array<{ prosedyre: string; input: unknown }> = [];
  const lag = (sti: string[]): unknown =>
    new Proxy(() => {}, {
      get(_m, p: string | symbol) {
        if (typeof p !== "string" || p === "then") return undefined;
        const navn = sti.join(".");
        if (p === "useQuery") return () => ({ data: data[navn], error: null, isLoading: false, refetch: () => {} });
        if (p === "useMutation")
          return () => ({ mutate: (input: unknown) => kall.push({ prosedyre: navn, input }), mutateAsync: async () => ({}), isPending: false });
        if (p === "useUtils") return () => lag([]);
        return lag([...sti, p]);
      },
      apply: () => undefined,
    });
  return { data, kall, trpc: lag([]) };
});

vi.mock("@/lib/trpc", () => ({ trpc: h.trpc }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: { user: { name: "Kari Leder" } } }) }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o ? `${k}${JSON.stringify(o)}` : k), i18n: { language: "nb" } }),
}));
// jsdom har ingen layout: virtualiseringen tegner alle radene.
vi.mock("@tanstack/react-virtual", () => ({
  useVirtualizer: ({ count }: { count: number }) => ({
    getVirtualItems: () => Array.from({ length: count }, (_, i) => ({ index: i, key: i, start: i * 30 })),
    getTotalSize: () => count * 30,
    measureElement: () => {},
  }),
}));
vi.mock("@/hooks/useTabelloppsett", () => ({
  useTabelloppsett: () => ({ kolonneBredder: {}, handleBreddeEndring: () => {} }),
}));

const proto = HTMLDialogElement.prototype as unknown as { showModal?: () => void; close?: () => void };
proto.showModal ??= function (this: HTMLDialogElement) { this.setAttribute("open", ""); };
proto.close ??= function (this: HTMLDialogElement) { this.removeAttribute("open"); };

import { DeltLinjeFelt, type DeltRadType } from "@/components/timer/del-opp";
import { AttesteringDetaljEdit } from "@/components/timer/AttesteringDetalj_Edit";
import { RedigerRadModal } from "@/components/attestering/RedigerRadModal";
import { FolgerMedSeksjon, beregnFolgerMed, type FolgerMedData } from "@/components/timer/FolgerMedSeksjon";
import { TimerRapportDetaljer } from "@/components/timer/TimerRapportDetaljer";

afterEach(() => {
  cleanup();
  h.kall.length = 0;
  for (const k of Object.keys(h.data)) delete h.data[k];
});

describe("delingsfeltet «Kort A [x] · Kort B y» — maskin som timer, vare som mengde", () => {
  /** Linja står i kort B (egen del), partneren (kort A) har resten; summen 4,50. */
  const vis = (radType: DeltRadType, egen: number, partner: number) =>
    render(
      <DeltLinjeFelt
        sheetId="s1"
        radType={radType}
        radId="b1"
        egen={egen}
        rolle="b"
        partnerKortId="kA"
        oppslag={{ delt: [{ radType, aId: "a1", bId: "b1" }], antallFor: () => partner }}
        onLagret={() => {}}
      />,
    );
  const felt = () => screen.getByRole("textbox") as HTMLInputElement;
  const partnerTekst = (c: HTMLElement) => (c.querySelector("span.tabular-nums") as HTMLElement).textContent;

  it("maskin: feltet og partneren vises «x,yz»", () => {
    const { container } = vis("maskin", 1.5, 3);
    expect(felt().value).toBe("1,50");
    expect(partnerTekst(container)).toBe("3,00");
  });

  it("maskin: det skrevne rundes til to desimaler, og A + B = summen", () => {
    vis("maskin", 1.5, 3);
    fireEvent.change(felt(), { target: { value: "1,25" } });
    fireEvent.blur(felt());
    const fordel = h.kall.filter((k) => k.prosedyre === "timer.dagsseddel.fordelDeltLinje");
    expect(fordel).toHaveLength(1);
    // B = 1,25 (skrevet, ikke rundet til 1,3); A = summen − B = 3,25.
    const { antallA } = fordel[0]!.input as { antallA: number };
    expect(antallA).toBe(3.25);
    expect(antallA + 1.25).toBe(4.5);
  });

  it("negativkontroll: vare har én desimal og rundes til én", () => {
    const { container } = vis("vare", 1.5, 3);
    expect(felt().value).toBe("1,5");
    expect(partnerTekst(container)).toBe("3,0");
    fireEvent.change(felt(), { target: { value: "1,25" } });
    fireEvent.blur(felt());
    const fordel = h.kall.filter((k) => k.prosedyre === "timer.dagsseddel.fordelDeltLinje");
    expect((fordel[0]!.input as { antallA: number }).antallA).toBe(3.2);
  });
});

describe("sedelsidens «Rediger» (AttesteringDetaljEdit) — maskintimer med komma og to desimaler", () => {
  it("originalen og maskingruppen viser «2,30», aldri «2.30»", () => {
    h.data["prosjekt.hentForTimer"] = [{ id: "pA", name: "Skole", internalProjectNumber: "1001" }];
    const { container } = render(
      <AttesteringDetaljEdit
        sheetId="s1"
        organizationId="org1"
        timerRader={[{ id: "t1", lonnsartId: "l1", aktivitetId: "a1", externalCostObjectId: null, projectId: "pA", byggeplassId: null, fraTid: "07:00", tilTid: "15:00", timer: "7.5", attestertStatus: "pending" }]}
        tilleggRader={[]}
        maskinRader={[{ id: "m1", vehicleId: "v1", projectId: "pA", externalCostObjectId: null, byggeplassId: null, fraTid: null, tilTid: null, timer: "2.3", mengde: null, enhet: null, attestertStatus: "pending" }]}
        onAvbryt={() => {}}
        onLagret={() => {}}
      />,
    );
    const tekst = container.textContent ?? "";
    expect(tekst).toContain("timer.detalj.maskinRader: 2,30t");
    expect(tekst).toContain("timer.detalj.timerRader: 7,50t");
    expect(tekst).toContain("(2,30 timer.timerEnhet)");
    expect(tekst).not.toMatch(/\d\.\d\d/);
  });
});

describe("«Rediger arbeid» (RedigerRadModal) — «Høyst» med to desimaler", () => {
  it("høyst = arbeidstimene 8 → «8,00»", () => {
    h.data["timer.dagsseddel.hentForAttestering"] = {
      id: "s1", organizationId: "o1", ansatt: { id: "u1", name: "Ola", email: "ola@x", ansattnummer: null },
      prosjekt: { name: "P1" }, tillegg: [], pauseFra: null, pauseTil: null,
      timer: [{ id: "t1", projectId: "p1", externalCostObjectId: null, lonnsartId: "l1", aktivitetId: "a1", fraTid: "07:00", tilTid: "15:00", timer: "8", attestertStatus: "pending", kortId: "k1" }],
      maskiner: [{ id: "m1", vehicleId: "v1", projectId: "p1", externalCostObjectId: null, byggeplassId: null, fraTid: null, tilTid: null, timer: "2", mengde: null, enhet: null, kortId: "k1", attestertStatus: "pending" }],
    };
    h.data["maskin.equipment.list"] = [{ id: "v1", merke: "Volvo", modell: "EC140", internNavn: null, internNummer: "1", kategori: "anleggsmaskin" }];
    render(<RedigerRadModal sheetId="s1" projectId="p1" ecoId={null} onLukk={() => {}} />);
    expect(screen.getByTestId("maskin-hoyst").textContent).toBe('timer.maskin.hoyst{"timer":"8,00"}');
  });
});

describe("«Følger med» i dagskortet — maskin som timer, vare som mengde", () => {
  it("maskin «8,00 t», vare «5,0 m3»", () => {
    const deler = [
      { projectId: "p1", fraTid: "07:00", tilTid: "11:00", timer: 4 },
      { projectId: "p1", fraTid: "11:00", tilTid: "15:00", timer: 4 },
    ];
    const data: FolgerMedData = {
      projectId: "p1",
      maskiner: [{ id: "m1", navn: "Gravemaskin", timer: 8 }],
      varer: [{ id: "v1", navn: "Pukk", enhet: "m3", antall: 5 }],
      tillegg: [],
      utlegg: [],
      reiser: [],
    };
    const { fordeling, feil } = beregnFolgerMed(deler, data, {});
    const { container } = render(<FolgerMedSeksjon deler={deler} data={data} fordeling={fordeling} feil={feil} onEndre={() => {}} valg={{}} />);
    const tekst = container.textContent ?? "";
    expect(tekst).toContain("timer.splitt.folgerMed.maskin: Gravemaskin · 8,00 t");
    expect(tekst).toContain("timer.splitt.folgerMed.vare: Pukk · 5,0 m3");
  });
});

describe("timerapporten — Detaljer følger regelen, beløp som før", () => {
  const maskin = {
    id: "m1", navn: "Volvo EC140", timer: 2.3, mengde: 12, enhet: "m3", radstatus: "attestert", utleieEnhet: null,
    dato: "2026-11-16", ansatt: "Ola", ansattnr: null, prosjekt: "Skole",
  };
  const tillegg = {
    id: "g1", dato: "2026-11-16", ansatt: "Ola", ansattnr: null, prosjekt: "Skole", tillegg: "Kost", antall: 2,
    kommentar: null, radstatus: "attestert",
  };

  it("Poster (del (b)): maskintimer «2,30», tillegget «2,0»; totalsummen «2,30» og «2,0»", () => {
    const { container } = render(
      <TimerRapportDetaljer
        detalj={{ timerader: [], maskinUtenTimerad: [maskin], maskinIkkeEksporterbar: [], tillegg: [tillegg], utlegg: [] } as never}
        isLoading={false}
        valgteRadTyper={["maskin", "tillegg"]}
        mottaker="intern"
        gruppering="ingen"
        valgteKolonner={["dato", "betegnelse", "maskintimer", "mengde", "antall"]}
      />,
    );
    const linje = (sel: string) => Array.from(container.querySelector(sel)!.children).map((e) => e.textContent);
    // Poster: dato, «Aktivitet / maskin», så tallblokken (Maskintimer, tillegget «Kost»). Mengde har ingen
    // kolonne i Poster (åpent punkt hos Kenneth).
    expect(linje('[data-linje="post0"]').slice(2)).toEqual(["2,30", ""]);
    expect(linje('[data-linje="post1"]').slice(2)).toEqual(["", "2,0"]);
    // Runde 59: sum-etiketten er ett felt over dato og aktivitet, så summene står fra celle 1.
    expect(linje('[data-index="2"]:not([data-linje])').slice(1)).toEqual(["2,30", "2,0"]);
  });

  it("firmarapporten bruker formaterTimer fra tallformat — ingen egen formatter, ingen toFixed", () => {
    const side = readFileSync(resolve(__dirname, "../app/dashbord/firma/timer/rapport/page.tsx"), "utf8");
    expect(side).toMatch(/import \{ formaterTimer \} from "@\/lib\/tallformat";/);
    expect(side).not.toMatch(/function formaterTimer/);
    expect(side).not.toMatch(/toFixed\(/);
  });
});

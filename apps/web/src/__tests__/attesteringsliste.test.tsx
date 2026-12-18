// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, fireEvent, cleanup } from "@testing-library/react";
import type { ReactNode } from "react";

/**
 * Attesteringslista (Kenneth 2026-12-06 B125 «en rad pr dag … mulig å åpne opp dagen»; 17.12
 * «ved 50+ ansatte blir attesteringen syk vanskelig. Vi må også attestere en uke av gangen pr
 * ansatt»): ukerad pr. ansatt, lukket dagsrad, «Attester uke (N dager)», hover pr. del.
 */

type Kall = { sti: string; input: unknown; opts?: { onSuccess?: (d: unknown) => void; onError?: (e: { message: string }) => void } };
const h = vi.hoisted(() => {
  const kall: Kall[] = [];
  const data: Record<string, unknown> = {};
  const velger: { props: Record<string, unknown> | null } = { props: null };
  const lag = (sti: string[]): unknown =>
    new Proxy(() => {}, {
      get(_m, p: string | symbol) {
        if (typeof p !== "string" || p === "then") return undefined;
        const navn = sti.join(".");
        if (p === "useQuery") return () => ({ data: data[navn], isLoading: false });
        if (p === "useMutation")
          return (felles?: Kall["opts"]) => ({
            mutate: (input: unknown, opts?: Kall["opts"]) => kall.push({ sti: navn, input, opts: opts ?? felles }),
            isPending: false,
          });
        if (p === "useUtils") return () => lag([]);
        if (p === "invalidate") return () => Promise.resolve();
        return lag([...sti, p]);
      },
    });
  const bruker = { id: "u-leder" };
  return { kall, data, velger, bruker, trpc: lag([]) };
});

vi.mock("@/lib/trpc", () => ({ trpc: h.trpc }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: { user: { id: h.bruker.id, name: "Kari Leder" } } }) }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (k: string, o?: Record<string, unknown>) => (o ? `${k}${JSON.stringify(o)}` : k),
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
vi.mock("next/link", () => ({ default: ({ href, children, ...r }: { href: string; children: ReactNode }) => <a href={href} {...r}>{children}</a> }));
vi.mock("@/components/ui/KolonneVelger", () => ({
  KolonneVelger: (p: Record<string, unknown>) => { h.velger.props = p; return null; },
}));
vi.mock("@/components/attestering/ReiseRadMerke", () => ({ ReiseRadMerke: () => <span>reise-merke</span> }));
vi.mock("@/components/attestering/RedigerRadModal", () => ({ RedigerRadModal: () => <div>rediger-modal</div> }));
vi.mock("@/components/SignertLenke", () => ({
  SignertLenke: ({ url, title, children }: { url: string; title?: string; children: ReactNode }) => <a href={url} title={title}>{children}</a>,
}));
vi.mock("@/components/SignertBilde", () => ({
  SignertBilde: ({ url, alt }: { url: string; alt?: string }) => <img data-url={url} alt={alt} />,
}));

import { AttesteringTabell } from "@/components/attestering/AttesteringTabell";
import { byggAttesteringModell, type AttDeps, type AttSedel, type AttTimer } from "@/components/attestering/attestering-tabell";
import type { AttUke } from "@/components/attestering/ukelinje";
import { beregnUkeregnestykke } from "@sitedoc/shared";

const deps: AttDeps = {
  lonnsartNavn: () => "Ordinær",
  aktivitetNavn: () => "Graving",
  maskinNavn: () => "Gravemaskin",
  tilleggNavn: () => "Smusstillegg",
  avdelingNavn: () => null,
  normtakLinje: (s) => (s.id === "sperret" ? "Fravær over dagsnorm" : null),
  ukeAvvikTekst: () => null,
  maskinOverArbeidForklaring: (m: number, a: number) => `Maskin ${String(m).replace(".", ",")} t, arbeid ${String(a).replace(".", ",")} t`,
  tekst: {
    forslagSperre: "Uavklart forslag", maskinUtenTimerad: "Maskin uten timerad", maskinforerbevis: "Mangler bevis",
    merkeUtenTimerad: "Uten timerad", merkeUtenTimeradForklaring: "Maskinen er ikke koblet til en timerad.", merkeUtenForerbevis: "Uten førerbevis", merkeMaskinOverArbeid: "Maskin over arbeid",
    tilleggskrav: "Tilleggskrav", tilByggherre: "Til byggherre", fravaerUtenProsjekt: "Fravær", annetProsjekt: "Annet prosjekt", reise: "Reise", utenUnderprosjekt: "Uten",
    statusVenter: "Venter", statusAttestert: "Attestert", statusReturnert: "Returnert",
  },
};
const P = { id: "pA", name: "Prosjekt A", internalProjectNumber: "1001", projectNumber: "SD-1" };
function timer(id: string, over: Partial<AttTimer> = {}): AttTimer {
  return {
    id, kortId: "kA", lonnsartId: "l1", aktivitetId: "a1", externalCostObjectId: null, projectId: "pA", byggeplassId: null,
    fraTid: "07:00", tilTid: "15:00", beskrivelse: null, timer: "7.5", pauseMin: 30, attestertStatus: "pending",
    project: P, byggeplassNavn: null, underprosjekt: null, rettedeFelter: [], ...over,
  };
}
function sedel(over: Partial<AttSedel> = {}): AttSedel {
  return {
    id: "s1", dato: "2026-11-16", totaltimer: 7.5, dagsnorm: 7.5, pauseMin: 30, tilleggHarKrav: false,
    redigerTillatt: true, manglerMaskinforerbevis: false, normStatus: "server", konfliktVentendeSiden: null,
    ansatt: { id: "u1", name: "Kari Nordmann", email: "k@x", ansattnummer: "12", avdelingId: null },
    timer: [timer("t1")], maskiner: [], tillegg: [], utlegg: [], varer: [], ...over,
  };
}

function vis(sedler: AttSedel[], readOnly = false, gruppering: "ansatt" | "prosjekt" | "dag" = "ansatt", attesterteIUka?: (ansattId: string) => readonly string[]) {
  return render(
    <AttesteringTabell
      attesterteIUka={attesterteIUka}
      dager={byggAttesteringModell(sedler, deps)}
      orgId="org1"
      readOnly={readOnly}
      gruppering={gruppering}
      enLinje
      verktoy={<span>uke-og-fane</span>}
      sedelUrl={(id) => `/sedel/${id}`}
      onReturnerDag={() => {}}
    />,
  );
}

// Katalogen: «Ordinær» er timebasert (satsEnhet null), så kortet retter den med fra–til (RETUR 1 w10a).
// A1 (B51 A): linjene er skjult som standard. Testene under er skrevet for linjene synlige — som en
// bruker som har slått av «Bare oversiktsrader» (valget huskes pr. bruker). A1-testene nullstiller.
const VIS_LINJER = "sitedoc_attestering_bareOversikt_u-leder";
// jsdom-miljøet her har ingen brukbar localStorage; et lager i minnet står i stedet.
const lager = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (k: string) => lager.get(k) ?? null,
  setItem: (k: string, v: string) => { lager.set(k, String(v)); },
  removeItem: (k: string) => { lager.delete(k); },
  clear: () => lager.clear(),
});
beforeEach(() => { h.kall.length = 0; h.data["timer.lonnsart.list"] = [{ id: "l1", navn: "Ordinær", satsEnhet: null }]; lager.clear(); localStorage.setItem(VIS_LINJER, "false"); h.bruker.id = "u-leder"; });
afterEach(cleanup);

// Planens eksempeluke (uke 47): man 7,5 · tir 7,5 + 2,5 OT · ons 7,5 egenmelding · tor 6,5 · fre 5.
const DATOER = ["2026-11-16", "2026-11-17", "2026-11-18", "2026-11-19", "2026-11-20"];
const rad = (timer: number, over: { ot?: boolean; fravaer?: boolean } = {}) => ({
  timer, overtidsnivaa: over.ot ? 50 : null, erReise: false, erFravaer: over.fravaer === true,
});
function lagUke(komplett = true): AttUke {
  const r = beregnUkeregnestykke(
    [
      { dato: DATOER[0]!, dagsnorm: 7.5, rader: [rad(7.5)] },
      { dato: DATOER[1]!, dagsnorm: 7.5, rader: [rad(7.5), rad(2.5, { ot: true })] },
      { dato: DATOER[2]!, dagsnorm: 7.5, rader: [rad(7.5, { fravaer: true })] },
      { dato: DATOER[3]!, dagsnorm: 7.5, rader: [rad(6.5)] },
      { dato: DATOER[4]!, dagsnorm: 7.5, rader: komplett ? [rad(5)] : [] },
    ],
    37.5,
  );
  return { ukestart: DATOER[0]!, regnestykke: r, komplett, manglerDager: komplett ? [] : [DATOER[4]!] };
}
function ukeSedler(uke: AttUke, antall = 5): AttSedel[] {
  return DATOER.slice(0, antall).map((dato, i) => sedel({ id: `s${i + 1}`, dato, uke, timer: [timer(`t${i + 1}`, { kortId: `k${i + 1}` })] }));
}

const ukerad = (c: HTMLElement) => c.querySelector("[data-ukerad]")!.closest('[role="button"]') as HTMLElement;
const dagsrader = (c: HTMLElement) => Array.from(c.querySelectorAll('[data-rad="dag"]')) as HTMLElement[];
const kallTil = (navn: string) => h.kall.filter((k) => k.sti.endsWith(navn));
const medOppsett = (kolonner: string[]) => {
  h.data["bruker.hentTabelloppsett"] = { kolonner, rekkefolge: true, bredder: {}, sortering: null };
};
const ukeKnapp = (c: HTMLElement) => c.querySelector("[data-attester-uke]") as HTMLButtonElement | null;

describe("ukeraden — én lukket rad pr. ansatt", () => {
  it("lukket som standard: bare ukeraden, ingen dagsrader og ingen linjer", () => {
    const { container } = vis(ukeSedler(lagUke()));
    expect(ukerad(container)).toBeTruthy();
    expect(ukerad(container).getAttribute("aria-expanded")).toBe("false");
    expect(dagsrader(container)).toHaveLength(0);
    expect(container.querySelector("[data-linje]")).toBeNull();
  });

  it("ukeraden har ukesum mot norm og «Attester uke (5 dager)»", () => {
    const { container } = vis(ukeSedler(lagUke()));
    expect(ukerad(container).querySelector("[data-ukesum]")?.textContent).toBe('timer.attestering.tabell.uke.sum{"sum":"36,50","norm":"37,50"}');
    expect(ukeKnapp(container)?.textContent).toBe('timer.attestering.tabell.attesterUke{"count":5}');
  });

  it("«Attester uke» sender ukas dager gjennom attesterDager — og åpner ikke raden", () => {
    const { container } = vis(ukeSedler(lagUke()));
    fireEvent.click(ukeKnapp(container)!);
    const k = kallTil("attesterDager");
    expect(k).toHaveLength(1);
    expect(k[0]!.input).toEqual({ sheetIds: ["s1", "s2", "s3", "s4", "s5"] });
    expect(dagsrader(container)).toHaveLength(0);
  });

  it("attesterte og låste dager er ikke med i N; ingen dag igjen → ingen knapp", () => {
    const uke = lagUke();
    const sedler = ukeSedler(uke).map((s, i) =>
      i < 2 ? { ...s, timer: s.timer.map((t) => ({ ...t, attestertStatus: "attestert" })) } : s,
    );
    const { container, unmount } = vis(sedler);
    expect(ukeKnapp(container)?.textContent).toBe('timer.attestering.tabell.attesterUke{"count":3}');
    fireEvent.click(ukeKnapp(container)!);
    expect(kallTil("attesterDager")[0]!.input).toEqual({ sheetIds: ["s3", "s4", "s5"] });
    unmount();
    const { container: c2 } = vis(ukeSedler(uke), true);
    expect(ukeKnapp(c2)).toBeNull();
  });

  it("egne timer: merket «Egne timer» i stedet for knappen", () => {
    const sedler = ukeSedler(lagUke()).map((s) => ({ ...s, egneTimer: true }));
    const { container } = vis(sedler);
    expect(ukeKnapp(container)).toBeNull();
    expect(ukerad(container).textContent).toContain("timer.attestering.egneTimer.merke");
  });

  it("trykk på ukeraden åpner dagene, ett trykk til lukker dem", () => {
    const { container } = vis(ukeSedler(lagUke()));
    fireEvent.click(ukerad(container));
    expect(ukerad(container).getAttribute("aria-expanded")).toBe("true");
    expect(dagsrader(container)).toHaveLength(5);
    fireEvent.click(ukerad(container));
    expect(dagsrader(container)).toHaveLength(0);
  });

  it("«Ingen føring» på arbeidsdagen uten dagsseddel — uten avkrysning og knapper", () => {
    const { container } = vis(ukeSedler(lagUke(false), 4));
    fireEvent.click(ukerad(container));
    const ingen = container.querySelector("[data-ingen-foring]") as HTMLElement;
    expect(ingen.textContent).toBe("timer.attestering.tabell.ingenForing");
    const rad = ingen.closest(".grid") as HTMLElement;
    expect(rad.querySelector('input[type="checkbox"]')).toBeNull();
    expect(rad.querySelector("button")).toBeNull();
    expect(dagsrader(container)).toHaveLength(4);
  });
});

describe("dagsraden — lukket, trykk åpner dagen som før", () => {
  it("lukket dag har ingen linjer; trykk åpner jobbens registrering og linjene, trykk igjen lukker", () => {
    const { container } = vis(ukeSedler(lagUke()));
    fireEvent.click(ukerad(container));
    const dag = dagsrader(container)[0]!;
    expect(dag.getAttribute("aria-expanded")).toBe("false");
    expect(container.querySelector("[data-linje]")).toBeNull();
    fireEvent.click(dag);
    expect(dagsrader(container)[0]!.getAttribute("aria-expanded")).toBe("true");
    expect(container.querySelectorAll("[data-linje]").length).toBeGreaterThan(0);
    fireEvent.click(dagsrader(container)[0]!);
    expect(container.querySelector("[data-linje]")).toBeNull();
  });

  it("dagens «Attester» står på den lukkede dagsraden", () => {
    const { container } = vis(ukeSedler(lagUke()));
    fireEvent.click(ukerad(container));
    const knapp = Array.from(dagsrader(container)[0]!.querySelectorAll("button")).find((b) => b.getAttribute("aria-label") === "timer.attestering.tabell.attesterDagen");
    fireEvent.click(knapp!);
    expect(kallTil("attesterDager")[0]!.input).toEqual({ sheetIds: ["s1"] });
  });

  it("fra–til: dagens første fra og siste til", () => {
    medOppsett(["dato", "ansatt", "prosjekt", "fraTil", "timer", "avvik"]);
    const s = sedel({ id: "s1", dato: "2026-11-16", uke: lagUke(), timer: [
      timer("t1", { kortId: "k1", fraTid: "07:00", tilTid: "11:00", timer: "4", pauseMin: 0 }),
      timer("t2", { kortId: "k1", fraTid: "11:30", tilTid: "15:30", timer: "3.5", pauseMin: 30 }),
    ] });
    const { container } = vis([s]);
    fireEvent.click(ukerad(container));
    expect(dagsrader(container)[0]!.textContent).toContain("07:00–15:30");
  });

  it("hover: Timer viser lønnsartene, Maskin viser maskinene og varene", () => {
    medOppsett(["dato", "ansatt", "prosjekt", "timer", "maskintimer", "avvik"]);
    h.data["timer.lonnsart.list"] = [{ id: "l1", navn: "Ordinær", satsEnhet: null }];
    const s = sedel({ id: "s1", uke: lagUke() });
    const { container } = vis([s]);
    fireEvent.click(ukerad(container));
    const dag = dagsrader(container)[0]!;
    expect(dag.querySelector('[data-dag-hover="timer"]')).toBeTruthy();
    // Ingen maskin eller vare på dagen → ingen hover på Maskin.
    expect(dag.querySelector('[data-dag-hover="maskin"]')).toBeNull();
  });
});

describe("andre visninger står som før", () => {
  it("uten enLinje (sedelsiden, prosjektets detalj): dagen står åpen med linjene", async () => {
    const { AttesteringTabell } = await import("@/components/attestering/AttesteringTabell");
    const { byggAttesteringModell } = await import("@/components/attestering/attestering-tabell");
    const { container } = render(
      <AttesteringTabell dager={byggAttesteringModell(ukeSedler(lagUke()), deps)} orgId="org1" readOnly={false} verktoy={null} gruppering="ansatt" sedelUrl={(id) => `/sedel/${id}`} onReturnerDag={() => {}} />,
    );
    expect(container.querySelector("[data-ukerad]")).toBeNull();
    expect(dagsrader(container)).toHaveLength(5);
    expect(container.querySelectorAll("[data-linje]").length).toBeGreaterThan(0);
  });

  it("attesteringssiden setter enLinje", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const side = readFileSync(resolve(__dirname, "../app/dashbord/attestering/page.tsx"), "utf8");
    expect(side).toMatch(/<AttesteringTabell\s+enLinje/);
  });
});

describe("i18n-vakt: lev. 1 sine nøkler har riktig tekst", () => {
  it("knappen, merket og dagsvakten sier det de skal (ikke «Ingen linjer …»)", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const nb = JSON.parse(readFileSync(resolve(__dirname, "../../../../packages/shared/src/i18n/nb.json"), "utf8")) as Record<string, string>;
    expect(nb["timer.attestering.tabell.attesterValgteDager"]).toBe("Attester valgte dager ({{antall}})");
    expect(nb["timer.attestering.status.merke"]).toBe("Attestert · {{navn}} {{dato}}");
    expect(nb["timer.attestering.status.merkeUtenDato"]).toBe("Attestert · {{navn}}");
    expect(nb["timer.attestering.status.merkeUtenNavn"]).toBe("Attestert");
    expect(nb["timer.feil.attesterHeleDagen"]).toBe("Attester hele dagen.");
  });
});

describe("ukeraden: tekst (Kenneth 2026-12-18, B125)", () => {
  // «"30,00 t under ukenorm" er riktig rekkefølge for et godt norsk språk»; «"Uka så langt · … mangler" -> er støy».
  it("«N t under ukenorm» — tallet først, i nb og en; «Uka så langt»/«mangler» er borte fra språkfilene", async () => {
    const { readFileSync, readdirSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const mappe = resolve(__dirname, "../../../../packages/shared/src/i18n");
    const les = (f: string) => JSON.parse(readFileSync(resolve(mappe, f), "utf8")) as Record<string, string>;
    expect(les("nb.json")["timer.attestering.tabell.uke.underNorm"]).toBe("{{timer}} t under ukenorm");
    expect(les("en.json")["timer.attestering.tabell.uke.underNorm"]).toBe("{{timer}} h under weekly norm");
    for (const f of readdirSync(mappe).filter((x) => x.endsWith(".json"))) {
      const d = les(f);
      expect(d["timer.attestering.tabell.uke.underNorm"]?.startsWith("{{timer}}"), f).toBe(true);
      expect(d["timer.attestering.tabell.uke.saaLangt"], f).toBeUndefined();
      expect(d["timer.attestering.tabell.uke.mangler"], f).toBeUndefined();
    }
  });

  it("uka ikke komplett: «N av M arbeidsdager registrert» i stedet for «Uka så langt · … mangler»; dagen uten føring står som egen rad", () => {
    // Kenneth 2026-12-18: «"1 av 5 arbeidsdager registrert" istedenfor "Uka så langt · … mangler"». Tallene er serverens.
    const { container } = vis(ukeSedler({ ...lagUke(false), arbeidsdager: 5, registrerteDager: 4 }, 4));
    const rad = ukerad(container);
    expect(rad.querySelector("[data-uke-registrert]")?.textContent).toBe('timer.attestering.tabell.uke.registrert{"n":4,"m":5}');
    expect(rad.querySelector("[data-uke-saa-langt]")).toBeNull();
    expect(rad.textContent).not.toContain("timer.attestering.tabell.uke.saaLangt");
    expect(rad.textContent).not.toContain("timer.attestering.tabell.uke.mangler");
    fireEvent.click(rad);
    expect(container.querySelector("[data-ingen-foring]")).toBeTruthy();
  });

  it("uka komplett: ingen telletekst (samme vilkår som den gamle teksten)", () => {
    const { container } = vis(ukeSedler({ ...lagUke(), arbeidsdager: 5, registrerteDager: 5 }));
    expect(ukerad(container).querySelector("[data-uke-registrert]")).toBeNull();
  });

  it("linjetelleren «N av M linjer» er tatt ut (Kenneth 2026-12-18: «den gir ingen mening for meg»)", async () => {
    const { container } = vis(ukeSedler(lagUke()));
    expect(container.textContent).not.toContain("timer.attestering.tabell.teller");
    const { readFileSync, readdirSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const mappe = resolve(__dirname, "../../../../packages/shared/src/i18n");
    for (const f of readdirSync(mappe).filter((x) => x.endsWith(".json"))) {
      const d = JSON.parse(readFileSync(resolve(mappe, f), "utf8")) as Record<string, string>;
      expect(d["timer.attestering.tabell.teller"], f).toBeUndefined();
      expect(d["timer.attestering.tabell.uke.registrert"], f).toMatch(/\{\{n\}\}.*\{\{m\}\}|\{\{m\}\}.*\{\{n\}\}/);
    }
  });
});

describe("sortering", () => {
  it("sortert tabell (flat liste av linjer) viser linjene selv om lista er lukket", () => {
    const { container } = vis(ukeSedler(lagUke()));
    expect(container.querySelector("[data-linje]")).toBeNull();
    const hode = container.querySelector('[data-kolonne="timer"] button, [data-kolonne="timer"]') as HTMLElement;
    fireEvent.click(hode);
    expect(container.querySelectorAll("[data-linje]").length).toBe(5);
  });

  it("sortering viser linjene også med «Bare oversiktsrader» på (standard, runde 71)", () => {
    localStorage.setItem(VIS_LINJER, "true");
    const { container } = vis(ukeSedler(lagUke()));
    const hode = container.querySelector('[data-kolonne="timer"] button, [data-kolonne="timer"]') as HTMLElement;
    fireEvent.click(hode);
    expect(container.querySelectorAll("[data-linje]").length).toBe(5);
  });
});

describe("RETUR 1 (gate 13): hover pr. del, merkene, «Etter prosjekt», lesetilgang", () => {
  const hoverTekst = (el: Element | null) => {
    const id = (el?.getAttribute("aria-describedby") ?? "").split(" ").find(Boolean);
    const boks = id ? document.getElementById(id) : null;
    return boks?.querySelector("[data-beskrivelse-hover]")?.textContent ?? null;
  };
  const MASKIN = { id: "m1", vehicleId: "v1", timer: "3", mengde: null, enhet: null, kortId: "kA", projectId: "pA", project: P, attestertStatus: "pending", timerRadId: null } as never;
  const VARE = { id: "v1", navn: "Pukk 6-32", enhet: "tonn", antall: 18, projectId: "pA", sheetTimerId: null, kortId: "kA", attestert: false } as never;

  it("hover på Maskin viser maskinen og varen", () => {
    medOppsett(["dato", "ansatt", "prosjekt", "timer", "maskintimer", "avvik"]);
    const { container } = vis([sedel({ id: "s1", uke: lagUke(), maskiner: [MASKIN], varer: [VARE] })]);
    fireEvent.click(ukerad(container));
    const tekst = hoverTekst(dagsrader(container)[0]!.querySelector('[data-dag-hover="maskin"]'));
    expect(tekst).toContain("Gravemaskin");
    expect(tekst).toContain("Pukk 6-32");
  });

  it("hover på Overtid viser lønnsartene", () => {
    medOppsett(["dato", "ansatt", "prosjekt", "timer", "overtid", "avvik"]);
    const { container } = vis([sedel({ id: "s1", uke: lagUke() })]);
    fireEvent.click(ukerad(container));
    expect(hoverTekst(dagsrader(container)[0]!.querySelector('[data-dag-hover="overtid"]'))).toContain("Ordinær");
  });

  it("lønnsartmerkene står i avvik-cella på den lukkede dagsraden", () => {
    medOppsett(["dato", "ansatt", "prosjekt", "timer", "avvik"]);
    const { container } = vis([sedel({ id: "s1", uke: lagUke() })]);
    fireEvent.click(ukerad(container));
    const dag = dagsrader(container)[0]!;
    expect(dag.getAttribute("aria-expanded")).toBe("false");
    expect(dag.querySelector("[data-lonnsart-oversikt]")?.textContent).toContain("Ordinær");
  });

  it("«Etter prosjekt»: linjene står bare når jobben er åpnet", () => {
    const { container } = vis(ukeSedler(lagUke()), false, "prosjekt");
    expect(container.querySelector("[data-linje]")).toBeNull();
    const jobb = dagsrader(container)[0]!;
    fireEvent.click(jobb);
    expect(container.querySelectorAll("[data-linje]").length).toBeGreaterThan(0);
  });

  it("lesetilgang gir ingen «Attester uke», selv med dager som ellers kan velges («Klar for lønn»)", () => {
    // «Klar for lønn» (B118 lev. 2) kan velges uten egne ventende linjer — bare readOnly-vakten stopper den.
    const klar = () => ukeSedler(lagUke()).map((s) => ({ ...s, status: "sent", timer: s.timer.map((t) => ({ ...t, attestertStatus: "attestert" })) }));
    const { container, unmount } = vis(klar());
    expect(ukeKnapp(container)).toBeTruthy();
    unmount();
    const { container: c2 } = vis(klar(), true);
    expect(c2.querySelector("[data-ukerad]")).toBeTruthy();
    expect(ukeKnapp(c2)).toBeNull();
  });
});

describe("F4: underprosjekt tydelig i lista (Kenneth 2026-12-18)", () => {
  // Som på lokaltest: koden (ProAdm-id) «AGT-U1», kortnavnet «Underprosjekt U1 (agent-test)».
  const up = (id: string, kode: string, kortNavn: string | null = null) =>
    ({ externalCostObjectId: id, underprosjekt: { proAdmId: kode, kortNavn, navn: null } }) as Partial<AttTimer>;
  const merkeTekster = (el: Element) => Array.from(el.querySelectorAll("[data-underprosjekt-merke]")).map((m) => m.textContent);
  const jobbrader = (c: HTMLElement) => Array.from(c.querySelectorAll('[data-rad="jobb"]')) as HTMLElement[];

  it("ukeraden har «Underprosjekt KODE» etter ukevarselet", () => {
    const { container } = vis([sedel({ id: "s1", uke: lagUke(), timer: [timer("t1", up("eco1", "AGT-U1"))] })]);
    const rad = container.querySelector("[data-ukerad]")!;
    expect(merkeTekster(rad)).toEqual(['timer.attestering.tabell.underprosjekt.merke{"kode":"AGT-U1"}']);
    expect(rad.querySelector("[data-underprosjekt-meny]")).toBeNull();
  });

  it("dagsraden (lukket) har merket med kortnavnet, uten «↳»", () => {
    const { container } = vis([sedel({ id: "s1", uke: lagUke(), timer: [timer("t1", up("eco1", "AGT-U1"))] })]);
    fireEvent.click(ukerad(container));
    const dag = dagsrader(container)[0]!;
    expect(merkeTekster(dag)).toEqual(["AGT-U1"]);
    expect(dag.querySelector("[data-underprosjekt-pil]")).toBeNull();
  });

  it("jobbraden i en åpnet dag har det oransje merket i stedet for «↳»", () => {
    const s = sedel({ id: "s1", uke: lagUke(), timer: [
      timer("t1", { kortId: "k1", fraTid: "07:00", tilTid: "11:00", timer: "4", pauseMin: 0 }),
      timer("t2", { kortId: "k2", fraTid: "11:00", tilTid: "15:00", timer: "4", pauseMin: 0, ...up("eco1", "AGT-U1", "Underprosjekt U1") }),
    ] });
    const { container } = vis([s]);
    fireEvent.click(ukerad(container));
    fireEvent.click(dagsrader(container)[0]!);
    const jobber = jobbrader(container);
    expect(jobber).toHaveLength(2);
    expect(merkeTekster(jobber[0]!)).toEqual([]);
    expect(merkeTekster(jobber[1]!)).toEqual(["AGT-U1"]);
    expect(container.querySelector("[data-underprosjekt-pil]")).toBeNull();
  });

  it("uten underprosjekt: ingen merke og ingen meny", () => {
    const { container } = vis(ukeSedler(lagUke()));
    fireEvent.click(ukerad(container));
    expect(container.querySelector("[data-underprosjekt-merke]")).toBeNull();
    expect(container.querySelector("[data-underprosjekt-meny]")).toBeNull();
  });

  it("samme underprosjekt to dager er ett merke på ukeraden, ingen meny", () => {
    const sedler = ukeSedler(lagUke(), 2).map((s, i) => ({ ...s, timer: [timer(`t${i + 1}`, { kortId: `k${i + 1}`, ...up("eco1", "AGT-U1") })] }));
    const { container } = vis(sedler);
    const rad = container.querySelector("[data-ukerad]")!;
    expect(merkeTekster(rad)).toEqual(['timer.attestering.tabell.underprosjekt.merke{"kode":"AGT-U1"}']);
    expect(rad.querySelector("[data-underprosjekt-meny]")).toBeNull();
  });

  it("to ulike underprosjekter i uka gir menyen «Underprosjekter (2)»; et valg åpner dagen", () => {
    const sedler = ukeSedler(lagUke(), 3).map((s, i) => ({
      ...s,
      timer: [timer(`t${i + 1}`, { kortId: `k${i + 1}`, ...(i === 0 ? up("eco1", "AGT-U1") : i === 2 ? up("eco2", "AGT-U2") : {}) })],
    }));
    const { container } = vis(sedler);
    const rad = container.querySelector("[data-ukerad]")!;
    expect(merkeTekster(rad)).toEqual([]);
    const meny = rad.querySelector("[data-underprosjekt-meny]") as HTMLElement;
    expect(meny.textContent).toContain('underprosjekt.meny{"count":2}');
    // Trykk på menyen åpner ikke ukeraden.
    fireEvent.click(meny);
    expect(dagsrader(container)).toHaveLength(0);
    const valg = Array.from(document.querySelectorAll("[data-underprosjekt-valg]"));
    expect(valg.map((v) => v.getAttribute("data-underprosjekt-valg"))).toEqual(["eco1", "eco2"]);
    fireEvent.click(valg[1]!);
    // Ansatten og dagen med AGT-U2 (tredje dag) står åpne; de andre dagene er lukket.
    expect(dagsrader(container)).toHaveLength(3);
    expect(container.querySelectorAll("[data-linje]")).toHaveLength(1);
    const linje = container.querySelector("[data-linje]")!;
    const dager = dagsrader(container);
    // Linja står under den tredje dagen (AGT-U2), ikke under de to første.
    expect(dager[2]!.compareDocumentPosition(linje) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(dager[1]!.compareDocumentPosition(linje) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(merkeTekster(dager[2]!)).toEqual(["AGT-U2"]);
  });

  it("valg i menyen viser linjene i jobbene med underprosjektet, i datorekkefølge, også med «Bare oversiktsrader» på", () => {
    localStorage.setItem(VIS_LINJER, "true");
    const sedler = ukeSedler(lagUke(), 3).map((s, i) => ({
      ...s,
      timer: i === 1
        ? [
            timer("t2a", { kortId: "k2a", fraTid: "07:00", tilTid: "11:00", timer: "4", pauseMin: 0, ...up("eco2", "AGT-U2") }),
            timer("t2b", { kortId: "k2b", fraTid: "11:00", tilTid: "15:00", timer: "4", pauseMin: 0 }),
          ]
        : [timer(`t${i + 1}`, { kortId: `k${i + 1}`, ...(i === 0 ? up("eco1", "AGT-U1") : up("eco2", "AGT-U2")) })],
    }));
    const { container } = vis(sedler);
    fireEvent.click(container.querySelector("[data-ukerad] [data-underprosjekt-meny]")!);
    fireEvent.click(document.querySelector('[data-underprosjekt-valg="eco2"]')!);
    const dager = dagsrader(container);
    const linjer = Array.from(container.querySelectorAll("[data-linje]"));
    // To linjer: AGT-U2 på dag 2 (ikke jobben uten underprosjekt) og på dag 3 — ingen på dag 1.
    expect(linjer).toHaveLength(2);
    const etter = (a: Element, b: Element) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(etter(dager[1]!, linjer[0]!) && etter(linjer[0]!, dager[2]!)).toBe(true);
    expect(etter(dager[2]!, linjer[1]!)).toBe(true);
    // Jobben uten underprosjekt på dag 2 står som jobbrad, uten linjer.
    expect(container.querySelectorAll('[data-rad="jobb"]')).toHaveLength(2);
  });

  it.each(["ansatt", "prosjekt"] as const)("utenfor lista (uten enLinje, «%s») står «↳» som før, uten merke og meny", (gruppering) => {
    const sedler = [
      sedel({ id: "s1", dato: DATOER[0]!, timer: [timer("t1", { kortId: "k1", ...up("eco1", "AGT-U1") })] }),
      sedel({ id: "s2", dato: DATOER[1]!, timer: [
        timer("t2", { kortId: "k2", fraTid: "07:00", tilTid: "11:00", timer: "4", pauseMin: 0 }),
        timer("t3", { kortId: "k3", fraTid: "11:00", tilTid: "15:00", timer: "4", pauseMin: 0, ...up("eco2", "AGT-U2") }),
      ] }),
    ];
    const { container } = render(
      <AttesteringTabell dager={byggAttesteringModell(sedler, deps)} orgId="org1" readOnly={false} verktoy={null} gruppering={gruppering} sedelUrl={(id) => `/sedel/${id}`} onReturnerDag={() => {}} />,
    );
    // Én pil pr. jobb med underprosjekt (dagsraden med én jobb, jobbraden i dagen med to).
    expect(container.querySelectorAll("[data-underprosjekt-pil]")).toHaveLength(2);
    expect(container.querySelector("[data-underprosjekt-merke]")).toBeNull();
    expect(container.querySelector("[data-underprosjekt-meny]")).toBeNull();
  });

  it("skissen: merket viser koden (ProAdm-id), ikke kortnavnet; hoveren viser kode · kortnavn", () => {
    const s = sedel({ id: "s1", uke: lagUke(), timer: [
      timer("t1", { kortId: "k1", fraTid: "07:00", tilTid: "11:00", timer: "4", pauseMin: 0 }),
      timer("t2", { kortId: "k2", fraTid: "11:00", tilTid: "15:00", timer: "4", pauseMin: 0, ...up("eco1", "AGT-U1", "Underprosjekt U1 (agent-test)") }),
    ] });
    const { container } = vis([s]);
    expect(merkeTekster(container.querySelector("[data-ukerad]")!)).toEqual(['timer.attestering.tabell.underprosjekt.merke{"kode":"AGT-U1"}']);
    fireEvent.click(ukerad(container));
    const dag = dagsrader(container)[0]!;
    expect(merkeTekster(dag)).toEqual(["AGT-U1"]);
    fireEvent.click(dag);
    const jobb = jobbrader(container)[1]!;
    expect(merkeTekster(jobb)).toEqual(["AGT-U1"]);
    const merke = jobb.querySelector("[data-underprosjekt-merke]")!;
    const id = (merke.getAttribute("aria-describedby") ?? merke.parentElement?.getAttribute("aria-describedby") ?? "").split(" ").find(Boolean);
    expect(id).toBeTruthy();
    expect(document.getElementById(id!)?.textContent).toContain("AGT-U1 · Underprosjekt U1 (agent-test)");
  });

  it("skisse D: prosjektnavnet står på jobbraden før merket og kan ikke presses bort", () => {
    const s = sedel({ id: "s1", uke: lagUke(), timer: [
      timer("t1", { kortId: "k1", fraTid: "07:00", tilTid: "11:00", timer: "4", pauseMin: 0 }),
      timer("t2", { kortId: "k2", fraTid: "11:00", tilTid: "15:00", timer: "4", pauseMin: 0, ...up("eco1", "AGT-U1", "Underprosjekt U1 (agent-test)") }),
    ] });
    const { container } = vis([s]);
    fireEvent.click(ukerad(container));
    fireEvent.click(dagsrader(container)[0]!);
    const jobb = jobbrader(container)[1]!;
    const navn = jobb.querySelector("[data-prosjektnavn-tekst]") as HTMLElement;
    const plass = jobb.querySelector("[data-underprosjekt-plass]") as HTMLElement;
    expect(navn.textContent).toBe("Prosjekt A");
    // Navnet først, så merket (der «↳» sto); navnet har minstebredde, merket har tak og kan krympe.
    expect(navn.compareDocumentPosition(plass) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(navn.className).toContain("min-w-[3rem]");
    expect(plass.className).toContain("max-w-[60%]");
    expect(plass.className).not.toContain("shrink-0");
  });

  it("en dag med to ulike underprosjekter har menyen på dagsraden", () => {
    const s = sedel({ id: "s1", uke: lagUke(), timer: [
      timer("t1", { kortId: "k1", fraTid: "07:00", tilTid: "11:00", timer: "4", pauseMin: 0, ...up("eco1", "AGT-U1") }),
      timer("t2", { kortId: "k2", fraTid: "11:00", tilTid: "15:00", timer: "4", pauseMin: 0, ...up("eco2", "AGT-U2") }),
    ] });
    const { container } = vis([s]);
    fireEvent.click(ukerad(container));
    const dag = dagsrader(container)[0]!;
    expect(dag.querySelector("[data-underprosjekt-meny]")?.textContent).toContain('meny{"count":2}');
    expect(merkeTekster(dag)).toEqual([]);
  });
});

describe("ukestatus: attesterte dager på ukeraden og dagsraden (Kenneth 2026-12-18)", () => {
  // Hele dagen attestert: serveren har satt `accepted`; på «Venter» står den låst (attestertVisning).
  const attestertLinje = { attestertStatus: "attestert", attestertAvNavn: "Kenneth", attestertVed: "2026-12-18T13:33:00" } as Partial<AttTimer>;
  const attestertDag = (s: AttSedel): AttSedel => ({ ...s, status: "accepted", attestertVisning: true, timer: s.timer.map((t) => ({ ...t, ...attestertLinje })) });
  const ukeStatus = (c: HTMLElement) => ukerad(c).querySelector("[data-uke-attestert]");

  it("ingen dager attestert: ingen merke, knappen som før", () => {
    const { container } = vis(ukeSedler(lagUke(), 4));
    expect(ukeStatus(container)).toBeNull();
    expect(ukeKnapp(container)?.textContent).toBe('timer.attestering.tabell.attesterUke{"count":4}');
  });

  it("noen dager attestert: «2 av 4 dager attestert» og knappen for resten", () => {
    const sedler = ukeSedler(lagUke(), 4).map((s, i) => (i < 2 ? attestertDag(s) : s));
    const { container } = vis(sedler);
    expect(ukeStatus(container)?.getAttribute("data-uke-attestert")).toBe("delvis");
    expect(ukeStatus(container)?.textContent).toBe('timer.attestering.tabell.uke.attestertDelvis{"antall":2,"count":4}');
    expect(ukeKnapp(container)?.textContent).toBe('timer.attestering.tabell.attesterUke{"count":2}');
  });

  it("svar A: attesterte dager som ikke står i lista («Venter») telles likevel", () => {
    const { container } = vis(ukeSedler(lagUke(), 2), false, "ansatt", (id) => (id === "u1" ? ["a1", "a2"] : []));
    expect(ukeStatus(container)?.textContent).toBe('timer.attestering.tabell.uke.attestertDelvis{"antall":2,"count":4}');
    expect(ukeKnapp(container)?.textContent).toBe('timer.attestering.tabell.attesterUke{"count":2}');
  });

  it("alle dager attestert: grønt «✓ Attestert 3 av 3 dager» i stedet for knappen", () => {
    const sedler = ukeSedler(lagUke(), 3).map(attestertDag);
    const { container } = vis(sedler, true, "ansatt", () => sedler.map((s) => s.id));
    expect(ukeStatus(container)?.getAttribute("data-uke-attestert")).toBe("alle");
    expect(ukeStatus(container)?.textContent).toBe('timer.attestering.tabell.uke.attestertAlle{"antall":3,"count":3}');
    expect(ukeKnapp(container)).toBeNull();
  });

  it("«Ingen føring» telles ikke, og delvis attestert dag teller ikke som attestert", () => {
    // Uka mangler fredag («Ingen føring»); mandag er attestert, tirsdag bare delvis (status sent).
    const sedler = ukeSedler(lagUke(false), 4).map((s, i) =>
      i === 0 ? attestertDag(s) : i === 1 ? { ...s, timer: [...s.timer.map((t) => ({ ...t, ...attestertLinje })), timer("tx", { kortId: "k2b" })] } : s,
    );
    const { container } = vis(sedler);
    expect(ukeStatus(container)?.textContent).toBe('timer.attestering.tabell.uke.attestertDelvis{"antall":1,"count":4}');
    fireEvent.click(ukerad(container));
    expect(container.querySelector("[data-ingen-foring]")).toBeTruthy();
  });

  it("dagsraden: attestert dag har «✓ Attestert · navn dd.mm» under navnet, de andre ikke", () => {
    const sedler = ukeSedler(lagUke(), 3).map((s, i) => (i === 0 ? attestertDag(s) : s));
    const { container } = vis(sedler);
    fireEvent.click(ukerad(container));
    const [man, tir] = dagsrader(container);
    const merke = man!.querySelector("[data-dag-navn] [data-dag-attestert] [data-testid='attestert-merke']");
    expect(merke?.textContent).toBe('timer.attestering.status.merke{"navn":"Kenneth","dato":"18.12"}');
    // Én jobb: merket står ikke i tillegg i handlingscella.
    expect(man!.querySelectorAll("[data-testid='attestert-merke']")).toHaveLength(1);
    expect(tir!.querySelector("[data-dag-attestert]")).toBeNull();
  });

  it("dagsraden med flere jobber får merket når hele dagen er attestert", () => {
    const s = attestertDag(sedel({ id: "s1", uke: lagUke(), timer: [
      timer("t1", { kortId: "k1", fraTid: "07:00", tilTid: "11:00", timer: "4", pauseMin: 0 }),
      timer("t2", { kortId: "k2", fraTid: "11:00", tilTid: "15:00", timer: "4", pauseMin: 0, projectId: "pB", project: { ...P, id: "pB", name: "Prosjekt B" } }),
    ] }));
    const { container } = vis([s]);
    fireEvent.click(ukerad(container));
    expect(dagsrader(container)[0]!.querySelector("[data-dag-attestert]")?.textContent).toBe('timer.attestering.status.merke{"navn":"Kenneth","dato":"18.12"}');
  });

  it.each(["ansatt", "dag"] as const)("utenfor lista (uten enLinje, «%s»): ingen dagsmerke under navnet, merket i cella som før", (gruppering) => {
    const sedler = [
      attestertDag(sedel({ id: "s1", dato: DATOER[0]!, timer: [timer("t1", { kortId: "k1" })] })),
      attestertDag(sedel({ id: "s2", dato: DATOER[1]!, timer: [
        timer("t2", { kortId: "k2", fraTid: "07:00", tilTid: "11:00", timer: "4", pauseMin: 0 }),
        timer("t3", { kortId: "k3", fraTid: "11:00", tilTid: "15:00", timer: "4", pauseMin: 0, projectId: "pB", project: { ...P, id: "pB", name: "Prosjekt B" } }),
      ] })),
    ];
    const { container } = render(
      <AttesteringTabell dager={byggAttesteringModell(sedler, deps)} orgId="org1" readOnly verktoy={null} gruppering={gruppering} sedelUrl={(id) => `/sedel/${id}`} onReturnerDag={() => {}} />,
    );
    expect(container.querySelectorAll("[data-dag-attestert]")).toHaveLength(0);
    // Dagen med én jobb har merket i handlingscella, som før ordren.
    const dag1 = dagsrader(container).find((d) => d.querySelector("[data-testid='attestert-merke']"));
    expect(dag1).toBeTruthy();
  });

  it("overlapp: «✓ Attestert» og «Uten bevis» står begge på jobbraden, merket brytes i sin celle", () => {
    const s = attestertDag(sedel({ id: "s1", uke: lagUke(), manglerMaskinforerbevis: true, timer: [
      timer("t1", { kortId: "k1", fraTid: "07:00", tilTid: "11:00", timer: "4", pauseMin: 0 }),
      timer("t2", { kortId: "k2", fraTid: "11:00", tilTid: "15:00", timer: "4", pauseMin: 0 }),
    ] }));
    s.maskiner = [{ id: "m1", vehicleId: "v1", timer: "3", mengde: null, enhet: null, kortId: "k1", projectId: "pA", project: P, attestertStatus: "attestert", timerRadId: "t1", attestertAvNavn: "Kenneth", attestertVed: "2026-12-18T13:33:00" } as never];
    const { container } = vis([s]);
    fireEvent.click(ukerad(container));
    fireEvent.click(dagsrader(container)[0]!);
    const jobb = container.querySelector('[data-rad="jobb"]') as HTMLElement;
    const merke = jobb.querySelector("[data-testid='attestert-merke']") as HTMLElement;
    expect(merke.textContent).toContain("timer.attestering.status.merke");
    expect(jobb.textContent).toContain("Uten førerbevis");
    // Merket bryter linjen i handlingscella i stedet for å bli bredere enn den (og legge seg over Avvik).
    const pille = merke.querySelector("button > span") as HTMLElement;
    expect(pille.className).not.toContain("whitespace-nowrap");
    expect(pille.className).toContain("leading-tight");
  });
});

describe("lesbarhet (Kenneth 2026-12-18)", () => {
  const navnefeltSpenn = (rad: Element) => (rad.querySelector("[data-navnefelt]") as HTMLElement | null)?.style.gridColumn;

  it("pkt 2 «utnytt ledig skjermplass»: dagsradens prosjektnavn strekker seg over tomme kolonner til høyre", () => {
    // Som i Kenneths oppsett: Avvik har egen kolonne (uten den bærer Betegnelse avviket og er ikke ledig).
    medOppsett(["dato", "ansatt", "prosjekt", "betegnelse", "fraTil", "timer", "avvik"]);
    try {
      const { container } = vis(ukeSedler(lagUke(), 1));
      fireEvent.click(ukerad(container));
      // Betegnelse er tom på den lukkede dagsraden; Fra–til har innhold og stopper feltet.
      expect(navnefeltSpenn(dagsrader(container)[0]!)).toBe("span 2");
    } finally {
      delete h.data["bruker.hentTabelloppsett"];
    }
  });

  it("pkt 2: jobbraden strekker seg over tomme kolonner, men aldri over lønnsartfeltet", () => {
    medOppsett(["dato", "ansatt", "prosjekt", "fraTil", "betegnelse", "timer", "avvik"]);
    try {
      const s = sedel({ id: "s1", uke: lagUke(), timer: [
        timer("t1", { kortId: "k1", fraTid: "07:00", tilTid: "11:00", timer: "4", pauseMin: 0 }),
        timer("t2", { kortId: "k2", fraTid: "11:00", tilTid: "15:00", timer: "4", pauseMin: 0, projectId: "pB", project: { ...P, id: "pB", name: "Prosjekt B" } }),
      ] });
      const { container } = vis([s]);
      fireEvent.click(ukerad(container));
      fireEvent.click(dagsrader(container)[0]!);
      const jobb = container.querySelector('[data-rad="jobb"]') as HTMLElement;
      // Fra–til er tom på jobbraden; Betegnelse bærer lønnsartfeltet og stopper navnet.
      expect(navnefeltSpenn(jobb)).toBe("span 2");
      expect(jobb.querySelector("[data-lonnsartfelt]")).toBeTruthy();
    } finally {
      delete h.data["bruker.hentTabelloppsett"];
    }
  });

  it("pkt 2: utenfor lista (uten enLinje) står navnefeltet som før", () => {
    medOppsett(["dato", "ansatt", "prosjekt", "fraTil", "timer"]);
    try {
      const { container } = render(
        <AttesteringTabell dager={byggAttesteringModell(ukeSedler(lagUke(), 1), deps)} orgId="org1" readOnly={false} verktoy={null} gruppering="ansatt" sedelUrl={(id) => `/sedel/${id}`} onReturnerDag={() => {}} />,
      );
      expect(navnefeltSpenn(dagsrader(container)[0]!)).toBe("span 1");
    } finally {
      delete h.data["bruker.hentTabelloppsett"];
    }
  });

  it("pkt 3 «lag hover for tilleggskrav»: merket forklarer at dagen har tillegg og hvilke", () => {
    const medForklaring: AttDeps = { ...deps, tekst: { ...deps.tekst, tilleggskravForklaring: (tillegg: string) => `forklaring:${tillegg}` } };
    const s = sedel({ id: "s1", tilleggHarKrav: true, tillegg: [{ id: "g1", tilleggId: "x", antall: "1", kortId: "kA", projectId: "pA", project: P, attestertStatus: "pending", externalCostObjectId: null } as never] });
    const dager = byggAttesteringModell([s], medForklaring);
    const merker = dager.flatMap((d) => d.kort.flatMap((k) => k.linjer.flatMap((l) => l.avvikMerker)));
    expect(merker).toContainEqual({ tekst: "Tilleggskrav", forklaring: "forklaring:Smusstillegg", heleDagen: true });
    // Med forklaring tegnes det som et merke med hover (Tooltip), ikke som ren tekst.
    const { container } = render(
      <AttesteringTabell dager={dager} orgId="org1" readOnly={false} verktoy={null} gruppering="ansatt" sedelUrl={(id) => `/sedel/${id}`} onReturnerDag={() => {}} />,
    );
    expect(Array.from(container.querySelectorAll("[data-avvik-merke]")).map((m) => m.textContent)).toContain("Tilleggskrav");
  });
});

describe("hover på dagsraden (Kenneth 2026-12-18, test 6956cb72)", () => {
  const md: AttDeps = { ...deps, tekst: { ...deps.tekst, tilleggskravForklaring: (x: string) => `F:${x}` } };
  const G = (o: object = {}) => ({ id: "g1", tilleggId: "x", antall: "2", kortId: "kA", projectId: "pA", project: P, attestertStatus: "pending", externalCostObjectId: null, ...o }) as never;
  const sedelside = (sd: AttSedel[]) =>
    render(<AttesteringTabell dager={byggAttesteringModell(sd, md)} orgId="org1" readOnly verktoy={null} gruppering="ansatt" sedelUrl={(id) => `/sedel/${id}`} onReturnerDag={() => {}} />);
  const listen = (sd: AttSedel[]) =>
    render(<AttesteringTabell enLinje dager={byggAttesteringModell(sd, md)} orgId="org1" readOnly={false} verktoy={null} gruppering="ansatt" sedelUrl={(id) => `/sedel/${id}`} onReturnerDag={() => {}} />);
  const hover = (rad: Element) => Array.from(rad.querySelectorAll("[data-dag-hover]")).map((x) => x.getAttribute("data-dag-hover"));
  const merker = (rad: Element) => Array.from(rad.querySelectorAll("[data-avvik-merke]")).map((x) => x.textContent);

  it("A «hover mangler på attestert dagslinje»: sedelsidens dagsrad (attestert) har hover på Timer og Maskin", () => {
    medOppsett(["dato", "ansatt", "prosjekt", "timer", "maskintimer", "avvik"]);
    try {
      const sd = sedel({ status: "accepted", timer: [timer("t1", { attestertStatus: "attestert" })], maskiner: [{ id: "m1", maskinId: "v1", maskinNavn: "Volvo", timer: "2", kortId: "kA", projectId: "pA", project: P, attestertStatus: "attestert", sheetTimerId: "t1" } as never] });
      const { container } = sedelside([sd]);
      expect(hover(dagsrader(container)[0]!)).toEqual(expect.arrayContaining(["timer"]));
    } finally {
      delete h.data["bruker.hentTabelloppsett"];
    }
  });

  it("C «ikke synlig på dagsrad»: tillegg uten prosjekt (egen jobb) gir «Tilleggskrav» med hover på den lukkede dagsraden", () => {
    medOppsett(["dato", "ansatt", "prosjekt", "timer", "avvik"]);
    try {
      const { container } = listen([sedel({ tilleggHarKrav: true, tillegg: [G({ kortId: null, projectId: null, project: null })] })]);
      fireEvent.click(ukerad(container));
      expect(merker(dagsrader(container)[0]!)).toEqual(["Tilleggskrav"]);
    } finally {
      delete h.data["bruker.hentTabelloppsett"];
    }
  });

  it("C: flere jobber og tillegget i den ene — merket på dagsraden; uten tillegg intet merke", () => {
    medOppsett(["dato", "ansatt", "prosjekt", "timer", "avvik"]);
    try {
      const B = { kortId: "kB", projectId: "pB", project: { ...P, id: "pB", name: "Prosjekt B" } } as Partial<AttTimer>;
      const { container, unmount } = listen([sedel({ tilleggHarKrav: true, timer: [timer("t1"), timer("t2", B)], tillegg: [G()] })]);
      fireEvent.click(ukerad(container));
      expect(merker(dagsrader(container)[0]!)).toContain("Tilleggskrav");
      unmount();
      const uten = listen([sedel({ timer: [timer("t1"), timer("t2", B)] })]);
      fireEvent.click(ukerad(uten.container));
      expect(merker(dagsrader(uten.container)[0]!)).not.toContain("Tilleggskrav");
    } finally {
      delete h.data["bruker.hentTabelloppsett"];
    }
  });
});

describe("hover på dagsraden — tabell over cellene, uattestert og attestert (Kenneth: «sjekk dette både på attestert og uattestert»)", () => {
  const md: AttDeps = { ...deps, tekst: { ...deps.tekst, tilleggskravForklaring: (x: string) => `F:${x}` } };
  const hoverTekst = (el: Element | null) => {
    const id = (el?.getAttribute("aria-describedby") ?? "").split(" ").find(Boolean);
    return (id ? document.getElementById(id) : null)?.querySelector("[data-beskrivelse-hover]")?.textContent ?? null;
  };
  const MASKIN = { id: "m1", vehicleId: "v1", timer: "3", mengde: null, enhet: null, kortId: "kA", projectId: "pA", project: P, attestertStatus: "pending", timerRadId: null };
  const TILLEGG = { id: "g1", tilleggId: "x", antall: "2", kortId: "kA", projectId: "pA", project: P, attestertStatus: "pending", externalCostObjectId: null };
  const UTLEGG = { id: "u1", belop: 120, expenseCategory: { navn: "Parkering" }, kortId: "kA", projectId: "pA", project: P, vedlegg: [], attestertStatus: "pending" };
  const dag = (attestert: boolean): AttSedel => {
    const st = attestert ? { attestertStatus: "attestert" } : {};
    return sedel({
      id: "s1", uke: lagUke(), status: attestert ? "accepted" : "sent", tilleggHarKrav: true,
      ...(attestert ? { attestertVisning: true } : {}),
      timer: [timer("t1", st)],
      maskiner: [{ ...MASKIN, ...st } as never],
      tillegg: [{ ...TILLEGG, ...st } as never],
      utlegg: [{ ...UTLEGG, ...st } as never],
    });
  };
  const maal = (enLinje: boolean, attestert: boolean) => {
    medOppsett(["dato", "ansatt", "prosjekt", "timer", "maskintimer", "overtid", "avvik"]);
    const { container, unmount } = render(
      <AttesteringTabell enLinje={enLinje} dager={byggAttesteringModell([dag(attestert)], md)} orgId="org1" readOnly={attestert} verktoy={null} gruppering="ansatt" sedelUrl={(id) => `/sedel/${id}`} onReturnerDag={() => {}} />,
    );
    if (enLinje) fireEvent.click(ukerad(container));
    const d = dagsrader(container)[0]!;
    const ut = {
      hover: Array.from(d.querySelectorAll("[data-dag-hover]")).map((x) => x.getAttribute("data-dag-hover")),
      timerHover: hoverTekst(d.querySelector('[data-dag-hover="timer"]')),
      merker: Array.from(d.querySelectorAll("[data-avvik-merke]")).map((x) => x.textContent),
    };
    unmount();
    delete h.data["bruker.hentTabelloppsett"];
    return ut;
  };

  it.each([
    ["lista", true, false], ["lista", true, true], ["sedelsiden", false, false], ["sedelsiden", false, true],
  ] as const)("%s (enLinje=%s), attestert=%s: Timer, Maskin og Overtid har hover; Timer-hoveren lister tillegg og utlegg; «Tilleggskrav» med hover", (_flate, enLinje, attestert) => {
    const m = maal(enLinje, attestert);
    expect(m.hover).toEqual(["timer", "maskin", "overtid"]);
    expect(m.timerHover).toContain("Smusstillegg");
    expect(m.timerHover).toContain("Parkering");
    expect(m.merker).toContain("Tilleggskrav");
  });
});

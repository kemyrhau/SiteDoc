// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, fireEvent, cleanup, act } from "@testing-library/react";
import type { ReactNode } from "react";

/**
 * R33-B (Kenneth 2026-12-03): «1 merke + teller på web, innboks på telefon · 2 ett steg · 3 valgfri
 * tekst · 4 ja, kan dette være felter som er skjult når de ikke er relevante?». Hvert «skjult»-vilkår
 * har en negativkontroll.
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
            mutateAsync: (input: unknown) => {
              kall.push({ sti: navn, input, opts: felles });
              // Runde 22 (c1): en feil satt i `data["feil:<sti>"]` avvises av serveren.
              const feil = data[`feil:${navn}`];
              if (feil instanceof Error) return Promise.reject(feil);
              return Promise.resolve({ kortId: "kFlyttet" });
            },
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
import { BeOmRetur } from "@/components/timer/BeOmRetur";
import { byggAttesteringModell, type AttDeps, type AttSedel, type AttTimer } from "@/components/attestering/attestering-tabell";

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


function vis(sedler: AttSedel[], readOnly = false, onReturnerDag: (id: string) => void = () => {}) {
  return render(
    <AttesteringTabell
      dager={byggAttesteringModell(sedler, deps)}
      orgId="org1"
      readOnly={readOnly}
      verktoy={<span>uke-og-fane</span>}
      sedelUrl={(id) => `/sedel/${id}`}
      onReturnerDag={onReturnerDag}
    />,
  );
}
const kallTil = (navn: string) => h.kall.filter((k) => k.sti.endsWith(navn));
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
beforeEach(() => { h.kall.length = 0; h.velger.props = null; h.data["timer.lonnsart.list"] = [{ id: "l1", navn: "Ordinær", satsEnhet: null }]; lager.clear(); localStorage.setItem(VIS_LINJER, "false"); h.bruker.id = "u-leder"; });
afterEach(cleanup);

// jsdom har ikke <dialog>.showModal (Modal i @sitedoc/ui bruker den).
const dialogProto = HTMLDialogElement.prototype as unknown as { showModal?: () => void; close?: () => void };
dialogProto.showModal ??= function (this: HTMLDialogElement) { this.setAttribute("open", ""); };
dialogProto.close ??= function (this: HTMLDialogElement) { this.removeAttribute("open"); };

describe("R33-B — [Be om retur] på arbeiderens dag (web)", () => {
  const knapp = () => document.querySelector("[data-be-om-retur]");
  it("vises på godkjent dag og sendt dag med attestert linje", () => {
    render(<BeOmRetur sheetId="s1" status="accepted" harAttestertLinje returForespurtVed={null} />);
    expect(knapp()).not.toBeNull();
    cleanup();
    render(<BeOmRetur sheetId="s1" status="sent" harAttestertLinje returForespurtVed={null} />);
    expect(knapp()).not.toBeNull();
  });
  it("negativkontroll: skjult på kladd, returnert og sendt uten attestert linje", () => {
    for (const [status, att] of [["draft", true], ["returned", true], ["sent", false]] as const) {
      const v = render(<BeOmRetur sheetId="s1" status={status} harAttestertLinje={att} returForespurtVed={null} />);
      expect(v.container.innerHTML, status).toBe("");
      cleanup();
    }
  });
  it("kommentarfeltet står bare i dialogen; tom kommentar sendes ikke", () => {
    render(<BeOmRetur sheetId="s1" status="accepted" harAttestertLinje returForespurtVed={null} />);
    expect(document.querySelector("textarea")).toBeNull();
    fireEvent.click(knapp()!);
    expect(document.querySelector("[data-be-om-retur-dialog] textarea")).not.toBeNull();
    fireEvent.click(document.querySelector("[data-send-foresporsel]")!);
    expect(kallTil("beOmRetur")[0]!.input).toEqual({ id: "s1", kommentar: undefined });
  });
  it("kommentaren sendes når den er fylt ut", () => {
    render(<BeOmRetur sheetId="s1" status="accepted" harAttestertLinje returForespurtVed={null} />);
    fireEvent.click(knapp()!);
    fireEvent.change(document.querySelector("textarea")!, { target: { value: "  Feil prosjekt " } });
    fireEvent.click(document.querySelector("[data-send-foresporsel]")!);
    expect(kallTil("beOmRetur")[0]!.input).toEqual({ id: "s1", kommentar: "Feil prosjekt" });
  });
  it("«Retur forespurt» står bare mens forespørselen er åpen — og knappen er borte", () => {
    render(<BeOmRetur sheetId="s1" status="accepted" harAttestertLinje returForespurtVed="2026-12-03T09:15:00Z" />);
    expect(document.querySelector("[data-retur-forespurt]")!.textContent).toContain("timer.returForesporsel.sendt");
    expect(knapp()).toBeNull();
    cleanup();
    // Negativkontroll: uten forespørsel ingen «Retur forespurt».
    render(<BeOmRetur sheetId="s1" status="accepted" harAttestertLinje returForespurtVed={null} />);
    expect(document.querySelector("[data-retur-forespurt]")).toBeNull();
  });
});

describe("R33-B — merke og [Returner dagen] i attesteringen", () => {
  const forespurt = { returForespurtVed: "2026-12-03T09:15:00Z" };
  it("merket står bare når forespørselen er åpen", () => {
    const { container } = vis([sedel({ id: "s1", status: "sent", ...forespurt })]);
    expect(container.querySelector("[data-retur-merke]")).not.toBeNull();
    cleanup();
    const v = vis([sedel({ id: "s1", status: "sent" })]);
    expect(v.container.querySelector("[data-retur-merke]")).toBeNull();
  });
  it("arbeiderens kommentar vises bare når den finnes (hover på merket)", () => {
    vi.useFakeTimers();
    try {
      const { container } = vis([sedel({ id: "s1", status: "sent", ...forespurt, returForespurtKommentar: "Feil prosjekt" })]);
      fireEvent.mouseEnter(container.querySelector("[data-retur-merke] [data-avvik-merke]")!);
      act(() => { vi.advanceTimersByTime(400); });
      expect(document.body.textContent).toContain('timer.returForesporsel.kommentar{"kommentar":"Feil prosjekt"}');
      cleanup();
      // Negativkontroll: uten kommentar ingen «Kommentar:»-linje, heller ikke på hover.
      const v = vis([sedel({ id: "s1", status: "sent", ...forespurt, returForespurtKommentar: null })]);
      const merke = v.container.querySelector("[data-retur-merke]")!;
      expect(merke.textContent).toContain("timer.returForesporsel.merke");
      fireEvent.mouseEnter(merke.querySelector("span")!);
      act(() => { vi.advanceTimersByTime(400); });
      expect(document.body.textContent).not.toContain("timer.returForesporsel.kommentar");
    } finally {
      vi.useRealTimers();
    }
  });
  it("F2: godkjent dag med forespørsel har ↩ i fanen «Attestert» (skrivebeskyttet)", () => {
    const valgt: string[] = [];
    const attestert = timer("t1", { attestertStatus: "attestert" });
    const { container } = vis([sedel({ id: "s1", status: "accepted", timer: [attestert], ...forespurt })], true, (id) => valgt.push(id));
    const k = container.querySelector("[data-returner-forespurt] button") as HTMLElement;
    expect(k).not.toBeNull();
    fireEvent.click(k);
    expect(valgt).toEqual(["s1"]);
  });
  it("negativkontroll F2: godkjent dag uten forespørsel har ingen ↩; egen dag heller ikke", () => {
    const attestert = timer("t1", { attestertStatus: "attestert" });
    const { container } = vis([sedel({ id: "s1", status: "accepted", timer: [attestert] })], true);
    expect(container.querySelector("[data-returner-forespurt]")).toBeNull();
    cleanup();
    const v = vis([sedel({ id: "s1", status: "accepted", egneTimer: true, timer: [attestert], ...forespurt })], true);
    expect(v.container.querySelector("[data-returner-forespurt]")).toBeNull();
  });
});

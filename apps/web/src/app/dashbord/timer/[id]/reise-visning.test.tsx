// @vitest-environment jsdom
/**
 * w15d (web-timeforing-plan § 4.15 del C pkt. 1–4, del G, del H pkt. 8): dagssiden viser reisen.
 * Reiselinja har merket «Reise», stedet og klokka, uten aktivitet og matpause; hodet regner sted og
 * klokke av arbeidet; kortet med bare reise har tre lenker (B45 A), med en timerad alle fem
 * (§ 8.19); kort med bare reise til annet kontor har ikke «+ Timer» (F25); timerad-vinduet sier
 * hvor en reise havner. Dagen er #7 (`testdata-dag7.ts`).
 */
import type { ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DAG7_SEDEL, dag7Data } from "./testdata-dag7";

const h = vi.hoisted(() => ({ data: {} as Record<string, unknown> }));

vi.mock("@/kontekst/firma-kontekst", () => ({ useFirma: () => ({ velgFirma: () => {} }) }));
vi.mock("@/kontekst/prosjekt-kontekst", () => ({ useProsjekt: () => ({ prosjektId: null }) }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  useParams: () => ({ id: "s1" }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/dashbord/timer/s1",
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (k: string, o?: Record<string, unknown>) => (o ? `${k}${JSON.stringify(o)}` : k),
    i18n: { language: "nb" },
  }),
}));
vi.mock("@sitedoc/ui", async (importActual) => ({
  ...(await importActual<Record<string, unknown>>()),
  Modal: ({ open, title, children, bunn }: { open: boolean; title: string; children: ReactNode; bunn?: ReactNode }) =>
    open ? (
      <div role="dialog" aria-label={title}>
        {children}
        {bunn ? <div data-modal-bunn="">{bunn}</div> : null}
      </div>
    ) : null,
}));
vi.mock("@/kontekst/byggeplass-kontekst", async (importActual) => ({
  ...(await importActual<Record<string, unknown>>()),
  useByggeplass: () => ({ aktivByggeplass: null, standardTegning: null }),
}));
vi.mock("@/lib/trpc", () => {
  const lag = (sti: string[]): unknown =>
    new Proxy(() => {}, {
      get: (_m, navn: string) => {
        const key = sti.join(".");
        if (navn === "useQuery") {
          return (_i: unknown, opt?: { enabled?: boolean }) => ({
            data: opt?.enabled === false ? undefined : h.data[key],
            error: null,
            isLoading: false,
            refetch: () => {},
          });
        }
        if (navn === "useMutation") {
          return () => ({ mutate: () => {}, mutateAsync: async () => ({}), isPending: false });
        }
        if (navn === "useUtils") return () => lag([]);
        return lag([...sti, navn]);
      },
      apply: () => undefined,
    });
  return { trpc: lag([]) };
});

import Side from "./page";

const BYGGEPLASSER = [
  { id: "b1", name: "Blokk A", projectId: "p1" },
  { id: "b2", name: "Narvik", projectId: "p1" },
];
type Rad = Record<string, unknown>;
const ARBEID1: Rad = { ...DAG7_SEDEL.timer[0]!, byggeplassId: "b1" } as Rad;
const ARBEID2: Rad = { ...DAG7_SEDEL.timer[1]!, byggeplassId: "b1" } as Rad;

function reise(over: Record<string, unknown>): Rad {
  return {
    ...DAG7_SEDEL.timer[0]!,
    lonnsartId: "lr",
    externalCostObjectId: null,
    pauseMin: 0,
    beskrivelse: null,
    erReise: true,
    reiseKilde: "manuell",
    reiseRetning: null,
    ...over,
  } as Rad;
}

function rendre(timer: Rad[], modus = "prosjektkort", ekstra: Record<string, unknown> = {}) {
  cleanup();
  h.data = {
    ...ekstra,
    ...dag7Data(modus),
    "timer.dagsseddel.hentMedId": { ...DAG7_SEDEL, timer, maskiner: [], tillegg: [], utlegg: [] },
    "vareforbruk.hentMineForDato": [],
    "bygning.hentForFirma": BYGGEPLASSER,
    "organisasjon.hentArbeidstidDefaults": {
      timerRegistreringsmodus: modus,
      reiseLonnsartId: "lr",
      reiseGrenser: [],
    },
    "timer.lonnsart.list": [
      { id: "l1", navn: "Timelønn", type: "ordinaer", aktiv: true, satsEnhet: "time" },
      { id: "lr", navn: "Reise", type: "ordinaer", aktiv: true, satsEnhet: "time" },
    ],
  };
  return render(<Side />);
}

const kortHoder = () => screen.getAllByRole("button").filter((b) => b.hasAttribute("aria-expanded"));
/** Åpner det første kortet (et eneste kort er åpent fra start, w15a). */
function aapneForste() {
  const hode = kortHoder()[0]!;
  if (hode.getAttribute("aria-expanded") !== "true") fireEvent.click(hode);
}
const LENKER = [
  "timer.prosjektkort.nyTimer",
  "timer.prosjektkort.nyMaskin",
  "timer.prosjektkort.nyVareKort",
  "timer.prosjektkort.nyReise",
  "timer.prosjektkort.leggTil",
  "timer.kortMal.nyttTillegg",
  "timer.kortMal.nyttUtlegg",
];
const synligeLenker = () =>
  LENKER.filter((n) => screen.queryAllByRole("button", { name: n }).length > 0);

// Kortet med bare reise: k3, til Narvik 12:00–15:00 (bilde 8, B43 B).
const TUR = reise({ id: "rt", kortId: "k3", byggeplassId: "b2", fraTid: "12:00", tilTid: "15:00", timer: "3" });

describe("w15d — kortet med bare reise (B45 A)", () => {
  afterEach(cleanup);

  it("hodet sier «Reise», stedet og klokka", () => {
    rendre([TUR]);
    const [hode] = kortHoder();
    expect(hode!.textContent).toContain("timer.prosjektkort.reiseMerke");
    expect(hode!.textContent).toContain("Narvik · 12:00–15:00");
  });

  it("tre lenker: «+ Timer», «+ Reise», «+ Tillegg/Utlegg» — ikke «+ Maskin» og «+ Vare»", () => {
    rendre([TUR]);
    aapneForste();
    expect(synligeLenker()).toEqual([
      "timer.prosjektkort.nyTimer",
      "timer.prosjektkort.nyReise",
      "timer.prosjektkort.leggTil",
    ]);
  });

  it("med en timerad har kortet alle (§ 8.19) — runde 22 (c2): «+ Tillegg» og «+ Utlegg» i hver sin rad", () => {
    rendre([TUR, { ...ARBEID1, id: "ra", kortId: "k3", fraTid: "15:00", tilTid: "16:00", timer: "1", pauseMin: 0 }]);
    aapneForste();
    expect(synligeLenker()).toEqual(LENKER.filter((n) => n !== "timer.prosjektkort.leggTil"));
  });

  it("§ 8.22 punkt 2: reise til annet kontor alene har ingen særregel — «+ Timer» står", () => {
    rendre([{ ...TUR, reiseKilde: "overforing", reiseRetning: "ut" }]);
    aapneForste();
    expect(synligeLenker()).toEqual(["timer.prosjektkort.nyTimer", "timer.prosjektkort.nyReise", "timer.prosjektkort.leggTil"]);
  });
});

describe("w15d — reiselinja og hodet i jobben", () => {
  afterEach(cleanup);

  // Jobb 1 på Blokk A 07:00–15:00 med retur fra Narvik i samme kort (F19-dagen).
  const RETUR = reise({
    id: "rr",
    kortId: "k1",
    byggeplassId: "b2",
    reiseRetning: "retur",
    fraTid: "15:00",
    tilTid: "15:30",
    timer: "0.5",
    beskrivelse: "kjørte hjem",
  });

  it("hodet regner byggeplassen av arbeidet og viser klokka — ikke «2 byggeplasser»", () => {
    rendre([ARBEID1, RETUR]);
    const [hode] = kortHoder();
    expect(hode!.textContent).toContain("Blokk A · 07:00–15:00");
    expect(hode!.textContent).not.toContain("timer.prosjektkort.flereByggeplasser");
    expect(hode!.textContent).not.toContain("timer.prosjektkort.reiseMerke");
  });

  it("reiselinja: merket, «Fra {sted}», klokka, tekst · lønnsart — uten aktivitet og matpause", () => {
    rendre([ARBEID1, RETUR]);
    aapneForste();
    const linje = document.querySelector('[data-reiselinje="rr"]') as HTMLElement;
    expect(linje).not.toBeNull();
    const tekst = linje.textContent ?? "";
    expect(tekst).toContain("timer.prosjektkort.reiseMerke");
    expect(tekst).toContain('timer.prosjektkort.reiseFra{"sted":"Narvik"}');
    expect(tekst).toContain("15:00–15:30");
    expect(tekst).toContain("kjørte hjem · Reise");
    expect(tekst).not.toContain("Arbeid");
    expect(tekst).not.toContain("timer.matpause");
    // Underprosjektet er likt jobbens (ingen) — vises ikke.
    expect(tekst).not.toContain("timer.prosjektkort.utenUnderprosjekt");
    // Knappene står: blyant og slett. ✂ er tatt ut ((b) 2026-12-01).
    for (const tittel of ["handling.rediger", "handling.slett"]) {
      expect(linje.querySelector(`[title="${tittel}"]`)).not.toBeNull();
    }
    expect(linje.querySelector('[title="timer.rediger.splittRad"]')).toBeNull();
  });

  it("§ 8.22 punkt 2: reise til annet kontor har ingen egen linjetekst — vanlig reise", () => {
    rendre([ARBEID1, { ...RETUR, id: "ro", reiseKilde: "overforing", reiseRetning: "retur" }]);
    aapneForste();
    const tekst = document.querySelector('[data-reiselinje="ro"]')!.textContent ?? "";
    expect(tekst).toContain('timer.prosjektkort.reiseFra{"sted":"Narvik"}');
    expect(tekst).not.toContain("timer.reiseKort.annetKontor");
    expect(tekst).not.toContain("timer.reiseKort.fraAnnetKontor");
  });

  it("reise uten underprosjekt i en jobb med underprosjekt: «Uten underprosjekt» (B48 A)", () => {
    rendre([ARBEID2, reise({ id: "r2r", kortId: "k2", byggeplassId: "b1", fraTid: "16:00", tilTid: "16:30", timer: "0.5" })]);
    aapneForste();
    const linje = document.querySelector('[data-reiselinje="r2r"]') as HTMLElement;
    expect(linje.textContent).toContain("timer.prosjektkort.utenUnderprosjekt");
    expect(linje.textContent).toContain("Blokk A");
  });
});

describe("w15d — teksten under lønnsarten i timerad-vinduet (del C pkt. 4)", () => {
  afterEach(cleanup);

  // O14 pkt 2 (R2): pennen på en reise åpner «Reise»-vinduet. O25: å velge firmaets reise-lønnsart
  // i timerad-vinduet gjør ikke raden til reise — ingen reisetekst.
  const velgReiseArt = (dialog: HTMLElement) => {
    const art = Array.from(dialog.querySelectorAll("select")).find((s) =>
      Array.from(s.options).some((o) => o.value === "lr"),
    ) as HTMLSelectElement;
    fireEvent.change(art, { target: { value: "lr" } });
  };

  it("O25: reise-lønnsarten valgt på en arbeidsrad gir ingen reisetekst (raden er arbeid)", () => {
    const ETTER = { ...ARBEID1, id: "r3", fraTid: "15:00", tilTid: "16:00", timer: "1", pauseMin: 0 } as Rad;
    rendre([ARBEID1, ETTER]);
    aapneForste();
    const blyant = screen
      .getAllByTitle("handling.rediger")
      .find((b) => b.closest("li")?.textContent?.includes("15:00–16:00"));
    fireEvent.click(blyant!);
    const dialog = screen.getByRole("dialog", { name: "timer.detalj.redigerTimerRad" });
    velgReiseArt(dialog);
    expect(dialog.textContent).not.toContain("timer.rediger.reiseHavner");
  });

  it("arbeid: ingen reisetekst", () => {
    rendre([ARBEID1]);
    aapneForste();
    // L3a: arbeidslinja står i jobbskjemaet — blyanten i skjemaets hode.
    fireEvent.click(screen.getAllByTitle("timer.jobbSkjema.aapneVinduHint")[0]!);
    const dialog = screen.getByRole("dialog", { name: "timer.detalj.redigerTimerRad" });
    expect(dialog.textContent).not.toContain("timer.rediger.reiseHavner");
  });

  it("dagskort-modus: reiselinja og vinduet er som før", () => {
    rendre([ARBEID1, reise({ id: "rr", kortId: "k1", byggeplassId: "b1", fraTid: "15:00", tilTid: "15:30", timer: "0.5" })], "dagskort");
    expect(document.querySelector("[data-reiselinje]")).toBeNull();
    const blyant = screen
      .getAllByTitle("handling.rediger")
      .find((b) => b.closest("li")?.textContent?.includes("15:00–15:30"));
    fireEvent.click(blyant!);
    const dialog = screen.getByRole("dialog", { name: "timer.detalj.redigerTimerRad" });
    expect(dialog.textContent).not.toContain("timer.rediger.reiseHavner");
  });
});

// O14 pkt 2 (R2): «Rediger reise» er «Reise»-vinduet i redigering — antall følger retningen som før.
describe("O6 (§ 8.22) — «Rediger reise»: antall timer følger retningen", () => {
  afterEach(cleanup);
  function dialogFor(radId: string) {
    const linje = document.querySelector(`[data-reiselinje="${radId}"]`) as HTMLElement;
    fireEvent.click(linje.querySelector('[title="handling.rediger"]')!);
    return screen.getByRole("dialog", { name: "timer.reiseKort.tittel" });
  }
  const tider = (d: HTMLElement) =>
    Array.from(d.querySelectorAll('input[type="time"]')).map((i) => (i as HTMLInputElement).value);
  const antallFelt = (d: HTMLElement) => {
    const label = Array.from(d.querySelectorAll("label")).find((l) => l.textContent === "timer.felt.antallTimer")!;
    return label.parentElement!.querySelector('input[type="number"]') as HTMLInputElement;
  };

  it("Til byggeplass: Til (jobbstart 07:00) står fast, Fra flytter — antall 1 → 06:00–07:00", () => {
    rendre([ARBEID1, reise({ id: "ru", kortId: "k1", byggeplassId: "b1", reiseRetning: "ut", fraTid: "06:56", tilTid: "07:00", timer: "0.07" })]);
    aapneForste();
    const d = dialogFor("ru");
    expect(tider(d).slice(0, 2)).toEqual(["06:56", "07:00"]);
    fireEvent.change(antallFelt(d), { target: { value: "1" } });
    expect(tider(d).slice(0, 2)).toEqual(["06:00", "07:00"]);
  });

  it("Fra byggeplass: Fra står fast, Til = Fra + antall (som før)", () => {
    rendre([ARBEID1, reise({ id: "rr", kortId: "k1", byggeplassId: "b1", reiseRetning: "retur", fraTid: "15:00", tilTid: "15:30", timer: "0.5" })]);
    aapneForste();
    const d = dialogFor("rr");
    fireEvent.change(antallFelt(d), { target: { value: "1" } });
    expect(tider(d).slice(0, 2)).toEqual(["15:00", "16:00"]);
  });
  // Endret av vedtak Kenneth 2026-12-08 (reise under terskel): feltregelen erstatter O7 — Fra alene flytter Til
  // (varigheten står); Fra og Til rettet → antall regnes av spennet.
  it("O7: Til byggeplass — Fra rettes: Til følger (varigheten står); Fra og Til rettet → antall = Til − Fra", () => {
    rendre([ARBEID1, reise({ id: "ru", kortId: "k1", byggeplassId: "b1", reiseRetning: "ut", fraTid: "06:56", tilTid: "07:00", timer: "0.07" })]);
    aapneForste();
    const d = dialogFor("ru");
    const [fra, til] = Array.from(d.querySelectorAll('input[type="time"]')) as HTMLInputElement[];
    fireEvent.change(fra!, { target: { value: "06:00" } });
    fireEvent.blur(fra!);
    expect(tider(d).slice(0, 2)).toEqual(["06:00", "06:04"]);
    fireEvent.change(til!, { target: { value: "07:00" } });
    expect(tider(d).slice(0, 2)).toEqual(["06:00", "07:00"]);
    expect(antallFelt(d).value).toBe("1");
  });

  it("O7: Fra byggeplass — Fra rettes: Til følger; Fra og Til rettet → antall regnes av spennet", () => {
    rendre([ARBEID1, reise({ id: "rr", kortId: "k1", byggeplassId: "b1", reiseRetning: "retur", fraTid: "15:00", tilTid: "15:30", timer: "0.5" })]);
    aapneForste();
    const d = dialogFor("rr");
    const [fra, til] = Array.from(d.querySelectorAll('input[type="time"]')) as HTMLInputElement[];
    fireEvent.change(fra!, { target: { value: "14:30" } });
    fireEvent.blur(fra!);
    expect(tider(d).slice(0, 2)).toEqual(["14:30", "15:00"]);
    fireEvent.change(til!, { target: { value: "15:30" } });
    expect(tider(d).slice(0, 2)).toEqual(["14:30", "15:30"]);
    expect(antallFelt(d).value).toBe("1");
  });
});

describe("O6 (§ 8.22 punkt 2) — beskrivelsen ved hover på lukket prosjektkort", () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });
  const hoverFor = (hode: HTMLElement) => {
    const id = (hode.getAttribute("aria-describedby") ?? "").split(" ").find(Boolean);
    const node = id ? document.getElementById(id) : null;
    return node?.querySelector("[data-beskrivelse-hover]") ? node : null;
  };

  it("lukket kort med beskrivelse: hover-boksen viser den; vises etter hover", () => {
    vi.useFakeTimers();
    rendre([ARBEID1, ARBEID2]);
    const hode = kortHoder()[0]!;
    expect(hode.getAttribute("aria-expanded")).toBe("false");
    const boks = hoverFor(hode)!;
    expect(boks.getAttribute("role")).toBe("tooltip");
    expect(boks.textContent).toBe("Forskaling");
    expect(boks.className).toContain("invisible");
    fireEvent.mouseEnter(hode.parentElement!);
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(boks.className).toContain("opacity-100");
    expect(boks.className).not.toContain("invisible");
  });

  // O14 pkt 6: et lukket kort med bare reise viser reiselinja og reisens beskrivelse ved hover.
  it("O14 pkt 6: lukket kort med bare reise — hover viser «Til {sted} · fra–til» og beskrivelsen", () => {
    rendre([
      ARBEID1,
      reise({ id: "rt", kortId: "k3", byggeplassId: "b2", reiseRetning: "ut", fraTid: "12:00", tilTid: "15:00", timer: "3", beskrivelse: "Kjøring til Narvik" }),
    ]);
    const hode = kortHoder().find((b) => b.textContent?.includes("12:00–15:00"))!;
    expect(hode.getAttribute("aria-expanded")).toBe("false");
    const boks = hoverFor(hode)!;
    expect(boks).not.toBeNull();
    const linjer = Array.from(boks.querySelectorAll("[data-beskrivelse-hover] > span")).map((e) => e.textContent);
    expect(linjer).toEqual(['timer.prosjektkort.reiseTil{"sted":"Narvik"} · 12:00–15:00', "Kjøring til Narvik"]);
  });

  it("O14 pkt 6: kort med bare reise uten beskrivelse — hover viser reiselinja alene", () => {
    rendre([ARBEID1, reise({ id: "rt", kortId: "k3", byggeplassId: "b2", reiseRetning: "retur", fraTid: "15:00", tilTid: "16:00", timer: "1" })]);
    const hode = kortHoder().find((b) => b.textContent?.includes("15:00–16:00"))!;
    const linjer = Array.from(hoverFor(hode)!.querySelectorAll("[data-beskrivelse-hover] > span")).map((e) => e.textContent);
    expect(linjer).toEqual(['timer.prosjektkort.reiseFra{"sted":"Narvik"} · 15:00–16:00']);
  });

  // RETUR O14 trinn 2: en reise ført som arbeidstid (`arbeidReiseRetning`) alene i kortet får også reiselinja.
  it("O14 pkt 6: kort med bare arbeidstid-reise — hover viser reiselinja og beskrivelsen", () => {
    rendre([
      ARBEID1,
      reise({ id: "ra", kortId: "k3", byggeplassId: "b2", lonnsartId: "l1", erReise: false, reiseKilde: null, arbeidReiseRetning: "retur", fraTid: "15:00", tilTid: "16:00", timer: "1", beskrivelse: "Kjørte hjem fra Narvik" }),
    ]);
    const hode = kortHoder().find((b) => b.textContent?.includes("15:00–16:00"))!;
    expect(hode.getAttribute("aria-expanded")).toBe("false");
    const linjer = Array.from(hoverFor(hode)!.querySelectorAll("[data-beskrivelse-hover] > span")).map((e) => e.textContent);
    expect(linjer).toEqual(['timer.prosjektkort.reiseFra{"sted":"Narvik"} · 15:00–16:00', "Kjørte hjem fra Narvik"]);
  });

  it("lukket kort uten beskrivelse: ingen hover", () => {
    rendre([ARBEID1, ARBEID2]);
    expect(hoverFor(kortHoder()[1]!)).toBeNull();
    expect(kortHoder()[1]!.hasAttribute("aria-describedby")).toBe(false);
  });

  it("åpent kort: ingen hover (beskrivelsen står i linjene)", () => {
    rendre([ARBEID1, ARBEID2]);
    fireEvent.click(kortHoder()[0]!);
    expect(kortHoder()[0]!.getAttribute("aria-expanded")).toBe("true");
    expect(hoverFor(kortHoder()[0]!)).toBeNull();
  });

  it("flere rader: beskrivelsene i klokkeslett-rekkefølge, tomme og reise utelatt", () => {
    rendre([
      ARBEID1,
      { ...ARBEID1, id: "r0", fraTid: "06:00", tilTid: "07:00", timer: "1", beskrivelse: "Rigging" },
      { ...ARBEID1, id: "r3", fraTid: "15:00", tilTid: "16:00", timer: "1", beskrivelse: "  " },
      reise({ id: "rx", kortId: "k1", byggeplassId: "b1", reiseRetning: "retur", fraTid: "16:00", tilTid: "16:30", timer: "0.5", beskrivelse: "Kjøring" }),
      ARBEID2,
    ]);
    const boks = hoverFor(kortHoder()[0]!)!;
    const linjer = Array.from(boks.querySelectorAll("[data-beskrivelse-hover] > span")).map((e) => e.textContent);
    expect(linjer).toEqual(["Rigging", "Forskaling"]);
  });
});

// O17 (vedtak-timer-web.md § Reisevinduet pkt 21): reise mellom to kontorer (tur 3) vises som
// «{fra} → {til}» med kontornavnene slik de er lagret. Kjennetegnet er ruten i `reiseRegel`.
describe("O17 pkt 21 — kontorreise i kortlisten", () => {
  afterEach(cleanup);
  const KONTORER = { "oppmotested.hentForFirma": [{ id: "kt", navn: "Tromsø" }, { id: "kn", navn: "Narvik kontor" }] };
  const KONTORREISE = reise({
    id: "rk",
    kortId: "k3",
    byggeplassId: null,
    reiseKilde: "overforing",
    reiseRetning: "ut",
    reiseOppmotestedId: "kt",
    fraTid: "15:00",
    tilTid: "18:50",
    timer: "3.83",
    beskrivelse: null,
    reiseRegel: { overforing: { fra: { type: "kontor", oppmotestedId: "kt" }, til: { type: "kontor", oppmotestedId: "kn" }, periodeId: "p1" } },
  });
  const RUTE = 'timer.prosjektkort.reiseRute{"fra":"Tromsø","til":"Narvik kontor"}';
  const hoverFor = (hode: HTMLElement) => {
    const id = (hode.getAttribute("aria-describedby") ?? "").split(" ").find(Boolean);
    const node = id ? document.getElementById(id) : null;
    return node?.querySelector("[data-beskrivelse-hover]") ? node : null;
  };

  it("reiselinja viser «Tromsø → Narvik kontor», ikke «Til {prosjekt}»", () => {
    rendre([ARBEID1, KONTORREISE], "prosjektkort", KONTORER);
    for (const hode of kortHoder()) if (hode.getAttribute("aria-expanded") !== "true") fireEvent.click(hode);
    const tekst = document.querySelector('[data-reiselinje="rk"]')!.textContent ?? "";
    expect(tekst).toContain(RUTE);
    expect(tekst).not.toContain("timer.prosjektkort.reiseTil");
  });

  it("lukket kort med bare kontorreisen: hover viser ruten", () => {
    rendre([ARBEID1, KONTORREISE], "prosjektkort", KONTORER);
    const hode = kortHoder().find((b) => b.textContent?.includes("15:00–18:50"))!;
    expect(hode.getAttribute("aria-expanded")).toBe("false");
    const linjer = Array.from(hoverFor(hode)!.querySelectorAll("[data-beskrivelse-hover] > span")).map((e) => e.textContent);
    expect(linjer).toEqual([`${RUTE} · 15:00–18:50`]);
  });

  it("ukjent kontornavn: dagens tekst står, ingenting fabrikkeres", () => {
    rendre([ARBEID1, KONTORREISE], "prosjektkort", { "oppmotested.hentForFirma": [{ id: "kt", navn: "Tromsø" }] });
    for (const hode of kortHoder()) if (hode.getAttribute("aria-expanded") !== "true") fireEvent.click(hode);
    const tekst = document.querySelector('[data-reiselinje="rk"]')!.textContent ?? "";
    expect(tekst).not.toContain("timer.prosjektkort.reiseRute");
    expect(tekst).toContain("timer.prosjektkort.reiseTil");
  });

  it("vakt: L2 kontor → byggeplass er uendret «Til {byggeplass}»", () => {
    const l2 = reise({
      id: "rl",
      reiseKilde: "overforing",
      reiseRetning: "ut",
      reiseRegel: { overforing: { fra: { type: "kontor", oppmotestedId: "kt" }, til: { type: "byggeplass", projectId: "p1" }, periodeId: null } },
    });
    rendre([ARBEID1, l2], "prosjektkort", KONTORER);
    aapneForste();
    const tekst = document.querySelector('[data-reiselinje="rl"]')!.textContent ?? "";
    expect(tekst).toContain("timer.prosjektkort.reiseTil");
    expect(tekst).not.toContain("timer.prosjektkort.reiseRute");
  });
});

// VAKTTEST runde 24 steg 7 (Kenneth 2026-12-01: «agentens merknad stemmer») — arbeideren ser ruten
// som attesteringen: retur «{byggeplass} → {oppmøtested}», ut «{oppmøtested} → {byggeplass}».
describe("VAKTTEST runde 24 steg 7 — vanlig reise med oppmøtested viser ruten hos arbeideren", () => {
  afterEach(cleanup);
  const KONTOR = { "oppmotested.hentForFirma": [{ id: "kn", navn: "Kontor Narvik" }] };
  const HJEM = reise({
    id: "rh",
    kortId: "k1",
    byggeplassId: "b1",
    reiseRetning: "retur",
    reiseOppmotestedId: "kn",
    fraTid: "15:00",
    tilTid: "15:55",
    timer: "0.92",
  });
  const linjeTekst = (id: string) => document.querySelector(`[data-reiselinje="${id}"]`)!.textContent ?? "";

  it("retur: «Blokk A → Kontor Narvik», ikke bare «Fra Blokk A»", () => {
    rendre([ARBEID1, HJEM], "prosjektkort", KONTOR);
    aapneForste();
    const tekst = linjeTekst("rh");
    expect(tekst).toContain('timer.prosjektkort.reiseRute{"fra":"Blokk A","til":"Kontor Narvik"}');
    expect(tekst).not.toContain("timer.prosjektkort.reiseFra");
  });

  it("ut: «Kontor Narvik → Blokk A»", () => {
    rendre([{ ...HJEM, id: "ru", reiseRetning: "ut", fraTid: "06:05", tilTid: "07:00" }, ARBEID1], "prosjektkort", KONTOR);
    aapneForste();
    expect(linjeTekst("ru")).toContain('timer.prosjektkort.reiseRute{"fra":"Kontor Narvik","til":"Blokk A"}');
  });

  it("lukket kort med bare reisen: hoveren viser ruten", () => {
    rendre([ARBEID1, { ...HJEM, kortId: "k9", fraTid: "16:00", tilTid: "16:55" }], "prosjektkort", KONTOR);
    const hode = kortHoder().find((b) => b.textContent?.includes("16:00–16:55"))!;
    expect(hode.getAttribute("aria-expanded")).toBe("false");
    const id = (hode.getAttribute("aria-describedby") ?? "").split(" ").find(Boolean);
    const node = id ? document.getElementById(id) : null;
    const linjer = Array.from(node?.querySelectorAll("[data-beskrivelse-hover] > span") ?? []).map((e) => e.textContent);
    expect(linjer).toEqual(['timer.prosjektkort.reiseRute{"fra":"Blokk A","til":"Kontor Narvik"} · 16:00–16:55']);
  });

  it("negativkontroll: ukjent oppmøtested eller uten oppmøtested → «Fra {sted}» står", () => {
    rendre([ARBEID1, HJEM], "prosjektkort", { "oppmotested.hentForFirma": [] });
    aapneForste();
    expect(linjeTekst("rh")).toContain('timer.prosjektkort.reiseFra{"sted":"Blokk A"}');
    rendre([ARBEID1, { ...HJEM, reiseOppmotestedId: null }], "prosjektkort", KONTOR);
    aapneForste();
    expect(linjeTekst("rh")).toContain('timer.prosjektkort.reiseFra{"sted":"Blokk A"}');
    expect(linjeTekst("rh")).not.toContain("timer.prosjektkort.reiseRute");
  });
});

// Runde 2 timer («Annet sted»): reiseraden viser stedet arbeideren skrev; pennen åpner reisevinduet
// som «Annet sted» med stedet som tekst.
describe("VAKTTEST 2026-11-26 (Kenneth: «alt fungerer såvidt jeg kan se», runde 2) — Runde 2 — reise til «Annet sted» i dagens liste", () => {
  afterEach(cleanup);
  const KURS = reise({
    id: "rk2",
    kortId: "k3",
    byggeplassId: null,
    reiseRetning: "ut",
    reiseOppmotestedId: "kt",
    fraTid: "13:00",
    tilTid: "16:30",
    timer: "3.5",
    reiseRegel: { annetSted: { sted: "Bergen" } },
  });
  const KONTORER = { "oppmotested.hentForFirma": [{ id: "kt", navn: "Tromsø" }] };

  it("reiselinja sier «Til Bergen»", () => {
    rendre([ARBEID1, KURS], "prosjektkort", KONTORER);
    for (const hode of kortHoder()) if (hode.getAttribute("aria-expanded") !== "true") fireEvent.click(hode);
    const tekst = document.querySelector('[data-reiselinje="rk2"]')!.textContent ?? "";
    expect(tekst).toContain('timer.prosjektkort.reiseTil{"sted":"Bergen"}');
  });

  it("pennen åpner «Annet sted» med Fra og Til som tekst", () => {
    rendre([ARBEID1, KURS], "prosjektkort", KONTORER);
    for (const hode of kortHoder()) if (hode.getAttribute("aria-expanded") !== "true") fireEvent.click(hode);
    const linje = document.querySelector('[data-reiselinje="rk2"]') as HTMLElement;
    fireEvent.click(linje.querySelector('[title="handling.rediger"]')!);
    const d = screen.getByRole("dialog", { name: "timer.reiseKort.tittel" });
    expect(within(d).getByRole("button", { name: "timer.reiseKort.annetSted" }).getAttribute("aria-pressed")).toBe("true");
    expect(within(d).queryByRole("button", { name: "timer.reiseKort.tur" })).toBeNull();
    expect(within(d).getByTestId("reise-annet-sted-tekst").textContent).toBe("Bergen");
    expect(within(d).getByTestId("reise-annet-fra-tekst").textContent).toBe("Tromsø");
  });
});

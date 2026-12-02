// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, fireEvent, cleanup } from "@testing-library/react";

/**
 * TimerRadTabell (spec prosjektkort-kortid R1/R5–R7/R19/R22/R25, T47/T48/T50, ordre d2b-1
 * commit 3): én tabell for attesteringen og rapportens Detaljer.
 */

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (k: string, o?: Record<string, unknown>) => (o ? `${k}${JSON.stringify(o)}` : k),
    i18n: { language: "nb" },
  }),
}));

// jsdom har ingen layout: virtualiseringen tegner alle radene.
vi.mock("@tanstack/react-virtual", () => ({
  useVirtualizer: ({ count }: { count: number }) => ({
    getVirtualItems: () => Array.from({ length: count }, (_, i) => ({ index: i, key: i, start: i * 30 })),
    getTotalSize: () => count * 30,
    measureElement: () => {},
  }),
}));

import { TimerRadTabell, type TimerRadTabellRad } from "@/components/timer/TimerRadTabell";

type D = { navn: string | null; timer: number; maskiner: string[] };
const linje = (nokkel: string, d: D): TimerRadTabellRad<D> => ({
  kind: "linje", nokkel, data: d, underlinjer: Math.max(1, d.maskiner.length),
});
const rader: TimerRadTabellRad<D>[] = [
  { kind: "overskrift", nokkel: "o", innhold: "Prosjekt A" },
  linje("b", { navn: "Berit", timer: 2, maskiner: ["Graver", "Dumper"] }),
  linje("x", { navn: null, timer: 1, maskiner: [] }),
  linje("a", { navn: "Anne", timer: 3, maskiner: [] }),
  { kind: "sum", nokkel: "s", celle: (k) => (k === "timer" ? "6" : ""), sterk: true },
];
const celle = (k: string, d: D, under: number) =>
  k === "ansatt" ? (under === 0 ? d.navn : null) : k === "timer" ? (under === 0 ? String(d.timer) : null) : k === "maskin" ? d.maskiner[under] ?? null : null;

afterEach(cleanup);

const linjeTekst = (c: HTMLElement) =>
  Array.from(c.querySelectorAll("[data-linje]")).map((e) => e.getAttribute("data-linje"));

describe("T50 — sortering gjelder besøket: stigende, synkende, kortrekkefølge", () => {
  it("klikk i hodet sorterer linjene og tar bort oversikts- og sumrader; tredje klikk gir kortrekkefølgen", () => {
    const { container, getByText, queryByText } = render(
      <TimerRadTabell kolonner={["ansatt", "timer"]} rader={rader} celle={celle}
        sorterVerdi={(k, d) => (k === "ansatt" ? d.navn : d.timer)} />,
    );
    expect(linjeTekst(container)).toEqual(["b", "x", "a"]);
    fireEvent.click(getByText("timer.eksport.kolAnsatt"));
    // Tom verdi står sist i begge retninger.
    expect(linjeTekst(container)).toEqual(["a", "b", "x"]);
    expect(queryByText("Prosjekt A")).toBeNull();
    expect(container.querySelector("svg path")?.getAttribute("d")).toBe("M18 15l-6-6-6 6");
    fireEvent.click(getByText("timer.eksport.kolAnsatt"));
    expect(linjeTekst(container)).toEqual(["b", "a", "x"]);
    fireEvent.click(getByText("timer.eksport.kolAnsatt"));
    expect(linjeTekst(container)).toEqual(["b", "x", "a"]);
    expect(getByText("Prosjekt A")).toBeTruthy();
  });

  it("uten sorterVerdi er det ingen sortering og ingen pil (rapporten, R19)", () => {
    const { container, getByText } = render(<TimerRadTabell kolonner={["ansatt"]} rader={rader} celle={celle} />);
    fireEvent.click(getByText("timer.eksport.kolAnsatt"));
    expect(linjeTekst(container)).toEqual(["b", "x", "a"]);
    expect(container.querySelector("svg path")).toBeNull();
  });
});

describe("T48 — bredden dras i hodet og dratt bredde vinner", () => {
  it("dragning gir ny bredde til kalleren", () => {
    let lagret: Record<string, number> | null = null;
    const { container } = render(
      <TimerRadTabell kolonner={["ansatt", "timer"]} rader={rader} celle={celle}
        bredder={{ timer: 90 }} onBreddeEndring={(b) => { lagret = b; }} />,
    );
    const hode = container.querySelector('[data-kolonne="ansatt"]') as HTMLElement;
    Object.defineProperty(hode, "offsetWidth", { value: 120 });
    fireEvent.mouseDown(hode.querySelector("div.cursor-col-resize") as HTMLElement, { clientX: 100 });
    fireEvent.mouseMove(document, { clientX: 160 });
    fireEvent.mouseUp(document);
    expect(lagret).toEqual({ timer: 90, ansatt: 180 });
  });

  it("lagret bredde står i grid-malen; uten lagring finnes ikke håndtaket", () => {
    const { container } = render(
      <TimerRadTabell kolonner={["ansatt", "timer"]} rader={rader} celle={celle} bredder={{ ansatt: 333 }} />,
    );
    const hode = container.querySelector(".sticky.top-0") as HTMLElement;
    expect(hode.style.gridTemplateColumns.split(" ")[0]).toBe("333px");
    expect(container.querySelector("div.cursor-col-resize")).toBeNull();
  });
});

describe("R22/R25 — faste kanter og skillet mellom linjer", () => {
  const props = {
    kolonner: ["ansatt", "maskin", "timer"] as const,
    rader,
    celle,
    venstre: { bredde: 40, celle: (d: D) => <input type="checkbox" aria-label={`velg ${d.navn}`} /> },
    hoyre: { bredde: 120, celle: (d: D) => <button>✓ {d.navn}</button> },
  };

  it("venstre- og høyrekolonnen står fast og spenner over alle tekstlinjene, én gang pr. linje", () => {
    const { container, getAllByRole } = render(<TimerRadTabell {...props} kolonner={[...props.kolonner]} />);
    const berit = container.querySelector('[data-linje="b"]') as HTMLElement;
    expect(berit.style.gridTemplateRows).toBe("repeat(2, auto)");
    const venstre = berit.firstElementChild as HTMLElement;
    const hoyre = berit.lastElementChild as HTMLElement;
    expect(venstre.style.position).toBe("sticky");
    expect(venstre.style.left).toBe("0px");
    expect(venstre.style.gridRow).toBe("1 / span 2");
    expect(venstre.className).toContain("border-l-4");
    expect(hoyre.style.position).toBe("sticky");
    expect(hoyre.style.right).toBe("0px");
    expect(hoyre.style.gridRow).toBe("1 / span 2");
    // Én avkrysning og én knapp pr. linje, ikke pr. tekstlinje.
    expect(getAllByRole("checkbox")).toHaveLength(3);
    expect(getAllByRole("button", { name: /✓/ })).toHaveLength(3);
  });

  it("underlinjene viser maskin nr. 1 og 2; øvrige celler er tomme på underlinja", () => {
    const { container } = render(<TimerRadTabell {...props} kolonner={[...props.kolonner]} />);
    const berit = container.querySelector('[data-linje="b"]') as HTMLElement;
    const pa = (rad: number) =>
      (Array.from(berit.children) as HTMLElement[])
        .filter((e) => e.style.gridRow === String(rad))
        .map((e) => e.textContent);
    expect(pa(1)).toEqual(["Berit", "Graver", "2"]);
    expect(pa(2)).toEqual(["", "Dumper", ""]);
  });

  it("bakgrunnen veksler pr. linje og skillestreken står på linja, ikke på underlinjene", () => {
    const { container } = render(<TimerRadTabell {...props} kolonner={[...props.kolonner]} />);
    const l = (n: string) => container.querySelector(`[data-linje="${n}"]`) as HTMLElement;
    expect(l("b").className).toContain("bg-white");
    expect(l("x").className).toContain("bg-gray-50");
    expect(l("a").className).toContain("bg-white");
    for (const n of ["b", "x", "a"]) expect(l(n).className).toContain("border-b");
    const celler = Array.from(l("b").children) as HTMLElement[];
    for (const c of celler) expect(c.className).not.toMatch(/(^|\s)border-[bt](\s|$|-\d)/);
  });
});

describe("T47/R19 — rapportens Detaljer bruker samme tabell og kolonneliste", () => {
  const rot = resolve(__dirname, "..");
  const td = readFileSync(resolve(rot, "components/timer/TimerRapportDetaljer.tsx"), "utf8");
  const side = readFileSync(resolve(rot, "app/dashbord/firma/timer/rapport/page.tsx"), "utf8");

  it("Detaljer tegnes av TimerRadTabell, uten egen grid eller egne overskrifter", () => {
    expect(td).toMatch(/<TimerRadTabell\b/);
    expect(td).not.toMatch(/useVirtualizer|KOL_META|kolTekst/);
  });

  it("rapporten har verken sortering eller kolonnefilter, men bredde og flytting", () => {
    const kall = td.slice(td.indexOf("<TimerRadTabell"), td.indexOf("/>", td.indexOf("<TimerRadTabell")));
    expect(kall).not.toMatch(/sorterVerdi|filter=/);
    expect(kall).toMatch(/onBreddeEndring=/);
    expect(kall).toMatch(/onRekkefolgeEndring=/);
    expect(td).toMatch(/liste: "timer-rapport-detaljer"/);
  });

  it("flytting i hodet skriver malens kolonnevalg — samme som «Velg parameter»", () => {
    expect(side).toMatch(/<TimerRapportDetaljer[\s\S]*?onKolonneRekkefolge=\{setValgteKolonner\}/);
  });
});

/* ------------------------------------------------------------------ */
/*  w5b (B14 A) — blokkvisningen er valgfri; timerapporten står urørt   */
/* ------------------------------------------------------------------ */

describe("w5b — vakttest: uten blokk tegnes tabellen nøyaktig som før (timerapporten)", () => {
  // Klassene sammenlignes uten hensyn til mellomrom; alt annet i DOM-en er likt tegn for tegn.
  // Øyeblikksbildet er laget med TimerRadTabell fra develop @ e8ed2d6e (før w5b).
  const normaliser = (html: string) => html.replace(/class="([^"]*)"/g, (_m, c: string) => `class="${c.trim().split(/\s+/).join(" ")}"`);
  const props = {
    kolonner: ["ansatt", "maskin", "timer"] as const,
    rader,
    celle,
    venstre: { bredde: 40, celle: (d: D) => <input type="checkbox" aria-label={`velg ${d.navn}`} /> },
    hoyre: { bredde: 120, celle: (d: D) => <button>✓ {d.navn}</button> },
    innrykk: (k: string, d: D) => k === "ansatt" && d.navn === null,
  };

  it("overskrift, linjer med underlinjer og sumrad gir samme DOM som før w5b", () => {
    const { container } = render(<TimerRadTabell {...props} kolonner={[...props.kolonner]} />);
    expect(normaliser(container.innerHTML)).toMatchSnapshot();
  });

  it("rapportens Detaljer sender ingen av de nye radfeltene", () => {
    const td = readFileSync(resolve(__dirname, "../components/timer/TimerRapportDetaljer.tsx"), "utf8");
    expect(td).not.toMatch(/\bblokk\b|\bvariant:|\bskjul\b/);
  });
});

describe("w5b — blokkvisningen", () => {
  const blokkRader: TimerRadTabellRad<D>[] = [
    { kind: "sum", nokkel: "d", variant: "dag", blokk: { kant: "border-blue-700" }, celle: (k) => (k === "ansatt" ? "Dag" : "") },
    { kind: "linje", nokkel: "b", data: { navn: "Berit", timer: 2, maskiner: [] }, underlinjer: 1, blokk: { kant: "border-blue-400" }, skjul: ["ansatt"] },
    { kind: "linje", nokkel: "a", data: { navn: "Anne", timer: 3, maskiner: [] }, underlinjer: 1, blokk: { kant: "border-amber-500", slutt: true }, skjul: ["ansatt"] },
  ];
  const vis = (sorter = false) =>
    render(
      <TimerRadTabell kolonner={["ansatt", "timer"]} rader={blokkRader} celle={celle}
        venstre={{ bredde: 40, celle: () => null }} hoyre={{ bredde: 80, celle: () => null }}
        sorterVerdi={sorter ? (k, d) => (k === "ansatt" ? d.navn : d.timer) : undefined} />,
    );

  it("kantfargen står på linja, linjene veksler ikke, og luften kommer etter siste rad", () => {
    const { container } = vis();
    const l = (n: string) => container.querySelector(`[data-linje="${n}"]`) as HTMLElement;
    expect((l("b").firstElementChild as HTMLElement).className).toContain("border-blue-400");
    expect((l("a").firstElementChild as HTMLElement).className).toContain("border-amber-500");
    expect(l("a").className).toContain("bg-white");
    const slutt = container.querySelectorAll("[data-blokk-slutt]");
    expect(slutt).toHaveLength(1);
    expect(slutt[0]!.className).toContain("pb-3");
    expect(slutt[0]!.querySelector('[data-linje="a"]')).toBeTruthy();
    expect((container.querySelector('[data-rad="dag"]') as HTMLElement).className).toContain("bg-blue-50");
  });

  it("skjulte kolonner står tomme i blokka og vises igjen når tabellen sorteres", () => {
    const { container, getByText } = vis(true);
    const l = (n: string) => container.querySelector(`[data-linje="${n}"]`) as HTMLElement;
    expect(l("b").textContent).not.toContain("Berit");
    fireEvent.click(getByText("timer.eksport.kolTimer"));
    expect(container.querySelector('[data-rad="dag"]')).toBeNull();
    expect(l("b").textContent).toContain("Berit");
  });
});

describe("Runde 30 funn 2 — virtuelle rader plasseres med top, ikke transform", () => {
  // En `transform` på raden gjør den til containing block for `position: fixed`: prosjektnedtrekket
  // (`SokbarNedtrekk` → `useFlytendeListe`) i attestantens åpnede kort havnet langt fra knappen.
  it("🔴 ingen rad (heller ikke panelraden) har transform; top = radens start", () => {
    const medPanel: TimerRadTabellRad<D>[] = [
      ...rader,
      { kind: "panel", nokkel: "p", innhold: <span>panel</span> } as TimerRadTabellRad<D>,
    ];
    const { container } = render(<TimerRadTabell kolonner={["ansatt", "timer"]} rader={medPanel} celle={celle} />);
    const plasserte = Array.from(container.querySelectorAll<HTMLElement>("[data-index]"));
    expect(plasserte.length).toBe(medPanel.length);
    for (const el of plasserte) {
      expect(el.style.transform, `rad ${el.getAttribute("data-index")}`).toBe("");
      expect(el.style.top).toBe(`${Number(el.getAttribute("data-index")) * 30}px`);
    }
  });
});

import { SokbarNedtrekk } from "@/components/timer/SokbarNedtrekk";

describe("Runde 30 funn 2 — prosjektnedtrekket i et åpnet kort ligger inntil knappen", () => {
  // Kenneth: «muspeker klikker i ruten for prosjekt -> ned til høyre dukket nedtreksmenyen opp»
  // (lista under knappen); testagenten: lista over knappen, 249 px til høyre. Felles årsak: lista
  // (`fixed`, viewport-koordinater) lå i en rad med `transform`, så koordinatene ble regnet fra
  // radens boks. Vakten: lista er venstrejustert mot knappen, rett under eller rett over, og ingen
  // forelder mellom lista og tabellen gjør seg til containing block.
  const prosjekter = ["P1", "P2", "P3", "P4", "P5", "P6", "P7"];
  function aapne(knapp: { top: number; bottom: number }) {
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 1031 });
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1975 });
    const panel = (
      <SokbarNedtrekk aria-label="Prosjekt" value="P1" onChange={() => {}} className="w-40">
        {prosjekter.map((p) => <option key={p} value={p}>{p}</option>)}
      </SokbarNedtrekk>
    );
    const medPanel: TimerRadTabellRad<D>[] = [
      ...rader,
      { kind: "panel", nokkel: "p", innhold: panel } as TimerRadTabellRad<D>,
    ];
    const r = render(<TimerRadTabell kolonner={["ansatt", "timer"]} rader={medPanel} celle={celle} />);
    const k = r.container.querySelector('[role="combobox"]') as HTMLElement;
    k.getBoundingClientRect = () =>
      ({ top: knapp.top, bottom: knapp.bottom, left: 1227, right: 1360, width: 133, height: knapp.bottom - knapp.top, x: 1227, y: knapp.top, toJSON: () => ({}) }) as DOMRect;
    fireEvent.click(k);
    const liste = r.container.querySelector("[data-flytende-liste]") as HTMLElement;
    expect(liste, "lista åpnet ikke").not.toBeNull();
    return { liste, rot: r.container };
  }
  function ingenContainingBlock(liste: HTMLElement, rot: HTMLElement) {
    for (let el = liste.parentElement; el && el !== rot; el = el.parentElement) {
      const cs = getComputedStyle(el);
      for (const egenskap of ["transform", "filter", "perspective", "will-change", "contain"] as const) {
        const v = cs.getPropertyValue(egenskap) || el.style.getPropertyValue(egenskap);
        expect(v === "" || v === "none" || v === "auto", `${egenskap}: ${v} på ${el.className}`).toBe(true);
      }
    }
  }

  it("🔴 Kenneths tilfelle: plass under → lista rett under knappen, venstrejustert", () => {
    const { liste, rot } = aapne({ top: 300, bottom: 329 });
    expect(liste.style.left).toBe("1227px");
    expect(liste.style.top).toBe("333px");
    expect(liste.style.bottom).toBe("");
    ingenContainingBlock(liste, rot);
  });

  it("🔴 testagentens tilfelle: lite plass under → lista rett over knappen, venstrejustert", () => {
    const { liste, rot } = aapne({ top: 801, bottom: 830 });
    expect(liste.style.left).toBe("1227px");
    expect(liste.style.bottom).toBe(`${1031 - 801 + 4}px`);
    expect(liste.style.top).toBe("");
    ingenContainingBlock(liste, rot);
  });
});

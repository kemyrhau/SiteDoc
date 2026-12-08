"use client";

/** «Del opp»-familien: kort A og B side om side (rullefelt når bredden ikke rekker), med merket. */
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { ParRolle } from "./useDelOppPar";

/** Siderammens padding (`p-6`) — paret som bryter ut, holder samme marg mot kantene. */
const RAMME_PADDING = 24;

/**
 * Runde 23 funn 7 (Kenneth: «etter «Del opp» i dagskortet er bare paret i full bredde»): siden står i
 * smal kolonne, og paret bryter ut til hele bredden. Rammen er `[data-side-ramme]` (sidens kolonne);
 * paret får venstre kant ved kolonnens innhold og høyre kant ved foreldrenes høyre kant minus
 * padding. Måles med ResizeObserver; uten mål (jsdom, 0 px) står paret i kolonnen som før.
 */
function useBrytUt(aktiv: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const [stil, setStil] = useState<CSSProperties>({});
  useLayoutEffect(() => {
    if (!aktiv) return;
    const el = ref.current;
    const ramme = el?.closest<HTMLElement>("[data-side-ramme]");
    const ytre = ramme?.parentElement;
    if (!el || !ramme || !ytre) return;
    const maal = () => {
      const r = ramme.getBoundingClientRect();
      const y = ytre.getBoundingClientRect();
      const e = el.getBoundingClientRect();
      // Kantens naturlige plass: margen som alt er satt, trekkes fra (ellers svinger målingen).
      const naturlig = e.left - (parseFloat(getComputedStyle(el).marginLeft) || 0);
      const venstre = r.left + RAMME_PADDING;
      const bredde = Math.round(y.right - RAMME_PADDING - venstre);
      if (bredde <= 0 || e.width <= 0) return setStil((f) => (Object.keys(f).length === 0 ? f : {}));
      const marginLeft = Math.round(venstre - naturlig);
      setStil((f) => (f.marginLeft === marginLeft && f.width === bredde ? f : { marginLeft, width: bredde }));
    };
    maal();
    const obs = typeof ResizeObserver !== "undefined" ? new ResizeObserver(maal) : null;
    obs?.observe(ytre);
    obs?.observe(el);
    window.addEventListener("resize", maal);
    return () => {
      obs?.disconnect();
      window.removeEventListener("resize", maal);
    };
  }, [aktiv]);
  return { ref, stil };
}

/**
 * Runde 23 funn 9A (Kenneth: «rullefeltet står fast nederst i vinduet»): parets eget rullefelt er
 * skjult, og et speilet rullefelt står `sticky` nederst i rulleflaten så lenge paret er synlig.
 * Runde 47 steg 3 (2026-12-08): `bottom: 0`, ikke `--sitedoc-bunn-dekket` — rulleflaten er
 * dashbordets `<main>`, som testpanelet alt har krympet (`.h-screen`); variabelen løftet feltet to
 * ganger, midt i kortene. Uten panel er variabelen 0, så feltet står der det sto. Det vises bare når paret er bredere enn plassen;
 * de to synkroniseres begge veier.
 */
function useFastRullefelt() {
  const parRef = useRef<HTMLDivElement>(null);
  const feltRef = useRef<HTMLDivElement>(null);
  const [innhold, setInnhold] = useState(0);
  const [synlig, setSynlig] = useState(false);
  useLayoutEffect(() => {
    const par = parRef.current;
    if (!par) return;
    const maal = () => {
      setInnhold(par.scrollWidth);
      setSynlig(par.scrollWidth > par.clientWidth + 1);
    };
    maal();
    const obs = typeof ResizeObserver !== "undefined" ? new ResizeObserver(maal) : null;
    obs?.observe(par);
    for (const barn of Array.from(par.children)) obs?.observe(barn);
    return () => obs?.disconnect();
  }, []);
  const fraPar = () => {
    if (feltRef.current && parRef.current && feltRef.current.scrollLeft !== parRef.current.scrollLeft) feltRef.current.scrollLeft = parRef.current.scrollLeft;
  };
  const fraFelt = () => {
    if (feltRef.current && parRef.current && parRef.current.scrollLeft !== feltRef.current.scrollLeft) parRef.current.scrollLeft = feltRef.current.scrollLeft;
  };
  return { parRef, feltRef, innhold, synlig, fraPar, fraFelt };
}

/**
 * Runde 22 (c2), RETUR (Kenneth steg 8: vinduet «må være dynamisk med rullefelt»): ett rutenett for
 * paret overalt — A og B alltid side om side, hvert kort minst 632 px. Er det plass, fyller paret
 * bredden (`1fr`); rekker den ikke, ruller paret vannrett (`overflow-x-auto`), B brytes aldri under A.
 * `merke` er data-attributtet inngangen leter etter. `brytUt`: paret går ut av sidens smale kolonne
 * (dagskortet, funn 7). Rullefeltet står fast nederst i vinduet (funn 9A).
 */
export function DelOppKortPar({ kortA, kortB, merke = "data-del-par", className = "", brytUt = false }: {
  kortA: ReactNode;
  kortB: ReactNode;
  merke?: "data-del-par" | "data-kort-par";
  className?: string;
  brytUt?: boolean;
}) {
  const ut = useBrytUt(brytUt);
  const rull = useFastRullefelt();
  return (
    <div ref={ut.ref} style={ut.stil} {...(brytUt ? { "data-par-bryter-ut": "" } : {})}>
      <div
        {...{ [merke]: "" }}
        ref={rull.parRef}
        onScroll={rull.fraPar}
        className={`grid gap-3 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${className}`}
        style={{ gridTemplateColumns: "repeat(2, minmax(632px, 1fr))" }}
      >
        {kortA}
        {kortB}
      </div>
      <div
        data-par-rullefelt=""
        ref={rull.feltRef}
        onScroll={rull.fraFelt}
        aria-hidden="true"
        className={`sticky z-10 overflow-x-auto bg-white/90 ${rull.synlig ? "" : "hidden"}`}
        style={{ bottom: 0, minHeight: 12 }}
      >
        <div style={{ width: rull.innhold, height: 1 }} />
      </div>
    </div>
  );
}

/** Merket «Kort A» / «Kort B» øverst i kortet. */
export function KortRolleMerke({ rolle }: { rolle: ParRolle }) {
  const { t } = useTranslation();
  return (
    <p data-par-rolle={rolle} className="text-xs font-semibold uppercase tracking-wide text-blue-700">
      {t(rolle === "a" ? "timer.attestering.registrering.kortA" : "timer.attestering.registrering.kortB")}
    </p>
  );
}

/**
 * Låst dag (Kenneth 2026-12-02: «jeg hadde foretrukket at de fikk et merke som kun er synlig i UI
 * når dagen åpnes, gjerne A og B»): kortene står etter hverandre som vanlige kort, med et lite
 * «Kort A»/«Kort B»-merke (samme ord som utkastet). Ingen side om side, ingen knapper.
 */
export function LaastParMerke({ rolle }: { rolle: ParRolle }) {
  const { t } = useTranslation();
  return (
    <span data-laast-par={rolle} className="shrink-0 rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700">
      {t(rolle === "a" ? "timer.attestering.registrering.kortA" : "timer.attestering.registrering.kortB")}
    </span>
  );
}

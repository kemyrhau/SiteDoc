"use client";
/* eslint-disable i18next/no-literal-string -- utviklerverktøy som aldri bygges inn i prod; faste norske strenger etter ordre 2026-11-27 pkt 5 */

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { PunktVisning, Resyme, type Markør } from "./Gjennomgang";
import { Markering } from "./Markering";
import { FARGER, TegneLag, useTegning, VERKTØY, type Farge, type Verktøy } from "./Tegning";
import {
  aktivtKontrollpunkt,
  aktivtSteg,
  erGjennomgang,
  kanNeste,
  samletMerknad,
  sjekkNå,
  type Post,
  type PunktMerknad,
  type Runde,
  type Sjekk,
  type Steg,
  type Vurdering,
} from "./schema";
import { useVert } from "./Vert";

/**
 * Teksten på lenken til stegets `startUrl` (Kenneth 2026-11-29 «Gå til start -> gå til start ->
 * betyr det steg 1? eller start dette steget på nytt?»). Sier at den åpner siden steget starter
 * på — ikke steg 1, og ikke at steget startes (det gjør agenten selv).
 */
export const START_TEKST = "Åpne stegets startside";

/**
 * Testpanel — fast rute nederst på lokal testflate (lokal-dev.md § 7). Utviklerverktøy,
 * bygges aldri inn i prod (se TestpanelPort), derfor faste norske strenger uten i18n.
 */

export const HØYDE_ÅPEN = 260;
/**
 * Minste ekstra høyde mens «Sjekk nå»-boksen vises (60 px boks med én linje + 8 px luft over). Boksen
 * vokser med antall linjer, og panelet vokser like mye (målt høyde + 8 px). Kenneth 2026-12-12: «jeg
 * klarer ikke å tolke om handlingen ble som forventet eller om det er avvik» — SJEKK har én linje pr.
 * forventning (Forventet → Fikk → ✓/✗), så linjeskiftene vises og hele teksten står. Runde 58, Kenneth 2026-12-11:
 * «radene er minimert slik at jeg ikke kan klikke inn i tekstboks når agenten melder Sjekk nå» — målt
 * i lokaltest: boksen tok høyden fra feltene, merknad og forbedring var 10 px. Panelet vokser med
 * boksen, så steget har samme plass som uten den.
 */
export const HØYDE_SJEKK = 68;
/**
 * Feltraden (Merknad + Forbedring under hverandre, full panelbredde, to linjer hver). Kenneth 2026-12-11:
 * «vinduet er så smalt at jeg ikke ser hva jeg skriver» og «kanskje det er en fordel om feltene blir
 * bredere istedenfor høyere». Målt i lokaltest: feltene sto i høyrekolonnen (`w-80`, 320 px) og ble
 * klemt til 41 px (10 px ved «Sjekk nå»). Raden tar 116 px; knappene som står igjen i høyrekolonnen
 * trenger 128 px. Panelet blir derfor bare 20 px høyere (280 px), pluss det feltene vokser med teksten.
 */
export const HØYDE_FELT = 20;
/** Høyden på et felt med to linjer (2 × 20 px + luft og kant). Vekst over dette legges på panelet. */
export const FELT_GRUNN = 50;
/** Et felt vokser med teksten opp til så mange px; deretter ruller feltet selv. */
export const FELT_MAKS = 130;
const HØYDE_MINIMERT = 32;
/**
 * Åpent panel er maks 1/3 av vindushøyden (`33vh`); over det ruller innholdet under topplinja. Resymeet
 * i gjennomgang fyller taket. Kenneth 2026-12-14: «Testvinduet tar for stor plass. … jeg kan ikke scrolle
 * vinduet å se hva testen mener» (målt: ca. 45 % av høyden med halve vinduet som tak).
 */
export const PANEL_ANDEL = 0.33;
/** Taket i px (samme som `33vh`, rundet ned). */
export function panelTak(vindushøyde: number): number {
  return Math.floor(vindushøyde * PANEL_ANDEL);
}
/** Luft over og under punktet i innholdsfeltet (p-3 = 12 px + 12 px). */
const PUNKT_LUFT = 24;
// 500 ms: agenten skriver `markering`, venter 2 s og klikker — markeringen skal stå synlig ≥ 1,5 s.
const POLL_MS = 500;
const MINIMERT_NØKKEL = "sitedoc-testpanel-minimert";
const KLADD_PREFIKS = "sitedoc-testpanel-kladd:";

/**
 * Fanenøkkel (Kenneth 2026-12-06: «det er et problem at testpanelet vises på andre sider enn der
 * agenten jobber»). Agenten setter runde-filas `fane` i sessionStorage i sin egen fane; nøkkelen
 * gjelder bare den fanen og står gjennom navigering i den. Har runden `fane`, viser bare den fanen
 * panelet (og «▶ TEST » i tittelen); andre faner viser én linje uten knapper og sender ingen POST.
 */
export const FANE_NØKKEL = "sitedoc-testpanel-fane";
export const FANE_PREFIKS = "▶ TEST ";
export const FREMMED_FANE_TEKST = "Testen kjører i fanen merket ▶ TEST";

function lesFane(): string | null {
  try {
    return window.sessionStorage.getItem(FANE_NØKKEL);
  } catch {
    return null;
  }
}

/** Holder «▶ TEST » foran tittelen så lenge fanen er agentens; Next bytter tittel ved navigering. */
function useTittelPrefiks(på: boolean) {
  useEffect(() => {
    if (!på) return;
    const sett = () => {
      if (!document.title.startsWith(FANE_PREFIKS)) document.title = `${FANE_PREFIKS}${document.title}`;
    };
    sett();
    const mo = typeof MutationObserver === "undefined" ? null : new MutationObserver(sett);
    mo?.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => {
      mo?.disconnect();
      if (document.title.startsWith(FANE_PREFIKS)) document.title = document.title.slice(FANE_PREFIKS.length);
    };
  }, [på]);
}

// Krymper sider låst til skjermhøyden (f.eks. dashbord-layouten) mens panelet er montert.
const BUNNMARG_CSS = `
html[data-testpanel] body { padding-bottom: var(--testpanel-h); }
html[data-testpanel] .h-screen { height: calc(100vh - var(--testpanel-h)); }
html[data-testpanel] .min-h-screen { min-height: calc(100vh - var(--testpanel-h)); }
html[data-testpanel] dialog:modal {
  bottom: var(--testpanel-h);
  max-height: calc(100vh - var(--testpanel-h) - 2em - 6px);
}
html[data-testpanel] .fixed.inset-0 { bottom: var(--testpanel-h); }
`;
// .fixed.inset-0 (Kenneth runde 39 funn A): overlegg som bildevisningen dekker hele viewporten og
// får ikke body-marg — bunnen løftes over panelet, så knapperaden (Annoter/Slett) ikke skjules.
// dialog:modal (Kenneth 2026-11-27: «modalen er så lang at den ligger bak testpanelet»):
// top layer sentreres mot hele viewporten (UA inset 0). Bunnen løftes over panelet og høyden
// kappes, så vinduet ruller inni (UA overflow: auto) og Lagre kan nås.

function lesMinimert(): boolean {
  try {
    return window.localStorage.getItem(MINIMERT_NØKKEL) === "1";
  } catch {
    return false;
  }
}

function skrivMinimert(v: boolean) {
  try {
    window.localStorage.setItem(MINIMERT_NØKKEL, v ? "1" : "0");
  } catch {
    // Lagring utilgjengelig — panelet virker uten.
  }
}

/**
 * Kladd = det Kenneth har valgt og skrevet, men ikke lagret (Kenneth 2026-11-28: «Mine kommentarer
 * som jeg legger inn i merknad forsvinner mens jeg driver å tester forskjellige ting»). Målt
 * rotårsak: feltene lå bare i React-tilstand, og en full omlasting tømte dem — bytte av bruker
 * (impersonering start/stopp setter `window.location.href`), Cmd+Shift+R eller dev-serverens
 * omlasting. Kladden lagres derfor pr. runde, hash og steg i localStorage og leses inn igjen.
 * Den slettes først når Neste er lagret. `punkter` = gjennomgangens kommentar pr. punkt (nøkkel = punktets
 * 1-baserte nummer i steget); tom utenfor gjennomgang.
 */
type Kladd = { vurdering: Vurdering | null; merknad: string; forbedring: string; punkter: Record<string, string> };
const TOM_KLADD: Kladd = { vurdering: null, merknad: "", forbedring: "", punkter: {} };

function lesPunkter(v: unknown): Record<string, string> {
  if (!v || typeof v !== "object") return {};
  return Object.fromEntries(Object.entries(v).filter((e): e is [string, string] => typeof e[1] === "string"));
}

export function kladdNøkkel(runde: Pick<Runde, "runde" | "hash">, nr: number): string {
  return `${KLADD_PREFIKS}${runde.runde}:${runde.hash}:${nr}`;
}

function lesKladd(nøkkel: string): Kladd {
  try {
    const rå = window.localStorage.getItem(nøkkel);
    if (!rå) return TOM_KLADD;
    const k = JSON.parse(rå) as Partial<Kladd>;
    return {
      vurdering: k.vurdering === "godkjent" || k.vurdering === "avvik" ? k.vurdering : null,
      merknad: typeof k.merknad === "string" ? k.merknad : "",
      forbedring: typeof k.forbedring === "string" ? k.forbedring : "",
      punkter: lesPunkter(k.punkter),
    };
  } catch {
    return TOM_KLADD;
  }
}

/**
 * Visningen i fanen (POST 2026-12-16 (2), Kenneth: «jeg ser først #1, etterpå går jeg til vis før #2, gikk
 * tilbake til #3(1) -> da var N1 endret til visning #3 uten at jeg ville det»). Rotårsak (målt i lokaltestens
 * `.next/trace`): lokaltest fikk ny testpanel-kode 11:11:22; Fast Refresh godtar ikke testpanel-modulene
 * («Markering.tsx is not accepted») og laster åpne faner helt på nytt (`client-full-reload` 11:11:33 og 11:11:42).
 * Punktet og steget lå bare i React-tilstand, så panelet sto på resymeet etter omlastingen. Visningen lagres
 * derfor pr. fane og runde i sessionStorage og leses inn igjen; en gjenopprettet visning flytter ikke siden.
 */
export const VISNING_PREFIKS = "sitedoc-testpanel-visning:";
type Visning = { markør: Markør | null; visNr: number | null };

function lesVisning(rundeId: string): Visning {
  try {
    const rå = window.sessionStorage.getItem(`${VISNING_PREFIKS}${rundeId}`);
    if (!rå) return { markør: null, visNr: null };
    const v = JSON.parse(rå) as { markør?: unknown; visNr?: unknown };
    const m = v.markør as { nr?: unknown; i?: unknown } | null | undefined;
    const markør =
      m && Number.isInteger(m.nr) && Number.isInteger(m.i) && (m.i as number) >= -1
        ? { nr: m.nr as number, i: m.i as number }
        : null;
    const visNr = Number.isInteger(v.visNr) ? (v.visNr as number) : null;
    return { markør, visNr };
  } catch {
    return { markør: null, visNr: null };
  }
}

function skrivVisning(rundeId: string, v: Visning) {
  try {
    window.sessionStorage.setItem(`${VISNING_PREFIKS}${rundeId}`, JSON.stringify(v));
  } catch {
    // Lagring utilgjengelig — visningen virker, men overlever ikke omlasting.
  }
}

function skrivKladd(nøkkel: string, k: Kladd) {
  try {
    const tom = k.vurdering === null && k.merknad === "" && k.forbedring === "" && Object.values(k.punkter).every((v) => v === "");
    if (tom) window.localStorage.removeItem(nøkkel);
    else window.localStorage.setItem(nøkkel, JSON.stringify(k));
  } catch {
    // Lagring utilgjengelig — feltene virker, men overlever ikke omlasting.
  }
}

export function Testpanel() {
  const [runde, setRunde] = useState<Runde | null>(null);
  const [feil, setFeil] = useState<string | null>(null);
  const [minimert, setMinimert] = useState(false);
  const [kladd, setKladd] = useState<Kladd>(TOM_KLADD);
  // «Åpne stegets startside» trykket: vis `startMarkering` (rammen rundt det Kenneth skal klikke først).
  const [visStart, setVisStart] = useState(false);
  const { vurdering, merknad, forbedring } = kladd;
  const [sender, setSender] = useState(false);
  const [tegn, setTegn] = useState(false);
  const [verktøy, setVerktøy] = useState<Verktøy>("pil");
  const [farge, setFarge] = useState<Farge>(FARGER[0].hex);
  const tegning = useTegning();
  const tegnAv = useCallback(() => setTegn(false), []);
  // Flyttes inn i åpent SiteDoc-vindu, ellers er panelet inert (Vert.ts).
  const vert = useVert();
  // Leses på nytt ved hver henting: agenten setter nøkkelen etter at panelet er lastet.
  const [minFane, setMinFane] = useState<string | null>(null);

  const hent = useCallback(async () => {
    setMinFane(lesFane());
    try {
      const svar = await fetch("/api/testpanel", { cache: "no-store" });
      const data = (await svar.json()) as { runde?: Runde | null; feil?: string };
      if (!svar.ok) {
        setFeil(data.feil ?? `HTTP ${svar.status}`);
        return;
      }
      setFeil(null);
      setRunde(data.runde ?? null);
    } catch (e) {
      setFeil(String(e));
    }
  }, []);

  useEffect(() => {
    setMinimert(lesMinimert());
    void hent();
    const id = window.setInterval(() => void hent(), POLL_MS);
    return () => window.clearInterval(id);
  }, [hent]);

  // Runden har `fane` og nøkkelen i denne fanen mangler eller er en annen.
  const fremmed = !!runde?.fane && runde.fane !== minFane;
  useTittelPrefiks(!!runde?.fane && runde.fane === minFane);
  const steg = runde ? aktivtSteg(runde) : null;

  // Bla i stegene (Kenneth 2026-12-02: «bla frem og tilbake i agentens teststeg for å analysere hva
  // som skjedde. pil frem og pil tilbake»). Kun visning: ingen POST, status og kladd røres ikke.
  // `null` = følg aktivt steg som før.
  const [visNr, setVisNr] = useState<number | null>(null);
  const rundeId = runde ? `${runde.runde}:${runde.hash}` : null;
  const sortert = runde ? [...runde.steg].sort((a, b) => a.nr - b.nr) : [];
  const visteSteg = visNr === null ? null : (sortert.find((s) => s.nr === visNr && s.nr !== steg?.nr) ?? null);

  // Gjennomgang (Kenneth 2026-12-13, se Gjennomgang.tsx): agenten har kjørt runden og skrevet `gjennomgang[]`.
  // `markør` null = resymé; ellers punktet som vises. ‹ › og Neste flytter markøren punkt for punkt.
  const gj = erGjennomgang(runde);
  const [markør, setMarkørRå] = useState<Markør | null>(null);
  // Klikk flytter siden med punktet («siden følger punktet»); en gjenopprettet visning gjør det ikke.
  const [følg, setFølg] = useState(false);
  const setMarkør = useCallback((m: Markør | null) => {
    setFølg(true);
    setMarkørRå(m);
  }, []);
  // Ny runde: les visningen fanen hadde (tom for en ny runde). Skriv først når den er lest, ellers
  // overskrives den lagrede visningen med den forrige rundens i samme flush.
  const [lestFor, setLestFor] = useState<string | null>(null);
  useEffect(() => {
    const v = rundeId ? lesVisning(rundeId) : { markør: null, visNr: null };
    setMarkørRå(v.markør);
    setVisNr(v.visNr);
    setFølg(false);
    setLestFor(rundeId);
  }, [rundeId]);
  useEffect(() => {
    if (rundeId && lestFor === rundeId) skrivVisning(rundeId, { markør, visNr });
  }, [rundeId, lestFor, markør, visNr]);
  // Et steg uten punkter (agenten skrev ingen `gjennomgang[]`) får én plass med `i: -1` = vanlig stegvisning,
  // så det kan vurderes og lagres som i dag (Kontrollør RETUR 1 V1: ellers stopper runden på det steget).
  const alle: Markør[] = gj
    ? sortert.flatMap((s) =>
        (s.gjennomgang?.length ?? 0) > 0 ? s.gjennomgang!.map((_, i) => ({ nr: s.nr, i })) : [{ nr: s.nr, i: -1 }],
      )
    : [];
  const markørSteg = markør ? (sortert.find((s) => s.nr === markør.nr) ?? null) : null;
  const gjPunkt = markør && markørSteg?.gjennomgang?.[markør.i] ? markør : null;
  // Steget uten punkter som vises (vanlig stegvisning i gjennomgang).
  const gjSteg = gj && markør?.i === -1 && markørSteg && (markørSteg.gjennomgang?.length ?? 0) === 0 ? markørSteg : null;
  const gjPos = gjPunkt || gjSteg ? alle.findIndex((m) => m.nr === markør!.nr && m.i === markør!.i) : -1;
  // Agenten kjører fortsatt i samme fane: siden flyttes ikke og lenkene er grå.
  const agentKjører = gj && sortert.some((s) => s.status === "klar" || s.status === "venter_agent");
  // Punktet som vises hører til det aktive steget: der kan Kenneth skrive og lagre.
  const gjAktiv = !!gjPunkt && gjPunkt.nr === steg?.nr;
  const gjNøkkel = gjPunkt ? String(gjPunkt.i + 1) : null;

  // Kontrollpunkt (Kenneth 2026-12-10: «la meg klikke fortsett når jeg fikk se og analysert det jeg
  // trenger å se»): agenten har satt pause og skrevet «SJEKK: …». Uten «SJEKK:» er pausen som før.
  const sjekkInfo = sjekkNå(runde);
  const sjekk = sjekkInfo?.tekst ?? null;
  const strukturert = sjekkInfo?.strukturert ?? null;
  // Feltraden vises for det aktive steget (ikke ved bla, ikke når runden er ferdig).
  // Gjennomgang: bare i punktvisningen, og bare for det aktive steget.
  const feltRad = gj ? gjAktiv || (!!gjSteg && gjSteg.nr === steg?.nr) : !!steg && !visteSteg;
  // Feltene vokser med teksten (to linjer, maks FELT_MAKS, deretter ruller feltet), og panelet vokser
  // like mye, så knappene under aldri skyves ut av syne.
  const merknadRef = useRef<HTMLTextAreaElement | null>(null);
  const forbedringRef = useRef<HTMLTextAreaElement | null>(null);
  const [feltVekst, setFeltVekst] = useState(0);
  useEffect(() => {
    let vekst = 0;
    for (const el of [merknadRef.current, forbedringRef.current]) {
      if (!el) continue;
      el.style.height = "auto";
      // Uten layout (scrollHeight 0) står `rows={2}` alene.
      if (el.scrollHeight === 0) continue;
      const h = Math.min(el.scrollHeight + 2, FELT_MAKS);
      el.style.height = `${h}px`;
      vekst += Math.max(0, h - FELT_GRUNN);
    }
    setFeltVekst(vekst);
  }, [kladd.merknad, kladd.forbedring, kladd.punkter, gjNøkkel, feltRad, minimert]);
  // «Sjekk nå»-boksen måles (også når bredden endres og linjene brytes om), og panelet vokser med
  // den, så feltene og knappene under har samme plass som uten boksen. Uten layout (0) gjelder minstet.
  const [sjekkEl, setSjekkEl] = useState<HTMLDivElement | null>(null);
  const [sjekkMålt, setSjekkMålt] = useState(0);
  useEffect(() => {
    if (!sjekkEl) {
      setSjekkMålt(0);
      return;
    }
    const mål = () => setSjekkMålt(sjekkEl.offsetHeight);
    mål();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(mål);
    ro.observe(sjekkEl);
    return () => ro.disconnect();
  }, [sjekkEl, sjekk, strukturert]);
  const sjekkTillegg = Math.max(HØYDE_SJEKK, sjekkMålt + 8);
  // Punktvisningen vokser med innholdet («Hva agenten gjorde», «Forventet → Fikk», testdata, «Åpne siden»
  // nederst) opp til samme tak som resymeet; over taket ruller den (orkestrator 2026-12-13, OK til planen).
  // Plassen måles uten eget tillegg (beholderen vokser like mye som panelet), så målingen ikke gir en løkke.
  const [punktEl, setPunktEl] = useState<HTMLDivElement | null>(null);
  const [punktTillegg, setPunktTillegg] = useState(0);
  const punktTilleggRef = useRef(0);
  useEffect(() => {
    const beholder = punktEl?.parentElement;
    if (!punktEl || !beholder) {
      punktTilleggRef.current = 0;
      setPunktTillegg(0);
      return;
    }
    const mål = () => {
      const plass = beholder.clientHeight - PUNKT_LUFT - punktTilleggRef.current;
      const t = plass > 0 ? Math.max(0, punktEl.offsetHeight - plass) : 0;
      // Lagre det panelet faktisk får (taket), ellers trekkes for mye fra ved neste måling.
      const tak = Math.max(0, panelTak(window.innerHeight) - HØYDE_ÅPEN);
      punktTilleggRef.current = Math.min(t, tak);
      setPunktTillegg(punktTilleggRef.current);
    };
    mål();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(mål);
    ro.observe(punktEl);
    return () => ro.disconnect();
  }, [punktEl]);
  // Taket følger vindushøyden (også når vinduet endres).
  const [vindushøyde, setVindushøyde] = useState(() =>
    typeof window !== "undefined" ? window.innerHeight : 0,
  );
  useEffect(() => {
    const mål = () => setVindushøyde(window.innerHeight);
    mål();
    window.addEventListener("resize", mål);
    return () => window.removeEventListener("resize", mål);
  }, []);
  const tak = panelTak(vindushøyde);
  const grunnhøyde =
    gj && !gjPunkt && !gjSteg
      ? tak
      : gj && gjPunkt
        ? Math.min(tak, HØYDE_ÅPEN + punktTillegg)
        : HØYDE_ÅPEN;
  const høyde =
    minimert || fremmed
      ? HØYDE_MINIMERT
      : Math.min(tak, grunnhøyde + (sjekk ? sjekkTillegg : 0) + (feltRad ? HØYDE_FELT + feltVekst : 0));
  useEffect(() => {
    const html = document.documentElement;
    html.setAttribute("data-testpanel", "");
    html.style.setProperty("--testpanel-h", `${høyde}px`);
    return () => {
      html.removeAttribute("data-testpanel");
      html.style.removeProperty("--testpanel-h");
    };
  }, [høyde]);

  // Kontrakten `--sitedoc-bunn-dekket` (ordre 2026-11-29 T2): panelets synlige høyde i px, så
  // sider (useFlytendeListe) kan holde innhold over panelet. Måles med ResizeObserver, så både
  // minimering og annen høydeendring meldes; fjernes når panelet avmonteres.
  const [panelEl, setPanelEl] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!panelEl) return;
    const html = document.documentElement;
    const meld = () => html.style.setProperty("--sitedoc-bunn-dekket", `${Math.round(panelEl.getBoundingClientRect().height)}px`);
    meld();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(meld);
    ro?.observe(panelEl);
    return () => {
      ro?.disconnect();
      html.style.removeProperty("--sitedoc-bunn-dekket");
    };
  }, [panelEl, høyde]);

  const pos = visteSteg ? sortert.indexOf(visteSteg) : steg ? sortert.indexOf(steg) : sortert.length;
  function gåTil(i: number) {
    const mål = sortert[i];
    setVisNr(!mål || mål.nr === steg?.nr ? null : mål.nr);
  }
  const tilbakeÅpen = pos > 0;
  // Forbi siste steg: tilbake til «Runden er ferdig» når runden er ferdig, ellers stopp.
  const fremÅpen = pos < sortert.length - 1 || (!!visteSteg && !steg);

  const nøkkel = runde && steg ? kladdNøkkel(runde, steg.nr) : null;

  // Nytt steg (eller omlasting) → stegets egen kladd, tom om ingen finnes. Uten aktivt steg
  // (runden ferdig, eller aktiv.json byttes et øyeblikk) står feltene som de er.
  useEffect(() => {
    if (nøkkel) setKladd(lesKladd(nøkkel));
    setVisStart(false);
  }, [nøkkel]);

  function endreKladd(endring: Partial<Kladd>) {
    setKladd((før) => {
      const ny = { ...før, ...endring };
      if (nøkkel) skrivKladd(nøkkel, ny);
      return ny;
    });
  }
  const setVurdering = (v: Vurdering) => endreKladd({ vurdering: v });
  const setMerknad = (v: string) => endreKladd({ merknad: v });
  const setForbedring = (v: string) => endreKladd({ forbedring: v });
  function setPunktMerknad(v: string) {
    if (!gjNøkkel) return;
    setKladd((før) => {
      const ny = { ...før, punkter: { ...før.punkter, [gjNøkkel]: v } };
      if (nøkkel) skrivKladd(nøkkel, ny);
      return ny;
    });
  }
  // Feltet «Merknad» i gjennomgang hører til punktet som vises.
  const merknadVerdi = gj && gjNøkkel ? (kladd.punkter[gjNøkkel] ?? "") : merknad;

  const venterAgent = steg?.status === "venter_agent";
  // `klar`: agenten starter steget selv (Kenneth 2026-12-13: «testagent må starte testen»; erstatter
  // «Start steg» fra 2026-11-28). Panelet har ingen startknapp; Godkjent/Avvik og Neste er låst til
  // agenten er ferdig.
  const klar = steg?.status === "klar";
  // `låst` gjelder bare Godkjent/Avvik og Neste. Merknad og forbedring kan alltid skrives
  // (Kenneth 2026-11-29: «merknadvinduet er ikke aktivt. jeg kan ikke skrive der»); kladden
  // står til den er lagret.
  const låst = !steg || venterAgent || klar || sender;

  // Agenten tar over siden: startrammen skjules.
  useEffect(() => {
    if (venterAgent) setVisStart(false);
  }, [venterAgent]);
  const nesteÅpen = !låst && steg?.status === "venter_kenneth" && kanNeste(vurdering, merknad);

  async function send(body: Post): Promise<boolean> {
    if (fremmed) return false;
    setSender(true);
    try {
      const svar = await fetch("/api/testpanel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await svar.json()) as { runde?: Runde; feil?: string };
      if (!svar.ok) setFeil(data.feil ?? `HTTP ${svar.status}`);
      else if (data.runde) setRunde(data.runde);
      await hent();
      return svar.ok;
    } finally {
      setSender(false);
    }
  }

  // Gjennomgang: kommentarene pr. punkt (bare de med tekst) og samme linjer samlet i `merknad`.
  const gjPunkter: PunktMerknad[] = Object.entries(kladd.punkter)
    .filter(([, v]) => v.trim().length > 0)
    .map(([k, v]) => ({ punkt: Number(k), merknad: v.trim() }))
    .sort((a, b) => a.punkt - b.punkt);
  const gjMerknad = gjAktiv && steg ? samletMerknad(gjPunkter, steg.gjennomgang ?? []) : "";
  // Stegets siste punkt: Neste lagrer steget. Ellers flytter Neste til neste punkt (ingen POST).
  const gjSiste = !!gjPunkt && !!markørSteg && gjPunkt.i === (markørSteg.gjennomgang?.length ?? 0) - 1;
  const gjLagre = gjAktiv && gjSiste;
  const gjLagreÅpen = gjLagre && !låst && steg?.status === "venter_kenneth" && kanNeste(vurdering, gjMerknad);
  const gjNeste = gjPos >= 0 ? (alle[gjPos + 1] ?? null) : null;
  async function lagreGjennomgang() {
    if (!steg || !gjLagreÅpen || !vurdering) return;
    const k = nøkkel;
    const nr = steg.nr;
    if (await send({ type: "svar", nr, vurdering, merknad: gjMerknad, forbedring, punkter: gjPunkter })) {
      if (k) {
        try {
          window.localStorage.removeItem(k);
        } catch {
          // Lagring utilgjengelig.
        }
      }
      setMarkør(alle.find((m) => m.nr > nr) ?? null);
    }
  }
  async function neste() {
    if (!steg || !nesteÅpen || !vurdering) return;
    const k = nøkkel;
    const nr = steg.nr;
    if (await send({ type: "svar", nr, vurdering, merknad, forbedring })) {
      if (k) {
        try {
          window.localStorage.removeItem(k);
        } catch {
          // Lagring utilgjengelig.
        }
      }
      // Gjennomgang, steg uten punkter: videre til neste steg.
      if (gjSteg) setMarkør(alle.find((m) => m.nr > nr) ?? null);
    }
  }

  // Forbedring kan lagres når som helst, også mens agenten kjører; status endres ikke.
  const kanLagreForbedring = !!steg && !sender && forbedring.trim().length > 0;
  async function lagreForbedring() {
    if (!steg || !kanLagreForbedring) return;
    if (await send({ type: "forbedring", nr: steg.nr, tekst: forbedring })) setForbedring("");
  }

  const pause = runde?.pause === true;

  function veksleMinimert() {
    setMinimert((v) => {
      skrivMinimert(!v);
      return !v;
    });
  }

  const ferdige = runde?.steg.filter((s) => s.status === "ferdig").length ?? 0;
  const antall = runde?.steg.length ?? 0;
  const stegIndeks =
    steg && runde ? [...runde.steg].sort((a, b) => a.nr - b.nr).indexOf(steg) + 1 : antall;

  if (!vert) return null;

  if (fremmed) {
    return createPortal(
      <div
        ref={setPanelEl}
        data-testid="testpanel"
        className="fixed inset-x-0 bottom-0 z-[9999] flex items-center border-t-2 border-amber-500 bg-amber-50 px-3 text-sm text-amber-800"
        style={{ height: høyde }}
      >
        <style>{BUNNMARG_CSS}</style>
        <span className="font-semibold">Testpanel</span>
        <span className="ml-3">{FREMMED_FANE_TEKST}</span>
      </div>,
      vert,
    );
  }

  return createPortal(
    <>
      {/* Søsken av panelet (ikke barn): panelets stacking-kontekst ville ellers lagt overlegget over panelet. */}
      <TegneLag
        på={tegn}
        verktøy={verktøy}
        farge={farge}
        figurer={tegning.figurer}
        onFigur={tegning.leggTil}
        onAv={tegnAv}
      />
      <div
        ref={setPanelEl}
        data-testid="testpanel"
        className="fixed inset-x-0 bottom-0 z-[9999] flex flex-col border-t-2 border-amber-500 bg-white text-sm text-gray-900 shadow-[0_-2px_8px_rgba(0,0,0,0.12)]"
        style={{ height: høyde, maxHeight: "33vh" }}
      >
        <style>{BUNNMARG_CSS}</style>
        <Markering
          markering={steg?.markering ?? (visStart && !venterAgent ? (steg?.startMarkering ?? null) : null)}
        />
        <div className="flex h-8 shrink-0 items-center gap-3 bg-amber-50 px-3">
          <span className="font-semibold text-amber-800">Testpanel</span>
          {runde ? (
            <span className="text-gray-600">
              {runde.runde} · <code>{runde.hash.slice(0, 8)}</code> ·{" "}
              {gj ? (
                <>
                  <button
                    type="button"
                    aria-label="Forrige punkt"
                    title="Forrige punkt"
                    disabled={gjPos < 0}
                    onClick={() => setMarkør(gjPos > 0 ? (alle[gjPos - 1] ?? null) : null)}
                    className="rounded px-1 font-semibold text-amber-800 hover:bg-amber-100 disabled:text-gray-300"
                  >
                    ‹
                  </button>
                  <span data-testid="testpanel-gj-plass">
                    {gjPunkt
                      ? `steg ${gjPunkt.nr} · punkt ${gjPunkt.i + 1} av ${markørSteg?.gjennomgang?.length ?? 0}`
                      : gjSteg
                        ? `steg ${gjSteg.nr} · uten punkter`
                        : `resymé · ${ferdige} av ${antall} steg ferdig`}
                  </span>
                  <button
                    type="button"
                    aria-label="Bla til neste punkt"
                    title="Bla til neste punkt"
                    disabled={gjPos >= 0 ? !gjNeste : alle.length === 0}
                    onClick={() => setMarkør(gjPos >= 0 ? gjNeste : (alle[0] ?? null))}
                    className="rounded px-1 font-semibold text-amber-800 hover:bg-amber-100 disabled:text-gray-300"
                  >
                    ›
                  </button>
                  {(gjPunkt || gjSteg) && (
                    <button
                      type="button"
                      onClick={() => setMarkør(null)}
                      className="ml-1 rounded border border-amber-600 px-2 text-amber-800 hover:bg-amber-100"
                    >
                      Resymé
                    </button>
                  )}
                </>
              ) : (
              <>
              <button
                type="button"
                aria-label="Forrige steg"
                title="Forrige steg"
                disabled={!tilbakeÅpen}
                onClick={() => gåTil(pos - 1)}
                className="rounded px-1 font-semibold text-amber-800 hover:bg-amber-100 disabled:text-gray-300"
              >
                ‹
              </button>
              {visteSteg
                ? `viser steg ${pos + 1} av ${antall}`
                : steg
                  ? `steg ${stegIndeks} av ${antall}`
                  : `${ferdige} av ${antall} ferdig`}
              <button
                type="button"
                aria-label="Neste steg"
                title="Neste steg"
                disabled={!fremÅpen}
                onClick={() => gåTil(pos + 1)}
                className="rounded px-1 font-semibold text-amber-800 hover:bg-amber-100 disabled:text-gray-300"
              >
                ›
              </button>
              </>
              )}
              {klar && <span className="font-medium text-amber-800"> · agenten starter steget</span>}
            </span>
          ) : (
            <span className="text-gray-500">Ingen aktiv runde</span>
          )}
          {feil && <span className="truncate text-red-600">{feil}</span>}
          <div className="ml-2 flex items-center gap-1">
            <button
              type="button"
              aria-pressed={tegn}
              onClick={() => setTegn((v) => !v)}
              className={`rounded px-2 font-medium ${tegn ? "bg-red-600 text-white" : "text-gray-700 hover:bg-amber-100"}`}
            >
              Tegn
            </button>
            {tegn && (
              <>
                {VERKTØY.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    aria-label={v.navn}
                    title={v.navn}
                    aria-pressed={verktøy === v.id}
                    onClick={() => setVerktøy(v.id)}
                    className={`h-6 w-6 rounded ${verktøy === v.id ? "bg-gray-800 text-white" : "hover:bg-amber-100"}`}
                  >
                    {v.tegn}
                  </button>
                ))}
                {FARGER.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    aria-label={f.navn}
                    title={f.navn}
                    aria-pressed={farge === f.hex}
                    onClick={() => setFarge(f.hex)}
                    className={`h-4 w-4 rounded-full ${farge === f.hex ? "ring-2 ring-gray-800 ring-offset-1" : ""}`}
                    style={{ backgroundColor: f.hex }}
                  />
                ))}
              </>
            )}
            {(tegn || tegning.figurer.length > 0) && (
              <>
                <button
                  type="button"
                  disabled={tegning.figurer.length === 0}
                  onClick={tegning.angre}
                  className="rounded px-2 text-gray-700 hover:bg-amber-100 disabled:text-gray-300"
                >
                  Angre
                </button>
                <button
                  type="button"
                  disabled={tegning.figurer.length === 0}
                  onClick={tegning.tøm}
                  className="rounded px-2 text-gray-700 hover:bg-amber-100 disabled:text-gray-300"
                >
                  Tøm
                </button>
              </>
            )}
          </div>
          {sjekk && minimert && (
            <span data-testid="testpanel-sjekk-stripe" className="ml-auto min-w-0 truncate font-semibold text-amber-900">
              Sjekk nå: {sjekk}
            </span>
          )}
          {/* Åpent panel ved kontrollpunkt: «Fortsett» står i «Sjekk nå»-boksen, ikke her. */}
          {runde && !(sjekk && !minimert) && (
            <button
              type="button"
              disabled={sender}
              onClick={() => void send({ type: "pause", pause: !pause })}
              className={`${sjekk ? "shrink-0" : "ml-auto"} rounded px-2 font-medium ${
                pause ? "bg-amber-500 text-white" : "text-amber-800 hover:bg-amber-100"
              }`}
            >
              {pause ? "Fortsett" : "Pause"}
            </button>
          )}
          <button
            type="button"
            onClick={veksleMinimert}
            className={`${runde ? "" : "ml-auto "}rounded px-2 text-gray-600 hover:bg-amber-100`}
          >
            {minimert ? "Vis" : "Minimer"}
          </button>
        </div>

        {/* Under topplinja: ett rulleområde (sjekk, feltrad, innhold). Topplinja står fast. */}
        {!minimert && (
        <div data-testid="testpanel-innhold" className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        {sjekk && (
          <div
            ref={setSjekkEl}
            data-testid="testpanel-sjekk"
            className="mx-3 mt-2 flex shrink-0 items-center gap-3 rounded border-2 border-amber-500 bg-amber-100 px-3 py-2"
          >
            <div className="min-w-0 flex-1">
              <div className="text-xs font-bold uppercase tracking-wide text-amber-900">Sjekk nå</div>
              {strukturert ? (
                <SjekkStrukturert sjekk={strukturert} />
              ) : (
                <div data-testid="testpanel-sjekk-tekst" className="whitespace-pre-line break-words text-base font-semibold text-gray-900">
                  {sjekk}
                </div>
              )}
            </div>
            <button
              type="button"
              disabled={sender}
              onClick={() => void send({ type: "pause", pause: false })}
              className="shrink-0 rounded bg-amber-600 px-4 py-2 text-base font-semibold text-white disabled:bg-gray-300"
            >
              Fortsett
            </button>
          </div>
        )}

        {/* Feltraden: full panelbredde, under hverandre, to linjer hver (Kenneth 2026-12-11: «bredere istedenfor høyere»). */}
        {feltRad && (
          <div data-testid="testpanel-felt" className="flex shrink-0 flex-col gap-2 px-3 pt-2">
            <textarea
              ref={merknadRef}
              aria-label="Merknad"
              placeholder={
                gj && gjPunkt
                  ? `Merknad til punkt ${gjPunkt.i + 1}${vurdering === "avvik" ? " (avvik krever merknad på minst ett punkt)" : ""}`
                  : vurdering === "avvik"
                    ? "Merknad (påkrevd ved avvik)"
                    : "Merknad"
              }
              value={merknadVerdi}
              onChange={(e) => (gj && gjNøkkel ? setPunktMerknad(e.target.value) : setMerknad(e.target.value))}
              rows={2}
              style={{ maxHeight: FELT_MAKS }}
              className="block w-full shrink-0 resize-none rounded border border-gray-300 px-2 py-1"
            />
            <textarea
              ref={forbedringRef}
              aria-label="Forbedring"
              placeholder="Forbedring (valgfri)"
              value={forbedring}
              onChange={(e) => setForbedring(e.target.value)}
              rows={2}
              style={{ maxHeight: FELT_MAKS }}
              className="block w-full shrink-0 resize-none rounded border border-gray-300 px-2 py-1"
            />
          </div>
        )}

          <div className="flex shrink-0 grow gap-4 p-3">
            {!runde ? (
              <p className="text-gray-500">Venter på at agenten legger en runde i aktiv.json …</p>
            ) : gjSteg && gjSteg.nr !== steg?.nr ? (
              <StegVisning steg={gjSteg} tilbakeTekst="Til resymé" onTilbake={() => setMarkør(null)} />
            ) : gj && !gjSteg ? (
              gjPunkt && markørSteg ? (
                <>
                  <PunktVisning
                    steg={markørSteg}
                    i={gjPunkt.i}
                    agentKjører={agentKjører}
                    følg={følg}
                    målRef={setPunktEl}
                  />
                  <div data-testid="testpanel-knapper" className="sticky top-0 flex w-80 shrink-0 flex-col gap-2 self-start">
                    {gjAktiv ? (
                      <>
                        <VurderingKnapper vurdering={vurdering} låst={låst} onVelg={setVurdering} />
                        <ForbedringRad
                          kan={kanLagreForbedring}
                          onLagre={() => void lagreForbedring()}
                          forbedringer={markørSteg.forbedringer}
                        />
                      </>
                    ) : (
                      <div data-testid="testpanel-gj-stegstatus" className="text-sm italic text-gray-500">
                        {markørSteg.kenneth
                          ? `Steg ${markørSteg.nr} er lagret: ${markørSteg.kenneth.vurdering === "godkjent" ? "Godkjent" : "Avvik"}.`
                          : steg
                            ? `Lagres etter steg ${steg.nr}.`
                            : null}
                      </div>
                    )}
                    <button
                      type="button"
                      disabled={gjLagre ? !gjLagreÅpen : false}
                      onClick={() =>
                        gjLagre ? void lagreGjennomgang() : setMarkør(gjNeste)
                      }
                      className="rounded bg-amber-600 px-3 py-1.5 font-semibold text-white disabled:bg-gray-300"
                    >
                      {gjLagre ? `Lagre steg ${markørSteg.nr} og gå videre` : gjNeste ? "Neste punkt" : "Til resymé"}
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <Resyme
                    steg={sortert}
                    kladdNr={steg?.nr ?? null}
                    kladd={kladd.punkter}
                    agentKjører={agentKjører}
                    onVelg={setMarkør}
                  />
                  <div data-testid="testpanel-knapper" className="sticky top-0 flex w-48 shrink-0 flex-col gap-2 self-start">
                    <button
                      type="button"
                      disabled={alle.length === 0}
                      onClick={() =>
                        setMarkør(alle.find((m) => m.nr === steg?.nr) ?? alle[0] ?? null)
                      }
                      className="rounded bg-amber-600 px-3 py-1.5 font-semibold text-white disabled:bg-gray-300"
                    >
                      Gå gjennom
                    </button>
                    {agentKjører && runde.agentNaa && (
                      <div className="text-sm text-amber-800">Agenten: {runde.agentNaa}</div>
                    )}
                    {!steg && <div className="text-sm font-medium text-green-700">Runden er ferdig.</div>}
                  </div>
                </>
              )
            ) : visteSteg ? (
              <StegVisning
                steg={visteSteg}
                tilbakeTekst={steg ? "Tilbake til aktivt steg" : "Tilbake til runden"}
                onTilbake={() => setVisNr(null)}
              />
            ) : !steg ? (
              <p className="font-medium text-green-700">
                Runden er ferdig. Agenten rapporterer til orkestrator.
              </p>
            ) : (
              <>
                <div className="flex min-w-0 flex-1 flex-col gap-2">
                  {pause && !sjekk && (
                    <div className="rounded bg-amber-100 px-2 py-1 font-medium text-amber-900">
                      Pause — agenten venter
                    </div>
                  )}
                  {runde.agentNaa && !sjekk && (
                    <div className="text-amber-800">Agenten: {runde.agentNaa}</div>
                  )}
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold uppercase text-gray-500">Hva agenten tester</span>
                      {/* Kenneth 2026-11-28: «en knapp som sier -> gå til start test … da kan jeg selv prøve».
                          Teksten: se START_TEKST (Kenneth 2026-11-29 «betyr det steg 1? eller start dette steget på nytt?»).
                          Navigerer i appen og rammer inn det som skal klikkes først; panelet klikker aldri selv.
                          Låst mens agenten kjører, så siden ikke flyttes under den. */}
                      {steg.startUrl &&
                        (venterAgent ? (
                          <span className="rounded border border-gray-300 px-2 py-0.5 text-xs text-gray-400">
                            {START_TEKST}
                          </span>
                        ) : (
                          <Link
                            href={steg.startUrl}
                            onClick={() => setVisStart(true)}
                            data-testid="testpanel-ga-til-start"
                            className="rounded border border-amber-600 px-2 py-0.5 text-xs font-medium text-amber-800 hover:bg-amber-50"
                          >
                            {START_TEKST}
                          </Link>
                        ))}
                    </div>
                    <div>{steg.hvaTestes}</div>
                    {/* Fet: selve testen agenten utfører (Kenneth 2026-11-27: «skrives med bold tekst for å gi meg fokus»). */}
                    {steg.handling && (
                      <div data-testid="testpanel-handling" className="font-bold text-gray-900">
                        {steg.handling}
                      </div>
                    )}
                  </div>
                  <div>
                    <div className="text-xs font-semibold uppercase text-gray-500">Forventet</div>
                    {/* Fet (Kenneth 2026-11-28: «sette forventet tekst med bold skrift for å utheve forventet utfall»). */}
                    <div data-testid="testpanel-forventet" className="font-bold text-gray-900">
                      {steg.forventet}
                    </div>
                  </div>
                  <Kontrollpunkter steg={steg} agentNaa={runde.agentNaa} punkt={runde.sjekk?.punkt} />
                  <div>
                    <div className="text-xs font-semibold uppercase text-gray-500">Agenten så</div>
                    {klar ? (
                      <div className="italic text-gray-500">
                        Agenten starter steget …
                      </div>
                    ) : venterAgent ? (
                      <div className="italic text-gray-500">Agenten kjører steget …</div>
                    ) : (
                      <div>
                        {steg.agentSa}
                        {steg.agentVurdering && (
                          <span
                            className={`ml-2 rounded px-1.5 text-xs font-semibold ${
                              steg.agentVurdering === "godkjent"
                                ? "bg-green-100 text-green-800"
                                : "bg-red-100 text-red-800"
                            }`}
                          >
                            {steg.agentVurdering === "godkjent"
                              ? "Agent: godkjent"
                              : "Agent: avvik"}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div data-testid="testpanel-knapper" className="sticky top-0 flex w-80 shrink-0 flex-col gap-2 self-start">
                  <VurderingKnapper vurdering={vurdering} låst={låst} onVelg={setVurdering} />
                  <ForbedringRad
                    kan={kanLagreForbedring}
                    onLagre={() => void lagreForbedring()}
                    forbedringer={steg.forbedringer}
                  />
                  <button
                    type="button"
                    disabled={!nesteÅpen}
                    onClick={() => void neste()}
                    className="rounded bg-amber-600 px-3 py-1.5 font-semibold text-white disabled:bg-gray-300"
                  >
                    Neste
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
        )}
      </div>
    </>,
    vert,
  );
}

/** Godkjent / Avvik for steget (felles for vanlig modus og gjennomgang). */
function VurderingKnapper({
  vurdering,
  låst,
  onVelg,
}: {
  vurdering: Vurdering | null;
  låst: boolean;
  onVelg: (v: Vurdering) => void;
}) {
  return (
    <div className="flex gap-2">
      {(["godkjent", "avvik"] as const).map((v) => (
        <button
          key={v}
          type="button"
          disabled={låst}
          aria-pressed={vurdering === v}
          onClick={() => onVelg(v)}
          className={`flex-1 rounded border px-2 py-1 font-medium disabled:opacity-40 ${
            vurdering === v
              ? v === "godkjent"
                ? "border-green-600 bg-green-600 text-white"
                : "border-red-600 bg-red-600 text-white"
              : "border-gray-300 bg-white"
          }`}
        >
          {v === "godkjent" ? "Godkjent" : "Avvik"}
        </button>
      ))}
    </div>
  );
}

/** «Lagre forbedring» og forbedringene som alt er lagret på steget. */
function ForbedringRad({
  kan,
  onLagre,
  forbedringer,
}: {
  kan: boolean;
  onLagre: () => void;
  forbedringer: Steg["forbedringer"];
}) {
  return (
    <div className="flex items-start gap-2">
      <button
        type="button"
        disabled={!kan}
        onClick={onLagre}
        className="shrink-0 rounded border border-amber-600 px-2 py-0.5 text-amber-800 disabled:border-gray-300 disabled:text-gray-400"
      >
        Lagre forbedring
      </button>
      {forbedringer && forbedringer.length > 0 && (
        <ul data-testid="testpanel-forbedringer" className="min-w-0 text-xs text-gray-600">
          {forbedringer.map((f) => (
            <li key={f.tid} className="truncate">
              {new Date(f.tid).toLocaleTimeString("nb-NO", {
                hour: "2-digit",
                minute: "2-digit",
              })}{" "}
              {f.tekst}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Strukturert «Sjekk nå» i den samme gule boksen (Kenneth 2026-12-12: «det hadde vært fint om testen her
 * viser med sort tekst hva som er hensikten og blå skrift med hva som ble oppnådd og er ok, dersom noe
 * feiler rød tekst»): hensikt sort, resultatdel som er ok blå med ✓ (grønn), resultatdel som feilet rød
 * i sin helhet med ✗, testdata liten grå bare når den finnes. Ingen egne bokser eller bakgrunner.
 */
function SjekkStrukturert({ sjekk }: { sjekk: Sjekk }) {
  return (
    <>
      <div data-testid="testpanel-sjekk-hensikt" className="break-words text-base font-semibold text-gray-900">
        {sjekk.hensikt}
      </div>
      {sjekk.resultat.length > 0 && (
        <ul data-testid="testpanel-sjekk-resultat" className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-base font-semibold">
          {sjekk.resultat.map((r, i) => (
            <li key={`${i}-${r.tekst}`} className={`break-words ${r.ok ? "text-blue-700" : "text-red-600"}`}>
              {r.tekst}{" "}
              <span className={r.ok ? "text-green-600" : "text-red-600"} aria-label={r.ok ? "ok" : "avvik"}>
                {r.ok ? "✓" : "✗"}
              </span>
            </li>
          ))}
        </ul>
      )}
      {sjekk.testdata && (
        <div data-testid="testpanel-sjekk-testdata" className="mt-1 break-words text-xs text-gray-500">
          {sjekk.testdata}
        </div>
      )}
    </>
  );
}

/** Stegets kontrollpunkter som nummerert liste; det aktive er uthevet (se `aktivtKontrollpunkt`). */
function Kontrollpunkter({ steg, agentNaa, punkt }: { steg: Steg; agentNaa?: string | null; punkt?: number | null }) {
  const punkter = steg.kontrollpunkter ?? [];
  if (punkter.length === 0) return null;
  const aktiv = aktivtKontrollpunkt(steg, agentNaa, punkt);
  return (
    <div>
      <div className="text-xs font-semibold uppercase text-gray-500">Kontrollpunkter</div>
      <ol data-testid="testpanel-kontrollpunkter" className="list-decimal pl-5">
        {punkter.map((p, i) => (
          <li
            key={`${i}-${p.hva}`}
            aria-current={i === aktiv ? "step" : undefined}
            className={i === aktiv ? "rounded bg-amber-200 px-1 font-semibold text-gray-900" : "text-gray-700"}
          >
            {p.hva}
            {p.side && <span className="text-gray-500"> · {p.side}</span>}
          </li>
        ))}
      </ol>
    </div>
  );
}

const KL = { hour: "2-digit", minute: "2-digit" } as const;
const klokke = (tid: string) => new Date(tid).toLocaleTimeString("nb-NO", KL);

/**
 * Et tidligere eller senere steg, kun til lesing (bla med ‹ ›). Viser det agenten testet og så,
 * agentens kommentarer i steget (`agentLogg`) og Kenneths svar. Ingen knapp her endrer noe.
 */
function StegVisning({ steg, tilbakeTekst, onTilbake }: { steg: Steg; tilbakeTekst: string; onTilbake: () => void }) {
  const svar = steg.kenneth;
  return (
    <div data-testid="testpanel-bla" className="flex min-w-0 flex-1 gap-4">
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div>
          <div className="text-xs font-semibold uppercase text-gray-500">Hva agenten tester</div>
          <div>{steg.hvaTestes}</div>
          {steg.handling && <div className="font-bold text-gray-900">{steg.handling}</div>}
        </div>
        <div>
          <div className="text-xs font-semibold uppercase text-gray-500">Forventet</div>
          <div className="font-bold text-gray-900">{steg.forventet}</div>
        </div>
        <Kontrollpunkter steg={steg} />
        <div>
          <div className="text-xs font-semibold uppercase text-gray-500">Agenten så</div>
          {steg.agentSa ? (
            <div>
              {steg.agentSa}
              {steg.agentVurdering && (
                <span
                  className={`ml-2 rounded px-1.5 text-xs font-semibold ${
                    steg.agentVurdering === "godkjent" ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"
                  }`}
                >
                  {steg.agentVurdering === "godkjent" ? "Agent: godkjent" : "Agent: avvik"}
                </span>
              )}
            </div>
          ) : (
            <div className="italic text-gray-500">
              {steg.status === "klar" ? "Steget er ikke startet." : "Ingenting registrert."}
            </div>
          )}
        </div>
        {steg.agentLogg && steg.agentLogg.length > 0 && (
          <div>
            <div className="text-xs font-semibold uppercase text-gray-500">Agentens kommentarer</div>
            <ul data-testid="testpanel-agentlogg" className="text-amber-800">
              {steg.agentLogg.map((l, i) => (
                <li key={`${l.tid}-${i}`}>
                  <span className="text-gray-500">{klokke(l.tid)}</span> {l.tekst}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      <div data-testid="testpanel-knapper" className="sticky top-0 flex w-80 shrink-0 flex-col gap-2 self-start">
        <div className="text-xs font-semibold uppercase text-gray-500">Ditt svar</div>
        {svar ? (
          <div data-testid="testpanel-bla-svar" className="flex flex-col gap-1">
            <span
              className={`self-start rounded px-1.5 text-xs font-semibold ${
                svar.vurdering === "godkjent" ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"
              }`}
            >
              {svar.vurdering === "godkjent" ? "Godkjent" : "Avvik"} · {klokke(svar.tid)}
            </span>
            {svar.merknad && <div>Merknad: {svar.merknad}</div>}
            {svar.forbedring && <div>Forbedring: {svar.forbedring}</div>}
          </div>
        ) : (
          <div className="italic text-gray-500">Ikke besvart.</div>
        )}
        {steg.forbedringer && steg.forbedringer.length > 0 && (
          <ul className="text-xs text-gray-600">
            {steg.forbedringer.map((f) => (
              <li key={f.tid}>
                {klokke(f.tid)} {f.tekst}
              </li>
            ))}
          </ul>
        )}
        <button
          type="button"
          onClick={onTilbake}
          className="mt-auto rounded bg-amber-600 px-3 py-1.5 font-semibold text-white"
        >
          {tilbakeTekst}
        </button>
      </div>
    </div>
  );
}

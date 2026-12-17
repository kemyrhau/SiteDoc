// ============================================================================
//  Dagssum fra minutter (Kenneth 2026-12-08, «Ja»): «Summen regnes fra minuttene på radene som
//  har fra/til, og avrundes én gang: dagen viser 7,50 t. Rader uten klokkeslett bruker timer som
//  før. Bare visningen endres (banner, Send dagen-linja, kortet, web og telefon), ikke
//  lønnsgrunnlaget.»
//
//  Lagret `timer` er avrundet pr. rad (7,33 + 0,08 + 0,08 = 7,49). Her regnes radens timer av
//  minuttene (til − fra − pause) uten avrunding; summen avrundes én gang der den vises
//  (`formaterTimer`). Timer-rapporten (skjerm, PDF, Excel) bruker den også (POST 2026-12-17 (7) B,
//  `rapport.ts`). Lagret `timer`, attesteringen og maskinregelen (`arbeidUtenReise`) bruker lagret
//  `timer` som før.
// ============================================================================

/** Rad som kan regnes fra minutter. `pauseMin` må være kjent — ellers brukes lagret `timer`. */
export interface MinuttRad {
  timer: unknown;
  fraTid?: string | null;
  tilTid?: string | null;
  pauseMin?: number | null;
}

function tilTall(v: unknown): number {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  const n = parseFloat(String(v ?? ""));
  return Number.isFinite(n) ? n : 0;
}

function minutt(hhmm: string): number | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

/** Største avvik (timer) mellom tidene og lagret `timer` som regnes som avrunding. */
const AVRUNDINGSMARGIN = 0.01;

/**
 * Radens timer for visning: (til − fra − pause) / 60 når fra, til og pause er kjent (over
 * midnatt: + 24 t), ellers lagret `timer`. Ingen avrunding. Lik fra og til, en pause som spiser
 * hele spennet, eller tider som avviker fra lagret `timer` mer enn avrundingen (0,01 t), gir lagret
 * `timer`.
 */
export function timerFraMinutter(r: MinuttRad): number {
  if (!r.fraTid || !r.tilTid || typeof r.pauseMin !== "number") return tilTall(r.timer);
  const fra = minutt(r.fraTid);
  const til = minutt(r.tilTid);
  if (fra === null || til === null || fra === til) return tilTall(r.timer);
  const spenn = til > fra ? til - fra : til + 1440 - fra;
  const netto = spenn - r.pauseMin;
  const lagret = tilTall(r.timer);
  if (netto <= 0) return lagret;
  // Bare avrundingen rettes: avviker tidene fra lagret `timer` mer enn avrundingen pr. rad
  // (0,005 t, med margin 0,01 t), er lagret `timer` det som betales — da vises den.
  return Math.abs(netto / 60 - lagret) <= AVRUNDINGSMARGIN ? netto / 60 : lagret;
}

/**
 * Dagens sum for lister (ORDRE 2026-12-08 «dagssum i lista»): summen av `timerFraMinutter` pr.
 * rad, uten avrunding — avrundes én gang der den vises. Mobil Timer-liste og ukesum
 * (`timerListeLokal.ts`) og `dagsseddel.list` (web «Mine timer», prosjektets timeliste).
 */
export function dagssumFraMinutter(rader: readonly MinuttRad[]): number {
  return rader.reduce((a, r) => a + timerFraMinutter(r), 0);
}

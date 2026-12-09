/**
 * Forvalg for ny timerad/jobb (S0, Kenneth 2026-12-02 «B117. ja»): flyttet fra web
 * (`apps/web/src/lib/registrerTimer.ts` og `jobbSkjema.ts`), så web og telefon kan bruke samme
 * regler (telefonen tar dem i bruk i M4/D1). Web re-eksporterer dem uendret.
 */
import { hhmmTilMin } from "./pauseBeregning";
import { lesMidnattDel } from "./reiseManuell";

/** YYYY-MM-DD i lokal tid (`tilIsoDato` er UTC og ville gitt dagen før rundt midnatt). */
function lokalIsoDato(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Firmaets standardaktivitet for en ny dag — samme valg som skjemaet «Ny dagsseddel» (WM5). */
export function standardAktivitetId(
  aktiviteter: readonly { id: string; navn: string; aktiv: boolean }[] | undefined,
): string | null {
  if (!aktiviteter || aktiviteter.length === 0) return null;
  return (
    aktiviteter.find((a) => a.navn === "Anleggsarbeid" && a.aktiv)?.id ??
    aktiviteter.find((a) => a.aktiv)?.id ??
    aktiviteter[0]!.id
  );
}

/**
 * Byggeplassen fra toppen følger med første jobb (h, WM4) — men bare når den hører til
 * prosjektet. Serveren avviser ellers hele opprettelsen (`krevByggeplassIProsjekt`).
 */
export function byggeplassForRegistrering(a: {
  toppbarByggeplassId: string | null;
  projectId: string | null;
  byggeplasser: readonly { id: string; projectId: string }[] | undefined;
}): string | null {
  if (!a.toppbarByggeplassId || !a.projectId) return null;
  const bp = a.byggeplasser?.find((b) => b.id === a.toppbarByggeplassId);
  return bp && bp.projectId === a.projectId ? bp.id : null;
}

/**
 * REGISTRER-DATO (Kenneth 2026-11-25): datoen «Velg dato» på «+ Registrer timer» foreslår.
 * En valgt enkeltdato (Mine timers datosøk) vinner; ellers uka siden står på — denne uka gir i
 * dag, en tidligere uke gir ukas mandag. Aldri en dag etter i dag (ingen regel tillater
 * fremtidige dager; serveren har ingen grense, men skjemaet åpner ikke for dem).
 */
export function standardRegistrerDato(a: {
  naa: Date;
  /** Mandagen i uka siden viser (`?uke=`). */
  ukeStart?: Date | null;
  /** En enkeltdato siden filtrerer på (YYYY-MM-DD). */
  valgtDato?: string | null;
}): string {
  const iDag = lokalIsoDato(a.naa);
  if (a.valgtDato && gyldigRegistrerDato(a.valgtDato, a.naa)) return a.valgtDato;
  if (a.ukeStart) {
    const mandag = lokalIsoDato(a.ukeStart);
    return mandag < iDag ? senesteAv(mandag, iDag, a.ukeStart) : iDag;
  }
  return iDag;
}

/** Ukas mandag, men i dag når uka er denne (mandag ≤ i dag ≤ søndag). */
function senesteAv(mandag: string, iDag: string, ukeStart: Date): string {
  const sondag = new Date(ukeStart);
  sondag.setDate(sondag.getDate() + 6);
  return lokalIsoDato(sondag) >= iDag ? iDag : mandag;
}

/** YYYY-MM-DD som finnes i kalenderen og ikke er etter i dag. */
export function gyldigRegistrerDato(dato: string, naa: Date): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dato);
  if (!m) return false;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (d.getMonth() !== Number(m[2]) - 1 || d.getDate() !== Number(m[3])) return false;
  return dato <= lokalIsoDato(naa);
}

/** Seneste til-tid på dagen (alle rader), eller null. O19 pkt 23: del 1 av en reise delt ved
 *  midnatt (slutter 24:00) hoppes over — neste jobb foreslås ikke fra 24:00. */
export function senesteTilTid(rader: readonly { tilTid: string | null; reiseRegel?: unknown }[]): string | null {
  return rader
    .filter((r) => lesMidnattDel(r.reiseRegel)?.del !== 1)
    .map((r) => r.tilTid)
    .filter((t): t is string => !!t)
    .reduce<string | null>((s, t) => (s === null || hhmmTilMin(t) > hhmmTilMin(s) ? t : s), null);
}

export type SkjemaKilde = "firma" | "forrige";

/**
 * Neste jobb (dagen finnes): Fra = slutten på forrige jobb (ellers firmaets start), Til =
 * firmaets slutt bare når den ligger etter Fra — ellers tom. Pausen er dagens pause på en ny
 * dag og 0 på neste jobb (pausen er tatt i forrige jobb). Kilden vises som merke.
 */
export function nyJobbForslag(a: {
  sisteTil: string | null;
  firmaStart: string;
  firmaSlutt: string;
  firmaPauseMin: number;
}): { fraTid: string; tilTid: string; pauseMin: number; kilde: SkjemaKilde } {
  const fraTid = a.sisteTil ?? a.firmaStart;
  const tilTid = hhmmTilMin(a.firmaSlutt) > hhmmTilMin(fraTid) ? a.firmaSlutt : "";
  return { fraTid, tilTid, pauseMin: a.sisteTil ? 0 : a.firmaPauseMin, kilde: a.sisteTil ? "forrige" : "firma" };
}

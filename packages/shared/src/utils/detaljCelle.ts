/**
 * Cellen i en Detaljer-linje pr. kolonne (`TimerKolKey`) — ÉN kilde for Excel-arket «Detaljer» (web) og
 * fakturagrunnlagets oppsett «Linjer» (skjerm, Excel og PDF via api). Flyttet hit fra
 * `apps/web/src/lib/timer-rapport-eksport.ts` (ordre 2026-12-12, «Linjer» (C)) så api kan bygge de samme
 * cellene. Pakken har ingen i18n: oversettelsen kommer inn som `t`. api har ingen `t()` og bygger én av
 * et ferdig oversatt kart fra klienten (`oversettFraKart`, nøklene fra `detaljCelleNokler`).
 */
import type { DetaljRad, DetaljRadType, TimerKolKey } from "./timerDetaljRader";
import { timerStatusEtikett } from "./timerStatus";
import { erArbeidstidReise } from "./arbeidstidReise";

/** Oversetter: nøkkel + flettefelt → tekst. Samme form som web-ens `OversettFn`. */
export type DetaljOversett = (nokkel: string, opts?: Record<string, string>) => string;

const KJENTE_LONNSART_TYPER = ["ordinaer", "fravaer", "feriepenger", "diett"];
const KJENTE_SATS_ENHETER = ["per_dag", "per_natt", "per_km", "per_time"];
/** Rad-status (attestertStatus) og sedel-status (DailySheet.status) eksporten kjenner. */
export const KJENTE_EKSPORT_STATUSER = ["pending", "attestert", "returnert", "draft", "sent", "returned", "accepted"] as const;

/** Type-etikett (Timer · Maskin · Tillegg · Utlegg). */
export function detaljTypeEtikett(t: DetaljOversett, type: DetaljRadType): string {
  return t(`timer.eksport.type${type.charAt(0).toUpperCase()}${type.slice(1)}`);
}

/** Lønnsart-type-etikett. null/tom → tom celle; ukjent verdi → rå streng (skjul aldri en verdi). */
export function lonnsartTypeEtikett(t: DetaljOversett, type: string | null): string {
  if (!type) return "";
  return KJENTE_LONNSART_TYPER.includes(type) ? t(`firma.timer.type.${type}`) : type;
}

/** Sats-enhet-etikett. null/tom → tom celle; ukjent verdi → rå streng. */
export function satsEnhetEtikett(t: DetaljOversett, enhet: string | null): string {
  if (!enhet) return "";
  return KJENTE_SATS_ENHETER.includes(enhet) ? t(`firma.timer.satsEnhet.${enhet}`) : enhet;
}

/** Oversett én status-verdi; ukjent verdi → rå streng (`timerStatusEtikett` gir strengen selv som nøkkel). */
export function statusEtikett(t: DetaljOversett, verdi: string): string {
  return t(timerStatusEtikett(verdi).etikettKey);
}

/**
 * Betegnelse-cellen: lønnsart/tilleggsnavn/kategori direkte; time-maskin foldet inn på timeraden som suffiks.
 * Maskin-navnet merkes etter opprinnelse (nøstet «↳», uten timerad, ikke-eksporterbar). De to siste er interne
 * anomali-signaler og undertrykkes for mottaker ekstern.
 */
export function detaljBetegnelse(t: DetaljOversett, r: DetaljRad, ekstern: boolean): string {
  if (r.type !== "maskin") return r.maskinnavn ? `${r.betegnelse} · ${r.maskinnavn}` : r.betegnelse;
  switch (r.maskinMerke) {
    case "noster":
      return t("timer.eksport.maskinNoster", { navn: r.betegnelse });
    case "utenTimerad":
      return ekstern ? r.betegnelse : t("timer.eksport.maskinUtenTimerad", { navn: r.betegnelse });
    case "ikkeEksporterbar":
      return ekstern ? r.betegnelse : t("timer.eksport.maskinIkkeEksporterbar", { navn: r.betegnelse });
    default:
      return r.betegnelse;
  }
}

/** Celleverdien: tall som tall (Excel summerer), tekst ellers. Tom celle der feltet mangler — aldri «0». */
export function detaljCelleVerdi(r: DetaljRad, k: TimerKolKey, t: DetaljOversett, ekstern: boolean): string | number {
  switch (k) {
    case "dato":
      return r.dato;
    case "ansatt":
      return r.ansatt;
    case "ansattnr":
      return r.ansattnr ?? "";
    case "prosjekt":
      return r.prosjekt;
    case "prosjektnummer":
      return r.internProsjektnr ?? "";
    case "eksterntProsjektnr":
      return r.eksternProsjektnr ?? "";
    case "sitedocNr":
      return r.sitedocNr ?? "";
    case "byggeplass":
      return r.byggeplass ?? "";
    case "underprosjekt":
      return r.underprosjekt ?? "";
    case "type":
      return detaljTypeEtikett(t, r.type);
    case "betegnelse":
      return detaljBetegnelse(t, r, ekstern);
    case "lonnsartType":
      return lonnsartTypeEtikett(t, r.lonnsartType);
    case "satsEnhet":
      return satsEnhetEtikett(t, r.satsEnhet);
    case "aktivitet":
      return r.aktivitet ?? "";
    case "fraTid":
      return r.fraTid ?? "";
    case "tilTid":
      return r.tilTid ?? "";
    case "timer":
      return r.timer ?? "";
    case "maskintimer":
      return r.maskintimer ?? "";
    case "antall":
      return r.antall ?? "";
    case "belop":
      return r.belop ?? "";
    case "mengde":
      return r.mengde ?? "";
    case "enhet":
      return r.enhet ?? "";
    case "reise":
      // Reise ført som arbeidstid (under terskel) er også reise (RETUR 2026-12-16, vedtak pkt 7: «Reise» på = spesifisert).
      return r.erReise === true || erArbeidstidReise(r)
        ? t("timer.eksport.reiseJa")
        : r.erReise === false
          ? t("timer.eksport.reiseNei")
          : "";
    case "retning":
      return r.reiseRetning ? t(`timer.reise.retning.${r.reiseRetning}`) : "";
    case "fraSted":
      return r.fraSted ?? "";
    case "tilSted":
      return r.tilSted ?? "";
    case "avstandKm":
      return r.reiseAvstandM == null ? "" : r.reiseAvstandM / 1000;
    case "kjoretidMin":
      return r.reiseKjoretidMin ?? "";
    case "reiseKilde":
      return r.reiseKilde ? t(`timer.reise.kilde.${r.reiseKilde}`) : "";
    case "tidKilde":
      return r.tidKilde ? t(`timer.reise.tidKilde.${r.tidKilde}`) : "";
    case "normStatus":
      return r.normStatus ? t(`timer.reise.norm.${r.normStatus}`) : "";
    case "beskrivelse":
      return r.beskrivelse ?? "";
    case "status":
      return statusEtikett(t, r.status);
  }
}

/** Nøklene med flettefeltet `navn` (maskinmerkene). */
export const DETALJ_CELLE_NAVN_NOKLER = [
  "timer.eksport.maskinNoster",
  "timer.eksport.maskinUtenTimerad",
  "timer.eksport.maskinIkkeEksporterbar",
] as const;

/** Alle i18n-nøklene `detaljCelleVerdi` kan be om — klienten oversetter dem og sender kartet til api. */
export function detaljCelleNokler(): string[] {
  const typer: DetaljRadType[] = ["timer", "maskin", "tillegg", "utlegg"];
  return [
    ...typer.map((ty) => `timer.eksport.type${ty.charAt(0).toUpperCase()}${ty.slice(1)}`),
    ...KJENTE_LONNSART_TYPER.map((x) => `firma.timer.type.${x}`),
    ...KJENTE_SATS_ENHETER.map((x) => `firma.timer.satsEnhet.${x}`),
    ...KJENTE_EKSPORT_STATUSER.map((s) => timerStatusEtikett(s).etikettKey),
    ...DETALJ_CELLE_NAVN_NOKLER,
    "timer.eksport.reiseJa",
    "timer.eksport.reiseNei",
    "timer.reise.retning.ut",
    "timer.reise.retning.retur",
    "timer.reise.kilde.matrise",
    "timer.reise.kilde.manuell",
    "timer.reise.kilde.overforing",
    "timer.reise.tidKilde.stempel",
    "timer.reise.tidKilde.utledet",
    "timer.reise.tidKilde.manuell",
    "timer.reise.norm.server",
    "timer.reise.norm.cachet",
    "timer.reise.norm.ukjent",
  ];
}

/**
 * Oversetter fra et ferdig oversatt kart (api har ingen i18n). Flettefelt skrives `{navn}` i kartet og fylles
 * her. Ukjent nøkkel → nøkkelen selv, som i18next (ukjent status vises da rå).
 */
export function oversettFraKart(kart: Readonly<Record<string, string>>): DetaljOversett {
  return (nokkel, opts) => {
    let s = Object.prototype.hasOwnProperty.call(kart, nokkel) ? kart[nokkel]! : nokkel;
    if (opts) for (const [k, v] of Object.entries(opts)) s = s.split(`{${k}}`).join(v);
    return s;
  };
}

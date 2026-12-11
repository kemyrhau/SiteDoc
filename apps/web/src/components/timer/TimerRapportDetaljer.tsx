"use client";

import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import {
  byggDetaljRader,
  grupperDetaljRader,
  flatDetaljRader,
  losTimerKolonner,
  kolonnerMedStatus,
  timerStatusEtikett,
  type DetaljRad,
  type DetaljRadType,
  type DetaljSubtotal,
  type Gruppering,
  type TimerKolKey,
  type TimerTabellKolKey,
  TIMER_TABELL_KOL,
} from "@sitedoc/shared";
import {
  type DetaljEksport,
  typeEtikett,
  betegnelse,
  lonnsartTypeEtikett,
  satsEnhetEtikett,
  formaterNorsk,
  byggStatusEtiketter,
} from "@/lib/timer-rapport-eksport";
import { Badge } from "@sitedoc/ui";
import { TimerRadTabell, type TimerRadTabellRad } from "@/components/timer/TimerRadTabell";
import { tallICelle } from "@/lib/tallformat";
import { useTabelloppsett } from "@/hooks/useTabelloppsett";

/**
 * Detaljvisning på timer-rapporten — SKJERMENS speiling av det Excel/PDF skriver ut.
 * Tredje konsument av de delte `byggDetaljRader`/`grupperDetaljRader` fra
 * `@sitedoc/shared` (Excel og PDF er de to andre) → «én sannhet»: radene på skjermen
 * ER radene i dokumentet. Kolonnerekkefølge og mottaker-regel (ekstern skjuler
 * Ansattnr + Status, demper maskin-anomalimerker, beholder ↳-innrykk) speiler PDF/Excel
 * via de delte celle-hjelperne (`typeEtikett`/`betegnelse`), ikke en egen skjerm-kopi.
 *
 * Tabellen er den delte `TimerRadTabell` (spec prosjektkort-kortid R1/R19): samme
 * komponent og kolonneliste som attesteringen. Bredden dras i hodet og lagres pr. bruker
 * (liste `timer-rapport-detaljer`); flytting i hodet skriver malens kolonnevalg, samme
 * som «Velg parameter». Ingen sortering eller kolonnefilter her — «Eksporter» skriver ut
 * det skjermen viser, og eksporten kjenner ingen av delene (R19).
 *
 * Radsettet virtualiseres (`@tanstack/react-virtual`) — et stort firma over
 * inneværende måned er tusenvis av rader, og et egendefinert år-spenn titusener.
 * Ingen terskel, ingen stille avkorting: hele radsettet er i DOM-modellen, kun de
 * synlige radene rendres. Radtellingen over tabellen er alltid det fulle antallet.
 */

type Mottaker = "intern" | "ekstern";

const TOM_KILDE: DetaljEksport = {
  timerader: [],
  maskinUtenTimerad: [],
  maskinIkkeEksporterbar: [],
  tillegg: [],
  utlegg: [],
};

type KolKey = TimerKolKey;
const TOM_SETT = new Set<string>();

/** Hvilket subtotal-felt kolonnen summerer (om noen). Overskrift, justering og bredde
 *  leses fra den delte kolonnelista `TIMER_TABELL_KOL` i `TimerRadTabell` (R16). */
const SUB_FELT: Partial<Record<KolKey, keyof DetaljSubtotal>> = {
  timer: "timer",
  maskintimer: "maskintimer",
  antall: "antall",
  belop: "belop",
};

interface Props {
  detalj: DetaljEksport | undefined;
  isLoading: boolean;
  valgteRadTyper: DetaljRadType[];
  mottaker: Mottaker;
  gruppering: Gruppering;
  /** Malens `config.kolonner` — valgt kolonnesett + rekkefølge. Tom → standardsett. */
  valgteKolonner?: string[];
  /** Flytting i hodet: ny kolonnerekkefølge — samme kolonnevalg som «Velg parameter» (R19). */
  onKolonneRekkefolge?: (ny: TimerKolKey[]) => void;
  /** Ordre 11.12: «Ta med uattesterte» på — uattesterte rader får et dempet statusmerke,
   *  summene «herav ikke attestert», og «Status» står i kolonnene (mottaker intern). */
  taMedUattesterte?: boolean;
}

export function TimerRapportDetaljer({
  detalj,
  isLoading,
  valgteRadTyper,
  mottaker,
  gruppering,
  valgteKolonner,
  onKolonneRekkefolge,
  taMedUattesterte = false,
}: Props) {
  const { t } = useTranslation();
  // Bare bredden lagres her (pr. bruker). Kolonnevalget er malens (`valgteKolonner`).
  const oppsett = useTabelloppsett({ liste: "timer-rapport-detaljer", standardKolonner: TOM_SETT, kanoniskRekkefolge: [] });

  const ekstern = mottaker === "ekstern";
  const statusMap = useMemo(() => byggStatusEtiketter(t), [t]);

  // Bygg radsettet med SAMME delte funksjoner som eksporten, og flat grupperingen
  // til én indeksert liste virtualiseringen kan iterere over.
  const { rader, flate, aktiveKoler } = useMemo(() => {
    const byggeteRader = byggDetaljRader(detalj ?? TOM_KILDE, valgteRadTyper);
    const grupper = grupperDetaljRader(byggeteRader, gruppering);
    const flatListe = flatDetaljRader(grupper);

    // ÉN sannhet med PDF/Excel: malens kolonnevalg styrer settet + rekkefølgen
    // (ordrett, ingen drop-tom); mangler det, dagens dynamiske sett (alltid-kolonner
    // + kolonner med innhold). Ekstern-regelen (Ansattnr/Status) vinner strukturelt.
    const alleKoler = losTimerKolonner(
      byggeteRader,
      mottaker,
      valgteKolonner ? kolonnerMedStatus(valgteKolonner, mottaker, taMedUattesterte) : valgteKolonner,
    );
    // Kontrollør-gate `f8386fb1`: med krysset står statusmerket fast til venstre, så tekstkolonnen
    // «Status» skjules på skjermen (ellers står status to ganger). Eksporten beholder kolonnen.
    const koler = taMedUattesterte ? alleKoler.filter((k) => k !== "status") : alleKoler;

    return { rader: byggeteRader, flate: flatListe, aktiveKoler: koler };
  }, [detalj, valgteRadTyper, gruppering, mottaker, valgteKolonner, taMedUattesterte]);

  function celle(k: KolKey, r: DetaljRad): string {
    switch (k) {
      case "dato":
        return r.dato;
      case "ansatt":
        return r.ansatt;
      case "ansattnr":
        return r.ansattnr ?? "";
      case "prosjekt":
        return r.prosjekt;
      // RETUR 2: de tre valgfrie nummerkolonnene (av som standard, følger malens kolonnevalg).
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
        return typeEtikett(t, r.type);
      case "betegnelse":
        return betegnelse(t, r, ekstern);
      case "aktivitet":
        return r.aktivitet ?? "";
      case "fraTid":
        return r.fraTid ?? "";
      case "tilTid":
        return r.tilTid ?? "";
      case "timer":
        return r.timer !== null ? tallICelle("timer", r.timer) : "";
      case "maskintimer":
        return r.maskintimer !== null ? tallICelle("maskintimer", r.maskintimer) : "";
      case "antall":
        return r.antall !== null ? tallICelle("antall", r.antall) : "";
      case "belop":
        return r.belop !== null ? formaterNorsk(r.belop) : "";
      case "mengde":
        return r.mengde !== null ? tallICelle("mengde", r.mengde) : "";
      case "enhet":
        return r.enhet ?? "";
      case "lonnsartType":
        return lonnsartTypeEtikett(t, r.lonnsartType);
      case "satsEnhet":
        return satsEnhetEtikett(t, r.satsEnhet);
      case "reise":
        return r.erReise === true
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
        return r.reiseAvstandM != null ? formaterNorsk(r.reiseAvstandM / 1000) : "";
      case "kjoretidMin":
        return r.reiseKjoretidMin != null ? String(r.reiseKjoretidMin) : "";
      case "reiseKilde":
        return r.reiseKilde ? t(`timer.reise.kilde.${r.reiseKilde}`) : "";
      case "tidKilde":
        return r.tidKilde ? t(`timer.reise.tidKilde.${r.tidKilde}`) : "";
      case "normStatus":
        return r.normStatus ? t(`timer.reise.norm.${r.normStatus}`) : "";
      case "beskrivelse":
        return r.beskrivelse ?? "";
      case "status":
        return statusMap[r.status] ?? r.status;
    }
  }

  function subtotalCelle(k: KolKey, sub: DetaljSubtotal): string {
    const felt = SUB_FELT[k];
    if (!felt) return "";
    const verdi = sub[felt];
    if (verdi == null) return "";
    // Desimalregelen: timer to desimaler, antall én; beløp som før.
    return tallICelle(felt, verdi);
  }

  /**
   * Ordre 11.12 + RETUR 4 (runde 59, Kenneth: «kanskje grønn attestert hadde vært tydeligere» og
   * «statusraden burde vært fast og ikke en del av horisontal scroll linje»): med krysset står
   * statusmerket i tabellens faste venstrekolonne (`venstre`, sticky), så det ruller ikke ut av
   * syne. Alle rader får merke: «Attestert» grønt, «Sendt» blått, «Utkast» grått (navn og farge fra
   * `timerStatusEtikett`, samme kilde som attesteringen). Uten kryss: ingen merker, ingen kolonne.
   * Kolonnen «Status» (intern) står fortsatt som tekst, slik eksporten skriver den.
   */
  const statusKolonne = taMedUattesterte
    ? {
        bredde: 96,
        ren: true,
        hode: t("timer.eksport.kolStatus"),
        celle: (r: DetaljRad) => (
          <Badge variant={timerStatusEtikett(r.status).variant} data-status={r.status}>
            {statusMap[r.status] ?? r.status}
          </Badge>
        ),
      }
    : undefined;

  /** «herav ikke attestert x,xx t» under sum-etiketten, når krysset er på og gruppen har slike timer. */
  function herav(sub: DetaljSubtotal): string {
    const timer = sub.ikkeAttestertTimer ?? 0;
    if (!taMedUattesterte || timer <= 0) return "";
    return t("firma.timer.rapport.detaljer.heravIkkeAttestert", { timer: tallICelle("timer", timer) });
  }

  // Runde 59 steg 1: sum-etiketten («Sum Kari Nordmann» og «herav ikke attestert») står i ett felt
  // over alle kolonnene foran den første summerte kolonnen, og brytes i stedet for å kuttes.
  // Første kolonne er summert (ingen plass foran) → etiketten i første tekst-kolonne som før.
  const forsteSum = aktiveKoler.findIndex((k) => SUB_FELT[k] !== undefined);
  const etikettBredde = forsteSum === -1 ? aktiveKoler.length : forsteSum;
  const etikettKol: KolKey = aktiveKoler.includes("betegnelse") ? "betegnelse" : "ansatt";

  if (isLoading) {
    return (
      <div className="rounded-lg border border-gray-200 bg-white p-8 text-center text-sm text-gray-400">
        {t("firma.timer.rapport.detaljer.laster")}
      </div>
    );
  }

  if (rader.length === 0) {
    return (
      <div className="rounded-lg border border-gray-200 bg-white p-8 text-center text-sm text-gray-400">
        {t("firma.timer.rapport.detaljer.ingenRader")}
      </div>
    );
  }

  const tabellRader: TimerRadTabellRad<DetaljRad>[] = flate.map((rad, i) => {
    if (rad.kind === "header") return { kind: "overskrift", nokkel: `h${i}`, innhold: rad.overskrift };
    if (rad.kind === "rad") return { kind: "linje", nokkel: `r${i}`, data: rad.rad, underlinjer: 1 };
    const erGrand = rad.kind === "grandtotal";
    const navn = erGrand
      ? t("firma.timer.rapport.detaljer.grandTotal")
      : t("firma.timer.rapport.detaljer.subtotal", { navn: rad.kind === "subtotal" ? rad.nokkel : "" });
    const heravTekst = herav(rad.subtotal);
    if (etikettBredde > 0) {
      return {
        kind: "sum",
        nokkel: `s${i}`,
        sterk: erGrand,
        spenn: {
          fra: aktiveKoler[0]!,
          antall: etikettBredde,
          innhold: (
            <div data-sum-etikett="" className="whitespace-normal break-words">
              <div>{navn}</div>
              {heravTekst && (
                <div data-herav="" className="text-xs font-normal text-gray-600">
                  {heravTekst}
                </div>
              )}
            </div>
          ),
        },
        celle: (k: TimerTabellKolKey) => subtotalCelle(k as KolKey, rad.subtotal),
      };
    }
    return {
      kind: "sum",
      nokkel: `s${i}`,
      sterk: erGrand,
      celle: (k: TimerTabellKolKey) =>
        k === etikettKol ? (heravTekst ? `${navn} · ${heravTekst}` : navn) : subtotalCelle(k as KolKey, rad.subtotal),
    };
  });

  return (
    <div>
      <div className="mb-2 text-xs font-medium text-gray-500">
        {t("firma.timer.rapport.detaljer.radtelling", { count: rader.length })}
      </div>
      <TimerRadTabell
        kolonner={aktiveKoler}
        rader={tabellRader}
        celle={(k, r) => celle(k as KolKey, r)}
        venstre={statusKolonne}
        celleTittel={(k, r) => (TIMER_TABELL_KOL[k].num ? undefined : celle(k as KolKey, r))}
        innrykk={(k, r) => k === "betegnelse" && r.nivaa === 1}
        bredder={oppsett.kolonneBredder}
        onBreddeEndring={oppsett.handleBreddeEndring}
        onRekkefolgeEndring={onKolonneRekkefolge ? (ny) => onKolonneRekkefolge(ny as KolKey[]) : undefined}
      />
    </div>
  );
}

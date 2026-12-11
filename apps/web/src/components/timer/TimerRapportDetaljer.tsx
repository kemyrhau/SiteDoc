"use client";

import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import {
  byggDetaljRader,
  byggFakturaPoster,
  erPosterTall,
  posterCelleTekst,
  byggPosterTabell,
  erBlandetStatus,
  fakturaPosterKolonner,
  losTimerKolonner,
  posterRekkefolgeTilValg,
  timerStatusEtikett,
  type DetaljRadType,
  type Gruppering,
  type PosterKolonne,
  type PosterRad,
  type StatusAndel,
  type TimerKolKey,
  type TimerTabellKolKey,
} from "@sitedoc/shared";
import {
  type DetaljEksport,
  byggStatusEtiketter,
  internPosterTabell,
  posterOverskrift,
  posterSumTekst,
} from "@/lib/timer-rapport-eksport";
import { Badge } from "@sitedoc/ui";
import { TimerRadTabell, type KolInfo, type TimerRadTabellRad } from "@/components/timer/TimerRadTabell";
import { tallICelle } from "@/lib/tallformat";
import { useTabelloppsett } from "@/hooks/useTabelloppsett";

/**
 * Detaljer på timer-rapporten som «Poster» (del (b), Kenneth 2026-12-11 «Ja til begge» og «ja til begge,
 * ingen import leser lønnsfila»): én post pr. ansatt, dag, prosjekt og jobb, maskin som underlinje uten dato.
 * Tabellen bygges av `byggPosterTabell` i `@sitedoc/shared` — samme tabell som intern Excel (arket «Poster»)
 * og intern PDF, så skjermen og dokumentet er like.
 *
 * - Intern: malens kolonnevalg oversettes med `posterKolonner` (tekstkolonnene vises, skjules og flyttes;
 *   tallblokken står alltid). Flytting i hodet skriver malens valg (`posterRekkefolgeTilValg`).
 * - Ekstern (kunden): fakturagrunnlagets faste kolonner og «Arbeider n», som fila. Ikke flyttbar.
 * - Med «Ta med uattesterte» står statusmerket i den faste venstrekolonnen: postens laveste status, «Sendt +»
 *   når linjene har ulik status (fordelingen ved hover), og eget merke på en underlinje med annen status.
 *
 * Radsettet virtualiseres i `TimerRadTabell`; ingen terskel, ingen avkorting.
 */

type Mottaker = "intern" | "ekstern";

const TOM_KILDE: DetaljEksport = {
  timerader: [],
  maskinUtenTimerad: [],
  maskinIkkeEksporterbar: [],
  tillegg: [],
  utlegg: [],
};

const TOM_SETT = new Set<string>();

type LinjeData = Extract<PosterRad, { art: "post" | "under" }>;

interface Props {
  detalj: DetaljEksport | undefined;
  isLoading: boolean;
  valgteRadTyper: DetaljRadType[];
  mottaker: Mottaker;
  gruppering: Gruppering;
  /** Malens `config.kolonner` — valgt kolonnesett + rekkefølge. Tom → standardsett. */
  valgteKolonner?: string[];
  /** Flytting i hodet: nytt kolonnevalg — samme som «Velg parameter» (R19). */
  onKolonneRekkefolge?: (ny: TimerKolKey[]) => void;
  /** Ordre 11.12: «Ta med uattesterte» på — statusmerker og «herav ikke attestert». */
  taMedUattesterte?: boolean;
  /** B128: kunden ser «Arbeider n» i stedet for navnet (malens ansattVisning). */
  ansattSomNummer?: boolean;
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
  ansattSomNummer = false,
}: Props) {
  const { t, i18n } = useTranslation();
  const oppsett = useTabelloppsett({ liste: "timer-rapport-detaljer", standardKolonner: TOM_SETT, kanoniskRekkefolge: [] });

  const ekstern = mottaker === "ekstern";
  const statusMap = useMemo(() => byggStatusEtiketter(t), [t]);

  const { antallRader, tabell, detaljKoler } = useMemo(() => {
    const kilde = detalj ?? TOM_KILDE;
    const rader = byggDetaljRader(kilde, valgteRadTyper);
    if (ekstern) {
      // Kunden: fakturagrunnlagets oppsett (gruppert pr. prosjekt, faste kolonner).
      const g = byggFakturaPoster(kilde, { radTyper: valgteRadTyper });
      const tb = byggPosterTabell(g, fakturaPosterKolonner(g), {
        maskinAlltid: false,
        ansattTekst: ansattSomNummer ? (p) => t("firma.timer.rapport.faktura.arbeider", { n: String(p.ansattNummer) }) : undefined,
        sumTekst: posterSumTekst(t),
      });
      return { antallRader: rader.length, tabell: tb, detaljKoler: [] as TimerKolKey[] };
    }
    return {
      antallRader: rader.length,
      tabell: internPosterTabell(kilde, t, { radTyper: valgteRadTyper, gruppering, valgteKolonner }),
      detaljKoler: losTimerKolonner(rader, "intern", valgteKolonner),
    };
  }, [detalj, valgteRadTyper, ekstern, gruppering, valgteKolonner, ansattSomNummer, t]);

  const kolonneFor = useMemo(() => new Map(tabell.kolonner.map((k, i) => [k.id, { k, i }])), [tabell]);
  // Kolonne-id-ene er TimerTabellKolKey der de finnes i den delte lista; lønnsart/tillegg/utlegg er egne.
  const kolonner = tabell.kolonner.map((k) => k.id as TimerTabellKolKey);

  function kolInfo(id: string): KolInfo | undefined {
    const funnet = kolonneFor.get(id);
    if (!funnet) return undefined;
    const { k } = funnet;
    if (k.art === "lonnsart" || k.art === "tillegg" || k.art === "utlegg") {
      return { overskrift: posterOverskrift(t, k), num: erPosterTall(k), min: 90, vekt: 0 };
    }
    if (k.art === "tekst" && (k.kol === "aktivitetMaskin" || k.kol === "post")) {
      return { overskrift: posterOverskrift(t, k), num: k.kol === "post", min: k.kol === "post" ? 56 : 150, vekt: k.kol === "post" ? 0 : 2 };
    }
    return undefined;
  }

  function tekst(k: PosterKolonne, v: string | number | null): string {
    return posterCelleTekst(k, v, i18n.language);
  }

  function celle(id: string, r: LinjeData): string {
    const funnet = kolonneFor.get(id);
    return funnet ? tekst(funnet.k, r.celler[funnet.i] ?? null) : "";
  }

  function andelTekst(a: StatusAndel): string {
    const navn = statusMap[a.status] ?? a.status;
    return a.timer > 0 ? t("firma.timer.rapport.poster.statusAndel", { status: navn, timer: tallICelle("timer", a.timer) }) : navn;
  }

  function merke(status: string, blandet: StatusAndel[] | null) {
    const navn = statusMap[status] ?? status;
    return (
      <Badge
        variant={timerStatusEtikett(status).variant}
        data-status={status}
        title={blandet ? blandet.map(andelTekst).join(" · ") : undefined}
      >
        {blandet ? t("firma.timer.rapport.poster.statusBlandet", { status: navn }) : navn}
      </Badge>
    );
  }

  const statusKolonne = taMedUattesterte
    ? {
        bredde: 96,
        ren: true,
        hode: t("timer.eksport.kolStatus"),
        celle: (r: LinjeData) =>
          r.art === "post"
            ? merke(r.status, erBlandetStatus(r) ? r.statusFordeling : null)
            : r.egetMerke
              ? merke(r.status, null)
              : null,
      }
    : undefined;

  function herav(timer: number): string {
    if (!taMedUattesterte || timer <= 0) return "";
    return t("firma.timer.rapport.detaljer.heravIkkeAttestert", { timer: tallICelle("timer", timer) });
  }

  if (isLoading) {
    return (
      <div className="rounded-lg border border-gray-200 bg-white p-8 text-center text-sm text-gray-400">
        {t("firma.timer.rapport.detaljer.laster")}
      </div>
    );
  }

  if (antallRader === 0) {
    return (
      <div className="rounded-lg border border-gray-200 bg-white p-8 text-center text-sm text-gray-400">
        {t("firma.timer.rapport.detaljer.ingenRader")}
      </div>
    );
  }

  // Sum-etiketten står i ett felt over kolonnene foran den første tallkolonnen (runde 59 steg 1).
  const forsteTall = tabell.kolonner.findIndex((k) => k.art !== "tekst");
  const etikettBredde = forsteTall === -1 ? kolonner.length : forsteTall;
  const antallPoster = tabell.rader.filter((r) => r.art === "post").length;

  const tabellRader: TimerRadTabellRad<LinjeData>[] = tabell.rader.map((rad, i) => {
    if (rad.art === "gruppe") return { kind: "overskrift", nokkel: `g${i}`, innhold: rad.navn };
    if (rad.art === "post" || rad.art === "under") {
      return { kind: "linje", nokkel: `${rad.art}${i}`, data: rad, underlinjer: 1 };
    }
    const navn = String(rad.celler[0] ?? "");
    const heravTekst = herav(rad.ikkeAttestertTimer);
    const sumCelle = (k: TimerTabellKolKey) => {
      const funnet = kolonneFor.get(k);
      return funnet && funnet.i >= etikettBredde ? tekst(funnet.k, rad.celler[funnet.i] ?? null) : "";
    };
    return {
      kind: "sum",
      nokkel: `s${i}`,
      sterk: rad.art === "total",
      spenn: {
        fra: kolonner[0]!,
        antall: Math.max(1, etikettBredde),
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
      celle: sumCelle,
    };
  });

  return (
    <div>
      <div className="mb-2 text-xs font-medium text-gray-500" data-posttelling="">
        {t("firma.timer.rapport.poster.telling", { count: antallPoster })}
      </div>
      <TimerRadTabell
        kolonner={kolonner}
        rader={tabellRader}
        celle={(k, r) => celle(k, r)}
        venstre={statusKolonne}
        celleTittel={(k, r) => (kolInfo(k)?.num ? undefined : celle(k, r) || undefined)}
        innrykk={(k, r) => k === ("aktivitetMaskin" as TimerTabellKolKey) && r.art === "under"}
        linjeKlasse={(r) => (r.sistIPost ? "border-b border-gray-300" : undefined)}
        kolInfo={kolInfo}
        bredder={oppsett.kolonneBredder}
        onBreddeEndring={oppsett.handleBreddeEndring}
        onRekkefolgeEndring={
          onKolonneRekkefolge && !ekstern
            ? (ny) => onKolonneRekkefolge(posterRekkefolgeTilValg(detaljKoler, ny))
            : undefined
        }
      />
    </div>
  );
}

"use client";

import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import {
  byggDetaljRader,
  kundeTimerValgt,
  byggFakturaPoster,
  brukerLinjer,
  kategoriSumRader,
  linjerKolonner,
  linjerRekkefolgeTilValg,
  TIMER_KOL_BREDDE,
  type FakturaOppsett,
  type KategoriSum,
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
  linjerTabell,
  kategoriTekst,
  kategoriVerdiTekst,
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
  /** B127: malens oppsett. «linjer» (C) gir linjene for alle mottakere; ellers Poster. */
  oppsett?: FakturaOppsett;
  /** «Linjer»: dagssum under dager med flere linjer (Kenneth 2026-12-16). Utelatt = på. */
  dagssum?: boolean;
  /** Kundens postform: `false` = uten «Fra–til» (Kenneth 2026-12-16). Utelatt = med. */
  fraTil?: boolean;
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
  oppsett: malOppsett = "poster",
  dagssum,
  fraTil,
}: Props) {
  const { t, i18n } = useTranslation();
  const oppsett = useTabelloppsett({ liste: "timer-rapport-detaljer", standardKolonner: TOM_SETT, kanoniskRekkefolge: [] });

  const ekstern = mottaker === "ekstern";
  const linjer = brukerLinjer({ oppsett: malOppsett });
  const statusMap = useMemo(() => byggStatusEtiketter(t), [t]);

  const { antallRader, tabell, detaljKoler, kategoriSum } = useMemo((): {
    antallRader: number;
    tabell: ReturnType<typeof internPosterTabell>;
    detaljKoler: TimerKolKey[];
    kategoriSum: KategoriSum | null;
  } => {
    const kilde = detalj ?? TOM_KILDE;
    const rader = byggDetaljRader(kilde, valgteRadTyper);
    if (linjer) {
      // Oppsett «Linjer» (C, ordre 2026-12-12): én linje pr. registrering, dato og ansatt én gang pr. jobb.
      const tb = linjerTabell(kilde, t, {
        radTyper: valgteRadTyper,
        mottaker,
        gruppering,
        valgteKolonner,
        ansattSomNummer: ekstern && ansattSomNummer,
        dagssum,
        sprak: i18n.language,
      });
      return { antallRader: rader.length, tabell: tb, detaljKoler: linjerKolonner(rader, mottaker, valgteKolonner), kategoriSum: tb.kategoriSum };
    }
    if (ekstern) {
      // Kunden: fakturagrunnlagets oppsett (gruppert pr. prosjekt, faste kolonner).
      const g = byggFakturaPoster(kilde, { radTyper: valgteRadTyper });
      const tb = byggPosterTabell(g, fakturaPosterKolonner(g, { fraTil }), {
        maskinAlltid: false,
        ansattTekst: ansattSomNummer ? (p) => t("firma.timer.rapport.faktura.arbeider", { n: String(p.ansattNummer) }) : undefined,
        sumTekst: posterSumTekst(t),
        timerSum: kundeTimerValgt(rader, valgteKolonner),
      });
      return { antallRader: rader.length, tabell: tb, detaljKoler: [] as TimerKolKey[], kategoriSum: null };
    }
    return {
      antallRader: rader.length,
      tabell: internPosterTabell(kilde, t, { radTyper: valgteRadTyper, gruppering, valgteKolonner }),
      detaljKoler: losTimerKolonner(rader, "intern", valgteKolonner),
      kategoriSum: null,
    };
  }, [detalj, valgteRadTyper, ekstern, linjer, mottaker, gruppering, valgteKolonner, ansattSomNummer, dagssum, fraTil, i18n.language, t]);

  const kolonneFor = useMemo(() => new Map(tabell.kolonner.map((k, i) => [k.id, { k, i }])), [tabell]);
  // Kolonne-id-ene er TimerTabellKolKey der de finnes i den delte lista; lønnsart/tillegg/utlegg er egne.
  const kolonner = tabell.kolonner.map((k) => k.id as TimerTabellKolKey);

  function kolInfo(id: string): KolInfo | undefined {
    const funnet = kolonneFor.get(id);
    if (!funnet) return undefined;
    const { k } = funnet;
    if (k.art === "linje") {
      const b = TIMER_KOL_BREDDE[k.kol];
      return { overskrift: posterOverskrift(t, k), num: erPosterTall(k), min: b.min, vekt: b.vekt };
    }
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
  const forsteTall = tabell.kolonner.findIndex((k) => (k.art === "linje" ? erPosterTall(k) : k.art !== "tekst"));
  const etikettBredde = forsteTall === -1 ? kolonner.length : forsteTall;
  const antallPoster = tabell.rader.filter((r) => r.art === "post").length;
  const antallLinjer = tabell.rader.filter((r) => r.art === "post" || r.art === "under").length;

  const tabellRader: TimerRadTabellRad<LinjeData>[] = tabell.rader.map((rad, i) => {
    if (rad.art === "gruppe") return { kind: "overskrift", nokkel: `g${i}`, innhold: rad.navn };
    if (rad.art === "post" || rad.art === "under") {
      return { kind: "linje", nokkel: `${rad.art}${i}`, data: rad, underlinjer: 1 };
    }
    const navn = String(rad.celler[0] ?? "");
    const heravTekst = herav(rad.ikkeAttestertTimer);
    // Etiketten slutter ved første celle med innhold, så dagssummens Fra og Til står under sine kolonner
    // (Kenneth 2026-12-16: «sumlinjen viser fra til hele dagen»; runde 69 steg 2 så dem skjult under etiketten).
    let spennBredde = Math.max(1, etikettBredde);
    for (let ci = 1; ci < etikettBredde; ci++) {
      const c = rad.celler[ci];
      if (c != null && c !== "") {
        spennBredde = ci;
        break;
      }
    }
    const sumCelle = (k: TimerTabellKolKey) => {
      const funnet = kolonneFor.get(k);
      return funnet && funnet.i >= spennBredde ? tekst(funnet.k, rad.celler[funnet.i] ?? null) : "";
    };
    return {
      kind: "sum",
      nokkel: `s${i}`,
      sterk: rad.art === "total",
      spenn: {
        fra: kolonner[0]!,
        antall: spennBredde,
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
        {linjer
          ? t("firma.timer.rapport.linjer.telling", { count: antallLinjer, jobber: String(antallPoster) })
          : t("firma.timer.rapport.poster.telling", { count: antallPoster })}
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
          onKolonneRekkefolge && linjer
            ? (ny) => onKolonneRekkefolge(linjerRekkefolgeTilValg(detaljKoler, ny))
            : onKolonneRekkefolge && !ekstern
              ? (ny) => onKolonneRekkefolge(posterRekkefolgeTilValg(detaljKoler, ny))
              : undefined
        }
      />
      {kategoriSum && <KategoriSumTabell ks={kategoriSum} />}
    </div>
  );
}

/** «Sum pr. kategori» under linjene (oppsett «Linjer»): timer pr. lønnsart, maskintimer pr. maskin, tillegg, utlegg. */
function KategoriSumTabell({ ks }: { ks: KategoriSum }) {
  const { t, i18n } = useTranslation();
  const rader = kategoriSumRader(ks);
  if (rader.length === 0) return null;
  return (
    <div className="mt-4 max-w-md" data-kategorisum="">
      <div className="mb-1 text-sm font-semibold text-gray-700">{t("firma.timer.rapport.linjer.sumKategori")}</div>
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-gray-300 text-left text-xs text-gray-500">
            <th className="py-1 pr-3 font-medium">{t("firma.timer.rapport.faktura.kategori")}</th>
            <th className="py-1 pr-3 font-medium" />
            <th className="py-1 text-right font-medium">{t("firma.timer.rapport.faktura.mengde")}</th>
          </tr>
        </thead>
        <tbody>
          {rader.map((r, i) => (
            <tr key={i} className="border-b border-gray-100" data-kategori={r.kategori}>
              <td className="py-1 pr-3 text-gray-600">{kategoriTekst(t, r)}</td>
              <td className="py-1 pr-3">{r.navn}</td>
              <td className="py-1 text-right tabular-nums">{kategoriVerdiTekst(t, r, i18n.language)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

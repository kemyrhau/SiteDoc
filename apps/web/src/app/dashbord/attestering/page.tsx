"use client";

// w10b (plan web-timeføring § 4.6/§ 4.10): ÉN attestering på firmanivå. Flyttet fra
// /dashbord/firma/timer/attestering (som nå sender hit). Firma-admin ser hele firmaet som før;
// prosjektlederen ser sedlene med rader på sine prosjekter og attesterer bare dem
// (`kanAttestereFirma.omfang`, `prosjektKontekst`), uten ukeavvik, ukeoversikt og avdeling.
//
// T7-4f-3 (2026-05-16): Firma-attestering-liste. Alle tre visningene er den delte
// tabellen AttesteringTabell (spec prosjektkort-kortid d2b-1 § 12.8.5, d2b-2 R12):
// «Per prosjekt» og «Per ansatt» er grupperinger av samme rader, og ukeoversikten over
// tabellen erstatter pivotene. Nedtrekkene er kolonnefiltre i tabellhodet (§ 12.5).

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { useTranslation } from "react-i18next";
import { trpc } from "@/lib/trpc";
import { Button, Modal, Spinner } from "@sitedoc/ui";
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  LayoutList,
  FolderKanban,
  Users,
} from "lucide-react";
import type { NormtakBruddData } from "@sitedoc/shared";
import { SonetonetSidehode } from "@/components/layout/SonetonetSidehode";
import { useAttesteringsFirma } from "@/components/attestering/useAttesteringsFirma";
import type {
  MaskinRad,
  TilleggRad,
  TimerRad,
} from "@/components/attestering/attestering-buckets";
import { AttesteringTabell } from "@/components/attestering/AttesteringTabell";
import { Ukeoversikt } from "@/components/attestering/Ukeoversikt";
import { useAttesteringModell } from "@/components/attestering/useAttesteringModell";
import type { AttSedel } from "@/components/attestering/attestering-tabell";
import { attesterteMedUkevarsel, linjeKanTrekkes, type AttUke } from "@/components/attestering/ukelinje";
import { formaterTimer } from "@/lib/tallformat";
import { HjelpKnapp, HjelpFane } from "@/components/hjelp/HjelpModal";
import { aarValg, isoUke, ukeOffsetForAar } from "@/components/attestering/ukevalg";
import { SokbarNedtrekk } from "@/components/timer/SokbarNedtrekk";

/* ------------------------------------------------------------------ */
/*  Typer                                                               */
/* ------------------------------------------------------------------ */

type Ansatt = {
  id: string;
  name: string | null;
  email: string;
  ansattnummer: string | null;
  avdelingId: string | null;
};

// Utlegg-rad slik dagskortet trenger den: beløp + kategorinavn. Speiler
// server-`select` (id/belop/expenseCategory.navn) — INGEN kommentar/vedlegg.
// `belop` er Decimal serialisert (unknown → Number ved mapping).
type UtleggRad = {
  id: string;
  belop: unknown;
  expenseCategory: { navn: string } | null;
};

type AttesteringRad = {
  id: string;
  dato: Date | string;
  totaltimer: number;
  antallRader: number;
  tilleggHarKrav: boolean;
  dagsnorm: number;
  redigerTillatt: boolean;
  // B5 (2026-05-27): pauseMin trengs for maskin-av-arbeid-invarianten
  // i tabellen. Server returnerer feltet via ...s-spread i
  // hentTilAttesteringFirma — eksplisitt her for type-fanging.
  pauseMin: number;
  beskrivelse: string | null;
  aktivitet: { id: string; navn: string; kode: string | null } | null;
  ansatt: Ansatt | null;
  prosjekt: { id: string; name: string; internalProjectNumber: string | null } | null;
  timer: TimerRad[];
  tillegg: TilleggRad[];
  maskiner: MaskinRad[];
  // Dagskort: utlegg (beløp + kategorinavn via server-include; INGEN vedlegg).
  utlegg: UtleggRad[];
  // T.11: leder-synlighet — maskinarbeid uten gyldig maskinførerbevis.
  manglerMaskinforerbevis: boolean;
  // LAG 2 D1: sedelens norm-status (DailySheet.normStatus, via ...s-spread i
  // hentTilAttesteringFirma). Driver norm-merket i dagsraden.
  normStatus: "server" | "cachet" | "ukjent" | null;
  // V19-C (C-2): uavklart PC/mobil-overlapp (DailySheet.konfliktVentendeSiden, via
  // ...s-spread). Blokkerer ✓ i tabellen. Lista leser ALDRI forslagsradene (M15).
  konfliktVentendeSiden: Date | string | null;
  // B10 (§ 11.10.4): fravær med tak over dagsnormen; null = intet brudd. Sperrer ✓.
  fravaerNormtakBrudd: NormtakBruddData | null;
  // ORDRE 2 STEG 1/2: server-avledet overtidsgrunnlag (dag-nivå) + ukenorm.
  overtidsgrunnlag: {
    sumOrdinaert: number;
    sumOvertid: number;
    beregnetOvertid: number;
    avvik: boolean;
    // F-F1 (kort-id-spec § 11.10.4): dagens timer med fravær bare inntil normen.
    ukeTimer?: number;
  } | null;
  ukenorm: number;
};

/* ------------------------------------------------------------------ */
/*  Helpers                                                             */
/* ------------------------------------------------------------------ */

function getUkestart(offset: number): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  const dag = d.getDay() === 0 ? 6 : d.getDay() - 1;
  d.setDate(d.getDate() - dag + offset * 7);
  return d;
}

/** R33-B: ukeforskyvningen (som `getUkestart`) til uka som inneholder `dato` (YYYY-MM-DD). */
function ukeOffsetFor(dato: string): number {
  const d = new Date(`${dato}T12:00:00`);
  d.setHours(0, 0, 0, 0);
  const dag = d.getDay() === 0 ? 6 : d.getDay() - 1;
  d.setDate(d.getDate() - dag);
  return Math.round((d.getTime() - getUkestart(0).getTime()) / (7 * 86_400_000));
}

function getUkeslutt(start: Date): Date {
  const d = new Date(start);
  d.setDate(d.getDate() + 6);
  return d;
}

function isoDato(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function ukeNummer(d: Date): number {
  const tmp = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dayNum = tmp.getUTCDay() || 7;
  tmp.setUTCDate(tmp.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(tmp.getUTCFullYear(), 0, 1));
  return Math.ceil(((tmp.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
}

function formatDato(d: Date | string): string {
  return new Date(d).toLocaleDateString("no-NB", {
    day: "2-digit",
    month: "short",
    weekday: "short",
  });
}

/* ------------------------------------------------------------------ */
/*  Hovedside                                                           */
/* ------------------------------------------------------------------ */

export default function AttesteringSide() {
  const { t } = useTranslation();
  const { orgId: valgtOrgId, firmaer, laster: firmaLaster } = useAttesteringsFirma();
  const orgId = valgtOrgId ?? undefined;
  const router = useRouter();
  const searchParams = useSearchParams();
  const pathname = usePathname();

  // Retur-navigasjon (2026-08-23): visning/uke/fane leves i URL-en så «Tilbake til
  // oversikt» fra detaljsiden gjenoppretter konteksten, og en URL kan deles. Ekspandert
  // rad + scroll bevisst UTELATT — visning + uke er nok til å finne konteksten på ett blikk.
  // ORDRE 2 STEG 2 (D3): visningsvelger — Sedler (dagens) · Per prosjekt · Per ansatt.
  const [visning, setVisning] = useState<"sedler" | "prosjekt" | "ansatt">(() => {
    // A4 (B50 A): «Etter ansatt» er standardvisningen — ukelinja står der.
    const v = searchParams.get("visning");
    return v === "prosjekt" || v === "sedler" ? v : "ansatt";
  });
  const [ukeOffset, setUkeOffset] = useState<number>(() => {
    const u = Number(searchParams.get("uke"));
    return Number.isInteger(u) ? u : 0;
  });
  const [returnerId, setReturnerId] = useState<string | null>(null);
  // T7-5e: fane-toggle mellom venter på attestering ("sent") og attestert
  // ("accepted"). Attestert-fanen er read-only — knapper og redigering skjult.
  // R33-R (Kenneth 2026-12-03 «Ja, egen gruppe «Til retting»»): tredje fane "returned" —
  // dager returnert til arbeideren og ikke sendt på nytt. Skrivebeskyttet som «Attestert».
  const [aktivFane, setAktivFane] = useState<"sent" | "accepted" | "returned">(() => {
    const f = searchParams.get("fane");
    return f === "accepted" || f === "returned" ? f : "sent";
  });

  // Speil visning/uke/fane til URL-en (router.replace — ikke history-push, ikke back).
  // Én retning: state → URL. Init-lesingen skjer i useState over, så ingen løkke.
  useEffect(() => {
    const p = new URLSearchParams();
    p.set("visning", visning);
    p.set("uke", String(ukeOffset));
    p.set("fane", aktivFane);
    // B6: firmaet står i adressen bare når det er flere å velge mellom.
    if (firmaer.length > 1 && orgId) p.set("firma", orgId);
    router.replace(`${pathname}?${p.toString()}`, { scroll: false });
  }, [visning, ukeOffset, aktivFane, pathname, router, firmaer.length, orgId]);

  const velgFirma = (id: string) => {
    const p = new URLSearchParams(searchParams.toString());
    p.set("firma", id);
    router.replace(`${pathname}?${p.toString()}`, { scroll: false });
  };

  const ukestart = useMemo(() => getUkestart(ukeOffset), [ukeOffset]);
  const ukeslutt = useMemo(() => getUkeslutt(ukestart), [ukestart]);
  const ukeNr = useMemo(() => ukeNummer(ukestart), [ukestart]);
  // w1: året står i årsvelgeren (datoen i tabellen er «17.11.»).
  const visAar = useMemo(() => isoUke(ukestart).aar, [ukestart]);

  const { data: tilgang, isLoading: tilgangLaster } =
    trpc.timer.dagsseddel.kanAttestereFirma.useQuery(
      { organizationId: orgId! },
      { enabled: !!orgId },
    );
  // w10b: `omfang` — «alle» (firma-admin), «prosjekter» (prosjektleder) eller «ingen».
  const kanAttestere = !!tilgang && tilgang.omfang !== "ingen";
  const erFirmaAdmin = tilgang?.omfang === "alle";
  const prosjektKontekst = useMemo(
    () => (tilgang?.omfang === "prosjekter" ? new Set(tilgang.prosjektIder) : undefined),
    [tilgang],
  );

  // T7-5e: to parallelle queries (samme uke-vindu, ulik status) for å vise
  // badge-tall på begge faner uten å bytte fane.
  const { data: sentRaderRaw, isLoading: sentLaster } =
    trpc.timer.dagsseddel.hentTilAttesteringFirma.useQuery(
      {
        organizationId: orgId!,
        fraOgMed: isoDato(ukestart),
        tilOgMed: isoDato(ukeslutt),
        status: "sent",
      },
      { enabled: !!orgId && kanAttestere },
    );
  const { data: acceptedRaderRaw, isLoading: acceptedLaster } =
    trpc.timer.dagsseddel.hentTilAttesteringFirma.useQuery(
      {
        organizationId: orgId!,
        fraOgMed: isoDato(ukestart),
        tilOgMed: isoDato(ukeslutt),
        status: "accepted",
      },
      { enabled: !!orgId && kanAttestere },
    );
  const { data: returnedRaderRaw, isLoading: returnedLaster } =
    trpc.timer.dagsseddel.hentTilAttesteringFirma.useQuery(
      {
        organizationId: orgId!,
        fraOgMed: isoDato(ukestart),
        tilOgMed: isoDato(ukeslutt),
        status: "returned",
      },
      { enabled: !!orgId && kanAttestere },
    );
  // SL2 (vedtak-timer-web § Slettet og korrigert punkt 1–2, L2): hendelsene i uka gir tallet i
  // lenken «Slettet og korrigert (N)» og merket «N slettet» pr. dag. Selve visningen er egen side;
  // attesteringskortet viser ingen slettede linjer.
  const { data: skDager } = trpc.timer.dagsseddel.slettetOgKorrigert.useQuery(
    { organizationId: orgId!, fraOgMed: isoDato(ukestart), tilOgMed: isoDato(ukeslutt) },
    { enabled: !!orgId && kanAttestere },
  );
  const skAntall = useMemo(() => (skDager ?? []).reduce((n, d) => n + d.hendelser.length, 0), [skDager]);
  const skSlettetPrSedel = useMemo(() => {
    const m = new Map<string, { antall: number; dato: string; userId: string }>();
    for (const d of skDager ?? []) if (d.antallSlettet > 0) m.set(d.sedelId, { antall: d.antallSlettet, dato: d.dato, userId: d.ansatt.id });
    return m;
  }, [skDager]);
  const skHref = useCallback(
    (ekstra?: Record<string, string>) => {
      const p = new URLSearchParams({ uke: String(ukeOffset) });
      if (firmaer.length > 1 && orgId) p.set("firma", orgId);
      for (const [k, v] of Object.entries(ekstra ?? {})) p.set(k, v);
      return `/dashbord/attestering/slettet-korrigert?${p.toString()}`;
    },
    [ukeOffset, firmaer.length, orgId],
  );
  const slettetMerke = useCallback(
    (sheetId: string) => {
      const m = skSlettetPrSedel.get(sheetId);
      if (!m) return null;
      return (
        <Link
          href={skHref({ dag: m.dato, ansatt: m.userId })}
          title={t("timer.slettetKorrigert.merkeTittel")}
          data-sk-merke=""
          className="whitespace-nowrap rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 hover:bg-amber-100"
        >
          {t("timer.slettetKorrigert.merke", { antall: m.antall })}
        </Link>
      );
    },
    [skSlettetPrSedel, skHref, t],
  );
  // R33-B (Kenneth 2026-12-03 «1 merke + teller på web»): åpne forespørsler om retur i firmaet,
  // uavhengig av uka. Telleren står i fanerekka bare når det finnes en; trykk viser den eldste.
  const { data: returForesporsler } = trpc.timer.dagsseddel.returForesporsler.useQuery(
    { organizationId: orgId! },
    { enabled: !!orgId && kanAttestere },
  );
  const antallReturForesporsler = returForesporsler?.length ?? 0;
  const visEldsteReturForesporsel = () => {
    const eldste = returForesporsler?.[0];
    if (!eldste) return;
    setUkeOffset(ukeOffsetFor(eldste.dato));
    setAktivFane(eldste.status === "accepted" ? "accepted" : "sent");
  };
  const sentRader = useMemo(() => (sentRaderRaw ?? []) as unknown as AttesteringRad[], [sentRaderRaw]);
  const acceptedRader = useMemo(() => (acceptedRaderRaw ?? []) as unknown as AttesteringRad[], [acceptedRaderRaw]);
  const returnedRader = useMemo(() => (returnedRaderRaw ?? []) as unknown as AttesteringRad[], [returnedRaderRaw]);
  const rader = aktivFane === "sent" ? sentRader : aktivFane === "accepted" ? acceptedRader : returnedRader;
  const isLoading = aktivFane === "sent" ? sentLaster : aktivFane === "accepted" ? acceptedLaster : returnedLaster;
  // «Til retting» har ingen handlinger: dagen er hos arbeideren. Handlingene på hele sedelen
  // (`attester`/`returner`) sperrer `returned` på serveren; skjermen viser fanen skrivebeskyttet.
  const readOnly = aktivFane !== "sent";

  // A4 (plan § 4.17 del B, B85): ukas regnestykke kommer fra serveren på hver sedel
  // (`uke`, mandag–søndag uten reise) — skjermen regner ikke uka selv (retter AM12).
  // Samme tall for firma-admin og prosjektleder (B54 A); prosjektlederen får ikke navn
  // på andre prosjekter, bare ukas totaltall.
  const ukeForAnsatt = useMemo(() => {
    const m = new Map<string, AttUke>();
    for (const s of [...sentRader, ...acceptedRader]) {
      const uke = (s as unknown as AttSedel).uke;
      if (s.ansatt?.id && uke && !m.has(s.ansatt.id)) m.set(s.ansatt.id, uke);
    }
    return m;
  }, [sentRader, acceptedRader]);

  // Linjeteksten (ukevarselet på overtidslinja / linjene etter ukenorm), ukas tall (B85).
  // A4b: «kan trekkes» på linja er ukas tall, aldri mer enn overtiden på linja (samme prinsipp
  // som dagsmerket). Linjene som merkes når uka er under norm, er overtidslinjene (serveren).
  const ukeAvvikTekst = useCallback(
    (s: AttSedel, linjeTimer: number) => {
      const uke = s.uke;
      if (!uke || !uke.komplett) return null;
      const r = uke.regnestykke;
      const nr = ukeNummer(new Date(`${uke.ukestart}T12:00:00`));
      if (r.kanTrekkes > 0.005) {
        const n = linjeKanTrekkes(uke, linjeTimer);
        if (n <= 0.005) return null;
        return t("timer.attestering.tabell.uke.linjeKanTrekkes", { timer: formaterTimer(n), overtid: formaterTimer(r.sumOvertid) });
      }
      if (r.overIkkeFort > 0.005)
        return t("timer.attestering.tabell.ukeAvvikOver", { uke: nr, timer: formaterTimer(r.overIkkeFort), norm: formaterTimer(r.ukenorm) });
      return null;
    },
    [t],
  );

  // B53 A: på fanen «Venter» i «Etter ansatt» står attesterte dager med overtid som kan
  // trekkes under ukelinja, låst og med ↺ — uka må kunne rettes når dagen alt er attestert.
  const visteRader = useMemo(() => {
    if (aktivFane !== "sent" || visning !== "ansatt") return rader;
    const ekstra = attesterteMedUkevarsel(acceptedRader as unknown as AttSedel[]).map((s) => ({ ...s, attestertVisning: true }));
    return [...rader, ...(ekstra as unknown as AttesteringRad[])];
  }, [aktivFane, visning, rader, acceptedRader]);

  // Avdelingen gjelder hele firmaet — bare for firma-admin (w10b). Ukevarselet ser begge (B54 A).
  const dager = useAttesteringModell(orgId, visteRader as unknown as AttSedel[], {
    medAvdeling: erFirmaAdmin,
    ukeAvvikTekst,
  });

  // Bær retur-konteksten som EKSPLISITTE verdier (?fraVisning/fraUke/fraFane), ikke en
  // encodet retur-URL — sistnevnte er et open-redirect-mønster som må valideres. Detaljsiden
  // bygger tilbakeUrl av det lukkede settet; ugyldige verdier faller til standard.
  const sedelUrl = (sheetId: string) => {
    const qp = new URLSearchParams({
      fraVisning: visning,
      fraUke: String(ukeOffset),
      fraFane: aktivFane,
    });
    if (orgId) qp.set("firma", orgId);
    return `/dashbord/attestering/${sheetId}?${qp.toString()}`;
  };

  if (firmaLaster || tilgangLaster) {
    return (
      <div className="flex items-center justify-center py-12">
        <Spinner />
      </div>
    );
  }

  if (!orgId || !kanAttestere) {
    return (
      <div className="mx-auto max-w-3xl rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        <AlertCircle className="mr-1 inline-block h-4 w-4" />
        {t("timer.attestering.ingenTilgangFirma")}
      </div>
    );
  }

  const visningVelger = (
    <div className="inline-flex rounded-lg border border-gray-200 bg-gray-50 p-0.5">
      {(
        [
          { id: "sedler", ikon: LayoutList },
          { id: "prosjekt", ikon: FolderKanban },
          { id: "ansatt", ikon: Users },
        ] as const
      ).map((v) => (
        <button
          key={v.id}
          onClick={() => setVisning(v.id)}
          className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
            visning === v.id
              ? "bg-white text-blue-700 shadow-sm"
              : "text-gray-500 hover:text-gray-700"
          }`}
        >
          <v.ikon className="h-3.5 w-3.5" />
          {t(`timer.attestering.visning.${v.id}`)}
        </button>
      ))}
    </div>
  );
  const ukeNav = (
    <div className="flex items-center gap-2">
      <button
        onClick={() => setUkeOffset((o) => o - 1)}
        className="rounded border border-gray-300 p-1.5 hover:bg-gray-50"
        aria-label={t("timer.attestering.uke.label", { nr: ukeNr - 1 })}
      >
        <ChevronLeft className="h-4 w-4" />
      </button>
      <div className="min-w-[220px] text-center text-sm font-medium text-gray-900">
        {t("timer.attestering.uke.label", { nr: ukeNr })}{" "}
        <span className="text-gray-500">
          · {formatDato(ukestart)}–{formatDato(ukeslutt)}
        </span>
      </div>
      <button
        onClick={() => setUkeOffset((o) => o + 1)}
        className="rounded border border-gray-300 p-1.5 hover:bg-gray-50"
        aria-label={t("timer.attestering.uke.label", { nr: ukeNr + 1 })}
      >
        <ChevronRight className="h-4 w-4" />
      </button>
      {/* w1: bytt år i én handling — samme uke i det valgte året. */}
      <select
        value={visAar}
        onChange={(e) => setUkeOffset(ukeOffsetForAar(ukestart, Number(e.target.value)))}
        aria-label={t("timer.attestering.uke.aar")}
        className="rounded border border-gray-300 bg-white px-2 py-1 text-sm text-gray-900 hover:bg-gray-50"
      >
        {aarValg(new Date(), visAar).map((a) => (
          <option key={a} value={a}>
            {a}
          </option>
        ))}
      </select>
      {ukeOffset !== 0 && (
        <button
          onClick={() => setUkeOffset(0)}
          className="ml-2 text-xs text-blue-600 hover:underline"
        >
          {t("timer.attestering.uke.iDag")}
        </button>
      )}
    </div>
  );

  // O13-tillegg (vedtak-timer-web § Dagsvisningen): attesteringen har ikke `max-w-7xl` (1 280 px)
  // som andre sider — tabellen er 1 296 px, og Avvik og Beløp skal synes uten rulling der
  // skjermen har plass (1 790 px). Smalere skjerm ruller tabellen sideveis som før.
  return (
    <div className="min-w-0">
      <SonetonetSidehode sone="firma" className="mb-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold text-gray-900">{t("timer.attestering.tittel")}</h1>
            <p className="mt-1 text-sm text-gray-600">{t("firma.timer.attesteringBeskrivelse")}</p>
          </div>
          <div className="flex items-center gap-2">
            <Link href={skHref()} data-sk-lenke="" className="whitespace-nowrap text-sm text-blue-600 hover:underline">
              {skAntall > 0 ? t("timer.slettetKorrigert.lenkeAntall", { antall: skAntall }) : t("timer.slettetKorrigert.lenke")}
            </Link>
            {firmaer.length > 1 && (
              <SokbarNedtrekk
                value={orgId}
                onChange={(e) => velgFirma(e.target.value)}
                aria-label={t("firma.velgFirma")}
                className="rounded border border-gray-300 bg-white px-2 py-1 text-sm text-gray-900 hover:bg-gray-50"
              >
                {firmaer.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.navn}
                  </option>
                ))}
              </SokbarNedtrekk>
            )}
        <HjelpKnapp>
          <HjelpFane tittel={t("timer.attestering.tabell.hjelp.tittel")}>
            <p>{t("firma.timer.attesteringBeskrivelse")}</p>
            <p className="mt-2">{t("timer.attestering.hjelp.omfang")}</p>
            <p className="mt-2">{t("timer.attestering.hjelp.tilRetting")}</p>
            <p className="mt-2">{t("timer.attestering.hjelp.returForesporsel")}</p>
            <p className="mt-2">{t("timer.attestering.tabell.hjelp.struktur")}</p>
            <p className="mt-2">{t("timer.attestering.tabell.hjelp.dato")} {t("timer.attestering.tabell.hjelp.aar")}</p>
            <p className="mt-2">{t("timer.attestering.tabell.hjelp.handlinger")}</p>
            <p className="mt-2">{t("timer.attestering.tabell.hjelp.merker")}</p>
            <p className="mt-2">{t("timer.attestering.tabell.hjelp.retting")}</p>
            <p className="mt-2">{t("timer.attestering.tabell.hjelp.retur")}</p>
            <p className="mt-2">{t("timer.attestering.tabell.hjelp.reise")}</p>
            <p className="mt-2">{t("timer.attestering.tabell.hjelp.registrering")}</p>
            <p className="mt-2">{t("timer.attestering.tabell.hjelp.verktoy")}</p>
            <p className="mt-2">{t("timer.attestering.tabell.hjelp.grupperinger")}</p>
            <p className="mt-2">{t("timer.attestering.tabell.hjelp.ukeavvik")}</p>
            <p className="mt-2">{t("timer.attestering.tabell.hjelp.kvittering")}</p>
          </HjelpFane>
        </HjelpKnapp>
          </div>
        </div>
      </SonetonetSidehode>

      {/* T7-5e: Fane-toggle [Venter på attestering ●N] [Til retting ●K] [Attestert ●M] (R33-R) */}
      <div className="mb-4 flex gap-2 border-b border-gray-200">
        {(
          [
            { fane: "sent", tekst: t("timer.attestering.fane.venter"), antall: sentRader.length },
            { fane: "returned", tekst: t("timer.attestering.fane.tilRetting"), antall: returnedRader.length },
            { fane: "accepted", tekst: t("timer.attestering.fane.attestert"), antall: acceptedRader.length },
          ] as const
        ).map((f) => (
          <button
            key={f.fane}
            data-fane={f.fane}
            onClick={() => setAktivFane(f.fane)}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium transition-colors ${
              aktivFane === f.fane
                ? "border-blue-600 text-blue-700"
                : "border-transparent text-gray-500 hover:text-gray-700"
            }`}
          >
            {f.tekst}
            {f.antall > 0 && (
              <span
                className={`ml-2 inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 text-xs font-semibold ${
                  aktivFane === f.fane
                    ? "bg-blue-100 text-blue-700"
                    : "bg-gray-100 text-gray-600"
                }`}
              >
                {f.antall}
              </span>
            )}
          </button>
        ))}
        {antallReturForesporsler > 0 && (
          <button
            type="button"
            data-retur-teller=""
            onClick={visEldsteReturForesporsel}
            className="mb-1 ml-auto self-center whitespace-nowrap rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800 hover:bg-amber-100"
          >
            {t("timer.returForesporsel.teller", { antall: antallReturForesporsler })}
          </button>
        )}
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <Spinner />
        </div>
      ) : (
        <AttesteringTabell
          dager={dager}
          orgId={orgId}
          readOnly={readOnly}
          gruppering={visning === "sedler" ? "dag" : visning}
          verktoy={<>{visningVelger}{ukeNav}</>}
          ukeoversikt={
            erFirmaAdmin
              ? (api) => (
                  <Ukeoversikt
                    api={api}
                    ukestart={ukestart}
                    akse={visning === "prosjekt" ? "prosjekt" : "ansatt"}
                    ukeFor={(id) => ukeForAnsatt.get(id) ?? null}
                  />
                )
              : undefined
          }
          prosjektKontekst={prosjektKontekst}
          sedelUrl={sedelUrl}
          onReturnerDag={(id) => setReturnerId(id)}
          slettetMerke={slettetMerke}
        />
      )}

      {returnerId && (
        <ReturnerDialog
          sheetId={returnerId}
          onLukk={() => setReturnerId(null)}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  ReturnerDialog                                                      */
/* ------------------------------------------------------------------ */

function ReturnerDialog({
  sheetId,
  onLukk,
}: {
  sheetId: string;
  onLukk: () => void;
}) {
  const { t } = useTranslation();
  const utils = trpc.useUtils();
  const [kommentar, setKommentar] = useState("");
  const [feil, setFeil] = useState<string | null>(null);

  const returner = trpc.timer.dagsseddel.returner.useMutation({
    onSuccess: () => {
      void utils.timer.dagsseddel.hentTilAttesteringFirma.invalidate();
      void utils.timer.dagsseddel.returForesporsler.invalidate();
      onLukk();
    },
    onError: (e: { message: string }) => setFeil(e.message),
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFeil(null);
    if (!kommentar.trim()) {
      setFeil(t("timer.attestering.kommentarPaakrevd"));
      return;
    }
    returner.mutate({ id: sheetId, kommentar: kommentar.trim() });
  }

  return (
    <Modal
      open={true}
      onClose={onLukk}
      title={t("timer.attestering.returnerTittel")}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <p className="text-sm text-gray-600">
          {t("timer.attestering.returnerDagBeskrivelse")}
        </p>
        <div>
          <label className="mb-1 block text-sm font-medium text-gray-700">
            {t("timer.attestering.kommentar")}
          </label>
          <textarea
            value={kommentar}
            onChange={(e) => setKommentar(e.target.value)}
            rows={4}
            placeholder={t("timer.attestering.kommentarPlaceholder")}
            className="w-full rounded border border-gray-300 px-3 py-2 text-sm"
            autoFocus
            required
          />
        </div>
        {feil && <p className="text-sm text-red-600">{feil}</p>}
        <div className="flex justify-end gap-3 pt-2">
          <Button type="button" variant="secondary" onClick={onLukk}>
            {t("handling.avbryt")}
          </Button>
          <Button
            type="submit"
            disabled={returner.isPending || !kommentar.trim()}
          >
            {returner.isPending
              ? t("handling.lagrer")
              : t("timer.attestering.returnerDag")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

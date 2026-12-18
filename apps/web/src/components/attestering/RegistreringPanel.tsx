"use client";

import { useEffect, useMemo, useState, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import { Pencil, X } from "lucide-react";
import { effektiveTimerFraSpenn, erArbeidstidReise, erReiseLonnsart, maskinHoystPerRad, overMaskinHoyst, type ErReiseKontekst } from "@sitedoc/shared";
import { trpc } from "@/lib/trpc";
import { formaterNorsk } from "@/lib/timer-rapport-eksport";
import { formaterMengde, formaterTimer } from "@/lib/tallformat";
import { rundTilNarmeste } from "@/lib/tidsrunding";
import { Kvitteringer } from "./Kvitteringer";
import { ReiseRadMerke } from "./ReiseRadMerke";
import { reiseArbeidHover } from "./reiseArbeidHover";
import { ReiseRettVindu } from "./ReiseRettVindu";
import { LinjeRettVindu, type LinjeRett } from "./LinjeRettVindu";
import type { AttKort, AttLinje, AttMaskin, AttSedel, AttTimer, AttVare, FlyttMaal } from "./attestering-tabell";
import { jobbensBeskrivelser } from "../timer/BeskrivelseHover";
import { KortMal, KortRad } from "@/components/timer/kort";
import { LagtTilMerke, LagtTilProvider } from "@/components/timer/KorrigertMerke";
import { LeggTilLinje, type LeggTilJobb, type LeggTilType } from "./LeggTilLinje";
import { AngreDelOpp, DelOppKnapp, DelOppVindu, DeltLinjeFelt, DeltMerke, StedVelger, finnDelt, useFlyttTilKort, type DeltOppslag, type DeltRadType } from "@/components/timer/del-opp";
import { attestantProsjekter } from "./attestantProsjekter";

/**
 * Registreringen åpnet under linja (web-timeføring w5, bilde 7 og 8). Viser jobben (kortet)
 * slik den ble ført, i de sju delene: Fra–til · Lønnsart · Hva gjorde du? · Maskiner · Varer ·
 * Tillegg · Utlegg. Underprosjektet gjelder hele jobben (`flyttTimerRadEco` med `helJobb`).
 *
 *  - Underprosjekt: knapper til og med 6, søkbar nedtrekk over det (B11). Krever bare
 *    attesteringsrett, som flyttingen alltid har gjort (WM54).
 *  - w15g (§ 4.15 del F, F63): kortet er informasjonsstatus — linjene er tekst. Fra, til, pause
 *    (på linja som bærer den), lønnsart, maskintimer og antall rettes i vinduet bak ✎ på linja
 *    (`LinjeRettVindu`), med én `rettRadFelt` ved «Lagre». Krever firmavalget «rediger ved
 *    attestering» (B10), som før. w10a (A1): timene rettes aldri alene; de regnes ut av fra, til
 *    og pause og sendes i samme kall. Avviser serveren, står grunnen i vinduet.
 *  - «✎ Rediger jobben» øverst; ✂ er tatt ut (§ 4.21, Kenneth 30.11 — «Del opp» og «→ Kort B» erstatter). Linjene i tabellen har
 *    ingen knapper. Beskrivelsen og dagens kommentar kan leses, ikke rettes (A6).
 *  - «Del opp» deler hele jobben ved et klokkeslett (`delJobb`): timene pr. del regner
 *    serveren ut (forhåndsvisning før lagring).
 *  - w12 (§ 4.11 C5–C7): del 1–7 regnes av arbeidsradene. Reisen står i del 8 «Reise», som bare
 *    vises når jobben har reise. Et kort med bare reise har ikke underprosjektvalget i hodet.
 *  - w15f (§ 4.15 del E): reiselinja i del 8 er tekst «fra–til · lønnsart · prosjekt · byggeplass ·
 *    underprosjekt» med ✎. ✎ åpner «Rett reisen» (`ReiseRettVindu`): start, slutt, prosjekt,
 *    byggeplass og underprosjekt. Lønnsarten på reisen rettes i «✎ Rediger jobben».
 *  - D2a (skissen `d2ab-losning.png`): etter «Del opp» står kort A og B åpne side om side
 *    (`parRolle`), med merket «Kort A»/«Kort B» i hodet. Del 8 «Reise» vises alltid når
 *    attestanten kan rette kortet, så en reise kan flyttes inn.
 *  - D2b: linjene under Maskiner, Varer, Tillegg, Utlegg og Reise har en flytteknapp
 *    (`flyttLinjeTilKort`). I paret «→ Kort B» / «← Kort A»; alene «→ underprosjekt · fra–til»
 *    for ett mål, «→ Flytt til ▾» for flere, ingen knapp uten mål. Vare åpner et mengdefelt.
 */

/** Til og med så mange underprosjekter vises som knapper (B11). */
export const UNDERPROSJEKT_KNAPPER_MAKS = 6;

export type Eco = { id: string; proAdmId: string; kortNavn: string };

interface Props {
  kort: AttKort;
  sedel: AttSedel;
  orgId: string;
  /** Attestanten kan attestere jobben: flytte underprosjekt. */
  kanAttestere: boolean;
  /** Firmavalget «rediger ved attestering» er på og jobben venter: rette og dele opp. */
  kanRette: boolean;
  /** Firmaets lønnsartkatalog; `satsEnhet` avgjør om linja rettes med fra–til eller tallfelt. */
  lonnsarter: readonly { id: string; navn: string; satsEnhet?: string | null }[];
  /** Firmaets tidsrunding (minutter) for fra og til, som sedelsiden. */
  tidsrunding?: number | null;
  /** w10a (A2, B27 A): «✎ Rediger jobben». Utelatt → knappen vises ikke. */
  onRedigerJobb?: () => void;
  onEndret: () => void;
  onLukk: () => void;
  /** w15f: prosjektene attestanten kan attestere (`undefined` = alle) — lista i «Rett reisen». */
  prosjektKontekst?: ReadonlySet<string>;
  /** D2a: kortet står i paret etter «Del opp» — «a» er kortet som ble delt, «b» det nye. */
  parRolle?: "a" | "b";
  /** D2a: «Del opp» er utført; kortet B fikk denne kort-id-en. */
  onDelt?: (kortIdB: string) => void;
  /** D2h: kort B er slått sammen med kort A igjen («↶ Angre del opp»). */
  onAngret?: (kortIdA: string) => void;
  /** D2b: kortene en linje kan flyttes til (`flyttMaal`). I paret bare partneren. */
  flyttMaal?: readonly FlyttMaal[];
  /** Valg 1 (b): jobben er flyttet til et annet prosjekt/byggeplass og fikk ny kort-id. */
  onFlyttet?: (nyKortId: string) => void;
}

/**
 * Lønnsartene linja tilbyr (w10a A1, plan § 4.7 punkt 6; Fabel 2026-11-20): regelen gjelder
 * linjetypen (radens flagg), ikke kortet. En reiselinje (`erReise`) tilbyr bare reisearter.
 * O25: en arbeidslinje tilbyr alle lønnsarter — også den firmaet bruker som reise-lønnsart; valget
 * gjør aldri raden til reise. Lagret art står alltid med, så valget aldri viser feil verdi. Uten
 * reisekonteksten (ikke lastet) tilbyr reiselinja bare lagret art.
 */
export function tillatteLonnsarter<L extends { id: string; navn: string }>(
  linje: { erReise?: boolean | null },
  lonnsarter: readonly L[],
  ktx: ErReiseKontekst | null,
  lagretId: string,
): L[] {
  if (linje.erReise !== true) return [...lonnsarter];
  return lonnsarter.filter((l) => l.id === lagretId || (ktx !== null && erReiseLonnsart(l.id, l.navn, ktx)));
}

/**
 * Rettes linja med fra–til (RETUR 1 w10a, vilkår 2)? Bare timebaserte lønnsarter (`satsEnhet` null
 * eller `per_time`) — samme regel som serverens `erTimebasert` (`dagsseddel.ts`). På `per_km`,
 * `per_dag` og `per_natt` er `timer` antallet (km, dager, netter), så fra–til ville skrevet det
 * over; de beholder tallfeltet. Lønnsart som ikke finnes i katalogen (ikke lastet, inaktiv) gir
 * tallfeltet, så antallet aldri regnes om.
 */
export function erTimebasertLonnsart(lonnsartId: string, lonnsarter: readonly { id: string; satsEnhet?: string | null }[]): boolean {
  const art = lonnsarter.find((l) => l.id === lonnsartId);
  if (!art) return false;
  return art.satsEnhet == null || art.satsEnhet === "per_time";
}

// O6: flyttet til `components/timer/BeskrivelseHover`, så dagssiden og attesteringen deler den.
export { jobbensBeskrivelser };

const tilMin = (hhmm: string | null | undefined): number | null => {
  if (!hhmm || !/^\d{2}:\d{2}$/.test(hhmm)) return null;
  const [t, m] = hhmm.split(":").map(Number);
  return (t ?? 0) * 60 + (m ?? 0);
};
const fraMin = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
const ecoTekst = (e: Eco) => `${e.proAdmId} · ${e.kortNavn}`;

/** Jobbens tidsrom: tidligste fra og seneste til blant timeradene. */
export function jobbensTidsrom(rader: readonly { fraTid: string | null; tilTid: string | null }[]): { fra: string; til: string } | null {
  const fra = rader.map((r) => tilMin(r.fraTid)).filter((x): x is number => x !== null);
  const til = rader.map((r) => tilMin(r.tilTid)).filter((x): x is number => x !== null);
  if (fra.length === 0 || til.length === 0) return null;
  return { fra: fraMin(Math.min(...fra)), til: fraMin(Math.max(...til)) };
}

/** Runde 23 funn 5: jobbens Fra–til (første start, siste slutt) — null uten klokkeslett. */
function jobbFraTil(rader: readonly { fraTid?: string | null; tilTid?: string | null }[]): { fra: string; til: string } | null {
  const fra = rader.map((r) => r.fraTid).filter((x): x is string => !!x).sort()[0];
  const til = rader.map((r) => r.tilTid).filter((x): x is string => !!x).sort().at(-1);
  return fra && til ? { fra, til } : null;
}

export function RegistreringPanel({ kort, sedel, orgId, kanAttestere, kanRette, lonnsarter, tidsrunding = null, onRedigerJobb, onEndret, onLukk, prosjektKontekst, parRolle, onDelt, onAngret, flyttMaal = [], onFlyttet }: Props) {
  const { t } = useTranslation();
  const [feil, setFeil] = useState<string | null>(null);
  const [delOpp, setDelOpp] = useState(false);
  // w15f: reisen som rettes i «Rett reisen».
  const [reiseRett, setReiseRett] = useState<AttTimer | null>(null);
  // w15g: linja som rettes i vinduet bak ✎.
  const [linjeRett, setLinjeRett] = useState<LinjeRett | null>(null);

  // w12 (A punkt 7): del 1–7 leser bare arbeidsradene; reisen står i del 8.
  const timerLinjer = useMemo(
    () =>
      kort.linjer
        .filter((l): l is AttLinje & { kilde: { type: "timer" } } => l.kilde.type === "timer" && l.kilde.rad.erReise !== true)
        .sort((a, b) => (a.linje.fraTid ?? "").localeCompare(b.linje.fraTid ?? "")),
    [kort.linjer],
  );
  // Rekkefølgen fra grupperingen: utreise, uten retning, retur.
  const reiseLinjer = useMemo(
    () => kort.linjer.filter((l): l is AttLinje & { kilde: { type: "timer" } } => l.kilde.type === "timer" && l.kilde.rad.erReise === true),
    [kort.linjer],
  );
  const maskiner = useMemo(() => {
    const ut: { m: AttMaskin; navn: string | null; linje: AttLinje }[] = [];
    for (const l of kort.linjer) {
      if (l.kilde.type === "timer") l.kilde.maskiner.forEach((m, i) => ut.push({ m, navn: l.linje.maskiner[i]?.navn ?? null, linje: l }));
      if (l.kilde.type === "maskin") ut.push({ m: l.kilde.rad, navn: l.linje.maskiner[0]?.navn ?? null, linje: l });
    }
    return ut;
  }, [kort.linjer]);
  // w9 (2c): «høyst X t» pr. maskin — jobbens arbeid minus de andre førermaskinene,
  // regnet på hele sedelen med samme delte regel som serveren. Døgn-maskin: null.
  const hoystFor = useMemo(() => {
    const maskinRader = sedel.maskiner;
    const hoyst = maskinHoystPerRad(
      sedel.timer.map((r) => ({
        kortId: r.kortId,
        projectId: r.projectId,
        externalCostObjectId: r.externalCostObjectId ?? null,
        timer: Number(r.timer ?? 0),
        erReise: r.erReise === true,
      })),
      maskinRader.map((m) => ({
        kortId: m.kortId,
        projectId: m.projectId,
        externalCostObjectId: m.externalCostObjectId ?? null,
        timer: Number(m.timer ?? 0),
        utleieEnhet: m.utleieEnhet ?? null,
      })),
      sedel.pauseMin,
    );
    return new Map(maskinRader.map((m, i) => [m.id, hoyst[i] ?? null]));
  }, [sedel.timer, sedel.maskiner, sedel.pauseMin]);
  // D2b: varene med kilden (attestert, antall) — flytteknappen trenger dem.
  const varer = kort.linjer.flatMap((l): AttVare[] => (l.kilde.type === "timer" ? l.kilde.varer : l.kilde.type === "vare" ? [l.kilde.rad] : []));
  const tillegg = kort.linjer.filter((l) => l.kilde.type === "tillegg");
  const utlegg = kort.linjer.filter((l) => l.kilde.type === "utlegg");

  const tidsrom = jobbensTidsrom(timerLinjer.map((l) => l.linje));
  const sumTimer = timerLinjer.reduce((s, l) => s + (l.linje.timer ?? 0), 0);
  const sumPause = timerLinjer.reduce((s, l) => s + (l.linje.pauseMin ?? 0), 0);
  // w10a (A6): aktiviteten settes aldri inn i stedet for beskrivelsen; den står i hodet.
  const beskrivelser = jobbensBeskrivelser(timerLinjer.map((l) => ({ fraTid: l.linje.fraTid, beskrivelse: l.kilde.rad.beskrivelse })));
  const aktivitetene = [...new Set(timerLinjer.map((l) => l.linje.aktivitet ?? "").filter(Boolean))];
  const kommentar = sedel.beskrivelse?.trim() || null;

  // Reisekonteksten til lønnsartvalget — samme kilde som sedelsiden.
  const { data: arbeidstid } = trpc.organisasjon.hentArbeidstidDefaults.useQuery({ organizationId: orgId });
  const reiseKtx = useMemo<ErReiseKontekst | null>(() => {
    if (!arbeidstid) return null;
    const a = arbeidstid as { reiseLonnsartId?: string | null; reiseGrenser?: { lonnsartId: string | null }[] | null };
    return {
      reiseLonnsartId: a.reiseLonnsartId ?? null,
      grensepunktLonnsartIds: (a.reiseGrenser ?? []).map((g) => g.lonnsartId).filter((id): id is string => id != null),
    };
  }, [arbeidstid]);

  // Underprosjektet gjelder hele jobben (K3); jobbens rader deler det. RETUR O12 vilkår 2: en
  // arbeidstid-reise (`arbeidReiseRetning`) er ingen jobbrad — den kan ha eget underprosjekt og
  // står ofte først (kl. 06:30); jobbens underprosjekt og «hele jobben» leses fra første jobbrad.
  const forste = timerLinjer.find((l) => !l.kilde.rad.arbeidReiseRetning)?.kilde.rad ?? null;
  const tilleggForste = tillegg[0]?.kilde.type === "tillegg" ? tillegg[0].kilde.rad : null;
  const naaEco = forste?.externalCostObjectId ?? tilleggForste?.externalCostObjectId ?? null;

  const { data: ecoRaw } = trpc.eksternKostObjekt.list.useQuery(
    { projectId: kort.projectId ?? "", organizationId: orgId },
    { enabled: !!kort.projectId },
  );
  const ecoListe = (ecoRaw ?? []) as Eco[];

  const flytt = trpc.timer.dagsseddel.flyttTimerRadEco.useMutation({
    onSuccess: (_d: unknown) => { setFeil(null); onEndret(); },
    onError: (e: { message: string }) => setFeil(e.message),
  });

  const alleVenter = kort.linjer.every((l) => !l.harHandling || l.ventende);

  // D2b: flytt én linje til et annet kort i samme prosjekt.
  // Den delte flyttingen (`useFlyttTilKort`, samme som prosjektkortet); feilen står i panelet.
  const linjeFlytt = useFlyttTilKort({ sheetId: kort.sheetId, parRolle, onFlyttet: onEndret, onFeil: setFeil });
  const flyttKnapp = (radType: "maskin" | "tillegg" | "utlegg" | "reise", radId: string, koblet = false) =>
    linjeFlytt.knapp(radType, radId, flyttMaal, { koblet });
  // Runde 22 (c1), Kenneth 01.12 «delt linje ja»: feltet «Kort A [x] · Kort B y» på vare, tillegg og
  // maskin i paret (samme som prosjektkortet), og merket «Delt» på radene som ble delt.
  const deltOppslag: DeltOppslag = {
    delt: sedel.deltLinjer ?? [],
    antallFor: (radType, id) => {
      const n =
        radType === "vare" ? sedel.varer?.find((v) => v.id === id)?.antall
        : radType === "tillegg" ? sedel.tillegg.find((r) => r.id === id)?.antall
        : sedel.maskiner.find((m) => m.id === id)?.timer;
      return n === undefined || n === null ? null : Number(n);
    },
  };
  const deltFelt = (radType: DeltRadType, radId: string, egen: number | null | undefined, enhet: string | null, kan: boolean) => {
    const delt = finnDelt(deltOppslag.delt, radType, radId);
    const medFelt = kan && !!parRolle && flyttMaal.length === 1 && egen != null && (radType !== "tillegg" || egen > 1 || !!delt);
    if (!medFelt) return delt ? <DeltMerke /> : null;
    return (
      <div className="basis-full">
        <DeltLinjeFelt
          sheetId={kort.sheetId}
          radType={radType}
          radId={radId}
          egen={Number(egen)}
          rolle={parRolle!}
          partnerKortId={flyttMaal[0]!.kortId}
          oppslag={deltOppslag}
          enhet={enhet}
          onLagret={onEndret}
        />
      </div>
    );
  };
  const timerDelt = kort.linjer.some((l) => l.kilde.type === "timer" && !!finnDelt(deltOppslag.delt, "timer", l.kilde.rad.id));
  // Eldre rader uten kortId er ingen jobb — serveren avviser «hele jobben» og del opp for dem.
  const jobbId = forste?.kortId ?? tilleggForste?.kortId ?? null;
  const kanFlytte = kanAttestere && alleVenter && kort.projectId !== null && jobbId !== null;
  // Runde 30 steg 4: forklaringen står der «Del opp» ville stått også når INGEN linje venter
  // (helt attestert kort) — `kanRette` krever en ventende linje og ville skjult den.
  const delOppStedet = kanAttestere && !!sedel.redigerTillatt && !!tidsrom && kort.projectId !== null && !!forste?.kortId;
  const kanDeleOpp = kanRette && alleVenter && delOppStedet;
  // D2h: «↶ Angre del opp» på kort B som kom fra «Del opp» — serveren sier hvilke kort (`angreDelOppKort`).
  const kanAngre = kanRette && jobbId !== null && (sedel.angreDelOppKort ?? []).includes(jobbId);

  // Leveranse (b) valg 1 (Kenneth 30.11: «så slipper brukere å lære ny måte i ulike vinduer»):
  // prosjekt og byggeplass for hele jobben med prosjektkortets sted-velger (`StedVelger`). Serveren
  // krever attesteringsrett på begge prosjektene og firmavalget «rediger ved attestering».
  const kanFlytteSted = kanRette && kanFlytte && !kort.reise;
  // Runde 25 funn 1: firmalista med interne (`attestantProsjekter`), ikke `hentAlle`.
  const { data: prosjekterRaw } = trpc.prosjekt.hentForTimer.useQuery(
    { organizationId: orgId, rolle: "attestering" },
    { enabled: kanFlytteSted },
  );
  const { data: byggeplasser } = trpc.bygning.hentForFirma.useQuery({ organizationId: orgId }, { enabled: kanFlytteSted });
  const { data: matrise } = trpc.oppmotested.hentMatriseForFirma.useQuery({ organizationId: orgId }, { enabled: kanFlytteSted });
  const stedProsjekter = useMemo(() => {
    const alle = attestantProsjekter(
      (prosjekterRaw ?? []) as { id: string; name: string; internalProjectNumber?: string | null }[],
      prosjektKontekst,
      [kort.projectId],
    )
      .map((p) => ({ id: p.id, navn: [p.internalProjectNumber, p.name].filter(Boolean).join(" — ") }));
    return kort.projectId && !alle.some((p) => p.id === kort.projectId) ? [{ id: kort.projectId, navn: tittelTekst(kort) }, ...alle] : alle;
  }, [prosjekterRaw, prosjektKontekst, kort]);
  // O12 pkt 18: reisene i jobben (reisetid og arbeidstid merket som reise). Kjøretiden leses fra
  // reisens eget kontor — attestantens egne oppmøteperioder gjelder ikke arbeiderens dag.
  const stedReiser = kort.linjer.flatMap((l) => {
    if (l.kilde.type !== "timer") return [];
    const r = l.kilde.rad;
    if (!r.erReise && !r.arbeidReiseRetning) return [];
    const retning = r.erReise ? r.reiseRetning : r.arbeidReiseRetning;
    return [{
      id: r.id,
      retning: retning === "ut" || retning === "retur" ? retning : null,
      fraTid: r.fraTid ?? null,
      tilTid: r.tilTid ?? null,
      oppmotestedId: r.erReise ? (r.reiseOppmotestedId ?? null) : null,
    }];
  });
  const nyKjoretid = (r: { byggeplassId: string | null; oppmotestedId: string | null }) => {
    if (!r.byggeplassId || !r.oppmotestedId) return null;
    const c = (matrise ?? []).find((m) => m.oppmotestedId === r.oppmotestedId && m.byggeplassId === r.byggeplassId);
    return c && c.kjoretidMin != null && c.kjoretidMin >= 0 ? c.kjoretidMin : null;
  };
  // Runde 22 steg 6: feilen fra stedvalget står ved nedtrekkene (`StedVelger`), ikke her nede.
  const kjorSted = async (arbeid: Promise<unknown>) => {
    try {
      await arbeid;
      setFeil(null);
    } catch {
      // Vist i `StedVelger`.
    } finally {
      onEndret();
    }
  };

  function velgEco(ecoId: string | null) {
    if (ecoId === naaEco) return;
    const rad = forste ?? tilleggForste;
    if (!rad) return;
    flytt.mutate({ timerRadId: rad.id, radType: forste ? "timer" : "tillegg", externalCostObjectId: ecoId, helJobb: true });
  }

  /** w15g: ✎ på linja — åpner vinduet for linja; samme utseende som ✎ på reiselinja. */
  const pennKnapp = (tittel: string, linje: LinjeRett) => (
    <button
      type="button"
      data-linje-penn={linje.type}
      onClick={() => setLinjeRett(linje)}
      aria-label={tittel}
      title={tittel}
      className="inline-flex h-7 w-7 items-center justify-center rounded border border-gray-200 bg-white text-gray-600 hover:bg-gray-50"
    >
      <Pencil className="h-3.5 w-3.5" />
    </button>
  );

  /** Én timelinje i kortet (del 2): fra–til, pause, timer og lønnsart som tekst, med ✎ (w15g). */
  const timeLinje = (l: AttLinje & { kilde: { type: "timer" } }) => {
    const r = l.kilde.rad;
    const kan = kanRette && l.ventende && l.harHandling;
    const tidTekst = l.linje.fraTid && l.linje.tilTid ? `${l.linje.fraTid}–${l.linje.tilTid}` : "—";
    return (
      <div key={l.nokkel} data-timelinje={l.nokkel} className="flex flex-wrap items-center gap-3">
        <span className="tabular-nums text-gray-700">
          {tidTekst}
          {(r.pauseMin ?? 0) > 0 && <span className="text-gray-500"> · {t("timer.attestering.registrering.pause", { min: r.pauseMin })}</span>}
          <span className="font-medium text-gray-900"> · {t("timer.attestering.registrering.timer", { timer: formaterTimer(l.linje.timer ?? 0) })}</span>
        </span>
        {erArbeidstidReise(r) ? (
          <span data-reise-arbeid="" className="inline-flex items-center gap-1" title={reiseArbeidHover(t, arbeidstid as Parameters<typeof reiseArbeidHover>[1], l.linje)}>
            <span className="rounded-full border border-sky-300 bg-sky-50 px-1.5 text-xs font-medium leading-5 text-sky-800">{t("timer.attestering.tabell.type.reise")}</span>
            <span className="text-gray-400">·</span>
            <span>{l.linje.betegnelse}</span>
          </span>
        ) : (
          <span>{l.linje.betegnelse}</span>
        )}
        <span className="ml-auto flex items-center gap-1.5">
          {kan && pennKnapp(t("timer.korrigert.vindu.timer"), {
            type: "timer",
            radId: r.id,
            tittel: [tidTekst, l.linje.betegnelse].filter(Boolean).join(" · "),
            lagret: { fraTid: r.fraTid ?? null, tilTid: r.tilTid ?? null, pauseMin: r.pauseMin ?? 0, timer: l.linje.timer, lonnsartId: r.lonnsartId, beskrivelse: r.beskrivelse ?? null },
            timebasert: erTimebasertLonnsart(r.lonnsartId, lonnsarter),
            lonnsValg: tillatteLonnsarter(r, lonnsarter, reiseKtx, r.lonnsartId),
          })}
        </span>
      </div>
    );
  };

  const tom = <span className="text-gray-400">—</span>;
  // Runde 22 (c2b) (Kenneth steg 9): attestantens «+» i radene 4–8 — samme port som flyttingen
  // (kanRette: firmavalget og jobben venter), i jobbens kort og sted. Maskin og vare krever arbeid.
  const leggTilJobb: LeggTilJobb | null =
    kanRette && !sedel.egneTimer && kort.projectId !== null && jobbId !== null
      ? {
          sheetId: kort.sheetId,
          orgId,
          projectId: kort.projectId,
          kortId: jobbId,
          byggeplassId: forste?.byggeplassId ?? null,
          externalCostObjectId: naaEco,
          sheetTimerId: forste?.id ?? null,
          aktivitetId: forste?.aktivitetId ?? null,
          dato: sedel.dato,
          arbeiderNavn: sedel.ansatt?.name ?? null,
          // Runde 23 funn 5: reisens forslag regnes av dagen og jobbens Fra–til (som arbeiderens vindu).
          dagsrader: sedel.timer.map((r) => ({ fraTid: r.fraTid ?? null, tilTid: r.tilTid ?? null, erReise: r.erReise === true })),
          jobbTid: jobbFraTil(timerLinjer.map((l) => l.kilde.rad)),
        }
      : null;
  const leggTil = (type: LeggTilType) =>
    leggTilJobb && (forste || (type !== "maskin" && type !== "vare")) ? (
      <LeggTilLinje type={type} jobb={leggTilJobb} lonnsarter={lonnsarter} reiseKtx={reiseKtx} onLagret={onEndret} />
    ) : null;
  // D2a: del 8 står alltid når kortet kan rettes, så en reise kan flyttes inn.
  const visReise = reiseLinjer.length > 0 || kanRette;
  const tittel = tittelTekst(kort);

  // RETUR (c2): kortmalens ramme og hode (`KortMal`), som dagskortets par.
  return (
    <LagtTilProvider lagtTil={sedel.lagtTil}>
    <KortMal
      data-registrering={kort.nokkel}
      data-par-rolle={parRolle ?? undefined}
      className={parRolle ? "" : "mx-3 my-2"}
      hode={
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-2 font-semibold text-gray-900">
            {parRolle && (
              <span data-kort-merke="" className="shrink-0 rounded bg-blue-600 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                {t(parRolle === "a" ? "timer.attestering.registrering.kortA" : "timer.attestering.registrering.kortB")}
              </span>
            )}
            <span className="truncate">{tittel}</span>
          </p>
          {/* w10a (A6): aktiviteten står i hodet, ved byggeplassen. */}
          {(kort.byggeplass || aktivitetene.length > 0) && (
            <p data-kort-hode="" className="truncate text-xs text-gray-500">{[kort.byggeplass, ...aktivitetene].filter(Boolean).join(" · ")}</p>
          )}
        </div>
        <span className="flex shrink-0 items-center gap-2">
          {kanAngre && jobbId && (
            <AngreDelOpp
              sheetId={kort.sheetId}
              kortId={jobbId}
              onFeil={setFeil}
              onAngret={(kortIdA) => { onEndret(); onAngret?.(kortIdA); }}
            />
          )}
          {onRedigerJobb && (
            <button
              type="button"
              onClick={onRedigerJobb}
              className="inline-flex items-center gap-1.5 rounded-md border border-gray-300 bg-white px-2.5 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50"
            >
              <Pencil className="h-3.5 w-3.5" />
              {t("timer.attestering.registrering.redigerJobben")}
            </button>
          )}
          <button type="button" onClick={onLukk} aria-label={t("handling.lukk")} title={t("handling.lukk")} className="rounded p-1 text-gray-500 hover:bg-gray-100">
            <X className="h-4 w-4" />
          </button>
        </span>
      </div>
      }
    >

      {kanFlytteSted && kort.projectId && jobbId && (
        <div data-kort-sted="" className="border-b border-gray-100 bg-gray-50 px-4 py-1">
          <StedVelger
            sheetId={kort.sheetId}
            kortId={jobbId}
            projectId={kort.projectId}
            byggeplassId={forste?.byggeplassId ?? null}
            prosjekter={stedProsjekter}
            byggeplasser={byggeplasser ?? []}
            reiser={stedReiser}
            nyKjoretid={nyKjoretid}
            disabled={flytt.isPending}
            kjor={kjorSted}
            onFlyttet={(nyKortId) => onFlyttet?.(nyKortId)}
            radKlasse="flex flex-wrap items-center gap-2 py-1"
            etikettKlasse="w-28 shrink-0 font-medium text-gray-900"
          />
        </div>
      )}

      {/* Underprosjekt for hele jobben (bilde 7, B11) */}
      {/* C7: et kort med bare reise har ikke valget — reisens underprosjekt rettes i «Rett reisen» (w15f). */}
      {kort.projectId !== null && !kort.reise && (
        <div className="flex flex-wrap items-center gap-2 border-b border-gray-100 bg-gray-50 px-4 py-2">
          <span className="font-medium text-gray-900">{t("timer.attestering.registrering.underprosjekt")}</span>
          <UnderprosjektValg
            eco={ecoListe}
            valgt={naaEco}
            disabled={!kanFlytte || flytt.isPending}
            onVelg={velgEco}
          />
          {!kanFlytte && kanAttestere && !alleVenter && (
            <span className="text-xs text-gray-500">{t("timer.attestering.registrering.ikkeAlleVenter")}</span>
          )}
        </div>
      )}

      {/* «Attestanten kan Del opp» (Kenneth 2026-12-02, B118): serveren deler bare en jobb der ALLE
          linjene venter (`delJobb`). Med en attestert linje vises forklaringen i stedet for en knapp
          som alltid avvises — attestanten gjenåpner linja først. */}
      <KortRad nr={1} navn={t("timer.attestering.registrering.fraTil")} hoyre={kanDeleOpp ? (
        <DelOppKnapp aapen={delOpp} onKlikk={() => setDelOpp((v) => !v)} />
      ) : delOppStedet && !alleVenter ? (
        <span className="text-xs text-gray-500" data-testid="del-opp-ikke-alle-venter">{t("timer.attestering.registrering.ikkeAlleVenterDelOpp")}</span>
      ) : undefined}>
        {tidsrom ? (
          <span>
            {tidsrom.fra}–{tidsrom.til}
            <span className="text-gray-500"> · {t("timer.attestering.registrering.pause", { min: sumPause })} · </span>
            <span className="font-semibold">{t("timer.attestering.registrering.timer", { timer: formaterTimer(sumTimer) })}</span>
            {timerDelt && <span className="ml-2"><DeltMerke /></span>}
          </span>
        ) : timerLinjer.length > 0 ? (
          <span className="font-semibold">{t("timer.attestering.registrering.timer", { timer: formaterTimer(sumTimer) })}</span>
        ) : tom}
      </KortRad>

      {delOpp && kanDeleOpp && tidsrom && forste?.kortId && (
        <DelOppVindu
          sheetId={kort.sheetId}
          kortId={forste.kortId}
          tidsrom={tidsrom}
          eco={ecoListe}
          naaEco={naaEco}
          onAvbryt={() => setDelOpp(false)}
          onDelt={(kortIdB) => { setDelOpp(false); onEndret(); onDelt?.(kortIdB); }}
        />
      )}

      <KortRad nr={2} navn={t("timer.attestering.registrering.lonnsart")}>
        {timerLinjer.length === 0 ? tom : (
          <div className="flex flex-col gap-1.5">
            {timerLinjer.map(timeLinje)}
          </div>
        )}
      </KortRad>

      <KortRad nr={3} navn={t("timer.attestering.registrering.hvaGjordeDu")}>
        <div data-beskrivelse="" className="flex flex-col gap-1">
          {beskrivelser.length > 0 ? (
            beskrivelser.map((b) => <p key={b} className="whitespace-pre-wrap">{b}</p>)
          ) : kort.reise ? (
            // Reisen har ingen «Hva gjorde du?» (plan § 4.9 punkt 8); telefonen skriver ingen tekst der.
            tom
          ) : (
            <span className="font-semibold text-amber-700">{t("timer.attestering.registrering.ikkeUtfylt")}</span>
          )}
          {kommentar && (
            <p data-kommentar-dagen="" className="mt-1 whitespace-pre-wrap text-gray-700">
              <span className="font-medium text-gray-900">{t("timer.attestering.registrering.kommentarTilDagen")}: </span>
              {kommentar}
            </p>
          )}
        </div>
      </KortRad>

      <KortRad nr={4} navn={t("timer.attestering.registrering.maskiner")}>
        {maskiner.length === 0 ? tom : (
          <div className="flex flex-col gap-1.5">
            {maskiner.map(({ m, navn, linje }) => {
              const kan = kanRette && linje.ventende;
              return (
                <div key={m.id} data-maskinlinje={m.id} className="flex flex-wrap items-center gap-3">
                  <span className="w-48 truncate">{navn ?? "—"}</span>
                  <span className="tabular-nums">{m.timer == null ? "—" : `${formaterTimer(Number(m.timer))} t`}</span>
                  {m.mengde != null && <span className="text-gray-600">{formaterMengde(Number(m.mengde))} {m.enhet ?? ""}</span>}
                  <span className="ml-auto flex items-center gap-1.5">
                    {kan && flyttKnapp("maskin", m.id)}
                    {kan && pennKnapp(t("timer.korrigert.vindu.maskin"), {
                      type: "maskin",
                      radId: m.id,
                      tittel: navn ?? "—",
                      timer: m.timer == null ? null : Number(m.timer),
                      hoyst: hoystFor.get(m.id) ?? null,
                    })}
                  </span>
                  {deltFelt("maskin", m.id, m.timer == null ? null : Number(m.timer), t("timer.tEnhet"), kan)}
                  <span className="basis-full empty:hidden"><LagtTilMerke type="maskin" radId={m.id} /></span>
                </div>
              );
            })}
          </div>
        )}
        {leggTil("maskin")}
      </KortRad>

      <KortRad nr={5} navn={t("timer.attestering.registrering.varer")}>
        {varer.length === 0 ? tom : (
          <div className="flex flex-col gap-1">
            {varer.map((v) => (
              <div key={v.id} data-varelinje={v.id} className="flex flex-col gap-1.5">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="w-48 truncate">{v.navn ?? "—"}</span>
                  <span className="tabular-nums">{formaterMengde(Number(v.antall))} {v.enhet ?? ""}</span>
                  <span className="ml-auto flex items-center gap-1.5">
                    {kanRette && !v.attestert && linjeFlytt.knapp("vare", v.id, flyttMaal, { mengde: v })}
                  </span>
                </div>
                {deltFelt("vare", v.id, Number(v.antall), v.enhet ?? null, kanRette && !v.attestert)}
                {linjeFlytt.mengdeSkjema(v.id)}
                <span className="empty:hidden"><LagtTilMerke type="vare" radId={v.id} /></span>
              </div>
            ))}
          </div>
        )}
        {leggTil("vare")}
      </KortRad>

      <KortRad nr={6} navn={t("timer.attestering.registrering.tillegg")}>
        {tillegg.length === 0 ? tom : (
          <div className="flex flex-col gap-1.5">
            {tillegg.map((l) => {
              return (
                <div key={l.nokkel} data-tilleggslinje={l.nokkel} className="flex flex-wrap items-center gap-3">
                  <span className="w-48 truncate">{l.linje.betegnelse}</span>
                  <span className="tabular-nums">{l.linje.antall == null ? "—" : formaterMengde(l.linje.antall)}</span>
                  <span className="ml-auto flex items-center gap-1.5">
                    {kanRette && l.ventende && l.kilde.type === "tillegg" && flyttKnapp("tillegg", l.kilde.rad.id, !!l.kilde.rad.sheetTimerId)}
                    {kanRette && l.ventende && l.kilde.type === "tillegg" && pennKnapp(t("timer.korrigert.vindu.tillegg"), {
                      type: "tillegg",
                      radId: l.kilde.rad.id,
                      tittel: l.linje.betegnelse ?? "—",
                      antall: l.linje.antall,
                    })}
                  </span>
                  {l.kilde.type === "tillegg" && deltFelt("tillegg", l.kilde.rad.id, l.linje.antall, null, kanRette && l.ventende)}
                  {l.kilde.type === "tillegg" && <span className="basis-full empty:hidden"><LagtTilMerke type="tillegg" radId={l.kilde.rad.id} /></span>}
                </div>
              );
            })}
          </div>
        )}
        {leggTil("tillegg")}
      </KortRad>

      <KortRad nr={7} navn={t("timer.attestering.registrering.utlegg")} sist={!visReise}>
        {utlegg.length === 0 ? tom : (
          <div className="flex flex-col gap-1">
            {utlegg.map((l) => (
              <div key={l.nokkel} data-utleggslinje={l.nokkel} className="flex flex-wrap items-center gap-3">
                <span className="w-48 truncate">{l.linje.betegnelse}</span>
                <span className="tabular-nums">{l.linje.belop == null ? "—" : `${formaterNorsk(l.linje.belop)} kr`}</span>
                {/* w10a (A8, B31 B): kvitteringen også i kortet, samme komponent som på linja. */}
                {l.kilde.type === "utlegg" && <span className="flex items-center gap-1"><Kvitteringer vedlegg={l.kilde.rad.vedlegg ?? []} /></span>}
                {/* Lesning 3: utlegg flyttes bare når alle linjene i kortet venter. */}
                {kanRette && alleVenter && l.kilde.type === "utlegg" && <span className="ml-auto flex items-center gap-1.5">{flyttKnapp("utlegg", l.kilde.rad.id, !!l.kilde.rad.sheetTimerId)}</span>}
                {l.kilde.type === "utlegg" && <span className="basis-full empty:hidden"><LagtTilMerke type="utlegg" radId={l.kilde.rad.id} /></span>}
              </div>
            ))}
          </div>
        )}
        {leggTil("utlegg")}
      </KortRad>

      {visReise && (
        <KortRad nr={8} navn={t("timer.attestering.registrering.reise")} sist>
          {reiseLinjer.length === 0 ? tom : (
          <div className="flex flex-col gap-3">
            {reiseLinjer.map((l) => {
              const r = l.kilde.rad;
              // w15f: reiselinja er tekst; tid, prosjekt, byggeplass og underprosjekt rettes i
              // «Rett reisen» bak ✎ — bare på en reise som venter, der attestanten kan attestere.
              // Lønnsarten rettes i «✎ Rediger jobben».
              const kanRetteReise = kanAttestere && l.ventende && l.harHandling && !sedel.egneTimer;
              // RETUR 2 (Kenneth 2026-12-10: «det holder med prosjektnavnet»): bare prosjektnavnet.
              const prosjekt = r.project ? r.project.name : kort.prosjekt;
              const tekst = [
                l.linje.fraTid && l.linje.tilTid ? `${l.linje.fraTid}–${l.linje.tilTid}` : t("timer.attestering.registrering.timer", { timer: formaterTimer(l.linje.timer ?? 0) }),
                l.linje.betegnelse,
                prosjekt,
                r.byggeplassNavn ?? null,
                l.linje.underprosjekt ?? t("timer.prosjektkort.utenUnderprosjekt"),
              ].filter(Boolean).join(" · ");
              return (
                <div key={l.nokkel} data-reiselinje={l.nokkel} className="flex flex-col gap-1.5">
                  <ReiseRadMerke rad={r} sedelDato={sedel.dato} />
                  <span className="empty:hidden"><LagtTilMerke type="reise" radId={r.id} /></span>
                  <div className="flex flex-wrap items-center gap-3">
                    <span data-reise-tekst="" className="tabular-nums text-gray-900">{tekst}</span>
                    <span className="ml-auto flex items-center gap-1.5">
                      {kanRette && l.ventende && l.harHandling && flyttKnapp("reise", r.id)}
                      {kanRetteReise && (
                        <button
                          type="button"
                          onClick={() => setReiseRett(r)}
                          aria-label={t("timer.attestering.reiseRett.tittel")}
                          title={t("timer.attestering.reiseRett.tittel")}
                          className="inline-flex h-7 w-7 items-center justify-center rounded border border-gray-200 bg-white text-gray-600 hover:bg-gray-50"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
          )}
          {leggTil("reise")}
        </KortRad>
      )}

      {reiseRett && (
        <ReiseRettVindu
          rad={reiseRett}
          sedel={sedel}
          orgId={orgId}
          lonnsarter={lonnsarter}
          reiseKtx={reiseKtx}
          prosjektKontekst={prosjektKontekst}
          tidsrunding={tidsrunding}
          onLagret={() => { setReiseRett(null); onEndret(); }}
          onAvbryt={() => setReiseRett(null)}
        />
      )}

      {linjeRett && (
        <LinjeRettVindu
          linje={linjeRett}
          arbeiderNavn={sedel.ansatt?.name ?? null}
          tidsrunding={tidsrunding}
          onLagret={() => { setLinjeRett(null); onEndret(); }}
          onAvbryt={() => setLinjeRett(null)}
        />
      )}

      {feil && <p className="border-t border-gray-100 px-4 py-2 text-sm text-red-600">{feil}</p>}
      {!kanRette && kanAttestere && !sedel.redigerTillatt && (
        <p className="border-t border-gray-100 px-4 py-2 text-xs text-gray-500">{t("timer.attestering.registrering.rettingAv")}</p>
      )}
      {/* w7 (B15): egen sedel — knappene er borte; si hvorfor og hvor timene rettes. */}
      {sedel.egneTimer && (
        <p className="border-t border-gray-100 px-4 py-2 text-xs text-gray-500">{t("timer.attestering.egneTimer.forklaring")}</p>
      )}
    </KortMal>
    </LagtTilProvider>
  );
}

/** RETUR 2 (Kenneth 2026-12-10: «det holder med prosjektnavnet»): bare prosjektnavnet. */
function tittelTekst(kort: Pick<AttKort, "prosjekt">): string {
  return kort.prosjekt;
}


const KL = /^([01]\d|2[0-3]):[0-5]\d$/;
// O19 pkt 23: del 1 av en reise delt ved midnatt slutter 24:00 — gyldig til-tid, aldri fra-tid.
const KL_TIL = /^(([01]\d|2[0-3]):[0-5]\d|24:00)$/;
type TidLagret = { fraTid: string | null; tilTid: string | null; pauseMin: number; timer: number | null };

/** Utfallet av fra, til og pause slik de står i feltene (w15g: samme regel i kortet og i vinduet). */
export type TidRetting =
  | { type: "uendret" }
  | { type: "feil"; nokkel: string }
  | { type: "ok"; felter: { fraTid: string; tilTid: string; timer: number; pauseMin: number } };

/**
 * Fra og til rundes med firmaets tidsrunding; urørt → «uendret». Ugyldig tid eller til før fra →
 * `ugyldigTid`, timer ≤ 0 → `pauseForLang`. Ellers timene som `(til − fra − pause) / 60`.
 */
export function tidRetting(lagret: TidLagret, felt: { fra: string; til: string; pause: string }, tidsrunding: number | null): TidRetting {
  const f = rundTilNarmeste(felt.fra, tidsrunding);
  const ti = rundTilNarmeste(felt.til, tidsrunding);
  if (f === (lagret.fraTid ?? "") && ti === (lagret.tilTid ?? "") && felt.pause === String(lagret.pauseMin)) return { type: "uendret" };
  if (!KL.test(f) || !KL_TIL.test(ti) || ti <= f) return { type: "feil", nokkel: "timer.attestering.registrering.ugyldigTid" };
  const p = Number.parseInt(felt.pause, 10);
  if (Number.isNaN(p) || p < 0) return { type: "feil", nokkel: "timer.attestering.registrering.ugyldigTid" };
  const timer = effektiveTimerFraSpenn(f, ti, f, p);
  if (timer <= 0) return { type: "feil", nokkel: "timer.attestering.registrering.pauseForLang" };
  return { type: "ok", felter: { fraTid: f, tilTid: ti, timer, pauseMin: p } };
}

/**
 * Fra, til og pause på én timelinje (w10a A1). Pausefeltet står bare på linja som bærer pausen.
 * Lagres når et felt forlates eller ved Enter: fra og til rundes med firmaets tidsrunding, timene
 * regnes ut som `(til − fra − pause) / 60` (`effektiveTimerFraSpenn` med pausen lagt fra fra-tida —
 * den formelen serveren godtar for en rad som bærer pausen, `vurderRadTimer`), og fra, til, timer og
 * pause sendes i ett kall. Ugyldig tid avvises før kallet; avviser serveren, settes feltene tilbake.
 * Timetallet ved siden av viser lagret `timer` til et felt er endret. Brukes bare på timebaserte
 * lønnsarter (`erTimebasertLonnsart`).
 *
 * w15g: med `onEndre` (vinduet bak ✎) lagres ingenting når et felt forlates eller ved Enter; hver
 * endring meldes som `TidRetting`, og «Lagre» i vinduet sender. Uten `onEndre` som før.
 */
export function TidFelter({ lagret, tidsrunding, onLagre, onFeil, onEndre }: {
  lagret: TidLagret;
  tidsrunding: number | null;
  onLagre?: (felter: { fraTid: string; tilTid: string; timer: number; pauseMin: number }, tilbake: () => void) => void;
  onFeil?: (tekst: string) => void;
  onEndre?: (r: TidRetting) => void;
}) {
  const { t } = useTranslation();
  const startFra = lagret.fraTid ?? "";
  const startTil = lagret.tilTid ?? "";
  const startPause = String(lagret.pauseMin);
  const [fra, setFra] = useState(startFra);
  const [til, setTil] = useState(startTil);
  const [pause, setPause] = useState(startPause);
  // Ny verdi fra serveren (lagret retting, del opp) erstatter feltene.
  useEffect(() => { setFra(startFra); setTil(startTil); setPause(startPause); }, [startFra, startTil, startPause]);
  const tilbake = () => { setFra(startFra); setTil(startTil); setPause(startPause); };
  const visPause = lagret.pauseMin > 0;
  const pauseTall = Number.parseInt(pause, 10);
  const gyldig = KL.test(fra) && KL_TIL.test(til) && !Number.isNaN(pauseTall) && pauseTall >= 0;
  // RETUR 1 vilkår 1: urørte felt viser lagret `timer` (kan være justert for hånd eller etter
  // eldre formel); den utregnede verdien vises først når fra, til eller pause er endret.
  const endret = fra !== startFra || til !== startTil || pause !== startPause;
  const utregnet = endret && gyldig ? effektiveTimerFraSpenn(fra, til, fra, pauseTall) : null;

  function lagre() {
    setFra(rundTilNarmeste(fra, tidsrunding));
    setTil(rundTilNarmeste(til, tidsrunding));
    if (onEndre) return;
    const r = tidRetting(lagret, { fra, til, pause }, tidsrunding);
    if (r.type === "uendret") return;
    if (r.type === "feil") { tilbake(); onFeil?.(t(r.nokkel)); return; }
    onLagre?.(r.felter, tilbake);
  }
  // w15g: vindu-modus — feltet endres, utfallet meldes, ingenting lagres.
  const endre = (ny: { fra?: string; til?: string; pause?: string }) => {
    const felt = { fra: ny.fra ?? fra, til: ny.til ?? til, pause: ny.pause ?? pause };
    if (ny.fra !== undefined) setFra(ny.fra);
    if (ny.til !== undefined) setTil(ny.til);
    if (ny.pause !== undefined) setPause(ny.pause);
    onEndre?.(tidRetting(lagret, felt, tidsrunding));
  };
  const tast = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") { e.preventDefault(); lagre(); }
    if (e.key === "Escape") { e.preventDefault(); tilbake(); onEndre?.({ type: "uendret" }); }
  };
  const klasse = "rounded border border-gray-300 px-1.5 py-0.5 text-sm tabular-nums focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-500";
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <input aria-label={t("timer.attestering.registrering.fra")} value={fra} placeholder="07:00" inputMode="numeric" onChange={(e) => endre({ fra: e.target.value })} onBlur={lagre} onKeyDown={tast} className={`w-16 ${klasse}`} />
      <span className="text-gray-500">–</span>
      <input aria-label={t("timer.attestering.registrering.til")} value={til} placeholder="15:00" inputMode="numeric" onChange={(e) => endre({ til: e.target.value })} onBlur={lagre} onKeyDown={tast} className={`w-16 ${klasse}`} />
      {visPause && (
        <span className="inline-flex items-center gap-1 text-gray-600">
          <span>{t("timer.attestering.registrering.pauseFelt")}</span>
          <input aria-label={t("timer.attestering.registrering.pauseFelt")} value={pause} inputMode="numeric" onChange={(e) => endre({ pause: e.target.value })} onBlur={lagre} onKeyDown={tast} className={`w-12 text-right ${klasse}`} />
        </span>
      )}
      <span data-utregnet-timer="" className="w-14 font-medium tabular-nums text-gray-900">
        {t("timer.attestering.registrering.timer", { timer: formaterTimer(utregnet ?? lagret.timer ?? 0) })}
      </span>
    </span>
  );
}

/** Utfallet av et tallfelt (w15g: samme regel i kortet og i vinduet). */
export type TallRetting = { type: "uendret" } | { type: "feil" } | { type: "over" } | { type: "ok"; verdi: number | null };

/** Urørt → «uendret»; ikke et tall → «feil»; over «høyst» (w9 2c) → «over»; ellers verdien (tomt = null). */
export function tallRetting(verdi: number | null, tekst: string, hoyst: number | null): TallRetting {
  const start = verdi == null ? "" : String(verdi).replace(".", ",");
  if (tekst === start) return { type: "uendret" };
  const tolket = tekst.trim() === "" ? null : Number(tekst.replace(",", "."));
  if (tolket !== null && Number.isNaN(tolket)) return { type: "feil" };
  if (tolket !== null && overMaskinHoyst(tolket, hoyst)) return { type: "over" };
  return { type: "ok", verdi: tolket };
}

/**
 * Tallfelt som lagres ved Enter, Tab eller når feltet forlates (hver retting lagres med en gang).
 * w15g: med `onEndre` (vinduet bak ✎) lagres ingenting; hver endring meldes som `TallRetting`.
 */
export function TallFelt({ etikett, verdi, enhet, hoyst = null, onLagre, onEndre }: { etikett: string; verdi: number | null; enhet?: string; hoyst?: number | null; onLagre?: (v: number | null, tilbake: () => void) => void; onEndre?: (r: TallRetting) => void }) {
  const { t } = useTranslation();
  const start = verdi == null ? "" : String(verdi).replace(".", ",");
  const [tekst, setTekst] = useState(start);
  // Ny verdi fra serveren (lagret retting, del opp) erstatter feltet.
  useEffect(() => setTekst(start), [start]);
  const tolket = tekst.trim() === "" ? null : Number(tekst.replace(",", "."));
  // w9 (2c): over «høyst» blir teksten rød og rettingen lagres ikke.
  const over = tolket !== null && !Number.isNaN(tolket) && overMaskinHoyst(tolket, hoyst);
  const lagre = () => {
    if (onEndre) return;
    if (tekst === start) return;
    const v = tolket;
    if (v !== null && Number.isNaN(v)) { setTekst(start); return; }
    if (over) return;
    onLagre?.(v, () => setTekst(start));
  };
  const endre = (ny: string) => {
    setTekst(ny);
    onEndre?.(tallRetting(verdi, ny, hoyst));
  };
  const tast = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") { e.preventDefault(); lagre(); }
    if (e.key === "Escape") { e.preventDefault(); setTekst(start); onEndre?.({ type: "uendret" }); }
  };
  return (
    <span className="inline-flex items-center gap-1">
      <input
        aria-label={etikett}
        value={tekst}
        inputMode="decimal"
        onChange={(e) => endre(e.target.value)}
        onBlur={lagre}
        onKeyDown={tast}
        aria-invalid={over || undefined}
        className={`w-16 rounded border px-1.5 py-0.5 text-right text-sm tabular-nums focus:outline-none focus:ring-2 ${over ? "border-red-500 text-red-600 focus:ring-red-500" : "border-gray-300 focus:border-blue-400 focus:ring-blue-500"}`}
      />
      {enhet && <span className="text-gray-600">{enhet}</span>}
      {hoyst !== null && (
        <span data-testid="maskin-hoyst" className={`text-xs ${over ? "font-medium text-red-600" : "text-gray-500"}`}>
          {t("timer.maskin.hoyst", { timer: formaterTimer(hoyst) })}
        </span>
      )}
    </span>
  );
}

/** Underprosjekt: «Uten» + knapper til og med 6, ellers søkbar nedtrekk (B11). */
export function UnderprosjektValg({ eco, valgt, disabled, onVelg }: { eco: readonly Eco[]; valgt: string | null; disabled?: boolean; onVelg: (id: string | null) => void }) {
  const { t } = useTranslation();
  const [sok, setSok] = useState("");
  const knapp = (id: string | null, tekst: string) => {
    const aktiv = valgt === id;
    return (
      <button
        key={id ?? "uten"}
        type="button"
        disabled={disabled}
        aria-pressed={aktiv}
        onClick={() => onVelg(id)}
        className={`rounded-full border px-3 py-1 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-60 ${
          aktiv ? "border-blue-700 bg-blue-700 text-white" : "border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
        }`}
      >
        {tekst}
      </button>
    );
  };
  if (eco.length <= UNDERPROSJEKT_KNAPPER_MAKS) {
    return <span className="flex flex-wrap items-center gap-1.5">{knapp(null, t("timer.attestering.registrering.uten"))}{eco.map((e) => knapp(e.id, ecoTekst(e)))}</span>;
  }
  const treff = eco.filter((e) => ecoTekst(e).toLowerCase().includes(sok.trim().toLowerCase()));
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <input
        value={sok}
        onChange={(e) => setSok(e.target.value)}
        placeholder={t("handling.sok")}
        aria-label={t("timer.attestering.registrering.sokUnderprosjekt")}
        disabled={disabled}
        className="w-36 rounded border border-gray-300 px-2 py-1 text-xs"
      />
      <select
        aria-label={t("timer.attestering.registrering.underprosjekt")}
        value={valgt ?? ""}
        disabled={disabled}
        onChange={(e) => onVelg(e.target.value || null)}
        className="max-w-xs rounded border border-gray-300 bg-white px-2 py-1 text-xs"
      >
        <option value="">{t("timer.attestering.registrering.uten")}</option>
        {/* Valgt underprosjekt står alltid i lista, også når søket ikke treffer det. */}
        {eco.filter((e) => e.id === valgt && !treff.includes(e)).map((e) => <option key={e.id} value={e.id}>{ecoTekst(e)}</option>)}
        {treff.map((e) => <option key={e.id} value={e.id}>{ecoTekst(e)}</option>)}
      </select>
    </span>
  );
}

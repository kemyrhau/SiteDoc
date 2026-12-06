"use client";

/**
 * Plan § 8.22 L3a (Bilde 2-jobben, skisse l3-a/b/c): jobben føres rett i kortet.
 * Rad 1–3 (Fra–til/pause, lønnsart, «Hva gjorde du?») lagres når feltet forlates — ingen
 * Lagre-knapp. Tiden går til `dagsseddel.lagreJobbTid`, som regner overtidslinja selv (delt
 * `regnJobbTid`, samme som forhåndsvisningen her). Rad 4–7 er dagens linjer med blyant,
 * vinduer og lenker, levert av siden. Ny jobb (`ny`) finnes bare på skjermen til Til er fylt.
 *
 * R1 (runde 1 timer, 2026-11-26 — Kenneth: «ting blir "borte"»): skjermen viser alltid det
 * serveren har. Alle skrivekall går gjennom `ferdig`, som henter `hentMedId` på nytt også når
 * kallet feiler. Ny jobb lagres i ett kall (`tilfoyTimerRad` med `somJobb`), så halv lagring ikke
 * kan oppstå. Avmonteres skjemaet mens noe ikke er lagret, står kortet som ulagret («Send dagen»
 * sperret) til en pågående lagring er ferdig eller kortet åpnes og står som serveren har det.
 *
 * O2: timer redigeres der de står («= X t»): skrevne timer gir Til = Fra + timer + pause (delt
 * `tilFraAntall`); endres Til eller pause, regnes timer på nytt. Fra/Til er klokkefelt
 * (`type="time"`) med timevinduets steg, rundes ved blur som timevinduet; feilmelding først ved blur.
 */
import { KORT_RADER, KortRad } from "@/components/timer/kort";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Pencil } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { useFaarPlassPaaEnLinje } from "@/hooks/useFaarPlassPaaEnLinje";
import { formaterTimer } from "@/lib/tallformat";
import { rundTilNarmeste } from "@/lib/tidsrunding";
import { klokkeSteg, lesPauseMin, tilFraTimer, type SkjemaKilde } from "@/lib/jobbSkjema";
import type { TimerByggeplassValg as ByggeplassValg } from "@sitedoc/shared";
import { StedVelger, type SkjemaReise } from "@/components/timer/del-opp/StedVelger";
import {
  regnJobbTid,
  validerJobbTid,
  type JobbTidFeil,
  type OvertidForslagRad,
} from "@sitedoc/shared";
import { SokbarNedtrekk } from "@/components/timer/SokbarNedtrekk";

export type SkjemaLonnsart = {
  id: string;
  navn: string;
  overtidsnivaa: number | null;
  aktiv: boolean;
  type: string;
  rekkefolge: number;
};

export type SkjemaLinje = {
  id: string;
  fraTid: string;
  tilTid: string;
  pauseMin: number;
  lonnsartId: string;
  timer: number;
  beskrivelse: string | null;
};

export type SkjemaRad47 = { nr: number; etikett: string; innhold: ReactNode };

// O12 pkt 18: reisen og den nye tiden bor i familien (`StedVelger`, leveranse (b) valg 1).
export { nyReiseTid, type SkjemaReise } from "@/components/timer/del-opp/StedVelger";

type Lagring = "ingen" | "lagrer" | "lagret" | "feil";

/**
 * Runde 23 funn 3: «Send dagen» sperres av ulagrede kort som finnes på dagen. Et kort som er borte
 * (angre del opp, jobben flyttet og fikk ny kort-id) kan ikke lagres og sperrer ikke.
 */
export function ulagretPaaDagen(ulagrede: ReadonlySet<string>, kortPaaDagen: readonly string[]): boolean {
  return kortPaaDagen.some((id) => ulagrede.has(id));
}

export function JobbSkjema({
  sheetId,
  kortId,
  linjer,
  ny,
  kilde,
  startLagret = false,
  lonnsarter,
  velgbareLonnsarter,
  andreRader,
  norm,
  normKjent = false,
  pauseEtterTimer,
  fastPauseFra,
  datoTekst,
  projectId,
  ecoId,
  organizationId,
  onAapneVindu,
  rader47,
  onUlagret,
  dataNokkel = "",
  tidsrundingMinutter = null,
  byggeplassId = null,
  stedValg,
  kanFlytteUnderprosjekt = true,
  arvetBeskrivelse = null,
  nyArvetBeskrivelse,
}: {
  sheetId: string;
  kortId: string;
  /** Jobbens 1–2 arbeidslinjer (sortert). Tom for en ny jobb. */
  linjer: readonly SkjemaLinje[];
  /** Ny jobb: stedet og forslaget. Raden lages ved første gyldige lagring (Til fylt). */
  ny?: {
    projectId: string;
    aktivitetId: string;
    byggeplassId: string | null;
    fraTid: string;
    tilTid: string;
    pauseMin: number;
    lonnsartId: string;
  };
  /** Gule felt og merke: forslaget kom fra firmaets arbeidstid eller forrige jobb. */
  kilde: SkjemaKilde | null;
  /** Jobben ble nettopp lagret fra utkastet (skjemaet er montert på nytt i kortet). */
  startLagret?: boolean;
  lonnsarter: readonly SkjemaLonnsart[];
  /** Arbeids-lønnsartene i nedtrekket (ikke reise). */
  velgbareLonnsarter: readonly SkjemaLonnsart[];
  /** Dagens andre timerader (uten jobbens arbeidslinjer). */
  andreRader: readonly OvertidForslagRad[];
  norm: number | null;
  /** H1a (HO9): `norm` er dagens kjente norm — 0 (helg/helligdag) gir hele jobben som overtid. */
  normKjent?: boolean;
  pauseEtterTimer: number;
  fastPauseFra: string | null;
  datoTekst: string;
  /** Jobbens prosjekt og underprosjekt (valgene i hodet, L3b). */
  projectId: string;
  ecoId: string | null;
  organizationId: string | undefined;
  /**
   * Blyanten: dagens vindu for linje 1 (byggeplass, aktivitet m.m.). Underprosjektet velges i
   * hodet (L3b). Ny jobb (retur O8 tillegg): vinduet for ny rad, med tidene som står i skjemaet.
   */
  onAapneVindu?: (nyTider?: { fraTid: string; tilTid: string }) => void;
  rader47: readonly SkjemaRad47[];
  /** Noe i skjemaet er ikke lagret (ugyldig felt eller feilet lagring). */
  onUlagret: (kortId: string, ulagret: boolean) => void;
  /**
   * Runde 23 funn 3: jobbens rader slik serveren har dem (arbeid, maskin, vare). Endres den mens
   * en lagring står som avvist, prøves lagringen én gang til (verdien kan være rettet et annet sted).
   */
  dataNokkel?: string;
  /** Firmaets tidsrunding (som timevinduet): Fra/Til rundes ved blur, klokkevelgerens steg. */
  tidsrundingMinutter?: number | null;
  /** Jobbens byggeplass (hodet). */
  byggeplassId?: string | null;
  /**
   * O8 D (§ 8.22): prosjekt og byggeplass som nedtrekk på en lagret jobb. Endres de, flyttes hele
   * jobben dit (`dagsseddel.flyttJobb`) — reisen blir stående. Jobben får ny kort-id (`onFlyttet`).
   */
  stedValg?: {
    prosjekter: readonly { id: string; navn: string }[];
    byggeplasser: readonly ByggeplassValg[];
    onFlyttet: (nyKortId: string) => void;
    /** O12 pkt 18: reisene i jobben. Finnes de, spør vinduet før jobben flyttes. */
    reiser?: readonly SkjemaReise[];
    /** O12 pkt 18: firmaets kjøretid til det nye stedet. null = mangler. */
    nyKjoretid?: (r: { projectId: string; byggeplassId: string | null; oppmotestedId: string | null }) => number | null;
  };
  /**
   * R1 b1: kan en lagret jobb flyttes til et annet underprosjekt (`flyttJobbEco`)? Nei når en linje
   * er attestert, eller returnert utenfor egen returnert sedel — da vises ikke nedtrekket.
   */
  kanFlytteUnderprosjekt?: boolean;
  /**
   * R33-B (Kenneth 2026-12-03, «første beskrivelse er førende»): den førende teksten til jobbens
   * kombinasjon (prosjekt + byggeplass + underprosjekt) fra et annet kort på dagen. Finnes den, er
   * «Hva gjorde du?» frivillig her — feltet viser den som plassholder og er ikke rødt.
   */
  arvetBeskrivelse?: string | null;
  /**
   * R33-B (Kenneth 2026-12-03 «Ja, web skal lagre teksten»): ny jobb — den førende teksten for
   * kombinasjonen med valgt underprosjekt. Raden lagres med den når den lages.
   */
  nyArvetBeskrivelse?: (externalCostObjectId: string | null) => string | null;
}) {
  const { t, i18n } = useTranslation();
  const utils = trpc.useUtils();
  const lagreTid = trpc.timer.dagsseddel.lagreJobbTid.useMutation();
  const tilfoy = trpc.timer.dagsseddel.tilfoyTimerRad.useMutation();
  const oppdater = trpc.timer.dagsseddel.oppdaterTimerRad.useMutation();
  const flyttEco = trpc.timer.dagsseddel.flyttJobbEco.useMutation();
  // L3b: prosjektets underprosjekter. Lukkede hentes også, bare for å kunne vise navnet når
  // jobben står på et underprosjekt som er lukket siden — valgene er de åpne.
  const { data: ecoer } = trpc.eksternKostObjekt.list.useQuery(
    { projectId, organizationId, inkluderLukket: true },
    { enabled: !!projectId },
  );
  const apneEcoer = (ecoer ?? []).filter((e) => e.status === "aktiv" && e.timerregistreringApen);
  const ecoNavn = (e: { proAdmId: string; kortNavn: string }) => `${e.proAdmId} · ${e.kortNavn}`;
  // Ny jobb: valget sendes med når raden lages (Til fylt). Lagret jobb: hele jobben flyttes.
  const [nyEcoId, setNyEcoId] = useState<string | null>(null);
  const valgtEcoId = linjer.length > 0 ? ecoId : nyEcoId;
  const lukketValgt =
    valgtEcoId && !apneEcoer.some((e) => e.id === valgtEcoId)
      ? ((ecoer ?? []).find((e) => e.id === valgtEcoId) ?? null)
      : null;
  // R1 b1: på lagret jobb vises nedtrekket bare når serveren tar flyttingen (`flyttHeleJobben`).
  const visUnderprosjekt = (linjer.length === 0 || kanFlytteUnderprosjekt) && (apneEcoer.length > 0 || !!valgtEcoId);
  const [ecoSok, setEcoSok] = useState("");
  // O8 (§ 8.22 punkt 3): knapper så lenge «Uten» og alle underprosjektene får plass på én
  // linje; ellers søkbar nedtrekk. Kan ikke bredden måles: som før (≤ 6 gir knapper).
  const ecoValg = [
    { id: null as string | null, navn: t("timer.jobbSkjema.utenUnderprosjekt"), lukket: false },
    ...apneEcoer.map((e) => ({ id: e.id as string | null, navn: ecoNavn(e), lukket: false })),
    ...(lukketValgt ? [{ id: lukketValgt.id as string | null, navn: ecoNavn(lukketValgt), lukket: true }] : []),
  ];
  const ecoPlass = useFaarPlassPaaEnLinje(`${visUnderprosjekt}|${ecoValg.map((v) => v.navn).join("|")}`);
  const ecoKnapper = ecoPlass.faarPlass ?? apneEcoer.length <= 6;
  // Feilet flytting: «Prøv igjen» sender samme valg på nytt.
  const ventendeEco = useRef<{ id: string | null } | null>(null);

  const l1 = linjer[0];
  const l2 = linjer[1];
  // R33-B: jobbens førende tekst = første linje (sortert på tid) med tekst. Linjer med egen tekst
  // beholder den; feltet skriver bare til tomme linjer og linjer med den gamle førende teksten.
  const forendeTekst = linjer.find((l) => (l.beskrivelse ?? "").trim() !== "")?.beskrivelse ?? "";
  // R33-B (Kenneth 2026-12-03 «Ja, web skal lagre teksten»): kombinasjonens førende tekst fra et
  // annet kort. En linje uten egen tekst lagres med den (arv); egen tekst endres aldri.
  const arvet = ((l1 ? arvetBeskrivelse : nyArvetBeskrivelse?.(nyEcoId)) ?? "").trim() || null;
  const lagretVerdi = l1
    ? {
        fra: l1.fraTid,
        til: (l2 ?? l1).tilTid,
        pause: String(l1.pauseMin),
        art1: l1.lonnsartId,
        art2: l2?.lonnsartId ?? null,
        beskrivelse: forendeTekst,
      }
    : {
        fra: ny?.fraTid ?? "",
        til: ny?.tilTid ?? "",
        pause: String(ny?.pauseMin ?? 0),
        art1: ny?.lonnsartId ?? "",
        art2: null as string | null,
        beskrivelse: "",
      };
  const lagretNokkel = JSON.stringify(lagretVerdi);

  const [fra, setFra] = useState(lagretVerdi.fra);
  const [til, setTil] = useState(lagretVerdi.til);
  const [pause, setPause] = useState(lagretVerdi.pause);
  const [art1, setArt1] = useState(lagretVerdi.art1);
  const [art2, setArt2] = useState<string | null>(lagretVerdi.art2);
  const [beskrivelse, setBeskrivelse] = useState(lagretVerdi.beskrivelse);
  const [beroert, setBeroert] = useState(false);
  const [lagring, setLagring] = useState<Lagring>(startLagret ? "lagret" : "ingen");
  const [serverFeil, setServerFeil] = useState<string | null>(null);
  const [visFeil, setVisFeil] = useState(false);
  // O2: arbeideren skriver i et tidsfelt — ingen feilmelding før feltet forlates.
  const [skriver, setSkriver] = useState(false);
  // O2: timefeltet mens det redigeres (null = viser regnet timer).
  const [timerTekst, setTimerTekst] = useState<string | null>(null);
  // O2: blur tolker feltet først; lagringen kjøres etter at de tolkede verdiene er rendret.
  const [lagreSignal, setLagreSignal] = useState(0);

  // Nye verdier fra serveren (etter lagring, eller endret et annet sted) tas inn når feltene
  // står som sist lagret — en pågående endring overskrives ikke.
  const forrige = useRef(lagretVerdi);
  useEffect(() => {
    const f = forrige.current;
    forrige.current = lagretVerdi;
    if (fra === f.fra) setFra(lagretVerdi.fra);
    if (til === f.til) setTil(lagretVerdi.til);
    if (pause === f.pause) setPause(lagretVerdi.pause);
    if (art1 === f.art1) setArt1(lagretVerdi.art1);
    if (art2 === f.art2) setArt2(lagretVerdi.art2);
    if (beskrivelse === f.beskrivelse) setBeskrivelse(lagretVerdi.beskrivelse);
    // Bare når serverens verdier endres (nøkkelen), ikke ved hver tastetrykk.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lagretNokkel]);

  const pauseMin = lesPauseMin(pause);
  const tidFeil: JobbTidFeil | null = validerJobbTid({ fraTid: fra, tilTid: til, pauseMin });
  const tilMangler = !!ny && til.trim() === "";
  const artFor = (id: string | null) => lonnsarter.find((l) => l.id === id) ?? null;
  const regnet = tidFeil
    ? null
    : regnJobbTid({
        fraTid: fra,
        tilTid: til,
        pauseMin,
        linje1Overtidsnivaa: artFor(art1)?.overtidsnivaa ?? null,
        andreRader,
        norm,
        normKjent,
        lonnsarter,
        pauseEtterTimer,
        fastPauseFra,
      });

  const tidsfeltEndret = !l1 || fra !== lagretVerdi.fra || til !== lagretVerdi.til || pause !== lagretVerdi.pause;
  // Gate 129 V1: lønnsarten som lagres på linje 1. Flyttes tiden slik at hele jobben ligger
  // over normen, blir det firmaets overtidsart — samme regel som serveren (`lagreJobbTid`).
  // Et bytte på uendret tid beholdes. Nedtrekket viser denne verdien.
  const art1Lagres =
    tidsfeltEndret && regnet?.ok && regnet.helOvertid && regnet.overtidLonnsart ? regnet.overtidLonnsart.id : art1;
  const tidEndret =
    tidsfeltEndret ||
    art1 !== lagretVerdi.art1 ||
    (!!l2 && art2 !== lagretVerdi.art2);
  // Gate 129 V2: skjemaet viser regnet linjedeling. Avviker den fra de lagrede linjene (antall,
  // fra/til eller timer) uten at noe er endret her — feilet lagring, en annen jobb endret, eldre
  // data — er lønnsgrunnlaget ikke det skjemaet viser: kortet står som ulagret til det lagres.
  const avvik =
    !!l1 &&
    !tidEndret &&
    !!regnet?.ok &&
    (regnet.linjer.length !== linjer.length ||
      regnet.linjer.some((r, i) => {
        const l = linjer[i];
        return !l || r.fraTid !== l.fraTid || r.tilTid !== l.tilTid || Math.abs(r.timer - l.timer) > 0.005;
      }));
  const beskrivelseEndret = !!l1 && beskrivelse.trim() !== (lagretVerdi.beskrivelse ?? "").trim();
  // Ulagret = lagring pågår eller feilet, eller et endret felt er ugyldig. En ny jobb uten Til
  // er ingen ulagret endring: den forsvinner når kortet forlates (§ 2e).
  const ulagret =
    lagring === "feil" || lagring === "lagrer" || avvik || (!tilMangler && !!tidFeil && tidEndret);
  useEffect(() => {
    onUlagret(kortId, ulagret);
  }, [kortId, ulagret, onUlagret]);
  // R1: avmonteres skjemaet (annet kort åpnet), står «ulagret» som det var — en avmontering
  // låser ikke opp «Send dagen». En lagring som pågår, melder selv når den er ferdig (`ferdig`).
  const montert = useRef(true);
  const sistUlagret = useRef(ulagret);
  sistUlagret.current = ulagret;
  useEffect(() => {
    montert.current = true;
    return () => {
      montert.current = false;
      if (!sistUlagret.current) onUlagret(kortId, false);
    };
  }, [kortId, onUlagret]);

  // `visTekst: false`: feilen står allerede der handlingen skjedde (stedvalget, `StedVelger`);
  // nederst står da bare «Ikke lagret · Prøv igjen», uten å gjenta teksten.
  // Runde 23 funn 3: hva siste lagring gjaldt — bare tid og beskrivelse prøves på nytt av seg selv.
  const sisteLagring = useRef<"tid" | "flytt">("tid");
  const ferdig = async (
    oppdatert: Promise<unknown>,
    o: { visTekst?: boolean; gjelder?: "tid" | "flytt" } = {},
  ) => {
    sisteLagring.current = o.gjelder ?? "tid";
    setLagring("lagrer");
    setServerFeil(null);
    let ok = false;
    try {
      await oppdatert;
      ok = true;
    } catch (e) {
      if (montert.current && o.visTekst !== false) setServerFeil((e as { message?: string }).message ?? null);
    } finally {
      // R1: også ved feil — det som ble lagret (helt eller delvis), skal vises uten F5.
      await utils.timer.dagsseddel.hentMedId.invalidate({ id: sheetId });
    }
    if (montert.current) setLagring(ok ? "lagret" : "feil");
    // Avmontert under lagringen: skjemaet kan ikke lenger melde. Lykkes lagringen, er kortet
    // som serveren har det; feiler den, står det som ulagret til kortet åpnes igjen.
    else if (ok) onUlagret(kortId, false);
  };

  const lagreTiden = () => {
    if (lagring === "lagrer") return;
    if (tilMangler) return;
    if (tidFeil) {
      setVisFeil(true);
      return;
    }
    setVisFeil(false);
    if (!tidEndret && !avvik && lagring !== "feil") return;
    if (!l1) {
      if (!ny) return;
      // Ny jobb (R1): ett kall. Raden lages med hele spennet, og serveren fordeler linjene i
      // samme transaksjon (som `lagreJobbTid`). Feiler kallet, er ingenting lagret.
      void ferdig(
        tilfoy.mutateAsync({
          sheetId,
          projectId: ny.projectId,
          byggeplassId: ny.byggeplassId,
          // Ligger hele jobben over normen, får den firmaets overtidsart med en gang (`art1Lagres`).
          lonnsartId: art1Lagres,
          aktivitetId: ny.aktivitetId,
          externalCostObjectId: nyEcoId,
          timer: regnet?.ok ? regnet.timer : 0,
          fraTid: fra,
          tilTid: til,
          pauseMin,
          kortId,
          somJobb: true,
          // R33-B: ny jobb i en kombinasjon med førende tekst lagres med den (linje 2 kopierer).
          ...(arvet ? { beskrivelse: arvet } : {}),
        }),
      );
      return;
    }
    // R33-B: linjer uten tekst i en kombinasjon med førende tekst får den før tiden lagres (tid og
    // pause sendes uendret, som `lagreBeskrivelse`). Linjer med tekst røres ikke.
    const tommeLinjer = arvet ? linjer.filter((l) => (l.beskrivelse ?? "").trim() === "") : [];
    void ferdig(
      (async () => {
        for (const l of tommeLinjer) {
          await oppdater.mutateAsync({
            id: l.id,
            beskrivelse: arvet,
            fraTid: l.fraTid,
            tilTid: l.tilTid,
            pauseMin: l.pauseMin,
            timer: l.timer,
          });
        }
        await lagreTid.mutateAsync({
          sheetId,
          kortId,
          fraTid: fra,
          tilTid: til,
          pauseMin,
          linjer: [
            { radId: l1.id, lonnsartId: art1Lagres },
            ...(l2 ? [{ radId: l2.id, lonnsartId: art2 ?? l2.lonnsartId }] : []),
          ],
        });
      })(),
    );
  };

  useEffect(() => {
    if (lagreSignal > 0) lagreTiden();
    // Bare når et tidsfelt er forlatt (signalet), med verdiene etter tolkingen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lagreSignal]);

  const lagreBeskrivelse = () => {
    if (!l1 || !beskrivelseEndret || lagring === "lagrer") return;
    // R33-B: tømt felt i en kombinasjon med førende tekst lagres med den (arv), som telefonen.
    const tekst = beskrivelse.trim() === "" ? arvet : beskrivelse;
    // R33-B (K5-paritet med telefonen): «Hva gjorde du?» er jobbens førende tekst. Den skrives bare
    // til linjer som er tomme eller har den gamle førende teksten — en linjes egen tekst står.
    // Tid og pause sendes uendret.
    const gammel = forendeTekst.trim();
    const mottakere = linjer.filter((l) => {
      const egen = (l.beskrivelse ?? "").trim();
      return egen === "" || egen === gammel;
    });
    void ferdig(
      (async () => {
        for (const l of mottakere) {
          await oppdater.mutateAsync({
            id: l.id,
            beskrivelse: tekst,
            fraTid: l.fraTid,
            tilTid: l.tilTid,
            pauseMin: l.pauseMin,
            timer: l.timer,
          });
        }
      })(),
    );
  };

  // L3b: underprosjekt for hele jobben (timer, maskin, vare, tillegg, utlegg — ikke reise).
  const velgEco = (nyId: string | null) => {
    if (lagring === "lagrer") return;
    if (!l1) {
      setNyEcoId(nyId);
      return;
    }
    if (nyId === ecoId && !ventendeEco.current) return;
    ventendeEco.current = { id: nyId };
    void ferdig(
      (async () => {
        await flyttEco.mutateAsync({ sheetId, kortId, externalCostObjectId: nyId });
        ventendeEco.current = null;
      })(),
      { gjelder: "flytt" },
    );
  };

  // O8 D: prosjekt eller byggeplass endret på lagret jobb — hele jobben flyttes (`StedVelger`).
  const stedProvIgjen = useRef<(() => boolean) | null>(null);

  const provIgjen = () => {
    if (stedProvIgjen.current?.()) return;
    if (ventendeEco.current) {
      velgEco(ventendeEco.current.id);
      return;
    }
    if (tidEndret || avvik || !l1) lagreTiden();
    if (beskrivelseEndret) lagreBeskrivelse();
  };

  // Runde 23 funn 3: avvist lagring (f.eks. «maskin 4 t, arbeid 3,5 t») og verdien rettes et annet
  // sted (maskinvinduet, timevinduet). Jobbens data endres da, og lagringen prøves én gang til:
  // er verdien gyldig nå, lagres den og feilen og sperren forsvinner; avvises den, står den nye
  // feilen. Står feltene som det lagrede, er det ingenting å lagre. Uendrede data (selve avvisningen
  // henter skjermen på nytt) gir ingen ny lagring. Feilet sted- eller underprosjektflytting er
  // brukerens valg og venter på «Prøv igjen».
  const feilNokkel = useRef<string | null>(null);
  useEffect(() => {
    feilNokkel.current = lagring === "feil" ? dataNokkel + lagretNokkel : null;
    // Bare når lagringen skifter tilstand: nøkkelen der avvisningen skjedde.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lagring]);
  useEffect(() => {
    const nokkel = dataNokkel + lagretNokkel;
    if (lagring !== "feil" || feilNokkel.current === null || feilNokkel.current === nokkel) return;
    if (sisteLagring.current !== "tid") return;
    feilNokkel.current = nokkel;
    if (!tidEndret && !avvik && !beskrivelseEndret && !!l1) {
      setLagring("ingen");
      setServerFeil(null);
      return;
    }
    if (tidEndret || avvik || !l1) lagreTiden();
    if (beskrivelseEndret) lagreBeskrivelse();
    // Bare når serverens data for jobben endres.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataNokkel, lagretNokkel]);

  const gul = !!kilde && !beroert;
  const felt = (feil: boolean) =>
    `rounded border px-2 py-1 text-sm tabular-nums ${
      feil ? "border-red-500" : gul ? "border-yellow-300 bg-yellow-50" : "border-gray-300"
    }`;
  const endre = (sett: (v: string) => void) => (e: { target: { value: string } }) => {
    setBeroert(true);
    setSkriver(true);
    sett(e.target.value);
  };
  // Fra/Til forlates: klokkefeltet gir "" eller HH:MM; rund som timevinduet, og lagre.
  const forlatKlokke = (verdi: string, sett: (v: string) => void) => {
    sett(verdi === "" ? "" : rundTilNarmeste(verdi, tidsrundingMinutter));
    setSkriver(false);
    setLagreSignal((n) => n + 1);
  };
  const forlatTid = () => {
    setSkriver(false);
    setTimerTekst(null);
    setLagreSignal((n) => n + 1);
  };
  const endreTimer = (v: string) => {
    setBeroert(true);
    setSkriver(true);
    setTimerTekst(v);
    const nyTil = tilFraTimer(fra, v, pauseMin);
    if (nyTil) setTil(nyTil);
  };
  // Samme steg som timevinduets `timeStep` (sekunder).
  const stegSek = klokkeSteg(tidsrundingMinutter) * 60;
  const fmt = (n: number) => formaterTimer(n, i18n.language);
  const visTidFeil = !skriver && ((visFeil && !!tidFeil) || tilMangler);
  const feilFelt = (feil: boolean) => !skriver && feil;
  const etikett = "w-28 shrink-0 text-xs font-medium text-gray-500";
  // Runde 22 (c2) RETUR: radene 1–8 er kortmalens `KortRad` (nummer, etikett, `data-del`), som
  // attesteringen og dagskortets par. Radene over (kilde, sted, underprosjekt) har malens innrykk.
  const rad = "flex flex-wrap items-start gap-3 border-b border-gray-100 px-4 py-2";
  const tom = <span className="text-sm text-gray-400">—</span>;

  return (
    <div data-testid="jobb-skjema">
      {(kilde || onAapneVindu) && (
        <div className="flex items-center gap-2 border-b border-gray-100 px-4 pb-2">
          {kilde && (
            <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs text-green-800" data-testid="skjema-kilde">
              {kilde === "firma" ? t("timer.jobbSkjema.kildeFirma") : t("timer.jobbSkjema.kildeForrige")}
            </span>
          )}
          {onAapneVindu && (
            <button
              type="button"
              onClick={() => onAapneVindu(ny ? { fraTid: fra, tilTid: til } : undefined)}
              className="ml-auto inline-flex items-center gap-1 text-xs text-gray-500 hover:text-gray-800"
              title={t(ny ? "timer.jobbSkjema.aapneVinduHintNy" : "timer.jobbSkjema.aapneVinduHint")}
            >
              <Pencil className="h-3.5 w-3.5" />
              {t("timer.jobbSkjema.aapneVindu")}
            </button>
          )}
        </div>
      )}

      {l1 && stedValg && (
        <StedVelger
          sheetId={sheetId}
          kortId={kortId}
          projectId={projectId}
          byggeplassId={byggeplassId}
          prosjekter={stedValg.prosjekter}
          byggeplasser={stedValg.byggeplasser}
          reiser={stedValg.reiser}
          nyKjoretid={stedValg.nyKjoretid}
          disabled={lagring === "lagrer"}
          kjor={(arbeid) => ferdig(arbeid, { visTekst: false, gjelder: "flytt" })}
          onFlyttet={stedValg.onFlyttet}
          provIgjenRef={stedProvIgjen}
          radKlasse={rad}
          etikettKlasse={etikett}
        />
      )}

      {visUnderprosjekt && (
        <div className={rad} data-testid="skjema-underprosjekt">
          <span className={etikett}>{t("timer.jobbSkjema.underprosjekt")}</span>
          {/* O8: flaten har fast bredde (basis-0) — bytte mellom knapper og nedtrekk endrer den
              ikke, så grensen flimrer ikke. Målet er en usynlig kopi av knappene på én linje. */}
          <div ref={ecoPlass.plassRef} className="min-w-0 flex-1 basis-0" data-testid="underprosjekt-plass">
          <div aria-hidden="true" className="pointer-events-none invisible h-0 overflow-hidden">
            <div ref={ecoPlass.maalRef} className="flex w-max gap-2" data-underprosjekt-maal="">
              {ecoValg.map((v) => (
                <span key={v.id ?? "uten"} className="shrink-0 rounded-full border px-3 py-1 text-sm">
                  {v.navn}
                </span>
              ))}
            </div>
          </div>
          {ecoKnapper ? (
            <div className="flex flex-wrap gap-2" role="group" aria-label={t("timer.jobbSkjema.underprosjekt")}>
              {ecoValg.map((v) => {
                const valgt = v.id === valgtEcoId;
                return (
                  <button
                    key={v.id ?? "uten"}
                    type="button"
                    aria-pressed={valgt}
                    disabled={v.lukket || lagring === "lagrer"}
                    onClick={() => velgEco(v.id)}
                    title={v.lukket ? t("timer.jobbSkjema.underprosjektLukket") : undefined}
                    className={`rounded-full border px-3 py-1 text-sm ${
                      valgt
                        ? "border-blue-700 bg-blue-700 text-white"
                        : "border-gray-300 bg-white text-gray-800 hover:border-gray-400"
                    } disabled:cursor-default`}
                  >
                    {v.navn}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="search"
                value={ecoSok}
                onChange={(e) => setEcoSok(e.target.value)}
                placeholder={t("timer.jobbSkjema.sokUnderprosjekt")}
                aria-label={t("timer.jobbSkjema.sokUnderprosjekt")}
                className="w-40 rounded border border-gray-300 px-2 py-1 text-sm"
              />
              <select
                aria-label={t("timer.jobbSkjema.underprosjekt")}
                value={valgtEcoId ?? ""}
                disabled={lagring === "lagrer"}
                onChange={(e) => velgEco(e.target.value === "" ? null : e.target.value)}
                className="max-w-xs rounded border border-gray-300 px-2 py-1 text-sm"
              >
                <option value="">{t("timer.jobbSkjema.utenUnderprosjekt")}</option>
                {lukketValgt && (
                  <option value={lukketValgt.id} disabled>
                    {ecoNavn(lukketValgt)}
                  </option>
                )}
                {apneEcoer
                  .filter((e) => {
                    const s = ecoSok.trim().toLowerCase();
                    return e.id === valgtEcoId || s === "" || ecoNavn(e).toLowerCase().includes(s);
                  })
                  .map((e) => (
                    <option key={e.id} value={e.id}>
                      {ecoNavn(e)}
                    </option>
                  ))}
              </select>
            </div>
          )}
          </div>
        </div>
      )}

      <KortRad nr={KORT_RADER.fraTil} navn={t("timer.jobbSkjema.fraTil")}>
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <input
              aria-label={t("timer.jobbSkjema.fra")}
              value={fra}
              onChange={endre(setFra)}
              onBlur={(e) => forlatKlokke(e.target.value, setFra)}
              type="time"
              step={stegSek}
              className={`w-28 ${felt(feilFelt(visFeil && (tidFeil === "format" || tidFeil === "fraForTil") && !tilMangler))}`}
            />
            <span className="text-gray-400">–</span>
            <input
              aria-label={t("timer.jobbSkjema.til")}
              value={til}
              onChange={endre(setTil)}
              onBlur={(e) => forlatKlokke(e.target.value, setTil)}
              type="time"
              step={stegSek}
              className={`w-28 ${felt(feilFelt(tilMangler || (visFeil && (tidFeil === "format" || tidFeil === "fraForTil"))))}`}
            />
            <span className="text-xs text-gray-500">{t("timer.jobbSkjema.pause")}</span>
            <input
              aria-label={t("timer.jobbSkjema.pause")}
              value={pause}
              onChange={endre(setPause)}
              onBlur={forlatTid}
              inputMode="numeric"
              className={`w-14 ${felt(feilFelt(visFeil && tidFeil === "pause"))}`}
            />
            {/* O2 (Bilde 2-pila): timer redigeres der de står. */}
            <span className="text-sm text-gray-700">=</span>
            <input
              aria-label={t("timer.jobbSkjema.timer")}
              data-testid="skjema-timer"
              value={timerTekst ?? (regnet?.ok ? fmt(regnet.timer) : "")}
              onFocus={() => setTimerTekst(regnet?.ok ? fmt(regnet.timer) : "")}
              onChange={(e) => endreTimer(e.target.value)}
              onBlur={forlatTid}
              inputMode="decimal"
              placeholder="--"
              className={`w-16 ${felt(false)}`}
            />
            <span className="text-sm text-gray-700">t</span>
          </div>
          {visTidFeil && (
            <p className="text-xs text-red-600" role="alert">
              {tilMangler
                ? t("timer.jobbSkjema.fyllTil")
                : tidFeil === "format"
                  ? t("timer.jobbSkjema.feilFormat")
                  : tidFeil === "fraForTil"
                    ? t("timer.jobbSkjema.feilFraForTil")
                    : t("timer.jobbSkjema.feilPause")}
            </p>
          )}
        </div>
      </KortRad>

      <KortRad nr={KORT_RADER.lonnsart} navn={t("timer.jobbSkjema.lonnsart")}>
        {tilMangler || !regnet?.ok ? (
          <span className="text-sm text-gray-400">{tilMangler ? t("timer.jobbSkjema.kommerNaarTil") : "—"}</span>
        ) : (
          <div className="flex flex-col gap-1">
            {(() => {
              const [r1, r2] = regnet.linjer;
              const linje1Tekst = r1 ? t("timer.jobbSkjema.linje", { fra: r1.fraTid, til: r1.tilTid, timer: fmt(r1.timer) }) : "";
              return (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm text-gray-700">{linje1Tekst}</span>
                    <SokbarNedtrekk
                      aria-label={t("timer.jobbSkjema.lonnsart")}
                      value={art1Lagres}
                      onChange={(e) => {
                        setBeroert(true);
                        setArt1(e.target.value);
                      }}
                      onBlur={lagreTiden}
                      className={felt(false)}
                    >
                      {velgbareLonnsarter.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.navn}
                        </option>
                      ))}
                    </SokbarNedtrekk>
                  </div>
                  {regnet.helOvertid && norm !== null && (
                    <span className="text-xs text-gray-500">
                      {t("timer.jobbSkjema.helOvertid", { dato: datoTekst, norm: fmt(norm) })}
                    </span>
                  )}
                  {/* R3: over normen, men firmaet har ingen overtidsart med nivå — sies fra. */}
                  {regnet.overtidManglerArt != null && (
                    <span className="text-xs text-amber-800" data-testid="overtid-mangler-art">
                      {t("timer.overtidForslag.manglerArt", { nivaa: regnet.overtidManglerArt })}
                    </span>
                  )}
                  {r2 && (
                    <div className="flex flex-wrap items-center gap-2" data-testid="overtid-linje">
                      {l2 ? (
                        <SokbarNedtrekk
                          aria-label={t("timer.jobbSkjema.lonnsart")}
                          value={art2 ?? l2.lonnsartId}
                          onChange={(e) => {
                            setBeroert(true);
                            setArt2(e.target.value);
                          }}
                          onBlur={lagreTiden}
                          className={felt(false)}
                        >
                          {velgbareLonnsarter
                            .filter((l) => l.overtidsnivaa != null)
                            .map((l) => (
                              <option key={l.id} value={l.id}>
                                {l.navn}
                              </option>
                            ))}
                        </SokbarNedtrekk>
                      ) : (
                        <span className="text-sm font-medium text-gray-800">{regnet.overtidLonnsart?.navn}</span>
                      )}
                      <span className="text-sm text-gray-700">
                        {t("timer.jobbSkjema.overtidLinje", {
                          fra: r2.fraTid,
                          til: r2.tilTid,
                          timer: fmt(r2.timer),
                          dato: datoTekst,
                          norm: norm === null ? "?" : fmt(norm),
                        })}
                      </span>
                    </div>
                  )}
                </>
              );
            })()}
          </div>
        )}
      </KortRad>

      <KortRad
        nr={KORT_RADER.hvaGjorde}
        navn={arvet ? t("timer.jobbSkjema.hvaGjorde") : `${t("timer.jobbSkjema.hvaGjorde")} *`}
      >
        <textarea
          aria-label={t("timer.jobbSkjema.hvaGjorde")}
          value={beskrivelse}
          disabled={!l1}
          onChange={(e) => setBeskrivelse(e.target.value)}
          onBlur={lagreBeskrivelse}
          rows={2}
          placeholder={
            !l1
              ? t("timer.jobbSkjema.kommerNaarTil")
              : arvet
                ? t("timer.jobbSkjema.somFor", { tekst: arvet })
                : t("timer.jobbSkjema.hvaGjordePlassholder")
          }
          className={`w-full min-w-[16rem] rounded border px-2 py-1 text-sm ${
            l1 && beskrivelse.trim() === "" && !arvet ? "border-red-400" : "border-gray-300"
          } disabled:bg-gray-50`}
        />
      </KortRad>

      {rader47.map((r) => (
        <KortRad key={r.nr} nr={r.nr} navn={r.etikett}>
          {l1 ? r.innhold : tom}
        </KortRad>
      ))}

      <div className="px-4 pt-2 text-xs" aria-live="polite">
        {lagring === "lagrer" && <span className="text-gray-500">{t("timer.jobbSkjema.lagrer")}</span>}
        {lagring === "lagret" && !ulagret && <span className="text-green-700">{t("timer.jobbSkjema.lagret")}</span>}
        {(lagring === "feil" || (avvik && lagring !== "lagrer")) && (
          <span className="text-red-600" role="alert" data-testid="ikke-lagret">
            {t("timer.jobbSkjema.ikkeLagret")}
            {serverFeil ? ` — ${serverFeil}` : ""}{" "}
            <button type="button" onClick={provIgjen} className="font-medium underline">
              {t("timer.jobbSkjema.provIgjen")}
            </button>
          </span>
        )}
      </div>
    </div>
  );
}

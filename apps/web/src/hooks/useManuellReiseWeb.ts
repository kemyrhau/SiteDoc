"use client";

import { useMemo } from "react";
import {
  leggTilDager,
  effektivKortByggeplass,
  arbeidsreiseKortId,
  egetReiseKort,
  erApenOverforing,
  jobberFraArbeidsrader,
  kortIdNokkel,
  kortPaaSedelFraRader,
  velgReiseKort,
  finnDagsramme,
  gjeldendeMidlertidig,
  kontorOverforingOppsett,
  kontorOverforingRetning,
  løsOppmote,
  løsAnnetStedKort,
  løsAnnetStedHjemreise,
  løsOverforingKort,
  løsReiseKort,
  planleggAvslutt,
  planleggOppmoteBytte,
  tilIsoDato,
  type DagsforslagOverforingCelle,
  type OppmoteBytte,
  type OppmoteByttKall,
  type OppmotePeriodeInput,
  type OppmoteResultat,
  type ReiseKortResultat,
  type ReiseRegelsett,
  type ReiseKategori,
} from "@sitedoc/shared";
import { trpc } from "@/lib/trpc";

/* ============================================================================
 *  POST 2026-11-15 (13) L2 § 7 C: reise-kortet («+ Reise») på web.
 *
 *  Samme regel som mobilens `useManuellReise` — kun datakilden er tRPC i
 *  stedet for lokal cache. Den ansatte velger aldri oppmøtested: periodene
 *  (`oppmotePeriode.hentMine`) løses med den DELTE `løsOppmote`, og tid,
 *  kjøretid og lønnsart regnes med `løsReiseKort`.
 *
 *  O16 (vedtak-timer-web.md § Reisevinduet pkt 1–2): oppmøtestedet er ett felt i «Fra → Til»
 *  (`annetKontorId` = kontoret arbeideren har valgt i feltet; null = dagens). Et annet kontor
 *  blir midlertidig oppmøtested fra «Gjelder fra» (til og med «Til og med»); det faste kontoret
 *  mens et eget midlertidig gjelder, avslutter det på «Siste dag». Planen er den delte
 *  `planleggOppmoteBytte`. Tredje valg «Til annet oppmøtested» (`{ type: "kontor" }`) er en
 *  reise kontor → kontor med firmaets kjøretid mellom kontorene (`løsOverforingKort`, som mobil).
 *
 *  Runde 2 timer (Kenneth 2026-11-26, «Annet sted»): fjerde valg `{ type: "annetSted" }` — reise
 *  fra et oppmøtested til et sted arbeideren skriver selv (kurs o.l.). Ingen byggeplass, ingen
 *  kjøretidstabell, ingen oppmøtested-periode: arbeideren fører tiden (`løsAnnetStedKort`).
 *  Runde 4 timer: `{ type: "annetSted", hjem: true }` er hjemreisen derfra — samme vei, retning
 *  retur (`løsAnnetStedHjemreise`); `annetSted.fraOppmotestedId` er da oppmøtestedet reisen ender på.
 *
 *  «Siste valg på enheten» (lagret i nettleseren) er fjernet (Kenneth-beslutning 7).
 * ============================================================================ */

/** Runde 4 timer: `hjem` = hjemreisen fra «Annet sted» (retur — Fra stedet, Til oppmøtestedet). */
export type ReiseKortValg = { type: "tur" } | { type: "retur" } | { type: "kontor" } | { type: "annetSted"; hjem?: boolean };

/** Kallet `oppmotePeriode.overforing` får når oppmøtestedet byttes (O16: arbeiderens datoer). */
export type KontorOverforingKall = OppmoteByttKall;

export type ReiseKortByggeplass = { id: string; projectId: string; name: string | null };

/** w15b: en rad på sedelen slik linja «havner i» og overlapp-sperren leser den. */
export type ReiseHavnerRad = {
  fraTid: string | null;
  erReise: boolean;
  kortId?: string | null;
  projectId?: string | null;
  ecoId?: string | null;
  /** Radens egen byggeplass; den effektive regnes med sedelens. */
  byggeplassId?: string | null;
  /** ms */
  opprettet?: number;
  attestertStatus?: string | null;
};

/** w15f (F55): maskin-, tillegg- og utleggsrader på sedelen — kort som ikke har arbeid. */
export type ReiseHavnerAnnenRad = {
  kortId: string | null;
  projectId: string | null;
  ecoId: string | null;
  byggeplassId: string | null;
  /** ms */
  opprettet: number;
};

export type ReiseHavnerI =
  | { type: "jobb"; kortId: string; byggeplassId: string | null; projectId: string }
  /** w15f (F55): et kort som finnes, men ikke har arbeid (bare maskin, tillegg eller utlegg). */
  | { type: "kort"; kortId: string; byggeplassId: string | null; projectId: string }
  | { type: "eget"; projectId: string };

/**
 * w15b: hvilket kort reisen havner i — det serveren gjør i `sikreKortId`
 * (`apps/api/src/services/timer/kortId.ts`) etter lagring, regnet før lagring:
 *  - reise (`erReise`): den delte `velgReiseKort` på dagens jobber; `null` → eget kort.
 *  - under terskel (`erReise` false): raden er arbeid og står i kortet med samme
 *    nøkkel (prosjekt, effektiv byggeplass, underprosjekt), ellers eget kort.
 * Linja følger regelen den kaller — endres `velgReiseKort` (w15c), endres linja.
 * § 8.22 punkt 3: en lagret reise (`lagret`) med uendret nøkkel blir i kortet den står i —
 * regelen gjelder bare ny reise og reise der prosjekt, byggeplass eller underprosjekt rettes.
 * w15f (F55): med `andreRader` og `eier` ser linja også kort uten arbeid. Reise uten jobb får
 * `egetReiseKort` (serveren, `kortId.ts`); har en maskin-, tillegg- eller utleggsrad den id-en,
 * står reisen i det kortet. Under terskel brukes `losKortId`-regelen mot alle radtypene.
 */
export function reiseHavnerI(args: {
  rader: readonly ReiseHavnerRad[];
  /** w15f (F55): maskin, tillegg og utlegg på sedelen. */
  andreRader?: readonly ReiseHavnerAnnenRad[];
  /** w15f (F55): sedelens eier og dato (ÅÅÅÅ-MM-DD) — kort-id-en regnes som på serveren. */
  eier?: { userId: string; dato: string } | null;
  sedelByggeplass: { id: string; projectId: string } | null;
  reise: {
    projectId: string;
    ecoId: string | null;
    byggeplassId: string | null;
    retning: "ut" | "retur" | null;
    fraTid: string | null;
    erReise: boolean;
  };
  /** O1 (§ 8.22): jobben vinduet ble åpnet fra. Under terskel står turen i den jobben når
   *  nøkkelen er lik (`arbeidsreiseKortId`), ellers i eldste jobb med nøkkelen som før. */
  jobbKortId?: string | null;
  /** § 8.22 punkt 3: reiseraden slik den er lagret (ved retting). Utelatt = ny reise. */
  lagret?: {
    kortId: string | null;
    projectId: string | null;
    byggeplassId: string | null;
    ecoId: string | null;
    erReise: boolean;
  } | null;
}): ReiseHavnerI {
  const { rader, sedelByggeplass, reise } = args;
  const andre = (args.andreRader ?? []).map((r) => ({
    kortId: r.kortId,
    nokkel: kortIdNokkel({
      projectId: r.projectId,
      byggeplassId: effektivKortByggeplass(r.projectId, r.byggeplassId, sedelByggeplass),
      ecoId: r.ecoId,
    }),
    opprettet: r.opprettet,
  }));
  const jobber = jobberFraArbeidsrader(
    rader
      .filter((r) => !r.erReise)
      .map((r) => ({
        kortId: r.kortId ?? null,
        projectId: r.projectId ?? null,
        ecoId: r.ecoId ?? null,
        byggeplassId: effektivKortByggeplass(r.projectId ?? null, r.byggeplassId, sedelByggeplass),
        fraTid: r.fraTid,
        opprettet: r.opprettet ?? 0,
        attestertStatus: r.attestertStatus ?? null,
      })),
  );
  const reiseNokkel = {
    projectId: reise.projectId,
    byggeplassId: effektivKortByggeplass(reise.projectId, reise.byggeplassId, sedelByggeplass),
    ecoId: reise.ecoId,
  };
  let kortId: string | null;
  // F55: kortet uten arbeid reisen havner i, når den ikke står i en jobb.
  let annetKort: string | null = null;
  const lagret = args.lagret;
  const lagretKort =
    reise.erReise &&
    lagret?.erReise &&
    lagret.kortId &&
    kortIdNokkel({
      projectId: lagret.projectId,
      byggeplassId: effektivKortByggeplass(lagret.projectId, lagret.byggeplassId, sedelByggeplass),
      ecoId: lagret.ecoId,
    }) === kortIdNokkel(reiseNokkel)
      ? lagret.kortId
      : null;
  if (lagretKort) {
    kortId = lagretKort;
    if (!jobber.some((j) => j.kortId === lagretKort) && andre.some((r) => r.kortId === lagretKort))
      annetKort = lagretKort;
  } else if (reise.erReise) {
    kortId = velgReiseKort(
      {
        projectId: reise.projectId,
        ecoId: reise.ecoId,
        // Effektiv byggeplass, som serveren (w15c).
        byggeplassId: effektivKortByggeplass(reise.projectId, reise.byggeplassId, sedelByggeplass),
        retning: reise.retning,
        fraTid: reise.fraTid,
      },
      jobber,
    );
    if (!kortId && args.eier) {
      const egen = egetReiseKort({
        userId: args.eier.userId,
        dato: args.eier.dato,
        nokkel: reiseNokkel,
        jobbKortIder: jobber.map((j) => j.kortId),
      });
      annetKort = andre.some((r) => r.kortId === egen) ? egen : null;
    }
  } else {
    const nokkel = kortIdNokkel(reiseNokkel);
    kortId =
      arbeidsreiseKortId(reiseNokkel, jobber, args.jobbKortId) ??
      jobber.find((j) => kortIdNokkel(j) === nokkel)?.kortId ??
      null;
    if (!kortId) annetKort = kortPaaSedelFraRader(andre).find((k) => k.nokkel === nokkel)?.kortId ?? null;
  }
  const jobb = kortId ? jobber.find((j) => j.kortId === kortId) : undefined;
  if (jobb) return { type: "jobb", kortId: jobb.kortId, byggeplassId: jobb.byggeplassId, projectId: reise.projectId };
  if (annetKort) return { type: "kort", kortId: annetKort, byggeplassId: reiseNokkel.byggeplassId, projectId: reise.projectId };
  return { type: "eget", projectId: reise.projectId };
}

/**
 * Gate (123) vilkår 1 (§ 8.22: «kjøring før første sted eller etter siste sted er reise»):
 * på byggeplassperiodens første dag er Tur en vanlig reise, og på siste dag er Retur det.
 * Reisen regnes fra hjemstedet — samme hjemsted som `finnOverforinger` bruker
 * (`løsOppmote` uten byggeplassperioden). Mellomdagene, og Retur første dag / Tur siste
 * dag, beholder `byggeplass` (sperret). Ingen egen kortregel, ingen periodekall.
 */
export function oppmoteForReise(
  dato: string,
  /** null = reise uten prosjekt: ingen byggeplassperiode å regne fra. */
  projectId: string | null,
  retning: "tur" | "retur",
  perioder: readonly OppmotePeriodeInput[],
  periodeOppmote: OppmoteResultat,
): OppmoteResultat {
  if (periodeOppmote.kilde !== "byggeplass") return periodeOppmote;
  const p = perioder.find((q) => {
    if (q.type !== "byggeplass" || q.projectId !== projectId) return false;
    const fra = tilIsoDato(q.fraDato);
    const til = q.tilDato != null ? tilIsoDato(q.tilDato) : null;
    return retning === "tur" ? fra === dato : til === dato;
  });
  if (!p) return periodeOppmote;
  const hjem = løsOppmote(dato, null, perioder.filter((q) => q !== p), null);
  return hjem.kilde === "ikkeValgt" || hjem.kilde === "byggeplass" ? periodeOppmote : hjem;
}

/**
 * Kenneth 2026-12-08 (reise under terskel): «alt inne i rammen» — rammen er jobben vinduet følger
 * (kortets jobb), ikke dagens første/siste arbeid. Reisetid (før/etter arbeidet) står på dagsrammen
 * som før (O12 pkt 12: dialogen spør om kortet).
 */
function løsIRammeMotJobb(
  ramme: { dagStart: string | null; dagSlutt: string | null },
  jobbFra: string | null,
  jobbTil: string | null,
  løs: (dagStart: string | null, dagSlutt: string | null) => ReiseKortResultat,
): ReiseKortResultat {
  const r = løs(ramme.dagStart, ramme.dagSlutt);
  if (r.naar !== "iRamme" || !jobbFra || !jobbTil) return r;
  if (jobbFra === ramme.dagStart && jobbTil === ramme.dagSlutt) return r;
  return løs(jobbFra, jobbTil);
}

export function useManuellReiseWeb({
  organizationId,
  dato,
  projectId,
  byggeplassId,
  dagsrader,
  resolverLonnsartId,
  valg,
  annetKontorId = null,
  gjelderFra = null,
  tilOgMed = null,
  sisteDag = null,
  startTid = null,
  sluttTid = null,
  kategoriValg = null,
  jobbTid = null,
  annetSted = null,
  sedelFor = null,
}: {
  organizationId: string;
  /** Sedelens dato (YYYY-MM-DD) — perioden som gjaldt da. */
  dato: string;
  /** null = «Uten prosjekt» (Dagskort-modus punkt 4, Kenneth 2026-11-28) — oppmøtestedet løses uten prosjekt. */
  projectId: string | null;
  /** Byggeplassen reisen går til (kortets valg). null = ikke valgt. */
  byggeplassId: string | null;
  /** Dagens rader — dagsrammen regnes av ikke-reise-radene. */
  dagsrader: readonly { fraTid: string | null; tilTid: string | null; erReise: boolean }[];
  resolverLonnsartId: string | null;
  /** null = Tur. */
  valg: ReiseKortValg | null;
  /** O16 pkt 1: kontoret i oppmøtested-feltet. null = dagens oppmøtested. */
  annetKontorId?: string | null;
  /** O16 pkt 2: arbeiderens «Gjelder fra», «Til og med» og «Siste dag». null = forslaget. */
  gjelderFra?: string | null;
  tilOgMed?: string | null;
  sisteDag?: string | null;
  /** w15b: arbeiderens rettede start/slutt (HH:MM). null = forslaget. */
  startTid?: string | null;
  sluttTid?: string | null;
  /** O1 TILLEGG: arbeiderens valg reisetid/arbeidstid. null = regelen (terskelen) foreslår. */
  kategoriValg?: ReiseKategori | null;
  /**
   * O23 (vedtak-timer-web.md § Reisevinduet pkt 29): jobbens Fra–til i kortet (`finnJobbTid`).
   * «Fra byggeplass» med Slutt inne i jobben leses da aldri som en reise over midnatt. null = som før.
   */
  jobbTid?: { fra: string; til: string } | null;
  /** Runde 2 («Annet sted»): oppmøtestedet reisen går fra og stedet arbeideren skrev.
   *  `fraOppmotestedId` utelatt = dagens oppmøtested (forslaget); null = uten oppmøtested. */
  annetSted?: { fraOppmotestedId?: string | null; sted: string } | null;
  /**
   * Runde 23 funn 5: attestantens «+ Reise» regner fra ARBEIDERENS oppmøtested — periodene leses
   * for sedelens eier (`oppmotePeriode.hentForSedel`), ikke den innloggede. null = egne (som før).
   */
  sedelFor?: { sheetId: string; projectId: string } | null;
}) {
  const aktivert = !!organizationId;
  const q = { organizationId };
  const opt = { enabled: aktivert };
  const defaultsQ = trpc.organisasjon.hentArbeidstidDefaults.useQuery(q, opt);
  const stederQ = trpc.oppmotested.hentForFirma.useQuery(q, opt);
  const matriseQ = trpc.oppmotested.hentMatriseForFirma.useQuery(q, opt);
  const egnePerioderQ = trpc.oppmotePeriode.hentMine.useQuery(q, { enabled: aktivert && !sedelFor });
  const sedelPerioderQ = trpc.oppmotePeriode.hentForSedel.useQuery(
    { sheetId: sedelFor?.sheetId ?? "", projectId: sedelFor?.projectId ?? "" },
    { enabled: aktivert && !!sedelFor },
  );
  const perioderQ = sedelFor ? sedelPerioderQ : egnePerioderQ;
  const lonnsarterQ = trpc.timer.lonnsart.list.useQuery(q, opt);
  // O16 pkt 4: kjøretid kontor–kontor (paret er lagret med fra < til, som mobilens katalog).
  const kontorAvstandQ = trpc.oppmotested.hentKontorAvstanderForFirma.useQuery(q, {
    enabled: aktivert && valg?.type === "kontor",
  });

  // RETUR (11) vilkår 1 (lønn): resultatet er bare gyldig når ALT det bygger
  // på er lastet. Kalleren sperrer Lagre til status er «klar» — aldri stille
  // tilbakefall.
  const oppslag = [defaultsQ, stederQ, matriseQ, perioderQ, lonnsarterQ];
  const regelStatus: "klar" | "laster" | "feilet" = oppslag.some((x) => x.isError)
    ? "feilet"
    : oppslag.every((x) => x.data !== undefined)
      ? "klar"
      : "laster";

  const defaults = defaultsQ.data;
  const regel = useMemo<ReiseRegelsett | null>(() => {
    if (!defaults) return null;
    return {
      reiseTerskelEnhet: defaults.reiseTerskelEnhet as ReiseRegelsett["reiseTerskelEnhet"],
      reiseTerskelMin: defaults.reiseTerskelMin,
      reiseTerskelM: defaults.reiseTerskelM ?? null,
      reiseUnderTerskelType:
        defaults.reiseUnderTerskelType as ReiseRegelsett["reiseUnderTerskelType"],
      reiseOverTerskelType:
        defaults.reiseOverTerskelType as ReiseRegelsett["reiseOverTerskelType"],
    };
  }, [defaults]);
  const grensepunkter = useMemo(
    () => (defaults?.reiseGrenser ?? []).map((g) => ({ grenseM: g.grenseM, lonnsartId: g.lonnsartId })),
    [defaults],
  );
  const lonnsarter = lonnsarterQ.data;
  // Samme definisjon som mobilens `hentStandardLonnsartLokalt`: aktiv + erStandardvalg.
  const standardLonnsartId = useMemo(
    () => (lonnsarter ?? []).find((l) => l.aktiv && l.erStandardvalg)?.id ?? null,
    [lonnsarter],
  );
  const lonnsartNavn = useMemo(
    () => new Map((lonnsarter ?? []).map((l) => [l.id, l.navn])),
    [lonnsarter],
  );
  const steder = useMemo(() => stederQ.data ?? [], [stederQ.data]);
  const perioder = useMemo(() => perioderQ.data?.perioder ?? [], [perioderQ.data]);

  const matrise = useMemo(() => {
    const m = new Map<string, DagsforslagOverforingCelle>();
    for (const c of matriseQ.data ?? []) {
      m.set(`${c.oppmotestedId}|${c.byggeplassId}`, { kjoretidMin: c.kjoretidMin, avstandM: c.avstandM ?? null });
    }
    return m;
  }, [matriseQ.data]);
  // Manuell dag har ingen GPS-start → gpsStartKontorId null.
  const periodeOppmote: OppmoteResultat = useMemo(
    () => løsOppmote(dato, projectId, perioder, null),
    [dato, projectId, perioder],
  );

  const aktivtValg: ReiseKortValg = valg ?? { type: "tur" };
  const ramme = useMemo(() => finnDagsramme(dagsrader), [dagsrader]);
  const jobbFra = jobbTid?.fra ?? null;
  const jobbTil = jobbTid?.til ?? null;

  // «Fra et annet kontor fra i dag» — `hentForFirma` gir bare aktive kontorer.
  const kontorOppsett = useMemo(
    () => kontorOverforingOppsett(dato, projectId, perioder, steder.map((o) => o.id)),
    [dato, projectId, perioder, steder],
  );
  const apenOverforing = useMemo(() => perioder.find(erApenOverforing) ?? null, [perioder]);
  // O16 pkt 1: perioden som gir dagens oppmøtested når den er midlertidig (egen eller firmaadmins).
  const gjeldende = useMemo(() => gjeldendeMidlertidig(dato, perioder), [dato, perioder]);
  const valgtKontor = annetKontorId && kontorOppsett?.andre.includes(annetKontorId) ? annetKontorId : null;
  // Reisen regnes fra det valgte kontoret, som om perioden alt var satt.
  const kontorRetning =
    aktivtValg.type === "kontor" && kontorOppsett && valgtKontor ? kontorOverforingRetning(kontorOppsett, valgtKontor) : null;
  const retning = aktivtValg.type === "retur" || kontorRetning === "retur" ? "retur" : "tur";
  const oppmote: OppmoteResultat = useMemo(
    () =>
      valgtKontor
        ? { kilde: "midlertidig", oppmotestedId: valgtKontor }
        : oppmoteForReise(dato, projectId, retning, perioder, periodeOppmote),
    [valgtKontor, dato, projectId, retning, perioder, periodeOppmote],
  );

  // O12 pkt 10: forslaget er firmaets kjøretid uten avrunding (som mobil).
  // O12 pkt 14: mangler kjøretiden, skriver arbeideren tiden selv (`tillatUtenKjoretid`).
  const kontorCelle = useMemo(() => {
    if (!kontorOppsett || !valgtKontor) return null;
    const [a, b] = [kontorOppsett.fraKontorId, valgtKontor].sort();
    const rad = (kontorAvstandQ.data ?? []).find((r) => r.fraOppmotestedId === a && r.tilOppmotestedId === b);
    return rad ? { kjoretidMin: rad.kjoretidMin ?? null, avstandM: rad.avstandM ?? null } : null;
  }, [kontorOppsett, valgtKontor, kontorAvstandQ.data]);

  const periodeKontorId =
    periodeOppmote.kilde === "fast" || periodeOppmote.kilde === "midlertidig" || periodeOppmote.kilde === "gps"
      ? periodeOppmote.oppmotestedId
      : null;
  const annetFra = annetSted?.fraOppmotestedId !== undefined ? annetSted.fraOppmotestedId : periodeKontorId;
  const annetStedNavn = annetSted?.sted ?? "";
  const annetHjem = aktivtValg.type === "annetSted" && !!aktivtValg.hjem;
  const resultat: ReiseKortResultat = useMemo(
    () =>
      aktivtValg.type === "annetSted"
        ? (annetHjem ? løsAnnetStedHjemreise : løsAnnetStedKort)({
            fraOppmotestedId: annetFra,
            sted: annetStedNavn,
            regel,
            grensepunkter,
            resolverLonnsartId,
            standardLonnsartId,
            startTid,
            sluttTid,
            kategoriValg,
            // O19: Slutt før Start slutter dagen etter, som «Til annet oppmøtested».
            tillatDeling: { omvendt: "fram" },
          })
        : aktivtValg.type === "kontor" && kontorOppsett && valgtKontor
        ? // O16 pkt 4 / R6: «Til annet oppmøtested» — samme rad som mobilens kontoroverføring.
          løsOverforingKort({
            overforing: {
              retning: kontorRetning === "retur" ? "retur" : "ut",
              fra: { type: "kontor", oppmotestedId: kontorOppsett.fraKontorId },
              til: { type: "kontor", oppmotestedId: valgtKontor },
              periodeId: null,
            },
            oppmotestedId: kontorOppsett.fraKontorId,
            kjoretidMin: kontorCelle?.kjoretidMin ?? null,
            avstandM: kontorCelle?.avstandM ?? null,
            dagStart: ramme.dagStart,
            dagSlutt: ramme.dagSlutt,
            regel,
            grensepunkter,
            resolverLonnsartId,
            standardLonnsartId,
            startTid,
            sluttTid,
            kategoriValg,
            tillatUtenKjoretid: true,
            // O19 pkt 23: «Til annet oppmøtested» med Slutt før Start slutter dagen etter.
            tillatDeling: { omvendt: "fram" },
          })
        : løsIRammeMotJobb(ramme, jobbFra, jobbTil, (dagStart, dagSlutt) => løsReiseKort({
        dagStart,
        dagSlutt,
        regel,
        grensepunkter,
        resolverLonnsartId,
        standardLonnsartId,
        startTid,
        sluttTid,
        kategoriValg,
        retning,
        oppmote,
        byggeplassId,
        kjoretidFor: (o, b) => matrise.get(`${o}|${b}`)?.kjoretidMin ?? null,
        avstandFor: (o, b) => matrise.get(`${o}|${b}`)?.avstandM ?? null,
        tillatUtenKjoretid: true,
        // O19 pkt 23–24: «Til byggeplass» med Start etter Slutt startet kvelden før; «Fra
        // byggeplass» med Slutt før Start slutter dagen etter.
        // O23 pkt 29: Slutt inne i egen jobb er aldri dagen etter.
        tillatDeling: retning === "tur" ? { omvendt: "bak" } : { omvendt: "fram", jobb: jobbFra && jobbTil ? { fra: jobbFra, til: jobbTil } : null },
      })),
    [aktivtValg.type, annetHjem, annetFra, annetStedNavn, kontorOppsett, valgtKontor, kontorRetning, kontorCelle, retning, ramme, regel, grensepunkter, resolverLonnsartId, standardLonnsartId, oppmote, byggeplassId, matrise, startTid, sluttTid, kategoriValg, jobbFra, jobbTil],
  );

  // Oppmøtestedet vises som tekst bare når firmaet har flere (§ 7 C).
  const oppmotestedNavn =
    steder.length > 1 && (oppmote.kilde === "fast" || oppmote.kilde === "midlertidig" || oppmote.kilde === "gps")
      ? (steder.find((o) => o.id === oppmote.oppmotestedId)?.navn ?? null)
      : null;

  // O16 pkt 2: hva kontorvalget gjør med oppmøtestedet (den blå boksen) og kallet «Lagre» gjør.
  const dagensKontorId = periodeKontorId;
  const bytte: OppmoteBytte = useMemo(
    () =>
      planleggOppmoteBytte({
        // «Annet sted» bytter aldri oppmøtested (valgtKontorId null → «ingen»); regnes som tur.
        valg: aktivtValg.type === "annetSted" ? "tur" : aktivtValg.type,
        // O19 (pkt 23 kl. 12-regelen): en reise som startet kvelden før, regnes fra startdagen.
        dato: resultat.deles === "bak" ? leggTilDager(dato, -1) : dato,
        startTid: resultat.fraTid,
        perioder: perioder.map((p) => ({ ...p, id: p.id ?? "" })),
        dagensKontorId,
        fastKontorId: kontorOppsett?.fastKontorId ?? null,
        valgtKontorId: aktivtValg.type === "annetSted" ? null : valgtKontor,
        gjelderFra,
        tilOgMed,
        sisteDag,
      }),
    [aktivtValg.type, dato, resultat.deles, resultat.fraTid, perioder, dagensKontorId, kontorOppsett, valgtKontor, gjelderFra, tilOgMed, sisteDag],
  );
  const kontorKall: KontorOverforingKall | null =
    (bytte.type === "start" && !bytte.ugyldig) || bytte.type === "slutt" ? bytte.kall : null;
  // Sperrer «Lagre»: firmaadmins periode (R8), overlapp (R3), ugyldig dato.
  const kontorKonflikt =
    bytte.type === "admin" || (bytte.type === "start" && (bytte.konflikt != null || bytte.ugyldig != null));

  return {
    kontorOppsett,
    kontorKall,
    kontorKonflikt,
    bytte,
    gjeldende,
    dagensKontorId,
    valgtKontor,
    kontorRetning,
    apenOverforing,
    kontorNavn: (id: string) => steder.find((o) => o.id === id)?.navn ?? "",
    /** Runde 2 («Annet sted»): firmaets aktive oppmøtesteder — nedtrekket «Fra». */
    oppmotesteder: steder,
    /** Runde 2 («Annet sted»): oppmøtestedet reisen regnes fra (forslaget er dagens). */
    annetFra,
    /**
     * O17 pkt 22: «Avslutt» med «Siste dag» — kallet og «… fjernes» fra samme plan (`planleggAvslutt`,
     * V2: `periodeId`). Samme periodeliste som `bytte`.
     */
    avsluttPlan: (sisteDag: string, periodeId: string) =>
      planleggAvslutt(
        perioder.map((p) => ({ ...p, id: p.id ?? "" })),
        sisteDag,
        periodeId,
      ),
    regelStatus,
    oppmote,
    oppmotestedNavn,
    aktivtValg,
    resultat,
    /** O12 pkt 9: firmaets regelsett (terskel og enhet) — varselet og km-avhukingen. */
    regel,
    lonnsartNavn: (id: string | null) => (id ? (lonnsartNavn.get(id) ?? null) : null),
  };
}

/**
 * O12 pkt 18 (vedtak-timer-web.md § Reisevinduet): ny kjøretid for en lagret reise når jobbkortet
 * flyttes. Kontoret er reisens lagrede oppmøtested (reisetid), ellers det perioden gir på sedel-
 * datoen for det nye prosjektet (samme `løsOppmote` som vinduet). null = ingen kjøretid (ingen
 * byggeplass, ingen celle eller uoppnåelig) — reisen flyttes da med de gamle tidene.
 */
export function useReiseKjoretidOppslag({
  organizationId,
  dato,
  enabled,
}: {
  organizationId: string;
  dato: string;
  enabled: boolean;
}) {
  const opt = { enabled: enabled && !!organizationId };
  const matriseQ = trpc.oppmotested.hentMatriseForFirma.useQuery({ organizationId }, opt);
  const perioderQ = trpc.oppmotePeriode.hentMine.useQuery({ organizationId }, opt);
  return useMemo(() => {
    const matrise = new Map((matriseQ.data ?? []).map((c) => [`${c.oppmotestedId}|${c.byggeplassId}`, c.kjoretidMin]));
    const perioder = perioderQ.data?.perioder ?? [];
    return (r: { projectId: string; byggeplassId: string | null; oppmotestedId: string | null }): number | null => {
      if (!r.byggeplassId) return null;
      const oppmote = løsOppmote(dato, r.projectId, perioder, null);
      const kontor =
        r.oppmotestedId ??
        (oppmote.kilde === "fast" || oppmote.kilde === "midlertidig" || oppmote.kilde === "gps" ? oppmote.oppmotestedId : null);
      if (!kontor) return null;
      const min = matrise.get(`${kontor}|${r.byggeplassId}`);
      return min == null || min < 0 ? null : min;
    };
  }, [matriseQ.data, perioderQ.data, dato]);
}

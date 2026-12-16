/**
 * Printmotor fase 2 — delt radbygger for timer-detaljeksport.
 *
 * ÉN sannhet for radsettet + kronologisk rekkefølge i BÅDE Excel og PDF.
 * Ordren (2026-08-26): tre detaljark (Timerader/Tillegg/Utlegg) slås sammen til
 * ETT kronologisk ark med en Type-kolonne; maskin beholder nøstingen under sin
 * timerad. Radvalget (hvilke radtyper som skal med) legger seg OPPÅ det
 * eksisterende `skalEksporteres`-filteret (som allerede er kjørt server-side i
 * detaljEksport) — det kan bare TREKKE FRA, aldri huke på en type oppsettet slo av.
 *
 * Renderes to steder: Excel-arket (apps/web, alle kolonner) og PDF-en
 * (packages/pdf, dropper tomme kolonner). Begge kaller DENNE for radsettet, så
 * de aldri kan drive fra hverandre. packages/pdf importerer bevisst IKKE
 * @sitedoc/shared — den mottar ferdig-bygde `DetaljRad[]` som data (api mapper).
 */

export type DetaljRadType = "timer" | "maskin" | "tillegg" | "utlegg";

/**
 * Prosjektets tre numre som valgfrie kolonner (RETUR 2 fix/prosjektnr-uten-sd, Kenneth 2026-12-10: «kan vi gjøre det valgfritt å vise prosjektnummer, eksternt/internt sd-», «som en instilling pr bruker»):
 * firmaets interne (`internalProjectNumber`), byggherrens eksterne (`externalProjectNumber`) og
 * SiteDoc-nummeret (`projectNumber`). Valgfrie i kilden, så en eldre API-respons gir null.
 */
export type ProsjektNumre = {
  internProsjektnr?: string | null;
  eksternProsjektnr?: string | null;
  sitedocNr?: string | null;
};

/** Numrene som DetaljRad bærer dem (alltid satt, null når de mangler). */
function numre(p: ProsjektNumre): Required<ProsjektNumre> {
  return {
    internProsjektnr: p.internProsjektnr?.trim() || null,
    eksternProsjektnr: p.eksternProsjektnr?.trim() || null,
    sitedocNr: p.sitedocNr?.trim() || null,
  };
}

/**
 * Statusen raden viser (kolonnen «Status» og merket på skjermen). Attestert og returnert er
 * radens egen status. En rad som venter, viser sedelens status, «Sendt» eller «Utkast», så
 * rapporten med «Ta med uattesterte» skiller attesterte fra uattesterte (ordre 11.12).
 * Uten sedelstatus (eldre API-respons): radstatusen som før.
 */
export function visningsStatus(radstatus: string, seddelstatus?: string | null): string {
  if (radstatus === "pending" && seddelstatus && seddelstatus !== "accepted") return seddelstatus;
  return radstatus;
}

/** Attestert rad («attestert») eller attestert sedel («accepted», utlegg). */
export function erAttestertStatus(status: string): boolean {
  return status === "attestert" || status === "accepted";
}

/**
 * Ordre 11.12: med «Ta med uattesterte» og mottaker intern står kolonnen «Status» i Detaljer,
 * også når malens kolonnevalg ikke har den. Uten kolonnevalg har standardsettet den allerede;
 * ekstern mottaker får den aldri (INTERNE_TIMER_KOLONNER).
 */
export function kolonnerMedStatus<K extends string>(
  kolonner: readonly K[],
  mottaker: "intern" | "ekstern",
  taMedUattesterte: boolean,
): K[] {
  if (mottaker !== "intern" || !taMedUattesterte || kolonner.length === 0) return [...kolonner];
  return kolonner.includes("status" as K) ? [...kolonner] : [...kolonner, "status" as K];
}

/**
 * Vedtak 2026-12-11 (Kenneth «Ja til begge»): maskintimer vises alltid for intern mottaker, også
 * når utvalget ikke har maskin (0,00) og malens kolonnevalg ikke har kolonnen. Legges rett etter
 * «timer», ellers sist. Ekstern (kunden) uendret.
 */
export function medMaskintimerIntern<K extends string>(kolonner: readonly K[], mottaker: "intern" | "ekstern"): K[] {
  if (mottaker !== "intern" || kolonner.includes("maskintimer" as K)) return [...kolonner];
  const ut = [...kolonner];
  const i = ut.indexOf("timer" as K);
  ut.splice(i >= 0 ? i + 1 : ut.length, 0, "maskintimer" as K);
  return ut;
}

/** Maskin-rad slik detaljEksport bærer den (nøstet eller løs). */
export type KildeMaskin = {
  id: string;
  navn: string;
  timer: number;
  mengde: number | null;
  enhet: string | null;
  radstatus: string;
  /** Sedelens status (`DailySheet.status`). Valgfri, så en eldre API-respons gir undefined. */
  seddelstatus?: string | null;
  /** `Equipment.utleieEnhet` (`"time"` | `"doegn"` | null). Avgjør om en NØSTET
   *  maskin foldes inn på operatørens timerad (`"time"`) eller står på egen linje
   *  (`"doegn"`). null = ukjent enhet → ALDRI gjettet, står på egen linje. */
  utleieEnhet: string | null;
  /** B8 (tillegg-utlegg-prosjektkort-spec § 6): effektiv byggeplass (rad ?? sedel)
   *  og underprosjekt (ECO «proAdmId · kortNavn»), resolvert navn. Valgfrie så en
   *  eldre API-respons gir null, ikke undefined. */
  byggeplass?: string | null;
  underprosjekt?: string | null;
};

/** Løs maskin (uten gyldig timerad, eller på ikke-eksporterbar timerad) — bærer
 *  egen identitet (dato/ansatt/prosjekt), i motsetning til den nøstede. */
export type KildeLosMaskin = KildeMaskin & ProsjektNumre & {
  /** B127 (Fakturagrunnlag «Poster»): jobben raden er ført på (prosjektkortet) og ansattens id.
   *  Valgfrie, så en eldre API-respons gir undefined; uten kortId blir raden sin egen post. */
  kortId?: string | null;
  ansattId?: string;
  dato: string;
  ansatt: string;
  ansattnr: string | null;
  prosjekt: string;
};

/** Kilde = returstrukturen fra timer.rapport.detaljEksport. */
export type DetaljEksportKilde = {
  timerader: Array<ProsjektNumre & {
    id: string;
    /** B127 (Fakturagrunnlag «Poster»): jobben raden er ført på (prosjektkortet) og ansattens id.
     *  Valgfrie, så en eldre API-respons gir undefined; uten kortId blir raden sin egen post. */
    kortId?: string | null;
    ansattId?: string;
    /** O12 pkt 16: reise ført som arbeidstid (under terskel) — `"ut"`/`"retur"`, ellers null. Valgfri:
     *  eldre API-respons gir undefined. «Hver registrering for seg» slår den sammen med arbeidstiden når
     *  «Reise» er slått av (runde 65, Kenneth 2026-12-13). */
    arbeidReiseRetning?: string | null;
    /** Reisevisning i eksporten (Kenneth 2026-12-16): er reisen over firmaets terskel? Regnet av api fra
     *  regel-snapshotet (`reiseOverTerskel`). `null`/utelatt = ukjent → raden står som registrert. */
    reiseOverTerskel?: boolean | null;
    /** Reise-lønnsarten en arbeidstid-reise ville fått som reisetid (samme oppslag som registreringen).
     *  Brukes av «Eget tillegg». `null`/utelatt → raden står som registrert. */
    reiseLonnsart?: { navn: string; type: string | null; satsEnhet: string | null } | null;
    dato: string;
    ansatt: string;
    ansattnr: string | null;
    prosjekt: string;
    lonnsart: string;
    /** LAG 2 D2: lønnsartens type (`Lonnsart.type`) + sats-enhet (`satsEnhet`).
     *  Regnskap trenger dem for km-/diett-arter (K4-forberedelse). null = ikke satt. */
    lonnsartType: string | null;
    satsEnhet: string | null;
    aktivitet: string;
    timer: number;
    fraTid: string | null; // "HH:MM" — per-rad klokkeslett (SheetTimer.fraTid)
    tilTid: string | null; // "HH:MM"
    beskrivelse: string | null;
    radstatus: string;
    /** Sedelens status (`DailySheet.status`). Valgfri, så en eldre API-respons gir undefined. */
    seddelstatus?: string | null;
    // LAG 2 D2 — reise-sporet som følger raden til eksport (K5 mottak med sporbarhet).
    // api resolver fraSted/tilSted fra reiseOppmotestedId + byggeplassId mot retningen,
    // så shared slipper navneoppslag. Gamle rader: erReise satt, resten null (ærlig).
    erReise: boolean;
    reiseRetning: "ut" | "retur" | null;
    fraSted: string | null; // oppmøtested (ut) / byggeplass (retur) — resolvert navn
    tilSted: string | null; // byggeplass (ut) / oppmøtested (retur)
    reiseAvstandM: number | null; // meter — avstandKm avledes ved rendering
    reiseKjoretidMin: number | null;
    reiseKilde: "matrise" | "manuell" | "overforing" | null;
    tidKilde: "stempel" | "utledet" | "manuell" | null;
    normStatus: "server" | "cachet" | "ukjent" | null; // sedelens norm-status (DailySheet)
    byggeplass?: string | null;
    underprosjekt?: string | null;
    maskiner: KildeMaskin[];
  }>;
  maskinUtenTimerad: KildeLosMaskin[];
  maskinIkkeEksporterbar: KildeLosMaskin[];
  tillegg: Array<ProsjektNumre & {
    id: string;
    /** B127 (Fakturagrunnlag «Poster»): jobben raden er ført på (prosjektkortet) og ansattens id.
     *  Valgfrie, så en eldre API-respons gir undefined; uten kortId blir raden sin egen post. */
    kortId?: string | null;
    ansattId?: string;
    dato: string;
    ansatt: string;
    ansattnr: string | null;
    prosjekt: string;
    tillegg: string;
    antall: number;
    kommentar: string | null;
    radstatus: string;
    /** Sedelens status (`DailySheet.status`). Valgfri, så en eldre API-respons gir undefined. */
    seddelstatus?: string | null;
    byggeplass?: string | null;
    underprosjekt?: string | null;
  }>;
  utlegg: Array<ProsjektNumre & {
    id: string;
    /** B127 (Fakturagrunnlag «Poster»): jobben raden er ført på (prosjektkortet) og ansattens id.
     *  Valgfrie, så en eldre API-respons gir undefined; uten kortId blir raden sin egen post. */
    kortId?: string | null;
    ansattId?: string;
    dato: string;
    ansatt: string;
    ansattnr: string | null;
    prosjekt: string;
    kategori: string;
    belop: number | null;
    kommentar: string | null;
    seddelstatus: string;
    byggeplass?: string | null;
    underprosjekt?: string | null;
  }>;
};

/**
 * Hvordan en maskin-rad skal merkes/vises:
 *  - "noster"          → nøstet under sin (viste) timerad, innrykket
 *  - "utenTimerad"     → maskin brukt uten registrert arbeid (anomali-signal)
 *  - "ikkeEksporterbar"→ maskin på en timerad ekskludert av skalEksporteres
 *  - null              → normal maskin-rad (timeraden er skjult av RADVALG, ikke en anomali)
 */
export type MaskinMerke = "noster" | "utenTimerad" | "ikkeEksporterbar" | null;

/**
 * Én flat rad i det sammenslåtte «Detaljer»-arket. Bærer ALLE felt for alle
 * typer — hver renderer projiserer de kolonnene den vil ha. Type-kolonnen sier
 * hva raden er, så tomme type-fremmede felt er uproblematiske.
 */
export type DetaljRad = {
  type: DetaljRadType;
  /** «Linjer» (C, ordre 2026-12-12): jobben (prosjektkortet) linjen hører til; maskinen arver timeradens.
   *  Valgfri, så en eldre API-respons og håndlagde rader gir undefined; uten kortId er linjen sin egen jobb. */
  kortId?: string | null;
  /** Ansattens id når kilden har den (skiller to ansatte med samme navn). */
  ansattId?: string;
  /** Reise ført som arbeidstid (under terskel): retningen, ellers null/undefined. Kun timerader. */
  arbeidReiseRetning?: string | null;
  /** 0 = normal rad · 1 = maskin nøstet under sin timerad (renderes innrykket). */
  nivaa: 0 | 1;
  dato: string;
  ansatt: string;
  ansattnr: string | null;
  prosjekt: string;
  /** RETUR 2: prosjektets tre numre (valgfrie kolonner). null når de mangler. */
  internProsjektnr: string | null;
  eksternProsjektnr: string | null;
  sitedocNr: string | null;
  /** B8: effektiv byggeplass-navn (rad ?? sedel) · underprosjekt-navn. Alle radtyper. */
  byggeplass: string | null;
  underprosjekt: string | null;
  /** Lønnsart · maskinnavn · tilleggsnavn · utleggskategori. */
  betegnelse: string;
  aktivitet: string | null; // kun timer
  fraTid: string | null; // "HH:MM" — kun timer (per-rad klokkeslett)
  tilTid: string | null; // "HH:MM" — kun timer
  timer: number | null; // kun timer (arbeidstimer — kontrollsum mot Sammendrag)
  maskintimer: number | null; // kun maskin (egen størrelse)
  antall: number | null; // kun tillegg
  belop: number | null; // kun utlegg
  mengde: number | null; // maskin
  enhet: string | null; // maskin
  /** Beskrivelse (timer) · kommentar (tillegg/utlegg). */
  beskrivelse: string | null;
  // LAG 2 D2 — lønnsart-/reise-/norm-spor. Kun `type: "timer"`-rader bærer dem;
  // andre radtyper står null (type-fremmede felt, som resten av radmodellen).
  lonnsartType: string | null;
  satsEnhet: string | null;
  /** true = reise-rad · false = arbeid · null = ikke en timerad. */
  erReise: boolean | null;
  reiseRetning: "ut" | "retur" | null;
  fraSted: string | null;
  tilSted: string | null;
  reiseAvstandM: number | null; // meter
  reiseKjoretidMin: number | null;
  reiseKilde: "matrise" | "manuell" | "overforing" | null;
  tidKilde: "stempel" | "utledet" | "manuell" | null;
  normStatus: "server" | "cachet" | "ukjent" | null;
  /** Radstatus (timer/maskin/tillegg) · seddelstatus (utlegg). */
  status: string;
  /** Koblingsnøkkel (sheetTimer.id/sheetMachine.id o.l.) — Excel-only, aldri PDF. */
  id: string;
  maskinMerke: MaskinMerke;
  /** Navn på time-maskin(er) foldet inn PÅ en timerad (maskin.md § faktureringsenheten).
   *  Kun satt på `type: "timer"`-rader der en `utleieEnhet="time"`-maskin er slått
   *  sammen med operatørens timer; renderes som suffiks i Betegnelse-cellen så
   *  maskinidentiteten ikke går tapt i lønns-/fakturagrunnlaget. Ellers null. */
  maskinnavn: string | null;
};

/** Er alle fire radtyper alltid gyldige valg (rekkefølge = visningsrekkefølge). */
export const ALLE_RADTYPER: readonly DetaljRadType[] = [
  "timer",
  "maskin",
  "tillegg",
  "utlegg",
] as const;

type Blokk = { dato: string; rader: DetaljRad[] };

/**
 * Bygg det kronologiske, sammenslåtte radsettet fra detaljEksport-kilden,
 * filtrert på de valgte radtypene.
 *
 * Rekkefølge: kronologisk (dato asc). En timerad + dens nøstede maskiner er én
 * blokk som holdes samlet; tillegg/utlegg/løse maskiner er egne blokker. Stabil
 * sortering på dato bevarer kildens rekkefølge innen samme dato.
 *
 * Maskin-håndtering:
 *  - «timer» valgt → timerad vises, nøstet maskin under den (nivaa 1, «noster»).
 *  - «timer» IKKE valgt, «maskin» valgt → den nøstede maskinen blir en egen
 *    normal rad (nivaa 0, merke null) — timeraden er skjult av VALGET, ikke en anomali.
 *  - løse maskiner (uten timerad / ikke-eksporterbar) vises kun når «maskin» er valgt.
 */
export function byggDetaljRader(
  kilde: DetaljEksportKilde,
  valgteRadTyper: readonly DetaljRadType[],
  /** `false` = time-maskinen står på egen nøstet linje (oppsett «Linjer»: én linje pr. registrering, som
   *  Poster). Utelatt = Detaljer-regelen (foldes inn på timeraden). */
  opts: { foldTimeMaskin?: boolean } = {},
): DetaljRad[] {
  const vil = (t: DetaljRadType): boolean => valgteRadTyper.includes(t);
  const fold = opts.foldTimeMaskin !== false;
  const blokker: Blokk[] = [];

  const maskinRad = (
    m: KildeMaskin,
    id: { dato: string; ansatt: string; ansattnr: string | null; prosjekt: string; kortId?: string | null; ansattId?: string } & ProsjektNumre,
    nivaa: 0 | 1,
    merke: MaskinMerke,
  ): DetaljRad => ({
    type: "maskin",
    kortId: id.kortId ?? null,
    ...(id.ansattId !== undefined ? { ansattId: id.ansattId } : {}),
    nivaa,
    dato: id.dato,
    ansatt: id.ansatt,
    ansattnr: id.ansattnr,
    prosjekt: id.prosjekt,
    ...numre(id),
    byggeplass: m.byggeplass ?? null,
    underprosjekt: m.underprosjekt ?? null,
    betegnelse: m.navn,
    aktivitet: null,
    fraTid: null,
    tilTid: null,
    timer: null,
    maskintimer: m.timer,
    antall: null,
    belop: null,
    mengde: m.mengde,
    enhet: m.enhet,
    beskrivelse: null,
    lonnsartType: null,
    satsEnhet: null,
    erReise: null,
    reiseRetning: null,
    fraSted: null,
    tilSted: null,
    reiseAvstandM: null,
    reiseKjoretidMin: null,
    reiseKilde: null,
    tidKilde: null,
    normStatus: null,
    status: visningsStatus(m.radstatus, m.seddelstatus),
    id: m.id,
    maskinMerke: merke,
    maskinnavn: null,
  });

  // Timerader (+ nøstede maskiner). Behandles selv når «timer» er avvalgt, fordi
  // de nøstede maskinene kan trenges når «maskin» er valgt.
  for (const r of kilde.timerader) {
    const ident = { dato: r.dato, ansatt: r.ansatt, ansattnr: r.ansattnr, prosjekt: r.prosjekt, kortId: r.kortId, ansattId: r.ansattId, ...numre(r) };
    const rader: DetaljRad[] = [];
    if (vil("timer")) {
      // Faktureringsenheten avgjør maskinlinjas skjebne (maskin.md § STYRENDE):
      // en maskin solgt pr. TIME kjøres av et menneske og ER operatørens timer
      // sett fra maskinsiden — den foldes inn PÅ timeraden (maskintimer-kolonnen +
      // maskinnavn-suffiks) i stedet for en egen nær-tom linje. Døgn-maskiner (og
      // maskiner uten kjent enhet — ALDRI gjettet) beholder egen nøstet linje.
      // Foldingen skjer bare når maskin-radtypen faktisk vises (vil("maskin")).
      const foldMaskiner = vil("maskin") && fold
        ? r.maskiner.filter((m) => m.utleieEnhet === "time")
        : [];
      const nostMaskiner = vil("maskin")
        ? r.maskiner.filter((m) => !fold || m.utleieEnhet !== "time")
        : [];
      const foldMaskintimer =
        foldMaskiner.length > 0
          ? foldMaskiner.reduce((s, m) => s + m.timer, 0)
          : null;
      // Mengde/enhet foldes kun når det er ÉN maskin (flere = tvetydig sum → tom).
      const enFold = foldMaskiner.length === 1 ? foldMaskiner[0]! : null;
      rader.push({
        type: "timer",
        kortId: r.kortId ?? null,
        arbeidReiseRetning: r.arbeidReiseRetning ?? null,
        ...(r.ansattId !== undefined ? { ansattId: r.ansattId } : {}),
        nivaa: 0,
        dato: r.dato,
        ansatt: r.ansatt,
        ansattnr: r.ansattnr,
        prosjekt: r.prosjekt,
        ...numre(r),
        byggeplass: r.byggeplass ?? null,
        underprosjekt: r.underprosjekt ?? null,
        betegnelse: r.lonnsart,
        aktivitet: r.aktivitet,
        fraTid: r.fraTid,
        tilTid: r.tilTid,
        timer: r.timer,
        maskintimer: foldMaskintimer,
        antall: null,
        belop: null,
        mengde: enFold?.mengde ?? null,
        enhet: enFold?.enhet ?? null,
        beskrivelse: r.beskrivelse,
        lonnsartType: r.lonnsartType,
        satsEnhet: r.satsEnhet,
        erReise: r.erReise,
        reiseRetning: r.reiseRetning,
        fraSted: r.fraSted,
        tilSted: r.tilSted,
        reiseAvstandM: r.reiseAvstandM,
        reiseKjoretidMin: r.reiseKjoretidMin,
        reiseKilde: r.reiseKilde,
        tidKilde: r.tidKilde,
        normStatus: r.normStatus,
        status: visningsStatus(r.radstatus, r.seddelstatus),
        id: r.id,
        maskinMerke: null,
        maskinnavn:
          foldMaskiner.length > 0
            ? foldMaskiner.map((m) => m.navn).join(", ")
            : null,
      });
      for (const m of nostMaskiner) rader.push(maskinRad(m, ident, 1, "noster"));
    } else if (vil("maskin")) {
      // Timeraden er skjult av valget → maskinen er en normal, egen rad.
      for (const m of r.maskiner) rader.push(maskinRad(m, ident, 0, null));
    }
    if (rader.length > 0) blokker.push({ dato: r.dato, rader });
  }

  if (vil("maskin")) {
    for (const m of kilde.maskinUtenTimerad) {
      blokker.push({ dato: m.dato, rader: [maskinRad(m, m, 0, "utenTimerad")] });
    }
    for (const m of kilde.maskinIkkeEksporterbar) {
      blokker.push({ dato: m.dato, rader: [maskinRad(m, m, 0, "ikkeEksporterbar")] });
    }
  }

  if (vil("tillegg")) {
    for (const r of kilde.tillegg) {
      blokker.push({
        dato: r.dato,
        rader: [
          {
            type: "tillegg",
            kortId: r.kortId ?? null,
            ...(r.ansattId !== undefined ? { ansattId: r.ansattId } : {}),
            nivaa: 0,
            dato: r.dato,
            ansatt: r.ansatt,
            ansattnr: r.ansattnr,
            prosjekt: r.prosjekt,
            ...numre(r),
            byggeplass: r.byggeplass ?? null,
            underprosjekt: r.underprosjekt ?? null,
            betegnelse: r.tillegg,
            aktivitet: null,
            fraTid: null,
            tilTid: null,
            timer: null,
            maskintimer: null,
            antall: r.antall,
            belop: null,
            mengde: null,
            enhet: null,
            beskrivelse: r.kommentar,
            lonnsartType: null,
            satsEnhet: null,
            erReise: null,
            reiseRetning: null,
            fraSted: null,
            tilSted: null,
            reiseAvstandM: null,
            reiseKjoretidMin: null,
            reiseKilde: null,
            tidKilde: null,
            normStatus: null,
            status: visningsStatus(r.radstatus, r.seddelstatus),
            id: r.id,
            maskinMerke: null,
            maskinnavn: null,
          },
        ],
      });
    }
  }

  if (vil("utlegg")) {
    for (const r of kilde.utlegg) {
      blokker.push({
        dato: r.dato,
        rader: [
          {
            type: "utlegg",
            kortId: r.kortId ?? null,
            ...(r.ansattId !== undefined ? { ansattId: r.ansattId } : {}),
            nivaa: 0,
            dato: r.dato,
            ansatt: r.ansatt,
            ansattnr: r.ansattnr,
            prosjekt: r.prosjekt,
            ...numre(r),
            byggeplass: r.byggeplass ?? null,
            underprosjekt: r.underprosjekt ?? null,
            betegnelse: r.kategori,
            aktivitet: null,
            fraTid: null,
            tilTid: null,
            timer: null,
            maskintimer: null,
            antall: null,
            belop: r.belop,
            mengde: null,
            enhet: null,
            beskrivelse: r.kommentar,
            lonnsartType: null,
            satsEnhet: null,
            erReise: null,
            reiseRetning: null,
            fraSted: null,
            tilSted: null,
            reiseAvstandM: null,
            reiseKjoretidMin: null,
            reiseKilde: null,
            tidKilde: null,
            normStatus: null,
            status: r.seddelstatus,
            id: r.id,
            maskinMerke: null,
            maskinnavn: null,
          },
        ],
      });
    }
  }

  // Stabil kronologisk sortering på dato — bevarer kildens rekkefølge innen dato,
  // og holder timerad + dens nøstede maskiner samlet (én blokk = én sorteringsnøkkel).
  const indeksert = blokker.map((b, i) => ({ b, i }));
  indeksert.sort((x, y) => x.b.dato.localeCompare(y.b.dato) || x.i - y.i);
  return indeksert.flatMap((e) => e.b.rader);
}

/** Hvilke av de fire numeriske/type-spesifikke kolonnene har innhold i radsettet.
 *  PDF bruker dette til å droppe helt tomme kolonner (A4-lesbarhet); Excel viser alt. */
export type KolonneTilstedevaerelse = {
  byggeplass: boolean;
  underprosjekt: boolean;
  aktivitet: boolean;
  fraTid: boolean;
  tilTid: boolean;
  timer: boolean;
  maskintimer: boolean;
  antall: boolean;
  belop: boolean;
  mengde: boolean;
  enhet: boolean;
  beskrivelse: boolean;
  // LAG 2 D2 — reise-/lønnsart-spor. Hele reise-klyngen vises når det finnes ≥1
  // reise-rad; lønnsartType/satsEnhet når det finnes en ikke-ordinær type / en sats-
  // enhet (km/diett). Slik forblir en vanlig timeliste (ingen reise, kun ordinært)
  // byte-identisk med før — nye kolonner dukker bare opp når de bærer noe.
  reise: boolean;
  retning: boolean;
  fraSted: boolean;
  tilSted: boolean;
  avstandKm: boolean;
  kjoretidMin: boolean;
  reiseKilde: boolean;
  tidKilde: boolean;
  normStatus: boolean;
  lonnsartType: boolean;
  satsEnhet: boolean;
};

export function kolonnerMedInnhold(rader: DetaljRad[]): KolonneTilstedevaerelse {
  const harReise = rader.some((r) => r.erReise === true);
  return {
    byggeplass: rader.some((r) => r.byggeplass !== null && r.byggeplass !== ""),
    underprosjekt: rader.some((r) => r.underprosjekt !== null && r.underprosjekt !== ""),
    aktivitet: rader.some((r) => r.aktivitet !== null && r.aktivitet !== ""),
    fraTid: rader.some((r) => r.fraTid !== null && r.fraTid !== ""),
    tilTid: rader.some((r) => r.tilTid !== null && r.tilTid !== ""),
    timer: rader.some((r) => r.timer !== null),
    maskintimer: rader.some((r) => r.maskintimer !== null),
    antall: rader.some((r) => r.antall !== null),
    belop: rader.some((r) => r.belop !== null),
    mengde: rader.some((r) => r.mengde !== null),
    enhet: rader.some((r) => r.enhet !== null && r.enhet !== ""),
    beskrivelse: rader.some((r) => r.beskrivelse !== null && r.beskrivelse !== ""),
    // «Reise»-kolonnen (ja/nei) + retning vises så snart reise finnes; de øvrige
    // reise-kolonnene når DET feltet faktisk har en verdi (gamle rader uten etappe
    // gir tomme felt — ærlig, ingen fabrikkerte «0 km»).
    reise: harReise,
    retning: rader.some((r) => r.reiseRetning !== null),
    fraSted: rader.some((r) => r.fraSted !== null && r.fraSted !== ""),
    tilSted: rader.some((r) => r.tilSted !== null && r.tilSted !== ""),
    avstandKm: rader.some((r) => r.reiseAvstandM !== null),
    kjoretidMin: rader.some((r) => r.reiseKjoretidMin !== null),
    reiseKilde: rader.some((r) => r.reiseKilde !== null),
    tidKilde: rader.some((r) => r.tidKilde !== null),
    normStatus: rader.some((r) => r.normStatus !== null),
    lonnsartType: rader.some((r) => r.lonnsartType !== null && r.lonnsartType !== "ordinaer"),
    satsEnhet: rader.some((r) => r.satsEnhet !== null),
  };
}

/* ------------------------------------------------------------------ */
/*  Kolonnevalg — ÉN sannhet for skjerm/PDF/Excel (flateparitet)       */
/* ------------------------------------------------------------------ */

/**
 * Kanonisk kolonnesett + rekkefølge for detalj-tabellen. Rekkefølgen her ER
 * standardrekkefølgen (brukt når en mal ikke har eksplisitt `config.kolonner`).
 * Alle tre flater (skjerm/PDF/Excel) projiserer sine kolonner ut fra disse nøklene,
 * så de aldri kan drive fra hverandre (Kenneth flateparitet-vedtak 2026-09-01).
 * `id`-kolonnen (koblingsnøkkel) er bevisst IKKE her — den er Excel-only og ikke valgbar.
 */
export const TIMER_KOL_KEYS = [
  "dato",
  "ansatt",
  "ansattnr",
  "prosjekt",
  // B8 — sted-dimensjonen (vises dynamisk kun når radene bærer den).
  "byggeplass",
  "underprosjekt",
  "type",
  "betegnelse",
  "lonnsartType",
  "satsEnhet",
  "aktivitet",
  "fraTid",
  "tilTid",
  "timer",
  "maskintimer",
  "antall",
  "belop",
  "mengde",
  "enhet",
  // LAG 2 D2 — reise-sporet (vises dynamisk kun når det finnes reise-/norm-data).
  "reise",
  "retning",
  "fraSted",
  "tilSted",
  "avstandKm",
  "kjoretidMin",
  "reiseKilde",
  "tidKilde",
  "normStatus",
  "beskrivelse",
  "status",
  // RETUR 2 (fix/prosjektnr-uten-sd): prosjektets tre numre, valgfrie og av som standard.
  // `prosjektnummer` er firmaets interne nummer (nøkkelen beholdt, så et lagret oppsett med
  // den på gir «Internt prosjektnr»). Sist, så tabellens kanoniske rekkefølge er som før:
  // `prosjektnummer` rett etter eksportnøklene (T40, WM69).
  "prosjektnummer",
  "eksterntProsjektnr",
  "sitedocNr",
] as const;

export type TimerKolKey = (typeof TIMER_KOL_KEYS)[number];

/**
 * RETUR 2: de tre valgfrie nummerkolonnene. Av som standard; brukeren slår dem på i kolonnevelgeren
 * (attesteringen: lagret pr. bruker i `tabelloppsett`; rapporten: i malen, som alle kolonner der).
 */
export const PROSJEKTNUMMER_KOLONNER = ["prosjektnummer", "eksterntProsjektnr", "sitedocNr"] as const satisfies readonly TimerKolKey[];

/** Alle kolonner unntatt de tre nummerkolonnene — de innebygde «alle kolonner»-malene tar dem ikke med automatisk. */
export const TIMER_KOL_KEYS_UTEN_PROSJEKTNUMMER: readonly TimerKolKey[] = TIMER_KOL_KEYS.filter(
  (k) => !(PROSJEKTNUMMER_KOLONNER as readonly string[]).includes(k),
);

/**
 * Strukturelt interne kolonner — aldri i en ekstern rapport (designlås 1, personvern).
 * Ansattnr er pseudonymiseringsnøkkelen; status er intern arbeidsflyt. Denne regelen
 * VINNER over brukerens kolonnevalg — den kan ikke overstyres fra kolonnevelgeren.
 * (ID er uansett ikke en valgbar kolonne, og aldri i PDF.)
 */
export const INTERNE_TIMER_KOLONNER: readonly TimerKolKey[] = [
  "ansattnr",
  "status",
  // LAG 2 D2 — proveniens/kvalitets-spor er internt (lønn/attestering), aldri til
  // byggherre: hvor reise-tallene og normen kom fra sier ikke byggherren noe.
  "reiseKilde",
  "tidKilde",
  "normStatus",
];

/** i18n-nøkkel pr. kolonne (delt av skjerm/velger/Excel via `kolTekst`/`t`). */
export const TIMER_KOL_I18N: Record<TimerKolKey, string> = {
  dato: "kolDato",
  ansatt: "kolAnsatt",
  ansattnr: "kolAnsattnr",
  prosjekt: "kolProsjekt",
  prosjektnummer: "kolInterntProsjektnr",
  eksterntProsjektnr: "kolEksterntProsjektnr",
  sitedocNr: "kolSitedocNr",
  byggeplass: "kolByggeplass",
  underprosjekt: "kolUnderprosjekt",
  type: "kolType",
  betegnelse: "kolBetegnelse",
  lonnsartType: "kolLonnsartType",
  satsEnhet: "kolSatsEnhet",
  aktivitet: "kolAktivitet",
  fraTid: "kolFra",
  tilTid: "kolTil",
  timer: "kolTimer",
  maskintimer: "kolMaskintimer",
  antall: "kolAntall",
  belop: "kolBelop",
  mengde: "kolMengde",
  enhet: "kolEnhet",
  reise: "kolReise",
  retning: "kolRetning",
  fraSted: "kolFraSted",
  tilSted: "kolTilSted",
  avstandKm: "kolAvstandKm",
  kjoretidMin: "kolKjoretidMin",
  reiseKilde: "kolReiseKilde",
  tidKilde: "kolTidKilde",
  normStatus: "kolNormStatus",
  beskrivelse: "kolBeskrivelse",
  status: "kolStatus",
};

/**
 * Bredde-intensjon pr. kolonne — ÉN kilde arvet av skjerm/PDF/Excel (Kenneth
 * 2026-09-01: «bredden skal følge innholdstypen», ikke et flatt tall der Type og
 * Antall får like mye som Beskrivelse). Flateparitet-vedtaket krever at de tre
 * flatene ikke driver fra hverandre — derfor bor tallene her, ikke tre steder.
 *
 *  - `min`   = minimumsbredde i px (skjermens grid + PDF-kolonnens gulv).
 *  - `vekt`  = relativ flex-vekt når det er ledig plass. **0 = fast** (vokser aldri):
 *              datoer, klokkeslett, koder og tall holdes smale. Fritekst-kolonnene
 *              (Beskrivelse/Betegnelse/Aktivitet/navn) deler den ledige plassen etter
 *              vekt. Beskrivelse, betegnelse (lønnsart) og timer er de tre viktigste
 *              (Kenneths ord) — Beskrivelse/Betegnelse får mest vekt, timer er et tall
 *              som alltid vises (fast, men aldri droppet).
 *  - `excel` = kolonnebredde i tegn (Excel har ikke flex — fast bredde pr. kolonne).
 */
export type TimerKolBredde = { min: number; vekt: number; excel: number };
export const TIMER_KOL_BREDDE: Record<TimerKolKey, TimerKolBredde> = {
  dato: { min: 90, vekt: 0, excel: 12 },
  ansatt: { min: 120, vekt: 2, excel: 22 },
  ansattnr: { min: 74, vekt: 0, excel: 10 },
  prosjekt: { min: 120, vekt: 2, excel: 22 },
  prosjektnummer: { min: 90, vekt: 0, excel: 12 },
  eksterntProsjektnr: { min: 90, vekt: 0, excel: 12 },
  sitedocNr: { min: 120, vekt: 0, excel: 18 },
  byggeplass: { min: 110, vekt: 2, excel: 20 },
  underprosjekt: { min: 120, vekt: 2, excel: 22 },
  type: { min: 78, vekt: 0, excel: 10 },
  betegnelse: { min: 150, vekt: 4, excel: 26 },
  lonnsartType: { min: 90, vekt: 0, excel: 12 },
  satsEnhet: { min: 84, vekt: 0, excel: 11 },
  aktivitet: { min: 110, vekt: 2, excel: 18 },
  fraTid: { min: 54, vekt: 0, excel: 7 },
  tilTid: { min: 54, vekt: 0, excel: 7 },
  timer: { min: 72, vekt: 0, excel: 9 },
  maskintimer: { min: 92, vekt: 0, excel: 12 },
  antall: { min: 68, vekt: 0, excel: 9 },
  belop: { min: 88, vekt: 0, excel: 11 },
  mengde: { min: 72, vekt: 0, excel: 10 },
  enhet: { min: 56, vekt: 0, excel: 8 },
  reise: { min: 60, vekt: 0, excel: 8 },
  retning: { min: 72, vekt: 0, excel: 9 },
  fraSted: { min: 120, vekt: 2, excel: 20 },
  tilSted: { min: 120, vekt: 2, excel: 20 },
  avstandKm: { min: 78, vekt: 0, excel: 10 },
  kjoretidMin: { min: 84, vekt: 0, excel: 11 },
  reiseKilde: { min: 84, vekt: 0, excel: 11 },
  tidKilde: { min: 90, vekt: 0, excel: 12 },
  normStatus: { min: 90, vekt: 0, excel: 12 },
  beskrivelse: { min: 200, vekt: 6, excel: 40 },
  status: { min: 100, vekt: 0, excel: 12 },
};

/* ------------------------------------------------------------------ */
/*  R16 — ÉN kolonneliste for tabellene (attestering + rapportskjerm)  */
/* ------------------------------------------------------------------ */

/**
 * Nye kolonnenøkler for linjetabellen (spec prosjektkort-kortid R16, ordre d2b-1).
 * De kommer i tillegg til `TIMER_KOL_KEYS`, som eksporten (Excel, PDF, malene) bruker
 * uendret til d3 flytter den over hit. `avdeling` er med fordi avdelingsfilteret blir
 * et kolonnefilter (R8) og Avdeling kan slås på (R2).
 */
export const TIMER_TABELL_NYE_KOL = [
  "avdeling",
  "pause",
  "maskin",
  "vare",
  "vareenhet",
  "varemengde",
  "kort",
  "avvik",
  // w5 (B13 A): vare og mengde i én kolonne — «Betong · 4 m3».
  "vareOgMengde",
  // w5 (B9): fra–til i én kolonne — «07:00–13:00». Fra og Til hver for seg står i «Velg parameter».
  "fraTil",
  // O13 (vedtak-timer-web § Dagsvisningen pkt 3, skisse B14c B): reisetimer og overtidstimer
  // som egne kolonner ved siden av Timer — bare i attesteringen. Egen nøkkel `reisetimer`,
  // fordi `reise` er eksportens ja/nei-kolonne og står uendret i «Velg parameter».
  "reisetimer",
  "overtid",
] as const;

export type TimerTabellKolKey = TimerKolKey | (typeof TIMER_TABELL_NYE_KOL)[number];
export type TimerTabellRadType = "timer" | "maskin" | "vare" | "tillegg" | "utlegg";

export const TIMER_TABELL_KOL_KEYS: readonly TimerTabellKolKey[] = [...TIMER_KOL_KEYS, ...TIMER_TABELL_NYE_KOL];

const ALLE_TYPER: readonly TimerTabellRadType[] = ["timer", "maskin", "vare", "tillegg", "utlegg"];

/**
 * Kolonnedefinisjon: overskrift (i18n-nøkkel under `timer.eksport.`), om den er et tall
 * (høyrejustert), om den har underlinjer (maskin- og varekolonnene, H14), og hvilke
 * radtyper den gjelder (R16).
 */
export type TimerTabellKolDef = {
  i18n: string;
  num: boolean;
  /** Kolonnen viser én verdi pr. maskin eller vare på linja (underlinjer, H14). */
  under: boolean;
  radtyper: readonly TimerTabellRadType[];
  /**
   * Navnet i «Velg parameter» når det skiller seg fra overskriften (i18n-nøkkel under
   * `timer.eksport.`). O13-tillegg: `reisetimer` heter «Reisetimer» i velgeren, så den ikke
   * forveksles med eksportens ja/nei-kolonne `reise`; overskriften i tabellen er «Reise».
   */
  velgerI18n?: string;
};

const def = (i18n: string, radtyper: readonly TimerTabellRadType[] = ALLE_TYPER, num = false, under = false): TimerTabellKolDef => ({ i18n, num, under, radtyper });

/**
 * Kolonnelista. Overskriftene er de samme som eksporten (`TIMER_KOL_I18N`) med ett
 * bevisst unntak til d3: på skjerm heter maskinens `mengde`/`enhet` «Maskinmengde» og
 * «Maskinenhet» (R2, HM22), fordi varen har egen mengde på samme linje. Eksporten
 * beholder «Mengde»/«Enhet» til d3 (orkestrator 2026-11-16, beslutning 2).
 */
export const TIMER_TABELL_KOL: Record<TimerTabellKolKey, TimerTabellKolDef> = {
  dato: def(TIMER_KOL_I18N.dato),
  ansatt: def(TIMER_KOL_I18N.ansatt),
  ansattnr: def(TIMER_KOL_I18N.ansattnr),
  prosjekt: def(TIMER_KOL_I18N.prosjekt),
  prosjektnummer: def(TIMER_KOL_I18N.prosjektnummer),
  eksterntProsjektnr: def(TIMER_KOL_I18N.eksterntProsjektnr),
  sitedocNr: def(TIMER_KOL_I18N.sitedocNr),
  avdeling: def("kolAvdeling"),
  byggeplass: def(TIMER_KOL_I18N.byggeplass),
  underprosjekt: def(TIMER_KOL_I18N.underprosjekt),
  kort: def("kolKort"),
  type: def(TIMER_KOL_I18N.type),
  betegnelse: def(TIMER_KOL_I18N.betegnelse),
  lonnsartType: def(TIMER_KOL_I18N.lonnsartType, ["timer"]),
  satsEnhet: def(TIMER_KOL_I18N.satsEnhet, ["tillegg"]),
  aktivitet: def(TIMER_KOL_I18N.aktivitet, ["timer"]),
  fraTid: def(TIMER_KOL_I18N.fraTid, ["timer", "maskin"]),
  tilTid: def(TIMER_KOL_I18N.tilTid, ["timer", "maskin"]),
  fraTil: def("kolFraTil", ["timer", "maskin"]),
  timer: def(TIMER_KOL_I18N.timer, ["timer"], true),
  pause: def("kolPause", ["timer"], true),
  maskin: def("kolMaskin", ["timer", "maskin"], false, true),
  maskintimer: def(TIMER_KOL_I18N.maskintimer, ["timer", "maskin"], true, true),
  mengde: def("kolMaskinmengde", ["timer", "maskin"], true, true),
  enhet: def("kolMaskinenhet", ["timer", "maskin"], false, true),
  vare: def("kolVare", ["timer", "vare"], false, true),
  vareenhet: def("kolVareenhet", ["timer", "vare"], false, true),
  varemengde: def("kolVaremengde", ["timer", "vare"], true, true),
  vareOgMengde: def("kolVareOgMengde", ["timer", "vare"], false, true),
  antall: def(TIMER_KOL_I18N.antall, ["tillegg"], true),
  belop: def(TIMER_KOL_I18N.belop, ["utlegg"], true),
  reise: def(TIMER_KOL_I18N.reise, ["timer"]),
  retning: def(TIMER_KOL_I18N.retning, ["timer"]),
  fraSted: def(TIMER_KOL_I18N.fraSted, ["timer"]),
  tilSted: def(TIMER_KOL_I18N.tilSted, ["timer"]),
  avstandKm: def(TIMER_KOL_I18N.avstandKm, ["timer"], true),
  kjoretidMin: def(TIMER_KOL_I18N.kjoretidMin, ["timer"], true),
  reiseKilde: def(TIMER_KOL_I18N.reiseKilde, ["timer"]),
  tidKilde: def(TIMER_KOL_I18N.tidKilde, ["timer"]),
  normStatus: def(TIMER_KOL_I18N.normStatus, ["timer"]),
  beskrivelse: def(TIMER_KOL_I18N.beskrivelse),
  status: def(TIMER_KOL_I18N.status),
  avvik: def("kolAvvik"),
  reisetimer: { ...def("kolReisetimer", ["timer"], true), velgerI18n: "kolReisetimerVelger" },
  overtid: def("kolOvertid", ["timer"], true),
};

/**
 * Standardkolonnene i attesteringen — de 13 kjernekolonnene (web-timeføring w5, B9 + B13 A):
 * dato · ansatt · prosjektnr · underprosjekt · lønnsart (betegnelse) · fra–til (`fraTil`) · timer ·
 * maskin · maskintimer · vare med mengde · avvik, pluss Antall (tillegg) og Beløp (utlegg).
 * Maskin og maskintimer står side om side (H9). Alle øvrige kolonner (prosjekt, byggeplass,
 * pause, vare/vareenhet/varemengde hver for seg, beskrivelse, status …) kan slås på i
 * «Velg parameter». Lagret oppsett pr. bruker røres ikke (WM69).
 */
export const TIMER_TABELL_STANDARD: readonly TimerTabellKolKey[] = [
  // A2 (plan § 4.17 punkt 5): «Prosjekt» (navnet, med hover) erstatter Pr.nr. og Underprosjekt.
  "dato", "ansatt", "prosjekt", "betegnelse",
  "fraTil", "timer",
  // O13 (pkt 3): Reise og Overtid rett etter Timer. Et lagret oppsett får dem satt inn én gang
  // (`TIMER_TABELL_TILLAGT`, `useTabelloppsett`).
  "reisetimer", "overtid",
  "maskin", "maskintimer",
  "vareOgMengde",
  "antall", "belop", "avvik",
];

/**
 * O13 (R3): kolonnene som er lagt til standardutvalget etter at brukere har lagret oppsett.
 * Et lagret oppsett som ikke har dem (verken synlige eller i `tillagt`), får dem satt inn rett
 * etter `etter`, én gang. Har brukeren skjult dem etterpå, står de i `tillagt` og settes ikke inn igjen.
 */
export const TIMER_TABELL_TILLAGT: { readonly ider: readonly TimerTabellKolKey[]; readonly etter: TimerTabellKolKey } = {
  ider: ["reisetimer", "overtid"],
  etter: "timer",
};

/** Standardbredde pr. kolonne (R6): eksportens bredder + de nye nøklene. Dratt bredde vinner. */
export const TIMER_TABELL_KOL_BREDDE: Record<TimerTabellKolKey, TimerKolBredde> = {
  ...TIMER_KOL_BREDDE,
  avdeling: { min: 110, vekt: 1, excel: 18 },
  pause: { min: 64, vekt: 0, excel: 8 },
  maskin: { min: 140, vekt: 2, excel: 22 },
  vare: { min: 140, vekt: 2, excel: 22 },
  vareenhet: { min: 72, vekt: 0, excel: 9 },
  varemengde: { min: 88, vekt: 0, excel: 11 },
  vareOgMengde: { min: 150, vekt: 2, excel: 26 },
  fraTil: { min: 96, vekt: 0, excel: 13 },
  kort: { min: 140, vekt: 2, excel: 24 },
  avvik: { min: 180, vekt: 3, excel: 30 },
  reisetimer: { min: 64, vekt: 0, excel: 9 },
  overtid: { min: 72, vekt: 0, excel: 9 },
};

/**
 * O13 (pkt 3): lønnsarten er overtid når `overtidsnivaa` er 50 eller 100 (`Lonnsart.overtidsnivaa`,
 * packages/db-timer). Alt annet (null, ukjent tall) er ikke overtid.
 */
export function erOvertidsnivaa(nivaa: number | null | undefined): boolean {
  return nivaa === 50 || nivaa === 100;
}

/**
 * O13 (pkt 3): overtidstimene for et utvalg rader (dagen eller én jobb) — timene på radene der
 * lønnsarten har overtidsmerke, summert. Én kilde for attesteringens Overtid-kolonne.
 */
export function sumOvertidTimer(
  rader: readonly { timer: number | null | undefined; overtidsnivaa: number | null | undefined }[],
): number {
  let sum = 0;
  for (const r of rader) if (erOvertidsnivaa(r.overtidsnivaa)) sum += r.timer ?? 0;
  return Math.round(sum * 100) / 100;
}

/** Én maskin på en linje (R3). `navn` er oppslått; `kortId` skrives aldri ut (G11). */
export interface TimerTabellMaskin {
  id: string;
  navn: string | null;
  fraTid: string | null;
  tilTid: string | null;
  timer: number | null;
  mengde: number | null;
  enhet: string | null;
  /** R24/T69: maskin som krever timerad og mangler gyldig kobling. */
  utenTimerad: boolean;
}

/** Én vare på en linje (R3). */
export interface TimerTabellVare {
  id: string;
  navn: string | null;
  enhet: string | null;
  mengde: number | null;
}

/**
 * Én linje i attesteringstabellen (R2/R3): timeregistreringen med maskiner og varer
 * på linja. Hver linje er fullstendig — prosjekt, ansatt og dato står på hver linje.
 */
export interface TimerTabellLinje {
  id: string;
  type: TimerTabellRadType;
  dato: string;
  ansatt: string;
  ansattnr: string | null;
  /** Firmaets interne prosjektnummer (kolonnen «Internt prosjektnr»). */
  prosjektnummer: string | null;
  /** RETUR 2: byggherrens eksterne nummer og SiteDoc-nummeret (valgfrie kolonner). */
  eksterntProsjektnr: string | null;
  sitedocNr: string | null;
  prosjekt: string;
  avdeling: string | null;
  byggeplass: string | null;
  underprosjekt: string | null;
  kort: string | null;
  betegnelse: string;
  aktivitet: string | null;
  fraTid: string | null;
  tilTid: string | null;
  timer: number | null;
  pauseMin: number | null;
  maskiner: TimerTabellMaskin[];
  varer: TimerTabellVare[];
  antall: number | null;
  belop: number | null;
  lonnsartType: string | null;
  satsEnhet: string | null;
  erReise: boolean | null;
  beskrivelse: string | null;
  status: string;
  /** Avvik i synlig tekst (R2, T44): ferdige tekster, aldri bare i `title`. */
  avvik: string[];
}

/**
 * «Betong · 4 m3» (w5, B13 A). Mengden med komma som desimaltegn; uten mengde bare navnet.
 */
export function vareOgMengdeTekst(v: TimerTabellVare): string | null {
  const navn = v.navn ?? null;
  if (v.mengde === null || v.mengde === undefined) return navn;
  const mengde = String(v.mengde).replace(".", ",");
  const del = [mengde, v.enhet].filter(Boolean).join(" ");
  return navn ? `${navn} · ${del}` : del;
}

/**
 * Råverdien i en celle — brukt til sortering, filter og visning. `under` er
 * underlinja (0 = første tekstlinje): maskin- og varekolonnene tar maskin/vare nr.
 * `under`; andre kolonner har verdi bare på første tekstlinje (H14).
 */
export function timerTabellVerdi(
  k: TimerTabellKolKey,
  l: TimerTabellLinje,
  under = 0,
): string | number | null {
  const m = l.maskiner[under];
  const v = l.varer[under];
  if (TIMER_TABELL_KOL[k].under) {
    switch (k) {
      case "maskin": return m?.navn ?? null;
      case "maskintimer": return m?.timer ?? null;
      case "mengde": return m?.mengde ?? null;
      case "enhet": return m?.enhet ?? null;
      case "vare": return v?.navn ?? null;
      case "vareenhet": return v?.enhet ?? null;
      case "varemengde": return v?.mengde ?? null;
      case "vareOgMengde": return v ? vareOgMengdeTekst(v) : null;
      default: return null;
    }
  }
  if (under > 0) return null;
  switch (k) {
    case "dato": return l.dato;
    case "ansatt": return l.ansatt;
    case "ansattnr": return l.ansattnr;
    case "prosjektnummer": return l.prosjektnummer;
    case "eksterntProsjektnr": return l.eksterntProsjektnr;
    case "sitedocNr": return l.sitedocNr;
    case "prosjekt": return l.prosjekt;
    case "avdeling": return l.avdeling;
    case "byggeplass": return l.byggeplass;
    case "underprosjekt": return l.underprosjekt;
    case "kort": return l.kort;
    case "type": return l.type;
    case "betegnelse": return l.betegnelse;
    case "lonnsartType": return l.lonnsartType;
    case "satsEnhet": return l.satsEnhet;
    case "aktivitet": return l.aktivitet;
    case "fraTid": return l.fraTid;
    case "tilTid": return l.tilTid;
    case "fraTil": return l.fraTid || l.tilTid ? `${l.fraTid ?? ""}–${l.tilTid ?? ""}` : null;
    case "timer": return l.timer;
    case "pause": return l.pauseMin;
    case "antall": return l.antall;
    case "belop": return l.belop;
    case "reise": return l.erReise === null ? null : l.erReise ? "ja" : "nei";
    case "beskrivelse": return l.beskrivelse;
    case "status": return l.status;
    case "avvik": return l.avvik.length > 0 ? l.avvik.join(" · ") : null;
    default: return null;
  }
}

/** Antall tekstlinjer en linje tar (H14): flest av maskiner og varer, minst én. */
export function antallUnderlinjer(l: Pick<TimerTabellLinje, "maskiner" | "varer">): number {
  return Math.max(1, l.maskiner.length, l.varer.length);
}

/**
 * Løs de aktive detalj-kolonnene, i rekkefølge. ÉN sannhet for alle tre flater.
 *
 *  - `valgteKolonner` satt (malens `config.kolonner`) → ordrett brukervalg, i den
 *    rekkefølgen arrayet har. INGEN «drop tom» (B1, Kenneth 2026-09-01): en kolonne
 *    brukeren eksplisitt har valgt vises selv om den er tom den dagen.
 *  - `valgteKolonner` tom/utelatt → dagens dynamiske atferd: alltid-kolonner +
 *    kolonner som faktisk har innhold (tomme droppes for lesbarhet). Uendret for
 *    eksisterende maler.
 *
 * Ekstern-regelen (INTERNE_TIMER_KOLONNER) filtreres bort STRUKTURELT i begge veier
 * — den vinner over brukervalget.
 */
export function losTimerKolonner(
  rader: DetaljRad[],
  mottaker: "intern" | "ekstern",
  valgteKolonner?: readonly string[] | null,
): TimerKolKey[] {
  const ekstern = mottaker === "ekstern";
  const strukturOk = (k: TimerKolKey): boolean =>
    !(ekstern && INTERNE_TIMER_KOLONNER.includes(k));

  if (valgteKolonner && valgteKolonner.length > 0) {
    return medMaskintimerIntern(
      valgteKolonner
        .filter((k): k is TimerKolKey =>
          (TIMER_KOL_KEYS as readonly string[]).includes(k),
        )
        .filter(strukturOk),
      mottaker,
    );
  }

  const innhold = kolonnerMedInnhold(rader);
  const koler: TimerKolKey[] = ["dato", "ansatt"];
  if (!ekstern) koler.push("ansattnr");
  koler.push("prosjekt");
  if (innhold.byggeplass) koler.push("byggeplass");
  if (innhold.underprosjekt) koler.push("underprosjekt");
  koler.push("type", "betegnelse");
  if (innhold.lonnsartType) koler.push("lonnsartType");
  if (innhold.satsEnhet) koler.push("satsEnhet");
  if (innhold.aktivitet) koler.push("aktivitet");
  if (innhold.fraTid) koler.push("fraTid");
  if (innhold.tilTid) koler.push("tilTid");
  if (innhold.timer) koler.push("timer");
  if (innhold.maskintimer || !ekstern) koler.push("maskintimer"); // vedtak 2026-12-11: alltid internt
  if (innhold.antall) koler.push("antall");
  if (innhold.belop) koler.push("belop");
  if (innhold.mengde) koler.push("mengde");
  if (innhold.enhet) koler.push("enhet");
  // Reise-klyngen — kun når reise-data finnes, og proveniens-kolonnene (kilde/
  // tidKilde/normStatus) strippes for ekstern mottaker av strukturOk over.
  if (innhold.reise) koler.push("reise");
  if (innhold.retning) koler.push("retning");
  if (innhold.fraSted) koler.push("fraSted");
  if (innhold.tilSted) koler.push("tilSted");
  if (innhold.avstandKm) koler.push("avstandKm");
  if (innhold.kjoretidMin) koler.push("kjoretidMin");
  if (!ekstern && innhold.reiseKilde) koler.push("reiseKilde");
  if (!ekstern && innhold.tidKilde) koler.push("tidKilde");
  if (!ekstern && innhold.normStatus) koler.push("normStatus");
  if (innhold.beskrivelse) koler.push("beskrivelse");
  if (!ekstern) koler.push("status");
  return koler;
}

/* ------------------------------------------------------------------ */
/*  Fase 4 — gruppering (presentasjonslag OVER byggDetaljRader)        */
/* ------------------------------------------------------------------ */

/**
 * Grupperings-dimensjonen (fase 4). Ren PRESENTASJON: sortering + subtotal-
 * innskudd. `grupperDetaljRader` PAKKER `byggDetaljRader`-outputen — den rører
 * ALDRI radsettet eller radenes rekkefølge innen en gruppe (designlås 2). «Én
 * sannhet for Excel og PDF» består: begge flater grupperer via denne, så subtotaler
 * og gruppe-rekkefølge kan aldri drive fra hverandre.
 */
export type Gruppering = "ingen" | "ansatt" | "prosjekt";

/** Subtotal for en gruppe (og grand total): null der ingen rad i gruppen bærer
 *  den størrelsen, så renderere kan la irrelevante kolonner stå tomme. */
export type DetaljSubtotal = {
  timer: number | null;
  maskintimer: number | null;
  antall: number | null;
  belop: number | null;
  /** Rapporten med «Ta med uattesterte»: timer i gruppen som ikke er attestert. null når ingen. */
  ikkeAttestertTimer?: number | null;
};

export type DetaljGruppe = {
  /** Gruppenøkkel (ansatt-/prosjektnavn). "" når gruppering = "ingen". */
  nokkel: string;
  /** Vises som gruppe-overskrift. null når gruppering = "ingen" (ingen overskrift). */
  overskrift: string | null;
  rader: DetaljRad[];
  subtotal: DetaljSubtotal;
};

function subtotalAv(rader: DetaljRad[]): DetaljSubtotal {
  const sumHvis = (velg: (r: DetaljRad) => number | null): number | null => {
    let noen = false;
    let sum = 0;
    for (const r of rader) {
      const v = velg(r);
      if (v !== null) {
        noen = true;
        sum += v;
      }
    }
    return noen ? sum : null;
  };
  return {
    timer: sumHvis((r) => r.timer),
    maskintimer: sumHvis((r) => r.maskintimer),
    antall: sumHvis((r) => r.antall),
    belop: sumHvis((r) => r.belop),
    ikkeAttestertTimer: sumHvis((r) => (r.timer !== null && r.timer > 0 && !erAttestertStatus(r.status) ? r.timer : null)),
  };
}

/**
 * Grupper det ferdig-byggede radsettet.
 *
 *  - "ingen"    → én gruppe, `overskrift = null` (renderer viser ingen gruppe-
 *                 overskrift, kun grand total). Rekkefølgen er byggDetaljRaders
 *                 kronologiske — uendret.
 *  - "ansatt"   → bøtter på `rad.ansatt`, gruppene sortert på navn (localeCompare).
 *  - "prosjekt" → bøtter på `rad.prosjekt`, gruppene sortert på navn.
 *
 * Rekkefølgen INNEN en gruppe er kildens (kronologisk). En nøstet maskin bærer
 * samme ansatt/prosjekt som sin timerad, så den havner i samme bøtte, rett etter
 * timeraden — nøstingen bevares. Stabil bøtte-oppbygging (Map bevarer innsettings-
 * rekkefølge; radene pushes i kildeorden).
 */
export function grupperDetaljRader(
  rader: DetaljRad[],
  gruppering: Gruppering,
): DetaljGruppe[] {
  if (gruppering === "ingen") {
    return [{ nokkel: "", overskrift: null, rader, subtotal: subtotalAv(rader) }];
  }
  const nokkelAv = (r: DetaljRad): string =>
    gruppering === "ansatt" ? r.ansatt : r.prosjekt;

  const bøtter = new Map<string, DetaljRad[]>();
  for (const r of rader) {
    const k = nokkelAv(r);
    const liste = bøtter.get(k);
    if (liste) liste.push(r);
    else bøtter.set(k, [r]);
  }

  return Array.from(bøtter.entries())
    .sort((a, b) => a[0].localeCompare(b[0], "nb"))
    .map(([nokkel, gruppeRader]) => ({
      nokkel,
      overskrift: nokkel,
      rader: gruppeRader,
      subtotal: subtotalAv(gruppeRader),
    }));
}

/* ------------------------------------------------------------------ */
/*  Flat visuell rad-liste (for virtualisering på skjerm)             */
/* ------------------------------------------------------------------ */

/**
 * Én visuell rad i den flate lista en virtualisert skjerm-renderer itererer over.
 * Gruppe-overskrifter, subtotaler og grand total er IKKE `DetaljRad` i seg selv
 * (de er struktur på `DetaljGruppe`), men et vindus-bibliotek trenger ÉN flat
 * indeksert liste. `flatDetaljRader` pakker `grupperDetaljRader`-outputen til den
 * lista uten å røre radsettet — samme «én sannhet» som Excel/PDF, tredje konsument.
 */
export type DetaljVisuellRad =
  | { kind: "header"; nokkel: string; overskrift: string }
  | { kind: "rad"; rad: DetaljRad }
  | { kind: "subtotal"; nokkel: string; subtotal: DetaljSubtotal }
  | { kind: "grandtotal"; subtotal: DetaljSubtotal };

/**
 * Flat ut grupper til en indeksert visuell-rad-liste:
 *  - hver gruppe med `overskrift !== null` gir en `header`-rad først og en
 *    `subtotal`-rad sist (som i PDF); `overskrift === null` (gruppering "ingen")
 *    gir verken header eller subtotal — kun radene.
 *  - alltid en avsluttende `grandtotal` over ALLE rader (speiler PDF-ens grand total).
 *
 * Grand total regnes fra alle radene på tvers av grupper (samme `subtotalAv`).
 */
export function flatDetaljRader(grupper: DetaljGruppe[]): DetaljVisuellRad[] {
  const ut: DetaljVisuellRad[] = [];
  for (const g of grupper) {
    if (g.overskrift !== null) {
      ut.push({ kind: "header", nokkel: g.nokkel, overskrift: g.overskrift });
    }
    for (const rad of g.rader) ut.push({ kind: "rad", rad });
    if (g.overskrift !== null) {
      ut.push({ kind: "subtotal", nokkel: g.nokkel, subtotal: g.subtotal });
    }
  }
  const alleRader = grupper.flatMap((g) => g.rader);
  ut.push({ kind: "grandtotal", subtotal: subtotalAv(alleRader) });
  return ut;
}

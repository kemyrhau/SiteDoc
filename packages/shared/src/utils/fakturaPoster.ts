/**
 * Fakturagrunnlag, oppsett A «Poster» (B127/B128, Kenneth 2026-12-10: «Ja til alt»).
 *
 * Kenneths føring (vedtak-timer-web.md § Fakturagrunnlag pkt 1): «vi kan benytte to rader for mannskap og
 * maskin -> men vi kan ikke benytte to skillelinjer, og vi kan ikke benytte dato på de to linjene». En post
 * er én ansatt, én dag og én jobb (`kortId`): mannskapslinja bærer lønnsartene, tilleggene og utlegget som
 * kolonner, og hver maskin er en underlinje uten dato og ansatt. Rendringen (PDF i @sitedoc/pdf, Excel i web)
 * leser bare strukturen herfra, så de to formatene kan ikke bli uenige om hva en post er.
 *
 * Grupperingsnøkkel: ansatt + dato + prosjekt + `kortId`. To jobber samme dag har ulik `kortId` og blir to
 * poster, aldri slått sammen. En rad UTEN `kortId` (eldre data) blir sin egen post — vi gjetter aldri at to
 * rader hører til samme jobb. En maskin følger timeraden den er ført på; en maskin uten (eksporterbar)
 * timerad er en egen post med bare maskinlinja.
 */
import {
  erAttestertStatus,
  visningsStatus,
  type DetaljEksportKilde,
  type DetaljRadType,
  type Gruppering,
  type ProsjektNumre,
} from "./timerDetaljRader";

/** `status` er linjens visningsstatus (`visningsStatus`); merket står på underlinjen når den skiller seg fra postens. */
export type FakturaMaskinLinje = { navn: string; timer: number; status: string };

/** Timer pr. status i en post (del (b), blandet status). Laveste status først. */
export type StatusAndel = { status: string; timer: number };

export type FakturaPost = {
  /** Løpenummer gjennom hele rapporten (kolonnen «Post» i Excel). */
  nr: number;
  dato: string;
  ansattNavn: string;
  /** Fast nummer pr. ansatt gjennom rapporten («Arbeider 1, 2 …», B128). */
  ansattNummer: number;
  prosjekt: string;
  underprosjekt: string | null;
  aktivitet: string | null;
  fraTid: string | null;
  tilTid: string | null;
  /** Timer pr. lønnsart (nøkkel = lønnsartens navn). */
  timer: Record<string, number>;
  /**
   * Postens sum timer, regnet av de uavrundede lønnsartene og avrundet én gang (RETUR 2026-12-17 (9), Kenneth:
   * «egentlig er dette 7,5, ikke 7,49»). `null` når posten ikke har timer. Kolonnen «Timer» bruker den.
   */
  timerTotal: number | null;
  /** Antall pr. tillegg (nøkkel = tilleggets navn). */
  tillegg: Record<string, number>;
  /** Utlegg i kr, null når posten ikke har utlegg. */
  utlegg: number | null;
  beskrivelse: string | null;
  maskiner: FakturaMaskinLinje[];
  /** Del (b) (rapportens Poster, intern): felt kolonnevalget kan vise. */
  ansattnr: string | null;
  byggeplass: string | null;
  internProsjektnr: string | null;
  eksternProsjektnr: string | null;
  sitedocNr: string | null;
  /**
   * Postens status = laveste status blant mannskapslinjene (timer, tillegg, utlegg); en post med bare
   * maskin får maskinens. `statusFordeling` har én andel pr. status (timer), laveste først — mer enn én
   * andel er «blandet» («Sendt +» på skjermen).
   */
  status: string;
  statusFordeling: StatusAndel[];
};

export type FakturaSum = {
  timer: Record<string, number>;
  /** Sum timer av de uavrundede lønnsartene, avrundet én gang (RETUR 2026-12-17 (9)). */
  timerTotal: number;
  maskintimer: number;
  tillegg: Record<string, number>;
  utlegg: number;
};

export type FakturaProsjekt = { prosjekt: string; poster: FakturaPost[]; sum: FakturaSum };

/**
 * Del (b): postene gruppert etter malens gruppering (prosjekt, ansatt eller ingen). `navn` er tom for
 * «ingen». `ikkeAttestertTimer` = timer i gruppen som ikke er attestert («herav ikke attestert»).
 */
export type FakturaGruppe = { navn: string; poster: FakturaPost[]; sum: FakturaSum; ikkeAttestertTimer: number };

export type FakturaGrunnlag = {
  /** Kolonnene som finnes i perioden, i første forekomst-rekkefølge. */
  lonnsarter: string[];
  tillegg: string[];
  harUtlegg: boolean;
  harMaskin: boolean;
  /** «Dette faktureres»: sum pr. kategori over hele rapporten. */
  detteFaktureres: {
    lonnsarter: Array<{ navn: string; timer: number }>;
    maskiner: Array<{ navn: string; timer: number }>;
    tillegg: Array<{ navn: string; antall: number }>;
    utlegg: number | null;
  };
  prosjekter: FakturaProsjekt[];
  /** Del (b): samme poster etter `opts.gruppering` (utelatt = prosjekt, likt `prosjekter`). Nummereres på nytt. */
  grupper: FakturaGruppe[];
  totalt: FakturaSum;
  /** Timer i hele rapporten som ikke er attestert. */
  ikkeAttestertTimer: number;
};

/**
 * Rangering for «laveste status» (del (b), avklart av orkestrator 2026-12-11): returnert og utkast er
 * lavest, så sendt/venter, så attestert. Ukjent status rangeres som utkast — den regnes aldri som attestert.
 */
export function statusRang(status: string): number {
  if (status === "returned") return 0;
  if (status === "sent" || status === "pending") return 2;
  if (erAttestertStatus(status)) return 3;
  return 1;
}

const rund = (n: number): number => Math.round(n * 100) / 100;
const tomSum = (): FakturaSum => ({ timer: {}, timerTotal: 0, maskintimer: 0, tillegg: {}, utlegg: 0 });
/** Summen av uavrundede timer (lønnsartene). */
const sumAv = (r: Record<string, number>): number => Object.values(r).reduce((a, b) => a + b, 0);
const legg = (r: Record<string, number>, k: string, n: number) => {
  r[k] = (r[k] ?? 0) + n;
};

type Rå = {
  nokkel: string;
  dato: string;
  ansattId: string;
  ansattNavn: string;
  ansattnr: string | null;
  byggeplass: string | null;
  numre: Required<ProsjektNumre>;
  /** Timer pr. status blant mannskapslinjene (tillegg/utlegg teller med 0 t). */
  statuser: Map<string, number>;
  prosjekt: string;
  underprosjekt: string | null;
  aktiviteter: string[];
  fra: string[];
  tid: DagTid;
  timer: Record<string, number>;
  tillegg: Record<string, number>;
  utlegg: number | null;
  beskrivelser: string[];
  maskiner: FakturaMaskinLinje[];
};

// Tåler null fra eldre/ufullstendige rader (aktivitet mangler) — som Detaljer, som viser tom celle.
const unik = (xs: readonly (string | null | undefined)[]): string[] =>
  Array.from(new Set(xs.filter((x): x is string => typeof x === "string" && x.trim() !== "")));

/**
 * Bygg postene. `radTyper` følger malens radvalg (utelatt = alle fire). `gruppering` styrer `grupper`
 * (del (b), rapportens Poster); `prosjekter` er alltid pr. prosjekt (fakturagrunnlaget, uendret).
 */
export function byggFakturaPoster(
  kilde: DetaljEksportKilde,
  opts: { radTyper?: readonly DetaljRadType[]; gruppering?: Gruppering } = {},
): FakturaGrunnlag {
  const vil = (t: DetaljRadType) => !opts.radTyper || opts.radTyper.includes(t);
  const poster = new Map<string, Rå>();
  const post = (
    r: ProsjektNumre & {
      dato: string; ansatt: string; ansattId?: string; ansattnr?: string | null; prosjekt: string;
      underprosjekt?: string | null; byggeplass?: string | null; kortId?: string | null; id: string;
    },
  ): Rå => {
    const ansattId = r.ansattId ?? r.ansatt;
    // Uten kortId: radens egen post (aldri gjettet sammen med en annen rad).
    const jobb = r.kortId ? `kort:${r.kortId}` : `rad:${r.id}`;
    const nokkel = `${ansattId}|${r.dato}|${r.prosjekt}|${jobb}`;
    let p = poster.get(nokkel);
    if (!p) {
      p = {
        nokkel, dato: r.dato, ansattId, ansattNavn: r.ansatt, prosjekt: r.prosjekt,
        ansattnr: r.ansattnr ?? null, byggeplass: r.byggeplass ?? null, statuser: new Map(),
        numre: {
          internProsjektnr: r.internProsjektnr?.trim() || null,
          eksternProsjektnr: r.eksternProsjektnr?.trim() || null,
          sitedocNr: r.sitedocNr?.trim() || null,
        },
        underprosjekt: r.underprosjekt ?? null, aktiviteter: [], fra: [], tid: nyDagTid(),
        timer: {}, tillegg: {}, utlegg: null, beskrivelser: [], maskiner: [],
      };
      poster.set(nokkel, p);
    }
    if (!p.underprosjekt && r.underprosjekt) p.underprosjekt = r.underprosjekt;
    if (!p.byggeplass && r.byggeplass) p.byggeplass = r.byggeplass;
    return p;
  };

  const lonnsarter: string[] = [];
  const tillegg: string[] = [];
  const nyKol = (liste: string[], navn: string) => {
    if (!liste.includes(navn)) liste.push(navn);
  };

  // Kronologisk, så kolonnene får første forekomst-rekkefølge.
  const timerader = [...kilde.timerader].sort((a, b) => a.dato.localeCompare(b.dato));
  for (const r of timerader) {
    const p = post(r);
    if (vil("timer")) {
      legg(p.timer, r.lonnsart, r.timer);
      tellStatus(p, visningsStatus(r.radstatus, r.seddelstatus), r.timer);
      nyKol(lonnsarter, r.lonnsart);
      // Fra–til tar med reisen, som timene gjør (Kenneth 2026-12-16: «ta med reisen»). Aktiviteten gjør det ikke.
      utvidDagTid(p.tid, r.fraTid, r.tilTid);
      if (!r.erReise) {
        p.aktiviteter.push(r.aktivitet);
        if (r.fraTid) p.fra.push(r.fraTid);
      }
      if (r.beskrivelse) p.beskrivelser.push(r.beskrivelse);
    }
    if (vil("maskin")) {
      for (const m of r.maskiner) p.maskiner.push({ navn: m.navn, timer: m.timer, status: visningsStatus(m.radstatus, m.seddelstatus) });
    }
  }
  if (vil("maskin")) {
    for (const m of [...kilde.maskinUtenTimerad, ...kilde.maskinIkkeEksporterbar]) {
      // Maskin uten (eksporterbar) timerad: egen post med bare maskinlinja.
      post({ ...m, kortId: null }).maskiner.push({ navn: m.navn, timer: m.timer, status: visningsStatus(m.radstatus, m.seddelstatus) });
    }
  }
  if (vil("tillegg")) {
    for (const r of kilde.tillegg) {
      const p = post(r);
      legg(p.tillegg, r.tillegg, r.antall);
      tellStatus(p, visningsStatus(r.radstatus, r.seddelstatus), 0);
      nyKol(tillegg, r.tillegg);
    }
  }
  let harUtlegg = false;
  if (vil("utlegg")) {
    for (const r of kilde.utlegg) {
      const p = post(r);
      p.utlegg = (p.utlegg ?? 0) + (r.belop ?? 0);
      tellStatus(p, r.seddelstatus, 0);
      harUtlegg = true;
    }
  }

  // Tomme poster (radvalget tok alt) faller bort.
  const alle = Array.from(poster.values()).filter(
    (p) => Object.keys(p.timer).length > 0 || Object.keys(p.tillegg).length > 0 || p.utlegg !== null || p.maskiner.length > 0,
  );

  // B128: fast nummer pr. ansatt etter første forekomst (dato, så navn).
  const ansattNr = new Map<string, number>();
  for (const p of [...alle].sort((a, b) => a.dato.localeCompare(b.dato) || a.ansattNavn.localeCompare(b.ansattNavn, "nb"))) {
    if (!ansattNr.has(p.ansattId)) ansattNr.set(p.ansattId, ansattNr.size + 1);
  }

  const prosjektNavn = unik(alle.map((p) => p.prosjekt)).sort((a, b) => a.localeCompare(b, "nb"));
  const totalt = tomSum();
  const maskinSum = new Map<string, number>();
  let nr = 0;
  const prosjekter: FakturaProsjekt[] = prosjektNavn.map((navn) => {
    const sum = tomSum();
    const rader = alle
      .filter((p) => p.prosjekt === navn)
      .sort(
        (a, b) =>
          a.dato.localeCompare(b.dato) ||
          a.ansattNavn.localeCompare(b.ansattNavn, "nb") ||
          ([...a.fra].sort()[0] ?? "").localeCompare([...b.fra].sort()[0] ?? ""),
      );
    const ut = rader.map((p): FakturaPost => {
      nr += 1;
      for (const [k, v] of Object.entries(p.timer)) { legg(sum.timer, k, v); legg(totalt.timer, k, v); }
      for (const [k, v] of Object.entries(p.tillegg)) { legg(sum.tillegg, k, v); legg(totalt.tillegg, k, v); }
      for (const m of p.maskiner) {
        sum.maskintimer += m.timer;
        totalt.maskintimer += m.timer;
        maskinSum.set(m.navn, (maskinSum.get(m.navn) ?? 0) + m.timer);
      }
      if (p.utlegg !== null) { sum.utlegg += p.utlegg; totalt.utlegg += p.utlegg; }
      return tilPost(p, nr, ansattNr.get(p.ansattId) ?? 0);
    });
    return { prosjekt: navn, poster: ut, sum: rundSum(sum) };
  });

  // Del (b): de samme postene etter malens gruppering, nummerert på nytt i den rekkefølgen.
  const grupper = grupperPoster(alle, opts.gruppering ?? "prosjekt", ansattNr);

  const t = rundSum(totalt);
  return {
    lonnsarter,
    tillegg,
    harUtlegg,
    harMaskin: maskinSum.size > 0,
    detteFaktureres: {
      lonnsarter: lonnsarter.filter((n) => (t.timer[n] ?? 0) !== 0).map((navn) => ({ navn, timer: t.timer[navn]! })),
      maskiner: Array.from(maskinSum.entries())
        .sort(([a], [b]) => a.localeCompare(b, "nb"))
        .map(([navn, timer]) => ({ navn, timer: rund(timer) })),
      tillegg: tillegg.filter((n) => (t.tillegg[n] ?? 0) !== 0).map((navn) => ({ navn, antall: t.tillegg[navn]! })),
      utlegg: harUtlegg ? t.utlegg : null,
    },
    prosjekter,
    grupper,
    totalt: t,
    ikkeAttestertTimer: rund(grupper.reduce((s, x) => s + x.ikkeAttestertTimer, 0)),
  };
}

function tellStatus(p: Rå, status: string, timer: number): void {
  p.statuser.set(status, (p.statuser.get(status) ?? 0) + timer);
}

function tilPost(p: Rå, nr: number, ansattNummer: number): FakturaPost {
  const fra = p.tid.fra;
  const til = p.tid.til;
  const fordeling: StatusAndel[] = Array.from(p.statuser.entries())
    .map(([status, timer]) => ({ status, timer: rund(timer) }))
    .sort((a, b) => statusRang(a.status) - statusRang(b.status) || a.status.localeCompare(b.status));
  // Post uten mannskapslinje (bare maskin): maskinlinjenes laveste status.
  const status =
    fordeling[0]?.status ??
    [...p.maskiner].sort((a, b) => statusRang(a.status) - statusRang(b.status))[0]?.status ??
    "draft";
  return {
    nr,
    dato: p.dato,
    ansattNavn: p.ansattNavn,
    ansattNummer,
    prosjekt: p.prosjekt,
    underprosjekt: p.underprosjekt,
    aktivitet: unik(p.aktiviteter).join(" · ") || null,
    fraTid: fra,
    tilTid: til,
    timer: rundRecord(p.timer),
    timerTotal: Object.keys(p.timer).length > 0 ? rund(sumAv(p.timer)) : null,
    tillegg: rundRecord(p.tillegg),
    utlegg: p.utlegg === null ? null : rund(p.utlegg),
    beskrivelse: unik(p.beskrivelser).join(" · ") || null,
    maskiner: p.maskiner.map((m) => ({ navn: m.navn, timer: rund(m.timer), status: m.status })),
    ansattnr: p.ansattnr,
    byggeplass: p.byggeplass,
    ...p.numre,
    status,
    statusFordeling: fordeling,
  };
}

const forsteFra = (p: Rå) => [...p.fra].sort()[0] ?? "";

/** Del (b): gruppering etter malen. Prosjekt og ansatt sorteres på navn; «ingen» er én gruppe. */
function grupperPoster(alle: Rå[], gruppering: Gruppering, ansattNr: Map<string, number>): FakturaGruppe[] {
  const nokkel = (p: Rå) => (gruppering === "prosjekt" ? p.prosjekt : gruppering === "ansatt" ? p.ansattId : "");
  const navnFor = new Map<string, string>();
  for (const p of alle) navnFor.set(nokkel(p), gruppering === "prosjekt" ? p.prosjekt : gruppering === "ansatt" ? p.ansattNavn : "");
  const gruppeNokler = Array.from(navnFor.keys()).sort(
    (a, b) => navnFor.get(a)!.localeCompare(navnFor.get(b)!, "nb") || a.localeCompare(b),
  );
  let nr = 0;
  return gruppeNokler.map((gn) => {
    const rader = alle
      .filter((p) => nokkel(p) === gn)
      .sort(
        (a, b) =>
          a.dato.localeCompare(b.dato) ||
          (gruppering === "ansatt"
            ? a.prosjekt.localeCompare(b.prosjekt, "nb")
            : a.ansattNavn.localeCompare(b.ansattNavn, "nb")) ||
          forsteFra(a).localeCompare(forsteFra(b)),
      );
    const sum = tomSum();
    let ikkeAttestert = 0;
    const poster = rader.map((p) => {
      nr += 1;
      for (const [k, v] of Object.entries(p.timer)) legg(sum.timer, k, v);
      for (const [k, v] of Object.entries(p.tillegg)) legg(sum.tillegg, k, v);
      for (const m of p.maskiner) sum.maskintimer += m.timer;
      if (p.utlegg !== null) sum.utlegg += p.utlegg;
      for (const [status, timer] of p.statuser) if (!erAttestertStatus(status)) ikkeAttestert += timer;
      return tilPost(p, nr, ansattNr.get(p.ansattId) ?? 0);
    });
    return { navn: navnFor.get(gn)!, poster, sum: rundSum(sum), ikkeAttestertTimer: rund(ikkeAttestert) };
  });
}

function rundRecord(r: Record<string, number>): Record<string, number> {
  return Object.fromEntries(Object.entries(r).map(([k, v]) => [k, rund(v)]));
}
function rundSum(s: FakturaSum): FakturaSum {
  return { timer: rundRecord(s.timer), timerTotal: rund(sumAv(s.timer)), maskintimer: rund(s.maskintimer), tillegg: rundRecord(s.tillegg), utlegg: rund(s.utlegg) };
}

/** Oppsettene for fakturagrunnlaget (B127). «dagbilag» (B) er vedtatt, ikke bygget. */
export const FAKTURA_OPPSETT = ["poster", "dagbilag", "linjer"] as const;
export type FakturaOppsett = (typeof FAKTURA_OPPSETT)[number];
/** Oppsettene som kan velges nå. */
export const FAKTURA_OPPSETT_BYGGET: readonly FakturaOppsett[] = ["poster", "linjer"];

/**
 * Skal eksporten bruke kundens faste Poster-form (fakturagrunnlaget)? Mottaker «ekstern» med oppsett «poster».
 * Oppsett «linjer» (C) gir linjetabellen for begge mottakere (`brukerLinjer`). En mal uten feltet leses som
 * «poster»; et oppsett som ikke er bygget ennå (dagbilag), faller også tilbake til «poster».
 */
export function brukerFakturaPoster(cfg: { mottaker?: "intern" | "ekstern"; oppsett?: FakturaOppsett }): boolean {
  return cfg.mottaker === "ekstern" && !brukerLinjer(cfg);
}

/** Oppsett «Linjer» (C, ordre 2026-12-12): gjelder alle mottakere (vedtak § Rapportsiden pkt 3). */
export function brukerLinjer(cfg: { oppsett?: FakturaOppsett }): boolean {
  return cfg.oppsett === "linjer";
}

/**
 * Fra–til over flere linjer (postens fra–til og dagssummens Fra/Til, Kenneth 2026-12-16): tidligste start,
 * og slutten som ligger senest — en linje over midnatt (til < fra) slutter til + 24 t.
 */
export type DagTid = { fra: string | null; til: string | null; slutt: number };

function minutter(kl: string): number {
  const [t, m] = kl.split(":").map(Number);
  return (t ?? 0) * 60 + (m ?? 0);
}

export const nyDagTid = (): DagTid => ({ fra: null, til: null, slutt: -1 });

export function utvidDagTid(d: DagTid, fra: string | null | undefined, til: string | null | undefined): void {
  if (fra && (!d.fra || fra < d.fra)) d.fra = fra;
  if (til) {
    const slutt = minutter(til) + (fra && til < fra ? 1440 : 0);
    if (slutt > d.slutt) {
      d.slutt = slutt;
      d.til = til;
    }
  }
}

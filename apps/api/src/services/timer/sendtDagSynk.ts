/**
 * Sendt dag er sperret ved synk (Kenneth 2026-12-06): «Synk fra telefonen håndhever ikke de kravene
 * web har. Den kan også skrive på en sendt dag. -> sperr sendt dag på mobil -> kan gjenåpne dersom
 * timene ikke allerede er attestert -> samme på web.»
 *
 * Web lar ikke eieren skrive på en sendt dag (`erRedigerbar` = kladd og returnert). Synken skriver
 * derfor ingenting på en sendt dag. Den sammenligner bare det telefonen sender med serverens rader:
 * - lik sending (svaret gikk tapt, telefonen sender igjen) → ingen endring (`ok`);
 * - ny, endret eller slettet linje → avvisning, linja blir liggende på telefonen til dagen gjenåpnes;
 * - rader bare serveren har (attestanten la til, c2b) røres ikke og gir ingen avvisning.
 * Felt serveren selv normaliserer (pause, byggeplass, underprosjekt, kort-id) sammenlignes ikke, så
 * serveren aldri avviser sin egen normalisering.
 */

type Tall = number | string | { toString(): string } | null | undefined;

export type SendtDagServerRader = {
  timer: { id: string; lonnsartId: string; timer: Tall; fraTid: string | null; tilTid: string | null }[];
  tillegg: { id: string; tilleggId: string; antall: Tall }[];
  maskiner: { id: string; vehicleId: string; timer: Tall }[];
  utlegg: { id: string; expenseCategoryId: string; belop: Tall }[];
};

type RadVersjon = { endretLokalt?: boolean; serverVersjon?: string | null };

export type SendtDagLokal = {
  timer: ({ id: string; lonnsartId: string; timer: number; fraTid?: string | null; tilTid?: string | null } & RadVersjon)[];
  tillegg: { id: string; tilleggId: string; antall: number }[];
  maskiner: { id: string; vehicleId: string; timer: number }[];
  utlegg: { id: string; expenseCategoryId: string; belop?: number | null }[];
  slettedeIder?: {
    timer: string[];
    tillegg: string[];
    maskiner: string[];
    utlegg: string[];
    /** V19.9.1: timer-slettinger med versjon (nyere app). */
    timerVersjoner?: { id: string }[];
  };
};

export type SendtDagEndring = {
  /** «hode»: `id` er feltnavnet (GATE N2 vilkår 2). */
  type: "timer" | "tillegg" | "maskin" | "utlegg" | "hode";
  id: string;
  slag: "ny" | "endret" | "slettet";
};

const tall = (v: Tall): number | null => (v === null || v === undefined ? null : Number(v.toString()));
const likTall = (a: Tall, b: Tall) => {
  const x = tall(a);
  const y = tall(b);
  return x === null || y === null ? x === y : Math.abs(x - y) < 1e-6;
};
const likTekst = (a: string | null | undefined, b: string | null | undefined) => (a ?? null) === (b ?? null);

/** Første linje telefonen prøver å legge til, endre eller slette på en sendt dag — eller null. */
export function sendtDagEndring(lokal: SendtDagLokal, server: SendtDagServerRader): SendtDagEndring | null {
  const sjekk = <L extends { id: string }, S extends { id: string }>(
    type: SendtDagEndring["type"],
    lokale: readonly L[],
    serverRader: readonly S[],
    lik: (l: L, s: S) => boolean,
    urort: (l: L) => boolean = () => false,
  ): SendtDagEndring | null => {
    const paaServer = new Map(serverRader.map((s) => [s.id, s]));
    for (const l of lokale) {
      const s = paaServer.get(l.id);
      // En rad telefonen ikke har rørt (V19.9: versjon + endretLokalt false) og som er borte på
      // serveren, er slettet der (O26) — den gjenoppstår ikke og er ingen endring fra telefonen.
      if (!s) {
        if (urort(l)) continue;
        return { type, id: l.id, slag: "ny" };
      }
      if (!lik(l, s)) return { type, id: l.id, slag: "endret" };
    }
    return null;
  };
  const slettet = (type: SendtDagEndring["type"], ider: readonly string[] | undefined, serverRader: readonly { id: string }[]) => {
    const paaServer = new Set(serverRader.map((s) => s.id));
    const id = (ider ?? []).find((i) => paaServer.has(i));
    return id ? ({ type, id, slag: "slettet" } as const) : null;
  };
  return (
    sjekk(
      "timer",
      lokal.timer,
      server.timer,
      (l, s) =>
        l.lonnsartId === s.lonnsartId &&
        likTall(l.timer, s.timer) &&
        likTekst(l.fraTid, s.fraTid) &&
        likTekst(l.tilTid, s.tilTid),
      (l) => l.endretLokalt === false && !!l.serverVersjon,
    ) ??
    sjekk("tillegg", lokal.tillegg, server.tillegg, (l, s) => l.tilleggId === s.tilleggId && likTall(l.antall, s.antall)) ??
    sjekk("maskin", lokal.maskiner, server.maskiner, (l, s) => l.vehicleId === s.vehicleId && likTall(l.timer, s.timer)) ??
    sjekk(
      "utlegg",
      lokal.utlegg,
      server.utlegg,
      (l, s) => l.expenseCategoryId === s.expenseCategoryId && likTall(l.belop, s.belop),
    ) ??
    slettet(
      "timer",
      [...(lokal.slettedeIder?.timer ?? []), ...(lokal.slettedeIder?.timerVersjoner ?? []).map((v) => v.id)],
      server.timer,
    ) ??
    slettet("tillegg", lokal.slettedeIder?.tillegg, server.tillegg) ??
    slettet("maskin", lokal.slettedeIder?.maskiner, server.maskiner) ??
    slettet("utlegg", lokal.slettedeIder?.utlegg, server.utlegg)
  );
}

type LeseKlient = {
  sheetTimer: { findMany(a: object): Promise<SendtDagServerRader["timer"]> };
  sheetTillegg: { findMany(a: object): Promise<SendtDagServerRader["tillegg"]> };
  sheetMachine: { findMany(a: object): Promise<SendtDagServerRader["maskiner"]> };
  sheetUtlegg: { findMany(a: object): Promise<SendtDagServerRader["utlegg"]> };
};

/** Serverens rader på dagen, med feltene `sendtDagEndring` sammenligner. */
export async function lesSendtDagRader(prismaTimer: LeseKlient, sheetId: string): Promise<SendtDagServerRader> {
  const [timer, tillegg, maskiner, utlegg] = await Promise.all([
    prismaTimer.sheetTimer.findMany({
      where: { sheetId },
      select: { id: true, lonnsartId: true, timer: true, fraTid: true, tilTid: true },
    }),
    prismaTimer.sheetTillegg.findMany({ where: { sheetId }, select: { id: true, tilleggId: true, antall: true } }),
    prismaTimer.sheetMachine.findMany({ where: { sheetId }, select: { id: true, vehicleId: true, timer: true } }),
    prismaTimer.sheetUtlegg.findMany({ where: { sheetId }, select: { id: true, expenseCategoryId: true, belop: true } }),
  ]);
  return { timer, tillegg, maskiner, utlegg };
}

/** Dagens hode slik serveren har det (`DailySheet`). */
export type SendtDagServerHode = {
  aktivitetId: string | null;
  avdelingId: string | null;
  beskrivelse: string | null;
  startAt: Date | null;
  endAt: Date | null;
  pauseMin: number;
};

/** Hodet telefonen sender (`syncBatch`-input). */
export type SendtDagLokaltHode = {
  aktivitetId: string;
  avdelingId?: string | null;
  beskrivelse?: string | null;
  startAt?: string | null;
  endAt?: string | null;
  pauseMin: number;
};

const tidspunkt = (v: string | Date | null | undefined): number | null =>
  v === null || v === undefined || v === "" ? null : new Date(v).getTime();
const tekstEllerNull = (v: string | null | undefined) => (v === undefined || v === "" ? null : v);

/**
 * GATE N2 vilkår 2: hodet på en sendt dag. Før ble et endret hode (beskrivelse, pause, tider,
 * aktivitet, avdeling) stille forkastet: synken svarte `ok` og skrev ingenting. Nå er et endret hode
 * en endring som en linje, og avvises med `sendtDagLaast`. Byggeplass er ikke med: serveren
 * normaliserer den (se toppen av fila). Tom tekst og manglende verdi er det samme.
 */
export function sendtDagHodeEndring(lokal: SendtDagLokaltHode, server: SendtDagServerHode): SendtDagEndring | null {
  const endret = (felt: string): SendtDagEndring => ({ type: "hode", id: felt, slag: "endret" });
  if (lokal.aktivitetId !== server.aktivitetId) return endret("aktivitetId");
  if (tekstEllerNull(lokal.avdelingId) !== tekstEllerNull(server.avdelingId)) return endret("avdelingId");
  if (tekstEllerNull(lokal.beskrivelse) !== tekstEllerNull(server.beskrivelse)) return endret("beskrivelse");
  if (tidspunkt(lokal.startAt) !== tidspunkt(server.startAt)) return endret("startAt");
  if (tidspunkt(lokal.endAt) !== tidspunkt(server.endAt)) return endret("endAt");
  if (lokal.pauseMin !== server.pauseMin) return endret("pauseMin");
  return null;
}

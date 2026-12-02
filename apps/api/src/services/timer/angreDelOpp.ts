/**
 * D2h (plan § 4.16 del H, Kenneth 2026-11-25): «↶ Angre del opp».
 *
 * Kort B som kom fra «Del opp» (`del_jobb` i aktivitetsloggen) kan slås sammen med kort A
 * igjen. Verdiene hentes fra historikken «Del opp» skrev (raden slik den var), ikke fra en sum.
 * Ett steg tilbake: bare siste deling i kjeden kan angres. Regelen her er ren (testes uten
 * database); lasting står i `lastAngreGrunnlag`, skrivingen i `dagsseddel.ts` (`angreDelJobb`).
 *
 * Nye `del_jobb`-poster har `kortIdA`, `kortIdB` og `fraSheetTimerId` for maskin og vare som ble
 * koblet om. Eldre poster kjennes på `delt`/`tilB`: kort A fra historikken, kort B fra radene.
 */
import type { Context } from "../../trpc/context";

export type AngreFeil = "manglerB" | "manglerA" | "venter" | "rettet" | "annetKort";

/** Tekstene serveren avviser med (vises i kortet). */
export const ANGRE_FEILTEKST: Record<AngreFeil, string> = {
  manglerB: "Kortet finnes ikke på dagsseddelen. Last siden på nytt.",
  manglerA: "Kort A finnes ikke på dagsseddelen. Last siden på nytt.",
  venter: "Delingen kan bare angres når alle linjene i begge kortene venter på attestering. Gjenåpne linjene først.",
  rettet: "Kort A eller B er rettet etter delingen (fra–til, pause, timer eller lønnsart). Delingen kan ikke angres. Rett linjene tilbake først.",
  annetKort: "Kort B har linjer fra et annet kort. Flytt dem tilbake først.",
};

export const ANGRE_IKKE_SISTE = "Kort B er delt videre. Angre den siste delingen først.";
export const ANGRE_IKKE_DELT = "Kortet kom ikke fra «Del opp». Last siden på nytt.";

export type Omkobling = { id: string; fraSheetTimerId: string | null };

export interface DelOppOpphav {
  postId: string;
  ved: Date;
  kortIdA: string;
  kortIdB: string;
  delt: string[];
  tilB: string[];
  maskinDelt: { id: string; timerA: number; timerB: number; nyId: string | null }[];
  /** Maskin koblet om til en rad i A. `fraSheetTimerId` null = eldre post (ukjent). */
  maskinOmkoblet: Omkobling[];
  vareOmkoblet: Omkobling[];
  /** Runde 23 funn 10: tillegg og utlegg koblet om til en rad i A ved delingen (eldre poster: tom). */
  tilleggOmkoblet: Omkobling[];
  utleggOmkoblet: Omkobling[];
  etterPrRad: Record<string, Record<string, unknown>>;
  /** Runde 23 funn 6: hvem som delte (`actorUserId`; eldre test-poster: ukjent). */
  av?: string | null;
}

export type LoggPost = { id: string; action: string; payload: unknown; createdAt: Date; actorUserId?: string | null };
export type HistorikkPost = { radType: string; originalRadId: string; snapshot: unknown; erstattetVed: Date };

export type TimerTilstand = {
  id: string;
  kortId: string | null;
  parentRadId: string | null;
  attestertStatus: string | null;
  erReise: boolean;
  /** Arbeidstid-reise (`erReise` false): flyttes som reise (RETUR 2026-12-01 punkt 4). */
  arbeidReiseRetning?: string | null;
  projectId: string | null;
  lonnsartId: string | null;
  fraTid: string | null;
  tilTid: string | null;
  timer: unknown;
  pauseMin: number | null;
};
export type MaskinTilstand = { id: string; kortId: string | null; attestertStatus: string | null; timer: unknown };
export type LinjeTilstand = { id: string; kortId: string | null; venter: boolean };
export type VareTilstand = LinjeTilstand & { antall: number };

export interface AngreTilstand {
  timer: TimerTilstand[];
  tillegg: (LinjeTilstand & { attestertStatus: string | null })[];
  maskiner: MaskinTilstand[];
  utlegg: LinjeTilstand[];
  varer: VareTilstand[];
}

export type FlyttPost = {
  radType: "maskin" | "tillegg" | "utlegg" | "reise" | "vare";
  radId: string;
  nyId: string | null;
  fraKortId: string | null;
  tilKortId: string;
  ved: Date;
  /** Delvis flytt: mengden som gikk til `nyId` (vare/tillegg antall, maskin timer). */
  mengde: number | null;
  /** Koblingen linja hadde før flyttet (null = ukoblet eller eldre post). */
  fraSheetTimerId: string | null;
};

export type InnFlyttet = {
  radType: FlyttPost["radType"];
  id: string;
  /** Delvis flyttet (vare, tillegg, maskin): kilden i A som mengden legges tilbake på. */
  slaaSammenMed: string | null;
  fraSheetTimerId: string | null;
};

export interface AngrePlan {
  /** Del B av hver delte timerrad (slettes; del A får verdiene fra historikken). */
  bDeler: string[];
  /** Linjer flyttet fra A til B etter delingen — tilbake til A. */
  innFlyttet: InnFlyttet[];
}

const streng = (v: unknown): string | null => (typeof v === "string" && v.length > 0 ? v : null);
const strenger = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
const tall = (v: unknown): number => Number(v ?? 0);

function omkoblinger(v: unknown): Omkobling[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((x): Omkobling[] => {
    if (typeof x === "string") return [{ id: x, fraSheetTimerId: null }];
    const o = x as Record<string, unknown> | null;
    const id = streng(o?.id);
    return id ? [{ id, fraSheetTimerId: streng(o?.fraSheetTimerId) }] : [];
  });
}

/** Raden slik den var da «Del opp» ble lagret: siste historikkpost før loggposten. */
export function snapshotFoer(
  historikk: readonly HistorikkPost[],
  radType: string,
  id: string,
  ved: Date,
): Record<string, unknown> | null {
  const treff = historikk
    .filter((h) => h.radType === radType && h.originalRadId === id && h.erstattetVed.getTime() <= ved.getTime())
    .sort((a, b) => b.erstattetVed.getTime() - a.erstattetVed.getTime())[0];
  return treff ? ((treff.snapshot ?? {}) as Record<string, unknown>) : null;
}

/**
 * Runde 23 funn 2: raden slik den var før første endring etter «Del opp» (første historikkpost
 * etter loggposten). For en reise flyttet til B etter delingen er det flyttingens snapshot.
 */
export function snapshotEtter(
  historikk: readonly HistorikkPost[],
  radType: string,
  id: string,
  ved: Date,
): Record<string, unknown> | null {
  const treff = historikk
    .filter((h) => h.radType === radType && h.originalRadId === id && h.erstattetVed.getTime() >= ved.getTime())
    .sort((a, b) => a.erstattetVed.getTime() - b.erstattetVed.getTime())[0];
  return treff ? ((treff.snapshot ?? {}) as Record<string, unknown>) : null;
}

/**
 * Runde 23 funn 2 (Kenneth 2026-12-01: «angre fører dagen tilbake til tilstanden før «Del opp»,
 * også reisetider som ble endret som følge av delingen/prosjektbyttet»): reisens tider fra et
 * snapshot. Tom for en rad som ikke er reise (reisetid eller arbeidstid merket som reise).
 */
export function reiseTiderFra(s: Record<string, unknown> | null): {
  fraTid?: string | null;
  tilTid?: string | null;
  timer?: string;
  pauseMin?: number;
  reiseKjoretidMin?: number | null;
} {
  if (!s || !(s.erReise === true || (typeof s.arbeidReiseRetning === "string" && s.arbeidReiseRetning !== ""))) return {};
  const str = (x: unknown) => (typeof x === "string" ? x : null);
  return {
    fraTid: str(s.fraTid),
    tilTid: str(s.tilTid),
    timer: String(s.timer ?? 0),
    pauseMin: Number(s.pauseMin ?? 0),
    ...("reiseKjoretidMin" in s ? { reiseKjoretidMin: s.reiseKjoretidMin == null ? null : Number(s.reiseKjoretidMin) } : {}),
  };
}

/**
 * Runde 22 (c1): «jobb.sted-flyttet» (prosjekt- eller byggeplassbytte, `flyttJobbTilSted`) gir
 * kortet ny kort-id. Kort-id-en en post nevner, følges gjennom byttene som kom ETTER posten, så
 * paret og «Angre del opp» følger kortet (Kenneth: paret beholdes som par).
 */
export function kortIdNaa(poster: readonly LoggPost[]): (kortId: string, etter: Date) => string {
  const bytter = poster
    .filter((p) => p.action === "jobb.sted-flyttet")
    .flatMap((p) => {
      const pl = (p.payload ?? {}) as Record<string, unknown>;
      const fra = streng(pl.fraKortId);
      const til = streng(pl.kortId);
      return fra && til && fra !== til ? [{ fra, til, ved: p.createdAt.getTime() }] : [];
    })
    .sort((a, b) => a.ved - b.ved);
  return (kortId, etter) => {
    let k = kortId;
    for (const b of bytter) if (b.ved >= etter.getTime() && b.fra === k) k = b.til;
    return k;
  };
}

/** «Del opp»-postene som ikke er angret, eldste først. */
export function delOppOpphav(
  poster: readonly LoggPost[],
  timer: readonly Pick<TimerTilstand, "id" | "kortId" | "parentRadId">[],
  historikk: readonly HistorikkPost[],
): DelOppOpphav[] {
  const angret = new Set(
    poster.filter((p) => p.action === "angre_del_jobb").map((p) => streng((p.payload as Record<string, unknown> | null)?.delJobbId)),
  );
  const ut: DelOppOpphav[] = [];
  const naa = kortIdNaa(poster);
  for (const p of [...poster].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())) {
    if (p.action !== "del_jobb" || angret.has(p.id)) continue;
    const pl = (p.payload ?? {}) as Record<string, unknown>;
    const delt = strenger(pl.delt);
    const tilB = strenger(pl.tilB);
    const etterPrRad = (pl.etterPrRad ?? {}) as Record<string, Record<string, unknown>>;
    const forsteSnap = [...delt, ...tilB].map((id) => snapshotFoer(historikk, "timer", id, p.createdAt)).find(Boolean);
    const kortIdAVed = streng(pl.kortIdA) ?? streng(forsteSnap?.kortId);
    if (!kortIdAVed) continue;
    const kortIdA = naa(kortIdAVed, p.createdAt);
    const kortIdBVed = streng(pl.kortIdB);
    const kortIdB =
      (kortIdBVed ? naa(kortIdBVed, p.createdAt) : null) ??
      timer.find((r) => tilB.includes(r.id))?.kortId ??
      timer.find((r) => r.parentRadId && delt.includes(r.parentRadId) && r.kortId !== kortIdA && r.id in etterPrRad)?.kortId ??
      null;
    if (!kortIdB) continue;
    const maskinDelt = (Array.isArray(pl.maskinDelt) ? pl.maskinDelt : []).flatMap((x) => {
      const o = x as Record<string, unknown> | null;
      const id = streng(o?.id);
      return id ? [{ id, timerA: tall(o?.timerA), timerB: tall(o?.timerB), nyId: streng(o?.nyId) }] : [];
    });
    ut.push({
      postId: p.id,
      ved: p.createdAt,
      kortIdA,
      kortIdB,
      delt,
      tilB,
      maskinDelt,
      maskinOmkoblet: omkoblinger(pl.maskinOmkoblet),
      vareOmkoblet: omkoblinger(pl.vareOmkoblet),
      tilleggOmkoblet: omkoblinger(pl.tilleggOmkoblet),
      utleggOmkoblet: omkoblinger(pl.utleggOmkoblet),
      etterPrRad,
      av: p.actorUserId ?? null,
    });
  }
  return ut;
}

/**
 * Ett steg tilbake: delingen som laget kort B, når verken A eller B er delt videre etterpå.
 * `null` med `delt: true` = B kom fra «Del opp», men er delt videre.
 */
export function finnAngreOpphav(
  alle: readonly DelOppOpphav[],
  kortIdB: string,
): { opphav: DelOppOpphav | null; deltVidere: boolean } {
  const o = [...alle].reverse().find((x) => x.kortIdB === kortIdB);
  if (!o) return { opphav: null, deltVidere: false };
  const senere = alle.some((q) => q.ved.getTime() > o.ved.getTime() && (q.kortIdA === o.kortIdA || q.kortIdA === o.kortIdB));
  return senere ? { opphav: null, deltVidere: true } : { opphav: o, deltVidere: false };
}

/** «→ Kort B»-postene (`flytt_linje`) etter delingen. */
export function flyttPoster(poster: readonly LoggPost[], etter: Date): FlyttPost[] {
  const naa = kortIdNaa(poster);
  return poster
    .filter((p) => p.action === "flytt_linje" && p.createdAt.getTime() >= etter.getTime())
    .flatMap((p): FlyttPost[] => {
      const pl = (p.payload ?? {}) as Record<string, unknown>;
      const radType = pl.radType as FlyttPost["radType"];
      const radId = streng(pl.radId);
      const tilKortId = streng(pl.tilKortId);
      if (!radId || !tilKortId || !["maskin", "tillegg", "utlegg", "reise", "vare"].includes(radType)) return [];
      const mengde = typeof pl.mengde === "number" ? pl.mengde : null;
      const fraKortId = streng(pl.fraKortId);
      return [{
        radType, radId, nyId: streng(pl.nyId), fraKortId: fraKortId ? naa(fraKortId, p.createdAt) : null,
        tilKortId: naa(tilKortId, p.createdAt), ved: p.createdAt,
        mengde, fraSheetTimerId: streng(pl.fraSheetTimerId),
      }];
    })
    .sort((a, b) => a.ved.getTime() - b.ved.getTime());
}

/** Sammenlignbar verdi: tall (også Decimal som streng) med to desimaler, ellers teksten. */
function norm(v: unknown): string | number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v.trim()) ? Number(v) : NaN;
  if (!Number.isNaN(n)) return Math.round(n * 100) / 100;
  return String(v);
}

const TIMER_FELT = ["fraTid", "tilTid", "pauseMin", "timer", "lonnsartId"] as const;

/** Raden har verdiene «Del opp» satte (B sitt underprosjekt teller ikke — det er det angringen fjerner). */
function urort(rad: Record<string, unknown> | undefined, etter: Record<string, unknown> | undefined, felt: readonly string[]): boolean {
  if (!rad || !etter) return false;
  return felt.every((f) => !(f in etter) || norm(rad[f]) === norm(etter[f]));
}

/**
 * Kan delingen angres, og hva skal skrives? Rekkefølgen på avvisningene: B finnes, A finnes,
 * alle linjene venter (knappen skjules), rettet etter delingen, linjer fra et tredje kort.
 */
export function vurderAngre(
  o: DelOppOpphav,
  t: AngreTilstand,
  flytt: readonly FlyttPost[],
  /** Når en linje venter. Attesteringen: «pending». Eieren på returnert dag: også «returnert». */
  linjeVenter: (status: string | null) => boolean = (s) => s === "pending",
): { feil: AngreFeil } | { plan: AngrePlan } {
  const A = o.kortIdA;
  const B = o.kortIdB;
  const iKort = (k: string | null) => k === A || k === B;
  const iB = (k: string | null) => k === B;
  const harB = [...t.timer, ...t.tillegg, ...t.maskiner, ...t.utlegg, ...t.varer].some((r) => iB(r.kortId));
  if (!harB) return { feil: "manglerB" };
  if (!t.timer.some((r) => r.kortId === A)) return { feil: "manglerA" };

  const venter =
    t.timer.filter((r) => iKort(r.kortId)).every((r) => linjeVenter(r.attestertStatus)) &&
    t.tillegg.filter((r) => iKort(r.kortId)).every((r) => linjeVenter(r.attestertStatus)) &&
    t.maskiner.filter((r) => iKort(r.kortId)).every((r) => linjeVenter(r.attestertStatus)) &&
    t.varer.filter((r) => iKort(r.kortId)).every((r) => r.venter);
  if (!venter) return { feil: "venter" };

  // Rettet etter delingen: radene «Del opp» skrev har ikke lenger verdiene den satte.
  const timerPr = new Map(t.timer.map((r) => [r.id, r]));
  const maskinPr = new Map(t.maskiner.map((r) => [r.id, r]));
  const bDeler: string[] = [];
  for (const d of o.delt) {
    const a = timerPr.get(d);
    if (!a || a.kortId !== A || !urort(a, o.etterPrRad[d], TIMER_FELT)) return { feil: "rettet" };
    const b = t.timer.filter((r) => r.parentRadId === d && r.kortId === B && r.id in o.etterPrRad);
    if (b.length !== 1 || !urort(b[0], o.etterPrRad[b[0]!.id], TIMER_FELT)) return { feil: "rettet" };
    bDeler.push(b[0]!.id);
  }
  for (const id of o.tilB) {
    const r = timerPr.get(id);
    if (!r || r.kortId !== B || !urort(r, o.etterPrRad[id], TIMER_FELT)) return { feil: "rettet" };
  }
  // En maskin delt av vinduet kan etterpå ha flyttet timer videre til B («flytt y enh»): de
  // timene kommer tilbake med angringen, så raden regnes som urørt med dem lagt til.
  const flyttetFra = new Map<string, number>();
  for (const f of flytt) {
    if (f.radType !== "maskin" || !f.nyId || f.mengde === null || f.fraKortId !== A) continue;
    if (!maskinPr.has(f.nyId)) continue;
    flyttetFra.set(f.radId, (flyttetFra.get(f.radId) ?? 0) + f.mengde);
  }
  const medFlyttet = (m: MaskinTilstand) =>
    flyttetFra.has(m.id) ? { ...m, timer: Number(m.timer) + flyttetFra.get(m.id)! } : m;
  for (const m of o.maskinDelt) {
    const a = maskinPr.get(m.id);
    if (!a || !iKort(a.kortId)) return { feil: "rettet" };
    if (!m.nyId) {
      if (!urort(medFlyttet(a), o.etterPrRad[m.id], ["timer"])) return { feil: "rettet" };
      continue;
    }
    // Runde 22 (c1), delt linje: timene kan være fordelt på nytt mellom A- og B-delen («A [x] · B y»),
    // og B-delen kan være slått inn i A. Angringen gir A timene fra før delingen og sletter B, så
    // det som teller er summen.
    const b = maskinPr.get(m.nyId);
    if (b && !iKort(b.kortId)) return { feil: "rettet" };
    const naaSum = Number(medFlyttet(a).timer) + (b ? Number(b.timer) : 0);
    const delSum = Number(o.etterPrRad[m.id]?.timer ?? NaN) + Number(o.etterPrRad[m.nyId]?.timer ?? NaN);
    if (norm(naaSum) !== norm(delSum)) return { feil: "rettet" };
  }

  // Linjene i B som ikke kom fra delingen: flyttet fra A etterpå (tilbake til A), ellers et tredje kort.
  // Vinduets maskindeling: begge delene skrives av angringen (A-delen kan ha tatt B-delens plass).
  const egne = new Set<string>([...bDeler, ...o.tilB, ...o.maskinDelt.flatMap((m) => (m.nyId ? [m.id, m.nyId] : [m.id]))]);
  const varePr = new Map(t.varer.map((v) => [v.id, v]));
  const tilleggPr = new Map(t.tillegg.map((r) => [r.id, r]));
  // Kilden en delvis flyttet linje slås sammen med: står i A, eller i B og kommer tilbake med
  // angringen (runde 22 c1: kilden flyttet helt til B etterpå), og venter. En linje «Del opp»
  // selv la i B (`egne`), slettes eller flyttes av angringen og er aldri kilden.
  const iAngring = (k: { id: string; kortId: string | null }) => k.kortId === A || (k.kortId === B && !egne.has(k.id));
  const kildeVenter = (radType: FlyttPost["radType"], id: string): boolean => {
    if (radType === "vare") { const k = varePr.get(id); return !!k && iAngring(k) && k.venter; }
    if (radType === "tillegg") { const k = tilleggPr.get(id); return !!k && iAngring(k) && linjeVenter(k.attestertStatus); }
    if (radType === "maskin") { const k = maskinPr.get(id); return !!k && iAngring(k) && linjeVenter(k.attestertStatus); }
    return false;
  };
  const innFlyttet: InnFlyttet[] = [];
  const iBUtenEgne: { radType: FlyttPost["radType"] | "timer"; id: string }[] = [
    ...t.timer.filter((r) => iB(r.kortId)).map((r) => ({ radType: r.erReise || r.arbeidReiseRetning ? ("reise" as const) : ("timer" as const), id: r.id })),
    ...t.tillegg.filter((r) => iB(r.kortId)).map((r) => ({ radType: "tillegg" as const, id: r.id })),
    ...t.maskiner.filter((r) => iB(r.kortId)).map((r) => ({ radType: "maskin" as const, id: r.id })),
    ...t.utlegg.filter((r) => iB(r.kortId)).map((r) => ({ radType: "utlegg" as const, id: r.id })),
    ...t.varer.filter((r) => iB(r.kortId)).map((r) => ({ radType: "vare" as const, id: r.id })),
  ].filter((l) => !egne.has(l.id));
  for (const l of iBUtenEgne) {
    if (l.radType === "timer") return { feil: "annetKort" };
    const inn = [...flytt].reverse().find((f) => f.tilKortId === B && f.radType === l.radType && (f.radId === l.id || f.nyId === l.id));
    if (!inn || inn.fraKortId !== A) return { feil: "annetKort" };
    // Delt med mengde (vare, tillegg, maskin): den nye linja slås sammen med kilden når kilden
    // står i A og venter (Kenneth 2026-11-30: angre legger mengden tilbake på linja den kom fra).
    const slaaSammenMed = inn.nyId === l.id && kildeVenter(l.radType, inn.radId) ? inn.radId : null;
    innFlyttet.push({ radType: l.radType, id: l.id, slaaSammenMed, fraSheetTimerId: inn.fraSheetTimerId });
  }
  // Runde 22 c1 (hull: «Tillegg slås ikke sammen igjen ved Angre»): begge halvdelene av en delvis
  // flyttet linje står alt i A (den nye flyttet tilbake hel). Angringen slår dem sammen på kilden.
  const flyttetInn = new Set(innFlyttet.map((l) => l.id));
  const iA = (radType: FlyttPost["radType"], id: string) =>
    (radType === "vare" ? varePr.get(id) : radType === "tillegg" ? tilleggPr.get(id) : radType === "maskin" ? maskinPr.get(id) : undefined)?.kortId === A;
  for (const f of flytt) {
    if (!f.nyId || f.mengde === null || f.fraKortId !== A || f.tilKortId !== B) continue;
    if (f.radType !== "vare" && f.radType !== "tillegg" && f.radType !== "maskin") continue;
    if (flyttetInn.has(f.nyId) || !iA(f.radType, f.nyId) || !kildeVenter(f.radType, f.radId) || !iA(f.radType, f.radId)) continue;
    if (!kildeVenter(f.radType, f.nyId)) continue;
    innFlyttet.push({ radType: f.radType, id: f.nyId, slaaSammenMed: f.radId, fraSheetTimerId: null });
    flyttetInn.add(f.nyId);
  }
  return { plan: { bDeler, innFlyttet } };
}

/** Feilene som skjuler knappen; de andre viser den og avvises først ved klikk (skissen, del 4). */
export const SKJULER_KNAPP: ReadonlySet<AngreFeil> = new Set(["manglerB", "manglerA", "venter"]);

export interface AngreGrunnlag {
  opphav: DelOppOpphav[];
  poster: LoggPost[];
  tilstand: AngreTilstand;
  historikk: HistorikkPost[];
}

type Klienter = Pick<Context, "prisma" | "prismaTimer" | "prismaVarelager">;

/**
 * Logg, rader og historikk for sedlene som har «Del opp». Sedler uten `del_jobb` får ingen
 * oppføring (ingen flere spørringer for dem).
 */
export async function lastAngreGrunnlag(k: Klienter, sheetIds: readonly string[]): Promise<Map<string, AngreGrunnlag>> {
  const ut = new Map<string, AngreGrunnlag>();
  if (sheetIds.length === 0) return ut;
  const logg = (await k.prisma.activity.findMany({
    where: { targetType: "DailySheet", targetId: { in: [...sheetIds] }, action: { in: ["del_jobb", "angre_del_jobb", "flytt_linje", "jobb.sted-flyttet"] } },
    select: { id: true, targetId: true, action: true, payload: true, createdAt: true, actorUserId: true },
    orderBy: { createdAt: "asc" },
  })) as (LoggPost & { targetId: string })[];
  // Runde 22 (c1): også sedler med delvis flyttede linjer (`flytt_linje` med `nyId`) — delt linje.
  const medDeling = [
    ...new Set(
      logg
        .filter((l) => l.action === "del_jobb" || (l.action === "flytt_linje" && !!streng((l.payload as Record<string, unknown> | null)?.nyId)))
        .map((l) => l.targetId),
    ),
  ];
  if (medDeling.length === 0) return ut;

  const ikkeErstattet = { attestertStatus: { not: "erstattet" } } as const;
  const [timer, tillegg, maskiner, utlegg, varer, historikk] = await Promise.all([
    k.prismaTimer.sheetTimer.findMany({
      where: { sheetId: { in: medDeling }, ...ikkeErstattet },
      select: {
        id: true, sheetId: true, kortId: true, parentRadId: true, attestertStatus: true, erReise: true, arbeidReiseRetning: true, projectId: true,
        lonnsartId: true, fraTid: true, tilTid: true, timer: true, pauseMin: true,
      },
    }),
    k.prismaTimer.sheetTillegg.findMany({ where: { sheetId: { in: medDeling }, ...ikkeErstattet }, select: { id: true, sheetId: true, kortId: true, attestertStatus: true } }),
    k.prismaTimer.sheetMachine.findMany({ where: { sheetId: { in: medDeling }, ...ikkeErstattet }, select: { id: true, sheetId: true, kortId: true, attestertStatus: true, timer: true } }),
    k.prismaTimer.sheetUtlegg.findMany({ where: { sheetId: { in: medDeling } }, select: { id: true, sheetId: true, kortId: true } }),
    k.prismaVarelager.vareforbruk.findMany({
      where: { dagsseddelId: { in: medDeling } },
      select: { id: true, dagsseddelId: true, kortId: true, attestertSnapshot: true, antall: true },
    }),
    k.prismaTimer.sheetRadHistorikk.findMany({
      where: { sheetId: { in: medDeling }, radType: { in: ["timer", "maskin"] } },
      select: { radType: true, originalRadId: true, sheetId: true, snapshot: true, erstattetVed: true },
    }),
  ]);
  for (const sheetId of medDeling) {
    const poster = logg.filter((l) => l.targetId === sheetId);
    const tilstand: AngreTilstand = {
      timer: timer.filter((r) => r.sheetId === sheetId).map((r) => ({ ...r, timer: r.timer.toString() })),
      tillegg: tillegg.filter((r) => r.sheetId === sheetId).map((r) => ({ ...r, venter: r.attestertStatus === "pending" })),
      maskiner: maskiner.filter((r) => r.sheetId === sheetId).map((r) => ({ ...r, timer: r.timer?.toString() ?? null })),
      utlegg: utlegg.filter((r) => r.sheetId === sheetId).map((r) => ({ ...r, venter: true })),
      varer: varer
        .filter((v) => v.dagsseddelId === sheetId)
        .map((v) => ({ id: v.id, kortId: v.kortId, venter: v.attestertSnapshot === null, antall: Number(v.antall) })),
    };
    const hist = historikk.filter((h) => h.sheetId === sheetId);
    ut.set(sheetId, { opphav: delOppOpphav(poster, tilstand.timer, hist), poster, tilstand, historikk: hist });
  }
  return ut;
}

/** Et kortpar fra «Del opp»: A er jobben som var, B det nye kortet. */
export type DelOppPar = { kortIdA: string; kortIdB: string };

/**
 * Parene pr. sedel, lest fra loggen (`del_jobb` med `kortIdA`/`kortIdB`, ikke angret) — samme form
 * telefonen skal skrive (Kenneth 2026-11-30 «3 ja»). Et par vises bare når begge kortene har linjer.
 */
export function delOppParFra(g: AngreGrunnlag): DelOppPar[] {
  const t = g.tilstand;
  const kort = new Set(
    [...t.timer, ...t.tillegg, ...t.maskiner, ...t.utlegg, ...t.varer].map((r) => r.kortId).filter((x): x is string => !!x),
  );
  return g.opphav
    .filter((o) => kort.has(o.kortIdA) && kort.has(o.kortIdB))
    .map((o) => ({ kortIdA: o.kortIdA, kortIdB: o.kortIdB }));
}

/** Linjetypene med mengde som kan stå delt mellom to kort (vare/tillegg antall, maskinens timer). */
export type DeltLinjeType = "vare" | "tillegg" | "maskin";
/**
 * Runde 22 (c1), Kenneth 01.12 «delt linje ja»: en linje som er delt mellom to kort. `aId` er linja
 * som var (kilden), `bId` halvdelen som ble laget. Begge finnes og står i hvert sitt kort.
 */
export type DeltLinje = {
  radType: DeltLinjeType | "timer";
  aId: string;
  bId: string;
  /** Runde 23 funn 6: hvem som delte og når (loggposten som laget halvdelen). */
  av?: string | null;
  ved?: Date;
};

/**
 * De delte linjene pr. sedel, lest fra loggen uten ny kolonne: «flytt y enh» (`flytt_linje` med
 * `nyId`), maskinen «Del opp» delte (`del_jobb` `maskinDelt`) og timeraden «Del opp» delte (bare
 * merket «Delt», Kenneth steg 10: «markør som viser hvilke to rader som ble delt»). Vare har ingen `parentRadId`, så
 * loggen er den felles kilden. Et par der én halvdel er borte eller begge står i samme kort, er
 * ikke delt lenger.
 */
export function deltLinjerFra(g: AngreGrunnlag): DeltLinje[] {
  const t = g.tilstand;
  const kortFor = (radType: DeltLinje["radType"], id: string): string | null =>
    (radType === "vare" ? t.varer : radType === "tillegg" ? t.tillegg : radType === "timer" ? t.timer : t.maskiner).find((r) => r.id === id)?.kortId ?? null;
  const ut: DeltLinje[] = [];
  const sett = new Set<string>();
  const legg = (radType: DeltLinje["radType"], aId: string, bId: string, av: string | null | undefined, ved: Date) => {
    const ka = kortFor(radType, aId);
    const kb = kortFor(radType, bId);
    const n = `${radType}:${aId}:${bId}`;
    if (!ka || !kb || ka === kb || sett.has(n)) return;
    sett.add(n);
    ut.push({ radType, aId, bId, av: av ?? null, ved });
  };
  for (const o of g.opphav) {
    for (const d of o.delt) {
      const b = t.timer.find((r) => r.parentRadId === d && r.id in o.etterPrRad);
      if (b) legg("timer", d, b.id, o.av, o.ved);
    }
    for (const m of o.maskinDelt) if (m.nyId) legg("maskin", m.id, m.nyId, o.av, o.ved);
  }
  for (const p of g.poster) {
    if (p.action !== "flytt_linje") continue;
    const pl = (p.payload ?? {}) as Record<string, unknown>;
    const radType = pl.radType;
    const aId = streng(pl.radId);
    const bId = streng(pl.nyId);
    if ((radType === "vare" || radType === "tillegg" || radType === "maskin") && aId && bId) legg(radType, aId, bId, p.actorUserId, p.createdAt);
  }
  return ut;
}

/** De delte linjene slik klienten får dem (uten hvem som delte — det går i `deltAv`). */
export const deltLinjerUt = (d: readonly DeltLinje[]) => d.map(({ radType, aId, bId }) => ({ radType, aId, bId }));

/** Runde 23 funn 6: merket «Delt av {navn} {tid}» pr. linje (`${radType}:${id}`, begge halvdelene). */
export type DeltAvPrRad = Record<string, { avNavn: string | null; ved: Date }>;

/**
 * Runde 23 funn 6 (Kenneth 01.12: arbeideren ser delingen som «Delt av {navn} {tid}» på begge
 * kortene): de delte linjene en annen enn eieren delte, med navnet (aldri e-post). Eierens egne
 * delinger gir ikke merke (som «Korrigert av» og «Lagt til av»).
 */
export async function deltAvFor(
  prisma: Pick<Context["prisma"], "user">,
  delt: readonly DeltLinje[],
  eierId: string,
): Promise<DeltAvPrRad> {
  const andres = delt.filter((d) => d.ved && d.av !== eierId);
  const ider = [...new Set(andres.map((d) => d.av).filter((x): x is string => !!x))];
  const navn = new Map<string, string | null>();
  if (ider.length > 0) {
    for (const b of await prisma.user.findMany({ where: { id: { in: ider } }, select: { id: true, name: true } })) navn.set(b.id, b.name?.trim() || null);
  }
  const ut: DeltAvPrRad = {};
  for (const d of andres) {
    const merke = { avNavn: d.av ? (navn.get(d.av) ?? null) : null, ved: d.ved! };
    for (const id of [d.aId, d.bId]) ut[`${d.radType}:${id}`] = merke;
  }
  return ut;
}

/** Den delte linja `id` står i, med halvdelen i `kortId` (ellers null). */
export function deltPartnerI(
  g: AngreGrunnlag | undefined,
  radType: DeltLinjeType,
  id: string,
  kortId: string,
): (DeltLinje & { partnerId: string }) | null {
  if (!g) return null;
  const kortFor = (x: string) =>
    (radType === "vare" ? g.tilstand.varer : radType === "tillegg" ? g.tilstand.tillegg : g.tilstand.maskiner).find((r) => r.id === x)?.kortId;
  for (const d of [...deltLinjerFra(g)].reverse()) {
    if (d.radType !== radType || (d.aId !== id && d.bId !== id)) continue;
    const partnerId = d.aId === id ? d.bId : d.aId;
    if (kortFor(partnerId) === kortId) return { ...d, partnerId };
  }
  return null;
}

/** Parene, de delte linjene og kortene med «↶ Angre del opp» pr. sedel — én lesing av loggen. */
export async function delOppKortInfo(
  k: Klienter,
  sheetIds: readonly string[],
  linjeVenter?: (status: string | null) => boolean,
): Promise<{ angre: Map<string, string[]>; par: Map<string, DelOppPar[]>; delt: Map<string, DeltLinje[]> }> {
  const grunnlag = await lastAngreGrunnlag(k, sheetIds);
  const par = new Map<string, DelOppPar[]>();
  const delt = new Map<string, DeltLinje[]>();
  for (const [sheetId, g] of grunnlag) {
    const p = delOppParFra(g);
    if (p.length > 0) par.set(sheetId, p);
    const d = deltLinjerFra(g);
    if (d.length > 0) delt.set(sheetId, d);
  }
  return { angre: angreKortFra(grunnlag, linjeVenter), par, delt };
}

/** Kort-id-ene som får «↶ Angre del opp» pr. sedel (lista og detaljen). */
export async function angreDelOppKort(
  k: Klienter,
  sheetIds: readonly string[],
  linjeVenter?: (status: string | null) => boolean,
): Promise<Map<string, string[]>> {
  return angreKortFra(await lastAngreGrunnlag(k, sheetIds), linjeVenter);
}

function angreKortFra(
  grunnlag: Map<string, AngreGrunnlag>,
  linjeVenter?: (status: string | null) => boolean,
): Map<string, string[]> {
  const ut = new Map<string, string[]>();
  for (const [sheetId, g] of grunnlag) {
    const kort = [...new Set(g.opphav.map((o) => o.kortIdB))].filter((b) => {
      const { opphav } = finnAngreOpphav(g.opphav, b);
      if (!opphav) return false;
      const v = vurderAngre(opphav, g.tilstand, flyttPoster(g.poster, opphav.ved), linjeVenter);
      return !("feil" in v && SKJULER_KNAPP.has(v.feil));
    });
    if (kort.length > 0) ut.set(sheetId, kort);
  }
  return ut;
}

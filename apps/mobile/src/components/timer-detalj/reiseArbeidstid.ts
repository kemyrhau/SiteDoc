import { finnKantFlytt, type KantFlytt } from "@sitedoc/shared";

/* ============================================================================
 *  Reise under terskel (Kenneth 2026-12-08): «Reisen blir en egen rad med merket «Reise», men føres
 *  som arbeidstid. Gjelder både web og telefon. Telefonen får et nytt felt lokalt.» · «Reisen starter
 *  kl. 07:00: 07:00–07:04, arbeid 07:04–15:00. Sum 7,5 t, alt inne i rammen.» · TILLEGG: hjemtur
 *  14:56–15:00, «samme regel gjelder begge veier».
 *
 *  Ren logikk (ingen RN/DB) så reglene kan testes uten simulator. Mobil følger web
 *  (`ReiseKort.tsx` `lagre()`: `arbeidReiseRetning` når raden ikke er reise; server `planleggKantFlytt`).
 * ============================================================================ */

export type ReiseKortValgType =
  | { type: "tur" }
  | { type: "retur" }
  | { type: "kontor" }
  | { type: "overforing"; retning: "ut" | "retur" };

/** Merket en arbeidstid-reise får. Reise (`erReise`) har aldri merket; uten spor heller ikke. */
export function arbeidReiseRetningFor(
  spor: { erReise: boolean } | null | undefined,
  valg: ReiseKortValgType,
): "ut" | "retur" | null {
  if (!spor || spor.erReise) return null;
  if (valg.type === "retur") return "retur";
  if (valg.type === "overforing") return valg.retning;
  return "ut";
}

/**
 * Raden vises med merket «Reise» (i reiselista) — reisetid ELLER arbeidstid-reise. Teller fortsatt
 * etter `erReise` i summene: arbeidstid-reisen er arbeid (`erReiseRadVisning` er urørt).
 */
export function erReiseMerket(
  r: { erReise?: boolean | null; arbeidReiseRetning?: string | null },
  erReiseVisning: boolean,
): boolean {
  return erReiseVisning || r.erReise === true || r.arbeidReiseRetning != null;
}

export type LokalKantRad = {
  id: string;
  fraTid: string | null;
  tilTid: string | null;
  erReise: boolean | null;
  arbeidReiseRetning: string | null;
  kortId: string | null;
  attestertStatus?: string | null;
  timer: number | null;
};

const DAG = "__dag";

/**
 * Jobbens kant som flyttes når en arbeidstid-reise legges inne i rammen. Jobben = dagens første
 * (tur) / siste (retur) arbeidsrad med tid; dens kort avgjør hvilke rader som er «jobben» (samme
 * regel som `finnKantFlytt`). Dagskort uten kort-id: alle rader uten id regnes som ett kort.
 * `utenRadId` = raden som redigeres (står ikke i veien for seg selv).
 */
export function lokalKantFlytt(a: {
  reise: { fraTid: string | null; tilTid: string | null };
  retning: "ut" | "retur";
  rader: readonly LokalKantRad[];
  utenRadId?: string | null;
}): { kortId: string | null; flytt: KantFlytt } | null {
  const rader = a.rader.filter((r) => r.id !== a.utenRadId);
  const jobb = rader.filter((r) => !r.erReise && r.arbeidReiseRetning == null && r.fraTid && r.tilTid);
  if (jobb.length === 0) return null;
  const kant =
    a.retning === "ut"
      ? [...jobb].sort((x, y) => x.fraTid!.localeCompare(y.fraTid!))[0]!
      : [...jobb].sort((x, y) => y.tilTid!.localeCompare(x.tilTid!))[0]!;
  const flytt = finnKantFlytt({
    reise: a.reise,
    retning: a.retning,
    kortId: kant.kortId ?? DAG,
    rader: rader.map((r) => ({
      id: r.id,
      fraTid: r.fraTid,
      tilTid: r.tilTid,
      erReise: r.erReise === true,
      arbeidReise: r.arbeidReiseRetning != null,
      kortId: r.kortId ?? DAG,
      attestertStatus: r.attestertStatus ?? null,
      timer: r.timer,
    })),
  });
  return flytt ? { kortId: kant.kortId, flytt } : null;
}

/**
 * RETUR 2 steg 2 (simulator 2026-12-08): en lagret reise byttet til Arbeidstid skal bære merket.
 * Vinduets merke vinner; mangler det, gjelder samme regel som serveren (`arbeidReiseRetningEtter`):
 * en reisetid-reise får retningen fra `reiseRetning` («retur» → «retur», ellers «ut»), en arbeidstid-
 * reise beholder sitt merke. Ny rad som er reise (`erReise`) har aldri merket.
 */
export function merkeVedLagring(
  ny: { reiseSpor: { erReise: boolean } | null | undefined; arbeidReiseRetning: "ut" | "retur" | null },
  gammel: { erReise?: boolean | null; reiseRetning?: string | null; arbeidReiseRetning?: string | null } | null,
): "ut" | "retur" | null {
  if (!ny.reiseSpor || ny.reiseSpor.erReise) return null;
  if (ny.arbeidReiseRetning) return ny.arbeidReiseRetning;
  if (!gammel) return null;
  if (gammel.erReise) return gammel.reiseRetning === "retur" ? "retur" : "ut";
  return gammel.arbeidReiseRetning === "ut" || gammel.arbeidReiseRetning === "retur" ? gammel.arbeidReiseRetning : null;
}

/**
 * FASIT Q2 (Kenneth 2026-12-08, «Ja»): «Tidene står som de er når du bytter. Eksempel: reise
 * 07:00–07:04 som arbeidstid byttes til reisetid → den blir stående 07:00–07:04, og jobben står på
 * 07:04. Arbeideren retter selv om han vil.» Byttet fryser tidene som vises: Start/Slutt settes som
 * rettet når de ikke alt er det; rettede tider står. Feltrekka (feltregelen) røres ikke.
 */
export function foresSomBytte<
  V extends { startTid: string | null; sluttTid: string | null; kategoriValg: "reisetid" | "arbeidstid" | null },
>(valg: V, vist: { fraTid: string | null; tilTid: string | null }, kategori: "reisetid" | "arbeidstid"): V {
  return {
    ...valg,
    kategoriValg: kategori,
    startTid: valg.startTid ?? vist.fraTid,
    sluttTid: valg.sluttTid ?? vist.tilTid,
  };
}

/**
 * Retningen jobbens kant flyttes etter når reisen lagres: arbeidstid-reisen etter merket, reisetid
 * etter sporets retning (ellers turens). FASIT Q2: en reisetid som står inne i jobben (07:00–07:04)
 * flytter jobben (07:04), som arbeidstid-veien. En reise før/etter jobben flytter ingenting
 * (`finnKantFlytt`).
 */
export function kantRetningFor(a: {
  arbeidReiseRetning: "ut" | "retur" | null;
  reiseSpor: { erReise: boolean; reiseRetning?: "ut" | "retur" | null } | null | undefined;
  retning?: "tur" | "retur" | null;
}): "ut" | "retur" | null {
  if (a.arbeidReiseRetning) return a.arbeidReiseRetning;
  if (!a.reiseSpor?.erReise) return null;
  return a.reiseSpor.reiseRetning ?? (a.retning === "retur" ? "retur" : a.retning === "tur" ? "ut" : null);
}

/**
 * Kontrollør RETUR / simulator steg 4 (2026-12-08), web pkt 17 / plan B4: en lagret reise (reisetid
 * eller arbeidstid-reise) åpnes i reisevinduet med «Føres som», ikke i «Rediger timer-rad». Unntak:
 * overføring (eget kort, lagres med periode) og attestert rad — de går som før til `TimerRadModal`.
 */
export function aapnesIReiseKort(r: {
  erReise: boolean;
  arbeidReiseRetning?: string | null;
  reiseKilde?: string | null;
  attestertStatus?: string | null;
}): boolean {
  if (r.reiseKilde === "overforing" || r.attestertStatus === "attestert") return false;
  return r.erReise || r.arbeidReiseRetning != null;
}

/** Startvalgene når en lagret reise åpnes i reisevinduet: tidene står, føringsmåten er radens. */
export function reiseKortStartFraRad(r: {
  erReise: boolean;
  arbeidReiseRetning?: string | null;
  reiseRetning?: string | null;
  fraTid: string | null;
  tilTid: string | null;
  byggeplassId?: string | null;
  externalCostObjectId?: string | null;
}): {
  retning: "tur" | "retur";
  startTid: string | null;
  sluttTid: string | null;
  kategoriValg: "reisetid" | "arbeidstid";
  byggeplassId: string | null;
  externalCostObjectId: string | null;
} {
  const retur = r.erReise ? r.reiseRetning === "retur" : r.arbeidReiseRetning === "retur";
  return {
    retning: retur ? "retur" : "tur",
    startTid: r.fraTid,
    sluttTid: r.tilTid,
    kategoriValg: r.erReise ? "reisetid" : "arbeidstid",
    byggeplassId: r.byggeplassId ?? null,
    externalCostObjectId: r.externalCostObjectId ?? null,
  };
}

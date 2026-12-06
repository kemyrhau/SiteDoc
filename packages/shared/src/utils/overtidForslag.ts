/**
 * V21 — overtidsforslag ved manuell føring (spec `timer-pause-en-kilde-spec.md` § 8).
 *
 * Når manuelle timer-rader passerer firmaets dagsnorm, foreslår rad-dialogen
 * (web + mobil) ÉN linje med ÉN knapp. Ingenting skrives automatisk — denne
 * helperen regner bare ut forslaget; lagringen går gjennom eksisterende stier.
 *
 * Regler (samme som auto-genereringen, én kilde i `lonnsregel.ts`):
 *   - kronologisk på `fraTid`: normaltid fylles før overtid
 *   - reise er ALDRI overtid og teller ikke mot normen (V1, LAG 2)
 *   - nivå + lønnsart via `klassifiserArbeidstid` + `velgOvertidLonnsart`
 *     (strukturert `overtidsnivaa`, aldri navn). Ingen lønnsart → ingen forslag
 *   - rader som alt står på en overtid-lønnsart får ikke forslag og fyller
 *     ikke normen: forslaget gjelder bare `sum − norm − alt ført som overtid`
 *     (ORDRE (29) a2, B3 / F-L1 i `prosjektkort-kortid-spec.md` — en tidlig
 *     overtidsrad ga før forslag om å gjøre normaltid etter den til overtid)
 *   - raden som krysser normen deles (to deler); rad som ligger helt etter
 *     normen får forslag om å bytte lønnsart alene (`normal: null`)
 *
 * Delingspunktet er `tilFraAntall` (invers av `effektiveTimerFraSpenn`), så hver
 * del er internt konsistent med pausevinduet — serverens PK4-sjekk
 * (`vurderRadTimer`) godtar begge delene. Radens matpause følger den delen
 * pausevinduet faktisk ligger i.
 */
import {
  klassifiserArbeidstid,
  velgOvertidLonnsart,
  type OvertidLonnsartKandidat,
} from "./lonnsregel";
import {
  effektiveTimerFraSpenn,
  hhmmTilMin,
  pauseOverlappMin,
  tilFraAntall,
} from "./pauseBeregning";

/** Én rad på dagen slik forslaget ser den (lagret rad eller dialogens verdier). */
export type OvertidForslagRad = {
  id: string;
  fraTid: string | null;
  tilTid: string | null;
  /** Radens matpause-bærer (0 når raden ikke bærer pausen). */
  pauseMin: number;
  erReise: boolean;
  /** Radens nåværende lønnsart sitt `overtidsnivaa` (null = normaltid). */
  overtidsnivaa: number | null;
};

export type OvertidForslagDel = {
  fraTid: string;
  tilTid: string;
  timer: number;
  pauseMin: number;
};

export type OvertidForslag<L> = {
  radId: string;
  /** Timer av raden som er over dagsnormen (= overtid-delens timer). */
  overTimer: number;
  overtidLonnsart: L;
  overtidsnivaa: number;
  /** null = hele raden er over normen → kun lønnsart byttes. */
  normal: OvertidForslagDel | null;
  overtid: OvertidForslagDel;
};

/**
 * R3 (runde 1 timer, Kenneth 2026-11-26 «overtid regnes ikke ut»): dagen går over normen,
 * men firmaet har ingen aktiv ordinær lønnsart med dette `overtidsnivaa`. Før ga det samme
 * tomme svar som «under normen». `radIder` = radene som ellers ville fått forslag.
 */
export type OvertidManglerArt = { nivaa: number; radIder: string[] };

export type OvertidVurdering<L> = {
  forslag: OvertidForslag<L>[];
  /** null = ingen overtid på dagen, eller forslag finnes. */
  manglerArt: OvertidManglerArt | null;
};

/**
 * Regn ut overtidsforslag for dagens rader. Returnerer ett forslag pr. berørt
 * rad (tom liste når normen ikke passeres, normen mangler eller firmaet ikke
 * har en overtid-lønnsart). `pauseFra` = pausepunktet: fast streng, eller pr. rad
 * (ORDRE 2026-11-13 — pausen ligger der summert arbeid passerer grensen, jf.
 * `pauseFraForRad`).
 */
export function foreslaOvertidSplitt<
  L extends OvertidLonnsartKandidat & { id: string },
>(
  rader: readonly OvertidForslagRad[],
  norm: number | null,
  lonnsarter: readonly L[],
  opts: { pauseFra: string | ((rad: OvertidForslagRad) => string); normKjent?: boolean },
): OvertidForslag<L>[] {
  return vurderOvertidSplitt(rader, norm, lonnsarter, opts).forslag;
}

/**
 * Som `foreslaOvertidSplitt`, men skiller «under normen» fra «over normen uten overtidsart»
 * (`manglerArt`). Samme regel og samme rader — forslaget er det samme.
 */
export function vurderOvertidSplitt<
  L extends OvertidLonnsartKandidat & { id: string },
>(
  rader: readonly OvertidForslagRad[],
  norm: number | null,
  lonnsarter: readonly L[],
  opts: {
    pauseFra: string | ((rad: OvertidForslagRad) => string);
    /** H1a (HO9): `norm` 0 er dagens kjente norm (helg/helligdag) → alt arbeid er over normen. */
    normKjent?: boolean;
  },
): OvertidVurdering<L> {
  const ingen: OvertidVurdering<L> = { forslag: [], manglerArt: null };
  if (norm == null) return ingen;
  const kjentNull = opts.normKjent === true && norm <= 0;
  if (norm <= 0 && !kjentNull) return ingen;
  const pauseFraFor = (rad: OvertidForslagRad): string =>
    typeof opts.pauseFra === "string" ? opts.pauseFra : opts.pauseFra(rad);

  const arbeid = rader
    .filter(
      (r): r is OvertidForslagRad & { fraTid: string; tilTid: string } =>
        !r.erReise && !!r.fraTid && !!r.tilTid,
    )
    .map((r) => {
      const fraMin = hhmmTilMin(r.fraTid);
      const tilMin = hhmmTilMin(r.tilTid);
      const pauseFra = pauseFraFor(r);
      const pauseFraMin = hhmmTilMin(pauseFra);
      const effMin =
        tilMin > fraMin
          ? tilMin -
            fraMin -
            pauseOverlappMin(fraMin, tilMin, pauseFraMin, r.pauseMin)
          : 0;
      return { rad: r, fraMin, tilMin, effMin, pauseFra, pauseFraMin };
    })
    .filter((r) => r.effMin > 0)
    .sort((a, b) => a.fraMin - b.fraMin);

  // B3 / F-L1: bare rader på normaltid fyller normen; overtidsrader er alt ført.
  const normalMin = arbeid
    .filter((r) => r.rad.overtidsnivaa == null)
    .reduce((s, r) => s + r.effMin, 0);
  const nivaa = klassifiserArbeidstid({
    arbeidstimer: normalMin / 60,
    dagsnorm: norm,
    normKjent: kjentNull,
  }).find((s) => s.overtidsnivaa != null)?.overtidsnivaa;
  if (nivaa == null) return ingen;
  const lonnsart = velgOvertidLonnsart([...lonnsarter], nivaa);

  const normMin = Math.max(0, Math.round(norm * 60));
  const forslag: OvertidForslag<L>[] = [];
  // R3: uten art regnes delingen likevel, så det er kjent hvilke rader som går over normen.
  const overRader: string[] = [];
  const leggTil = (f: Omit<OvertidForslag<L>, "overtidLonnsart">) => {
    overRader.push(f.radId);
    if (lonnsart) forslag.push({ ...f, overtidLonnsart: lonnsart });
  };
  let brukt = 0;
  for (const { rad, fraMin, tilMin, effMin, pauseFra, pauseFraMin } of arbeid) {
    if (rad.overtidsnivaa != null) continue;
    const foer = brukt;
    brukt += effMin;
    if (brukt <= normMin) continue;

    if (foer >= normMin) {
      const timer = effektiveTimerFraSpenn(
        rad.fraTid,
        rad.tilTid,
        pauseFra,
        rad.pauseMin,
      );
      leggTil({
        radId: rad.id,
        overTimer: timer,
        overtidsnivaa: nivaa,
        normal: null,
        overtid: {
          fraTid: rad.fraTid,
          tilTid: rad.tilTid,
          timer,
          pauseMin: rad.pauseMin,
        },
      });
      continue;
    }

    const splitt = tilFraAntall(
      rad.fraTid,
      (normMin - foer) / 60,
      pauseFra,
      rad.pauseMin,
    );
    const splittMin = hhmmTilMin(splitt);
    if (splittMin <= fraMin || splittMin >= tilMin) continue;
    const normalPause =
      pauseOverlappMin(fraMin, splittMin, pauseFraMin, rad.pauseMin) > 0
        ? rad.pauseMin
        : 0;
    const overtidPause =
      normalPause === 0 &&
      pauseOverlappMin(splittMin, tilMin, pauseFraMin, rad.pauseMin) > 0
        ? rad.pauseMin
        : 0;
    const overtidTimer = effektiveTimerFraSpenn(
      splitt,
      rad.tilTid,
      pauseFra,
      overtidPause,
    );
    if (overtidTimer <= 0) continue;
    leggTil({
      radId: rad.id,
      overTimer: overtidTimer,
      overtidsnivaa: nivaa,
      normal: {
        fraTid: rad.fraTid,
        tilTid: splitt,
        timer: effektiveTimerFraSpenn(rad.fraTid, splitt, pauseFra, normalPause),
        pauseMin: normalPause,
      },
      overtid: {
        fraTid: splitt,
        tilTid: rad.tilTid,
        timer: overtidTimer,
        pauseMin: overtidPause,
      },
    });
  }
  if (lonnsart || overRader.length === 0) return { forslag, manglerArt: null };
  return { forslag: [], manglerArt: { nivaa, radIder: overRader } };
}

/** Tiden på en timerrad slik raddialogen ser den (lagret rad eller feltene). */
export type OvertidTidFelt = { fraTid: string | null; tilTid: string | null; pauseMin: number };

/**
 * Når raddialogen deler raden i normaltid + overtid ved lagring (O5 B, utvidet til dagskort
 * 2026-11-28, Kenneth «A, del automatisk»): ny rad, eller endret Fra, Til eller matpause.
 * Et bevisst bytte av lønnsart på uendret tid står (gate 129 V1), og en arbeider som selv
 * velger en overtidsart får ikke forslag (`vurderOvertidSplitt`). Én regel for web og mobil,
 * i begge modi.
 */
export function tidEndretForOvertid(foer: OvertidTidFelt | null, naa: OvertidTidFelt): boolean {
  if (!foer) return true;
  return (
    (naa.fraTid ?? "") !== (foer.fraTid ?? "") ||
    (naa.tilTid ?? "") !== (foer.tilTid ?? "") ||
    naa.pauseMin > 0 !== foer.pauseMin > 0
  );
}

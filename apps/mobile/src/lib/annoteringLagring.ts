// Redigerbar annotering på mobil (Kenneth 2026-10-28): samme datamodell som web. Én fil pr. annotert
// bilde (A6, `docs/claude/annotering-ett-bilde-plan.md`): `url` = `originalUrl` = originalfotoet og
// `annotering` (laget) tegnes oppå — Ferdig lager ingen JPEG og legger ingenting i køen. Gammel
// modell (`url` = utflatet JPEG) brukes bare der et nytt lag ikke kan legges på originalen
// (`trengerMobilJpeg`).
//
// Reglene for kilde og patch bor i `@sitedoc/shared` (`annotering/vedlegg.ts`, delt med web); her
// ligger det mobil-spesifikke: lokal original i opplastingskøen og startverktøyet.
import {
  annoteringsKilde,
  bevarOriginalUrl,
  byggAnnoteringsPatch,
  erLokalVedleggUrl,
  erRaaUploadsUrl,
  raaUploadsSti,
  trengerUtflatetKopi,
  type AnnoteringsLag,
} from "@sitedoc/shared";
import type { Vedlegg } from "../hooks/useSjekklisteSkjema";

/** Det Ferdig lagrer i vedlegget i tillegg til ny url/filnavn. */
export interface AnnoteringsFelter {
  originalUrl: string;
  annotering: AnnoteringsLag | undefined;
}

/** Startverktøy i flaten. Et lagret lag åpnes i Flytt (som web): første trykk velger et
 *  objekt i stedet for å tegne et nytt, og dra flytter det. */
export type StartVerktoy = "select" | "arrow";

/** Hva annoteringsflaten åpnes med for dette vedlegget. */
export function annoteringsApning(v: Pick<Vedlegg, "url" | "originalUrl" | "annotering">): {
  kilde: string;
  lag: AnnoteringsLag | undefined;
  startVerktoy: StartVerktoy;
} {
  const lag = v.annotering ?? undefined;
  return { kilde: annoteringsKilde(v), lag, startVerktoy: lag ? "select" : "arrow" };
}

/**
 * Trenger Ferdig en utflatet JPEG (gammel modell, med kø)? To tilfeller:
 *  - innbrent bilde uten lag (`trengerUtflatetKopi`, planen § 3: «uendret for alltid»);
 *  - en eldre annotert JPEG venter fortsatt i køen (`url` lokal og ikke originalen). Den
 *    oppføringen ville skrevet `url` over den nye modellen når den kom opp; en ny oppføring for
 *    samme vedlegg kansellerer den (kappløp-vernet), så overgangen tas ved neste annotering.
 */
export function trengerMobilJpeg(v: Pick<Vedlegg, "url" | "originalUrl" | "annotering">): boolean {
  if (trengerUtflatetKopi(v)) return true;
  return erLokalVedleggUrl(v.url) && raaUploadsSti(v.url) !== raaUploadsSti(annoteringsKilde(v));
}

/**
 * Ny modell (A6): vedlegget etter Ferdig uten ny fil. `url` og `originalUrl` blir bildet laget ble
 * tegnet på; en lokal original (ikke oppe ennå) står i begge og byttes av originalens egen
 * køoppføring når den er oppe (`anvendOpplasting`, hendelse «fullfort»).
 */
export function byggNyModellAnnotering(
  v: Pick<Vedlegg, "url" | "originalUrl" | "annotering">,
  lag: AnnoteringsLag,
): { url: string; felter: AnnoteringsFelter } {
  const { url, originalUrl, annotering } = byggAnnoteringsPatch(v, lag);
  return { url, felter: { originalUrl, annotering } };
}

/**
 * Gammel modell (`trengerMobilJpeg`): felter som lagres sammen med den nye JPEG-en, og lokalstien
 * til en original som ikke er lastet opp ennå. `beholdLokalSti` gis til opplastingskøen:
 * originalens oppføring skal da IKKE kanselleres av den nye (annoteringen) — originalen må opp, og
 * blir `originalUrl` når den er oppe. Laget lagres bare når det ble tegnet på originalen.
 */
export function byggMobilAnnotering(
  v: Pick<Vedlegg, "url" | "originalUrl" | "annotering">,
  lag: AnnoteringsLag,
): { felter: AnnoteringsFelter; beholdLokalSti: string | undefined } {
  const originalUrl = v.originalUrl ?? v.url;
  const annotering = annoteringsKilde(v) === originalUrl ? lag : undefined;
  return {
    felter: { originalUrl, annotering },
    beholdLokalSti: erLokalVedleggUrl(originalUrl) ? originalUrl : undefined,
  };
}

/** `originalUrl` lagres alltid rå: vedlegget kan komme fra visningskopien (signert), og en
 *  `?exp=&sig=`-URL avvises av serveren for hele feltet (ORDRE 5, KD11). Lokal og ekstern står. */
function raaOriginal(url: string | undefined): string | undefined {
  return url === undefined ? undefined : (raaUploadsSti(url) as string);
}

/**
 * Vedlegget etter en ikke-destruktiv erstatning. Med `felter` (annoteringsflaten): laget og
 * originalen derfra. Uten (kamera-annotering, som ikke har lag): bevar server-originalen som før
 * (funn d) og fjern et eventuelt gammelt lag — det hører ikke til det nye bildet.
 */
export function erstattetVedlegg(
  v: Vedlegg,
  nyUrl: string,
  nyttFilnavn: string,
  felter?: AnnoteringsFelter,
): Vedlegg {
  const { annotering: _gammeltLag, ...uten } = v;
  if (felter) {
    return {
      ...uten,
      url: nyUrl,
      filnavn: nyttFilnavn,
      originalUrl: raaOriginal(felter.originalUrl),
      ...(felter.annotering ? { annotering: felter.annotering } : {}),
    };
  }
  return { ...uten, url: nyUrl, filnavn: nyttFilnavn, originalUrl: raaOriginal(bevarOriginalUrl(v.originalUrl, v.url)) };
}

/**
 * Annotering inne i kameraet (telefontest 2026-10-29, funn 1c): samme lagring som i skjemaet — laget
 * og originalen lagres, og en lokal original holdes i køen. Før kalte kameraveien `erstattetVedlegg`
 * uten felter, så laget gikk tapt og markeringene ble innbrent. Finnes ikke vedlegget i skjemaet
 * (skulle ikke skje), lagres bildet uten lag som før.
 */
export function byggKameraAnnotering(
  v: Pick<Vedlegg, "url" | "originalUrl" | "annotering"> | undefined,
  lag: AnnoteringsLag | undefined,
): { felter: AnnoteringsFelter | undefined; beholdLokalSti: string | undefined } {
  if (!v || !lag) return { felter: undefined, beholdLokalSti: undefined };
  return byggMobilAnnotering(v, lag);
}

/**
 * Rydd pil-kopi på telefonen (orkestrator-ordre 2026-12-05, «lite lagring mye informasjon»): den
 * forrige utflatede kopien en ny annotering erstatter. Køraden husker den (`forrige_url`) og sender
 * den med `settVedleggUrl`, som rydder den når serveren fortsatt har den som vedleggets url. Bare en
 * rå `/uploads/`-url som ikke er originalen etter erstatningen — første annotering (url = original)
 * og en lokal url (forrige annotering ikke oppe ennå) gir ingenting.
 */
export function forrigeKopiUrl(
  foer: Pick<Vedlegg, "url"> | undefined,
  etter: Pick<Vedlegg, "originalUrl"> | undefined,
): string | undefined {
  if (!foer) return undefined;
  const u = raaUploadsSti(foer.url);
  if (!erRaaUploadsUrl(u)) return undefined;
  return u === raaUploadsSti(etter?.originalUrl) ? undefined : u;
}

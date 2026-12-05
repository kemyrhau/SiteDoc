// Redigerbar annotering på mobil (Kenneth 2026-10-28): samme datamodell som web — `url` (utflatet
// JPEG), `originalUrl` (originalfoto, settes ÉN gang) og `annotering` (laget). Før åpnet mobil alltid
// den innbrente JPEG-en uten lag, så tidligere markeringer kunne ikke endres.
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
 * Felter som lagres etter Ferdig, og lokalstien til en original som ikke er lastet opp ennå.
 * `beholdLokalSti` gis til opplastingskøen: originalens oppføring skal da IKKE kanselleres av den
 * nye (annoteringen) — originalen må opp, og blir `originalUrl` når den er oppe.
 */
export function byggMobilAnnotering(
  v: Pick<Vedlegg, "url" | "originalUrl" | "annotering">,
  lokalSti: string,
  lag: AnnoteringsLag,
): { felter: AnnoteringsFelter; beholdLokalSti: string | undefined } {
  const { originalUrl, annotering } = byggAnnoteringsPatch(v, lokalSti, lag);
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
  lokalSti: string,
  lag: AnnoteringsLag | undefined,
): { felter: AnnoteringsFelter | undefined; beholdLokalSti: string | undefined } {
  if (!v || !lag) return { felter: undefined, beholdLokalSti: undefined };
  return byggMobilAnnotering(v, lokalSti, lag);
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

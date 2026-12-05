// Vedleggets annoterings-regler — ÉN kilde for web og mobil (redigerbar annotering på mobil,
// Kenneth 2026-10-28). Før lå reglene i web (`annotering-lag.ts`), og mobil åpnet alltid den
// innbrente JPEG-en uten lag.
//
// Én fil pr. annotert bilde (A6, `docs/claude/annotering-ett-bilde-plan.md`, Kenneth «2 ja»):
// `url` = `originalUrl` = originalfotoet, og `annotering` (laget) tegnes oppå der bildet vises.
// Gammel modell (2026-09-29 → A6) hadde en utflatet JPEG i `url` i tillegg; slike vedlegg vises
// som før til de annoteres på nytt. Laget er tegnet i koordinatene til bildet det ble åpnet på,
// så laget og basisbildet må alltid høre sammen.
import type { AnnoteringsLag } from "./lag";
import { raaUploadsSti } from "../utils/uploadsSti";

/** Det annoteringen trenger av et vedlegg (web- og mobil-typen er begge strukturelt slik). */
export interface AnnoterbartVedlegg {
  url: string;
  originalUrl?: string;
  annotering?: AnnoteringsLag;
}

/** Har vedlegget et redigerbart lag? Annotert før laget fantes (mobil før 2026-10-28) → nei. */
export function erAnnotert(vedlegg: AnnoterbartVedlegg): boolean {
  return vedlegg.annotering != null;
}

/**
 * Bildet en annotering ÅPNES på. Med lag: originalen (laget legges på den, objektene er
 * redigerbare). Uten lag: `url`, det innbrente bildet. 🔴 Også når `originalUrl` finnes uten lag
 * (mobil-annotert 2026-10-21 → 10-28): åpnes originalen da, forsvinner de innbrente
 * markeringene uten at noe lag kan gjenskape dem.
 */
export function annoteringsKilde(vedlegg: AnnoterbartVedlegg): string {
  return vedlegg.annotering ? (vedlegg.originalUrl ?? vedlegg.url) : vedlegg.url;
}

/**
 * Trenger Ferdig en utflatet JPEG? Bare et innbrent bilde uten lag med en egen `originalUrl`
 * (mobil-annotert 2026-10-21 → 10-28): det åpnes på `url` (`annoteringsKilde`), og et nytt lag
 * tegnet der hører ikke til originalen. Planen § 3: «uendret for alltid» — det beholder JPEG-veien.
 */
export function trengerUtflatetKopi(vedlegg: AnnoterbartVedlegg): boolean {
  return (
    !vedlegg.annotering &&
    !!vedlegg.originalUrl &&
    raaUploadsSti(vedlegg.url) !== raaUploadsSti(vedlegg.originalUrl)
  );
}

/**
 * Patchen som lagres etter Ferdig (ny modell, A6): ingen ny fil. `url` og `originalUrl` blir
 * bildet laget ble tegnet på (originalen), og laget lagres. Et vedlegg i gammel modell (utflatet
 * JPEG i `url`) går over til ny modell her; JPEG-en ryddes av serveren (`beregnKopiRydding`).
 * Kalles ikke når `trengerUtflatetKopi` — se `byggUtflatetPatch`.
 */
export function byggAnnoteringsPatch(
  eksisterende: AnnoterbartVedlegg,
  lag: AnnoteringsLag,
): { url: string; originalUrl: string; annotering: AnnoteringsLag } {
  const original = annoteringsKilde(eksisterende);
  return { url: original, originalUrl: original, annotering: lag };
}

/**
 * Patchen for et innbrent bilde uten lag (`trengerUtflatetKopi`): `url` blir den nye JPEG-en,
 * `originalUrl` står (det ekte originalfotoet), og laget lagres ikke — det er tegnet på det
 * innbrente bildet, ikke på originalen. Som før A6.
 */
export function byggUtflatetPatch(
  eksisterende: AnnoterbartVedlegg,
  nyUrl: string,
): { url: string; originalUrl: string; annotering: undefined } {
  return { url: nyUrl, originalUrl: eksisterende.originalUrl ?? eksisterende.url, annotering: undefined };
}

/**
 * Hva som VISES for et vedlegg (én fil pr. annotert bilde, plan `annotering-ett-bilde-plan.md` § 1).
 * Ny modell: `url` ER originalen og laget tegnes oppå som SVG (`lagTilSvg`) → `{ url, lag }`.
 * Ellers (uannotert, eller gammel modell der `url` er den utflatede JPEG-en med pilene brent inn)
 * → bare `{ url }`, som før. Url-ene sammenliknes som rå sti (signaturen `?exp=&sig=` fjernes),
 * siden server-svar er signert.
 */
export function visningsBilde(vedlegg: AnnoterbartVedlegg): { url: string; lag?: AnnoteringsLag } {
  if (vedlegg.annotering && vedlegg.originalUrl && raaUploadsSti(vedlegg.url) === raaUploadsSti(vedlegg.originalUrl)) {
    return { url: vedlegg.url, lag: vedlegg.annotering };
  }
  return { url: vedlegg.url };
}

/**
 * Laget som skal tegnes oppå FILA en `Image`-rad peker på (Bilder-modulen og zip, A5 i
 * `annotering-ett-bilde-plan.md`). Raden kjenner bare én fil; vedlegget (slått opp via
 * `Image.vedleggId`) kjenner laget. Laget er tegnet på `originalUrl`, så det hører til fila bare
 * når raden peker på nettopp originalen: ny modell (url = original), og et mobilfoto annotert på
 * web i gammel modell (raden beholdt originalen, pilene lå bare i JPEG-en). Peker raden på en
 * utflatet JPEG (mobil-annotert, gammel modell), er pilene alt brent inn → intet lag.
 */
export function lagForBildefil(
  fileUrl: string,
  vedlegg: AnnoterbartVedlegg | null | undefined,
): AnnoteringsLag | undefined {
  if (!vedlegg?.annotering || !vedlegg.originalUrl) return undefined;
  return raaUploadsSti(fileUrl) === raaUploadsSti(vedlegg.originalUrl) ? vedlegg.annotering : undefined;
}

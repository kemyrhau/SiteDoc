/**
 * Arkivmal — bilde-inliner + komprimering (Stage 4b, api-sammenstilling).
 *
 * Containeren er nettverksfri → bildene inlines som data-URI av api-et. Rå
 * annoterte PNG-er (3,4 MB m/ alfakanal) må komprimeres, ellers blir HTML-
 * nyttelasten ~21 MB (målt). Men annotasjonen (tynne røde streker/piler) ER
 * dokumentasjonen: kvaliteten velges så annotasjonen er utvetydig lesbar i
 * trykk — annotasjon vinner over filstørrelse (cowork-presisering).
 *
 * Feilet henting → filnavnet føres i `manglende` (aldri stille hull; rendres som
 * mangel-merknad + registreres i loggseksjonen av sammenstillingen).
 */

import { createHash } from "node:crypto";
import sharp from "sharp";
import { lagTilSvg, type AnnoteringsLag } from "@sitedoc/shared";
import { aapneBilde } from "./svg-sharp";

/** Trykk-oppløsning: 1600 px lang side ≈ 270 DPI på ~15 cm A4-bilde. Nok for tynne streker. */
const MAKS_KANT = 1600;
/** JPEG-kvalitet: høy nok til at annotasjons-streker holder seg skarpe. */
const JPEG_KVALITET = 88;

/**
 * Komprimerer ett bilde til trykk-JPEG. Flater transparent marg (annoterte PNG-er)
 * mot hvit, nedskalerer til trykk-oppløsning, beholder annotasjons-skarphet.
 *
 * L7: DWG-tegninger inlines her som store SVG-er — `aapneBilde` setter `unlimited`
 * for SVG-input så librsvg ikke kaster på ett mega-path-attributt (> ~10 MB).
 */
export async function komprimerBilde(bytes: Buffer, lag?: AnnoteringsLag): Promise<Buffer> {
  // `.rotate()` uten vinkel = EXIF-orientering: nettleseren og annoteringen ser fotoet rettet, så
  // laget er tegnet i rettede koordinater (Kontrollør, gate C 2026-12-05). Ellers ble et EXIF-6-foto
  // liggende i PDF-en, med laget strukket over feil akser.
  const skalert = aapneBilde(bytes)
    .rotate()
    .flatten({ background: "#ffffff" })
    .resize({ width: MAKS_KANT, height: MAKS_KANT, fit: "inside", withoutEnlargement: true });
  if (!lag) return skalert.jpeg({ quality: JPEG_KVALITET }).toBuffer();
  // Én fil pr. annotert bilde (A3): laget brennes inn i PDF-kopien, aldri i fila på disk. sharp
  // kompositterer ETTER resize uansett kallrekkefølge, så den skalerte flaten må kjennes først
  // (rå piksler) — SVG-en tegnes i nøyaktig den størrelsen.
  const { data, info } = await skalert.raw().toBuffer({ resolveWithObject: true });
  const svg = Buffer.from(lagTilSvg(lag, { bredde: info.width, hoyde: info.height }));
  return sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } })
    .composite([{ input: svg, top: 0, left: 0 }])
    .jpeg({ quality: JPEG_KVALITET })
    .toBuffer();
}

/**
 * Brenner annoteringslaget inn i en KOPI av bildet i full oppløsning (zip-eksporten, A5). Fila på
 * disk røres aldri — eksporten er en kopi til kunden, ikke lagring. Samme composite som PDF-en
 * (`komprimerBilde`), men uten nedskalering. PNG forblir PNG; alt annet blir JPEG. EXIF-orienteringen
 * rettes først (`.rotate()`), som i `komprimerBilde`.
 */
export async function brennInnLag(bytes: Buffer, lag: AnnoteringsLag): Promise<{ data: Buffer; format: "png" | "jpeg" }> {
  const { data, info } = await aapneBilde(bytes).rotate().raw().toBuffer({ resolveWithObject: true });
  const format = (await aapneBilde(bytes).metadata()).format === "png" ? "png" : "jpeg";
  const svg = Buffer.from(lagTilSvg(lag, { bredde: info.width, hoyde: info.height }));
  const kjede = sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } }).composite([
    { input: svg, top: 0, left: 0 },
  ]);
  return {
    data: await (format === "png" ? kjede.png() : kjede.flatten({ background: "#ffffff" }).jpeg({ quality: 92 })).toBuffer(),
    format,
  };
}

/** Ett bilde som skal inlines: url, og laget som tegnes oppå (ny modell, `visningsBilde`). */
export interface BildeKilde {
  url: string;
  lag?: AnnoteringsLag;
}

/**
 * Oppslagsnøkkelen for et inlinet bilde. Uten lag: url-en (som før). Med lag: url + hash av laget —
 * samme original med to ulike lag (to vedlegg) blir to bilder, og bildet uten lag ett tredje.
 */
export function bildeNokkel(k: BildeKilde): string {
  if (!k.lag) return k.url;
  return `${k.url}#lag:${createHash("sha1").update(JSON.stringify(k.lag)).digest("hex").slice(0, 16)}`;
}

export interface InlineResultat {
  /** nøkkel (`bildeNokkel`; url når uten lag) → data:image/jpeg;base64,… for bilder som kom med. */
  dataUrl: Map<string, string>;
  /** url-er (filnavn) som IKKE kom med (henting/komprimering feilet). */
  manglende: string[];
}

/**
 * Henter, komprimerer og inliner en liste bilde-url-er. `hentBytes` er injisert
 * (DI) — sammenstillingen leverer disk-lesing eller signert-URL-henting; her er
 * det avkoblet og testbart. `null`/kast → manglende.
 */
export async function inlineBilder(
  hentBytes: (url: string) => Promise<Buffer | null>,
  kilder: Array<string | BildeKilde>,
): Promise<InlineResultat> {
  const dataUrl = new Map<string, string>();
  const manglende: string[] = [];
  const unike = new Map<string, BildeKilde>();
  // Dedup: samme bilde (samme url + samme lag) kan refereres flere steder.
  for (const k of kilder) {
    const kilde = typeof k === "string" ? { url: k } : k;
    unike.set(bildeNokkel(kilde), kilde);
  }
  for (const [nokkel, { url, lag }] of unike) {
    let bytes: Buffer | null = null;
    try {
      bytes = await hentBytes(url);
    } catch {
      bytes = null;
    }
    if (!bytes) {
      if (!manglende.includes(url)) manglende.push(url);
      continue;
    }
    try {
      const jpg = await komprimerBilde(bytes, lag);
      dataUrl.set(nokkel, `data:image/jpeg;base64,${jpg.toString("base64")}`);
    } catch {
      if (!manglende.includes(url)) manglende.push(url);
    }
  }
  return { dataUrl, manglende };
}

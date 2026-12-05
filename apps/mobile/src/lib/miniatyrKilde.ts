// Hvilken URI viser miniatyren i skjemaets filmrull? (telefontest 2026-10-29, funn 1)
//
// Rett etter en opplasting bærer `url` den RÅ `/uploads/privat/…`-stien fram til neste refetch, og
// rå 401-er alltid (signatur-kun). Før viste miniatyren da `originalUrl` hvis den var en server-URL
// (funn d) — men for et ANNOTERT vedlegg er det det uannoterte bildet, og når bildet ble tatt og
// annotert i samme økt er `originalUrl` selv rå → 401 → «Kunne ikke laste». Et annotert vedlegg
// viser derfor aldri `originalUrl`: den rå `url` sendes til `AutentisertBilde`, som regner rå som
// fornybar og henter den signerte (refetch) selv.
//
// Én fil pr. annotert bilde (A4, 2026-12-05): regelen gjelder bare GAMMEL modell, der `url` er den
// utflatede kopien og altså ≠ `originalUrl`. I ny modell er `url` = `originalUrl` (originalen, laget
// tegnes oppå med `AnnoteringsLagOverlegg`) — da er vedlegget et vanlig foto og får lokalfila.
import { raaUploadsSti } from "@sitedoc/shared";

export interface MiniatyrVedlegg {
  url: string;
  originalUrl?: string;
}

function erLokal(u: string): boolean {
  return u.startsWith("file://") || u.startsWith("/var/");
}

function erRaaPrivat(u: string): boolean {
  return u.startsWith("/uploads/privat/") && !u.includes("sig=");
}

/**
 * @param lokalReserve lokalfila til vedlegget (`lokalBildeSti(filnavn)`): samme sti som akkurat ble
 *   vist mens bildet var lokalt, så et nytatt bilde uten annotering står stille i rå-vinduet.
 */
export function miniatyrKilde(v: MiniatyrVedlegg, apiUrl: string, lokalReserve: string): string {
  const full = (u: string) => (u.startsWith("/") ? `${apiUrl}${u}` : u);
  if (erLokal(v.url)) return v.url;
  if (erRaaPrivat(v.url)) {
    // Gammel modell (url = utflatet kopi ≠ originalen): vis det annoterte bildet, aldri originalen.
    if (v.originalUrl && raaUploadsSti(v.originalUrl) !== v.url) return full(v.url);
    // Uannotert, eller ny modell (url = originalen): lokalfila, som et vanlig foto.
    return lokalReserve;
  }
  return full(v.url);
}

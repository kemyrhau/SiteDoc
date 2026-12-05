import { SIGNERT_BILDE_MAKS_FORSOK, erUtloptSignatur, lesExpFraUrl } from "@sitedoc/shared";

/**
 * Hent et signert `/uploads/`-bilde med fornyelse av signaturen (runde 39 funn C: annoteringen
 * viste «Bildet kunne ikke åpnes» når signaturen var utløpt). Samme regel som `SignertBilde`:
 * vi signerer aldri i klienten — `forny` ber serveren re-emittere ferske URL-er (tRPC-invalidering),
 * og `url()` leser den nyeste URL-en etterpå.
 *  - Er signaturen alt utløpt når editoren åpnes, fornyes den FØR første henting.
 *  - Feiler hentingen på en utløpt/rå signatur, fornyes den og prøves på nytt, maks
 *    `SIGNERT_BILDE_MAKS_FORSOK` ganger. En gyldig signatur som feiler (404) prøves ikke igjen.
 * Returnerer `null` når bildet ikke kan hentes.
 */
export async function hentMedFornyelse({
  url,
  hent,
  forny,
  maks = SIGNERT_BILDE_MAKS_FORSOK,
  naa = () => Date.now(),
}: {
  url: () => string;
  hent: (url: string) => Promise<Response>;
  forny: () => Promise<unknown>;
  maks?: number;
  naa?: () => number;
}): Promise<Blob | null> {
  let fornyelser = 0;
  for (;;) {
    const u = url();
    const raa = u.startsWith("/api/") ? u.slice(4) : u;
    const exp = raa.startsWith("/uploads/") ? lesExpFraUrl(raa) : null;
    if (exp !== null && exp <= naa() && fornyelser < maks) {
      fornyelser += 1;
      await forny();
      continue;
    }
    const respons = await hent(u);
    if (respons.ok) return respons.blob();
    if (fornyelser >= maks || !erUtloptSignatur(raa, naa())) return null;
    fornyelser += 1;
    await forny();
  }
}

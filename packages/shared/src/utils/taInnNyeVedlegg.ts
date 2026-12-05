import { feltKartFraRad, medFeltKart } from "./repeaterRad";
import { vedleggIder } from "./vedleggIder";

/**
 * Åpent skjema henter bilder andre har lagret (Kenneth 2026-12-05: «Ja: bildene dukker opp i felt
 * du ikke har endret selv»). Kalles bare for et felt brukeren IKKE har endret lokalt.
 *
 * Legger serverens vedlegg som skjemaet ikke kjenner, til i feltets egne `vedlegg` og i
 * tabellceller i rader som finnes lokalt (matchet på `_radId`, rekursivt). «Kjenner» = id-en står
 * et sted i det lokale feltet, eller i `kjent` (vedlegg-basisen, også i tabellrader) — et vedlegg
 * brukeren kjente og fjernet, kommer aldri tilbake. Nye vedlegg legges sist, aldri samme id to
 * ganger. Verdier, kommentarer og nye rader røres ikke. Samme referanse når ingenting er nytt.
 * Brukes av skjema-hookene på web og mobil (én regel).
 */
export function taInnNyeVedlegg<T>(lokal: T, server: unknown, kjent: Iterable<string> = []): T {
  const kjente = new Set<string>(kjent);
  for (const id of vedleggIder(lokal)) kjente.add(id);
  return felt(lokal, server, kjente) as T;
}

type Obj = Record<string, unknown>;
const erObj = (v: unknown): v is Obj => v !== null && typeof v === "object" && !Array.isArray(v);

function vedleggId(v: unknown): string {
  return erObj(v) && typeof v.id === "string" ? v.id : "";
}

function felt(lokal: unknown, server: unknown, kjente: Set<string>): unknown {
  if (!erObj(lokal) || !erObj(server)) return lokal;
  let ut: Obj = lokal;

  if (Array.isArray(server.vedlegg)) {
    const nye = server.vedlegg.filter((v) => {
      const id = vedleggId(v);
      if (!id || kjente.has(id)) return false;
      kjente.add(id);
      return true;
    });
    if (nye.length > 0) ut = { ...ut, vedlegg: [...(Array.isArray(lokal.vedlegg) ? lokal.vedlegg : []), ...nye] };
  }

  if (Array.isArray(lokal.verdi) && Array.isArray(server.verdi)) {
    const serverRader = new Map<string, unknown>();
    for (const r of server.verdi) {
      const id = erObj(r) && typeof r._radId === "string" ? r._radId : "";
      if (id) serverRader.set(id, r);
    }
    let endret = false;
    const rader = lokal.verdi.map((rad) => {
      const id = erObj(rad) && typeof rad._radId === "string" ? rad._radId : "";
      const serverRad = id ? serverRader.get(id) : undefined;
      if (!serverRad) return rad;
      const lokaleCeller = feltKartFraRad(rad);
      const serverCeller = feltKartFraRad(serverRad);
      let radEndret = false;
      const celler: Obj = {};
      for (const [cid, celle] of Object.entries(lokaleCeller)) {
        const ny = felt(celle, serverCeller[cid], kjente);
        if (ny !== celle) radEndret = true;
        celler[cid] = ny;
      }
      if (!radEndret) return rad;
      endret = true;
      return medFeltKart(rad, celler);
    });
    if (endret) ut = { ...ut, verdi: rader };
  }
  return ut;
}

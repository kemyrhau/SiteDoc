import { raaUploadsSti } from "@sitedoc/shared";

/**
 * Re-hydrering av signerte vedlegg-URL-er (funn 1 + testpanel runde 40 steg 5, 2026-12-05).
 * `feltVerdier` i skjema-hookene seedes én gang; etter en refetch bærer serverdataen ferske
 * signaturer. Her løftes `url` og `originalUrl` til serverens signerte form for SAMME fil (lik rå
 * sti) — aldri bytte av bilde. Går rekursivt gjennom hele feltet, også vedlegg i tabellrader
 * (`verdi[].felter[].vedlegg`). Før så den bare på feltets egne `vedlegg`, så et utløpt bilde i en
 * tabellrad fikk aldri fersk signatur, og Annoter ga «Bildet kunne ikke åpnes».
 * Returnerer samme referanse når ingenting endres.
 */
export function rehydrerSignerteUrler<T>(lokal: T, server: unknown): T {
  const signert = new Map<unknown, string>();
  samle(server, signert);
  if (signert.size === 0) return lokal;
  return oppgrader(lokal, signert) as T;
}

const erObjekt = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === "object" && !Array.isArray(v);

function samle(node: unknown, ut: Map<unknown, string>): void {
  if (Array.isArray(node)) {
    for (const el of node) samle(el, ut);
    return;
  }
  if (!erObjekt(node)) return;
  for (const [nokkel, verdi] of Object.entries(node)) {
    if (nokkel === "vedlegg" && Array.isArray(verdi)) {
      for (const v of verdi) {
        if (!erObjekt(v)) continue;
        for (const u of [v.url, v.originalUrl]) {
          if (typeof u === "string" && u.includes("sig=")) ut.set(raaUploadsSti(u), u);
        }
      }
    } else {
      samle(verdi, ut);
    }
  }
}

function oppgrader(node: unknown, signert: Map<unknown, string>): unknown {
  if (Array.isArray(node)) {
    let endret = false;
    const ut = node.map((el) => {
      const ny = oppgrader(el, signert);
      if (ny !== el) endret = true;
      return ny;
    });
    return endret ? ut : node;
  }
  if (!erObjekt(node)) return node;
  let endret = false;
  const ut: Record<string, unknown> = {};
  for (const [nokkel, verdi] of Object.entries(node)) {
    const ny =
      nokkel === "vedlegg" && Array.isArray(verdi) ? oppgraderVedlegg(verdi, signert) : oppgrader(verdi, signert);
    if (ny !== verdi) endret = true;
    ut[nokkel] = ny;
  }
  return endret ? ut : node;
}

function oppgraderVedlegg(liste: unknown[], signert: Map<unknown, string>): unknown[] {
  let endret = false;
  const ut = liste.map((v) => {
    if (!erObjekt(v)) return v;
    const url = ferskere(v.url, signert);
    const originalUrl = ferskere(v.originalUrl, signert);
    if (url === v.url && originalUrl === v.originalUrl) return v;
    endret = true;
    return { ...v, url, ...(v.originalUrl !== undefined ? { originalUrl } : {}) };
  });
  return endret ? ut : liste;
}

function ferskere(u: unknown, signert: Map<unknown, string>): unknown {
  if (typeof u !== "string") return u;
  const s = signert.get(raaUploadsSti(u));
  return s && s !== u ? s : u;
}

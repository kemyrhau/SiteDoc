/**
 * R33-B (Kenneth 2026-12-03 «1 merke + teller på web, innboks på telefon»): innboksposten
 * «{{navn}} ber om retur av {{dato}}» for attestanten. Kilden er `dagsseddel.returForesporsler`
 * (serveren filtrerer på attesteringsomfanget). Posten finnes bare mens forespørselen er åpen;
 * kommentaren vises bare når den finnes.
 */
export type ReturForesporselRad = {
  id: string;
  dato: string; // YYYY-MM-DD
  ansatt: { id: string; navn: string };
  returForespurtVed: string;
  kommentar: string | null;
};

export type ReturInnboksPost = {
  id: string;
  /** Rute til attestantens dagsvisning. */
  rute: `/timer/attestering/${string}`;
  navn: string;
  /** «03.12». */
  dato: string;
  kommentar: string | null;
  tidspunkt: string;
};

export function returInnboksPoster(rader: ReturForesporselRad[] | undefined | null): ReturInnboksPost[] {
  return (rader ?? []).map((r) => {
    const [, m, d] = r.dato.split("-");
    return {
      id: r.id,
      rute: `/timer/attestering/${r.id}` as const,
      navn: r.ansatt.navn,
      dato: `${d}.${m}`,
      kommentar: r.kommentar?.trim() ? r.kommentar.trim() : null,
      tidspunkt: r.returForespurtVed,
    };
  });
}

/**
 * [Returner dagen] hos attestanten: sendt dag med minst én ventende linje (R33-L), eller
 * (R33-B F2, Kenneth «2 ett steg») godkjent dag med åpen forespørsel. Samme regel som serverens
 * `returnerHeleDagen`; godkjent dag uten forespørsel kan ikke returneres.
 */
export function kanReturnereDag(p: { status: string | undefined; pending: number; returForespurtVed: string | null | undefined }): boolean {
  if (p.status === "sent") return p.pending > 0;
  return p.status === "accepted" && !!p.returForespurtVed;
}

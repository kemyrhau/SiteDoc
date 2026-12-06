/**
 * Banneret over attesteringsdetaljen på telefonen (T7-2b1): hvilken tekst og farge dagen får.
 * R33-L (Kenneth 2026-12-03 «hvis en attestant har sendt en dag tilbake til arbeideren. da er
 * timeraden kun tilgjengelig for arbeideren …»): en returnert dag venter ikke på attestering —
 * den er hos arbeideren til retting, samme tekst som web (`AttesteringDetalj.tsx`).
 */
export type BannerTone = "graa" | "gronn" | "gul";

export interface AttesteringBanner {
  nokkel: string;
  verdier: Record<string, number>;
  tone: BannerTone;
}

export function attesteringBanner(
  sedelStatus: string | null | undefined,
  tall: { pending: number; attestert: number; returnert: number; total: number },
): AttesteringBanner {
  if (sedelStatus === "returned") {
    return { nokkel: "timer.attestering.container.tilRetting", verdier: {}, tone: "graa" };
  }
  // B118 leveranse 2 (to trinn): sendt dag med alle linjer attestert venter på lønnsansvarlig.
  if (sedelStatus === "sent" && tall.pending === 0 && tall.returnert === 0 && tall.attestert > 0) {
    return { nokkel: "timer.attestering.container.klarForLonn", verdier: {}, tone: "gronn" };
  }
  if (tall.pending === 0) {
    return {
      nokkel: "timer.attestering.container.alleBehandlet",
      verdier: { attestert: tall.attestert, returnert: tall.returnert },
      tone: "gronn",
    };
  }
  if (tall.attestert > 0 || tall.returnert > 0) {
    return {
      nokkel: "timer.attestering.container.delvis",
      verdier: { attestert: tall.attestert, returnert: tall.returnert, pending: tall.pending, total: tall.total },
      tone: "gul",
    };
  }
  return { nokkel: "timer.attestering.container.pending", verdier: { total: tall.total }, tone: "graa" };
}

/**
 * «Attester dagen» (B118): dagen ligger hos attestanten og har ventende linjer — eller den står
 * «Klar for lønn» og brukeren er lønnsansvarlig (leveranse 2, to trinn). Serveren avgjør retten
 * (`attesterDager`); `lonnsansvarlig` kommer fra `hentForAttestering`.
 */
export function kanAttestereDagen(
  sedelStatus: string | null | undefined,
  tall: { pending: number; attestert: number; returnert: number; total: number },
  bruker: { egneTimer: boolean; lonnsansvarlig: boolean },
): boolean {
  if (sedelStatus !== "sent" || bruker.egneTimer) return false;
  if (tall.pending > 0) return true;
  return bruker.lonnsansvarlig && tall.returnert === 0 && tall.attestert > 0;
}

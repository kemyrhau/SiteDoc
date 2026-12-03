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

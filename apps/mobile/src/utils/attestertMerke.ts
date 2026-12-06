/**
 * B118 (S3, Kenneth 2026-12-06 «Som anbefalt»): merket på en attestert linje —
 * «Attestert · Per 04.12», «Attestert · Per» eller «Attestert». Samme nøkler som webens
 * `attestertMerkeTekst` (apps/web/src/components/attestering/StatusIkon.tsx). «Attestert»,
 * aldri «Godkjent»: godkjenning er byggherrens kostnad.
 */
type Oversett = (nokkel: string, verdier?: Record<string, string>) => string;

const toSiffer = (n: number) => String(n).padStart(2, "0");

export function attestertMerke(
  rad: { attestertStatus: string | null; attestertAvNavn?: string | null; attestertVed?: Date | string | null },
  t: Oversett,
): string | null {
  if (rad.attestertStatus !== "attestert") return null;
  const navn = rad.attestertAvNavn ?? null;
  const d = rad.attestertVed ? new Date(rad.attestertVed) : null;
  const dato = d && !Number.isNaN(d.getTime()) ? `${toSiffer(d.getDate())}.${toSiffer(d.getMonth() + 1)}` : null;
  if (navn && dato) return t("timer.attestering.status.merke", { navn, dato });
  if (navn) return t("timer.attestering.status.merkeUtenDato", { navn });
  return t("timer.attestering.status.merkeUtenNavn");
}

import { Alert } from "react-native";
import type { TFunction } from "i18next";
import { KVITTERING_KOMPRIMERING, KVITTERING_PDF_MAKS_MB, KVITTERING_PDF_MIME } from "@sitedoc/shared";
import { taBilde, velgBilde } from "./bilde";
import { velgKvitteringPdf } from "./kvitteringPdf";

export type KvitteringKilde = "kamera" | "galleri" | "pdf";
export type HentetKvittering = { uri: string; filstorrelse: number; gpsLat?: number; gpsLng?: number; mimeType: string };

/**
 * Henter én utleggskvittering: bilde (komprimert, KVITTERING_KOMPRIMERING) eller PDF (urørt,
 * under grensen — Kenneth 2026-12-05 «Ja»). PDF over grensen gir varsel via `t()` og null.
 * Brukes av `UtleggSeksjon` (lagret rad og ny rad).
 */
export async function hentKvittering(kilde: KvitteringKilde, t: TFunction): Promise<HentetKvittering | null> {
  if (kilde === "pdf") {
    const pdf = await velgKvitteringPdf();
    if (pdf && "feil" in pdf) {
      Alert.alert(t("timer.vedlegg.tittel"), t("timer.vedlegg.pdfForStor", { maks: KVITTERING_PDF_MAKS_MB }));
      return null;
    }
    return pdf ? { ...pdf, mimeType: KVITTERING_PDF_MIME } : null;
  }
  const res = kilde === "kamera" ? await taBilde(true, KVITTERING_KOMPRIMERING) : await velgBilde(true, KVITTERING_KOMPRIMERING);
  return res ? { ...res, mimeType: "image/jpeg" } : null;
}

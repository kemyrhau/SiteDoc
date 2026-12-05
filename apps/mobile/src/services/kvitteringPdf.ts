import * as DocumentPicker from "expo-document-picker";
import * as Sharing from "expo-sharing";
import * as FileSystem from "expo-file-system/legacy";
import { Linking } from "react-native";
import { KVITTERING_PDF_MIME, kontrollerKvitteringFil } from "@sitedoc/shared";

/**
 * PDF som kvittering (Kenneth 2026-12-05 «Ja»: «en PDF fra telefonens skanner eller fra PC
 * kan brukes»). Dokumentvelgeren (`expo-document-picker`, allerede i bygget) kopierer fila
 * til cache, så den kan legges i opplastingskøen uten nett. PDF komprimeres ikke, men må være
 * under `KVITTERING_PDF_MAKS_BYTE` — samme regel som web (`kontrollerKvitteringFil`).
 * Oppgir ikke velgeren størrelsen, leses den fra fila; er den fortsatt ukjent, avvises fila
 * (ukjent størrelse skal ikke slippe forbi grensen).
 */
export type VelgKvitteringPdfResultat =
  | { uri: string; filstorrelse: number }
  | { feil: "pdfForStor" }
  | null;

export async function velgKvitteringPdf(): Promise<VelgKvitteringPdfResultat> {
  const resultat = await DocumentPicker.getDocumentAsync({
    type: KVITTERING_PDF_MIME,
    copyToCacheDirectory: true,
  });
  const fil = resultat.canceled ? undefined : resultat.assets[0];
  if (!fil) return null;
  const filstorrelse = fil.size ?? (await lesFilstorrelse(fil.uri));
  if (filstorrelse === undefined) return { feil: "pdfForStor" };
  const kontroll = kontrollerKvitteringFil(fil.mimeType ?? KVITTERING_PDF_MIME, filstorrelse);
  if (!kontroll.ok) return { feil: "pdfForStor" };
  return { uri: fil.uri, filstorrelse };
}

async function lesFilstorrelse(uri: string): Promise<number | undefined> {
  try {
    const info = await FileSystem.getInfoAsync(uri);
    return info.exists && typeof info.size === "number" ? info.size : undefined;
  } catch {
    return undefined;
  }
}

/** Åpner en PDF-kvittering: lokal fil (før opplasting) via delingsarket, ellers signert URL. */
export async function aapneKvitteringPdf(uri: string): Promise<void> {
  try {
    if (uri.startsWith("file:")) {
      await Sharing.shareAsync(uri, { mimeType: KVITTERING_PDF_MIME, UTI: "com.adobe.pdf" });
    } else {
      await Linking.openURL(uri);
    }
  } catch {
    // Svelg — ingen rå uncaught-feil til brukeren.
  }
}

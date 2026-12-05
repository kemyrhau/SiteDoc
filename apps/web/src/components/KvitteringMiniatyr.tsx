"use client";

import { FileText } from "lucide-react";
import { erKvitteringPdf } from "@sitedoc/shared";
import { SignertBilde } from "@/components/SignertBilde";
import { SignertLenke } from "@/components/SignertLenke";

/**
 * Innholdet i en kvitterings-miniatyr (tillegg/utlegg): bilde vises som miniatyr, PDF som
 * PDF-ikon (Kenneth 2026-12-05 «Ja»: «timeføringen viser et PDF-ikon»). Der kallstedet
 * allerede omslutter med `SignertLenke` (lesevisning), sendes ikke `aapnePdf`; i
 * redigeringsvisningen (bilder ikke klikkbare der) åpner `aapnePdf` PDF-en i ny fane.
 */
export function KvitteringMiniatyr({
  v,
  alt,
  className,
  aapnePdf = false,
}: {
  v: { fileUrl: string; fileName: string; mimeType?: string | null };
  alt: string;
  className: string;
  aapnePdf?: boolean;
}) {
  if (erKvitteringPdf(v.mimeType)) {
    const ikon = (
      <span
        className={`${className} inline-flex flex-col items-center justify-center bg-red-50 text-red-700`}
        title={v.fileName}
        data-testid="kvittering-pdf"
      >
        <FileText className="h-6 w-6" />
        <span className="text-[10px] font-semibold">PDF</span>
      </span>
    );
    return aapnePdf ? (
      <SignertLenke url={v.fileUrl} nyFane title={v.fileName}>
        {ikon}
      </SignertLenke>
    ) : (
      ikon
    );
  }
  return <SignertBilde url={v.fileUrl} alt={alt} className={className} />;
}

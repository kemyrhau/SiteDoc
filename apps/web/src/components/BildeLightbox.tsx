"use client";

import { MapPin, Calendar, FileText } from "lucide-react";
import Link from "next/link";
import { BildeVisning } from "@/components/BildeVisning";
import type { AnnoteringsLag } from "@sitedoc/shared";

export interface LightboxBilde {
  id: string;
  fileUrl: string;
  fileName: string;
  createdAt: string;
  gpsLat: number | null;
  gpsLng: number | null;
  parentType: "sjekkliste" | "oppgave";
  parentId: string;
  parentLabel: string;
  prosjektId: string;
  /** Annoteringslaget oppå fila (A5). */
  lag?: AnnoteringsLag;
}

interface BildeLightboxProps {
  bilder: LightboxBilde[];
  aktivIndex: number;
  onLukk: () => void;
  onEndreIndex: (index: number) => void;
}

export function BildeLightbox({ bilder, aktivIndex, onLukk, onEndreIndex }: BildeLightboxProps) {
  const bilde = bilder[aktivIndex];
  if (!bilde) return null;

  const parentUrl = bilde.parentType === "sjekkliste"
    ? `/dashbord/${bilde.prosjektId}/sjekklister?sjekkliste=${bilde.parentId}`
    : `/dashbord/${bilde.prosjektId}/oppgaver?oppgave=${bilde.parentId}`;

  // Bildesiden (RETTING 2026-12-04, Kenneth: «jeg ba om å kunne zoome inn på et bilde som ikke er
  // i annoteringsmodus»): zoom som feltet; ellers som før — teller i metadata-linja, stopper i
  // endene, ingen Annoter. Kjernen (‹ › ←/→ Esc, zoom) er felles med sjekklistefeltet.
  return (
    <BildeVisning
      url={bilde.fileUrl}
      lag={bilde.lag}
      alt={bilde.fileName}
      antall={bilder.length}
      indeks={aktivIndex}
      onEndreIndeks={onEndreIndex}
      onLukk={onLukk}
      rundt={false}
      visTeller={false}
      crossOrigin="anonymous"
      under={
        <div className="mt-3 flex flex-wrap items-center gap-4 text-sm text-white/70">
          <span className="flex items-center gap-1.5">
            <Calendar className="h-3.5 w-3.5" />
            {new Date(bilde.createdAt).toLocaleDateString("nb-NO")}
          </span>
          <span className="text-white/40">{bilde.fileName}</span>
          {bilde.gpsLat != null && bilde.gpsLng != null && (
            <span className="flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5" />
              {bilde.gpsLat.toFixed(5)}, {bilde.gpsLng.toFixed(5)}
            </span>
          )}
          <Link
            href={parentUrl}
            className="flex items-center gap-1.5 text-blue-300 hover:text-blue-200"
            onClick={(e) => e.stopPropagation()}
          >
            <FileText className="h-3.5 w-3.5" />
            {bilde.parentLabel}
          </Link>
          <span className="text-white/40">
            {aktivIndex + 1} / {bilder.length}
          </span>
        </div>
      }
    />
  );
}

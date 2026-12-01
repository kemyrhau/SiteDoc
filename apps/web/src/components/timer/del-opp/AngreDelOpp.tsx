"use client";

import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Undo2 } from "lucide-react";
import { trpc } from "@/lib/trpc";

/**
 * D2h: «↶ Angre del opp» på kort B — vises bare når serveren sier at delingen kan angres
 * (`angreDelOppKort`), så den står også etter omlasting. Uten `onFeil` vises feilen under knappen.
 */
export function AngreDelOpp({ sheetId, kortId, onAngret, onFeil }: {
  sheetId: string;
  kortId: string;
  onAngret: (kortIdA: string) => void;
  onFeil?: (feil: string | null) => void;
}) {
  const { t } = useTranslation();
  const [egenFeil, setEgenFeil] = useState<string | null>(null);
  const settFeil = onFeil ?? setEgenFeil;
  const angre = trpc.timer.dagsseddel.angreDelJobb.useMutation({
    onSuccess: (d: { kortIdA: string }) => {
      settFeil(null);
      onAngret(d.kortIdA);
    },
    onError: (e: { message: string }) => settFeil(e.message),
  });
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button
        type="button"
        data-angre-del-opp=""
        onClick={() => angre.mutate({ sheetId, kortId })}
        disabled={angre.isPending}
        title={t("timer.attestering.registrering.angreDelOppHjelp")}
        className="inline-flex items-center gap-1.5 rounded-md border border-gray-300 bg-white px-2.5 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
      >
        <Undo2 className="h-3.5 w-3.5" />
        {t("timer.attestering.registrering.angreDelOpp")}
      </button>
      {!onFeil && egenFeil && <span className="text-xs text-red-600">{egenFeil}</span>}
    </span>
  );
}

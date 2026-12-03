"use client";

import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Undo2 } from "lucide-react";
import { Button, Modal, Textarea } from "@sitedoc/ui";
import { kanBeOmRetur } from "@sitedoc/shared";
import { trpc } from "@/lib/trpc";

/**
 * R33-B (Kenneth 2026-12-03 «2 ett steg · 3 valgfri tekst · 4 … felter som er skjult når de ikke
 * er relevante»): arbeiderens [Be om retur] på en attestert/godkjent dag. Knappen vises bare der
 * `kanBeOmRetur` sier ja; kommentarfeltet står bare i dialogen; «Retur forespurt {{tid}}» står
 * bare mens forespørselen er åpen. Ellers tegnes ingenting.
 */
export function BeOmRetur({
  sheetId,
  status,
  harAttestertLinje,
  returForespurtVed,
}: {
  sheetId: string;
  status: string;
  harAttestertLinje: boolean;
  returForespurtVed: string | Date | null | undefined;
}) {
  const { t } = useTranslation();
  const utils = trpc.useUtils();
  const [aapen, setAapen] = useState(false);
  const [kommentar, setKommentar] = useState("");
  const [feil, setFeil] = useState<string | null>(null);
  const beOm = trpc.timer.dagsseddel.beOmRetur.useMutation({
    onSuccess: (_data: unknown) => {
      setAapen(false);
      setKommentar("");
      utils.timer.dagsseddel.hentMedId.invalidate({ id: sheetId });
    },
    onError: (e: { message: string }) => setFeil(e.message),
  });

  if (returForespurtVed) {
    return (
      <span data-retur-forespurt="" className="text-sm font-medium text-amber-800">
        {t("timer.returForesporsel.sendt", {
          tid: new Date(returForespurtVed).toLocaleString("no-NB", { dateStyle: "short", timeStyle: "short" }),
        })}
      </span>
    );
  }
  if (!kanBeOmRetur({ status, harAttestertLinje, returForespurtVed })) return null;

  return (
    <>
      <Button
        variant="secondary"
        data-be-om-retur=""
        title={t("timer.returForesporsel.knappTittel")}
        onClick={() => {
          setFeil(null);
          setAapen(true);
        }}
      >
        <Undo2 className="mr-2 h-4 w-4" />
        {t("timer.returForesporsel.knapp")}
      </Button>
      {aapen && (
        <Modal open={true} onClose={() => setAapen(false)} title={t("timer.returForesporsel.dialogTittel")}>
          <div className="space-y-4" data-be-om-retur-dialog="">
            <p className="text-sm text-gray-700">{t("timer.returForesporsel.dialogTekst")}</p>
            <Textarea
              label={t("timer.returForesporsel.kommentarEtikett")}
              placeholder={t("timer.returForesporsel.kommentarPlassholder")}
              value={kommentar}
              maxLength={1000}
              rows={3}
              onChange={(e) => setKommentar(e.target.value)}
            />
            {feil && <p className="text-sm text-sitedoc-error">{feil}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setAapen(false)}>
                {t("handling.avbryt")}
              </Button>
              <Button
                data-send-foresporsel=""
                loading={beOm.isPending}
                onClick={() => beOm.mutate({ id: sheetId, kommentar: kommentar.trim() || undefined })}
              >
                {t("timer.returForesporsel.send")}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}

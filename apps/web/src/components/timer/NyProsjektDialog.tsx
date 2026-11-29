"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button, Modal } from "@sitedoc/ui";
import { KnappMedForklaring } from "@/components/KnappMedForklaring";
import { type ProsjektForVelger, ProsjektRadVelger, ordneForVelger } from "./ProsjektRadVelger";

/**
 * «+ Legg til prosjekt» (Kenneth runde 6–7 «kortet er for lite … ved mange prosjekter trenges
 * søkfunksjon», runde 11 «legg til prosjektkort er alt for lite», runde 13 steg 5 «modalen er for
 * lav. den viser ikke prosjektlisten. scroll fungere heller ikke»). Prosjektlista ligger ÅPEN i
 * modalens midtfelt — ikke et nedtrekk: et nedtrekk i en lav modal ble klippet og dekket knappene.
 * Modalen er ca. 70 % av vinduets høyde (maks 48 rem, aldri høyere enn vinduet); søkefeltet står
 * fast øverst i midtfeltet, lista ruller under det, Avbryt/Legg til står i malens faste bunn.
 * Ett klikk velger; dobbeltklikk eller Enter på en rad legger til direkte.
 *
 * Gjelder KUN med `apenListe` («+ Legg til prosjekt»). Standard (`apenListe` udefinert) er
 * nedtrekket som før RETUR 3 — «Registrer timer» i prosjektkort-modus bruker det (Kenneth:
 * «Ikke rør prosjektkort registreringen. den er jo veldig bra som den er»).
 */
export const NY_PROSJEKT_HOYDE = "h-[70vh] max-h-[min(48rem,calc(100dvh-2rem))]";

export function NyProsjektDialog({
  tittel,
  ledigeProsjekter,
  onVelg,
  onLukk,
  apenListe = false,
}: {
  tittel?: string;
  /** Åpen liste med søk i høy modal (RETUR 3). Standard `false` = nedtrekk, som før. */
  apenListe?: boolean;
  ledigeProsjekter: ProsjektForVelger[];
  onVelg: (id: string) => void;
  onLukk: () => void;
}) {
  const { t } = useTranslation();
  const [valgtId, setValgtId] = useState<string | null>(null);
  const [sok, setSok] = useState("");

  const filtrerte = useMemo(() => {
    const q = sok.trim().toLowerCase();
    if (!q) return ledigeProsjekter;
    return ledigeProsjekter.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.internalProjectNumber?.toLowerCase().includes(q) ?? false),
    );
  }, [ledigeProsjekter, sok]);

  const { prosjekter: kunde, interne } = ordneForVelger(filtrerte);
  const grupper = [
    { navn: t("prosjektVelger.alleProsjekter"), rader: kunde },
    { navn: t("timer.internt"), rader: interne },
  ];
  const medOverskrift = kunde.length > 0 && interne.length > 0;

  const knapper = (
    <>
      <Button type="button" variant="secondary" onClick={onLukk}>
        {t("handling.avbryt")}
      </Button>
      <KnappMedForklaring sperret={!valgtId} forklaring={t("sperret.velgProsjekt")}>
        <Button
          type="button"
          onClick={() => valgtId && onVelg(valgtId)}
          disabled={!valgtId}
        >
          {t("handling.leggTil")}
        </Button>
      </KnappMedForklaring>
    </>
  );

  if (!apenListe) {
    // Som før RETUR 3 (`96cf003d`): `stor`, knapper i bunn, prosjektet velges i nedtrekket.
    return (
      <Modal
        open={true}
        onClose={onLukk}
        title={tittel ?? t("timer.leggTilProsjekt")}
        storrelse="stor"
        bunn={knapper}
      >
        <ProsjektRadVelger valgtId={valgtId} onVelg={setValgtId} prosjekter={ledigeProsjekter} />
      </Modal>
    );
  }

  return (
    <Modal
      open={true}
      onClose={onLukk}
      title={tittel ?? t("timer.leggTilProsjekt")}
      storrelse="stor"
      className={NY_PROSJEKT_HOYDE}
      bunn={knapper}
    >
      {/* `-top-2 -mt-2 pt-2`: står fast helt øverst i midtfeltet (over dets `pt-2`), så rader som
          ruller forbi ikke skimtes over søkefeltet. */}
      <div data-prosjekt-sok="" className="sticky -top-2 z-10 -mt-2 bg-white pb-2 pt-2">
        <div className="relative">
          <Search className="absolute left-2 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={sok}
            onChange={(e) => setSok(e.target.value)}
            placeholder={t("prosjektVelger.sok")}
            aria-label={t("prosjektVelger.sok")}
            className="w-full rounded border border-gray-300 py-2 pl-8 pr-2 text-sm"
            autoFocus
          />
        </div>
      </div>
      {filtrerte.length === 0 ? (
        <p data-prosjekt-tom="" className="px-3 py-6 text-center text-sm text-gray-500">
          {t("prosjektVelger.ingen")}
        </p>
      ) : (
        <ul data-prosjekt-liste="" className="divide-y divide-gray-100 rounded border border-gray-200">
          {grupper.flatMap((g) => [
            ...(medOverskrift && g.rader.length > 0
              ? [
                  <li
                    key={`gruppe-${g.navn}`}
                    data-prosjekt-gruppe=""
                    className="bg-gray-50 px-3 pb-1 pt-2 text-xs font-semibold uppercase text-gray-500"
                  >
                    {g.navn}
                  </li>,
                ]
              : []),
            ...g.rader.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  data-prosjekt-id={p.id}
                  aria-pressed={p.id === valgtId}
                  onClick={() => setValgtId(p.id)}
                  onDoubleClick={() => onVelg(p.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      onVelg(p.id);
                    }
                  }}
                  className={`flex w-full flex-col items-start px-3 py-2 text-left text-sm hover:bg-gray-50 ${
                    p.id === valgtId ? "bg-blue-50 ring-1 ring-inset ring-blue-300" : ""
                  }`}
                >
                  <span className="flex items-center gap-2 font-medium text-gray-900">
                    {p.name}
                    {p.type === "internt" && (
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-amber-700">
                        {t("timer.internt")}
                      </span>
                    )}
                  </span>
                  {p.internalProjectNumber && (
                    <span className="text-xs text-gray-500">{p.internalProjectNumber}</span>
                  )}
                </button>
              </li>
            )),
          ])}
        </ul>
      )}
    </Modal>
  );
}

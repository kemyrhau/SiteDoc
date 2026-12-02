"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useTranslation } from "react-i18next";
import { trpc } from "@/lib/trpc";
import { Spinner } from "@sitedoc/ui";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useFirma } from "@/kontekst/firma-kontekst";
import { RegistrerTimerKnapp } from "@/components/timer/RegistrerTimerKnapp";
import { lesUkeParam, medRetur, prosjektTimerAdresse, ukeIntervall } from "@/lib/tilbake-adresse";
import { spennerFlereAar, standardRegistrerDato, visDagDato } from "@/lib/registrerTimer";
import { formaterTimer } from "@/lib/tallformat";
import { StatusBadge } from "@/components/timer/StatusBadge";
import { useToppbarFiltre } from "@/hooks/useToppbarFiltre";
import { SonetonetSidehode } from "@/components/layout/SonetonetSidehode";

const STATUSER = ["draft", "sent", "returned", "accepted"] as const;
type StatusFilter = (typeof STATUSER)[number] | "alle";

type ListeRad = {
  id: string;
  dato: Date | string;
  status: string;
  totaltimer: number;
  antallRader: number;
  aktivitet: { id: string; navn: string; kode: string | null } | null;
};

// w2: dd.mm. som i attesteringen (Kenneths bilde: «17. nov.»). Uka kan spenne et årsskifte —
// da står året med.
function formatDato(d: Date | string, medAar = false): string {
  return visDagDato(d, medAar);
}

function ukestart(dato: Date): Date {
  const d = new Date(dato);
  const dag = d.getDay(); // 0 = Sun
  const offset = dag === 0 ? -6 : 1 - dag; // mandag som ukestart
  d.setDate(d.getDate() + offset);
  d.setHours(0, 0, 0, 0);
  return d;
}


export default function TimerListSide() {
  useToppbarFiltre({ byggeplass: false });
  const { t } = useTranslation();
  const params = useParams<{ prosjektId: string }>();
  const prosjektId = params.prosjektId;
  const { valgtFirma } = useFirma();

  const router = useRouter();
  const searchParams = useSearchParams();

  // w14 (TK2): uka og statusfilteret står i adressen (`?uke=`, `?status=`), så «Tilbake til
  // Timer» fra dagen lander på samme uke og filter. Ukjent/ugyldig verdi → denne uka / «Alle».
  const [ukeStart, setUkeStart] = useState<Date>(
    () => lesUkeParam(searchParams.get("uke")) ?? ukestart(new Date()),
  );
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(() => {
    const s = searchParams.get("status");
    return (STATUSER as readonly string[]).includes(s ?? "") ? (s as StatusFilter) : "alle";
  });
  const egenAdresse = prosjektTimerAdresse(prosjektId, ukeStart, statusFilter);

  function velg(uke: Date, status: StatusFilter) {
    setUkeStart(uke);
    setStatusFilter(status);
    router.replace(prosjektTimerAdresse(prosjektId, uke, status), { scroll: false });
  }

  const ukeSlutt = useMemo(() => {
    const d = new Date(ukeStart);
    d.setDate(d.getDate() + 6);
    return d;
  }, [ukeStart]);

  // O26 A (Kenneth 2026-11-26): «Vis timer for alle prosjekter, ingen filter». Lista viser alle
  // brukerens dagssedler i uka; prosjektet er bare forslag i «Registrer timer».
  const { data: rader, isLoading } = trpc.timer.dagsseddel.list.useQuery({
    // Ukefeilen (plan § 8.17): lokale datoer, ikke `toISOString()` av lokal midnatt.
    ...ukeIntervall(ukeStart),
    ...(statusFilter !== "alle" ? { status: statusFilter } : {}),
  });

  function endreUke(retning: -1 | 1) {
    const d = new Date(ukeStart);
    d.setDate(d.getDate() + 7 * retning);
    velg(d, statusFilter);
  }

  const ukenummer = (() => {
    // ISO-uke-nummerering
    const d = new Date(ukeStart);
    const torsdag = new Date(d);
    torsdag.setDate(d.getDate() + 3);
    const aar = torsdag.getFullYear();
    const start = new Date(aar, 0, 1);
    const dager = Math.floor(
      (torsdag.getTime() - start.getTime()) / (1000 * 60 * 60 * 24),
    );
    return Math.ceil((dager + start.getDay() + 1) / 7);
  })();

  const ukeMedAar = spennerFlereAar([ukeStart, ukeSlutt]);

  const ukeSum = useMemo(() => {
    const liste = (rader as unknown as ListeRad[] | undefined) ?? [];
    return liste.reduce((s, r) => s + (r.totaltimer ?? 0), 0);
  }, [rader]);

  return (
    <div className="max-w-5xl p-6">
      <SonetonetSidehode sone="prosjekt" className="mb-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold text-gray-900">
              {t("timer.tittel")}
            </h1>
            <p className="mt-1 text-sm text-gray-600">
              {t("timer.beskrivelse")}
            </p>
          </div>
          {/* w2 (B1): samme handling som på Mine timer — prosjektet er denne sidens. */}
          <RegistrerTimerKnapp
            organizationId={valgtFirma?.id ?? null}
            projectId={prosjektId}
            retur={egenAdresse}
            dato={standardRegistrerDato({ naa: new Date(), ukeStart })}
          />
        </div>
      </SonetonetSidehode>

      <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-gray-200 bg-white p-3">
        <button
          onClick={() => endreUke(-1)}
          className="rounded p-1.5 text-gray-500 hover:bg-gray-100 hover:text-gray-700"
          aria-label={t("timer.forrigeUke")}
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <span className="text-sm font-medium text-gray-900">
          {t("timer.ukeNr", { nr: ukenummer })} —{" "}
          {formatDato(ukeStart, ukeMedAar)} – {formatDato(ukeSlutt, ukeMedAar)}
          <span className="ml-2 text-gray-500">
            · {t("timer.ukeSum", { timer: formaterTimer(ukeSum) })}
          </span>
        </span>
        <button
          onClick={() => endreUke(1)}
          className="rounded p-1.5 text-gray-500 hover:bg-gray-100 hover:text-gray-700"
          aria-label={t("timer.nesteUke")}
        >
          <ChevronRight className="h-4 w-4" />
        </button>
        <button
          onClick={() => velg(ukestart(new Date()), statusFilter)}
          className="rounded px-3 py-1 text-xs font-medium text-sitedoc-primary hover:bg-sitedoc-primary/10"
        >
          {t("timer.idag")}
        </button>

        <div className="ml-auto flex items-center gap-2">
          <span className="text-sm text-gray-600">{t("timer.status")}:</span>
          <select
            value={statusFilter}
            onChange={(e) => velg(ukeStart, e.target.value as StatusFilter)}
            className="rounded border border-gray-300 px-2 py-1 text-sm"
          >
            <option value="alle">{t("timer.alleStatuser")}</option>
            {STATUSER.map((s) => (
              <option key={s} value={s}>
                {t(`timer.statusType.${s}`)}
              </option>
            ))}
          </select>
        </div>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <Spinner />
        </div>
      ) : !rader || rader.length === 0 ? (
        <div className="rounded-lg border border-gray-200 bg-white p-12 text-center">
          <p className="text-sm text-gray-500">{t("timer.ingenSedler")}</p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border border-gray-200 bg-white">
          <table className="w-full text-sm">
            <thead className="border-b border-gray-200 bg-gray-50">
              <tr className="text-left text-xs font-medium uppercase tracking-wide text-gray-500">
                <th className="px-3 py-3">{t("timer.kol.dato")}</th>
                <th className="px-3 py-3">{t("timer.kol.aktivitet")}</th>
                <th className="px-3 py-3 text-right">{t("timer.kol.timer")}</th>
                <th className="px-3 py-3 text-right">{t("timer.kol.rader")}</th>
                <th className="px-3 py-3">{t("timer.kol.status")}</th>
                <th className="px-3 py-3 text-right" />
              </tr>
            </thead>
            <tbody>
              {(rader as unknown as ListeRad[]).map((rad) => (
                <tr
                  key={rad.id}
                  className="border-b border-gray-100 last:border-b-0 hover:bg-gray-50"
                >
                  <td className="px-3 py-2 font-medium text-gray-900">
                    {formatDato(rad.dato, ukeMedAar)}
                  </td>
                  <td className="px-3 py-2 text-gray-600">
                    {rad.aktivitet?.navn ?? "—"}
                  </td>
                  <td className="px-3 py-2 text-right font-mono text-gray-900">
                    {formaterTimer(rad.totaltimer)}
                  </td>
                  <td className="px-3 py-2 text-right text-gray-600">
                    {rad.antallRader}
                  </td>
                  <td className="px-3 py-2">
                    <StatusBadge status={rad.status} />
                  </td>
                  <td className="px-3 py-2 text-right">
                    <Link
                      href={medRetur(`/dashbord/timer/${rad.id}`, egenAdresse)}
                      className="text-sm font-medium text-sitedoc-primary hover:underline"
                    >
                      {t("timer.aapne")}
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}


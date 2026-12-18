"use client";

import { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Save } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { KnappMedForklaring } from "@/components/KnappMedForklaring";
import { HjelpIkon } from "@/components/HjelpIkon";
import { useFirma } from "@/kontekst/firma-kontekst";

/* ------------------------------------------------------------------ */
/*  HelgNormSeksjon — H1a (B79, 2026-12-06)                            */
/*  «Lørdag/Søndag er arbeidsdag» med norm i timer. Uten avkrysning er */
/*  dagen ikke arbeidsdag (norm 0); avkrysning av sletter raden.       */
/* ------------------------------------------------------------------ */

type HelgDag = "lordag" | "sondag";
const HELG_DAGER: readonly HelgDag[] = ["lordag", "sondag"];

export function HelgNormSeksjon() {
  const { t } = useTranslation();
  const { valgtFirma } = useFirma();
  const orgId = valgtFirma?.id;

  const { data: normer } = trpc.timer.dagtypeNorm.hent.useQuery(
    { organizationId: orgId! },
    { enabled: !!orgId },
  );
  const { data: setting } = trpc.organisasjon.hentSetting.useQuery(
    { organizationId: orgId! },
    { enabled: !!orgId },
  );
  const utils = trpc.useUtils();
  const lagreMut = trpc.timer.dagtypeNorm.lagre.useMutation({
    onSuccess: () => {
      utils.timer.dagtypeNorm.hent.invalidate();
    },
  });

  const [aktiv, setAktiv] = useState<Record<HelgDag, boolean>>({ lordag: false, sondag: false });

  // RETUR 2 (Kenneth 2026-12-09: «ja, følg kalenderen»): en avkrysset helgedag får hverdagsnormen
  // fra firmakalenderen for datoen (`beregnDagensNorm`); raden betyr bare «arbeidsdag», og tallet
  // i den leses ikke. Kolonnen krever fortsatt et tall: en eksisterende rad beholder sitt, en ny
  // får firmaets dagsnorm (klampet til 0,25–24, som skjemaet krever).
  const radTall = (): number => {
    const n = setting?.dagsnorm != null ? Number(setting.dagsnorm) : 7.5;
    return Number.isFinite(n) ? Math.min(24, Math.max(0.25, Math.round(n * 100) / 100)) : 7.5;
  };

  useEffect(() => {
    if (normer) {
      setAktiv({ lordag: normer.lordag !== null, sondag: normer.sondag !== null });
    }
  }, [normer]);

  if (!orgId || !normer) return null;

  // RETUR 4 (Kenneth runde 52: «Lagreknappen er aktiv selv når ingenting er endret»): endret = minst
  // én avkrysning avviker fra det lagrede. Ikke et flagg — av og tilbake gir sperret igjen, og etter
  // lagring er skjemaet likt det lagrede selv om svaret er samme objekt (React Query structural sharing).
  const endret = HELG_DAGER.some((d) => aktiv[d] !== (normer[d] !== null));

  const tall = (d: HelgDag): number | null => (aktiv[d] ? normer[d] ?? radTall() : null);

  function lagre() {
    lagreMut.mutate({ organizationId: orgId!, lordag: tall("lordag"), sondag: tall("sondag") });
  }

  return (
    <div className="mt-6 rounded-lg border border-gray-200 bg-white p-6">
      <h2 className="mb-1 flex items-center gap-1.5 text-sm font-semibold text-gray-700">
        {t("firma.innstillinger.helgNorm.tittel")}
        <HjelpIkon tekst={t("firma.innstillinger.helgNorm.hjelpIkon")} etikett={t("hjelp.tittel")} />
      </h2>
      <p className="mb-3 text-xs text-gray-500">{t("firma.innstillinger.helgNorm.beskrivelse")}</p>

      <div className="space-y-2">
        {HELG_DAGER.map((d) => (
          <div key={d} className="flex flex-wrap items-center gap-3 rounded-md border border-gray-200 p-3">
            <label className="flex min-w-[12rem] cursor-pointer items-center gap-2 text-sm font-medium text-gray-900">
              <input
                type="checkbox"
                checked={aktiv[d]}
                onChange={(e) => {
                  const på = e.target.checked;
                  setAktiv((a) => ({ ...a, [d]: på }));
                }}
              />
              {t(d === "lordag" ? "firma.innstillinger.helgNorm.lordag" : "firma.innstillinger.helgNorm.sondag")}
            </label>
          </div>
        ))}
      </div>

      <div className="mt-4 flex items-center gap-3">
        <KnappMedForklaring
          sperret={!endret && !lagreMut.isPending}
          forklaring={t("sperret.ingenEndringer")}
        >
          <button
            onClick={lagre}
            disabled={!endret || lagreMut.isPending}
            className="inline-flex items-center gap-2 rounded-md bg-sitedoc-primary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            {t("firma.innstillinger.helgNorm.lagre")}
          </button>
        </KnappMedForklaring>
      </div>
      {lagreMut.isError && (
        <p className="mt-3 text-sm text-red-500">
          {t("firma.innstillinger.helgNorm.feil", { melding: lagreMut.error.message })}
        </p>
      )}
    </div>
  );
}


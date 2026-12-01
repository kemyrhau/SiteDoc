"use client";

import { usePathname } from "next/navigation";
import { useTranslation } from "react-i18next";
import { Spinner } from "@sitedoc/ui";
import { trpc } from "@/lib/trpc";
import { useProsjekt } from "@/kontekst/prosjekt-kontekst";
import { elementForProsjektSti, modulSynlig, type ModulKontekst } from "./sidebar-elementer";

/**
 * Hva vakta viser for en adresse under `/dashbord/[prosjektId]/…` (ren, testbar).
 * - «side»: sida krever ingen modul, eller modulen er på — vis sida som før.
 * - «laster»: sida krever en modul, og modullista er ikke hentet ennå.
 * - «ikkeAktivert»: sida krever en modul som er av (eller er skjult for gjest) — samme regel
 *   som menyen (`modulSynlig`).
 */
export type VaktUtfall = "side" | "laster" | "ikkeAktivert";

export function vaktUtfall(
  pathname: string,
  prosjektId: string,
  k: ModulKontekst & { modulerLaster: boolean },
): VaktUtfall {
  const element = elementForProsjektSti(pathname, prosjektId);
  if (!element || (!element.kreverModul && !element.kreverFirmaModul)) return "side";
  if (k.modulerLaster) return "laster";
  return modulSynlig(element, k) ? "side" : "ikkeAktivert";
}

/**
 * Sidevakt for modulskjulte prosjektsider (Kenneth 01.12: «Sider som bare skal finnes når en
 * modul er på, skal selv sjekke modulen, ikke bare menyen.»). Direkte adresse til en side
 * menyen skjuler gir «Modulen er ikke aktivert» i stedet for sida.
 */
export function ProsjektModulVakt({
  prosjektId,
  children,
}: {
  prosjektId: string;
  children: React.ReactNode;
}) {
  const { t } = useTranslation();
  const pathname = usePathname();
  const { valgtGjest } = useProsjekt();
  const { data: aktiveModuler, isLoading } = trpc.modul.hentForProsjekt.useQuery(
    { projectId: prosjektId },
    { enabled: !!prosjektId },
  );

  const utfall = vaktUtfall(pathname ?? "", prosjektId, {
    aktiveModuler,
    valgtGjest,
    modulerLaster: isLoading,
  });

  if (utfall === "laster") {
    return (
      <div className="flex flex-1 items-center justify-center">
        <Spinner size="lg" />
      </div>
    );
  }
  if (utfall === "ikkeAktivert") {
    return (
      <div className="flex-1 p-6">
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-6">
          <h2 className="text-base font-semibold text-amber-900">{t("prosjekt.modulIkkeAktivert.tittel")}</h2>
          <p className="mt-2 text-sm text-amber-800">{t("prosjekt.modulIkkeAktivert.beskrivelse")}</p>
        </div>
      </div>
    );
  }
  return <>{children}</>;
}

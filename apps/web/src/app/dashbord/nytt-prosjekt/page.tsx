"use client";

import { Suspense, useState } from "react";
import { useRouter } from "next/navigation";
import { useTilbakeAdresse } from "@/components/nivaa/TilbakeLenke";
import { useTranslation } from "react-i18next";
import { trpc } from "@/lib/trpc";
import { Card, Button, Input, Textarea } from "@sitedoc/ui";
import { Building2 } from "lucide-react";
import { useFirma } from "@/kontekst/firma-kontekst";
import { tilgangSok } from "@/lib/prosjekt-tilgang-linje";
import { invaliderProsjektlister } from "@/lib/invalider-prosjektlister";

// w14 (leveranse 2): siden leser `?retur` (useSearchParams) og er statisk — Next 14 krever Suspense-grense.
export default function NyttProsjektSide() {
  return (
    <Suspense fallback={null}>
      <NyttProsjektSideInnhold />
    </Suspense>
  );
}

function NyttProsjektSideInnhold() {
  const { t } = useTranslation();
  const router = useRouter();
  // w14 (TK26): «Avbryt» går dit brukeren kom fra (Firma › Prosjekter, firmaoppsettet), ellers
  // til prosjektvelgeren — også når siden åpnes direkte.
  const tilbake = useTilbakeAdresse({ href: "/dashbord", labelKey: "handling.avbryt" });
  const { valgtFirma, erSitedocAdmin, kanAdministrereFirma } = useFirma();
  const [navn, setNavn] = useState("");
  const [beskrivelse, setBeskrivelse] = useState("");
  const [adresse, setAdresse] = useState("");

  // Opprett-retten er delegerbar (2026-09-10): firma_admin ELLER prosjekt_oppretter.
  // Serveren er porten; UI-en speiler samme predikat via kanOpprette-queryen.
  const kanOppretteQuery = trpc.prosjekt.kanOpprette.useQuery(
    { organizationId: valgtFirma?.id ?? "" },
    { enabled: !!valgtFirma?.id },
  );
  const kanOpprette = kanAdministrereFirma || (kanOppretteQuery.data ?? false);

  // _data: unknown unngår TS2589 «Type instantiation excessively deep» som
  // utløses av Zod-required-felter på createProjectSchema (CLAUDE.md § tRPC).
  const utils = trpc.useUtils();
  const opprettMutation = trpc.prosjekt.opprett.useMutation({
    onSuccess: (_data: unknown) => {
      // Runde 26 funn 2: toppbaren og venstre prosjektliste (prosjektkonteksten: hentAlle/hentMine)
      // og Firma → Prosjekter skal vise det nye prosjektet straks, uten ny innlasting.
      invaliderProsjektlister(utils);
      const prosjekt = _data as {
        id: string;
        tilgang?: { lagtTil: number; avdelingBehandletSomManuell: number };
      };
      router.push(`/dashbord/${prosjekt.id}${tilgangSok(prosjekt.tilgang)}`);
    },
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!navn.trim()) return;
    // 2026-05-20: firma er nå påkrevd. Blokkér submit hvis ingen firma er valgt
    // i topbar-konteksten. Server-Zod avviser uansett, men UI gir tydelig signal.
    if (!valgtFirma?.id) return;
    // Delegerbar opprett-rett: firma_admin ∪ prosjekt_oppretter (server er porten).
    if (!kanOpprette) return;

    opprettMutation.mutate({
      name: navn.trim(),
      description: beskrivelse.trim() || undefined,
      address: adresse.trim() || undefined,
      organizationId: valgtFirma.id,
    });
  }

  // Opprett-gate: firma_admin ∪ prosjekt_oppretter. Vanlige ansatte kan ha
  // valgtFirma populert for innsyn, men skal ikke kunne opprette via UI. Vent på
  // query-svaret før no-access vises, ellers blinker den for en prosjekt_oppretter.
  if (!kanOpprette && !kanOppretteQuery.isLoading) {
    return (
      <div className="mx-auto max-w-2xl">
        <h2 className="mb-6 text-2xl font-bold">Nytt prosjekt</h2>
        <div className="flex items-start gap-2 rounded-lg border border-gray-200 bg-gray-50 p-3 text-sm text-gray-500">
          <Building2 className="mt-0.5 h-4 w-4 shrink-0" />
          <div>Du har ikke tilgang til å opprette prosjekt.</div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-2xl">
      <h2 className="mb-6 text-2xl font-bold">Nytt prosjekt</h2>

      {erSitedocAdmin && valgtFirma && (
        <div className="mb-4 flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm">
          <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-blue-700" />
          <div className="text-blue-900">
            {t("nyttProsjekt.opprettesFor", { firma: valgtFirma.name })}
          </div>
        </div>
      )}

      {/* 2026-05-20: firma er nå påkrevd. Vis tydelig varsel hvis ingen
          firma er valgt i topbaren — bruker må velge før Opprett er aktiv. */}
      {!valgtFirma && (
        <div className="mb-4 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm">
          <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <div className="text-amber-900">
            {t("nyttProsjekt.ingenFirma")}
          </div>
        </div>
      )}
      <Card>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <Input
            label="Prosjektnavn"
            placeholder="F.eks. Bjørvika Kontorbygg"
            value={navn}
            onChange={(e) => setNavn(e.target.value)}
            required
          />
          <Textarea
            label="Beskrivelse"
            placeholder="Beskriv prosjektet..."
            value={beskrivelse}
            onChange={(e) => setBeskrivelse(e.target.value)}
          />
          <Input
            label="Adresse"
            placeholder="F.eks. Dronning Eufemias gate 30, 0191 Oslo"
            value={adresse}
            onChange={(e) => setAdresse(e.target.value)}
          />
          <div className="flex gap-3 pt-2">
            <Button
              type="submit"
              loading={opprettMutation.isPending}
              disabled={!valgtFirma?.id || !navn.trim()}
            >
              Opprett prosjekt
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => router.push(tilbake?.href ?? "/dashbord")}
            >
              Avbryt
            </Button>
          </div>
          {opprettMutation.error && (
            <p className="text-sm text-sitedoc-error">
              {opprettMutation.error.message}
            </p>
          )}
        </form>
      </Card>
    </div>
  );
}

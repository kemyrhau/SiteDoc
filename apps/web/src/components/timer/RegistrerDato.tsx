"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslation } from "react-i18next";
import { trpc } from "@/lib/trpc";
import { useByggeplass } from "@/kontekst/byggeplass-kontekst";
import { lesTimerModus } from "@sitedoc/shared";
import {
  byggeplassForRegistrering,
  gyldigRegistrerDato,
  nyKortId,
  registrerLenke,
  standardAktivitetId,
  visDagDato,
} from "@/lib/registrerTimer";
import { lokalIsoDato } from "@/lib/tilbake-adresse";

/**
 * REGISTRER-DATO, delt (POST 2026-12-17 (5) del A): «+ Registrer timer» og vinduet «Gjenåpne
 * dagsseddel?» fører på en valgt dag på samme måte — `opprett` (finn-eller-lag) og så dagssiden med
 * `registrer=1`. Hooken bærer veien, `RegistrerDatoFelt` er feltet (Dato, datoinput til i dag,
 * hjelpetekst, knapp). Begge brukes av `RegistrerTimerKnapp` og `GjenaapneAnnenDato`.
 */

export const REGISTRER_AKTIV_KLASSE =
  "inline-flex shrink-0 items-center gap-1 rounded bg-sitedoc-primary px-3 py-2 text-sm font-medium text-white hover:bg-sitedoc-primary/90 disabled:opacity-60";

export function useRegistrerTimer({
  organizationId,
  projectId,
  retur,
}: {
  organizationId: string | null;
  /** Prosjektet fra toppen. Null = arbeideren velger på dagen. */
  projectId: string | null;
  retur?: string | null;
}) {
  const router = useRouter();
  const orgId = organizationId ?? undefined;
  const [feil, setFeil] = useState<string | null>(null);

  const { data: ansattStatus } = trpc.timer.dagsseddel.kanFoereTimer.useQuery({
    organizationId: orgId,
  });
  const kanFoereTimer = ansattStatus?.kanFoere ?? true;
  const ansattFirmanavn = ansattStatus?.firmanavn ?? "";

  const { data: arbeidstid } = trpc.organisasjon.hentArbeidstidDefaults.useQuery(
    { organizationId: organizationId ?? "" },
    { enabled: !!organizationId },
  );
  const prosjektkortModus = lesTimerModus(arbeidstid?.timerRegistreringsmodus) === "prosjektkort";

  const { data: aktiviteter } = trpc.timer.aktivitet.list.useQuery(
    { organizationId: orgId },
    { enabled: prosjektkortModus },
  );
  const { data: prosjekterRaw } = trpc.prosjekt.hentForTimer.useQuery(
    { organizationId: orgId },
    { enabled: prosjektkortModus },
  );
  const { data: byggeplasser } = trpc.bygning.hentForFirma.useQuery(
    { organizationId: organizationId ?? "" },
    { enabled: prosjektkortModus && !!organizationId },
  );
  const { aktivByggeplass } = useByggeplass();

  const opprett = trpc.timer.dagsseddel.opprett.useMutation({
    onError: (e: { message: string }) => setFeil(e.message),
  });

  const prosjekter = (prosjekterRaw ?? []) as unknown as { id: string }[];
  const kjentProsjekt = projectId && prosjekter.some((p) => p.id === projectId) ? projectId : null;
  const aktivitetId = standardAktivitetId(aktiviteter);
  const klar = !!aktivitetId && !!prosjekterRaw;

  /** `iso` = dagen jobben føres på (YYYY-MM-DD). Finnes seddelen, åpnes den (`eksisterte`). */
  function registrer(iso: string, foerNavigering?: () => void) {
    if (!aktivitetId) return;
    setFeil(null);
    opprett.mutate(
      {
        clientUuid: nyKortId(),
        aktivitetId,
        projectId: kjentProsjekt,
        byggeplassId: byggeplassForRegistrering({
          toppbarByggeplassId: aktivByggeplass?.id ?? null,
          projectId: kjentProsjekt,
          byggeplasser: byggeplasser as { id: string; projectId: string }[] | undefined,
        }),
        dato: iso,
        organizationId: orgId,
      },
      {
        // TS2589: eksplisitt param-type (opprett-outputen bærer Json-felt).
        onSuccess: (sheet: { id: string; eksisterte?: boolean }) => {
          foerNavigering?.();
          router.push(
            registrerLenke({
              sheetId: sheet.id,
              projectId: kjentProsjekt,
              eksisterte: !!sheet.eksisterte,
              retur,
            }),
          );
        },
      },
    );
  }

  return {
    kanFoereTimer,
    ansattFirmanavn,
    prosjektkortModus,
    klar,
    registrer,
    opptatt: opprett.isPending,
    feil,
  };
}

/**
 * Datofeltet fra «Velg dato»: Dato, datoinput (ingen dag etter i dag), hjelpeteksten og knappen
 * «Registrer timer <dato>». `sperret` = en gyldig dag som likevel ikke kan velges her.
 */
export function RegistrerDatoFelt({
  id,
  valgtDato,
  settValgtDato,
  onRegistrer,
  opptatt,
  sperret,
}: {
  id: string;
  valgtDato: string;
  settValgtDato: (iso: string) => void;
  onRegistrer: (iso: string) => void;
  opptatt: boolean;
  sperret?: (iso: string) => boolean;
}) {
  const { t } = useTranslation();
  const iDag = lokalIsoDato(new Date());
  const datoGyldig = gyldigRegistrerDato(valgtDato, new Date());
  const kan = datoGyldig && !sperret?.(valgtDato);
  return (
    <div data-testid="registrer-dato-felt">
      <label className="mb-1 block text-sm font-medium text-gray-700" htmlFor={id}>
        {t("timer.felt.dato")}
      </label>
      <input
        id={id}
        type="date"
        value={valgtDato}
        max={iDag}
        onChange={(e) => settValgtDato(e.target.value)}
        className="w-full rounded border border-gray-300 px-2 py-1.5 text-sm"
      />
      <p className="mt-2 text-xs text-gray-500">{t("timer.registrerDato.hint")}</p>
      <button
        type="button"
        data-testid="registrer-dato-knapp"
        onClick={() => onRegistrer(valgtDato)}
        disabled={!kan || opptatt}
        className={`${REGISTRER_AKTIV_KLASSE} mt-3 w-full justify-center`}
      >
        {datoGyldig
          ? t("timer.registrerDato.registrer", { dato: visDagDato(valgtDato, false) })
          : t("timer.registrerTimer")}
      </button>
    </div>
  );
}

/**
 * POST 2026-12-17 (5) del A: «Åpne annen dato» i vinduet «Gjenåpne dagsseddel?». Starter på vinduets
 * dag; den dagen åpnes ikke herfra («Gjenåpne» gjelder den). Bare i prosjektkort-modus og når
 * arbeideren kan føre timer — som «Velg dato» på «+ Registrer timer».
 */
export function GjenaapneAnnenDato({
  organizationId,
  projectId,
  retur,
  dagDato,
  foerNavigering,
}: {
  organizationId: string | null;
  projectId: string | null;
  retur?: string | null;
  /** Vinduets dag (YYYY-MM-DD). */
  dagDato: string;
  /** Lukker vinduet før dagssiden for den andre dagen åpnes. */
  foerNavigering?: () => void;
}) {
  const reg = useRegistrerTimer({ organizationId, projectId, retur });
  const [valgtDato, setValgtDato] = useState(dagDato);
  if (!reg.kanFoereTimer || !reg.prosjektkortModus) return null;
  return (
    <div className="border-t border-gray-200 pt-4">
      <RegistrerDatoFelt
        id="gjenaapne-annen-dato"
        valgtDato={valgtDato}
        settValgtDato={setValgtDato}
        onRegistrer={(iso) => reg.registrer(iso, foerNavigering)}
        opptatt={!reg.klar || reg.opptatt}
        sperret={(iso) => iso === dagDato}
      />
      {reg.feil && <p className="mt-2 text-xs text-red-600">{reg.feil}</p>}
    </div>
  );
}

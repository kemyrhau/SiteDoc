"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslation } from "react-i18next";
import { trpc } from "@/lib/trpc";
import { useFirma } from "@/kontekst/firma-kontekst";
import { useProsjekt } from "@/kontekst/prosjekt-kontekst";
import { Button, Input, Spinner } from "@sitedoc/ui";
import { KnappMedForklaring } from "@/components/KnappMedForklaring";
import { STANDARD_ARBEIDSTID_FALLBACK } from "@sitedoc/shared";
import { OppmoteSporsmaalModal } from "@/components/timer/OppmoteSporsmaalModal";
import { TilbakeLenke, useTilbakeAdresse } from "@/components/nivaa/TilbakeLenke";
import { RESERVE_MINE_TIMER, medRetur } from "@/lib/tilbake-adresse";
import { SokbarNedtrekk } from "@/components/timer/SokbarNedtrekk";
import { lesTallFelt } from "@/lib/tallFelt";

function nyUuid(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function iDag(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * «Ny dagsseddel» (web) — T.1 (2026-07-05): sedelen er dato-only på server
 * (DailySheet har ingen projectId; prosjekt persisteres per rad på
 * SheetTimer.projectId). D7 (web-paritet 2026-07-08): match mobil — krev
 * Prosjekt ved opprettelse. Prosjektet lagres IKKE på sedelen (ingen migrering);
 * det bæres videre til detalj-siden via `?nyttProsjekt=` som forhåndsåpner
 * prosjektgruppa og blir default for nye rader (UI/session-konsept, akkurat som
 * mobils lokale, usynkede daily_sheets.projectId).
 */
// w14: siden leser `?retur` (useSearchParams) og er statisk — Next 14 krever Suspense-grense.
export default function NyDagsseddelSide() {
  return (
    <Suspense fallback={null}>
      <NyDagsseddelSkjema />
    </Suspense>
  );
}

function NyDagsseddelSkjema() {
  const { t } = useTranslation();
  const router = useRouter();
  // w14 (TK4–TK5): lista som åpnet skjemaet. «Tilbake» og «Avbryt» går dit, og dagen arver den.
  const returParam = useSearchParams().get("retur");
  const tilbake = useTilbakeAdresse(RESERVE_MINE_TIMER);

  const [clientUuid] = useState(() => nyUuid());

  const [dato, setDato] = useState(iDag());
  const [projectId, setProjectId] = useState<string>("");
  // Prefyll-paritet med mobil (ny.tsx:104-156): mobil forhåndsvelger prosjekt via
  // GPS innenfor 500m. Web har ingen GPS, men kjenner det aktive prosjektet fra
  // toppbar-konteksten. `prosjektRortAvBruker` speiler mobils «aldri overstyr et
  // valg» — når bruker først rører velgeren (også ved å tømme den), slås
  // auto-prefyll av.
  const [prosjektRortAvBruker, setProsjektRortAvBruker] = useState(false);
  const [aktivitetId, setAktivitetId] = useState<string>("");
  const [pauseMin, setPauseMin] = useState(0);
  const [startAt, setStartAt] = useState("");
  const [endAt, setEndAt] = useState("");
  const [beskrivelse, setBeskrivelse] = useState("");
  const [feil, setFeil] = useState<string | null>(null);
  // Prefyll Fra/Til/pause fra firmaets KALENDER-EFFEKTIVE arbeidstid (paritet
  // med mobil, som speiler samme kilde via hentEffektivArbeidstidLokal —
  // tidene følger sommertid; halvdag endrer bare normen, ikke Fra/Til). R33-K (Kenneth 2026-12-03, valg a): Fra og Til
  // kan ikke redigeres — de følger alltid kalenderen/firmaet (også ved dato-endring).
  // `pauseManueltEndret` gjelder bare pausen, som fortsatt kan redigeres.
  const [pauseManueltEndret, setPauseManueltEndret] = useState(false);

  const { valgtFirma } = useFirma();
  const orgId = valgtFirma?.id ?? null;

  // Aktiv prosjektkontekst fra toppbaren (urlProsjektId ?? localStorage). På
  // firma-nivå-ruten kommer den fra localStorage; null når ingen er valgt.
  const { prosjektId: aktivProsjektId } = useProsjekt();

  const { data: aktiviteter, isLoading: aktiviteterLaster } =
    trpc.timer.aktivitet.list.useQuery({ organizationId: orgId ?? undefined });

  // D7: prosjektliste for arbeider (inkluderer interne prosjekter). Cast for å
  // unngå TS2589 (dyp Project-type) — samme mønster som detalj-siden.
  // Kenneth-vedtak 2026-10-09: timer følger innlogget firma. Send valgtFirma som
  // organizationId → lista viser bare prosjekter i DET firmaet (samme regel som
  // skrivingen), og serveren verifiserer tilgang.
  const { data: prosjekterRaw } = trpc.prosjekt.hentForTimer.useQuery({
    organizationId: orgId ?? undefined,
  });
  const prosjekter = useMemo(
    () =>
      (prosjekterRaw ?? []) as unknown as Array<{
        id: string;
        name: string;
        internalProjectNumber: string | null;
      }>,
    [prosjekterRaw],
  );

  // Kenneth-vedtak 2026-10-09 (2): egne timer kan bare føres av ansatte i det innloggede
  // firmaet. Serveren håndhever (FORBIDDEN); her gjør vi sperren SYNLIG — «Ny dagsseddel»
  // deaktiveres med forklaring i stedet for å feile ved innsending. Default: ikke sperr før
  // svaret er kjent (unngå å blokkere en ansatt på treg lasting — serveren er siste vakt).
  const { data: ansattStatus } = trpc.timer.dagsseddel.kanFoereTimer.useQuery({
    organizationId: orgId ?? undefined,
  });
  const kanFoereTimer = ansattStatus?.kanFoere ?? true;
  const ansattFirmanavn = ansattStatus?.firmanavn ?? valgtFirma?.name ?? "";

  // Prefyll prosjekt fra aktiv toppbar-kontekst — paritet med mobils GPS-forvalg.
  // Kun når: bruker ikke har rørt velgeren, feltet er tomt, en kontekst finnes,
  // og konteksten peker på et prosjekt som faktisk finnes i timer-lista. Ingen
  // aktiv kontekst (firmanivå) → tomt felt (uendret oppførsel).
  useEffect(() => {
    if (prosjektRortAvBruker || projectId) return;
    if (!aktivProsjektId) return;
    if (!prosjekter.some((p) => p.id === aktivProsjektId)) return;
    setProjectId(aktivProsjektId);
  }, [aktivProsjektId, prosjekter, prosjektRortAvBruker, projectId]);

  // Kalender-effektiv arbeidstid for valgt dato. Re-fetcher når `dato` endres.
  const { data: effektiv } = trpc.organisasjon.hentEffektivArbeidstid.useQuery(
    { organizationId: orgId ?? "", dato },
    { enabled: !!orgId },
  );

  useEffect(() => {
    if (effektiv) {
      setStartAt(effektiv.startTid);
      setEndAt(effektiv.sluttTid);
      if (!pauseManueltEndret) setPauseMin(effektiv.pauseMin);
    } else if (!orgId) {
      // Ingen firma-kontekst → fall tilbake til default-vindu.
      // ORDRE 2 STEG 1 (2026-08-20): delt kilde — @sitedoc/shared.
      setStartAt(STANDARD_ARBEIDSTID_FALLBACK.startTid);
      setEndAt(STANDARD_ARBEIDSTID_FALLBACK.sluttTid);
      if (!pauseManueltEndret) setPauseMin(STANDARD_ARBEIDSTID_FALLBACK.pauseMin);
    }
  }, [effektiv, orgId, pauseManueltEndret]);

  const opprett = trpc.timer.dagsseddel.opprett.useMutation({
    // LAG 2: eksplisitt param-type bryter den dype tRPC-inferensen (TS2589) —
    // opprett-outputen fikk normSnapshot (Json?), og Prismas rekursive JsonValue
    // blåser opp callback-typen (CLAUDE.md tRPC-fallgruve). Vi leser kun id + flagg.
    onSuccess: (sheet: { id: string; eksisterte?: boolean }) => {
      // D7: bær prosjektvalget til detalj-siden (forhåndsåpner gruppa + default
      // for rader). D1: hvis sedelen fantes fra før (eksisterte), signaliser det
      // så detalj-siden viser «dagen fantes alt»-notis (mobil-atferd) i stedet
      // for en feilmelding.
      const params = new URLSearchParams({ nyttProsjekt: projectId });
      if (sheet.eksisterte) params.set("aapnetEksisterende", "1");
      // w14 (TK5): `?retur` følger med uendret — tilbake fra dagen går til lista brukeren
      // startet fra, ikke til skjemaet.
      router.push(medRetur(`/dashbord/timer/${sheet.id}?${params.toString()}`, returParam));
    },
    onError: (e: { message: string }) => setFeil(e.message),
  });

  const defaultAktivitetId = useMemo(() => {
    if (!aktiviteter || aktiviteter.length === 0) return "";
    const anleggsarbeid = aktiviteter.find(
      (a) => a.navn === "Anleggsarbeid" && a.aktiv,
    );
    if (anleggsarbeid) return anleggsarbeid.id;
    const forsteAktiv = aktiviteter.find((a) => a.aktiv);
    if (forsteAktiv) return forsteAktiv.id;
    const forsteHvilkenSomHelst = aktiviteter[0];
    return forsteHvilkenSomHelst ? forsteHvilkenSomHelst.id : "";
  }, [aktiviteter]);

  const valgtAktivitetId = aktivitetId || defaultAktivitetId;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFeil(null);

    if (!kanFoereTimer) {
      setFeil(t("timer.ikkeAnsatt", { firma: ansattFirmanavn }));
      return;
    }

    if (!projectId) {
      setFeil(t("timer.feil.ingenProsjekt"));
      return;
    }

    if (!valgtAktivitetId) {
      setFeil(t("timer.feil.ingenAktivitet"));
      return;
    }

    function tilstartAt(verdi: string): string | null {
      if (!verdi) return null;
      return new Date(`${dato}T${verdi}:00`).toISOString();
    }

    opprett.mutate({
      clientUuid,
      aktivitetId: valgtAktivitetId,
      // SAK 1: send prosjektet så serveren auto-oppretter den første timer-raden
      // som dekker arbeidstidsvinduet (forslag, fritt redigerbart på detalj-siden).
      projectId,
      dato,
      startAt: tilstartAt(startAt),
      endAt: tilstartAt(endAt),
      pauseMin,
      beskrivelse: beskrivelse.trim() || null,
      // Lagre sedelen på det innloggede firmaet (ikke medlemskapet). Server verifiserer.
      organizationId: orgId ?? undefined,
    });
  }

  if (aktiviteterLaster) {
    return (
      <div className="flex items-center justify-center py-12">
        <Spinner />
      </div>
    );
  }

  return (
    <div className="max-w-2xl p-6">
      {kanFoereTimer && <OppmoteSporsmaalModal organizationId={orgId} />}
      <TilbakeLenke
        reserve={RESERVE_MINE_TIMER}
        className="mb-3 inline-flex items-center gap-1 text-sm text-sitedoc-primary hover:underline"
      />

      <h1 className="mb-1 text-2xl font-semibold text-gray-900">
        {t("timer.nyDagsseddel")}
      </h1>
      <p className="mb-6 text-sm text-gray-600">{t("timer.nyBeskrivelse")}</p>

      {!kanFoereTimer && (
        <div className="mb-6 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          {t("timer.ikkeAnsatt", { firma: ansattFirmanavn })}
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="space-y-5 rounded-lg border border-gray-200 bg-white p-6"
      >
        <div>
          <label className="mb-1 block text-sm font-medium text-gray-700">
            {t("timer.felt.dato")}
          </label>
          <Input
            type="date"
            value={dato}
            onChange={(e) => setDato(e.target.value)}
            required
          />
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-gray-700">
            {t("timer.felt.prosjekt")}
          </label>
          <SokbarNedtrekk
            value={projectId}
            onChange={(e) => {
              setProjectId(e.target.value);
              setProsjektRortAvBruker(true);
            }}
            className="w-full rounded border border-gray-300 px-3 py-2 text-sm"
            required
          >
            <option value="">{t("timer.velgProsjekt")}</option>
            {prosjekter.map((p) => (
              <option key={p.id} value={p.id}>
                {p.internalProjectNumber ? `${p.internalProjectNumber} — ` : ""}
                {p.name}
              </option>
            ))}
          </SokbarNedtrekk>
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-gray-700">
            {t("timer.felt.aktivitet")}
          </label>
          <SokbarNedtrekk
            value={valgtAktivitetId}
            onChange={(e) => setAktivitetId(e.target.value)}
            className="w-full rounded border border-gray-300 px-3 py-2 text-sm"
            required
          >
            <option value="">{t("timer.velgAktivitet")}</option>
            {aktiviteter?.map((a) => (
              <option key={a.id} value={a.id} disabled={!a.aktiv}>
                {a.navn}
              </option>
            ))}
          </SokbarNedtrekk>
        </div>

        <div className="rounded-md border border-gray-200 p-3">
          <h3 className="text-sm font-semibold text-gray-900">
            {t("timer.arbeidstidIDag")}
          </h3>
          <p className="mb-3 text-xs text-gray-500">
            {t("timer.arbeidstidIDagBeskrivelse")}
          </p>
          <div className="grid grid-cols-3 gap-3">
            {/* R33-K: Fra og Til er ren tekst fra kalenderen/firmaet — tid rettes på radene. */}
            <div>
              <p className="mb-1 block text-sm font-medium text-gray-700">
                {t("timer.felt.startTid")}
              </p>
              <p className="py-2 text-sm text-gray-900" data-testid="ramme-fra">
                {startAt || "—"}
              </p>
            </div>
            <div>
              <p className="mb-1 block text-sm font-medium text-gray-700">
                {t("timer.felt.sluttTid")}
              </p>
              <p className="py-2 text-sm text-gray-900" data-testid="ramme-til">
                {endAt || "—"}
              </p>
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700">
                {t("timer.felt.pauseMin")}
              </label>
              <Input
                type="number"
                min={0}
                value={pauseMin}
                onChange={(e) => {
                  setPauseMin(parseInt(lesTallFelt(e) || "0"));
                  setPauseManueltEndret(true);
                }}
              />
            </div>
          </div>
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-gray-700">
            {t("timer.felt.beskrivelse")}
            <span className="ml-1 text-xs text-gray-400">
              ({t("label.valgfritt")})
            </span>
          </label>
          <textarea
            value={beskrivelse}
            onChange={(e) => setBeskrivelse(e.target.value)}
            rows={3}
            className="w-full rounded border border-gray-300 px-3 py-2 text-sm"
          />
        </div>

        {feil && <p className="text-sm text-red-600">{feil}</p>}

        <div className="flex items-center justify-between border-t border-gray-200 pt-4">
          <p className="text-xs text-gray-500">{t("timer.nyHjelpetekst")}</p>
          <div className="flex gap-3">
            <Button
              type="button"
              variant="secondary"
              onClick={() => router.push(tilbake?.href ?? RESERVE_MINE_TIMER.href)}
            >
              {t("handling.avbryt")}
            </Button>
            <KnappMedForklaring
              sperret={(!kanFoereTimer || !projectId) && !opprett.isPending}
              forklaring={
                !kanFoereTimer
                  ? t("timer.ikkeAnsatt", { firma: ansattFirmanavn })
                  : t("sperret.velgProsjekt")
              }
            >
              <Button type="submit" disabled={opprett.isPending || !projectId || !kanFoereTimer}>
                {opprett.isPending ? t("handling.lagrer") : t("timer.opprett")}
              </Button>
            </KnappMedForklaring>
          </div>
        </div>
      </form>
    </div>
  );
}

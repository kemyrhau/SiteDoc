"use client";

import { useState, useMemo, useId, Fragment } from "react";
import { useProsjekt } from "@/kontekst/prosjekt-kontekst";
import { trpc } from "@/lib/trpc";
import { Spinner, Button, Modal } from "@sitedoc/ui";
import { useTranslation } from "react-i18next";
import {
  ChevronDown,
  ChevronRight,
  User,
  Users,
  FileText,
  Mail,
  Phone,
  ArrowRight,
  Send,
  ClipboardCheck,
  CheckCircle2,
  X,
  Plus,
  Trash2,
  Pencil,
  Anchor,
} from "lucide-react";
import {
  LeggTilMedlemDropdown,
  InviterNyMedlemModal,
} from "../_components/dokumentflyt-komponenter";
import { HjelpKnapp, HjelpFane } from "@/components/hjelp/HjelpModal";
import { FlytAdminContext, useFlytAdmin } from "../_components/flyt-admin-kontekst";
import { HmsFlytKort } from "@/components/hms/HmsFlytKort";
import { nesteAutoFarge, FARGE_MAP as FAGGRUPPE_FARGER } from "../_components/faggruppe-farger";
import type { DokumentflytMedlemData } from "../_components/dokumentflyt-komponenter";
import { useToppbarFiltre } from "@/hooks/useToppbarFiltre";
import { useMutasjonsFeil, MutasjonsFeil } from "@/components/MutasjonsFeil";
import { KnappMedForklaring } from "@/components/KnappMedForklaring";
import { PersonNavn } from "@/components/PersonNavn";
import { FjernMedlemModal } from "../_components/FjernMedlemModal";
import { MalKategoriMerke } from "@/components/MalKategoriMerke";
import { godkjenningKoblingGrunn } from "@sitedoc/shared";
import { GodkjenningKoblingGrunn } from "@/components/GodkjenningKoblingGrunn";
import { grupperFlyterPaaFaggruppe, finnBerorteFlyter } from "../_components/flyt-gruppering";

/** Nøkkel i utvidet-settet for gruppen «Uten faggruppe» (F13c 4A). */
const UTEN_FAGGRUPPE = "__uten_faggruppe__";

/* ------------------------------------------------------------------ */
/*  Typer                                                              */
/* ------------------------------------------------------------------ */

interface Faggruppe {
  id: string;
  name: string;
  color: string | null;
  industry: string | null;
  ansvarligId: string | null;
}

interface ProsjektMedlem {
  id: string;
  role: string;
  user: {
    id: string;
    name: string | null;
    email: string;
    phone: string | null;
  };
  faggruppeKoblinger: Array<{
    faggruppe: { id: string; name: string };
  }>;
}

interface DokumentflytMedlem {
  id: string;
  rolle: string;
  erHovedansvarlig: boolean;
  hovedansvarligPersonId?: string | null;
  kanRedigere: boolean;
  steg: number;
  faggruppe?: { id: string; name: string } | null;
  projectMember?: { id: string; user: { id: string; name: string | null } } | null;
  group?: { id: string; name: string } | null;
  hovedansvarligPerson?: { id: string; user: { id: string; name: string | null } } | null;
}

type DokumentflytRolle = "registrator" | "bestiller" | "utforer" | "godkjenner";

interface RolleKonfig {
  rolle: DokumentflytRolle;
  label?: string | null;
}

interface Dokumentflyt {
  id: string;
  name: string;
  /** Bundet flyt (bundet-flyt-tegning 2026-09-16): dokumentene kan ikke flyttes til andre flyter. */
  bundet: boolean;
  faggruppeId: string | null;
  roller: RolleKonfig[];
  medlemmer: DokumentflytMedlem[];
  maler: Array<{ template: { id: string; name: string; category: string; domain?: string | null } }>;
}

/* ------------------------------------------------------------------ */
/*  BundetFlytVelger — to radiovalg (ramme 1), gjenbrukt i opprett     */
/* ------------------------------------------------------------------ */

function BundetFlytVelger({ bundet, onEndre }: { bundet: boolean; onEndre: (v: boolean) => void }) {
  const { t } = useTranslation();
  const valg: Array<{ verdi: boolean; navn: string; forklaring: string }> = [
    { verdi: false, navn: t("dokumentflyt.bundet.friNavn"), forklaring: t("dokumentflyt.bundet.friForklaring") },
    { verdi: true, navn: t("dokumentflyt.bundet.bundetNavn"), forklaring: t("dokumentflyt.bundet.bundetForklaring") },
  ];
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-400">
        {t("dokumentflyt.bundet.seksjon")}
      </legend>
      {valg.map((v) => {
        const valgt = bundet === v.verdi;
        return (
          <label
            key={String(v.verdi)}
            className={`flex cursor-pointer gap-2.5 rounded-lg border px-3 py-1.5 ${
              valgt ? "border-sitedoc-primary bg-blue-50/50" : "border-gray-100 hover:border-gray-300"
            }`}
          >
            <input
              type="radio"
              name="bundet-flyt"
              checked={valgt}
              onChange={() => onEndre(v.verdi)}
              className="mt-0.5 shrink-0 accent-sitedoc-primary"
            />
            <span className="flex flex-col">
              <span className="flex items-center gap-1 text-sm font-medium text-gray-800">
                {v.navn}
                {v.verdi && <Anchor className="h-3.5 w-3.5 text-gray-400" />}
              </span>
              <span className="text-[11px] leading-snug text-gray-500">{v.forklaring}</span>
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}

/* ------------------------------------------------------------------ */
/*  Fargeprikk                                                         */
/* ------------------------------------------------------------------ */

const FARGE_MAP: Record<string, string> = {
  "red": "bg-red-500", "orange": "bg-orange-500", "amber": "bg-amber-500",
  "yellow": "bg-yellow-500", "lime": "bg-lime-500", "green": "bg-green-500",
  "emerald": "bg-emerald-500", "teal": "bg-teal-500", "cyan": "bg-cyan-500",
  "sky": "bg-sky-500", "blue": "bg-blue-500", "indigo": "bg-indigo-500",
  "violet": "bg-violet-500", "purple": "bg-purple-500", "fuchsia": "bg-fuchsia-500",
  "pink": "bg-pink-500", "rose": "bg-rose-500", "slate": "bg-slate-500",
};

function FaggruppeFargePrikk({ farge }: { farge: string | null }) {
  const bg = farge ? FARGE_MAP[farge] ?? "bg-gray-400" : "bg-gray-400";
  return <span className={`inline-block h-3 w-3 rounded-full ${bg} shrink-0`} />;
}

// MalKategoriMerke er flyttet til `@/components/MalKategoriMerke` (delt med malbyggeren og opprett-velgeren).

/* ------------------------------------------------------------------ */
/*  NyDokumentflytKnapp                                                */
/* ------------------------------------------------------------------ */

function NyDokumentflytKnapp({ faggruppeId, prosjektId }: { faggruppeId: string; prosjektId: string }) {
  const { t } = useTranslation();
  const erFlytAdmin = useFlytAdmin();
  const utils = trpc.useUtils();
  const mutFeil = useMutasjonsFeil();
  const [visInput, setVisInput] = useState(false);
  const [navn, setNavn] = useState("");
  const [bundet, setBundet] = useState(false);
  const navnFeltId = useId();

  const opprettMutation = trpc.dokumentflyt.opprett.useMutation({
    onSuccess: () => {
      mutFeil.nullstill();
      utils.dokumentflyt.hentForProsjekt.invalidate({ projectId: prosjektId });
      setVisInput(false);
      setNavn("");
      setBundet(false);
    },
    onError: mutFeil.onError,
  });

  // G: kun admin kan opprette ny dokumentflyt (server-gatet) — skjul hele knappen for ikke-admin.
  if (!erFlytAdmin) return null;

  if (!visInput) {
    return (
      <button
        onClick={() => setVisInput(true)}
        className="flex items-center gap-1.5 rounded-md border border-dashed border-gray-300 px-3 py-2 text-xs text-gray-400 hover:border-gray-400 hover:text-gray-600"
      >
        <Plus className="h-3.5 w-3.5" />
        {t("dokumentflyt.nyDokumentflyt")}
      </button>
    );
  }

  const lukk = () => { setVisInput(false); setNavn(""); setBundet(false); };
  const opprett = () => {
    if (navn.trim()) opprettMutation.mutate({ projectId: prosjektId, faggruppeId, name: navn.trim(), bundet });
  };

  // Navnet er det påkrevde feltet; knappen er sperret så lenge det er tomt. `manglerNavn`
  // skiller «tomt navn»-sperren fra `isPending`-sperren: kun den første får forklaring
  // (ved isPending er `loading`-spinneren alt signalet).
  const manglerNavn = !navn.trim();

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-gray-200 bg-gray-50/50 p-3">
      {/* Løft navnefeltet til primært: synlig label + påkrevd-markør over selve inputen, plassert
          først. Det er det påkrevde feltet — det skal veie tyngre enn det valgfrie flytvalget. */}
      <div className="flex flex-col gap-1">
        <label htmlFor={navnFeltId} className="text-sm font-semibold text-gray-700">
          {t("dokumentflyt.navnLabel")}{" "}
          <span className="text-sitedoc-error" aria-hidden="true">*</span>
        </label>
        <input
          id={navnFeltId}
          type="text"
          value={navn}
          onChange={(e) => setNavn(e.target.value)}
          placeholder={t("dokumentflyt.dokumentflytNavn")}
          aria-required="true"
          className="rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-blue-400 focus:outline-none focus:ring-1 focus:ring-blue-400"
          autoFocus
          onKeyDown={(e) => {
            if (e.key === "Enter" && navn.trim()) opprett();
            if (e.key === "Escape") lukk();
          }}
        />
      </div>
      {/* Ramme 1: to radiovalg — default («Fri flyt · standard») synlig som ord, ikke bryterstilling. */}
      <BundetFlytVelger bundet={bundet} onEndre={setBundet} />
      <div className="flex items-center gap-2">
        <KnappMedForklaring sperret={manglerNavn && !opprettMutation.isPending} forklaring={t("dokumentflyt.opprettManglerNavn")}>
          <Button
            size="sm"
            onClick={opprett}
            disabled={manglerNavn || opprettMutation.isPending}
            loading={opprettMutation.isPending}
          >
            {t("handling.opprett")}
          </Button>
        </KnappMedForklaring>
        <Button size="sm" variant="secondary" onClick={lukk}>
          {t("handling.avbryt")}
        </Button>
      </div>
      <MutasjonsFeil melding={mutFeil.feil} />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  DokumentflytKort — tittel med redigering/sletting + flytbokser     */
/* ------------------------------------------------------------------ */

interface MalInfo {
  id: string;
  name: string;
  category: string;
  prefix: string | null;
}

function DokumentflytKort({
  df, prosjektId,
  alleFaggrupper, alleMedlemmer, alleGrupper, gruppeOppslag, gruppeMedlemNavn,
  alleMaler, alleDokumentflyter,
}: {
  df: Dokumentflyt;
  prosjektId: string;
  alleFaggrupper: Faggruppe[];
  alleMedlemmer: ProsjektMedlem[];
  alleGrupper: Array<{ id: string; name: string }>;
  gruppeOppslag: Map<string, Set<string>>;
  gruppeMedlemNavn: Map<string, Array<{ navn: string; projectMemberId: string; gruppeMedlemId: string; erAdmin: boolean }>>;
  alleMaler: MalInfo[];
  alleDokumentflyter: Dokumentflyt[];
}) {
  const { t } = useTranslation();
  const erFlytAdmin = useFlytAdmin();
  const utils = trpc.useUtils();
  const mutFeil = useMutasjonsFeil();
  const [erRedigering, setErRedigering] = useState(false);
  const [navn, setNavn] = useState(df.name);

  const [visMalVelger, setVisMalVelger] = useState(false);

  const oppdaterMutation = trpc.dokumentflyt.oppdater.useMutation({
    onSuccess: () => {
      mutFeil.nullstill();
      utils.dokumentflyt.hentForProsjekt.invalidate({ projectId: prosjektId });
      setErRedigering(false);
    },
    onError: mutFeil.onError,
  });

  const slettMutation = trpc.dokumentflyt.slett.useMutation({
    onSuccess: () => {
      mutFeil.nullstill();
      utils.dokumentflyt.hentForProsjekt.invalidate({ projectId: prosjektId });
    },
    onError: mutFeil.onError,
  });

  // Ramme 2: bind/åpne flyten etterpå — bekreftelsesmodal med konsekvenstekst (kun prosjektadmin).
  const [visBundetModal, setVisBundetModal] = useState(false);
  const settBundet = (verdi: boolean) => {
    oppdaterMutation.mutate(
      { id: df.id, projectId: prosjektId, bundet: verdi },
      { onSuccess: () => setVisBundetModal(false) },
    );
  };

  const tilknyttedeMalIder = new Set(df.maler.map((m) => m.template.id));

  const toggleMal = (malId: string) => {
    const nyeIds = tilknyttedeMalIder.has(malId)
      ? [...tilknyttedeMalIder].filter((id) => id !== malId)
      : [...tilknyttedeMalIder, malId];
    oppdaterMutation.mutate({ id: df.id, projectId: prosjektId, templateIds: nyeIds });
  };

  return (
    <div className="rounded-lg border border-gray-200 bg-white p-3">
      {/* Tittel med redigering */}
      <div className="mb-3 flex items-center gap-2">
        <FileText className="h-4 w-4 text-gray-400 shrink-0" />
        {erRedigering ? (
          <div className="flex flex-1 items-center gap-2">
            <input
              type="text"
              value={navn}
              onChange={(e) => setNavn(e.target.value)}
              className="flex-1 rounded border border-gray-300 px-2 py-1 text-sm font-semibold text-gray-700 focus:border-blue-400 focus:outline-none"
              autoFocus
              onKeyDown={(e) => {
                if (e.key === "Enter" && navn.trim()) {
                  oppdaterMutation.mutate({ id: df.id, projectId: prosjektId, name: navn.trim() });
                }
                if (e.key === "Escape") { setErRedigering(false); setNavn(df.name); }
              }}
            />
            <button
              onClick={() => slettMutation.mutate({ id: df.id, projectId: prosjektId })}
              className="rounded p-1 text-gray-400 hover:bg-red-100 hover:text-red-600"
              title={t("handling.slett")}
            >
              <Trash2 className="h-4 w-4" />
            </button>
            <button
              onClick={() => { setErRedigering(false); setNavn(df.name); }}
              className="rounded p-1 text-gray-400 hover:bg-gray-100"
              title={t("handling.avbryt")}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <>
            {erFlytAdmin ? (
              <button
                onClick={() => setErRedigering(true)}
                className="text-left text-sm font-semibold text-gray-700 hover:text-blue-600"
                title={t("handling.rediger")}
              >
                {df.name}
              </button>
            ) : (
              // G: ikke-admin ser navnet som ren tekst (ingen rediger-trigger).
              <span className="text-left text-sm font-semibold text-gray-700">{df.name}</span>
            )}
            {/* Ramme 4: anker rett etter navnet — kun på bundne flyter (fri flyt = ingen symbol). */}
            {df.bundet && (
              <Anchor className="h-3.5 w-3.5 shrink-0 text-gray-400" aria-label={t("dokumentflyt.bundet.ankerTooltip")} />
            )}
            <span className="flex-1" />
            {/* Ramme 2: bind/åpne-bryter — kun admin, åpner bekreftelsesmodal med konsekvenstekst. */}
            {erFlytAdmin && (
              <button
                onClick={() => setVisBundetModal(true)}
                className="shrink-0 rounded p-1 text-gray-300 hover:bg-gray-100 hover:text-gray-600"
                title={df.bundet ? t("dokumentflyt.bundet.aapneHandling") : t("dokumentflyt.bundet.bindHandling")}
              >
                <Anchor className={`h-3.5 w-3.5 ${df.bundet ? "text-sitedoc-primary" : ""}`} />
              </button>
            )}
          </>
        )}
      </div>

      {/* Ramme 2: bekreftelsesmodal (bind/åpne), begge veier, med konsekvenstekst. */}
      <Modal
        open={visBundetModal}
        onClose={() => setVisBundetModal(false)}
        title={df.bundet
          ? t("dokumentflyt.bundet.aapneTittel", { navn: df.name })
          : t("dokumentflyt.bundet.bindTittel", { navn: df.name })}
        className="max-w-md"
      >
        <div className="flex flex-col gap-4">
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-relaxed text-amber-900">
            {df.bundet ? (
              <div>{t("dokumentflyt.bundet.aapneK1")}</div>
            ) : (
              <>
                <div>{t("dokumentflyt.bundet.bindK1")}</div>
                <div className="mt-1">{t("dokumentflyt.bundet.bindK2")}</div>
                <div className="mt-1">{t("dokumentflyt.bundet.bindK3")}</div>
              </>
            )}
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              onClick={() => setVisBundetModal(false)}
              className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50"
            >
              {t("handling.avbryt")}
            </button>
            <button
              onClick={() => settBundet(!df.bundet)}
              disabled={oppdaterMutation.isPending}
              className="flex items-center gap-1.5 rounded-lg bg-sitedoc-primary px-3 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {!df.bundet && <Anchor className="h-4 w-4" />}
              {df.bundet ? t("dokumentflyt.bundet.aapneKnapp") : t("dokumentflyt.bundet.bindKnapp")}
            </button>
          </div>
        </div>
      </Modal>

      <MutasjonsFeil melding={mutFeil.feil} />

      {/* Visuell flyt — dynamiske bokser basert på konfigurerte roller */}
      <DynamiskFlyt
        df={df}
        prosjektId={prosjektId}
        alleFaggrupper={alleFaggrupper}
        alleMedlemmer={alleMedlemmer}
        alleGrupper={alleGrupper}
        gruppeOppslag={gruppeOppslag}
        gruppeMedlemNavn={gruppeMedlemNavn}
      />

      {/* Maler */}
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        {df.maler.map((m) =>
          erFlytAdmin ? (
            <button
              key={m.template.id}
              onClick={() => toggleMal(m.template.id)}
              className="group/mal inline-flex items-center gap-1 rounded bg-gray-100 px-2 py-0.5 text-xs text-gray-500 hover:bg-red-50 hover:text-red-500"
              title={t("handling.fjern")}
            >
              <MalKategoriMerke category={m.template.category} />
              {m.template.name}
              <X className="h-3 w-3 opacity-0 group-hover/mal:opacity-100" />
            </button>
          ) : (
            // G: ikke-admin ser malen, men kan ikke fjerne den (ingen X-trigger).
            <span
              key={m.template.id}
              className="inline-flex items-center gap-1 rounded bg-gray-100 px-2 py-0.5 text-xs text-gray-500"
            >
              <MalKategoriMerke category={m.template.category} />
              {m.template.name}
            </span>
          ),
        )}
        {erFlytAdmin && (
        <div className="relative">
          <button
            onClick={() => setVisMalVelger(!visMalVelger)}
            className="inline-flex items-center gap-1 rounded border border-dashed border-gray-300 px-2 py-0.5 text-xs text-gray-400 hover:border-gray-400 hover:text-gray-600"
          >
            <Plus className="h-3 w-3" />
            {t("dokumentflyt.leggTilMal")}
          </button>
          {visMalVelger && (
            <div className="absolute left-0 top-full z-10 mt-1 max-h-60 w-64 overflow-y-auto rounded-lg border border-gray-200 bg-white shadow-lg">
              {alleMaler.length === 0 ? (
                <div className="px-3 py-2 text-xs text-gray-400">{t("dokumentflyt.ingenMaler")}</div>
              ) : (
                <>
                  {/* Godkjenningsmaler kobles til flyter som andre maler (Kenneth 2026-12-19, godkjenning § 8 rad 1). */}
                  {["sjekkliste", "oppgave", "godkjenning"].map((kat) => {
                    // TILLEGG 2/3 (godkjenning): valg som bryter «én godkjenningsmal alene i flyten» vises
                    // deaktivert med grunnen (samme regel og tekst som serveren). Tilknyttede kan alltid fjernes.
                    const flytKategorier = df.maler.map((fm) => fm.template.category);
                    const malerIKat = alleMaler.filter((m) => m.category === kat);
                    if (malerIKat.length === 0) return null;
                    return (
                      <div key={kat}>
                        <div className="sticky top-0 bg-gray-50 px-3 py-1 text-[10px] font-semibold uppercase tracking-wide text-gray-400">
                          {kat === "sjekkliste" ? t("nav.sjekklister") : kat === "godkjenning" ? t("nav.godkjenning") : t("nav.oppgaver")}
                        </div>
                        {malerIKat.map((mal) => {
                          const erTilknyttet = tilknyttedeMalIder.has(mal.id);
                          const grunn = erTilknyttet ? null : godkjenningKoblingGrunn(flytKategorier, mal.category);
                          return (
                            <button
                              key={mal.id}
                              onClick={() => toggleMal(mal.id)}
                              disabled={grunn !== null}
                              className={`flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs ${grunn ? "cursor-not-allowed text-gray-400" : "hover:bg-gray-50"} ${erTilknyttet ? "text-blue-600 font-medium" : grunn ? "" : "text-gray-600"}`}
                            >
                              <span className={`h-3.5 w-3.5 shrink-0 rounded border flex items-center justify-center ${erTilknyttet ? "border-blue-500 bg-blue-500 text-white" : "border-gray-300"}`}>
                                {erTilknyttet && <span className="text-[10px]">✓</span>}
                              </span>
                              <span className="flex-1">
                                {mal.name}
                                {grunn && <GodkjenningKoblingGrunn grunn={grunn} />}
                              </span>
                              {mal.prefix && <span className="text-gray-400">{mal.prefix}</span>}
                            </button>
                          );
                        })}
                      </div>
                    );
                  })}
                </>
              )}
              <div className="border-t border-gray-100 px-3 py-1.5">
                <button onClick={() => setVisMalVelger(false)} className="text-xs text-gray-400 hover:text-gray-600">
                  {t("handling.lukk")}
                </button>
              </div>
            </div>
          )}
        </div>
        )}

      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  FlytBoks — viser rolle med grupper og enkeltpersoner               */
/* ------------------------------------------------------------------ */

const FLYT_FARGER: Record<string, { border: string; bg: string; tittel: string; tekst: string; ikon: string; prikkBg: string; prikkRing: string }> = {
  gray: { border: "border-gray-200", bg: "bg-gray-50/50", tittel: "text-gray-600", tekst: "text-gray-500", ikon: "text-gray-400", prikkBg: "bg-gray-500", prikkRing: "ring-gray-200" },
  blue: { border: "border-blue-200", bg: "bg-blue-50/50", tittel: "text-blue-600", tekst: "text-blue-500", ikon: "text-blue-400", prikkBg: "bg-blue-500", prikkRing: "ring-blue-200" },
  purple: { border: "border-purple-200", bg: "bg-purple-50/50", tittel: "text-purple-600", tekst: "text-purple-500", ikon: "text-purple-400", prikkBg: "bg-purple-500", prikkRing: "ring-purple-200" },
  green: { border: "border-green-200", bg: "bg-green-50/50", tittel: "text-green-600", tekst: "text-green-500", ikon: "text-green-400", prikkBg: "bg-green-500", prikkRing: "ring-green-200" },
};

const ROLLE_KONFIG: Record<string, { farge: string; ikonNavn: string; tittelNoekkel: string; rekkefølge: number }> = {
  registrator: { farge: "gray", ikonNavn: "FileEdit", tittelNoekkel: "dokumentflyt.registrator", rekkefølge: 0 },
  bestiller: { farge: "blue", ikonNavn: "Send", tittelNoekkel: "dokumentflyt.bestiller", rekkefølge: 1 },
  utforer: { farge: "purple", ikonNavn: "ClipboardCheck", tittelNoekkel: "dokumentflyt.utforer", rekkefølge: 2 },
  godkjenner: { farge: "green", ikonNavn: "CheckCircle2", tittelNoekkel: "dokumentflyt.godkjenner", rekkefølge: 3 },
};

/**
 * Leddposisjon (steg) for en rolle-boks, avledet fra flytens medlemmer — SAMME rå steg
 * som dokumentet nummererer med (FlytIndikator via byggPosisjonsLedd, gruppert på m.steg).
 * Da kan de to flatene refereres til hverandre. Rolle uten medlemmer har ingen posisjon
 * ennå → null. Flere medlemmer på samme rolle deler steg → min er representanten.
 */
function stegForRolle(medlemmer: DokumentflytMedlem[], rolle: string): number | null {
  const medl = medlemmer.filter((m) => m.rolle === rolle);
  if (medl.length === 0) return null;
  return Math.min(...medl.map((m) => m.steg));
}

/**
 * Sorter rolle-konfig på flytens POSISJON (steg), ikke på rollerangering. Rangeringen er
 * kun sekundær tiebreak (og styrer fortsatt hvilken rolle som *foreslås* ved leggTilRolle)
 * — den bestemmer ikke lenger visningsrekkefølgen. Roller uten posisjon (ingen medlemmer)
 * sorteres sist.
 */
function sorterRollerPaaSteg(roller: RolleKonfig[], medlemmer: DokumentflytMedlem[]): RolleKonfig[] {
  return [...roller].sort((a, b) => {
    const sa = stegForRolle(medlemmer, a.rolle);
    const sb = stegForRolle(medlemmer, b.rolle);
    if (sa !== sb) {
      if (sa === null) return 1;
      if (sb === null) return -1;
      return sa - sb;
    }
    return (ROLLE_KONFIG[a.rolle]?.rekkefølge ?? 99) - (ROLLE_KONFIG[b.rolle]?.rekkefølge ?? 99);
  });
}

function RolleIkon({ rolle }: { rolle: string }) {
  switch (rolle) {
    case "registrator": return <Pencil className="h-3 w-3" />;
    case "bestiller": return <Send className="h-3 w-3" />;
    case "utforer": return <ClipboardCheck className="h-3 w-3" />;
    case "godkjenner": return <CheckCircle2 className="h-3 w-3" />;
    default: return <FileText className="h-3 w-3" />;
  }
}

function DynamiskFlyt({
  df, prosjektId, alleFaggrupper, alleMedlemmer, alleGrupper, gruppeOppslag, gruppeMedlemNavn,
}: {
  df: Dokumentflyt;
  prosjektId: string;
  alleFaggrupper: Faggruppe[];
  alleMedlemmer: ProsjektMedlem[];
  alleGrupper: Array<{ id: string; name: string }>;
  gruppeOppslag: Map<string, Set<string>>;
  gruppeMedlemNavn: Map<string, Array<{ navn: string; projectMemberId: string; gruppeMedlemId: string; erAdmin: boolean }>>;
}) {
  const { t } = useTranslation();
  const erFlytAdmin = useFlytAdmin();
  const utils = trpc.useUtils();
  const mutFeil = useMutasjonsFeil();
  const [visLeggTilRolle, setVisLeggTilRolle] = useState(false);
  const [redigerLabel, setRedigerLabel] = useState<string | null>(null);
  const [labelVerdi, setLabelVerdi] = useState("");

  const oppdaterRollerMutation = trpc.dokumentflyt.oppdaterRoller.useMutation({
    onSuccess: () => {
      mutFeil.nullstill();
      utils.dokumentflyt.hentForProsjekt.invalidate({ projectId: prosjektId });
    },
    onError: mutFeil.onError,
  });

  // Roller fra df.roller (stabile, persistert i DB)
  const konfigRoller = (df.roller ?? []) as RolleKonfig[];

  // Grupper medlemmer per rolle
  const rollerMedMedlemmer = new Map<string, DokumentflytMedlem[]>();
  for (const m of df.medlemmer) {
    const liste = rollerMedMedlemmer.get(m.rolle) ?? [];
    liste.push(m);
    rollerMedMedlemmer.set(m.rolle, liste);
  }

  // Sorter boksene på flytens posisjon (steg), ikke på rollerangering (delt hjelper).
  const sortertRoller = sorterRollerPaaSteg(konfigRoller, df.medlemmer);

  // Roller som kan legges til (ikke allerede konfigurert)
  const rolleRekkefølge: DokumentflytRolle[] = ["registrator", "bestiller", "utforer", "godkjenner"];
  const eksisterendeRoller = new Set(konfigRoller.map((r) => r.rolle));
  const tilgjengeligeRoller = rolleRekkefølge.filter((r) => !eksisterendeRoller.has(r));

  const leggTilRolle = (rolle: DokumentflytRolle) => {
    const nyeRoller: RolleKonfig[] = [...konfigRoller, { rolle, label: null }];
    nyeRoller.sort((a, b) => (ROLLE_KONFIG[a.rolle]?.rekkefølge ?? 99) - (ROLLE_KONFIG[b.rolle]?.rekkefølge ?? 99));
    oppdaterRollerMutation.mutate({ id: df.id, projectId: prosjektId, roller: nyeRoller });
    setVisLeggTilRolle(false);
  };

  const fjernRolle = (rolle: string) => {
    const harMedlemmer = (rollerMedMedlemmer.get(rolle) ?? []).length > 0;
    if (harMedlemmer && !confirm(t("dokumentflyt.bekreftFjernRolle"))) return;
    const nyeRoller = konfigRoller.filter((r) => r.rolle !== rolle);
    oppdaterRollerMutation.mutate({ id: df.id, projectId: prosjektId, roller: nyeRoller });
  };

  const lagreLabel = (rolle: string, label: string) => {
    const nyeRoller = konfigRoller.map((r) =>
      r.rolle === rolle ? { ...r, label: label.trim() || null } : r
    );
    oppdaterRollerMutation.mutate({ id: df.id, projectId: prosjektId, roller: nyeRoller });
    setRedigerLabel(null);
  };

  return (
    <div>
      <div className="flex items-stretch gap-0 flex-wrap">
      {sortertRoller.map((rk, idx) => {
        const konfig = ROLLE_KONFIG[rk.rolle];
        if (!konfig) return null;
        const medlemmer = rollerMedMedlemmer.get(rk.rolle) ?? [];
        const erFørst = idx === 0;
        const erSist = idx === sortertRoller.length - 1 && tilgjengeligeRoller.length === 0;
        const visTittel = rk.label ?? t(konfig.tittelNoekkel);

        return (
          <Fragment key={rk.rolle}>
            {idx > 0 && (
              <div className="flex items-center px-2">
                <ArrowRight className="h-5 w-5 text-gray-300" />
              </div>
            )}
            <FlytBoks
              tittel={visTittel}
              nummer={stegForRolle(df.medlemmer, rk.rolle)}
              ikon={<RolleIkon rolle={rk.rolle} />}
              farge={konfig.farge}
              avrunding={erFørst && erSist ? "rounded-lg" : erFørst ? "rounded-l-lg" : erSist ? "rounded-r-lg" : ""}
              dokumentflytId={df.id}
              rolle={rk.rolle}
              medlemmer={medlemmer}
              prosjektId={prosjektId}
              faggrupper={alleFaggrupper}
              alleMedlemmer={alleMedlemmer}
              alleGrupper={alleGrupper}
              gruppeOppslag={gruppeOppslag}
              gruppeMedlemNavn={gruppeMedlemNavn}
              onFjernRolle={() => fjernRolle(rk.rolle)}
              redigerLabel={redigerLabel === rk.rolle}
              labelVerdi={labelVerdi}
              onStartRedigerLabel={() => { setRedigerLabel(rk.rolle); setLabelVerdi(rk.label ?? ""); }}
              onLabelEndring={setLabelVerdi}
              onLagreLabel={() => lagreLabel(rk.rolle, labelVerdi)}
              onAvbrytLabel={() => setRedigerLabel(null)}
            />
          </Fragment>
        );
      })}

      {/* Melding ved tom flyt */}
      {konfigRoller.length === 0 && tilgjengeligeRoller.length > 0 && !visLeggTilRolle && (
        <span className="text-xs text-gray-400 italic self-center mr-2">{t("dokumentflyt.ingenRoller")}</span>
      )}

      {/* + Legg til rolle — G: kun admin (server-gatet). */}
      {erFlytAdmin && tilgjengeligeRoller.length > 0 && (
        <>
          {konfigRoller.length > 0 && (
            <div className="flex items-center px-2">
              <ArrowRight className="h-5 w-5 text-gray-300" />
            </div>
          )}
          {visLeggTilRolle ? (
            <div className="flex flex-col items-start gap-1 rounded-lg border border-dashed border-gray-300 bg-gray-50/50 px-3 py-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-gray-400">{t("dokumentflyt.velgRolle")}</span>
              {tilgjengeligeRoller.map((rolle) => {
                const konfig = ROLLE_KONFIG[rolle];
                if (!konfig) return null;
                return (
                  <button
                    key={rolle}
                    onClick={() => leggTilRolle(rolle)}
                    className={`flex items-center gap-1.5 rounded px-2 py-1 text-xs hover:bg-gray-100 ${FLYT_FARGER[konfig.farge]?.tittel ?? "text-gray-500"}`}
                  >
                    <RolleIkon rolle={rolle} />
                    {t(konfig.tittelNoekkel)}
                  </button>
                );
              })}
              <button onClick={() => setVisLeggTilRolle(false)} className="text-xs text-gray-400 hover:text-gray-600 mt-1">
                {t("handling.avbryt")}
              </button>
            </div>
          ) : (
            <button
              onClick={() => setVisLeggTilRolle(true)}
              className="flex items-center gap-1.5 rounded-lg border border-dashed border-gray-300 px-3 py-2 text-xs text-gray-400 hover:border-gray-400 hover:text-gray-600 self-stretch"
            >
              <Plus className="h-3.5 w-3.5" />
              {t("dokumentflyt.leggTilRolle")}
            </button>
          )}
        </>
      )}
      </div>
      <MutasjonsFeil melding={mutFeil.feil} />
    </div>
  );
}

function FlytBoks({
  tittel,
  nummer,
  ikon,
  farge,
  avrunding,
  dokumentflytId,
  rolle,
  medlemmer,
  prosjektId,
  faggrupper,
  alleMedlemmer,
  alleGrupper,
  gruppeOppslag,
  gruppeMedlemNavn,
  onFjernRolle,
  redigerLabel = false,
  labelVerdi = "",
  onStartRedigerLabel,
  onLabelEndring,
  onLagreLabel,
  onAvbrytLabel,
}: {
  tittel: string;
  nummer?: number | null;
  ikon: JSX.Element;
  farge: string;
  avrunding: string;
  dokumentflytId: string;
  rolle: string;
  medlemmer: DokumentflytMedlem[];
  prosjektId: string;
  faggrupper: Faggruppe[];
  alleMedlemmer: ProsjektMedlem[];
  alleGrupper: Array<{ id: string; name: string }>;
  gruppeOppslag: Map<string, Set<string>>;
  gruppeMedlemNavn: Map<string, Array<{ navn: string; projectMemberId: string; gruppeMedlemId: string; erAdmin: boolean }>>;
  onFjernRolle?: () => void;
  redigerLabel?: boolean;
  labelVerdi?: string;
  onStartRedigerLabel?: () => void;
  onLabelEndring?: (v: string) => void;
  onLagreLabel?: () => void;
  onAvbrytLabel?: () => void;
}) {
  const { t } = useTranslation();
  const erFlytAdmin = useFlytAdmin();
  const utils = trpc.useUtils();
  const mutFeil = useMutasjonsFeil();
  const [visInviterNy, setVisInviterNy] = useState(false);
  const [utvidetGruppe, setUtvidetGruppe] = useState<Set<string>>(new Set());
  const f = FLYT_FARGER[farge] ?? FLYT_FARGER.blue!;

  const settHovedansvarligMutation = trpc.dokumentflyt.settHovedansvarlig.useMutation({
    onSuccess: () => {
      mutFeil.nullstill();
      utils.dokumentflyt.hentForProsjekt.invalidate({ projectId: prosjektId });
    },
    onError: mutFeil.onError,
  });

  // Fjerning går via bekreftelsesmodalen (myk avslutning, ballen flyttes — L1).
  const [fjernes, setFjernes] = useState<{ id: string; navn: string } | null>(null);

  const settGruppeHovedansvarligMutation = trpc.dokumentflyt.settGruppeHovedansvarlig.useMutation({
    onSuccess: () => {
      mutFeil.nullstill();
      utils.dokumentflyt.hentForProsjekt.invalidate({ projectId: prosjektId });
    },
    onError: mutFeil.onError,
  });

  const settKanRedigereMutation = trpc.dokumentflyt.settKanRedigere.useMutation({
    onSuccess: () => {
      mutFeil.nullstill();
      utils.dokumentflyt.hentForProsjekt.invalidate({ projectId: prosjektId });
    },
    onError: mutFeil.onError,
  });

  // Del medlemmer i grupper og enkeltpersoner
  const gruppeMedlemmer = medlemmer.filter((m) => !!m.group);
  const enkeltpersoner = medlemmer.filter((m) => !m.group && !!m.projectMember);
  const harBegge = gruppeMedlemmer.length > 0 && enkeltpersoner.length > 0;

  // Finn gruppetilhørighet for en enkeltperson
  function finnGrupper(projectMemberId: string): string[] {
    const gruppeNavn: string[] = [];
    for (const [gruppeId, medlemIder] of gruppeOppslag.entries()) {
      if (medlemIder.has(projectMemberId)) {
        const gruppe = alleGrupper.find((g) => g.id === gruppeId);
        if (gruppe) gruppeNavn.push(gruppe.name);
      }
    }
    return gruppeNavn;
  }

  function renderHovedansvarligPrikk(m: DokumentflytMedlem) {
    // G: ikke-admin ser prikken som statisk statusindikator (kan ikke sette/fjerne hovedansvarlig).
    if (!erFlytAdmin) {
      return (
        <span
          className={`shrink-0 rounded-full ${
            m.erHovedansvarlig
              ? `h-2.5 w-2.5 ${f.prikkBg} ring-2 ${f.prikkRing}`
              : "h-2.5 w-2.5 border border-gray-300"
          }`}
        />
      );
    }
    return (
      <button
        onClick={(e) => {
          e.stopPropagation();
          settHovedansvarligMutation.mutate({
            id: m.id,
            projectId: prosjektId,
            erHovedansvarlig: !m.erHovedansvarlig,
          });
        }}
        className={`shrink-0 rounded-full transition-all ${
          m.erHovedansvarlig
            ? `h-2.5 w-2.5 ${f.prikkBg} ring-2 ${f.prikkRing}`
            : "h-2.5 w-2.5 border border-gray-300 hover:bg-gray-400 hover:border-gray-400"
        }`}
        title={m.erHovedansvarlig ? t("dokumentflyt.fjernHovedansvarlig") : t("dokumentflyt.settHovedansvarlig")}
      />
    );
  }

  function renderKanRedigereToggle(m: DokumentflytMedlem) {
    // G: ikke-admin ser rettighet som statisk merke (kan ikke bytte leser/redigerer).
    if (!erFlytAdmin) {
      return (
        <span
          className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium ${
            m.kanRedigere ? "text-gray-400" : "bg-amber-100 text-amber-700"
          }`}
        >
          {m.kanRedigere ? t("dokumentflyt.redigerer") : t("dokumentflyt.leserRettighet")}
        </span>
      );
    }
    return (
      <button
        onClick={(e) => {
          e.stopPropagation();
          settKanRedigereMutation.mutate({
            id: m.id,
            projectId: prosjektId,
            kanRedigere: !m.kanRedigere,
          });
        }}
        className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium transition-all ${
          m.kanRedigere
            ? "text-gray-400 hover:bg-gray-100 hover:text-gray-600"
            : "bg-amber-100 text-amber-700"
        }`}
        title={m.kanRedigere ? t("dokumentflyt.settLeser") : t("dokumentflyt.settRedigerer")}
      >
        {m.kanRedigere ? t("dokumentflyt.redigerer") : t("dokumentflyt.leserRettighet")}
      </button>
    );
  }

  // Eksisterende medlemmer som DokumentflytMedlemData for dropdown-filtrering
  const eksisterende = medlemmer as unknown as DokumentflytMedlemData[];

  const handleLagtTil = () => {
    utils.dokumentflyt.hentForProsjekt.invalidate({ projectId: prosjektId });
  };

  return (
    <div className={`group/boks flex-1 ${avrunding} border ${f.border} ${f.bg} px-3 py-2`}>
      <div className={`mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide ${f.tittel}`}>
        {ikon}
        {nummer != null && <span className="font-normal text-gray-400">{nummer}.</span>}
        {redigerLabel ? (
          <input
            type="text"
            value={labelVerdi}
            onChange={(e) => onLabelEndring?.(e.target.value)}
            placeholder={tittel}
            className="flex-1 rounded border border-gray-300 px-1.5 py-0.5 text-xs font-semibold uppercase focus:border-blue-400 focus:outline-none"
            autoFocus
            onKeyDown={(e) => {
              if (e.key === "Enter") onLagreLabel?.();
              if (e.key === "Escape") onAvbrytLabel?.();
            }}
            onBlur={() => onLagreLabel?.()}
          />
        ) : erFlytAdmin ? (
          <button
            onClick={() => onStartRedigerLabel?.()}
            className="hover:underline"
            title={t("dokumentflyt.redigerRollenavn")}
          >
            {tittel}
          </button>
        ) : (
          // G: ikke-admin ser rollenavnet som ren tekst (ingen rediger-trigger).
          <span>{tittel}</span>
        )}
        {erFlytAdmin && onFjernRolle && (
          <button
            onClick={onFjernRolle}
            className="ml-auto rounded p-0.5 text-gray-300 opacity-0 group-hover/boks:opacity-100 hover:bg-red-100 hover:text-red-500 transition-opacity"
            title={t("dokumentflyt.fjernRolle")}
          >
            <X className="h-3 w-3" />
          </button>
        )}
      </div>

      {/* B10: tomt ledd — samme tilstand som en nyopprettet rolle uten medlemmer. */}
      {erFlytAdmin && medlemmer.length === 0 && (
        <div className="mb-1 rounded border border-amber-200 bg-amber-50 px-2 py-1 text-xs text-amber-800">
          {t("dokumentflyt.leddTomt")}
        </div>
      )}

      {/* Grupper — klikkbar for å se medlemmer */}
      {gruppeMedlemmer.map((m) => {
        const gruppeId = m.group?.id;
        const erUtvidet = gruppeId ? utvidetGruppe.has(gruppeId) : false;
        const medlemNavn = gruppeId ? gruppeMedlemNavn.get(gruppeId) ?? [] : [];

        return (
          <div key={m.id} className="mb-0.5">
            <div className="group/medlem flex items-center gap-1.5 text-sm text-gray-700">
              {renderHovedansvarligPrikk(m)}
              <button
                onClick={() => {
                  if (!gruppeId) return;
                  setUtvidetGruppe((prev) => {
                    const ny = new Set(prev);
                    ny.has(gruppeId) ? ny.delete(gruppeId) : ny.add(gruppeId);
                    return ny;
                  });
                }}
                className="flex flex-1 items-center gap-1.5 hover:underline"
              >
                <Users className={`h-3.5 w-3.5 ${f.ikon} shrink-0`} />
                <span className="font-medium">{m.group?.name}</span>
                {medlemNavn.length > 0 && (
                  <span className="text-xs text-gray-400">({medlemNavn.length})</span>
                )}
              </button>
              {renderKanRedigereToggle(m)}
              {erFlytAdmin && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setFjernes({ id: m.id, navn: m.group?.name ?? "" });
                  }}
                  className="rounded p-0.5 opacity-0 transition-opacity group-hover/medlem:opacity-100 hover:bg-red-100 hover:text-red-600"
                  title={t("handling.fjern")}
                >
                  <X className="h-3 w-3 text-gray-400" />
                </button>
              )}
            </div>
            {erUtvidet && medlemNavn.length > 0 && (
              <div className="ml-5 mt-0.5 mb-1 space-y-0.5">
                {medlemNavn.map((gm) => {
                  const erHA = m.hovedansvarligPersonId === gm.projectMemberId;
                  return (
                    <div key={gm.gruppeMedlemId} className="flex items-center gap-1.5 text-xs text-gray-600">
                      {erFlytAdmin ? (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            settGruppeHovedansvarligMutation.mutate({
                              id: m.id,
                              projectId: prosjektId,
                              hovedansvarligPersonId: erHA ? null : gm.projectMemberId,
                            });
                          }}
                          className={`shrink-0 rounded-full transition-all ${
                            erHA
                              ? `h-2 w-2 ${f.prikkBg} ring-2 ${f.prikkRing}`
                              : "h-2 w-2 border border-gray-300 hover:bg-gray-400 hover:border-gray-400"
                          }`}
                          title={erHA ? t("dokumentflyt.fjernHovedansvarlig") : t("dokumentflyt.settHovedansvarlig")}
                        />
                      ) : (
                        // G: ikke-admin ser statisk statusprikk (kan ikke sette gruppe-hovedansvarlig).
                        <span
                          className={`shrink-0 rounded-full ${
                            erHA ? `h-2 w-2 ${f.prikkBg} ring-2 ${f.prikkRing}` : "h-2 w-2 border border-gray-300"
                          }`}
                        />
                      )}
                      <User className={`h-3 w-3 ${f.ikon} shrink-0`} />
                      <PersonNavn prosjektId={prosjektId} navn={gm.navn} projectMemberId={gm.projectMemberId} />
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}

      {/* Skillelinje */}
      {harBegge && <div className="border-t border-dashed border-gray-200 my-1.5" />}

      {/* Enkeltpersoner med gruppetag */}
      {enkeltpersoner.map((m) => {
        const personNavn = m.projectMember?.user?.name;
        const grupperNavn = m.projectMember ? finnGrupper(m.projectMember.id) : [];

        return (
          <div key={m.id} className="group/medlem mb-0.5 flex items-center gap-1.5 text-sm">
            {renderHovedansvarligPrikk(m)}
            <User className={`h-3 w-3 ${f.ikon} shrink-0`} />
            <span className="flex min-w-0 flex-1 text-gray-700">
              <PersonNavn prosjektId={prosjektId} navn={personNavn} projectMemberId={m.projectMember?.id} />
            </span>
            {grupperNavn.length > 0 && (
              <span className="text-[11px] text-gray-400">
                · {grupperNavn.join(", ")}
              </span>
            )}
            {renderKanRedigereToggle(m)}
            {erFlytAdmin && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setFjernes({ id: m.id, navn: personNavn ?? "" });
                }}
                className="rounded p-0.5 opacity-0 transition-opacity group-hover/medlem:opacity-100 hover:bg-red-100 hover:text-red-600"
                title={t("handling.fjern")}
              >
                <X className="h-3 w-3 text-gray-400" />
              </button>
            )}
          </div>
        );
      })}

      {/* Legg til — grupper eller personer via dropdown */}
      <div className="mt-1">
        <LeggTilMedlemDropdown
          dokumentflytId={dokumentflytId}
          prosjektId={prosjektId}
          rolle={rolle}
          steg={1}
          faggrupper={[]}
          medlemmer={alleMedlemmer.map((m) => ({ id: m.id, user: { name: m.user.name, email: m.user.email } }))}
          grupper={alleGrupper}
          eksisterende={eksisterende}
          onLagtTil={handleLagtTil}
          onInviterNy={() => setVisInviterNy(true)}
        />
      </div>

      <MutasjonsFeil melding={mutFeil.feil} />

      <FjernMedlemModal
        medlem={fjernes}
        prosjektId={prosjektId}
        rolleNavn={tittel}
        kandidaterUtenfor={alleMedlemmer
          .filter((pm) => !enkeltpersoner.some((m) => m.projectMember?.id === pm.id))
          .map((pm) => ({ id: pm.id, navn: pm.user.name ?? pm.user.email }))}
        onClose={() => setFjernes(null)}
        onFjernet={handleLagtTil}
      />

      {/* Inviter ny person modal */}
      <InviterNyMedlemModal
        open={visInviterNy}
        onClose={() => setVisInviterNy(false)}
        prosjektId={prosjektId}
        dokumentflytId={dokumentflytId}
        rolle={rolle}
        steg={1}
        onFerdig={handleLagtTil}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Hovedkomponent                                                     */
/* ------------------------------------------------------------------ */

export default function KontakterSide() {
  useToppbarFiltre({ byggeplass: false });
  const { prosjektId } = useProsjekt();
  const { t } = useTranslation();
  const [utvidetFaggruppe, setUtvidetFaggruppe] = useState<Set<string>>(new Set());
  const [nyFaggruppeNavn, setNyFaggruppeNavn] = useState("");
  const [visNyFaggruppe, setVisNyFaggruppe] = useState(false);
  const [redigerFaggruppe, setRedigerFaggruppe] = useState<string | null>(null);
  const [redigerFgNavn, setRedigerFgNavn] = useState("");
  const [redigerFgFarge, setRedigerFgFarge] = useState<string | null>(null);
  const [visFargeVelger, setVisFargeVelger] = useState(false);
  // F13c B: slett faggruppe via modal som viser berørte flyter og ledd.
  const [slettFaggruppeMaal, setSlettFaggruppeMaal] = useState<{ id: string; name: string } | null>(null);

  // Hent data
  const { data: faggrupper, isLoading: e1 } = trpc.faggruppe.hentForProsjekt.useQuery(
    { projectId: prosjektId! },
    { enabled: !!prosjektId },
  );
  const { data: medlemmer, isLoading: e2 } = trpc.medlem.hentForProsjekt.useQuery(
    { projectId: prosjektId! },
    { enabled: !!prosjektId },
  );
  const { data: dokumentflyter, isLoading: e3 } = trpc.dokumentflyt.hentForProsjekt.useQuery(
    { projectId: prosjektId! },
    { enabled: !!prosjektId },
  );
  const { data: grupper, isLoading: e4 } = trpc.gruppe.hentForProsjekt.useQuery(
    { projectId: prosjektId! },
    { enabled: !!prosjektId },
  );
  const { data: maler, isLoading: e5 } = trpc.mal.hentForProsjekt.useQuery(
    { projectId: prosjektId! },
    { enabled: !!prosjektId },
  );
  // G: er brukeren admin? Styrer om flyt-konfig-kontrollene VISES (server-gaten avviser uansett).
  const { data: minTilgang } = trpc.gruppe.hentMinTilgang.useQuery(
    { projectId: prosjektId! },
    { enabled: !!prosjektId },
  );
  const erFlytAdmin = minTilgang?.erAdmin ?? false;

  const erLaster = e1 || e2 || e3 || e4 || e5;
  const utils = trpc.useUtils();

  const opprettFaggruppeMutation = trpc.faggruppe.opprett.useMutation({
    onSuccess: () => {
      utils.faggruppe.hentForProsjekt.invalidate();
      setNyFaggruppeNavn("");
      setVisNyFaggruppe(false);
    },
  });

  const oppdaterFaggruppeMutation = trpc.faggruppe.oppdater.useMutation({
    onSuccess: () => {
      utils.faggruppe.hentForProsjekt.invalidate();
      setRedigerFaggruppe(null);
      setVisFargeVelger(false);
    },
  });

  // F13c B: serverens avvisning (medlemmer, flytledd, sjekklister/oppgaver) vises i modalen
  // via `slettFaggruppeMutation.error` — tidligere ble 412 svelget stille.
  const slettFaggruppeMutation = trpc.faggruppe.slett.useMutation({
    onSuccess: () => {
      utils.faggruppe.hentForProsjekt.invalidate();
      utils.dokumentflyt.hentForProsjekt.invalidate();
      setSlettFaggruppeMaal(null);
    },
    onError: () => {
      // Feilteksten leses fra mutation.error i modalen; modalen blir stående åpen.
    },
  });


  // Bygg oppslag: faggruppeId → kontakter
  const faggruppeKontakter = useMemo(() => {
    const map = new Map<string, ProsjektMedlem[]>();
    if (!medlemmer) return map;
    const alle = medlemmer as ProsjektMedlem[];
    for (const m of alle) {
      for (const me of m.faggruppeKoblinger) {
        const liste = map.get(me.faggruppe.id) ?? [];
        liste.push(m);
        map.set(me.faggruppe.id, liste);
      }
    }
    return map;
  }, [medlemmer]);

  // Bygg oppslag: gruppeId → Set<projectMemberId>
  const gruppeOppslag = useMemo(() => {
    const map = new Map<string, Set<string>>();
    if (!grupper) return map;
    const alle = grupper as Array<{
      id: string;
      name: string;
      members: Array<{
        projectMember: { id: string; user: { name: string | null } } | null;
      }>;
    }>;
    for (const g of alle) {
      const ider = new Set<string>();
      for (const m of g.members) {
        if (m.projectMember) ider.add(m.projectMember.id);
      }
      map.set(g.id, ider);
    }
    return map;
  }, [grupper]);

  // Bygg oppslag: gruppeId → {navn, projectMemberId, gruppeMedlemId, erAdmin}[]
  const gruppeMedlemNavn = useMemo(() => {
    const map = new Map<string, Array<{ navn: string; projectMemberId: string; gruppeMedlemId: string; erAdmin: boolean }>>();
    if (!grupper) return map;
    const alle = grupper as Array<{
      id: string;
      members: Array<{
        id: string;
        isAdmin: boolean;
        projectMember: { id: string; user: { name: string | null } } | null;
      }>;
    }>;
    for (const g of alle) {
      const info: Array<{ navn: string; projectMemberId: string; gruppeMedlemId: string; erAdmin: boolean }> = [];
      for (const m of g.members) {
        if (m.projectMember?.user?.name) {
          info.push({ navn: m.projectMember.user.name, projectMemberId: m.projectMember.id, gruppeMedlemId: m.id, erAdmin: m.isAdmin });
        }
      }
      map.set(g.id, info);
    }
    return map;
  }, [grupper]);

  // Alle grupper som enkel liste
  const alleGrupper = useMemo(() => {
    if (!grupper) return [];
    return (grupper as Array<{ id: string; name: string; category: string }>)
      .filter((g) => g.category === "brukergrupper")
      .map((g) => ({ id: g.id, name: g.name }));
  }, [grupper]);

  // Alle maler som enkel liste
  const alleMaler: MalInfo[] = useMemo(() => {
    if (!maler) return [];
    return (maler as Array<{ id: string; name: string; category: string; prefix: string | null }>)
      .map((m) => ({ id: m.id, name: m.name, category: m.category, prefix: m.prefix }));
  }, [maler]);

  // Flat liste over alle dokumentflyter (brukt for duplikatsjekk av maler)
  const alleDokumentflyter = useMemo(() => {
    if (!dokumentflyter) return [] as Dokumentflyt[];
    return dokumentflyter as unknown as Dokumentflyt[];
  }, [dokumentflyter]);

  // Bygg oppslag: faggruppeId → dokumentflyter. F13c 4A: flyter uten eier-faggruppe
  // (eldre seed-flyter) samles i «Uten faggruppe» i stedet for å hoppes over — de var
  // tidligere usynlige her (F13b funn A). F13c-2: HMS-flyter vises bare i HMS-flyt-kortet.
  const { faggruppeDokumentflyter, flyterUtenFaggruppe } = useMemo(() => {
    const { perFaggruppe, utenFaggruppe } = grupperFlyterPaaFaggruppe(alleDokumentflyter);
    return { faggruppeDokumentflyter: perFaggruppe, flyterUtenFaggruppe: utenFaggruppe };
  }, [alleDokumentflyter]);

  // F13c B: flytene en faggruppe eier eller står som ledd i, med rollen per ledd.
  const berorteFlyter = (faggruppeId: string) =>
    finnBerorteFlyter(alleDokumentflyter, faggruppeId).map(({ df, roller }) => ({
      df,
      roller: roller.map((r) => {
        if (r === "eier") return t("faggrupper.slettLeddEier");
        const konfig = ROLLE_KONFIG[r];
        return konfig ? t(konfig.tittelNoekkel) : r;
      }),
    }));

  const toggleUtvidet = (id: string) => {
    setUtvidetFaggruppe((prev) => {
      const ny = new Set(prev);
      ny.has(id) ? ny.delete(id) : ny.add(id);
      return ny;
    });
  };

  if (erLaster) {
    return (
      <div className="flex justify-center py-12">
        <Spinner size="lg" />
      </div>
    );
  }

  const alleFaggrupper = (faggrupper ?? []) as Faggruppe[];
  const alleMedlemmer = (medlemmer ?? []) as ProsjektMedlem[];
  return (
    <FlytAdminContext.Provider value={erFlytAdmin}>
    <div>
      {/* G: sett forventningen — ikke-admin ser skrivebeskyttet oppsett (kontrollene skjules, og
          serveren avviser uansett). */}
      {!erFlytAdmin && (
        <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Du har ikke administratorrettigheter på dette prosjektet. Dokumentflyt-oppsettet er
          skrivebeskyttet for deg — du kan se flytene, men ikke endre dem. Be en prosjektadmin om endringer.
        </p>
      )}
      <div className="mb-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">{t("dokumentflyt.tittel")}</h2>
            <p className="text-sm text-gray-500">{t("dokumentflyt.beskrivelse")}</p>
          </div>
          <HjelpKnapp>
            <HjelpFane tittel={t("hjelp.dokumentflytOppsett.hvaTittel")}>
              <div className="space-y-4">
                <p className="text-sm text-gray-600">{t("hjelp.dokumentflytOppsett.hva")}</p>
                <div className="rounded-lg border border-blue-100 bg-blue-50/50 px-4 py-3">
                  <p className="text-sm font-medium text-blue-800">{t("hjelp.dokumentflytOppsett.eksempelTittel")}</p>
                  <p className="mt-1 text-sm text-blue-700">{t("hjelp.dokumentflytOppsett.eksempel")}</p>
                </div>
              </div>
            </HjelpFane>
            <HjelpFane tittel={t("hjelp.dokumentflytOppsett.oppbyggingTittel")}>
              <div className="space-y-3">
                <p className="text-sm text-gray-600">{t("hjelp.dokumentflytOppsett.oppbygging")}</p>
                <div className="rounded-lg border border-gray-200 px-4 py-3">
                  <h4 className="text-sm font-semibold text-gray-900">{t("hjelp.dokumentflytOppsett.faggruppeTittel")}</h4>
                  <p className="mt-1 text-sm text-gray-600">{t("hjelp.dokumentflytOppsett.faggruppeBeskrivelse")}</p>
                </div>
                <div className="rounded-lg border border-gray-200 px-4 py-3">
                  <h4 className="text-sm font-semibold text-gray-900">{t("hjelp.dokumentflytOppsett.dokumentflytTittel")}</h4>
                  <p className="mt-1 text-sm text-gray-600">{t("hjelp.dokumentflytOppsett.dokumentflytBeskrivelse")}</p>
                </div>
                <div className="rounded-lg border border-gray-200 px-4 py-3">
                  <h4 className="text-sm font-semibold text-gray-900">{t("hjelp.dokumentflytOppsett.medlemmerTittel")}</h4>
                  <p className="mt-1 text-sm text-gray-600">{t("hjelp.dokumentflytOppsett.medlemmerBeskrivelse")}</p>
                </div>
              </div>
            </HjelpFane>
          </HjelpKnapp>
        </div>
      </div>

      {/* Tabell-header */}
      <div className="rounded-t-lg border border-gray-200 bg-gray-50 px-4 py-2">
        <div className="grid grid-cols-12 gap-2 text-xs font-medium uppercase tracking-wide text-gray-500">
          <div className="col-span-4">{t("tabell.faggruppe")}</div>
          <div className="col-span-5">{t("dokumentflyt.dokumentflyter")}</div>
          <div className="col-span-3">{t("dokumentflyt.kontakter")}</div>
        </div>
      </div>

      {/* Faggruppe-rader */}
      <div className="divide-y divide-gray-200 rounded-b-lg border-x border-b border-gray-200">
        {alleFaggrupper.map((ent) => {
          const erUtvidet = utvidetFaggruppe.has(ent.id);
          const kontakter = faggruppeKontakter.get(ent.id) ?? [];
          const dflyter = faggruppeDokumentflyter.get(ent.id) ?? [];

          return (
            <div key={ent.id}>
              {/* Hovedrad */}
              <button
                onClick={() => toggleUtvidet(ent.id)}
                className="group/rad flex w-full items-center px-4 py-3 text-left hover:bg-gray-50 transition-colors"
              >
                <div className="grid grid-cols-12 gap-2 w-full items-center">
                  <div className="col-span-4 flex items-center gap-2">
                    {erUtvidet
                      ? <ChevronDown className="h-4 w-4 text-gray-400 shrink-0" />
                      : <ChevronRight className="h-4 w-4 text-gray-400 shrink-0" />
                    }
                    {redigerFaggruppe === ent.id ? (
                      <div className="flex items-center gap-2 flex-1" onClick={(e) => e.stopPropagation()}>
                        <div className="relative">
                          <button
                            onClick={() => setVisFargeVelger(!visFargeVelger)}
                            title={t("faggrupper.velgFarge")}
                          >
                            <FaggruppeFargePrikk farge={redigerFgFarge} />
                          </button>
                          {visFargeVelger && (
                            <div className="absolute left-0 top-full z-10 mt-1 grid grid-cols-6 gap-1 rounded-lg border border-gray-200 bg-white p-2 shadow-lg">
                              {Object.keys(FAGGRUPPE_FARGER).map((farge) => (
                                <button
                                  key={farge}
                                  onClick={() => {
                                    setRedigerFgFarge(farge);
                                    setVisFargeVelger(false);
                                  }}
                                  className={`h-5 w-5 rounded-full ${FARGE_MAP[farge] ?? "bg-gray-400"} ${redigerFgFarge === farge ? "ring-2 ring-blue-500 ring-offset-1" : ""}`}
                                />
                              ))}
                            </div>
                          )}
                        </div>
                        <input
                          type="text"
                          value={redigerFgNavn}
                          onChange={(e) => setRedigerFgNavn(e.target.value)}
                          className="flex-1 rounded border border-gray-300 px-2 py-0.5 text-sm font-medium text-gray-700 focus:border-blue-400 focus:outline-none"
                          autoFocus
                          onKeyDown={(e) => {
                            if (e.key === "Enter" && redigerFgNavn.trim()) {
                              oppdaterFaggruppeMutation.mutate({
                                id: ent.id,
                                name: redigerFgNavn.trim(),
                                color: redigerFgFarge ?? undefined,
                              });
                            }
                            if (e.key === "Escape") {
                              setRedigerFaggruppe(null);
                              setVisFargeVelger(false);
                            }
                          }}
                        />
                        <button
                          onClick={() => {
                            if (redigerFgNavn.trim()) {
                              oppdaterFaggruppeMutation.mutate({
                                id: ent.id,
                                name: redigerFgNavn.trim(),
                                color: redigerFgFarge ?? undefined,
                              });
                            }
                          }}
                          className="rounded bg-blue-600 px-2 py-0.5 text-xs text-white hover:bg-blue-700"
                        >
                          {t("handling.lagre")}
                        </button>
                        <button
                          onClick={() => { setRedigerFaggruppe(null); setVisFargeVelger(false); }}
                          className="rounded p-0.5 text-gray-400 hover:text-gray-600"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <>
                        <FaggruppeFargePrikk farge={ent.color} />
                        <span className="font-medium text-blue-700">{ent.name}</span>
                      </>
                    )}
                  </div>
                  <div className="col-span-5 flex flex-col gap-1">
                    {dflyter.length === 0
                      ? <span className="text-xs text-gray-300">{t("dokumentflyt.ingenFlyter")}</span>
                      : dflyter.map((df) => {
                          const rolleNavn = sorterRollerPaaSteg((df.roller ?? []) as RolleKonfig[], df.medlemmer)
                            .map((r) => {
                              const konfig = ROLLE_KONFIG[r.rolle];
                              return r.label ?? (konfig ? t(konfig.tittelNoekkel) : r.rolle);
                            });
                          return (
                            <div key={df.id} className="flex items-center gap-1.5 text-xs">
                              <span className="font-medium text-gray-600">{df.name}</span>
                              {/* Ramme 4: anker rett etter navnet i flytlista — kun bundne flyter. */}
                              {df.bundet && (
                                <Anchor className="h-3 w-3 shrink-0 text-gray-400" aria-label={t("dokumentflyt.bundet.ankerTooltip")} />
                              )}
                              {rolleNavn.length > 0 && (
                                <span className="text-gray-400">
                                  ({rolleNavn.join(" → ")})
                                </span>
                              )}
                            </div>
                          );
                        })
                    }
                  </div>
                  <div className="col-span-3 flex items-center justify-between text-sm text-gray-400">
                    <span>{kontakter.length > 0 ? `${kontakter.length} ${t("dokumentflyt.personerSuffix")}` : "—"}</span>
                    {/* F13c E: bare prosjektadmin endrer faggrupper — knappene skjules for andre. */}
                    {erFlytAdmin && (
                    <div className="flex items-center gap-0.5 opacity-0 group-hover/rad:opacity-100 transition-opacity">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setRedigerFaggruppe(ent.id);
                          setRedigerFgNavn(ent.name);
                          setRedigerFgFarge(ent.color);
                          setVisFargeVelger(false);
                        }}
                        className="rounded p-1 text-gray-300 hover:bg-gray-200 hover:text-gray-600"
                        title={t("handling.rediger")}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          slettFaggruppeMutation.reset();
                          setSlettFaggruppeMaal({ id: ent.id, name: ent.name });
                        }}
                        className="rounded p-1 text-gray-300 hover:bg-red-100 hover:text-red-600"
                        title={t("faggrupper.slettFaggruppe")}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    )}
                  </div>
                </div>
              </button>

              {/* Utvidet innhold */}
              {erUtvidet && (
                <div className="border-t border-gray-100 bg-gray-50/50 px-4 py-4 space-y-4">

                  {/* Dokumentflyter — visuell flyt */}
                  {dflyter.map((df) => (
                      <DokumentflytKort
                        key={df.id}
                        df={df}
                        prosjektId={prosjektId!}
                        alleFaggrupper={alleFaggrupper}
                        alleMedlemmer={alleMedlemmer}
                        alleGrupper={alleGrupper}
                        gruppeOppslag={gruppeOppslag}
                        gruppeMedlemNavn={gruppeMedlemNavn}
                        alleMaler={alleMaler}
                        alleDokumentflyter={alleDokumentflyter}
                      />
                  ))}

                  {dflyter.length === 0 && (
                    <p className="text-xs text-gray-400 italic">{t("dokumentflyt.ingenFlyter")}</p>
                  )}

                  {/* Ny dokumentflyt */}
                  <NyDokumentflytKnapp faggruppeId={ent.id} prosjektId={prosjektId!} />
                </div>
              )}
            </div>
          );
        })}

        {/* F13c 4A: flyter uten eier-faggruppe — egen gruppe, samme kort (rediger/slett) som andre. */}
        {flyterUtenFaggruppe.length > 0 && (() => {
          const erUtvidet = utvidetFaggruppe.has(UTEN_FAGGRUPPE);
          return (
            <div>
              <button
                onClick={() => toggleUtvidet(UTEN_FAGGRUPPE)}
                className="flex w-full items-center px-4 py-3 text-left hover:bg-gray-50 transition-colors"
              >
                <div className="grid grid-cols-12 gap-2 w-full items-center">
                  <div className="col-span-4 flex items-center gap-2">
                    {erUtvidet
                      ? <ChevronDown className="h-4 w-4 text-gray-400 shrink-0" />
                      : <ChevronRight className="h-4 w-4 text-gray-400 shrink-0" />
                    }
                    <span className="font-medium italic text-gray-600">{t("kontakter.utenFaggruppe")}</span>
                  </div>
                  <div className="col-span-5 flex flex-col gap-1">
                    {flyterUtenFaggruppe.map((df) => (
                      <div key={df.id} className="flex items-center gap-1.5 text-xs">
                        <span className="font-medium text-gray-600">{df.name}</span>
                        {df.bundet && (
                          <Anchor className="h-3 w-3 shrink-0 text-gray-400" aria-label={t("dokumentflyt.bundet.ankerTooltip")} />
                        )}
                      </div>
                    ))}
                  </div>
                  <div className="col-span-3 text-sm text-gray-400">—</div>
                </div>
              </button>
              {erUtvidet && (
                <div className="border-t border-gray-100 bg-gray-50/50 px-4 py-4 space-y-4">
                  {flyterUtenFaggruppe.map((df) => (
                    <DokumentflytKort
                      key={df.id}
                      df={df}
                      prosjektId={prosjektId!}
                      alleFaggrupper={alleFaggrupper}
                      alleMedlemmer={alleMedlemmer}
                      alleGrupper={alleGrupper}
                      gruppeOppslag={gruppeOppslag}
                      gruppeMedlemNavn={gruppeMedlemNavn}
                      alleMaler={alleMaler}
                      alleDokumentflyter={alleDokumentflyter}
                    />
                  ))}
                </div>
              )}
            </div>
          );
        })()}
      </div>

      {/* Legg til faggruppe — F13c 5A: tydelig blå knapp rett under faggruppetabellen, over HMS-flyt.
          F13c E: bare prosjektadmin. */}
      {!erFlytAdmin ? null : visNyFaggruppe ? (
        <div className="mt-3 flex items-center gap-2">
          <input
            type="text"
            value={nyFaggruppeNavn}
            onChange={(e) => setNyFaggruppeNavn(e.target.value)}
            placeholder={t("faggrupper.navnPaaNy")}
            className="rounded border border-gray-300 px-3 py-1.5 text-sm focus:border-blue-400 focus:outline-none"
            autoFocus
            onKeyDown={(e) => {
              if (e.key === "Enter" && nyFaggruppeNavn.trim()) {
                opprettFaggruppeMutation.mutate({
                  name: nyFaggruppeNavn.trim(),
                  projectId: prosjektId!,
                  color: nesteAutoFarge(alleFaggrupper.map((e) => e.color)),
                  memberIds: [],
                });
              }
              if (e.key === "Escape") { setVisNyFaggruppe(false); setNyFaggruppeNavn(""); }
            }}
          />
          <KnappMedForklaring sperret={!nyFaggruppeNavn.trim()} forklaring={t("faggrupper.lagreManglerNavn")}>
            <button
              onClick={() => {
                if (nyFaggruppeNavn.trim()) {
                  opprettFaggruppeMutation.mutate({
                    name: nyFaggruppeNavn.trim(),
                    projectId: prosjektId!,
                    color: nesteAutoFarge(alleFaggrupper.map((e) => e.color)),
                    memberIds: [],
                  });
                }
              }}
              disabled={!nyFaggruppeNavn.trim()}
              className="rounded bg-blue-600 px-3 py-1.5 text-sm text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {t("handling.lagre")}
            </button>
          </KnappMedForklaring>
          <button
            onClick={() => { setVisNyFaggruppe(false); setNyFaggruppeNavn(""); }}
            className="rounded px-3 py-1.5 text-sm text-gray-500 hover:bg-gray-100"
          >
            {t("handling.avbryt")}
          </button>
          {opprettFaggruppeMutation.error && (
            <span className="text-sm text-red-600">{opprettFaggruppeMutation.error.message}</span>
          )}
        </div>
      ) : (
        <button
          onClick={() => setVisNyFaggruppe(true)}
          className="mt-3 flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700"
        >
          <Plus className="h-4 w-4" />
          {t("faggrupper.leggTilFaggruppe")}
        </button>
      )}

      {/* HMS-flyt (Ordre 2.1 §4) — auto-provisjonert prosjektflyt (faggruppeId=null),
          vises som ordinær 2-ledds flyt. Selv-innkapslet: hele seksjonen (inkl. header)
          rendrer null hvis HMS-modulen ikke er aktiv (ingen HMS-gruppe). */}
      <HmsFlytKort prosjektId={prosjektId!} />

      {/* F13c B: slett faggruppe — modal med berørte flyter/ledd; sperret når faggruppen står i
          en flyt eller har kontakter. Serverens avvisning vises her (ikke stille 412). */}
      <Modal
        open={!!slettFaggruppeMaal}
        onClose={() => setSlettFaggruppeMaal(null)}
        title={t("faggrupper.slettFaggruppe")}
        className="max-w-md"
      >
        {slettFaggruppeMaal && (() => {
          const flyter = berorteFlyter(slettFaggruppeMaal.id);
          const antallKontakter = (faggruppeKontakter.get(slettFaggruppeMaal.id) ?? []).length;
          const sperretForklaring = flyter.length > 0
            ? t("faggrupper.slettSperretFlyter")
            : antallKontakter > 0
              ? t("faggrupper.slettSperretKontakter", { antall: antallKontakter })
              : "";
          return (
            <div className="space-y-4">
              <p className="text-sm text-gray-700">
                {t("faggrupper.bekreftSlettFaggruppe", { navn: slettFaggruppeMaal.name })}
              </p>
              {flyter.length > 0 && (
                <div>
                  <p className="mb-1.5 text-sm font-medium text-gray-800">{t("faggrupper.slettBerorteFlyter")}</p>
                  <ul className="space-y-1 rounded-lg border border-gray-200 px-3 py-2">
                    {flyter.map(({ df, roller }) => (
                      <li key={df.id} className="flex items-center justify-between gap-2 text-sm">
                        <span className="font-medium text-gray-700">{df.name}</span>
                        <span className="text-xs text-gray-500">{roller.join(", ")}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {sperretForklaring && <p className="text-sm text-amber-700">{sperretForklaring}</p>}
              {slettFaggruppeMutation.error && (
                <p className="text-sm text-red-600">{slettFaggruppeMutation.error.message}</p>
              )}
              <div className="flex justify-end gap-2">
                <button
                  onClick={() => setSlettFaggruppeMaal(null)}
                  className="rounded-lg border border-gray-200 px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-50"
                >
                  {t("handling.avbryt")}
                </button>
                <KnappMedForklaring sperret={!!sperretForklaring} forklaring={sperretForklaring}>
                  <button
                    disabled={!!sperretForklaring || slettFaggruppeMutation.isPending}
                    onClick={() => slettFaggruppeMutation.mutate({ id: slettFaggruppeMaal.id })}
                    className="rounded-lg bg-red-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
                  >
                    {t("handling.slett")}
                  </button>
                </KnappMedForklaring>
              </div>
            </div>
          );
        })()}
      </Modal>

    </div>
    </FlytAdminContext.Provider>
  );
}

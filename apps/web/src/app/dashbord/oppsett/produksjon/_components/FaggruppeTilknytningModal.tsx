"use client";

import { useState } from "react";
import { useTranslation } from "react-i18next";
import { trpc } from "@/lib/trpc";
import { Button, Modal, Spinner } from "@sitedoc/ui";
import { ChevronDown, ChevronRight, Workflow as WorkflowIcon } from "lucide-react";
import { hentFarge } from "./faggruppe-farger";
import { godkjenningKoblingGrunn, type GodkjenningKoblingGrunn as Grunn } from "@sitedoc/shared";
import { GodkjenningKoblingGrunn } from "@/components/GodkjenningKoblingGrunn";

interface FaggruppeTilknytningModalProps {
  open: boolean;
  onClose: () => void;
  prosjektId: string;
  kategori: "oppgave" | "sjekkliste" | "godkjenning";
  /** Malen som redigeres (står den alt i en flyt, teller den ikke mot seg selv). Utelatt ved opprett. */
  malId?: string;
  valgteWorkflowIds: Set<string>;
  onBekreft: (ids: Set<string>) => void;
  /** Overstyr bekreft-/avbryt-teksten (f.eks. «Velg»/«Hopp over» i hent-fra-arkiv-flyten). */
  bekreftTekst?: string;
  avbrytTekst?: string;
}

export function FaggruppeTilknytningModal({
  open,
  onClose,
  prosjektId,
  kategori,
  malId,
  valgteWorkflowIds,
  onBekreft,
  bekreftTekst,
  avbrytTekst,
}: FaggruppeTilknytningModalProps) {
  const { t } = useTranslation();
  const [lokaleValg, setLokaleValg] = useState<Set<string>>(new Set());

  // Synkroniser fra props ved åpning
  const [forrigeOpen, setForrigeOpen] = useState(false);
  if (open && !forrigeOpen) {
    setLokaleValg(new Set(valgteWorkflowIds));
  }
  if (open !== forrigeOpen) setForrigeOpen(open);

  const { data: faggrupper, isLoading: lasterFaggrupper } =
    trpc.faggruppe.hentForProsjekt.useQuery(
      { projectId: prosjektId },
      { enabled: !!prosjektId && open },
    );

  const { data: alleArbeidsforlop, isLoading: lasterAf } =
    trpc.dokumentflyt.hentForProsjekt.useQuery(
      { projectId: prosjektId },
      { enabled: !!prosjektId && open },
    );

  const laster = lasterFaggrupper || lasterAf;

  // Bygg map: faggruppeId -> dokumentflyter[]
  const arbeidsforlopMap = new Map<
    string,
    Array<{
      id: string;
      name: string;
      grunn: Grunn | null;
    }>
  >();
  if (alleArbeidsforlop) {
    for (const af of alleArbeidsforlop) {
      if (!af.faggruppeId) continue;
      const liste = arbeidsforlopMap.get(af.faggruppeId) ?? [];
      // TILLEGG 2/3 (godkjenning): flyter malen ikke kan kobles til vises deaktivert med grunnen.
      const andre = af.maler.filter((k) => k.template.id !== malId).map((k) => k.template.category);
      liste.push({ id: af.id, name: af.name, grunn: godkjenningKoblingGrunn(andre, kategori) });
      arbeidsforlopMap.set(af.faggruppeId, liste);
    }
  }

  function toggleArbeidsforlop(id: string) {
    setLokaleValg((prev) => {
      const neste = new Set(prev);
      if (neste.has(id)) {
        neste.delete(id);
      } else {
        neste.add(id);
      }
      return neste;
    });
  }

  const tittel = t("maler.velgDokumentflyt");

  return (
    <Modal open={open} onClose={onClose} title={tittel} className="z-[60]">
      {laster ? (
        <div className="flex justify-center py-8">
          <Spinner size="lg" />
        </div>
      ) : !faggrupper || faggrupper.length === 0 ? (
        <div className="py-8 text-center text-sm text-gray-500">
          {t("maler.ingenFaggrupperIProsjekt")}
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <p className="mb-2 text-sm text-gray-500">
            {kategori === "godkjenning"
              ? t("maler.velgDokumentflytBeskrivelseGodkjenning")
              : t("maler.velgDokumentflytBeskrivelse", { kategori: kategori === "sjekkliste" ? t("maler.sjekkliste") : t("maler.oppgave") })}
          </p>

          <div className="max-h-[400px] overflow-y-auto space-y-1">
            {faggrupper.map((ent, idx) => {
              const afs = arbeidsforlopMap.get(ent.id) ?? [];
              return (
                <FaggruppeGruppe
                  key={ent.id}
                  navn={ent.name}
                  fargeIndeks={idx}
                  arbeidsforloper={afs}
                  lokaleValg={lokaleValg}
                  onToggle={toggleArbeidsforlop}
                />
              );
            })}
          </div>

          <div className="flex gap-3 pt-4">
            <Button variant="secondary" onClick={onClose}>
              {avbrytTekst ?? t("handling.avbryt")}
            </Button>
            <Button onClick={() => onBekreft(lokaleValg)}>
              {bekreftTekst ?? t("handling.ok")}
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}

function FaggruppeGruppe({
  navn,
  fargeIndeks,
  arbeidsforloper,
  lokaleValg,
  onToggle,
}: {
  navn: string;
  fargeIndeks: number;
  arbeidsforloper: Array<{
    id: string;
    name: string;
    grunn: Grunn | null;
  }>;
  lokaleValg: Set<string>;
  onToggle: (id: string) => void;
}) {
  const [ekspandert, setEkspandert] = useState(true);
  const farge = hentFarge(fargeIndeks);

  if (arbeidsforloper.length === 0) return null;

  return (
    <div className="rounded-lg border border-gray-200 overflow-hidden">
      {/* Faggruppe-header */}
      <button
        onClick={() => setEkspandert(!ekspandert)}
        className={`flex w-full items-center gap-2 px-3 py-2 text-left ${farge.bg}`}
      >
        {ekspandert ? (
          <ChevronDown className={`h-4 w-4 ${farge.tekst}`} />
        ) : (
          <ChevronRight className={`h-4 w-4 ${farge.tekst}`} />
        )}
        <span className={`text-sm font-semibold ${farge.tekst}`}>{navn}</span>
      </button>

      {/* Dokumentflyt-liste */}
      {ekspandert && (
        <div className="bg-white py-1">
          {arbeidsforloper.map((af) => {
            // Et valgt valg kan alltid fjernes; ellers sperrer grunnen.
            const sperret = af.grunn !== null && !lokaleValg.has(af.id);
            return (
              <label
                key={af.id}
                className={`flex items-start gap-2.5 px-4 py-2 ${sperret ? "cursor-not-allowed" : "hover:bg-gray-50 cursor-pointer"}`}
              >
                <input
                  type="checkbox"
                  className="mt-0.5 h-4 w-4 rounded border-gray-300 text-sitedoc-primary accent-sitedoc-primary"
                  checked={lokaleValg.has(af.id)}
                  disabled={sperret}
                  onChange={() => onToggle(af.id)}
                />
                <WorkflowIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gray-400" />
                <span className={`text-sm ${sperret ? "text-gray-400" : "text-gray-700"}`}>
                  {af.name}
                  {sperret && af.grunn && <GodkjenningKoblingGrunn grunn={af.grunn} />}
                </span>
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
}

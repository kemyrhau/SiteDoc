"use client";

import { useEffect, useRef, useState, type MutableRefObject } from "react";
import { useTranslation } from "react-i18next";
import { Button, Modal } from "@sitedoc/ui";
import { trpc } from "@/lib/trpc";
import { klokkeTilMin, minTilKlokke } from "@sitedoc/shared";
import { byggeplasserForProsjekt, velgStandardByggeplass, type TimerByggeplassValg as ByggeplassValg } from "@sitedoc/shared";
import { SokbarNedtrekk } from "@/components/timer/SokbarNedtrekk";

/** O12 pkt 18: en reise i jobben (reisetid, eller arbeidstid merket som reise). */
export type SkjemaReise = {
  id: string;
  /** "ut" = til byggeplass, "retur" = fra byggeplass. */
  retning: "ut" | "retur" | null;
  fraTid: string | null;
  tilTid: string | null;
  oppmotestedId: string | null;
};

/**
 * O12 pkt 18: reisens nye tider med ny kjøretid. «Til byggeplass»: ankomsten står, start =
 * slutt − kjøretid. «Fra byggeplass»: starten står, slutt = start + kjøretid. null = kan ikke
 * regnes (kjøretid mangler, tid mangler eller utenfor døgnet) — gamle tider.
 */
export function nyReiseTid(
  r: Pick<SkjemaReise, "retning" | "fraTid" | "tilTid">,
  kjoretidMin: number | null,
): { fraTid: string; tilTid: string } | null {
  if (kjoretidMin == null) return null;
  const fra = klokkeTilMin(r.fraTid);
  const til = klokkeTilMin(r.tilTid);
  if (r.retning === "retur") {
    if (fra == null || fra + kjoretidMin > 24 * 60 - 1) return null;
    return { fraTid: minTilKlokke(fra), tilTid: minTilKlokke(fra + kjoretidMin) };
  }
  if (til == null || til - kjoretidMin < 0) return null;
  return { fraTid: minTilKlokke(til - kjoretidMin), tilTid: minTilKlokke(til) };
}

type Sted = { projectId: string; byggeplassId: string | null };
type ReiseValg = { valg: "flytt" | "slett"; tider?: { id: string; fraTid: string; tilTid: string; kjoretidMin: number | null }[] };

/**
 * Prosjekt og byggeplass for hele jobben (O8 D, § 8.22) — én versjon for prosjektkortets jobbskjema
 * og attesteringens kort (leveranse (b) valg 1, Kenneth 30.11: «så slipper brukere å lære ny måte i
 * ulike vinduer»). Endres de, flyttes hele jobben (`dagsseddel.flyttJobb`) og får ny kort-id. Har
 * jobben reise, spør vinduet først om reisen flyttes med ny tid eller slettes (O12 pkt 18).
 *
 * `kjor` bærer lagringen (skjemaets lagrestatus eller kortets feiltekst). `provIgjenRef` gir
 * skjemaets «Prøv igjen» en vei tilbake til et flytt som feilet.
 */
export function StedVelger({
  sheetId,
  kortId,
  projectId,
  byggeplassId,
  prosjekter,
  byggeplasser,
  reiser,
  nyKjoretid,
  disabled = false,
  kjor,
  onFlyttet,
  provIgjenRef,
  radKlasse = "flex flex-wrap items-start gap-2 py-2",
  etikettKlasse = "w-28 shrink-0 text-xs font-medium text-gray-500",
}: {
  sheetId: string;
  kortId: string;
  projectId: string;
  byggeplassId: string | null;
  prosjekter: readonly { id: string; navn: string }[];
  byggeplasser: readonly ByggeplassValg[];
  reiser?: readonly SkjemaReise[];
  /** O12 pkt 18: firmaets kjøretid til det nye stedet. null = mangler. */
  nyKjoretid?: (r: { projectId: string; byggeplassId: string | null; oppmotestedId: string | null }) => number | null;
  disabled?: boolean;
  kjor: (arbeid: Promise<unknown>) => Promise<void>;
  onFlyttet: (nyKortId: string) => void;
  provIgjenRef?: MutableRefObject<(() => boolean) | null>;
  radKlasse?: string;
  etikettKlasse?: string;
}) {
  const { t } = useTranslation();
  const utils = trpc.useUtils();
  const flyttSted = trpc.timer.dagsseddel.flyttJobb.useMutation();
  const ventende = useRef<Sted | null>(null);
  // Runde 22 steg 6 (hull): serverfeilen står ved nedtrekkene, der brukeren valgte stedet — ikke
  // bare nederst i skjemaet. Nedtrekket står tilbake på det gamle stedet når flyttingen feiler.
  const [feil, setFeil] = useState<string | null>(null);
  const [reiseFlytt, setReiseFlytt] = useState<
    (Sted & { reiser: { id: string; gammel: string; ny: { fraTid: string; tilTid: string } | null; kjoretidMin: number | null }[] }) | null
  >(null);

  const flyttJobben = (sted: Sted, reise?: ReiseValg) => {
    ventende.current = sted;
    setFeil(null);
    void kjor(
      (async () => {
        const svar = await flyttSted
          .mutateAsync({
            sheetId,
            kortId,
            projectId: sted.projectId,
            byggeplassId: sted.byggeplassId,
            ...(reise ? { reise } : {}),
          })
          .catch((e: unknown) => {
            setFeil((e as { message?: string }).message ?? "");
            throw e;
          });
        ventende.current = null;
        await utils.vareforbruk.hentMineForDato.invalidate();
        if (svar.kortId !== kortId) onFlyttet(svar.kortId);
      })(),
    );
  };
  const velgReiseFlytt = (valg: "flytt" | "slett") => {
    if (!reiseFlytt) return;
    const sted = { projectId: reiseFlytt.projectId, byggeplassId: reiseFlytt.byggeplassId };
    const tider = reiseFlytt.reiser.flatMap((r) =>
      r.ny ? [{ id: r.id, fraTid: r.ny.fraTid, tilTid: r.ny.tilTid, kjoretidMin: r.kjoretidMin }] : [],
    );
    setReiseFlytt(null);
    flyttJobben(sted, valg === "slett" ? { valg } : { valg, tider });
  };
  const velgSted = (endring: { projectId?: string; byggeplassId?: string | null }) => {
    if (disabled) return;
    const nyttProsjekt = endring.projectId ?? projectId;
    const nyByggeplass =
      endring.byggeplassId !== undefined
        ? endring.byggeplassId
        : velgStandardByggeplass({
            gjeldende: nyttProsjekt === projectId ? byggeplassId : null,
            kandidater: byggeplasserForProsjekt(byggeplasser, nyttProsjekt),
            toppbar: null,
          });
    if (nyttProsjekt === projectId && nyByggeplass === byggeplassId && !ventende.current) return;
    // O12 pkt 18: med reise i jobben spør vinduet først — ingenting endres før valget.
    if (reiser && reiser.length > 0) {
      setReiseFlytt({
        projectId: nyttProsjekt,
        byggeplassId: nyByggeplass,
        reiser: reiser.map((r) => {
          const kjoretidMin = nyKjoretid?.({ projectId: nyttProsjekt, byggeplassId: nyByggeplass, oppmotestedId: r.oppmotestedId }) ?? null;
          return { id: r.id, gammel: `${r.fraTid ?? "—"}–${r.tilTid ?? "—"}`, ny: nyReiseTid(r, kjoretidMin), kjoretidMin };
        }),
      });
      return;
    }
    flyttJobben({ projectId: nyttProsjekt, byggeplassId: nyByggeplass });
  };

  useEffect(() => {
    if (!provIgjenRef) return;
    provIgjenRef.current = () => {
      if (!ventende.current) return false;
      velgSted(ventende.current);
      return true;
    };
  });

  const kandidater = byggeplasserForProsjekt(byggeplasser, projectId);
  const nedtrekk = "min-w-0 max-w-xs flex-1 rounded border border-gray-300 px-2 py-1 text-sm";
  return (
    <>
      <div className={radKlasse} data-testid="skjema-prosjekt">
        <span className={etikettKlasse}>{t("timer.felt.prosjekt")}</span>
        <SokbarNedtrekk
          aria-label={t("timer.felt.prosjekt")}
          value={projectId}
          disabled={disabled}
          onChange={(e) => velgSted({ projectId: e.target.value })}
          className={nedtrekk}
        >
          {prosjekter.map((p) => (
            <option key={p.id} value={p.id}>
              {p.navn}
            </option>
          ))}
        </SokbarNedtrekk>
      </div>
      {kandidater.length > 0 && (
        <div className={radKlasse} data-testid="skjema-byggeplass">
          <span className={etikettKlasse}>{t("timer.felt.byggeplass")}</span>
          <SokbarNedtrekk
            aria-label={t("timer.felt.byggeplass")}
            value={byggeplassId ?? ""}
            disabled={disabled}
            onChange={(e) => velgSted({ byggeplassId: e.target.value || null })}
            className={nedtrekk}
          >
            <option value="">{t("timer.byggeplass.ingenValgt")}</option>
            {kandidater.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </SokbarNedtrekk>
        </div>
      )}
      {feil !== null && (
        <div className={radKlasse}>
          <span className={etikettKlasse} />
          <span className="min-w-0 flex-1 text-xs text-red-600" role="alert" data-testid="sted-feil">
            {t("timer.jobbSkjema.ikkeLagret")}
            {feil ? ` — ${feil}` : ""}
          </span>
        </div>
      )}
      {/* O12 pkt 18: jobben flyttes og har reise — reisens tider og ny tid; ingenting endres før valget. */}
      {reiseFlytt && (
        <Modal open={true} onClose={() => setReiseFlytt(null)} title={t("timer.jobbSkjema.flyttReise.tittel")}>
          <div className="space-y-4" data-testid="flytt-reise-vindu">
            <p className="text-sm text-gray-800">{t("timer.jobbSkjema.flyttReise.tekst")}</p>
            <ul className="space-y-1 text-sm text-gray-800">
              {reiseFlytt.reiser.map((r) => (
                <li key={r.id} data-testid="flytt-reise-rad">
                  {r.ny
                    ? t("timer.jobbSkjema.flyttReise.nyTid", { gammel: r.gammel, ny: `${r.ny.fraTid}–${r.ny.tilTid}` })
                    : t("timer.jobbSkjema.flyttReise.utenKjoretid", { gammel: r.gammel })}
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap justify-end gap-3">
              <Button type="button" variant="secondary" onClick={() => setReiseFlytt(null)}>
                {t("handling.avbryt")}
              </Button>
              <Button type="button" variant="secondary" onClick={() => velgReiseFlytt("slett")}>
                {t("timer.jobbSkjema.flyttReise.slett")}
              </Button>
              <Button type="button" onClick={() => velgReiseFlytt("flytt")}>
                {t("timer.jobbSkjema.flyttReise.flytt")}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}

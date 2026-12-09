"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { ArrowUpRight, Circle, Square, Pencil, Type, Undo2, MousePointer2, Trash2 } from "lucide-react";
import { ANNOTERINGS_HTML, type AnnoteringsLag } from "@sitedoc/shared";
import { byggBildeSrc } from "@/components/SignertBilde";
import { trpc } from "@/lib/trpc";
import { hentMedFornyelse } from "@/lib/hentMedFornyelse";

// Web-flatens innpakning rundt den DELTE tegnemotoren (@sitedoc/shared
// ANNOTERINGS_HTML). Samme HTML som mobil bruker via WebView — her lastet i en
// <iframe srcDoc>. Broen i HTML-en er toveis (window.parent.postMessage på web,
// window.ReactNativeWebView på mobil), så komponenten trenger ingen egen motor.
//
// Én fil pr. annotert bilde (A6): Ferdig gir bare laget — originalen er bildet. Med `medJpeg`
// (innbrent bilde uten lag, `trengerUtflatetKopi`) får onFerdig også en utflatet JPEG som før.
// Kalleren avgjør lagringen.

type Verktoy = "select" | "arrow" | "circle" | "rect" | "draw" | "text";

interface BildeAnnoteringProps {
  /** Rå fileUrl for bildet som skal annoteres (ORIGINALEN — se annoteringsKilde). */
  bildeUrl: string;
  /** Eksisterende lag hvis bildet er annotert før — objektene lastes redigerbart. */
  lag?: AnnoteringsLag;
  /** Be motoren om en utflatet JPEG i tillegg (bare innbrent bilde uten lag, gammel modell). */
  medJpeg?: boolean;
  /** Kalles med laget (og JPEG data-URL-en når `medJpeg`) når brukeren trykker Ferdig. */
  onFerdig: (lag: AnnoteringsLag, dataUrl?: string) => void;
  onAvbryt: () => void;
}

// «Flytt» først: når et lagret lag åpnes er flytting den primære handlingen.
const VERKTOYER: { id: Verktoy; ikon: typeof ArrowUpRight; labelKey: string }[] = [
  { id: "select", ikon: MousePointer2, labelKey: "annotering.verktoy.flytt" },
  { id: "arrow", ikon: ArrowUpRight, labelKey: "annotering.verktoy.pil" },
  { id: "circle", ikon: Circle, labelKey: "annotering.verktoy.sirkel" },
  { id: "rect", ikon: Square, labelKey: "annotering.verktoy.firkant" },
  { id: "draw", ikon: Pencil, labelKey: "annotering.verktoy.frihand" },
  { id: "text", ikon: Type, labelKey: "annotering.verktoy.tekst" },
];

/**
 * Avbryt og Ferdig er fylte knapper som synes også når Ferdig er deaktivert (runde 41, Kenneth:
 * «ferdig knappen vises ikke» — grå tekst på mørk topplinje, kontrast ~2,3:1, mens bildet lastet).
 * Hver tilstand har bakgrunn og tekst fra Tailwind-paletten; testen krever kontrast ≥ 4,5:1.
 */
export const ANNOTERING_KNAPP = {
  avbryt: { bakgrunn: "gray-700", tekst: "white", klasse: "bg-gray-700 text-white hover:bg-gray-600" },
  ferdig: { bakgrunn: "blue-600", tekst: "white", klasse: "bg-blue-600 text-white hover:bg-blue-700" },
  /** Mens bildet laster («Laster...») og hvis bildet ikke kunne åpnes. */
  ferdigAv: { bakgrunn: "gray-700", tekst: "gray-200", klasse: "cursor-not-allowed bg-gray-700 text-gray-200" },
} as const;

export function BildeAnnotering({ bildeUrl, lag, medJpeg = false, onFerdig, onAvbryt }: BildeAnnoteringProps) {
  const { t } = useTranslation();
  // Åpnes et eksisterende lag: start i Flytt-modus (rediger). Ellers Pil (tegn).
  const [aktivtVerktoy, settAktivtVerktoy] = useState<Verktoy>(lag ? "select" : "arrow");
  // Ferdig er aktiv først når bildet faktisk er lastet (bildeLastet fra HTML-en). RETUR svart
  // gjenåpning: feiler hentingen eller dekodingen, vises en forståelig feil — aldri en svart flate.
  const [erKlar, settErKlar] = useState(false);
  const [bildeFeil, settBildeFeil] = useState(false);
  // Antall valgte objekter i motoren (`valg`-meldingen). Søppelbøtta vises bare når > 0.
  const [antallValgt, settAntallValgt] = useState(0);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  const sendMelding = useCallback((melding: Record<string, unknown>) => {
    iframeRef.current?.contentWindow?.postMessage(JSON.stringify(melding), "*");
  }, []);

  // Nyeste bilde-URL (fersk signatur etter fornyelse) — leses av hentingen under.
  const utils = trpc.useUtils();
  const bildeUrlRef = useRef(bildeUrl);
  bildeUrlRef.current = bildeUrl;

  // onFerdig via ref — holder meldingslytteren stabil (montert én gang)
  const onFerdigRef = useRef(onFerdig);
  onFerdigRef.current = onFerdig;

  useEffect(() => {
    const håndterMelding = (e: MessageEvent) => {
      // Kun meldinger fra vår egen iframe — Next HMR o.l. poster også på window.
      if (e.source !== iframeRef.current?.contentWindow) return;
      if (typeof e.data !== "string") return;
      let data: { type?: string; [k: string]: unknown };
      try {
        data = JSON.parse(e.data);
      } catch {
        return;
      }
      if (data.type === "bildeLastet") {
        settErKlar(true);
      } else if (data.type === "bildeFeil") {
        settBildeFeil(true);
      } else if (data.type === "valg") {
        settAntallValgt(typeof data.antall === "number" ? data.antall : 0);
      } else if (data.type === "klar") {
        // Hent bildet på web-siden og send som data-URL (unngår canvas-taint;
        // speiler mobilens nedlasting → base64). Same-origin /api/uploads-proxy
        // sender auth-cookie automatisk. Sender laget med (redigerbar gjenåpning),
        // så det initielle verktøyet så gjeninnlastede objekter blir flyttbare.
        void (async () => {
          try {
            // Fersk signatur (runde 39 funn C): utløpt signatur fornyes via serveren, som
            // `SignertBilde` gjør, i stedet for «Bildet kunne ikke åpnes».
            const blob = await hentMedFornyelse({
              url: () => bildeUrlRef.current,
              hent: (u) => fetch(byggBildeSrc(u)),
              forny: async () => {
                await utils.invalidate();
                // La React rendre de ferske URL-ene inn i `bildeUrlRef`.
                await new Promise((ferdig) => setTimeout(ferdig, 100));
              },
            });
            if (!blob) {
              console.error("Annotering: bildehenting feilet");
              settBildeFeil(true);
              return;
            }
            const leser = new FileReader();
            leser.onloadend = () => {
              if (typeof leser.result === "string") {
                sendMelding({ type: "settBilde", bildeUrl: leser.result, lag });
                sendMelding({ type: "velgVerktoy", verktoy: lag ? "select" : "arrow" });
              }
            };
            leser.readAsDataURL(blob);
          } catch (feil) {
            console.error("Annotering: bildehenting feilet:", feil);
            settBildeFeil(true);
          }
        })();
      } else if (data.type === "ferdig" && data.lag) {
        onFerdigRef.current(data.lag as AnnoteringsLag, typeof data.dataUrl === "string" ? data.dataUrl : undefined);
      }
    };
    window.addEventListener("message", håndterMelding);
    return () => window.removeEventListener("message", håndterMelding);
  }, [bildeUrl, lag, sendMelding, utils]);

  const håndterVerktoybytte = useCallback(
    (verktoy: Verktoy) => {
      settAktivtVerktoy(verktoy);
      sendMelding({ type: "velgVerktoy", verktoy });
    },
    [sendMelding],
  );

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black">
      {/* Header */}
      <div className="flex items-center justify-between bg-gray-900 px-6 py-3">
        <button
          type="button"
          onClick={onAvbryt}
          className={`min-w-[60px] rounded-lg px-4 py-2 text-base font-semibold ${ANNOTERING_KNAPP.avbryt.klasse}`}
        >
          {t("handling.avbryt")}
        </button>
        <span className="text-base font-semibold text-white">{t("annotering.tittel")}</span>
        <button
          type="button"
          onClick={() => sendMelding({ type: "lagre", medJpeg })}
          disabled={!erKlar}
          className={`min-w-[60px] rounded-lg px-4 py-2 text-base font-semibold ${
            erKlar ? ANNOTERING_KNAPP.ferdig.klasse : ANNOTERING_KNAPP.ferdigAv.klasse
          }`}
        >
          {erKlar || bildeFeil ? t("handling.ferdig") : t("handling.laster")}
        </button>
      </div>

      {/* Tegneflate (delt HTML via iframe) */}
      {/* min-h-0: tegneflaten krymper i et lavt vindu, så verktøyraden under aldri skyves ut. */}
      <div className="relative min-h-0 flex-1">
        <iframe
          ref={iframeRef}
          title={t("annotering.tittel")}
          srcDoc={ANNOTERINGS_HTML}
          sandbox="allow-scripts"
          className="h-full w-full border-0"
        />
        {!erKlar && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black px-8">
            <span className={`text-center text-base ${bildeFeil ? "text-white" : "text-gray-400"}`}>
              {bildeFeil ? t("annotering.bildeFeil") : t("annotering.lasterBilde")}
            </span>
          </div>
        )}
        {/* Slett (ORDRE 8, Kenneth 30.10): rund rød søppelbøtte nede til høyre på bildet, bare
            når noe er valgt. Sletter alle valgte; Angre legger dem tilbake. Ingen modal. */}
        {antallValgt > 0 && erKlar && (
          <button
            type="button"
            onClick={() => sendMelding({ type: "slettValgt" })}
            title={t("annotering.slettHjelp")}
            aria-label={t("annotering.slett")}
            className="absolute bottom-4 right-4 flex h-12 w-12 items-center justify-center rounded-full bg-red-600 hover:bg-red-700"
          >
            <Trash2 size={22} color="#ffffff" />
          </button>
        )}
      </div>

      {/* Verktøylinje */}
      <div className="flex items-center justify-around bg-gray-900 px-4 py-3">
        {VERKTOYER.map(({ id, ikon: Ikon, labelKey }) => (
          <button
            key={id}
            type="button"
            onClick={() => håndterVerktoybytte(id)}
            className={`flex flex-col items-center rounded-lg px-3 py-2 ${
              aktivtVerktoy === id ? "bg-blue-600" : ""
            }`}
          >
            <Ikon size={22} color={aktivtVerktoy === id ? "#ffffff" : "#9ca3af"} />
            <span className={`mt-0.5 text-[10px] ${aktivtVerktoy === id ? "text-white" : "text-gray-400"}`}>
              {t(labelKey)}
            </span>
          </button>
        ))}
        <button
          type="button"
          onClick={() => sendMelding({ type: "angre" })}
          className="flex flex-col items-center rounded-lg px-3 py-2"
        >
          <Undo2 size={22} color="#9ca3af" />
          <span className="mt-0.5 text-[10px] text-gray-400">{t("annotering.angre")}</span>
        </button>
      </div>
    </div>
  );
}

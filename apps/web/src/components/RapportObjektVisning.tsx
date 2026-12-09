"use client";

import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { trpc } from "@/lib/trpc";
import { normaliserRad } from "./rapportobjekter/typer";
import type { RapportObjekt } from "./rapportobjekter/typer";
import { formaterDato, formaterDatoTid } from "@sitedoc/pdf";
import type { VaerVerdi } from "@sitedoc/pdf";
import { harTegningsmarkor, normaliserOpsjon, oversettStandardtekst, visningsBilde, type AnnoterbartVedlegg, type ReportObjectType } from "@sitedoc/shared";
import { AnnotertBilde } from "@/components/AnnotertBilde";

// Trafikklys-farge → label + CSS-klasse (web bruker Tailwind-klasser, ikke hex)
const TRAFIKKLYS: Record<string, { label: string; klasse: string }> = {
  green: { label: "Godkjent", klasse: "bg-green-500" },
  yellow: { label: "Anmerkning", klasse: "bg-yellow-400" },
  red: { label: "Avvik", klasse: "bg-red-500" },
  gray: { label: "Ikke relevant", klasse: "bg-gray-400" },
};

interface TreObjekt extends RapportObjekt {
  children: TreObjekt[];
}

export interface TegningPosisjonVerdi {
  drawingId?: string;
  positionX?: number;
  positionY?: number;
  drawingName?: string;
}

/* ------------------------------------------------------------------ */
/*  Felt-label + verdi-wrapper                                         */
/* ------------------------------------------------------------------ */

function FeltRad({
  label,
  children,
  tom,
}: {
  label: string;
  children: React.ReactNode;
  tom?: boolean;
}) {
  if (tom) return null;
  return (
    <div className="print-no-break py-2">
      <p className="text-xs font-medium text-gray-500">{label}</p>
      <div className="mt-0.5">{children}</div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Hovedkomponent                                                     */
/* ------------------------------------------------------------------ */

/**
 * Read-only signaturliste-status til lesevisning/print. Data bor server-side
 * (trpc.signatur) — kalleren (skriv-ut-siden) fyller dette per signature_list-
 * objektid. Utelatt → objektet vises som «Se signaturliste i dokumentet».
 */
export interface SignaturListeVisning {
  status: { signert: number; av: number; rundeNr: number | null };
  laast: boolean;
  rader: Array<{
    navn: string;
    firma: string | null;
    tidspunkt: string | null;
    hmsKort: string | null;
    tilstand: "signert" | "forrige" | "mangler";
    rundeNr: number | null;
  }>;
}

export function RapportObjektVisning({
  objekt,
  verdi,
  nestingNivå = 0,
  data,
  prosjektAdresse,
  signaturData,
}: {
  objekt: TreObjekt;
  verdi: unknown;
  nestingNivå?: number;
  data?: Record<string, { verdi?: unknown }>;
  /** Prosjektadresse — brukes for location-felt som ikke lagres i data */
  prosjektAdresse?: string | null;
  /** Signaturliste-data per objektid (SJA/HMS-runder) — kun read/print-veien. */
  signaturData?: Record<string, SignaturListeVisning>;
}) {
  const marginKlasse =
    nestingNivå === 1
      ? "ml-4"
      : nestingNivå === 2
        ? "ml-8"
        : nestingNivå >= 3
          ? "ml-12"
          : "";

  return (
    <div className={marginKlasse}>
      <ObjektInnhold objekt={objekt} verdi={verdi} data={data} prosjektAdresse={prosjektAdresse} signaturData={signaturData} />
      {objekt.children.length > 0 && (
        <div className="mt-1">
          {objekt.children.map((barn) => {
            const barnVerdi = data?.[barn.id]?.verdi ?? null;
            return (
              <RapportObjektVisning
                key={barn.id}
                objekt={barn}
                verdi={barnVerdi}
                nestingNivå={nestingNivå + 1}
                data={data}
                prosjektAdresse={prosjektAdresse}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Vedlegg + kommentar for repeater-barn                               */
/* ------------------------------------------------------------------ */

/**
 * `visningsBilde` for rapportvisningens løst typede vedlegg (A2, én fil pr. annotert bilde): ny
 * modell → laget oppå originalen. `originalUrl`/`annotering` ligger i JSON-en, men holdes UTE av de
 * inline vedleggstypene her: med `AnnoteringsLag` i dem bikket papirkurvens tRPC-spørring over
 * TS2589 (målt kaldt 2026-12-05). Derfor cast via `unknown` i én hjelper.
 */
function visVedlegg(v: { url?: string }): { url: string | undefined; lag?: AnnoterbartVedlegg["annotering"] } {
  return v.url ? visningsBilde(v as unknown as AnnoterbartVedlegg) : { url: v.url };
}

function RepeaterBarnVedlegg({
  vedlegg,
  kommentar,
}: {
  vedlegg: Array<{ id: string; type: string; url: string; filnavn: string; opprettet?: string }>;
  kommentar: string;
}) {
  const { t } = useTranslation();
  const harVedlegg = vedlegg.length > 0;
  const harKommentar = kommentar.length > 0;
  if (!harVedlegg && !harKommentar) return null;

  const bilder = vedlegg.filter((v) => v.type === "bilde" || /\.(png|jpg|jpeg|gif|webp)$/i.test(v.filnavn));
  const filer = vedlegg.filter((v) => !bilder.includes(v));

  return (
    <div className="mt-1 border-t border-gray-100 pt-1">
      {harKommentar && (
        <p className="text-xs italic text-gray-500">{kommentar}</p>
      )}
      {bilder.length > 0 && (
        <div className="mt-1 grid grid-cols-2 gap-3">
          {bilder.map((bilde) => (
            <div key={bilde.id}>
              <AnnotertBilde
                {...visVedlegg(bilde)}
                alt={bilde.filnavn}
                rammeKlasse="block w-full"
                className="w-full rounded border border-gray-200 bg-gray-50 object-contain"
                style={{ aspectRatio: "5/4" }}
              />
              {bilde.opprettet && (
                <p className="mt-0.5 text-[10px] text-gray-400">
                  {new Date(bilde.opprettet).toLocaleString("nb-NO")}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
      {filer.length > 0 && (
        <p className="mt-1 text-xs text-gray-600">
          {t("rapportVisning.filer")} {filer.map((f) => f.filnavn).join(", ")}
        </p>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Type-spesifikk rendering                                           */
/* ------------------------------------------------------------------ */

function ObjektInnhold({
  objekt,
  verdi,
  data,
  prosjektAdresse,
  signaturData,
}: {
  objekt: TreObjekt;
  verdi: unknown;
  data?: Record<string, { verdi?: unknown }>;
  prosjektAdresse?: string | null;
  signaturData?: Record<string, SignaturListeVisning>;
}) {
  const { type, label } = objekt;
  const { t } = useTranslation();
  // Seedet standardtekst → oversett; firmaets egne strenger → rå. Label tar type for presisjon.
  const visLabel = oversettStandardtekst(label, t, type as ReportObjectType) ?? label;
  const visOpsjon = (s: string) => oversettStandardtekst(s, t) ?? s;

  switch (type) {
    case "heading":
      return (
        <h3 className="mt-4 border-b border-gray-200 pb-1 text-base font-semibold text-gray-900">
          {visLabel}
        </h3>
      );

    case "subtitle":
      return (
        <h4 className="mt-2 text-sm font-medium text-gray-700">{visLabel}</h4>
      );

    case "text_field": {
      const tekst = typeof verdi === "string" ? verdi : "";
      return (
        <FeltRad label={visLabel} tom={!tekst}>
          <p className="whitespace-pre-wrap text-sm text-gray-900">{tekst}</p>
        </FeltRad>
      );
    }

    case "list_single": {
      const råOpsjoner = (objekt.config.options as unknown[]) ?? [];
      const alternativer = råOpsjoner.map(normaliserOpsjon);
      const valgt =
        typeof verdi === "string"
          ? alternativer.find((a) => a.value === verdi)?.label ?? verdi
          : null;
      return (
        <FeltRad label={visLabel} tom={!valgt}>
          <p className="text-sm text-gray-900">{valgt ? visOpsjon(valgt) : null}</p>
        </FeltRad>
      );
    }

    case "list_multi": {
      const råOpsjoner = (objekt.config.options as unknown[]) ?? [];
      const alternativer = råOpsjoner.map(normaliserOpsjon);
      const valgte = Array.isArray(verdi)
        ? (verdi as string[])
            .map((v) => visOpsjon(alternativer.find((a) => a.value === v)?.label ?? v))
            .join(", ")
        : null;
      return (
        <FeltRad label={visLabel} tom={!valgte}>
          <p className="text-sm text-gray-900">{valgte}</p>
        </FeltRad>
      );
    }

    case "traffic_light": {
      const farge = typeof verdi === "string" ? verdi : null;
      const tl = farge ? TRAFIKKLYS[farge] : null;
      return (
        <FeltRad label={visLabel} tom={!tl}>
          {tl && (
            <div className="flex items-center gap-2">
              <span
                className={`inline-block h-4 w-4 rounded-full ${tl.klasse}`}
              />
              <span className="text-sm text-gray-900">{visOpsjon(tl.label)}</span>
            </div>
          )}
        </FeltRad>
      );
    }

    case "integer":
    case "decimal": {
      const tall = verdi != null ? String(verdi) : "";
      const enhet = (objekt.config.enhet as string) ?? (objekt.config.unit as string) ?? "";
      return (
        <FeltRad label={visLabel} tom={!tall}>
          <p className="text-sm text-gray-900">
            {tall}
            {enhet ? ` ${enhet}` : ""}
          </p>
        </FeltRad>
      );
    }

    case "calculation": {
      const resultat = verdi != null ? String(verdi) : "";
      const enhet = (objekt.config.enhet as string) ?? (objekt.config.unit as string) ?? "";
      return (
        <FeltRad label={visLabel} tom={!resultat}>
          <p className="text-sm text-gray-900">
            {resultat}
            {enhet ? ` ${enhet}` : ""}
          </p>
        </FeltRad>
      );
    }

    case "date": {
      return (
        <FeltRad label={visLabel} tom={!verdi}>
          <p className="text-sm text-gray-900">{formaterDato(verdi)}</p>
        </FeltRad>
      );
    }

    case "date_time": {
      return (
        <FeltRad label={visLabel} tom={!verdi}>
          <p className="text-sm text-gray-900">{formaterDatoTid(verdi)}</p>
        </FeltRad>
      );
    }

    case "person": {
      const navn = typeof verdi === "string" ? verdi : "";
      return (
        <FeltRad label={visLabel} tom={!navn}>
          <p className="text-sm text-gray-900">{navn}</p>
        </FeltRad>
      );
    }

    case "persons": {
      const personer = Array.isArray(verdi) ? (verdi as string[]).join(", ") : "";
      return (
        <FeltRad label={visLabel} tom={!personer}>
          <p className="text-sm text-gray-900">{personer}</p>
        </FeltRad>
      );
    }

    case "company": {
      const firma = typeof verdi === "string" ? verdi : "";
      return (
        <FeltRad label={visLabel} tom={!firma}>
          <p className="text-sm text-gray-900">{firma}</p>
        </FeltRad>
      );
    }

    case "attachments": {
      const vedlegg = Array.isArray(verdi) ? (verdi as Array<{ id?: string; url?: string; filnavn?: string; type?: string; opprettet?: string }>) : [];
      const bilder = vedlegg.filter((v) => v.type === "bilde" || /\.(png|jpg|jpeg|gif|webp)$/i.test(v.filnavn ?? ""));
      const filer = vedlegg.filter((v) => !bilder.includes(v));
      return (
        <FeltRad label={visLabel} tom={vedlegg.length === 0}>
          <div>
            {bilder.length > 0 && (
              <div className="grid grid-cols-2 gap-3">
                {bilder.map((bilde, idx) => {
                  return (
                    <div key={bilde.id ?? idx}>
                      <AnnotertBilde
                        {...visVedlegg(bilde)}
                        alt={bilde.filnavn ?? "Vedlegg"}
                        rammeKlasse="block w-full"
                        className="w-full rounded border border-gray-200 bg-gray-50 object-contain"
                        style={{ aspectRatio: "5/4" }}
                      />
                      {bilde.opprettet && (
                        <p className="mt-0.5 text-[10px] text-gray-400">
                          {new Date(bilde.opprettet).toLocaleString("nb-NO")}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
            {filer.length > 0 && (
              <p className="mt-1 text-sm text-gray-600">
                {filer.map((f) => f.filnavn).join(", ")}
              </p>
            )}
          </div>
        </FeltRad>
      );
    }

    case "weather": {
      const v = (verdi as VaerVerdi) ?? {};
      const deler: string[] = [];
      if (v.temp) deler.push(v.temp);
      if (v.conditions) deler.push(v.conditions);
      if (v.wind) deler.push(`Vind ${v.wind}`);
      if (v.precipitation) deler.push(`Nedbør ${v.precipitation}`);
      const tekst = deler.join(", ");
      return (
        <FeltRad label={visLabel} tom={!tekst}>
          <p className="text-sm text-gray-900">{tekst}</p>
        </FeltRad>
      );
    }

    case "signature": {
      const harSignatur = typeof verdi === "string" && verdi.length > 0;
      return (
        <FeltRad label={visLabel} tom={!harSignatur}>
          {harSignatur ? (
            <img
              src={verdi as string}
              alt="Signatur"
              className="max-h-[80px]"
            />
          ) : null}
        </FeltRad>
      );
    }

    case "signature_list": {
      // Signaturliste (SJA/HMS-runder) — read-only status i lesevisning/print.
      // F7: IKKE SIGNERT + forrige-runde-rader vises alltid. Data fra kalleren.
      const sd = signaturData?.[objekt.id];
      if (!sd) {
        return (
          <FeltRad label={visLabel} tom>
            <p className="text-sm text-gray-500">{t("signaturliste.seIDokument", "Se signaturliste i dokumentet")}</p>
          </FeltRad>
        );
      }
      return (
        <FeltRad label={visLabel} tom={false}>
          <p className="mb-1 text-sm font-medium text-gray-900">
            {sd.status.rundeNr != null && `${t("signaturliste.runde", "Runde {{nr}}", { nr: sd.status.rundeNr })} · `}
            {t("signaturliste.status", "{{signert}} av {{av}} signert", { signert: sd.status.signert, av: sd.status.av })}
          </p>
          <table className="w-full text-sm">
            <tbody>
              {sd.rader.map((r, i) => (
                <tr key={i} className={r.tilstand === "signert" ? "text-gray-900" : "text-amber-700"}>
                  <td className="py-0.5 pr-3">{r.navn}{r.firma && <span className="text-gray-500"> · {r.firma}</span>}</td>
                  <td className="py-0.5 pr-3">{r.hmsKort ?? ""}</td>
                  <td className="py-0.5">
                    {r.tilstand === "mangler"
                      ? <strong>{t("signaturliste.ikkeSignert", "IKKE SIGNERT")}</strong>
                      : (r.tidspunkt ?? "")}
                    {r.tilstand === "forrige" && r.rundeNr != null && ` (${t("signaturliste.runde", "Runde {{nr}}", { nr: r.rundeNr })})`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </FeltRad>
      );
    }

    case "location": {
      // AVVIKLET 2026-09-02 (begrepsrydding): location-objektet er fjernet fra palett +
      // seeds. Det viste tidligere prosjektadressen i lesevisning — en adresselinje PDF-en
      // bevisst utelater (paritetsbrudd). Lesevisning skal følge PDF: render INGENTING.
      // Byggeplass/adresse bæres av kontekstheaderen. LEGACY-VERN: casen står igjen (som
      // no-op) fordi location-objekter fortsatt lever i eksisterende maler til malryddingen
      // (D8/D9) fjerner dem — uten casen ville de falt til default og vist «ukjent felttype».
      return null;
    }

    case "drawing_position": {
      const pos = verdi as TegningPosisjonVerdi | null;
      // Paritetsregel (2026-09-02): lesevisning følger PDF-ens harMarkor. Tegning uten
      // punkt dokumenterer ingenting → vis som «ingen lokasjon», ikke en tom kartboks.
      if (!harTegningsmarkor(pos)) {
        return <FeltRad label={visLabel} tom>{null}</FeltRad>;
      }
      return (
        <FeltRad label={visLabel}>
          <TegningPosisjonPrint pos={pos} />
        </FeltRad>
      );
    }

    case "repeater": {
      // Rad-id (2026-08-22): normaliser gammel/ny radform ved lesing → { _radId, felter }.
      const repeaterRader = Array.isArray(verdi) ? (verdi as unknown[]).map(normaliserRad) : [];
      const repeaterBarn = objekt.children ?? [];

      if (repeaterRader.length === 0) {
        return <FeltRad label={visLabel} tom>{null}</FeltRad>;
      }

      return (
        // Ikke print-no-break på hele repeateren — en lang liste (mange rader +
        // bilder) blir da én ubrytbar blokk som dyttes til neste side og etterlater
        // en tom side. Hver rad er ubrytbar for seg; listen kan brytes mellom rader.
        <div className="py-2">
          <p className="mb-2 text-xs font-medium text-gray-500">{label}</p>
          <div className="flex flex-col gap-2">
            {repeaterRader.map((rad, radIdx) => (
              <div key={rad._radId} className="print-no-break rounded border border-gray-200 px-3 py-2">
                <p className="mb-1 text-[11px] font-semibold text-gray-400">{radIdx + 1} {label}</p>
                {repeaterBarn.map((barn) => {
                  const feltData = rad.felter[barn.id];
                  const barnVerdi = feltData?.verdi ?? null;
                  const barnVedlegg = feltData?.vedlegg ?? [];
                  const barnKommentar = feltData?.kommentar ?? "";
                  return (
                    <div key={barn.id}>
                      <RapportObjektVisning
                        objekt={barn}
                        verdi={barnVerdi}
                        nestingNivå={0}
                        data={data}
                        prosjektAdresse={prosjektAdresse}
                      />
                      <RepeaterBarnVedlegg vedlegg={barnVedlegg} kommentar={barnKommentar} />
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      );
    }

    default: {
      const tekstVerdi = verdi != null ? String(verdi) : "";
      return (
        <FeltRad label={visLabel} tom={!tekstVerdi}>
          <p className="text-sm text-gray-900">{tekstVerdi}</p>
        </FeltRad>
      );
    }
  }
}

/* ------------------------------------------------------------------ */
/*  Tegningsposisjon — oversikt + detalj                               */
/* ------------------------------------------------------------------ */

const DETALJ_ZOOM = 4;

/** Rendrer første side av en PDF/bilde til en data-URL via canvas */
function useTegningSomBilde(url: string | null, erPdf: boolean): string | null {
  const [bildeUrl, setBildeUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!url) return;
    let avbrutt = false;

    if (!erPdf) {
      // Bilde — last inn og konverter til data-URL for pålitelighet
      // Ingen crossOrigin — bildene lastes fra same-origin (/api/uploads/)
      const img = new Image();
      img.onload = () => {
        if (avbrutt) return;
        // Skaler ned store bilder for å holde data-URL håndterbar
        const MAX_W = 2400;
        let w = img.naturalWidth;
        let h = img.naturalHeight;
        if (w > MAX_W) {
          h = Math.round(h * (MAX_W / w));
          w = MAX_W;
        }
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d")!;
        ctx.drawImage(img, 0, 0, w, h);
        setBildeUrl(canvas.toDataURL("image/png"));
      };
      img.onerror = () => {
        // Fallback: bruk URL direkte
        if (!avbrutt) setBildeUrl(url);
      };
      img.src = url;
      return () => { avbrutt = true; };
    }

    // PDF — rendre med pdfjs-dist v4
    (async () => {
      try {
        const pdfjsLib = await import("pdfjs-dist");
        pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

        const pdf = await pdfjsLib.getDocument(url).promise;
        const side = await pdf.getPage(1);
        const viewport = side.getViewport({ scale: 2 });
        const canvas = document.createElement("canvas");
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        const ctx = canvas.getContext("2d")!;
        await side.render({ canvasContext: ctx, viewport }).promise;
        if (!avbrutt) {
          setBildeUrl(canvas.toDataURL("image/png"));
        }
      } catch (e) {
        console.error("Kunne ikke rendre PDF til bilde:", e);
        if (!avbrutt) setBildeUrl("error:" + String(e));
      }
    })();

    return () => { avbrutt = true; };
  }, [url, erPdf]);

  return bildeUrl;
}

const DETALJ_UTSNITT = 0.125; // 12.5% av bildet
const DETALJ_TIMEOUT = 3000; // Fallback etter 3s

/** Generer detalj-utsnitt via canvas — med fallback til oversiktsbilde */
function useDetaljCanvas(bildeSrc: string | null, posX: number, posY: number): { url: string | null; klar: boolean } {
  const [detaljUrl, setDetaljUrl] = useState<string | null>(null);
  const [klar, setKlar] = useState(false);

  useEffect(() => {
    if (!bildeSrc || bildeSrc.startsWith("error")) {
      setKlar(true);
      return;
    }
    let avbrutt = false;
    setDetaljUrl(null);
    setKlar(false);

    // Fallback-timer: etter 3s markér som klar uten detalj
    const fallbackTimer = setTimeout(() => {
      if (!avbrutt && !klar) {
        setKlar(true);
      }
    }, DETALJ_TIMEOUT);

    const img = new Image();
    // bildeSrc er data-URL fra useTegningSomBilde — ingen crossOrigin nødvendig

    img.onload = () => {
      if (avbrutt) return;
      try {
        const ow = img.naturalWidth;
        const oh = img.naturalHeight;
        if (ow === 0 || oh === 0) { setKlar(true); return; }

        const dw = 800;
        const dh = Math.round(dw / (ow / oh));
        const canvas = document.createElement("canvas");
        canvas.width = dw;
        canvas.height = dh;
        const ctx = canvas.getContext("2d")!;

        const srcW = ow * DETALJ_UTSNITT;
        const srcH = oh * DETALJ_UTSNITT;
        const srcCx = (posX / 100) * ow;
        const srcCy = (posY / 100) * oh;
        const srcX = Math.max(0, Math.min(ow - srcW, srcCx - srcW / 2));
        const srcY = Math.max(0, Math.min(oh - srcH, srcCy - srcH / 2));

        ctx.drawImage(img, srcX, srcY, srcW, srcH, 0, 0, dw, dh);

        // Prikk i sentrum av utsnittet
        const dpx = ((srcCx - srcX) / srcW) * dw;
        const dpy = ((srcCy - srcY) / srcH) * dh;
        ctx.beginPath(); ctx.arc(dpx, dpy, 13, 0, Math.PI * 2); ctx.fillStyle = "#ffffff"; ctx.fill();
        ctx.beginPath(); ctx.arc(dpx, dpy, 10, 0, Math.PI * 2); ctx.fillStyle = "#ef4444"; ctx.fill();

        const resultat = canvas.toDataURL("image/png");
        if (!avbrutt) { setDetaljUrl(resultat); setKlar(true); }
      } catch {
        // Canvas feilet — faller tilbake til oversiktsbilde
        if (!avbrutt) setKlar(true);
      }
    };

    img.onerror = () => {
      // Bilde kunne ikke lastes — faller tilbake
      if (!avbrutt) setKlar(true);
    };

    img.src = bildeSrc;

    return () => { avbrutt = true; clearTimeout(fallbackTimer); };
  }, [bildeSrc, posX, posY]);

  return { url: detaljUrl, klar };
}

export function TegningPosisjonPrint({ pos }: { pos: TegningPosisjonVerdi }) {
  const { t } = useTranslation();
  const { data: tegning } = trpc.tegning.hentMedId.useQuery(
    { id: pos.drawingId! },
    { enabled: !!pos.drawingId },
  );

  const x = pos.positionX ?? 50;
  const y = pos.positionY ?? 50;
  const drawingName = pos.drawingName ?? "";

  const fileUrl = tegning?.fileUrl
    ? tegning.fileUrl.startsWith("/uploads/")
      ? `/api/uploads${tegning.fileUrl.replace("/uploads", "")}`
      : tegning.fileUrl
    : null;

  const fileType = (tegning as { fileType?: string } | undefined)?.fileType?.toLowerCase() ?? "";
  const erPdf = fileType === "pdf";

  // Rendre tegning til data-URL (PDF via pdfjs-dist, bilder via canvas)
  const bildeSrc = useTegningSomBilde(fileUrl, erPdf);

  // Canvas-generert detalj-utsnitt (hook må kalles ALLTID, før tidlige returns)
  const { url: detaljSrc, klar: detaljKlar } = useDetaljCanvas(bildeSrc, x, y);

  const tegningNummer = (tegning as { drawingNumber?: string | null } | undefined)?.drawingNumber;
  const visNavn = tegningNummer ?? drawingName;

  if (!fileUrl) {
    return <p className="text-sm text-gray-900">{visNavn}</p>;
  }

  if (!bildeSrc) {
    // data-utskrift-venter: tegningen rendres via pdfjs/canvas til en data-URL,
    // ikke som et <img> ennå — så auto-utskriftens `document.images`-venting ser
    // den ikke. Merket holdt klient-utskriften tilbake til innholdet fantes.
    // Konsumenten (lib/utskrift-print.ts) ble fjernet i F2 (klient-utskrift
    // erstattet av arkiv-PDF); merket er beholdt, men leses ikke lenger.
    return (
      <div data-utskrift-venter="">
        <p className="text-sm font-medium text-gray-700">{visNavn}</p>
        <p className="mt-1 text-xs text-gray-400">{t("tegningsvelger.lasterTegning")}</p>
      </div>
    );
  }

  if (bildeSrc?.startsWith("error")) {
    return (
      <div>
        <p className="text-sm font-medium text-gray-700">{visNavn}</p>
        <p className="mt-1 text-xs text-red-400">{t("rapportVisning.kunneIkkeLasteTegning")}</p>
        <p className="mt-0.5 text-[10px] text-red-300 break-all">{bildeSrc.replace("error:", "")}</p>
      </div>
    );
  }

  return (
    // Detaljutsnittet genereres av useDetaljCanvas etter at hovedbildet finnes;
    // hold utskriften til `detaljKlar` så det canvas-genererte <img> er på plass.
    <div data-utskrift-venter={detaljKlar ? undefined : ""}>
      <p className="mb-2 text-sm font-medium text-gray-700">{visNavn}</p>

      <div className="bilde-grid">
        {/* Oversiktsbilde med markør */}
        <div className="bilde-celle relative rounded border border-gray-200 bg-gray-50" style={{ height: "260px" }}>
          <img
            src={bildeSrc}
            alt={drawingName}
            className="h-full w-full object-contain"
          />
          {/* Rød markør */}
          <div
            className="absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-red-500 shadow-md"
            style={{ left: `${x}%`, top: `${y}%` }}
          />
          {/* Detalj-ramme */}
          <div
            className="absolute border-2 border-red-400"
            style={{
              width: `${100 / DETALJ_ZOOM}%`,
              height: `${100 / DETALJ_ZOOM}%`,
              left: `${Math.max(0, Math.min(100 - 100 / DETALJ_ZOOM, x - 100 / DETALJ_ZOOM / 2))}%`,
              top: `${Math.max(0, Math.min(100 - 100 / DETALJ_ZOOM, y - 100 / DETALJ_ZOOM / 2))}%`,
            }}
          />
        </div>

        {/* Detaljutsnitt — canvas-generert bilde */}
        <div className="bilde-celle rounded border border-gray-200" style={{ height: "260px" }}>
          {detaljSrc ? (
            <img src={detaljSrc} alt={`Detalj: ${drawingName}`} className="h-full w-full object-contain" />
          ) : (
            <div className="flex h-full items-center justify-center bg-gray-50 text-xs text-gray-400">
              {detaljKlar ? "Detalj utilgjengelig" : "Laster detalj…"}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

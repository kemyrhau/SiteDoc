/**
 * Felt-renderer — konverterer et rapportobjekt + verdi til HTML-streng.
 * Støtter alle 23+ felttyper. Brukes av både sjekkliste- og oppgave-PDF.
 */

import type { TreObjekt, FeltVerdi, VaerVerdi, PdfConfig } from "./typer";
import { TRAFIKKLYS } from "./konstanter";
import { esc, normaliserOpsjon, trafikklysEtikettPdf, formaterDato, formaterDatoTid, fullBildeUrl, lesSignaturVerdiPdf, formaterSignaturLinjePdf, byggGrenseVerdi, byggTilfoyelser, formaterVaerTekst, bildeMerke, nyBildeTeller, samleBildeNr, byggFilListe } from "./hjelpere";
import type { BildeTeller } from "./hjelpere";
// D2/D3 foldet inn i renderFelt (2026-08-24): felt.ts-frysen ble opphevet — mobil BUNDLER
// felt.ts, men KJØRER den aldri (byggSjekklisteHtml/renderAllefelter-grenen er slettet etter
// arkivmal-overgangen), så den er nå ren server/arkiv-renderer. Intercept-i-innhold.ts droppet;
// tegningsutsnitt + instruksjonstyper rendres her. Acyklisk: tegningsfelt/instruksjonsfelt
// importerer verken felt eller innhold.
import { byggArkivTegningsposisjon } from "./arkivmal/tegningsfelt";
import { byggInstruksjonsfelt } from "./arkivmal/instruksjonsfelt";
import { byggSignaturListe } from "./arkivmal/signaturliste";

// ---------------------------------------------------------------------------
//  Hovedfunksjon
// ---------------------------------------------------------------------------

/**
 * Renderer et enkelt felt (rapportobjekt + verdi) til HTML-streng.
 * Rekkefølge: label → verdi → bilder → tilføyelser → kommentar → fil-vedlegg.
 * `teller` er dokumentets løpende bildenummer (byggInnhold eier én pr. dokument);
 * utelatt → egen teller fra 01 med feltets lagrede nummer reservert (enkeltfelt-kall).
 */
export function renderFelt(
  objekt: TreObjekt,
  felt: FeltVerdi | undefined,
  config: PdfConfig,
  teller: BildeTeller = nyBildeTeller(samleBildeNr(felt)),
): string {
  const { type, label } = objekt;
  const verdi = felt?.verdi;
  const tom = verdi === null || verdi === undefined || verdi === "";

  // Overskrift/undertittel
  if (type === "heading") {
    return `<div class="heading">${esc(label)}</div>`;
  }
  if (type === "subtitle") {
    return `<div class="subtitle">${esc(label)}</div>`;
  }

  // Dokument-lokasjon rendres på dokumentnivå (byggLokasjonsblokk), ikke som felt.
  if (type === "location") return "";
  // D2: tegningsutsnitt for feltnivå-markør (uten markør/bilde → "").
  if (type === "drawing_position") return byggArkivTegningsposisjon(verdi, config.tegningsOppslag);
  // D3: instruksjonstyper (info_text/info_image/video/quiz) — dokumentasjonsdata (quiz-svar).
  const instruksjon = byggInstruksjonsfelt(objekt, felt);
  if (instruksjon !== null) return instruksjon;

  // Signaturliste (SJA/HMS-runder): data bor i egne tabeller, ikke i felt.verdi
  // — rendres fra config.signaturOppslag[objektId]. F7: viser IKKE SIGNERT +
  // forrige-runde-rader. Kun arkiv (config har oppslaget); mobil setter det aldri.
  if (type === "signature_list") return byggSignaturListe(label, objekt.id, config);

  // Verdi-HTML per type
  let verdiHtml = "";

  switch (type) {
    case "text_field":
      verdiHtml = tom
        ? `<span class="tom">Ikke utfylt</span>`
        : `<span class="tekst-verdi">${esc(String(verdi))}</span>`;
      break;

    case "list_single": {
      const opsjoner = ((objekt.config.options as unknown[]) ?? []).map(normaliserOpsjon);
      const valgt = typeof verdi === "string" ? opsjoner.find((o) => o.value === verdi)?.label ?? verdi : null;
      verdiHtml = valgt ? esc(valgt) : `<span class="tom">Ikke utfylt</span>`;
      break;
    }

    case "list_multi": {
      const opsjoner = ((objekt.config.options as unknown[]) ?? []).map(normaliserOpsjon);
      const valgte = Array.isArray(verdi)
        ? (verdi as string[]).map((v) => opsjoner.find((o) => o.value === v)?.label ?? v)
        : [];
      verdiHtml = valgte.length > 0 ? esc(valgte.join(", ")) : `<span class="tom">Ikke utfylt</span>`;
      break;
    }

    case "traffic_light": {
      const tl = typeof verdi === "string" ? TRAFIKKLYS[verdi] : null;
      if (tl) {
        // Feltets egne options overstyrer etiketten (delmengde/omdøpt lyssett); fargen følger verdien.
        const label = trafikklysEtikettPdf(verdi as string, objekt.config.options, tl.label);
        verdiHtml = `<span class="trafikklys" style="background:${tl.farge};"></span> ${esc(label)}`;
      } else if (typeof verdi === "string" && verdi.trim() !== "") {
        // Foreldreløs verdi (utenfor TRAFIKKLYS — malen redigert / eldre verdisett): vis den RÅ,
        // aldri stille tap i et signert dokument. Hardkodet nb som resten av arkiv-PDF-en.
        verdiHtml = `${esc(verdi)} <span class="tom">(ikke et gyldig valg)</span>`;
      } else {
        verdiHtml = `<span class="tom">Ikke utfylt</span>`;
      }
      break;
    }

    case "integer":
    case "decimal":
    case "calculation": {
      // Norsk kanonisk `enhet` (fase M-3a del 2) med engelsk `unit`-fallback for
      // eldre maler. Duplisert `??` — IKKE importér @sitedoc/shared: packages/pdf
      // er dokumentert null-avhengigheter (CLAUDE.md § Prosjektstruktur).
      const enhet = (objekt.config.enhet as string) ?? (objekt.config.unit as string) ?? "";
      // Grenseresolver trinn 3 del A: verdi + kravsnapshot (tre tilstander). Snapshotet
      // er ferdig beregnet (sammenstilling.ts) — felt.ts regner ingenting.
      verdiHtml = byggGrenseVerdi(
        tom ? null : `${verdi}${enhet ? ` ${enhet}` : ""}`,
        felt?.grenseSnapshot,
      );
      // Del C: beregnet avvik som egen linje under verdien (mockup panel 3).
      if (!tom && felt?.grenseSnapshot?.avvikTekst) {
        verdiHtml += `<div style="font-size:11px;font-weight:700;color:#b45309;margin-top:2px;">${esc(felt.grenseSnapshot.avvikTekst)}</div>`;
      }
      break;
    }

    case "date":
      verdiHtml = tom ? `<span class="tom">Ikke utfylt</span>` : esc(formaterDato(verdi));
      break;

    case "date_time":
      verdiHtml = tom ? `<span class="tom">Ikke utfylt</span>` : esc(formaterDatoTid(verdi));
      break;

    case "person":
    case "company":
      verdiHtml = tom ? `<span class="tom">Ikke utfylt</span>` : esc(String(verdi));
      break;

    case "persons":
      verdiHtml = Array.isArray(verdi) && verdi.length > 0
        ? esc((verdi as string[]).join(", "))
        : `<span class="tom">Ikke utfylt</span>`;
      break;

    case "weather": {
      const tekst = formaterVaerTekst((verdi as VaerVerdi) ?? {});
      // Tomt/venter/ikke_registrert vær → «Ikke registrert» (vedtak 2026-08-16 punkt 3):
      // et manglende snapshot er en opplysning, ikke en systemfeil. Aldri «dagens vær».
      verdiHtml = tekst ? esc(tekst) : `<span class="tom">Ikke registrert</span>`;
      break;
    }

    case "signature": {
      const sig = lesSignaturVerdiPdf(verdi);
      if (sig) {
        verdiHtml = `<img src="${sig.dataUrl}" style="max-height:60px;" />`;
        // Navn + tidspunkt under signaturen (fabel-vedtak 05.09). Legacy-signaturer
        // (rå streng, ingen tidspunkt) → linjen er null → bildet vises som før.
        const linje = formaterSignaturLinjePdf(sig);
        if (linje) verdiHtml += `<div style="font-size:11px;color:#666;margin-top:2px;">${esc(linje)}</div>`;
      } else {
        verdiHtml = `<span class="tom">Ikke signert</span>`;
      }
      break;
    }

    case "attachments": {
      // Frittstående vedlegg-felt (ikke per-felt-vedlegg)
      const vedleggListe = Array.isArray(verdi)
        ? (verdi as Array<{ id?: string; url?: string; filnavn?: string; type?: string; bildeNr?: number; opptakTidspunkt?: string | null; opprettet?: string }>)
        : [];
      if (vedleggListe.length === 0) {
        // Opt-in (arkivmal): tomt vedleggsfelt skjules ikke — byggherre skal se
        // at feltet finnes men er tomt. Mobil (uten flagget) beholder dagens skjul.
        return config.visTommeStrukturer
          ? `<div class="felt-blokk"><div class="felt-label">${esc(label)}</div><div class="felt-verdi"><span class="tom">Ingen vedlegg</span></div></div>`
          : "";
      }
      const bilder = vedleggListe.filter((v) => v.type === "bilde" || /\.(png|jpg|jpeg|gif|webp)$/i.test(v.filnavn ?? ""));
      const filer = vedleggListe.filter((v) => !bilder.includes(v));
      let html = `<div class="felt-blokk"><div class="felt-label">${esc(label)}</div>`;
      if (bilder.length > 0) {
        html += `<div class="bilde-rutenett">`;
        bilder.forEach((b) => {
          const src = fullBildeUrl(b.url ?? "", config.bildeBaseUrl);
          html += `<div class="bilde-kort"><img src="${esc(src)}" class="bilde-img" /><div class="ark-bilde-tekst">${bildeMerke(b, teller)}</div></div>`;
        });
        html += `</div>`;
      }
      // PDF-1: med «Ta med vedlegg» listes filnavnene; ellers dagens teller.
      html += byggFilListe(filer, config, `<div class="vedlegg-teller">📎 ${filer.length} fil${filer.length > 1 ? "er" : ""}</div>`);
      html += `</div>`;
      return html;
    }

    case "repeater": {
      // Repeater-case er FROSSET (mobil-sti til EAS-adopsjon). Arkivmalen
      // overstyrer repeater via egen tabell-renderer (byggRepeaterTabell) —
      // felt.ts rører ikke repeater. Mobil beholder div-blokk-formen.
      const rader = Array.isArray(verdi) ? (verdi as Record<string, FeltVerdi>[]) : [];
      if (rader.length === 0) return "";
      const barn = objekt.children ?? [];
      let repeaterHtml = `<div class="felt-blokk"><div class="felt-label">${esc(label)}</div>`;
      rader.forEach((rad, idx) => {
        repeaterHtml += `<div class="repeater-rad"><div class="repeater-nr">${idx + 1}. ${esc(label)}</div>`;
        for (const b of barn) {
          const bFelt = rad[b.id] as FeltVerdi | undefined;
          repeaterHtml += renderFelt(b, bFelt, config, teller);
        }
        repeaterHtml += `</div>`;
      });
      repeaterHtml += `</div>`;
      return repeaterHtml;
    }

    case "bim_property":
    case "zone_property":
    case "room_property":
      verdiHtml = tom ? `<span class="tom">Ikke utfylt</span>` : esc(String(verdi));
      break;

    default:
      verdiHtml = tom
        ? `<span class="tom">Ikke utfylt</span>`
        : esc(typeof verdi === "object" ? JSON.stringify(verdi) : String(verdi));
  }

  // Bygg felt-blokk: label → verdi → bilder → tilføyelser → kommentar → filer
  // (ordre 2026-11-04 (2): svaret leses før bildene som dokumenterer det).
  const bilder = (felt?.vedlegg ?? []).filter((v) => v.type === "bilde" || /\.(png|jpg|jpeg|gif|webp)$/i.test(v.filnavn));
  const filer = (felt?.vedlegg ?? []).filter((v) => !bilder.includes(v));
  const maksHoyde = config.maksbildeHoyde ?? 260;

  let html = `<div class="felt-blokk">`;
  html += `<div class="felt-label">${esc(label)}</div>`;

  // Verdi/tekst
  if (verdiHtml) {
    html += `<div class="felt-verdi">${verdiHtml}</div>`;
  }

  // Bilder i 2-kolonners rutenett, bildetekst «Bilde NN · tid» under hvert bilde
  if (bilder.length > 0) {
    html += `<div class="bilde-rutenett">`;
    bilder.forEach((b) => {
      const src = fullBildeUrl(b.url, config.bildeBaseUrl);
      html += `<div class="bilde-kort">`;
      // 5:4-plass: makshøyden uttrykkes som bredde (høyde = bredde × 4/5), så rammen aldri klemmes.
      html += `<img src="${esc(src)}" class="bilde-img" style="max-width:${Math.round(maksHoyde * 1.25)}px;" />`;
      html += `<div class="ark-bilde-tekst">${bildeMerke(b, teller)}</div>`;
      html += `</div>`;
    });
    html += `</div>`;
  }

  // Tilføyelser (tapte offline-kollisjonsverdier) — ETTER verdi og bilder, FØR kommentar.
  html += byggTilfoyelser(felt?.tilfoyelser);

  // Kommentar
  if (felt?.kommentar) {
    html += `<div class="kommentar">${esc(felt.kommentar)}</div>`;
  }

  // Fil-vedlegg (PDF-1: filnavn med «Ta med vedlegg», ellers teller)
  html += byggFilListe(filer, config, `<div class="vedlegg-teller">📎 ${filer.length} fil${filer.length > 1 ? "er" : ""}</div>`);

  html += `</div>`;
  return html;
}

// ---------------------------------------------------------------------------
//  Render alle felter fra et objekt-tre
// ---------------------------------------------------------------------------

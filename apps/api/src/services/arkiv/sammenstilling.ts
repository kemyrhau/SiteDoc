/**
 * Arkivmal — sammenstilling (Stage 4b-2, api-orkestrator).
 *
 * Kjeder api-data → ferdig arkiv-HTML for sjekkliste (oppgave/HMS følger samme
 * mønster). Rekkefølge: hent → persons-resolver → inline+komprimér bilder →
 * byggInnhold → logg-lesere+byggArkivLogg → statusceller/signaturer →
 * byggArkivDokument. Bilde-lesing er injisert (`hentBildeBytes`) — 4c leverer
 * disk-lesing fra uploads; her er det avkoblet og testbart. Containeren får
 * ferdig HTML med bilder inlinet (nettverksfri).
 */

import type { PrismaClient } from "@sitedoc/db";
import { byggObjektTre } from "@sitedoc/shared/types";
import { standardFeltNavn, nb, visningsBilde, type AnnoteringsLag } from "@sitedoc/shared";
import {
  byggInnhold,
  byggArkivLogg,
  byggKolonnerPerFelt,
  byggArkivDokument,
  byggArkivSide,
  byggLokasjonsblokk,
  byggTegningssider,
  velgHelsider,
  prosjektReferanseForUtskrift,
  statusTekst,
  statusSemantiskFarge,
  formaterNummer,
  formaterDatoKort,
  erPdfVedlegg,
  type RapportObjekt,
  type TreObjekt,
  type FeltVerdi,
  type StatusCelle,
  type ArkivSignatur,
  type ArkivDokumentInput,
  type ArkivKategori,
  type Utskriftsinnstillinger,
  type TegningsOppslagOppf,
  type TegningssideData,
  type HendelseRad,
  type SignaturListeData,
} from "@sitedoc/pdf";
import { hentSignaturListeData } from "../signaturliste";
import { resolverPersonnavn } from "./persons-resolver";
import { inlineBilder, bildeNokkel, type BildeKilde } from "./bilde-inliner";
import { lesHendelseslogg, lesEndringslogg } from "./logg-lesere";
import { samleRepeaterMarkorer, byggUtsnittCrop, malBildeDimensjoner, type RepeaterMarkor } from "./tegningsmarkorer";
import { injiserGrenseSnapshot } from "./grensesnapshot";
import { filtrerSynligeArkivObjekter } from "./synlighet";
import { hentSjekklisteOppgaver, type OppgaveTilgang } from "./oppgave-henvisning";

interface BildeRef { url: string; filnavn?: string; type?: string; originalUrl?: string; annotering?: AnnoteringsLag }

/** Hva PDF-en viser for et vedlegg: ny modell → originalen med laget brent inn (A3). */
const bildeKilde = (b: BildeRef): BildeKilde => visningsBilde(b);

const ER_BILDE = (v: BildeRef): boolean =>
  typeof v.url === "string" && (v.type === "bilde" || /\.(png|jpe?g|gif|webp)$/i.test(v.filnavn ?? ""));

/**
 * Alle bilde-referanser i ett felt, uansett nesting-dybde. Dyp traversering fordi
 * bilder også ligger i repeater-RADER (celle-`vedlegg`/`verdi`) — ikke bare i
 * feltets egen `vedlegg`/`verdi`. Uten rekursjon ble 14 av 18 bilder på BEF-001
 * aldri samlet → aldri inlinet → underrapportert i `manglendeVedlegg`.
 */
function bilderIFelt(felt: FeltVerdi): BildeRef[] {
  const ut: BildeRef[] = [];
  const walk = (v: unknown): void => {
    if (Array.isArray(v)) {
      for (const x of v) walk(x);
    } else if (v && typeof v === "object") {
      if (ER_BILDE(v as BildeRef)) ut.push(v as BildeRef);
      else for (const x of Object.values(v)) walk(x);
    }
  };
  walk(felt);
  return ut;
}

export interface SammenstillingOpts {
  /** Leser fil-bytes for en vedlegg-url (4c: fra uploads-disk). null → manglende. */
  hentBildeBytes: (url: string) => Promise<Buffer | null>;
  /** «11.08.2026 14:32» — generert-stempel. */
  generertTekst: string;
  /** Krav #2: default true (lag 2 med). */
  eksport?: boolean;
  /**
   * PDF-1 «Ta med vedlegg»: ikke-bilde-filer listes med filnavn, og PDF-vedlegg samles i
   * `pdfVedlegg` (render.ts legger dem bakerst). Av/utelatt → dagens filteller.
   */
  medVedlegg?: boolean;
  /** PDF-1: dokumenttilgang per oppgave (satt av arkiv-ruten). Utelatt → kun prosjektfilteret. */
  oppgaveTilgang?: OppgaveTilgang;
}

/** PDF-vedlegg som skal legges bakerst (PDF-1, «Ta med vedlegg»). */
export interface PdfVedleggRef {
  url: string;
  filnavn: string;
}

/**
 * Data 4c trenger for å bygge de per-side Playwright-templatene (fortsettelses-
 * header + bunntekst). Playwright-header/-footer rendres i side-margin uten
 * dokumentets CSS, så de bygges med inline-stiler av `render-templates.ts` —
 * her leverer vi kun de rå verdiene (unngår ny DB-henting i render-laget).
 */
export interface RammeData {
  firmaNavn: string;
  orgnr?: string;
  dokumenttype: string;
  dokumentnavn: string;
  dokumentnummer: string;
  dokumentId: string;
  prosjekt: string | null;
  logoDataUrl: string | null;
}

export interface SammenstillingResultat {
  /** Fullt standalone HTML-dokument (én PDF for ett dokument). */
  html: string;
  /** Dette dokumentets `.ark-side`-blokk (uten shell) — for samleutskrift (N1). */
  side: string;
  /** Dokumenttittel (til per-dokument-status i responsen). */
  tittel: string;
  /** Nedlastingsfilnavn for enkeltdokument (`BEF-001.pdf`). */
  filnavn: string;
  /** Kompakt prosjektreferanse (ekstern/intern/SD) — for samleutskrift-filnavn. */
  prosjektRef: string;
  /** Filnavn på vedlegg som ikke kom med → 4c setter x-render-komplett-kontrakten. */
  manglendeVedlegg: string[];
  /** Verdier for per-side header/footer (4c). */
  ramme: RammeData;
  /** PDF-1: oppgaver opprettet fra dokumentet (kun sjekkliste) som brukeren har tilgang til. */
  oppgaveIder: string[];
  /** PDF-1: PDF-vedlegg fra synlige felt (kun når `medVedlegg`), i feltrekkefølge. */
  pdfVedlegg: PdfVedleggRef[];
}

/** «BEF-001» → filnavn. Faller tilbake til `<fallbackPrefix>-<id>` når nummer/prefix mangler. */
function byggFilnavn(prefix: string | null, nummer: number | null, id: string, fallbackPrefix: string): string {
  if (prefix && nummer != null) return `${prefix}-${String(nummer).padStart(3, "0")}.pdf`;
  return `${fallbackPrefix}-${id}.pdf`;
}

// Placeholder for et bilde som ikke lot seg inline (fil mangler/leser feil). MÅ
// være en data-URI: pdf-render-containeren er nettverksløs, så en gjenstående
// `<img src="/uploads/...">` får aldri `naturalWidth>0` → bilde-vakten henger
// hele 20 s-timeouten. Base64-SVG laster momentant (og overlever `esc()` rent —
// kun [A-Za-z0-9+/=]). Synlig «Bilde mangler»-markør i kroppen; mangelen står
// dessuten i loggseksjonen (`byggMangelMerknad`) — mangel-kontrakten fra 4a.
const MANGLENDE_BILDE_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="260">' +
  '<rect width="400" height="260" fill="#f3f4f6" stroke="#d1d5db" stroke-width="2"/>' +
  '<text x="200" y="130" font-family="sans-serif" font-size="18" fill="#6b7280" ' +
  'text-anchor="middle" dominant-baseline="middle">Bilde mangler</text></svg>';
const MANGLENDE_BILDE_DATAURL =
  "data:image/svg+xml;base64," + Buffer.from(MANGLENDE_BILDE_SVG).toString("base64");

/**
 * Erstatter bilde-url-er med inlinede data-URI-er, uansett nesting-dybde (samme
 * rekursjon som `bilderIFelt` — repeater-rader inkludert). Dyp klone; muterer ikke
 * input. Inlinet → data-URI; ikke inlinet → placeholder (ALDRI nettverks-url,
 * se MANGLENDE_BILDE_DATAURL).
 */
function inlinDataBilder(
  data: Record<string, FeltVerdi>,
  dataUrl: Map<string, string>,
): Record<string, FeltVerdi> {
  const bytt = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(bytt);
    if (v && typeof v === "object") {
      if (ER_BILDE(v as BildeRef)) {
        const b = v as BildeRef;
        const nokkel = bildeNokkel(bildeKilde(b));
        const url = dataUrl.has(nokkel) ? dataUrl.get(nokkel)! : MANGLENDE_BILDE_DATAURL;
        return { ...b, url };
      }
      const ut: Record<string, unknown> = {};
      for (const [k, x] of Object.entries(v)) ut[k] = bytt(x);
      return ut;
    }
    return v;
  };
  const ut: Record<string, FeltVerdi> = {};
  for (const [k, felt] of Object.entries(data)) ut[k] = bytt(felt) as FeltVerdi;
  return ut;
}

/**
 * Normalisert dokument — den type-diskriminerte inngangen til den delte arkiv-kjernen.
 * `Checklist` og `Task` deler `ReportTemplate` + `data`-struktur; adapterne (`byggSjekkliste…`
 * / `byggOppgave…`) henter fra hver sin modell og fyller dette, så kjernen slipper å vite
 * hvilken modell dokumentet kom fra. Målt gjenbruk: ~85 % av leseren er felles.
 */
interface NormalisertArkivDok {
  id: string;
  kategori: ArkivKategori;
  /** Menneskelig dokumenttype til topptekst («Sjekkliste» / «Oppgave»). */
  dokumenttype: string;
  /** Fallback-prefiks i filnavn når mal-prefix/nummer mangler («sjekkliste» / «oppgave»). */
  filnavnPrefix: string;
  /** Status/signatur-semantikk: sjekkliste = Utført/Godkjent · oppgave/HMS = Opprettet/Behandlet. */
  signaturStrategi: "sjekkliste" | "oppgave";
  // Mal + data (Task kan i teorien ha template=null/data=null → tom innholdsseksjon).
  objects: RapportObjekt[];
  projectId: string;
  templatePrefix: string | null;
  enableChangeLog: boolean;
  raaData: Record<string, FeltVerdi>;
  // Dokumentlokasjon
  drawingId: string | null;
  positionX: number | null;
  positionY: number | null;
  lokasjonOmfang: string | null;
  lokasjonFritekst: string | null;
  byggeplassNavn: string | null;
  // Områdenavn/-type når lokasjonOmfang="omrade" (steg 2b). Navnet er stedet i PDF-en;
  // typen dempet kontekst under. Slettet område (Omrade → SetNull) → begge null →
  // byggLokasjonsblokk skriver nøytral linje, ikke tom seksjon.
  omradeNavn: string | null;
  omradeType: string | null;
  // Metadata
  title: string;
  number: number | null;
  subject: string | null;
  status: string;
  createdAt: Date;
  bestillerNavn: string | null;
  utforerFaggruppeNavn: string | null;
  // Logg-referanse (checklistId ELLER taskId — logg-leserne er type-diskriminert)
  loggRef: { checklistId: string } | { taskId: string };
  /** PDF-1: feltnøkkel → «Oppgaver: …»-linje (kun sjekkliste). */
  oppgaveHenvisninger?: Record<string, string>;
  /** PDF-1: oppgavene bak henvisningene (tilgangsfiltrert). */
  oppgaveIder?: string[];
}

/** PDF-vedlegg i en feltverdi — dyp gange (repeater-rader nester felt), dedup på url. */
function samlePdfVedlegg(v: unknown, ut: Map<string, PdfVedleggRef>): void {
  if (Array.isArray(v)) {
    for (const e of v) samlePdfVedlegg(e, ut);
    return;
  }
  if (!v || typeof v !== "object") return;
  const o = v as Record<string, unknown>;
  if (typeof o.url === "string" && typeof o.filnavn === "string") {
    if (erPdfVedlegg({ url: o.url, filnavn: o.filnavn }) && !ut.has(o.url)) {
      ut.set(o.url, { url: o.url, filnavn: o.filnavn });
    }
    return;
  }
  for (const verdi of Object.values(o)) samlePdfVedlegg(verdi, ut);
}

/**
 * Status-celler + signaturer, per dokument-semantikk. Sjekkliste beholder eksakt dagens
 * «Utført av»/«Godkjent av». Oppgave/HMS er «Opprettet av»/«Behandlet av» — terminalen for en
 * task er `closed` («Lukket»), aldri «godkjent», så tekst-søket /godkjent/ ville aldri truffet.
 * Terminalen oppdages på `tilStatus` (robust mot kommentarer, som mangler status).
 */
function byggStatusOgSignatur(
  norm: NormalisertArkivDok,
  hendelser: HendelseRad[],
): { statusCeller: StatusCelle[]; signaturer: ArkivSignatur[] } {
  if (norm.signaturStrategi === "sjekkliste") {
    const godkjent = [...hendelser].reverse().find((h) => /godkjent/i.test(h.handling));
    const utfortNavn = norm.bestillerNavn ?? "—";
    const statusCeller: StatusCelle[] = [
      { etikett: "Status", verdi: statusTekst(norm.status), farge: statusSemantiskFarge(norm.status) },
      { etikett: "Utført av", verdi: utfortNavn, underVerdi: norm.utforerFaggruppeNavn ?? undefined },
      { etikett: "Opprettet", verdi: formaterDatoKort(norm.createdAt) },
    ];
    if (godkjent) statusCeller.push({ etikett: "Godkjent", verdi: formaterDatoKort(godkjent.tidspunkt) });
    const signaturer: ArkivSignatur[] = [
      { rolleEtikett: "Utført av", navn: utfortNavn, rolle: norm.utforerFaggruppeNavn ?? undefined, tidspunkt: norm.createdAt.toISOString() },
      { rolleEtikett: "Godkjent av", navn: godkjent?.aktor ?? "", tidspunkt: godkjent?.tidspunkt ?? null },
    ];
    return { statusCeller, signaturer };
  }

  // Oppgave/HMS: terminalen er «closed» (HMS «Lukket») eller «approved». Comments har ingen
  // tilStatus → filtreres naturlig bort.
  const terminal = [...hendelser].reverse().find((h) => h.tilStatus === "closed" || h.tilStatus === "approved");
  const opprettetAv = norm.bestillerNavn ?? "—";
  const statusCeller: StatusCelle[] = [
    { etikett: "Status", verdi: statusTekst(norm.status), farge: statusSemantiskFarge(norm.status) },
    { etikett: "Opprettet av", verdi: opprettetAv, underVerdi: norm.utforerFaggruppeNavn ?? undefined },
    { etikett: "Opprettet", verdi: formaterDatoKort(norm.createdAt) },
  ];
  if (terminal) statusCeller.push({ etikett: "Behandlet", verdi: formaterDatoKort(terminal.tidspunkt) });
  const signaturer: ArkivSignatur[] = [
    { rolleEtikett: "Opprettet av", navn: opprettetAv, rolle: norm.utforerFaggruppeNavn ?? undefined, tidspunkt: norm.createdAt.toISOString() },
    { rolleEtikett: "Behandlet av", navn: terminal?.aktor ?? "", tidspunkt: terminal?.tidspunkt ?? null },
  ];
  return { statusCeller, signaturer };
}

/**
 * DELT arkiv-kjerne — bygger ferdig arkiv-HTML fra et normalisert dokument. Generisk over
 * sjekkliste og oppgave/HMS; all modell-spesifikk henting skjer i adapterne. Rekkefølge og
 * mekanikk er identisk med den opprinnelige sjekkliste-leseren (persons → tegninger →
 * bilde-inlining → crop → byggInnhold → lokasjon → tegningssider → logg → status/signatur →
 * byggArkivDokument), så sjekkliste-utskriften er uendret.
 */
async function byggArkivHtmlKjerne(
  prisma: PrismaClient,
  norm: NormalisertArkivDok,
  opts: SammenstillingOpts,
): Promise<SammenstillingResultat> {
  const raaData = norm.raaData;

  // 0) Betinget synlighet (Kenneth-vedtak 2026-09-21): et felt som ALDRI ble vist (vilkåret
  // slo ikke til) utelates HELT — ikke som «Ikke utfylt». Delt `erObjektSynlig` (via
  // filtrerSynligeArkivObjekter) avgjør synligheten mot de LAGREDE svarene, samme kilde som
  // skjermen. Et synlig felt besvart «Ikke aktuelt» er en fagvurdering og blir stående.
  // Byte-likt for maler uten betingede felt (ingenting filtreres). Filtrert liste brukes
  // konsekvent nedover (tre/markører/kolonner) så en aldri-vist markør heller ikke tegnes.
  const { objekter: objects, noeUtelatt } = filtrerSynligeArkivObjekter(
    norm.objects,
    (feltId) => raaData[feltId]?.verdi,
  );

  // 1) persons-UUID → navn (aldri rå nøkkel til byggherre).
  const dataMedNavn = await resolverPersonnavn(prisma, raaData, objects);

  // 1b) D2: samle tegninger som markører peker på — dokumentnivå (checklist-
  // raden) + feltnivå (`drawing_position`-verdier). Slås opp samlet slik at
  // «tegning slettet etter markering» faller pent ut: `findMany` utelater den,
  // oppslaget blir tomt, og rendreren returnerer "" (ingen tom tegningsblokk).
  const tegningIder = new Set<string>();
  if (norm.drawingId) tegningIder.add(norm.drawingId);
  for (const obj of objects) {
    if (obj.type !== "drawing_position") continue;
    const v = dataMedNavn[obj.id]?.verdi as { drawingId?: string } | null | undefined;
    if (v?.drawingId) tegningIder.add(v.drawingId);
  }
  // D2b: rekursive repeater-markører (kan nestes) → deres tegninger må også med.
  // Treet bygges her (brukes også til innhold/logg-kolonner under). Negativ-testen
  // (markør på tegning A + doc-lokasjon på tegning B → BEGGE tegninger med) dekkes
  // av at både `sjekkliste.drawingId` og markørenes drawingId legges i settet.
  const treObjekter = byggObjektTre(objects) as unknown as TreObjekt[];
  const repeaterMarkorer = samleRepeaterMarkorer(treObjekter, dataMedNavn);
  for (const m of repeaterMarkorer) tegningIder.add(m.drawingId);
  const tegninger = tegningIder.size
    ? await prisma.drawing.findMany({
        where: { id: { in: [...tegningIder] } },
        select: { id: true, name: true, drawingNumber: true, fileUrl: true, imageWidth: true, imageHeight: true },
      })
    : [];
  const tegningPerId = new Map(tegninger.map((t) => [t.id, t]));
  const tegningNavn = (t: { drawingNumber: string | null; name: string }): string =>
    t.drawingNumber ? `${t.drawingNumber} ${t.name}` : t.name;

  // 2) Firma (eksportfirma) via prosjektets org — for topptekst + logo.
  const prosjekt = await prisma.project.findUnique({
    where: { id: norm.projectId },
    select: {
      name: true,
      projectNumber: true,
      externalProjectNumber: true,
      internalProjectNumber: true,
      visSiteDocNummer: true,
      utskriftsinnstillinger: true,
      primaryOrganization: { select: { name: true, organizationNumber: true, logoUrl: true } },
    },
  });
  const org = prosjekt?.primaryOrganization;
  // Kompakt prosjektreferanse (ekstern → intern → SD, samme fallback som headeren)
  // — brukes til samleutskrift-filnavn, så nummeret er konsistent med dokumentet.
  const prosjektRef = prosjektReferanseForUtskrift(
    prosjekt,
    (prosjekt?.utskriftsinnstillinger ?? null) as Utskriftsinnstillinger | null,
  );

  // 3) Samle bilde-url-er (vedlegg + firmalogo) → inline+komprimér.
  // Ny modell (A3): vedlegget er originalen + lag → laget brennes inn i PDF-kopien. Nøkkelen er
  // url + lag (`bildeNokkel`), så samme original uten og med lag blir to bilder.
  const bildeKilder: BildeKilde[] = [];
  for (const felt of Object.values(dataMedNavn)) {
    for (const v of bilderIFelt(felt)) bildeKilder.push(bildeKilde(v));
  }
  if (org?.logoUrl) bildeKilder.push({ url: org.logoUrl });
  // D2: tegningsbilder inlines i SAMME batch → data-URI (aldri signert URL).
  for (const t of tegninger) bildeKilder.push({ url: t.fileUrl });
  const { dataUrl, manglende } = await inlineBilder(opts.hentBildeBytes, bildeKilder);

  const dataInlinet = inlinDataBilder(dataMedNavn, dataUrl);

  // 3b) D2: oppslag drawingId → inlinet tegningsbilde + dimensjoner (arkiv-only,
  // valgfritt på PdfConfig → mobil uendret). Henting feilet → hoppes over
  // (filnavnet er alt ført i `manglende`); rendreren utelater da blokken.
  const tegningsOppslag: Record<string, TegningsOppslagOppf> = {};
  let malteDims = 0; // kostnadsteller: sharp-metadata kjøres KUN for tegninger uten lagrede dims
  for (const t of tegninger) {
    const url = dataUrl.get(t.fileUrl);
    if (!url) continue;
    let bredde = t.imageWidth;
    let hoyde = t.imageHeight;
    // Mangler Drawing.imageWidth/Height (ukonvertert PDF, eldre rad, ortofoto uten dim-fangst)
    // → byggTegningPosisjon faller til kvadratisk viewBox og strekker et rektangulært bilde.
    // Mål sideforholdet fra det ALLEREDE inlinede JPEG-et (ingen ny henting; header-lesing
    // måler nøyaktig det SVG-en rendrer). Varig fiks: backfill kolonnen i DB (egen migrering).
    if (bredde == null || hoyde == null) {
      const komma = url.indexOf(",");
      const dim = komma >= 0
        ? await malBildeDimensjoner(Buffer.from(url.slice(komma + 1), "base64"))
        : null;
      if (dim) { bredde = dim.bredde; hoyde = dim.hoyde; malteDims++; }
    }
    tegningsOppslag[t.id] = {
      dataUrl: url,
      imageWidth: bredde,
      imageHeight: hoyde,
      navn: tegningNavn(t),
    };
  }
  if (malteDims > 0) {
    console.log(`[arkiv] Målte sideforhold for ${malteDims} tegning(er) uten lagrede dims (fallback-strekk unngått)`);
  }

  // 3c) D2b (Kenneth-vedtak 2026-08-21): crop-utsnitt per repeater-markør (sharp,
  // rå bytes, moderat DPI — Gate 3) og INJISER det på markør-verdien i `dataInlinet`
  // (`utsnittDataUrl`), så repeater-cella rendrer utsnittet under koordinatteksten.
  // Innsamlingen kjøres på `dataInlinet` slik at referansene treffer det byggInnhold
  // faktisk rendrer. Bytes hentes én gang per tegning.
  const markorerInlinet = samleRepeaterMarkorer(treObjekter, dataInlinet);
  const bytesPerTegning = new Map<string, Buffer | null>();
  for (const m of markorerInlinet) {
    const t = tegningPerId.get(m.drawingId);
    if (!t || !tegningsOppslag[m.drawingId] || t.imageWidth == null || t.imageHeight == null) continue;
    if (!bytesPerTegning.has(m.drawingId)) {
      bytesPerTegning.set(m.drawingId, await opts.hentBildeBytes(t.fileUrl).catch(() => null));
    }
    const bytes = bytesPerTegning.get(m.drawingId);
    if (!bytes) continue;
    const crop = await byggUtsnittCrop(bytes, t.imageWidth, t.imageHeight, m.x, m.y);
    if (crop) m.markorObj.utsnittDataUrl = crop;
  }

  // 3d) Signaturliste (SJA/HMS-runder): data bor i egne tabeller, ikke i
  // felt-verdien. Bygg dokument-data én gang og map hvert signature_list-objekts
  // id → samme data (MalBygger sikrer én pr. dokument). Arkiv-PDF bærer full
  // logg — byggherren skal se at laget signerte ved hver runde.
  const signaturOppslag: Record<string, SignaturListeData> = {};
  const harSignaturListe = objects.some((o) => o.type === "signature_list");
  if (harSignaturListe) {
    const signaturData = await hentSignaturListeData(prisma, norm.loggRef);
    if (signaturData) {
      for (const o of objects) {
        if (o.type === "signature_list") signaturOppslag[o.id] = signaturData;
      }
    }
  }

  // 3e) Grenseresolver trinn 3 del A: injiser kravsnapshot ({kravTekst,status}) sidestilt med
  // verdien på hvert tallfelt med grense (rot + repeater-rader). Kjøres på `dataInlinet` slik at
  // referansene treffer det byggInnhold rendrer. Del B-frosne snapshot (satt ved lagring) står.
  injiserGrenseSnapshot(treObjekter, dataInlinet);

  // 4) Innhold (tre-bevisst, tomme strukturer synlig). `treObjekter` bygget over.
  // Repeater-cellene bærer nå injiserte detaljutsnitt.
  const innholdHtml = byggInnhold(treObjekter, dataInlinet, {
    bildeBaseUrl: "",
    visTommeStrukturer: true,
    tegningsOppslag,
    signaturOppslag,
    signaturMedLogg: true,
    signaturGenerertTidspunkt: new Date().toISOString(),
    // PDF-1: «Oppgaver: …» under felt/rad (alltid), filnavn med «Ta med vedlegg».
    oppgaveHenvisninger: norm.oppgaveHenvisninger,
    vedleggFilnavn: opts.medVedlegg ? { bakerstMerke: nb["eksport.vedleggBakerst"] } : undefined,
  });

  // PDF-1: PDF-vedlegg fra SYNLIGE felt (aldri-viste felt er filtrert bort over), feltrekkefølge.
  const pdfVedlegg = new Map<string, PdfVedleggRef>();
  if (opts.medVedlegg) {
    for (const o of objects) samlePdfVedlegg(dataMedNavn[o.id], pdfVedlegg);
  }

  // 4b) D2: dokument-lokasjon (tegningsmarkør) øverst side 1. Tekstlinje under:
  // byggeplass · tegningsnavn. Uten markør/bilde → "" (ingen lokasjonsseksjon).
  const docTegning = norm.drawingId ? tegningPerId.get(norm.drawingId) : undefined;
  const lokasjonHtml = byggLokasjonsblokk(
    {
      drawingId: norm.drawingId,
      positionX: norm.positionX,
      positionY: norm.positionY,
      byggeplassNavn: norm.byggeplassNavn,
      tegningNavn: docTegning ? tegningNavn(docTegning) : null,
      lokasjonOmfang: norm.lokasjonOmfang,
      lokasjonFritekst: norm.lokasjonFritekst,
      omradeNavn: norm.omradeNavn,
      omradeType: norm.omradeType,
    },
    tegningsOppslag,
  );

  // 4c) D2b: helside per tegning = full tegning + nummererte markører (nr =
  // radnummer i repeater-tabellen). Markør→punkt-tabellen er FJERNET (detaljutsnittet
  // ligger nå i repeater-cella). Grupper per tegning, bevar dokumentorden.
  const helsidePerTegning = new Map<string, TegningssideData>();
  for (const m of markorerInlinet) {
    const t = tegningPerId.get(m.drawingId);
    const oppslag = tegningsOppslag[m.drawingId];
    if (!t || !oppslag) continue; // tegning slettet / bilde-henting feilet → ingen side
    let side = helsidePerTegning.get(m.drawingId);
    if (!side) {
      side = {
        tegningNavn: oppslag.navn ?? tegningNavn(t),
        bildeDataUrl: oppslag.dataUrl,
        imageWidth: t.imageWidth,
        imageHeight: t.imageHeight,
        markorer: [],
      };
      helsidePerTegning.set(m.drawingId, side);
    }
    side.markorer.push({ nr: m.radnr, x: m.x, y: m.y });
  }
  // Helside-regel (Kenneth-vedtak 2026-08-22): KUN tegninger med ≥2 markører. Teller PER
  // tegning (markørene er alt gruppert per drawingId over). Dokument-lokasjonen (4b) teller
  // ikke — den ligger ikke i `markorerInlinet` (samleRepeaterMarkorer tar kun repeater-rader).
  const tegningssiderHtml = byggTegningssider(velgHelsider([...helsidePerTegning.values()]));

  // 5) Logg (lag 1 alltid, lag 2 på malens enableChangeLog). Kolonne-map lar
  // endringsloggen ekspandere repeater-endringer til «Rad N — kolonne»-rader.
  const endringsloggAktivert = norm.enableChangeLog;
  const kolonnerPerFelt = byggKolonnerPerFelt(treObjekter, standardFeltNavn);
  const hendelser = await lesHendelseslogg(prisma, norm.loggRef);
  const endringer = await lesEndringslogg(prisma, norm.loggRef, endringsloggAktivert);
  const logg = byggArkivLogg({ hendelser, endringer, endringsloggAktivert, kolonnerPerFelt });

  // 6) Statusceller + signaturer — per dokument-semantikk (sjekkliste = Utført/Godkjent,
  // oppgave/HMS = Opprettet/Behandlet).
  const { statusCeller, signaturer } = byggStatusOgSignatur(norm, hendelser);

  const input: ArkivDokumentInput = {
    firma: {
      navn: org?.name ?? prosjekt?.name ?? "",
      orgnr: org?.organizationNumber,
      logoDataUrl: org?.logoUrl ? dataUrl.get(org.logoUrl) : null,
    },
    meta: {
      kategori: norm.kategori,
      dokumenttype: norm.dokumenttype,
      dokumentnavn: norm.title,
      dokumentnummer: formaterNummer(norm.number, norm.templatePrefix) ?? "",
      dokumentId: norm.id,
      status: norm.status,
    },
    prosjektblokk: {
      prosjekt: prosjekt ? [prosjekt.projectNumber, prosjekt.name].filter(Boolean).join(" · ") : null,
      byggeplass: norm.byggeplassNavn ?? undefined,
      // TODO(4b-2): byggherre-felt/faggruppe er uavklart i datamodellen — utelates
      // (prosjektblokken komprimeres). Egen avklaring; ikke blokkerende.
      byggherre: null,
    },
    statusCeller,
    innholdHtml,
    // FASTE FELT (designlås 1): emne som første datafelt.
    emne: norm.subject,
    // Betinget synlighet: notis KUN når noe faktisk ble utelatt, så leseren vet at listen
    // er filtrert (ikke at noe ble fjernet i ettertid). Eksport-PDF er i18n-fri → api sender
    // ferdig norsk streng (samme mønster som generertTekst).
    utelatelseNotis: noeUtelatt ? nb["eksport.utelatelseNotis"] : undefined,
    lokasjonHtml,
    tegningssiderHtml,
    logg,
    signaturer,
    generertTekst: opts.generertTekst,
    eksport: opts.eksport,
    manglendeVedlegg: manglende,
  };

  const ramme: RammeData = {
    firmaNavn: input.firma.navn,
    orgnr: input.firma.orgnr ?? undefined,
    dokumenttype: input.meta.dokumenttype,
    dokumentnavn: input.meta.dokumentnavn,
    dokumentnummer: input.meta.dokumentnummer,
    dokumentId: input.meta.dokumentId,
    prosjekt: input.prosjektblokk.prosjekt ?? null,
    logoDataUrl: input.firma.logoDataUrl ?? null,
  };

  return {
    html: byggArkivDokument(input),
    side: byggArkivSide(input),
    tittel: norm.title,
    filnavn: byggFilnavn(norm.templatePrefix, norm.number, norm.id, norm.filnavnPrefix),
    prosjektRef,
    manglendeVedlegg: manglende,
    ramme,
    oppgaveIder: norm.oppgaveIder ?? [],
    pdfVedlegg: [...pdfVedlegg.values()],
  };
}

/**
 * Sjekkliste-adapter: henter `Checklist` og normaliserer, så den delte kjernen bygger PDF-en.
 * Uendret utskrift — normaliseringen speiler nøyaktig de gamle sjekkliste-verdiene.
 */
export async function byggSjekklisteArkivHtml(
  prisma: PrismaClient,
  sjekklisteId: string,
  opts: SammenstillingOpts,
): Promise<SammenstillingResultat> {
  const sjekkliste = await prisma.checklist.findUniqueOrThrow({
    where: { id: sjekklisteId },
    include: {
      template: { include: { objects: { orderBy: { sortOrder: "asc" } } } },
      bestillerFaggruppe: { select: { name: true } },
      utforerFaggruppe: { select: { name: true } },
      bestiller: { select: { name: true } },
      byggeplass: { select: { name: true } },
      omrade: { select: { navn: true, type: true } },
    },
  });

  const norm: NormalisertArkivDok = {
    id: sjekkliste.id,
    kategori: "sjekkliste",
    dokumenttype: "Sjekkliste",
    filnavnPrefix: "sjekkliste",
    signaturStrategi: "sjekkliste",
    objects: sjekkliste.template.objects as unknown as RapportObjekt[],
    projectId: sjekkliste.template.projectId,
    templatePrefix: sjekkliste.template.prefix,
    enableChangeLog: sjekkliste.template.enableChangeLog,
    raaData: (sjekkliste.data ?? {}) as unknown as Record<string, FeltVerdi>,
    drawingId: sjekkliste.drawingId,
    positionX: sjekkliste.positionX,
    positionY: sjekkliste.positionY,
    lokasjonOmfang: sjekkliste.lokasjonOmfang,
    lokasjonFritekst: sjekkliste.lokasjonFritekst,
    byggeplassNavn: sjekkliste.byggeplass?.name ?? null,
    omradeNavn: sjekkliste.omrade?.navn ?? null,
    omradeType: sjekkliste.omrade?.type ?? null,
    title: sjekkliste.title,
    number: sjekkliste.number,
    subject: sjekkliste.subject,
    status: sjekkliste.status,
    createdAt: sjekkliste.createdAt,
    bestillerNavn: sjekkliste.bestiller?.name ?? null,
    utforerFaggruppeNavn: sjekkliste.utforerFaggruppe?.name ?? null,
    loggRef: { checklistId: sjekkliste.id },
  };

  // PDF-1: oppgaver opprettet fra sjekklista (samme prosjekt + tilgang) → henvisningslinjer.
  const oppgaver = await hentSjekklisteOppgaver(prisma, sjekkliste.id, norm.projectId, opts.oppgaveTilgang);
  norm.oppgaveHenvisninger = oppgaver.henvisninger;
  norm.oppgaveIder = oppgaver.ider;

  return byggArkivHtmlKjerne(prisma, norm, opts);
}

/**
 * Oppgave/HMS-adapter: henter `Task` og normaliserer. Dekker vanlig oppgave OG HMS avvik/RUH
 * (Task med `template.domain="hms"`, `subdomain="avvik"|"ruh"`) — avvik/RUH trenger ingenting
 * utover task-leseren (kun standard felttyper, ingen HMS-egne kolonner). Task-avvik fra
 * sjekkliste: `data`/`template` er nullable (→ tom innholdsseksjon), byggeplass er oppgavens egen
 * (ORDRE 28) med tegningens som reserve for eldre rader, og terminalen er «Lukket», ikke «Godkjent».
 */
export async function byggOppgaveArkivHtml(
  prisma: PrismaClient,
  oppgaveId: string,
  opts: SammenstillingOpts,
): Promise<SammenstillingResultat> {
  const oppgave = await prisma.task.findUniqueOrThrow({
    where: { id: oppgaveId },
    include: {
      template: { include: { objects: { orderBy: { sortOrder: "asc" } } } },
      bestillerFaggruppe: { select: { name: true, projectId: true } },
      utforerFaggruppe: { select: { name: true } },
      bestiller: { select: { name: true } },
      drawing: { select: { byggeplass: { select: { name: true } } } },
      byggeplass: { select: { name: true } },
      omrade: { select: { navn: true, type: true } },
    },
  });

  // Task.templateId er nullable, men prosjekt-konteksten må finnes for firma/logo-oppslaget.
  // Kilde: malens prosjekt (normalt) → ellers bestiller-faggruppens prosjekt (samme rekkefølge
  // som hentProjectId i oppgave-ruten).
  const projectId = oppgave.template?.projectId ?? oppgave.bestillerFaggruppe?.projectId ?? null;
  if (!projectId) {
    throw new Error(`Oppgave ${oppgaveId} mangler prosjekt-kontekst (verken mal eller bestiller-faggruppe) — kan ikke bygge arkiv-PDF.`);
  }

  const norm: NormalisertArkivDok = {
    id: oppgave.id,
    kategori: "oppgave",
    // Kontraktssak-runde 1 (D.13): topplinjas type-label blir «Kontraktssak» i stedet for
    // «Oppgave» for kontraktssak-maler, så arkivkopien bærer klassen (flateparitet med skjerm).
    // Arkiv-PDF-pakken er bevisst ikke i18n (grensesnapshot.ts:22) — labelen er hardkodet norsk
    // som «Oppgave»/«Sjekkliste».
    dokumenttype: oppgave.template?.subdomain === "kontrakt" ? "Kontraktssak" : "Oppgave",
    filnavnPrefix: "oppgave",
    signaturStrategi: "oppgave",
    objects: (oppgave.template?.objects ?? []) as unknown as RapportObjekt[],
    projectId,
    templatePrefix: oppgave.template?.prefix ?? null,
    enableChangeLog: oppgave.template?.enableChangeLog ?? false,
    raaData: (oppgave.data ?? {}) as unknown as Record<string, FeltVerdi>,
    drawingId: oppgave.drawingId,
    positionX: oppgave.positionX,
    positionY: oppgave.positionY,
    lokasjonOmfang: oppgave.lokasjonOmfang,
    lokasjonFritekst: oppgave.lokasjonFritekst,
    // ORDRE 28: oppgavens egen byggeplass først, tegningens som reserve (eldre rader).
    byggeplassNavn: oppgave.byggeplass?.name ?? oppgave.drawing?.byggeplass?.name ?? null,
    omradeNavn: oppgave.omrade?.navn ?? null,
    omradeType: oppgave.omrade?.type ?? null,
    title: oppgave.title,
    number: oppgave.number,
    subject: oppgave.subject,
    status: oppgave.status,
    createdAt: oppgave.createdAt,
    bestillerNavn: oppgave.bestiller?.name ?? null,
    utforerFaggruppeNavn: oppgave.utforerFaggruppe?.name ?? null,
    loggRef: { taskId: oppgave.id },
  };

  return byggArkivHtmlKjerne(prisma, norm, opts);
}

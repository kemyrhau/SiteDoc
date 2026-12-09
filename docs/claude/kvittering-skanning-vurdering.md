---
name: kvittering-skanning-vurdering
description: Vurdering av skannefunksjon for kvitteringer (utlegg og tillegg) — dagens vei målt fra koden, hva en skanner gir, teknikk for Expo SDK 54 og web, alternativ uten ny native modul, anbefaling. 2026-12-05.
sist_verifisert_mot_kode: 2026-12-05 (develop @ `12740166` + `fix/web-komprimer-bilder` @ `3fff200c`; lest, ikke kjørt)
eier: fabel — orkestrator bestiller
status: 🟡 2026-12-05 — vurdering, ingen kode. Venter på Kenneths ja/nei (§ 5)
---

# Skannefunksjon for kvitteringer — vurdering

> **Kenneth 2026-12-05, ordrett:** *«1 ja, kviteringer bør vurderes om vi trenger en scan funksjon»*. Det er svaret på
> «Skal kvitteringer slippe å bli beskåret til 5:4?». o13 bygger nå at kvitteringer ikke beskjæres
> (`fix/web-komprimer-bilder`).

## 1. Kvitteringer i dag, målt

**Tas og lastes opp**

| Flate | Hvor | Hva skjer med bildet |
|---|---|---|
| Telefon, utlegg | `UtleggSeksjon.tsx`: ny rad tar bildet før lagring (`pendingFoto`, `:547-596`, ett bilde); lagret rad kan få flere (`UtleggVedleggSeksjon`, `:367-438`). Navn `kvittering-<uuid>.jpg` (`:406-416`) | Kamera `taBilde()` eller galleri `velgBilde()`, bare bilder (`bilde.ts:236-240, 287-295`), så `komprimer()` (`:142-190`): **midtbeskåret til 5:4 liggende** (`:110-140`), bredde 1920 px (også oppskalering, `:148`), JPEG 0,8 og ned til ≤ 400 KB |
| Telefon, tillegg | `TilleggSeksjon.tsx:434-496` | Det samme |
| Web, utlegg og tillegg | `UtleggRadDialog` og `TilleggRadDialog` i `apps/web/src/app/dashbord/timer/[id]/page.tsx` (`:8265-8271`, `:7547-7553`), `accept="image/*"`, én fil pr. valg, bare på lagret rad | Sendes rått til `/api/upload?privat=1` (`:8096-8097`, `:7314-7317`). `fix/web-komprimer-bilder` (`3fff200c`, ikke merget) komprimerer med felles konstanter |

- Serveren lagrer fila uendret i `uploads/privat/`, uten bildebehandling (`upload.ts:92-171`). `.pdf` er tillatt (`uploadsFiltype.ts:39`).
- Hver fil blir én rad i `sheet_utlegg_vedlegg` / `sheet_tillegg_vedlegg` (`packages/db-timer/prisma/schema.prisma:478-492, 561-575`: `fileUrl`, `fileName`, `mimeType`, `fileSize`, GPS).
- Uten nett: fila kopieres til `sitedoc-bilder/`, metadata ligger i `sheet_utlegg_vedlegg_local`, og den felles køen laster opp privat (`OpplastingsKoProvider.tsx:536-545`).
- Regel: `kreverKvittering` gjelder ordningen «utlegg» (`utleggOrdning.ts:85-96`). Telefonen stopper en ny utleggsrad uten bilde (`UtleggSeksjon.tsx:621-623`). Web viser «mangler kvittering» uten å stoppe. Serveren sjekker ikke.

**Størrelse og lesbarhet**

- Fra telefonen ca. 300–400 KB, 1920×1536 (målt for foto generelt i [annotering-ett-bilde-plan.md](annotering-ett-bilde-plan.md) § 2). Fra web i dag: originalfila, ofte flere MB.
- **Største lesbarhetsfeil:** en stående kvittering beskjæres til 5:4 liggende, så topp og bunn (butikk, dato, sum) kan bli kuttet. Det er det o13 retter.
- Et bilde mindre enn 1920 px skaleres opp på telefonen. Det gir større fil uten mer informasjon.

**Hvem leser kvitteringen**

| Leser | Hvor | Slik |
|---|---|---|
| Arbeideren, web | Timer-detalj (`page.tsx:7699-7715`, tillegg `:4680-4696`) | 56 px miniatyr som lenke til ny fane. `SignertBilde` brukes også for PDF, så en PDF viser ingenting |
| Attestanten, web | `Kvitteringer.tsx:18-40` (i `AttesteringTabell.tsx:559`, `RegistreringPanel.tsx:650`) | 24 px miniatyr, PDF som binders-ikon, åpnes i ny fane. Bare utlegg; serveren sender bare rader brukeren kan attestere (`dagsseddel.ts:544-584`) |
| Arbeideren, telefon | `UtleggSeksjon.tsx:254-279, 309-360`; Bekreft dag viser ordet «Kvittering» (`BekreftDagLonnUtlegg.tsx:141`) | Antall i lista, 80 px i redigering |
| Lønn, Excel, CSV, timer-PDF, arkiv-PDF | `rapport.ts:499-501, 785-805`; `timer-rapport.ts` | Ingen kvitteringer |
| Dataeksport (zip) | `eksport/filer.ts:184-221` → `filer/kvitteringer/` | Originalfila. Utlegg uten prosjekt kommer ikke med (filter på `projectId`, `:186`) — hull, utenfor denne vurderingen |

Den som faktisk må lese teksten, er attestanten (i ny fane) og den som får zip-en (regnskap). Ingen leser kvitteringen
i en PDF.

## 2. Hva en skannefunksjon gir

| Del | Hva det gir | Gevinst |
|---|---|---|
| Kantdeteksjon | Bare kvitteringen, ikke bordet rundt | Mindre fil og ingen beskjæringsfeil. Teksten fyller bildet |
| Perspektivretting | Rett, flat kvittering selv om bildet tas skrått | Lesbarhet: linjene står vannrett, tall leses i ett blikk |
| Kontrast eller gråtone | Hvitt papir og svart tekst; falmet termopapir trer fram | Lesbarhet. Lagring: se målingen under |
| Flere sider | Lang kvittering eller flere kvitteringer i én økt | En lang kvittering kan tas i to deler. I dag kan en lagret rad få flere bilder, men en ny rad på telefonen bare ett |

**Måling, lagring.** Det finnes ingen kvitteringer i `sitedoc_lokaltest` (`timer.sheet_utlegg_vedlegg`: 0 rader), og
testinnhold lages ikke. Målt i stedet på 26 lokale foto fra telefonen (1920 px, 200–600 KB) i
`SiteDoc/apps/api/uploads` med Pillow, `optimize=True`:

| Variant | Snitt | Median |
|---|---|---|
| Farge, q80 (som i dag) | 356 KB | 372 KB |
| Gråtone, q80 | 344 KB | 361 KB |
| Gråtone, q60, 1600 px | 193 KB | 201 KB |
| Gråtone, q60, 1200 px | 127 KB | 130 KB |
| Gråtone + autokontrast, q60, 1200 px | 146 KB | 140 KB |
| Svart-hvitt (1-bit PNG), 1200 px | 44 KB | 49 KB |

- **Gråtone alene sparer ca. 3 %.** JPEG lagrer fargen i lav oppløsning allerede, så gevinsten kommer av oppløsning og
  kvalitet, ikke av fargen.
- På en ekte kvittering er gevinsten trolig større enn tabellen viser: etter kantdeteksjon er det meste hvitt papir, og
  flatt hvitt komprimeres godt. **Ikke målt.** Krever 3–5 ekte kvitteringsfoto fra Kenneth.
- Svart-hvitt gir minst fil, men kan miste svak tekst på falmet termopapir. Gråtone med kontrast er tryggere for bevis.
- PDF i stedet for JPEG gir ingen lagringsgevinst for ett bilde (PDF-en bærer samme JPEG). Det gir bare flere sider i én fil.

## 3. Teknikk

**Telefonen (Expo SDK 54, RN 0.81, ny arkitektur, CNG uten `ios/`/`android/`, `runtimeVersion: "1"` i `app.config.js:80`)**

| Valg | Hva det er | Uten nett | Bygg |
|---|---|---|---|
| `react-native-document-scanner-plugin` (2.0.x, Expo config plugin) | Pakker iOS VisionKit (`VNDocumentCameraViewController`) og Android ML Kit Document Scanner. Systemets egen skanner-UI: kantdeteksjon, perspektiv, filtre, flere sider | iOS: ja, alt på enheten. Android: modellene lastes ned via Google Play-tjenester ved første bruk, så **første bruk krever nett**; deretter på enheten. Krever Play-tjenester og ≥ 1,7 GB RAM | **Ny native modul → nytt EAS-bygg** (iOS og Android) og ny `runtimeVersion`. Virker ikke i Expo Go, så simulator-testen mot lokaltest krever et dev-bygg |
| Kommersielle SDK-er (Scanbot o.l.) | Samme funksjon, lisens | Ja | Samme bygg, og lisenskostnad |
| `expo-image-manipulator` (installert, `~14.0.8`) | Skalering, beskjæring, rotasjon, JPEG-kvalitet. Ikke gråtone, kontrast eller kantdeteksjon | Ja | Ingen (OTA) |

Kompatibilitet med Expo SDK 54 er ikke bekreftet i kilder; prebuild må prøves i et dev-bygg før valget låses.

**Web.** Arbeideren på PC har som regel en fil, ikke et kamera. Skanning i nettleseren krever OpenCV.js (f.eks.
jscanify, ikke prøvd) og er tung å laste. Det er ikke verdt det for web. Det som gir mest på web, er å ta imot PDF
(`accept="image/*"` i dag): da kan en kvittering skannet med telefonens egen skanner (iPhone Notater/Filer, Google Drive)
legges ved. Serveren tar alt imot `.pdf`, og attesteringen viser PDF som binders-ikon. Timer-detaljen må få et ikon i
stedet for `SignertBilde` for PDF.

**Kenneths EAS-ramme:** B113 ja (Kenneth 2026-12-02): høyst tre app-bygg, to på test og ett på prod, prod når timer er
ferdig ([mobil-timeforing-plan.md](mobil-timeforing-plan.md) § 6.1). Skanneren bør gå i et bygg som alt er planlagt
(G5, posisjon i bakgrunnen), ikke i et eget.

## 4. Alternativ uten ny native modul

**Kvitteringsprofil i `komprimer()`** (OTA på telefonen, web-deploy), bygd oppå o13:

- Ingen beskjæring (o13) og ingen oppskalering.
- Lengste side 1600 px. Gråtone og autokontrast. JPEG q ca. 0,6–0,7.
- Målt på foto: ca. 150–200 KB mot 356 KB i dag (§ 2). På ekte kvitteringer trolig mindre; terskelen settes etter måling.
- **Hindring:** `expo-image-manipulator` har ikke gråtone. På telefonen må gråtonen gjøres i en WebView-canvas (samme
  teknikk som tegnemotoren i `packages/shared/src/annotering/`), eller droppes. Uten gråtone gir profilen fortsatt det
  meste av gevinsten (oppløsning og kvalitet); jf. 3 % fra gråtone alene.
- Gir ikke kantdeteksjon eller perspektivretting. Arbeideren må selv holde telefonen rett over kvitteringen.

**PDF-vedlegg:** web tar imot `application/pdf`. Telefonen kan bruke `expo-document-picker`, som alt er installert
(`FeltDokumentasjon.tsx:7, 216`). Da kan arbeideren skanne med telefonens innebygde skanner og legge ved PDF-en.
Det krever ikke noe nytt app-bygg, men det er et ekstra steg utenfor appen.

## 5. Anbefaling og spørsmål til Kenneth

**Anbefaling, i rekkefølge:**

1. **Nå, uten EAS:** kvitteringsprofil i `komprimer()` etter o13 (ingen beskjæring, ingen oppskalering, 1600 px, lavere
   kvalitet; gråtone på web). Terskler settes etter måling på 3–5 ekte kvitteringer. Gir ca. halv fil og hele
   kvitteringen i bildet.
2. **I neste planlagte app-bygg (G5):** dokumentskanneren (`react-native-document-scanner-plugin`, VisionKit/ML Kit) som
   egen knapp «Skann kvittering» ved siden av kamera og galleri. Gir kantdeteksjon, perspektiv og flere sider. Ikke et
   eget EAS-bygg.
3. **Ikke** skanning i nettleseren. Web får heller PDF-vedlegg, med ikon i timer-detaljen.

**Vedtak, Kenneth 2026-12-05: «ja»** til spørsmål 1 under. 🔴 Ikke bygget: bestilt hos o13 2026-12-05 på `fix/web-komprimer-bilder`. Spørsmål 2 og 3 er ikke besvart.

**SPØRSMÅL 1:** Skal kvitteringer få egen komprimering nå (hele kvitteringen, 1600 px, lavere kvalitet, gråtone på web)?
- **Ja:** ca. halvparten av lagringen pr. kvittering; ingen kvittering kuttes; ingen nytt app-bygg. Arbeideren må
  fortsatt fotografere rett ovenfra.
- **Nei:** o13 alene: hele kvitteringen, men samme størrelse som et vanlig foto (300–400 KB).

**Vedtak, Kenneth 2026-12-05: «ja»** til spørsmål 2 under. 🔴 Ikke bygget: legges inn i neste planlagte app-bygg (G5). Krever native modul og EAS-bygg, så den kan ikke prøves i Expo Go. Spørsmål 3 (PDF) er ikke besvart.

**SPØRSMÅL 2:** Skal telefonen få «Skann kvittering» (systemets dokumentskanner) i neste planlagte app-bygg?
- **Ja:** rett og beskåret kvittering automatisk, flere sider; på Android krever første bruk nett. Bruker plass i et
  bygg som alt er planlagt; legger til en native avhengighet.
- **Nei:** bare kamera og galleri, med profilen fra spørsmål 1.

**Vedtak, Kenneth 2026-12-05: «Ja»** til spørsmål 3 under. 🔴 Ikke bygget: bestilt hos o13 2026-12-05.

**SPØRSMÅL 3:** Skal kvitteringer kunne legges ved som PDF (web, og telefonen via filvelgeren)?
- **Ja:** en skannet PDF fra telefonens egen skanner kan brukes; timer-detaljen får PDF-ikon.
- **Nei:** bare bilder, som i dag.

**Sidefunn, utenfor ordren:**
- Zip-eksporten tar ikke med kvitteringer på utlegg uten prosjekt (`eksport/filer.ts:186`).
- På `fix/web-komprimer-bilder` beholder `tilfoyUtleggVedlegg` filens opprinnelige `fileName`/`mimeType` når en PNG blir
  JPEG (`page.tsx:8116-8120` på branchen).
- Serveren krever ikke kvittering på utlegg; bare telefonen stopper en ny rad uten.

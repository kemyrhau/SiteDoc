---
name: annotering-ett-bilde-plan
description: Plan for alternativ 2 — et annotert bilde lagres som originalen pluss annoteringslaget, uten utflatet JPEG; pilene tegnes oppå originalen der bildet vises. Målt fra koden 2026-12-05.
sist_verifisert_mot_kode: 2026-12-05 (develop @ `12740166`; lest, ikke kjørt; størrelser målt i `sitedoc_lokaltest` med SELECT og på disk)
eier: fabel — orkestrator bestiller
status: 🟡 2026-12-05 — plan, ingen kode. Venter på Kenneths ja/nei (§ 6)
---

# Ett bilde pr. annotering — plan for alternativ 2

> **Kenneth 2026-12-05, ordrett:** *«Nei, men der er ikke ønskelig å lagre to bilder for hver gang»* · *«Jeg ønsker at vi
> tenker lite lagring mye informasjon, med dette mener jeg at vi må vurdere hvor mye vi lagrer. Hver gang jeg er på
> befaring tar jeg 20-40 bilder som legges på rapporter»* · *«lag plan for 2»*.

**Alternativ 2:** et annotert bilde lagres som originalen pluss annoteringslaget (Fabric-data, noen få kB). Den utflatede
JPEG-en lagres ikke. Pilene tegnes oppå originalen der bildet vises. Det endrer vedtaket 2026-09-29 (tre artefakter,
`packages/shared/src/annotering/lag.ts:1-9`, [FUNKSJONSENDRINGER.md](FUNKSJONSENDRINGER.md) `1b7fc87b`) til to artefakter.
Alternativ 1 (`fix/annotering-rydd-kopi`, w1) rydder gamle pil-kopier og er ikke målt her.

## 0. Dagens modell, målt

- Vedlegget i `Checklist.data`/`Task.data` (JSON, også i repeater-rader) har `url` (utflatet JPEG), `originalUrl` (foto,
  settes én gang) og `annotering` = `{ fabricVersion, bredde, hoyde, objekter }` (`lag.ts:40-50`, `vedlegg.ts:11-15`).
- «Ferdig» i tegnemotoren (`annoterings-html.ts:1362-1383`) tegner hele lerretet på nytt i originaloppløsning
  (`multiplier = originalBredde / canvas.width`) og prøver JPEG-kvalitet 0,8 → 0,5 til fila er under 400 KB. Under 0,5
  beholdes resultatet uansett. Den nye JPEG-en lastes opp som egen fil (web `FeltDokumentasjon.tsx:63-96`, mobil
  `FeltDokumentasjon.tsx:575-601` → køen `OpplastingsKoProvider.tsx:532-544`), og `byggAnnoteringsPatch` setter `url` til den
  (`vedlegg.ts:40-48`).
- Laget består av grupper (pil = linjer + trekant; sirkel og firkant med hvit kant), frihånd (`Path`) og tekst (`Textbox`,
  eldre `i-text`/`text`) (`annoterings-html.ts:629-681, 783`). Fabric lastes fra CDN inne i tegnemotoren og er ingen
  npm-avhengighet.
- Ingenting sletter filer på develop. Web-sletting fjerner bare Image-raden på eksakt `fileUrl` (`bilde.ts:262-290`), og
  mobil `fjernVedlegg` rører ikke serveren (`useSjekklisteSkjema.ts:673-689`). Filsletting finnes på `fix/slett-bilde-tabellrad`
  (`0ba4be3c`), som ikke er merget.

## 1. Hvert sted et annotert bilde vises eller brukes

**Felles grep:** én ren funksjon i `packages/shared/src/annotering/`, `lagTilSvg(lag): string`, gjør laget om til en SVG
med `viewBox="0 0 bredde hoyde"`. Den lager bare de fem formene med rødt og hvitt og escaper teksten, så det lagres og
kjøres aldri SVG som kommer fra klienten (jf. det åpne sporet om `.svg` via `/uploads/`). Den leser laget som data og trenger
ikke Fabric. Visningsregelen bor ved siden av `annoteringsKilde` i `vedlegg.ts`:

- `annotering` finnes og `url` = `originalUrl` (ny modell) → vis originalen med SVG-en oppå.
- Ellers → vis `url` som i dag. Det gjelder også gamle annoteringer der `url` er en utflatet JPEG, så pilene aldri tegnes
  to ganger.

| # | Sted (kode) | I dag | Slik tegnes pilene | Kostnad |
|---|---|---|---|---|
| 1 | **Miniatyr i felt og rad, web:** filmrull `FeltDokumentasjon.tsx:225-229`, utskriftsvisning `:350-373`; lesevisning `RapportObjektVisning.tsx:154, 351` (brukt av skriv-ut og papirkurv) | `SignertBilde url={v.url}`, 72 px og 5:4 `object-cover`. Bare filmrullen kjenner laget (blyantmerke, `:245`) | Ny komponent `AnnotertBilde`: originalen + `<img src="data:image/svg+xml…">` oppå, `preserveAspectRatio="xMidYMid slice"` | Liten. Fire kallsteder, ett mønster. `RapportObjektVisning`s type må få `originalUrl`/`annotering` |
| 2 | **Miniatyr, mobil:** `FeltDokumentasjon.tsx:404-457` via `miniatyrKilde.ts:27-36`; kameraøktas stripe `KameraModal.tsx:383` | `miniatyrKilde` velger bevisst `url` og aldri originalen. Kameraet viser den lokale annoterte fila | `SvgXml` fra `react-native-svg` (^15.12.1, alt installert) oppå `AutentisertBilde`. Regelen i `miniatyrKilde` snus for den nye modellen | Middels. To steder; snu en uttrykt regel med test |
| 3 | **Bildevisning, web:** lightbox `FeltDokumentasjon.tsx:280-347` (`object-contain`, `:310`) | `lbBilde.url` | `AnnotertBilde` med `meet` | Liten |
| 3b | **Bildevisning, telefon** | Finnes ikke for feltvedlegg. Et trykk markerer vedlegget; den store visningen er tegneflaten (WebView), som alt legger laget på originalen | — | Ingen |
| 4 | **Bildesiden (Bilder-modulen, bare web):** rutenett `bilder/page.tsx:464, 881`, utvalgsliste `:1183`, lightbox `BildeLightbox.tsx:91`, utskrift `page.tsx:1066` (HTML-streng i `window.open`), kartpopup `BildeKart.tsx:91` | Leser `Image.fileUrl` (`bilde.ts:31-139`), ikke vedlegget. Mobil-annotering upserter raden til den utflatede JPEG-en (`OpplastingsKoProvider.tsx:667-679`). Web lager aldri Image-rader | Raden beholder originalen. `hentForProsjekt` henter laget fra vedlegget via `Image.vedleggId` og sender det med. React-stedene bruker `AnnotertBilde`; de to HTML-strengene limer inn `lagTilSvg` | Middels. Serveroppslag pr. bilde i `data`-JSON. **Gevinst:** et mobilfoto annotert på web får pilene i Bilder-modulen; det har det ikke i dag |
| 5 | **PDF:** arkiv-PDF på server, eneste PDF-vei for vedlegg (`arkiv.ts:109`, `render.ts`). `bilde-inliner.ts:16-34` leser fila fra disk og gjør den om med `sharp` (maks 1600 px, JPEG q88, hvit bakgrunn) til data-URI. Malene i `packages/pdf` (`felt.ts:181, 242-244`, `arkivmal/repeater.ts:192, 292`, `radkort.ts:92`) har bare `<img src>`. Renderer: Chromium uten nett (`docker/pdf-render/server.mjs`) | Bildet hentes på `url` | I inline-steget: `sharp(original).composite([{ input: Buffer.from(lagTilSvg(lag)) }])` før JPEG. Malene og Chromium endres ikke. Dedupliseringen (på url) må nøkle på url + lag | Liten. `sharp`/librsvg er alt i bruk på serveren (`arkiv/svg-sharp.ts`). PDF-tid: se § 4 |
| 6 | **Mottaker** | Ingen egen delingsrute eller offentlig lenke. Mottakeren i dokumentflyten ser de samme sidene (rad 1 og 3). E-posten (`epost.ts:98-160`) har bare en lenke | Dekket av rad 1, 3 og 5 | Ingen ekstra |
| 6b | **Eksport (zip):** `eksport/filer.ts:52-102` kopierer `Image.fileUrl` fra disk; én PDF pr. dokument via `rendrArkivPdf` (`eksport/arkiv.ts:178-182`) | Zip-en får den utflatede JPEG-en for mobil-annoterte bilder, aldri originalen; web-bilder er ikke med | PDF-en har pilene (rad 5). Bildefila i zip-en brennes med samme `sharp`-composite i eksporten. Eksporten er en kopi til kunden, ikke lagring | Liten. Gjenbruker funksjonen fra rad 5 |
| 7 | **Telefonen uten nett** | Den annoterte JPEG-en skrives til `cacheDirectory` og kopieres til `sitedoc-bilder/` til den er lastet opp (`BildeAnnotering.tsx:227-241`, `FeltDokumentasjon.tsx:581`). Ingen offline-buffer av serverbilder for vedlegg (`offlineKlargjoring.ts:296-319` laster bare tegninger) | Originalen ligger alt lokalt, og laget reiser i feltdataene (`annoteringLagring.ts:41-82`). `SvgXml` tegner uten nett | Mindre enn i dag: én fil mindre i køen og på telefonen. **Må redesignes:** `flatUtOriginaler` (`repeaterRad.ts:112-121`, kalt fra `OpplastingsKoProvider.tsx:361-393`) fjerner originalen og laget når originalen aldri kommer opp, og lener seg på JPEG-en. Uten JPEG er originalen eneste fil og må behandles som et vanlig foto i køen (`beholdLokalSti`, `koDedup.ts:39-63`) |
| 8 | **Dokumentsøk, OCR, AI og annet som leser `url`** | Ingen leser vedleggsbilder: `aiSok.ts`, `ftdSok.ts` og `blokk-prosessering.ts` gjelder mappedokumenter. `endringsdiff.ts:149-153` og `logg.ts:15-35` teller bare bildeobjekter. `lagring.ts:51-79` summerer `Image.fileSize` | Uendret | Ingen |
| 9 | **Tegnemotoren** (`annoterings-html.ts`) | «Ferdig» lager JPEG i full oppløsning synkront; kommentaren på `:1366-1369` sier at den blokkerer tråden | «Ferdig» lagrer bare laget. Tekstboksene får de ombrutte linjene lagret (`textLines`), så `lagTilSvg` bryter teksten likt med editoren. Ingen opplasting | Liten. Raskere «Ferdig», særlig på telefon |
| 10 | **Godkjent-låsen** (`sjekkliste.ts:1122-1137`, samme hjelper i `oppgave.ts`) | Tolker endret `filnavn` i `settVedleggUrl` som annotering | Det kommer ikke lenger noe kall til `settVedleggUrl`. Annoteringen blir en ren dataendring av feltet, og låsen må fange endret `annotering` | Må måles i leveranse A6 før bryteren slås |

## 2. Lagringsgevinsten, målt

Målt i `sitedoc_lokaltest` (bare `SELECT`) og på lokal disk 2026-12-05. Ingen prod-data er lest.

| Hva | Antall | Snitt | Median | Spenn |
|---|---|---|---|---|
| Original fra telefonen (`images.file_size`, ikke annotert) | 32 | 321 KB | 348 KB | 13–395 KB |
| Original fra telefonen på disk, 1920×1536 | 6 | ca. 359 KB | — | 344–374 KB |
| Utflatet JPEG, dagens kvalitetsløkke (fra 28.10) | 11 | 344 KB | 387 KB | 60–503 KB |
| Utflatet JPEG, eldre (21.–22.10) | 5 | 515 KB | 481 KB | 426–696 KB |
| Laget (`octet_length(annotering::text)`) | 11 | 6,6 KB | 6,5 KB | 3,3–13,6 KB |

Laget vokser med ca. 1,7 KB pr. objekt, pluss ca. 1,8 KB fast. Telefonen komprimerer originalen til 1920 px og 300–400 KB
(`apps/mobile/src/services/bilde.ts:104-188`). Serveren lagrer fila uendret og lager ingen miniatyr (`upload.ts:146`).

**Befaring med 40 bilder fra telefonen, 10 av dem annotert** (original 350 KB, utflatet 344 KB, lag 6,6 KB):

| | I dag | Alternativ 2 |
|---|---|---|
| 40 originaler | 14,0 MB | 14,0 MB |
| 10 utflatede JPEG-er | 3,4 MB | 0 |
| 10 lag | 0,07 MB | 0,07 MB |
| **Sum** | **17,5 MB** | **14,1 MB** |

Gevinst: 3,4 MB pr. befaring, ca. 20 %. Ved 100 slike befaringer: ca. 340 MB.

**Fra PC er gevinsten større, men ikke målt.** Web komprimerer ikke originalen (`FeltDokumentasjon.tsx:98-108`). På disk
ligger web-originaler på 375–783 KB (3 filer). Den utflatede JPEG-en lages i originalens oppløsning, så et stort foto kan
havne over 400 KB også på q0,5.

**Sidefunn, utenfor ordren:** ukomprimerte originaler fra PC er en større lagringskilde enn den utflatede JPEG-en. Det er et
eget spørsmål og er ikke med i denne planen.

## 3. Overgang for eksisterende annoterte bilder

Ingen data slettes og ingen migrering kjøres. Visningsregelen i § 1 skiller modellene på dataene som alt finnes:

| Vedlegg i dag | Kjennetegn | Etter alternativ 2 |
|---|---|---|
| Uannotert | ingen `annotering` | Uendret |
| Tre artefakter med lag (web fra 2026-09-29, telefon fra 2026-10-28) | `annotering` finnes, `url` ≠ `originalUrl` | Vises som i dag på `url`. Åpnes det for ny annotering (originalen + laget, som i dag), lagres det etter ny modell: `url` settes tilbake til `originalUrl`. Den gamle JPEG-fila blir uten referanse, men ligger på disk. 🔴 Målt i A6: den eksisterende kopiryddingen (rydd pil-kopi, 2026-12-05) sletter den etter commit, og `Image`-raden repointes til originalen ([api.md § Sletting av bilde](api.md)) |
| Innbrent uten lag (telefon 21.–28.10, eller eldre) | `originalUrl` uten `annotering`, eller bare `url` | Uendret for alltid. `annoteringsKilde` åpner fortsatt `url`, så de innbrente pilene ikke forsvinner (`vedlegg.ts:22-30`) |

Gamle JPEG-filer frigjøres bare hvis Kenneth sier ja til å slette dem (spørsmål 2 i § 6). Det kan gjøres med ryddejobben i
alternativ 1 eller filslettingen på `fix/slett-bilde-tabellrad`.

## 4. Risiko

| Risiko | Hva kan skje | Tiltak |
|---|---|---|
| **Fabric-versjon** | I dag er JPEG-en reserven: et lag Fabric ikke kan lese, koster redigerbarhet, aldri bildet ([shared-pakker.md](shared-pakker.md) § annotering). Uten JPEG er laget selve pilene | Visningen leser laget med vår egen `lagTilSvg`, ikke med Fabric. En Fabric-oppgradering kan da ødelegge redigering, men ikke visning. `fabricVersion` lagres fortsatt. Testsett med ett lag pr. objekttype, også eldre `i-text`/`text` |
| **Ulik tegning i editor og visning** | Pil, kant eller tekstbryting ser annerledes ut enn det arbeideren tegnet | Lagre de ombrutte tekstlinjene. Pikseltest i Playwright (e2e-oppsettet i `tests/e2e/annotering/` finnes): Fabric-lerret mot original + `lagTilSvg`, samme lag |
| **Ytelse på telefon** | 40 miniatyrer med SVG oppå | Målt i A4 (2026-12-05, simulator iPhone SE 3, iOS 17, Expo Go dev-modus, median av 10): montering av 40 miniatyrer 33 ms uten lag, 100 ms med 10 lag, 252 ms med 40 lag — en engangskostnad ved montering, ikke ved rulling. Ikke målt på fysisk eldre iPhone. «Ferdig» blir raskere uten JPEG i full oppløsning |
| **PDF-tid** | Composite pr. annotert bilde i `bilde-inliner` | Anslag: noen titall ms pr. bilde i en `sharp`-kjede som alt kjører. Måles i A3 på en rapport med 40 bilder, 10 annotert, før og etter |
| **Originalen kommer aldri opp fra telefonen** | Med JPEG-en kunne `flatUtOriginaler` falle tilbake til det flate bildet | Originalen er eneste fil og går i køen som et vanlig foto. Samme risiko som et uannotert foto i dag, ikke større |
| **Godkjent dokument** | Låsen fanger ikke en endret `annotering` når `filnavn` ikke endres | 🟢 Rettet i A6: `vedleggSignatur` tar med `stabilJson(annotering)` (`vedleggLokal.ts`) |
| **Bilder-modulen og zip** | Leser `Image.fileUrl`. Hvis raden peker på originalen uten oppslag i laget, mangler pilene | A5 kommer før bryteren (A6) |

## 5. Leveranser, i rekkefølge

Visningsstedene bygges først. Bryteren som slutter å lage JPEG kommer sist, så ingen flate viser en original uten piler.

| # | Leveranse | Rører | Synlig for brukeren |
|---|---|---|---|
| A1 | `lagTilSvg` + visningsregel i `vedlegg.ts`; tegnemotoren lagrer tekstlinjene; pikseltest | `packages/shared` | Nei |
| A2 | `AnnotertBilde` på web: filmrull, utskriftsvisning, lightbox, `RapportObjektVisning` | `apps/web` | Nei før A6 (gamle vedlegg har `url` ≠ `originalUrl`) |
| A3 | PDF: composite i `bilde-inliner` | `apps/api` | Nei før A6 |
| A4 | Telefonen: SVG-overlegg (`AnnoteringsLagOverlegg`, `parse` + `SvgAst` fordi parseren ikke dekoder entiteter), `miniatyrKilde` snus, `flatUtOriginaler` hopper over ny modell | `apps/mobile` (OTA) | Nei før A6 |
| A5 | Bilder-modulen og zip: laget via `vedleggId` (`lagForBildefil`: laget hører til rad-fila bare når den er `originalUrl`), composite i eksporten. At Image-raden beholder originalen når mobil annoterer, følger av bryteren (A6: ingen ny JPEG å upserte) | `apps/api`, `apps/web` | Ja: mobilfoto annotert på web får piler i Bilder-modulen |
| A6 | Bryteren: «Ferdig» lager ingen JPEG, patchen setter `url` = `originalUrl`, låsen fanger `annotering`. Vedtaket 2026-09-29 rettes i `lag.ts`, `vedlegg.ts` og `shared-pakker.md` | `packages/shared`, `apps/web`, `apps/mobile`, `apps/api` | Ja: én fil pr. annotert bilde. 🟡 Bygget 2026-12-05 på `feat/annotering-ett-bilde`, ikke merget. Innbrent uten lag (`trengerUtflatetKopi`) beholder JPEG-veien |

## 6. Anbefaling og spørsmål til Kenneth

**Anbefaling: ja til alternativ 2, med egen tegner (`lagTilSvg`) og uten å røre eksisterende bilder.**
Gevinsten er ca. 20 % pr. befaring fra telefonen og mer fra PC. Pilene står likt på web, telefon, PDF og i eksporten.
«Ferdig» blir raskere på telefonen. Kostnaden er én delt tegner og ti visningssteder, de fleste med samme komponent.

**Vedtak, Kenneth 2026-12-05: «2 ja»** — svar JA på spørsmål 1 under. 🟡 A1–A6 bygget på `feat/annotering-ett-bilde` 2026-12-05, ikke merget. Spørsmål 2 (slette gamle utflatede JPEG-er) er ikke besvart og tas opp etter A6.

**SPØRSMÅL 1:** Skal et nytt annotert bilde lagres som originalen pluss laget, uten utflatet JPEG?
- **Ja:** fra A6 lagres én fil pr. annotert bilde (ca. 3,4 MB spart pr. befaring med 40 bilder og 10 annotert). Pilene
  tegnes oppå originalen overalt. Gamle annoterte bilder vises som før. Det kan bli små forskjeller mellom editoren og
  visningen; pikseltesten skal fange dem.
- **Nei:** to filer pr. annotert bilde som i dag. Alternativ 1 rydder bare gamle kopier ved ny annotering.

**SPØRSMÅL 2:** Skal gamle utflatede JPEG-er for bilder som har lag, slettes fra disk etter at A6 er verifisert i prod?
- **Ja:** `url` settes til `originalUrl` på disse vedleggene (dataendring med diskriminerende WHERE), og JPEG-filene slettes. Bildene vises da med pilene tegnet oppå. Slettingen kan ikke angres uten backup.
- **Nei:** de ligger på disk og bruker plass som i dag. Anbefaling: nei nå, ta det opp igjen når A6 har gått en stund.

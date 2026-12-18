---
name: ui-standarder
description: UI-designprinsipper, slett-bekreftelse, adaptive nedtrekk, filter-standard, toppbar-filtre og fargepalett. Flyttet ut av CLAUDE.md 2026-08-20 (størrelsesgrense).
sist_verifisert_mot_kode: 2026-09-01
sist_endret: 2026-11-28
---

# UI-standarder

> Flyttet ordrett fra `CLAUDE.md` 2026-08-20 fordi hovedfila nådde 40k-grensen.
> Innholdet er uendret og fortsatt **styrende**.

## 🔴 Flateparitet — mal, UI og PDF viser det samme (Kenneth-vedtak 2026-09-01)

> **Kenneth 2026-09-01:** *«det vi viser på web/mobil → i mal, i ui og på pdf → vi må vise
> samme informasjon på alle flater. Dersom vi ønsker ekstra logg på utskrift, skal dette
> være et tillegg. Ikke slik at vi viser noe tilfeldig her og der bare fordi vi ikke klarer
> å kode dette rett.»*

**Regelen:** en informasjonsbærende seksjon som finnes for en dokumenttype, vises på **alle**
flater den dokumenttypen lever på — malbygger, web, mobil og utskrift. Skal utskriften ha
**mer** (revisjonshistorikk, signaturblokk, arkivmetadata), er det et bevisst **tillegg** som
begrunnes — ikke et sted vi legger noe fordi visningen mangler i UI-et.

**Konsekvens ved bygging:** legger du en seksjon på én flate, skal ordren si hva som skjer med
de andre. «Vi tar mobil senere» er et svar, men det skal stå skrevet — ikke oppstå.

### 🔴 PDF-en er en godt målt REFERANSE, ikke en sannhetskilde (Kenneth-presisering 2026-09-02)

> **Kenneth:** *«Jeg er redd du refererer til PDF som eneste sannhet — det er med forsiktighet vi
> må vurdere det.»*

🔴 **Generaliseringen var coworks, ikke Kenneths.** Kenneth sa to ting, begge kontekstbundne:
*«det eneste som er rett i denne sjekklisten er faktisk PDF»* om **lokasjonsvisningen i ett
dokument**, og *«endringslogg er noe man tar frem ved tvist»* om **loggen**. Ingen av dem var en
generell fullmakt.

Cowork gjorde dem om til prinsippet «PDF-en er fasit» og brukte det **fire ganger på én dag** — om
lokasjonsvisning, endringsloggen, `harMarkor`-regelen og språkvalget i arkivdokumentet. Det er en
snarvei, og den tåler ikke vekten.

⚠️ **Feilformen er verdt å kjenne igjen for seg selv:** en observasjon om ÉN flate i ÉN sak ble til
en regel om alle flater i alle saker. Det skjedde uten at noen bestemte det — hver gjenbruk føltes
som en referanse til noe alt vedtatt.

**Hvorfor PDF-en likevel har hatt rett så ofte:** den ble bygget mot en spec med en fasit å måle
mot, mens web og mobil har vokst fram runde for runde. Det er en påstand om *hvordan den ble
laget* — ikke en egenskap ved formatet.

🔴 **Og PDF-ens begrensninger er ikke skjermens.** Papir kan ikke ekspandere, ikke reagere, ikke
vise en mellomtilstand. **Når PDF-en utelater noe, kan det like gjerne være fordi den ikke KAN vise
det som fordi det ikke hører hjemme.**

**Målt eksempel:** PDF-ens dokumenthistorikk kollapser endringer til «Sendt (31 feltendringer)».
Cowork kalte det fasit for alle flater. Men den kollapser fordi en utskrift ikke kan la deg klikke
deg inn — på skjerm kan du det, og der kan sammenslåingen skjule noe leseren trengte.

**Regelen når PDF og skjerm er uenige:** spør **hvilken begrensning som skapte forskjellen**, og om
den begrensningen gjelder den andre flaten. Er svaret nei, er PDF-ens valg ikke overførbart.

⚠️ **Dette opphever ikke flateparitet.** Samme *informasjon* på alle flater står. Men hvilken flate
som har rett når de er ulike, avgjøres av begrunnelsen — ikke av at den ene er en PDF.

### Unntak: tomme kolonner i timerapport-PDF (Kenneth 2026-11-16, TILLEGG (36))

I timerapportens PDF skjules en valgt kolonne som er tom på **alle** rader i utvalget, også når
brukeren har valgt den. Skjerm og Excel viser fortsatt valget ordrett (B1, `losTimerKolonner` i
`@sitedoc/shared`). Begrunnelse etter regelen over: A4 har ikke plass til tomme kolonner, og en tom
kolonne bærer ingen informasjon, så unntaket fjerner ingenting leseren trenger. «Tom» følger skjermens
regel (`kolonnerMedInnhold`): tekst null eller tom streng, tall kun null (0 er en verdi). Er alle
valgte kolonner tomme, vises valget som før. Kode: `packages/pdf/src/timer-rapport.ts`
`detaljerTabell`; vakt: `timer-rapport.test.ts` «tomme valgte kolonner skjules (TILLEGG 36)».

### Målt brudd som utløste vedtaket (2026-09-01)

**Endringsloggen er asymmetrisk mellom sjekkliste og oppgave:**

| Flate | Sjekkliste | Oppgave |
|---|---|---|
| Web-detaljside | ✅ egen «Endringslogg»-seksjon (`sjekklister/[sjekklisteId]/page.tsx`) | ❌ rendres ikke |
| Mobil | ✅ `apps/mobile/app/sjekkliste/[id].tsx` | ❌ rendres ikke |
| Arkiv-PDF | ✅ | ✅ (`services/arkiv/logg-lesere.ts`) |

`oppgave.ts` **skriver** `taskChangeLog`-rader, men ingen app-flate leser dem — de dukker først
opp når dokumentet eksporteres. Det er nøyaktig mønsteret vedtaket forbyr: informasjonen finnes,
men hvilken flate som viser den er tilfeldig.

⚠️ **Ikke rettet.** Oppfølger ligger i [BACKLOG.md](../BACKLOG.md). Retningen er å vise loggen
på oppgavens detaljside i web og mobil, slik sjekklisten gjør — ikke å fjerne den fra PDF-en.

## UI-designprinsipper

- **Renest mulig UI** — hvert element må rettferdiggjøre sin eksistens. Unngå toasts/bannere/animasjoner uten tydelig behov; foretrekk subtile signaler.

### Sidebredde — tabellsider brede, skjemasider smale (Kenneth-vedtak 2026-12-17)

Hjemmel: «jeg kunne tenke meg en fast regel. i dag har mange firmaer brede skjermer for å vise brede rader, ikke det at vi nødvendigvis må programmere alt bredere, men vi må tilby bredere visning ved behov … Hva når webleseren til en telefon benyttes» → «Ja, bestill begge» / «1 ja».

- **Tabellsider** (rapport, lister): full bredde (`BRED_SIDE` = `w-full min-w-0`), så tabellen følger sidefeltet når det kollapses.
- **Skjema- og innstillingssider:** dagens smale bredde (`SMAL_SIDE` = `mx-auto max-w-7xl`, eller sidens egen smalere bredde).
- **Små skjermer:** full bredde uansett. En tabell bredere enn skjermen ruller sideveis i sin ramme (`overflow-x-auto` på rammen rundt `<table>`, ikke `overflow-hidden`, som kutter kolonner). Fanerader ruller sideveis (`overflow-x-auto`, fanene `shrink-0 whitespace-nowrap`).
- **Kode:** `apps/web/src/lib/sidebredde.ts`. Gjennomført for Firma → Timer (`firma/timer/layout.tsx`, `firmaTimerSidebredde`): Rapport, Lønnsarter, Aktiviteter og Tillegg er tabellsider; Oversikt, Oppsett og Utleggskategorier er skjema. Attesteringen hadde full bredde fra før og er ikke berørt. Andre seksjoner følger regelen når de bygges om. 🟡 `feat/gjenaapne-dato-bredde` (2026-12-17, ikke merget).
- **Målt før/etter** (1024 px, 1920 px, 1920 px med slankt sidefelt, mobil 375 px): før kuttet Lønnsarter siste kolonne (Status/Handlinger) ved 1024 px, og på mobil var tabellene i Lønnsarter, Aktiviteter, Tillegg og Rapport kuttet og fanene etter Aktiviteter utilgjengelige; etter ruller de. Ved 1920 px går tabellsidene fra 1280 til 1652 px (1812 px med slankt sidefelt). Skjemasidene er uendret.

### Slett-bekreftelse i UI

Bruk alltid ekte modal-komponent (ikke native `confirm()`) for slett-operasjoner. `confirm()` blokkerer browser-automatisering og testing.

**Eksisterende unntak:**
- `apps/web/src/app/dashbord/firma/avdelinger/page.tsx` → byttes til modal ved neste iterasjon i den filen.

**Dagsseddelen (runde 9, 2026-11-28, 🟡 `fix/timer-runde9`, ikke merget):** søppelbøtta sletter aldri direkte. Timerad og reise uten maskin bekreftes i «Slette timeraden?» med tid og lønnsart. Med maskin vises dagens tekst og «Slett rad og maskiner». Tillegg, maskin og utlegg bekreftes i `BekreftSlettRad` («Slette raden?», radens navn). Se `apps/web/src/app/dashbord/timer/[id]/page.tsx` (`RaderTimer`, `ReiseLinje`, `RaderTillegg`, `RaderMaskinKompakt`, `RaderUtlegg`) og `apps/web/src/components/timer/BekreftSlettRad.tsx`.

### Modalstørrelse

Kenneth 2026-11-28: «Ta utgangspunkt i en av kodens større modaler. Modalen må ikke skjules under vinduet. Hvis noe informasjon i modalen er større enn vinduet i bredde eller lengde, benytt scroll». 🟡 `fix/modal-mal`, ikke merget.

Mal i [`packages/ui/src/modal.tsx`](../../../packages/ui/src/modal.tsx) (`storrelse`, `bunn`). Utgangspunkt: `RedigerRadModal`, den eneste modalen som allerede holdt seg innenfor vinduet og rullet. Velg størrelse etter innholdet:

| `storrelse` | Bredde | Bruk |
|---|---|---|
| `liten` | `max-w-md` (448 px) | Bekreft og slett, ett til to felt |
| `middels` (standard) | `max-w-lg` (512 px, som før malen) | Skjema med inntil ca. 6 felt |
| `stor` | `max-w-2xl` (672 px) | Velgere med lister (prosjekt, ansatt, mal), skjema i to kolonner |
| `ekstraStor` | `max-w-5xl` (1024 px) | Tabeller og flere rader (splitt, rediger sedel, import) |

- **Aldri utenfor vinduet.** Bredden er `calc(100vw - 2rem)` og høyden opptil `min(85vh, 100dvh - 2rem)`, også på mobil-web. Høyden følger innholdet: et kort skjema gir et lavt vindu.
- **Tittel og knapperad står fast.** Knappene legges i `bunn`. Bare midtfeltet ruller, både loddrett og vannrett. Uten `bunn` står knappene i innholdet, som før. Legg aldri knappene `sticky bottom-0` inne i rullefeltet: da stikker feltene fram under dem (Kenneth 2026-11-29 «ved smale vinduer vises ikke alltid nødvendig informasjon»). Et skjema med knapper i `bunn` får `id`, og submit-knappen `form={id}`. Eksempel: «Rediger/Legg til timer-rad» (`TimerRadDialog`).
- **Bakoverkompatibelt.** En `className` med `max-w-*` eller `max-h-*` overstyrer malen. Kallere uten `storrelse` får `middels`, med samme bredde som før.
- **Nedtrekk klippes ikke.** `SokbarNedtrekk`, `ProsjektRadVelger` og `MaskinVelger` (uten `iVindu`) legger lista `position: fixed`, målt fra feltet ([`useFlytendeListe`](../../../apps/web/src/hooks/useFlytendeListe.ts)). Lista åpner nedover når den får plass der, ellers mot siden med mest plass, og høyden kappes så hele lista er synlig. Plassen under er vinduets høyde minus feltets bunn minus `--sitedoc-bunn-dekket` (px på `document.documentElement`, flate som dekker bunnen, f.eks. testpanelet; 0 når den mangler). Bruk aldri en portal til `document.body`, for den havner under en `showModal()`-dialog (top layer). Nye nedtrekk i modaler bruker samme hook.
- **Velger-modal: lista ligger åpen.** Når modalens jobb er å velge én ting fra en liste, ligger lista åpen i midtfeltet, ikke i et nedtrekk (Kenneth 2026-11-29 «modalen er for lav. den viser ikke prosjektlisten. scroll fungere heller ikke»). Søkefeltet står alltid fast øverst, også med 5 valg eller færre. Modalen er høy (`h-[70vh]`, maks `min(48rem, 100dvh − 2rem)`), og lista ruller i midtfeltet. Ett klikk velger og markerer raden, og Legg til i `bunn` legger den inn. Dobbeltklikk eller Enter på en rad legger til direkte. Eksempel: «+ Legg til prosjekt» ([`NyProsjektDialog`](../../../apps/web/src/components/timer/NyProsjektDialog.tsx)). Kundeprosjektene står først, de interne under «Internt». Bare prosjekter uten kort på dagen vises. Den åpne lista slås på med `apenListe`. Uten den, som i «Registrer timer» i prosjektkort-modus, har dialogen nedtrekket som før (Kenneth: «Ikke rør prosjektkort registreringen. den er jo veldig bra som den er»).
- **Innføring.** Nye modaler velger `storrelse`. Gamle modaler flyttes når de likevel røres; det gjøres ingen massemigrering. Første bruker er «Legg til prosjekt» (`NyProsjektDialog`, `stor`). `RedigerRadModal` har fortsatt sin sticky linje med Lagre øverst (runde 9), og den er ikke flyttet.
- **Fasit:** [`modal-mal.test.tsx`](../../../apps/web/src/components/__tests__/modal-mal.test.tsx).

### Nedtrekk med søk (flere enn 5 valg)

Kenneth 2026-11-28: et nedtrekk med **flere enn 5 valg** har søk. 🟡 `fix/timer-runde9`, ikke merget. Gjelder timer-web: registrering og attestering.

- Komponent: `apps/web/src/components/timer/SokbarNedtrekk.tsx` (`SOK_TERSKEL = 5`). Den tar samme `value`, `onChange(e)`, `onBlur` og `<option>`-barn som `<select>`.
- Ved 5 valg eller færre er den et vanlig `<select>`. Et tomt «velg»-valg teller ikke.
- Ved flere enn 5 ser den lik ut lukket (samme klasser). Når den åpnes, får den et søkefelt øverst. Det valgte står alltid i lista, også når det ikke treffer søket.
- Tastatur: pil opp/ned, Enter og Esc.
- `ProsjektRadVelger` søker over samme terskel. Etter RETUR 3 brukes den bare i «Registrer timer» i prosjektkort-modus. «+ Legg til prosjekt» har åpen liste med søk. `MaskinVelger` og underprosjekt-feltene i `JobbSkjema` og `RegistreringPanel` har eget søk og står uendret.
- Faste lister (status, år, enhet, type) og adminsidene under `firma/timer/*` er ikke tatt inn.
- Regelen om adaptive nedtrekk for fritekst under (søkefelt over 7) gjelder lærende fritekst og står uendret.

### Mobil-UI-regel: Adaptive nedtrekksmenyer for fritekst-felt

For inputs der bruker registrerer fritt valgte verdier (material, kategori, etiketter, leverandør, etc.) — bruk adaptiv nedtrekk i stedet for å forhåndskonfigurere katalog eller la fritekst stå alene. Mobil-UI er hovedfokus (feltarbeideren skriver ikke gjerne i lange skjemaer), men mønsteret gjelder også web-skjemaer hvor relevant.

1. **Første gang:** Ren tekstinput
2. **Når en verdi er brukt 3+ ganger:** Tilgjengelig som forslag (dropdown) under tekstinput
3. **Når listen passerer 7 elementer:** Legg til søkefelt øverst
4. **Bruker kan skjule forslag** («ikke vis igjen») for å rydde

Gjelder alle «lærende» inputs — materialer, kategorier, etiketter, taggegruppe-navn, leverandører, etc.

Fordeler: ingen forhåndskonfigurering, lærer av faktisk bruk, skalerer 1→100+ verdier uten redesign.

Bruk dette mønsteret før du lager en eksplisitt katalog-tabell. Katalog-tabell er kun riktig når verdiene er regulert (lønnsart, lovpålagte koder) eller deles på tvers av firma.

### Filter-standard (vedtatt 2026-05-29)

Filterpaneler bruker `MultiComboks` (`apps/web/src/components/ui/MultiComboks.tsx`) for multi-select + `SearchInput` (`@sitedoc/ui`) for fritekst-søk (alltid del av filter-blokken, ikke separat element). Fritekst øverst (tittel/løpenummer på tvers av faner), multi-select under (grid), valgte som chips med X-knapp, søkefelt i dropdown alltid synlig, «Tøm filter» kun når noe er valgt. Referanse: `dashbord/firma/hms/page.tsx`. Ikke-blokkerende — kun ny kode følger standarden.

### Toppbar-filtre-standard (vedtatt 2026-05-30)

Nye sider deklarerer hvilke toppbar-filtre de bruker via `useToppbarFiltre`-hooken (`apps/web/src/hooks/useToppbarFiltre.ts`): velgere som ikke er i bruk vises grå/ikke-klikkbar (`opacity-40 + cursor-not-allowed`) så brukeren ser at de ikke har effekt.

- **Side som IKKE filtrerer på byggeplass:** kall `useToppbarFiltre({ byggeplass: false })` øverst i komponenten.
- **Side som bruker byggeplass aktivt** (bilder, hms, kontrollplan, oppgaver/sjekklister, tegninger, tegning-3d, vareforbruk, lokasjoner): ikke kall hooken — default er aktiv; hooken resetter ved unmount.

Integrasjon: `toppbar-filtre-kontekst.tsx` + `ByggeplassVelger.tsx` (`disabled`-prop via `Toppbar.tsx`). Bakgrunn: byggeplass-velger viste seg uten effekt på 16/30 detalj-/11/14 oppsett-sider.

### Deaktivert knapp skal si hva som mangler (funn 2026-09-01)

En knapp som er `disabled` skal alltid si **hva som mangler** — i knappen, rett under den, eller som hjelpetekst. Gjelder web og mobil. Er betingelsen åpenbar av konteksten (f.eks. «Neste» på siste steg), kan den utelates — men det er unntaket, ikke normalen.

Teksten følger mikrotekst-standarden: si **hva som mangler**, ikke hva knappen gjør. Den skal forsvinne når betingelsen er oppfylt og knappen blir aktiv — blir den stående, er den støy, ikke hjelp.

Målt tre ganger før vedtaket, samme mønster hver gang:

| Hvor | Knapp | Manglet |
|---|---|---|
| Røykliste flyt 3 (`TegningPosisjonObjekt.tsx`) | «Bekreft» | markør ikke plassert på tegningen |
| Røykliste flyt 6 (`OpprettDokumentModal.tsx`) | «Opprett» | dokumentflyt ikke valgt |
| Timer-rapportens mal-editor (web) | «Lagre som min/firma» | navnefeltet tomt |

Den siste kostet konkret: Kenneth trodde funksjonen var ødelagt (01.09). En grå knapp uten begrunnelse leses som en **feil**, ikke som en betingelse.

Dette er en **standard, ikke en mekanisme** — ingen delt `DisabledKnapp`-komponent, ingen sweep gjennom alle `disabled=`. Hver flate forklarer sin egen knapp, og betingelsen fjernes ikke — den forklares.

### Feltstatus — felt som venter på en avgjørelse (Kenneth-vedtak 2026-09-17)

> **Kenneth 2026-09-07:** *«alle felter som krever en instilling eller en avgjørelse bør få en
> farve»* · **Visuell regel godkjent 2026-09-17** (design-rollen, grunnlag:
> [DESIGNSYSTEM-AUDIT-2026-09-17 § 5](../../redesign/DESIGNSYSTEM-AUDIT-2026-09-17.md), besvarer
> [fabel-feltstatus-farge.md](../../redesign/fabel-feltstatus-farge.md)).

Et felt som venter på en menneskelig avgjørelse skal ikke se ut som et felt noen har svart på.

| Tilstand | Eksempel | Visuelt | Tekst |
|---|---|---|---|
| **Påkrevd, tomt** — blokkerer lagring | Prosjektnavn | Rød ramme (`border-sitedoc-error`), **først etter lagreforsøk** | «Mangler: …» under feltet |
| **Konsekvensbærende, tomt** — lagrer, men noe slutter å virke | Reise-lønnsart | **Amber venstrekant 3 px + amber prikk ved etiketten.** Hvit bakgrunn | Hjelpetekst: hva slutter å virke |
| **Tvetydig** — systemet kan gjette, men gjetningen kan bli feil | To lønnsarter matcher «reise» | Samme amber-markør + «Foreslått: …» i feltet | «Bekreft eller velg» |
| **Valgfritt, tomt** | Beskrivelse | Ingen markering | – |

**Regler:**

1. **Kant og prikk, aldri fyll.** Amber-fyll (`bg-amber-50/100`) betyr *melding* (bannere). Et felt
   med amber bakgrunn ved siden av et amber banner gir to betydninger av samme farge.
2. **Fargen erstatter aldri teksten.** Samme familie som «Deaktivert knapp skal si hva som mangler»:
   si hva som mangler og hva konsekvensen er (mikrotekst-standarden).
3. **Mer enn 5 markerte felt på én flate → oppsummering øverst** («4 innstillinger venter på en
   avgjørelse») med hopp-lenker. Markørene per felt står fortsatt, men oppsummeringen er inngangen.
   Fargen skal ikke bli tapet.
4. **Markøren forsvinner når avgjørelsen er tatt**, også når svaret er «ingen» (et bevisst valg er
   en avgjørelse).
5. **Mobil:** samme regel der mobil har skjemaer. Kontorinnstillinger bor i web.
6. **Tas i bruk opportunistisk**, når en flate uansett røres. Ingen sveip.

⚠️ **Konsekvens for paletten:** amber skal over tid bety **«noen må ta stilling»** (felt + «din tur»
i `perspektivEtikett`). Andre amber-bruk (favorittstjerne, «start dag»-knapp) flyttes når flaten
røres. `accent` og `warning` har i dag samme verdi. Ryddingen er en egen sak (audit § 6 pkt 3).

### Tallformat for timer, mengde og beløp (web, desimalregelen 2026-12-02)

Én regel i hele timer-web (Kenneth 2026-12-02: «la timer stå med to desimaler, en regel er bedre enn to» + «ja» på «timer to desimaler, mengder én desimal»). Én formatter pr. type i `apps/web/src/lib/tallformat.ts`, desimaltegn etter språket:

- **Timer** (arbeid, reise, overtid, maskintimer, summer og merker): `formaterTimer` — alltid to desimaler («4,00 t», «7,50», «2,30 t»).
- **Mengder** (vare, maskinmengde, antall på tillegg som Kost): `formaterMengde` — én desimal («2,3 tonn», «5,0 m3»); lagrede hundredeler vises med to («2,25»), avrundes aldri bort.
- **Beløp** (utlegg, kr): `formaterBelop` (nøyaktig 2 desimaler, «250,00 kr»).

Tabellene velger pr. kolonne med `tallICelle` (samme fil): attesteringstabellen «Etter ansatt»/«Etter prosjekt» (`AttesteringTabell.tsx`) og timerapportens Detaljer, linjer og sumrad (`TimerRapportDetaljer.tsx`). Firmarapportens summer (`dashbord/firma/timer/rapport/page.tsx`) bruker `formaterTimer` (orkestrator-RETUR 686e4ca4 med Kenneths hjemmel over). Delingsfeltet «A x · B y» velger pr. linjetype: maskin `timerTekst`/`rund2`, vare og tillegg `tallTekst`/`rund1` (`components/timer/del-opp/DelOppVindu.tsx`); feltet runder det skrevne til samme presisjon og B = summen − A. Aldri `toFixed` til visning — det gir punktum («4.00 t»). Verdier til serveren formateres ikke. Utenfor regelen: km/min, `<input type="number">` (nettleserens format) og eksportene (PDF/Excel). VAKTTEST: `apps/web/src/__tests__/web-timer-timeformat.test.tsx` (formatterne, `tallICelle`, delingsfeltet, dagssiden), `desimalregel-flater.test.tsx` (rendrer delingsfeltet for maskin og vare, sedelsidens «Rediger», «Høyst» i «Rediger arbeid», «Følger med», timerapportens Detaljer og firmarapporten) og `attestering-tabell.test.tsx` «desimalregelen» (attesteringskortet).

## Fargepalett

| Farge | Hex | Bruk |
|-------|-----|------|
| `sitedoc-primary` | `#1e40af` | Primærfarge (toppbar, knapper). Også mørk linjefarge med hvit tekst: ukelinja i attesteringen (`TimerRadTabell` `tone: "uke"`, A4b) |
| `sitedoc-secondary` | `#3b82f6` | Sekundær (lenker, hover) |
| `sitedoc-accent` | `#f59e0b` | Aksent (varsler) |
| `sitedoc-success` | `#10b981` | Suksess (godkjent) |
| `sitedoc-error` | `#ef4444` | Feil (avvist, slett) |

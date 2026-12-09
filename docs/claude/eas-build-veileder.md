---
name: eas-build-veileder
status: aktiv
sist_verifisert_mot_kode: 2026-09-04
---

# EAS Build-veileder (iOS) — credentials + bygg

> **Skrevet 2026-06-12 mens prosessen var fersk** (R4 mobil enhet-verifisering).
> Hovedpoenget: **bruk App Store Connect API-nøkkel, ALDRI Apple-passord** — 2FA gjør
> passord-veien umulig og gir misvisende feilmelding. Resten er stort sett engangsoppsett.

## Når brukes EAS build

Mobil-endringer (React Native/Expo) kan ikke testes i web/test-stacken — de krever et
faktisk iOS-bygg på enhet. EAS bygger appen på skyen → installerbar på iPhone (ad-hoc/intern
distribusjon eller TestFlight).

## Bygg-økonomi (REGEL)

Sky-bygg er **knappe**: ~15 iOS-bygg/mnd på fri plan, **reset den 1. i måneden**. Før **HVERT** sky-bygg:

1. **Sjekk gjenstående kvote** — `eas build:list --platform ios` eller Expo-dashboard. ⚠️ Disse viser **antall brukte bygg, IKKE dager til reset** — regn dager selv fra bygg-loggen under (reset = 1. i mnd).
2. **Bekreft med Kenneth** — et sky-bygg er en beslutning, ikke en refleks.
3. **Kun TestFlight-leveranser**, aldri iterasjon — kode/Azure/docs skal være verifisert klar først.
4. **Lokale bygg er blindvei** i dette monorepoet (se babel-noten under § Fallgruver) — ikke bruk dem for å spare kvote.

### 🔴 FØR HVERT BYGG: sammenlign env-variabler i kode mot profil (30 sekunder, sparer bygg)

**Lærdom 2026-08-17 — cowork brukte tre bygg som diagnoseverktøy for noe én grep avslørte.**
Kjør dette før du fyrer:

```bash
cd <repo>
echo "=== koden leser ==="
grep -rhoE "EXPO_PUBLIC_[A-Z_]+" apps/mobile/src | sort -u
echo "=== profilen setter ==="
python3 -c "import json;print('\n'.join(sorted(json.load(open('apps/mobile/eas.json'))['build']['<profil>']['env'].keys())))"
cd apps/mobile && eas env:list --environment preview   # test-profilen laster preview
```

Differansen er en variabel appen leser som tom streng. **Symptomet er ikke en tydelig feil** —
det blir en 401, en 404 eller en tom skjerm langt inne i appen, og det koster et bygg å oppdage.

🔴 **PRESISERT 2026-09-02 — differansen mot `eas env:list` er TRE på production, ikke to.**

**Kilden bygget faktisk bruker er `apps/mobile/eas.json` → `build.<profil>.env`**, ikke EAS' env-lager.
`build.production.env` (linje 60-65) setter **alle fire**: `API_URL`, `GOOGLE_CLIENT_ID`,
`GOOGLE_IOS_CLIENT_ID` og **`MICROSOFT_CLIENT_ID`**.

⚠️ **`EXPO_PUBLIC_MICROSOFT_CLIENT_ID` finnes KUN i `eas.json`, aldri i env-lageret.** Sammenligner
du kodens behov mot `eas env:list --environment production`, mangler den — og det er **ikke** en
feil. Cowork stoppet et bygg på det 2026-09-02 før `eas.json` var lest.

**Riktig sjekk: sammenlign mot `eas.json`-profilen, ikke mot env-lageret:**

```sh
grep -rhoE "EXPO_PUBLIC_[A-Z_]+" apps/mobile/src | sort -u        # hva koden trenger
sed -n '/"production": {/,/}/p' apps/mobile/eas.json              # hva bygget får
```

Env-lageret er en **delvis overlappende** kilde og duger ikke alene som gate.

Den opprinnelige formuleringen under gjelder fortsatt for de to dev-login-variablene:

🔴 **På `production` skal `ENABLE_TEST_LOGIN` og `DEV_LOGIN_SECRET` mangle, og det er RIKTIG** (målt 2026-08-31).
`EXPO_PUBLIC_ENABLE_TEST_LOGIN` og `EXPO_PUBLIC_DEV_LOGIN_SECRET` skal **ikke** finnes der:
`auth.ts:19` er `=== "true"`, så fravær gir `false` og slår av test-innlogging i prod, og
`devLoginSecret` faller til `""` i en sti som da er avslått. `test`-profilen har flagget
(det var fiksen 17.08); `production` skal ikke ha det.

**Sjekken er altså laget for test-profilen.** På production betyr «tom differanse» at noe er
galt, ikke omvendt. Cowork var 2026-08-31 i ferd med å stoppe et bygg på denne differansen —
mål hvordan variabelen LESES før du kaller den en mangel.

Konkret utslag 2026-08-17: koden leste seks variabler, test-profilen satte fem.
`EXPO_PUBLIC_DEV_LOGIN_SECRET` manglet → dev-login ga 401
`DEV_LOGIN_SECRET_MANGLER_ELLER_FEIL` selv om serveren var korrekt satt opp.
Løsning: `eas env:set --environment preview` (ikke `eas.json` — den er committet).

⚠️ **`EXPO_PUBLIC_*` bakes inn ved kompilering.** En variabel satt etter at bygget startet,
krever nytt bygg. Verifiser med `eas env:list` **før** du bygger, ikke etter.

### Bygg-logg (reset 1. i mnd — oppdateres ved HVERT sky-bygg)

| Mnd | Brukt | Bygg |
|-----|-------|------|
| **Desember 2026** | **#65 (`0cd7908d`, 09.12 11:02, production, finished → TestFlight via `eas submit --latest`)** — første binær siden #55 (03.11). Bærer prod-releasen `200b8ee3` (timer: reise i rammen, dagssum, Del opp, normsplitt på telefonen) + to `.gitignore`-linjer. Nummer 56–64 ble brukt av forsøk som feilet FØR opplasting (Apple 403 manglende avtale ×2, arkivopplasting avvist ×3) og teller ikke mot kvoten — se § Fallgruver |
| **September 2026** | 🟢 **TEST-APP GJENOPPRETTET 2026-09-06** — `iOS internal distribution build 1.0.0 (1)`, git ref `140f35b`, profil `test`, **kanal `test`, runtime `1`**, 6m12s. **Egen app ved siden av produksjonsappen** (`APP_VARIANT: "test"`), peker på `api-test.sitedoc.no`. 🔴 **Hvorfor det var verdt ett bygg:** mobil kunne før KUN nå prod, så hver mobilverifisering krevde en 15-minutters prod-deploy — og prod manglet malene som var bygget på test. Nå er hver mobilverifisering én `eas update --channel test`: minutter, null kvote, mot ekte testdata. ⚠️ **Internal distribution-bygg UTLØPER** — det forrige test-bygget (18.08, samme nummer `(1)`) står som «Expired» i `eas build:list`. Regn med å bygge på nytt hver ~30 dag. **Les tellingen fra `eas build:list` — resten av denne raden er en logg, ikke en fasit.** **#54** (04.09, production — fyrt etter at `runtimeVersion` ble eksplisitt; innhold: alle seks bygg-50-funn + expo-updates + galleri-flervalg + kø-robusthet + vedlegg-forsvinner + repeater-traversering, prod-deployet `4eb05f73` som forutsetning). 🔴 **#53 (04.09 12:05, ERRORED i «Configure expo-updates»)** — fingerprint-mismatch: lokalt `5cb93609…`, EAS `a09f46b8…`, og EAS' diff-seksjon var **tom**. 🔴 **#52 (04.09 11:20, ERRORED i samme fase)** — lokalt `file:fingerprint` (plassholder: `@expo/fingerprint` kunne ikke resolves fra `apps/mobile` i pnpm-treet; rettet i `3aca2d5a`). **Begge feilet FØR selve bygget** (~2 min hver, «Errored» i `eas build:list`) — om errored bygg teller mot kvoten er ikke verifisert. **Rotårsak og vedtak: se § OTA → runtimeVersion.** ⚠️ **#51 — de to kildene er UENIGE, og det er ikke oppklart.** `eas build:list` (04.09): `9a69bf7`, 03.09, «iOS internal distribution build», profil `preview`, Runtime `None`, Channel `None`. **App Store Connect samme dag: #51 står som «Testing» med 2 installasjoner og 53 økter** — testerne har altså brukt den. Hvordan et internal distribution-bygg havnet i TestFlight er **ikke forstått**. 🔴 **Cowork tok feil om denne to ganger på én time** — først at den var et produksjonsbygg, så at den aldri nådde testerne. Begge påstandene kom fra hukommelsen om hva som ble *startet*. **Regel: byggnummer, profil OG distribusjon leses fra `eas build:list` + ASC. Er de uenige, står begge i loggen til noen har målt hvorfor — ingen av dem velges bort for å få en ryddig fortelling.** **#50** (build-id `28f117a8`, **commit `da0f0181`** — develop-tip, ikke main; koden er lik `af49823f` bortsett fra docs. 02.09 23:43, production, finished → TestFlight 03.09). ⚠️ **Innsendingen sto «in queue» i EAS over natta** — det er gratisplanens kø, ikke en feil. `Ctrl+C` avbryter ikke: innsendingen kjører serverside. Til sammenligning tok #47 seksten sekunder og #48 tjuesju minutter. 🔴 **Byggnummer 49 ble brukt opp av et avbrutt forsøk** (feil valg på «Apple Team Type» → Enterprise i stedet for Individual); ingen artefakt, derfor ingen 49 i ASC. Fyrt etter prod-release `af49823f` (132 commits) — `modul.effektivTilstand` var den ene harde server-avhengigheten, og den måtte i prod FØR bygget. **Første bygg der hele settet var verifisert på simulator på forhånd** (røykliste 15/15 + målepunkt 13b, kvalitetssikringsplanens lag 2 slik den var tenkt). Innhold: tegningsminne i repeater (flyt 3: 7→4 trykk) · repeater arver tegning fra rad n−1 (5→0 trykk på rad 3) · «Hele prosjektet»-utvei i byggeplass-chip · modulgating av Timer m/fail-open · lokasjonsparitet · deaktiverte knapper forklarer seg · i18n rapportobjekter + tegningsvelger (72 nøkler × 15 språk) · HMS-terminologi pl/lt/sq med bransjekontekst. 🔴 **Nummeret ble 50, ikke 49** — `appVersionSource: "remote"` har egen teller som lå på 49; cowork gjettet fra siste *ferdige* bygg (48) + 1. **Les nummeret, ikke regn det ut.** |
| **August 2026 — RETTET 2026-08-31 (var 12/11)** | **14 bygg, 13 tellende** (~2 igjen, reset 1. sept). 🔴 **#47 (31.08 12:57)** — tegningsposisjon-fella lukket (`0101bd25`); **innførte tekstfelt-regresjonen** via de sju `SafeAreaView`-importbyttene. 🔴 **#48 (31.08 17:42)** — `ModalFlate` + lint-vakt (`b852c2ea`), rettet regresjonen fra 47. **Cowork sa «bygg 47 er hos testerne» gjentatte ganger etter at 48 var fyrt** — Kenneth fanget det på ASC-skjermbildet. Bygg-nummer leses fra `eas build:list` eller App Store Connect, aldri fra hukommelse. Tidligere rad (før #47/#48): ⚠️ Raden sa tidligere «7 av ~15» — den var ført fra hukommelse og manglet **tre** test-bygg 17.–18.08 (`9d7d869f`, `dca69ffe`, `9942f178`). Samme feilklasse som nummererings-rettelsen 15.07. **Regel: tellingen leses fra `eas build:list`, aldri fra denne raden.** · **#46 (`5605775d`, 28.08, production, finished, 5m27s → TestFlight)** — første bygg etter prod-releasen `5dcdeb58`: H8-tegningsvelger, H1 HMS-behandling fra mobil, annoterings-JPEG (var 3,4 MB PNG — pilot-blokkeren), D3 aktivitetsfordeling i «Mine timer», D4 slettepropagering, og opprett-frysen (fire runder: `a29f89b2` → `df86b817` → `d4a76020` → `28e55ed5`; den fjerde traff fordi premisset «Fabric rendrer `<Modal>` inline» ble motbevist av en grabber i skjermbildet). Git ref viste `5605775*` — asterisken var én ucommittet docs-fil, ingen effekt på bundelen. Historikk under: | **#43** (`6d9a7c91`, 08.08, production) · **#44** (`9ee8242c`, 09.08, production) — begge før mobil-vinduet under. **17.–19.08, fem bygg på tre dager, alle for å jage samme frys:** `c88e160f` (17.08, test, **errored** — CocoaPods CDN 429, EAS-infra, *«does not count towards usage»*) · `1bfd3b53` (17.08, test, finished — dev-login 401, `EXPO_PUBLIC_DEV_LOGIN_SECRET` manglet i EAS) · `4c06948` (18.08, test) · `30825449` (19.08 13:23, test) · `0d9550cd` (19.08 16:54, test) · **#45 (`d2d25b03`, `8fdd82bc`, 19.08 19:38, production, finished, 6m49s → TestFlight)** — frys-fiks (modal-livssyklus under Fabric), lokasjonsvelger m/ortofoto + pin-treff, bilde-URL-fiks, OppgaveModal krasj-guard, georef-punkter skjult, dokumentflyt-auto-utledning (`templates`→`maler`, brutt siden 06.03), værsnapshot, `bildeNr` ved opptak, arkiv-PDF fase 1, `harAktivLocation`. **Lærdom: fire av byggene gikk til feilsøking, ikke verifisering** — se § FØR HVERT BYGG (env-diff) og § transient CocoaPods 429 |
| Juli 2026 | 5 av ~15 (**~10 igjen, reset 1. aug**; #37-#40 bekreftet mot `eas build:list` 15.07, #41 lagt til 31.07) | #37 (`496b6a63`, `bc744f82`, 01.07, production, finished) — mobil-MS + F-G. #38 (`a61b924a`, `d1b96cd5`, 11.07→13.07, production, finished) — F4-serien (identitetsforsoning + attestering-deadlock + synk-robusthet). #39 (`47c22b1a`, `cd3efcb5`, 13.07→14.07, production, finished) — S-A tombstone-klient + del 6 (F-b/F-e/F-f/F-g) + footer. #40 (`15a47804`, `43299d03`, 15.07, production, finished) — timer F2/F3/F5 (byggeplass per rad + matpause-bærer) + edge #1 → TestFlight. **#41 (fingerprint `593d25c`, `88ce430`, 31.07, TEST-profil, internal distribution, finished, 5m18s)** — mobil-arbeid på develop: P4a iOS-modal + KB2-opprett-flyt-fiks + M4 Avbryt-sweep + M1-M3 detalj-redesign + mobil-typecheck-grønn + PSI-navnefiks → «SiteDoc TEST» mot api-test for **enhet-verifisering** (IKKE TestFlight/prod). Bygg-nr verifiseres mot `eas build:list` ved neste anledning |

> ⚠️ **Nummererings-rettelse 2026-07-15:** raden over kalte tidligere `47c22b1a`/`cd3efcb5` for «#38» — `eas build:list` sier at det er **#39**, og det ekte #38 (`a61b924a`/`d1b96cd5`, F4-serien) var aldri logget. Derfor viste telleren 2 der fasit var 3. **Regel:** bygg-nummer leses fra `eas build:list`-feltet «Build number», aldri fra hukommelse eller antatt rekkefølge — build-ID og bygg-nummer er to forskjellige ting.
>
> ⚠️ **Submit-felle (#40, 2026-07-15):** `eas build` autoIncrement teller mot **EAS' egne** byggrecords, ikke App Store Connect. Ligger det et bygg-nummer i ASC som EAS ikke kjenner, kolliderer submit: «Build number N for app version X has already been used» — feiler raskt (~400 ms) på «Creating Build Upload», IKKE en outage-timeout selv om statusbanneret sier «High submission times». Bygget er intakt ved slik feil; en ny submit koster ingen byggkvote. Sjekk ASC → Builds → iOS (ikke TestFlight-gruppevisningen, som skjuler uprosesserte bygg) før du vurderer rebuild.

**#38-merknad:** bygget fra **`SiteDoc-develop`** (ikke SiteDoc-deploy — deploy-worktreet mangler `node_modules`, som ga prompt-flom + `expo-modules-autolinking`-feil; lærdom: EAS-bygg må kjøres fra et worktree med installerte deps). `cd3efcb5` == main-innhold (prod-server deployet samme kode via `f888fecc` 13.07). Sveipet inn hele develop-batchen (inkl. evt. tidligere køede ②/③ hvis merget før `cd3efcb5`). **Neste batch (kø):** det som lander på develop ETTER `cd3efcb5`. Fyres samlet ved neste TestFlight-leveranse (kvote-bevisst).

## Profiler (`apps/mobile/eas.json`)

| Profil | `EXPO_PUBLIC_API_URL` | Bruk |
|--------|----------------------|------|
| `development` | api.sitedoc.no (prod) | dev-client |
| `preview` | api.sitedoc.no (prod) | intern prod-preview |
| **`test`** | **api-test.sitedoc.no** | **enhet-verifisering MOT TEST før prod** (lagt til 2026-06-12) |
| `production` | api.sitedoc.no (prod) | TestFlight prod-release |

> ⚠️ **Standard-profilene peker på PROD.** For å verifisere en feature som ligger på
> develop/test (ikke prod ennå), MÅ du bygge med `test`-profilen — ellers snakker appen med
> prod der feature-endepunktene ikke finnes, og du tester ingenting. Test-først-prinsippet
> gjelder også på mobil.

**Env-presedens:** Hvis en variabel er definert i både build-profilens `env` OG et EAS-hostet
«environment», **vinner build-profilens verdi**. (EAS skriver «Resolved 'preview' environment»
selv for test-profilen — det er ufarlig, override-noten bekrefter at test-verdien brukes.)

> **Microsoft-innlogging (mobil):** `EXPO_PUBLIC_MICROSOFT_CLIENT_ID` = `234ca0e0-afd1-48e3-9736-b904d4b5a008`
> (dedikert Entra public-client «SiteDoc Mobile») på alle fire profiler. Var `"disabled"` til 2026-06-26 →
> mobil-MS feilet for alle (knappen vist, men client-id ugyldig). Client-id er offentlig (ikke secret).
> MS-knappen skjules automatisk hvis verdien er `""`/`"disabled"` (`erMicrosoftKonfigurert`). Flyt =
> authorization code + PKCE. Krever Azure-oppsett (redirect `sitedoc://auth`, public client flows,
> Graph-scopes) — se [infrastruktur.md § Auth-konfigurasjon](infrastruktur.md). Mobil-MS virker først
> etter et **nytt EAS-bygg** (env bakes inn ved byggetid); production-bygg lages fra `main`.

## Apple-auth — KRITISK: bruk API-nøkkel, ikke passord

**2FA-fellen:** Med tofaktor (som alle utvikler-kontoer har) gir Apple-ID + passord-flyten
(fastlane, som EAS bruker) meldingen **«Invalid username and password combination» selv når
passordet er HELT riktig.** Det er ikke passordet — fastlane håndterer ikke 2FA i denne flyten.
**Ikke kast bort tid på passordet. App-spesifikt passord hjelper ofte heller ikke.**

**Løsningen — App Store Connect API-nøkkel (ingen passord, ingen 2FA):**

1. **Generer nøkkel:** appstoreconnect.apple.com → **Users and Access** → fanen
   **Integrations** (eller **Keys**) → **App Store Connect API** → **Generate API Key** →
   rolle **App Manager** → Generate.
2. **Last ned `.p8`-fila** — kan **KUN lastes ned én gang**. Lagre den trygt
   (f.eks. `~/Downloads/AuthKey_XXXX.p8` → flytt til et fast sted).
3. Noter **Key ID** (ved nøkkelen) + **Issuer ID** (øverst på Keys-siden).

**Bruk via miljøvariabler** (gjelder KUN den terminal-økta du setter dem i):
```bash
export EXPO_ASC_API_KEY_PATH="$HOME/sti/til/AuthKey_DINKEY.p8"
export EXPO_ASC_KEY_ID="DIN_KEY_ID"
export EXPO_ASC_ISSUER_ID="DIN_ISSUER_ID"
export EXPO_APPLE_TEAM_ID="WVFPRZ8T98"
export EXPO_APPLE_TEAM_TYPE="INDIVIDUAL"
```
Når disse er satt, autentiserer EAS med nøkkelen. Tegn på at det funker: linja
*«Skipping capability identifier syncing because the current Apple authentication session is
not using Cookies (username/password)»* — da brukes API-nøkkelen.

> 🔴 **IKKE legg `EXPO_APPLE_TEAM_ID`/`EXPO_APPLE_TEAM_TYPE` i `~/.zshrc` (lærdom 43→44, gjentatt 2026-08-16).**
> EAS har credentials lagret på serveren («Using remote iOS credentials (Expo server)»), og de
> eksplisitte variablene **overstyrer** dem. Bygg 43 feilet to ganger på dette: først
> `Invalid Apple Team Type: INDIVIDUALexport` (manglende linjeskift mellom to `export`-linjer i
> `.zshrc:17`), deretter Apple 403 «This provider does not exist» da de nå korrekt parsede
> variablene ble sendt i stedet for EAS' lagrede. Bygg 44 gikk gjennom **uten** dem.
>
> Samme feil traff igjen 2026-08-16 fordi denne seksjonen anbefalte `.zshrc`-veien mens
> [STATUS-AKTUELT.md](STATUS-AKTUELT.md) dokumenterte at den feilet. **Verdien `INDIVIDUAL` er
> riktig — problemet er at variabelen settes i det hele tatt.**
>
> Trenger du dem for en engangs-operasjon, sett dem i den ene terminal-økta (blokka over), aldri
> permanent. Wrapper-veien under (`.env.eas.local` + `eas-build.sh`) har samme risiko og skal kun
> brukes hvis EAS' lagrede credentials mangler.

### 🟡 Transient: «Install pods» feiler med CocoaPods CDN 429 (2026-08-16)

Symptom i CLI: `iOS build failed: Unknown error. See logs of the Install pods build phase`.
I loggen står den ekte årsaken:

```
[!] CDN: trunk URL couldn't be downloaded: https://raw.githubusercontent.com/CocoaPods/Specs/.../libwebp.podspec.json
    Response: 429 429: Too Many Requests
pod install exited with non-zero code: 1
```

CocoaPods' CDN faller tilbake til `raw.githubusercontent.com`, og GitHub rate-limiter.
**Ikke en feil i repoet — ikke feilsøk `Podfile.lock`, native deps eller fingerprint.**
Bare fyr på nytt; er grensen fortsatt varm, vent ~20 min.

⚠️ **Kvote:** EAS merker slike bygg «This build does not count towards your EAS Build usage»
— sjekk banneret øverst på bygg-siden før du fører det i bygg-loggen. Et bygg som feiler i
EAS' egen infrastruktur koster ingenting.

**Gjør det permanent** (slipp å sette env hver gang):
- ⚠️ Se advarselen over før du gjør dette — de to `EXPO_APPLE_*`-linjene skal IKKE inn i `~/.zshrc`.
- Renest: legg nøkkelen i `eas.json` (`ascApiKeyPath` / `ascApiKeyId` / `ascApiKeyIssuerId`),
  eller lagre via `eas credentials`.

## Lagrede credentials (gjenbrukes automatisk — ligger på EAS)

| Credential | Verdi | Merknad |
|-----------|-------|---------|
| Bundle ID | `com.kemyrhau.sitedoc` | |
| Apple Team | `WVFPRZ8T98` (Kenneth Myrhaug, **Individual**) | |
| Distribusjons-sertifikat | Cert ID `7YWA2DMGT2` | utløper 2027-03-06 |
| Provisioning-profil | aktiv | ad-hoc, knyttet til registrerte enheter |

Disse spør EAS om å **gjenbruke** ved hvert bygg → svar `Y`. Apple begrenser antall
sertifikater, så ALLTID gjenbruk, aldri lag nytt uten grunn.

## Enhet-registrering (intern/ad-hoc distribusjon)

`distribution: internal` krever at enhetens **UDID** ligger i provisioning-profilen. Første gang:
`eas build` spør «register devices now?» → `Y` → velg **Website** → den gir URL + QR.
På iPhone-en du skal teste på: skann/åpne → last ned profil → **Innstillinger → Generelt →
VPN og enhetsadministrasjon → installer**. Velg så enheten i terminalen (`◉` + Enter).

Registrert enhet (2026-06-12): iPhone `00008140-000A40280EFB001C`.
Ny enhet senere = bare gjenta registreringen for den.

## Bygg-kommando

```bash
cd apps/mobile && eas build --platform ios --profile test
```
- «Do you want to log in to your Apple account?» → **`n`** (env-nøkkelen brukes).
- Maser den om passord likevel → env-variablene mangler i økta. Sett dem, ev. legg til
  `--non-interactive` for å tvinge nøkkel-veien (feiler tydelig i stedet for å spørre).

Bygget legges i kø (~15–30 min) → du får en build-URL. Når ferdig: installer på enhet
(intern distribusjon-lenke), eller `eas submit --platform ios --latest` til TestFlight.

## Automatisert bygg (.env + wrapper) — slipp å sette env hver gang

For å unngå å eksportere ASC-nøkkel-variablene manuelt i hvert nytt terminalvindu finnes en
wrapper: **`apps/mobile/eas-build.sh`**.

1. **Opprett `apps/mobile/.env.eas.local`** (én gang) med de fem credential-variablene:
   ```bash
   EXPO_ASC_API_KEY_PATH=/Users/<bruker>/sti/AuthKey_DINKEY.p8
   EXPO_ASC_KEY_ID=DIN_KEY_ID
   EXPO_ASC_ISSUER_ID=DIN_ISSUER_ID
   EXPO_APPLE_TEAM_ID=WVFPRZ8T98
   EXPO_APPLE_TEAM_TYPE=INDIVIDUAL
   ```

   > 🔴 **Fila er gitignorert og finnes KUN i worktreet du opprettet den i.** Bytter du
   > arbeidstre — eller rydder et — stopper wrapperen med «Fant ikke .env.eas.local».
   > Skjedde 2026-08-23.
   >
   > **Kanonisk env-filkart (hvor `.p8` og de fem variablene bor, og hva som ikke kan
   > gjenopprettes): [infrastruktur.md § Miljøvariabler](infrastruktur.md).** Duplisér
   > ikke kartet hit — én kilde.
2. **Kjør wrapperen:**
   ```bash
   cd apps/mobile && ./eas-build.sh          # profil "test" (default)
   ./eas-build.sh preview                     # annen profil
   ```
   Scriptet `source`-er `.env.eas.local` (`set -a` → env eksporteres) og kjører
   `eas build --platform ios --profile <profil>`. Apple-login-prompt → API-nøkkelen brukes
   automatisk (svar `n` om den spør).

> 🔒 **`.env.eas.local` committes ALDRI** — den inneholder Apple-credentials. Den er git-ignorert
> både av rot-`.gitignore` (`.env.*.local`) og eksplisitt av `apps/mobile/.gitignore`. Verifisér
> ved tvil: `git check-ignore -v apps/mobile/.env.eas.local` skal returnere en treff-linje.

## App variants — test + prod side om side (implementert 2026-06-12)

**Problem (oppdaget 2026-06-12):** Test-bygget (Expo intern distribusjon, mot api-test) og
prod-bygget (TestFlight, mot prod) har **samme bundle-ID** (`com.kemyrhau.sitedoc`). iOS tillater
ikke to apper med samme ID samtidig → å installere den ene erstatter den andre. Du må slette/
reinstallere for å bytte. Tungvint.

**Løsning — gi test-bygget eget bundle-ID + navn** så de sameksisterer:

1. **`app.json` beholdes som statisk base** + ny **`apps/mobile/app.config.js`** (dynamisk config
   som utvider basen via `config`-parameteren Expo sender inn, og overstyrer KUN på `APP_VARIANT`):
   ```js
   module.exports = ({ config }) => {
     const erTest = process.env.APP_VARIANT === "test";
     return {
       ...config,
       name: erTest ? "SiteDoc TEST" : config.name,
       ios: {
         ...config.ios,
         bundleIdentifier: erTest ? "com.kemyrhau.sitedoc.test" : config.ios.bundleIdentifier,
       },
     };
   };
   ```
   Kun `name` + `ios.bundleIdentifier` er betinget — alt annet arves fra `app.json` (ingen
   duplisering).
2. **`eas.json`** — `"APP_VARIANT": "test"` ligger i `test`-profilens `env`-blokk.
3. **Bygg på nytt** med `test`-profilen. Det nye bundle-ID-et (`...sitedoc.test`) trenger ny
   provisioning-profil — men **API-nøkkelen ordner det uten passord** (registrerer ID + lager
   ad-hoc-profil med den allerede registrerte enheten).

Resultat: «SiteDoc TEST» installeres som **egen app** ved siden av prod-«SiteDoc». Ingen bytting.

> ⚠️ **`scheme` ("sitedoc") og `android.package` holdes BEVISST DELT.** `auth.ts:84` hardkoder
> `makeRedirectUri({ scheme: "sitedoc" })`, så å gjøre scheme betinget ville brutt test-OAuth.
> Full scheme-separasjon (app.json + `auth.ts:84` + Google `sitedoc-test://`-registrering) er en
> egen senere oppfølger — se [BACKLOG.md](BACKLOG.md). Praktisk konsekvens nå: ikke kjør OAuth i
> begge apper «samtidig» (iOS-udefinert hvilken app som fanger redirect på delt scheme).
> Eget test-ikon (lettere å skille på hjemskjerm) er valgfritt, ikke gjort nå.

> 🔴 **Google-innlogging virker IKKE i test-bygget — og det er forventet (verifisert 2026-08-17).**
> `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` er den samme i test- og prod-profilen, men en Google
> **iOS**-OAuth-klient er bundet til **én** bundle-id. Klienten er registrert for
> `com.kemyrhau.sitedoc`, så forespørsler fra test-appens `com.kemyrhau.sitedoc.test` avvises —
> appen har en identitet klienten ikke kjenner. Delt `scheme` (noten over) løser redirect-veien,
> ikke klient-bindingen.
>
> **Innloggingsveien i test-bygget er dev-login**, ikke Google. Se
> [dev-login-agent.md](dev-login-agent.md) — husk at `EXPO_PUBLIC_DEV_LOGIN_SECRET` må ligge i
> EAS' `preview`-environment, ellers får du 401 `DEV_LOGIN_SECRET_MANGLER_ELLER_FEIL`.
>
> **Vil man ha Google i test likevel** (egen oppfølger, ikke gjort): ny iOS-OAuth-klient i Google
> Cloud Console for `com.kemyrhau.sitedoc.test` (additivt — prod-klienten røres ikke) ·
> `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` overstyres i test-profilen (klient-IDer er ikke hemmelige,
> så `eas.json` er greit) · URL scheme (reversed client ID) for test-varianten i `app.config` ·
> nytt bygg. Koster en Console-runde + ett bygg for en vei dev-login allerede dekker.

## Fallgruver (lærdom 2026-06-12)

- **«403 … A required agreement is missing or has expired» (2026-12-09)** — Apple-avtalen er ikke godtatt. Godta Apple Developer Program License Agreement på developer.apple.com/account; ny «Paid Apps Agreement» godtas under App Store Connect → Business → Agreements («View and Agree to Terms»). Gjøres av Kenneth.
- **«Failed to upload the project tarball» stopper på 128 KB + «Failed to upload metadata … 400» (2026-12-09)** — arkivet var for stort (målt 1,9 GB). EAS leser bare `.gitignore`, ikke `.git/info/exclude`, så agentenes `.claude/worktrees/` ble pakket med. Rettet i `.gitignore` (`0b5074b6`, og `.claude/launch.json` i `de20d69b`). Mål arkivet uten opplasting og uten kvote: `eas build:inspect -p ios -e production -s archive -o <tom mappe>`.
- **«Invalid username and password» = 2FA, ikke feil passord.** Bruk API-nøkkel.
- **Env-variabler er økt-spesifikke** — borte i nytt terminalvindu.
- **Eksisterende API-nøkkels `.p8` kan ikke lastes ned på nytt** — generer en ny om du mangler den.
- **`eas-cli` utdatert** → `npm install -g eas-cli`. Eldre CLI tilbyr API-nøkkel kun for *submit*,
  ikke build — env-variabel-veien fungerer uansett.
- **Apple-login er «optional», MEN intern distribusjon krever credential-tilgang** (API-nøkkel
  eller passord) for å lage/oppdatere ad-hoc-profilen med enheten.
- **Lokale iOS-bygg (`eas build --local`) er BLINDVEI i dette pnpm-monorepoet (lærdom 2026-06-26 → 2026-07-01).**
  Symptomet starter som `Cannot find module 'babel-preset-expo'`: babel resolver preset-strenger via
  node-resolusjon fra `babel.config.js` (apps/mobile), IKKE via Metros `nodeModulesPaths`; preset-en er
  kun transitiv under `expo` → ikke symlinket i `apps/mobile/node_modules` (sky-EAS har annen hoisting →
  virker der). **`babel-preset-expo`-fiksen** (direkte devDep `~54.0.10` + `require.resolve` i
  `babel.config.js`, committet `458bc674`) løser **den ene** feilen — men lokale bygg **kaskader videre**:
  neste feil er `@babel/plugin-transform-react-jsx`, deretter ~20 andre transitivt-hoistede pakker babel/
  Metro ikke finner lokalt. Dette er **klassefeilen** ved lokal pnpm-hoisting, ikke enkeltpakker. Ekte
  klasse-fiks ville vært `.npmrc node-linker=hoisted` (flat node_modules som npm) — men **uverifisert mot
  sky-bygget** og en install-topologi-hammer som treffer hele workspacet. **Konklusjon: bruk SKY-bygg for
  iOS.** Ikke jag lokale bygg videre — hver ny «fant ikke modul X» er samme klasse. (`babel-preset-expo`-
  fiksen beholdes uansett — den er riktig for sky + dev og ufarlig.)

## OTA-oppdateringer (expo-updates) — JS-fikser uten nytt bygg

**Oppsett levert på branch `feat/expo-updates` (`app.config.js`, `apps/mobile/eas.json`,
`VersjonsFooter.tsx`, 2026-09-03).**

✅ **I DRIFT fra 2026-09-04.** Første `eas update` publisert til kanal `production`,
runtime `1`, commit `cdb53296` — verifisert på Kenneths iPhone mot bygg 54: EXIF-opptakstid
på galleribilder og lesbar endringslogg kom fram uten nytt bygg. **Sløyfen kode → telefon
tar nå minutter og koster null byggkvote.**

**Hvorfor:** 3. september kostet fem rene JavaScript-funn tre av ~15 månedlige iOS-bygg. Ingen
av dem trengte en ny binær — de trengte bare en vei til telefonen. `expo-updates` er den veien:
en publisert JS-bundel byttes ved neste oppstart, uten TestFlight-runde, også for testerne.

### Appen varsler selv om ny versjon (ota-varsel 2026-11-03)

Før dette ble en ny OTA lastet ned i stillhet og tatt i bruk først ved neste *kalde* oppstart —
brukeren måtte starte appen to ganger og fikk aldri vite at den var oppdatert. Nå
(`apps/mobile/src/providers/OtaProvider.tsx`, ingen endring i `app.config.js` eller `runtimeVersion`):

- **Sjekk:** ved oppstart og hver gang appen kommer i forgrunnen, høyst én gang per 5 min og kun på
  nett. Ny versjon lastes ned i bakgrunnen.
- **Det brukeren ser:** når nedlastingen er ferdig, en blå linje nederst i appen, under fanelinja:
  **«Ny versjon er klar · Oppdater»**. Et trykk tar den nye versjonen i bruk med én gang
  (`reloadAsync()`). Appen bytter **aldri** versjon uten trykket — pågående utfylling går ikke tapt.
  Ingen lukk-knapp; linja forsvinner når den nye versjonen kjører.
- **Under Mer** (versjonslinja): «Oppdatert» + lenken «Se etter oppdatering» / «Ser etter
  oppdatering …» / «Laster ned ny versjon …» / «Ny versjon klar – trykk for å oppdatere» /
  «Frakoblet – ser etter oppdatering når du er på nett». Ingen feilmeldinger — feil svelges stille.
- **Dev / Expo Go** (`Updates.isEnabled === false`): ingenting vises.

For testeren betyr det: etter `eas update` åpner man appen (eller henter den fram fra bakgrunnen),
venter til linja kommer, og trykker «Oppdater». Hashen under Mer bekrefter at den nye bundelen kjører.

### 🔴 OTA-logg — hva som ligger på telefonen NÅ (cowork vedlikeholder)

**Regelen, samme som for bygg: LES, ikke regn ut.** Sannhetskilden er
`eas update:list --branch production`. Denne tabellen er en logg over hva som ble sendt og
hvorfor — den erstatter ikke kommandoen.

> ⚠️ **Hvorfor denne tabellen finnes (Kenneth 2026-09-06):** cowork sa «bygg 51» da fasit var
> **54**, og påstanden kom fra hukommelse i stedet for fra bygg-loggen ti linjer unna. Samtidig
> fantes det **ingen** logg over OTA-publiseringer i det hele tatt — så etter at OTA ble
> hovedveien til telefonen 04.09, var det ingen som kunne svare på hva testerne faktisk kjørte.
>
> **Kenneths poeng, som gjelder bredere enn denne tabellen:** *«hver gang cowork oppdaterer sine
> egne feil fra forrige compact, så glemmer cowork å fortsette oppdatering av egne filer.»*
> Vedlikehold er ikke en opprydding etter compact — det er en løpende plikt.

| Dato | Runtime | Commit | Kanal | Innhold |
|---|---|---|---|---|
| **2026-12-03** | `1` | **`8ec92880`** | **test** | ✅ **GJELDENDE PÅ TEST.** Update group `6daa70b0-b24f-412d-8a49-4b82aadbb03e`, iOS update `01a23ded-e293-7f92-96aa-da6304e50b42`. Publisert etter test-deploy (api-test `/version` `8ec92880`, bygget 22:53 +01:00). Mobil-JS: R33-S byggeplass-arv, R33-P sendt dag ved Start/Slutt dag, R33-L retur hele dagen. |
| **2026-12-03** | `1` | **`06f3b919`** | **test** | Erstattet av `8ec92880` samme dag. Update group `8d26c4de-1a0b-4eb4-8df4-0a65d6519062`, iOS update `01a23cfa-4968-772a-bc3b-bc8ef7695abd`. Publisert etter test-deploy (api-test `/version` `06f3b919`, bygget 18:27 +01). Ingen migreringer. Innhold: M8, P0, M2+M1, R33-H (Hjem), R33-F (forklaringslinje), R33-T (tastatur/trykk, lønnsart, tillegg, reise A, beskrivelse pr. arbeidsoppgave), R33-A (arv mellom kort). ⚪ Telefon ikke verifisert: Mer skal vise `06f3b919` |
| **2026-11-17** | `1` | **`2319102e`** | **production** | ✅ **GJELDENDE I PROD.** Update group `b8cb9575-7911-45cf-8ed5-d02afaa988ef`. Release-commit på `main` = develop `59606595`; publisert etter prod-deploy (api `/version` `2319102e`). Mobil-JS (`apps/mobile`) uendret siden forrige prod-OTA `ac933d8b`; bærer bare tillegg i `@sitedoc/shared` (i18n-nøkler, tred, Timer-utils). 3D på telefon går via web-deployen. Kenneth bekreftet gjennomført 2026-11-17. Erstatter `ac933d8b` |
| **2026-11-16** | `1` | **`d7dfcce8`** | **test** | Erstattet av `06f3b919`. Update group `8e663eee-445f-4ffd-bb0b-106b3c70cd55`, iOS update `01a1e1c3-0be7-70e0-b4a3-09b86a60c9ff`. Bærer (24): én beskrivelse og ett sett maskin/varer pr. prosjektkort; nattevakt = to datokort. Ikke verifisert på telefon ennå. |
| **2026-11-15** | `1` | **`8f9fdb86`** | **test** | Erstattet av `d7dfcce8` 2026-11-16. Update group `34967725-b1e2-45f5-9846-ef6fd9dd2efa`, iOS update `01a1e172-9725-7e69-8e4f-ab54692fa75d`. Bærer (18)–(23): prosjektvelger, gjestevern, byggeplassvalg husket, gjenåpne på kortskjerm. Verifisert på telefon (Mer viser `8f9fdb86 · OTA 01a1e017`). |
| **2026-11-14 ~14:xx** | `1` | **`d4ecb9e3`** | **test** | Erstattet (siste test-OTA `8f9fdb86`). iOS update `01a1da4…` (full id og update group ikke meldt). API/web på test er `d4ecb9e3` (`/version` byggTid 14:11). Migrering `20261113120000_tillegg_utlegg_byggeplass_eco` (db-timer) kjørt med deploy-test.sh. Innhold: pausen etter 4 arbeidstimer, én pause pr. dag (merge `9bb79f37`), terskelen måles på arbeid + reise (`3a206848`), spørsmål ved innsending over 5,5 t uten pause (`99e556aa`). Web verifisert lokalt 14.11 med Kenneths eksempel 1 og 2. ✅ Sett på Kenneths telefon 2026-11-14: Mer viser `d4ecb9e3 · OTA 01a1da4 · 2026-11-14` |
| **2026-11-13 ~kveld** | `1` | **`e765dcb5`** | **test** | Erstattet av `d4ecb9e3`. Update group `8bb125dc-745d-4dac-9166-bba87cb1cf5e`, iOS update `01a1d5c9-e6c1-7815-a234-62772b85fd72`. Utkast for prosjektkort (`1499458a`) + telefontest 13.11 funn 3/4/9 + B-9 (`e5aea2f4`) + F1 utlegg følger sedelen (`98bb4887`). Ren JS |
| **2026-11-13 ~08:xx** | `1` | **`e441b5b1`** | **test** | Erstattet (utkast-OTA av `665806e2` 13.11, update group ikke registrert; deretter `e765dcb5`). Update group `2905ac6c-5367-40bc-9951-1da9c939488c`, iOS update `01a1d452-6bab-7ce8-9fc8-728d1f2817b3`. Ren commit (ingen `*`). API/web på test er `e441b5b1` (`/version` byggTid 08:49). Innhold: Timer mobil del 1–5 (V21-forslag i prosjektkort, «Ukjent prosjekt», SD-nummer bort, overtid med fra–til, glemt dag), dagsoversikt i radform (merge `cdafad72`), tillegg/utlegg i Bekreft dag + HjelpIkon (merge `3b9e7d0d`). ✅ Sett på Kenneths telefon 2026-11-13: Mer viser `e441b5b1 · OTA 01a1d45 · 2026-11-13`. Funksjonstest pågår. Erstatter `8f05a30d` (OTA `01a1ccc`, ikke ført i denne tabellen) |
| **2026-11-13 ~22:xx** | `1` | **`6088d33b`** | **test** | Erstattet. iOS update `01a1d6e…` (full id og update group ikke meldt). Innhold: Timer telefontest A/B (merge `9bac6caf`) + plan A konflikt løst på web beholder usendte linjer (merge `7b43b592`). ✅ Sett på Kenneths telefon 2026-11-13: Mer viser `6088d33b · OTA 01a1d6e · 2026-11-13`. Telefontest samme kveld ga funn 1–3 (Til frem i tid, ramme 07:00, konflikt-sedel skjult) → ordre Redesign. Erstatter `e441b5b1` (OTA `01a1d45`) |
| **2026-11-06 ~18:xx** | `1` | **`9e045f19`** ⚠️`*` | **test** | Erstattet av `06f3b919`. Update group `a8649410-382e-4844-afef-d4cb659b9ce8`, iOS update `01a1b1e2-ace2-7a00-99a9-540dbc3bd107`. `*` = usporet `.claude/launch.json`. Bare mobil-JS; API/web på test er fortsatt `12350665`. Ingen migrering. Innhold: ORDRE 24 — zoom holder seg ved trykk + «Bruk min posisjon» (merge `d15842ac`); ORDRE 25 — sendt sjekkliste åpner tegningen read-only (merge `f79edc53`). ✅ Verifisert på telefon 06.11 (Kenneth: «Alt virker»): Mer viser `9e045f19 · OTA 01a1b1e`, «Bruk min posisjon» ved Lagre, låsetekst ved sendt dokument. Erstatter `12350665` |
| **2026-11-06 ~17:xx** | `1` | **`12350665`** ⚠️`*` | **test** | Erstattet av `9e045f19`. Update group `1be02cb3-da59-4691-a374-52f3d28ed8f6`, iOS update `01a1b1ba-4ec1-783b-a627-bad11fddda82`. `*` = usporet `.claude/launch.json`. API/web på test er `12350665` (`/version` byggTid 17:04). Innhold: ORDRE 19–23 — felles lokasjonsvelger i oppgave/sjekkliste med GPS-/sist-brukt-forslag, tegnings- og byggeplassvakt (løse tegninger godtas, markører på «Kart»-tegninger), låsetekst i tegningsmodal for sendt oppgave, blå «du er her»-prikk på georefererte tegninger. ⚪ Telefon ikke verifisert: Mer skal vise `12350665 · OTA 01a1b1b`. |
| **2026-11-06** | `1` | **`d338d021`** ⚠️`*` | **test** | Erstattet av `12350665`. Update group `c8096601-73a7-4b1d-814b-e2eef48cda70`, iOS update `01a1b081-0a4e-77e3-a1a9-706078c4fc25`. `*` = usporet `.claude/launch.json`. Innhold: byggeplass-linjen i rad-dialogen viser arvet byggeplass «Navn (fra dagskortet)» / «Ingen byggeplass» + testhull M9–M11 (merge `1e62b352`). Bare mobil-JS; API/web på test er fortsatt `a9bdbbc3`. Ingen migrering. ✅ Verifisert på telefon 06.11: dialogen viser «Byggeplass: Ingen byggeplass» på dag uten byggeplass. Erstatter `a9bdbbc3` |
| **2026-11-06** | `1` | **`a9bdbbc3`** ⚠️`*` | **test** | Erstattet av `d338d021`. Update group `c8de449e-b0f8-4e29-a4fa-76854c07bdc8`, iOS update `01a1b019-57ce-7fbb-b6ed-065d89c5ea9a`. `*` = usporet `.claude/launch.json`. API/web på test er `a9bdbbc3` (`/version` byggTid 09:18). Innhold: Prosjektkort L3 — vareforbruk fra kortet, tastatur i raddialogene, prosjektlås + tom-tekst, avviste linjer (merge `3fddd96d`); «+» rett til timer-raden, `ny.tsx` fjernet (merge `7919e605`). Ingen migrering. ✅ Verifisert på telefon 06.11 (Kenneth): «+» → prosjektliste med GPS-forslag forhåndsvalgt → «Legg til timer-rad» med dato og forhåndsutfylt lønnsart/aktivitet; prosjektkortet «ser bra ut». Erstatter `217b2ce2` |
| **2026-11-06** | `1` | **`217b2ce2`** ⚠️`*` | **test** | Erstattet av `a9bdbbc3`. Update group `c9274de7-2f49-4494-8fc0-7481c27adcf2`, iOS update `01a1ae35-553c-7ecc-a7c3-231222fb0a5d`. `*` = usporet `.claude/launch.json`. Innhold: Prosjektkort L2 (`5e6dd1a0`, merge `8a175724`) — samleside og kortskjerm i prosjektkort-modus. API på test er `5d5ecd95` (L1), som bærer modus og `hentMineForDato`. Ingen ny API-kode og ingen migrering. ✅ Verifisert på telefon 06.11: Mer viser `217b2ce2 · OTA 01a1ae3 · 2026-11-06`, «Oppdatert». Prosjektkort-visningen er ikke sett ennå. Erstatter `2f7b8819` |
| **2026-11-04 ~22:xx** | `1` | **`2f7b8819`** ⚠️`*` | **test** | Erstattet av `217b2ce2`. Update group `05b576a7-cddd-44d1-bc74-ea36af04d5a6`, iOS update `01a1a88b-7eda-79de-a8cb-611fb1588592`. Fyrt etter API-deploy til test `2f7b8819` (`/version` byggTid 22:17). Innhold: timer «ikke ansatt»/«mangler lønnsart» får riktig melding ved Slutt dag (`76a1a210`, merge `da85ed84`), M-pakke mobil (`f00784fc`). `*` = urørt `.claude/launch.json`. ⏳ Venter på verifisering på telefon. |
| **2026-11-04 ~04:xx** | `1` | **`8a11dae6`** ⚠️`*` | **test** | Erstattet av `2f7b8819`. Update group `0cf33212-40bf-4e84-9d86-70a89816bfad`, iOS update `01a1a48…` (fra Mer-linja). Innhold: flernivåsortering i oppgave-, sjekkliste-, innboks- og HMS-lista (`61004eb1`). ✅ Verifisert på telefon 04.11: Mer viser `8a11dae6 · OTA 01a1a48`, brikke «1 · Emne ↑», chip «Emne ↑ ×», hjelpelinja. |
| **2026-11-04 ~00:0x** | `1` | **`22fa324d`** ⚠️`*` | **test** | Erstattet av `8a11dae6`. Update group `78965b4d-b553-4d6a-b78f-0b7c07f9254e`, iOS update `01a1a3b7-6a10-767e-87f2-d89d7198e271`. Innhold: OTA-varsel («Ny versjon er klar · Oppdater» + status under Mer), HMS-filter, farge `sitedoc-primary`. Fyrt etter API-deploy til test `22fa324d` (HMS-feltene måtte ut først). Forrige test-OTA: `01a1a36c` (`50417247`, filter i listene, 2026-11-03, ikke ført her da). ✅ OTA-varselet verifisert på telefon 04.11 (linja vist, ett trykk oppdaterte). |
| **2026-11-05 ~15:xx** | `1` | **`3a992e94`** ⚠️`*` | **production** | ✅ **GJELDENDE I PROD.** Update group `47b8e6bb-32f1-4f0b-aecd-a3ea824a149e`, iOS update `01a1ac67-90c4-71a2-81dc-91c16608a470`. Publisert fra develop `3a992e94` = innholdet i release-merge `d13dbc9b` (api `/version` `d13dbc9b`, bygget 14:59Z). Ingen migreringer. `*` = usporet `.claude/launch.json`. Innhold: søkeinnganger, Timer «ikke ansatt»/«mangler lønnsart», metadata S/M, PDF-opprydding. ✅ Telefon verifisert 05.11: Mer viser `3a992e94` · OTA `01a1ac6`. Erstatter `d3bdaac9` |
| **2026-11-04 ~11:xx** | `1` | **`d3bdaac9`** ⚠️`*` | **production** | Erstattet av `3a992e94`. Update group `eb90ad61-b290-4a10-a546-2533c77b0a42`, iOS update `01a1a64a-e237-7747-af56-c612d0dcd75c`. Release-commit på `main`, innhold = develop `8a11dae6` (pluss én OTA-loggrad i docs). Publisert etter prod-deploy (api `/version` `d3bdaac9`, bygget 10:58Z). Ingen migreringer. Innhold: filter, flernivåsortering og emne i listene, HMS-filter, OTA-varsel, mobilsøk-MVP, firmagrense-fikser. ⚪ Telefon ikke verifisert: Mer skal vise `d3bdaac9`. Erstatter `0d99e11c` |
| **2026-11-03** | `1` | **`0d99e11c`** ⚠️`*` | **production** | Erstattet av `d3bdaac9`. Update group `c11cf61e-2f64-44bc-9e9a-1ec333434290`, iOS update `01a1a2c4-66cb-7af6-b4ac-457d64dabd51`. Release-commit på `main`, innhold = develop `63a3ef65`. `*` = usporet `.claude/launch.json` i hovedtreet, ikke kode. Publisert i samme runde som prod-deployen (api `/version` `0d99e11c`, bygget 18:27Z). Ingen migreringer. Telefonen er ikke verifisert ennå: Mer skal vise `0d99e11c`. **Hva testeren merker:** rund rød søppelbøtte i annotering sletter det valgte, Angre legger det tilbake · diagnoseloggen skrives bare i utviklingsmodus. Erstatter `4364a15f` |
| **2026-10-30** | `1` | **`4364a15f`** ⚠️`*` | **production** | ~~GJELDENDE I PROD~~ — erstattet av `0d99e11c` 2026-11-03. Update group `0e88a2eb-33ee-4956-a589-1d962a1f0a2f`, iOS update `01a18a2e…`. Release-commit på `main`, innhold = develop `90231db2`. `*` = usporet `.claude/launch.json` i hovedtreet, ikke kode. Publisert i samme runde som prod-deployen. Ingen migreringer. Telefonen er ikke verifisert ennå: Mer skal vise `4364a15f`. **Hva testeren merker:** KD11 lagres igjen · sannferdig melding ved avvist lagring («godkjent» bare på avsluttet rapport) · annotert bilde åpnes uten å bli svart · Hjem fryser ikke etter sjekkliste · redigerbare annoteringslag på mobil. ⚠️ Mellomliggende prod-OTA-er (bl.a. 22.10, `8c741180`) er ikke ført her. Sjekk `eas update:list --branch production`. Erstatter siste publisering før 30.10 |
| **2026-10-12 kveld** | `1` | **`56a9072a`** (innhold = `1e6cb861`) | **production** | ~~GJELDENDE I PROD~~ — erstattet (se over). **Verifisert på telefon** (Mer viste først `1e6cb861`, deretter `56a9072a`). ⚠️ **Publisert to ganger**: først fra `main` `1e6cb861`, deretter fra `develop` `56a9072a` fordi orkestrator ga publisering og `git checkout develop` i samme melding og begge ble kjørt. `git diff 56a9072a 1e6cb861` er tom → identisk kode; begge med `.env.production`, bundel målt til kun `https://api.sitedoc.no`. Server `main` `1e6cb861` (bygget 20:35Z), migrering `20261011120000_tegning_mobil_fil_url`. **Hva testeren merker:** startutsnitt i begge akser, ny visningsmodul (`tegning-webview-html.ts`), XSS-herding av inline-SVG. Lærdom: én kommando pr. melding ved OTA. Erstatter `83a8d53f` |
| **2026-10-10 kveld** | `1` | **`83a8d53f`** | **production** | ~~GJELDENDE I PROD~~ — erstattet 2026-10-12. **Verifisert på telefon** (Kenneth: telefonen viser `83a8d53f`). Publisert i samme runde som prod-deployen (`main` `83a8d53f`, bygget 19:35Z), etter tre additive migreringer. Bundel målt til kun `https://api.sitedoc.no`, ingen `.env` i hovedtreet. **Hva testeren merker:** timer følger valgt firma («Mitt firma»), sperre med forklaring når man ikke er ansatt · tegningsvisning (snap kun til synlige punkter, DWG-strek). Erstatter `64de37bd` |
| **2026-10-09 natt** | `1` | **`64de37bd`** | **production** | ~~GJELDENDE I PROD~~ — erstattet av `83a8d53f` 2026-10-10. **Verifisert på telefon** (Mer viser `64de37bd`). Publisert i samme runde som prod-deployen (`main` `64de37bd`, bygget 00:21Z), etter migreringene `20261008120000_tegningsserie` + `20261008130000_dwg_layout_kobling`. **Hva testeren merker:** V20-M (mobilen regner pause som web, låst visning viser matpause-bæreren) · 90°-lås, referanselinje og snap i måling. ⚠️ DWG retur 2 og snap-retur 1 er IKKE med. Erstatter `de1582ae` |
| **2026-10-08 ~ettermiddag** | `1` | **`de1582ae`** | **production** | ~~GJELDENDE I PROD~~ — erstattet av `64de37bd` 2026-10-09. OTA `01a11c3…`, **verifisert på telefon** (build 54, Mer viser `de1582ae`). Publisert i samme runde som prod-deployen (`main` `de1582ae`, bygget 15:38Z). Ingen migreringer. **Hva testeren merker:** måling i tegning (hint, langt trykk, verktøy, lupe, rediger figur) · zoom og verktøylinje på tegningssiden. ⚠️ 90°/snap og V20-M er IKKE med. Erstatter `ec35181d` |
| **2026-10-07 ~ettermiddag** | `1` | **`ec35181d`** | **production** | ~~GJELDENDE I PROD~~ — erstattet av `de1582ae` 2026-10-08. Update group `74576aa0-df23-4f0b-881f-ad384133a1a9` · iOS update `01a116c8-8480-7d12-b5bc-d3df23407d69`, **verifisert på telefon** (build 54). Publisert i samme runde som prod-deployen (`main` `ec35181d`, bygget 13:39Z). **Hva testeren merker:** «+ Oppgave» → tilbake fryser ikke lenger skjermen · flere oppgaver kan knyttes til samme felt |
| **2026-10-07 ~formiddag** | `1` | **`4f7998c7`** | **production** | ~~GJELDENDE I PROD~~ — erstattet av `ec35181d` samme dag. iOS update `01a1166…`, verifisert på telefon. Publisert i samme runde som prod-deployen (`main` `4f7998c7`, bygget 09:21Z). **Hva testeren merker:** matpausen bæres av raden (V20 én kilde) · «Venter» forsvinner når synken er ferdig, uten refokus |
| **2026-10-06 ~kveld** | `1` | **`7845e9e8`** | **production** | ~~GJELDENDE I PROD~~ — erstattet av `4f7998c7` 2026-10-07. iOS update `01a1130`, **verifisert på telefon** (build 54). **Publisert i samme runde som prod-deployen** (`main` `7845e9e8`, bygget 20:16Z) — bundel og server i takt. **Innhold:** timer-GPS lag 2 (reisespor) · V19/V19.9 overlapp PC↔mobil + versjonssjekk pr. rad · offline-lesing fase 2 + offline-liste oppgave/HMS · V17-A · V20 PK2 matpause · i18n-sveip · synk-fiks. ⚠️ `fix/sync-status-visning` (`358c104f`) er IKKE med — merget etter release-commiten. Erstatter `4553aedd` (24.09) som gjeldende |
| **2026-09-24 ~01:5x** | `1` | **`4553aedd`** ⚠️`*` | **production** | ~~GJELDENDE I PROD~~ — erstattet av `7845e9e8` 2026-10-06. Update group `1e668259-cff1-4aea-b46c-b4974dbc4111` · iOS update `01a0d0d9-d270-70e1-ad84-d62eb1361505`. Steg 2c-målingen ga **én** treff: `https://api.sitedoc.no` — ingen `api-test`. **Publisert i SAMME runde som prod-deployen** (`main` `39e14648`), slik regelen krever; etterslepet fra 06.–07.09 gjentok seg ikke. **Hva brukeren merker:** ① arkiv-PDF-en viser **områdenavn** i Lokasjon-feltet i stedet for «Et definert område» · ② utilgjengelige maler **forklarer seg** («Du er ikke registrator i {{faggruppe}}») i stedet for bare å mangle · ③ sperrede knapper bærer forklaring (`KnappMedForklaring`, 48 knapper web+mobil) · ④ bundet flyt låser dokumentet til riktig flyt · ⑤ statusfarger i paritet med web · ⑥ opprett-velger uten modal. ⚠️ **Commit-linja hadde asterisk** — coworks to ukommiterte docs-filer (`SAMARBEIDSREGLER.md`, `STATUS-AKTUELT.md`) lå i treet. **Målt at ingen av dem er i JS-bundelen**, så bundelen bærer `4553aedd`s kode nøyaktig. 🔴 **Men det skulle ikke skjedd: cowork eide begge filene og skulle gitt dem til merge-agenten før publiseringen.** Tredje gang asterisken kommer fra coworks egne docs (07.09, 10.09, nå) |
| **2026-09-10 ~22:4x** | `1` | **`7242ea83`** | **test** | Erstattet av `06f3b919`. Update group `f19d0904-51a6-4579-b6f5-1585a907d99e` · iOS update `01a08d45`. 🟢 **Ingen asterisk — hashen ER develop-tippen, og mobil-JS er identisk med `74d641f5`** (docs-commiten på toppen rører ingen mobilfil; verifisert med `git diff --name-only 7242ea83 origin/develop -- apps/mobile packages/shared` = tom). Steg 2-målingen ga **én** treff: `https://api-test.sitedoc.no`. **Hva testeren merker:** «Leser»-rettigheten i dokumentflyten låser nå riktig — **også når flytleddet er bundet til en faggruppe**, som var ulåst før (`faggruppeId`-bindingen manglet helt i klientoppslaget). Tre inline-kopier av oppslaget er samlet til én delt kilde i `packages/shared`, så web og mobil ikke lenger kan divergere. ⚠️ **Resten av rundene 67–72 traff mobilen via API-et ved web-deployen, ikke via denne OTA-en** |
| **2026-09-10 ~ettermiddag** | `1` | **`a98a19cb`** | **test** | Erstattet av `06f3b919`. Update group `7af7a823-163e-492b-8111-89ca21ca9229` · iOS update `01a08b72`. 🟢 **Ingen asterisk — hashen er identisk med develop-tippen** (runde 67-mergen). Steg 2-målingen ga **én** treff: `https://api-test.sitedoc.no`. **Hva testeren merker:** ① **nye prosjekter får standardgrupper og faggrupper** — de har vært tomme siden 6. april (`9a489876`), og seeden går nå fra alle tre opprettelsesveiene i én transaksjon · ② PDF-tegninger konvertert via batch-veien vises **riktig skalert med én gang**, uten at backfill-knappen må trykkes. **Resten av runde 65–66 var kommentarrydding uten atferd.** ⚠️ **Treet var urent midt i sekvensen** (cowork skrev i `CLAUDE.md` mens steg 3 pågikk) — endringen ble trukket ut igjen og flyttet til `fix/gruppe-systemnokkel`, derfor ren hash |
| **2026-09-09 ~20:5x** | `1` | **`94367c56`** | **test** | Erstattet av `06f3b919`. Update group `16110d0b-534f-4d27-99d2-b2519c95b586` · iOS update `01a087b7`. 🟢 **Ingen asterisk — treet var rent, hashen er identisk med develop-tippen.** Steg 2-målingen ga **én** treff: `https://api-test.sitedoc.no`. **Hva testeren merker:** ① dialogen på en oppgave svarer offline i stedet for «skjer ingen ting» — teksten blir stående · ② 🔴 **Send/Besvar/Videresend ga FALSK SUKSESS offline** (arket lukket seg, dokumentet gikk aldri) — nå kommer en beskjed om at det ikke ble sendt · ③ PSI-signering markerer ikke seksjonen fullført før serveren har bekreftet · ④ lokasjon, prioritet, tittel, beskrivelse og dokument-oversettelse svarer ved feil. **Alle fire funnene kom fra Kenneths egen testing 08.–09.09** |
| **2026-09-07 ~17:5x** | `1` | **`7aa85094`** ⚠️`*` | production | ✅ **GJELDENDE.** Group `b2c066e6`. **Ekte `EXPO_PUBLIC_MICROSOFT_CLIENT_ID` i bundelen** — retter plassholderen fra 25.03 som ble aktiv da OTA ble leveringsvei 04.09. 🟢 **Microsoft-innlogging verifisert i PROD på telefon** — første gang den virker på en OTA-levert app. ⚠️ **Commit-linja hadde asterisk** (urene docs-filer i treet, ingen mobilkode) |
| 2026-09-07 ~15:3x | `1` | `abdef2c2` | **test** | Samme env-fiks til testkanalen. Målt før publisering: kun `api-test.sitedoc.no`, klient-id-treff `1` |
| **2026-09-07 ~09:2x** | `1` | **`84a89500`** | production | ✅ **GJELDENDE.** Update group `6ce8ebd6-9313-4ca2-be62-80ae9bca7242`. **Commit-linja hadde ingen asterisk, og hashen er IDENTISK med prod-API-et** (`84a89500`) — bundel og server i takt, den tilstanden vi ikke hadde 06.09. Steg 2-målingen ga **én** treff: `https://api.sitedoc.no`. **Innhold:** dokumentsøk mobil (delt filterpredikat + delt søkemotor + sheet) · byggeplass-velger · innboks-pila (falskt navigasjonsløfte fjernet) · utlogging · SJA-signaturrunder · grensekrav med herkomst-linje og avviksfelt · trafikklys-etiketter. ⚠️ **Etterslepet var ~17 timer** — mobil-OTA ble den eldste åpne saken mens web/api gikk ut i to prod-runder |
| 2026-09-04 | `1` | `cdb53296` | production | Første OTA. EXIF-opptakstid på galleribilder + lesbar endringslogg |
| 2026-09-04 | `1` | `9f49c1ff` | production | Oppfølger samme døgn |
| 2026-09-05 17:29 | `1` | — | production | Trafikklys slanket + utfyllingsstatus på seksjoner. ⚠️ **Manglet i denne loggen til 06.09** — ført inn da `eas update:rollback` viste den i lista. Cowork skrev regelen «ny rad i SAMME runde» og brøt den samme døgn |
| 2026-09-06 14:33 | `1` | `333359a6` | production | 🔴 **FORGIFTET — RULLET TILBAKE ETTER ~25 MIN.** Bundelen pekte på `api-test.sitedoc.no` fordi `.env.local` lå igjen etter et avbrutt Expo-forsøk. Update group `523c0f61`. **Se § Slik publiserer du en oppdatering** — hendelsen er hele grunnen til at steg 1–2 finnes |
| 2026-09-06 ~15:05 | `1` | `9f49c1ff` | production | **ROLLBACK** til 05.09-bundelen (republisert, group `55cad71f`). Verifisert på telefon: prosjektlista viste prod-prosjekter igjen |
| 2026-09-06 17:1x | `1` | **`c0d556ce`** | production | ✅ **GJELDENDE.** Update group `d8ae13c2`. Byggeplass-tilhørighet på raden (badge «Hele prosjektet» / byggeplassnavn), ærlig chip-tekst, mykt tegningsfilter — en byggeplass-løs tegning forsvant uten spor før. Fyrt etter prod-deploy `82cd4459` (api-filteret måtte ut først) |
| 2026-09-06 16:0x | `1` | `42ef3059` | production | Utlogging virker fra alle skjermer (rot-gate i `_layout.tsx`) · byggeplass-velgeren laster (effekt-race: `laster` lå i dep-arrayet). Update group `c2b9504b` |
| 2026-09-06 15:2x | `1` | `f8b08d88` | production | SJA-runden. Update group `3de13c37`. Publisert etter at `.env.local` + Metro-cache var fjernet og bundelen målt ren (`strings` → kun `api.sitedoc.no`). ⚠️ Hashen er `f8b08d88`, ikke `333359a6` — develop hadde flyttet seg med docs-commits; mobil-JS-en er identisk. **Innhold:** signaturfeltet bærer navn + tidspunkt · kollapset signaturflate · endringsloggen lukket som standard · seksjonsstatus · `signature_list` (inert til en mal bruker den). Fyrt etter prod-deploy `ad18df93` — schema+api måtte være ute FØRST |

🔴 **Ny rad skrives i SAMME runde som publiseringen** — ikke «etterpå».
Rad skal ha: dato · runtime · commit · kanal · hva testeren faktisk merker.

**Bærebjelken:** binæren på telefonen (`#54`) og JS-bundelen den kjører er **to forskjellige
ting**. Uten begge loggene kan ingen svare på hva en tester som melder en feil faktisk har.

⚠️ **Test-appen er en egen binær på kanal `test`** og mottar IKKE `production`-OTA.
Publiseres det til bare én kanal, spriker flatene.

> 🔴 **eas.json-only env OVERLEVER `eas build`, men IKKE `eas update` (funnet 2026-09-07).**
> Samme klasse som `.env.local`-forgiftningen (rad 2026-09-06): en env-verdi oppfører seg ulikt i
> to kommandoer vi behandler som én. `EXPO_PUBLIC_*` bakes inn i JS-bundelen ved eksport.
> `eas build` injiserer eas.json-`env` → binæren får ekte verdi. `eas update` eksporterer med
> `.env.<profil>` → en verdi som **bare** står i eas.json blir en plassholder i OTA-bundelen.
>
> **Konkret hendelse:** `EXPO_PUBLIC_MICROSOFT_CLIENT_ID` var `din-microsoft-client-id-her`
> (plassholder) i `.env.test`/`.env.production`, ekte kun i eas.json. **Alle OTA-er siden
> `2026-09-04` sendte plassholderen** → Microsoft-innlogging på mobil var **død for testerne i en
> uke** (OAuth-forespørselen avvises av Entra på ukjent client-id, før noe token lages). De tre
> MS-kontoene i prod er trolig fra TestFlight-binæren, som fikk ekte verdi fra eas.json. Rettet ved
> å legge ekte (offentlig) client-id inn i `.env.test` + `.env.production` — samme mønster Google
> allerede fulgte. **Regel: enhver `EXPO_PUBLIC_*` som en OTA skal bære MÅ ha ekte verdi i
> `.env.<profil>`, ikke bare i eas.json.** Måles med `strings … .hbc | grep -c <verdi>` (STEG 2).

**Konfigurasjon (kode er fasit):**
- `runtimeVersion: "1"` (`app.config.js`) — **eksplisitt streng, IKKE `{ policy: "fingerprint" }`
  og IKKE `appVersion`.** Fingerprint-policy ble forsøkt og forkastet 2026-09-04 etter to feilede
  bygg (52 + 53): 42 av 50 kilder i avtrykket er pnpm-stier med peer-avhengighetshash i
  katalognavnet, og EAS kjører `pnpm install` i sitt eget miljø → lokalt og EAS-avtrykk matcher
  aldri. Fingerprint-policy og pnpm-monorepo er ikke kompatible. `appVersion` ble også forkastet
  (appen er `1.0.0` gjennom 53 bygg med skiftende native innhold → mismatch). Med eksplisitt streng
  ligger disiplinen hos oss: **strengen MÅ bumpes manuelt ved enhver native-endring** (se
  sjekklisten under). `@expo/fingerprint` beholdes som avhengighet for diagnostikk
  (`eas fingerprint:generate`), men policyen brukes ikke.
- `updates.fallbackToCacheTimeout: 0` + `checkAutomatically: "ON_LOAD"` — **offline-first er
  ufravikelig.** Appen starter alltid umiddelbart fra cachet bundle og henter en ev. oppdatering i
  bakgrunnen; ingen nett → oppstart som før, uten forsinkelse eller feilmelding. Oppdateringen tas i bruk når
  brukeren trykker «Oppdater» i linja nederst (se «Appen varsler selv» over), ellers ved neste kalde oppstart.
- **Én kanal pr. `eas.json`-profil** (`development`/`preview`/`test`/`production`). En
  `preview`-oppdatering kan aldri nå et produksjonsbygg.
- `VersjonsFooter` viser kjørende `Updates.updateId` (7 tegn) ved siden av byggets commit — når
  JS-en er nyere enn binæren, lyver commit-hashen alene.

**Datalaget er urørt:** `expo-updates` lagrer bundler i egen intern katalog, aldri
`documentDirectory` der SQLite, opplastingskøen og SecureStore bor.

### 🔴 ROTÅRSAK FUNNET 2026-09-05 — `@babel/plugin-transform-react-jsx` må være EKSPLISITT

**To dager, fem feilhypoteser, én rotårsak.** Feilen så slik ut:

```
SyntaxError: [BABEL] app/oppgave/[id].tsx:
  Cannot find module '@babel/plugin-transform-react-jsx'
Require stack: node_modules/.pnpm/@babel+core@7.29.0/.../config/files/plugins.js
```

**Målt tilstand:**

| | |
|---|---|
| Pakken i `.pnpm` | ✅ `@babel+plugin-transform-react-jsx@7.28.6_@babel+core@7.29.0` |
| Deklarert av | `@react-native/babel-preset` (transitivt) |
| Nåbar fra `apps/mobile` | ❌ `apps/mobile/node_modules/@babel/` hadde **kun `runtime`** |
| I `apps/mobile/package.json` | ❌ Ikke deklarert |

🔴 **Pnpm lenker en pakke KUN der den er deklarert.** Babel resolver plugins fra prosjektroten,
finner den ikke, og feiler. Fikset ved å legge den eksplisitt inn:

```sh
pnpm --filter @sitedoc/mobile add -D @babel/plugin-transform-react-jsx@7.28.6
```

**Samme klasse som `@expo/fingerprint`** (bygg 52, `3aca2d5a`) — tredje gang pnpm-strict brøt et
Expo-verktøy som slår opp fra sin egen plassering. **EAS-bygg merker det ikke** (de installerer i
eget miljø); det rammer kun lokal eksport, altså `eas update`.

#### ⚠️ Fem hypoteser som var feil — les dette før du feilsøker en lignende feil

| Hypotese | Hvorfor den holdt en stund |
|---|---|
| «Katalogen» — hovedtre vs worktree | Eksport virket i ett tre, feilet i et annet |
| «Web-spesifikk» | `--platform=all` feilet først på web |
| «Android-spesifikk» | Etter `platforms: ["ios","android"]` feilet Android først |
| «pnpm install var bak» | `Already up to date` — treet var i takt |
| «Forbigående node_modules-tilstand» | Én eksport lyktes, sannsynligvis på Metro-cache |

🔴 **Alle fem forklarte symptomet som kom sist, ikke hva som skilte de to tilfellene.** Én
`ls apps/mobile/node_modules/@babel/` avgjorde saken på ett sekund. **Mål hvor pakken FAKTISK er
lenket før du forklarer hvorfor den mangler.**

⚠️ **`platforms: ["ios","android"]` i `app.json`** (fra `2b73ae68`) ble lagt til på hypotese 2 og
løste ikke feilen. Den er beholdt — web bundles ikke, og det er riktig for en app vi ikke
distribuerer på web — men den var ikke fiksen.

### Slik publiserer du en oppdatering

🔴 **Steg-for-steg-oppskriften bor i [DEPLOY-RUNBOK.md § 3](DEPLOY-RUNBOK.md)** (rydd `.env.local` →
mål bundelen med `strings` → publiser inline pr. kanal → les commit-linja → verifiser på telefon).
**Tilbakerulling: [§ 6](DEPLOY-RUNBOK.md).** Under står bakgrunnen de stegene er bygget av — den blir
her, i eas-domenet.

🔴 **DET ER TO APPER PÅ KENNETHS TELEFON, OG DE LYTTER PÅ HVER SIN KANAL.**

| App | Kanal | API |
|---|---|---|
| Produksjonsappen (bygg 54) | `production` | `api.sitedoc.no` |
| Testappen | `test` | `api-test.sitedoc.no` |

**Kanalen bestemmer hvilken app som mottar — ikke hva bundelen peker på.** `eas update` kjører
`expo export`, som baker `EXPO_PUBLIC_*` inn i bundelen. En prod-eksportert bundel publisert til
kanal `test` (eller motsatt) gir mottakeren feil data — peker en produksjons-OTA på test-API-et,
skriver piloten HMS-data inn i testdatabasen uten å vite det. Derfor setter test-varianten
`EXPO_PUBLIC_API_URL` **inline** (en fil blir liggende og forgifter neste publisering), og derfor
har § 3 et **målesteg** (`strings` på `.hbc`-bundelen) som gjør en forgiftning synlig FØR den når
noen. Metro-cachen (`node_modules/.cache`, `.expo`) må slettes før målingen, ellers måler du en
gammel bundel.

⚠️ **`--platform ios` er ikke valgfritt i måle-/eksport-stegene.** `eas update` kaller eksporten med
`--platform=all`, som inkluderer web, og web-bundelen har (minst) to uavhengige feil i dette
monorepoet (`@babel/plugin-transform-react-jsx` resolver ikke web-veien; `wa-sqlite.wasm` fra
`expo-sqlite/web`). `platforms: ["ios", "android"]` i `app.json` (2026-09-04) er den varige
løsningen. **Feilsøkingsfelle:** feilen ligner en pnpm-oppløsningsfeil (som `@expo/fingerprint`-feilen
fra bygg 52), men `npx expo export --platform ios` gir exit 0 i samme tre der `eas update` feiler —
forskjellen er utelukkende web.

> 🔴 **Hendelsen som ga målesteget (2026-09-06).** Cowork ba Kenneth kopiere `.env.test` til
> `.env.local` for å teste mobil mot test via Expo. Expo Go var inkompatibel (SDK 57 mot prosjektets
> 54), så testen ble aldri kjørt — men **fila ble liggende**, og neste kommando i samme mappe var
> `eas update --channel production`. Produksjonsbundelen fikk `api-test.sitedoc.no`; Kenneth oppdaget
> det da prosjektlista i produksjonsappen viste testprosjekter: *«hvis dette skjer med A.Markussen er
> dette skikkelig kritisk.»* 50 ansatte ville ført lovpålagt HMS-dokumentasjon inn i en database som
> slettes. **Feilen var coworks instruks, ikke Kenneths kjøring** — to kommandoer fra samme mappe,
> der den første forgiftet den andre. Lærdommen er ikke «vær forsiktig», men at publisering skal ha
> et målesteg som gjør feilen synlig før den når noen (§ 3 steg 2).

🔴 **En OTA leverer bare klienten.** Arkiv-PDF-en rendres på server (`arkiv.rendr` i
`sitedoc-api`), så en endring i `packages/pdf` når IKKE brukeren via `eas update` — den krever
prod-deploy. Rører runden både mobil-UI og PDF, er halve endringen ute til serveren er deployet,
og appen og det arkiverte dokumentet kan si to forskjellige ting om samme sak. Sjekk diffen mot
`packages/pdf/` og `apps/api/` før du melder en runde som levert.

### 🔴 Hva som IKKE kan sendes som oppdatering (den avgjørende grensen)

Tror vi noe er ute når det ikke er det, er vi tilbake i feilklassen fra 3. september. Alt som
rører **native laget** krever nytt bygg **og en `runtimeVersion`-bump** (se sjekklisten under) —
uten bump kan en JS-oppdatering lande på en binær den ikke passer til:

- Ny/fjernet/oppgradert native modul (expo-camera, expo-sqlite, react-native-webview, expo-location …)
- Native config i `app.json`/`app.config.js`: `permissions`, `plugins`, `bundleIdentifier`,
  Info.plist/entitlements, ikon/splash, `scheme`
- Expo SDK-oppgradering, native versjonsbump, nye native tillatelser

**Kan** sendes OTA: ren JS/TS, React-komponenter, forretningslogikk, styling, i18n-strenger,
JS-refererte assets.

### 🔴 `runtimeVersion`-bump — sjekkliste før hvert bygg

`runtimeVersion` er en fast streng (`"1"`) vi styrer selv. **Bump den (`"1"` → `"2"` → …) i
`app.config.js` FØR bygg dersom noe av dette er endret siden forrige bygg.** En glemt bump betyr
at en OTA JS-oppdatering kan lande på en binær den ikke passer til.

- [ ] Ny/fjernet/oppgradert native modul (expo-camera, expo-sqlite, react-native-webview, expo-location …)
- [ ] Endret `plugins` i `app.json`/`app.config.js`
- [ ] Endret `infoPlist` / entitlements
- [ ] Endret `permissions`
- [ ] Endret `bundleIdentifier`
- [ ] Endret ikon eller splash
- [ ] Endret `scheme`
- [ ] Expo SDK-oppgradering (eller native versjonsbump)

Kun JS/TS/styling/i18n endret → **ikke bump** (da er hele poenget at OTA når den eksisterende
binæren). Bump ↔ nytt bygg går hånd i hånd: bumper du, MÅ du bygge; bygger du med native-endring,
MÅ du ha bumpet.

### Ikraftsetting, tilbakerulling, grenser

- **Trer i kraft:** ett nytt bygg **pr. kanal** du vil OTA-e til. En oppdatering lander bare på en
  binær bygget *etter* dette oppsettet (den må inneholde expo-updates-runtimen + matchende
  `runtimeVersion`). Eksisterende bygg 51 kan **ikke** motta oppdateringer. **Bygg 54
  (runtime `1`) kan — og har gjort det, verifisert 2026-09-04.**
- **Tilbakerulling:** `eas update:rollback` / republiser forrige gode update til kanalen. En bruker
  som alt har hentet den dårlige: sjekker ved neste oppstart, henter rettelsen i bakgrunnen,
  **anvender den ved oppstarten etter** — typisk to oppstarter. Faresone: en oppdatering som
  krasjer *før* sjekken rekker å anvende rettelsen, blir stående (starter fra cachet dårlig bundel).
  Derfor: test på `preview`/`test`-kanal først.
- **Gratisplan:** ~50 brukere (A.Markussen-piloten) er komfortabelt innenfor. Gratis har historisk
  ~1 000 MAU + båndbredde-tak — **verifiser gjeldende tall på expo.dev/pricing før pilot.**

## Se også

- [infrastruktur.md § EAS Build og TestFlight](infrastruktur.md) — kort prod-release-prosedyre.
- [deploy-detaljer.md § Mobil reload-typer](deploy-detaljer.md) — når kreves EAS vs hot reload.

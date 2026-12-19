# Godkjenning — dokumenttype koblet til underprosjekt i timer (spec)

> 🟡 **Spec, vedtatt 2026-12-19. Leveranse 1 (§ 8) bygget på `feat/godkjenning-dokumenttype` (o13, ikke merget, migrering ikke kjørt); leveranse 2–5 ikke bygget.** Fabel. Målt mot develop @ `5bb978d9` (lest, ikke kjørt).
> Utredningen fra 2026-12-02 er rettet inn i denne fila. Kenneths svar på S1, S2, B4 og flytting (2026-12-19) står i § 9.

> **Kenneth 2026-12-19, ordrett:**
> - *«jeg vil nå lage en kobling mellom dokumentflyt og underprosjekt. jeg ønsker en dokumentflyt, som kan bli koblet
>   direkte til timeregistreringens underprosjekt.»*
> - *«registrere timer mot dokumentflyt, den ansatte skal ikke automatisk kunne lese innholdet og økonomien i varslet
>   -> kun registrere timer mot det. for å lese må han være medlem i dokumentflyten.»*
> - *«denne dokumentflyten er noe jeg tidligere har omtalt som et fremtidig godkjenningsforløp.»*
> - *«Vi skal ha et tydelig skille/kobling mot underprosjekt i timeregistreringen. det skal ikke være tvil når denne er
>   en aktiv registrering i dokumentflyt mot timeregistrering.»*
> - Valg: *«B — Egen dokumenttype «Godkjenning»»*.
> - Lesetilgang: *«flytmedlemmer pluss prosjektadmin og firmaadmin»*.
> - Kilde: *«velg en kilde, la firma bestemme. Dette skal løses slik at proadm kan benyttes etter at sitedoc sitt
>   system er tatt i bruk. dvs at firma velger å la sitedoc registrere, for senere å bytte til proadm. ved bytte til
>   proadm, så kan nye prosjekter da kun opprette dokumentflyt/underprosjekt fra proadm -> denne funksjonaliteten skal
>   bygges senere, men vi legger til rette for fremtidig utvikling»*.
>
> **Kenneth 2026-12-19, svar på spørsmålene, ordrett:**
> - Om «Lukket»: *«hvis en gruppe er gitt tilgang i en dokumentflyt skal denne selvsagt også ha tilgang.»*
> - S1: *«Ja … -> faggruppe-medlemmer som ikke er med i flyten, mister tilgang til dem-> ingen flyter skal lekke
>   tilgang, enest måten er dersom admin flytter et dokument til ny flyt. Hms er ikke medtatt i min konklusjon, den
>   fungerer slik den er nå.»*
> - *«S2 fabels anbefaling»* · *«B4 fabels anbefaling»*
> - Flytting av en sak til en annen flyt, senere samme dag: *«som i dag»*.
>
> Kenneth 2026-12-02 (utredningen): *«Godkjenning skal ikke blandes direkte sammen med andre oppgaver. Godkjenning
> skal ha oppgavens egenskaper.»* Hele teksten står i `relay/inbox-fabel.md`, posten 2026-12-02.

**Kort fortalt:**
- **Godkjenning** er en egen dokumenttype, den fjerde ved siden av oppgave, sjekkliste og HMS. Saken lagres som en
  oppgave (`Task`) med én sakstabell (`Godkjenning`), så den får oppgavens egenskaper på web, mobil og PDF.
- **Lukket:** bare medlemmer av sakens flyt (som person, faggruppe eller gruppe) kan lese saken, pluss prosjektadmin og
  firmaadmin når firmaets innstilling tillater det. Regelen gjelder bare godkjenningssaker. Tilgangen til oppgaver og
  sjekklister endres ikke (Kenneth 2026-12-19: *«Vi endrer ikke dokumentflyten nå»*).
- **Arbeideren** fører timer på sakens underprosjekt og ser bare kode og kort navn, ikke saken.
- **I timer** kjennes et underprosjekt fra en godkjenningssak igjen på et eget merke, på web og mobil.
- **Kilde:** hvert firma har én kilde for underprosjekter, SiteDoc eller ProAdm. Nå bygges bare SiteDoc og en
  datamodell som tåler byttet. Byttet til ProAdm bygges senere.
- **Timer stenges bare manuelt.** Godkjent eller avvist sak stenger aldri timeføringen.

---

## 1. Ordene

| Hvor | Ord | Merknad |
|---|---|---|
| Dokumenttypen, modulen, lista, malbyggeren | **Godkjenning** | Samlenavn. «Kontraktssak» og «Avklaring» samles under det |
| Timer, mot arbeideren | **Underprosjekt** | Uendret (`timer.jobbSkjema.underprosjekt`) |
| Typen under saken | Endringsmelding, varsel om endring, varsel, regningsarbeid, teknisk avklaring | Utvidbar liste (§ 2.2 `sakType`) |
| Kode | `ExternalCostObject` (underprosjekt), `Godkjenning` (sakstabell) | Presist navn i kode, bransjeord i UI (A.1-mønsteret) |

**Navnekollisjonen fra A.31** (statusen `godkjent` finnes på alle dokumenter) løses ved at typen heter
«Godkjenning» og utfallet heter «Godkjent», «Delvis godkjent» eller «Avvist» (§ 4). Statusverdien
`DocumentTransfer.toStatus = "godkjent"` er uendret. A.31 er rettet i `fase-0-beslutninger.md`.

## 2. Datamodell

### 2.1 Saken er en oppgave med godkjenningsmal

- **Malen:** `ReportTemplate.category = "godkjenning"` og `domain = "godkjenning"`.
  - I dag er `category` «oppgave» | «sjekkliste» | «hms» (`schema.prisma` `model ReportTemplate`,
    `templateCategorySchema` i `packages/shared/src/validation/index.ts`).
  - I dag er `domain` «bygg» | «hms» | «kvalitet».
  - `category` gir malbyggeren en fjerde side. `domain` gir tilgangsfilteret en entydig nøkkel (§ 3).
- **Formen er oppgave:** saken er en `Task`, som avvik, RUH og Kontraktssak i dag (`SUBDOMAIN_FORM`, `mal.ts`
  `valideerSubdomainKombinasjon`). Flytmotor, web, mobil og PDF gjenbrukes uendret.
- `LOVLIG_SUBDOMAIN` (`mal.ts`) får `godkjenning: []`. Typen under saken ligger i sakstabellen, ikke i `subdomain`.
- **En ny sak kan ikke opprettes uten flyt.**
- **Ingen egen flyt** (SVAR 2026-12-19, Kenneth: *«i det at godkjenning (GM eller hva vi nå kaller denne) blir en del av
  en flyt, da snakker vi om arv på lik linje med dagens flyter. I prinsippet skal det kunne lages en dokumentflyt med
  godkjenningsforløp i alle registrerte fagrupper, alle isolert fra hverandre via dokumentflytregler»*). Admin kobler
  godkjenningsmalen til en flyt i hvilken som helst faggruppe med «+ Legg til mal», som oppgave- og sjekklistemaler.
  Modulen seeder malen, ikke en flyt. Eksisterende koblinger for GM- og Kontraktssak-malene står uendret etter
  migreringen (malene gjøres om på stedet; `packages/db/prisma/godkjenning-steg1-migrering.test.ts`).
- **Flytting til en annen flyt er som i dag** (§ 3.4).

### 2.2 Sakstabellen — `model Godkjenning` gjenbrukes

Tabellen finnes, men ingen kode leser eller skriver den (`schema.prisma` `model Godkjenning`). Den blir en sakstabell
1:1 mot oppgaven, med bare det oppgaven ikke har:

| Felt | I dag | Etter |
|---|---|---|
| `taskId` | Finnes ikke | **Ny**, unik, FK til `Task` |
| `externalCostObjectId` | Finnes | **Unik:** én sak har høyst ett underprosjekt |
| `sakType` | Finnes ikke | **Ny**, fri streng som `ExternalCostObject.proAdmType` |
| `utfall` | Finnes ikke | **Ny**, «godkjent» \| «delvis» \| «avvist» \| null (§ 4) |
| `internRef`, `byggherreRef` | Finnes | Beholdes |
| `godkjentVed`, `godkjentAvUserId` | Finnes | Beholdes, settes ved utfall |
| `endretEtterSending`, `sistEndretVed` | Finnes | Beholdes (A.22) |
| `projectId` | Finnes | Beholdes (isolasjon og `@@unique([projectId, internRef])`) |
| `templateId`, `bestillerUserId`, `bestillerFaggruppeId`, `utforerFaggruppeId`, `eierUserId`, `status`, `dokumentflytId`, `kortNavn` | Finnes | **Dobbelt med `Task`.** Gjøres valgfrie i steg 1 og fjernes i steg 2 (§ 6) |

`DocumentTransfer.godkjenningId` blir overflødig, fordi sendingene går på `taskId`. `kostnadSnapshot` beholdes og
skrives ved hver sending av en godkjenningssak (A.22).

### 2.3 Koblingen til underprosjektet

- **Én retning:** `Godkjenning.externalCostObjectId`. Underprosjektet finner saken gjennom relasjonen
  `ExternalCostObject.godkjenninger`. Det blir ingen `godkjenningId` på underprosjektet; `timer.md` er rettet.
- **`ExternalCostObject.kilde`** får verdien **«sitedoc_godkjenning»** ved siden av «proadm_import», «manuell» og
  «felt_opprettet». Feltet er en streng, så det trengs ingen migrering.
- **Ny `kode`** på underprosjektet: koden arbeideren ser.
  - Fra en sak er koden sakens nummer slik lista viser det (prefiks og nummer). Ved ProAdm-import er koden
    `proAdmId`.
  - Unik pr. `[organizationId, projectId, kode]`.
  - **Hvorfor:** `proAdmId` er påkrevd og unik pr. firma (`@@unique([organizationId, proAdmId])`). Et sakenummer er
    bare unikt pr. mal i ett prosjekt, så to prosjekter i samme firma kan begge ha «GM-1».
  - `proAdmId` blir valgfri og bærer bare ProAdm-referansen. A.24 (felt-opprettet venter på ProAdm-match) står.
- **Eieren:** underprosjektet eies av firmaet til den som oppretter saken. Det er firmaet som fremmer kravet og
  fører timene. Katalogen hentes allerede pr. firma (`eksternKostObjekt.ts` `list`, `organizationId` i WHERE).

### 2.4 Firmainnstilling for kilde

- **Ny `OrganizationSetting.underprosjektKilde`:** «sitedoc» | «proadm», standard «sitedoc».
- **Nå:** bare «sitedoc» virker. Innstillingen vises ikke i UI før ProAdm-importen finnes, fordi et valg med én
  virkende verdi ikke har noe å avgjøre.
- **Senere (bytte til ProAdm, bygges ikke nå):**
  - Firmaet velger «proadm».
  - Nye prosjekter oppretter da underprosjekter bare fra ProAdm-import, og knappen i saken (§ 5.1) vises ikke.
  - Prosjekter som fantes før byttet, beholder SiteDoc. Regelen trenger tidspunktet for byttet, som legges til da
    (et nytt felt, ingen endring av det som bygges nå).
  - Eksisterende underprosjekter beholder sin `kilde` (`timer.md` § Konfigurasjon per firma).
- **Aldri to kilder samtidig** i ett firma (`timer.md` «Eksklusivt valg»).

### 2.5 Firmainnstilling: admin ser alle godkjenninger

| | |
|---|---|
| **Felt** | `OrganizationSetting.adminSerAlleGodkjenninger Boolean @default(false)`. Kenneth 2026-12-19: *«av, da kan firmaet overstyre selv ved behov»* |
| **Hvilket firma** | Prosjektets eierfirma (`Project.primaryOrganizationId`). Prosjekt uten firma får standardverdien |
| **Hvor** | Firma → Innstillinger (`apps/web/src/app/dashbord/firma/innstillinger/page.tsx`), ny seksjon «Godkjenninger» rett etter «Standard prosjekttilgang» (`firma.innstillinger.prosjektTilgangDefault`). Bare firmaadmin endrer |
| **Valg** | To knapper: «Prosjektadmin og firmaadmin ser alle godkjenninger» · «Bare de som står i flyten» |
| **Hjelpetekst** | «Gjelder godkjenninger i alle firmaets prosjekter.» |
| **På** | Prosjektadmin og firmaadmin i eierfirmaet ser alle godkjenningssaker |
| **Av (standard)** | Prosjektadmin og firmaadmin ser godkjenningssaker bare i flytene de står i. Admin-arbeidet med oppsett, flyter, maler og medlemmer er uendret (`verifiserAdmin`) |

## 3. Tilgang

**Regelen gjelder bare dokumenttypen Godkjenning** (malens `domain = "godkjenning"`). Oppgaver, sjekklister og HMS
leses som i dag. Kenneth 2026-12-19: *«Vi endrer ikke dokumentflyten nå. Egen gjennomgang av dokumentflyt må taes for
seg og ikke sammenblandes med kobling mellom timer og ny dokumentflyt/godkjenning»*. Den generelle gjennomgangen står i
`BACKLOG.md` § «Dokumentflyt — flytting mellom flyter …», med den parkerte
[dokumenttilgang-flyt-spec.md](dokumenttilgang-flyt-spec.md).

**Én godkjenningsmal alene i sin flyt.** Kenneth 2026-12-19: *«en godkjenningsmal kun kan ha denne ene i sin
dokumentflyt. det kan kun opprettes en godkjenningsmal pr dokumentflyt. ingen oppgaver eller sjekklister kan kobles
inn i denne flyten»*. En flyt med en godkjenningsmal (`category = "godkjenning"`) har nøyaktig den ene malen.
Grunnen sies fra (Kenneth 2026-12-19: *«si fra ved oppretting hvorfor noe avvises, endten det er andre maler fra før
inne eller at noen legger til maler etterpå»*). Én tekst pr. tilfelle, samme nøkkel i UI og i serverens feil:

| Tilfelle | Nøkkel | Tekst (nb) |
|---|---|---|
| Godkjenningsmal → flyt som har andre maler | `dokumentflyt.feil.flytHarAndreMaler` | «Flyten har andre maler. En godkjenningsmal må ha en flyt for seg selv.» |
| Oppgave-/sjekklistemal → flyt med godkjenningsmal | `dokumentflyt.feil.godkjenningsflyt` | «Flyten er en godkjenningsflyt. Den kan bare ha godkjenningsmalen.» |
| Andre godkjenningsmal → flyt med godkjenningsmal | `dokumentflyt.feil.harGodkjenningsmal` | «Flyten har allerede en godkjenningsmal.» |

Ugyldige valg vises deaktivert med grunnen som synlig tekst ved valget (virker på berøring): flytoppsettets «+ Legg til
mal» og flytvelgeren når en mal opprettes eller redigeres i malbyggeren. Avviser serveren likevel (f.eks. to admin
samtidig), vises samme tekst — ikke generisk feil. Weboppsettet oppretter ikke flyter med maler valgt; serveren
validerer også den veien. En kopi av en godkjenningsmal kobles ikke til originalens flyt.
🟡 Bygget (`feat/godkjenning-dokumenttype`, ikke merget): regelen `godkjenningKoblingGrunn`/`godkjenningMalsettGrunn`
(`packages/shared/src/utils/godkjenningFlytRegel.ts`), vakten `apps/api/src/services/godkjenningFlytVakt.ts`
(`dokumentflyt.opprett`/`oppdater`, `mal.opprett`/`oppdaterMal`/`kopier`); modul-aktivering og prosjektseed kobler
ingen maler til flyter. Teksten ved valget: `apps/web/src/components/GodkjenningKoblingGrunn.tsx`.

### 3.1 Hvem leser saken

| Hvem | Leser saken | Gren i dag (`avgjorDokumentTilgang` / `byggTilgangsFilter`) |
|---|---|---|
| Medlem av sakens flyt: som person, gjennom en faggruppe som er medlem av flyten, eller gjennom en gruppe som er medlem av flyten | **Ja** | «flyt-medlemskap». `hentFlytIderForMedlem` (`tilgangskontroll.ts`) slår opp alle tre bindingene (`projectMemberId`, `faggruppeId`, `groupId` på `DokumentflytMedlem`) |
| Prosjektadmin | **Ja, når firmaets innstilling er på** (standard av) | «prosjektadmin» (`adminSerAlleGodkjenninger`, § 2.5) |
| Firmaadmin i prosjektets eierfirma | **Ja, når firmaets innstilling er på** (standard av) | «firmaadmin» (deltakerfirma gir det ikke, Kenneth 2026-11-25) |
| SiteDoc-admin | Ja | «admin» |
| Bestiller eller mottaker | Ja, så lenge de står i flyten, eller saken ikke har flyt | «innsender-mottaker» (B4, uendret). En ny sak står i flyten fra den opprettes |
| Medlem av sakens bestiller- eller utførerfaggruppe, når faggruppen ikke er med i flyten | **Nei** | «faggruppe-direkte» gir ikke godkjenningssaker |
| Medlem av en gruppe med fagområder (`group.domains`), når gruppen ikke er med i flyten | **Nei** | «gruppe-tverrgaende» og «gruppe-faggruppe» (malens `domain` uten flytmedlemskap) gir ikke godkjenningssaker |
| Firmaansvarlig, når hen ikke står i flyten | Ja, som i dag | «firmaansvarlig-part» og «firmaansvarlig-transfer», uendret (Kenneth 2026-12-19: *«ja, som i dag»*) |
| Arbeider som fører timer på underprosjektet | **Nei** | Ingen gren. Ser bare underprosjektet (§ 3.2) |

**For en godkjenningssak stenges grenene som gir tilgang uten flytmedlemskap:** faggruppe-direkte og gruppe-domene.
Firmaansvarlig leser som i dag. Prosjektadmin og firmaadmin følger innstillingen (§ 2.5). En faggruppe eller gruppe som er medlem av
flyten, gir tilgang som før.

**Funksjonsendring (Kenneth ja, S1):** i dag ser faggruppe-medlemmer og grupper med domenet «bygg» en GM-sak eller
Kontraktssak uten å være i flyten. Etter endringen ser de den bare hvis de er i flyten.

**HMS er utenfor** og uendret (Kenneth: *«Hms er ikke medtatt i min konklusjon»*).

### 3.2 Hva arbeideren ser

- **Bare underprosjektet:** kode, kort navn og merket (§ 5). Det kommer fra `eksternKostObjekt.list`, som ikke
  returnerer noe fra saken (`select` i `eksternKostObjekt.ts`).
- **Kort navn vises for alle som fører timer.** Derfor settes det i en dialog med teksten forhåndsutfylt fra sakens
  tittel, så registrator kan fjerne beløp og annet som ikke skal ut (§ 5.1).
- Ingen lenke fra timer til saken for den som ikke kan lese den.

### 3.3 Server-sjekk

Isolasjonen ligger i serveren, ikke i at siden er skjult. Samme mønster som privat HMS (H3):
- **Lista:** `byggTilgangsFilter` (`apps/api/src/trpc/tilgangskontroll.ts`) får et fragment `IKKE_GODKJENNING`
  (malens `domain` er ikke «godkjenning», eller oppgaven har ingen mal).
  - Fragmentet AND-es på grenene som ikke skal gi lesing: faggruppe-direkte og gruppe-grenene. Firmaansvarlig-grenene er uendret.
  - Admin-grenen (`erAdminGren`) AND-es med det samme fragmentet når innstillingen er av (§ 2.5).
  - Flytgrenen og bestiller/mottaker-grenene er uendret.
- **Detaljen:** `avgjorDokumentTilgang` (`packages/shared/src/utils/avgjorDokumentTilgang.ts`) får faktaene
  `erGodkjenning` og `adminSerAlleGodkjenninger`. For en godkjenningssak slipper den ikke grenene over gjennom, og
  prosjektadmin og firmaadmin bare når innstillingen er på.
- **For alle andre dokumenter** er filteret og detaljen uendret.
- **Alle veier til saken** går gjennom de to: oppgavelista og detaljen (`oppgave.ts`), bilder (`bilde.ts`), PDF,
  søk, KPI-tellinger og mobilens cache.
- **Oppgavelista** (web og mobil) viser ikke godkjenningssaker. De bor på modulens egen side, slik HMS-saker er tatt
  ut av mobilens oppgaveliste i dag (`oppgave_local` i `apps/mobile/src/db/schema.ts`: «HMS-eksklusjon (domain ≠
  hms)»).
- **Offline:** mobilen får bare saker serveren har sluppet gjennom filteret. Når brukeren tas ut av flyten, fjerner
  neste synk saken fra telefonen.
- **Tester som feiler hvis isolasjonen glipper:**
  - Faggruppe-medlem og gruppe med domene utenfor flyten får verken saken i lista eller i detaljen.
  - Firmaansvarlig utenfor flyten, der en kollega er bestiller eller mottaker, får saken som i dag.
  - Person, faggruppe og gruppe som står i flyten, får den.
  - Prosjektadmin og firmaadmin: innstillingen på gir ja, innstillingen av (standard) gir nei utenfor flyten.
  - Arbeider på underprosjektet, som ikke står i flyten, får `FORBIDDEN` på saken.
  - Samme tilfeller med en oppgave- eller sjekklistemal gir samme svar som i dag (regresjon).

### 3.4 Flytting mellom flyter — som i dag

- **Som for oppgaver og sjekklister i dag** (Kenneth 2026-12-19: *«som i dag»*). Ingen egen handling for
  godkjenningssaker. Flyten byttes ved videresending (`endreStatus`, `nyStatus = "forwarded"` med `dokumentflytId`), og
  `kanByttFlyt` (`tilgangskontroll.ts`) avgjør hvem.
- **Lista «Andre flyter»** (`hentTilgjengeligeFlyter`) viser bare flyter som bruker sakens mal. Serveren sjekker ikke
  malen. Det er målt og ført i `BACKLOG.md` § «Dokumentflyt — flytting mellom flyter …», og tas i den gjennomgangen.
- **Tilgangen følger flyten** saken står i.
- **Redigering** er uendret (`utledDokumentRettighet`, `packages/shared/src/utils/flytRolle.ts`).

## 4. Statuser og forløp

**Motoren er dagens posisjonsmodell** (`packages/shared/src/utils/flytPosisjon.ts`: `nesteLedd`, `forrigeBallLedd`,
`avledStatus`). Statusovergangene går gjennom `isValidStatusTransition()`. Ingen ny motor.

| Ledd | Hvem | Gjør |
|---|---|---|
| 1 Registrator (TE eller UE) | Første ledd i flyten | Oppretter saken (bare første ledd kan, `dokumentflyt.md` § Godkjenning). Fyller ut. Oppretter underprosjektet ved behov (§ 5.1). Sender |
| 2 Kontroll (valgfritt) | Registrators leder | Sjekker. Sender videre eller tilbake |
| 3 Byggherre (eller hovedentreprenør mot UE) | Ledd med rollen `godkjenner` | Godkjenner, godkjenner delvis, avviser eller sender tilbake |

**Det lista viser:**
- **Status:** dagens avledede status, pluss **«Hos byggherre»** når ballen ligger hos et ledd med rollen
  `godkjenner`.
- **Utfall:** ny kolonne med «Godkjent», «Delvis godkjent» eller «Avvist». Settes når saken ender.
- **Underprosjekt:** kode, og om timeføringen er åpen eller lukket.

**Avslutning hos byggherren:**
- **«Godkjenn»** gir to forhåndsdefinerte valg: «Godkjent» eller «Delvis godkjent».
  - Saken ender med `terminal = "godkjent"`.
  - Sakstabellen får `utfall` («godkjent» eller «delvis»), `godkjentVed` og `godkjentAvUserId`.
- **«Avvis»** gir `terminal = "avvist"` og `utfall = "avvist"`.
- GM-malens felt «Beslutning» (trafikklys, `PROSJEKT_MODULER` i `packages/shared/src/types/index.ts`) blir overflødig
  når utfallet er en handling. Det fjernes fra malen som seedes. Eksisterende maler røres ikke.

**Timeføringen følger ikke utfallet:**
- **Vedtak 7:** underprosjektet stenges bare manuelt (`timerregistreringApen = false`, med `lukketVed`,
  `lukketAvUserId` og `lukketGrunn`, som alt finnes).
- Godkjent, delvis godkjent og avvist stenger aldri timeføringen. Etter NS 8405–8407 skal entreprenøren utføre selv
  ved økonomisk uenighet (`timer.md` § Avledning fra SiteDoc Godkjenning).
- **Stenges av** registrator, prosjektadmin eller firmaadmin (Kenneth: S2). Arbeideren kan ikke stenge.

**«Midlertidig godkjent»** (Kenneth: B4, leveranse 4) er en egen status. Byggherren sender saken tilbake med
«Godkjent i prinsippet», og registrator ser at den er godtatt før beløpet er avklart. Saken er ikke avsluttet, og
`utfall` er fortsatt tomt.

**Ikke med nå:** felter byggherren legger til (§ 7) og eskalering fra teknisk avklaring til krav. Den siste er i dag bare en endring av `sakType`, og historikken ligger i endringsloggen.

## 5. Skillet i timeregistreringen

### 5.1 Opprett underprosjekt fra saken

- **Knappen «Opprett underprosjekt for timer»** står i saken (`timer.md` § Avledning fra SiteDoc Godkjenning).
- **Vises når alt dette er sant:**
  - firmaets kilde er «sitedoc»;
  - firmaet har Timer;
  - saken har ikke underprosjekt;
  - brukeren er registrator, prosjektadmin eller firmaadmin.
- **Uavhengig av status.** Knappen virker også i kladd og etter avslag.
- **Klikket** åpner en dialog:
  - **Kode:** sakens nummer, låst.
  - **Kort navn:** forhåndsutfylt fra tittelen og redigerbart, med hjelpeteksten «Vises for alle som fører timer.»
  - **«Opprett»** lager underprosjektet med `kilde = "sitedoc_godkjenning"`, `proAdmType = sakType` og koblingen
    (§ 2.3).
- **Hvorfor dialog og ikke ett klikk:** tittelen kan inneholde beløp eller annet arbeideren ikke skal se (§ 3.2).
  Dialogen er det andre klikket, og alt annet utledes.
- **Funksjonsendring:** i dag kan ingen opprette et underprosjekt (`eksternKostObjekt.ts` har bare `list`).

### 5.2 Merket — web og mobil

Et underprosjekt med `kilde = "sitedoc_godkjenning"` vises med **modulens ikon (`FileCheck`) foran koden** overalt der
underprosjektet står:
- valgknappene i jobbskjemaet (`apps/web/src/app/dashbord/timer/[id]/JobbSkjema.tsx`, i dag
  `${proAdmId} · ${kortNavn}`, blir `kode · kortNavn`);
- attesteringslistas oransje underprosjekt-merke og menyen «Underprosjekter (N)» (F4, `UnderprosjektMerkeVis` i
  `UnderprosjektVarsel.tsx`). Koden der kommer i dag fra `underprosjektMerkeFra` (`attestering-tabell.ts`): ProAdm-id,
  ellers kortnavn. Den bytter til `kode`, og ikonet kommer foran;
- jobbens hode, dagskortet, timer-rapporten og eksporten (eksport = skjermbildet);
- mobilens underprosjekt-velger og de samme visningene der.

**Hjelpetekst på ikonet:** «Godkjenningssak. Timene føres på saken. Bare de i flyten kan lese den.»

Underprosjekter fra ProAdm og manuelle underprosjekter har ikke merket. Merket kan dermed ikke forveksles.

**Samme ikon på godkjenningsmalen** (TILLEGG 2026-12-19, Kenneth: *«kan vi lage et icon som definerer denne slik at vi
ikke låser prefiks til kun GM»*). 🟡 Bygget i leveranse 1, ikke merget: `MalKategoriMerke`
(`apps/web/src/components/MalKategoriMerke.tsx`) gir `FileCheck` med `aria-label` «Godkjenningsmal»
(`maler.godkjenningsmal`) for `category = "godkjenning"`. Merket brukes i flytoppsettets mal-piller
(`oppsett/produksjon/dokumentflyt/page.tsx`), i malbyggerens liste (`MalListe.tsx`) og i opprett-velgeren på siden
«Godkjenning» (`OppgaveListe.tsx` → `OpprettMalVelger`, `ikon`). Formen bærer skillet, ikke fargen (Funn 3).
Fasit: `apps/web/src/__tests__/mal-kategori-merke.test.tsx`.

### 5.3 Offline

- **Mobilens katalog** (`apps/mobile/src/services/timerKatalog.ts`, tabellen `external_cost_object_local`) lagrer
  alt `kilde`. Den får kolonnen `kode` (Drizzle-migrering), så merket og koden vises uten nett.
- **Et underprosjekt laget etter siste synk** kommer til telefonen ved neste katalog-henting, som i dag.
- **Et underprosjekt som er stengt** mens telefonen er offline, kan fortsatt velges til neste synk. Serveren tar
  imot timene. Ingen sperre (§ 4, vedtak 7).

## 6. Migrering — to steg

### 6.1 Steg 1 (legges til, i samme release som leveranse 1)

- **`godkjenninger`:**
  - ny `task_id`, unik, FK til `tasks`;
  - nye `sak_type` og `utfall`;
  - unik på `external_cost_object_id`;
  - de doble påkrevde kolonnene (`bestiller_user_id`, `bestiller_faggruppe_id`, `utforer_faggruppe_id`,
    `kort_navn`) gjøres valgfrie.
- **`external_cost_objects`:**
  - ny `kode`, med backfill `kode = proadm_id WHERE kode IS NULL`;
  - unik `[organization_id, project_id, kode]`;
  - `proadm_id` gjøres valgfri.
- **`organization_settings`:** ny `underprosjekt_kilde`, standard «sitedoc».
- **Maler:** ingen DB-migrering for `category` og `domain` (strenger). Zod-enumene og `LOVLIG_SUBDOMAIN` utvides.
- **Mobil:** `kode` i `external_cost_object_local`.
- **Blandede flyter (§ 3, Kenneth 2026-12-19: *«dersom vi må slette alle eksisterende, så gjør vi det. det er kun
  testdata»*):** godkjenningsmalens kobling (`dokumentflyt_maler`-raden) fjernes fra flyter som har både
  godkjenningsmal og minst én annen mal. Andre malers koblinger og alle dokumenter står; godkjenningssaker i en slik
  flyt blir liggende i flyten uten malkobling. Migreringen skriver flytene ut med `RAISE NOTICE`. Målt 19.12: prod 1
  blandet flyt (0 godkjenningssaker), test 4.

**Stille tomhet er forbudt.** Tester som feiler hvis koblingen er tom:
- Hver oppgave med godkjenningsmal har en rad i `godkjenninger`.
- Hvert underprosjekt har `kode`.

**Før migreringen** måles antall rader i `godkjenninger` på test og prod. Utredningen målte 0 kodeskrivere, men
radtallet er ❓ ikke målt (Fabel har ikke DB-tilgang). Finnes det rader uten oppgave, stopper migreringen.

### 6.2 Steg 2 (neste release, etter at steg 1 er i prod)

- Kolonnene i `godkjenninger` som er doble med `Task`, fjernes. `task_id` blir NOT NULL.
- `DocumentTransfer.godkjenning_id` fjernes. Ingen kode skriver den.

### 6.3 Eksisterende Kontraktssaker og GM-saker

Det finnes i dag to slags saker:
- **GM-malen** fra modulen `godkjenning` har `domain = "bygg"` og ingen `subdomain` (`PROSJEKT_MODULER`).
- **Kontraktssak-maler** har `subdomain = "kontrakt"` (`mal.ts` `LOVLIG_SUBDOMAIN`), med eget segment i Oppgaver.

**Vedtatt (Kenneth S1 ja, 2026-12-19): begge gjøres om til godkjenningssaker.**
- Malene får `category` og `domain` «godkjenning» og mister `subdomain = "kontrakt"`.
- Hver sak får en rad i sakstabellen. Backfillen velger på malens id (diskriminerende WHERE).
- **Prefikset er fritt.** En mal er godkjenningsmal fordi `category`/`domain` er «godkjenning», aldri på grunn av
  prefikset. Prefikset «GM» brukes bare i migreringens engangs-backfill for å finne den gamle GM-malen
  (`20261219120000_godkjenning_steg1`). Ingen kode leser `prefix = 'GM'` etterpå; `PROSJEKT_MODULER` bruker «GM»
  bare som forslag til prefiks når modulen aktiveres. En godkjenningsmal med annet prefiks opprettes som godkjenningssak
  (`godkjenning-tilgang.integration.test.ts`, prefiks «TEO»).
- Sakene flytter fra Oppgaver til siden «Godkjenning», og segmentet «Kontraktssak» i Oppgaver forsvinner.
- De som i dag ser en sak uten å være i flyten, mister den.

**Før migreringen** måles på test og prod: antall saker pr. mal, og hvem som mister tilgang (bruker, sak og grenen
som ga tilgangen). Listen legges fram for Kenneth før migreringen kjøres. Antallet er ❓ ikke målt.

## 7. Senere — står i BACKLOG til grunnmuren er i bruk

| Del | Innhold | Avhenger av |
|---|---|---|
| **Bytte til ProAdm** | Firmavalget i UI. Nye prosjekter får underprosjekter bare fra ProAdm. Import av saker og typer. Avvik etter sending varsles (A.22) | ProAdm-dialogen |
| **Timer tilbake til ProAdm** | Timer pr. arbeider pr. underprosjekt, på `detaljEksport` (`apps/api/src/routes/timer/rapport.ts`). Formatet bestemmes av ProAdm | ProAdm-dialogen |
| **Lenke fra timer til saken** | For den som kan lese saken: merket åpner saken. Serveren sier om brukeren har tilgang | Leveranse 2 |
| **Malbygger a1** | Seksjon merket med ledd: felter som åpner seg ved retur fra byggherren, f.eks. beløp | B5 |
| **Malbygger a2** | Byggherren lager felter selv i dokumentet | B5, etter a1 |
| **Armer (b1)** | Barnedokument fra et ledd, med egen flyt og egen tilgang (f.eks. prisberegning fra UE) | B6 |
| **Drømmescenario** | ProAdm-import oppretter en godkjenningssak automatisk (`timer.md` § Drømmescenario) | ProAdm-import |

## 8. Leveranser i rekkefølge

| # | Leveranse | Innhold | Størrelse |
|---|---|---|---|
| **1** | **Dokumenttypen** (web + API) | `category`/`domain` «godkjenning», sakstabell og migrering steg 1 (§ 6.1). Sperren for godkjenningssaker og firmainnstillingen (§ 2.5, § 3.3) med tester. Modulen seeder GM-malen som godkjenningsmal uten egen flyt; malen kobles til flyter som andre maler (Kenneth 19.12). Eksisterende saker gjøres om (§ 6.3). Egen side «Godkjenning», ute av Oppgaver. 🟡 Bygget, ikke merget: migrering `20261219120000_godkjenning_steg1`, sperren i `avgjorDokumentTilgang`/`godkjenningsSperre`, godkjenningsmaler i flytoppsettets «+ Legg til mal» (`oppsett/produksjon/dokumentflyt/page.tsx`), sidene `[prosjektId]/godkjenning` og `oppsett/produksjon/godkjenningsmaler`. Mobilens `kode` (§ 6.1) flyttet til leveranse 3 | L |
| **2** | **Underprosjekt fra saken + merket på web** | Knappen og dialogen (§ 5.1), `kode`, `kilde = "sitedoc_godkjenning"`, merket i alle timer-visninger på web (§ 5.2), manuell stenging for registrator, prosjektadmin og firmaadmin (§ 4) | M |
| **3** | **Mobil** | Merket og `kode` i velgeren og visningene, offline (§ 5.3). Saken på telefonen via dagens oppgaveskjerm, med filteret fra leveranse 1 | M |
| **4** | **Utfall** | «Godkjent» / «Delvis godkjent» / «Avvist» som handling, «Midlertidig godkjent» som status (§ 4), utfallskolonnen, «Hos byggherre», `kostnadSnapshot` ved sending | S–M |
| **5** | **Migrering steg 2** | § 6.2, release etter at 1–2 er i prod | S |

Leveranse 1 er minste nyttige: saken er lukket før noe kobles til timer. Leveranse 2 gir Kenneths kobling. Byttet til
ProAdm bygges senere (§ 7). Det eneste som bygges for det nå, er `underprosjektKilde` og `kode`.

## 9. Spørsmål og svar

**Besvart:**
- **B1 — felles ord:** «Godkjenning» for typen, «Underprosjekt» mot arbeideren (vedtak 1).
- **B2 — oppgave + sakstabell eller egen tabell:** oppgave + sakstabell (vedtak 1).
- **B3 — eget underprosjekt for hver sak:** nei, sakens registrator velger med knappen. Det gjelder også teknisk
  avklaring. Grunnlaget er Kenneth (*«som kan bli koblet»*) og knappen i `timer.md`.
- **B7 — hvem oppretter saken:** første ledd i flyten (`dokumentflyt.md` § Godkjenning). Felt-opprettet sak kommer
  med ProAdm-importen (A.24).
- **S1 — eksisterende GM-saker og Kontraktssaker:** gjøres om til godkjenningssaker, etter måling lagt fram for
  Kenneth (§ 6.3). Kenneth 2026-12-19: *«Ja»*.
- **S2 — hvem stenger timeføringen:** registrator, prosjektadmin og firmaadmin (§ 4). Kenneth: *«S2 fabels
  anbefaling»*.
- **B4 — «midlertidig godkjent»:** egen status, i leveranse 4 (§ 4). Kenneth: *«B4 fabels anbefaling»*.
- **Flytting til en annen flyt:** som i dag (§ 3.4). Kenneth: *«som i dag»*. Funnet fra 2026-12-19 om at
  `kanByttFlyt` lar flere enn admin bytte flyt, er dermed ikke et avvik.
- **Firmaansvarlig:** leser godkjenningssaker som i dag, også i flyter hen ikke står i (§ 3.1). Kenneth 2026-12-19:
  *«ja, som i dag»*.
- **Uavhengig av dokumentflyt-gjennomgangen:** specen venter ikke på den og endrer ikke tilgangen til oppgaver og
  sjekklister. Kenneth 2026-12-19: *«Vi endrer ikke dokumentflyten nå»*.
- **Gruppe i flyten:** en gruppe som er medlem av flyten, gir tilgang (§ 3.1). Kenneth: *«hvis en gruppe er gitt
  tilgang i en dokumentflyt skal denne selvsagt også ha tilgang.»*

**Venter til malbyggeren tas (§ 7). Spørres ikke nå:** B5 (a1 eller a2) og B6 (armer). Ingen av dem trengs for
leveranse 1–5.

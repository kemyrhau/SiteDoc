# Utredning — fremtidig Godkjenning-modul

> 🔴 **Hele fila er utredning, ikke bygget.** Fabel 2026-12-02. Målt mot develop @ `2764a849` (lest, ikke kjørt).
> Kenneth velger i § 8. Ingen kode før svarene er gitt.

> **Kenneth 2026-12-02, ordrett (utdrag):** *«Jeg har definert en dokumentflyt i prosjekt som heter Godkjenning <->
> dette er det samme som underprosjekt i timemodulen. Svakheten er gjennkjennelighet i sitedoc.no for mennesker. Vi
> trenger et felles ord»* · *«Godkjenning skal ikke blandes direkte sammen med andre oppgaver. Godkjenning skal ha
> oppgavens egenskaper.»* · *«jeg mener dette er en egen modul og skal håndteres deretter.»* · *«evaluer det som står
> over og lag et dokument som forklarer dette som fremtidig Godkjennings modul. Vurder omfang og hvor mye vi kan
> gjenbruke»*. Hele teksten står i `relay/inbox-fabel.md`, posten 2026-12-02.

**Kort fortalt:**
- **Egen modul:** ja. Den skal ha egen side, egne rettigheter og egen av/på-bryter. Den skal likevel bruke samme
  dokumentflyt-motor, samme malbygger og samme oppgave-egenskaper som i dag. Egen modul betyr ikke egen motor.
- **Mye kan gjenbrukes:**
  - flytmotoren med ledd frem og tilbake;
  - malbyggeren;
  - modulbryteren og malen «Godkjenning» (GM);
  - underprosjektet i timer;
  - timeeksporten.
- **Mye mangler:**
  - Ingen kode bruker `Godkjenning`-tabellen.
  - Ingen kan opprette et underprosjekt.
  - Det finnes ingen kobling til ProAdm.
- **Navnevedtaket A.31:** «Godkjenning» ble omdøpt til **Avklaring** 2026-05-28. Det må avgjøres på nytt (§ 2).

---

## 1. Hensikt og avgrensning

Hensikt, i Kenneths ord:

| Hva | Kenneth |
|---|---|
| **Utfall** | En dokumentflyt som ender i et *«avvist krav eller et godkjent og fakturerbart krav»* |
| **Partene** | *«byggherre og entreprenør. Og/eller mellom entreprenør og underentreprenør/sideentreprenør»*. Altså BH↔TE og TE↔UE/SE |
| **Timer** | *«ment å registrere timer på krav via underprosjekt»* |
| **ProAdm inn** | *«import fra proadm av endringsmelding, varsel om endring, varsel, regningsarbeid med mere»* |
| **ProAdm ut** | *«rapportere fra timelisten tilbake til proadm hvor mange timer en arbeidstaker brukte på hver av disse»* |
| **Opprettes også i SiteDoc** | *«I tillegg må vi kunne opprette samme typer her i sitedoc via malbyggeren»* |
| **Isolert** | *«skal ikke blandes direkte sammen med andre oppgaver»*, men *«skal ha oppgavens egenskaper»* |

**Avgrensning:**
- Saken følger kontraktsforholdet fra varsel til utfall. Fakturering og økonomistyring blir i ProAdm.
- SiteDoc gir saken, flyten mellom partene og timene, og sender timene tilbake. SiteDoc lager ikke tilleggsnota eller
  faktura.
- **Teknisk avklaring (TE)** hører med. Kenneth 2026-05-26 (BACKLOG § Avklaring-modul): *«Et dokument starter som
  Teknisk avklaring og kan eskalere til Økonomisk krav»*.
- **Ingen etterkontroll.** Som for sjekklister (vedtak 2026-09-18) dokumenterer saken det som er avtalt og utført.

## 2. Felles ord

**Problemet:** én ting har i dag fire navn.

| Hvor | Navn i dag | Kilde |
|---|---|---|
| Dokumentflyt, prosjektmodul | «Godkjenning» | `packages/shared/src/types/index.ts:507-513` (modul `godkjenning`, mal «Godkjenning», prefiks GM) |
| Timer, nedtrekk | «Underprosjekt» | `terminologi.md:209`, `fase-0-beslutninger.md` § A.1 |
| Malbygger, typevalg på oppgave-mal | «Kontraktssak» | `subdomain="kontrakt"`, `apps/api/src/routes/mal.ts:205`; segment i Oppgaver `apps/web/src/app/dashbord/[prosjektId]/oppgaver/page.tsx:258` |
| Vedtak, ikke bygget | «Avklaring» | `fase-0-beslutninger.md` § A.31 (2026-05-28), BACKLOG § Avklaring-modul |

**ProAdm og standarden:**
- **ProAdm** (Gemini ProAdm-databladet, Volue) bruker «Tillegg, avvik og endringer» og «Tillegg- og
  endringsmeldinger». Godkjente tillegg gir «tilleggsnota». Om SmartDok sier databladet: «Eventuelle tilleggstimer
  overføres direkte til tilleggsmeldingen.»
- **NS 8405/8407** bruker varsel, endringsordre, krav om endringsordre og regningsarbeid.

**Ordene som ikke passer:**
- **Godkjenning** kolliderer med statusen `godkjent`, som alle dokumenter har. Det var grunnen til A.31.
- **Underprosjekt** leses som et lite prosjekt, ikke som en sak. Det er Kenneths innvending.
- **Tillegg** kolliderer med Timer-tillegg (lønnstillegg, `SheetTillegg`), som arbeideren ser hver dag.
- **Avklaring** (A.31) passer for TE, men dårlig for et økonomisk krav. ProAdm bruker det ikke.

**Kandidater, rangert:**

| # | Ord | I timer-nedtrekket | For | Mot |
|---|---|---|---|---|
| **1** | **Kontraktssak** | «Kontraktssak: RA-3 Ekstra grøft» | Finnes alt i malbyggeren og Oppgaver (siden 17.09). Dekker TE, varsel og krav. Kolliderer ikke med noe | Lengre og mer kontorpreget enn «endring» |
| 2 | **Endring** | «Endring: EM-12 Ekstra grøft» | Kjerneordet i NS 8407 og ProAdm. Kort | «Endring» brukes overalt ellers («endringer lagret», endringslogg). TE er ikke alltid en endring |
| 3 | **Krav** | «Krav: VE-4 …» | Kenneths eget ord («oppretter et krav», «timer på krav») | Et varsel og en TE er ikke krav ennå |

**Anbefaling: Kontraktssak.**
- Ordet er alt bygget og vist, så det kommer ikke et femte navn. Det dekker hele livsløpet fra TE til krav, og
  arbeideren ser uansett typen og nummeret.
- **Typelista under ordet:** endringsmelding, varsel om endring, varsel, regningsarbeid, teknisk avklaring, med mer.
  Den er utvidbar, fordi `ExternalCostObject.proAdmType` er en fri streng (`schema.prisma:2815`).
- **Det som må rettes når ordet er valgt:**
  - modulnavnet «Godkjenning»;
  - timer-nedtrekket «Underprosjekt»;
  - A.31 i `fase-0-beslutninger.md` og raden i `terminologi.md`.
- **Koden beholder sine navn:** `ExternalCostObject` (A.1-mønsteret: presist navn i kode, bransjeord i UI).

## 3. Egen modul — ja

**Råd:** Godkjenning (heretter *saken*) blir en egen prosjektmodul. Den bygges på samme motor, malbygger og
oppgave-egenskaper som i dag, slik HMS er det.

| Krav | Hvorfor egen modul | Hva som alt finnes |
|---|---|---|
| **Isolert fra andre flyter** | Et krav mot BH må aldri havne i en vanlig oppgaveflyt eller hos en annen faggruppe | `dokumentflyt.md` § 2 Godkjenning: «Godkjenning kan aldri … Flyttes til en sjekklisteflyt eller oppgaveflyt». «Bundet flyt» finnes: `Dokumentflyt.bundet`, `schema.prisma:1735-1745` |
| **Egne rettigheter** | BH skal se kravene han er part i og ikke prosjektets øvrige oppgaver. Beløp er sensitive | Synlighet følger flytmedlemskap (`byggTilgangsFilter`). Egen modul gir eget filter og egen liste |
| **Av/på pr. prosjekt** | Mange prosjekter har ingen krav | Modulen `godkjenning` finnes i `PROSJEKT_MODULER` (`types/index.ts:507`) og seeder malen GM |
| **Egen liste og egen side** | «Skal ikke blandes» med oppgaver | Finnes ikke. I dag er saken en vanlig oppgave, i beste fall i segmentet «Kontraktssak» i Oppgaver |

**Funksjonsendring (meldt):** i dag ligger en Kontraktssak i Oppgaver, bak segmentet. Som egen modul flytter den ut av
Oppgaver og inn i modulens egen side.

### 3.1 Hvordan saken lagres — det viktigste valget

`model Godkjenning` (`schema.prisma:1582-1625`) ble laget i fase 0 som et parallelt dokument ved siden av `Task`. Den
mangler det som gjør en oppgave til en oppgave:
- tittel og nummer;
- `data` (malfeltene);
- flytposisjonen (`aktivPosisjon`, `retning`, `terminal`, `sendt`);
- tegning, bilder og papirkurv.

`Task` har alt dette (`schema.prisma:1487-1530`), og det samme har oppgaverutene (`apps/api/src/routes/oppgave.ts`,
2 560 linjer), mobilen og PDF-en.

| | A. Saken *er* en oppgave + én sakstabell (anbefalt) | B. Egen tabell fra bunnen |
|---|---|---|
| **Lagring** | `Task` med Kontraktssak-mal. `Godkjenning` blir en sakstabell 1:1 mot oppgaven (`taskId`), med det bare saken har: underprosjekt, intern- og BH-referanse, type og utfall | `Godkjenning` får alle oppgavefeltene og egne ruter |
| **Oppgavens egenskaper** | Får alt på kjøpet: web, mobil, offline, PDF, flyt | Må bygges på nytt eller kopieres. To versjoner å vedlikeholde |
| **Isolert** | Modulens filter (malens `subdomain`), bundet flyt og egen side | Isolert av natur |
| **Migrering** | Ja: `taskId` på `godkjenninger` + rename etter § 2. Tabellen er tom, så data går ikke tapt | Ja: mange kolonner |
| **Størrelse** | M–L | XL |

**Anbefaling: A.** Kenneth: *«skal ha oppgavens egenskaper»*. Det får vi bare uten dobbel kode hvis saken er en
oppgave. Isolasjonen ligger i modulen, ikke i tabellen.

## 4. Kenneths eksempel steg for steg — hva motoren klarer i dag

Motoren er posisjonsmodellen:
- leddene har nummer (`DokumentflytMedlem.steg`);
- dokumentet går frem, tilbake eller på tvers (`Task.retning`, `packages/shared/src/utils/flytPosisjon.ts:195`);
- `nesteLedd` (`:172`) og `forrigeBallLedd` (`:184`) finner neste ledd;
- `avledStatus` (`:225`) avleder statusen;
- en flyt slutter i `terminal` = godkjent, avvist, lukket eller avbrutt.

| # | Steg (Kenneth) | Ledd | I dag |
|---|---|---|---|
| 1 | *«jeg "registrator" oppretter et krav»* | 1 Registrator (TE) | ✅ Oppgave fra GM-malen. Felter: beskrivelse, begrunnelse, beløp, type, frist (`types/index.ts:521-536`) |
| 2 | *«sender det til min sjef … han sjekker»* | 2 Mellomsteg (TE, kontroll) | ✅ Ledd med `klassifisering="kontroll"` |
| 3 | *«sender videre til byggherre»* | 3 BH (godkjenner) | ✅ |
| 4 | *«Bygghere vurderer (avviser eller midlertidig godkjenner kravet)»* | 3 | 🟡 Avvis finnes (`terminal="avvist"`). **«Midlertidig godkjent» finnes ikke.** Godkjent er bare en sluttstatus |
| 5 | *«dersom midlertidig godkjenner -> sender tilbake til meg»* | 3 → 1 | ✅ Tilbake finnes (`retning="tilbake"`) |
| 6 | *«Byggherren trenger "nye" felter som følger med … tilbake»*, f.eks. *«felt for penger»* | 3 legger til, 1 fyller ut | 🔴 **Finnes ikke** (§ 5a) |
| 7 | *«"jeg -> entreprenøren" fyller ut tilleggsopplysninger … sender tilbake til byggherren»* | 1 → 3 | ✅ Flyten. 🔴 Feltene fra steg 6 |
| 8 | BH avgjør | 3 | ✅ `terminal` godkjent eller avvist. 🔴 «Godkjent og fakturerbart» er ikke skilt fra en vanlig godkjent oppgave |

**Konklusjon:**
- Eksempelet er en rett linje med retur, og det klarer motoren i dag.
- Det som mangler, er tre ting:
  - statusen «midlertidig godkjent»;
  - feltene BH legger til (§ 5a);
  - et sakutfall som skiller avvist fra godkjent og fakturerbart.
- «Armer» trengs først når flere parter skal fylle ut hver sin del samtidig (§ 5b).

## 5. Utvidet malbygger (BACKLOG — vurderes, bygges ikke nå)

Kenneth: *«Denne nye malbyggeren er egentlig to forskjellige ting»*.

### 5a. Felter som legges til underveis og følger dokumentet tilbake

**I dag:**
- **Feltene eies av malen** (`ReportObject`, `schema.prisma:1270`). Verdiene ligger i `Task.data`.
- **Redigering styres pr. ledd, ikke pr. felt:** `DokumentflytMedlem.kanRedigere` og `låsesEtterPasseringer`
  (`apps/api/src/routes/dokumentflyt.ts:316-317, 633-647`). `dokumentflyt.md` § 5 beskriver per-ledd-låsing som
  «fremtidig».
- Et felt vet ikke hvilket ledd det hører til.

**To måter å forstå Kenneth på:**

| | a1. Feltene står i malen, merket med ledd | a2. BH lager feltene selv i dokumentet |
|---|---|---|
| **Slik virker det** | Malbyggeren får «Fylles ut av: ledd 3 (BH)» eller «Vises fra: retur fra BH» på en seksjon. Seksjonen åpner seg når dokumentet passerer leddet | BH trykker «+ Be om opplysning» i dokumentet, velger felttype (beløp, tekst, ja/nei, vedlegg) og skriver spørsmålet. Feltet følger med tilbake |
| **Gjenbruk** | Malbyggeren og seksjonene (`ReportObject.parentId` + `config`). Trolig uten migrering (ledd i `config`) | Felttypene fra malbyggeren. Krever dokumenteide felter (ny lagring, migrering) |
| **Rapport og ProAdm** | Faste felter kan kobles til ProAdm (beløp → tilleggsmelding) | Fritt laget felter er vanskelige å rapportere på |
| **Størrelse** | M | L |

**Anbefaling: a1 først.**
- Malen bestemmer, så alle krav på prosjektet ser like ut. Beløpsfeltene kan rapporteres og mappes mot ProAdm.
- a2 kan komme oppå senere for spørsmål malen ikke dekket.
- a1 følger også linja «forhåndsdefinerte valg fremfor fritekst».

### 5b. Flyt som ikke er en rett linje — «armer» og foreldre/barn

**I dag:**
- Flyten er en rekke ledd (`steg` 1, 2, 3 …). Dokumentet kan gå frem, tilbake og på tvers.
- Det kan ikke være på to steder samtidig, og det finnes ingen forgreninger.
- **Foreldre/barn finnes ett sted:** en oppgave kan fødes fra et sjekklistefelt (`Task.checklistId`,
  `Task.checklistFieldId`, `schema.prisma:1516-1517`).

**To måter å bygge det på:**

| | b1. Barnedokument (anbefalt) | b2. Forgreinet flyt i samme dokument |
|---|---|---|
| **Slik virker det** | Fra et ledd kan BH eller TE starte en *arm*: et barn med egen liten mal og egen flyt, f.eks. «Prisberegning fra UE» eller «Vurdering fra rådgiver». Saken (forelderen) viser barnas status og venter til de er ferdige. Barnets felter vises i saken | Flytmalen tegnes som et tre. Dokumentet står i flere ledd samtidig og slås sammen igjen |
| **Gjenbruk** | Hele motoren, én flyt pr. barn. Samme mønster som oppgave fra sjekkliste. Ny kobling forelder–barn | Ny motor: posisjon blir flere posisjoner, ny `avledStatus`, ny ballregel. Berører alle dokumenttyper |
| **Isolert** | Hvert barn har sin egen flyt og sine egne rettigheter (UE ser bare sitt barn) | Alle parter i samme dokument. Isolasjon pr. arm må bygges |
| **Størrelse** | L | XL |

**Anbefaling: b1.**
- Kenneth: *«ulike trær tilføyer noe forskjellig informasjon»* og *«isolasjon fra andre flyter»*. Begge deler
  får vi med barnedokumenter uten å røre motoren som alle dokumenttyper bruker.

## 6. Målt gjenbruk mot koden

| Del | Finnes | Status | Gjenbruk |
|---|---|---|---|
| `model Godkjenning` | `schema.prisma:1582-1625`: `externalCostObjectId` (:1593), `internRef`, `byggherreRef`, `kortNavn`, `godkjentVed`, `endretEtterSending` | 🔴 **Tom og ubrukt.** Ingen kode i `apps/` eller `packages/` leser eller skriver den (`grep "\.godkjenning\."` gir 0 treff) | Blir sakstabellen (§ 3.1 A). Navn etter § 2 |
| `DocumentTransfer.godkjenningId` + `kostnadSnapshot` | `schema.prisma:1631, 1646` | 🔴 Bare skjemafelt, 0 skrivere | `kostnadSnapshot` (beløp ved hver sending) er nyttig: A.22 «ProAdm vinner med varsel» bygger på det. `godkjenningId` blir overflødig med § 3.1 A (transfer går på `taskId`) |
| `ExternalCostObject` (underprosjekt) | `schema.prisma:2808-2842`: `proAdmId` påkrevd (:2813), `proAdmType` fri streng (:2815), `kilde` (:2818), `timerregistreringApen` (:2822), unik `[organizationId, proAdmId]` (:2842) | 🟡 **Kan bare leses.** Ruteren har bare `list` (`apps/api/src/routes/eksternKostObjekt.ts:45`). Ingen `create` i produksjonskoden, bare i tester | Kjernen for timer på saken. Mangler opprettelse: saken bør lage underprosjektet selv (ett klikk). `proAdmId` er påkrevd, så en sak laget i SiteDoc trenger egen referanse til ProAdm matcher (A.24) |
| Timeradene | `externalCostObjectId` på timer, tillegg, utlegg og maskin: `packages/db-timer/prisma/schema.prisma:256, 431, 518, 628` (+ forslag :380) | ✅ Arbeideren velger underprosjekt i jobbskjemaet (`apps/web/src/app/dashbord/timer/[id]/JobbSkjema.tsx`) | Uendret. Bare ordet i nedtrekket endres (§ 2) |
| Timer pr. sak tilbake | `detaljEksport` (`apps/api/src/routes/timer/rapport.ts:417`) tar med underprosjektet på radene (:511, :621-624) | 🟡 Tallene finnes. Ingen eksport i ProAdm-format | Grunnlag for «timer pr. arbeider pr. sak». Formatet avgjøres i ProAdm-dialogen |
| ProAdm-import | — | 🔴 Finnes ikke | Ny. Avhenger av ProAdm (§ 7) |
| Modulen | `godkjenning` i `PROSJEKT_MODULER` (`types/index.ts:507`), mal GM med emner og 16 objekter (:513-536) | ✅ Kan slås på pr. prosjekt. 🔴 Lager ingen flyt (BACKLOG: 0 rader i `DokumentflytMal` i prod 2026-05-26) | Utvides som HMS: modulen seeder mal + flyt for BH↔TE og TE↔UE |
| Kontraktssak | `subdomain="kontrakt"` (`mal.ts:205, 229, 521`), segment i Oppgaver (`oppgaver/page.tsx:258, 276`) | ✅ Merget 17.09 (`historikk-2026-10.md`) | Modulens filter: «Kontraktssak»-maler hører til modulen |
| Flytmotoren | `flytPosisjon.ts` (`nesteLedd` :172, `forrigeBallLedd` :184, `avledStatus` :225), `isValidStatusTransition` (`utils/index.ts:523`), bundet flyt | ✅ Frem, tilbake, på tvers, avvis | Hele. Ny: «midlertidig godkjent» og sakutfall |
| Malbyggeren | `ReportTemplate` (:1222), `ReportObject` med `parentId` (:1270) | ✅ | Hele. Ny: ledd på seksjon (§ 5a) |
| Dagens «Godkjenning» på test | En vanlig `Task` fra GM-malen i flyten «HE -> BH - Varsel om krav» | ❓ Orkestratorens måling, ikke målt av Fabel (ingen DB-tilgang) | Bekrefter at saken i praksis alt er en oppgave (§ 3.1 A) |

## 7. Omfang i faser

| Fase | Innhold | Størrelse | Avhenger av ProAdm |
|---|---|---|---|
| **0. Vedtak** | Ordet (§ 2), lagringen (§ 3.1), svarene i § 8. A.31, `terminologi.md` og BACKLOG § Avklaring-modul rettes | S (docs) | Nei |
| **1. Modulen på dagens motor** | Egen side og liste, ute av Oppgaver. Opprett sak = oppgave + sakstabell + underprosjekt i ett klikk. Typeliste. Utfall «avvist» / «godkjent og fakturerbart». Saken i timer-nedtrekket. Modulen seeder mal og flyt for BH↔TE og TE↔UE. Migrering: `taskId` + navn. Web | L | Nei |
| 1m. Mobil | Lista og saken på telefonen (oppgaveskjermen finnes: `apps/mobile/app/oppgave/`). Underprosjektet er alt i timer | M | Nei |
| **2. Timer tilbake** | Rapport: timer pr. arbeider pr. sak, på `detaljEksport`. Format etter ProAdm | S–M | **Ja, formatet** |
| **3. ProAdm-import** | Saker og typer inn fra ProAdm. Avvik etter sending varsles (A.22) | M | **Ja, alt** |
| **4. Malbygger a1** | Ledd på seksjon: felter som åpner seg ved retur fra BH. «Midlertidig godkjent» | M | Nei |
| 5. Malbygger a2 | BH lager felter selv i dokumentet | L | Nei |
| 6. Armer (b1) | Barnedokument fra et ledd, med egen flyt | L | Nei |

**Rekkefølge:**
- Fase 0 → 1 → 4 gir Kenneths eksempel uten ProAdm.
- Fase 2 og 3 venter på ProAdm-dialogen. Ifølge databladet tar ProAdm alt imot timer pr. aktivitet pr. prosjekt fra
  SmartDok, og tilleggstimer går til tilleggsmeldingen.
- **Spørsmål til ProAdm:** kan SiteDoc levere på samme måte som SmartDok?
- Fase 5 og 6 står i BACKLOG til fase 4 er i bruk.

## 8. Spørsmål til Kenneth

**B1 — Hvilket felles ord?**
- *Skjermen i dag:* «Godkjenning» i modulen, «Underprosjekt» i timer, «Kontraktssak» i malbyggeren og
  Oppgaver.
- *Ved Kontraktssak (anbefalt):* modulen, timer-nedtrekket og lista heter «Kontraktssak», med typen under. A.31
  («Avklaring») rettes.
- *Ved Endring eller Krav:* samme, med det ordet. «Kontraktssak» i malbyggeren byttes også.
- *Anbefaling:* Kontraktssak (§ 2).

**B2 — Er saken en oppgave med en sakstabell (A) eller en egen tabell (B)?**
- *Ved A:* oppgavens egenskaper på web, mobil og PDF kommer med. Størrelse M–L.
- *Ved B:* alt bygges for seg. Størrelse XL, og to versjoner må vedlikeholdes.
- *Anbefaling:* A (§ 3.1).

**B3 — Får hver sak alltid sitt eget underprosjekt, også en teknisk avklaring uten økonomi?**
- *Ved ja:* timer kan føres på alt, også TE. Lista i timer-nedtrekket blir lengre.
- *Ved nei:* underprosjektet lages først når saken blir et økonomisk krav (eskalering). TE får ikke timer.
- *Anbefaling:* ja. Arbeidet på en TE er også tid noen kan kreve betalt senere.
- *Følge:* nedtrekket viser bare åpne saker (`timerregistreringApen`).

**B4 — Skal «midlertidig godkjent» være en egen status?**
- *Ved ja:* BH sender tilbake med status «midlertidig godkjent», og TE ser at saken er godtatt i prinsippet.
- *Ved nei:* BH sender tilbake med kommentar. Statusen er bare «returnert».
- *Anbefaling:* ja. Kenneths eksempel skiller det fra avvist og fra endelig godkjent.

**B5 — Står tilleggsfeltene i malen (a1), eller lager BH dem selv (a2)?**
- *Ved a1:* malen bestemmer, og feltene åpner seg ved retur. Feltene kan mappes mot ProAdm.
- *Ved a2:* BH står fritt, men feltene kan ikke rapporteres.
- *Anbefaling:* a1 først (§ 5a).

**B6 — Er en «arm» et eget barnedokument med egen flyt (b1), eller samme dokument på flere steder (b2)?**
- *Ved b1:* hver part ser bare sitt barn. Motoren røres ikke.
- *Ved b2:* alle parter er i samme dokument, og motoren må bygges om for alle dokumenttyper.
- *Anbefaling:* b1 (§ 5b).
- *Til avklaring:* et konkret eksempel på en arm du trenger (hvem, hvilke felter) vil avgjøre dette.

**B7 — Hvem kan opprette en sak?**
- *Skjermen i dag:* alle som kan opprette oppgaver fra GM-malen. Underprosjekt kan ingen opprette.
- *Ved registrator:* bare første ledd i flyten oppretter (`dokumentflyt.md` § 2 Godkjenning). Arbeideren velger
  bare blant eksisterende saker.
- *Ved også arbeider i felt:* arbeideren kan starte en sak fra timeføringen («felt-opprettet», A.24). Saken går til
  registrator.
- *Anbefaling:* registrator nå. Felt-opprettet kommer når ProAdm-importen finnes, så dobbeltsaker kan matches.

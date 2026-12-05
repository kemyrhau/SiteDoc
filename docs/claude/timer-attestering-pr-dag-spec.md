---
name: timer-attestering-pr-dag-spec
description: Spesifikasjon for B118 — attestering pr. dag i stedet for pr. kort og utvalg, og attesteringsrekkefølge (prosjektleder → lønnsansvarlig) som firmainnstilling. Måler dagens kode (web, API, telefon, eksport), beskriver modellen Kenneth satte 2026-12-06, gir tre alternativer med skisser og rangert anbefaling, og spørsmål til Kenneth.
sist_verifisert_mot_kode: 2026-12-06
eier: fabel (plan-eier) — orkestrator gater, Kenneth vedtar
status: 🟡 spec, ikke bestilt. Venter på Kenneths svar på S1–S4 nederst
---

# B118 — attestering pr. dag og attesteringsrekkefølge

> **Hjemmel:**
> - Kenneth 2026-12-02 (B118, `BACKLOG.md:43-68`): «Vi skal attestere en dag, ikke kort for kort. vi kan ikke redigere et kort uten at vi risikerer å måtte røre et attestert kort».
> - Kenneth 2026-12-06 (via orkestrator, `relay/inbox-fabel.md`): «vi må attestere pr dag-> en prosjektleder som attesterer sine prosjekter, får sine rader merket med godkjent. han ser også hele dagen samlet. Neste attestator får attesterte rader ferdig merket som godkjent -> men må attestere dagen sin også for egne prosjeter. Har vi en attesteringsrekkefølge? -> bør vi ha det? 1. prosjektleder attesterer 2. Lønnsansvarlig attesterer -> bør vi ha dette som en firmainstilling?»
> - Kenneth 2026-12-06: «prosjektlederen er i samme firma som arbeidstaker og attestering av arbeideresn timer må sess i sin helhet» (`vedtak-timer-web.md` § Dagsvisningen pkt 8).
>
> **Målt:** `origin/develop` @ `af2d8a2a`, 2026-12-06, bare lesing. «Koden gjør» er lest i koden.
>
> **Skisser:** `skisser-web-timeforing/skisser-b118.html?steg=idag|a|b|c`, med bildene `b118-*.png` i samme mappe. Navn, prosjekter og tider i skissene er eksempler.

## 1. Kort svar

- **Det meste av Kenneths modell finnes allerede.**
  - Prosjektlederen attesterer bare linjene på sine prosjekter og ser hele dagen.
  - Neste attestant ser de attesterte jobbene merket med navn og tid.
  - Dagen blir attestert når siste linje er attestert.
- **Det som bryter med «pr. dag»:**
  - På web kan man attestere ett kort («✓ Attester kort») og et utvalg av kort på tvers av dager («Attester utvalget»).
  - Telefonen krysser av pr. linje.
- **Det som mangler:** en rekkefølge. I dag kan firma-admin attestere før prosjektlederen, og den som tar siste linje, gjør dagen attestert.
- **Anbefaling:**
  1. **Leveranse 1:** attestering pr. dag på web, server og telefon (alternativ A). Ingen migrering.
  2. **Leveranse 2:** firmainnstillingen «Rekkefølge for attestering» med «Ett trinn» som standard og «To trinn» som valg (alternativ B). Én additiv kolonne.

## 2. Koden i dag

### 2.1 Datamodell

| Hva | Koden | Kilde |
|---|---|---|
| Status på dagsseddelen | `draft` · `sent` · `returned` · `accepted`. Sedelen har ett `attestertAvUserId`/`attestertVed`, som overskrives av den som attesterer siste linje | `packages/db-timer/prisma/schema.prisma:194`, `:206-207` |
| Status pr. linje | `attestertStatus` (`pending` · `attestert` · `returnert` · `erstattet`) med hvem, når og snapshot, på timer, tillegg og maskin | `schema.prisma:270-277`, `:434-439`, `:632-637` |
| Utlegg | Har ikke status pr. linje. Følger sedelens status | `schema.prisma:508-557` |
| Vare | Har bare `attestertSnapshot`, som ingen API-kode skriver. Låst via timeraden | `packages/db-varelager/prisma/schema.prisma:100-101`, `apps/api/src/routes/vareforbruk.ts:92-116` |
| Rett til å attestere | `ProjectMember.role = admin` eller `kanAttestere`. `erFirmaansvarlig` brukes ikke | `packages/db/prisma/schema.prisma:743-746`, `apps/api/src/routes/timer/dagsseddel.ts:351-356` |
| «Lønnsansvarlig» | Ikke en rolle. Det er navnet på `firma_admin` i sedelens firma | `dagsseddel.ts:364`, `apps/api/src/services/timer/attestantStatus.ts:13` |
| Firmainnstillinger for attestering | `tillattSelvAttestering` (standard nei), `tillattRedigerVedAttestering`, `fravaerAttesteresAvProsjektleder`. **Ingen innstilling for rekkefølge** (grep: 0 treff) | `packages/db/prisma/schema.prisma:416-430`, `:475-478` |

### 2.2 Server (`apps/api/src/routes/timer/dagsseddel.ts`)

- **`attesterRader` (`:11953`)**
  - Tar linje-id-er, også på tvers av sedler.
  - Krever: rett på linjene, ikke egen sedel, dagen er `sent`, ingen uavklart overlapp og ingen brudd på normtaket (`:12008-12036`).
  - Setter `accepted` når ingen timer-, tillegg- eller maskinlinje på sedelen står igjen (`:12133-12155`).
- **`attester` (`:13289`)**
  - Gjelder hele sedelen og krever rett på alle ventende linjer (`:13358`).
  - Setter `accepted` med en gang (`:13456`). Det er firma-admins vei.
- **`returner` → `returnerHeleDagen` (`:968-1052`)**
  - Retur gjelder alltid hele dagen. Rett på én ventende linje er nok.
  - Alle attesterte linjer går tilbake til `pending`.
  - Vedtatt av Kenneth 2026-12-03 og låst av `r33l-retur-hel-dag.integration.test.ts`.
- **`gjenaapneRader` (`:12595`)**
  - Gjenåpner attesterte linjer på `sent` og `accepted`.
  - `accepted` blir `sent` (`:12668`).
- **`gjenaapneAttestering` (`:12257`)**
  - Krever rett på alle prosjektene på sedelen.
  - Alle linjer går tilbake til `pending`.
- **Rekkefølge:** finnes ikke. Alle med rett kan attestere når som helst (`:338-406`).

### 2.3 Web (`apps/web/src/components/attestering/AttesteringTabell.tsx`)

| Nivå | Knapp | Hva den gjør | Kilde |
|---|---|---|---|
| Dag, prosjektleder | «Attester» | `attesterRader` med lederens ventende linjer på dagen; melder hvor mange linjer som står igjen til lønnsansvarlig | `:494-511` |
| Dag, firma-admin | «Attester» | `attester` på hele sedelen | `:534` |
| Dag | ↩ «Returner dag», ↺ gjenåpne, «Gjenåpne dagen» | Retur av hele dagen; gjenåpning | `:516-547` |
| **Kort / jobb** | **«✓ Attester kort»** | `attesterRader` med kortets ventende linjer | `:439-458` |
| **Utvalg** | **Avkrysning pr. jobb + «Attester utvalget (N)»** | Tar hele jobber, også på flere dager | `:1180-1182`, `attestering-tabell.ts:1100-1130` |
| Linje | Ingen knapp | — | `:553-560` |

- **Hele dagen vises:** linjer utenfor lederens prosjekter er nedtonet (`:1230`).
- **Statusikon pr. jobb (K3)** (`attestering-tabell.ts:1027-1075`, `StatusIkon.tsx:68-77`), med navn og tid:
  - attestert av deg
  - attestert av andre
  - sendes videre til prosjektleder eller lønnsansvarlig
  - ikke attestert
- **Fanen «Venter»:** en delvis attestert dag blir stående her, fordi status er fortsatt `sent` (`apps/web/src/app/dashbord/attestering/page.tsx:180-183`).

### 2.4 Telefon

- **Hvem:** bare firma-admin har attestering. En prosjektleder har ingen meny for det (`dagsseddel.ts:10567-10584`, `apps/mobile/app/(tabs)/mer.tsx:276-280`).
- **Attestering:** avkrysning pr. linje. Alle ventende linjer er krysset av på forhånd, uten prosjektfilter. «Attester valgte» kaller `attesterRader` (`AttesteringDetaljMobil.tsx:69-71`, `:95-115`, `:146-154`).
- **Retur:** hele dagen (`ReturnerModal.tsx:29`).
- **Mangler:** «hel dag» og gjenåpning finnes ikke på telefonen.

### 2.5 Arbeideren

- En sendt dag er låst (`dagsseddel.ts:323-327`).
- En attestert linje er stengt på server, web og telefon:
  - `krevIkkeLaast` (`:2705-2718`)
  - `erLaastRadStatus` (`packages/shared/src/utils/timerStatus.ts:96-98`)
  - `speilLaasteRader.ts`
- Arbeiderens «Gjenåpne» sperres når minst én linje er attestert (`:10053-10070`). Dette er vedtatt 2026-12-06: «kan gjenåpne dersom timene ikke allerede er attestert».

### 2.6 Kø og eksport

- **Kø:** følger arbeidsgiverens firma (H1, `:10250`).
  - Samme sendte dag står i køen til hver prosjektleder med en timerad på sine prosjekter, og hos firma-admin.
  - Lederen ser hele dagen, også rader på andre prosjekter. Dette er vedtatt riktig 2026-12-06.
- **Eksport til lønn:** tar bare attesterte linjer (`apps/api/src/routes/timer/rapport.ts:64-72`).
  - Timer, maskin og tillegg tas med pr. linje.
  - Utlegg tas med først når dagen er `accepted` (`:786`).
  - **En linje prosjektlederen har attestert, går altså til lønn i dag selv om dagen ikke er ferdig.**

### 2.7 Tester som låser dagens atferd

| Test | Låser | Røres av |
|---|---|---|
| `r33l-retur-hel-dag.integration.test.ts:191-265` | Retur gjelder hele dagen | Ingen |
| `w-b93-attestert-stengt…:182-217`, `v0-synk-attestert…:165-230` | Attestert linje er stengt for arbeideren og synken | Ingen |
| `firmagrense-attestering.test.ts:204-230`, `w10b-attestering-omfang…:305-345` | Firmagrense og omfang | Ingen |
| `attestering-tabell.test.tsx:2671-2720` (K3) | Statusikon med navn | Ingen (merket beholdes) |
| `attestering-tabell-modell.test.ts:200` (w10a), `attestering-tabell.test.tsx:149` (T43) | «Attester utvalget» tar hele jobber | **Leveranse 1**, med Kenneths ja (S1) |
| `eksport-kun-attesterte.integration.test.ts:219-268` | Eksport tar attesterte linjer | **Leveranse 2** utvider (to trinn) |
| — | «Alle linjer attestert → `accepted`» | Ingen test i dag. Leveranse 1 skriver den |

## 3. Modellen (Kenneth 2026-12-06)

| Spørsmål | Svar i modellen | I dag |
|---|---|---|
| Hva attesterer prosjektlederen? | Dagen, men bare linjene på sine prosjekter. Én knapp pr. dag | ✅ «Attester» på dagen. 🔴 Kort og utvalg kan også attesteres |
| Hva ser prosjektlederen? | Hele dagen, med andres linjer nedtonet | ✅ |
| Hva ser neste attestant? | Attesterte linjer merket «Attestert · navn dato» og sine egne ventende linjer | ✅ K3-ikonet |
| Når er dagen attestert? | **Ett trinn:** når siste linje er attestert, uansett hvem som tok den. **To trinn:** når lønnsansvarlig har attestert dagen etter at alle linjer er attestert | ✅ ett trinn. 🔴 to trinn finnes ikke |
| Hva skjer ved retur? | Hele dagen går til arbeideren, og alle attesterte linjer åpnes (vedtatt 2026-12-03). Prosjektlederne må attestere på nytt | ✅ |
| Hva er låst for arbeideren? | Hele den sendte dagen. Gjenåpning bare så lenge ingen linje er attestert | ✅ web og server. 🔴 `syncBatch` (ordre o13) |
| Hva er låst for prosjektlederen etter attesteringen? | Lederen kan trekke tilbake sin egen attestering (↺) til dagen er attestert. Etter det kan bare lønnsansvarlig gjenåpne | 🟡 `gjenaapneRader` lar lederen også gjenåpne på en attestert dag (`:12640`). Dette rettes i leveranse 2 når firmaet har to trinn |

**Ordet på merket:** Kenneth skrev «merket med godkjent». CLAUDE.md låser at attestering og godkjenning er to forskjellige ting: attestering gjelder lønn, godkjenning gjelder byggherrens kostnad (2026-04-26). Merket heter derfor «Attestert» i skissene. Se S3.

## 4. Alternativer

Skissene står side om side under, i bildeformat 1440 px.

### I dag

![I dag](skisser-web-timeforing/b118-idag.png)

### A — pr. dag, ett trinn (ingen rekkefølge)

![A](skisser-web-timeforing/b118-a.png)

- **Endres:**
  - «✓ Attester kort» utgår.
  - Avkrysningen flyttes fra jobb til dag. «Attester utvalget» blir «Attester valgte dager», og hver dag tar bare linjene attestanten har rett til.
  - Telefonen får én knapp pr. dag i stedet for avkrysning pr. linje.
- **Uendret:**
  - prosjektlederens «Attester» på dagen
  - firma-admins `attester`
  - retur av hele dagen
  - K3-merket
- **Konsekvens:**
  - Ingen kan lenger attestere halve dagen for et prosjekt og la resten stå.
  - En leder med to egne prosjekter samme dag attesterer begge med ett klikk.
  - Er ett kort feil, returneres hele dagen, slik det allerede gjøres.
  - Firma-admin kan fortsatt attestere før prosjektlederen.
- **Migrering:** ingen.

### B — pr. dag, firmainnstilling «To trinn» (anbefalt)

![B](skisser-web-timeforing/b118-b.png)

- **Innstillingen:** «Firmaoppsett → Timer → Attestering → Rekkefølge for attestering».
  - **Ett trinn** er standard og er nøyaktig A.
  - **To trinn:**
    1. Prosjektlederne attesterer sine prosjekter, som i A.
    2. Lønnsansvarlig (`firma_admin`) attesterer dagen.
- **Etter trinn 1:**
  - Dagen står i lønnsansvarliges kø som «Klar for lønn». Statusen er fortsatt `sent` med alle linjer attestert, og ingen ny statusverdi trengs.
  - Prosjektlederne ser dagen under «Attestert av deg».
- **Trinn 2:**
  - «Attester dagen for lønn» kaller `attester`, setter `accepted` og skriver `attestertAvUserId`/`attestertVed` på sedelen. Den blir da lønnsansvarlig, ikke siste prosjektleder.
- **Server:**
  - `attesterRader` setter ikke `accepted` når firmaet har to trinn.
  - `gjenaapneRader` avviser prosjektleder på en `accepted` dag.
- **Eksport:**
  - I et firma med to trinn tas linjer med først når dagen er `accepted`.
  - **Konsekvens:** lønn ser ikke prosjektlederens attesterte timer før trinn 2, med mindre «Ta med uattesterte» er valgt.
- **Bytte av innstilling:**
  - Fra to til ett trinn: dager som står «Klar for lønn», settes `accepted` i samme transaksjon. Ellers blir de stående i «Venter» for alltid.
  - Fra ett til to trinn rører ingen dag som allerede er attestert.
- **Retur i trinn 2:** som i dag. Hele dagen går til arbeideren, og prosjektlederne må attestere på nytt.
- **Migrering:**
  - Én kolonne: `OrganizationSetting.attesteringTrinn` (`"ett" | "to"`, standard `"ett"`). Additiv.
  - Et firma uten innstillingsrad leses som «Ett trinn», samme mønster som `tillattSelvAttestering`.
  - Ingen backfill trengs, fordi standarden er dagens atferd.
  - Testen som feiler når kolonnen er tom: et firma uten rad attesterer i ett trinn.

### C — pr. dag, alltid to trinn (ingen innstilling)

![C](skisser-web-timeforing/b118-c.png)

- **Regelen:** samme regel for alle firma.
- **Konsekvens:** et lite firma der samme person er prosjektleder og lønnsansvarlig, må attestere hver dag to ganger. Det strider mot «ett-klikk» (CLAUDE.md § UI).
- **Migrering:** ingen. Men atferden endres for alle firma på én gang.

### Rangering

| # | Alternativ | Hvorfor |
|---|---|---|
| 1 | **B** (A som standard, to trinn som valg) | Gir Kenneths rekkefølge der firmaet har prosjektledere, uten å gi små firma et ekstra klikk. Én additiv kolonne. Kan bygges i to leveranser, A først |
| 2 | A alene | Løser «pr. dag» uten migrering, men gir ingen rekkefølge. Firma-admin kan fortsatt attestere før prosjektlederen |
| 3 | C | Samme rekkefølge for alle, men dobbelt klikk for små firma |

## 5. Telefon (paritet)

- **Leveranse 1:**
  - Firma-admins detaljvisning får «Attester dagen» (`attester`) i stedet for avkrysning pr. linje.
  - Retur er allerede pr. dag.
- **Leveranse 2:**
  - Køen viser «Klar for lønn» og trinn 2-knappen.
  - Prosjektledere har ingen attestering på telefonen i dag. Det endres ikke her, og ingen bestilling finnes.
- **Regelkilde:** telefonen bruker serverens regel (memory «Mobil følger webens kode»), så ingen egen regel bygges i appen.

## 6. Forhold til KF1 og B88

- **KF1** (`web-timeforing/4-17-attestering-del-i-l.md`): overlapp mellom kort blir en sperre på dagsraden. Den passer rett inn i pr. dag, fordi knappen allerede er pr. dag og er sperret ved `dag.sperre` (`AttesteringTabell.tsx:534`). I to trinn sperrer den også trinn 2. KF1 er ikke bygget og har ingen migrering, og den kan bygges før eller etter denne specen.
- **B88:** overlapp mot et kort attestanten ikke kan rette, varsles og godtas.
  - I to trinn kan lønnsansvarlig rette alle kortene, så **en overlapp prosjektlederne godtok med varsel, blir en sperre i trinn 2**.
  - Det er riktig etter B88: den som kan rette, må rette. Men det betyr at lønnsansvarlig kan måtte returnere en dag begge prosjektlederne har attestert.

## 7. Bestilling (når Kenneth har svart)

| Leveranse | Innhold | Migrering | Gate |
|---|---|---|---|
| 1 | Pr. dag: kort-knappen ut, avkrysning pr. dag på web, «Attester dagen» på telefonen, test for «alle linjer → `accepted`» | Ingen | Kontrollør + testpanel (web) + simulator (telefon) |
| 2 | Firmainnstilling «Rekkefølge for attestering», trinn 2, eksport og gjenåpning i to trinn, bytte av innstilling | `attesteringTrinn` (additiv) | Kontrollør + testpanel, og migrerings-gate |

## 8. Spørsmål til Kenneth

**SPØRSMÅL S1 — Skal «✓ Attester kort» og «Attester utvalget» pr. jobb utgå, så det bare attesteres pr. dag på web og telefon?** Det gjelder skjermen «Attestering», fanen «Venter».
- *Ja:* web har én knapp pr. dag og avkrysning pr. dag («Attester valgte dager»). Telefonen får «Attester dagen». Ingen kan attestere halve dagen.
- *Nei:* knappene står. Dagen kan fortsatt stå delvis attestert pr. kort, slik B118 sier at den ikke skal.
- **Anbefaling:** ja. Det er B118.

**SPØRSMÅL S2 — Skal rekkefølgen «1. prosjektleder, 2. lønnsansvarlig» være en firmainnstilling med «Ett trinn» som standard (B), gjelde alle firma (C), eller ikke finnes (A)?**
- *B:* firma med prosjektledere slår på «To trinn». Lønn ser timene først når lønnsansvarlig har attestert dagen. Små firma merker ingenting.
- *C:* alle firma får to klikk pr. dag, også der samme person gjør begge deler.
- *A:* ingen rekkefølge. Firma-admin kan attestere før prosjektlederen, som i dag.
- **Anbefaling:** B.

**SPØRSMÅL S3 — Skal merket hete «Attestert» (ikke «Godkjent»)?** Det gjelder merket på attesterte jobber i attesteringen, for prosjektleder og lønnsansvarlig.
- *Ja:* «Attestert · Per 04.12», og «Godkjent» brukes bare for byggherrens godkjenning i dokumentflyt.
- *Nei, «Godkjent»:* da står samme ord for to forskjellige ting, i strid med vedtaket 2026-04-26.
- **Anbefaling:** «Attestert».

**SPØRSMÅL S4 — Ved «To trinn»: skal lønnsansvarlig kunne attestere linjer prosjektlederen ikke har attestert ennå?** Det gjelder for eksempel når prosjektlederen er syk eller på ferie.
- *Ja:* lønnsansvarlig kan ta hele dagen i ett klikk. Linjene merkes «Attestert · Lise», ikke «Prosjektleder». Lønn blir aldri stående og vente på én person.
- *Nei:* «Attester dagen for lønn» er sperret til alle prosjektlederne har attestert. Rekkefølgen er sikker, men lønn kan stoppe opp.
- **Anbefaling:** ja, fordi lønn må kunne kjøres.

# Terminologi

Sentralt oppslagsverk for SiteDoc-begreper. Begreper sortert alfabetisk innen
hver gruppe. Status «vedtatt, ikke bygget» betyr at definisjonen er låst i
[fase-0-beslutninger.md](fase-0-beslutninger.md), men at koden ikke er
implementert ennå.

## 0. Hierarki og modulsystem

### Tre nivåer (arkitektur-anker)

```
SiteDoc (plattform)                            ← SiteDoc-admin. Sentralarkiv/malbibliotek (BibliotekMal)
└── Firma (Organization)                       ← Selskapet (A.Markussen AS, Veidekke). Firmaarkiv (OrganizationTemplate)
    └── Firmaadministrasjon                    ← Firmanivået: modulvalg, prosjektmalverk, eier prosjektene
        ├── Firmamoduler (tverrgående):        ← Slås av/på for hele firmaet
        │   ├── Timeregistrering
        │   ├── Maskinregistrering
        │   ├── Kompetanse
        │   ├── Varelager
        │   └── Fremdriftsplanlegging
        ├── Prosjektmalverk                    ← Standardoppsett for nye prosjekter
        └── Prosjekter
            └── Prosjekt: NRK                  ← Prosjektadmin. Prosjektmal (ReportTemplate)
                ├── Faggrupper + Dokumentflyt              ← Alltid på (prosjektspesifikk dokumentflyt)
                ├── Tegninger                              ← Alltid på (representerer byggeplass)
                └── Prosjektmoduler:                       ← Slås av/på per prosjekt
                    ├── Sjekklister + Oppgaver + Godkjenning   ← Samlet aktivering (én pakke)
                    ├── Dokumentsøk + Oversettelse + AI-søk    ← Samlet aktivering (dokument-intelligens-pakke)
                    ├── Mapper
                    ├── HMS-avvik
                    ├── 3D-visning
                    ├── Økonomi (FTD)
                    ├── PSI (med innsjekk/utsjekk + mannskaps-vy)
                    └── Kontrollplan
```

**Tre nivåer, øverst og ned:** **SiteDoc** (plattformen, sentralarkivet) → **Firma** (via Firmaadministrasjon: modulvalg, prosjektmalverk, og eierskap til prosjektene) → **Prosjekt**. Firmaadministrasjon er et undernivå av Firma, ikke en søsken av Prosjekter. Malverket speiler disse nivåene — se § Malverkets tre arkiv-nivåer under.

> **🟢 ARKITEKTUR-ANKER (etablert 2026-04-28):** Treet over er **styrende sannhetskilde for modul-typologi**. Spørsmål om hvilke moduler er prosjekt- vs firmamodul, eller hvilket nivå funksjonalitet hører til, sjekkes mot dette treet først. Andre dokumenter (`arkitektur-syntese.md`, modul-filer i `docs/claude/`) skal reconcileres mot dette treet ved konflikt — ikke omvendt. Pågående reconciliations spores i [oppryddings-plan-2026-04-28.md § Dokument-samhandlings-lukking](oppryddings-plan-2026-04-28.md).

### Malverkets tre arkiv-nivåer og rettighetsmatrise

Malverket har tre arkiv-nivåer som speiler hierarkiet over, hver med sin egen tabell:

**SiteDoc-arkiv (`BibliotekMal`) → Firmaarkiv (`OrganizationTemplate`) → Prosjektarkiv (`ReportTemplate`).**

**Rettighetsmatrise (Kenneth-vedtak 2026-09-12/13) — ÉN sannhetskilde, andre filer peker hit:**

| Rolle | Prosjekt | Firma | SiteDoc |
|---|---|---|---|
| **Bruker** | les | nei | nei |
| **Prosjektadmin** | rediger | les | nei |
| **Firmaadmin** | rediger | rediger | les |
| **SiteDoc-admin** | rediger | rediger | rediger |

> ⚠️ **VEDTAK SNUDD — Kenneth 2026-09-13 kveld (gatet direkte med fabel, notat `2245`):**
> **Et prosjekt kan hente direkte fra SiteDoc-arkivet.** SiteDoc-fanen er ULÅST på prosjektnivå.
> **Begrunnelse:** en engangsmal for ett prosjekt skal ikke måtte innom firmaarkivet først.
> v3-låsen utgår.
>
> 🔴 **Konsekvens (MÅLT av cowork mot `packages/db` `schema.prisma`, `ReportTemplate`):** en
> direktehentet mal er en **prosjektmal** og følger IKKE firmaets ↻-forvaltning. `ReportTemplate`
> har kun `organizationTemplateId` — peker den ikke på en firmamal, finnes ingen ↻ og ingen
> «versjoner bak». Åpen tråd på tavla: en direktehentet prosjektmal mangler avstamningsvei
> (krever nytt felt mot `BibliotekMal` — skjemaendring Kenneth gater).
>
> **Gammelt vedtak — beholdes synlig, slettes aldri:** «Lån kun fra nivået rett over — aldri
> to opp» (vedtatt 2026-09-12). Det var regelen som fjernet `BibliotekPanel` i runde 87.
> **Snudd 2026-09-13.** *(Regelen bevares synlig fordi et snudd vedtak som ikke er sporbart
> risikerer å bli «endret tilbake» av neste leser som tror det var en glipp.)*

🔴 ~~**Regelen som følger av matrisen: «Lån kun fra nivået rett over — aldri to opp.»** Hver rolle leser nivået over sitt eget for å låne derfra; ingen ser to nivåer opp.~~ **← snudd, se ⚠️-blokken over.**

**Målt mot koden 2026-09-13:** matrisen er implementert i `autoriserMalTilgang` (`apps/api/src/trpc/tilgangskontroll.ts:1791`) med nivå-typen `MalArkivNivaa` (`:1746`) — funksjonen håndhever alle fire rader. ⚠️ **Én celle er uttrykt i logikken men ikke wiret ved kallstedet ennå:** firmaadmin→SiteDoc-arkiv *les* (`bibliotek.hentStandarder` strammes i egen runde sammen med lånet — se åpen tråd i STATUS-AKTUELT). De øvrige cellene er wiret.

#### Kenneth-vedtak 2026-09-13 — ett navn per arkivnivå

Hvert nivå skal hete **én** ting på flatene brukeren ser — både arkivet (samlingen) og én enkelt mal i det. ÉN sannhetskilde — andre filer peker hit, gjentar ikke.

| Nivå | Arkivet | Én mal | Tabell |
|---|---|---|---|
| SiteDoc | **SiteDoc-arkiv** | **SiteDoc-mal** | `BibliotekMal` |
| Firma | **Firmaarkiv** | **Firmamal** | `OrganizationTemplate` |
| Prosjekt | **Prosjektarkiv** | **Prosjektmal** | `ReportTemplate` |

🟢 **«Firmamal» og «Prosjektmal» er ikke nye begreper — begge er alt i bruk:** «Firmamal» i UI-et (`nb.json`: «Ny firmamal», «Rediger firmamal», «firmamalen» m.fl.), «Prosjektmal» i dette dokumentets hierarki-tre over (`ReportTemplate`). «SiteDoc-mal» er det eneste som innføres nytt her.

🔴 **«Bibliotek», «Sentralarkiv» og «Malarkiv» UTGÅR som synlige begreper** — erstattes av navnet for nivået sitt.

⚠️ **Hva vedtaket IKKE er:** det gjelder **kun det brukeren ser** (UI-strenger, overskrifter, hjelpetekst). **Tabellnavn, ruter og kodeidentifikatorer røres IKKE** — `BibliotekMal`, `/admin/bibliotek`, `bibliotek.ts`, `firma-nav.tsx`, `malarkiv/page.tsx` beholder navnene sine. Vedtaket er ingen datamodell- eller rute-refaktorering.

**Målt 2026-09-13 (`packages/shared/src/i18n/nb.json` som kilde):** samme nivå het ulike ting avhengig av hvor brukeren sto — **SiteDoc: seks navn** («Sentralarkiv» · «SiteDoc-arkiv» · «SiteDoc-sentralarkivet» · «sjekklistebiblioteket» · «Bibliotek» · «Hent fra bibliotek») · **Firma: to** («Firmaarkiv» i tekst, «Malarkiv» i navigasjonen, `firmaNav.malarkiv`/`firma.malarkiv.tittel`) · **Prosjekt: null** (ingen treff på «prosjektarkiv»; het «Sjekklistemaler»/«Rapportmaler»/«maler»). At prosjektnivået aldri fikk et navn er en sannsynlig grunn til at tre-nivå-modellen er blitt rekonstruert feil gjentatte ganger. Selve strengharmoniseringen i `nb.json` (+ 13-språk-generate) er en egen oppgave under fabels IA-sak — dette vedtaket fastsetter kun målnavnene.

### Begreper — endelig definisjon

| Begrep | DB-modell | DB-tabell | Variabelnavn | Beskrivelse |
|--------|-----------|-----------|-------------|-------------|
| **Firma** | `Organization` | `organizations` | `organization` | Selskapet som eier SiteDoc-kontoen |
| **Faggruppe** | `Faggruppe` | `dokumentflyt_parts` | `faggruppe`, `faggruppeId` | Deltaker i dokumentflyt innenfor ett prosjekt |
| **Faggruppe-kobling** | `FaggruppeKobling` | `dokumentflyt_koblinger` | `faggruppeKoblinger` | Kobling mellom bruker og faggruppe |
| **Gruppefaggruppe** | `GroupFaggruppe` | `group_faggrupper` | `groupFaggrupper` | Begrenser gruppes tilgang til spesifikke faggrupper |
| **Dokumentflyt** | `Dokumentflyt` | `dokumentflyter` | `dokumentflyt` | Rute mellom to faggrupper (BH → TE) |
| **Dokumentflytmedlem** | `DokumentflytMedlem` | `dokumentflyt_medlemmer` | — | Person/gruppe koblet til rolle i dokumentflyt |
| **Bestiller-faggruppe** | — | `bestiller_faggruppe_id` | `bestillerFaggruppeId` | Faggruppen som initierer sjekkliste/oppgave |
| **Utfører-faggruppe** | — | `utforer_faggruppe_id` | `utforerFaggruppeId` | Faggruppen som mottar og besvarer |
| **Prosjektmodul** | `ProjectModule` | `project_modules` | — | Prosjektbryter av/på per prosjekt |
| **Firmamodul** | `OrganizationModule` | `organization_modules` | — | Firmatak av/på for hele firmaet, tverrgående. Bygget: timer/maskin/varelager (`apps/api/src/services/modul/resolver.ts:33`) |

### "Entreprise" brukes IKKE i koden

Rename gjennomført april 2026 (112 filer, feature/faggruppe-rename). Regler:
- **ALDRI** bruk "entreprise"/"enterprise" i ny kode, UI-strenger eller dokumentasjon
- Prisma-modell: `Faggruppe` (ikke DokumentflytPart, ikke Enterprise)
- Variabelnavn: `faggruppe`, `faggruppeId`, `faggruppeIder`
- tRPC-router: `trpc.faggruppe.*` (alias `trpc.entreprise.*` beholdt midlertidig for mobil)
- Tillatelse: `"faggruppe_manage"` (ikke "enterprise_manage")
- Mappeadgang: `accessType = "faggruppe"` (ikke "enterprise")
- 26 tilsiktede gjenværende "enterprise"-refs: deprecated aliaser, DB snapshot-felt, NS standardnavn

### Modulsystem — to nivåer

**Prosjektmoduler** (eksisterende, `ProjectModule`):
- Slås av/på **per prosjekt** i Innstillinger > Produksjon > Moduler
- Hvert prosjekt kan ha ulik konfigurasjon
- Eksempler: Sjekklister, Oppgaver, Tegninger, Kontrollplan, Økonomi, PSI, 3D, AI-søk, HMS

**Firmamoduler** (bygget — `OrganizationModule`/`organization_modules`):
- Slås av/på **én gang for hele firmaet** i Firmaadministrasjon (dette er *firmataket*)
- Deler data på tvers av alle firmaets prosjekter
- **Bygget og i drift** (resolver gatet på test 2026-09-01): **Timeregistrering, Maskinregistrering, Varelager** (`FIRMAMODUL_SLUGS`, `apps/api/src/services/modul/resolver.ts:33`) + **Kompetanse** (egne tabeller i `packages/db`, live prod 2026-05-01). **Fremdriftsplanlegging er 🟡 planlagt.** **Mannskap er ikke firmamodul** — det er en vy i PSI-modulen (Fase 4) per Mini-Nivå-1D-presisering (under).
- Datalag-isolasjon via egne DB-skjemaer (`packages/db-timer/`, `packages/db-maskin/`, `packages/db-varelager/`)
- App-plassering valgfri: integrert i `apps/web/src/app/<modul>/` (default, enklest) eller isolert `apps/<modul>/` (for separat skalering/deploy)

> **🟢 To familier, to formler — null overlapp (bygget 2026-08-31, gatet på test 2026-09-01; kilde: `apps/api/src/services/modul/resolver.ts`).** Én resolver (`effektivTilstand`) er eneste kilde til effektiv modultilstand; flatene speiler den, avgjør aldri selv. Familiene er **disjunkte**: 3 firmamodul-slugs (timer/maskin/varelager, `FIRMAMODUL_SLUGS`) + 9 prosjektmodul-slugs (`PROSJEKT_MODULER`) — ingen slug ligger i begge. Det er selve poenget.
> - **Firmamodul** = `firmatak (OrganizationModule) ∧ [prosjektbryter (ProjectModule) hvis prosjektId]`. Uten firma finnes intet kjøp → familien er utilgjengelig (standalone-carveout). ⚠️ Måltilstanden utvider til `firmatak ∧ underbryter ∧ prosjektbryter ∧ ikke-unntatt`, men **underbryterne** (maskin/varelager som underbrytere av Timer) og **unntakslisten** er vedtatt og **ikke bygget** (`resolver.ts:16-18`) — firmaformelen får leddene når de innføres.
> - **Prosjektmodul** = `prosjektbryter (ProjectModule)` alene — intet firmatak, får det aldri. Gjelder også standalone-prosjekter: `ProjectModule.organizationId = null` er en gyldig permanent tilstand, ikke en mangel.

> **§ OrganizationSeedPolicy — bevisst unntak fra «modul-tabeller ikke i `packages/db`» (2026-08-11).** Tabellen `OrganizationSeedPolicy` (`packages/db`, migrering `20260811120000`) registrerer eksplisitt seed-policy **per datatype per firma** (`standard` | `egen_katalog`) for modul-onboarding. Den ligger i kjernen (`packages/db`) — IKKE i en modul-db — fordi den er en policy **om en Organization** som per definisjon spenner flere moduler (lonnsart/utleggskategori i `db-timer`, varekategori i `db-varelager`) og derfor ikke kan bo i én modul-db. CLAUDE.md-regelen «nye modulers tabeller ALDRI i `packages/db`» verner mot at modul-**datamodeller** lekker inn i kjernen; en tverrgående firma-policy er ikke det. **Ikke «rett» dette til en modul-db.** Bakgrunn: [FABEL-RETNING-modul-onboarding.md](delplaner/FABEL-RETNING-modul-onboarding.md).

#### Mini-Nivå 1D-presiseringer (2026-04-28)

Flyttet hit fra CLAUDE.md 2026-07-10 (anker-prinsippet — modul-typologi bor i terminologi.md § 0).

**Ansatt-objekt og HR-import:** Ansatte importeres fra eksternt HR-system. En egen **Import-modul** (planlagt fremtidig arbeid — ikke implementert) tar imot ansatt-data og mater Timer-modulen med ansattnummer, hmsKortNr og øvrige ansatt-felter. Import-modulen er datainfrastruktur (forutsetning for Timer-onboarding), ikke firmamodul i seg selv. Ansatt-objektet eies av `User` i kjernen (`packages/db`); ingen separat ansatt-tabell.

**Mannskapsliste = vy i PSI-modulen:** Mannskaps-listen er ikke separat modul. PSI utvides med innsjekk/utsjekk-mekanikk; mannskaps-listen er den vyen som aggregerer PSI-tilstedeværelses-data per byggeplass. Tidligere skisser («Mannskap som firmamodul», «Mannskap som separat prosjektmodul», «Mannskap/PSI slått sammen») er forkastet.

**Kompetansematrise = egen firma-funksjon (live i prod 2026-05-01).** Implementert som egne tabeller `Kompetansetype` + `AnsattKompetanse` i `packages/db` (kjernen) — ikke en del av Timer-modulen. Kompetansedata kan registreres manuelt i SiteDoc eller importeres via CSV/Excel; fremtidig HR-API-import er planlagt sammen med Import-modulen, men ikke en forutsetning for å bruke matrisen. Andre moduler (Timer, Maskin, Planlegger) leser kompetansedata via service-lag (`apps/api/src/services/kompetanse/`) — ikke direkte fra DB.

> **🟢 To isolasjonsmodeller — én plattform (anker, 2026-06-08):** SiteDoc er **to produkter på samme plattform**, og isolasjonen følger modul-typologien:
> - **Prosjekthotell** (prosjektmoduler) — data eies av prosjekt, **isolasjon på `projectId`**, tilgang via `ProjectMember`. CLAUDE.md-regelen «alle queries MÅ filtrere på projectId» gjelder her.
> - **Firma-drift** (firmamoduler: timer, maskin, vareforbruk, kompetanse, planlegger) — data eies av firma + arbeider, prosjekt er en *valgfri etikett* på radene. **Isolasjon på `organizationId`**, tilgang via firma-medlemskap.
> - **Feltnivå-skjerping:** enkelte sensitive felt bærer firma-isolasjon uansett modul. **Fra/til (innsjekk/utsjekk-tidspunkt)** er firma-isolert selv i den prosjekt-scopede PSI-modulen — byggherre/SHA-KU ser §15-aggregat, ikke klokkeslett.
>
> Auth, brukere og organisasjoner deles — ikke to kodebaser. Gjelder **alle** firmamoduler. Forankret i [OPPSUMMERING-timer-arkitektur.md § A](OPPSUMMERING-timer-arkitektur.md); se [arkitektur-syntese.md § 2.6](arkitektur-syntese.md) + CLAUDE.md § Prosjektisolering (annotert).

> **🔴 ÉN KILDE TIL FIRMAMEDLEMSKAP OG FIRMAROLLE (vedtatt av Kenneth 2026-08-07, STYRENDE):**
> **Firmaets ansatte-side (`dashbord/firma/ansatte` → `OrganizationMember`) er eneste sted som avgjør om en person tilhører et firma og hvilken firmarolle personen har.** Ingen annen flate, kolonne eller tabell skal definere det.
>
> **Bakgrunn — dagens tilstand bryter vedtaket.** Kartlagt 2026-08-07: tre parallelle datamodeller uttrykker firmarolle samtidig —
> 1. `User.role = "company_admin"` (global kolonne på brukeren),
> 2. `OrganizationMember.firmaRoller[]` (array per firmamedlemskap — den riktige kilden),
> 3. `ProjectMember.erFirmaansvarlig` (boolean på *prosjekt*medlemskap, gir firma-lignende rett).
>
> I tillegg skrives `firmaRoller` fra ≥3 mutasjoner i `organisasjon.ts` (én merket «Speil av settFirmaAdmin» = bevisst duplisert), og leses 39 steder i 7 filer. En fjerde, utgått kilde (`User.organizationId`) forårsaket «FIRMA-kolonne tom»-bugen (fikset `4b306a14`).
>
> **Observerte symptomer av samme rot:** kmy står som «Bruker» på ansatte-siden (`firmaRoller = {}`) samtidig som han fungerer som HMS-behandler på prosjekt — fordi `erHmsAdmin` på develop er *union* av tre kilder (prosjektadmin ∪ HMS-gruppemedlemskap ∪ firma-`hms_ansvarlig`); 🟡 H3 (`fix/hms-h3-behandler`, ikke merget) fjerner prosjektadmin, se [hms-domenemodell.md § HMS-flyt regel 3](hms-domenemodell.md). Rollen hans er reelt definert et annet sted enn firmaets ansatte-side.
>
> **Konsekvens for nytt arbeid:** ny kode leser firmamedlemskap/firmarolle KUN fra `OrganizationMember`. Ingen nye lesepunkter mot `User.role` eller `erFirmaansvarlig` for firma-beslutninger. Konsolidering av eksisterende kilder = egen ordre (fabel speccer datamodell + UX + migrering); ikke improviser den inn i en pågående runde — den rører tilgangskontroll.

## 1. Organisasjon og firma

- **Firma:** Selskapet som eier SiteDoc-kontoen. DB: `Organization`. Eksempel: A.Markussen AS, Veidekke. Eier prosjekter og firmamoduler (timer, maskin, HR, planlegging). Kobling til prosjekter via `OrganizationProject`
- **Firmaadmin:** `User.role = "company_admin"` — administrerer firmaets prosjekter, brukere og firmamoduler. Arver admin-tilgang til alle prosjekter under sin Organization uten ProjectMember-rad
- **OrganizationIntegration:** Per-firma integrasjon mot eksternt system. Type: `proadm` / `hr` / `gps` / `smartdoc`. Lagrer `apiKey` (kryptert), `url`, `config` (JSON), `aktiv`. Unik per (orgId, type)

## 2. Prosjekt og struktur

- **Aktivitet (Activity):** Sentral audit-tabell for alle handlinger som påvirker timer, kostnad eller dokumentflyt-status. **Status: bygget** — `model Activity` i `schema.prisma`, produsent-kode: 7 `activity.create()`-kall i `apps/api/src/routes/` (`timer/dagsseddel.ts` ×3, `vareforbruk.ts` ×3, `vareImport.ts` ×1). Feed-konsument (dashboard-feed) gjenstår — se [aktivitetsfeed.md](aktivitetsfeed.md). (Fase 0 A.3)
- **Avdeling:** Firma-intern organisatorisk inndeling — kobles til User, EquipmentAnsvarlig og DailySheet. Distinkt dimensjon fra Byggeplass. **Status: bygget** — `model Avdeling` i `schema.prisma`, egen `apps/api/src/routes/avdeling.ts` + UI `dashbord/firma/avdelinger/`. (Fase 0.5)
- **Byggeplass:** Lokasjon/anlegg i prosjektet. DB: `Byggeplass` (renamet fra `Building`/`Bygning`). Har `number`, `type` (deprecated, default `"bygg"`), `status`
- **Eksternt prosjektnummer:** **Byggherrens** referanse på prosjektet. DB: `Project.externalProjectNumber`. Vises i utskriftsheader når `eksternProsjektnummer`-innstillingen er på. Se § Tre prosjektnumre under.
- **Firmalogo:** Prosjektets logo i print-header (`Project.logo_url`)
- **proAdmId:** UI-vennlig referanse til ProAdm-systemets ID for et underprosjekt. Vises i UI; UUID brukes i alle FK-er. Samme mønster som `kjennemerke` for kjøretøy
- **Produksjon:** Innstillingsseksjon for feltarbeid-oppsett (renamet fra «Feltarbeid»/«Field»)
- **Prosjektgruppe:** Kategori + tillatelser + fagområder + valgfri faggruppe-tilknytning. DB: `ProjectGroup`
- **Prosjektlokasjon:** Valgfri GPS (`Project.latitude`/`longitude`) for kartvisning og værhenting
- **Internt prosjektnummer:** Entreprenørens **eget** referansenummer fra et annet internt system (ERP, SharePoint, Pro Admin). DB: `Project.internalProjectNumber`. Det er dette nummeret feltarbeiderne faktisk husker. Se § Tre prosjektnumre under.
- **Prosjektnummer (SD-nummer):** Format `SD-YYYYMMDD-XXXX`, autogenerert, `@unique`. **SiteDocs egen nøkkel** — teknisk identifikator, ikke brukerinformasjon. Se § Tre prosjektnumre under.

### Tre prosjektnumre — hvem eier hvilket (vedtatt 2026-08-12)

Begrepene var tvetydige: terminologien sa «kundens/byggherrens referanse» om eksternt nummer, men **kunde og byggherre er to forskjellige parter**. Skillet er hvem nummeret tilhører:

| Begrep | Eier | Formål | UI-etikett |
|---|---|---|---|
| **SD-nummer** (`projectNumber`) | SiteDoc | vår tekniske nøkkel, unik og stabil | «SiteDoc-nummer» |
| **Internt prosjektnummer** (`internalProjectNumber`) | **entreprenøren** | kobling mot eget system (ERP/Pro Admin); nummeret de ansatte husker | «Internt prosjektnummer (eget system)» |
| **Eksternt prosjektnummer** (`externalProjectNumber`) | **byggherren** | byggherrens referanse på prosjektet | «Eksternt prosjektnummer (byggherre)» |

**Konsekvenser vedtatt samtidig:**

- **SD-nummeret vises ikke i brukervendte flater.** Det er lagringsmekanikk, ikke informasjon feltarbeideren trenger. Beholdes i `dashbord/admin/*` som sorterbar, skjulbar kolonne.
- **Internt nummer vises sammen med prosjektnavnet når det er satt** — ubetinget, ingen egen bryter. Kunden har fylt inn feltet fordi de vil bruke det.
- **Fallback-kjede i utskrift:** eksternt (toggle på + satt) → internt (satt) → SD (siste utvei). Et byggherre-dokument skal aldri stå helt uten referanse.
- 🔴 **`showInternalProjectNumber` var en feilbenevnelse** — flagget gatet i praksis **SD-nummeret**, ikke det interne (bekreftet av checkboxens egen hjelpetekst). Omdøpes til `visSiteDocNummer`. Feilbenevnelsen kostet en kunde-workaround: eksternt nummer ble skrevet inn i byggeplassnavnet fordi headeren viste SD i stedet.
- **`internalProjectNumber` mangler `@unique` og formatvalidering.** En Pro Admin-integrasjon keyet på feltet trenger minst unikhet per firma. Forutsetning for integrasjonsrunden, ikke bygget.
- **Underprosjekt:** UI-term for ekstern kostnadsbærer-referanse innenfor et prosjekt — typisk endringsmelding, regningsarbeid eller delkontrakt fra ProAdm. DB-modell: `ExternalCostObject` (presist navn). Samme mønster som `proAdmId` (UI-vennlig) vs UUID (FK). **Status: bygget** — `model ExternalCostObject` i `schema.prisma`, `apps/api/src/routes/eksternKostObjekt.ts` + brukt i timer-attestering (`vareforbruk.ts`, `timer/dagsseddel.ts`, `components/timer/`). (Fase 0 A.1) **ProAdm-avgrensning (Kenneth 2026-11-06):** fra ProAdm hentes kun prosjekt (→ SiteDoc-prosjekt) og varsler/endringer (→ underprosjekt). Byggeplass er SiteDoc-intern lokasjonshåndtering uten ProAdm-motpart — det ekstra nivået (prosjekt → byggeplass → underprosjekt) er derfor ingen konflikt ved eksport. **Fra en godkjenningssak** (🟡 vedtatt 2026-12-19, ikke bygget): `kilde = "sitedoc_godkjenning"`, merket med modulens ikon i timer; firmaet velger én kilde (SiteDoc eller ProAdm) — [godkjenning-modul-utredning.md](godkjenning-modul-utredning.md) § 2.3–2.4.

## 3. Roller

- **Bestiller (creator):** Faggruppen som initierer en sjekkliste/oppgave (renamet fra «Oppretter»). Dokumentflyt-rolle som angir hvem som har bestilt arbeidet
- **Faggruppe:** Deltaker i dokumentflyt innenfor ett prosjekt. DB-modell: `Faggruppe`, tabellnavn `dokumentflyt_parts` (via @@map). Eksempel: Byggherre, Tømrer, Elektro. Felter: `name`, `color`, `industry`, `companyName`, `faggruppeNummer`. **Bruk faggruppe — entreprise/enterprise er forbudt i ny kode.** Historikk: [docs/arkiv/entreprise-faggruppe-rapport.md](../arkiv/entreprise-faggruppe-rapport.md)
- **Flerforetagsbruker:** Bruker som tilhører flere faggrupper i samme prosjekt via `FaggruppeKobling(projectMemberId, faggruppeId)`
- **Godkjenner:** Dokumentflyt-rolle som tar endelig beslutning på et dokument. Brukes f.eks. for byggherre-godkjenning av endringsmelding
- **Registrator:** Dokumentflyt-rolle som først registrerer hendelsen (typisk på vegne av andre). Beholder admin-rettigheter på dokumentet selv etter videresending
- **UE (Underentreprenør):** Innleid arbeidskraft fra annet firma — ser kun egne timer + tildelte prosjekter, ikke katalog-priser. (Fase 0 A.9)
  - **UE er IKKE en `ProjectMember.role`-verdi.** A.9 vedtok at status **utledes deterministisk** via `erUnderentreprenor()`; `role` forblir `"admin" | "member"`. Kilde: kommentaren på `ProjectMember.role` i `schema.prisma` + migreringen `20260501000010_member_periode_slutt`.
  - ❌ **Utlederen er ikke bygget** — `erUnderentreprenor()` finnes kun som spesifikasjon i [fase-0-beslutninger.md](fase-0-beslutninger.md) § A.9/B.5; ingen forekomst i `apps/` eller `packages/` (verifisert 2026-07-16 mot develop `eab9bb85`). Signatur + kallsteder: samme §.
- **Utfører (responder):** Faggruppen som mottar og besvarer en sjekkliste/oppgave (renamet fra «Svarer»)

## 4. Brukere

- **canLogin:** `User.canLogin Boolean default true`. False = data-mottaker uten innloggings-tilgang (eldre arbeidere uten smarttelefon, registreres av andre). NextAuth signIn-callback sjekker `canLogin === true`. **Status: bygget** — `User.canLogin` i `schema.prisma`, håndhevet i `apps/web/src/auth.ts` (getUserByEmail-overstyring filtrerer `canLogin: true`) + `admin.ts`/`gruppe.ts`. (Fase 0 A.10)
- **HMS-kort:** Obligatorisk identitetskort for alle som jobber på bygge- og anleggsplasser i Norge. Utstedes av Arbeidstilsynet. Kortnummer registreres ved PSI-gjennomføring (`PsiSignatur.hmsKortNr`). «Har ikke HMS-kort»-avkrysning for gjester/besøkende
- **HMS-kort utløpsdato:** `User.hmsKortUtloper date?` — utløpsdato fra HMS-kortet. Tverrgående varsling 90/30/7 dager før utløp. Lovgrunnlag: byggherreforskriften § 15. Utløpt kort blokkerer ikke innlogging — kun varsling. **Feltet er bygget** (`User.hmsKortUtloper` i `schema.prisma`, lest i `apps/api/src/routes/medlem.ts`). ❌ Tverrgående varsling 90/30/7 dager før utløp er ikke bygget — ingen varslings-produsent i `apps/` (verifisert 2026-07-16 mot develop `d1c6b4c9`). (Fase 0 A.11)
- **Invitasjon:** E-post med token (7 dagers utløp), status `pending`/`accepted`/`expired`. DB: `ProjectInvitation`

## 5. Dokumenter og maler

- **Betingelse:** Logikk som styrer synlighet av barnefelt basert på forelderens verdi. Config: `conditionActive`, `conditionValues`
- **Enkeltvalg (`list_single`):** Én verdi. Web: `<select>`. Mobil: radioknapper. Kan være kontainer
- **Etasje-tegning:** Tegning uten `geoReference` — grupperes etter `floor`-felt
- **Flervalg (`list_multi`):** Flere verdier. Web: dropdown+chips. Mobil: avkrysning. Kan være kontainer
- **Kontainer:** Felt som kan inneholde barnefelt. Typer: `list_single`, `list_multi`, `repeater`. Sjekkes via `erKontainerType()` i `@sitedoc/shared`
- **Mal (template):** Gjenbrukbar oppskrift med drag-and-drop, prefiks og versjon. DB: `ReportTemplate`
- **Mapper:** Filstruktur med rekursiv mappestruktur og tilgangskontroll (renamet fra «Box»). DB: `Folder`
- **Mappeadgangskontroll:** `inherit` (arv fra forelder) eller `custom` (egen tilgangsliste). Admin ser alt. DB: `FolderAccess`
- **Oppgave:** Arbeidsoppgave med ansvarlig og frist, påkrevd mal. DB: `Task`. Kan kobles til tegning med posisjon
- **Prefiks:** Kort kode for mal (BHO, S-BET, KBO). Kombineres med løpenummer til `number`
- **Print-til-PDF:** `@media print` CSS + nettleserens «Lagre som PDF». Mobil bruker `@sitedoc/pdf`-pakken
- **Rapportobjekt:** Byggeblokk i en mal. **27 typer** — 23 ordinære (heading, text_field, list_*, decimal, traffic_light, ...) + 4 PSI-typer (info_text, info_image, video, quiz). Metadata i `REPORT_OBJECT_TYPE_META`
- **Repeater:** Kontainer med dupliserbare rader (uten betingelse)
- **Sjekkliste:** Strukturert dokument med rapportobjekter som fylles ut. DB: `Checklist`
- **Tegning:** Prosjekttegning (PDF/DWG/IFC) med versjonering. DB: `Drawing` + `DrawingRevision`
- **Tegningsmarkør:** Posisjon (0–100% X/Y) på tegning for oppgave eller sjekkliste
- **Utomhus-tegning:** Tegning med `geoReference` — GPS auto-plassering i mobilappen

## 6. Dokumentflyt

- **Dokumentflyt:** Rute mellom to faggrupper i et prosjekt med definerte trinn (bestiller → utfører → godkjenner). DB-modell: `Dokumentflyt`, tabellnavn `dokumentflyter`. Erstatter den slettede Workflow-modellen
- **Fagområde (domain):** `"bygg"` / `"hms"` / `"kvalitet"` (default `"bygg"`) — styrer dokumentsynlighet. Maler har `domain`, grupper har `domains` (JSON-array) ⏸ Parkert 2026-12-19 (vedtatt, bygges ikke nå): på grupper gir bare «hms» lesing; dokumenter i flyt leses via flyten — [dokumenttilgang-flyt-spec.md](dokumenttilgang-flyt-spec.md).
- **FaggruppeKobling:** M:n-modell mellom `ProjectMember` og `Faggruppe`. Tabellnavn: `dokumentflyt_koblinger`. Renamet fra `MemberEnterprise`/`DokumentflytKobling` 2026-04-16
- **GroupFaggruppe:** M:n-modell mellom `ProjectGroup` og `Faggruppe`. Tabellnavn: `group_faggrupper`. Begrenser gruppes tilgang til spesifikke faggruppers dokumenter. Renamet fra `GroupEnterprise`/`GroupDokumentflytPart` 2026-04-16
- **Snapshot-pattern:** Felter som fryser data ved en hendelse for å unngå at endringer i kilden påvirker historikk. Eksempler: `document_transfers.senderEnterpriseName` (bevisst ikke renamet — historisk snapshot), `attestertSnapshot.prisMotKunde` på timer-rader, `actorNavnSnapshot` på Activity. Brukt overalt der historisk integritet er kritisk. **Snapshot-felter beholder gamle navn (f.eks. `enterprise_*`) bevisst — de representerer historiske verdier og skal ikke renames selv ved senere terminologi-endringer**
- **Tillatelse (Permission):** Granulære nye: `checklist_edit/view`, `task_edit/view`, `template_manage`, `drawing_manage/view`, `folder_manage/view`, `faggruppe_manage`, `member_manage`. **Gamle aliaser fortsatt aktive** via lese-kompatibilitet i `utvidTillatelser()`: `manage_field`, `create_tasks`, `create_checklists`, `view_field` mappes til granulære i runtime — ikke død kode
- **Tverrgående tilgang:** Gruppe uten faggruppe-tilknytning ser alle dokumenter med matchende fagområde
- **Workflow (forlatt):** Tidligere arbeidsforløp-modell. Slettet april 2026, erstattet av Dokumentflyt. Historikk: [docs/arkiv/faggruppe-rename-plan.md](../arkiv/faggruppe-rename-plan.md)

## 7. Status og handlinger

- **Attestering:** Arbeider får lønn for registrert tid. Hører til **Timer-modulen** — mobil-UI, lønnseksport. Felter: `attestertAvUserId`, `attestertVed`, `attestertSnapshot`. **Aldri bland med Godkjenning.** (Fase 0 A.8 — ufravikelig terminologi)
- **Godkjenning:** Entreprenør får byggherre til å godta kostnad. Hører til **Dokumentflyt-modulen** — egen dokumenttype, den fjerde ved siden av oppgave, sjekkliste og HMS; samler «Kontraktssak» og «Avklaring» (Kenneth 2026-12-19, A.31 rettet). Saken er en `Task` med godkjenningsmal pluss én rad i sakstabellen `Godkjenning`; lesbar bare for flytmedlemmer, prosjektadmin og firmaadmin; kan kobles til et Underprosjekt som arbeideren fører timer på uten å se saken. **Status:** 🟡 vedtatt, ikke bygget — modellen `Godkjenning` finnes i `schema.prisma`, men ingen kode bruker den. Spec: [godkjenning-modul-utredning.md](godkjenning-modul-utredning.md). (Fase 0 A.2, A.8, A.31)
- **Fra CLAUDE.md (flyttet 2026-10-28):** `DokumentflytMedlem.rolle = "godkjenner"` er KORREKT bruk (dokumentflyt-rolle, ikke timer).
- **Statusovergang:** Validert via `isValidStatusTransition()` i `@sitedoc/shared`. Sekvens: `draft → sent → received → in_progress → responded → approved | rejected → closed`. `cancelled` er irreversibel terminal status

## 8. PSI og opplæring

- **Instruksjonsbilde (`info_image`):** Bilde med valgfri caption. Config: `imageUrl`, `caption`
- **Lesetekst (`info_text`):** Ikke-redigerbar tekst for instruksjoner. Config: `content`
- **PSI (Prosjektspesifikk Sikkerhetsinstruks):** Personlig sikkerhetsgjennomgang som alle arbeidere må fullføre. Bygges i malbygger, gjennomføres via QR. Inneholder lesetekst, bilder, video, quiz og signatur. Kategori `"psi"` (ikke `"sjekkliste"`). DB: `Psi` + `PsiSignatur`
- **Quiz (`quiz`):** Flervalg med riktig svar. Config: `question`, `options[]`, `correctIndex`
- **RUH (Rapport om Uønsket Hendelse):** Avviksrapport for HMS-hendelser på byggeplass. Refereres i PSI-innhold som del av sikkerhetsopplæringen
- **Video (`video`):** Video-avspilling (WebView). Config: `url`

## 9. UI-mønstre

- **Adaptive nedtrekksmenyer:** Mobil-UI-mønster for fritekst-felt der brukeren registrerer fritt valgte verdier (material, kategori, etiketter, leverandør). Første gang: tekstinput. Etter 3+ bruk: foreslås som dropdown. Etter 7+ elementer: søkefelt øverst. Bruker kan skjule forslag. Lærer naturlig — krever ingen forhåndskonfigurering. Regel i [CLAUDE.md § UI-designprinsipper](../../CLAUDE.md#ui-designprinsipper)

## 10. Oversettelse

- **forbedreOversettelse:** Admin kan manuelt redigere eller re-oversette med bedre motor (DeepL)
- **Kildespråk (`sourceLanguage`):** Prosjektets hovedspråk. Settes av firma i Prosjektoppsett
- **Lag 1 (UI-oversettelse):** i18next-basert, automatisk basert på `User.language`
- **Lag 2 (Mal→arbeider):** On-demand 🌐-knapp. Oversetter feltlabels/hjelpetekst til arbeiderens språk
- **Lag 3 (Arbeider→firma):** Auto-oversetter fritekst ved lagring. Original bevares i `.original`
- **Målspråk (`languages`):** Språk dokumenter oversettes til. Per mappe via arv (`languageMode`)
- **Språkarv (`languageMode`):** `"inherit"` arver fra forelder-mappe, `"custom"` har egne målspråk
- **Språkdeteksjon:** Auto-detektering av dokumentspråk via ordfrekvens (~60 ord/språk, 14 språk)
- **TranslationCache:** SHA-256 hash-basert cache for oversettelser. Unngår gjentatte API-kall

## 11. Geografi

- **Automatisk værhenting:** Open-Meteo basert på koordinater + dato
- **Georeferanse:** 2 referansepunkter (pixel ↔ GPS) for similaritetstransformasjon. Lagres som `Drawing.geoReference` JSON
- **Similaritetstransformasjon:** 2D-mapping mellom tegningskoordinater og GPS
- **WMO-værkode:** Standard for værforhold som tall → norsk tekst

### Lokasjon — fire ting, fire navn (vedtatt 2026-09-04, lukker masterplan-restansen «tre ting heter lokasjon»)

Ingen nye felt får hete «lokasjon» uten ett av disse begrepene.

| Kode | Begrep | Betyr |
|---|---|---|
| `Checklist/Task.drawingId/positionX/Y` + `lokasjonOmfang` | **dokumentlokasjon** | Det faste dokumentnivå-feltet, styrt av `showLocation`. `lokasjonOmfang` ("punkt" \| "byggeplass" \| null) skiller «bevisst hele byggeplassen» fra «ikke valgt ennå» — et tomt felt der noe var ment er en usann påstand |
| `location`-rapportobjekt (fritekst) | **lokasjonstekst** | Fritekstfelt i mal (legacy, avviklet fra palett 2026-09-02) |
| `drawing_position`-rapportobjekt (per felt) | **feltpin** | Tegningsmarkør per skjemafelt/repeater-rad |
| `ReportTemplate.showLocation` | **lokasjonsbryter** | Mal-nivå: vis/skjul dokumentlokasjon |

---


TIL REPO: føres inn i docs/claude/terminologi.md som eget flytspråk-avsnitt (cowork plasserer; fabel etterleser). Fasit-visning: `P1 Nivåsignal Beslutningskart.dc.html` § 7a.

Regel: hvert ord har ÉN betydning på tvers av alle flater; konteksten avgjør hvilket ord som er riktig — aldri omvendt. Knapper = verb (hva DU gjør); badges = tilstand (hvor dokumentet ER).

| Ord | Betyr | Kontekst | Aldri om |
|---|---|---|---|
| Avbryt | Forkast pågående registrering/utfylling — ingenting lagres | Skjema (UI, ikke flyt) | Statusovergang |
| Send | ENESTE linjeverb mot høyre — første sending OG videre til neste boks | Handlingsmeny, ballens eier | Kryssflyt. Ordet «Videresend» brukes ikke i UI |
| Send tilbake | Ett steg mot venstre for retting — kommentar obligatorisk (P2) | Handlingsmeny | Terminering/avvisning |
| Send på nytt | Venstre ende retter returnert dokument og sender igjen (rejected → sent) | Handlingsmeny, venstre ende | Første sending |
| Besvar | Utfører leverer svar — aldri tom (P2) | Handlingsmeny, utfører | Godkjenners avgjørelse |
| Lukk | Ta dokumentet ut av linja — ett verb, badge bærer årsak: «Lukket · fullført» (fra Godkjent) / «Lukket · trukket» (mid-flow, kommentar + bekreftelse) | Handlingsmeny (mid-flow = «Farlig sone») + badge | Forkasting av utfylling. Ordet «Terminer» brukes ikke |
| Trekk tilbake | Avsender angrer FØR motpart har tatt i dokumentet (sent → cancelled) | Handlingsmeny, avsender | Dokument motparten jobber i |
| Gjenoppta | Utfører tar returnert dokument tilbake i arbeid (rejected → in_progress) | Handlingsmeny, utfører | Gjenåpning fra lukket |
| Gjenåpne | Hent LUKKET dokument (begge årsaker) tilbake til utkast — cancelled → draft + NY overgang closed → draft | Handlingsmeny, bestiller/admin | Gjenopptak av arbeid |
| Flytt til annen flyt | Kryssflyt til annen dokumentflyt/person — admin-verktøy, uten kommentarkrav (kode: forwarded) | Admin-meny | Linjebevegelse. Ordet «Videresend» brukes ikke |
| Avvist | Formell underkjenning av ALT innhold — bransjetungt; motpart kan bestride. RESERVERT — finnes ikke som mekanisme (bestridelse = ev. egen sak) | — | Vanlig retur (rejected) · terminering |
| Til revisjon / Sendt tilbake ✓ | Status-etikett for rejected — perspektivavhengig (A-3b Fase A) | Badge | «Avvist» som etikett |

## Nye statusmaskin-overganger vedtatt i denne runden
1. rejected → sent («Send på nytt» — vedtak 2, tidligere runde)
2. **closed → draft («Gjenåpne» fra fullført-lukket — NY i dag)**

## Konsekvens for kort 2-divergensen
Menytekstene «avvis»/«trekk tilbake» på received/in_progress var dobbelt feil: serveren avviser dem, og ordene er nå reservert til annet. Løses av matrise-kilden + ordboken samlet.

## Åpent (eneste rest fra 6a kort 1)
Hvem eier «Lukk · trukket» mid-flow: bestiller (fabel-innstilling) eller kun admin? + kort 3 (død overgang: rydd bort — fabel-innstilling).

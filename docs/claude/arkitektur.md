---
name: arkitektur
description: DB-skjema, relasjoner, tilgangskontroll, fagområder, rapportobjekter. Firmamodul-isolasjon (org vs prosjekt) + planlagte timer-entiteter.
sist_verifisert_mot_kode: 2026-06-08
---

# Arkitektur — Database og tilgangskontroll

> **🟢 Firmamodul-isolasjon + planlagte timer-entiteter (anker, 2026-06-08):** Firmamoduler (timer, maskin, vareforbruk) isolerer på `organizationId`, prosjektmoduler på `projectId` (to-produkt-modellen — se [terminologi.md § 0](terminologi.md) + [arkitektur-syntese.md § 2.6](arkitektur-syntese.md)). **Fra/til (innsjekk/utsjekk-tidspunkt)** er firma-isolert selv i prosjekt-scopet PSI. Planlagte additive skjema-utvidelser (alle nullable/defaultet → enkelt-stegs, T.2 ikke gjenåpnet):
> - **`Oppmotested`** (kjerne, søsken til `Avdeling`): `{ organizationId, navn, adresse?, lat, lng, radiusM, avdelingId?, aktiv }` — geofence for «Start dag». **✅ Implementert Fase 1 (2026-06-08)** — migrasjon `20260608120000_oppmotested_fase1`, additiv. FK org Cascade / avdeling SetNull.
> - **`Project.type String @default("kunde")`** ("kunde" | "internt") — interne prosjekter for ikke-prosjekt-tid (Alt C); filtreres ut av kundevendte lister, vises i timer-velger.
> - **`SheetTimer.vehicleId String?`** (svak FK → db-maskin.Equipment) — kostnadsbærer for maskinvedlikehold; distinkt fra `SheetMachine.vehicleId` (drift).
> - **`OrganizationSetting`** + reise-regelsett (`reiseTerskelMin`, `reiseUnder/OverTerskelType`, `reisetidTellerOvertid`, `reiseLonnsartId`).
> - 🟡 **`OrganizationSetting.attesteringTrinn`** (`attestering_trinn`, TEXT NOT NULL DEFAULT `'ett'`, migrering `20261206120000_attestering_trinn`, additiv, ikke kjørt — `feat/attestering-trinn`): «ett» | «to»; leses bare via `hentAttesteringTrinn` (manglende rad = «ett»). [timer.md § Rekkefølge for attestering](timer.md).
> - 🟡 **Godkjenning steg 1** (migrering `20261219120000_godkjenning_steg1`, ikke kjørt — `feat/godkjenning-dokumenttype`, [godkjenning-modul-utredning.md](godkjenning-modul-utredning.md) § 6.1/§ 6.3). Stoppvakt først: migreringen avbryter hvis `godkjenninger` har rader. `godkjenninger`: ny `task_id` (unik, FK `tasks` Cascade), `sak_type`, `utfall`; `bestiller_user_id`/`bestiller_faggruppe_id`/`utforer_faggruppe_id`/`kort_navn` valgfrie (FK uendret Restrict); `external_cost_object_id` unik. `external_cost_objects`: ny `kode` (backfill `kode = proadm_id`), unik `(organization_id, project_id, kode)`, `proadm_id` valgfri — lesestedene bruker `proAdmId ?? kode`. `organization_settings`: `underprosjekt_kilde` (standard «sitedoc»), `admin_ser_alle_godkjenninger` (standard av). Maler: GM-malen (`prefix GM`, `domain bygg`, ingen `subdomain`) og Kontraktssak-maler (`subdomain kontrakt`) får `category`/`domain` «godkjenning» og `subdomain` null; hver oppgave på dem får rad i `godkjenninger` (diskriminerende WHERE på malens domene). Blandede flyter (godkjenningsmal + andre maler): godkjenningsmalens `dokumentflyt_maler`-rad slettes, flyten skrives ut med `RAISE NOTICE` (Kenneth 2026-12-19, TILLEGG 2). Ellers ingen sletting. Mobilens `kode` (Drizzle) kommer i leveranse 3.
> - **`ReisetidMatrise`** (kjerne, søsken til `Oppmotested` — geo-infra): `{ organizationId (denormalisert), oppmotestedId, byggeplassId, kjoretidMin, kilde, beregnetAt }` — forhåndsberegnet kjøretid per [kontor × byggeplass] (OSRM). Begge FK Cascade, `@@unique([oppmotestedId, byggeplassId])`. `kjoretidMin < 0` = uoppnåelig. **✅ Implementert R1 (2026-06-11, develop)** — migrasjon `20260611120000_reisetid_matrise`, additiv. Fylles av recompute-motor (R3); leses av reise-forslag (R4). Se [timer.md § Reise og oppmøtested](timer.md).
> - **`OppmotePeriode`** (kjerne, `oppmote_perioder`): `{ organizationId, organizationMemberId, type ('kontor'|'byggeplass'), fast, oppmotestedId?, projectId?, fraDato (date), tilDato? (date), sattAvUserId, sattVed }` — ansattens oppmøtested med perioder. FK org/medlem/prosjekt Cascade, **oppmøtested Restrict** (sletting av sted i bruk avvises med «I bruk — deaktiver i stedet», `oppmotested.ts:482`). Partiell unik indeks: maks ett åpent fast sted pr. ansatt (`WHERE fast AND til_dato IS NULL`); CHECK på type/mål/datoer. **Del B (POST (13), migrasjon `20261115130000_oppmote_overforing`, 🟡 venter gate):** `kilde` TEXT (`admin`|`overforing`, default `admin`, backfill `admin`, CHECK); `fast_check` løsnet til `(fast AND type='kontor') OR NOT fast` slik at midlertidig kontor kan være åpent; ny partiell unik indeks `oppmote_perioder_en_apen_midlertidig_key` — maks én åpen midlertidig kontorperiode pr. ansatt (`WHERE NOT fast AND type='kontor' AND til_dato IS NULL`). Tester: `oppmote-overforing-migrering.test.ts` (tekst), `oppmote-overforing-migrering.integration.test.ts`. `fast` er en egen kolonne (avvik fra planskissa, som kun hadde type) — skiller fast og midlertidig kontor. **🟡 L1 på `feat/oppmote-perioder` (venter gate)** — migrasjon `20261115120000_oppmote_perioder`, additiv, ingen backfill. Se [timer.md § Oppmøtested med perioder](timer.md).
> - **`OppmotestedAvstand`** (kjerne, `oppmotested_avstand`): `{ organizationId, fraOppmotestedId, tilOppmotestedId, kjoretidMin, avstandM?, kilde, beregnetAt }` — kontor→kontor, én rad pr. par (`fra < til` via CHECK), begge FK Cascade. Skrives av `recomputeKontorAvstand` (OSRM, `services/reisetidMatrise.ts`) og manuell overstyring (`oppmotested.oppdaterKontorAvstand`/`tilbakestillKontorAvstand`); leses av web Avstander-fanen og mobilens lokale speil `oppmotested_avstand_local` (additiv SQLite-tabell, `apps/mobile/src/db/migreringer.ts`) for overføringsforslag. 🟡 L2 på `feat/reise-kort-l2`, ikke merget.
>
> Full begrunnelse + fil:linje: [OPPSUMMERING-timer-arkitektur.md](OPPSUMMERING-timer-arkitektur.md). Implementeres faseinndelt via SPOR 3.

## Datamodell-prinsipper

### To-nivå-modell og kjerneregler

SiteDoc har to nivåer av eierskap:
- **Firma-eide ressurser:** `User`, `Equipment`, `Goods`, `OrganizationTemplate` (delt på tvers av prosjekter via loan-pattern)
- **Prosjekt-eide ressurser:** `Project`, `Byggeplass`, `Faggruppe`, `ExternalCostObject` (refererer firma-ressurser)

5 kjerneregler:
1. Eierskap er enten firma eller prosjekt — aldri begge
2. Firma-eide ressurser deles via loan-pattern (`*Member`, `*Assignment`, `*Valg`)
3. Prosjekt-eide ressurser refererer firma-ressurser via FK (ikke duplisering)
4. Transaksjoner er bare data, ikke arkitekturlag (timer, dokumenter, signaturer)
5. Faggruppe ≠ Firma — ett firma kan ha flere faggrupper på samme prosjekt (se [terminologi.md](terminologi.md))

### Transaksjons-mønster

Klart skille mellom "ressurser" og "transaksjoner":
- **Ressurser:** Stabile entiteter (`User`, `Equipment`, `Project`, `Byggeplass`)
- **Transaksjoner:** Hendelser med snapshot/historikk (`Dagsseddel`, `DocumentTransfer`, `PsiSignatur`, `EquipmentAssignment`)

Transaksjoner kan ha snapshot-felter for å fryse tilstand ved hendelsen — se A.7 i [fase-0-beslutninger.md](fase-0-beslutninger.md).

### Loan-pattern-konvensjoner

Firma-eide ressurser deles til prosjekter via mellom-tabeller:
- `*Member`-suffiks: `ProjectMember` (User → Project)
- `*Assignment`-suffiks: `EquipmentAssignment` (Equipment → Project)
- `*Valg`-suffiks: domene-spesifikke valg-tabeller (f.eks. `ProsjektBibliotekValg`)

Disse mellom-tabellene har ofte:
- `userId`/`equipmentId` (FK til firma-ressurs)
- `projectId` (FK til prosjekt)
- `startAt`/`endAt` (periodisering)
- `rolle`/`status` (kontekst-spesifikt)

## Database (PostgreSQL)

Modell-antall er utledbart (`grep -c "^model " packages/db/prisma/schema.prisma`). Kjernetabeller:

| Tabell | Beskrivelse |
|--------|-------------|
| `users` | Brukere med Auth.js-felter (email, name, image, role), valgfri `organizationId`. Role: `user` (default), `company_admin` (firmaadmin), `sitedoc_admin` (superadmin) |
| `accounts` | OAuth-tilkoblinger (Google, Microsoft Entra ID) |
| `sessions` | Database-sesjoner for Auth.js |
| `verification_tokens` | E-postverifiseringstokens |
| `projects` | Prosjekter med prosjektnummer (SD-YYYYMMDD-XXXX), status, valgfri lokasjon (`latitude`, `longitude`), valgfritt eksternt prosjektnummer (`external_project_number`), valgfri firmalogo (`logo_url`), `show_internal_project_number` (Boolean, default true) |
| `project_members` | Prosjektmedlemmer med rolle (member/admin), `erFirmaansvarlig` (Boolean, per prosjekt), faggrupper via `dokumentflyt_koblinger` |
| `dokumentflyt_koblinger` | Mange-til-mange join-tabell mellom `project_members` og `dokumentflyt_parts` (tidl. `member_enterprises`) |
| `dokumentflyt_parts` | Faggrupper i prosjektet (tidl. `enterprises`): Byggherre, Tømrer, Elektro. Med `enterprise_number`, bransje, firma, farge |
| `byggeplasser` | Lokasjoner med `number` (auto-generert per prosjekt), `type` (deprecated, default `"bygg"`), status (unpublished/published) |
| `drawings` | Tegninger med metadata: tegningsnummer, fagdisiplin, revisjon, status, etasje, målestokk, opphav, valgfri `geoReference` (JSON), `ifcMetadata` (JSON — prosjekt, org, GPS, etasjer, programvare), `gpsOverride` (JSON — manuell GPS/kalibrering for IFC med valgfri similarity-transform), DWG-konvertering (`conversionStatus`, `coordinateSystem`), måling (`mmPrPiksel`, `scale`, `scaleKilde` — DWG-2/D5: `scaleKilde="dwg"` = utledet rett fra tegningens `$INSUNITS`-enheter, måling aktiv direkte), DWG-layout-kobling (`parent_drawing_id`, `layout_navn` — DWG-2/D6: layout-rad peker på hovedtegningen (modelspace); NULL = hovedtegning, gyldig; svak FK, kaskade i kode; erstattes på `(parent_drawing_id, layout_navn)` ved revisjon), DWG-rotasjon + startutsnitt (`auto_rotasjon`, `rotasjon_overstyrt` Float?, `startutsnitt` Jsonb — DWG-2/RETUR 2: `auto_rotasjon` er detektert veggvinkel bakt inn i SVG-koordinatene (bygget aksejevnt, tekst motrotert vannrett); `rotasjon_overstyrt` = brukerens 90°-overstyring (null = følg auto); `startutsnitt` = {x,y,w,h}-brøk av viewBox for zoom-ved-åpning; alle nullbare, NULL gyldig — migrering `20261009120000_dwg_rotasjon_startutsnitt`), DWG-fullstendighetsrapport (`konvertering_rapport` Jsonb — DWG-2/RETUR 4: `{parsetPrType, tegnetPrType, ikkeTegnet}` fra DWG→SVG; `ikkeTegnet` = DXF-typer uten tegnet representasjon utenom allowlist, synlig på test uten å lese kode; NULL = ikke en DWG/DXF-konvertering, gyldig — migrering `20261009130000_dwg_konvertering_rapport`) |
| `point_clouds` | Punktskyer med `potreeUrl` (konvertert octree), `hasClassification`, `hasRgb`, `classifications` (JSON), `boundingBox` (JSON), asynkron konvertering via CloudCompare+PotreeConverter |
| `drawing_revisions` | Revisjonshistorikk for tegninger med fil, status og hvem som lastet opp. `layouter` (JSON, DWG-2/D6/Q3) arkiverer DWG-layoutenes forrige SVG-er `[{layoutNavn, fileUrl}]` så en tidligere revisjon kan vises komplett. `original_file_url` (2026-10-10) arkiverer originalfila (DWG/PDF) pr. revisjon — kopiert fra `Drawing.originalFileUrl` ved ny opplasting; NULL = originalen ikke tatt vare på (eldre revisjoner, gyldig varig tilstand); diskriminator for revisjonsnedlasting. Migreringer `20261008130000_dwg_layout_kobling`, `20261010120000_revisjon_originalfil` |
| `tegningsserier` | Tegningsserie (T2): lett «merk-og-flytt»-gruppering av tegninger fra én rådgiver på én byggeplass. Felt: `name`, valgfri `discipline`/`originator`/`description` (standardverdier), `project_id` (Cascade), `byggeplass_id` (SetNull). `drawings.serie_id` peker hit med `onDelete: SetNull` (sletting av serie løsner tegningen, sletter den aldri). Bærer bevisst **ikke** revisjon/målestokk/status — de er pr. tegning. Migrering `20261008120000_tegningsserie` |
| `report_templates` | Maler med category (oppgave/sjekkliste), prefix, versjon, `domain` (bygg/hms/kvalitet, default "bygg"), `subjects` (JSON-array), `enable_change_log` (Boolean, default false) |
| `report_objects` | Rapportobjekter i maler (27 typer inkl. PSI: info_text, info_image, video, quiz), rekursiv nesting via `parent_id` |
| `checklists` | Sjekklister med bestiller/utfører-entreprise, status, data (JSON), `lest_av_mottaker_ved` (DateTime, settes når mottaker åpner) |
| `tasks` | Oppgaver med påkrevd mal (`template_id`), prefiks+løpenummer (`number`), prioritet, frist, bestiller/utfører (nullable for HMS), utfylt data (`data` JSON), valgfri tegningsposisjon og sjekkliste-kobling, `lest_av_mottaker_ved` (DateTime, settes når mottaker åpner), `byggeplass_id` (nullable, FK SetNull, indeks — ORDRE 28, 2026-11-06): oppgavens egen byggeplass, satt fra aktiv byggeplass ved opprett; tegningens byggeplass vinner ved opprett og tegningsbytte (`velgTaskByggeplass`, `apps/api/src/services/taskByggeplass.ts`). Visning: egen ?? tegningens. Migrering `20261106120000_task_byggeplass` (additiv; backfill fra tegningens byggeplass med diskriminerende WHERE, låst av `apps/api/src/routes/task-byggeplass.integration.test.ts`). Følger IKKE med om tegningen senere flyttes til en annen byggeplass |
| `document_transfers` | Sporbarhet: all sending mellom entrepriser |
| `images` | Bilder med valgfri GPS-data |
| `folders` | Rekursiv mappestruktur med parent_id, `access_mode` (inherit/custom), valgfri `kontrakt_id` (kobler mappe til økonomi-kontrakt → blått ikon) |
| `folder_access` | Tilgangsoppføringer per mappe: entreprise, gruppe eller bruker |
| `documents` | Dokumenter i mapper med fil-URL og versjon |
| `dokumentflyter` | Dokumentflyt per prosjekt. `faggruppeId` (eier-faggruppe, peker til `dokumentflyt_parts`; nullable i DB, men påkrevd ved opprettelse — kun HMS-flyten er eierløs, FG1 [dokumentflyt.md § 7](dokumentflyt.md)), `roller` (JSONB — tilpassbare labels per rolle: `{ registrator?: { label }, bestiller?: { label }, utforer?: { label }, godkjenner?: { label } }`) |
| `dokumentflyt_medlemmer` | Medlemmer i dokumentflyt-steg. `rolle`, `steg`, `faggruppeId` (peker til `dokumentflyt_parts`)/`projectMemberId`/`groupId`, `erHovedansvarlig` (Boolean), `hovedansvarligPersonId` |
| `dokumentflyt_maler` | Maltilknytning per dokumentflyt |
| `task_comments` | Kommentarer/dialog på oppgaver |
| `checklist_change_log` | Automatisk endringslogg for sjekklister |
| `project_invitations` | E-postinvitasjoner med token, status, utløpsdato |
| `group_faggrupper` | Mange-til-mange mellom `project_groups` og `dokumentflyt_parts` (renamet fra `group_enterprises` 2026-04-16) |
| `project_modules` | Aktiverte moduler per prosjekt |
| `psi` | Prosjektspesifikk Sikkerhetsinstruks. Én per prosjekt+bygning (buildingId valgfri). Peker til ReportTemplate, versjonering for ny signering, `guestMessage` (HTML-tekst vist til gjester ved QR-tilgang), soft delete via `deactivatedAt`. category = "psi" (ikke "sjekkliste"). API: 15 endepunkter inkl. deaktiver/reaktiver, kopier (deep copy mal til annen bygning), hentForProsjektPublic, oppdaterGjesteBeskjed |
| `psi_signaturer` | Personlig PSI-gjennomføring. Innlogget bruker (userId) ELLER gjest (guestName/guestCompany/guestPhone). Progresjon, quiz-data, signatur (base64), completedAt, `hmsKortNr` (String? — HMS-kortnummer), `harIkkeHmsKort` (Boolean, default false — avkrysning "Har ikke HMS-kort"). Unique: (psiId, userId) |
| `organizations` | Firmaer/organisasjoner med navn, org.nr, fakturaadresse, logo |
| `organization_projects` | Mange-til-mange mellom organisasjoner og prosjekter |
| `organization_integrations` | Integrasjoner per organisasjon: type (proadm/hr/gps/smartdoc), url, apiKey (kryptert), config (JSON), aktiv. Unik per (orgId, type) |
| `ftd_kontrakter` | Overliggende kontrakt: Byggherre → Entreprenør. Felter: navn, kontraktType (8405/8406/8407), byggherre, entreprenor, byggeplassId (valgfri), hmsSamordningsgruppe. Entrepriser og dokumenter kobles via kontraktId |
| `ftd_documents` | Eneste dokumentmodell. Filinfo, docType, processingState, kontraktId, notaType, notaNr. Header-verdier fra A-nota: utfortPr, utfortTotalt, utfortForrige, utfortDenne, innestaaende, innestaaendeForrige, innestaaendeDenne, nettoDenne, mva, sumInkMva. Mapper → auto scanning. Økonomi → manuell import |
| `ftd_document_pages` | Side→postnr mapping for dokumentasjon per post. Regex: POST XX.YY.ZZ. Arv fra forrige side. Unique constraint (documentId, pageNumber) |
| `ftd_document_chunks` | Søkbare tekstbiter med tsvector (norsk stemming, GIN), NS-koder, sideinfo, `embedding_vector` (pgvector 768 dim, NorBERT), `embeddingState` (pending/processing/done). OCR-fallback (pdftoppm+tesseract), OCR-rensing (CamelCase-splitting, søppelfilter). HNSW-indeks for vektor-søk |
| `ftd_document_blocks` | Blokkbasert dokumentinnhold for flerspråklig visning. Typer: heading/text/image/caption/table. Felter: language, sourceBlockId (peker til norsk original), headingLevel, imageUrl, embedding_vector (multilingual-e5-base 768 dim). Indeks: (documentId, language, sortOrder) |
| `ftd_translation_jobs` | Asynkron oversettelseskø. Status: pending/processing/done/failed. Fremdrift: blocksDone/blocksTotal. Unique constraint: (documentId, targetLang) |
| `translation_cache` | Translation memory — SHA-256 hash av kildetekst → oversatt tekst. Unngår re-oversettelse av identisk innhold. Unique: (contentHash, sourceLang, targetLang) |
| `ai_sok_innstillinger` | AI-søk konfigurasjon per prosjekt: embedding_provider (local/openai), embedding_model, API-nøkler, LLM-provider, søkevekter (JSONB). Én rad per prosjekt |
| `ftd_spec_posts` | NS 3420 budsjettlinjer fra PDF/Excel/XML/GAB. Postnr, beskrivelse, enhet, mengde, pris, sum, NS-kode, fullNsTekst, mengdeDenne, mengdeTotal, verdiDenne, verdiTotal, prosentFerdig (Decimal — sammenligningsfelter for A-nota/perioder), importNotat (String? — notat fra import, f.eks. mengde-avvik). Seksjonsoverskrifter lagres som poster (erOverskrift). Sub-postnr fra prislinjer, postnr-tail merging, auto-dedup. Migrering: `20260330180000_legg_til_import_notat` |
| `ftd_nota_periods` | A-nota/T-nota perioder per faggruppe. Detaljer: [okonomi.md](okonomi.md) |
| `ftd_nota_posts` | Poster per periode med mengde/verdi denne, forrige, total. Detaljer: [okonomi.md](okonomi.md) |
| `ftd_nota_comments` | Kommentarer på spesifikasjonsposter og perioder. Detaljer: [okonomi.md](okonomi.md) |
| `ftd_change_events` | T-nota endringshendelser (varsel/varsel om endring/endringsmelding/regningsarbeid). Detaljer: [okonomi.md](okonomi.md) |
| `ftd_tnota_change_link` | Kobling mellom T-nota-poster og endringshendelser. Detaljer: [okonomi.md](okonomi.md) |
| `omrader` | Kontrollområder på byggeplass for stedsbasert kontroll. Detaljer: [kontrollplan.md](kontrollplan.md) |
| `kontrollplaner` | Kontrollplan per byggeplass — kobler sjekkliste, lokasjon, tid, ansvarlig. Detaljer: [kontrollplan.md](kontrollplan.md) |
| `milepeler` | Frister på ukenivå for kontrollplaner. Detaljer: [kontrollplan.md](kontrollplan.md) |
| `kontrollplan_punkter` | Enkeltpunkter i kontrollplan med stadier, frist, ansvarlig faggruppe. Detaljer: [kontrollplan.md](kontrollplan.md) |
| `kontrollplan_historikk` | Historikk og sporbarhet for kontrollplan-endringer (SAK10 §10-1). Detaljer: [kontrollplan.md](kontrollplan.md) |
| `bibliotek_standarder` | NS 3420-standarder i sentralarkivet (NS3420-K, NS3420-F, ...). Detaljer: [kontrollplan.md](kontrollplan.md) |
| `bibliotek_kapitler` | Kapitler innenfor en standard (KA, KB, KC, KD, FB, FC, ...). Detaljer: [kontrollplan.md](kontrollplan.md) |
| `bibliotek_maler` | Konkrete sjekklistemaler per kapittel; innhold i `bibliotek_mal_objekter`-rader. `version` (Int, migrering `20260916120000`) er en monoton revisjonsteller som bumpes ved innholdsendring (navn/beskrivelse + objekt-CRUD) — grunnlaget for firmanivå-badgen «X versjoner bak». (`versjon String "1.0"` er en frosset relikvi, aldri skrevet — droppes senere runde.) Detaljer: [kontrollplan.md](kontrollplan.md) |
| `organization_templates` | Firma-eid malarkiv (loan-pattern). `versjonAvHovedmal` (Int?, migrering `20260916120000`) fryser `bibliotek_maler.version` ved lån/re-synk — NULL for firmaets egne maler, non-null for lånte (DB-CHECK `organization_templates_laant_har_snapshot` håndhever invarianten; ikke uttrykkbar i Prisma-skjemaet). Soft-delete via `deletedAt`/`deletedById` (Papirkurv-fanen); alle lesende `firmamal.*`-spørringer + seeding (`modul.ts`) filtrerer `deletedAt: null`. Dobbelt-lån av samme bibliotekmal til samme firma sperres av **PARTIELL** unik-indeks `organization_templates_org_laant_aktiv_unik (organization_id, laant_fra_bibliotek_mal_id) WHERE deleted_at IS NULL` (migrering `20260917120000`, rå SQL — partielle indekser er ikke uttrykkbare i Prisma, `@@unique` er fjernet fra skjemaet). WHERE-filteret gjør at en soft-slettet lånt mal IKKE lenger blokkerer gjenlån (angre-fella fra den fulle indeksen i `20260913140000`); to *aktive* lån avvises fortsatt (P2002). Detaljer: [kontrollplan.md](kontrollplan.md) |
| `prosjekt_bibliotek_valg` | Sporbarhet: hvilken `BibliotekMal` som er kopiert til prosjektets `ReportTemplate`. Detaljer: [kontrollplan.md](kontrollplan.md) |

**`timer.dagtype_normer` + `timer.overtid_tidsrom`** (2026-12-06, H1a B79/B80, `feat/h1a-norm-pr-dagtype`, migrering `20261206120000_h1a_norm_pr_dagtype`, 🟡 ikke kjørt — Kenneth kjører): to nye tabeller i `packages/db-timer` (firmamodul, firma-isolert på `organization_id`). `dagtype_normer` = firmaets avkryssede helgedager (`lordag`/`sondag`), unik `(organization_id, dagtype)`; **ingen rad = ikke arbeidsdag, norm 0**; rad = arbeidsdag med hverdagsnormen for datoen — `norm`-kolonnen leses ikke etter 2026-12-09 (🟡 `fix/helg-tekst`) og fjernes eventuelt etter to-stegs-policyen — derfor ingen backfill (vakt: `packages/shared/src/utils/dagNorm.test.ts` «firma uten rader», `apps/api/src/services/timer/arbeidstid.test.ts`). `overtid_tidsrom` (brukes fra H1b) = tidsrom pr. dagtype → lønnsart, FK til `timer.lonnsarter` med `ON DELETE RESTRICT` (lønnsarter mykslettes, `lonnsart.ts`). Ingen eksisterende tabell får ny kolonne.

**`organization_settings.timer_registreringsmodus`** (2026-11-05, `feat/prosjektkort-l1`, migrering `20261105120000_timer_registreringsmodus`, ikke kjørt): `TEXT NOT NULL DEFAULT 'dagskort'` — firmaets visningsmodus for timeføring (`dagskort` \| `prosjektkort`). Kun visning over samme `DailySheet`; ingen backfill (default er gjeldende atferd). Detaljer: [timer.md § Prosjektkort L1](timer.md).

**`varelager.vareforbruk.sheet_machine_id`** (2026-11-27, runde 5 timer, `fix/timer-r5`, migrering `20261127000001_vareforbruk_sheet_machine_id`, 🟡 ikke kjørt — Kenneth kjører): maskinraden varen er ført fra i maskinvinduet. Bare additivt: nullable kolonne + indeks. **Stille tomhet vurdert:** NULL er riktig betydning («vare uten maskin»: eldre linjer, «+ Legg til vare», mobil), ikke tomhet. (a) Ingen backfill: eldre koblinger kan ikke utledes uten å gjette (én maskin på timeraden ≠ varen hører til maskinen). (b) Ingen unik-garanti: én maskin kan ha flere varer. (c) `apps/api/src/routes/vareforbruk-maskin-r5.integration.test.ts` feiler hvis maskinvinduets vare lagres uten maskin-id. Myk validering (`gyldigVareMaskin`): ugyldig kobling gir NULL, varen lagres.

**`timer.sheet_timer.kort_id` på reiserader** (2026-11-20, B32 B, `feat/web-timer-w12`, migrering `20261120120000_w12_reise_kortid`, 🟡 ikke kjørt — Kenneth kjører): steg 1 av to — bare data, ingen ny kolonne. Reiseradene får kort-id etter den delte regelen `velgReiseKort` (`packages/shared/src/utils/reiseKort.ts`), skrevet som én sortering i SQL; reise uten jobb på prosjektet får en utledet id av egen nøkkel. Diskriminerende WHERE `er_reise = true AND kort_id IS NULL`; prosjekt, underprosjekt, byggeplass og `updated_at` røres ikke. Paritet SQL ⇔ delt regel, gate-SQL og «stille tomhet» låses av `apps/api/src/routes/reise-kortid-migrering.integration.test.ts`. Steg 2 (neste utgivelse): utfyllingen én gang til, så `CHECK (kort_id IS NOT NULL)` for alle timerader ([prosjektkort-kortid-spec.md § 3.4](prosjektkort-kortid-spec.md)).

## Viktige relasjoner

- `dokumentflyt_koblinger` er mange-til-mange: en bruker kan tilhøre flere faggrupper i samme prosjekt via `FaggruppeKobling(projectMemberId, faggruppeId)`
- Sjekklister og oppgaver har ALLTID `bestiller_faggruppe_id` (bestiller) og `utforer_faggruppe_id` (utfører). DB-kolonner og Prisma-felt renamet 2026-04-16 (`enterprise_id` → `faggruppe_id`). Snapshot-felt i `document_transfers` beholder gamle `enterprise`-navn for historikk
- `document_transfers` logger all sending mellom faggrupper med full sporbarhet
- Bilder har valgfri GPS-data (`gps_lat`, `gps_lng`, `gps_enabled`)
- Oppgaver kan kobles til tegning med posisjon (`drawing_id`, `position_x`, `position_y`)
- `report_objects` bruker selvrefererande relasjon (`parent_id`) for rekursiv nesting — CASCADE-sletting av barn
- **`Checklist.data`/`Task.data` er nøklet på `report_objects.id`.** Ved oppdatering av en prosjektmal fra firmamalen (`firmamal.oppdaterKopiFraHovedmal`, ↻) gjør serveren en **diff/merge** (`diffObjektTre` i `objektkopi.ts`, ordre 2026-09-17): gamle objekter matches mot nye på `(type, label)` — ENTYDIG nøkkel matcher på tvers av forelder, tvetydig krever matchet forelder — og MATCHEDE objekter beholder sin id (`update`), så dokumentdata følger automatisk og røres aldri. ↻ NEKTES (`PRECONDITION_FAILED`, feltene navngis) kun når et umatchet gammelt objekt fortsatt har utfylt data i et aktivt dokument. **Firma-/sentralnivå har ingen slik sperre** — firmamaler skal alltid kunne redigeres/oppdateres (Kenneth-vedtak 17.09); `OrganizationTemplateObject` bæres aldri av dokumentdata.
- `report_templates` har `category` (`oppgave` | `sjekkliste`), valgfritt `prefix` og valgfri `subjects` (forhåndsdefinerte emnetekster)
- `byggeplasser` tilhører prosjekt, tegninger koblet via `building_id`. `type`-feltet er deprecated
- `drawings` har full metadata med `drawing_revisions` for historikk. Valgfri `geoReference` (JSON) med 2 referansepunkter
- `folders` bruker selvrefererande relasjon for mappetreet. `accessMode`: `"inherit"` eller `"custom"`
- `folder_access` kobler mapper til faggrupper/grupper/brukere via `accessType`
- `projects` har valgfri `latitude`/`longitude` for kartvisning og værhenting
- `project_groups` har `domains` (JSON-array) og `groupDokumentflytParts` for faggruppe-begrenset tilgang
- `group_faggrupper` (renamet fra `group_enterprises` 2026-04-16) er mange-til-mange med unikt constraint `[groupId, faggruppeId]`

## Tilgangskontroll

Hjelpemodul i `apps/api/src/trpc/tilgangskontroll.ts`:

**Svake referanser på tvers av databaser (ordre (10)/(12), 2026-11-05):** `SheetTimer.byggeplassId` / `SheetMachine.byggeplassId` (`db-timer`) peker på `Byggeplass` i kjernen uten `@relation`, så prosjektisoleringen håndheves i server-laget: byggeplassen må høre til radens `projectId` (`apps/api/src/routes/timer/byggeplass-rad.ts`). Interaktive skriveveier avviser (`BAD_REQUEST`); mobil-synken (`syncBatch`) lagrer `null` og logger, så offline-køen aldri stopper. Detaljer: [timer.md § Byggeplass per rad](timer.md).

**Tilgang følger aktivt medlemskap (L2a, 2026-11-05):** alle portene i tabellen under slår opp prosjektmedlemmet med `hentAktivtProsjektmedlem` / `aktivtProsjektmedlemWhere(userId, projectId)` (`findFirst` med `periodeSlutt: null`), og faggruppe- og gruppekoblingene (`faggruppeKoblinger`, `groupMemberships`, `projectGroupMember`) filtreres med `aktivtMedlemWhere`. En avsluttet rad står igjen i tabellen, men gir ingen tilgang. Firmaansvarlig-lista i `verifiserDokumentTilgang`/`byggTilgangsFilter` bruker `aktivAnsattIFirmaWhere` (`services/ansatt.ts`). **B4:** innsender-/mottakergrenen i `avgjorDokumentTilgang` (`packages/shared`) og `byggTilgangsFilter` gir tilgang bare når dokumentet ikke har flyt, når brukeren fortsatt står i flyten, eller når brukeren er melder på en HMS-melding. Fjernet fra flyten = dokumentet er borte, også for den som sendte det inn. `verifiserHmsHandling` krever aktivt prosjektmedlem (eller firma-admin i eierfirmaet) for `tilfoyInformasjon`/`sendInn`. Tester: `apps/api/src/trpc/tilgang-aktivt-medlemskap.test.ts`, L2-radene i `packages/shared/src/utils/tilgangsmatrise.test.ts`. **Myk medlemsfjerning (L2b, 2026-11-05):** prosjekt-, faggruppe- og gruppemedlemskap slettes aldri — fjerning setter `periodeSlutt` og skriver en Activity-rad; fjerning fra prosjektet avslutter også alle koblingene og flytmedlemskapene (ballen flyttes etter B7). Ny innmelding gjenåpner samme rad (`@@unique([userId, projectId])`; `services/prosjektmedlemskap.ts`). Lesesteder som slår opp medlemskap (rolle-/adminsjekker i oppgave, sjekkliste, tegning, psi, vareforbruk, prosjekt, gruppe, folder-tilgang, transfer-snapshot, e-postmottakere, medlemslister og admin-statistikk) filtrerer på aktive rader. Unntak: `autoProsjektAdmin`/`prosjektSeed` (bare nye prosjekter, ingen avsluttede rader kan finnes). **Deaktivering slår gjennom (L3, 2026-11-05) — hybrid:** `OrganizationMember.status` er porten (`krevAktivAnsettelse`, `hentDeaktiverteOrgIder`), og `periodeSlutt` speiler den på prosjektmedlem, flytmedlem, faggruppe- og gruppekobling. `organisasjon.settAnsattStatus` (aktiv=false) kaller `avsluttMedlemskapForPerson` (`services/ansattDeaktivering.ts`) i samme transaksjon: personens aktive rader i prosjekter der firma X er eier eller deltaker avsluttes via `avsluttProsjektmedlem` (ballen flyttes etter B7, eller blir null; restdokumenter utenom en personflyt går til innsender, M3 — se [api.md](api.md) `medlem`). Payloaden i Activity `ansatt_deaktivert` navngir hver avsluttet rad (prosjektmedlem, flytmedlemmer, koblinger) og tidspunktet. **Vilkår (Kenneth 6a):** raden hoppes over når et annet firma Y der personen er aktiv, er eier eller deltaker i prosjektet (`annet_firma_deltar`), eller når raden er opprettet etter ansettelsen i Y og Y er nyere enn X (`opprettet_etter_nytt_firma`). Ved tvil avsluttes ingenting. Reaktivering gjenåpner bare rader der `periodeSlutt` er nøyaktig deaktiveringstidspunktet (endret siden → `endret_siden`, står urørt) og vurderer vilkår (a) på nytt; ball og hovedansvar flyttes ikke tilbake. Payloader fra før L3 gjenåpner ingenting. `medlem.endreFirma`: feilregistrering skriver `ansatt_firma_rettet` og avslutter ingenting; firmabytte gjenåpner Y om Y var deaktivert, avslutter X etter samme vilkår og skriver `ansatt_deaktivert` med `aarsak: "firmabytte"`. `prosjekt.hentMine` og `autoLeggFirmaAdmins` tar bare med aktive ansettelser. Tester: `services/ansattDeaktivering.test.ts`. **Firma-rollen `hms_ansvarlig` fjernet (ordre (9), 2026-11-05, A):** `settFirmaHmsAnsvarlig` (harTilgang=false) tar personpekeren av åpne HMS-saker personen fikk ballen i via rollen, i firmaets prosjekter; ballen blir liggende på Ledd 2 og HMS-gruppa, med historikk og Activity `hms_ansvarlig_fjernet`. Prosjekt-admin og HMS-gruppemedlem beholder ballen ([api.md](api.md) `organisasjon`). Tester: `routes/hms-behandler-fjerning.test.ts`. **Deaktivering flytter HMS-ballen (ordre (11), 2026-11-05):** `settAnsattStatus` (aktiv=false) kjører samme sweep (`flyttHmsSakerVedDeaktivering`) før medlemskapene avsluttes, så M3 aldri ser sakene: HMS-saker personen hadde ballen i som behandler i X-eide prosjekter blir hos HMS-gruppa med historikklinje og Activity `hms_ansvarlig_deaktivert` (før: til melderen uten historikk). Medlemskap som avsluttes i samme deaktivering regnes ikke som beholdt HMS-tilgang; et skånet prosjekt (vilkår 6a) med HMS-gruppe beholder ballen. HMS-saker i prosjekter X bare deltar i, går fortsatt via M3. Tester: `services/ansattDeaktivering.test.ts` (describe «Ordre (11)»).

| Funksjon | Beskrivelse |
|----------|-------------|
| `hentBrukerFaggruppeIder(userId, projectId)` | Returnerer `string[]` eller `null` (admin) |
| `byggTilgangsFilter(userId, projectId)` | Prisma WHERE-filter, `null` for admin |
| `verifiserFaggruppeTilhorighet(userId, faggruppeId)` | FORBIDDEN hvis ikke tilhører (admin-bypass) |
| `verifiserAdmin(userId, projectId)` | FORBIDDEN hvis ikke admin. firma_admin i prosjektets eierfirma (`primaryOrganizationId`) arver admin uten ProjectMember-rad — deltakerfirma gjør ikke |
| `verifiserAdminEllerFirmaansvarlig(userId, projectId)` | Returnerer `{ erAdmin: boolean }`. Admin → true, firmaansvarlig → false. Vanlig member → FORBIDDEN. Brukes for invitasjoner |
| `verifiserProsjektmedlem(userId, projectId)` | FORBIDDEN hvis ikke medlem. firma_admin i prosjektets eierfirma arver tilgang uten ProjectMember-rad — deltakerfirma gjør ikke |
| `verifiserOrganisasjonTilgang(userId, organisationId)` | FORBIDDEN hvis bruker ikke tilhører organisasjonen. company_admin uten organizationId = ugyldig |
| `verifiserDokumentTilgang(userId, projectId, bestillerId, utforerId, domain?)` | Faggruppe + fagområde-tilgang. bestillerId/utforerId nullable for HMS |
| `hentBrukerTillatelser(userId, projectId)` | `Permission`-set fra grupper. `sitedoc_admin`, prosjekt-admin, og `firma_admin` i prosjektets eierfirma (`primaryOrganizationId`, ikke koblede deltakerfirmaer — [sikkerhet.md § 8g](sikkerhet.md)) får alle PERMISSIONS — uavhengig av ProjectMember-rad (fix `c22a345d` 2026-05-28 speilet `verifiserAdmin`-mønster) |
| `verifiserTillatelse(userId, projectId, permission)` | FORBIDDEN hvis mangler |
| `verifiserRetningsrett(userId, projectId, medlemmer, aktivPosisjon, nyStatus, fraStatus)` | POSISJON-basert autorisasjon for statusovergang (403 ved mismatch). Erstattet rolle×status-matrisen `verifiserFlytRolle` i fase 3.4 (`tilgangskontroll.ts:808`) |
| `harFirmaHmsTilgang(userId, organizationId)` | `true` for sitedoc_admin, firma-admin, eller bruker med `"hms_ansvarlig"` i `OrganizationMember.firmaRoller`. Trinn 1 av firma-HMS-dashboard (2026-05-29) |

### 🔴 Stigen fra «ansatt i firmaet» til «ser Sjekklister» — NI ledd (målt 2026-08-28)

Kenneth traff dette på test: en ansatt som er prosjektmedlem OG registrator i
dokumentflyten så likevel verken Sjekklister, Oppgaver eller Tegninger. Målingen fant
ni ledd, og **to parallelle modulsystemer** — der bare det ene har UI.

| # | Ledd | Hvor | Gater |
|---|---|---|---|
| 1 | `User.canLogin` | `apps/web/src/auth.ts:24` | All autentisering. Ingen Credentials-provider finnes → firma-e-post som dør er en endelig sperre |
| 2 | `OrganizationMember.status = "aktiv"` | `tilgangskontroll.ts` (`krevAktivAnsettelse` + `hentBrukersOrg`) | Ansettelse i firmaet. **Ny 2026-08-28** |
| 3 | `ProjectMember` | `tilgangskontroll.ts:18` m.fl. | Medlemskap i prosjektet |
| 4 | `ProjectMember.role = "admin"` | `gruppe.ts:75` | **Omgår ledd 5–6 helt.** Derfor ser admin alt og vanlig ansatt ikke |
| 5 | `ProjectGroup`-medlemskap (brukergruppe) | `gruppe.ts:81` | Uten gruppe → tom modul-liste |
| 6 | **`ProjectGroup.modules`** | `gruppe.ts:81`, lest av `sidebar-elementer.tsx:346` | **Kun 3D** i sidebaren (fra 2026-08-28). Sjekklister/oppgaver/tegninger er fjernet herfra — de er fundament |
| 7 | **`ProjectModule`** | `modul.hentForProsjekt` | HMS-avvik, Timer, Varelager, Økonomi m.fl. (`kreverModul`) |
| 8 | `Faggruppe`-kobling på `ProjectMember` | `byggTilgangsFilter` | Hvilke dokumenter man ser |
| 9 | `DokumentflytMedlem` | flytmodellen | Rolle i en konkret flyt |

🔴 **To modulsystemer på hver sin side av huset.** `ProjectModule` (ledd 7) redigeres på
Innstillinger → **Moduler**. `ProjectGroup.modules` (ledd 6) redigeres på
Innstillinger → **Brukere/Medlemmer**, per brukergruppe (`oppsett/brukere/page.tsx:871`).

To systemer som begge heter «moduler», på to ulike sider, som gater ulike deler av
sidebaren. Modulsiden kan vise at alt er i orden mens det andre blokkerer — og ingenting
i grensesnittet forteller at de er to.

### Registreringsmodellen — nøklene firmaet gir hver ansatt (`OrganizationMember`)

«Ansatte-siden er stedet firmaet gir og tar nøkler — kun der» (Kenneth). Registreringen bor
på `OrganizationMember` (`schema.prisma:222`) og redigeres per ansatt på
`/dashbord/firma/ansatte` (rediger-modal), firmadefaulten på `/dashbord/firma/innstillinger`.

| Felt | Type | Innhold | Fase |
|---|---|---|---|
| `status` | `String` | `"aktiv"` \| `"deaktivert"` + `deaktivertVed` | 1 (2026-08-28, prod) |
| `ansattRolle` | `String` | stilling: `ansatt`/`bas`/`prosjektleder`/`daglig_leder` | eksisterende |
| `avdelingId` | `String?` | avdeling (`Avdeling`, `schema.prisma:2275`) | eksisterende, redigerbar fra fase 2 |
| `firmaRoller` | `String[]` | `firma_admin`/`hms_ansvarlig`/`hr_ansvarlig` | eksisterende |
| `prosjektTilgang` | `String?` | `alle`/`avdeling`/`manuell`; NULL = arv firmadefault | **2 (2026-08-30)** |

🔴 **`modulNokler` er TATT UT av fase 2 (Kenneth 2026-08-30).** Modulmodellen er ikke avklart:
moduler kjøpes på firmanivå, og et felt per ansatt ville tvunget 50 kort-redigeringer når
firmaet kjøper en modul. Ligger hos fabel (`modulmodell-utredning-2026-08-30.md`). Ingen kolonne.

🔴 **Fase 2 LAGRER og VISER, evaluerer IKKE** (Kenneth-vedtak 2026-08-28):
`prosjektTilgang` evalueres ved to hendelser (nytt prosjekt / ny ansatt onboardes) —
begge fase 3, sammen med firmamalen som gjør friksjonen liten.
Evaluatoren er bygget (`apps/api/src/services/prosjektTilgangEvaluator.ts`): nytt prosjekt →
alle aktive ansatte med regel «alle»; ny ansatt → personen inn i firmaets **aktive** prosjekter
(`status: "active"`, Kenneth 2026-12-02 — avsluttede/arkiverte gir ikke nyansatte innsyn).
Endret regel virker ikke bakover (ingen rekjøring). `prosjekt.opprett` returnerer
`tilgang: { lagtTil, avdelingBehandletSomManuell }`, som oversikten viser som én linje.

**Firmadefault:** `OrganizationSetting.prosjektTilgangDefault` (`schema.prisma:349`,
default `"manuell"`) — gjelder som utgangspunkt for nye ansatte; per-ansatt-valg overstyrer.
`"manuell"` fordi prosjekttilgang gir innsyn i prosjektets *dokumenter*, ikke bare timeføring:
`"alle"` ville gitt enhver ansatt innsyn i byggherre-korrespondanse på alle prosjekter.
Migrering: `20260830120000_registrering_fase2_prosjekttilgang` (additiv, ingen backfill).

⚠️ **Korreksjon 2026-08-28:** første versjon av dette avsnittet påsto at ledd 6 ikke
hadde UI. Feil — den ligger på brukergruppe-siden. Målingen var riktig, konklusjonen for
rask.

**Ledd 6 gater KUN klienten.** `group.modules` leses ett sted (`gruppe.ts:81`) og skrives
ett sted (`:534`); **ingen api-rute gater på den.** Å fjerne sidebar-sjekken er derfor
trygt — serveren har aldri nektet på dette grunnlaget.

**Konsekvens for feilsøking:** «hvorfor ser ikke X sjekklistene?» besvares nesten alltid
av ledd 5–6, ikke av ledd 3, 8 eller 9. Sjekk brukergruppe-medlemskapet og gruppens
`modules`-array først.

🟢 **Kenneth-vedtak 2026-08-28 — IMPLEMENTERT:** *«sjekklister og oppgaver skal alltid
være en del av prosjekt — uten dette faller grunnlaget bort. Tegninger er også automatisk
en del av grunnlaget. 3D skal være ekstra feature.»* Sjekklister, oppgaver og tegninger er
tatt **ut av ledd 6** — `kreverGruppemodul` er fjernet fra de tre i
`sidebar-elementer.tsx` (branch `fix/fundament-og-flytvelger`). De er fundament, ikke
moduler. 3D beholder `kreverGruppemodul: "3d"` og forblir valgbar.

Brukergruppe-editoren (`oppsett/brukere/page.tsx`) viser derfor nå **kun `3d`-badgen** —
`alleModulNavn` snevret til `["3d"]`. **Lagrede `group.modules`-verdier for de tre
fundament-modulene røres IKKE** (harmløs rest, migrering uten gevinst; toggle bevarer dem).
Serverens `alleGruppeModuler` (`gruppe.ts:27`) står også urørt — den er en admin-default,
ikke lagret data, og leses ikke lenger for de tre.

🟢 **Modalens ekskludering var PER PROSJEKT, nedtrekkets PER ROLLE — måling 2026-08-28.**
De to plukkerne på dokumentflyt-oppsettet svarte ulikt om samme person fordi de er to
funksjoner på samme flate, ikke to varianter av én:
- **Modalen «Legg ansatte i rollen»** (`AnsattVelgerModal` via `hentLedigeFirmaBrukere`)
  filtrerte bort alle som alt var `ProjectMember` i prosjektet — **scope: per prosjekt**.
  Riktig for prosjektmedlem-flaten (man re-legger ikke et medlem), feil for flyt der samme
  person skal kunne stå i to roller. Derfor forsvant Ola/Per.
- **Nedtrekket** (`LeggTilMedlemDropdown`) ekskluderte kun dem som alt sto i **nøyaktig
  denne rollen** — **scope: per rolle**. Skjulte derfor aldri en person for å stå i en
  *annen* rolle; tilbød Ola under Godkjenner selv om han var Registrator.

De kunne aldri bli enige fordi de aldri målte det samme. Løst (branch
`fix/fundament-og-flytvelger`): modalen fikk flyt-modus (`dokumentflytId`-prop + ny
`dokumentflyt.hentFirmaBrukereForFlyt`) som lister ALLE aktive ansatte og **merker** dem
som alt står i en rolle i **denne flyten** (per flyt, ikke per prosjekt) i stedet for å
skjule dem. Nedtrekket skjulte aldri noen → uendret; ⚠️ liten restanse: det viser ikke
rolle-merket på sine PERSONER-linjer (paritet ville kreve å tre flyt-rolle-data gjennom
dropdownen — ikke gjort).

**Tilgangslogikk for dokumentvisning:**
- Admin ser alltid alt
- Firmaadmin (aktiv `firma_admin` i `OrganizationMember.firmaRoller`) ser alt i prosjekter **eget firma eier** (`primaryOrganizationId`), også uten ProjectMember-rad — unntatt private HMS-saker, som for prosjektadmin. Deltakerfirma gir det ikke. Kode: `erFirmaAdminForProsjekt` brukt i `byggTilgangsFilter` og `verifiserDokumentTilgang` → `avgjorDokumentTilgang` (grunn «firmaadmin»). Vedtak: § Roller, FIRMAADMIN-TILGANG
- Direkte faggruppe-tilgang: bruker ser dokumenter der egen faggruppe er bestiller/utfører
- Fagområde-tilgang via grupper:
  - Gruppe uten faggrupper → tverrgående: ser ALLE dokumenter med matchende domain
  - Gruppe med faggrupper → faggruppe-begrenset: kun matchende domain OG faggruppe
- Flyt-medlemskap: person, faggruppe eller gruppe som står i dokumentets flyt
- Samlet: union av grenene over
- ⏸ **Parkert 2026-12-19 (vedtatt, bygges ikke nå; tas i dokumentflyt-gjennomgangen i BACKLOG):** for dokumenter som ikke er HMS gir faggruppe-direkte og fagområde via grupper ikke lesing; flyt-medlemskap, part og firmaansvarlig gjør det som før, og admin/firmaadmin følger en firmainnstilling (standard av). HMS uendret. [dokumenttilgang-flyt-spec.md](dokumenttilgang-flyt-spec.md)

**Firma-HMS-bypass i `byggHmsSynlighetsFilter` (2026-05-29):**
HMS-spesifikk synlighetsfilter (`apps/api/src/routes/hms.ts`) sjekker etter HMS-gruppe-medlemskap også for firma-HMS-rolle. Hvis prosjektet har `primaryOrganizationId` og `harFirmaHmsTilgang(userId, orgId)` returnerer true, returnerer filteret `null` (full synlighet, også private HMS-dokumenter). Påvirker både prosjekt-nivå-HMS-side og `hms.hentFirmaOversikt`-aggregering. Bypass-rekkefølge: sitedoc_admin → ProjectMember.admin → HMS-gruppe-medlem → **firma-HMS-tilgang** → privat-policy-fallback.

**Rettighetsbasert redigering (per dokument):**
- `utledDokumentRettighet()` i `@sitedoc/shared` → `"admin"` / `"redigerer"` / `"leser"`
- Admin/registrator → alltid admin. Terminal status → alltid leser.
- Har ballen + `DokumentflytMedlem.kanRedigere = true` + edit-tillatelse → redigerer
- `kanRedigere` settes per flytmedlem i dokumentflyt-oppsettet (toggle i UI)
- Fallback: brukere uten grupper (`tillatelser.size === 0`) får redigering hvis de har ballen

**UI-tilgangskontroll (web):**
- `gruppe.hentMineTillatelser` eksponerer tillatelser til klienten
- `gruppe.hentMinFlytInfo` returnerer `userId`, `projectMemberId`, `entrepriseIder`, `gruppeIder`, `erAdmin`
- `HovedSidebar` — Maler-ikonet skjules uten `manage_field`
- `OppsettLayout` — Produksjon-seksjonen skjules uten `manage_field`
- Mønster: `tillatelse?: Permission` på nav-element-interfaces

## Fagområder (domain)

Maler har `domain` (`"bygg"` | `"hms"` | `"kvalitet"`, default `"bygg"`). Grupper har `domains` og valgfri entreprise-tilknytning.

**Konsept:** HMS-gruppen (domains=["hms"], ingen faggrupper) ser ALLE HMS-dokumenter tverrgående. I dag gir domenet «bygg» på en gruppe lesing av bygg-dokumenter på tvers av flyter. ⏸ **Parkert 2026-12-19 (vedtatt, bygges ikke nå):** «bygg» og «kvalitet» gir ingen tilgang og fjernes fra velgeren — [dokumenttilgang-flyt-spec.md](dokumenttilgang-flyt-spec.md) § 5.

**Tillatelsestyper:** Gamle: `manage_field`, `create_tasks`, `create_checklists`, `view_field`. Nye granulære: `checklist_edit/view`, `task_edit/view`, `template_manage`, `drawing_manage/view`, `folder_manage/view`, `enterprise_manage`, `member_manage`. `utvidTillatelser()` mapper gamle → nye.

**Global tillatelsesstyring:** Tillatelser per gruppe-mal er globale — kun SiteDoc-admin kan endre. Prosjektadmin kan kun tilordne brukere til grupper.

## tRPC-Context — `lagContextStamme`-mønsteret

tRPC-Context (`apps/api/src/trpc/context.ts`) bygges på tvers av to runtimes som har ulike auth-flyter:

- **Fastify** (`apps/api`): direkte DB-lookup på `sessionToken`, støtter både cookie (web-trafikk via Cloudflare Tunnel) og `Authorization: Bearer` (mobil-trafikk)
- **Next.js** (`apps/web/src/app/api/trpc/[...trpc]/route.ts`): bruker `auth()` fra next-auth + separat impersonering-DB-lookup. Kun cookie-flyt.

Begge bygger samme Context-objekt med identiske felter. For å hindre type-drift (verifisert som reell hendelse 2026-05-27 ved H1-deploy) brukes en delt `lagContextStamme(input: ContextStammeInput)`-helper som bygger felt-stammen — alle Context-felter unntatt `req`/`res` som varierer mellom runtimes. Hver side spreader inn resultatet og legger på runtime-spesifikk `req`/`res`.

**Regel:** Når Context utvides med et nytt felt, må feltet legges til på enten `ContextStamme`-return-type (felt som ikke trenger auth-utleding) eller `ContextStammeInput` (felt som trenger runtime-spesifikk utleding). TypeScript-kompilatoren tvinger oppdatering av begge kallsteder via input-typen — drift kan ikke smuglses inn ved at kun én side oppdateres.

Auth-utledning er bevisst forskjellig per runtime (Auth.js vs DB-lookup). Helperen håndterer kun felt-stammen, ikke auth-flyt. Se [historikk-2026-05.md § lagContextStamme + B5](historikk-2026-05.md) for full bakgrunn.

## Statusoverganger

Valideres via `isValidStatusTransition()` fra `@sitedoc/shared`:
```
draft → sent → received → in_progress → responded → approved | rejected → closed
                                                      rejected → in_progress
draft / sent / received / in_progress → cancelled (irreversibel)
```

## Rapportobjekter (27 typer)

| Type | Kategori | Beskrivelse |
|------|----------|-------------|
| `heading` | tekst | Overskrift |
| `subtitle` | tekst | Undertittel |
| `text_field` | tekst | Tekstfelt |
| `list_single` | valg | Enkeltvalg (kontainer med betingelse) |
| `list_multi` | valg | Flervalg (kontainer med betingelse) |
| `integer` | tall | Heltall |
| `decimal` | tall | Desimaltall |
| `calculation` | tall | Beregning (formel) |
| `traffic_light` | valg | Trafikklys. Uten `config.options`: fire kanoniske lys (Godkjent/Anmerkning/Avvik/Ikke relevant). Med `config.options`: feltets egen delmengde + rekkefølge + valgfri egen etikett per verdi — se under |
| `date` | dato | Dato |
| `date_time` | dato | Dato og tid |
| `person` | person | Enkeltperson |
| `persons` | person | Flere personer |
| `company` | person | Firma/faggruppe |
| `attachments` | fil | Filvedlegg |
| `bim_property` | spesial | BIM-egenskap |
| `zone_property` | spesial | Sone-egenskap |
| `room_property` | spesial | Rom-egenskap |
| `weather` | spesial | Vær |
| `signature` | spesial | Signatur |
| `repeater` | spesial | Repeterende seksjon (dupliserbare rader) |
| `location` | spesial | Lokasjon (read-only kart) |
| `drawing_position` | spesial | Posisjon i tegning |
| `info_text` | psi | Informasjonstekst (PSI) |
| `info_image` | psi | Informasjonsbilde (PSI) |
| `video` | psi | Video-element (PSI) |
| `quiz` | psi | Quiz med spørsmål og svaralternativer (PSI) |

Metadata i `REPORT_OBJECT_TYPE_META`. Konfigurasjon lagres som JSON i `report_objects.config`.

**Trafikklys — valgbart lyssett (2026-09-27):** `traffic_light` er ÉN felttype med et valgbart lyssett i `config.options`. Fargene er nøklet på VERDI (`green`/`yellow`/`red`/`gray`) i renderne (`FARGE` web/mobil, `TRAFIKKLYS` i `packages/pdf/konstanter.ts`); `config.options` bærer bare HVILKE av de fire kanoniske verdiene feltet tilbyr, i hvilken rekkefølge, med valgfri egen etikett per verdi. Rendreren (`TrafikklysObjekt` web+mobil, `felt.ts`/`arkivmal/repeater.ts` i pdf) leser `config.options` når den finnes og faller til det kanoniske firelys-settet ellers — delt lesing i `@sitedoc/shared.trafikklysOpsjoner` (`standardtekster.ts`), speilet i pdf (`trafikklysEtikettPdf`), voktet av `pdf-shared-tvilling-paritet.test.ts`. Egne etiketter som er seedet standardtekst oversettes ved rendring (`oversettStandardtekst`); firmaets egne strenger vises rått. Validering (`mal.ts`): hver verdi må være én kanonisk nøkkel, ingen duplikater, minst to lys — antallet er IKKE låst til 3/4. Systemmalene «HMS-avvik»/«Status» (tre lys: Åpent/Under behandling/Lukket) og «Godkjenning»/«Beslutning» (fire lys: Godkjent/Delvis godkjent/Avvist/Ikke behandlet) bruker dette; malbyggerens palett tilbyr ett tre-lys- og ett fire-lys-objekt (begge `traffic_light`, ulik seedet `options`).

**Rekursiv kontainer-nesting:**
- Kontainertyper: `list_single`, `list_multi`, `repeater` (`erKontainerType()`)
- Forelder-barn via `report_objects.parent_id` — ubegrenset nesting
- Betingelse: `conditionActive: true`, `conditionValues: string[]` i config
- Repeater aksepterer alltid barn uten betingelse

**Opsjon-normalisering:**
- Alternativer kan være strenger (`"Ja"`) eller objekter (`{value, label}`)
- `opsjonTilStreng()` (web) og `normaliserOpsjon()` (mobil)

## Ytelsesindekser

Sentrale ytelsesindekser:
- `checklists`: `(project_id, status)`, `(project_id, dokumentflyt_id)`
- `tasks`: `(project_id, status)`, `(project_id, dokumentflyt_id)`
- `document_transfers`: `(project_id, sender_id)`, `(project_id, recipient_user_id)`
- `dokumentflyt_medlemmer`: `(dokumentflyt_id, rolle)`
- `project_members`: `(project_id, er_firmaansvarlig)`

## Roller og tilgangsnivåer (flyttet fra CLAUDE.md 2026-10-28)

To DB-kolonner styrer tilgang: `User.role` (`sitedoc_admin` | `company_admin` | `user`) og `ProjectMember.role` (`admin` | `member`). Kapabiliteter på ProjectMember (boolean-felter) gir spesifikke tilleggs-rettigheter uten å endre rolle.

| Nivå | DB-verdi | Arver | Beskyttelse |
|------|----------|-------|-------------|
| **Superadmin** (Kenneth) | `User.role = "sitedoc_admin"` | Alt | `verifiserSiteDocAdmin()` |
| **Firmaadmin** (kundens admin) | `OrganizationMember.firmaRoller` inneholder `"firma_admin"` (aktiv) | Admin i alle prosjekter **eget firma eier**, UTEN ProjectMember-rad (FIRMAADMIN-TILGANG 2026-11-25) | `erFirmaAdminForProsjekt()` i `verifiserAdmin()`/`verifiserProsjektmedlem()` |
| **Prosjektadmin** | `ProjectMember.role = "admin"` | — | `verifiserAdmin()` |
| **Prosjektmedlem** | `ProjectMember.role = "member"` | — | `verifiserProsjektmedlem()` |

**Oppretter av prosjekt (F13c 1A, Kenneth 2026-11-23):** den som oppretter et prosjekt for sitt eget firma (aktiv ansettelse), blir prosjektadmin. Hen kobles ikke til noen faggruppe (FIRMAADMIN-TILGANG C, 2026-11-25, [dokumentflyt.md § Faggruppe](dokumentflyt.md)). sitedoc_admin som oppretter for et annet firma, blir ikke medlem; hen setter opp medlemmer, faggrupper og flyter via bypassen (`verifiserAdmin`, `verifiserProsjektmedlem`, `gruppe.hentMinTilgang`/`hentMinFlytInfo`). Prosjektet kan da starte med 0 medlemmer. `services/oppretterMedlemskap.ts`. Siste aktive prosjektadmin kan ikke fjernes med `medlem.fjern`.

**Kapabilitets-felter på ProjectMember** (boolean, eksplisitt opt-in):
- `kanAttestere` — gir timer-attestering uten prosjekt-admin (vedtatt 2026-05-02). `role="admin"` har implisitt attestering-tilgang. Fra w10b (plan web-timeføring § 4.6, § 4.10) avgjøres retten av `attesteringsOmfang` (liste) og `attesteringsFirmaer` (handlinger) i `apps/api/src/routes/timer/dagsseddel.ts`: aktivt prosjektmedlem med admin eller `kanAttestere`, aktiv ansatt i sedelens firma. `erProsjektLeder` er slettet.
- `erFirmaansvarlig` — flyt-relatert ansvar (eksisterende felt).

**Tilgangsfunksjonene** i [tilgangskontroll.ts](../../apps/api/src/trpc/tilgangskontroll.ts): `verifiserProsjektmedlem()` (`:750`, sitedoc_admin, aktivt medlem eller firma-admin med riktig org; firma-ansatte på interne prosjekter) og `verifiserAdmin()` (`:690`, prosjektadmin, firma-admin eller sitedoc_admin). En funksjon `harProsjektTilgang()` finnes ikke (målt 2026-11-23). 🟡 Avvik med egne sjekker, retting avventer Kenneth (P1): `psi.ts` (egen admin-sjekk), `dagsseddel` `list`/`hentDagstotal` (firma_admin uten statussjekk), inline-sjekker i byttEier/flytt/tegning. `company_admin` uten `organizationId` er ugyldig — fanget i `verifiserOrganisasjonTilgang()`.

**Kritiske regler:**
- Firma-admin ser **KUN** sitt eget firmas data — absolutt umulig å se andre firmaer
- **SYSADMIN-IKKE-DEAKTIVERT (Kenneth 2026-11-25, «Ja, bestill»):** en systemadmin (`User.role = "sitedoc_admin"`) regnes aldri som deaktivert. `bruker.hentMin` gir `erDeaktivert: false` for sitedoc_admin selv når alle hens ansattrader er `deaktivert` (`apps/api/src/routes/bruker.ts:42`), så deaktivert-skjermen i `apps/web/src/app/dashbord/layout.tsx:30` og `dashbord/page.tsx:136` aldri stenger hen ute. Serverportene (`krevAktivAnsettelse` m.fl.) slipper allerede sitedoc_admin inn før ansettelsessjekken. `organizationId` i svaret er uendret. Mobil leser ikke flagget. Vanlig ansatt med bare deaktiverte rader ser fortsatt forklaringen; bruker uten rader venter på tilgang som før. Test: `apps/api/src/routes/bruker-hentmin-deaktivert.test.ts`.
- **FIRMAADMIN-TILGANG (Kenneth 2026-11-25, «Ja, A–D»):** «Silje må som firma admin ha full tilgang på alle firmaets prosjekter. må kunne legge seg selv til og fra etterbehov, både i dokumentflyter og prosjektadgang. samt som attestator for timer.» og «Ja prosjektadmin og firmaadmin trenger samme unntak som de andre sjekkene, isolert til eget firma.» Alt gjelder bare prosjekter eget firma **eier** (`primaryOrganizationId`), aldri deltakerfirma:
  - **A — prosjektlistene:** `prosjekt.hentAlle` og `hentSistBrukte` viser også alle prosjekter eid av firmaer der brukeren er aktiv `firma_admin` (`hentFirmaAdminOrgIder`, `medlemEllerFirmaAdminWhere` i `apps/api/src/routes/prosjekt.ts`). «Mine» (`hentMine`) er fortsatt bare medlemskap (B1-vedtaket). Frosne prosjekter er fortsatt skjult uten `inkluderFrosne`. Mobil bruker ingen av de to. Test: `apps/api/src/routes/prosjekt-firmaadmin-liste.test.ts`.
  - **B — dokumenter uten medlemsrad:** `byggTilgangsFilter` (liste) og `verifiserDokumentTilgang` (detalj) gir firmaadmin prosjektadmin-grenen, med samme unntak for private HMS-saker (`IKKE_PRIVAT_HMS`; HMS-behandler via firmaets `hms_ansvarlig` ser alt). Den delte beslutningen er `avgjorDokumentTilgang` (`erFirmaAdminEier`). Firmaadmin får ikke flytrettigheter automatisk ([dokumentflyt.md § Admin-nivå i flyt-laget](dokumentflyt.md)). Test: `apps/api/src/trpc/firmaadmin-tilgang.test.ts` + matriseradene «B:» i `packages/shared/src/utils/tilgangsmatrise.test.ts`.
  - Fra før (målt 2026-11-25): porten (`verifiserProsjektmedlem`/`verifiserAdmin`), attestering (`timer/dagsseddel.ts`), å legge seg selv til som medlem (`medlem.ts`) og i dokumentflyt (`dokumentflyt.ts`).
- Firma-grense-sjekk ligger **ALLTID** i server-laget (tRPC), aldri kun i frontend
- **Én bruker, ett firma** (Kenneth 2026-11-15, POST (15), ✅ merget `ca50ba1f`):
  - `medlem.registrer` med `organizationId` avviser med FORBIDDEN når brukeren allerede er aktivt ansatt i et annet firma og ikke har rad i dette (`medlem.ts`). Uten `organizationId` legges brukeren til prosjektet som før.
  - **Gjesteprosjekt** = medlem i prosjektet, men eierfirmaet (`primaryOrganizationId`) er ikke et firma brukeren er aktivt ansatt i (`erGjesteprosjekt`, `packages/shared/src/utils/gjesteprosjekt.ts`). Det hentes med `prosjekt.hentGjesteprosjekter`, som utelater deaktiverte eierfirmaer og standalone.
  - **Timer følger eget firma:** en ren gjest fører ikke timer på prosjektet. `ProjectOrganization`-koblingen er uendret, så et koblet eget firma kan fortsatt føre timer (T.10, `hentForTimer`, `verifiserProsjekterTilhørerFirma`).
- **`sitedoc_admin` som har valgt et firma opptrer som firmaadmin for det firmaet** (Kenneth 2026-11-14): `verifiserOrganisasjonTilgang` (`tilgangskontroll.ts:873`) og `autoriserAdminForFirma` (`:910`) slipper rollen likt gjennom uten medlemskap. Kallerliste: [sikkerhet.md § 8o](sikkerhet.md).
- En firma-admin kan bare koble prosjekter **firmaet selv eier** til firmaet: `organisasjon.leggTilProsjekt` krever `project.primaryOrganizationId === organizationId` (prosjekt uten eier avvises). Andre firmaer kobles bare av sitedoc_admin (`admin.tilknyttProsjekt`). Se [sikkerhet.md § 8e](sikkerhet.md)
- Firma-admin-bypassen (`erFirmaAdminForProsjekt`) gjelder **kun eierfirmaet** (`Project.primaryOrganizationId`); eier `null` gir ingen bypass. En `ProjectOrganization`-rad for et deltakerfirma gir ingen admin-rett — firma-admin der er vanlig medlem. Ingen rute skal ha egen kobling-bypass (`gruppe.hentMinFlytInfo` og `dagsseddel.erProsjektLeder` bruker predikatet). Se [sikkerhet.md § 8g](sikkerhet.md)
- Hver rute som leverer dokumentinnhold eller fil, sjekker mappetilgang (`hentTilgjengeligeMappeIder`) etter prosjektporten. Det gjelder søket (`ftdSok`, `aiSok`) og dokumentvisningen i `mappe.ts` (`hentDokumenter`, `hentDokumenterMedSpraak`, `hentDokumentBlokker`). `organisasjon.hentForProsjekt` krever medlemskap og returnerer eierfirmaet (`primaryOrganization`, [§ 8j](sikkerhet.md)). Mappetilgang endres bare av prosjektadmin (`mappe.settTilgang` → `verifiserAdmin`, [§ 8h](sikkerhet.md)). Se [sikkerhet.md § 8f](sikkerhet.md)
- API-nøkler sendes **ALDRI** til klienten — returner kun `harNøkkel: boolean`
- Firmaoverføring (standalone → Organization) er **permanent** — krever superadmin + firmaadmin-godkjenning

**Organisasjonsmodellen — to spor:**
- **Standalone** (`organizationId = null`) — gyldig permanent tilstand, ikke en mangel
- **Under Organization (firma)** — firma-admin har innsyn, integrasjoner og firmamoduler tilgjengelig

**Kryssorg-deling:**
- Deaktivert som standard (`eksternDeling = false` på Project)
- Kun push, aldri pull — sender initierer
- Varsling ≠ deling — RUH gir varsel med metadata, ikke dokumentet
- Ingen duplikater — dokument bor alltid hos eier-org

## Modul-plassering (flyttet fra CLAUDE.md 2026-10-28)

Nye moduler (timer, maskin) bruker samme PostgreSQL-instans men separate Prisma-skjemaer. Delt auth via eksisterende next-auth sessions-tabell. Nye modulers tabeller skal ALDRI inn i `packages/db`.

- **Integrert i web-appen** (enklest): `apps/web/src/app/<modul>/` + `packages/db-<modul>/`. Ingen egen DNS, port eller deploy. Maskin bruker dette mønsteret.
- **Isolert app** (når modulen trenger separat skalering, tilgang eller deploy): `apps/<modul>/` + `packages/db-<modul>/` + egen DNS. Foreløpig bruker ingen moduler dette — Timer ble bygget integrert (api-routere + `db-timer` + web/mobil-ruter), ikke som egen app.

## Schema- og migreringsregler (flyttet fra CLAUDE.md 2026-10-28)

- Alle database-endringer via Prisma-migreringer (`pnpm db:migrate`, prosjektets Prisma — ikke global `npx prisma`).
- **ALDRI slett eksisterende data** — migreringer må bevare brukere, medlemskap og prosjektdata (bruk ALTER/RENAME/INSERT, ikke DROP+CREATE).
- **To-stegs migrations-policy** (ufravikelig fra 2026-04-26):
  1. Aldri slett kolonner i én migrering. Steg 1: legg til ny kolonne (nullable). Steg 2: migrer data. Steg 3: NEXT release setter NOT NULL eller dropper gammel
  2. Migrasjoner ALDRI redigeres etter merge til `main` — sikrer reproduserbarhet
  3. Cross-package-FK håndteres som svake String-felt uten Prisma `@relation` (etablert mønster i `db-maskin`)
- **Migrasjons-backfill-disiplin** (ufravikelig fra 2026-05-26): Aldri hardkode én enkelt verdi på alle rader uten eksplisitt WHERE som matcher felt utover `domain` — bruk `prefix`/`name`/diskriminerende felt (`UPDATE ... WHERE prefix='SJA' SET subdomain='sja'` per kjent verdi, ikke én generisk default). Lærdom 2026-05-26 (HMS-mal-backfill traff SJA/RUH-maler) + oppfølger-fiks: se git-historikk.
- **Stille tomhet er forbudt** (ufravikelig fra 2026-09-10, Kenneth-vedtak): En ny kolonne eller koblingstabell som bærer **identitet eller kobling** krever tre ting i SAMME release, ellers skal den ikke bygges: **(a) backfill** av alle eksisterende rader — en kolonne som fødes tom er en felle fra dag én · **(b) DB-garanti** mot duplikat/tvetydighet (unik eller partial unique index), slik at ingen leser må gjette · **(c) en test som FEILER når feltet er tomt** der det skal ha verdi. Krav (c) er det avgjørende — de tre sakene under ble alle funnet ved at Kenneth så noe rart på skjermen, ikke av systemet. **Utled aldri identitet fra en ikke-unik egenskap** (`find()` på et flagg flere rader deler) — det er gjetting med pen syntaks. Lærdom 2026-09-10, tre saker på tre dager: `users.ny_navigasjon` (flagg overlevde utrullingen, 10 identiske verdier, null lesere) · `group_faggrupper` (skrivevei fjernet `e14f2aa0` 23.03, tom i 22/22 prosjekter i et halvt år, ingen alarm) · HMS-gruppe-deteksjon (to grupper bar `domains:["hms"]`, `find()` plukket vilkårlig).

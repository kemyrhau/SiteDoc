# Dokumenttilgang bare via flyt (spec)

> ⏸ **Parkert 2026-12-19. Bygges ikke nå.** Kenneth 2026-12-19: *«Vi endrer ikke dokumentflyten nå. Egen gjennomgang
> av dokumentflyt må taes for seg og ikke sammenblandes med kobling mellom timer og ny dokumentflyt/godkjenning»*.
> - Fila tas inn i gjennomgangen i `BACKLOG.md` § «Dokumentflyt — flytting mellom flyter …».
> - Innholdet står som det ble vedtatt: Kenneths svar, regelen og måle-SQL-en.
> - Måle-SQL-en (§ 6) er ikke kjørt mot test eller prod.
> - Godkjenningssaker har sin egen, avgrensede regel i [godkjenning-modul-utredning.md](godkjenning-modul-utredning.md)
>   § 2.5 og § 3, og den er ikke avhengig av denne fila.
>
> Fabel. Målt mot develop @ `c2de4df9` (lest, ikke kjørt). Gjelder oppgaver og sjekklister. HMS er uendret.

> **Kenneth 2026-12-19, ordrett** (etter skjermbilde av Brukergrupper → Tilganger → Domener):
> *«Slik domene vises for meg nå. Så var ikke dette funksjonen jeg trodde den skulle bli. Domene HMS har trolig rett
> funksjon. Domene bygg skulle aldri gi tilgang til dokumenter i flyter på tvers av oppsett. Kun synlige navn/grupper i
> en flyt bør ha tilgang. Eneste unntak prosjektadmin og firmaadmin-> disse to siste bør være en firmainstilling der
> firma selv velger om disse skal se alt uten å være medlem»*
>
> Samme dag: *«ingen flyter skal lekke tilgang, enest måten er dersom admin flytter et dokument til ny flyt. Hms er ikke
> medtatt i min konklusjon, den fungerer slik den er nå.»* · *«hvis en gruppe er gitt tilgang i en dokumentflyt skal
> denne selvsagt også ha tilgang.»*
>
> **Svarene på spørsmålene, samme dag:**
> - Domener: *«Domenet bygg skal ikke gi tilgang på noe, kun hvis bygg er registrert i en dokumentflyt»* · *«det samme
>   gjelder domenet kvalitet»* · *«lukk til flyten, med unntak av adminiatrator (firma/prosjekt)»*
> - Faggruppe: *«Faggruppe -> alt ok. Men faggruppe alene skal ikke gi tilgang til dokumentflyt. Det er det selve
>   dokumentflytens medlemsskap som git tilgang»*
> - Firmaansvarlig: *«ok la stå»*
> - Firmainnstillingen: *«av, da kan firmaet overstyre selv ved behov»*
> - Flytting av et dokument til en annen flyt: *«som i dag»*
> - *«Dagens kode bestemmer hva vi kan gjøre nå. Kun endringer vi diskuterer her skal utføres. Ikke tilføy betingelser
>   vi ikke har drøftet»*

**Kort fortalt:**
- **Et dokument i en flyt leses bare av dem som står i flyten:** som person, gjennom en faggruppe eller gjennom en
  gruppe som står i flyten.
- **Unntaket er prosjektadmin og firmaadmin.** Firmaet velger i en innstilling om de ser alt uten å stå i flyten.
  Innstillingen er av til firmaet slår den på.
- **Gir ikke lenger lesing alene:** domenene «Bygg» og «Kvalitet» på en brukergruppe, og at egen faggruppe er
  bestiller eller utfører på dokumentet.
- **Uendret:** firmaansvarlig, bestiller og mottaker, redigering, flytting mellom flyter og HMS.
- **Før utrulling** måler Kenneth hvem som mister hva (SQL i § 6).

---

## 1. Regelen

| Dokument | Hvem leser |
|---|---|
| **I en flyt** (domene «bygg», «kvalitet» og «godkjenning») | Aktive medlemmer av flyten (`periodeSlutt = null`): person, faggruppe eller gruppe som står i flyten. Bestiller og mottaker så lenge de står i flyten (B4, 2026-11-05, uendret). Firmaansvarlig som i dag. Prosjektadmin og firmaadmin i eierfirmaet når innstillingen er på (§ 4). SiteDoc-admin |
| **HMS** (`domain = "hms"`) | Uendret: dagens regler (H3, `hms-domenemodell.md` § HMS-flyt) |

**Dokumenter uten flyt** får ingen egen regel. Fakta:
- Nye oppgaver og sjekklister kan ikke opprettes uten flyt. `oppgave.opprett` og `sjekkliste.opprett` avviser med
  «Dokumentflyt er påkrevd …» og lagrer `dokumentflytId` ved opprettelsen. Også en kladd står derfor i en flyt.
- Unntaket er HMS i gamle prosjekter uten HMS-flyt.
- En flyt med dokumenter kan ikke slettes (`dokumentflyt.slett` teller dokumentene først).
- Flytløse dokumenter finnes derfor bare som gamle data. På lokaltest er det én oppgave fra 24.07 og én HMS-kladd
  (målt av orkestrator 2026-12-19).
- Grenene i § 2 gjelder dem på samme måte som andre dokumenter.

**Redigering er uendret.** `utledDokumentRettighet` (`packages/shared/src/utils/flytRolle.ts`) avgjør som i dag:
- Prosjektadmin og SiteDoc-admin: admin.
- Avsluttet status (`TERMINALE_DOKUMENTSTATUSER`): leser.
- Kladd: gruppetillatelsen `checklist_edit` eller `task_edit`.
- Ellers redigerer bare den som har ballen, etter flytleddets `kanRedigere` og samme gruppetillatelse.

Flytmedlemskap gir lesing, ikke redigering. Posisjonen i flyten avgjør handlingene som før (`harBallenPosisjon`,
`retningsrettigheter`).

## 2. I dag — grenene og hva som endres

Grenene står i fast rekkefølge i `avgjorDokumentTilgang` (`packages/shared/src/utils/avgjorDokumentTilgang.ts`).
`byggTilgangsFilter` (`apps/api/src/trpc/tilgangskontroll.ts`) speiler dem for lista.

| Gren (`grunn`) | I dag | Etter, for dokument som ikke er HMS |
|---|---|---|
| «admin» (sitedoc_admin) | Ser alt | Uendret |
| «prosjektadmin» | Ser alt unntatt privat HMS | Bare når firmainnstillingen er på |
| «firmaadmin» (eierfirmaet) | Ser alt unntatt privat HMS, også uten medlemsrad | Bare når firmainnstillingen er på |
| «firmaansvarlig-part» / «-transfer» | Dokumenter der en kollega i firmaet er bestiller, mottaker eller avsender | Uendret |
| «innsender-mottaker» | Egen part, i flyten eller uten flyt (B4) | Uendret |
| «faggruppe-direkte» | Egen faggruppe er bestiller eller utfører, også utenfor flyten | **Gir ikke lesing.** Faggruppen gir lesing når den står i flyten |
| «gruppe-tverrgaende» | Gruppe med domenet ser hele domenet | **Gir ikke lesing** for «bygg» og «kvalitet» |
| «gruppe-faggruppe» | Gruppe med domenet og faggrupper ser domenet for de faggruppene | **Gir ikke lesing** for «bygg» og «kvalitet». Faggrupper kan uansett ikke settes på en gruppe i UI (`gruppe.oppdaterFaggrupper` har ingen kaller i web) |
| «hms-apen», «hms-behandler» | HMS | Uendret |
| «flyt-medlemskap» | Person, faggruppe eller gruppe i flyten (`hentFlytIderForMedlem`) | Uendret |

**Mutasjonene bruker samme lesesjekk.** `verifiserDokumentTilgang` kalles av 23 steder i `apps/api/src/routes`, også
av mutasjonene (blant dem `oppdaterData`). Sjekken er uendret, men bygger på den strammere lesetilgangen. Den som ikke
lenger leser et dokument, slipper derfor heller ikke gjennom mutasjonene.

**De som merker det mest:**
- 5 av 6 standardgrupper har domenet «bygg» (`STANDARD_PROJECT_GROUPS` i `packages/shared/src/types/index.ts`).
- Medlemmer av **«Produksjonsregistrator»** (bare lesetillatelser) og **«Prosjektadministratorer»** ser i dag hele
  domenet. Etter endringen ser de bare flytene de står i.
- Å være medlem av gruppa «Prosjektadministratorer» er ikke det samme som rollen prosjektadmin
  (`ProjectMember.role = "admin"`). Medlemmene får ikke admin-unntaket.
- **Prosjektadmin og firmaadmin** som ikke står i flyten, mister lesing ved utrulling, fordi innstillingen er av til
  firmaet slår den på.

## 3. Endringer i koden

### 3.1 Detaljen — `avgjorDokumentTilgang`

- **Ny fakta:** `adminSerAlt: boolean`, fra eierfirmaets innstilling (§ 4).
- **Prosjektadmin og firmaadmin:** grenene fyrer bare når `adminSerAlt` er sann. Er den usann, vurderes adminen som et
  vanlig medlem.
- **Faggruppe-direkte og gruppe-domene:** grenene fyrer bare for HMS-dokumenter (`templateDomain === "hms"`).
  HMS-reglene blir dermed stående ordrett.
- **Firmaansvarlig, innsender-mottaker og flyt-medlemskap:** uendret.
- **Matrisen** `packages/shared/src/utils/tilgangsmatrise.test.ts` har en frossen referanse som «endres aldri».
  - Den frosne referansen byttes ut med den vedtatte matrisen i samme commit. Det er et bevisst brudd på regelen om at
    referansen aldri endres, med denne fila som hjemmel.
  - Nye regler legges inn som rader i matrisen (§ 7).

### 3.2 Lista — `byggTilgangsFilter`

Lista gjør det samme som detaljen:
- `erAdminGren` gjelder bare når `adminSerAlt` er sann.
- Faggruppe-grenen og gruppe-domene-grenene får `template: { domain: "hms" }` lagt til med AND.
- Firmaansvarlig-grenene, flytgrenen og bestiller/mottaker-grenene er uendret.
- **Lesere av filteret:** `oppgave.ts`, `sjekkliste.ts`, `hms.ts` og `bilde.ts`. `hms.ts` legger i tillegg på
  `byggHmsSynlighetsFilter`, som er uendret.
- Andre veier til dokumentinnhold, som PDF, søk og KPI-tellinger, må gå gjennom én av de to gatene. Om alle gjør det
  i dag, er ❓ ikke målt. Kontrollør lister dem i gate.

### 3.3 Mobil og offline

- **Telefonen laster ned** oppgaver og sjekklister pr. prosjekt fra `oppgave.hentForProsjekt` og
  `sjekkliste.hentForProsjekt`. Begge går gjennom filteret.
- **Ved hver synk** sletter katalogen prosjektets rader og skriver inn det serveren returnerte
  (`apps/mobile/src/services/oppgaveKatalog.ts` og `sjekklisteKatalog.ts`, `db.delete(…).where(projectId)`). Det som
  ikke lenger er tilgjengelig, forsvinner fra telefonen ved neste synk, uten endring i mobilkoden.
- **Fram til synk** ligger det som er lastet ned, på telefonen. Det er dagens oppførsel.
- **Funn (eksisterende, ikke i omfang):** `sjekkliste_local` mangler `userId`, i motsetning til `oppgave_local`
  (kommentar i `apps/mobile/src/db/schema.ts`). Bytter man bruker på samme telefon, kan forrige brukers
  sjekklisteliste vises offline. Strengere tilgang gjør hullet viktigere. Meldt som oppfølger.

### 3.4 Flytting mellom flyter — som i dag

Kenneth 2026-12-19: *«som i dag»*. Ingen endring i koden:
- **Flyten byttes ved videresending:** `endreStatus` med `nyStatus = "forwarded"` og `dokumentflytId`, i `oppgave.ts`
  og `sjekkliste.ts`.
- **Hvem kan bytte:** `kanByttFlyt` (`tilgangskontroll.ts`) svarer ja for:
  - SiteDoc-admin.
  - Prosjektadmin.
  - «Registrator»: gruppetillatelsen `create_tasks` eller `create_checklists` (`erRegistrator`), ikke flytrollen
    «registrator».
  - Den som har ballen og har en boks i en annen flyt.
  - Firmaadmin med medlemsrad får alle tillatelser og kan derfor bytte (målt av orkestrator 2026-12-19).
- **Mål-flytene** er flytene som bruker malen og der brukeren har en boks (`finnBrukersBoks`, `oppgave.ts` og
  `sjekkliste.ts`).
- **`Dokumentflyt.bundet`** stenger byttet for alle.
- **Tilgangen følger flyten dokumentet står i.** Etter et bytte leser medlemmene av den nye flyten. Medlemmene av den
  gamle mister lesingen, med mindre de har en annen vei i § 1.

## 4. Firmainnstillingen

| | |
|---|---|
| **Felt** | `OrganizationSetting.adminSerAlleDokumenter Boolean @default(false)`. Kenneth 2026-12-19: *«av, da kan firmaet overstyre selv ved behov»* |
| **Hvilket firma** | Prosjektets eierfirma (`Project.primaryOrganizationId`). Prosjekt uten firma får standardverdien |
| **Hvor** | Firma → Innstillinger (`apps/web/src/app/dashbord/firma/innstillinger/page.tsx`), ny seksjon «Dokumenter i flyt» rett etter «Standard prosjekttilgang» (`firma.innstillinger.prosjektTilgangDefault`). Bare firmaadmin endrer |
| **Valg** | To knapper: «Prosjektadmin og firmaadmin ser alle dokumenter» · «Bare de som står i flyten» |
| **Hjelpetekst** | «Gjelder oppgaver, sjekklister og godkjenninger i alle firmaets prosjekter. HMS følger egne regler.» |
| **På** | Prosjektadmin og firmaadmin ser alle dokumenter unntatt private HMS-saker, som i dag |
| **Av (standard)** | Prosjektadmin og firmaadmin ser det et vanlig medlem ser: flytene de står i og egne dokumenter. Firmaadmin uten medlemsrad i prosjektet ser ingen dokumenter (grenen «ikke-medlem»). Admin-arbeidet med oppsett, flyter, maler og medlemmer er uendret (`verifiserAdmin`) |
| **Godkjenning** | Har egen innstilling, `adminSerAlleGodkjenninger` (`godkjenning-modul-utredning.md` § 2.5) |

## 5. «Domener» på brukergruppe etterpå

Domenene brukes i dag bare til dokumenttilgang (`avgjorDokumentTilgang`, `byggTilgangsFilter`), til å avgjøre om
HMS-behandleren må slås opp (`trengerBehandlerSjekk`) og til visningen i `BrukergruppeFane.tsx`. `gruppe.hentMinTilgang`
returnerer `domener`, men ingen klient leser det feltet (søk i `apps/web` og `apps/mobile`).

| Domene | Etter |
|---|---|
| **HMS** | Uendret betydning |
| **Bygg** og **Kvalitet** | Gir ingen tilgang. En gruppe gir lesing bare når den står i flyten. Fjernes fra velgeren i Tilganger → Domener. Verdiene blir stående i `project_groups.domains`, uten virkning (ingen datamigrering). Standardgruppene slutter å få «bygg» når seedingen ryddes i en senere release |

**Skjermen etterpå:** under Tilganger → Domener står bare «HMS».

## 6. Måling før utrulling — kjøres av Kenneth

**Hva målingen gjør:**
- Den bare leser (`SELECT`). Kjør den først mot `sitedoc_test`, så mot `sitedoc`.
- Kjør den i en skrivebeskyttet økt: `PGOPTIONS='-c default_transaction_read_only=on' psql …`.
- Svaret viser pr. prosjekt og gren hvor mange personer og dokumenter som mister lesing.
- Raden «prosjektadmin» viser prosjektadmin som ikke står i flyten. De mister lesing fordi innstillingen er av til
  firmaet slår den på.
- Raden «firmaadmin (innstillingen av)» er en egen rad. Den viser firmaadmin i eierfirmaet, med eller uten
  medlemsrad, som ikke står i flyten.
- Firmaansvarlig og bestiller/mottaker er tatt med som veier som består.

**Hva den ikke tar med:**
- Firmaansvarlig gjennom sendinger (transfer). Bare bestiller og mottaker telles som kollega-vei.

```sql
-- Hvem mister lesing når dokumenter i flyt bare leses via flyten.
-- Bare lesing. HMS-dokumenter er utelatt (uendret).
WITH dok AS (
  SELECT 'oppgave' AS type, t.id, rt.project_id, rt.domain, t.dokumentflyt_id,
         t.bestiller_faggruppe_id, t.utforer_faggruppe_id, t.bestiller_user_id, t.recipient_user_id
  FROM tasks t JOIN report_templates rt ON rt.id = t.template_id
  WHERE t.deleted_at IS NULL AND rt.domain <> 'hms'
  UNION ALL
  SELECT 'sjekkliste', c.id, rt.project_id, rt.domain, c.dokumentflyt_id,
         c.bestiller_faggruppe_id, c.utforer_faggruppe_id, c.bestiller_user_id, c.recipient_user_id
  FROM checklists c JOIN report_templates rt ON rt.id = c.template_id
  WHERE c.deleted_at IS NULL AND rt.domain <> 'hms'
),
pm AS (   -- aktive prosjektmedlemmer
  SELECT id, user_id, project_id, role, er_firmaansvarlig FROM project_members
  WHERE periode_slutt IS NULL AND user_id IS NOT NULL
),
pm_fag AS (SELECT project_member_id, faggruppe_id FROM dokumentflyt_koblinger WHERE periode_slutt IS NULL),
pm_grp AS (SELECT project_member_id, group_id FROM project_group_members WHERE periode_slutt IS NULL),
pm_flyt AS (   -- flytene personen står i: som person, faggruppe eller gruppe
  SELECT DISTINCT pm.id AS pm_id, dm.dokumentflyt_id
  FROM pm JOIN dokumentflyt_medlemmer dm ON dm.periode_slutt IS NULL AND (
       dm.project_member_id = pm.id
    OR dm.faggruppe_id IN (SELECT faggruppe_id FROM pm_fag WHERE project_member_id = pm.id)
    OR dm.group_id     IN (SELECT group_id     FROM pm_grp WHERE project_member_id = pm.id))
),
gren AS (   -- grenene som stenges
  SELECT pm.id AS pm_id, d.id AS dok_id, 'faggruppe-direkte' AS gren
  FROM pm JOIN dok d ON d.project_id = pm.project_id
  JOIN pm_fag f ON f.project_member_id = pm.id
   AND f.faggruppe_id IN (d.bestiller_faggruppe_id, d.utforer_faggruppe_id)
  UNION
  SELECT pm.id, d.id, 'gruppe-domene'
  FROM pm JOIN dok d ON d.project_id = pm.project_id
  JOIN pm_grp g ON g.project_member_id = pm.id
  JOIN project_groups pg ON pg.id = g.group_id AND pg.domains ? d.domain
  WHERE NOT EXISTS (SELECT 1 FROM group_faggrupper gf WHERE gf.group_id = pg.id)
     OR EXISTS (SELECT 1 FROM group_faggrupper gf WHERE gf.group_id = pg.id
                AND gf.faggruppe_id IN (d.bestiller_faggruppe_id, d.utforer_faggruppe_id))
  UNION
  SELECT pm.id, d.id, 'prosjektadmin (innstillingen av)'
  FROM pm JOIN dok d ON d.project_id = pm.project_id
  WHERE pm.role = 'admin'
),
firmaansvarlig AS (   -- uendret vei, som gjør at lesingen består
  SELECT pm.id AS pm_id, d.id AS dok_id
  FROM pm JOIN dok d ON d.project_id = pm.project_id
  JOIN organization_members om  ON om.user_id = pm.user_id AND om.status = 'aktiv'
  JOIN organization_members kol ON kol.organization_id = om.organization_id AND kol.status = 'aktiv'
   AND kol.user_id IN (d.bestiller_user_id, d.recipient_user_id)
  JOIN users ku ON ku.id = kol.user_id AND ku.can_login
  WHERE pm.er_firmaansvarlig
),
mister AS (   -- treff i en stengt gren, og ingen vei som består
  SELECT g.gren, pm.project_id, pm.user_id, d.id AS dok_id, d.type, (d.dokumentflyt_id IS NOT NULL) AS i_flyt
  FROM gren g JOIN pm ON pm.id = g.pm_id JOIN dok d ON d.id = g.dok_id
  WHERE (g.gren LIKE 'prosjektadmin%' OR pm.role <> 'admin')
    AND NOT EXISTS (SELECT 1 FROM pm_flyt pf WHERE pf.pm_id = pm.id AND pf.dokumentflyt_id = d.dokumentflyt_id)
    AND NOT EXISTS (SELECT 1 FROM firmaansvarlig fa WHERE fa.pm_id = pm.id AND fa.dok_id = d.id)
    -- bestiller og mottaker uten flyt leser fortsatt (B4); i flyt dekkes de av pm_flyt
    AND NOT COALESCE(d.dokumentflyt_id IS NULL
                     AND pm.user_id IN (d.bestiller_user_id, d.recipient_user_id), false)
),
firmaadmin AS (   -- firmaadmin i prosjektets eierfirma (innstillingen av); prosjektadmin står over
  SELECT 'firmaadmin (innstillingen av)' AS gren, d.project_id, om.user_id, d.id AS dok_id, d.type,
         (d.dokumentflyt_id IS NOT NULL) AS i_flyt
  FROM dok d JOIN projects pr ON pr.id = d.project_id
  JOIN organization_members om ON om.organization_id = pr.primary_organization_id
   AND om.status <> 'deaktivert' AND 'firma_admin' = ANY(om.firma_roller)
  LEFT JOIN pm ON pm.user_id = om.user_id AND pm.project_id = d.project_id
  WHERE pm.id IS NULL   -- uten medlemsrad: «ikke-medlem», ser ingen dokumenter
     OR (pm.role <> 'admin'
         AND NOT EXISTS (SELECT 1 FROM pm_flyt pf WHERE pf.pm_id = pm.id AND pf.dokumentflyt_id = d.dokumentflyt_id)
         AND NOT EXISTS (SELECT 1 FROM firmaansvarlig fa WHERE fa.pm_id = pm.id AND fa.dok_id = d.id)
         AND NOT COALESCE(d.dokumentflyt_id IS NULL
                          AND pm.user_id IN (d.bestiller_user_id, d.recipient_user_id), false))
),
alle AS (SELECT * FROM mister UNION SELECT * FROM firmaadmin)
SELECT p.name AS prosjekt, m.gren,
       CASE WHEN m.i_flyt THEN 'i flyt' ELSE 'uten flyt (gamle data)' END AS dokument,
       count(DISTINCT m.user_id) AS personer, count(DISTINCT m.dok_id) AS dokumenter
FROM alle m JOIN projects p ON p.id = m.project_id
GROUP BY p.name, m.gren, dokument
ORDER BY p.name, m.gren, dokument;
-- Navn i stedet for tall: bytt siste SELECT med
--   SELECT p.name, m.gren, u.name, m.type, m.dok_id FROM alle m
--   JOIN projects p ON p.id = m.project_id JOIN users u ON u.id = m.user_id ORDER BY 1, 2, 3;
```

**Slik leses svaret:** én rad pr. prosjekt, gren og dokument-art.
- «i flyt» betyr at dokumentet ligger i en flyt.
- «uten flyt (gamle data)» er dokumenter fra før flyt ble påkrevd (§ 1).
- En person kan stå i flere grener for samme dokument.

## 7. Tester som feiler ved lekkasje

Nye rader i `tilgangsmatrise.test.ts` (detaljen) og en paritetstest som kjører samme rader mot `byggTilgangsFilter`
(lista):

| Tilfelle | Forventet |
|---|---|
| Dokument byttet fra flyt A til flyt B | Medlem bare i A: nei. Medlem bare i B: ja. Bestiller som ikke er med i B: nei (B4) |
| Gruppe står i flyten | Gruppens medlem: ja |
| Faggruppe står i flyten | Faggruppens medlem: ja |
| Gruppe med domenet «bygg» eller «kvalitet», ikke i flyten | Nei, i lista og i detaljen |
| Bestiller- eller utførerfaggruppe, ikke i flyten | Nei |
| Firmaansvarlig, kollega er bestiller, ikke i flyten | Ja, uendret |
| Prosjektadmin og firmaadmin, innstillingen på | Ja |
| Prosjektadmin og firmaadmin, innstillingen av, ikke i flyten | Nei |
| Firma uten lagret innstilling | Som av |
| Mutasjon fra faggruppe-medlem utenfor flyten | `FORBIDDEN` |
| Redigering: dagens tester for `utledDokumentRettighet` | Uendret, som regresjon |
| HMS: alle dagens rader | Uendret, som regresjon |

## 8. Leveranser

| # | Leveranse | Innhold | Størrelse |
|---|---|---|---|
| **0** | **Måling** | Kenneth kjører SQL-en i § 6 på test og prod. Listen legges fram før koden merges | S |
| **1** | **Tilgang bare via flyt** | § 3.1–3.3, firmainnstillingen med migrering (ny kolonne, standard av) og UI (§ 4), velgeren for domener (§ 5), testene (§ 7). Én leveranse: gaten og innstillingen kommer samtidig, så et firma kan slå på innstillingen samme dag | M–L |
| 2 | Opprydding | Standardgruppene seedes uten «bygg». `sjekkliste_local.userId` (§ 3.3) bestilles for seg | S |

**Godkjenning venter ikke på denne fila.** Godkjenningssaker har en egen sperre
([godkjenning-modul-utredning.md](godkjenning-modul-utredning.md) § 3.3). Bygges denne fila senere, må de to sperrene
samordnes.

## 9. Spørsmål og svar

Alle er besvart av Kenneth 2026-12-19:
- **K1 — domenet «Kvalitet»:** som «Bygg», gir ingen tilgang (§ 5). Kenneth: *«det samme gjelder domenet kvalitet»*.
- **K2 — standardverdien for innstillingen:** av (§ 4). Kenneth: *«av, da kan firmaet overstyre selv ved behov»*.
- **K3 — firmaansvarlig:** uendret (§ 2). Kenneth: *«ok la stå»*.
- **K4 — kladder:** spørsmålet bygde på en feil premiss om at en kladd ikke har flyt. En kladd står i flyten fra den
  opprettes (§ 1) og følger regelen som andre dokumenter. Ingen egen regel.
- **Flytting mellom flyter:** som i dag (§ 3.4). Kenneth: *«som i dag»*.

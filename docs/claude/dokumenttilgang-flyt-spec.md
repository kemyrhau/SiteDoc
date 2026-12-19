# Dokumenttilgang bare via flyt (spec)

> 🟡 **Spec, vedtatt 2026-12-19, ikke bygget.** Fabel. Målt mot develop @ `59cb2538` (lest, ikke kjørt).
> Gjelder oppgaver, sjekklister og godkjenningssaker. HMS er uendret. Åpne spørsmål står i § 9.
> **Eneste kilde** for hvem som leser et dokument i en flyt. [godkjenning-modul-utredning.md](godkjenning-modul-utredning.md)
> § 3 bygger på denne regelen og legger bare til det som gjelder godkjenningssaker.

> **Kenneth 2026-12-19, ordrett** (etter skjermbilde av Brukergrupper → Tilganger → Domener):
> *«Slik domene vises for meg nå. Så var ikke dette funksjonen jeg trodde den skulle bli. Domene HMS har trolig rett
> funksjon. Domene bygg skulle aldri gi tilgang til dokumenter i flyter på tvers av oppsett. Kun synlige navn/grupper i
> en flyt bør ha tilgang. Eneste unntak prosjektadmin og firmaadmin-> disse to siste bør være en firmainstilling der
> firma selv velger om disse skal se alt uten å være medlem»*
>
> Samme dag: *«ingen flyter skal lekke tilgang, enest måten er dersom admin flytter et dokument til ny flyt. Hms er ikke
> medtatt i min konklusjon, den fungerer slik den er nå.»* · *«hvis en gruppe er gitt tilgang i en dokumentflyt skal
> denne selvsagt også ha tilgang.»*

**Kort fortalt:**
- **Et dokument i en flyt leses bare av dem som står i flyten:** som person, gjennom en faggruppe eller gjennom en
  gruppe.
- **Unntaket er prosjektadmin og firmaadmin.** Firmaet velger selv i en innstilling om de ser alt uten å stå i flyten.
- **Disse gir ikke lenger lesing:** domenet «Bygg» på en brukergruppe, faggruppe-tilgang utenfor flyten og
  firmaansvarlig.
- **Den som mister lesing, mister også skriving.** Den samme gaten avgjør begge deler.
- **HMS er uendret.**
- **Bare admin flytter et dokument til en annen flyt.** Da følger tilgangen den nye flyten.
- **Før utrulling** måler Kenneth hvem som mister hva (SQL i § 6).

---

## 1. Regelen

| Dokument | Hvem leser (og skriver, etter posisjonen i flyten) |
|---|---|
| **I en flyt** (domene «bygg», «godkjenning», og «kvalitet» etter spørsmål K1) | Medlemmer av flyten, aktive (`periodeSlutt = null`): person, faggruppe eller gruppe som står i flyten. Prosjektadmin og firmaadmin i eierfirmaet hvis firmainnstillingen er på (§ 4). SiteDoc-admin |
| **Uten flyt** (ikke sendt ennå) | Bestiller og mottaker. Prosjektadmin og firmaadmin etter innstillingen. Spørsmål K4 avgjør om andre også ser det |
| **HMS** (`domain = "hms"`) | Uendret: dagens regler (H3, `hms-domenemodell.md` § HMS-flyt) |

**Bestiller og mottaker av et dokument i en flyt** leser det bare så lenge de står i flyten. Det er regelen fra
2026-11-05 (B4), og den er uendret.

**Posisjonen i flyten avgjør fortsatt handlingene** (`harBallenPosisjon`, `retningsrettigheter`). Denne regelen avgjør bare om
dokumentet er synlig og om dokumentets mutasjoner slipper gjennom.

## 2. I dag — grenene og hva som endres

Grenene står i fast rekkefølge i `avgjorDokumentTilgang` (`packages/shared/src/utils/avgjorDokumentTilgang.ts`).
`byggTilgangsFilter` (`apps/api/src/trpc/tilgangskontroll.ts`) speiler dem for lista.

| Gren (`grunn`) | I dag | Etter, for dokument som ikke er HMS |
|---|---|---|
| «admin» (sitedoc_admin) | Ser alt | Uendret |
| «prosjektadmin» | Ser alt unntatt privat HMS | Bare når firmainnstillingen er på |
| «firmaadmin» (eierfirmaet) | Ser alt unntatt privat HMS | Bare når firmainnstillingen er på |
| «firmaansvarlig-part» / «-transfer» | Dokumenter der en kollega i firmaet er bestiller, mottaker eller avsender | **Gir ikke lesing** (spørsmål K3) |
| «innsender-mottaker» | Egen part, i flyten eller uten flyt | Uendret |
| «faggruppe-direkte» | Egen faggruppe er bestiller eller utfører, også utenfor flyten | **Gir ikke lesing** |
| «gruppe-tverrgaende» | Gruppe med domenet ser hele domenet | **Gir ikke lesing** |
| «gruppe-faggruppe» | Gruppe med domenet og faggrupper ser domenet for de faggruppene | **Gir ikke lesing**. Faggrupper kan uansett ikke settes på en gruppe i UI (`gruppe.oppdaterFaggrupper` har ingen kaller i web) |
| «hms-apen», «hms-behandler» | HMS | Uendret |
| «flyt-medlemskap» | Person, faggruppe eller gruppe i flyten (`hentFlytIderForMedlem`) | Uendret. Eneste vei for andre enn admin og part |

**Skriving følger med.** `verifiserDokumentTilgang` kalles av 23 steder i `apps/api/src/routes`, også av
mutasjonene. Det flagget som en gang skilte lesing fra skriving (`tillatFlytMedlemskap`), finnes ikke lenger. Den
som mister lesing, mister derfor også muligheten til å endre dokumentet.

**De som merker det mest (i standardgruppene, `STANDARD_PROJECT_GROUPS` i `packages/shared/src/types/index.ts`):**
- 5 av 6 standardgrupper har domenet «bygg».
- Medlemmer av **«Produksjonsregistrator»** (bare lesetillatelser) og **«Prosjektadministratorer»** ser i dag hele
  domenet. Etter endringen ser de bare flytene de står i.
- Å være medlem av gruppa «Prosjektadministratorer» er ikke det samme som rollen prosjektadmin
  (`ProjectMember.role = "admin"`). Medlemmene får ikke admin-unntaket.

## 3. Endringer i koden

### 3.1 Detaljen — `avgjorDokumentTilgang`

- **Ny fakta:** `adminSerAlt: boolean`, fra eierfirmaets innstilling (§ 4).
- **Prosjektadmin og firmaadmin:** grenene fyrer bare når `adminSerAlt` er sann. Er den usann, vurderes adminen som et
  vanlig medlem.
- **Firmaansvarlig, faggruppe-direkte og gruppe-domene:** grenene fyrer bare for HMS-dokumenter (`templateDomain ===
  "hms"`). HMS-reglene blir dermed stående ordrett.
- **Matrisen** `packages/shared/src/utils/tilgangsmatrise.test.ts` har en frossen referanse som «endres aldri».
  - Den frosne referansen byttes ut med den vedtatte matrisen i samme commit. Det er et bevisst brudd på regelen om at
    referansen aldri endres, med denne fila som hjemmel.
  - Nye regler legges inn som rader i matrisen (§ 7).

### 3.2 Lista — `byggTilgangsFilter`

Lista gjør det samme som detaljen:
- `erAdminGren` gjelder bare når `adminSerAlt` er sann.
- Firmaansvarlig-grenene, faggruppe-grenen og gruppe-domene-grenene får `template: { domain: "hms" }` lagt til med
  AND.
- Flytgrenen og bestiller/mottaker-grenene er uendret.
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

### 3.4 Flytting mellom flyter

- **Bare prosjektadmin og firmaadmin** kan flytte et dokument til en annen flyt. Tilgangen følger den nye flyten og
  forsvinner fra den gamle.
- **I dag** byttes flyt ved videresending med rettigheten `kanByttFlyt` (`oppgave.ts`, `nyStatus = "forwarded"` med
  `dokumentflytId`). En `bundet` flyt stenger byttet for alle.
- **Etter:** videresending kan ikke bytte flyt. Flyttingen er en egen admin-handling, og `bundet` stenger den som før.
- **Når innstillingen er av,** kan adminen bare flytte dokumenter hen selv ser.

## 4. Firmainnstillingen

| | |
|---|---|
| **Felt** | `OrganizationSetting.adminSerAlleDokumenter Boolean`. Standardverdien er spørsmål K2 |
| **Hvilket firma** | Prosjektets eierfirma (`Project.primaryOrganizationId`). Prosjekt uten firma får standardverdien |
| **Hvor** | Firma → Innstillinger (`apps/web/src/app/dashbord/firma/innstillinger/page.tsx`), ny seksjon «Dokumenter i flyt» rett etter «Standard prosjekttilgang» (`firma.innstillinger.prosjektTilgangDefault`). Bare firmaadmin endrer |
| **Valg** | To knapper: «Prosjektadmin og firmaadmin ser alle dokumenter» · «Bare de som står i flyten» |
| **Hjelpetekst** | «Gjelder oppgaver, sjekklister og godkjenninger i alle firmaets prosjekter. HMS følger egne regler.» |
| **På** | Prosjektadmin og firmaadmin ser alle dokumenter unntatt private HMS-saker, som i dag |
| **Av** | Prosjektadmin og firmaadmin ser det et vanlig medlem ser: flytene de står i og egne dokumenter. Firmaadmin uten medlemsrad i prosjektet ser ingen dokumenter. Admin-arbeidet med oppsett, flyter, maler og medlemmer er uendret (`verifiserAdmin`) |
| **Godkjenning** | Følger samme innstilling (`godkjenning-modul-utredning.md` § 3.1) |

## 5. «Domener» på brukergruppe etterpå

Domenene brukes i dag bare til dokumenttilgang (`avgjorDokumentTilgang`, `byggTilgangsFilter`), til å avgjøre om
HMS-behandleren må slås opp (`trengerBehandlerSjekk`) og til visningen i `BrukergruppeFane.tsx`. `gruppe.hentMinTilgang`
returnerer `domener`, men ingen klient leser det feltet (søk i `apps/web` og `apps/mobile`).

| Domene | Etter |
|---|---|
| **HMS** | Uendret betydning |
| **Bygg** | Gir ingen tilgang. Fjernes fra velgeren i Tilganger → Domener. Verdien blir stående i `project_groups.domains`, uten virkning (ingen datamigrering). Standardgruppene slutter å få «bygg» når seedingen ryddes i en senere release |
| **Kvalitet** | Spørsmål K1 |

**Skjermen etterpå:** under Tilganger står bare «HMS» (og «Kvalitet» hvis K1 = som HMS). Står bare HMS igjen, blir
raden en avkrysning «HMS-tilgang».

## 6. Måling før utrulling — kjøres av Kenneth

**Hva målingen gjør:**
- Den bare leser (`SELECT`). Kjør den først mot `sitedoc_test`, så mot `sitedoc`.
- Svaret viser pr. prosjekt og gren hvor mange personer og dokumenter som mister lesing.
- Raden «admin» gjelder bare hvis innstillingen settes av.

**Hva den ikke tar med:**
- Firmaadmin uten medlemsrad.
- Firmaansvarlig gjennom sendinger (transfer). Bare bestiller og mottaker telles.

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
  SELECT pm.id, d.id, 'firmaansvarlig'
  FROM pm JOIN dok d ON d.project_id = pm.project_id
  JOIN organization_members om  ON om.user_id = pm.user_id AND om.status = 'aktiv'
  JOIN organization_members kol ON kol.organization_id = om.organization_id AND kol.status = 'aktiv'
   AND kol.user_id IN (d.bestiller_user_id, d.recipient_user_id)
  WHERE pm.er_firmaansvarlig
  UNION
  SELECT pm.id, d.id, 'admin (bare hvis innstillingen er av)'
  FROM pm JOIN dok d ON d.project_id = pm.project_id
  WHERE pm.role = 'admin'
),
mister AS (   -- treff i en stengt gren, og ingen vei som består
  SELECT g.gren, pm.project_id, pm.user_id, d.id AS dok_id, d.type, (d.dokumentflyt_id IS NOT NULL) AS i_flyt
  FROM gren g JOIN pm ON pm.id = g.pm_id JOIN dok d ON d.id = g.dok_id
  WHERE (g.gren LIKE 'admin%' OR pm.role <> 'admin')
    AND NOT EXISTS (SELECT 1 FROM pm_flyt pf WHERE pf.pm_id = pm.id AND pf.dokumentflyt_id = d.dokumentflyt_id)
    AND NOT (pm.user_id IN (d.bestiller_user_id, d.recipient_user_id))
)
SELECT p.name AS prosjekt, m.gren,
       CASE WHEN m.i_flyt THEN 'i flyt' ELSE 'uten flyt (K4)' END AS dokument,
       count(DISTINCT m.user_id) AS personer, count(DISTINCT m.dok_id) AS dokumenter
FROM mister m JOIN projects p ON p.id = m.project_id
GROUP BY p.name, m.gren, dokument
ORDER BY p.name, m.gren, dokument;
-- Navn i stedet for tall: bytt siste SELECT med
--   SELECT p.name, m.gren, u.name, m.type, m.dok_id FROM mister m
--   JOIN projects p ON p.id = m.project_id JOIN users u ON u.id = m.user_id ORDER BY 1, 2, 3;
```

**Slik leses svaret:** én rad pr. prosjekt, gren og dokument-art.
- «i flyt» betyr at dokumentet er sendt og ligger i en flyt.
- «uten flyt» betyr kladd. Den gjelder bare hvis K4 = bare part.
- En person kan stå i flere grener for samme dokument.

## 7. Tester som feiler ved lekkasje

Nye rader i `tilgangsmatrise.test.ts` (detaljen) og en paritetstest som kjører samme rader mot `byggTilgangsFilter`
(lista):

| Tilfelle | Forventet |
|---|---|
| Dokument flyttet fra flyt A til flyt B | Medlem bare i A: nei. Medlem bare i B: ja. Bestiller som ikke er med i B: nei |
| Gruppe står i flyten | Gruppens medlem: ja |
| Faggruppe står i flyten | Faggruppens medlem: ja |
| Gruppe med domenet «bygg», ikke i flyten | Nei, i lista og i detaljen |
| Bestiller- eller utførerfaggruppe, ikke i flyten | Nei |
| Firmaansvarlig, kollega er bestiller, ikke i flyten | Nei (hvis K3 = ja) |
| Prosjektadmin og firmaadmin, innstillingen på | Ja |
| Prosjektadmin og firmaadmin, innstillingen av, ikke i flyten | Nei |
| Mutasjon fra faggruppe-medlem utenfor flyten | `FORBIDDEN` |
| HMS: alle dagens rader | Uendret, som regresjon |

## 8. Leveranser

| # | Leveranse | Innhold | Størrelse |
|---|---|---|---|
| **0** | **Måling** | Kenneth kjører SQL-en i § 6 på test og prod. Listen legges fram før koden merges | S |
| **1** | **Tilgang bare via flyt** | § 3.1–3.4, firmainnstillingen med migrering (ny kolonne med standardverdi) og UI (§ 4), velgeren for domener (§ 5), testene (§ 7). Én leveranse: gaten og innstillingen må komme samtidig, ellers mister admin tilgang i mellomtiden | M–L |
| 2 | Opprydding | Standardgruppene seedes uten «bygg». `sjekkliste_local.userId` (§ 3.3) bestilles for seg | S |

**Rekkefølgen mot Godkjenning:**
- Leveranse 1 her kommer før leveranse 1 i [godkjenning-modul-utredning.md](godkjenning-modul-utredning.md).
- Da trenger godkjenningssaken ingen egen sperre: regelen gjelder alle dokumenter i flyt.

## 9. Spørsmål til Kenneth

**K1 — Domenet «Kvalitet»: som Bygg eller som HMS?**
- *Skjermen i dag:* en gruppe med «Kvalitet» ser alle kvalitetsdokumenter i prosjektet, også i flyter den ikke står i.
- *Ved som Bygg (anbefalt):* kvalitetsdokumenter leses bare via flyten. «Kvalitet» forsvinner fra velgeren.
- *Ved som HMS:* «Kvalitet» gir fortsatt lesing på tvers av flyter og blir stående i velgeren.
- *Anbefaling:* som Bygg. HMS har en egen personverngrunn. Kvalitetsdokumenter er vanlige sjekklister og oppgaver.

**K2 — Standardverdien for firmainnstillingen: på eller av?**
- *Skjermen i dag:* prosjektadmin og firmaadmin ser alt.
- *Ved på (anbefalt):* ingen admin mister noe ved utrulling. Firmaet slår av selv.
- *Ved av:* admin utenfor flyten mister lesing i alle firmaer ved utrulling, til firmaet slår på. Admin kan da bare
  flytte dokumenter hen ser.
- *Anbefaling:* på. Endringen for alle andre er stor nok uten at adminene mister oversikten samme dag.

**K3 — Mister firmaansvarlig lesing av dokumenter i flyter hen ikke står i?**
- *Skjermen i dag:* firmaansvarlig ser dokumenter der en kollega i firmaet er bestiller, mottaker eller avsender.
- *Ved ja (anbefalt):* firmaansvarlig ser bare flytene hen står i.
- *Ved nei:* grenen blir stående, og dokumenter leses utenfor flyten.
- *Anbefaling:* ja. Kenneths ord *«Kun synlige navn/grupper i en flyt bør ha tilgang»* peker dit.

**K4 — Dokumenter uten flyt (kladder): bare bestiller og mottaker, eller som i dag?**
- *Skjermen i dag:* en kladd som ikke er sendt, ses av bestiller og mottaker, egen faggruppe, gruppa med domenet
  «bygg» og firmaansvarlig.
- *Ved bare part (anbefalt):* andres kladder er usynlige til de sendes. «Bygg» har da ingen virkning og kan fjernes
  fra velgeren.
- *Ved som i dag:* kladder ses bredt til de sendes. «Bygg» må bli stående i velgeren, og forklares som «gjelder bare
  kladder».
- *Anbefaling:* bare part. En kladd er ikke sendt til noen ennå.

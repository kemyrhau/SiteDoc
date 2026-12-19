# DOKUMENTFLYT — SiteDoc

## 1. Kjernekonsepter

### Bestiller
Den som opprettet dokumentet. Endres aldri.

### Eier
Den som har overordnet ansvar for at dokumentet blir ferdig. Kan byttes av en med rett rettighet (se Rettigheter).

**Teknisk:** Eier er en User-FK (`Checklist.eierUserId` / `Task.eierUserId`). Eier-feltet peker direkte til en User, ikke til en Faggruppe. Logikken sikrer at User tilhører riktig faggruppe ved mottak — eieren er ikke direkte koblet til faggruppe-tabellen.

Eier settes automatisk ved mottak:
- Ballen sendes til en person → den personen blir eier
- Ballen sendes til en gruppe → gruppens leder (`ProjectMember.erFirmaansvarlig = true`, vises som blå prikk i UI) blir eier

### Nåværende mottaker
Den som har ballen akkurat nå. Endres for hvert steg i flyten.

### Faggruppe
Prosjektdeltaker innen et fag (Elektro, Tømrer, Rør osv.). Definerer hvilke parter som kan motta et dokument innen denne flyten.

**Ingen er automatisk medlem av en faggruppe** (Kenneth 2026-11-25, FIRMAADMIN-TILGANG C): «Ingen skal være automatisk medlem av en faggruppe. prosjektadmin og firmaadmin skal kunne legge til medlemmer/grupper inn i dokumentflyten.» Den som oppretter et prosjekt, kobles ikke lenger til Byggherre (`apps/api/src/services/prosjektSeed.ts`); Byggherre-faggruppa starter tom. Koblinger fra før står (ingen sletting, ingen migrering). Oppretteren er prosjektadmin og trenger ingen faggruppe for å opprette eller lese (`verifiserFaggruppeTilhorighet` har admin-unntak, `medlem.hentMineFaggrupper` gir admin alle faggrupper). Legges Byggherre senere inn i en flyt, må oppretteren legges inn i flyten eller faggruppa eksplisitt for å få flytmedlemskap. `autoLeggFirmaAdmins` (prosjektmedlemskap) er uendret. Test: `prosjektSeed.test.ts` («FIRMAADMIN-TILGANG C»).

### Prosjekteier
HE-Leder eller BH. Avhenger av hvem som eier prosjektet.

### Status
Uavhengig av hvem som eier eller har ballen akkurat nå. Settes manuelt av nåværende mottaker.

### Flytboks
Representerer et ledd i flyten visuelt. Er dynamisk — viser dokumentets bevegelse gjennom flyten. Leder i gruppen markeres med blå prikk og mottar ballen automatisk når dokumentet sendes til gruppen.

**Posisjon bærer rutingen, ikke boksnavnet** (Kenneth-vedtak 2026-07-31, [flytmodell-veileder-cowork.md § 2.6](delplaner/flytmodell-veileder-cowork.md)). Flyten er en ordnet liste av ledd (posisjon 1..N); rutingen teller ledd, aldri rollenavn. Hver boks viser **posisjonsnummer + hvem (person/faggruppe)**, og skal på sikt også bære et **fritt valgt ansvarsmerke** («Bestiller arbeid», «Kontrollerer avvik», «Godkjenner økonomi», «Utfører», «Orienteres»). Rollenavn er ikke lenger brukervendt identitet — det beholdes internt kun som rettighetsmal bak merket.

- **Bygget** (posisjonsmodell prod 2026-08-03, se [historikk-2026-08.md](historikk-2026-08.md) Fase 3): posisjon/retning/terminal som lagrede fakta, avledet status, flytlinje i header med nummer + hvem.
- 🟡 **VEDTATT, UBYGGET:** frie ansvarsmerker per ledd (`ansvarsmerke`-kolonnen er vedtatt men ikke implementert) + flytoppsett-UI for å velge merket.

---

## 2. Dokumenttyper

### Sjekkliste

| Regel | Verdi |
|-------|-------|
| Oppretter | Alle med redigeringsrettigheter |
| Redigerbar | Den som har ballen + **administrator** |
| Sletting | Kun i kladd av bruker, alltid av **administrator** |
| Låses | Etter godkjenning — kan gjenåpnes |
| Flyt | Toveis |
| På tvers av faggrupper | Kun **administrator**/prosjekteier |
| Fremtidig | Per-ledd konfigurasjon, per-medlem rettighet |

### Oppgave

| Regel | Verdi |
|-------|-------|
| Oppretter | Alle med redigeringsrettigheter |
| Redigerbar | Aldri — append-only fra opprettelse |
| Legg til info | Den som har ballen + **administrator** |
| Sletting | Kun i kladd av bruker |
| Godkjenning/lukk | **Administrator** i alle flyter kan sette `closed`. Ikke-admin kan kun gå til `responded` (se § 6 Statusoverganger) |
| Flyt | Toveis |
| På tvers av faggrupper | Kun **administrator**/prosjekteier |
| Fremtidig | Per-ledd konfigurasjon, per-medlem rettighet |

Oppgave skilles fra sjekkliste ved opprettelse — de to konverteres ikke til hverandre.

### Feltvis kollisjons-deteksjon ved lagring (Kenneth-vedtak 2026-09-08)

Serveren håndhever IKKE eierskap på innholdsskriving (bevisst innrømmelse — eierskap forblir
en UI-regel via `utledDokumentRettighet`). I stedet oppdager den kollisjoner og bevarer alt:

- **Klienten sender dirty-scopet payload** (kun endrede felt) + `base` = hva den trodde feltet
  inneholdt. Kode: `apps/api/src/services/kollisjonsmerge.ts`, kalt fra `sjekkliste.oppdaterData`
  og `oppgave.oppdaterData`.
- **Ingen kollisjon** (server = base) → skriv som før. **Kollisjon** (server ≠ base, klienten
  endret til noe annet) → serverens `verdi` beholdes (den som kom først står), klientens tapende
  verdi legges som `tilfoyelser`-oppføring på feltet (verdi + hvem + når). **Ingenting slettes.**
- **Oppgave** er append-only utenfor draft: et forsøk på å endre et utfylt felt blir en tilføyelse
  (erstatter den tidligere `FORBIDDEN`-kasten for nye klienter; eldre klienter uten `base` beholder
  kasten — ingen regresjon).
- **Varsel:** live-banner fra mutasjons-returen + varig feltnær `tilfoyelser`-visning (navn + tid).
- En kollisjons-tilføyelse bumper IKKE `innholdsVersjon` (den autoritative verdien er uendret →
  avgitte signaturer merkes ikke «signert før endring»).

### HMS

🔴 **HMS-flyten følger ikke reglene i denne fila.** Kenneth 2026-11-23: *«HMS-Flyt er en egen frittstående faggruppe med helt egne regler.»* Hvem som melder, hvem som behandler, hvem som får svaret og hvem som ser en HMS-sak, står ett sted: [hms-domenemodell.md § HMS-flyt](hms-domenemodell.md).

Tabellen som sto her (enveis flyt med «Godkjent» og automatisk retur, «kun HMS-gruppen» behandler, registrator leser) er fjernet 2026-11-23. Den beskrev en flyt med godkjenning som HMS-flyten ikke har, og den sa «ikke implementert» om returen til innsender etter en måling fra 2026-07-21, før de egne HMS-handlingene ble bygget (`apps/api/src/routes/oppgave.ts:1913-2341`).

### Godkjenning

| Regel | Verdi |
|-------|-------|
| Oppretter | Kun første flytboks (lengst til venstre) |
| Flyt | Enveis — låst til sin egen dokumentflyt |
| Maler i flyten | Bare den ene godkjenningsmalen — ingen andre godkjenningsmaler, oppgaver eller sjekklister (Kenneth 2026-12-19). 🟡 Bygget, ikke merget: server-vakt `apps/api/src/services/godkjenningFlytVakt.ts`, delt regel `packages/shared/src/utils/godkjenningFlytRegel.ts` (også i «+ Legg til mal» og malbyggerens flytvelger: ugyldige valg deaktivert med grunnen synlig, samme tekst som serverens feil), migreringen fjerner godkjenningsmalen fra blandede flyter ([godkjenning-modul-utredning.md](godkjenning-modul-utredning.md) § 3, § 6.1) |
| Avvis/send tilbake | Konfigurerbart per mal |
| Synlighet | Medlemmer av flyten (person, faggruppe eller gruppe). Prosjektadmin og firmaadmin i eierfirmaet etter firmaets innstilling `adminSerAlleGodkjenninger`, standard av ([godkjenning-modul-utredning.md](godkjenning-modul-utredning.md) § 2.5). Faggruppe- og gruppetilgang *uten* flytmedlemskap gir ikke lesing; firmaansvarlig leser som i dag. Gjelder bare godkjenningssaker; oppgaver og sjekklister er uendret. Flytting til en annen flyt er som i dag, og tilgangen følger flyten saken står i. 🟡 Lesingen er bygget (leveranse 1, `feat/godkjenning-dokumenttype`, ikke merget): `avgjorDokumentTilgang` (`packages/shared/src/utils/avgjorDokumentTilgang.ts`, detalj) og `byggTilgangsFilter`/`godkjenningsSperre` (`apps/api/src/trpc/tilgangskontroll.ts`, liste, `hentForTegning`, eksport, papirkurv); fasit `tilgangsmatrise.test.ts` + `godkjenning-tilgang.integration.test.ts`. Arbeideren fører timer på underprosjektet uten å se saken — ikke bygget (leveranse 2): [godkjenning-modul-utredning.md](godkjenning-modul-utredning.md) § 3 |
| Redigerbar | Per-ledd konfigurasjon (se seksjon 5) |
| Sletting | Kun i kladd av oppretter |
| På tvers av faggrupper | Aldri |
| Fremtidig | Full per-ledd låsbarhet, konfigurerbare godkjenningsregler per mal |

Godkjenning kan aldri:
- Flyttes til en annen faggruppe
- Flyttes til en sjekklisteflyt eller oppgaveflyt
- Slås sammen med en annen godkjenningsflyt

Dokumenter kan refereres som vedlegg på tvers (f.eks. en ferdig Teknisk avklaring kan legges ved et Krav), men selve flyten forblir alltid separat.

---

## 3. Rettigheter

### Synlighetsaksen

⏸ **Parkert 2026-12-19 — dokumenter i flyt leses bare via flyten.** Vedtatt, men bygges ikke nå (Kenneth 2026-12-19: *«Vi endrer ikke dokumentflyten nå»*). Tas i gjennomgangen i `BACKLOG.md` § «Dokumentflyt — flytting mellom flyter …». Regelen, målingen og testene står i [dokumenttilgang-flyt-spec.md](dokumenttilgang-flyt-spec.md). Kenneth: *«Kun synlige navn/grupper i en flyt bør ha tilgang. Eneste unntak prosjektadmin og firmaadmin-> disse to siste bør være en firmainstilling»*. HMS er uendret.

**Koden i dag** (`avgjorDokumentTilgang`, `byggTilgangsFilter`):
- **Flytmedlemskap gir lesing** uansett binding. `DokumentflytMedlem` binder på `project_member_id` (person), `faggruppe_id` eller `group_id`, og `hentFlytIderForMedlem` (`tilgangskontroll.ts`) slår opp alle tre, bare aktive medlemskap (`periodeSlutt = null`). Grenen fyrer ikke for private HMS-saker (F1-A).
- **Lesing gis i tillegg uten flytmedlemskap** gjennom prosjektadmin, firmaadmin i eierfirmaet, firmaansvarlig, faggruppe-direkte og gruppe-domene. Vedtaket stenger faggruppe-direkte og gruppe-domene for dokumenter som ikke er HMS. Prosjektadmin og firmaadmin følger firmainnstillingen (standard av). Firmaansvarlig er uendret.
- **Mutasjonene bruker samme lesesjekk:** `verifiserDokumentTilgang` brukes av lese- og skriveveiene (23 kall i `apps/api/src/routes`). Hvem som redigerer, avgjør `utledDokumentRettighet` (`packages/shared/src/utils/flytRolle.ts`), og den er uendret av vedtaket.
- **`dokumentflytId` bindes ved opprett.** `oppgave.opprett` og `sjekkliste.opprett` krever flyt («Dokumentflyt er påkrevd …», unntak HMS i gamle prosjekter uten HMS-flyt). En kladd står derfor i flyten.
- **Opprett:** de fire opprett-flatene (sjekklister/oppgaver/tegninger/`OpprettOppgaveModal`) utleder bestiller/utfører-faggruppe fra `tRPC medlem.hentMineFlyter`; person-/gruppe-direkte medlem uten egen faggruppe bruker flytens eier-faggruppe (`Dokumentflyt.faggruppeId`) som fallback. Server-siden: `verifiserFaggruppeTilhorighet` godtar flyt-medlemskap som alternativ til `FaggruppeKobling` når faggruppen er eier-faggruppe i en flyt brukeren er medlem av. Feilmeldingene skiller de to årsakene: `dokumentflyt.feil.ingenFlytMedMal` (ingen av dine flyter har malen) vs. `dokumentflyt.feil.flytManglerFaggruppe` (flyten mangler eier-faggruppe). **`dokumentflytId` bindes ved opprett** (se punktet over).

### Beslutningslaget (spor 2, 2026-07-20)

Dokument-tilgang avgjøres nå av en **ren funksjon**, adskilt fra datahentingen:

- **`avgjorDokumentTilgang(fakta) → { tillat, grunn }`** (`packages/shared/src/utils/avgjorDokumentTilgang.ts`) — all beslutningslogikk, ingen avhengigheter, ingen Prisma.
- **`verifiserDokumentTilgang`** (`apps/api/src/trpc/tilgangskontroll.ts`) beholder alle Prisma-oppslag, bygger `TilgangsFakta` og kaller den rene funksjonen.

**Grenene i fast rekkefølge:** admin → ikke-medlem → prosjektadmin → firmaadmin i eierfirmaet (FIRMAADMIN-TILGANG B, 2026-11-25; også uten medlemsrad) → HMS-behandler → firmaansvarlig → bestiller/mottaker → faggruppe-direkte → gruppe-domain → HMS-åpen → flyt-medlemskap → avvis.

**Håndhevet av `packages/shared/src/utils/tilgangsmatrise.test.ts`** — tabelldrevet matrise (bindingstype × status × dokument-attributter → forventet utfall), kjørt mot både en **frossen referanse** (dagens oppførsel, endres aldri) og produksjonsfunksjonen. Divergens = test-feil. **Nye tilgangsregler legges til som RADER i matrisen, ikke som nye testfiler.**

**Prinsipp ved ytelsespress (fabel 2026-07-20):** blir oppslagene dyre, er riktig fiks **caching bak samme kilde** — ikke å gjeninnføre kortslutninger som duplisererer beslutningslogikk inn i datalaget. Duplikatet gir feil avvisning den dagen lagene glir fra hverandre.

### Rettighetsbasert UI

| | Leser | Redigerer | Admin/Registrator |
|---|---|---|---|
| Ny sjekkliste | – | Redigeringsmodus | Redigeringsmodus |
| Eksisterende sjekkliste | Forhåndsvisning | Redigeringsmodus | Redigeringsmodus |
| Ny oppgave | – | Redigeringsmodus | Redigeringsmodus |
| Eksisterende oppgave | Forhåndsvisning | Forhåndsvisning + legg til nederst | Redigeringsmodus |
| Godkjenning | Forhåndsvisning (hvis i flyten) | Per-ledd | Per-ledd + overstyr |

### Hvem kan sende på tvers av faggrupper

| Rolle | Sjekkliste/Oppgave | Godkjenning |
|---|---|---|
| Prosjekteier (HE/BH) | ✓ | ✗ |
| Registrator / Admin | ✓ | ✗ |
| Fag (Elektro, Tømrer osv.) | ✗ | ✗ |

HMS står ikke i tabellene over. HMS-saker sendes ikke mellom faggrupper: [hms-domenemodell.md § HMS-flyt](hms-domenemodell.md).

### Hvem kan bytte eier

| Rolle | Kan bytte eier |
|---|---|
| Prosjekteier (HE/BH) | ✓ |
| Registrator / Admin | ✓ |
| Fag | ✗ |

### Handlingsknapper basert på posisjon i flyten

**Første/midtre flytboks:**
```
[Send ▾]
  → Faggruppe A (neste i flyten)
  → Send tilbake (hvis ikke første boks)
  → Andre faggrupper (hvis tilgang)
```
Kun én mottaker → send direkte uten dropdown.

**Siste flytboks (godkjenner):**
```
[Godkjenn]  [Avvis]  [Send ▾]
                       → Svar avsender
                       → Andre faggrupper (hvis tilgang)
```

**Admin-seksjon i dropdown:**
Registrator/admin ser alltid en egen seksjon med flytbokser og manuelle statusendringer. **Manuelle statusendringer er innenfor statusmaskinen** — ikke frie hopp. (A-3a 2026-07-17: web-menyen `DokumentHandlingsmeny.tsx` utleder handlingssettet fra `statusHandlinger.ts` (`hentRolleFiltrertHandlinger` + `ADMIN_NY`-splitt), samme kilde som mobil. De tidligere frie hoppene — `approved`/`closed`/`cancelled`/`draft` fra enhver status — som serveren avviste, er fjernet.)

**«Hva sier den når nei»** (A-3a): handlinger som finnes i statusen men ikke er tilgjengelige for brukerens rolle vises **deaktivert med begrunnelse** utledet fra kilden («Kun avsender/utfører/godkjenner», «Kun administrator», «Dokumentet er lukket», «Ugyldig fra denne statusen») — ikke skjult, ikke feilende mot `BAD_REQUEST`. Primærhandlingen (`StatusHandling.erPrimaer`) rendres som knapp; resten i nedtrekk. Bekreftelse kreves kun for irreversible overganger (`closed`/`deleted`); alt annet er 1 klikk (`DocumentTransfer` logger uansett). Kommentar er en valgfri utvider.

**Implementert: kanRedigere per flytledd — ⚠️ UI-lås, ikke sikkerhetsgrense**
- `DokumentflytMedlem.kanRedigere` (boolean, default `true`, `schema.prisma:1511`) styrer om et flytmedlem får redigere dokumenter i UI
- Toggle i dokumentflyt-oppsettet: "Redigerer" (default) / "Leser" (amber badge). Skrives av `dokumentflyt.settKanRedigere` (`apps/api/src/routes/dokumentflyt.ts:471`)
- 🔴 **Feltet leses KUN på klientene.** Oppslaget `utledFlytRettighet()` (`packages/shared/src/utils/flytRolle.ts`) kalles fra web `useFlytKontekst.ts` + mobil `oppgave/[id].tsx`/`sjekkliste/[id].tsx`; resultatet mates inn i `utledDokumentRettighet()` (steg 5, `flytRolle.ts:210`), som **kun** kalles fra de fire skjema-hookene (`apps/{web,mobile}/src/hooks/use{Sjekkliste,Oppgave}Skjema.ts`). **Ingen server-mutasjon leser `kanRedigere`** (verifisert grep 2026-09-10; `dokumentflyt.ts:484` bare *skriver* det). `false` → bruker får kun lesevisning i UI selv med ballen — men serveren avviser ikke en skriving som omgår klienten.
- **Tre bindinger + presedens** (`utledFlytRettighet`, speiler server-fasit `hentFlytIderForMedlem`, `tilgangskontroll.ts:1168`): et flytledd matches på person (`projectMemberId`), gruppe (`groupId`) ELLER faggruppe (`faggruppeId`); avsluttede ledd (`periodeSlutt != null`) teller ikke. Treffer flere aktive ledd med ulik `kanRedigere`, **vinner mest restriktive** ("leser") — rettigheten gjelder gruppen (per-person-overstyring er fremtidig, § 9), så en person-rad skal ikke utilsiktet gi mer enn gruppa.
- **Administrator** upåvirket (alltid full tilgang). Registrator er **ikke** unntatt — han leser, men redigerer kun sin egen del

⚠️ **Åpen sak — serverhåndheving av `kanRedigere` (Kenneth-vedtak 2026-09-10, ikke bygget):** feltet er en UI-lås fordi ingen sentral skriveport finnes (~15–24 innstikkspunkter, de 11 HMS-mutasjonene går utenom), og fire skrivevakter finnes alt (terminal status, append-only, `verifiserRundeIkkeLaast`, `verifiserRetningsrett`). Prod har 0 av 31 flytmedlem-rader med `false` (test 0 av 54), så en femte vakt uker før pilot er feil tidspunkt. Egen sak etter pilot.

**Fremtidig:**
- Per-person overstyring innad i en gruppe (nå gjelder hele gruppen)

### Admin-nivå i flyt-laget (`adminNiva` — Kloss 2, 2026-07-23)

`adminNiva: "sitedoc" | "prosjekt" | null` innføres KUN i flyt-rettighets-funksjonene
(`erTillattForRolle`/`hentRolleFiltrertHandlinger`/`celleTillatt` i `statusHandlinger.ts`);
`erAdmin: boolean` består overalt ellers. Kilde: `hentMinFlytInfo` (`gruppe.ts`) returnerer
`adminNiva` — `sitedoc` (`User.role="sitedoc_admin"`), `prosjekt` (`ProjectMember.role="admin"`),
`null` (vanlig rolle, **inkl. firma-admin**).

- **sitedoc** → kode-bypass (full, også ulovlige overganger). Ikke en matrise-kolonne.
- **prosjekt** → egen redigerbar matrise-kolonne. Default (tom override) = full INNENFOR
  statusmaskinen (`isValidStatusTransition` + pseudo `deleted`/`forwarded`), konfigurerbar nedover.
- **null** → Kloss 1-defaults (`ROLLE_HANDLINGER_DEFAULTS`), bit-identisk. Firma-admin får INGEN
  flyt-admin-rett (som server allerede: `verifiserFlytRolle` har ingen firmaRoller-sjekk).

**Fase A-måling (2026-07-23, mot koden i branchen — korrigerer ordrens hypotese):**

| Nivå | Server (`verifiserFlytRolle`) | Web-meny (`hentMinFlytInfo.erAdmin`) | Mobil-meny (`erFirmaAdmin=minFlytInfo.erAdmin`) |
|---|---|---|---|
| sitedoc_admin | bypass (`role==="sitedoc_admin"`, early return `:647`) | admin (`:34`) | admin (samme `erAdmin`) |
| firma-admin | **ingen bypass** (kaster «Ikke medlem» `:655`) | admin (`gruppe.ts:62-63`) | admin (`:63`) |
| prosjektadmin | bypass (`medlem.role==="admin"`) | admin (`:85`) | admin (`:85`) |

Mobil-menyen rendres i `apps/mobile/app/{sjekkliste,oppgave}/[id].tsx` og mates av
`minFlytInfo.erAdmin` (ikke en firma-only-sjekk) → **prosjektadmin har allerede menyparitet** med
server (ordrens divergens 2 finnes ikke). Eneste reelle divergens: firma-admin **fantom** —
menyen viste admin-handlinger serveren avviste (web + mobil). Kloss 2 fjerner fantomet:
`adminNiva=null` for firma-admin → vanlig rolle/lesevisning. `erAdmin` beholdes uendret for
redigering/synlighet (ingen kapabilitetstap utover det flaggede fantomet).

Matrise-admin-UI: `dashbord/firma/flyt-rettigheter` (`kanRedigereFlytMatrise = KUN sitedoc_admin`
i fase 1). Datamodell + delt runtime: se [rettighetsmatrise-config-design.md](delplaner/rettighetsmatrise-config-design.md).

---

## 4. Flytregler

### Grunnprinsipp
Ett dokument reiser mellom mennesker. Én eier av gangen. Prosjekteier/admin er koblingspunktet når et dokument må involvere flere faggrupper (kun for sjekklister/oppgaver).

### Send-modal
Viser kun faggruppenavn — ikke roller eller tekniske termer. Kun faggrupper brukeren har tilgang til vises. Systemet vet selv at lederen (blå prikk) hos den valgte faggruppen mottar dokumentet.

### Eksempel — dokument på tvers av faggrupper

```
Faggruppe 1 (HE ↔ Elektro):
[Elektro] → [HE-Leder]

Faggruppe 2 (HE ↔ Tømrer):
[HE-Leder] → [Tømrer] → [HE-Leder]

Faggruppe 1 (fortsetter):
[HE-Leder] → [Elektro] → [HE-Leder] → lukkes
```

### Bundet flyt (fabel-tegning 2026-09-16, Kenneth-gatet)

En dokumentflyt kan merkes **bundet** (`Dokumentflyt.bundet Boolean @default(false)`,
migrering `20260917130000_bundet_flyt`). Bundet = dokumentene i flyten kan **ikke flyttes til
andre flyter** (flyt-BYTTE nektes). Motsatsen heter **«fri flyt»** i all mikrotekst.

- **Egenskap ved flyten, ikke en rettighet.** Skal ikke blandes med `kanByttFlyt`
  (`tilgangskontroll.ts`) — den avgjør *hvem* som får bytte flyt; bundet avgjør *om flyten i det
  hele tatt tillater det*. `kanByttFlyt` er urørt av denne runden.
- **Default fri, ingen backfill.** `@default(false)` ER backfillen — alle eksisterende flyter blir
  frie automatisk. Fabels begrunnelse: en glemt binding er synlig og reverserbar (flytting krever
  bekreftelse + kommentar + logg), en glemt åpning sperrer brukere usynlig.
- **Settes ved opprettelse og kan endres begge veier etterpå** (`dokumentflyt.opprett` /
  `dokumentflyt.oppdater`, begge gates av `verifiserAdmin` — ingen ny gate). Bryteren styrer kun
  hva som er LOV framover; den rører **aldri** dokumentdata. Alt som ble flyttet UT før binding
  blir der det er (framover, ikke bakover).
- **Serversperren:** `oppgave.endreStatus` og `sjekkliste.endreStatus`, i `forwarded`-grenen der
  `input.dokumentflytId ≠ dokumentets nåværende flyt`. Er dokumentets nåværende flyt bundet →
  `PRECONDITION_FAILED` (samme feilkode som `slettObjekt` og ↻-sperren). **Videresend INNEN egen
  flyt** endrer ikke `dokumentflytId` → treffer ikke grenen og går fritt gjennom.
  Feilmelding, ordrett: *«Bundet flyt: dokumenter hører hjemme i denne flyten og kan ikke flyttes
  til andre flyter. Det gjelder alle i prosjektet, ikke bare deg.»* (sier at flyten er bundet, ikke
  at brukeren mangler tilgang).
- **Integrasjonstest** (`bundet-flyt-vern.integration.test.ts`), tre retninger: bundet→bytte
  nektes · bundet→videresend-innen-flyt går gjennom · fri→bytte går gjennom (beviser at sperren
  ikke over-anvender). Krav (c) mot «stille tomhet»: en test som feiler når sperren mangler.
- **UI (radiovalg, `Anchor`-symbol, fotnote i videresend-velgeren): egen redesign-runde** — se
  `docs/redesign/bundet-flyt-tegning-fabel-2026-09-16.dc.html`. Mobil: egen runde.

### Flytbytte holder seg i dokumentets prosjekt (Kenneth 2026-12-19, sikkerhetsretting)

Kenneth, ordrett: spørsmål «Skal serveren nå avvise at et dokument flyttes til en flyt i et annet
prosjekt?» → «ja».

- **Serversperren:** `oppgave.endreStatus` og `sjekkliste.endreStatus`, samme `forwarded`-gren
  som bundet flyt. Mål-flyten hentes med `dokumentflyt.findFirst({ where: { id, projectId } })`,
  der `projectId` er utledet på server fra dokumentet (`hentProjectId(oppgave)` /
  `sjekkliste.template.projectId`), aldri fra input. Finnes ikke flyten i dokumentets prosjekt →
  `FORBIDDEN` via `nokkelFeil` med nøkkelen `dokumentflyt.feil.annetProsjekt` («Flyten hører til et
  annet prosjekt. Dokumentet kan bare flyttes til flyter i sitt eget prosjekt.»). Sjekken står før
  `kanByttFlyt` og før noe skrives. Før rettingen slapp prosjektadmin/registrator/sitedoc_admin
  gjennom `kanByttFlyt` uansett hvilket prosjekt mål-flyten lå i.
- **Uendret:** hvem som kan bytte flyt (`kanByttFlyt`), lista «Andre flyter», mottaker-utledning,
  ballen og mobil.
- **Integrasjonstest** (`flytbytte-prosjekt.integration.test.ts`): prosjektadmin og registrator i
  A × oppgave/sjekkliste → flyt i B avvises og dokumentet er uendret (ingen overføring); flyt i A
  går gjennom som før.
- ⏳ **Ikke bygget — Kenneths fremtidsønske, ordrett:** «men det ligger i en fremtid at vi skal
  tillate dokuenter kan kopieres il et annet firmas prosjekt. men da skal det foreligge en form for
  avtale mellom partene/eller om vi løser dette med dokumentflyt egenskaper». Kopiering til et
  annet firmas prosjekt skal altså kreve avtale mellom partene, eller løses med
  dokumentflyt-egenskaper.

---

## 5. Redigerbarhet (Godkjenning)

Redigerbarhet er ikke en fast egenskap ved dokumenttypen, men en konfigurerbar regel per flytledd i malen.

### Per ledd defineres
- **Kan redigere**: ja / nei
- **Låses etter**: X antall passeringer forbi dette leddet
- **Tillat avvis**: ja / nei (konfigurerbart per mal)
- **Tillat send tilbake**: ja / nei (konfigurerbart per mal)

### Eksempel

| Ledd | Kan redigere | Låses etter |
|---|---|---|
| 1 | ✓ | 2 passeringer |
| 2 | ✓ | aldri |
| 3 | ✓ | 1 passering |
| 4 | ✗ | – |

### Viktig for datamodellen
Flytmal-strukturen må støtte per-ledd-konfigurasjon fra start for alle dokumenttyper, selv om feltene ikke er aktive ennå.

---

## 6. Statusoverganger og sporbarhet

### Status-overgangstabell

Validert via `isValidStatusTransition()` i `packages/shared/src/utils/index.ts`. Server (tRPC) og klient (knapp-visning) bruker samme funksjon — hold synkronisert. **A-3a 2026-07-17: web-menyen validerer nå mot tabellen** (utleder fra `hentRolleFiltrertHandlinger`, deaktiverer det statusmaskinen avviser) — tidligere fant den opp egne overganger.

**A-i 2026-07-17 (`rejected`-desync lukket):** `ROLLE_HANDLINGER.utforer.rejected` og `hentStatusHandlinger("rejected")` ga tidligere `rejected → responded`, som er **ulovlig** i tabellen under (→ server-`BAD_REQUEST`). Rettet til `rejected → in_progress` (i18n `statushandling.gjenoppta` = «Gjenoppta»). Veien er nå `rejected → in_progress → responded`, i tråd med tabellen. Merk: `in_progress` har to lovlige innganger — `received → in_progress` og `rejected → in_progress` — og førstnevnte tilbys fortsatt ikke i UI (åpent exit-funn, ikke bygget i A-3a).

### Perspektiv-avhengig statusvisning (A-3b, merget `9cdd4096`)

**Lagret status er én rad; ETIKETTEN er perspektiv-avhengig.** Samme dokument viser ulik etikett + farge per seer, utledet av `perspektivEtikett.ts` (`@sitedoc/shared`, `utledPerspektiv`) fra admin-flagg + ballinnehav + flytrolle:
- **Admin** (`erAdmin`) → nøytral D-sannhet ubetinget («Mottatt»/«Til revisjon»).
- **Ikke-part** (`rolle=null`, leser uten avsenderskap/ball) → nøytral D (§ 2-fallback).
- **Part** → `harBallen ? aktiv (B, «din tur» · warning) : venter (A, avsender/venter · primary)`. Registrator er en ordinær avsender-part (ikke lenger egen kolonne — § 8).
- `rejected`-fargen er perspektiv-avhengig (ballinnehaver warning, venter/nøytral primary) — samme grammatikk som `received`/`in_progress` (§ 9).

**Lagret tilstand endres ALDRI av dette — ren visning.** Kvitterings-øyeblikket (§ 6-overlay) er optimistisk badge, ikke lagret. Full matrise: [a3b-perspektiv-tabell.md](a3b-perspektiv-tabell.md). **Web-only i dag; mobil-wiring er backlog (før pilot).** HMS-retur-grenen finnes ikke i kode (flagget aspirasjonelt, ikke bygget — egen beslutning kreves). `sent→received`-konverteringen (`sjekkliste.ts:923`) og statusmaskinen er urørt.

| Fra | Lovlige overganger til |
|---|---|
| `draft` | `sent`, `cancelled` |
| `sent` | `received`, `cancelled` |
| `received` | `in_progress`, `responded`, `cancelled` |
| `in_progress` | `responded`, `sent`, `cancelled` |
| `responded` | `approved`, `rejected` |
| `approved` | `closed` |
| `rejected` | `in_progress`, `closed` |
| `closed` | (terminal — ingen overganger) |
| `cancelled` | `draft` |

**Note om `cancelled`:** Selv om kansellering historisk ble omtalt som «irreversibel», tillater koden `cancelled → draft`. Et kansellert dokument kan altså gjenåpnes som kladd hvis brukeren ombestemmer seg. Closed er den eneste virkelig terminale statusen.

### Status-terminologi i UI

UI-labels bruker norske ord uavhengig av dokumenttype. Verifisert 2026-04-27:

| Status-verdi | UI-label (nb) | i18n-nøkkel |
|---|---|---|
| `draft` | Kladd | `status.kladd` |
| `sent` | Sendt | `status.sendt` |
| `received` | Mottatt | `status.mottatt` |
| `in_progress` | Pågår | `status.paagaar` |
| `responded` | **Besvart** | `status.besvart` |
| `approved` | Godkjent | `status.godkjent` |
| `rejected` | Avvist | `status.avvist` |
| `closed` | Lukket | `status.lukket` |
| `cancelled` | Avbrutt | `status.avbrutt` |

**Status-label er felles for alle dokumenttyper** — sjekkliste, oppgave og godkjenning bruker samme label «Besvart» for `responded`. Eventuelle separate ord per type («utbedret» for sjekkliste, «besvart» for godkjenning) er ikke implementert i koden.

### Snapshot-felter på `document_transfers`

Hver overgang lagres som en rad i `document_transfers` med snapshot-felter som fanger kontekst på tidspunktet:

| Felt | Type | Beskrivelse |
|---|---|---|
| `senderEnterpriseName` | `String?` | Navn på avsendende faggruppe ved overlevering |
| `recipientEnterpriseName` | `String?` | Navn på mottakende faggruppe ved overlevering |
| `dokumentflytName` | `String?` | Navn på dokumentflyten dokumentet var i |
| `senderRolle` | `String?` | `bestiller` \| `utforer` \| `godkjenner` \| `registrator` |

**Viktig:** Snapshot-feltene `senderEnterpriseName` og `recipientEnterpriseName` ble **bevisst ikke renamet** av faggruppe-rename-migrasjonen (2026-04-16). De representerer en historisk verdi på overleveringstidspunktet — renaming ville gi tap av historisk sannhet og bryte sporbarheten. Dette er den **eneste** plassen i koden hvor `enterprise`-navngivning fortsatt er gyldig og forbudt-regelen ikke gjelder.

---

## 7. Tekniske felter

Sentrale modell-felter som styrer flyt-mekanikken. Full feltliste i [arkitektur.md](arkitektur.md).

### `Dokumentflyt.faggruppeId` — eier-faggruppe er påkrevd (FG1, Kenneth 2026-11-23)

> «det som ikke visuelt er med i UI -> de skal ikke opprettes i en db» (Kenneth 2026-11-23).

En dokumentflyt står alltid under en faggruppe på Dokumentflyt-siden. En flyt uten eier-faggruppe vises ingen steder og skal derfor ikke finnes — med ett unntak: **HMS-flyten**, som er eierløs med egne regler ([hms-domenemodell.md](hms-domenemodell.md)) og bare opprettes internt av `seedHmsModulOmradet` (`apps/api/src/services/hmsFlyt.ts`).

- **Skjema:** `createDokumentflytSchema.faggruppeId` er påkrevd (`packages/shared/src/validation/index.ts`). `updateDokumentflytSchema` har ikke feltet, så eier-faggruppen kan ikke nulles i ettertid.
- **Server:** `dokumentflyt.opprett` nekter (BAD_REQUEST) en faggruppe som ikke hører til prosjektet (`apps/api/src/routes/dokumentflyt.ts`, `opprett`).
- **Sletting av faggruppe:** `Dokumentflyt.faggruppe` er `onDelete: SetNull` i schemaet, men `faggruppe.slett` nekter så lenge faggruppen eier en flyt (`apps/api/src/routes/faggruppe.ts`, `slett`) — en flyt blir dermed ikke eierløs i stillhet.
- **Nytt prosjekt:** seeden lager ingen faggruppeflyter (F13c); eneste eierløse flyt er HMS-flyten.
- **HMS-kjennetegn:** en eierløs flyt med minst én mal i domenet `hms` (`erHmsFlyt`, `flyt-gruppering.ts`; samme oppslag som `seedHmsModulOmradet`).
- **Tester:** `apps/api/src/routes/fg1-flyt-krever-faggruppe.test.ts`, `prosjektSeed.test.ts` («FG1»).
- **Data:** prosjekter opprettet på main før F13c fikk 8 eierløse standardflyter. De ryddes med D3-skriptet (kjøres av Kenneth etter gate) — ikke kjørt i prod per 2026-11-23.

### `Dokumentflyt.roller` — JSONB-konfigurerbare labels

Per dokumentflyt kan rolle-labels overstyres for prosjekt-spesifikk terminologi. Standard-rollene er `registrator` / `bestiller` / `utforer` / `godkjenner`, men UI viser kunde-spesifikke labels.

Feltet er et **array** av rolle-objekter (`{ rolle, label? }`) — ikke et objekt nøklet på rolle-navn. Se `schema.prisma:1192` (typen) og bruken i `dokumentflyt.ts:120`. Hver rolle er valgfri; mangler `label`, brukes default-rolle-navnet.

### `DokumentflytMedlem` — flytsteg-medlemskap

| Felt | Type | Beskrivelse |
|---|---|---|
| `rolle` | `String` | `registrator` \| `bestiller` \| `utforer` \| `godkjenner` |
| `steg` | `Int` | Hvilket steg i flyten (rekkefølge) |
| `kanRedigere` | `Boolean default true` | Toggle i dokumentflyt-oppsett — false gir kun lesetilgang i UI selv med ballen (⚠️ klient-lås, se § kanRedigere per flytledd) |
| `låsesEtterPasseringer` | `Int?` | Per-ledd låsbarhet — feltet finnes, logikken er ikke implementert ennå |
| `erHovedansvarlig` | `Boolean` | Markerer hovedansvarlig på flytsteget |
| `hovedansvarligPersonId` | `String?` | FK til spesifikk User som hovedansvarlig |
| `faggruppeId` / `projectMemberId` / `groupId` | `String?` | Ett av disse settes per medlem (faggruppe ELLER konkret person ELLER prosjektgruppe) |

`kanRedigere`-toggelen leses **kun på klientene**: `utledFlytRettighet()` (`packages/shared/src/utils/flytRolle.ts`) slår opp brukerens flytledd og mater resultatet inn i `utledDokumentRettighet()` (`flytRolle.ts:210`), begge kalt fra web-/mobil-hookene (se § *Implementert: kanRedigere per flytledd* for kallsteder). 🔴 **Ingen server-mutasjon leser feltet — det er en UI-lås, ikke en sikkerhetsgrense** (åpen sak, samme sted). **Administrator** er upåvirket (alltid full tilgang). ⚠️ Koden gir i dag også registrator full tilgang — det er defektet i [registrator-rolleforveksling.md](delplaner/registrator-rolleforveksling.md).

---

## 8. Validering ved opprettelse av faggrupper

Systemet skal advare brukeren når dokumentflyt-oppsett er ugyldig:
- Ingen leder (blå prikk) definert i en gruppe
- Samme gruppe på begge sider av flyten
- Flyt uten mottaker
- Godkjenningsflyt som går på tvers av faggrupper

---

## 9. Fremtidige utvidelser

- **Per-ledd låsbarhet** — `låsesEtterPasseringer` finnes i schema, ikke implementert ennå
- **Per-person rettighet innad i gruppe** — overstyring av kanRedigere per gruppeperson (nå gjelder hele gruppen)
- **Lenking mellom dokumenter** — referanser/vedlegg på tvers av flyter uten at dokumentet reiser
- **Tildeling til person** — leder tildeler dokument til spesifikk ansatt innen faggruppen
- **Varsling** — tildelt person varsles når de får ballen
- **Flytvisualisering i dokumentlisten** — kompakt visuell indikator per rad: `[Elektro] →●→ [HE] → [Tømrer]`
- **Konfigurerbare godkjenningsregler per mal** — avvis, send tilbake, antall nivåer
- **Flere HMS-grupper per prosjekt**
- **Mobilapp handlingsmeny** — portering av ny Send-dropdown og flytindikator til React Native

---

## 10. Relaterte dokumenter

- [terminologi.md](terminologi.md) — definisjoner av Faggruppe, Bestiller, Utfører, Snapshot-pattern og status-handlinger
- [arkitektur.md](arkitektur.md) — full datamodell for `Dokumentflyt`, `DokumentflytMedlem`, `Checklist`, `Task`, `DocumentTransfer` og tilgangskontroll-funksjoner
- [forretningslogikk.md](forretningslogikk.md) — handlingsknapper, rollefiltrering og operative regler
- [fase-0-beslutninger.md](fase-0-beslutninger.md) — A.2 Godkjenning som utvidet dokumentflyt-type, A.7 hybrid logg + snapshot ved attestering

## Rollematrisen — enkelt forklart (Kenneth 2026-07-21)

> **Dette er hovedregelen. Alt annet i denne fila er utdyping.** Les denne først.

**Slik leser du tabellen:** finn raden med din egen rolle. Gå bortover til den delen av dokumentet du vil røre. Der står det hva du får lov til.

| Jeg er ↓ / Delen tilhører → | Registrator | Utfører | Bestiller | Godkjenner |
|---|---|---|---|---|
| **Registrator** | **Oppretter + redigerer** | Leser | Leser | Leser |
| **Utfører** | Leser | **Redigerer** | Leser | Leser |
| **Bestiller** | Leser | Leser | **Redigerer** | Leser |
| **Godkjenner** | Leser | Leser | Leser | **Redigerer** |
| **Administrator** | **Oppretter** | **Redigerer** | **Redigerer** | **Redigerer** |

**To regler er alt du trenger å huske:**

1. **Du redigerer bare din egen del.** Din del er din — ingen andre skriver i den.
2. **Alle leser alt.** Ingen i flyten er blind for hva de andre har gjort. Det er det som gjør at en registrator alltid kan se svaret hun venter på.

**Administrator er unntaket** — han kan skrive i alle delene. Det er derfor han er administrator.

> **Hva dette betyr for koden:** lesetilgang er **felles for hele flyten**, ikke noe hver rolle må tildeles. Bare skrivetilgang er delt opp. Det forenkler tilgangsmodellen betydelig — og det er motsatt av hvordan § 2 og § 3 under er skrevet.
>
> **Hva matrisen ikke sier:** *når* du kan redigere din egen del. Det styres av om du har ballen. Matrisen sier **hvem** som eier hvilken del, ikke **når** turen er din.

## Rollesemantikk — Kenneth 2026-07-21

> Kenneths definisjon av hva hver rolle **skal** gjøre. Dette er domenesannheten; koden avviker i dag på registrator — se [delplaner/registrator-rolleforveksling.md](delplaner/registrator-rolleforveksling.md).

> 🔴 **Denne seksjonen motsier § 2 og § 3 i samme fil — og det er § 2/§ 3 som er feil.**
>
> **✅ Omskrevet 2026-07-21.** Begrepet «admin/registrator» sto **ti steder** i denne fila som ett **koblet** begrep og ga registrator admins makt: redigere alltid, slette alltid, lukke dokumenter, arbeide på tvers av faggrupper, legge til info, legge seg selv i HMS-gruppen. Alle ti er nå skilt: **administrator** beholder makten, **registrator** beholder lesingen.
>
> **Koden har altså ikke gjort en feil — den implementerte denne spesifikasjonen korrekt.** Feilen oppsto i specen og forplantet seg trofast til `flytRolle.ts`, `statusHandlinger.ts` og dokumentflyt-oppsettet.
>
> **Konsekvens:** de seks linjene må omskrives som del av [registrator-rolleforveksling.md](delplaner/registrator-rolleforveksling.md) — **før** koden røres. Rettes koden først, står specen igjen og sier det motsatte, og neste økt «retter» den tilbake.
>
> **Koden er IKKE rettet ennå.** `flytRolle.ts` og `statusHandlinger.ts` gir fortsatt registrator admin-rettigheter. Specen er nå fasit; koden følger etter via [registrator-rolleforveksling.md](delplaner/registrator-rolleforveksling.md).

| Rolle | Skal gjøre | Merknad |
|---|---|---|
| **Registrator** | Oppretter oppgave/sjekkliste · **redigerer sin egen del når hun har ballen** (append for oppgave, full for sjekkliste til godkjent) · sender den videre til behandling · **kan sende + slette egen kladd** · ser om mottaker har besvart og hva statusen er · **skal alltid kunne lese nåværende besvarelse** på oppgaver i flyten | Vedvarende leserett etter oversending. ❌ **Ikke** en administrator — ingen skrive-/statusmakt forbi egen tur (kan ikke godkjenne, besvare, avvise) |
| **Utfører** | Svarer ut en opprettet oppgave · sender tilbake med spørsmål, eller fyller ut og videresender | **Ikke alltid nødvendig** — en flyt trenger ikke dette steget |
| **Bestiller** | Bestiller en oppgave · sender tilbake med spørsmål eller videresender — oppgaven anses da som **bestilt utført** | **Ikke alltid del av flyten** |
| **Godkjenner** | Godkjenner en bestilling eller en utført oppgave · godkjenner **eller** sender tilbake for utbedring **med kommentar** | Kommentarkravet understøtter [P2-vedtaket](delplaner/p2-inndata-validering-vedtak.md) |

**To roller er valgfrie i en flyt** (utfører, bestiller). Registrator og godkjenner er bærebjelkene: noen oppretter, noen godkjenner.

## 🔴 ROTÅRSAK — `steg` settes aldri av UI, så flyter blir flate (målt 2026-08-20)

**Symptom (prod, A.Markussen):** et dokument sendt fra registrator ble liggende hos
avsender. Knappen sa «Godkjenn og fullfør» i stedet for «Send», og tidslinja viste
`Utkast → Sendt → Mottatt` på samme minutt med samme aktør.

> ⚠️ **Fabel sporet denne først (2026-08-13)** som «Steg-inngangen kollapser flyter (P1)» i
> REDESIGN-MASTERPLAN § Nye backlog-saker. Hans diagnose er mer presis enn skjema-defaulten
> og er **verifisert på nytt 2026-08-20** — se de to punktene under. Fabels føring gjelder:
> steg-fiksen **må bygges sammen med `utledMinRolle`-klientporten**, ellers innføres ny feil.
> Klientporten er samme sak som H4 i
> [paritet-web-server-mobil-2026-08-20.md](paritet-web-server-mobil-2026-08-20.md).

**Rotårsak — tre lag, alle verifisert 2026-08-20:**

1. **UI sender hardkodet `steg={1}`** — `apps/web/src/app/dashbord/oppsett/produksjon/dokumentflyt/page.tsx:869,886`.
   Ingen vei i oppsettsflaten kan sette noe annet.
2. **Standardflyter seedes flate** — `apps/api/src/routes/prosjekt.ts:515,529` gir både
   `bestiller` og `utforer` `steg: 1`. Nye prosjekter får altså kollapsede flyter fra
   fødselen. (Kun HMS-flyten setter steg eksplisitt.)
3. **Serveren utleder ingenting** — `addDokumentflytMedlemSchema` har
   `steg: …default(1)` (`packages/shared/src/validation/index.ts:287`), og `leggTilMedlem`
   (`routes/dokumentflyt.ts:153-158`) sender input rett til `create`. Ingen backstop.

Da finner `nesteLedd()` (`flytPosisjon.ts:172`) ingen posisjon høyere enn den aktive,
returnerer `null`, og handlingen blir «Godkjenn og fullfør» — dokumentet kan aldri
forlate første ledd.

**Målt utbredelse (prod 2026-08-20):**

| flyt | leddfordeling |
|---|---|
| `A.Markussen Ansatte. -> A.Markussen ledelse` | registrator **steg 1**, godkjenner **steg 1** ← flat |
| `A.Markussen Ansatte -> ledelse` | tre ledd på steg 1, ett på 2, ett på 3 ← delvis |
| `Tømrer -> Ledelse` | ett ledd, steg 1 |

Prosjekt 998 har 5 flyter og 15 ledd og er ikke gjennomgått — problemet vokser med antall
flyter, siden hver nye flyt bygges med samme UI.

**Midlertidig rettet i data** for de to A.Markussen-flytene (`UPDATE ... SET steg = 2/3`).
Det er en lapp, ikke en fiks — neste ledd noen legger til får `steg = 1` igjen.

**Må bygges (ikke gjort):**

1. **Serveren utleder steg når klienten ikke sender det** — `max(steg) + 1` for flyten,
   eller kanonisk rollerekkefølge (registrator → utfører → godkjenner). Dette er den
   egentlige fiksen; alt annet er symptombehandling.
2. **Vern mot at to ledd med ulik rolle deler posisjon.** To roller på samme steg gjør
   ballposisjonen tvetydig.
3. **Datamigrering** som retter eksisterende flate flyter — med forhåndssjekk, siden
   «riktig» steg må utledes fra rollen.
4. **Duplikatvarsel ved binding** (Kenneth 2026-08-20): legges en person til et ledd der
   han allerede er dekket av en gruppe eller faggruppe, skal det **varsles, ikke blokkeres**
   — «Kenneth Myrhaug er allerede dekket av gruppen A.Markussen Ansatte i dette leddet.
   Legg til likevel?». Direkte binding kan være tilsiktet (personen skal stå der selv om
   han forlater gruppen), men skal være et bevisst valg. Merk at `superRefine`-vernet fra
   `37480046` **ikke** dekker dette — det håndhever «høyst én binding per leddrad», ikke
   overlapp på tvers av rader i samme ledd.

**Beslektet observasjon:** `recipient_user_id`/`recipient_group_id` på `checklists` settes
aldri — heller ikke på dokumenter med status `sent`. Posisjonsmodellen har overtatt;
kolonnene er relikvier. Skal ryddes, men ikke før noen har bekreftet at ingen leser dem.

## 🟡 Kjent begrensning — flytsteg kan ikke bygges ut videre

**Observert av Kenneth 2026-07-21** (skjermbilde, `oppsett/produksjon/dokumentflyt`): etter hvert som en dokumentflyt får steg, **forsvinner steget som valg for videre utbygging**. En flyt kan altså ikke utvides forbi et visst punkt.

**Skal løses senere — ikke nå.** Målet på sikt er å kunne bygge **linjeflyter** med forgreninger, f.eks. en godkjenningsflyt for krav om tillegg/endringsmelding:

```
entreprenør varsler problem
  → byggherre svarer
  → entreprenør fyller på økonomisk konsekvens + dokumentasjon
  → videresender til byggherre for behandling
  → byggherre behandler
      → beløp over ramme → byggherres sjef behandler
          → godkjent, eller tilbake til entreprenør med avslag
```

En enkel godkjenningsflyt er påbegynt. **Den skal ikke bygges ut nå** — dette er nedtegnet så mønsteret er kjent når saken tas, og så ingen designer flytmodellen i en retning som utelukker forgreninger.

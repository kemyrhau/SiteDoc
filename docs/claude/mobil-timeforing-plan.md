---
name: mobil-timeforing-plan
description: Plan for timeføring på telefonen i begge firmamoduser (prosjektkort og dagskort) så den virker likt med web, for GPS-dagen («Start dag» → «Slutt dag» → «Bekreft dagen») så den lager de samme kortene med få trykk, og for PSI og innsjekk. Dagens telefon er målt i § 2 (MW, MK, MP, MG, MS, PS, MD, GJ). Manuell føring står i § 3 (prosjektkort § 3.1–3.3, dagskort § 3.4), GPS-dagen og PSI i § 4, rekkefølgen med grenser pr. ordre i § 6, vinduene i § 9, alle åpne spørsmål samlet i § 10 og skissene av telefonens skjermer med samme funksjon som web @ `511bb243` i § 11. Ingen kode er bestilt.
sist_verifisert_mot_kode: 2026-12-04 (revisjon 4: § 0, MK5, MP7, MP8, MP18–MP20, GJ4–GJ7, § 3.2–3.4, § 6, § 9.2 og § 11 rettet mot develop @ `e52add58`; status mobil mot web i [mobil-timer-status.md](mobil-timer-status.md)). 2026-12-02 (hele § 2 og § 9.6 på nytt: develop @ `c56fcf97`, lik prod `d902fe78` i `apps` og `packages`; MP8, MW9 og MW10 @ `511bb243`, med `20ebb14f` og `ab16a149`, i prod `7af1f0c0` fra 2026-12-02; rader som bare har flyttet seg, har gamle linjenumre, se § 2. § 9.1–9.5: develop @ `967c4fd2`. Alt er lest, ikke kjørt)
eier: fabel (plan) — orkestrator gater; Kenneth har besvart B89–B91 (2026-11-24) og B110 (2026-11-30); B92–B98, B111–B118, B120 og B121 (2026-12-02); svar 2026-12-04 på avvik mot web (B92 rettet, B95, B91, M5, G4, beskrivelse, Bekreft dag; [vedtak-timer-web.md](vedtak-timer-web.md)); åpent: geofence-specens B1–B7, B9, B10 og B119 (§ 10)
status: 🟡 2026-12-04, revisjon 4 — rettet til koden @ `e52add58` etter Kenneths ordre 2026-12-03 («be fabel ta en statusoppdatering … be fabel oppdatere sin plan»), og til Kenneths svar 2026-12-04 (grunnregel 5: der web har en regel, bruker telefonen webens kode). V0, W-B93, W-B116, P0, S0, M8 og M2 + M1 er merget; resten er FORSLAG og ikke bestilt. Status, tapte vedtak, forslag og spørsmål: [mobil-timer-status.md](mobil-timer-status.md). «Mobil venter på web» (2026-11-20) er lest som oppfylt av Kenneths ord 2026-12-02 («Vi mangler dette på telefon»).
---

# Timeføring på telefonen — likt med web i begge moduser, GPS-dagen og PSI (FORSLAG, revisjon 3)

> **Bestilt av Kenneth 2026-11-24, ordrett:** *«fabel kan fortsette med planlegging av mobilapp slik at den fungerer
> likt med denne nye timeregistreringen på server. Jeg ønsker funksjoner så tet opp til web sin måte å gjøre ting på
> som mulig for alle manuelle registreringer. vi må i tillegg tilpasse gps veien slik at den også oppretter "prosjekt"
> kort slik at de treffer serveren og kan attesteres der likt med webregistreringen»*
>
> **Kenneth om revisjon 1, 2026-11-24, ordrett:** *«med "likt" mener jeg at kortene pr prosjekt skilles. ved arbeid på
> 3 ulike (prosjekt/byggeplass/underprosjekt), så må maskin, varer, tillegg/utlegg føres på rett
> (prosjekt/byggeplass/underprosjekt -> aktivitet). Man må dele opp prosjektene i kort, slik at vi kan se at vi fører
> informasjon mot rett aktivitet. det går ikke å registere alt i en lang linje, og etterpå føre kostnad på en
> aktivitet. Be fabel utlede planen med minst to forskjellige aktiviteter samme dag.»*
>
> **Kenneth 2026-12-02, ordrett:** *«Nå er timer "nesten" perfekt. Vi mangler dette på telefon. […] fabel lager en plan
> for mobil, støtte for gps, psi, lokal mellomlagring av dagen via gps, slik at bruker kan med få trykk registrere ny
> dag via dagens "start dag" --> manuell registrering; 2 varianter må støttes. Koder kan nå gjenbrukes da begge nå skal
> fungere ->prosjektkort ->dagskort»*

Begrepene er de samme som i [web-timeforing-plan.md § 0](web-timeforing-plan.md): **dagskortet** er dagen,
**prosjektkort = kort = jobb** er én registrering i dagen. **Planen gjelder begge firmamodusene**
(`timerRegistreringsmodus`): prosjektkort-modus i § 3.1–3.3 og dagskort-modus i § 3.4. Komponentene bygges én gang
og brukes i begge, som på web (kortmalen og «Del opp» står i begge moduser der, web § 3.2).

**«Aktivitet»** er lest som feltet Aktivitet på arbeidslinja (firmaets liste, f.eks. «Anleggsarbeid», «Graving»).
Kortet er stedet (prosjekt, byggeplass, underprosjekt), og aktiviteten er hva som ble gjort der.

## 0. Kort fortalt

1. **Et kort er prosjekt + byggeplass + underprosjekt** på begge flater og på serveren (MK1). Aktiviteten står på
   arbeidslinja. Maskin, varer, tillegg og utlegg hører til en aktivitet bare gjennom kortet (MK2, MK3). Aktiviteten velges
   pr. timelinje som på web; ett kort kan ha linjer med ulik aktivitet. Dagens hode summerer kortene (B92, B121 A; AK1).
   [vedtak-timer-web.md](vedtak-timer-web.md) § Telefonplanen — svar 2026-12-04 pkt 2.
2. **Web har gått videre siden revisjon 2:** kortmalen med rader for maskin, vare, tillegg, utlegg og reise, «Del opp»
   med kortene A og B, flytting av én linje mellom kort, og føring uten prosjekt i dagskort-modus (MW6–MW8, MP13–MP17;
   [web-timeforing/3-malt-mot-koden.md](web-timeforing/3-malt-mot-koden.md)).
3. **Telefonen har ikke fulgt med.** Prosjektkort-modus fører nye kort gjennom «Bekreft dagen» (MK6, MP10).
   Dagskort-modus mangler «+ Reise», vareføring, timerad-velger for tillegg og utlegg og føring uten prosjekt (MD3–MD7).
   Begge modusene har den gamle ✂-splitten (MP15), og ingen av dem viser «Korrigert av», «Delt av» eller «Lagt til av»
   (MP18). M2 (✅ `580a8e6c` + `75007aa0`) viser «returnert», «attestert» og «Korrigert av» pr. linje i begge moduser; dagslista viser ennå ikke prosjekt, aktivitet og «Korrigert av» (§ 11 skjerm 1).
4. **GPS-dagen lagres lokalt og sendes aldri** (MS4, MS8). «Start dag» tar én posisjon i forgrunnen. Posisjon i
   bakgrunnen finnes ikke (MS5). «Bekreft dagen» lager **ett** kort for hele dagen; besøkene brukes ikke (MG2). En ny dag
   koster i dag minst fem trykk, og eksempeldagen kan ikke føres riktig der (§ 4.1).
5. **PSI og innsjekk er ikke koblet til timer** (PS5). Innsjekk og PSI krever nett (PS1, PS4). **Feil:** Hjem viser
   aldri PSI-kortet og innsjekken, fordi appen leser `m.active` og serveren sender `status` (PS2).
6. **Serveren beskytter attesterte rader** fra PC og telefon (V0 og W-B93 i `20ebb14f`, i prod `7af1f0c0`; AV1 og AV2 i
   web § 3.4, MP8). Telefonen stenger linja og viser den i et lesevindu (M2, B120 A). En retur gjelder hele dagen og åpner alle linjene, også de attesterte (R33-L, [vedtak-timer-web.md](vedtak-timer-web.md) § Retur av dag).
7. **Mye kan gjenbrukes, men ikke alt er delt.** Kort-id, gruppering, pause, overtidsforslag og «Del opp»-fordelingen
   ligger i `packages/shared` og brukes alt av telefonen (GJ1). Tallformat, forvalg og kortmalens rader ligger bare på
   web og må flyttes til shared først (GJ4–GJ7, S0).
8. **Rammen fra Kenneth 2026-12-03:** *«Ikke endre web sin måte å registrere timer. Det er mobilen vi skal effektivisere og
   jobbe nærmere web sin registrering»* og *«Endringer på web skal verifiseres av meg via testpanelet. Timeendring på
   mobil kan agenten optimalisere»*. Hver mobil-runde måler trykk for å endre og lagre timer og om tastaturet dekker
   vinduet (Kenneth 2026-12-03 kl. 00:25 og 00:26). Kenneth 2026-12-04 (grunnregel 5): *«Hvor vanskelig er det å lage tilsvarende kode som på web -> men beskjeden -> gjør
   gjerne ting mer effektivt.»* Der web har en regel, bruker telefonen webens kode (`packages/shared`). Færre trykk og
   føring uten nett er godtatt; et annet resultat enn web er ikke. Hvor mobilen står mot web, vindu for vindu:
   [mobil-timer-status.md](mobil-timer-status.md) § 2.

**Kenneths svar:** B89 ja, B90 ja for alle fem regler, B91 ja (2026-11-24); B110 ja (2026-11-30).
**Svar 2026-12-02:** B92–B98, B111, B112 og B114–B118 (§ 5, § 9.4, § 10). Attestering skjer pr. dag (B118); koden
attesterer i dag pr. rad og kort, og rettingen står i BACKLOG. B113 ja: posisjon i bakgrunnen kommer i et nytt
app-bygg, høyst tre bygg, prod når timer er ferdig (§ 6.1). B120 A og B121 A: lesevindu på attestert linje og én sumlinje i dagens hode (§ 11).
**Svar 2026-12-04** ([vedtak-timer-web.md](vedtak-timer-web.md) § Telefonplanen, § Beskrivelse på timeraden, § Fra og Til i Bekreft dag): B95 og B91 står;
aktivitet pr. timelinje som web (B92 rettet); «Del opp» og GPS-dagens forvalg som web; beskrivelse i begge moduser på
web og telefon; Bekreft dag uten «Fortsett senere», Til = Fra + dagsnorm, pausen som tallfelt (§ 6). **Åpent:** geofence-specens B1–B7, B9, B10 og B119 (§ 10).

## 1. Eksempeldagen — brukes i hele planen

Én arbeider, tirsdag 24. november, tre kort på tre steder og tre aktiviteter. Navn, tider og tall er eksempler.
Firmaets arbeidstid er 07:00–15:00 med 30 min pause, og normen er 7,5 t.

| | Kort 1 | Kort 2 | Kort 3 |
|---|---|---|---|
| **Prosjekt** | 2041 Skolegården | 2041 Skolegården | 2055 Torget |
| **Byggeplass** | Parkveien 12 | Parkveien 12 | Storgata 3 |
| **Underprosjekt** | — | E-014 Ekstra kantstein | — |
| **Aktivitet** | Graving | Steinlegging | Asfaltering |
| **Tid** | 07:00–11:30, pause 30 min = 4,0 t | 11:30–14:00 = 2,5 t | 14:00–15:00 = 1,0 t |
| **Hva gjorde du?** | Gravd grøft for drensrør | Satt kantstein, felt B | Lappet asfalt ved kum |
| **Maskin** | Gravemaskin CAT 308 · 3,0 t | — | Vibroplate · 1,0 t |
| **Varer** | Drensrør 110 mm · 12 m | Kantstein granitt · 18 m | — |
| **Tillegg / utlegg** | — | Smusstillegg · 2,5 t | Parkering · 85 kr (utlegg) |
| **Reise** | Tur 06:30–07:00 | — | Retur 15:00–15:30 |

Sum arbeid 7,5 t, reise 1,0 t. Kort 1 og 2 har samme prosjekt og byggeplass og skilles av underprosjektet.

**Varianten** brukes der den gir et annet utfall: kort 2 er uten underprosjekt. Da har kort 1 og 2 samme sted og
skilles bare av aktiviteten (Graving og Steinlegging).

**Som GPS-dag:** «Start dag» 06:30 hjemme · «Ankommet» Parkveien 12 kl. 07:00 · «Ankommet» Storgata 3 kl. 14:00 ·
«Slutt dag» 15:00. Telefonen har da to besøk: Parkveien 12 kl. 07:00–14:00 og Storgata 3 kl. 14:00–15:00.

## 2. Målt mot koden

Develop @ `c56fcf97` (= prod `d902fe78` i `apps` og `packages`), målt på nytt 2026-12-02. MP8, MW9 og MW10 er målt @ `511bb243`
(W-B93, V0, dagssum og A/B-merke; i prod `7af1f0c0`). Rader med nytt innhold er
skrevet om. Rader der bare linjenumrene har flyttet seg (MW2–MW5, MK1, MK2, MK4, MK7, MP1, MP3–MP5, MP7, MP12, MP19, MP20,
MG1–MG7, MG9–MG13), har gamle numre; innholdet stemmer. MG6 (migreringene i prod) er ikke kontrollert på nytt. Alt er
lest, ikke kjørt. Det som er antatt, står som **ANTATT**. Forkortelser:
`D` = `apps/api/src/routes/timer/dagsseddel.ts` · `P` = `apps/web/src/app/dashbord/timer/[id]/page.tsx` ·
`J` = `apps/web/src/app/dashbord/timer/[id]/JobbSkjema.tsx` · `C` = `apps/web/src/components/timer/` ·
`M` = `apps/mobile/` · `TD` = `apps/mobile/src/components/timer-detalj/` · `PK` = `TD/prosjektkort/` ·
`BD` = `apps/mobile/app/timer/bekreft-dag.tsx` · `SK` = `packages/shared/src/utils/`.

### 2.1 Hva web fyller inn i et nytt kort (svar på B89: «det er jo ikke tomt når vi åpner på server»)

| Nr. | Funn | Kode |
|---|---|---|
| **MW1** | **Ny dag, ett trykk.** «+ Registrer timer» lager dagen i dag med prosjektet øverst (bare når det står i arbeiderens prosjektliste, ellers spør et vindu), byggeplassen øverst når den hører til prosjektet, og aktiviteten «Anleggsarbeid» (ellers firmaets første aktive). Pila ved siden av åpner «Velg dato» for en tidligere dag, aldri etter i dag. | `C/RegistrerTimerKnapp.tsx:143-231`; `apps/web/src/lib/registrerTimer.ts:73-134`; `P:1073-1078` |
| **MW2** | **Serveren fyller resten og lagrer første linje med en gang.** Dagens ramme og linjas fra–til er firmaets arbeidstid for datoen (07:00–15:00, sommertid når firmaet bruker kalender). Pausen er firmaets (30 min) når spennet er langt nok. Lønnsarten er firmaets standard. Timene regnes ut (7,5 t). Underprosjekt og beskrivelse er tomme. Kort-id-en utledes av sted. Uten standard lønnsart lages ingen linje. | `D:4539-4544, 4551-4577, 4581-4592`; `D:2982-3056`; `apps/api/src/services/timer/arbeidstid.ts:45-134` |
| **MW3** | **Kortet på skjermen rett etter trykket:** åpent, med prosjekt og byggeplass, 07:00–15:00, pause 30, 7,5 t, standard lønnsart og merket «fra firmaets arbeidstid». Tomt: underprosjekt og «Hva gjorde du?». | `P:995-1031`; `J:556-575`; `packages/shared/src/i18n/nb.json:6042` |
| **MW4** | **Kort nr. 2 og 3.** Knappen «+ Registrer timer» under kortene («neste jobb, samme eller annet prosjekt»). Forhåndsutfylt: prosjektet øverst på siden (ellers spørres det), fra = dagens seneste til-tid, til = firmaets slutt når den er senere (ellers tom), pause 0, firmaets standard lønnsart, dagens aktivitet, uten underprosjekt, merket «fra slutten på forrige jobb». Kortet får en ny id fra nettleseren, også når stedet er likt et kort som finnes. Ingenting lagres før Til er fylt. | `P:2702-2711, 964-990, 1242-1279`; `apps/web/src/lib/jobbSkjema.ts:55-64`; `J:338-371`; `nb.json:5925-5926, 6043, 6048` |
| **MW5** | **Antall timer kan skrives direkte.** Kortet har feltene Fra, Til, Pause og Timer. Skriver du 4 i Timer, regnes Til ut: Fra + timer + pause. Fra og til er likevel alltid lagret: serveren krever dem på alle arbeidslinjer, og det finnes ingen firmainnstilling som slår kravet av. | `J:538-544, 694-735`; `jobbSkjema.ts:86-91`; `D:4740-4745, 5237-5242`; `packages/db/prisma/schema.prisma:376+` (søk `kreverFraTil\|visFraTil\|fraTilValgfri\|utenKlokkeslett`: 0 treff) |
| **MW6** | **Kostnad på rett kort.** Kortmalen har egne rader: Maskiner, Varer, Tillegg, Utlegg og Reise sist, hver med «+». Web sender kortets id og sted med linja. Serveren kontrollerer at id-en hører til dagen og at stedet stemmer. | `P:2829-2894, 2941-3037`; `C/KortVareforbrukModal.tsx:114-131`; `apps/api/src/services/timer/kortId.ts:390-411` |
| **MW7** | **Kortets hode** viser prosjekt, byggeplass, klokke fra–til, underprosjekt og merkene «Returnert», «Attestert» og «Mangler beskrivelse». Et par etter «Del opp» viser i tillegg «Kort A»/«Kort B», «Delt» og «↶ Angre del opp». **Aktiviteten vises ikke**; den velges under «Sted og aktivitet». Prosjekt og byggeplass kan byttes i en lagret jobb (`StedVelger`). | `P:3258-3463` (merkene `:3409-3424`), `P:2929-2940`; `J:517-555`; `C/del-opp/StedVelger.tsx:87-152` |
| **MW8** | **Én linje kan flyttes til et annet kort.** `flyttLinjeTilKort` flytter én maskin-, vare-, tillegg-, utlegg- eller reiselinje til et annet kort samme dag og samme prosjekt; vare, tillegg og maskin kan deles på mengde («flytt y enh → Kort B»). I prosjektkort-modus må alle linjene i begge kortene vente på attestering; i dagskort-modus gjelder det bare paret etter «Del opp». | `D:11282`, `D:11308`; `C/del-opp/FlyttTilKort.tsx:24-209`; `P:1546-1609` |

| **MW9** | **Attestert linje er stengt for arbeideren** (B93 ja, `20ebb14f`, i prod `7af1f0c0`): se MP8. Meldingen er «Linja er attestert. Be attestanten sende dagen tilbake for redigering.» | `D:2579-2591`; web § 3.1.12 |
| **MW10** | **Dagssummen og «Kort A»/«Kort B» på låst dag** (`ab16a149`, i prod `7af1f0c0`). Dagssummen står på kladd, sendt, returnert og attestert dag. På sendt og attestert dag står kortene fra en deling som vanlige kort med et lite blått merke «Kort A»/«Kort B», uten knapper. | `P:2127`, `P:3225`, `P:3452`; `C/del-opp/DelOppKortPar.tsx:141`; web § 3.1.13, § 3.2.7 |
### 2.2 Kort, aktivitet og kostnad

| Nr. | Funn | Kode |
|---|---|---|
| **MK1** | **Kortets nøkkel er prosjekt, byggeplass og underprosjekt.** Aktivitet og lønnsart er ikke med. To kort samme dag kan ha samme nøkkel; de skilles da bare av kort-id-en. Linjer med samme kort-id må ha samme nøkkel, ellers avvises de (`kortUlikeRader`). | `SK/kortId.ts:127-128, 150-161, 190-201, 269-274`; `apps/api/src/services/timer/kortId.ts:77-81, 360-366` |
| **MK2** | **Et kort kan ha arbeidslinjer med ulik aktivitet.** Ingenting sperrer det: PC-en tar imot en hvilken som helst aktivitet sammen med en kort-id, og telefonen velger aktivitet pr. linje. Bare overtidslinja arver aktiviteten fra linje 1. | `D:4697, 4922, 5828`; `TD/TimerSeksjon.tsx:2081-2090` |
| **MK3** | **Bare arbeidslinja har aktivitet.** Maskin, tillegg, utlegg og varer har prosjekt, byggeplass, underprosjekt og kort-id, men ikke aktivitet, på serveren og på telefonen. Tillegg og utlegg har i tillegg `sheetTimerId` (kobling til timerad) og nullbar `projectId`; varen har `sheetMachineId`. | `packages/db-timer/prisma/schema.prisma:240, 328, 417-455, 508-542, 620-647`; `packages/db-varelager/prisma/schema.prisma:77-92`; `M/src/db/schema.ts:271, 360` |
| **MK4** | **Attesteringen viser kortet, ikke aktiviteten, for kostnaden.** Kortets hode har prosjekt, byggeplass og underprosjekt. Aktiviteten står bare på timelinjene. En maskin eller vare vises på timelinja når den er koblet til den; ellers er den en egen linje uten aktivitet. Tillegg og utlegg er alltid egne linjer uten aktivitet. | `apps/web/src/components/attestering/attestering-tabell.ts:347-353, 425, 534-541, 576`; `SK/kortGruppering.ts:102-111, 172-185` |
| **MK5** | **Rettet av M8** (✅ `30025a60`). Telefonen lagret tillegg, utlegg og varer uten timelinje uten kortets id, så linja fikk eldste kort med samme prosjekt, byggeplass og underprosjekt (regel 3). Målt 2026-12-02 med test mot `84da2e21`: tillegg ført i kort 2 havnet i kort 1. Nå sender kortskjermen kortets id til tillegg og utlegg, og varen lagrer den og sender den med `vareforbruk.opprett` når den ikke er koblet til en timelinje. Maskin og varer koblet til en timelinje følger linja som før. | `M/app/timer/[id]/kort/[projectId].tsx` (`kortId: valg.kortId`); `TD/TilleggSeksjon.tsx`, `TD/UtleggSeksjon.tsx` (`kortFelt.kortId`); `TD/KortVareforbrukModal.tsx`; `M/src/services/vareforbrukSync.ts` (`planleggVaresending`); tester `M/src/services/kortIdLokal.test.ts` § M8, `vareforbrukSync.test.ts` § M8 |
| **MK6** | **Telefonens vei til kort nr. 2 og 3 i dag.** «+ Nytt prosjektkort» åpner «Bekreft dagen» med datoen låst. Skjemaet har én boks «Prosjekt · byggeplass · aktivitet — gjelder hele dagen». Forhåndsutfylt: appens valgte prosjekt, fra = dagens seneste til-tid (ellers firmaets start), til = firmaets slutt, firmaets pause når dagen ikke har pause, firmaets standard lønnsart, aktiviteten «Anleggsarbeid». Kortet får en id som aldri slås sammen med et kort som finnes. Ingenting lagres før «Bekreft og lagre». | `M/app/timer/[id]/prosjektkort.tsx:378-385`; `BD:1453-1513, 228-233`; `M/src/utils/kortIdForslag.ts:48-53, 155-164`; `M/src/utils/manuellDag.ts:18-24, 89-125`; `M/src/utils/dagsforslag.ts:1168-1183`; `M/src/utils/bekreftDag.ts:184-328` |
| **MK7** | **Serveren skiller kostnad pr. kort for dager fra telefonen.** Telefonen sender kort-id på arbeid, maskin, tillegg og utlegg; serveren godtar den når den hører til dagen og stedet stemmer, og fyller inn manglende id med regel 3. Attesteringen grupperer på kort-id uansett hvor dagen kom fra. En kostnadslinje med en kort-id ingen arbeidslinje har, blir et eget kort; uten kort-id havner den i «Uten kort». | `M/src/services/timerSync.ts:952, 1000, 1015, 1034`; `D:11457-11461, 11700`; `apps/api/src/services/timer/kortId.ts:101-106, 278-290`; `SK/kortGruppering.ts:127-158`; `attestering-tabell.ts:553-559` |
| **MK8** | **Telefonens kort i dagsoversikten** viser prosjekt, timer, byggeplass, underprosjekt og antall tillegg og utlegg. Aktiviteten vises ikke. Linjene er «07:00–11:30 · 4,0 t · Timelønn». Tillegg og utlegg føres ikke her, men på en egen kortskjerm. | `PK/ProsjektkortDagsoversikt.tsx:721-734, 778-849` (toppkommentar `:105-111`) |
| **MK9** | **Maskin på telefonen** føres som en linje i timelinjas vindu (utstyr, timer, mengde), uten fra–til. «+ Legg til maskin» på et tomt kort åpner samme vindu. Det gamle maskinvinduet med fra–til-felt åpnes bare for en maskin som finnes. | `TD/TimerSeksjon.tsx:2213-2338`; `PK/ProsjektkortDagsoversikt.tsx:870-895, 740-746`; `TD/MaskinSeksjon.tsx:921-927` |
| **MK10** | **Antall timer på telefonen.** Timelinjas vindu har feltet «Antall timer» og regner Til ut som på PC. «Bekreft dagen» har ikke feltet: der vises «Arbeid X t» utregnet, og bare fra og til kan endres. Fra og til er påkrevd, som på PC. | `TD/TimerSeksjon.tsx:2092-2103, 1416-1464, 1801-1806`; `BD:2281-2295` |

### 2.3 Lagring og veien til serveren

| Nr. | Funn | Kode |
|---|---|---|
| **MP1** | Samme datamodell på begge flater. Arbeid, maskin, tillegg, utlegg og varer har `kortId`. Ingen rad har et felt som sier om den kom fra PC, telefon eller GPS. | `packages/db-timer/prisma/schema.prisma:324, 441, 519, 623`; `packages/db-varelager/prisma/schema.prisma:91`; lokalt `M/src/db/schema.ts:146, 219, 258, 343, 1097` |
| **MP2** | PC-en skriver rad for rad: `opprett`, `tilfoyTimerRad` (ny jobb i ett kall med `somJobb`), `lagreJobbTid`, `flyttJobb`, `slettKort`, `send`, egne prosedyrer for maskin, tillegg og utlegg, og for «Del opp»: `delJobb`, `flyttLinjeTilKort`, `fordelDeltLinje`, `angreDelJobb` og `tilfoyDeltReise`. | `D:6532, 6748, 7966, 8222, 9837, 9609, 15209, 8937, 9342`; `D:7128, 10879, 11282, 11308, 11374` |
| **MP3** | Telefonen skriver arbeid, reise, maskin, tillegg og utlegg **bare** gjennom `syncBatch` (hele dagen i én pakke, høyst 100 dager pr. firma). Varer går i egne kall etter at dagen er synket. | `D:10371-11951`; `M/src/services/timerSync.ts:413, 897-1073, 1082-1085`; `M/src/services/vareforbrukSync.ts:51-54, 125` |
| **MP4** | Kort-id har én felles regel. Telefonen regner den lokalt før sending, serveren kontrollerer og retter i synken, og serverens id skrives tilbake til telefonen. Brudd gir «avvist». | `M/src/utils/kortIdNormalisering.ts:65-143`; `M/src/services/kortIdLokal.ts:27-155`; `D:11457-11470, 11700, 11715-11717`; `timerSync.ts:507-540` |
| **MP5** | **Reisen.** Telefonen gir aldri reisen kort-id lokalt og sender `null`. Serveren velger kortet (`velgReiseKort`: samme prosjekt **og** samme byggeplass, utreise i første jobb, retur i siste). PC-en viser reisen i jobbens kort. Telefonen viser den i en egen seksjon «Dagen». | `kortIdNormalisering.ts:106-111`; `timerSync.ts:951-952`; `SK/reiseKort.ts:112-141`; `PK/DagSeksjon.tsx:104-167`; `apps/web/src/app/dashbord/timer/[id]/ReiseKort.tsx:556-569` |
| **MP6** | **Kontroller PC-veien har og synken mangler.** (a) Dag eldre enn firmaets grense: 16 kall til `sjekkAldersgrense` i PC-veiene (det nye er i `tilfoyTilleggUtenProsjekt`, `D:3686`), 0 i synken. Linjenumrene (b)–(e) har flyttet seg; innholdet står. (b) Fra og til er påkrevd: synken avstår. (c) Byggeplass eller underprosjekt som ikke hører til prosjektet: PC-en får feil, synken nuller feltet stille. (d) Fravær over dagsnormen: PC-en får feil, synken lagrer og svarer med et flagg. (e) Timetall som ikke stemmer med fra–til og pause: PC-en får feil, synken regner om. | (a) `D:2816` (b) `D:4740-4745` mot `D:11565-11570` (c) `D:4795-4797` mot `D:10965-11050` (d) `D:4812-4817` mot `D:11777-11785` (e) `D:4897-4905` mot `D:11069-11101` |
| **MP7** | **Sending.** `send` krever minst én arbeidslinje og «Hva gjorde du?» pr. jobb, og setter returnerte linjer tilbake til «venter». Attesterte linjer beholder «attestert». Telefonen kaller ikke `send`: den setter status lokalt. Synken kontrollerer sendingen som `send` (`kontrollerSending`, M1 `75007aa0`), og en avvist dag får banneret «Avvist». Appen sperrer i tillegg for normtak og manglende fraværsbeskrivelse, som web ikke gjør. | `kontrollerSending` i `syncBatch` (`D`);  `D:7156-7231`, `D:11100-11105`; `PK/useProsjektkortSedel.ts:630-663`; `PK/ProsjektkortDagsoversikt.tsx:1024-1061` |
| **MP8** | **Attestert linje (målt 2026-12-04 @ `e52add58`).** **PC:** en attestert eller erstattet linje har ingen blyant, søppelkasse eller navneklikk. Et kort med én attestert linje har ingen «+», «Del opp» eller «Slett jobben». Serveren avviser endring, sletting, vedlegg og ny linje på kortet (W-B93). **Telefon (M2 + M1):** linja er stengt; et trykk åpner et lesevindu med serverens melding (B120 A), og et stengt kort forklarer hvorfor (forklaringslinja, `2dd69a75`; web har ingen tekst). Synken skriver aldri om en attestert rad (V0) og legger aldri en ny linje på et stengt kort. **Etter R33-L** returneres bare hele dagen, og retur åpner alle linjene; en attestert linje på en returnert dag oppstår ikke lenger (gamle dager ryddet på lokaltest og test 2026-12-03, ikke i prod). | PC: `D:2569-2630` (vaktene), `P:2618-2633` (`radLaast`, `kortHarLaastLinje`). Telefon: `M/src/utils/radStatus.ts` (`erLinjeStengt`, `kortHarLaastLinje`, `linjeTrykk`, `kortStengtNokkel`), `D` (`nyeLinjerPaaStengtKort`); R33-L: `D` (kommentar «R33-L del A/B») |
| **MP9** | Telefonen har to veier for samme dag, styrt av firmavalget. Dagskort-modus bruker `M/app/timer/[id].tsx`. Prosjektkort-modus sendes videre til `M/app/timer/[id]/prosjektkort.tsx`. Lagringskoden finnes i to kopier med en test som skal feile hvis bare den ene endres. | `SK/prosjektkort.ts:13-15`; `M/app/timer/[id].tsx:602-607`; `M/app/timer/[id]/prosjektkort.tsx:73-75`; `PK/radLagring.ts:17-27` |

### 2.4 Skjermene

| Nr. | Funn | Kode |
|---|---|---|
| **MP10** | **Ny dag.** PC: ett trykk lager dagen og et forhåndsutfylt kort (MW1–MW3). Telefon, prosjektkort-modus: «+» åpner «Bekreft dagen» uten GPS, forhåndsutfylt som i MK6; ingenting skrives før «Bekreft og lagre». Telefon, dagskort-modus: «+» åpner timeradvinduet direkte med forvalg (MD2). | `C/RegistrerTimerKnapp.tsx:177-234`; `M/src/components/DagsseddelListe.tsx:124-140`; `M/src/utils/bekreftDag.ts:184-301` |
| **MP11** | **Kortet.** PC: kortet er skjemaet (fra, til, pause, timer, lønnsart, «Hva gjorde du?»), hvert felt lagres når du går ut av det, og ny jobb lagres i ett kall. Telefon: kortet viser linjer, og hver linje åpner `TimerRadModal` med ti felt og «Lagre». | `J:344-389, 635-810`; `TD/TimerSeksjon.tsx:1022-2479`; `PK/ProsjektkortDagsoversikt.tsx:778-849` |
| **MP12** | **Maskin.** PC: antall timer, aldri fra–til, «høyst» jobbens arbeidstimer. Telefon: ny maskin føres uten fra–til (MK9), men vinduet for en maskin som finnes, har fortsatt fra–til-felt. | `P:7097-7114`; `TD/MaskinSeksjon.tsx:588-623, 921-927, 744-790` |
| **MP13** | **Varer.** PC fører varer i begge moduser: i kortet (prosjektkort) og med «+ Vare» pr. prosjektgruppe koblet til en timerad (dagskort; serveren krever da timerad). Telefonen fører varer bare i prosjektkort-modus og i «Bekreft dagen»; dagskortet viser dem bare. Å endre, slette eller flytte en synket vare krever nett på telefonen. | `P:3830-3840`; `C/KortVareforbrukModal.tsx:89-131`; `apps/api/src/routes/vareforbruk.ts:527, 639-648`; `TD/ProsjektGruppe.tsx:230`; `PK/kortRadFlytt.ts:549` |
| **MP14** | **Tillegg og utlegg.** PC i dagskort-modus har «Timerad»-velger, «Føres mot» pr. tilleggstype, tillegg «Ingen» uten prosjekt og utlegg på reise uten prosjekt. Telefonen har ingen av dem. Telefonen krever kvitteringsbilde før lagring; PC-en merker «mangler kvittering». | `P:6986-7431, 7826-8144`; `TD/TilleggSeksjon.tsx`, `TD/UtleggSeksjon.tsx:56` (søk `sheetTimerId`: 0 treff) |
| **MP15** | **Del opp.** PC: «Del opp» deler jobben ved et klokkeslett i Kort A og Kort B med eget underprosjekt, maskintimer A/B og linjene etter tiden, med «↶ Angre» og fordeling av delte linjer, i begge moduser. ✂ og `SplittRadModal` er tatt ut på web (`625e53d0`). Telefon: ✂-splitten deler en rad i N deler lokalt, og «Følger med» fordeler maskin, vare, tillegg, utlegg og reise; delene arver kort-id, følgelinjene får null. | `P:3001-3020, 5034-5098`; `D:960, 10879`; `TD/SplittRadModal.tsx:399, 451-470, 795-870`; `M/src/utils/delOppLokal.ts` |
| **MP16** | **Flytt.** PC: `flyttJobb` og `flyttJobbEco` for hele jobben, og én linje med `flyttLinjeTilKort` (MW8). Telefon: «Endre kort» flytter alt i kortet; «Flytt raden» flytter linja med koblet maskin og varer, men ikke tillegg og utlegg. Bare i prosjektkort-modus. | `D:8158, 8222, 11282`; `C/del-opp/StedVelger.tsx:87-152`; `PK/kortRadFlytt.ts:106, 139, 374-384, 461-530` |
| **MP17** | **Fravær og «Uten prosjekt».** Fravær føres ikke på PC. PC i dagskort-modus fører reise, tillegg («Ingen») og utlegg på reise uten prosjekt i gruppen «Uten prosjekt». Telefonen fører fravær i prosjektkortets fraværskort; dagskortet viser fravær bare som lesing. 🔴 Ikke bygget (S8, Kenneth 2026-12-04, [vedtak-timer-web.md](vedtak-timer-web.md) § Dagskort-modus pkt 6): telefonens dagskort skal kunne føre fravær, ikke bare vise det (D1-F). «Uten prosjekt» brukes ellers ikke på telefonen. | `P:1122-1135, 7036-7225, 7851-8026`; `PK/FravaerKortModal.tsx:201-297`; `M/app/timer/[id].tsx:1315-1332`; `M/src/utils/utenProsjektSynk.ts:6-43` |
| **MP18** | **Merker.** PC i prosjektkort-modus viser «returnert», «attestert», «Korrigert av», «Lagt til av», «Delt av» og «Korrigert av» på dagen, og lenken «Slettet og korrigert». **Telefonen (M2, ✅ `580a8e6c`)** viser linjas status og «Korrigert av» pr. linje i begge moduser, fra siste synk; pull-svaret bærer det. **Mangler på telefonen:** status i kortets hode, «Delt av», «Lagt til av», lenken «Slettet og korrigert» og merkene i dagslista. | `C/KorrigertMerke.tsx:98-195`; `apps/web/src/app/dashbord/timer/mine/page.tsx:310-315`; `M/src/components/timer-detalj/LinjeStatus.tsx`; `M/src/utils/radStatus.ts` |
| **MP19** | **Slett.** PC viser først hva som blir slettet (`slettOversikt`, `slettKortOversikt`). Telefonen spør med en bekreftelse uten oversikt. En returnert dag kan ikke slettes: serveren tillater bare utkast (`SLETT_BARE_UTKAST`, S1 `0108e767`), men telefonen viser knappen også på returnert dag (`slettSedel` i `M/app/timer/[id].tsx`, `prosjektkort.tsx`), og den feiler alltid. I dagskort-modus slettes en kladd uten at serveren får beskjed, mens prosjektkort-veien legger en slettemarkør. | `D:7337, 7364, 7379`; `C/SlettDagModal.tsx:39, 43`; `PK/kortRadFlytt.ts:539-604`; `M/app/timer/[id].tsx:860-881`; `PK/useProsjektkortSedel.ts:687-720` |
| **MP20** | **Retur og gjenåpning.** Web viser gult banner og «Send på nytt» når attestanten har skrevet en kommentar; telefonen viser banneret på hver returnert dag. Begge gjenåpner en sendt dag med `gjenaapneDagsseddel`; telefonen trenger nett. Web gråer ut «Gjenåpne» når dagen har en attestert linje (`timer.gjenaapne.laastAttestert`); telefonen sier fra først etter kallet. | `P:1920-1933`, `P:802-805`; `M/app/timer/[id]/prosjektkort.tsx:147-163`; `M/src/components/timer-detalj/GjenaapneKnapp.tsx`; `D:7253` |
| **MP21** | **Attestering på telefonen** er en egen, enklere flate: flat liste, kryss av linjer, «Attester» eller «Returner valgte». Ingen kort, ingen retting, ingen uke. Ikke med i denne planen. | `M/src/components/timer-attestering/AttesteringDetaljMobil.tsx:49-52, 72-91` |
| **MP22** | **Krever nett på telefonen:** gjenåpne sendt dag · slette returnert dag · endre, slette og flytte vare som er sendt · sammenligningen ved konflikt · miniatyr av opplastet vedlegg · hele attesteringen. | `PK/useProsjektkortSedel.ts:196-208, 698-705`; `PK/kortRadFlytt.ts:549, 659`; `TD/TilleggSeksjon.tsx:353` |

### 2.5 GPS-veien

| Nr. | Funn | Kode |
|---|---|---|
| **MG1** | Telefonen har ingen posisjon i bakgrunnen. «Start dag» lagrer en arbeidsdag og et besøk lokalt. «Ankommet»-banneret og «Bytt byggeplass» lagrer nye besøk. Ingenting av dette sendes til serveren. | `M/app.json:25-28`; `M/src/services/arbeidsdagBesok.ts:60-93, 252-320`; `M/src/db/schema.ts:451-494` |
| **MG2** | Forslaget i «Bekreft dagen» har **ett prosjekt** (byggeplassen dagen sluttet på, ellers appens valgte prosjekt), **én byggeplass** og **én aktivitet** («Anleggsarbeid») for hele dagen. Besøkene brukes ikke i utregningen (søk `besok` i `dagsforslag.ts`, `dagsforslagAnvend.ts`, `kortIdForslag.ts` og `dagsforslagInput.ts`: 0 treff); de vises bare som «målt ankomst». | `M/src/utils/dagsforslag.ts:1168-1183, 1388-1394`; `M/src/services/dagsforslagInput.ts:192-203`; `BD:659-662` |
| **MG3** | Hver arbeidslinje i forslaget får kort-id fra prosjekt og byggeplass (underprosjektet er alltid tomt i forslaget), den samme id-en ved hver omregning. Reisen får ingen. | `M/src/utils/kortIdForslag.ts:40-57, 114-116`; `dagsforslag.ts:1506-1511` |
| **MG4** | Linjene oppstår først når arbeideren trykker «Bekreft og lagre». Dagen blir en kladd som sendes til serveren ved neste synk, og arbeideren sender den til attestering etterpå som en vanlig dag. «Slutt dag» alene skriver ingenting. | `BD:1015`; `bekreftDag.ts:289-326`; `M/src/utils/dagsforslagAnvend.ts:194-303`; `M/src/services/sluttDag.ts:26, 42-59` |
| **MG5** | Arbeidslinja arver dagens byggeplass (fra «Start dag»). Reiselinja bærer byggeplassen den reiste til. Serveren legger reisen i jobbens kort bare når de to er like. **ANTATT, ikke kjørt:** er de ulike, blir reisen en egen registrering på serveren. | `dagsforslag.ts:1386-1394, 1928-1949, 1978-1995`; `dagsforslagAnvend.ts:235, 270`; `SK/reiseKort.ts:112-141` |
| **MG6** | **Eksisterende rader.** Tre migreringer har fylt kort-id på alle rader som fantes: arbeid, maskin, tillegg og utlegg 16.11, reise 20.11 og 21.11. De skiller ikke på kanal, så GPS-rader er med. Om de er kjørt i prod, er ikke målt (Kenneth kjører migreringer). | `packages/db-timer/prisma/migrations/20261116120000_kortid_fravaer_normtak`, `20261120120000_w12_reise_kortid`, `20261121120000_w15c_reise_kort` |
| **MG7** | Attesteringen henter flate rader og grupperer dem på kort-id i nettleseren, uansett kanal. En GPS-dag vises derfor som kort i A1–A4b i dag. | `D:7867-8149`; `attestering-tabell.ts:347, 553-559`; `SK/kortGruppering.ts:113-158` |
| **MG8** | Attestanten ser ikke på en arbeidslinje at tiden kommer fra GPS-dagen: linja har `tidKilde: null`, og feltet `autoGenerert` sendes aldri. Reiselinja har merke («utledet», kilde og retning). Dagen har merke når slutten er satt av systemet. | `dagsforslag.ts:1947`; `M/src/db/schema.ts:103-106`; `apps/web/src/components/attestering/ReiseRadMerke.tsx:97-104`; `C/AttesteringDetalj.tsx:274-321` |
| **MG9** | **Besøket** har byggeplass, byggeplassens prosjekt, ankomst, avreise og kilde. Det har ikke underprosjekt og ikke aktivitet. Ved «Bytt byggeplass» velger arbeideren bare byggeplass; prosjektet følger byggeplassen. Når et nytt besøk lagres, får det forrige avreise = det nyes ankomst. To besøk etter hverandre kan ikke ha samme byggeplass, men A → B → A gir tre besøk. | `M/src/db/schema.ts:482-494`; `arbeidsdagBesok.ts:72-76, 85, 257, 333`; `M/src/components/AnkommetHvorModal.tsx:78-91` |
| **MG10** | **«Del til eget kort» deler bare på klokkeslett.** Det nye kortet får ny id, egen beskrivelse og kan få eget underprosjekt. Prosjekt, byggeplass og aktivitet kopieres og kan ikke endres pr. kort (søk `prosjektPerKort\|byggeplassPerKort\|aktivitetPerKort` i `apps/mobile`: 0 treff). | `TD/DelKortModal.tsx:33, 41-55`; `kortIdForslag.ts:82-107, 125-131`; `BD:598-606, 1576, 1585-1587` |
| **MG11** | **Maskin og varer i «Bekreft dagen» føres pr. kort.** Hvert kort har sin egen seksjon med «+ Maskin» og «+ Varer», og linjene kobles til kortets arbeidslinje og får kortets id. | `BD:1630-1648`; `M/src/utils/tilleggPaaKort.ts:100-116`; `dagsforslagAnvend.ts:305-314, 475-533`; `kortIdNormalisering.ts:124-128` |
| **MG12** | **Tillegg og utlegg i «Bekreft dagen»** føres i en egen seksjon for hele dagen. Har dagen flere kort, velger arbeideren kort pr. linje; forhåndsvalgt er kortet med flest timer på prosjektet. | `BD:1807-1819`; `TD/BekreftDagLonnUtlegg.tsx:62, 68-93`; `M/src/utils/beskrivelseKort.ts:236-257`; `M/src/utils/lonnUtleggKort.ts:46-58` |
| **MG13** | **Forslaget gjenbruker et kort som alt står på dagen** med samme prosjekt og byggeplass. **ANTATT, ikke kjørt:** har arbeideren ført et kort for hånd tidligere samme dag på samme sted og uten underprosjekt, skrives GPS-linjene inn i det kortet, også når aktiviteten er en annen. Det bryter med at registreringer aldri slås sammen. | `kortIdForslag.ts:54-55`; `dagsforslagInput.ts:431-447`; `dagsforslag.ts:271-275`; `dagsforslagAnvend.ts:169-189` |
| **MG14** | **Forflytning mellom byggeplasser** har ingen linje i forslaget (bare tur og retur). Mellom-raden er spesifisert i L4-B og L4-C og ikke bygget. | `dagsforslag.ts:307`; `timer-gps-lag3-4-spec.md:466-471` |

### 2.6 «Start dag» og dagen lagret på telefonen

| Nr. | Funn | Kode |
|---|---|---|
| **MS1** | **«Start dag» spør bare når noe mangler.** Har arbeideren ikke oppmøtested, spør kortet «Hvor møter du vanligvis?» før dagen starter. Er dagens dato alt sendt, spør «Start dag» om sedelen skal gjenåpnes først ([Gjenåpne sedelen] / [Start likevel] / [Avbryt], R33-P). Ellers er det ett trykk. | `M/src/components/StartSluttDagKort.tsx:205-239`; `M/src/hooks/useArbeidsdag.ts` (`sjekkSendtDatoVedStart`); `M/src/utils/sendtDag.ts` |
| **MS2** | **Én posisjon i forgrunnen.** «Start dag» tar én GPS-posisjon, finner oppmøtested eller byggeplass ved geofence og lagrer arbeidsdagen og besøk 1 lokalt. Dagsnormen hentes på forhånd. | `M/src/hooks/useArbeidsdag.ts:157-221` |
| **MS3** | **«Ankommet» og «Bytt byggeplass».** Posisjonen måles i forgrunnen når skjermen vises, høyst hvert 10. minutt. Banneret «Ankommet …» lagrer nytt besøk på «Ja»; «Nei» demper det i 30 minutter. «Bytt byggeplass» lagrer nytt besøk for hånd. | `StartSluttDagKort.tsx:74-104, 123-145`; `M/src/services/arbeidsdagBesok.ts:26-31, 233-266` |
| **MS4** | **Lokalt lagres bare arbeidsdagen og besøkene.** Det finnes ingen tabell for GPS-punkter. Arbeidsdagen og besøkene sendes aldri til serveren. | `M/src/db/schema.ts:457-500`; `arbeidsdagBesok.ts:10` |
| **MS5** | **Ingen posisjon i bakgrunnen.** Appen har ikke bakgrunnstillatelse og ingen bakgrunnsoppgave. | `M/app.json:25-29` |
| **MS6** | **«Slutt dag» skriver ingen timer.** Den setter slutten på arbeidsdagen og åpner «Bekreft dagen». En glemt dag får beregnet slutt ved midnatt. | `StartSluttDagKort.tsx:153-196`; `M/src/services/sluttDag.ts:28-59` |
| **MS7** | **Forslaget bruker bare start og slutt.** Besøkene vises som «målt ankomst». Utkastet lagres lokalt (`prosjektkort_utkast_local`) 2 sekunder etter siste endring, så det overlever at appen lukkes. | `M/src/services/dagsforslagInput.ts:165-200`; `BD:156-159, 181, 656-659, 1543` |
| **MS8** | **«Bekreft og lagre»** kontrollerer dagen, skriver linjene som kladd og setter arbeidsdagen til avsluttet. En dag som er sendt eller godkjent, røres ikke; skjermen tilbyr da [Gjenåpne og lagre timene], og nekter serveren, velger arbeideren [Vent på retur] eller [Avslutt uten timer] (R33-P). Linjene når serveren ved neste synk; arbeidsdagen gjør det ikke. | `BD:951-1011`; `M/src/utils/bekreftDag.ts:225-326`; `dagsforslagAnvend.ts:191-305` |
| **MS9** | **En GPS-dag koster minst fem trykk:** «Start dag», «Slutt dag», «Bekreft og lagre», åpne dagen, «Send». Det finnes ingen «kopier forrige dag» og ingen «Bekreft og send». | `StartSluttDagKort.tsx`; `BD:1015`; `M/app/timer/[id].tsx:790` |

### 2.7 PSI og innsjekk

| Nr. | Funn | Kode |
|---|---|---|
| **PS1** | **PSI krever nett.** Telefonen henter og signerer PSI direkte mot serveren; ingenting lagres lokalt. | `M/app/psi/[psiId].tsx:76-93`; `apps/api/src/routes/psi.ts:450-536` |
| **PS2** | **Feil: Hjem viser aldri PSI og innsjekk.** Hjem leser `m.active` og `m.moduleSlug`. Serveren sender rå `projectModule`-rader med feltet `status`. `erPsiAktiv` er derfor alltid usann, og det samme gjelder 3D-flagget på linje 153. Lest, ikke kjørt. | `M/app/(tabs)/hjem.tsx:150-159, 381, 469`; `apps/api/src/routes/modul.ts:41-49`; `packages/db/prisma/schema.prisma:1881` |
| **PS3** | **Ingen QR.** Kilden `qr` finnes på serveren, men telefonen har ingen skanner for innsjekk. | `apps/api/src/routes/mannskap.ts:25` |
| **PS4** | **§ 15-innsjekk er en knapp, med nett.** Kilden er «app», posisjonen kontrolleres ikke, og tiden er serverens klokke. En åpen innsjekk lukkes etter 12 timer. Kildene `geofence` og `manuell` finnes på serveren. | `M/src/components/MannskapInnsjekkKort.tsx:9-35`; `mannskap.ts:25, 171-222` |
| **PS5** | **Tilstedeværelse er ikke koblet til timer.** Innsjekken brukes ikke i dagsforslaget, og besøkene brukes ikke i innsjekken. Tilstedeværelse ≠ lønnstid. | `arbeidsdagBesok.ts:11-12`; `M/src/utils/maaltArbeidstid.ts:16` |
| **PS6** | **Byggeplasskonteksten** velger det nyeste av PSI-innsjekk og GPS-besøk. | `M/src/kontekst/ByggeplassKontekst.tsx:295-351` |
| **PS7** | **Geofence håndheves aldri** for PSI. Utredningen er parkert (2026-07-15); [timer-geofence-avreise-ankomst-spec.md](timer-geofence-avreise-ankomst-spec.md) er utkast med B1–B10 åpne. | Søk `geofence` i `apps/mobile/src/services`: bare oppslag ved «Start dag» og «Ankommet» |

### 2.8 Dagskort-modus på telefonen

| Nr. | Funn | Kode |
|---|---|---|
| **MD1** | **Én gruppe pr. prosjekt.** Modusen velges av firmaets innstilling. Gruppen viser timer, maskin, tillegg og utlegg; varer vises bare. | `M/app/timer/[id].tsx:608-613`; `TD/ProsjektGruppe.tsx:212-230, 363, 387` |
| **MD2** | **«+» åpner timeradvinduet med forvalg:** prosjekt (innlogget prosjekt, ellers det eneste, ellers liste med GPS-forslag øverst), lønnsart og aktivitet sist brukt på prosjektet, fra = seneste til, til = firmaets slutt. | `M/src/components/DagsseddelListe.tsx:124-140`; `M/src/services/nyTimerRad.ts:44-86, 168-195`; `M/src/utils/nyRadTider.ts:11-24` |
| **MD3** | **Ingen «+ Reise»** i dagskort-modus. Reise føres bare i prosjektkort-modus og i «Bekreft dagen». Web har «+ Reise», også uten prosjekt. | `PK/DagSeksjon.tsx:172, 227`; `BD:1765` |
| **MD4** | **Ingen vareføring** i dagskort-modus (MP13). Web har «+ Vare» koblet til timerad. | `TD/ProsjektGruppe.tsx:230` |
| **MD5** | **Tillegg og utlegg uten timerad-velger og uten «Føres mot».** Utlegg krever kvitteringsbilde (MP14). | `TD/TilleggSeksjon.tsx`; `TD/UtleggSeksjon.tsx:56` |
| **MD6** | **Fravær bare i prosjektkort-modus.** Dagskortet viser fravær som lesing. 🔴 Ikke bygget (S8, Kenneth 2026-12-04: «Fravær kan føres i Bekreft dag i begge moduser, og dagskortet bør da få det samme»): dagskortet skal kunne føre fravær (D1-F). | `M/app/timer/[id].tsx:1315-1332` |
| **MD7** | **Ingen føring uten prosjekt** (reise, tillegg, utlegg). Web har gruppen «Uten prosjekt» (MP17). | `M/src/utils/utenProsjektSynk.ts:6-43` |
| **MD8** | **Overtid deles automatisk ved «Lagre»** i dagskort-modus; prosjektkort-modus viser bare forslaget (V21). Pausen avgjøres pr. rad. | `TD/TimerSeksjon.tsx:560-570, 1155-1180, 1710-1714` |
| **MD9** | **✂-splitten** deler en rad i N deler i begge modusene (MP15). | `TD/SplittRadModal.tsx:399, 451-470, 795-870` |

### 2.9 Gjenbruk fra web og `packages/shared`

| Nr. | Funn | Kode |
|---|---|---|
| **GJ1** | **Delt og brukt av telefonen:** `grupperPaaKort`, maskinkobling, `klassifiserManuellReise`/`finnDagsramme`, `velgReiseKort`, `foreslaOvertidSplitt`/`tidEndretForOvertid`, pauseberegning, `lesTimerModus`, kort-id, `beregnDelOppFordeling`/`reiserForDelOpp`. | `packages/shared/src/utils/` |
| **GJ2** | **Delt, men bare brukt av web:** `jobbTid`, `sisteTimerad`, `delMengde`, `tilleggProsjektkrav`, `returSedel`, deler av `reiseManuell` (`finnKantFlytt`, `startEtterSluttIJobb`, `annetStedTekst`, `kontorReiseRute`), `egetReiseKort`/`b33Prosjekt`, `vurderOvertidSplitt`, `vareTimerader`. Telefonen kan ta dem i bruk uten flytting. | `packages/shared/src/utils/` |
| **GJ3** | **`splittPause.ts`** er delt. `fordelPauseVedSplitt` brukes bare av API-et; `timerForSplittDeler` har ingen kaller. | `packages/shared/src/utils/splittPause.ts` |
| **GJ4** | **Tallformat er ikke delt.** Web har `lib/tallformat.ts` (desimalregelen); telefonen har sin egen `formatKortTall`. ✅ S0 `c9fdb637`: flyttet til `packages/shared/src/utils/tallformat.ts`; telefonen bruker det fra F4 (2026-12-04) via `apps/mobile/src/lib/tallformat.ts`; `formatKortTall` er fjernet. | `apps/web/src/lib/tallformat.ts:27-47`; `M/src/lib/prosjektkortMobil.ts:135-139` |
| **GJ5** | **Forvalg er ikke delt.** Web: `registrerTimer.ts`, `jobbSkjema.ts`, `timerByggeplass.ts`. Telefon: `nyTimerRad.ts`, `nyRadTider.ts`, `manuellDag.ts`. Reglene er like i hovedsak, men skrevet to ganger. ✅ S0 `c9fdb637`: flyttet til `packages/shared/src/utils/timerForvalg.ts` og `timerByggeplass.ts`; telefonen bruker det ennå ikke (M4/D1). | `apps/web/src/lib/registrerTimer.ts:73-134`; `apps/web/src/lib/jobbSkjema.ts:40-64`; `M/src/services/nyTimerRad.ts` |
| **GJ6** | **Overtidsdeling og matpause** ved lagring ligger på hver flate (web og server i PC-veien, telefonen i `TimerSeksjon`). Bare forslaget er delt (GJ1). | `D:4104-4153, 8082-8129`; `TD/TimerSeksjon.tsx:560-570` |
| **GJ7** | **Kortmalen kan ikke deles som komponent.** `KortMal.tsx` er DOM. Det som kan flyttes, er dataene: `KORT_RADER`, i18n-kartet, `rader47For` (`P:2829`) og den rene `fordelPaaTimerad.ts:36-105`. ✅ S0 `c9fdb637`: flyttet til `packages/shared/src/utils/kortMal.ts` og `fordelPaaTimerad.ts`; telefonen bruker det ennå ikke (M4/D1). | `C/kort/KortMal.tsx`; `P:2829` |

### 2.10 Uten nett

| Nr. | Funn | Kode |
|---|---|---|
| **UN1** | **Timer føres lokalt** i SQLite og synkes ved innlogging, når nettet kommer tilbake og hvert 30. sekund. Synken sender høyst 100 rader pr. kall pr. firma og henter endringer etterpå. | `M/src/db/schema.ts:39, 86-389`; `M/src/providers/TimerSyncProvider.tsx:83, 258-289`; `M/src/services/timerSync.ts:905-1099, 1224` |
| **UN2** | **«Send» settes lokalt** og når serveren med synken; det finnes ikke noe eget `send`-kall fra telefonen. Konflikt med PC håndteres pr. rad. | `M/app/timer/[id].tsx:790`; `PK/useProsjektkortSedel.ts:659`; `timerSync.ts:618-690, 752` |
| **UN3** | **Krever nett:** gjenåpne, sammenligning ved konflikt, endring av synket vare, innsjekk, PSI og attestering (MP22, PS1, PS4). | se MP22 |

## 3. Del M — eksempeldagen ført for hånd

Skisse: [`skisser-mobil-timeforing/b89-ny-dag.png`](skisser-mobil-timeforing/b89-ny-dag.png) (i dag øverst, etter
planen nederst; kilde `skisser-b89.html`, felles stil i `skisser.css`).

![Eksempeldagen ført for hånd på telefonen](skisser-mobil-timeforing/b89-ny-dag.png)

### 3.1 Steg for steg

| Steg | Web i dag | Telefon i dag | Telefon etter planen | Leveranse |
|---|---|---|---|---|
| **1. Ny dag, kort 1 åpnes** | Ett trykk. Dagen er lagret, og kort 1 står åpent med Skolegården, Parkveien 12, 07:00–15:00, pause 30, 7,5 t, standard lønnsart og «fra firmaets arbeidstid» (MW1–MW3) | «+» åpner «Bekreft dagen» med de samme verdiene, men ingenting er lagret (MP10, MK6) | Som web: ett trykk, dagen er lagret på telefonen, kort 1 står åpent med de samme verdiene og samme merke. Prosjektet er det som er valgt i appen; er ingen valgt, spør telefonen | **M4** (B89 ja) |
| **2. Kort 1: 4 timer** | Skriv 4 i Timer; Til blir 11:30 (MW5) | «Bekreft dagen» har ikke Timer-feltet; Til må settes til 11:30 (MK10) | Feltene Fra, Til, Pause og Timer, som web. 4 i Timer gir Til 11:30 | **M4** |
| **3. Kort 1: aktivitet Graving** | Under blyanten «Sted og aktivitet» (MW7) | I boksen «gjelder hele dagen» (MK6) | På timelinja, som web; ett kort kan ha linjer med ulik aktivitet (svar 2026-12-04 pkt 2) | **M4** |
| **4. Kort 1: «Hva gjorde du?»** | Felt i kortet, lagres når du går ut | Felt i skjemaet | Felt i kortet, lagres når du går ut | **M4** |
| **5. Kort 1: gravemaskin 3,0 t** | «+ Maskin» i kortet: utstyr og timer (MW6) | En maskinlinje i vinduet for timelinja (MK9) | «+ Maskin» i kortet: utstyr og timer, aldri fra–til. Sendes med kortets id | **M4**, **M3** |
| **6. Kort 1: drensrør 12 m** | «+ Vare» i kortet (MW6) | «+ Vare» under timelinja (MK8) | «+ Vare» i kortet. Lagres med kortets id | **M8** |
| **7. Kort 1: reise Tur** | «+ Reise» i kortet (MP5) | Seksjonen «Dagen» | «+ Reise» i kortet | **M3** (= w12m) |
| **8. Kort 2 åpnes** | «+ Registrer timer»: fra 11:30, til 15:00, pause 0, «fra slutten på forrige jobb». Lagres når Til er fylt (MW4) | «+ Nytt prosjektkort» → «Bekreft dagen» på nytt, fra 11:30 (MK6) | «+ Registrer timer» under kortene: fra 11:30, til 15:00, pause 0, samme merke. Ny kort-id, aldri sammenslått med kort 1 | **M4** |
| **9. Kort 2: underprosjekt E-014** | Knapper i kortet (MW7) | Brikker i «Bekreft dagen» (MG10) | Knapper i kortet | **M4** |
| **10. Kort 2: Steinlegging, 2,5 t, kantstein** | Som steg 2–6 | Som steg 2–6 | Som steg 2–6 | **M4**, **M8** |
| **11. Kort 2: smusstillegg 2,5 t** | «+ Tillegg/Utlegg» i kortet, med kortets id (MW6) | På kortskjermen, med kortets id (M8, ✅ `30025a60`; før: uten id, i varianten på kort 1, MK5) | «+ Tillegg/utlegg» i kortet. Lagres med kortets id | **M8** |
| **12. Kort 3: Torget, Asfaltering, 1,0 t** | «+ Registrer timer», velg prosjekt i kortet (MW4) | «+ Nytt prosjektkort», velg prosjekt i «Bekreft dagen» | «+ Registrer timer», velg prosjekt og byggeplass i kortet | **M4** |
| **13. Kort 3: vibroplate, parkering 85 kr, reise Retur** | Knappene i kort 3 | Maskin i linjevinduet, utlegg på kortskjermen, reise i «Dagen» | Knappene i kort 3 | **M4**, **M8**, **M3** |
| **14. Dagen sett under ett** | Tre kort. Hodet: prosjekt, byggeplass, underprosjekt. Ikke aktivitet (MW7) | Tre kort. Hodet: prosjekt, byggeplass, underprosjekt, «Tillegg 1». Ikke aktivitet (MK8) | Tre kort med alt i kortet. Dagens hode summerer kortene med én sumlinje som web (B92, B121 A) | **M4**, **AK1** |
| **15. Send dagen** | «Send dagen (7,5 t · reise 1,0 t)»; serveren kontrollerer (MP7) | «Send dagen»; bare appen kontrollerer | Samme knapp og tekst; serveren kontrollerer det samme som for PC | **M1** (B90 ja) |
| **16. Attestanten** | Tre kort, kostnaden under hvert kort (MK7) | Samme visning for en dag fra telefonen (MK7) | Uendret | — |

**Varianten** (kort 2 uten underprosjekt): web fører riktig, fordi kort 2 har egen id og web sender den med hver
linje. Telefonen la smusstillegget og en vare uten timelinje på kort 1 (MK5, målt 2026-12-02). M8 (✅ `30025a60`) sender kortets id også fra telefonen.

### 3.2 Resten av de manuelle funksjonene

| Funksjon | Web i dag | Telefon i dag | Avvik | Leveranse |
|---|---|---|---|---|
| **Timer-lista** | Periode og filtre, status, «Korrigert av», «Slettet og korrigert», kladd-påminnelse | Dagsliste med status, synk-merke, «Ikke bekreftet», kladd-påminnelse | Telefonen mangler «Korrigert av» | M2 |
| **Dagens ramme** | «Dagens ramme» med «Endre»; pausen utledes av linjene | Samme vindu fra sumkortet | Ingen | Uendret |
| **Del opp** | Serveren deler og kontrollerer; begge kortene vises | Lokal deling i samme kort (MP15) | Ulikt vindu og ulik kontroll | M5 |
| **Flytt jobb** | «Flytt til …» i kortet; hele jobben med alt i (MW8) | «Endre kort» og «Flytt raden»; «Flytt raden» tar ikke med tillegg og utlegg (MP16) | Ulike ord, og tillegg og utlegg kan bli stående igjen | M5 |
| **Fravær** | Ingen føring funnet (MP17) | Eget fraværskort | Telefonen har mer enn PC | Uendret. Meldt til web-planen |
| **Gjenåpne sendt dag** | «Gjenåpne» | «Gjenåpne», krever nett | Ingen | Uendret |
| **Slett linje, kort, dag** | Viser hva som blir slettet først | Bekreftelse uten oversikt (MP19) | Ingen oversikt på telefonen | M6 |
| **Retting etter retur** | Gult banner, «returnert» og «attestert» på kortet; hele dagen åpen etter retur (R33-L) | Gult banner for hele dagen, også uten kommentar; status pr. linje (M2); hele dagen åpen etter retur (R33-L) | Ingen status i kortets hode | M2 og R33-L levert; merket i hodet gjenstår (AK1, M4) |
| **Merker og varsler** | «Mangler beskrivelse», «returnert», «attestert», «Korrigert av», overlappvarsel, maskinførerbevis | «Mangler beskrivelse», overlappvarsel, maskinførerbevis, synk-merker | Mangler «returnert», «attestert», «Korrigert av» (MP18) | M2 (= w15gm) |
| **Overlapp PC ↔ telefon** | Banner; forslag fra telefonen kan velges | Konflikt-banner med sammenligning | Ingen | Uendret |
| **Varer uten nett** | — | Endre, slette og flytte en sendt vare krever nett (MP13) | Bryter «må virke uten nett» | M7 |

Dagskort-modus står i § 3.4.

### 3.3 Reglene serveren skal bruke for telefonen (B90 ja, alle fem)

*M1 (✅ `75007aa0`): «Etter M1» er kodet i `syncBatch` (`apps/api/src/routes/timer/dagsseddel.ts`): regel 1 `sjekkAldersgrense`,
regel 2 `kontrollerSending`, regel 3 `krevSynkFravaerInnenforTak` (erstatter F9=A, der synken lagret og ga et flagg),
regel 4 attestert tillegg og maskin speiles tilbake (`serverData.hoppetOverRader`), regel 5 `nullstillReturnerte`.
Stengt kort (B118, RETUR vilkår 3): `nyeLinjerPaaStengtKort` lar synken aldri legge en ny timer-, tillegg- eller maskinlinje
på et kort med attestert linje (som web `krevNyLinjeKortAapen`); linja meldes i `hoppetOver`/`hoppetOverRader`. Ny app speiler straks og sier fra (RETUR 2 D): en linje telefonen hadde
som ny (`paaServer` ikke satt, timer uten serverversjon) og serveren ikke har, gir dagen PC-ens melding
`timer.feil.harAttestertLinje` i det gule banneret på prosjektkortet; en linje slettet på PC (R8) gir ingen melding. Eldre app:
timer speiles straks (V19.9), tillegg og maskin forsvinner ved neste pull, uten tekst. Vare (RETUR 3): telefonens vare går via `vareforbruk.opprett` (`apps/api/src/routes/vareforbruk.ts`), som for eierens ikke-kladd-dag
regner kortet med `vareKortIdForSkriving` eller `nyVareKortId` (regel 3, `services/timer/kortId.ts`) og kaller `krevNyLinjeKortAapen`;
telefonen viser avvisningen i samme gule banner. Utlegg og linjer uten kort-id er ikke med.
Status til telefonen (SVAR RETUR 3): `attesterRader` bumper `DailySheet.updatedAt` også ved delvis attestering, så delta-pullen
(`updatedAt > sistSynk`) henter «Attestert». `returnerRader`, `gjenaapneRader` og alle rette-veiene («Korrigert av»/«Delt av»:
`utforRedigerSedelRader`, `flyttLinje`, `delJobb`, fordeling, `angreDelJobb`, `splittRad`) rørte sedelen fra før.
Statusovergangen sjekkes mot `DAGSSEDDEL_OVERGANGER` (`packages/shared/src/utils/timerStatus.ts`) i `send`, synken,
`gjenaapneDagsseddel` og telefonens «Send dagen». Avvist svar har `serverStatus`, og telefonen setter dagen tilbake dit.
Test: `apps/api/src/routes/timer/m2-m1-synk-regler.test.ts`, `fravaer-normtak.integration.test.ts` § M1 og
`m2-synk.integration.test.ts` (skrevet, ikke kjørt mot full database). Telefon i dag-kolonnen under beskriver tilstanden før M1.*

| Regel | PC i dag | Telefon i dag | Etter M1 |
|---|---|---|---|
| 1. Dagen er eldre enn firmaets grense for etterføring | Stoppes | Lagres | Synken avviser dagen |
| 2. Sending uten arbeidslinje eller uten «Hva gjorde du?» | Serveren stopper | Bare appen stopper | Synken avviser sendingen |
| 3. Fravær over dagsnormen | Stoppes | Lagres, appen får et flagg | Synken avviser dagen |
| 4. Endring av en linje attestanten har attestert | Stengt: ingen blyant, og serveren avviser (MP8, W-B93) | Stengt (M2); synken skriver den aldri om (V0, M1) | ✅ Levert. For en returnert dag gjelder R33-L: retur åpner alle linjene (vedtak § Retur av dag pkt 2) |
| 5. Ny sending etter retur | Returnerte linjer settes til «venter»; attesterte beholdes | Linjene telefonen skriver, blir «venter» uansett; de den ikke skriver, beholder «returnert» (MP8, antatt) | Som `send`: returnerte linjer til «venter», attesterte beholdes |

En avvist dag står som kladd på telefonen med rødt banner «Avvist» og grunnen (banneret finnes,
`M/app/timer/[id].tsx:1096-1108`). Eldre app-versjoner får samme avvisning. En dag ført uten nett og synket etter
firmaets grense (regel 1) blir også avvist; lederen må da øke grensen eller føre dagen selv.

**Beskrivelse på telefonen (R33-T, Kenneth 2026-12-03: *«Ja -> vi har ikke definert dette tidligere»*).** Regel 2
over (serverens krav ved sending) er uendret. Rad-vinduets krav er rettet: før måtte hver arbeidsrad ha egen tekst
(Kenneth 2026-11-12); nå gjelder én tekst pr. arbeidsoppgave (`apps/mobile/src/utils/beskrivelseRegel.ts`):
- Arbeidsoppgaven er kombinasjonen prosjekt + *effektiv* byggeplass + underprosjekt den dagen. R33-S (Kontrollør,
  gate R33-B): kombinasjonen og den førende teksten kommer fra shared (`beskrivelseKombinasjon`, `forendeBeskrivelse`
  i `packages/shared/src/utils/prosjektkort.ts`, samme regel som serverens sperre) via `kombinasjonFor`,
  `forendeForValg` og `kombinasjonEndret`. En rad uten egen byggeplass har sedelens når den hører til radens
  prosjekt — så en ny rad på sedelens byggeplass arver fra en rad som arver den. Erstattede rader teller ikke.
- Beskrivelse kreves på første timerad i en ny kombinasjon uten tekst den dagen (`kreverBeskrivelse`, kalt i
  `lagre()` i `TimerSeksjon.tsx`).
- Første tekst i kombinasjonen er førende (`forendeForValg`): nye rader arver den, feltet er valgfritt og viser
  den førende teksten som plassholder. En rad kan ha egen tekst.
- Ikke krav når bare tiden endres på en lagret rad. Aldri for maskin eller reise.
- Send-sperren på prosjektkortet sperrer bare et kort der ingen arbeidsrad har tekst (`jobberUtenBeskrivelse` i
  `beskrivelseRegel.ts`, kalt i `ProsjektkortDagsoversikt.tsx`; kortets merke bruker samme resultat). Telefonen bruker
  webens og serverens regel, shared `jobberSomManglerBeskrivelse` (F1–F6, Kenneth «følg web», 2026-12-04): et kort
  uten tekst passerer når en arbeidsrad i samme kombinasjon har tekst, også i et *senere* kort. Reise teller ikke
  som tekst. R33-S-regelen «bare tidligere kort» er erstattet.
- K5 er endret samtidig (kort-id-spec § 5.5): radens egen tekst bevares.
- Bekreft dag arver fra rader som alt er lagret på datoen (RETUR R33-T, simulator: et nytt kort i en kombinasjon med
  lagret «Dv» ble sperret). `hentLagredeArbeidsrader` (`apps/mobile/src/services/lagredeBeskrivelser.ts`) leser
  dagens arbeidsrader; `arvetKortBeskrivelse` gir den førende teksten pr. kort, og `medArvetBeskrivelse` fyller tomme
  kort før sperren og skrivingen i `app/timer/bekreft-dag.tsx`. Teksten vises som plassholder.
- Kort i samme forslag arver av hverandre (R33-A, Kenneth 2026-12-03: *«Ja, arv»* — *«dersom vi er i samme
  underprosjekt -> første beskrivelse er førende, arbeider fyller ut frivillig ved behov»*). `arvIForslag` gir hvert
  kort uten egen tekst kombinasjonens førende tekst fra shared `forendeBeskrivelse` (via `forendeForValg`): første
  kort i forslaget med tekst i samme kombinasjon, også et *senere* kort — et tomt kort 1 dekkes av kort 2s tekst og
  sperres ikke (vedtak § Beskrivelse pkt 2, RETUR F1–F6 pkt 1). Gjelder også etter «Del til eget kort». Lagrede
  rader på datoen går foran. Bekreft dag og «Nytt prosjektkort» (manuell modus) går gjennom samme skjerm. Den arvede
  teksten skrives på kortets rader, så serverens `jobberSomManglerBeskrivelse` er oppfylt. Kortenes og de lagrede radenes byggeplass er løst
  som kortets identitet (`radens ?? dagens`, `kortMedArbeid`); det gir samme likhet som serverens effektive byggeplass.
- **Vedtatt 2026-12-04, ikke bygget** ([vedtak-timer-web.md](vedtak-timer-web.md) § Beskrivelse på timeraden):
  - Beskrivelse kreves i begge moduser, på web og telefon. Telefonen krever alt i begge (`kreverBeskrivelse`); web og
    server krever i dag bare i prosjektkort-modus. Web-endringen er leveransen W-BESK (§ 6), verifisert av Kenneth i
    testpanelet.
  - Tomt kort 1: telefonen følger web. En senere tekst i samme kombinasjon dekker kort 1 (pkt 2, Kenneth «følg web»).
    Telefonens sperre bruker nå shared `jobberSomManglerBeskrivelse` (inne i `jobberUtenBeskrivelse`) og Bekreft dag
    shared `forendeBeskrivelse` (inne i `arvIForslag`); regelen «bare kort *etter* tekstkortet arver» er gått ut. Leveranse: M4 (F1–F6-ordren).

### 3.4 Dagskort-modus — samme føring som web (D1)

Kenneth 2026-12-02: *«2 varianter må støttes … ->prosjektkort ->dagskort»*. Telefonens dagskort skal føre det samme
som webens dagskort, med de samme vinduene (§ 9) og kortmalens rader.

| Funksjon | Web, dagskort | Telefon, dagskort i dag | Etter | Leveranse |
|---|---|---|---|---|
| **Ny rad** | «+» i prosjektgruppen; forvalg fra forrige rad | «+» med forvalg (MD2); lønnsart er firmastandard, aktivitet fra forrige rad (R33-T, Kenneth 2026-12-03) | Samme forvalg fra shared (S0) | S0 |
| **Reise** | «+ Reise», også uten prosjekt | Finnes ikke (MD3) | «+ Reise» i gruppen og i «Uten prosjekt» | D1 |
| **Vare** | «+ Vare» koblet til timerad | Bare lesing (MD4) | «+ Vare» med timerad-velger, lokalt | D1 |
| **Tillegg** | Timerad-velger, «Føres mot», «Ingen» uten prosjekt | Uten velger (MD5) | Velger og «Føres mot» med `tilleggProsjektkrav` (GJ2) | D1 |
| **Utlegg** | Timerad-velger; utlegg på reise uten prosjekt; «mangler kvittering» | Uten velger; kvittering påkrevd (MD5) | Velger; kvittering påkrevd på telefonen (B95 ja) | D1 |
| **Uten prosjekt** | Egen gruppe | Finnes ikke (MD7) | Egen gruppe | D1 |
| **Fravær** | Ikke på PC (MP17) | Bare lesing (MD6) | Føres som i prosjektkort-modus (S8) | D1-F |
| **Overtid** | Klienten deler med to kall (AV3) | Deler ved «Lagre» (MD8) | Uendret i D1. AV3 er en serversak | — |
| **Del opp** | Kortene A og B | ✂-splitt (MD9) | Kortene A og B (§ 9.6) | M5 |
| **Tall** | Desimalregelen (`tallformat.ts`) | Egen formatering (GJ4) | Felles regel fra shared (B117 ja) | S0 |
| **Attestert linje** | Stengt (W-B93) | Stengt (M2 S3 `e1c4ba61`) | — | ✅ M2, M1 |
| **Ny rad, nytt kort** | Ny rad uten kort-id slås sammen med eldste kort med samme prosjekt, byggeplass og underprosjekt (AV4) | Det samme lokalt (`sikreLokalKortId`) | Hver ny rad får eget kort (B116 nei) | W-B116, D1 |

**Ikke med i D1:** fravær på PC, serverdelen av «ny rad, nytt kort» (W-B116), og overtid på serveren
(AV3).

## 4. Del G — eksempeldagen som GPS-dag

Skisse: [`skisser-mobil-timeforing/gps-dag.png`](skisser-mobil-timeforing/gps-dag.png) (i dag øverst, etter planen
nederst; kilde `skisser-gps.html`).

![Eksempeldagen som GPS-dag](skisser-mobil-timeforing/gps-dag.png)

### 4.1 Hva som skjer i dag

Arbeideren har to besøk på telefonen: Parkveien 12 kl. 07:00–14:00 og Storgata 3 kl. 14:00–15:00 (MG9). «Bekreft
dagen» viser likevel **ett kort**: hele dagen 07:00–15:00 på **ett prosjekt** (Torget, der dagen sluttet) med **én
aktivitet**, «Anleggsarbeid» (MG2). For å få eksempeldagen må arbeideren:

1. Bytte prosjektet for hele dagen til Skolegården og trykke «Del til eget kort» to ganger (kl. 11:30 og 14:00). De
   nye kortene får samme prosjekt, byggeplass og aktivitet (MG10).
2. Velge underprosjekt E-014 på kort 2. Det går.
3. Føre maskin og varer i hvert korts seksjon. Det går, og de får kortets id (MG11).
4. Føre smusstillegget og parkeringen i seksjonen for hele dagen og velge kort pr. linje. Forhåndsvalget er kortet
   med flest timer, altså kort 1 (MG12).
5. **Det som ikke går:** dagen har ett prosjekt, så kort 3 kan ikke settes på Torget når resten står på Skolegården,
   og kort 1 og 2 kan ikke få hver sin aktivitet. Det må rettes etter «Bekreft og lagre», linje for linje, i
   dagsoversikten.

GPS-dagen lager altså kort (MG3, MG7), men ikke kortene arbeideren faktisk jobbet på.

### 4.2 Besøk, kort og aktivitet — avklaringen

- **Et besøk er en byggeplass i et tidsrom.** Prosjektet følger byggeplassen. Telefonen vet ikke underprosjektet og
  ikke aktiviteten (MG9); det vet bare arbeideren.
- **Forslaget lager ett kort pr. besøk** (G2). Kortet får besøkets prosjekt, byggeplass og tid. Underprosjektet er
  tomt, og aktiviteten er forhåndsvalgt som på web («Anleggsarbeid»). Arbeideren retter begge i kortet.
- **To besøk på samme prosjekt** (to byggeplasser på Skolegården, eller A → B → A) blir to kort, hvert med sin
  aktivitet. De slås aldri sammen.
- **To jobber i samme besøk** (kort 1 og 2 i eksempelet: samme byggeplass, ulik aktivitet og ulikt underprosjekt)
  kan ikke telefonen se. Arbeideren deler kortet med «Del til eget kort» på klokkeslettet, og det nye kortet får
  egne felt for underprosjekt og aktivitet.
- **Et kort fra GPS-dagen gjenbruker aldri et kort som alt står på dagen** (MG13 rettes i G2). Hvert besøk får sin
  egen kort-id.

### 4.3 Eksempeldagen etter planen

1. «Slutt dag» åpner «Bekreft dagen» med **to kort**: A = Skolegården · Parkveien 12 · 07:00–14:00, pause 30 = 6,5 t,
   og B = Torget · Storgata 3 · 14:00–15:00 = 1,0 t. Hvert kort er det samme skjemaet som i § 3 (M4): hode med
   prosjekt, byggeplass, underprosjekt og aktivitet, feltene Fra, Til, Pause og Timer, lønnsart, «Hva gjorde du?»
   og knappene «+ Maskin», «+ Vare» og «+ Tillegg/utlegg». Reisen står i kortet (G1): Tur i kort A, Retur i kort B.
2. Arbeideren trykker «Del til eget kort» på kort A og velger 11:30. Kort A blir 07:00–11:30 (4,0 t), og det nye
   kortet 11:30–14:00 (2,5 t) står åpent med underprosjekt og aktivitet å velge. Han velger E-014 og Steinlegging.
3. Han setter aktiviteten Graving på kort 1 og Asfaltering på kort 3, skriver «Hva gjorde du?» i hvert kort og fører
   gravemaskin og drensrør i kort 1, kantstein og smusstillegg i kort 2, vibroplate og parkering i kort 3.
4. «Bekreft og lagre» skriver de tre kortene. Dagen ser ut som i § 3 steg 14 og sendes med samme knapp.
5. Attestanten ser tre kort med kostnaden under hvert, og merket for tid foreslått av telefonen (G3, B91 ja):
   «foreslått» på linjer der tiden står som telefonen foreslo, «rettet» der arbeideren har endret den.

Forflytningen mellom byggeplassene får ingen egen linje (MG14); tiden står i kortet arbeideren dro fra, og han kan
rette den.

### 4.4 Hvor kortet oppstår, og eksisterende rader

**Kortet oppstår på telefonen når arbeideren trykker «Bekreft og lagre», som i dag** (MG3, MG4). Serveren
kontrollerer kort-id-en når dagen synkes (MP4). Grunnen er premisset om at telefonen må virke uten nett.

Forkastet: å lage kortet på serveren ved «Start dag». Det krever nett eller en halvferdig linje uten til-tid, PC-veien
krever fra og til (MP6 b), og arbeidsdagen sendes ikke til serveren etter vedtak («GPS-loggen ligger bare på
telefonen», web-planen § 2).

**Eksisterende GPS-rader trenger ingenting.** De skilles ikke fra andre rader (MP1), fikk kort-id i utfyllingen
16.–21.11 (MG6) og grupperes som kort i attesteringen (MG7). Det som må bekreftes før G1 bestilles, er at de tre
migreringene er kjørt i prod.

### 4.5 Utenfor denne planen

- Det geofence-specen holder utenfor (§ 9 der): kontinuerlig sporing, automatisk «Start dag» og «Slutt dag»,
  leder-visning av hendelsene. Automatisk avreise og ankomst som *forslag* er med som G5 (B113 ja, § 6).
- En egen knapp for «ny jobb» underveis i dagen uten å bytte byggeplass. Delingen gjøres i «Bekreft dagen» (§ 4.2).
- Mellom-raden for forflytning (L4-B og L4-C, MG14).

### 4.6 GPS-dagen med få trykk (G4)

Kenneth 2026-12-02: *«lokal mellomlagring av dagen via gps, slik at bruker kan med få trykk registrere ny dag via
dagens "start dag"»*.

**I dag:** minst fem trykk, og ett kort for hele dagen (MS9, MG2).

**Etter G4, eksempeldagen med én byggeplass:**

| Trykk | Hva arbeideren gjør | Hva telefonen gjør, uten nett |
|---|---|---|
| 1 | «Start dag» | Én posisjon; arbeidsdag og besøk 1 lokalt (MS2) |
| — | (kjører til byggeplass B) | «Ankommet B?» ved neste visning; «Ja» = ett trykk pr. bytte (MS3) |
| 2 | «Slutt dag» | «Bekreft dagen» åpnes med ett kort pr. besøk (G2). Forvalg som web: firmaets standard lønnsart (`erStandardvalg`; web `standardLonnsartId` i `apps/web/src/app/dashbord/timer/[id]/page.tsx`) og dagens aktivitet, på ny dag «Anleggsarbeid» (`standardAktivitetId` i `packages/shared/src/utils/timerForvalg.ts`). Ikke «sist brukt på prosjektet» (svar 2026-12-04 pkt 5, Kenneth «ja, følg web»). Knappen «Samme som sist» fyller «Hva gjorde du?» (B112 ja) |
| 3 | «Bekreft og send» | Kontroll som i dag (MS8), og dagen står som sendt; den når serveren ved neste synk (B111 ja; serverens regler uendret) |

- **Utkastet** lagres lokalt mens dagen pågår og mens «Bekreft dagen» er åpen (MS7). Ingenting sendes før trykk 3.
- **Arbeidsdagen og besøkene** sendes fortsatt aldri (MS4); bare linjene gjør det.
- **Mangler noe** (beskrivelse, lønnsart, overlapp), stopper «Bekreft og send» med samme melding som i dag, og
  arbeideren retter i samme vindu.
- **Ikke med i G4:** posisjon i bakgrunnen (G5), PSI (P1), og at forslaget bruker posisjoner mellom besøkene.

### 4.7 PSI og innsjekk ved «Start dag» (P0, P1, P2)

- **P0 — feilen på Hjem (PS2).** Appen leser `status` i stedet for `active`. Da vises PSI-kortet og innsjekken der PSI
  er aktiv. Rettingen rører også 3D-flagget på samme linje.
- **P1 — PSI ved «Start dag» og «Ankommet»** (B114 ja). Når byggeplassen har PSI, viser kortet om arbeideren har
  signert. Har arbeideren signert, gjør samme trykk § 15-innsjekken med kilden `geofence`. Uten nett legges
  innsjekken i kø med telefonens tidspunkt. Serveren bruker i dag sin egen klokke (`mannskap.ts:217`), så P1 krever
  at `sjekkInn` tar imot tidspunktet. Mangler signaturen, åpner kortet PSI-en (krever nett, PS1).
- **Tilstedeværelse ≠ lønnstid** står (PS5). Innsjekken endrer ingen timer.
- **P2 — geofence håndheves** (PS7) ligger i BACKLOG til timer er ferdig (B115). Målt 2026-12-02: P2 deler ikke
  bygget med G5. Utredningen sender telefonens posisjon i det innsjekken skjer, mens appen er åpen, og serveren regner
  avstanden ([psi-geofence-handhevning-utredning.md](psi-geofence-handhevning-utredning.md) § (b)). Det bruker
  tillatelsen appen har (`requestForegroundPermissionsAsync`), ikke bakgrunn. P2 går derfor som OTA + server-deploy
  når den tas opp.
- **PSI trenger ikke noe nytt i bygget.** P0 og P1 er TypeScript. Er de levert før testbygg 1, er de med; ellers når
  de bygget som OTA. Arbeideren merker ingen forskjell (§ 6.1).

## 5. Spørsmål til Kenneth

### Besvart 2026-11-24

| Spørsmål | Svar | Ført inn |
|---|---|---|
| **B89** — ny dag og ny jobb på telefonen som på PC | **Ja.** Kortet er ikke tomt: telefonen fyller inn det samme som web (MW1–MW4) | § 3.1 steg 1 og 8; M4 |
| **B90** — serveren stopper telefonen på de samme reglene som PC-en | **Ja, alle fem** | § 3.3; M1. Regel 4 følger B93 ja (2026-12-02) |
| **B91** — merke for tid foreslått av telefonen og rettet av arbeideren | **Ja** | § 4.3 punkt 5; G3 |

**Lesning, ikke spørsmål — si fra hvis du mente noe annet:** «Jeg kan ikke føre på 4 timer» er lest som at du skal
kunne skrive 4 i et Timer-felt, og at Til da regnes ut. Slik gjør PC-en (MW5), og slik blir kortet på telefonen
(§ 3.1 steg 2). Fra og til lagres fortsatt på linja; PC-en krever det også. Mente du timer helt uten klokkeslett,
er det en ny regel for begge flater.

### B92 — Én aktivitet pr. kort, i kortets hode — **besvart 2026-12-02: ja; aktiviteten i hodet trukket 2026-12-04, summeringen står**

Kenneth: *«ja ->husk å summere kortene til dagens hode, gjelder både prosjektkort og dagskort visning»*. Gjelder
arbeiderens dag på PC og telefon og attestantens visning. Bilde: [`skisser-mobil-timeforing/b92-b93.png`](skisser-mobil-timeforing/b92-b93.png),
venstre halvdel (skissen viser spørsmålet, ikke summeringen).

![B92 og B93](skisser-mobil-timeforing/b92-b93.png)

- **I dag:** kortets hode viser prosjekt, byggeplass og underprosjekt. Aktiviteten står ikke i kortet: på PC ligger
  den under blyanten, på telefonen i vinduet for timelinja, og i attesteringen i en kolonne på timelinja. Et kort
  kan ha to arbeidslinjer med hver sin aktivitet. Maskin, varer, tillegg og utlegg har ikke aktivitet (MK2–MK4).
- **Vedtatt 2026-12-04:** aktiviteten velges pr. timelinje som på web i dag; ett kort kan ha linjer med ulik
  aktivitet. Aktivitet i kortets hode og at serveren avviser en linje med annen aktivitet, bygges ikke. Kenneth:
  «denne påstanden stemmer og skal beholdes» og «ok» på anbefalingen ([vedtak-timer-web.md](vedtak-timer-web.md) § Telefonplanen — svar 2026-12-04 pkt 2).
- **Vedtatt:** dagens hode summerer kortene, i prosjektkort- og dagskort-visning (B92, B121 A). Web: én sumlinje
  (`sumlinjeDag`, `packages/shared/src/utils/prosjektkort.ts`). Telefonen: «Sum i dag» nederst, arbeid + fravær
  (`dagSumTimer`; [mobil-timer-status.md](mobil-timer-status.md) § 2 rad 6).
- Leveransen er AK1 (§ 6) og rører bare telefonen.

### B93 — Attestert linje stengt for arbeideren, også på PC — **besvart 2026-12-02: ja** (for en returnert dag erstattet av R33-L 2026-12-03: retur åpner alle linjene)

> **Kenneth 2026-12-02, ordrett:** *«ja, B93 ja -> arbeideren må be attestant om å sende tilbake for redigering -> arbeider kan gjenåpne timerad som enda ikke er attestert, men sendt inn til attesteringskø»*

Gjelder arbeiderens egen dag med en eller flere linjer attestanten har attestert. Bilde: samme fil, høyre halvdel
(skissen viser spørsmålet, ikke svaret).

- **Vedtatt:** en attestert linje har ingen blyant og ingen søppelkasse, på PC og på telefonen. Serveren avviser
  endring og sletting fra alle veier. Må den rettes, ber arbeideren attestanten sende den tilbake (↺ og «Returner»
  finnes hos attestanten). Dette er regel 4 i B90.
- **Vedtatt:** arbeideren kan selv gjenåpne en dag som er sendt til attesteringskøen og ikke attestert ennå (B118:
  hele dagen).
- **I dag** (målt @ `511bb243`, lest, ikke kjørt):
  - PC og server: bygget (W-B93 og V0 i `20ebb14f`, i prod `7af1f0c0`; MP8, AV1 og AV2 i
    [web § 3.4](web-timeforing/3-malt-mot-koden.md)). Telefonen viser ikke at linja er stengt.
  - Gjenåpning finnes bare for hele dagen: «Gjenåpne» på en sendt dag, på web og telefon, setter dagen til kladd og
    alle rader til «venter» (`D:9711-9790`). Har attestanten attestert én rad, avviser serveren
    (`D:9740-9755`), og knappen er grå med teksten «be leder returnere» (web `P:1833-1850`; telefon
    `M/src/components/timer-detalj/prosjektkort/gjenaapne.ts:20`). Telefonen krever nett.
  - Arbeideren har ingen gjenåpning pr. rad. `gjenaapneRader` (`D:12282`) er attestantens og gjør attesterte rader
    ventende.
  - Det finnes ingen funksjon for å be attestanten om retur; det skjer utenfor programmet.
- **Det som mangler:** telefonens knapper og tekst følger serveren (M2, § 6).
- **Gjenåpning gjelder hele dagen (B118, § 10).** Vakten i `D:9740-9755` står: er én rad attestert, ber arbeideren
  attestanten returnere. At en dag i dag kan være delvis attestert, er rettingen i BACKLOG (B118).

## 6. Rekkefølge og grenser pr. ordre

V0, W-B93, W-B116, P0, S0, M8 og M2 + M1 er merget; resten er ikke bestilt. F1 og W-BESK er vedtatt 2026-12-04 og avhenger ikke av andre leveranser. Utenom tabellen er R33-A, -S, -T, -L, -P, -K, -R og forklaringslinja på stengt kort merget 2026-12-03 ([FUNKSJONSENDRINGER.md](FUNKSJONSENDRINGER.md)); de rører M4, D1 og Bekreft dag og er målt i [mobil-timer-status.md](mobil-timer-status.md). `fix/r33-fra-til-alltid` (w1) og `feat/r33-be-om-retur` (w5) står på vent. Kenneth 2026-12-02 (*«Nå er timer "nesten" perfekt. Vi mangler dette på telefon»*) leses som at
«Mobil venter på web» er oppfylt. Hver rad er én ordre. «Ikke med» er grensen: det som står der, hører til en annen
ordre eller venter på svar.

| Leveranse | Innhold | Rører | Avhenger av | Migrering | App | Uten nett | Ikke med |
|---|---|---|---|---|---|---|---|
| **V0** (hull; ✅ `20ebb14f`, i prod `7af1f0c0` — attestert timerrad går i `hoppetOver`, attestert tillegg/maskin står urørt, svaret er `ok`) | `syncBatch` skriver aldri om, sletter eller nullstiller en attestert eller erstattet rad (AV2). Test: returnert dag med én attestert linje sendt på nytt fra telefonen; linja står som «attestert» med snapshot | `apps/api` | — | Ingen | Server-deploy; eldre apper tåler svaret | — | PC-prosedyrene (W-B93), de fem reglene (M1) |
| **W-B93** (web + server; ✅ `20ebb14f`, i prod `7af1f0c0` — se AV1 i [3-malt-mot-koden.md](web-timeforing/3-malt-mot-koden.md)) | B93 ja (§ 5): felles vakt mot attestert og erstattet rad i alle rad-prosedyrene (AV1); ingen blyant og søppelkasse på attestert linje på web; knappene følger serveren. Gjenåpning står som i dag, pr. dag (B118) | `apps/api`, `apps/web` | V0 | Ingen | Server- og web-deploy | — | Telefonens knapper (M2); attestering pr. dag (BACKLOG) |
| **W-B116** (web + server; ✅ merget til develop 2026-12-02 `9d7b85ba`, ikke deployet — se AV4 i [3-malt-mot-koden.md](web-timeforing/3-malt-mot-koden.md)) | B116 nei: en ny rad i dagskort-modus får eget kort, og en lagret dagskort-rad som får ny nøkkel likeså (Kenneth 2026-12-02 «Ja på begge»). Dagskort-vinduet sender ny kort-id; `oppdaterTimerRad` tar den ved endret nøkkel. Maskin, vare, tillegg og utlegg som er koblet til en timerad, følger timeradens kort (tillegg og utlegg nytt i `sikreKortId`, begge moduser). `syncBatch` og `forsonDagskort` er uendret. Rader som alt er slått sammen, står | `apps/api`, `apps/web` | — | Ingen | Server- og web-deploy | — | Telefonen (D1) |
| **P0** (hull; ✅ merget til develop 2026-12-02 `dda11b08`, ikke deployet (OTA)) | Hjem leser `status` for modulene; PSI-kortet og innsjekken vises der PSI er aktiv (PS2). 3D-flagget på samme linje rettes og meldes | `apps/mobile` | — | Ingen | OTA | Uendret | Ny PSI-funksjon (P1) |
| **S0** | Tallformat, forvalg og kortmalens data flyttes til `packages/shared` (GJ4, GJ5, GJ7). Web bytter import; ingen synlig endring på web. ✅ merget til develop 2026-12-02 `08e26e0e`, ikke deployet: `utils/tallformat.ts`, `timerForvalg.ts`, `timerByggeplass.ts`, `fordelPaaTimerad.ts`, `kortMal.ts` ([shared-pakker.md](shared-pakker.md)). Lønnsart-forvalget er ikke med (ligger i web `page.tsx`); avvik web↔telefon venter M4/D1 | `packages/shared`, `apps/web` | — | Ingen | Web-deploy | — | Bruk på telefonen (D1, M4, G4) |
| **M8** (hull; ✅ merget til develop 2026-12-02, ikke deployet (OTA) — tester i `kortIdLokal.test.ts` og `vareforbrukSync.test.ts` § M8) | Kostnad på rett kort i prosjektkort-modus (§ 3.1). Test: tillegg ført i kort 2 står i kort 2 etter synk | `apps/mobile` | — | Ingen | OTA | Virker | Dagskort (D1) |
| **M2 + M1** (✅ merget 2026-12-03 `580a8e6c` + `75007aa0`; S3 ja — attestert linje stengt også i dagskort-modus, Kenneth 2026-12-02) | M2: telefonen viser linjas status og «Korrigert av» (= w15gm); pull-svaret bærer «korrigert av». M2 viser også at en attestert linje er stengt (ingen blyant, ingen søppelkasse; et trykk åpner vinduet som lesevindu med serverens melding, B120 A), og «Gjenåpne» følger W-B93. M1: de fem reglene i § 3.3 for telefonen og én felles statustabell for `send` og synken | `apps/mobile`, `apps/api`, `packages/shared` | V0, W-B93 | Ingen på server; to lokale kolonner pr. linjetabell (`attestert_status`, `korrigert_av`) | OTA + server-deploy samme dag | Status vises fra siste synk | Dagskort-felt (D1) |
| **F1 Bekreft dag** (vedtatt 2026-12-04, [vedtak-timer-web.md](vedtak-timer-web.md) § Fra og Til i Bekreft dag pkt 1, 2 og 4; `fix/r33-fra-til-alltid` @ `3bb42fe6` dekker Fra/Til) | Fra føres, Til = Fra + dagsnorm, og Fra og Til kan alltid rettes (ingen tom skjerm fra `erTomtForslag`). Meldingen og knappen «Fortsett senere» ut; det arbeideren har fylt inn, blir liggende (utkastet beholdes, `ikkeNaa` → `skrivUtkastNaa`). Pausen er tallfelt i minutter som web, forslag 30 min fra 4 timer etter start (`pauseVinduFra`, `DEFAULT_PAUSE_ETTER_TIMER`), uten ±15 og uten 120-tak (`PAUSE_STEG`, `PAUSE_MAKS` ut). Hull (grunnregel 2): datobytte og ±15/±60 nullstiller ikke rettingene (`perDato: undefined`) | `apps/mobile` | — | Ingen | OTA | Virker | Midnatt og om pausen regnes med i Til-forslaget (❓ i vedtaket) |
| **W-BESK** (web + server; vedtatt 2026-12-04, Kenneth verifiserer i testpanelet) | Beskrivelse kreves også i dagskort-modus på PC og ved sending (i dag bare prosjektkort-modus: `beskrivelsePakrevd = !!kortModus && …` i `apps/web/src/app/dashbord/timer/[id]/page.tsx`; sende-sperren bak `lesTimerModus(…) === "prosjektkort"` i `apps/api/src/routes/timer/dagsseddel.ts`) | `apps/web`, `apps/api` | — | Ingen | Server- og web-deploy | — | Telefonen (krever alt i begge moduser) |
| **M3 + G1** | Reisen i jobbens kort (= w12m), deling over midnatt, maskin uten fra–til i begge moduser (B98 ja); GPS-forslaget legger reisen i jobbens kort | `apps/mobile` | Migreringene i MG6 kjørt i prod | Ingen | OTA | Virker | Ny reise i dagskort (D1) |
| **M4 (+ AK1)** | Kortet som skjema i prosjektkort-modus (§ 3.1 steg 1–14, § 9), med forvalg og kortmal fra S0; tillegg og utlegg uten timerad-velger (B94 nei), kvittering påkrevd (B95 ja, står 2026-12-04); aktivitet pr. timelinje som web; tomt kort 1 dekkes av en senere tekst (`jobberSomManglerBeskrivelse`, vedtak § Beskrivelse pkt 2). AK1 (B92, B121 A): dagens hode summerer kortene i begge moduser med én sumlinje som web | `apps/mobile` | S0, M3, M8 | Ingen | OTA | Virker | Dagskort (D1), Del opp (M5), «Uten prosjekt» (bare dagskort-modus, B97) |
| **D1** | Dagskort-modus som web (§ 3.4): «+ Reise», vare, tillegg og utlegg med timerad-velger og «Føres mot», gruppen «Uten prosjekt», samme vinduer som M4 (B96 ja); hver ny rad får eget kort lokalt (B116 nei) | `apps/mobile` | M4 (samme vinduer), S0, W-B116 | Ingen | OTA | Virker, unntatt synket vare | Fravær på PC; fravær i dagskortet (D1-F) |
| **D1-F** (vedtatt 2026-12-04, S8; [vedtak-timer-web.md](vedtak-timer-web.md) § Dagskort-modus pkt 6) | Dagskortet fører fravær med prosjektkortets fraværskort (`PK/FravaerKortModal.tsx`), ikke bare som lesing i gruppa «Fravær» (`M/src/utils/dagskortFravaer.ts`, F6 «vise nå, opprette senere»). «+ Fravær» i Bekreft dag står i begge moduser (`BD`, uendret). Egen rad fordi D1 følger web, og web har ikke fravær | `apps/mobile` | D1 | Ingen; rader uten prosjekt (`uten_prosjekt`) finnes lokalt | OTA | Som fraværskortet i prosjektkort-modus | Fravær på PC |
| **M5** | «Del opp» som kortene A og B i **begge** moduser (§ 9.6), lokalt; deler som web: tillegg, utlegg og vare blir i Kort A, reisen følger tiden (`fordelVedDelJobb`), maskin følger vinduet (`dagsseddel.ts` «Runde 23 funn 10»; svar 2026-12-04 pkt 4); synken logger `del_jobb`; ✂ fases ut; `splittRad`/`splittRadEier` kan fjernes | `apps/mobile`, `apps/api` (synk) | M4, D1 | Ingen; ny lokal tabell for angre | OTA + server-deploy | Virker, unntatt synket vare | — |
| **M6, M7** | M6: slett viser hva som slettes; kladd i dagskort legger slettemarkør (MP19). M7: endre, slette og flytte vare uten nett i kø | `apps/mobile` | M4 | Ingen | OTA | M7 er selve formålet | — |
| **G2** | GPS-dagen som kort: ett kort pr. besøk (§ 4.3); kortene er M4-skjemaet; et GPS-kort gjenbruker aldri et kort som står på dagen (MG13) | `apps/mobile` | M4, G1 | Ingen | OTA | Virker | Få trykk (G4) |
| **G4** | GPS-dagen med få trykk (§ 4.6): «Slutt dag» åpner kortene, forvalg som web (firmaets standard lønnsart og dagens aktivitet, på ny dag «Anleggsarbeid»; svar 2026-12-04 pkt 5), «Bekreft og send» (B111 ja), knappen «Samme som sist» (B112 ja) | `apps/mobile` | G2, S0 | Ingen | OTA | Virker; sendes ved synk | Bakgrunn (G5), PSI (P1) |
| **P1** | PSI-status og § 15-innsjekk ved «Start dag» og «Ankommet» (§ 4.7, B114 ja); innsjekk i kø uten nett med telefonens tidspunkt | `apps/mobile`, `apps/api` (`sjekkInn` tar tidspunkt) | P0, G4 | Ingen | OTA + server-deploy | Innsjekk i kø; PSI-signering krever nett | Håndheving (P2) |
| **G3** | Merke i attesteringen for tid foreslått av telefonen og tid rettet av arbeideren (B91 ja, står 2026-12-04) | `apps/mobile`, `apps/web` | G2 | Ingen | OTA + web-deploy | — | Linjer ført før leveransen |
| **G5** | B113 ja: posisjon i bakgrunnen gir avreise og ankomst som *forslag* i GPS-dagen, etter [geofence-specen](timer-geofence-avreise-ankomst-spec.md) og dens G1–G4: bryter pr. ansatt og samtykkelogg (server og web), native oppsett, innstilling i appen, kobling til reisekjeden (`samleDagsforslagInput`, `apps/mobile/src/services/dagsforslagInput.ts:85`; `sekvenserReisekjede`, `packages/shared/src/utils/reiseKjede.ts:48`) | `apps/mobile` (native + TS), `apps/api`, `apps/web`, `packages/db` | G4, specens B1–B7, B9, B10 | **Ja:** kolonner på `OrganizationMember` og tabellen `GeofenceSamtykkeLogg` (specens § 5.2; finnes ikke i `packages/db/prisma/schema.prisma`) | **Testbygg 1** for det native (§ 6.1); resten OTA + server- og web-deploy | Hendelsene lagres bare lokalt; forslaget virker uten nett | Det specen holder utenfor (§ 4.5) |

- **Bare G5 krever migrering på serveren** (specens § 5.2, i `packages/db`, B9). For resten finnes kolonnene (`kortId`, `attestertStatus`, `tidKilde`,
  `aktivitetId`). Telefonens lokale database endres av kode i appen (`M/src/db/migreringer.ts`).
- **Bare G5 krever nytt app-bygg (EAS).** PSI trenger det ikke, heller ikke P2 når den tas opp (§ 4.7). Resten er
  TypeScript og går som OTA så lenge det native laget ikke endres (`apps/mobile/app.config.js:59-77`). Byggene: § 6.1.
- **W-B93 (Kenneths vedtak 2026-12-02) og V0 (hull) er i prod** (`20ebb14f`, deployet i `7af1f0c0` 2026-12-02). **P0 er et hull, ikke
  funksjon,** og er en linje.
- **S0 før M4 og D1,** så telefonen bruker de samme reglene for tall og forvalg som web i stedet for en tredje kopi.
- **D1 etter M4,** fordi vinduene (§ 9) bygges én gang og brukes i begge moduser. **M5 etter D1,** fordi «Del opp»
  skal være likt i begge.
- **G4 etter G2,** fordi få trykk bare gir mening når forslaget alt har riktige kort.

### 6.1 App-bygg (EAS) — høyst tre

> **Kenneth 2026-12-02, ordrett:** *«Du må vurdere, vi lager nytt EAS bygg. Helst skal bygget inneholdepossisjon i
> bakgrunnen og psi. Vi kan lage tre EAS bygg om vi trenger, to på test og en på prod, men da skal timer være ferdig
> før vi tar eas til prod»*

**Målt 2026-12-02 (lest, ikke kjørt):**

| Hva | I dag | Kilde |
|---|---|---|
| Posisjon | `expo-location` ~19.0.8. Plugin-teksten gjelder bare bilder: «SiteDoc trenger tilgang til posisjonen din for GPS-tagging av bilder.» | `apps/mobile/package.json:41`, `apps/mobile/app.json` (`plugins`) |
| Bakgrunn | Av. Ingen `isIosBackgroundLocationEnabled` eller `isAndroidBackgroundLocationEnabled`; Android har bare `ACCESS_COARSE_LOCATION` og `ACCESS_FINE_LOCATION` | `apps/mobile/app.json` |
| Bakgrunnsoppgaver | `expo-task-manager` er ikke installert. Ingen `startGeofencingAsync` eller `startLocationUpdatesAsync`. Alle åtte posisjonskall ber om tillatelse bare mens appen er åpen (`requestForegroundPermissionsAsync`, bl.a. `apps/mobile/src/hooks/useArbeidsdag.ts:62`) | `apps/mobile/package.json`, `apps/mobile/src`, `apps/mobile/app` |
| Varsler | `expo-notifications` er ikke installert (`apps/mobile/src/services/timerSync.ts:712`). Ingen leveranse i § 6 trenger det | — |
| Versjon for OTA | `runtimeVersion: "1"`, fast streng som økes ved enhver native endring | `apps/mobile/app.config.js`, [eas-build-veileder.md](eas-build-veileder.md) § runtimeVersion-bump |
| Testbygg | «Internal distribution» utløper etter om lag 30 dager | [eas-build-veileder.md](eas-build-veileder.md) (logg september 2026) |
| OTA | Publiseres fra hovedtreet (develop), `--platform ios` | [DEPLOY-RUNBOK.md](DEPLOY-RUNBOK.md) steg 4 |

**Byggene:**

| Bygg | Profil | Native innhold | Når | Hvem |
|---|---|---|---|---|
| **Testbygg 1** | `test` | (1) `expo-task-manager`. (2) `expo-location`-plugin med `isIosBackgroundLocationEnabled: true`, `isAndroidBackgroundLocationEnabled: true`, `isAndroidForegroundServiceEnabled: false` (specens § 2.2). (3) Nye tekster for «mens appen er i bruk» og «alltid» som sier hva og hvorfor: timer, PSI og bilder (specens § 6). (4) `runtimeVersion` «1» → «2» | Når G5s native del (specens G2) er gatet. Etter P1 i rekkefølgen, så bygget har både bakgrunn og PSI | Kenneth fyrer |
| **Testbygg 2** (reserve) | `test` | Det testen av bygg 1 viste var feil eller manglet natively (tekst, Android). Uten native endring er det samme innhold og samme `runtimeVersion` | Bare hvis G5-testen krever native retting, eller testbygg 1 utløper før prodbygget | Kenneth |
| **Prodbygg** | `production` | Det samme som siste testbygg | Når hele rekkefølgen i § 6 er levert og testet på test, og server og web er deployet til prod først | Kenneth |

**OTA før og etter:**
- **Før testbygg 1:** alle rader i § 6 unntatt G5s native del er TypeScript og går som OTA til test-appen (runtime «1»).
- **Fra testbygg 1:** `runtimeVersion: "2"` står på develop. OTA til test-kanalen når bare testbygg 1 og nyere.
  G5s TypeScript (bakgrunnsoppgaven, innstillingen, koblingen) går som OTA på bygget. Koden sjekker
  `TaskManager.isAvailableAsync()` og viser «Krever oppdatert app» på eldre bygg (specens § 2.2).
- **🔴 Prod fra økningen til prodbygget:** prod-appen har runtime «1». Når `runtimeVersion: "2"` står i hovedtreet,
  publiserer `eas update` for runtime «2», og prod-telefonene får ingen OTA før prodbygget er installert (Expo-regel,
  ikke kjørt). Retting som må ut i prod, publiseres før økningen merges (B119).
- **Etter prodbygget:** OTA som i dag.

## 7. Forholdet til eldre planer

| Eldre punkt | Her |
|---|---|
| **w12m** (web-planen § 9) | M3. Uendret innhold |
| **w15gm** («Korrigert av» i appen) | M2, utvidet med linjas status |
| **w9m** (maskin «høyst» på telefonen) | Merget. Fra–til-feltet som står igjen i vinduet for en maskin som finnes, tas i M3 |
| **H1m** (helg, helligdag og overtid på telefonen) | Ikke med her; følger H1a–H1c i web-planen |
| **L3-B** (manuell dag gjennom «Bekreft dagen») | Bygget (ORDRE 36c, `M/src/components/DagsseddelListe.tsx:124-140`). Snus i M4 (B89 ja) |
| **L3-D** (maskin og varer i «Bekreft dagen») | Bygget pr. kort (MG11). Beholdes; knappene flyttes inn i M4-skjemaet i G2 |
| **L4-B** (forslag fra besøkene) | G2. `timer-gps-lag3-4-spec.md` § 3.5 sier «én linje pr. prosjekt» for maskin og varer; koden fører dem pr. kort (MG11), og G2 følger koden |
| **«A → A slås sammen»** (`timer-gps-lag3-4-spec.md:391`) | To like besøk etter hverandre lagres aldri (MG9). A → B → A gir tre besøk og tre kort |
| **M4** i [paritet-web-server-mobil-2026-08-20.md](paritet-web-server-mobil-2026-08-20.md) (overtid deles bare på telefonen) | Utgått: PC deler også (`P:5449-5466`) |
| **M5, M6** samme sted (attestering på telefonen er bare beslutning) | Står. Ikke med her (MP21) |
| **M7** samme sted (deling på telefonen går utenom serveren) | Står (MP15). M5, og kontrollen i M1 |
| **M8** samme sted (dagsnorm) | Ikke målt på nytt. Navnet M8 i denne planen er en annen leveranse |

To premisser fra den første ordren stemmer ikke med koden: `isValidStatusTransition()` gjelder dokumentflytens
statuser (`SK/index.ts:508-520`) og brukes ikke i noen timer-rute (forslag i M1), og seks handlinger på telefonen
krever nett (MP22; forslag i M7).

## 8. Ikke målt

- Om migreringene i MG6 er kjørt i prod.
- Følgene i MG5 og MG13 er lest ut av koden, ikke kjørt. De bør dekkes av en test før G1 og G2 bestilles. (MP8, MK5
  og PS2 er dekket av testene i V0, M1, M8 og P0.)
- Hvor mange trykk G4 faktisk sparer på en dag med flere byggeplasser.
- Om innsjekk i kø (P1) kolliderer med 12-timersregelen for åpen innsjekk (PS4).
- MG6, rader i § 2 med bare flyttede linjenumre, og hvordan vare attesteres.
- Om lønns- og kostnadseksporten skiller på aktivitet.
- Hvor mange kort i prod som har arbeidslinjer med to aktiviteter (gjelder B92).
- Dagsnormen på de to flatene.
- `ReiseKort.tsx` på web fra linje 940 og `MaskinVelger.tsx`.
- Hvordan skjermene ser ut på en telefon. Skissene er tegnet etter koden, ikke etter skjermbilder.
- Reiseknappen i dagskort-modus på telefonen.

**Funn utenfor ordren, ikke rettet:** `apps/mobile/src/db/CLAUDE.md:24-26` sier «last-write-wins» for timer; koden
har versjon pr. rad og forsoning (`timerSync.ts:551-739`). PC-en har ingen føring av fravær (MP17). Mistankene i
[web § 3.4](web-timeforing/3-malt-mot-koden.md) (bl.a. `returner` uten radstatus, død vare-sperre) gjelder serveren
og er ikke tatt inn her.
`timer-gps-lag3-4-spec.md` § 3.5 er ikke oppdatert etter at maskin og varer ble ført pr. kort (MG11).

## 9. Registreringsvinduene — samme vindu som vare (Kenneth 2026-11-30)

> **Kenneth 2026-11-30, ordrett:** *«Bilde nummer en viser dagskort. bilde nummer to viser varer registrering, startet
> direkte i prosjekt kortet. Jeg liker denne design veldig bra. Jeg ønsker det samme for maskin, tillegg og utlegg,
> samt reise. Fabel har startet på en redesign av mobil appen i forhold til nye funksjoner. Det er derfor viktig at han
> får denne informasjonen.»*
>
> Bildene: `relay/bilder/mobil-vindu-design-2026-11-30/` (1–4, prosjektkort-modus, test-OTA `967c4fd2`).
> **Skisse:** [skisser-mobil-timeforing/vinduer.png](skisser-mobil-timeforing/vinduer.png) (kilde
> `skisser-vinduer.html`). FORSLAG, ikke bygget, ingen kode bestilt. Målt mot develop @ `967c4fd2`, lest, ikke kjørt.
> Ekstra forkortelse: `WR` = `apps/web/src/app/dashbord/timer/[id]/ReiseKort.tsx`.

### 9.1 Mønsteret fra bilde 2

Vare-vinduet (`TD/KortVareforbrukModal.tsx:164-295`) er malen. Det skiller seg fra dagens maskin-, tillegg-, utlegg-
og reisevindu (alle `presentationStyle="pageSheet"`, helside: `TD/MaskinSeksjon.tsx:804`,
`TD/TilleggSeksjon.tsx:603`, `TD/UtleggSeksjon.tsx:674`, `TD/ReiseKort.tsx:222`) slik:

1. **Sentrert vindu over kortet** (`transparent`, `fade`), ikke helside. Kortet ses bak.
2. **Tittel med ikon** («Registrer vareforbruk»).
3. **Låst boks for det kortet gir** — prosjekt, byggeplass, underprosjekt og timerad — grå, uten valg.
4. **Søk + liste** med enhet (eller ordning) til høyre; valgt linje blå.
5. **Ett tallfelt** med enheten i ledeteksten («Antall (tonn)»).
6. **«Avbryt» og «Før på kortet»**; knappen er sperret til vinduet er gyldig (vare: `disabled={!kanLagre}`, linje 282).
7. **Lagres lokalt og synkes**, virker uten nett (som i dag for alle fem).

**Startpunkt:** «+ Maskin», «+ Vare», «+ Tillegg» og «+ Utlegg» som chips nederst på kortet, der kostnaden hører
hjemme. «+ Reise» under DAGEN, som i dag. Trykkes en knapp på en timerad (`onNyVare(jobb)`-mønsteret, web
`P:1818`), er timeraden låst; ellers velges den (maskin) eller kortet er koblingen (tillegg/utlegg i prosjektkort-modus, B94 nei).

### 9.2 Hva hvert vindu skal inneholde

«Låst» = vises i den grå boksen, kan ikke endres i vinduet. «Web har, telefonen mangler» skal inn; ingenting web har,
skal tapes. «Fjernes» er meldt som funksjonsfjerning (Kenneth: bevar funksjoner, meld fjerning).

**Vare** — uendret (bilde 2). Prosjekt låst; byggeplassvalg finnes (`TD/KortVareforbrukModal.tsx:199-225`); søk og
liste; antall. Web: `C/KortVareforbrukModal.tsx`. Telefonen fører i dag varer bare i prosjektkort-modus (MP13); web
viser «+ Vare» også på prosjektgruppa i dagskort-modus (`P:1155-1170`, runde 12). B96 ja.

**Maskin** (skisse 2)

| Felt | Kilde | Regel | Web / server | Telefon i dag |
|---|---|---|---|---|
| Prosjekt, byggeplass, underprosjekt | Låst fra kortet | Maskinen arver timeradens underprosjekt (vedtak pkt 7, begge moduser) | `P:7518-8063` (`MaskinRadDialog`) | Prosjekt låst (`TD/MaskinSeksjon.tsx:826-833`); underprosjekt er et eget valg (linje 929-940). **Byggeplass vises ikke** |
| Timerad | Låst når «+ Maskin» trykkes på en rad; ellers valg blant kortets rader (forvalg: siste) | Påkrevd unntatt døgnleie: `maskinKreverTimerad` (`SK/maskinKobling.ts:20`) | `P:7868` (i `MaskinRadDialog`) | Valg finnes (linje 861-873) |
| Maskin | Søk + liste, «Sist brukt» øverst, enhet time/døgn til høyre | — | Bilde 4 | Egen helside-velger (linje 1144-1250) |
| Antall timer | Tallfelt | Aldri fra–til (vedtak 2026-11-21); «Høyst N t» = jobbens arbeidstimer | `P:5182`, `P:6115-6164` | Finnes, med «høyst» (linje 879-895) |
| Vare på maskinen (valgfritt) | «+ Vare»-linjer i vinduet | Varen arver maskinens timerad og underprosjekt (pkt 7) | `P:7611`, `P:8024` (`leggTilVareLinje`) | **Mangler** |
| ~~Fra–til~~ | — | — | Web sender det ikke | **Fjernes (meldt):** `FraTilTidFelt` linje 921-927 og B2-kontrollen linje 775-789. B98 |
| ~~Mengde + enhet~~ | — | — | Web sender det ikke | **Fjernes (meldt):** linje 898-917. B98 |

**Tillegg** (skisse 3)

| Felt | Kilde | Regel | Web / server | Telefon i dag |
|---|---|---|---|---|
| Prosjekt, byggeplass, underprosjekt | Låst fra kortet | Tillegget hører til kortet (M8, MK5) | `P:6358-6809` (`TilleggRadDialog`); sted `P:6663` (`RadStedFelt`) | Prosjekt låst + `KortLaasFelt` (`TD/TilleggSeksjon.tsx:625-633`) |
| Timerad | Dagskort: valg «Ingen timerad» / kortets rader / reiser. Prosjektkort: ingen velger, kortet er koblingen (B94 nei) | `prosjektkrav` `prosjekt` / `prosjekt_og_timerad` / `ingen` (`SK/tilleggProsjektkrav.ts:14`); server `krevTimeradForTilleggstype` (`D:3148`, brukt `D:8509`, `D:8664`) gjelder dagskort | `P:6438`, `P:6584`, `P:6792` | **Mangler** |
| Uten prosjekt | Bare tillegg med `prosjektkrav = ingen` | `validerUtenProsjekt` (`SK/utenProsjekt.ts:47`, `D:3542`); vedtak pkt 10, dagskort-modus (B97: som i dag) | — | **Mangler** (D1) |
| Tillegg | Søk + liste, enhet eller «avhuking» til høyre | — | — | Knapper rett i skjemaet når firmaet har høyst sju tillegg, ellers velgeren med søk (R33-T, `TILLEGG_KNAPPER_MAKS` i `TilleggSeksjon.tsx`); avhuking vises som antall |
| Antall | Tallfelt | Skjules for avhuking | — | Alltid vist (linje 648) |
| Kommentar, bilde | Valgfritt | Bilde etter lagring på web; i kø på telefonen | `P:6458` | Finnes (linje 661-700) |

**Utlegg** (skisse 4)

| Felt | Kilde | Regel | Web / server | Telefon i dag |
|---|---|---|---|---|
| Prosjekt, byggeplass, underprosjekt | Låst fra kortet | Som tillegg | `P:7192-7517` (`UtleggRadDialog`) | Prosjekt låst (`TD/UtleggSeksjon.tsx:524`) |
| Timerad | Dagskort: valg som for tillegg. Prosjektkort: kortet er koblingen (B94 nei) | Vedtak pkt 3: prosjekt påkrevd, timerad valgfri | `P:7225-7228` | **Mangler** |
| Uten prosjekt | Bare når utlegget står på en reise uten prosjekt | Vedtak pkt 4, dagskort-modus (B97: som i dag); web viser da bare reiseradene (`P:7226`) | `P:7226` | **Mangler** (D1) |
| Kategori | Søk + liste, ordning (Utlegg / Fakturert) til høyre | Ordningen stemples ved føring og kan ikke endres (`TD/UtleggSeksjon.tsx:59, 124-125`) | — | Finnes, med ordningspille (linje 87-99) |
| Beløp | Tallfelt; skjules for «Fakturert» | `krevesBelop` | — | Finnes (linje 606-613) |
| Kvittering | «Ta bilde · Velg fra galleri» | `kreverKvittering` (`SK/utleggOrdning.ts:86`). Telefon: påkrevd før lagring; web: etter; server: ikke kontrollert | `P:6458` | Finnes (linje 446-480, 615-616). Står (B95 ja) |
| Kommentar | Valgfritt | — | — | Finnes |

**Reise** (skisse 5) — startes fra DAGEN, ikke fra kortet; derfor er prosjektet et valg.

| Felt | Kilde | Regel | Web / server | Telefon i dag |
|---|---|---|---|---|
| Retning | Chips: Til byggeplass · Fra byggeplass · Annet kontor · Annet sted | — | `WR:298-299` (annet sted) | Tur, retur, overføring og annet kontor (`TD/ReiseKort.tsx:233-262`). **«Annet sted» mangler** |
| Prosjekt | Nedtrekk, forslag = kortet du jobber på; føres i det kortet | Dagskort: «Uten prosjekt» lov (`WR:314-318`, vedtak pkt 4; B97: som i dag) | `WR:314-318` | **Ikke et valg** i prosjektkort-modus; følger kortet. Dagskort: **Mangler** (D1) |
| Fra → Til, kjøretid | Låst, regnet ut | — | — | Finnes (linje 265-335) |
| Start, slutt, timer | Redigerbare | Over midnatt: deles ved 24:00 (`WR:98-102, 132`) | `WR:146` | Med oppmøtested: **bare resultat**. Uten oppmøtested: redigerbare (O22, vedtak pkt 28). **Ingen midnattsdeling** (sperret, vedtak pkt 23) |
| Lønnsart | Låst («Føres som») | Under terskel: «Før som reisetid likevel» | `WR` (`timer.reiseKort.foresSom`, `forSomReisetidLikevel`) | **Mangler** |
| Underprosjekt | Valgfritt når prosjektet har det | Endres det på en delt reise, spør «Lagre» om den andre dagen | `WR:101-102` | Finnes (velgeren i `ReiseKort.tsx`) |
| «Hva gjorde du?» | Tekst; påkrevd når reisen står alene | `WR:115-116, 168, 310` | — | **Mangler** |

**Ikke i noe vindu, verken web eller telefon:** kjøretøy (`vehicleId`) og moms. Ikke foreslått her.

### 9.3 Forskjell mellom modusene

Skissene viser prosjektkort-modus (bildene er derfra). I dagskort-modus er `kortLaas` null
(`TD/prosjektkortKontekst.ts`), så «låst» blir «forslag fra prosjektgruppa» der web gjør det samme. Det som er ulikt,
er besvart i B94–B98 (§ 9.4).

### 9.4 Svar fra Kenneth (2026-12-02)

| Nr. | Spørsmål | Svar | Følge |
|---|---|---|---|
| **B94** | Skal tillegg og utlegg vise «Timerad» i prosjektkort-modus? | **Nei** | Prosjektkort-modus fører tillegget og utlegget på kortet; kortet er koblingen. Dagskort-modus får valget som web (D1) |
| **B95** | Skal kvittering være påkrevd før «Før på kortet» for ordningen «Utlegg»? | **Ja** | Telefonen beholder sperren (`kreverKvittering`, `SK/utleggOrdning.ts:86`); web lagrer og merker «mangler kvittering». Flatene er ulike med vilje |
| **B96** | Skal telefonens dagskort-modus få «+ Maskin», «+ Vare», «+ Tillegg» og «+ Utlegg» på prosjektgruppa, som web? | **Ja** | Samme fire vinduer i begge moduser; prosjekt, byggeplass og underprosjekt foreslås fra gruppa (D1) |
| **B97** | Reise og tillegg uten prosjekt også i prosjektkort-modus? | **Nei, som i dag** (Kenneth 2026-12-02: «B97 og B111, vi kan beholde slik det nå er på server, ingen endring») | Bare dagskort-modus; vedtak pkt 4 og 10 ([vedtak-timer-web.md](vedtak-timer-web.md)) står. Telefonen i D1 |
| **B98** | Fjerne fra–til og mengde/enhet fra maskinvinduet på telefonen? | **Ja** | Bare antall timer med «høyst»; verdiene ligger i databasen, men vises ikke (M3) |

### 9.5 Leveranse

Vinduene hører til **M4** (kortet som skjema, § 6) B94–B98 er besvart 2026-12-02. Ingen migrering; OTA.
Detaljspec med bilder pr. vindu før bestilling, som M4 krever.

### 9.6 «Del opp» på telefonen = kortene A og B, delt lokalt (ENDELIG VEDTAK 2026-11-30, 🔴 ikke bygget)

> **Kenneth 2026-11-30, ordrett (endelig):** *«det jeg liker med den andre varianten -> det er oversiktligheten på
> radnivå. i dette splittvinduet er det vanskelig å holde styr på hva som er med hvor … timeradene er samlet oppe,
> tillegsinformasjon er blandet under -> krever mer konsentrasjon»*. På «Skal kortene A og B med punkt 1–6 være malen
> overalt?»: *«ja, jeg mener det -> så slipper brukere å lære ny måte i ulike vinduer»*. Om nett: *«Benytt lokal
> variant dersom den dekker behovet»*.

**Malen** er kortene A og B med punkt 1–6 og runde 22 i [web § 4.21 B](web-timeforing/4-21-en-variant-oppdeling.md),
samme på web og telefon. Web er bygget (✅ `0346be7d`, § 4.21 E); telefonen er 🔴 ikke bygget:
- **Starten:** «Del opp» på kortets fra–til. Ett klokkeslett gir Kort A og Kort B; Kort B er et eget prosjektkort.
- **Kortmalen:** samme rader som web, 1 Fra–til · 2 Lønnsart · 3 Hva gjorde du · 4 Maskiner · 5 Varer · 6 Tillegg ·
  7 Utlegg · 8 Reise, med «+» i radene 4–8 i hvert kort.
- **Linjene** deles som på web (svar 2026-12-04 pkt 4; `apps/api/src/routes/timer/dagsseddel.ts` «Runde 23 funn 10»):
  tillegg, utlegg og vare blir i Kort A, reisen følger tiden (`fordelVedDelJobb`), maskin følger vinduet.
  «→ Kort B» / «← Kort A» flytter det som er feil. Vare, tillegg og maskin kan flyttes delvis («flytt y enh → Kort
  B»); utlegg og reise flyttes hele.
- **Delt linje:** «Kort A [x] · Kort B y» med ett felt. Endres A, regnes B ut; alt i ett kort gir én linje.
- **Paret er tydelig et par:** «Kort A»/«Kort B», «Delt» på delte linjer og i parets hode, «Angre del opp» i hodet.
- **Maskin:** fører ≤ arbeid i hvert kort.
- **Prosjekt og byggeplass** byttes på hvert kort. Lønnsart rettes på kortets linje.
- **Pause** fordeles med `splittPause`.
- **«Angre del opp»** står igjen etter omlasting.
- **Kortene står under hverandre.** Vinduet er av samme type som vare-vinduet (§ 9.1).
- **Splitt-vinduet** (`SplittRadModal`, ✂ på timerad og maskinrad) fases ut.

**Uten nett:** det som kan bygges lokalt, bygges lokalt. Bare det som krever server, begrenses, og da får brukeren
beskjed om at nett er nødvendig.

**Målt — hva den lokale delingen har og mangler for kortene** (develop @ `6673b2a2`; `SR` =
`apps/mobile/src/components/timer-detalj/SplittRadModal.tsx`):

| Punkt | Lokalt i dag | Lokalt etter | Uten nett |
|---|---|---|---|
| 1 Kort A/B | Splitt-vindu med deler i samme kort (`SR:88-94`, `splittDelVerdier` `apps/mobile/src/utils/splittFravaer.ts:33`) | Del ved klokkeslett med `planleggJobbDeling` (shared `delOpp.ts:60`). Kort B får ny lokal kort-id | Virker |
| 2 Linjer i riktig kort | `beregnDelOppFordeling` og `planleggDelOppLokalt` (`delOppLokal.ts`) brukes alt i splitt-vinduet | Som web: tillegg, utlegg og vare blir i A; reisen med `fordelVedDelJobb` (shared `delOpp.ts:151`), maskin etter vinduet; skrivingen i `delOppLokal.ts` med Kort B sin kort-id | Virker, unntatt synket vare |
| Flytt «→ Kort B», hel eller delvis | Finnes ikke | Lokal skriving av linjens kort; delvis flytt med `delMengde` (shared `delOpp.ts:112`) | Virker, unntatt synket vare |
| Delt linje i ett felt | Finnes ikke | Samme `delMengde`; lokal skriving av begge halvdelene (web: `fordelDeltLinje`) | Virker, unntatt synket vare |
| Kortmal og «+» pr. kort | Telefonens seksjoner pr. kort (`TimerSeksjon`, `MaskinSeksjon` m.fl.) | Kortene får radene 1–8; «+» fører linja med kortets kort-id | Virker |
| 3 Prosjekt/byggeplass pr. kort | Delene arver radens (`SR:451-464`) | Velgerne finnes lokalt (`prosjektLocal`, `byggeplassLocal`, `externalCostObjectLocal`) | Virker |
| 4 Pause | Blir på del 1 (`SR:438-448`) | `fordelPauseVedSplitt` (shared) med pausevinduet fra `matpauseKontekst` (`apps/mobile/src/services/matpause.ts:74`) | Virker |
| 5 Angre etter omlasting | Finnes ikke | Telefonen lagrer paret og tilstanden før delingen i en ny lokal SQLite-tabell (ikke Prisma). «Angre del opp» setter den tilbake; deler som alt er sendt, slettes ved neste synk (`slettedeRaderLocal`) | Virker |
| Synket vare | Rettes på nett før noe lagres (`SR:397-420`) | Som i dag | Blir i A, med beskjed (`timer.splitt.folgerMed.vareSynketOffline`) |

**Det som krever server, er bare den synkede varen.** Resten virker uten nett.

**Paret på web — B110 besvart 2026-11-30: ja** (Kenneth *«3 ja»*). **Serverkrav i mobilsporet:**
- Synken (`syncBatch`) tar med paret (Kort A og Kort B), og serveren logger delingen som Activity `del_jobb`, som
  web-delingen. Web leser paret og de delte linjene av aktivitetsloggen (`delOppParFra`, `deltLinjerFra`), så
  delvis flytt fra telefonen må også logges (`flytt_linje` med `mengde` og `nyId`), ellers vises den ikke som delt
  linje på web. w1: «Appen kan skrive samme Activity senere — ingen ny kontrakt».
- Web viser da paret og «Angre del opp» (`delOppPar`, § 4.21 E), også i attesteringen.
- En lokal angre på telefonen etter synk sendes på samme måte, så serveren logger `angre_del_jobb` og paret
  forsvinner på web.

**Server:** `splittRad` og `splittRadEier` står til telefonen bruker kortene; de kan fjernes i samme leveranse som
M5 (`apps/api/src/routes/timer/dagsseddel.ts:12394, 12701`). M5 gjelder begge modusene (§ 6).

**B103** (eksisterende delte rader): se [web § 4.21 D](web-timeforing/4-21-en-variant-oppdeling.md). Anbefaling
«la stå».

## 10. Spørsmål — svar 2026-12-02

> **Kenneth 2026-12-02, ordrett:** *«B118.arbeideren ser ale dager i en oversikt. en dag velges for å se detaljer. I Vi
> skal attestere en dag, ikke kort for kort. vi kan ikke redigere et kort uten at vi risikerer å måtte røre et attestert
> kort. mulig dette bryter med gjeldende kode. vi må da legge en retting til backlogg. B92. ja ->husk å summere kortene
> til dagens hode, gjelder både prosjektkort og dagskort visning B94.nei B95.ja B96.ja B97.ja ->husk å kreve beskrivelse
> B98.ja B111.ja -> se B97 B112.ja -> god ide med hva gjorde du sist B114.ja-> vi har god kapasitet for nytt EAS-> Jeg
> trenger det B115. ok -> Backlogg til timer er ferdig B116. nei -> ikke slå sammen rader i dagskortmodus B117. ja»*

| Nr. | Spørsmål | Svar | Følge |
|---|---|---|---|
| **B92** | Én aktivitet pr. kort i kortets hode | **Ja** 2026-12-02; aktiviteten i hodet trukket 2026-12-04 (pr. timelinje som web). Dagens hode summerer kortene i begge moduser | AK1 (§ 5) |
| **B93** | Attestert linje stengt også på PC | **Ja** | W-B93, M1, M2 (§ 5) |
| **B94–B98** | Vinduene | B94 nei · B95 ja (står 2026-12-04) · B96 ja · B97 som i dag · B98 ja | § 9.4 |
| **B111** | «Bekreft og send» i ett trykk | **Ja**, uten nye krav; serverens regler er uendret (Kenneth 2026-12-02: «B97 og B111, vi kan beholde slik det nå er på server, ingen endring») | G4 (§ 4.6); «Lagre som kladd» står som valg |
| **B112** | «Samme som sist» for «Hva gjorde du?» | **Ja** (knapp) | G4, M4, D1 |
| **B114** | PSI og innsjekk i samme trykk som «Start dag» | **Ja** | P1 (§ 4.7) |
| **B113** | Posisjon i bakgrunnen | **Ja**, i nytt app-bygg; høyst tre bygg, to på test og ett på prod, prod når timer er ferdig (ordrett i § 6.1) | G5, § 6.1 |
| **B115** | Geofence for PSI | **Til BACKLOG** til timer er ferdig | P2 er tatt ut av § 6. Målt: P2 deler ikke bygget med G5 (§ 4.7), så B115 står |
| **B116** | Slå sammen dagskort-rader til ett kort | **Nei** | Hver ny rad får eget kort: W-B116, D1 (§ 3.4) |
| **B117** | Telefonen følger desimalregelen | **Ja** | S0 |
| **B120** | Trykk på attestert linje på telefonen | **A:** lesevindu med serverens melding (Kenneth 2026-12-02: «A og A») | M2 (§ 11) |
| **B121** | Dagens hode på telefonen | **A:** én sumlinje som web; hvert kort sin sum | AK1, M4, D1 (§ 11) |
| **B118** | Gjenåpning samlet eller pr. rad | **Pr. dag.** Attestering skjer pr. dag, ikke kort for kort | Vakten i `gjenaapneDagsseddel` står. Attestering pr. dag og rekkefølge er vedtatt 2026-12-06 ([timer-attestering-pr-dag-spec.md](timer-attestering-pr-dag-spec.md), ordre o13) |

### Geofence-specen B1–B10 — kreves før G5 (åpne)

Spørsmålene står i [timer-geofence-avreise-ankomst-spec.md](timer-geofence-avreise-ankomst-spec.md) § 10. B8 er
besvart av byggerammen (§ 6.1). B1 og B9 låser kodingen; resten kan tas som anbefalt.

**B1 — Bygges G5 for begge rettslige grunnlag, og avgjør en jurist grunnlaget før G5 slås på i prod?**
- **I dag:** telefonen bruker ikke posisjon i bakgrunnen, så det trengs ikke noe grunnlag. Prosjektets egne docs
  fraråder samtykke i arbeidsforhold (`mannskap.md:40`).
- **Ved ja:** koden støtter samtykke (bryter i appen; å trekke det gir stopp og sletting) og kontrolltiltak (firmaet
  drøfter med tillitsvalgte utenfor appen; appen lagrer at teksten ble vist), specens § 6.2–6.3. Firmaet velger
  grunnlag i en tekst på `OrganizationSetting`.
- **Ved nei:** Kenneth velger ett grunnlag nå, og den andre grenen bygges ikke.
- **Anbefaling: ja.** Grunnlaget er et juridisk valg, og Fabel anbefaler ingen av dem. Det finnes ingen
  personvernkonsekvensvurdering (DPIA), specens § 6.1.

**B2 — Skal merket i attesteringen skille «målt i bakgrunnen» fra annen tid foreslått av telefonen?**
- **I dag:** attestanten ser ikke at en arbeidstid kommer fra GPS-dagen (MG8). B91 ja gir merket «foreslått av
  telefonen» (G3).
- **Ved ja:** serveren får vite at tiden er målt i bakgrunnen (`tidKilde` «geofence»), og lederen ser forskjellen.
- **Ved nei:** tid fra bakgrunnen får samme merke som annen tid foreslått av telefonen (G3). Kilden «geofence» blir
  værende på telefonen (specens § 6.5).
- **Anbefaling: nei.** Serveren får mindre opplysning om hvordan tiden ble målt, og B91 er oppfylt med G3.

**B3 — Holder det med grunnlag og informasjonstekst pr. firma, uten en egen bryter for hele firmaet?**
- **I dag:** ingen innstilling finnes.
- **Ved ja:** firmaet fyller ut grunnlag og tekst på `OrganizationSetting`. Etter det kan bryteren slås på pr. ansatt
  (specens § 5.2, § 6.4).
- **Ved nei:** firmaet får i tillegg en bryter for hele firmaet som må stå på før noen ansatt kan slås på. Det gir ett
  valg mer i web.
- **Anbefaling: ja.**

**B4 — Kan arbeideren alltid slå av i appen, også ved kontrolltiltak?**
- **I dag:** ingen bakgrunn. Arbeideren styrer tillatelsen i telefonens innstillinger.
- **Ved ja:** bryteren står alltid i appen. Slår arbeideren den av, stopper overvåkingen og de lokale hendelsene
  slettes. Firmaet ser status i web.
- **Ved nei:** bryteren skjules ved kontrolltiltak. Arbeideren kan likevel ta fra appen «alltid» i telefonens
  innstillinger, så systemet må tåle «av» uansett.
- **Anbefaling: ja.**

**B5 — Slettes lokale hendelser senest etter 14 dager?**
- **I dag:** besøk fra GPS-dagen slettes etter 14 dager (`RYDD_ETTER_MS`,
  `apps/mobile/src/services/arbeidsdagBesok.ts:31`).
- **Ved ja:** også hendelsene slettes senest etter 14 dager. Hovedregelen er sletting når serveren har bekreftet at
  den har mottatt dagen (specens § 3.2).
- **Ved nei:** Kenneth gir et kortere tall.
- **Anbefaling: ja.** Én frist å forholde seg til.

**B6 — Overvåkes en byggeplass med sone som en sirkel rundt sonen, minst 100 m?**
- **I dag:** ingen overvåking. Telefonens geofence støtter bare sirkler (specens § 2.1).
- **Ved ja:** sonen får en sirkel rundt seg. Avreise og ankomst kan bli foreslått litt tidlig eller sent, og
  arbeideren retter forslaget.
- **Ved nei:** byggeplasser med sone får ikke målt avreise og ankomst. Der virker GPS-dagen som i dag.
- **Anbefaling: ja.**

**B7 — Velges de høyst 20 stedene automatisk etter prioriteten i specen?**
- **I dag:** ingen steder overvåkes. Telefonen tillater høyst 20 steder samtidig (iOS).
- **Ved ja:** dagens oppmøtested først, så byggeplasser med timer de siste 14 dagene, så dagens prosjekter, så de
  nærmeste i firmaet (specens § 2.1). Ingen ny skjerm.
- **Ved nei:** arbeideren velger «mine steder» selv. Det gir en ny skjerm og flere trykk.
- **Anbefaling: ja.**

**B8 — Når fyres bygget?** Besvart av byggerammen 2026-12-02: testbygg 1 når G5s native del er gatet, og Kenneth
fyrer (§ 6.1). Stilles ikke.

**B9 — Legges bryteren og samtykkeloggen i kjernen (`packages/db`), ikke i timer-modulen?**
- **I dag:** ingen tabell finnes.
- **Ved ja:** kolonner på `OrganizationMember` og tabellen `GeofenceSamtykkeLogg` i `packages/db`. De gjelder
  ansettelsen og personvernet. Migreringen legger bare til, og ingen data slettes.
- **Ved nei:** tabellene legges i `db-timer` og eies av timer-modulen.
- **Anbefaling: ja.**

**B10 — Regnes ankomst og avreise på samme sted innen 10 minutter som ingen hendelse?**
- **I dag:** GPS-dagen demper «Ankommet» i 30 minutter pr. byggeplass (`S1_DEMPING_MS`,
  `apps/mobile/src/services/arbeidsdagBesok.ts:29`). Bakgrunnen har ingen demping, fordi den ikke finnes.
- **Ved ja:** en bil som står i kanten av sirkelen, gir ikke falske hendelser. Et stopp under 10 minutter blir ikke
  registrert.
- **Ved nei:** Kenneth gir et annet tall. Et lavere tall gir doble hendelser i kanten, og et høyere mister korte stopp.
- **Anbefaling: ja, 10 minutter.**

### B119 — Prod-appen uten OTA fra testbygg 1 til prodbygget? (åpent)

- **I dag:** en OTA når prod-telefonene i løpet av minutter.
- **Ved ja:** testbygg 1 fyres så sent som mulig, når G5s native del er gatet, så perioden blir kort. Retting som må
  ut i prod, publiseres før økningen til runtime «2» merges (§ 6.1).
- **Ved nei:** økningen holdes på en egen branch til prodbygget, og test-OTA publiseres derfra. Det er en ny rutine
  for OTA og er ikke målt.
- **Anbefaling: ja.**

## 11. Skisser — telefonens skjermer med samme funksjon som web @ `511bb243` (Kenneth 2026-12-02)

> **Kenneth 2026-12-02, ordrett:** *«be fabel designe bobil»* (lest som «mobil»). Ordren: skisser for telefonens
> skjermer slik planen beskriver dem, med samme funksjon som web har @ `511bb243`: dagsoversikt → dag,
> prosjektkort/dagskort, attestert linje stengt, «Kort A»/«Kort B» og dagssum. FORSLAG, ikke bygget, ingen kode
> bestilt. Forenklet skisse, ikke skjermbilde (§ 8).

**Flyten:** [`skisser-mobil-timeforing/dag-og-laast.png`](skisser-mobil-timeforing/dag-og-laast.png) (kilde
`skisser-dag-og-laast.html`). Svaret på B120 og B121 (A og A) er tegnet.

![Telefonen: dagsoversikt → dag, attestert linje, Kort A/B og dagssum](skisser-mobil-timeforing/dag-og-laast.png)

| Skjerm | Funksjon (som web @ `511bb243`) | I dag på telefonen | Leveranse |
|---|---|---|---|
| **1 Dagsoversikt** | Alle dager; en dag velges for detaljer (B118). Pr. dag: prosjekt og aktivitet, timer, status, «Korrigert av» (web `apps/web/src/app/dashbord/timer/mine/page.tsx:569-611`) | Dato, «7.50 t», status, «N rader», beskrivelse (`M/src/components/DagsseddelListe.tsx:300-333`). Ingen prosjekt, aktivitet eller «Korrigert av» | M2 («Korrigert av»), S0 (tall, B117). Prosjekt og aktivitet pr. dag: følger M2. Ingenting fjernes |
| **2 og 5 Dag, utkast** | Prosjektkort: kortene med alt i kortet; aktiviteten står på timelinja (svar 2026-12-04 pkt 2; skissen viser den i hodet). Dagskort: én gruppe pr. prosjekt med «+» for timer, maskin, vare, tillegg, utlegg og reise | § 3.1, § 3.4 | M4, M8, D1, AK1 |
| **3 og 6 Returnert dag med attestert linje** | Oppstår ikke etter R33-L: retur åpner alle linjene. Attestert linje på sendt dag: uten blyant, søppelkasse og navneklikk; kortet uten «+», «Del opp» og «Slett jobben» (web § 3.1.12, `P:2618-2633`) | Stengt linje, lesevindu og forklaringslinje på kortet (M2, B120 A) | ✅ M2 (+ M1) |
| **4 og 7 Sendt/attestert dag etter «Del opp»** | Kortene som vanlige kort med lite blått «Kort A»/«Kort B», uten knapper (web § 3.2.7, `C/del-opp/DelOppKortPar.tsx:141`) | Ingen kort A/B (✂-splitt, MP15) | M5 |
| **Alle** | Dagssum på utkast, sendt, returnert og attestert dag (web § 3.1.13, `P:2127`, `P:3225`) | «Sum i dag» står nederst og er arbeid + fravær (`dagSumTimer`, `M/src/utils/dagsoversikt.ts`); web er arbeid + reise (`SK/prosjektkort.ts`). Avviker fra B121 A | AK1, M4, D1 |

**Uten nett:** status pr. linje kommer fra siste synk. Attesterer lederen mens telefonen er uten nett, kan arbeideren
rette linja lokalt; ved neste synk speiles en timerad tilbake fra serveren, mens tillegg og maskin blir stående som
rettet på telefonen og appen får «ok» (MP8, V0). Telefonen og serveren viser da ulikt til neste nedlasting. M2 må
dekke det; det er ikke tegnet. Dagssum og «Kort A»/«Kort B» regnes av linjene telefonen har og virker uten nett.

**Valgene:** [`skisser-mobil-timeforing/valg-laast-og-dagshode.png`](skisser-mobil-timeforing/valg-laast-og-dagshode.png)
(kilde `skisser-valg-laast-og-dagshode.html`).

![B120 og B121](skisser-mobil-timeforing/valg-laast-og-dagshode.png)

### B120 og B121 — **besvart 2026-12-02: A og A**

> **Kenneth 2026-12-02, ordrett:** *«A og A»*

- **B120 A — lesevindu.** Et trykk på en attestert eller erstattet linje på telefonen åpner det samme vinduet som
  ellers (§ 9), med grå felt, uten «Lagre» og «Slett», og med serverens melding «Linja er attestert. Be attestanten
  sende dagen tilbake for redigering.» (`timer.feil.linjeAttestert`). Kommentar, bilde og kvittering kan leses. Hvert
  vindu får en lesemodus. Web står som i dag: linja har ingen blyant og ikke navneklikk (`P:2618-2633`); feltene står
  i kortet. Leveranse: M2.
- **B121 A — én sumlinje.** Dagens hode på telefonen viser én sumlinje med samme tekst som web («Arbeid 7,5 t av
  7,5 t · reise 1,0 t · sum i dag 8,5 t», `P:3225`; dagskort «7,5 t av 7,5 t registrert · Reise 1,0 t», `P:2127`),
  øverst og synlig mens arbeideren blar, på alle statuser. Hvert kort viser sin egen sum i hodet. Leveranse: AK1, M4,
  D1.

### Geofence-spørsmålene og skissene

Ingen av skjermene i § 11 avhenger av geofence-specens B1–B7, B9, B10 eller B119 (§ 10). De gjelder skjermer som ikke
er tegnet her: B2 merket i attesteringen, B4 bryteren i appen, B7 «mine steder» ved nei, B1, B3 og B9 innstillingene
i web og kjernen, B5, B6 og B10 hendelsene i bakgrunnen, B119 OTA-perioden. De står åpne til G5.

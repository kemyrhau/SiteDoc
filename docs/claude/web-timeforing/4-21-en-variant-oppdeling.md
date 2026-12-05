> Del av [Timeføring på web — plan med bilder](../web-timeforing-plan.md): § 4.21. Gjelder også telefonen
> ([mobil-timeforing-plan.md § 9.6](../mobil-timeforing-plan.md)).

### 4.21 «Del opp» i alle splitt-vinduer — innføring

**ENDELIG VEDTAK 2026-11-30: malen er kortene A og B («Del opp») med punkt 1–6 og runde 22 (§ B).** Web og telefon,
arbeider og attestant. **Web: ✅ merget `0346be7d` (2026-12-01)**, se § E og [timer.md](../timer.md) § «Del opp» for
arbeideren. ✂ og `SplittRadModal` er tatt ut på web. **Telefonen: 🔴 ikke bygget**
([mobil-timeforing-plan.md § 9.6](../mobil-timeforing-plan.md)). B105, B106 og B108 er avgjort av punkt 1–6 (§ D).
B107 og B103 er åpne.

> **Kenneth 2026-11-30, ordrett (endelig):** *«det jeg liker med den andre varianten -> det er oversiktligheten på
> radnivå. i dette splittvinduet er det vanskelig å holde styr på hva som er med hvor … timeradene er samlet oppe,
> tillegsinformasjon er blandet under -> krever mer konsentrasjon»*. På «Skal kortene A og B med punkt 1–6 være malen
> overalt?»: *«ja, jeg mener det -> så slipper brukere å lære ny måte i ulike vinduer»*. Det snur et mellomvedtak
> samme dag om at splitt-vinduet med «Følger med» skulle være malen.

> **Kenneth 2026-11-30, ordrett** (testpanel runde 21):
> - steg 9: *«vi har to varianter av splitting av timer -> jeg ønsker en variant. en i attestering og en annen i
>   bl.annet dagskort. nå i prosjektkort har vi også to varianter tror jeg»*
> - steg 7 (splitt maskinrad): *«er dette en fornuftig splitt -> bør ikke denne kun følge en timerad?»*
> - steg 5: avvik på «Del opp» i prosjektkortet (*«agenten har rett»*): vinduet var ikke det samme som i
>   attesteringen, og tillegget sto ikke under «følger med».
>
> **Vedtaket, ordrett** (med bilde `relay/bilder/del-opp-vedtak-2026-11-30/attestering-del-opp-test.jpg`: test,
> attestering, Kort A og Kort B side om side, «→ Kort B» med «Til Kort B: 1,00 av 3,00 m3 · 2,00 m3 blir i Kort A»,
> «Angre del opp»): *«Jeg liker denne splitt varianten. Jeg ønsker den i alle splitt vinduer»*

**Bilde:** [`skisser-web-timeforing/delopp.png`](../skisser-web-timeforing/delopp.png) (kilde
`skisser-delopp.html`). Øverst dagens fire splitt-innganger med hva som erstatter dem, nederst den vedtatte varianten:
vinduet, kortene etter delingen og pausen. Skissene er tegnet etter koden, runde 21 og Kenneths bilde, ikke etter
skjermbilder.

#### A. Målt (origin/develop @ `1a577963`, og w1-branchen `feat/prosjektkort-deljobb-eier` @ `19947f9c`; lest, ikke kjørt)

`D` = `apps/api/src/routes/timer/dagsseddel.ts` · `SP` = `packages/shared/src/utils/splittPause.ts` · `RP` =
`apps/web/src/components/attestering/RegistreringPanel.tsx` · `AT` = `apps/web/src/components/attestering/AttesteringTabell.tsx`
· `DS` = `apps/web/src/app/dashbord/timer/[id]/page.tsx` · `M` = `apps/mobile/src/components/timer/`.

| | **1 «Del opp»** (`delJobb`) | **2 ✂ «Splitt timer-rad»** (`splittRad` / `splittRadEier`) | **3 ✂ «Splitt maskin-rad»** | **4 Mobil «Del opp raden»** |
|---|---|---|---|---|
| **Hvor** | Attesteringens kort (`RP:393-402`, skjema `RP:893-1019`). På w1-branchen også prosjektkortet (`DS:2864-2877`, `ProsjektkortDelOpp.tsx:28`) | Attestering (`AT:1260-1269`, `RP:278-290`); dagskort og prosjektkort (`DS:2207-2280`, ✂ `DS:3924, 4172, 4283, 4416`) | Samme steder (`AT:1266`, `DS:1492, 2261`). ✂ finnes også på tilleggsrad (`AT:1267`) | Dagskort og prosjektkort (`M/TimerSeksjon.tsx:519, 1071-1073`, `RadHandlinger.tsx:49`) |
| **Hvem** | Attestant: firmavalget «rediger ved attestering», ikke egen sedel, status `sent`, alle linjer venter (`D:10359-10376`). w1: også eieren på utkast/retur (`krevDelJobbTilgang`) | Attestant som 1 (`D:11902-11949`); eieren på utkast/retur (`D:12266-12278`) | Som 2 | Eieren, lokalt |
| **Input** | Ett klokkeslett → alltid to deler (`D:10309-10321`) | Fri liste ≥ 2 deler med prosjekt, lønnsart, fra–til, timer; summen må stemme (`D:4069-4148, 4521`) | Liste med maskin og timer; summen må stemme (`D:4127-4146`) | Timer pr. del; begge delene beholder originalens fra–til (`SplittRadModal.tsx:463-464`) |
| **Kort** | Kort B blir alltid et nytt prosjektkort (`D:10520`). Samme prosjekt, bare underprosjektet kan endres (`D:10381`) | Samme kort hvis prosjekt/byggeplass/underprosjekt er like, ellers nytt; kan gå til **annet prosjekt** (`D:11973-11996`) | Arver timeradens underprosjekt | Samme kort ved likt underprosjekt |
| **Maskin** | Timene deles A/B i vinduet (`D:10582-10611`) | Leder: alt blir på del 1. Eier: «Følger med» velger del (`D:4297, 12403-12436`) | Deles alene — Kenneths spørsmål | Del 1 beholder, del 2 får kopi |
| **Tillegg, utlegg, vare** | Blir i A (`D:10618-10645`); flyttes etterpå med «→ Kort B / ← Kort A» (`D:10690`) | Leder: del 1. Eier: «Følger med» | — | Flyttes hele til én del (`delOppLokal.ts:72-110`) |
| **Reise** | Blir i A (`D:10325-10326`) | Leder: del 1. Eier: «Følger med» | — | Får delens underprosjekt |
| **Pause** | Pausevinduet (`SP:46-59`, `jobb-deling.ts:72-81`) | Eier: pausevinduet (`DS:938-948, 2226`). **Attestering: ingen `pauseVindu` (`AT:1265`) → del 1 bærer (`SP:82`)** | — | Røres ikke; blir på del 1 |
| **Angre** | Ja, `angreDelJobb` (`D:10910`, `angreDelOpp.ts:20-26`); siste deling | Nei | Nei | Nei |
| **Spor i DB** | `parentRadId` på B, historikk, Activity `del_jobb` (`D:10529-10565, 10651-10674`) | Leder: `parentRadId`, historikk, Activity `splitt_rad` (`D:12069, 12160-12175`). **Eier: ingen** (`D:12186-12191`) | Som 2 | Ingen; `syncBatch` skriver vanlige rader |

**Prosjektkortet på w1-branchen har to varianter.** «Del opp» (1) er lagt til, men ✂ (2/3) står fortsatt på timerad,
maskin og tillegg (`DS:1470-1595`, `DS:4307` på `19947f9c`). Det bekrefter Kenneths «to varianter tror jeg».

**Pausen ved samme deling** (07–15, pause 30, delt kl. 11, pausevinduet starter 11:00):

| Variant | A / del 1 | B / del 2 | Hvorfor |
|---|---|---|---|
| 1 «Del opp» | 4,0 | 3,5 | Pausen går til delen med størst overlapp mot vinduet |
| 2 ✂ arbeider | 4,0 | 3,5 | Samme regel; siden sender pausevinduet |
| 2 ✂ attestering | **3,5** | **4,0** | Vinduet får ikke pausevindu; reserven «første del bærer» slår inn |
| 4 Mobil | fritt | fritt | Brukeren skriver timene; pausen blir på del 1 |

Forskjellen i attesteringen er en feil (samme regel skal gjelde alle tre steder, jf. funn 6). Med én variant forsvinner den.

**Funn fra runde 21 (w1-branchen):** etter omlasting forsvinner «→ Kort B / ← Kort A», fordi paret bare ligger i
sidens minne (`delPar` i useState, `DS:449` på `19947f9c`, steg 6). Serveren har det som trengs (Activity `del_jobb`).

**Eksisterende delte rader:** rader fra arbeiderens ✂ (web) og telefonens deling har ingen markør (`parentRadId`
settes ikke). De er vanlige rader og kan ikke skilles fra rader ført for hånd. Rader fra «Del opp» og attestantens ✂
har `parentRadId` og historikk. Ingen variant-bytte trenger å røre noen av dem.

#### B. Vedtatt variant — kortene A og B, punkt 1–6

**Punkt 1–6** (orkestrators ordre til w1, 2026-11-30, etter Kenneths endelige vedtak):
1. **Struktur:** hver del er et eget kort med alle sine felt (fra–til, lønnsart, maskin, vare, reise, tillegg,
   utlegg). Linjer flyttes med «→ Kort B» / «← Kort A». En linje med antall eller mengde kan flyttes delvis
   («flytt y enh → Kort B»); resten blir i kortet den kom fra (Kenneth 2026-11-30: *«1 ja, men jeg ønsker å kunne
   flytte y "enh"->kort B»*). Gjelder vare, tillegg og maskin; utlegg og reise flyttes hele (`flyttLinjeTilKort`,
   `delMengde`).
2. **Riktig kort ved deling:** linjene plasseres i kortet der tiden deres hører hjemme, med `fordelVedDelJobb`
   (`packages/shared/src/utils/delOpp.ts:151`, samme regel som «Følger med»). Vare deles forholdsmessig; tillegg og
   utlegg går hele til delen med flest timer; reisen går til delen den starter i (`reiseDelEtterTid`, Kenneth 2026-12-06
   «fordeles etter tid»; uten starttid ut → A, retur → B). Maskin følger vinduet. Brukeren flytter bare
   det som er feil. Gjelder også attesteringen: § 8.22-svaret «maskin og
   varer blir i A» er opphevet.
3. **Prosjekt og byggeplass** kan byttes på hvert kort.
4. **Pause** fordeles med `splittPause` (`ca9f12e7`).
5. **«Angre del opp»** står igjen etter omlasting. Paret utledes fra data, ikke fra sidens minne.
6. **Én komponent** for attestering, prosjektkort og dagskort. Splitt-vinduet fases ut overalt, også ✂ på maskinrad.

**Runde 22** (Kenneth 2026-12-01: kortmal *«ja»* · delt linje *«ja»* · *«Kortparet ser ut som vanlige kort, med en
liten markør?»* *«nei»* · maskintimer: blokkeringen var riktig):
- **Én kortmal overalt:** attesteringens kortoppsett, med nummererte rader 1 Fra–til · 2 Lønnsart · 3 Hva gjorde du ·
  4 Maskiner · 5 Varer · 6 Tillegg · 7 Utlegg · 8 Reise og «+» for maskin, vare, tillegg, utlegg og reise i hvert
  kort. Brukes i attesteringen, prosjektkortet, dagskortet og på sedelsiden. A og B står side om side og fyller
  bredden; når plassen ikke rekker, ruller paret vannrett.
- **Delt linje:** en linje som er delt mellom kortene, vises som «Kort A [x] · Kort B y» med ett felt. Endres A,
  regnes B ut. Alt tilbake i ett kort gir én linje igjen. Fordelingen står der linja står, også i attesteringen.
- **Kortparet er tydelig et par:** merket «Kort A»/«Kort B», «Delt» på delte linjer og i parets hode, og «Angre del
  opp» i parets hode.
- **Maskin:** fører ≤ arbeid står. En fordeling som gir maskin over arbeid i et kort, avvises.
- **Attestanten kan legge til linjer** (maskin, vare, tillegg, utlegg, reise) i et kort som venter. Linja merkes
  «Lagt til av {navn} {tid}».

**Det Kenneth så på test, og som punkt 1–6 bygger på** (`RP:393-402, 893-1019`, flytt `D:10690`, angre `D:10910`):
- **Starten:** «Del opp» på kortets Fra–til-linje. Vinduet har ett klokkeslett, timer for Kort A og Kort B,
  underprosjekt for B og maskintimer A/B.
- **Etter delingen:** Kort A og Kort B med de samme åtte linjene (Fra–til, Lønnsart, Hva gjorde du?, Maskiner, Varer,
  Tillegg, Utlegg, Reise). Linjene står i kortet tiden deres hører til (punkt 2). Hver linje har «→ Kort B» / «← Kort A»; en linje med antall eller mengde spør om hvor mye («Til Kort B: 1,00 av 3,00
  m3 · 2,00 m3 blir i Kort A»). Kort B har «Angre del opp».
- **Plassering:** side om side på web, som i attesteringen. Under hverandre på telefonen (§ 9.6).
- **Pausen:** én regel i alle innganger — delen med størst overlapp mot pausevinduet bærer pausen (`SP:46-59`,
  `jobb-deling.ts:72-81`). Pausen regnes på serveren, så web og telefon får samme svar. Avviket i attesteringens ✂
  (`AT:1265`, 3,5 / 4,0) forsvinner når ✂ fjernes.
- **Flytt og angre etter omlasting:** knappene hentes fra serveren (Activity `del_jobb`), ikke fra sidens minne. Det
  retter funnet fra runde 21 steg 6 (`delPar` i useState på w1).

#### C. Innføring pr. inngang

**Web: ✅ innført i `0346be7d`** (radene 1–5; ✂ og `SplittRadModal` er borte, se § E). Linjereferansene er fra
målingen 2026-11-30, før mergen. **Telefonen: 🔴 ikke bygget** (radene 6–7).

| Inngang (før `0346be7d`) | Hvor | Erstattes av | Kan ikke erstattes i dag |
|---|---|---|---|
| ✂ «Splitt timer-rad», attestant (`splittRad`) | Lønnsart-linja i attesteringens kort (`RP:278-290`, `AT:1265`); gammel visning `AttesteringDetalj_Edit.tsx:550` | «Del opp» på Fra–til, som står i samme kort. ✂ fjernes. Annet prosjekt eller byggeplass byttes på kortet (punkt 3); lønnsart rettes på kortets Lønnsart-linje (punkt 1) | Flere enn to deler: del Kort B igjen |
| ✂ «Splitt maskin-rad», attestant og arbeider | `AT:1266`; `DS:1492, 2261` | Maskintimer fordeles A/B i «Del opp», eller maskinen flyttes med «→ Kort B». ✂ fjernes (punkt 6) | Dele maskinen uten å dele jobben; timene rettes på maskinraden (✏) |
| ✂ på tilleggsrad, attestant | `AT:1267` | Tillegget flyttes helt eller delvis med «→ Kort B» (4 → 2 + 2: «flytt 2 → Kort B», punkt 1). ✂ fjernes, funksjonen blir | Dele ett tillegg i to i samme kort |
| ✂ «Splitt timer-rad», arbeider i dagskort (`splittRadEier`) | `DS:2207-2280`, ✂ `DS:3924, 4172, 4283, 4416` | «Del opp» for eieren på utkast/retur (`krevDelJobbTilgang`). ✂ fjernet. Dagskortet viser paret med `DagskortParKort` i kortmalen | Som første rad |
| Prosjektkortet, w1 (`19947f9c`) | «Del opp» `DS:2864-2877` og ✂ `DS:1470-1595, 4307` | «Del opp» blir; ✂ fjernet. Paret og flyttmålene kommer fra serveren (`delOppPar`, `velgFlyttMaal`) | — |
| Telefon, «Del opp raden» (`SplittRadModal`, `delOppLokal`, ORDRE 36b) | `M/TimerSeksjon.tsx:519, 1071-1073`, `RadHandlinger.tsx:49` | Kortene A og B, delt lokalt (§ 9.6). Splitt-vinduet fjernes, den lokale delingen blir | Synket vare uten nett (blir i A, med beskjed) |
| Telefon, «Del til eget kort» i Bekreft dag (`DelKortModal`) | `bekreft-dag.tsx:1613`, `kortIdForslag.ts:125` | B107 | Deler et forslag som ikke er lagret |

**Fjernet på web (meldt):** ✂ «Splitt timer-rad» i attestering, dagskort og prosjektkort; ✂ på maskin- og
tilleggsrad. **Fjernes på telefonen:** splitt-vinduet («Del opp raden»). Det ✂ kunne (annet prosjekt, egen lønnsart, dele et tillegg i antall) gjøres nå på kortet eller med delvis flytt
(punkt 1 og 3).

**Telefonen** ([§ 9.6](../mobil-timeforing-plan.md)): samme kort, delt lokalt. Bekreft dag har i tillegg en lokal deling
av et *forslag* (B107).

#### E. Én versjon som mal — bygget på web (✅ merget `0346be7d`, 2026-12-01)

> **Kenneth 2026-11-30, ordrett:** *«Denne er hentet i attestering på test-> denne burde utvikles som mal og
> gjenbrukes. Slik at vi bare lager en versjon»*

«Del opp» er bygget én gang og brukes i attesteringen, prosjektkortet, dagskortet og på sedelsiden. Forskjellene er
props. Målt på develop @ `72591f0a` (lest, ikke kjørt). `KD` = `apps/web/src/components/timer/del-opp/`.

| Del | Kode |
|---|---|
| **Felles regel** (server, web, telefon) | `packages/shared/src/utils/delOpp.ts`: `planleggJobbDeling` (`:60`, flyttet fra api), `delMengde` (`:112`, delvis flytt og delt linje), `fordelVedDelJobb` (`:151`, punkt 2). Eksporterer også pausen (`fordelPauseVedSplitt`, `timerForSplittDeler`) og `beregnDelOppFordeling` (`:20-21`). Test `delOpp.test.ts` |
| **Kortmalen** | `KortMal`, `KortRad`, `KortEtikett`, `KortLeggTil`, `KORT_RADER` (`apps/web/src/components/timer/kort/KortMal.tsx`) |
| **Vinduet** | `DelOppVindu`, `DelOppKnapp` (`KD/DelOppVindu.tsx:34, 169`) |
| **Paret** | `DelOppKortPar`, `KortRolleMerke` (`KD/DelOppKortPar.tsx:14, 33`); `useDelOppPar` (`KD/useDelOppPar.ts:53`) leser serverens `delOppPar` |
| **Flytt, hel eller delvis** | `FlyttTilKort`, `useFlyttTilKort`, `MengdeFlyttSkjema` (`KD/FlyttTilKort.tsx:166, 112, 64`); målene fra `velgFlyttMaal` (`apps/web/src/components/attestering/attestering-tabell.ts`) |
| **Delt linje** | `DeltLinjeFelt`, `DeltMerke` (`KD/DeltLinjeFelt.tsx:49, 30`) |
| **Angre** | `AngreDelOpp` (`KD/AngreDelOpp.tsx:12`) |
| **Prosjekt og byggeplass pr. kort** | `StedVelger` (`KD/StedVelger.tsx:53`); flytter jobben med `flyttJobb`, også for attestanten |
| **Attestantens «+»** | `LeggTilLinje` (`apps/web/src/components/attestering/LeggTilLinje.tsx:54`) |
| **Server** | `delJobb` (`D:10841`), `flyttLinjeTilKort` (`D:11283`), `fordelDeltLinje` (`D:11309`), `angreDelJobb` (`D:11375`), alle bak `krevDelJobbTilgang`. `hentMedId` og attesteringen sender `delOppPar` og `deltLinjer`, lest av aktivitetsloggen (`delOppParFra`, `deltLinjerFra`, `kortIdNaa` i `apps/api/src/services/timer/angreDelOpp.ts:447, 472, 134`). Ingen migrering |

- **Avvik fra spesifikasjonen 2026-11-30:** `delLinjeMengde` heter `delMengde`. `DelOppKortPar` har ingen
  `oppsett`-prop: paret står alltid side om side, med vannrett rullefelt. Delt linje og attestantens «+» kom til i
  runde 22.
- **Fjernet på web:** `SplittRadModal.tsx` og alle ✂. `splittRad` (`D:12380`) og `splittRadEier` (`D:12687`) står på
  serveren til telefonen er over (§ 9.6).
- **Funksjoner som forsvinner (godtatt av orkestrator 2026-12-01):** dele i tre eller flere deler i ett vindu (del Kort
  B igjen); dele maskin uten jobben; dele et tillegg i antall uten par (gjøres med «Del opp» og delvis flytt, B105).
- Tester og detaljer: [timer.md](../timer.md) § «Del opp» for arbeideren.

#### D. Spørsmål til Kenneth

**B105, B106 og B108 — avgjort av punkt 1–6 (2026-11-30):**
- **B105** (✂ på maskin- og tilleggsrad bort): ✂ bort, punkt 6. **Funksjonen blir:** ett tillegg deles i antall
  (4 → 2 + 2) med delvis flytt til Kort B (punkt 1; Kenneth 2026-11-30: *«2 nei, se kommentar i til 1»*). Maskinen
  følger timeraden (punkt 2) eller flyttes helt eller delvis med «→ Kort B».
- **B106** (Kort B annet prosjekt): ja, punkt 3. Prosjekt og byggeplass byttes på kortet, ikke i vinduet.
- **B108** (egen lønnsart i vinduet): nei, punkt 1. Lønnsarten rettes på Kort B sin Lønnsart-linje.

**B107 — Telefonen: skal «Del til eget kort» i Bekreft dag bli samme «Del opp»?**
- *Skjermen i dag:* i Bekreft dag (GPS-veien) kan arbeideren dele et *forslag* i to kort ved et klokkeslett før noe er
  lagret. Det virker uten nett. «Slå sammen» angrer.
- *Ved ja:* samme vindu og ord som «Del opp», men delingen gjelder forslaget og skjer lokalt. Den virker uten nett, som
  «Del opp» ellers på telefonen (§ 9.6).
- *Ved nei:* Bekreft dag beholder dagens «Del til eget kort» med eget vindu.
- *Anbefaling:* ja. Samme vindu for brukeren; lokal fordi ingenting er lagret ennå.

**B103 — Hva skjer med eksisterende delte rader?** (w1 beskriver det også i sin løsningsbeskrivelse)
- *Skjermen i dag:* rader fra arbeiderens ✂ og telefonens deling er vanlige rader uten markør. Rader fra «Del opp» og
  attestantens ✂ har `parentRadId` og historikk.
- *Ved «la stå»:* ingenting endres. «Angre del opp» virker som før der den finnes.
- *Ved «slå sammen»:* ikke mulig for umerkede rader; vi kan ikke se hvilke som hørte sammen.
- *Anbefaling:* la stå. Ingen migrering.

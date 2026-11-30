> Del av [Timeføring på web — plan med bilder](../web-timeforing-plan.md): § 4.21. Gjelder også telefonen
> ([mobil-timeforing-plan.md § 9.6](../mobil-timeforing-plan.md)).

### 4.21 Én variant av oppdeling av timer — forslag med bilder

🟡 **FORSLAG 2026-11-30, ikke vedtatt, ikke bestilt.** Web og telefon, arbeider og attestant. Ingen kode.

> **Kenneth 2026-11-30, ordrett** (testpanel runde 21):
> - steg 9: *«vi har to varianter av splitting av timer -> jeg ønsker en variant. en i attestering og en annen i
>   bl.annet dagskort. nå i prosjektkort har vi også to varianter tror jeg»*
> - steg 7 (splitt maskinrad): *«er dette en fornuftig splitt -> bør ikke denne kun følge en timerad?»*
> - steg 5: avvik på «Del opp» i prosjektkortet (*«agenten har rett»*): vinduet var ikke det samme som i
>   attesteringen, og tillegget sto ikke under «følger med».

**Bilde:** [`skisser-web-timeforing/delopp.png`](../skisser-web-timeforing/delopp.png) (kilde
`skisser-delopp.html`). Øverst dagens fire varianter, nederst forslag A: vinduet, kortene etter delingen og pausen.
Skissene er tegnet etter koden og runde 21, ikke etter skjermbilder.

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

#### B. Forslag, rangert

**A — Én «Del opp» overalt (anbefalt).** Attesteringens «Del opp» blir eneste måte å dele timer på, for arbeider og
attestant, på web og telefon.
- **Vinduet:** ett klokkeslett. Kort A og kort B vises med fra–til og timer. Kort B velger prosjekt (B106) og
  underprosjekt. Under «Følger med» står maskinens timer for A og B, tillegg, utlegg og vare med valg A/B, og reisen
  «blir i A». Samme innhold på telefonen, i samme type vindu som vare-vinduet (§ 9.6).
- **Etter delingen:** to kort under hverandre. Hver linje har «→ Kort B / ← Kort A», og kort B har «↶ Angre del opp».
  Knappene hentes fra serveren, så de står også etter omlasting.
- **Pausen:** følger pausevinduet overalt (regelen i `SP:46-59`).
- **Maskin og tillegg:** følger timeraden (B105). Maskintimer fordeles i vinduet; ✂ på maskin- og tilleggsrad fjernes.
- **Tre deler:** del kort B en gang til. Angre gjelder siste deling.
- **Annen lønnsart på en del** (i dag i ✂): rettes på raden i kortet etterpå. Arbeideren redigerer raden; attestanten
  bruker retting ved attestering, som tar lønnsart (`rettRadFelt`, `D:11547`, felt `lonnsartId` `D:11556`).
- **Uten nett (telefon):** «Del opp», flytting og angre er grå med «Del opp krever nett» (§ 9.6).
- **Forsvinner (meldt):** ✂ «Splitt timer-rad» (attestering, dagskort, prosjektkort), ✂ «Splitt maskin-rad» og
  tilleggsrad, telefonens lokale «Del opp raden», del til annet prosjekt i samme vindu (erstattes av B106), og annen
  lønnsart i samme vindu (erstattes av retting etterpå).
- **Bygg:** middels. Tilgangen for eieren finnes på w1 (`krevDelJobbTilgang`). Nytt: «Følger med» for tillegg/utlegg/vare
  i vinduet, prosjektvalg for kort B, knappene fra serveren, fjerning av ✂ tre steder, telefonen (M5).

**B — ✂ «Splitt timer-rad» overalt.** «Del opp» fjernes.
- Fri liste med deler, prosjekt og lønnsart pr. del.
- **Mot:** ingen angre, ingen kort B, arbeiderens deling gir ingen spor, og «→ Kort B» forsvinner. Kenneth valgte
  attesteringens «Del opp» for telefonen (§ 9.6: *«Personlig liker bedre oppdelingen i attestering vininduet»*).
- **Ikke anbefalt.**

**C — Begge, med fast rolle.** «Del opp» for å dele en jobb i to kort; ✂ bare hos attestanten for lønnsart på deler.
- **Mot:** to varianter, som Kenneth ikke vil. Lønnsart kan alt rettes på raden.
- **Ikke anbefalt.**

| | Én variant | Angre | Kort B | Lønnsart pr. del | Annet prosjekt | Spor i DB |
|---|---|---|---|---|---|---|
| **A** | ✅ | ✅ | ✅ | rettes etterpå | ✅ (B106) | ✅ |
| **B** | ✅ | ❌ | ❌ | ✅ i vinduet | ✅ | bare attestant |
| **C** | ❌ | delvis | ✅ | ✅ attestant | ✅ | delvis |

#### C. Anbefaling

**A.** Det er én variant, slik Kenneth ba om, og den Kenneth alt har valgt for telefonen. Den er den eneste med angre
og med spor i databasen for både arbeider og attestant. Pausen får én regel, og feilen i attesteringen forsvinner. To
ting som ✂ kan i dag, beholdes på en annen måte: annet prosjekt via kort B (B106), og lønnsart via retting av raden.

**Konsekvens for mobil-vedtaket § 9.6:** ingen endring i vedtaket. § 9.6 sier allerede «samme som web» og «krever
nett». A gjør bare web lik det § 9.6 sier, og fjerner ✂ på web også. Det eneste nye spørsmålet for telefonen er
«Del til eget kort» i Bekreft dag (B107).

#### D. Spørsmål til Kenneth

**B104 — Én variant: A, B eller C?**
- *Skjermen i dag:* «Del opp» i attesteringen (attestant, sendt dag) og ✂ «Splitt timer-rad» i attestering, dagskort
  og prosjektkort. Telefonen har sin egen lokale deling. På w1 har prosjektkortet begge.
- *Ved A:* bare «Del opp» overalt, med kort B, flytt og angre. ✂ forsvinner fra alle steder (meldt). Lønnsart på en
  del rettes på raden etterpå.
- *Ved B:* bare ✂ overalt. «Del opp», kort B og angre forsvinner.
- *Ved C:* begge blir, ✂ bare hos attestanten.
- *Anbefaling:* A.

**B105 — Skal maskin (og tillegg) bare følge timeraden, uten egen deling?**
- *Skjermen i dag:* ✂ på maskinraden deler maskinen alene i nye rader med egne timer (attestant og arbeider). ✂ finnes
  også på tilleggsraden i attesteringen.
- *Ved ja:* ✂ på maskin og tillegg fjernes (meldt). Maskintimer fordeles A/B i «Del opp», og en maskin eller et
  tillegg flyttes med «→ Kort B». Vil man endre timer på en maskin uten å dele jobben, redigeres maskinraden.
- *Ved nei:* maskin og tillegg beholder egen deling ved siden av «Del opp».
- *Anbefaling:* ja. Maskinen hører til jobben den står på (maskin = antall timer etter skjønn, vedtak 2026-11-21).

**B106 — Skal kort B kunne være et annet prosjekt?**
- *Skjermen i dag:* «Del opp» lar kort B bytte bare underprosjekt. ✂ lar en del gå til et annet prosjekt.
- *Ved ja:* kort B har nedtrekk for prosjekt og underprosjekt. Attestanten må ha attesteringsrett på begge prosjektene.
  Serveren må utvides (`validerEcoForFlytt`, `D:10381`).
- *Ved nei:* kort B er alltid samme prosjekt. Feil prosjekt rettes ved å endre prosjekt på raden i kort B.
- *Anbefaling:* ja. Det er det ✂ brukes til i dag ved feilført prosjekt, og uten det fjerner A en funksjon.

**B107 — Telefonen: skal «Del til eget kort» i Bekreft dag bli samme «Del opp»?**
- *Skjermen i dag:* i Bekreft dag (GPS-veien) kan arbeideren dele et *forslag* i to kort ved et klokkeslett før noe er
  lagret (`bekreft-dag.tsx:1613`, `kortIdForslag.ts:125`). Det virker uten nett fordi ingenting er lagret. «Slå sammen»
  angrer.
- *Ved ja:* samme vindu og ord som «Del opp», men den deler forslaget lokalt. Den virker uten nett. Det er et unntak fra
  «telefonen deler aldri lokalt» i § 9.6, og gjelder bare forslag som ikke er lagret.
- *Ved nei:* Bekreft dag beholder dagens «Del til eget kort» med eget vindu.
- *Anbefaling:* ja. Samme vindu for brukeren; lokal fordi ingenting er lagret ennå.

**B103 — Hva skjer med eksisterende delte rader?** (stilt i § 9.6, nå målt)
- *Skjermen i dag:* rader fra arbeiderens ✂ og telefonens deling er vanlige rader uten markør. Rader fra «Del opp» og
  attestantens ✂ har `parentRadId` og historikk.
- *Ved «la stå»:* ingenting endres. Vanlige rader vises som vanlige rader. «Angre del opp» virker som før for de som
  har det.
- *Ved «slå sammen»:* ikke mulig for umerkede rader; vi kan ikke se hvilke som hørte sammen.
- *Anbefaling:* la stå. Ingen migrering.

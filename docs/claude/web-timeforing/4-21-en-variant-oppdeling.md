> Del av [Timeføring på web — plan med bilder](../web-timeforing-plan.md): § 4.21. Gjelder også telefonen
> ([mobil-timeforing-plan.md § 9.6](../mobil-timeforing-plan.md)).

### 4.21 «Del opp» i alle splitt-vinduer — innføring

🔴 **VEDTATT 2026-11-30: attesteringens «Del opp» i alle splitt-vinduer, ikke bygget.** Web og telefon, arbeider og
attestant. Ingen kode bestilt. Spørsmålene B103 og B105–B108 er åpne. § E: én versjon som mal.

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

#### B. Vedtatt variant — attesteringens «Del opp»

Det Kenneth så på test (`RP:393-402, 893-1019`, flytt `D:10690`, angre `D:10910`):
- **Starten:** «Del opp» på kortets Fra–til-linje. Vinduet har ett klokkeslett, timer for Kort A og Kort B,
  underprosjekt for B og maskintimer A/B.
- **Etter delingen:** Kort A og Kort B med de samme åtte linjene (Fra–til, Lønnsart, Hva gjorde du?, Maskiner, Varer,
  Tillegg, Utlegg, Reise). Hver linje har «→ Kort B» / «← Kort A»; en vare spør om mengde («Til Kort B: 1,00 av 3,00
  m3 · 2,00 m3 blir i Kort A»). Kort B har «Angre del opp».
- **Plassering:** side om side på web, som i attesteringen. Under hverandre på telefonen (§ 9.6).
- **Pausen:** én regel i alle innganger — delen med størst overlapp mot pausevinduet bærer pausen (`SP:46-59`,
  `jobb-deling.ts:72-81`). Pausen regnes på serveren, så web og telefon får samme svar. Avviket i attesteringens ✂
  (`AT:1265`, 3,5 / 4,0) forsvinner når ✂ fjernes.
- **Flytt og angre etter omlasting:** knappene hentes fra serveren (Activity `del_jobb`), ikke fra sidens minne. Det
  retter funnet fra runde 21 steg 6 (`delPar` i useState på w1).

#### C. Innføring pr. inngang

| Inngang i dag | Hvor | Erstattes av | Kan ikke erstattes i dag |
|---|---|---|---|
| ✂ «Splitt timer-rad», attestant (`splittRad`) | Lønnsart-linja i attesteringens kort (`RP:278-290`, `AT:1265`); gammel visning `AttesteringDetalj_Edit.tsx:550` | «Del opp» på Fra–til, som står i samme kort. ✂ fjernes | Del på **annet prosjekt** (B106). Del med **egen lønnsart** (B108). Flere enn to deler: del Kort B igjen |
| ✂ «Splitt maskin-rad», attestant og arbeider | `AT:1266`; `DS:1492, 2261` | Maskintimer fordeles A/B i «Del opp», eller maskinen flyttes med «→ Kort B». ✂ fjernes (B105) | Dele maskinen uten å dele jobben (B105) |
| ✂ på tilleggsrad, attestant | `AT:1267` | Tillegget flyttes med «→ Kort B». ✂ fjernes (B105) | Dele ett tillegg i to |
| ✂ «Splitt timer-rad», arbeider i dagskort (`splittRadEier`) | `DS:2207-2280`, ✂ `DS:3924, 4172, 4283, 4416` | «Del opp» for eieren på utkast/retur (`krevDelJobbTilgang`, finnes på w1). ✂ fjernes | Som første rad. **Ikke målt:** hvordan dagskortet viser Kort B i dagskort-modus; måles i ordren |
| Prosjektkortet, w1 (`19947f9c`) | «Del opp» `DS:2864-2877` og ✂ `DS:1470-1595, 4307` | «Del opp» blir; ✂ fjernes. Flytt-knappene hentes fra serveren | — |
| Telefon, «Del opp raden» (`SplittRadModal`, `delOppLokal`, ORDRE 36b) | `M/TimerSeksjon.tsx:519, 1071-1073`, `RadHandlinger.tsx:49` | «Del opp» via serveren, krever nett (§ 9.6). Lokal deling fjernes | Deling uten nett (vedtatt § 9.6: brukeren får beskjed) |
| Telefon, «Del til eget kort» i Bekreft dag (`DelKortModal`) | `bekreft-dag.tsx:1613`, `kortIdForslag.ts:125` | B107 | Deler et forslag som ikke er lagret |

**Fjernes (meldt):** ✂ «Splitt timer-rad» i attestering, dagskort og prosjektkort; ✂ på maskin- og tilleggsrad;
telefonens lokale «Del opp raden». Det ✂ kan og «Del opp» ikke kan, står som B106 og B108.

**Mobil-vedtaket § 9.6** står ved lag. Målingen endrer det bare på ett punkt: Bekreft dag har en lokal deling av et
*forslag* (B107).

#### E. Én versjon som mal — komponenter, felles regel og server (🔴 ikke bygget)

> **Kenneth 2026-11-30, ordrett:** *«Denne er hentet i attestering på test-> denne burde utvikles som mal og
> gjenbrukes. Slik at vi bare lager en versjon»*

**Kravet:** «Del opp» bygges én gang og brukes overalt. Ingen kopier eller varianter. Forskjeller mellom bruksstedene
styres med props.

**Målt — der logikken er dobbel i dag** (w1 @ `19947f9c`, develop @ `1a577963`):

| Det som skal finnes én gang | Attesteringen | Prosjektkortet (w1) |
|---|---|---|
| Vinduet | `DelOppSkjema` (`components/attestering/DelOpp.tsx:35`, flyttet dit på w1) | `DelOppIKort` (`ProsjektkortDelOpp.tsx:28`) pakker inn `DelOppSkjema`, med egen underprosjekt-spørring (`:40`) |
| Flytt med mengde | `FlyttKnapp`, `VareFlyttSkjema` (`DelOpp.tsx:179, 211`) + egen mutasjon (`RegistreringPanel.tsx:232-238`) | `MedFlytt` med egen mutasjon og egen mengde-state (`ProsjektkortDelOpp.tsx:105-118`) |
| Angre | Egen knapp og mutasjon (`RegistreringPanel.tsx:253-254, 347`) | `AngreDelOppKnapp` med egen mutasjon (`ProsjektkortDelOpp.tsx:71-74`) |
| Paret A/B | `aapenKort.par` i sidens minne (`AttesteringTabell.tsx:229, 634`), side om side `:917` | `delPar` i sidens minne (`page.tsx:448`), `rolleIPar` (`ProsjektkortDelOpp.tsx:22`) |

**Felles feil:** begge holder paret A/B bare i sidens minne. Etter omlasting forsvinner «→ Kort B / ← Kort A» og
side-om-side, både i attesteringen og i prosjektkortet (runde 21 steg 6). Serveren kjenner paret (Activity `del_jobb`
med `kortIdA` og `kortIdB`, `D:10658`; w1 `D:10737-10745`), men sender bare B-kortene (`angreDelOppKort`).

**Web — én komponentfamilie i `apps/web/src/components/timer/del-opp/`** (ut av `attestering/`, fordi den brukes
overalt):

| Komponent | Erstatter | Props |
|---|---|---|
| `DelOppVindu` | `DelOppSkjema` og `DelOppIKort` | `sheetId`, `kortId`, `tidsrom: { fra, til }`, `projectId`, `eco` (nåværende underprosjekt), `rolle: "attestant" \| "eier"`, `onAvbryt`, `onDelt(kortIdB)`. Henter underprosjektene selv |
| `DelOppKortPar` | Side-om-side i `AttesteringTabell.tsx:917` og prosjektkortets par | `par: { a, b }`, `kortA: ReactNode`, `kortB: ReactNode`, `oppsett: "side" \| "under"` (attesteringen: side om side fra ca. 1 280 px; prosjektkortet: Kenneth avgjør i testen). Viser merket «Kort A»/«Kort B» og `AngreDelOpp` på B |
| `FlyttTilKort` | `FlyttKnapp`, `VareFlyttSkjema`, `MedFlytt` og mutasjonen i `RegistreringPanel.tsx:232-238` | `sheetId`, `radType`, `radId`, `parRolle: "a" \| "b"`, `tilKortId`, `vare?: { antall, enhet }`, `onFlyttet`. Én mutasjon (`flyttLinjeTilKort`) |
| `AngreDelOpp` | Knappen i `RegistreringPanel.tsx:253-254, 347` og `AngreDelOppKnapp` | `sheetId`, `kortIdB`, `onAngret(kortIdA)`. Én mutasjon (`angreDelJobb`) |
| `useDelOppPar(sedel)` | `aapenKort.par` og `delPar` i sidens minne | Leser paret fra serveren (`sedel.delOppPar`, under). Gir `rolleFor(kortId)` og `partner(kortId)` |

- **`rolle`** styrer bare tekst og hvilke spørringer som oppdateres etterpå. Begge rollene bruker samme prosedyrer;
  serveren avgjør tilgangen.
- **Bruksstedene:** attesteringen (`RegistreringPanel`, `AttesteringTabell`), prosjektkortet og dagskortet (`[id]/page.tsx`)
  bruker familien. Ingen egen innpakning med egen logikk.
- **Fjernes når familien er på plass:** `ProsjektkortDelOpp.tsx` (hele), `DelOpp.tsx` i `attestering/` (flyttes),
  den egne flytt- og angre-koden i `RegistreringPanel.tsx`, og `aapenKort.par`/`delPar`.

**Felles regel — `packages/shared/src/utils/delOpp.ts`** (ny), brukt av server, web og telefon:
- **Flyttes fra api:** `planleggJobbDeling` med typene `JobbTimerRad`, `JobbDeltRad`, `JobbDelingPlan`,
  `JobbDelingFeil` (`apps/api/src/routes/timer/jobb-deling.ts:1-89`). Feilteksten `JOBB_DELING_FEILTEKST` (`:90`)
  blir i18n-nøkler. Testene `jobb-deling.test.ts` flyttes med.
- **Ny:** `delVareMengde(antall, mengde?)` → `{ tilB, blirIgjen } | feil`. Regelen står i dag inne i
  `flyttLinjeTilKort` (`D:10819-10831`: avrunding til 2 desimaler, 0 < mengde ≤ antall, hel linje når mengden
  mangler). Web og telefon bruker den til «1,00 av 3,00 m3 · 2,00 m3 blir i Kort A».
- **Står allerede i shared og brukes som de er:** pausen (`fordelPauseVedSplitt`, `splittPause.ts:15`;
  `pauseVinduForDag`, `pauseBeregning.ts:129`), maskinfordelingen (`foreslaMaskinDeling`, `erGyldigMaskinDeling`,
  `maskinDeling.ts:23, 38`) og maskinvakten (`beregnJobbMaskinBrudd`, `maskinKapasitet.ts:144`). `delOpp.ts`
  eksporterer dem samlet, så bruksstedene har én inngang.

**Server — én prosedyre-familie** (som w1 har gjort): `delJobb`, `flyttLinjeTilKort` og `angreDelJobb` bak
`krevDelJobbTilgang` (w1 `D:943`). Endringer:
- `delJobb` importerer `planleggJobbDeling` fra shared, og `flyttLinjeTilKort` bruker `delVareMengde`.
- **Nytt felt `delOppPar: { kortIdA, kortIdB }[]`** på sedelen, i `hentMedId` og i attesteringens liste. Det leses fra
  Activity `del_jobb`, samme kilde som `angreDelOppKort` (`angreDelOpp.ts`, `delOppOpphav` `:118`). Det gir paret
  etter omlasting. `angreDelOppKort` kan bli stående som i dag eller utledes av det nye feltet.

**Telefonen** kan ikke bruke web-komponentene (React Native). Den får samme oppbygging og navn i
`apps/mobile/src/components/timer/del-opp/` (`DelOppVindu`, `DelOppKortPar`, `FlyttTilKort`, `AngreDelOpp`,
`useDelOppPar`), samme regel fra `delOpp.ts` og samme prosedyrer (§ 9.6). Vinduet har samme type som vare-vinduet.
Kortene står under hverandre.

**Rekkefølge:** shared-regelen og `delOppPar` først (server), så web-familien med attesteringen som første bruker,
så prosjektkort og dagskort, så telefonen (M5). w1 sin retur bruker familien fullt ut (orkestrators ordre til w1).

#### D. Spørsmål til Kenneth

**B105 — Skal ✂ på maskinrad (og tilleggsrad) bort?**
- *Skjermen i dag:* ✂ på maskinraden deler maskinen alene i nye rader med egne timer (attestant og arbeider).
  Tilleggsraden har ✂ i attesteringen.
- *Ved ja:* ✂ forsvinner på maskin og tillegg (meldt). Maskinen følger timeraden: timene fordeles A/B når jobben
  deles, eller maskinen flyttes med «→ Kort B». Skal timene på en maskin endres uten å dele jobben, redigeres
  maskinraden (✏).
- *Ved nei:* ✂ blir stående på maskin og tillegg ved siden av «Del opp». Da er det to splitt-vinduer igjen.
- *Anbefaling:* ja. Maskinen hører til jobben den står på (maskin = antall timer etter skjønn, vedtak 2026-11-21), og
  ja gir én variant.

**B106 — Skal Kort B kunne være et annet prosjekt?**
- *Skjermen i dag:* «Del opp» lar Kort B bytte bare underprosjekt (`validerEcoForFlytt`, `D:10381`). ✂ lar en del gå
  til et annet prosjekt (`D:11973-11996`).
- *Ved ja:* vinduet får nedtrekk for prosjekt på Kort B. Attestanten må ha attesteringsrett på begge prosjektene.
  Serveren må utvides.
- *Ved nei:* Kort B er alltid samme prosjekt. Feilført prosjekt rettes ved å endre prosjekt på raden.
- *Anbefaling:* ja. Det er det ✂ brukes til ved feilført prosjekt i dag, og uten det forsvinner en funksjon.

**B108 — Skal Kort B kunne få egen lønnsart i «Del opp»-vinduet?**
- *Skjermen i dag:* ✂ har lønnsart pr. del, f.eks. 07–15 timelønn og 15–17 overtid 50 %. «Del opp» beholder
  lønnsarten; den rettes på Lønnsart-linja i kortet etterpå (✏; attestant `rettRadFelt`, `D:11547`, felt
  `lonnsartId` `D:11556`).
- *Ved ja:* vinduet får et nedtrekk «Lønnsart» på Kort B. Ett steg.
- *Ved nei:* del først, så ✏ på Lønnsart i Kort B. To steg, men vinduet er enklere.
- *Anbefaling:* nei. Overtid regnes fra uka (ukeregnestykket), og lønnsart pr. del er sjelden. Retting på linja finnes
  allerede i samme kort.

**B107 — Telefonen: skal «Del til eget kort» i Bekreft dag bli samme «Del opp»?**
- *Skjermen i dag:* i Bekreft dag (GPS-veien) kan arbeideren dele et *forslag* i to kort ved et klokkeslett før noe er
  lagret. Det virker uten nett. «Slå sammen» angrer.
- *Ved ja:* samme vindu og ord som «Del opp», men delingen gjelder forslaget og skjer lokalt. Den virker uten nett. Det
  er et unntak fra «krever nett» i § 9.6, og gjelder bare det som ikke er lagret.
- *Ved nei:* Bekreft dag beholder dagens «Del til eget kort» med eget vindu.
- *Anbefaling:* ja. Samme vindu for brukeren; lokal fordi ingenting er lagret ennå.

**B103 — Hva skjer med eksisterende delte rader?** (stilt i § 9.6, nå målt)
- *Skjermen i dag:* rader fra arbeiderens ✂ og telefonens deling er vanlige rader uten markør. Rader fra «Del opp» og
  attestantens ✂ har `parentRadId` og historikk.
- *Ved «la stå»:* ingenting endres. «Angre del opp» virker som før der den finnes.
- *Ved «slå sammen»:* ikke mulig for umerkede rader; vi kan ikke se hvilke som hørte sammen.
- *Anbefaling:* la stå. Ingen migrering.

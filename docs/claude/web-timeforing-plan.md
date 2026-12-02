---
name: web-timeforing-plan
description: Timeføring på web. § 3 er dagens funksjon målt i koden (arbeider, «Del opp», attestering) og avvikene mellom prosjektkort- og dagskort-modus som påvirker attesteringen (AV1–AV7). Begrepene står i § 0, Kenneths gjeldende vedtak i § 8.20–8.22, rekkefølge og historikk for det som er bygget i § 9, og forslag med bilder i § 4. Reisevinduet står bare i vedtak-timer-web.md § Reisevinduet.
sist_verifisert_mot_kode: 2026-12-02 (§ 3 hele: develop @ `511bb243`, lest, ikke kjørt; prod `d902fe78` mangler `20ebb14f` og `ab16a149`, merket 🟡 i § 3). Målingene i § 4 og § 9 står med egen hash i sin seksjon.
eier: fabel (plan) — orkestrator gater kode; Kenneth har besvart B1–B49 (§ 8); B68–B71 («Del opp» med begge kortene åpne, § 4.16 del G) er besvart med ja 2026-11-23 (§ 8.23); B72 og B73 (varer og utlegg fra attestanten, og merket «Lagt til av» og «Korrigert av») er besvart med ja 2026-11-23 (§ 8.24); B74 (flytte en linje når et kort åpnes alene, § 4.16 del G) er besvart med ja 2026-11-23 (§ 8.25); versjon 22 (attesteringen, § 4.17): B50–B62 er besvart 2026-11-23 (§ 8.27), B63 og B64 er dekket av B68–B72; B53 (lesningen bekreftet) og B79–B85 er besvart 2026-11-24 (§ 8.28); B65–B67 (A), B86 og B87 (ja) er besvart 2026-11-24 (§ 8.29); B88 er besvart med ja 2026-11-24 (§ 8.30); versjon 24 (slettede og korrigerte linjer som egen visning, § 4.18): B76–B78 er besvart 2026-11-23 med ja, nei og ja (§ 8.26)
status: 🟡 2026-12-02, versjon 26 — § 3 er dagens timer på web (develop `511bb243`; prod `d902fe78` + W-B93, V0, dagssum og A/B-merke som ikke er deployet). Bygget og merget står i § 3, § 9 og FUNKSJONSENDRINGER.md. Ikke bygget: B99 A (dagvelger, § 4.19), § 4.20 (månedsoversikt), telefonens «Del opp» (§ 4.21). Åpent til Kenneth: § 8. AV1 og AV2 er lukket (`20ebb14f`); AV4 er besvart (B116 nei, W-B116). Versjonshistorikken 1–24 står i git (`git show c56fcf97:docs/claude/web-timeforing-plan.md`).
---

# Timeføring på web — dagens funksjon og plan med bilder

> **Bestilt av Kenneth 2026-11-17** etter test av develop `3b0f1abb` på test.sitedoc.no: *«hvorfor er ikke arbeidstimer
> og maskintimer som hører sammen på samme linje? maskintimer registreringen fra til trengs ikke … registrering av
> dagseddel på web er jo ikke slik vi har det på mobilen … Du må levere ny plan med bilder i strukturert rekkefølge!
> WEB-> registrering av timer. Bilde 1->Bilde2 ....til registrering er ferdig. registrering skal være minimum trykk og
> valg. Skriv tekst sammen med bildet for hvor vi henter preutfylt informasjon og hvorfor.»*
>
> **Scenario:** en arbeider jobber 07:00–15:30, bruker Volvo i 4 timer og 4 m3 betong.
>
> **Bildene:** [`skisser-web-timeforing/`](skisser-web-timeforing/) — `bilde-1.png` … `bilde-9.png`, og alle ni
> samlet i `oversikt.png`. Kilde: `skisser.html`. Bildene er skisser av forslaget, ikke skjermbilder av noe som er bygget.
> Bilde 1–5 er føringen, 6–8 attesteringen, og 9 firmainnstillingene som styrer føringen.
> **Versjon 5:** dagsvisningen i attesteringen (B14) står i `b14-sammenlikning.png` — i dag og alternativ A, B og C
> side om side — og enkeltvis i `b14-idag.png`, `b14-a.png`, `b14-b.png` og `b14-c.png`. Kilde: `skisser-b14.html`.
>
> **Vedtak som står:** spec `prosjektkort-kortid-spec.md` § 12 — R3 (én linje), R24 (sperren), G5, H12 og H13, og B4 i
> § 10 (maskin-tak pr. kort i skjermen). Planen bygger på dem. Der planen går lenger, står avviket i § 4.1 med
> hjemmelen fra Kenneth. Det som fortsatt er åpent, står i § 8.
> **Versjon 6:** Kenneths ord 19.11. om maskintimer (§ 8.6 punkt 2) går lenger enn B4. Forslaget står i § 4.4 (w9).
> **Versjon 7:** bilde 6 og 7 er tegnet før B13 A, B14 A og § 8.6 punkt 1. Slik de gjelder nå, står de i
> `ks-attestering.png` (§ 4.5). Kilde: `skisser-ks.html`.
> **Versjon 8:** `ks-attestering.png` er tegnet om etter Kenneths svar på B24–B28 (§ 8.8) og viser firmaets
> attestering slik en prosjektleder ser den (§ 4.6). Hover-tekstene i venstremargen står i § 4.8.
> **Versjon 9:** `ks-attestering.png` er tegnet om etter svarene på B29–B31 (§ 8.9): «Attestering» finnes bare
> under Firma (§ 4.10), kortet viser alltid beskrivelsen (§ 4.9), og reisen står under prosjektet sitt (§ 4.7).
> **Versjon 10:** `ks-attestering.png` er tegnet om etter svarene på B32–B33 (§ 8.10): reisen ligger i jobbens
> kort og attesteres med jobben (§ 4.11).
> **Versjon 11:** `ks-attestering.png` er tegnet om etter svaret på B34 (§ 8.11): reisen viser underprosjektet
> den er ført på når det avviker fra jobbens, og kortet har «Føres på» under «Reise» (§ 4.11 del C). ⚠️ «Føres på» er tatt ut i w15f; reisen rettes med ✎ (§ 8.20).
> **Versjon 12:** dagssiden på PC etter Kenneths test 20.11. står i `v12-jobbkort.png` (§ 4.13): dagen slik den
> er i dag, og slik den blir med ett kort pr. jobb. Kilde: `skisser-v12.html`. Bildet erstatter bilde 5 for
> dagssiden; bilde 2–5 gjelder som innhold og rekkefølge.
> **Versjon 13:** tilbake-knappene på web er revidert (§ 4.14, w14). Ingen nye bilder.
> **Versjon 14:** testfunnene 20.11. (§ 4.15, w15) står i `v14-fa.png` (kortet etter «+ Registrer timer»),
> `v14-fb.png` (reisevinduet) og `v14-fc.png` (reisen i kortet) — i dag og alternativene side om side.
> Kilde: `skisser-v14.html`.
> **Versjon 15:** etter svarene på B41–B43 (§ 8.18) står de nye valgene i `v15-b44.png` (først reise til annet
> kontor), `v15-b45.png` (kortet med bare reise) og `v15-reisevindu.png` (reisevinduet der systemet foreslår
> og arbeideren retter sted og tid). Etter orkestratorens tillegg samme dag: `v15-b44.png` er returen hjem
> (B44), og reise til annet kontor står i `v15-kontor.png` (⚠️ egen regel for annet kontor er utgått, § 8.22 punkt 2). Kilde: `skisser-v15.html`. Alternativ B i `v14-fc.png` er det som ble
> vedtatt for B43.
> **Versjon 16:** etter svarene på B44–B46 (§ 8.19) står «Flytt til …» på reiselinja i `v16-flytt.png` (⚠️ utgått, § 8.20), og de
> to nye spørsmålene i `v16-b47.png` (firmaets utgangspunkt for returen) og `v16-b48.png` (reise uten
> underprosjekt). Kilde: `skisser-v16.html`. Alternativ A i `v15-b44.png` er utgangspunktet som ble vedtatt
> for B44, og alternativ A i `v15-b45.png` er det som ble vedtatt for B45.
> **Versjon 17:** etter Kenneths forenkling (§ 8.20) står reiselinja i `v17-reiselinje.png`: pennen åpen på
> dagssiden, og samme penn med de samme fem feltene på reiselinja i attesteringen. Kilde: `skisser-v17.html`.
> Attesteringskortets to tilstander (w15g) står i `v17-kortet-to-tilstander.png`, samme kilde. `v16-flytt.png`,
> `v16b-flytt.png` og `v16b-flytt-prosjekt.png` viser «Flytt til …», som er utgått.
> **Versjon 19:** ingen nye bilder. «Varsel» i `v17-kortet-to-tilstander.png` er merket «Korrigert av [navn]»
> hos arbeideren (§ 4.15 del F); bildet er ikke tegnet om.
> **Versjon 20:** rydding etter gjennomgangen (§ 8.22). Ingen nye bilder og ikke noe nytt innhold. Bildene er
> tegnet til ulike tider. Der tekst eller bilde er snudd, står ⚠️ på stedet med henvisning til det som gjelder.
> **Versjon 21:** ⚠️ `v21-del-opp.png` (kilde `skisser-v21.html`) viser «Del opp» som vindu med begge kortene før
> lagring. Vinduet er utgått (Kenneth 2026-11-23, B70 ja). Det som gjelder, står i versjon 23.
> **Versjon 22:** attesteringen med oversiktsrader, gule varsler og ukekontroll står i `v22-uke.png` (uka øverst
> pr. ansatt, eller dagene i datorekkefølge) og `v22-oversiktsrad.png` (oversiktsraden i dag og forslaget), § 4.17.
> `v22-enkel.png` viser tre alternativer for enkel attestering. Kilde: `skisser-v22.html`. Kenneth har svart på
> B50–B62 (§ 8.27), og bildene er tegnet om 2026-11-24: «kan trekkes» er ført overtid minus godtatt overtid
> (B85 ja, § 8.28; tallet i bildene er 1,0 t), ✎ og ✂ står i det åpnede kortet, knappen «Attester N uten varsel» er tatt ut, og reisemerket heter
> «Reise under terskel».
> **Versjon 23:** «Del opp» etter Kenneths test 23.11. står i `v23-del-opp-etter.png` (i dag, og begge kortene åpne
> og redigerbare side om side), § 4.16 del G. Kilde: `skisser-v23.html`. Kenneth 2026-11-23: «B68 ja, B69 ja, B70 ja,
> B71 ja». ⚠️ `v23-del-opp-vindu.png` viser alternativet med vindu før lagring; det er utgått (B70 ja).
> **Versjon 24:** slettede og korrigerte linjer som egen visning står i `v24-slettespor-varianter.png` (tre
> varianter side om side), § 4.18. Kilde: `skisser-v24.html`. Kenneth 2026-11-23: «B76: ja · B77: nei · B78: ja».
> Inngangen er variant C. ⚠️ Variant A og B i bildet er ikke valgt.
> **Versjon 25 (2026-12-02):** § 3 er skrevet om til dagens timer på web, målt @ `c56fcf97`, med avvikene
> prosjektkort ↔ dagskort for attestering (§ 3.4). Den gamle målingen WM1–WM108 ligger i git. Ingen nye bilder.

## 0. Begreper (Kenneth 2026-11-21, § 8.22)

| Ord | Betyr |
|---|---|
| **Dagskortet** | Dagen med alle registreringene til én arbeider. |
| **Prosjektkort = kort = jobb = registrering** | Samme ting: én registrering i dagskortet. Alt i den hører sammen og behandles samlet: arbeid, reise, maskin, varer, tillegg og utlegg (§ 8.21). Eldre tekst sier oftest «jobb». |
| **Firmavalget dagskort-modus** | Firmamodusen koden kaller dagskort-modus; den andre er prosjektkort-modus. Planen rører den ikke. «Dagskort-modus» i planen er alltid firmavalget, aldri Kenneths dagskort. |
| **Reise** | Registrert i et kort er den en del av kortet. Registrert på et annet prosjekt eller sted er den en egen registrering med tydelig skille (§ 8.21). Kortet avgjøres av reisens egne felt: prosjekt, byggeplass og underprosjekt (§ 8.22 punkt 3). |
| **«Eget kort»** | Som menyvalg under «Flytt til …» er det utgått (§ 8.20). Der teksten sier at en reise «får eget kort», menes at den står som egen registrering. |
| **Maskin** | Føres bare med antall timer, etter maskinførerens skjønn. Aldri fra–til, heller ikke som firmavalg (§ 8.22 punkt 1). |
| **«Bøtte»** | Historisk ord for serverens gamle maskintak pr. prosjekt og underprosjekt. Erstattet av regelen pr. jobb i w9 (§ 4.4). |
| **«Korrigert av [navn]»** | Merket arbeideren ser når attestanten har rettet en linje. Aldri «Rettet», og ingen e-post (§ 8.20). |
| **Summen** | Bunnlinja viser to tall: arbeid mot normen («8,0 av 7,5») og sum i dag = arbeid + reise. Maskintimer vises, men legges ikke til (§ 8.22). |

## 1. Kenneths føringer (2026-11-17, ordrett)

> *«Alt 1. benytt GPS logg for å bestemme prosjektene og byggeplasser*
> *alt:2 benytt innlogget byggeplass Prosjekt/byggeplass*
>
> *registrering av timer*
> *fra/til*
> *lønnsart*
> *hva gjorde du*
> *hvilken(e) maskin(er)? hvor mange timer(for hver enkelt maskin spesifiseert (ikke fra/til)*
> *hvilke varer (vare og enhet og mengde)*
> *tillegg?*
> *utlegg*
>
> *Dette er informasjon som hører sammen og kan ikke vises hver for seg. Det skal tydelig komme frem i timelisten hvem
> kjørte maskinen og hvor mange timer. Arbeidstimene er allerede spesifisert for denne arbeideren, vi trenger ikke
> spesifisere hvilke minutter mannen var i maskinen eller når han jobbet uten maskinen så lenge han er på samme "jobb" i
> prosjektet»*

| Føring | Slik følger planen den |
|---|---|
| **Prosjekt og byggeplass utledes** — Alt 1 GPS-logg, Alt 2 innlogget prosjekt og byggeplass | Bilde 1 og 2. Rekkefølgen er telefonens dag → innsjekk-loggen → prosjektet og byggeplassen i toppen → arbeideren velger. Telefonens GPS-logg finnes ikke på serveren (WM23) og sendes ikke dit (B2 og B3, vedtatt). |
| **Én samlet registrering** i rekkefølgen fra/til · lønnsart · hva gjorde du · maskiner · varer · tillegg · utlegg | Bilde 2–5. Jobben er én flate med sju faste deler, i denne rekkefølgen. Ingen egne vinduer. ⚠️ Reise er også en del av registreringen (§ 8.21). Føringen bygges på kortet og vinduene som finnes, ikke som ny flate (§ 4.13, A2). |
| **Alt hører sammen og vises sammen** | Jobben er prosjektkortet. Føringen (bilde 5) og timelista (bilde 6) viser samme enhet. |
| **Hvem kjørte maskinen, og hvor mange timer** | Bilde 6: ansatt, maskin og maskintimer på samme linje. |
| **Maskin har timer, ikke klokkeslett.** Timene deles ikke i «med maskin» og «uten» | Bilde 3: maskin = utstyr + timer, høyst jobbens timer. ⚠️ Utgått: firmavalget for fra–til (B5, bilde 9). Maskin føres bare med antall timer (§ 8.14, § 8.22 punkt 1). Det som må endres, står i § 5. |

### 1.1 Kenneths svar på versjon 2 (2026-11-17, ordrett)

> *«hva skjer hvis det inngår overtid i denne perioden? hvordan viser vi det*
>
> *kun en ting savnes -> hva om timer tilhører underprosjekt?*
>
> *Atttestering -> viktig å vise kjærneinformasjon #2-> trykk på #2 og da vises registreringen#3 -> i attestering så må
> den som attesterer kunne dele opp timer lett dersom noe er feil registrert. f.eks underprosjekt mangler eller ikke
> riktig registrert. feil lønnsart med mere»*

«#2» er attesteringslinja og «#3» er jobben, etter utsnittene Kenneth markerte (`relay/kenneth-2026-11-17-timer/93`
og `94`). Lest slik: linja viser kjernen, og et trykk på linja åpner registreringen slik den ble ført.

| Spørsmål | Svar i planen |
|---|---|
| **Overtid i perioden** | Bilde 2 og 6. Tiden etter dagsnormen får egen linje med firmaets overtidsart, i jobben og i attesteringen. Maskinen fordeles av systemet. |
| **Timer som tilhører underprosjekt** | Bilde 2 og 5. Underprosjektet står i jobbens hode. Én jobb har ett underprosjekt; to underprosjekter er to jobber («Del jobben»). |
| **Attesteringen: kjernen på linja, trykk åpner registreringen, del opp lett** | Bilde 6, 7 og 8. Det som avviker fra vedtak i kort-id-specen § 12, står i § 4.1. |

### 1.2 Vedtatt 2026-11-17: B1–B11 som føringer

Kenneths ord står i § 8.1. Her står hva de betyr i planen, og hva som er målt.

| # | Føring | Slik står det i planen | Målt |
|---|---|---|---|
| **B1** | Ikke «Ny dag». Én knapp «+ Registrer timer» åpner en jobb på et prosjekt. Dagen summeres etter hvert. | Bilde 1, 2 og 5. Dagsseddelen lages stille når første jobb føres på en dato. Neste jobb legges på samme seddel. Annen dato og annet prosjekt velges i jobbens hode. «Send dagen» består. | WM57–WM61 · 🟡 Delvis levert (REGISTRER-DATO, Kenneth 2026-11-25): annen dato velges på knappen («Velg dato», `RegistrerTimerKnapp.tsx:143`), ikke i jobbens hode; se `timer.md` § «Velg dato». |
| **B2** | Rekkefølgen telefonens dag → innsjekk-loggen → toppen → arbeideren velger. | Bilde 1. Siste trinn er ikke lenger et skjema: jobben åpnes med prosjektet tomt. | WM23–WM26 |
| **B3** | GPS-loggen sendes ikke til serveren. | Vedtaket «synkes aldri» står. | WM23 |
| **B4** | Dagsnormen leses fra firmaets innstillinger eller kalender for datoen. 07:00–15:30 med 30 minutter pause er 7,5 t og 0,5 t overtid. | Bilde 2, 5, 8 og 9. Ingen skjerm har 7,5 som fast tall. | WM62–WM65 |
| **B5** | ⚠️ **Utgått** (B38 A, § 8.14; § 8.22 punkt 1): maskin føres bare med antall timer. Sto slik: Firmaet velger om maskin føres med fra–til. Begge moduser. | ⚠️ Bygges ikke. Sto slik: Bilde 9 og § 5. Ny firmainnstilling, som krever en migrering. Hvem som får hvilken verdi ved innføringen, er B12. | WM66–WM67 |
| **B6** | «Hva gjorde du?» er påkrevd på web. | Bilde 2. Kontrolleres pr. jobb før «Send dagen». | WM31 |
| **B7** | Korte merker i Avvik. Forklaringen vises på hover, og ved trykk på berøringsskjerm. | Bilde 6 (B). Bruker `Tooltip`, som finnes. | WM21, WM68 |
| **B8** | Overtid er egen linje med én gang. | Bilde 2 og 6. | WM37–WM39 |
| **B9** | 11 kjernekolonner er standard. «Velg parameter» består. Klikk på linja åpner hele registreringen for inspeksjon og oppdeling. | Bilde 6 og 7. Tall på tilleggs- og utleggslinjer er B13. | WM69–WM71 |
| **Tillegg** | Datoen vises som dd.mm. Året byttes som egen handling. | Bilde 6 (A): årsvelger ved ukevalget. | WM72 |
| **B10** | Alle som kan attestere linja, får rette og dele opp når «rediger ved attestering» er på. | Bilde 7 og 8. Serverens krav endres tre steder. | WM54 |
| **B11** | «Uten» er forhåndsvalgt. Få underprosjekter: knapper. Mange: søkbar nedtrekk. | Bilde 2 og 7. Til og med 6 underprosjekter er knapper. | WM45, WM73 |

## 2. Svar til Kenneth

Slik står det 2026-12-02 (prod `d902fe78`). Detaljer og fil:linje i § 3.

- **Web i prosjektkort-modus:** «+ Registrer timer» lager dagen og første jobb med ett klikk. Hver jobb er ett kort med
  arbeid, maskin (bare timer), vare, tillegg, utlegg og reise. Varen kobles til kortets timerad. «Del opp» deler et
  kort i A og B. ✂ «Splitt rad» er tatt ut (§ 3.1, § 3.2).
- **Web i dagskort-modus:** skjemaet «Ny dagsseddel» først, deretter rader gruppert pr. prosjekt (§ 3.1.3, § 3.1.7).
- **Attesteringen** er én side under Firma, med kø pr. eierfirma, retting, nye linjer fra attestanten og «Slettet og
  korrigert» (§ 3.3).
- **Attestert linje er stengt for arbeideren** (B93 ja; § 3.1.12, § 3.4 AV1 og AV2; 🟡 `20ebb14f`, ikke i prod).
  Serveren avviser endring, sletting og ny linje på kortet fra PC og telefon, og telefonens synk lar raden stå.
  Gjenåpning gjelder hele dagen (B118). At koden attesterer pr. rad og kort, er rettingen i BACKLOG.
- **Dagssummen og «Kort A»/«Kort B»** står også på låst dag (§ 3.1.13, § 3.2.7; 🟡 `ab16a149`, ikke i prod).
- **Telefonen er ikke bygget om.** Planen står i [mobil-timeforing-plan.md](mobil-timeforing-plan.md).
- **GPS-loggen ligger bare på telefonen.** Den sendes aldri til serveren, etter vedtak.

## Filene — seksjon → fil

Planen er delt i filer pr. seksjon 2026-11-24 (ordre DEL-PLANEN). Innholdet er uendret, og seksjonsnumrene er de samme:
«§ 4.17 del L» står i fila for § 4.17 del I–L. Kryssreferanser i teksten («§ 4.15 del F») slås opp i tabellen under.

| Seksjon | Fil | Innhold |
|---|---|---|
| § 3 | [3-malt-mot-koden.md](web-timeforing/3-malt-mot-koden.md) | Dagens timer på web (målt @ `511bb243`) og avvik prosjektkort ↔ dagskort som påvirker attestering (AV1–AV7; AV1 og AV2 lukket). WM1–WM108 ligger i git |
| § 4 innledning og Bilde 1–9 | [4-0-bilde-1-9.md](web-timeforing/4-0-bilde-1-9.md) | Forslaget bilde for bilde: føringen (1–5), attesteringen (6–8), firmainnstillingene (9) |
| § 4.1 | [4-1-avvik-fra-kortid-spec.md](web-timeforing/4-1-avvik-fra-kortid-spec.md) | Det som avviker fra vedtak i kort-id-specen |
| § 4.2 | [4-2-dagsvisning-attestering-b14.md](web-timeforing/4-2-dagsvisning-attestering-b14.md) | Dagsvisningen i attesteringen (B14), tre alternativer |
| § 4.3 | [4-3-attestantens-egne-timer-b15.md](web-timeforing/4-3-attestantens-egne-timer-b15.md) | Attestantens egne timer (B15), firmavalg |
| § 4.4 | [4-4-maskintimer-tak-w9.md](web-timeforing/4-4-maskintimer-tak-w9.md) | Maskintimer høyst jobbens arbeidstimer (w9) |
| § 4.5 | [4-5-ks-attestering-w10.md](web-timeforing/4-5-ks-attestering-w10.md) | KS av attesteringen mot bilde 6–8: avvik, hull og retting (w10) |
| § 4.6 | [4-6-attestering-firmaniva.md](web-timeforing/4-6-attestering-firmaniva.md) | Én attestering på firmanivå, også for prosjektledere |
| § 4.7 | [4-7-reise-horer-til-prosjektet.md](web-timeforing/4-7-reise-horer-til-prosjektet.md) | Reise hører til prosjektet |
| § 4.8 | [4-8-hover-venstremarg-w11.md](web-timeforing/4-8-hover-venstremarg-w11.md) | Hover-forklaring på menypunktene i venstremargen (w11) |
| § 4.9 | [4-9-beskrivelsen-i-kortet.md](web-timeforing/4-9-beskrivelsen-i-kortet.md) | Beskrivelsen i kortet |
| § 4.10 | [4-10-prosjekt-attestering-fjernes.md](web-timeforing/4-10-prosjekt-attestering-fjernes.md) | «Attestering» under Prosjekt fjernes, og hva som blir dødt (B29 B) |
| § 4.11 | [4-11-reisen-i-jobbens-kort-w12.md](web-timeforing/4-11-reisen-i-jobbens-kort-w12.md) | Reisen i jobbens kort, første og siste prosjekt (w12, w12m) |
| § 4.12 | [4-12-hvor-arbeid-utfores.md](web-timeforing/4-12-hvor-arbeid-utfores.md) | Hvor arbeid utføres: prosjekt og byggeplass, eller prosjekt og underprosjekt |
| § 4.13 | [4-13-avviksrunde-dagsseddel-pc.md](web-timeforing/4-13-avviksrunde-dagsseddel-pc.md) | Avviksrunde etter Kenneths test av dagsseddelen på PC |
| § 4.14 | [4-14-tilbakeknapper-w14.md](web-timeforing/4-14-tilbakeknapper-w14.md) | Tilbake-knappene på web (w14) |
| § 4.15 innledning og del A–E | [4-15-testfunn-w15-del-a-e.md](web-timeforing/4-15-testfunn-w15-del-a-e.md) | Testfunn 20.11. (w15): lukket kort, reisetid, ett kort, reisen er én linje |
| § 4.15 del F | [4-15-testfunn-w15-del-f.md](web-timeforing/4-15-testfunn-w15-del-f.md) | Konsekvensen målt i koden (F22–F83), prosjektbyttet (w15f), kortet og varselet |
| § 4.15 del G–H | [4-15-testfunn-w15-del-g-h.md](web-timeforing/4-15-testfunn-w15-del-g-h.md) | w15 i seks leveranser, og tester som skal feile først |
| § 4.16 | [4-16-del-opp.md](web-timeforing/4-16-del-opp.md) | «Del opp»: begge kortene åpne og redigerbare side om side |
| § 4.17 innledning og del A–H | [4-17-attestering-del-a-h.md](web-timeforing/4-17-attestering-del-a-h.md) | Attesteringen: målt, bygget (A1–A4b, del A2), struktur, fokus, datagrunnlag, leveranser, tester, Bilde 6 |
| § 4.17 del I–L | [4-17-attestering-del-i-l.md](web-timeforing/4-17-attestering-del-i-l.md) | «Del opp», enkel attestering, timer etter underprosjekt, helg/helligdag/overtid (del L) |
| § 4.18 | [4-18-slettede-korrigerte-linjer.md](web-timeforing/4-18-slettede-korrigerte-linjer.md) | Slettede og korrigerte linjer: egen visning |
| § 4.19 | [4-19-registrer-annen-dato.md](web-timeforing/4-19-registrer-annen-dato.md) | «+ Registrer timer» for en annen dato: B99 = A vedtatt (dagvelger, 🔴 ikke bygget), B100 åpen |
| § 4.20 | [4-20-manedsoversikt-attestering.md](web-timeforing/4-20-manedsoversikt-attestering.md) | Månedsoversikt i attesteringen «Etter ansatt»: tre forslag med bilde, B101–B102 (FORSLAG) |
| § 4.21 | [4-21-en-variant-oppdeling.md](web-timeforing/4-21-en-variant-oppdeling.md) | «Del opp» = kortene A og B overalt (punkt 1–6, arbeider og attestant, web og telefon): ENDELIG VEDTAK 2026-11-30; web ✅ bygget (`0346be7d`, § 3.2), telefonen 🔴 ikke bygget — innføring pr. inngang med bilde, § E én versjon som mal; B103 og B107 åpne |
| § 5–7 | [5-7-maskintimer-funn-inventar.md](web-timeforing/5-7-maskintimer-funn-inventar.md) | Maskintimer som del av arbeidstiden, funnene fra skjermbildene, funksjonsinventar |
| § 8 åpne spørsmål | [8-apne-sporsmal.md](web-timeforing/8-apne-sporsmal.md) | Åpne spørsmål til Kenneth og lesninger som står |
| § 8 besvarte spørsmål og § 8.1–8.19 | [8-besvart-arkiv.md](web-timeforing/8-besvart-arkiv.md) | Besvarte spørsmål slik de ble stilt, og Kenneths svar § 8.1–8.19 |
| § 8.20–8.28 | [8-besvart-arkiv-2.md](web-timeforing/8-besvart-arkiv-2.md) | Kenneths svar § 8.20–8.28 |
| § 9 | [9-rekkefolge.md](web-timeforing/9-rekkefolge.md) | Rekkefølge og hva som er merget (§ 9.1–9.8) |
| § 10 | [10-ikke-malt.md](web-timeforing/10-ikke-malt.md) | Ikke målt |

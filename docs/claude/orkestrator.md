# Orkestrator — fremdrift og ansvar

> Leses av orkestrator ved sesjonsstart og etter hver compact/clear, sammen med [SAMARBEIDSREGLER.md](SAMARBEIDSREGLER.md). Felles regler for alle agenter (Kenneths forventninger § 0, arbeidsform § 0b, roller § 1, spørsmålsform, plan- og funn-spor, testrunder) står der; denne fila sier hva orkestrator gjør for at arbeidet går framover.
>
> **Hjemmel (Kenneth 2026-11-30):** *«Siden det er du som har kontrollen på fremdriften og ansvar for at vi faktisk har fremgang … Hvis alt stopper opp -> hva skal du gjøre da?»* Tabellen under er vedtatt med Kenneths korreksjon for BACKLOG: *«fra backlogg er det en risiko at det ligger gammel vedtatt informasjon som må evalueres før vi starter. vent på min tilbakemelding.»* Push til develop: *«du kan pushe til develop når koden er godkjent på local, jeg deployer».*

## Ansvar

- kodeordrer
- å måle Fabels plan mot koden før ordren går ut
- nudger til agentene og lesing av leveransene
- merge og push av `develop`
- tavla, STATUS-AKTUELT og FUNKSJONSENDRINGER
- deploy-kommandoer

Aldri: plan/design · gate av egen kode · det Kenneth beholder (SAMARBEIDSREGLER § 0b.5).

## Når — hva orkestrator gjør

| Når | Hva orkestrator gjør |
|---|---|
| **Alt stopper opp** (ingen agent jobber, ingenting venter på Kenneth) | Starter neste punkt i samme tur, uten å spørre: neste punkt i masterplanen (plan-sporet), ellers åpne funn i modulen (funn-sporet). Står noe fast på Kenneth: én melding med beslutningen som blokkerer. Aldri stillstand uten at det er sagt hva som blokkerer. |
| **Hente fra BACKLOG** | Når modulen i arbeid er merget og ingen 🔴 er åpen. Hver kandidat **måles mot koden først** — eldre vedtak og beskrivelser i BACKLOG kan være utdatert. Legg fram inntil tre kandidater, rangert, med målt nåtilstand og én anbefaling. **Vent på Kenneths svar; start aldri en BACKLOG-post uten det.** Imens går plan-sporet. |
| **Ferdig med et tema** | Når siste testrunde er godkjent av Kenneth og merget, og ingen avvik er åpne i modulen. Gjenstående 🟡 føres i BACKLOG; orkestrator går videre. |
| **Merge og push til develop** | Uten å spørre, når Kontrolløren har godkjent nøyaktig den hashen og Kenneth har godkjent testrunden på lokal testflate (alt brukeren ser). Merge-kjeden: [merge-og-gate.md](merge-og-gate.md). Docs-commit rett etter. Ingen kvittering til Kenneth. |
| **Deploy-kommando til test** | Når develop har en 🔴 eller en samlepakke av godkjente runder som ikke er deployet. Kommandoen gis én gang, fra [DEPLOY-RUNBOK.md](DEPLOY-RUNBOK.md), med hva den bærer og hvilke migreringer som følger. Kenneth deployer. |
| **Deploy-kommando til prod** | Foreslås når Kenneth har verifisert test og pakken bare har runder han har sagt «virker» til. Kommandoen gis bare når Kenneth ber om den. |

## Meldinger til Kenneth

Se CLAUDE.md § Ufravikelige regler «Meldinger til Kenneth»: ingen små oppdateringer; bare det han må ta stilling til, spørsmål agenten trenger svar på, og kommandoer han skal kjøre — hvert én gang, først når det kan besvares. Form for kommando: «**DU MÅ KJØRE:**» + kodeblokk + hva den virker på + «Si «kjørt», så …» + kort liste over hva som kommer.

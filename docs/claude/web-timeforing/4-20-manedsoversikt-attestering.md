> Del av [Timeføring på web — plan med bilder](../web-timeforing-plan.md): § 4.20.

### 4.20 Månedsoversikt i attesteringen «Etter ansatt» — forslag med bilder

🟡 **FORSLAG 2026-11-30, ikke vedtatt, ikke bestilt.** Bare web. Ingen kode.

> **Kenneth 2026-11-30, ordrett** (testpanel runde 20, steg 5, forbedring): *«vi mangler oversikt måned i ansatt
> timeoversikt. vi viser bare denne uken og blar på uker.»*

**Bilde:** [`skisser-web-timeforing/maned.png`](../skisser-web-timeforing/maned.png) (kilde `skisser-maned.html`).
Det viser dagens uke, A, B og C side om side. Skissene er tegnet etter koden, ikke etter skjermbilder.

**Lesning — si fra hvis du mente noe annet:** steg 5 ble testet i attesteringen (`/dashbord/firma/timer/attestering`,
som sender videre til `/dashbord/attestering`), visningen «Etter ansatt». «Ansatt timeoversikt» er lest som
ukeoversikten der, med ansatte × dager. Arbeiderens egen «Mine timer» har allerede «Denne måneden» (se A).

#### A. Målt (develop @ `967c4fd2`, lest, ikke kjørt)

`AT` = `apps/web/src/app/dashbord/attestering/page.tsx` · `UO` = `apps/web/src/components/attestering/Ukeoversikt.tsx`
· `TB` = `apps/web/src/components/attestering/AttesteringTabell.tsx` · `D` = `apps/api/src/routes/timer/dagsseddel.ts`.

| Hva | Kode |
|---|---|
| **Visningene** «Sedler», «Etter prosjekt» og «Etter ansatt». Standard er «Etter ansatt» (A4, B50 A) | `AT:165-169`, `AT:360-384` |
| **Tidsvinduet er én uke.** Det styres av `ukeOffset` i URL-en (`?uke=`). Pilene ‹ › blar én uke, nedtrekket bytter år og «Denne uka» går tilbake. Det finnes ingen måned | `AT:170-173`, `AT:199-203`, `AT:387-430` |
| **Ukeoversikten** står over tabellen: ansatte (eller prosjekter) × 7 dager, «Sum» og «Avvik denne uka». Klikk på en dag filtrerer tabellen, og ▸ åpner prosjektene pr. ansatt | `UO:21-60`, `UO:73-140`; vises ved `AT:541-550` |
| **Ukeoversikten krever firmaadmin** (`omfang === "alle"`) og knappen «Ukeoversikt» i verktøylinja | `AT:212`, `AT:541`; `TB:1153-1154, 1176` |
| **Spørringene** er `hentTilAttesteringFirma` ×2 (venter og attestert) og `slettetOgKorrigert`. Alle tar `fraOgMed` og `tilOgMed` som datoer, **uten grense på lengden** | `AT:221-244`; `D:9368-9376` |
| **«Avvik denne uka»** kommer fra serverens ukeregnestykke (`uke` på hver sedel, mandag–søndag) og er gult når uka er komplett. Overtid regnes pr. uke | `AT:285-298`; `apps/web/src/components/attestering/ukelinje.ts:16-24, 53-77` |
| **«Mine timer» (arbeideren selv)** har periodene «Denne uken», «Denne måneden», «Forrige måned», «Siste 3 mnd.» og «Egendefinert», men bare som liste over sedler, ikke som oversikt | `apps/web/src/app/dashbord/timer/mine/page.tsx:33-45, 361-393` |
| **Prosjektets Timer** viser én uke med ‹ › | `apps/web/src/app/dashbord/[prosjektId]/timer/page.tsx:134-160` |

**Konsekvens:** alle tre forslagene under kan hente en måned med de spørringene som finnes, så det trengs ingen
serverendring. En måned er 4–6 ganger så mye data som en uke. Svartiden er ikke målt.

#### B. Tre forslag, rangert

**A — «Uke | Måned», måneden som uker (anbefalt).**
- **Velgeren:** ved siden av «Etter ansatt» kommer «Uke | Måned». Ved «Måned» blir navigasjonen «‹ November 2026 ›».
- **Tabellen** har samme oppbygning som i dag (ansatte, ▸ prosjekter, sum), men kolonnene er **ukene i måneden**
  («Uke 45 · 2.–8.» …) med «Sum nov.» til slutt.
- **Avviket står i hver ukecelle** («+1,0»). Uka er enheten overtid regnes i, så avviket hører hjemme der.
  Ukecellen får ✓ når uka er attestert.
- **Delvise uker** i starten og slutten teller bare dagene i måneden (uke 49 = 30.11).
- **Klikk på en ukecelle** åpner den uka i dagens ukevisning. Der attesterer du som i dag.
- **Fordeler:** tabellen er smal (5–6 kolonner) og passer på en laptop. Hull i en uke synes som lav ukesum (Silje 30 t i
  uke 47 og 48).
- **Ulempe:** en enkelt dag uten timer ses først i ukevisningen.

**B — Måneden som dager, ansatte × 30 dager.**
- **Tabellen** har én kolonne pr. dag, og hverdager uten timer er røde.
- **Fordel:** viser hullene dag for dag.
- **Ulemper:**
  - 32 kolonner gir små tall, og tabellen må rulles sidelengs på en laptop.
  - Avviket pr. uke får ingen plass og må vises et annet sted.

**C — Månedskalender for én ansatt.**
- **Velgeren:** ansatt velges i et nedtrekk.
- **Kalenderen** viser timer pr. dag, en statusprikk (grønn = attestert, grå = venter), røde hverdager uten timer og
  ukesum med ✓ i en egen kolonne.
- **Samme kalender som dagvelgeren** i § 4.19 A (vedtatt B99), med timer i stedet for prikker.
- **Fordel:** god for å følge én person.
- **Ulempe:** attestanten ser bare én ansatt om gangen og må bytte i nedtrekket.

| | Alle ansatte samtidig | Avvik pr. uke | Hull pr. dag | Plass på laptop | Bygg |
|---|---|---|---|---|---|
| **A** | ✅ | ✅ i cellen | ved klikk på uka | ✅ | Lite: ny akse i `UO` + navigasjon i `AT` |
| **B** | ✅ | ❌ | ✅ | ❌ rulling | Lite–middels: `UO` med 30 kolonner |
| **C** | ❌ én om gangen | ✅ i ukekolonnen | ✅ | ✅ | Lite–middels: gjenbruker kalenderen fra § 4.19 A |

#### C. Anbefaling

**A.** Attestanten arbeider pr. uke, fordi overtid og avvik regnes pr. uke (ukeregnestykket). Måneden som uker gir
oversikten over måneden uten å miste avviket, og ett klikk fører rett til uka som skal attesteres.

**C er et mulig tillegg senere.** § 4.19 A er vedtatt (B99), så kalenderen bygges uansett:
- Kalenderen kan da gjenbrukes til «vis én ansatt».
- Klikk på en ansatt i A kan åpne C for den personen.

**B anbefales ikke:** tabellen blir for bred, og avviket forsvinner.

**Forholdet til § 4.19 (B99 = A, vedtatt 2026-11-30):**
- **Månedsnavigasjonen** her («‹ November 2026 ›») bruker samme månedsoverskrift og pilknapper som kalenderen i
  dagvelgeren, så måned ser likt ut overalt.
- **Selve kalenderen** deles bare i C. A og B trenger den ikke.
- **Rekkefølge:** bygges § 4.19 A først, er kalenderen klar når C eventuelt bestilles.
- **B99 binder ikke B101:** A her er anbefalt uavhengig av dagvelgeren.

#### D. Spørsmål til Kenneth

**B101 — Hvilken månedsvisning i attesteringen «Etter ansatt»: A, B eller C?**
- *Skjermen i dag:* én uke (ansatte × 7 dager, sum og «Avvik denne uka»). En måned krever 4–5 klikk på pila og like
  mange bilder.
- *Ved A:* «Uke | Måned». Måneden vises som uker, med avvik og ✓ pr. uke, og klikk på en uke åpner den.
- *Ved B:* måneden vises som 30 dagkolonner med røde hull. Tabellen må rulles på en laptop, og avvik pr. uke vises ikke.
- *Ved C:* månedskalender for én ansatt om gangen. Den gjenbruker kalenderen fra § 4.19 A (vedtatt).
- *Anbefaling:* A. C kan komme senere.

**B102 — Skal «Måned» også gjelde «Etter prosjekt»?**
- *Skjermen i dag:* «Etter prosjekt» bruker samme ukeoversikt med prosjekter som rader (`UO:33`, `akse`).
- *Ved ja:* samme «Uke | Måned» i begge visningene, med prosjekter × uker. Avvikskolonnen står bare i «Etter ansatt»,
  som i dag.
- *Ved nei:* «Måned» bare i «Etter ansatt».
- *Anbefaling:* ja. Det er samme komponent, så det koster lite, og velgeren oppfører seg likt.

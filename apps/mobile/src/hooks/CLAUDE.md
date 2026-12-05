# Hooks — Skjema-motoren (offline-first)

## useSjekklisteSkjema / useOppgaveSkjema

To parallelle hooks (~500 linjer hver) som implementerer Dalux-stil utfylling med offline-first sync. Nær-identisk interface, ulik datakilde — men de er IKKE garantert like (append-only manglet i 3/4 hooks til 2026-07-16, og var *feilaktig* på i sjekkliste; speiling sviktet begge veier). Deler logikk skal ligge i `@sitedoc/shared`, ikke kopieres per hook.

🟢 **Funn C er paritet fra 2026-09-07** (`fix/oppgave-vedlegg-paritet`). Oppgave sendte tidligere
`file://`-URL-er rått til server; nå gjør begge hooks det samme: **utelatelse ved lagring** +
**overlay ved init** + **server-patch fra køen** (`patchVedleggUrl({dokumentType, …})`).
⚠️ **De tre henger sammen.** Legger du utelatelsen i én hook uten overlayen, får den hooken
forsvinnings-bugen. Rør aldri én av dem alene.

⚠️ **`utelatFeltMedLokaleVedlegg` lå som lokal kopi i `useSjekklisteSkjema` selv om
`vedleggLokal.ts` alt hadde `harLokaltVedlegg`** — funnet og lukket 07.09. Den bor nå i
`@sitedoc/shared`. **Det er dette avsnittets poeng i praksis: kopien oppsto fordi den var lettere
enn å flytte.**

🟢 **HMS har ingen egen hook** (målt 07.09). Avvik, SJA og RUH er checklist- eller task-dokumenter
som rendres gjennom disse to. **En fiks i begge dekker derfor HMS automatisk** — ikke let etter en
tredje hook.

🟢 **Ikke-destruktiv annotering (funn d, 2026-10-21)** — mobil matcher nå web: `erstattVedlegg`
bevarer den opprinnelige SERVER-URL-en som `Vedlegg.originalUrl` (via `bevarOriginalUrl` i
`@sitedoc/shared`), satt ÉN gang. Web hadde dette fra før (`annotering-lag.ts`); mobil-typen
manglet feltene.
🔴 **Miniatyren viser ALDRI `originalUrl` for et annotert vedlegg** (telefontest 2026-10-29): den
gamle reserven i rå-vinduet viste originalen — det uannoterte bildet, og rå (401) når bildet ble tatt
og annotert i samme økt. Kilden avgjøres nå i `lib/miniatyrKilde.ts` (testet): annotert → den rå
`url` til `AutentisertBilde`, som fornyer selv; uten annotering → lokalfila som før. «Kunne ikke
laste» er `AutentisertBilde`s `fallback` (kun terminaltilstand) — ikke lenger et klebrig merke pr.
vedlegg satt ved første `onError`, som hindret fornyelsen. Kamera-annotering lagrer laget og en
lokal original som skjemaet (`byggKameraAnnotering`).
Regelen gjelder **gammel modell** (`url` = utflatet kopi ≠ `originalUrl`). I ny modell (A4,
2026-12-05: `url` = `originalUrl`) er vedlegget et vanlig foto og får lokalfila; laget tegnes oppå med
`AnnoteringsLagOverlegg` — se [mobil.md § Annoteringslaget som SVG](../../../../docs/claude/mobil.md).

🟢 **Redigerbar annotering (2026-10-28)** — `erstattVedlegg` tar en valgfri `AnnoteringsFelter`
(`{originalUrl, annotering}` fra `lib/annoteringLagring.ts`) og bruker `erstattetVedlegg`. Med lag
kan `originalUrl` være en LOKAL sti (originalen ikke oppe ennå); opplastings-callbacken bytter den
via `anvendOpplasting` (`lib/originalOpplasting.ts`) når køen er ferdig med originalen
(`hendelse: "original"`), eller flater vedlegget ut når originalen er tapt (`"originalTapt"`, RETUR M1).
Callbacken returnerer om skjermen tok hendelsen — køen sletter ikke originalens lokalfil før SQLite
eller en montert skjerm har tatt den. Begge hooks gjør det likt — rør aldri én alene.

🔴 **Godkjent-lås på vedlegg (Kenneth-vedtak 2026-10-21, funksjonsendring)** — på en avsluttet
rapport (`TERMINALE_DOKUMENTSTATUSER` = approved/closed/cancelled) kan vedlegg IKKE
annoteres/erstattes/slettes, **heller ikke av admin**. Godkjent er strengere enn sendt; endring
krever Gjenåpne. Håndheving i to lag: **server** (`oppgave`/`sjekkliste.oppdaterData` avviser
vedlegg-endring via `vedleggEndret`; `settVedleggUrl` avviser nytt vedlegg / filnavn-endring via
`finnVedleggFilnavn`; fra A6 2026-12-05 ser `vedleggSignatur` også `annotering`, så et nytt lag på samme fil avvises), **klient** (`vedleggLaast`-prop til `FeltWrapper` → tilbehør-lesemodus; egen
fra `leseModus` som admin omgår). Topp-nivå-vedlegg dekkes på alle fire flater. Repeater-nestede
vedlegg dekkes av serveren og, fra 2026-12-05 (runde 39 steg 5), også i klienten på web og telefon:
sidene sender `vedleggLaast` til rendereren → `RepeaterObjekt` → radfeltenes tilbehør (vakter
`rapportobjekter/repeater-vedleggslaas-vakt.test.ts`, web `__tests__/repeater-vedleggslaas.test.tsx`).
Radene selv (Legg til / Slett rad) er feltverdi og låses ikke.

🔴 **Permanent avvisning gir ingen retry (RETUR 75282ec4).** Blir en rapport `approved` MENS en
annotering-opplasting pågår, kaller opplastingskøen `settVedleggUrlIDokument` + `planleggLagring`
når den fullfører → `oppdaterData` møter godkjent-låsen og kaster `FORBIDDEN`. Den generiske
`catch` i `lagreIntern` skilte før ikke permanente avvisninger fra nettfeil → auto-retry-effekten
(`useEffect([erPaaNettet, erInitialisert, synkStatus])`) prøvde i det uendelige. Nå klassifiserer
`klassifiserLagreFeil` (`utils/lagreFeil.ts`) feilen: `permanent` (FORBIDDEN/BAD_REQUEST fra vakten)
→ avansér `basisRef` for de avviste feltene (ikke dirty → ingen retry), behold lokal fil, vis ÉN
`avvisningVarsel`-melding (ORDRE 6: `avvisningsVarsel(status)` — godkjent-teksten bare på terminal status, ellers `lagreAvvist.varsel.tekst`); `transient` (nett/5xx/401) → `lokalt_lagret`, retry som før. Gjelder
begge hooks. **Galleri-bilder** (`bilde.ts`, `Image`-tabellen) er ikke `data`-JSON-vedlegg, men
henger på samme rapport — `opprettFor*`/`slettMedUrl` voktes nå av `krevRedigerbarDokumentstatus`
(`apps/api/src/services/galleriStatusVakt.ts`) på terminal status. Køens galleri-opprett-vei
retrier ikke (fire-and-forget `return` på `!ok`), så den trenger ingen klient-fiks.

### Append-only felt-låsing (delt kilde) — KUN oppgave

**Gjelder oppgave, IKKE sjekkliste** (vedtatt 2026-07-16, spec `dokumentflyt.md § 2`): oppgave = append-only fra opprettelse; sjekkliste = redigerbar for den som har ballen + admin/registrator. `04f6d295` slo på låsen for alle fire hooks — feil for sjekkliste (et innsendt tallfelt ble permanent låst, også for admin) → fjernet fra sjekkliste-hookene igjen (`fix/sjekkliste-ikke-append-only`).

For **oppgave**: felt med server-bekreftet verdi er låst for verdi-endring; nye felt, kommentar og vedlegg forblir redigerbare. Lås-settet beregnes av `beregnLaasteFelter(serverData)` i `@sitedoc/shared` (`utils/feltLaasing.ts`) — samme kilde i begge oppgave-hooks + web. `erFeltLåst(objektId)` eksponeres av oppgave-hooken; oppgave-detaljsiden bruker `verdiLeseModus = leseModus || erFeltLåst(id)`.

**Mobil-regel (oppgave):** lås-settet beregnes ALLTID fra server-data (`Task.data`), ALDRI fra lokal usynkronisert SQLite. Ellers låses et felt brukeren nettopp fylte offline. `settVerdi` har en guard som blokkerer låste felt (forsvar-i-dybde bak UI-en).

Merk: dette er klient-lås. Server `oppdaterData` shallow-merger og håndhever IKKE append-only.

### Dual lagringslag

```
Bruker endrer felt
  → SQLite (instant, <10ms) → lagreStatus: "lagret"
  → Server (async, 2s debounce) → synkStatus: "synkronisert"
```

- `feltVerdierRef` (useRef) forhindrer stale closure i `lagreIntern`
- Auto-lagring med 2s debounce for ALLE endringer
- `lagreStatus`: idle → lagret → idle (2s)
- `synkStatus`: synkronisert | lokalt_lagret | synkroniserer

### Initialisering

1. Les SQLite først (<10ms)
2. Hvis usynkronisert lokal data → **bruk den** (prioritert over server)
3. Hvis synkronisert → hent fra server, oppdater lokal kopi
4. Auto-fill for nye dokumenter (date→i dag, person→bruker, company→faggruppe)
   - `date` fylles med **lokal** kalenderdato (`lokalIsoDato`, `utils/dato.ts`), aldri `toISOString()` — UTC ga gårsdagen 00:00–01:00 (vinter) / 00:00–02:00 (sommer). Web-visningen (`rapportobjekter/datoInput.ts`) leser likt. Vakt: `utils/lokalDatoSkjema.test.ts`, `rapportobjekter/datoInput.test.ts` (ordre 2026-11-15 (17) P4).

### Rekursiv synlighet

`erSynlig(objekt)` — sjekker hele foreldrekjeden:
1. Finn forelder via `parentId` (DB-kolonne, fallback: `config.conditionParentId`)
2. Sjekk om forelderfeltets verdi matcher `conditionValues`
3. Gå opp til rot rekursivt — ALLE foreldere må være synlige

### Vedlegg-håndtering

- `leggTilVedlegg(objektId, vedlegg)` → oppdater feltdata + legg i opplastingskø
- `fjernVedlegg(objektId, vedleggId)` → fjern fra feltdata. Serveren sletter resten (kopier, `Image`-rad, filer) når lagringen når fram — 🟡 [api.md § Sletting av bilde](../../../../docs/claude/api.md); ingen egen slettekø på telefonen. `lagreIntern` sender `baseVedlegg: baseVedleggFor(sendteIder, vedleggBasisRef.current.ider)` og `baseVedleggUrl` (url pr. kjent vedlegg, rydd pil-kopi) — bare vedlegg i basisen kan slettes, så en stale/offline klient sletter aldri et bilde en annen la til (begge hooks, rør aldri én alene). 🔴 `vedleggBasisRef` ≠ `basisRef`: med usynket kladd ved init er den kladdens lagrede basis (`basis_vedlegg`, `velgVedleggBasis` i `lib/vedleggBasis.ts`), ikke serverens nåværende vedlegg (RETUR 2 2026-12-05). `vedleggBasisRef` = `{ ider, urler }` (`KladdBasis`). Den skrives med hvert `skrivTilSQLite` og flyttes til det som ble sendt etter vellykket lagring. Ved permanent avvisning flyttes `ider` også (ikke `urler`), som `basisRef`: ellers ser `lagreUtvalg` et kjent vedlegg som mangler lokalt og sender det avviste feltet med hver lagring, og serveren avviser da hele forespørselen, også andre endrede felt (gate E @ 5c8cf4f9; test `permanentAvvisning-hook.test.ts`). Når køen er ferdig med et bilde, blir id-en kjent i feltet som bærer det (`leggTilKjentVedlegg` i opplastings-callbacken), og `lagreUtvalg` får `vedleggBasisRef.current.ider` så et felt der et kjent vedlegg mangler lokalt, sendes selv om det ellers er likt serveren — slett før synk, runde 40 RETUR 2 (🟡 ikke merget). Test gjennom de ekte hookene: `slettFoerSynk-hook.test.ts` (`src/test/renderHook.ts`)
- Bakgrunnskø-callback oppdaterer lokal URL → server URL i sanntid
- `dokumentType`-filter sikrer at sjekkliste-hook kun reagerer på sjekkliste-opplastinger

### Validering

- `valider()` sjekker `required`-felter i malen
- Kun synlige felter valideres (betinget skjulte hopper over)
- Returnerer `{ gyldig: boolean, feil: string[] }`

## Fallgruver

- Speiling mellom hookene er bevist utilstrekkelig i BEGGE retninger: append-only manglet i 3/4 hooks (til 2026-07-16), og ble så slått på i sjekkliste der den ikke skulle være (04f6d295 → reversert). En delt funksjon er ikke nok — hver hook må aktivt bestemme OM den skal bruke den (oppgave ja, sjekkliste nei). Endringer må verifiseres mot alle fire hooks + web-versjonene + spec (`dokumentflyt.md § 2`).
- `feltVerdierRef` MÅ brukes i debounced save — ellers stale closure
- Auto-fill kun for nye dokumenter uten eksisterende data
- Callback-filter (`dokumentType`) er kritisk — uten den kan sjekkliste-hook reagere på oppgave-opplastinger

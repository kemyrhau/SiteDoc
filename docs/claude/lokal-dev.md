---
name: lokal-dev
description: Lokal utviklingsflate på Mac — koble til, feilsøke, oppdatere test-data, teste nye funksjoner. FØRSTE stopp når en endring skal ses; test er bekreftelsen før merge, ikke førstegangs-titten.
status: aktiv
sist_verifisert_mot_kode: 2026-07-15
---

# Lokal dev (Mac) — koble til, oppdatere, teste

**Dette er første stopp når du skal se en endring.** Lokal verifisering tar ~1 minutt. En test-deploy-runde tar ~12 minutter med to serverbygg + rsync + helsesjekk. Bruk localhost til å *se* endringen; bruk test til å *bekrefte* den før merge.

## 1. Koble til

| Ting | Verdi |
|------|-------|
| **Server** | Homebrew `postgresql@16` — binærer i `/opt/homebrew/opt/postgresql@16/bin`, **ikke på PATH by default** |
| **Rolle** | `kennethmyrhaug` (OS-brukeren), **passordløs** (trust-auth) |
| **DB** | `sitedoc` på `localhost:5432` — både `apps/web/.env.local` og `apps/api/.env` peker hit |
| **Porter** | web `3100`, api `3001` |

**Legg CLI-en på PATH én gang:**

```
echo 'export PATH="/opt/homebrew/opt/postgresql@16/bin:$PATH"' >> ~/.zshrc
```

**Start dev-serveren — fra REPO-ROTEN, ikke `apps/web`** (`dev` er et turbo-script på roten):

```
cd ~/Documents/Programmering/SiteDoc
pnpm dev --filter @sitedoc/web --filter @sitedoc/api
```

**Fullt pakkenavn kreves.** `--filter web` feiler med «No package found with name 'web' in workspace» — pakkene heter `@sitedoc/web`/`@sitedoc/api`/`@sitedoc/mobile` (CLAUDE.md var feil på dette til 2026-07-15). Filtrer alltid til web+api når du tester web: `pnpm dev` alene starter alle 10 pakker inkl. expo/Metro, som er tung og kolliderer på port 8081 med et Metro fra et annet arbeidstre.

Åpne så `http://localhost:3100` i nettleseren. **Ikke lim URL-en i terminalen** — zsh tolker `?` som glob og gir `no matches found`. Vil du åpne fra terminal: `open "http://localhost:3100/..."` (anførselstegn påkrevd).

**Nav-flagget (`nyNavigasjon`):** `?nyNav=1` er **flyktig** — leses ved boot fra `window.location.search` og persisteres aldri (`useNyNavigasjon.ts`, presedens: aktiv `?nyNav`-URL > konto > persistert lokal > env-default > av). Praktisk:

- **Naviger ved å KLIKKE** — `dashbord/layout.tsx` holder flagg-staten gjennom client-side-navigasjon.
- **Hard reload uten parameteren dropper flagget** → legg `?nyNav=1` på igjen.
- **Skal det overleve reload:** sett konto-flagget (`User.nyNavigasjon`) via admin-knappen på `/dashbord/firma/ansatte`.
- **Merk:** konto-flagget **følger med test-dumpen** (§ 3). Har du satt ny nav på test, står den på lokalt også — da trenger du ingen parameter i det hele tatt. Verifisert 2026-07-15: ny nav rendret lokalt uten `?nyNav`.

## 2. Feilsøking — når localhost ikke virker

| Symptom | Hva det faktisk betyr | Fiks |
|---|---|---|
| **`AccessDenied` ved Google-login** | **Ikke en OAuth-feil.** Den blokkerende `signIn`-vakten i `auth.ts` (`ef5906bb`) spurte DB-en og fant ingen bruker → lokal DB er tom eller stale. Hadde OAuth-redirecten vært feil, kom feilen fra Google, ikke fra vår egen feilside. | Oppdater test-data (§ 3) |
| **`psql: command not found`** | Binærene er utenfor PATH. Sier **ingenting** om serveren. | `lsof -i :5432` — prosessnavn `postgres` = lokal server kjører · `ssh` = tunnel · tomt = ingen server. Deretter § 1. |
| **`column "canLogin" does not exist`** | DB-kolonner er snake_case (`can_login`); `canLogin` er Prisma-**feltnavnet**. `@map` oversetter. | Bruk DB-navnet i rå SQL |
| **`zsh: no matches found: http://...`** | URL limt i terminalen; `?` er glob | Lim i nettleseren, eller `open "URL"` |
| **`extension "vector" is not available`** | pgvector er ikke bygget mot `postgresql@16` | Se pgvector-forbeholdet i § 3 — blokkerer kun AI-søk |
| **All CSS borte** — rå knapper, serif-overskrift, lilla lenker, ikoner i full SVG-størrelse | `next build` ble kjørt i **samme arbeidstre** mens `next dev` kjørte. De deler `apps/web/.next`, så produksjonsbygget klobber dev-serverens chunks + CSS-manifest → dev serverer referanser til filer som ikke finnes | Stopp dev → `rm -rf apps/web/.next` → start dev. **Kjør build-gaten (regel 10) i et annet tre** enn det dev bruker — f.eks. `SiteDoc-merge`. Skjedde 2026-07-15 |
| **Agent: `computer screenshot` henger på `document_idle` (~45 s timeout) på HVER side** | **Ikke appen, ikke next dev HMR.** Verifisert 2026-07-15 ved å isolere med `example.com` — samme feil der. Mest sannsynlig at automation-tabben ligger i et bakgrunnsvindu → Chrome strupe-throttler → idle-callbacken fyrer aldri. Forgrunn + extension-reload hjalp IKKE | **Ikke bruk tid på å feilsøke appen.** `read_page`/`javascript_tool`/`navigate` virker — kun bilde-fangst dør. Arbeidsdeling: agenten driver UI-en via DOM og verifiserer tilstanden, **Kenneth fanger**. Isoler alltid med en ekstern side først (`example.com`) før du mistenker koden |
| **Dev føles tregere enn test/prod** | Forventet, ikke en feil. `next dev` kompilerer hver rute on-demand ved første treff, uten minifisering, med source maps + refresh-runtime. Server kjører ferdig `next build`-output | Ingen fiks. Filtrer bort expo (over). Turbopack (`next dev --turbo`) er et alternativ hvis det plager — egen vurdering, ikke gjort |
| **`Cannot find module '@sitedoc/pdf'` i typecheck (friskt worktree)** | Workspace-pakken er i `apps/api/package.json` men **ikke symlenket** i `apps/api/node_modules/@sitedoc/` — pnpm hoppet over lenken i et nytt git-worktree (`pnpm install` sier «Already up to date» uten å lenke). Gjelder også `@sitedoc/pdf`-avhengige testfiler. Verifisert 2026-08-12. | `pnpm install --force` (rebygger workspace-lenkene; ~2–3 min). `--force` er ikke åpenbart — ordinær `install` fikser det ikke |

## 3. Oppdatere test-data

Lokal DB er en **kopi av test**, ikke en levende database. Den ligger bak så snart test får nye migreringer eller data. Frisk den opp slik (verifisert 2026-07-15):

```
ssh -t server-ny 'PG=$(sudo docker ps --format "{{.Names}}" | grep -x postgres); sudo docker exec "$PG" pg_dump -Fc -U sitedoc -d sitedoc_test > ~/backup/sitedoc_test-lokal.dump'
scp server-ny:~/backup/sitedoc_test-lokal.dump ~/Downloads/
PGBIN=/opt/homebrew/opt/postgresql@16/bin
"$PGBIN/dropdb" -U kennethmyrhaug --if-exists sitedoc && "$PGBIN/createdb" -U kennethmyrhaug sitedoc
"$PGBIN/pg_restore" --no-owner --no-privileges -U kennethmyrhaug -d sitedoc ~/Downloads/sitedoc_test-lokal.dump
```

🔴 **`prisma migrate deploy` er IKKE veien til å ta igjen etterslepet** (lærdom 2026-08-29).
En lokal DB som har ligget stille noen måneder henter ikke inn ~170 migreringer; den stopper
på gamle datafeil som migreringene forutsetter er ryddet. Målt: `20260810120000_mal_integritet`
legger en unik navne-indeks, og lokal DB hadde **fem** identiske PSI-maler fra april-seeden →
deployen stoppet etter 9 migreringer og lot databasen stå i «failed migration»-tilstand, som er
verre enn utgangspunktet.

**Dumpen er veien.** Den kommer fra en database der alle migreringer allerede har kjørt, så
ingen datalandminer utløses. Rydding av duplikater for å komme videre er ubegrenset arbeid —
neste migrering har sin egen forutsetning.

Symptomet som avslørte etterslepet: **500 på alt som slår opp org-medlemskap**
(`bruker.hentMin`, `faggruppe.hentForProsjekt`, `mal`/`dokumentflyt`/`organisasjon.hentForProsjekt`),
mens prosedyrer som ikke rører tabellen svarte 200. Prisma-klienten var regenerert mot
develop-schemaet og spurte etter `organization_members.status`; lokal DB manglet kolonnen.
🔴 **Regenerering skjulte ikke problemet — den avdekket det.** Med gammel klient spurte ingen
etter kolonnen, og driften lå usett.

Ufravikelig:

- **Test-dumpen, aldri prod** — ingen kunde-PII på laptopen.
- **Stopp dev-serveren før `dropdb`** — den holder tilkoblinger, og `dropdb` feiler med
  «database is being accessed by other users». `lsof -ti:3100,3001 | xargs kill`, så drop.
- **`grep -x postgres`** (eksakt match) — løst `grep postgres` treffer `salsaklubb-postgres` først, som verken har rollen `sitedoc` eller databasen.
- **`--no-owner --no-privileges`** — da trengs ikke `sitedoc`-rollen lokalt.

Verifiser etterpå:

```
psql -U kennethmyrhaug -d sitedoc -c "SELECT email, can_login FROM users WHERE email ILIKE '%kemyrhau%';"
```

> ⚠️ **Dumpen tar IKKE med filer (funnet 2026-07-15).** `pg_dump` kopierer DB-rader; **opplastede filer** (tegninger, bilder, vedlegg) ligger på disk i `apps/api/uploads` (`upload.ts`: `UPLOADS_DIR = join(process.cwd(), "uploads")`) og følger **ikke** med. Etter restore peker tegningsrader på bilder som ikke finnes lokalt → 404, og alt som krever en fil (georef-editoren, bildevisning) er utestbart. Symptomet er lumsk: raden *finnes*, så det ser ut som en app-bug.
>
> **Trenger du en fil lokalt: last opp én via UI-en.** Sandkasse, ingen kundedata, og det utøver den ekte opplastings-stien — du får både fila og DB-raden i konsistent tilstand. En vilkårlig PNG duger som tegning (georef-editoren plasserer punkter på et bilde; motivet er likegyldig).
>
> **Ikke kopier serverens `uploads`** — den er **~1,4 GB ekte kundefiler**, delt mellom prod og test (test bind-mounter prods mappe, `docker-compose.test.yml`). Samme PII-innvending som gjør at vi restorer fra test-dumpen og ikke prod-dumpen.

> ⚠️ **pgvector-forbehold.** `brew install pgvector` bygger mot Homebrews *standard* postgres, ikke `postgresql@16` → `vector.control` mangler i pg16-ens extension-katalog. Restoren feiler da på **21 kommandoer**, og alle 21 gjelder to tabeller: `ftd_document_blocks` + `ftd_document_chunks` (dokumentleser/AI-søk-embeddings). **Alt annet restores** — verifisert 2026-07-15: 31 brukere, prosjekter, timer, byggeplasser, dokumentflyt. Trenger du AI-søk lokalt:
> ```
> git clone --branch v0.8.5 https://github.com/pgvector/pgvector.git /tmp/pgvector
> cd /tmp/pgvector && make PG_CONFIG=/opt/homebrew/opt/postgresql@16/bin/pg_config && make install PG_CONFIG=/opt/homebrew/opt/postgresql@16/bin/pg_config
> ```
> deretter `CREATE EXTENSION vector;` + ny restore.

## 4. Teste en ny funksjon — løypa

1. **Kod.**
2. **Se den på localhost** (~1 min). Dekker: web-UI, i18n, globalt søk, navigasjon, tRPC-flyt, DB-lesing/skriving.
3. **Cowork-gate på diffen** (kode-verifisering mot faktisk kode, ikke beskrivelse).
4. **Merge til develop** — build-gate (`pnpm --filter @sitedoc/web build`) + docs-delta kreves.
5. **Test-deploy → bekreft på `test.sitedoc.no`.** Test deployer fra **develop**, så merge skjer først. Bygg **kun det som endret seg** (frontend-endring → `build sitedoc-test-web` alene; api-endring → begge, fordi web-bygget importerer tRPC-routeren). Bygg **sekvensielt** — to tunge images i samme `up -d --build` ga OOM-kaskade som tok ned prod 2026-07-11.
6. **Prod:** kun på eksplisitt go, med migrasjonsgate + container-helsesjekk + innlogget verifisering.

## 5. Hva localhost IKKE dekker

- **Mobil i simulator mot lokaltest (Kenneth-vedtak 2026-12-02, opphever «ingen simulator» 2026-10-08 for timer):** launch-konfig `lokaltest` (API :3001 med `ENABLE_DEV_LOGIN`) + `lokaltest-mobil` (Metro :8081, Expo Go 54) i `.claude/launch.json` (lokal, ikke sporet). Appen åpnes med `exp://localhost:8081` i simulatoren (iPhone 17 Pro); dev-login-knappene logger inn testbrukerne i `sitedoc_lokaltest`. Hemmeligheten er lokal (bare lokaltest) og står i launch-konfigen, fordi launch-prosessen ikke får lese filer agenten har skrevet (`Operation not permitted`). Turbo må kjøre `--env-mode=loose` og `PORT=3001` settes eksplisitt, ellers filtreres variablene bort eller API-et tar 3100. Ingen OTA, ingen EAS. Telefon trengs fortsatt for GPS/geofence og endelig godkjenning.
- **Mobil mot api-test.** Egen løype — se [simulator-opus-oppkobling.md](simulator-opus-oppkobling.md) (simulator) og [dev-login-agent.md](dev-login-agent.md) § localhost-port-forward (mobil mot api-test via SSH-tunnel).
- **AI-søk / dokumentleser.** pgvector-forbeholdet i § 3 → `ftd_document_*`-tabellene er tomme lokalt.
- **Migreringer.** Lokal DB er en test-kopi; nye migreringer kommer ikke automatisk. Etter schema-endring: ny restore (§ 3), eller `prisma migrate deploy` mot lokal.
- **Edge-lag.** Cloudflare/cloudflared, delt postgres-tilkoblingskvote og container-topologi finnes kun på server — se [infrastruktur.md](infrastruktur.md) + [DOCKER-NOTES.md](../../docker/DOCKER-NOTES.md).

## 6. Prøvebenk for annotering (døm strek/halo/tekst i nettleser)

`pnpm dlx tsx scripts/annotering-prøvebenk.ts` (fra repo-rot) skriver den delte annoterings-HTML-en til `scripts/annotering-prøvebenk.local.html` (gitignorert) med filvelger + verktøyknapper. Åpne den i nettleser, velg et ekte bilde og juster skaleringen ved å endre vindusbredden. Rent utviklerverktøy — automatiserer ingenting.

🔴 **Benken er for ØYNENE, ikke for en agent.** Den finnes for at Kenneth skal dømme tykkelse, kontrast og plassering på et ekte bilde i løpet av sekunder, i stedet for en merge-og-deploy-syklus pr. forsøk. **Den skal ikke drives av Playwright eller annen nettleserautomatisering.** ⚠️ **Målt to ganger 2026-09-29: forsøk på å automatisere den kostet 33 og 31 minutter og ga ingen resultater.** 🟢 **Skal et tall verifiseres, er det en funksjonstest** — forholdet mellom pilhode og strek er matematikk, ikke noe man klikker seg fram til. **Hvem som verifiserer hva: [SAMARBEIDSREGLER § En verifiseringsordre](SAMARBEIDSREGLER.md).**

## 7. Lokal testflate (Kenneth tester runder her, fra 2026-11-26)

Kenneth 2026-11-26: «kan vi teste i et annet miljø enn på server … jeg slipper å deploye hele tiden». Regelen for
testrunder står i [SAMARBEIDSREGLER § 3 DEPLOY OG TESTRUNDER](SAMARBEIDSREGLER.md); her står oppsettet.

| Ting | Verdi (målt 2026-11-26) |
|------|-------|
| **Tre** | `~/Documents/Programmering/SiteDoc-lokaltest`, alltid **detached** på rundens hash |
| **DB** | `sitedoc_lokaltest` (kopi av `sitedoc_test`). De seks env-filene i treet (`apps/api/.env`, `apps/web/.env.local`, `packages/db*/.env`) peker hit; hovedtreets `.env` er urørt |
| **Start** | `preview_start {name: "lokaltest"}` (`.claude/launch.json`, gitignorert) — web 3100 + api 3001 |
| **Eier** | Orkestrator starter og bytter; agentene rører verken treet eller `sitedoc_lokaltest` |

⚠️ **Postgres-serveren er 17.9, `pg_dump`/`psql` på PATH er 16** (`/opt/homebrew/opt/postgresql@16/bin`) og avbryter med
«server version mismatch» (målt 2026-11-26). Bruk `postgresql@17`-binærene. § 1-tabellens «`postgresql@16`» er derfor
utdatert for serveren.

**Rutine pr. runde** (orkestrator, maskin: Mac):
1. `preview_stop` på «lokaltest».
2. Sjekk ut rundens hash:
   ```
   cd ~/Documents/Programmering/SiteDoc-lokaltest && git fetch -q origin && git checkout -q --detach <hash>
   ```
3. `pnpm install --frozen-lockfile`
4. `prisma generate` ×4:
   ```
   for p in db db-timer db-maskin db-varelager; do pnpm --filter @sitedoc/$p generate; done
   ```
5. Ved ny migrering i runden, i pakken som har den (lov mot lokal DB, aldri mot server):
   ```
   pnpm --filter @sitedoc/<pakke> migrate:deploy
   ```
6. `preview_start {name: "lokaltest"}`, og poll til siden svarer før meldingen sendes.

**Meldingen til Kenneth** har alltid fire deler: **(a)** er lokal server endret (hash før → nå) · **(b)** Cmd+Shift+R
før test · **(c)** teststeg med forventet resultat pr. steg («Godkjent betyr: …», se **Testpunkt** under) · **(d)** hva svaret fører til.

**Kopi-DB for agentens skjermbilder** (UI-retting, [ordre-og-agent.md § 4 Ordre-anatomi](ordre-og-agent.md)):
```
P=/opt/homebrew/opt/postgresql@17/bin; $P/createdb sitedoc_<agent> && $P/pg_dump sitedoc_lokaltest | $P/psql -q sitedoc_<agent>
```
`pg_dump`-leddet er målt (2026-11-26, `--schema-only` mot `sitedoc_lokaltest`); `createdb`/`psql`-leddet er umålt.

### Parallelle runder — ingen dødtid for Kenneth (Kenneth 2026-11-27)

Kenneth: «kan du nå finne en måte å jobbe på slik at jeg slipper dødtid mens vi venter på koding» → «ja».

- **To spor samtidig**, hvert med **én agent og ett tema** (maks 3 beslektede rettinger). Eksempel 2026-11-27: w1 = runde 3 (maskin/vare i dagskortet), w5 = runde 4 (hjemreise fra «Annet sted»).
- **Filgrense i ordren:** hver ordre navngir delene den andre agenten eier (komponent/linjer) og sier «rør ikke; trenger du dem: STOPP og meld i løsningsforslaget».
- **Løsning før kode:** agenten skriver løsningsforslag (målt fil:linje, før/etter for brukeren, hva som bevares) i `inbox-orkestrator.md`; orkestrator godkjenner på vedtatt innhold (hjemmel = Kenneths ord i FASIT) og nudger «kod».
- **Kø til testflaten:** runden som **først** har Kontrollør-GODKJENT settes opp på 3100 (rutinen over) og Kenneth tester den; den andre står klar når han er ferdig. Aldri to temaer i samme testliste.
- **Merge i den rekkefølgen Kenneth sier «virker».** Runden som merges sist: agenten rebaser på `origin/develop` og kjører regel 10 på nytt; konflikt = én ekstra agenttur, ikke Kenneth-tid. Deploy = siste lokalt godkjente merge (SAMARBEIDSREGLER § 3).
- **Agenten jobber i SITT EGET worktree** (sesjonen er hook-låst dit). Ny runde = `git fetch && git switch -c <branch> origin/develop` i eget tre, etter `git status` rent. **Aldri** be agenten lage nytt worktree (2026-11-27: w1/w5 fikk hook-stopp i `web-timer-w1-r3`/`-w5-r4`). Etter merge slettes branchen, ikke agentens tre.
- Trenger Kenneth to runder oppe samtidig: testflate nr. 2 (egen port + egen DB-kopi) settes opp først når én flate faktisk er flaskehalsen.

**Dekker ikke:** mobil (telefonen peker mot test), prod-oppsett, opplastede filer.

### PDF-motoren lokalt (Kenneth 2026-12-06)

Kenneth 2026-12-06: «ja, installer pdf motoren lokalt». Uten den gir «Last ned PDF» 500 (`getaddrinfo ENOTFOUND pdf-render`),
fordi `PDF_URL` ellers er `http://pdf-render:3304` (`apps/api/src/services/pdf-render-klient.ts`). Oppsettet under er målt av
testagenten 2026-12-06 (runde 42), uten endring i repo-filer eller `.env`:

| Ting | Verdi |
|------|-------|
| **Tjenesten** | `docker/pdf-render` i lokaltest-treet: `npm install --no-package-lock` + `playwright install chromium` (playwright 1.49), start med `npm start` (`node server.mjs`). Lytter på port 3304; `/health` svarer |
| **Web og API** | Begge prosessene startes med `PDF_URL=http://localhost:3304`. Arkiv-PDF-en rendres i web-prosessen (`/api/trpc/arkiv.rendr` på 3100) |
| **Bilder i PDF-en** | Web-prosessen startes også med `UPLOADS_DIR=<lokaltest>/apps/api/uploads`. Uten den mangler alle vedlegg («MANGLENDE VEDLEGG»), fordi web ellers leser `apps/web/uploads`, som ikke finnes |
| **Varighet** | Pakkene ligger i treet. Tjenesten og de to env-verdiene må settes på nytt når web/API eller maskinen startes på nytt; de står ikke i `.claude/launch.json` |

### Testpanel — strukturert testrunde nederst i lokal SiteDoc (Kenneth 2026-11-27)

Kenneth 2026-11-27: «under vinduet til sitedoc lager vi et testvindu … Knappen neste er et signal på at jeg er klar å vurdere neste steg.» Merget 2026-11-27 (`d0edc410`).

| Ting | Verdi |
|------|-------|
| **Vilkår** | `NODE_ENV=development` **og** `NEXT_PUBLIC_SITEDOC_TESTPANEL=1` (`apps/web/src/components/testpanel/TestpanelPort.tsx`). Prod-bygg: grenen er død kode, panel-chunken lages ikke; API-ruten svarer 404 (`apps/web/src/app/api/testpanel/route.ts`) |
| **Mappe** | `SITEDOC_TESTPANEL_DIR` (server-env, i lokaltest-treets `apps/web/.env.local`) = `<hovedtre>/relay/testrunder`. `NEXT_PUBLIC_*` byttes inn ved start → start dev-serveren på nytt etter endring |
| **Filer** | `aktiv.json` = `{ "fil": "<runde>.json" }` (kun `[a-z0-9-]+.json` i samme mappe). Runde-fila: `{ runde, hash, steg[], pause?, agentNaa?, sjekk?, fane? }` (`sjekk`: `{ hensikt, resultat: [{ tekst, ok }], testdata?, punkt? }` \| null — se **Panelet ved kontrollpunkt**) (`fane`: `[a-z0-9-]+`, agentens fanenøkkel — se **Fane** under); steg: `nr, hvaTestes, handling, forventet, agentSa, agentVurdering (godkjent/avvik/null), status (klar/venter_agent/venter_kenneth/ferdig), kenneth { vurdering, merknad, forbedring, tid, punkter? ([{ punkt, merknad }] — gjennomgang) } \| null, markering? ({ tekst } \| { selektor } \| null), forbedringer? ([{ tekst, tid }]), startUrl? (sti i appen, `/…`, aldri `//` eller full URL), startMarkering? (som markering), agentLogg? ([{ tekst, tid }]), kontrollpunkter? ([{ hva, side? }] — spørsmålet Kenneth skal avgjøre og, valgfritt, på hvilken side), gjennomgang? ([{ punkt (navn eller nr), hensikt, resultat: [{ forventet, fikk, ok } (tabell Forventet \| Fikk \| ✓/✗, ✗-rader røde) \| { tekst, ok } (gammel form, liste som før)], testdata?, url?, gjort? ([tekst]), forNaa? ({ for, naa, forUrl? }), endringer? ([{ tekst \| selektor, etikett }] — «Nytt»-rammer på punktets side) }] — se **Gjennomgang**)`. Schema: `components/testpanel/schema.ts` (Zod). Panelets POST (`type`: `svar` / `pause` / `forbedring` / `start`) patcher rå JSON og bevarer alle andre felt, også felt utenfor schemaet (`lagring.ts`) |
| **Plass** | Fast rute nederst, **maks 1/3 av vindushøyden** (`33vh`, `PANEL_ANDEL`/`panelTak`, følger vinduet ved endring; Kenneth 2026-12-14: «Testvinduet tar for stor plass. … jeg kan ikke scrolle vinduet å se hva testen mener»). Under taket: 260 px; resymé i gjennomgang fyller taket; punktvisning: 260 px + det punktet ikke får plass til; + 20 px feltrad ved aktivt steg, pluss det feltene vokser; + «Sjekk nå»-boksens høyde + 8 px, minst 68 px; 32 px minimert. Topplinja (runde · steg · Pause · Minimer) står fast; «Sjekk nå», feltraden og innholdet ruller i ett område under den (`testpanel-innhold`), og knappekolonnen (Godkjent/Avvik/Neste/Lagre) er `sticky` øverst i det (test `__tests__/testpanel-hoyde.test.tsx`). Mens den er montert krympes `body`, `.h-screen` og `.min-h-screen` med panelhøyden (`html[data-testpanel]`); sider med inline `100vh`/`100dvh` dekkes ikke. Et åpent SiteDoc-vindu (`dialog:modal`) får `bottom` = panelhøyden og `max-height` = plassen over panelet, så et høyt vindu ruller inni og Lagre ligger aldri bak panelet (Kenneth 2026-11-27: «modalen er så lang at den ligger bak testpanelet»; `BUNNMARG_CSS` i `Testpanel.tsx`, test `__tests__/testpanel-hoyde.test.tsx`). Fullskjerm-overlegg med `fixed inset-0` (f.eks. bildevisningen) får også `bottom` = panelhøyden, så knapperaden ligger over panelet (runde 39 funn A; samme `BUNNMARG_CSS`, test i `testpanel-hoyde.test.tsx`). Andre overlegg dekkes ikke. **Høydekontrakt:** panelet setter `--sitedoc-bunn-dekket` på `<html>` til sin synlige høyde i px (260/280/32 + «Sjekk nå» + feltvekst, målt med ResizeObserver) og fjerner den når det avmonteres; brukes av `useFlytendeListe` (ordre 2026-11-29 T2; `Testpanel.tsx`, test `__tests__/testpanel-r13.test.tsx`) |

**Statusflyt pr. steg:** `klar` (panelet viser «agenten starter steget» og «Agenten starter steget …», ingen startknapp; vurdering og Neste låst, merknad og forbedring åpne) → agenten starter steget selv og setter `venter_agent` (API-et har fortsatt POST `start`, kun aktivt steg og kun fra `klar`, ellers 409; `lagreStart` i `lagring.ts` — panelet sender den ikke lenger) → `venter_agent` (panelet viser «Agenten kjører steget …», Godkjent/Avvik og Neste låst) → agenten fyller `agentSa` + `agentVurdering` og setter `venter_kenneth` → Kenneth velger Godkjent/Avvik, skriver merknad (påkrevd ved Avvik) og ev. forbedring (valgfri) → **Neste** (grå til kravene er oppfylt) lagrer `kenneth` og setter `ferdig` → agenten ser `ferdig` og starter neste steg selv (se under). Aktivt steg = laveste `nr` som ikke er `ferdig`. Panelet poller hvert 500 ms.

**Testagenten starter steget selv (Kenneth 2026-12-13: «testagent må starte testen»; erstatter «Kenneth styrer tempoet» 2026-11-28, «La meg få en startknapp for testen»).**
- Agenten starter hvert steg selv: den setter steget fra `klar` til `venter_agent` i runde-fila og kjører det. Første steg starter den når runden er klar; de neste når forrige steg står `ferdig`.
- Kenneth trykker bare «Fortsett» ved kontrollpunktene og gir vurderingen av steget (Godkjent/Avvik og Neste). Pause står fortsatt som nødbrems inni et steg.
- Panelet har ingen «Start steg»-knapp: et steg i `klar` viser «Agenten starter steget …» og «· agenten starter steget» i toppstripa; Godkjent/Avvik og Neste er låst til agenten er ferdig (`klar` i `Testpanel.tsx`, test `__tests__/testpanel-start.test.tsx`).
- Filer uten `klar` virker som før: et steg som står i `venter_agent`, kjøres med en gang.

**Gå til start (2026-11-28):** «en knapp som sier -> gå til start test … da kan jeg selv prøve dersom jeg ikke ser alt agenten gjør».
- Har steget `startUrl`, står knappen **Åpne stegets startside** ved «Hva agenten tester» (het «Gå til start» til 2026-11-29; Kenneth: «betyr det steg 1? eller start dette steget på nytt?»). Den åpner siden steget starter på. Den starter ikke steget, og den går ikke til steg 1. Den navigerer i appen med `next/link`, uten full omlasting.
- Etterpå rammes `startMarkering` inn med samme amber ramme som `markering`. Det er det Kenneth skal klikke først. **Panelet klikker aldri selv.**
- Rammen skjules når agenten tar over (`venter_agent`) eller steget byttes.
- Mens agenten kjører, er knappen grå og ingen lenke, så siden ikke flyttes under agenten (`Testpanel.tsx`, test `__tests__/testpanel-start.test.tsx`).

**Underveis (RETUR 2, Kenneth 2026-11-27):**
- **Pause/Fortsett** i toppstripa setter `pause` på runden.
- **Lagre forbedring** kan brukes når som helst, også mens agenten kjører. Teksten legges i `steg.forbedringer[]`, og status endres ikke.
- Det som står i forbedring-feltet når du trykker Neste, går som før til `kenneth.forbedring`.
- Linjen «Agenten: …» viser `agentNaa`.
- **Bla i stegene** (Kenneth 2026-12-02: «bla frem og tilbake i agentens teststeg for å analysere hva som skjedde. pil frem og pil tilbake»): ‹ › ved «steg X av N» viser et annet steg kun til lesing — hva agenten testet, forventet, «Agenten så», agentens kommentarer i steget (`agentLogg`), ditt svar og lagrede forbedringer. Ingen POST: status, aktivt steg og kladden står urørt. «Tilbake til aktivt steg» (eller › forbi siste) gir aktivt steg igjen; i ferdig runde kan hele runden gås gjennom. Markering og «Åpne stegets startside» følger aktivt steg. Runder fra før 2026-12-02 har ingen `agentLogg` og viser steget uten kommentarer (`Testpanel.tsx` `StegVisning`, test `__tests__/testpanel-bla.test.tsx`).
- **Merknad og forbedring kan alltid skrives**, også under pause, før steget starter og mens agenten kjører (Kenneth 2026-11-29: «merknadvinduet er ikke aktivt. jeg kan ikke skrive der»). Bare Godkjent/Avvik og Neste låses til agenten er ferdig. Teksten står som kladd til Neste er lagret (`Testpanel.tsx` `låst`, test `__tests__/testpanel-r13.test.tsx`).
- `handling` (selve testen agenten utfører) og `forventet` står i **fet** tekst; `hvaTestes` og «Agenten så» er normal tekst (Kenneth 2026-11-27 og 2026-11-28: «sette forventet tekst med bold skrift for å utheve forventet utfall», `Testpanel.tsx`, `data-testid="testpanel-forventet"`).
- **Kladden står til den er lagret** (Kenneth 2026-11-28: «Mine kommentarer som jeg legger inn i merknad forsvinner mens jeg driver å tester forskjellige ting»).
  - Det som er valgt og skrevet (vurdering, merknad, forbedring), lagres i nettleserens localStorage under `sitedoc-testpanel-kladd:<runde>:<hash>:<nr>` og leses inn igjen etter omlasting.
  - Målt rotårsak: feltene lå bare i React-tilstand. En full omlasting tømte dem, for eksempel bytte av bruker (impersonering start og stopp setter `window.location.href`), Cmd+Shift+R eller dev-serverens omlasting. Et øyeblikk uten aktivt steg i pollingen tømte dem også.
  - Kladden slettes når Neste er lagret. Står `aktiv.json` tom et øyeblikk, står feltene urørt (`Testpanel.tsx`, test `__tests__/testpanel-kladd.test.tsx`).
- **Fane** (Kenneth 2026-12-06: «det er et problem at testpanelet vises på andre sider enn der agenten jobber. nå skeddde akkurat det -> agenten åpnet et annet vindu enn der jeg startet testpanelet»): har runden `fane`, viser bare fanen der sessionStorage `sitedoc-testpanel-fane` har samme verdi panelet, og tittelen der får «▶ TEST » foran (legges på igjen når Next bytter tittel; `MutationObserver` på `<head>`). Andre faner med lokaltest viser én linje i minimert høyde, «Testen kjører i fanen merket ▶ TEST», uten knapper, markering og tegnelag, og sender ingen POST. Nøkkelen leses ved hver henting (500 ms), så den kan settes etter at siden er lastet. Runder uten `fane` virker som før i alle faner (`Testpanel.tsx` `FANE_NØKKEL`/`useTittelPrefiks`, test `__tests__/testpanel-fane.test.tsx`). Tekstene er faste norske strenger som resten av panelet (ordre 2026-11-27 pkt 5: utviklerverktøy, aldri i prod-bygget).
- `markering` tegnes som en amber ramme rundt elementet. Rammen er et eget overlegg med `pointer-events: none` (`components/testpanel/Markering.tsx`), så siden under test endres ikke.
- Oppslag skjer på synlig tekst, `aria-label` eller input-verdi blant knapper, lenker, faner og etiketter. `selektor` er reserve.
- Finnes ikke elementet, viser panelet «Fant ikke «…»».

**Tegning (TILLEGG 4, Kenneth 2026-11-27: «markere rett i sitedoc slik at jeg kan ta skjermbilde. markeringer lagres ikke»):**
- **Tegn** i toppstripa slår tegning på. Verktøy: pil, linje, rektangel, ellipse, frihånd; farger rød/gul/blå/svart; **Angre** og **Tøm** (`components/testpanel/Tegning.tsx`).
- Mens Tegn er på, fanger overlegget pekeren, og klikk når ikke SiteDoc. **Esc** eller Tegn igjen slår av; tegningen står (`pointer-events: none`) og SiteDoc kan brukes til du trykker Tøm.
- **Lagres ikke:** figurene ligger kun i React-state — ingen fil, localStorage eller POST. De forsvinner ved Tøm, reload og stibytte (`usePathname`).
- Skjermbildet tar du selv (Cmd+Shift+4). Tekst til tegningen skrives i forbedring eller merknad.
- **Kjent grense:** overlegget følger viewporten, ikke siden. Ruller du, blir tegningen stående mens siden flytter seg.

**Med SiteDoc-vindu åpent (retur 2026-11-27, Kenneth: «modalen deaktiverte testpanelet»):**
- SiteDocs `Modal` åpner med native `dialog.showModal()`. Nettleseren gjør da alt utenfor vinduet inert, og et klikk på panelet traff vinduets backdrop (målt i Chromium; `popover` er også inert).
- Panelet, tegnelaget og markeringen rendres derfor via portal i én fast vert som flyttes inn i det øverste åpne vinduet og tilbake til `body` når det lukkes (`components/testpanel/Vert.ts`, `useVert`). Verten flyttes, portalen byttes ikke, så merknad, vurdering og tegning står.
- Klikk i panelet lukker ikke vinduet. Esc i et panelfelt med vindu åpent får `preventDefault` og lukker ikke vinduet; Esc slår fortsatt av Tegn.
- Markering: med vindu åpent velges treff inni vinduet før treff bak det (`finnMarkert`).
- **Fokus står når vinduet åpnes eller lukkes** (runde 25 funn 3, Kenneth 2026-12-02 «tiltak 1»): skrivefeltet i panelet som hadde fokus rett før verten flyttes — har fokus nå, eller mistet det i samme oppgave fordi vinduet tok fokus — får fokus og markørposisjon tilbake etter flyttingen. Fokus som er flyttet ut av panelet før det, hentes ikke tilbake, og agentens klikk i siden tar fortsatt fokus (vedtatt, ikke rettet) (`Vert.ts`, test `__tests__/testpanel-vertfokus.test.tsx`).
- **Agentens skriving av runde-fila tar ikke feltet** (runde 25 funn 3, Kenneth 2026-12-02 «Mens agenten jobber, blir jeg kastet ut av skriving i dette feltet»): målt at `agentNaa`, `markering`, status, pause og en halvskrevet fil (500) gir samme textarea med fokus og tekst (test `__tests__/testpanel-fokus.test.tsx`). Fokus mistes når agenten klikker i siden — den styrer samme nettleser; teksten står (kladden).

**Testagentens regler:**
- **Planen skrives med alle steg i `status: "klar"`.** Hvert steg får `startUrl` (siden testen begynner på) og, der det finnes, `startMarkering` (det første som skal klikkes).
- **Testpunkt = spørsmålet Kenneth avgjør** (Kenneth 2026-12-14: «jeg fanger ikke opp at det er noe mer som skal kontrolleres og godkjennes. Nå godkjenner jeg uten å vite hva jeg godkjenner» · «jeg vil ikke gå videre før jeg har oversikt og en test jeg kan stole på»):
  - Et testpunkt (kontrollpunkt, punkt i `gjennomgang[]`) er et spørsmål om brukerutfallet Kenneth skal avgjøre. Det er ikke en sjekk av UI-strenger: ordlyd, strenger og utheving verifiserer Kontrollør i koden.
  - `forventet` starter med «Godkjent betyr: …» i klartekst.
  - Få punkter: ett punkt pr. beslutning.
- **Agenten setter selv `klar` → `venter_agent`** for aktivt steg (laveste `nr` som ikke er `ferdig`) og kjører steget. `status` er dermed også agentens felt ved start.
- **Ny kjøring:** nullstill stegene til `klar` (ikke `venter_agent`). Tøm `agentSa`, `agentVurdering` og `kenneth`.
- Skriver planen og egne felt (`agentSa`, `agentVurdering`, `status` → `venter_kenneth`, `markering`, `agentNaa`) direkte i fila, **atomisk** (skriv til tmp, så `rename`).
  - **Les fila rett før hver skriving** og rør bare egne felt.
  - Rør aldri `kenneth` eller `forbedringer`, fordi de eies av panelet. `pause` rører agenten bare ved et kontrollpunkt, og bare for å sette den på.
- **Kontrollpunkt — agenten stopper og Kenneth sjekker** (Kenneth 2026-12-10: «be agenten stoppe opp og be meg sjekke der det skal kontrolleres og hva som kontrolleres. … det er bedre at agenten bare fortløpende finner testen, stopper opp når rett side vises, la meg klikke fortsett når jeg fikk se og analysert det jeg trenger å se.»):
  - Agenten gjør forarbeidet fortløpende (navigering, data, oppsett) uten å stoppe.
  - Når siden med det som skal kontrolleres vises, markerer agenten stedet (`markering`), skriver `agentNaa` = «SJEKK: <hva som kontrolleres>» (også i `agentLogg`) og setter `pause: true`. Dette er det eneste stedet agenten setter `pause`.
  - **SJEKK: hensikt og resultat, minimalt** (Kenneth 2026-12-12 etter runde 63: «klarer vi med minimalt av tekst å treffe mer presist med handling og resultat, f.eks sort tekst for handling, blå tekst for handling, kanskje jeg klarer å skille hensikt og resultet. resultat kortest mulig og isolert til kun den delen som ble utført nå.», «med så mye tekst som dette -> drukner jeg», «vi kan benytte sort og blå tekst i samme gule infoboks», «det hadde vært fint om testen her viser med sort tekst hva som er hensikten og blå skrift med hva som ble oppnådd og er ok, dersom noe feiler rød tekst»):
    - SJEKK har to deler. **Hensikten** er én linje: hva kontrollpunktet skal vise, og kort hva som ble gjort. **Resultat** er korte deler med ✓ eller ✗, bare for det denne handlingen viste.
    - Er testdata endret, står det på en egen kort linje. Ellers står ingen testdata-linje.
    - Ved ✗ står hva som kom i stedet, med høyst fem ord.
    - Når Kenneth har trykket Fortsett, nuller agenten `sjekk`-feltet i rundefila før neste kontrollpunkt (orkestrator 2026-12-12, etter Kontrollørs anbefaling i RETUR 1 på `fix/testpanel-sjekk-linjer`).
    - ✅ Agenten skriver SJEKK i feltet `sjekk` i rundefila (`{ hensikt, resultat: [{ tekst, ok }], testdata?, punkt? }`, `sjekkSchema` i `schema.ts`). Alt står i den samme gule «Sjekk nå»-boksen: hensikten i sort, ok i blått, feil i rødt, og `punkt` uthever kontrollpunktet (`SjekkStrukturert` i `Testpanel.tsx`; se «Strukturert «Sjekk nå»» under).
    - ✅ «Sjekk nå»-boksen viser linjeskiftene (`whitespace-pre-line`, `data-testid="testpanel-sjekk-tekst"` i `Testpanel.tsx`) og vokser med antall linjer, så hele teksten står; panelet vokser like mye, så Merknad, Forbedring og «Fortsett» beholder plassen (Kenneth 2026-12-12: «jeg klarer ikke å tolke om handlingen ble som forventet eller om det er avvik»; målt før: linjeskift ble mellomrom og panelet bare 68 px høyere; test `__tests__/testpanel-sjekk.test.tsx`).
  - Agenten venter til Kenneth har trykket «Fortsett» (`pause` av), og går så videre til neste kontrollpunkt eller avslutter steget.
  - Kontrollpunktene kan skrives på forhånd i stegets `kontrollpunkter[]` (valgfritt).
  - **Panelet ved kontrollpunkt** (ordre 2026-12-10): når `pause` er på og `agentNaa` begynner med «SJEKK:», viser det åpne panelet en stor «Sjekk nå»-boks med teksten etter «SJEKK:» og «Fortsett» inne i boksen. Toppstripa har da ingen «Fortsett», og den lille pauselinjen og «Agenten: …» vises ikke. Minimert viser toppstripa «Sjekk nå: …» og «Fortsett». Panelet blir like mye høyere som boksen (+ 8 px, minst 68 px, `HØYDE_SJEKK`; boksen vokser med SJEKK-linjene), så boksen tar ikke plass fra feltene (runde 58, Kenneth 2026-12-11: «radene er minimert slik at jeg ikke kan klikke inn i tekstboks når agenten melder Sjekk nå» — målt 10 px før). Uten «SJEKK:» er pausen og høyden som før (`Testpanel.tsx`, `sjekkNå` i `schema.ts`).
  - **Strukturert «Sjekk nå»** (Kenneth 2026-12-12: «det hadde vært fint om testen her viser med sort tekst hva som er hensikten og blå skrift med hva som ble oppnådd og er ok, dersom noe feiler rød tekst», «resultat kortest mulig og isolert til kun den delen som ble utført nå», «med så mye tekst som dette -> drukner jeg»): når `pause` er på og runde-fila har `sjekk`, viser den samme gule boksen `hensikt` i sort (hva kontrollpunktet skal vise og hva som ble gjort, én linje; eget navn så det ikke forveksles med stegets `handling`), hver `resultat`-del med `ok: true` i blått med ✓ grønn og hver del med `ok: false` i rødt i sin helhet med ✗, og `testdata` liten og grå bare når feltet finnes — ingen egne bokser eller bakgrunner. `punkt` (1-basert nummer i `kontrollpunkter[]`) uthever punktet. Minimert stripe viser `hensikt`. Uten `sjekk` vises «SJEKK:»-teksten i `agentNaa` med linjeskift som før (`SjekkStrukturert` i `Testpanel.tsx`, `sjekkSchema` i `schema.ts`, test `__tests__/testpanel-sjekk.test.tsx`).
  - **Merknad og Forbedring** står under hverandre i egen rad over steget, like brede som panelets innhold, to linjer hver; de vokser med teksten til 130 px (deretter ruller feltet), og panelet vokser like mye, så knappene alltid er synlige. Raden vises for aktivt steg, ikke ved bla eller ferdig runde; den gjør panelet bare 20 px høyere (`HØYDE_FELT`), fordi høyrekolonnen da bare har Godkjent/Avvik, Lagre forbedring og Neste. Steget (hva testes, forventet, kontrollpunkter) ruller ved behov (Kenneth 2026-12-11: «vinduet er så smalt at jeg ikke ser hva jeg skriver», «jeg kunne skrive, men feltene ble veldig smale», «kanskje det er en fordel om feltene blir bredere istedenfor høyere» — målt 320 × 41 px før, i høyrekolonnen `w-80` slik feltene sto siden panelet ble laget; «Sjekk nå»-boksen klemte dem videre til 10 px. Etter: full bredde × 50 px; test `__tests__/testpanel-sjekk.test.tsx`).
  - `kontrollpunkter[]` vises i steget som nummerert liste, også når Kenneth blar tilbake til et steg. `side` er valgfri; uten den vises bare `hva`. Aktivt punkt er uthevet: `sjekk.punkt` når det finnes og er innenfor listen (målt av Fabel 2026-12-12: tekst som begynner med «Gjort:» traff ikke), ellers det siste «SJEKK:» i stegets `agentLogg` (og `agentNaa`) der teksten er lik punktets `hva` eller begynner med den (store/små bokstaver og mellomrom ignoreres). Ingen treff gir ingen utheving. Skriv derfor «SJEKK: <hva>» med punktets `hva` først (`aktivtKontrollpunkt` i `schema.ts`, test `__tests__/testpanel-sjekk.test.tsx`).
- **Gjennomgang — agenten kjører runden selv, Kenneth går gjennom etterpå** (Kenneth 2026-12-13: «Er det en mulighet at agenten kjører gjennom testen selv. Og linker til testsider kan åpnes av meg for kontroll etter testen. Jeg leser et resyme av testen, hver fortsett har en link. Vis sort, blå og rød tekst slik testen i dag gjør. Det hadde vært fint å bare klikke gjennom etterpå å verifisere mine eventuelle kommentarer, og da legge inn kommentar på rett side slik testen gjør i dag?»). `Gjennomgang.tsx` + `Testpanel.tsx`, test `__tests__/testpanel-gjennomgang.test.tsx` (ekte runde 66-fil).
  - **Agenten:** kjører hele runden uten `pause` og uten `sjekk`. For hvert kontrollpunkt legger den et element i `steg[n].gjennomgang[]`: `punkt` (punktets navn eller nr), `hensikt` (sort), `resultat: [{ tekst, ok }]` (blått/rødt), `testdata?`, `url?`, `gjort?` (hva agenten gjorde, i rekkefølge og kort: «Valgte Ola», «Krysset uattesterte», «Trykket Lagre»). Når steget er kjørt: `agentSa` + `agentVurdering` og `venter_kenneth`; så neste steg. Pause virker som nødbrems som før.
  - **Lenke og testdata pr. punkt — regler for testagenten** (Kenneth 2026-12-13: «Hvert punkt får en lenke som åpner siden i den tilstanden agenten kontrollerte […] -> dette er den ønskede måten. men jeg ser at dersom ting lagres, så er ikke visningen tilgjengelig lenger etterpå» · «jeg ønsker testinformasjonen sammen med lenken, slik at jeg kan lese hva agenten gjør og sjekke siden at den er visuelt bra»):
    - Hvert punkt har `url` som åpner siden i den tilstanden agenten kontrollerte, med filterparametere (rapportsiden: `fra`, `til`, `uattesterte`, `prosjekt`, `ansatt`). Aldri samme lenke på alle punktene. Lenken er bare en snarvei for Kenneth: agenten har først nådd samme visning med klikk (se **Klikk som bruker** under).
    - Hvert punkt har `gjort`: hva agenten gjorde, i rekkefølge og kort. Hvert klikk står der med knappene og menyene slik de heter, f.eks. «Timer-rapport → Eksporter → Rediger → Hver registrering for seg». Tall og detaljer står her, ikke i Forventet/Fikk.
    - Hvert punkt har `forNaa` (Kenneth 2026-12-13: «ok, selve testpanelet er nå fungerende. men ditt forslag, før og nå vil bli en forbedring»): hva brukeren så før endringen (`for`) og hva brukeren ser nå (`naa`), med konkrete tall eller tekst. Er punktet en ny funksjon, er «Før» det brukeren gjorde før, eller «fantes ikke».
    - **`forNaa.forUrl` — «Åpne før»** (Kenneth 2026-12-14: «jeg fikk ikke noe å sammenligne -> det var ingen vis forskjell fra før til nå i testen»): når runden tester en endring, settes `forUrl` til samme side og samme filtre på før-versjonen (`http://localhost:3101/…`). Har før-versjonen ikke siden, peker `forUrl` til den nærmeste siden der brukeren gjorde det før. Panelet godtar bare http(s) på samme vertsnavn som panelet (`forSti`); ellers ingen lenke.
    - **Før-versjonen:** eget tre `SiteDoc-for` (detached på commiten før endringen, f.eks. `654c1ef7^1` for «Linjer»), startet med `next dev --port 3101` i `apps/web`, mot samme lokale database som lokaltest, uten testpanel (`NEXT_PUBLIC_SITEDOC_TESTPANEL` ikke satt). Samme data i før og nå; lagring i før-versjonen endrer de samme radene.
    - Et punkt som **lagrer**, får egne testdata (annen dato eller ansatt), så lenken til et tidligere punkt fortsatt viser det punktets tilstand. Trengs både før og etter lagring: to punkter på to like datasett, ett urørt og ett lagret.
    - Kan tilstanden ikke åpnes med en lenke (dialog, valg i en meny), står det som siste linje i `gjort` hva Kenneth skal klikke og se.
    - **Ett punkt = én synlig forskjell** (Kenneth 2026-12-14: «beklager, men jeg finner ikke ut hva som er nytt og gammelt fra visningen. Kan vi finne en måte å vise dette?»):
      - Forventet → Fikk gjelder bare det lenken viser.
      - Flere kontroller i samme punkt blir egne punkter.
      - Ligger forskjellen i et vindu, åpner lenken vinduet. Rapportsiden: `eksport=faktura|lonn|full` og valgfri `oppsett=poster|dagbilag|linjer` åpner eksportvinduet for den innebygde malen (se [timer.md § Lenke som åpner eksportvinduet](timer.md)). Finnes ingen slik lenke, står klikket som siste `gjort`-linje.
    - Testdata ryddes **først etter at Kenneth har vurdert runden**, med restore-fil.
    - **«Nytt»-markering** (Kenneth 2026-12-16: «det jeg savner er at testen klarer å fremheve endringene i nå»): hvert punkt markerer alle endringer på nå-siden med `endringer` (selektor eller tekst, pluss etikett). Det som er umarkert, skal være likt før. 🟡 Vedtatt, feltet bygges av w1 (`feat/testpanel-…`), ikke på origin 2026-12-16.
    - **Forventet/Fikk kort** (Kenneth 2026-12-16: «jeg klarer ikke å lese lett forventet resultat»): hver resultatlinje skrives som `{ forventet, fikk, ok }`, med høyst rundt 8 ord pr. celle. Tall og detaljer står i `gjort`. 🟡 Vedtatt, bygges av w1; i dag er formen `resultat: [{ tekst, ok }]` (`PunktInnhold`).
    - Ingen skjermbilder.
  - **Modus:** panelet er i gjennomgang når minst ett steg har `gjennomgang[]` med punkter (`erGjennomgang` i `schema.ts`). Uten feltet: vanlig modus, uendret.
  - **`url`:** en sti i appen (`/…`), eller full adresse på samme vert som panelet (`http://localhost:3100/…` på lokaltest) — panelet bruker da stien. Annen vert eller ugyldig verdi gir punktet uten lenke; fila avvises ikke (`gjennomgangSti`). Rapportsiden leser `fra`, `til`, `uattesterte`, `prosjekt` og `ansatt` fra adressen; sider uten slike parametere åpnes bare.
  - **Punktet** (resymé og punktvisning likt, `PunktInnhold`): hensikt (sort) → **Før:** … → **Nå:** … (`forNaa`, én linje; utelates uten feltet eller ved feil form, fila avvises ikke) → **Hva agenten gjorde** (nummerert; utelates uten `gjort`, tomme linjer og feil type hoppes over, fila avvises ikke) → **Forventet → Fikk** (`resultat[]`, blått ✓ / rødt ✗) → **Testdata:** → **Åpne siden ↗** nederst (ordre 2026-12-13), med **Åpne før ↗** ved siden av når `forNaa.forUrl` finnes (ny fane; «Åpne siden» åpner i samme fane som før).
  - **Resymé** (standard): alle steg og punkter i rekkefølge med samme farger som «Sjekk nå», agentens og Kenneths status pr. steg og Kenneths kommentar under punktet. Klikk på punktnavnet eller **Gå gjennom** (første punkt i aktivt steg) åpner punktvisningen.
  - **Punktvisning:** ett punkt; topplinjens ‹ › blar punkt for punkt over hele runden (‹ fra første punkt = resymé; **Resymé** står i topplinja). Panelet vokser med punktet opp til taket (1/3 av vinduet); over det ruller punktet, og knappene står. **Siden følger punktet:** panelet åpner punktets side i fanen (`router.push`). Mens et steg står i `klar`/`venter_agent` kjører agenten i samme fane: da flyttes ikke siden, og lenken er grå.
  - **Visningen står over omlasting** (POST 2026-12-16 (2), Kenneth: «… da var N1 endret til visning #3 uten at jeg ville det»): punktet/steget fanen viser lagres pr. fane og runde i sessionStorage (`sitedoc-testpanel-visning:<runde>:<hash>`) og leses inn igjen. En gjenopprettet visning flytter ikke siden; første klikk på ‹ › / Neste punkt gjør. Rotårsak målt i lokaltestens `.next/trace`: ny testpanel-kode i lokaltest gir `client-full-reload` i alle åpne faner (Fast Refresh godtar ikke testpanel-modulene), og visningen lå bare i React-tilstand (`Testpanel.tsx` `lesVisning`/`skrivVisning`, tester i `testpanel-gjennomgang.test.tsx` og `testpanel-bla.test.tsx`).
  - **«Nytt»-rammer** (Kenneth 2026-12-16: «det jeg savner er at testen klarer å fremheve endringene i nå, det som er annerledes enn i før»): når punktet er aktivt og fanen står på punktets side (samme sti, og hver parameter som står i adressen har samme verdi i punktets `url`; en parameter siden har fjernet etter lasting, som rapportsidens `?oppsett=`, teller ikke — POST 2026-12-16 (3)), får hvert treff av `endringer[]` en fiolett ramme med lappen «Nytt: <etikett>» (eget overlegg, `pointer-events: none`, følger scroll og resize hvert 250 ms; siden endres ikke). Selektor: alle treff; tekst: de innerste elementene med nøyaktig den teksten (også celler og overskrifter, ikke bare knapper). Uten treff står «Nytt: <etikett> — ikke funnet på siden» rødt i punktet; på en annen side står «Nytt»-rammene vises når punktets side er åpen». Rammene og klikk-markeringen klippes til området over panelet (`OverPanel` i `Markering.tsx`: fast rute til `--testpanel-h`, `overflow: hidden`, rammene inni `position: absolute` — et `fixed`-barn klippes ikke; RETUR 1 og 2 2026-12-16): et element bak panelet får ingen ramme over panelet, men kommer fram når siden scrolles, og regnes ikke som «ikke funnet». Ikke i resymeet, ikke på 3101 (`Nytt.tsx`, test `testpanel-gjennomgang.test.tsx`).
  - **Kommentar og lagring:** i aktivt steg hører feltet «Merknad» til punktet som vises (kladd pr. punkt, som i dag). Godkjent/Avvik gjelder steget. **Neste punkt** flytter uten POST; på stegets siste punkt heter knappen **Lagre steg N og gå videre** og sender `svar` med `punkter` (`kenneth.punkter`) og samme linjer samlet i `merknad` («Punkt 2 (navn): …», `samletMerknad`), så avvik krever kommentar på minst ett punkt. Bare aktivt steg kan lagres; senere steg kan leses («Lagres etter steg N»), lagrede steg vises med svar og kommentarer.
  - **Steg uten punkter** (agenten skrev ingen `gjennomgang[]` for steget, f.eks. uten `kontrollpunkter`): resymé viser «Ingen punkter fra agenten» + **Åpne steg N**; ‹ › og Gå gjennom stopper på steget i vanlig stegvisning («steg N · uten punkter»), der det vurderes og lagres med **Neste** som i dag, og panelet går videre til neste steg (Kontrollør RETUR 1 V1 2026-12-13: ellers stoppet runden der). Lagret eller senere steg uten punkter vises kun til lesing.
- **For hver handling, også veien inn til testen:**
  1. Les fila. Står `pause` på, vent og les på nytt.
  2. Sett `agentNaa` (f.eks. «går til Timer → Mine timer») og `markering` til elementet du skal klikke. **Legg samme tekst til i `steg[aktivt].agentLogg`** (`{ tekst, tid }`, ISO-tid) — `agentNaa` overskrives, loggen står på steget så Kenneth kan bla tilbake (2026-12-02). Gjelder all `agentNaa`-skriving, også «Steg N besvart …».
  3. **Vent 2 s.**
  4. Klikk.
  5. Tøm `markering`.
  6. **Vent 2 s** før neste handling.
- **Vindusstørrelse:** før agenten emulerer eller endrer vindusstørrelsen, skriver den det i `agentNaa` (f.eks. «Gjør vinduet lavt (514 px) — dette er en del av testen»). Etter steget setter den størrelsen tilbake (ordre 2026-11-29 T3).
- **Arbeidsformen fra runde 58–59** (Kenneth 2026-12-11 etter runde 59: «kvaliteten på testen er nå meget bra»). Kilde for punktene under er testagentens ordrer i `relay/inbox-testagent.md` (§ «Merknad — runde 58», § «ORDRE — Testpanel runde 59», § «Tillegg — runde 59: lokaltest er oppdatert», § «Regel fra nå — «Endringer testen gjorde»») og agentens rapporter i `relay/inbox-orkestrator.md`.
  - **Ny tilstand = ny SJEKK** (Kenneth 2026-12-11, runde 58 steg 2: «testagenten viste meg ikke i steg mellom 1 og 2 hva som skulle sjekkes»). Kenneth ser aldri en ny tilstand uten en «SJEKK: …» som sier hva som er riktig. Hvert kontrollpunkt har sin egen pause og sin egen «SJEKK: …», også overgangen mellom to kontrollpunkter i samme steg.
  - **Agentens visning av filer.** Excel og PDF fra eksporten fanges opp i Testfanen og vises i en boks som agenten legger over siden. Ingen fil lagres på maskinen. Boksen ligger aldri over testpanelet eller «Fortsett», har knappen «Lukk visningen», er bare til å se på og forsvinner ved omlasting. Visningen viser alle kolonnene i fila, i samme rekkefølge, aldri et utvalg; er noe likevel utelatt, står det i visningen. Boksen er agentens eget verktøy, ikke SiteDoc-kode. Kenneth 2026-12-11, runde 59 steg 2: «vinduet med xls skjulte ferdig knappen i testpanelet. -> Agenten rettet dette underveis.» Om kolonnene, samme steg: «det gjaldt bare maskintimene, jeg var sikker på at de manglet fordi maskintimer kolonne manglet» (boksen viste et utvalg av kolonnene uten Maskintimer, og det så ut som appen manglet data).
  - **Testdata.** Mangler data for testen, lager agenten dem i testfirmaet i lokaltest. Dataene må vise forskjell begge veier, for eksempel både attesterte og uattesterte rader. Før agenten legger inn noe, skriver den i `agentNaa` hva som legges inn og at det er testdata (runde 59 steg 2: «Legger inn testmaskintimer (3,50 t attestert på Kari 05.12, 2,00 t uattestert på Ola 04.12) …»). Før agenten endrer eksisterende rader, tar den en kopi. Etter runden settes dataene tilbake, og resultatet sammenlignes med kopien.
  - **Lokaltest oppdateres midt i en runde.** Kommer en retting mellom to steg, oppdaterer orkestrator lokaltest først når steget som kjører, er ferdig. Testagenten viser rettingen som et ekstra første kontrollpunkt i neste steg, med pause og «SJEKK: …» (runde 59: «herav ikke attestert» før steg 2).
- **Klikk som bruker** (Kenneth 2026-12-16: «testagenten bør også benytte fysiske knapper i UI ved test, slik at agenten oppdager dersom en knapp mangler eller ikke fungerer. er det et sikkerhetshull at agenten navigerer basert på html koden i nettleseren, og noen ganger finner sider som ikke eksisterer i ui?»):
  - Agenten klikker og leser bare i appen, og navigerer med synlige knapper og menyer, som en bruker. Hvert klikk står i «Hva agenten gjorde» (`gjort`).
  - En knapp som mangler eller ikke virker, er et avvik og stopper punktet.
  - «Åpne siden»-lenken (`url`) er bare en snarvei for Kenneth. Agenten har først nådd samme visning med klikk.
  - En side agenten bare når via adresse eller HTML, føres på en egen funnliste i rapporten, med rolle og hva som ble vist. Viser den data rollen ikke skal se, går funnet rett til Kontrollør som sikkerhetsavvik. «Ingen tilgang» er riktig og føres som OK. Bakgrunn: å skjule en side i UI beskytter ingenting; tilgangen sjekkes på serveren for hver forespørsel.
- Rapporten går til orkestrator. Etter hver runde har rapporten avsnittet **«Endringer testen gjorde»** (Kenneth 2026-12-11: «Har vi også dokumentert endringer testen gjorde?»). Avsnittet tar med:
  - testdata som er lagt inn, med bekreftelse på at de er satt tilbake og hvilke tabeller som er sammenlignet med kopien;
  - vindusstørrelse, mottaker, mal og andre valg som er endret og satt tilbake, og det som står igjen;
  - endringer i agentens egne verktøy (for eksempel visningsboksen) og i runde-fila.

  Første gang ble avsnittet skrevet for runde 58 og 59, i `relay/inbox-orkestrator.md` § «Endringer testen gjorde — runde 58 og 59». Resten føres der det hører hjemme: Kenneths vurderinger står i runde-fila (`kenneth`), vedtak fra runden føres i vedtaksfila, og kodeendringer runden fører til, føres i [FUNKSJONSENDRINGER.md](FUNKSJONSENDRINGER.md) etter merge.
- Avvik + merknad blir retur.
- Forbedring blir backlog-kandidat, som måles mot koden før noe bestilles.

### 🔴 Fane-regelen — testen kjører i fanen Kenneth ser (Kenneth 2026-12-06)

Kenneth, ordrett: «det opprettes sider som jeg ikke ser, der testen kjører» og «lag tydelige regler som gjentas hver gang som fungerer slik at fanen som benyttes er en aktiv fane som er valgt».

**Teknisk grense (målt 2026-12-06):** Claude in Chrome kan bare styre faner i agentens egen fanegruppe, ikke Kenneths egne Chrome-faner. Derfor gjelder dette ved **rundestart, én gang**: agenten åpner én fane i sin gruppe med lokaltest og panelet, og skriver «Testfanen er åpnet i Chrome-gruppen «Claude» — bytt til den» i `agentNaa`. Kenneth går til den fanen. Det er Testfanen, og den brukes for hele runden. **Fanenøkkel:** agenten setter `fane` i runde-fila (f.eks. rundenavnet) og samme verdi i Testfanen med javascript: `sessionStorage.setItem("sitedoc-testpanel-fane", "<fane>")`. Da viser bare Testfanen panelet, og tittelen får «▶ TEST »; andre lokaltest-faner viser bare «Testen kjører i fanen merket ▶ TEST». Er den lukket, åpner agenten en ny på samme måte.

Agenten gjør dette **når den starter hvert steg**, ikke bare én gang pr. runde:
1. Agenten kjører `tabs_context` i nettleseren der Kenneth har testpanelet.
2. **Den aktive og valgte fanen** er den eneste fanen agenten bruker: den som står fremst og har lokaltest (`localhost:3100`) med testpanelet åpent.
3. Agenten skriver fanen i `agentNaa` før første handling, for eksempel «Kjører i aktiv fane <tabId> · <sti>».
4. Agenten sender denne `tabId` **eksplisitt** med på hvert kall. Den stoler aldri på at verktøyet velger fanen.
5. Før agenten setter `venter_kenneth`, kjører den `tabs_context` igjen. Er en annen fane blitt aktiv, eller er det åpnet en ny, er steget **ikke kjørt**. Steget går da tilbake til `klar`, og det skrives i `agentNaa`.

Forbud:
- Utover Testfanen åpner agenten aldri en ny fane, et nytt vindu, en ny fanegruppe eller en egen nettleser.
- Agenten navigerer aldri i en fane som ikke er aktiv.
- Agenten måler aldri et steg på forhånd. `agentSa` skrives først etter at steget er startet og kjørt i Testfanen.

**Finnes ingen aktiv fane med testpanelet,** stopper agenten. Den skriver «Finner ikke aktiv fane med testpanelet — velg fanen» i `agentNaa`, setter steget til `klar` og starter det på nytt når fanen er aktiv.

**Unntak, for eksempel å lese en PDF:** agenten melder det i `agentNaa` før den åpner noe. Den lukker fanen etterpå, og Kenneths fane er aktiv igjen før steget meldes ferdig.

**Vakt (Kenneth 2026-12-06, «hvorfor går ikke trykk i testpanel til testagenten?»):** Neste og «Fortsett» skriver bare i runde-fila, og en inaktiv agentsesjon ser det ikke. Hver gang agenten setter `venter_kenneth`, starter den derfor en vakt i bakgrunnen (Bash `run_in_background`, løkke på runde-fila) som avslutter seg selv og vekker agenten når steget står `ferdig` (Kenneth har trykket Neste) eller et steg står `venter_agent`. Det går alltid én vakt mens runden er aktiv, og `agentNaa` sier «Venter på vurderingen (vakt kjører)».

Regelen gjentas i hver ordre og nudge til testagenten (fast linje «Fane-regelen: lokal-dev.md § 7 — kun aktiv, valgt fane»).

## Historikk

Oppsettet var **udokumentert til 2026-07-15**. Frem til da ble `AccessDenied` lest som et OAuth-problem, og `deploy-detaljer.md`-linjene `postgresql://kemyr:kemyr@localhost:5432/...` (som gjelder den **utgåtte WSL-serveren**, ikke Mac-en) ble feillest som lokal dev. Kartlagt via `lsof -i :5432` → `ps -p <pid> -o comm=` → Homebrew pg16. Lærdom: miljø-påstander verifiseres mot maskinen (`lsof`/`ps`), ikke mot docs eller hukommelse — samme regel som gjelder kode.

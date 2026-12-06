import { eq, and } from "drizzle-orm";
import { hentDatabase } from "../db/database";
import { prosjektLocal } from "../db/schema";
import type { trpc } from "../lib/trpc";
import { lokaleGjesteprosjekter } from "../utils/gjesteprosjektListe";
import { medInterneProsjekter, timerFirmaIder, utenInterneProsjekter } from "../utils/interneProsjekter";

/* ============================================================================
 *  Prosjekt-katalog-cache (T7-3b1 2026-05-14)
 *
 *  Speiler brukerens prosjekter (medlemskap via ProjectMember, pluss firmaets interne
 *  prosjekter — samme regel som web, Kenneth 2026-12-06) lokalt for
 *  offline rad-velger på dagsseddel. Lat/lng brukes av T7-3c for geo-forslag.
 *
 *  Refresh ved login + nett-gjenkomst. Full overskriving — typisk < 100
 *  prosjekter per bruker, ingen delta-sync.
 *
 *  Standalone-prosjekter (primaryOrganizationId = null) hoppes over —
 *  Timer-modulen krever firma-kontekst.
 * ============================================================================ */

type TrpcKlient = ReturnType<typeof trpc.useUtils>["client"];

/**
 * Last ned brukerens aktive prosjekter fra server og overskriv lokal cache.
 * Idempotent — trygt å kjøre flere ganger.
 */
export async function refreshProsjektKatalog(klient: TrpcKlient): Promise<{
  prosjekter: number;
}> {
  const db = hentDatabase();
  if (!db) return { prosjekter: 0 };

  // Cache-bevaring (device-funn 2026-08-08, samme mønster som maskinKatalog):
  // pullen fanges IKKE. En feilet pull (utløpt token / nett-glitch) kaster FØR
  // den destruktive db.delete under → kalleren (triggerKatalogRefresh) fanger og
  // beholder eksisterende cache, i stedet for å tømme den. En vellykket, men tom
  // liste (bruker uten prosjekter) er et gyldig svar → slett + refyll tomt.
  // Tidligere `.catch(() => [])` tømte prosjekt-cachen ved enhver transient feil,
  // og en offline kaldstart ga rå UUID-er i dagsseddel-raden (finnProsjektLokalt
  // → null) fordi cachen var slettet.
  // Timer er utenfor prosjekt-frysen: en ansatt skal kunne føre glemte timer selv om
  // prosjektet ble arkivert. inkluderFrosne henter derfor også frosne prosjekter.
  const mine = await klient.prosjekt.hentMine.query({ inkluderFrosne: true });
  // Kenneth 2026-12-06 («Internt arbeid kan være så mye … arbeid med å rydde på et verksted»):
  // telefonen får samme regel som web og serveren (`arbeiderProsjektWhere`: medlem ELLER internt
  // prosjekt i firmaet). Interne prosjekter har ingen ProjectMember, så `hentMine` gir dem ikke.
  const firmaer = await klient.organisasjon.hentMineMedlemskap.query();
  // TS2589 (api.md § TS/tRPC-fallgruver): hentForTimer-typen er for dyp — cast via unknown til
  // feltene katalogen lagrer, samme som hentMine gir.
  type KatalogProsjekt = (typeof mine)[number] & { type: string };
  const hentForTimer = klient.prosjekt.hentForTimer.query as unknown as (input: {
    organizationId: string;
  }) => Promise<KatalogProsjekt[]>;
  const interne = (await Promise.all(timerFirmaIder(firmaer).map((organizationId) => hentForTimer({ organizationId })))).flat();
  const prosjekter = medInterneProsjekter(mine, interne);

  const naa = Date.now();

  db.delete(prosjektLocal).run();
  for (const p of prosjekter) {
    if (!p.primaryOrganizationId) continue; // standalone — Timer krever firma
    db.insert(prosjektLocal)
      .values({
        id: p.id,
        organizationId: p.primaryOrganizationId,
        name: p.name,
        projectNumber: p.projectNumber ?? null,
        lat: p.latitude ?? null,
        lng: p.longitude ?? null,
        aktiv: p.status === "active",
        sistOppdatert: naa,
        type: (p as { type?: string | null }).type ?? null,
      })
      .run();
  }

  return { prosjekter: prosjekter.length };
}

/**
 * Synkron lese-funksjon for UI: hent aktive prosjekter for firmaet fra lokal
 * cache. Returnerer tom array hvis cache ikke er populert.
 */
export function hentProsjekterLokalt(organizationId: string) {
  const db = hentDatabase();
  if (!db) return [];
  return db
    .select()
    .from(prosjektLocal)
    .where(
      and(
        eq(prosjektLocal.organizationId, organizationId),
        eq(prosjektLocal.aktiv, true),
      ),
    )
    .all();
}

/**
 * (15) Gjesteprosjekter fra lokal cache: aktive rader eid av et firma brukeren
 * ikke er ansatt i. `mineFirmaIder = null` (ukjent ansettelse) → tom liste.
 */
export function hentGjesteprosjekterLokalt(mineFirmaIder: readonly string[] | null) {
  if (!mineFirmaIder) return [];
  const db = hentDatabase();
  if (!db) return [];
  const rader = db
    .select()
    .from(prosjektLocal)
    .where(eq(prosjektLocal.aktiv, true))
    .all();
  return lokaleGjesteprosjekter(rader, mineFirmaIder);
}

/**
 * Hjelper: finn ett prosjekt fra lokal cache (for å vise navn på rad uten
 * å gå online).
 */
export function finnProsjektLokalt(id: string) {
  const db = hentDatabase();
  if (!db) return null;
  const rader = db
    .select()
    .from(prosjektLocal)
    .where(eq(prosjektLocal.id, id))
    .all();
  return rader[0] ?? null;
}

/**
 * Utled brukerens unike firma-IDer fra lokal prosjekt-cache. Brukes av
 * TimerSyncProvider til å vite hvilke org-IDer kalenderKatalog og
 * organizationSettingKatalog skal hente for. Returnerer tom array hvis
 * prosjekt-cachen er tom (typisk ved første kjøring offline).
 */
export function hentUnikeFirmaIderLokalt(): string[] {
  const db = hentDatabase();
  if (!db) return [];
  const rader = db
    .select({ organizationId: prosjektLocal.organizationId })
    .from(prosjektLocal)
    .all();
  return Array.from(new Set(rader.map((r) => r.organizationId)));
}

/**
 * Alle AKTIVE prosjekt-IDer fra lokal cache. Brukes av sjekkliste-katalog-feien
 * (Offline-sjekklister fase 1) til å vite hvilke prosjekter den skal pre-cache
 * sjekklister for ved login/nett-gjenkomst. Kun aktive — arkiverte prosjekter
 * trenger ikke offline sjekklister, og det holder antallet kall nede.
 * Standalone-prosjekter (organizationId=null) er ikke i cachen — de dekkes av
 * «Forbered offline» + list-skjermen (som scoper til valgt prosjekt).
 */
export function hentAktiveProsjektIderLokalt(): string[] {
  const db = hentDatabase();
  if (!db) return [];
  // «Internt arbeid» tas ut: feien speiler prosjektene brukeren er medlem av (Hjem), som før.
  return utenInterneProsjekter(
    db
      .select({ id: prosjektLocal.id, type: prosjektLocal.type })
      .from(prosjektLocal)
      .where(eq(prosjektLocal.aktiv, true))
      .all(),
  ).map((r) => r.id);
}

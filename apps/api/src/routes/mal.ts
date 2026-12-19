import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { Prisma } from "@sitedoc/db";
import type { PrismaClient } from "@sitedoc/db";
import { router, protectedProcedure } from "../trpc/trpc";
import { reportObjectTypeSchema, templateZoneSchema, createTemplateSchema, TRAFIKKLYS_VALG, normaliserOpsjon, formForSubdomain } from "@sitedoc/shared";
import { verifiserProsjektmedlem, verifiserAdmin, hentBrukersOpprettFlytMedlemskap } from "../trpc/tilgangskontroll";
import { IKKE_SLETTET, KUN_SLETTET } from "../utils/softDelete";
import { oversettMedMotor, hashTekst } from "../services/oversettelse-service";
import type { OversettelsesMotor } from "../services/oversettelse-service";
import { validerMalIFlyter } from "../services/godkjenningFlytVakt";

/**
 * Slett-vern-predikat (2026-08-28): et rapportobjekt teller som «i bruk» KUN når et
 * dokument har FAKTISK lagret innhold for det (eller en etterkommer) — ikke bare en
 * åpnet-men-tom nøkkel. Klienten auto-lagrer `{ verdi:null, kommentar:"", vedlegg:[] }`
 * for HVERT felt så snart dokumentet åpnes (useSjekklisteSkjema/useOppgaveSkjema), så
 * `data ?| keys` (nøkkel finnes) talte ethvert *åpnet* dokument som bruk — en falsk
 * positiv som blokkerte malredigering (Kenneth-funn). Kanonisk form er
 * `{ "<objektId>": { verdi, kommentar, vedlegg } }`; rå skalarverdier (eldre data)
 * håndteres av else-grenen. «Tomt» = `null` / `""` / `[]` / `{}`.
 *
 * Deles av `sjekkObjektBruk` (klient-sjekk) OG `slettObjekt` (server-guard) så de to
 * ALLTID er enige — uenighet ga stille optimistisk fjerning + gjenoppretting ved refetch.
 */
// Den indre «har verdien faktisk innhold»-CASE på `e.value` (fra jsonb_each(data) AS e(key,value)).
// Ekstrahert (ordre diffmerge-oppdater-kopi, 2026-09-17) så EXISTS-tellingen OG per-objekt-
// oppslaget (objektIderMedInnhold) deler NØYAKTIG samme regel — ett predikat, aldri to som drifter.
function verdiErUtfylt(): Prisma.Sql {
  return Prisma.sql`
    CASE
      WHEN jsonb_typeof(e.value) = 'object' THEN
        CASE
          WHEN (e.value ? 'verdi' OR e.value ? 'kommentar' OR e.value ? 'vedlegg') THEN (
               (e.value -> 'verdi' IS NOT NULL
                 AND e.value -> 'verdi' <> 'null'::jsonb
                 AND e.value -> 'verdi' <> '""'::jsonb
                 AND e.value -> 'verdi' <> '[]'::jsonb
                 AND e.value -> 'verdi' <> '{}'::jsonb)
            OR (e.value -> 'kommentar' IS NOT NULL
                 AND e.value -> 'kommentar' <> 'null'::jsonb
                 AND e.value -> 'kommentar' <> '""'::jsonb)
            OR (e.value -> 'vedlegg' IS NOT NULL
                 AND e.value -> 'vedlegg' <> 'null'::jsonb
                 AND e.value -> 'vedlegg' <> '[]'::jsonb)
          )
          -- ukjent objektform (ikke {verdi,...}): konservativt «i bruk» om ikke tomt
          ELSE e.value <> '{}'::jsonb
        END
      -- rå skalar/array direkte under nøkkelen (eldre data)
      ELSE (
        e.value <> 'null'::jsonb
        AND e.value <> '""'::jsonb
        AND e.value <> '[]'::jsonb
      )
    END
  `;
}

function harFaktiskInnholdForObjekt(sletteIder: string[]): Prisma.Sql {
  return Prisma.sql`
    EXISTS (
      SELECT 1 FROM jsonb_each(data) AS e(key, value)
      WHERE e.key = ANY(${sletteIder})
        AND ${verdiErUtfylt()}
    )
  `;
}

// Samle et objekt + alle etterkommere (parentId-tre). Delt av slett-vernet og
// endringsvernet (2026-09-07) — én traversering, ikke tre håndspeilede kopier.
export function samleEtterkommere(
  alleObjekter: { id: string; parentId: string | null }[],
  rotId: string,
): string[] {
  const ut = [rotId];
  const rek = (parentId: string) => {
    for (const o of alleObjekter) {
      if (o.parentId === parentId) {
        ut.push(o.id);
        rek(o.id);
      }
    }
  };
  rek(rotId);
  return ut;
}

// Teller AKTIVE dokumenter i DETTE prosjektet (via template_id — prosjekt-isolert fordi
// firmamaler KOPIERES, aldri deles: firmamal.ts:379 / bibliotek.ts:144 / modul.ts:314) med
// FAKTISK innhold for objektet eller en etterkommer. Gjenbruker `harFaktiskInnholdForObjekt` —
// ETT predikat, tre kallsteder (slett, oppdater, rekkefølge) som ikke kan drifte fra hverandre.
// Eksportert (ordre vern-oppdater-kopi, krav 1) så firmamal.oppdaterKopiFraHovedmal kan
// gjenbruke NØYAKTIG samme telling som slettObjekt — én kilde, aldri en andre kopi.
export async function tellDokumenterMedInnhold(
  prisma: PrismaClient,
  templateId: string,
  objektIder: string[],
): Promise<number> {
  const [sjekk, oppg] = await Promise.all([
    prisma.$queryRaw<{ n: bigint }[]>(Prisma.sql`SELECT count(*) AS n FROM checklists WHERE template_id = ${templateId} AND deleted_at IS NULL AND data IS NOT NULL AND ${harFaktiskInnholdForObjekt(objektIder)}`),
    prisma.$queryRaw<{ n: bigint }[]>(Prisma.sql`SELECT count(*) AS n FROM tasks WHERE template_id = ${templateId} AND deleted_at IS NULL AND data IS NOT NULL AND ${harFaktiskInnholdForObjekt(objektIder)}`),
  ]);
  return Number(sjekk[0]?.n ?? 0) + Number(oppg[0]?.n ?? 0);
}

/**
 * Hvilke av `objektIder` har FAKTISK innhold i minst ett aktivt dokument for denne malen.
 * Samme predikat (`verdiErUtfylt`) som tellingen, men returnerer NØKLENE — brukt av
 * `firmamal.oppdaterKopiFraHovedmal` (ordre diffmerge, krav 3) til å NAVNGI feltene som ville
 * mistet data om de ikke matcher. Ett predikat, ingen drift mot slett-vernet.
 */
export async function objektIderMedInnhold(
  prisma: PrismaClient,
  templateId: string,
  objektIder: string[],
): Promise<Set<string>> {
  if (objektIder.length === 0) return new Set();
  const rader = await prisma.$queryRaw<{ key: string }[]>(Prisma.sql`
    SELECT DISTINCT e.key FROM checklists, jsonb_each(data) AS e(key, value)
      WHERE template_id = ${templateId} AND deleted_at IS NULL AND data IS NOT NULL
        AND e.key = ANY(${objektIder}) AND ${verdiErUtfylt()}
    UNION
    SELECT DISTINCT e.key FROM tasks, jsonb_each(data) AS e(key, value)
      WHERE template_id = ${templateId} AND deleted_at IS NULL AND data IS NOT NULL
        AND e.key = ANY(${objektIder}) AND ${verdiErUtfylt()}
  `);
  return new Set(rader.map((r) => r.key));
}

// Config-nøkler som IKKE endrer HVA eller HVORDAN som ble kontrollert (cowork-gate 2026-09-06).
// PRØVESTEIN for nye tvilstilfeller: kan endringen gjøre at et allerede SIGNERT dokument sier
// noe ANNET om hva som ble kontrollert mot? `multiline`/`placeholder`/`role`/`helpText` → nei
// (endrer bare hvordan feltet ser ut / hjelper utfylleren). `min`/`maks`/`enhet`/`options`/
// `kravType`/`grenseVarianter`/`styrendeFeltId`/`conditionType`/`zone` → JA. I tvil → hold utenfor.
// `zone` er BEVISST utenfor: topptekst er dokumentets identitet, datafelter er kontrollene.
const KOSMETISKE_CONFIG_NOKLER = new Set(["helpText", "placeholder", "multiline", "role"]);

// Er config-endringen KUN kosmetisk (berører bare hvite-listede nøkler)? Da slipper den forbi
// endringsvernet selv på et felt i bruk. `label`/`required` er topp-nivå-felt, håndteres separat.
export function erKunKosmetiskConfigEndring(
  gammel: Record<string, unknown>,
  ny: Record<string, unknown>,
): boolean {
  const nøkler = new Set([...Object.keys(gammel), ...Object.keys(ny)]);
  for (const k of nøkler) {
    if (KOSMETISKE_CONFIG_NOKLER.has(k)) continue;
    if (JSON.stringify(gammel[k]) !== JSON.stringify(ny[k])) return false;
  }
  return true;
}

// Mikrotekst (cowork-gate 2026-09-06): sier HVA som blokkerer + veien videre, og ANKLAGER ikke —
// brukeren retter en mal, han forfalsker ingenting. `handling` skiller endring fra flytting.
function endringsvernMelding(antall: number, handling: "endres" | "flyttes"): string {
  const dok = `${antall} dokument${antall === 1 ? "" : "er"}`;
  return `Feltet er i bruk i ${dok} i dette prosjektet. ${handling === "endres" ? "Kravet kan ikke endres" : "Feltet kan ikke flyttes"}, fordi dokumentene skal vise hva som faktisk ble kontrollert mot. Kopier malen, eller legg til et nytt felt.`;
}

// Config-schema: aksepterer vilkårlig JSON for rapportobjekt-konfigurasjon
const configSchema = z.preprocess(
  (val) => val,
  z.record(z.string(), z.unknown()),
) as z.ZodType<Record<string, unknown>>;

// De fire kanoniske trafikklys-verdiene — ÉN kilde (TRAFIKKLYS_VALG i @sitedoc/shared). Fargene er
// nøklet på disse i renderne; en verdi utenfor settet ville blitt et usynlig, fargeløst lys.
const KANONISKE_TRAFIKKLYS_VERDIER = new Set<string>(TRAFIKKLYS_VALG.map((v) => v.value));

/**
 * Validerer et trafikklys-felts `config.options` (lyssett). Ett type-felt, valgbar delmengde:
 * `options` bærer HVILKE av de kanoniske nøklene feltet tilbyr, i hvilken rekkefølge, med valgfri
 * egen etikett. Antallet er BEVISST ikke låst til 3/4 (en hardkodet grense ville gjentatt feilen i
 * `retningslinjer/bruk-er-ikke-behov.md`) — men et sett trenger minst to lys for å være et valg.
 *
 * Mangler `options` er gyldig: feltet faller til det kanoniske firelys-settet (uendret atferd).
 */
export function valideerTrafikklysConfig(config: Record<string, unknown> | undefined): void {
  const options = config?.options;
  if (options === undefined || options === null) return; // → kanonisk fallback
  if (!Array.isArray(options)) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Trafikklys-options må være en liste." });
  }
  if (options.length < 2) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Et trafikklys må ha minst to lys." });
  }
  const sett = new Set<string>();
  for (const o of options) {
    const { value } = normaliserOpsjon(o);
    if (!KANONISKE_TRAFIKKLYS_VERDIER.has(value)) {
      throw new TRPCError({ code: "BAD_REQUEST", message: `Ugyldig trafikklys-verdi «${value}».` });
    }
    if (sett.has(value)) {
      throw new TRPCError({ code: "BAD_REQUEST", message: `Trafikklys-verdien «${value}» er oppgitt flere ganger.` });
    }
    sett.add(value);
  }
}

// 🔴 ÉN EIER for lovlige (domain, subdomain)-par (svar-kontraktssak-domain-vs-subdomain
// § 3). Valideringen leser DENNE, ikke en schema-kommentar som kan drifte. Neste leser
// møter regelen der den håndheves. `subdomain` = undertype INNENFOR domenet:
//   hms → avvik/sja/ruh (HMS-undertype) · bygg/kvalitet/godkjenning → (ingen)
// Kontraktssak («kontrakt» under bygg) er samlet under dokumenttypen Godkjenning
// (godkjenning-modul-utredning.md § 6.3, Kenneth S1 ja 2026-12-19); migreringen
// `20261219120000_godkjenning_steg1` gjorde de eksisterende malene om. Typen under saken
// ligger i sakstabellen (`Godkjenning.sakType`), ikke i subdomain.
const LOVLIG_SUBDOMAIN: Record<string, readonly string[]> = {
  hms: ["avvik", "sja", "ruh"],
  bygg: [],
  kvalitet: [],
  godkjenning: [],
};

// subdomain → påkrevd category (dokument-form/datatabell): `SUBDOMAIN_FORM` i
// @sitedoc/shared (én kilde med malbyggeren, HM2). avvik+ruh+kontrakt bruker task-shape
// (oppgave); sja bruker checklist-shape. HMS-fanene i hms.ts er hardkodet til disse
// datakildene — feil kombinasjon gjør at dokumenter opprettes i feil tabell og
// forsvinner stille fra alle visninger.

/**
 * Validerer at (domain, subdomain, category) er en lovlig kombinasjon.
 * 1) (domain, subdomain) må stå i LOVLIG_SUBDOMAIN. 🔴 Kontraktssak er ALDRI HMS
 *    (uansett akse den kommer inn på) — egen klartekst.
 * 2) subdomain må matche dokument-formen (SUBDOMAIN_FORM). HMS hopper over form-sjekken:
 *    der bestemmer subdomain datatabellen, ikke category.
 */
export function valideerSubdomainKombinasjon(
  domain: string | undefined,
  subdomain: string | null | undefined,
  category: "oppgave" | "sjekkliste" | "hms" | "godkjenning" | undefined,
): void {
  // Godkjenning (§ 2.1): kategori og domene «godkjenning» følges alltid ad — domenet er
  // nøkkelen tilgangssperren leser (§ 3.3), kategorien gir malbyggerens fane.
  if (category !== undefined && domain !== undefined &&
      (category === "godkjenning") !== (domain === "godkjenning")) {
    throw new Error("En godkjenningsmal har både typen og fagområdet «godkjenning».");
  }
  if (!subdomain) return;
  // Kontraktssak kan ikke være HMS — verken via domain=hms eller category=hms.
  if (subdomain === "kontrakt" && (domain === "hms" || category === "hms")) {
    throw new Error("Kontraktssak kan ikke være HMS.");
  }
  const effektivDomain = domain ?? "bygg";
  const lovlige = LOVLIG_SUBDOMAIN[effektivDomain] ?? [];
  if (!lovlige.includes(subdomain)) {
    throw new Error(
      `Undertypen «${subdomain}» er ikke lovlig for domenet «${effektivDomain}».`,
    );
  }
  // HMS: subdomain bestemmer datatabellen (task vs checklist), ikke category.
  if (!category || category === "hms") return;
  const forventet = formForSubdomain(subdomain);
  if (forventet && category !== forventet) {
    throw new Error(
      "SJA bruker sjekkliste-format. Avvik, RUH og Kontraktssak bruker oppgave-format.",
    );
  }
}

// P4b pkt 0: eksplisitt (grunn) returtype for mal-lista så tRPC ikke dyp-
// infererer AppRouter-typen (unngår TS2589 i andre prosedyrer, f.eks.
// oppgave.opprett). opprettbar/opprettbareFlytIder er den delte opprett-regelen.
type MalListeElement = Prisma.ReportTemplateGetPayload<{
  include: {
    _count: { select: { objects: true; checklists: true; tasks: true } };
    dokumentflytMaler: { select: { dokumentflytId: true } };
    // Firmamal-avstamning: firmamalens GJELDENDE versjon, for «X versjoner bak»-badge
    // + ↻ i mallista (ordre synliggjor-malforvaltning, krav 1). Speiler `hentMedId`.
    copiedFromOrgTemplate: { select: { id: true; name: true; version: true } };
  };
}> & { opprettbar: boolean; opprettbareFlytIder: string[]; utilgjengeligÅrsak: UtilgjengeligÅrsak | null };

// Slett-vern (2026-08-10): tell mal-dokumenter — aktive og i papirkurv separat.
// Papirkurv (KUN_SLETTET) teller med: 90-dagers gjenoppretting ville ellers gjort
// en gjenopprettet oppgave/sjekkliste foreldreløs hvis malen var slettet.
async function tellMalDokumenter(
  prisma: typeof import("@sitedoc/db").prisma,
  templateId: string,
): Promise<{ aktive: number; iKurv: number; iKontrollplan: number }> {
  // iKontrollplan: KontrollplanPunkt.sjekklisteMalId er påkrevd uten onDelete → Prisma
  // Restrict. Uten denne tellingen lover knappen sletting, men DB-en kaster
  // kontrollplan_punkter_sjekkliste_mal_id_fkey rett i UI (Kenneth 2026-09-11).
  const [aktivOppg, aktivSjekk, kurvOppg, kurvSjekk, iKontrollplan] = await Promise.all([
    prisma.task.count({ where: { templateId, ...IKKE_SLETTET } }),
    prisma.checklist.count({ where: { templateId, ...IKKE_SLETTET } }),
    prisma.task.count({ where: { templateId, ...KUN_SLETTET } }),
    prisma.checklist.count({ where: { templateId, ...KUN_SLETTET } }),
    prisma.kontrollplanPunkt.count({ where: { sjekklisteMalId: templateId } }),
  ]);
  return { aktive: aktivOppg + aktivSjekk, iKurv: kurvOppg + kurvSjekk, iKontrollplan };
}

// Mal-unikhet (2026-08-10): speiler de funksjonelle unik-indeksene (migrering
// 20260810120000). Normalisering lower(trim(...)) — SAMME som indeksens
// lower(btrim(...)) — så app-feilen stemmer med DB-sperren. Navn: på tvers av
// kategorier. Prefiks: kun der prefiks finnes og category<>'psi' (PSI bruker
// prefix som fast type-etikett, ikke doc-nr — eksempt fra sperren).
const normMal = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();

async function sjekkMalUnikhet(
  prisma: typeof import("@sitedoc/db").prisma,
  args: { projectId: string; name: string; prefix?: string | null; category: string; ignorerId?: string },
): Promise<void> {
  const nyttNavn = normMal(args.name);
  const nyttPrefiks = normMal(args.prefix);
  const eksisterende = await prisma.reportTemplate.findMany({
    where: { projectId: args.projectId, ...(args.ignorerId ? { id: { not: args.ignorerId } } : {}) },
    select: { id: true, name: true, prefix: true, category: true },
  });
  const navnKonflikt = eksisterende.find((m) => normMal(m.name) === nyttNavn);
  if (navnKonflikt) {
    throw new TRPCError({
      code: "CONFLICT",
      message: `Malnavnet «${args.name.trim()}» er allerede i bruk i dette prosjektet.`,
    });
  }
  if (nyttPrefiks && args.category !== "psi") {
    const prefiksKonflikt = eksisterende.find(
      (m) => m.category !== "psi" && normMal(m.prefix) === nyttPrefiks,
    );
    if (prefiksKonflikt) {
      throw new TRPCError({
        code: "CONFLICT",
        message: `Prefikset «${args.prefix?.trim()}» er allerede i bruk av malen «${prefiksKonflikt.name}» i dette prosjektet.`,
      });
    }
  }
}

// Auto-generér ledig navn + prefiks (kopier/import — minst friksjon, sperren er
// backstop). Suffikser numerisk til ledig: «X (kopi)»→«X (kopi) 2», «BEF»→«BEF2».
export async function finnLedigeMalVerdier(
  prisma: typeof import("@sitedoc/db").prisma,
  projectId: string,
  category: string,
  ønsketNavn: string,
  ønsketPrefiks: string | null,
): Promise<{ name: string; prefix: string | null }> {
  const eksisterende = await prisma.reportTemplate.findMany({
    where: { projectId },
    select: { name: true, prefix: true, category: true },
  });
  const navnBrukt = new Set(eksisterende.map((m) => normMal(m.name)));
  const prefiksBrukt = new Set(
    eksisterende.filter((m) => m.category !== "psi").map((m) => normMal(m.prefix)).filter(Boolean),
  );

  const basisNavn = ønsketNavn.trim();
  let navn = basisNavn;
  for (let i = 2; navnBrukt.has(normMal(navn)); i++) navn = `${basisNavn} ${i}`;

  let prefiks = ønsketPrefiks?.trim() || null;
  if (prefiks && category !== "psi") {
    const basisPrefiks = prefiks;
    // Skilletegn «-» ved kollisjon: uten det ble «UM1.1» → «UM1.12», som SELV er en ekte
    // NS 3420-normkode (Del U). «UM1.1-2» kan ikke forveksles med en normkode. normMal
    // (trim+lowercase) stripper IKKE bindestreken, så disambigueringen overlever
    // unikhets-sjekken — målt: normMal er ren trim+lowercase.
    for (let i = 2; prefiksBrukt.has(normMal(prefiks)); i++) prefiks = `${basisPrefiks}-${i}`;
  }
  return { name: navn, prefix: prefiks };
}

// Utilgjengelig-årsak (2026-09-22, «utilgjengelige maler forklarer seg»-runden): når en mal
// IKKE er opprettbar, sier serveren HVORFOR — fra SAMME beregning som `opprettbar`, aldri en ny
// klient-vurdering (to kilder kan divergere; den fella lukket synlighetssporet over tre runder).
// «ikkeRegistrator» = malen ligger i ≥1 flyt med eier-faggruppe der brukeren ikke er registrator
// (med faggruppens navn). «ingenFlyt» = ingen flyt med eier-faggruppe bruker malen.
export type UtilgjengeligÅrsak =
  | { grunn: "ikkeRegistrator"; faggruppe: string }
  | { grunn: "ingenFlyt" };

// Opprettbarhet + årsak for ÉN mal — ren funksjon (delt kilde, enhetstestbar). Speiler
// P4b-regelen: HMS er alltid opprettbar (flyt-løs, auto-rutes til HMS-gruppen); ellers opprettbar
// hvis malen ligger i ≥1 av brukerens gyldige flyter (registrator-medlem MED eier-faggruppe). Er
// den ikke det, forklarer `utilgjengeligÅrsak` hvorfor — SAMME data avgjør begge (én kilde).
export function beregnMalOpprettbarhet(
  mal: { domain: string | null; dokumentflytMaler: { dokumentflytId: string }[] },
  gyldigeFlytIder: Set<string>,
  flytFaggruppeNavn: Map<string, string | null>,
): { opprettbar: boolean; opprettbareFlytIder: string[]; utilgjengeligÅrsak: UtilgjengeligÅrsak | null } {
  const erHms = mal.domain === "hms";
  const malFlytIder = mal.dokumentflytMaler.map((dm) => dm.dokumentflytId);
  const opprettbareFlytIder = erHms ? [] : malFlytIder.filter((id) => gyldigeFlytIder.has(id));
  const opprettbar = erHms || opprettbareFlytIder.length > 0;
  if (opprettbar) return { opprettbar, opprettbareFlytIder, utilgjengeligÅrsak: null };
  // Utilgjengelig: skille «ligger i flyt med eier-faggruppe (men ikke registrator der)» fra
  // «ingen flyt med eier-faggruppe bruker malen». Navnene hentes fra flytene malen faktisk ligger i.
  const faggruppeNavn = [
    ...new Set(malFlytIder.map((id) => flytFaggruppeNavn.get(id)).filter((n): n is string => !!n)),
  ];
  const utilgjengeligÅrsak: UtilgjengeligÅrsak =
    faggruppeNavn.length > 0
      ? { grunn: "ikkeRegistrator", faggruppe: faggruppeNavn.join(", ") }
      : { grunn: "ingenFlyt" };
  return { opprettbar, opprettbareFlytIder, utilgjengeligÅrsak };
}

export const malRouter = router({
  // Hent alle maler for et prosjekt
  hentForProsjekt: protectedProcedure
    .input(z.object({ projectId: z.string().uuid() }))
    .query(async ({ ctx, input }): Promise<MalListeElement[]> => {
      await verifiserProsjektmedlem(ctx.userId, input.projectId);
      const maler = await ctx.prisma.reportTemplate.findMany({
        where: { projectId: input.projectId },
        include: {
          _count: { select: { objects: true, checklists: { where: IKKE_SLETTET }, tasks: { where: IKKE_SLETTET } } },
          dokumentflytMaler: { select: { dokumentflytId: true } },
          // «X versjoner bak» = copiedFromOrgTemplate.version − versjonAvHovedmal (krav 1).
          copiedFromOrgTemplate: { select: { id: true, name: true, version: true } },
        },
        orderBy: { updatedAt: "desc" },
      });

      // P4b pkt 0: opprettbarhet som ADDITIV metadata (ikke hard-filter — mal-admin trenger
      // alle). DELT kilde med opprett-valideringen: en mal er opprettbar hvis den ligger i ≥1
      // dokumentflyt der brukeren er registrator-medlem (hentBrukersOpprettFlytMedlemskap — samme
      // fn opprett-valideringen avviser på) OG flyten har eier-faggruppe (bestiller kan utledes).
      // HMS-maler er alltid opprettbare (auto-rutes til HMS-gruppen, flyt-løse). Er en mal IKKE
      // opprettbar, bærer `utilgjengeligÅrsak` HVORFOR — velgerne viser den dempet, i stedet for å
      // skjule malen (2026-09-22-runden). Årsaken kommer fra SAMME data som `opprettbar`.
      const opprettFlytIder = new Set(
        await hentBrukersOpprettFlytMedlemskap(ctx.userId, input.projectId),
      );
      // Faggruppe-navn for ALLE flytene malene ligger i (ett kall) — mater både gyldige flyter og
      // årsaks-teksten. Én kilde: `opprettbar` og årsak utledes av samme `flytFaggruppeNavn`.
      const alleMalFlytIder = [
        ...new Set(maler.flatMap((m) => m.dokumentflytMaler.map((dm) => dm.dokumentflytId))),
      ];
      const flytInfo =
        alleMalFlytIder.length > 0
          ? await ctx.prisma.dokumentflyt.findMany({
              where: { id: { in: alleMalFlytIder } },
              select: { id: true, faggruppe: { select: { name: true } } },
            })
          : [];
      const flytFaggruppeNavn = new Map<string, string | null>(
        flytInfo.map((f) => [f.id, f.faggruppe?.name ?? null]),
      );
      // Gyldig opprett-flyt = brukerens registrator-flyt SOM har eier-faggruppe. Utledet fra samme
      // `flytFaggruppeNavn` (flyter uten mal er irrelevante — de treffer aldri en mals flyt-liste).
      const gyldigeFlytIder = new Set(
        [...opprettFlytIder].filter((id) => flytFaggruppeNavn.get(id) != null),
      );

      return maler.map((mal) => ({
        ...mal,
        ...beregnMalOpprettbarhet(mal, gyldigeFlytIder, flytFaggruppeNavn),
      }));
    }),

  // Hent én mal med alle objekter
  hentMedId: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      const mal = await ctx.prisma.reportTemplate.findUniqueOrThrow({
        where: { id: input.id },
        include: {
          objects: { orderBy: { sortOrder: "asc" } },
          project: true,
          dokumentflytMaler: { select: { dokumentflytId: true } },
          // Malarkiv (AM4 steg 3): firmamalens gjeldende navn+versjon for badgen
          // «Basert på firmamal … (X versjoner bak)» = version − versjonAvHovedmal (L6).
          copiedFromOrgTemplate: { select: { id: true, name: true, version: true } },
        },
      });
      await verifiserProsjektmedlem(ctx.userId, mal.projectId);
      return mal;
    }),

  // Klient-signal: kan innlogget bruker REDIGERE prosjektets maler? Speiler
  // mutasjonenes verifiserAdmin-gate (sitedoc_admin | prosjektadmin | firma-admin)
  // uten å kaste, så malbygger-/mal-liste-UI kan skjule opprett/rediger/slett for
  // vanlige medlemmer. Samme funksjon som gaten → UI og server kan ikke divergere
  // (manage_field og ProjectMember-only-sjekk gjør begge det). Query, ikke gatet
  // som admin: alle medlemmer må kunne spørre «har jeg lov?».
  kanRedigere: protectedProcedure
    .input(z.object({ projectId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      try {
        await verifiserAdmin(ctx.userId, input.projectId);
        return true;
      } catch {
        return false;
      }
    }),

  // Opprett ny mal
  opprett: protectedProcedure
    .input(createTemplateSchema)
    .mutation(async ({ ctx, input }) => {
      await verifiserAdmin(ctx.userId, input.projectId);
      // Godkjenningsmal: domenet utledes av typen (§ 2.1) — klienten trenger ikke sende det.
      if (input.category === "godkjenning") input = { ...input, domain: "godkjenning" };
      valideerSubdomainKombinasjon(input.domain, input.subdomain, input.category);
      // Unikhet per prosjekt (navn på tvers, prefiks eks-PSI) — lesbar feil før DB-sperren.
      await sjekkMalUnikhet(ctx.prisma, {
        projectId: input.projectId,
        name: input.name,
        prefix: input.prefix,
        category: input.category,
      });
      const { workflowIds, ...malData } = input;

      return ctx.prisma.$transaction(async (tx) => {
        const mal = await tx.reportTemplate.create({ data: malData });
        // TILLEGG 2 (godkjenning): en godkjenningsmal står alene i sin flyt.
        await validerMalIFlyter(tx, mal.id, workflowIds);
        if (workflowIds.length > 0) {
          await tx.dokumentflytMal.createMany({
            data: workflowIds.map((dokumentflytId) => ({
              dokumentflytId,
              templateId: mal.id,
            })),
            skipDuplicates: true,
          });
        }
        return mal;
      });
    }),

  // Oppdater mal (navn, beskrivelse, prefiks, type, fagområde, dokumentflyt-koblinger)
  oppdaterMal: protectedProcedure
    .input(
      z.object({
        id: z.string().uuid(),
        name: z.string().min(1).max(255).optional(),
        description: z.string().optional(),
        // .min(1)+.regex(/\S/): prefiks kan ikke blankes til "" (ordre mal-prefiks-integritet).
        // .optional() beholdt (partiell update: utelatt = uendret). Ikke ZodEffects/.nullable(),
        // så TS-typen forblir string|undefined — ingen web-break/TS2589.
        prefix: z.string().min(1).max(20).regex(/\S/, "Prefiks kan ikke være tom").optional(),
        category: z.enum(["oppgave", "sjekkliste", "hms", "godkjenning"]).optional(),
        domain: z.enum(["bygg", "hms", "kvalitet", "godkjenning"]).optional(),
        subdomain: z.enum(["avvik", "sja", "ruh", "kontrakt"]).nullable().optional(),
        hmsSynlighet: z.enum(["privat", "apen"]).nullable().optional(),
        subjects: z.array(z.string().max(255)).optional(),
        showSubject: z.boolean().optional(),
        // showFaggruppe fjernet (FASTE FELT Del C): faggruppe er avledet av dokumentflyten,
        // en synlighetsbryter ville motsagt modellen. DB-kolonnen står (drop = egen migrering).
        showLocation: z.boolean().optional(),
        showPriority: z.boolean().optional(),
        enableChangeLog: z.boolean().optional(),
        workflowIds: z.array(z.string().uuid()).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { id, workflowIds, ...data } = input;
      const mal = await ctx.prisma.reportTemplate.findUniqueOrThrow({
        where: { id },
        select: { projectId: true, category: true, domain: true, subdomain: true, name: true, prefix: true },
      });
      await verifiserAdmin(ctx.userId, mal.projectId);

      // Subdomain ↔ category-validering: bruk effektiv tilstand etter
      // oppdatering (input-verdi hvis satt, ellers eksisterende verdi).
      const effektivSubdomain =
        input.subdomain !== undefined
          ? input.subdomain
          : (mal.subdomain as "avvik" | "sja" | "ruh" | "kontrakt" | null);
      const effektivCategory =
        input.category !== undefined
          ? input.category
          : (mal.category as "oppgave" | "sjekkliste" | "hms" | "godkjenning");
      const effektivDomain =
        input.domain !== undefined ? input.domain : (mal.domain as string);
      valideerSubdomainKombinasjon(effektivDomain, effektivSubdomain, effektivCategory);

      // Konverterings-validering: type (category) eller domain kan ikke
      // endres hvis dokumenter eksisterer. Domain-skift uten dokument-sjekk
      // ville etterlatt eksisterende task/checklist med en domain-kopi som
      // ikke lenger matcher malen — stille forsvinning fra HMS-dashbord.
      const skifterCategory =
        input.category !== undefined && input.category !== mal.category;
      const skifterDomain =
        input.domain !== undefined && input.domain !== mal.domain;
      if (skifterCategory || skifterDomain) {
        const [taskAntall, checklistAntall] = await Promise.all([
          ctx.prisma.task.count({ where: { ...IKKE_SLETTET, templateId: id } }),
          ctx.prisma.checklist.count({ where: { ...IKKE_SLETTET, templateId: id } }),
        ]);
        const totalt = taskAntall + checklistAntall;
        if (totalt > 0) {
          throw new Error(
            `Kan ikke endre mal-type — det finnes ${totalt} eksisterende dokumenter knyttet til denne malen`,
          );
        }
      }

      // Unikhet (2026-08-10): sjekk ved endring av navn/prefiks. Effektive verdier,
      // ignorér malen selv. Speiler DB-sperren (navn på tvers, prefiks eks-PSI).
      if (input.name !== undefined || input.prefix !== undefined) {
        await sjekkMalUnikhet(ctx.prisma, {
          projectId: mal.projectId,
          name: input.name !== undefined ? input.name : mal.name,
          prefix: input.prefix !== undefined ? input.prefix : mal.prefix,
          category: effektivCategory,
          ignorerId: id,
        });
      }

      return ctx.prisma.$transaction(async (tx) => {
        const oppdatert = await tx.reportTemplate.update({ where: { id }, data });
        // TILLEGG 2 (godkjenning): flytene malen står i etter lagring — nye koblinger, eller de
        // gamle når bare malen (f.eks. kategorien) endres.
        const flytIder =
          workflowIds ??
          (await tx.dokumentflytMal.findMany({ where: { templateId: id }, select: { dokumentflytId: true } })).map(
            (k) => k.dokumentflytId,
          );
        await validerMalIFlyter(tx, id, flytIder);
        if (workflowIds !== undefined) {
          await tx.dokumentflytMal.deleteMany({ where: { templateId: id } });
          if (workflowIds.length > 0) {
            await tx.dokumentflytMal.createMany({
              data: workflowIds.map((dokumentflytId) => ({
                dokumentflytId,
                templateId: id,
              })),
              skipDuplicates: true,
            });
          }
        }
        return oppdatert;
      });
    }),

  // Slett-vern precheck (klient bygger bilingual melding + skjuler slett-knapp).
  // Mutasjonen håndhever uansett — dette er kun for UX.
  slettbarhet: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      const mal = await ctx.prisma.reportTemplate.findUniqueOrThrow({ where: { id: input.id }, select: { projectId: true } });
      await verifiserProsjektmedlem(ctx.userId, mal.projectId);
      const { aktive, iKurv, iKontrollplan } = await tellMalDokumenter(ctx.prisma, input.id);
      return {
        aktive,
        iKurv,
        iKontrollplan,
        kanSlettes: aktive === 0 && iKurv === 0 && iKontrollplan === 0,
      };
    }),

  // Slett mal — SLETT-VERN (2026-08-10): nekt hvis dokumenter finnes (aktive eller
  // i papirkurv). Lesbar, differensiert melding — for Task ville DB-en ellers ikke
  // engang kastet (SetNull→foreldreløs, nå Restrict-backstop via migrering).
  slettMal: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      const mal = await ctx.prisma.reportTemplate.findUniqueOrThrow({ where: { id: input.id }, select: { projectId: true } });
      await verifiserAdmin(ctx.userId, mal.projectId);

      const { aktive, iKurv, iKontrollplan } = await tellMalDokumenter(ctx.prisma, input.id);
      if (aktive > 0 || iKurv > 0 || iKontrollplan > 0) {
        // Komposisjon (ikke ternær-eksplosjon): navngi hver bruk + neste steg. Klienten
        // viser sin egen tospråklige melding fra slettbarhet; dette er server-backstopen.
        const grunner: string[] = [];
        const steg: string[] = [];
        if (aktive > 0) {
          grunner.push(`${aktive} aktivt dokument${aktive === 1 ? "" : "er"}`);
          steg.push("fjern dokumentene");
        }
        if (iKurv > 0) {
          grunner.push(`${iKurv} dokument${iKurv === 1 ? "" : "er"} i papirkurven`);
          steg.push("tøm papirkurven");
        }
        if (iKontrollplan > 0) {
          grunner.push(`${iKontrollplan} kontrollpunkt${iKontrollplan === 1 ? "" : "er"} i en kontrollplan`);
          steg.push("fjern punktet fra kontrollplanen");
        }
        const stegTekst = steg.join(", ");
        const melding = `Malen er i bruk (${grunner.join(", ")}) og kan ikke slettes. ${
          stegTekst.charAt(0).toUpperCase() + stegTekst.slice(1)
        } først.`;
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: melding });
      }
      return ctx.prisma.reportTemplate.delete({ where: { id: input.id } });
    }),

  // Kopier mal (dyp kopi av mal + alle rapportobjekter) innen samme prosjekt.
  // Bevarer objekt-treet (parentId) via to-pass id-mapping: pass 1 oppretter
  // alle objekter uten parentId, pass 2 setter parentId fra mappingen. To-pass
  // (ikke ett-pass som psi.ts) unngår at et barn med lavere sortOrder enn sin
  // forelder stille mister koblingen. Firma-lenker (organizationTemplateId,
  // promotedToFirma) kopieres IKKE — kopien er en fersk lokal mal.
  kopier: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      const kilde = await ctx.prisma.reportTemplate.findUniqueOrThrow({
        where: { id: input.id },
        include: {
          objects: { orderBy: { sortOrder: "asc" } },
          dokumentflytMaler: { select: { dokumentflytId: true } },
        },
      });
      await verifiserAdmin(ctx.userId, kilde.projectId);

      // Unikhet (2026-08-10): auto-generér ledig navn + prefiks. Kopier kopierte
      // før prefiks 1:1 → ville brutt (projectId, prefix)-sperren. Redigerbart etterpå.
      const ledig = await finnLedigeMalVerdier(
        ctx.prisma,
        kilde.projectId,
        kilde.category,
        `${kilde.name} (kopi)`,
        kilde.prefix,
      );

      // Lean returtype (select: { id }) + eksplisitt { id }-retur holder
      // tRPC-inferensen grunn — full reportTemplate-retur her tipper AppRouter
      // over TS2589-dybdegrensen (kjent fallgruve, se CLAUDE.md § Kodestil).
      const nyMalId = await ctx.prisma.$transaction(async (tx) => {
        const nyMal = await tx.reportTemplate.create({
          data: {
            projectId: kilde.projectId,
            name: ledig.name,
            description: kilde.description,
            prefix: ledig.prefix,
            category: kilde.category,
            domain: kilde.domain,
            subdomain: kilde.subdomain,
            hmsSynlighet: kilde.hmsSynlighet,
            subjects: (kilde.subjects ?? []) as Prisma.InputJsonValue,
            showSubject: kilde.showSubject,
            // showFaggruppe utelatt (FASTE FELT Del C) — DB-default (true) gjelder på kopi.
            showLocation: kilde.showLocation,
            showPriority: kilde.showPriority,
            enableChangeLog: kilde.enableChangeLog,
            kontrollomrade: kilde.kontrollomrade,
            version: 1,
          },
          select: { id: true },
        });

        // Pass 1: opprett alle objekter uten parentId, bygg gammel→ny id-mapping
        const idMapping = new Map<string, string>();
        for (const obj of kilde.objects) {
          const nyttObj = await tx.reportObject.create({
            data: {
              templateId: nyMal.id,
              type: obj.type,
              label: obj.label,
              config: (obj.config ?? {}) as Prisma.InputJsonValue,
              translations: (obj.translations ?? {}) as Prisma.InputJsonValue,
              required: obj.required,
              sortOrder: obj.sortOrder,
            },
          });
          idMapping.set(obj.id, nyttObj.id);
        }

        // Pass 2: sett parentId fra mappingen (bevarer treet uansett rekkefølge)
        for (const obj of kilde.objects) {
          if (!obj.parentId) continue;
          const nyId = idMapping.get(obj.id);
          const nyParentId = idMapping.get(obj.parentId);
          if (nyId && nyParentId) {
            await tx.reportObject.update({
              where: { id: nyId },
              data: { parentId: nyParentId },
            });
          }
        }

        // Kopier dokumentflyt-koblinger. TILLEGG 2 (godkjenning): en godkjenningsmal står alene i
        // sin flyt, så kopien av en godkjenningsmal kobles ikke — admin legger den i en egen flyt.
        const kopierKoblinger = kilde.category !== "godkjenning";
        if (kopierKoblinger && kilde.dokumentflytMaler.length > 0) {
          await validerMalIFlyter(tx, nyMal.id, kilde.dokumentflytMaler.map((k) => k.dokumentflytId));
          await tx.dokumentflytMal.createMany({
            data: kilde.dokumentflytMaler.map((k) => ({
              dokumentflytId: k.dokumentflytId,
              templateId: nyMal.id,
            })),
            skipDuplicates: true,
          });
        }

        return nyMal.id;
      });

      return { id: nyMalId };
    }),

  // Legg til rapportobjekt i mal
  leggTilObjekt: protectedProcedure
    .input(
      z.object({
        templateId: z.string().uuid(),
        type: reportObjectTypeSchema,
        label: z.string().min(1),
        config: configSchema.default({}),
        sortOrder: z.number().int().min(0),
        required: z.boolean().default(false),
        parentId: z.string().uuid().nullable().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const mal = await ctx.prisma.reportTemplate.findUniqueOrThrow({ where: { id: input.templateId }, select: { projectId: true } });
      await verifiserAdmin(ctx.userId, mal.projectId);
      if (input.type === "traffic_light") valideerTrafikklysConfig(input.config);
      const { parentId, ...rest } = input;
      return ctx.prisma.reportObject.create({
        data: {
          ...rest,
          config: rest.config as Prisma.InputJsonValue,
          ...(parentId !== undefined ? { parentId } : {}),
        },
      });
    }),

  // Oppdater et enkelt rapportobjekt
  oppdaterObjekt: protectedProcedure
    .input(
      z.object({
        id: z.string().uuid(),
        // Tom streng er en gyldig, ønsket verdi: et navnløst felt (vedtak 2026-09-04).
        // `.min(1)` blokkerte tømming av en eksisterende etikett — visningen (malbygger
        // + utfylling) håndterer "" via harMeningsfullLabel, så ingen naken understrek.
        label: z.string().optional(),
        required: z.boolean().optional(),
        config: configSchema.optional(),
        parentId: z.string().uuid().nullable().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const objekt = await ctx.prisma.reportObject.findUniqueOrThrow({ where: { id: input.id }, include: { template: { select: { projectId: true } } } });
      await verifiserAdmin(ctx.userId, objekt.template.projectId);
      if (objekt.type === "traffic_light" && input.config !== undefined) valideerTrafikklysConfig(input.config);

      // Endringsvern (2026-09-07): et krav som er MÅLT MOT i et aktivt dokument kan ikke endres —
      // ellers ville arkivet vist et annet krav enn det målingen ble vurdert mot (Kenneth-funn:
      // ≥ 25 → ≥ 50 slo gjennom på alle eksisterende dokumenter). Kenneth valgte SPERRE, ikke
      // malversjonering. Gjelder PER PROSJEKT (template_id er isolert, se tellDokumenterMedInnhold).
      // Meningsbærende config-endring ELLER scope-flytting (parentId) på et felt i bruk → nekt.
      // Ren label/required/kosmetisk-config slipper alltid (en skrivefeil skal kunne rettes).
      const gammelConfig = (typeof objekt.config === "object" && objekt.config !== null ? objekt.config : {}) as Record<string, unknown>;
      const meningsbærendeConfig = input.config !== undefined && !erKunKosmetiskConfigEndring(gammelConfig, input.config);
      const flytterScope = input.parentId !== undefined && (input.parentId ?? null) !== objekt.parentId;
      if (meningsbærendeConfig || flytterScope) {
        const alleObjekter = await ctx.prisma.reportObject.findMany({ where: { templateId: objekt.templateId }, select: { id: true, parentId: true } });
        const antall = await tellDokumenterMedInnhold(ctx.prisma, objekt.templateId, samleEtterkommere(alleObjekter, objekt.id));
        if (antall > 0) {
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: endringsvernMelding(antall, flytterScope && !meningsbærendeConfig ? "flyttes" : "endres") });
        }
      }

      const { id, config, parentId, ...rest } = input;
      return ctx.prisma.reportObject.update({
        where: { id },
        data: {
          ...rest,
          ...(config !== undefined
            ? { config: config as Prisma.InputJsonValue }
            : {}),
          ...(parentId !== undefined ? { parentId } : {}),
        },
      });
    }),

  // Oppdater rekkefølge, sone og parentId på objekter
  oppdaterRekkefølge: protectedProcedure
    .input(
      z.object({
        objekter: z.array(
          z.object({
            id: z.string().uuid(),
            sortOrder: z.number().int().min(0),
            zone: templateZoneSchema.optional(),
            parentId: z.string().uuid().nullable().optional(),
          }),
        ),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const forsteObjekt = input.objekter[0];
      if (forsteObjekt) {
        const objekt = await ctx.prisma.reportObject.findUniqueOrThrow({ where: { id: forsteObjekt.id }, include: { template: { select: { projectId: true } } } });
        await verifiserAdmin(ctx.userId, objekt.template.projectId);

        // Endringsvern (2026-09-07): sortOrder er trygt, men en FLYTTING av et felt i bruk —
        // parentId (nytt scope, brekker grense-arven: styrendeFeltId peker på søsken) ELLER zone
        // (datafelter↔topptekst; topptekst er dokumentets identitet, datafelter er kontrollene) —
        // er samme feilklasse som config-endring. Dragging er DEN sannsynlige veien; en vakt med
        // kjent bakdør er verre enn ingen vakt (cowork 2026-09-07: lukk zone-hullet samme runde).
        const alleObjekter = await ctx.prisma.reportObject.findMany({ where: { templateId: objekt.templateId }, select: { id: true, parentId: true, config: true } });
        const parentKart = new Map(alleObjekter.map((o) => [o.id, o.parentId]));
        // «datafelter» er default: alt som ikke er «topptekst» sorteres som datafelter (byggObjektTre).
        const normZone = (z: unknown): string => (z === "topptekst" ? "topptekst" : "datafelter");
        const zoneKart = new Map(alleObjekter.map((o) => [o.id, normZone((o.config as Record<string, unknown> | null)?.zone)]));
        for (const inn of input.objekter) {
          const flytterParent = inn.parentId !== undefined && (inn.parentId ?? null) !== (parentKart.get(inn.id) ?? null);
          const flytterZone = inn.zone !== undefined && normZone(inn.zone) !== zoneKart.get(inn.id);
          if (!flytterParent && !flytterZone) continue; // ren omsortering — trygt
          const antall = await tellDokumenterMedInnhold(ctx.prisma, objekt.templateId, samleEtterkommere(alleObjekter, inn.id));
          if (antall > 0) {
            throw new TRPCError({ code: "PRECONDITION_FAILED", message: endringsvernMelding(antall, "flyttes") });
          }
        }
      }
      return ctx.prisma.$transaction(
        async (tx) => {
          const resultater = [];
          for (const obj of input.objekter) {
            const oppdatering: Record<string, unknown> = {
              sortOrder: obj.sortOrder,
            };

            // Oppdater parentId hvis angitt (inkludert null for å fjerne)
            if (obj.parentId !== undefined) {
              oppdatering.parentId = obj.parentId;
            }

            if (obj.zone) {
              const eksisterende = await tx.reportObject.findUniqueOrThrow({
                where: { id: obj.id },
              });
              const eksisterendeConfig =
                typeof eksisterende.config === "object" && eksisterende.config !== null
                  ? (eksisterende.config as Record<string, unknown>)
                  : {};
              oppdatering.config = { ...eksisterendeConfig, zone: obj.zone } as Prisma.InputJsonValue;
            }

            resultater.push(
              await tx.reportObject.update({
                where: { id: obj.id },
                data: oppdatering,
              }),
            );
          }
          return resultater;
        },
      );
    }),

  // Sjekk om et rapportobjekt (og evt. barn) har data i sjekklister/oppgaver
  sjekkObjektBruk: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      const objekt = await ctx.prisma.reportObject.findUnique({
        where: { id: input.id },
        include: { template: { select: { projectId: true } } },
      });
      if (!objekt) return { sjekklister: [], oppgaver: [] };
      await verifiserProsjektmedlem(ctx.userId, objekt.template.projectId);

      // Hent alle objekter i malen for å finne etterkommere
      const alleObjekter = await ctx.prisma.reportObject.findMany({
        where: { templateId: objekt.templateId },
        select: { id: true, parentId: true },
      });

      // Samle alle IDer som vil bli slettet (objektet + alle etterkommere)
      const sletteIder = samleEtterkommere(alleObjekter, input.id);

      // Hent sjekklister med FAKTISK innhold for noen av disse IDene (ikke bare nøkkel).
      const sjekklisteIder = await ctx.prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
        SELECT id FROM checklists
        WHERE template_id = ${objekt.templateId}
        AND deleted_at IS NULL
        AND data IS NOT NULL
        AND ${harFaktiskInnholdForObjekt(sletteIder)}
      `);

      // Hent oppgave-IDer med FAKTISK innhold for noen av disse IDene
      const oppgaveIder = await ctx.prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
        SELECT id FROM tasks
        WHERE template_id = ${objekt.templateId}
        AND deleted_at IS NULL
        AND data IS NOT NULL
        AND ${harFaktiskInnholdForObjekt(sletteIder)}
      `);

      // Hent detaljer for berørte sjekklister
      const sjekklister = sjekklisteIder.length > 0
        ? await ctx.prisma.checklist.findMany({
            where: { ...IKKE_SLETTET, id: { in: sjekklisteIder.map((r) => r.id) } },
            select: {
              id: true,
              title: true,
              number: true,
              status: true,
              template: { select: { prefix: true, projectId: true } },
            },
          })
        : [];

      // Hent detaljer for berørte oppgaver
      const oppgaver = oppgaveIder.length > 0
        ? await ctx.prisma.task.findMany({
            where: { ...IKKE_SLETTET, id: { in: oppgaveIder.map((r) => r.id) } },
            select: {
              id: true,
              title: true,
              number: true,
              status: true,
              template: { select: { prefix: true, projectId: true } },
            },
          })
        : [];

      return { sjekklister, oppgaver };
    }),

  // Slett rapportobjekt
  slettObjekt: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      const objekt = await ctx.prisma.reportObject.findUniqueOrThrow({ where: { id: input.id }, include: { template: { select: { projectId: true } } } });
      await verifiserAdmin(ctx.userId, objekt.template.projectId);

      // Slett-vern (2026-08-10, skjerpet 2026-08-28): objekt (+ etterkommere) med
      // FAKTISK innhold i en AKTIV sjekkliste/oppgave kan ikke slettes — Task.data/
      // Checklist.data (JSONB nøklet på ReportObject.id) ville blitt uleselig. Server-
      // guard; UI har `sjekkObjektBruk` (skjuler knappen) som nå bruker SAMME predikat.
      // To retting (Kenneth-funn): (1) `deleted_at IS NULL` — en soft-slettet sjekkliste
      // skal ikke blokkere i det uendelige; papirkurven var før en evig sperre. (2)
      // verdi-basert bruk-sjekk i stedet for `?|` (nøkkel finnes) — se
      // `harFaktiskInnholdForObjekt`. Behold vakten: et felt som ER i bruk nektes fortsatt.
      const alleObjekter = await ctx.prisma.reportObject.findMany({
        where: { templateId: objekt.templateId },
        select: { id: true, parentId: true },
      });
      const antall = await tellDokumenterMedInnhold(ctx.prisma, objekt.templateId, samleEtterkommere(alleObjekter, input.id));
      if (antall > 0) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: `Feltet brukes i ${antall} dokument${antall === 1 ? "" : "er"} og kan ikke slettes.`,
        });
      }
      return ctx.prisma.reportObject.delete({ where: { id: input.id } });
    }),

  // On-demand oversettelse av firmainnhold (feltlabels, hjelpetekst, valgalternativer)
  oversettFelter: protectedProcedure
    .input(z.object({
      projectId: z.string().uuid(),
      tekster: z.array(z.string().min(1)).min(1).max(200),
      targetLang: z.string().min(2).max(5),
    }))
    .mutation(async ({ ctx, input }) => {
      await verifiserProsjektmedlem(ctx.userId, input.projectId);

      // Hent prosjektets kildespråk
      const prosjekt = await ctx.prisma.project.findUniqueOrThrow({
        where: { id: input.projectId },
        select: { sourceLanguage: true },
      });
      const sourceLang = prosjekt.sourceLanguage ?? "nb";

      // Ingen oversettelse nødvendig hvis samme språk
      if (sourceLang === input.targetLang) {
        return Object.fromEntries(input.tekster.map((t) => [t, t]));
      }

      // Sjekk TranslationCache
      const hashes = input.tekster.map((t) => hashTekst(t));
      const hashTilTekst = new Map(input.tekster.map((t, i) => [hashes[i]!, t]));
      const cached = await ctx.prisma.translationCache.findMany({
        where: {
          contentHash: { in: hashes },
          sourceLang,
          targetLang: input.targetLang,
        },
      });
      const cacheMap = new Map(cached.map((c) => [c.contentHash, c.targetText]));

      // Finn uncached tekster
      const manglendeHashes = hashes.filter((h) => !cacheMap.has(h));
      const manglendeTekster = manglendeHashes.map((h) => hashTilTekst.get(h)!);

      // Oversett manglende
      if (manglendeTekster.length > 0) {
        // Hent oversettelsesmotor fra prosjektets modul-config
        const modul = await ctx.prisma.projectModule.findUnique({
          where: { projectId_moduleSlug: { projectId: input.projectId, moduleSlug: "oversettelse" } },
        });
        const config = (modul?.config ?? {}) as { motor?: string; apiKey?: string };
        const motor = (config.motor ?? "opus-mt") as OversettelsesMotor;

        const oversatte = await oversettMedMotor(manglendeTekster, sourceLang, input.targetLang, motor, config.apiKey);

        // Lagre i cache
        const cacheData = manglendeTekster.map((tekst, i) => ({
          contentHash: hashTekst(tekst),
          sourceLang,
          targetLang: input.targetLang,
          sourceText: tekst,
          targetText: oversatte[i] ?? tekst,
        }));
        await ctx.prisma.translationCache.createMany({ data: cacheData, skipDuplicates: true });

        // Legg til i cacheMap
        for (let i = 0; i < manglendeTekster.length; i++) {
          cacheMap.set(hashTekst(manglendeTekster[i]!), oversatte[i] ?? manglendeTekster[i]!);
        }
      }

      // Bygg resultat: original → oversettelse
      const resultat: Record<string, string> = {};
      for (const tekst of input.tekster) {
        resultat[tekst] = cacheMap.get(hashTekst(tekst)) ?? tekst;
      }
      return resultat;
    }),
});

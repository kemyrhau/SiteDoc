/**
 * U1 — Leder-timer-rapport på firmanivå.
 *
 * Aggregerer DailySheet/SheetTimer/SheetTillegg/SheetMachine på tvers av
 * firmaets prosjekter for en gitt periode. Brukes av firma-admin for
 * lønnskjøring og oversikt.
 *
 * Alle endepunkter gates med `autoriserAdminForFirma` (sitedoc_admin →
 * enhver org; company_admin → kun egen org).
 */

import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { prisma } from "@sitedoc/db";
import {
  byggDetaljRader,
  grupperDetaljRader,
  ALLE_RADTYPER,
  TIMER_KOL_BREDDE,
  kontorReiseRute,
  byggFakturaPoster,
  brukerFakturaPoster,
  FAKTURA_OPPSETT,
  type DetaljRadType,
  type Gruppering,
  kolonnerMedStatus,
  medMaskintimerIntern,
  internPosterTabell,
  erPosterTall,
  posterCelleTekst,
  erBlandetStatus,
  tallICelle,
  brukerLinjer,
  byggLinjerTabell,
  dagssumDato,
  dagssumPaa,
  erArbeidstidReise,
  løsReiseLonnsartId,
  medReiseVisning,
  reiseOverTerskel,
  REISE_VISNINGER,
  kategoriSumRader,
  oversettFraKart,
  type PosterTabell,
} from "@sitedoc/shared";
import { esc, byggTimerRapportHtml, byggFakturagrunnlagHtml, type TimerRapportData, type TimerRapportPoster } from "@sitedoc/pdf";
import { router, protectedProcedure } from "../../trpc/trpc";
import { autoriserAdminForFirma } from "../../trpc/tilgangskontroll";
import { krevTimerAktivert } from "../../services/timer";
import { reiseFraTilSted } from "./reise-steder";
import {
  hentByggeplassNavn,
  hentUnderprosjektNavn,
  hentUtstyrOppslag,
} from "../../services/timer/kortLeser";
import { renderPdfViaContainer } from "../../services/pdf-render-klient";

async function verifiserFirmaAdmin(
  userId: string,
  inputOrgId: string,
): Promise<string> {
  await autoriserAdminForFirma(userId, inputOrgId);
  return inputOrgId;
}

const periodeSchema = z.object({
  organizationId: z.string().uuid(),
  fra: z.string(), // ISO date YYYY-MM-DD
  til: z.string(),
  prosjektId: z.string().uuid().optional(),
  ansattId: z.string().uuid().optional(),
  // Kort-id-spec § 11.4 (FM10): navnet på fravær uten prosjekt, oversatt fra
  // klienten (ingen server-i18n). Utelatt → «Fravær» (samme mønster som «(ukjent)»).
  fravaerEtikett: z.string().max(60).optional(),
  // «Uten prosjekt», aldri «Fravær»: navnet på en REISE uten prosjekt (dagskort-modus punkt 4,
  // Kenneth 2026-11-28) og på et tillegg uten prosjekt (V4, 2026-11-29). Oversatt fra klienten;
  // utelatt → «Uten prosjekt».
  utenProsjektEtikett: z.string().max(60).optional(),
});

const FRAVAER_ETIKETT_STANDARD = "Fravær";
const UTEN_PROSJEKT_ETIKETT_STANDARD = "Uten prosjekt";
// Nøkkelen i perProsjekt-aggregatet for reise uten prosjekt (ut som prosjektId null).
const REISE_UTEN_PROSJEKT_NOKKEL = "reise-uten-prosjekt";

// Ordre (31), Kenneth-vedtak 2026-11-16: eksporten (Excel, CSV, PDF) tar som standard
// bare attesterte rader. `taMedUattesterte: true` = avkryssingen «Ta med uattesterte»
// i eksportdialogen (dagens atferd før vedtaket). Utvalg pr. radtype:
//  - timer, maskin, tillegg: radens attestertStatus = "attestert"
//  - utlegg (ingen egen status): sedelens status = "accepted" (attestert sedel)
// Skjermrapporten sender `true` (viser alle rader); bare eksport-veien filtrerer.
const eksportUtvalgSchema = { taMedUattesterte: z.boolean().optional() };
const RAD_ATTESTERT = "attestert";
const SEDEL_ATTESTERT = "accepted";
// Ordre (32): erstattet-rader er historikk og telles aldri (samme filter som
// detaljEksport). Ingen kodesti skriver verdien i dag (rediger/splitt flytter til
// SheetRadHistorikk siden 2026-07-13), men aggregat og detalj skal ha samme utvalg.
const IKKE_ERSTATTET = { attestertStatus: { not: "erstattet" } };
// Sedelstatus (`dagsseddel.ts` STATUS_VERDIER) → visningsnøkkel i statusFordeling.
// draft og returned ligger hos arbeideren (REDIGERBARE_STATUSER) → kladd.
function statusNokkel(status: string): "kladd" | "sent" | "attestert" {
  if (status === "draft" || status === "returned") return "kladd";
  if (status === "sent") return "sent";
  return "attestert";
}

/**
 * Kort-id-spec § 11.4: utvalget av sedler for rapport/eksport. Med valgt prosjekt
 * er det uendret (fravær uten prosjekt utelates — BEVARES). Uten prosjektfilter
 * kommer også sedler med fravær uten prosjekt med — firma-isolert på sedelens eier.
 */
function sedelUtvalgRapport(
  orgId: string,
  prosjektIder: string[],
  prosjektFilter: string | undefined,
) {
  const medProsjekt = { timer: { some: { projectId: { in: prosjektIder }, ...IKKE_ERSTATTET } } };
  if (prosjektFilter) return medProsjekt;
  return {
    OR: [
      medProsjekt,
      { organizationId: orgId, timer: { some: { utenProsjekt: true, ...IKKE_ERSTATTET } } },
      // V4: tillegg uten prosjekt — firma-isolert som fravær.
      { organizationId: orgId, tillegg: { some: { utenProsjekt: true, ...IKKE_ERSTATTET } } },
    ],
  };
}

// Alle synlige PDF-overskrifter/etiketter injiseres oversatt fra klienten
// (api har ingen server-i18n; samme mønster som arkiv-PDF). Speiler
// TimerRapportTekster i @sitedoc/pdf — typecheck fanger avvik ved bruk.
const teksterSchema = z.object({
  dokumentTittel: z.string(),
  periode: z.string(),
  prosjekt: z.string(),
  ansatt: z.string(),
  alle: z.string(),
  ingenData: z.string(),
  sum: z.string(),
  // Sammendrag
  sammendrag: z.string(),
  kolAnsattnr: z.string(),
  kolTotalTimer: z.string(),
  kolSedler: z.string(),
  kolSistRegistrert: z.string(),
  kolKladd: z.string(),
  kolSent: z.string(),
  kolAttestert: z.string(),
  // Detaljer (merged Type-tabell, fase 2)
  detaljer: z.string(),
  subtotal: z.string(), // gruppe-subtotal-etikett (fase 4)
  kolDato: z.string(),
  kolByggeplass: z.string(),
  kolUnderprosjekt: z.string(),
  // RETUR 2: overskriftene for de tre valgfrie nummerkolonnene (valgfrie = eldre klient virker).
  kolInterntProsjektnr: z.string().optional(),
  kolEksterntProsjektnr: z.string().optional(),
  kolSitedocNr: z.string().optional(),
  kolType: z.string(),
  kolBetegnelse: z.string(),
  kolAktivitet: z.string(),
  kolFra: z.string(),
  kolTil: z.string(),
  kolTimer: z.string(),
  kolMaskintimer: z.string(),
  kolAntall: z.string(),
  kolBelop: z.string(),
  kolMengde: z.string(),
  kolEnhet: z.string(),
  kolBeskrivelse: z.string(),
  kolStatus: z.string(),
  typeTimer: z.string(),
  typeMaskin: z.string(),
  typeTillegg: z.string(),
  typeUtlegg: z.string(),
  maskinUtenTimerad: z.string(),
  maskinIkkeEksporterbar: z.string(),
  // Status-VERDIENE oversatt (rå DB-koder som pending/sent er ikke norsk).
  // Map verdi→etikett; ukjent verdi faller tilbake til rå streng i renderer.
  statusEtiketter: z.record(z.string()),
});

export const rapportRouter = router({
  /**
   * Hovedrapport: aggregerer timer per ansatt + per prosjekt for perioden.
   * Inkluderer kladd/sent/attestert i samme returstruktur — leder filtrerer
   * i UI ved behov.
   */
  firmaPeriodeRapport: protectedProcedure
    // kunEksporterbare: eksport-veien (aggregat-arkene) setter den → time-summene
    // ekskluderer lønnsarter med skalEksporteres=false, så aggregatet matcher
    // detalj-arkene (ingen «to sannheter»). taMedUattesterte (ordre (31)) virker bare
    // sammen med kunEksporterbare: aggregatet bruker SAMME radutvalg som detaljEksport.
    // Skjerm = eksport (Kenneth 2026-12-10): rapportsiden kaller også med flaggene, så
    // skjermen og eksporten viser det samme. Uten flagg = alle sedler (rapportsidens
    // statuskort, som teller det som venter).
    .input(periodeSchema.extend({ kunEksporterbare: z.boolean().optional(), ...eksportUtvalgSchema }))
    .query(async ({ ctx, input }) => {
      if (!ctx.userId) throw new TRPCError({ code: "UNAUTHORIZED" });
      const orgId = await verifiserFirmaAdmin(ctx.userId, input.organizationId);
      await krevTimerAktivert(orgId);

      const fraDato = new Date(input.fra);
      const tilDato = new Date(input.til);
      if (Number.isNaN(fraDato.getTime()) || Number.isNaN(tilDato.getTime())) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Ugyldig dato-format (forventet YYYY-MM-DD)",
        });
      }

      // Hent firmaets prosjekt-IDer (DailySheet har svak FK til Project)
      const prosjekter = await prisma.project.findMany({
        where: {
          primaryOrganizationId: orgId,
          ...(input.prosjektId ? { id: input.prosjektId } : {}),
        },
        select: { id: true, name: true, projectNumber: true, internalProjectNumber: true, externalProjectNumber: true },
      });
      const prosjektIder = prosjekter.map((p) => p.id);
      const prosjektMap = new Map(prosjekter.map((p) => [p.id, p]));

      if (prosjektIder.length === 0) {
        return {
          ansatte: [],
          prosjekter: [],
          totalTimer: 0,
          totalMaskintimer: 0,
          antallSedler: 0,
          statusFordeling: { kladd: 0, sent: 0, attestert: 0 },
        };
      }

      // Hent dagseddel-rader i perioden for firmaets prosjekter.
      // T.1 (2026-05-11): DailySheet har ikke projectId — filtrer via SheetTimer-join.
      // 🔴 Prosjektfilter på RAD-nivå (2026-08-27): `some` under velger sedler som
      // HAR minst én rad på det filtrerte prosjektet; include-en må så filtrere
      // radene, ellers drar en Fjordgata-seddel med seg Olas Sentrumsparken-rader
      // (samme seddel, annet prosjekt) → summen lekker på tvers av prosjekter.
      // KUN når prosjektId er satt: uten filter er `prosjektIder` hele firmaet, og
      // rader kan bevisst peke på prosjekt UTENFOR firmaet (kryss-prosjekt, se
      // detaljEksport) — et ubetinget `in: prosjektIder` ville stille droppe dem.
      const radProsjektFilter = input.prosjektId ? { projectId: input.prosjektId } : {};
      const sedler = await ctx.prismaTimer.dailySheet.findMany({
        where: {
          // Fase 1b: firma-isolasjon — kun sedler EID av firmaet (SHA-modell:
          // hvert firma rapporterer egne timer, aldri prosjekteiers). Lukker
          // cross-firma-lekkasje på delte prosjekter. Cross-org-invitert
          // arbeiders sedel (annet org) ekskluderes bevisst.
          organizationId: orgId,
          ...sedelUtvalgRapport(orgId, prosjektIder, input.prosjektId),
          dato: { gte: fraDato, lte: tilDato },
          ...(input.ansattId ? { userId: input.ansattId } : {}),
        },
        include: {
          // lonnsart.skalEksporteres for kunEksporterbare-filteret (time-summen).
          // where på rad-nivå: kun det filtrerte prosjektets rader (tomt = alle).
          // Ordre (32): erstattet-rader ekskluderes (som detaljEksport).
          timer: {
            where: { ...IKKE_ERSTATTET, ...radProsjektFilter },
            include: { lonnsart: { select: { skalEksporteres: true } } },
          },
          // Ordre (37): tillegg.skalEksporteres + utlegg-id-er avgjør om sedelen har en
          // rad i eksporttabellen (samme utvalg som detaljEksport).
          tillegg: {
            where: { ...IKKE_ERSTATTET, ...radProsjektFilter },
            include: { tillegg: { select: { skalEksporteres: true } } },
          },
          maskiner: { where: { ...IKKE_ERSTATTET, ...radProsjektFilter } },
          utlegg: { where: radProsjektFilter, select: { id: true } },
        },
        orderBy: [{ dato: "asc" }, { createdAt: "asc" }],
      });

      // Ordre (37), spec § 12.8.5: på eksportveien teller sammendraget («Sedler» og
      // kladd/sendt/attestert) bare sedler med minst én rad i eksporttabellen — samme
      // radutvalg som detaljEksport (timer, maskin, tillegg, utlegg). Skjermen teller alle.
      const kunAttesterte = !input.taMedUattesterte;
      const radMed = (attestertStatus: string | null) =>
        !kunAttesterte || attestertStatus === RAD_ATTESTERT;
      const harRadIEksporttabellen = (s: (typeof sedler)[number]): boolean =>
        s.timer.some((t) => t.lonnsart?.skalEksporteres !== false && radMed(t.attestertStatus)) ||
        s.maskiner.some((m) => radMed(m.attestertStatus)) ||
        s.tillegg.some((t) => t.tillegg?.skalEksporteres === true && radMed(t.attestertStatus)) ||
        (s.utlegg.length > 0 && (!kunAttesterte || s.status === SEDEL_ATTESTERT));
      let antallSedler = 0;

      // Berik med ansatt-data fra kjerne-DB
      const userIder = Array.from(new Set(sedler.map((s) => s.userId)));
      const brukere = await prisma.user.findMany({
        where: { id: { in: userIder } },
        select: { id: true, name: true, email: true },
      });
      const brukerMap = new Map(brukere.map((b) => [b.id, b]));
      const medlemmer = await prisma.organizationMember.findMany({
        where: { userId: { in: userIder } },
        select: { userId: true, ansattnummer: true },
      });
      const ansattnummerMap = new Map(medlemmer.map((m) => [m.userId, m.ansattnummer]));

      // Aggregér per ansatt
      type AnsattAggregat = {
        userId: string;
        navn: string | null;
        email: string;
        ansattnummer: string | null;
        totalTimer: number;
        // Vedtak 2026-12-11 (Kenneth «Ja til begge»): maskintimer vises alltid internt — egen størrelse,
        // aldri lagt i timer. Samme utvalg som timene: eksportveien tar bare attesterte, med mindre
        // krysset er på (samme radStatusFilter som detaljEksport).
        maskintimer: number;
        maskinPerProsjekt: Map<string, number>;
        maskinPerDag: Map<string, number>;
        perProsjekt: Map<string | null, number>; // prosjektId → timer (null = fravær uten prosjekt; REISE_UTEN_PROSJEKT_NOKKEL = reise uten prosjekt)
        perDag: Map<string, number>; // YYYY-MM-DD → timer
        statusFordeling: { kladd: number; sent: number; attestert: number };
        antallSedler: number;
        sistRegistrert: Date | null;
      };

      const ansattMap = new Map<string, AnsattAggregat>();
      let totalTimer = 0;
      let totalMaskintimer = 0;
      const statusFordeling = { kladd: 0, sent: 0, attestert: 0 };

      for (const sedel of sedler) {
        const bruker = brukerMap.get(sedel.userId);
        if (!ansattMap.has(sedel.userId)) {
          ansattMap.set(sedel.userId, {
            userId: sedel.userId,
            navn: bruker?.name ?? null,
            email: bruker?.email ?? "(ukjent)",
            ansattnummer: ansattnummerMap.get(sedel.userId) ?? null,
            totalTimer: 0,
            maskintimer: 0,
            maskinPerProsjekt: new Map(),
            maskinPerDag: new Map(),
            perProsjekt: new Map(),
            perDag: new Map(),
            statusFordeling: { kladd: 0, sent: 0, attestert: 0 },
            antallSedler: 0,
            sistRegistrert: null,
          });
        }
        const a = ansattMap.get(sedel.userId)!;

        // T.1: Aggregér per timer-rad (rad har projectId, ikke sedelen).
        // Hver SheetTimer-rad kan ha forskjellig projectId — splitt mellom dem.
        let sedelTimer = 0;
        for (const t of sedel.timer) {
          // Eksport-veien: hopp over lønnsarter merket skalEksporteres=false, så
          // aggregatets time-sum matcher detalj-arkene. Sedeltellingen
          // (statusFordeling/antallSedler) følger eksporttabellen fra ordre (37) —
          // se harRadIEksporttabellen; sistRegistrert filtreres ikke.
          if (input.kunEksporterbare && t.lonnsart?.skalEksporteres === false) {
            continue;
          }
          // Ordre (31): eksport-veien tar bare attesterte timerader (samme utvalg som
          // detaljEksport), med mindre «Ta med uattesterte» er krysset av.
          if (
            input.kunEksporterbare &&
            !input.taMedUattesterte &&
            t.attestertStatus !== RAD_ATTESTERT
          ) {
            continue;
          }
          const radTimer = Number(t.timer);
          sedelTimer += radTimer;
          const nokkel = t.projectId === null && t.erReise ? REISE_UTEN_PROSJEKT_NOKKEL : t.projectId;
          a.perProsjekt.set(nokkel, (a.perProsjekt.get(nokkel) ?? 0) + radTimer);
        }
        a.totalTimer += sedelTimer;
        totalTimer += sedelTimer;

        const datoNok = sedel.dato.toISOString().slice(0, 10);
        a.perDag.set(datoNok, (a.perDag.get(datoNok) ?? 0) + sedelTimer);

        // Maskintimer (vedtak 2026-12-11): samme radutvalg som detaljEksport sine maskiner.
        let sedelMaskin = 0;
        for (const m of sedel.maskiner) {
          if (input.kunEksporterbare && !radMed(m.attestertStatus)) continue;
          const mt = Number(m.timer);
          sedelMaskin += mt;
          a.maskinPerProsjekt.set(m.projectId, (a.maskinPerProsjekt.get(m.projectId) ?? 0) + mt);
        }
        a.maskintimer += sedelMaskin;
        totalMaskintimer += sedelMaskin;
        a.maskinPerDag.set(datoNok, (a.maskinPerDag.get(datoNok) ?? 0) + sedelMaskin);

        // Ordre (37): eksportveien teller bare sedler med rad i eksporttabellen.
        if (!input.kunEksporterbare || harRadIEksporttabellen(sedel)) {
          const status = statusNokkel(sedel.status);
          a.statusFordeling[status] += 1;
          statusFordeling[status] += 1;
          a.antallSedler += 1;
          antallSedler += 1;
        }
        // Skjerm = eksport (RETUR 2): «Sist registrert» følger utvalget, så den siste dagen er den siste
        // dagen med rader i utvalget (uten kryss: siste attesterte). Uten utvalg: alle sedler, som før.
        const iUtvalget = !input.kunEksporterbare || harRadIEksporttabellen(sedel);
        if (iUtvalget && (!a.sistRegistrert || sedel.dato > a.sistRegistrert)) {
          a.sistRegistrert = sedel.dato;
        }
      }

      // Konverter Map → Array for serialisering
      const ansatte = Array.from(ansattMap.values()).map((a) => ({
        userId: a.userId,
        navn: a.navn,
        email: a.email,
        ansattnummer: a.ansattnummer,
        totalTimer: a.totalTimer,
        maskintimer: a.maskintimer,
        antallSedler: a.antallSedler,
        sistRegistrert: a.sistRegistrert,
        statusFordeling: a.statusFordeling,
        perProsjekt: [
          ...Array.from(a.perProsjekt.entries()),
          // Prosjekt med bare maskintimer får egen linje (timer 0), så maskinsummen ikke forsvinner.
          ...Array.from(a.maskinPerProsjekt.keys())
            .filter((pid) => !a.perProsjekt.has(pid))
            .map((pid) => [pid, 0] as [string | null, number]),
        ].map(([nokkel, timer]) => {
          const pid = nokkel === REISE_UTEN_PROSJEKT_NOKKEL ? null : nokkel;
          return {
          prosjektId: pid,
          prosjektNavn:
            nokkel === REISE_UTEN_PROSJEKT_NOKKEL
              ? (input.utenProsjektEtikett ?? UTEN_PROSJEKT_ETIKETT_STANDARD)
              : pid === null
              ? (input.fravaerEtikett ?? FRAVAER_ETIKETT_STANDARD)
              : (prosjektMap.get(pid)?.name ?? "(ukjent)"),
          // Prosjektets tre numre til arket «Etter prosjekt». De vises bare når brukerens mal har valgt
          // kolonnene (Kenneth 2026-12-10: «kan vi gjøre det valgfritt å vise prosjektnummer,
          // eksternt/internt sd-», «som en instilling pr bruker»). Erstatter «Beslutning 3»
          // (SD-nummeret fast med som regnskapsnøkkel).
          internProsjektNummer:
            pid === null ? null : (prosjektMap.get(pid)?.internalProjectNumber ?? null),
          eksternProsjektNummer:
            pid === null ? null : (prosjektMap.get(pid)?.externalProjectNumber ?? null),
          sitedocNummer: pid === null ? null : (prosjektMap.get(pid)?.projectNumber ?? null),
          timer,
          maskintimer: pid === null ? 0 : (a.maskinPerProsjekt.get(pid) ?? 0),
          };
        }),
        perDag: Array.from(a.perDag.entries())
          .sort(([a1], [b1]) => a1.localeCompare(b1))
          .map(([dato, timer]) => ({ dato, timer, maskintimer: a.maskinPerDag.get(dato) ?? 0 })),
      }));

      ansatte.sort((a, b) => b.totalTimer - a.totalTimer);
      // Skjerm = eksport (Kenneth 2026-12-10: «det som vises i vinduet -> skal med i eksport»): med
      // utvalget på står bare ansatte som har rader i utvalget, så skjermens tabell og eksportens
      // Sammendrag er like og «ingen rader» betyr tomt også her.
      const ansatteIUtvalget = input.kunEksporterbare ? ansatte.filter((a) => a.antallSedler > 0) : ansatte;

      return {
        ansatte: ansatteIUtvalget,
        prosjekter: prosjekter.map((p) => ({
          id: p.id,
          navn: p.name,
          nummer: p.projectNumber,
        })),
        totalTimer,
        totalMaskintimer,
        antallSedler,
        statusFordeling,
      };
    }),

  /**
   * Detaljeksport: RÅ timer-/tillegg-/utlegg-rader for perioden — grunnlaget
   * lønn/fakturering trenger, som aggregatet i firmaPeriodeRapport ikke gir.
   *
   * BEVISST egen prosedyre (ikke ombygging av firmaPeriodeRapport): skjerm-
   * rapporten aggregerer med groupBy for rask visning, detaljeksporten drar
   * hver rad. Samme payload til begge ville gitt treg skjerm ELLER amputert
   * eksport. SAMME filtre (periode/prosjekt/ansatt), kalt KUN ved eksport-klikk.
   *
   * Nøsting: maskin-rader bæres under sin timerad via SheetMachine.sheetTimerId
   * (samme som dagskort-hoveren). Klienten flater ut til ark-rader.
   *
   * Fremtid (proadm-underprosjekt): gruppering er datadrevet i klientens
   * kolonne-spec — en ny dimensjon = én kolonne (feltet legges på radene her)
   * + ett filter (utvid periodeSchema + where under). Ikke bygget nå.
   */
  detaljEksport: protectedProcedure
    .input(periodeSchema.extend(eksportUtvalgSchema))
    .query(async ({ ctx, input }) => {
      if (!ctx.userId) throw new TRPCError({ code: "UNAUTHORIZED" });
      const orgId = await verifiserFirmaAdmin(ctx.userId, input.organizationId);
      await krevTimerAktivert(orgId);

      const fraDato = new Date(input.fra);
      const tilDato = new Date(input.til);
      if (Number.isNaN(fraDato.getTime()) || Number.isNaN(tilDato.getTime())) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Ugyldig dato-format (forventet YYYY-MM-DD)",
        });
      }

      const prosjekter = await prisma.project.findMany({
        where: {
          primaryOrganizationId: orgId,
          ...(input.prosjektId ? { id: input.prosjektId } : {}),
        },
        select: { id: true, name: true, projectNumber: true, internalProjectNumber: true, externalProjectNumber: true },
      });
      const prosjektIder = prosjekter.map((p) => p.id);
      const prosjektMap = new Map(prosjekter.map((p) => [p.id, p]));

      if (prosjektIder.length === 0) {
        return {
          timerader: [],
          maskinUtenTimerad: [],
          maskinIkkeEksporterbar: [],
          tillegg: [],
          utlegg: [],
        };
      }

      // 🔴 Prosjektfilter på RAD-nivå (2026-08-27) — samme lekkasje som
      // firmaPeriodeRapport: `some` velger sedelen, include-en må filtrere radene,
      // ellers går rader fra andre prosjekter på samme seddel ut i eksporten (og
      // ut av huset i et fakturagrunnlag). KUN når prosjektId er satt (kryss-
      // prosjekt-rader utenfor firmaet skal ikke stille droppes uten filter).
      const radProsjektFilter = input.prosjektId ? { projectId: input.prosjektId } : {};
      // Ordre (31): standard bare attesterte rader. Maskin og tillegg filtreres i DB;
      // timer i KODE (under), så maskin på en utelatt timerad kan klassifiseres.
      const kunAttesterte = !input.taMedUattesterte;
      const radStatusFilter = kunAttesterte
        ? { attestertStatus: RAD_ATTESTERT }
        : { attestertStatus: { not: "erstattet" } };
      const sedler = await ctx.prismaTimer.dailySheet.findMany({
        where: {
          organizationId: orgId,
          ...sedelUtvalgRapport(orgId, prosjektIder, input.prosjektId),
          dato: { gte: fraDato, lte: tilDato },
          ...(input.ansattId ? { userId: input.ansattId } : {}),
        },
        include: {
          // erstattet-filter: audit-rader fra rediger-mutasjoner ekskluderes
          // (samme som hentTilAttesteringFirma). Navnene inkluderes per rad via
          // de faktiske @relation-ene på SheetTimer.
          timer: {
            // skalEksporteres=false → timeraden utelates fra eksport (fabel-
            // vedtak). Filtreres i KODE (ikke DB-where) fordi maskin-rader som
            // henger på en ekskludert timerad skal klassifiseres separat — vi
            // trenger å vite HVILKE timerad-id-er som ble ekskludert.
            where: { attestertStatus: { not: "erstattet" }, ...radProsjektFilter },
            include: {
              // LAG 2 D2: type + satsEnhet ut i eksporten (regnskap trenger dem for
              // km-/diett-arter). Reise-feltene (erReise/reiseRetning/…/tidKilde) og
              // normStatus kommer via default-select (include uten select).
              lonnsart: { select: { navn: true, skalEksporteres: true, type: true, satsEnhet: true } },
              aktivitet: { select: { navn: true } },
            },
          },
          tillegg: {
            where: {
              ...radStatusFilter,
              tillegg: { skalEksporteres: true },
              ...radProsjektFilter,
            },
            include: { tillegg: { select: { navn: true } } },
          },
          maskiner: { where: { ...radStatusFilter, ...radProsjektFilter } },
          // SheetUtlegg har ingen attestertStatus → intet erstattet-filter.
          // Bredere select enn attesterings-lista (kommentar med for eksport-ark),
          // men fortsatt IKKE vedlegg (svak FK uten @relation → umulig via query).
          utlegg: {
            where: radProsjektFilter,
            select: {
              id: true,
              kortId: true,
              belop: true,
              kommentar: true,
              projectId: true,
              // Tillegg/utlegg på prosjektkortet (B8): kortet raden er ført på.
              byggeplassId: true,
              externalCostObjectId: true,
              expenseCategory: { select: { navn: true } },
            },
          },
        },
        orderBy: [{ dato: "asc" }, { createdAt: "asc" }],
      });

      // Ansatt-navn + ansattnummer (org-scopet, som hentTilAttesteringFirma).
      const userIder = Array.from(new Set(sedler.map((s) => s.userId)));
      const brukere = await prisma.user.findMany({
        where: { id: { in: userIder } },
        select: { id: true, name: true, email: true },
      });
      const brukerMap = new Map(brukere.map((b) => [b.id, b]));
      const medlemmer = await prisma.organizationMember.findMany({
        where: { userId: { in: userIder }, organizationId: orgId },
        select: { userId: true, ansattnummer: true },
      });
      const ansattnummerMap = new Map(medlemmer.map((m) => [m.userId, m.ansattnummer]));

      // Kryss-prosjekt: rader kan peke på prosjekt utenfor firmaets egne — samle
      // alle unike projectId og slå opp navn for dem også (ellers «ukjent»).
      const alleProsjektIder = new Set<string>(prosjektIder);
      for (const s of sedler) {
        for (const r of s.timer) if (r.projectId) alleProsjektIder.add(r.projectId);
        for (const r of s.tillegg) if (r.projectId) alleProsjektIder.add(r.projectId);
        for (const r of s.maskiner) alleProsjektIder.add(r.projectId);
        for (const r of s.utlegg) if (r.projectId) alleProsjektIder.add(r.projectId);
      }
      const ekstraIder = Array.from(alleProsjektIder).filter((id) => !prosjektMap.has(id));
      if (ekstraIder.length > 0) {
        const ekstra = await prisma.project.findMany({
          where: { id: { in: ekstraIder } },
          select: { id: true, name: true, projectNumber: true, internalProjectNumber: true, externalProjectNumber: true },
        });
        for (const p of ekstra) prosjektMap.set(p.id, p);
      }
      // FM10: navnet er alltid en streng — null-prosjekt = fravær uten prosjekt.
      // Dagskort-modus punkt 4: en reise uten prosjekt heter «Uten prosjekt», aldri «Fravær».
      const prosjektNavn = (id: string | null, erReise = false): string =>
        id === null
          ? erReise
            ? (input.utenProsjektEtikett ?? UTEN_PROSJEKT_ETIKETT_STANDARD)
            : (input.fravaerEtikett ?? FRAVAER_ETIKETT_STANDARD)
          : (prosjektMap.get(id)?.name ?? "(ukjent)");
      // RETUR 2 (Kenneth 2026-12-10: «kan vi gjøre det valgfritt å vise prosjektnummer, eksternt/internt sd-»):
      // de tre numrene følger raden; kolonnene er av som standard og vises bare når malen velger dem.
      const prosjektNumre = (id: string | null) => {
        const p = id === null ? undefined : prosjektMap.get(id);
        return {
          internProsjektnr: p?.internalProjectNumber ?? null,
          eksternProsjektnr: p?.externalProjectNumber ?? null,
          sitedocNr: p?.projectNumber ?? null,
        };
      };

      // Maskin-navn (kryss-modul → db-maskin). Samme navn-form som dagskortet.
      // utleieEnhet ("time" | "doegn" | null) styrer om en nøstet maskin foldes
      // inn på operatørens timerad (maskin.md § faktureringsenheten). null =
      // ukjent → ALDRI gjettet (byggDetaljRader lar den stå på egen linje).
      // Ordre d2a: oppslaget bor i kortLeser (felles med attesteringens lesere).
      const utstyrOppslag = await hentUtstyrOppslag(
        ctx.prismaMaskin,
        sedler.flatMap((s) => s.maskiner.map((m) => m.vehicleId)),
      );
      const utstyrMap = utstyrOppslag.navn;
      const utleieEnhetMap = utstyrOppslag.utleieEnhet;

      // LAG 2 D2 — oppmøtested- og byggeplass-navn for reise-radenes fra/til-sted.
      // Svak cross-table FK (A.20-mønster): ingen @relation, slås opp via kjerne-
      // klienten, samme batch-mønster som prosjekt/maskin-navnene over.
      const oppmotestedIder = Array.from(
        new Set(
          sedler.flatMap((s) =>
            s.timer
              .flatMap((r) => {
                // O17 pkt 21: til-kontoret i en reise mellom to kontorer slås opp i samme batch.
                const rute = kontorReiseRute(r.reiseRegel);
                return [r.reiseOppmotestedId, rute?.fraKontorId ?? null, rute?.tilKontorId ?? null];
              })
              .filter((id): id is string => id != null),
          ),
        ),
      );
      const oppmotestedMap = new Map<string, string>();
      if (oppmotestedIder.length > 0) {
        const steder = await prisma.oppmotested.findMany({
          where: { id: { in: oppmotestedIder } },
          select: { id: true, navn: true },
        });
        for (const o of steder) oppmotestedMap.set(o.id, o.navn);
      }
      // B8 (tillegg/utlegg på prosjektkortet): byggeplass-navn for ALLE radtyper
      // og sedelens egen (arv når radens er NULL, A.30). Ordre d2a: via kortLeser.
      const byggeplassMap = await hentByggeplassNavn(
        prisma,
        sedler.flatMap((s) => [
          s.byggeplassId,
          ...s.timer.map((r) => r.byggeplassId),
          ...s.maskiner.map((r) => r.byggeplassId),
          ...s.tillegg.map((r) => r.byggeplassId),
          ...s.utlegg.map((r) => r.byggeplassId),
        ]),
      );
      const oppmotestedNavn = (id: string | null): string | null =>
        id == null ? null : (oppmotestedMap.get(id) ?? null);
      const byggeplassNavn = (id: string | null): string | null =>
        id == null ? null : (byggeplassMap.get(id) ?? null);
      // B8: effektiv byggeplass = radens, ellers sedelens (NULL = arv, A.30).
      const effektivByggeplass = (
        s: { byggeplassId: string | null },
        r: { byggeplassId: string | null },
      ): string | null => byggeplassNavn(r.byggeplassId ?? s.byggeplassId);

      // B8: underprosjekt-navn («proAdmId · kortNavn») for alle radtyper, firma-scopet.
      // Ordre d2a: via kortLeser.
      const ecoOppslag = await hentUnderprosjektNavn(
        prisma,
        sedler.flatMap((s) => [
          ...s.timer.map((r) => r.externalCostObjectId),
          ...s.maskiner.map((r) => r.externalCostObjectId),
          ...s.tillegg.map((r) => r.externalCostObjectId),
          ...s.utlegg.map((r) => r.externalCostObjectId),
        ]),
        orgId,
      );
      const ecoMap = new Map(Array.from(ecoOppslag, ([id, e]) => [id, e.navn]));
      const underprosjektNavn = (id: string | null): string | null =>
        id == null ? null : (ecoMap.get(id) ?? null);

      const iso = (d: Date): string => d.toISOString().slice(0, 10);
      const ansatt = (userId: string): string =>
        brukerMap.get(userId)?.name ?? brukerMap.get(userId)?.email ?? "(ukjent)";

      // skalEksporteres-filter i kode: false → timeraden ut av eksporten.
      // Ordre (31): uattestert timerad er også ute (med mindre «Ta med uattesterte»).
      // En attestert maskin på en slik rad havner da i «Maskin på ikke-eksporterbar
      // timerad» — aldri i «uten timerad» (anomali-signalet), og aldri tapt.
      const eksporterbar = (r: {
        lonnsart: { skalEksporteres: boolean } | null;
        attestertStatus: string | null;
      }): boolean =>
        r.lonnsart?.skalEksporteres !== false &&
        (!kunAttesterte || r.attestertStatus === RAD_ATTESTERT);

      // LAG 2 D2 — valider DB-strengen mot det tillatte settet før den types som
      // union (ingen `as unknown as`): ukjent/korrupt verdi faller til null, ærlig.
      const tilEnum = <T extends string>(
        v: string | null,
        gyldige: readonly T[],
      ): T | null => (v != null && (gyldige as readonly string[]).includes(v) ? (v as T) : null);

      // Reisevisning i eksporten (Kenneth 2026-12-16): over terskel fra snapshotet, og reise-lønnsarten en
      // arbeidstid-reise ville fått som reisetid — samme oppslag som registreringen (`reiseManuell.ts`).
      const harArbeidstidReise = sedler.some((s) => s.timer.some((r) => erArbeidstidReise(r)));
      const [reiseSetting, reiseGrenser] = harArbeidstidReise
        ? await Promise.all([
            prisma.organizationSetting.findUnique({ where: { organizationId: orgId }, select: { reiseLonnsartId: true } }),
            prisma.organizationReiseGrense.findMany({ where: { organizationId: orgId }, select: { grenseM: true, lonnsartId: true } }),
          ])
        : [null, []];
      const reiseLonnsartIder = new Set<string>();
      for (const s of sedler) {
        for (const r of s.timer) {
          if (!erArbeidstidReise(r)) continue;
          const id = løsReiseLonnsartId(r.reiseAvstandM, reiseGrenser, reiseSetting?.reiseLonnsartId ?? null);
          if (id) reiseLonnsartIder.add(id);
        }
      }
      const reiseLonnsartMap = new Map(
        (reiseLonnsartIder.size > 0
          ? await ctx.prismaTimer.lonnsart.findMany({
              where: { organizationId: orgId, id: { in: Array.from(reiseLonnsartIder) } },
              select: { id: true, navn: true, type: true, satsEnhet: true },
            })
          : []
        ).map((l) => [l.id, { navn: l.navn, type: l.type, satsEnhet: l.satsEnhet }]),
      );
      const reiseLonnsartFor = (r: { reiseAvstandM: number | null }) => {
        const id = løsReiseLonnsartId(r.reiseAvstandM, reiseGrenser, reiseSetting?.reiseLonnsartId ?? null);
        return id ? (reiseLonnsartMap.get(id) ?? null) : null;
      };

      const timerader = sedler.flatMap((s) =>
        s.timer.filter(eksporterbar).map((r) => {
          // fra/til-sted: `reiseFraTilSted` (K5-orienteringen + O17 kontor ↔ kontor fra ruten).
          const retning = tilEnum(r.reiseRetning, ["ut", "retur"] as const);
          const { fraSted, tilSted } = reiseFraTilSted(
            { reiseRetning: retning, reiseOppmotestedId: r.reiseOppmotestedId, byggeplassId: r.byggeplassId, reiseRegel: r.reiseRegel },
            oppmotestedNavn,
            byggeplassNavn,
          );
          return {
          id: r.id,
          // B127 (Fakturagrunnlag «Poster»): jobben (prosjektkortet) og ansatt-id-en grupperer posten.
          kortId: r.kortId,
          ansattId: s.userId,
          // Runde 65: reise under terskel (ført som arbeidstid). «Hver registrering for seg» slår den sammen
          // med arbeidstiden når «Reise» er slått av i malen.
          arbeidReiseRetning: r.arbeidReiseRetning ?? null,
          reiseOverTerskel: r.erReise || erArbeidstidReise(r) ? reiseOverTerskel(r) : null,
          reiseLonnsart: erArbeidstidReise(r) ? reiseLonnsartFor(r) : null,
          dato: iso(s.dato),
          ansatt: ansatt(s.userId),
          ansattnr: ansattnummerMap.get(s.userId) ?? null,
          prosjekt: prosjektNavn(r.projectId, r.erReise),
          ...prosjektNumre(r.projectId),
          byggeplass: effektivByggeplass(s, r),
          underprosjekt: underprosjektNavn(r.externalCostObjectId),
          lonnsart: r.lonnsart?.navn ?? "(ukjent)",
          lonnsartType: r.lonnsart?.type ?? null,
          satsEnhet: r.lonnsart?.satsEnhet ?? null,
          aktivitet: r.aktivitet?.navn ?? "(ukjent)",
          // T.4 per-rad klokkeslett "HH:MM" (kun timer-rader har det).
          fraTid: r.fraTid,
          tilTid: r.tilTid,
          timer: Number(r.timer),
          beskrivelse: r.beskrivelse,
          // LAG 2 D2 — reise-sporet (K5). erReise er Boolean @default(false) → alltid
          // boolean. De øvrige følger raden slik L2-A/L2-B skrev dem; gamle rader har
          // null (ingen etappe) — vises ærlig, aldri fabrikkert.
          erReise: r.erReise,
          reiseRetning: retning,
          fraSted,
          tilSted,
          reiseAvstandM: r.reiseAvstandM,
          reiseKjoretidMin: r.reiseKjoretidMin,
          reiseKilde: tilEnum(r.reiseKilde, ["matrise", "manuell", "overforing"] as const),
          tidKilde: tilEnum(r.tidKilde, ["stempel", "utledet", "manuell"] as const),
          normStatus: tilEnum(s.normStatus, ["server", "cachet", "ukjent"] as const),
          // T.3: RAD-status (attestertStatus), ikke sedel-status. Lønn spør om
          // raden er attestert; en sedel kan stå "sent" mens enkeltrader er
          // returnert. null → "pending" (Prisma-default).
          radstatus: r.attestertStatus ?? "pending",
          // Ordre 11.12: sedelens status, så rapporten skiller «Sendt»/«Utkast» fra attestert.
          seddelstatus: s.status,
          // Nøsting: maskin-rader ført med DENNE (eksporterbare) timeraden.
          maskiner: s.maskiner
            .filter((m) => m.sheetTimerId === r.id)
            .map((m) => ({
              id: m.id,
              navn: utstyrMap.get(m.vehicleId) ?? m.vehicleId,
              byggeplass: effektivByggeplass(s, m),
              underprosjekt: underprosjektNavn(m.externalCostObjectId),
              // Maskintimer = egen størrelse (attesteringsflaten summerer den
              // separat), egen kolonne i eksporten — aldri i timer-kolonnen.
              timer: Number(m.timer),
              mengde: m.mengde === null ? null : Number(m.mengde),
              enhet: m.enhet,
              radstatus: m.attestertStatus ?? "pending",
              seddelstatus: s.status,
              utleieEnhet: utleieEnhetMap.get(m.vehicleId) ?? null,
            })),
          };
        }),
      );

      // Maskin-linje (felles form for de to «løse» bøttene).
      const maskinLinje = (
        s: (typeof sedler)[number],
        m: (typeof sedler)[number]["maskiner"][number],
      ) => ({
        id: m.id,
        kortId: m.kortId,
        ansattId: s.userId,
        dato: iso(s.dato),
        ansatt: ansatt(s.userId),
        ansattnr: ansattnummerMap.get(s.userId) ?? null,
        prosjekt: prosjektNavn(m.projectId),
        ...prosjektNumre(m.projectId),
        byggeplass: effektivByggeplass(s, m),
        underprosjekt: underprosjektNavn(m.externalCostObjectId),
        navn: utstyrMap.get(m.vehicleId) ?? m.vehicleId,
        timer: Number(m.timer),
        mengde: m.mengde === null ? null : Number(m.mengde),
        enhet: m.enhet,
        radstatus: m.attestertStatus ?? "pending",
        seddelstatus: s.status,
        // Løse maskiner står på egen linje uansett enhet — men KildeMaskin-typen
        // krever feltet, så vi bærer den ekte verdien (aldri brukt til folding her).
        utleieEnhet: utleieEnhetMap.get(m.vehicleId) ?? null,
      });

      // Maskin-klassifisering i to «løse» bøtter (nøstede ligger i timerader):
      //  - på en timerad som ble EKSKLUDERT av skalEksporteres → egen linje.
      //    IKKE «uten timerad»: den bøtta betyr «maskin brukt uten registrert
      //    arbeid» (et anomali-signal noen skal reagere på). Filtrerte-timerad-
      //    maskiner ville drukne signalet. Maskintimene beholdes (fakturerbart —
      //    maskin er ikke en lønnsart).
      //  - uten gyldig sheetTimerId-kobling → ekte «uten timerad».
      const maskinIkkeEksporterbar: ReturnType<typeof maskinLinje>[] = [];
      const maskinUtenTimerad: ReturnType<typeof maskinLinje>[] = [];
      for (const s of sedler) {
        const eksporterbareIder = new Set(
          s.timer.filter(eksporterbar).map((r) => r.id),
        );
        const ekskluderteIder = new Set(
          s.timer.filter((r) => !eksporterbar(r)).map((r) => r.id),
        );
        for (const m of s.maskiner) {
          if (m.sheetTimerId && eksporterbareIder.has(m.sheetTimerId)) continue; // nøstet
          if (m.sheetTimerId && ekskluderteIder.has(m.sheetTimerId)) {
            maskinIkkeEksporterbar.push(maskinLinje(s, m));
          } else {
            maskinUtenTimerad.push(maskinLinje(s, m));
          }
        }
      }

      const tillegg = sedler.flatMap((s) =>
        s.tillegg.map((r) => ({
          id: r.id,
          kortId: r.kortId,
          ansattId: s.userId,
          dato: iso(s.dato),
          ansatt: ansatt(s.userId),
          ansattnr: ansattnummerMap.get(s.userId) ?? null,
          prosjekt: prosjektNavn(r.projectId),
          ...prosjektNumre(r.projectId),
          byggeplass: effektivByggeplass(s, r),
          underprosjekt: underprosjektNavn(r.externalCostObjectId),
          ...(r.projectId === null
            ? { prosjekt: input.utenProsjektEtikett ?? UTEN_PROSJEKT_ETIKETT_STANDARD }
            : {}),
          tillegg: r.tillegg?.navn ?? "(ukjent)",
          antall: Number(r.antall),
          kommentar: r.kommentar,
          // T.3 rad-status (som timerader).
          radstatus: r.attestertStatus ?? "pending",
          seddelstatus: s.status,
        })),
      );

      // Utlegg har ingen rad-status → følger sedelen: bare attestert sedel ("accepted").
      const utlegg = sedler
        .filter((s) => !kunAttesterte || s.status === SEDEL_ATTESTERT)
        .flatMap((s) =>
          s.utlegg.map((r) => ({
            id: r.id,
            kortId: r.kortId,
            ansattId: s.userId,
            dato: iso(s.dato),
            ansatt: ansatt(s.userId),
            ansattnr: ansattnummerMap.get(s.userId) ?? null,
            // RETUR 4 R9: utlegg uten prosjekt står alltid på en reise uten prosjekt (server +
            // CHECK) — linjen heter «Uten prosjekt», aldri «Fravær», og arver ikke sedelens byggeplass.
            prosjekt: prosjektNavn(r.projectId, r.projectId === null),
            ...prosjektNumre(r.projectId),
            byggeplass: r.projectId === null ? null : effektivByggeplass(s, r),
            underprosjekt: underprosjektNavn(r.externalCostObjectId),
            kategori: r.expenseCategory?.navn ?? "(ukjent)",
            belop: r.belop === null ? null : Number(r.belop),
            kommentar: r.kommentar,
            // SheetUtlegg har INGEN rad-status → sedel-status (kolonnen heter
            // «Seddelstatus» på utlegg-arket, ikke «Radstatus» — ulik betydning).
            seddelstatus: s.status,
          })),
        );

      return { timerader, maskinUtenTimerad, maskinIkkeEksporterbar, tillegg, utlegg };
    }),

  /**
   * PDF-eksport (fase 1): dokument-versjon av rapporten — samme innhold som
   * Excel, formatert som et dokument som kan sendes ut av huset. Ny mal på den
   * eksisterende HTML→PDF-motoren (pdf-render-containeren).
   *
   * DATA-GJENBRUK: kaller firmaPeriodeRapport (aggregat, kunEksporterbare) +
   * detaljEksport (detalj) via createCaller — samme raduttrekk som CSV/Excel,
   * ingen fjerde data-vei som kan drive fra hverandre. Overskrifter injiseres
   * oversatt fra klienten (ingen server-i18n). ID-kolonner utelates bevisst.
   *
   * 🔴 BETINGELSE (Kenneth 2026-08-26): to konsumenter tåler createCaller-mønsteret.
   * Dukker en TREDJE opp som trenger samme aggregat/detalj, EKSTRAHER data-
   * byggingen til delte funksjoner — tre call-sites begynner å skjule hvor
   * sannheten bor.
   */
  pdfEksport: protectedProcedure
    .input(
      periodeSchema.extend({
        firmanavn: z.string(),
        filnavn: z.string(),
        footerGenerert: z.string(),
        footerSide: z.string(),
        footerAv: z.string(),
        // Radvalg fra Tilpasset-modalen — hvilke radtyper som skal med (fase 2).
        // Utelatt/tom → alle fire (samme som de direkte format-knappene = full).
        // (Ordre (31): radutvalget attestert/alle bæres av taMedUattesterte.)
        radTyper: z
          .array(z.enum(["timer", "maskin", "tillegg", "utlegg"]))
          .min(1)
          .optional(),
        // Fase 4 (config v2). Utelatt → v1-default: intern · ingen · auto · ingen topptekst.
        mottaker: z.enum(["intern", "ekstern"]).optional(),
        gruppering: z.enum(["ingen", "ansatt", "prosjekt"]).optional(),
        orientering: z.enum(["auto", "staaende", "liggende"]).optional(),
        // B127/B128 (configVersion 5): fakturagrunnlagets oppsett og visningen av ansatt. Gjelder mottaker
        // «ekstern»; utelatt oppsett = «poster». `fakturaTekster` er de oversatte strengene for postene.
        oppsett: z.enum(FAKTURA_OPPSETT).optional(),
        ansattVisning: z.enum(["navn", "nummer"]).optional(),
        fakturaTekster: z
          .object({
            dokumentTittel: z.string(), periode: z.string(), prosjekt: z.string(), alle: z.string(),
            detteFaktureres: z.string(), jobber: z.string(), kategori: z.string(), mengde: z.string(),
            katLonnsart: z.string(), katMaskin: z.string(), katTillegg: z.string(), katUtlegg: z.string(),
            enhetTimer: z.string(), enhetKr: z.string(), kolDato: z.string(), kolAnsatt: z.string(),
            kolUnderprosjekt: z.string(), kolAktivitetMaskin: z.string(), kolFraTil: z.string(),
            kolMaskintimer: z.string(), kolUtlegg: z.string(), kolBeskrivelse: z.string(), sum: z.string(),
            arbeider: z.string(),
          })
          .optional(),
        // Del (b) (Kenneth 2026-12-11 «Ja til begge»): intern mottaker får Detaljer som Poster. Oversatte
        // overskrifter pr. kolonne-id og maler med {navn}/{status}/{timer}. Utelatt (eldre klient) → Detaljer.
        posterTekster: z
          .object({
            overskrifter: z.record(z.string(), z.string()),
            /** Runde 65: avsnittets overskrift i PDF-en (oppsettets navn). Utelatt (eldre klient) → «Detaljer». */
            avsnitt: z.string().optional(),
            subtotal: z.string(),
            totalsum: z.string(),
            herav: z.string(),
            statusBlandet: z.string(),
          })
          .optional(),
        // Oppsett «Linjer» (C, ordre 2026-12-12): tekstene api trenger for å bygge linjene (ingen server-i18n).
        // `celleTekster` er kartet `detaljCelleVerdi` oversettes med (`detaljCelleNokler` i shared).
        linjerTekster: z
          .object({
            overskrifter: z.record(z.string(), z.string()),
            celleTekster: z.record(z.string(), z.string()),
            /** Runde 65: avsnittets overskrift i PDF-en (oppsettets navn). Utelatt (eldre klient) → «Detaljer». */
            avsnitt: z.string().optional(),
            sumKategori: z.string(),
            kategori: z.string(),
            mengde: z.string(),
            katLonnsart: z.string(),
            katMaskin: z.string(),
            katTillegg: z.string(),
            katUtlegg: z.string(),
            enhetTimer: z.string(),
            enhetKr: z.string(),
            arbeider: z.string(),
            /** Dagssum (Kenneth 2026-12-16): «Sum {dato}: {timer} t». Utelatt (eldre klient) → ingen sumlinje. */
            dagssum: z.string().optional(),
          })
          .optional(),
        /** «Linjer»: dagssum under dager med flere linjer. Utelatt = på (`dagssumPaa`). */
        dagssum: z.boolean().optional(),
        /** Kundens postform: `false` = uten «Fra–til» (Kenneth 2026-12-16). Utelatt = med. */
        fraTil: z.boolean().optional(),
        /** Reisevisning (Kenneth 2026-12-16): «Som registrert» (utelatt) / «I arbeidstiden» / «Eget tillegg». */
        reiseVisning: z.enum(REISE_VISNINGER).optional(),
        // Rå topptekst-linjer med flettefelt {firma}/{periode}/{prosjekt} — flettes
        // server-side fra rapportfilteret (én sannhet). Tom/utelatt → standard firmatopp.
        topptekstLinjer: z.array(z.string()).optional(),
        // configVersion 3: malens valgte kolonner + rekkefølge (kanoniske nøkler).
        // Tom/utelatt → dagens dynamiske sett. Ekstern-regelen håndheves i pdf-pakken.
        kolonner: z
          .array(
            z.enum([
              "dato", "ansatt", "ansattnr", "prosjekt",
              // RETUR 2: de tre valgfrie nummerkolonnene (speiler PROSJEKTNUMMER_KOLONNER).
              "prosjektnummer", "eksterntProsjektnr", "sitedocNr",
              "byggeplass", "underprosjekt",
              "type", "betegnelse",
              // LAG 2 D2 — speiler TIMER_KOL_KEYS (@sitedoc/shared). PDF ignorerer
              // reise-nøkler den ikke rendrer; enumet må godta hele kol-settet så
              // malens valgte kolonner round-tripper.
              "lonnsartType", "satsEnhet",
              "aktivitet", "fraTid", "tilTid", "timer", "maskintimer", "antall",
              "belop", "mengde", "enhet",
              "reise", "retning", "fraSted", "tilSted", "avstandKm", "kjoretidMin",
              "reiseKilde", "tidKilde", "normStatus",
              "beskrivelse", "status",
            ]),
          )
          .optional(),
        ...eksportUtvalgSchema,
        tekster: teksterSchema,
      }),
    )
    .query(async ({ ctx, input }) => {
      if (!ctx.userId) throw new TRPCError({ code: "UNAUTHORIZED" });
      const orgId = await verifiserFirmaAdmin(ctx.userId, input.organizationId);
      await krevTimerAktivert(orgId);

      const filtre = {
        organizationId: input.organizationId,
        fra: input.fra,
        til: input.til,
        prosjektId: input.prosjektId,
        ansattId: input.ansattId,
        // Ordre 11.12 (Kenneth: «ja, bare attesterte til kunden»): mottaker ekstern får bare
        // attesterte rader, uansett krysset. Intern følger krysset.
        taMedUattesterte: input.mottaker === "ekstern" ? false : input.taMedUattesterte,
      };
      const caller = rapportRouter.createCaller(ctx);
      const aggregat = await caller.firmaPeriodeRapport({ ...filtre, kunEksporterbare: true });
      // Reisevisningen gjelder alle oppsett og begge mottakere; «Som registrert» (utelatt) gir dataene urørt.
      const detalj = medReiseVisning(await caller.detaljEksport(filtre), input.reiseVisning);

      const prosjektFilter = input.prosjektId
        ? (aggregat.prosjekter.find((p) => p.id === input.prosjektId)?.navn ?? null)
        : null;
      const ansattFilter = input.ansattId
        ? (aggregat.ansatte.find((a) => a.userId === input.ansattId)?.navn ??
            aggregat.ansatte.find((a) => a.userId === input.ansattId)?.email ??
            null)
        : null;

      // Ett kronologisk radsett med Type-kolonne (fase 2), filtrert på radvalget.
      // SAMME @sitedoc/shared-bygger som Excel-arket → identisk radsett/rekkefølge.
      // Grupperingen (fase 4) PAKKER radsettet — rører det aldri (designlås 2).
      // ID-feltet slippes her (aldri i PDF — koblingsnøkkel for DB).
      const valgteRadTyper: readonly DetaljRadType[] = input.radTyper ?? ALLE_RADTYPER;
      const mottaker = input.mottaker ?? "intern";
      const gruppering: Gruppering = input.gruppering ?? "ingen";
      const flateRader = byggDetaljRader(detalj, valgteRadTyper);
      // Ordre (34): ingen rader i utvalget (typisk: ingen attesterte i perioden) gir et
      // svar klienten viser som melding — aldri en PDF som bare sier «ingen data».
      if (flateRader.length === 0) return { tomtUtvalg: true as const };
      const grupper = grupperDetaljRader(flateRader, gruppering).map((g) => ({
        overskrift: g.overskrift,
        subtotal: g.subtotal,
        rader: g.rader.map((r) => ({
          type: r.type,
          nivaa: r.nivaa,
          dato: r.dato,
          ansatt: r.ansatt,
          ansattnr: r.ansattnr,
          prosjekt: r.prosjekt,
          internProsjektnr: r.internProsjektnr,
          eksternProsjektnr: r.eksternProsjektnr,
          sitedocNr: r.sitedocNr,
          byggeplass: r.byggeplass,
          underprosjekt: r.underprosjekt,
          betegnelse: r.betegnelse,
          aktivitet: r.aktivitet,
          fraTid: r.fraTid,
          tilTid: r.tilTid,
          timer: r.timer,
          maskintimer: r.maskintimer,
          antall: r.antall,
          belop: r.belop,
          mengde: r.mengde,
          enhet: r.enhet,
          beskrivelse: r.beskrivelse,
          status: r.status,
          maskinMerke: r.maskinMerke,
          maskinnavn: r.maskinnavn,
        })),
      }));

      // Format=auto (designlås 3): liggende når beskrivelse-kolonnen faktisk er med
      // i PDF (noen valgt rad har beskrivelse), ellers stående. Eksplisitt valg låser.
      const beskrivelseMed = flateRader.some(
        (r) => r.beskrivelse !== null && r.beskrivelse !== "",
      );
      const orientering = input.orientering ?? "auto";
      const liggende =
        orientering === "liggende" || (orientering === "auto" && beskrivelseMed);

      // Topptekst (designlås 4): flett {firma}/{periode}/{prosjekt} fra filteret.
      // Appen spør aldri om noe den vet — det variable kommer fra rapportfilteret.
      const flettefelt: Record<string, string> = {
        "{firma}": input.firmanavn,
        "{periode}": `${input.fra}–${input.til}`,
        "{prosjekt}": prosjektFilter ?? input.tekster.alle,
      };
      const topptekstLinjer = (input.topptekstLinjer ?? [])
        .map((l) => l.replace(/\{firma\}|\{periode\}|\{prosjekt\}/g, (m) => flettefelt[m] ?? m))
        .filter((l) => l.trim().length > 0);

      // B127 A «Poster»: fakturagrunnlaget (mottaker ekstern) er én post pr. ansatt, dag og jobb.
      // Full eksport og Lønnsgrunnlag (intern) går videre til dagens rader under.
      const stil0 = "font-family:Arial,Helvetica,sans-serif;font-size:7px;color:#6b7280";
      if (brukerFakturaPoster({ mottaker, oppsett: input.oppsett }) && input.fakturaTekster) {
        const g = byggFakturaPoster(detalj, { radTyper: valgteRadTyper });
        const html = byggFakturagrunnlagHtml(
          {
            firmanavn: input.firmanavn,
            fra: input.fra,
            til: input.til,
            prosjektFilter,
            topptekstLinjer,
            ansattSomNummer: input.ansattVisning === "nummer",
            fraTil: input.fraTil,
            lonnsarter: g.lonnsarter,
            tillegg: g.tillegg,
            harUtlegg: g.harUtlegg,
            harMaskin: g.harMaskin,
            detteFaktureres: g.detteFaktureres,
            prosjekter: g.prosjekter,
            totalt: g.totalt,
          },
          input.fakturaTekster,
        );
        const header = `<div style="width:100%;box-sizing:border-box;padding:0 16mm;${stil0};text-align:right">${esc(input.firmanavn)} · ${esc(input.fra)}–${esc(input.til)}</div>`;
        const footer = `<div style="width:100%;box-sizing:border-box;padding:0 16mm;${stil0};display:flex;justify-content:space-between"><span>${esc(input.footerGenerert)}</span><span>${esc(input.footerSide)} <span class="pageNumber"></span> ${esc(input.footerAv)} <span class="totalPages"></span></span></div>`;
        // Postene har mange tallkolonner: liggende med mindre malen sier stående.
        const { pdf } = await renderPdfViaContainer(html, header, footer, orientering !== "staaende");
        return { tomtUtvalg: false as const, pdf: pdf.toString("base64"), filnavn: input.filnavn };
      }

      // Del (b): intern mottaker får Detaljer som Poster — samme tabell som skjermen og Excel-arket «Poster».
      // Oppsett «Linjer» (C, ordre 2026-12-12): begge mottakere får linjene — samme tabell som skjermen og
      // Excel-arket «Linjer»/«Fakturagrunnlag» (`byggLinjerTabell`).
      let poster: TimerRapportPoster | undefined;
      const pt = input.posterTekster;
      const lt = brukerLinjer({ oppsett: input.oppsett }) ? input.linjerTekster : undefined;
      const sumTekst = (navn: string | null) => (navn ? pt!.subtotal.replace("{navn}", navn) : pt!.totalsum);
      const ansattSomNummer = mottaker === "ekstern" && input.ansattVisning === "nummer";
      let tabell: PosterTabell | undefined;
      let kategoriSum: TimerRapportPoster["kategoriSum"];
      if (pt && lt) {
        const dagMal = lt.dagssum;
        const lin = byggLinjerTabell(detalj, {
          radTyper: valgteRadTyper,
          mottaker,
          gruppering,
          valgteKolonner: input.kolonner,
          t: oversettFraKart(lt.celleTekster),
          ansattTekst: ansattSomNummer ? (_navn, nr) => lt.arbeider.replace("{n}", String(nr)) : undefined,
          sumTekst,
          dagssumTekst:
            dagMal && dagssumPaa(input.dagssum)
              ? (dato, timer) => dagMal.replace("{dato}", dagssumDato(dato)).replace("{timer}", tallICelle("timer", timer, "nb"))
              : undefined,
        });
        tabell = lin;
        const katNavn = { lonnsart: lt.katLonnsart, maskin: lt.katMaskin, tillegg: lt.katTillegg, utlegg: lt.katUtlegg };
        const rader = kategoriSumRader(lin.kategoriSum).map((k) => ({
          kategori: katNavn[k.kategori],
          navn: k.navn,
          verdi:
            k.enhet === "timer"
              ? `${tallICelle("timer", k.verdi, "nb")} ${lt.enhetTimer}`
              : k.enhet === "kr"
                ? `${tallICelle("belop", k.verdi, "nb")} ${lt.enhetKr}`
                : tallICelle("antall", k.verdi, "nb"),
        }));
        if (rader.length > 0) kategoriSum = { overskrift: lt.sumKategori, kolKategori: lt.kategori, kolMengde: lt.mengde, rader };
      } else if (mottaker === "intern" && pt) {
        tabell = internPosterTabell(detalj, {
          radTyper: valgteRadTyper,
          gruppering,
          valgteKolonner: input.kolonner,
          sumTekst,
        });
      }
      if (tabell && pt) {
        const medStatus = mottaker === "intern" && filtre.taMedUattesterte === true;
        const etikett = (s: string) => input.tekster.statusEtiketter[s] ?? s;
        poster = {
          kategoriSum,
          avsnitt: lt ? lt.avsnitt : pt.avsnitt,
          kolonner: tabell.kolonner.map((k) => ({
            overskrift:
              k.art === "lonnsart" || k.art === "tillegg"
                ? k.navn
                : k.art === "linje"
                  ? (lt?.overskrifter[k.kol] ?? k.kol)
                  : (pt.overskrifter[k.id] ?? k.id),
            num: erPosterTall(k),
          })),
          aktivitetKolonne: tabell.kolonner.findIndex((k) => k.id === "aktivitetMaskin"),
          statusOverskrift: medStatus ? input.tekster.kolStatus : undefined,
          rader: tabell.rader.map((r) => {
            if (r.art === "gruppe") return r;
            const celler = r.celler.map((c, i) => posterCelleTekst(tabell!.kolonner[i]!, c, "nb"));
            if (r.art === "post") {
              const navn = etikett(r.status);
              return { art: r.art, celler, sistIPost: r.sistIPost, status: medStatus ? (erBlandetStatus(r) ? pt.statusBlandet.replace("{status}", navn) : navn) : undefined };
            }
            if (r.art === "under") {
              return { art: r.art, celler, sistIPost: r.sistIPost, status: medStatus && r.egetMerke ? etikett(r.status) : undefined };
            }
            const herav = medStatus && r.ikkeAttestertTimer > 0 ? pt.herav.replace("{timer}", tallICelle("timer", r.ikkeAttestertTimer, "nb")) : undefined;
            return { art: r.art, celler, herav };
          }),
        };
      }

      const arbeiderNr =
        lt && ansattSomNummer
          ? new Map(byggFakturaPoster(detalj, { radTyper: valgteRadTyper }).prosjekter.flatMap((x) => x.poster).map((p) => [p.ansattNavn, p.ansattNummer]))
          : null;
      const data: TimerRapportData = {
        poster,
        firmanavn: input.firmanavn,
        fra: input.fra,
        til: input.til,
        prosjektFilter,
        ansattFilter,
        mottaker,
        // Ordre 11.12: med «Ta med uattesterte» og mottaker intern står «Status» i Detaljer.
        valgteKolonner: input.kolonner && input.kolonner.length > 0 ? medMaskintimerIntern(kolonnerMedStatus(input.kolonner, mottaker, filtre.taMedUattesterte === true), mottaker) : input.kolonner,
        // Bredde-vekt pr. kolonne (flateparitet): PDF importerer bevisst ikke
        // @sitedoc/shared, så den delte bredde-intensjonen sendes inn som data.
        // ORDRE (36): sendes ordrett — vekt 0 = kort kolonne (nowrap), ellers tekst.
        kolBredder: TIMER_KOL_BREDDE,
        topptekstLinjer,
        ansatte: aggregat.ansatte.map((a) => ({
          // B128 med «Linjer»: kunden ser «Arbeider n» også i sammendraget, ikke navnet.
          navn: arbeiderNr ? lt!.arbeider.replace("{n}", String(arbeiderNr.get(a.navn ?? a.email) ?? "")) : (a.navn ?? a.email),
          ansattnr: a.ansattnummer,
          totalTimer: a.totalTimer,
          maskintimer: a.maskintimer,
          antallSedler: a.antallSedler,
          sistRegistrert: a.sistRegistrert
            ? a.sistRegistrert.toISOString().slice(0, 10)
            : null,
          kladd: a.statusFordeling.kladd,
          sent: a.statusFordeling.sent,
          attestert: a.statusFordeling.attestert,
        })),
        grupper,
      };

      const html = byggTimerRapportHtml(data, input.tekster);

      // Margin-header (alle sider, kan ikke slås av per side): firmanavn +
      // periode så flersides-dokument er identifiserbart. Footer: generert-
      // stempel + Chromium-injiserte sidetall. Inline-stilt (margin arver ingen CSS).
      const stil = "font-family:Arial,Helvetica,sans-serif;font-size:7px;color:#6b7280";
      const header = `<div style="width:100%;box-sizing:border-box;padding:0 16mm;${stil};text-align:right">${esc(input.firmanavn)} · ${esc(input.fra)}–${esc(input.til)}</div>`;
      const footer = `<div style="width:100%;box-sizing:border-box;padding:0 16mm;${stil};display:flex;justify-content:space-between"><span>${esc(input.footerGenerert)}</span><span>${esc(input.footerSide)} <span class="pageNumber"></span> ${esc(input.footerAv)} <span class="totalPages"></span></span></div>`;

      const { pdf } = await renderPdfViaContainer(html, header, footer, liggende);
      return { tomtUtvalg: false as const, pdf: pdf.toString("base64"), filnavn: input.filnavn };
    }),

  /**
   * Liste over firmaets prosjekter med eksisterende timer-data.
   * Brukes til prosjekt-filter-dropdown i rapport-UI.
   */
  hentFirmaProsjekterMedTimer: protectedProcedure
    .input(z.object({ organizationId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      if (!ctx.userId) throw new TRPCError({ code: "UNAUTHORIZED" });
      const orgId = await verifiserFirmaAdmin(ctx.userId, input.organizationId);

      const prosjekter = await prisma.project.findMany({
        where: { primaryOrganizationId: orgId },
        select: { id: true, name: true, projectNumber: true },
        orderBy: { name: "asc" },
      });
      if (prosjekter.length === 0) return [];

      const prosjektIder = prosjekter.map((p) => p.id);
      // T.1 (2026-05-11): DailySheet har ikke projectId — bruk SheetTimer.
      const medTimer = await ctx.prismaTimer.sheetTimer.groupBy({
        by: ["projectId"],
        where: { projectId: { in: prosjektIder }, ...IKKE_ERSTATTET },
        _count: { _all: true },
      });
      const prosjektIdSett = new Set(medTimer.map((m) => m.projectId));

      return prosjekter
        .filter((p) => prosjektIdSett.has(p.id))
        .map((p) => ({
          id: p.id,
          navn: p.name,
          nummer: p.projectNumber,
        }));
    }),

  /**
   * Liste over ansatte i firmaet med registrerte timer.
   * Brukes til ansatt-filter-dropdown.
   */
  hentFirmaAnsatteMedTimer: protectedProcedure
    .input(z.object({ organizationId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      if (!ctx.userId) throw new TRPCError({ code: "UNAUTHORIZED" });
      const orgId = await verifiserFirmaAdmin(ctx.userId, input.organizationId);

      const prosjekter = await prisma.project.findMany({
        where: { primaryOrganizationId: orgId },
        select: { id: true },
      });
      const prosjektIder = prosjekter.map((p) => p.id);
      if (prosjektIder.length === 0) return [];

      // T.1 (2026-05-11): DailySheet har ikke projectId — filtrer via SheetTimer.
      const sedler = await ctx.prismaTimer.dailySheet.groupBy({
        by: ["userId"],
        // Kort-id-spec § 11.4: ansatt med bare fravær uten prosjekt kommer også med.
        where: sedelUtvalgRapport(orgId, prosjektIder, undefined),
        _count: { _all: true },
      });
      const userIder = sedler.map((s) => s.userId);
      if (userIder.length === 0) return [];

      const brukere = await prisma.user.findMany({
        where: { id: { in: userIder } },
        select: { id: true, name: true, email: true },
        orderBy: { name: "asc" },
      });
      // Navn og e-post deles på tvers av firma (kontaktinfo); ansattnummer er
      // firmaets interne lønnsnøkkel og hentes kun fra eget firma.
      const medlemmer = await prisma.organizationMember.findMany({
        where: { userId: { in: userIder }, organizationId: orgId },
        select: { userId: true, ansattnummer: true },
      });
      const ansattnummerMap = new Map(medlemmer.map((m) => [m.userId, m.ansattnummer]));
      return brukere.map((b) => ({
        ...b,
        ansattnummer: ansattnummerMap.get(b.id) ?? null,
      }));
    }),
});

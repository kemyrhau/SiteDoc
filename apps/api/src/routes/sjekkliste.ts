import { z } from "zod";
import type { Prisma } from "@sitedoc/db";
import { finnHmsGruppe } from "../services/hmsGruppe";
import { krevOmradeVedOmradeOmfang } from "./lokasjon-omfang";
import { byggEndringsloggInnslag, skrivEndringslogg } from "../services/endringslogg";
import { byggeplassFilterDirekte } from "../services/byggeplassFilter";
import { frysGrenseSnapshots } from "../services/grenseLagring";
import { kollisjonsmerge, type Kollisjon } from "../services/kollisjonsmerge";
import { beregnVedleggSletting, etterkommerePrFelt, beregnKopiRydding, beregnUrlPatchRydding, slettBilderader, slettKopiBilderader, slettVedleggFiler, byggReferansesjekk } from "../services/vedleggSletting";
import { router, protectedProcedure } from "../trpc/trpc";
import { documentStatusSchema } from "@sitedoc/shared";
import { isValidStatusTransition, statusKreverBegrunnelse } from "@sitedoc/shared";
import { grenseNaadd } from "@sitedoc/shared";
import { erRaaUploadsUrl } from "@sitedoc/shared";
import { beregnSkyggeFakta, hentPosisjonsLedd, hentFlytMedlemmer, beregnRuting, avledetStatus } from "../services/flytFakta";
import { koblePunktTilSjekkliste } from "../services/kontrollplanKobling";
import {
  verifiserTegningIProsjekt,
  verifiserByggeplassIProsjekt,
  verifiserOmradeIProsjekt,
} from "../services/tegningVakt";
import { velgTaskByggeplass, hentTegningensByggeplassId } from "../services/taskByggeplass";
import { TRPCError } from "@trpc/server";
import { nokkelFeil } from "../trpc/feilformat";
import { signerBilder, signerDataRad, signerDataRader, avvisForgiftetVedleggIData } from "../utils/vedleggSignering";
import { berikMedMetadata } from "../services/dokumentMetadata";
import { medNummerRetry } from "../utils/nummerRetry";
import { utledBestillerUtforer } from "../utils/utledFaggruppe";
import {
  byggTilgangsFilter,
  verifiserFaggruppeTilhorighet,
  verifiserPunktFlytTilgang,
  verifiserDokumentTilgang,
  verifiserRetningsrett,
  byggFlytBruker,
  verifiserHmsHandling,
  verifiserProsjektmedlem,
  verifiserProsjektIkkeFrosset,
  hentBrukersOpprettFlytMedlemskap,
  hentBrukerTillatelser,
  hentBrukerProsjektTilgang,
  finnBrukersBoks,
  kanByttFlyt,
  aktivtMedlemWhere,
  aktivtProsjektmedlemWhere,
} from "../trpc/tilgangskontroll";
import { sendDokumentVarsling, hentMottakerEposter } from "../services/epost";
import { IKKE_SLETTET } from "../utils/softDelete";
import { erStandaloneProsjekt } from "../utils/prosjektGrense";
import { oversettFritekst } from "../services/oversettelse-service";
import { byggTransferSnapshot } from "../services/transfer-snapshot";
import { medOmdirigeringsNotat, sikreAktivMottaker, sikreHmsMottakere } from "../services/prosjektmedlemskap";
import { verifiserRundeIkkeLaast, harÅpenRundeMedSignatur } from "../services/signaturliste";
import { hentVaerHourly } from "../services/vaer";
import { resolverVentendeVaer, vaerFeltIder } from "../services/vaer-finalisering";
import { settUrlPaaVedlegg, finnVedleggFilnavn } from "../services/vedleggUrl";
import { TERMINALE_DOKUMENTSTATUSER, vedleggEndret } from "@sitedoc/shared";

// Felttyper der verdi er fritekst som skal oversettes
const FRITEKST_TYPER = new Set(["text_field"]);

// ---------- Dedikert HMS-løp (D1/D2) ----------

/**
 * Send HMS-varsel via delt e-postmekanikk (`sendDokumentVarsling`/
 * `hentMottakerEposter`). Brann-og-glem — kaster aldri (varsling skal ikke
 * blokkere handlingen).
 */
async function sendHmsVarsel(
  prisma: Parameters<typeof hentMottakerEposter>[0],
  opts: {
    dokumentId: string;
    tittel: string | null;
    nummer: number | null;
    prefix: string | null;
    projectId: string;
    prosjektNavn: string;
    avsenderId: string;
    recipientUserId?: string | null;
    recipientGroupId?: string | null;
    kommentar?: string;
  },
): Promise<void> {
  const eposter = await hentMottakerEposter(prisma, {
    recipientUserId: opts.recipientUserId ?? undefined,
    recipientGroupId: opts.recipientGroupId ?? undefined,
    ekskluderUserId: opts.avsenderId,
  });
  if (eposter.length === 0) return;
  const avsender = await prisma.user.findUnique({
    where: { id: opts.avsenderId },
    select: { name: true },
  });
  const nummer =
    opts.prefix && opts.nummer
      ? `${opts.prefix}-${String(opts.nummer).padStart(3, "0")}`
      : undefined;
  void sendDokumentVarsling({
    til: eposter,
    dokumentType: "sjekkliste",
    dokumentTittel: opts.tittel ?? "Uten tittel",
    dokumentNummer: nummer,
    prosjektNavn: opts.prosjektNavn,
    prosjektId: opts.projectId,
    dokumentId: opts.dokumentId,
    avsenderNavn: avsender?.name ?? "Ukjent",
    kommentar: opts.kommentar,
    erVideresending: false,
  });
}

/**
 * Hent HMS-sjekklisten med feltene HMS-mutasjonene trenger, og verifiser at
 * dokumentet faktisk er HMS (`domain="hms"`) — ellers hører det hjemme i den
 * generelle statusmaskinen (`endreStatus`), ikke i HMS-løpet.
 */
async function hentHmsSjekkliste(
  prisma: Parameters<typeof hentMottakerEposter>[0],
  id: string,
) {
  const sjekkliste = await prisma.checklist.findUniqueOrThrow({
    where: { id },
    select: {
      id: true,
      status: true,
      title: true,
      number: true,
      bestillerUserId: true,
      recipientGroupId: true,
      dokumentflytId: true,
      aktivPosisjon: true,
      template: {
        select: {
          domain: true,
          projectId: true,
          prefix: true,
          project: { select: { name: true } },
        },
      },
    },
  });
  if (sjekkliste.template.domain !== "hms") {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Dette er ikke et HMS-dokument",
    });
  }
  return sjekkliste;
}

/**
 * Delt leser for detalj-visning av én sjekkliste. `hentMedId` (online-visning) og
 * `hentForOffline` (offline forhånds-nedlasting, fase 2 2026-10-03) deler ÉN include
 * + tilgangssjekk + signering her, så de ikke kan drifte fra hverandre.
 *
 * 🔴 ENESTE forskjell: `stemplLest`. `hentMedId` stempler `lestAvMottakerVed` når
 * mottakeren åpner (uendret atferd). `hentForOffline` gjør det IKKE — forhånds-nedlasting
 * skal ALDRI endre lesekvitteringens betydning (brukeren har ikke sett dokumentet).
 */
async function lesSjekklisteMedId(
  prisma: Parameters<typeof hentMottakerEposter>[0],
  userId: string,
  id: string,
  stemplLest: boolean,
) {
  const sjekkliste = await prisma.checklist.findUniqueOrThrow({
    where: { id },
    include: {
      template: { include: { objects: { orderBy: { sortOrder: "asc" } }, project: { select: { sourceLanguage: true } } } },
      bestillerFaggruppe: true,
      utforerFaggruppe: true,
      bestiller: true,
      recipientGroup: { select: { id: true, name: true } },
      byggeplass: { select: { id: true, name: true } },
      drawing: { select: { id: true, name: true, drawingNumber: true, fileUrl: true, imageWidth: true, imageHeight: true } },
      // Steg 2b (2026-09-23): områdenavn+type for lokasjonsvisning når lokasjonOmfang="omrade".
      // Additiv lese-utvidelse — omradeId (skalar) fulgte alt med; navnet krevde relasjonen.
      omrade: { select: { id: true, navn: true, type: true } },
      images: { orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }] },
      transfers: {
        include: {
          sender: { select: { id: true, name: true } },
          recipientUser: { select: { id: true, name: true } },
          recipientGroup: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: "asc" },
      },
      changeLog: {
        include: { user: { select: { id: true, name: true, email: true } } },
        orderBy: { createdAt: "desc" },
      },
    },
  });

  // Tilgangssjekk — hent projectId, domain og hmsSynlighet fra malen.
  // hmsSynlighet sendes inn slik at "apen" HMS-dokumenter er lesbare for alle
  // prosjektmedlemmer (lesing — mutations beholder streng tilgang).
  await verifiserDokumentTilgang(
    userId,
    sjekkliste.template.projectId,
    sjekkliste.bestillerFaggruppeId,
    sjekkliste.utforerFaggruppeId,
    sjekkliste.template.domain,
    sjekkliste.id,
    "checklist",
    sjekkliste.template.hmsSynlighet,
  );

  // Sett lestAvMottakerVed når mottaker åpner mens status er «sent» — KUN på
  // ekte visning (hentMedId), aldri på forhånds-nedlasting.
  if (
    stemplLest &&
    sjekkliste.status === "sent" &&
    sjekkliste.recipientUserId === userId &&
    !sjekkliste.lestAvMottakerVed
  ) {
    await prisma.checklist.update({
      where: { id: sjekkliste.id },
      data: { lestAvMottakerVed: new Date() },
    });
    sjekkliste.lestAvMottakerVed = new Date();
  }

  // S1 Fase 1b: signér vedlegg-URL i data + images-relasjonen ved emisjon.
  return { ...signerDataRad(sjekkliste), images: signerBilder(sjekkliste.images) };
}

export const sjekklisteRouter = router({
  // Hent alle sjekklister for et prosjekt (via mal)
  hentForProsjekt: protectedProcedure
    .input(
      z.object({
        projectId: z.string().uuid(),
        status: documentStatusSchema.optional(),
        byggeplassId: z.string().uuid().optional(),
        // Hvis utelatt: ekskluder HMS-dokumenter (de vises på egen HMS-side).
        // Eksplisitt verdi filtrerer på det domenet.
        domain: z.enum(["bygg", "hms", "kvalitet"]).optional(),
      }),
    )
    .query(async ({ ctx, input }) => {
      const tilgangsFilter = await byggTilgangsFilter(ctx.userId, input.projectId);
      const templateDomainFilter = input.domain
        ? { domain: input.domain }
        : { domain: { not: "hms" } };

      const sjekklister = await ctx.prisma.checklist.findMany({
        where: {
          ...IKKE_SLETTET,
          template: { projectId: input.projectId, ...templateDomainFilter },
          ...(input.status ? { status: input.status } : {}),
          // Byggeplass-tilhørighet (mykt), regel i byggeplassFilter.ts.
          ...(byggeplassFilterDirekte(input.byggeplassId) ?? {}),
          ...(tilgangsFilter ?? {}),
        },
        include: {
          // parentId: M-pakke B-3 — signaturtelling følger betinget synlighet (erObjektSynlig).
          template: { include: { objects: { select: { id: true, label: true, type: true, config: true, parentId: true } } } },
          bestillerFaggruppe: true,
          utforerFaggruppe: true,
          bestiller: true,
          byggeplass: { select: { id: true, name: true, number: true } },
          drawing: { select: { id: true, name: true, floor: true } },
          // B-1 (metadata-spec): område for kolonne/filter i listene (web + mobil).
          omrade: { select: { id: true, navn: true, type: true } },
          recipientUser: { select: { id: true, name: true } },
          recipientGroup: { select: { id: true, name: true } },
          dokumentflyt: {
            select: {
              id: true,
              name: true,
              medlemmer: {
                where: aktivtMedlemWhere,
                select: {
                  id: true,
                  rolle: true,
                  steg: true,
                  // Fase 4 output-plumbing (read-only): posisjons-felt klienten trenger for
                  // byggPosisjonsLedd + ansvarsmerke-avledning + harBallenPosisjon.
                  klassifisering: true,
                  kanTerminereUtenBall: true,
                  erHovedansvarlig: true,
                  faggruppe: { select: { id: true, name: true } },
                  projectMember: { include: { user: { select: { id: true, name: true } } } },
                  group: { select: { id: true, name: true } },
                },
                orderBy: { steg: "asc" },
              },
            },
          },
          // Ramme 4 (videresend synlig konsekvens): siste overføring, slik at
          // mottakerens rad kan vise «hvem sendte + hvorfor», ikke bare et nytt dokument.
          // READ-ONLY select-utvidelse — ingen ny prosedyre/signatur/tilgangssjekk. take:1
          // gjør dette til ÉN batchet relasjons-spørring (ikke N+1). Feltene finnes allerede
          // på DocumentTransfer (senderRolle/senderEnterpriseName er snapshot) — ingen schema-endring.
          transfers: {
            take: 1,
            orderBy: { createdAt: "desc" },
            select: {
              senderId: true,
              comment: true,
              createdAt: true,
              senderRolle: true,
              senderEnterpriseName: true,
              sender: { select: { id: true, name: true } },
            },
          },
          _count: { select: { images: true, transfers: true } },
          // Kontrollplan-kobling: klienten skiller «hører til kontrollplanen» fra
          // «kommer i tillegg» via denne relasjonen (ingen nytt felt — relasjonen finnes).
          kontrollplanPunkt: { select: { id: true } },
        },
        orderBy: { updatedAt: "desc" },
      });
      // M-pakke (B-2/B-3/B-4): sendt/godkjent/lukket, sist utfylt av, signaturstatus.
      const beriket = await berikMedMetadata(ctx.prisma, "checklist", sjekklister);
      // S1 Fase 1b: signér vedlegg-URL i data ved emisjon (liste-vei).
      return signerDataRader(beriket);
    }),

  // Hent én sjekkliste med alle detaljer (online-visning — stempler lest-kvittering)
  hentMedId: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .query(({ ctx, input }) => lesSjekklisteMedId(ctx.prisma, ctx.userId, input.id, true)),

  // Offline forhånds-nedlasting (fase 2 2026-10-03): identisk utvalg/signering som
  // hentMedId, men stempler ALDRI lestAvMottakerVed — brukeren har ikke sett dokumentet,
  // så lesekvitteringen skal ikke endres av «Forbered offline». Mobilen tåler at denne
  // mangler på en gammel server (hopper over forhånds-nedlasting, write-through virker).
  hentForOffline: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .query(({ ctx, input }) => lesSjekklisteMedId(ctx.prisma, ctx.userId, input.id, false)),

  // Opprett ny sjekkliste
  opprett: protectedProcedure
    .input(
      z.object({
        templateId: z.string().uuid(),
        bestillerFaggruppeId: z.string().uuid().optional(),
        utforerFaggruppeId: z.string().uuid().optional(),
        title: z.string().max(255).optional(),
        dokumentflytId: z.string().uuid().optional(),
        subject: z.string().max(500).optional(),
        byggeplassId: z.string().uuid().optional(),
        drawingId: z.string().uuid().optional(),
        // Punkt-i-tegning (prosent 0–100) når sjekklisten opprettes fra en
        // plassering på tegning/kart — speiler oppgave.opprett-kontrakten.
        positionX: z.number().min(0).max(100).optional(),
        positionY: z.number().min(0).max(100).optional(),
        // Lokasjonsomfang (2026-09-04): "byggeplass" = hele byggeplassen · "punkt" = pin ·
        // "omrade" (steg 2b) = et definert område (krever omradeId — DoD 12).
        lokasjonOmfang: z.enum(["punkt", "byggeplass", "omrade"]).nullable().optional(),
        omradeId: z.string().nullable().optional(),
        // Fritekst-lokasjon (2026-09-06) — påheng på byggeplass når tegning mangler.
        lokasjonFritekst: z.string().max(200).nullable().optional(),
        dueDate: z.string().datetime().optional(),
        // Kontrollplan: er dette settet, kobles den nye sjekklisten atomisk til
        // kontrollpunktet (fyller punkt.sjekklisteId, løfter planlagt→pagar) i samme
        // transaksjon. Én sjekkliste opprettet fra et startbart kontrollpunkt.
        // KontrollplanPunkt.id er cuid() (ikke uuid) — valider som fri string,
        // slik koblePunkt og alle andre punktId-referanser gjør. `.uuid()` her
        // avviste ethvert ekte punkt og brøt hele «Start»-veien (fanget av
        // skjermbilde-gaten 2026-08-14). Hjelperen validerer eksistens/prosjekt/mal.
        kontrollplanPunktId: z.string().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      // DoD 12 (steg 2b): omfang="omrade" krever et valgt område.
      krevOmradeVedOmradeOmfang(input.lokasjonOmfang, input.omradeId);
      // Hent malen for å sjekke domain (HMS vs standard)
      const malForDomain = await ctx.prisma.reportTemplate.findUniqueOrThrow({
        where: { id: input.templateId },
        select: { domain: true, projectId: true },
      });
      const erHms = malForDomain.domain === "hms";

      // L1.5: kontrollplan-start med FORHÅNDSVALGT flyt på punktet (satt av admin via
      // settPunktFlyt). Er feltet satt, er flyten plan-autorisert: Start bruker den
      // direkte, uavhengig av hvem som trykker. Server utleder bestiller/utfører fra
      // flyten (stoler ikke på klienten) og hopper over registrator-/bestiller-
      // medlemssjekken. Tilgangsgulv: klikkeren må være prosjektmedlem. Er feltet null,
      // er alt uendret (dagens registrator-regel). Effektiv-variablene defaulter til
      // klientens input, så den vanlige opprett-veien er urørt.
      let effektivFlytId = input.dokumentflytId;
      let effektivBestiller = input.bestillerFaggruppeId;
      let effektivUtforer = input.utforerFaggruppeId;
      let planAutorisertFlyt = false;
      if (input.kontrollplanPunktId) {
        const startPunkt = await ctx.prisma.kontrollplanPunkt.findUniqueOrThrow({
          where: { id: input.kontrollplanPunktId },
          select: { dokumentflytId: true, kontrollplan: { select: { projectId: true } } },
        });
        if (startPunkt.dokumentflytId) {
          planAutorisertFlyt = true;
          const flyt = await ctx.prisma.dokumentflyt.findUniqueOrThrow({
            where: { id: startPunkt.dokumentflytId },
            select: {
              faggruppeId: true,
              medlemmer: {
                where: { rolle: "utforer", periodeSlutt: null },
                select: { faggruppeId: true },
              },
            },
          });
          // Bestiller = flytens eier-faggruppe; utfører = flytens utfører-medlem-
          // faggruppe, fallback eier. settPunktFlyt garanterer at flyten har eier-
          // faggruppe og bruker malen, så effektivBestiller er aldri null her.
          effektivFlytId = startPunkt.dokumentflytId;
          effektivBestiller = flyt.faggruppeId ?? undefined;
          effektivUtforer = flyt.medlemmer[0]?.faggruppeId ?? flyt.faggruppeId ?? undefined;
          // K1 (Kenneth 2026-11-23): bare medlemmer av PUNKTETS flyt (uansett rolle) eller
          // admin kan starte. «Et medlem som ikke ser sjekklisten … kan heller ikke fylle ut
          // kontrollplanens sjekkliste.» Erstatter L1.6-gulvet (punktets faggruppe), som slapp
          // inn faggruppemedlemmer utenfor flyten og medlemmer av en annen flyt med samme eier.
          await verifiserPunktFlytTilgang(ctx.userId, startPunkt.kontrollplan.projectId, startPunkt.dokumentflytId);
        }
      }

      // HMS-sjekklister (SJA, RUH): auto-rut til HMS-gruppen, ingen faggruppe.
      // Speiler oppgave.opprett-mønsteret for HMS.
      let recipientGroupId: string | undefined;
      // F1b (HMS flyt-binding): server slår opp prosjektets HMS-flyt og binder
      // dokumentet til den (klienten sender fortsatt ikke dokumentflytId for HMS).
      let hmsFlytId: string | undefined;
      if (erHms) {
        // Klienten kan ikke binde HMS til en flyt manuelt — HMS auto-rutes. En
        // innsendt dokumentflytId er en config-feil; fail loud. (Serveren binder
        // selv til HMS-flyten nedenfor, F1b.)
        if (input.dokumentflytId) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "HMS-sjekklister rutes automatisk til HMS-gruppen og kan ikke bindes til en dokumentflyt",
          });
        }
        await verifiserProsjektmedlem(ctx.userId, malForDomain.projectId);

        // Finn HMS-behandlergruppa entydig via systemNokkel (H1 — ikke på domenet «hms»)
        const hmsGruppe = await finnHmsGruppe(ctx.prisma, malForDomain.projectId);
        if (!hmsGruppe) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "HMS-gruppe ikke konfigurert i dette prosjektet. Aktiver HMS-modulen på nytt under Oppsett → Moduler.",
          });
        }
        recipientGroupId = hmsGruppe.id;

        // F1b: bind HMS-dokumentet til prosjektets HMS-flyt (oppretter → HMS-gruppe,
        // 2 ledd). Flyten seedes ved modul-aktivering (modul.ts). Finnes den ikke
        // (gammelt prosjekt / modul aldri aktivert) → hmsFlytId undefined → dokumentet
        // forblir flyt-løst (dagens oppførsel), graceful degradering.
        const hmsFlytMal = await ctx.prisma.dokumentflytMal.findFirst({
          where: { templateId: input.templateId },
          select: { dokumentflytId: true },
        });
        hmsFlytId = hmsFlytMal?.dokumentflytId ?? undefined;
      } else {
        // Standard-gren (F1/B1): et dokument tilhører ALLTID nøyaktig én flyt.
        // dokumentflytId påkrevd her (ikke i Zod — HMS-grenen utelater den legitimt).
        // effektivFlytId = klientens flyt, ELLER punktets forhåndsvalgte flyt (L1.5).
        if (!effektivFlytId) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Dokumentflyt er påkrevd for denne sjekklistetypen. Velg en flyt som bruker malen.",
          });
        }
        // Utled bestiller/utfører fra flyten når klienten ikke sender dem (mobil-
        // opprettelsen gjør det ikke lenger — opprett-modalen fjernet, ordre 2026-09-22).
        // Speiler L1.5/web: bestiller = flytens eier-faggruppe, utfører = utfører-medlem
        // (fallback eier). Web sender fortsatt samme verdi → utledningen flytter INGEN
        // rettighet (tilhørighetssjekken under kjører på samme faggruppe som før).
        if (!effektivBestiller || !effektivUtforer) {
          const flyt = await ctx.prisma.dokumentflyt.findUnique({
            where: { id: effektivFlytId },
            select: {
              faggruppeId: true,
              medlemmer: {
                where: { rolle: "utforer", periodeSlutt: null },
                select: { faggruppeId: true },
              },
            },
          });
          const utledet = utledBestillerUtforer(
            flyt ? { faggruppeId: flyt.faggruppeId, utforerMedlemmer: flyt.medlemmer } : null,
          );
          effektivBestiller = effektivBestiller ?? utledet.bestiller;
          effektivUtforer = effektivUtforer ?? utledet.utforer;
        }
        // Standard: faggrupper påkrevd (etter utledningsforsøket over)
        if (!effektivBestiller || !effektivUtforer) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Bestiller- og utfører-faggruppe er påkrevd for denne sjekklistetypen",
          });
        }
        // Plan-autorisert flyt (L1.5): bestiller kommer fra flyten, ikke klikkerens
        // faggruppe — hopp over tilhørighetssjekken. Ellers: klikkeren må tilhøre bestiller.
        if (!planAutorisertFlyt) {
          await verifiserFaggruppeTilhorighet(ctx.userId, effektivBestiller);
        }

        const bruker = await ctx.prisma.user.findUniqueOrThrow({
          where: { id: ctx.userId },
          select: { role: true },
        });

        // F1/B2: server stoler ikke på klienten. Valider at (a) flyten har den valgte
        // malen og (b) brukeren er oppretter-medlem av flyten — dvs. medlem med
        // oppretter-rollen (lagret som "registrator"), ikke enhver rolle (Kenneth-vedtak
        // 2026-07-24). Ingen bypass: også sitedoc_admin og prosjektadmin må være
        // registrator-medlem av flyten for å opprette (F1-oppfølger, Kenneth-vedtak
        // 2026-07-24) — admin legger seg selv i en flyt som registrator ved behov.
        const flytHarMal = await ctx.prisma.dokumentflytMal.findFirst({
          where: { dokumentflytId: effektivFlytId, templateId: input.templateId },
          select: { id: true },
        });
        if (!flytHarMal) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Valgt dokumentflyt bruker ikke denne malen",
          });
        }
        // Registrator-gaten gjelder KUN klient-valgt flyt. Er flyten forhåndsvalgt på
        // punktet (L1.5), er den plan-autorisert av en admin — Start er da uavhengig av
        // om klikkeren er registrator. flytHarMal + mal-match (i koblingen) består uansett.
        if (!planAutorisertFlyt) {
          const flytIder = await hentBrukersOpprettFlytMedlemskap(ctx.userId, malForDomain.projectId);
          if (!flytIder.includes(effektivFlytId)) {
            throw new TRPCError({
              code: "FORBIDDEN",
              message: "Du er ikke oppretter-medlem av valgt dokumentflyt",
            });
          }
        }

        // Gratis-grense (10 sjekklister per prosjekt) — interim-vedtak 2026-07-26:
        // gjelder KUN standalone-prosjekter (prøve); firma-tilknyttede er grenseløse,
        // sitedoc_admin har bypass. Delt beslutning i grenseNaadd (@sitedoc/shared),
        // delt standalone-oppslag i erStandaloneProsjekt — samme logikk som oppgave.opprett.
        // Soft-slettede teller ikke (IKKE_SLETTET), så papirkurv frigjør kvote.
        if (bruker.role !== "sitedoc_admin") {
          const faggruppe = await ctx.prisma.faggruppe.findUniqueOrThrow({
            where: { id: effektivBestiller },
            select: { projectId: true },
          });
          const [antall, standalone] = await Promise.all([
            ctx.prisma.checklist.count({
              where: { ...IKKE_SLETTET, bestillerFaggruppe: { projectId: faggruppe.projectId } },
            }),
            erStandaloneProsjekt(ctx.prisma, faggruppe.projectId),
          ]);
          if (
            grenseNaadd({
              erSitedocAdmin: false,
              erStandaloneProsjekt: standalone,
              antallEksisterende: antall,
            })
          ) {
            throw new TRPCError({
              code: "FORBIDDEN",
              // Grensen treffer nå kun prøveprosjekter — teksten er sann for
              // mottakeren (en testbruker), ikke en betalende kunde.
              message:
                "Prøveprosjekter kan ha maks 10 sjekklister. Under et firma-abonnement er det ingen grense — kontakt SiteDoc.",
            });
          }
        }
      }

      // Retry ved unik-brudd på løpenummer: to samtidige opprettelser i samme
      // mal kan lese samme MAX og race på nummeret. Et nytt forsøk leser MAX på
      // nytt (nå med den andres committede rad) og lykkes. Se medNummerRetry.
      const opprettet = await medNummerRetry(
        () => ctx.prisma.$transaction(async (tx) => {
        // Finn malens prefix, navn og prosjekt for autonummerering
        const mal = await tx.reportTemplate.findUniqueOrThrow({
          where: { id: input.templateId },
          select: { prefix: true, name: true, projectId: true },
        });

        let nummer: number | undefined;
        if (mal.prefix) {
          // Finn høyeste nummer for denne malen i prosjektet.
          // Bevisst UTEN deletedAt-guard: soft-slettede rader teller med, så et
          // gjenopprettet dokument aldri kolliderer i nummer med et nyopprettet (nummer-monotoni).
          const maks = await tx.checklist.aggregate({
            where: {
              templateId: input.templateId,
              number: { not: null },
            },
            _max: { number: true },
          });
          nummer = (maks._max.number ?? 0) + 1;
        }

        // Prosjektisolering (ORDRE 21): tegning og byggeplass MÅ tilhøre malens prosjekt
        // (utledet på serveren). Før create — en avvisning ruller tilbake hele transaksjonen.
        if (input.drawingId) {
          await verifiserTegningIProsjekt(tx, input.drawingId, mal.projectId);
        }
        if (input.byggeplassId) {
          await verifiserByggeplassIProsjekt(tx, input.byggeplassId, mal.projectId);
        }
        // ORDRE (21) 2026-11-15: byggeplassen følger tegningen — samme regel som oppgave
        // (`velgTaskByggeplass`). Har tegningen en byggeplass, vinner den over klientens valg.
        const effektivByggeplassId = velgTaskByggeplass({
          tegningensByggeplassId: await hentTegningensByggeplassId(tx, input.drawingId),
          oensket: input.byggeplassId,
        });
        // ORDRE 29 #13 + ORDRE 33: område må tilhøre prosjektet og (effektiv) byggeplass.
        if (input.omradeId) {
          await verifiserOmradeIProsjekt(tx, input.omradeId, mal.projectId, effektivByggeplassId);
        }

        // Auto-generer tittel fra malnavn (nummer vises separat i Nr-kolonne)
        const tittel = input.title?.trim() || mal.name;

        // Finn hovedansvarlig fra dokumentflyt (utfører med erHovedansvarlig).
        // Default: HMS-grenens recipientGroupId (settes ovenfor for erHms). Overskrives
        // hvis dokumentflyt har egen hovedansvarlig.
        let recipientUserId: string | undefined;
        let endeligRecipientGroupId: string | undefined = recipientGroupId;
        if (effektivFlytId) {
          const hovedansvarlig = await tx.dokumentflytMedlem.findFirst({
            where: {
              ...aktivtMedlemWhere,
              dokumentflytId: effektivFlytId,
              rolle: "utforer",
              erHovedansvarlig: true,
            },
            include: {
              projectMember: { select: { userId: true } },
            },
          });
          if (hovedansvarlig?.projectMember?.userId) {
            recipientUserId = hovedansvarlig.projectMember.userId;
            endeligRecipientGroupId = undefined;
          } else if (hovedansvarlig?.groupId) {
            endeligRecipientGroupId = hovedansvarlig.groupId;
          }
        }

        const nySjekkliste = await tx.checklist.create({
          data: {
            templateId: input.templateId,
            bestillerFaggruppeId: effektivBestiller,
            utforerFaggruppeId: effektivUtforer,
            title: tittel,
            bestillerUserId: ctx.userId,
            eierUserId: ctx.userId,
            number: nummer,
            dokumentflytId: erHms ? hmsFlytId : effektivFlytId,
            subject: input.subject,
            byggeplassId: effektivByggeplassId,
            drawingId: input.drawingId,
            positionX: input.positionX,
            positionY: input.positionY,
            lokasjonOmfang: input.lokasjonOmfang,
            omradeId: input.omradeId,
            lokasjonFritekst: input.lokasjonFritekst,
            dueDate: input.dueDate ? new Date(input.dueDate) : undefined,
            // Spor 2 / 5a: HMS (SJA) opprettes nå som UTKAST (draft), ikke auto-sendt. Melder
            // eier innholdet og sender selv via hmsSendInn (→ Behandler-ledd + feltlås 5b).
            // Flyt-binding + recipientGroupId står; ballen ligger hos melder (Ledd 1) til «Send inn».
            // F3.2: status AVLEDES fra fakta (avledStatus = eneste skriver) — !sendt → draft.
            status: avledetStatus({ terminal: null, retning: null, sendt: false }),
            // HMS + standard starter begge hos oppretter/melder (Ledd 1), ikke sendt.
            sendt: false,
            aktivPosisjon: erHms ? (hmsFlytId ? 1 : undefined) : 1,
            recipientUserId,
            recipientGroupId: endeligRecipientGroupId,
          },
        });

        // Kontrollplan: koble atomisk til punktet (samme tx → all-eller-ingenting).
        // Validering (mal-match, ukoblet, race-guard) + status-løft + historikk i hjelperen.
        if (input.kontrollplanPunktId) {
          await koblePunktTilSjekkliste(tx, {
            punktId: input.kontrollplanPunktId,
            sjekklisteId: nySjekkliste.id,
            brukerId: ctx.userId,
            kilde: "startet",
          });
        }

        return nySjekkliste;
      }),
        "checklists_template_id_number_key",
      );

      // Spor 2 / 5a: HMS (SJA) opprettes som utkast — INGEN varsel ved opprett. Behandler-leddet
      // (HMS-gruppen) varsles først når melder sender inn (sjekkliste.hmsSendInn). recipientGroupId
      // er allerede satt, så Send inn finner mottakeren uten nytt oppslag.

      // S1 Fase 1b: signér vedlegg-URL i data ved emisjon (tomt ved opprett → no-op,
      // men konsekvent — beskytter mot forhåndsutfylte maler med vedlegg).
      return signerDataRad(opprettet);
    }),

  // Oppdater sjekkliste-metadata (faggrupper, tittel etc.)
  oppdater: protectedProcedure
    .input(
      z.object({
        id: z.string().uuid(),
        title: z.string().max(255).optional(),
        subject: z.string().max(500).nullable().optional(),
        bestillerFaggruppeId: z.string().uuid().optional(),
        utforerFaggruppeId: z.string().uuid().optional(),
        drawingId: z.string().uuid().nullable().optional(),
        byggeplassId: z.string().uuid().nullable().optional(),
        positionX: z.number().min(0).max(100).nullable().optional(),
        positionY: z.number().min(0).max(100).nullable().optional(),
        lokasjonOmfang: z.enum(["punkt", "byggeplass", "omrade"]).nullable().optional(),
        omradeId: z.string().nullable().optional(),
        lokasjonFritekst: z.string().max(200).nullable().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const sjekkliste = await ctx.prisma.checklist.findUniqueOrThrow({
        where: { id: input.id },
        include: {
          template: { select: { projectId: true, domain: true } },
          // 3b: koblet kontrollpunkt (om noen) — for å speile lokasjon dit.
          kontrollplanPunkt: { select: { id: true } },
          // ORDRE (21): byggeplassen følger dagens tegning når klienten ikke bytter den.
          drawing: { select: { byggeplassId: true } },
        },
      });
      await verifiserDokumentTilgang(
        ctx.userId,
        sjekkliste.template.projectId,
        sjekkliste.bestillerFaggruppeId,
        sjekkliste.utforerFaggruppeId,
        sjekkliste.template.domain,
        sjekkliste.id,
        "checklist",
      );

      // Faggruppe-endring kun tillatt i utkast-status
      if ((input.bestillerFaggruppeId || input.utforerFaggruppeId) && sjekkliste.status !== "draft") {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Faggrupper kan kun endres i utkast-status",
        });
      }

      // Lokasjon (tegning/pin) OG byggeplass er del av det et godkjent dokument påstår — HVOR
      // arbeidet ble utført er dokumentasjon. Endres de etter godkjenning, er dokumentet endret
      // etter levering uten spor — riktig vei er gjenåpne → rette → godkjenne på nytt.
      // `subject` (emne) er UNNTATT (Kenneth-vedtak 2026-08-29): det er en merkelapp for
      // gjenfinning, ikke dokumentasjon, og skal kunne settes/rettes også etter godkjenning —
      // endringsloggen viser hvem. Speiler oppgave.oppdater. Utskriften genereres på forespørsel
      // (arkiv.rendr, ingen lagret kopi), så «øyeblikksbilde» finnes ikke som teknisk størrelse.
      const rørerLaastFelt =
        input.drawingId !== undefined || input.positionX !== undefined ||
        input.positionY !== undefined || input.byggeplassId !== undefined ||
        input.lokasjonOmfang !== undefined || input.lokasjonFritekst !== undefined ||
        input.omradeId !== undefined;

      // DoD 12 (steg 2b): valider mot EFFEKTIV tilstand (input der satt, ellers dagens verdi).
      krevOmradeVedOmradeOmfang(
        input.lokasjonOmfang !== undefined ? input.lokasjonOmfang : sjekkliste.lokasjonOmfang,
        input.omradeId !== undefined ? input.omradeId : sjekkliste.omradeId,
      );
      if (rørerLaastFelt && (sjekkliste.status === "approved" || sjekkliste.status === "closed")) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Sjekklisten er låst etter godkjenning. Gjenåpne den for å endre byggeplass eller lokasjon.",
        });
      }

      // Prosjektisolering: en tegning skrevet på sjekklista (og speilet til punktet under)
      // MÅ tilhøre sjekklistas prosjekt. Delt vakt med settPunktPlassering — samme felt, to
      // dører. Uten den kunne en fremmed drawingId skrives inn her (auth sjekker kun
      // sjekklistas eget prosjekt, ikke tegningens). `null` = fjern tegning, ingen sjekk.
      if (input.drawingId) {
        await verifiserTegningIProsjekt(ctx.prisma, input.drawingId, sjekkliste.template.projectId);
      }
      // ORDRE 21: samme vakt for byggeplass. `null` = fjern byggeplass, ingen sjekk.
      if (input.byggeplassId) {
        await verifiserByggeplassIProsjekt(ctx.prisma, input.byggeplassId, sjekkliste.template.projectId);
      }
      // ORDRE (21) 2026-11-15: byggeplassen følger tegningen — samme regel som oppgave.oppdater
      // (`velgTaskByggeplass`). Har (ny eller dagens) tegning en byggeplass, vinner den: en
      // `byggeplassId` som strider mot tegningen ignoreres (ikke avvist — offline-køen spiller av
      // gamle mutasjoner). Byttes tegningen uten ny posisjon, nullstilles punktet: koordinatene er
      // prosent av den gamle tegningen og betyr ingenting på den nye.
      const tegningByttes = input.drawingId !== undefined && input.drawingId !== sjekkliste.drawingId;
      const rørerByggeplass = input.drawingId !== undefined || input.byggeplassId !== undefined;
      const nyByggeplassId = rørerByggeplass
        ? velgTaskByggeplass({
            tegningensByggeplassId:
              input.drawingId !== undefined
                ? await hentTegningensByggeplassId(ctx.prisma, input.drawingId)
                : (sjekkliste.drawing?.byggeplassId ?? null),
            oensket: input.byggeplassId,
            naavaerende: sjekkliste.byggeplassId,
          })
        : sjekkliste.byggeplassId;
      const byggeplassEndres = nyByggeplassId !== sjekkliste.byggeplassId;

      // ORDRE 29 #13 + ORDRE 33: området må tilhøre prosjektet og den effektive byggeplassen.
      // Sjekkes også når kun byggeplassen byttes og området beholdes. `null` = fjern område.
      const effektivtOmrade = input.omradeId !== undefined ? input.omradeId : sjekkliste.omradeId;
      if (effektivtOmrade && (input.omradeId !== undefined || byggeplassEndres)) {
        await verifiserOmradeIProsjekt(
          ctx.prisma,
          effektivtOmrade,
          sjekkliste.template.projectId,
          nyByggeplassId,
        );
      }

      const { id, byggeplassId: _oensketByggeplass, ...resten } = input;
      const data = {
        ...resten,
        byggeplassId: byggeplassEndres ? nyByggeplassId : undefined,
        ...(tegningByttes && input.positionX === undefined ? { positionX: null } : {}),
        ...(tegningByttes && input.positionY === undefined ? { positionY: null } : {}),
      };
      const oppdatert = await ctx.prisma.checklist.update({
        where: { id },
        data,
      });

      // 3b: Er sjekklista koblet til et kontrollpunkt og «lokasjoner»-flyttingen rører
      // tegning/posisjon — speil samme plassering til punktet. Uten dette skrives
      // posisjonen kun til Checklist (som kontrollplan-tegningsoversikten IKKE leser),
      // så punkt-markøren forsvinner. Checklist-posisjonen beholdes (rendres i
      // sjekkliste-detalj/utskrift). Samme nullstill-regel som settPunktPlassering:
      // fjernes tegningen, tømmes posisjonen.
      const rørerLokasjon =
        data.drawingId !== undefined || data.positionX !== undefined || data.positionY !== undefined;
      if (rørerLokasjon && sjekkliste.kontrollplanPunkt) {
        // Trygt ved konstruksjon: skill «feltet er utelatt» (behold) fra «feltet er satt til
        // null» (tøm), likt Checklist.update over. `?? null` tømte tidligere en posisjon som
        // bare var utelatt. Fjernes tegningen (eksplisitt null), tømmes posisjonen med — en
        // pin uten tegning er meningsløs.
        const punktData: Prisma.KontrollplanPunktUncheckedUpdateInput =
          data.drawingId === null
            ? { drawingId: null, positionX: null, positionY: null }
            : {
                ...(data.drawingId !== undefined ? { drawingId: data.drawingId } : {}),
                ...(data.positionX !== undefined ? { positionX: data.positionX } : {}),
                ...(data.positionY !== undefined ? { positionY: data.positionY } : {}),
              };
        await ctx.prisma.kontrollplanPunkt.update({
          where: { id: sjekkliste.kontrollplanPunkt.id },
          data: punktData,
        });
      }

      return oppdatert;
    }),

  // Oppdater sjekklistedata (fylling av felter)
  oppdaterData: protectedProcedure
    .input(
      z.object({
        id: z.string().uuid(),
        data: z.record(z.string(), z.unknown()),
        // Dirty-scopet kollisjons-deteksjon: hva klienten TRODDE hvert endret felt
        // inneholdt (verdi pr. feltId). Til stede = ny klient → kollisjonsmerge;
        // fraværende = eldre klient → blind merge som før (ingen regresjon).
        base: z.record(z.string(), z.unknown()).optional(),
        // Slett bilde: vedlegg-id-ene klienten kjente pr. sendt felt (også i tabellrader). Bare
        // disse kan slettes; uten feltet (eldre app) slettes ingenting (vedleggSletting.ts).
        baseVedlegg: z.record(z.string(), z.array(z.string().min(1)).max(1000)).optional(),
        // Rydd pil-kopi: url-en klienten kjente pr. vedlegg (api.md § Sletting av bilde).
        baseVedleggUrl: z.record(z.string(), z.string().min(1).max(2000)).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      // Del B: avvis at en signert («forgiftet») /uploads/-URL persisteres i data.
      // Klienten skal sende rå stier; signaturen legges på ved emisjon (respons).
      avvisForgiftetVedleggIData(input.data);

      // Tilgangssjekk + hent eksisterende data og mal-innstilling
      const sjekkliste = await ctx.prisma.checklist.findUniqueOrThrow({
        where: { id: input.id },
        include: {
          template: {
            select: {
              projectId: true,
              domain: true,
              enableChangeLog: true,
              // config: trinn 3 del B — grense-frys trenger min/maks/kravType/styrendeFeltId.
              objects: { select: { id: true, label: true, type: true, config: true, parentId: true } },
            },
          },
        },
      });
      await verifiserDokumentTilgang(
        ctx.userId,
        sjekkliste.template.projectId,
        sjekkliste.bestillerFaggruppeId,
        sjekkliste.utforerFaggruppeId,
        sjekkliste.template.domain,
        sjekkliste.id,
        "checklist",
      );

      // Serverlås: avvis skriving når gjeldende signaturrunde er avsluttet (SJA-lås).
      await verifiserRundeIkkeLaast(ctx.prisma, { checklistId: input.id });

      // Godkjent-lås på VEDLEGG (Kenneth-vedtak 2026-10-21, funksjonsendring): på en avsluttet
      // rapport (approved/closed/cancelled) kan vedlegg ikke annoteres, erstattes eller slettes.
      // Sjekkliste er ikke append-only, så vi vokter vedlegg (topp-nivå OG repeater-nestet) via
      // id/filnavn-settet — ren URL-resignering/omstokking slår ikke ut. INGEN admin-bypass:
      // endring krever Gjenåpne til draft. Verdi-redigering er utenfor dette vedtaket (uendret).
      if (TERMINALE_DOKUMENTSTATUSER.has(sjekkliste.status)) {
        const lagretData = (sjekkliste.data ?? {}) as Record<string, unknown>;
        for (const [feltId, innFelt] of Object.entries(input.data)) {
          if (vedleggEndret(lagretData[feltId], innFelt)) {
            throw new TRPCError({
              code: "FORBIDDEN",
              message: "Vedlegg på en godkjent rapport kan ikke endres — gjenåpne rapporten først",
            });
          }
        }
      }

      // Guard (funn d): et finalisert dokument har frosset værsnapshot ved signering.
      // Vær-køen (VaerKoProvider) kan komme online ETTER finalisering og forsøke å synke
      // et snapshot — det skal aldri overskrive den finaliserte verdien. Slipp øvrige felt
      // igjennom, og drop vær-feltene stille (køen tror den synket → retryer ikke evig).
      let innData = input.data;
      if (sjekkliste.terminal != null) {
        const vaerIder = vaerFeltIder(sjekkliste.template.objects);
        if (vaerIder.size > 0 && Object.keys(innData).some((k) => vaerIder.has(k))) {
          innData = Object.fromEntries(
            Object.entries(innData).filter(([k]) => !vaerIder.has(k)),
          );
        }
      }

      // Endringsloggen bygges nå INNE i transaksjonen (fersk eksisterende vs. final
      // merget) — se under. Da gir en kollisjons-tilføyelse (verdi uendret) ingen
      // diff og ingen falsk innholdsVersjon-bump (gate c).

      // Fritekst-oversettelse Lag 3: auto-oversett når brukerens språk != prosjektspråk
      const prosjekt = await ctx.prisma.project.findUnique({
        where: { id: sjekkliste.template.projectId },
        select: { sourceLanguage: true },
      });
      const bruker = await ctx.prisma.user.findUnique({
        where: { id: ctx.userId },
        select: { language: true, name: true },
      });
      const prosjektSpraak = prosjekt?.sourceLanguage ?? "nb";
      const brukerSpraak = bruker?.language ?? "nb";
      const brukerNavn = bruker?.name ?? "Ukjent bruker";

      if (brukerSpraak !== prosjektSpraak) {
        try {
          const data = innData as Record<string, Record<string, unknown>>;
          const objektTyper = new Map(sjekkliste.template.objects.map((o) => [o.id, o.type]));
          const teksterÅOversette: string[] = [];

          // Samle fritekst-verdier og kommentarer
          for (const [feltId, felt] of Object.entries(data)) {
            if (!felt || typeof felt !== "object") continue;
            // Ikke oversett hvis original allerede finnes (admin redigerer oversettelsen)
            if ((felt as Record<string, unknown>).original) continue;

            const type = objektTyper.get(feltId);
            // Tekstfelt-verdier
            if (type && FRITEKST_TYPER.has(type) && typeof felt.verdi === "string" && felt.verdi.trim()) {
              teksterÅOversette.push(felt.verdi);
            }
            // Kommentarer på alle felttyper
            if (typeof felt.kommentar === "string" && felt.kommentar.trim()) {
              teksterÅOversette.push(felt.kommentar);
            }
          }

          if (teksterÅOversette.length > 0) {
            const oversettMap = await oversettFritekst(
              ctx.prisma, teksterÅOversette, brukerSpraak, prosjektSpraak,
            );

            // Flytt originaler og sett oversettelser
            for (const [feltId, felt] of Object.entries(data)) {
              if (!felt || typeof felt !== "object" || (felt as Record<string, unknown>).original) continue;
              const type = objektTyper.get(feltId);
              const feltObj = felt as Record<string, unknown>;
              const harFritekstVerdi = type && FRITEKST_TYPER.has(type) && typeof feltObj.verdi === "string" && (feltObj.verdi as string).trim();
              const harKommentar = typeof feltObj.kommentar === "string" && (feltObj.kommentar as string).trim();

              if (harFritekstVerdi || harKommentar) {
                feltObj.original = {
                  spraak: brukerSpraak,
                  verdi: harFritekstVerdi ? feltObj.verdi : undefined,
                  kommentar: harKommentar ? feltObj.kommentar : undefined,
                };
                if (harFritekstVerdi) feltObj.verdi = oversettMap.get(feltObj.verdi as string) ?? feltObj.verdi;
                if (harKommentar) feltObj.kommentar = oversettMap.get(feltObj.kommentar as string) ?? feltObj.kommentar;
              }
            }
          }
        } catch (oversettFeil) {
          // Oversettelse er best-effort — lagring skal aldri feile pga. oversettelsesserver
          console.warn("Auto-oversettelse feilet, lagrer uten oversettelse:", oversettFeil);
        }
      }

      const { svar, slettede } = await ctx.prisma.$transaction(async (tx) => {
        // Feltvis merge: hent fersk data fra DB og merg kun innsendte felt
        const fersk = await tx.checklist.findUniqueOrThrow({
          where: { id: input.id },
          select: { data: true },
        });
        const eksisterende = (fersk.data ?? {}) as Record<string, unknown>;

        // Ny klient (base sendt) → feltvis kollisjons-deteksjon; tapende verdi blir
        // tilføyelse, serverens beholdes. Eldre klient → blind merge som før.
        // Sjekkliste er ikke append-only (dokumentflyt.md § 2) — kollisjon kun når
        // serveren har flyttet seg under klienten.
        let merget: Record<string, unknown>;
        let kollisjoner: Kollisjon[] = [];
        if (input.base) {
          const res = kollisjonsmerge({
            eksisterende,
            innData,
            base: input.base,
            brukerNavn,
            brukerId: ctx.userId,
            naa: new Date().toISOString(),
            appendOnly: false,
            baseVedlegg: input.baseVedlegg,
          });
          merget = res.merget;
          kollisjoner = res.kollisjoner;
        } else {
          merget = { ...eksisterende, ...innData };
        }

        // Slett bilde (Kenneth 2026-12-05): vedlegg som forsvant fra et sendt felt slettes helt —
        // andre kopier i data, Image-radene her, filene etter commit. Beregnet ETTER mergen.
        const sletting = beregnVedleggSletting({ eksisterende, merget, sendteFelt: Object.keys(innData), baseVedlegg: input.baseVedlegg, etterkommere: etterkommerePrFelt(sjekkliste.template.objects) });
        merget = sletting.data;
        await slettBilderader(tx, { checklistId: input.id }, sletting.slettede);
        const ryddet = beregnKopiRydding({ eksisterende, merget, sendteFelt: Object.keys(innData), baseVedlegg: input.baseVedlegg, baseVedleggUrl: input.baseVedleggUrl });
        await slettKopiBilderader(tx, { checklistId: input.id }, ryddet);

        // Trinn 3 del B: frys kravsnapshot sidestilt med verdi på tallfelt (server-frys ved
        // lagring — endret verdi får nytt krav mot gjeldende mal, uendret bærer frem det frosne).
        frysGrenseSnapshots(merget, eksisterende, sjekkliste.template.objects);

        // Endringslogg fra FERSK eksisterende vs. FINAL merget: en kollisjons-tilføyelse
        // (verdi uendret) gir ingen diff → ingen falsk innholdsVersjon-bump (gate c).
        // Delt med oppgave-veien i services/endringslogg.ts.
        const endringsloggInnslag = sjekkliste.template.enableChangeLog
          ? await byggEndringsloggInnslag(tx, {
              gammelData: eksisterende as Record<string, { verdi?: unknown }>,
              nyData: merget as Record<string, { verdi?: unknown }>,
              objekter: sjekkliste.template.objects,
            })
          : [];

        // Bump innholdsVersjon KUN ved reell innholdsendring i åpen signaturrunde
        // med ≥1 signatur — da blir allerede avgitte signaturer «signert før endring».
        const skalBumpe =
          endringsloggInnslag.length > 0 &&
          (await harÅpenRundeMedSignatur(tx, { checklistId: input.id }));

        const oppdatert = await tx.checklist.update({
          where: { id: input.id },
          data: {
            data: merget as Prisma.InputJsonValue,
            ...(skalBumpe ? { innholdsVersjon: { increment: 1 } } : {}),
          },
        });

        await skrivEndringslogg(tx, { checklistId: input.id }, ctx.userId, endringsloggInnslag);

        // S1 Fase 1b: signér vedlegg-URL i data ved emisjon (data-redigering).
        // Kollisjoner følger med som ekstra felt (klienten varsler skriveren) —
        // eksisterende konsumenter ignorerer det.
        return {
          svar: Object.assign(signerDataRad(oppdatert) as object, { kollisjoner }),
          slettede: [...sletting.slettede, ...ryddet],
        };
      });
      // Etter commit: filene, bare når ingen refererer dem lenger.
      await slettVedleggFiler({ dokumentId: input.id, slettede, erReferert: byggReferansesjekk(ctx.prisma) });
      return svar;
    }),

  // Funn C (bilder i raden): punkt-patch av ÉN vedlegg-URL i Checklist.data.
  // Opplastingskøen kaller denne når et bilde er ferdig lastet opp, slik at
  // server-JSON-en får den varige `/uploads/privat/…`-URL-en — også når skjermen
  // er demontert (da når opplastings-callbacken aldri hooken, og korreksjonen ble
  // liggende kun i mobilens SQLite, som viskes ved reinstall). Rent additivt:
  // ingen skjemaendring, read-modify-write av ÉN URL. Mobil er skrevet slik at
  // den tåler at prosedyren ikke finnes ennå (eldre prod-API) — kallet er
  // best-effort og gater ikke sletting alene.
  settVedleggUrl: protectedProcedure
    .input(
      z.object({
        id: z.string().uuid(),
        objektId: z.string().min(1),
        vedleggId: z.string().min(1),
        url: z.string().min(1),
        filnavn: z.string().optional(),
        // Rydd pil-kopi (2026-12-05): forrige utflatede kopi køraden husket. Valgfri — eldre app
        // sender den ikke, og da ryddes ingenting.
        forrigeUrl: z.string().min(1).max(2000).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      // Aldri persistér en lokal enhets-URL (file://) på server — det er hele
      // feilklassen. Kun RÅ server-relative /uploads/-stier slipper inn: en signert
      // («forgiftet») /uploads/-URL avvises også (del B), ellers dør signaturen i DB.
      if (!erRaaUploadsUrl(input.url)) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "settVedleggUrl krever en rå server-URL (/uploads/… uten ?exp=&sig=)",
        });
      }

      const sjekkliste = await ctx.prisma.checklist.findUniqueOrThrow({
        where: { id: input.id },
        include: {
          template: { select: { projectId: true, domain: true } },
        },
      });
      await verifiserDokumentTilgang(
        ctx.userId,
        sjekkliste.template.projectId,
        sjekkliste.bestillerFaggruppeId,
        sjekkliste.utforerFaggruppeId,
        sjekkliste.template.domain,
        sjekkliste.id,
        "checklist",
      );

      // Serverlås: avvis vedlegg-URL-patch når gjeldende signaturrunde er avsluttet.
      await verifiserRundeIkkeLaast(ctx.prisma, { checklistId: input.id });

      const { erstattet, ryddet } = await ctx.prisma.$transaction(async (tx) => {
        const fersk = await tx.checklist.findUniqueOrThrow({
          where: { id: input.id },
          select: { data: true },
        });
        // Godkjent-lås på VEDLEGG (Kenneth-vedtak 2026-10-21): på en avsluttet rapport kan
        // vedlegg ikke legges til eller erstattes/annoteres via URL-patchen. NYTT vedlegg (ikke
        // funnet) og ERSTATNING (endret filnavn) avvises; ren URL-fullføring av et eksisterende
        // vedlegg (samme filnavn) slippes gjennom. Ingen admin-bypass — endring krever Gjenåpne.
        if (TERMINALE_DOKUMENTSTATUSER.has(sjekkliste.status)) {
          const eksisterendeFilnavn = finnVedleggFilnavn(fersk.data ?? {}, input.vedleggId);
          if (eksisterendeFilnavn === null) {
            throw new TRPCError({
              code: "FORBIDDEN",
              message: "Vedlegg kan ikke legges til på en godkjent rapport — gjenåpne rapporten først",
            });
          }
          if (input.filnavn !== undefined && input.filnavn !== eksisterendeFilnavn) {
            throw new TRPCError({
              code: "FORBIDDEN",
              message: "Vedlegg på en godkjent rapport kan ikke erstattes — gjenåpne rapporten først",
            });
          }
        }

        // Dyp kopi — vi muterer og skriver tilbake i én transaksjon.
        const data = JSON.parse(JSON.stringify(fersk.data ?? {})) as Record<
          string,
          unknown
        >;

        // 1) Finnes vedlegget alt (topp-nivå eller repeater-nestet) — bytt URL-en.
        const erstattet = settUrlPaaVedlegg(
          data,
          input.vedleggId,
          input.url,
          input.filnavn,
        );

        // 2) Rakk klienten aldri å synke feltet (mobil utelater felt med lokal
        //    URL fra lagringen) — legg vedlegget til på topp-nivå under objektId.
        //    Repeater-nesting kan ikke gjenskapes her; slike bilder synkes når
        //    skjermen mountes igjen.
        if (!erstattet) {
          const raaFelt = data[input.objektId];
          const felt =
            raaFelt !== null && typeof raaFelt === "object"
              ? (raaFelt as Record<string, unknown>)
              : { verdi: null, kommentar: "" };
          const vedlegg = Array.isArray(felt.vedlegg)
            ? (felt.vedlegg as Array<Record<string, unknown>>)
            : [];
          vedlegg.push({
            id: input.vedleggId,
            type: "bilde",
            url: input.url,
            ...(input.filnavn ? { filnavn: input.filnavn } : {}),
          });
          felt.vedlegg = vedlegg;
          data[input.objektId] = felt;
        }

        // Rydd pil-kopi: forrige utflatede kopi, når serveren fortsatt har den som vedleggets url.
        const ryddet = beregnUrlPatchRydding({
          foer: (fersk.data ?? {}) as Record<string, unknown>,
          etter: data,
          vedleggId: input.vedleggId,
          forrigeUrl: input.forrigeUrl,
          nyUrl: input.url,
        });

        await tx.checklist.update({
          where: { id: input.id },
          data: { data: data as Prisma.InputJsonValue },
        });
        await slettKopiBilderader(tx, { checklistId: input.id }, ryddet);
        return { erstattet, ryddet };
      });
      // Etter commit: fila, bare når ingen refererer den lenger.
      await slettVedleggFiler({ dokumentId: input.id, slettede: ryddet, erReferert: byggReferansesjekk(ctx.prisma) });
      return { ok: true, erstattet };
    }),

  // Forbedre oversettelse: manuell redigering eller re-oversettelse med bedre motor
  forbedreOversettelse: protectedProcedure
    .input(z.object({
      id: z.string().uuid(),
      feltId: z.string(),
      // Enten manuell tekst ELLER motor for re-oversettelse
      manuellVerdi: z.string().optional(),
      manuellKommentar: z.string().optional(),
      motor: z.enum(["opus-mt", "google", "deepl"]).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const sjekkliste = await ctx.prisma.checklist.findUniqueOrThrow({
        where: { id: input.id },
        include: { template: { select: { projectId: true, domain: true } } },
      });
      await verifiserDokumentTilgang(
        ctx.userId, sjekkliste.template.projectId,
        sjekkliste.bestillerFaggruppeId, sjekkliste.utforerFaggruppeId,
        sjekkliste.template.domain,
        sjekkliste.id,
        "checklist",
      );

      // Serverlås: avvis oversettelse-redigering når gjeldende signaturrunde er avsluttet.
      await verifiserRundeIkkeLaast(ctx.prisma, { checklistId: input.id });

      const data = (sjekkliste.data ?? {}) as Record<string, Record<string, unknown>>;
      const felt = data[input.feltId];
      if (!felt) throw new TRPCError({ code: "NOT_FOUND", message: "Felt ikke funnet" });

      const original = felt.original as { spraak: string; verdi?: string; kommentar?: string } | undefined;
      if (!original) throw new TRPCError({ code: "BAD_REQUEST", message: "Ingen original å forbedre" });

      if (input.motor) {
        // Re-oversett med valgt motor
        const prosjekt = await ctx.prisma.project.findUnique({
          where: { id: sjekkliste.template.projectId },
          select: { sourceLanguage: true },
        });
        const modul = await ctx.prisma.projectModule.findUnique({
          where: { projectId_moduleSlug: { projectId: sjekkliste.template.projectId, moduleSlug: "oversettelse" } },
        });
        const apiKey = (modul?.config as { apiKey?: string })?.apiKey;
        const prosjektSpraak = prosjekt?.sourceLanguage ?? "nb";

        const tekster: string[] = [];
        if (original.verdi) tekster.push(original.verdi);
        if (original.kommentar) tekster.push(original.kommentar);

        if (tekster.length > 0) {
          const { oversettMedMotor } = await import("../services/oversettelse-service");
          const oversatte = await oversettMedMotor(tekster, original.spraak, prosjektSpraak, input.motor, apiKey);
          let idx = 0;
          if (original.verdi) { felt.verdi = oversatte[idx++]; }
          if (original.kommentar) { felt.kommentar = oversatte[idx]; }
        }
      } else {
        // Manuell redigering
        if (input.manuellVerdi !== undefined) felt.verdi = input.manuellVerdi;
        if (input.manuellKommentar !== undefined) felt.kommentar = input.manuellKommentar;
      }

      return ctx.prisma.checklist.update({
        where: { id: input.id },
        data: { data: data as Prisma.InputJsonValue },
      });
    }),

  // Endre status (med overgangslogging)
  /**
   * Hent dokumentflyter brukeren kan flytte sjekklisten til.
   * Speil av oppgave.hentTilgjengeligeFlyter — samme shape, samme regler.
   */
  hentTilgjengeligeFlyter: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      const sjekkliste = await ctx.prisma.checklist.findUniqueOrThrow({
        where: { id: input.id },
        select: {
          templateId: true,
          dokumentflytId: true,
          recipientUserId: true,
          recipientGroupId: true,
          bestillerFaggruppeId: true,
          utforerFaggruppeId: true,
          template: { select: { domain: true, projectId: true, hmsSynlighet: true } },
        },
      });

      const projectId = sjekkliste.template.projectId;

      await verifiserDokumentTilgang(
        ctx.userId,
        projectId,
        sjekkliste.bestillerFaggruppeId,
        sjekkliste.utforerFaggruppeId,
        sjekkliste.template.domain,
        input.id,
        "checklist",
        sjekkliste.template.hmsSynlighet,
      );

      const tilgang = await hentBrukerProsjektTilgang(ctx.userId, projectId);

      const alleFlyter = await ctx.prisma.dokumentflyt.findMany({
        where: {
          projectId,
          ...(sjekkliste.templateId
            ? { maler: { some: { templateId: sjekkliste.templateId } } }
            : {}),
        },
        select: {
          id: true,
          name: true,
          // Bundet flyt (bundet-flyt-mobil 2026-09-17): speil av oppgave.ts — eksponer EGENSKAPEN
          // på gjeldende flyt så mobil kan speile serversperren. kanFlytte/andre er URØRT.
          bundet: true,
          faggruppe: { select: { id: true, name: true, color: true } },
          medlemmer: {
            where: aktivtMedlemWhere,
            select: {
              steg: true,
              rolle: true,
              erHovedansvarlig: true,
              projectMemberId: true,
              groupId: true,
              faggruppeId: true,
              projectMember: {
                select: { id: true, user: { select: { id: true, name: true } } },
              },
              group: { select: { id: true, name: true } },
              faggruppe: { select: { id: true, name: true } },
            },
            orderBy: { steg: "asc" },
          },
        },
        orderBy: { name: "asc" },
      });

      const gjeldendeFlyt =
        alleFlyter.find((f) => f.id === sjekkliste.dokumentflytId) ?? null;

      const andre = alleFlyter
        .filter((f) => f.id !== sjekkliste.dokumentflytId)
        .map((f) => ({ flyt: f, boks: finnBrukersBoks(f, tilgang) }))
        .filter(
          (x): x is { flyt: typeof x.flyt; boks: NonNullable<typeof x.boks> } =>
            x.boks !== null,
        )
        .map((x) => ({
          id: x.flyt.id,
          name: x.flyt.name,
          faggruppe: x.flyt.faggruppe,
          brukersBoks: { steg: x.boks.steg, rolle: x.boks.rolle },
          medlemKilde: x.boks.kilde,
        }));

      const kanFlytte = kanByttFlyt(
        tilgang,
        {
          recipientUserId: sjekkliste.recipientUserId,
          recipientGroupId: sjekkliste.recipientGroupId,
        },
        andre.length > 0,
        ctx.userId,
      );

      return {
        gjeldende: gjeldendeFlyt
          ? {
              id: gjeldendeFlyt.id,
              name: gjeldendeFlyt.name,
              bundet: gjeldendeFlyt.bundet,
              faggruppe: gjeldendeFlyt.faggruppe,
              medlemmer: gjeldendeFlyt.medlemmer,
              brukersBoks: finnBrukersBoks(gjeldendeFlyt, tilgang),
            }
          : null,
        andre: kanFlytte ? andre : [],
        kanFlytte,
      };
    }),

  endreStatus: protectedProcedure
    .input(
      z.object({
        id: z.string().uuid(),
        nyStatus: z.union([documentStatusSchema, z.literal("forwarded")]),
        senderId: z.string().uuid().optional(), // Deprecated — bruker ctx.userId
        kommentar: z.string().optional(),
        recipientUserId: z.string().uuid().optional(),
        recipientGroupId: z.string().uuid().optional(),
        /** Ny dokumentflyt-ID ved videresending til annen faggruppe */
        dokumentflytId: z.string().uuid().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const sjekkliste = await ctx.prisma.checklist.findUniqueOrThrow({
        where: { id: input.id },
        include: {
          template: {
            select: {
              projectId: true,
              domain: true,
              prefix: true,
              project: { select: { name: true } },
              objects: { select: { id: true, type: true } },
            },
          },
          utforerFaggruppe: { select: { name: true } },
        },
      });

      const projectId = sjekkliste.template.projectId;

      // Tilgangssjekk
      await verifiserDokumentTilgang(
        ctx.userId,
        projectId,
        sjekkliste.bestillerFaggruppeId,
        sjekkliste.utforerFaggruppeId,
        sjekkliste.template.domain,
        sjekkliste.id,
        "checklist",
      );

      // F3.4: POSISJON-basert autorisasjon — rettigheten følger hvem som har ballen (se
      // verifiserRetningsrett). 1b B-gaten fjernet: HMS ruter nå via posisjon → null-medlem-
      // bestillerboksen (E1) er ikke lenger et autorisasjonsproblem. Medlemmer lastes her og
      // gjenbrukes av rutingen nedenfor.
      const flytMedlemmer = await hentFlytMedlemmer(ctx.prisma, sjekkliste.dokumentflytId);
      await verifiserRetningsrett(
        ctx.userId,
        projectId,
        flytMedlemmer,
        sjekkliste.aktivPosisjon,
        input.nyStatus,
        sjekkliste.status, // fra-status: skiller trekk tilbake (received→draft) fra gjenåpne (terminal→draft)
      );

      // Hjelpefunksjon for varsling (bruker input-mottaker eller besvar-mottaker)
      const varsle = async (erVideresending: boolean, overrideMottaker?: { recipientUserId?: string | null; recipientGroupId?: string | null }) => {
        const mottaker = overrideMottaker ?? { recipientUserId: input.recipientUserId, recipientGroupId: input.recipientGroupId };
        const eposter = await hentMottakerEposter(ctx.prisma, {
          recipientUserId: mottaker.recipientUserId ?? undefined,
          recipientGroupId: mottaker.recipientGroupId ?? undefined,
          ekskluderUserId: ctx.userId,
        });
        if (eposter.length === 0) return;
        const avsender = await ctx.prisma.user.findUnique({ where: { id: ctx.userId }, select: { name: true } });
        const nummer = sjekkliste.template.prefix && sjekkliste.number
          ? `${sjekkliste.template.prefix}-${String(sjekkliste.number).padStart(3, "0")}`
          : undefined;
        void sendDokumentVarsling({
          til: eposter,
          dokumentType: "sjekkliste",
          dokumentTittel: sjekkliste.title ?? "Uten tittel",
          dokumentNummer: nummer,
          prosjektNavn: sjekkliste.template.project.name,
          prosjektId: projectId,
          dokumentId: sjekkliste.id,
          avsenderNavn: avsender?.name ?? "Ukjent",
          kommentar: input.kommentar,
          erVideresending,
        });
      };

      // Bygg snapshot for tidslinje-kontekst
      const snapshot = await byggTransferSnapshot({
        senderId: ctx.userId,
        projektId: projectId,
        dokumentStatus: sjekkliste.status,
        bestillerFaggruppeId: sjekkliste.bestillerFaggruppeId,
        utforerFaggruppeId: sjekkliste.utforerFaggruppeId,
        dokumentflytId: sjekkliste.dokumentflytId,
      });

      // Utled ny eier basert på mottaker:
      // Person → personen. Gruppe → gruppens hovedansvarlig. Fallback: beholder gjeldende.
      const utledNyEier = async (recipientUserId?: string | null, recipientGroupId?: string | null): Promise<string | undefined> => {
        if (recipientUserId) return recipientUserId;
        if (recipientGroupId && sjekkliste.dokumentflytId) {
          const gruppemedlem = await ctx.prisma.dokumentflytMedlem.findFirst({
            where: {
              ...aktivtMedlemWhere,
              dokumentflytId: sjekkliste.dokumentflytId,
              groupId: recipientGroupId,
              erHovedansvarlig: true,
            },
            include: { hovedansvarligPerson: { select: { userId: true } } },
          });
          if (gruppemedlem?.hovedansvarligPerson?.userId) {
            return gruppemedlem.hovedansvarligPerson.userId;
          }
        }
        return undefined; // Beholder gjeldende eier
      };

      // Videresending: bytt mottaker, evt. bytt dokumentflyt + faggruppe
      if (input.nyStatus === "forwarded") {
        // Sjekk om dokumentflyt/faggruppe endres
        let flytBytteData: { dokumentflytId: string; utforerFaggruppeId: string; nyFaggruppeNavn: string; nyFlytNavn: string } | null = null;
        if (input.dokumentflytId && input.dokumentflytId !== sjekkliste.dokumentflytId) {
          // Bundet flyt (fabel-tegning 2026-09-16, Kenneth-gatet): en flyt merket `bundet`
          // holder dokumentene sine — flyt-BYTTE ut av den er forbudt for ALLE i prosjektet.
          // Egenskap VED FLYTEN, ikke en rettighet (kanByttFlyt er urørt). Videresend INNEN egen
          // flyt endrer ikke dokumentflytId → treffer ikke denne grenen og går fritt gjennom.
          // Samme feilkode som slettObjekt/↻-sperren (PRECONDITION_FAILED).
          if (sjekkliste.dokumentflytId) {
            const naavaerendeFlyt = await ctx.prisma.dokumentflyt.findUnique({
              where: { id: sjekkliste.dokumentflytId },
              select: { bundet: true },
            });
            if (naavaerendeFlyt?.bundet) {
              throw new TRPCError({
                code: "PRECONDITION_FAILED",
                message:
                  "Bundet flyt: dokumenter hører hjemme i denne flyten og kan ikke flyttes til andre flyter. Det gjelder alle i prosjektet, ikke bare deg.",
              });
            }
          }
          // Mål-flyten må høre til dokumentets eget prosjekt (projectId utledet på server fra
          // dokumentet, aldri fra input). Før kanByttFlyt: prosjektadmin/registrator slipper
          // ellers gjennom til en flyt i et annet prosjekt. Kenneth 2026-12-19.
          const nyFlyt = await ctx.prisma.dokumentflyt.findFirst({
            where: { id: input.dokumentflytId, projectId },
            include: { faggruppe: { select: { id: true, name: true } } },
          });
          if (!nyFlyt) {
            throw nokkelFeil(
              "FORBIDDEN",
              "Flyten hører til et annet prosjekt. Dokumentet kan bare flyttes til flyter i sitt eget prosjekt.",
              "dokumentflyt.feil.annetProsjekt",
            );
          }
          if (!nyFlyt.faggruppeId) {
            throw new TRPCError({ code: "BAD_REQUEST", message: "Dokumentflyten mangler faggruppe" });
          }
          flytBytteData = {
            dokumentflytId: input.dokumentflytId,
            utforerFaggruppeId: nyFlyt.faggruppeId,
            nyFaggruppeNavn: nyFlyt.faggruppe?.name ?? "Ukjent",
            nyFlytNavn: nyFlyt.name,
          };

          // Flyt-bytte-tilgang (BACKLOG: dokumentflyt send-modal redesign):
          // admin/registrator/sitedoc-admin + "har ballen"-bruker som er medlem
          // av mål-flyten (cross-flyt-medlem).
          const tilgang = await hentBrukerProsjektTilgang(ctx.userId, projectId);
          const malFlytTilhorighet = await ctx.prisma.dokumentflyt.findFirst({
            where: {
              id: input.dokumentflytId,
              projectId,
              medlemmer: {
                some: {
                  ...aktivtMedlemWhere,
                  OR: [
                    { projectMemberId: tilgang.projectMemberId },
                    ...(tilgang.gruppeIder.size > 0
                      ? [{ groupId: { in: [...tilgang.gruppeIder] } }]
                      : []),
                    ...(tilgang.faggruppeIder.size > 0
                      ? [{ faggruppeId: { in: [...tilgang.faggruppeIder] } }]
                      : []),
                  ],
                },
              },
            },
            select: { id: true },
          });
          if (
            !kanByttFlyt(
              tilgang,
              {
                recipientUserId: sjekkliste.recipientUserId,
                recipientGroupId: sjekkliste.recipientGroupId,
              },
              malFlytTilhorighet !== null,
              ctx.userId,
            )
          ) {
            throw new TRPCError({
              code: "FORBIDDEN",
              message: "Du har ikke tilgang til å bytte flyt på dette dokumentet",
            });
          }
        }

        // Auto-utled mottaker ved flyt-bytte fra erHovedansvarlig på utforer-
        // rollen i mål-flyten. Klient sender ikke mottaker ved flyt-bytte —
        // server styrer. Samme mønster som ved oppretting (sjekkliste.ts:200-209).
        let effektivRecipientUserId: string | null = input.recipientUserId ?? null;
        let effektivRecipientGroupId: string | null = input.recipientGroupId ?? null;
        if (flytBytteData) {
          const hovedansvarlig = await ctx.prisma.dokumentflytMedlem.findFirst({
            where: {
              ...aktivtMedlemWhere,
              dokumentflytId: flytBytteData.dokumentflytId,
              rolle: "utforer",
              erHovedansvarlig: true,
            },
            include: { projectMember: { select: { userId: true } } },
          });
          if (hovedansvarlig?.projectMember?.userId) {
            effektivRecipientUserId = hovedansvarlig.projectMember.userId;
            effektivRecipientGroupId = null;
          } else if (hovedansvarlig?.groupId) {
            effektivRecipientGroupId = hovedansvarlig.groupId;
            effektivRecipientUserId = null;
          }
        }

        if (!effektivRecipientUserId && !effektivRecipientGroupId) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Videresending krever en mottaker" });
        }

        // Ordre (7a): en mottaker som ikke lenger er med i prosjektet (f.eks. fra mobilens
        // offline-kø) avvises ikke — innsender tar ballen, ellers står den uten personmottaker.
        const sikretVideresending = await sikreAktivMottaker(ctx.prisma, {
          projectId,
          recipientUserId: effektivRecipientUserId,
          bestillerUserId: sjekkliste.bestillerUserId,
        });
        effektivRecipientUserId = sikretVideresending.recipientUserId;

        const gammelFaggruppeNavn = sjekkliste.utforerFaggruppe?.name ?? "Ukjent";

        const nyEier = await utledNyEier(effektivRecipientUserId, effektivRecipientGroupId);

        // F3.1: videresend endrer IKKE status — kun aktivPosisjon flyttes (retning=paatvers).
        // Ledd fra mål-flyten ved flyt-bytte, ellers gjeldende flyt.
        const forwardLedd = await hentPosisjonsLedd(
          ctx.prisma,
          flytBytteData?.dokumentflytId ?? sjekkliste.dokumentflytId,
        );
        const forwardFakta = beregnSkyggeFakta({
          effektivStatus: sjekkliste.status,
          nyStatusRaw: "forwarded",
          ledd: forwardLedd,
          recipientUserId: effektivRecipientUserId,
          recipientGroupId: effektivRecipientGroupId,
          bestillerUserId: sjekkliste.bestillerUserId,
        });

        const resultat = await ctx.prisma.$transaction(async (tx) => {
          const oppdatert = await tx.checklist.update({
            where: { id: input.id },
            data: {
              recipientUserId: effektivRecipientUserId,
              recipientGroupId: effektivRecipientGroupId,
              aktivPosisjon: forwardFakta.aktivPosisjon,
              retning: forwardFakta.retning,
              ...(nyEier ? { eierUserId: nyEier } : {}),
              ...(flytBytteData ? {
                dokumentflytId: flytBytteData.dokumentflytId,
                utforerFaggruppeId: flytBytteData.utforerFaggruppeId,
              } : {}),
            },
          });

          const kommentar = flytBytteData
            ? (input.kommentar ? `Videresendt til ${flytBytteData.nyFaggruppeNavn}: ${input.kommentar}` : `Videresendt fra ${gammelFaggruppeNavn} til ${flytBytteData.nyFaggruppeNavn}`)
            : (input.kommentar ? `Videresendt: ${input.kommentar}` : "Videresendt");

          await tx.documentTransfer.create({
            data: {
              checklistId: input.id,
              senderId: ctx.userId,
              fromStatus: sjekkliste.status,
              toStatus: sjekkliste.status,
              comment: medOmdirigeringsNotat(kommentar, sikretVideresending.omdirigert),
              recipientUserId: effektivRecipientUserId,
              recipientGroupId: effektivRecipientGroupId,
              ...snapshot,
              ...(flytBytteData ? {
                recipientEnterpriseName: flytBytteData.nyFaggruppeNavn,
                dokumentflytName: flytBytteData.nyFlytNavn,
              } : {}),
            },
          });
          return oppdatert;
        });
        void varsle(true, {
          recipientUserId: effektivRecipientUserId,
          recipientGroupId: effektivRecipientGroupId,
        });
        return resultat;
      }

      if (!isValidStatusTransition(sjekkliste.status, input.nyStatus)) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `Ugyldig statusovergang fra "${sjekkliste.status}" til "${input.nyStatus}"`,
        });
      }

      // P2 (Kenneth-vedtak 2026-07-21): Besvar/Send tilbake/Avvis krever ikke-tom
      // begrunnelse (statusKreverBegrunnelse — delt kilde, samme regel som klienten).
      // Gjenåpne-vedtak (2026-09-26): `fraStatus` skiller gjenåpne (terminal→draft, krever)
      // fra trekk tilbake (received→draft, krever ikke) — begge har nyStatus="draft".
      if (statusKreverBegrunnelse(input.nyStatus, sjekkliste.status) && !input.kommentar?.trim()) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Begrunnelse er påkrevd for denne handlingen",
        });
      }

      // Funn D (2026-08-04, Tolkning A): den gamle tom-besvarelse-guarden (krevde minst ett
      // utfylt svar-felt for `responded`) er fjernet. Under Tolkning A teller en kommentar/
      // begrunnelse/vedlegg/tegning som gyldig besvarelse — og `responded` krever ALLTID en
      // ikke-tom begrunnelse (statusKreverBegrunnelse-guarden over). Guarden var derfor både
      // (a) feil (blokkerte gyldig kommentar-only-besvarelse, Kenneths funn) og (b) subsumert:
      // en `responded` som passerer begrunnelse-guarden har alltid innhold. «Helt tom» avvises
      // fortsatt — av begrunnelse-guarden («Begrunnelse er påkrevd»). Se inbox-cowork Funn D.

      // Auto-mottatt: sent → received umiddelbart
      const effektivStatus = input.nyStatus === "sent" ? "received" : input.nyStatus;

      // F3.3: POSISJON-basert ruting (Tolkning A, fabel-bindende). Send→nesteLedd (forover),
      // Besvar→forrigeBallLedd (retur bakover). Gjenbruker flytMedlemmer fra authz-steget.
      // § 2.4: draft-overgang (gjenåpne/trekk-tilbake) trenger handleren for gjenapnePosisjon.
      const aapner = input.nyStatus === "draft" ? await byggFlytBruker(ctx.userId, projectId) : null;
      const ruting = beregnRuting({
        nyStatus: input.nyStatus,
        effektivStatus,
        medlemmer: flytMedlemmer,
        naaPos: sjekkliste.aktivPosisjon,
        bestillerUserId: sjekkliste.bestillerUserId,
        fraStatus: sjekkliste.status,
        aapner,
      });
      // Ordre (7a): personmottakeren fra rutingen (f.eks. Besvar tilbake til bestiller) må være
      // aktivt medlem — ellers M3-regelen. Samme for e-postmottakeren ved terminal status.
      const sikretRuting = ruting.mottaker?.recipientUserId
        ? await sikreAktivMottaker(ctx.prisma, {
            projectId,
            recipientUserId: ruting.mottaker.recipientUserId,
            bestillerUserId: sjekkliste.bestillerUserId,
          })
        : null;
      const nyMottaker = ruting.mottaker && sikretRuting
        ? { ...ruting.mottaker, recipientUserId: sikretRuting.recipientUserId }
        : ruting.mottaker; // null = behold gjeldende (E2/E3 no-op, terminal, E5)
      const terminalVarsel = !nyMottaker && ["approved", "rejected", "dismissed"].includes(input.nyStatus);
      const sikretEpost = terminalVarsel && input.recipientUserId
        ? await sikreAktivMottaker(ctx.prisma, {
            projectId,
            recipientUserId: input.recipientUserId,
            bestillerUserId: sjekkliste.bestillerUserId,
          })
        : null;

      // Ny eier følger ny mottaker (person direkte, gruppe → hovedansvarlig).
      let eierOppdatering: { eierUserId: string } | Record<string, never> = {};
      if (nyMottaker) {
        const nyEier = await utledNyEier(nyMottaker.recipientUserId, nyMottaker.recipientGroupId);
        if (nyEier) eierOppdatering = { eierUserId: nyEier };
      }

      // Funn d: fryser dokumentet nå (terminal-transisjon), løs ventende vær-snapshot
      // for det LAGREDE befaringstidspunktet (archive-vær), ikke finaliseringstidspunktet.
      // Henting skjer FØR transaksjonen — aldri nettverk-I/O inne i en DB-transaksjon.
      const finaliserer = ruting.terminal != null && sjekkliste.terminal == null;
      const vaerOppdatering = finaliserer
        ? await resolverVentendeVaer(
            (sjekkliste.data ?? {}) as Record<string, { verdi?: unknown; kommentar?: string; vedlegg?: unknown[] }>,
            sjekkliste.template.objects,
            hentVaerHourly,
          )
        : null;

      const resultat = await ctx.prisma.$transaction(async (tx) => {
        const oppdatert = await tx.checklist.update({
          where: { id: input.id },
          data: {
            status: ruting.status,
            aktivPosisjon: ruting.aktivPosisjon,
            retning: ruting.retning,
            terminal: ruting.terminal,
            sendt: ruting.sendt,
            ...(vaerOppdatering ? { data: vaerOppdatering as Prisma.InputJsonValue } : {}),
            ...eierOppdatering,
            ...(nyMottaker ? {
              recipientUserId: nyMottaker.recipientUserId,
              recipientGroupId: nyMottaker.recipientGroupId,
            } : {}),
          },
        });

        await tx.documentTransfer.create({
          data: {
            checklistId: input.id,
            senderId: ctx.userId,
            fromStatus: sjekkliste.status,
            toStatus: input.nyStatus,
            comment: medOmdirigeringsNotat(input.kommentar, sikretRuting?.omdirigert ?? null),
            ...(nyMottaker ? {
              recipientUserId: nyMottaker.recipientUserId,
              recipientGroupId: nyMottaker.recipientGroupId,
            } : {}),
            ...snapshot,
          },
        });

        if (input.nyStatus === "sent") {
          await tx.documentTransfer.create({
            data: {
              checklistId: input.id,
              senderId: ctx.userId,
              fromStatus: "sent",
              toStatus: "received",
              ...snapshot,
            },
          });
        }

        return oppdatert;
      });

      // Varsle ny mottaker (posisjon-utledet) ved send/besvar; terminal varsles som før.
      if (nyMottaker) {
        void varsle(false, nyMottaker);
      } else if (terminalVarsel) {
        void varsle(false, sikretEpost
          ? { recipientUserId: sikretEpost.recipientUserId, recipientGroupId: input.recipientGroupId }
          : undefined);
      }

      return resultat;
    }),

  // ---------- Dedikert HMS-løp (D1/D2) ----------
  // HMS er et selvstendig løp ved siden av dokumentflyten — egen tilstandsmaskin
  // (sent → responded → closed, + gjenåpne) og egen autorisasjon
  // (verifiserHmsHandling), atskilt fra flytens posisjons-baserte autorisasjon.

  /**
   * Besvar HMS-sak med obligatorisk begrunnelse (HMS-admin).
   * Tilstand: sent | responded → responded.
   */
  hmsBesvar: protectedProcedure
    .input(
      z.object({
        id: z.string().uuid(),
        begrunnelse: z.string().trim().min(1, "Begrunnelse er påkrevd"),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const sjekkliste = await hentHmsSjekkliste(ctx.prisma, input.id);
      await verifiserHmsHandling(
        ctx.userId,
        {
          bestillerUserId: sjekkliste.bestillerUserId,
          status: sjekkliste.status,
          projectId: sjekkliste.template.projectId,
        },
        "besvar",
      );

      // F3.3: HMS-besvar ruter via posisjon (forrigeBallLedd → Ledd 1 oppretter, E1 null-medlem→bestiller).
      const hmsMedlemmer = await hentFlytMedlemmer(ctx.prisma, sjekkliste.dokumentflytId);
      const hmsRuting = beregnRuting({
        nyStatus: "responded",
        effektivStatus: "responded",
        medlemmer: hmsMedlemmer,
        naaPos: sjekkliste.aktivPosisjon,
        bestillerUserId: sjekkliste.bestillerUserId,
      });
      // Dom (30) M1: avsluttet melder får verken ballen eller e-post (M3-regelen).
      const hmsMottakere = await sikreHmsMottakere(ctx.prisma, {
        projectId: sjekkliste.template.projectId,
        bestillerUserId: sjekkliste.bestillerUserId,
        mottaker: hmsRuting.mottaker,
      });

      const resultat = await ctx.prisma.$transaction(async (tx) => {
        const oppdatert = await tx.checklist.update({
          where: { id: input.id },
          data: {
            status: hmsRuting.status,
            aktivPosisjon: hmsRuting.aktivPosisjon,
            retning: hmsRuting.retning,
            terminal: hmsRuting.terminal,
            sendt: hmsRuting.sendt,
            ...(hmsMottakere.mottaker
              ? { recipientUserId: hmsMottakere.mottaker.recipientUserId, recipientGroupId: hmsMottakere.mottaker.recipientGroupId }
              : {}),
          },
        });
        await tx.documentTransfer.create({
          data: {
            checklistId: input.id,
            senderId: ctx.userId,
            fromStatus: sjekkliste.status,
            toStatus: "responded",
            comment: medOmdirigeringsNotat(input.begrunnelse, hmsMottakere.omdirigert),
          },
        });
        return oppdatert;
      });

      // Varsle oppretteren om svaret.
      await sendHmsVarsel(ctx.prisma, {
        dokumentId: sjekkliste.id,
        tittel: sjekkliste.title,
        nummer: sjekkliste.number,
        prefix: sjekkliste.template.prefix,
        projectId: sjekkliste.template.projectId,
        prosjektNavn: sjekkliste.template.project.name,
        avsenderId: ctx.userId,
        recipientUserId: hmsMottakere.epostTil,
        kommentar: input.begrunnelse,
      });

      return resultat;
    }),

  /**
   * Lukk besvart HMS-sak (HMS-admin). Tilstand: responded → closed (terminal).
   */
  hmsLukk: protectedProcedure
    .input(
      z.object({
        id: z.string().uuid(),
        kommentar: z.string().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const sjekkliste = await hentHmsSjekkliste(ctx.prisma, input.id);
      await verifiserHmsHandling(
        ctx.userId,
        {
          bestillerUserId: sjekkliste.bestillerUserId,
          status: sjekkliste.status,
          projectId: sjekkliste.template.projectId,
        },
        "lukk",
      );

      const resultat = await ctx.prisma.$transaction(async (tx) => {
        const oppdatert = await tx.checklist.update({
          where: { id: input.id },
          // F3.1/3.2: HMS-lukk → terminal lukket; status avledes (→ closed). aktivPosisjon uendret.
          data: { status: avledetStatus({ retning: "frem", terminal: "lukket", sendt: true }), terminal: "lukket", sendt: true },
        });
        await tx.documentTransfer.create({
          data: {
            checklistId: input.id,
            senderId: ctx.userId,
            fromStatus: sjekkliste.status,
            toStatus: "closed",
            comment: input.kommentar?.trim() || undefined,
          },
        });
        return oppdatert;
      });

      // Dom (30) M1: e-post til melderen bare hvis melderen fortsatt er aktivt medlem.
      const { epostTil } = await sikreHmsMottakere(ctx.prisma, {
        projectId: sjekkliste.template.projectId,
        bestillerUserId: sjekkliste.bestillerUserId,
        mottaker: null,
      });
      await sendHmsVarsel(ctx.prisma, {
        dokumentId: sjekkliste.id,
        tittel: sjekkliste.title,
        nummer: sjekkliste.number,
        prefix: sjekkliste.template.prefix,
        projectId: sjekkliste.template.projectId,
        prosjektNavn: sjekkliste.template.project.name,
        avsenderId: ctx.userId,
        recipientUserId: epostTil,
        kommentar: input.kommentar?.trim() || undefined,
      });

      return resultat;
    }),

  /**
   * Gjenåpne lukket HMS-sak (HMS-admin). Tilstand: closed → responded.
   */
  hmsGjenapne: protectedProcedure
    .input(
      z.object({
        id: z.string().uuid(),
        kommentar: z.string().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const sjekkliste = await hentHmsSjekkliste(ctx.prisma, input.id);
      await verifiserHmsHandling(
        ctx.userId,
        {
          bestillerUserId: sjekkliste.bestillerUserId,
          status: sjekkliste.status,
          projectId: sjekkliste.template.projectId,
        },
        "gjenapne",
      );

      // Gjenåpne-vedtak (2026-09-26): gjenåpning krever begrunnelse — arkivet skal bære HVORFOR
      // et ferdig kvalitetsdokument åpnes. HMS ruter gjenåpne til `responded`, men regelen er
      // den delte gjenåpne-regelen (terminal→draft som kanonisk form), ikke responded-tilfeldet.
      if (statusKreverBegrunnelse("draft", sjekkliste.status) && !input.kommentar?.trim()) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Begrunnelse er påkrevd for denne handlingen",
        });
      }

      // F3.3: HMS-gjenåpne ruter via posisjon (terminal nulles, ball tilbake mot oppretter/Ledd 1).
      const hmsMedlemmer = await hentFlytMedlemmer(ctx.prisma, sjekkliste.dokumentflytId);
      const hmsRuting = beregnRuting({
        nyStatus: "responded",
        effektivStatus: "responded",
        medlemmer: hmsMedlemmer,
        naaPos: sjekkliste.aktivPosisjon,
        bestillerUserId: sjekkliste.bestillerUserId,
      });
      // Dom (30) M1: avsluttet melder får verken ballen eller e-post (M3-regelen).
      const hmsMottakere = await sikreHmsMottakere(ctx.prisma, {
        projectId: sjekkliste.template.projectId,
        bestillerUserId: sjekkliste.bestillerUserId,
        mottaker: hmsRuting.mottaker,
      });

      const resultat = await ctx.prisma.$transaction(async (tx) => {
        const oppdatert = await tx.checklist.update({
          where: { id: input.id },
          data: {
            status: hmsRuting.status,
            aktivPosisjon: hmsRuting.aktivPosisjon,
            retning: hmsRuting.retning,
            terminal: null,
            sendt: hmsRuting.sendt,
            ...(hmsMottakere.mottaker
              ? { recipientUserId: hmsMottakere.mottaker.recipientUserId, recipientGroupId: hmsMottakere.mottaker.recipientGroupId }
              : {}),
          },
        });
        await tx.documentTransfer.create({
          data: {
            checklistId: input.id,
            senderId: ctx.userId,
            fromStatus: sjekkliste.status,
            toStatus: "responded",
            comment: medOmdirigeringsNotat(input.kommentar?.trim() || "Gjenåpnet", hmsMottakere.omdirigert),
          },
        });
        return oppdatert;
      });

      await sendHmsVarsel(ctx.prisma, {
        dokumentId: sjekkliste.id,
        tittel: sjekkliste.title,
        nummer: sjekkliste.number,
        prefix: sjekkliste.template.prefix,
        projectId: sjekkliste.template.projectId,
        prosjektNavn: sjekkliste.template.project.name,
        avsenderId: ctx.userId,
        recipientUserId: hmsMottakere.epostTil,
        kommentar: input.kommentar?.trim() || undefined,
      });

      return resultat;
    }),

  /**
   * Tilføy informasjon til HMS-sak (kun oppretter). Alltid append — det sendte
   * redigeres aldri. Endrer IKKE tilstand (dialog fortsetter der den er).
   * Tilstand: sent | responded. Varsler HMS-gruppen.
   */
  hmsTilfoyInformasjon: protectedProcedure
    .input(
      z.object({
        id: z.string().uuid(),
        kommentar: z.string().trim().min(1, "Skriv en melding"),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const sjekkliste = await hentHmsSjekkliste(ctx.prisma, input.id);
      await verifiserHmsHandling(
        ctx.userId,
        {
          bestillerUserId: sjekkliste.bestillerUserId,
          status: sjekkliste.status,
          projectId: sjekkliste.template.projectId,
        },
        "tilfoyInformasjon",
      );

      // Append som transfer-rad uten statusendring (fromStatus === toStatus).
      const transfer = await ctx.prisma.documentTransfer.create({
        data: {
          checklistId: input.id,
          senderId: ctx.userId,
          fromStatus: sjekkliste.status,
          toStatus: sjekkliste.status,
          comment: input.kommentar,
        },
      });

      // Varsle HMS-gruppen (HMS-admin). recipientGroupId settes ved opprett.
      if (sjekkliste.recipientGroupId) {
        await sendHmsVarsel(ctx.prisma, {
          dokumentId: sjekkliste.id,
          tittel: sjekkliste.title,
          nummer: sjekkliste.number,
          prefix: sjekkliste.template.prefix,
          projectId: sjekkliste.template.projectId,
          prosjektNavn: sjekkliste.template.project.name,
          avsenderId: ctx.userId,
          recipientGroupId: sjekkliste.recipientGroupId,
          kommentar: input.kommentar,
        });
      }

      return transfer;
    }),

  /**
   * Send inn HMS-utkast (SJA) / send tilbake til behandler etter Returner (melder). Spor 2 / 5a.
   * Speiler oppgave.hmsSendInn. Melder fyller ut som utkast (draft) og sender selv → ballen går
   * til Behandler-ledd (Ledd 2 = HMS-gruppe) og feltene låses (5b). Samme handling brukes når
   * behandler har returnert saken (responded, ball hos melder). Tilstand: draft | responded →
   * received. Migrerings-fri. Transfer-raden gir SPORet (draft→received vs responded→received).
   */
  hmsSendInn: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      const sjekkliste = await hentHmsSjekkliste(ctx.prisma, input.id);
      await verifiserHmsHandling(
        ctx.userId,
        {
          bestillerUserId: sjekkliste.bestillerUserId,
          status: sjekkliste.status,
          projectId: sjekkliste.template.projectId,
        },
        "sendInn",
      );

      const erRetur = sjekkliste.status === "responded";

      const resultat = await ctx.prisma.$transaction(async (tx) => {
        const oppdatert = await tx.checklist.update({
          where: { id: input.id },
          data: {
            status: avledetStatus({ terminal: null, retning: null, sendt: true }),
            sendt: true,
            aktivPosisjon: sjekkliste.dokumentflytId ? 2 : sjekkliste.aktivPosisjon,
            retning: null,
            terminal: null,
          },
        });
        await tx.documentTransfer.create({
          data: {
            checklistId: input.id,
            senderId: ctx.userId,
            fromStatus: sjekkliste.status,
            toStatus: "received",
            comment: erRetur ? "Revidert og sendt tilbake til behandler" : "Sendt inn til behandling",
          },
        });
        return oppdatert;
      });

      // Varsle Behandler-ledd (HMS-gruppen) — saken er nå live hos behandler.
      if (sjekkliste.recipientGroupId) {
        await sendHmsVarsel(ctx.prisma, {
          dokumentId: sjekkliste.id,
          tittel: sjekkliste.title,
          nummer: sjekkliste.number,
          prefix: sjekkliste.template.prefix,
          projectId: sjekkliste.template.projectId,
          prosjektNavn: sjekkliste.template.project.name,
          avsenderId: ctx.userId,
          recipientGroupId: sjekkliste.recipientGroupId,
        });
      }

      return resultat;
    }),

  // Slett sjekkliste (myk — legges i papirkurv, kan gjenopprettes i 90 dager).
  // Blokkeres hvis tilknyttede (ikke-slettede) oppgaver finnes.
  slett: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      const sjekkliste = await ctx.prisma.checklist.findUniqueOrThrow({
        where: { id: input.id },
        include: {
          template: { select: { projectId: true, domain: true } },
          _count: { select: { tasks: { where: IKKE_SLETTET } } },
        },
      });

      await verifiserDokumentTilgang(
        ctx.userId,
        sjekkliste.template.projectId,
        sjekkliste.bestillerFaggruppeId,
        sjekkliste.utforerFaggruppeId,
        sjekkliste.template.domain,
        sjekkliste.id,
        "checklist",
      );

      // Slettevakt (Lukk-som-slette-port, Kenneth-vedtak 2026-08-21): kun `draft`
      // ELLER `closed`. Alt annet må gjennom Lukk først (to-stegs sletting). Gammel
      // «avbrutt»-status (`cancelled`) er uoppnåelig og tatt ut. Meldingen sier hva
      // brukeren KAN gjøre, ikke bare hva som er forbudt.
      if (sjekkliste.status !== "draft" && sjekkliste.status !== "closed") {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Lukk dokumentet først, så kan det slettes",
        });
      }

      if (sjekkliste._count.tasks > 0) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `Kan ikke slette sjekklisten fordi den har ${sjekkliste._count.tasks} tilknyttede oppgaver`,
        });
      }

      // Myk slett: behold transfers/images/relasjoner intakt så Gjenopprett gir
      // tilbake et komplett dokument. Ekte delete() skjer kun via «Slett endelig»
      // (papirkurv-routeren) eller 90-dagers sweep.
      await ctx.prisma.checklist.update({
        where: { id: input.id },
        data: { deletedAt: new Date(), deletedById: ctx.userId },
      });
      return { success: true };
    }),

  // Bytt eier av sjekkliste — kun prosjekteier eller registrator/admin
  byttEier: protectedProcedure
    .input(
      z.object({
        id: z.string().uuid(),
        nyEierUserId: z.string().uuid(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const sjekkliste = await ctx.prisma.checklist.findUniqueOrThrow({
        where: { id: input.id },
        include: {
          template: { select: { projectId: true } },
        },
      });

      const projectId = sjekkliste.template.projectId;

      // FL: eierbytte er en skrivehandling — sperret på et avsluttet prosjekt
      // (går ikke via en prosjekt-port; inline-admin-sjekk under).
      await verifiserProsjektIkkeFrosset(ctx.userId, projectId);

      // Sjekk at bruker er admin eller registrator
      const bruker = await ctx.prisma.user.findUniqueOrThrow({
        where: { id: ctx.userId },
        select: { role: true },
      });
      const medlem = await ctx.prisma.projectMember.findFirst({
        where: aktivtProsjektmedlemWhere(ctx.userId, projectId),
      });
      const erAdmin = bruker.role === "sitedoc_admin" || medlem?.role === "admin";

      if (!erAdmin) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Kun prosjekteier eller admin kan bytte eier",
        });
      }

      // Valider at ny eier tilhører samme faggruppe (kun relevant når sjekklisten
      // er knyttet til en faggruppe — HMS-sjekklister har null bestillerFaggruppeId)
      const nyEierMedlem = sjekkliste.bestillerFaggruppeId
        ? await ctx.prisma.projectMember.findFirst({
            where: {
              userId: input.nyEierUserId,
              projectId,
              faggruppeKoblinger: { some: { faggruppeId: sjekkliste.bestillerFaggruppeId, ...aktivtMedlemWhere } },
            },
          })
        : await ctx.prisma.projectMember.findFirst({
            where: { userId: input.nyEierUserId, projectId, ...aktivtMedlemWhere },
          });

      if (!nyEierMedlem) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Ny eier må tilhøre samme faggruppe som dokumentet",
        });
      }

      return ctx.prisma.checklist.update({
        where: { id: input.id },
        data: { eierUserId: input.nyEierUserId },
      });
    }),

  // Flytt sjekkliste til en annen dokumentflyt (Sentralbord)
  // @deprecated — Bruk endreStatus med nyStatus="forwarded" + dokumentflytId i stedet. Beholdes for bakoverkompatibilitet
  flytt: protectedProcedure
    .input(
      z.object({
        id: z.string().uuid(),
        projectId: z.string().uuid(),
        nyDokumentflytId: z.string().uuid(),
        /** Ny mottaker utledet fra ny dokumentflyt */
        recipientUserId: z.string().uuid().optional(),
        recipientGroupId: z.string().uuid().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      // Prosjektgrense først: både dokumentet og den nye flyten må høre til input.projectId, ellers
      // vurderes rettigheter og mottaker mot feil prosjekt. Deling av f.eks. RUH på tvers av firmaer
      // er en egen fremtidig mekanisme (firmatilknytning + lesing), ikke flytting mellom prosjekter.
      const sjekkliste = await ctx.prisma.checklist.findUniqueOrThrow({
        where: { id: input.id },
        include: {
          utforerFaggruppe: { select: { name: true } },
          template: { select: { projectId: true } },
        },
      });
      if (sjekkliste.template.projectId !== input.projectId) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Dokumentet finnes ikke i prosjektet" });
      }
      const nyFlyt = await ctx.prisma.dokumentflyt.findUniqueOrThrow({
        where: { id: input.nyDokumentflytId },
        include: { faggruppe: { select: { id: true, name: true } } },
      });
      if (nyFlyt.projectId !== input.projectId) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Dokumentflyten finnes ikke i prosjektet" });
      }

      // Verifiser admin eller registrator
      const tillatelser = await hentBrukerTillatelser(ctx.userId, input.projectId);
      const erRegistrator = tillatelser.has("create_checklists") || tillatelser.has("create_tasks");

      const bruker = await ctx.prisma.user.findUnique({ where: { id: ctx.userId }, select: { role: true, name: true } });
      const medlem = await ctx.prisma.projectMember.findFirst({
        where: aktivtProsjektmedlemWhere(ctx.userId, input.projectId),
      });
      const erProjektAdmin = bruker?.role === "sitedoc_admin" || medlem?.role === "admin";

      if (!erProjektAdmin && !erRegistrator) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Kun admin og registratorer kan flytte dokumenter" });
      }

      // Verifiser status
      const tillattStatus = ["draft", "sent", "received", "in_progress"];
      if (!tillattStatus.includes(sjekkliste.status)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Kan ikke flytte dokumenter med status: " + sjekkliste.status });
      }

      if (!nyFlyt.faggruppeId) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Dokumentflyten mangler faggruppe" });
      }

      const gammelFaggruppeNavn = sjekkliste.utforerFaggruppe?.name ?? "Ukjent";
      const nyFaggruppeNavn = nyFlyt.faggruppe?.name ?? "Ukjent";
      const brukerNavn = bruker?.name ?? "Ukjent";

      // Ordre (7a): mottaker fra en gammel medlemsliste → innsender (M3-regelen), ellers ingen person.
      const sikret = await sikreAktivMottaker(ctx.prisma, {
        projectId: input.projectId,
        recipientUserId: input.recipientUserId,
        bestillerUserId: sjekkliste.bestillerUserId,
      });

      return ctx.prisma.$transaction(async (tx) => {
        await tx.checklist.update({
          where: { id: input.id },
          data: {
            dokumentflytId: input.nyDokumentflytId,
            utforerFaggruppeId: nyFlyt.faggruppeId!,
            recipientUserId: sikret.recipientUserId,
          },
        });

        await tx.documentTransfer.create({
          data: {
            checklistId: input.id,
            senderId: ctx.userId,
            recipientUserId: sikret.recipientUserId ?? undefined,
            recipientGroupId: input.recipientGroupId,
            fromStatus: sjekkliste.status,
            toStatus: sjekkliste.status,
            comment: medOmdirigeringsNotat(`Flyttet av ${brukerNavn} fra ${gammelFaggruppeNavn} til ${nyFaggruppeNavn}`, sikret.omdirigert),
            senderEnterpriseName: gammelFaggruppeNavn,
            recipientEnterpriseName: nyFaggruppeNavn,
            dokumentflytName: nyFlyt.name,
            senderRolle: "registrator",
          },
        });

        return { success: true };
      });
    }),
});

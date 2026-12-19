import { z } from "zod";
import type { Prisma } from "@sitedoc/db";
import { finnHmsGruppe } from "../services/hmsGruppe";
import { krevOmradeVedOmradeOmfang } from "./lokasjon-omfang";
import { byggEndringsloggInnslag, skrivEndringslogg } from "../services/endringslogg";
import { byggeplassFilterViaTegning } from "../services/byggeplassFilter";
import { frysGrenseSnapshots } from "../services/grenseLagring";
import { kollisjonsmerge, type Kollisjon } from "../services/kollisjonsmerge";
import { beregnVedleggSletting, etterkommerePrFelt, beregnKopiRydding, beregnUrlPatchRydding, slettBilderader, slettKopiBilderader, slettVedleggFiler, byggReferansesjekk } from "../services/vedleggSletting";
import { router, protectedProcedure } from "../trpc/trpc";
import { signerBilder, signerDataRad, signerDataRader, avvisForgiftetVedleggIData } from "../utils/vedleggSignering";
import { berikMedMetadata } from "../services/dokumentMetadata";
import { medNummerRetry } from "../utils/nummerRetry";
import { utledBestillerUtforer } from "../utils/utledFaggruppe";
import { documentStatusSchema } from "@sitedoc/shared";
import { isValidStatusTransition, statusKreverBegrunnelse } from "@sitedoc/shared";
import { grenseNaadd } from "@sitedoc/shared";
import { harFeltVerdi } from "@sitedoc/shared";
import { erRaaUploadsUrl } from "@sitedoc/shared";
import { TERMINALE_DOKUMENTSTATUSER, vedleggEndret } from "@sitedoc/shared";
import { beregnSkyggeFakta, hentPosisjonsLedd, hentFlytMedlemmer, beregnRuting, avledetStatus } from "../services/flytFakta";
import { TRPCError } from "@trpc/server";
import { nokkelFeil } from "../trpc/feilformat";
import {
  byggTilgangsFilter,
  godkjenningsSperre,
  verifiserFaggruppeTilhorighet,
  hentBrukersOpprettFlytMedlemskap,
  verifiserDokumentTilgang,
  verifiserRetningsrett,
  byggFlytBruker,
  verifiserProsjektmedlem,
  verifiserProsjektIkkeFrosset,
  verifiserHmsHandling,
  hentBrukerTillatelser,
  hentBrukerProsjektTilgang,
  finnBrukersBoks,
  kanByttFlyt,
  aktivtMedlemWhere,
  aktivtProsjektmedlemWhere,
} from "../trpc/tilgangskontroll";
import { sendDokumentVarsling, hentMottakerEposter } from "../services/epost";
import { verifiserRundeIkkeLaast, harÅpenRundeMedSignatur } from "../services/signaturliste";
import { IKKE_SLETTET } from "../utils/softDelete";
import {
  verifiserTegningIProsjekt,
  verifiserByggeplassIProsjekt,
  verifiserOmradeIProsjekt,
} from "../services/tegningVakt";
import {
  velgTaskByggeplass,
  hentTegningensByggeplassId,
  hentArvetSjekklisteByggeplassId,
} from "../services/taskByggeplass";
import { erStandaloneProsjekt } from "../utils/prosjektGrense";

/**
 * Send HMS-varsel for en oppgave via delt e-postmekanikk
 * (`sendDokumentVarsling`/`hentMottakerEposter`). Speiler `sendHmsVarsel` i
 * sjekkliste.ts, men med dokumentType "oppgave". Brann-og-glem — kaster aldri
 * (varsling skal ikke blokkere handlingen).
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
    dokumentType: "oppgave",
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
 * Hent HMS-oppgaven med feltene HMS-mutasjonene trenger, og verifiser at
 * dokumentet faktisk er HMS (`domain="hms"`) — ellers hører det hjemme i den
 * generelle statusmaskinen (`endreStatus`), ikke i HMS-løpet. Speiler
 * `hentHmsSjekkliste` i sjekkliste.ts.
 */
async function hentHmsOppgave(
  prisma: Parameters<typeof hentMottakerEposter>[0],
  id: string,
) {
  const oppgave = await prisma.task.findUniqueOrThrow({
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
  if (oppgave.template?.domain !== "hms") {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Dette er ikke et HMS-dokument",
    });
  }
  return oppgave;
}

/** Hent projectId fra faggruppe (standard) eller template (HMS uten faggruppe) */
function hentProjectId(oppgave: {
  bestillerFaggruppe?: { projectId: string } | null;
  template?: { projectId?: string } | null;
}): string {
  const pid = oppgave.bestillerFaggruppe?.projectId ?? oppgave.template?.projectId;
  if (!pid) throw new TRPCError({ code: "BAD_REQUEST", message: "Kan ikke utlede prosjekt-ID" });
  return pid;
}
import { oversettFritekst } from "../services/oversettelse-service";
import { byggTransferSnapshot } from "../services/transfer-snapshot";
import { medOmdirigeringsNotat, sikreAktivMottaker, sikreHmsMottakere } from "../services/prosjektmedlemskap";
import { hentVaerHourly } from "../services/vaer";
import { resolverVentendeVaer, vaerFeltIder } from "../services/vaer-finalisering";
import { settUrlPaaVedlegg, finnVedleggFilnavn } from "../services/vedleggUrl";

const FRITEKST_TYPER = new Set(["text_field"]);

/**
 * Delt leser for detalj-visning av én oppgave. `hentMedId` (online-visning) og
 * `hentForOffline` (offline forhånds-nedlasting, fase 2 2026-10-03) deler ÉN include
 * + tilgangssjekk + signering her.
 *
 * 🔴 ENESTE forskjell: `stemplLest`. `hentForOffline` stempler ALDRI `lestAvMottakerVed`
 * — forhånds-nedlasting skal ikke endre lesekvitteringens betydning.
 */
async function lesOppgaveMedId(
  prisma: Parameters<typeof hentMottakerEposter>[0],
  userId: string,
  id: string,
  stemplLest: boolean,
) {
  const oppgave = await prisma.task.findUniqueOrThrow({
    where: { id },
    include: {
      template: {
        include: {
          objects: { orderBy: { sortOrder: "asc" } },
          project: { select: { sourceLanguage: true } },
        },
      },
      bestiller: true,
      bestillerFaggruppe: true,
      utforerFaggruppe: true,
      recipientGroup: { select: { id: true, name: true } },
      drawing: {
        include: {
          byggeplass: { select: { id: true, name: true } },
        },
      },
      // ORDRE 28: oppgavens egen byggeplass (følger dokumentet); tegningens er reserve.
      byggeplass: { select: { id: true, name: true } },
      // Steg 2b (2026-09-23): områdenavn+type for lokasjonsvisning når lokasjonOmfang="omrade".
      // Additiv lese-utvidelse — omradeId (skalar) fulgte alt med; navnet krevde relasjonen.
      omrade: { select: { id: true, navn: true, type: true } },
      checklist: {
        include: {
          template: { select: { prefix: true, name: true } },
        },
      },
      images: { orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }] },
      transfers: {
        include: {
          sender: { select: { id: true, name: true } },
          recipientUser: { select: { id: true, name: true } },
          recipientGroup: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: "asc" },
      },
      comments: {
        include: { user: { select: { id: true, name: true, email: true } } },
        orderBy: { createdAt: "asc" },
      },
    },
  });

  // Tilgangssjekk via oppretter-faggruppens prosjekt.
  // hmsSynlighet sendes inn slik at "apen" HMS-dokumenter er lesbare for alle
  // prosjektmedlemmer (lesing — mutations beholder streng tilgang).
  await verifiserDokumentTilgang(
    userId,
    hentProjectId(oppgave),
    oppgave.bestillerFaggruppeId,
    oppgave.utforerFaggruppeId,
    oppgave.template?.domain,
    oppgave.id,
    "task",
    oppgave.template?.hmsSynlighet,
  );

  // Sett lestAvMottakerVed når mottaker åpner mens status er «sent» — KUN på
  // ekte visning (hentMedId), aldri på forhånds-nedlasting.
  if (
    stemplLest &&
    oppgave.status === "sent" &&
    oppgave.recipientUserId === userId &&
    !oppgave.lestAvMottakerVed
  ) {
    await prisma.task.update({
      where: { id: oppgave.id },
      data: { lestAvMottakerVed: new Date() },
    });
    oppgave.lestAvMottakerVed = new Date();
  }

  // S1 Fase 1b: signér vedlegg-URL i data + images-relasjonen ved emisjon.
  return { ...signerDataRad(oppgave), images: signerBilder(oppgave.images) };
}

export const oppgaveRouter = router({
  // Hent alle oppgaver for et prosjekt
  hentForProsjekt: protectedProcedure
    .input(
      z.object({
        projectId: z.string().uuid(),
        status: documentStatusSchema.optional(),
        byggeplassId: z.string().uuid().optional(),
        // Hvis utelatt: ekskluder HMS- og godkjenningssaker (de vises på egne sider —
        // godkjenning-modul-utredning.md § 3.3: «Oppgavelista (web og mobil) viser ikke
        // godkjenningssaker»). Eksplisitt verdi filtrerer på det domenet.
        domain: z.enum(["bygg", "hms", "kvalitet", "godkjenning"]).optional(),
      }),
    )
    .query(async ({ ctx, input }) => {
      const tilgangsFilter = await byggTilgangsFilter(ctx.userId, input.projectId);
      const domainFilter = input.domain
        ? { template: { is: { domain: input.domain } } }
        : { template: { is: { domain: { notIn: ["hms", "godkjenning"] } } } };

      const oppgaver = await ctx.prisma.task.findMany({
        where: {
          ...IKKE_SLETTET,
          AND: [
            {
              OR: [
                { bestillerFaggruppe: { projectId: input.projectId } },
                { template: { projectId: input.projectId }, bestillerFaggruppeId: null },
              ],
            },
            domainFilter,
          ],
          ...(input.status ? { status: input.status } : {}),
          // Byggeplass-tilhørighet (mykt, 4 ledd: egen byggeplass, ellers via tegning), regel i byggeplassFilter.ts.
          ...(byggeplassFilterViaTegning(input.byggeplassId) ?? {}),
          ...(tilgangsFilter ?? {}),
        },
        include: {
          // parentId: M-pakke B-3 — signaturtelling følger betinget synlighet (erObjektSynlig).
          template: { include: { objects: { select: { id: true, label: true, type: true, config: true, parentId: true } } } },
          bestiller: true,
          bestillerFaggruppe: true,
          utforerFaggruppe: true,
          drawing: { select: { id: true, name: true, floor: true, byggeplass: { select: { id: true, name: true } } } },
          // ORDRE 28: egen byggeplass først i lista, tegningens som reserve.
          byggeplass: { select: { id: true, name: true } },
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
        },
        orderBy: { updatedAt: "desc" },
      });
      // M-pakke (B-2/B-3/B-4): sendt/godkjent/lukket, sist utfylt av, signaturstatus.
      const beriket = await berikMedMetadata(ctx.prisma, "task", oppgaver);
      // S1 Fase 1b: signér vedlegg-URL i data ved emisjon (liste-vei).
      return signerDataRader(beriket);
    }),

  // Hent oppgavemarkører for en tegning
  hentForTegning: protectedProcedure
    .input(z.object({ drawingId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      const drawing = await ctx.prisma.drawing.findUniqueOrThrow({
        where: { id: input.drawingId },
        select: { projectId: true },
      });
      // ORDRE 21: medlemskap via tegningens EGEN projectId — løse tegninger (uten byggeplass)
      // i eget prosjekt gir sine markører. Ikke-medlem/fremmed prosjekt feiler lukket.
      await verifiserProsjektmedlem(ctx.userId, drawing.projectId);
      // Godkjenning § 3.3: godkjenningssaker bare gjennom tilgangsfilteret (andre oppgaver uendret).
      const godkjenningFilter = await godkjenningsSperre(ctx.userId, drawing.projectId);

      return ctx.prisma.task.findMany({
        where: {
          ...IKKE_SLETTET,
          ...godkjenningFilter,
          drawingId: input.drawingId,
          positionX: { not: null },
          positionY: { not: null },
        },
        select: {
          id: true,
          title: true,
          number: true,
          status: true,
          positionX: true,
          positionY: true,
          createdAt: true, // periodefilter på tegningen (2026-08-23)
          template: { select: { prefix: true, name: true } },
        },
        orderBy: { createdAt: "desc" },
      });
    }),

  // Hent én oppgave med alle detaljer (online-visning — stempler lest-kvittering)
  hentMedId: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .query(({ ctx, input }) => lesOppgaveMedId(ctx.prisma, ctx.userId, input.id, true)),

  // Offline forhånds-nedlasting (fase 2 2026-10-03): identisk utvalg/signering som
  // hentMedId, men stempler ALDRI lestAvMottakerVed. Mobilen tåler at denne mangler
  // på en gammel server (hopper over forhånds-nedlasting, write-through virker).
  hentForOffline: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .query(({ ctx, input }) => lesOppgaveMedId(ctx.prisma, ctx.userId, input.id, false)),

  // Hent kommentarer for en oppgave
  hentKommentarer: protectedProcedure
    .input(z.object({ taskId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      const oppgave = await ctx.prisma.task.findUniqueOrThrow({
        where: { id: input.taskId },
        include: {
          bestillerFaggruppe: { select: { projectId: true } },
          template: { select: { domain: true, hmsSynlighet: true, projectId: true } },
        },
      });
      await verifiserDokumentTilgang(
        ctx.userId,
        hentProjectId(oppgave),
        oppgave.bestillerFaggruppeId,
        oppgave.utforerFaggruppeId,
        oppgave.template?.domain,
        oppgave.id,
        "task",
        oppgave.template?.hmsSynlighet,
      );

      return ctx.prisma.taskComment.findMany({
        where: { taskId: input.taskId },
        include: { user: { select: { id: true, name: true, email: true } } },
        orderBy: { createdAt: "asc" },
      });
    }),

  // Legg til kommentar på en oppgave
  leggTilKommentar: protectedProcedure
    .input(
      z.object({
        taskId: z.string().uuid(),
        content: z.string().min(1).max(2000),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const oppgave = await ctx.prisma.task.findUniqueOrThrow({
        where: { id: input.taskId },
        include: {
          bestillerFaggruppe: { select: { projectId: true } },
          template: { select: { domain: true, projectId: true } },
        },
      });
      await verifiserDokumentTilgang(
        ctx.userId,
        hentProjectId(oppgave),
        oppgave.bestillerFaggruppeId,
        oppgave.utforerFaggruppeId,
        oppgave.template?.domain,
        oppgave.id,
        "task",
      );

      return ctx.prisma.taskComment.create({
        data: {
          taskId: input.taskId,
          userId: ctx.userId,
          content: input.content,
        },
        include: { user: { select: { id: true, name: true, email: true } } },
      });
    }),

  // Hent oppgaver knyttet til en sjekkliste
  hentForSjekkliste: protectedProcedure
    .input(z.object({ checklistId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      // Verifiser tilgang til sjekklisten
      const sjekkliste = await ctx.prisma.checklist.findUniqueOrThrow({
        where: { id: input.checklistId },
        include: { template: { select: { projectId: true, domain: true, hmsSynlighet: true } } },
      });
      // H3-2: malens domene + synlighet sendes med, ellers regnes en privat HMS-sjekkliste
      // ikke som privat, og prosjektadmin slipper gjennom tidlig retur.
      await verifiserDokumentTilgang(
        ctx.userId,
        sjekkliste.template.projectId,
        sjekkliste.bestillerFaggruppeId,
        sjekkliste.utforerFaggruppeId,
        sjekkliste.template.domain,
        sjekkliste.id,
        "checklist",
        sjekkliste.template.hmsSynlighet,
      );

      return ctx.prisma.task.findMany({
        where: { ...IKKE_SLETTET, checklistId: input.checklistId },
        select: {
          id: true,
          number: true,
          checklistFieldId: true,
          title: true,
          status: true,
          template: { select: { prefix: true } },
        },
        orderBy: { createdAt: "asc" },
      });
    }),

  // Opprett ny oppgave
  opprett: protectedProcedure
    .input(
      z.object({
        bestillerFaggruppeId: z.string().uuid().optional(),
        utforerFaggruppeId: z.string().uuid().optional(),
        title: z.string().min(1).max(255),
        subject: z.string().max(500).optional(),
        description: z.string().optional(),
        priority: z.enum(["low", "medium", "high", "critical"]).default("medium"),
        dueDate: z.string().datetime().optional(),
        templateId: z.string().uuid(),
        drawingId: z.string().uuid().optional(),
        // ORDRE 28: aktiv byggeplass fra klienten (web toppbar / mobil global kontekst).
        // Tegningens byggeplass vinner når tegning er satt (velgTaskByggeplass).
        byggeplassId: z.string().uuid().optional(),
        positionX: z.number().min(0).max(100).optional(),
        positionY: z.number().min(0).max(100).optional(),
        // Lokasjonsomfang (2026-09-04): "byggeplass" = hele byggeplassen · "punkt" = pin ·
        // "omrade" (steg 2b) = et definert område (krever omradeId — DoD 12).
        lokasjonOmfang: z.enum(["punkt", "byggeplass", "omrade"]).nullable().optional(),
        omradeId: z.string().nullable().optional(),
        lokasjonFritekst: z.string().max(200).nullable().optional(),
        dokumentflytId: z.string().uuid().optional(),
        checklistId: z.string().uuid().optional(),
        checklistFieldId: z.string().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      // DoD 12 (steg 2b): omfang="omrade" krever et valgt område.
      krevOmradeVedOmradeOmfang(input.lokasjonOmfang, input.omradeId);
      // Hent malen for å sjekke domain (HMS vs standard)
      const mal = await ctx.prisma.reportTemplate.findUniqueOrThrow({
        where: { id: input.templateId },
        select: {
          prefix: true,
          domain: true,
          projectId: true,
          project: { select: { name: true } },
        },
      });

      const erHms = mal.domain === "hms";

      // Effektiv bestiller/utfører: klientens input, ELLER server-utledning fra flyten
      // når klienten ikke sender dem (mobil-opprettelsen gjør det ikke lenger — ordre
      // 2026-09-22). Utledes i standard-grenen under.
      let effektivBestiller = input.bestillerFaggruppeId;
      let effektivUtforer = input.utforerFaggruppeId;

      // HMS-oppgaver: auto-rut til HMS-gruppen, ingen faggruppe
      let recipientGroupId: string | undefined;
      // F1b (HMS flyt-binding): server binder HMS-oppgaven til prosjektets HMS-flyt.
      let hmsFlytId: string | undefined;
      if (erHms) {
        await verifiserProsjektmedlem(ctx.userId, mal.projectId);

        // Finn HMS-behandlergruppa entydig via systemNokkel (H1 — ikke på domenet «hms»)
        const hmsGruppe = await finnHmsGruppe(ctx.prisma, mal.projectId);

        if (!hmsGruppe) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "HMS-gruppe ikke konfigurert i dette prosjektet. Aktiver HMS-modulen på nytt under Oppsett → Moduler.",
          });
        }

        recipientGroupId = hmsGruppe.id;

        // F1b: bind HMS-oppgaven til prosjektets HMS-flyt (oppretter → HMS-gruppe, 2 ledd).
        // Finnes ingen HMS-flyt (gammelt prosjekt) → hmsFlytId undefined → flyt-løst
        // (dagens oppførsel), graceful degradering.
        const hmsFlytMal = await ctx.prisma.dokumentflytMal.findFirst({
          where: { templateId: input.templateId },
          select: { dokumentflytId: true },
        });
        hmsFlytId = hmsFlytMal?.dokumentflytId ?? undefined;
      } else {
        // Standard-gren (P4b-port 2026-08-03, paritet med sjekkliste.opprett): et dokument tilhører
        // ALLTID nøyaktig én flyt. Serveren stoler IKKE på klienten — validerer flyt + medlemskap, så
        // en bommet binding AVVISES i stedet for å lagres stille flyt-løs (Funn A, ~4 mnd latent bug).
        // dokumentflytId påkrevd her (ikke i Zod — HMS-grenen utelater den legitimt).
        if (!input.dokumentflytId) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Dokumentflyt er påkrevd for denne oppgavetypen. Velg en flyt som bruker malen.",
          });
        }
        // Utled bestiller/utfører fra flyten når klienten ikke sender dem (mobil-
        // opprettelsen gjør det ikke lenger). Speiler sjekkliste.opprett/web: bestiller =
        // flytens eier-faggruppe, utfører = utfører-medlem (fallback eier). Web sender
        // fortsatt samme verdi → utledningen flytter INGEN rettighet (tilhørighetssjekken
        // under kjører på samme faggruppe som før).
        if (!effektivBestiller || !effektivUtforer) {
          const flyt = await ctx.prisma.dokumentflyt.findUnique({
            where: { id: input.dokumentflytId },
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
            message: "Bestiller- og utfører-faggruppe er påkrevd for denne oppgavetypen",
          });
        }
        await verifiserFaggruppeTilhorighet(ctx.userId, effektivBestiller);

        // F1/B2 (paritet): valider at (a) flyten har den valgte malen og (b) brukeren er oppretter-
        // medlem (rollen lagret som "registrator"). Ingen bypass — også admin må være registrator-
        // medlem av flyten for å opprette (Kenneth-vedtak 2026-07-24).
        const flytHarMal = await ctx.prisma.dokumentflytMal.findFirst({
          where: { dokumentflytId: input.dokumentflytId, templateId: input.templateId },
          select: { id: true },
        });
        if (!flytHarMal) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Valgt dokumentflyt bruker ikke denne malen",
          });
        }
        const flytIder = await hentBrukersOpprettFlytMedlemskap(ctx.userId, mal.projectId);
        if (!flytIder.includes(input.dokumentflytId)) {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "Du er ikke oppretter-medlem av valgt dokumentflyt",
          });
        }
      }

      // Prosjektisolering (ORDRE 20): en tegning på oppgaven MÅ tilhøre malens prosjekt —
      // prosjektet utledes fra malen (server), aldri fra klientinput. Etter tilgangssjekkene
      // over, før noe skrives. Uten tegning: ingen sjekk.
      if (input.drawingId) {
        await verifiserTegningIProsjekt(ctx.prisma, input.drawingId, mal.projectId);
      }
      // ORDRE 28: samme vakt for byggeplass — en fremmed prosjekts byggeplass avvises.
      if (input.byggeplassId) {
        await verifiserByggeplassIProsjekt(ctx.prisma, input.byggeplassId, mal.projectId);
      }
      const byggeplassId = velgTaskByggeplass({
        tegningensByggeplassId: await hentTegningensByggeplassId(ctx.prisma, input.drawingId),
        oensket: input.byggeplassId,
        arvet: await hentArvetSjekklisteByggeplassId(ctx.prisma, input.checklistId, mal.projectId),
      });
      // ORDRE 29 #13 + ORDRE 33: område må tilhøre prosjektet OG oppgavens effektive
      // byggeplass (etter at tegningen har fått vinne).
      if (input.omradeId) {
        await verifiserOmradeIProsjekt(ctx.prisma, input.omradeId, mal.projectId, byggeplassId);
      }

      // Gratis-grense (10 oppgaver per prosjekt) — interim-vedtak 2026-07-26:
      // gjelder KUN standalone-prosjekter (prøve); firma-tilknyttede er grenseløse,
      // sitedoc_admin har bypass. Delt beslutning i grenseNaadd (@sitedoc/shared),
      // delt standalone-oppslag i erStandaloneProsjekt — samme logikk som sjekkliste.opprett.
      // Soft-slettede teller ikke (IKKE_SLETTET), så papirkurv frigjør kvote.
      const bruker = await ctx.prisma.user.findUniqueOrThrow({
        where: { id: ctx.userId },
        select: { role: true },
      });
      if (bruker.role !== "sitedoc_admin") {
        const [antall, standalone] = await Promise.all([
          ctx.prisma.task.count({
            where: { ...IKKE_SLETTET, template: { projectId: mal.projectId } },
          }),
          erStandaloneProsjekt(ctx.prisma, mal.projectId),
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
              "Prøveprosjekter kan ha maks 10 oppgaver. Under et firma-abonnement er det ingen grense — kontakt SiteDoc.",
          });
        }
      }

      // Retry ved unik-brudd på løpenummer — se sjekkliste.opprett / medNummerRetry.
      const opprettet = await medNummerRetry(
        () => ctx.prisma.$transaction(async (tx) => {
        let nummer: number | undefined;

        if (mal.prefix) {
          // Bevisst UTEN deletedAt-guard: nummer-monotoni (se sjekkliste.opprett).
          const maks = await tx.task.aggregate({
            where: {
              templateId: input.templateId,
              number: { not: null },
            },
            _max: { number: true },
          });
          nummer = (maks._max.number ?? 0) + 1;
        }

        // Finn hovedansvarlig fra dokumentflyt (standard flyt)
        let recipientUserId: string | undefined;
        if (!erHms && input.dokumentflytId) {
          const hovedansvarlig = await tx.dokumentflytMedlem.findFirst({
            where: {
              ...aktivtMedlemWhere,
              dokumentflytId: input.dokumentflytId,
              rolle: "utforer",
              erHovedansvarlig: true,
            },
            include: {
              projectMember: { select: { userId: true } },
            },
          });
          if (hovedansvarlig?.projectMember?.userId) {
            recipientUserId = hovedansvarlig.projectMember.userId;
          } else if (hovedansvarlig?.groupId) {
            recipientGroupId = hovedansvarlig.groupId;
          }
        }

        const nyOppgave = await tx.task.create({
          data: {
            templateId: input.templateId,
            bestillerUserId: ctx.userId,
            eierUserId: ctx.userId,
            bestillerFaggruppeId: effektivBestiller ?? null,
            utforerFaggruppeId: effektivUtforer ?? null,
            title: input.title,
            subject: input.subject,
            description: input.description,
            priority: input.priority,
            number: nummer,
            dueDate: input.dueDate ? new Date(input.dueDate) : undefined,
            drawingId: input.drawingId,
            byggeplassId,
            positionX: input.positionX,
            positionY: input.positionY,
            lokasjonOmfang: input.lokasjonOmfang,
            omradeId: input.omradeId,
            lokasjonFritekst: input.lokasjonFritekst,
            dokumentflytId: erHms ? hmsFlytId : input.dokumentflytId,
            checklistId: input.checklistId,
            checklistFieldId: input.checklistFieldId,
            // Spor 2 / 5a: HMS opprettes nå som UTKAST (draft), ikke auto-sendt. Melder
            // eier innholdet og sender selv via hmsSendInn (→ Behandler-ledd + feltlås 5b).
            // Flyt-bindingen (dokumentflytId=hmsFlytId) + recipientGroupId står allerede;
            // ballen ligger hos melder (Ledd 1) til «Send inn». Standard starter også i draft.
            // F3.2: status AVLEDES fra fakta (avledStatus = eneste skriver) — !sendt → draft.
            status: avledetStatus({ terminal: null, retning: null, sendt: false }),
            // Posisjonsmodell: HMS + standard starter begge hos oppretter/melder (Ledd 1),
            // ikke sendt. HMS uten flyt (gammelt prosjekt) → aktivPosisjon undefined (flyt-løst).
            sendt: false,
            aktivPosisjon: erHms ? (hmsFlytId ? 1 : undefined) : 1,
            recipientUserId,
            recipientGroupId,
          },
        });
        // Godkjenning (godkjenning-modul-utredning.md § 2.2/§ 6.1): hver oppgave med
        // godkjenningsmal har sin rad i sakstabellen — i samme transaksjon, så koblingen aldri
        // står tom. Flyten er alt påkrevd i standard-grenen over (§ 2.1).
        if (mal.domain === "godkjenning") {
          await tx.godkjenning.create({
            data: { taskId: nyOppgave.id, projectId: mal.projectId, templateId: input.templateId },
          });
        }
        return nyOppgave;
      }),
        "tasks_template_id_number_key",
      );

      // Spor 2 / 5a: HMS opprettes som utkast — INGEN varsel ved opprett. Behandler-leddet
      // (HMS-gruppen) varsles først når melder sender inn (oppgave.hmsSendInn). recipientGroupId
      // er allerede satt på tasken, så Send inn finner mottakeren uten nytt oppslag.

      // S1 Fase 1b: signér vedlegg-URL i data ved emisjon (tomt ved opprett → no-op,
      // men konsekvent — beskytter mot forhåndsutfylte maler med vedlegg).
      return signerDataRad(opprettet);
    }),

  // Oppdater oppgave
  oppdater: protectedProcedure
    .input(
      z.object({
        id: z.string().uuid(),
        title: z.string().min(1).max(255).optional(),
        subject: z.string().max(500).nullable().optional(),
        description: z.string().optional(),
        priority: z.enum(["low", "medium", "high", "critical"]).optional(),
        dueDate: z.string().datetime().optional(),
        bestillerFaggruppeId: z.string().uuid().optional(),
        utforerFaggruppeId: z.string().uuid().optional(),
        drawingId: z.string().uuid().nullable().optional(),
        // ORDRE 28: null = «hele prosjektet». Tegningens byggeplass vinner (velgTaskByggeplass).
        byggeplassId: z.string().uuid().nullable().optional(),
        positionX: z.number().min(0).max(100).nullable().optional(),
        positionY: z.number().min(0).max(100).nullable().optional(),
        lokasjonOmfang: z.enum(["punkt", "byggeplass", "omrade"]).nullable().optional(),
        omradeId: z.string().nullable().optional(),
        lokasjonFritekst: z.string().max(200).nullable().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      // Tilgangssjekk
      const oppgave = await ctx.prisma.task.findUniqueOrThrow({
        where: { id: input.id },
        include: {
          bestillerFaggruppe: { select: { projectId: true } },
          template: { select: { domain: true, projectId: true } },
          drawing: { select: { byggeplassId: true } },
        },
      });
      await verifiserDokumentTilgang(
        ctx.userId,
        hentProjectId(oppgave),
        oppgave.bestillerFaggruppeId,
        oppgave.utforerFaggruppeId,
        oppgave.template?.domain,
        oppgave.id,
        "task",
      );

      const { id, ...data } = input;

      // DoD 12 (steg 2b): valider mot EFFEKTIV tilstand (input der satt, ellers dagens verdi) —
      // så «sett omfang=omrade uten å sende omradeId» fanges hvis raden ikke alt har et område,
      // og «tøm omradeId mens omfang=omrade» fanges (undefined = ikke rørt, null = eksplisitt tømt).
      krevOmradeVedOmradeOmfang(
        input.lokasjonOmfang !== undefined ? input.lokasjonOmfang : oppgave.lokasjonOmfang,
        input.omradeId !== undefined ? input.omradeId : oppgave.omradeId,
      );

      // Append-only: metadata (tittel/lokasjon/faggruppe/frist osv.) kan kun endres i utkast.
      // UNNTAK — `subject` (emne): det er en merkelapp for gjenfinning, ikke dokumentasjon av
      // utført arbeid, og skal kunne settes/rettes etter sending (Kenneth-vedtak 2026-08-29).
      // Endringsloggen viser hvem som gjorde det. Vakten slipper derfor KUN emne forbi utenfor
      // draft; ethvert annet felt i samme kall avvises fortsatt. (Feltverdier og lokasjon har
      // egne, uendrede vakter — subject ligger som kolonne på Task, ikke i `data`.)
      if (oppgave.status !== "draft") {
        const rørerAnnetEnnEmne = Object.entries(data).some(
          ([felt, verdi]) => felt !== "subject" && verdi !== undefined,
        );
        if (rørerAnnetEnnEmne) {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "Oppgaver kan ikke redigeres etter sending — kun tilføyelser er tillatt",
          });
        }
      }

      // Prosjektisolering (ORDRE 20): samme vakt som sjekkliste.oppdater — tegningen MÅ tilhøre
      // oppgavens prosjekt (utledet på serveren). `null` = fjern tegning, ingen sjekk.
      if (input.drawingId) {
        await verifiserTegningIProsjekt(ctx.prisma, input.drawingId, hentProjectId(oppgave));
      }
      if (input.byggeplassId) {
        await verifiserByggeplassIProsjekt(ctx.prisma, input.byggeplassId, hentProjectId(oppgave));
      }

      // ORDRE 28: byggeplass følger tegningen. Effektiv tegning = ny når den røres, ellers dagens.
      // Skrives kun når verdien faktisk endres (ingen støy på rene tittel-/frist-endringer).
      const tegningByttes = input.drawingId !== undefined && input.drawingId !== oppgave.drawingId;
      const nyByggeplassId = velgTaskByggeplass({
        tegningensByggeplassId:
          input.drawingId !== undefined
            ? await hentTegningensByggeplassId(ctx.prisma, input.drawingId)
            : (oppgave.drawing?.byggeplassId ?? null),
        oensket: input.byggeplassId,
        naavaerende: oppgave.byggeplassId,
      });
      // ORDRE 33: området må ligge på den effektive byggeplassen. Sjekkes også når kun
      // byggeplassen flytter (ny byggeplass eller tegningsbytte) og området beholdes.
      const effektivtOmrade = input.omradeId !== undefined ? input.omradeId : oppgave.omradeId;
      if (effektivtOmrade && (input.omradeId !== undefined || nyByggeplassId !== oppgave.byggeplassId)) {
        await verifiserOmradeIProsjekt(ctx.prisma, effektivtOmrade, hentProjectId(oppgave), nyByggeplassId);
      }

      return ctx.prisma.task.update({
        where: { id },
        data: {
          ...data,
          byggeplassId: nyByggeplassId !== oppgave.byggeplassId ? nyByggeplassId : undefined,
          // Bytte av tegning: gammel pin gir ingen mening på ny tegning. Nullstill med mindre
          // klienten sender ny posisjon i samme kall.
          ...(tegningByttes && input.positionX === undefined ? { positionX: null } : {}),
          ...(tegningByttes && input.positionY === undefined ? { positionY: null } : {}),
          dueDate: data.dueDate ? new Date(data.dueDate) : undefined,
        },
      });
    }),

  // Oppdater oppgavedata (fylling av felter)
  oppdaterData: protectedProcedure
    .input(
      z.object({
        id: z.string().uuid(),
        data: z.record(z.string(), z.unknown()),
        // Dirty-scopet kollisjons-deteksjon (samme som sjekkliste): hva klienten
        // TRODDE hvert endret felt inneholdt. Til stede = ny klient → kollisjonsmerge
        // (append-only-brudd blir tilføyelse); fraværende = eldre klient → dagens
        // append-only-throw beholdes (ingen regresjon).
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
      avvisForgiftetVedleggIData(input.data);

      // Tilgangssjekk
      const oppgave = await ctx.prisma.task.findUniqueOrThrow({
        where: { id: input.id },
        include: {
          bestillerFaggruppe: { select: { projectId: true } },
          template: {
            select: {
              domain: true,
              projectId: true,
              enableChangeLog: true,
              // config: trinn 3 del B — grense-frys trenger min/maks/kravType/styrendeFeltId.
              objects: { select: { id: true, label: true, type: true, config: true, parentId: true } },
            },
          },
        },
      });
      await verifiserDokumentTilgang(
        ctx.userId,
        hentProjectId(oppgave),
        oppgave.bestillerFaggruppeId,
        oppgave.utforerFaggruppeId,
        oppgave.template?.domain,
        oppgave.id,
        "task",
      );

      // Serverlås: avvis skriving når gjeldende signaturrunde er avsluttet (SJA-lås).
      // Fabels designlås: dokumentet er da HELT lukket, også for tilbehør — derfor før
      // append-only-vakten, som ellers slipper kommentar/vedlegg-tilføyelser gjennom.
      await verifiserRundeIkkeLaast(ctx.prisma, { taskId: input.id });

      // Append-only-vakt (Vedtak B, 2026-08-29): en oppgave er en arbeidsordre — den som
      // har ballen fyller TOMME felt, men et felt som ALLEREDE har en verdi kan ikke endres
      // etter at oppgaven er sendt. Hvert felt skrives én gang, av den som eide dokumentet da.
      // Kun i draft er alt fritt redigerbart. Klient-låsen (beregnLaasteFelter) speiler dette,
      // men er best-effort UI — her ligger håndhevelsen. Kommentar/vedlegg (tilføyelser) ligger
      // i samme feltobjekt og slipper alltid gjennom: uendret `verdi` treffer ikke vakten.
      //
      // Ny klient (base sendt): dette bruddet KASTES ikke — det håndteres som kollisjon i
      // transaksjonen (`appendOnly: true`), der den innkommende verdien blir en tilføyelse
      // og eksisterende verdi står. Kun eldre klienter (uten base) treffer throw-en her.
      if (!input.base && oppgave.status !== "draft") {
        const lagretData = (oppgave.data ?? {}) as Record<string, { verdi?: unknown } | undefined>;
        for (const [feltId, innFelt] of Object.entries(input.data)) {
          const gammelFelt = lagretData[feltId];
          // Tomt felt (mangler, eller null/""/[]/{}) kan fylles — det er B.
          if (!gammelFelt || !harFeltVerdi(gammelFelt.verdi)) continue;
          const nyVerdi = (innFelt as { verdi?: unknown } | undefined)?.verdi;
          // Feltet HADDE verdi → kun uendret verdi slipper gjennom (kommentar/vedlegg-tilføyelser).
          if (JSON.stringify(nyVerdi ?? null) !== JSON.stringify(gammelFelt.verdi ?? null)) {
            throw new TRPCError({
              code: "FORBIDDEN",
              message: "Oppgaver kan ikke redigeres etter sending — kun tilføyelser er tillatt",
            });
          }
        }
      }

      // Godkjent-lås på VEDLEGG (Kenneth-vedtak 2026-10-21, funksjonsendring): på en avsluttet
      // rapport (approved/closed/cancelled) kan vedlegg ikke annoteres, erstattes eller slettes
      // — godkjent er strengere enn sendt. `verdi` dekkes alt av append-only-vakten over
      // (repeater-vedlegg ligger i `verdi` og fanges der); her vokter vi TOPP-NIVÅ-vedlegg som
      // ellers slipper gjennom fordi `verdi` er uendret. INGEN admin-bypass — endring krever
      // Gjenåpne til draft. Sendt/mottatt beholder dagens oppførsel (ikke terminal).
      if (TERMINALE_DOKUMENTSTATUSER.has(oppgave.status)) {
        const lagretData = (oppgave.data ?? {}) as Record<string, unknown>;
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
      if (oppgave.terminal != null && oppgave.template?.objects) {
        const vaerIder = vaerFeltIder(oppgave.template.objects);
        if (vaerIder.size > 0 && Object.keys(innData).some((k) => vaerIder.has(k))) {
          innData = Object.fromEntries(
            Object.entries(innData).filter(([k]) => !vaerIder.has(k)),
          );
        }
      }

      // Endringsloggen bygges nå INNE i transaksjonen (fersk eksisterende vs. final
      // merget) — se under. Da gir en kollisjons-tilføyelse (verdi uendret) ingen
      // diff og ingen falsk innholdsVersjon-bump (gate c). Delt med sjekkliste-veien.

      // Fritekst-oversettelse Lag 3
      const projectId = hentProjectId(oppgave);
      const prosjekt = await ctx.prisma.project.findUnique({
        where: { id: projectId },
        select: { sourceLanguage: true },
      });
      const bruker = await ctx.prisma.user.findUnique({
        where: { id: ctx.userId },
        select: { language: true, name: true },
      });
      const prosjektSpraak = prosjekt?.sourceLanguage ?? "nb";
      const brukerSpraak = bruker?.language ?? "nb";
      const brukerNavn = bruker?.name ?? "Ukjent bruker";

      if (brukerSpraak !== prosjektSpraak && oppgave.template?.objects) {
        try {
          const data = innData as Record<string, Record<string, unknown>>;
          const objektTyper = new Map(oppgave.template.objects.map((o) => [o.id, o.type]));
          const teksterÅOversette: string[] = [];

          for (const [feltId, felt] of Object.entries(data)) {
            if (!felt || typeof felt !== "object") continue;
            if ((felt as Record<string, unknown>).original) continue;
            const type = objektTyper.get(feltId);
            if (type && FRITEKST_TYPER.has(type) && typeof felt.verdi === "string" && felt.verdi.trim()) {
              teksterÅOversette.push(felt.verdi);
            }
            if (typeof felt.kommentar === "string" && felt.kommentar.trim()) {
              teksterÅOversette.push(felt.kommentar);
            }
          }

          if (teksterÅOversette.length > 0) {
            const oversettMap = await oversettFritekst(
              ctx.prisma, teksterÅOversette, brukerSpraak, prosjektSpraak,
            );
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
          console.warn("Auto-oversettelse feilet, lagrer uten oversettelse:", oversettFeil);
        }
      }

      // Feltvis merge i transaksjon: hent fersk data og merg kun innsendte felt
      const { svar, slettede } = await ctx.prisma.$transaction(async (tx) => {
        const fersk = await tx.task.findUniqueOrThrow({
          where: { id: input.id },
          select: { data: true },
        });
        const eksisterende = (fersk.data ?? {}) as Record<string, unknown>;

        // Ny klient (base sendt) → feltvis kollisjons-deteksjon. Oppgave er append-only
        // utenfor draft (Vedtak B): et utfylt felt kan ikke få verdien overskrevet — den
        // innkommende verdien blir en tilføyelse, eksisterende står. Eldre klient (uten
        // base) → blind merge som før (append-only-throw skjedde alt over).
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
            appendOnly: oppgave.status !== "draft",
            baseVedlegg: input.baseVedlegg,
          });
          merget = res.merget;
          kollisjoner = res.kollisjoner;
        } else {
          merget = { ...eksisterende, ...innData };
        }

        // Slett bilde (Kenneth 2026-12-05): vedlegg som forsvant fra et sendt felt slettes helt —
        // andre kopier i data, Image-radene her, filene etter commit. Beregnet ETTER mergen.
        const sletting = beregnVedleggSletting({ eksisterende, merget, sendteFelt: Object.keys(innData), baseVedlegg: input.baseVedlegg, etterkommere: etterkommerePrFelt(oppgave.template?.objects ?? []) });
        merget = sletting.data;
        await slettBilderader(tx, { taskId: input.id }, sletting.slettede);
        const ryddet = beregnKopiRydding({ eksisterende, merget, sendteFelt: Object.keys(innData), baseVedlegg: input.baseVedlegg, baseVedleggUrl: input.baseVedleggUrl });
        await slettKopiBilderader(tx, { taskId: input.id }, ryddet);

        // Trinn 3 del B: frys kravsnapshot sidestilt med verdi på tallfelt (server-frys ved
        // lagring). Speiler sjekkliste.oppdaterData — samme delte helper.
        if (oppgave.template?.objects) {
          frysGrenseSnapshots(merget, eksisterende, oppgave.template.objects);
        }

        // Endringslogg fra FERSK eksisterende vs. FINAL merget: en kollisjons-tilføyelse
        // (verdi uendret) gir ingen diff → ingen falsk innholdsVersjon-bump (gate c).
        // Speiler sjekkliste.oppdaterData.
        const endringsloggInnslag = oppgave.template?.enableChangeLog
          ? await byggEndringsloggInnslag(tx, {
              gammelData: eksisterende as Record<string, { verdi?: unknown }>,
              nyData: merget as Record<string, { verdi?: unknown }>,
              objekter: oppgave.template.objects,
            })
          : [];

        // Bump innholdsVersjon KUN ved reell innholdsendring i åpen signaturrunde
        // med ≥1 signatur — speiler sjekkliste.oppdaterData (delt regel).
        const skalBumpe =
          endringsloggInnslag.length > 0 &&
          (await harÅpenRundeMedSignatur(tx, { taskId: input.id }));

        const oppdatert = await tx.task.update({
          where: { id: input.id },
          data: {
            data: merget as Prisma.InputJsonValue,
            ...(skalBumpe ? { innholdsVersjon: { increment: 1 } } : {}),
          },
        });

        await skrivEndringslogg(tx, { taskId: input.id }, ctx.userId, endringsloggInnslag);

        // S1 Fase 1b: signér vedlegg-URL i data ved emisjon (data-redigering).
        // Kollisjoner følger med som ekstra felt (klienten varsler skriveren).
        return {
          svar: Object.assign(signerDataRad(oppdatert) as object, { kollisjoner }),
          slettede: [...sletting.slettede, ...ryddet],
        };
      });
      // Etter commit: filene, bare når ingen refererer dem lenger.
      await slettVedleggFiler({ dokumentId: input.id, slettede, erReferert: byggReferansesjekk(ctx.prisma) });
      return svar;
    }),

  // Funn C (bilder i raden): punkt-patch av ÉN vedlegg-URL i Task.data. Speiler
  // `sjekkliste.settVedleggUrl` eksakt (delt `settUrlPaaVedlegg`-helper, samme
  // tilgangssjekk, samme signaturrunde-lås). Opplastingskøen kaller denne når et
  // bilde er ferdig opplastet, slik at server-JSON-en får den varige
  // `/uploads/privat/…`-URL-en — også når skjermen er demontert (da når
  // opplastings-callbacken aldri hooken, og korreksjonen ble liggende kun i
  // mobilens SQLite, som viskes ved reinstall). Rent additivt: ingen skjemaendring,
  // read-modify-write av ÉN URL. Mobil tåler at prosedyren ikke finnes ennå (eldre
  // prod-API) — kallet er best-effort og gater ikke sletting alene.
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

      const oppgave = await ctx.prisma.task.findUniqueOrThrow({
        where: { id: input.id },
        include: {
          bestillerFaggruppe: { select: { projectId: true } },
          template: { select: { projectId: true, domain: true } },
        },
      });
      await verifiserDokumentTilgang(
        ctx.userId,
        hentProjectId(oppgave),
        oppgave.bestillerFaggruppeId,
        oppgave.utforerFaggruppeId,
        oppgave.template?.domain,
        oppgave.id,
        "task",
      );

      // Serverlås: avvis vedlegg-URL-patch når gjeldende signaturrunde er avsluttet.
      await verifiserRundeIkkeLaast(ctx.prisma, { taskId: input.id });

      const { erstattet, ryddet } = await ctx.prisma.$transaction(async (tx) => {
        const fersk = await tx.task.findUniqueOrThrow({
          where: { id: input.id },
          select: { data: true },
        });
        // Godkjent-lås på VEDLEGG (Kenneth-vedtak 2026-10-21, funksjonsendring): på en
        // avsluttet rapport (approved/closed/cancelled) kan vedlegg ikke legges til eller
        // erstattes/annoteres via URL-patchen heller. Et NYTT vedlegg (ikke funnet) og en
        // ERSTATNING (endret filnavn, f.eks. annotert_…) avvises; en ren URL-fullføring av
        // et eksisterende vedlegg (samme filnavn — en legitim opplasting startet før
        // godkjenning) slippes gjennom. Ingen admin-bypass — endring krever Gjenåpne.
        if (TERMINALE_DOKUMENTSTATUSER.has(oppgave.status)) {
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

        await tx.task.update({
          where: { id: input.id },
          data: { data: data as Prisma.InputJsonValue },
        });
        await slettKopiBilderader(tx, { taskId: input.id }, ryddet);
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
      manuellVerdi: z.string().optional(),
      manuellKommentar: z.string().optional(),
      motor: z.enum(["opus-mt", "google", "deepl"]).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const oppgave = await ctx.prisma.task.findUniqueOrThrow({
        where: { id: input.id },
        include: {
          bestillerFaggruppe: { select: { projectId: true } },
          template: {
            select: {
              domain: true,
              projectId: true,
              enableChangeLog: true,
              objects: { select: { id: true, label: true } },
            },
          },
        },
      });
      const projectId = hentProjectId(oppgave);
      await verifiserDokumentTilgang(
        ctx.userId, projectId,
        oppgave.bestillerFaggruppeId, oppgave.utforerFaggruppeId,
        oppgave.template?.domain,
        oppgave.id,
        "task",
      );

      // Serverlås: avvis oversettelse-redigering når gjeldende signaturrunde er avsluttet.
      await verifiserRundeIkkeLaast(ctx.prisma, { taskId: input.id });

      const data = (oppgave.data ?? {}) as Record<string, Record<string, unknown>>;
      const felt = data[input.feltId];
      if (!felt) throw new TRPCError({ code: "NOT_FOUND", message: "Felt ikke funnet" });

      const original = felt.original as { spraak: string; verdi?: string; kommentar?: string } | undefined;
      if (!original) throw new TRPCError({ code: "BAD_REQUEST", message: "Ingen original å forbedre" });

      const verdiFor = felt.verdi ?? null;

      // Append-only-vakt (Vedtak B): fjerde skrivevei til felt-`verdi`. `forbedreOversettelse`
      // kan sette `felt.verdi` (manuell overstyring ELLER re-oversettelse via motor). Har feltet
      // en verdi og oppgaven er sendt, er verdien låst — bare kommentar-forbedring (tilføyelse)
      // slipper gjennom. Speiler `oppdaterData`-vakten over.
      if (
        oppgave.status !== "draft" &&
        harFeltVerdi(felt.verdi) &&
        (input.motor !== undefined || input.manuellVerdi !== undefined)
      ) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Oppgaver kan ikke redigeres etter sending — kun tilføyelser er tillatt",
        });
      }

      if (input.motor) {
        const prosjekt = await ctx.prisma.project.findUnique({
          where: { id: projectId },
          select: { sourceLanguage: true },
        });
        const modul = await ctx.prisma.projectModule.findUnique({
          where: { projectId_moduleSlug: { projectId, moduleSlug: "oversettelse" } },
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
        if (input.manuellVerdi !== undefined) felt.verdi = input.manuellVerdi;
        if (input.manuellKommentar !== undefined) felt.kommentar = input.manuellKommentar;
      }

      // Generer endringslogg-rad hvis aktivert på malen og verdi faktisk endret
      const verdiEtter = felt.verdi ?? null;
      const verdiForStr = verdiFor != null ? JSON.stringify(verdiFor) : null;
      const verdiEtterStr = verdiEtter != null ? JSON.stringify(verdiEtter) : null;
      const skalLogge =
        oppgave.template?.enableChangeLog && verdiForStr !== verdiEtterStr;
      const feltLabel = oppgave.template?.objects.find((o) => o.id === input.feltId)?.label;

      return ctx.prisma.$transaction(async (tx) => {
        const oppdatert = await tx.task.update({
          where: { id: input.id },
          data: { data: data as Prisma.InputJsonValue },
        });

        // Samme koalescerende skriver som autolagringen — ellers var dette en
        // fjerde kopi av logg-skrivingen (manuell oversettelse/overstyring).
        if (skalLogge && feltLabel) {
          await skrivEndringslogg(tx, { taskId: input.id }, ctx.userId, [
            { fieldId: input.feltId, fieldLabel: feltLabel, oldValue: verdiForStr, newValue: verdiEtterStr },
          ]);
        }

        return oppdatert;
      });
    }),

  // Endre status
  /**
   * Hent dokumentflyter brukeren kan flytte oppgaven til.
   * Returnerer gjeldende flyt + array av andre flyter brukeren er medlem av
   * (via projectMember, group eller faggruppe) på samme dokumenttype. Tomme
   * array dersom brukeren ikke har flyt-bytte-tilgang.
   */
  hentTilgjengeligeFlyter: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      const oppgave = await ctx.prisma.task.findUniqueOrThrow({
        where: { id: input.id },
        select: {
          templateId: true,
          dokumentflytId: true,
          recipientUserId: true,
          recipientGroupId: true,
          bestillerFaggruppeId: true,
          utforerFaggruppeId: true,
          bestillerFaggruppe: { select: { projectId: true } },
          template: { select: { domain: true, projectId: true, hmsSynlighet: true } },
        },
      });

      const projectId = hentProjectId(oppgave);

      await verifiserDokumentTilgang(
        ctx.userId,
        projectId,
        oppgave.bestillerFaggruppeId,
        oppgave.utforerFaggruppeId,
        oppgave.template?.domain,
        input.id,
        "task",
        oppgave.template?.hmsSynlighet,
      );

      const tilgang = await hentBrukerProsjektTilgang(ctx.userId, projectId);

      const alleFlyter = await ctx.prisma.dokumentflyt.findMany({
        where: {
          projectId,
          ...(oppgave.templateId
            ? { maler: { some: { templateId: oppgave.templateId } } }
            : {}),
        },
        select: {
          id: true,
          name: true,
          // Bundet flyt (bundet-flyt-mobil 2026-09-17): eksponer EGENSKAPEN på gjeldende flyt så
          // mobil kan speile serversperren. kanByttFlyt/andre/kanFlytte er URØRT — bundet er en
          // egenskap ved flyten, ikke en rettighet (Kenneth-vedtak).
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

      const gjeldendeFlyt = alleFlyter.find((f) => f.id === oppgave.dokumentflytId) ?? null;

      const andre = alleFlyter
        .filter((f) => f.id !== oppgave.dokumentflytId)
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
          recipientUserId: oppgave.recipientUserId,
          recipientGroupId: oppgave.recipientGroupId,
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
      const oppgave = await ctx.prisma.task.findUniqueOrThrow({
        where: { id: input.id },
        include: {
          bestillerFaggruppe: { select: { projectId: true, project: { select: { name: true } } } },
          template: { select: { domain: true, prefix: true, projectId: true, project: { select: { name: true } }, objects: { select: { id: true, type: true } } } },
          utforerFaggruppe: { select: { name: true } },
        },
      });

      const projectId = hentProjectId(oppgave);

      // Tilgangssjekk
      await verifiserDokumentTilgang(
        ctx.userId,
        projectId,
        oppgave.bestillerFaggruppeId,
        oppgave.utforerFaggruppeId,
        oppgave.template?.domain,
        oppgave.id,
        "task",
      );

      // F3.4: POSISJON-basert autorisasjon — rettigheten følger hvem som har ballen (se
      // verifiserRetningsrett). 1b B-gaten fjernet: HMS ruter nå via posisjon → null-medlem-
      // bestillerboksen (E1) er ikke lenger et autorisasjonsproblem. Medlemmer lastes her og
      // gjenbrukes av rutingen nedenfor.
      const flytMedlemmer = await hentFlytMedlemmer(ctx.prisma, oppgave.dokumentflytId);
      await verifiserRetningsrett(
        ctx.userId,
        projectId,
        flytMedlemmer,
        oppgave.aktivPosisjon,
        input.nyStatus,
        oppgave.status, // fra-status: skiller trekk tilbake (received→draft) fra gjenåpne (terminal→draft)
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
        const nummer = oppgave.template?.prefix && oppgave.number
          ? `${oppgave.template.prefix}-${String(oppgave.number).padStart(3, "0")}`
          : undefined;
        void sendDokumentVarsling({
          til: eposter,
          dokumentType: "oppgave",
          dokumentTittel: oppgave.title ?? "Uten tittel",
          dokumentNummer: nummer,
          prosjektNavn: oppgave.bestillerFaggruppe?.project?.name ?? oppgave.template?.project?.name ?? "",
          prosjektId: projectId,
          dokumentId: oppgave.id,
          avsenderNavn: avsender?.name ?? "Ukjent",
          kommentar: input.kommentar,
          erVideresending,
        });
      };

      // Bygg snapshot for tidslinje-kontekst
      const snapshot = await byggTransferSnapshot({
        senderId: ctx.userId,
        projektId: projectId,
        dokumentStatus: oppgave.status,
        bestillerFaggruppeId: oppgave.bestillerFaggruppeId,
        utforerFaggruppeId: oppgave.utforerFaggruppeId,
        dokumentflytId: oppgave.dokumentflytId,
      });

      // Utled ny eier basert på mottaker:
      // Person → personen. Gruppe → gruppens hovedansvarlig. Fallback: beholder gjeldende.
      const utledNyEier = async (recipientUserId?: string | null, recipientGroupId?: string | null): Promise<string | undefined> => {
        if (recipientUserId) return recipientUserId;
        if (recipientGroupId && oppgave.dokumentflytId) {
          const gruppemedlem = await ctx.prisma.dokumentflytMedlem.findFirst({
            where: {
              ...aktivtMedlemWhere,
              dokumentflytId: oppgave.dokumentflytId,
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
        if (input.dokumentflytId && input.dokumentflytId !== oppgave.dokumentflytId) {
          // Bundet flyt (fabel-tegning 2026-09-16, Kenneth-gatet): en flyt merket `bundet`
          // holder dokumentene sine — flyt-BYTTE ut av den er forbudt for ALLE i prosjektet.
          // Egenskap VED FLYTEN, ikke en rettighet (kanByttFlyt er urørt). Videresend INNEN egen
          // flyt endrer ikke dokumentflytId → treffer ikke denne grenen og går fritt gjennom.
          // Samme feilkode som slettObjekt/↻-sperren (PRECONDITION_FAILED).
          if (oppgave.dokumentflytId) {
            const naavaerendeFlyt = await ctx.prisma.dokumentflyt.findUnique({
              where: { id: oppgave.dokumentflytId },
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
                recipientUserId: oppgave.recipientUserId,
                recipientGroupId: oppgave.recipientGroupId,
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
        // server styrer. Samme mønster som ved oppretting (oppgave.ts:382-396).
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
          bestillerUserId: oppgave.bestillerUserId,
        });
        effektivRecipientUserId = sikretVideresending.recipientUserId;

        const gammelFaggruppeNavn = oppgave.utforerFaggruppe?.name ?? "Ukjent";
        const nyEier = await utledNyEier(effektivRecipientUserId, effektivRecipientGroupId);

        // F3.1: videresend endrer IKKE status — kun aktivPosisjon flyttes (retning=paatvers).
        const forwardLedd = await hentPosisjonsLedd(
          ctx.prisma,
          flytBytteData?.dokumentflytId ?? oppgave.dokumentflytId,
        );
        const forwardFakta = beregnSkyggeFakta({
          effektivStatus: oppgave.status,
          nyStatusRaw: "forwarded",
          ledd: forwardLedd,
          recipientUserId: effektivRecipientUserId,
          recipientGroupId: effektivRecipientGroupId,
          bestillerUserId: oppgave.bestillerUserId,
        });

        const resultat = await ctx.prisma.$transaction(async (tx) => {
          const oppdatert = await tx.task.update({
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
              taskId: input.id,
              senderId: ctx.userId,
              fromStatus: oppgave.status,
              toStatus: oppgave.status,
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

      if (!isValidStatusTransition(oppgave.status, input.nyStatus)) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `Ugyldig statusovergang fra "${oppgave.status}" til "${input.nyStatus}"`,
        });
      }

      // P2 (Kenneth-vedtak 2026-07-21): Besvar/Send tilbake/Avvis krever ikke-tom
      // begrunnelse (statusKreverBegrunnelse — delt kilde, samme regel som klienten).
      // Gjenåpne-vedtak (2026-09-26): `fraStatus` skiller gjenåpne (terminal→draft, krever)
      // fra trekk tilbake (received→draft, krever ikke) — begge har nyStatus="draft".
      if (statusKreverBegrunnelse(input.nyStatus, oppgave.status) && !input.kommentar?.trim()) {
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

      // F3.3: POSISJON-basert ruting (Tolkning A). Send→nesteLedd (forover), Besvar→
      // forrigeBallLedd (retur bakover). Erstatter senderId/klient-input-hardkodingen.
      // § 2.4: draft-overgang (gjenåpne/trekk-tilbake) trenger handleren for gjenapnePosisjon.
      const aapner = input.nyStatus === "draft" ? await byggFlytBruker(ctx.userId, projectId) : null;
      const ruting = beregnRuting({
        nyStatus: input.nyStatus,
        effektivStatus,
        medlemmer: flytMedlemmer,
        naaPos: oppgave.aktivPosisjon,
        bestillerUserId: oppgave.bestillerUserId,
        fraStatus: oppgave.status,
        aapner,
      });
      // Ordre (7a): personmottakeren fra rutingen (f.eks. Besvar tilbake til bestiller) må være
      // aktivt medlem — ellers M3-regelen. Samme for e-postmottakeren ved terminal status.
      const sikretRuting = ruting.mottaker?.recipientUserId
        ? await sikreAktivMottaker(ctx.prisma, {
            projectId,
            recipientUserId: ruting.mottaker.recipientUserId,
            bestillerUserId: oppgave.bestillerUserId,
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
            bestillerUserId: oppgave.bestillerUserId,
          })
        : null;

      let eierOppdatering: { eierUserId: string } | Record<string, never> = {};
      if (nyMottaker) {
        const nyEier = await utledNyEier(nyMottaker.recipientUserId, nyMottaker.recipientGroupId);
        if (nyEier) eierOppdatering = { eierUserId: nyEier };
      }

      // Funn d: fryser dokumentet nå (terminal-transisjon), løs ventende vær-snapshot
      // for det LAGREDE befaringstidspunktet (archive-vær), ikke finaliseringstidspunktet.
      // Henting skjer FØR transaksjonen — aldri nettverk-I/O inne i en DB-transaksjon.
      const finaliserer = ruting.terminal != null && oppgave.terminal == null;
      const vaerOppdatering = finaliserer && oppgave.template?.objects
        ? await resolverVentendeVaer(
            (oppgave.data ?? {}) as Record<string, { verdi?: unknown; kommentar?: string; vedlegg?: unknown[] }>,
            oppgave.template.objects,
            hentVaerHourly,
          )
        : null;

      const resultat = await ctx.prisma.$transaction(async (tx) => {
        const oppdatert = await tx.task.update({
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
            taskId: input.id,
            senderId: ctx.userId,
            fromStatus: oppgave.status,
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
              taskId: input.id,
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

  // ---------- Dedikert HMS-løp (D1/D2, Ordre D) ----------
  // HMS-oppgaver (domain="hms", subdomain RUH/avvik) er et selvstendig løp ved
  // siden av dokumentflyten — egen tilstandsmaskin (sent → responded → closed,
  // + gjenåpne) og egen autorisasjon (verifiserHmsHandling), atskilt fra flytens
  // posisjons-baserte autorisasjon. Speiler checklist-versjonene i
  // sjekkliste.ts, men på task-tabellen (documentTransfer.taskId).

  /**
   * Besvar HMS-oppgave med obligatorisk begrunnelse (HMS-admin).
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
      const oppgave = await hentHmsOppgave(ctx.prisma, input.id);
      await verifiserHmsHandling(
        ctx.userId,
        {
          bestillerUserId: oppgave.bestillerUserId,
          status: oppgave.status,
          projectId: oppgave.template!.projectId,
        },
        "besvar",
      );

      // F3.3: HMS-besvar ruter via posisjon (forrigeBallLedd → Ledd 1 oppretter, E1 null-medlem→bestiller).
      const hmsMedlemmer = await hentFlytMedlemmer(ctx.prisma, oppgave.dokumentflytId);
      const hmsRuting = beregnRuting({
        nyStatus: "responded",
        effektivStatus: "responded",
        medlemmer: hmsMedlemmer,
        naaPos: oppgave.aktivPosisjon,
        bestillerUserId: oppgave.bestillerUserId,
      });
      // Dom (30) M1: avsluttet melder får verken ballen eller e-post (M3-regelen).
      const hmsMottakere = await sikreHmsMottakere(ctx.prisma, {
        projectId: oppgave.template!.projectId,
        bestillerUserId: oppgave.bestillerUserId,
        mottaker: hmsRuting.mottaker,
      });

      const resultat = await ctx.prisma.$transaction(async (tx) => {
        const oppdatert = await tx.task.update({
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
            taskId: input.id,
            senderId: ctx.userId,
            fromStatus: oppgave.status,
            toStatus: "responded",
            comment: medOmdirigeringsNotat(input.begrunnelse, hmsMottakere.omdirigert),
          },
        });
        return oppdatert;
      });

      // Varsle oppretteren om svaret.
      await sendHmsVarsel(ctx.prisma, {
        dokumentId: oppgave.id,
        tittel: oppgave.title,
        nummer: oppgave.number,
        prefix: oppgave.template!.prefix,
        projectId: oppgave.template!.projectId,
        prosjektNavn: oppgave.template!.project?.name ?? "",
        avsenderId: ctx.userId,
        recipientUserId: hmsMottakere.epostTil,
        kommentar: input.begrunnelse,
      });

      return resultat;
    }),

  /**
   * Returner HMS-sak til melder med spørsmål (HMS-admin). Tilstand: received → responded.
   * Spor 2 / 5c: behandler eier handlingen, men redigerer ALDRI melderens felt — i stedet
   * sendes ballen tilbake til melder-leddet (Ledd 1) med et spørsmål, og melder svarer via
   * «Tillegg fra melder» (`hmsTilfoyInformasjon`, lovlig i `responded`). Mekanisk lik
   * `hmsBesvar` (samme ruting tilbake til oppretter), men egen handling/intensjon +
   * obligatorisk spørsmål. Ingen ny status-enum (gjenbruker `responded`). Blokkerer IKKE
   * senere Lukk (behandler kan alltid avslutte — unngår deadlock om melder aldri svarer).
   */
  hmsReturner: protectedProcedure
    .input(
      z.object({
        id: z.string().uuid(),
        sporsmaal: z.string().trim().min(1, "Spørsmål er påkrevd"),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const oppgave = await hentHmsOppgave(ctx.prisma, input.id);
      await verifiserHmsHandling(
        ctx.userId,
        {
          bestillerUserId: oppgave.bestillerUserId,
          status: oppgave.status,
          projectId: oppgave.template!.projectId,
        },
        "returner",
      );

      // Ruter via posisjon tilbake til oppretter/Ledd 1 (E1 null-medlem → bestiller) — som hmsBesvar.
      const hmsMedlemmer = await hentFlytMedlemmer(ctx.prisma, oppgave.dokumentflytId);
      const hmsRuting = beregnRuting({
        nyStatus: "responded",
        effektivStatus: "responded",
        medlemmer: hmsMedlemmer,
        naaPos: oppgave.aktivPosisjon,
        bestillerUserId: oppgave.bestillerUserId,
      });
      // Dom (30) M1: avsluttet melder får verken ballen eller e-post (M3-regelen).
      const hmsMottakere = await sikreHmsMottakere(ctx.prisma, {
        projectId: oppgave.template!.projectId,
        bestillerUserId: oppgave.bestillerUserId,
        mottaker: hmsRuting.mottaker,
      });

      const resultat = await ctx.prisma.$transaction(async (tx) => {
        const oppdatert = await tx.task.update({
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
            taskId: input.id,
            senderId: ctx.userId,
            fromStatus: oppgave.status,
            toStatus: "responded",
            comment: medOmdirigeringsNotat(input.sporsmaal, hmsMottakere.omdirigert),
          },
        });
        return oppdatert;
      });

      // Varsle melderen om returen (spørsmålet).
      await sendHmsVarsel(ctx.prisma, {
        dokumentId: oppgave.id,
        tittel: oppgave.title,
        nummer: oppgave.number,
        prefix: oppgave.template!.prefix,
        projectId: oppgave.template!.projectId,
        prosjektNavn: oppgave.template!.project?.name ?? "",
        avsenderId: ctx.userId,
        recipientUserId: hmsMottakere.epostTil,
        kommentar: input.sporsmaal,
      });

      return resultat;
    }),

  /**
   * Lukk besvart HMS-oppgave (HMS-admin). Tilstand: received · responded → closed (terminal).
   */
  hmsLukk: protectedProcedure
    .input(
      z.object({
        id: z.string().uuid(),
        kommentar: z.string().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const oppgave = await hentHmsOppgave(ctx.prisma, input.id);
      await verifiserHmsHandling(
        ctx.userId,
        {
          bestillerUserId: oppgave.bestillerUserId,
          status: oppgave.status,
          projectId: oppgave.template!.projectId,
        },
        "lukk",
      );

      const resultat = await ctx.prisma.$transaction(async (tx) => {
        const oppdatert = await tx.task.update({
          where: { id: input.id },
          // F3.1/3.2: HMS-lukk → terminal lukket; status avledes (→ closed). aktivPosisjon uendret.
          data: { status: avledetStatus({ retning: "frem", terminal: "lukket", sendt: true }), terminal: "lukket", sendt: true },
        });
        await tx.documentTransfer.create({
          data: {
            taskId: input.id,
            senderId: ctx.userId,
            fromStatus: oppgave.status,
            toStatus: "closed",
            comment: input.kommentar?.trim() || undefined,
          },
        });
        return oppdatert;
      });

      // Dom (30) M1: e-post til melderen bare hvis melderen fortsatt er aktivt medlem.
      const { epostTil } = await sikreHmsMottakere(ctx.prisma, {
        projectId: oppgave.template!.projectId,
        bestillerUserId: oppgave.bestillerUserId,
        mottaker: null,
      });
      await sendHmsVarsel(ctx.prisma, {
        dokumentId: oppgave.id,
        tittel: oppgave.title,
        nummer: oppgave.number,
        prefix: oppgave.template!.prefix,
        projectId: oppgave.template!.projectId,
        prosjektNavn: oppgave.template!.project?.name ?? "",
        avsenderId: ctx.userId,
        recipientUserId: epostTil,
        kommentar: input.kommentar?.trim() || undefined,
      });

      return resultat;
    }),

  /**
   * Gjenåpne lukket HMS-oppgave (HMS-admin). Tilstand: closed → responded.
   */
  hmsGjenapne: protectedProcedure
    .input(
      z.object({
        id: z.string().uuid(),
        kommentar: z.string().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const oppgave = await hentHmsOppgave(ctx.prisma, input.id);
      await verifiserHmsHandling(
        ctx.userId,
        {
          bestillerUserId: oppgave.bestillerUserId,
          status: oppgave.status,
          projectId: oppgave.template!.projectId,
        },
        "gjenapne",
      );

      // Gjenåpne-vedtak (2026-09-26): gjenåpning krever begrunnelse — arkivet skal bære HVORFOR
      // et ferdig kvalitetsdokument åpnes. HMS ruter gjenåpne til `responded`, men regelen er
      // den delte gjenåpne-regelen (terminal→draft som kanonisk form), ikke responded-tilfeldet.
      if (statusKreverBegrunnelse("draft", oppgave.status) && !input.kommentar?.trim()) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Begrunnelse er påkrevd for denne handlingen",
        });
      }

      // F3.3: HMS-gjenåpne ruter via posisjon (terminal nulles, ball tilbake mot oppretter/Ledd 1).
      const hmsMedlemmer = await hentFlytMedlemmer(ctx.prisma, oppgave.dokumentflytId);
      const hmsRuting = beregnRuting({
        nyStatus: "responded",
        effektivStatus: "responded",
        medlemmer: hmsMedlemmer,
        naaPos: oppgave.aktivPosisjon,
        bestillerUserId: oppgave.bestillerUserId,
      });
      // Dom (30) M1: avsluttet melder får verken ballen eller e-post (M3-regelen).
      const hmsMottakere = await sikreHmsMottakere(ctx.prisma, {
        projectId: oppgave.template!.projectId,
        bestillerUserId: oppgave.bestillerUserId,
        mottaker: hmsRuting.mottaker,
      });

      const resultat = await ctx.prisma.$transaction(async (tx) => {
        const oppdatert = await tx.task.update({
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
            taskId: input.id,
            senderId: ctx.userId,
            fromStatus: oppgave.status,
            toStatus: "responded",
            comment: medOmdirigeringsNotat(input.kommentar?.trim() || "Gjenåpnet", hmsMottakere.omdirigert),
          },
        });
        return oppdatert;
      });

      await sendHmsVarsel(ctx.prisma, {
        dokumentId: oppgave.id,
        tittel: oppgave.title,
        nummer: oppgave.number,
        prefix: oppgave.template!.prefix,
        projectId: oppgave.template!.projectId,
        prosjektNavn: oppgave.template!.project?.name ?? "",
        avsenderId: ctx.userId,
        recipientUserId: hmsMottakere.epostTil,
        kommentar: input.kommentar?.trim() || undefined,
      });

      return resultat;
    }),

  /**
   * Tilføy informasjon til HMS-oppgave (kun oppretter). Alltid append — det
   * sendte redigeres aldri. Endrer IKKE tilstand (dialog fortsetter der den er).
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
      const oppgave = await hentHmsOppgave(ctx.prisma, input.id);
      await verifiserHmsHandling(
        ctx.userId,
        {
          bestillerUserId: oppgave.bestillerUserId,
          status: oppgave.status,
          projectId: oppgave.template!.projectId,
        },
        "tilfoyInformasjon",
      );

      // Append som transfer-rad uten statusendring (fromStatus === toStatus).
      const transfer = await ctx.prisma.documentTransfer.create({
        data: {
          taskId: input.id,
          senderId: ctx.userId,
          fromStatus: oppgave.status,
          toStatus: oppgave.status,
          comment: input.kommentar,
        },
      });

      // Varsle HMS-gruppen (HMS-admin). recipientGroupId settes ved opprett.
      if (oppgave.recipientGroupId) {
        await sendHmsVarsel(ctx.prisma, {
          dokumentId: oppgave.id,
          tittel: oppgave.title,
          nummer: oppgave.number,
          prefix: oppgave.template!.prefix,
          projectId: oppgave.template!.projectId,
          prosjektNavn: oppgave.template!.project?.name ?? "",
          avsenderId: ctx.userId,
          recipientGroupId: oppgave.recipientGroupId,
          kommentar: input.kommentar,
        });
      }

      return transfer;
    }),

  /**
   * Send inn HMS-utkast / send tilbake til behandler etter Returner (melder). Spor 2 / 5a.
   * Melder eier innholdet: oppretter fyller ut som utkast (draft) og sender selv → ballen
   * går til Behandler-ledd (Ledd 2 = HMS-gruppe) og feltene låses (5b). Samme handling brukes
   * når behandler har returnert saken (responded, ball hos melder): melder retter og sender
   * tilbake. Tilstand: draft | responded → received. Migrerings-fri (gjenbruker eksisterende
   * status/posisjon). Transfer-raden gir SPORet behandler trenger (Blokk 10-krav): draft→received
   * = første innsending, responded→received = revidert-og-sendt-tilbake — synlig i tidslinja.
   */
  hmsSendInn: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      const oppgave = await hentHmsOppgave(ctx.prisma, input.id);
      await verifiserHmsHandling(
        ctx.userId,
        {
          bestillerUserId: oppgave.bestillerUserId,
          status: oppgave.status,
          projectId: oppgave.template!.projectId,
        },
        "sendInn",
      );

      // Skiller retur-svar (revisjon) fra første innsending — kun for transfer-sporet.
      const erRetur = oppgave.status === "responded";

      const resultat = await ctx.prisma.$transaction(async (tx) => {
        const oppdatert = await tx.task.update({
          where: { id: input.id },
          data: {
            // F3.2: status avledes — sendt → received («Hos behandler»). Ball til Ledd 2
            // (HMS-gruppe) når flyt finnes; flyt-løs HMS beholder posisjonen (undefined).
            status: avledetStatus({ terminal: null, retning: null, sendt: true }),
            sendt: true,
            aktivPosisjon: oppgave.dokumentflytId ? 2 : oppgave.aktivPosisjon,
            retning: null,
            terminal: null,
          },
        });
        await tx.documentTransfer.create({
          data: {
            taskId: input.id,
            senderId: ctx.userId,
            fromStatus: oppgave.status, // draft (første) | responded (retur/revisjon)
            toStatus: "received",
            comment: erRetur ? "Revidert og sendt tilbake til behandler" : "Sendt inn til behandling",
          },
        });
        return oppdatert;
      });

      // Varsle Behandler-ledd (HMS-gruppen) — saken er nå live hos behandler.
      if (oppgave.recipientGroupId) {
        await sendHmsVarsel(ctx.prisma, {
          dokumentId: oppgave.id,
          tittel: oppgave.title,
          nummer: oppgave.number,
          prefix: oppgave.template!.prefix,
          projectId: oppgave.template!.projectId,
          prosjektNavn: oppgave.template!.project?.name ?? "",
          avsenderId: ctx.userId,
          recipientGroupId: oppgave.recipientGroupId,
        });
      }

      return resultat;
    }),

  // Slett oppgave (myk — legges i papirkurv, kan gjenopprettes i 90 dager). Kun utkast/lukket.
  slett: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      const oppgave = await ctx.prisma.task.findUniqueOrThrow({
        where: { id: input.id },
        include: {
          bestillerFaggruppe: { select: { projectId: true } },
          template: { select: { domain: true, projectId: true } },
        },
      });

      await verifiserDokumentTilgang(
        ctx.userId,
        hentProjectId(oppgave),
        oppgave.bestillerFaggruppeId,
        oppgave.utforerFaggruppeId,
        oppgave.template?.domain,
        oppgave.id,
        "task",
      );

      // Slettevakt (Lukk-som-slette-port, Kenneth-vedtak 2026-08-21): kun `draft`
      // ELLER `closed` — alt annet gjennom Lukk først. `cancelled` (uoppnåelig) ut.
      if (oppgave.status !== "draft" && oppgave.status !== "closed") {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Lukk dokumentet først, så kan det slettes",
        });
      }

      // Myk slett: behold relasjoner intakt for Gjenopprett. Ekte delete() kun via
      // «Slett endelig» (papirkurv-routeren) eller 90-dagers sweep.
      await ctx.prisma.task.update({
        where: { id: input.id },
        data: { deletedAt: new Date(), deletedById: ctx.userId },
      });
      return { success: true };
    }),

  // Bytt eier av oppgave — kun prosjekteier eller registrator/admin
  byttEier: protectedProcedure
    .input(
      z.object({
        id: z.string().uuid(),
        nyEierUserId: z.string().uuid(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const oppgave = await ctx.prisma.task.findUniqueOrThrow({
        where: { id: input.id },
        include: {
          bestillerFaggruppe: { select: { projectId: true } },
        },
      });

      const projectId = hentProjectId(oppgave);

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

      // Valider at ny eier tilhører samme faggruppe
      const nyEierMedlem = await ctx.prisma.projectMember.findFirst({
        where: {
          userId: input.nyEierUserId,
          projectId,
          ...(oppgave.bestillerFaggruppeId ? { faggruppeKoblinger: { some: { faggruppeId: oppgave.bestillerFaggruppeId, ...aktivtMedlemWhere } } } : {}),
        },
      });

      if (!nyEierMedlem) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Ny eier må tilhøre samme faggruppe som dokumentet",
        });
      }

      return ctx.prisma.task.update({
        where: { id: input.id },
        data: { eierUserId: input.nyEierUserId },
      });
    }),

  // Flytt oppgave til en annen dokumentflyt (Sentralbord)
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
      const oppgave = await ctx.prisma.task.findUniqueOrThrow({
        where: { id: input.id },
        include: {
          utforerFaggruppe: { select: { name: true } },
          bestillerFaggruppe: { select: { projectId: true } },
          template: { select: { projectId: true } },
        },
      });
      if (hentProjectId(oppgave) !== input.projectId) {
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
      const _erAdmin = tillatelser.has("create_checklists") && tillatelser.has("create_tasks");
      const erRegistrator = tillatelser.has("create_checklists") || tillatelser.has("create_tasks");

      // Sjekk om bruker er prosjektadmin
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
      if (!tillattStatus.includes(oppgave.status)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Kan ikke flytte dokumenter med status: " + oppgave.status });
      }

      if (!nyFlyt.faggruppeId) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Dokumentflyten mangler faggruppe" });
      }

      const gammelFaggruppeNavn = oppgave.utforerFaggruppe?.name ?? "Ukjent";
      const nyFaggruppeNavn = nyFlyt.faggruppe?.name ?? "Ukjent";
      const brukerNavn = bruker?.name ?? "Ukjent";

      // Ordre (7a): mottaker fra en gammel medlemsliste → innsender (M3-regelen), ellers ingen person.
      const sikret = await sikreAktivMottaker(ctx.prisma, {
        projectId: input.projectId,
        recipientUserId: input.recipientUserId,
        bestillerUserId: oppgave.bestillerUserId,
      });

      return ctx.prisma.$transaction(async (tx) => {
        // Oppdater oppgaven
        await tx.task.update({
          where: { id: input.id },
          data: {
            dokumentflytId: input.nyDokumentflytId,
            utforerFaggruppeId: nyFlyt.faggruppeId!,
            recipientUserId: sikret.recipientUserId,
          },
        });

        // Systemlogg via DocumentTransfer
        await tx.documentTransfer.create({
          data: {
            taskId: input.id,
            senderId: ctx.userId,
            recipientUserId: sikret.recipientUserId ?? undefined,
            recipientGroupId: input.recipientGroupId,
            fromStatus: oppgave.status,
            toStatus: oppgave.status,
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

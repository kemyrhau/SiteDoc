import { z } from "zod";
import { router, protectedProcedure } from "../trpc/trpc";
import { verifiserProsjektmedlem } from "../trpc/tilgangskontroll";
import { byggTilgangsFilter } from "../trpc/tilgangskontroll";
import { signerBilder } from "../utils/vedleggSignering";
import { byggeplassFilterViaTegning, byggeplassFilterDirekte } from "../services/byggeplassFilter";
import { kanoniserForSletting } from "../utils/hmac";
import { krevRedigerbarDokumentstatus } from "../services/galleriStatusVakt";
import { lagForImageRad } from "../services/vedleggUrl";

/**
 * S1 Fase 1b myk validering (STEG 2): bilder skal lastes opp til uploads/privat/.
 * Web sender allerede `?privat=1` (umiddelbar effekt ved deploy); mobil sender det
 * først etter et nytt EAS-bygg. Serveren kan IKKE skille gammel/ny mobil-klient
 * (ingen versjons-header), så vi AKSEPTERER begge stier nå og logger kun en
 * advarsel ved åpen sti — så adopsjonen kan følges før innstramming.
 *
 * 🔴 STEG 4 (hard validering) — etter at EAS-bygget med privat-bilde-opplasting er
 * rullet ut og adoptert: gjør `fileUrl` til en Zod-refine som KREVER
 * `/uploads/privat/`-prefiks. Se relay/inbox-opus-mobil-device.md S1 Fase 1b.
 */
function advarVedApenBildeSti(fileUrl: string, kontekst: string): void {
  if (!fileUrl.startsWith("/uploads/privat/")) {
    console.warn(
      `[S1-1b] Bilde lastet opp til ÅPEN sti (${kontekst}): ${fileUrl} — ` +
        `sannsynligvis en mobil-klient før EAS-bygget med privat-opplasting. Aksepteres (steg 2), hard validering kommer (steg 4).`,
    );
  }
}

/** Dokumentets `data` hentes bare for å slå opp annoteringslaget (A5) — aldri med i svaret. */
function utenData<T extends { data: unknown }>({ data: _data, ...resten }: T): Omit<T, "data"> {
  return resten;
}

export const bildeRouter = router({
  hentForProsjekt: protectedProcedure
    .input(
      z.object({
        projectId: z.string().uuid(),
        byggeplassId: z.string().uuid().optional(),
      }),
    )
    .query(async ({ ctx, input }) => {
      await verifiserProsjektmedlem(ctx.userId, input.projectId);
      const tilgangsFilter = await byggTilgangsFilter(ctx.userId, input.projectId);

      // Hent bilder via sjekklister
      const sjekklisteBilder = await ctx.prisma.image.findMany({
        where: {
          checklistId: { not: null },
          checklist: {
            template: { projectId: input.projectId },
            // Byggeplass-tilhørighet (mykt), regel i byggeplassFilter.ts.
            ...(byggeplassFilterDirekte(input.byggeplassId) ?? {}),
            ...(tilgangsFilter ?? {}),
          },
        },
        include: {
          checklist: {
            select: {
              id: true,
              status: true,
              number: true,
              // Kun for å slå opp annoteringslaget (A5); sendes aldri ut (`medLag`).
              data: true,
              drawingId: true,
              byggeplassId: true,
              byggeplass: { select: { id: true, name: true } },
              drawing: {
                select: {
                  id: true,
                  name: true,
                  floor: true,
                  geoReference: true,
                  fileUrl: true,
                  fileType: true,
                  byggeplassId: true,
                },
              },
              template: {
                select: {
                  id: true,
                  prefix: true,
                  name: true,
                },
              },
            },
          },
        },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
      });

      // Hent bilder via oppgaver
      const oppgaveBilder = await ctx.prisma.image.findMany({
        where: {
          taskId: { not: null },
          task: {
            template: { projectId: input.projectId },
            // Byggeplass-tilhørighet (mykt, 4 ledd: egen byggeplass, ellers via tegning), regel i byggeplassFilter.ts.
            ...(byggeplassFilterViaTegning(input.byggeplassId) ?? {}),
            ...(tilgangsFilter ?? {}),
          },
        },
        include: {
          task: {
            select: {
              id: true,
              title: true,
              status: true,
              number: true,
              // Kun for å slå opp annoteringslaget (A5); sendes aldri ut (`medLag`).
              data: true,
              drawingId: true,
              positionX: true,
              positionY: true,
              drawing: {
                select: {
                  id: true,
                  name: true,
                  floor: true,
                  geoReference: true,
                  fileUrl: true,
                  fileType: true,
                  byggeplassId: true,
                  // Byggeplass-navn for tilhørighets-badge i galleriet (oppgave-veien
                  // har byggeplass via tegning, ikke direkte) — se bilder/page.tsx.
                  byggeplass: { select: { id: true, name: true } },
                },
              },
              template: {
                select: {
                  id: true,
                  prefix: true,
                  name: true,
                },
              },
            },
          },
        },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
      });

      // S1 Fase 1b: signér fileUrl ved emisjon (privat-bilder). No-op for åpne URL-er.
      return {
        sjekklisteBilder: signerBilder(
          sjekklisteBilder.map(({ checklist, ...b }) => ({
            ...b,
            lag: lagForImageRad(b, checklist?.data),
            checklist: checklist ? utenData(checklist) : null,
          })),
        ),
        oppgaveBilder: signerBilder(
          oppgaveBilder.map(({ task, ...b }) => ({
            ...b,
            lag: lagForImageRad(b, task?.data),
            task: task ? utenData(task) : null,
          })),
        ),
      };
    }),

  opprettForSjekkliste: protectedProcedure
    .input(
      z.object({
        checklistId: z.string().uuid(),
        // Klient-generert vedlegg-id — idempotens-nøkkel. Valgfri: eldre mobil-
        // klienter (før EAS-bygget som sender den) utelater den og treffer da den
        // ikke-idempotente create-fallbacken under.
        vedleggId: z.string().optional(),
        fileUrl: z.string(),
        fileName: z.string(),
        fileSize: z.number().int(),
        gpsLat: z.number().optional(),
        gpsLng: z.number().optional(),
        gpsEnabled: z.boolean().default(true),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const sjekkliste = await ctx.prisma.checklist.findUniqueOrThrow({
        where: { id: input.checklistId },
        include: { template: { select: { projectId: true } } },
      });
      await verifiserProsjektmedlem(ctx.userId, sjekkliste.template.projectId);
      // Godkjent-lås: ingen nye bilder på en avsluttet rapport (Kenneth-vedtak 2026-10-21).
      krevRedigerbarDokumentstatus(sjekkliste.status);
      advarVedApenBildeSti(input.fileUrl, "opprettForSjekkliste");

      const felter = {
        checklistId: input.checklistId,
        fileUrl: input.fileUrl,
        fileName: input.fileName,
        fileSize: input.fileSize,
        gpsLat: input.gpsLat ?? null,
        gpsLng: input.gpsLng ?? null,
        gpsEnabled: input.gpsEnabled,
      };

      // Fallback: uten vedleggId kan vi ikke dedupe → blind create (dagens atferd,
      // eldre klienter). 🔴 Eksplisitt gren, ikke implisitt: fjernes når alle
      // mobil-klienter sender vedleggId (etter neste EAS-bygg + adopsjon).
      if (!input.vedleggId) {
        return ctx.prisma.image.create({ data: felter });
      }

      // Idempotent: retry av samme foto (kø, mistet svar) treffer samme rad.
      return ctx.prisma.image.upsert({
        where: { vedleggId: input.vedleggId },
        create: { ...felter, vedleggId: input.vedleggId },
        update: felter,
      });
    }),

  opprettForOppgave: protectedProcedure
    .input(
      z.object({
        taskId: z.string().uuid(),
        // Se opprettForSjekkliste: idempotens-nøkkel, valgfri for eldre klienter.
        vedleggId: z.string().optional(),
        fileUrl: z.string(),
        fileName: z.string(),
        fileSize: z.number().int(),
        gpsLat: z.number().optional(),
        gpsLng: z.number().optional(),
        gpsEnabled: z.boolean().default(true),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const oppgave = await ctx.prisma.task.findUniqueOrThrow({
        where: { id: input.taskId },
        include: { template: { select: { projectId: true } } },
      });
      if (!oppgave.template) {
        throw new Error("Oppgaven mangler mal-tilknytning");
      }
      await verifiserProsjektmedlem(ctx.userId, oppgave.template.projectId);
      // Godkjent-lås: ingen nye bilder på en avsluttet rapport (Kenneth-vedtak 2026-10-21).
      krevRedigerbarDokumentstatus(oppgave.status);
      advarVedApenBildeSti(input.fileUrl, "opprettForOppgave");

      const felter = {
        taskId: input.taskId,
        fileUrl: input.fileUrl,
        fileName: input.fileName,
        fileSize: input.fileSize,
        gpsLat: input.gpsLat ?? null,
        gpsLng: input.gpsLng ?? null,
        gpsEnabled: input.gpsEnabled,
      };

      // Fallback: uten vedleggId → blind create (dagens atferd, eldre klienter).
      // 🔴 Eksplisitt gren; fjernes når alle klienter sender vedleggId.
      if (!input.vedleggId) {
        return ctx.prisma.image.create({ data: felter });
      }

      // Idempotent: retry av samme foto treffer samme rad.
      return ctx.prisma.image.upsert({
        where: { vedleggId: input.vedleggId },
        create: { ...felter, vedleggId: input.vedleggId },
        update: felter,
      });
    }),

  // Oppdater bilderekkefølge (batch)
  oppdaterRekkefolge: protectedProcedure
    .input(
      z.object({
        projectId: z.string().uuid(),
        bilder: z.array(z.object({ id: z.string().uuid(), sortOrder: z.number().int() })),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      await verifiserProsjektmedlem(ctx.userId, input.projectId);
      await ctx.prisma.$transaction(
        input.bilder.map((b) =>
          ctx.prisma.image.update({ where: { id: b.id }, data: { sortOrder: b.sortOrder } }),
        ),
      );
      return { oppdatert: input.bilder.length };
    }),

  // Slett bilde(r) basert på fil-URL
  slettMedUrl: protectedProcedure
    .input(z.object({ fileUrl: z.string(), projectId: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      await verifiserProsjektmedlem(ctx.userId, input.projectId);
      // 🔴 D2-invariant: klienten kan sende en SIGNERT URL (?exp=&sig=) eller en
      // sti-variant. Lagret fileUrl er kanonisk uten query → kanoniser bort query
      // + sti-varianter før EKSAKT-match, ellers feiler slettingen stille. Nå som
      // HELE `/uploads/` signeres ved emisjon (Fase 1b), passerer alle vedlegg-
      // URL-er denne veien signert. Vernet er testet (bilde-slett-signert.test.ts).
      const renUrl = kanoniserForSletting(input.fileUrl);
      // Godkjent-lås (Kenneth-vedtak 2026-10-21): et bilde som henger på en avsluttet
      // rapport kan ikke slettes. Les statusen til dokumentet(ene) treffet tilhører FØR
      // slettingen — treffer ÉN av dem en terminal rapport, avvises hele kallet (ingen
      // delvis sletting). Rør bildet ingen rapport (begge null, lager ingen i dag), passerer det.
      const treff = await ctx.prisma.image.findMany({
        where: { fileUrl: renUrl },
        select: {
          checklist: { select: { status: true } },
          task: { select: { status: true } },
        },
      });
      for (const bilde of treff) {
        krevRedigerbarDokumentstatus(bilde.checklist?.status ?? bilde.task?.status);
      }
      const resultat = await ctx.prisma.image.deleteMany({
        where: { fileUrl: renUrl },
      });
      return { slettet: resultat.count };
    }),
});

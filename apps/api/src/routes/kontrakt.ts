import { z } from "zod";
import { router, protectedProcedure } from "../trpc/trpc";
import { verifiserProsjektmedlem } from "../trpc/tilgangskontroll";
import { krevProsjektModul } from "../services/modul/krevProsjektModul";
import { verifiserByggeplassIProsjekt } from "../services/tegningVakt";

export const kontraktRouter = router({
  hentForProsjekt: protectedProcedure
    .input(z.object({ projectId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      await verifiserProsjektmedlem(ctx.userId, input.projectId);
      return ctx.prisma.ftdKontrakt.findMany({
        where: { projectId: input.projectId },
        include: {
          byggeplass: { select: { id: true, name: true, number: true } },
          _count: { select: { faggrupper: true, dokumenter: true } },
        },
        orderBy: { createdAt: "asc" },
      });
    }),

  opprett: protectedProcedure
    .input(
      z.object({
        projectId: z.string().uuid(),
        navn: z.string().min(1),
        kontraktType: z.enum(["8405", "8406", "8407"]).optional(),
        byggherre: z.string().optional(),
        entreprenor: z.string().optional(),
        byggeplassId: z.string().uuid().optional(),
        hmsSamordningsgruppe: z.string().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      await verifiserProsjektmedlem(ctx.userId, input.projectId);
      await krevProsjektModul(input.projectId, "okonomi");
      // ORDRE 29 #14: byggeplassen MÅ tilhøre prosjektet.
      if (input.byggeplassId) {
        await verifiserByggeplassIProsjekt(ctx.prisma, input.byggeplassId, input.projectId);
      }
      return ctx.prisma.ftdKontrakt.create({
        data: {
          projectId: input.projectId,
          navn: input.navn,
          kontraktType: input.kontraktType ?? null,
          byggherre: input.byggherre ?? null,
          entreprenor: input.entreprenor ?? null,
          byggeplassId: input.byggeplassId ?? null,
          hmsSamordningsgruppe: input.hmsSamordningsgruppe ?? null,
        },
      });
    }),

  oppdater: protectedProcedure
    .input(
      z.object({
        id: z.string(),
        navn: z.string().min(1).optional(),
        kontraktType: z.enum(["8405", "8406", "8407"]).nullable().optional(),
        byggherre: z.string().nullable().optional(),
        entreprenor: z.string().nullable().optional(),
        byggeplassId: z.string().uuid().nullable().optional(),
        hmsSamordningsgruppe: z.string().nullable().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { id, ...data } = input;
      // Firmagrense: resolver projectId fra kontrakten og verifiser medlemskap.
      // Uten dette kunne enhver innlogget bruker endre et annet firmas kontrakt
      // ved å kjenne id-en (tenant-lekkasje funnet 2026-09-06).
      const kontrakt = await ctx.prisma.ftdKontrakt.findUniqueOrThrow({
        where: { id },
        select: { projectId: true },
      });
      await verifiserProsjektmedlem(ctx.userId, kontrakt.projectId);
      await krevProsjektModul(kontrakt.projectId, "okonomi");
      // ORDRE 29 #14: ny byggeplass MÅ tilhøre kontraktens prosjekt. `null` = fjern, ingen sjekk.
      if (data.byggeplassId) {
        await verifiserByggeplassIProsjekt(ctx.prisma, data.byggeplassId, kontrakt.projectId);
      }
      return ctx.prisma.ftdKontrakt.update({
        where: { id },
        data,
      });
    }),

  slett: protectedProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      // Firmagrense FØR kaskaden: sletting nuller kontraktId på faggrupper og
      // dokumenter, så en uautorisert id kunne løsrevet et annet firmas koblinger
      // (tenant-lekkasje funnet 2026-09-06).
      const kontrakt = await ctx.prisma.ftdKontrakt.findUniqueOrThrow({
        where: { id: input.id },
        select: { projectId: true },
      });
      await verifiserProsjektmedlem(ctx.userId, kontrakt.projectId);
      await krevProsjektModul(kontrakt.projectId, "okonomi");
      // Fjern kontrakt-kobling fra faggrupper og dokumenter først
      await ctx.prisma.faggruppe.updateMany({
        where: { kontraktId: input.id },
        data: { kontraktId: null },
      });
      await ctx.prisma.ftdDocument.updateMany({
        where: { kontraktId: input.id },
        data: { kontraktId: null },
      });
      return ctx.prisma.ftdKontrakt.delete({ where: { id: input.id } });
    }),
});

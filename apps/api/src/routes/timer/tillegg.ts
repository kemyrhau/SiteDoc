import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { Prisma } from "@sitedoc/db-timer";
import { router, protectedProcedure } from "../../trpc/trpc";
import { autoriserAdminForFirma, resolverOrgFraInput } from "../../trpc/tilgangskontroll";
import { krevTimerAktivert } from "../../services/timer";
import { TILLEGG_PROSJEKTKRAV } from "@sitedoc/shared";

const TYPE_VERDIER = ["avhuking", "antall"] as const;

// Steg 1b Fase C — orgId er påkrevd. Klienten må sende `valgtFirma.id`.
async function verifiserFirmaAdmin(userId: string, inputOrgId: string): Promise<string> {
  await autoriserAdminForFirma(userId, inputOrgId);
  return inputOrgId;
}

export const tilleggRouter = router({
  list: protectedProcedure
    .input(
      z
        .object({
          inkluderInaktiv: z.boolean().default(false),
          organizationId: z.string().uuid().optional(),
        })
        .optional(),
    )
    .query(async ({ ctx, input }) => {
      const orgId = await resolverOrgFraInput(ctx.userId, input?.organizationId);
      const inkluderInaktiv = input?.inkluderInaktiv ?? false;

      return ctx.prismaTimer.tillegg.findMany({
        where: {
          organizationId: orgId,
          ...(inkluderInaktiv ? {} : { aktiv: true }),
        },
        orderBy: [{ rekkefolge: "asc" }, { navn: "asc" }],
      });
    }),

  opprett: protectedProcedure
    .input(
      z.object({
        type: z.enum(TYPE_VERDIER),
        kode: z.string().max(50).nullable().optional(),
        navn: z.string().min(1).max(255),
        prisMotKunde: z.number().nullable().optional(),
        internkostnad: z.number().nullable().optional(),
        skalEksporteres: z.boolean().optional(),
        tvungenKommentar: z.boolean().optional(),
        // Vedtak punkt 10: hva tillegget føres mot. Utelatt = forvalg/urørt.
        prosjektkrav: z.enum(TILLEGG_PROSJEKTKRAV).optional(),
        rekkefolge: z.number().int().optional(),
        organizationId: z.string().uuid(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const orgId = await verifiserFirmaAdmin(ctx.userId, input.organizationId);
      await krevTimerAktivert(orgId);

      try {
        return await ctx.prismaTimer.tillegg.create({
          data: {
            organizationId: orgId,
            type: input.type,
            kode: input.kode?.trim() || null,
            navn: input.navn.trim(),
            prisMotKunde: input.prisMotKunde ?? null,
            internkostnad: input.internkostnad ?? null,
            skalEksporteres: input.skalEksporteres ?? true,
            tvungenKommentar: input.tvungenKommentar ?? false,
            prosjektkrav: input.prosjektkrav ?? "prosjekt",
            rekkefolge: input.rekkefolge ?? 0,
          },
        });
      } catch (e) {
        if (
          e instanceof Prisma.PrismaClientKnownRequestError &&
          e.code === "P2002"
        ) {
          throw new TRPCError({
            code: "CONFLICT",
            message: `Tillegg med kode «${input.kode}» finnes allerede`,
          });
        }
        throw e;
      }
    }),

  oppdater: protectedProcedure
    .input(
      z.object({
        id: z.string().uuid(),
        type: z.enum(TYPE_VERDIER).optional(),
        kode: z.string().max(50).nullable().optional(),
        navn: z.string().min(1).max(255).optional(),
        prisMotKunde: z.number().nullable().optional(),
        internkostnad: z.number().nullable().optional(),
        skalEksporteres: z.boolean().optional(),
        tvungenKommentar: z.boolean().optional(),
        // Vedtak punkt 10: hva tillegget føres mot. Utelatt = forvalg/urørt.
        prosjektkrav: z.enum(TILLEGG_PROSJEKTKRAV).optional(),
        rekkefolge: z.number().int().optional(),
        aktiv: z.boolean().optional(),
        organizationId: z.string().uuid(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const orgId = await verifiserFirmaAdmin(ctx.userId, input.organizationId);

      const eksisterende = await ctx.prismaTimer.tillegg.findFirst({
        where: { id: input.id, organizationId: orgId },
      });
      if (!eksisterende) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Tillegg finnes ikke eller tilhører ikke ditt firma",
        });
      }

      const data: Prisma.TilleggUpdateInput = {};
      if (input.type !== undefined) data.type = input.type;
      if (input.kode !== undefined) data.kode = input.kode?.trim() || null;
      if (input.navn !== undefined) data.navn = input.navn.trim();
      if (input.prisMotKunde !== undefined) data.prisMotKunde = input.prisMotKunde;
      if (input.internkostnad !== undefined) data.internkostnad = input.internkostnad;
      if (input.skalEksporteres !== undefined) data.skalEksporteres = input.skalEksporteres;
      if (input.tvungenKommentar !== undefined) data.tvungenKommentar = input.tvungenKommentar;
      if (input.prosjektkrav !== undefined) data.prosjektkrav = input.prosjektkrav;
      if (input.rekkefolge !== undefined) data.rekkefolge = input.rekkefolge;
      if (input.aktiv !== undefined) data.aktiv = input.aktiv;

      try {
        return await ctx.prismaTimer.tillegg.update({
          where: { id: input.id },
          data,
        });
      } catch (e) {
        if (
          e instanceof Prisma.PrismaClientKnownRequestError &&
          e.code === "P2002"
        ) {
          throw new TRPCError({
            code: "CONFLICT",
            message: "Et annet tillegg har allerede denne koden",
          });
        }
        throw e;
      }
    }),

  // Soft-delete (Restrict-FK på SheetTillegg)
  deaktiver: protectedProcedure
    .input(z.object({
      id: z.string().uuid(),
      organizationId: z.string().uuid(),
    }))
    .mutation(async ({ ctx, input }) => {
      const orgId = await verifiserFirmaAdmin(ctx.userId, input.organizationId);

      const eksisterende = await ctx.prismaTimer.tillegg.findFirst({
        where: { id: input.id, organizationId: orgId },
      });
      if (!eksisterende) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Tillegg finnes ikke eller tilhører ikke ditt firma",
        });
      }

      return ctx.prismaTimer.tillegg.update({
        where: { id: input.id },
        data: { aktiv: false },
      });
    }),
});

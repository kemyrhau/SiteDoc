import { z } from "zod";
import { router, protectedProcedure } from "../../trpc/trpc";
import { autoriserAdminForFirma } from "../../trpc/tilgangskontroll";
import { krevTimerAktivert } from "../../services/timer";
import { HELG_DAGTYPER, type HelgDagtype } from "@sitedoc/shared";

/**
 * H1a (B79): firmaets norm for lørdag og søndag — «Lørdag/Søndag er arbeidsdag» på
 * innstillingssiden. Én rad pr. firma og dagtype i `timer.dagtype_normer`; ingen rad = ikke
 * arbeidsdag, norm 0 (`beregnDagensNorm`). Avkrysning av sletter raden (SVAR H1a skjema).
 * Bare firmaadministrator leser og lagrer; firmagrensen sjekkes i server-laget.
 */

/** Norm i timer: 0,25–24, to desimaler (kolonnen er Decimal(4,2)). */
const normSchema = z
  .number()
  .min(0.25)
  .max(24)
  .refine((n) => Math.round(n * 100) === n * 100, "Maks to desimaler");

export type HelgNormSvar = Record<HelgDagtype, number | null>;

export const dagtypeNormRouter = router({
  hent: protectedProcedure
    .input(z.object({ organizationId: z.string().uuid() }))
    .query(async ({ ctx, input }): Promise<HelgNormSvar> => {
      await autoriserAdminForFirma(ctx.userId, input.organizationId);
      const rader = await ctx.prismaTimer.dagtypeNorm.findMany({
        where: { organizationId: input.organizationId, dagtype: { in: [...HELG_DAGTYPER] } },
        select: { dagtype: true, norm: true },
      });
      const svar: HelgNormSvar = { lordag: null, sondag: null };
      for (const r of rader) {
        if (r.dagtype === "lordag" || r.dagtype === "sondag") svar[r.dagtype] = Number(r.norm);
      }
      return svar;
    }),

  /** `null` = ikke arbeidsdag → raden slettes. Et tall lagrer normen (oppretter eller endrer). */
  lagre: protectedProcedure
    .input(
      z.object({
        organizationId: z.string().uuid(),
        lordag: normSchema.nullable(),
        sondag: normSchema.nullable(),
      }),
    )
    .mutation(async ({ ctx, input }): Promise<HelgNormSvar> => {
      await autoriserAdminForFirma(ctx.userId, input.organizationId);
      await krevTimerAktivert(input.organizationId);
      const organizationId = input.organizationId;
      await ctx.prismaTimer.$transaction(
        HELG_DAGTYPER.map((dagtype) => {
          const norm = input[dagtype];
          return norm === null
            ? ctx.prismaTimer.dagtypeNorm.deleteMany({ where: { organizationId, dagtype } })
            : ctx.prismaTimer.dagtypeNorm.upsert({
                where: { organizationId_dagtype: { organizationId, dagtype } },
                create: { organizationId, dagtype, norm },
                update: { norm },
              });
        }),
      );
      return { lordag: input.lordag, sondag: input.sondag };
    }),
});

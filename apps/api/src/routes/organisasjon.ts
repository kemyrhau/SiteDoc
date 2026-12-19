import { z } from "zod";
import { router, protectedProcedure, inviteProcedure } from "../trpc/trpc";
import { TRPCError } from "@trpc/server";
import { prisma } from "@sitedoc/db";
import type { Prisma } from "@sitedoc/db";
import { reiseLonnsartKandidater } from "@sitedoc/shared";
import {
  autoriserAdminForFirma,
  harFirmaHmsTilgang,
  hentBrukersOrg,
  verifiserOrganisasjonTilgang,
  verifiserProsjektmedlem,
  aktivtMedlemWhere,
} from "../trpc/tilgangskontroll";
import {
  syncProjektModulerPaaAktiver,
  syncProjektModulerPaaDeaktiver,
  skrivOrganizationModuleAktiver,
  skrivOrganizationModuleDeaktiver,
  hentAktiveFirmamoduler,
} from "../services/firmamodul";
import { seedFirmamodulKatalog } from "../services/seed";
import {
  avsluttMedlemskapForPerson,
  finnBerorteProsjekter,
  forhandsvisDeaktivering,
  gjenapneMedlemskapFraPayload,
  lesDeaktiveringsPayload,
} from "../services/ansattDeaktivering";
import { provisjonerNyAnsattIProsjekter } from "../services/prosjektTilgangEvaluator";
import { hentFirmaFraBrreg, BrregError } from "../services/brreg";
import { hentEffektivArbeidstid as hentEffektivArbeidstidService } from "../services/timer";
import { recomputeMatriseIBakgrunn } from "../services/reisetidMatrise";
import { fullforKlareDagerEttTrinn, lesAttesteringTrinn, tellKlareDager } from "../services/timer/attesteringTrinn";
import { UOPPNAAELIG } from "../services/rute-service";
import {
  flyttHmsSakerVedDeaktivering,
  flyttHmsSakerVedRollefjerning,
  tellHmsSakerHosPerson,
} from "../services/hmsAnsvarlig";

/**
 * Verifiser at bruker er firmaadmin for et firma.
 *
 * Steg 1b Fase C — orgId er påkrevd. Klienten må sende `valgtFirma.id` fra
 * `useFirma()`-konteksten. Sitedoc_admin kan administrere alle firmaer;
 * company_admin kun sitt eget.
 */
async function verifiserFirmaAdmin(
  _prisma: typeof prisma,
  userId: string,
  inputOrgId: string,
): Promise<string> {
  await autoriserAdminForFirma(userId, inputOrgId);
  return inputOrgId;
}

/**
 * Berik firma-liste med aktiveFirmamoduler (slug-array) fra OrganizationModule.
 * Delt av `hentTilgjengelige` (admin-sett) og `hentMineMedlemskap` (alle
 * medlemskap) så begge query-resultater har samme shape — firma-kontekst leser
 * `aktiveFirmamoduler` for modul-gating (timer/maskin/varelager) uansett kilde.
 * Steg 1e Fase B: aktiveFirmamoduler avledes fra OrganizationModule-tabellen.
 */
async function berikMedFirmamoduler(
  db: typeof prisma,
  orgs: { id: string; name: string; erKunde: boolean }[],
): Promise<
  Array<{ id: string; name: string; erKunde: boolean; aktiveFirmamoduler: string[] }>
> {
  const moduler = await db.organizationModule.findMany({
    where: {
      organizationId: { in: orgs.map((o) => o.id) },
      status: "aktiv",
    },
    select: { organizationId: true, moduleSlug: true },
  });
  const perOrg = new Map<string, string[]>();
  for (const m of moduler) {
    const liste = perOrg.get(m.organizationId) ?? [];
    liste.push(m.moduleSlug);
    perOrg.set(m.organizationId, liste);
  }
  return orgs.map((o) => ({
    ...o,
    aktiveFirmamoduler: perOrg.get(o.id) ?? [],
  }));
}

/**
 * Legger `erAnsatt` på hvert firma: aktiv OrganizationMember-rad for brukeren —
 * samme regel som `erAnsattIFirma` (tilgangskontroll.ts), uten admin-bypass. Én
 * spørring for alle firmaene. Mobil bruker svaret til å si «ikke ansatt» i stedet
 * for å skrive en sedel serveren aldri vil ta imot.
 */
async function berikMedAnsattStatus<T extends { id: string }>(
  db: typeof prisma,
  userId: string,
  orgs: T[],
): Promise<Array<T & { erAnsatt: boolean }>> {
  if (orgs.length === 0) return [];
  const aktive = await db.organizationMember.findMany({
    where: {
      userId,
      organizationId: { in: orgs.map((o) => o.id) },
      status: "aktiv",
    },
    select: { organizationId: true },
  });
  const ansattI = new Set(aktive.map((m) => m.organizationId));
  return orgs.map((o) => ({ ...o, erAnsatt: ansattI.has(o.id) }));
}

export const organisasjonRouter = router({
  // Hent alle organisasjoner (for firma-dropdown i admin)
  hentAlle: protectedProcedure.query(async ({ ctx }) => {
    return ctx.prisma.organization.findMany({
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    });
  }),

  /**
   * Hent firmaer brukeren kan administrere — for global firma-velger i Toppbar.
   * - sitedoc_admin: alle firmaer
   * - firma-admin (OrganizationMember.firmaRoller har "firma_admin"): kun eget firma
   * - vanlig user: tom liste (firma-velger ikke relevant — admin-funksjon)
   */
  hentTilgjengelige: protectedProcedure.query(async ({ ctx }) => {
    if (!ctx.userId) return [];
    const bruker = await ctx.prisma.user.findUniqueOrThrow({
      where: { id: ctx.userId },
      select: { role: true },
    });

    if (bruker.role === "sitedoc_admin") {
      const orgs = await ctx.prisma.organization.findMany({
        where: { erKunde: true },
        select: { id: true, name: true, erKunde: true },
        orderBy: { name: "asc" },
      });
      return berikMedFirmamoduler(ctx.prisma, orgs);
    }

    const adminMedlemskap = await ctx.prisma.organizationMember.findMany({
      where: {
        userId: ctx.userId,
        firmaRoller: { has: "firma_admin" },
      },
      select: { organizationId: true },
    });
    if (adminMedlemskap.length === 0) return [];

    const orgs = await ctx.prisma.organization.findMany({
      where: { id: { in: adminMedlemskap.map((m) => m.organizationId) } },
      select: { id: true, name: true, erKunde: true },
      orderBy: { name: "asc" },
    });
    return berikMedFirmamoduler(ctx.prisma, orgs);
  }),

  /**
   * Hent firmaer brukeren er medlem av — for mobil firma-velger og webens
   * firma-kontekst (populerer `valgtFirma` for ikke-admin ansatte, sak #5).
   * Speiler webens `hentTilgjengelige`-shape (inkl. `aktiveFirmamoduler` via
   * berikMedFirmamoduler — så modul-gating ikke krasjer uansett kilde), men
   * inkluderer alle medlemskap (ikke kun firma-admin).
   *
   * - sitedoc_admin: alle kunde-firmaer (erKunde: true) — speiler webens topbar
   * - vanlig bruker / firma-admin: alle OrganizationMember-rader
   * - fallback: brukere uten OrganizationMember-rad får firmaer via
   *   ProjectMember → Project.primaryOrganizationId (rammer brukere invitert
   *   direkte til prosjekt + brukere på standalone-prosjekt)
   *
   * Returnerer tom liste kun hvis bruker hverken har OrganizationMember-rader
   * eller ProjectMember-rader med firma-koblet prosjekt.
   */
  hentMineMedlemskap: protectedProcedure.query(async ({ ctx }) => {
    const bruker = await ctx.prisma.user.findUniqueOrThrow({
      where: { id: ctx.userId },
      select: { role: true },
    });

    if (bruker.role === "sitedoc_admin") {
      const orgs = await ctx.prisma.organization.findMany({
        where: { erKunde: true },
        select: { id: true, name: true, erKunde: true },
        orderBy: { name: "asc" },
      });
      return berikMedAnsattStatus(
        ctx.prisma,
        ctx.userId,
        await berikMedFirmamoduler(ctx.prisma, orgs),
      );
    }

    const medlemskap = await ctx.prisma.organizationMember.findMany({
      where: { userId: ctx.userId },
      select: { organizationId: true },
    });

    if (medlemskap.length === 0) {
      const prosjekter = await ctx.prisma.project.findMany({
        where: {
          members: { some: { userId: ctx.userId, ...aktivtMedlemWhere } },
          primaryOrganizationId: { not: null },
        },
        select: { primaryOrganizationId: true },
        distinct: ["primaryOrganizationId"],
      });
      const orgIder = prosjekter
        .map((p) => p.primaryOrganizationId)
        .filter((id): id is string => id !== null);
      if (orgIder.length === 0) return [];
      const orgs = await ctx.prisma.organization.findMany({
        where: { id: { in: orgIder } },
        select: { id: true, name: true, erKunde: true },
        orderBy: { name: "asc" },
      });
      return berikMedAnsattStatus(
        ctx.prisma,
        ctx.userId,
        await berikMedFirmamoduler(ctx.prisma, orgs),
      );
    }

    const orgs = await ctx.prisma.organization.findMany({
      where: { id: { in: medlemskap.map((m) => m.organizationId) } },
      select: { id: true, name: true, erKunde: true },
      orderBy: { name: "asc" },
    });
    return berikMedAnsattStatus(
      ctx.prisma,
      ctx.userId,
      await berikMedFirmamoduler(ctx.prisma, orgs),
    );
  }),

  // Opprett ny organisasjon (skall-firma; erKunde faller til default false).
  //
  // Krav 1b (firmatilknytning 2026-09-10): ruten hadde INGEN tilgangssjekk — enhver
  // innlogget bruker kunne opprette et firma med fritt navn. Målt 2026-09-10: null
  // kallere i web og mobil (skall-firmaer opprettes i praksis kun via seed), så
  // gaten bryter ingen legitim flyt. Gated til sitedoc_admin, som speiler den ANDRE
  // org-opprettelsesruten (admin.opprettOrganisasjon). Skal prosjekt-/firmaadmin
  // senere kunne opprette prosjektparter selv, er det en egen rute med prosjekt-
  // kontekst — et produktvalg, ikke denne sikkerhetsfiksen.
  opprett: protectedProcedure
    .input(z.object({ name: z.string().min(1).max(255) }))
    .mutation(async ({ ctx, input }) => {
      const bruker = await ctx.prisma.user.findUniqueOrThrow({
        where: { id: ctx.userId },
        select: { role: true },
      });
      if (bruker.role !== "sitedoc_admin") {
        throw new TRPCError({ code: "FORBIDDEN", message: "Krever SiteDoc-administrator" });
      }
      return ctx.prisma.organization.create({
        data: { name: input.name },
        select: { id: true, name: true },
      });
    }),

  // Hent innlogget brukers organisasjon (null hvis ingen).
  // Steg 1e Fase B: beriker med aktiveFirmamoduler fra OrganizationModule.
  hentMin: protectedProcedure.query(async ({ ctx }) => {
    // O-3b: hent brukerens org via OrganizationMember (fallback User.organizationId)
    const orgId = await hentBrukersOrg(ctx.userId);
    if (!orgId) return null;

    const [org, aktiveFirmamoduler] = await Promise.all([
      ctx.prisma.organization.findUnique({
        where: { id: orgId },
      }),
      hentAktiveFirmamoduler(orgId),
    ]);
    if (!org) return null;
    return { ...org, aktiveFirmamoduler };
  }),

  // Hent prosjektets eierfirma (`primaryOrganization`). Krever prosjektmedlemskap — ikke en
  // vilkårlig `ProjectOrganization`-rad, som kan være et deltakerfirma (sikkerhet.md § 8j).
  hentForProsjekt: protectedProcedure
    .input(z.object({ projectId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      await verifiserProsjektmedlem(ctx.userId, input.projectId);
      const prosjekt = await ctx.prisma.project.findUnique({
        where: { id: input.projectId },
        select: { primaryOrganization: true },
      });
      return prosjekt?.primaryOrganization ?? null;
    }),

  // Hent organisasjon med ID (kun firmaadmin).
  // Fase A: id-feltet er allerede orgId — autoriserer direkte mot input.
  // Steg 1e Fase B: beriker med aktiveFirmamoduler fra OrganizationModule.
  hentMedId: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      await autoriserAdminForFirma(ctx.userId, input.id);

      const [org, aktiveFirmamoduler] = await Promise.all([
        ctx.prisma.organization.findUniqueOrThrow({ where: { id: input.id } }),
        hentAktiveFirmamoduler(input.id),
      ]);
      return { ...org, aktiveFirmamoduler };
    }),

  // Hent organisasjonens prosjekter (kun firmaadmin)
  hentProsjekter: protectedProcedure
    .input(z.object({ organizationId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
    const orgId = await verifiserFirmaAdmin(ctx.prisma, ctx.userId, input.organizationId);

    const orgProsjekter = await ctx.prisma.projectOrganization.findMany({
      where: { organizationId: orgId },
      include: {
        project: {
          include: {
            members: { where: aktivtMedlemWhere, select: { id: true } },
            faggrupper: { select: { id: true } },
          },
        },
      },
      orderBy: { project: { createdAt: "desc" } },
    });

    // FL: siste livssyklus-endring per prosjekt — kilde for «Avsluttet DD.MM av X»
    // i firmaliste-menyen. Ett samlet oppslag, nyeste først; vi plukker første treff
    // per prosjekt. Kun frosne prosjekter viser sporet i UI, men vi henter for alle
    // (billig: indeksert på [projectId, createdAt]).
    const projektIder = orgProsjekter.map((op) => op.project.id);
    const statusAktivitet = await ctx.prisma.activity.findMany({
      where: {
        projectId: { in: projektIder },
        targetType: "project",
        action: { startsWith: "prosjekt_status_" },
      },
      orderBy: { createdAt: "desc" },
      select: { projectId: true, action: true, createdAt: true, actorNavnSnapshot: true },
    });
    const sisteEndring = new Map<string, { tilStatus: string; dato: Date; av: string | null }>();
    for (const a of statusAktivitet) {
      if (a.projectId && !sisteEndring.has(a.projectId)) {
        sisteEndring.set(a.projectId, {
          tilStatus: a.action.replace("prosjekt_status_", ""),
          dato: a.createdAt,
          av: a.actorNavnSnapshot,
        });
      }
    }

    return orgProsjekter.map((op) => ({
      id: op.project.id,
      projectNumber: op.project.projectNumber,
      internalProjectNumber: op.project.internalProjectNumber,
      name: op.project.name,
      status: op.project.status,
      primaryOrganizationId: op.project.primaryOrganizationId,
      antallMedlemmer: op.project.members.length,
      antallFaggrupper: op.project.faggrupper.length,
      createdAt: op.project.createdAt,
      sisteStatusEndring: sisteEndring.get(op.project.id) ?? null,
    }));
  }),

  // Firmanivå-onboarding-status (kun firmaadmin) — speiler prosjekt.hentOnboardingStatus:
  // rene tellinger/felt-sjekker, INGEN lagret fremdrift (onboarding-wizard.ts § prinsipp).
  //
  // To GATING-steg (firmaOnboardingWizard.steg): firmaprofil (org.nr + fakturaadresse satt)
  // og første prosjekt opprettet. Er begge på plass, ER firmaet onboardet og prosjekt-
  // veiviseren tar over. De øvrige tellingene er VALGFRIE anbefalinger (hake, gater aldri)
  // — et enmanns-firma uten avdelinger/moduler skal aldri stå ufullført for alltid.
  // `count() > 0` er derfor bevisst IKKE ferdig-predikat for de valgfrie (fabel-fence 1);
  // de vises kun som «gjort»-haker. OrganizationSeedPolicy gjelder katalog-datatyper
  // (lønnsart m.m.), ikke disse firma-strukturstegene — den brukes ikke her.
  hentOnboardingStatus: protectedProcedure
    .input(z.object({ organizationId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      const orgId = await verifiserFirmaAdmin(ctx.prisma, ctx.userId, input.organizationId);

      const [org, prosjektAntall, ansattAntall, avdelingAntall, oppmoteAntall, modulAntall] =
        await Promise.all([
          ctx.prisma.organization.findUniqueOrThrow({
            where: { id: orgId },
            select: { organizationNumber: true, invoiceAddress: true },
          }),
          ctx.prisma.projectOrganization.count({ where: { organizationId: orgId } }),
          ctx.prisma.organizationMember.count({ where: { organizationId: orgId } }),
          ctx.prisma.avdeling.count({ where: { organizationId: orgId } }),
          ctx.prisma.oppmotested.count({ where: { organizationId: orgId } }),
          ctx.prisma.organizationModule.count({
            where: { organizationId: orgId, status: "aktiv" },
          }),
        ]);

      return {
        // Gating-steg
        harFirmaprofil: !!org.organizationNumber && !!org.invoiceAddress,
        harProsjekt: prosjektAntall > 0,
        // Valgfrie anbefalinger (gater aldri). Ansatte: > 1 = mer enn grunnleggeren selv,
        // ellers grønt fra start og meningsløst som anbefaling.
        antallAnsatte: ansattAntall,
        harAnsatte: ansattAntall > 1,
        antallAvdelinger: avdelingAntall,
        harAvdelinger: avdelingAntall > 0,
        antallOppmotesteder: oppmoteAntall,
        harOppmotesteder: oppmoteAntall > 0,
        antallModuler: modulAntall,
        harModuler: modulAntall > 0,
      };
    }),

  // Hent organisasjonens ansatte (kun firmaadmin)
  // O-4b: leses via OrganizationMember + user-relasjon
  hentBrukere: protectedProcedure
    .input(z.object({ organizationId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
    const orgId = await verifiserFirmaAdmin(ctx.prisma, ctx.userId, input.organizationId);

    const members = await ctx.prisma.organizationMember.findMany({
      where: { organizationId: orgId },
      select: {
        id: true,
        ansattnummer: true,
        avdelingId: true,
        ansattRolle: true,
        firmaRoller: true,
        prosjektTilgang: true,
        status: true,
        deaktivertVed: true,
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            phone: true,
            role: true,
            createdAt: true,
          },
        },
      },
      orderBy: { user: { name: "asc" } },
    });

    return members.map((m) => ({
      id: m.user.id,
      name: m.user.name,
      email: m.user.email,
      phone: m.user.phone,
      role: m.user.role,
      createdAt: m.user.createdAt,
      memberId: m.id,
      ansattnummer: m.ansattnummer,
      avdelingId: m.avdelingId,
      ansattRolle: m.ansattRolle,
      firmaRoller: m.firmaRoller,
      prosjektTilgang: m.prosjektTilgang,
      status: m.status,
      deaktivertVed: m.deaktivertVed,
    }));
  }),

  // Oppdater organisasjon (firmaadmin for sin egen, sitedoc_admin for vilkårlig).
  // Fase A: konsolidert via verifiserFirmaAdmin med valgfri organizationId-input.
  oppdater: protectedProcedure
    .input(
      z.object({
        organizationId: z.string().uuid(),
        name: z.string().min(1).optional(),
        organizationNumber: z.string().optional().nullable(),
        invoiceAddress: z.string().optional().nullable(),
        invoiceEmail: z.string().email().optional().nullable(),
        ehfEnabled: z.boolean().optional(),
        logoUrl: z.string().optional().nullable(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { organizationId: inputOrgId, ...data } = input;
      const orgId = await verifiserFirmaAdmin(ctx.prisma, ctx.userId, inputOrgId);

      return ctx.prisma.organization.update({
        where: { id: orgId },
        data,
      });
    }),

  // Legg til prosjekt til organisasjonen (kun firmaadmin)
  leggTilProsjekt: protectedProcedure
    .input(z.object({
      projectId: z.string().uuid(),
      organizationId: z.string().uuid(),
    }))
    .mutation(async ({ ctx, input }) => {
      const orgId = await verifiserFirmaAdmin(ctx.prisma, ctx.userId, input.organizationId);

      // Firmagrense (2026-11-03): bare prosjekter firmaet selv eier. Uten denne kunne admin i A
      // koble Bs prosjekt til A, og koblingen gjør `erFirmaAdminForProsjekt` sann i alle
      // prosjekt-porter. Prosjekt uten eier og ukjent prosjekt avvises likt (ingen eksistens-lekk).
      // Kobling av andre firmaer går via `admin.tilknyttProsjekt` (sitedoc_admin).
      const prosjekt = await ctx.prisma.project.findUnique({
        where: { id: input.projectId },
        select: { primaryOrganizationId: true },
      });
      if (!prosjekt || prosjekt.primaryOrganizationId !== orgId) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Prosjektet eies ikke av firmaet" });
      }

      return ctx.prisma.projectOrganization.upsert({
        where: {
          projectId_organizationId: {
            projectId: input.projectId,
            organizationId: orgId,
          },
        },
        update: {},
        create: {
          organizationId: orgId,
          projectId: input.projectId,
        },
      });
    }),

  // Fjern prosjekt fra organisasjonen (kun firmaadmin)
  fjernProsjekt: protectedProcedure
    .input(z.object({
      projectId: z.string().uuid(),
      organizationId: z.string().uuid(),
    }))
    .mutation(async ({ ctx, input }) => {
      const orgId = await verifiserFirmaAdmin(ctx.prisma, ctx.userId, input.organizationId);

      return ctx.prisma.projectOrganization.delete({
        where: {
          projectId_organizationId: {
            projectId: input.projectId,
            organizationId: orgId,
          },
        },
      });
    }),

  // Hent integrasjonsstatus for organisasjonen (kun firmaadmin)
  hentIntegrasjonerStatus: protectedProcedure
    .input(z.object({ organizationId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
    const orgId = await verifiserFirmaAdmin(ctx.prisma, ctx.userId, input.organizationId);

    const integrasjoner = await ctx.prisma.organizationIntegration.findMany({
      where: { organizationId: orgId },
      select: {
        type: true,
        aktiv: true,
        url: true,
        createdAt: true,
      },
    });

    return integrasjoner.map((i) => ({
      type: i.type,
      aktiv: i.aktiv,
      url: i.url,
      harNøkkel: true, // Hvis raden finnes, har den en nøkkel — aldri send apiKey til klient
      createdAt: i.createdAt,
    }));
  }),

  // Sett eller fjern firma_admin-rollen for en bruker (kun firmaadmin).
  // Skriver til OrganizationMember.firmaRoller — eneste sannhetskilde etter O-5c.
  // Erstatter den tidligere endreRolle som skrev til User.role.
  settFirmaAdmin: protectedProcedure
    .input(
      z.object({
        userId: z.string().uuid(),
        organizationId: z.string().uuid(),
        erAdmin: z.boolean(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const orgId = await verifiserFirmaAdmin(ctx.prisma, ctx.userId, input.organizationId);

      if (input.userId === ctx.userId && !input.erAdmin) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Du kan ikke fjerne din egen firma-admin-rolle",
        });
      }

      const member = await ctx.prisma.organizationMember.findUnique({
        where: {
          userId_organizationId: { userId: input.userId, organizationId: orgId },
        },
        select: {
          id: true,
          firmaRoller: true,
          user: { select: { role: true } },
        },
      });

      if (!member) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Brukeren tilhører ikke firmaet",
        });
      }

      if (member.user.role === "sitedoc_admin") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Kan ikke endre systemadministrator",
        });
      }

      const har = member.firmaRoller.includes("firma_admin");
      if (input.erAdmin && !har) {
        await ctx.prisma.organizationMember.update({
          where: { id: member.id },
          data: { firmaRoller: [...member.firmaRoller, "firma_admin"] },
        });
      } else if (!input.erAdmin && har) {
        await ctx.prisma.organizationMember.update({
          where: { id: member.id },
          data: { firmaRoller: member.firmaRoller.filter((r) => r !== "firma_admin") },
        });
      }
      return { ok: true };
    }),

  // L3: hva en deaktivering vil avslutte (DeaktiverModal). Leser bare — samme utvalg som
  // settAnsattStatus bruker, inkludert prosjektene som skånes etter vilkåret.
  forhandsvisDeaktivering: protectedProcedure
    .input(z.object({ userId: z.string().uuid(), organizationId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      const orgId = await verifiserFirmaAdmin(ctx.prisma, ctx.userId, input.organizationId);
      // Samme medlemssjekk som settAnsattStatus — ellers røper hoppetOver ansettelser i andre firmaer.
      const member = await ctx.prisma.organizationMember.findUnique({
        where: { userId_organizationId: { userId: input.userId, organizationId: orgId } },
        select: { id: true },
      });
      if (!member) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Brukeren tilhører ikke firmaet" });
      }
      return forhandsvisDeaktivering(ctx.prisma, { userId: input.userId, organizationId: orgId });
    }),

  // Deaktiver / aktiver en ansatt (registreringsmodell fase 1, 2026-08-28).
  // Status er porten (tilgangskontroll.ts: krevAktivAnsettelse + hentBrukersOrg-filter).
  // L3 (hybrid): deaktivering avslutter også medlemskapene i firmaets prosjekter med
  // Kenneths vilkår (services/ansattDeaktivering.ts); reaktivering gjenåpner de samme radene.
  // Det personen har ført/opprettet røres ikke.
  // Speiler settFirmaAdmin sitt mønster (firmaadmin-only, sitedoc_admin skjermet).
  settAnsattStatus: protectedProcedure
    .input(
      z.object({
        userId: z.string().uuid(),
        organizationId: z.string().uuid(),
        aktiv: z.boolean(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const orgId = await verifiserFirmaAdmin(ctx.prisma, ctx.userId, input.organizationId);

      // Lockout-guard: kan ikke deaktivere egen rad — ville fjernet egen tilgang
      // til å aktivere seg selv igjen.
      if (input.userId === ctx.userId && !input.aktiv) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Du kan ikke deaktivere din egen ansettelse",
        });
      }

      const member = await ctx.prisma.organizationMember.findUnique({
        where: {
          userId_organizationId: { userId: input.userId, organizationId: orgId },
        },
        select: {
          id: true,
          status: true,
          user: { select: { role: true, name: true } },
        },
      });

      if (!member) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Brukeren tilhører ikke firmaet",
        });
      }

      if (member.user.role === "sitedoc_admin") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Kan ikke endre systemadministrator",
        });
      }

      const nyStatus = input.aktiv ? "aktiv" : "deaktivert";
      if (member.status === nyStatus) return { ok: true }; // idempotent

      const aktor = await ctx.prisma.user.findUnique({
        where: { id: ctx.userId },
        select: { name: true },
      });

      // L3: status og prosjektmedlemskapene endres i samme transaksjon. Deaktivering avslutter
      // medlemskapene personen har i kraft av firmaet (payload = rad-idene); reaktivering
      // gjenåpner nøyaktig radene fra siste deaktivering.
      await ctx.prisma.$transaction(async (tx) => {
        await tx.organizationMember.update({
          where: { id: member.id },
          data: {
            status: nyStatus,
            deaktivertVed: input.aktiv ? null : new Date(),
            deaktivertAvUserId: input.aktiv ? null : ctx.userId,
          },
        });

        let payload: Prisma.InputJsonValue;
        if (input.aktiv) {
          const siste = await tx.activity.findFirst({
            where: { targetType: "organization_member", targetId: member.id, action: "ansatt_deaktivert" },
            orderBy: { createdAt: "desc" },
            select: { payload: true },
          });
          const forrige = lesDeaktiveringsPayload(siste?.payload);
          const gjenapnet = forrige ? await gjenapneMedlemskapFraPayload(tx, forrige) : null;
          payload = { targetUserId: input.userId, targetNavn: member.user.name, ...(gjenapnet ?? {}) };
        } else {
          // Ordre (11): HMS-ballen flyttes FØR medlemskapene avsluttes — sakene blir hos HMS-gruppa
          // med historikklinje, i stedet for at M3 sender dem til melderen.
          const { berorte } = await finnBerorteProsjekter(tx, { userId: input.userId, organizationId: orgId });
          await flyttHmsSakerVedDeaktivering(tx, ctx, {
            organizationId: orgId,
            userId: input.userId,
            avsluttesProjectMemberIder: berorte.map((b) => b.projectMemberId),
          });
          const avsluttet = await avsluttMedlemskapForPerson(tx, { userId: input.userId, organizationId: orgId });
          payload = { ...avsluttet, targetNavn: member.user.name } as unknown as Prisma.InputJsonValue;
        }

        // Varig spor («når mistet han tilgang», hvem gjorde det, hvilke rader) i Activity.
        await tx.activity.create({
          data: {
            actorUserId: ctx.userId,
            actorNavnSnapshot: aktor?.name ?? null,
            organizationId: orgId,
            targetType: "organization_member",
            targetId: member.id,
            action: input.aktiv ? "ansatt_aktivert" : "ansatt_deaktivert",
            payload,
            ipAddress: ctx.ipAddress,
            userAgent: ctx.userAgent,
          },
        });
      });

      return { ok: true };
    }),

  // Sjekk om innlogget bruker har firma-HMS-tilgang (firma-admin eller hms_ansvarlig).
  // Brukes av klient-side gating (sidebar-nav, tilgangs-sjekk på firma-HMS-side).
  // Trinn 3 av firma-HMS-dashboard (2026-05-29).
  harHmsTilgang: protectedProcedure
    .input(z.object({ organizationId: z.string().uuid() }))
    .query(({ ctx, input }) => harFirmaHmsTilgang(ctx.userId, input.organizationId)),

  // Ordre (9): antall åpne HMS-saker personen har ballen i, til fjern-modalen (kun firmaadmin).
  // Krever ansettelse i firmaet, som settFirmaHmsAnsvarlig (dom (29) M2-mønsteret).
  forhandsvisFjernHmsAnsvarlig: protectedProcedure
    .input(z.object({ userId: z.string().uuid(), organizationId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      const orgId = await verifiserFirmaAdmin(ctx.prisma, ctx.userId, input.organizationId);
      const member = await ctx.prisma.organizationMember.findUnique({
        where: { userId_organizationId: { userId: input.userId, organizationId: orgId } },
        select: { id: true },
      });
      if (!member) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Brukeren tilhører ikke firmaet" });
      }
      return { antallApne: await tellHmsSakerHosPerson(ctx.prisma, { organizationId: orgId, userId: input.userId }) };
    }),

  // Sett eller fjern hms_ansvarlig-rollen for en bruker (kun firmaadmin).
  // Speil av settFirmaAdmin — skriver til OrganizationMember.firmaRoller.
  // Trinn 1 av firma-HMS-dashboard (2026-05-29).
  settFirmaHmsAnsvarlig: protectedProcedure
    .input(
      z.object({
        userId: z.string().uuid(),
        organizationId: z.string().uuid(),
        harTilgang: z.boolean(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const orgId = await verifiserFirmaAdmin(ctx.prisma, ctx.userId, input.organizationId);

      const member = await ctx.prisma.organizationMember.findUnique({
        where: {
          userId_organizationId: { userId: input.userId, organizationId: orgId },
        },
        select: {
          id: true,
          firmaRoller: true,
          user: { select: { role: true } },
        },
      });

      if (!member) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Brukeren tilhører ikke firmaet",
        });
      }

      if (member.user.role === "sitedoc_admin") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Kan ikke endre systemadministrator",
        });
      }

      const har = member.firmaRoller.includes("hms_ansvarlig");
      if (input.harTilgang && !har) {
        await ctx.prisma.organizationMember.update({
          where: { id: member.id },
          data: { firmaRoller: [...member.firmaRoller, "hms_ansvarlig"] },
        });
      } else if (!input.harTilgang && har) {
        // Ordre (9), A: åpne HMS-saker personen fikk ballen i via rollen blir liggende på leddet.
        await ctx.prisma.$transaction(async (tx) => {
          await tx.organizationMember.update({
            where: { id: member.id },
            data: { firmaRoller: member.firmaRoller.filter((r) => r !== "hms_ansvarlig") },
          });
          await flyttHmsSakerVedRollefjerning(
            tx,
            { userId: ctx.userId, ipAddress: ctx.ipAddress, userAgent: ctx.userAgent },
            { organizationId: orgId, userId: input.userId },
          );
        });
      }
      return { ok: true };
    }),

  // Inviter ny bruker til firmaet (firma-admin)
  // Oppretter User med canLogin = true og en OrganizationMember-rad. Bruker logger
  // inn via OAuth (Google/Microsoft) med matchende e-post første gang.
  // Stilling (ansattRolle) og firma-admin-status eies av OrganizationMember.
  inviterBruker: inviteProcedure
    .input(
      z.object({
        organizationId: z.string().uuid(),
        navn: z.string().min(1).max(200),
        email: z.string().email(),
        telefon: z.string().max(50).optional(),
        ansattnummer: z.string().max(50).optional(),
        ansattRolle: z
          .enum(["ansatt", "bas", "prosjektleder", "daglig_leder"])
          .optional(),
        erFirmaAdmin: z.boolean().optional(),
        erHmsAnsvarlig: z.boolean().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const orgId = await verifiserFirmaAdmin(ctx.prisma, ctx.userId, input.organizationId);
      const ansattRolle = input.ansattRolle ?? "ansatt";
      const firmaRoller: string[] = [];
      if (input.erFirmaAdmin) firmaRoller.push("firma_admin");
      if (input.erHmsAnsvarlig) firmaRoller.push("hms_ansvarlig");

      const eksisterende = await ctx.prisma.user.findFirst({
        where: { email: input.email, canLogin: true },
        select: { id: true },
        orderBy: { createdAt: "asc" },
      });

      if (eksisterende) {
        const eksisterendeOrgId = await hentBrukersOrg(eksisterende.id);
        if (eksisterendeOrgId === orgId) {
          throw new TRPCError({
            code: "CONFLICT",
            message: "Brukeren er allerede medlem av firmaet",
          });
        }
        if (eksisterendeOrgId && eksisterendeOrgId !== orgId) {
          throw new TRPCError({
            code: "CONFLICT",
            message: "Brukeren tilhører et annet firma",
          });
        }
        // Orphan-bruker — adopter inn i firmaet via OrganizationMember
        const adoptert = await ctx.prisma.user.update({
          where: { id: eksisterende.id },
          data: {
            ...(input.telefon ? { phone: input.telefon } : {}),
          },
          select: { id: true, name: true, email: true, role: true },
        });

        await ctx.prisma.organizationMember.upsert({
          where: { userId_organizationId: { userId: adoptert.id, organizationId: orgId } },
          create: {
            userId: adoptert.id,
            organizationId: orgId,
            ansattnummer: input.ansattnummer ?? null,
            ansattRolle,
            firmaRoller,
          },
          update: {
            ansattnummer: input.ansattnummer ?? null,
            ansattRolle,
            firmaRoller,
          },
        });

        await provisjonerNyAnsattIProsjekter(ctx.prisma, orgId, adoptert.id);

        return adoptert;
      }

      const opprettet = await ctx.prisma.user.create({
        data: {
          email: input.email,
          name: input.navn,
          phone: input.telefon,
          role: "user",
          canLogin: true,
        },
        select: { id: true, name: true, email: true, role: true },
      });

      await ctx.prisma.organizationMember.create({
        data: {
          userId: opprettet.id,
          organizationId: orgId,
          ansattnummer: input.ansattnummer ?? null,
          ansattRolle,
          firmaRoller,
        },
      });

      await provisjonerNyAnsattIProsjekter(ctx.prisma, orgId, opprettet.id);

      return opprettet;
    }),

  // Oppdater eksisterende firma-bruker (firma-admin)
  // Kan endre navn, e-post, telefon, ansattnummer og stilling (ansattRolle).
  // Firma-admin-status endres via settFirmaAdmin. Sitedoc_admin er beskyttet.
  oppdaterBruker: protectedProcedure
    .input(
      z.object({
        userId: z.string().uuid(),
        organizationId: z.string().uuid(),
        navn: z.string().min(1).max(200).optional(),
        email: z.string().email().optional(),
        telefon: z.string().max(50).nullable().optional(),
        ansattnummer: z.string().max(50).optional(),
        ansattRolle: z
          .enum(["ansatt", "bas", "prosjektleder", "daglig_leder"])
          .optional(),
        // Registreringsmodell fase 2: avdeling + prosjekttilgang eies av
        // OrganizationMember. null på avdelingId = «Uten avdeling»;
        // null på prosjektTilgang = arv firmadefault.
        avdelingId: z.string().uuid().nullable().optional(),
        prosjektTilgang: z.enum(["alle", "avdeling", "manuell"]).nullable().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const orgId = await verifiserFirmaAdmin(ctx.prisma, ctx.userId, input.organizationId);

      const målbrukerOrgId = await hentBrukersOrg(input.userId);
      const målbruker = await ctx.prisma.user.findUnique({
        where: { id: input.userId },
        select: { role: true, email: true },
      });

      if (!målbruker || målbrukerOrgId !== orgId) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Brukeren tilhører ikke din organisasjon",
        });
      }

      if (målbruker.role === "sitedoc_admin") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Kan ikke endre systemadministrator",
        });
      }

      if (input.email && input.email !== målbruker.email) {
        const epostKonflikt = await ctx.prisma.user.findFirst({
          where: {
            email: input.email,
            canLogin: true,
            id: { not: input.userId },
          },
          select: { id: true },
        });
        if (epostKonflikt) {
          throw new TRPCError({
            code: "CONFLICT",
            message: "E-postadressen er allerede i bruk",
          });
        }
      }

      const data: {
        name?: string;
        email?: string;
        phone?: string | null;
      } = {};
      if (input.navn !== undefined) data.name = input.navn;
      if (input.email !== undefined) data.email = input.email;
      if (input.telefon !== undefined) data.phone = input.telefon;

      const oppdatert = await ctx.prisma.user.update({
        where: { id: input.userId },
        data,
        select: { id: true, name: true, email: true, phone: true, role: true },
      });

      // Avdeling må tilhøre samme firma (org-isolasjon). null = «Uten avdeling».
      if (input.avdelingId) {
        const avdeling = await ctx.prisma.avdeling.findFirst({
          where: { id: input.avdelingId, organizationId: orgId },
          select: { id: true },
        });
        if (!avdeling) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Avdelingen finnes ikke i firmaet",
          });
        }
      }

      // ansattnummer + ansattRolle + avdeling + prosjekttilgang eies av
      // OrganizationMember. prosjektTilgang null = arv firmadefault;
      // EVALUERES ikke i fase 2 (regelen kjører i fase 3).
      if (
        input.ansattnummer !== undefined ||
        input.ansattRolle !== undefined ||
        input.avdelingId !== undefined ||
        input.prosjektTilgang !== undefined
      ) {
        const memberData: {
          ansattnummer?: string | null;
          ansattRolle?: string;
          avdelingId?: string | null;
          prosjektTilgang?: string | null;
        } = {};
        if (input.ansattnummer !== undefined) memberData.ansattnummer = input.ansattnummer || null;
        if (input.ansattRolle !== undefined) memberData.ansattRolle = input.ansattRolle;
        if (input.avdelingId !== undefined) memberData.avdelingId = input.avdelingId;
        if (input.prosjektTilgang !== undefined) memberData.prosjektTilgang = input.prosjektTilgang;
        await ctx.prisma.organizationMember.updateMany({
          where: { userId: input.userId, organizationId: orgId },
          data: memberData,
        });
      }

      const medlem = await ctx.prisma.organizationMember.findUnique({
        where: { userId_organizationId: { userId: input.userId, organizationId: orgId } },
        select: {
          ansattnummer: true,
          ansattRolle: true,
          firmaRoller: true,
          avdelingId: true,
          prosjektTilgang: true,
        },
      });
      return {
        ...oppdatert,
        ansattnummer: medlem?.ansattnummer ?? null,
        ansattRolle: medlem?.ansattRolle ?? "ansatt",
        firmaRoller: medlem?.firmaRoller ?? [],
        avdelingId: medlem?.avdelingId ?? null,
        prosjektTilgang: medlem?.prosjektTilgang ?? null,
      };
    }),

  // Tildel granulær firma-rolle (per A.25 — f.eks. "hms_ansvarlig")
  // O-3a: skriver til OrganizationMember.firmaRoller. OrganizationRole-tabellen droppes i O-5.
  tildelOrgRolle: protectedProcedure
    .input(z.object({
      userId: z.string().uuid(),
      // Enum, ikke fri streng (CLAUDE.md § «Stille tomhet er forbudt»): en skrivefeil
      // ville lagres, vises og aldri virke. Validerer KUN input-rollen — eksisterende
      // firmaRoller-array spres urørt, så evt. stray-verdier i prod brekkes ikke, og
      // fjernOrgRolle beholder fri streng nettopp for å kunne rydde dem.
      role: z.enum(["firma_admin", "hms_ansvarlig", "hr_ansvarlig", "prosjekt_oppretter"]),
      organizationId: z.string().uuid(),
    }))
    .mutation(async ({ ctx, input }) => {
      const orgId = await verifiserFirmaAdmin(ctx.prisma, ctx.userId, input.organizationId);

      // Validering: målbruker må tilhøre samme firma (via OrganizationMember-rad)
      const member = await ctx.prisma.organizationMember.findUnique({
        where: { userId_organizationId: { userId: input.userId, organizationId: orgId } },
        select: { id: true, firmaRoller: true },
      });
      if (!member) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Bruker tilhører ikke samme firma",
        });
      }

      // Idempotent — Set-deduplisering sikrer at flere tildelings-kall ikke feiler
      const oppdaterteRoller = Array.from(new Set([...member.firmaRoller, input.role]));
      return ctx.prisma.organizationMember.update({
        where: { id: member.id },
        data: { firmaRoller: oppdaterteRoller },
      });
    }),

  // Fjern granulær firma-rolle (per A.25)
  // O-3a: skriver til OrganizationMember.firmaRoller. OrganizationRole-tabellen droppes i O-5.
  fjernOrgRolle: protectedProcedure
    .input(z.object({
      userId: z.string().uuid(),
      role: z.string().min(1),
      organizationId: z.string().uuid(),
    }))
    .mutation(async ({ ctx, input }) => {
      const orgId = await verifiserFirmaAdmin(ctx.prisma, ctx.userId, input.organizationId);

      const member = await ctx.prisma.organizationMember.findUnique({
        where: { userId_organizationId: { userId: input.userId, organizationId: orgId } },
        select: { id: true, firmaRoller: true },
      });
      if (!member) {
        return { fjernet: 0 };
      }

      const eksisterte = member.firmaRoller.includes(input.role);
      if (!eksisterte) {
        return { fjernet: 0 };
      }

      const oppdaterteRoller = member.firmaRoller.filter((r) => r !== input.role);
      await ctx.prisma.organizationMember.update({
        where: { id: member.id },
        data: { firmaRoller: oppdaterteRoller },
      });

      return { fjernet: 1 };
    }),

  // Hent OrganizationSetting for innlogget brukers firma.
  // Upserts default-rad ved første kall (eldre Organization-rader kan mangle setting).
  hentSetting: protectedProcedure
    .input(z.object({ organizationId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
    const orgId = await verifiserFirmaAdmin(ctx.prisma, ctx.userId, input.organizationId);
    const setting = await ctx.prisma.organizationSetting.upsert({
      where: { organizationId: orgId },
      create: { organizationId: orgId },
      update: {},
    });
    // Tvetydighets-telling: hvor mange AKTIVE ORDINÆRE lønnsarter matcher
    // reise-regelen — SAMME kandidatsett som den delte resolveren
    // `løsReiseKnappLonnsart` (`reiseLonnsartKandidater`), så varselet og
    // statuslinja i Reise-regelsett aldri sier hver sin ting (POST (8) punkt 2
    // (4)). Regex kan ikke pushes til Prisma, så kandidatene filtreres i JS.
    // Klienten bruker tallet til å velge varsel (0 = ingen; ≥2 = tvetydig).
    const aktiveArter = await ctx.prismaTimer.lonnsart.findMany({
      where: { organizationId: orgId, aktiv: true, type: "ordinaer" },
      select: { id: true, navn: true, type: true, aktiv: true },
    });
    const reiseLonnsartMatchAntall = reiseLonnsartKandidater(aktiveArter).length;
    // C5 (V14): to datagrunnlag-tellere som erstatter `reiseMatriseParUtenAvstand`.
    // Tomheten var usynlig i fire måneder (H21) — derfor gjøres den synlig på
    // matrise-flaten, begge klikkbare til byggeplasslista.
    //  (1) Byggeplasser i AKTIVE prosjekter uten eget punkt → ingen reise beregnes
    //      (arven som arvet prosjektets koordinat er fjernet i C1).
    //  (2) Par markert uoppnåelig (kjoretidMin = UOPPNAAELIG = -1) — KJENT umulig
    //      rute (øy uten veiforbindelse e.l.), ikke manglende grunnlag.
    // POST (8) punkt 2 (2): geofencen krever både punkt OG radius
    // (`tilGeofencer`, sted.ts) — en byggeplass med punkt men uten radius gir
    // heller ingen reise-etappe, så den telles også.
    const reiseByggeplasserUtenPunkt = await ctx.prisma.byggeplass.count({
      where: {
        OR: [{ latitude: null }, { longitude: null }, { radiusM: null }],
        project: { primaryOrganizationId: orgId, status: "active" },
      },
    });
    const reiseParUoppnaaelige = await ctx.prisma.reisetidMatrise.count({
      where: { organizationId: orgId, kjoretidMin: UOPPNAAELIG },
    });
    // Reise-avstandsskala (grensepunkter): editor + varsel-demping. Når firmaet
    // har konfigurert bånd som peker på en art, er navne-match-tvetydigheten løst
    // deterministisk → klienten skjuler 0/≥2-varslene (analogt med reiseLonnsartId).
    const reiseGrenser = await ctx.prisma.organizationReiseGrense.findMany({
      where: { organizationId: orgId },
      select: { id: true, grenseM: true, lonnsartId: true },
      orderBy: { grenseM: "asc" },
    });
    return {
      ...setting,
      reiseLonnsartMatchAntall,
      reiseByggeplasserUtenPunkt,
      reiseParUoppnaaelige,
      reiseGrenser,
    };
  }),

  // POST 2026-11-14 (8) punkt 2 — «Dette må være på plass» øverst i
  // Reise-regelsett: det reiseberegningen avhenger av som bor på andre sider.
  // Firma-admin i input-firmaet (samme vakt som hentSetting); alle oppslag
  // filtrerer på firmaet (oppmøtested/matrise på organizationId, byggeplass via
  // prosjektets primaryOrganizationId). Kun aktive prosjekter — samme utvalg
  // som telleren i hentSetting; avsluttede prosjekter får ikke ny reise.
  hentReiseForutsetninger: protectedProcedure
    .input(z.object({ organizationId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      const orgId = await verifiserFirmaAdmin(ctx.prisma, ctx.userId, input.organizationId);
      // (1) Oppmøtesteder — lat/lng er påkrevd i skjemaet, så aktiv = har koordinat.
      const oppmotesteder = await ctx.prisma.oppmotested.findMany({
        where: { organizationId: orgId, aktiv: true },
        select: { id: true, navn: true },
        orderBy: { navn: "asc" },
      });
      // (2) Byggeplasser: geofencen krever punkt + radius (`tilGeofencer`).
      const byggeplasser = await ctx.prisma.byggeplass.findMany({
        where: { project: { primaryOrganizationId: orgId, status: "active" } },
        select: {
          id: true,
          name: true,
          latitude: true,
          longitude: true,
          radiusM: true,
          project: { select: { id: true, name: true } },
        },
        orderBy: [{ project: { name: "asc" } }, { name: "asc" }],
      });
      const harPunkt = (b: { latitude: number | null; longitude: number | null }) =>
        b.latitude != null && b.longitude != null;
      const byggeplasserMangler = byggeplasser
        .filter((b) => !harPunkt(b) || b.radiusM == null)
        .map((b) => ({
          id: b.id,
          navn: b.name,
          prosjektId: b.project.id,
          prosjektNavn: b.project.name,
          manglerPunkt: !harPunkt(b),
          manglerRadius: b.radiusM == null,
        }));
      // (3) Par aktivt oppmøtested × byggeplass med punkt (det «Beregn» fyller).
      // Mangler = ingen matriserad, eller rad uten avstand (km-terskelen regner
      // manglende avstand stille som under terskelen, reise.ts).
      const medPunkt = byggeplasser.filter(harPunkt);
      const matrise =
        oppmotesteder.length > 0 && medPunkt.length > 0
          ? await ctx.prisma.reisetidMatrise.findMany({
              where: {
                organizationId: orgId,
                oppmotestedId: { in: oppmotesteder.map((o) => o.id) },
                byggeplassId: { in: medPunkt.map((b) => b.id) },
              },
              select: { oppmotestedId: true, byggeplassId: true, kjoretidMin: true, avstandM: true },
            })
          : [];
      const parNokkel = (o: string, b: string) => `${o}|${b}`;
      const radPerPar = new Map(matrise.map((r) => [parNokkel(r.oppmotestedId, r.byggeplassId), r]));
      const parTotalt = oppmotesteder.length * medPunkt.length;
      let parManglerAvstand = 0;
      const uoppnaaelige: { oppmotested: string; byggeplass: string; prosjekt: string }[] = [];
      for (const o of oppmotesteder) {
        for (const b of medPunkt) {
          const rad = radPerPar.get(parNokkel(o.id, b.id));
          if (rad && rad.kjoretidMin === UOPPNAAELIG) {
            uoppnaaelige.push({ oppmotested: o.navn, byggeplass: b.name, prosjekt: b.project.name });
          } else if (!rad || rad.avstandM == null) {
            parManglerAvstand++;
          }
        }
      }
      return {
        oppmotesteder: oppmotesteder.length,
        byggeplasserMangler,
        parTotalt,
        parManglerAvstand,
        uoppnaaelige,
      };
    }),

  // T4-d (2026-05-16): medlems-tilgjengelig subset av OrganizationSetting
  // for mobil-cache. Returnerer KUN arbeidstid-defaults + edit-flagg —
  // sensitive felter (timezone, tilgang-policies, kompetanse-policy) er
  // utelatt slik at sikkerhets-grensen rundt hentSetting forblir intakt.
  hentArbeidstidDefaults: protectedProcedure
    .input(z.object({ organizationId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      await verifiserOrganisasjonTilgang(ctx.userId, input.organizationId);
      const setting = await ctx.prisma.organizationSetting.upsert({
        where: { organizationId: input.organizationId },
        create: { organizationId: input.organizationId },
        update: {},
        select: {
          standardStartTid: true,
          standardSluttTid: true,
          standardPauseMin: true,
          // 2026-07-08: pausevindu = skiftstart + standardPauseEtterTimer (t).
          standardPauseEtterTimer: true,
          // DEPRECATED — beholdes til data er migrert (to-stegs). Brukes ikke lenger av klienten.
          standardPauseFra: true,
          tillattRedigerVedAttestering: true,
          // T.5 (2026-05-16): mobil-cache trenger feltet for å avrunde picker-input.
          tidsrundingMinutter: true,
          // Slice 4b-2 (2026-06-21): arbeidstids-varsel-terskel (timer/dagsseddel).
          arbeidstidVarselTimer: true,
          // Fase 3 (§ B): reise-regelsett for offline reise-forslag i «Slutt dag».
          reiseTerskelMin: true,
          // Reise-terskel-km (2026-09-08): mobil-klassifisering trenger enhet + km-terskel.
          reiseTerskelEnhet: true,
          reiseTerskelM: true,
          reiseUnderTerskelType: true,
          reiseOverTerskelType: true,
          reisetidTellerOvertid: true,
          // Kort-id-spec § 11.4 (F1): prosjektleder kan attestere fravær uten prosjekt.
          fravaerAttesteresAvProsjektleder: true,
          reiseLonnsartId: true,
          // Prosjektkort L1: visningsmodus for sedelen (dagskort | prosjektkort).
          timerRegistreringsmodus: true,
        },
      });
      // Avstandsbånd (2026-09-11): mobilens offline-resolver (`hentReiseLonnsartId`)
      // trenger grensepunktene for å velge riktig reise-lønnsart etter avstand.
      // Ligger her — IKKE i firma-admin-`hentSetting` — fordi mobil-cachen
      // (`organizationSettingKatalog`/`reiseGrensepunktKatalog`) leser dette
      // member-subsettet. Tilgangsflaten utvides IKKE: en grense er avstand +
      // lønnsart-id, og arbeideren ser allerede sine egne lønnsarter og sin egen
      // reiseavstand. De utelatte sensitive feltene (:1066-1068) er urørt.
      const reiseGrenser = await ctx.prisma.organizationReiseGrense.findMany({
        where: { organizationId: input.organizationId },
        select: { grenseM: true, lonnsartId: true },
        orderBy: { grenseM: "asc" },
      });
      return { ...setting, reiseGrenser };
    }),

  // Kalender-effektiv arbeidstid for en gitt dato (medlems-tilgjengelig).
  // Wrapper service-funksjonen som a2-prefyllet + mobil (via lokal cache)
  // bruker. Tidene (start/slutt/pause) følger sommertid i ArbeidstidsKalender;
  // halvdag og firma-fri endrer bare `dagensNorm` (H1a), ikke tidene.
  // Web-dagsseddel prefyller Fra/Til fra denne (paritet med mobil).
  hentEffektivArbeidstid: protectedProcedure
    .input(
      z.object({
        organizationId: z.string().uuid(),
        dato: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Forventet YYYY-MM-DD"),
      }),
    )
    .query(async ({ ctx, input }) => {
      await verifiserOrganisasjonTilgang(ctx.userId, input.organizationId);
      // new Date("YYYY-MM-DD") = UTC-midnatt, samme som a2 (dagsseddel.ts) —
      // service bruker getUTCFullYear + dato-sammenligning mot kalenderen.
      return hentEffektivArbeidstidService(input.organizationId, new Date(input.dato));
    }),

  // Oppdater OrganizationSetting (alle felter valgfrie, gjør upsert).
  oppdaterSetting: protectedProcedure
    .input(
      z.object({
        organizationId: z.string().uuid(),
        timezone: z.string().min(1).optional(),
        timerTilgangDefault: z
          .enum(["alle-ansatte", "kun-prosjektmedlemmer", "sertifiserte"])
          .optional(),
        vareforbrukTilgangDefault: z
          .enum(["alle-ansatte", "kun-prosjektmedlemmer", "sertifiserte"])
          .optional(),
        maskinbrukTilgangDefault: z
          .enum(["alle-ansatte", "kun-prosjektmedlemmer", "sertifiserte"])
          .optional(),
        // Registreringsmodell fase 2: firmadefault for prosjekttilgang. Gjelder som
        // utgangspunkt for nye ansatte (per-ansatt prosjektTilgang overstyrer).
        // Default 'manuell' (Kenneth-vedtak 2026-08-28); firmaet kan flytte den selv.
        prosjektTilgangDefault: z.enum(["alle", "avdeling", "manuell"]).optional(),
        kompetanseRegistreringTilgang: z
          .enum(["firma_admin", "bruker_egen", "alle"])
          .optional(),
        // T7-2b2 (2026-05-14): default false. Settings-UI i T7-2b3.
        tillattRedigerVedAttestering: z.boolean().optional(),
        // w7 (B15, § 8.5): «Attestant kan attestere egne timer». Default false (Nei). Bare
        // firma-admin skriver (verifiserFirmaAdmin under). Håndheves i dagsseddel.ts (`krevIkkeEgenSedel`).
        tillattSelvAttestering: z.boolean().optional(),
        // B118 leveranse 2 (S2 B): «Rekkefølge for attestering». "ett" = dagen er attestert når
        // siste linje er attestert; "to" = lønnsansvarlig attesterer dagen etter prosjektlederne.
        attesteringTrinn: z.enum(["ett", "to"]).optional(),
        // Godkjenning § 2.5 (Kenneth 2026-12-19 «av, da kan firmaet overstyre selv ved behov»):
        // prosjektadmin og firmaadmin i eierfirmaet ser alle godkjenningssaker. Bare firma-admin skriver.
        adminSerAlleGodkjenninger: z.boolean().optional(),
        // T.4 (2026-05-16): firma-default for normal arbeidsdag.
        standardStartTid: z
          .string()
          .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Forventet HH:MM (00:00–23:59)")
          .optional(),
        standardSluttTid: z
          .string()
          .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Forventet HH:MM (00:00–23:59)")
          .optional(),
        standardPauseMin: z.number().int().min(0).max(480).optional(),
        // Slice 4b-2 (2026-06-21): arbeidstids-varsel-terskel (timer per
        // dagsseddel). 13 default (AML § 10-6), firma hever til 16 ved tariff.
        arbeidstidVarselTimer: z.number().int().min(1).max(24).optional(),
        // 2026-07-08: pausevindu starter etter X timer inn i skiftet (relativt
        // til skiftstart). 0–12 t. Erstatter standardPauseFra.
        standardPauseEtterTimer: z.number().min(0).max(12).optional(),
        // DEPRECATED 2026-07-08 (to-stegs migrering) — skrives ikke lenger fra
        // UI. Zod beholdt for bakover-kompat til feltet droppes.
        standardPauseFra: z
          .union([
            z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Forventet HH:MM (00:00–23:59)"),
            z.null(),
          ])
          .optional(),
        // T.5 (2026-05-16): tidsrunding for picker-input på timer-/maskin-rad.
        // null = ingen avrunding. Verdier 15/30/60 minutter er de eneste støttede
        // per locked design — andre intervaller gir uforutsigbar UX.
        tidsrundingMinutter: z
          .union([z.literal(15), z.literal(30), z.literal(60), z.null()])
          .optional(),
        // Fase 3 (§ B): reise-regelsett. Terskel i minutter, retning under/over
        // terskel, om reisetid teller mot overtid, og konkret reise-lønnsart.
        reiseTerskelMin: z.number().int().min(0).max(1440).optional(),
        // Reise-terskel-km (2026-09-08): enhet-diskriminator + km-terskel i meter.
        // "minutter" bruker reiseTerskelMin (som før); "km" bruker reiseTerskelM.
        reiseTerskelEnhet: z.enum(["minutter", "km"]).optional(),
        // Meter (7,5 km = 7500). Tak 1 000 000 m (1000 km) — romslig for Norge.
        // null = nullstill (firma uten km-terskel).
        reiseTerskelM: z.number().int().min(0).max(1_000_000).nullable().optional(),
        reiseUnderTerskelType: z.enum(["arbeidstid", "reisetid"]).optional(),
        reiseOverTerskelType: z.enum(["arbeidstid", "reisetid"]).optional(),
        reisetidTellerOvertid: z.boolean().optional(),
        // Kort-id-spec § 11.4 (F1): bare firma-admin skriver (verifiserFirmaAdmin under).
        // Virker fra neste attestering; attesterte rader røres ikke.
        fravaerAttesteresAvProsjektleder: z.boolean().optional(),
        // null = nullstill (fallback til navne-match), uuid = peker på lønnsart.
        reiseLonnsartId: z.string().uuid().nullable().optional(),
        // B Kloss 2b (2026-07-24): auto-prosjektadmin. "alle_firma_admins" →
        // firmaets firma-admins auto-legges som ProjectMember.role=admin ved
        // oppretting av NYE prosjekter. "av" = dagens oppførsel.
        autoProsjektAdmin: z.enum(["av", "alle_firma_admins"]).optional(),
        // B6 v3 (V16): lønnsnormens kilde. "fast" = lovnorm (dagsnorm-kolonnen),
        // "kalender" = sesongutledet. B3 (V6): pausevinduets referanse.
        normKilde: z.enum(["fast", "kalender"]).optional(),
        pauseReferanse: z.enum(["fastStart", "ankomst"]).optional(),
        // Prosjektkort L1 (2026-11-05): visningsmodus for timeføring. Bare
        // firma-admin skriver (verifiserFirmaAdmin under). Slår inn umiddelbart.
        timerRegistreringsmodus: z.enum(["dagskort", "prosjektkort"]).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { organizationId: inputOrgId, ...settingData } = input;
      const orgId = await verifiserFirmaAdmin(ctx.prisma, ctx.userId, inputOrgId);

      // Fase 3: reise-lønnsart er svak FK → timer.Lonnsart. Org-isolasjon
      // håndheves i app-lag — valider at arten finnes i firmaets katalog når
      // en ID settes (ikke ved null = nullstill).
      if (settingData.reiseLonnsartId) {
        const art = await ctx.prismaTimer.lonnsart.findFirst({
          where: { id: settingData.reiseLonnsartId, organizationId: orgId },
          select: { id: true },
        });
        if (!art) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Reise-lønnsart finnes ikke i firmaets katalog",
          });
        }
      }

      // Reise-terskel-km: fang forrige enhet FØR upsert for å oppdage bytte.
      // B118 leveranse 2: forrige trinn for loggen ved bytte.
      const forrige = await ctx.prisma.organizationSetting.findUnique({
        where: { organizationId: orgId },
        select: { reiseTerskelEnhet: true, attesteringTrinn: true },
      });

      const oppdatert = await ctx.prisma.organizationSetting.upsert({
        where: { organizationId: orgId },
        create: {
          organizationId: orgId,
          ...settingData,
        },
        update: settingData,
      });

      // Auto-recompute ved BYTTE til km: fyll matrisens avstand så km-
      // klassifisering virker uten at noen trykker «Beregn matrise». Fire-and-
      // forget — en stille feilet reberegning dekkes av «avstand mangler for N
      // par»-varselet i firmainnstillingene (gate-krav b). Kun ved faktisk
      // bytte, ikke hver lagring mens firmaet allerede står på km.
      if (
        settingData.reiseTerskelEnhet === "km" &&
        forrige?.reiseTerskelEnhet !== "km"
      ) {
        recomputeMatriseIBakgrunn({ organizationId: orgId });
      }

      // B118 leveranse 2 (SVAR orkestrator 2026-12-06): med ett trinn er en dag attestert når
      // siste linje er attestert, av den som attesterte den. «Klar for lønn»-dagene får derfor
      // den regelen (`fullforKlareDagerEttTrinn`), aldri den som bytter. Innstillingen (kjerne-
      // basen) og dagene (timer-basen) kan ikke ligge i én transaksjon; derfor kjøres oppryddingen
      // ved HVER lagring av «ett» og er idempotent — en avbrutt kjøring rettes ved neste lagring.
      if (settingData.attesteringTrinn === "ett") {
        const antallDager = await fullforKlareDagerEttTrinn(ctx.prismaTimer, orgId);
        const fra = lesAttesteringTrinn(forrige?.attesteringTrinn);
        if (fra !== "ett" || antallDager > 0) {
          await ctx.prisma.activity.create({
            data: {
              actorUserId: ctx.userId,
              organizationId: orgId,
              targetType: "OrganizationSetting",
              targetId: orgId,
              action: "bytt_attesteringtrinn",
              payload: { fra, til: "ett", antallDager },
            },
          });
        }
      } else if (settingData.attesteringTrinn === "to" && lesAttesteringTrinn(forrige?.attesteringTrinn) !== "to") {
        await ctx.prisma.activity.create({
          data: {
            actorUserId: ctx.userId,
            organizationId: orgId,
            targetType: "OrganizationSetting",
            targetId: orgId,
            action: "bytt_attesteringtrinn",
            payload: { fra: "ett", til: "to", antallDager: 0 },
          },
        });
      }

      return oppdatert;
    }),

  /**
   * B118 leveranse 2: antall «Klar for lønn»-dager i firmaet — tallet i modalen ved bytte fra to
   * til ett trinn («N dager står Klar for lønn. Med ett trinn er de ferdig attestert.»).
   */
  tellKlarForLonn: protectedProcedure
    .input(z.object({ organizationId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      const orgId = await verifiserFirmaAdmin(ctx.prisma, ctx.userId, input.organizationId);
      return { antall: await tellKlareDager(ctx.prismaTimer, orgId) };
    }),

  // Sett firmaets reise-avstandsskala (grensepunkter) — A.Markussen-krav
  // 2026-09-11. Replace-all: hele skalaen sendes, gammelt sett byttes atomisk.
  // Grensepunkter (ikke intervaller) → overlapp strukturelt umulig; UNIQUE(orgId,
  // grenseM) i DB fanger duplikat. lonnsartId null = hull (fallback over grensen).
  settReiseGrensepunkter: protectedProcedure
    .input(
      z.object({
        organizationId: z.string().uuid(),
        grenser: z
          .array(
            z.object({
              // Meter, 0 ≤ grenseM ≤ 1 000 000 (1000 km) — samme tak som reiseTerskelM.
              grenseM: z.number().int().min(0).max(1_000_000),
              // null = hull (ingen art over grensen → fallback). uuid = reise-lønnsart.
              lonnsartId: z.string().uuid().nullable(),
            }),
          )
          .max(50),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const orgId = await verifiserFirmaAdmin(ctx.prisma, ctx.userId, input.organizationId);

      // Avvis duplikate grensepunkter i input (DB-unik ville også fanget det, men
      // en tydelig feil er bedre enn en constraint-violation).
      const grenser = input.grenser;
      const unikeGrenser = new Set(grenser.map((g) => g.grenseM));
      if (unikeGrenser.size !== grenser.length) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "To grensepunkter kan ikke ha samme avstand",
        });
      }

      // Valider at hver ikke-null lønnsart finnes i firmaets katalog (svak FK →
      // timer.Lonnsart, org-isolasjon i app-lag — samme mønster som reiseLonnsartId).
      const artIder = [
        ...new Set(
          grenser
            .map((g) => g.lonnsartId)
            .filter((id): id is string => id != null),
        ),
      ];
      if (artIder.length > 0) {
        const funnet = await ctx.prismaTimer.lonnsart.findMany({
          where: { id: { in: artIder }, organizationId: orgId },
          select: { id: true },
        });
        if (funnet.length !== artIder.length) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Reise-lønnsart finnes ikke i firmaets katalog",
          });
        }
      }

      // Replace-all atomisk: slett gammelt sett, sett inn nytt. Skalaen er liten
      // og redigeres sjelden — enklere enn diff, og aldri en halvskrevet tilstand.
      await ctx.prisma.$transaction([
        ctx.prisma.organizationReiseGrense.deleteMany({
          where: { organizationId: orgId },
        }),
        ...(grenser.length > 0
          ? [
              ctx.prisma.organizationReiseGrense.createMany({
                data: grenser.map((g) => ({
                  organizationId: orgId,
                  grenseM: g.grenseM,
                  lonnsartId: g.lonnsartId,
                })),
              }),
            ]
          : []),
      ]);

      return { antall: grenser.length };
    }),

  /**
   * Aktiver eller deaktiver firmamodul (Steg 1c Fase B).
   *
   * Aktiver: setter har_*_modul=true + syncer ProjectModule-rader for alle
   * prosjekter firmaet er knyttet til (primary eller partner) — eksisterende
   * rader reaktiveres, nye opprettes med status='aktiv'.
   *
   * Deaktiver: setter har_*_modul=false + setter alle ProjectModule-rader for
   * firmaet til status='arkivert'. Rader beholdes — historikk bevares.
   *
   * Atomisk via $transaction. Tilgang gates til sitedoc_admin og firmaets
   * company_admin via autoriserAdminForFirma.
   */
  settFirmamodul: protectedProcedure
    .input(
      z.object({
        organizationId: z.string().uuid(),
        slug: z.enum(["timer", "maskin", "varelager"]),
        aktiver: z.boolean(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const orgId = await verifiserFirmaAdmin(ctx.prisma, ctx.userId, input.organizationId);

      // Steg 1e Fase C: OrganizationModule er eneste sannhetskilde.
      // har_*_modul-flaggene er droppet — ingen dual-write.
      await ctx.prisma.$transaction(async (tx) => {
        if (input.aktiver) {
          await skrivOrganizationModuleAktiver(tx, orgId, input.slug, ctx.userId);
          await syncProjektModulerPaaAktiver(tx, orgId, input.slug);
        } else {
          await skrivOrganizationModuleDeaktiver(tx, orgId, input.slug, ctx.userId);
          await syncProjektModulerPaaDeaktiver(tx, orgId, input.slug);
        }
      });

      // Steg 3 (2026-08-11): generisk seed-dispatch ETTER kjerne-tx commit.
      // Kryss-DB (katalog i modul-db) kan ikke være i tx-en over. Idempotent +
      // policy-bevisst (steg 2). Feil svelges aldri — logg tydelig med org +
      // datatype; modulen står som aktiv (steg 5 lar status rapportere 'mangler').
      let seedFeil: Awaited<ReturnType<typeof seedFirmamodulKatalog>>["feil"] = [];
      if (input.aktiver) {
        const resultat = await seedFirmamodulKatalog(input.slug, orgId);
        seedFeil = resultat.feil;
        if (seedFeil.length > 0) {
          console.error(
            `[Firmamodul-seed] Katalog-seed delvis feilet etter aktivering — org=${orgId} modul=${input.slug}. Modulen er aktiv, katalogen kan være ufullstendig:`,
            seedFeil,
          );
        }
      }

      return { ok: true, seedFeil };
    }),

  /**
   * Slå opp firma i Brønnøysund Enhetsregisteret på organisasjonsnummer.
   * Åpent API — ingen autentisering kreves mot Brreg, men vi krever
   * innlogget bruker for å forhindre at endepunktet brukes som anonym proxy.
   */
  hentFraBrreg: protectedProcedure
    .input(z.object({ orgnr: z.string().min(1) }))
    .query(async ({ input }) => {
      try {
        return await hentFirmaFraBrreg(input.orgnr);
      } catch (e) {
        if (e instanceof BrregError) {
          const code =
            e.kode === "UGYLDIG_ORGNR"
              ? "BAD_REQUEST"
              : e.kode === "IKKE_FUNNET"
                ? "NOT_FOUND"
                : "INTERNAL_SERVER_ERROR";
          throw new TRPCError({ code, message: e.message });
        }
        throw e;
      }
    }),

});

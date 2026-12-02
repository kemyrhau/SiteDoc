import { z } from "zod";
import { router, protectedProcedure, opprettProsjektProcedure } from "../trpc/trpc";
import { createProjectSchema } from "@sitedoc/shared";
import { generateProjectNumber } from "@sitedoc/shared";
import type { Prisma } from "@sitedoc/db";
import { TRPCError } from "@trpc/server";
import {
  verifiserProsjektmedlem,
  verifiserAdmin,
  hentBrukersOrg,
  hentDeaktiverteOrgIder,
  hentFirmaAdminOrgIder,
  erFirmaAdminForProsjekt,
  kanOppretteProsjekt,
  prosjektTilhørerFirmaWhere,
  arbeiderProsjektWhere,
  erFirmaAdmin,
  resolverOrgFraInput,
  aktivtProsjektmedlemWhere,
  aktivtMedlemWhere,
} from "../trpc/tilgangskontroll";
import { hentAktiveFirmamoduler } from "../services/firmamodul";
import { autoLeggFirmaAdmins } from "../services/autoProsjektAdmin";
import { provisjonerProsjektmedlemskap } from "../services/prosjektTilgangEvaluator";
import { seedStandardProsjektoppsett } from "../services/prosjektSeed";
import { skalOppretterBliMedlem } from "../services/oppretterMedlemskap";

/**
 * Scope for prosjektlistene for alle unntatt sitedoc_admin (FIRMAADMIN-TILGANG A, Kenneth
 * 2026-11-25): aktivt medlemskap, ELLER prosjektet EIES av et firma der brukeren er aktiv
 * `firma_admin`. Aldri prosjekter firmaet bare deltar i (samme grense som
 * `erFirmaAdminForProsjekt`). `hentMine` bruker den ikke — «Mine» er fortsatt medlemskap.
 */
export function medlemEllerFirmaAdminWhere(
  userId: string,
  firmaAdminOrgIder: string[],
): Prisma.ProjectWhereInput {
  const medlem: Prisma.ProjectWhereInput = { members: { some: { userId, ...aktivtMedlemWhere } } };
  if (firmaAdminOrgIder.length === 0) return medlem;
  return { OR: [medlem, { primaryOrganizationId: { in: firmaAdminOrgIder } }] };
}

export const prosjektRouter = router({
  // Hent prosjekter der innlogget bruker er medlem — uavhengig av rolle.
  // B1 (2026-05-07): «Mine prosjekter»-scope skal alltid være medlemskaps-
  // basert, også for sitedoc_admin og company_admin. hentAlle beholder
  // admin-bypass for «Alle prosjekter»-scope.
  // organizationId-input snevrer videre til prosjekter med matchende
  // primaryOrganizationId (brukes når sitedoc_admin har firma valgt).
  hentMine: protectedProcedure
    .input(z.object({ organizationId: z.string().uuid().optional(), inkluderFrosne: z.boolean().optional() }).optional())
    .query(async ({ ctx, input }) => {
      // L3: mobilens katalog skal speile porten (krevAktivAnsettelse) — prosjekter eid av et
      // firma der ansettelsen er deaktivert, er borte selv om medlemsraden er skånet.
      const deaktiverteOrgIder = await hentDeaktiverteOrgIder(ctx.userId!);
      const where: Prisma.ProjectWhereInput = {
        members: { some: { userId: ctx.userId, ...aktivtMedlemWhere } },
        // FL: navigasjon skjuler frosne prosjekter; timer-flater (mobil dagsseddel-
        // katalog) opt-er inn via inkluderFrosne — timer er utenfor frysen.
        ...(input?.inkluderFrosne ? {} : { status: "active" }),
        ...(input?.organizationId
          ? { primaryOrganizationId: input.organizationId }
          : {}),
        ...(deaktiverteOrgIder.length > 0
          ? { NOT: { primaryOrganizationId: { in: deaktiverteOrgIder } } }
          : {}),
      };
      return ctx.prisma.project.findMany({
        where,
        orderBy: { updatedAt: "desc" },
        include: {
          faggrupper: true,
          _count: { select: { members: { where: aktivtMedlemWhere } } },
        },
      });
    }),

  // POST 2026-11-15 (15): «Prosjekter i andre firma» — prosjekter brukeren er aktivt medlem
  // av, men som eies av et firma brukeren IKKE er aktivt ansatt i (gjesteprosjekt, se
  // `erGjesteprosjekt` i @sitedoc/shared). Uavhengig av valgt firma: prosjektvelgeren viser
  // dem i egen gruppe, så de ikke forsvinner når brukeren bytter firma. Endrer ingen
  // eksisterende liste og ingen tilgang — porten (verifiserProsjektmedlem) er den samme.
  //
  // `firmaKoblet`: et av brukerens aktive firma er koblet til prosjektet via
  // ProjectOrganization. Da er prosjektet også firmaets (prosjektTilhørerFirmaWhere) og
  // Timer vises som før (Kenneth-vedtak 1); ellers skjuler klienten Timer for gjesten.
  hentGjesteprosjekter: protectedProcedure.query(async ({ ctx }) => {
    const ansettelser = await ctx.prisma.organizationMember.findMany({
      where: { userId: ctx.userId!, status: "aktiv" },
      select: { organizationId: true },
    });
    const mineFirmaIder = ansettelser.map((a) => a.organizationId);
    const deaktiverteOrgIder = await hentDeaktiverteOrgIder(ctx.userId!);
    const prosjekter = await ctx.prisma.project.findMany({
      where: {
        members: { some: { userId: ctx.userId, ...aktivtMedlemWhere } },
        status: "active",
        AND: [
          // Standalone (eier null) er aldri gjest; eget firma er ikke gjest.
          { primaryOrganizationId: { not: null } },
          { NOT: { primaryOrganizationId: { in: mineFirmaIder } } },
          // L3: deaktivert ansettelse i eier-firma stenger porten — samme filter som hentMine.
          ...(deaktiverteOrgIder.length > 0
            ? [{ NOT: { primaryOrganizationId: { in: deaktiverteOrgIder } } }]
            : []),
        ],
      },
      orderBy: { updatedAt: "desc" },
      select: {
        id: true,
        name: true,
        projectNumber: true,
        internalProjectNumber: true,
        status: true,
        description: true,
        address: true,
        latitude: true,
        longitude: true,
        primaryOrganizationId: true,
        primaryOrganization: { select: { id: true, name: true } },
        projectOrganizations: {
          where: { organizationId: { in: mineFirmaIder } },
          select: { organizationId: true },
        },
      },
    });
    return prosjekter.map(({ projectOrganizations, ...p }) => ({
      ...p,
      firmaKoblet: projectOrganizations.length > 0,
    }));
  }),

  // Fase 2 / T.10: prosjektvelger for Timer. Firma-skopet, IKKE medlemskaps-skopet: timer
  // er en firma-flate (et firma kan føre timer mot ethvert prosjekt det eier eller er koblet
  // til — jf. verifiserProsjekterTilhørerFirma).
  //
  // Kenneth-vedtak 2026-10-09: timer følger firmaet man er LOGGET INN i (`valgtFirma`), ikke
  // medlemskapet. Klienten sender `organizationId`; serveren verifiserer tilgang via
  // `resolverOrgFraInput` (sitedoc_admin → hvilket som helst firma; andre → kun eget aktivt
  // medlemskap, ellers FORBIDDEN). Utelatt `organizationId` (eldre mobilklient) faller
  // tilbake til brukerens egen org — identisk med tidligere oppførsel.
  //
  // Lista bruker SAMME regel (`prosjektTilhørerFirmaWhere`) som skrive-vakta, så velgeren
  // aldri tilbyr et prosjekt skrivingen avviser (feltfunn 2026-10-09: medlemskaps-lista
  // tilbød «UNN - prosjekter» i et annet firma → skrivingen kastet FORBIDDEN). Dekker eide
  // (inkl. interne, type="internt") og ProjectOrganization-koblede prosjekter. Brukes KUN
  // av timer-flate.
  //
  // Runde 24 steg 8 (Kenneth 2026-12-01 «Anbefaling (A)»): arbeideren som fører egne timer får
  // arbeiderregelen (`arbeiderProsjektWhere`: medlem eller internt prosjekt i firmaet) — samme regel
  // som skrivevakten `verifiserArbeiderProsjekter`. Firmaadmin og attesteringen
  // (`rolle: "attestering"`) beholder firmaregelen; `rolle: "navn"` er navneoppslaget for rader som
  // allerede står (ingen velger) og gir også firmalista — som før, så ingen rad mister navnet.
  hentForTimer: protectedProcedure
    .input(
      z
        .object({ organizationId: z.string().uuid().optional(), rolle: z.enum(["attestering", "navn"]).optional() })
        .optional(),
    )
    .query(async ({ ctx, input }) => {
      const orgId = await resolverOrgFraInput(ctx.userId, input?.organizationId);
      const firmaliste = input?.rolle !== undefined || (await erFirmaAdmin(ctx.userId, orgId));
      return ctx.prisma.project.findMany({
        where: firmaliste ? prosjektTilhørerFirmaWhere(orgId) : arbeiderProsjektWhere(ctx.userId, orgId),
        orderBy: [{ type: "asc" }, { updatedAt: "desc" }],
        include: {
          faggrupper: true,
          _count: { select: { members: { where: aktivtMedlemWhere } } },
        },
      });
    }),

  // Hent alle prosjekter (sitedoc_admin ser alle, kan filtreres på firma).
  // `inkluderFrosne`: timer-flater trenger avsluttede/arkiverte prosjekter (en ansatt
  // skal kunne føre glemte timer selv om prosjektet ble arkivert). Navigasjonslister
  // lar det stå av (default) → frosne skjules for vanlige brukere (FL-vedtak 2026-09-06).
  hentAlle: protectedProcedure
    .input(z.object({ organizationId: z.string().uuid().optional(), inkluderFrosne: z.boolean().optional() }).optional())
    .query(async ({ ctx, input }) => {
      const bruker = await ctx.prisma.user.findUniqueOrThrow({ where: { id: ctx.userId }, select: { role: true } });
      const erSitedocAdmin = bruker.role === "sitedoc_admin";
      // Fase 2 / T.10: hentAlle er en kundevendt liste — interne prosjekter
      // (type="internt") filtreres alltid ut. Member-scopet er allerede uten interne
      // (de har ingen ProjectMember-rader); type-filteret er nødvendig for
      // sitedoc_admin-grenen og firmaadmin-grenen (eierfirmaets prosjekter, A 2026-11-25).
      //
      // Deaktivert ansettelse: L3 avslutter ProjectMember-radene i firmaets
      // prosjekter, men rader skånet av vilkåret og deaktiveringer fra før L3 står
      // åpne — member-scopet ville da vist prosjekter brukeren ikke kan åpne. Ekskluder prosjekter eid av org der
      // ansettelsen er deaktivert — speiler krevAktivAnsettelse ved porten.
      const deaktiverteOrgIder = erSitedocAdmin
        ? []
        : await hentDeaktiverteOrgIder(ctx.userId!);
      const firmaAdminOrgIder = erSitedocAdmin ? [] : await hentFirmaAdminOrgIder(ctx.userId!);
      const where: Prisma.ProjectWhereInput = erSitedocAdmin
        ? input?.organizationId
          ? { type: "kunde", primaryOrganizationId: input.organizationId }
          : { type: "kunde" }
        : {
            type: "kunde",
            ...medlemEllerFirmaAdminWhere(ctx.userId!, firmaAdminOrgIder),
            // FL (Kenneth-vedtak 2026-09-06): frosne prosjekter (avsluttet/arkivert/
            // deaktivert) er borte for vanlige brukere. Firma-admin finner dem i
            // firmalisten (organisasjon.hentProsjekter), ikke her — to steder å se det
            // samme er verre enn ett. Timer-flater opt-er inn via inkluderFrosne.
            ...(input?.inkluderFrosne ? {} : { status: "active" }),
            ...(deaktiverteOrgIder.length > 0
              ? { NOT: { primaryOrganizationId: { in: deaktiverteOrgIder } } }
              : {}),
          };
      return ctx.prisma.project.findMany({
        where,
        orderBy: { createdAt: "desc" },
        include: {
          faggrupper: true,
          _count: { select: { members: { where: aktivtMedlemWhere } } },
        },
      });
    }),

  // K3 «Sist brukt» (v1, 2026-07-22): distinkte prosjekter fra brukerens
  // Activity, nyeste createdAt først, topp N. Løser Kenneths «4-5 prosjekter
  // de veksler mellom» — sticky (én verdi) viste bare det siste ene. Ren
  // spørring på eksisterende audit-data (`activity_log`, indeks
  // [actorUserId, createdAt]) — INGEN ny logging. Ingen vekting (v2 er egen
  // sak, ordre § 38). Filtrerer til prosjekter brukeren FORTSATT har tilgang
  // til, samme scope som hentAlle. Tom Activity → klient faller tilbake på sticky.
  hentSistBrukte: protectedProcedure
    .input(
      z
        .object({
          organizationId: z.string().uuid().optional(),
          antall: z.number().int().min(1).max(10).default(5),
        })
        .optional(),
    )
    .query(async ({ ctx, input }) => {
      const antall = input?.antall ?? 5;

      // Nyeste Activity-rader for brukeren med projectId. Tak på 200 rader for å
      // finne nok distinkte prosjekter uten å skanne hele sporet.
      const aktiviteter = await ctx.prisma.activity.findMany({
        where: { actorUserId: ctx.userId, projectId: { not: null } },
        orderBy: { createdAt: "desc" },
        select: { projectId: true },
        take: 200,
      });

      const distinkte: string[] = [];
      for (const a of aktiviteter) {
        if (a.projectId && !distinkte.includes(a.projectId)) {
          distinkte.push(a.projectId);
          if (distinkte.length >= antall) break;
        }
      }
      if (distinkte.length === 0) return [];

      // Samme tilgangs-/scope-regel som hentAlle: kunde-prosjekter, sitedoc_admin
      // ser alle (valgfritt firma-filter), øvrige der de er medlem eller firmaadmin i eierfirmaet.
      const bruker = await ctx.prisma.user.findUniqueOrThrow({
        where: { id: ctx.userId },
        select: { role: true },
      });
      const erSitedocAdmin = bruker.role === "sitedoc_admin";
      const deaktiverteOrgIder = erSitedocAdmin
        ? []
        : await hentDeaktiverteOrgIder(ctx.userId!);
      const firmaAdminOrgIder = erSitedocAdmin ? [] : await hentFirmaAdminOrgIder(ctx.userId!);
      const where: Prisma.ProjectWhereInput = {
        id: { in: distinkte },
        type: "kunde",
        ...(input?.organizationId ? { primaryOrganizationId: input.organizationId } : {}),
        ...(erSitedocAdmin
          ? {}
          : { ...medlemEllerFirmaAdminWhere(ctx.userId!, firmaAdminOrgIder), status: "active" }),
        ...(deaktiverteOrgIder.length > 0
          ? { NOT: { primaryOrganizationId: { in: deaktiverteOrgIder } } }
          : {}),
      };
      // Kun id-ene trengs (klienten mapper mot allerede-lastet prosjektliste).
      // Flat `string[]`-retur unngår tRPC-include-TS2589 på klientsiden.
      const prosjekter = await ctx.prisma.project.findMany({
        where,
        select: { id: true },
      });
      const tilgjengelige = new Set(prosjekter.map((p) => p.id));

      // Behold Activity-rekkefølgen (nyeste først), kun tilgjengelige prosjekter.
      return distinkte.filter((id) => tilgjengelige.has(id));
    }),

  // Hent ett prosjekt med ID
  hentMedId: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      await verifiserProsjektmedlem(ctx.userId, input.id);

      return ctx.prisma.project.findUniqueOrThrow({
        where: { id: input.id },
        include: {
          faggrupper: true,
          members: {
            where: aktivtMedlemWhere,
            include: {
              user: true,
              faggruppeKoblinger: { where: aktivtMedlemWhere, include: { faggruppe: true } },
            },
          },
          templates: true,
          drawings: true,
          folders: { where: { parentId: null }, include: { children: true } },
          projectOrganizations: { select: { id: true } },
        },
      });
    }),

  // Onboarding-fremdrift: booleans for progress-banner på prosjekt-dashbord.
  // Banneret skjules klient-side når alle synlige steg er true.
  // B2 (2026-05-07): utvidet med modul-oppsett-status for Timer/Maskin/Varelager.
  // Modul-pillene vises kun når aktivert (ProjectModule.status="aktiv") og er
  // ferdig når firma-nivå-grunnoppsett er på plass (lønnsart+aktivitet,
  // equipment, vare). Standalone prosjekt (ingen primaryOrganizationId) kan
  // ikke ha firma-moduler aktivert — flaggene er da alltid false.
  hentOnboardingStatus: protectedProcedure
    .input(z.object({ projectId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      await verifiserProsjektmedlem(ctx.userId, input.projectId);

      const [
        dokumentflytAntall,
        brukergruppeAntall,
        sjekklisteMalAntall,
        oppgaveMalAntall,
        lokasjonAntall,
        tegningAntall,
        prosjekt,
        prosjektmoduler,
      ] = await Promise.all([
        ctx.prisma.dokumentflyt.count({ where: { projectId: input.projectId } }),
        ctx.prisma.projectGroup.count({
          where: { projectId: input.projectId, category: "brukergrupper" },
        }),
        // Maler-steget krever minst én sjekklistemal OG én oppgavemal koblet til flyt
        // (Kenneth 2026-09-01). Typen bor på ReportTemplate.category — den bare
        // `dokumentflytMal.count()` gamle predikatet skilte dem ikke.
        ctx.prisma.dokumentflytMal.count({
          where: { dokumentflyt: { projectId: input.projectId }, template: { category: "sjekkliste" } },
        }),
        ctx.prisma.dokumentflytMal.count({
          where: { dokumentflyt: { projectId: input.projectId }, template: { category: "oppgave" } },
        }),
        ctx.prisma.byggeplass.count({ where: { projectId: input.projectId } }),
        // Steg 4 «Lokasjoner + tegninger» krever en faktisk tegning, ikke bare en
        // byggeplass — georef er et hint, ikke en gate, så en ugeoreferert tegning teller.
        ctx.prisma.drawing.count({ where: { projectId: input.projectId } }),
        ctx.prisma.project.findUnique({
          where: { id: input.projectId },
          select: { primaryOrganizationId: true },
        }),
        ctx.prisma.projectModule.findMany({
          where: { projectId: input.projectId, status: "aktiv" },
          select: { moduleSlug: true },
        }),
      ]);

      const aktiveSlugs = new Set(prosjektmoduler.map((m) => m.moduleSlug));
      const timerAktiv = aktiveSlugs.has("timer");
      const maskinAktiv = aktiveSlugs.has("maskin");
      const varelagerAktiv = aktiveSlugs.has("varelager");
      const orgId = prosjekt?.primaryOrganizationId ?? null;

      const [lonnsartAntall, aktivitetAntall, equipmentAntall, vareAntall] =
        await Promise.all([
          timerAktiv && orgId
            ? ctx.prismaTimer.lonnsart.count({ where: { organizationId: orgId } })
            : Promise.resolve(0),
          timerAktiv && orgId
            ? ctx.prismaTimer.aktivitet.count({ where: { organizationId: orgId } })
            : Promise.resolve(0),
          maskinAktiv && orgId
            ? ctx.prismaMaskin.equipment.count({ where: { organizationId: orgId } })
            : Promise.resolve(0),
          varelagerAktiv && orgId
            ? ctx.prismaVarelager.vare.count({ where: { organizationId: orgId } })
            : Promise.resolve(0),
        ]);

      return {
        harDokumentflyt: dokumentflytAntall > 0,
        harBrukergruppe: brukergruppeAntall > 0,
        harSjekklisteMalKoblet: sjekklisteMalAntall > 0,
        harOppgaveMalKoblet: oppgaveMalAntall > 0,
        harLokasjon: lokasjonAntall > 0,
        harTegning: tegningAntall > 0,
        timerAktiv,
        harTimerOppsett: timerAktiv && lonnsartAntall > 0 && aktivitetAntall > 0,
        maskinAktiv,
        harMaskinregister: maskinAktiv && equipmentAntall > 0,
        varelagerAktiv,
        harVarekatalog: varelagerAktiv && vareAntall > 0,
      };
    }),

  // Opprett nytt prosjekt — auto-tilknytter til firma og oppretter ProjectModule-
  // rader for aktive firmamoduler. Steg 2d (2026-05-03): tar valgfri organizationId
  // fra input. Sitedoc_admin sender valgtFirma.id når de oppretter prosjekt på
  // vegne av et kunde-firma. Vanlig bruker fallbacker til egen organizationId.
  // Kan innlogget bruker opprette prosjekter for orgen? UI-gate (server er porten).
  // Speiler gaten i opprett/opprettTestprosjekt: sitedoc_admin ∪ firma_admin ∪
  // prosjekt_oppretter. Brukes for å skjule «Nytt prosjekt» for dem uten retten.
  // Runde 26 funn 3 (Kenneth: «firmaadmin skal kunne åpne»): UI-speil av serverens
  // firma-admin-bypass i verifiserAdmin (`erFirmaAdminForProsjekt` — prosjektets eierfirma,
  // aldri et annet firmas prosjekt). Endrer ingen tilgang; brukes for å ikke sperre
  // «Prosjektinnstillinger» for en firmaadmin serveren allerede slipper inn.
  erFirmaAdmin: protectedProcedure
    .input(z.object({ projectId: z.string().uuid() }))
    .query(({ ctx, input }) => erFirmaAdminForProsjekt(ctx.userId!, input.projectId)),

  kanOpprette: protectedProcedure
    .input(z.object({ organizationId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      const bruker = await ctx.prisma.user.findUniqueOrThrow({
        where: { id: ctx.userId },
        select: { role: true },
      });
      if (bruker.role === "sitedoc_admin") return true;
      return kanOppretteProsjekt(ctx.userId!, input.organizationId);
    }),

  opprett: opprettProsjektProcedure
    .input(createProjectSchema)
    .mutation(async ({ ctx, input }) => {
      const antall = await ctx.prisma.project.count();
      const prosjektnummer = generateProjectNumber(antall + 1);

      const bruker = await ctx.prisma.user.findUniqueOrThrow({
        where: { id: ctx.userId },
        select: { role: true },
      });

      // O-3b: hent brukerens org via OrganizationMember (fallback User.organizationId)
      const brukersOrgId = await hentBrukersOrg(ctx.userId);

      // Velg organizationId: input → eksplisitt, fallback → brukerens egen.
      // Verifiser tilgang når input er gitt.
      let valgtOrgId: string | null = null;
      if (input.organizationId) {
        // Delegerbar rett (2026-09-10): sitedoc_admin ∪ firma_admin ∪
        // prosjekt_oppretter. Tidligere holdt det å tilhøre firmaet — da kunne en
        // lærling opprette prosjekter. brukersOrgId brukes ikke lenger som gate.
        if (
          bruker.role === "sitedoc_admin" ||
          (await kanOppretteProsjekt(ctx.userId!, input.organizationId))
        ) {
          valgtOrgId = input.organizationId;
        } else {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "Ikke tilgang til å opprette prosjekt for dette firmaet",
          });
        }
      } else if (brukersOrgId) {
        valgtOrgId = brukersOrgId;
      }

      // Steg 1e Fase B: les aktive firmamoduler fra OrganizationModule.
      const aktiveFirmaModuler = valgtOrgId
        ? await hentAktiveFirmamoduler(valgtOrgId)
        : [];

      // Strip organizationId + medlemUserIds fra input før spread til Project-data
      // (ingen av dem er kolonner på Project-modellen). medlemUserIds er fase 3-
      // forhåndsvalg for prosjekttilgang-evaluatoren, ikke prosjektdata.
      const { organizationId: _ignore, medlemUserIds, ...projectData } = input;

      // F13c 1A: oppretter for et annet firma enn sitt eget → ikke medlem (se oppretterMedlemskap.ts).
      const oppretterBlirMedlem = await skalOppretterBliMedlem(ctx.userId!, valgtOrgId);

      return ctx.prisma.$transaction(async (tx) => {
        const prosjekt = await tx.project.create({
          data: {
            ...projectData,
            projectNumber: prosjektnummer,
            primaryOrganizationId: valgtOrgId,
            ...(oppretterBlirMedlem
              ? { members: { create: { userId: ctx.userId!, role: "admin" } } }
              : {}),
          },
        });

        if (valgtOrgId) {
          await tx.projectOrganization.create({
            data: {
              organizationId: valgtOrgId,
              projectId: prosjekt.id,
            },
          });

          if (aktiveFirmaModuler.length > 0) {
            await tx.projectModule.createMany({
              data: aktiveFirmaModuler.map((slug) => ({
                projectId: prosjekt.id,
                moduleSlug: slug,
                organizationId: valgtOrgId!,
                status: "aktiv",
              })),
              skipDuplicates: true,
            });
          }
        }

        // Standard prosjektoppsett (grupper m/domener, moduler+maler, faggrupper,
        // dokumentflyter). Delt med admin-veien og testprosjekt-veien — ingen
        // vei skal gi et tomt prosjekt (2026-09-10).
        await seedStandardProsjektoppsett(tx, prosjekt.id, ctx.userId!);

        // B Kloss 2b: auto-legg firma-admins som prosjektadmin hvis firmaet
        // har slått på innstillingen. Dedup mot oppretteren (laget over).
        await autoLeggFirmaAdmins(tx, prosjekt.id, valgtOrgId);

        // Registreringsmodell fase 3: provisjoner ansatte etter firmaets
        // prosjekttilgang-regel (retning A). medlemUserIds = forhåndsvalg fra
        // fremtidig avhukings-UI (ingen klient sender det ennå — se
        // createProjectSchema); undefined → regelen alene bestemmer.
        const tilgang = await provisjonerProsjektmedlemskap(tx, {
          organizationId: valgtOrgId,
          projectIds: [prosjekt.id],
          kandidatUserIds: medlemUserIds,
        });

        // Additivt (Kenneth 2026-12-01): klienten viser «N ansatte fikk tilgang automatisk».
        return { ...prosjekt, tilgang };
      });
    }),

  // Opprett testprosjekt med standardgrupper og moduler (for nye brukere)
  opprettTestprosjekt: opprettProsjektProcedure
    .input(z.object({ organizationId: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      const bruker = await ctx.prisma.user.findUniqueOrThrow({
        where: { id: ctx.userId },
        select: { name: true, role: true },
      });

      // 2026-05-23: firma er nå påkrevd — alle kunder skal være registrert
      // som firma. Tilgang (2026-09-10): sitedoc_admin ∪ firma_admin ∪
      // prosjekt_oppretter. opprettTestprosjekt lager et EKTE prosjekt (ny-bruker-
      // onboarding + admin-malprosjekt), så samme gate som opprett — ellers står
      // hullet åpent via denne døra.
      if (
        bruker.role !== "sitedoc_admin" &&
        !(await kanOppretteProsjekt(ctx.userId!, input.organizationId))
      ) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Ikke tilgang til å opprette prosjekt for dette firmaet",
        });
      }
      const valgtOrgId = input.organizationId;

      // Steg 1e Fase B: les aktive firmamoduler fra OrganizationModule.
      const aktiveFirmaModuler = await hentAktiveFirmamoduler(valgtOrgId);

      const antall = await ctx.prisma.project.count();
      const prosjektnummer = generateProjectNumber(antall + 1);
      const prosjektNavn = `Testside ${bruker.name || "Ukjent"}`;

      // F13c 1A: oppretter for et annet firma enn sitt eget → ikke medlem (se oppretterMedlemskap.ts).
      const oppretterBlirMedlem = await skalOppretterBliMedlem(ctx.userId!, valgtOrgId);

      return ctx.prisma.$transaction(async (tx) => {
        // Opprett prosjektet
        const prosjekt = await tx.project.create({
          data: {
            name: prosjektNavn,
            projectNumber: prosjektnummer,
            primaryOrganizationId: valgtOrgId,
            ...(oppretterBlirMedlem
              ? { members: { create: { userId: ctx.userId!, role: "admin" } } }
              : {}),
          },
        });

        // Auto-tilknytt til valgt firma + auto-opprett ProjectModule-rader
        // for aktive firmamoduler (Steg 1c Fase B). valgtOrgId er garantert
        // string etter required-Zod 2026-05-23.
        await tx.projectOrganization.create({
          data: {
            organizationId: valgtOrgId,
            projectId: prosjekt.id,
          },
        });

        if (aktiveFirmaModuler.length > 0) {
          await tx.projectModule.createMany({
            data: aktiveFirmaModuler.map((slug) => ({
              projectId: prosjekt.id,
              moduleSlug: slug,
              organizationId: valgtOrgId,
              status: "aktiv",
            })),
            skipDuplicates: true,
          });
        }

        // Standard prosjektoppsett (grupper, moduler+maler, faggrupper,
        // dokumentflyter) — delt funksjon, samme som hoved- og admin-veien.
        await seedStandardProsjektoppsett(tx, prosjekt.id, ctx.userId!);

        // B Kloss 2b: auto-legg firma-admins som prosjektadmin hvis firmaet
        // har slått på innstillingen. Dedup mot oppretteren (laget over).
        await autoLeggFirmaAdmins(tx, prosjekt.id, valgtOrgId);

        return prosjekt;
      });
    }),

  // Oppdater prosjekt
  oppdater: protectedProcedure
    .input(
      z.object({
        id: z.string().uuid(),
        name: z.string().min(1).max(255).optional(),
        description: z.string().optional(),
        address: z.string().optional(),
        latitude: z.number().min(-90).max(90).nullable().optional(),
        longitude: z.number().min(-180).max(180).nullable().optional(),
        internalProjectNumber: z.string().max(100).nullable().optional(),
        externalProjectNumber: z.string().max(100).nullable().optional(),
        logoUrl: z.string().max(500).nullable().optional(),
        // Omdøpt fra showInternalProjectNumber (feilbenevnelse — gater SD, ikke internt).
        // Prisma-felt visSiteDocNummer; DB-kolonne uendret via @map. Se terminologi.md.
        visSiteDocNummer: z.boolean().optional(),
        utskriftsinnstillinger: z.object({
          logo: z.boolean(),
          eksternProsjektnummer: z.boolean(),
          prosjektnavn: z.boolean(),
          fraTil: z.boolean(),
          lokasjon: z.boolean(),
          tegningsnummer: z.boolean(),
          vaer: z.boolean(),
        }).optional(),
        sourceLanguage: z.string().min(2).max(5).optional(),
        // status er BEVISST fjernet herfra (FL 2026-09-06): livssyklus eies av
        // `settLivssyklus`, som håndhever firma-admin-gaten, deactivated =
        // leverandør-sperre og arkiv-før-avslutning. Tidligere slapp `oppdater`
        // (verifiserAdmin) en firma-admin til å sette `deactivated` — det gapet er lukket.
      }),
    )
    .mutation(async ({ ctx, input }) => {
      await verifiserAdmin(ctx.userId, input.id);

      // Sjekk om kildespråk endres
      const gammelt = await ctx.prisma.project.findUniqueOrThrow({
        where: { id: input.id },
        select: { sourceLanguage: true },
      });

      const { id, ...data } = input;
      const result = await ctx.prisma.project.update({
        where: { id },
        data,
      });

      // Hvis kildespråk endret: reset languageConfirmed på dokumenter
      // som hadde gammelt kildespråk som detektert → de trenger ny vurdering
      if (input.sourceLanguage && input.sourceLanguage !== gammelt.sourceLanguage) {
        await ctx.prisma.ftdDocument.updateMany({
          where: {
            projectId: id,
            isActive: true,
            detectedLanguage: gammelt.sourceLanguage,
            languageConfirmed: true,
          },
          data: { languageConfirmed: false },
        });
      }

      return result;
    }),

  /**
   * FL — prosjekt-livssyklus (Kenneth-vedtak 2026-09-06). Delt mutasjon for
   * firmaliste-⋮-menyen og prosjektoppsettet. Firma-admin eier Aktivt ↔ Avsluttet
   * ↔ Arkivert (symmetrisk gjenåpning, ingen bekreftelsesmodal). `deactivated` er
   * leverandør-sperre: kun sitedoc-admin kan sette ELLER løfte den. «Avslutt»/
   * «Arkiver» fra aktiv gater på at et dataeksport-arkiv (`EksportJobb` status
   * «klar») finnes — etter avslutning er dokumentene utilgjengelige for deltakerne.
   * Sporet skrives til Activity (kilde for «Avsluttet DD.MM av X» i menyen).
   */
  settLivssyklus: protectedProcedure
    .input(
      z.object({
        id: z.string().uuid(),
        status: z.enum(["active", "completed", "archived", "deactivated"]),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const bruker = await ctx.prisma.user.findUniqueOrThrow({
        where: { id: ctx.userId! },
        select: { role: true, name: true },
      });
      const erSitedocAdmin = bruker.role === "sitedoc_admin";

      const prosjekt = await ctx.prisma.project.findUniqueOrThrow({
        where: { id: input.id },
        select: { status: true, name: true, primaryOrganizationId: true },
      });

      // deactivated = leverandør-sperre: kun sitedoc-admin kan sette den.
      if (input.status === "deactivated" && !erSitedocAdmin) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Kun SiteDoc-administrator kan deaktivere et prosjekt",
        });
      }
      // ...og kun sitedoc-admin kan løfte en eksisterende leverandør-sperre.
      if (prosjekt.status === "deactivated" && !erSitedocAdmin) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Prosjektet er sperret av SiteDoc. Kontakt SiteDoc for å gjenåpne.",
        });
      }

      // Firma-admin eier livssyklusen (sitedoc-admin passerer alltid).
      if (!erSitedocAdmin && !(await erFirmaAdminForProsjekt(ctx.userId!, input.id))) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Kun firmaadministrator kan endre prosjektets livssyklus",
        });
      }

      // «Avslutt»/«Arkiver» fra aktiv krever et FERSKT, ikke-utløpt dataeksport-arkiv.
      // sitedoc-admin (nødutgang) unntas. Overgang mellom to frosne tilstander
      // (completed→archived) krever ikke nytt arkiv — det ble laget ved avslutning.
      //
      // Tre betingelser (løsning B, Kenneth-vedtak 2026-09-13) — alle må holde:
      //   1. status = "klar"              — arkivet er ferdig bygget
      //   2. utloperVed > nå (el. null)   — det er ikke utløpt/slettet
      //   3. fullfortVed >= siste endring — arkivet er laget ETTER siste dokumentendring
      //
      // «Siste endring» = nyeste updatedAt på tvers av Checklist + Task for prosjektet.
      // MÅLT (2026-09-13): dokument-mutasjonene (sjekkliste/oppgave/hms: oppdaterData,
      // endreStatus, settVedleggUrl, opprett) skriver INGEN Activity-rad — Activity dekker
      // kun livssyklus/eksport/timer/vareforbruk. `updatedAt` bumpes derimot av hver
      // checklist.update/task.update (Prisma @updatedAt), så den fanger oppretting, utfylling,
      // statusendring og vedlegg. Activity ville gått grønt på et prosjekt der noen fylte ut
      // femti felter etter eksporten — derfor updatedAt, ikke Activity.
      const gårTilFrossen = input.status === "completed" || input.status === "archived";
      if (gårTilFrossen && prosjekt.status === "active" && !erSitedocAdmin) {
        const naa = new Date();
        // Nyeste ferdige arkiv: det har både ferskest fullfortVed og seneste utloperVed, så
        // det dominerer eldre arkiver på begge akser — én kandidat er tilstrekkelig.
        const arkiv = await ctx.prisma.eksportJobb.findFirst({
          where: { projectId: input.id, status: "klar" },
          orderBy: { fullfortVed: "desc" },
          select: { fullfortVed: true, utloperVed: true },
        });
        if (!arkiv) {
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "livssyklus.gate.arkivMangler" });
        }
        // utloperVed = null → utløper aldri. Feltet betyr «artefakt slettes etter dette»;
        // ingen verdi = ingen planlagt sletting, altså et permanent arkiv som består gaten.
        if (arkiv.utloperVed !== null && arkiv.utloperVed <= naa) {
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "livssyklus.gate.arkivUtlopt" });
        }
        // Siste dokumentendring i prosjektet. Live dokumenter (deletedAt = null) — et slettet
        // dokument skal ikke være i arkivet uansett, så det skal ikke gjøre arkivet «for gammelt».
        // Begge når prosjektet via template.projectId; oppgave.opprett krever templateId, så
        // ingen Task faller utenfor oppslaget.
        const [sisteChecklist, sisteTask] = await Promise.all([
          ctx.prisma.checklist.findFirst({
            where: { template: { projectId: input.id }, deletedAt: null },
            orderBy: { updatedAt: "desc" },
            select: { updatedAt: true },
          }),
          ctx.prisma.task.findFirst({
            where: { template: { projectId: input.id }, deletedAt: null },
            orderBy: { updatedAt: "desc" },
            select: { updatedAt: true },
          }),
        ]);
        const endringer = [sisteChecklist?.updatedAt, sisteTask?.updatedAt].filter(
          (d): d is Date => d != null,
        );
        const sisteEndring = endringer.length ? endringer.reduce((a, b) => (a > b ? a : b)) : null;
        // Ingen dokumenter → ingenting å bli foreldet mot (gaten går grønt). Finnes endringer,
        // må arkivet være fullført OG fullført etter den siste. fullfortVed kan i teorien være
        // null på en klar-jobb; da kan vi ikke bevise ferskhet → nekt.
        if (sisteEndring && (!arkiv.fullfortVed || arkiv.fullfortVed < sisteEndring)) {
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "livssyklus.gate.arkivForGammelt" });
        }
      }

      const oppdatert = await ctx.prisma.project.update({
        where: { id: input.id },
        data: { status: input.status },
      });

      await ctx.prisma.activity.create({
        data: {
          actorUserId: ctx.userId,
          actorNavnSnapshot: bruker.name ?? null,
          organizationId: prosjekt.primaryOrganizationId,
          projectId: input.id,
          targetType: "project",
          targetId: input.id,
          action: `prosjekt_status_${input.status}`,
          payload: { fraStatus: prosjekt.status, tilStatus: input.status, prosjektNavn: prosjekt.name },
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
        },
      });

      return oppdatert;
    }),

  /**
   * FL — lettvekts-oppslag for stoppsiden når en vanlig bruker treffer et avsluttet
   * prosjekt via gammel lenke. Kaller BEVISST ikke frysevakten (den ville kastet) —
   * returnerer kun metadata (navn, status, firmanavn) så klienten kan vise «avsluttet
   * av [firma]», aldri 404/403. Medlemskaps-gatet for å ikke lekke firmanavn til
   * utenforstående.
   */
  hentStoppside: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      const prosjekt = await ctx.prisma.project.findUnique({
        where: { id: input.id },
        select: {
          name: true,
          status: true,
          primaryOrganization: { select: { name: true } },
        },
      });
      if (!prosjekt) throw new TRPCError({ code: "NOT_FOUND", message: "Prosjektet finnes ikke" });

      const bruker = await ctx.prisma.user.findUnique({
        where: { id: ctx.userId! },
        select: { role: true },
      });
      if (bruker?.role !== "sitedoc_admin") {
        const medlem = await ctx.prisma.projectMember.findFirst({
          where: aktivtProsjektmedlemWhere(ctx.userId!, input.id),
          select: { id: true },
        });
        if (!medlem && !(await erFirmaAdminForProsjekt(ctx.userId!, input.id))) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Prosjektet finnes ikke" });
        }
      }

      return {
        prosjektNavn: prosjekt.name,
        status: prosjekt.status,
        firmanavn: prosjekt.primaryOrganization?.name ?? null,
      };
    }),
});

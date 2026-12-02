import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { router, protectedProcedure } from "../trpc/trpc";
import { verifiserProsjektmedlem } from "../trpc/tilgangskontroll";
import { krevProsjektModul } from "../services/modul/krevProsjektModul";
import { hentTilgjengeligeMappeIder } from "../services/folder-tilgang";
import { byggMappeTilgangsFilter } from "../services/mappe-filter";
import { prisma } from "@sitedoc/db";
import { prosesserDokument } from "../services/ftd-prosessering";
// Fire-and-forget dokumentprosessering, in-process. Tidligere gikk dette via et
// HTTP-selvkall til /prosesser/:documentId — et uautentisert, offentlig endepunkt
// på api.sitedoc.no (funnet 2026-09-06). tRPC kjører i samme API-prosess, så
// selvkallet ga ingen isolasjon; det direkte kallet er identisk fire-and-forget
// (ikke await-et) men uten den åpne flaten. Autorisasjon er gjort i kalleren.
function triggerProsessering(documentId: string) {
  prosesserDokument(prisma, documentId).catch(
    (err) => console.error(`Kunne ikke trigge prosessering for ${documentId}:`, err),
  );
}

type AvviksStatus = "Match" | "Endret" | "Ny" | "Fjernet";
export interface AvviksRad {
  postnr: string | null;
  beskrivelse: string | null;
  enhet: string | null;
  mengdeAnbud: number;
  mengdeKontrakt: number;
  mengdeDiff: number;
  sumAnbud: number;
  sumKontrakt: number;
  sumDiff: number;
  status: AvviksStatus;
}

export const mengdeRouter = router({
  hentDokumenter: protectedProcedure
    .input(
      z.object({
        projectId: z.string().uuid(),
        kontraktId: z.string().optional(),
        docType: z.string().optional(),
      }),
    )
    .query(async ({ ctx, input }) => {
      await verifiserProsjektmedlem(ctx.userId, input.projectId);
      await krevProsjektModul(input.projectId, "okonomi");
      const mappeIder = await hentTilgjengeligeMappeIder(
        ctx.userId,
        input.projectId,
      );
      const rå = await ctx.prisma.ftdDocument.findMany({
        where: {
          projectId: input.projectId,
          isActive: true,
          docType: { not: null },
          ...(input.kontraktId ? { kontraktId: input.kontraktId } : {}),
          ...(input.docType ? { docType: input.docType } : {}),
          ...byggMappeTilgangsFilter(mappeIder),
        },
        select: {
          id: true,
          filename: true,
          fileUrl: true,
          docType: true,
          notaType: true,
          notaNr: true,
          kontraktId: true,
          kontraktNavn: true,
          entreprenor: true,
          uploadedAt: true,
          utfortPr: true,
          processingState: true,
          processingError: true,
          utfortTotalt: true,
          utfortForrige: true,
          utfortDenne: true,
          innestaaende: true,
          innestaaendeForrige: true,
          innestaaendeDenne: true,
          nettoDenne: true,
          mva: true,
          sumInkMva: true,
          folder: { select: { id: true, name: true } },
        },
        orderBy: [{ notaNr: "asc" }, { uploadedAt: "desc" }],
      });
      // Konverter Prisma Decimal til Number
      return rå.map((d) => ({
        ...d,
        utfortTotalt: d.utfortTotalt !== null ? Number(d.utfortTotalt) : null,
        utfortForrige: d.utfortForrige !== null ? Number(d.utfortForrige) : null,
        utfortDenne: d.utfortDenne !== null ? Number(d.utfortDenne) : null,
        innestaaende: d.innestaaende !== null ? Number(d.innestaaende) : null,
        innestaaendeForrige: d.innestaaendeForrige !== null ? Number(d.innestaaendeForrige) : null,
        innestaaendeDenne: d.innestaaendeDenne !== null ? Number(d.innestaaendeDenne) : null,
        nettoDenne: d.nettoDenne !== null ? Number(d.nettoDenne) : null,
        mva: d.mva !== null ? Number(d.mva) : null,
        sumInkMva: d.sumInkMva !== null ? Number(d.sumInkMva) : null,
      }));
    }),

  hentPerioder: protectedProcedure
    .input(
      z.object({
        projectId: z.string().uuid(),
        faggruppeId: z.string().uuid().optional(),
      }),
    )
    .query(async ({ ctx, input }) => {
      await verifiserProsjektmedlem(ctx.userId, input.projectId);
      await krevProsjektModul(input.projectId, "okonomi");
      return ctx.prisma.ftdNotaPeriod.findMany({
        where: {
          projectId: input.projectId,
          ...(input.faggruppeId
            ? { faggruppeId: input.faggruppeId }
            : {}),
        },
        include: {
          faggruppe: { select: { id: true, name: true, color: true } },
        },
        orderBy: { periodeNr: "asc" },
      });
    }),

  hentSpecPoster: protectedProcedure
    .input(
      z.object({
        projectId: z.string().uuid(),
        kontraktId: z.string().optional(),
        dokumentId: z.string().optional(),
      }),
    )
    .query(async ({ ctx, input }) => {
      await verifiserProsjektmedlem(ctx.userId, input.projectId);
      await krevProsjektModul(input.projectId, "okonomi");

      const where: { projectId: string; documentId?: string; document?: { kontraktId: string } } = {
        projectId: input.projectId,
      };

      if (input.dokumentId) {
        where.documentId = input.dokumentId;
      } else if (input.kontraktId) {
        where.document = { kontraktId: input.kontraktId };
      }

      const posterRaw = await ctx.prisma.ftdSpecPost.findMany({
        where,
        select: {
          id: true,
          postnr: true,
          beskrivelse: true,
          enhet: true,
          mengdeAnbud: true,
          enhetspris: true,
          sumAnbud: true,
          mengdeDenne: true,
          mengdeTotal: true,
          verdiDenne: true,
          verdiTotal: true,
          prosentFerdig: true,
          nsKode: true,
          nsTittel: true,
          fullNsTekst: true,
          eksternNotat: true,
          importNotat: true,
          ikkeIBudsjett: true,
        },
        orderBy: { postnr: "asc" },
      });

      // Konverter Prisma Decimal til Number
      const poster = posterRaw.map((p) => ({
        id: p.id,
        postnr: p.postnr,
        beskrivelse: p.beskrivelse,
        enhet: p.enhet,
        mengdeAnbud: p.mengdeAnbud !== null ? Number(p.mengdeAnbud) : null,
        enhetspris: p.enhetspris !== null ? Number(p.enhetspris) : null,
        sumAnbud: p.sumAnbud !== null ? Number(p.sumAnbud) : null,
        mengdeDenne: p.mengdeDenne !== null ? Number(p.mengdeDenne) : null,
        mengdeTotal: p.mengdeTotal !== null ? Number(p.mengdeTotal) : null,
        verdiDenne: p.verdiDenne !== null ? Number(p.verdiDenne) : null,
        verdiTotal: p.verdiTotal !== null ? Number(p.verdiTotal) : null,
        prosentFerdig: p.prosentFerdig !== null ? Number(p.prosentFerdig) : null,
        nsKode: p.nsKode,
        nsTittel: p.nsTittel,
        fullNsTekst: p.fullNsTekst,
        eksternNotat: p.eksternNotat,
        importNotat: p.importNotat,
        ikkeIBudsjett: p.ikkeIBudsjett,
      }));

      // Finn forrige notas verdier per postnr (kun ved nota-sammenligning)
      if (!input.dokumentId) return poster;

      const dokument = await ctx.prisma.ftdDocument.findUnique({
        where: { id: input.dokumentId },
        select: { notaNr: true, notaType: true, kontraktId: true },
      });
      if (!dokument?.kontraktId) return poster;

      const erSluttnota = dokument.notaType === "Sluttnota" || dokument.notaNr === null;

      // Finn forrige nota: høyeste notaNr < gjeldende, eller høyeste A-nota for sluttnota
      const forrigeNota = await ctx.prisma.ftdDocument.findFirst({
        where: {
          kontraktId: dokument.kontraktId,
          docType: "a_nota",
          notaType: { not: "Sluttnota" },
          ...(erSluttnota
            ? { notaNr: { not: null } }
            : dokument.notaNr
              ? { notaNr: { lt: dokument.notaNr } }
              : {}),
        },
        orderBy: { notaNr: "desc" },
        select: { id: true, notaNr: true },
      });

      if (!forrigeNota) return poster;

      // Hent forrige notas poster og bygg postnr → verdier map
      const forrigePoster = await ctx.prisma.ftdSpecPost.findMany({
        where: { documentId: forrigeNota.id },
        select: { postnr: true, mengdeTotal: true, verdiTotal: true },
      });

      const forrigeMap = new Map<string, { mengdeForrige: number; verdiForrige: number }>();
      for (const fp of forrigePoster) {
        if (fp.postnr) {
          forrigeMap.set(fp.postnr, {
            mengdeForrige: Number(fp.mengdeTotal ?? 0),
            verdiForrige: Number(fp.verdiTotal ?? 0),
          });
        }
      }

      return poster.map((p) => {
        const forrige = p.postnr ? forrigeMap.get(p.postnr) : undefined;
        return {
          ...p,
          mengdeForrige: forrige?.mengdeForrige ?? null,
          verdiForrige: forrige?.verdiForrige ?? null,
        };
      });
    }),

  hentAvviksanalyse: protectedProcedure
    .input(z.object({ projectId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      await verifiserProsjektmedlem(ctx.userId, input.projectId);
      await krevProsjektModul(input.projectId, "okonomi");

      const specPosts = await ctx.prisma.ftdSpecPost.findMany({
        where: { projectId: input.projectId },
      });
      const forstePeriode = await ctx.prisma.ftdNotaPeriod.findFirst({
        where: { projectId: input.projectId, type: "a_nota" },
        orderBy: { periodeNr: "asc" },
        include: { poster: true },
      });

      if (!forstePeriode) return { rows: [], summary: null };

      const kontraktMap = new Map(
        forstePeriode.poster.map((p) => [p.specPostId, p]),
      );

      const rows: AvviksRad[] = specPosts.map((sp) => {
        const kp = kontraktMap.get(sp.id);
        const mengdeAnbud = Number(sp.mengdeAnbud ?? 0);
        const mengdeKontrakt = kp ? Number(kp.mengdeAnbud ?? 0) : 0;
        const sumAnbud = Number(sp.sumAnbud ?? 0);
        const sumKontrakt = kp ? Number(kp.sumAnbud ?? 0) : 0;

        let status: AvviksStatus;
        if (!kp) status = "Fjernet";
        else if (sumAnbud === sumKontrakt && mengdeAnbud === mengdeKontrakt)
          status = "Match";
        else status = "Endret";

        return {
          postnr: sp.postnr,
          beskrivelse: sp.beskrivelse,
          enhet: sp.enhet,
          mengdeAnbud,
          mengdeKontrakt,
          mengdeDiff: mengdeKontrakt - mengdeAnbud,
          sumAnbud,
          sumKontrakt,
          sumDiff: sumKontrakt - sumAnbud,
          status,
        };
      });

      // Poster i kontrakt som ikke finnes i budsjett → "Ny"
      for (const [specPostId, kp] of kontraktMap) {
        if (!specPosts.find((sp) => sp.id === specPostId)) {
          rows.push({
            postnr: null,
            beskrivelse: "Ny post",
            enhet: null,
            mengdeAnbud: 0,
            mengdeKontrakt: Number(kp.mengdeAnbud ?? 0),
            mengdeDiff: Number(kp.mengdeAnbud ?? 0),
            sumAnbud: 0,
            sumKontrakt: Number(kp.sumAnbud ?? 0),
            sumDiff: Number(kp.sumAnbud ?? 0),
            status: "Ny" as const,
          });
        }
      }

      return {
        rows,
        summary: {
          totalAnbud: rows.reduce((s, r) => s + r.sumAnbud, 0),
          totalKontrakt: rows.reduce((s, r) => s + r.sumKontrakt, 0),
          totalDiff: rows.reduce((s, r) => s + r.sumDiff, 0),
          antallMatch: rows.filter((r) => r.status === "Match").length,
          antallEndret: rows.filter((r) => r.status === "Endret").length,
          antallNy: rows.filter((r) => r.status === "Ny").length,
          antallFjernet: rows.filter((r) => r.status === "Fjernet").length,
        },
      };
    }),

  lagreNotat: protectedProcedure
    .input(z.object({ specPostId: z.string(), tekst: z.string() }))
    .mutation(async ({ ctx, input }) => {
      // Firmagrense: resolver projectId fra spec-posten og verifiser medlemskap
      // (tenant-lekkasje funnet 2026-09-06 — var kun innlogget-gatet).
      const post = await ctx.prisma.ftdSpecPost.findUniqueOrThrow({
        where: { id: input.specPostId },
        select: { projectId: true },
      });
      await verifiserProsjektmedlem(ctx.userId, post.projectId);
      await krevProsjektModul(post.projectId, "okonomi");
      return ctx.prisma.ftdSpecPost.update({
        where: { id: input.specPostId },
        data: { eksternNotat: input.tekst },
      });
    }),

  slettPeriode: protectedProcedure
    .input(z.object({ periodId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      // Firmagrense: resolver projectId fra perioden og verifiser medlemskap
      // (tenant-lekkasje funnet 2026-09-06 — var kun innlogget-gatet).
      const periode = await ctx.prisma.ftdNotaPeriod.findUniqueOrThrow({
        where: { id: input.periodId },
        select: { projectId: true },
      });
      await verifiserProsjektmedlem(ctx.userId, periode.projectId);
      await krevProsjektModul(periode.projectId, "okonomi");
      return ctx.prisma.ftdNotaPeriod.delete({
        where: { id: input.periodId },
      });
    }),

  registrerDokument: protectedProcedure
    .input(
      z.object({
        projectId: z.string().uuid(),
        folderId: z.string().uuid().optional(),
        filename: z.string(),
        fileUrl: z.string(),
        filetype: z.string().optional(),
        docType: z.enum(["anbudsgrunnlag", "a_nota", "t_nota", "mengdebeskrivelse", "varsel", "varsel_om_endring", "endringsmelding", "regningsarbeid", "annet"]).default("annet"),
        kontraktId: z.string().optional(),
        kontraktNavn: z.string().optional(),
        notaType: z.enum(["A-Nota", "T-Nota", "Sluttnota"]).optional(),
        notaNr: z.number().int().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      await verifiserProsjektmedlem(ctx.userId, input.projectId);
      await krevProsjektModul(input.projectId, "okonomi");

      // Sjekk om et soft-slettet dokument med samme filnavn finnes
      const eksisterende = await ctx.prisma.ftdDocument.findUnique({
        where: {
          projectId_filename: {
            projectId: input.projectId,
            filename: input.filename,
          },
        },
      });

      let doc;
      if (eksisterende) {
        // Reaktiver og oppdater
        doc = await ctx.prisma.ftdDocument.update({
          where: { id: eksisterende.id },
          data: {
            isActive: true,
            folderId: input.folderId ?? null,
            fileUrl: input.fileUrl,
            filetype: input.filetype ?? null,
            docType: input.docType,
            kontraktId: input.kontraktId ?? null,
            kontraktNavn: input.kontraktNavn ?? null,
            notaType: input.notaType ?? null,
            notaNr: input.notaNr ?? null,
            processingState: "pending",
            processingError: null,
          },
        });
        // Sletting av gamle data skjer i prosesserDokument (atomisk)
      } else {
        doc = await ctx.prisma.ftdDocument.create({
          data: {
            projectId: input.projectId,
            folderId: input.folderId ?? null,
            filename: input.filename,
            fileUrl: input.fileUrl,
            filetype: input.filetype ?? null,
            docType: input.docType,
            kontraktId: input.kontraktId ?? null,
            kontraktNavn: input.kontraktNavn ?? null,
            notaType: input.notaType ?? null,
            notaNr: input.notaNr ?? null,
          },
        });
      }

      // Trigger prosessering på API-serveren (ren Node-kontekst)
      triggerProsessering(doc.id);

      return doc;
    }),

  reprosesser: protectedProcedure
    .input(z.object({ documentId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const doc = await ctx.prisma.ftdDocument.findUniqueOrThrow({
        where: { id: input.documentId },
      });
      await verifiserProsjektmedlem(ctx.userId, doc.projectId);
      await krevProsjektModul(doc.projectId, "okonomi");

      // Nullstill status — sletting av poster skjer i prosesserDokument (atomisk)
      await ctx.prisma.ftdDocument.update({
        where: { id: input.documentId },
        data: { processingState: "pending", processingError: null },
      });

      triggerProsessering(input.documentId);

      return { ok: true };
    }),

  oppdaterDokument: protectedProcedure
    .input(
      z.object({
        documentId: z.string(),
        docType: z.enum(["anbudsgrunnlag", "a_nota", "t_nota", "mengdebeskrivelse", "varsel", "varsel_om_endring", "endringsmelding", "regningsarbeid", "annet"]).optional(),
        notaType: z.enum(["A-Nota", "T-Nota", "Sluttnota"]).nullable().optional(),
        notaNr: z.number().int().nullable().optional(),
        kontraktId: z.string().nullable().optional(),
        kontraktNavn: z.string().nullable().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { documentId, kontraktId, ...data } = input;
      const doc = await ctx.prisma.ftdDocument.findUniqueOrThrow({ where: { id: documentId } });
      await verifiserProsjektmedlem(ctx.userId, doc.projectId);
      await krevProsjektModul(doc.projectId, "okonomi");

      // Verifiser at kontrakten tilhører samme prosjekt
      if (kontraktId) {
        const kontrakt = await ctx.prisma.ftdKontrakt.findUniqueOrThrow({ where: { id: kontraktId } });
        if (kontrakt.projectId !== doc.projectId) {
          throw new TRPCError({ code: "FORBIDDEN", message: "Kontrakt tilhører annet prosjekt" });
        }
      }

      return ctx.prisma.ftdDocument.update({
        where: { id: documentId },
        data: { ...data, kontraktId },
      });
    }),

  fjernFraOkonomi: protectedProcedure
    .input(z.object({ documentId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      // Firmagrense: resolver projectId fra dokumentet og verifiser medlemskap
      // (tenant-lekkasje funnet 2026-09-06 — var kun innlogget-gatet).
      const doc = await ctx.prisma.ftdDocument.findUniqueOrThrow({
        where: { id: input.documentId },
        select: { projectId: true },
      });
      await verifiserProsjektmedlem(ctx.userId, doc.projectId);
      await krevProsjektModul(doc.projectId, "okonomi");
      // Fjern økonomi-kobling — dokumentet beholdes i mapper
      await ctx.prisma.ftdSpecPost.deleteMany({ where: { documentId: input.documentId } });
      return ctx.prisma.ftdDocument.update({
        where: { id: input.documentId },
        data: {
          docType: null,
          notaType: null,
          notaNr: null,
          kontraktNavn: null,
        },
      });
    }),

  hentNotaRapport: protectedProcedure
    .input(
      z.object({
        projectId: z.string().uuid(),
        kontraktId: z.string(),
      }),
    )
    .query(async ({ ctx, input }) => {
      await verifiserProsjektmedlem(ctx.userId, input.projectId);
      await krevProsjektModul(input.projectId, "okonomi");
      const alle = await ctx.prisma.ftdDocument.findMany({
        where: {
          projectId: input.projectId,
          kontraktId: input.kontraktId,
          isActive: true,
          docType: { in: ["a_nota", "t_nota"] },
          notaNr: { not: null },
        },
        select: {
          id: true,
          notaType: true,
          notaNr: true,
          filename: true,
          utfortPr: true,
          utfortTotalt: true,
          utfortForrige: true,
          utfortDenne: true,
          innestaaende: true,
          innestaaendeForrige: true,
          innestaaendeDenne: true,
          nettoDenne: true,
          mva: true,
          sumInkMva: true,
          uploadedAt: true,
        },
        orderBy: { notaNr: "asc" },
      });

      // Dedupliser per notaNr — prioriter den med mest header-data
      const perNr = new Map<number, (typeof alle)[0]>();
      for (const dok of alle) {
        const nr = dok.notaNr!;
        const eksisterende = perNr.get(nr);
        if (!eksisterende) {
          perNr.set(nr, dok);
        } else {
          // Tell antall header-felter med verdi
          const tell = (d: typeof dok) =>
            [d.utfortTotalt, d.utfortDenne, d.nettoDenne, d.mva, d.sumInkMva]
              .filter((v) => v !== null).length;
          if (tell(dok) > tell(eksisterende)) {
            perNr.set(nr, dok);
          }
        }
      }
      // Konverter Prisma Decimal til Number (utfortPr er DateTime, ikke Decimal)
      const resultat = Array.from(perNr.values()).map((d) => ({
        ...d,
        utfortTotalt: d.utfortTotalt !== null ? Number(d.utfortTotalt) : null,
        utfortForrige: d.utfortForrige !== null ? Number(d.utfortForrige) : null,
        utfortDenne: d.utfortDenne !== null ? Number(d.utfortDenne) : null,
        innestaaende: d.innestaaende !== null ? Number(d.innestaaende) : null,
        innestaaendeForrige: d.innestaaendeForrige !== null ? Number(d.innestaaendeForrige) : null,
        innestaaendeDenne: d.innestaaendeDenne !== null ? Number(d.innestaaendeDenne) : null,
        nettoDenne: d.nettoDenne !== null ? Number(d.nettoDenne) : null,
        mva: d.mva !== null ? Number(d.mva) : null,
        sumInkMva: d.sumInkMva !== null ? Number(d.sumInkMva) : null,
      }));
      return resultat;
    }),

  hentDokumentasjonForPost: protectedProcedure
    .input(
      z.object({
        projectId: z.string().uuid(),
        kontraktId: z.string().optional(),
        postnr: z.string(),
      }),
    )
    .query(async ({ ctx, input }) => {
      await verifiserProsjektmedlem(ctx.userId, input.projectId);
      await krevProsjektModul(input.projectId, "okonomi");

      // Finn alle sider som matcher postnr, scopet til kontraktens mapper
      const where: Record<string, unknown> = {
        postnr: input.postnr,
        document: {
          projectId: input.projectId,
          isActive: true,
        },
      };

      if (input.kontraktId) {
        (where.document as Record<string, unknown>).folder = {
          kontraktId: input.kontraktId,
        };
      }

      return ctx.prisma.ftdDocumentPage.findMany({
        where,
        select: {
          id: true,
          pageNumber: true,
          postnr: true,
          document: {
            select: {
              id: true,
              filename: true,
              fileUrl: true,
              notaType: true,
              notaNr: true,
              uploadedAt: true,
            },
          },
        },
        orderBy: [
          { document: { uploadedAt: "asc" } },
          { pageNumber: "asc" },
        ],
      });
    }),

  /** Hent split-dokumentasjon for en NS-kode (fra splittede målebrev) */
  hentSplitDokumentasjon: protectedProcedure
    .input(
      z.object({
        projectId: z.string().uuid(),
        kontraktId: z.string().optional(),
        nsKode: z.string(),
      }),
    )
    .query(async ({ ctx, input }) => {
      await verifiserProsjektmedlem(ctx.userId, input.projectId);
      await krevProsjektModul(input.projectId, "okonomi");

      const mappeNavn = `Post ${input.nsKode}`;

      // Finn undermappen for denne NS-koden
      const mappe = await ctx.prisma.folder.findFirst({
        where: {
          projectId: input.projectId,
          name: mappeNavn,
          parent: input.kontraktId ? { kontraktId: input.kontraktId } : undefined,
        },
      });

      if (!mappe) return null;

      // Finn split-dokumentet
      const dok = await ctx.prisma.ftdDocument.findFirst({
        where: { folderId: mappe.id, isActive: true },
        select: {
          id: true,
          filename: true,
          fileUrl: true,
          pageCount: true,
          splitSources: true,
        },
      });

      return dok;
    }),
});

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@sitedoc/db";
import { oppgaveRouter } from "./oppgave";
import { malRouter } from "./mal";

/**
 * Godkjenning leveranse 1 (ordre 2026-12-19, godkjenning-modul-utredning.md § 8 rad 1, § 3.3).
 * FASIT, Kenneth: «B — Egen dokumenttype «Godkjenning»»; lesing «flytmedlemmer pluss
 * prosjektadmin og firmaadmin»; firmaansvarlig «ja, som i dag»; admin ser alle bare når
 * firmaets innstilling `adminSerAlleGodkjenninger` er på (§ 2.5).
 *
 * Liste (`hentForProsjekt` → `byggTilgangsFilter`) og detalj (`hentMedId` →
 * `verifiserDokumentTilgang`) går gjennom prosedyren (createCaller), ikke rett mot DB.
 *
 *  - Godkjenningssak: flytmedlem ser; faggruppe-medlem og gruppe med domenet utenfor flyten ser
 *    ikke; prosjektadmin ser bare med innstillingen på; firmaansvarlig ser som i dag.
 *  - Regresjon: en vanlig oppgave med samme faggruppe/gruppe/admin ser alle som før.
 *  - Oppgaver-lista (uten domain) viser ikke godkjenningssaker.
 *  - Stille tomhet: `opprett` med en godkjenningsmal lager raden i `godkjenninger`, og ingen
 *    godkjenningssak i databasen står uten rad.
 *
 * Mål-DB: localhost/CI-sandkasse med migreringen `20261219120000_godkjenning_steg1`.
 */

const ids = {
  org: "",
  prosjekt: "",
  fgDok: "", // dokumentenes faggruppe (faggruppe-medlemmet sitter her)
  fgFlyt: "", // flytens faggruppe (ingen av lesertestenes brukere sitter her)
  flyt: "",
  malGodkjenning: "",
  malOppgave: "",
  malTeo: "", // godkjenningsmal med annet prefiks enn GM (TILLEGG 2026-12-19)
  sakGodkjenning: "",
  sakOppgave: "",
  flytmedlem: "",
  fagmedlem: "",
  gruppemedlem: "",
  prosjektadmin: "",
  firmaansvarlig: "",
};
const brukere: string[] = [];

function ctx(userId: string) {
  return {
    userId,
    tokenKilde: null,
    sessionToken: null,
    req: { log: { info: () => {}, warn: () => {} } },
    nyttSessionTokenForRespons: { value: null },
    prisma,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;
}

const kaller = (userId: string) => oppgaveRouter.createCaller(ctx(userId));

async function lagBruker(navn: string): Promise<string> {
  const u = await prisma.user.create({
    data: { email: `godkjenning-${navn}@sitedoc.test`, name: navn, role: "user" },
  });
  brukere.push(u.id);
  return u.id;
}

async function settInnstilling(adminSerAlle: boolean): Promise<void> {
  await prisma.organizationSetting.upsert({
    where: { organizationId: ids.org },
    create: { organizationId: ids.org, adminSerAlleGodkjenninger: adminSerAlle },
    update: { adminSerAlleGodkjenninger: adminSerAlle },
  });
}

async function listeIder(userId: string, domain?: "godkjenning"): Promise<string[]> {
  const rader = await kaller(userId).hentForProsjekt(
    domain ? { projectId: ids.prosjekt, domain } : { projectId: ids.prosjekt },
  );
  return (rader as Array<{ id: string }>).map((r) => r.id);
}

async function kanLese(userId: string, id: string): Promise<boolean> {
  try {
    await kaller(userId).hentMedId({ id });
    return true;
  } catch (e) {
    if ((e as { code?: string }).code === "FORBIDDEN") return false;
    throw e;
  }
}

beforeAll(async () => {
  const org = await prisma.organization.create({ data: { name: "Godkjenning-firma" } });
  ids.org = org.id;
  const p = await prisma.project.create({
    data: { projectNumber: "SD-GODKJENNING-1", name: "Godkjenning 1", primaryOrganizationId: org.id },
  });
  ids.prosjekt = p.id;
  ids.fgDok = (await prisma.faggruppe.create({ data: { projectId: p.id, name: "Tømrer", color: "#1e40af" } })).id;
  ids.fgFlyt = (await prisma.faggruppe.create({ data: { projectId: p.id, name: "Byggherre", color: "#b91c1c" } })).id;

  ids.malGodkjenning = (
    await prisma.reportTemplate.create({
      data: { projectId: p.id, name: "Godkjenning", prefix: "GM", category: "godkjenning", domain: "godkjenning" },
    })
  ).id;
  ids.malOppgave = (
    await prisma.reportTemplate.create({
      data: { projectId: p.id, name: "Avvik", prefix: "AV", category: "oppgave", domain: "bygg" },
    })
  ).id;

  ids.malTeo = (
    await prisma.reportTemplate.create({
      data: { projectId: p.id, name: "Tilleggsarbeid", prefix: "TEO", category: "godkjenning", domain: "godkjenning" },
    })
  ).id;

  ids.flyt = (
    await prisma.dokumentflyt.create({
      data: {
        projectId: p.id,
        faggruppeId: ids.fgFlyt,
        name: "Godkjenning",
        roller: [{ rolle: "registrator" }, { rolle: "godkjenner" }],
      },
    })
  ).id;
  await prisma.dokumentflytMal.createMany({
    data: [
      { dokumentflytId: ids.flyt, templateId: ids.malGodkjenning },
      { dokumentflytId: ids.flyt, templateId: ids.malOppgave },
      { dokumentflytId: ids.flyt, templateId: ids.malTeo },
    ],
  });

  ids.flytmedlem = await lagBruker("flytmedlem");
  ids.fagmedlem = await lagBruker("fagmedlem");
  ids.gruppemedlem = await lagBruker("gruppemedlem");
  ids.prosjektadmin = await lagBruker("prosjektadmin");
  ids.firmaansvarlig = await lagBruker("firmaansvarlig");

  const flytPm = await prisma.projectMember.create({ data: { userId: ids.flytmedlem, projectId: p.id, role: "member" } });
  await prisma.dokumentflytMedlem.create({
    data: { dokumentflytId: ids.flyt, projectMemberId: flytPm.id, rolle: "registrator", steg: 1 },
  });
  const gruppe = await prisma.projectGroup.create({
    data: {
      projectId: p.id,
      name: "Registratorer godkjenning",
      slug: "registratorer-godkjenning-test",
      permissions: ["create_tasks", "task_view"],
      domains: ["bygg", "godkjenning"],
    },
  });
  await prisma.projectGroupMember.create({ data: { groupId: gruppe.id, projectMemberId: flytPm.id } });

  const fagPm = await prisma.projectMember.create({ data: { userId: ids.fagmedlem, projectId: p.id, role: "member" } });
  await prisma.faggruppeKobling.create({ data: { projectMemberId: fagPm.id, faggruppeId: ids.fgDok } });

  // Tverrgående gruppe (uten faggrupper) med begge domenene — utenfor flyten.
  const gruppePm = await prisma.projectMember.create({ data: { userId: ids.gruppemedlem, projectId: p.id, role: "member" } });
  const lesegruppe = await prisma.projectGroup.create({
    data: {
      projectId: p.id,
      name: "Lesere",
      slug: "lesere-godkjenning-test",
      permissions: ["task_view"],
      domains: ["bygg", "godkjenning"],
    },
  });
  await prisma.projectGroupMember.create({ data: { groupId: lesegruppe.id, projectMemberId: gruppePm.id } });

  await prisma.projectMember.create({ data: { userId: ids.prosjektadmin, projectId: p.id, role: "admin" } });
  await prisma.projectMember.create({
    data: { userId: ids.firmaansvarlig, projectId: p.id, role: "member", erFirmaansvarlig: true },
  });
  // Firmaansvarlig og bestilleren er ansatt i samme firma (grenen «firmaansvarlig-part»).
  await prisma.organizationMember.createMany({
    data: [
      { userId: ids.firmaansvarlig, organizationId: org.id, status: "aktiv" },
      { userId: ids.flytmedlem, organizationId: org.id, status: "aktiv" },
    ],
  });

  const felles = {
    bestillerUserId: ids.flytmedlem,
    bestillerFaggruppeId: ids.fgDok,
    utforerFaggruppeId: ids.fgDok,
    status: "sent" as const,
    dokumentflytId: ids.flyt,
    aktivPosisjon: 1,
  };
  const sakG = await prisma.task.create({
    data: { ...felles, templateId: ids.malGodkjenning, title: "Tillegg grunnarbeid" },
  });
  await prisma.godkjenning.create({
    data: { taskId: sakG.id, projectId: p.id, templateId: ids.malGodkjenning },
  });
  ids.sakGodkjenning = sakG.id;
  ids.sakOppgave = (
    await prisma.task.create({ data: { ...felles, templateId: ids.malOppgave, title: "Skjev vegg" } })
  ).id;

  await settInnstilling(false);
});

afterAll(async () => {
  const i = { template: { projectId: ids.prosjekt } };
  if (ids.prosjekt) {
    await prisma.godkjenning.deleteMany({ where: { projectId: ids.prosjekt } });
    await prisma.documentTransfer.deleteMany({ where: { task: i } });
    await prisma.task.deleteMany({ where: i });
    await prisma.dokumentflyt.deleteMany({ where: { projectId: ids.prosjekt } });
    await prisma.reportTemplate.deleteMany({ where: { projectId: ids.prosjekt } });
    await prisma.projectGroup.deleteMany({ where: { projectId: ids.prosjekt } });
    await prisma.projectMember.deleteMany({ where: { projectId: ids.prosjekt } });
    await prisma.faggruppe.deleteMany({ where: { projectId: ids.prosjekt } });
    await prisma.project.deleteMany({ where: { id: ids.prosjekt } });
  }
  if (ids.org) {
    await prisma.organizationMember.deleteMany({ where: { organizationId: ids.org } });
    await prisma.organizationSetting.deleteMany({ where: { organizationId: ids.org } });
    await prisma.organization.deleteMany({ where: { id: ids.org } });
  }
  if (brukere.length) await prisma.user.deleteMany({ where: { id: { in: brukere } } });
});

describe("godkjenning — lesing (liste + detalj)", () => {
  it("flytmedlem ser godkjenningssaken på Godkjenning og i detalj", async () => {
    expect(await listeIder(ids.flytmedlem, "godkjenning")).toContain(ids.sakGodkjenning);
    expect(await kanLese(ids.flytmedlem, ids.sakGodkjenning)).toBe(true);
  });

  it("Oppgaver-lista (uten domain) viser ikke godkjenningssaken", async () => {
    const ider = await listeIder(ids.flytmedlem);
    expect(ider).toContain(ids.sakOppgave);
    expect(ider).not.toContain(ids.sakGodkjenning);
  });

  it("Godkjenning-lista viser ikke vanlige oppgaver", async () => {
    expect(await listeIder(ids.flytmedlem, "godkjenning")).not.toContain(ids.sakOppgave);
  });

  it("faggruppe-medlem utenfor flyten ser ikke saken — men vanlig oppgave som før", async () => {
    expect(await listeIder(ids.fagmedlem, "godkjenning")).not.toContain(ids.sakGodkjenning);
    expect(await kanLese(ids.fagmedlem, ids.sakGodkjenning)).toBe(false);
    expect(await listeIder(ids.fagmedlem)).toContain(ids.sakOppgave);
    expect(await kanLese(ids.fagmedlem, ids.sakOppgave)).toBe(true);
  });

  it("gruppe med domenet utenfor flyten ser ikke saken — men vanlig oppgave som før", async () => {
    expect(await listeIder(ids.gruppemedlem, "godkjenning")).not.toContain(ids.sakGodkjenning);
    expect(await kanLese(ids.gruppemedlem, ids.sakGodkjenning)).toBe(false);
    expect(await listeIder(ids.gruppemedlem)).toContain(ids.sakOppgave);
    expect(await kanLese(ids.gruppemedlem, ids.sakOppgave)).toBe(true);
  });

  it("firmaansvarlig ser saken som i dag (bestiller er ansatt i firmaet)", async () => {
    expect(await listeIder(ids.firmaansvarlig, "godkjenning")).toContain(ids.sakGodkjenning);
    expect(await kanLese(ids.firmaansvarlig, ids.sakGodkjenning)).toBe(true);
  });

  it("prosjektadmin: innstillingen av → ser ikke saken; vanlig oppgave som før", async () => {
    await settInnstilling(false);
    expect(await listeIder(ids.prosjektadmin, "godkjenning")).not.toContain(ids.sakGodkjenning);
    expect(await kanLese(ids.prosjektadmin, ids.sakGodkjenning)).toBe(false);
    expect(await listeIder(ids.prosjektadmin)).toContain(ids.sakOppgave);
    expect(await kanLese(ids.prosjektadmin, ids.sakOppgave)).toBe(true);
  });

  it("prosjektadmin: innstillingen på → ser saken", async () => {
    await settInnstilling(true);
    try {
      expect(await listeIder(ids.prosjektadmin, "godkjenning")).toContain(ids.sakGodkjenning);
      expect(await kanLese(ids.prosjektadmin, ids.sakGodkjenning)).toBe(true);
    } finally {
      await settInnstilling(false);
    }
  });
});

describe("godkjenning — malen arves i faggruppens flyt (SVAR 2026-12-19, ingen egen flyt)", () => {
  // Kenneth: «det skal kunne lages en dokumentflyt med godkjenningsforløp i alle registrerte
  // fagrupper». Flyten i testen eies av en vanlig faggruppe, og godkjenningsmalen er koblet som
  // andre maler — da er den opprettbar for registratoren i den flyten.
  it("godkjenningsmal koblet til en faggruppe-flyt er opprettbar for flytens registrator", async () => {
    const maler = (await malRouter.createCaller(ctx(ids.flytmedlem)).hentForProsjekt({
      projectId: ids.prosjekt,
    })) as Array<{ id: string; opprettbareFlytIder?: string[] }>;
    const gm = maler.find((m) => m.id === ids.malGodkjenning);
    expect(gm?.opprettbareFlytIder).toContain(ids.flyt);
  });

  it("koblingen mal ↔ flyt står (dokumentflyt_maler)", async () => {
    const kobling = await prisma.dokumentflytMal.findFirst({
      where: { dokumentflytId: ids.flyt, templateId: ids.malGodkjenning },
    });
    expect(kobling).not.toBeNull();
  });
});

describe("godkjenning — stille tomhet", () => {
  it("opprett med godkjenningsmal lager raden i godkjenninger", async () => {
    const ny = await kaller(ids.flytmedlem).opprett({
      templateId: ids.malGodkjenning,
      title: "Endring fundament",
      priority: "medium",
      dokumentflytId: ids.flyt,
    });
    const rad = await prisma.godkjenning.findUnique({ where: { taskId: (ny as { id: string }).id } });
    expect(rad).not.toBeNull();
    expect(rad?.projectId).toBe(ids.prosjekt);
    expect(rad?.templateId).toBe(ids.malGodkjenning);
  });

  // TILLEGG 2026-12-19 (Kenneth: «ikke låser prefiks til kun GM»): kategorien avgjør, ikke prefikset.
  it("godkjenningsmal med prefiks TEO opprettes som godkjenningssak og står på Godkjenning", async () => {
    const ny = await kaller(ids.flytmedlem).opprett({
      templateId: ids.malTeo,
      title: "Tillegg drenering",
      priority: "medium",
      dokumentflytId: ids.flyt,
    });
    const id = (ny as { id: string }).id;
    expect(await prisma.godkjenning.findUnique({ where: { taskId: id } })).not.toBeNull();
    expect(await listeIder(ids.flytmedlem, "godkjenning")).toContain(id);
    expect(await listeIder(ids.flytmedlem)).not.toContain(id);
  });

  it("opprett med vanlig oppgavemal lager ingen godkjenningsrad", async () => {
    const ny = await kaller(ids.flytmedlem).opprett({
      templateId: ids.malOppgave,
      title: "Hull i membran",
      priority: "medium",
      dokumentflytId: ids.flyt,
    });
    expect(await prisma.godkjenning.findUnique({ where: { taskId: (ny as { id: string }).id } })).toBeNull();
  });

  it("ingen godkjenningssak i databasen står uten rad i godkjenninger", async () => {
    const saker = await prisma.task.count({ where: { template: { domain: "godkjenning" } } });
    expect(saker).toBeGreaterThan(0); // testens egne saker — tom tabell er ikke et bevis
    const utenRad = await prisma.task.count({
      where: { template: { domain: "godkjenning" }, godkjenning: { is: null } },
    });
    expect(utenRad).toBe(0);
  });

  // § 6.1 «Hvert underprosjekt har kode». Ingen produksjonskode oppretter kostobjekter i dag
  // (målt 2026-12-19: bare integrasjonstester, som rydder etter seg). Backfillen i migreringen
  // gir eksisterende rader kode. På en fersk CI-database er tabellen tom og testen passerer
  // trivielt; den biter på en database med data (gate-/testkopi) og på en ny skriver som
  // glemmer kode. Leveranse 2 bygger skriveren og en test som feiler når kode mangler.
  it("ingen kostobjekt med ProAdm-id står uten kode", async () => {
    const utenKode = await prisma.externalCostObject.count({
      where: { proAdmId: { not: null }, kode: null },
    });
    expect(utenKode).toBe(0);
  });
});

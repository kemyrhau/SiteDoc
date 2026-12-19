import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@sitedoc/db";
import { oppgaveRouter } from "./oppgave";
import { sjekklisteRouter } from "./sjekkliste";

/**
 * Ordre 2026-12-19 «flytbytte: avvis mål-flyt fra annet prosjekt» (sikkerhetsretting).
 * FASIT, Kenneth: «Skal serveren nå avvise at et dokument flyttes til en flyt i et annet
 * prosjekt?» → «ja».
 *
 * Før rettingen hentet `endreStatus` mål-flyten på id alene, og `kanByttFlyt` slapp
 * prosjektadmin/registrator gjennom før mål-flytens tilhørighet ble sjekket: et dokument i
 * prosjekt A kunne peke på flyt + faggruppe i prosjekt B. Nå må mål-flyten ha dokumentets
 * `projectId` (utledet på server fra dokumentet), ellers FORBIDDEN med
 * `dokumentflyt.feil.annetProsjekt`, og ingenting skrives.
 *
 * To roller (ikke sitedoc_admin): prosjektadmin (ProjectMember.role=admin) og registrator
 * (medlem med gruppe som har create_tasks/create_checklists). Begge × oppgave/sjekkliste ×
 * mål i prosjekt B (avvist) / mål i prosjekt A (regresjon, går gjennom).
 * Mål-DB: localhost-sandkasse (ikke test/prod). Seed → teardown i afterAll.
 */

const ids = {
  orgA: "",
  orgB: "",
  prosjektA: "",
  prosjektB: "",
  fgA: "",
  fgB: "",
  malA: "",
  flytA1: "", // dokumentenes nåværende flyt
  flytA2: "", // mål i eget prosjekt
  flytB: "", // mål i annet prosjekt
  admin: "",
  registrator: "",
};
const brukere: string[] = [];

type Rolle = "admin" | "registrator";
type Dok = "oppgave" | "sjekkliste";

async function lagFlyt(projectId: string, faggruppeId: string, navn: string): Promise<string> {
  const flyt = await prisma.dokumentflyt.create({
    data: { projectId, faggruppeId, name: navn, roller: [{ rolle: "registrator" }] },
  });
  return flyt.id;
}

async function lagDok(dok: Dok, eier: string, navn: string): Promise<string> {
  const data = {
    templateId: ids.malA,
    bestillerUserId: eier,
    bestillerFaggruppeId: ids.fgA,
    utforerFaggruppeId: ids.fgA,
    title: navn,
    status: "sent" as const,
    dokumentflytId: ids.flytA1,
    aktivPosisjon: 1,
  };
  if (dok === "oppgave") return (await prisma.task.create({ data })).id;
  return (await prisma.checklist.create({ data })).id;
}

beforeAll(async () => {
  const orgA = await prisma.organization.create({ data: { name: "Flytbytte-firma A" } });
  const orgB = await prisma.organization.create({ data: { name: "Flytbytte-firma B" } });
  ids.orgA = orgA.id;
  ids.orgB = orgB.id;
  const pA = await prisma.project.create({
    data: { projectNumber: "SD-FLYTBYTTE-A", name: "Flytbytte A", primaryOrganizationId: orgA.id },
  });
  const pB = await prisma.project.create({
    data: { projectNumber: "SD-FLYTBYTTE-B", name: "Flytbytte B", primaryOrganizationId: orgB.id },
  });
  ids.prosjektA = pA.id;
  ids.prosjektB = pB.id;

  ids.fgA = (await prisma.faggruppe.create({ data: { projectId: pA.id, name: "Tømrer A", color: "#1e40af" } })).id;
  ids.fgB = (await prisma.faggruppe.create({ data: { projectId: pB.id, name: "Elektro B", color: "#b91c1c" } })).id;
  ids.malA = (
    await prisma.reportTemplate.create({
      data: { projectId: pA.id, name: "Avvik", category: "sjekkliste", domain: "bygg" },
    })
  ).id;

  ids.flytA1 = await lagFlyt(pA.id, ids.fgA, "Tømrer — montasje");
  ids.flytA2 = await lagFlyt(pA.id, ids.fgA, "Tømrer — avvik");
  ids.flytB = await lagFlyt(pB.id, ids.fgB, "Elektro — prosjekt B");

  const admin = await prisma.user.create({
    data: { email: "flytbytte-admin@sitedoc.test", name: "Prosjektadmin A", role: "user" },
  });
  const reg = await prisma.user.create({
    data: { email: "flytbytte-registrator@sitedoc.test", name: "Registrator A", role: "user" },
  });
  ids.admin = admin.id;
  ids.registrator = reg.id;
  brukere.push(admin.id, reg.id);

  await prisma.projectMember.create({ data: { userId: admin.id, projectId: pA.id, role: "admin" } });
  const regMedlem = await prisma.projectMember.create({
    data: { userId: reg.id, projectId: pA.id, role: "member" },
  });
  await prisma.faggruppeKobling.create({ data: { projectMemberId: regMedlem.id, faggruppeId: ids.fgA } });
  const gruppe = await prisma.projectGroup.create({
    data: {
      projectId: pA.id,
      name: "Registratorer",
      slug: "registratorer-flytbytte",
      permissions: ["create_tasks", "create_checklists", "task_view", "checklist_view"],
      domains: ["bygg"],
    },
  });
  await prisma.projectGroupMember.create({ data: { groupId: gruppe.id, projectMemberId: regMedlem.id } });
  await prisma.groupFaggruppe.create({ data: { groupId: gruppe.id, faggruppeId: ids.fgA } });
});

afterAll(async () => {
  const iA = { template: { projectId: ids.prosjektA } };
  await prisma.documentTransfer.deleteMany({ where: { OR: [{ task: iA }, { checklist: iA }] } });
  await prisma.task.deleteMany({ where: iA });
  await prisma.checklist.deleteMany({ where: iA });
  for (const p of [ids.prosjektA, ids.prosjektB].filter(Boolean)) {
    await prisma.dokumentflyt.deleteMany({ where: { projectId: p } });
    await prisma.reportTemplate.deleteMany({ where: { projectId: p } });
    await prisma.projectGroup.deleteMany({ where: { projectId: p } });
    await prisma.projectMember.deleteMany({ where: { projectId: p } });
    await prisma.faggruppe.deleteMany({ where: { projectId: p } });
    await prisma.project.deleteMany({ where: { id: p } });
  }
  await prisma.organization.deleteMany({ where: { id: { in: [ids.orgA, ids.orgB].filter(Boolean) } } });
  if (brukere.length) await prisma.user.deleteMany({ where: { id: { in: brukere } } });
});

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

function bruker(rolle: Rolle): string {
  return rolle === "admin" ? ids.admin : ids.registrator;
}

async function flytt(dok: Dok, rolle: Rolle, id: string, dokumentflytId: string) {
  const input = { id, nyStatus: "forwarded" as const, dokumentflytId, recipientUserId: bruker(rolle) };
  return dok === "oppgave"
    ? oppgaveRouter.createCaller(ctx(bruker(rolle))).endreStatus(input)
    : sjekklisteRouter.createCaller(ctx(bruker(rolle))).endreStatus(input);
}

async function hent(dok: Dok, id: string) {
  const sel = { dokumentflytId: true, utforerFaggruppeId: true, status: true, recipientUserId: true } as const;
  return dok === "oppgave"
    ? prisma.task.findUniqueOrThrow({ where: { id }, select: sel })
    : prisma.checklist.findUniqueOrThrow({ where: { id }, select: sel });
}

async function antallOverforinger(dok: Dok, id: string): Promise<number> {
  return prisma.documentTransfer.count({ where: dok === "oppgave" ? { taskId: id } : { checklistId: id } });
}

const tilfeller: [Rolle, Dok][] = [
  ["admin", "oppgave"],
  ["registrator", "oppgave"],
  ["admin", "sjekkliste"],
  ["registrator", "sjekkliste"],
];

describe("flytbytte — mål-flyt må høre til dokumentets prosjekt (Kenneth 2026-12-19)", () => {
  it.each(tilfeller)("%s i A: %s til flyt i prosjekt B AVVISES, dokumentet uendret", async (rolle, dok) => {
    const id = await lagDok(dok, bruker(rolle), `${dok} ${rolle} → B`);
    const foer = await hent(dok, id);

    let feilkode: string | null = null;
    let melding = "";
    let nokkel: unknown = null;
    try {
      await flytt(dok, rolle, id, ids.flytB);
    } catch (e) {
      const err = e as { code?: string; message?: string; cause?: { feilNokkel?: string } };
      feilkode = err.code ?? "UKJENT";
      melding = err.message ?? "";
      nokkel = err.cause?.feilNokkel ?? null;
    }
    expect(feilkode).toBe("FORBIDDEN");
    expect(melding).toContain("annet prosjekt");
    expect(nokkel).toBe("dokumentflyt.feil.annetProsjekt");

    // Ingenting skrevet: samme flyt, faggruppe, status, mottaker — og ingen overføring.
    expect(await hent(dok, id)).toEqual(foer);
    expect((await hent(dok, id)).dokumentflytId).toBe(ids.flytA1);
    expect(await antallOverforinger(dok, id)).toBe(0);
  });

  it.each(tilfeller)("%s i A: %s til annen flyt i prosjekt A virker som før (regresjon)", async (rolle, dok) => {
    const id = await lagDok(dok, bruker(rolle), `${dok} ${rolle} → A2`);
    const res = await flytt(dok, rolle, id, ids.flytA2);
    expect(res.dokumentflytId).toBe(ids.flytA2);
    expect((await hent(dok, id)).dokumentflytId).toBe(ids.flytA2);
    expect(await antallOverforinger(dok, id)).toBe(1);
  });
});

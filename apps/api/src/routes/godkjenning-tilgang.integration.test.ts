import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@sitedoc/db";
import { oppgaveRouter } from "./oppgave";
import { malRouter } from "./mal";
import { dokumentflytRouter } from "./dokumentflyt";
import { papirkurvRouter } from "./papirkurv";
import { godkjenningsSperre } from "../trpc/tilgangskontroll";
import { samleProsjektDokumenter } from "../services/eksport/dokumenter";
import { samleProsjektFiler } from "../services/eksport/filer";
import { readFileSync } from "node:fs";
import { join } from "node:path";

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
  flyt: "", // ren godkjenningsflyt: bare malGodkjenning (TILLEGG 2: malen står alene)
  flytTeo: "", // ren godkjenningsflyt: bare malTeo
  flytOppgave: "", // vanlig flyt: bare malOppgave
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

  // TILLEGG 2 (Kenneth 2026-12-19): en godkjenningsmal står alene i sin flyt — én flyt pr.
  // godkjenningsmal, og oppgavemalen i en egen flyt. Alle eies av en vanlig faggruppe (svar C).
  const lagFlyt = async (navn: string, templateId: string): Promise<string> => {
    const f = await prisma.dokumentflyt.create({
      data: {
        projectId: p.id,
        faggruppeId: ids.fgFlyt,
        name: navn,
        roller: [{ rolle: "registrator" }, { rolle: "godkjenner" }],
      },
    });
    await prisma.dokumentflytMal.create({ data: { dokumentflytId: f.id, templateId } });
    return f.id;
  };
  ids.flyt = await lagFlyt("Godkjenning GM", ids.malGodkjenning);
  ids.flytTeo = await lagFlyt("Godkjenning TEO", ids.malTeo);
  ids.flytOppgave = await lagFlyt("Avvik", ids.malOppgave);

  ids.flytmedlem = await lagBruker("flytmedlem");
  ids.fagmedlem = await lagBruker("fagmedlem");
  ids.gruppemedlem = await lagBruker("gruppemedlem");
  ids.prosjektadmin = await lagBruker("prosjektadmin");
  ids.firmaansvarlig = await lagBruker("firmaansvarlig");

  const flytPm = await prisma.projectMember.create({ data: { userId: ids.flytmedlem, projectId: p.id, role: "member" } });
  await prisma.dokumentflytMedlem.createMany({
    data: [ids.flyt, ids.flytTeo, ids.flytOppgave].map((dokumentflytId) => ({
      dokumentflytId,
      projectMemberId: flytPm.id,
      rolle: "registrator",
      steg: 1,
    })),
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
    await prisma.task.create({
      data: { ...felles, dokumentflytId: ids.flytOppgave, templateId: ids.malOppgave, title: "Skjev vegg" },
    })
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
      dokumentflytId: ids.flytTeo,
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
      dokumentflytId: ids.flytOppgave,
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

describe("godkjenning — én godkjenningsmal alene i flyten (TILLEGG 2/3, Kenneth 2026-12-19)", () => {
  // TILLEGG 3: «si fra … hvorfor noe avvises» — hver avvisning bærer sin egen nøkkel, samme som web viser.
  // «det kan kun opprettes en godkjenningsmal pr dokumentflyt. ingen oppgaver eller sjekklister
  // kan kobles inn i denne flyten». Gjennom prosedyrene, som prosjektadmin.
  const flytKaller = () => dokumentflytRouter.createCaller(ctx(ids.prosjektadmin));
  const malKaller = () => malRouter.createCaller(ctx(ids.prosjektadmin));
  const feilNokkel = async (p: Promise<unknown>): Promise<string | undefined> => {
    try {
      await p;
      return undefined;
    } catch (e) {
      return ((e as { cause?: { feilNokkel?: string } }).cause?.feilNokkel) ?? "ukjent";
    }
  };
  const malerIFlyt = async (flytId: string) =>
    (await prisma.dokumentflytMal.findMany({ where: { dokumentflytId: flytId }, select: { templateId: true } }))
      .map((k) => k.templateId)
      .sort();

  it("(a) godkjenningsmal til flyt som har andre maler → avvist, koblingene urørt", async () => {
    expect(
      await feilNokkel(
        flytKaller().oppdater({
          id: ids.flytOppgave,
          projectId: ids.prosjekt,
          templateIds: [ids.malOppgave, ids.malGodkjenning],
        }),
      ),
    ).toBe("dokumentflyt.feil.flytHarAndreMaler");
    expect(await malerIFlyt(ids.flytOppgave)).toEqual([ids.malOppgave]);
  });

  it("(b) en andre godkjenningsmal → avvist", async () => {
    expect(
      await feilNokkel(
        flytKaller().oppdater({ id: ids.flyt, projectId: ids.prosjekt, templateIds: [ids.malGodkjenning, ids.malTeo] }),
      ),
    ).toBe("dokumentflyt.feil.harGodkjenningsmal");
    expect(await malerIFlyt(ids.flyt)).toEqual([ids.malGodkjenning]);
  });

  it("(c) oppgavemal til flyt som har godkjenningsmal → avvist, også via malen (workflowIds)", async () => {
    expect(
      await feilNokkel(
        flytKaller().oppdater({ id: ids.flyt, projectId: ids.prosjekt, templateIds: [ids.malGodkjenning, ids.malOppgave] }),
      ),
    ).toBe("dokumentflyt.feil.godkjenningsflyt");
    expect(
      await feilNokkel(malKaller().oppdaterMal({ id: ids.malOppgave, workflowIds: [ids.flytOppgave, ids.flyt] })),
    ).toBe("dokumentflyt.feil.godkjenningsflyt");
    expect(
      await feilNokkel(
        malKaller().opprett({
          projectId: ids.prosjekt,
          name: "Sjekk tillegg",
          prefix: "SJT",
          category: "sjekkliste",
          workflowIds: [ids.flyt],
        }),
      ),
    ).toBe("dokumentflyt.feil.godkjenningsflyt");
    expect(await prisma.reportTemplate.count({ where: { projectId: ids.prosjekt, prefix: "SJT" } })).toBe(0);
    expect(await malerIFlyt(ids.flyt)).toEqual([ids.malGodkjenning]);
  });

  it("ren godkjenningsflyt kan opprettes og kobles", async () => {
    const ny = (await flytKaller().opprett({
      projectId: ids.prosjekt,
      faggruppeId: ids.fgFlyt,
      name: "Godkjenning ren",
      templateIds: [ids.malTeo],
    })) as { id: string };
    expect(await malerIFlyt(ny.id)).toEqual([ids.malTeo]);
    await prisma.dokumentflyt.delete({ where: { id: ny.id } });
  });

  it("kopi av en godkjenningsmal kobles ikke til originalens flyt", async () => {
    const kopi = (await malKaller().kopier({ id: ids.malGodkjenning })) as { id: string };
    expect(await prisma.dokumentflytMal.count({ where: { templateId: kopi.id } })).toBe(0);
    expect(await malerIFlyt(ids.flyt)).toEqual([ids.malGodkjenning]);
  });

  it("backfillen: blandet flyt mister bare godkjenningsmalens kobling; dokumenter står", async () => {
    // Blandet flyt slik den kan ligge fra før regelen (skrevet rett i DB, utenom vakten).
    const blandet = await prisma.dokumentflyt.create({
      data: { projectId: ids.prosjekt, faggruppeId: ids.fgFlyt, name: "Blandet", roller: [{ rolle: "registrator" }] },
    });
    await prisma.dokumentflytMal.createMany({
      data: [
        { dokumentflytId: blandet.id, templateId: ids.malGodkjenning },
        { dokumentflytId: blandet.id, templateId: ids.malOppgave },
      ],
    });
    const sak = await prisma.task.create({
      data: {
        bestillerUserId: ids.flytmedlem,
        bestillerFaggruppeId: ids.fgDok,
        utforerFaggruppeId: ids.fgDok,
        status: "sent",
        dokumentflytId: blandet.id,
        templateId: ids.malGodkjenning,
        title: "Gammel godkjenningssak i blandet flyt",
      },
    });
    await prisma.godkjenning.create({ data: { taskId: sak.id, projectId: ids.prosjekt, templateId: ids.malGodkjenning } });

    // Kjør migreringens DELETE (samme tekst som i migration.sql).
    const sql = readFileSync(
      join(__dirname, "../../../../packages/db/prisma/migrations/20261219120000_godkjenning_steg1/migration.sql"),
      "utf8",
    );
    const del = sql.slice(sql.indexOf('DELETE FROM "dokumentflyt_maler"'));
    await prisma.$executeRawUnsafe(del.slice(0, del.indexOf(";") + 1));

    expect(await malerIFlyt(blandet.id)).toEqual([ids.malOppgave]); // bare GM-koblingen borte
    expect(await malerIFlyt(ids.flyt)).toEqual([ids.malGodkjenning]); // ren flyt urørt
    const etter = await prisma.task.findUnique({ where: { id: sak.id } });
    expect(etter?.dokumentflytId).toBe(blandet.id); // saken ligger i flyten uten malkobling
    expect(await prisma.godkjenning.findUnique({ where: { taskId: sak.id } })).not.toBeNull();
  });
});

describe("godkjenning — sperren i tegning, papirkurv og eksport (gate 24, M12–M14)", () => {
  // Ordren: godkjenningssaker leses bare gjennom tilgangsfilteret, «alle veier». Faggruppe-medlemmet
  // står utenfor flyten; prosjektadmin har innstillingen av (standard). Vanlige oppgaver er
  // negativkontrollen: de kommer med som før.
  const t = { tegning: "", gPaaTegning: "", oPaaTegning: "", gSlettet: "", oSlettet: "" };
  const bildeUrl = { g: "/uploads/godkjenning-g24-g.jpg", o: "/uploads/godkjenning-g24-o.jpg" };

  beforeAll(async () => {
    t.tegning = (
      await prisma.drawing.create({
        data: { projectId: ids.prosjekt, name: "Plan G24", fileUrl: "/uploads/g24.pdf", fileType: "PDF" },
      })
    ).id;
    const lag = async (
      templateId: string,
      dokumentflytId: string,
      title: string,
      ekstra: Record<string, unknown>,
    ): Promise<string> => {
      const sak = await prisma.task.create({
        data: {
          bestillerUserId: ids.flytmedlem,
          bestillerFaggruppeId: ids.fgDok,
          utforerFaggruppeId: ids.fgDok,
          status: "sent",
          aktivPosisjon: 1,
          templateId,
          dokumentflytId,
          title,
          ...ekstra,
        },
      });
      if (templateId === ids.malGodkjenning) {
        await prisma.godkjenning.create({ data: { taskId: sak.id, projectId: ids.prosjekt, templateId } });
      }
      return sak.id;
    };
    const paaTegning = { drawingId: t.tegning, positionX: 10, positionY: 20 };
    const slettet = { deletedAt: new Date(), deletedById: ids.prosjektadmin };
    t.gPaaTegning = await lag(ids.malGodkjenning, ids.flyt, "G på tegning", paaTegning);
    t.oPaaTegning = await lag(ids.malOppgave, ids.flytOppgave, "O på tegning", paaTegning);
    t.gSlettet = await lag(ids.malGodkjenning, ids.flyt, "G slettet", slettet);
    t.oSlettet = await lag(ids.malOppgave, ids.flytOppgave, "O slettet", slettet);
    await prisma.image.createMany({
      data: [
        { taskId: ids.sakGodkjenning, fileUrl: bildeUrl.g, fileName: "g.jpg", fileSize: 10 },
        { taskId: ids.sakOppgave, fileUrl: bildeUrl.o, fileName: "o.jpg", fileSize: 10 },
      ],
    });
  });

  afterAll(async () => {
    await prisma.image.deleteMany({ where: { fileUrl: { in: [bildeUrl.g, bildeUrl.o] } } });
    const mine = [t.gPaaTegning, t.oPaaTegning, t.gSlettet, t.oSlettet].filter(Boolean);
    await prisma.godkjenning.deleteMany({ where: { taskId: { in: mine } } });
    await prisma.task.deleteMany({ where: { id: { in: mine } } });
    if (t.tegning) await prisma.drawing.deleteMany({ where: { id: t.tegning } });
  });

  it("M12 hentForTegning: utenfor flyten ser ikke godkjenningssaken, vanlig oppgave står", async () => {
    const ider = ((await kaller(ids.fagmedlem).hentForTegning({ drawingId: t.tegning })) as Array<{ id: string }>).map(
      (r) => r.id,
    );
    expect(ider).toContain(t.oPaaTegning);
    expect(ider).not.toContain(t.gPaaTegning);
  });

  it("M12 negativkontroll: flytmedlemmet ser godkjenningssaken på tegningen", async () => {
    const ider = ((await kaller(ids.flytmedlem).hentForTegning({ drawingId: t.tegning })) as Array<{ id: string }>).map(
      (r) => r.id,
    );
    expect(ider).toContain(t.gPaaTegning);
  });

  it("M13 papirkurv: prosjektadmin (innstillingen av) ser ikke slettet godkjenningssak, slettet oppgave står", async () => {
    const res = await papirkurvRouter.createCaller(ctx(ids.prosjektadmin)).hentForProsjekt({ projectId: ids.prosjekt });
    expect(res.erProsjektadmin).toBe(true); // prosjektadmin ser alle slettede — sperren alene holder saken ute
    const ider = res.dokumenter.filter((d) => d.type === "task").map((d) => d.id);
    expect(ider).toContain(t.oSlettet);
    expect(ider).not.toContain(t.gSlettet);
  });

  it("M14 eksport, dokumenter: godkjenningssaken utelates for bestiller utenfor flyten", async () => {
    const sperre = await godkjenningsSperre(ids.fagmedlem, ids.prosjekt);
    const ider = (await samleProsjektDokumenter(prisma, ids.prosjekt, sperre)).map((d) => d.id);
    expect(ider).toContain(ids.sakOppgave);
    expect(ider).not.toContain(ids.sakGodkjenning);
  });

  it("M14 eksport, filer: bildet på godkjenningssaken utelates, bildet på oppgaven står", async () => {
    const sperre = await godkjenningsSperre(ids.fagmedlem, ids.prosjekt);
    const tomTimer = new Proxy({}, { get: () => ({ findMany: () => Promise.resolve([]) }) });
    const urler = (
      await samleProsjektFiler(prisma, tomTimer as Parameters<typeof samleProsjektFiler>[1], ids.prosjekt, sperre)
    ).map((f) => f.fileUrl);
    expect(urler).toContain(bildeUrl.o);
    expect(urler).not.toContain(bildeUrl.g);
  });

  it("M14 negativkontroll: flytmedlemmets eksport tar med godkjenningssaken", async () => {
    const sperre = await godkjenningsSperre(ids.flytmedlem, ids.prosjekt);
    const ider = (await samleProsjektDokumenter(prisma, ids.prosjekt, sperre)).map((d) => d.id);
    expect(ider).toContain(ids.sakGodkjenning);
  });
});

describe("godkjenning — opprett av flyt med maler (gate 24, M21; TILLEGG 3)", () => {
  // «Gjelder også opprett av ny flyt med maler valgt»: blandet malsett ved opprett avvises med grunnen.
  const opprett = (templateIds: string[]) =>
    dokumentflytRouter.createCaller(ctx(ids.prosjektadmin)).opprett({
      projectId: ids.prosjekt,
      faggruppeId: ids.fgFlyt,
      name: `M21 ${templateIds.length}`,
      templateIds,
    });
  const nokkel = async (p: Promise<unknown>): Promise<string | undefined> => {
    try {
      await p;
      return undefined;
    } catch (e) {
      return (e as { cause?: { feilNokkel?: string } }).cause?.feilNokkel ?? "ukjent";
    }
  };

  it("oppgavemal + godkjenningsmal → «Flyten har andre maler …», ingen flyt opprettet", async () => {
    const før = await prisma.dokumentflyt.count({ where: { projectId: ids.prosjekt } });
    expect(await nokkel(opprett([ids.malOppgave, ids.malGodkjenning]))).toBe("dokumentflyt.feil.flytHarAndreMaler");
    expect(await prisma.dokumentflyt.count({ where: { projectId: ids.prosjekt } })).toBe(før);
  });

  it("godkjenningsmal + oppgavemal → «Flyten er en godkjenningsflyt …»", async () => {
    expect(await nokkel(opprett([ids.malGodkjenning, ids.malOppgave]))).toBe("dokumentflyt.feil.godkjenningsflyt");
  });

  it("to godkjenningsmaler → «Flyten har allerede en godkjenningsmal.»", async () => {
    expect(await nokkel(opprett([ids.malGodkjenning, ids.malTeo]))).toBe("dokumentflyt.feil.harGodkjenningsmal");
  });
});

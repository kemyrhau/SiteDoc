import { describe, it, expect } from "vitest";
import sharp from "sharp";
import type { PrismaClient } from "@sitedoc/db";
import { byggSjekklisteArkivHtml, byggOppgaveArkivHtml } from "./sammenstilling";

async function png(): Promise<Buffer> {
  return sharp({ create: { width: 16, height: 16, channels: 4, background: { r: 255, g: 0, b: 0, alpha: 0.4 } } }).png().toBuffer();
}

function fakePrisma(): PrismaClient {
  return {
    checklist: {
      findUniqueOrThrow: async () => ({
        id: "c1",
        title: "Betongarbeider",
        number: 1,
        status: "approved",
        createdAt: new Date("2026-08-08T09:14:00.000Z"),
        data: {
          f1: {
            // attachments-felt: filene ER verdien (per felt.ts:126)
            verdi: [
              { url: "/u/ok.png", filnavn: "ok.png", type: "bilde" },
              { url: "/u/borte.png", filnavn: "borte.png", type: "bilde" },
            ],
            kommentar: "",
            vedlegg: [],
          },
        },
        template: {
          projectId: "p1",
          prefix: "BEF",
          enableChangeLog: false,
          objects: [{ id: "f1", type: "attachments", label: "Foto", required: false, config: {}, sortOrder: 0, parentId: null }],
        },
        bestiller: { name: "Mathias Berg" },
        utforerFaggruppe: { name: "HE-Ansatte" },
        bestillerFaggruppe: { name: "Byggeledelse" },
        byggeplass: { name: "Blokk B" },
      }),
    },
    project: {
      findUnique: async () => ({
        name: "Boligfelt B12",
        projectNumber: "998",
        primaryOrganization: { name: "SiteDoc AS", organizationNumber: "923 456 789", logoUrl: null },
      }),
    },
    documentTransfer: {
      findMany: async () => [
        { createdAt: new Date("2026-08-08T09:14:00.000Z"), sender: { name: "Silje Havstad" }, recipientUser: null, recipientGroup: null, recipientEnterpriseName: null, senderRolle: "godkjenner", fromStatus: "responded", toStatus: "approved", comment: null, dokumentflytName: null },
      ],
    },
    checklistChangeLog: { findMany: async () => [] },
    task: { findMany: async () => [] }, // PDF-1: oppgaver fra sjekklista
    user: { findMany: async () => [] },
  } as unknown as PrismaClient;
}

describe("byggSjekklisteArkivHtml — orkestrator", () => {
  it("kjeder data → HTML: firma, status, innhold, logg, inlinet bilde + mangel", async () => {
    const bilde = await png();
    const hentBildeBytes = async (url: string) => (url === "/u/ok.png" ? bilde : null);

    const r = await byggSjekklisteArkivHtml(fakePrisma(), "c1", { hentBildeBytes, generertTekst: "11.08.2026 14:32" });

    // Firma (org) i topptekst
    expect(r.html).toContain("SiteDoc AS");
    expect(r.html).toContain("Org.nr 923 456 789");
    // Status (semantisk tekst)
    expect(r.html).toContain("Godkjent");
    // Dokumentnr fra number+prefix
    expect(r.html).toContain("BEF-001");
    // Logg lag 1
    expect(r.html).toContain("Dokumenthistorikk");
    // Godt bilde inlinet som JPEG
    expect(r.html).toContain("data:image/jpeg;base64,");
    // Dårlig bilde → manglende + mangel-merknad i dokumentet
    expect(r.manglendeVedlegg).toContain("/u/borte.png");
    expect(r.html).toContain("MANGLENDE VEDLEGG");
    // Ikke-inlinet bilde erstattes med placeholder-data-URI i KROPPEN — aldri
    // en gjenstående nettverks-url (som ville hengt bilde-vakten 20 s i containeren).
    expect(r.html).toContain("data:image/svg+xml;base64,");
    expect(r.html).not.toContain('src="/u/borte.png"');
    // Generert-stempel (sporbarhet); dokument-id utgått (funn 3)
    expect(r.html).toContain("Generert fra SiteDoc 11.08.2026 14:32");
    expect(r.html).not.toContain("dokument-id");
  });

  it("A3: ny modell (url = originalUrl + lag) → laget brent inn; gammel modell → url som før", async () => {
    const grå = await sharp({ create: { width: 400, height: 300, channels: 3, background: { r: 128, g: 128, b: 128 } } }).jpeg().toBuffer();
    const lag = { fabricVersion: "5.3.1", bredde: 400, hoyde: 300, objekter: [{ type: "rect", left: 150, top: 100, width: 100, height: 100, fill: "#ef4444", strokeWidth: 0 }] };
    const prisma = fakePrisma();
    const opprinnelig = prisma.checklist.findUniqueOrThrow as unknown as () => Promise<Record<string, unknown>>;
    (prisma.checklist as unknown as { findUniqueOrThrow: unknown }).findUniqueOrThrow = async () => ({
      ...(await opprinnelig()),
      data: {
        f1: {
          verdi: [
            { url: "/u/o.jpg", filnavn: "uten.jpg", type: "bilde" },
            { url: "/u/o.jpg", originalUrl: "/u/o.jpg", annotering: lag, filnavn: "ny.jpg", type: "bilde" },
            // Gammel modell: url = utflatet kopi (her: grå) — laget legges IKKE oppå (ingen dobbel pil).
            { url: "/u/flat.jpg", originalUrl: "/u/o.jpg", annotering: lag, filnavn: "gammel.jpg", type: "bilde" },
          ],
          kommentar: "",
          vedlegg: [],
        },
      },
    });
    const hentet: string[] = [];
    const r = await byggSjekklisteArkivHtml(prisma, "c1", {
      hentBildeBytes: async (url: string) => (hentet.push(url), grå),
      generertTekst: "x",
    });
    const bilder = [...r.html.matchAll(/data:image\/jpeg;base64,([A-Za-z0-9+/=]+)/g)].map((m) => Buffer.from(m[1]!, "base64"));
    expect(bilder).toHaveLength(3);
    const midtRød = async (jpg: Buffer) => {
      const { data, info } = await sharp(jpg).raw().toBuffer({ resolveWithObject: true });
      const i = (150 * info.width + 200) * info.channels;
      return data[i]! > 180 && data[i + 1]! < 110;
    };
    expect(await Promise.all(bilder.map(midtRød))).toEqual([false, true, false]);
    expect(hentet.sort()).toEqual(["/u/flat.jpg", "/u/o.jpg", "/u/o.jpg"]);
  });

  it("samler bilder nestet i repeater-rader (celle-vedlegg) → manglendeVedlegg", async () => {
    // Repeater med ett bilde nestet i en celle-vedlegg. Uten rekursjon i
    // bilderIFelt ble dette aldri samlet → underrapportert (BEF-001: 14 av 18).
    const prisma = {
      checklist: {
        findUniqueOrThrow: async () => ({
          id: "c2",
          title: "Befaring",
          number: 2,
          status: "approved",
          createdAt: new Date("2026-08-08T09:14:00.000Z"),
          data: {
            rep: {
              verdi: [{ kol: { verdi: null, kommentar: "", vedlegg: [{ url: "/u/nestet.png", filnavn: "nestet.png", type: "bilde" }] } }],
              kommentar: "",
              vedlegg: [],
            },
          },
          template: {
            projectId: "p1",
            prefix: "BEF",
            enableChangeLog: false,
            objects: [
              { id: "rep", type: "repeater", label: "Rader", required: false, config: {}, sortOrder: 0, parentId: null },
              { id: "kol", type: "attachments", label: "Foto", required: false, config: {}, sortOrder: 1, parentId: "rep" },
            ],
          },
          bestiller: { name: "M" },
          utforerFaggruppe: { name: "HE" },
          bestillerFaggruppe: { name: "BL" },
          byggeplass: { name: "B" },
        }),
      },
      project: { findUnique: async () => ({ name: "P", projectNumber: "1", primaryOrganization: null }) },
      documentTransfer: { findMany: async () => [] },
      checklistChangeLog: { findMany: async () => [] },
      task: { findMany: async () => [] }, // PDF-1: oppgaver fra sjekklista
      user: { findMany: async () => [] },
    } as unknown as PrismaClient;

    const r = await byggSjekklisteArkivHtml(prisma, "c2", { hentBildeBytes: async () => null, generertTekst: "x" });
    // Rekursjonen fant det nestede bildet (ville manglet før fiksen).
    expect(r.manglendeVedlegg).toContain("/u/nestet.png");
  });

  it("D4: Dokumenthistorikk består alltid; Endringslogg-seksjonen er aldri i PDF", async () => {
    const r = await byggSjekklisteArkivHtml(fakePrisma(), "c1", {
      hentBildeBytes: async () => null,
      generertTekst: "x",
    });
    expect(r.html).toContain("Dokumenthistorikk");
    expect(r.html).not.toContain('ark-seksjon">Endringslogg');
  });
});

describe("byggOppgaveArkivHtml — task/HMS-adapter", () => {
  it("HMS RUH (Task, domain=hms): «Oppgave», terminal «Behandlet av» fra closed-transfer, byggeplass via tegning", async () => {
    const prisma = {
      task: {
        findUniqueOrThrow: async () => ({
          id: "t1",
          title: "RUH — nestenulykke stige",
          number: 7,
          status: "closed",
          createdAt: new Date("2026-09-01T08:00:00.000Z"),
          subject: "Fallfare",
          drawingId: null,
          positionX: null,
          positionY: null,
          lokasjonOmfang: null,
          data: { f1: { verdi: "Stige ikke sikret", kommentar: "", vedlegg: [] } },
          template: {
            projectId: "p1",
            prefix: "RUH",
            enableChangeLog: false,
            domain: "hms",
            objects: [{ id: "f1", type: "text_field", label: "Beskrivelse", required: false, config: {}, sortOrder: 0, parentId: null }],
          },
          bestiller: { name: "Ola Melder" },
          utforerFaggruppe: { name: "HMS" },
          bestillerFaggruppe: { name: "HMS", projectId: "p1" },
          drawing: { byggeplass: { name: "Tunnel Nord" } },
        }),
      },
      project: {
        findUnique: async () => ({
          name: "E6 Nord",
          projectNumber: "5501",
          primaryOrganization: { name: "Markussen AS", organizationNumber: "111 222 333", logoUrl: null },
        }),
      },
      drawing: { findMany: async () => [] },
      documentTransfer: {
        findMany: async () => [
          { createdAt: new Date("2026-09-01T08:00:00.000Z"), sender: { name: "Ola Melder" }, recipientUser: null, recipientGroup: { name: "HMS" }, recipientEnterpriseName: null, senderRolle: "melder", fromStatus: "draft", toStatus: "received", comment: null, dokumentflytName: null },
          { createdAt: new Date("2026-09-02T10:00:00.000Z"), sender: { name: "Kari Behandler" }, recipientUser: null, recipientGroup: null, recipientEnterpriseName: null, senderRolle: "behandler", fromStatus: "responded", toStatus: "closed", comment: "Tiltak iverksatt", dokumentflytName: null },
        ],
      },
      taskComment: { findMany: async () => [] },
      taskChangeLog: { findMany: async () => [] },
      user: { findMany: async () => [] },
    } as unknown as PrismaClient;

    const r = await byggOppgaveArkivHtml(prisma, "t1", { hentBildeBytes: async () => null, generertTekst: "x" });

    // Dokumenttype = Oppgave (topptekst + ramme)
    expect(r.html).toContain("Oppgave");
    // Task-semantikk: «Opprettet av»/«Behandlet av», ikke «Utført av»/«Godkjent av»
    expect(r.html).toContain("Opprettet av");
    expect(r.html).toContain("Behandlet av");
    expect(r.html).not.toContain("Utført av");
    // Terminal-signaturen hentes fra closed-transferen (behandler), ikke fra melder
    expect(r.html).toContain("Kari Behandler");
    // Dokumentnr fra number+prefix, filnavn med prefix
    expect(r.html).toContain("RUH-007");
    expect(r.filnavn).toBe("RUH-007.pdf");
    // Innhold rendret
    expect(r.html).toContain("Stige ikke sikret");
  });

  it("Task uten mal/data → tom innholdsseksjon uten kast; prosjekt hentes fra bestiller-faggruppe", async () => {
    const prisma = {
      task: {
        findUniqueOrThrow: async () => ({
          id: "t2",
          title: "Løs oppgave",
          number: null,
          status: "draft",
          createdAt: new Date("2026-09-01T08:00:00.000Z"),
          subject: null,
          drawingId: null,
          positionX: null,
          positionY: null,
          lokasjonOmfang: null,
          data: null,
          template: null,
          bestiller: { name: "Per" },
          utforerFaggruppe: null,
          bestillerFaggruppe: { name: "Drift", projectId: "p9" },
          drawing: null,
        }),
      },
      project: { findUnique: async () => ({ name: "P9", projectNumber: "9", primaryOrganization: null }) },
      drawing: { findMany: async () => [] },
      documentTransfer: { findMany: async () => [] },
      taskComment: { findMany: async () => [] },
      taskChangeLog: { findMany: async () => [] },
      user: { findMany: async () => [] },
    } as unknown as PrismaClient;

    const r = await byggOppgaveArkivHtml(prisma, "t2", { hentBildeBytes: async () => null, generertTekst: "x" });
    // Ingen kast, dokument bygget, filnavn faller til oppgave-prefiks + id.
    expect(r.filnavn).toBe("oppgave-t2.pdf");
    expect(r.html).toContain("Oppgave");
  });
});

// Betinget synlighet i rapporten: et felt som ALDRI ble vist (vilkåret slo ikke til)
// utelates helt; et felt der «Ikke aktuelt» er et SVAR blir STÅENDE (Kenneth-vedtak
// 2026-09-21). Synligheten avgjøres av delt erObjektSynlig — rapporten bygger ingen
// egen vurdering.
function prismaBetinget(
  objects: Array<Record<string, unknown>>,
  data: Record<string, unknown>,
): PrismaClient {
  return {
    checklist: {
      findUniqueOrThrow: async () => ({
        id: "cB",
        title: "Dekkelegging",
        number: 3,
        status: "approved",
        createdAt: new Date("2026-09-01T08:00:00.000Z"),
        subject: null,
        drawingId: null,
        positionX: null,
        positionY: null,
        lokasjonOmfang: null,
        lokasjonFritekst: null,
        data,
        template: { projectId: "p1", prefix: "BEF", enableChangeLog: false, objects },
        bestiller: { name: "Ola" },
        utforerFaggruppe: { name: "HE" },
        bestillerFaggruppe: { name: "BL" },
        byggeplass: { name: "Blokk B" },
      }),
    },
    project: { findUnique: async () => ({ name: "P", projectNumber: "1", primaryOrganization: null }) },
    documentTransfer: { findMany: async () => [] },
    checklistChangeLog: { findMany: async () => [] },
    task: { findMany: async () => [] }, // PDF-1: oppgaver fra sjekklista
    user: { findMany: async () => [] },
  } as unknown as PrismaClient;
}

describe("byggSjekklisteArkivHtml — betinget synlighet (aldri-vist vs. «Ikke aktuelt» som svar)", () => {
  it("aldri-vist felt utelates HELT (ikke «Ikke utfylt») når vilkåret ikke slo til", async () => {
    // Forelder «Bærelagstype» = ubundet. Barnet «Klebing utført» vises kun ved bundet
    // (conditionValues=["bundet"]) → aldri vist. Skal ikke stå i rapporten i det hele tatt.
    // conditionActive/conditionValues bor på FORELDEREN (den styrer barna); barnet arver
    // settet — nøyaktig som erObjektSynlig leser det.
    const objects = [
      {
        id: "p", type: "list_single", label: "Bærelagstype", required: false, sortOrder: 0, parentId: null,
        config: { conditionActive: true, conditionValues: ["bundet"], options: [{ value: "bundet", label: "Bundet" }, { value: "ubundet", label: "Ubundet bærelag" }] },
      },
      {
        id: "b", type: "list_single", label: "Klebing utført", required: false, sortOrder: 1, parentId: "p",
        config: { options: [{ value: "ja", label: "Ja" }] },
      },
    ];
    const data = { p: { verdi: "ubundet" }, b: { verdi: null } };

    const r = await byggSjekklisteArkivHtml(prismaBetinget(objects, data), "cB", { hentBildeBytes: async () => null, generertTekst: "x" });

    // Forelderen (som var synlig og besvart) står.
    expect(r.html).toContain("Bærelagstype");
    // Aldri-vist barn er UTELATT — verken label eller «Ikke utfylt» for det.
    expect(r.html).not.toContain("Klebing utført");
  });

  it("«Ikke aktuelt» som SVAR blir STÅENDE, mens et aldri-vist søsken utelates", async () => {
    // Forelder «Tiltak» = klebing → barna vurderes. «Siltskjørt» arver forelderens sett
    // (vises) og er besvart «Ikke aktuelt» — en fagvurdering som SKAL synes. «Klebeprimer»
    // har eget utløsersett ["ubundet"] → med klebing valgt ble det ALDRI vist.
    const objects = [
      {
        id: "p", type: "list_single", label: "Tiltak", required: false, sortOrder: 0, parentId: null,
        config: { conditionActive: true, conditionValues: ["klebing"], options: [{ value: "klebing", label: "Klebing" }, { value: "ubundet", label: "Ubundet" }] },
      },
      {
        id: "vist", type: "list_single", label: "Siltskjørt", required: false, sortOrder: 1, parentId: "p",
        config: { options: [{ value: "ikke_aktuelt", label: "Ikke aktuelt" }, { value: "montert", label: "Montert" }] },
      },
      {
        id: "skjult", type: "list_single", label: "Klebeprimer", required: false, sortOrder: 2, parentId: "p",
        config: { conditionOwnValues: ["ubundet"], options: [{ value: "ja", label: "Ja" }] },
      },
    ];
    const data = { p: { verdi: "klebing" }, vist: { verdi: "ikke_aktuelt" }, skjult: { verdi: null } };

    const r = await byggSjekklisteArkivHtml(prismaBetinget(objects, data), "cB", { hentBildeBytes: async () => null, generertTekst: "x" });

    // Fagvurderingen «Siltskjørt: Ikke aktuelt» står — dokumentasjon av at forholdet ble vurdert.
    expect(r.html).toContain("Siltskjørt");
    expect(r.html).toContain("Ikke aktuelt");
    // Det aldri-viste søskenet er borte.
    expect(r.html).not.toContain("Klebeprimer");
  });
});

// Områdelokasjon (steg 2b + runde 2): når lokasjonOmfang="omrade" skal arkiv-PDF-en vise
// områdets NAVN (Omrade.navn), aldri råverdien/id-en. Oppslaget bor her i sammenstillingen —
// byggLokasjonsblokk (@sitedoc/pdf) er avhengighetsfri og får navnet/typen ferdig. Testene
// under er negativ-kontrollen på api-siden: fjernes mappingen (omrade?.navn/type), faller de
// tilbake til den nøytrale linja «Et definert område» og assertene på navnet feiler.
function prismaSjekklisteOmrade(omrade: { navn: string; type: string } | null): PrismaClient {
  return {
    checklist: {
      findUniqueOrThrow: async () => ({
        id: "cO",
        title: "Grunnarbeid",
        number: 4,
        status: "approved",
        createdAt: new Date("2026-09-23T08:00:00.000Z"),
        subject: null,
        drawingId: null,
        positionX: null,
        positionY: null,
        lokasjonOmfang: "omrade",
        lokasjonFritekst: null,
        data: {},
        template: { projectId: "p1", prefix: "GRU", enableChangeLog: false, objects: [] },
        bestiller: { name: "Ola" },
        utforerFaggruppe: { name: "HE" },
        bestillerFaggruppe: { name: "BL" },
        byggeplass: { name: "Blokk B" },
        omrade,
      }),
    },
    project: { findUnique: async () => ({ name: "P", projectNumber: "1", primaryOrganization: null }) },
    documentTransfer: { findMany: async () => [] },
    checklistChangeLog: { findMany: async () => [] },
    task: { findMany: async () => [] }, // PDF-1: oppgaver fra sjekklista
    user: { findMany: async () => [] },
  } as unknown as PrismaClient;
}

function prismaOppgaveOmrade(omrade: { navn: string; type: string } | null): PrismaClient {
  return {
    task: {
      findUniqueOrThrow: async () => ({
        id: "tO",
        title: "Utgraving",
        number: 12,
        status: "closed",
        createdAt: new Date("2026-09-23T08:00:00.000Z"),
        subject: null,
        drawingId: null,
        positionX: null,
        positionY: null,
        lokasjonOmfang: "omrade",
        lokasjonFritekst: null,
        data: null,
        template: { projectId: "p1", prefix: "OPP", enableChangeLog: false, domain: null, objects: [] },
        bestiller: { name: "Per" },
        utforerFaggruppe: { name: "HE" },
        bestillerFaggruppe: { name: "BL", projectId: "p1" },
        drawing: null,
        omrade,
      }),
    },
    project: { findUnique: async () => ({ name: "P", projectNumber: "1", primaryOrganization: null }) },
    drawing: { findMany: async () => [] },
    documentTransfer: { findMany: async () => [] },
    taskComment: { findMany: async () => [] },
    taskChangeLog: { findMany: async () => [] },
    user: { findMany: async () => [] },
  } as unknown as PrismaClient;
}

describe("arkiv-lokasjon — områdenavn (steg 2b, begge dokumenttyper)", () => {
  it("sjekkliste omfang=omrade → skriver områdets NAVN + type-kontekst, ikke nøytral linje", async () => {
    const r = await byggSjekklisteArkivHtml(prismaSjekklisteOmrade({ navn: "Sone B", type: "sone" }), "cO", {
      hentBildeBytes: async () => null,
      generertTekst: "x",
    });
    expect(r.html).toContain("Sone B");
    expect(r.html).toContain("Sone"); // type-etikett som dempet kontekstlinje
    expect(r.html).not.toContain("Et definert område");
  });

  it("oppgave omfang=omrade → skriver områdets NAVN (dekker begge dokumenttyper)", async () => {
    const r = await byggOppgaveArkivHtml(prismaOppgaveOmrade({ navn: "Grøft V2", type: "trase" }), "tO", {
      hentBildeBytes: async () => null,
      generertTekst: "x",
    });
    expect(r.html).toContain("Grøft V2");
    expect(r.html).toContain("Trasé");
    expect(r.html).not.toContain("Et definert område");
  });

  // § 3 — DEN NØYTRALE LINJA: onDelete=SetNull nuller omradeId, men lokasjonOmfang blir
  // stående "omrade". Da er omrade=null → NØYTRAL linje «Et definert område», ALDRI tom
  // streng. At navnet vises for et EKSISTERENDE område (testene over) beviser IKKE dette;
  // det slettede tilfellet må testes for seg.
  it("sjekkliste omfang=omrade med SLETTET område (omrade=null) → nøytral linje, ALDRI tom", async () => {
    const r = await byggSjekklisteArkivHtml(prismaSjekklisteOmrade(null), "cO", {
      hentBildeBytes: async () => null,
      generertTekst: "x",
    });
    expect(r.html).toContain("Et definert område");
    expect(r.html).not.toContain("Sone B");
  });

  it("oppgave omfang=omrade med SLETTET område (omrade=null) → nøytral linje, ALDRI tom", async () => {
    const r = await byggOppgaveArkivHtml(prismaOppgaveOmrade(null), "tO", {
      hentBildeBytes: async () => null,
      generertTekst: "x",
    });
    expect(r.html).toContain("Et definert område");
    expect(r.html).not.toContain("Grøft V2");
  });
});

describe("byggSjekklisteArkivHtml — PDF-1 oppgaver og vedlegg", () => {
  // Felt f1 med en PDF og en docx som vedlegg; to oppgaver på feltet, én fra annet prosjekt.
  function prismaPdf1(): PrismaClient {
    const base = fakePrisma() as unknown as Record<string, unknown>;
    return {
      ...base,
      checklist: {
        findUniqueOrThrow: async () => ({
          ...(await (base.checklist as { findUniqueOrThrow: () => Promise<Record<string, unknown>> }).findUniqueOrThrow()),
          data: {
            f1: {
              verdi: "ok",
              kommentar: "",
              vedlegg: [
                { url: "/u/rapport.pdf", filnavn: "rapport.pdf", type: "fil" },
                { url: "/u/notat.docx", filnavn: "notat.docx", type: "fil" },
              ],
            },
          },
          template: {
            projectId: "p1", prefix: "BEF", enableChangeLog: false,
            objects: [{ id: "f1", type: "text_field", label: "Kantstein", required: false, config: {}, sortOrder: 0, parentId: null }],
          },
        }),
      },
      task: {
        findMany: async () => [
          { id: "o1", number: 15, title: "Skjev kant", status: "sent", checklistFieldId: "f1", bestillerFaggruppeId: null, utforerFaggruppeId: null, bestillerFaggruppe: null, template: { projectId: "p1", prefix: "BEF", domain: "bygg", hmsSynlighet: null } },
          { id: "o2", number: 16, title: "Mangler fuge", status: "draft", checklistFieldId: "f1", bestillerFaggruppeId: null, utforerFaggruppeId: null, bestillerFaggruppe: null, template: { projectId: "p1", prefix: "BEF", domain: "bygg", hmsSynlighet: null } },
          { id: "fremmed", number: 99, title: "Fremmed", status: "sent", checklistFieldId: "f1", bestillerFaggruppeId: null, utforerFaggruppeId: null, bestillerFaggruppe: null, template: { projectId: "p-annet", prefix: "X", domain: "bygg", hmsSynlighet: null } },
        ],
      },
    } as unknown as PrismaClient;
  }

  it("henvisningslinja vises UTEN valg; oppgave fra annet prosjekt aldri med; ingen PDF samles", async () => {
    const r = await byggSjekklisteArkivHtml(prismaPdf1(), "c1", { hentBildeBytes: async () => null, generertTekst: "x" });
    expect(r.html).toContain("Skjev kant");
    expect(r.html).toContain("Mangler fuge");
    expect(r.html).not.toContain("Fremmed");
    expect(r.oppgaveIder).toEqual(["o1", "o2"]);
    expect(r.pdfVedlegg).toEqual([]);
    expect(r.html).not.toContain("notat.docx");
  });

  it("med vedlegg: filnavn i felt, PDF samles til bakerst; linja står fortsatt", async () => {
    const r = await byggSjekklisteArkivHtml(prismaPdf1(), "c1", { hentBildeBytes: async () => null, generertTekst: "x", medVedlegg: true });
    expect(r.html).toContain("Skjev kant");
    expect(r.html).toContain("notat.docx");
    expect(r.html).toContain("rapport.pdf");
    expect(r.pdfVedlegg).toEqual([{ url: "/u/rapport.pdf", filnavn: "rapport.pdf" }]);
  });
});

import { z } from "zod";
import { DOCUMENT_STATUSES, REPORT_OBJECT_TYPES, TEMPLATE_ZONES, GROUP_CATEGORIES, FOLDER_ACCESS_MODES, FOLDER_ACCESS_TYPES, BYGGEPLASS_TYPER } from "../types";

// Dokumentstatus-validering
export const documentStatusSchema = z.enum(DOCUMENT_STATUSES);

// Rapportobjekttype-validering
export const reportObjectTypeSchema = z.enum(REPORT_OBJECT_TYPES);

// Faggrupperolle-validering
export const dokumentflytRolleSchema = z.enum(["registrator", "bestiller", "utforer", "godkjenner"]);
export const faggruppeRolleSchema = dokumentflytRolleSchema;

// Malsone-validering
export const templateZoneSchema = z.enum(TEMPLATE_ZONES);

// GPS-data-validering
export const gpsDataSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  enabled: z.boolean(),
});

// Prosjektvalidering
export const createProjectSchema = z.object({
  name: z.string().min(1).max(255),
  description: z.string().optional(),
  address: z.string().optional(),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
  externalProjectNumber: z.string().max(100).optional(),
  // Steg 2d: sitedoc_admin sender valgtFirma.id; vanlig bruker fallbacker til
  // egen organizationId. Server verifiserer tilgang.
  // 2026-05-20: firma er nå påkrevd ved opprett — alle kunder skal være
  // registrert som firma. Eksisterende standalone-prosjekter beholdes
  // (schema fortsatt nullable), men nye kan ikke opprettes uten firma.
  organizationId: z.string().uuid(),
  // 🔴 UBRUKT AV KLIENT (registreringsmodell fase 3, 2026-09-02). INGEN klient
  // sender medlemUserIds ennå. Feltet er backend-forberedelse for fence D —
  // avhukingslista i nytt-prosjekt-skjemaet. Er lista satt, brukes den som
  // KANDIDATLISTE til provisjonerProsjektmedlemskap (avgrenser hvem som vurderes);
  // firmaregelen «alle/avdeling/manuell» gjelder FORTSATT per person, så en avhuket
  // ansatt med regel "manuell" legges ikke inn. Undefined (dagens eneste tilfelle)
  // → alle aktive ansatte vurderes, regelen alene bestemmer. Om avhukingen skal
  // kunne overstyre regelen («mennesket bestemmer» fullt ut) avgjøres når UI-en
  // bygges — navngitt oppfølger: «REG fase 3 — avhukings-UI ved prosjektopprettelse».
  // Ikke les dette feltet som bevis på at en UI finnes.
  medlemUserIds: z.array(z.string().uuid()).optional(),
});

// Faggruppevalidering
export const createFaggruppeSchema = z.object({
  name: z.string().min(1).max(255),
  projectId: z.string().uuid(),
  faggruppeNummer: z.string().max(20).optional(),
  organizationNumber: z.string().optional(),
  color: z.string().max(50).optional(),
  industry: z.string().max(100).optional(),
  companyName: z.string().max(255).optional(),
  memberIds: z.array(z.string().uuid()).default([]),
});

// Kopier faggruppe
export const copyFaggruppeSchema = z.object({
  sourceFaggruppeId: z.string().uuid(),
  targetProjectId: z.string().uuid(),
  name: z.string().min(1).max(255).optional(),
  color: z.string().max(50).optional(),
  memberIds: z.array(z.string().uuid()).default([]),
});

// Byggeplasstype-validering
export const byggeplassTypeSchema = z.enum(BYGGEPLASS_TYPER);


// Georeferanse-validering
const geoReferansePunktSchema = z.object({
  pixel: z.object({
    x: z.number().min(0).max(100),
    y: z.number().min(0).max(100),
  }),
  gps: z.object({
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
  }),
});

export const geoReferanseSchema = z.object({
  point1: geoReferansePunktSchema,
  point2: geoReferansePunktSchema,
  ekstraPunkter: z.array(geoReferansePunktSchema).optional(),
});

// Byggeplassvalidering
export const createByggeplassSchema = z.object({
  name: z.string().min(1, "Navn er påkrevd").max(255),
  projectId: z.string().uuid(),
  description: z.string().optional(),
  address: z.string().optional(),
  type: byggeplassTypeSchema.default("bygg"),
});


// Malkategori-validering. "hms" er egen topp-nivå-type (malbygger-organisering);
// HMS-maler har alltid også domain="hms" (invariant satt i MalListe).
// "godkjenning" (godkjenning-modul-utredning.md § 2.1): egen dokumenttype, lagres som oppgave (Task).
export const templateCategorySchema = z.enum(["oppgave", "sjekkliste", "hms", "godkjenning"]);

// Fagområde-validering
// "godkjenning": entydig nøkkel for tilgangssperren (§ 3.3) — kategori og domene følges alltid ad.
export const templateDomainSchema = z.enum(["bygg", "hms", "kvalitet", "godkjenning"]);

// Prefiks-validering
export const templatePrefixSchema = z
  .string()
  .max(20)
  .optional();

// Opprett mal-validering
export const createTemplateSchema = z.object({
  projectId: z.string().uuid(),
  name: z.string().min(1, "Navn er påkrevd").max(255),
  prefix: templatePrefixSchema,
  description: z.string().optional(),
  category: templateCategorySchema.default("sjekkliste"),
  domain: templateDomainSchema.default("bygg"),
  subdomain: z.enum(["avvik", "sja", "ruh", "kontrakt"]).nullable().optional(),
  hmsSynlighet: z.enum(["privat", "apen"]).nullable().optional(),
  subjects: z.array(z.string().max(255)).default([]),
  workflowIds: z.array(z.string().uuid()).default([]),
});

// Arbeidsforløpvalidering (deprecated — bruk dokumentflyt)
export const createWorkflowSchema = z.object({
  faggruppeId: z.string().uuid(),
  utforerFaggruppeId: z.string().uuid().nullable().optional(),
  utforerFaggruppe2Id: z.string().uuid().nullable().optional(),
  utforerFaggruppe3Id: z.string().uuid().nullable().optional(),
  name: z.string().min(1).max(255),
  templateIds: z.array(z.string().uuid()).default([]),
});

export const updateWorkflowSchema = z.object({
  id: z.string().uuid(),
  utforerFaggruppeId: z.string().uuid().nullable().optional(),
  utforerFaggruppe2Id: z.string().uuid().nullable().optional(),
  utforerFaggruppe3Id: z.string().uuid().nullable().optional(),
  name: z.string().min(1).max(255).optional(),
  templateIds: z.array(z.string().uuid()).optional(),
});

// Medlemsvalidering
// Én komplett registrering: finn/opprett bruker → prosjektmedlem → valgfrie
// faggrupper, brukergrupper og flyt-roller — ALT i én transaksjon (medlem.registrer).
// Erstatter medlem.leggTil + gruppe.leggTilMedlem (registreringsmodell fase 1).
//
// 🔴 `userId` (valgfri) gir EKSAKT oppslag når kalleren allerede kjenner brukeren
// (fra-firma-stien, eksisterende medlem). Uten den slås bruker opp på e-post med
// findFirst — og e-post er IKKE lenger globalt unik (B.7), så en ansatt med to
// User-rader kan ellers treffes feil. Samme klasse som kontoovertakelses-vektoren
// lukket 2026-09-07: bruk sikreste tilgjengelige identitetsnøkkel.
export const registrerMedlemSchema = z.object({
  projectId: z.string().uuid(),
  userId: z.string().uuid().optional(),
  email: z.string().email("Ugyldig e-postadresse"),
  firstName: z.string().min(1, "Fornavn er påkrevd"),
  lastName: z.string().min(1, "Etternavn er påkrevd"),
  phone: z.string().optional(),
  role: z.enum(["member", "admin"]).default("member"),
  organizationId: z.string().uuid().optional(),
  faggruppeIder: z.array(z.string().uuid()).default([]),
  gruppeIder: z.array(z.string().uuid()).default([]),
  flytBindinger: z
    .array(
      z.object({
        dokumentflytId: z.string().uuid(),
        rolle: dokumentflytRolleSchema,
        steg: z.number().int().min(1).default(1),
      }),
    )
    .default([]),
  melding: z.string().max(500).optional(),
});

// Legg til en eksisterende firma-bruker som prosjektmedlem (ingen e-post sendes).
// Krever at userId tilhører samme firma som prosjektet (håndheves server-side).
export const addExistingMemberSchema = z.object({
  projectId: z.string().uuid(),
  userId: z.string().uuid(),
  role: z.enum(["member", "admin"]).default("member"),
  faggruppeIder: z.array(z.string().uuid()).default([]),
});

// Batch: legg til flere eksisterende firma-ansatte som prosjektmedlemmer (ansattvelger).
// Hver userId valideres server-side mot «aktiv brukbar ansatt i eier-firma» — en
// deaktivert person legges aldri til, uansett hva klienten sendte.
export const addExistingMembersManySchema = z.object({
  projectId: z.string().uuid(),
  userIds: z.array(z.string().uuid()).min(1).max(500),
  role: z.enum(["member", "admin"]).default("member"),
  faggruppeIder: z.array(z.string().uuid()).default([]),
});

// Batch: legg firmaets ansatte inn i en dokumentflyt-rolle (ansattvelger, flyt-flate).
// Sikrer ProjectMember for hver + binder til rollen. Admin-gatet server-side.
export const addAnsatteIRolleSchema = z.object({
  dokumentflytId: z.string().uuid(),
  projectId: z.string().uuid(),
  userIds: z.array(z.string().uuid()).min(1).max(500),
  rolle: dokumentflytRolleSchema,
  steg: z.number().int().min(1).default(1),
});

// Tegningsvalidering
export const DRAWING_DISCIPLINES = [
  "ARK", "LARK", "RIB", "RIV", "RIE", "RIG", "RIBr", "RIAku",
] as const;

export const DRAWING_TYPES = [
  "plan", "snitt", "fasade", "detalj", "oversikt", "skjema", "montering",
] as const;

export const DRAWING_STATUSES = [
  "utkast", "delt", "under_behandling", "godkjent", "for_bygging", "som_bygget",
] as const;

export type DrawingDiscipline = (typeof DRAWING_DISCIPLINES)[number];
export type DrawingType = (typeof DRAWING_TYPES)[number];
export type DrawingStatus = (typeof DRAWING_STATUSES)[number];

export const drawingDisciplineSchema = z.enum(DRAWING_DISCIPLINES);
export const drawingTypeSchema = z.enum(DRAWING_TYPES);
export const drawingStatusSchema = z.enum(DRAWING_STATUSES);

export const createDrawingSchema = z.object({
  projectId: z.string().uuid(),
  byggeplassId: z.string().uuid().optional(),
  name: z.string().min(1).max(255),
  drawingNumber: z.string().max(50).optional(),
  discipline: drawingDisciplineSchema.optional(),
  drawingType: drawingTypeSchema.optional(),
  revision: z.string().max(10).default("A"),
  status: drawingStatusSchema.default("utkast"),
  floor: z.string().max(20).optional(),
  scale: z.string().max(20).optional(),
  description: z.string().optional(),
  originator: z.string().max(255).optional(),
  fileUrl: z.string(),
  fileType: z.string(),
  fileSize: z.number().int().optional(),
});

// Tegningsserie-validering (T2): merk-og-flytt-gruppering. Metadata er STANDARDVERDIER
// (fag/opphav) — serien bærer BEVISST ikke revisjon, målestokk eller status; de hører
// til den enkelte tegningen (Kenneth 2026-10-06: «tegninger revideres enkeltvis»).
export const opprettTegningsserieSchema = z.object({
  projectId: z.string().uuid(),
  byggeplassId: z.string().uuid().optional(),
  name: z.string().min(1).max(255),
  discipline: drawingDisciplineSchema.optional(),
  originator: z.string().max(255).optional(),
  description: z.string().optional(),
  // Valgfritt: opprett serien med disse tegningene allerede koblet (fra «Ny serie fra valgte»)
  drawingIds: z.array(z.string().uuid()).optional(),
});

export const oppdaterTegningsserieSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1).max(255).optional(),
  discipline: drawingDisciplineSchema.nullable().optional(),
  originator: z.string().max(255).nullable().optional(),
  description: z.string().nullable().optional(),
});

// Flytt tegninger inn i (serieId satt) eller ut av (serieId = null) en serie.
// Rører KUN serie-koblingen — aldri tegningens eget fag/opphav (det er «Bruk på alle»).
export const flyttTegningerTilSerieSchema = z.object({
  drawingIds: z.array(z.string().uuid()).min(1),
  serieId: z.string().uuid().nullable(),
});

// Gruppekategori-validering
export const groupCategorySchema = z.enum(GROUP_CATEGORIES);

// Prosjektgruppe-validering
export const createProjectGroupSchema = z.object({
  projectId: z.string().uuid(),
  name: z.string().min(1).max(255),
  slug: z.string().max(100).optional(),
  category: groupCategorySchema.default("brukergrupper"),
});

export const updateProjectGroupSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1).max(255).optional(),
});

// Mappeadgangskontroll
export const folderAccessModeSchema = z.enum(FOLDER_ACCESS_MODES);
export const folderAccessTypeSchema = z.enum(FOLDER_ACCESS_TYPES);

export const settMappeTilgangSchema = z.object({
  folderId: z.string().uuid(),
  accessMode: folderAccessModeSchema,
  entries: z.array(z.object({
    accessType: folderAccessTypeSchema,
    faggruppeId: z.string().uuid().optional(),
    groupId: z.string().uuid().optional(),
    userId: z.string().uuid().optional(),
  })).default([]),
});

// Arbeidsforløp steg-medlemmer (deprecated)
export const addWorkflowStepMemberSchema = z.object({
  dokumentflytId: z.string().uuid(),
  projectMemberId: z.string().uuid(),
  step: z.number().int().min(2).max(3),
});

export const removeWorkflowStepMemberSchema = z.object({
  dokumentflytId: z.string().uuid(),
  projectMemberId: z.string().uuid(),
  step: z.number().int().min(2).max(3),
});

// Rolle-konfigurasjon for dokumentflyt
export const rolleKonfigSchema = z.object({
  rolle: dokumentflytRolleSchema,
  label: z.string().max(100).nullish(),
});

export const oppdaterRollerSchema = z.object({
  id: z.string().uuid(),
  projectId: z.string().uuid(),
  roller: z.array(rolleKonfigSchema),
});

// Dokumentflyt-validering (ny modell)
export const createDokumentflytSchema = z.object({
  projectId: z.string().uuid(),
  // FG1 (Kenneth 2026-11-23): en flyt som ikke står under en faggruppe vises ingen steder i UI
  // og skal ikke finnes. Eier-faggruppen er derfor påkrevd. HMS-flyten (eierløs, egne regler)
  // opprettes bare internt av `seedHmsModulOmradet` (services/hmsFlyt.ts), aldri via dette skjemaet.
  faggruppeId: z.string().uuid(),
  name: z.string().min(1).max(255),
  // Bundet flyt: true = dokumentene kan ikke flyttes til andre flyter. Default fri.
  bundet: z.boolean().default(false),
  roller: z.array(rolleKonfigSchema).default([]),
  templateIds: z.array(z.string().uuid()).default([]),
  medlemmer: z.array(z.object({
    faggruppeId: z.string().uuid().optional(),
    projectMemberId: z.string().uuid().optional(),
    groupId: z.string().uuid().optional(),
    rolle: dokumentflytRolleSchema,
    steg: z.number().int().min(1).default(1),
  })).default([]),
});

export const updateDokumentflytSchema = z.object({
  id: z.string().uuid(),
  projectId: z.string().uuid(),
  name: z.string().min(1).max(255).optional(),
  // Bundet flyt kan endres begge veier etter opprettelse (kun prosjektadmin, gates av
  // verifiserAdmin som i dag). Styrer kun hva som er LOV framover — rører aldri dokumentdata.
  bundet: z.boolean().optional(),
  templateIds: z.array(z.string().uuid()).optional(),
});

export const addDokumentflytMedlemSchema = z
  .object({
    dokumentflytId: z.string().uuid(),
    projectId: z.string().uuid(),
    faggruppeId: z.string().uuid().optional(),
    projectMemberId: z.string().uuid().optional(),
    groupId: z.string().uuid().optional(),
    rolle: dokumentflytRolleSchema,
    steg: z.number().int().min(1).default(1),
    kanRedigere: z.boolean().default(true),
    låsesEtterPasseringer: z.number().int().min(1).nullable().optional(),
  })
  // Et flyt-ledd bindes til HØYST én av faggruppe / gruppe / person. 0 er gyldig
  // (åpent ledd — «alle prosjektmedlemmer», jf. modul.ts HMS-bestiller). 2+ er ikke:
  // synlighets- og ball-logikken (byggPosisjonsLedd) forutsetter én binding per ledd.
  .superRefine((val, ctx) => {
    const antallBindinger = [val.faggruppeId, val.projectMemberId, val.groupId].filter(
      (v) => v != null,
    ).length;
    if (antallBindinger > 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          "Et dokumentflyt-ledd kan bindes til høyst én av faggruppe, gruppe eller person.",
        path: ["faggruppeId"],
      });
    }
  });

export const removeDokumentflytMedlemSchema = z.object({
  id: z.string().uuid(),
  projectId: z.string().uuid(),
  // Hvem som overtar leddet og ballen (prosjektmedlem-id). Utelatt = første gjenværende
  // person i leddet; null = ingen (leddet blir tomt eller står uten hovedansvarlig).
  nyHovedansvarligPmId: z.string().uuid().nullable().optional(),
});


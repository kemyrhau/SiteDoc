import { TRPCError } from "@trpc/server";
import { prisma } from "@sitedoc/db";
import type { Prisma } from "@sitedoc/db";
import { type Permission, PERMISSIONS, utvidTillatelser, avgjorDokumentTilgang, byggPosisjonsLedd, harBallenPosisjon, retningsrettigheter, erAvsenderledd, erMedlemAvFlyt } from "@sitedoc/shared";
import type { RaFlytMedlem, FlytBruker } from "@sitedoc/shared";
import { aktivAnsattIFirmaWhere } from "../services/ansatt";
import { HMS_SYSTEMNOKKEL } from "../services/hmsGruppe";

/**
 * Aktivt flytmedlemskap: `DokumentflytMedlem.periodeSlutt = null`. «Fjern» fra et flytledd
 * avslutter raden (periodeSlutt = nå) i stedet for å slette den (L1, Kenneth 2026-11-05), så
 * ALLE lesestier som bygger ledd, ruting, «Hos» eller ballen spør med denne — ellers telles
 * avsluttede medlemmer fortsatt i leddet. Spread inn i `where` (`{ ...aktivtMedlemWhere, … }`).
 */
export const aktivtMedlemWhere = { periodeSlutt: null } as const;

/**
 * Aktivt prosjektmedlemskap (L2, Kenneth 2026-11-05 B1–B10): `ProjectMember.periodeSlutt = null`.
 * Alle tilgangsporter slår opp medlemmet med denne — en avsluttet rad gir ingen tilgang, selv
 * om den står igjen for historikk. Erstatter `findUnique({ userId_projectId })`.
 */
export function aktivtProsjektmedlemWhere(userId: string, projectId: string) {
  return { userId, projectId, ...aktivtMedlemWhere };
}

/** Aktivt prosjektmedlem (uten relasjoner), eller null. Se `aktivtProsjektmedlemWhere`. */
export async function hentAktivtProsjektmedlem(userId: string, projectId: string) {
  return prisma.projectMember.findFirst({ where: aktivtProsjektmedlemWhere(userId, projectId) });
}

/**
 * Boolean-sjekk: er brukeren `sitedoc_admin`? For steder der rollen skal GATE hva som
 * sendes i responsen (ikke en tilgangsport som kaster) — f.eks. dev-score pr. metode i
 * dokumentsøket (RETUR 1 R1). Returnerer false for anonym/ukjent bruker.
 */
export async function erSiteDocAdmin(userId: string | null): Promise<boolean> {
  if (!userId) return false;
  const bruker = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true },
  });
  return bruker?.role === "sitedoc_admin";
}

/**
 * Nekt prosjekttilgang når brukerens ansettelse i prosjektets EIER-firma er
 * deaktivert (registreringsmodell fase 1, 2026-08-28).
 *
 * Hybrid (L3, ordre 2026-11-05 (6)): `OrganizationMember.status` er PORTEN — den eneste
 * sannheten tilgangen avgjøres på. `periodeSlutt` på personens medlemskap i firmaets
 * prosjekter SPEILER den (settAnsattStatus/endreFirma → services/ansattDeaktivering.ts,
 * med Kenneths vilkår for personer ansatt i et annet firma), slik at flytoppsett, lister og
 * historikk ser det samme. Reaktivering gjenåpner radene fra Activity-payloaden. Kalles i hver prosjekt-port ETTER
 * sitedoc_admin-bypass (som beholder tilgang) men FØR firma-admin-bypass (en
 * deaktivert firma_admin skal ikke slippe inn via erFirmaAdminForProsjekt).
 *
 * No-op (tilgang uendret) når:
 *  - prosjektet er standalone (primaryOrganizationId = null) — ingen eier-firma
 *  - brukeren ikke er ansatt i eier-firmaet (ingen OrganizationMember-rad) —
 *    tilgangen eies da av et annet firma / annen kilde, ikke vår å nekte
 *
 * Kaster FORBIDDEN KUN når brukeren ER ansatt i eier-firmaet og status="deaktivert".
 * Firma-nivå-veien (timeføring m.m.) dekkes separat av status-filteret i
 * `hentBrukersOrg`.
 */
export async function krevAktivAnsettelse(
  userId: string,
  projectId: string,
): Promise<void> {
  const prosjekt = await prisma.project.findUnique({
    where: { id: projectId },
    select: { primaryOrganizationId: true },
  });
  if (!prosjekt?.primaryOrganizationId) return;

  const medlem = await prisma.organizationMember.findUnique({
    where: {
      userId_organizationId: {
        userId,
        organizationId: prosjekt.primaryOrganizationId,
      },
    },
    select: { status: true },
  });
  if (medlem && medlem.status === "deaktivert") {
    // Brukervendt tekst, vist ordrett der en handling avvises midt i en økt
    // (mid-økt-håndtering, ansattvelger-runden: ingen polling, ingen streng-matching
    // — meldingen ER forklaringen). Speiler dashbord-empty-staten for deaktiverte.
    throw new TRPCError({
      code: "FORBIDDEN",
      message:
        "Ansettelsen din i dette firmaet er deaktivert, så du har ikke lenger tilgang her. Kontakt firmaadministratoren hvis dette er feil.",
    });
  }
}

/**
 * Org-ID-ene der brukeren har en DEAKTIVERT ansettelse (registreringsmodell fase 1).
 *
 * Prosjekt-lister scoper på aktivt ProjectMember. Deaktivering avslutter radene i
 * firmaets prosjekter (L3), men skåner rader etter Kenneths vilkår (annet aktivt firma
 * deltar / lagt til etter ny ansettelse) — og eldre deaktiveringer (før L3) har ingen
 * avsluttede rader. Status er porten, så lista må fortsatt ekskludere prosjekter eid av
 * en org der ansettelsen er deaktivert (hentAlle, hentSistBrukte og hentMine). Guest-tilgang på annet firmas prosjekt (ingen
 * OrganizationMember-rad i eier-org) er upåvirket.
 */
export async function hentDeaktiverteOrgIder(userId: string): Promise<string[]> {
  const rader = await prisma.organizationMember.findMany({
    where: { userId, status: "deaktivert" },
    select: { organizationId: true },
  });
  return rader.map((r) => r.organizationId);
}

/** Prosjekt-statuser som stenger tilgang (FL — prosjekt-livssyklus). */
const FROSNE_STATUSER = new Set(["completed", "archived", "deactivated"]);

/**
 * Prosjekt-livssyklus-guard (FL, Kenneth-vedtak 2026-09-06): et avsluttet/arkivert
 * prosjekt er en TILGANGSBESLUTNING — all lesing OG skriving stenges for vanlige
 * brukere, ikke bare skriving. Gjør `nb.json`-løftet «arkivert og skrivebeskyttet»
 * sant i koden.
 *
 * Kalt ved siden av `krevAktivAnsettelse` i alle 11 prosjekt-porter (samme «sjekk i
 * hver port»-presedens). Fordi både lese- og skriveveier går gjennom disse portene,
 * dekker ett sted begge deler — Kenneth-vedtaket gjorde lese/skrive-skillet i
 * `verifiserProsjektmedlem` irrelevant (målt: portene skiller dem ikke).
 *
 * Bypass:
 *  - `sitedoc_admin`: alltid (nødutgang + leverandør-rolle). Når kalt fra en port er
 *    superadmin allerede returnert før dette; sjekken beholdes for direkte kall.
 *  - firma-admin på `completed`/`archived`: passerer — det er han som gjenåpner.
 *    IKKE på `deactivated`: det er leverandør-sperren, kun `sitedoc_admin` løfter den.
 *  - `active` / ukjent prosjekt: no-op (not-found eies av kalleren).
 *
 * OPT (ikke bygget, cowork-godkjent): slå sammen med `krevAktivAnsettelse` som deler
 * `project.findUnique` + rolle-oppslaget for å spare to indekserte reads per portkall.
 */
export async function verifiserProsjektIkkeFrosset(
  userId: string | null | undefined,
  projectId: string,
): Promise<void> {
  // Gjeste-veier (publicProcedure) har ingen userId — en gjest er verken sitedoc-
  // eller firma-admin, så bypass-sjekkene hoppes over og et frosset prosjekt sperrer.
  if (userId) {
    const bruker = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
    if (bruker?.role === "sitedoc_admin") return;
  }

  const prosjekt = await prisma.project.findUnique({
    where: { id: projectId },
    select: { status: true },
  });
  if (!prosjekt || !FROSNE_STATUSER.has(prosjekt.status)) return;

  // deactivated = leverandør-sperre: kun sitedoc_admin (returnert over), ikke firma-admin.
  if (prosjekt.status !== "deactivated" && userId && (await erFirmaAdminForProsjekt(userId, projectId))) {
    return;
  }

  throw new TRPCError({
    code: "FORBIDDEN",
    message:
      prosjekt.status === "deactivated"
        ? "Prosjektet er sperret. Kontakt SiteDoc for å gjenåpne."
        : "Prosjektet er avsluttet — tilgang er stengt. Kontakt firmaadministrator.",
  });
}

/**
 * Hent brukerens faggruppe-IDer i et prosjekt.
 * Returnerer null for admin (ser alt), string[] for vanlige brukere.
 */
export async function hentBrukerFaggruppeIder(
  userId: string,
  projectId: string,
): Promise<string[] | null> {
  // sitedoc_admin ser alt
  const bruker = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
  if (bruker?.role === "sitedoc_admin") return null;

  await krevAktivAnsettelse(userId, projectId);
  await verifiserProsjektIkkeFrosset(userId, projectId);

  const medlem = await prisma.projectMember.findFirst({
    where: aktivtProsjektmedlemWhere(userId, projectId),
    include: {
      faggruppeKoblinger: { where: aktivtMedlemWhere, select: { faggruppeId: true } },
    },
  });

  if (!medlem) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Du er ikke medlem av dette prosjektet",
    });
  }

  // Prosjektadmin ser alt
  if (medlem.role === "admin") return null;

  return medlem.faggruppeKoblinger.map((e) => e.faggruppeId);
}

/**
 * Verifiser at bruker tilhører den angitte faggruppen.
 */
export async function verifiserFaggruppeTilhorighet(
  userId: string,
  faggruppeId: string,
): Promise<void> {
  // sitedoc_admin har alltid tilgang
  const bruker = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
  if (bruker?.role === "sitedoc_admin") return;

  // Deaktivert ansettelse blokkerer opprett — også når person-/faggruppe-bindingen
  // fortsatt finnes (den ryddes ikke ved deaktivering). Resolve prosjektet fra
  // faggruppen (opprett er ikke hot-path; ett indeksert oppslag er greit).
  const fgForGuard = await prisma.faggruppe.findUnique({
    where: { id: faggruppeId },
    select: { projectId: true },
  });
  if (fgForGuard) {
    await krevAktivAnsettelse(userId, fgForGuard.projectId);
    await verifiserProsjektIkkeFrosset(userId, fgForGuard.projectId);
  }

  const kobling = await prisma.faggruppeKobling.findFirst({
    where: {
      faggruppeId,
      ...aktivtMedlemWhere,
      projectMember: { userId, ...aktivtMedlemWhere },
    },
  });

  if (!kobling) {
    // Sjekk om bruker er admin (admin kan opprette for alle faggrupper)
    const faggruppe = await prisma.faggruppe.findUnique({
      where: { id: faggruppeId },
      select: { projectId: true },
    });
    if (faggruppe) {
      const medlem = await prisma.projectMember.findFirst({
        where: aktivtProsjektmedlemWhere(userId, faggruppe.projectId),
      });
      if (medlem?.role === "admin") return;

      // Firma-admin-fallback (Kenneth-vedtak 2026-08-15): company_admin har admin i
      // alle org-prosjekter UTEN ProjectMember-rad. Delt bypass-predikat (fabel-
      // presedens) — samme sett som verifiserAdmin; uten dette avvises en firmaadmin
      // fra å starte et kontrollpunkt ledelsen selv satte opp (L1.6).
      if (await erFirmaAdminForProsjekt(userId, faggruppe.projectId)) return;

      // Dokumentflyt-medlemskap som alternativ tilhørighet: er bruker medlem av en
      // flyt der DENNE faggruppen er eier-faggruppe, får de opprette på faggruppens
      // vegne. Gjenbruker hentBrukersFlytMedlemskap (eneste medlemskaps-kilde) og
      // det index-ede `dokumentflyt.faggruppeId` (schema @@index) — ingen faggruppe
      // legges i helperen (R2: index-only bevart).
      const flytIder = await hentBrukersFlytMedlemskap(userId, faggruppe.projectId);
      if (flytIder.length > 0) {
        const treff = await prisma.dokumentflyt.findFirst({
          where: { id: { in: flytIder }, faggruppeId },
          select: { id: true },
        });
        if (treff) return;
      }
    }

    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Du tilhører ikke denne faggruppen",
    });
  }
}

/**
 * Hent brukerens primær-org-id for tilgangsbeslutninger.
 *
 * Leser kun fra OrganizationMember. Forutsetter dagens 1:1-virkelighet
 * (én bruker = én org). O-4 introduserer eksplisitt primær-flagg når
 * multi-org støttes.
 *
 * @throws BAD_REQUEST hvis bruker har flere AKTIVE OrganizationMember-rader.
 * @returns organizationId, eller null hvis bruker er org-løs (f.eks. sitedoc_admin)
 *          ELLER deaktivert i alle sine firmaer.
 *
 * Status-filter (registreringsmodell fase 1, 2026-08-28): kun `status="aktiv"`
 * teller. Dette dekker HELE firma-nivå-medlemsveien på én linje — inkl. timeføring,
 * som går via `krevBrukersOrg` (en sluttet arbeider som fortsatt kan føre timer er
 * et lønnsproblem, ikke bare et innsynsproblem). Bonus: en person deaktivert i firma
 * A men aktiv i B løser seg nå rent til B i stedet for å kaste multi-org.
 */
export async function hentBrukersOrg(userId: string): Promise<string | null> {
  const members = await prisma.organizationMember.findMany({
    where: { userId, status: "aktiv" },
    select: { organizationId: true },
  });
  const [first, ...rest] = members;
  if (rest.length > 0) {
    // Multi-org ikke støttet ennå — O-4 vil introdusere primær-org
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Bruker tilhører flere firmaer — kontakt support",
    });
  }
  return first?.organizationId ?? null;
}

/**
 * Som hentBrukersOrg, men kaster FORBIDDEN hvis bruker er org-løs.
 * Brukes på routes som krever firmatilhørighet (alle firma-skopede queries).
 */
export async function krevBrukersOrg(userId: string): Promise<string> {
  const orgId = await hentBrukersOrg(userId);
  if (!orgId) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Ingen organisasjon tilknyttet",
    });
  }
  return orgId;
}

/**
 * Løs orgId for en read-only route. Hvis inputOrgId er gitt:
 *   - sitedoc_admin: returner inputOrgId (cross-tenant tilgang)
 *   - andre: returner inputOrgId KUN hvis bruker tilhører den orgen
 * Hvis inputOrgId mangler: returner brukerens egen org (FORBIDDEN hvis org-løs).
 */
export async function resolverOrgFraInput(
  userId: string,
  inputOrgId?: string,
): Promise<string> {
  if (inputOrgId) {
    const bruker = await prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });
    if (bruker?.role === "sitedoc_admin") return inputOrgId;
    const brukersOrg = await hentBrukersOrg(userId);
    if (brukersOrg === inputOrgId) return inputOrgId;
    throw new TRPCError({ code: "FORBIDDEN", message: "Ikke ditt firma" });
  }
  return krevBrukersOrg(userId);
}

/**
 * Løs firma for EGEN timeføring (skriving) og krev at brukeren er aktivt ansatt der.
 *
 * Kenneth-vedtak 2026-10-09 (2): «timer kan bare føres av ansatte». Dette OVERSTYRER
 * admin-unntaket i `resolverOrgFraInput` for EGNE timer-skrivinger: en sitedoc_admin/
 * company_admin som ikke har et aktivt `OrganizationMember` i det valgte firmaet kan
 * IKKE føre egne timer der (admin-roller beholder lesing + attestering separat).
 *
 * `inputOrgId` (valgt/innlogget firma) brukes når oppgitt — ingen admin-bypass. Utelatt
 * (eldre mobilklient) faller tilbake til brukerens egen org (`krevBrukersOrg`, som alt
 * filtrerer `status="aktiv"`). Deretter kreves aktivt medlemskap i det løste firmaet,
 * ellers lesbar FORBIDDEN (firmanavn interpolert; server har ingen i18n — klienten viser
 * egen oversatt tekst og speiler denne).
 */
export async function resolverOrgForEgenTimeføring(
  userId: string,
  inputOrgId?: string,
): Promise<string> {
  const orgId = inputOrgId ?? (await krevBrukersOrg(userId));
  await verifiserAnsattIFirma(userId, orgId);
  return orgId;
}

/**
 * Kaster lesbar FORBIDDEN hvis brukeren ikke er aktivt ansatt (`OrganizationMember`
 * med `status="aktiv"`) i firmaet. Brukt av egen-timeføring (se
 * `resolverOrgForEgenTimeføring` + eier-stien i `hentEgenDagsseddel`). Henter firmanavn
 * kun på feil-stien for en forståelig melding.
 */
export async function erAnsattIFirma(
  userId: string,
  organizationId: string,
): Promise<boolean> {
  const member = await prisma.organizationMember.findUnique({
    where: { userId_organizationId: { userId, organizationId } },
    select: { status: true },
  });
  return member?.status === "aktiv";
}

/**
 * Prosjektets eierfirma (`primaryOrganizationId`) når brukeren er AKTIV ansatt der, ellers
 * `null`. Deltakerfirma (ProjectOrganization) teller ikke. Brukt av vare-tilgangen
 * (FIRMAADMIN-TILGANG D): samme prosjektsett som timer for eierfirmaets ansatte.
 */
export async function aktivAnsattIEierfirma(
  userId: string,
  projectId: string,
): Promise<string | null> {
  const prosjekt = await prisma.project.findUnique({
    where: { id: projectId },
    select: { primaryOrganizationId: true },
  });
  const eierOrg = prosjekt?.primaryOrganizationId;
  if (!eierOrg) return null;
  return (await erAnsattIFirma(userId, eierOrg)) ? eierOrg : null;
}

export async function verifiserAnsattIFirma(
  userId: string,
  organizationId: string,
): Promise<void> {
  if (await erAnsattIFirma(userId, organizationId)) return;
  const org = await prisma.organization.findUnique({
    where: { id: organizationId },
    select: { name: true },
  });
  throw new TRPCError({
    code: "FORBIDDEN",
    message: `Du er ikke registrert som ansatt i ${org?.name ?? "firmaet"}. Timer kan bare føres av ansatte. Firmaadmin legger deg til under Firma → Ansatte.`,
  });
}

/**
 * Intern hjelper for firma-admin-rettighet.
 * Leser fra OrganizationMember.firmaRoller — OG status.
 *
 * Status-gaten (kopiklasse-lukking 2026-09-08): en DEAKTIVERT ansettelse mister
 * firma-admin-rettigheter. Dette er den ENESTE kilden for firma-admin: både
 * `autoriserAdminForFirma` (:725 → alle firma-admin-ruter: lønnsart, eksport,
 * onboarding m.m.) og `erFirmaAdminForProsjekt` (:337 → prosjekt-bypass) går hit.
 * Registreringsmodell fase 1 (2026-08-28) la status-sjekk i de 11 prosjekt-portene
 * (`krevAktivAnsettelse`) og i `hentBrukersOrg` (:256), men de firma-admin-SPESIFIKKE
 * rutene gater direkte hit og leste tidligere kun `firmaRoller` — hullet fra BACKLOG.
 *
 * `krevAktivAnsettelse` (:24) passer IKKE her: den er prosjekt-skopet (resolver
 * eier-firma via `Project.primaryOrganizationId`), mens firma-admin-rutene kun har
 * `organizationId`. Vi gjenbruker i stedet samme status-FAKTA (`status !== "deaktivert"`)
 * som `hentBrukersOrg` allerede leser — på raden `erFirmaAdmin` uansett henter.
 *
 * AKTIV admin (status "aktiv") er UENDRET — den avgjørende gaten.
 */
export async function erFirmaAdmin(
  userId: string,
  organizationId: string,
): Promise<boolean> {
  const member = await prisma.organizationMember.findUnique({
    where: { userId_organizationId: { userId, organizationId } },
    select: { firmaRoller: true, status: true },
  });
  if (!member || member.status === "deaktivert") return false;
  return member.firmaRoller.includes("firma_admin");
}

/**
 * Org-ID-ene der brukeren er aktiv `firma_admin` (FIRMAADMIN-TILGANG A, Kenneth 2026-11-25:
 * «Silje må som firma admin ha full tilgang på alle firmaets prosjekter»). Samme regel som
 * `erFirmaAdmin` — deaktivert ansettelse gir ingen. Prosjektlistene (`prosjekt.hentAlle`,
 * `hentSistBrukte`) slipper inn prosjekter disse firmaene EIER (`primaryOrganizationId`), aldri
 * prosjekter firmaet bare deltar i — samme grense som `erFirmaAdminForProsjekt`.
 */
export async function hentFirmaAdminOrgIder(userId: string): Promise<string[]> {
  const rader = await prisma.organizationMember.findMany({
    where: { userId, status: { not: "deaktivert" }, firmaRoller: { has: "firma_admin" } },
    select: { organizationId: true },
  });
  return rader.map((r) => r.organizationId);
}

/**
 * Kan bruker opprette prosjekter for organisasjonen?
 *
 * Delegerbar rett (Kenneth-vedtak 2026-09-10): `firma_admin` ELLER
 * `prosjekt_oppretter` i `firmaRoller`. Stilling (`ansattRolle`) gir IKKE retten —
 * stilling er HR-data, rettighet er `firmaRoller`. Deaktivert medlem nektes.
 * `sitedoc_admin` sjekkes separat av kallerne (bypass uavhengig av org-medlemskap).
 *
 * Søsken av `erFirmaAdmin` — samme OrganizationMember-oppslag, bredere rollesett.
 */
export async function kanOppretteProsjekt(
  userId: string,
  organizationId: string,
): Promise<boolean> {
  const member = await prisma.organizationMember.findUnique({
    where: { userId_organizationId: { userId, organizationId } },
    select: { firmaRoller: true, status: true },
  });
  if (!member || member.status === "deaktivert") return false;
  return (
    member.firmaRoller.includes("firma_admin") ||
    member.firmaRoller.includes("prosjekt_oppretter")
  );
}

/**
 * Er bruker firma-admin i prosjektets EIERFIRMA (`Project.primaryOrganizationId`)?
 *
 * Firmagrense punkt 2 (A) (Kenneth 2026-11-03, «Ja, alle»): bypassen gjelder bare
 * eierfirmaet. En `ProjectOrganization`-rad for et deltakerfirma gir ingen admin-rett —
 * firma-admin der får tilgang som vanlig medlem (medlemsrad, grupper, mappetilgang).
 * Prosjekt uten eier (`null`) gir aldri bypass.
 *
 * Delt bypass-predikat (fabel-presedens 2026-08-15: ett felles bypass-sett for
 * alle porter). Erstatter den identiske `projectOrganization`-løkken som lå
 * kopiert på fem steder — `verifiserFaggruppeTilhorighet`, `verifiserAdmin`,
 * `verifiserProsjektmedlem`, admin-status-oppslaget og tillatelses-oppslaget.
 *
 * BEVISST et boolsk predikat, ikke en «gjør-handlingen»-funksjon: de fem kallerne
 * gjør ULIKT ved treff (return void · return `{erAdmin:true}` · return
 * permission-Set) og noen har egen etterlogikk. Predikatet svarer kun på det ene
 * identiske spørsmålet; kalleren beholder sin handling. Ny port skal arve DETTE,
 * ikke gjenoppfinne løkken.
 */
export async function erFirmaAdminForProsjekt(
  userId: string,
  projectId: string,
): Promise<boolean> {
  const prosjekt = await prisma.project.findUnique({
    where: { id: projectId },
    select: { primaryOrganizationId: true },
  });
  if (!prosjekt?.primaryOrganizationId) return false;
  return erFirmaAdmin(userId, prosjekt.primaryOrganizationId);
}

/**
 * Sjekk om bruker har HMS-tilgang på firma-nivå.
 * Returnerer true for: sitedoc_admin eller aktiv ansatt med hms_ansvarlig på orgId.
 *
 * Brukes for firma-nivå HMS-dashbord: lese på tvers av firma-prosjekter,
 * inkl. private dokumenter, og behandle direkte fra firma-rad.
 *
 * MERK: firma_admin arver IKKE HMS-tilgang (Kenneth-vedtak 2026-09-10) — firma-HMS
 * krever eksplisitt `hms_ansvarlig`-rolle. En firmaadmin som skal se HMS-flyten
 * setter seg selv som `hms_ansvarlig`. Se BACKLOG.md.
 *
 * Trinn 1 av firma-HMS-dashboard (2026-05-29).
 */
export async function harFirmaHmsTilgang(
  userId: string,
  organizationId: string,
): Promise<boolean> {
  // sitedoc_admin → ja
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true },
  });
  if (user?.role === "sitedoc_admin") return true;

  // hms_ansvarlig på orgId → ja (firma_admin arver IKKE, se docstring).
  // Deaktivert ansatt → nei, selv om rollen står igjen (Kenneth 2026-11-05, ordre (9)).
  const member = await prisma.organizationMember.findUnique({
    where: { userId_organizationId: { userId, organizationId } },
    select: { firmaRoller: true, status: true },
  });
  if (!member || member.status === "deaktivert") return false;
  return member.firmaRoller.includes("hms_ansvarlig");
}

/**
 * HMS-behandler = medlem av prosjektets HMS-gruppe (`systemNokkel: "hms"`) ∪ firma-`hms_ansvarlig`.
 * Det er de som står som behandlere i HMS-flyt-kortet (HmsFlytKort.tsx).
 *
 * H3 (Kenneth HF2 ja, 2026-11-23; hms-domenemodell.md § HMS-flyt regel 3): prosjektadmin er
 * IKKE behandler i kraft av rollen, og en gruppe med «hms» i `domains` gjør det heller ikke
 * («Prosjektadministratorer» har det, `types/index.ts` STANDARD_PROJECT_GROUPS). Prosjektadmin
 * blir behandler med «Meld meg inn» (gruppe.meldMegInn), som legger dem i HMS-gruppa.
 *
 * Delt kilde for privat-lesefilteret (`byggHmsSynlighetsFilter` i hms.ts) og
 * HMS-handlingsguarden (`verifiserHmsHandling`). Én definisjon — aldri duplisert
 * (dedikert HMS-løp, D2).
 *
 * MERK: sitedoc_admin dekkes ikke eksplisitt her — kallerne håndterer den som
 * egen bypass før dette kallet. `harFirmaHmsTilgang` returnerer riktignok true
 * for sitedoc_admin på firma-bundne prosjekter, men det er en ufarlig delmengde.
 */
export async function erHmsAdmin(
  userId: string,
  projectId: string,
): Promise<boolean> {
  const medlem = await prisma.projectMember.findFirst({
    where: aktivtProsjektmedlemWhere(userId, projectId),
    select: {
      groupMemberships: {
        where: { ...aktivtMedlemWhere, group: { systemNokkel: HMS_SYSTEMNOKKEL } },
        select: { id: true },
      },
    },
  });

  if (medlem && medlem.groupMemberships.length > 0) return true;

  // Firma-HMS-tilgang: bruker med "hms_ansvarlig" i firmaRoller på prosjektets
  // firma behandler alle HMS-dokumenter. Standalone-prosjekter
  // (primaryOrganizationId = null) er upåvirket — kun firma-bundne dekkes.
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { primaryOrganizationId: true },
  });
  if (project?.primaryOrganizationId) {
    return harFirmaHmsTilgang(userId, project.primaryOrganizationId);
  }
  return false;
}

/** Handlinger i det dedikerte HMS-løpet (D2 + Spor 2 «Returner til melder» / «Send inn»). */
export type HmsHandling = "tilfoyInformasjon" | "sendInn" | "besvar" | "lukk" | "gjenapne" | "returner";

/**
 * HMS-egen autorisasjonsguard (tilstand × handling × hvem) — dedikert HMS-løp,
 * D2. Egen guard ved siden av flytens posisjons-baserte autorisasjon
 * (`verifiserRetningsrett`), ikke delt med den. sitedoc_admin bypasser.
 *
 * | Handling         | Hvem      | Tilstand                  |
 * |------------------|-----------|---------------------------|
 * | sendInn          | melder    | draft · responded         |
 * | tilfoyInformasjon| oppretter | sent · received · responded|
 * | besvar           | HMS-admin | sent · received · responded|
 * | lukk             | HMS-admin | received · responded      |
 * | returner         | HMS-admin | received                  |
 * | gjenapne         | HMS-admin | closed                    |
 *
 * `sendInn` (Spor 2 / 5a) = melder sender eget utkast (draft → received) ELLER
 * sender tilbake etter Returner (responded → received). Begge tilstander ⇒ ballen
 * ligger hos melder-leddet (Ledd 1). Melder-eid, ikke HMS-admin.
 *
 * `received` = «Hos behandler» (sendt, ball hos HMS-leddet — Q1-kollapsen av
 * sent/in_progress). Førsteklasses HMS-tilstand: behandler handler nettopp her,
 * og melder kan legge til tillegg mens saken ligger hos behandler (5b).
 *
 * Kaster FORBIDDEN (feil hvem) eller BAD_REQUEST (feil tilstand) ellers.
 */
export async function verifiserHmsHandling(
  userId: string,
  sjekkliste: { bestillerUserId: string | null; status: string; projectId: string },
  handling: HmsHandling,
): Promise<void> {
  const bruker = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true },
  });
  if (bruker?.role === "sitedoc_admin") return;

  const { bestillerUserId, status, projectId } = sjekkliste;

  await krevAktivAnsettelse(userId, projectId);
  await verifiserProsjektIkkeFrosset(userId, projectId);

  const erÅpenBehandling = status === "sent" || status === "received" || status === "responded";

  // L2: melderens handlinger krever aktivt prosjektmedlemskap (firma-admin uten rad slipper
  // som før). Lesing av egen melding er uberørt — den følger melder-prinsippet i hms.ts.
  // Behandler-handlingene under går via erHmsAdmin, som selv slår opp aktivt medlem.
  if (
    (handling === "tilfoyInformasjon" || handling === "sendInn") &&
    !(await hentAktivtProsjektmedlem(userId, projectId)) &&
    !(await erFirmaAdminForProsjekt(userId, projectId))
  ) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Du er ikke lenger medlem av dette prosjektet",
    });
  }

  if (handling === "tilfoyInformasjon") {
    if (bestillerUserId === userId && erÅpenBehandling) {
      return;
    }
    if (bestillerUserId !== userId) {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: "Kun oppretteren kan tilføye informasjon til HMS-saken",
      });
    }
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `Kan ikke tilføye informasjon i tilstanden «${status}»`,
    });
  }

  if (handling === "sendInn") {
    // Melder sender inn eget utkast (draft) eller sender tilbake etter Returner
    // (responded). Begge ⇒ ballen ligger hos melder-leddet (Ledd 1) → received.
    if (bestillerUserId === userId && (status === "draft" || status === "responded")) {
      return;
    }
    if (bestillerUserId !== userId) {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: "Kun melderen kan sende inn HMS-saken",
      });
    }
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `Kan ikke sende inn HMS-saken i tilstanden «${status}»`,
    });
  }

  // besvar / lukk / returner / gjenapne krever HMS-admin
  const admin = await erHmsAdmin(userId, projectId);
  if (!admin) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Kun HMS-ansvarlig kan behandle HMS-saker",
    });
  }

  const tillatt =
    (handling === "besvar" && erÅpenBehandling) ||
    (handling === "lukk" && (status === "received" || status === "responded")) ||
    (handling === "returner" && status === "received") ||
    (handling === "gjenapne" && status === "closed");

  if (!tillatt) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `HMS-handlingen «${handling}» er ikke tillatt i tilstanden «${status}»`,
    });
  }
}

/**
 * Verifiser at bruker er admin i prosjektet.
 * company_admin med riktig org arver admin-rettigheter uten ProjectMember-rad.
 */
export async function verifiserAdmin(
  userId: string,
  projectId: string,
): Promise<void> {
  // sitedoc_admin har alltid tilgang
  const bruker = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
  if (bruker?.role === "sitedoc_admin") return;

  await krevAktivAnsettelse(userId, projectId);
  await verifiserProsjektIkkeFrosset(userId, projectId);

  const medlem = await prisma.projectMember.findFirst({
    where: aktivtProsjektmedlemWhere(userId, projectId),
  });

  if (medlem?.role === "admin") return;

  // O-3a: firma-admin-fallback (delt bypass-predikat, fabel-presedens)
  if (await erFirmaAdminForProsjekt(userId, projectId)) return;

  throw new TRPCError({
    code: "FORBIDDEN",
    message: "Kun administratorer kan utføre denne handlingen",
  });
}

/**
 * Tilgangsvakt for dataeksport (fase 1, 2026-08-11).
 *
 * Ett sted for eksport-tilgang, bevisst: abonnements-sporet skal senere kunne
 * stramme dette videre i den 3-mnd «halen» etter oppsigelse UTEN å røre
 * eksportkoden — legg det vilkåret HER, ikke spredt i routeren.
 *
 * FIRMA-ADMIN-ONLY (Kenneth-vedtak 2026-09-06): arkivet inneholder HELE prosjektets
 * timer, utlegg og kvitteringer — det er firmadata, ikke prosjektdata. Kun
 * `company_admin` med riktig org (via `erFirmaAdminForProsjekt`) + `sitedoc_admin`.
 * Bevisst IKKE `verifiserAdmin` — den slipper prosjektadmin (`ProjectMember.role
 * ="admin"`) inn, og en enkelt-prosjekt-admin skal ikke kunne dra ut firmadata.
 * Kalt fra alle tre eksport-prosedyrene (eneste kaller) — én kropp, UI speiler den.
 */
export async function verifiserKanEksportere(
  userId: string,
  projectId: string,
): Promise<void> {
  const bruker = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true },
  });
  if (bruker?.role === "sitedoc_admin") return;
  if (await erFirmaAdminForProsjekt(userId, projectId)) return;
  throw new TRPCError({
    code: "FORBIDDEN",
    message: "Kun firma-administratorer kan eksportere prosjektdata.",
  });
}

/**
 * Verifiser at bruker er medlem av prosjektet.
 * company_admin med riktig org arver tilgang uten ProjectMember-rad.
 */
export async function verifiserProsjektmedlem(
  userId: string,
  projectId: string,
): Promise<void> {
  // sitedoc_admin har alltid tilgang
  const bruker = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
  if (bruker?.role === "sitedoc_admin") return;

  await krevAktivAnsettelse(userId, projectId);
  await verifiserProsjektIkkeFrosset(userId, projectId);

  const medlem = await prisma.projectMember.findFirst({
    where: aktivtProsjektmedlemWhere(userId, projectId),
  });

  if (medlem) return;

  // O-3a: firma-admin-fallback (delt bypass-predikat, fabel-presedens)
  if (await erFirmaAdminForProsjekt(userId, projectId)) return;

  // Fase 2 / T.10: interne prosjekter (type="internt") er firma-eide bærere for
  // ikke-prosjekt-tid. Alle firma-ansatte (OrganizationMember på prosjektets
  // primaryOrganizationId) når dem UTEN ProjectMember-rad. Smalt unntak: gjelder
  // KUN type="internt" + samme org — kunde-prosjekter er uberørt. Interne prosjekter
  // har ingen andre prosjektmoduler (vilkår 3), så praktisk eksponering er timer-flate.
  const prosjekt = await prisma.project.findUnique({
    where: { id: projectId },
    select: { type: true, primaryOrganizationId: true },
  });
  if (prosjekt?.type === "internt" && prosjekt.primaryOrganizationId) {
    const erAnsatt = await prisma.organizationMember.findUnique({
      where: {
        userId_organizationId: {
          userId,
          organizationId: prosjekt.primaryOrganizationId,
        },
      },
      select: { id: true },
    });
    if (erAnsatt) return;
  }

  throw new TRPCError({
    code: "FORBIDDEN",
    message: "Du er ikke medlem av dette prosjektet",
  });
}

/**
 * Prisma-where for «prosjektet tilhører firmaet» — DELT firma-grense-regel for timer.
 *
 * Firma-grense på rad-nivå (ikke prosjekt-medlemskap, jf. G1 firma-nivå-tilgang): et firma
 * kan føre timer mot ethvert prosjekt det har en relasjon til. "Tilhører" = unionen av:
 *   - EIER:   primaryOrganizationId == orgId (dekker også LEGACY eide prosjekter som mangler
 *             ProjectOrganization-rad — opprettet før auto-koblingen, jf. admin.ts-bugfix)
 *   - DELTAR: ProjectOrganization-kobling (dekker underentreprenør på annet firmas prosjekt)
 *
 * 🔴 Dette er ÉN regel med to lesere: `verifiserProsjekterTilhørerFirma` (skrive-vakt) og
 * `prosjekt.hentForTimer` (prosjektvelgeren). De MÅ dele den — divergens (feltfunn 2026-10-09:
 * lista bygget på medlemskap, skrivingen på firmatilhørighet) lot velgeren tilby «UNN -
 * prosjekter» som skrivingen så avviste med teknisk feilmelding.
 */
export function prosjektTilhørerFirmaWhere(
  organizationId: string,
): Prisma.ProjectWhereInput {
  return {
    OR: [
      { primaryOrganizationId: organizationId },
      { projectOrganizations: { some: { organizationId } } },
    ],
  };
}

/**
 * Verifiser at alle oppgitte prosjekter tilhører firmaet (firma-grense på rad-nivå for
 * timer-modulen — `SheetTimer.projectId` er svak FK til Project i kjerne-DB).
 *
 * Bruker `prosjektTilhørerFirmaWhere` (eier ∪ kobling), samme regel som prosjektvelgeren.
 * Kaster FORBIDDEN hvis ett eller flere projectId verken er eid av eller koblet til orgId;
 * feilmeldingen navngir de avviste prosjektene (lesbar — vises i praksis ikke lenger fordi
 * velgeren filtrerer med samme regel). Tom liste = no-op.
 */
export async function verifiserProsjekterTilhørerFirma(
  projectIds: string[],
  organizationId: string,
): Promise<void> {
  const unike = Array.from(new Set(projectIds));
  if (unike.length === 0) return;

  const gyldige = await prisma.project.findMany({
    where: { id: { in: unike }, ...prosjektTilhørerFirmaWhere(organizationId) },
    select: { id: true },
  });
  const gyldigeIder = new Set<string>(gyldige.map((p) => p.id));
  const ugyldigeIder = unike.filter((pid) => !gyldigeIder.has(pid));
  if (ugyldigeIder.length === 0) return;

  // Hent navn på de avviste for en lesbar melding (UUID alene sier ingenting til brukeren).
  const avviste = await prisma.project.findMany({
    where: { id: { in: ugyldigeIder } },
    select: { id: true, name: true },
  });
  const navn = ugyldigeIder.map(
    (id) => `«${avviste.find((p) => p.id === id)?.name ?? id}»`,
  );
  const liste = navn.join(", ");
  throw new TRPCError({
    code: "FORBIDDEN",
    message:
      navn.length === 1
        ? `Prosjektet ${liste} tilhører ikke firmaet ditt`
        : `Prosjektene ${liste} tilhører ikke firmaet ditt`,
  });
}

/**
 * Runde 24 steg 8 — Kenneth 2026-12-01 «Anbefaling (A)»: «regelen gjelder når arbeideren fører sine
 * egne timer, i alle veier på web. Arbeideren får velge prosjekter der hen er medlem, pluss interne
 * prosjekter i eget firma. Lista og lagringen bruker samme regel, så velgeren aldri tilbyr noe
 * lagringen avviser. Attestanten og firmaadmin beholder firmalista.»
 *
 * ÉN regel med to lesere: `prosjekt.hentForTimer` (lista) og `verifiserArbeiderProsjekter`
 * (skrivevakten). Innenfor firmaregelen (`prosjektTilhørerFirmaWhere`): aktivt prosjektmedlem,
 * eller internt prosjekt (`type="internt"`) eid av firmaet.
 */
export function arbeiderProsjektWhere(userId: string, organizationId: string): Prisma.ProjectWhereInput {
  return {
    AND: [
      prosjektTilhørerFirmaWhere(organizationId),
      {
        OR: [
          { members: { some: { userId, ...aktivtMedlemWhere } } },
          { type: "internt", primaryOrganizationId: organizationId },
        ],
      },
    ],
  };
}

/**
 * Skrivevakten for arbeiderregelen (`arbeiderProsjektWhere`). Gjelder bare når den innloggede fører
 * egne timer (`innloggetId === eierId`) og ikke er firmaadmin i firmaet; attestant og firmaadmin
 * beholder firmaregelen (`verifiserProsjekterTilhørerFirma`, G1) — veien er da uendret. Kaster
 * FORBIDDEN med prosjektnavnet. Tom liste = no-op.
 */
export async function verifiserArbeiderProsjekter(
  innloggetId: string,
  eierId: string | null | undefined,
  projectIds: readonly (string | null | undefined)[],
  organizationId: string,
): Promise<void> {
  if (!eierId || innloggetId !== eierId) return;
  const unike = Array.from(new Set(projectIds.filter((id): id is string => !!id)));
  if (unike.length === 0) return;
  if (await erFirmaAdmin(innloggetId, organizationId)) return;
  const gyldige = await prisma.project.findMany({
    where: { id: { in: unike }, ...arbeiderProsjektWhere(innloggetId, organizationId) },
    select: { id: true },
  });
  const ok = new Set(gyldige.map((p) => p.id));
  const avviste = unike.filter((id) => !ok.has(id));
  if (avviste.length === 0) return;
  const navn = await prisma.project.findMany({ where: { id: { in: avviste } }, select: { id: true, name: true } });
  const liste = avviste.map((id) => `«${navn.find((p) => p.id === id)?.name ?? id}»`).join(", ");
  throw new TRPCError({ code: "FORBIDDEN", message: `Du er ikke medlem av prosjektet ${liste}` });
}

/**
 * Verifiser at bruker tilhører den angitte organisasjonen.
 * Brukes for org-admin-sider (/org/innstillinger).
 *
 * `sitedoc_admin` slipper gjennom uten medlemskap, som i `autoriserAdminForFirma`:
 * har en sitedoc_admin valgt et firma, opptrer den som firmaadmin for det firmaet
 * (Kenneth 2026-11-14, sikkerhet.md § 8o).
 */
export async function verifiserOrganisasjonTilgang(
  userId: string,
  organisationId: string,
): Promise<void> {
  const bruker = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true },
  });
  if (bruker?.role === "sitedoc_admin") return;

  const member = await prisma.organizationMember.findUnique({
    where: { userId_organizationId: { userId, organizationId: organisationId } },
    select: { id: true },
  });
  if (!member) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Bruker tilhører ikke denne organisasjonen",
    });
  }
}

/**
 * Autoriser at brukeren kan administrere det angitte firmaet.
 *
 * Tilgangsregler:
 *   - sitedoc_admin     → tilgang til ALLE firmaer (system-rolle)
 *   - firma_admin       → tilgang KUN til eget firma (via OrganizationMember.firmaRoller)
 *   - alle andre roller → FORBIDDEN
 *
 * Brukes på firma-admin-ruter der sitedoc_admin må kunne jobbe i kundens kontekst
 * (Steg 1b — Firma-kontekst Lag 1+2+3 per docs/claude/domene-arbeidsflyt.md).
 *
 * Forskjell fra `verifiserOrganisasjonTilgang`:
 *   - Denne tillater sitedoc_admin uten matchende org
 *   - Denne krever admin-rolle (ikke bare medlemskap)
 */
export async function autoriserAdminForFirma(
  userId: string,
  organizationId: string,
): Promise<void> {
  const bruker = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true },
  });

  if (!bruker) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Ukjent bruker" });
  }

  // sitedoc_admin har alltid tilgang (system-rolle, forblir på User)
  if (bruker.role === "sitedoc_admin") return;

  if (await erFirmaAdmin(userId, organizationId)) return;

  throw new TRPCError({
    code: "FORBIDDEN",
    message: "Krever firmaadmin-rettighet for det angitte firmaet",
  });
}

/**
 * Krev at en organisasjon er et reelt kunde-firma (erKunde=true).
 * Brukes på operasjoner som kun gir mening for kundefirmaer som faktisk
 * bruker SiteDoc — ikke skall-firma som kun er part i dokumentflyten
 * (f.eks. byggherre, underentreprenør uten SiteDoc-konto).
 */
export async function krevErKundeFirma(organizationId: string): Promise<void> {
  const org = await prisma.organization.findUnique({
    where: { id: organizationId },
    select: { erKunde: true },
  });
  if (!org) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Firma finnes ikke" });
  }
  if (!org.erKunde) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Operasjonen krever et reelt kunde-firma",
    });
  }
}

/**
 * Verifiser at bruker er admin ELLER firmaansvarlig i prosjektet.
 * Returnerer { erAdmin: true } for admin-brukere, { erAdmin: false } for firmaansvarlige.
 * Kaster FORBIDDEN for vanlige medlemmer.
 */
/**
 * Bestem prosjekt-rollenivå UTEN å kaste på «verken admin eller firmaansvarlig».
 *
 * Ansettelses-/frysevaktene kaster fortsatt (de skal ALLTID blokkere). Skilt ut fra
 * `verifiserAdminEllerFirmaansvarlig` slik at en ren gruppeansvarlig (som verken er
 * admin eller firmaansvarlig) kan slippe gjennom porten i `medlem.registrer` og
 * `gruppe.fjernMedlem` — der en per-gruppe-rett avgjør, ikke prosjekt-rollen.
 */
export async function hentProsjektRolleNivaa(
  userId: string,
  projectId: string,
): Promise<{ erAdmin: boolean; erFirmaansvarlig: boolean }> {
  const bruker = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true },
  });

  if (bruker?.role === "sitedoc_admin") return { erAdmin: true, erFirmaansvarlig: false };

  await krevAktivAnsettelse(userId, projectId);
  await verifiserProsjektIkkeFrosset(userId, projectId);

  const medlem = await prisma.projectMember.findFirst({
    where: aktivtProsjektmedlemWhere(userId, projectId),
  });

  if (medlem?.role === "admin") return { erAdmin: true, erFirmaansvarlig: false };

  // O-3a: firma-admin (delt bypass-predikat, fabel-presedens) → admin
  if (await erFirmaAdminForProsjekt(userId, projectId)) return { erAdmin: true, erFirmaansvarlig: false };

  return { erAdmin: false, erFirmaansvarlig: !!medlem?.erFirmaansvarlig };
}

export async function verifiserAdminEllerFirmaansvarlig(
  userId: string,
  projectId: string,
): Promise<{ erAdmin: boolean }> {
  const { erAdmin, erFirmaansvarlig } = await hentProsjektRolleNivaa(userId, projectId);
  if (erAdmin || erFirmaansvarlig) return { erAdmin };
  throw new TRPCError({
    code: "FORBIDDEN",
    message: "Krever administrator- eller firmaansvarlig-rettighet",
  });
}

/**
 * Er brukeren gruppeansvarlig for DENNE gruppen? (`ProjectGroupMember.isAdmin`)
 *
 * Per-gruppe-rett (Kenneth-vedtak 2026-09-10): en gruppeansvarlig vedlikeholder
 * medlemmene i sin egen gruppe. Rent boolsk predikat (som `erFirmaAdmin`) — kalleren
 * kjører ansettelses-/frysevaktene (typisk via `hentProsjektRolleNivaa` i samme port).
 */
export async function erGruppeansvarlig(
  userId: string,
  projectId: string,
  groupId: string,
): Promise<boolean> {
  const medlem = await prisma.projectMember.findFirst({
    where: aktivtProsjektmedlemWhere(userId, projectId),
    select: { id: true },
  });
  if (!medlem) return false;
  const gm = await prisma.projectGroupMember.findFirst({
    where: { groupId, projectMemberId: medlem.id, isAdmin: true, ...aktivtMedlemWhere },
    select: { id: true },
  });
  return !!gm;
}

/**
 * Verifiser at bruker har tilgang til et dokument (sjekkliste/oppgave).
 * Admin ser alt. Vanlige brukere ser kun dokumenter der egen faggruppe er oppretter/svarer,
 * eller via fagområde-tilgang fra brukergrupper.
 */
export async function verifiserDokumentTilgang(
  userId: string,
  projectId: string,
  bestillerFaggruppeId: string | null,
  utforerFaggruppeId: string | null,
  templateDomain?: string | null,
  dokumentId?: string,
  dokumentType?: "task" | "checklist",
  templateHmsSynlighet?: string | null,
): Promise<void> {
  // Datahenting (Prisma) her; beslutningen tas av den rene funksjonen
  // `avgjorDokumentTilgang` (@sitedoc/shared) — samme grener, uendret rekkefølge
  // og semantikk (spor 2-ekstraksjon 2026-07-20). Matrisen i
  // packages/shared/src/utils/tilgangsmatrise.test.ts håndhever oppførselen.
  //
  // sitedoc_admin ser alt — early return bevart så admin ikke utløser medlem-
  // oppslaget (admin har ikke nødvendigvis en ProjectMember-rad).
  const bruker = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
  if (bruker?.role === "sitedoc_admin") return;

  await krevAktivAnsettelse(userId, projectId);
  await verifiserProsjektIkkeFrosset(userId, projectId);

  const medlem = await prisma.projectMember.findFirst({
    where: aktivtProsjektmedlemWhere(userId, projectId),
    include: {
      faggruppeKoblinger: { where: aktivtMedlemWhere, select: { faggruppeId: true } },
      groupMemberships: {
        where: aktivtMedlemWhere,
        include: {
          group: {
            include: {
              groupFaggrupper: { select: { faggruppeId: true } },
            },
          },
        },
      },
    },
  });

  // FIRMAADMIN-TILGANG B (Kenneth 2026-11-25): firmaadmin i prosjektets EIERFIRMA har
  // prosjektadmin-grenen også uten medlemsrad. Deltakerfirma gir det ikke.
  const erFirmaAdminEier = medlem?.role === "admin" ? false : await erFirmaAdminForProsjekt(userId, projectId);

  // Ikke medlem (og ikke firmaadmin i eierfirmaet) — data-eksistens-guard bevart inline.
  if (!medlem && !erFirmaAdminEier) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Du er ikke medlem av dette prosjektet",
    });
  }

  // H3 (Kenneth HF2 ja, 2026-11-23): private HMS-saker leses bare av HMS-behandleren
  // (`erHmsAdmin`), melderen og mottakeren — ikke av prosjektadmin i kraft av rollen. Synligheten
  // slås opp fra malen når kalleren ikke sendte den, så en åpen SJA ikke regnes som privat.
  // `templateHmsSynlighet` sendes uendret videre: den styrer «hms-apen»-grenen som før.
  let hmsPrivat = false;
  if (templateDomain === "hms") {
    let synlighet = templateHmsSynlighet ?? null;
    if (templateHmsSynlighet === undefined && dokumentId && dokumentType) {
      const mal = dokumentType === "task"
        ? await prisma.task.findUnique({ where: { id: dokumentId }, select: { template: { select: { hmsSynlighet: true } } } })
        : await prisma.checklist.findUnique({ where: { id: dokumentId }, select: { template: { select: { hmsSynlighet: true } } } });
      synlighet = mal?.template?.hmsSynlighet ?? null;
    }
    hmsPrivat = synlighet !== "apen";
  }

  // Godkjenning (§ 3.3): er dokumentet en godkjenningssak? Malens domene slås opp når kalleren
  // ikke sendte det (flere kallere gjør ikke det), så sperren ikke avhenger av kallestedet.
  // Bare godkjenningen bruker oppslaget; HMS-grenene over leser kallerens verdi som før.
  let godkjenningDomain = templateDomain ?? null;
  if (godkjenningDomain === null && dokumentId && dokumentType === "task") {
    const t = await prisma.task.findUnique({
      where: { id: dokumentId },
      select: { template: { select: { domain: true } } },
    });
    godkjenningDomain = t?.template?.domain ?? null;
  }
  const erGodkjenning = godkjenningDomain === "godkjenning";
  const erAdminGren = medlem?.role === "admin" || erFirmaAdminEier;
  const adminSerAlle = erGodkjenning && erAdminGren ? await adminSerAlleGodkjenninger(projectId) : false;

  // Prosjektadmin (og firmaadmin i eierfirmaet) ser alt annet — early return bevart så de
  // ikke utløser dokumentpart-/firma-/flyt-oppslagene under. Godkjenningssak: bare når
  // firmaets innstilling er på (§ 2.5); ellers avgjøres den som for et vanlig medlem.
  if (erAdminGren && !hmsPrivat && (!erGodkjenning || adminSerAlle)) return;

  const erHmsBehandler = hmsPrivat ? await erHmsAdmin(userId, projectId) : false;

  // Last dokumentpartene én gang — brukes av firmaansvarlig-, innsender- og
  // flyt-grenen i beslutningsfunksjonen.
  let dokumentParter:
    | { bestillerUserId: string | null; recipientUserId: string | null; dokumentflytId: string | null }
    | null = null;
  if (dokumentId && dokumentType) {
    dokumentParter = dokumentType === "task"
      ? await prisma.task.findUnique({
          where: { id: dokumentId },
          select: { bestillerUserId: true, recipientUserId: true, dokumentflytId: true },
        })
      : await prisma.checklist.findUnique({
          where: { id: dokumentId },
          select: { bestillerUserId: true, recipientUserId: true, dokumentflytId: true },
        });
  }

  const direkteFaggruppeIder = medlem?.faggruppeKoblinger.map((e) => e.faggruppeId) ?? [];

  // Firmaansvarlig-oppslag: firmaets brukere + evt. transfer-avsender-treff.
  // Gate uendret (erFirmaansvarlig && dokument && org). MERK: transfer-spørringen
  // kjøres nå ubetinget innenfor gaten — den gamle kortslutningen (hopp over
  // transfer-oppslag når en firma-part allerede matchet) er droppet, fordi
  // gjeninnføring av den ville krevd å kopiere part-beslutningen inn i data-laget
  // (drift-farlig). Utfallet er identisk (part-treffet vinner uansett i den rene
  // funksjonen); kun én ekstra read i det sjeldne part-treff-tilfellet. FLAGGET.
  let firmaUserIder: string[] = [];
  let harFirmaTransfer = false;
  if (medlem?.erFirmaansvarlig && dokumentId && dokumentType) {
    const brukerOrgId = await hentBrukersOrg(userId);
    if (brukerOrgId) {
      firmaUserIder = (await prisma.organizationMember.findMany({
        where: aktivAnsattIFirmaWhere(brukerOrgId),
        select: { userId: true },
      })).map((m) => m.userId);

      const transferMatch = await prisma.documentTransfer.findFirst({
        where: {
          senderId: { in: firmaUserIder },
          ...(dokumentType === "task"
            ? { taskId: dokumentId }
            : { checklistId: dokumentId }),
        },
        select: { id: true },
      });
      harFirmaTransfer = Boolean(transferMatch);
    }
  }

  // Flyt-medlemskap: allerede-hentet `medlem` + den delte hentFlytIderForMedlem
  // (eneste medlemskaps-kilde, ingen kopi; N+1-vakt via forhåndshentede id-er).
  // Fetch gates kun på data-eksistens (dokumentflytId) — F1-A-avvisningen (privat
  // HMS) eies av den rene funksjonen, ikke data-laget (drift-sikkert). MERK: én
  // ekstra read i privat-HMS-med-flyt-tilfellet der gammel kode gatet bort
  // oppslaget; utfallet er identisk (F1-A avviser uansett). FLAGGET.
  let flytIder: string[] = [];
  if (medlem && dokumentParter?.dokumentflytId) {
    flytIder = await hentFlytIderForMedlem(
      medlem.id,
      direkteFaggruppeIder,
      medlem.groupMemberships.map((gm) => gm.groupId),
    );
  }

  const resultat = avgjorDokumentTilgang({
    brukerRolle: bruker?.role ?? null,
    erMedlem: Boolean(medlem),
    prosjektmedlemRolle: medlem?.role ?? null,
    erFirmaAdminEier,
    erFirmaansvarlig: medlem?.erFirmaansvarlig ?? false,
    userId,
    harDokument: Boolean(dokumentId && dokumentType),
    bestillerUserId: dokumentParter?.bestillerUserId ?? null,
    recipientUserId: dokumentParter?.recipientUserId ?? null,
    dokumentflytId: dokumentParter?.dokumentflytId ?? null,
    bestillerFaggruppeId,
    utforerFaggruppeId,
    templateDomain: templateDomain ?? null,
    templateHmsSynlighet: templateHmsSynlighet ?? null,
    direkteFaggruppeIder,
    gruppeMedlemskap: (medlem?.groupMemberships ?? []).map((gm) => ({
      domener: gm.group.domains as string[],
      faggruppeIder: gm.group.groupFaggrupper.map((ge) => ge.faggruppeId),
    })),
    flytIder,
    firmaUserIder,
    harFirmaTransfer,
    hmsPrivat,
    erHmsBehandler,
    erGodkjenning,
    adminSerAlleGodkjenninger: adminSerAlle,
  });

  if (!resultat.tillat) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Du har ikke tilgang til dette dokumentet",
    });
  }
}

/**
 * F3.4: POSISJON-basert autorisasjon. En handling er tillatt hvis brukeren har ballen
 * (er medlem av aktivPosisjon-leddet) eller har terminerings-fullmakt (kanTerminereUtenBall).
 * Rutingen teller ledd — så autorisasjonen gjør det også.
 * Retningsreglene (retningsrettigheter) er ÉN kilde delt med klient (Fase 4).
 *
 * HISTORIKK (bevisst bevart her — det ene stedet modellskiftet forklares): dette ERSTATTET
 * en rolle×status-matrise (`verifiserFlytRolle`, nå slettet), der rettigheten fulgte hvilken
 * ROLLE du hadde og hvilken STATUS dokumentet sto i. Posisjonsmodellen lar rettigheten følge
 * POSISJONEN i flyten — hvem som har ballen. Ikke gå tilbake til rolle×status: rutingen
 * (byggPosisjonsLedd/harBallenPosisjon) forutsetter posisjon, ikke rolle×status.
 *
 *   send      → kanSende (ball-holder)
 *   responded → kanBesvare (ball-holder, kontroll|utfor)
 *   terminaler → kanTerminere (ball-holder ∨ kanTerminereUtenBall; F3/HMS-lukk)
 *   draft (trekk tilbake/gjenåpne) → kanBesvare ∨ kanSende
 *   forwarded → deferres til flyt-bytte-grenens egen H3-sjekk
 *
 * Erstatter 1b B-gaten: HMS ruter nå via posisjon, så null-medlem-bestillerboksen er ikke
 * lenger et autorisasjonsproblem (bestillerUserId bærer Ledd 1 via E1).
 */
/**
 * Bygg `FlytBruker` for en handlende bruker (§ 2.4 gjenåpne-landing i beregnRuting).
 * `erAdmin` dekker sitedoc_admin + prosjektadmin (samme bypass som verifiserRetningsrett).
 * Kalles kun ved draft-overgang (gjenåpne/trekk-tilbake) — ikke hot-path.
 */
export async function byggFlytBruker(userId: string, projectId: string): Promise<FlytBruker> {
  const bruker = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
  const medlem = await prisma.projectMember.findFirst({
    where: aktivtProsjektmedlemWhere(userId, projectId),
    include: {
      faggruppeKoblinger: { where: aktivtMedlemWhere, select: { faggruppeId: true } },
      groupMemberships: { where: aktivtMedlemWhere, select: { groupId: true } },
    },
  });
  return {
    userId,
    gruppeIder: medlem?.groupMemberships.map((gm) => gm.groupId) ?? [],
    faggruppeIder: medlem?.faggruppeKoblinger.map((e) => e.faggruppeId) ?? [],
    erAdmin: bruker?.role === "sitedoc_admin" || medlem?.role === "admin",
  };
}

export async function verifiserRetningsrett(
  userId: string,
  projectId: string,
  medlemmer: RaFlytMedlem[],
  aktivPosisjon: number | null,
  nyStatus: string,
  fraStatus: string,
): Promise<void> {
  // Deaktivert ansettelse blokkerer enhver statusendring — også flyt-løse og
  // videresending. Ligger FØR de tidlige returene så en sluttet arbeider ikke
  // kan endre status på et flyt-løst dokument (sitedoc_admin no-op-es i helperen).
  await krevAktivAnsettelse(userId, projectId);
  await verifiserProsjektIkkeFrosset(userId, projectId);

  if (medlemmer.length === 0) return; // Flyt-løst dok — bakoverkompat.
  if (nyStatus === "forwarded") return; // Videresend autoriseres i flyt-bytte-grenen (H3).

  const bruker = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
  if (bruker?.role === "sitedoc_admin") return;

  const medlem = await prisma.projectMember.findFirst({
    where: aktivtProsjektmedlemWhere(userId, projectId),
    include: {
      faggruppeKoblinger: { where: aktivtMedlemWhere, select: { faggruppeId: true } },
      groupMemberships: { where: aktivtMedlemWhere, select: { groupId: true } },
    },
  });
  if (!medlem) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Ikke medlem av prosjektet" });
  }
  if (medlem.role === "admin") return; // Prosjektadmin: full tilgang (som dagens adminNiva="prosjekt").

  const flytBruker: FlytBruker = {
    userId,
    gruppeIder: medlem.groupMemberships.map((gm) => gm.groupId),
    faggruppeIder: medlem.faggruppeKoblinger.map((e) => e.faggruppeId),
    erAdmin: false,
  };
  const ledd = byggPosisjonsLedd(medlemmer);
  const erMedlemAv = (l: (typeof ledd)[number]): boolean =>
    l.brukerIder.has(userId) ||
    flytBruker.gruppeIder.some((g) => l.gruppeIder.has(g)) ||
    flytBruker.faggruppeIder.some((f) => l.faggruppeIder.has(f));
  const harBallen = harBallenPosisjon(ledd, aktivPosisjon, flytBruker);
  // Seer-ledd for kanTerminereUtenBall: brukerens ledd, foretrukket det med termineringsfullmakt.
  const seerLedd = ledd.find((l) => erMedlemAv(l) && l.kanTerminereUtenBall) ?? ledd.find(erMedlemAv) ?? null;
  const rett = retningsrettigheter({ harBallen, seerLedd, kanVideresende: false });
  // § 2.4-guards (2026-08-01, fabel alt. A): fra-status skiller draft-veiene —
  //   trekk tilbake (received→draft) = AVSENDERLEDDET (den som sendte = forrigeBallLedд);
  //   gjenåpne (terminal→draft)      = MEDLEM av flyten (§ 2.4-rett; admin dekket over).
  // Erstatter seerErBakover (for bred) / harBallen (for smal — låste gjenåpne til terminal-ball).
  const erAvsender = erAvsenderledd(ledd, aktivPosisjon, flytBruker);
  const erMedlem = erMedlemAvFlyt(ledd, flytBruker);

  const tillatt =
    nyStatus === "sent" ? rett.kanSende
    : nyStatus === "responded" ? rett.kanBesvare
    // Lukk (→closed) = KUN admin (Kenneth-vedtak 2026-08-21). Splittet UT av kanTerminere-grenen:
    // en ball-holder skal IKKE kunne lukke (closed er porten til sletting — vernet må ligge i
    // serverlaget, ikke bare i klientens skjulte knapp). Admin er allerede sluppet gjennom av de
    // tidlige returene: sitedoc_admin (:836) + prosjektadmin (medlem.role==="admin", :848).
    // Speiler klientens `posisjonHandlingTillatt` (`case "closed": return false` + erAdmin-snarvei).
    : nyStatus === "closed" ? false
    : ["approved", "dismissed", "rejected"].includes(nyStatus) ? rett.kanTerminere
    : nyStatus === "draft" ? (fraStatus === "received" ? erAvsender : erMedlem)
    : harBallen;

  if (!tillatt) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: `Du har ikke ballen i denne flyten og kan ikke utføre handlingen «${nyStatus}»`,
    });
  }
}

/**
 * Bygg Prisma WHERE-filter som kombinerer faggruppe-tilgang og fagområde-tilgang.
 * Returnerer null for admin (ingen filtrering nødvendig).
 */
/**
 * Kjerne: flyt-ID-ene et prosjektmedlem er bundet til, via alle tre bindinger
 * (person-direkte / faggruppe / gruppe). Kun aktive medlemskap (`periodeSlutt = null`).
 * Ett rent enkelt-tabell-oppslag på `dokumentflyt_medlemmer` (indeks på alle tre binding-feltene),
 * ingen join — begge konsumenter (filter + tRPC) bruker kun `dokumentflytId`.
 * N+1-vakt: kalleren sender allerede-hentede id-er så `byggTilgangsFilter` ikke dobbelt-henter medlemmet.
 */
async function hentFlytIderForMedlem(
  projectMemberId: string,
  faggruppeIder: string[],
  groupIder: string[],
): Promise<string[]> {
  const orBindinger: Record<string, unknown>[] = [{ projectMemberId }];
  if (faggruppeIder.length > 0) orBindinger.push({ faggruppeId: { in: faggruppeIder } });
  if (groupIder.length > 0) orBindinger.push({ groupId: { in: groupIder } });

  const medlemskap = await prisma.dokumentflytMedlem.findMany({
    where: { ...aktivtMedlemWhere, OR: orBindinger },
    select: { dokumentflytId: true },
  });
  return [...new Set(medlemskap.map((m) => m.dokumentflytId))];
}

/**
 * Flyt-ID-ene innlogget bruker er medlem av i et prosjekt (alle tre bindinger).
 * Delt kilde: `byggTilgangsFilter` (synlighet) + tRPC `hentMineFlyter` (klient-opprett).
 */
export async function hentBrukersFlytMedlemskap(
  userId: string,
  projectId: string,
): Promise<string[]> {
  const medlem = await prisma.projectMember.findFirst({
    where: aktivtProsjektmedlemWhere(userId, projectId),
    select: {
      id: true,
      faggruppeKoblinger: { where: aktivtMedlemWhere, select: { faggruppeId: true } },
      groupMemberships: { where: aktivtMedlemWhere, select: { groupId: true } },
    },
  });
  if (!medlem) return [];
  return hentFlytIderForMedlem(
    medlem.id,
    medlem.faggruppeKoblinger.map((k) => k.faggruppeId),
    medlem.groupMemberships.map((g) => g.groupId),
  );
}

/**
 * Flyt-ID-ene der brukeren er OPPRETTER-medlem (rolle "registrator") i et prosjekt.
 * Skiller seg fra `hentBrukersFlytMedlemskap` (any-rolle, brukt til SYNLIGHET i
 * `byggTilgangsFilter`) ved rolle-filteret: kun oppretter-rollen — som lagres som
 * "registrator" i DB (`Dokumentflyt.opprett`-default + hele rolle-vokabularet;
 * "oppretter" er ingen lagret rolleverdi) — gir rett til å opprette dokumenter fra
 * malen (Kenneth-vedtak F1/B2(b) 2026-07-24). Binding via person/faggruppe/gruppe
 * som ellers. Bevisst egen spørring (ikke `hentFlytIderForMedlem`, som SKAL være
 * any-rolle for synlighet).
 */
export async function hentBrukersOpprettFlytMedlemskap(
  userId: string,
  projectId: string,
): Promise<string[]> {
  const medlem = await prisma.projectMember.findFirst({
    where: aktivtProsjektmedlemWhere(userId, projectId),
    select: {
      id: true,
      faggruppeKoblinger: { where: aktivtMedlemWhere, select: { faggruppeId: true } },
      groupMemberships: { where: aktivtMedlemWhere, select: { groupId: true } },
    },
  });
  if (!medlem) return [];

  const orBindinger: Record<string, unknown>[] = [{ projectMemberId: medlem.id }];
  const faggruppeIder = medlem.faggruppeKoblinger.map((k) => k.faggruppeId);
  const gruppeIder = medlem.groupMemberships.map((g) => g.groupId);
  if (faggruppeIder.length > 0) orBindinger.push({ faggruppeId: { in: faggruppeIder } });
  if (gruppeIder.length > 0) orBindinger.push({ groupId: { in: gruppeIder } });

  const medlemskap = await prisma.dokumentflytMedlem.findMany({
    where: { ...aktivtMedlemWhere, rolle: "registrator", OR: orBindinger },
    select: { dokumentflytId: true },
  });
  return [...new Set(medlemskap.map((m) => m.dokumentflytId))];
}

/**
 * Prisma-fragment: dokumentet er IKKE en privat HMS-sak. Privat = malens domain "hms" og
 * hmsSynlighet ikke "apen" — også null (H3; Prisma `{ not: "apen" }` tar ikke med null, derfor
 * eksplisitt OR). Dokument uten mal (oppgave) er ikke HMS. Brukes i `byggTilgangsFilter` (H3-1).
 */
export const IKKE_PRIVAT_HMS: Record<string, unknown> = {
  NOT: {
    template: {
      is: {
        domain: "hms",
        OR: [{ hmsSynlighet: null }, { hmsSynlighet: { not: "apen" } }],
      },
    },
  },
};

/**
 * Godkjenning (godkjenning-modul-utredning.md § 3.3): Prisma-fragment «dokumentet er IKKE en
 * godkjenningssak» (malens domain ≠ "godkjenning"; dokument uten mal er ikke det). AND-es på
 * grenene i `byggTilgangsFilter` som ikke skal gi lesing av godkjenningssaker: faggruppe-direkte,
 * gruppe-domene og admin-grenen når firmaets innstilling er av. Samme mønster som `IKKE_PRIVAT_HMS`.
 */
export const IKKE_GODKJENNING: Record<string, unknown> = {
  NOT: { template: { is: { domain: "godkjenning" } } },
};

/** Godkjenning: fragmentet «dokumentet ER en godkjenningssak». */
export const ER_GODKJENNING: Record<string, unknown> = {
  template: { is: { domain: "godkjenning" } },
};

/**
 * Godkjenning § 2.5: ser prosjektadmin og firmaadmin alle godkjenningssaker i prosjektet?
 * Innstillingen hører til prosjektets eierfirma (`Project.primaryOrganizationId`). Prosjekt uten
 * firma eller firma uten innstillingsrad får standardverdien (av).
 */
export async function adminSerAlleGodkjenninger(projectId: string): Promise<boolean> {
  const prosjekt = await prisma.project.findUnique({
    where: { id: projectId },
    select: { primaryOrganizationId: true },
  });
  if (!prosjekt?.primaryOrganizationId) return false;
  const setting = await prisma.organizationSetting.findUnique({
    where: { organizationId: prosjekt.primaryOrganizationId },
    select: { adminSerAlleGodkjenninger: true },
  });
  return setting?.adminSerAlleGodkjenninger ?? false;
}

/**
 * Godkjenning § 3.3: for veier som i dag leser oppgaver UTEN `byggTilgangsFilter` (tegning-
 * markører, eksport, papirkurv, admin-flater). Godkjenningssaker slipper bare gjennom
 * tilgangsfilteret; alle andre dokumenter er uendret. `{}` = ingen begrensning (sitedoc_admin).
 */
export async function godkjenningsSperre(
  userId: string,
  projectId: string,
): Promise<Record<string, unknown>> {
  const filter = await byggTilgangsFilter(userId, projectId);
  if (filter === null) return {};
  return { OR: [IKKE_GODKJENNING, { AND: [ER_GODKJENNING, filter] }] };
}

/**
 * K1 (Kenneth 2026-11-23): hvem kan bruke et kontrollpunkt som er bundet til en flyt —
 * Start og «Koble eksisterende». Regelen: aktivt medlem, uansett rolle og binding
 * (person/faggruppe/gruppe), av PUNKTETS flyt, eller admin (`verifiserAdmin`-semantikk:
 * sitedoc_admin, prosjektadmin, firma-admin). Faggruppe-tilhørighet alene gir ikke lenger
 * Start (erstatter `verifiserFaggruppeTilhorighet(punkt.faggruppeId)`).
 *
 * Hentes én gang pr. prosjekt så `kontrollplan.hentPunktHandlinger` kan avgjøre alle
 * punkter med samme regel som serveren uten N+1. `kanBrukePunktFlyt` er predikatet.
 */
export interface PunktFlytTilgang {
  erAdmin: boolean;
  flytIder: Set<string>;
}

export async function hentPunktFlytTilgang(
  userId: string,
  projectId: string,
): Promise<PunktFlytTilgang> {
  const bruker = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
  if (bruker?.role === "sitedoc_admin") return { erAdmin: true, flytIder: new Set() };

  await krevAktivAnsettelse(userId, projectId);
  await verifiserProsjektIkkeFrosset(userId, projectId);

  const medlem = await prisma.projectMember.findFirst({
    where: aktivtProsjektmedlemWhere(userId, projectId),
    select: { role: true },
  });
  if (medlem?.role === "admin" || (await erFirmaAdminForProsjekt(userId, projectId))) {
    return { erAdmin: true, flytIder: new Set() };
  }
  return { erAdmin: false, flytIder: new Set(await hentBrukersFlytMedlemskap(userId, projectId)) };
}

export function kanBrukePunktFlyt(tilgang: PunktFlytTilgang, dokumentflytId: string): boolean {
  return tilgang.erAdmin || tilgang.flytIder.has(dokumentflytId);
}

export async function verifiserPunktFlytTilgang(
  userId: string,
  projectId: string,
  dokumentflytId: string,
): Promise<void> {
  const tilgang = await hentPunktFlytTilgang(userId, projectId);
  if (!kanBrukePunktFlyt(tilgang, dokumentflytId)) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Du er ikke med i dokumentflyten til dette kontrollpunktet",
    });
  }
}

/**
 * K1-S (Kontrollør-vilkår 2026-11-23, etter H3): sjekkliste-filteret for «Koble eksisterende»
 * på et kontrollpunkt (`kontrollplan.hentKoblbareSjekklister` og `kanKoble` i
 * `hentPunktHandlinger`). En kontrollplan-mal kan være en privat HMS-mal, så admin kan ikke
 * lenger få `null`-filter i kraft av rollen:
 * - ikke admin → `byggTilgangsFilter` (som før).
 * - sitedoc_admin → `null` (ser alt, som i `byggTilgangsFilter`).
 * - prosjektadmin (ProjectMember-rad med rolle `admin`) → den H3-rettede `byggTilgangsFilter`:
 *   `null` for HMS-behandleren, ellers alt som ikke er privat HMS + egne private HMS-saker.
 * - firma-admin som ikke er prosjektadmin (V1, K1-S V1) — grenen velges etter rollen, ikke etter
 *   om det finnes en PM-rad: `null` når hen er HMS-behandler (`erHmsAdmin`, firmaets
 *   `hms_ansvarlig`), ellers alt som ikke er privat HMS. Har hen en PM-rad (f.eks. `member`),
 *   legges `byggTilgangsFilter` til som OR, så egne private HMS-saker (melder/mottaker) er med.
 * Speiler `koblePunkt`, så knappen og kandidatlista aldri viser noe serveren avviser.
 */
export async function byggPunktKoblingsFilter(
  userId: string,
  projectId: string,
  tilgang: PunktFlytTilgang,
): Promise<Record<string, unknown> | null> {
  if (!tilgang.erAdmin) return byggTilgangsFilter(userId, projectId);
  const bruker = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
  if (bruker?.role === "sitedoc_admin") return null;
  const medlem = await prisma.projectMember.findFirst({
    where: aktivtProsjektmedlemWhere(userId, projectId),
    select: { role: true },
  });
  if (medlem?.role === "admin") return byggTilgangsFilter(userId, projectId);
  if (await erHmsAdmin(userId, projectId)) return null;
  if (!medlem) return IKKE_PRIVAT_HMS;
  const egne = await byggTilgangsFilter(userId, projectId);
  return egne === null ? null : { OR: [IKKE_PRIVAT_HMS, egne] };
}

export async function byggTilgangsFilter(
  userId: string,
  projectId: string,
) {
  // sitedoc_admin ser alt
  const bruker = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
  if (bruker?.role === "sitedoc_admin") return null;

  await krevAktivAnsettelse(userId, projectId);
  await verifiserProsjektIkkeFrosset(userId, projectId);

  const medlem = await prisma.projectMember.findFirst({
    where: aktivtProsjektmedlemWhere(userId, projectId),
    include: {
      faggruppeKoblinger: { where: aktivtMedlemWhere, select: { faggruppeId: true } },
      groupMemberships: {
        where: aktivtMedlemWhere,
        include: {
          group: {
            include: {
              groupFaggrupper: { select: { faggruppeId: true } },
            },
          },
        },
      },
    },
  });

  // FIRMAADMIN-TILGANG B (Kenneth 2026-11-25): firmaadmin i prosjektets EIERFIRMA får samme
  // gren som prosjektadmin, også uten medlemsrad. Deltakerfirma gir det ikke
  // (`erFirmaAdminForProsjekt`). Speiler detaljgaten (`avgjorDokumentTilgang`, grunn «firmaadmin»).
  const erFirmaAdminEier = medlem?.role === "admin" ? false : await erFirmaAdminForProsjekt(userId, projectId);

  if (!medlem && !erFirmaAdminEier) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Du er ikke medlem av dette prosjektet",
    });
  }
  const erAdminGren = medlem?.role === "admin" || erFirmaAdminEier;
  const gruppeMedlemskap = medlem?.groupMemberships ?? [];

  // H3-1 (Kenneth HF2 ja, 2026-11-23; hms-domenemodell.md § HMS-flyt regel 3): private HMS-saker
  // (malens domain = "hms" og hmsSynlighet ikke "apen", også null) leses bare av HMS-behandleren
  // (`erHmsAdmin`), ikke av prosjektadmin i kraft av rollen og ikke via en gruppe med «hms» i
  // `domains`. Lista speiler detaljgaten (`avgjorDokumentTilgang`): prosjektadmin ser alt som ikke
  // er privat HMS; private HMS-saker nås bare gjennom de samme grenene som for et vanlig medlem.
  const trengerBehandlerSjekk =
    erAdminGren ||
    gruppeMedlemskap.some((gm) => (gm.group.domains as string[]).includes("hms"));
  // `null` = ikke slått opp ennå (flyt-grenen under slår opp ved behov).
  const erHmsBehandler: boolean | null = trengerBehandlerSjekk ? await erHmsAdmin(userId, projectId) : null;

  // Godkjenning § 2.5/§ 3.3: admin-grenen gir godkjenningssaker bare når firmaets innstilling er på.
  const adminGodkjenning = erAdminGren ? await adminSerAlleGodkjenninger(projectId) : false;

  // Prosjektadmin (eller firmaadmin i eierfirmaet) som er HMS-behandler ser alt (som før H3) —
  // unntatt godkjenningssaker når firmaets innstilling er av (§ 2.5): da går de gjennom grenene under.
  if (erAdminGren && erHmsBehandler && adminGodkjenning) return null;

  // Samle alle OR-betingelser
  const orBetingelser: Record<string, unknown>[] = [];

  // Prosjektadmin / firmaadmin i eierfirmaet: alt som ikke er en privat HMS-sak (HMS-behandleren
  // ser også de private). Godkjenningssaker bare når innstillingen er på; ellers nås de som for et
  // vanlig medlem (flyten, bestiller/mottaker, firmaansvarlig).
  if (erAdminGren) {
    const adminSperrer: Record<string, unknown>[] = [];
    if (!erHmsBehandler) adminSperrer.push(IKKE_PRIVAT_HMS);
    if (!adminGodkjenning) adminSperrer.push(IKKE_GODKJENNING);
    // Begge sperrene borte = behandler + innstilling på → returnert `null` over.
    orBetingelser.push(adminSperrer.length === 1 ? adminSperrer[0]! : { AND: adminSperrer });
  }

  // Firmaansvarlig: ser dokumenter der firmamedlemmer er direkte involvert
  if (medlem?.erFirmaansvarlig) {
    const brukerOrgId = await hentBrukersOrg(userId);
    if (brukerOrgId) {
      const firmaUserIder = (await prisma.organizationMember.findMany({
        where: aktivAnsattIFirmaWhere(brukerOrgId),
        select: { userId: true },
      })).map((m) => m.userId);

      if (firmaUserIder.length > 0) {
        // Dokumenter opprettet av firmamedlem
        orBetingelser.push({ bestillerUserId: { in: firmaUserIder } });
        // Dokumenter der firmamedlem er mottaker
        orBetingelser.push({ recipientUserId: { in: firmaUserIder } });
        // Dokumenter der firmamedlem har sendt/videresendt
        orBetingelser.push({
          transfers: { some: { senderId: { in: firmaUserIder } } },
        });
      }
    }
  }

  // Innsender/mottaker: brukerens egne dokumenter — speiler bestiller/mottaker-
  // grenen i verifiserDokumentTilgang (avgjorDokumentTilgang, grunn
  // "innsender-mottaker"). Uten denne så oppretteren/mottakeren dokumentet via
  // detalj-URL, men ikke i lista (sak 2, kode-målt 2026-07-19). Ingen
  // rettighetsutvidelse — begge grupper kan allerede åpne dokumentet via detalj-
  // gaten; dette gjør bare lista konsistent. HMS-lista AND-er dessuten
  // byggHmsSynlighetsFilter på toppen (uendret).
  // B4 (L2, 2026-11-05): grenen gjelder bare dokumenter uten flyt (+ HMS-melder). Dokumenter
  // MED flyt nås via flyt-medlemskapet under — fjernet fra flyten = borte fra lista, som i
  // avgjorDokumentTilgang (erPart && (ingen flyt || i flyten || HMS-melder)).
  orBetingelser.push({
    bestillerUserId: userId,
    OR: [{ dokumentflytId: null }, { template: { domain: "hms" } }],
  });
  orBetingelser.push({ recipientUserId: userId, dokumentflytId: null });

  // Direkte faggruppe-tilgang (alle domener)
  const direkteFaggruppeIder = medlem?.faggruppeKoblinger.map((e) => e.faggruppeId) ?? [];
  // Godkjenning § 3.3: faggruppe-direkte gir ikke godkjenningssaker (bare flyten gjør det).
  if (direkteFaggruppeIder.length > 0) {
    orBetingelser.push({ AND: [{ bestillerFaggruppeId: { in: direkteFaggruppeIder } }, IKKE_GODKJENNING] });
    orBetingelser.push({ AND: [{ utforerFaggruppeId: { in: direkteFaggruppeIder } }, IKKE_GODKJENNING] });
  }

  // Fagområde-tilgang via grupper
  for (const gm of gruppeMedlemskap) {
    const gruppeDomener = gm.group.domains as string[];
    if (gruppeDomener.length === 0) continue;

    // H3-1: «hms» i en gruppes domener gir ikke private HMS-saker (bare HMS-behandleren).
    // Godkjenning § 3.3: gruppe-domene gir aldri godkjenningssaker (bare flyten gjør det).
    const utenPrivatHms = (betingelse: Record<string, unknown>, gjelderHms: boolean) =>
      gjelderHms && !erHmsBehandler
        ? { AND: [betingelse, IKKE_PRIVAT_HMS, IKKE_GODKJENNING] }
        : { AND: [betingelse, IKKE_GODKJENNING] };

    if (gm.group.groupFaggrupper.length === 0) {
      // Tverrgående tilgang: alle dokumenter med matchende domain
      orBetingelser.push(utenPrivatHms(
        { template: { domain: { in: gruppeDomener } } },
        gruppeDomener.includes("hms"),
      ));
    } else {
      // Faggruppe-begrenset: kun dokumenter med matchende domain OG faggruppe
      const gruppeFaggruppeIder = gm.group.groupFaggrupper.map((ge) => ge.faggruppeId);
      for (const domain of gruppeDomener) {
        orBetingelser.push(utenPrivatHms({
          AND: [
            { template: { domain } },
            {
              OR: [
                { bestillerFaggruppeId: { in: gruppeFaggruppeIder } },
                { utforerFaggruppeId: { in: gruppeFaggruppeIder } },
              ],
            },
          ],
        }, domain === "hms"));
      }
    }
  }

  // Dokumentflyt-medlemskap: dokumenter i flyter brukeren er medlem av.
  // Fanger person-direkte (project_member_id) binding som faggruppe-/gruppe-veiene over
  // er blinde for. Gjenbruker allerede-hentet `medlem` (ingen ekstra medlems-oppslag).
  // Firmaadmin uten medlemsrad har ingen flytmedlemskap å slå opp.
  const flytIder = medlem
    ? await hentFlytIderForMedlem(
        medlem.id,
        direkteFaggruppeIder,
        gruppeMedlemskap.map((gm) => gm.groupId),
      )
    : [];
  if (flytIder.length > 0) {
    // F1-A i detaljgaten: flyt-medlemskap alene gir ikke private HMS-saker. Lista følger (H3-1),
    // så en tittel ikke vises for noen som ikke kan åpne saken. HMS-behandleren ser alt; en part
    // (bestiller/mottaker) i flyten beholder saken, som `erPart && i flyten` i detaljgaten (H3-3).
    const behandler = erHmsBehandler ?? (await erHmsAdmin(userId, projectId));
    const flytBetingelse = { dokumentflytId: { in: flytIder } };
    orBetingelser.push(
      behandler
        ? flytBetingelse
        : {
            AND: [
              flytBetingelse,
              { OR: [IKKE_PRIVAT_HMS, { bestillerUserId: userId }, { recipientUserId: userId }] },
            ],
          },
    );
  }

  if (orBetingelser.length === 0) {
    // UOPPNÅELIG i dag: bestiller/mottaker-grenene over pushes ubetinget, så
    // orBetingelser har alltid ≥ 2 elementer. Beholdt bevisst som forsvar mot en
    // fremtidig refaktor som gjør noen grener betingede — uten den ville et tomt
    // orBetingelser gi `{ OR: [] }`, som i Prisma matcher INGENTING (riktig her,
    // men en subtil semantikk å stole på). Denne sentinellen gjør intensjonen
    // eksplisitt. Bruker har ingen tilganger — filter som aldri matcher.
    return { id: "__ingen_tilgang__" };
  }

  return { OR: orBetingelser };
}

/**
 * Hent brukerens samlede tillatelser fra alle grupper.
 * Admin får alle tillatelser.
 * firma_admin på en koblet ProjectOrganization arver fulle tillatelser uavhengig av
 * om ProjectMember-rad finnes eller ikke (speiler verifiserAdmin-mønsteret).
 */
export async function hentBrukerTillatelser(
  userId: string,
  projectId: string,
): Promise<Set<Permission>> {
  // sitedoc_admin har alle tillatelser
  const bruker = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
  if (bruker?.role === "sitedoc_admin") {
    return new Set([...PERMISSIONS] as Permission[]);
  }

  await krevAktivAnsettelse(userId, projectId);
  await verifiserProsjektIkkeFrosset(userId, projectId);

  const medlem = await prisma.projectMember.findFirst({
    where: aktivtProsjektmedlemWhere(userId, projectId),
    include: {
      groupMemberships: {
        where: aktivtMedlemWhere,
        include: {
          group: { select: { permissions: true } },
        },
      },
    },
  });

  // Prosjektadmin har alle tillatelser
  if (medlem?.role === "admin") {
    return new Set([...PERMISSIONS] as Permission[]);
  }

  // Firma-admin-fallback (delt bypass-predikat, fabel-presedens): firma_admin på en
  // koblet ProjectOrganization arver fulle prosjekt-tillatelser, også når bruker er
  // ProjectMember med role="member".
  if (await erFirmaAdminForProsjekt(userId, projectId)) {
    return new Set([...PERMISSIONS] as Permission[]);
  }

  if (!medlem) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Du er ikke medlem av dette prosjektet",
    });
  }

  // Samle alle tillatelser fra grupper og utvid gamle til nye
  const raTillatelser: string[] = [];
  for (const gm of medlem.groupMemberships) {
    const perms = gm.group.permissions as string[];
    raTillatelser.push(...perms);
  }

  return utvidTillatelser(raTillatelser);
}

/**
 * Verifiser at bruker har en spesifikk tillatelse.
 */
export async function verifiserTillatelse(
  userId: string,
  projectId: string,
  permission: Permission,
): Promise<void> {
  const tillatelser = await hentBrukerTillatelser(userId, projectId);

  if (!tillatelser.has(permission)) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: `Du mangler tillatelsen "${permission}" for å utføre denne handlingen`,
    });
  }
}

/**
 * Sjekker om bruker har en granulær firma-rolle (per A.25).
 *
 * Brukes for HMS-ansvarlig, og lignende firma-roller som gjelder på tvers av
 * prosjekter innenfor brukerens organisasjon. Per A.27 gir "hms_ansvarlig"
 * automatisk lese-tilgang til HMS-rapporter i firmaets prosjekter.
 *
 * Tildeles av firma-admin via organisasjon.tildelOrgRolle / fjernOrgRolle.
 */
export async function harOrgRolle(userId: string, role: string): Promise<boolean> {
  const member = await prisma.organizationMember.findFirst({
    where: { userId, firmaRoller: { has: role } },
    select: { id: true },
  });
  return member !== null;
}

/**
 * Verifiser at en bruker har skrive-tilgang til en annen brukers
 * AnsattKompetanse-rad (Fase 0.5 § 2 + A.28).
 *
 * Policy konfigureres per firma via OrganizationSetting.kompetanseRegistreringTilgang:
 * - "firma_admin" (default) — kun firma-admin kan skrive
 * - "bruker_egen" — bruker kan skrive egne, firma-admin alle
 * - "alle" — alle ansatte kan skrive for hverandre
 *
 * Bypass: sitedoc_admin og company_admin har alltid tilgang innen sin egen org
 * (Alternativ A — admin respekterer ikke policy, kun ikke-admin gjør det).
 *
 * Kaster TRPCError ved manglende tilgang.
 */
export async function verifiserKompetanseSkriveTilgang(
  ctxUserId: string,
  malUserId: string,
): Promise<void> {
  const ctxBruker = await prisma.user.findUniqueOrThrow({
    where: { id: ctxUserId },
    select: { role: true },
  });

  // Steg 1: SiteDoc-admin kortslutning (cross-tenant superuser)
  if (ctxBruker.role === "sitedoc_admin") return;

  // Steg 2: Verifiser at målbruker finnes
  const malBrukerEksisterer = await prisma.user.findUnique({
    where: { id: malUserId },
    select: { id: true },
  });
  if (!malBrukerEksisterer) {
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "Mål-bruker finnes ikke",
    });
  }

  // Steg 3: Cross-org blokkering — begge må tilhøre samme firma
  const ctxOrgId = await hentBrukersOrg(ctxUserId);
  if (!ctxOrgId) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Krever firma-tilknytning",
    });
  }
  const malOrgId = await hentBrukersOrg(malUserId);
  if (malOrgId !== ctxOrgId) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Mål-bruker tilhører annet firma",
    });
  }

  // Steg 4: Firma-admin kortslutning (etter cross-org sjekk)
  if (await erFirmaAdmin(ctxUserId, ctxOrgId)) return;

  // Steg 5: Hent firma-policy (default firma_admin hvis setting mangler)
  const setting = await prisma.organizationSetting.findUnique({
    where: { organizationId: ctxOrgId },
    select: { kompetanseRegistreringTilgang: true },
  });
  const policy = setting?.kompetanseRegistreringTilgang ?? "firma_admin";

  // Steg 6: Apply policy
  if (policy === "firma_admin") {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Kun firma-admin kan registrere kompetanse i dette firmaet",
    });
  }
  if (policy === "bruker_egen" && malUserId !== ctxUserId) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Du kan kun registrere egne kompetanser",
    });
  }
  // policy === "alle" → tillat (samme firma allerede verifisert)
}

/**
 * Verifiser at bruker har skrive-tilgang til ansvarlig-felt på Equipment
 * (både primær `Equipment.ansvarligUserId` og tilleggsansvarlige i
 * `EquipmentAnsvarlig`-tabellen). Per A.6 hybrid-modell.
 *
 * Tilgangsregler:
 *  - sitedoc_admin: alltid (cross-org)
 *  - firma_admin: i samme firma som equipment
 *  - nåværende primær (Equipment.ansvarligUserId === ctxUserId): i samme firma
 *  - andre: kun lese-tilgang (kaster FORBIDDEN her)
 *
 * Importerer prismaMaskin lokalt for å unngå sirkulær avhengighet i tRPC-laget.
 */
export async function verifiserMaskinAnsvarligSkriveTilgang(
  ctxUserId: string,
  equipmentId: string,
): Promise<void> {
  const { prismaMaskin } = await import("@sitedoc/db-maskin");

  const equipment = await prismaMaskin.equipment.findUnique({
    where: { id: equipmentId },
    select: { organizationId: true, ansvarligUserId: true },
  });
  if (!equipment) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Maskin ikke funnet" });
  }

  const ctxBruker = await prisma.user.findUnique({
    where: { id: ctxUserId },
    select: { role: true },
  });
  if (!ctxBruker) {
    throw new TRPCError({ code: "UNAUTHORIZED" });
  }

  // Steg 1: sitedoc_admin (cross-org)
  if (ctxBruker.role === "sitedoc_admin") return;

  // Steg 2: cross-org-blokkering (alle ikke-superadmin må være i samme firma)
  const ctxOrgId = await hentBrukersOrg(ctxUserId);
  if (ctxOrgId !== equipment.organizationId) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Maskin tilhører annet firma",
    });
  }

  // Steg 3: firma-admin i samme firma
  if (await erFirmaAdmin(ctxUserId, equipment.organizationId)) return;

  // Steg 4: primær-ansvarlig i samme firma
  if (equipment.ansvarligUserId === ctxUserId) return;

  // Steg 5: andre brukere har kun lese-tilgang
  throw new TRPCError({
    code: "FORBIDDEN",
    message: "Kun firma-admin eller hovedansvarlig kan endre ansvarlige",
  });
}

// ---------------------------------------------------------------------------
// Dokumentflyt-tilgang — flyt-bytte + brukers boks i flyt
// Brukes av oppgave.hentTilgjengeligeFlyter, sjekkliste.hentTilgjengeligeFlyter,
// og av begge endreStatus Lag 1-blokker (kryssfaggruppe/flyt-bytte).
// ---------------------------------------------------------------------------

export interface BrukersBoks {
  steg: number;
  rolle: string;
  kilde: "projectMember" | "group" | "faggruppe";
}

/**
 * Finn brukerens posisjon (steg + rolle) i en gitt dokumentflyt.
 * Spesifisitets-hierarki: projectMember > group > faggruppe.
 * Returnerer null hvis brukeren ikke er medlem av flyten.
 */
export function finnBrukersBoks(
  flyt: {
    medlemmer: Array<{
      steg: number;
      rolle: string;
      projectMemberId: string | null;
      groupId: string | null;
      faggruppeId: string | null;
    }>;
  },
  bruker: {
    projectMemberId: string;
    faggruppeIder: Set<string>;
    gruppeIder: Set<string>;
  },
): BrukersBoks | null {
  for (const m of flyt.medlemmer) {
    if (m.projectMemberId === bruker.projectMemberId) {
      return { steg: m.steg, rolle: m.rolle, kilde: "projectMember" };
    }
  }
  for (const m of flyt.medlemmer) {
    if (m.groupId && bruker.gruppeIder.has(m.groupId)) {
      return { steg: m.steg, rolle: m.rolle, kilde: "group" };
    }
  }
  for (const m of flyt.medlemmer) {
    if (m.faggruppeId && bruker.faggruppeIder.has(m.faggruppeId)) {
      return { steg: m.steg, rolle: m.rolle, kilde: "faggruppe" };
    }
  }
  return null;
}

export interface BrukerProsjektTilgang {
  erSitedocAdmin: boolean;
  erProsjektAdmin: boolean;
  erRegistrator: boolean;
  projectMemberId: string;
  faggruppeIder: Set<string>;
  gruppeIder: Set<string>;
}

/**
 * Aggregert tilgangs-info for én bruker i ett prosjekt. Henter user.role,
 * ProjectMember + relasjoner, og permissions i ett kall. Kaster FORBIDDEN
 * hvis brukeren ikke er medlem av prosjektet.
 */
export async function hentBrukerProsjektTilgang(
  userId: string,
  projectId: string,
): Promise<BrukerProsjektTilgang> {
  const bruker = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true },
  });
  // sitedoc_admin beholder bypass; alle andre må ha aktiv ansettelse i eier-firma.
  if (bruker?.role !== "sitedoc_admin") {
    await krevAktivAnsettelse(userId, projectId);
    await verifiserProsjektIkkeFrosset(userId, projectId);
  }
  const medlem = await prisma.projectMember.findFirst({
    where: aktivtProsjektmedlemWhere(userId, projectId),
    include: {
      faggruppeKoblinger: { where: aktivtMedlemWhere, select: { faggruppeId: true } },
      groupMemberships: { where: aktivtMedlemWhere, select: { groupId: true } },
    },
  });
  if (!medlem) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Ikke medlem av prosjektet" });
  }
  const tillatelser = await hentBrukerTillatelser(userId, projectId);
  return {
    erSitedocAdmin: bruker?.role === "sitedoc_admin",
    erProsjektAdmin: medlem.role === "admin",
    erRegistrator: tillatelser.has("create_checklists") || tillatelser.has("create_tasks"),
    projectMemberId: medlem.id,
    faggruppeIder: new Set(medlem.faggruppeKoblinger.map((k) => k.faggruppeId)),
    gruppeIder: new Set(medlem.groupMemberships.map((g) => g.groupId)),
  };
}

/**
 * Avgjør om brukeren kan bytte oppgave/sjekkliste til en annen dokumentflyt.
 * Fire veier til ja:
 *   1. Sitedoc-admin
 *   2. Prosjektadmin (ProjectMember.role === "admin")
 *   3. Registrator (create_checklists eller create_tasks)
 *   4. Har ballen + cross-flyt-medlem (er recipient eller medlem av
 *      recipientGroup, og er medlem av minst én annen flyt på samme
 *      dokumenttype). BACKLOG: flyt-bytte lander på brukerens egen boks
 *      i ny flyt, så cross-flyt-medlemskap er en forutsetning.
 */
export function kanByttFlyt(
  tilgang: BrukerProsjektTilgang,
  dokumentRecipient: {
    recipientUserId: string | null;
    recipientGroupId: string | null;
  },
  brukerHarAndreFlyter: boolean,
  userId: string,
): boolean {
  if (tilgang.erSitedocAdmin) return true;
  if (tilgang.erProsjektAdmin) return true;
  if (tilgang.erRegistrator) return true;
  const harBallen =
    dokumentRecipient.recipientUserId === userId ||
    (dokumentRecipient.recipientGroupId !== null &&
      tilgang.gruppeIder.has(dokumentRecipient.recipientGroupId));
  return harBallen && brukerHarAndreFlyter;
}

/* ------------------------------------------------------------------------ */
/*  Malverk-tilgang — ÉN kobling nivå → rettighet (ordre malbygger-tre-nivaa) */
/* ------------------------------------------------------------------------ */

export type MalArkivNivaa = "sitedoc" | "firma" | "prosjekt";
export type MalHandling = "les" | "rediger";

// Diskriminert union: hvert nivå bærer akkurat konteksten sin vakt trenger. Firma-les tar
// enten viaProjectId (prosjektadmin låner ETT nivå opp) eller organizationId (firma-admin
// leser sitt eget arkiv) — begge veier finnes i matrisen.
export type MalTilgangArg =
  | { nivaa: "sitedoc"; handling: MalHandling }
  | { nivaa: "firma"; handling: "rediger"; organizationId: string }
  | { nivaa: "firma"; handling: "les"; organizationId?: string; viaProjectId?: string }
  | { nivaa: "prosjekt"; handling: MalHandling; projectId: string };

// Er brukeren firma_admin i MINST ETT (aktivt) firma? Grunnlaget for «firmaadmin leser
// sentralarkivet» (sitedoc+les) i matrisen. Speiler `erFirmaAdmin`s status-/rolle-regel.
async function erFirmaAdminIEnOrg(userId: string): Promise<boolean> {
  const medlemskap = await prisma.organizationMember.findMany({
    where: { userId, status: "aktiv" },
    select: { firmaRoller: true },
  });
  return medlemskap.some((m) => m.firmaRoller.includes("firma_admin"));
}

/**
 * ÉN kobling nivå → rettighet for malverket på tre nivåer (SiteDoc → Firma → Prosjekt),
 * uttrykt som matrisen (arkiv-nivå × handling). Bygget for ordre «malbygger-tre-nivaa»
 * Krav 3 + TILLEGG 1: en framtidig `OrganizationRole`-rettighetsmatrise byttes inn HER —
 * ikke på tjue kallsteder. Innfører ingen nye roller; bruker `User.role`,
 * `OrganizationMember.firmaRoller[]` og prosjekt-rollene via de eksisterende vaktene.
 *
 *   Rolle          | Firmaarkiv | Sentralarkiv
 *   ---------------|------------|-------------
 *   sitedoc_admin  | rediger    | rediger
 *   firmaadmin     | rediger    | les
 *   prosjektadmin  | les        | ingen
 *
 * Matrisen ER ett-nivå-opp-regelen: hver rolle leser nivået OVER sitt eget for å låne
 * derfra, og ingen ser to nivåer opp.
 *
 * Wiret denne runden: **firma+rediger** (firmamal-objektredigering) og **firma+les**
 * (prosjektadmins lesing av firmaarkivet — `firmamal.listeForProsjekt`). **sitedoc+les**
 * (firmaadmin leser sentralarkivet) er UTTRYKT her, men bevisst IKKE wiret ennå:
 * `bibliotek.hentStandarder`/`hentMalInnhold` strammes i egen runde sammen med lånet, fordi
 * `BibliotekPanel` i dag er den ENESTE arkiv→prosjekt-veien og leser sentralarkivet som
 * prosjektbruker — strammer vi før erstatningen finnes, brekker vi den veien (TILLEGG 1).
 */
export async function autoriserMalTilgang(
  userId: string,
  arg: MalTilgangArg,
): Promise<void> {
  switch (arg.nivaa) {
    case "prosjekt":
      // Prosjektmaler: rediger = prosjektadmin (samme gate som mal.ts), les = prosjektmedlem.
      if (arg.handling === "rediger") return verifiserAdmin(userId, arg.projectId);
      return verifiserProsjektmedlem(userId, arg.projectId);

    case "firma":
      // Firmaarkiv: rediger = firma-admin (autoriserAdminForFirma dekker sitedoc_admin òg).
      if (arg.handling === "rediger") {
        return autoriserAdminForFirma(userId, arg.organizationId);
      }
      // Les: prosjektadmin låner ETT nivå opp via et prosjekt i firmaet (verifiserAdmin
      // passerer for prosjektadmin, firma-admin og sitedoc_admin). Firma-isolasjonen —
      // kun prosjektets EGNE firmaer — håndheves av kallstedet (listeForProsjekt filtrerer
      // på prosjektets org-ider). Firma-admin kan òg lese direkte via organizationId.
      if (arg.viaProjectId) return verifiserAdmin(userId, arg.viaProjectId);
      if (arg.organizationId) return autoriserAdminForFirma(userId, arg.organizationId);
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "Firma-lesing krever organizationId eller viaProjectId",
      });

    case "sitedoc": {
      // Sentralarkiv: rediger = kun sitedoc_admin; les = sitedoc_admin ELLER firmaadmin.
      const bruker = await prisma.user.findUnique({
        where: { id: userId },
        select: { role: true },
      });
      if (bruker?.role === "sitedoc_admin") return;
      if (arg.handling === "les" && (await erFirmaAdminIEnOrg(userId))) return;
      throw new TRPCError({ code: "FORBIDDEN", message: "Krever SiteDoc-administrator" });
    }
  }
}

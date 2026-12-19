/**
 * Ren beslutning: har en bruker tilgang til et dokument (sjekkliste/oppgave)?
 *
 * Ekstrahert fra `verifiserDokumentTilgang` (apps/api/src/trpc/tilgangskontroll.ts)
 * i spor 2 (2026-07-20). `verifiserDokumentTilgang` beholder ALLE Prisma-oppslag,
 * bygger `TilgangsFakta` og kaller denne funksjonen. Ingen atferdsendring — kun
 * flytting av beslutningsgrenene, i uendret rekkefølge og semantikk.
 *
 * Godkjenning (godkjenning-modul-utredning.md § 3.1/§ 3.3, Kenneth 2026-12-19): for en
 * godkjenningssak (malens domain = "godkjenning") gir faggruppe-direkte og gruppe-domene ikke
 * tilgang, og prosjektadmin/firmaadmin bare når firmaets innstilling `adminSerAlleGodkjenninger`
 * er på. Flyt-medlemskap, bestiller/mottaker (B4) og firmaansvarlig er uendret. Alle andre
 * dokumenter: uendret.
 *
 * Rekkefølge (ufravikelig — jf. spor2-ordre § 4):
 *   admin → ikke-medlem → prosjektadmin → firmaadmin (eierfirma) → HMS-behandler → firmaansvarlig → bestiller/mottaker →
 *   faggruppe-direkte → gruppe-domain → HMS-åpen → flyt-medlemskap → avvis.
 *
 * H3 (Kenneth HF2 ja, 2026-11-23; hms-domenemodell.md § HMS-flyt regel 3): for en privat
 * HMS-sak (`hmsPrivat`) gjelder ikke prosjektadmin-grenen og ikke gruppe-domain-grenen. Bare
 * HMS-behandleren (`erHmsBehandler`, = `erHmsAdmin`) leser alle; ellers melder/mottaker.
 *
 * `packages/shared/src/utils/tilgangsmatrise.test.ts` kjører den delte MATRISE
 * mot BÅDE denne funksjonen og den frosne referanse-transkripsjonen. Divergens =
 * test-feil. Endres en gren her uten at referansen (og dermed dagens oppførsel)
 * endres bevisst, fanges det av matrisen.
 */

/**
 * `fakta` = de allerede-hentede verdiene beslutningen tar. Fylles av Prisma-
 * oppslagene i `verifiserDokumentTilgang`.
 */
export interface TilgangsFakta {
  /** User.role — "sitedoc_admin" gir full bypass. */
  brukerRolle: string | null;
  /** Finnes en ProjectMember-rad? false → «ikke medlem av prosjektet». */
  erMedlem: boolean;
  /** ProjectMember.role — "admin" = prosjektadmin (ser alt). */
  prosjektmedlemRolle: string | null;
  /**
   * Aktiv `firma_admin` i prosjektets EIERFIRMA (`erFirmaAdminForProsjekt`), med eller uten
   * ProjectMember-rad. FIRMAADMIN-TILGANG B (Kenneth 2026-11-25): samme gren som prosjektadmin,
   * med samme unntak for private HMS-saker. Deltakerfirma gir aldri dette.
   */
  erFirmaAdminEier: boolean;
  /** ProjectMember.erFirmaansvarlig. */
  erFirmaansvarlig: boolean;
  /** Innlogget brukers id (for innsender/mottaker-sammenligning). */
  userId: string;

  // Dokument-attributter (dokumentParter + mal-felt)
  /** dokumentId && dokumentType satt → firmaansvarlig-grenen + parts vurderes. */
  harDokument: boolean;
  bestillerUserId: string | null;
  recipientUserId: string | null;
  dokumentflytId: string | null;
  bestillerFaggruppeId: string | null;
  utforerFaggruppeId: string | null;
  templateDomain: string | null;
  templateHmsSynlighet: string | null;

  // Bindinger (allerede-hentet fra medlem)
  /** FaggruppeKobling.faggruppeId[] — direkte faggruppe-tilgang. */
  direkteFaggruppeIder: string[];
  /** Gruppemedlemskap med domener + evt. faggruppe-begrensning. */
  gruppeMedlemskap: Array<{ domener: string[]; faggruppeIder: string[] }>;
  /**
   * Flyt-IDer medlemmet er bundet til (person/faggruppe/gruppe), KUN aktive
   * medlemskap (`periodeSlutt = null`). Periode-filteret bor i
   * `hentFlytIderForMedlem` — utløpt medlemskap er fraværende her.
   */
  flytIder: string[];

  // Firmaansvarlig-oppslag (Prisma-resultat, forhåndsberegnet)
  /** OrganizationMember.userId[] for brukerens firma ([] hvis ingen org). */
  firmaUserIder: string[];
  /** Fant DocumentTransfer med senderId i firmaets brukere? */
  harFirmaTransfer: boolean;

  // HMS-behandling (H3)
  /**
   * Dokumentet er en privat HMS-sak: malens `domain = "hms"` og malens `hmsSynlighet` er ikke
   * «apen» (null regnes som privat). Slås opp fra malen når kalleren ikke sendte synligheten,
   * så den kan være satt selv om `templateHmsSynlighet` er null her.
   */
  hmsPrivat: boolean;
  /** Brukeren er HMS-behandler på prosjektet (`erHmsAdmin`). Hentes bare når `hmsPrivat`. */
  erHmsBehandler: boolean;

  // Godkjenning (§ 3.3). Valgfrie: uten dem avgjøres godkjenning av `templateDomain` alene og
  // innstillingen regnes som av (standard).
  /** Dokumentet er en godkjenningssak (malens domain = "godkjenning"). */
  erGodkjenning?: boolean;
  /** Eierfirmaets `OrganizationSetting.adminSerAlleGodkjenninger` (§ 2.5). Standard av. */
  adminSerAlleGodkjenninger?: boolean;
}

export interface TilgangsResultat {
  tillat: boolean;
  /** Grenen som avgjorde — for feilmelding-mapping og test-diagnostikk. */
  grunn: string;
}

/**
 * Avgjør dokumenttilgang fra allerede-hentede fakta. `return`-grenene i
 * `verifiserDokumentTilgang` → `{ tillat: true }`; `throw FORBIDDEN` →
 * `{ tillat: false }`. Kalleren mapper `grunn` tilbake til riktig feilmelding.
 */
export function avgjorDokumentTilgang(f: TilgangsFakta): TilgangsResultat {
  // sitedoc_admin ser alt
  if (f.brukerRolle === "sitedoc_admin") return { tillat: true, grunn: "admin" };

  // Godkjenning (§ 3.3): grenene uten flytmedlemskap stenges for godkjenningssaker.
  const erGodkjenning = f.erGodkjenning === true || f.templateDomain === "godkjenning";
  const adminGrenApen = !erGodkjenning || f.adminSerAlleGodkjenninger === true;

  // Ikke medlem av prosjektet — firmaadmin i eierfirmaet slipper inn uten medlemsrad (B).
  if (!f.erMedlem && !f.erFirmaAdminEier) return { tillat: false, grunn: "ikke-medlem" };

  // Prosjektadmin ser alt — unntatt private HMS-saker (H3): der er adminen behandler bare
  // som medlem av HMS-gruppa, ellers som melder/mottaker under.
  // Godkjenningssak: bare når firmaets innstilling er på (§ 2.5).
  if (f.prosjektmedlemRolle === "admin" && !f.hmsPrivat && adminGrenApen) {
    return { tillat: true, grunn: "prosjektadmin" };
  }

  // Firmaadmin i eierfirmaet: samme gren som prosjektadmin, samme HMS-unntak (B, 2026-11-25).
  if (f.erFirmaAdminEier && !f.hmsPrivat && adminGrenApen) return { tillat: true, grunn: "firmaadmin" };

  // HMS-behandleren leser alle private HMS-saker i prosjektet (H3).
  if (f.hmsPrivat && f.erHmsBehandler) return { tillat: true, grunn: "hms-behandler" };

  // Dokumentpartene lastes kun når dokumentId && dokumentType finnes. `harParter`
  // speiler originalens `if (dokumentParter)`-guard; i fakta-modellen faller null-
  // parter-tilfellet sammen med `harDokument` (null-feltene bryter part-sjekkene).
  const harParter = f.harDokument;

  // Firmaansvarlig: firmamedlem er bestiller/mottaker, eller transfer-avsender
  if (f.erFirmaansvarlig && f.harDokument) {
    if (harParter) {
      const involverte = new Set(f.firmaUserIder);
      if (
        (f.bestillerUserId && involverte.has(f.bestillerUserId)) ||
        (f.recipientUserId && involverte.has(f.recipientUserId))
      ) {
        return { tillat: true, grunn: "firmaansvarlig-part" };
      }
    }
    if (f.harFirmaTransfer) return { tillat: true, grunn: "firmaansvarlig-transfer" };
  }

  // Innsender/mottaker: bruker er bestiller eller direkte mottaker
  // B4 (L2, Kenneth 2026-11-05): grenen gjelder bare så lenge personen står i dokumentets
  // flyt — fjernet fra flyten = ute, også for egne dokumenter. Unntak: dokument uten flyt,
  // og HMS-melding der brukeren er melder (melder-prinsippet).
  if (harParter) {
    const erPart =
      (f.bestillerUserId && f.bestillerUserId === f.userId) ||
      (f.recipientUserId && f.recipientUserId === f.userId);
    const erHmsMelder = f.templateDomain === "hms" && f.bestillerUserId === f.userId;
    if (
      erPart &&
      (!f.dokumentflytId || f.flytIder.includes(f.dokumentflytId) || erHmsMelder)
    ) {
      return { tillat: true, grunn: "innsender-mottaker" };
    }
  }

  // Direkte faggruppe-tilgang (bestiller eller utfører)
  const harDirekteTilgang =
    (f.bestillerFaggruppeId && f.direkteFaggruppeIder.includes(f.bestillerFaggruppeId)) ||
    (f.utforerFaggruppeId && f.direkteFaggruppeIder.includes(f.utforerFaggruppeId));
  // Godkjenningssak: faggruppen gir bare tilgang som medlem av flyten (flyt-grenen under).
  if (harDirekteTilgang && !erGodkjenning) return { tillat: true, grunn: "faggruppe-direkte" };

  // Fagområde-tilgang via grupper. Gjelder ikke private HMS-saker (H3): «hms» i en gruppes
  // domener gjør ingen til behandler — det gjør bare HMS-gruppa, via grenen over.
  // Godkjenningssak: gruppen gir bare tilgang som medlem av flyten (flyt-grenen under).
  if (f.templateDomain && !f.hmsPrivat && !erGodkjenning) {
    for (const gm of f.gruppeMedlemskap) {
      if (!gm.domener.includes(f.templateDomain)) continue;
      // Tverrgående: gruppe uten faggrupper ser alle dok med matchende domain
      if (gm.faggruppeIder.length === 0) return { tillat: true, grunn: "gruppe-tverrgaende" };
      // Faggruppe-begrenset
      const matcherFaggruppe =
        (f.bestillerFaggruppeId && gm.faggruppeIder.includes(f.bestillerFaggruppeId)) ||
        (f.utforerFaggruppeId && gm.faggruppeIder.includes(f.utforerFaggruppeId));
      if (matcherFaggruppe) return { tillat: true, grunn: "gruppe-faggruppe" };
    }
  }

  // HMS åpen-synlighet: alle prosjektmedlemmer kan lese
  if (f.templateDomain === "hms" && f.templateHmsSynlighet === "apen") {
    return { tillat: true, grunn: "hms-apen" };
  }

  // Dokumentflyt-medlemskap. F1-A: fyrer IKKE for private HMS-dokumenter.
  if (
    f.dokumentflytId &&
    !(f.templateDomain === "hms" && f.templateHmsSynlighet !== "apen")
  ) {
    if (f.flytIder.includes(f.dokumentflytId)) return { tillat: true, grunn: "flyt-medlemskap" };
  }

  // Ingen tilgang
  return { tillat: false, grunn: "ingen-tilgang" };
}

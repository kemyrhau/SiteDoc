"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useTranslation } from "react-i18next";
import { trpc } from "@/lib/trpc";
import { Button, Modal, Spinner } from "@sitedoc/ui";
import { HjelpIkon } from "@/components/HjelpIkon";
import { HelgNormSeksjon } from "@/components/firma/HelgNormSeksjon";
import { KnappMedForklaring } from "@/components/KnappMedForklaring";
import { Save, HelpCircle, X, Search } from "lucide-react";
import { useFirma } from "@/kontekst/firma-kontekst";
import { SonetonetSidehode } from "@/components/layout/SonetonetSidehode";
import { IngenFirmaValgt } from "@/components/firma/IngenFirmaValgt";
import { løsReiseKnappLonnsart, reiseLonnsartKandidater } from "@sitedoc/shared";

export default function FirmaInnstillinger() {
  const { t } = useTranslation();
  const { valgtFirma, isLoading: firmaLaster } = useFirma();
  const orgId = valgtFirma?.id;

  const { data: org, isLoading } = trpc.organisasjon.hentMedId.useQuery(
    { id: orgId! },
    { enabled: !!orgId },
  );
  const utils = trpc.useUtils();

  const [navn, setNavn] = useState("");
  const [orgNr, setOrgNr] = useState("");
  const [fakturaAdresse, setFakturaAdresse] = useState("");
  const [fakturaEpost, setFakturaEpost] = useState("");
  const [ehf, setEhf] = useState(false);
  const [hjelpÅpen, setHjelpÅpen] = useState(false);

  // Fyll skjema når data lastes
  useEffect(() => {
    if (org) {
      setNavn(org.name);
      setOrgNr(org.organizationNumber ?? "");
      setFakturaAdresse(org.invoiceAddress ?? "");
      setFakturaEpost(org.invoiceEmail ?? "");
      setEhf(org.ehfEnabled);
    }
  }, [org]);

  const oppdater = trpc.organisasjon.oppdater.useMutation({
    onSuccess: () => {
      utils.organisasjon.hentMedId.invalidate();
      utils.organisasjon.hentMin.invalidate();
      utils.organisasjon.hentTilgjengelige.invalidate();
    },
  });

  const [brregFeil, setBrregFeil] = useState<string | null>(null);
  const orgNrRenset = orgNr.replace(/\s/g, "");
  const orgNrErNiSiffer = /^\d{9}$/.test(orgNrRenset);
  const brregOppslag = trpc.organisasjon.hentFraBrreg.useQuery(
    { orgnr: orgNrRenset },
    { enabled: false, retry: false },
  );

  async function hentFraBrreg() {
    setBrregFeil(null);
    const resultat = await brregOppslag.refetch();
    if (resultat.error) {
      setBrregFeil(resultat.error.message);
      return;
    }
    if (resultat.data) {
      setNavn(resultat.data.navn);
      const adresseDeler = [
        resultat.data.adresse,
        [resultat.data.postnummer, resultat.data.poststed].filter(Boolean).join(" "),
      ].filter(Boolean);
      if (adresseDeler.length > 0) {
        setFakturaAdresse(adresseDeler.join("\n"));
      }
    }
  }

  const harEndringer =
    org != null &&
    (navn !== org.name ||
      orgNr !== (org.organizationNumber ?? "") ||
      fakturaAdresse !== (org.invoiceAddress ?? "") ||
      fakturaEpost !== (org.invoiceEmail ?? "") ||
      ehf !== org.ehfEnabled);

  const navnGyldig = navn.trim().length > 0;
  const epostGyldig =
    fakturaEpost === "" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fakturaEpost);

  function lagre() {
    if (!navnGyldig || !epostGyldig) return;

    oppdater.mutate({
      organizationId: orgId!,
      name: navn.trim(),
      organizationNumber: orgNr.trim() || null,
      invoiceAddress: fakturaAdresse.trim() || null,
      invoiceEmail: fakturaEpost.trim() || null,
      ehfEnabled: ehf,
    });
  }

  // Firma-kontekst laster → spinner. Uten valgt firma → «ingen firma»-melding
  // (ellers rendret siden et tomt, redigerbart skjema / blank via `!org` under —
  // hentMedId er disablet uten orgId og fullfører aldri).
  if (firmaLaster) {
    return (
      <div className="flex items-center justify-center py-20">
        <Spinner />
      </div>
    );
  }
  if (!orgId) {
    return <IngenFirmaValgt tekst={t("firma.innstillinger.ingenFirma")} />;
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Spinner />
      </div>
    );
  }

  if (!org) return null;

  return (
    <div>
      <SonetonetSidehode sone="firma" className="mb-6">
        <div className="flex items-center justify-between">
          <h1 className="text-lg font-semibold text-gray-900">Innstillinger</h1>
          <button
            onClick={() => setHjelpÅpen(true)}
            className="inline-flex items-center justify-center rounded-full p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600 transition-colors"
            title="Hjelp"
          >
            <HelpCircle className="h-5 w-5" />
          </button>
        </div>
      </SonetonetSidehode>

      <div className="rounded-lg border border-gray-200 bg-white p-6">
        <h2 className="mb-4 text-sm font-semibold text-gray-700">
          Firmainformasjon
        </h2>

        <div className="space-y-4">
          {/* Firmanavn */}
          <div>
            <label className="block text-sm font-medium text-gray-700">
              Firmanavn <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={navn}
              onChange={(e) => setNavn(e.target.value)}
              className={`mt-1 block w-full rounded-md border px-3 py-2 text-sm shadow-sm focus:outline-none focus:ring-1 ${
                !navnGyldig && navn !== ""
                  ? "border-red-300 focus:border-red-500 focus:ring-red-500"
                  : "border-gray-300 focus:border-blue-500 focus:ring-blue-500"
              }`}
            />
          </div>

          {/* Org.nr */}
          <div>
            <label className="block text-sm font-medium text-gray-700">
              Organisasjonsnummer
            </label>
            <div className="mt-1 flex gap-2">
              <input
                type="text"
                value={orgNr}
                onChange={(e) => {
                  setOrgNr(e.target.value);
                  setBrregFeil(null);
                }}
                placeholder="123 456 789"
                className="block w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
              <button
                type="button"
                onClick={hentFraBrreg}
                disabled={!orgNrErNiSiffer || brregOppslag.isFetching}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 shadow-sm transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Search className="h-4 w-4" />
                {brregOppslag.isFetching ? t("brreg.henter") : t("brreg.hent")}
              </button>
            </div>
            {brregFeil && (
              <p className="mt-1 text-xs text-red-500">{brregFeil}</p>
            )}
          </div>

          {/* Fakturaadresse */}
          <div>
            <label className="block text-sm font-medium text-gray-700">
              Fakturaadresse
            </label>
            <textarea
              value={fakturaAdresse}
              onChange={(e) => setFakturaAdresse(e.target.value)}
              rows={3}
              placeholder="Gateadresse, postnummer og sted"
              className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>

          {/* Faktura-e-post */}
          <div>
            <label className="block text-sm font-medium text-gray-700">
              Faktura-e-post
            </label>
            <input
              type="email"
              value={fakturaEpost}
              onChange={(e) => setFakturaEpost(e.target.value)}
              placeholder="faktura@firma.no"
              className={`mt-1 block w-full rounded-md border px-3 py-2 text-sm shadow-sm focus:outline-none focus:ring-1 ${
                !epostGyldig
                  ? "border-red-300 focus:border-red-500 focus:ring-red-500"
                  : "border-gray-300 focus:border-blue-500 focus:ring-blue-500"
              }`}
            />
            {!epostGyldig && (
              <p className="mt-1 text-xs text-red-500">
                Ugyldig e-postadresse
              </p>
            )}
          </div>

          {/* EHF */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setEhf(!ehf)}
              className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
                ehf ? "bg-blue-600" : "bg-gray-300"
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                  ehf ? "translate-x-[18px]" : "translate-x-[3px]"
                }`}
              />
            </button>
            <label className="text-sm font-medium text-gray-700">
              EHF-faktura (elektronisk faktura)
            </label>
          </div>
        </div>

        {/* Lagre-knapp */}
        <div className="mt-6 flex items-center gap-3">
          <KnappMedForklaring
            sperret={(!harEndringer || !navnGyldig || !epostGyldig) && !oppdater.isPending}
            forklaring={!harEndringer ? t("sperret.ingenEndringer") : t("sperret.rettNavnEpost")}
          >
            <button
              onClick={lagre}
              disabled={!harEndringer || !navnGyldig || !epostGyldig || oppdater.isPending}
              className="inline-flex items-center gap-2 rounded-md bg-sitedoc-primary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              {oppdater.isPending ? "Lagrer..." : "Lagre endringer"}
            </button>
          </KnappMedForklaring>
          {oppdater.isSuccess && (
            <p className="text-sm text-green-600">Endringer lagret</p>
          )}
          {oppdater.isError && (
            <p className="text-sm text-red-500">
              Kunne ikke lagre: {oppdater.error.message}
            </p>
          )}
        </div>
      </div>

      {/* Tidssone */}
      <TidssoneSeksjon />

      {/* Tilgang-defaulter — Timer/Vareforbruk/Maskinbruk */}
      <TilgangPolicySeksjon
        felt="timerTilgangDefault"
        tittelNoekkel="firma.innstillinger.tilgangTimer.tittel"
        beskrivelseNoekkel="firma.innstillinger.tilgangTimer.beskrivelse"
      />
      <TilgangPolicySeksjon
        felt="vareforbrukTilgangDefault"
        tittelNoekkel="firma.innstillinger.tilgangVareforbruk.tittel"
        beskrivelseNoekkel="firma.innstillinger.tilgangVareforbruk.beskrivelse"
      />
      <TilgangPolicySeksjon
        felt="maskinbrukTilgangDefault"
        tittelNoekkel="firma.innstillinger.tilgangMaskinbruk.tittel"
        beskrivelseNoekkel="firma.innstillinger.tilgangMaskinbruk.beskrivelse"
      />

      {/* Prosjekttilgang-default (registreringsmodell fase 2) */}
      <ProsjektTilgangDefaultSeksjon />

      {/* Godkjenninger — hvem ser alle godkjenningssaker (godkjenning-modul-utredning.md § 2.5) */}
      <GodkjenningerSeksjon />

      {/* Kompetansematrise — registreringspolicy */}
      <KompetansePolicySeksjon />

      {/* Auto-prosjektadmin (B Kloss 2b) */}
      <AutoProsjektAdminSeksjon />

      {/* Rediger ved attestering (T7-2b3) */}
      <RedigerVedAttesteringSeksjon />

      {/* Standard arbeidstid (T4-c) */}
      <StandardArbeidstidSeksjon />

      {/* H1a (B79): lørdag og søndag som arbeidsdag med egen norm */}
      <HelgNormSeksjon />

      {/* Reise-regelsett (Fase 3 § B) */}
      <ReiseSeksjon />

      {/* Hjelp-modal */}
      {hjelpÅpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center"
          onClick={() => setHjelpÅpen(false)}
        >
          <div className="absolute inset-0 bg-black/30" />
          <div
            className="relative z-10 w-full max-w-lg rounded-xl bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4">
              <h2 className="text-lg font-semibold text-gray-900">
                Innstillinger — Hjelp
              </h2>
              <button
                onClick={() => setHjelpÅpen(false)}
                className="rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="px-6 py-5 space-y-4 max-h-[60vh] overflow-y-auto">
              <div>
                <h3 className="text-sm font-semibold text-gray-900">
                  Hva er dette?
                </h3>
                <p className="mt-1 text-sm text-gray-600">
                  Her redigerer du firmainformasjonen til organisasjonen din i
                  SiteDoc. Endringer vises for alle brukere i organisasjonen.
                </p>
              </div>
              <div>
                <h3 className="text-sm font-semibold text-gray-900">
                  Hvem kan redigere?
                </h3>
                <p className="mt-1 text-sm text-gray-600">
                  Kun firmaadministratorer (org-admin) kan endre disse
                  innstillingene. Vanlige brukere ser organisasjonsnavnet men
                  kan ikke redigere.
                </p>
              </div>
              <div>
                <h3 className="text-sm font-semibold text-gray-900">
                  Felter
                </h3>
                <ul className="mt-1 space-y-1 text-sm text-gray-600">
                  <li>
                    <strong>Firmanavn</strong> — vises i toppmenyen og i
                    prosjektrapporter
                  </li>
                  <li>
                    <strong>Org.nr</strong> — norsk organisasjonsnummer (9
                    siffer)
                  </li>
                  <li>
                    <strong>Fakturaadresse</strong> — brukes ved fakturering
                  </li>
                  <li>
                    <strong>Faktura-e-post</strong> — e-postadresse for
                    mottak av fakturaer
                  </li>
                  <li>
                    <strong>EHF</strong> — aktiver for elektronisk faktura
                    via Aksesspunkt
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  KompetansePolicySeksjon — Fase 0.5 § 2 RBAC-toggle                  */
/* ------------------------------------------------------------------ */

function KompetansePolicySeksjon() {
  const { valgtFirma } = useFirma();
  const orgId = valgtFirma?.id;

  const { data: setting, isLoading } = trpc.organisasjon.hentSetting.useQuery(
    { organizationId: orgId! },
    { enabled: !!orgId },
  );
  const utils = trpc.useUtils();

  const oppdater = trpc.organisasjon.oppdaterSetting.useMutation({
    onSuccess: () => {
      utils.organisasjon.hentSetting.invalidate();
    },
  });

  function endre(verdi: "firma_admin" | "bruker_egen" | "alle") {
    oppdater.mutate({ kompetanseRegistreringTilgang: verdi, organizationId: orgId! });
  }

  if (isLoading || !setting) {
    return null;
  }

  const valg: Array<{
    verdi: "firma_admin" | "bruker_egen" | "alle";
    tittel: string;
    beskrivelse: string;
  }> = [
    {
      verdi: "firma_admin",
      tittel: "Kun firma-admin",
      beskrivelse:
        "Kun firma-administratorer kan registrere og endre kompetanse-data. Mest restriktivt.",
    },
    {
      verdi: "bruker_egen",
      tittel: "Bruker registrerer egne",
      beskrivelse:
        "Hver ansatt kan registrere og oppdatere sine egne kompetanser. Firma-admin kan endre alle.",
    },
    {
      verdi: "alle",
      tittel: "Alle ansatte",
      beskrivelse:
        "Alle ansatte i firmaet kan registrere og endre kompetanse for hverandre. Mest fleksibelt.",
    },
  ];

  return (
    <div className="mt-6 rounded-lg border border-gray-200 bg-white p-6">
      <h2 className="mb-1 text-sm font-semibold text-gray-700">
        Kompetansematrise — registreringspolicy
      </h2>
      <p className="mb-4 text-xs text-gray-500">
        Bestem hvem som kan registrere og endre kompetanse-data for ansatte i firmaet.
      </p>

      <div className="space-y-2">
        {valg.map((v) => (
          <label
            key={v.verdi}
            className={`flex cursor-pointer items-start gap-3 rounded-md border p-3 transition-colors ${
              setting.kompetanseRegistreringTilgang === v.verdi
                ? "border-sitedoc-primary bg-sitedoc-primary/5"
                : "border-gray-200 hover:bg-gray-50"
            }`}
          >
            <input
              type="radio"
              name="kompetansePolicy"
              value={v.verdi}
              checked={setting.kompetanseRegistreringTilgang === v.verdi}
              onChange={() => endre(v.verdi)}
              disabled={oppdater.isPending}
              className="mt-0.5"
            />
            <div>
              <div className="text-sm font-medium text-gray-900">{v.tittel}</div>
              <div className="text-xs text-gray-600">{v.beskrivelse}</div>
            </div>
          </label>
        ))}
      </div>

      {oppdater.isError && (
        <p className="mt-3 text-sm text-red-500">
          Kunne ikke lagre: {oppdater.error.message}
        </p>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  TidssoneSeksjon — OrganizationSetting.timezone                       */
/* ------------------------------------------------------------------ */

const TIDSSONER = [
  "Europe/Oslo",
  "Europe/Stockholm",
  "Europe/Copenhagen",
  "Europe/Helsinki",
  "Europe/Berlin",
  "Europe/London",
  "UTC",
] as const;

function TidssoneSeksjon() {
  const { t } = useTranslation();
  const { valgtFirma } = useFirma();
  const orgId = valgtFirma?.id;

  const { data: setting } = trpc.organisasjon.hentSetting.useQuery(
    { organizationId: orgId! },
    { enabled: !!orgId },
  );
  const utils = trpc.useUtils();

  const oppdater = trpc.organisasjon.oppdaterSetting.useMutation({
    onSuccess: () => {
      utils.organisasjon.hentSetting.invalidate();
    },
  });

  if (!setting || !orgId) return null;

  function endre(verdi: string) {
    oppdater.mutate({ timezone: verdi, organizationId: orgId! });
  }

  return (
    <div className="mt-6 rounded-lg border border-gray-200 bg-white p-6">
      <h2 className="mb-1 text-sm font-semibold text-gray-700">
        {t("firma.innstillinger.tidssone.tittel")}
      </h2>
      <p className="mb-4 text-xs text-gray-500">
        {t("firma.innstillinger.tidssone.beskrivelse")}
      </p>
      <select
        value={setting.timezone}
        onChange={(e) => endre(e.target.value)}
        disabled={oppdater.isPending}
        className="w-full max-w-sm rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-sitedoc-primary focus:outline-none focus:ring-1 focus:ring-sitedoc-primary disabled:opacity-50"
      >
        {TIDSSONER.map((tz) => (
          <option key={tz} value={tz}>
            {tz}
          </option>
        ))}
      </select>
      {oppdater.isError && (
        <p className="mt-3 text-sm text-red-500">
          Kunne ikke lagre: {oppdater.error.message}
        </p>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  TilgangPolicySeksjon — generisk for timer/vareforbruk/maskinbruk     */
/* ------------------------------------------------------------------ */

type TilgangFelt =
  | "timerTilgangDefault"
  | "vareforbrukTilgangDefault"
  | "maskinbrukTilgangDefault";
type TilgangVerdi = "alle-ansatte" | "kun-prosjektmedlemmer" | "sertifiserte";

interface TilgangPolicyProps {
  felt: TilgangFelt;
  tittelNoekkel: string;
  beskrivelseNoekkel: string;
}

// Tilgangsvalget hører til en firmamodul. Feltet styrer hvem som kan REGISTRERE,
// men valget gir bare mening når modulen faktisk er aktivert for firmaet. Slug-
// mappingen lar seksjonen speile resolveren (modul.effektivTilstand) i stedet for
// å vise tilgangsvalg som om modulen var på (steg 3, designnotat § 3).
const TILGANG_FELT_TIL_SLUG: Record<TilgangFelt, "timer" | "varelager" | "maskin"> = {
  timerTilgangDefault: "timer",
  vareforbrukTilgangDefault: "varelager",
  maskinbrukTilgangDefault: "maskin",
};

function TilgangPolicySeksjon({ felt, tittelNoekkel, beskrivelseNoekkel }: TilgangPolicyProps) {
  const { t } = useTranslation();
  const { valgtFirma } = useFirma();
  const orgId = valgtFirma?.id;
  const slug = TILGANG_FELT_TIL_SLUG[felt];

  const { data: setting } = trpc.organisasjon.hentSetting.useQuery(
    { organizationId: orgId! },
    { enabled: !!orgId },
  );
  // Speiler resolveren: firmatak for denne firmamodulen (ingen prosjektId → firmatak alene).
  const { data: modulTilstand } = trpc.modul.effektivTilstand.useQuery(
    { firmaId: orgId!, slugs: [slug] },
    { enabled: !!orgId },
  );
  const utils = trpc.useUtils();

  const oppdater = trpc.organisasjon.oppdaterSetting.useMutation({
    onSuccess: () => {
      utils.organisasjon.hentSetting.invalidate();
    },
  });

  if (!setting || !orgId) return null;

  function endre(verdi: TilgangVerdi) {
    oppdater.mutate({ [felt]: verdi, organizationId: orgId! });
  }

  const verdier: TilgangVerdi[] = ["alle-ansatte", "kun-prosjektmedlemmer", "sertifiserte"];
  const aktivVerdi = setting[felt] as TilgangVerdi;
  // undefined mens spørringen laster → ikke vis noe forhastet; false = ikke aktivert.
  const modulAktiv = modulTilstand?.[slug];

  return (
    <div className="mt-6 rounded-lg border border-gray-200 bg-white p-6">
      <h2 className="mb-1 text-sm font-semibold text-gray-700">
        {t(tittelNoekkel)}
      </h2>
      <p className="mb-4 text-xs text-gray-500">
        {t(beskrivelseNoekkel)}
      </p>

      {modulAktiv === false ? (
        <div className="rounded-md border border-amber-200 bg-amber-50 p-4">
          <p className="text-sm text-amber-800">
            {t("firma.innstillinger.modulIkkeAktivert")}
          </p>
          <Link
            href="/dashbord/firma/moduler"
            className="mt-2 inline-block text-sm font-medium text-sitedoc-primary hover:underline"
          >
            {t("firma.innstillinger.gaaTilModuler")}
          </Link>
        </div>
      ) : (
      <div className="space-y-2">
        {verdier.map((v) => (
          <label
            key={v}
            className={`flex cursor-pointer items-start gap-3 rounded-md border p-3 transition-colors ${
              aktivVerdi === v
                ? "border-sitedoc-primary bg-sitedoc-primary/5"
                : "border-gray-200 hover:bg-gray-50"
            }`}
          >
            <input
              type="radio"
              name={felt}
              value={v}
              checked={aktivVerdi === v}
              onChange={() => endre(v)}
              disabled={oppdater.isPending}
              className="mt-0.5"
            />
            <div>
              <div className="text-sm font-medium text-gray-900">
                {t(`firma.innstillinger.tilgangVerdi.${v}.tittel`)}
              </div>
              <div className="text-xs text-gray-600">
                {t(`firma.innstillinger.tilgangVerdi.${v}.beskrivelse`)}
              </div>
            </div>
          </label>
        ))}
        {oppdater.isError && (
          <p className="mt-3 text-sm text-red-500">
            Kunne ikke lagre: {oppdater.error.message}
          </p>
        )}
      </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  ProsjektTilgangDefaultSeksjon — registreringsmodell fase 2         */
/*  Firmadefault for OrganizationMember.prosjektTilgang. Gjelder som   */
/*  utgangspunkt for nye ansatte; per-ansatt-valg overstyrer. LAGRES,  */
/*  evalueres i fase 3. Default 'manuell' (Kenneth-vedtak 2026-08-28). */
/* ------------------------------------------------------------------ */

type ProsjektTilgangVerdi = "alle" | "avdeling" | "manuell";

function ProsjektTilgangDefaultSeksjon() {
  const { t } = useTranslation();
  const { valgtFirma } = useFirma();
  const orgId = valgtFirma?.id;

  const { data: setting } = trpc.organisasjon.hentSetting.useQuery(
    { organizationId: orgId! },
    { enabled: !!orgId },
  );
  const utils = trpc.useUtils();

  const oppdater = trpc.organisasjon.oppdaterSetting.useMutation({
    onSuccess: () => {
      utils.organisasjon.hentSetting.invalidate();
    },
  });

  if (!setting || !orgId) return null;

  function endre(verdi: ProsjektTilgangVerdi) {
    oppdater.mutate({ prosjektTilgangDefault: verdi, organizationId: orgId! });
  }

  const verdier: ProsjektTilgangVerdi[] = ["alle", "avdeling", "manuell"];
  const aktivVerdi = (setting.prosjektTilgangDefault ?? "manuell") as ProsjektTilgangVerdi;

  return (
    <div className="mt-6 rounded-lg border border-gray-200 bg-white p-6">
      <h2 className="mb-1 text-sm font-semibold text-gray-700">
        {t("firma.innstillinger.prosjektTilgangDefault.tittel")}
      </h2>
      <p className="mb-4 text-xs text-gray-500">
        {t("firma.innstillinger.prosjektTilgangDefault.beskrivelse")}
      </p>

      <div className="space-y-2">
        {verdier.map((v) => (
          <label
            key={v}
            className={`flex cursor-pointer items-start gap-3 rounded-md border p-3 transition-colors ${
              aktivVerdi === v
                ? "border-sitedoc-primary bg-sitedoc-primary/5"
                : "border-gray-200 hover:bg-gray-50"
            }`}
          >
            <input
              type="radio"
              name="prosjektTilgangDefault"
              value={v}
              checked={aktivVerdi === v}
              onChange={() => endre(v)}
              disabled={oppdater.isPending}
              className="mt-0.5"
            />
            <div>
              <div className="text-sm font-medium text-gray-900">
                {t(`firma.innstillinger.prosjektTilgangVerdi.${v}.tittel`)}
              </div>
              <div className="text-xs text-gray-600">
                {t(`firma.innstillinger.prosjektTilgangVerdi.${v}.beskrivelse`)}
              </div>
            </div>
          </label>
        ))}
      </div>

      {oppdater.isError && (
        <p className="mt-3 text-sm text-red-500">
          Kunne ikke lagre: {oppdater.error.message}
        </p>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  GodkjenningerSeksjon — godkjenning-modul-utredning.md § 2.5        */
/*  OrganizationSetting.adminSerAlleGodkjenninger, standard av         */
/*  (Kenneth 2026-12-19). Gjelder prosjektets eierfirma. Bare          */
/*  firmaadmin endrer (oppdaterSetting → verifiserFirmaAdmin).         */
/* ------------------------------------------------------------------ */

function GodkjenningerSeksjon() {
  const { t } = useTranslation();
  const { valgtFirma } = useFirma();
  const orgId = valgtFirma?.id;

  const { data: setting } = trpc.organisasjon.hentSetting.useQuery(
    { organizationId: orgId! },
    { enabled: !!orgId },
  );
  const utils = trpc.useUtils();
  const oppdater = trpc.organisasjon.oppdaterSetting.useMutation({
    onSuccess: () => {
      utils.organisasjon.hentSetting.invalidate();
    },
  });

  if (!setting || !orgId) return null;

  const aktiv = setting.adminSerAlleGodkjenninger === true;
  const valg: { verdi: boolean; noekkel: string }[] = [
    { verdi: true, noekkel: "firma.innstillinger.godkjenninger.alle" },
    { verdi: false, noekkel: "firma.innstillinger.godkjenninger.flyt" },
  ];

  return (
    <div className="mt-6 rounded-lg border border-gray-200 bg-white p-6" data-seksjon="godkjenninger">
      <h2 className="mb-1 text-sm font-semibold text-gray-700">
        {t("firma.innstillinger.godkjenninger.tittel")}
      </h2>
      <p className="mb-4 text-xs text-gray-500">{t("firma.innstillinger.godkjenninger.hjelp")}</p>
      <div className="flex flex-wrap gap-2">
        {valg.map((v) => (
          <button
            key={String(v.verdi)}
            type="button"
            aria-pressed={aktiv === v.verdi}
            disabled={oppdater.isPending}
            onClick={() => {
              if (aktiv !== v.verdi) {
                oppdater.mutate({ adminSerAlleGodkjenninger: v.verdi, organizationId: orgId });
              }
            }}
            className={`rounded-md border px-3 py-2 text-sm transition-colors ${
              aktiv === v.verdi
                ? "border-sitedoc-primary bg-sitedoc-primary/5 font-medium text-gray-900"
                : "border-gray-200 text-gray-700 hover:bg-gray-50"
            }`}
          >
            {t(v.noekkel)}
          </button>
        ))}
      </div>
      {oppdater.isError && (
        <p className="mt-3 text-sm text-red-500">{oppdater.error.message}</p>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  AutoProsjektAdminSeksjon — B Kloss 2b (2026-07-24)                 */
/*  Toggle for OrganizationSetting.autoProsjektAdmin. På =            */
/*  "alle_firma_admins" → firmaets firma-admins legges auto som       */
/*  ProjectMember.role=admin ved oppretting av NYE prosjekter.        */
/* ------------------------------------------------------------------ */

function AutoProsjektAdminSeksjon() {
  const { t } = useTranslation();
  const { valgtFirma } = useFirma();
  const orgId = valgtFirma?.id;

  const { data: setting } = trpc.organisasjon.hentSetting.useQuery(
    { organizationId: orgId! },
    { enabled: !!orgId },
  );
  const utils = trpc.useUtils();

  const oppdater = trpc.organisasjon.oppdaterSetting.useMutation({
    onSuccess: () => {
      utils.organisasjon.hentSetting.invalidate();
    },
  });

  if (!setting || !orgId) return null;

  const aktiv = setting.autoProsjektAdmin === "alle_firma_admins";

  function endre(nyVerdi: boolean) {
    oppdater.mutate({
      organizationId: orgId!,
      autoProsjektAdmin: nyVerdi ? "alle_firma_admins" : "av",
    });
  }

  return (
    <div className="mt-6 rounded-lg border border-gray-200 bg-white p-6">
      <h2 className="mb-1 text-sm font-semibold text-gray-700">
        {t("firma.innstillinger.autoProsjektAdmin.tittel")}
      </h2>
      <p className="mb-3 text-xs text-gray-500">
        {t("firma.innstillinger.autoProsjektAdmin.beskrivelse")}
      </p>

      <label className="flex cursor-pointer items-start gap-3 rounded-md border border-gray-200 p-3 hover:bg-gray-50">
        <input
          type="checkbox"
          checked={aktiv}
          onChange={(e) => endre(e.target.checked)}
          disabled={oppdater.isPending}
          className="mt-0.5"
        />
        <div>
          <div className="text-sm font-medium text-gray-900">
            {t("firma.innstillinger.autoProsjektAdmin.toggle")}
          </div>
          <div className="mt-1 text-xs text-gray-600">
            {t("firma.innstillinger.autoProsjektAdmin.hjelp")}
          </div>
        </div>
      </label>

      {oppdater.isError && (
        <p className="mt-3 text-sm text-red-500">
          {t("firma.innstillinger.autoProsjektAdmin.feil", {
            melding: oppdater.error.message,
          })}
        </p>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  RedigerVedAttesteringSeksjon — T7-2b3 (2026-05-14)                */
/*  Toggle for OrganizationSetting.tillattRedigerVedAttestering       */
/* ------------------------------------------------------------------ */

function RedigerVedAttesteringSeksjon() {
  const { t } = useTranslation();
  const { valgtFirma } = useFirma();
  const orgId = valgtFirma?.id;

  const { data: setting } = trpc.organisasjon.hentSetting.useQuery(
    { organizationId: orgId! },
    { enabled: !!orgId },
  );
  const utils = trpc.useUtils();

  const oppdater = trpc.organisasjon.oppdaterSetting.useMutation({
    onSuccess: () => {
      utils.organisasjon.hentSetting.invalidate();
    },
  });

  // B118 leveranse 2 (S2 B): «Rekkefølge for attestering». Bytte til ett trinn med dager som står
  // «Klar for lønn» bekreftes i en modal; dagene blir attestert av den som attesterte siste linje.
  const [byttTilEtt, setByttTilEtt] = useState<number | null>(null);

  if (!setting || !orgId) return null;

  const trinn = setting.attesteringTrinn === "to" ? "to" : "ett";
  async function velgTrinn(nytt: "ett" | "to") {
    if (nytt === trinn) return;
    if (nytt === "ett") {
      const { antall } = await utils.organisasjon.tellKlarForLonn.fetch({ organizationId: orgId! });
      if (antall > 0) {
        setByttTilEtt(antall);
        return;
      }
    }
    oppdater.mutate({ organizationId: orgId!, attesteringTrinn: nytt });
  }

  const aktiv = setting.tillattRedigerVedAttestering;
  // w7 (B15, § 8.5): «Attestant kan attestere egne timer». Standard Nei for alle firmaer.
  const selvAttestering = setting.tillattSelvAttestering === true;

  function endre(nyVerdi: boolean) {
    oppdater.mutate({
      organizationId: orgId!,
      tillattRedigerVedAttestering: nyVerdi,
    });
  }

  return (
    <div className="mt-6 rounded-lg border border-gray-200 bg-white p-6">
      <h2 className="mb-1 text-sm font-semibold text-gray-700">
        {t("firma.innstillinger.redigerVedAttestering.tittel")}
      </h2>
      <p className="mb-3 text-xs text-gray-500">
        {t("firma.innstillinger.redigerVedAttestering.beskrivelse")}
      </p>

      <label className="flex cursor-pointer items-start gap-3 rounded-md border border-gray-200 p-3 hover:bg-gray-50">
        <input
          type="checkbox"
          checked={aktiv}
          onChange={(e) => endre(e.target.checked)}
          disabled={oppdater.isPending}
          className="mt-0.5"
        />
        <div>
          <div className="text-sm font-medium text-gray-900">
            {t("firma.innstillinger.redigerVedAttestering.toggle")}
          </div>
          <div className="mt-1 text-xs text-gray-600">
            {t("firma.innstillinger.redigerVedAttestering.warning")}
          </div>
        </div>
      </label>

      {/* w7 (B15): Ja/Nei — håndheves på serveren (`krevIkkeEgenSedel`). */}
      <div className="mt-3 flex items-start justify-between gap-4 rounded-md border border-gray-200 p-3">
        <div>
          <div className="flex items-center gap-1.5 text-sm font-medium text-gray-900">
            {t("firma.innstillinger.selvAttestering.tittel")}
            <HjelpIkon tekst={t("firma.innstillinger.selvAttestering.hjelpIkon")} etikett={t("hjelp.tittel")} />
          </div>
          <div className="mt-1 text-xs text-gray-600">
            {t(selvAttestering ? "firma.innstillinger.selvAttestering.hintJa" : "firma.innstillinger.selvAttestering.hintNei")}
          </div>
        </div>
        <div role="radiogroup" aria-label={t("firma.innstillinger.selvAttestering.tittel")} className="inline-flex shrink-0 overflow-hidden rounded-md border border-gray-300 text-sm">
          {([true, false] as const).map((verdi) => (
            <button
              key={String(verdi)}
              type="button"
              role="radio"
              aria-checked={selvAttestering === verdi}
              disabled={oppdater.isPending}
              onClick={() => {
                if (selvAttestering !== verdi) oppdater.mutate({ organizationId: orgId!, tillattSelvAttestering: verdi });
              }}
              className={`px-3 py-1 font-medium ${verdi ? "" : "border-l border-gray-300"} ${selvAttestering === verdi ? "bg-sitedoc-primary text-white" : "bg-white text-gray-700 hover:bg-gray-50"}`}
            >
              {t(verdi ? "ja" : "nei")}
            </button>
          ))}
        </div>
      </div>

      {/* B118 leveranse 2: ett eller to trinn — håndheves på serveren (`kanSetteDagenAttestert`). */}
      <div className="mt-3 flex items-start justify-between gap-4 rounded-md border border-gray-200 p-3">
        <div>
          <div className="flex items-center gap-1.5 text-sm font-medium text-gray-900">
            {t("firma.innstillinger.attesteringTrinn.tittel")}
            <span title={t("firma.innstillinger.attesteringTrinn.hjelpIkon")}>
              <HelpCircle className="h-3.5 w-3.5 text-gray-400" aria-label={t("firma.innstillinger.attesteringTrinn.hjelpIkon")} />
            </span>
          </div>
          <div className="mt-1 text-xs text-gray-600">
            {t(trinn === "to" ? "firma.innstillinger.attesteringTrinn.hintTo" : "firma.innstillinger.attesteringTrinn.hintEtt")}
          </div>
        </div>
        <div role="radiogroup" aria-label={t("firma.innstillinger.attesteringTrinn.tittel")} className="inline-flex shrink-0 overflow-hidden rounded-md border border-gray-300 text-sm">
          {(["ett", "to"] as const).map((verdi) => (
            <button
              key={verdi}
              type="button"
              role="radio"
              aria-checked={trinn === verdi}
              disabled={oppdater.isPending}
              onClick={() => void velgTrinn(verdi)}
              className={`whitespace-nowrap px-3 py-1 font-medium ${verdi === "ett" ? "" : "border-l border-gray-300"} ${trinn === verdi ? "bg-sitedoc-primary text-white" : "bg-white text-gray-700 hover:bg-gray-50"}`}
            >
              {t(verdi === "ett" ? "firma.innstillinger.attesteringTrinn.ett" : "firma.innstillinger.attesteringTrinn.to")}
            </button>
          ))}
        </div>
      </div>

      {byttTilEtt !== null && (
        <Modal open onClose={() => setByttTilEtt(null)} title={t("firma.innstillinger.attesteringTrinn.tittel")}>
          <div className="space-y-4">
            <p className="text-sm text-gray-600">{t("firma.innstillinger.attesteringTrinn.byttTilEtt", { count: byttTilEtt })}</p>
            <div className="flex justify-end gap-3 pt-2">
              <Button type="button" variant="secondary" onClick={() => setByttTilEtt(null)}>{t("handling.avbryt")}</Button>
              <Button
                type="button"
                disabled={oppdater.isPending}
                onClick={() => oppdater.mutate({ organizationId: orgId!, attesteringTrinn: "ett" }, { onSuccess: () => setByttTilEtt(null) })}
              >
                {t("firma.innstillinger.attesteringTrinn.bytt")}
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {oppdater.isError && (
        <p className="mt-3 text-sm text-red-500">
          {t("firma.innstillinger.redigerVedAttestering.feil", {
            melding: oppdater.error.message,
          })}
        </p>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  StandardArbeidstidSeksjon — T4-c (2026-05-16)                     */
/*  Firma-default for normal arbeidsdag — brukes som forhåndsutfylling */
/*  i mobil TimerRadModal og fallback i hentEffektivArbeidstid.       */
/* ------------------------------------------------------------------ */

function StandardArbeidstidSeksjon() {
  const { t } = useTranslation();
  const { valgtFirma } = useFirma();
  const orgId = valgtFirma?.id;

  const { data: setting } = trpc.organisasjon.hentSetting.useQuery(
    { organizationId: orgId! },
    { enabled: !!orgId },
  );
  const utils = trpc.useUtils();

  const oppdater = trpc.organisasjon.oppdaterSetting.useMutation({
    onSuccess: () => {
      utils.organisasjon.hentSetting.invalidate();
    },
  });

  const [startTid, setStartTid] = useState<string>("");
  const [sluttTid, setSluttTid] = useState<string>("");
  const [pauseMin, setPauseMin] = useState<string>("");
  // 2026-07-08: pause starter X timer inn i skiftet (relativt til skiftstart). Default 4.
  const [pauseEtter, setPauseEtter] = useState<string>("4");
  // T.5: "none" = null = ingen avrunding. Andre verdier er 15/30/60 (string i UI).
  const [tidsrunding, setTidsrunding] = useState<string>("15");
  // Slice 4b-2: arbeidstids-varsel-terskel (timer/dagsseddel). 13 default, 16 tariff.
  const [arbeidstidVarsel, setArbeidstidVarsel] = useState<string>("13");
  // B6 v3 (V16): dagsnorm-kilde. B3 (V6): pausevinduets referanse.
  const [normKilde, setNormKilde] = useState<string>("fast");
  const [pauseReferanse, setPauseReferanse] = useState<string>("ankomst");
  // Prosjektkort L1: visningsmodus for timeføring (dagskort | prosjektkort).
  const [modus, setModus] = useState<"dagskort" | "prosjektkort">("dagskort");
  // Kort-id-spec § 11.4 (F1): prosjektleder kan attestere fravær uten prosjekt.
  const [fravaerProsjektleder, setFravaerProsjektleder] = useState(false);
  const [skitten, setSkitten] = useState(false);

  useEffect(() => {
    if (setting) {
      setStartTid(setting.standardStartTid);
      setSluttTid(setting.standardSluttTid);
      setPauseMin(String(setting.standardPauseMin));
      setPauseEtter(String(setting.standardPauseEtterTimer ?? 4));
      setTidsrunding(
        setting.tidsrundingMinutter === null ? "none" : String(setting.tidsrundingMinutter),
      );
      setArbeidstidVarsel(String(setting.arbeidstidVarselTimer));
      setNormKilde(setting.normKilde ?? "fast");
      setPauseReferanse(setting.pauseReferanse ?? "ankomst");
      setModus(setting.timerRegistreringsmodus === "prosjektkort" ? "prosjektkort" : "dagskort");
      setFravaerProsjektleder(setting.fravaerAttesteresAvProsjektleder === true);
      setSkitten(false);
    }
  }, [setting]);

  if (!setting || !orgId) return null;

  function lagre() {
    const pause = Number(pauseMin);
    if (Number.isNaN(pause) || pause < 0 || pause > 480) return;
    const varsel = Number(arbeidstidVarsel);
    if (Number.isNaN(varsel) || varsel < 1 || varsel > 24) return;
    const pauseEtterTimer = Number(pauseEtter);
    if (Number.isNaN(pauseEtterTimer) || pauseEtterTimer < 0 || pauseEtterTimer > 12) return;
    if (startTid >= sluttTid) return;
    // T.5: konverter UI-state til API-format.
    const tidsrundingVerdi: 15 | 30 | 60 | null =
      tidsrunding === "none" ? null : (Number(tidsrunding) as 15 | 30 | 60);
    oppdater.mutate(
      {
        organizationId: orgId!,
        standardStartTid: startTid,
        standardSluttTid: sluttTid,
        standardPauseMin: pause,
        standardPauseEtterTimer: pauseEtterTimer,
        tidsrundingMinutter: tidsrundingVerdi,
        arbeidstidVarselTimer: Number(arbeidstidVarsel),
        normKilde: normKilde as "fast" | "kalender",
        pauseReferanse: pauseReferanse as "fastStart" | "ankomst",
        timerRegistreringsmodus: modus,
        fravaerAttesteresAvProsjektleder: fravaerProsjektleder,
      },
      { onSuccess: () => setSkitten(false) },
    );
  }

  const validBeløp =
    startTid && sluttTid && startTid < sluttTid && Number(pauseMin) >= 0;

  return (
    <div className="mt-6 rounded-lg border border-gray-200 bg-white p-6">
      <h2 className="mb-1 text-sm font-semibold text-gray-700">
        {t("firma.innstillinger.standardArbeidstid.tittel")}
      </h2>
      <p className="mb-4 text-xs text-gray-500">
        {t("firma.innstillinger.standardArbeidstid.beskrivelse")}
      </p>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div>
          <label className="mb-1 block text-xs font-medium text-gray-700">
            {t("firma.innstillinger.standardArbeidstid.startTid")}
          </label>
          <input
            type="time"
            value={startTid}
            onChange={(e) => {
              setStartTid(e.target.value);
              setSkitten(true);
            }}
            className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-sitedoc-primary focus:outline-none"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-gray-700">
            {t("firma.innstillinger.standardArbeidstid.sluttTid")}
          </label>
          <input
            type="time"
            value={sluttTid}
            onChange={(e) => {
              setSluttTid(e.target.value);
              setSkitten(true);
            }}
            className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-sitedoc-primary focus:outline-none"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-gray-700">
            {t("firma.innstillinger.standardArbeidstid.pauseMin")}
          </label>
          <input
            type="number"
            min={0}
            max={480}
            value={pauseMin}
            onChange={(e) => {
              setPauseMin(e.target.value);
              setSkitten(true);
            }}
            className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-sitedoc-primary focus:outline-none"
          />
        </div>
      </div>

      {/* 2026-07-08: pause starter X timer inn i skiftet (relativt til skiftstart). */}
      <div className="mt-3 sm:max-w-xs">
        <label className="mb-1 block text-xs font-medium text-gray-700">
          {t("firma.innstillinger.standardArbeidstid.pauseEtter")}
        </label>
        <input
          type="number"
          min={0}
          max={12}
          step={0.5}
          value={pauseEtter}
          onChange={(e) => {
            setPauseEtter(e.target.value);
            setSkitten(true);
          }}
          className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-sitedoc-primary focus:outline-none"
        />
        <p className="mt-1 text-xs text-gray-500">
          {t("firma.innstillinger.standardArbeidstid.pauseEtterHjelp")}
        </p>
      </div>

      {/* T.5: Tidsrunding for picker-input på timer- og maskin-rader. */}
      <div className="mt-3">
        <label className="mb-1 block text-xs font-medium text-gray-700">
          {t("firma.innstillinger.standardArbeidstid.tidsrunding")}
        </label>
        <select
          value={tidsrunding}
          onChange={(e) => {
            setTidsrunding(e.target.value);
            setSkitten(true);
          }}
          className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-sitedoc-primary focus:outline-none sm:max-w-xs"
        >
          <option value="none">
            {t("firma.innstillinger.standardArbeidstid.tidsrundingIngen")}
          </option>
          <option value="15">
            {t("firma.innstillinger.standardArbeidstid.tidsrunding15")}
          </option>
          <option value="30">
            {t("firma.innstillinger.standardArbeidstid.tidsrunding30")}
          </option>
          <option value="60">
            {t("firma.innstillinger.standardArbeidstid.tidsrunding60")}
          </option>
        </select>
        <p className="mt-1 text-xs text-gray-500">
          {t("firma.innstillinger.standardArbeidstid.tidsrundingBeskrivelse")}
        </p>
      </div>

      {/* Slice 4b-2: arbeidstids-varsel-terskel (timer per dagsseddel). */}
      <div className="mt-3 sm:max-w-xs">
        <label className="mb-1 block text-xs font-medium text-gray-700">
          {t("firma.innstillinger.standardArbeidstid.arbeidstidVarsel")}
        </label>
        <input
          type="number"
          min={1}
          max={24}
          value={arbeidstidVarsel}
          onChange={(e) => {
            setArbeidstidVarsel(e.target.value);
            setSkitten(true);
          }}
          className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-sitedoc-primary focus:outline-none"
        />
        <p className="mt-1 text-xs text-gray-500">
          {t("firma.innstillinger.standardArbeidstid.arbeidstidVarselHjelp")}
        </p>
      </div>

      {/* B6 v3 (V16): dagsnorm-kilde — fast (lovnorm) vs kalender (sesong). */}
      <div className="mt-3">
        <label className="mb-1 block text-xs font-medium text-gray-700">
          {t("firma.innstillinger.standardArbeidstid.normKilde")}
        </label>
        <select
          value={normKilde}
          onChange={(e) => {
            setNormKilde(e.target.value);
            setSkitten(true);
          }}
          className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-sitedoc-primary focus:outline-none sm:max-w-xs"
        >
          <option value="fast">
            {t("firma.innstillinger.standardArbeidstid.normKildeFast")}
          </option>
          <option value="kalender">
            {t("firma.innstillinger.standardArbeidstid.normKildeKalender")}
          </option>
        </select>
        <p className="mt-1 text-xs text-gray-500">
          {t("firma.innstillinger.standardArbeidstid.normKildeHjelp")}
        </p>
      </div>

      {/* B3 (V6): pausevinduets referanse — ankomst (etter reise) vs fast start. */}
      <div className="mt-3">
        <label className="mb-1 block text-xs font-medium text-gray-700">
          {t("firma.innstillinger.standardArbeidstid.pauseReferanse")}
        </label>
        <select
          value={pauseReferanse}
          onChange={(e) => {
            setPauseReferanse(e.target.value);
            setSkitten(true);
          }}
          className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-sitedoc-primary focus:outline-none sm:max-w-xs"
        >
          <option value="ankomst">
            {t("firma.innstillinger.standardArbeidstid.pauseReferanseAnkomst")}
          </option>
          <option value="fastStart">
            {t("firma.innstillinger.standardArbeidstid.pauseReferanseFastStart")}
          </option>
        </select>
        <p className="mt-1 text-xs text-gray-500">
          {t("firma.innstillinger.standardArbeidstid.pauseReferanseHjelp")}
        </p>
      </div>

      {/* Prosjektkort L1: visningsmodus for timeføring. Bare visning — timer,
          attestering og lønnsgrunnlag er de samme i begge moduser. */}
      <div className="mt-5 border-t border-gray-100 pt-4">
        <div className="mb-2 flex items-center gap-1.5">
          <span className="text-xs font-medium text-gray-700">
            {t("firma.innstillinger.timeforing.tittel")}
          </span>
          <HjelpIkon tekst={t("firma.innstillinger.timeforing.hjelpIkon")} etikett={t("hjelp.tittel")} />
        </div>
        <div role="radiogroup" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {(["dagskort", "prosjektkort"] as const).map((verdi) => {
            const valgt = modus === verdi;
            return (
              <label
                key={verdi}
                className={`flex cursor-pointer gap-2.5 rounded-lg border p-3 ${
                  valgt ? "border-sitedoc-primary bg-blue-50" : "border-gray-200 hover:border-gray-300"
                }`}
              >
                <input
                  type="radio"
                  name="timerRegistreringsmodus"
                  value={verdi}
                  checked={valgt}
                  onChange={() => {
                    setModus(verdi);
                    setSkitten(true);
                  }}
                  className="mt-0.5 accent-sitedoc-primary"
                />
                <span>
                  <span className="block text-sm font-semibold text-gray-900">
                    {t(`firma.innstillinger.timeforing.${verdi}`)}
                  </span>
                  <span className="mt-0.5 block text-xs text-gray-600">
                    {t(`firma.innstillinger.timeforing.${verdi}Beskrivelse`)}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
        <p className="mt-2 text-xs text-gray-500">
          {t("firma.innstillinger.timeforing.hjelp")}
        </p>

        {/* Kort-id-spec § 11.4 (F1): hvem attesterer fravær uten prosjekt. */}
        <label className="mt-4 flex cursor-pointer items-start gap-2.5">
          <input
            type="checkbox"
            checked={fravaerProsjektleder}
            onChange={(e) => {
              setFravaerProsjektleder(e.target.checked);
              setSkitten(true);
            }}
            className="mt-0.5 accent-sitedoc-primary"
          />
          <span>
            <span className="flex items-center gap-1.5 text-sm font-medium text-gray-900">
              {t("firma.innstillinger.timeforing.fravaerProsjektleder")}
              <HjelpIkon tekst={t("firma.innstillinger.timeforing.fravaerProsjektlederHjelpIkon")} etikett={t("hjelp.tittel")} />
            </span>
            <span className="mt-0.5 block text-xs text-gray-600">
              {t("firma.innstillinger.timeforing.fravaerProsjektlederHint")}
            </span>
          </span>
        </label>
      </div>

      {skitten && startTid >= sluttTid && (
        <p className="mt-2 text-xs text-red-500">
          {t("firma.innstillinger.standardArbeidstid.feilRekkefolge")}
        </p>
      )}

      <div className="mt-4 flex justify-end">
        <KnappMedForklaring
          sperret={(!skitten || !validBeløp) && !oppdater.isPending}
          forklaring={!skitten ? t("sperret.ingenEndringer") : t("sperret.gyldigBelop")}
        >
          <button
            type="button"
            onClick={lagre}
            disabled={!skitten || !validBeløp || oppdater.isPending}
            className="rounded-md bg-sitedoc-primary px-4 py-2 text-sm font-medium text-white hover:bg-sitedoc-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {oppdater.isPending
              ? t("handling.lagrer")
              : t("handling.lagre")}
          </button>
        </KnappMedForklaring>
      </div>

      {oppdater.isError && (
        <p className="mt-3 text-sm text-red-500">
          {t("firma.innstillinger.standardArbeidstid.feil", {
            melding: oppdater.error.message,
          })}
        </p>
      )}
    </div>
  );
}

/**
 * Reise-regelsett (Fase 3 § B). Terskel (min) + retning under/over terskel +
 * om reisetid teller mot overtid + konkret reise-lønnsart. Konfigurerbart fordi
 * terskel/lovlighet er avtale-avhengig (tariff). Reisetid = lønnsart-rad
 * (arbeidstid), ikke avstands-/godtgjørelse-sats.
 */
type ReiseForutsetningerData = {
  oppmotesteder: number;
  byggeplasserMangler: {
    id: string;
    navn: string;
    prosjektId: string;
    prosjektNavn: string;
    manglerPunkt: boolean;
    manglerRadius: boolean;
  }[];
  parTotalt: number;
  parManglerAvstand: number;
  uoppnaaelige: { oppmotested: string; byggeplass: string; prosjekt: string }[];
};

/**
 * POST 2026-11-14 (8) punkt 2 — «Dette må være på plass» øverst i
 * Reise-regelsett. Én linje pr. forutsetning, grønn når den holder, gul/rød
 * med lenke dit den rettes. Blokkerer aldri lagring. Reise-lønnsarten har sin
 * egen status lenger ned (uendret).
 */
function ReiseForutsetninger({
  data,
  beregner,
  onBeregn,
}: {
  data: ReiseForutsetningerData;
  beregner: boolean;
  onBeregn: () => void;
}) {
  const { t } = useTranslation();
  const ingenOppmotested = data.oppmotesteder === 0;
  const parMangler = data.parManglerAvstand > 0;
  const parOk = !ingenOppmotested && !parMangler && data.uoppnaaelige.length === 0;

  return (
    <div className="mb-4 rounded-md border border-gray-200 p-4" data-testid="reise-forutsetninger">
      <h3 className="mb-2 text-sm font-medium text-gray-700">
        {t("firma.innstillinger.reise.forutsetninger.tittel")}
      </h3>
      <ul className="space-y-2 text-sm">
        <li className="flex items-start gap-2">
          <ForutsetningPrikk niva={ingenOppmotested ? "rod" : "ok"} />
          <span className={ingenOppmotested ? "text-red-700" : "text-gray-700"}>
            {ingenOppmotested
              ? t("firma.innstillinger.reise.forutsetninger.ingenOppmotested")
              : t("firma.innstillinger.reise.forutsetninger.oppmotesteder", {
                  antall: data.oppmotesteder,
                })}{" "}
            <Link href="/dashbord/firma/oppmotesteder" className="text-sitedoc-primary hover:underline">
              {t("firma.innstillinger.reise.forutsetninger.tilOppmotesteder")}
            </Link>
          </span>
        </li>

        <li className="flex items-start gap-2">
          <ForutsetningPrikk niva={data.byggeplasserMangler.length > 0 ? "gul" : "ok"} />
          <div className={data.byggeplasserMangler.length > 0 ? "text-amber-800" : "text-gray-700"}>
            {data.byggeplasserMangler.length > 0
              ? t("firma.innstillinger.reise.forutsetninger.byggeplasserMangler", {
                  antall: data.byggeplasserMangler.length,
                })
              : t("firma.innstillinger.reise.forutsetninger.byggeplasserOk")}
            {data.byggeplasserMangler.length > 0 && (
              <ul className="mt-1 space-y-0.5 text-xs">
                {data.byggeplasserMangler.map((b) => (
                  <li key={b.id}>
                    <Link
                      href={`/dashbord/oppsett/byggeplasser?prosjekt=${b.prosjektId}`}
                      className="text-sitedoc-primary hover:underline"
                    >
                      {b.navn} ({b.prosjektNavn})
                    </Link>{" "}
                    —{" "}
                    {b.manglerPunkt && b.manglerRadius
                      ? t("firma.innstillinger.reise.forutsetninger.manglerPunktOgRadius")
                      : b.manglerPunkt
                        ? t("firma.innstillinger.reise.forutsetninger.manglerPunkt")
                        : t("firma.innstillinger.reise.forutsetninger.manglerRadius")}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </li>

        {!ingenOppmotested && data.parTotalt > 0 && (
          <li className="flex items-start gap-2">
            <ForutsetningPrikk niva={parOk ? "ok" : data.uoppnaaelige.length > 0 ? "rod" : "gul"} />
            <div className={parOk ? "text-gray-700" : "text-amber-800"}>
              {parMangler ? (
                <>
                  {t("firma.innstillinger.reise.forutsetninger.parMangler", {
                    antall: data.parManglerAvstand,
                  })}{" "}
                  <button
                    type="button"
                    onClick={onBeregn}
                    disabled={beregner}
                    className="text-sitedoc-primary hover:underline disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {beregner
                      ? t("firma.innstillinger.reise.matriseBeregner")
                      : t("firma.innstillinger.reise.matriseBeregn")}
                  </button>
                </>
              ) : (
                t("firma.innstillinger.reise.forutsetninger.parOk", { antall: data.parTotalt })
              )}
              {" "}
              <Link
                href="/dashbord/firma/oppmotesteder?fane=avstander"
                className="text-sitedoc-primary hover:underline"
              >
                {t("firma.avstander.seAvstander")}
              </Link>
              {data.uoppnaaelige.length > 0 && (
                <div className="mt-1 text-red-700">
                  {t("firma.innstillinger.reise.forutsetninger.uoppnaaelige", {
                    antall: data.uoppnaaelige.length,
                  })}
                  <ul className="mt-0.5 space-y-0.5 text-xs">
                    {data.uoppnaaelige.map((u) => (
                      <li key={`${u.oppmotested}|${u.byggeplass}|${u.prosjekt}`}>
                        {u.oppmotested} → {u.byggeplass} ({u.prosjekt})
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </li>
        )}
      </ul>
    </div>
  );
}

function ForutsetningPrikk({ niva }: { niva: "ok" | "gul" | "rod" }) {
  const farge =
    niva === "ok" ? "bg-sitedoc-success" : niva === "gul" ? "bg-amber-500" : "bg-red-500";
  return <span aria-hidden className={`mt-1.5 inline-block h-2 w-2 shrink-0 rounded-full ${farge}`} />;
}

function ReiseSeksjon() {
  const { t } = useTranslation();
  const { valgtFirma } = useFirma();
  const orgId = valgtFirma?.id;

  const { data: setting } = trpc.organisasjon.hentSetting.useQuery(
    { organizationId: orgId! },
    { enabled: !!orgId },
  );
  // Reise-lønnsart velges fra firmaets ordinaer-arter (timeførte, ikke diett/godtgjørelse).
  // Send valgt firma eksplisitt — uten organizationId faller serveren tilbake på
  // brukerens EGET firma (resolverOrgFraInput), mens innstillingen lagres på valgtFirma.
  const { data: lonnsarter } = trpc.timer.lonnsart.list.useQuery(
    { organizationId: orgId! },
    { enabled: !!orgId },
  );
  const utils = trpc.useUtils();

  const oppdater = trpc.organisasjon.oppdaterSetting.useMutation({
    onSuccess: () => {
      utils.organisasjon.hentSetting.invalidate();
    },
  });

  // R3: on-demand full firma-backfill av reisetid-matrisen (kontor × byggeplass).
  // Invalider setting så «avstand mangler for N par»-tellingen oppdateres etter
  // en beregning (reise-terskel-km).
  const beregnMatrise = trpc.oppmotested.beregnMatrise.useMutation({
    onSuccess: () => {
      utils.organisasjon.hentSetting.invalidate();
      utils.organisasjon.hentReiseForutsetninger.invalidate();
    },
  });

  // POST (8) punkt 2: «Dette må være på plass» — det reiseberegningen avhenger
  // av som rettes på andre sider (oppmøtesteder, byggeplasser, avstandsmatrise).
  const { data: forutsetninger } = trpc.organisasjon.hentReiseForutsetninger.useQuery(
    { organizationId: orgId! },
    { enabled: !!orgId },
  );

  // Varselet gjelder bare når Timer er aktiv for firmaet — er modulen av, er
  // reise-lønnsart-oppsettet irrelevant og meldingen ville vært støy (samme
  // effektivTilstand-resolver som TilgangPolicySeksjon bruker).
  const { data: modulTilstand } = trpc.modul.effektivTilstand.useQuery(
    { firmaId: orgId!, slugs: ["timer"] },
    { enabled: !!orgId },
  );

  const [terskel, setTerskel] = useState<string>("30");
  // Reise-terskel-km: enhet-velger + km-input (desimal km). Minutter og km
  // holdes i hvert sitt state så bytte av enhet ikke tvinger tapstall.
  const [enhet, setEnhet] = useState<string>("minutter");
  const [terskelKm, setTerskelKm] = useState<string>("");
  const [underType, setUnderType] = useState<string>("arbeidstid");
  const [overType, setOverType] = useState<string>("reisetid");
  // LAG 2 (C5): `tellerOvertid`-state fjernet — reisetid er aldri overtid (V1).
  const [lonnsartId, setLonnsartId] = useState<string>("");
  const [skitten, setSkitten] = useState(false);
  // Reise-avstandsskala (grensepunkter): redigerbare rader (km-input + art-valg;
  // "" = hull). Egen lagre-knapp — settet byttes atomisk (replace-all).
  const [grenseRader, setGrenseRader] = useState<
    { grenseKm: string; lonnsartId: string }[]
  >([]);
  const [grenseSkitten, setGrenseSkitten] = useState(false);

  const settGrenser = trpc.organisasjon.settReiseGrensepunkter.useMutation({
    onSuccess: () => {
      utils.organisasjon.hentSetting.invalidate();
      setGrenseSkitten(false);
    },
  });

  useEffect(() => {
    if (setting) {
      setTerskel(String(setting.reiseTerskelMin));
      setEnhet(setting.reiseTerskelEnhet);
      // Meter → km for visning (7500 → "7.5"). null = ingen km-terskel satt.
      setTerskelKm(
        setting.reiseTerskelM != null ? String(setting.reiseTerskelM / 1000) : "",
      );
      setUnderType(setting.reiseUnderTerskelType);
      setOverType(setting.reiseOverTerskelType);
      // LAG 2 (C5): reisetidTellerOvertid leses ikke lenger inn (avkrysning fjernet).
      setLonnsartId(setting.reiseLonnsartId ?? "");
      setSkitten(false);
      // Grensepunkter (allerede sortert stigende fra server) → km-visning.
      setGrenseRader(
        (setting.reiseGrenser ?? []).map((g) => ({
          grenseKm: String(g.grenseM / 1000),
          lonnsartId: g.lonnsartId ?? "",
        })),
      );
      setGrenseSkitten(false);
    }
  }, [setting]);

  if (!setting || !orgId) return null;

  // Kun ordinaer-arter (reisetid er timeført arbeidstid, ikke diett/feriepenger).
  const reiseArtKandidater = (
    (lonnsarter ?? []) as unknown as Array<{ id: string; navn: string; type: string; aktiv: boolean }>
  ).filter((l) => l.type === "ordinaer" && l.aktiv);

  // Reise-lønnsart-varsel (server teller, klienten viser). Gates på Timer aktiv.
  // Har firmaet valgt en art eksplisitt (reiseLonnsartId), er alt entydig →
  // stille uansett antall treff. Ellers: 0 treff = ingen art tolkes som reise
  // (rødt, automatisk reisetid føres aldri); ≥2 = tvetydig (amber, velg én);
  // nøyaktig 1 = stille (A.Markussens tilstand).
  const timerAktiv = modulTilstand?.timer === true;
  const antallReiseTreff = setting.reiseLonnsartMatchAntall;
  const reiseArtValgt = !!setting.reiseLonnsartId;
  // Reise-avstandsskala (grensepunkter): når firmaet har bånd som peker på en art,
  // er navne-match-tvetydigheten løst deterministisk → skjul 0/≥2-varslene (samme
  // demping som reiseArtValgt). Et sett med kun hull (alle lonnsartId null) demper
  // ikke — det ruter ingen reise noe sted.
  const harBånd = (setting.reiseGrenser ?? []).some((g) => g.lonnsartId != null);
  const visIngenReiseArt =
    timerAktiv && !reiseArtValgt && !harBånd && antallReiseTreff === 0;
  const visTvetydigReiseArt =
    timerAktiv && !reiseArtValgt && !harBånd && antallReiseTreff >= 2;
  // Ordre (11) C: reise som føres som arbeidstid (under eller over terskel) lander
  // på firmaets standard ordinære lønnsart (delt `klassifiserManuellReise`). Mangler
  // den, kan raden ikke lagres → varsellinje med lenke til feltet (stjerna).
  const manglerStandardArt =
    timerAktiv &&
    (underType === "arbeidstid" || overType === "arbeidstid") &&
    !((lonnsarter ?? []) as unknown as Array<{ aktiv: boolean; erStandardvalg: boolean }>).some(
      (l) => l.aktiv && l.erStandardvalg,
    );

  // Ordre (6): status for «+ Reise» fra SAMME resolver som knappen (live mot
  // nedtrekkets verdi). Nedtrekket grupperes: «Foreslått» = navne-treff,
  // deretter «Andre lønnsarter».
  const reiseForeslatt = reiseLonnsartKandidater(reiseArtKandidater);
  const reiseForeslattIder = new Set(reiseForeslatt.map((l) => l.id));
  const reiseAndre = reiseArtKandidater.filter((l) => !reiseForeslattIder.has(l.id));
  const reiseAutoArt = reiseForeslatt.length === 1 ? reiseForeslatt[0]! : null;
  const reiseKnapp = løsReiseKnappLonnsart(lonnsartId || null, reiseArtKandidater);
  const reiseKnappNavn =
    reiseKnapp.status === "valgt" || reiseKnapp.status === "automatisk"
      ? (reiseArtKandidater.find((l) => l.id === reiseKnapp.lonnsartId)?.navn ?? "")
      : "";
  const reiseStatusTekst =
    harBånd && reiseKnappNavn
      ? t("firma.innstillinger.reise.statusBaand", { navn: reiseKnappNavn })
      : reiseKnapp.status === "valgt"
        ? t("firma.innstillinger.reise.statusValgt", { navn: reiseKnappNavn })
        : reiseKnapp.status === "automatisk"
          ? t("firma.innstillinger.reise.statusAutomatisk", { navn: reiseKnappNavn })
          : reiseKnapp.status === "flere"
            ? t("firma.innstillinger.reise.statusFlere")
            : t("firma.innstillinger.reise.statusIngen");
  const reiseStatusOk = reiseKnapp.status === "valgt" || reiseKnapp.status === "automatisk";

  // C5 (V14): datagrunnlag-tomhet synlig på matrise-flaten. H21 gikk uoppdaget i
  // fire måneder fordi disse tallene aldri ble vist. To uavhengige mangler:
  //  (1) byggeplasser i aktive prosjekter uten eget punkt → ingen reise beregnes
  //      (prosjekt-arven er fjernet i C1), gjelder uansett terskelenhet.
  //  (2) par markert uoppnåelig (ingen kjørbar rute) → reise kan ikke beregnes dit.

  function lagre() {
    const min = Number(terskel);
    if (Number.isNaN(min) || min < 0 || min > 1440) return;
    // km-terskel: parse desimal-km (godta både «7,5» og «7.5») → meter.
    let terskelM: number | null = null;
    if (enhet === "km") {
      const km = Number(terskelKm.replace(",", "."));
      if (Number.isNaN(km) || km < 0 || km > 1000) return;
      terskelM = Math.round(km * 1000);
    }
    oppdater.mutate(
      {
        organizationId: orgId!,
        reiseTerskelMin: min,
        reiseTerskelEnhet: enhet as "minutter" | "km",
        // Send km-terskel kun når enhet er km; ellers rør den ikke (bevar verdi).
        ...(enhet === "km" ? { reiseTerskelM: terskelM } : {}),
        reiseUnderTerskelType: underType as "arbeidstid" | "reisetid",
        reiseOverTerskelType: overType as "arbeidstid" | "reisetid",
        // LAG 2 (C5): reisetidTellerOvertid sendes ikke lenger (V1). api beholder
        // kolonnen (to-stegs), men verdien har ingen virkning på overtidsgrunnlaget.
        reiseLonnsartId: lonnsartId === "" ? null : lonnsartId,
      },
      { onSuccess: () => setSkitten(false) },
    );
  }

  // Grensepunkter → meter (godta «7,5» og «7.5»). Ugyldig km hoppes over ved
  // lagring (rad uten tall er en halvutfylt kladd). null-lønnsart = hull.
  const grenserSomMeter = grenseRader
    .map((r) => ({
      grenseM: Math.round(Number(r.grenseKm.replace(",", ".")) * 1000),
      lonnsartId: r.lonnsartId === "" ? null : r.lonnsartId,
    }))
    .filter((r) => Number.isFinite(r.grenseM) && r.grenseM >= 0);
  // Duplikat-grense (blokkerer lagring — DB-unik ville uansett avvist).
  const grenseDuplikat =
    new Set(grenserSomMeter.map((r) => r.grenseM)).size !==
    grenserSomMeter.length;
  // Hull-varsel (synlig, ikke blokkerende): et grensepunkt uten art skaper et
  // hull der reisen faller tilbake på reise-lønnsart/navne-match. Kan være
  // tilsiktet (tak over øverste bånd), så bare informer.
  const harHull = grenserSomMeter.some((r) => r.lonnsartId == null);

  function lagreGrenser() {
    if (grenseDuplikat) return;
    settGrenser.mutate({
      organizationId: orgId!,
      // Sorter stigende så lagret rekkefølge matcher visning; resolveren er
      // uansett rekkefølge-uavhengig.
      grenser: [...grenserSomMeter].sort((a, b) => a.grenseM - b.grenseM),
    });
  }

  return (
    <div id="reise-regelsett" className="mt-6 scroll-mt-24 rounded-lg border border-gray-200 bg-white p-6">
      <h2 className="mb-1 text-sm font-semibold text-gray-700">
        {t("firma.innstillinger.reise.tittel")}
      </h2>
      <p className="mb-4 text-xs text-gray-500">
        {t("firma.innstillinger.reise.beskrivelse")}
      </p>

      {timerAktiv && forutsetninger && (
        <ReiseForutsetninger
          data={forutsetninger}
          beregner={beregnMatrise.isPending}
          onBeregn={() => beregnMatrise.mutate({ organizationId: orgId })}
        />
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label className="mb-1 block text-xs font-medium text-gray-700">
            {t("firma.innstillinger.reise.enhet")}
          </label>
          <select
            value={enhet}
            onChange={(e) => {
              setEnhet(e.target.value);
              setSkitten(true);
            }}
            className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-sitedoc-primary focus:outline-none"
          >
            <option value="minutter">
              {t("firma.innstillinger.reise.enhetMinutter")}
            </option>
            <option value="km">{t("firma.innstillinger.reise.enhetKm")}</option>
          </select>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-gray-700">
            {enhet === "km"
              ? t("firma.innstillinger.reise.terskelKm")
              : t("firma.innstillinger.reise.terskel")}
          </label>
          {enhet === "km" ? (
            <input
              type="number"
              min={0}
              max={1000}
              step={0.1}
              value={terskelKm}
              onChange={(e) => {
                setTerskelKm(e.target.value);
                setSkitten(true);
              }}
              className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-sitedoc-primary focus:outline-none"
            />
          ) : (
            <input
              type="number"
              min={0}
              max={1440}
              value={terskel}
              onChange={(e) => {
                setTerskel(e.target.value);
                setSkitten(true);
              }}
              className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-sitedoc-primary focus:outline-none"
            />
          )}
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-gray-700">
            {t("firma.innstillinger.reise.underType")}
          </label>
          <select
            value={underType}
            onChange={(e) => {
              setUnderType(e.target.value);
              setSkitten(true);
            }}
            className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-sitedoc-primary focus:outline-none"
          >
            <option value="arbeidstid">{t("firma.innstillinger.reise.somArbeidstid")}</option>
            <option value="reisetid">{t("firma.innstillinger.reise.somReisetid")}</option>
          </select>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-gray-700">
            {t("firma.innstillinger.reise.overType")}
          </label>
          <select
            value={overType}
            onChange={(e) => {
              setOverType(e.target.value);
              setSkitten(true);
            }}
            className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-sitedoc-primary focus:outline-none"
          >
            <option value="arbeidstid">{t("firma.innstillinger.reise.somArbeidstid")}</option>
            <option value="reisetid">{t("firma.innstillinger.reise.somReisetid")}</option>
          </select>
        </div>
      </div>

      {manglerStandardArt && (
        <p className="mt-3 text-xs font-medium text-amber-700" data-testid="reise-mangler-standardart">
          {t("firma.innstillinger.reise.manglerStandardArt")}{" "}
          <Link href="/dashbord/firma/timer/lonnsarter" className="underline hover:text-amber-900">
            {t("firma.innstillinger.reise.settStandardArt")}
          </Link>
        </p>
      )}

      {/* Forklarer hva «Under/Over terskel»-valgene faktisk gjør med timene —
          hvilken lønnsart de havner på (Kenneth-krav: forklar, ikke konfigurer). */}
      <div className="mt-3 space-y-1 rounded-md border border-gray-100 bg-gray-50 p-3 text-xs text-gray-600">
        <p>{t("firma.innstillinger.reise.forklarArbeidstid")}</p>
        <p>{t("firma.innstillinger.reise.forklarReisetid")}</p>
      </div>

      {visIngenReiseArt && (
        <div className="mt-4 rounded-md border border-red-200 bg-red-50 p-4">
          <p className="text-sm text-red-800">
            {t("firma.innstillinger.reise.varselIngenArt")}
          </p>
        </div>
      )}
      {visTvetydigReiseArt && (
        <div className="mt-4 rounded-md border border-amber-200 bg-amber-50 p-4">
          <p className="text-sm text-amber-800">
            {t("firma.innstillinger.reise.varselTvetydigArt")}
          </p>
        </div>
      )}

      <div className="mt-3 sm:max-w-xs">
        <label className="mb-1 block text-xs font-medium text-gray-700">
          {t("firma.innstillinger.reise.lonnsart")}
        </label>
        <select
          value={lonnsartId}
          onChange={(e) => {
            setLonnsartId(e.target.value);
            setSkitten(true);
          }}
          className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-sitedoc-primary focus:outline-none"
        >
          <option value="">
            {reiseAutoArt
              ? t("firma.innstillinger.reise.lonnsartAutoMed", { navn: reiseAutoArt.navn })
              : t("firma.innstillinger.reise.lonnsartAuto")}
          </option>
          {reiseForeslatt.length > 0 && (
            <optgroup label={t("firma.innstillinger.reise.gruppeForeslatt")}>
              {reiseForeslatt.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.navn}
                </option>
              ))}
            </optgroup>
          )}
          {reiseAndre.length > 0 && (
            <optgroup label={t("firma.innstillinger.reise.gruppeAndre")}>
              {reiseAndre.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.navn}
                </option>
              ))}
            </optgroup>
          )}
        </select>
        <p
          className={`mt-1 text-xs font-medium ${reiseStatusOk ? "text-gray-700" : "text-amber-700"}`}
          data-testid="reise-status"
        >
          {reiseStatusTekst}
        </p>
        <p className="mt-1 text-xs text-gray-500">
          {t("firma.innstillinger.reise.lonnsartHjelp")}
        </p>
        <Link
          href="/dashbord/firma/timer/lonnsarter"
          className="mt-1 inline-block text-xs font-medium text-sitedoc-primary hover:underline"
        >
          {t("firma.innstillinger.reise.seLonnsarter")}
        </Link>
      </div>

      {/* LAG 2 (C5, V1/V2): «Reisetid teller mot overtid» er fjernet — reisetid er
          ALDRI overtid (Kenneth 2026-10-01). Serveren ekskluderer reise fra
          overtidsgrunnlaget uansett; avkrysningen hadde ingen virkning lenger.
          Kolonnen beholdes i DB/api til en senere release (to-stegs-policy). */}

      <div className="mt-4 flex justify-end">
        <KnappMedForklaring sperret={!skitten && !oppdater.isPending} forklaring={t("sperret.ingenEndringer")}>
          <button
            type="button"
            onClick={lagre}
            disabled={!skitten || oppdater.isPending}
            className="rounded-md bg-sitedoc-primary px-4 py-2 text-sm font-medium text-white hover:bg-sitedoc-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {oppdater.isPending ? t("handling.lagrer") : t("handling.lagre")}
          </button>
        </KnappMedForklaring>
      </div>

      {oppdater.isError && (
        <p className="mt-3 text-sm text-red-500">{oppdater.error.message}</p>
      )}

      {/* Reise-avstandsskala (grensepunkter). Hvert punkt: fra og med X km føres
          reisen på valgt art, til neste punkt tar over. "Ingen (hull)" = reisen
          faller tilbake på reise-lønnsart over den grensen. */}
      <div className="mt-6 border-t border-gray-100 pt-4">
        <h3 className="mb-1 text-sm font-medium text-gray-700">
          {t("firma.innstillinger.reise.baandTittel")}
        </h3>
        <p className="mb-3 text-xs text-gray-500">
          {t("firma.innstillinger.reise.baandBeskrivelse")}
        </p>

        {grenseRader.length === 0 ? (
          <p className="mb-3 text-xs italic text-gray-400">
            {t("firma.innstillinger.reise.baandTom")}
          </p>
        ) : (
          <div className="space-y-2">
            {grenseRader.map((rad, i) => (
              <div key={i} className="flex items-end gap-2">
                <div className="w-28">
                  {i === 0 && (
                    <label className="mb-1 block text-xs font-medium text-gray-700">
                      {t("firma.innstillinger.reise.baandFraKm")}
                    </label>
                  )}
                  <input
                    type="number"
                    min={0}
                    max={1000}
                    step={0.1}
                    value={rad.grenseKm}
                    onChange={(e) => {
                      setGrenseRader(
                        grenseRader.map((r, j) =>
                          j === i ? { ...r, grenseKm: e.target.value } : r,
                        ),
                      );
                      setGrenseSkitten(true);
                    }}
                    className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-sitedoc-primary focus:outline-none"
                  />
                </div>
                <div className="flex-1">
                  {i === 0 && (
                    <label className="mb-1 block text-xs font-medium text-gray-700">
                      {t("firma.innstillinger.reise.baandArt")}
                    </label>
                  )}
                  <select
                    value={rad.lonnsartId}
                    onChange={(e) => {
                      setGrenseRader(
                        grenseRader.map((r, j) =>
                          j === i ? { ...r, lonnsartId: e.target.value } : r,
                        ),
                      );
                      setGrenseSkitten(true);
                    }}
                    className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-sitedoc-primary focus:outline-none"
                  >
                    <option value="">
                      {t("firma.innstillinger.reise.baandHull")}
                    </option>
                    {reiseArtKandidater.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.navn}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setGrenseRader(grenseRader.filter((_, j) => j !== i));
                    setGrenseSkitten(true);
                  }}
                  className="rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-600 hover:bg-gray-50"
                  aria-label={t("handling.slett")}
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        )}

        <button
          type="button"
          onClick={() => {
            setGrenseRader([...grenseRader, { grenseKm: "", lonnsartId: "" }]);
            setGrenseSkitten(true);
          }}
          className="mt-3 rounded-md border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
        >
          {t("firma.innstillinger.reise.baandLeggTil")}
        </button>

        {harHull && (
          <p className="mt-3 text-xs text-amber-700">
            {t("firma.innstillinger.reise.baandHullVarsel")}
          </p>
        )}
        {grenseDuplikat && (
          <p className="mt-3 text-xs text-red-600">
            {t("firma.innstillinger.reise.baandDuplikat")}
          </p>
        )}

        <div className="mt-4 flex justify-end">
          <KnappMedForklaring
            sperret={(!grenseSkitten || grenseDuplikat) && !settGrenser.isPending}
            forklaring={!grenseSkitten ? t("sperret.ingenEndringer") : t("sperret.grenseDuplikat")}
          >
            <button
              type="button"
              onClick={lagreGrenser}
              disabled={!grenseSkitten || grenseDuplikat || settGrenser.isPending}
              className="rounded-md bg-sitedoc-primary px-4 py-2 text-sm font-medium text-white hover:bg-sitedoc-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {settGrenser.isPending ? t("handling.lagrer") : t("handling.lagre")}
            </button>
          </KnappMedForklaring>
        </div>
        {settGrenser.isError && (
          <p className="mt-3 text-sm text-red-500">{settGrenser.error.message}</p>
        )}
      </div>

      <div className="mt-6 border-t border-gray-100 pt-4">
        <h3 className="mb-1 text-sm font-medium text-gray-700">
          {t("firma.innstillinger.reise.matriseTittel")}
        </h3>
        <p className="mb-3 text-xs text-gray-500">
          {t("firma.innstillinger.reise.matriseBeskrivelse")}
        </p>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => beregnMatrise.mutate({ organizationId: orgId! })}
            disabled={beregnMatrise.isPending}
            className="rounded-md border border-sitedoc-primary px-4 py-2 text-sm font-medium text-sitedoc-primary hover:bg-sitedoc-primary/5 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {beregnMatrise.isPending
              ? t("firma.innstillinger.reise.matriseBeregner")
              : t("firma.innstillinger.reise.matriseBeregn")}
          </button>
          {beregnMatrise.isSuccess && (
            <span className="text-xs text-sitedoc-success">
              {t("firma.innstillinger.reise.matriseFerdig", {
                antall: beregnMatrise.data.rader,
              })}
            </span>
          )}
          {beregnMatrise.isError && (
            <span className="text-xs text-red-500">
              {beregnMatrise.error.message}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

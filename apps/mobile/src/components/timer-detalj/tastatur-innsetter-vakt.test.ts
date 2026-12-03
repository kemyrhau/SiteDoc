import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Vakt (16b, 2026-11-06): tastaturet dekket felt i raddialogene fordi
 * `KeyboardAvoidingView` med `keyboardVerticalOffset={0}` løftet for lite i
 * pageSheet-modaler. Modalene her skal bruke `TastaturScrollView` (eller
 * `automaticallyAdjustKeyboardInsets` på rullelisten). Ren kildeskanning.
 */
const DIR = __dirname;

function utenKommentarer(kilde: string): string {
  return kilde.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

const filer = readdirSync(DIR)
  .filter((navn) => /\.tsx$/.test(navn) && !/\.test\.tsx$/.test(navn))
  .map((navn) => ({ navn, kilde: utenKommentarer(readFileSync(join(DIR, navn), "utf8")) }));

describe("tastatur-innsetter-vakt (timer-detalj)", () => {
  it("ingen KeyboardAvoidingView eller keyboardVerticalOffset={0}", () => {
    const brudd = filer
      .filter(({ kilde }) => /KeyboardAvoidingView|keyboardVerticalOffset=\{0\}/.test(kilde))
      .map(({ navn }) => navn);
    expect(brudd).toEqual([]);
  });

  it("modaler med tekst-/tallfelt ruller over tastaturet", () => {
    const brudd = filer
      .filter(({ kilde }) => /<Modal[\s>]/.test(kilde) && /<TextInput[\s>]/.test(kilde))
      .filter(({ kilde }) => !/<TastaturScrollView[\s>]|automaticallyAdjustKeyboardInsets/.test(kilde))
      .map(({ navn }) => navn);
    expect(brudd).toEqual([]);
  });

  it("hver rulleliste med keyboardShouldPersistTaps har insets-justering", () => {
    // Props kan inneholde `=>`, så taggen avgrenses bakover fra propen til
    // nærmeste `<ScrollView`/`<FlatList`, ikke med en `[^>]*`-regex.
    const brudd = filer.flatMap(({ navn, kilde }) =>
      [...kilde.matchAll(/keyboardShouldPersistTaps/g)]
        .map((m) => {
          const for_ = kilde.slice(0, m.index);
          const start = Math.max(for_.lastIndexOf("<ScrollView"), for_.lastIndexOf("<FlatList"));
          return kilde.slice(start, m.index);
        })
        .filter((tagg) => !tagg.includes("automaticallyAdjustKeyboardInsets"))
        .map(() => navn),
    );
    expect(brudd).toEqual([]);
  });

  it("TastaturScrollView slår på insets-justering og beholder handled-taps", () => {
    const kilde = readFileSync(join(DIR, "TastaturScrollView.tsx"), "utf8");
    expect(kilde).toMatch(/automaticallyAdjustKeyboardInsets/);
    expect(kilde).toMatch(/keyboardShouldPersistTaps="handled"/);
  });
});

/**
 * R33-T (Kenneth 2026-12-03, «Tastaturet skal ikke skjule felt eller Lagre»): skjemaets
 * Lagre står i linja over tastaturet, og hvert tekstfelt i skjemaet har linja, så Lagre
 * alltid kan trykkes. RETUR R33-T (simulator): Fabric kobler en `InputAccessoryView` til
 * bare ÉN tekstinput med samme `nativeID` — hvert felt har derfor sin egen linje
 * (`TastaturTekstInput`, unik id), og ingen skjemaer deler en fast id.
 */
describe("R33-T — Lagre over tastaturet", () => {
  const SKJEMA = [
    "TimerSeksjon.tsx",
    "TilleggSeksjon.tsx",
    "UtleggSeksjon.tsx",
    "MaskinSeksjon.tsx",
    "SplittRadModal.tsx",
    "KortVareforbrukModal.tsx",
    "ArbeidstidSeksjon.tsx",
    "BekreftDagRadTillegg.tsx",
    "prosjektkort/FravaerKortModal.tsx",
  ];
  const les = (navn: string) => utenKommentarer(readFileSync(join(DIR, navn), "utf8"));

  it.each(SKJEMA)("%s: skjemaets lagre går til hvert felts linje, ingen delt id", (navn) => {
    const kilde = les(navn);
    expect(kilde).toMatch(/const tastaturLagre: TastaturLagre \| undefined =/);
    const felt = kilde.split("<TastaturTekstInput").slice(1).map((b) => b.slice(0, b.indexOf("/>")));
    expect(felt.length).toBeGreaterThan(0);
    for (const f of felt) expect(f).toContain("tastaturLagre={tastaturLagre}");
    // Fast, delt id er feilen fra simulatoren: bare første felt fikk linja.
    expect(kilde).not.toContain("inputAccessoryViewID={TASTATUR_FERDIG_ID}");
    expect(kilde).not.toMatch(/<TastaturFerdig[\s>]/);
  });

  it("Del opp: delradene og «Følger med» får Lagre som prop", () => {
    expect(les("SplittRadModal.tsx").match(/tastaturLagre=\{tastaturLagre\}/g)?.length).toBeGreaterThanOrEqual(8);
    expect(les("FolgerMedSeksjon.tsx")).toContain("tastaturLagre={p.tastaturLagre}");
  });

  it("TastaturTekstInput: egen linje med unik id rett etter feltet; autofokus etter montering (iOS)", () => {
    const kilde = les("TastaturFerdig.tsx");
    expect(kilde).toContain("const id = `${TASTATUR_FERDIG_ID}-${useId()}`;");
    expect(kilde).toMatch(
      /<TextInput[\s\S]*?inputAccessoryViewID=\{ios \? id : undefined\}\s*\/>\s*\{ios \? <TastaturFerdig id=\{id\}/,
    );
    expect(kilde).toContain("autoFocus={ios ? false : autoFocus}");
    expect(kilde).toMatch(/setTimeout\(\(\) => indre\.current\?\.focus\(\), 0\)/);
  });

  it("TastaturFerdig viser Lagre bare med lagre, og lukker tastaturet før lagring", () => {
    const kilde = les("TastaturFerdig.tsx");
    expect(kilde).toMatch(/\{lagre \? \(/);
    expect(kilde).toMatch(/Keyboard\.dismiss\(\);\s*lagre\.onPress\(\);/);
    expect(kilde).toContain("disabled={lagre.deaktivert}");
  });

  it.each([
    ["TimerSeksjon.tsx", "placeholder={!erReiseFlagg && forende ? forende : t(\"timer.radBeskrivelsePlaceholder\")}"],
    ["TilleggSeksjon.tsx", "onChangeText={setKommentar}"],
    ["UtleggSeksjon.tsx", "onChangeText={setKommentar}"],
    ["ArbeidstidSeksjon.tsx", "onChangeText={setNyBeskrivelse}"],
    ["prosjektkort/FravaerKortModal.tsx", "onChangeText={setBeskrivelse}"],
    ["BekreftDagRadTillegg.tsx", "onChangeText={setTekst}"],
  ])("%s: tekstfeltet har linja over tastaturet", (navn, kjennetegn) => {
    const kilde = les(navn);
    const i = kilde.indexOf(kjennetegn);
    expect(i).toBeGreaterThan(0);
    const tagg = kilde.slice(kilde.lastIndexOf("<TastaturTekstInput", i), kilde.indexOf("/>", i));
    expect(tagg).toContain("tastaturLagre={tastaturLagre}");
  });

  it("FraTilTidFelt: trykk utenfor tidsvelgeren lagrer valgt tid (første Lagre svelges ikke)", () => {
    const kilde = les("FraTilTidFelt.tsx");
    expect(kilde).toMatch(
      /className="flex-1 justify-end bg-black\/40"\s*onPress=\{\(\) => \{\s*commit\(utkast, aktiv\);\s*setAktiv\(null\);/,
    );
  });

  it("tillegg: knapper ved høyst 7 valg, velgeren med søk over det", () => {
    const kilde = les("TilleggSeksjon.tsx");
    expect(kilde).toContain("export const TILLEGG_KNAPPER_MAKS = 7;");
    expect(kilde).toContain("liste.length > 0 && liste.length <= TILLEGG_KNAPPER_MAKS ? liste : null");
    expect(kilde).toContain("{tilleggListe.length > TILLEGG_KNAPPER_MAKS && (");
    expect(kilde).toMatch(/onPress=\{\(\) => setValgtTilleggId\(tl\.id\)\}/);
  });
});

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect } from "vitest";

// ORDRE 34 — dagskortet (`app/timer/[id].tsx`) isoleres fra Bekreft dag
// (Kenneth 2026-11-07). Nye props på delte komponenter har standard = dagens
// atferd, og dagskortet sender dem aldri. Vakten FEILER hvis noen fører
// Bekreft dag-propsene inn i dagskortet eller snur standardverdien.

const her = dirname(fileURLToPath(import.meta.url));
const les = (...del: string[]) => readFileSync(join(her, ...del), "utf-8");

const DAGSKORT = les("../../../app/timer/[id].tsx");
const MODAL = les("KortVareforbrukModal.tsx");
const MASKIN = les("MaskinSeksjon.tsx");
const PROSJEKTGRUPPE = les("ProsjektGruppe.tsx");

const BEKREFT_DAG_PROPS = [
  "forblirApen",
  "fortIDag",
  "overtidValg",
  "overtidFra",
  "overtidLonnsartId",
  "stegOvertidFra",
  // DEL 5 (glemt dag, Kenneth 2026-11-12): kun Bekreft dag.
  "sluttGodkjent",
  "rettetSluttIso",
  "bekreftSperre",
  "stegSluttIso",
  "visSluttTid",
  "estimerGlemtSlutt",
  "delvisSendt",
  "sendteDatoer",
  "kortPrDato",
  // ORDRE (27b) V5a: overtid av/på med samme knapp — kun Bekreft dag.
  "overtidAv",
  "vekslOvertidNivaa",
  // ORDRE Tillegg/Utlegg i Bekreft dag (2026-11-13): ?-ikon kun i prosjektkortet
  // og Bekreft dag; minne-føring kun i Bekreft dag.
  "hjelpIkon",
  "HjelpIkon",
  "onOpprett=",
  "lonnUtlegg",
  // RETUR (28) B9: fraværsdelingen i et kort — kun Bekreft dag.
  "fravaerTil",
  "FravaerTil",
  "BekreftDagLonnUtlegg",
  // POST 2026-11-14 (8) punkt 1: «+ Reise» i Nytt prosjektkort — kun Bekreft dag.
  "manuellReise",
  // POST 2026-11-15 (13) L2: reise-kortet — kun prosjektkortet og Bekreft dag.
  "ReiseKort",
  "reiseKnapp",
  "fjernReise",
  "gpsLinje",
  "gpsForslagLinje",
  // ORDRE (17) 2026-11-15: reisekjede, retting i kortet og overlapp-varsel —
  // kun Bekreft dag og prosjektkortet.
  "kompakt",
  "kjedeKonflikt",
  "finnOverlappVarsel",
  "useOppmotePeriodeVersjon",
  // ORDRE (28) a3: lønnsart pr. linje — kun Bekreft dag.
  "lonnsartPerLinje",
  "velgLinjeLonnsart",
  "linjerUtenLonnsart",
  "ArbeidLinjer",
  "kandidatIder",
  // ORDRE (33) c3 B10: brudd-linja, taket i rad-vinduet og send-sperren — kun
  // prosjektkort-modus (F11: dagskort-modus-skjermen har ingen grense).
  "fravaerNormtakMobil",
  "bruddForDag",
  "restForRad",
  "normtakBrudd",
  "normtakGrense",
  // ORDRE (33) c1 K5: én beskrivelse pr. kort — kun prosjektkort-modus (dagskort-modus røres ikke).
  "skrivKortBeskrivelse",
  // Kort-id d2c-2 (R24): kortets arbeidsrader, slett-bekreftelsen med maskiner og
  // «Flytt» til timerad — kun prosjektkort-modus. Dagskort-modus får bare feltet «Timerad».
  "kortArbeidsrader",
  "fjernTimerRadMedMaskiner",
  "maskinerSomKreverRadenLokalt",
];

describe("ORDRE 34 — dagskortet er isolert fra Bekreft dag", () => {
  it("negativkontroll: dagskort-kilden er lest og er den riktige fila", () => {
    expect(DAGSKORT.length).toBeGreaterThan(1000);
    expect(DAGSKORT).toContain("ProsjektGruppe");
  });

  it.each(BEKREFT_DAG_PROPS)("🔴 dagskortet bruker ikke «%s»", (navn) => {
    expect(DAGSKORT).not.toContain(navn);
  });

  it("🔴 KortVareforbrukModal: standard forblirApen = false (lukker etter lagre som før)", () => {
    expect(MODAL).toMatch(/forblirApen = false/);
    // Ved «nullstill» returneres FØR onLagret — lukking skjer kun uten forblirApen.
    const flat = MODAL.replace(/\s+/g, " ");
    const blokk = /=== "nullstill"\) \{([^}]*)\}/.exec(flat)?.[1];
    expect(blokk).toBeDefined();
    expect(blokk).toContain("return;");
    expect(blokk).not.toContain("onLagret");
    expect(flat.slice(flat.indexOf('=== "nullstill"'))).toContain("onLagret();");
  });

  it.each(["hjelpIkon", "HjelpIkon", "onOpprett="])(
    "🔴 ProsjektGruppe (dagskortets seksjoner) sender ikke «%s»",
    (navn) => {
      expect(PROSJEKTGRUPPE.length).toBeGreaterThan(500);
      expect(PROSJEKTGRUPPE).not.toContain(navn);
    },
  );

  it("🔴 TF24 (ORDRE (33) c3): taket og F5 i rad-vinduet gjelder bare prosjektkort-modus", () => {
    const seksjon = les("TimerSeksjon.tsx");
    // Standard = som før: velgeren skjuler ingen arter uten prop.
    expect(seksjon).toMatch(/skjulFravaer = false/);
    // Grensen regnes bare i prosjektkort-modus (dagskort-modus: ingen grense, F11).
    expect(seksjon).toMatch(/const normtakGrense = useMemo\(\s*\(\) =>\s*kortModus\s*\?\s*restForRad/);
    expect(seksjon).toMatch(/const skjulFravaerArter =\s*kortModus &&/);
  });

  it("🔴 (17) FraTilTidFelt: standard kompakt = false, og dagskortets seksjoner sender den ikke", () => {
    const felt = les("FraTilTidFelt.tsx");
    expect(felt).toMatch(/kompakt = false/);
    for (const fil of ["TimerSeksjon.tsx", "MaskinSeksjon.tsx"]) {
      const kilde = les(fil);
      const tagger = [...kilde.matchAll(/<FraTilTidFelt[\s\S]*?\/>/g)].map((m) => m[0]);
      expect(tagger.length).toBeGreaterThan(0);
      for (const tagg of tagger) expect(tagg).not.toContain("kompakt");
    }
  });

  it("🔴 TF10 / F6 (TILLEGG (33) pkt 4.2): dagskortet viser fravær uten prosjekt i egen gruppe, oppretter ikke", () => {
    const flat = DAGSKORT.replace(/\s+/g, " ");
    // Prosjektgruppene får bare rader med prosjekt; fraværsradene får lese-gruppa.
    expect(flat).toContain("timerRader={prosjektTimerRader.filter((r) => (r.projectId ?? sedel.projectId) === pid)}");
    expect(flat).toContain("delDagskortRader(timerRader)");
    expect(flat).toContain('{fravaerTimerRader.length > 0 && (');
    // «Opprette senere»: ingen fraværskort-modal og ingen «+ Fravær» i dagskort-modus.
    expect(DAGSKORT).not.toContain("FravaerKortModal");
    expect(DAGSKORT).not.toContain("fravaerKort.leggTil");
    expect(DAGSKORT).not.toContain("lagreFravaerKort");
  });

  it("prosjektkortets MaskinSeksjon har fortsatt mengde (pkt 1b alt. 1 — kun fjernet i Bekreft dag)", () => {
    expect(MASKIN).toContain("mengde");
  });
});

// ORDRE 37 — varesøket ruller «Vare»-blokka over tastaturet. Kun søkefeltet
// styrer rullingen; TastaturScrollView får bare ref-videresending, og
// dagskortets seksjoner sender ingen ref (atferd som før).
const SCROLL = les("TastaturScrollView.tsx");
const DAGSKORT_SEKSJONER = [
  "ArbeidstidSeksjon.tsx",
  "MaskinSeksjon.tsx",
  "SplittRadModal.tsx",
  "TilleggSeksjon.tsx",
  "TimerSeksjon.tsx",
  "UtleggSeksjon.tsx",
];
const inputTagg = (kilde: string, kjennetegn: string) => {
  const i = kilde.indexOf(kjennetegn);
  // R33-T RETUR: tekstfelt med egen tastaturlinje er `<TastaturTekstInput` — taggen starter ved nærmeste.
  const start = Math.max(kilde.lastIndexOf("<TextInput", i), kilde.lastIndexOf("<TastaturTekstInput", i));
  return i < 0 ? "" : kilde.slice(start, kilde.indexOf("/>", i));
};

describe("ORDRE 37 — varesøket over tastaturet", () => {
  it("🔴 søkefeltet (value={sok}) har fokus-styringen", () => {
    const tagg = inputTagg(MODAL, "value={sok}");
    expect(tagg).toContain("onFocus={varesokFokus.onFocus}");
    expect(tagg).toContain("onBlur={varesokFokus.onBlur}");
  });

  it("🔴 antall-feltet ruller ikke (iOS ruller det fram som før)", () => {
    const tagg = inputTagg(MODAL, "value={antall}");
    expect(tagg).toContain("keyboardType=");
    expect(tagg).not.toContain("onFocus");
  });

  it("🔴 Keyboard-lytteren fjernes ved unmount, og abonnementet har .remove()", () => {
    expect(MODAL).toMatch(/useEffect\(\(\) => \(\) => varesokFokus\.rydd\(\), \[varesokFokus\]\)/);
    const util = les("../../utils/varesokRulling.ts");
    expect(util).toContain("abonnement?.remove();");
    expect(util).toMatch(/onBlur: fjern/);
    expect(util).toMatch(/rydd: fjern/);
  });

  it("🔴 rulleflaten i modalen er TastaturScrollView med ref", () => {
    expect(MODAL).toMatch(/<TastaturScrollView\s+ref=\{rulleRef\}/);
  });

  it("🔴 TastaturScrollView videresender ref og beholder insets + handled", () => {
    expect(SCROLL).toContain("forwardRef<");
    expect(SCROLL).toMatch(/<ScrollView \{\.\.\.props\} ref=\{ref\} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled">/);
  });

  it.each(DAGSKORT_SEKSJONER)("🔴 %s sender ingen ref til TastaturScrollView", (fil) => {
    const kilde = les(fil);
    const i = kilde.indexOf("<TastaturScrollView");
    expect(i).toBeGreaterThan(0);
    expect(kilde.slice(i, kilde.indexOf(">", i))).not.toContain("ref=");
  });

  it("negativkontroll: inputTagg finner taggen og gir tomt for ukjent kjennetegn", () => {
    expect(inputTagg(MODAL, "value={sok}")).toContain("onChangeText={setSok}");
    expect(inputTagg(MODAL, "finnes-ikke")).toBe("");
  });
});

// ORDRE 35 (I2) — prosjektkortet har egen rute (`app/timer/[id]/prosjektkort.tsx`).
// Dagskortet sender dit med én Redirect og bærer ingen kort-JSX lenger.
// JSX-taggrekkefølgen er frosset: = develop b3e96829 minus kort-taggene
// (ProsjektkortSamleside, RedigerArbeidstidModal). Endres dagskortets JSX med
// vilje: regenerer hashen med `jsxTagger` og begrunn det i commit-meldingen.
// 2026-11-14: + `BekreftSendUtenPauseModal` foran `MiniToast` (ORDRE spørsmål
// ved innsending av dag over 5,5 t uten pause — dagskortets egen send-vei).
// 2026-11-16 TILLEGG (33) pkt 4.2 (F6, Kenneth: «vise nå, opprette senere»):
// + `View Text Text Text` etter prosjektgruppene — lese-gruppa «Fravær» for rader
// uten prosjekt (før: de falt på sedelens prosjekt). Ingen annen tagg er endret.
// 2026-12-04 F3 (ORDRE F1–F6 MOBIL: «én knapp i stedet for to kopier»): den
// inline gjenåpne-kopien (`Pressable RotateCcw Text Text` ×2) er byttet til
// `<GjenaapneKnapp>` (`timer-detalj/GjenaapneKnapp.tsx`). Ingen annen tagg er endret.
const DAGSKORT_TAGG_HASH =
  "90cff61581ddebb3431c861c4fa6124ca108323d3d1dc150479d47644315dc03";

function jsxTagger(kilde: string): string {
  const uten = kilde.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
  const start = uten.indexOf('\n  return (\n    <SafeAreaView className="flex-1 bg-gray-50"');
  if (start < 0) return "";
  return [...uten.slice(start).matchAll(/<([A-Z][A-Za-z.]*)/g)].map((m) => m[1]).join(" ");
}
const hash = (s: string) => createHash("sha256").update(s).digest("hex");

describe("ORDRE 35 — prosjektkortet er flyttet ut av dagskortet", () => {
  it.each(["ProsjektkortSamleside", "RedigerArbeidstidModal", "timer-detalj/prosjektkort/", "tilKortTimerRader", "tilKortMaskinRader", "visRammeModal"])(
    "🔴 dagskortet inneholder ikke «%s»",
    (navn) => {
      expect(DAGSKORT).not.toContain(navn);
    },
  );

  it("🔴 Redirect bærer aapnetEksisterende videre (notisen «dagen finnes» overlever)", () => {
    const flat = DAGSKORT.replace(/\s+/g, " ");
    const i = flat.indexOf('pathname: "/timer/[id]/prosjektkort"');
    expect(i).toBeGreaterThan(0);
    const blokk = flat.slice(i, flat.indexOf("/>", i));
    expect(blokk).toContain(
      "...(params.aapnetEksisterende ? { aapnetEksisterende: params.aapnetEksisterende } : {})",
    );
  });

  it("🔴 nøyaktig én Redirect, og den er styrt av kortModus mot prosjektkort-ruten", () => {
    expect(DAGSKORT.match(/<Redirect/g)?.length).toBe(1);
    const flat = DAGSKORT.replace(/\s+/g, " ");
    expect(flat).toMatch(/if \(kortModus\) \{ return \( <Redirect href=\{\{ pathname: "\/timer\/\[id\]\/prosjektkort"/);
  });

  it("🔴 dagskortets JSX-taggrekkefølge er frosset", () => {
    expect(hash(jsxTagger(DAGSKORT))).toBe(DAGSKORT_TAGG_HASH);
  });

  it("negativkontroll: én tagg ekstra eller tom kilde gir annen hash", () => {
    const tagger = jsxTagger(DAGSKORT);
    expect(tagger.split(" ").length).toBeGreaterThan(100);
    const mutant = DAGSKORT.replace("<MiniToast", "<ProsjektkortSamleside /><MiniToast");
    expect(hash(jsxTagger(mutant))).not.toBe(DAGSKORT_TAGG_HASH);
    expect(jsxTagger("")).toBe("");
  });
});

// ORDRE 36a — påkrevd «Hva gjorde du i dag?» bor KUN i Bekreft dag.
// Unntak (Kenneth 2026-12-06: «Web og server krever ikke beskrivelse i dagskort-modus, mens telefonen
// gjør det. -> krev beskrivelse»): dagskortets «Send» har egen sperre — feilnøkkelen
// `timer.feil.manglerBeskrivelseSend` og shared `dagskortRaderSomManglerBeskrivelse` (via
// `dagskortRaderUtenTekst`). Prosjektkortets og Bekreft dags sperrer står fortsatt utenfor.
describe("ORDRE 36a — beskrivelsessperren rører ikke dagskortet", () => {
  it("dagskortets egen sperre (2026-12-06) er den eneste «manglerBeskrivelse»-forekomsten", () => {
    expect(DAGSKORT.match(/manglerBeskrivelse/g)).toEqual(["manglerBeskrivelse"]);
    expect(DAGSKORT).toContain('t("timer.feil.manglerBeskrivelseSend"');
    expect(DAGSKORT).toContain("dagskortRaderUtenTekst(");
  });
  it.each(["beskrivelsePerProsjekt", "beskrivelsePerKort", "kortMedArbeid", "BekreftDagBeskrivelse", "sisteBeskrivelser"])(
    "🔴 dagskortet inneholder ikke «%s»",
    (navn) => {
      expect(DAGSKORT).not.toContain(navn);
    },
  );
});

// ORDRE 36b — «Del opp»/«Slett» og beskrivelse-fokus i rad-modalene er
// prosjektkort-flytens. Standard = dagens atferd (ingen handlinger, ingen
// autofokus), og dagskortets seksjoner sender dem aldri.
const TIMER_SEKSJON = les("TimerSeksjon.tsx");
const GRUPPE = les("ProsjektGruppe.tsx");
const DAGSOVERSIKT_PROPS = ["handlinger=", "fokusBeskrivelse="];

/** Alle `<Tagg … />`-åpninger i kilden (til første `/>` eller `>` på toppnivå). */
function tagger(kilde: string, navn: string): string[] {
  const ut: string[] = [];
  let i = kilde.indexOf(`<${navn}`);
  while (i >= 0) {
    ut.push(kilde.slice(i, kilde.indexOf("/>", i)));
    i = kilde.indexOf(`<${navn}`, i + 1);
  }
  return ut;
}

describe("ORDRE 36b — rad-modalenes nye props rører ikke dagskortet", () => {
  it("negativkontroll: modal-taggene finnes i seksjonene", () => {
    expect(tagger(TIMER_SEKSJON, "TimerRadModal").length).toBeGreaterThan(0);
    expect(tagger(MASKIN, "MaskinRadModal").length).toBeGreaterThan(0);
  });

  it.each(DAGSOVERSIKT_PROPS)("🔴 seksjonenes egne modal-kall sender ikke «%s»", (prop) => {
    for (const tagg of [...tagger(TIMER_SEKSJON, "TimerRadModal"), ...tagger(MASKIN, "MaskinRadModal")]) {
      expect(tagg).not.toContain(prop);
    }
  });

  it.each(["handlinger", "fokusBeskrivelse", "RadHandlinger", "ProsjektkortDagsoversikt", "lesemodus", "LinjeMerke"])(
    "🔴 dagskortet og ProsjektGruppe inneholder ikke «%s»",
    (navn) => {
      expect(DAGSKORT).not.toContain(navn);
      expect(GRUPPE).not.toContain(navn);
    },
  );

  it("🔴 standardverdiene er dagens atferd", () => {
    expect(TIMER_SEKSJON).toContain("fokusBeskrivelse = false,");
    expect(TIMER_SEKSJON).toContain("handlinger?: RadHandlingerProps;");
    expect(MASKIN).toContain("handlinger?: RadHandlingerProps;");
    // RadHandlinger rendres kun når handlinger er sendt. M2: lesemodus er av som standard
    // (dagskortet sender den aldri), så standarden er uendret.
    for (const kilde of [TIMER_SEKSJON, MASKIN]) {
      expect(kilde.match(/<RadHandlinger/g)?.length).toBe(1);
      expect(kilde).toContain("lesemodus = false,");
      expect(kilde).toContain("{handlinger && !lesemodus && <RadHandlinger handlinger={handlinger} />}");
    }
  });

  it("negativkontroll: et dagskort-kall med handlinger eller snudd standard fanges", () => {
    const mutant = TIMER_SEKSJON.replace("<TimerRadModal", "<TimerRadModal handlinger={x}");
    expect(tagger(mutant, "TimerRadModal").some((t) => t.includes("handlinger="))).toBe(true);
    expect(TIMER_SEKSJON.replace("fokusBeskrivelse = false,", "fokusBeskrivelse = true,")).not.toContain(
      "fokusBeskrivelse = false,",
    );
  });
});

// ORDRE 36b (kort = prosjekt+byggeplass+underprosjekt, dag-seksjonen):
// delte seksjoner har fått `reise`, `prosjektValg` og kortlås via kontekst.
// Dagskortet sender ingen av dem, og grenen med prop udefinert er dagens atferd.
const flat = (x: string) => x.replace(/\s+/g, " ");
const UTLEGG = flat(les("UtleggSeksjon.tsx"));
const KONTEKST = flat(les("prosjektkortKontekst.ts"));
const REISE_VILKAAR = [
  "{(!reise || reiseVisByggeplass || !!valgtByggeplassId) && (",
  "{(!reise || reiseVisUnderprosjekt || !!valgtEcoId) && (",
];
const UTLEGG_CHIPS = "{!erRedigering && prosjektValg && prosjektValg.length > 1 && (";

describe("ORDRE 36b — kortvalg og dag-seksjonen rører ikke dagskortet", () => {
  it.each(["prosjektValg=", "reise=", "DagSeksjon", "KortValgModal", "ProsjektkortKontekst", "kortRadFlytt"])(
    "🔴 dagskortet inneholder ikke «%s»",
    (navn) => {
      expect(DAGSKORT).not.toContain(navn);
    },
  );

  it("🔴 nye props er valgfrie, og uten dem er visningen som før", () => {
    // Ordre (6) / POST (13) L2: `reise` er valgfri — uten den er visningen som før
    // (`laast` er borte: ny reise-rad føres i ReiseKort).
    expect(flat(TIMER_SEKSJON)).toContain("reise?: { lonnsartId: string | null }");
    expect(UTLEGG).toContain("prosjektValg?: { id: string; navn: string }[]");
    for (const v of REISE_VILKAAR) expect(flat(TIMER_SEKSJON)).toContain(v);
    expect(UTLEGG).toContain(UTLEGG_CHIPS);
  });

  it("🔴 utenfor et kort er kortlåsen null (standard-kontekst false)", () => {
    expect(KONTEKST).toContain("createContext<KortLaas | boolean>(false)");
    expect(KONTEKST).toContain('return typeof v === "object" ? v : null;');
  });

  it("negativkontroll: skjult byggeplass uten reise og chips uten prosjektValg fanges", () => {
    const mutant = flat(TIMER_SEKSJON).replace("(!reise || reiseVisByggeplass", "(reiseVisByggeplass");
    expect(mutant).not.toContain(REISE_VILKAAR[0]);
    expect(UTLEGG.replace("prosjektValg && prosjektValg.length > 1", "true")).not.toContain(UTLEGG_CHIPS);
  });
});

// ORDRE 36c — reise uten sluttid/pause bor i TimerRadModal bak `reise`-propen
// (kun DagSeksjon sender den); Bekreft dag i manuell modus når aldri dagskortet.
const REISE_PAUSE = "erReiseRad ? 0 : avgjorRadPauseMin({";
const NY_RAD_TIDER = "return nyRadTider({ reise: erReiseRad,";

describe("ORDRE 36c — reise-forslag og manuell Bekreft dag rører ikke dagskortet", () => {
  it.each(["opprinnelse", "\"/timer/bekreft-dag\"", "laastDato"])("🔴 dagskortet inneholder ikke «%s»", (navn) => {
    expect(DAGSKORT).not.toContain(navn);
  });

  it("🔴 reise-grenen er styrt av propen: pause 0 og nyRadTider kun med reise", () => {
    const k = flat(TIMER_SEKSJON);
    expect(k).toContain("const erReiseRad = !!reise;");
    expect(k).toContain(REISE_PAUSE);
    expect(k).toContain(NY_RAD_TIDER);
  });

  it("negativkontroll: vilkåret byttet til true fanges", () => {
    const mutant = flat(TIMER_SEKSJON).replace("const erReiseRad = !!reise;", "const erReiseRad = true;");
    expect(mutant).not.toContain("const erReiseRad = !!reise;");
    expect(flat(TIMER_SEKSJON).replace(REISE_PAUSE, "avgjorRadPauseMin({")).not.toContain(REISE_PAUSE);
  });
});

// ORDRE (28) a3 — rad-vinduets forhåndsvalg (V8) gjelder bare prosjektkortet;
// velgeren viser bare innlogget firmas arter (F-L2).
describe("ORDRE (28) — rad-vinduet og velgeren", () => {
  const SEKSJON = les("TimerSeksjon.tsx");
  const flat = SEKSJON.replace(/\s+/g, " ");
  it("🔴 V8/T20: forhåndsvalget etter brukt norm ligger bak kortModus — dagskort-modus som før", () => {
    const i = flat.indexOf("forhaandsvalgNyRad({");
    expect(i).toBeGreaterThan(0);
    expect(flat.slice(flat.lastIndexOf("if (", i), i)).toContain("if (kortModus) {");
    // R33-T (Kenneth 2026-12-03, «ny rad får firmaets standard, som på web»): dagskort-modus
    // arver ikke lenger forrige rads lønnsart — bestilt endring, ikke lekkasje fra prosjektkortet.
    expect(flat).toContain("return { lonnsartId: firmaDefaultLonnsartId, aktivitetId: sisteRad?.aktivitetId ?? defaultAktivitetId ?? \"\", };");
    expect(flat).not.toContain("forrigeValg");
  });
  it("🔴 F-L2: velgeren filtrerer på firma, og rad-vinduet og «Del opp» sender firmaet", () => {
    expect(flat).toContain("filtrerVelgerLonnsarter( db.select().from(lonnsartLocal).where(eq(lonnsartLocal.aktiv, true)).all(), organizationId, )");
    expect(flat).toContain("<LonnsartVelgerModal valgtId={valgtLonnsartId} organizationId={organizationId}");
    const splitt = les("SplittRadModal.tsx").replace(/\s+/g, " ");
    expect(splitt).toContain("<LonnsartVelgerModal valgtId={del.lonnsartId} organizationId={organizationId}");
  });
  it("🔴 RETUR (28) V8-merknad: fravær i forhåndsvalget slås opp uten aktiv-filter", () => {
    expect(flat).toContain("const fravaerIder = hentFravaerLonnsartIderLokalt();");
    expect(flat).toContain("erFravaer: r.lonnsartId != null && fravaerIder.has(r.lonnsartId),");
    expect(flat).not.toContain("katalog.find((l) => l.id === r.lonnsartId)?.type === \"fravaer\"");
  });
});

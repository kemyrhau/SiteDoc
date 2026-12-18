import { z } from "zod";

/**
 * Testpanel (lokal testflate, kun dev). Fil-schema for én testrunde:
 * agenten skriver plan + `agentSa`/`agentVurdering`; panelet skriver kun
 * `kenneth` og setter `status`. Se docs/claude/lokal-dev.md § 7 «Testpanel».
 */

export const vurderingSchema = z.enum(["godkjent", "avvik"]);
export type Vurdering = z.infer<typeof vurderingSchema>;

/**
 * `klar`: steget er ikke startet. Agenten starter det selv og setter `venter_agent` (Kenneth
 * 2026-12-13: «testagent må starte testen»; erstatter «Start steg»-knappen fra 2026-11-28).
 */
export const stegStatusSchema = z.enum(["klar", "venter_agent", "venter_kenneth", "ferdig"]);

/**
 * Kenneths kommentar til ett punkt i gjennomgangen (Kenneth 2026-12-13: «legge inn kommentar på rett side
 * slik testen gjør i dag»). `punkt` = 1-basert plass i stegets `gjennomgang[]`.
 */
const punktMerknadSchema = z.object({ punkt: z.number().int().positive(), merknad: z.string().min(1) });
export type PunktMerknad = z.infer<typeof punktMerknadSchema>;

const kennethSvarSchema = z.object({
  vurdering: vurderingSchema,
  merknad: z.string(),
  forbedring: z.string(),
  tid: z.string().datetime(),
  /** Gjennomgang: kommentar pr. punkt. `merknad` har de samme linjene samlet («Punkt 2 (…): …»). */
  punkter: z.array(punktMerknadSchema).optional(),
});

/** Element agenten skal klikke neste gang. Tekst (synlig tekst / aria-label) er hovedveien, selektor reserve. */
export const markeringSchema = z.union([
  z.object({ tekst: z.string().min(1) }).strict(),
  z.object({ selektor: z.string().min(1) }).strict(),
]);
export type Markering = z.infer<typeof markeringSchema>;

/**
 * Sti i appen der steget begynner (Kenneth 2026-11-28: «en knapp som sier -> gå til start test»).
 * Kun relativ sti: må begynne med én `/`, aldri `//` eller `/\` (andre verter), uten mellomrom.
 */
export const startUrlSchema = z.string().regex(/^\/(?![/\\])[^\s\\]*$/, "startUrl må være en sti i appen, f.eks. /dashbord/timer");

const forbedringSchema = z.object({ tekst: z.string().min(1), tid: z.string().datetime() });

/**
 * Agentens kommentarer i steget (Kenneth 2026-12-02: «bla frem og tilbake i agentens teststeg …
 * da vises også agentens kommentar som tilhører hva agenten tester»). `runde.agentNaa` overskrives
 * for hver melding; agenten legger samme tekst til her, så den står igjen på steget. Valgfri:
 * eldre runder har ingen logg.
 */
const agentLoggSchema = z.object({ tekst: z.string().min(1), tid: z.string().datetime() });

/**
 * Det Kenneth skal sjekke i steget, skrevet på forhånd av agenten (Kenneth 2026-12-10: «be agenten
 * stoppe opp og be meg sjekke der det skal kontrolleres og hva som kontrolleres»). `hva` = hva som
 * kontrolleres, `side` = hvor i appen (valgfri, så en rundefil uten `side` ikke avvises). Listen er valgfri.
 */
const kontrollpunktSchema = z.object({ hva: z.string().min(1), side: z.string().optional() });
export type Kontrollpunkt = z.infer<typeof kontrollpunktSchema>;

/**
 * Gjennomgang (Kenneth 2026-12-13: «Er det en mulighet at agenten kjører gjennom testen selv. Og linker til
 * testsider kan åpnes av meg for kontroll etter testen. Jeg leser et resyme av testen, hver fortsett har en
 * link»). Agenten kjører runden uten pauser og skriver ett element pr. kontrollpunkt. Samme farger som
 * `sjekkSchema`. `punkt` = punktets navn (eller nummer). `url` er valgfri og leses løst (målt i runde 66:
 * agenten skriver full adresse `http://localhost:3100/…`); panelet lenker bare til en sti i appen på samme
 * vert (`gjennomgangSti`), ellers vises punktet uten lenke — én dårlig url skal ikke tømme panelet.
 */
/**
 * Én resultatlinje i et punkt. Gammel form `{ tekst, ok }` (runde 60–68b) vises som før; ny form
 * `{ forventet, fikk, ok }` vises som tabell Forventet | Fikk | ✓/✗ (Kenneth 2026-12-16: «jeg klarer ikke å
 * lese lett forventet resultat»).
 */
export const resultatLinjeSchema = z.union([
  z.object({ forventet: z.string().min(1), fikk: z.string().min(1), ok: z.boolean() }),
  z.object({ tekst: z.string().min(1), ok: z.boolean() }),
]);
export type ResultatLinje = z.infer<typeof resultatLinjeSchema>;

/**
 * Det som er nytt på nå-siden (Kenneth 2026-12-16: «det jeg savner er at testen klarer å fremheve endringene
 * i nå, det som er annerledes enn i før»). Markering (tekst eller selektor) + `etikett` som står i lappen
 * «Nytt: <etikett>».
 */
export const endringSchema = z.union([
  z.object({ tekst: z.string().min(1), etikett: z.string().min(1) }).strict(),
  z.object({ selektor: z.string().min(1), etikett: z.string().min(1) }).strict(),
]);
export type Endring = z.infer<typeof endringSchema>;

export const gjennomgangSchema = z.object({
  punkt: z.union([z.string().min(1), z.number().int().positive()]),
  hensikt: z.string().min(1),
  resultat: z.array(resultatLinjeSchema),
  testdata: z.string().optional(),
  url: z.string().optional(),
  /**
   * Hva agenten gjorde i punktet, i rekkefølge og kort (Kenneth 2026-12-13: «jeg ønsker testinformasjonen
   * sammen med lenken, slik at jeg kan lese hva agenten gjør og sjekke siden at den er visuelt bra»). Leses
   * løst som `url`: feil type gir ingen liste, ikke tomt panel. Tomme linjer filtreres i visningen.
   */
  gjort: z.array(z.string()).optional().catch(undefined),
  /**
   * Hva brukeren så før endringen og ser nå (Kenneth 2026-12-13: «ok, selve testpanelet er nå fungerende. men
   * ditt forslag, før og nå vil bli en forbedring»). Leses løst som `gjort`: feil form gir ingen linje.
   */
  forNaa: z
    .object({
      for: z.string().min(1),
      naa: z.string().min(1),
      /**
       * Samme side og filtre på før-versjonen (port 3101, Kenneth 2026-12-14: «jeg fikk ikke noe å
       * sammenligne»). Leses løst: feil form gir ingen «Åpne før», linjen står (`forSti`).
       */
      forUrl: z.string().optional().catch(undefined),
    })
    .optional()
    .catch(undefined),
  /**
   * Rammer «Nytt: <etikett>» rundt det som er nytt på punktets side (ordre 2026-12-16). Leses løst som `gjort`:
   * feil form gir ingen rammer, ikke tomt panel.
   */
  endringer: z.array(endringSchema).optional().catch(undefined),
});
export type GjennomgangPunkt = z.infer<typeof gjennomgangSchema>;

export const stegSchema = z
  .object({
    nr: z.number().int().positive(),
    hvaTestes: z.string(),
    handling: z.string(),
    forventet: z.string(),
    agentSa: z.string().nullable(),
    agentVurdering: vurderingSchema.nullable(),
    status: stegStatusSchema,
    kenneth: kennethSvarSchema.nullable(),
    markering: markeringSchema.nullable().optional(),
    forbedringer: z.array(forbedringSchema).optional(),
    startUrl: startUrlSchema.nullable().optional(),
    startMarkering: markeringSchema.nullable().optional(),
    agentLogg: z.array(agentLoggSchema).optional(),
    kontrollpunkter: z.array(kontrollpunktSchema).optional(),
    gjennomgang: z.array(gjennomgangSchema).optional(),
  })
  .superRefine((s, ctx) => {
    if ((s.status === "ferdig") !== (s.kenneth !== null)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "status «ferdig» krever kenneth-svar, og kun da",
      });
    }
    if (s.kenneth && !kanNeste(s.kenneth.vurdering, s.kenneth.merknad)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "avvik krever merknad" });
    }
  });
export type Steg = z.infer<typeof stegSchema>;

/**
 * Strukturert «Sjekk nå» (Kenneth 2026-12-12: «det hadde vært fint om testen her viser med sort tekst hva
 * som er hensikten og blå skrift med hva som ble oppnådd og er ok, dersom noe feiler rød tekst», «resultat
 * kortest mulig og isolert til kun den delen som ble utført nå», «med så mye tekst som dette -> drukner jeg»).
 * `hensikt` = hva kontrollpunktet skal vise og hva som ble gjort (én linje; eget navn så det ikke forveksles
 * med stegets `handling`), `resultat` = korte deler, `ok` styrer blått/rødt, `testdata` valgfri.
 * `punkt` (1-basert nummer i stegets `kontrollpunkter[]`) uthever punktet uten tekstmatch.
 */
export const sjekkSchema = z.object({
  hensikt: z.string().min(1),
  resultat: z.array(z.object({ tekst: z.string().min(1), ok: z.boolean() })),
  testdata: z.string().optional(),
  punkt: z.number().int().positive().optional(),
});
export type Sjekk = z.infer<typeof sjekkSchema>;

export const rundeSchema = z
  .object({
    runde: z.string().min(1),
    hash: z.string().regex(/^[0-9a-f]{7,40}$/),
    steg: z.array(stegSchema).min(1),
    pause: z.boolean().optional(),
    agentNaa: z.string().nullable().optional(),
    /** Kontrollpunktet som står på, strukturert (se `sjekkSchema`). Uten feltet vises «SJEKK:»-teksten i `agentNaa`. */
    sjekk: sjekkSchema.nullable().optional(),
    /**
     * Agentens fane (Kenneth 2026-12-06: «testpanelet vises på andre sider enn der agenten jobber»).
     * Agenten setter samme verdi i sessionStorage `sitedoc-testpanel-fane` i sin fane. Bare den fanen
     * viser panelet; andre faner viser én linje. Valgfri: runder uten `fane` virker som før.
     */
    fane: z.string().regex(/^[a-z0-9-]+$/).optional(),
  })
  .superRefine((r, ctx) => {
    const nr = r.steg.map((s) => s.nr);
    if (new Set(nr).size !== nr.length) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "steg.nr må være unike" });
    }
  });
export type Runde = z.infer<typeof rundeSchema>;

export const aktivSchema = z.object({
  fil: z.string().regex(/^[a-z0-9-]+\.json$/),
});

/** POST fra panelet. `type` er påkrevd; panelet er eneste klient. */
export const postSchema = z
  .discriminatedUnion("type", [
    z.object({
      type: z.literal("svar"),
      nr: z.number().int().positive(),
      vurdering: vurderingSchema,
      merknad: z.string().default(""),
      forbedring: z.string().default(""),
      punkter: z.array(punktMerknadSchema).optional(),
    }),
    z.object({ type: z.literal("pause"), pause: z.boolean() }),
    z.object({ type: z.literal("start"), nr: z.number().int().positive() }),
    z.object({
      type: z.literal("forbedring"),
      nr: z.number().int().positive(),
      tekst: z.string().refine((t) => t.trim().length > 0, "forbedring kan ikke være tom"),
    }),
  ])
  .superRefine((p, ctx) => {
    if (p.type === "svar" && !kanNeste(p.vurdering, p.merknad)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "avvik krever merknad" });
    }
  });
export type Post = z.infer<typeof postSchema>;
export type Svar = Extract<Post, { type: "svar" }>;

/** Neste er åpen når en vurdering er valgt, og ved avvik kun med utfylt merknad. Forbedring påvirker aldri. */
export function kanNeste(vurdering: Vurdering | null, merknad: string): boolean {
  if (!vurdering) return false;
  if (vurdering === "avvik") return merknad.trim().length > 0;
  return true;
}

/** Aktivt steg = laveste nr som ikke er ferdig; null når runden er ferdig. */
export function aktivtSteg(runde: Runde): Steg | null {
  return [...runde.steg].sort((a, b) => a.nr - b.nr).find((s) => s.status !== "ferdig") ?? null;
}

/** Agentens tekst ved et kontrollpunkt begynner med dette (lokal-dev.md § 7, kontrollpunkt-regelen). */
export const SJEKK_PREFIKS = "SJEKK:";

const tekstEtterSjekk = (t: string | null | undefined): string | null =>
  t && t.trimStart().startsWith(SJEKK_PREFIKS) ? t.trimStart().slice(SJEKK_PREFIKS.length).trim() : null;

/**
 * «Sjekk nå» når agenten har satt pause ved et kontrollpunkt: strukturert `sjekk` hvis den finnes,
 * ellers teksten etter «SJEKK:» i `agentNaa` (som før). Null uten pause eller uten noen av dem.
 */
export function sjekkNå(
  runde: (Pick<Runde, "pause" | "agentNaa"> & { sjekk?: Sjekk | null }) | null,
): { tekst: string; strukturert: Sjekk | null } | null {
  if (runde?.pause !== true) return null;
  if (runde.sjekk) return { tekst: runde.sjekk.hensikt, strukturert: runde.sjekk };
  const tekst = tekstEtterSjekk(runde.agentNaa);
  return tekst ? { tekst, strukturert: null } : null;
}

const norm = (t: string) => t.trim().replace(/\s+/g, " ").toLowerCase();

/**
 * Aktivt kontrollpunkt (indeks i `steg.kontrollpunkter`): det siste «SJEKK:» i stegets `agentLogg`
 * (og `agentNaa`, for det aktive steget) som samsvarer med et punkt. Samsvar = samme tekst, eller at
 * SJEKK-teksten begynner med punktets `hva` (store/små bokstaver og mellomrom ignoreres). Null uten treff.
 */
export function aktivtKontrollpunkt(
  steg: Pick<Steg, "kontrollpunkter" | "agentLogg">,
  agentNaa?: string | null,
  punkt?: number | null,
): number | null {
  const punkter = steg.kontrollpunkter ?? [];
  if (punkter.length === 0) return null;
  // Nummeret fra strukturert `sjekk.punkt` slår tekstmatch (målt av Fabel 2026-12-12: «Gjort: …» traff ikke).
  if (punkt != null && punkt >= 1 && punkt <= punkter.length) return punkt - 1;
  const tekster = [...(steg.agentLogg ?? []).map((l) => l.tekst), agentNaa ?? null];
  for (let i = tekster.length - 1; i >= 0; i--) {
    const sjekk = tekstEtterSjekk(tekster[i]);
    if (!sjekk) continue;
    const n = norm(sjekk);
    const treff = punkter.findIndex((p) => n === norm(p.hva) || n.startsWith(norm(p.hva)));
    if (treff >= 0) return treff;
  }
  return null;
}

/** Runden er en gjennomgang når minst ett steg har `gjennomgang[]` med punkter. Ellers: vanlig modus. */
export function erGjennomgang(runde: Pick<Runde, "steg"> | null): boolean {
  return !!runde?.steg.some((s) => (s.gjennomgang?.length ?? 0) > 0);
}

/**
 * Stien punktets lenke åpner, eller null. En sti i appen godtas som den er (samme regel som `startUrl`);
 * en full adresse bare når verten er den samme som panelets (`origin`), og da brukes stien. Alt annet → null.
 */
export function gjennomgangSti(url: string | undefined, origin: string): string | null {
  if (!url) return null;
  if (startUrlSchema.safeParse(url).success) return url;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.origin !== origin) return null;
  const sti = `${u.pathname}${u.search}${u.hash}`;
  return startUrlSchema.safeParse(sti).success ? sti : null;
}

/**
 * «Åpne før»: full adresse til før-versjonen (annen port, f.eks. `http://localhost:3101/…`). Bare http(s) på
 * samme vertsnavn som panelet (lokaltest = localhost) godtas, så en rundefil ikke kan lenke ut av maskinen;
 * ellers ingen lenke.
 */
export function forSti(url: string | undefined, hostname: string): string | null {
  if (!url) return null;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  if (!hostname || u.hostname !== hostname) return null;
  return u.href;
}

/** Punktets navn i merknaden og overskriften: teksten agenten ga, ellers nummeret. */
export function punktNavn(p: GjennomgangPunkt, i: number): string {
  return typeof p.punkt === "string" ? p.punkt : `Punkt ${i + 1}`;
}

/** `kenneth.merknad` i gjennomgang: én linje pr. kommentert punkt, i punktenes rekkefølge. */
export function samletMerknad(punkter: PunktMerknad[], gjennomgang: GjennomgangPunkt[]): string {
  return [...punkter]
    .sort((a, b) => a.punkt - b.punkt)
    .map((m) => {
      const p = gjennomgang[m.punkt - 1];
      const navn = p && typeof p.punkt === "string" ? ` (${p.punkt})` : "";
      return `Punkt ${m.punkt}${navn}: ${m.merknad.trim()}`;
    })
    .join("\n");
}

/** Felles vilkår for panel og rute. Leses på kjøretid i ruten, inlines ved bygg i klienten. */
export function testpanelPå(): boolean {
  return (
    process.env.NODE_ENV === "development" &&
    process.env.NEXT_PUBLIC_SITEDOC_TESTPANEL === "1"
  );
}

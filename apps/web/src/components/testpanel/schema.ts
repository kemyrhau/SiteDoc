import { z } from "zod";

/**
 * Testpanel (lokal testflate, kun dev). Fil-schema for én testrunde:
 * agenten skriver plan + `agentSa`/`agentVurdering`; panelet skriver kun
 * `kenneth` og setter `status`. Se docs/claude/lokal-dev.md § 7 «Testpanel».
 */

export const vurderingSchema = z.enum(["godkjent", "avvik"]);
export type Vurdering = z.infer<typeof vurderingSchema>;

/**
 * `klar` (Kenneth 2026-11-28: «jeg kunne tenke meg å styre stegene i mitt tempo»): steget venter
 * på at Kenneth trykker «Start steg». Først da blir det `venter_agent`, og agenten kjører det.
 */
export const stegStatusSchema = z.enum(["klar", "venter_agent", "venter_kenneth", "ferdig"]);

const kennethSvarSchema = z.object({
  vurdering: vurderingSchema,
  merknad: z.string(),
  forbedring: z.string(),
  tid: z.string().datetime(),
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

/** Felles vilkår for panel og rute. Leses på kjøretid i ruten, inlines ved bygg i klienten. */
export function testpanelPå(): boolean {
  return (
    process.env.NODE_ENV === "development" &&
    process.env.NEXT_PUBLIC_SITEDOC_TESTPANEL === "1"
  );
}

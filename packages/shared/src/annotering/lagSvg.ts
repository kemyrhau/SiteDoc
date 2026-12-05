// Annoteringslaget som SVG — én fil pr. annotert bilde (Kenneth 2026-12-05, «2 ja»,
// `docs/claude/annotering-ett-bilde-plan.md` § 1 og A1).
//
// Laget (Fabric `toObject()`-data, `lag.ts`) tegnes oppå originalen der bildet vises: web, telefon
// (`SvgXml`), PDF og eksport (`sharp`-composite). Tegneren er VÅR, ikke Fabric: en Fabric-
// oppgradering kan da ødelegge redigering, men ikke visning (planen § 4).
//
// 🔴 Sikkerhet: SVG-en bygges bare av de formene tegnemotoren lager (gruppe, linje, trekant,
// sirkel, ellipse, firkant, frihånd, tekst). Alle tall valideres, farger hvitelistes, tekst
// XML-escapes, stier tar bare M/L/H/V/Q/C/Z. Det lagres og kjøres aldri SVG som kommer fra klienten.
//
// Geometrien følger Fabric 5: et objekt tegnes rundt sitt senter; senteret regnes fra
// `left`/`top` og `originX`/`originY` med dimensjonene INKLUDERT strek (`_getTransformedDimensions`),
// rotert om ankerpunktet (`translateToCenterPoint`). Gruppebarn ligger relativt til gruppens senter.
import type { AnnoteringsLag } from "./lag";

type Obj = Record<string, unknown>;

const tall = (v: unknown, standard = 0): number =>
  typeof v === "number" && Number.isFinite(v) ? v : standard;

/** Avrund til 3 desimaler — kortere SVG, ingen synlig forskjell. */
const f = (n: number): string => {
  const r = Math.round(n * 1000) / 1000;
  return Object.is(r, -0) ? "0" : String(r);
};

const FARGE = /^(#[0-9a-fA-F]{3,8}|rgba?\(\s*[\d.]+%?\s*,\s*[\d.]+%?\s*,\s*[\d.]+%?\s*(,\s*[\d.]+%?\s*)?\)|transparent|none|black|white|red)$/;

/** Hvitelistet farge, ellers `none`. */
function farge(v: unknown): string {
  if (typeof v !== "string") return "none";
  const s = v.trim();
  return FARGE.test(s) ? s : "none";
}

function escapeXml(s: string): string {
  return s.replace(/[&<>"']/g, (c) =>
    c === "&" ? "&amp;" : c === "<" ? "&lt;" : c === ">" ? "&gt;" : c === '"' ? "&quot;" : "&#39;",
  );
}

const ORIGO: Record<string, number> = { left: -0.5, top: -0.5, center: 0, right: 0.5, bottom: 0.5 };
const origo = (v: unknown): number => (typeof v === "string" && v in ORIGO ? ORIGO[v]! : -0.5);

type Punkt = { x: number; y: number };

/** Linjens bredde/høyde som Fabric regner dem (`_setWidthHeight`): fra punktene, ikke de lagrede. */
function dimensjoner(o: Obj): { w: number; h: number } {
  if (o.type === "line") {
    return { w: Math.abs(tall(o.x2) - tall(o.x1)), h: Math.abs(tall(o.y2) - tall(o.y1)) };
  }
  if (o.type === "circle") {
    const r = tall(o.radius);
    return { w: 2 * r, h: 2 * r };
  }
  return { w: tall(o.width), h: tall(o.height) };
}

/** Senteret i forelderens koordinater (Fabric `translateToCenterPoint`). */
function senter(o: Obj, w: number, h: number): Punkt {
  const sw = tall(o.strokeWidth, 1);
  const sx = Math.abs(tall(o.scaleX, 1));
  const sy = Math.abs(tall(o.scaleY, 1));
  const uniform = o.strokeUniform === true;
  const dimX = uniform ? w * sx + sw : (w + sw) * sx;
  const dimY = uniform ? h * sy + sw : (h + sw) * sy;
  const ax = tall(o.left);
  const ay = tall(o.top);
  const px = ax + (0 - origo(o.originX)) * dimX;
  const py = ay + (0 - origo(o.originY)) * dimY;
  const vinkel = (tall(o.angle) * Math.PI) / 180;
  if (!vinkel) return { x: px, y: py };
  const cos = Math.cos(vinkel);
  const sin = Math.sin(vinkel);
  const dx = px - ax;
  const dy = py - ay;
  return { x: ax + dx * cos - dy * sin, y: ay + dx * sin + dy * cos };
}

function transform(o: Obj, c: Punkt): string {
  const deler = [`translate(${f(c.x)} ${f(c.y)})`];
  const vinkel = tall(o.angle);
  if (vinkel) deler.push(`rotate(${f(vinkel)})`);
  const sx = tall(o.scaleX, 1) * (o.flipX === true ? -1 : 1);
  const sy = tall(o.scaleY, 1) * (o.flipY === true ? -1 : 1);
  if (sx !== 1 || sy !== 1) deler.push(`scale(${f(sx)} ${f(sy)})`);
  return deler.join(" ");
}

/** Strek- og fyllattributter. `skala` = samlet objektskala (for `strokeUniform`). */
function maling(o: Obj, skala: number, fyllStandard = "none"): string {
  const stroke = farge(o.stroke);
  const fill = o.fill === undefined ? fyllStandard : farge(o.fill);
  const sw = tall(o.strokeWidth, 1);
  const bredde = o.strokeUniform === true && skala > 0 ? sw / skala : sw;
  const cap = o.strokeLineCap === "round" || o.strokeLineCap === "square" ? o.strokeLineCap : "butt";
  const join = o.strokeLineJoin === "round" || o.strokeLineJoin === "bevel" ? o.strokeLineJoin : "miter";
  const strek = stroke === "none" ? "" : ` stroke="${stroke}" stroke-width="${f(bredde)}" stroke-linecap="${cap}" stroke-linejoin="${join}"`;
  return `fill="${fill}"${strek}`;
}

const STI_KOMMANDO: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, Q: 4, C: 6, Z: 0 };

/** Gyldige stikommandoer (absolutte, som Fabric lagrer dem). Ugyldig → null. */
function stiKommandoer(v: unknown): Array<[string, number[]]> | null {
  if (!Array.isArray(v)) return null;
  const ut: Array<[string, number[]]> = [];
  for (const k of v) {
    if (!Array.isArray(k) || typeof k[0] !== "string") return null;
    const bokstav = k[0].toUpperCase();
    const antall = STI_KOMMANDO[bokstav];
    if (antall === undefined || k[0] !== bokstav) return null;
    const tallene = k.slice(1, 1 + antall);
    if (tallene.length !== antall || !tallene.every((t) => typeof t === "number" && Number.isFinite(t))) return null;
    ut.push([bokstav, tallene as number[]]);
  }
  return ut;
}

/** Ytterpunkter for en kubisk kurve (for stiens omslutningsboks, som Fabric `getBoundsOfCurve`). */
function kubiskeEkstrema(p0: number, p1: number, p2: number, p3: number): number[] {
  const a = -p0 + 3 * p1 - 3 * p2 + p3;
  const b = 2 * (p0 - 2 * p1 + p2);
  const c = p1 - p0;
  const t: number[] = [];
  if (Math.abs(a) < 1e-12) {
    if (Math.abs(b) > 1e-12) t.push(-c / b);
  } else {
    const d = b * b - 4 * a * c;
    if (d >= 0) {
      const r = Math.sqrt(d);
      t.push((-b + r) / (2 * a), (-b - r) / (2 * a));
    }
  }
  return t
    .filter((x) => x > 0 && x < 1)
    .map((x) => (1 - x) ** 3 * p0 + 3 * (1 - x) ** 2 * x * p1 + 3 * (1 - x) * x ** 2 * p2 + x ** 3 * p3);
}

/** Stiens omslutningsboks-senter (Fabric `pathOffset`). */
function stiSenter(kommandoer: Array<[string, number[]]>): Punkt {
  const xs: number[] = [];
  const ys: number[] = [];
  let x = 0;
  let y = 0;
  let sx = 0;
  let sy = 0;
  for (const [k, a] of kommandoer) {
    if (k === "M") {
      [x, y] = a as [number, number];
      sx = x;
      sy = y;
      xs.push(x);
      ys.push(y);
    } else if (k === "L") {
      [x, y] = a as [number, number];
      xs.push(x);
      ys.push(y);
    } else if (k === "H") {
      x = a[0]!;
      xs.push(x);
      ys.push(y);
    } else if (k === "V") {
      y = a[0]!;
      xs.push(x);
      ys.push(y);
    } else if (k === "Q" || k === "C") {
      // Kvadratisk → kubisk (som Fabric).
      const [c1x, c1y, c2x, c2y, ex, ey] =
        k === "Q"
          ? [x + (2 / 3) * (a[0]! - x), y + (2 / 3) * (a[1]! - y), a[2]! + (2 / 3) * (a[0]! - a[2]!), a[3]! + (2 / 3) * (a[1]! - a[3]!), a[2]!, a[3]!]
          : (a as [number, number, number, number, number, number]);
      xs.push(ex, ...kubiskeEkstrema(x, c1x, c2x, ex));
      ys.push(ey, ...kubiskeEkstrema(y, c1y, c2y, ey));
      x = ex;
      y = ey;
    } else if (k === "Z") {
      x = sx;
      y = sy;
    }
  }
  if (xs.length === 0) return { x: 0, y: 0 };
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
}

/** Fabric: `_fontSizeMult` og `_fontSizeFraction`. */
const FONT_MULT = 1.13;
const FONT_FRAKSJON = 0.222;
/** Gjennomsnittlig tegnbredde (andel av fontstørrelse) for fet Arial — kun for gamle tekstbokser
 *  uten lagrede linjer. Nye lag har `textLines` fra tegnemotoren. */
const TEGN_BREDDE = 0.6;

/** Tekstlinjene: de lagrede (ombrutt i editoren), ellers delt på linjeskift og — for tekstbokser —
 *  et anslag på ombrytingen. */
function tekstLinjer(o: Obj, w: number): string[] {
  if (Array.isArray(o.textLines) && o.textLines.every((l) => typeof l === "string")) {
    return o.textLines as string[];
  }
  const tekst = typeof o.text === "string" ? o.text : "";
  const linjer = tekst.split("\n");
  if (o.type !== "textbox") return linjer;
  const maks = Math.max(1, Math.floor(w / (tall(o.fontSize, 18) * TEGN_BREDDE)));
  const ut: string[] = [];
  for (const linje of linjer) {
    let gjeldende = "";
    for (const ord of linje.split(" ")) {
      const forsok = gjeldende ? `${gjeldende} ${ord}` : ord;
      if (forsok.length > maks && gjeldende) {
        ut.push(gjeldende);
        gjeldende = ord;
      } else {
        gjeldende = forsok;
      }
    }
    ut.push(gjeldende);
  }
  return ut;
}

const FONT = /^[A-Za-z0-9 ,'"-]{1,60}$/;

function tekstSvg(o: Obj, w: number, h: number, skala: number): string {
  const fontSize = tall(o.fontSize, 18);
  const lh = tall(o.lineHeight, 1.16);
  const linjeHoyde = fontSize * lh * FONT_MULT;
  const linjer = tekstLinjer(o, w);
  const justering = o.textAlign === "center" ? "middle" : o.textAlign === "right" ? "end" : "start";
  const x = justering === "middle" ? 0 : justering === "end" ? w / 2 : -w / 2;
  const familie = typeof o.fontFamily === "string" && FONT.test(o.fontFamily) ? escapeXml(o.fontFamily) : "Arial";
  const vekt = o.fontWeight === "bold" || o.fontWeight === 700 || o.fontWeight === "700" ? "bold" : "normal";
  const stil = o.fontStyle === "italic" ? ' font-style="italic"' : "";
  const tspans = linjer
    .map((linje, i) => {
      const y = -h / 2 + i * linjeHoyde + fontSize * FONT_MULT * (1 - FONT_FRAKSJON);
      return `<tspan x="${f(x)}" y="${f(y)}">${escapeXml(linje)}</tspan>`;
    })
    .join("");
  const felles = `font-family="${familie}" font-size="${f(fontSize)}" font-weight="${vekt}"${stil} text-anchor="${justering}" xml:space="preserve"`;
  // Strek FØRST (paintFirst: "stroke") som egen tekst, så fyllet legger seg oppå — `paint-order`
  // støttes ikke av alle tegnere (react-native-svg).
  const stroke = farge(o.stroke);
  const sw = tall(o.strokeWidth, 0);
  const bredde = o.strokeUniform === true && skala > 0 ? sw / skala : sw;
  const join = o.strokeLineJoin === "round" || o.strokeLineJoin === "bevel" ? o.strokeLineJoin : "miter";
  const strek =
    stroke !== "none" && bredde > 0
      ? `<text ${felles} fill="none" stroke="${stroke}" stroke-width="${f(bredde)}" stroke-linejoin="${join}">${tspans}</text>`
      : "";
  const fyll = `<text ${felles} fill="${farge(o.fill)}">${tspans}</text>`;
  return o.paintFirst === "stroke" ? strek + fyll : fyll + strek;
}

/** Ett objekt som SVG i forelderens koordinater. Ukjente typer hoppes over. */
function objektSvg(o: unknown, foreldreSkala: number): string {
  if (!o || typeof o !== "object" || Array.isArray(o)) return "";
  const obj = o as Obj;
  if (obj.visible === false) return "";
  const { w, h } = dimensjoner(obj);
  const c = senter(obj, w, h);
  const skala = foreldreSkala * Math.sqrt(Math.abs(tall(obj.scaleX, 1) * tall(obj.scaleY, 1)));
  const opacity = tall(obj.opacity, 1);
  const op = opacity < 1 ? ` opacity="${f(Math.max(0, opacity))}"` : "";
  const t = `transform="${transform(obj, c)}"${op}`;
  switch (obj.type) {
    case "group": {
      const barn = Array.isArray(obj.objects) ? obj.objects.map((b) => objektSvg(b, skala)).join("") : "";
      return barn ? `<g ${t}>${barn}</g>` : "";
    }
    case "line": {
      const x1 = tall(obj.x1) <= tall(obj.x2) ? -w / 2 : w / 2;
      const y1 = tall(obj.y1) <= tall(obj.y2) ? -h / 2 : h / 2;
      return `<line ${t} x1="${f(x1)}" y1="${f(y1)}" x2="${f(-x1)}" y2="${f(-y1)}" ${maling({ ...obj, fill: "none" }, skala)}/>`;
    }
    case "triangle":
      return `<polygon ${t} points="${f(-w / 2)},${f(h / 2)} 0,${f(-h / 2)} ${f(w / 2)},${f(h / 2)}" ${maling(obj, skala)}/>`;
    case "circle":
      return `<circle ${t} cx="0" cy="0" r="${f(tall(obj.radius))}" ${maling(obj, skala)}/>`;
    case "ellipse":
      return `<ellipse ${t} cx="0" cy="0" rx="${f(tall(obj.rx))}" ry="${f(tall(obj.ry))}" ${maling(obj, skala)}/>`;
    case "rect": {
      const rx = tall(obj.rx);
      const ry = tall(obj.ry);
      const runde = rx || ry ? ` rx="${f(rx)}" ry="${f(ry)}"` : "";
      return `<rect ${t} x="${f(-w / 2)}" y="${f(-h / 2)}" width="${f(w)}" height="${f(h)}"${runde} ${maling(obj, skala)}/>`;
    }
    case "path": {
      const kommandoer = stiKommandoer(obj.path);
      if (!kommandoer) return "";
      const m = stiSenter(kommandoer);
      const d = kommandoer
        .map(([k, a]) =>
          k === "H" ? `H${f(a[0]! - m.x)}` : k === "V" ? `V${f(a[0]! - m.y)}` : k + a.map((v, i) => f(v - (i % 2 === 0 ? m.x : m.y))).join(" "),
        )
        .join("");
      return `<path ${t} d="${d}" ${maling(obj, skala)}/>`;
    }
    case "textbox":
    case "i-text":
    case "text":
      return `<g ${t}>${tekstSvg(obj, w, h, skala)}</g>`;
    default:
      return "";
  }
}

/**
 * Laget som en frittstående SVG i lagets koordinater (`viewBox="0 0 bredde hoyde"`). Bredde/høyde
 * i px er lagets egne, eller `storrelse` (f.eks. originalens piksler for `sharp`-composite) — da
 * strekkes laget over hele flaten (`preserveAspectRatio="none"`), som i editoren der lerretet er
 * bildet.
 */
export function lagTilSvg(lag: AnnoteringsLag, storrelse?: { bredde: number; hoyde: number }): string {
  const vb = { bredde: tall(lag.bredde, 0), hoyde: tall(lag.hoyde, 0) };
  const ut = storrelse ?? vb;
  const innhold = Array.isArray(lag.objekter) ? lag.objekter.map((o) => objektSvg(o, 1)).join("") : "";
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${f(tall(ut.bredde))}" height="${f(tall(ut.hoyde))}" ` +
    `viewBox="0 0 ${f(vb.bredde)} ${f(vb.hoyde)}" preserveAspectRatio="none">${innhold}</svg>`
  );
}

/** Laget som data-URI for `<img src>` (web) — trygt: et `<img>` kjører aldri skript i SVG. */
export function lagTilSvgDataUri(lag: AnnoteringsLag): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(lagTilSvg(lag))}`;
}

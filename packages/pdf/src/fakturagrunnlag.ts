/**
 * Fakturagrunnlag, oppsett A «Poster» (B127/B128, Kenneth 2026-12-10: «Ja til alt»).
 *
 * «Dette faktureres» øverst (sum pr. lønnsart, maskin, tillegg og utlegg), deretter «Jobber» pr. prosjekt:
 * én post pr. ansatt, dag og jobb. Første linje har dato, ansatt og aktivitet med lønnsart-, tillegg- og
 * utleggskolonner; hver maskin er en underlinje UTEN dato og ansatt. Ingen skillelinje inne i posten —
 * skillelinja står under posten (Kenneths føring: «vi kan ikke benytte to skillelinjer, og vi kan ikke benytte
 * dato på de to linjene»). Sum pr. prosjekt.
 *
 * Strukturen kommer ferdig fra @sitedoc/shared `byggFakturaPoster` (mappet av api). Typene under er
 * strukturelle kopier — pakken importerer bevisst ikke shared (null runtime-avhengigheter).
 */
import { esc } from "./hjelpere";

export type FakturaPdfPost = {
  dato: string;
  ansattNavn: string;
  ansattNummer: number;
  underprosjekt: string | null;
  aktivitet: string | null;
  fraTid: string | null;
  tilTid: string | null;
  timer: Record<string, number>;
  /** Postens sum timer av uavrundede lønnsarter, avrundet én gang (RETUR 2026-12-17 (9)). Utelatt: summen av `timer`. */
  timerTotal?: number | null;
  tillegg: Record<string, number>;
  utlegg: number | null;
  beskrivelse: string | null;
  maskiner: Array<{ navn: string; timer: number }>;
};

export type FakturaPdfSum = {
  timer: Record<string, number>;
  /** Som `FakturaPdfPost.timerTotal`. */
  timerTotal?: number;
  maskintimer: number;
  tillegg: Record<string, number>;
  utlegg: number;
};

export type FakturaPdfData = {
  firmanavn: string;
  fra: string;
  til: string;
  prosjektFilter: string | null;
  /** Ferdig-flettet topptekst; tom = standard firmatopp. */
  topptekstLinjer: string[];
  /** B128: «Arbeider 1, 2 …» i stedet for navn. */
  ansattSomNummer: boolean;
  /** `false`: kolonnen «Fra–til» tas bort (bryteren i «Velg parameter», Kenneth 2026-12-16). Utelatt = med. */
  fraTil?: boolean;
  /** «Timer» valgt: kolonnen «Timer» (postens sum) rett etter lønnsartene (POST 2026-12-17 (7) C). Krever `kolTimer`. */
  timerSum?: boolean;
  lonnsarter: string[];
  tillegg: string[];
  harUtlegg: boolean;
  harMaskin: boolean;
  detteFaktureres: {
    lonnsarter: Array<{ navn: string; timer: number }>;
    maskiner: Array<{ navn: string; timer: number }>;
    tillegg: Array<{ navn: string; antall: number }>;
    utlegg: number | null;
  };
  prosjekter: Array<{ prosjekt: string; poster: FakturaPdfPost[]; sum: FakturaPdfSum }>;
  totalt: FakturaPdfSum;
};

/** Alle synlige strenger, oversatt av klienten. `arbeider` har plassholderen `{n}`. */
export type FakturaPdfTekster = {
  dokumentTittel: string;
  periode: string;
  prosjekt: string;
  alle: string;
  detteFaktureres: string;
  jobber: string;
  kategori: string;
  mengde: string;
  katLonnsart: string;
  katMaskin: string;
  katTillegg: string;
  katUtlegg: string;
  enhetTimer: string;
  enhetKr: string;
  kolDato: string;
  kolAnsatt: string;
  kolUnderprosjekt: string;
  kolAktivitetMaskin: string;
  kolFraTil: string;
  kolMaskintimer: string;
  /** Overskriften «Timer». Valgfri: eldre klient sender den ikke, og da står kolonnen ikke. */
  kolTimer?: string;
  kolUtlegg: string;
  kolBeskrivelse: string;
  sum: string;
  arbeider: string;
};

const nf = new Intl.NumberFormat("nb-NO", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const tall = (n: number): string => nf.format(n);
const tallEllerTom = (n: number | undefined | null): string => (n == null ? "" : nf.format(n));

const CSS = `
* { box-sizing: border-box; }
body { margin: 0; font-family: Arial, Helvetica, sans-serif; color: #111827; font-size: 10px; }
.topp { border-bottom: 2px solid #26327e; padding-bottom: 10px; margin-bottom: 16px; }
.firmanavn { font-size: 18px; font-weight: 700; color: #26327e; }
.doktittel { font-size: 12px; font-weight: 600; margin-top: 2px; }
.meta { margin-top: 6px; font-size: 9px; color: #374151; }
.meta span { margin-right: 16px; }
.topptekst .t0 { font-size: 18px; font-weight: 700; color: #26327e; }
.topptekst .tn { font-size: 10px; color: #374151; margin-top: 2px; }
h2 { font-size: 12px; color: #26327e; margin: 18px 0 6px; border-bottom: 1px solid #e5e7eb; padding-bottom: 3px; }
table { width: 100%; border-collapse: collapse; }
th { background: #f3f4f6; text-align: left; font-weight: 600; font-size: 8.5px; text-transform: uppercase; letter-spacing: .02em; color: #374151; padding: 4px 5px; border-bottom: 1px solid #d1d5db; }
td { padding: 3px 5px; vertical-align: top; }
.num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
.kort { white-space: nowrap; }
/* Posten er én enhet: ingen skillelinje mellom linjene, linja står under posten. */
tbody.post { break-inside: avoid; }
tbody.post tr:last-child td { border-bottom: 1px solid #d1d5db; }
tr.under td { color: #374151; }
tr.under td.akt { padding-left: 16px; }
.grp td { background: #eef1f8; font-weight: 700; color: #26327e; font-size: 9px; padding: 5px; border-top: 1px solid #c7d0ea; }
.sub td { font-weight: 700; border-top: 1.5px solid #9ca3af; background: #f9fafb; }
.oversikt { width: auto; min-width: 50%; }
.oversikt td { border-bottom: 1px solid #f0f1f3; }
`;

function ansattTekst(p: FakturaPdfPost, d: FakturaPdfData, t: FakturaPdfTekster): string {
  return d.ansattSomNummer ? t.arbeider.replace("{n}", String(p.ansattNummer)) : p.ansattNavn;
}

function detteFakturereTabell(d: FakturaPdfData, t: FakturaPdfTekster): string {
  const rad = (kat: string, navn: string, mengde: string) =>
    `<tr><td>${esc(kat)}</td><td>${esc(navn)}</td><td class="num">${mengde}</td></tr>`;
  const rader = [
    ...d.detteFaktureres.lonnsarter.map((l) => rad(t.katLonnsart, l.navn, `${tall(l.timer)} ${esc(t.enhetTimer)}`)),
    ...d.detteFaktureres.maskiner.map((m) => rad(t.katMaskin, m.navn, `${tall(m.timer)} ${esc(t.enhetTimer)}`)),
    ...d.detteFaktureres.tillegg.map((g) => rad(t.katTillegg, g.navn, tall(g.antall))),
    ...(d.detteFaktureres.utlegg !== null ? [rad(t.katUtlegg, "", `${tall(d.detteFaktureres.utlegg)} ${esc(t.enhetKr)}`)] : []),
  ];
  return `<table class="oversikt"><thead><tr><th>${esc(t.kategori)}</th><th></th><th class="num">${esc(t.mengde)}</th></tr></thead><tbody>${rader.join("")}</tbody></table>`;
}

/** Kolonnesettet: bare det som finnes i perioden. */
function harUnderprosjekt(d: FakturaPdfData): boolean {
  return d.prosjekter.some((p) => p.poster.some((x) => x.underprosjekt));
}
function harBeskrivelse(d: FakturaPdfData): boolean {
  return d.prosjekter.some((p) => p.poster.some((x) => x.beskrivelse));
}

function jobberTabell(d: FakturaPdfData, t: FakturaPdfTekster): string {
  const medUnder = harUnderprosjekt(d);
  const medBeskr = harBeskrivelse(d);
  const medFraTil = d.fraTil !== false;
  const medTimer = d.timerSum === true && t.kolTimer !== undefined;
  const head = [
    `<th>${esc(t.kolDato)}</th>`,
    `<th>${esc(t.kolAnsatt)}</th>`,
    ...(medUnder ? [`<th>${esc(t.kolUnderprosjekt)}</th>`] : []),
    `<th>${esc(t.kolAktivitetMaskin)}</th>`,
    ...(medFraTil ? [`<th>${esc(t.kolFraTil)}</th>`] : []),
    ...d.lonnsarter.map((l) => `<th class="num">${esc(l)}</th>`),
    ...(medTimer ? [`<th class="num">${esc(t.kolTimer ?? "")}</th>`] : []),
    ...(d.harMaskin ? [`<th class="num">${esc(t.kolMaskintimer)}</th>`] : []),
    ...d.tillegg.map((g) => `<th class="num">${esc(g)}</th>`),
    ...(d.harUtlegg ? [`<th class="num">${esc(t.kolUtlegg)}</th>`] : []),
    ...(medBeskr ? [`<th>${esc(t.kolBeskrivelse)}</th>`] : []),
  ];
  const antallKol = head.length;
  const sumAv = (timer: Record<string, number>) => (Object.keys(timer).length > 0 ? Object.values(timer).reduce((a, b) => a + b, 0) : null);
  const tallCeller = (timer: Record<string, number>, maskin: number | null, tillegg: Record<string, number>, utlegg: number | null, timerTotal?: number | null) => [
    ...d.lonnsarter.map((l) => `<td class="num">${tallEllerTom(timer[l])}</td>`),
    ...(medTimer ? [`<td class="num">${tallEllerTom(timerTotal !== undefined ? timerTotal : sumAv(timer))}</td>`] : []),
    ...(d.harMaskin ? [`<td class="num">${tallEllerTom(maskin)}</td>`] : []),
    ...d.tillegg.map((g) => `<td class="num">${tallEllerTom(tillegg[g])}</td>`),
    ...(d.harUtlegg ? [`<td class="num">${tallEllerTom(utlegg)}</td>`] : []),
  ];

  const deler: string[] = [];
  for (const pr of d.prosjekter) {
    deler.push(`<tbody><tr class="grp"><td colspan="${antallKol}">${esc(pr.prosjekt)}</td></tr></tbody>`);
    for (const p of pr.poster) {
      const harMannskap = Object.keys(p.timer).length > 0 || Object.keys(p.tillegg).length > 0 || p.utlegg !== null;
      const linjer: string[] = [];
      const fraTil = p.fraTid && p.tilTid ? `${p.fraTid}–${p.tilTid}` : "";
      const forste = (aktivitet: string, celler: string[]) =>
        `<tr data-linje="post"><td class="kort">${esc(p.dato)}</td><td>${esc(ansattTekst(p, d, t))}</td>${medUnder ? `<td>${esc(p.underprosjekt ?? "")}</td>` : ""}<td>${aktivitet}</td>${medFraTil ? `<td class="kort">${esc(fraTil)}</td>` : ""}${celler.join("")}${medBeskr ? `<td>${esc(p.beskrivelse ?? "")}</td>` : ""}</tr>`;
      const under = (navn: string, timer: number) =>
        `<tr class="under" data-linje="maskin"><td></td><td></td>${medUnder ? "<td></td>" : ""}<td class="akt">${esc(navn)}</td>${medFraTil ? "<td></td>" : ""}${tallCeller({}, timer, {}, null).join("")}${medBeskr ? "<td></td>" : ""}</tr>`;
      if (harMannskap) {
        linjer.push(forste(esc(p.aktivitet ?? ""), tallCeller(p.timer, null, p.tillegg, p.utlegg, p.timerTotal)));
        for (const m of p.maskiner) linjer.push(under(m.navn, m.timer));
      } else {
        // Maskin uten timerad: posten er maskinen; første maskin står på postens første linje.
        const [m0, ...resten] = p.maskiner;
        if (m0) linjer.push(forste(esc(m0.navn), tallCeller({}, m0.timer, {}, null)));
        for (const m of resten) linjer.push(under(m.navn, m.timer));
      }
      deler.push(`<tbody class="post">${linjer.join("")}</tbody>`);
    }
    const etikettSpenn = antallKol - (d.lonnsarter.length + (medTimer ? 1 : 0) + (d.harMaskin ? 1 : 0) + d.tillegg.length + (d.harUtlegg ? 1 : 0)) - (medBeskr ? 1 : 0);
    deler.push(
      `<tbody><tr class="sub"><td colspan="${etikettSpenn}">${esc(t.sum)} ${esc(pr.prosjekt)}</td>${tallCeller(pr.sum.timer, pr.sum.maskintimer || null, pr.sum.tillegg, pr.sum.utlegg || null, pr.sum.timerTotal).join("")}${medBeskr ? "<td></td>" : ""}</tr></tbody>`,
    );
  }
  return `<table><thead><tr>${head.join("")}</tr></thead>${deler.join("")}</table>`;
}

export function byggFakturagrunnlagHtml(d: FakturaPdfData, t: FakturaPdfTekster): string {
  const topp =
    d.topptekstLinjer.length > 0
      ? `<div class="topptekst">${d.topptekstLinjer.map((l, i) => `<div class="${i === 0 ? "t0" : "tn"}">${esc(l)}</div>`).join("")}</div>`
      : `<div class="firmanavn">${esc(d.firmanavn)}</div>
      <div class="doktittel">${esc(t.dokumentTittel)}</div>
      <div class="meta"><span><b>${esc(t.periode)}:</b> ${esc(d.fra)}–${esc(d.til)}</span><span><b>${esc(t.prosjekt)}:</b> ${esc(d.prosjektFilter ?? t.alle)}</span></div>`;
  return `<!doctype html><html lang="nb"><head><meta charset="utf-8"><style>${CSS}</style></head>
<body>
  <div class="ark-side">
    <div class="topp">${topp}</div>
    <h2>${esc(t.detteFaktureres)}</h2>
    ${detteFakturereTabell(d, t)}
    <h2>${esc(t.jobber)}</h2>
    ${jobberTabell(d, t)}
  </div>
</body></html>`;
}

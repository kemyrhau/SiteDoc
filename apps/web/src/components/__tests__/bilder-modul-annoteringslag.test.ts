import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * A5 (én fil pr. annotert bilde, `annotering-ett-bilde-plan.md`): Bilder-modulen tegner
 * annoteringslaget (`lag`, fra `bilde.hentForProsjekt`) oppå fila på alle visningssteder —
 * begge rutenett, valgt-lista, lightboxen, utskriften og kartpopupen. Et sted som fortsatt
 * viser `b.fileUrl` uten laget, viser originalen uten piler.
 */
const kilde = (sti: string) => readFileSync(join(__dirname, "..", "..", sti), "utf8");
const side = kilde("app/dashbord/[prosjektId]/bilder/page.tsx");
const kart = kilde("app/dashbord/[prosjektId]/bilder/BildeKart.tsx");
const lightbox = kilde("components/BildeLightbox.tsx");

describe("Bilder-modulen viser annoteringslaget (A5)", () => {
  it("laget følger bildet fra svaret, inn i lightbox-bildene", () => {
    expect(side.match(/lag: b\.lag,/g)?.length).toBe(4); // to normaliseringer + to lightbox-kart
    expect(lightbox).toContain("lag={bilde.lag}");
  });

  it("alle React-bilder av en Image-rad går via AnnotertBilde med laget — ingen SignertBilde av b.fileUrl igjen", () => {
    expect(side.match(/<AnnotertBilde\s+url=\{b\.fileUrl\}\s+alt=\{b\.fileName\}\s+lag=\{b\.lag\}/g)?.length).toBe(3);
    expect(side).not.toMatch(/<SignertBilde\s+url=\{b\.fileUrl\}/);
  });

  it("hover-skaleringen flyttes til rammen når laget vises (pilene følger fotoet)", () => {
    expect(side.match(/rammeKlasse="block h-full w-full transition-transform group-hover:scale-105"/g)?.length).toBe(2);
    expect(side.match(/b\.lag \? "" : " transition-transform group-hover:scale-105"/g)?.length).toBe(2);
  });

  it("utskrift og kartpopup (HTML-strenger) legger lagTilSvgDataUri oppå fotoet", () => {
    expect(side).toContain('<img class="lag" src="${lagTilSvgDataUri(b.lag)}" alt="" />');
    // 5:4-ordren (o13): `.bilde img` har lys bakgrunn, laget må være gjennomsiktig for ikke å dekke fotoet.
    expect(side).toContain(".bilde .foto img.lag { position: absolute; inset: 0; height: 100%; background: transparent; }");
    expect(kart).toMatch(/<img src="\$\{lagTilSvgDataUri\(bilde\.lag\)\}" alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;/);
  });
});

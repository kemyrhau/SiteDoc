import { describe, it, expect } from "vitest";
import type { AnnoteringsLag } from "@sitedoc/shared";
import {
  annoteringsApning,
  byggKameraAnnotering,
  byggMobilAnnotering,
  byggNyModellAnnotering,
  erstattetVedlegg,
  forrigeKopiUrl,
  trengerMobilJpeg,
} from "./annoteringLagring";
import type { Vedlegg } from "../hooks/useSjekklisteSkjema";

// Redigerbar annotering på mobil (Kenneth 2026-10-28): før sendte mobil `settBilde` uten lag og
// åpnet den innbrente JPEG-en — tidligere markeringer kunne ikke endres.

const LAG: AnnoteringsLag = { fabricVersion: "5.3.0", bredde: 390, hoyde: 520, objekter: [{ type: "circle" }] };
const server: Vedlegg = { id: "v", type: "bilde", url: "/uploads/privat/o.jpg", filnavn: "o.jpg" };

describe("gammel modell (JPEG-veien, trengerMobilJpeg): Ferdig lagrer laget som før", () => {
  it("server-original: laget + originalUrl lagres, ingen lokal original å holde i køen", () => {
    const { felter, beholdLokalSti } = byggMobilAnnotering(server, LAG);
    expect(felter).toEqual({ originalUrl: server.url, annotering: LAG });
    expect(beholdLokalSti).toBeUndefined();
    const ny = erstattetVedlegg(server, "file:///doc/annotert_1.jpg", "annotert_1.jpg", felter);
    expect(ny).toMatchObject({ url: "file:///doc/annotert_1.jpg", originalUrl: server.url, annotering: LAG });
  });

  it("offline: lokal original (ikke lastet opp) blir originalUrl og holdes i køen", () => {
    const lokal: Vedlegg = { ...server, url: "file:///doc/bilde_1.jpg" };
    const { felter, beholdLokalSti } = byggMobilAnnotering(lokal, LAG);
    expect(felter.originalUrl).toBe("file:///doc/bilde_1.jpg");
    expect(beholdLokalSti).toBe("file:///doc/bilde_1.jpg");
  });

  it("re-annotering: originalUrl står fast, laget byttes", () => {
    const annotert: Vedlegg = { ...server, url: "/uploads/privat/a1.jpg", originalUrl: server.url, annotering: LAG };
    const nyttLag = { ...LAG, objekter: [] };
    const { felter } = byggMobilAnnotering(annotert, nyttLag);
    expect(felter).toEqual({ originalUrl: server.url, annotering: nyttLag });
  });

  it("kamera-annotering (uten lag) fjerner et gammelt lag og bevarer server-originalen som før", () => {
    const annotert: Vedlegg = { ...server, url: "/uploads/privat/a1.jpg", originalUrl: server.url, annotering: LAG };
    const ny = erstattetVedlegg(annotert, "file:///doc/k.jpg", "k.jpg");
    expect(ny.annotering).toBeUndefined();
    expect(ny.originalUrl).toBe(server.url);
  });
});

// A6 — én fil pr. annotert bilde: Ferdig lager ingen JPEG og legger ingenting i køen.
describe("ny modell (A6): url = originalUrl = originalen, laget lagres", () => {
  it("server-foto: ingen ny fil, url og originalUrl er originalen", () => {
    expect(trengerMobilJpeg(server)).toBe(false);
    const { url, felter } = byggNyModellAnnotering(server, LAG);
    const ny = erstattetVedlegg(server, url, server.filnavn, felter);
    expect(ny).toMatchObject({ url: server.url, originalUrl: server.url, annotering: LAG, filnavn: "o.jpg" });
  });

  it("🔴 offline: lokal original står i begge til fotoets egen køoppføring bytter dem", () => {
    const lokal: Vedlegg = { ...server, url: "file:///doc/bilde_1.jpg" };
    expect(trengerMobilJpeg(lokal)).toBe(false);
    const { url, felter } = byggNyModellAnnotering(lokal, LAG);
    expect({ url, ...felter }).toEqual({ url: "file:///doc/bilde_1.jpg", originalUrl: "file:///doc/bilde_1.jpg", annotering: LAG });
  });

  it("gammel modell med lag går over: url tilbake til originalen (JPEG-en ryddes av serveren)", () => {
    const annotert: Vedlegg = { ...server, url: "/uploads/privat/a1.jpg", originalUrl: server.url, annotering: LAG };
    expect(trengerMobilJpeg(annotert)).toBe(false);
    const { url, felter } = byggNyModellAnnotering(annotert, LAG);
    expect({ url, ...felter }).toEqual({ url: server.url, originalUrl: server.url, annotering: LAG });
  });

  it("signert vedlegg i visningen: originalUrl lagres rå", () => {
    const vist: Vedlegg = { ...server, url: "/uploads/privat/o.jpg?exp=1&sig=abc" };
    const { url, felter } = byggNyModellAnnotering(vist, LAG);
    expect(erstattetVedlegg(vist, url, vist.filnavn, felter).originalUrl).toBe("/uploads/privat/o.jpg");
  });
});

describe("trengerMobilJpeg — når JPEG-veien beholdes", () => {
  it("innbrent uten lag (planen § 3: uendret for alltid): ja", () => {
    expect(trengerMobilJpeg({ ...server, url: "/uploads/privat/innbrent.jpg", originalUrl: server.url })).toBe(true);
  });
  it("🔴 en eldre annotert JPEG venter i køen (url lokal, ikke originalen): ja — ellers skriver den over", () => {
    expect(trengerMobilJpeg({ ...server, url: "file:///doc/annotert_1.jpg", originalUrl: server.url, annotering: LAG })).toBe(true);
  });
  it("ny modell med lokal original: nei", () => {
    const lokal = "file:///doc/bilde_1.jpg";
    expect(trengerMobilJpeg({ ...server, url: lokal, originalUrl: lokal, annotering: LAG })).toBe(false);
  });
});

describe("Gjenåpning gir objektene", () => {
  it("med lag: originalen åpnes med laget, i Flytt", () => {
    const annotert: Vedlegg = { ...server, url: "/uploads/privat/a1.jpg", originalUrl: server.url, annotering: LAG };
    expect(annoteringsApning(annotert)).toEqual({ kilde: server.url, lag: LAG, startVerktoy: "select" });
  });

  it("annotert før laget fantes (originalUrl uten lag): det innbrente bildet, tegn oppå", () => {
    const flatt: Vedlegg = { ...server, url: "/uploads/privat/innbrent.jpg", originalUrl: server.url };
    expect(annoteringsApning(flatt)).toEqual({ kilde: flatt.url, lag: undefined, startVerktoy: "arrow" });
  });

  it("offline før opplastingen er ferdig: den lokale originalen åpnes med laget", () => {
    const lokal: Vedlegg = { ...server, url: "file:///doc/annotert_1.jpg", originalUrl: "file:///doc/bilde_1.jpg", annotering: LAG };
    expect(annoteringsApning(lokal).kilde).toBe("file:///doc/bilde_1.jpg");
  });
});

describe("kamera-annotering, JPEG-veien, lagrer laget (telefontest 2026-10-29, funn 1c)", () => {
  it("bilde tatt i økta (lokal original): laget + lokal original, originalen holdes i køen", () => {
    const lokal: Vedlegg = { ...server, url: "file:///doc/bilde_1.jpg" };
    const { felter, beholdLokalSti } = byggKameraAnnotering(lokal, LAG);
    expect(felter).toEqual({ originalUrl: "file:///doc/bilde_1.jpg", annotering: LAG });
    expect(beholdLokalSti).toBe("file:///doc/bilde_1.jpg");
  });

  it("annotert på nytt i kameraet: originalen står fast og det nye laget lagres", () => {
    const annotert: Vedlegg = { ...server, url: "file:///doc/annotert_1.jpg", originalUrl: "file:///doc/bilde_1.jpg", annotering: LAG };
    const nyttLag = { ...LAG, objekter: [{ type: "rect" }] };
    const { felter } = byggKameraAnnotering(annotert, nyttLag);
    expect(felter).toEqual({ originalUrl: "file:///doc/bilde_1.jpg", annotering: nyttLag });
  });

  it("vedlegget finnes ikke: lagres uten lag som før", () => {
    expect(byggKameraAnnotering(undefined, LAG)).toEqual({ felter: undefined, beholdLokalSti: undefined });
  });
});

// ORDRE 5 (2026-10-29): skjemaet viser visningskopien med SIGNERTE URL-er (`hentFeltVerdi`), og
// mobil fyller `feltVerdier` fra den signerte `hentMedId`-responsen. `originalUrl` ble da lagret med
// `?exp=&sig=`, serveren avviste hele feltet (BAD_REQUEST, KD11), og annoteringen nådde aldri serveren.
describe("originalUrl lagres alltid rå", () => {
  const signert = "/uploads/privat/o.jpg?exp=1761780000000&sig=abc123";
  const vist: Vedlegg = { ...server, url: signert };

  it("annotering fra et signert vedlegg i visningen gir rå originalUrl", () => {
    const { felter } = byggMobilAnnotering(vist, LAG);
    const ny = erstattetVedlegg(vist, "file:///doc/annotert_1.jpg", "annotert_1.jpg", felter);
    expect(ny.originalUrl).toBe("/uploads/privat/o.jpg");
    expect(ny.annotering).toEqual(LAG);
  });

  it("kamera-annotering uten lag bevarer en signert server-original rå", () => {
    const ny = erstattetVedlegg(vist, "file:///doc/k.jpg", "k.jpg");
    expect(ny.originalUrl).toBe("/uploads/privat/o.jpg");
  });

  it("lokal og ekstern original røres ikke", () => {
    const lokal = erstattetVedlegg(server, "file:///doc/a.jpg", "a.jpg", { originalUrl: "file:///doc/o.jpg", annotering: LAG });
    expect(lokal.originalUrl).toBe("file:///doc/o.jpg");
    const ekstern = erstattetVedlegg(server, "file:///doc/a.jpg", "a.jpg", { originalUrl: "https://x.no/b.jpg?sig=1", annotering: LAG });
    expect(ekstern.originalUrl).toBe("https://x.no/b.jpg?sig=1");
  });
});

describe("rydd pil-kopi på telefonen: forrige kopi køraden husker", () => {
  const O = "/uploads/privat/o.jpg";
  const U1 = "/uploads/privat/u1.jpg";
  const annotert: Vedlegg = { id: "v", type: "bilde", url: U1, originalUrl: O, filnavn: "u1.jpg", annotering: LAG };
  const etter = (v: Vedlegg) => erstattetVedlegg(v, "file:///ny.jpg", "ny.jpg", byggMobilAnnotering(v, LAG).felter);

  it("andre annotering: forrige utflatede kopi", () => {
    expect(forrigeKopiUrl(annotert, etter(annotert))).toBe(U1);
  });
  it("signert url gir den rå stien", () => {
    const v = { ...annotert, url: `${U1}?exp=1&sig=x` };
    expect(forrigeKopiUrl(v, etter(v))).toBe(U1);
  });
  it("første annotering (url = originalen) gir ingenting — originalen ryddes aldri", () => {
    expect(forrigeKopiUrl(server, etter(server))).toBeUndefined();
  });
  it("forrige annotering ikke oppe ennå (lokal url) gir ingenting", () => {
    const v = { ...annotert, url: "file:///forrige.jpg" };
    expect(forrigeKopiUrl(v, etter(v))).toBeUndefined();
  });
  it("kamera uten lag (originalen bevares) — samme regel", () => {
    expect(forrigeKopiUrl(annotert, erstattetVedlegg(annotert, "file:///ny.jpg", "ny.jpg"))).toBe(U1);
    expect(forrigeKopiUrl(server, erstattetVedlegg(server, "file:///ny.jpg", "ny.jpg"))).toBeUndefined();
  });
  it("ukjent vedlegg gir ingenting", () => {
    expect(forrigeKopiUrl(undefined, undefined)).toBeUndefined();
  });
});

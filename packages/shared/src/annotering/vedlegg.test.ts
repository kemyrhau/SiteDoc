import { describe, it, expect } from "vitest";
import { annoteringsKilde, byggAnnoteringsPatch, erAnnotert, lagForBildefil, visningsBilde } from "./vedlegg";
import type { AnnoteringsLag } from "./lag";

const LAG: AnnoteringsLag = { fabricVersion: "5.3.0", bredde: 390, hoyde: 520, objekter: [{ type: "circle" }] };

describe("annoteringsKilde — laget og basisbildet hører sammen", () => {
  it("med lag: åpner originalen", () => {
    expect(annoteringsKilde({ url: "/uploads/privat/a2.jpg", originalUrl: "/uploads/privat/o.jpg", annotering: LAG })).toBe(
      "/uploads/privat/o.jpg",
    );
  });

  it("med lag, uten originalUrl: åpner url", () => {
    expect(annoteringsKilde({ url: "/uploads/privat/o.jpg", annotering: LAG })).toBe("/uploads/privat/o.jpg");
  });

  it("🔴 originalUrl UTEN lag (mobil-annotert før laget fantes): åpner det innbrente bildet, ikke originalen", () => {
    // Før åpnet web originalen her → de innbrente markeringene forsvant uten lag å gjenskape dem.
    const v = { url: "/uploads/privat/innbrent.jpg", originalUrl: "/uploads/privat/o.jpg" };
    expect(annoteringsKilde(v)).toBe(v.url);
    expect(erAnnotert(v)).toBe(false);
  });
});

describe("byggAnnoteringsPatch", () => {
  it("første annotering: originalUrl = dagens url, laget lagres", () => {
    expect(byggAnnoteringsPatch({ url: "/uploads/privat/o.jpg" }, "/uploads/privat/a.jpg", LAG)).toEqual({
      url: "/uploads/privat/a.jpg",
      originalUrl: "/uploads/privat/o.jpg",
      annotering: LAG,
    });
  });

  it("re-annotering: originalUrl uendret, nytt lag", () => {
    const p = byggAnnoteringsPatch(
      { url: "/uploads/privat/a.jpg", originalUrl: "/uploads/privat/o.jpg", annotering: LAG },
      "file:///doc/a2.jpg",
      LAG,
    );
    expect(p.originalUrl).toBe("/uploads/privat/o.jpg");
    expect(p.annotering).toBe(LAG);
  });

  it("lokal original (ikke lastet opp ennå): originalUrl er lokalstien, laget lagres", () => {
    const p = byggAnnoteringsPatch({ url: "file:///doc/o.jpg" }, "file:///doc/a.jpg", LAG);
    expect(p).toEqual({ url: "file:///doc/a.jpg", originalUrl: "file:///doc/o.jpg", annotering: LAG });
  });

  it("innbrent bilde med egen originalUrl: INGEN lag (det ville lagt seg på feil bilde ved gjenåpning)", () => {
    const p = byggAnnoteringsPatch(
      { url: "/uploads/privat/innbrent.jpg", originalUrl: "/uploads/privat/o.jpg" },
      "/uploads/privat/ny.jpg",
      LAG,
    );
    expect(p.originalUrl).toBe("/uploads/privat/o.jpg");
    expect(p.annotering).toBeUndefined();
  });
});

describe("visningsBilde — én fil pr. annotert bilde (A1)", () => {
  it("ny modell (url = originalUrl + lag): originalen med laget oppå", () => {
    const v = { url: "/uploads/privat/o.jpg", originalUrl: "/uploads/privat/o.jpg", annotering: LAG };
    expect(visningsBilde(v)).toEqual({ url: "/uploads/privat/o.jpg", lag: LAG });
  });

  it("ny modell med signert url: sammenlikner rå sti", () => {
    const v = { url: "/uploads/privat/o.jpg?exp=1&sig=abc", originalUrl: "/uploads/privat/o.jpg", annotering: LAG };
    expect(visningsBilde(v)).toEqual({ url: v.url, lag: LAG });
  });

  it("🔴 gammel modell (url = utflatet JPEG): bare url — ingen dobbel pil", () => {
    const v = { url: "/uploads/privat/a.jpg", originalUrl: "/uploads/privat/o.jpg", annotering: LAG };
    expect(visningsBilde(v)).toEqual({ url: "/uploads/privat/a.jpg" });
  });

  it("uannotert og innbrent uten lag: bare url", () => {
    expect(visningsBilde({ url: "/uploads/privat/o.jpg" })).toEqual({ url: "/uploads/privat/o.jpg" });
    expect(visningsBilde({ url: "/uploads/privat/o.jpg", originalUrl: "/uploads/privat/o.jpg" })).toEqual({
      url: "/uploads/privat/o.jpg",
    });
  });
});

describe("lagForBildefil — Image-raden peker på én fil (A5, Bilder-modulen og zip)", () => {
  it("ny modell: raden peker på originalen → laget", () => {
    const v = { url: "/uploads/privat/o.jpg", originalUrl: "/uploads/privat/o.jpg", annotering: LAG };
    expect(lagForBildefil("/uploads/privat/o.jpg", v)).toBe(LAG);
  });

  it("mobilfoto annotert på web (gammel modell): raden beholdt originalen → laget", () => {
    const v = { url: "/uploads/privat/a.jpg", originalUrl: "/uploads/privat/o.jpg", annotering: LAG };
    expect(lagForBildefil("/uploads/privat/o.jpg", v)).toBe(LAG);
  });

  it("signert sti på en av sidene: sammenlikner rå sti", () => {
    const v = { url: "/uploads/privat/a.jpg", originalUrl: "/uploads/privat/o.jpg?exp=1&sig=x", annotering: LAG };
    expect(lagForBildefil("/uploads/privat/o.jpg", v)).toBe(LAG);
    expect(lagForBildefil("/uploads/privat/o.jpg?exp=2&sig=y", { ...v, originalUrl: "/uploads/privat/o.jpg" })).toBe(LAG);
  });

  it("🔴 raden peker på utflatet JPEG (mobil-annotert, gammel modell): intet lag — ingen dobbel pil", () => {
    const v = { url: "/uploads/privat/a.jpg", originalUrl: "/uploads/privat/o.jpg", annotering: LAG };
    expect(lagForBildefil("/uploads/privat/a.jpg", v)).toBeUndefined();
  });

  it("uten lag, uten original eller uten vedlegg: intet lag", () => {
    expect(lagForBildefil("/uploads/privat/o.jpg", { url: "/uploads/privat/o.jpg", originalUrl: "/uploads/privat/o.jpg" })).toBeUndefined();
    expect(lagForBildefil("/uploads/privat/o.jpg", { url: "/uploads/privat/o.jpg", annotering: LAG })).toBeUndefined();
    expect(lagForBildefil("/uploads/privat/o.jpg", null)).toBeUndefined();
  });
});

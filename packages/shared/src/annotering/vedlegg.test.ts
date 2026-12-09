import { describe, it, expect } from "vitest";
import {
  annoteringsKilde,
  byggAnnoteringsPatch,
  byggUtflatetPatch,
  erAnnotert,
  lagForBildefil,
  trengerUtflatetKopi,
  visningsBilde,
} from "./vedlegg";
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

describe("byggAnnoteringsPatch — én fil pr. annotert bilde (A6)", () => {
  it("første annotering: ingen ny fil — url = originalUrl = bildet, laget lagres", () => {
    expect(byggAnnoteringsPatch({ url: "/uploads/privat/o.jpg" }, LAG)).toEqual({
      url: "/uploads/privat/o.jpg",
      originalUrl: "/uploads/privat/o.jpg",
      annotering: LAG,
    });
  });

  it("gammel modell (utflatet JPEG i url) går over: url settes tilbake til originalen", () => {
    const p = byggAnnoteringsPatch(
      { url: "/uploads/privat/a.jpg", originalUrl: "/uploads/privat/o.jpg", annotering: LAG },
      LAG,
    );
    expect(p).toEqual({ url: "/uploads/privat/o.jpg", originalUrl: "/uploads/privat/o.jpg", annotering: LAG });
    expect(visningsBilde({ ...p })).toEqual({ url: "/uploads/privat/o.jpg", lag: LAG });
  });

  it("lokal original (ikke lastet opp ennå): url = originalUrl = lokalstien", () => {
    expect(byggAnnoteringsPatch({ url: "file:///doc/o.jpg" }, LAG)).toEqual({
      url: "file:///doc/o.jpg",
      originalUrl: "file:///doc/o.jpg",
      annotering: LAG,
    });
  });
});

describe("trengerUtflatetKopi + byggUtflatetPatch — innbrent uten lag beholder JPEG-veien", () => {
  it("innbrent bilde med egen originalUrl og uten lag: ja", () => {
    expect(trengerUtflatetKopi({ url: "/uploads/privat/innbrent.jpg", originalUrl: "/uploads/privat/o.jpg" })).toBe(true);
  });

  it("uannotert, ny modell og gammel modell med lag: nei", () => {
    expect(trengerUtflatetKopi({ url: "/uploads/privat/o.jpg" })).toBe(false);
    expect(trengerUtflatetKopi({ url: "/uploads/privat/o.jpg?exp=1&sig=x", originalUrl: "/uploads/privat/o.jpg" })).toBe(false);
    expect(
      trengerUtflatetKopi({ url: "/uploads/privat/a.jpg", originalUrl: "/uploads/privat/o.jpg", annotering: LAG }),
    ).toBe(false);
  });

  it("utflatet patch: ny JPEG i url, originalen står, INGEN lag (det ville lagt seg på feil bilde)", () => {
    expect(
      byggUtflatetPatch({ url: "/uploads/privat/innbrent.jpg", originalUrl: "/uploads/privat/o.jpg" }, "/uploads/privat/ny.jpg"),
    ).toEqual({ url: "/uploads/privat/ny.jpg", originalUrl: "/uploads/privat/o.jpg", annotering: undefined });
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

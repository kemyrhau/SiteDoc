import { describe, it, expect } from "vitest";
import { zoomMot, flytt, UZOOMET } from "./bildeZoom";

describe("bildeZoom", () => {
  it("zoom mot midten gir ingen forskyvning", () => {
    expect(zoomMot(UZOOMET, 2)).toEqual({ skala: 2, x: 0, y: 0 });
  });
  it("punktet under pekeren ligger fast", () => {
    const p = { x: 100, y: -40 };
    const z = zoomMot(UZOOMET, 2, p);
    // Bildepunktet som lå under p før zoom: (p - forskyvning) / skala er likt før og etter.
    expect((p.x - z.x) / z.skala).toBeCloseTo((p.x - 0) / 1);
    expect((p.y - z.y) / z.skala).toBeCloseTo((p.y - 0) / 1);
  });
  it("klemmes til 1–5; ut til 1 nullstiller", () => {
    // Hardkodet (Kontrollør K11): ordren sier 1–5×, ikke «det konstanten er».
    expect(zoomMot({ skala: 4, x: 10, y: 10 }, 3).skala).toBe(5);
    expect(zoomMot(UZOOMET, 4.5).skala).toBe(4.5);
    expect(zoomMot({ skala: 1.2, x: 30, y: 5 }, 0.5)).toEqual(UZOOMET);
  });
  it("dra flytter bare når zoomet", () => {
    expect(flytt(UZOOMET, 20, 20)).toEqual(UZOOMET);
    expect(flytt({ skala: 2, x: 0, y: 0 }, 20, -5)).toEqual({ skala: 2, x: 20, y: -5 });
  });
});

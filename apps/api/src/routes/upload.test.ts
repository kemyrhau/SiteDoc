import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { byggUploadUrler } from "./upload";

beforeAll(() => {
  process.env.FIL_SIGNING_SECRET ??= "test-secret-test-secret-test-secret-1234";
});

describe("byggUploadUrler", () => {
  it("privat: fileUrl er rå, visningsUrl er signert", () => {
    const r = byggUploadUrler("abc.jpg", true);
    expect(r.fileUrl).toBe("/uploads/privat/abc.jpg");
    expect(r.fileUrl).not.toContain("sig=");
    expect(r.visningsUrl).toContain("/uploads/privat/abc.jpg?exp=");
    expect(r.visningsUrl).toContain("sig=");
  });
  it("offentlig: kun rå fileUrl, ingen visningsUrl", () => {
    expect(byggUploadUrler("abc.jpg", false)).toEqual({ fileUrl: "/uploads/abc.jpg" });
  });
});

// RE-GATE UPLOAD-SIGNERING vilkår 1: selve svaret fra ruta. Hjelperen alene vokter ikke at ruta
// bruker den — U3 (ruta sender `fileUrl: signerHvisPrivat(…)` igjen, = 1cfadd46-feilen) skal gi rødt.
describe("upload-ruta: svaret bygges av byggUploadUrler", () => {
  const kilde = readFileSync(join(__dirname, "upload.ts"), "utf8");
  const start = kilde.indexOf("export async function uploadRoute");
  const rute = kilde.slice(start);
  it("reply.send sprer byggUploadUrler og setter ingen fileUrl/visningsUrl selv", () => {
    expect(start).toBeGreaterThan(-1);
    const i = rute.lastIndexOf("return reply.send({");
    expect(i).toBeGreaterThan(-1);
    const svar = rute.slice(i, rute.indexOf("});", i));
    expect(svar).toContain("...byggUploadUrler(lagretFilnavn, privat),");
    expect(svar).not.toMatch(/\bfileUrl\s*:/);
    expect(svar).not.toMatch(/\bvisningsUrl\s*:/);
  });
  it("ruta signerer ikke selv — signering bare i byggUploadUrler", () => {
    expect(rute).not.toContain("signerHvisPrivat(");
    expect(kilde.match(/signerHvisPrivat\(/g)?.length).toBe(1);
  });
});

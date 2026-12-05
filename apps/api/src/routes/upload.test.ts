import { describe, it, expect, beforeAll } from "vitest";
import { byggUploadUrler } from "./upload";

beforeAll(() => {
  process.env.FILE_SIGNING_SECRET ??= "test-secret-test-secret-test-secret-1234";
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

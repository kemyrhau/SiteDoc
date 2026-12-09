import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// Kenneth 2026-12-05: «bilder tatt med kamera i appen, tar bildet direkte i 5:4» — galleri
// og bildearkiv beskjæres ikke, de krympes bare til pikselbudsjettet. Plassen i rapporten er 5:4.
type Handling = { crop?: unknown; resize?: { width: number; height?: number } };
const manipulert: Handling[][] = [];
let kilde = { width: 3000, height: 4000 };

vi.mock("expo-image-manipulator", () => ({
  SaveFormat: { JPEG: "jpeg" },
  manipulateAsync: vi.fn(async (_uri: string, handlinger: Handling[]) => {
    if (handlinger.length > 0) manipulert.push(handlinger);
    return { uri: "file:///ut.jpg", ...kilde };
  }),
}));
vi.mock("expo-file-system/legacy", () => ({ getInfoAsync: vi.fn(async () => ({ exists: true, size: 350 * 1024 })) }));
vi.mock("expo-location", () => ({ requestForegroundPermissionsAsync: vi.fn(async () => ({ status: "denied" })) }));
vi.mock("expo-image-picker", () => ({
  requestCameraPermissionsAsync: vi.fn(async () => ({ status: "granted" })),
  requestMediaLibraryPermissionsAsync: vi.fn(async () => ({ status: "granted" })),
  launchCameraAsync: vi.fn(async () => ({ canceled: false, assets: [{ uri: "file:///kamera.jpg" }] })),
  launchImageLibraryAsync: vi.fn(async () => ({ canceled: false, assets: [{ uri: "file:///galleri.jpg", exif: null }] })),
}));

(globalThis as { __DEV__?: boolean }).__DEV__ = false;
import { taBilde, velgBilde, velgBilder, komprimer } from "./bilde";
import { KOMPRIMERING_KAMERA, KVITTERING_KOMPRIMERING, BILDE_PIKSELBUDSJETT } from "@sitedoc/shared";

beforeEach(() => {
  manipulert.length = 0;
  kilde = { width: 3000, height: 4000 };
  vi.spyOn(console, "log").mockImplementation(() => {});
});

const forhold = (r: { width: number; height?: number }) => r.width / (r.height ?? NaN);

describe("telefon: kamera 5:4, galleri/arkiv hele bildet", () => {
  it("🔴 stående galleribilde beholder forholdet (ingen 5:4-utsnitt)", async () => {
    await velgBilde(false);
    expect(manipulert).toHaveLength(1);
    const [handling] = manipulert[0]!;
    expect(handling!.crop).toBeUndefined();
    expect(forhold(handling!.resize!)).toBeCloseTo(3 / 4, 2);
    expect(handling!.resize!.width * handling!.resize!.height!).toBeLessThanOrEqual(BILDE_PIKSELBUDSJETT);
  });

  it("🔴 flervalg fra galleriet (rapportbilder) beskjæres heller ikke", async () => {
    await velgBilder(10, false);
    expect(manipulert[0]!.some((h) => h.crop)).toBe(false);
  });

  it("kamerabilde (taBilde uten valg) blir 5:4", async () => {
    await taBilde(false);
    expect(manipulert[0]![0]!.crop).toEqual({ originX: 0, originY: 800, width: 3000, height: 2400 });
    expect(manipulert[0]![1]).toEqual({ resize: { width: 1920 } });
  });

  it("KameraModal-veien (komprimer med KOMPRIMERING_KAMERA) blir 5:4", async () => {
    await komprimer("file:///modal.jpg", KOMPRIMERING_KAMERA);
    expect(manipulert[0]![0]!.crop).toBeDefined();
  });

  it("kvittering fra kamera beskjæres ikke", async () => {
    await taBilde(false, KVITTERING_KOMPRIMERING);
    expect(manipulert[0]!.some((h) => h.crop)).toBe(false);
  });

  it("lite galleribilde skaleres ikke (ingen handling)", async () => {
    kilde = { width: 800, height: 1200 };
    await velgBilde(false);
    expect(manipulert).toHaveLength(0);
  });

  it("kildevakt: KameraModal sender KOMPRIMERING_KAMERA, galleriet ikke", () => {
    const felt = readFileSync(resolve(__dirname, "../components/rapportobjekter/FeltDokumentasjon.tsx"), "utf8");
    expect(felt).toContain("komprimer(uri, KOMPRIMERING_KAMERA)");
    expect(felt.match(/KOMPRIMERING_KAMERA/g)?.length).toBe(2); // import + KameraModal-kallet
  });
});

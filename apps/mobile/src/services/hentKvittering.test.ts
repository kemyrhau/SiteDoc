import { describe, it, expect, vi, beforeEach } from "vitest";
import type { TFunction } from "i18next";

// Gate D merknad 1 (P16): mobil-utlegg skal bære PDF-mime når kvitteringen er en PDF.
const velgKvitteringPdf = vi.fn();
const taBilde = vi.fn();
const velgBilde = vi.fn();
const alert = vi.fn();
vi.mock("./kvitteringPdf", () => ({ velgKvitteringPdf: () => velgKvitteringPdf() }));
vi.mock("./bilde", () => ({
  taBilde: (...a: unknown[]) => taBilde(...a),
  velgBilde: (...a: unknown[]) => velgBilde(...a),
}));
vi.mock("react-native", () => ({ Alert: { alert: (...a: unknown[]) => alert(...a) } }));

import { hentKvittering } from "./hentKvittering";
import { KVITTERING_KOMPRIMERING } from "@sitedoc/shared";

const t = ((n: string, o?: { maks?: number }) => (o?.maks ? `${n}:${o.maks}` : n)) as unknown as TFunction;

beforeEach(() => {
  for (const f of [velgKvitteringPdf, taBilde, velgBilde, alert]) f.mockReset();
});

describe("hentKvittering (mobil-utlegg)", () => {
  it("PDF får application/pdf og samme uri/størrelse", async () => {
    velgKvitteringPdf.mockResolvedValue({ uri: "file:///c/a.pdf", filstorrelse: 400_000 });
    expect(await hentKvittering("pdf", t)).toEqual({ uri: "file:///c/a.pdf", filstorrelse: 400_000, mimeType: "application/pdf" });
    expect(taBilde).not.toHaveBeenCalled();
  });

  it("PDF over grensen gir varsel via t() og null", async () => {
    velgKvitteringPdf.mockResolvedValue({ feil: "pdfForStor" });
    expect(await hentKvittering("pdf", t)).toBeNull();
    expect(alert).toHaveBeenCalledWith("timer.vedlegg.tittel", "timer.vedlegg.pdfForStor:10");
  });

  it("avbrutt PDF-valg gir null uten varsel", async () => {
    velgKvitteringPdf.mockResolvedValue(null);
    expect(await hentKvittering("pdf", t)).toBeNull();
    expect(alert).not.toHaveBeenCalled();
  });

  it("kamera og galleri gir JPEG komprimert med kvitteringsprofilen", async () => {
    taBilde.mockResolvedValue({ uri: "file:///k.jpg", filstorrelse: 350_000, gpsLat: 69.6 });
    velgBilde.mockResolvedValue({ uri: "file:///g.jpg", filstorrelse: 360_000 });
    expect(await hentKvittering("kamera", t)).toEqual({ uri: "file:///k.jpg", filstorrelse: 350_000, gpsLat: 69.6, mimeType: "image/jpeg" });
    expect(await hentKvittering("galleri", t)).toEqual({ uri: "file:///g.jpg", filstorrelse: 360_000, mimeType: "image/jpeg" });
    expect(taBilde).toHaveBeenCalledWith(true, KVITTERING_KOMPRIMERING);
    expect(velgBilde).toHaveBeenCalledWith(true, KVITTERING_KOMPRIMERING);
  });
});

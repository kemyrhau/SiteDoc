// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, afterEach, beforeEach, type Mock } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { nb, type AnnoteringsLag } from "@sitedoc/shared";
import type { Vedlegg } from "../typer";

// BildeAnnotering (iframe/Fabric) mockes bort — vi tester FeltDokumentasjons
// lagrings-wiring, ikke tegnemotoren. Mocken fanger props og eksponerer
// Ferdig/Avbryt så vi kan utløse onFerdig/onAvbryt deterministisk.
let sisteProps: { bildeUrl: string; lag?: AnnoteringsLag; medJpeg?: boolean } | null = null;
const PROVE_LAG: AnnoteringsLag = { fabricVersion: "5.3.0", bredde: 400, hoyde: 300, objekter: [{ type: "group" }] };
vi.mock("../BildeAnnotering", () => ({
  BildeAnnotering: (props: {
    bildeUrl: string;
    lag?: AnnoteringsLag;
    medJpeg?: boolean;
    onFerdig: (l: AnnoteringsLag, d?: string) => void;
    onAvbryt: () => void;
  }) => {
    sisteProps = { bildeUrl: props.bildeUrl, lag: props.lag, medJpeg: props.medJpeg };
    return (
      <div>
        {/* Som motoren: JPEG-en finnes bare når verten ba om den (medJpeg). */}
        <button onClick={() => props.onFerdig(PROVE_LAG, props.medJpeg ? "data:image/jpeg;base64," + btoa("XYZ") : undefined)}>
          MOCK_FERDIG
        </button>
        <button onClick={() => props.onAvbryt()}>MOCK_AVBRYT</button>
      </div>
    );
  },
}));
vi.mock("../TegningsModal", () => ({ TegningsModal: () => null }));
vi.mock("@/components/SignertBilde", () => ({
  SignertBilde: (p: { url: string; alt?: string; onClick?: (e: unknown) => void; className?: string }) => (
    <img src={p.url} alt={p.alt ?? ""} onClick={p.onClick} className={p.className} />
  ),
  byggBildeSrc: (u: string) => u,
}));

import { FeltDokumentasjon } from "../FeltDokumentasjon";

beforeAll(async () => {
  if (!i18n.isInitialized) {
    await i18n.use(initReactI18next).init({
      lng: "nb",
      fallbackLng: "nb",
      resources: { nb: { translation: nb as Record<string, string> } },
      interpolation: { escapeValue: false },
      react: { useSuspense: false },
    });
  }
});

const fetchMock = vi.fn();
beforeEach(() => {
  sisteProps = null;
  fetchMock.mockReset();
  fetchMock.mockResolvedValue({ ok: true, json: async () => ({ fileUrl: "/uploads/privat/ny.jpg", fileName: "annotert.jpg" }) });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(cleanup);

const original: Vedlegg = { id: "v1", type: "bilde", url: "/uploads/privat/original.jpg?sig=abc", filnavn: "original.jpg" };

// Konkret mock-signatur som matcher FeltDokumentasjons prop
// `onOppdaterVedlegg?: (vedleggId, patch) => void`. Uten den brede
// `ReturnType<typeof vi.fn>` (= Mock<Procedure | Constructable>) overlever i
// `??`-unionen og er ikke tilordnbar til den smale prop-typen (målt: TS2322 på
// prop-passeringen). Mock<T> beholder `.mock` som testene under leser.
type OppdaterVedleggMock = Mock<(vedleggId: string, patch: Partial<Vedlegg>) => void>;

function setup(vedlegg: Vedlegg, ekstra?: { onOppdaterVedlegg?: OppdaterVedleggMock }) {
  const onOppdaterVedlegg = ekstra?.onOppdaterVedlegg ?? vi.fn<(vedleggId: string, patch: Partial<Vedlegg>) => void>();
  render(
    <FeltDokumentasjon
      kommentar=""
      vedlegg={[vedlegg]}
      onEndreKommentar={vi.fn()}
      onLeggTilVedlegg={vi.fn()}
      onFjernVedlegg={vi.fn()}
      onOppdaterVedlegg={onOppdaterVedlegg}
    />,
  );
  return { onOppdaterVedlegg };
}

function åpneAnnotering() {
  // Åpne lightbox (klikk thumbnail) → klikk «Annoter»
  fireEvent.click(screen.getAllByAltText("original.jpg")[0]!);
  fireEvent.click(screen.getByText(nb["felt.annoter"] as string));
}

describe("FeltDokumentasjon — bildeannotering (tre-artefakt-modellen)", () => {
  it("TEST 5 — avbryt uten å tegne skriver INGENTING (ingen opplasting, ingen patch)", async () => {
    const { onOppdaterVedlegg } = setup(original);
    åpneAnnotering();
    fireEvent.click(screen.getByText("MOCK_AVBRYT"));
    // Ingen skriving: verken opplasting eller vedlegg-oppdatering.
    expect(fetchMock).not.toHaveBeenCalled();
    expect(onOppdaterVedlegg).not.toHaveBeenCalled();
    // Annoteringsflaten er lukket igjen.
    expect(screen.queryByText("MOCK_FERDIG")).toBeNull();
  });

  it("🔴 TEST 1 (A6) — Ferdig laster IKKE opp noe: url = originalUrl = originalen, laget lagres", async () => {
    const { onOppdaterVedlegg } = setup(original);
    åpneAnnotering();
    expect(sisteProps?.medJpeg).toBe(false);
    fireEvent.click(screen.getByText("MOCK_FERDIG"));

    await waitFor(() => expect(onOppdaterVedlegg).toHaveBeenCalledTimes(1));
    expect(fetchMock).not.toHaveBeenCalled(); // én fil pr. annotert bilde
    const [id, patch] = onOppdaterVedlegg.mock.calls[0]!;
    expect(id).toBe("v1");
    expect(patch.url).toBe(original.url);
    expect(patch.originalUrl).toBe(original.url); // 🔴 originalen bevart
    expect(patch.annotering).toEqual(PROVE_LAG); // laget lagret
  });

  it("TEST 1b — innbrent bilde uten lag (gammel modell) beholder JPEG-veien: opplasting, originalen står, intet lag", async () => {
    const innbrent: Vedlegg = { ...original, url: "/uploads/privat/innbrent.jpg", originalUrl: original.url };
    const { onOppdaterVedlegg } = setup(innbrent);
    åpneAnnotering();
    expect(sisteProps?.medJpeg).toBe(true);
    fireEvent.click(screen.getByText("MOCK_FERDIG"));
    await waitFor(() => expect(onOppdaterVedlegg).toHaveBeenCalledTimes(1));
    expect(fetchMock).toHaveBeenCalledWith("/api/upload?privat=1", expect.objectContaining({ method: "POST" }));
    const patch = onOppdaterVedlegg.mock.calls[0]![1];
    expect(patch.url).toBe("/uploads/privat/ny.jpg");
    expect(patch.originalUrl).toBe(original.url);
    expect(patch.annotering).toBeUndefined();
  });

  it("TEST 2 — gjenåpning av annotert bilde åpner på ORIGINALEN og sender laget", () => {
    const annotert: Vedlegg = { ...original, url: "/uploads/privat/annotert.jpg", originalUrl: original.url, annotering: PROVE_LAG };
    setup(annotert);
    // Klikk thumbnail (alt = original.jpg) → «Annoter»
    fireEvent.click(screen.getAllByAltText("original.jpg")[0]!);
    fireEvent.click(screen.getByText(nb["felt.annoter"] as string));
    expect(sisteProps?.bildeUrl).toBe(original.url); // ikke den utflatede
    expect(sisteProps?.lag).toEqual(PROVE_LAG);
    // «Annotert — kan redigeres»-indikator finnes (badge-title).
    expect(screen.getAllByTitle(nb["annotering.kanRedigeres"] as string).length).toBeGreaterThan(0);
  });

  it("TEST 4 — bakover: mobil-annotert bilde uten lag åpner på url, uten lag, uten feil", () => {
    const flatt: Vedlegg = { id: "v2", type: "bilde", url: "/uploads/privat/mobil.jpg", filnavn: "original.jpg" };
    setup(flatt);
    fireEvent.click(screen.getAllByAltText("original.jpg")[0]!);
    fireEvent.click(screen.getByText(nb["felt.annoter"] as string));
    expect(sisteProps?.bildeUrl).toBe(flatt.url);
    expect(sisteProps?.lag).toBeUndefined();
    // Ingen «kan redigeres»-indikator på et flatt bilde.
    expect(screen.queryByTitle(nb["annotering.kanRedigeres"] as string)).toBeNull();
  });
});

// RE-GATE UPLOAD-SIGNERING vilkår 2: upload-svaret har rå `fileUrl` + signert `visningsUrl` (privat).
// Lokal visning skal bruke `visningsUrl`, ellers vises nytt/annotert bilde ikke før reload (U4/U5).
describe("FeltDokumentasjon — visningsUrl fra upload-svaret (vises uten reload)", () => {
  const SVAR = { fileUrl: "/uploads/privat/ny.jpg", visningsUrl: "/uploads/privat/ny.jpg?exp=1&sig=s", fileName: "ny.jpg" };

  it("annotering (innbrent uten lag, JPEG-veien): patch.url = visningsUrl", async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => SVAR });
    const { onOppdaterVedlegg } = setup({ ...original, url: "/uploads/privat/innbrent.jpg", originalUrl: original.url });
    åpneAnnotering();
    fireEvent.click(screen.getByText("MOCK_FERDIG"));
    await waitFor(() => expect(onOppdaterVedlegg).toHaveBeenCalledTimes(1));
    expect(onOppdaterVedlegg.mock.calls[0]![1].url).toBe(SVAR.visningsUrl);
  });

  it("nytt vedlegg fra fil: url = visningsUrl; uten visningsUrl → fileUrl", async () => {
    for (const [svar, forventet] of [
      [SVAR, SVAR.visningsUrl],
      [{ fileUrl: SVAR.fileUrl, fileName: SVAR.fileName }, SVAR.fileUrl],
    ] as const) {
      fetchMock.mockResolvedValue({ ok: true, json: async () => svar });
      const onLeggTilVedlegg = vi.fn<(v: Vedlegg) => void>();
      const { container } = render(
        <FeltDokumentasjon
          kommentar=""
          vedlegg={[]}
          onEndreKommentar={vi.fn()}
          onLeggTilVedlegg={onLeggTilVedlegg}
          onFjernVedlegg={vi.fn()}
        />,
      );
      const input = container.querySelector('input[type="file"]') as HTMLInputElement;
      expect(input).not.toBeNull();
      fireEvent.change(input, { target: { files: [new File(["x"], "ny.jpg", { type: "image/jpeg" })] } });
      await waitFor(() => expect(onLeggTilVedlegg).toHaveBeenCalledTimes(1));
      expect(onLeggTilVedlegg.mock.calls[0]![0].url).toBe(forventet);
      cleanup();
    }
  });
});

// RETUR 3 RUNDE 40 steg 2 — FASIT (Kenneth): «vi burde bare lukke anoterinen og gå tilbake til
// bildevisningen.» Ferdig/Avbryt lukker bare editoren; visningen står på SAMME bilde (her 3 / 3).
describe("FeltDokumentasjon — Ferdig/Avbryt går tilbake til bildevisningen", () => {
  const tre: Vedlegg[] = [1, 2, 3].map((n) => ({ id: `v${n}`, type: "bilde", url: `/uploads/privat/b${n}.jpg?sig=s`, filnavn: `b${n}.jpg` }));

  function åpneTredjeOgAnnoter() {
    render(
      <FeltDokumentasjon
        kommentar=""
        vedlegg={tre}
        onEndreKommentar={vi.fn()}
        onLeggTilVedlegg={vi.fn()}
        onFjernVedlegg={vi.fn()}
        onOppdaterVedlegg={vi.fn()}
      />,
    );
    fireEvent.click(screen.getAllByAltText("b1.jpg")[0]!);
    fireEvent.click(screen.getByLabelText(nb["bildevisning.neste"] as string));
    fireEvent.click(screen.getByLabelText(nb["bildevisning.neste"] as string));
    expect(screen.getByText("3 / 3")).toBeTruthy();
    fireEvent.click(screen.getByText(nb["felt.annoter"] as string));
  }

  it("🔴 Ferdig: editoren lukkes, visningen viser fortsatt bilde 3 / 3", async () => {
    åpneTredjeOgAnnoter();
    fireEvent.click(screen.getByText("MOCK_FERDIG"));
    await waitFor(() => expect(screen.queryByText("MOCK_FERDIG")).toBeNull());
    expect(screen.getByText("3 / 3")).toBeTruthy();
    expect(screen.getByLabelText(nb["bildevisning.lukk"] as string)).toBeTruthy();
  });

  it("Avbryt: editoren lukkes, visningen viser fortsatt bilde 3 / 3", () => {
    åpneTredjeOgAnnoter();
    fireEvent.click(screen.getByText("MOCK_AVBRYT"));
    expect(screen.queryByText("MOCK_FERDIG")).toBeNull();
    expect(screen.getByText("3 / 3")).toBeTruthy();
  });
});

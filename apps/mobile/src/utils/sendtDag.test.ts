import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect, beforeEach, vi } from "vitest";

/**
 * R33-P (Kenneth 2026-12-03: «1, b og a for dagen som ikke kan avsluttes»).
 * (b) Bekreft dag, sendt-grenen: gjenåpne er hovedknappen; nektelse gir
 *     [Vent på retur] / [Avslutt uten timer].
 * (a) Start dag på sendt dato: dialog [Gjenåpne sedelen] / [Start likevel] / [Avbryt].
 */

type Knapp = { text: string; onPress?: () => void; style?: string };
const alert = vi.hoisted(() => vi.fn());
vi.mock("react-native", () => ({ Alert: { alert } }));

import {
  erSendtStatus,
  gjenaapneSendtSedel,
  sendtGrenHandlinger,
  sjekkSendtDatoVedStart,
  type SendtSedel,
} from "./sendtDag";

const t = ((k: string, o?: { dato?: string }) => (o?.dato ? `${k}:${o.dato}` : k)) as never;
const tt = t as unknown as (k: string) => string;
const feilMedKode = (code?: string) =>
  Object.assign(new Error("x"), code ? { data: { code } } : {});
const sedel = (over: Partial<SendtSedel> = {}): SendtSedel => ({
  id: "s1",
  dato: "2026-12-03",
  status: "sent",
  syncStatus: "synced",
  ...over,
});

beforeEach(() => alert.mockReset());

describe("erSendtStatus — samme regel som blokkert i dagsforslaget", () => {
  it("sent/accepted er sendt; draft/returned er åpne", () => {
    expect(erSendtStatus("sent")).toBe(true);
    expect(erSendtStatus("accepted")).toBe(true);
    expect(erSendtStatus("draft")).toBe(false);
    expect(erSendtStatus("returned")).toBe(false);
  });
});

describe("(b) sendtGrenHandlinger", () => {
  it("🔴 før forsøket: gjenåpne er hovedknappen, [Lukk] ved siden", () => {
    expect(sendtGrenHandlinger(false, true)).toEqual(["gjenaapne", "lukk"]);
  });
  it("🔴 etter nektelse: [Vent på retur] og [Avslutt uten timer] — ingen gjenåpne", () => {
    expect(sendtGrenHandlinger(true, true)).toEqual(["beOmRetur", "avsluttUtenTimer"]);
  });
  it("manuell dag uten pågående økt: bare [Vent på retur] etter nektelse", () => {
    expect(sendtGrenHandlinger(true, false)).toEqual(["beOmRetur"]);
  });
});

describe("gjenaapneSendtSedel", () => {
  it("lykkes → lokal kopi settes til kladd", async () => {
    const kladd = vi.fn();
    const utfall = await gjenaapneSendtSedel({ sedel: sedel(), gjenaapne: async () => ({}), settKladdLokalt: kladd, t: tt });
    expect(utfall).toEqual({ ok: true });
    expect(kladd).toHaveBeenCalledWith("s1");
  });
  it.each([
    ["PRECONDITION_FAILED", "timer.gjenaapne.laastAttestert"],
    ["CONFLICT", "timer.gjenaapne.feilGodkjent"],
    [undefined, "timer.gjenaapne.feilNett"],
  ])("nektet (%s) → serverens tekst, lokal kopi urørt", async (kode, tekst) => {
    const kladd = vi.fn();
    const utfall = await gjenaapneSendtSedel({
      sedel: sedel(),
      gjenaapne: async () => {
        throw feilMedKode(kode);
      },
      settKladdLokalt: kladd,
      t: tt,
    });
    expect(utfall).toEqual({ ok: false, melding: tekst });
    expect(kladd).not.toHaveBeenCalled();
  });
  it("konflikt gjenåpnes aldri (lokale rader ville gått tapt)", async () => {
    const kall = vi.fn();
    const utfall = await gjenaapneSendtSedel({ sedel: sedel({ syncStatus: "conflict" }), gjenaapne: kall, settKladdLokalt: vi.fn(), t: tt });
    expect(utfall).toEqual({ ok: false, melding: "timer.gjenaapne.sperretKonflikt" });
    expect(kall).not.toHaveBeenCalled();
  });
});

describe("(a) sjekkSendtDatoVedStart", () => {
  const knapper = () => alert.mock.calls[0]![2] as Knapp[];
  const trykk = (tekst: string) => knapper().find((k) => k.text === tekst)!.onPress!();

  it("ingen sendt sedel → start uten dialog", async () => {
    expect(await sjekkSendtDatoVedStart({ sedel: null, gjenaapne: vi.fn(), settKladdLokalt: vi.fn(), t })).toBe(true);
    expect(alert).not.toHaveBeenCalled();
  });

  it("🔴 sendt dato → dialog med DD.MM og tre valg", () => {
    void sjekkSendtDatoVedStart({ sedel: sedel(), gjenaapne: vi.fn(), settKladdLokalt: vi.fn(), t });
    expect(alert.mock.calls[0]![0]).toBe("timer.sendtDag.startTittel");
    expect(alert.mock.calls[0]![1]).toBe("timer.sendtDag.startTekst:03.12");
    // Simulatorfunn R33-P: [Gjenåpne sedelen] først — den bevarer timene.
    expect(knapper().map((k) => k.text)).toEqual([
      "timer.sendtDag.gjenaapneSedel",
      "timer.sendtDag.startLikevel",
      "handling.avbryt",
    ]);
  });

  it("[Avbryt] → ikke start; [Start likevel] → start", async () => {
    const a = sjekkSendtDatoVedStart({ sedel: sedel(), gjenaapne: vi.fn(), settKladdLokalt: vi.fn(), t });
    trykk("handling.avbryt");
    expect(await a).toBe(false);
    alert.mockReset();
    const b = sjekkSendtDatoVedStart({ sedel: sedel(), gjenaapne: vi.fn(), settKladdLokalt: vi.fn(), t });
    trykk("timer.sendtDag.startLikevel");
    expect(await b).toBe(true);
  });

  it("🔴 P8: dialogen lukkes uten valg (tilbake-knappen) → dagen starter ikke", async () => {
    const p = sjekkSendtDatoVedStart({ sedel: sedel(), gjenaapne: vi.fn(), settKladdLokalt: vi.fn(), t });
    const valg = alert.mock.calls[0]![3] as { cancelable?: boolean; onDismiss?: () => void };
    expect(valg.cancelable).toBe(true);
    valg.onDismiss!();
    expect(await p).toBe(false);
  });

  it("[Gjenåpne sedelen] lykkes → kladd lokalt og dagen starter", async () => {
    const kladd = vi.fn();
    const kall = vi.fn(async () => ({}));
    const p = sjekkSendtDatoVedStart({ sedel: sedel(), gjenaapne: kall, settKladdLokalt: kladd, t });
    trykk("timer.sendtDag.gjenaapneSedel");
    expect(await p).toBe(true);
    expect(kall).toHaveBeenCalledWith("s1");
    expect(kladd).toHaveBeenCalledWith("s1");
  });

  it("[Gjenåpne sedelen] nektes → samme feiltekst, dagen starter ikke", async () => {
    const p = sjekkSendtDatoVedStart({
      sedel: sedel(),
      gjenaapne: async () => {
        throw feilMedKode("PRECONDITION_FAILED");
      },
      settKladdLokalt: vi.fn(),
      t,
    });
    trykk("timer.sendtDag.gjenaapneSedel");
    expect(await p).toBe(false);
    expect(alert.mock.calls[1]).toEqual(["timer.sendtDag.ikkeGjenaapnet", "timer.gjenaapne.laastAttestert"]);
  });
});

describe("kobling (vakt)", () => {
  it("🔴 P5: [Avslutt uten timer] sletter aldri et utkast med innhold uten å spørre", () => {
    const kilde = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), "..", "..", "app", "timer", "bekreft-dag.tsx"),
      "utf-8",
    );
    const start = kilde.indexOf("const avsluttUtenTimer = useCallback(");
    const slutt = kilde.indexOf("}, [params.arbeidsdagId", start);
    expect(start).toBeGreaterThan(-1);
    const kropp = kilde.slice(start, slutt);
    // Uten innhold: rett til utfor. Med innhold: Alert først, utfor bare på det destruktive valget.
    expect(kropp).toContain("if (!utkastInnhold) return utfor();");
    expect(kropp.match(/utfor\(\)/g) ?? []).toHaveLength(1);
    expect(kropp).toMatch(/Alert\.alert\(t\("timer\.utkast\.avsluttUtenTimerTittel"\)[\s\S]*style: "destructive", onPress: utfor \}/);
  });

  const her = dirname(fileURLToPath(import.meta.url));
  const les = (...del: string[]) => readFileSync(join(her, ...del), "utf-8");

  it("🔴 Start dag spør før GPS fanges og arbeidsdagen opprettes", () => {
    const kilde = les("..", "hooks", "useArbeidsdag.ts");
    const sjekk = kilde.indexOf("await sjekkSendtDatoVedStart(");
    expect(sjekk).toBeGreaterThan(-1);
    expect(kilde.indexOf("if (!start) return;", sjekk)).toBeGreaterThan(sjekk);
    expect(sjekk).toBeLessThan(kilde.indexOf("await fangGps()"));
    expect(sjekk).toBeLessThan(kilde.indexOf("opprettArbeidsdagMedBesok(db"));
  });

  it("🔴 sendt-grenen i Bekreft dag bruker handlingene, gjenåpne-knappen og nektelsesteksten", () => {
    const kilde = les("..", "..", "app", "timer", "bekreft-dag.tsx");
    expect(kilde).toMatch(/alleSendt \? \([\s\S]{0,200}sendtGrenHandlinger\(gjenaapneNektet != null/);
    expect(kilde).toContain('tekst={t("timer.sendtDag.gjenaapneOgLagre")}');
    expect(kilde).toContain("onPress={() => void gjenaapneOgLagre()}");
    expect(kilde).toContain('h === "avsluttUtenTimer"');
    expect(kilde).toContain("onPress={avsluttUtenTimer}");
    expect(kilde).toContain("{gjenaapneNektet ? (");
    // R33-B: nektelsen gir [Be om retur], som legger forespørselen i køen og lukker.
    expect(kilde).toContain('h === "beOmRetur"');
    expect(kilde).toMatch(/registrerBeOmRetur\(\{ userId: bruker\.id, sheetId: sendtSedel\.id \}\)/);
    expect(kilde).not.toContain('"timer.sendtDag.ventRetur"');
    // P9: [Avslutt uten timer] bare med en pågående GPS-dag — i manuell modus
    // returnerer avsluttUtenTimer uten arbeidsdagId, og knappen ville vært død.
    expect(kilde).toContain("sendtGrenHandlinger(gjenaapneNektet != null, !manuell && !!params.arbeidsdagId)");
    // Etter gjenåpning regnes forslaget på nytt.
    expect(kilde).toMatch(/if \(utfall\.ok\) \{[\s\S]{0,160}settSendtNonce\(/);
  });
});

import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
vi.mock("expo-crypto", () => ({ randomUUID: () => "x" }));
vi.mock("../db/database", () => ({ erDatabaseTilgjengelig: () => false, hentDatabase: () => null }));

import { returInnboksPoster, kanReturnereDag } from "./returInnboks";
import { returVisning } from "../services/returForesporsel";

/**
 * R33-B (Kenneth 2026-12-03 «1 merke + teller på web, innboks på telefon · 2 ett steg ·
 * 3 valgfri tekst · 4 … felter som er skjult når de ikke er relevante»). Hver «skjult»-regel
 * har en negativkontroll: samme kall der feltet SKAL vises.
 */

const RAD = {
  id: "s1",
  dato: "2026-12-03",
  ansatt: { id: "u1", navn: "Ola" },
  returForespurtVed: "2026-12-03T10:00:00.000Z",
  kommentar: "  Feil prosjekt  ",
};

describe("innboksposten", () => {
  it("én post pr. åpen forespørsel, rute til attestantens dag, dato dd.mm, kommentar trimmet", () => {
    expect(returInnboksPoster([RAD])).toEqual([
      { id: "s1", rute: "/timer/attestering/s1", navn: "Ola", dato: "03.12", kommentar: "Feil prosjekt", tidspunkt: RAD.returForespurtVed },
    ]);
  });
  it("skjult: ingen forespørsler → ingen poster (negativkontroll over gir én)", () => {
    expect(returInnboksPoster([])).toEqual([]);
    expect(returInnboksPoster(undefined)).toEqual([]);
  });
  it("skjult: tom/blank kommentar → null (negativkontroll over har tekst)", () => {
    expect(returInnboksPoster([{ ...RAD, kommentar: null }])[0]!.kommentar).toBeNull();
    expect(returInnboksPoster([{ ...RAD, kommentar: "   " }])[0]!.kommentar).toBeNull();
  });
});

describe("kanReturnereDag (F2 ett steg)", () => {
  it("godkjent dag med forespørsel kan returneres; uten forespørsel ikke", () => {
    expect(kanReturnereDag({ status: "accepted", pending: 0, returForespurtVed: "x" })).toBe(true);
    expect(kanReturnereDag({ status: "accepted", pending: 0, returForespurtVed: null })).toBe(false);
  });
  it("sendt dag uendret: krever ventende linje", () => {
    expect(kanReturnereDag({ status: "sent", pending: 1, returForespurtVed: null })).toBe(true);
    expect(kanReturnereDag({ status: "sent", pending: 0, returForespurtVed: "x" })).toBe(false);
  });
  it("kladd/returnert aldri", () => {
    for (const status of ["draft", "returned", undefined]) {
      expect(kanReturnereDag({ status, pending: 3, returForespurtVed: "x" })).toBe(false);
    }
  });
});

describe("returVisning — arbeiderens dag", () => {
  const base = { harAttestertLinje: false, returForespurtVed: null, iKo: false, feil: null };
  it("knappen på godkjent dag og på sendt dag med attestert linje", () => {
    expect(returVisning({ ...base, status: "accepted" }).knapp).toBe(true);
    expect(returVisning({ ...base, status: "sent", harAttestertLinje: true }).knapp).toBe(true);
  });
  it("skjult: kladd, returnert, sendt uten attestert linje", () => {
    for (const status of ["draft", "returned", "sent"]) {
      expect(returVisning({ ...base, status }).knapp).toBe(false);
    }
  });
  it("skjult: knappen forsvinner og «Retur forespurt» vises mens forespørselen er åpen", () => {
    const v = returVisning({ ...base, status: "accepted", returForespurtVed: "2026-12-03T10:00:00.000Z" });
    expect(v).toMatchObject({ knapp: false, forespurtVed: "2026-12-03T10:00:00.000Z", venterNett: false });
    // Negativkontroll: uten forespørsel ingen «Retur forespurt».
    expect(returVisning({ ...base, status: "accepted" }).forespurtVed).toBeNull();
  });
  it("i køen (uten nett): knappen skjult og «sendes når du er på nett», også om pullen nullet feltet", () => {
    expect(returVisning({ ...base, status: "accepted", iKo: true })).toMatchObject({ knapp: false, venterNett: true });
    expect(returVisning({ ...base, status: "accepted" }).venterNett).toBe(false);
  });
  it("avvisningsbanneret bare når det finnes", () => {
    expect(returVisning({ ...base, status: "accepted", feil: "Nei" }).feil).toBe("Nei");
    expect(returVisning({ ...base, status: "accepted" }).feil).toBeNull();
  });
});

const her = dirname(fileURLToPath(import.meta.url));
const les = (...d: string[]) => readFileSync(join(her, "..", "..", ...d), "utf-8");

describe("vakt: koblingen i skjermene", () => {
  it("dagsskjermen: [Be om retur] på godkjent/sendt-med-attestert, gjenåpne bare uten attestert linje", () => {
    const k = les("app", "timer", "[id].tsx");
    expect(k).toMatch(/\(sedel\.status === "accepted" \|\| \(sedel\.status === "sent" && harAttestertLinje\)\) && \(\s*<BeOmReturMobil/);
    expect(k).toContain('{sedel.status === "sent" && !harAttestertLinje &&');
  });
  it("kortskjermene sender attestert-linje-flagget til GjenaapneKnapp, som bytter til Be om retur", () => {
    for (const f of [["app", "timer", "[id]", "prosjektkort.tsx"], ["app", "timer", "[id]", "kort", "[projectId].tsx"]]) {
      expect(les(...f)).toMatch(/<GjenaapneKnapp[\s\S]{0,200}harAttestertLinje=\{\[[^\]]*\]\.some\(\(r\) => r\.attestertStatus === "attestert"\)\}/);
    }
    const g = les("src", "components", "timer-detalj", "prosjektkort", "GjenaapneKnapp.tsx");
    expect(g).toMatch(/status === "accepted" \|\| \(status === "sent" && harAttestertLinje\)[\s\S]{0,40}<BeOmReturMobil/);
  });
  it("innboks på Hjem og innbokssiden, poster i attesteringslista, merke på kortet", () => {
    expect(les("app", "(tabs)", "hjem.tsx")).toContain("<ReturForesporselInnboks");
    expect(les("app", "innboks", "index.tsx")).toContain("ListHeaderComponent={<ReturForesporselInnboks");
    const a = les("app", "timer", "attestering", "index.tsx");
    expect(a).toContain("<ReturForesporselInnboks organizationId={orgId} />");
    expect(a).toMatch(/\{rad\.returForespurtVed \? \(\s*<View testID="retur-merke"/);
  });
  it("attesteringsdetaljen bruker kanReturnereDag og nullstiller innboksen etter retur", () => {
    expect(les("src", "components", "timer-attestering", "AttesteringDetaljMobil.tsx")).toContain("kanReturnereDag({ status: sheet?.status");
    expect(les("src", "components", "timer-attestering", "ReturnerModal.tsx")).toContain("returForesporsler.invalidate()");
  });
  it("køen sendes fra TimerSyncProvider", () => {
    expect(les("src", "providers", "TimerSyncProvider.tsx")).toContain("await sendReturForesporselKo(utils.client, bruker.id)");
  });
});

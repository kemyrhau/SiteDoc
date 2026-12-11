import { describe, it, expect } from "vitest";
import {
  byggDetaljRader,
  grupperDetaljRader,
  visningsStatus,
  erAttestertStatus,
  kolonnerMedStatus,
  type DetaljEksportKilde,
} from "./timerDetaljRader";

/**
 * Ordre 11.12 (Kenneth: «Når uattesterte er med, da ser jeg ikke forskjell på attesterte og
 * uattesterte.»): raden viser sedelens status når den venter, summen bærer «herav ikke attestert»,
 * og «Status» står i kolonnene med krysset og mottaker intern.
 */

const rad = (id: string, radstatus: string, seddelstatus: string | undefined, timer: number) => ({
  id, dato: "2026-12-01", ansatt: "Ola", ansattnr: null, prosjekt: "Skole", lonnsart: "Ordinær", lonnsartType: null,
  satsEnhet: null, aktivitet: "Arbeid", fraTid: null, tilTid: null, timer, beskrivelse: null, erReise: false,
  reiseRetning: null, fraSted: null, tilSted: null, reiseAvstandM: null, reiseKjoretidMin: null, reiseKilde: null,
  tidKilde: null, normStatus: null, radstatus, ...(seddelstatus ? { seddelstatus } : {}), maskiner: [],
  internProsjektnr: null, eksternProsjektnr: null, sitedocNr: null,
});
const kilde = (timerader: ReturnType<typeof rad>[]): DetaljEksportKilde =>
  ({ timerader, maskinUtenTimerad: [], maskinIkkeEksporterbar: [], tillegg: [], utlegg: [] }) as DetaljEksportKilde;

describe("Ordre 11.12 — status på rapportens rader", () => {
  it("🔴 en rad som venter, viser sedelens status; attestert og returnert står", () => {
    expect(visningsStatus("pending", "sent")).toBe("sent");
    expect(visningsStatus("pending", "draft")).toBe("draft");
    expect(visningsStatus("attestert", "sent")).toBe("attestert");
    expect(visningsStatus("returnert", "sent")).toBe("returnert");
    // Eldre API-respons uten sedelstatus: som før.
    expect(visningsStatus("pending", undefined)).toBe("pending");
  });

  it("🔴 byggDetaljRader bærer statusen videre til kolonnen", () => {
    const rader = byggDetaljRader(kilde([rad("a", "attestert", "sent", 7.5), rad("b", "pending", "draft", 2)]), ["timer"]);
    expect(rader.map((r) => r.status)).toEqual(["attestert", "draft"]);
  });

  it("erAttestertStatus: attestert rad og attestert sedel (utlegg)", () => {
    expect(erAttestertStatus("attestert")).toBe(true);
    expect(erAttestertStatus("accepted")).toBe(true);
    expect(erAttestertStatus("sent")).toBe(false);
    expect(erAttestertStatus("pending")).toBe(false);
  });

  it("🔴 summen bærer timene som ikke er attestert", () => {
    const rader = byggDetaljRader(kilde([rad("a", "attestert", "sent", 7.5), rad("b", "pending", "sent", 2), rad("c", "pending", "draft", 1.25)]), ["timer"]);
    const [g] = grupperDetaljRader(rader, "ingen");
    expect(g!.subtotal.timer).toBe(10.75);
    expect(g!.subtotal.ikkeAttestertTimer).toBe(3.25);
    const [bareAttestert] = grupperDetaljRader([rader[0]!], "ingen");
    expect(bareAttestert!.subtotal.ikkeAttestertTimer).toBeNull();
  });

  it("🔴 kolonnerMedStatus: «Status» legges til med krysset og mottaker intern", () => {
    expect(kolonnerMedStatus(["dato", "timer"], "intern", true)).toEqual(["dato", "timer", "status"]);
    expect(kolonnerMedStatus(["dato", "timer"], "intern", false)).toEqual(["dato", "timer"]);
    expect(kolonnerMedStatus(["dato", "timer"], "ekstern", true)).toEqual(["dato", "timer"]);
    expect(kolonnerMedStatus(["status", "dato"], "intern", true)).toEqual(["status", "dato"]);
    // Uten kolonnevalg: standardsettet har «Status» fra før.
    expect(kolonnerMedStatus([], "intern", true)).toEqual([]);
  });
});

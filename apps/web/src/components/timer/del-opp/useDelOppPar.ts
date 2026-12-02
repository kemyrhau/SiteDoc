"use client";

/**
 * «Del opp»-familien: kortparet A/B. Paret leses fra serveren (`delOppPar`, fra loggen), så det står
 * også etter omlasting. Brukeren kan lukke et par på skjermen; det står igjen ved neste omlasting.
 */
import { useState } from "react";

/** Kort A og B etter en deling — står på skjermen til brukeren lukker paret. */
export type DelPar = { a: string; b: string };
export type ParRolle = "a" | "b";

/** Rollen kortet har i paret som står åpent, eller null. */
export function rolleIPar(par: DelPar | null, kortId: string | null | undefined): ParRolle | null {
  if (!par || !kortId) return null;
  return kortId === par.a ? "a" : kortId === par.b ? "b" : null;
}

/** Partneren i paret, eller null når kortet ikke står i et par. */
export function partnerIPar(par: DelPar | null, kortId: string | null | undefined): string | null {
  const rolle = rolleIPar(par, kortId);
  return rolle === null || !par ? null : rolle === "a" ? par.b : par.a;
}

/** Paret slik serveren sender det (`hentMedId.delOppPar`, attesteringens liste). */
export type DelOppParServer = { kortIdA: string; kortIdB: string };

/**
 * Parene som vises: nyeste først, og et kort står bare i ett par (en kjede A→B→C viser B/C).
 * Et par der et av kortene alt står i et nyere par, vises ikke.
 */
export function synligePar(par: readonly DelOppParServer[], lukket: readonly string[] = []): DelPar[] {
  const brukt = new Set<string>();
  const ut: DelPar[] = [];
  for (const p of [...par].reverse()) {
    if (lukket.includes(p.kortIdB) || brukt.has(p.kortIdA) || brukt.has(p.kortIdB)) continue;
    brukt.add(p.kortIdA);
    brukt.add(p.kortIdB);
    ut.push({ a: p.kortIdA, b: p.kortIdB });
  }
  return ut.reverse();
}

export type DelOppParTilstand = {
  par: DelPar[];
  rolleFor: (kortId: string | null | undefined) => ParRolle | null;
  partner: (kortId: string | null | undefined) => string | null;
  /** Lukk paret kortet står i (bare på skjermen). */
  lukk: (kortId: string) => void;
};

/** § 4.21 E: paret fra serveren erstatter sidens eget minne (`delPar`). */
export function useDelOppPar(sedel: { delOppPar?: readonly DelOppParServer[] } | null | undefined): DelOppParTilstand {
  const [lukket, setLukket] = useState<string[]>([]);
  const par = synligePar(sedel?.delOppPar ?? [], lukket);
  const parFor = (kortId: string | null | undefined) => par.find((p) => p.a === kortId || p.b === kortId) ?? null;
  return {
    par,
    rolleFor: (kortId) => rolleIPar(parFor(kortId), kortId),
    partner: (kortId) => partnerIPar(parFor(kortId), kortId),
    lukk: (kortId) => {
      const p = parFor(kortId);
      if (p) setLukket((l) => [...l, p.b]);
    },
  };
}

/**
 * Funn 4 (Kenneth 2026-12-07): forslagsknappen under «Hva gjorde du i dag?» viste en lang
 * tidligere beskrivelse i en pille uten linjegrense — teksten rant ut. Knappen er én linje med
 * maks bredde; hvilke forslag som vises er uendret.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const kilde = fs.readFileSync(path.join(__dirname, "BekreftDagBeskrivelse.tsx"), "utf8");

describe("Funn 4 — forslagsknappen er én linje", () => {
  it("🔴 teksten i pillen har numberOfLines={1} og pillen maks bredde", () => {
    const pille = kilde.slice(kilde.indexOf("chips.map"), kilde.indexOf("</Pressable>", kilde.indexOf("chips.map")));
    expect(pille).toContain("numberOfLines={1}");
    expect(pille).toContain("max-w-full rounded-full");
  });
});

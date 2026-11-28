// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, cleanup, screen, fireEvent } from "@testing-library/react";
import { useState } from "react";
import { readFileSync } from "node:fs";
import * as path from "node:path";
import type { DelOppFordeling } from "@sitedoc/shared";

/**
 * RETUR 4 runde 8 (Kenneth 2026-11-28): «rett opp at når det er 0 i et kort og dette redigeres, da
 * blir talet 03». Et tallfelt bundet til tallet 0 får «03» når man skriver 3 bak nullen: React lar
 * feltet stå fordi "03" == 3. Feltet skal vise «3». Regelen er `lesTallFelt` i `@/lib/tallFelt`.
 */

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o ? `${k}${JSON.stringify(o)}` : k), i18n: { language: "nb" } }),
}));

import { FolgerMedSeksjon, beregnFolgerMed, type FolgerMedData } from "@/components/timer/FolgerMedSeksjon";
import { utenLedendeNull } from "@/lib/tallFelt";

afterEach(cleanup);

const deler = [
  { projectId: "p1", fraTid: "07:00", tilTid: "11:00", timer: 4 },
  { projectId: "p1", fraTid: "11:00", tilTid: "15:00", timer: 4 },
];
const data: FolgerMedData = {
  projectId: "p1",
  maskiner: [{ id: "m1", navn: "Gravemaskin", timer: 8 }],
  varer: [],
  tillegg: [],
  utlegg: [],
  reiser: [],
};

function Vert() {
  const [valg, setValg] = useState<Partial<DelOppFordeling>>({ maskiner: [{ id: "m1", timer: [8, 0] }] });
  const { fordeling, feil } = beregnFolgerMed(deler, data, valg);
  return <FolgerMedSeksjon deler={deler} data={data} fordeling={fordeling} feil={feil} onEndre={setValg} valg={valg} />;
}

describe("«Følger med»: maskinfelt med 0 gir ikke ledende null", () => {
  it("skriver man 3 bak 0 i del 2, står det «3», ikke «03»", () => {
    render(<Vert />);
    const felt = screen.getAllByRole("spinbutton")[1] as HTMLInputElement;
    expect(felt.value).toBe("0");
    fireEvent.change(felt, { target: { value: "03" } });
    expect(felt.value).toBe("3");
  });
});

describe("utenLedendeNull", () => {
  it.each([
    ["03", "3"],
    ["003", "3"],
    ["00", "0"],
    ["0", "0"],
    ["0.5", "0.5"],
    ["0,5", "0,5"],
    ["010.25", "10.25"],
    ["", ""],
    ["8", "8"],
  ])("%s → %s", (inn, ut) => {
    expect(utenLedendeNull(inn)).toBe(ut);
  });
});

/** Vakt: hvert tallfelt i timer-web leser verdien gjennom `lesTallFelt`, så «03» ikke kommer tilbake. */
describe("alle tallfelt i timer-web bruker lesTallFelt", () => {
  const rot = path.resolve(__dirname, "..");
  const filer = [
    "components/timer/FolgerMedSeksjon.tsx",
    "components/timer/KortVareforbrukModal.tsx",
    "components/timer/RedigerMaskinRad.tsx",
    "components/timer/RedigerTilleggRad.tsx",
    "components/timer/RedigerTimerRad.tsx",
    "app/dashbord/timer/[id]/ReiseKort.tsx",
    "app/dashbord/timer/[id]/page.tsx",
    "app/dashbord/timer/ny/page.tsx",
  ];
  it.each(filer)("%s", (fil) => {
    const kilde = readFileSync(path.join(rot, fil), "utf8");
    const felt = kilde.split(/<(?:input|Input)\b/).slice(1).map((s) => s.split(/\/>/)[0]!);
    const tall = felt.filter((f) => /type="number"/.test(f));
    expect(tall.length).toBeGreaterThan(0);
    for (const f of tall) expect(f).toMatch(/lesTallFelt\(/);
  });
});

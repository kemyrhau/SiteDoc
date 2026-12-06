import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * R33-B (Kenneth 2026-12-03, «første beskrivelse er førende») — kildevakt for koblingene på
 * siden (Kontrollør-retur W4, W5, W6). Regelen selv er testet i shared
 * (`prosjektkort-beskrivelse.test.ts`) og JobbSkjema i `r33b-beskrivelse.test.tsx`; her vaktes
 * at siden faktisk sender kombinasjon og sedelens byggeplass inn.
 */
const side = readFileSync(resolve(__dirname, "page.tsx"), "utf8");
const ws = (s: string) => new RegExp(s.replace(/\s+/g, "\\s*"));

describe("R33-B — siden kobler kombinasjonsregelen inn", () => {
  it("W6: JobbSkjema på samlesiden får arvetBeskrivelse fra andre kort i samme kombinasjon", () => {
    expect(side).toMatch(ws("arvetBeskrivelse: arvetBeskrivelseFor(k.jobb.kortId, forste)".replace(/[().]/g, "\\$&")));
    // Arven leses fra ANDRE kort (eget kort ekskludert), i radens kombinasjon med sedelens byggeplass.
    expect(side).toMatch(
      ws(
        String.raw`forendeBeskrivelse\( timerRader.filter\(\(r\) => r.kortId !== kortId\), beskrivelseKombinasjon\(rad, sedelByggeplass\), sedelByggeplass, \)`,
      ),
    );
  });

  it("ny jobb (utkastet) får kombinasjonens førende tekst med skjemaets underprosjekt", () => {
    expect(side).toMatch(
      ws(
        String.raw`\bnyArvetBeskrivelse: \(eco: string \| null\) => forendeBeskrivelse\( timerRader, beskrivelseKombinasjon\( \{ projectId: nyJobbUtkast.projectId,`,
      ),
    );
    expect(side).toMatch(ws(String.raw`externalCostObjectId: eco, \}, sedelByggeplass, \), sedelByggeplass, \),`));
  });

  it("W5: samlesidens krav («Mangler beskrivelse», «Send dagen») tar sedelens byggeplass", () => {
    expect(side).toMatch(ws(String.raw`jobberSomManglerBeskrivelse\(timerRader, sedelBpForKrav\)`));
    expect(side).toMatch(
      ws(String.raw`const sedelBpForKrav = \(\(\) => \{ const b = sedelByggeplassId \? byggeplasser\?.find\(\(x\) => x.id === sedelByggeplassId\)`),
    );
  });

  it("W4: timerad-vinduet arver også fra en annen rad i samme kombinasjon, ikke bare samme kort", () => {
    expect(side).toMatch(
      ws(
        String.raw`\(dialogKombinasjon != null && beskrivelseKombinasjon\(r, dialogSedelBp\) === dialogKombinasjon\)`,
      ),
    );
    expect(side).toMatch(
      ws(
        String.raw`const dialogKombinasjon = beskrivelseKombinasjon\( \{ projectId: valgtProsjektEllerNull, byggeplassId: bp.byggeplassId \?\? null, externalCostObjectId: ecoId \}, dialogSedelBp, \)`,
      ),
    );
    // Prosjektkort-kravet står; dagskort har fra 2026-12-06 egen regel (`dagskortPakrevd`,
    // Kenneth «-> krev beskrivelse»), testet i `dagskort-beskrivelse-send.test.tsx`.
    expect(side).toMatch(
      ws(String.raw`const beskrivelsePakrevd = \(!!kortModus && !erReiseValgt && rad\?.erReise !== true && !annenRadHarBeskrivelse\) \|\| dagskortPakrevd;`),
    );
  });
});

// @vitest-environment jsdom
/**
 * Runde 10 (Kenneth 2026-11-28: «når jeg har musen over lagreknappen, da er hoveren dekket av
 * rediger arbeid modalen»). `Modal` åpnes med `showModal()` og ligger i nettleserens topplag —
 * en tooltip portalet til body ligger under den uansett z-index (målt i Chromium). Står
 * triggeren i en dialog, skal tooltipen portales inn i dialogen.
 *
 * Negativkontroll mot develop `d2856748`: tooltipen lå alltid i body → første test rød.
 */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Button, Modal } from "@sitedoc/ui";
import { KnappMedForklaring } from "../KnappMedForklaring";

afterEach(cleanup);

describe("Tooltip i dialog", () => {
  it("sperret Lagre i en modal: forklaringen ligger i dialogen, ikke i body", () => {
    // jsdom mangler showModal — Modal kaller den i effekten.
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
      this.setAttribute("open", "");
    };
    render(
      <Modal open onClose={() => {}} title="Rediger arbeid">
        <KnappMedForklaring sperret forklaring="Maskinen har flere timer enn arbeidet">
          <Button disabled>Lagre</Button>
        </KnappMedForklaring>
      </Modal>,
    );
    const tip = screen.getByRole("tooltip", { hidden: true });
    expect(tip.textContent).toContain("Maskinen har flere timer enn arbeidet");
    expect(tip.closest("dialog")).not.toBeNull();
    expect(tip.parentElement).toBe(tip.closest("dialog"));
  });

  it("utenfor dialog: forklaringen ligger i body som før", () => {
    render(
      <KnappMedForklaring sperret forklaring="Mangler navn">
        <Button disabled>Opprett</Button>
      </KnappMedForklaring>,
    );
    expect(screen.getByRole("tooltip", { hidden: true }).parentElement).toBe(document.body);
  });
});
